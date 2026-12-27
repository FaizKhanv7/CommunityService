/** Sticky dark editorial navbar and full-bleed live 3D hero powered by the real Blender house model. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { DANGER, type Danger } from '../shared/dangers.ts'
import { HAZARDS, KINDS } from '../shared/hazards.ts'
import type { Scene } from '../shared/scene.ts'
import { Brand } from './BrandMark.tsx'
import type { Side } from './house.ts'
import { HouseReplay, loadHouse } from './model.ts'
import './hero.css'

export { Brand }

export const GUIDES = [
  { name: 'Ready.gov', about: 'What to do before, during and after each kind of disaster', href: 'https://www.ready.gov/be-informed' },
  { name: 'Earthquake Country Alliance', about: 'Seven steps to earthquake safety', href: 'https://www.earthquakecountry.org/sevensteps/' },
  { name: 'Georgia Forestry Commission', about: 'Firewise USA, for whole neighborhoods', href: 'https://gatrees.org/fire-prevention-suppression/firewise-usa/' },
  { name: 'CAL FIRE', about: 'Defensible space around a home', href: 'https://www.fire.ca.gov/dspace' },
]

const HERO_DANGERS: { id: Danger; label: string; level: number }[] = [
  { id: 'fire', label: 'Fire', level: 42 },
  { id: 'flood', label: 'Flood', level: 20 },
  { id: 'wind', label: 'Wind', level: 74 },
  { id: 'quake', label: 'Quake', level: 65 },
  { id: 'snow', label: 'Snow', level: 13 },
  { id: 'rain', label: 'Rain', level: 4 },
]

interface NavProps {
  onHome: () => void
  onHow: () => void
  onAbout: () => void
  onExample: () => void
  ready: boolean
  picker: ReactNode
}

export function TopNav({ onHome, onHow, onAbout, onExample, ready, picker }: NavProps) {
  const [open, setOpen] = useState<'burns' | 'guides' | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const bar = useRef<HTMLElement>(null)
  const shut = () => { setOpen(null); setMenuOpen(false) }

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') shut() }
    const away = (e: Event) => { if (!bar.current?.contains(e.target as Node)) shut() }
    addEventListener('keydown', key)
    addEventListener('pointerdown', away)
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', away) }
  }, [])

  const menu = (id: 'burns' | 'guides', label: string, inside: ReactNode) => (
    <div className="drop">
      <button className="nav-item" aria-expanded={open === id} aria-controls={`menu-${id}`} onClick={() => setOpen(open === id ? null : id)}>
        {label}
        <svg viewBox="0 0 12 8" width="10" height="7" aria-hidden="true"><path d="m1 1.5 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </button>
      {open === id && <div className={`panel ${id}`} id={`menu-${id}`}>{inside}</div>}
    </div>
  )

  return (
    <header className="top-bar" ref={bar}>
      <div className="top-bar-inner">
        <Brand onClick={() => { shut(); onHome() }} />

        <nav className="top-links" aria-label="Main">
          <button className="nav-item" onClick={() => { shut(); onHow() }}>How it works</button>
          {menu('burns', 'What we look for', <ul>{KINDS.map(k => <li key={k}><strong>{HAZARDS[k].flag}</strong><span>{HAZARDS[k].fix}</span></li>)}</ul>)}
          {menu('guides', 'Safety guides', <ul>{GUIDES.map(g => <li key={g.href}><a href={g.href} target="_blank" rel="noreferrer" onClick={shut}><strong>{g.name}</strong><span>{g.about}</span></a></li>)}</ul>)}
          <button className="nav-item" onClick={() => { shut(); onAbout() }}>About</button>
        </nav>

        <div className="top-actions">
          <button className="top-outline" onClick={() => { shut(); onExample() }} disabled={!ready}>Use the example house</button>
          {picker}
          <button
            className={`burger ${menuOpen ? 'open' : ''}`}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-overlay"
            onClick={() => { setMenuOpen(v => !v); setOpen(null) }}
          >
            <span /><span />
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-overlay" className="mobile-drawer">
          <button className="drawer-link" onClick={() => { shut(); onHow() }}>How it works</button>
          <button className="drawer-link" onClick={() => { shut(); onExample() }} disabled={!ready}>Use the example house</button>
          <button className="drawer-link" onClick={() => { shut(); onAbout() }}>About</button>
          <div className="drawer-guides">
            {GUIDES.map(g => <a key={g.href} href={g.href} target="_blank" rel="noreferrer" onClick={shut}>{g.name}</a>)}
          </div>
        </div>
      )}
    </header>
  )
}

interface HeroProps {
  example: Side | null
  scene: Scene | null
  onFiles: (f: FileList) => void
  onHow: () => void
  onExample: () => void
  ready: boolean
  note: string
  picker: (inside: ReactNode, cls: string) => ReactNode
}

export function Hero({ example, scene, onFiles, onHow, onExample, ready, note, picker }: HeroProps) {
  const [over, setOver] = useState(false)
  const [danger, setDanger] = useState<Danger>('fire')
  const [fixedAll, setFixedAll] = useState(false)
  const [live3d, setLive3d] = useState(false)
  const [status, setStatus] = useState('Live 3D simulation')

  const heroRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const replayRef = useRef<HouseReplay | null>(null)
  const take = useRef(onFiles)
  take.current = onFiles

  const kinds = useMemo(() => example?.hazards.map(h => h.kind) ?? [], [example])
  const allFixed = useMemo(() => new Set(kinds.map((_, i) => i)), [kinds])
  const noneFixed = useMemo(() => new Set<number>(), [])

  useEffect(() => {
    if (!scene || !kinds.length || !canvasRef.current) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    let dead = false
    loadHouse().then(house => {
      if (dead || !canvasRef.current) return
      const r = new HouseReplay(
        canvasRef.current,
        house,
        scene,
        kinds,
        { danger: 'fire', level: 42, from: 30, fixed: new Set() },
        reduced,
        (gone) => {
          if (!gone.length) return
          const first = kinds[gone[0]]
          setStatus(`${HAZARDS[first]?.noun ?? 'Hazard'} ${dangerLabel(first)}`)
        },
      )
      replayRef.current = r
      setLive3d(true)
    }).catch(() => {})

    return () => {
      dead = true
      replayRef.current?.stop()
      replayRef.current = null
      setLive3d(false)
    }
  }, [scene, kinds])

  useEffect(() => {
    const r = replayRef.current
    if (!r) return
    const preset = HERO_DANGERS.find(d => d.id === danger) ?? HERO_DANGERS[0]
    r.set({ danger: preset.id, level: preset.level, from: 30, fixed: fixedAll ? allFixed : noneFixed }, true)
    setStatus(fixedAll ? 'All 5-foot fixes applied' : DANGER[preset.id].title)
  }, [danger, fixedAll, allFixed, noneFixed])

  useEffect(() => {
    const el = heroRef.current
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      gsap.from('.hero-line > span', {
        yPercent: 112,
        opacity: 0,
        duration: 0.85,
        stagger: 0.09,
        ease: 'power4.out',
        clearProps: 'transform,opacity',
      })
      gsap.from('.hero-fade', {
        y: 20,
        opacity: 0,
        duration: 0.7,
        stagger: 0.07,
        delay: 0.22,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      })
    }, el)
    return () => ctx.revert()
  }, [])

  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false
    const drag = (e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); setOver(true) } }
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false) }
    const drop = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); setOver(false); take.current(e.dataTransfer!.files) }
    addEventListener('dragover', drag)
    addEventListener('dragleave', leave)
    addEventListener('drop', drop)
    return () => { removeEventListener('dragover', drag); removeEventListener('dragleave', leave); removeEventListener('drop', drop) }
  }, [])

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const r = replayRef.current
    if (!r || e.pointerType !== 'mouse') return
    const nx = (e.clientX / window.innerWidth) * 2 - 1
    const ny = (e.clientY / window.innerHeight) * 2 - 1
    r.look({ turn: nx * 16, rise: -ny * 4.5, near: 0.08 })
  }

  return (
    <section className="hero-3d" ref={heroRef} onPointerMove={onPointerMove}>
      {over && (
        <div className="drop-overlay" aria-live="polite">
          <div>
            <strong>Drop your photo to start</strong>
            <span>JPEG, PNG or WebP</span>
          </div>
        </div>
      )}

      <div className="hero-stage" aria-hidden="true">
        <img
          src={fixedAll ? '/hero/house-safe.webp' : '/hero/house-hot.webp'}
          alt=""
          className={`hero-poster ${live3d ? 'hidden' : ''}`}
          draggable={false}
        />
        <canvas ref={canvasRef} className={`hero-canvas ${live3d ? 'ready' : ''}`} />
        <div className="hero-vignette" />
      </div>

      <div className="hero-overlay">
        <div className="hero-copy">
          <div className="hero-status hero-fade">
            <span className={`live-dot ${fixedAll ? 'safe' : ''}`} />
            <span className="mono">{status}</span>
          </div>

          <h1 className="hero-title">
            <span className="hero-line"><span>See what goes first.</span></span>
            <span className="hero-line"><span><em>Fix it before it happens.</em></span></span>
          </h1>

          <p className="hero-sub hero-fade">
            Add a photo of your home. We find what sits within five feet of the walls and show you in 3D what fire, flood, wind, an earthquake, snow or heavy rain does to it.
          </p>

          <div className="hero-ctas hero-fade">
            {picker(<>Add a photo of your home <span aria-hidden="true">→</span></>, 'amber-btn file')}
            <button className="dark-outline-btn" onClick={onExample} disabled={!ready}>
              Try the example house
            </button>
          </div>

          <p className="hero-hint hero-fade">{note}</p>
        </div>
      </div>

      <div className="sim-dock-wrap">
        <div className="sim-dock" role="toolbar" aria-label="Live 3D hero controls">
          <div className="sim-pills">
            {HERO_DANGERS.map(d => (
              <button
                key={d.id}
                type="button"
                className={danger === d.id ? 'on' : ''}
                aria-pressed={danger === d.id}
                onClick={() => setDanger(d.id)}
              >
                {d.label}
              </button>
            ))}
          </div>

          <span className="dock-sep" aria-hidden="true" />

          <button
            type="button"
            className={`fix-switch ${fixedAll ? 'on' : ''}`}
            aria-pressed={fixedAll}
            onClick={() => setFixedAll(v => !v)}
          >
            <span className="switch-track"><span className="switch-thumb" /></span>
            <span>{fixedAll ? 'Fixes applied' : 'Apply fixes'}</span>
          </button>

          <button type="button" className="dock-scroll" onClick={onHow} aria-label="Scroll to how it works">
            <svg viewBox="0 0 16 16" width="14" height="14"><path d="M8 3v10m0 0-4-4m4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </div>
      </div>
    </section>
  )
}

function dangerLabel(kind: string) {
  switch (kind) {
    case 'needles': return 'caught first'
    case 'mulch': return 'ignited fast'
    case 'bins': return 'moved first'
    case 'firewood': return 'tipped first'
    default: return 'reacted first'
  }
}
