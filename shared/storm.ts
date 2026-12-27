/**
 * Plays out a flood, a windstorm, an earthquake, snow or rain. Things that give way become solid bodies with
 * weight: water lifts them, wind pushes them, the ground shakes under them, and they bump into each other and the house.
 *
 * It is a small rigid-body simulation in the style of extended position-based dynamics (Müller et al., 2020).
 * Everything runs in the house's own feet: along the wall, up, and out from the wall.
 */
import { breaks, DANGER, PUSH, solid, weigh, type Size, type Storms } from './dangers.ts'
import { toWorld, type Footing } from './geometry.ts'
import type { Kind } from './hazards.ts'
import { dice, type Scene } from './scene.ts'

type V3 = [number, number, number]
type Q = [number, number, number, number]

/** One loose thing. The example house lists its own, and photos get theirs from what was measured. */
export interface Piece {
  hazard: number
  /** Objects in the 3D model that move with it. */
  names?: string[]
  /** Corners of its box: along the wall, up, out from the wall. For a log, the two ends. */
  lo: V3; hi: V3
  /** Set for logs: how thick, from middle to bark. */
  r?: number
  lbs?: number
  /** How tall it stands with its plant, if that is taller than the box. */
  top?: number
}

export interface Body extends Piece {
  /** Middle of its weight now, and where it started. */
  p: V3; home: V3
  q: Q; v: V3; w: V3
  half: V3; W: number; inv: V3; pts: V3[]; rad: number; reach: number
  floor: number; back: number; fill: number; sail: number
  awake: boolean
  /** Which way it topples, for tall things that rock over instead of sliding. */
  tips: V3 | null
}

const G = 32.2, SUB = 8, DT = 1 / 30
/** How quickly each danger builds, in its own units per second. */
const BUILD: Record<Storms, number> = { flood: 1.7, wind: 13, quake: 60, snow: 1.15, rain: 0.8 }
/** An earthquake stops. Seconds of strong shaking, then how long it takes to fade. */
export const SHAKES = 14, FADES = 4

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export function turn(q: Q, v: V3): V3 {
  const u: V3 = [q[0], q[1], q[2]], t = cross(u, v), c = cross(u, t)
  return [v[0] + 2 * (q[3] * t[0] + c[0]), v[1] + 2 * (q[3] * t[1] + c[1]), v[2] + 2 * (q[3] * t[2] + c[2])]
}
const back = (q: Q, v: V3) => turn([-q[0], -q[1], -q[2], q[3]], v)
function spin(q: Q, w: V3, k: number) {
  const [x, y, z, s] = q, [a, b, c] = [w[0] * k / 2, w[1] * k / 2, w[2] * k / 2]
  q[0] += a * s + b * z - c * y; q[1] += b * s + c * x - a * z; q[2] += c * s + a * y - b * x; q[3] -= a * x + b * y + c * z
  const n = 1 / Math.hypot(q[0], q[1], q[2], q[3]); q[0] *= n; q[1] *= n; q[2] *= n; q[3] *= n
}

export function sizeOfPiece(p: Piece): Size {
  const r = p.r ?? 0
  return { w: Math.abs(p.hi[0] - p.lo[0]) + 2 * r, h: (p.top ?? p.hi[1]) - p.lo[1] + 2 * r, d: Math.abs(p.hi[2] - p.lo[2]) + 2 * r, base: Math.max(0, Math.min(p.lo[1], p.hi[1]) - r), lbs: p.lbs }
}

/** How big each hazard is in feet, from the photo's cells. */
export function sizeOf({ w, h, cam, footing: f, Z, what }: Scene, index: number): { size: Size; mid: P2; front: number } | null {
  const s: number[] = [], y: number[] = [], o: number[] = []
  for (let c = 0; c < what.length; c += 2) {
    if (what[c] !== index + 1) continue
    const i = c % w, p = toWorld(cam, [(i + 0.5) / w, ((c - i) / w + 0.5) / h], Z[c]), dx = p[0] - f.a[0], dz = p[2] - f.a[1]
    s.push(dx * f.along[0] + dz * f.along[1]); y.push(p[1]); o.push(dx * f.out[0] + dz * f.out[1])
  }
  if (s.length < 4) return null
  // Leave out the last few per cent each way, where the outline is ragged.
  const span = (v: number[]) => { v.sort((a, b) => a - b); return [v[Math.floor(v.length * 0.04)], v[Math.min(v.length - 1, Math.floor(v.length * 0.96))]] }
  const [s0, s1] = span(s), [y0, y1] = span(y), [o0, o1] = span(o), base = y0 < 0.6 ? 0 : y0, tall = Math.max(0.3, y1 - base), wide = Math.max(0.3, s1 - s0)
  // A photo only shows the front of a thing, so how deep it goes is taken from its other two sides.
  const deep = Math.max(Math.min(o1 - o0, wide * 1.5), Math.min(wide, tall, 3) * 0.75)
  return { size: { w: wide, h: tall, d: deep, base }, mid: [(s0 + s1) / 2, (y0 + y1) / 2], front: o1 }
}
type P2 = [number, number]

/** Kinds that can leave where they are. The rest bend, clog or fill instead. */
export const LOOSE: ReadonlySet<Kind> = new Set<Kind>(['firewood', 'fence', 'furniture', 'bins', 'pots', 'deck'])

/** Turns what is in a photo into pieces. A stack of firewood becomes a grid of logs. */
export function piecesOf(scene: Scene, kinds: Kind[]): Piece[] {
  return kinds.flatMap((kind, hazard): Piece[] => {
    if (!LOOSE.has(kind)) return []
    const m = sizeOf(scene, hazard)
    if (!m) return []
    const { w, h, d, base } = m.size, s0 = m.mid[0] - w / 2, o1 = m.front, o0 = o1 - d
    if (kind !== 'firewood') return [{ hazard, lo: [s0, base, o0], hi: [s0 + w, base + h, o1] }]
    const nx = Math.max(1, Math.min(7, Math.round(w / 0.7))), ny = Math.max(1, Math.min(5, Math.round(h / 0.6))), r = Math.min(w / nx, h / ny) / 2
    return Array.from({ length: nx * ny }, (_, k) => { const s = s0 + (k % nx + 0.5) * w / nx, y = base + (Math.floor(k / nx) + 0.5) * h / ny; return { hazard, lo: [s, y, o0 + r] as V3, hi: [s, y, Math.max(o0 + r + 0.1, o1 - r)] as V3, r } })
  })
}

/** Solid parts of the house, as spans along the wall and out from it. Out is negative inside. */
export type Block = [number, number, number, number]
export const blocksOf = (f: Footing): Block[] => [[f.cornerLeft ? 0 : -90, f.cornerRight ? f.length : f.length + 90, -40, 0]]

export class Storm {
  clock = 0
  /** Where the slider's own quantity is now. It climbs to the target. */
  level = 0
  /** The worst it has been so far. */
  peak = 0
  target: number
  readonly bodies: Body[]
  /** The level at which each hazard gives way, or null if it holds. */
  readonly at: (number | null)[]
  /** Hazards that have given way, in order, and when each one did. */
  readonly gone: number[] = []
  readonly when: number[]
  /** How far the ground has moved, in feet, and how hard it is pushing. */
  readonly ground: V3 = [0, 0, 0]
  private readonly pull: V3 = [0, 0, 0]
  /** Which way the wind blows in the house's own feet. */
  blow: V3 = [0, 0, 0]
  gust = 1
  private readonly roll = dice(23)
  private readonly shake = 0.2 + dice(5)()

  constructor(readonly danger: Storms, target: number, from: number, readonly kinds: Kind[], readonly fixed: Set<number>, pieces: Piece[], sizes: (Size | null)[], readonly blocks: Block[], private readonly bushes: [number, number, number, number][] = []) {
    this.target = target
    this.at = kinds.map((k, i) => { const s = sizes[i]; return s ? breaks(k, danger, s) : null })
    // A hazard made of several things goes when the first of them does.
    const each = pieces.map(p => kinds[p.hazard] === 'firewood' ? null : breaks(kinds[p.hazard], danger, sizeOfPiece(p)))
    pieces.forEach((p, i) => { if (each[i] !== null) this.at[p.hazard] = Math.min(this.at[p.hazard] ?? Infinity, each[i]!) })
    this.when = kinds.map(() => Infinity)
    this.setWind(from)
    const lows = kinds.map((_, i) => Math.min(...pieces.filter(p => p.hazard === i).map(p => Math.min(p.lo[1], p.hi[1]) - (p.r ?? 0))))
    this.bodies = pieces.filter(p => !fixed.has(p.hazard)).map(p => this.make(p, each[pieces.indexOf(p)] ?? this.at[p.hazard], Math.max(-1, lows[p.hazard])))
    this.order = new Map(this.bodies.map((b, i) => [b, i]))
  }

  setWind(from: number) { const t = from * Math.PI / 180; this.blow = [Math.sin(t), 0, -Math.cos(t)] }

  private readonly own = new Map<Body, number | null>()
  private readonly order: Map<Body, number>
  private make(p: Piece, at: number | null, floor: number): Body {
    const kind = this.kinds[p.hazard], size = sizeOfPiece(p), r = p.r ?? 0, W = p.r ? Math.max(3, Math.PI * r * r * Math.hypot(p.hi[0] - p.lo[0], p.hi[1] - p.lo[1], p.hi[2] - p.lo[2]) * 40) : weigh(kind, size)
    const home: V3 = [(p.lo[0] + p.hi[0]) / 2, (p.lo[1] + p.hi[1]) / 2, (p.lo[2] + p.hi[2]) / 2], half: V3 = [0, 1, 2].map(i => Math.abs(p.hi[i] - p.lo[i]) / 2) as V3
    let pts: V3[]
    if (r) pts = [-1, -0.5, 0, 0.5, 1].map(t => [0, 1, 2].map(i => (p.hi[i] - p.lo[i]) / 2 * t) as V3)
    else pts = [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => [x * half[0], y * half[1], z * half[2]] as V3)))
    const e = half.map(v => 2 * (v + r)), m = W / G / 12, inv: V3 = [1 / (m * (e[1] ** 2 + e[2] ** 2)), 1 / (m * (e[0] ** 2 + e[2] ** 2)), 1 / (m * (e[0] ** 2 + e[1] ** 2))]
    // A pot carries its weight low, in the soil, and its plant catches the wind above it.
    const low = Math.min(p.lo[1], p.hi[1]) - r, draft = Math.max(0.06, ((this.danger === 'flood' && at !== null ? at / 12 : 0.5) - Math.max(0, low)))
    const b: Body = {
      ...p, p: [...home], home, q: [0, 0, 0, 1], v: [0, 0, 0], w: [0, 0, 0], half, W, inv, pts, rad: r, reach: Math.hypot(...half) + r, awake: false,
      tips: (kind === 'pots' || kind === 'bins') && (this.danger === 'quake' || this.danger === 'wind') ? [0, 0, 0] : null,
      floor, back: Math.min(...[p.lo[2], p.hi[2]]) - r,
      fill: r ? 1.55 : kind === 'pots' ? 0.3 : W / (62.4 * e[0] * e[2] * Math.min(draft, half[1] * 1.7)), sail: solid(kind),
    }
    this.own.set(b, at)
    return b
  }

  private wake(hazard: number) {
    if (!this.gone.includes(hazard)) { this.gone.push(hazard); this.when[hazard] = this.clock }
  }

  /** Moves everything on by a thirtieth of a second. */
  step() {
    this.clock += DT
    const t = this.clock, { danger } = this
    if (danger === 'quake') this.level = this.target * Math.min(1, t / 1.6) * Math.max(0, Math.min(1, (SHAKES + FADES - t) / FADES))
    else { const by = BUILD[danger] * DT * Math.max(1, DANGER[danger].max / 60); this.level += Math.max(-by * 3, Math.min(by, this.target - this.level)) }
    this.peak = Math.max(this.peak, this.level)
    this.gust = 0.8 + 0.2 * Math.sin(t * 1.1 + 2 * Math.sin(t * 0.43)) + 0.06 * Math.sin(t * 5.3)
    if (danger === 'quake') {
      // A handful of waves between one and five a second. Position and push come from the same waves.
      const a = this.level / 100 * G * 0.55
      for (let i = 0; i < 3; i++) { this.ground[i] = 0; this.pull[i] = 0; for (const [hz, k] of [[1.3, 0.5], [2.3, 0.75], [3.7, 0.6], [5.1, 0.35]] as const) { const o = hz * 6.283, ph = this.shake * (i * 7 + hz * 11) + i * 2.1, s = Math.sin(o * t + ph) * k * a * (i === 1 ? 0.35 : 1); this.pull[i] += s; this.ground[i] += -s / (o * o) } }
    }
    this.at.forEach((at, i) => { if (at !== null && this.level >= at && !this.fixed.has(i)) this.wake(i) })
    for (const b of this.bodies) { const at = this.own.get(b) ?? this.at[b.hazard]; if (!b.awake && at !== null && this.level >= at) this.rouse(b) }
    // Whatever has blown right off the property can be left to it.
    const live = this.bodies.filter(b => b.awake && Math.hypot(b.p[0] - b.home[0], b.p[2] - b.home[2]) < 150)
    if (live.length) for (let k = 0; k < SUB; k++) this.sub(live, DT / SUB)
  }

  private rouse(b: Body) {
    b.awake = true
    if (b.tips) { const t = this.roll() * 2.4 + 0.35; b.tips = this.danger === 'wind' ? [...this.blow] : [Math.cos(t), 0, Math.sin(t)] }
    // Nothing is ever perfectly balanced.
    b.w = [(this.roll() - 0.5) * 0.3, (this.roll() - 0.5) * 0.3, (this.roll() - 0.5) * 0.3]
  }

  private flow(p: V3, t: number): V3 {
    // The current runs along the front of the house, and slackens off away from it so things stay in sight.
    const far = Math.max(0, Math.hypot(p[0] - 14, p[2] - 4) - 26) / 14
    return [(-0.85 + 0.35 * Math.sin(p[2] * 0.5 + t * 0.3)) * Math.max(0, 1 - far), 0, (0.42 + 0.35 * Math.sin(p[0] * 0.4 - t * 0.37)) * Math.max(0, 1 - far) - (p[2] > 11 ? 0.5 : 0)]
  }

  private sub(live: Body[], h: number) {
    const { danger, level, clock: t } = this, water = danger === 'flood' ? level / 12 : -1, was = live.map(b => ({ p: [...b.p] as V3, q: [...b.q] as Q }))
    for (const b of live) {
      const im = G / b.W, f: V3 = [0, -b.W, 0], tq: V3 = [0, 0, 0], e = b.half.map(v => v + b.rad)
      const push = (F: V3, r: V3) => { const c = cross(r, F); for (let i = 0; i < 3; i++) { f[i] += F[i]; tq[i] += c[i] } }
      let wet = 0
      if (water > 0) {
        // Split it into eight parts, and lift each one by the water it pushes aside.
        const vol = 62.4 * b.fill * (b.rad ? Math.PI * b.rad ** 2 * 2 * Math.hypot(...b.half) : 8 * e[0] * e[1] * e[2]) / 8
        for (let k = 0; k < 8; k++) {
          const r = turn(b.q, [(k & 1 ? 0.5 : -0.5) * e[0], (k & 2 ? 0.5 : -0.5) * e[1], (k & 4 ? 0.5 : -0.5) * e[2]]), y = b.p[1] + r[1], tall = Math.max(0.12, Math.min(e[0], e[1], e[2]) * 0.9), swell = 0.035 * Math.sin(1.7 * t + (b.p[0] + r[0]) * 0.8) + 0.02 * Math.sin(2.6 * t + (b.p[2] + r[2]) * 1.1)
          const under = Math.max(0, Math.min(1, (water + swell - y) / tall + 0.5))
          wet += under / 8; if (under) push([0, vol * under, 0], r)
        }
      }
      if (danger === 'wind') {
        const mph = level * this.gust, u = mph * 1.467, rel: V3 = [this.blow[0] * u - b.v[0], -b.v[1], this.blow[2] * u - b.v[2]], sp = Math.hypot(...rel)
        const n = back(b.q, rel).map(v => Math.abs(v) / (sp || 1)), area = 4 * (n[0] * e[1] * e[2] + n[1] * e[0] * e[2] + n[2] * e[0] * e[1]) * b.sail, k = PUSH * area * sp
        const high = b.top ? (b.top - b.half[1] * 2) * 0.45 : b.half[1] * 0.12
        push([rel[0] * k, rel[1] * k + 0.16 * k * sp * (0.6 + 0.4 * Math.sin(t * 7 + b.home[0])), rel[2] * k], turn(b.q, [0, high, 0]))
      }
      // Past the level where its own weight can't hold it, it rocks up onto one edge and goes over.
      if (b.tips) { const up = turn(b.q, [0, 1, 0]); if (up[1] > 0.6) { const c = cross(up, b.tips), k = b.W * Math.min(e[0], e[2]) * 1.5 * (danger === 'quake' ? 0.7 + 0.6 * Math.sin(t * 9) ** 2 : 1); for (let i = 0; i < 3; i++) tq[i] += c[i] * k } }
      if (danger === 'quake') for (let i = 0; i < 3; i++) f[i] -= this.pull[i] * b.W / G * 1.7
      for (let i = 0; i < 3; i++) b.v[i] += f[i] * im * h
      const local = back(b.q, tq), dw = turn(b.q, [local[0] * b.inv[0], local[1] * b.inv[1], local[2] * b.inv[2]])
      for (let i = 0; i < 3; i++) b.w[i] += dw[i] * h
      if (wet > 0) { const c = this.flow(b.p, t), k = Math.min(1, 2.2 * wet * h); b.v[0] += (c[0] - b.v[0]) * k; b.v[2] += (c[2] - b.v[2]) * k; b.v[1] *= 1 - Math.min(1, 5 * wet * h); for (let i = 0; i < 3; i++) b.w[i] *= 1 - Math.min(1, 2.4 * wet * h); b.w[1] += 0.12 * Math.sin(b.home[0] * 3 + t * 0.2) * h }
      const drag = 1 - 0.25 * h; for (let i = 0; i < 3; i++) { b.v[i] *= drag; b.w[i] *= 1 - 0.6 * h }
      const fast = Math.hypot(...b.w); if (fast > 14) for (let i = 0; i < 3; i++) b.w[i] *= 14 / fast
      for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * h
      spin(b.q, b.w, h)
    }
    for (let i = 0; i < live.length; i++) { this.edges(live[i], was[i]); const a = live[i], n = this.order.get(a)!; this.bodies.forEach((c, k) => { if (k === n || (c.awake && k < n)) return; const x = a.p[0] - c.p[0], y = a.p[1] - c.p[1], z = a.p[2] - c.p[2], far = a.reach + c.reach; if (x * x + y * y + z * z < far * far) this.touch(a, c, was[i]) }) }
    for (let i = 0; i < live.length; i++) {
      const b = live[i], { p, q } = was[i], d: Q = [b.q[3] * -q[0] + b.q[0] * q[3] + b.q[1] * -q[2] - b.q[2] * -q[1], b.q[3] * -q[1] + b.q[1] * q[3] + b.q[2] * -q[0] - b.q[0] * -q[2], b.q[3] * -q[2] + b.q[2] * q[3] + b.q[0] * -q[1] - b.q[1] * -q[0], b.q[3] * q[3] + b.q[0] * q[0] + b.q[1] * q[1] + b.q[2] * q[2]], s = d[3] < 0 ? -2 / h : 2 / h
      for (let k = 0; k < 3; k++) { b.v[k] = (b.p[k] - p[k]) / h; b.w[k] = d[k] * s }
      // Two things that overlap a little at the start should part gently.
      const sp = Math.hypot(...b.v), cap = danger === 'wind' ? 120 : 14; if (sp > cap) for (let k = 0; k < 3; k++) b.v[k] *= cap / sp
    }
  }

  /** Moves a body so that the point at `r` from its middle shifts by `n * depth`, turning it as a real push would. */
  private shift(b: Body, r: V3, n: V3, depth: number, share = 1) {
    const rn = back(b.q, cross(r, n)), ii: V3 = [rn[0] * b.inv[0], rn[1] * b.inv[1], rn[2] * b.inv[2]], w = G / b.W + dot(rn, ii), l = depth * share / w
    for (let i = 0; i < 3; i++) b.p[i] += n[i] * l * G / b.W
    spin(b.q, turn(b.q, ii), l)
  }
  private weight(b: Body, r: V3, n: V3) { const rn = back(b.q, cross(r, n)); return G / b.W + rn[0] * rn[0] * b.inv[0] + rn[1] * rn[1] * b.inv[1] + rn[2] * rn[2] * b.inv[2] }

  /** Rubs out sideways sliding at a contact, as far as friction can. */
  private grip(b: Body, l: V3, was: { p: V3; q: Q }, n: V3, depth: number, mu: number) {
    const r = turn(b.q, l), r0 = turn(was.q, l), d: V3 = [0, 1, 2].map(i => b.p[i] + r[i] - was.p[i] - r0[i]) as V3, k = dot(d, n), s: V3 = [d[0] - n[0] * k, d[1] - n[1] * k, d[2] - n[2] * k], len = Math.hypot(...s)
    if (len < 1e-7) return
    this.shift(b, r, [-s[0] / len, -s[1] / len, -s[2] / len], Math.min(len, mu * depth))
  }

  private edges(b: Body, was: { p: V3; q: Q }) {
    for (const l of b.pts) {
      let r = turn(b.q, l)
      const near = Math.hypot(b.p[0] - b.home[0], b.p[2] - b.home[2]) < 1.6, floor = near ? b.floor : Math.min(0, b.floor), down = floor - (b.p[1] + r[1] - b.rad)
      if (down > 0) { const foot: V3 = [r[0], r[1] - b.rad, r[2]]; this.shift(b, foot, [0, 1, 0], down); this.grip(b, l, was, [0, 1, 0], down, 0.55); r = turn(b.q, l) }
      const s = b.p[0] + r[0], y = b.p[1] + r[1], o = b.p[2] + r[2]
      if (y > 12) continue
      for (const [s0, s1, o0, o1] of this.blocks) {
        const face = Math.min(o1, b.back), front = face - (o - b.rad)
        if (front <= 0 || o < o0 || s < s0 - b.rad || s > s1 + b.rad) continue
        const left = s - (s0 - b.rad), right = s1 + b.rad - s
        // Push out through the nearest face.
        const n: V3 = front <= left && front <= right || Math.min(left, right) > 3 && front < 3 ? [0, 0, 1] : left < right ? [-1, 0, 0] : [1, 0, 0], d = n[2] ? front : Math.min(left, right)
        if (d > 6) continue
        this.shift(b, r, n, d); this.grip(b, l, was, n, d, 0.3); break
      }
    }
    // Bushes give a little, so things nudge past them.
    for (const [s, y, o, r] of this.bushes) { const d: V3 = [b.p[0] - s, 0, b.p[2] - o], l = Math.hypot(d[0], d[2]), gap = r + b.reach * 0.6 - l; if (gap > 0 && l > 0.01 && b.p[1] < y) for (const i of [0, 2]) b.p[i] += d[i] / l * Math.min(gap, 0.004) }
  }

  /** In a photo, a bin and the fence behind it can be measured as overlapping. Those two are left alone, or they would fling each other apart. */
  private readonly pairs = new Map<Body, Map<Body, boolean>>()
  private meshed(a: Body, b: Body) {
    let row = this.pairs.get(a); if (!row) this.pairs.set(a, row = new Map())
    let v = row.get(b)
    if (v === undefined) row.set(b, v = a.hazard !== b.hazard && [0, 1, 2].every(i => a.half[i] + b.half[i] + a.rad + b.rad - Math.abs(a.home[i] - b.home[i]) > 0.25))
    return v
  }

  /** Stops two things from passing through each other. */
  private touch(a: Body, b: Body, was: { p: V3; q: Q }) {
    if (this.meshed(a, b)) return
    for (const [x, y] of [[a, b], [b, a]]) for (const l of x.pts) {
      const r = turn(x.q, l), at: V3 = [x.p[0] + r[0], x.p[1] + r[1], x.p[2] + r[2]], dx = at[0] - y.p[0], dy = at[1] - y.p[1], dz = at[2] - y.p[2], far = y.reach + x.rad
      if (dx * dx + dy * dy + dz * dz > far * far) continue
      const c = back(y.q, [dx, dy, dz])
      let n: V3, depth: number
      if (y.rad) {
        // Nearest point along the middle of the log.
        const ax: V3 = y.pts[4], len = dot(ax, ax), k = Math.max(-1, Math.min(1, dot(c, ax) / len)), d: V3 = [c[0] - ax[0] * k, c[1] - ax[1] * k, c[2] - ax[2] * k], g = Math.hypot(...d)
        depth = (x.rad + y.rad) * 0.9 - g; if (depth <= 0 || g < 1e-5) continue
        n = [d[0] / g, d[1] / g, d[2] / g]
      } else {
        const over = [0, 1, 2].map(i => y.half[i] + x.rad - Math.abs(c[i])), i = over.indexOf(Math.min(...over)); depth = over[i]
        if (depth <= 0 || depth > 1.2) continue
        n = [0, 0, 0]; n[i] = Math.sign(c[i]) || 1
      }
      n = turn(y.q, n)
      // Ease apart things that began too close, but stop something flying as fast as it came in.
      depth = Math.min(depth, 0.05 + Math.max(0, -dot([x.v[0] - y.v[0], x.v[1] - y.v[1], x.v[2] - y.v[2]], n)) * DT / SUB * 1.1)
      const ry: V3 = [at[0] - y.p[0], at[1] - y.p[1], at[2] - y.p[2]], wx = x.awake ? this.weight(x, r, n) : 0, wy = y.awake ? this.weight(y, ry, n) : 0, all = wx + wy
      if (!all) continue
      if (wx) this.shift(x, r, n, depth, wx / all)
      if (wy) this.shift(y, ry, [-n[0], -n[1], -n[2]], depth, wy / all)
      if (x === a && wx) this.grip(a, l, was, n, depth * wx / all, 0.45)
      // A hard knock sends the other one off as well.
      const still = x.awake ? y : x, mover = still === y ? x : y
      if (!still.awake && Math.hypot(...mover.v) > 5 && mover.W > still.W * 0.3 && !/fence|deck/.test(this.kinds[still.hazard])) { this.rouse(still); this.wake(still.hazard) }
    }
  }
}

/** Where a body has got to, as a matrix that moves points of the photo's world. Columns first, as WebGL wants. */
export function matrixOf(b: Body, f: Footing, out = new Float32Array(16)): Float32Array {
  const X: V3 = [f.along[0], 0, f.along[1]], Y: V3 = [0, 1, 0], O: V3 = [f.out[0], 0, f.out[1]], to = (v: V3): V3 => [X[0] * v[0] + O[0] * v[2], v[1], X[2] * v[0] + O[2] * v[2]]
  for (let c = 0; c < 3; c++) {
    const e: V3 = [X[c], Y[c], O[c]], m = to(turn(b.q, e))
    out[c * 4] = m[0]; out[c * 4 + 1] = m[1]; out[c * 4 + 2] = m[2]; out[c * 4 + 3] = 0
  }
  const h: V3 = [f.a[0] + X[0] * b.home[0] + O[0] * b.home[2], b.home[1], f.a[1] + X[2] * b.home[0] + O[2] * b.home[2]], p = to(b.p)
  const x = f.a[0] + p[0], y = p[1], z = f.a[1] + p[2]
  out[12] = x - (out[0] * h[0] + out[4] * h[1] + out[8] * h[2]); out[13] = y - (out[1] * h[0] + out[5] * h[1] + out[9] * h[2]); out[14] = z - (out[2] * h[0] + out[6] * h[1] + out[10] * h[2]); out[15] = 1
  return out
}
