import { useState } from 'react'
import { lower, openingById, sideOf } from '../shared/route.ts'
import type { Analysis, Building, DecisionCode, EntryOption, Opening } from '../shared/types.ts'

export interface Guess { code: DecisionCode; entryId: string | null }

const CHOICES: [DecisionCode, string, string][] = [
  ['enter', 'Go in now', 'Waiting costs lives'],
  ['stage', 'Hold for the fire crew', 'The air or the building could kill you'],
  ['contain', 'Contain and negotiate', 'Nobody else is in danger'],
  ['undetermined', 'Commander to decide', 'Too much is unknown or in conflict'],
]
const POSITION = { go: 'Go in', hold: 'Wait', 'no-go': "Don't go in", unknown: "Can't say" }

interface Props {
  building: Building; analysis: Analysis | null; revealed: boolean; guess: Guess | null; empty: boolean
  doors: Opening[]; entryId: string | null; onEntry: (id: string) => void; onGuess: (code: DecisionCode) => void
  onSkip: () => void; onPractice: () => void
  targetId: string | null; onTarget: (id: string) => void
  wayOut: boolean; onWayOut: (v: boolean) => void; chosen: EntryOption | null; options: EntryOption[]
  onSource: (line: number) => void; floorName: (roomId: string) => string
}

export function PlanPanel(p: Props) {
  if (!p.analysis) {
    return <section className="panel plan" aria-label="The plan"><p className="blank">{p.empty ? 'Type a call on the left to build a plan.' : 'Reading the call…'}</p></section>
  }
  return p.revealed ? <Plan {...p} analysis={p.analysis} /> : <YourCall key={p.analysis.lines.length} {...p} analysis={p.analysis} />
}

function YourCall(p: Props & { analysis: Analysis }) {
  const [code, setCode] = useState<DecisionCode | null>(null)
  return (
    <section className="panel plan" aria-label="Your call">
      <form className="yours" onSubmit={e => { e.preventDefault(); if (code) p.onGuess(code) }}>
        <div className="panel-kicker">Step 2 · Make your call</div>
        <h2>What would you do?</h2>
        <p>Read the call on the left and look at the 3D building. Pick your answer to unlock the safest route.</p>
        <fieldset>
          <legend>Choose a decision</legend>
          {CHOICES.map(([id, title, why]) => (
            <label key={id} className={`choice${code === id ? ' picked' : ''}`}><input type="radio" name="code" checked={code === id} onChange={() => setCode(id)} /><span><strong>{title}</strong>{why}</span></label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Which door would you use? <small className="opt-tag">Optional</small></legend>
          <p className="hint">Pick below, or click any arrow on the 3D building.</p>
          <div className="doors">
            {p.doors.map(o => (
              <label key={o.id} className={p.entryId === o.id ? 'picked' : ''}><input type="radio" name="door" checked={p.entryId === o.id} onChange={() => p.onEntry(o.id)} /><span>{o.name}</span></label>
            ))}
          </div>
        </fieldset>
        <button className="btn wide" disabled={!code}>See the recommended plan →</button>
        <button type="button" className="link skip-link" onClick={p.onSkip}>Skip quiz and show the plan</button>
      </form>
    </section>
  )
}

function Debrief({ analysis: a, guess, building }: { analysis: Analysis; guess: Guess; building: Building }) {
  const same = guess.code === a.decision.code
  const mine = CHOICES.find(c => c[0] === guess.code)![1]
  const rank = a.entries.findIndex(e => e.openingId === guess.entryId)
  const entry = rank >= 0 ? a.entries[rank] : null
  const name = guess.entryId ? lower(openingById(building, guess.entryId)!.name) : null
  const best = a.entries[0]?.route ? lower(openingById(building, a.entries[0].openingId)!.name) : null
  return (
    <div className="debrief">
      <div className="debrief-head">
        <h3>Your call</h3>
        <span className={`match-pill ${same && rank === 0 ? 'good' : same ? 'ok' : 'diff'}`}>
          {same && rank === 0 ? 'Exact match' : same ? 'Right call' : 'Compare reasoning'}
        </span>
      </div>
      <p>{same ? <>You chose <strong>{lower(mine)}</strong>, the same as the plan.</> : <>You chose <strong>{lower(mine)}</strong>. The plan says <strong>{lower(a.decision.title)}</strong>.</>}</p>
      {entry && (
        <p>
          {rank === 0 && entry.route ? <>The <strong>{name}</strong> is also the plan's first choice.</>
            : entry.route ? <>The <strong>{name}</strong> works, but ranks {rank + 1} of {a.entries.length}. The plan prefers the {best}.{entry.route.concerns.length ? ` Your way in: ${entry.route.concerns.map(lower).join(', ')}.` : ''}</>
            : <>The <strong>{name}</strong> doesn't work. {entry.blockedBy}.</>}
        </p>
      )}
      <p className="hint">The plan follows simple rules. If you disagree, talk through why.</p>
    </div>
  )
}

type Tab = 'route' | 'briefing' | 'views'

function Plan(p: Props & { analysis: Analysis }) {
  const [tab, setTab] = useState<Tab>('route')
  const [all, setAll] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const a = p.analysis
  const route = p.chosen?.route ?? null
  const target = a.targets.find(t => t.factId === p.targetId) ?? a.targets[0]
  const shown = all ? p.options : p.options.slice(0, 4)
  const selectedHidden = p.chosen && !shown.includes(p.chosen)

  const toggleSpeak = () => {
    if (!('speechSynthesis' in window)) return
    if (speaking) {
      window.speechSynthesis.cancel()
      setSpeaking(false)
      return
    }
    window.speechSynthesis.cancel()
    const text = a.briefing.map(l => l.text).join(' ')
    const u = new SpeechSynthesisUtterance(text)
    u.rate = 1.02
    u.onend = () => setSpeaking(false)
    u.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(u)
  }

  return (
    <section className="panel plan" aria-label="The plan">
      <div className={`decision d-${a.decision.code}`}>
        <div className="dec-top">
          <span>Step 3 · Recommended plan</span>
          <button type="button" className="dec-reset" onClick={p.onPractice}>Try quiz again</button>
        </div>
        <h2>{a.decision.title}</h2>
        <p>{a.decision.reason}</p>
      </div>
      {a.decision.dissent.length > 0 && <p className="dissent"><strong>The case against.</strong> {a.decision.dissent.join('. ')}.</p>}
      {p.guess && <Debrief analysis={a} guess={p.guess} building={p.building} />}

      <div className="tabs" role="tablist" aria-label="Plan sections">
        {([['route', 'Best route'], ['briefing', 'Briefing'], ['views', 'Why?']] as const).map(([id, name]) => (
          <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="tabpanel" onClick={() => setTab(id)}>{name}</button>
        ))}
      </div>

      <div id="tabpanel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'route' && (!target ? (
          <p className="blank">Nobody's location is known, so there's nowhere to plan a route to. Ask the caller first.</p>
        ) : (
          <>
            <div className="routehead">
              {a.targets.length > 1
                ? <select aria-label="Who to reach" value={target.factId} onChange={e => p.onTarget(e.target.value)}>{a.targets.map(t => <option key={t.factId} value={t.factId}>{t.label}</option>)}</select>
                : <strong>{target.label} {p.floorName(target.roomId)}</strong>}
              <div className="seg" role="group" aria-label="Direction">
                <button aria-pressed={!p.wayOut} onClick={() => p.onWayOut(false)}>Way in</button>
                <button aria-pressed={p.wayOut} onClick={() => p.onWayOut(true)}>Way out</button>
              </div>
            </div>
            {route ? <ol className="steps">{route.steps.map((s, i) => <li key={i}>{s.text}</li>)}</ol> : <p className="blank">{p.chosen?.blockedBy ? `This way doesn't work. ${p.chosen.blockedBy}.` : 'No usable way.'}</p>}
            <h3>{p.wayOut ? 'Ways out, best first' : 'Ways in, best first'}</h3>
            <div className="options">
              {[...shown, ...(selectedHidden ? [p.chosen!] : [])].map(o => {
                const opening = openingById(p.building, o.openingId)!
                return (
                  <label key={o.openingId} className={o.route ? '' : 'shut'}>
                    <input type="radio" name="option" checked={p.chosen?.openingId === o.openingId} onChange={() => p.onEntry(o.openingId)} />
                    <span>
                      <strong>{opening.name}</strong>
                      <em>{o.route ? `${o.route.distance} ft inside, ${sideOf(p.building, opening)}` : 'Unusable'}</em>
                      <small>{o.route ? o.route.concerns.join('. ') || 'No reported hazard on the way' : o.blockedBy}</small>
                    </span>
                  </label>
                )
              })}
            </div>
            {p.options.length > 4 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${p.options.length}`}</button>}
          </>
        ))}

        {tab === 'briefing' && (
          <>
            {'speechSynthesis' in window && (
              <div className="brief-tools">
                <button type="button" className="btn quiet" onClick={toggleSpeak}>
                  {speaking ? 'Stop radio briefing' : 'Read briefing aloud'}
                </button>
              </div>
            )}
            {([['situation', 'What we know'], ['action', 'What to do'], ['watch', 'Watch for']] as const).map(([section, title]) => {
              const rows = a.briefing.filter(l => l.section === section)
              return rows.length > 0 && (
                <div key={section} className="brief">
                  <h3>{title}</h3>
                  <ul>
                    {rows.map((l, i) => {
                      const cited = l.sources.map(s => a.facts.find(f => f.id === s)?.line).filter(n => n !== undefined)
                      return <li key={i}>{l.text}{' '}{section === 'situation' && cited.length > 0 && <button className="link" onClick={() => p.onSource(cited[0])}>Show in call</button>}</li>
                    })}
                  </ul>
                </div>
              )
            })}
            <div className="brief">
              <h3>Ask the caller next</h3>
              <ul>{a.questions.map(q => <li key={q}>{q}</li>)}</ul>
            </div>
          </>
        )}

        {tab === 'views' && (
          <ul className="views">
            {a.assessments.map(v => (
              <li key={v.agent}>
                <div><h3>{v.name}</h3><span className={`pos p-${v.position}`}>{POSITION[v.position]}</span></div>
                <p><strong>{v.headline}.</strong> {v.reasons.map(r => r.text).join(' ')}</p>
                <small>{v.confidence >= 0.8 ? 'High' : v.confidence >= 0.6 ? 'Medium' : 'Low'} confidence</small>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
