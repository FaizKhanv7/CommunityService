import { insideOf, isExterior, roomById } from '../shared/route.ts'
import type { Building, Opening, Room, Route } from '../shared/types.ts'

/** A box in plan space: centre x/y, size along x/y, bottom and top height. All in feet. */
export interface Box { x: number; y: number; w: number; d: number; from: number; to: number }

const THICK = 0.45

export function isVertical(b: Building, o: Opening) {
  const r = roomById(b, isExterior(o) ? insideOf(o) : o.a)!
  return Math.abs(o.at[0] - r.x) < 0.6 || Math.abs(o.at[0] - r.x - r.w) < 0.6
}

/** Walls for one floor, with gaps cut for doors and glass cut for windows. */
export function buildWalls(b: Building, floor: number, height: number) {
  const lines = new Map<string, { vertical: boolean; at: number; spans: [number, number][] }>()
  const add = (vertical: boolean, at: number, from: number, to: number) => {
    const key = `${vertical}:${Math.round(at * 2)}`
    const line = lines.get(key) ?? { vertical, at, spans: [] }
    line.spans.push([from, to])
    lines.set(key, line)
  }
  for (const r of b.rooms.filter(x => x.floor === floor)) {
    add(false, r.y, r.x, r.x + r.w)
    add(false, r.y + r.d, r.x, r.x + r.w)
    add(true, r.x, r.y, r.y + r.d)
    add(true, r.x + r.w, r.y, r.y + r.d)
  }
  const cuts = b.openings.filter(o => o.kind !== 'stairs' && roomById(b, insideOf(o))!.floor === floor)
    .map(o => ({ o, vertical: isVertical(b, o) }))

  const walls: Box[] = []
  const glass: Box[] = []
  const box = (line: { vertical: boolean; at: number }, a: number, z: number, from: number, to: number, thick = THICK): Box =>
    line.vertical
      ? { x: line.at, y: (a + z) / 2, w: thick, d: z - a, from, to }
      : { x: (a + z) / 2, y: line.at, w: z - a, d: thick, from, to }

  for (const line of lines.values()) {
    const merged: [number, number][] = []
    for (const [a, z] of line.spans.sort((p, q) => p[0] - q[0])) {
      const last = merged[merged.length - 1]
      if (last && a <= last[1] + 0.01) last[1] = Math.max(last[1], z)
      else merged.push([a, z])
    }
    const here = cuts
      .filter(c => c.vertical === line.vertical && Math.abs(c.o.at[line.vertical ? 0 : 1] - line.at) < 0.6)
      .map(c => ({ o: c.o, mid: c.o.at[line.vertical ? 1 : 0] }))
      .sort((p, q) => p.mid - q.mid)
    for (const [a, z] of merged) {
      let from = a
      for (const { o, mid } of here) {
        const lo = Math.max(a, mid - o.width / 2)
        const hi = Math.min(z, mid + o.width / 2)
        if (hi <= lo) continue
        if (lo > from) walls.push(box(line, from, lo, 0, height))
        if (o.kind === 'window') {
          const sill = Math.min(3, height * 0.4)
          const top = Math.min(6.8, height)
          walls.push(box(line, lo, hi, 0, sill))
          glass.push(box(line, lo, hi, sill, top, 0.12))
          if (height > top) walls.push(box(line, lo, hi, top, height))
        } else if (height > 7) {
          walls.push(box(line, lo, hi, 7, height))
        }
        from = Math.max(from, hi)
      }
      if (z > from) walls.push(box(line, from, z, 0, height))
    }
  }
  return { walls, glass }
}

export const extent = (b: Building) => {
  const x0 = Math.min(...b.rooms.map(r => r.x)), x1 = Math.max(...b.rooms.map(r => r.x + r.w))
  const y0 = Math.min(...b.rooms.map(r => r.y)), y1 = Math.max(...b.rooms.map(r => r.y + r.d))
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, d: y1 - y0 }
}

export const floorsOf = (b: Building) => [...new Set(b.rooms.map(r => r.floor))].sort((p, q) => p - q)

export function roomAt(b: Building, x: number, y: number, floor: number): Room | undefined {
  return b.rooms.find(r => r.floor === floor && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.d)
}

/** Position part of the way along a route, by distance. Floors blend on the stairs. */
export function along(route: Route, t: number): { x: number; y: number; floor: number } {
  const p = route.points
  const len = (i: number) => Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1], (p[i + 1][2] - p[i][2]) * 9)
  const lengths = p.slice(1).map((_, i) => len(i))
  let left = Math.min(Math.max(t, 0), 1) * lengths.reduce((a, c) => a + c, 0)
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const k = lengths[i] ? Math.min(left / lengths[i], 1) : 0
      return { x: p[i][0] + (p[i + 1][0] - p[i][0]) * k, y: p[i][1] + (p[i + 1][1] - p[i][1]) * k, floor: p[i][2] + (p[i + 1][2] - p[i][2]) * k }
    }
    left -= lengths[i]
  }
  return { x: p[0][0], y: p[0][1], floor: p[0][2] }
}

export const routeLength = (r: Route) =>
  r.points.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - r.points[i][0], q[1] - r.points[i][1], (q[2] - r.points[i][2]) * 9), 0)
