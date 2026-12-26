/** One photo of one side of a house, and everything found in it. */
import { cameraFrom, footingOf, paintedLine, toPhoto, type P2, type Wall } from '../shared/geometry.ts'
import { EXAMPLE_HAZARDS, EXAMPLE_WALL, unpackDepth, unpackMasks } from '../shared/example.ts'
import { tally } from '../shared/embers.ts'
import { HAZARDS, type Hazard, type Kind } from '../shared/hazards.ts'
import { buildScene, type DepthMap, type Mask, type Scene } from '../shared/scene.ts'
import { boxMask, nameIt, outline, readDepth } from './vision.ts'

export const SIDES = ['Front', 'Left', 'Back', 'Right'] as const

/** One stage of reading a photo, with what it actually found and how long it took. */
export interface Step { name: string; note: string; state: 'waiting' | 'now' | 'done' | 'off' }
const STEPS = ['Find what burns', 'Measure distance', 'Trace the shapes', 'Get a second opinion', 'Blow the embers']

export interface Side {
  id: string
  name: string
  src: string
  aspect: number
  image: ImageData | null
  wall: Wall
  /** True until a person or the reader has placed the wall. */
  wallGuessed: boolean
  hazards: Hazard[]
  masks: Record<string, Mask>
  depth: DepthMap | null
  /** What is still being worked on, or null when it is finished. */
  busy: string | null
  note: string | null
  /** Empty for the example, which was prepared ahead of time. */
  steps: Step[]
}

const GUESS: Wall = { topLeft: [0.12, 0.35], topRight: [0.88, 0.35], bottomRight: [0.88, 0.65], bottomLeft: [0.12, 0.65], cornerLeft: false, cornerRight: false }

export async function exampleSide(): Promise<Side> {
  const [depth, masks] = await Promise.all([fetch('/example/depth.bin').then(r => r.arrayBuffer()), fetch('/example/masks.json').then(r => r.json())])
  return { id: 'example', name: 'Front', src: '/example/house.jpg', aspect: 2 / 3, image: null, wall: EXAMPLE_WALL, wallGuessed: false, hazards: EXAMPLE_HAZARDS, masks: unpackMasks(masks), depth: unpackDepth(depth), busy: null, note: null, steps: [] }
}

async function shrink(source: Blob | string, max: number) {
  const blob = typeof source === 'string' ? await fetch(source).then(r => r.blob()) : source
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return { canvas: c, image: g.getImageData(0, 0, c.width, c.height) }
}

export async function imageOf(s: Side): Promise<ImageData> { return s.image ?? (await shrink(s.src, 1280)).image }

export async function newSide(file: File, name: string): Promise<{ side: Side; upload: string }> {
  const { canvas, image } = await shrink(file, 1600)
  const blob = await new Promise<Blob>((done, fail) => canvas.toBlob(b => b ? done(b) : fail(new Error('This photo could not be read.')), 'image/jpeg', 0.9))
  const small = await shrink(blob, 1280)
  // The photo reader gets a square, so it can't mix up the two directions. The server undoes this.
  const square = document.createElement('canvas'), g = square.getContext('2d')!
  square.width = square.height = Math.max(small.canvas.width, small.canvas.height)
  g.fillStyle = '#808080'; g.fillRect(0, 0, square.width, square.height); g.drawImage(small.canvas, 0, 0)
  return {
    side: { id: crypto.randomUUID(), name, src: URL.createObjectURL(blob), aspect: image.height / image.width, image: small.image, wall: GUESS, wallGuessed: true, hazards: [], masks: {}, depth: null, busy: 'Measuring the photo', note: null, steps: STEPS.map(name => ({ name, note: '', state: 'waiting' })) },
    upload: square.toDataURL('image/jpeg', 0.85),
  }
}

/** Needles sit in a thin strip that the outline model mistakes for the whole roof, so those keep their box. */
const keepsBox = (k: Kind) => k === 'needles' || k === 'leaves'

export async function outlineOf(s: Side, h: Hazard): Promise<Mask> {
  if (keepsBox(h.kind)) return boxMask(h.box, s.aspect)
  try {
    const { mask } = await outline(await imageOf(s), s.id, h.box)
    return mask.m.some(Boolean) ? mask : boxMask(h.box, s.aspect)
  } catch { return boxMask(h.box, s.aspect) }
}

/** The second model names what is in the box without being told what the first one said. */
export async function secondOpinion(s: Side, h: Hazard): Promise<Hazard['check']> {
  try {
    const scores = await nameIt(await imageOf(s), h.box), mine = scores.find(x => x.kind === h.kind)?.score ?? 0
    return mine >= 0.3 || scores.filter(x => x.kind !== 'none')[0]?.kind === h.kind && mine >= 0.12 ? 'agrees' : 'unsure'
  } catch { return 'none' }
}

type Found = { isHouse: boolean; wall: Wall | null; items: { kind: Kind; box: Hazard['box'] }[] }

/** Works through a new photo, reporting each step as it finishes. */
export async function study(start: Side, upload: string, reader: boolean, report: (change: (s: Side) => Side) => void) {
  let side = start
  const say = (change: (s: Side) => Side) => { side = change(side); report(change) }
  const step = (i: number, state: Step['state'], note = '') => say(s => ({ ...s, steps: s.steps.map((x, k) => k === i ? { ...x, state, note } : x) }))
  const took = (from: number) => `${((performance.now() - from) / 1000).toFixed(1)} s`
  const ask = async (): Promise<Found | string> => {
    if (!reader) return 'Photo reading is off, so place the flags yourself.'
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fetch('/api/look', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: upload, aspect: side.aspect }) }), j = await r.json()
        if (r.ok) return j as Found
        // The free tier reads two or three photos a minute, so wait for the next slot.
        if (r.status !== 429 || attempt >= 3 || j.retryAfter > 90) return `${j.message} Place the flags yourself, or try the photo again later.`
        step(0, 'now', `Free limit reached. Trying again in ${j.retryAfter} s`)
        say(s => ({ ...s, busy: `Waiting ${j.retryAfter} seconds for the photo reader` }))
        await new Promise(done => setTimeout(done, j.retryAfter * 1000))
        say(s => ({ ...s, busy: 'Looking for things that burn' }))
      } catch { return 'The photo reader could not be reached. Place the flags yourself.' }
    }
  }
  say(s => ({ ...s, busy: reader ? 'Looking for things that burn' : 'Measuring the photo' }))
  const began = performance.now()
  step(0, reader ? 'now' : 'off', reader ? 'Qwen, on Groq' : 'Needs a Groq key'); step(1, 'now', 'In your browser. The first photo is slowest')
  const looking = ask()
  const depth = readDepth(side.image!).then(d => { step(1, 'done', `Depth for ${(d.w * d.h).toLocaleString()} points in ${took(began)}`); return d }, () => { step(1, 'off', "Couldn't run here"); return null })

  const found = await looking
  if (typeof found === 'string') { say(s => ({ ...s, note: found })); if (reader) step(0, 'off', 'No answer from Groq') }
  else {
    const hazards: Hazard[] = found.items.map((i, n) => ({ id: `${side.id}-${n}`, kind: i.kind, box: i.box, pin: [(i.box[0] + i.box[2]) / 2, i.box[1] + (i.box[3] - i.box[1]) * (i.kind === 'mulch' || i.kind === 'leaves' ? 0.75 : 0.35)], from: 'groq', check: 'waiting' }))
    say(s => ({ ...s, hazards, wall: found.wall ?? s.wall, wallGuessed: !found.wall, note: !found.isHouse ? "This doesn't look like the outside of a house." : hazards.length ? null : 'No hazards found in this photo. Add a flag if you can see one.' }))
  }
  if (typeof found !== 'string') step(0, 'done', `${side.hazards.length} found in ${took(began)}`)
  say(s => ({ ...s, busy: 'Working out distances' }))
  const map = await depth
  say(s => ({ ...s, depth: map, busy: side.hazards.length ? 'Checking each flag' : null }))
  // The depth step can say more once we know which wall it was measuring.
  const footing = !side.wallGuessed && map && footingOf(cameraFrom(side.wall, side.aspect), side.wall)
  if (footing) step(1, 'done', `The wall is about ${Math.round((footing.a[1] + footing.b[1]) / 2)} ft away`)
  const all = side.hazards
  if (all.length) {
    const t = performance.now()
    for (const [i, h] of all.entries()) { step(2, 'now', `${i} of ${all.length}`); const mask = await outlineOf(side, h); say(s => ({ ...s, masks: { ...s.masks, [h.id]: mask } })) }
    step(2, 'done', `${all.length} outlined in ${took(t)}`)
    for (const [i, h] of all.entries()) { step(3, 'now', `${i} of ${all.length}`); const check = await secondOpinion(side, h); say(s => ({ ...s, hazards: s.hazards.map(x => x.id === h.id ? { ...x, check } : x) })) }
    const sure = side.hazards.filter(h => h.check === 'agrees').length
    step(3, 'done', sure === all.length ? 'Agrees on all of them' : `Agrees on ${sure} of ${all.length}`)
  } else { step(2, 'off', 'Runs when you add a flag'); step(3, 'off', 'Runs when you add a flag') }
  const scene = side.hazards.length && !side.wallGuessed ? sceneOf(side) : null
  if (scene) {
    step(4, 'now', '20,000 embers'); await new Promise(r => setTimeout(r, 60))
    const kinds = side.hazards.map(h => h.kind), t = tally(scene, kinds), sum = (k: Kind) => t.reduce((n, x, i) => n + (kinds[i] === k ? x.lit : 0), 0), top = [...kinds].sort((a, b) => sum(b) - sum(a))[0]
    step(4, 'done', `${HAZARDS[top].noun} lit most often`)
    // Leave the finished list up long enough to read.
    await new Promise(r => setTimeout(r, 2200))
  } else step(4, 'off', 'Runs when you see the fixes')
  say(s => ({ ...s, busy: null }))
}

export const sceneOf = (s: Side): Scene | null => buildScene(s.depth, s.wall, s.aspect, s.hazards.map(h => s.masks[h.id] ?? boxMask(h.box, s.aspect)))

/** "5 ft", as strokes on the ground: across, then towards the house. Stretched when drawn, the way road lettering is. */
export const FIVE_FT: P2[][] = [
  [[1.2, 2.6], [0.2, 2.6], [0.1, 1.6], [0.7, 1.75], [1.2, 1.4], [1.25, 0.8], [0.8, 0.2], [0, 0.4]],
  [[3.2, 2.4], [2.9, 2.6], [2.5, 2.3], [2.4, 1.6], [2.4, 0.1]], [[1.9, 1.5], [3.0, 1.5]],
  [[4.0, 2.3], [4.0, 0.6], [4.2, 0.2], [4.6, 0.3]], [[3.5, 1.5], [4.6, 1.5]],
]

export interface Paint { pieces: { d: string; x: number }[]; text: { d: string; width: number }[]; specks: { x: number; y: number; r: number }[] }

/** The five-foot line as drawable shapes, in a space 1000 wide, hidden wherever something stands in front of it. */
export function paintFor(s: Side, scene: Scene | null, withText: boolean): Paint | null {
  const cam = cameraFrom(s.wall, s.aspect), footing = footingOf(cam, s.wall)
  if (!footing) return null
  let seed = 7
  const roll = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const px = (p: P2): P2 => [p[0] * 1000, p[1] * 1000 * s.aspect]
  // The line lies on the ground, so anything upright drawn over it must be standing in front of it.
  const upright = s.hazards.filter(h => h.kind !== 'mulch' && h.kind !== 'leaves').flatMap(h => s.masks[h.id] ?? [])
  const hidden = (p: P2, Z: number) => p[0] >= 0 && p[0] < 1 && p[1] >= 0 && p[1] < 1 && (upright.some(m => m.m[Math.floor(p[1] * m.h) * m.w + Math.floor(p[0] * m.w)] === 1)
    || (scene !== null && scene.Z[Math.floor(p[1] * scene.h) * scene.w + Math.floor(p[0] * scene.w)] < Z * 0.97))
  const pieces: Paint['pieces'] = [], specks: Paint['specks'] = []
  for (const { quad, Z, mid } of paintedLine(cam, footing)) {
    // Seen only through a crack between two boards, it would be a stray speck.
    if (Z > 90 || hidden(mid, Z) || (hidden([mid[0] - 0.006, mid[1]], Z) && hidden([mid[0] + 0.006, mid[1]], Z))) continue
    const q = quad.map(px), wob = () => (roll() - 0.5) * 0.7
    pieces.push({ x: mid[0], d: `M${q.map(p => `${p[0].toFixed(1)} ${(p[1] + wob()).toFixed(1)}`).join('L')}Z` })
    const m = px(mid), r = 24 / Z
    for (let k = 0; k < 3; k++) specks.push({ x: m[0] + (roll() - 0.5) * 9, y: m[1] + (roll() + roll() - 1) * r * 6, r: 0.25 + roll() * r * 0.5 })
  }
  const text: Paint['text'] = []
  if (withText) {
    // Set square to the viewer, just outside the line, so it reads from where the photo was taken.
    const mid = footing.length * 0.42, X = footing.a[0] + footing.along[0] * mid + footing.out[0] * 6.2, Z = footing.a[1] + footing.along[1] * mid + footing.out[1] * 6.2
    for (const stroke of FIVE_FT) {
      const pts = stroke.map(([u, v]) => [X + (u - 2.3) * 1.15, Z - 1.6 - (2.6 - v) * 2.3] as P2)
      if (pts.some(p => p[1] < 4)) return { pieces, text: [], specks }
      text.push({ width: cam.f * 1000 * 0.24 / pts[0][1], d: `M${pts.map(p => px(toPhoto(cam, [p[0], 0, p[1]])).map(v => v.toFixed(1)).join(' ')).join('L')}` })
    }
  }
  return { pieces, text, specks }
}
