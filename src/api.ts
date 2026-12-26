import type { Analysis, Building, Line, StreamEvent } from '../shared/types.ts'

async function failure(res: Response) {
  const body = await res.json().catch(() => null) as { message?: string } | null
  return new Error(body?.message ?? 'The server did not answer. Is it running?')
}

/** Retries for a few seconds, because the page can be up before the server is. */
async function request(url: string, init?: RequestInit): Promise<Response> {
  for (let tries = 0; ; tries++) {
    const res = await fetch(url, init).catch((e: Error) => { if (e.name === 'AbortError' || tries >= 8) throw e; return null })
    if (res && (res.status !== 502 || res.headers.get('content-type')?.includes('json') || tries >= 8)) return res
    await new Promise(r => setTimeout(r, 600))
  }
}

export async function health(): Promise<{ ai: boolean; provider?: string | null; transcribe?: boolean }> {
  const res = await request('/api/health')
  if (!res.ok) throw await failure(res)
  return res.json()
}

export async function transcribeCall(blob: Blob): Promise<string> {
  const mediaType = blob.type || 'audio/webm'
  const url = await new Promise<string>((ok, no) => {
    const r = new FileReader()
    r.onload = () => ok(r.result as string)
    r.onerror = () => no(new Error('Could not read recorded audio.'))
    r.readAsDataURL(blob)
  })
  const res = await fetch('/api/transcribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mediaType, data: url.slice(url.indexOf(',') + 1) }),
  })
  if (!res.ok) throw await failure(res)
  const data = await res.json() as { text: string }
  return data.text
}

/** Streams the analysis stage by stage and resolves with the finished plan. */
export async function analyzeCall(building: Building, lines: Line[], useAi: boolean, onEvent: (e: StreamEvent) => void, signal: AbortSignal): Promise<Analysis> {
  const res = await request('/api/analyze', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ building, lines, useAi }), signal,
  })
  if (!res.ok || !res.body) throw await failure(res)
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  let result: Analysis | null = null
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += value
    const rows = buffer.split('\n')
    buffer = rows.pop()!
    for (const row of rows) {
      const event = JSON.parse(row) as StreamEvent
      if (event.type === 'error') throw new Error(event.message)
      if (event.type === 'result') result = event.analysis
      onEvent(event)
    }
  }
  if (!result) throw new Error('The analysis stopped partway. Run it again.')
  return result
}

export async function readPlanImage(file: File): Promise<{ building: Building; unsure: string[]; problems: string[] }> {
  const url = await new Promise<string>((ok, no) => {
    const r = new FileReader()
    r.onload = () => ok(r.result as string)
    r.onerror = () => no(new Error('That file could not be opened.'))
    r.readAsDataURL(file)
  })
  const res = await fetch('/api/plan-image', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mediaType: file.type, data: url.slice(url.indexOf(',') + 1) }),
  })
  if (!res.ok) throw await failure(res)
  return res.json()
}
