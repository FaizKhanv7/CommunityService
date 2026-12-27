/** What happens after an ember lights something: it grows, and it spreads to whatever touches it. */
import type { Kind } from './hazards.ts'
import { dice, type Scene } from './scene.ts'

/** How fast it creeps, in cells per second, and how tall the flames get, in feet. Our estimates. */
const BURN: Record<Kind, { creep: number; flame: number }> = {
  mulch: { creep: 5.4, flame: 0.9 }, needles: { creep: 9, flame: 1.3 }, firewood: { creep: 3.6, flame: 2.6 }, shrub: { creep: 6.3, flame: 3.6 }, fence: { creep: 4.5, flame: 3 },
  leaves: { creep: 10.8, flame: 1.2 }, deck: { creep: 3.6, flame: 2 }, furniture: { creep: 5.4, flame: 2.6 }, bins: { creep: 4.5, flame: 3 }, tree: { creep: 5.4, flame: 3.6 }, vent: { creep: 3.6, flame: 0.8 }, pots: { creep: 5.4, flame: 1.4 },
}
/** This many separate starts counts as "caught". One stray spark often dies out. */
const CAUGHT = 3

const AROUND = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

export interface Light { /** Which eighth of the photo it stands for. */ slot: number; x: number; y: number; z: number; power: number }

export class Fire {
  readonly w = 240
  readonly h: number
  /** How much each cell is burning, 0 to 1. */
  readonly heat: Float32Array
  readonly id: Uint8Array
  /** Heat and flame height, ready to hand to the renderer. */
  readonly pixels: Uint8Array
  /** Hazards that have caught, in order. */
  readonly caught: number[] = []
  private starts: number[]
  private live: number[] = []
  private roll = dice(77)
  /** Some spots take fire faster than others, which keeps the edge of a fire ragged. */
  private readonly dry: Float32Array

  constructor(readonly scene: Scene, readonly kinds: Kind[], readonly fixed: Set<number>) {
    this.h = Math.round(this.w * scene.cam.aspect)
    this.heat = new Float32Array(this.w * this.h)
    this.id = new Uint8Array(this.w * this.h)
    this.pixels = new Uint8Array(this.w * this.h * 2)
    this.starts = kinds.map(() => 0)
    const r = dice(41)
    this.dry = new Float32Array(this.w * this.h).map(() => 0.15 + 1.7 * r() ** 2)
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) this.id[j * this.w + i] = scene.what[this.sceneCell(i, j)]
  }

  private sceneCell(i: number, j: number) {
    const { w, h } = this.scene
    return Math.min(h - 1, Math.floor((j + 0.5) / this.h * h)) * w + Math.min(w - 1, Math.floor((i + 0.5) / this.w * w))
  }

  private start(c: number) { if (this.heat[c] === 0) { this.heat[c] = 0.08; this.live.push(c) } }

  /** Takes a cell in scene coordinates, which is what the embers report. */
  ignite(hazard: number, i: number, j: number) {
    const c = Math.min(this.h - 1, Math.floor(j / this.scene.h * this.h)) * this.w + Math.min(this.w - 1, Math.floor(i / this.scene.w * this.w))
    if (this.id[c] !== hazard + 1 || this.fixed.has(hazard)) return
    this.start(c)
    if (++this.starts[hazard] === CAUGHT && !this.caught.includes(hazard)) this.caught.push(hazard)
  }

  step(dt: number) {
    const { w, h, heat, id, scene } = this
    for (const c of [...this.live]) {
      heat[c] = Math.min(1, heat[c] + dt * 1.1 * heat[c] * (1.15 - heat[c]))
      if (heat[c] < 0.3 || heat[c] > 0.995) continue
      const i = c % w, j = (c - i) / w
      for (const [di, dj] of AROUND) {
        const x = i + di, y = j + dj, n = y * w + x
        if (x < 0 || y < 0 || x >= w || y >= h || heat[n] > 0) continue
        const what = id[n] - 1
        if (what < 0 || this.fixed.has(what)) continue
        const same = id[n] === id[c]
        if (!same && Math.abs(scene.Z[this.sceneCell(x, y)] - scene.Z[this.sceneCell(i, j)]) > 3) continue
        if (this.roll() < BURN[this.kinds[what]].creep * this.dry[n] * (di && dj ? 0.5 : 0.7) * (same ? 1 : 0.12) * dt) {
          this.start(n)
          if (!same && !this.caught.includes(what)) this.caught.push(what)
        }
      }
    }
    for (const c of this.live) {
      this.pixels[c * 2] = heat[c] * 255
      this.pixels[c * 2 + 1] = BURN[this.kinds[id[c] - 1]].flame / 4 * 255
    }
  }

  /** Up to eight lights that stand in for the whole fire, so it can light the wall. */
  lights(): Light[] {
    const cols = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0, power: 0 }))
    const { cam } = this.scene
    for (const c of this.live) {
      const i = c % this.w, j = (c - i) / this.w, u = (i + 0.5) / this.w, v = (j + 0.5) / this.h, z = this.scene.Z[this.sceneCell(i, j)] - 0.6
      const p = this.heat[c] * BURN[this.kinds[this.id[c] - 1]].flame * (z * z) / 900, l = cols[Math.min(7, Math.floor(u * 8))]
      l.x += p * (u - 0.5) * z / cam.f; l.y += p * (cam.eye - (v * cam.aspect - cam.horizon) * z / cam.f + 0.5); l.z += p * z; l.power += p
    }
    return cols.map((l, slot) => ({ ...l, slot })).filter(l => l.power > 0).map(l => ({ slot: l.slot, x: l.x / l.power, y: l.y / l.power, z: l.z / l.power, power: l.power }))
  }

  get burning() { return this.live.length }
}
