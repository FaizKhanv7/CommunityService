import { assess, decide, questionsFor, resourcesFor, writeBriefing } from './assess.ts'
import { parseCall } from './parse.ts'
import { rankEntries, roomById, threatRoom } from './route.ts'
import type { Analysis, BriefingLine, Building, Fact, Line, StageId, StreamEvent } from './types.ts'

/** The optional model hooks. The server passes these in; without them everything runs on rules. */
export interface AiHooks {
  parse(b: Building, lines: Line[]): Promise<{ facts: Fact[]; denials: string[]; dropped: number }>
  brief(a: Analysis): Promise<{ lines: BriefingLine[]; dropped: number }>
}

export function findTargets(facts: Fact[]): Analysis['targets'] {
  const located = facts.filter(f => f.kind === 'victim' && f.roomId)
  const targets = [...located.filter(f => f.urgent), ...located.filter(f => !f.urgent)]
    .map(f => ({ factId: f.id, roomId: f.roomId!, label: f.label }))
  const subject = facts.find(f => f.kind === 'subject')
  const room = threatRoom(facts)
  const attack = facts.find(f => f.kind === 'attack')
  if (attack && room) {
    // Ongoing violence comes first: stopping it protects everyone else inside.
    targets.unshift({ factId: subject?.roomId ? subject.id : attack.id, roomId: room, label: 'Where the violence is' })
  } else if (subject && room) {
    targets.push({ factId: subject.id, roomId: room, label: `${subject.label.split(',')[0]} (contingency only)` })
  }
  return targets
}

/** Everything after the call has been read. Pure, so the client can re-plan for another target instantly. */
export function plan(building: Building, lines: Line[], facts: Fact[], denials: string[], targetFactId?: string | null): Analysis {
  const targets = findTargets(facts)
  const target = targets.find(t => t.factId === targetFactId) ?? targets[0] ?? null
  // The contingency only gets a briefing line when it's the only thing to plan for, or was asked for.
  const planned = targets.filter(t => t === target || !t.label.includes('contingency'))
  const people = [...planned].sort((p, q) => Number(q === target) - Number(p === target)).map(t => ({
    fact: facts.find(f => f.id === t.factId)!,
    best: rankEntries(building, facts, t.roomId).find(e => e.route) ?? null,
    exit: rankEntries(building, facts, t.roomId, true).find(e => e.route) ?? null,
  }))
  const entries = target ? rankEntries(building, facts, target.roomId) : []
  const exits = target ? rankEntries(building, facts, target.roomId, true) : []
  const best = entries.find(e => e.route) ?? null
  const assessments = assess(building, facts, best, !!target)
  const decision = decide(facts, assessments, !!best)
  const resources = resourcesFor(facts, best)
  return {
    building, lines, facts, denials, targets, targetRoomId: target?.roomId ?? null, entries, exits, assessments, decision,
    briefing: writeBriefing(building, facts, decision, people, resources),
    questions: questionsFor(building, facts),
    resources,
    ai: { parse: false, briefing: false, dropped: 0, note: null },
  }
}

const ROOM_WORDS = /\b(?:basement|cellar|attic|loft|garage|kitchen|dining room|living room|laundry|office|bathroom|landing|hallway|corridor|lobby|gym|classroom(?: \d+)?|reading room|utility room|(?:back|front|main|small|master|guest) bedroom)\b/gi

/** A briefing line survives only if it cites something real and names only rooms that exist here or in the call. */
export function groundedLine(b: Building, facts: Fact[], line: BriefingLine): boolean {
  if (!line.sources.length) return false
  if (!line.sources.every(s => s === 'plan' || facts.some(f => f.id === s))) return false
  const known = [...b.rooms.flatMap(r => [r.name, ...(r.aliases ?? [])]), ...b.openings.map(o => o.name), ...facts.map(f => f.quote)].join(' | ').toLowerCase()
  return (line.text.match(ROOM_WORDS) ?? []).every(w => known.includes(w.toLowerCase()))
}

export async function analyze(
  building: Building, lines: Line[], emit: (e: StreamEvent) => void | Promise<void>, ai: AiHooks | null,
): Promise<Analysis> {
  const run = async <T>(stage: StageId, work: () => T | Promise<T>, detail: (v: T) => string): Promise<T> => {
    await emit({ type: 'stage', stage, status: 'running' })
    const t = performance.now()
    const value = await work()
    await emit({ type: 'stage', stage, status: 'done', ms: Math.round(performance.now() - t), detail: detail(value) })
    return value
  }
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
  const notes: string[] = []
  const used = { parse: false, briefing: false, dropped: 0 }

  const read = await run('read', async () => {
    if (ai) {
      try {
        const r = await ai.parse(building, lines)
        used.parse = true
        used.dropped += r.dropped
        return r
      } catch (e) {
        notes.push(`The AI could not read the call (${e instanceof Error ? e.message : 'unknown error'}). Used the built-in rules.`)
      }
    }
    return parseCall(building, lines)
  }, r => count(r.facts.length, 'report'))

  await run('map', () => building.rooms.filter(r => roomById(building, r.id)), r => count(r.length, 'room'))
  const analysis = await run('route', () => plan(building, lines, read.facts, read.denials),
    a => `${a.entries.filter(e => e.route).length} of ${a.entries.length} entries usable`)
  await run('assess', () => analysis.assessments, () => analysis.decision.title)
  await run('brief', async () => {
    if (ai) {
      try {
        const r = await ai.brief(analysis)
        if (r.lines.length < 3) throw new Error('too few usable lines')
        analysis.briefing = r.lines
        used.briefing = true
        used.dropped += r.dropped
      } catch (e) {
        notes.push(`The AI could not write the briefing (${e instanceof Error ? e.message : 'unknown error'}). Used the template.`)
      }
    }
    return analysis.briefing
  }, b => count(b.length, 'line'))
  analysis.ai = { ...used, note: notes.join(' ') || null }
  await emit({ type: 'result', analysis })
  return analysis
}
