import { OUTSIDE, type Building } from './types.ts'

const EDGE = 0.6

/** Problems that would make a floor plan unusable. An empty list means it's fine. */
export function checkBuilding(b: Building): string[] {
  const problems: string[] = []
  const rooms = new Map(b.rooms.map(r => [r.id, r]))
  if (!b.rooms.length) return ['The plan has no rooms.']
  if (rooms.size !== b.rooms.length) problems.push('Two rooms share an id.')
  if (new Set(b.openings.map(o => o.id)).size !== b.openings.length) problems.push('Two openings share an id.')
  for (const r of b.rooms) if (!(r.w > 0 && r.d > 0)) problems.push(`${r.name} has no size.`)
  b.rooms.forEach((r, i) => b.rooms.slice(i + 1).forEach(s => {
    if (r.floor !== s.floor) return
    const w = Math.min(r.x + r.w, s.x + s.w) - Math.max(r.x, s.x)
    const d = Math.min(r.y + r.d, s.y + s.d) - Math.max(r.y, s.y)
    if (w > EDGE && d > EDGE) problems.push(`${r.name} overlaps ${s.name}.`)
  }))
  for (const o of b.openings) {
    if (o.a === OUTSIDE && o.b === OUTSIDE) { problems.push(`${o.name} joins outside to outside.`); continue }
    for (const id of [o.a, o.b]) {
      if (id === OUTSIDE) continue
      const r = rooms.get(id)
      if (!r) { problems.push(`${o.name} points to a room that isn't there.`); continue }
      const [x, y] = o.at
      const inX = x > r.x - EDGE && x < r.x + r.w + EDGE
      const inY = y > r.y - EDGE && y < r.y + r.d + EDGE
      const onX = Math.abs(x - r.x) < EDGE || Math.abs(x - r.x - r.w) < EDGE
      const onY = Math.abs(y - r.y) < EDGE || Math.abs(y - r.y - r.d) < EDGE
      const ok = o.kind === 'stairs' ? inX && inY : inX && inY && (onX || onY)
      if (!ok) problems.push(`${o.name} isn't on a wall of ${r.name}.`)
    }
  }
  if (problems.length) return problems
  const reached = new Set([OUTSIDE])
  for (let grew = true; grew;) {
    grew = false
    for (const o of b.openings) {
      if (reached.has(o.a) === reached.has(o.b)) continue
      reached.add(o.a).add(o.b)
      grew = true
    }
  }
  for (const r of b.rooms) if (!reached.has(r.id)) problems.push(`${r.name} has no door or window.`)
  return problems
}
