import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DANGER, whyOf, type Danger } from '../shared/dangers.ts'
import type { P2 } from '../shared/geometry.ts'
import { HAZARDS, KINDS, type Hazard, type Kind } from '../shared/hazards.ts'
import { DangerTabs } from './DangerTabs.tsx'
import { Brand, Hero, TopNav } from './Hero.tsx'
import { exampleSide, imageOf, newSide, outlineOf, sceneOf, secondOpinion, SIDES, study, type Side } from './house.ts'
import { ClosingBanner, LandingShowcase } from './LandingShowcase.tsx'
import { rank, rate, type Rates } from './rank.ts'
import { ReplayScreen } from './ReplayScreen.tsx'
import { Stage } from './Stage.tsx'
import { nameIt, outline } from './vision.ts'

const WHOLE: [number, number, number, number] = [0, 0, 1, 1]
type Screen = 'start' | 'marked' | 'fixes' | 'replay'
const lower = (s: string) => s[0].toLowerCase() + s.slice(1)
const helps = (all: Danger[]) => all.map(d => DANGER[d].name.toLowerCase()).join(', ')
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
/** Keeps the selected flag pin centered when the fix list zooms into wide items like gutters or mulch beds. */
const focusFor = (h: Hazard): [number, number, number, number] => {
  const [x0, y0, x1, y1] = h.box, [px, py] = h.pin
  const rx = Math.min(0.18, Math.max(0.1, (x1 - x0) * 0.35)), ry = Math.min(0.22, Math.max(0.12, (y1 - y0) * 0.9))
  return [Math.max(0, px - rx), Math.max(0, Math.min(y0, py - ry)), Math.min(1, px + rx), Math.min(1, Math.max(y1, py + ry * 0.5))]
}

export function App() {
  const [screen, setScreen] = useState<Screen>('start')
  const [example, setExample] = useState<Side | null>(null)
  const [sides, setSides] = useState<Side[]>([]), [at, setAt] = useState(0)
  const [reader, setReader] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [mode, setMode] = useState<'look' | 'adjust' | 'place'>('look')
  const [draft, setDraft] = useState<{ hazard: Hazard; reading: boolean } | null>(null)
  const [fixed, setFixed] = useState<Set<string>>(new Set())
  const [danger, setDanger] = useState<Danger | 'all'>('all'), [playing, setPlaying] = useState<Danger>('fire')
  const [removed, setRemoved] = useState<{ side: string; hazard: Hazard; index: number } | null>(null)
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState(false)
  // People who ask for less motion get reduced transitions throughout.
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const about = useRef<HTMLDialogElement>(null)

  // Asked again for every photo, because the server may have been starting, or without its key, when the page loaded.
  const readerOn = async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      try { const on = (await (await fetch('/api/health')).json()).reader === true; setReader(on); return on } catch { await new Promise(r => setTimeout(r, 700)) }
    }
    // No answer isn't the same as no key. Try the photo anyway, so the message says what really went wrong.
    return true
  }

  useEffect(() => {
    exampleSide().then(setExample, () => setProblem('The example house could not be loaded. Reload the page to try again.'))
    void readerOn()
  }, [])

  const side = sides[at] ?? null
  // Building a scene takes a moment, so only redo it when something it depends on changes.
  const cache = useRef(new Map<string, { key: unknown[]; scene: ReturnType<typeof sceneOf> }>())
  const sceneFor = (s: Side) => {
    const key = [s.depth, s.wall, s.hazards.map(h => h.id).join(), s.masks], old = cache.current.get(s.id)
    if (old && old.key.every((k, i) => k === key[i])) return old.scene
    const scene = sceneOf(s)
    cache.current.set(s.id, { key, scene })
    return scene
  }
  const scene = side && sceneFor(side)
  const change = (id: string, f: (s: Side) => Side) => setSides(all => all.map(s => s.id === id ? f(s) : s))
  const go = (s: Screen) => { setScreen(s); setMode('look'); setDraft(null); window.scrollTo(0, 0) }

  const openExample = () => { if (!example) return; setSides([example]); setAt(0); setSelected(null); setFixed(new Set()); setRemoved(null); go('marked') }

  const addPhotos = async (files: FileList | null) => {
    setProblem('')
    const mine = sides.filter(s => s.id !== 'example'), free = SIDES.filter(n => !mine.some(s => s.name === n)), picked = [...(files ?? [])].slice(0, free.length)
    if (!picked.length) return
    const made: { side: Side; upload: string }[] = []
    for (const [i, f] of picked.entries()) try { made.push(await newSide(f, free[i])) } catch { setProblem(`${f.name} could not be opened. Use a JPEG, PNG or WebP photo.`) }
    if (!made.length) return
    setSides([...mine, ...made.map(m => m.side)]); setAt(mine.length); setSelected(null); setRemoved(null); go('marked')
    const on = await readerOn()
    for (const m of made) await study(m.side, m.upload, on, f => change(m.side.id, f))
  }

  // Blowing 20,000 embers takes a moment, so keep the answer until the flags change.
  const rates = useRef(new WeakMap<object, Rates>())
  const ranked = useMemo(() => screen !== 'fixes' ? [] : rank(sides.map(s => {
    const sc = sceneFor(s)
    if (sc && !rates.current.has(sc)) rates.current.set(sc, rate(sc, s.hazards))
    return { hazards: s.hazards, rates: sc ? rates.current.get(sc)! : null }
  }), danger), [screen, sides, danger])
  const current = ranked.find(r => r.ids.includes(selected ?? '')) ?? ranked[0]

  const place = async (p: P2) => {
    if (!side || draft?.reading) return
    const id = crypto.randomUUID(), rough: Hazard = { id, kind: 'shrub', box: [Math.max(0, p[0] - 0.05), Math.max(0, p[1] - 0.05), Math.min(1, p[0] + 0.05), Math.min(1, p[1] + 0.05)], pin: p, from: 'you', check: 'none' }
    setDraft({ hazard: rough, reading: true })
    try {
      const image = await imageOf(side), found = await outline(image, side.id, null, p), scores = await nameIt(image, found.box)
      const best = scores.find(s => s.kind !== 'none')
      change(side.id, s => ({ ...s, masks: { ...s.masks, [id]: found.mask } }))
      setDraft(d => d?.hazard.id === id ? { reading: false, hazard: { ...rough, box: found.box, kind: (best?.kind ?? 'shrub') as Kind } } : d)
    } catch { setDraft(d => d?.hazard.id === id ? { hazard: rough, reading: false } : d) }
  }
  const keep = async () => {
    if (!side || !draft) return
    const h = draft.hazard
    change(side.id, s => ({ ...s, note: null, hazards: [...s.hazards, h] }))
    setSelected(h.id); setDraft(null); setMode('look')
    if (!side.masks[h.id] || h.kind === 'needles' || h.kind === 'leaves') { const mask = await outlineOf(side, h); change(side.id, s => ({ ...s, masks: { ...s.masks, [h.id]: mask } })) }
    const check = await secondOpinion(side, h)
    change(side.id, s => ({ ...s, hazards: s.hazards.map(x => x.id === h.id ? { ...x, check } : x) }))
  }
  const remove = (h: Hazard) => { if (!side) return; setRemoved({ side: side.id, hazard: h, index: side.hazards.indexOf(h) }); change(side.id, s => ({ ...s, hazards: s.hazards.filter(x => x.id !== h.id) })); setSelected(null) }
  const undo = () => { if (!removed) return; change(removed.side, s => ({ ...s, hazards: s.hazards.toSpliced(removed.index, 0, removed.hazard) })); setSelected(removed.hazard.id); setRemoved(null) }

  const copyPlan = async () => {
    const lines = [
      `First Five Feet: what to fix first${danger === 'all' ? '' : ` (${DANGER[danger].name.toLowerCase()})`}`,
      '',
      ...ranked.map((r, i) => {
        const k = HAZARDS[r.hazard.kind]
        return `${i + 1}. ${k.fix}${sides.length > 1 ? ` (${sides[r.side].name})` : ''}. ${k.time}.\n   ${k.how}.\n   Helps with: ${helps(r.helps)}.`
      }),
      '',
      'These come from a simulation and rank what to fix first. They are not an inspection.',
      'Get ready for any emergency: https://www.ready.gov',
    ]
    await navigator.clipboard?.writeText(lines.join('\n')).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const chosen = side?.hazards.find(h => h.id === selected) ?? null
  const info = chosen && HAZARDS[chosen.kind]
  const adjusting = side !== null && (mode === 'adjust' || (side.wallGuessed && side.busy === null))
  const mine = sides.some(s => s.id !== 'example')
  const picker = (label: ReactNode, cls: string) => (
    <label className={cls}>{label}<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => { void addPhotos(e.target.files); e.target.value = '' }} /></label>
  )

  const showHow = () => document.getElementById('how-it-works')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' })

  return (
    <div className={`app ${screen} ${still ? 'still' : ''}`}>
      {screen === 'start' ? <TopNav onHome={() => go('start')} onHow={showHow} onAbout={() => about.current?.showModal()} onExample={openExample} ready={example !== null} picker={picker('Add a photo', 'nav-amber-btn file')} /> : <header>
        <Brand onClick={() => go('start')} />
        {screen !== 'replay' && <div className="crumbs" aria-label="Progress">
          {screen === 'marked' ? <span className="cur">01 Photo</span> : <button onClick={() => go('marked')}>01 Photo</button>}
          {screen === 'fixes' ? <span className="cur">02 Fix list</span> : <button disabled={!sides.some(s => s.hazards.length)} onClick={() => go('fixes')}>02 Fix list</button>}
          <span>03 3D Replay</span>
        </div>}
        <nav aria-label="Pages">
          {screen === 'marked' && <>
            {sides.map((s, i) => <button key={s.id} className={`tab ${i === at ? 'on' : ''}`} aria-pressed={i === at} onClick={() => { setAt(i); setSelected(null); setDraft(null); setMode('look') }}>{s.name}</button>)}
            {(!mine || sides.length < 4) && picker(mine ? 'Add a side' : 'Use my photos', 'link file')}
          </>}
          {screen === 'fixes' && <button className="link" onClick={() => go('marked')}>Back to the photo</button>}
          {screen === 'replay' && <DangerTabs value={playing} onPick={setPlaying} />}
          {screen === 'replay' && <button className="link" onClick={() => go('fixes')}>Back to the list</button>}
        </nav>
      </header>}

      {screen === 'start' && <main className="start">
        <Hero example={example} scene={example ? sceneFor(example) : null} onFiles={f => void addPhotos(f)} onHow={showHow} onExample={openExample} ready={example !== null} picker={picker} note={problem || (reader ? 'Photos are read by Groq and never stored.' : 'Photos stay private on this device.')} />
        <LandingShowcase reader={reader} ready={example !== null} onExample={openExample} onHow={showHow} picker={picker} />
        <ClosingBanner ready={example !== null} onExample={openExample} onAbout={() => about.current?.showModal()} picker={picker} />
      </main>}

      {screen === 'marked' && side && <main>
        <Stage side={draft ? { ...side, hazards: [...side.hazards, draft.hazard] } : side} scene={scene} selected={draft?.hazard.id ?? selected} onSelect={mode === 'look' ? setSelected : undefined} onClear={mode === 'look' ? () => setSelected(null) : undefined}
          focus={adjusting ? WHOLE : undefined} onPlace={mode === 'place' ? p => void place(p) : undefined} adjust={adjusting ? w => change(side.id, s => ({ ...s, wall: w })) : undefined} />
        <section className="sheet" aria-live="polite">
          {side.busy && !draft ? <>
            <ol className="steplist" aria-label={side.busy}>{side.steps.map(s => <li key={s.name} className={s.state}><strong>{s.name}</strong><span>{s.note}</span></li>)}</ol>
          </> : adjusting ? <>
            <div className="say"><span className="eyebrow">Wall calibration</span><h2>Match the corners to one wall</h2></div>
            <div><p>The pink line is measured from these four points. Pick a wall about eight feet tall, and put the lower two where it meets the ground.</p>
              <div className="row ticks">{([['cornerLeft', 'House turns a corner on the left'], ['cornerRight', 'On the right']] as const).map(([k, l]) => <label key={k}><input type="checkbox" checked={side.wall[k]} onChange={e => change(side.id, s => ({ ...s, wall: { ...s.wall, [k]: e.target.checked } }))} />{l}</label>)}</div></div>
            <div className="row end"><button className="btn accent" onClick={() => { change(side.id, s => ({ ...s, wallGuessed: false })); setMode('look') }}>Set the line</button></div>
          </> : draft ? <>
            <div className="say"><span className="eyebrow">New flag</span><h2>What is this?</h2></div>
            <label className="pick">{draft.reading ? 'Looking at that spot' : 'Our best guess, change it if it\'s wrong'}
              <select value={draft.hazard.kind} disabled={draft.reading} onChange={e => setDraft({ ...draft, hazard: { ...draft.hazard, kind: e.target.value as Kind } })}>{KINDS.map(k => <option key={k} value={k}>{HAZARDS[k].flag}</option>)}</select></label>
            <div className="row end"><button className="link" onClick={() => { setDraft(null); setMode('look') }}>Cancel</button><button className="btn accent" disabled={draft.reading} onClick={() => void keep()}>Add this flag</button></div>
          </> : mode === 'place' ? <>
            <div className="say"><span className="eyebrow">Manual flag</span><h2>Click the thing you want to flag</h2></div>
            <p>Look for anything that could burn, float, blow away or fall over between the wall and the pink line.</p>
            <div className="row end"><button className="link" onClick={() => setMode('look')}>Cancel</button></div>
          </> : chosen && info ? <>
            <div className="say"><span className="eyebrow">{info.flag} · {info.time}</span><h2>{info.title}</h2></div>
            <div><p>{info.why} {info.fix}. {chosen.check === 'unsure' && <strong>Our second check wasn't sure about this one, so have a look yourself.</strong>}</p>
              <div className="row"><button className="link" onClick={() => remove(chosen)}>Remove this flag</button><button className="link" onClick={() => { setMode('place'); setSelected(null) }}>Add another</button></div></div>
            <div className="row end"><button className="btn accent" onClick={() => go('fixes')}>See what to fix first</button></div>
          </> : <>
            <div className="say"><span className="eyebrow">{side.name} · 5 ft perimeter</span><h2>{side.hazards.length ? `${COUNT[side.hazards.length] ?? side.hazards.length} ${side.hazards.length === 1 ? 'thing' : 'things'} to look at here` : 'No flags yet'}</h2></div>
            <div><p>{side.note ?? 'Pick any pink flag on the photo to see why it is trouble. Miss something? Drop your own flag.'}</p>
              <div className="row"><button className="link" onClick={() => { setMode('place'); setSelected(null) }}>Add a flag</button><button className="link" onClick={() => setMode('adjust')}>Move the line</button>{removed?.side === side.id && <button className="link" onClick={undo}>Put back {lower(HAZARDS[removed.hazard.kind].flag)}</button>}</div></div>
            <div className="row end"><button className="btn accent" disabled={!sides.some(s => s.hazards.length)} onClick={() => go('fixes')}>See what to fix first</button></div>
          </>}
        </section>
      </main>}

      {screen === 'fixes' && <main className="split">
        <div className="list">
          <div className="list-head">
            <span className="eyebrow">{danger === 'all' ? 'All six dangers ranked' : `${DANGER[danger].name} priority`}</span>
            <h1>{ranked.length ? danger === 'all' ? 'Do these first' : `Start with ${lower(HAZARDS[ranked[0].hazard.kind].noun)}` : 'Nothing to fix here'}</h1>
            <p className="list-sub">{!sides.some(s => s.hazards.length) ? 'Go back and add a flag first.' : !ranked.length ? 'Nothing you flagged gives way in this one.' : danger === 'all' ? 'One list for every danger. Longer lines help with more of them, and sooner.' : danger === 'fire' ? 'Longer lines started more fires in the simulation.' : 'Longer lines give way sooner.'}</p>
            {ranked.length > 0 && <div className="list-meta"><span><strong>{ranked.length}</strong> ranked {ranked.length === 1 ? 'fix' : 'fixes'}</span><span>{sides.length} {sides.length === 1 ? 'side' : 'sides'} inspected</span><span className="ux-coach"><i aria-hidden="true" />Click any row to zoom on it</span></div>}
          </div>
          <DangerTabs value={danger} onPick={setDanger} all />
          <ol className="rank-list">{ranked.map((r, i) => { const k = HAZARDS[r.hazard.kind]; return (
            <li key={r.hazard.id} style={{ '--d': `${Math.min(i, 6) * 28}ms` } as React.CSSProperties}><button aria-pressed={current?.hazard.id === r.hazard.id} onClick={() => { setSelected(r.hazard.id); setAt(r.side) }}>
              <span className="rank-num">{String(i + 1).padStart(2, '0')}</span>
              <span className="what"><strong>{k.fix}</strong><span>{sides.length > 1 ? `${sides[r.side].name}. ` : ''}{danger === 'all' ? k.how : whyOf(r.hazard.kind, danger)}</span>{danger === 'all' && <span className="chips">{r.helps.map(d => <span key={d} className="chip" data-d={d}>{DANGER[d].name}</span>)}</span>}</span>
              <span className="time">{k.time}</span>
              <span className="bar"><span style={{ width: `${Math.max(2, r.share * 100)}%` }} /></span></button></li>) })}</ol>
          {ranked.length > 0 && <div className="row foot"><button className="btn accent" onClick={() => { setAt(current.side); setPlaying(danger === 'all' ? 'flood' : danger); go('replay') }}>{danger === 'all' ? 'Watch it happen in 3D' : DANGER[danger].watch}</button><button className="link" onClick={() => void copyPlan()}>{copied ? 'Copied plan' : 'Copy action plan'}</button><button className="link" onClick={() => print()}>Print</button></div>}
        </div>
        {current && <Stage key={sides[current.side].id} side={sides[current.side]} scene={sceneFor(sides[current.side])} only={current.ids} selected={current.hazard.id} zoom focus={focusFor(current.hazard)} />}
      </main>}

      {screen === 'replay' && side && scene && <main><ReplayScreen key={side.id} side={side} scene={scene} danger={playing} fixed={fixed} onFixed={setFixed} /></main>}

      <dialog ref={about} className="about" onClick={e => { if (e.target === about.current) about.current?.close() }}>
        <h2>How it works</h2>
        <p>The first five feet around your walls matter in more than one kind of disaster. Embers light what they land on there. Floods float it into doors and drains. Wind throws it at the windows, and an earthquake drops it across the way out.</p>
        <p>One vision model finds things that could burn, float, blow away or fall over. A second model, running in your browser, looks at each one without being told the answer. You can remove or add flags yourself.</p>
        <p>From the corners of one wall we work out distances in feet, then measure each thing. For fire we blow {(20000).toLocaleString()} simulated embers at the house from five directions and count what they light. For the other dangers we work out when each thing floats, slides or tips from its size and a typical weight, then move it with a physics simulation.</p>
        <p><strong>This ranks what to fix first. It can't tell you whether your house would survive.</strong> How easily each material catches, what things weigh, and the level at which each one gives way are our estimates. Distances assume flat ground and an eight-foot wall. It doesn't test the building itself. For an inspection, ask your local fire department or a licensed inspector.</p>
        <p><strong>Models &amp; libraries:</strong> Groq (Qwen 3.8 27B), CLIP ViT-B/32, SlimSAM, Depth Anything V2, three.js, Draco, and Open-Meteo live wind. The example house is a 3D model we built in Blender.</p>
        <div className="about-links"><a href="https://gatrees.org/fire-prevention-suppression/firewise-usa/" target="_blank" rel="noreferrer">Georgia Forestry Commission: Firewise</a><a href="https://www.fire.ca.gov/dspace" target="_blank" rel="noreferrer">CAL FIRE defensible space</a><a href="https://www.ready.gov/be-informed" target="_blank" rel="noreferrer">Ready.gov disaster guide</a></div>
        <button className="btn accent" onClick={() => about.current?.close()}>Close</button>
      </dialog>
    </div>
  )
}
