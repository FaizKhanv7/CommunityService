/** Runs the vision models in the browser, off the main thread. Photos never leave the page from here. */
import { AutoProcessor, CLIPVisionModelWithProjection, env, pipeline, RawImage, SamModel, type DepthEstimationPipeline } from '@huggingface/transformers'
import labels from '../shared/labels.json'
import type { Box, Kind } from '../shared/hazards.ts'

env.allowLocalModels = false

export type Ask =
  | { do: 'depth'; image: ImageData }
  | { do: 'outline'; image: ImageData; photo: string; box: Box | null; at: [number, number] | null }
  | { do: 'name'; image: ImageData; box: Box }
export type Answer =
  | { depth: { w: number; h: number; d: Float32Array } }
  | { mask: { w: number; h: number; m: Uint8Array }; box: Box }
  | { scores: { kind: Kind | 'none'; score: number }[] }

const once = <T>(make: () => Promise<T>) => { let p: Promise<T> | null = null; return () => (p ??= make().catch(e => { p = null; throw e })) }
const gpu = once(async () => {
  const a = await (navigator as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu?.requestAdapter().catch(() => null)
  return a?.features.has('shader-f16') ?? false
})
const depthModel = once(async () => await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', (await gpu()) ? { device: 'webgpu', dtype: 'fp16' } : { dtype: 'q8' }) as DepthEstimationPipeline)
const sam = once(async () => ({ model: await SamModel.from_pretrained('Xenova/slimsam-77-uniform', { dtype: 'q8' }) as SamModel, proc: await AutoProcessor.from_pretrained('Xenova/slimsam-77-uniform') }))
const clip = once(async () => ({ model: await CLIPVisionModelWithProjection.from_pretrained(labels.model, { dtype: 'q8' }), proc: await AutoProcessor.from_pretrained(labels.model) }))

const raw = (i: ImageData) => new RawImage(new Uint8ClampedArray(i.data), i.width, i.height, 4).rgb()

async function depth(image: ImageData): Promise<Answer> {
  const out = await (await depthModel())(raw(image))
  const t = (Array.isArray(out) ? out[0] : out).predicted_depth
  const [h, w] = t.dims.slice(-2), W = Math.min(640, w), H = Math.round(W * h / w), d = new Float32Array(W * H), src = t.data as Float32Array
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = src[Math.floor((y + 0.5) * h / H) * w + Math.floor((x + 0.5) * w / W)]
  return { depth: { w: W, h: H, d } }
}

let embedded: { photo: string; emb: Record<string, unknown> } | null = null

async function outline(image: ImageData, photo: string, box: Box | null, at: [number, number] | null): Promise<Answer> {
  const { model, proc } = await sam(), img = raw(image), { width: W, height: H } = image
  if (embedded?.photo !== photo) embedded = { photo, emb: await model.get_image_embeddings(await proc(img)) as Record<string, unknown> }
  // SAM takes a box as two points, labelled 2 and 3. Given only a box, this small version often outlines everything
  // around the thing instead of the thing, so it also gets a point to aim at, and we try a few.
  const corners = box ? [[box[0] * W, box[1] * H], [box[2] * W, box[3] * H]] : []
  const aims = at ? [at] : box ? [[0.5, 0.5], [0.5, 0.72], [0.3, 0.6]].map(([u, v]) => [box[0] + (box[2] - box[0]) * u, box[1] + (box[3] - box[1]) * v]) : []
  // The box is often drawn a little tight, so the outline may run a little past it.
  const px = box ? (box[2] - box[0]) * 0.14 : 0, py = box ? (box[3] - box[1]) * 0.14 : 0
  const w0 = 480, h0 = Math.round(w0 * H / W), options: { g: Uint8Array<ArrayBuffer>; score: number }[] = []
  for (const aim of aims) {
    const inp = await proc(img, { input_points: [[[...corners, [aim[0] * W, aim[1] * H]]]], input_labels: [[box ? [2, 3, 1] : [1]]] })
    const r = await model({ ...embedded.emb, input_points: inp.input_points, input_labels: inp.input_labels })
    const m = (await (proc as unknown as { post_process_masks(...a: unknown[]): Promise<{ dims: number[]; data: Uint8Array }[]> }).post_process_masks(r.pred_masks, inp.original_sizes, inp.reshaped_input_sizes))[0]
    const scores = [...r.iou_scores.data as Float32Array], [, , h, w] = m.dims
    scores.forEach((s, k) => {
      const g = new Uint8Array(w0 * h0); let n = 0, all = 0, room = 0
      for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) {
        const u = (x + 0.5) / w0, v = (y + 0.5) / h0, on = m.data[k * w * h + Math.floor(v * h) * w + Math.floor(u * w)], inside = !box || !(u < box[0] - px || u > box[2] + px || v < box[1] - py || v > box[3] + py)
        all += on; if (inside) { room++; if (on) { g[y * w0 + x] = 1; n++ } }
      }
      // A good outline stays inside the box and fills a fair part of it.
      if (n > w0 * h0 * 0.0004 && (box || n < w0 * h0 * 0.35)) options.push({ g, score: box ? s * n / all * Math.sqrt(n / room) : s })
    })
  }
  const g = options.sort((p, q) => q.score - p.score)[0]?.g ?? new Uint8Array(w0 * h0)
  whole(g, w0, h0)
  if (box) neat(g, w0, h0, Math.min(4, Math.floor(Math.min((box[2] - box[0]) * w0, (box[3] - box[1]) * h0) * 0.09)))
  const b: Box = [1, 1, 0, 0]
  g.forEach((v, i) => { if (v) { const x = (i % w0) / w0, y = Math.floor(i / w0) / h0; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x + 1 / w0); b[3] = Math.max(b[3], y + 1 / h0) } })
  return { mask: { w: w0, h: h0, m: g }, box: b }
}

/** Fills the holes in an outline, such as a label on a bin. */
function whole(g: Uint8Array, w: number, h: number) {
  const out = new Uint8Array(w * h), queue: number[] = []
  const see = (c: number) => { if (!g[c] && !out[c]) { out[c] = 1; queue.push(c) } }
  for (let x = 0; x < w; x++) { see(x); see((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { see(y * w); see(y * w + w - 1) }
  while (queue.length) { const c = queue.pop()!, x = c % w; if (x) see(c - 1); if (x < w - 1) see(c + 1); if (c >= w) see(c - w); if (c < w * (h - 1)) see(c + w) }
  for (let c = 0; c < w * h; c++) if (!out[c]) g[c] = 1
}

/** Rubs out thin strips that hang off an outline, such as a bit of the bed beside a shrub, and stray specks. */
function neat(g: Uint8Array, w: number, h: number, r: number) {
  if (r < 1) return
  const pass = (from: Uint8Array, want: number) => {
    // Shrinks or grows by r cells, along and then down.
    let a = from
    for (const step of [1, w]) { const b = a.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = y * w + x, at = step === 1 ? x : y, end = step === 1 ? w : h; for (let k = Math.max(-r, -at); k <= Math.min(r, end - 1 - at); k++) if (a[c + k * step] === want) { b[c] = want; break } } a = b }
    return a
  }
  const core = pass(pass(g, 0), 1), seen = new Uint8Array(w * h), parts: number[][] = []
  for (let c = 0; c < w * h; c++) if (core[c] && g[c] && !seen[c]) {
    const part = [c]; seen[c] = 1
    for (let i = 0; i < part.length; i++) { const q = part[i], x = q % w; for (const o of [x ? -1 : 0, x < w - 1 ? 1 : 0, q >= w ? -w : 0, q < w * (h - 1) ? w : 0]) if (o && core[q + o] && g[q + o] && !seen[q + o]) { seen[q + o] = 1; part.push(q + o) } }
    parts.push(part)
  }
  const most = Math.max(0, ...parts.map(p => p.length))
  if (most < 30) return
  g.fill(0)
  for (const p of parts) if (p.length > most * 0.2) for (const c of p) g[c] = 1
}

async function name(image: ImageData, box: Box): Promise<Answer> {
  const { model, proc } = await clip(), { width: W, height: H } = image
  const c = [box[0] * W, box[1] * H, box[2] * W, box[3] * H].map(Math.round)
  const crop = await raw(image).crop([Math.max(0, c[0]), Math.max(0, c[1]), Math.min(W - 1, Math.max(c[2], c[0] + 8)), Math.min(H - 1, Math.max(c[3], c[1] + 8))])
  const e = (await model(await proc(crop))).image_embeds.data as Float32Array, len = Math.hypot(...e)
  const s = labels.labels.map(l => Math.exp(100 * l.v.reduce((a, x, i) => a + x * e[i], 0) / len)), sum = s.reduce((a, b) => a + b, 0)
  const by = new Map<string, number>()
  labels.labels.forEach((l, i) => by.set(l.kind, (by.get(l.kind) ?? 0) + s[i] / sum))
  return { scores: [...by].map(([kind, score]) => ({ kind: kind as Kind | 'none', score })).sort((a, b) => b.score - a.score) }
}

let queue: Promise<unknown> = Promise.resolve()
self.onmessage = (m: MessageEvent<{ id: number; ask: Ask }>) => {
  const { id, ask } = m.data
  // One at a time: these are heavy, and running them together only makes each one slower.
  queue = queue.then(async () => {
    try {
      const answer = ask.do === 'depth' ? await depth(ask.image) : ask.do === 'outline' ? await outline(ask.image, ask.photo, ask.box, ask.at) : await name(ask.image, ask.box)
      self.postMessage({ id, answer })
    } catch (e) { self.postMessage({ id, error: (e as Error).message }) }
  })
}
