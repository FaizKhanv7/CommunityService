import { useEffect, useMemo, useRef, useState } from 'react'
import { tally, type Wind } from '../shared/embers.ts'
import { HAZARDS } from '../shared/hazards.ts'
import type { Fire } from '../shared/fire.ts'
import type { Scene } from '../shared/scene.ts'
import type { Side } from './house.ts'
import { HouseReplay, loadHouse } from './model.ts'
import { HOME, Replay } from './replay.ts'
import { focusOf, frameFor, useSize } from './Stage.tsx'
import { WindControl } from './WindControl.tsx'

interface Props { side: Side; scene: Scene; fixed: Set<string>; onFixed: (f: Set<string>) => void }

export function ReplayScreen({ side, scene, fixed, onFixed }: Props) {
  const [ref, size] = useSize<HTMLDivElement>(), canvas = useRef<HTMLCanvasElement>(null), replay = useRef<Replay | HouseReplay | null>(null), solid = side.id === 'example'
  const [wind, setWind] = useState<Wind>({ mph: 40, from: 30 })
  const [caught, setCaught] = useState<number[]>([]), [seconds, setSeconds] = useState(0), [failed, setFailed] = useState(false)
  const [away, setAway] = useState(false), [close, setClose] = useState(false)
  const grip = useRef<{ x: number; y: number; turn: number; rise: number } | null>(null)
  const off = () => new Set(side.hazards.flatMap((h, i) => fixed.has(h.id) ? [i] : []))

  useEffect(() => {
    let gone = false
    const kinds = side.hazards.map(h => h.kind), still = matchMedia('(prefers-reduced-motion: reduce)').matches, tell = (f: Fire, t: number) => { setCaught([...f.caught]); setSeconds(Math.floor(t)) }
    const begin = (make: () => Replay | HouseReplay) => { if (gone) return; try { replay.current = make(); place() } catch (e) { console.error(e); setFailed(true) } }
    // The example is a full 3D model. Your own photos become 3D from their measured depth.
    if (solid) loadHouse().then(house => begin(() => new HouseReplay(canvas.current!, house, scene, kinds, off(), wind, still, tell)), e => { console.error(e); if (!gone) setFailed(true) })
    else { const img = new Image(); img.onload = () => begin(() => new Replay(canvas.current!, img, scene, kinds, off(), wind, still, tell)); img.src = side.src }
    return () => { gone = true; replay.current?.stop(); replay.current = null }
  }, [scene, side.src])

  const place = () => { if (replay.current instanceof Replay && size.w) replay.current.frame = frameFor(size.w, size.h, side.aspect, focusOf(side)) }
  useEffect(place)
  const firstRun = useRef(true)
  useEffect(() => { if (firstRun.current) { firstRun.current = false; return } replay.current?.restart(off()) }, [fixed])
  useEffect(() => { replay.current?.setWind(wind) }, [wind])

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

  const first = side.hazards[caught[0]], left = side.hazards.filter(h => !fixed.has(h.id)).length
  const kindsKey = side.hazards.map(h => h.kind).join(',')
  const baseline = useMemo(() => tally(scene, side.hazards.map(h => h.kind), new Set(), 1500), [scene, kindsKey])
  const totalLit = baseline.reduce((sum, t) => sum + t.lit, 0)
  const remainingLit = side.hazards.reduce((sum, h, i) => sum + (fixed.has(h.id) ? 0 : baseline[i]?.lit ?? 0), 0)
  const cutPct = totalLit > 0 ? Math.round(((totalLit - remainingLit) / totalLit) * 100) : left === 0 ? 100 : 0
  const title = first ? `${HAZARDS[first.kind].noun} caught first` : left === 0 && seconds > 8 ? 'Nothing has caught' : seconds > 25 ? 'Nothing yet' : 'Embers are landing'
  // Three shrubs are one job, so they share a name and a tick box.
  const rest = [...new Set(caught.map(i => side.hazards[i].kind))].slice(1).map(k => HAZARDS[k].noun.replace(/^The /, 'the '))
  const jobs = [...new Set(side.hazards.map(h => h.kind))].map(kind => ({ kind, ids: side.hazards.filter(h => h.kind === kind).map(h => h.id) }))
  const toggle = (ids: string[]) => { const n = new Set(fixed), undo = ids.every(id => n.has(id)); for (const id of ids) if (undo) n.delete(id); else n.add(id); onFixed(n) }

  return (
    <>
      <div ref={ref} className="stage dark" style={{ '--aspect': side.aspect } as React.CSSProperties}>
        <canvas ref={canvas} className="hold" tabIndex={0} role="img" aria-label="Simulation of embers blowing at the house, in 3D. Left and right arrows move round it, up and down step closer or back." onKeyDown={keys}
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
          <h2>{title}</h2>
          <p>{rest.length > 0 ? `Then ${rest.length > 1 ? `${rest.slice(0, -1).join(', ')} and ${rest.at(-1)}` : rest[0]}.` : first ? 'It can spread from here.' : left === 0 ? 'Every fix is in place.' : 'Tick a fix to see what changes.'}</p>
          {totalLit > 0 && (
            <div className="risk-drop" aria-label={`Risk reduced by ${cutPct}%`}>
              <div className="risk-meta">
                <span>{cutPct > 0 ? `${cutPct}% fewer ignitions` : 'Baseline risk'}</span>
                <span>{left} of {side.hazards.length} left</span>
              </div>
              <div className="risk-track"><div className="risk-fill" style={{ width: `${Math.max(0, 100 - cutPct)}%` }} /></div>
            </div>
          )}
        </div>
        <fieldset className="ticks">
          <legend className="hide">Fixes in place</legend>
          {jobs.map(j => <label key={j.kind}><input type="checkbox" checked={j.ids.every(id => fixed.has(id))} onChange={() => toggle(j.ids)} />{HAZARDS[j.kind].done}</label>)}
          <button className="link" onClick={() => onFixed(left === 0 ? new Set() : new Set(side.hazards.map(h => h.id)))}>{left === 0 ? 'Undo all fixes' : 'Fix everything'}</button>
        </fieldset>
        <WindControl wind={wind} onWind={setWind} onAgain={() => replay.current?.restart(off())} />
      </section>
    </>
  )
}
