import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { HAZARDS, type Box, type Hazard } from '../shared/hazards.ts'
import type { P2, Wall } from '../shared/geometry.ts'
import type { DepthMap, Scene } from '../shared/scene.ts'
import { paintFor, type Side } from './house.ts'
import type { Frame } from './replay.ts'

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null), [size, set] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current!, read = () => set({ w: el.clientWidth, h: el.clientHeight }), o = new ResizeObserver(read)
    read(); o.observe(el)
    return () => o.disconnect()
  }, [])
  return [ref, size] as const
}

/** The part of the photo that has to stay in view: the wall, the flags and the line. */
export function focusOf(s: Side): Box {
  const ys = [s.wall.topLeft[1], s.wall.topRight[1], ...s.hazards.map(h => h.pin[1] - 0.09)], ye = [s.wall.bottomLeft[1], s.wall.bottomRight[1]]
  return [0.02, Math.max(0, Math.min(...ys)), 0.98, Math.min(1, Math.max(...ye) + 0.09)]
}

/** Fills the stage with the photo, but never crops the focus out. */
export function frameFor(W: number, H: number, aspect: number, focus: Box, zoom = false): Frame {
  const cover = Math.max(W, H / aspect), contain = Math.min(W, H / aspect), fits = Math.min(W / (focus[2] - focus[0]), H / ((focus[3] - focus[1]) * aspect))
  const w = zoom ? Math.max(cover, Math.min(fits, cover * 1.9)) : Math.min(cover, Math.max(contain, fits)), h = w * aspect
  const place = (stage: number, size: number, mid: number) => size <= stage ? (stage - size) / 2 : Math.min(0, Math.max(stage - size, stage / 2 - mid * size))
  return { x: place(W, w, (focus[0] + focus[2]) / 2), y: place(H, h, (focus[1] + focus[3]) / 2), w, h }
}

/** Works out how tall each flag's wire has to be so no two flags overlap. On a phone only the chosen one shows its name. */
export function layFlags(hazards: Hazard[], f: Frame, W: number, selected?: string | null) {
  const placed: { x0: number; x1: number; y: number }[] = [], small = W > 0 && W < 620
  return hazards.map(h => {
    const x = f.x + h.pin[0] * f.w, y = f.y + h.pin[1] * f.h, label = h.flag ?? HAZARDS[h.kind].flag, shown = !small || h.id === selected
    const width = shown ? label.length * 9.6 + 26 : 26, left = x + width > W - 8
    let wire = small ? 34 : 56
    const span = () => ({ x0: left ? x - width : x, x1: left ? x : x + width, y: y - wire })
    // Lengthen the wire until this flag clears the ones already up.
    for (let k = 0; k < 6 && placed.some(p => { const s = span(); return s.x0 < p.x1 + 4 && s.x1 > p.x0 - 4 && Math.abs(s.y - p.y) < 42 }); k++) wire += 22
    placed.push(span())
    return { h, label, left, wire, shown }
  })
}

interface Props {
  side: Side
  scene: Scene | null
  focus?: Box
  zoom?: boolean
  selected?: string | null
  /** Show flags for these hazards only. */
  only?: string[]
  onSelect?: (id: string) => void
  onPlace?: (at: P2) => void
  onClear?: () => void
  adjust?: (w: Wall) => void
  text?: boolean
  children?: ReactNode
}

export function Stage({ side, scene, focus, zoom, selected, only, onSelect, onPlace, onClear, adjust, text = false }: Props) {
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>()
  const paint = useMemo(() => paintFor(side, scene, text), [side.wall, side.aspect, side.hazards, side.masks, scene, text])
  const f = W ? frameFor(W, H, side.aspect, focus ?? focusOf(side), zoom) : { x: 0, y: 0, w: 0, h: 0 }
  const [moved, setMoved] = useState(false)
  useEffect(() => { if (W) requestAnimationFrame(() => setMoved(true)) }, [W > 0])

  const flags = useMemo(() => layFlags(side.hazards.filter(h => !only || only.includes(h.id)), f, W, selected), [side.hazards, only, f.x, f.y, f.w, f.h, W, selected])

  const point = (e: { clientX: number; clientY: number }): P2 => {
    const r = ref.current!.getBoundingClientRect()
    return [Math.min(1, Math.max(0, (e.clientX - r.left - f.x) / f.w)), Math.min(1, Math.max(0, (e.clientY - r.top - f.y) / f.h))]
  }

  return (
    <div ref={ref} className={`stage ${onPlace ? 'placing' : ''} ${moved ? 'settled' : ''}`} style={{ '--aspect': side.aspect } as React.CSSProperties} onClick={e => { if (onPlace) onPlace(point(e)); else onClear?.() }}>
      <div className="photo" style={{ left: f.x, top: f.y, width: f.w, height: f.h }}>
        <img src={side.src} alt={`The ${side.name.toLowerCase()} of the house`} draggable={false} />
        {side.busy && side.depth && <Sweep depth={side.depth} />}
        {paint && !(side.wallGuessed && !adjust) && (
          <svg viewBox={`0 0 1000 ${1000 * side.aspect}`} aria-hidden="true" key={adjust ? 'adjust' : side.id} className={adjust ? 'paint' : 'paint spray'}>
            {paint.pieces.map((p, i) => <path key={i} d={p.d} style={{ animationDelay: `${Math.max(0, p.x) * 900}ms` }} />)}
            {paint.specks.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} style={{ animationDelay: `${Math.max(0, s.x / 1000) * 900}ms` }} />)}
            {paint.text.map((t, i) => <path key={`t${i}`} className="stroke" d={t.d} strokeWidth={t.width} style={{ animationDelay: `${950 + i * 90}ms` }} />)}
          </svg>
        )}
        {!adjust && flags.map(({ h, label, left, wire, shown }, i) => {
          const body = <><span className="cloth">{shown ? label : ''}</span><span className="wire" /></>
          const props = { className: `flag ${left ? 'left' : ''} ${selected === h.id ? 'on' : ''} ${shown ? '' : 'blank'}`, style: { left: `${h.pin[0] * 100}%`, top: `${h.pin[1] * 100}%`, height: wire, marginTop: -wire, animationDelay: `${1000 + i * 90}ms` } }
          return onSelect
            ? <button key={h.id} {...props} aria-label={label} aria-pressed={selected === h.id} onClick={e => { e.stopPropagation(); onSelect(h.id) }}>{body}</button>
            : <div key={h.id} {...props}>{body}</div>
        })}
        {adjust && <Corners wall={side.wall} aspect={side.aspect} point={point} onChange={adjust} />}
      </div>
    </div>
  )
}

/** Shows the depth map the moment it arrives: near is light, far is dark. */
function Sweep({ depth }: { depth: DepthMap }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!, out = g.createImageData(depth.w, depth.h)
    let lo = Infinity, hi = -Infinity
    for (let i = 0; i < depth.w * depth.h; i++) { lo = Math.min(lo, depth.d[i]); hi = Math.max(hi, depth.d[i]) }
    for (let i = 0; i < depth.w * depth.h; i++) { const v = (depth.d[i] - lo) / (hi - lo || 1); out.data.set([14 + v * 241, 19 + v * 236, 27 + v * 228, 255], i * 4) }
    c.width = depth.w; c.height = depth.h; g.putImageData(out, 0, 0)
  }, [depth])
  return <canvas ref={ref} className="sweep" aria-hidden="true" />
}

const CORNERS = [['topLeft', 'Top left'], ['topRight', 'Top right'], ['bottomRight', 'Bottom right'], ['bottomLeft', 'Bottom left']] as const

function Corners({ wall, aspect, point, onChange }: { wall: Wall; aspect: number; point: (e: { clientX: number; clientY: number }) => P2; onChange: (w: Wall) => void }) {
  return (
    <>
      <svg className="quad" viewBox={`0 0 1000 ${1000 * aspect}`} aria-hidden="true"><polygon points={CORNERS.map(([k]) => `${wall[k][0] * 1000},${wall[k][1] * 1000 * aspect}`).join(' ')} /></svg>
      {CORNERS.map(([k, name]) => (
        <button key={k} className="corner" aria-label={`${name} corner of the wall. Use the arrow keys to move it.`} style={{ left: `${wall[k][0] * 100}%`, top: `${wall[k][1] * 100}%` }}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) onChange({ ...wall, [k]: point(e) }) }}
          onKeyDown={e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); const s = e.shiftKey ? 0.02 : 0.004; onChange({ ...wall, [k]: [wall[k][0] + d[0] * s, wall[k][1] + d[1] * s] }) } }} />
      ))}
    </>
  )
}
