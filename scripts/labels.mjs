// Turns the label sentences into vectors once, so the browser only downloads the picture half of CLIP.
// node scripts/labels.mjs <model> [write]
import { AutoTokenizer, CLIPTextModelWithProjection, CLIPVisionModelWithProjection, AutoProcessor, RawImage, env } from '@huggingface/transformers'
import { writeFileSync } from 'node:fs'
env.cacheDir = '.cache/models'
const id = process.argv[2], t0 = Date.now()
const L = {
  mulch: ['bark mulch on the ground', 'wood chips in a garden bed', 'reddish brown bark mulch under bushes'],
  needles: ['dry pine needles in a roof gutter', 'dead leaves piled along the edge of a roof', 'pine needles on roof shingles'],
  firewood: ['a stack of firewood', 'split logs piled up', 'a pile of cut wood against a wall'],
  shrub: ['a green bush', 'a shrub next to a house', 'a hedge'],
  fence: ['a wooden fence', 'wood fence boards', 'a wooden gate'],
  tree: ['tree branches hanging over a roof', 'a tree', 'a pine tree'],
  vent: ['an attic vent', 'a metal vent on a wall', 'a crawl space vent grille'],
  furniture: ['outdoor furniture with cushions', 'a wicker chair on a porch', 'a door mat'],
  deck: ['a wooden deck', 'wooden porch steps', 'deck boards'],
  bins: ['a plastic trash bin', 'recycling carts by a wall', 'cardboard boxes'],
  pots: ['a plant in a clay pot', 'potted plants by a door', 'a flower pot on a porch'],
  leaves: ['dry leaves on the ground', 'a pile of dead leaves', 'tall dry grass by a wall'],
  none: ['a stucco wall', 'a brick wall', 'siding on a house', 'a window', 'a door', 'a concrete path', 'a green lawn', 'a dry lawn', 'gravel', 'bare dirt', 'roof shingles', 'the sky', 'a parked car', 'a metal fence', 'stone pavers'],
}
const tok = await AutoTokenizer.from_pretrained(id), text = await CLIPTextModelWithProjection.from_pretrained(id, { dtype: 'q8' })
const flat = Object.entries(L).flatMap(([k, v]) => v.map(s => [k, s]))
const { text_embeds } = await text(tok(flat.map(([, s]) => `a photo of ${s}`), { padding: true, truncation: true }))
const D = text_embeds.dims[1], norm = v => { const n = Math.hypot(...v); return v.map(x => x / n) }
const vecs = flat.map((_, i) => norm([...text_embeds.data.slice(i * D, i * D + D)]))
const vis = await CLIPVisionModelWithProjection.from_pretrained(id, { dtype: process.argv[4] ?? 'q8' }), proc = await AutoProcessor.from_pretrained(id)
const img = await RawImage.read('public/example/house.jpg'), k = img.width / 1440
for (const [n, b] of Object.entries({ mulch: [420, 575, 640, 660], mulchwide: [95, 540, 1135, 668], needles: [860, 232, 960, 275], needleswide: [20, 230, 1195, 322], firewood: [1140, 485, 1250, 622], shrub: [535, 435, 830, 595], fence: [1185, 332, 1440, 612], WALL: [870, 310, 1130, 450], PATH: [400, 610, 800, 670], LAWN: [200, 720, 900, 940], ROOF: [600, 215, 900, 250] })) {
  const c = await img.crop(b.map(v => Math.round(v * k))); const t = Date.now()
  const { image_embeds } = await vis(await proc(c)); const e = norm([...image_embeds.data])
  const s = vecs.map(v => Math.exp(100 * v.reduce((a, x, i) => a + x * e[i], 0))), sum = s.reduce((a, b) => a + b)
  const by = {}; flat.forEach(([k, name], i) => { by[k === 'none' ? '-' + name : k] = Math.max(by[k === 'none' ? '-' + name : k] ?? 0, s[i] / sum) })
  console.log(n.padEnd(12), `${Date.now() - t}ms`, Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => `${x[0]} ${x[1].toFixed(2)}`).join(' | '))
}
if (process.argv[3] === 'write') writeFileSync('shared/labels.json', JSON.stringify({ model: id, labels: flat.map(([kind, text], i) => ({ kind, text, v: vecs[i].map(x => +x.toFixed(4)) })) }))
console.log('total', Date.now() - t0)
