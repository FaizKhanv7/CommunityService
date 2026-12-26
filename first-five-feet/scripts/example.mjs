// Builds the bundled example: outlines from SlimSAM, plus a smaller depth map. Run: node scripts/example.mjs
import { SamModel, AutoProcessor, RawImage, env } from '@huggingface/transformers'
import { readFileSync, writeFileSync } from 'node:fs'
env.cacheDir = '.cache/models'
const id = 'Xenova/slimsam-77-uniform', W = 1440, H = 960
const img = await RawImage.read('public/example/house.jpg'); const k = img.width / W
const model = await SamModel.from_pretrained(id, { dtype: 'fp32' }), proc = await AutoProcessor.from_pretrained(id)
// [name, [x0,y0,x1,y1], extra foreground points], in 1440x960 photo coordinates
const wanted = [
  ['mulch', [95, 540, 1135, 668], [[500, 588], [900, 640], [300, 575], [1060, 630]]],
  ['firewood', [1140, 485, 1268, 622], [[1190, 560]]],
  ['shrub', [535, 432, 832, 597], [[680, 530]]],
  ['fence', [1183, 332, 1440, 614], [[1330, 450]]],
  ['needles', [20, 230, 1195, 322], [[900, 262], [700, 281], [400, 300], [1100, 243]]],
  ['shrub2', [212, 408, 440, 564], [[320, 480]]], ['shrub3', [848, 458, 1032, 610], [[935, 540]]],
]
const base = await proc(img); const emb = await model.get_image_embeddings(base)
const out = {}
for (const [name, b, pts] of wanted) {
  // SAM's box prompt is two points labelled 2 and 3
  const p = [[b[0], b[1]], [b[2], b[3]], ...pts], labels = [2, 3, ...pts.map(() => 1)]
  const inp = await proc(img, { input_points: [[p.map(q => q.map(v => v * k))]], input_labels: [[labels]] })
  const r = await model({ ...emb, input_points: inp.input_points, input_labels: inp.input_labels })
  const m = (await proc.post_process_masks(r.pred_masks, inp.original_sizes, inp.reshaped_input_sizes))[0]
  const s = [...r.iou_scores.data], best = s.indexOf(Math.max(...s)); const [, , h, w] = m.dims
  let n = 0; const g = new Uint8Array(720 * 480)
  for (let y = 0; y < 480; y++) for (let x = 0; x < 720; x++) { const v = m.data[best * w * h + Math.floor((y + .5) * h / 480) * w + Math.floor((x + .5) * w / 720)]; if (v) { g[y * 720 + x] = 1; n++ } }
  out[name] = g; console.log(name, 'iou', s.map(v => v.toFixed(2)).join('/'), 'area', (n / 3456).toFixed(1) + '%')
}
const cols = { mulch: [255, 80, 0], firewood: [255, 255, 0], shrub: [0, 255, 0], shrub2: [0, 200, 120], shrub3: [0, 120, 255], fence: [200, 0, 255], needles: [255, 0, 120] }
const small = await img.resize(720, 480); const px = small.data, c = small.channels
for (const [n, g] of Object.entries(out)) g.forEach((v, i) => { if (v) for (let j = 0; j < 3; j++) px[i * c + j] = px[i * c + j] * .4 + cols[n][j] * .6 })
await small.save('.cache/masks.png')
const depth = new Uint16Array(readFileSync('public/example/depth.bin').buffer.slice(0)); const [w0, h0] = depth
if (w0 > 720) { const d = new Uint16Array(4 + 720 * 480); d[0] = 720; d[1] = 480; for (let y = 0; y < 480; y++) for (let x = 0; x < 720; x++) d[4 + y * 720 + x] = depth[4 + Math.floor((y + .5) * h0 / 480) * w0 + Math.floor((x + .5) * w0 / 720)]; writeFileSync('public/example/depth.bin', Buffer.from(d.buffer)) }
writeFileSync('.cache/masks.json', JSON.stringify(Object.fromEntries(Object.entries(out).map(([n, g]) => { const runs = []; let cur = 0, len = 0; for (const v of g) { if (v === cur) len++; else { runs.push(len); cur = v; len = 1 } } runs.push(len); return [n, runs] }))))
