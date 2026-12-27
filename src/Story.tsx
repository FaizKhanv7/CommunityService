/**
 * The start page's scroll story. The fire is recorded once from the real simulation, and scrolling moves
 * through that recording in both directions. The embers in the air keep moving on their own.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Embers, tally } from '../shared/embers.ts'
import { toWorld } from '../shared/geometry.ts'
import { HAZARDS, type Kind } from '../shared/hazards.ts'
import type { Scene } from '../shared/scene.ts'
import type { Storms } from '../shared/dangers.ts'
import { EXAMPLE_BLOCKS, EXAMPLE_BUSHES, EXAMPLE_PIECES } from '../shared/example.ts'
import { sizeOf, Storm } from '../shared/storm.ts'
import type { Side } from './house.ts'
import { loadHouse, Model, place, type View } from './model.ts'
import { COUNT, lampsOf, Run } from './replay.ts'
import { layFlags, useSize } from './Stage.tsx'

const WIND = { mph: 40, from: 30 }
/** One step of the story is this much of a screen's height. */
const STEP = 0.85
const END = 12.6
/** Seconds between recorded frames. */
const EVERY = 0.2

interface Film { frames: Uint8Array[]; lamps: Float32Array[]; w: number; h: number; caught: number[]; order: number[] }

/** Runs the simulation in short bursts so the page stays responsive while it records. */
async function record(scene: Scene, kinds: Kind[], seconds = 19): Promise<Film> {
  const run = new Run(scene, kinds, new Set(), WIND), frames = [run.fire.pixels.slice()], lamps = [lampsOf(run.fire)]
  for (let i = 1; i <= seconds * 30; i++) {
    run.advance()
    if (i % (EVERY * 30) === 0) { frames.push(run.fire.pixels.slice()); lamps.push(lampsOf(run.fire)) }
    if (i % 24 === 0) await new Promise(r => setTimeout(r))
  }
  const t = tally(scene, kinds)
  return { frames, lamps, w: run.fire.w, h: run.fire.h, caught: [...run.fire.caught], order: kinds.map((_, i) => i).sort((a, b) => t[b].lit - t[a].lit) }
}
const films = new WeakMap<Scene, Promise<Film>>()
const filmOf = (s: Scene, k: Kind[]) => { let f = films.get(s); if (!f) films.set(s, f = record(s, k)); return f }

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x) }
/** Reads a value off a list of [position, value] points. */
function along(s: number, keys: [number, number][], ease = smooth) {
  if (s <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) if (s < keys[i][0]) { const [a, va] = keys[i - 1], [b, vb] = keys[i]; return va + (vb - va) * ease((s - a) / (b - a)) }
  return keys[keys.length - 1][1]
}
const steady = (x: number) => x

/** After the fire, the same yard in other weather. These play live for as long as you stay on them. */
const BEATS: { from: number; to: number; danger: Storms; level: number }[] = [{ from: 8.62, to: 9.6, danger: 'flood', level: 20 }, { from: 9.6, to: 10.5, danger: 'quake', level: 60 }, { from: 10.5, to: 11.4, danger: 'snow', level: 12 }]

/** Where the camera stands and what it looks at: along the front wall, into the house, and up, all in feet. */
type Spot = [number, number, number, number, number, number]
const HERO: Spot = [31, -31, 5, 12.5, 2, 6.4], SKY: Spot = [35, -33, 5, 6, 14, 17], GUTTER: Spot = [19, -9.5, 10.6, 7, -0.5, 8.2], BED: Spot = [31.5, -14, 4.6, 23.6, -2.4, 2], WIDE: Spot = [38, -37, 15, 12, 5, 3], ABOVE: Spot = [44, -38, 33, 12, 6, -1], HOME: Spot = [27, -34, 4.4, 11, 3, 6.6], TIDE: Spot = [39, -24, 7.5, 24, 0, 3], CORNER: Spot = [41, -17, 6.5, 32, 0, 2], ICE: Spot = [24, -18, 4.6, 13, 1, 5.4]
/** The two close-ups follow whatever the simulation lit first. */
const shotsFor = (gutterFirst: boolean): [number, Spot][] => [[-0.1, HERO], [0.95, SKY], [1.7, SKY], [2.55, gutterFirst ? GUTTER : BED], [3.2, gutterFirst ? GUTTER : BED], [3.95, gutterFirst ? BED : GUTTER], [4.4, gutterFirst ? BED : GUTTER], [5.1, WIDE], [5.85, ABOVE], [7.45, ABOVE], [8.4, HOME], [8.6, HOME], [9, TIDE], [9.5, TIDE], [9.75, CORNER], [10.4, CORNER], [10.7, ICE], [11.35, ICE], [11.9, HOME], [END, HOME]]

/** Where the flags stand when the camera is overhead, chosen so they don't cover each other. */
const POSTS: Partial<Record<Kind, [number, number, number]>> = { mulch: [3, -4, 0.3], needles: [16, -1.6, 8.6], shrub: [19.8, -3, 4.2], firewood: [32.6, 0.6, 2.8], fence: [42, 1.9, 6.5], bins: [37.5, -1, 4], furniture: [-1.5, 1, 3.4], pots: [0, -4.6, 2.4] }
const EMPTY = new Uint8Array(2), GUTTER_FIRST = shotsFor(true), BED_FIRST = shotsFor(false)

function Words({ children }: { children: string }) {
  return <>{children.split(' ').map((w, i) => <span className="word" key={i}><span>{w}</span>{' '}</span>)}</>
}

export function Story({ side, scene, onFail, children }: { side: Side; scene: Scene; onFail: () => void; children: ReactNode }) {
  const [pin, { w: W, h: H }] = useSize<HTMLDivElement>()
  const track = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), over = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null)
  const [film, setFilm] = useState<Film | null>(null), [done, setDone] = useState(-1), [chapter, setChapter] = useState(0)
  const kinds = useMemo(() => side.hazards.map(h => h.kind), [side.hazards])
  const size = useRef({ W, H }), reel = useRef<Film | null>(null)
  const [model, setModel] = useState<Model | null>(null)
  size.current = { W, H }; reel.current = film

  const view = (p: number[]): View => ({ eye: place(scene, p[0], p[1], p[2]), at: place(scene, p[3], p[4], p[5]) })
  // Where each flag stands once the camera is overhead.
  const planted = useMemo(() => {
    if (!model || !W) return []
    model.aim(view(ABOVE))
    return side.hazards.map(h => ({ ...h, pin: model.onScreen(POSTS[h.kind] ? place(scene, ...POSTS[h.kind]!) : toWorld(scene.cam, h.pin, scene.Z[Math.floor(h.pin[1] * scene.h) * scene.w + Math.floor(h.pin[0] * scene.w)])) }))
  }, [model, W, H, side.hazards, scene])
  const order = film?.order ?? kinds.map((_, i) => i), current = done >= 0 && done < order.length ? side.hazards[order[done]].id : null
  const flags = useMemo(() => layFlags(planted, { x: 0, y: 0, w: W, h: H }, W, current), [planted, W, H, current])
  const next = film ? film.caught.slice(1, 3).map(i => HAZARDS[kinds[i]].noun.toLowerCase()) : []

  useEffect(() => { let live = true; void filmOf(scene, kinds).then(f => { if (live) setFilm(f) }); return () => { live = false } }, [scene, kinds])

  useEffect(() => {
    const fixed = new Set<number>(), gone = new Set<Kind>()
    const embers = new Embers(scene, kinds, fixed, WIND, COUNT, 9)
    let raf = 0, painter: Model | null = null, last = 0, owed = 0, s = NaN, step = -2, mix = new Uint8Array(0), live = true
    const lamps = new Float32Array(32), nothing = new Float32Array(32), sizes = kinds.map((_, i) => sizeOf(scene, i)?.size ?? null)
    let storm: Storm | null = null, late = 0
    const captions = [...pin.current!.querySelectorAll<HTMLElement>('[data-in]')].map(el => ({ el, from: Number(el.dataset.in), to: Number(el.dataset.out), words: [...el.querySelectorAll<HTMLElement>('.word > span')] }))

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const { W, H } = size.current, dt = Math.min(0.1, (now - (last || now)) / 1000), box = track.current!.getBoundingClientRect()
      last = now
      if (!painter || !W || box.top > innerHeight || box.bottom < 0) return
      const want = -box.top / (H * STEP)
      // Trail the scroll a little, so a notched mouse wheel still looks fluid.
      s = Number.isNaN(s) ? want : s + (want - s) * (1 - Math.exp(-dt * 10))
      if (Math.abs(want - s) < 0.0005) s = want

      const dusk = along(s, [[-0.15, 0], [0.85, 1], [4.9, 1], [5.7, 0.4], [7.45, 0.4], [8.1, 1]])
      const awake = along(s, [[0.75, 0], [1.4, COUNT], [4.9, COUNT], [5.5, 0], [7.5, 0], [8.1, COUNT]])
      const glow = along(s, [[0.1, 0], [0.95, 1], [4.9, 1], [5.6, 0], [7.5, 0], [8.1, 1]])
      if (s > 7.4) kinds.forEach((_, i) => fixed.add(i)); else fixed.clear()
      if (awake > 0) { owed += dt; for (; owed >= 1 / 30; owed -= 1 / 30) embers.step(() => {}) }

      const f = reel.current
      let pixels = new Uint8Array(2), w = 1, h = 1
      lamps.fill(0)
      if (f) {
        const at = along(s, [[1.95, 0], [2.5, 4], [2.95, 7.5], [3.4, 10], [4.3, 15], [5, 19], [5.75, 0]], steady) / EVERY, i = Math.min(f.frames.length - 1, Math.floor(at)), t = at - i, a = f.frames[i], b = f.frames[Math.min(f.frames.length - 1, i + 1)]
        if (mix.length !== a.length) mix = new Uint8Array(a.length)
        for (let k = 0; k < a.length; k++) mix[k] = a[k] + (b[k] - a[k]) * t
        // Flame height belongs to the material, so it switches on at once and only the heat is blended.
        for (let k = 1; k < a.length; k += 2) mix[k] = Math.max(a[k], b[k])
        const la = f.lamps[i], lb = f.lamps[Math.min(f.lamps.length - 1, i + 1)]
        for (let k = 0; k < 32; k += 4) { const p = la[k + 3] > 0 ? la : lb, q = lb[k + 3] > 0 ? lb : la; for (let c = 0; c < 3; c++) lamps[k + c] = p[k + c] + (q[k + c] - p[k + c]) * t; lamps[k + 3] = la[k + 3] + (lb[k + 3] - la[k + 3]) * t }
        pixels = mix; w = f.w; h = f.h
      }

      const SHOTS = f && kinds[f.caught[0]] !== 'needles' ? BED_FIRST : GUTTER_FIRST
      let n = SHOTS.findIndex(([at]) => s < at)
      if (n < 0) n = SHOTS.length - 1
      const from = SHOTS[Math.max(0, n - 1)], to = SHOTS[n], t = n === 0 ? 1 : smooth((s - from[0]) / (to[0] - from[0])), spot = from[1].map((v, i) => v + (to[1][i] - v) * t)
      const on = clamp((s - 5.55) / 0.85), away = clamp((s - 7.45) / 0.4), struck = s > 7.4 ? kinds.length : s < 6.6 ? 0 : Math.min(kinds.length, Math.floor((s - 6.75) / 0.13))
      gone.clear()
      if (f) for (const i of f.order.slice(0, Math.max(0, struck))) gone.add(kinds[i])
      if (!BEATS.some(b => s >= b.from && s < b.to)) painter.draw({ view: view(spot), time: now / 1000, dusk, glow, line: on * (1 - away), fixed: gone, fire: { w, h, pixels }, lamps, embers: embers.p, awake })
      // Seen in passing, so the storms start already under way.
      const beat = BEATS.find(b => s >= b.from && s < b.to)
      if (!beat) storm = null
      else {
        if (storm?.danger !== beat.danger) { storm = new Storm(beat.danger, beat.level, 30, kinds, new Set(), EXAMPLE_PIECES, sizes, EXAMPLE_BLOCKS, EXAMPLE_BUSHES); for (let i = 0; i < (beat.danger === 'quake' ? 20 : 110); i++) storm.step(); late = 0 }
        for (late = Math.min(late + dt, 0.1); late >= 1 / 30; late -= 1 / 30) storm.step()
      }
      if (storm) painter.draw({ view: view(spot), time: now / 1000, dusk: 0, glow: 0, line: 0, fixed: new Set(), fire: { w: 1, h: 1, pixels: EMPTY }, lamps: nothing, embers: nothing, awake: 0, storm })
      scrim.current!.style.opacity = String(clamp(s / 0.6))

      for (const c of captions) {
        const up = (s - c.from) / 0.34, down = c.to > END ? 0 : (s - c.to + 0.26) / 0.26
        c.el.style.visibility = up > 0 && down < 1 ? 'visible' : 'hidden'
        c.el.style.opacity = String(c.words.length ? 1 - clamp(down) : clamp(up) * (1 - clamp(down)))
        c.words.forEach((el, i) => { el.style.transform = `translateY(${(1 - smooth(up * 1.7 - i * 0.7 / c.words.length)) * 110}%)` })
      }
      over.current!.style.visibility = s > 5.4 && s < 8 ? 'visible' : 'hidden'
      over.current!.querySelectorAll<HTMLElement>('.flag').forEach((el, i) => {
        const rank = f ? f.order.indexOf(i) : i, k = smooth((s - 6 - i * 0.07) / 0.25) * (1 - smooth((s - 6.82 - rank * 0.13) / 0.12))
        el.style.opacity = String(k); el.style.translate = `0 ${(k - 1) * 22}px`
      })
      const now2 = s < 6.6 || s > 7.7 ? -1 : Math.min(kinds.length, Math.floor((s - 6.75) / 0.13))
      if (now2 !== step) { step = now2; setDone(now2) }
      const ch = s < 2.2 ? 0 : s < 4.6 ? 1 : s < 6.6 ? 2 : s < 8.6 ? 3 : s < 9.65 ? 4 : s < 10.55 ? 5 : s < 11.6 ? 6 : 7
      setChapter(old => old === ch ? old : ch)
    }

    loadHouse().then(house => { if (!live) return; painter = new Model(canvas.current!, house, scene); setModel(painter) }).catch(e => { console.error(e); if (live) onFail() })
    raf = requestAnimationFrame(tick)
    return () => { live = false; cancelAnimationFrame(raf); painter?.stop() }
  }, [scene, side, kinds])

  const cap = (from: number, to: number, text: string) => <h2 className="cap" data-in={from} data-out={to}><Words>{text}</Words></h2>

  return (
    <div className="track" ref={track} style={{ height: `calc(100vh * ${END * STEP + 1})` }}>
      <div className="pin" ref={pin}>
        <img src={side.src} alt="" className="poster" />
        <canvas ref={canvas} className={model ? 'up' : 'wait'} aria-hidden="true" />
        <div className="scrim" ref={scrim} />
        <div className="story-rail" aria-hidden="true">{[0, 1, 2, 3, 4, 5, 6, 7].map(i => <span key={i} className={i === chapter ? 'on' : ''} />)}</div>
        <div className="photo whole" ref={over} aria-hidden="true">
          {flags.map(({ h, label, left, wire, shown }) => <div key={h.id} className={`flag ${left ? 'left' : ''} ${shown ? '' : 'blank'}`} style={{ left: `${h.pin[0] * 100}%`, top: `${h.pin[1] * 100}%`, height: wire, marginTop: -wire }}><span className="cloth">{shown ? label : ''}</span><span className="wire" /></div>)}
        </div>
        {cap(0.3, 1.15, 'The wildfire is still down the road.')}
        {cap(1.2, 2.1, 'Its embers got here first.')}
        {cap(2.3, 3.4, `${film ? HAZARDS[kinds[film.caught[0]]].noun : 'The gutter'} catches first.`)}
        {cap(3.5, 4.55, next.length ? `Then ${next.join(' and ')}.` : 'Then it spreads.')}
        {cap(4.65, 5.45, 'It all started within five feet of the walls.')}
        {cap(5.6, 6.65, 'So that is where you start.')}
        <div className="cap steps" data-in={6.65} data-out={7.7}>
          <h2>Fix these first.</h2>
          <ol>{order.slice(0, 5).map((k, i) => <li key={k} className={i < done ? 'did' : ''}>{HAZARDS[kinds[k]].fix}</li>)}</ol>
        </div>
        {cap(7.85, 8.55, 'Same wind, same embers. Nothing catches.')}
        {cap(8.75, 9.55, 'The same things float off in a flood.')}
        {cap(9.72, 10.45, 'In an earthquake they come down.')}
        {cap(10.62, 11.35, 'In snow, a full gutter freezes over.')}
        <div className="cap last" data-in={11.75} data-out={99}>{children}</div>
      </div>
    </div>
  )
}
