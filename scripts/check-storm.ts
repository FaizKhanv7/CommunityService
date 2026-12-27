// Plays each danger on the example house and prints what gave way, when, and where everything ended up.
import { readFileSync } from 'node:fs'
import { DANGER, type Storms } from '../shared/dangers.ts'
import { EXAMPLE_BLOCKS, EXAMPLE_BUSHES, EXAMPLE_HAZARDS as H, EXAMPLE_PIECES, EXAMPLE_WALL, unpackDepth, unpackMasks } from '../shared/example.ts'
import { buildScene } from '../shared/scene.ts'
import { piecesOf, sizeOf, Storm, blocksOf } from '../shared/storm.ts'
const depth = unpackDepth(new Uint8Array(readFileSync('public/example/depth.bin')).buffer), masks = unpackMasks(JSON.parse(readFileSync('public/example/masks.json', 'utf8')))
const s = buildScene(depth, EXAMPLE_WALL, 2 / 3, H.map(h => masks[h.id]))!, kinds = H.map(h => h.kind), sizes = H.map((_, i) => sizeOf(s, i)?.size ?? null)
H.forEach((h, i) => console.log(h.id.padEnd(9), JSON.stringify(sizes[i], (_, v) => typeof v === 'number' ? +v.toFixed(1) : v)))
const [only, level] = [process.argv[2] as Storms | undefined, Number(process.argv[3])], photo = process.argv.includes('photo')
for (const d of only ? [only] : ['flood', 'wind', 'quake', 'snow', 'rain'] as Storms[]) {
  const t0 = Date.now(), st = photo ? new Storm(d, level || DANGER[d].start, 30, kinds, new Set(), piecesOf(s, kinds), sizes, blocksOf(s.footing)) : new Storm(d, level || DANGER[d].start, 30, kinds, new Set(), EXAMPLE_PIECES, sizes, EXAMPLE_BLOCKS, EXAMPLE_BUSHES)
  const log: string[] = []; let worst = 0
  for (let i = 1; i <= 30 * 24; i++) { st.step(); for (const b of st.bodies) { if (!b.p.every(Number.isFinite)) throw Error('broke ' + b.names); worst = Math.max(worst, ...b.v.map(Math.abs)) } if (i % 150 === 0) log.push(`${i / 30}s ` + st.bodies.filter(b => b.awake && !(b.names?.[0].startsWith('log_') && !/log_[04]0/.test(b.names[0]))).map(b => `${b.names?.[0] ?? H[b.hazard].id}(${b.p.map(v => v.toFixed(1))})`).join(' ')) }
  console.log(`\n== ${d} ${DANGER[d].says(level || DANGER[d].start)}  at`, st.at.map((a, i) => `${H[i].id} ${a?.toFixed(1) ?? '-'}`).join(', '), '\n   gone', st.gone.map(g => `${H[g].id}@${st.when[g].toFixed(1)}`).join(' '), ' fastest', worst.toFixed(1), 'ft/s, ms per second played', ((Date.now() - t0) / 24).toFixed(1))
  console.log(log.join('\n'))
}
