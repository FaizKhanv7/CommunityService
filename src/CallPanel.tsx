import { useEffect, useRef, useState } from 'react'
import { BUILDINGS } from '../shared/buildings.ts'
import { SCENARIOS } from '../shared/scenarios.ts'
import type { Analysis, Building, Line, Scenario, StageId } from '../shared/types.ts'
import { checkBuilding } from '../shared/validate.ts'
import { readPlanImage, transcribeCall } from './api.ts'

export interface Stage { status: 'running' | 'done'; ms?: number; detail?: string }
const STAGES: [StageId, string][] = [['read', 'Read the call'], ['map', 'Map the building'], ['route', 'Rank the ways in'], ['assess', 'Weigh it up'], ['brief', 'Write the briefing']]

interface Props {
  scenario: Scenario | null; scenarioId: string; onScenario: (id: string) => void
  building: Building; lines: Line[]; analysis: Analysis | null; seen: Set<string>; focusLine: number | null
  stages: Partial<Record<StageId, Stage>>; error: string | null; onRetry: () => void
  /** Practice mode, before the trainee has answered. */
  hideAnswers: boolean
  more: number; onMore: () => void
  custom: { building: Building; text: string }; onCustom: (c: { building: Building; text: string }) => void; onRun: () => void; aiReady: boolean; canTranscribe: boolean
}

/** Splits a line so every quoted sentence can be marked in place. */
function Marked({ text, quotes }: { text: string; quotes: { quote: string; kind: string; fresh: boolean }[] }) {
  const marks = quotes
    .map(q => ({ ...q, at: text.indexOf(q.quote) }))
    .filter(q => q.at >= 0)
    .sort((a, b) => a.at - b.at || b.quote.length - a.quote.length)
  const out = []
  let from = 0
  for (const m of marks) {
    if (m.at < from) continue
    out.push(text.slice(from, m.at), <mark key={m.at} className={`k-${m.kind}${m.fresh ? ' fresh' : ''}`}>{m.quote}</mark>)
    from = m.at + m.quote.length
  }
  return <>{out}{text.slice(from)}</>
}

export function CallPanel(p: Props) {
  const list = useRef<HTMLOListElement>(null)
  // Follow the call as it grows, but don't move the page when an incident first opens.
  const shown = useRef({ id: p.scenarioId, count: p.lines.length })
  useEffect(() => {
    const grew = shown.current.id === p.scenarioId && p.lines.length > shown.current.count
    shown.current = { id: p.scenarioId, count: p.lines.length }
    if (grew && p.scenario) list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })
  }, [p.lines, p.scenarioId, p.scenario])
  useEffect(() => {
    if (p.focusLine !== null) list.current?.children[p.focusLine]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [p.focusLine])
  const reports = p.analysis?.facts ?? []

  return (
    <section className="panel call" aria-label="The call">
      <div className="panel-kicker">Step 1 · Read the 911 call</div>
      <div className="pick">
        <label htmlFor="scenario">Choose a training scenario</label>
        <select id="scenario" value={p.scenarioId} onChange={e => p.onScenario(e.target.value)}>
          {SCENARIOS.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
          <option value="custom">Your own call (voice or text)</option>
        </select>
        <p className="scenario-meta"><strong>{p.building.name}</strong> · {p.scenario ? p.scenario.brief : 'Speak or type a fictional emergency call.'}</p>
      </div>

      {!p.scenario && <CustomForm {...p} />}

      {p.lines.length > 0 && (
        <ol className="lines" ref={list}>
          {p.lines.map((l, i) => (
            <li key={i} className={`${l.speaker}${p.focusLine === i ? ' focus' : ''}`}>
              <span className="who">{l.speaker === 'caller' ? 'Caller' : 'Dispatch'}</span>
              <p><Marked text={l.text} quotes={reports.filter(f => f.line === i).map(f => ({ quote: f.quote, kind: f.kind, fresh: !p.seen.has(f.id + f.roomId) }))} /></p>
            </li>
          ))}
        </ol>
      )}

      {p.more > 0 && <button className="btn wide" onClick={p.onMore}>Caller has an update</button>}
      {p.scenario && p.more === 0 && <p className="end">The caller has hung up.</p>}
      {(p.analysis?.denials.length ?? 0) > 0 && (
        <p className="denied"><strong>Ruled out by the caller, not checked:</strong> {p.analysis!.denials.join(' ')}</p>
      )}

      {p.error ? (
        <div className="error" role="alert"><p>{p.error}</p><button className="btn" onClick={p.onRetry}>Try again</button></div>
      ) : null}
      {p.analysis?.ai.note && <p className="denied">{p.analysis.ai.note}</p>}
      <div className="call-foot">
        {p.analysis && (p.analysis.ai.parse || p.analysis.ai.briefing) && (
          <div className="trust" aria-label="AI verification">
            <span><strong>Verified</strong> · {p.analysis.facts.length} exact quote{p.analysis.facts.length === 1 ? '' : 's'}</span>
            <span className={p.analysis.ai.dropped > 0 ? 'warn' : ''}>{p.analysis.ai.dropped} rejected</span>
          </div>
        )}
        {p.lines.length > 0 && !p.error && (
          <details className="checks-drop">
            <summary>How this was analyzed</summary>
            <ul className="stages" aria-label="Analysis progress">
              {STAGES.map(([id, name]) => {
                const s = p.stages[id]
                return <li key={id} className={s?.status ?? 'waiting'}><span>{name}</span><span>{s?.status === 'done' ? (p.hideAnswers && id !== 'read' && id !== 'map' ? 'Done' : s.detail) : s ? 'Working' : ''}</span></li>
              })}
            </ul>
          </details>
        )}
      </div>
    </section>
  )
}

function CustomForm(p: Props) {
  const [busy, setBusy] = useState(false)
  const [recording, setRecording] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const uploaded = !BUILDINGS.some(b => b.id === p.custom.building.id)

  const toggleMic = async () => {
    setMessage(null)
    if (recording && recorder.current) {
      recorder.current.stop()
      setRecording(false)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      chunks.current = []
      mr.ondataavailable = e => { if (e.data.size > 0) chunks.current.push(e.data) }
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop())
        const blob = new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' })
        setTranscribing(true)
        try {
          const text = await transcribeCall(blob)
          if (text) p.onCustom({ ...p.custom, text: p.custom.text.trim() ? `${p.custom.text.trim()}\n${text}` : text })
          else setMessage('No speech detected. Try speaking closer to the mic.')
        } catch (e) {
          setMessage(e instanceof Error ? e.message : 'Voice transcription failed.')
        } finally {
          setTranscribing(false)
        }
      }
      recorder.current = mr
      mr.start()
      setRecording(true)
    } catch {
      setMessage('Microphone access was denied. Type the call instead.')
    }
  }

  const load = async (file: File) => {
    setMessage(null)
    setBusy(true)
    try {
      let building: Building
      let note = ''
      if (file.type.startsWith('image/')) {
        const r = await readPlanImage(file)
        if (r.problems.length) throw new Error(`The traced plan has mistakes: ${r.problems.slice(0, 2).join(' ')} Try a cleaner image.`)
        building = r.building
        note = r.unsure.length ? `Check these: ${r.unsure.join(' ')}` : 'Compare the model with your image before you use it.'
      } else {
        let data: Building
        try { data = JSON.parse(await file.text()) as Building } catch { throw new Error("That file isn't valid JSON.") }
        if (!Array.isArray(data?.rooms) || !Array.isArray(data?.openings)) throw new Error('A plan file needs "rooms" and "openings". See the README.')
        const problems = checkBuilding(data)
        if (problems.length) throw new Error(problems.slice(0, 2).join(' '))
        building = { ...data, id: `file-${file.name}`.slice(0, 60), name: data.name ?? file.name, address: data.address ?? file.name, summary: data.summary ?? 'Loaded from a file' }
      }
      p.onCustom({ ...p.custom, building })
      setMessage(note || null)
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'That file could not be read.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="custom" onSubmit={e => { e.preventDefault(); p.onRun() }}>
      <label htmlFor="building">Building</label>
      <select id="building" value={p.custom.building.id} onChange={e => p.onCustom({ ...p.custom, building: BUILDINGS.find(b => b.id === e.target.value) ?? p.custom.building })}>
        {BUILDINGS.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        {uploaded && <option value={p.custom.building.id}>{p.custom.building.name}</option>}
      </select>
      <label className="file">
        <span>{busy ? 'Reading the plan…' : p.aiReady ? 'Load a floor plan (image or JSON)' : 'Load a floor plan (JSON)'}</span>
        <input type="file" disabled={busy} accept={p.aiReady ? 'image/png,image/jpeg,image/webp,.json' : '.json'}
          onChange={e => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = '' }} />
      </label>
      {message && <p className="denied" role="status">{message}</p>}
      <div className="row-label">
        <label htmlFor="text">What the caller says</label>
        {p.canTranscribe && (
          <button type="button" className={`mic${recording ? ' live' : ''}`} disabled={transcribing} onClick={() => void toggleMic()}>
            {transcribing ? 'Transcribing…' : recording ? 'Stop mic' : 'Speak call'}
          </button>
        )}
      </div>
      <textarea id="text" rows={6} value={p.custom.text} onChange={e => p.onCustom({ ...p.custom, text: e.target.value })}
        placeholder={"There's a fire in the kitchen.\nMy son is trapped in the back bedroom."} />
      <p className="hint">One line per sentence or turn. Start a line with "Dispatch:" for questions. Use made-up details, never a real call.</p>
      <div className="custom-actions">
        <button type="button" className="btn quiet" onClick={() => p.onCustom({
          building: BUILDINGS.find(b => b.id === 'house') ?? p.custom.building,
          text: "Dispatch: 911, what's the emergency?\nI smell gas in the garage and there are sparks by the laundry door.\nMy dad collapsed in the living room and isn't responding.\nThe front door is locked.",
        })}>Load sample call</button>
        <button className="btn" disabled={!p.custom.text.trim()}>Build the plan</button>
      </div>
    </form>
  )
}
