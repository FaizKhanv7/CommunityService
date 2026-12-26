/**
 * The ember simulation. Embers ride a gusty wind, fall, and hit whatever the photo shows at that spot.
 * An ember either bounces on or stays put, and one that stays put may start a fire.
 * It is a simplified model for ranking what to fix first. It does not predict a real fire.
 */
import { HAZARDS, type Kind } from './hazards.ts'
import { toPhoto } from './geometry.ts'
import { dice, type Scene } from './scene.ts'

export interface Wind {
  mph: number
  /** Degrees the wind comes from, measured from straight at the wall. Minus 90 is from the right of the photo. */
  from: number
}

export type Hit = { hazard: number; lit: boolean; i: number; j: number }

const DT = 1 / 30

export class Embers {
  /** x, y, z, vx, vy, vz, age, size for each ember. */
  readonly p: Float32Array
  private readonly roll: () => number
  private readonly gust = [0, 0]
  private w: [number, number] = [0, 0]
  private speed = 0

  constructor(readonly scene: Scene, readonly kinds: Kind[], readonly fixed: Set<number>, wind: Wind, readonly n: number, seed = 1) {
    this.p = new Float32Array(n * 8)
    this.roll = dice(seed)
    this.setWind(wind)
    for (let k = 0; k < n; k++) this.spawn(k, this.roll() * 2)
  }

  setWind({ mph, from }: Wind) {
    const { along, out } = this.scene.footing, t = from * Math.PI / 180
    this.speed = mph * 1.467
    this.w = [0, 1].map(i => -(out[i] * Math.cos(t) - along[i] * Math.sin(t)) * this.speed) as [number, number]
  }

  /** Embers start evenly spread through the air around the wall, already moving with the wind. */
  spawn(k: number, age = 0) {
    const { footing: f, cam } = this.scene, r = this.roll, p = this.p, o = k * 8
    for (let tries = 0; tries < 12; tries++) {
      const s = -20 + r() * (f.length + 40), off = -12 + r() * 34, y = off < 0 ? 9 + r() * 12 : 0.3 + r() * 20
      const X = f.a[0] + f.along[0] * s + f.out[0] * off, Z = f.a[1] + f.along[1] * s + f.out[1] * off
      if (Z < 4) continue
      const [u, v] = toPhoto(cam, [X, y, Z])
      if (u >= 0 && u < 1 && v >= 0 && v < 1 && this.scene.Z[Math.floor(v * this.scene.h) * this.scene.w + Math.floor(u * this.scene.w)] < Z) continue
      p[o] = X; p[o + 1] = y; p[o + 2] = Z
      break
    }
    p[o + 3] = this.w[0] * (0.6 + r() * 0.6); p[o + 4] = -2 - r() * 4; p[o + 5] = this.w[1] * (0.6 + r() * 0.6)
    p[o + 6] = age; p[o + 7] = 0.4 + r() * r()
  }

  /** Moves every ember on by a thirtieth of a second. Calls `onHit` for each one that stays put on a hazard. */
  step(onHit: (h: Hit, k: number) => void, respawn = true) {
    const { scene: s, p, roll: r } = this, gx = this.gust
    gx[0] = gx[0] * 0.97 + (r() - 0.5) * this.speed * 0.12; gx[1] = gx[1] * 0.97 + (r() - 0.5) * this.speed * 0.12
    for (let k = 0; k < this.n; k++) {
      const o = k * 8
      if (p[o + 6] < 0) continue
      const heavy = 1 - p[o + 7] * 0.35, swirl = this.speed * 0.9 + 6
      p[o + 3] += ((this.w[0] + gx[0] - p[o + 3]) * 3.2 * heavy + (r() - 0.5) * swirl * 5) * DT
      p[o + 5] += ((this.w[1] + gx[1] - p[o + 5]) * 3.2 * heavy + (r() - 0.5) * swirl * 5) * DT
      p[o + 4] += ((-3 - p[o + 7] * 4 - p[o + 4]) * 3 + (r() - 0.5) * swirl * 4) * DT
      p[o] += p[o + 3] * DT; p[o + 1] += p[o + 4] * DT; p[o + 2] += p[o + 5] * DT; p[o + 6] += DT
      let gone = p[o + 6] > 5 || p[o + 2] < 3 || p[o + 1] > 30
      const [u, v] = toPhoto(s.cam, [p[o], p[o + 1], p[o + 2]])
      const inside = u >= 0 && u < 1 && v >= 0 && v < 1
      if (!gone && inside) {
        const i = Math.floor(u * s.w), j = Math.floor(v * s.h), c = j * s.w + i, behind = p[o + 2] - s.Z[c]
        if (behind > 0 && behind < 4 + this.speed * DT) {
          const what = s.what[c] - 1
          if (what >= 0 && !this.fixed.has(what) && r() < HAZARDS[this.kinds[what]].holds) {
            onHit({ hazard: what, lit: r() < HAZARDS[this.kinds[what]].lights, i, j }, k)
            gone = true
          } else {
            // Bounce: lose most of the speed into the surface, keep most of the speed along it.
            const nx = s.N[c * 3], ny = s.N[c * 3 + 1], nz = s.N[c * 3 + 2], into = p[o + 3] * nx + p[o + 4] * ny + p[o + 5] * nz
            p[o + 2] = s.Z[c] - 0.05
            if (into < 0) for (const [q, m] of [[3, nx], [4, ny], [5, nz]]) p[o + q] = (p[o + q] - 1.3 * into * m) * 0.7
            if (r() < 0.12) gone = true
          }
        } else if (behind >= 4 && p[o + 6] > 3) gone = true
      }
      if (!gone && p[o + 1] < 0) { p[o + 1] = 0.05; p[o + 4] = Math.abs(p[o + 4]) * 0.3; if (r() < 0.15) gone = true }
      if (gone) { if (respawn) this.spawn(k); else p[o + 6] = -1 }
    }
  }
}

export interface Tally { caught: number; lit: number }

/** Every direction that can reach this wall, so the ranking doesn't hang on one guess about the wind. */
export const DIRECTIONS = [-60, -30, 0, 30, 60]

export function tally(scene: Scene, kinds: Kind[], fixed: Set<number> = new Set(), perDirection = 4000, mph = 40): Tally[] {
  const out = kinds.map(() => ({ caught: 0, lit: 0 }))
  DIRECTIONS.forEach((from, d) => {
    const e = new Embers(scene, kinds, fixed, { mph, from }, perDirection, 100 + d)
    for (let t = 0; t < 110; t++) e.step(h => { out[h.hazard].caught++; if (h.lit) out[h.hazard].lit++ }, false)
  })
  return out
}
