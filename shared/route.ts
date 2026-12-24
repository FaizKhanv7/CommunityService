import { OUTSIDE, type Building, type EntryOption, type Fact, type Opening, type Room, type Route, type RouteStep } from './types.ts'

/** Weights are in "feet of clear floor": a smoky foot counts as four. Tune them here. */
const PER_FOOT = { smoke: 3, gas: 6, electrical: 2 }
const FLAT = { threatRoom: 150, windowOntoThreat: 80, nextToThreat: 25, nextToFire: 15, hazardAtTarget: 200 }
const CROSS = { door: 2, open: 0, stairs: 8, window: 15, upstairsWindow: 45, locked: 15 }

export interface Conditions {
  impassable: Map<string, 'fire' | 'collapse' | 'blocked'>
  smoke: Set<string>
  gas: Set<string>
  electrical: Set<string>
  threat: string | null
  blockedOpenings: Set<string>
  lockedOpenings: Set<string>
}

/** Last known position of a dangerous person: where they were seen, else where violence was reported. */
export const threatRoom = (facts: Fact[]) =>
  facts.find(f => f.kind === 'subject' && f.roomId)?.roomId ?? facts.find(f => f.kind === 'attack')?.roomId ?? null

export function conditionsFrom(facts: Fact[]): Conditions {
  const rooms = (kind: Fact['kind']) => new Set(facts.filter(f => f.kind === kind && f.roomId).map(f => f.roomId!))
  const impassable: Conditions['impassable'] = new Map()
  for (const f of facts) {
    if (!f.roomId) continue
    if (f.kind === 'fire' || f.kind === 'collapse') impassable.set(f.roomId, f.kind)
    if (f.kind === 'blocked' && !f.openingId) impassable.set(f.roomId, 'blocked')
  }
  const openings = (kind: Fact['kind']) => new Set(facts.filter(f => f.kind === kind && f.openingId).map(f => f.openingId!))
  return {
    impassable, smoke: rooms('smoke'), gas: rooms('gas'), electrical: rooms('electrical'),
    threat: threatRoom(facts), blockedOpenings: openings('blocked'), lockedOpenings: openings('locked'),
  }
}

export const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
/** "the kitchen", but "classroom 2". */
export const the = (name: string) => (/\d$/.test(name) ? lower(name) : `the ${lower(name)}`)
export const inThe = (name: string) => `${/landing|stairs/i.test(name) ? 'on' : 'in'} ${the(name)}`
export const roomById = (b: Building, id: string): Room | undefined => b.rooms.find(r => r.id === id)
export const openingById = (b: Building, id: string): Opening | undefined => b.openings.find(o => o.id === id)
export const isExterior = (o: Opening) => o.a === OUTSIDE || o.b === OUTSIDE
export const insideOf = (o: Opening) => (o.a === OUTSIDE ? o.b : o.a)
export const center = (r: Room): [number, number] => [r.x + r.w / 2, r.y + r.d / 2]

/** Unit vector pointing out of the building at an exterior opening. */
export function outward(b: Building, o: Opening): [number, number] {
  const r = roomById(b, insideOf(o))!
  const [x, y] = o.at
  if (Math.abs(x - r.x) < 0.6) return [-1, 0]
  if (Math.abs(x - r.x - r.w) < 0.6) return [1, 0]
  return Math.abs(y - r.y) < 0.6 ? [0, -1] : [0, 1]
}

export function sideOf(b: Building, o: Opening) {
  const [dx, dy] = outward(b, o)
  return dy > 0 ? 'front' : dy < 0 ? 'back' : dx < 0 ? 'left side' : 'right side'
}

const adjacent = (b: Building, room: string, other: string) =>
  b.openings.some(o => o.kind !== 'window' && ((o.a === room && o.b === other) || (o.b === room && o.a === other)))

function roomCost(b: Building, c: Conditions, id: string, target: string) {
  let perFoot = 1
  let flat = 0
  if (c.smoke.has(id)) perFoot += PER_FOOT.smoke
  if (c.gas.has(id)) perFoot += PER_FOOT.gas
  if (c.electrical.has(id)) perFoot += PER_FOOT.electrical
  if (c.threat === id) flat += FLAT.threatRoom
  else if (c.threat && adjacent(b, id, c.threat)) flat += FLAT.nextToThreat
  if (c.impassable.has(id)) flat += id === target ? FLAT.hazardAtTarget : Infinity
  else if (b.rooms.some(r => c.impassable.get(r.id) === 'fire' && adjacent(b, id, r.id))) flat += FLAT.nextToFire
  return { perFoot, flat }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function concernsFor(b: Building, c: Conditions, rooms: string[], target: string) {
  const out: string[] = []
  for (const id of rooms) {
    const name = roomById(b, id)!.name
    const why = c.impassable.get(id)
    if (why === 'fire') out.push(`Fire ${inThe(name)}`)
    if (why === 'collapse') out.push(`Collapse ${inThe(name)}`)
    if (why === 'blocked') out.push(`${cap(the(name))} is reported blocked`)
    if (c.smoke.has(id)) out.push(`Smoke ${inThe(name)}`)
    if (c.gas.has(id)) out.push(`Gas ${inThe(name)}`)
    if (c.electrical.has(id)) out.push(`Electrical hazard ${inThe(name)}`)
    if (c.threat === id) { if (id !== target) out.push(`Passes the threat's last known position, ${the(name)}`) }
    else if (c.threat && adjacent(b, id, c.threat)) out.push(`${cap(the(name))} opens onto the threat's last known position`)
    if (!why && b.rooms.some(r => c.impassable.get(r.id) === 'fire' && adjacent(b, id, r.id))) out.push(`${cap(the(name))} is next to the fire`)
  }
  return out
}

const dist = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1])

function describe(b: Building, o: Opening, to: string, wayOut: boolean): string {
  const name = lower(o.name)
  if (isExterior(o)) {
    const floor = roomById(b, insideOf(o))!.floor
    const ladder = o.kind === 'window' && floor > 1 ? ', by ladder' : ''
    const side = sideOf(b, o)
    const where = name.includes(side.split(' ')[0]) ? '' : ` on the ${side}`
    return `${wayOut ? 'Out' : 'In'} through the ${name}${where}${ladder}`
  }
  const room = roomById(b, to)!
  const from = roomById(b, o.a === to ? o.b : o.a)!
  if (o.kind === 'stairs') return `${room.floor > from.floor ? 'Up' : 'Down'} the stairs to ${the(room.name)}`
  return `${o.kind === 'open' ? 'Past' : 'Through'} the ${name} into ${the(room.name)}`
}

/** Cheapest path from one exterior opening to the target room. Dijkstra over openings. */
function search(b: Building, c: Conditions, start: Opening, target: string, wayOut: boolean): Route | null {
  const usable = (o: Opening) => !c.blockedOpenings.has(o.id)
  const crossing = (o: Opening) => {
    const upstairs = o.kind === 'window' && roomById(b, insideOf(o))!.floor > 1
    return (upstairs ? CROSS.upstairsWindow : CROSS[o.kind]) + (!wayOut && c.lockedOpenings.has(o.id) ? CROSS.locked : 0)
  }
  if (!usable(start)) return null

  interface Node { opening: Opening; room: string; cost: number; prev: Node | null }
  const first = insideOf(start)
  const ontoThreat = start.kind === 'window' && c.threat === first ? FLAT.windowOntoThreat : 0
  const best = new Map<string, number>()
  const queue: Node[] = [{ opening: start, room: first, cost: crossing(start) + roomCost(b, c, first, target).flat + ontoThreat, prev: null }]
  let end: { node: Node; cost: number } | null = null

  while (queue.length) {
    queue.sort((p, q) => p.cost - q.cost)
    const node = queue.shift()!
    if (!Number.isFinite(node.cost) || (end && node.cost >= end.cost)) break
    const key = `${node.opening.id}>${node.room}`
    if ((best.get(key) ?? Infinity) <= node.cost) continue
    best.set(key, node.cost)
    const here = roomCost(b, c, node.room, target)
    if (node.room === target) {
      const cost = node.cost + dist(node.opening.at, center(roomById(b, target)!)) * here.perFoot
      if (!end || cost < end.cost) end = { node, cost }
      continue
    }
    for (const o of b.openings) {
      if (o.id === node.opening.id || isExterior(o) || !usable(o) || (o.a !== node.room && o.b !== node.room)) continue
      const next = o.a === node.room ? o.b : o.a
      const cost = node.cost + dist(node.opening.at, o.at) * here.perFoot + crossing(o) + roomCost(b, c, next, target).flat
      queue.push({ opening: o, room: next, cost, prev: node })
    }
  }
  if (!end) return null

  const chain: Node[] = []
  for (let n: Node | null = end.node; n; n = n.prev) chain.unshift(n)
  const [ox, oy] = outward(b, start)
  const floor0 = roomById(b, first)!.floor
  const points: Route['points'] = [[start.at[0] + ox * 6, start.at[1] + oy * 6, floor0], [...start.at, floor0]]
  for (const n of chain.slice(1)) {
    const before = points[points.length - 1][2]
    points.push([...n.opening.at, before])
    const floor = roomById(b, n.room)!.floor
    if (floor !== before) points.push([...n.opening.at, floor])
  }
  const goal = roomById(b, target)!
  points.push([...center(goal), goal.floor])

  // Skips the first point, which is the approach outside.
  let distance = 0
  for (let i = 2; i < points.length; i++) distance += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])

  const rooms = chain.map(n => n.room)
  let steps: RouteStep[]
  if (wayOut) {
    points.reverse()
    steps = [...chain].reverse().map((n, i, all) => {
      const to = i === all.length - 1 ? OUTSIDE : all[i + 1].room
      return { openingId: n.opening.id, roomId: to, text: describe(b, n.opening, to, true) }
    })
    rooms.reverse()
  } else {
    steps = chain.map(n => ({ openingId: n.opening.id, roomId: n.room, text: describe(b, n.opening, n.room, false) }))
  }
  const concerns = concernsFor(b, c, rooms, target)
  if (c.threat === target && first === target) concerns.unshift("Opens straight onto the threat's last known position")
  if (!wayOut && c.lockedOpenings.has(start.id)) concerns.unshift(`The ${lower(start.name)} is reported locked`)
  if (start.kind === 'window' && floor0 > 1) concerns.unshift('Needs a ladder')
  return { entryId: start.id, targetRoomId: target, points, rooms, steps, distance: Math.round(distance), cost: Math.round(end.cost), concerns }
}

function whyBlocked(b: Building, c: Conditions, o: Opening) {
  if (c.blockedOpenings.has(o.id)) return 'Reported blocked'
  const room = roomById(b, insideOf(o))!
  const why = c.impassable.get(room.id)
  const words = { fire: 'on fire', collapse: 'collapsed', blocked: 'blocked' }
  if (why) return `Opens into ${the(room.name)}, reported ${words[why]}`
  return 'Every way through from here is cut off'
}

/** Every exterior opening, best first. */
export function rankEntries(b: Building, facts: Fact[], target: string, wayOut = false): EntryOption[] {
  const c = conditionsFrom(facts)
  return b.openings
    .filter(isExterior)
    .map(o => {
      const route = search(b, c, o, target, wayOut)
      return { openingId: o.id, route, blockedBy: route ? null : whyBlocked(b, c, o) }
    })
    .sort((p, q) => (p.route?.cost ?? Infinity) - (q.route?.cost ?? Infinity) || 0)
}
