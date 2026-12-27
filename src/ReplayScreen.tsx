import { useEffect, useMemo, useRef, useState } from 'react'
import { DANGER, HARM, type Danger } from '../shared/dangers.ts'
import { HAZARDS, type Kind } from '../shared/hazards.ts'
import type { Scene } from '../shared/scene.ts'
import type { Side } from './house.ts'
import { LevelControl } from './LevelControl.tsx'
import { HouseReplay, loadHouse } from './model.ts'
import { rate } from './rank.ts'
import { HOME, Replay, type Setup } from './replay.ts'
import { focusOf, frameFor, useSize } from './Stage.tsx'

interface Props { side: Side; scene: Scene; danger: Danger; fixed: Set<string>; onFixed: (f: Set<string>) => void }

export function ReplayScreen({ side, scene, danger, fixed, onFixed }: Props) {
  const [ref, size] = useSize<HTMLDivElement>(), canvas = useRef<HTMLCanvasElement>(null), replay = useRef<Replay | HouseReplay | null>(null), solid = side.id === 'example'
  const [levels, setLevels] = useState<Partial<Record<Danger, number>>>({}), [from, setFrom] = useState(30), level = levels[danger] ?? DANGER[danger].start
  const [gone, setGone] = useState<number[]>([]), [seconds, setSeconds] = useState(0), [failed, setFailed] = useState(false)
  const [away, setAway] = useState(false), [close, setClose] = useState(false)
  const grip = useRef<{ x: number; y: number; turn: number; rise: number } | null>(null)
  // The simulation starts again whenever this set is a new one.
  const off = useMemo(() => new Set(side.hazards.flatMap((h, i) => fixed.has(h.id) ? [i] : [])), [side.hazards, fixed])
  const setup: Setup = { danger, level, from, fixed: off }, latest = useRef(setup)
  latest.current = setup

  useEffect(() => {
    let left = false
    const kinds = side.hazards.map(h => h.kind), still = matchMedia('(prefers-reduced-motion: reduce)').matches, tell = (all: number[], t: number) => { setGone(old => old.join() === all.join() ? old : all); setSeconds(Math.floor(t)) }
    const begin = (make: () => Replay | HouseReplay) => { if (left) return; try { replay.current = make(); place(); if (import.meta.env.DEV) Object.assign(window, { replay: replay.current }) } catch (e) { console.error(e); setFailed(true) } }
    // The example is a full 3D model. Your own photos become 3D from their measured depth.
    if (solid) loadHouse().then(house => begin(() => new HouseReplay(canvas.current!, house, scene, kinds, latest.current, still, tell)), e => { console.error(e); if (!left) setFailed(true) })
    else { const img = new Image(); img.onload = () => begin(() => new Replay(canvas.current!, img, scene, kinds, latest.current, still, tell)); img.src = side.src }
    return () => { left = true; replay.current?.stop(); replay.current = null }
  }, [scene, side.src])

  const place = () => { if (replay.current instanceof Replay && size.w) replay.current.frame = frameFor(size.w, size.h, side.aspect, focusOf(side)) }
  useEffect(place)
  useEffect(() => { replay.current?.set({ danger, level, from, fixed: off }) }, [danger, level, from, off])

  const look = (change: Parameters<Replay['look']>[0]) => { const r = replay.current; if (!r) return; r.look(change); setAway(Math.abs(r.aim.turn) + Math.abs(r.aim.rise) + r.aim.near > 0.01); setClose(r.aim.near > 0.3) }
  const keys = (e: React.KeyboardEvent) => {
    const a = replay.current?.aim, step = a && ({ ArrowLeft: { turn: a.turn - (solid ? 10 : 3) }, ArrowRight: { turn: a.turn + (solid ? 10 : 3) }, ArrowUp: { near: a.near + 0.06 }, ArrowDown: { near: a.near - 0.06 }, PageUp: { rise: a.rise + (solid ? 6 : 2) }, PageDown: { rise: a.rise - (solid ? 6 : 2) }, Home: HOME } as Record<string, Partial<typeof HOME>>)[e.key]
    if (step) { e.preventDefault(); look(step) }
  }
  useEffect(() => {
    // React listens for the wheel passively, which can't stop the page from scrolling too.
    const el = ref.current!, wheel = (e: WheelEvent) => { if (!replay.current || e.ctrlKey === false && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; e.preventDefault(); look({ near: replay.current.aim.near - e.deltaY * (e.ctrlKey ? 0.006 : 0.0009) }) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const info = DANGER[danger], left = side.hazards.filter(h => !fixed.has(h.id)).length
  // Three shrubs are one job, so they share a name and a tick box.
  const names = [...new Set(gone.map(i => side.hazards[i].kind))], first = names[0], noun = (k: Kind) => HAZARDS[k].noun.replace(/^The /, 'the ')
  const gave = first && `${HAZARDS[first].noun} ${danger === 'fire' ? 'caught' : HARM[first]?.[danger]?.gives} first`
  const title = gave || (seconds > (danger === 'quake' ? 18 : 12) ? info.calm : level === 0 ? 'Move the slider to begin' : info.title)
  const rest = names.slice(1).map(noun)
  const rated = useMemo(() => rate(scene, side.hazards)[danger], [scene, side.hazards, danger]), whole = rated.reduce((n, v) => n + v, 0)
  const cut = whole > 0 ? Math.round(100 * side.hazards.reduce((n, h, i) => n + (fixed.has(h.id) ? rated[i] : 0), 0) / whole) : 0
  const jobs = [...new Set(side.hazards.map(h => h.kind))].map(kind => ({ kind, ids: side.hazards.filter(h => h.kind === kind).map(h => h.id), helps: danger === 'fire' || !!HARM[kind]?.[danger] }))
  const toggle = (ids: string[]) => { const n = new Set(fixed), undo = ids.every(id => n.has(id)); for (const id of ids) if (undo) n.delete(id); else n.add(id); onFixed(n) }

  return (
    <>
      <div ref={ref} className="stage dark" style={{ '--aspect': side.aspect } as React.CSSProperties}>
        <canvas ref={canvas} className="hold" tabIndex={0} role="img" aria-label={`Simulation of ${info.name.toLowerCase()} at the house, in 3D. Left and right arrows move round it, up and down step closer or back.`} onKeyDown={keys}
          onPointerDown={e => { const a = replay.current?.aim; if (!a) return; e.currentTarget.setPointerCapture(e.pointerId); grip.current = { x: e.clientX, y: e.clientY, turn: a.turn, rise: a.rise } }}
          onPointerMove={e => { const g = grip.current; if (g) look({ turn: g.turn + (e.clientX - g.x) * (replay.current?.drag ?? 0), rise: g.rise + (e.clientY - g.y) * (replay.current?.drag ?? 0) * 0.8 }) }}
          onPointerUp={() => { grip.current = null }} onPointerCancel={() => { grip.current = null }} />
        {!failed && <div className="around">
          {away ? <button className="link" onClick={() => look(HOME)}>{solid ? 'Back to the front' : 'Back to the photo'}</button> : <span>{solid ? 'Drag to go all the way around' : 'Drag to move around the house'}</span>}
          <button className="link" onClick={() => look({ near: close ? 0 : 0.45 })}>{close ? 'Step back' : 'Step closer'}</button>
        </div>}
        {failed && <p className="sorry">This browser can't draw the replay. The ranked list still works.</p>}
      </div>
      <section className="sheet dark" aria-label="Replay controls">
        <div className="say" aria-live="polite">
          <span className="eyebrow">{info.name} replay</span>
          <h2>{title}</h2>
          <p>{rest.length > 0 ? `Then ${rest.length > 1 ? `${rest.slice(0, -1).join(', ')} and ${rest.at(-1)}` : rest[0]}.` : first ? HARM[first]?.[danger as 'flood']?.why ?? 'It can spread from here.' : left === 0 ? 'Every fix is in place.' : 'Tick a fix to see what changes.'}</p>
          {whole > 0 && <div className="risk-drop">
            <div className="risk-meta">
              <span>{cut === 0 ? 'Simulated risk remaining' : `Simulated ${danger === 'fire' ? 'fire' : 'damage'} cut by`}</span>
              <strong className={`risk-pct ${cut === 0 ? 'zero' : ''}`}>{cut === 0 ? '100%' : `${cut}%`}</strong>
            </div>
            <div className="risk-track"><div className="risk-fill" style={{ width: `${100 - cut}%` }} /></div>
          </div>}
        </div>
        <fieldset className="ticks">
          <legend className="hide">Fixes in place</legend>
          {jobs.map(j => <label key={j.kind} className={j.helps ? '' : 'idle'}><input type="checkbox" checked={j.ids.every(id => fixed.has(id))} onChange={() => toggle(j.ids)} />{HAZARDS[j.kind].done}</label>)}
          <button className="link" onClick={() => onFixed(left === 0 ? new Set() : new Set(side.hazards.map(h => h.id)))}>{left === 0 ? 'Undo all fixes' : 'Fix everything'}</button>
        </fieldset>
        <LevelControl danger={danger} level={level} from={from} onLevel={v => setLevels(l => ({ ...l, [danger]: v }))} onFrom={setFrom} onWind={w => { setLevels(l => ({ ...l, [danger]: w.mph })); setFrom(w.from) }} onAgain={() => replay.current?.set({}, true)} />
      </section>
    </>
  )
}
