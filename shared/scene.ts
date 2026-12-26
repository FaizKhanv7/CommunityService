/** Everything the ember simulation needs to know about one photo, worked out once. */
import { footingOf, fromHouse, onGround, toWorld, ZONE_FT, type Camera, type Footing, type Wall, cameraFrom } from './geometry.ts'

export interface DepthMap { w: number; h: number; /** Bigger is nearer. Any scale. */ d: ArrayLike<number> }
/** One byte per cell, 1 where the thing is. */
export interface Mask { w: number; h: number; m: Uint8Array }

export interface Scene {
  w: number; h: number
  cam: Camera
  footing: Footing
  /** Distance to the visible surface, in feet, and which way that surface faces. */
  Z: Float32Array
  N: Float32Array
  /** 0 for nothing, otherwise 1 + the hazard's index. */
  what: Uint8Array
}

const FAR = 250

/** Depth at a point in the photo, blended between the four nearest samples so slopes don't turn into stairs. */
function depthAt(map: DepthMap, x: number, y: number) {
  const u = Math.min(map.w - 1, Math.max(0, x * map.w - 0.5)), v = Math.min(map.h - 1, Math.max(0, y * map.h - 0.5))
  const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, r = Math.min(map.w - 1, i + 1), b = Math.min(map.h - 1, j + 1), { w, d } = map
  return (d[j * w + i] * (1 - s) + d[j * w + r] * s) * (1 - t) + (d[b * w + i] * (1 - s) + d[b * w + r] * s) * t
}

/** Small repeatable random number generator, so the same photo always gives the same ranking. */
export function dice(seed: number) {
  let s = seed >>> 0
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/**
 * The depth model gives relative depth with no units. On flat ground, relative depth rises in a straight
 * line down the photo, so the ground itself is the ruler: fit that line, then read any other pixel off it.
 */
export function rulerFrom(map: DepthMap, cam: Camera, wall: Wall): { a: number; b: number; fit: number } | null {
  const roll = dice(5), pts: [number, number][] = []
  for (let i = 0; i < 1500; i++) {
    const x = roll(), base = wall.bottomLeft[1] + (wall.bottomRight[1] - wall.bottomLeft[1]) * Math.min(1, Math.max(0, (x - wall.bottomLeft[0]) / (wall.bottomRight[0] - wall.bottomLeft[0])))
    const y = base + 0.02 + roll() * (0.98 - base)
    if (y < 1 && y > base) pts.push([y * cam.aspect, depthAt(map, x, y)])
  }
  if (pts.length < 100) return null
  let lo = Infinity, hi = -Infinity
  for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]) }
  const tol = (hi - lo) * 0.03
  let best = { a: 0, b: 0, n: 0 }
  for (let i = 0; i < 250; i++) {
    const p = pts[Math.floor(roll() * pts.length)], q = pts[Math.floor(roll() * pts.length)]
    if (Math.abs(p[0] - q[0]) < 0.03) continue
    const a = (q[1] - p[1]) / (q[0] - p[0]), b = p[1] - a * p[0]
    if (a <= 0) continue
    let n = 0
    for (const r of pts) if (Math.abs(r[1] - a * r[0] - b) < tol) n++
    if (n > best.n) best = { a, b, n }
  }
  const fit = best.n / pts.length
  return fit > 0.4 ? { a: best.a, b: best.b, fit } : null
}

/** Which way the surface faces at every cell, from how distance changes around it. */
export function facingOf(cam: Camera, Z: Float32Array, w: number, h: number) {
  const N = new Float32Array(w * h * 3), R = 3
  const at = (i: number, j: number) => { i = Math.min(w - 1, Math.max(0, i)); j = Math.min(h - 1, Math.max(0, j)); return toWorld(cam, [(i + 0.5) / w, (j + 0.5) / h], Z[j * w + i]) }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = at(i, j), l = at(i - R, j), r = at(i + R, j), u = at(i, j - R), d = at(i, j + R)
    const ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], bx = u[0] - d[0], by = u[1] - d[1], bz = u[2] - d[2]
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
    const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len
    // Every surface in a photo faces the camera. Testing nz alone flips flat ground at random, where nz is only rounding noise.
    if (nx * c[0] + ny * (c[1] - cam.eye) + nz * c[2] > 0) { nx = -nx; ny = -ny; nz = -nz }
    N.set([nx, ny, nz], (j * w + i) * 3)
  }
  return N
}

export function buildScene(map: DepthMap | null, wall: Wall, aspect: number, masks: (Mask | null)[], w = 480): Scene | null {
  const cam = cameraFrom(wall, aspect), footing = footingOf(cam, wall)
  if (!footing) return null
  const h = Math.round(w * aspect), Z = new Float32Array(w * h), what = new Uint8Array(w * h)
  const ruler = map && rulerFrom(map, cam, wall)
  // Nudge the ruler so the foot of the wall comes out at the distance the wall corners say it is.
  let shift = 0
  if (map && ruler) {
    const near: number[] = []
    for (let i = 1; i < 20; i++) {
      const t = i / 20, x = wall.bottomLeft[0] + (wall.bottomRight[0] - wall.bottomLeft[0]) * t, y = wall.bottomLeft[1] + (wall.bottomRight[1] - wall.bottomLeft[1]) * t
      const mid = y - (wall.bottomRight[1] - wall.topRight[1]) * 0.35
      near.push(y * aspect - (map.d[Math.floor(mid * map.h) * map.w + Math.floor(x * map.w)] - ruler.b) / ruler.a)
    }
    shift = Math.max(-0.03, Math.min(0.03, near.sort((p, q) => p - q)[Math.floor(near.length / 2)]))
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i + 0.5) / w, y = (j + 0.5) / h
    let z = FAR
    if (map && ruler) {
      const d = depthAt(map, x, y), flat = (d - ruler.b) / ruler.a, row = flat + shift
      z = Math.min(FAR, cam.f * cam.eye / Math.max(row - cam.horizon, 0.0045))
      // A pixel whose depth matches its own row is lying on the ground, and there the exact answer is known.
      // Ground that would be behind the wall is really the foot of the wall itself.
      const g = onGround(cam, [x, y])
      if (g && fromHouse(footing, g[0], g[1]) >= 0) { const off = Math.min(1, Math.max(0, (Math.abs(y * aspect - flat) - 0.012) / 0.03)), keep = off * off * (3 - 2 * off); z = z * keep + g[1] * (1 - keep) }
    } else {
      const g = onGround(cam, [x, y]), ray = (x - 0.5) / cam.f
      const den = footing.out[0] * ray + footing.out[1], hit = (footing.out[0] * footing.a[0] + footing.out[1] * footing.a[1]) / den
      z = Math.min(FAR, g ? Math.min(g[1], hit > 0 ? hit : FAR) : hit > 0 && y > wall.topLeft[1] - 0.1 ? hit : FAR)
    }
    Z[j * w + i] = z
  }
  const at = (i: number, j: number) => toWorld(cam, [(i + 0.5) / w, (j + 0.5) / h], Z[j * w + i])
  const N = facingOf(cam, Z, w, h)
  // Later, smaller things sit in front of earlier, bigger ones.
  const size = (m: Mask | null) => m ? m.m.reduce((n, v) => n + v, 0) / m.m.length : 0
  for (const [index, mask] of masks.map((m, i) => [i, m] as const).sort((p, q) => size(q[1]) - size(p[1]))) {
    if (!mask) continue
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (!mask.m[Math.floor((j + 0.5) / h * mask.h) * mask.w + Math.floor((i + 0.5) / w * mask.w)]) continue
      const p = at(i, j)
      // Only what is within five feet of the house counts, plus the house itself.
      if (fromHouse(footing, p[0], p[2]) <= ZONE_FT + 0.6) what[j * w + i] = index + 1
    }
  }
  return { w, h, cam, footing, Z, N, what }
}
