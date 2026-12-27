/** The start page's navbar and opening screen. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { HAZARDS, KINDS } from '../shared/hazards.ts'
import './hero.css'

/** Phones and tablets have nothing to drag from. */
const TOUCH = matchMedia('(hover: none)').matches

const GUIDES = [
  { name: 'Ready.gov', about: 'What to do before, during and after each kind of disaster', href: 'https://www.ready.gov/be-informed' },
  { name: 'Earthquake Country Alliance', about: 'Seven steps to earthquake safety', href: 'https://www.earthquakecountry.org/sevensteps/' },
  { name: 'Georgia Forestry Commission', about: 'Firewise USA, for whole neighborhoods', href: 'https://gatrees.org/fire-prevention-suppression/firewise-usa/' },
  { name: 'CAL FIRE', about: 'Defensible space around a home', href: 'https://www.fire.ca.gov/dspace' },
]

export function Brand({ onClick }: { onClick: () => void }) {
  return <button className="name" onClick={onClick}><svg viewBox="0 0 26 30" width="20" height="23" aria-hidden="true"><path d="M3 2v27" stroke="currentColor" strokeWidth="3" /><path d="M3 2.5h21v13H3z" fill="var(--pink)" /></svg>First Five Feet</button>
}

interface NavProps { onHome: () => void; onHow: () => void; onAbout: () => void; onExample: () => void; ready: boolean; picker: ReactNode }

export function TopNav({ onHome, onHow, onAbout, onExample, ready, picker }: NavProps) {
  const [open, setOpen] = useState<'burns' | 'guides' | null>(null), [phone, setPhone] = useState(false), bar = useRef<HTMLElement>(null)
  const shut = () => { setOpen(null); setPhone(false) }
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') shut() }, away = (e: Event) => { if (!bar.current?.contains(e.target as Node)) shut() }
    addEventListener('keydown', key); addEventListener('pointerdown', away)
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', away) }
  }, [])
  const menu = (id: 'burns' | 'guides', label: string, inside: ReactNode) => (
    <div className="drop">
      <button className="item" aria-expanded={open === id} aria-controls={`menu-${id}`} onClick={() => setOpen(open === id ? null : id)}>{label}<svg viewBox="0 0 12 8" width="11" height="8" aria-hidden="true"><path d="m1 1.5 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" /></svg></button>
      {open === id && <div className={`panel ${id}`} id={`menu-${id}`}>{inside}</div>}
    </div>
  )
  return (
    <header className="top" ref={bar}>
      <Brand onClick={() => { shut(); onHome() }} />
      <button className="burger" aria-expanded={phone} aria-controls="site-nav" onClick={() => { setPhone(!phone); setOpen(null) }}>{phone ? 'Close' : 'Menu'}</button>
      <nav id="site-nav" aria-label="Main" className={phone ? 'open' : ''}>
        <button className="item" onClick={() => { shut(); onHow() }}>How it works</button>
        {menu('burns', 'What we look for', <ul>{KINDS.map(k => <li key={k}><strong>{HAZARDS[k].flag}</strong><span>{HAZARDS[k].fix}</span></li>)}</ul>)}
        {menu('guides', 'Safety guides', <ul>{GUIDES.map(g => <li key={g.href}><a href={g.href} target="_blank" rel="noreferrer" onClick={shut}><strong>{g.name}</strong><span>{g.about}</span></a></li>)}</ul>)}
        <button className="item" onClick={() => { shut(); onAbout() }}>About</button>
        <div className="go"><button className="btn ghost" onClick={onExample} disabled={!ready}>Use the example house</button>{picker}</div>
      </nav>
    </header>
  )
}

/** Pictures of the example house, each one going wrong and then fixed. Widths are shares of the screen's width and height. */
const PICTURES = [
  { id: 'fence', side: 'left', name: 'fence', print: false, w: [14.5, 27], x: -4, y: 38, turn: 6, ratio: 440 / 760 },
  { id: 'gutter', side: 'left', name: 'gutter', print: true, w: [18.5, 34], x: 2.6, y: 4, turn: -7, ratio: 725 / 760 },
  { id: 'flood', side: 'left', name: 'flooded front yard', print: true, w: [23, 42], x: -3.5, y: 68, turn: 5, ratio: 760 / 567 },
  { id: 'wood', side: 'left', name: 'firewood', print: false, w: [12.5, 24], x: 13.6, y: 40, turn: -5, ratio: 462 / 626 },
  { id: 'snow', side: 'right', name: 'iced-up gutter', print: true, w: [20, 37], x: -1.5, y: 3, turn: 6, ratio: 725 / 760 },
  { id: 'quake', side: 'right', name: 'fallen firewood and bins', print: true, w: [18.5, 34], x: 0.5, y: 57, turn: -6, ratio: 725 / 760 },
  { id: 'shrub', side: 'right', name: 'shrub', print: false, w: [15.5, 29], x: 12.4, y: 33, turn: 4, ratio: 383 / 487 },
] as const

export function Hero({ onFiles, onHow, note, picker }: { onFiles: (f: FileList) => void; onHow: () => void; note: string; picker: (inside: ReactNode, cls: string) => ReactNode }) {
  const [out, setOut] = useState<ReadonlySet<string>>(new Set()), [over, setOver] = useState(false)
  const box = useRef<HTMLElement>(null), take = useRef(onFiles)
  take.current = onFiles

  // The whole window takes the photo, so a near miss doesn't make the browser leave the page.
  useEffect(() => {
    const files = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false
    const drag = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(true) } }
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false) }
    const drop = (e: DragEvent) => { if (!files(e)) return; e.preventDefault(); setOver(false); take.current(e.dataTransfer!.files) }
    addEventListener('dragover', drag); addEventListener('dragleave', leave); addEventListener('drop', drop)
    return () => { removeEventListener('dragover', drag); removeEventListener('dragleave', leave); removeEventListener('drop', drop) }
  }, [])

  // The pictures slide apart as you scroll on to the story.
  useEffect(() => {
    let raf = 0
    const scroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const p = Math.min(1, scrollY / (innerHeight * 0.8)); box.current?.style.setProperty('--apart', `${p * p * 45}vw`) }) }
    scroll(); addEventListener('scroll', scroll, { passive: true })
    return () => { removeEventListener('scroll', scroll); cancelAnimationFrame(raf) }
  }, [])

  const flip = (id: string) => setOut(s => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  return (
    <section className="hero" ref={box}>
      <Sparks />
      <div className="hero-copy">
        <h1><span>See what</span> <span>goes first.</span> <em>Fix it before it happens.</em></h1>
        <p className="sub">Add a photo of your home. We find what sits within five feet of the walls and show you in 3D what fire, flood, wind, an earthquake, snow or heavy rain does to it.</p>
        {picker(<>
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path d="M3 9h6l2.5-4h9L23 9h6v18H3z M16 13v9 M11.8 17 16 12.8 20.2 17" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" /></svg>
          <span><strong>{over ? 'Let go to add it' : TOUCH ? 'Add a photo of your home' : 'Drag in a photo of your home'}</strong><span>{TOUCH ? 'Take one or choose one' : 'or click to choose one'}</span></span>
        </>, `file dropbox ${over ? 'over' : ''}`)}
        <button className="btn ghost" onClick={onHow}>See how it works</button>
        <p className="fine" role="status">{note}</p>
      </div>
      <div className="pictures">
        {(['left', 'right'] as const).map(side => <div className={`bunch ${side}`} key={side}>
          {PICTURES.filter(p => p.side === side).map((p, i) => (
            <button key={p.id} className={`pic ${p.id} ${p.print ? 'print' : ''} ${out.has(p.id) ? 'safe' : ''}`} aria-pressed={out.has(p.id)} aria-label={`Fix the ${p.name}`} title={out.has(p.id) ? 'Fixed' : 'Click to fix it'} onClick={() => flip(p.id)}
              style={{ '--w': `min(${p.w[0]}vw, ${p.w[1]}vh)`, '--x': `${p.x}vw`, '--y': `${p.y}%`, '--turn': `${p.turn}deg`, '--late': `${i * 70}ms`, aspectRatio: p.ratio } as CSSProperties}>
              <img className="hot" src={`/hero/${p.id}-hot.webp`} alt="" draggable={false} /><img className="cool" src={`/hero/${p.id}-safe.webp`} alt="" draggable={false} />
            </button>))}
        </div>)}
      </div>
      <p className="strip">First Five Feet ranks what to fix. It can't tell you whether a house would survive, and it isn't an inspection.</p>
    </section>
  )
}

/** A few embers on the wind. Decoration only: the real ones are in the simulation. */
function Sparks() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')
    if (!g || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const bits = Array.from({ length: 42 }, () => ({ x: Math.random(), y: Math.random(), v: 0.4 + Math.random(), r: 0.8 + Math.random() * 1.5, p: Math.random() * 9 }))
    let raf = 0, last = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.05, (now - last) / 1000), W = c.clientWidth, H = c.clientHeight, d = Math.min(2, devicePixelRatio); last = now
      if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d) }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = 'round'
      for (const b of bits) {
        const vx = 70 * b.v, vy = (-16 + 26 * Math.sin(now / 1100 + b.p)) * b.v
        b.x += vx * dt / W; b.y += vy * dt / H
        if (b.x > 1.03 || b.y < -0.03) { b.x = -0.03; b.y = 0.15 + Math.random() * 0.85 }
        g.strokeStyle = `rgb(255 ${150 + 60 * Math.sin(now / 160 + b.p)} 70 / ${0.45 + 0.35 * Math.sin(now / 420 + b.p * 3)})`; g.lineWidth = b.r
        g.beginPath(); g.moveTo(b.x * W, b.y * H); g.lineTo(b.x * W - vx * 0.09, b.y * H - vy * 0.09); g.stroke()
      }
    }
    const seen = new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting) raf = requestAnimationFrame(t => { last = t; tick(t) }) })
    seen.observe(c)
    return () => { seen.disconnect(); cancelAnimationFrame(raf) }
  }, [])
  return <canvas ref={ref} className="sparks" aria-hidden="true" />
}
