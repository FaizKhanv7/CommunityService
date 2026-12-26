import { existsSync } from 'node:fs'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { stream } from 'hono/streaming'
import { z } from 'zod'
import { analyze } from '../shared/engine.ts'
import type { Building, StreamEvent } from '../shared/types.ts'
import { checkBuilding } from '../shared/validate.ts'
import { canTranscribe, connect, hooks, provider, readPlan, transcribeAudio } from './ai.ts'

const num = z.number().finite().min(-1000).max(1000)
const id = z.string().min(1).max(60)
const text = z.string().max(120)
const BuildingInput = z.object({
  id, name: text, address: text, summary: z.string().max(300),
  rooms: z.array(z.object({ id, name: text, floor: z.number().int().min(0).max(6), x: num, y: num, w: num, d: num, aliases: z.array(text).max(12).optional() })).min(1).max(60),
  openings: z.array(z.object({
    id, name: text, a: id, b: id, kind: z.enum(['door', 'open', 'window', 'stairs']), at: z.tuple([num, num]), width: num, aliases: z.array(text).max(12).optional(),
  })).max(150),
})
const AnalyzeInput = z.object({
  building: BuildingInput,
  lines: z.array(z.object({ speaker: z.enum(['caller', 'dispatch']), text: z.string().max(2000) })).min(1).max(200),
  useAi: z.boolean(),
})
const ImageInput = z.object({ mediaType: z.enum(['image/png', 'image/jpeg', 'image/webp']), data: z.string().min(100) })
const AudioInput = z.object({ mediaType: z.string().min(3).max(60), data: z.string().min(100) })

// Checked in the background so the server answers straight away.
const ai = connect()
const app = new Hono()
app.use('/api/*', bodyLimit({ maxSize: 8 * 1024 * 1024, onError: c => c.json({ message: 'That file is too big. Keep it under 5 MB.' }, 413) }))

app.get('/api/health', async c => c.json({ ai: await ai, provider: provider(), transcribe: canTranscribe() }))

app.post('/api/analyze', async c => {
  const input = AnalyzeInput.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return c.json({ message: 'The call or floor plan is not in a readable format.' }, 400)
  const building = input.data.building as Building
  const problems = checkBuilding(building)
  if (problems.length) return c.json({ message: `This floor plan can't be used: ${problems[0]}` }, 400)
  const aiReady = await ai
  c.header('Content-Type', 'application/x-ndjson')
  return stream(c, async s => {
    const emit = async (e: StreamEvent) => { await s.write(`${JSON.stringify(e)}\n`) }
    try {
      await analyze(building, input.data.lines, emit, input.data.useAi && aiReady ? hooks : null)
    } catch (e) {
      console.error(e)
      await emit({ type: 'error', message: 'The analysis stopped partway. Run it again.' })
    }
  })
})

app.post('/api/plan-image', async c => {
  if (!(await ai)) return c.json({ message: 'Reading a floor plan image needs AI credentials. See the README.' }, 503)
  const input = ImageInput.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return c.json({ message: 'Use a PNG, JPEG or WebP image.' }, 400)
  try {
    return c.json(await readPlan(input.data.mediaType, input.data.data))
  } catch (e) {
    console.error(e)
    return c.json({ message: "The floor plan couldn't be read. Try a cleaner image with labelled rooms." }, 502)
  }
})

app.post('/api/transcribe', async c => {
  await ai
  if (!canTranscribe()) return c.json({ message: 'Voice transcription needs GROQ_API_KEY in .env.' }, 503)
  const input = AudioInput.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return c.json({ message: 'The audio clip could not be read.' }, 400)
  try {
    return c.json({ text: await transcribeAudio(input.data.mediaType, input.data.data) })
  } catch (e) {
    console.error(e)
    return c.json({ message: 'Voice transcription failed. Try speaking again or type the call.' }, 502)
  }
})

if (existsSync('dist')) app.use('*', serveStatic({ root: './dist' }))

const port = Number(process.env.API_PORT ?? 8787)
// Local only on purpose: there is no sign-in, so this shouldn't be reachable from the network.
serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => {
  console.log(`Threshold server on http://127.0.0.1:${port}`)
  void ai.then(on => console.log(`AI ${on ? `on (${provider()})` : 'off, using built-in rules'}`))
})
