import { useEffect, useState } from 'react'
import { FORSYTH_HUBS } from '../shared/forsyth.ts'

type GuideTab = 'overview' | 'demo' | 'contacts'

interface Props {
  open: boolean
  onClose: () => void
  onJump: (action: 'food-drive' | 'map' | 'custom') => void
}

const DEMO_STEPS = [
  {
    time: '0:00 – 0:20',
    title: 'Hook & community need',
    say: 'Volunteer CERT teams, community centers, and small departments in Forsyth County cannot afford expensive VR simulators. Threshold lets anyone train on 911 triage, staging, and 3D routing right in a browser.',
    action: null,
  },
  {
    time: '0:20 – 0:50',
    title: 'Show the Forsyth County staging map',
    say: 'These are real public Forsyth County hubs—Fire HQ, Sheriff HQ, CERT North Precinct, Northside Hospital Forsyth—with straight-line distances to fictional training drill zones. No real private homes are mapped.',
    action: { label: 'Open Forsyth map', kind: 'map' as const },
  },
  {
    time: '0:50 – 1:25',
    title: 'Run the community food-drive drill',
    say: 'Six seniors with walkers are inside during a Saturday food drive kitchen fire. Make a decision in Practice mode, compare with the deterministic plan, click Walk the route, then trigger Caller has an update and read the radio briefing aloud.',
    action: { label: 'Load Food Drive drill', kind: 'food-drive' as const },
  },
  {
    time: '1:25 – 1:55',
    title: 'Live voice 911 call + anti-hallucination proof',
    say: 'Speak or load a messy call. Groq Whisper transcribes it live, Groq gpt-oss-120b extracts quotes, and our verifier throws out any quote not in the transcript—so fixed rules always own every route and decision.',
    action: { label: 'Open Your own call', kind: 'custom' as const },
  },
  {
    time: '1:55 – 2:00',
    title: 'Close',
    say: 'Safe for training only, zero real addresses exposed, zero lock-in—built for Forsyth County, ready for any community.',
    action: null,
  },
]

export function GuideModal({ open, onClose, onJump }: Props) {
  const [tab, setTab] = useState<GuideTab>('overview')

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="guide-title" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2 id="guide-title">Threshold · Forsyth County</h2>
            <p>Judge overview, 2-minute demo script, and local Cumming, GA contacts.</p>
          </div>
          <button type="button" className="btn quiet" onClick={onClose}>Close</button>
        </div>

        <div className="tabs modal-tabs" role="tablist" aria-label="Guide sections">
          {([['overview', 'Why it matters'], ['demo', '2-min demo script'], ['contacts', 'Forsyth contacts']] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        <div className="modal-body">
          {tab === 'overview' && (
            <div className="guide-grid">
              <div className="pipeline" aria-label="Verified AI pipeline">
                <span className="pipe-step"><strong>1. Call</strong><small>Text or Groq Whisper</small></span>
                <span className="pipe-arrow" aria-hidden="true">→</span>
                <span className="pipe-step"><strong>2. Parse</strong><small>Groq gpt-oss-120b</small></span>
                <span className="pipe-arrow" aria-hidden="true">→</span>
                <span className="pipe-step pipe-guard"><strong>3. Quote Guard</strong><small>Drops ungrounded claims</small></span>
                <span className="pipe-arrow" aria-hidden="true">→</span>
                <span className="pipe-step"><strong>4. Route</strong><small>Weighted 3D graph</small></span>
                <span className="pipe-arrow" aria-hidden="true">→</span>
                <span className="pipe-step"><strong>5. Brief</strong><small>Radio read-aloud</small></span>
              </div>

              <div className="guide-cols">
                <article>
                  <h3>Built for community safety</h3>
                  <p>Gives <strong>Forsyth County CERT volunteers</strong>, community center staff, and local trainees an accessible browser tool to practice emergency triage, hazard awareness, and staging before a real crisis.</p>
                </article>
                <article>
                  <h3>Not a thin AI wrapper</h3>
                  <p>AI handles messy human speech and transcripts, <strong>never the safety decision</strong>. Every extracted fact must match an exact caller quote; hallucinated rooms or claims are automatically dropped and counted on screen.</p>
                </article>
                <article>
                  <h3>Privacy &amp; safety by design</h3>
                  <p>Public civic hubs (Fire HQ, Sheriff HQ, Hospital, CERT) appear on the map for context, while <strong>all drill buildings and addresses are fictional</strong> so the tool can never be used to case real private homes.</p>
                </article>
                <article>
                  <h3>Dual-hackathon ready</h3>
                  <p>Built for <strong>GenHacks Open</strong> (Community Impact &amp; Execution) and <strong>ForgeHacks Dec 2026</strong> (AI for Social Good — verified multi-model AI + deterministic engine).</p>
                </article>
              </div>
            </div>
          )}

          {tab === 'demo' && (
            <ol className="demo-list">
              {DEMO_STEPS.map((s, i) => (
                <li key={i}>
                  <span className="demo-time">{s.time}</span>
                  <div>
                    <strong>{s.title}</strong>
                    <p>{s.say}</p>
                    {s.action && (
                      <button type="button" className="btn quiet demo-btn" onClick={() => { onJump(s.action!.kind); onClose() }}>
                        {s.action.label}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}

          {tab === 'contacts' && (
            <div className="contact-list">
              <p className="hint">In an actual emergency in Forsyth County, always dial <strong>911</strong>. Below are public non-emergency lines and staging hubs shown on the map.</p>
              <ul>
                {FORSYTH_HUBS.map(h => (
                  <li key={h.id}>
                    <div>
                      <strong>{h.name}</strong>
                      <span>{h.address}</span>
                      <small>{h.note}</small>
                    </div>
                    {h.phone ? <a className="phone-pill" href={`tel:${h.phone.replace(/\D/g, '')}`}>{h.phone}</a> : <span className="phone-pill muted">Public hub</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
