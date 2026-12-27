/** Light editorial onboarding sections + dark dusk closing banner matching the reference design. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GUIDES } from './Hero.tsx'

interface StepDef {
  num: string
  title: string
  short: string
  body: string
  caption: string
  image: string
  alt: string
  wallGuide?: boolean
  ctaLabel?: string
}

const STEPS: StepDef[] = [
  {
    num: '1',
    title: 'Add a photo',
    short: 'One wall, from the ground to the roof',
    body: 'Stand back until one whole wall fits in the frame, from the grass to the roof edge. Take a photo or choose one you already have. You can add up to four, one for each side of the house.',
    caption: 'Step 1 of 4. The example house, photographed the way yours should be.',
    image: '/example/house.jpg',
    alt: 'The example house showing the roof edge and where the wall meets the ground',
    wallGuide: true,
  },
  {
    num: '2',
    title: 'Check the flags',
    short: 'Pick a flag to see why it matters',
    body: 'We flag what sits within five feet of the wall and could burn, float, blow away or fall over. Pick a flag to see why it matters. If we got one wrong, remove it or add your own. You can also drag the corners to move the pink line.',
    caption: 'Step 2 of 4. Flags on the example house, with the pink line five feet from the wall.',
    image: '/guide/flags.jpg',
    alt: 'Flags placed on the example house with the pink line five feet from the wall',
    ctaLabel: 'Try this on the example house',
  },
  {
    num: '3',
    title: 'Read your fix list',
    short: 'One list for every danger',
    body: 'Every flagged hazard is scored across fire, flood, wind, earthquake, snow and heavy rain. Longer lines help with more dangers, and sooner. Print the list or copy a clean action plan to share.',
    caption: 'Step 3 of 4. One ranked list across all six dangers, longest bar first.',
    image: '/guide/list.jpg',
    alt: 'Ranked fix list showing which dangers each fix helps with',
    ctaLabel: 'See the ranked list on the example house',
  },
  {
    num: '4',
    title: 'Watch it, fix it, watch again',
    short: 'The same storm, with your fixes done',
    body: 'Orbit around the house in 3D, slide the wind, floodwater, snow or shaking up, and tick off fixes to watch hazards disappear in real time alongside your simulated risk reduction.',
    caption: 'Step 4 of 4. Floodwater rising around the example house in 3D.',
    image: '/guide/flood.jpg',
    alt: '3D flood replay around the example house',
    ctaLabel: 'Open the 3D replay on the example house',
  },
]

const PHOTO_TIPS = [
  { ok: true, text: 'Stand back until one whole wall fits, from the grass to the roof edge.' },
  { ok: true, text: 'Pick a wall about eight feet tall, and show where it meets the ground.' },
  { ok: true, text: 'Take it in daylight.' },
  { ok: true, text: 'Add up to four photos, one for each side of the house. They go into one list.' },
  { ok: false, text: 'Don’t tidy up first. Photograph the yard the way it looks on a normal day.' },
  { ok: false, text: 'Don’t crop out the ground. The five feet are measured along it.' },
]

const SIX_DANGERS = [
  { name: 'Fire', desc: 'Embers settle in dry needles, leaves and bark mulch first, then spread to whatever is beside them.' },
  { name: 'Flood', desc: 'Bins, mulch, firewood and furniture float off, then drift into doors and drains.' },
  { name: 'Wind', desc: 'Light chairs, bins and loose mulch blow around, and a solid fence can come down like a sail.' },
  { name: 'Earthquake', desc: 'Stacked firewood, tall bins and heavy pots tip over, often across the way out.' },
  { name: 'Snow', desc: 'A gutter full of needles freezes over, and wet snow bends branches onto the wall.' },
  { name: 'Heavy rain', desc: 'A blocked gutter spills at the foot of the wall, and wet leaves mat over the drains.' },
]

interface Props {
  reader: boolean
  ready: boolean
  onExample: () => void
  onHow: () => void
  picker: (inside: ReactNode, cls: string) => ReactNode
}

export function LandingShowcase({ reader, ready, onExample, picker }: Props) {
  const [step, setStep] = useState(0)
  const active = STEPS[step]

  return (
    <div className="editorial-body">
      {/* HOW IT WORKS — Interactive 4-Step Editorial Guide */}
      <section className="ed-band white" id="how-it-works">
        <div className="ed-container">
          <span className="ed-eyebrow">How it works</span>
          <h2 className="ed-h2">
            From one photo<br />to a <em>list of fixes.</em>
          </h2>
          <p className="ed-lead">
            Four steps. You can try every one of them on the example house first, without a photo.
          </p>

          <div className="ed-steps-grid">
            <div className="ed-step-list" role="tablist" aria-label="Four steps">
              {STEPS.map((s, i) => {
                const isOpen = i === step
                return (
                  <div key={s.num} className={`ed-step ${isOpen ? 'active' : ''}`}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isOpen}
                      className="ed-step-head"
                      onClick={() => setStep(i)}
                    >
                      <span className="ed-step-num">{s.num}</span>
                      <span className="ed-step-title">
                        <strong>{s.title}</strong>
                        {!isOpen && <small>{s.short}</small>}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="ed-step-body">
                        <p>{s.body}</p>

                        {/* Inline preview shown only on mobile / narrow screens */}
                        <div className="ed-mobile-preview">
                          <StepPreview step={s} index={i} />
                        </div>

                        {i === 0 ? (
                          <div className="ed-step-actions">
                            {picker(<>Add a photo of your home <span aria-hidden="true">→</span></>, 'amber-btn file')}
                            <button className="light-outline-btn" onClick={onExample} disabled={!ready}>
                              Try the example house
                            </button>
                          </div>
                        ) : (
                          <button type="button" className="ed-inline-link" onClick={onExample} disabled={!ready}>
                            {s.ctaLabel}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="ed-step-stage" aria-live="polite">
              <StepPreview step={active} index={step} />
            </div>
          </div>
        </div>
      </section>

      {/* BEFORE YOU START — Warm Cream Photo Checklist + Privacy Card */}
      <section className="ed-band cream">
        <div className="ed-container">
          <span className="ed-eyebrow">Before you start</span>
          <h2 className="ed-h2">
            A good photo,<br />and <em>where it goes.</em>
          </h2>

          <div className="ed-photo-grid">
            <div>
              <h3 className="ed-h3">Take a photo that works</h3>
              <ul className="ed-checklist">
                {PHOTO_TIPS.map(tip => (
                  <li key={tip.text} className={tip.ok ? 'ok' : 'no'}>
                    <span className="ed-icon" aria-hidden="true">
                      {tip.ok ? '✓' : '×'}
                    </span>
                    <span>{tip.text}</span>
                  </li>
                ))}
              </ul>
              <p className="ed-formats">JPEG, PNG or WebP.</p>
            </div>

            <aside className="ed-privacy-card">
              <h3>What happens to your photo</h3>
              <div>
                <strong>Most of it stays on your device</strong>
                <p>Your browser measures the distances, traces the outlines and double checks each flag.</p>
              </div>
              <div>
                <strong>{reader ? 'A shrunken copy goes to Groq' : 'Nothing leaves this device right now'}</strong>
                <p>
                  {reader
                    ? 'The vision model lists items near the wall and returns bounding boxes. Our server keeps only the answer in memory, never the photo.'
                    : 'Photo reading is switched off, so you place the flags yourself by clicking things in the photo.'}
                </p>
              </div>
              <div>
                <strong>The first photo takes longer</strong>
                <p>Your browser downloads its three models the first time you add one.</p>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* WHAT WE LOOK FOR — Six Dangers, One List */}
      <section className="ed-band white">
        <div className="ed-container ed-dangers-grid">
          <div className="ed-dangers-left">
            <span className="ed-eyebrow">What we look for</span>
            <h2 className="ed-h2">
              Six dangers,<br /><em>one list.</em>
            </h2>
            <p className="ed-lead">
              The same ordinary things sit in the way of all six. So a fix that helps with several of them rises to the top.
            </p>
          </div>

          <ul className="ed-dangers-table">
            {SIX_DANGERS.map(d => (
              <li key={d.name}>
                <strong>{d.name}</strong>
                <p>{d.desc}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  )
}

function StepPreview({ step, index }: { step: StepDef; index: number }) {
  return (
    <figure className="ed-figure">
      <div className="ed-frame">
        <img src={step.image} alt={step.alt} draggable={false} />
        {step.wallGuide && (
          <div className="wall-guide" aria-hidden="true">
            <span className="wall-pill top">Roof edge</span>
            <span className="wall-pill bottom">Where the wall meets the ground</span>
          </div>
        )}
      </div>
      <div className="ed-progress" aria-hidden="true">
        {[0, 1, 2, 3].map(k => (
          <span key={k} className={k === index ? 'on' : ''} />
        ))}
      </div>
      <figcaption>{step.caption}</figcaption>
    </figure>
  )
}

interface ClosingProps {
  ready: boolean
  onExample: () => void
  onAbout: () => void
  picker: (inside: ReactNode, cls: string) => ReactNode
}

export function ClosingBanner({ ready, onExample, picker }: ClosingProps) {
  return (
    <footer className="ed-closing">
      <ClosingSparks />
      <div className="ed-closing-inner">
        <div className="ed-closing-left">
          <h2>
            Start with<br /><em>one wall.</em>
          </h2>
          <p className="ed-closing-copy">
            Add a photo of the side of your house you walk past most, or open the example house and click around first.
          </p>
          <div className="ed-closing-ctas">
            {picker(<>Add a photo of your home <span aria-hidden="true">→</span></>, 'amber-btn glow file')}
            <button className="dark-outline-btn" onClick={onExample} disabled={!ready}>
              Try the example house
            </button>
          </div>
          <p className="ed-disclaimer">
            First Five Feet ranks what to fix. It can’t tell you whether a house would survive, and it isn’t an inspection.
          </p>
        </div>

        <div className="ed-closing-right">
          <span className="ed-further-label">GO<br />FURTHER</span>
          <ul className="ed-further-list">
            {GUIDES.map(g => (
              <li key={g.href}>
                <a href={g.href} target="_blank" rel="noreferrer">
                  <strong>{g.name}</strong>
                  <span>{g.about}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  )
}

function ClosingSparks() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    const g = c?.getContext('2d')
    if (!c || !g || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const bits = Array.from({ length: 28 }, () => ({
      x: Math.random(),
      y: Math.random(),
      v: 0.35 + Math.random() * 0.7,
      r: 0.8 + Math.random() * 1.4,
      p: Math.random() * 9,
    }))
    let raf = 0
    let last = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const W = c.clientWidth
      const H = c.clientHeight
      const d = Math.min(2, devicePixelRatio)
      if (!W || !H) return
      if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) {
        c.width = Math.round(W * d)
        c.height = Math.round(H * d)
      }
      g.setTransform(d, 0, 0, d, 0, 0)
      g.clearRect(0, 0, W, H)
      g.lineCap = 'round'
      for (const b of bits) {
        const vx = 55 * b.v
        const vy = (-14 + 18 * Math.sin(now / 1200 + b.p)) * b.v
        b.x += (vx * dt) / W
        b.y += (vy * dt) / H
        if (b.x > 1.03 || b.y < -0.03) {
          b.x = -0.03
          b.y = 0.2 + Math.random() * 0.8
        }
        g.strokeStyle = `rgb(255 ${155 + 50 * Math.sin(now / 180 + b.p)} 72 / ${0.35 + 0.3 * Math.sin(now / 420 + b.p * 3)})`
        g.lineWidth = b.r
        g.beginPath()
        g.moveTo(b.x * W, b.y * H)
        g.lineTo(b.x * W - vx * 0.08, b.y * H - vy * 0.08)
        g.stroke()
      }
    }
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf)
      if (e.isIntersecting) raf = requestAnimationFrame(t => { last = t; tick(t) })
    })
    io.observe(c)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [])
  return <canvas ref={ref} className="closing-sparks" aria-hidden="true" />
}
