/**
 * What the shrubs, logs and roof edge are hiding. One photo can't show it, so this carries the wall, ground
 * and sky around each thing in behind it. It is only seen through the gaps that open when the camera moves.
 */
import { fromHouse, onGround } from '../shared/geometry.ts'
import type { Scene } from '../shared/scene.ts'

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

export function behindOf(scene: Scene, img: CanvasImageSource): { Z: Float32Array<ArrayBuffer>; color: Uint8Array<ArrayBuffer> } {
  const { w, h, Z } = scene, n = w * h
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, w, h)
  const rgb = g.getImageData(0, 0, w, h).data

  // Find the near side of every jump in distance, then grow it over the thing that is in front.
  let front = new Uint8Array(n)
  const ground = 1.2 * scene.cam.aspect / (h * scene.cam.f * scene.cam.eye)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const z = Z[j * w + i]
    for (const [a, b] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < w && y < h && 1 / z - 1 / Z[y * w + x] > STEP / z + Math.abs(b) * ground) front[j * w + i] = 1 }
  }
  for (let r = 0; r < 34; r++) {
    const grown = front.slice()
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const at = j * w + i
      if (front[at]) continue
      // Grow only across the same surface, so the wall behind a shrub is never eaten.
      for (const o of [1, -1, w, -w]) if (front[at + o] && Math.abs(Z[at + o] - Z[at]) < Z[at] * 0.02) { grown[at] = 1; break }
    }
    front = grown
  }

  // Fill from coarse to fine. Farther surfaces count for more, because they are what carries on behind.
  interface Level { w: number; h: number; v: Float32Array; a: Float32Array }
  const base: Level = { w, h, v: new Float32Array(n * 4), a: new Float32Array(n) }
  for (let k = 0; k < n; k++) if (!front[k]) base.v.set([rgb[k * 4], rgb[k * 4 + 1], rgb[k * 4 + 2], 1 / Z[k]], k * 4), base.a[k] = Math.min(400, (Z[k] / 25) ** 5)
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

  const color = new Uint8Array(n * 4), far = new Float32Array(n)
  for (let k = 0; k < n; k++) {
    // A little grain, so a filled patch doesn't look airbrushed next to a real wall.
    const grain = front[k] ? ((Math.imul(k + 1, 2654435761) >>> 24) - 128) * 0.07 : 0
    for (let q = 0; q < 3; q++) color[k * 4 + q] = Math.max(0, Math.min(255, base.v[k * 4 + q] + grain))
    color[k * 4 + 3] = 255
    far[k] = front[k] ? Math.max(Z[k] * 1.01, known(scene, (k % w + 0.5) / w, (Math.floor(k / w) + 0.5) / h) ?? 1 / Math.max(1e-4, base.v[k * 4 + 3])) : Z[k]
  }
  return { Z: far, color }
}
