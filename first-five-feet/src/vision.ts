import type { Box, Kind } from '../shared/hazards.ts'
import type { DepthMap, Mask } from '../shared/scene.ts'
import type { Answer, Ask } from './vision.worker.ts'

let worker: Worker | null = null, next = 0
const waiting = new Map<number, { done: (a: Answer) => void; fail: (e: Error) => void }>()

function send(ask: Ask): Promise<Answer> {
  if (!worker) {
    worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (m: MessageEvent<{ id: number; answer?: Answer; error?: string }>) => {
      const w = waiting.get(m.data.id)
      waiting.delete(m.data.id)
      if (m.data.answer) w?.done(m.data.answer); else w?.fail(new Error(m.data.error))
    }
    worker.onerror = () => { for (const w of waiting.values()) w.fail(new Error('The vision models could not start.')); waiting.clear(); worker = null }
  }
  const id = next++
  return new Promise((done, fail) => { waiting.set(id, { done, fail }); worker!.postMessage({ id, ask }) })
}

export const readDepth = async (image: ImageData): Promise<DepthMap> => ((await send({ do: 'depth', image })) as { depth: DepthMap }).depth
export const outline = async (image: ImageData, photo: string, box: Box | null, at: [number, number] | null = null) => (await send({ do: 'outline', image, photo, box, at })) as { mask: Mask; box: Box }
export const nameIt = async (image: ImageData, box: Box) => ((await send({ do: 'name', image, box })) as { scores: { kind: Kind | 'none'; score: number }[] }).scores

/** A plain box, for when there is no better outline. */
export function boxMask(box: Box, aspect: number): Mask {
  const w = 480, h = Math.round(w * aspect), m = new Uint8Array(w * h)
  for (let y = Math.floor(box[1] * h); y < Math.min(h, box[3] * h); y++) m.fill(1, y * w + Math.floor(box[0] * w), y * w + Math.min(w, Math.ceil(box[2] * w)))
  return { w, h, m }
}
