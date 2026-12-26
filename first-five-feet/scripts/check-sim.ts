import { readFileSync } from 'node:fs'
import { EXAMPLE_HAZARDS as H, EXAMPLE_WALL, unpackDepth, unpackMasks } from '../shared/example.ts'
import { buildScene, rulerFrom } from '../shared/scene.ts'
import { cameraFrom, paintedLine } from '../shared/geometry.ts'
import { Embers, tally } from '../shared/embers.ts'
const depth = unpackDepth(new Uint8Array(readFileSync('public/example/depth.bin')).buffer), masks = unpackMasks(JSON.parse(readFileSync('public/example/masks.json', 'utf8')))
const cam = cameraFrom(EXAMPLE_WALL, 2 / 3); console.log('cam', cam, 'ruler', rulerFrom(depth, cam, EXAMPLE_WALL))
let t = Date.now(); const s = buildScene(depth, EXAMPLE_WALL, 2 / 3, H.map(h => masks[h.id]))!; console.log('scene ms', Date.now() - t, 'wall ft', s.footing.length.toFixed(1), s.footing.a, s.footing.b)
const z = (x: number, y: number) => s.Z[Math.floor(y / 3) * 480 + Math.floor(x / 3)].toFixed(1)
console.log('Z wall', z(300, 400), z(1000, 400), z(1100, 500), 'fence', z(1300, 500), 'wood', z(1190, 560), 'shrub', z(680, 540), 'gutter', z(860, 266), 'roof', z(900, 210), 'sky', z(700, 60), 'hills', z(200, 210))
console.log('line', paintedLine(cam, s.footing).filter((_, i) => i % 8 === 0).map(q => q.mid.map((v, i) => Math.round(v * [1440, 960][i])).join(',') + '@' + q.Z.toFixed(0)).join(' '))
console.log('cells', H.map((h, i) => h.id + ' ' + s.what.reduce((n, v) => n + +(v === i + 1), 0)).join(', '))
t = Date.now(); const r = tally(s, H.map(h => h.kind)); console.log('tally ms', Date.now() - t); H.forEach((h, i) => console.log(h.id.padEnd(9), r[i]))
for (const from of [-60, 0, 60]) { const e = new Embers(s, H.map(h => h.kind), new Set(), { mph: 40, from }, 1200, 3); const first: Record<string, number> = {}, n: Record<string, number> = {}; for (let f = 0; f < 30 * 20; f++) e.step(x => { if (x.lit) { const id = H[x.hazard].id; n[id] = (n[id] ?? 0) + 1; if (n[id] === 5) first[id] ??= +(f / 30).toFixed(1) } }); console.log('live from', from, 'fifth ignition at', first, n) }
