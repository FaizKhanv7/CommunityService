import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromSquare, parseReply } from '../server/groq.ts'
import { breaks, DANGERS, DANGER, HARM, type Storms } from '../shared/dangers.ts'
import { tally } from '../shared/embers.ts'
import { EXAMPLE_BLOCKS, EXAMPLE_BUSHES, EXAMPLE_HAZARDS as H, EXAMPLE_PIECES, EXAMPLE_WALL, unpackDepth, unpackMasks } from '../shared/example.ts'
import { Fire } from '../shared/fire.ts'
import { cameraFrom, footingOf, fromHouse, offsetLine, onGround, toPhoto, toWorld, type Wall } from '../shared/geometry.ts'
import { KINDS } from '../shared/hazards.ts'
import { buildScene, rulerFrom } from '../shared/scene.ts'
import { piecesOf, blocksOf, sizeOf, Storm, turn } from '../shared/storm.ts'
import { rank, rate } from '../src/rank.ts'

const depth = unpackDepth(new Uint8Array(readFileSync('public/example/depth.bin')).buffer)
const masks = unpackMasks(JSON.parse(readFileSync('public/example/masks.json', 'utf8')))
const kinds = H.map(h => h.kind), scene = buildScene(depth, EXAMPLE_WALL, 2 / 3, H.map(h => masks[h.id]))!

/** A wall photographed by a made-up camera, so the right answers are known. */
function knownWall(aspect: number) {
  const cam = { aspect, f: 0.78 * Math.max(1, aspect), horizon: 0.31, eye: 5.2 }, L: [number, number] = [-12, 34], R: [number, number] = [9, 25]
  const at = (p: [number, number], y: number) => toPhoto(cam, [p[0], y, p[1]])
  const wall: Wall = { topLeft: at(L, 8), topRight: at(R, 8), bottomLeft: at(L, 0), bottomRight: at(R, 0), cornerLeft: false, cornerRight: true }
  return { cam, L, R, wall }
}

describe('measuring', () => {
  it.each([2 / 3, 0.75, 4 / 3])('recovers a known camera and wall, photo shape %f', aspect => {
    const { cam, L, R, wall } = knownWall(aspect), got = cameraFrom(wall, aspect), foot = footingOf(got, wall)!
    expect(got.horizon).toBeCloseTo(cam.horizon, 5)
    expect(foot.length).toBeCloseTo(Math.hypot(L[0] - R[0], L[1] - R[1]), 3)
    expect(foot.a[1]).toBeCloseTo(34, 3)
  })
  it('puts the line five feet from the house all the way round', () => {
    const { wall } = knownWall(0.75), foot = footingOf(cameraFrom(wall, 0.75), wall)!
    for (const [x, z] of offsetLine(foot, 5)) expect(fromHouse(foot, x, z)).toBeCloseTo(5, 5)
  })
  it('goes from photo to ground and back', () => {
    const cam = cameraFrom(EXAMPLE_WALL, 2 / 3), g = onGround(cam, [0.4, 0.8])!, back = toPhoto(cam, [g[0], 0, g[1]])
    expect(back[0]).toBeCloseTo(0.4); expect(back[1]).toBeCloseTo(0.8)
    expect(toWorld(cam, [0.4, 0.8], g[1])[1]).toBeCloseTo(0)
    expect(onGround(cam, [0.4, 0.1])).toBeNull()
  })
  it('finds the ground in the depth map', () => {
    const r = rulerFrom(depth, cameraFrom(EXAMPLE_WALL, 2 / 3), EXAMPLE_WALL)!
    expect(r.fit).toBeGreaterThan(0.9)
  })
  it('has the lawn facing up, never down into the earth', () => {
    let down = 0, up = 0
    for (let j = Math.floor(scene.h * 0.75); j < scene.h; j++) for (let i = 0; i < scene.w; i++) scene.N[(j * scene.w + i) * 3 + 1] > 0.5 ? up++ : down++
    expect(down / (up + down)).toBeLessThan(0.01)
  })
  it('still builds a scene with no depth map', () => {
    const s = buildScene(null, EXAMPLE_WALL, 2 / 3, H.map(h => masks[h.id]))!
    expect(tally(s, kinds, new Set(), 800).some(t => t.caught > 0)).toBe(true)
  })
})

describe('embers', () => {
  const base = tally(scene, kinds, new Set(), 1500)
  it('gives the same answer every time', () => { expect(tally(scene, kinds, new Set(), 1500)).toEqual(base) })
  it('lands embers on every hazard', () => { for (const t of base) expect(t.caught).toBeGreaterThan(0) })
  it('never lights something that has been fixed', () => {
    const t = tally(scene, kinds, new Set([0, 3]), 1500)
    expect(t[0]).toEqual({ caught: 0, lit: 0 }); expect(t[3]).toEqual({ caught: 0, lit: 0 }); expect(t[1].caught).toBeGreaterThan(0)
  })
  it('ranks the same way with other random numbers and winds', () => {
    const order = (mph: number, n: number) => { const t = tally(scene, kinds, new Set(), n, mph); return kinds.map((_, i) => i).sort((a, b) => t[b].lit - t[a].lit)[0] }
    expect(new Set([order(25, 2500), order(40, 3000), order(60, 3500)]).size).toBe(1)
  })
})

describe('fire', () => {
  const cellOf = (hazard: number) => { const c = scene.what.indexOf(hazard + 1); return [c % scene.w, Math.floor(c / scene.w)] as const }
  it('grows inside the hazard and stays off everything else', () => {
    const f = new Fire(scene, kinds, new Set([1, 2, 3, 4]))
    f.id.forEach((v, c) => { if (v === 1 && c % 40 === 0) f.ignite(0, ((c % f.w) + 0.5) / f.w * scene.w | 0, (Math.floor(c / f.w) + 0.5) / f.h * scene.h | 0) })
    const before = f.burning
    for (let i = 0; i < 600; i++) f.step(1 / 30)
    expect(before).toBeGreaterThan(2); expect(f.burning).toBeGreaterThan(before); expect(f.caught).toEqual([0])
    f.heat.forEach((v, c) => { if (v > 0) expect(f.id[c]).toBe(1) })
  })
  it('ignores a hazard that has been fixed', () => { const f = new Fire(scene, kinds, new Set([0])), [i, j] = cellOf(0); for (let k = 0; k < 9; k++) f.ignite(0, i, j); expect(f.burning).toBe(0); expect(f.caught).toEqual([]) })
})

describe('the photo reader', () => {
  const wall = { top_left: [100, 300], top_right: [800, 290], bottom_right: [800, 640], bottom_left: [100, 560], corner_left: false, corner_right: true }
  it('reads a good answer', () => {
    const r = parseReply(`<think>hm {}</think>\`\`\`json\n${JSON.stringify({ is_house: true, wall, items: [{ kind: 'mulch', box: [100, 560, 780, 690] }] })}\n\`\`\``)
    expect(r.items).toEqual([{ kind: 'mulch', box: [0.1, 0.56, 0.78, 0.69] }]); expect(r.wall?.cornerRight).toBe(true)
  })
  it('drops made-up kinds, empty boxes and impossible walls', () => {
    const r = parseReply(JSON.stringify({ is_house: true, wall: { ...wall, bottom_left: [900, 100] }, items: [{ kind: 'dragon', box: [0, 0, 500, 500] }, { kind: 'shrub', box: [500, 500, 500, 500] }, { kind: 'fence', box: [9000, 0, 1, 1] }, 'x'] }))
    expect(r.items).toEqual([]); expect(r.wall).toBeNull()
  })
  it('turns positions on the padded square back into positions on the photo', () => {
    const r = parseReply(JSON.stringify({ is_house: true, wall, items: [{ kind: 'mulch', box: [100, 400, 800, 460] }, { kind: 'shrub', box: [100, 700, 300, 900] }] }))
    const wide = fromSquare(r, 2 / 3), tall = fromSquare(r, 4 / 3)
    expect(wide.items).toHaveLength(1); [0.1, 0.6, 0.8, 0.69].forEach((v, i) => expect(wide.items[0].box[i]).toBeCloseTo(v))
    expect(tall.items).toHaveLength(2); [0.1333, 0.4, 1, 0.46].forEach((v, i) => expect(tall.items[0].box[i]).toBeCloseTo(v, 3))
    expect(wide.wall!.bottomLeft[1]).toBeCloseTo(Math.min(1, r.wall!.bottomLeft[1] * 1.5))
  })
  it('refuses an answer that is not JSON', () => { expect(() => parseReply('I cannot help with that')).toThrow() })
})

describe('the other dangers', () => {
  const sizes = kinds.map((_, i) => sizeOf(scene, i)?.size ?? null), all = new Set(kinds.map((_, i) => i))
  const play = (d: Storms, fixed = new Set<number>(), level = DANGER[d].start, seconds = 14, photo = false) => {
    const s = photo ? new Storm(d, level, 30, kinds, fixed, piecesOf(scene, kinds), sizes, blocksOf(scene.footing)) : new Storm(d, level, 30, kinds, fixed, EXAMPLE_PIECES, sizes, EXAMPLE_BLOCKS, EXAMPLE_BUSHES)
    for (let i = 0; i < seconds * 30; i++) s.step()
    return s
  }
  const storms = DANGERS.filter((d): d is Storms => d !== 'fire')

  it.each(storms)('does nothing in a %s once everything is fixed', d => { expect(play(d, all, DANGER[d].max).gone).toEqual([]) })
  it.each(storms)('does something in a %s when nothing is fixed', d => { expect(play(d).gone.length).toBeGreaterThan(0) })
  it('leaves everything alone at level zero', () => { for (const d of storms) expect(play(d, new Set(), 0, 4).gone).toEqual([]) })
  it('plays the same way every time', () => { const at = (s: Storm) => s.bodies.map(b => b.p); expect(at(play('quake'))).toEqual(at(play('quake'))) })
  it('floats the bins on top of the water, not under it', () => {
    const s = play('flood'), top = s.level / 12
    for (const b of s.bodies.filter(b => kinds[b.hazard] === 'bins')) { expect(b.p[1]).toBeGreaterThan(top * 0.5); expect(b.p[1]).toBeLessThan(top + 3) }
  })
  it.each(['quake', 'wind'] as const)('really knocks over what it says fell in a %s', d => {
    const s = play(d)
    for (const b of s.bodies) if (b.awake && b.tips) expect(turn(b.q, [0, 1, 0])[1]).toBeLessThan(0.6)
  })
  it('keeps every moving thing finite and out of the ground, in a photo too', () => {
    for (const photo of [false, true]) for (const d of storms) for (const b of play(d, new Set(), DANGER[d].max, 10, photo).bodies) { expect(b.p.every(Number.isFinite)).toBe(true); expect(b.p[1]).toBeGreaterThan(-0.5) }
  })
  it('explains every way a thing gives way, inside its slider', () => {
    for (const k of KINDS) for (const d of storms) { const h = HARM[k]?.[d]; if (!h) continue; expect(h.why.length).toBeGreaterThan(20); const at = breaks(k, d, { w: 3, d: 3, h: 3, base: 0 }); if (at !== null) expect(at).toBeLessThanOrEqual(DANGER[d].max) }
  })
  it('ranks one list across dangers, and says which each fix helps', () => {
    const jobs = rank([{ hazards: H, rates: rate(scene, H) }], 'all')
    expect(jobs.length).toBe(new Set(kinds).size); expect(jobs[0].share).toBe(1)
    for (let i = 1; i < jobs.length; i++) expect(jobs[i].points).toBeLessThanOrEqual(jobs[i - 1].points)
    expect(jobs.find(j => j.hazard.kind === 'bins')!.helps).toEqual(expect.arrayContaining(['flood', 'wind']))
    expect(rank([{ hazards: H, rates: rate(scene, H) }], 'snow').every(j => j.helps.includes('snow'))).toBe(true)
  })
})
