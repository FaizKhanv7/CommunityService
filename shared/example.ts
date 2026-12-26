/** The bundled example house. It is a 3D model made by blender/house.py, and the flags were placed by hand. */
import type { Wall } from './geometry.ts'
import type { Hazard } from './hazards.ts'
import type { DepthMap, Mask } from './scene.ts'

export const EXAMPLE_WALL: Wall = {
  topLeft: [230 / 1440, 325 / 960], topRight: [1140 / 1440, 283 / 960], bottomRight: [1140 / 1440, 608 / 960], bottomLeft: [230 / 1440, 540 / 960],
  cornerLeft: false, cornerRight: true,
}

const b = (x0: number, y0: number, x1: number, y1: number): Hazard['box'] => [x0 / 1440, y0 / 960, x1 / 1440, y1 / 960]
const pin = (x: number, y: number): Hazard['pin'] => [x / 1440, y / 960]

export const EXAMPLE_HAZARDS: Hazard[] = [
  { id: 'mulch', kind: 'mulch', box: b(115, 535, 1177, 661), pin: pin(470, 584), from: 'example', check: 'agrees' },
  { id: 'needles', kind: 'needles', box: b(1, 207, 1217, 331), pin: pin(860, 274), from: 'example', check: 'agrees' },
  { id: 'firewood', kind: 'firewood', box: b(1147, 497, 1275, 617), pin: pin(1190, 506), from: 'example', check: 'agrees' },
  { id: 'shrub', kind: 'shrub', box: b(1, 423, 1045, 571), pin: pin(640, 458), from: 'example', check: 'agrees' },
  { id: 'fence', kind: 'fence', box: b(1147, 345, 1440, 617), pin: pin(1330, 352), from: 'example', check: 'agrees' },
]

export function unpackDepth(buf: ArrayBuffer): DepthMap {
  const u = new Uint16Array(buf)
  return { w: u[0], h: u[1], d: u.subarray(4) }
}

export function unpackMasks(j: Record<string, number | number[]>): Record<string, Mask> {
  const w = j.w as number, h = j.h as number
  return Object.fromEntries(Object.entries(j).filter((e): e is [string, number[]] => Array.isArray(e[1])).map(([k, runs]) => {
    const m = new Uint8Array(w * h)
    let i = 0, on = 0
    for (const n of runs) { if (on) m.fill(1, i, i + n); i += n; on ^= 1 }
    return [k, { w, h, m }]
  }))
}
