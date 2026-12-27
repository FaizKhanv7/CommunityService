/**
 * What the shrubs, logs and roof edge are hiding. One photo can't show it, so this carries the wall, ground
 * and sky around each thing in behind it. It is only seen through the gaps that open when the camera moves.
 */
import { fromHouse, onGround, toPhoto } from '../shared/geometry.ts'
import type { Kind } from '../shared/hazards.ts'
import { dice, type Scene } from '../shared/scene.ts'
import { LOOSE } from '../shared/storm.ts'

/** A change in distance bigger than this share, across a few cells, counts as one thing in front of another. */
const STEP = 0.035

/** The wall and the ground in front of it are flat, so behind a shrub their distance can be worked out exactly. */
function known({ cam, footing: f }: Scene, x: number, y: number): number | null {
  const g = onGround(cam, [x, y])
  if (g && fromHouse(f, g[0], g[1]) >= 0 && g[1] < 60) return g[1]
  const rx = (x - 0.5) / cam.f, ry = (cam.horizon - y * cam.aspect) / cam.f, z = (f.out[0] * f.a[0] + f.out[1] * f.a[1]) / (f.out[0] * rx + f.out[1])
  const s = (rx * z - f.a[0]) * f.along[0] + (z - f.a[1]) * f.along[1], up = cam.eye + ry * z
  return z > 0 && s > 0 && s < f.length && up < 8 ? z : null
}

/** The cells that come away with one loose thing, a cell wider than traced so no outline of it is left behind. */
export function liftOf({ w, h, what }: Scene, kinds: Kind[], index: number): Uint8Array {
  const on = new Uint8Array(w * h), free = (c: number) => what[c] === 0 || what[c] === index + 1 || !LOOSE.has(kinds[what[c] - 1]) || kinds[what[c] - 1] === 'fence'
  for (let c = 0; c < w * h; c++) if (what[c] === index + 1) on[c] = 1
  // Outlines often miss a label or a shadow, and nobody wants to see half a bin blow away. Fill in between the edges, down and then across.
  if (kinds[index] !== 'fence' && kinds[index] !== 'deck') for (const [n, m, step, line] of [[w, h, w, 1], [h, w, 1, w]]) for (let i = 0; i < n; i++) {
    let a = -1, b = -1
    for (let j = 0; j < m; j++) if (on[i * line + j * step]) { if (a < 0) a = j; b = j }
    for (let j = a; a >= 0 && j <= b; j++) if (free(i * line + j * step)) on[i * line + j * step] = 1
  }
  const out = new Uint8Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (on[j * w + i]) for (let y = Math.max(0, j - 1); y <= Math.min(h - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(w - 1, i + 1); x++) out[y * w + x] = 255
  return out
}

export function behindOf(scene: Scene, img: CanvasImageSource, kinds: Kind[] = [], fenceGone = false): { Z: Float32Array<ArrayBuffer>; color: Uint8Array<ArrayBuffer> } {
  const { w, h, Z } = scene, n = w * h
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, w, h)
  const rgb = g.getImageData(0, 0, w, h).data

  // The wall and the ground themselves hide nothing, except where the house ends and there is something well beyond it.
  const WALL = 1, GROUND = 2, kind = new Uint8Array(n), flat = new Float32Array(n), plain = new Uint8Array(n)
  for (let k = 0; k < n; k++) {
    const p: [number, number] = [(k % w + 0.5) / w, (Math.floor(k / w) + 0.5) / h], z = known(scene, p[0], p[1]), g = onGround(scene.cam, p)
    if (z === null) continue
    flat[k] = z; kind[k] = g && Math.abs(g[1] - z) < 0.01 ? GROUND : WALL
    plain[k] = Number(Math.abs(Z[k] / z - 1) < (kind[k] === WALL ? 0.045 : 0.06))
  }

  // Find the near side of every jump in distance, then grow it over the thing that is in front.
  let front = new Uint8Array(n)
  const ground = 1.2 * scene.cam.aspect / (h * scene.cam.f * scene.cam.eye)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const z = Z[j * w + i]
    for (const [a, b] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < w && y < h && 1 / z - 1 / Z[y * w + x] > (plain[j * w + i] ? 0.1 : STEP) / z + Math.abs(b) * ground) front[j * w + i] = 1 }
  }
  for (let r = 0; r < 34; r++) {
    const grown = front.slice()
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const at = j * w + i
      if (front[at]) continue
      // Grow only across the same surface, so the wall behind a shrub is never eaten.
      for (const o of [1, -1, w, -w]) if (front[at + o] && plain[at] <= plain[at + o] && Math.abs(Z[at + o] - Z[at]) < Z[at] * 0.02) { grown[at] = 1; break }
    }
    front = grown
  }

  // Things that can be picked up, and shrubs that bend, need all of what is behind them.
  const lifts = new Uint8Array(n), stays = (k: Kind) => !fenceGone && (k === 'fence' || k === 'deck')
  kinds.forEach((k, i) => { if ((LOOSE.has(k) && !stays(k)) || k === 'shrub') { const m = k === 'shrub' ? null : liftOf(scene, kinds, i); for (let c = 0; c < n; c++) if (m ? m[c] : scene.what[c] === i + 1) lifts[c] = 1 } })
  for (let j = 3; j < h - 3; j++) for (let i = 3; i < w - 3; i++) if (lifts[j * w + i]) for (let y = -3; y <= 3; y++) front.fill(1, (j + y) * w + i - 3, (j + y) * w + i + 4)

  // What a gap shows has to be the wall or the ground that is really there, not a thing standing in front of it.
  for (let k = 0; k < n; k++) if (!front[k] && !plain[k]) kind[k] = 0

  // Fill from coarse to fine, wall from wall and ground from ground. Farther surfaces count for more otherwise,
  // because they are what carries on behind.
  interface Level { w: number; h: number; v: Float32Array; a: Float32Array }
  const fill = (only: number) => {
    const base: Level = { w, h, v: new Float32Array(n * 4), a: new Float32Array(n) }
    for (let k = 0; k < n; k++) if (!front[k] && (!only || kind[k] === only)) base.v.set([rgb[k * 4], rgb[k * 4 + 1], rgb[k * 4 + 2], 1 / Z[k]], k * 4), base.a[k] = only ? 1 : Math.min(400, (Z[k] / 25) ** 5)
    const levels = [base]
    while (levels[levels.length - 1].w > 2) {
      const f = levels[levels.length - 1], W = Math.ceil(f.w / 2), H = Math.ceil(f.h / 2), l: Level = { w: W, h: H, v: new Float32Array(W * H * 4), a: new Float32Array(W * H) }
      for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) { const s = j * f.w + i, t = (j >> 1) * W + (i >> 1), a = f.a[s]; l.a[t] += a; for (let q = 0; q < 4; q++) l.v[t * 4 + q] += f.v[s * 4 + q] * a }
      for (let t = 0; t < W * H; t++) if (l.a[t] > 0) { for (let q = 0; q < 4; q++) l.v[t * 4 + q] /= l.a[t]; l.a[t] /= 4 }
      levels.push(l)
    }
    for (let d = levels.length - 2; d >= 0; d--) {
      const f = levels[d], l = levels[d + 1]
      for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
        const s = j * f.w + i
        if (f.a[s] > 0) continue
        const x = Math.max(0, Math.min(l.w - 1.001, i / 2 - 0.25)), y = Math.max(0, Math.min(l.h - 1.001, j / 2 - 0.25)), a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, r = Math.min(l.w - 1, a + 1), t = Math.min(l.h - 1, b + 1)
        for (let q = 0; q < 4; q++) f.v[s * 4 + q] = (l.v[(b * l.w + a) * 4 + q] * (1 - u) + l.v[(b * l.w + r) * 4 + q] * u) * (1 - v) + (l.v[(t * l.w + a) * 4 + q] * (1 - u) + l.v[(t * l.w + r) * 4 + q] * u) * v
      }
    }
    return base
  }
  const base = fill(0)
  for (const only of [WALL, GROUND]) {
    let some = 0, need = false
    for (let k = 0; k < n; k++) if (kind[k] === only) { if (front[k]) need = true; else some++ }
    if (!need || some < 200) continue
    const b = fill(only)
    for (let k = 0; k < n; k++) if (front[k] && kind[k] === only) for (let q = 0; q < 4; q++) base.v[k * 4 + q] = b.v[k * 4 + q]
  }

  // Behind a bin or a shrub there is usually more of whatever is to its left and right, so carry on that texture
  // from each side, mirrored, and let the two meet in the middle.
  const { footing: f, cam } = scene, [bl, br] = [f.a, f.b].map(p => toPhoto(cam, [p[0], 0, p[1]])[0] * w)
  const side = (i: number) => f.cornerRight && i > br ? 1 : f.cornerLeft && i < bl ? -1 : 0
  const copied = new Uint8Array(n)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!front[j * w + i]) continue
    let e = i, any = false
    while (e < w && front[j * w + e]) any = lifts[j * w + e++] === 1 || any
    if (any && e - i < w * 0.4) {
      const reach = (from: number, step: number) => { const got: number[] = []; for (let x = from; x >= 0 && x < w && got.length < e - i; x += step) { const c = j * w + x; if (front[c]) break; if (got.length && Math.abs(Z[c] / Z[j * w + from] - 1) > 0.2) break; got.push(c) } return got.length > 2 ? got : null }
      const L = reach(i - 1, -1), R = reach(e, 1), pick = (s: number[], k: number) => { const p = s.length * 2 - 2, q = k % p; return s[q < s.length ? q : p - q] }
      for (let x = i; x < e; x++) {
        // Only wall carries on as wall, and ground as ground.
        const like = kind[j * w + x], from = (s: number[] | null, edge: number, k: number) => { if (!s || side(edge) !== side(x)) return null; const c = pick(s, k); return like && kind[c] !== like ? null : c }
        const a = from(L, i - 1, x - i), b = from(R, e, e - 1 - x)
        if (a === null && b === null) continue
        const t = a !== null && b !== null ? Math.min(1, Math.max(0, ((x - i) / (e - i) - 0.4) / 0.2)) : a !== null ? 0 : 1
        for (let q = 0; q < 4; q++) base.v[(j * w + x) * 4 + q] = (a === null ? 0 : q < 3 ? rgb[a * 4 + q] : 1 / Z[a]) * (1 - t) + (b === null ? 0 : q < 3 ? rgb[b * 4 + q] : 1 / Z[b]) * t
        copied[j * w + x] = 1
      }
    }
    i = e
  }

  // A fence behind a bin runs straight down, so its boards carry on from above the bin to the ground.
  const deep = new Float32Array(n), near = (c: number) => { for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (lifts[c + y * w + x]) return true; return false }
  if (!fenceGone) for (let i = 3; i < w - 3; i++) for (let j = 3; j < h - 3; j++) {
    if (!near(j * w + i)) continue
    const top = j; while (j < h - 3 && near(j * w + i)) j++
    let up = 0; while (up < 40 && top - 1 - up >= 0 && kinds[scene.what[(top - 1 - up) * w + i] - 1] === 'fence') up++
    if (up < 4) continue
    const zs = Array.from({ length: Math.min(up, 6) }, (_, q) => Z[(top - 1 - q) * w + i]).sort((a, b) => a - b), z = zs[zs.length >> 1]
    for (let y = top; y < j; y++) {
      const g = onGround(cam, [(i + 0.5) / w, (y + 0.5) / h]), c = y * w + i
      if (g && g[1] < z) break
      const q = (y - top) % (up * 2), from = (top - 1 - (q < up ? q : up * 2 - 1 - q)) * w + i
      for (let k = 0; k < 3; k++) base.v[c * 4 + k] = rgb[from * 4 + k]
      copied[c] = 1; deep[c] = z; front[c] = 1
    }
  }

  const roll = dice(11), color = new Uint8Array(n * 4), far = new Float32Array(n)
  for (let k = 0; k < n; k++) {
    // A little grain, so a filled patch doesn't look airbrushed next to a real wall.
    const grain = front[k] && !copied[k] ? (roll() - 0.5) * 14 : 0
    for (let q = 0; q < 3; q++) color[k * 4 + q] = Math.max(0, Math.min(255, base.v[k * 4 + q] + grain))
    color[k * 4 + 3] = 255
    far[k] = deep[k] ? Math.max(Z[k] * 1.01, deep[k]) : front[k] ? Math.max(Z[k] * 1.01, flat[k] || 1 / Math.max(1e-4, base.v[k * 4 + 3])) : Z[k]
  }
  return { Z: far, color }
}
