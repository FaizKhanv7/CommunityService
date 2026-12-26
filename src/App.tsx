import { useEffect, useMemo, useRef, useState } from 'react'
import { BUILDINGS } from '../shared/buildings.ts'
import { plan } from '../shared/engine.ts'
import { isExterior, roomById } from '../shared/route.ts'
import { SCENARIOS } from '../shared/scenarios.ts'
import type { Analysis, Building, DecisionCode, Line, StageId } from '../shared/types.ts'
import { analyzeCall, health } from './api.ts'
import { CallPanel, type Stage } from './CallPanel.tsx'
import { CountyMap } from './CountyMap.tsx'
import { GuideModal } from './GuideModal.tsx'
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
  const [ai, setAi] = useState<{ ready: boolean; on: boolean; provider: string | null; transcribe: boolean }>({ ready: false, on: false, provider: null, transcribe: false })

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
  const showReports = true
  const [walk, setWalk] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [stageView, setStageView] = useState<'3d' | 'map'>('3d')
  const [guideOpen, setGuideOpen] = useState(false)

  const scenario = SCENARIOS.find(s => s.id === scenarioId) ?? null
  const building = scenario ? BUILDINGS.find(b => b.id === scenario.buildingId)! : custom.building
  const lines = useMemo(() => (scenario ? scenario.updates.slice(0, heard).flat() : customLines), [scenario, heard, customLines])
  const lastIds = useRef<{ key: string; ids: Set<string> }>({ key: '', ids: new Set() })

  useEffect(() => { health().then(h => setAi({ ready: h.ai, on: h.ai, provider: h.provider ?? null, transcribe: !!h.transcribe }), () => {}) }, [attempt])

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

  const step = !lines.length ? 1 : !revealed ? 2 : 3

  return (
    <div className="app">
      <header>
        <div className="brand">
          <h1>Threshold</h1>
          <span className="county-tag">Forsyth County, GA</span>
        </div>
        <nav className="stepper" aria-label="How to use">
          <span className={step === 1 ? 'cur' : 'done'}><b>1</b> Pick a call</span>
          <span className="sep" aria-hidden="true">›</span>
          <span className={step === 2 ? 'cur' : step > 2 ? 'done' : ''}><b>2</b> Make your call</span>
          <span className="sep" aria-hidden="true">›</span>
          <span className={step === 3 ? 'cur' : ''}><b>3</b> Walk the route</span>
        </nav>
        <div className="head-right">
          <span className={`ai-pill ${ai.ready && ai.on ? 'live' : ''}`} title={ai.ready ? `Using ${ai.provider ?? 'AI'} with quote verification` : 'Running on built-in rules'}>
            {ai.ready && ai.on && <span className="ai-dot" aria-hidden="true" />}
            {ai.ready ? 'AI ready' : 'Offline rules'}
          </span>
          <button type="button" className="head-btn" onClick={() => setGuideOpen(true)}>How it works</button>
        </div>
      </header>

      <CallPanel
        scenario={scenario} scenarioId={scenarioId} onScenario={pickScenario} building={building} lines={lines} analysis={view} seen={seen}
        hideAnswers={!revealed} focusLine={focusLine} stages={stages} error={error} onRetry={() => setAttempt(n => n + 1)}
        more={scenario ? scenario.updates.length - heard : 0}
        onMore={() => { resetView(); setHeard(h => h + 1) }}
        custom={custom} onCustom={setCustom} aiReady={ai.ready} canTranscribe={ai.transcribe}
        onRun={() => { resetView(); setCustomLines(parseTyped(custom.text)) }}
      />

      <main>
        {stageView === 'map' && !walking ? (
          <CountyMap scenarioId={scenarioId} onSelectScenario={pickScenario} onOpen3D={() => setStageView('3d')} />
        ) : (
          <Scene building={building} facts={view?.facts ?? []} route={route} selectedEntry={revealed ? chosen?.openingId ?? null : entryId}
            onSelectEntry={setEntryId} floor={floor} showReports={showReports} walk={walking ? walk : null} />
        )}
        {!walking && (
          <div className="tools">
            <div className="seg" role="group" aria-label="View">
              <button aria-pressed={stageView === '3d'} onClick={() => setStageView('3d')}>3D building</button>
              <button aria-pressed={stageView === 'map'} onClick={() => setStageView('map')}>Forsyth map</button>
            </div>
            {stageView === '3d' && floors.length > 1 && (
              <div className="seg" role="group" aria-label="Floor">
                <button aria-pressed={floor === 'all'} onClick={() => setFloor('all')}>All</button>
                {floors.map((f, i) => <button key={f} aria-pressed={floor === f} onClick={() => setFloor(f)}>{i === 0 ? 'Floor 1' : `Floor ${i + 1}`}</button>)}
              </div>
            )}
            {stageView === '3d' && route && <button className="btn walk-cta" onClick={startWalk}>Walk the route →</button>}
          </div>
        )}
        {!walking && stageView === '3d' && (
          <div className="legend" aria-label="3D model legend">
            <span><i style={{ background: '#c23f16' }} />Fire</span>
            <span><i style={{ background: '#59626a' }} />Smoke</span>
            <span><i style={{ background: '#776700' }} />Gas</span>
            <span><i style={{ background: '#0b6f61' }} />Needs help</span>
            <span><i style={{ background: '#a3123a' }} />Threat</span>
            <span><i style={{ background: '#1f4fd8' }} />Route</span>
            <em className="legend-tip">Drag to orbit · Scroll to zoom</em>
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
        onSkip={() => setPractice(false)}
        onPractice={() => { setPractice(true); setGuess(null); setWalk(null); setPlaying(false) }}
        targetId={targetId} onTarget={id => { setTargetId(id); setEntryId(null) }}
        wayOut={wayOut} onWayOut={v => { setWayOut(v); setEntryId(null) }} chosen={chosen} options={options}
        onSource={setFocusLine} floorName={id => (floors.length > 1 && roomById(building, id)?.floor !== floors[0] ? 'upstairs' : '')}
      />
      <GuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onJump={action => {
          if (action === 'map') {
            setStageView('map')
          } else if (action === 'food-drive') {
            pickScenario('food-drive')
            setStageView('3d')
          } else {
            pickScenario('custom')
            setStageView('3d')
          }
        }}
      />
    </div>
  )
}
