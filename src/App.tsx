import { useEffect, useMemo, useRef, useState } from 'react'
import { BUILDINGS } from '../shared/buildings.ts'
import { plan } from '../shared/engine.ts'
import { isExterior, roomById } from '../shared/route.ts'
import { SCENARIOS } from '../shared/scenarios.ts'
import type { Analysis, Building, DecisionCode, Line, StageId } from '../shared/types.ts'
import { analyzeCall, health } from './api.ts'
import { CallPanel, type Stage } from './CallPanel.tsx'
import { floorsOf, roomAt, along, routeLength } from './geometry.ts'
import { PlanPanel, type Guess } from './PlanPanel.tsx'
import { Scene } from './Scene.tsx'

const parseTyped = (text: string): Line[] => text.split('\n').map(s => s.trim()).filter(Boolean).map(s => {
  const m = s.match(/^(dispatch(?:er)?|operator|911|caller)\s*:\s*(.*)$/i)
  return { speaker: m && !/caller/i.test(m[1]) ? 'dispatch' : 'caller', text: m ? m[2] : s }
})

export function App() {
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id)
  const [heard, setHeard] = useState(1)
  const [custom, setCustom] = useState<{ building: Building; text: string }>({ building: BUILDINGS[0], text: '' })
  const [customLines, setCustomLines] = useState<Line[]>([])
  const [practice, setPractice] = useState(true)
  const [guess, setGuess] = useState<Guess | null>(null)
  const [ai, setAi] = useState<{ ready: boolean; on: boolean }>({ ready: false, on: false })

  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [seen, setSeen] = useState<Set<string>>(new Set())
  const [stages, setStages] = useState<Partial<Record<StageId, Stage>>>({})
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const [targetId, setTargetId] = useState<string | null>(null)
  const [entryId, setEntryId] = useState<string | null>(null)
  const [wayOut, setWayOut] = useState(false)
  const [focusLine, setFocusLine] = useState<number | null>(null)
  const [floor, setFloor] = useState<'all' | number>('all')
  const [showReports, setShowReports] = useState(true)
  const [walk, setWalk] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)

  const scenario = SCENARIOS.find(s => s.id === scenarioId) ?? null
  const building = scenario ? BUILDINGS.find(b => b.id === scenario.buildingId)! : custom.building
  const lines = useMemo(() => (scenario ? scenario.updates.slice(0, heard).flat() : customLines), [scenario, heard, customLines])
  const lastIds = useRef<{ key: string; ids: Set<string> }>({ key: '', ids: new Set() })

  useEffect(() => { health().then(h => setAi({ ready: h.ai, on: h.ai }), () => {}) }, [attempt])

  // Re-read the whole call whenever it grows. A newer run cancels the older one.
  useEffect(() => {
    if (!lines.length) { setAnalysis(null); setStages({}); return }
    const stop = new AbortController()
    setStages({})
    setError(null)
    analyzeCall(building, lines, ai.on, e => {
      if (e.type === 'stage' && !stop.signal.aborted) setStages(s => ({ ...s, [e.stage]: { status: e.status, ms: e.ms, detail: e.detail } }))
    }, stop.signal).then(a => {
      if (stop.signal.aborted) return
      const key = `${scenarioId}:${building.id}`
      setSeen(lastIds.current.key === key ? lastIds.current.ids : new Set(a.facts.map(f => f.id + f.roomId)))
      lastIds.current = { key, ids: new Set(a.facts.map(f => f.id + f.roomId)) }
      setAnalysis(a)
    }, (e: Error) => { if (!stop.signal.aborted) setError(e.message === 'Failed to fetch' ? 'The server did not answer. Is it running?' : e.message) })
    return () => stop.abort()
  }, [building, lines, ai.on, attempt, scenarioId])

  const resetView = () => { setGuess(null); setTargetId(null); setEntryId(null); setWayOut(false); setFocusLine(null); setWalk(null); setPlaying(false) }
  const pickScenario = (id: string) => { if (id === scenarioId) return; setScenarioId(id); setHeard(1); setAnalysis(null); setFloor('all'); resetView() }

  // Only trust an analysis that belongs to what's on screen.
  const current = analysis && analysis.building.id === building.id ? analysis : null
  const view = useMemo(() => {
    if (!current || !targetId) return current
    const next = plan(current.building, current.lines, current.facts, current.denials, targetId)
    return { ...next, ai: current.ai, briefing: current.ai.briefing ? current.briefing : next.briefing }
  }, [current, targetId])

  const revealed = !practice || guess !== null
  const options = view ? (wayOut ? view.exits : view.entries) : []
  const chosen = options.find(o => o.openingId === entryId) ?? options[0] ?? null
  const route = revealed ? chosen?.route ?? null : null
  const walking = walk !== null && route !== null

  useEffect(() => {
    if (!playing || !route) return
    const total = routeLength(route)
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const step = ((now - last) / 1000) * 5 / total
      last = now
      setWalk(w => Math.min((w ?? 0) + step, 1))
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, route])
  useEffect(() => { if (walk !== null && walk >= 1) setPlaying(false) }, [walk])

  const startWalk = () => {
    setWalk(0)
    setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  }
  const floors = floorsOf(building)
  const here = walking ? along(route, walk * (1 - Math.min(8 / routeLength(route), 0.4))) : null
  const room = here ? roomAt(building, here.x, here.y, Math.round(here.floor)) : null
  const roomReports = room && view ? view.facts.filter(f => f.roomId === room.id && !['locked', 'blocked', 'unlocked'].includes(f.kind)) : []

  return (
    <div className="app">
      <header>
        <h1>Threshold</h1>
        <p className="only">For training only. Not for live calls.</p>
        <div className="seg" role="group" aria-label="Mode">
          <button aria-pressed={practice} onClick={() => { setPractice(true); setGuess(null); setWalk(null); setPlaying(false) }}>Practice</button>
          <button aria-pressed={!practice} onClick={() => setPractice(false)}>Show the plan</button>
        </div>
        <label className={`ai ${ai.ready ? '' : 'off'}`} title={ai.ready ? 'Sends the call text to the Claude API' : 'Add credentials to turn this on. See the README.'}>
          <input type="checkbox" checked={ai.on} disabled={!ai.ready} onChange={e => setAi(a => ({ ...a, on: e.target.checked }))} />
          {ai.ready ? 'Read calls with AI' : 'AI off, using built-in rules'}
        </label>
      </header>

      <CallPanel
        scenario={scenario} scenarioId={scenarioId} onScenario={pickScenario} building={building} lines={lines} analysis={view} seen={seen}
        hideAnswers={!revealed} focusLine={focusLine} stages={stages} error={error} onRetry={() => setAttempt(n => n + 1)}
        more={scenario ? scenario.updates.length - heard : 0}
        onMore={() => { resetView(); setHeard(h => h + 1) }}
        custom={custom} onCustom={setCustom} aiReady={ai.ready}
        onRun={() => { resetView(); setCustomLines(parseTyped(custom.text)) }}
      />

      <main>
        <Scene building={building} facts={view?.facts ?? []} route={route} selectedEntry={revealed ? chosen?.openingId ?? null : entryId}
          onSelectEntry={setEntryId} floor={floor} showReports={showReports} walk={walking ? walk : null} />
        {!walking && (
          <div className="tools">
            {floors.length > 1 && (
              <div className="seg" role="group" aria-label="Floor">
                <button aria-pressed={floor === 'all'} onClick={() => setFloor('all')}>All floors</button>
                {floors.map((f, i) => <button key={f} aria-pressed={floor === f} onClick={() => setFloor(f)}>{i === 0 ? 'Ground' : i === 1 ? 'Upstairs' : `Floor ${i + 1}`}</button>)}
              </div>
            )}
            <label className="check"><input type="checkbox" checked={showReports} onChange={e => setShowReports(e.target.checked)} />Show reports</label>
            {route && <button className="btn" onClick={startWalk}>Walk the route</button>}
          </div>
        )}
        {walking && (
          <div className="walkbar">
            <div className="where" aria-live="polite">
              <strong>{room?.name ?? 'Outside'}</strong>
              {roomReports.length > 0 && <span>{roomReports.map(f => f.label).join('. ')}</span>}
            </div>
            <div className="row">
              <button className="btn" onClick={() => { if (walk >= 1) setWalk(0); setPlaying(p => !p || walk >= 1) }}>{playing ? 'Pause' : walk >= 1 ? 'Again' : 'Play'}</button>
              <input type="range" min={0} max={1} step={0.005} value={walk} aria-label="Position on the route" onChange={e => { setPlaying(false); setWalk(Number(e.target.value)) }} />
              <button className="btn quiet" onClick={() => { setWalk(null); setPlaying(false) }}>Back to the model</button>
            </div>
          </div>
        )}
      </main>

      <PlanPanel
        building={building} analysis={view} revealed={revealed} guess={guess} empty={!lines.length}
        doors={building.openings.filter(isExterior)} entryId={revealed ? chosen?.openingId ?? null : entryId} onEntry={setEntryId}
        onGuess={(code: DecisionCode) => { setGuess({ code, entryId }); setEntryId(null) }}
        targetId={targetId} onTarget={id => { setTargetId(id); setEntryId(null) }}
        wayOut={wayOut} onWayOut={v => { setWayOut(v); setEntryId(null) }} chosen={chosen} options={options}
        onSource={setFocusLine} floorName={id => (floors.length > 1 && roomById(building, id)?.floor !== floors[0] ? 'upstairs' : '')}
      />
    </div>
  )
}
