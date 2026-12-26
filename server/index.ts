import { existsSync } from 'node:fs'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { fromSquare, GroqError, look } from './groq.ts'

const key = process.env.GROQ_API_KEY?.trim() ?? ''
const Input = z.object({ image: z.string().regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/), aspect: z.number().min(0.2).max(5) })

const app = new Hono()
app.get('/api/health', c => c.json({ reader: key !== '' }))
app.post('/api/look', bodyLimit({ maxSize: 6 * 1024 * 1024, onError: c => c.json({ message: 'That photo is too big.' }, 413) }), async c => {
  if (!key) return c.json({ message: 'No Groq key is set up, so flags have to be placed by hand.' }, 503)
  const input = Input.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return c.json({ message: 'Use a JPEG, PNG or WebP photo.' }, 400)
  try {
    return c.json(fromSquare(await look(input.data.image, key, c.req.raw.signal), input.data.aspect))
  } catch (e) {
    if (e instanceof GroqError) return c.json({ message: e.message, retryAfter: e.retryAfter }, e.status)
    console.error(e)
    return c.json({ message: 'The photo reader could not be reached.' }, 502)
  }
})
if (existsSync('dist')) app.use('*', serveStatic({ root: './dist' }))

const port = Number(process.env.API_PORT ?? 8788)
// This computer only, unless HOST says otherwise. Anyone who can reach it can spend the Groq quota.
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? '127.0.0.1' }, () => console.log(`First Five Feet on http://localhost:${port}, photo reader ${key ? 'on' : 'off (no GROQ_API_KEY)'}`))
