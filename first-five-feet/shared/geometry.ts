/**
 * Turns one flat photo into feet.
 *
 * You mark the corners of one wall. Assuming the wall is 8 ft tall and the camera was held at eye level,
 * that is enough to find the horizon, and then every point on the ground has a real position.
 *
 * Photo space: x and y run 0 to 1. World space, in feet: X right, Y up, Z away from the camera.
 */

export type P2 = [number, number]
export type P3 = [number, number, number]

export interface Wall {
  topLeft: P2; topRight: P2; bottomRight: P2; bottomLeft: P2
  /** False when the wall carries on past that side, true when the house turns a corner there. */
  cornerLeft: boolean; cornerRight: boolean
}

export interface Camera {
  /** Height divided by width of the photo. */
  aspect: number
  /** Focal length, in photo widths. */
  f: number
  /** Row of the horizon, in photo widths from the top. */
  horizon: number
  /** Height of the camera above the ground, in feet. */
  eye: number
}

const WALL_FT = 8
const EYE_FT = 5.2
/** A phone's main camera is about 26 to 28 mm equivalent, on a 36 mm wide frame. */
const FOCAL = 0.78
export const ZONE_FT = 5

export function cameraFrom(wall: Wall, aspect: number): Camera {
  const side = (top: P2, bottom: P2) => {
    const perFoot = Math.max((bottom[1] - top[1]) * aspect / WALL_FT, 1e-4)
    return { perFoot, horizon: bottom[1] * aspect - EYE_FT * perFoot }
  }
  const l = side(wall.topLeft, wall.bottomLeft), r = side(wall.topRight, wall.bottomRight)
  // The nearer end is bigger in the photo, so it is the more reliable one.
  const horizon = (l.horizon * l.perFoot + r.horizon * r.perFoot) / (l.perFoot + r.perFoot)
  return { aspect, f: FOCAL * Math.max(1, aspect), horizon, eye: EYE_FT }
}

/** Where a photo point lands if it is on the ground. Null at or above the horizon. */
export function onGround(c: Camera, [x, y]: P2): P2 | null {
  const drop = y * c.aspect - c.horizon
  if (drop < 0.004) return null
  const Z = c.f * c.eye / drop
  return [(x - 0.5) * Z / c.f, Z]
}

export const toPhoto = (c: Camera, [X, Y, Z]: P3): P2 => [0.5 + c.f * X / Z, (c.horizon + c.f * (c.eye - Y) / Z) / c.aspect]

export const toWorld = (c: Camera, [x, y]: P2, Z: number): P3 => [(x - 0.5) * Z / c.f, c.eye - (y * c.aspect - c.horizon) * Z / c.f, Z]

export interface Footing {
  a: P2; b: P2
  /** Unit vector along the wall, left to right, and the one pointing away from the house. */
  along: P2; out: P2
  length: number
  cornerLeft: boolean; cornerRight: boolean
}

export function footingOf(c: Camera, wall: Wall): Footing | null {
  const a = onGround(c, wall.bottomLeft), b = onGround(c, wall.bottomRight)
  if (!a || !b) return null
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz)
  if (length < 1) return null
  const along: P2 = [dx / length, dz / length]
  let out: P2 = [along[1], -along[0]]
  // Away from the house means towards whoever took the photo.
  const mid: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  if (out[0] * mid[0] + out[1] * mid[1] > 0) out = [-out[0], -out[1]]
  return { a, b, along, out, length, cornerLeft: wall.cornerLeft, cornerRight: wall.cornerRight }
}

/** Distance in feet from a ground position to the outside of the house. Zero or less is inside or under it. */
export function fromHouse(w: Footing, X: number, Z: number): number {
  const dx = X - w.a[0], dz = Z - w.a[1]
  const s = dx * w.along[0] + dz * w.along[1], o = dx * w.out[0] + dz * w.out[1]
  const past = w.cornerLeft && s < 0 ? -s : w.cornerRight && s > w.length ? s - w.length : 0
  if (past > 0) return o > 0 ? Math.hypot(past, o) : past
  return o
}

/** The line `feet` out from the wall, walked left to right on the ground, round any corners. */
export function offsetLine(w: Footing, feet: number, reach = 60): P2[] {
  const at = (s: number, o: number): P2 => [w.a[0] + w.along[0] * s + w.out[0] * o, w.a[1] + w.along[1] * s + w.out[1] * o]
  const pts: P2[] = []
  const arc = (s: number, from: number, to: number) => { for (let i = 0; i <= 14; i++) { const t = from + (to - from) * i / 14; pts.push(at(s + Math.sin(t) * feet, Math.cos(t) * feet)) } }
  const step = 0.5
  if (w.cornerLeft) { for (let o = -reach; o < 0; o += step) pts.push(at(-feet, o)); arc(0, -Math.PI / 2, 0) } else for (let s = -reach; s < 0; s += step) pts.push(at(s, feet))
  for (let s = 0; s <= w.length; s += step) pts.push(at(s, feet))
  if (w.cornerRight) { arc(w.length, 0, Math.PI / 2); for (let o = -step; o > -reach; o -= step) pts.push(at(w.length + feet, o)) } else for (let s = w.length; s < w.length + reach; s += step) pts.push(at(s, feet))
  return pts
}

/** The painted strip as a run of short quads in photo space, with anything behind the camera left out. */
export function paintedLine(c: Camera, w: Footing, widthFt = 0.65): { quad: [P2, P2, P2, P2]; Z: number; mid: P2 }[] {
  const inner = offsetLine(w, ZONE_FT - widthFt / 2), outer = offsetLine(w, ZONE_FT + widthFt / 2)
  const flat = (p: P2) => toPhoto(c, [p[0], 0, p[1]])
  const out: { quad: [P2, P2, P2, P2]; Z: number; mid: P2 }[] = []
  for (let i = 0; i + 1 < Math.min(inner.length, outer.length); i++) {
    const ps = [inner[i], inner[i + 1], outer[i + 1], outer[i]]
    if (ps.some(p => p[1] < 3)) continue
    const quad = ps.map(flat) as [P2, P2, P2, P2]
    if (quad.every(q => q[0] < -0.05 || q[0] > 1.05)) continue
    const X = (inner[i][0] + outer[i][0]) / 2, Z = (inner[i][1] + outer[i][1]) / 2
    out.push({ quad, Z, mid: toPhoto(c, [X, 0, Z]) })
  }
  return out
}
