import { describe, expect, it } from 'vitest'
import { BUILDINGS } from '../shared/buildings.ts'
import { analyze, groundedLine, plan } from '../shared/engine.ts'
import { parseCall } from '../shared/parse.ts'
import { conditionsFrom } from '../shared/route.ts'
import { SCENARIOS } from '../shared/scenarios.ts'
import type { Line } from '../shared/types.ts'
import { checkBuilding } from '../shared/validate.ts'

const building = (id: string) => BUILDINGS.find(b => b.id === id)!
const say = (...text: string[]): Line[] => text.map(t => ({ speaker: 'caller', text: t }))
const read = (b: string, ...text: string[]) => parseCall(building(b), say(...text))
const at = (id: string, updates: number) => {
  const s = SCENARIOS.find(x => x.id === id)!
  const lines = s.updates.slice(0, updates).flat()
  const { facts, denials } = parseCall(building(s.buildingId), lines)
  return plan(building(s.buildingId), lines, facts, denials)
}
const ids = (a: { facts: { id: string }[] }) => a.facts.map(f => f.id)
const room = (a: { facts: { id: string; roomId: string | null }[] }, id: string) => a.facts.find(f => f.id === id)?.roomId

describe('buildings', () => {
  it.each(BUILDINGS)('$name is a valid plan', b => expect(checkBuilding(b)).toEqual([]))
  it('catches a broken plan', () => {
    const b = structuredClone(building('house'))
    b.openings[0].at = [99, 99]
    b.rooms[0].w = 20
    expect(checkBuilding(b).length).toBeGreaterThan(1)
  })
})

describe('reading the call', () => {
  it('ignores what the dispatcher asks', () => {
    expect(parseCall(building('house'), [{ speaker: 'dispatch', text: 'Is there a fire in the kitchen?' }]).facts).toEqual([])
  })
  it('records a denial instead of a hazard', () => {
    const r = read('house', "There's no fire.", "He doesn't have a gun.", "I don't smell gas.")
    expect(r.facts).toEqual([])
    expect(r.denials).toHaveLength(3)
  })
  it('keeps a hazard the caller is unsure about', () => {
    expect(ids(read('house', "I'm not sure if there's a fire in the garage."))).toContain('fire:garage')
  })
  it('does not borrow a location from another clause', () => {
    const r = read('house', "My son is trapped and there's a fire in the kitchen.")
    expect(room(r, 'victim:son')).toBeNull()
    expect(room(r, 'fire:kitchen')).toBe('kitchen')
  })
  it('leaves an ambiguous bedroom blank', () => {
    expect(room(read('house', 'My daughter is stuck in the bedroom.'), 'victim:daughter')).toBeNull()
  })
  it('treats a person who collapsed as a patient, not a structural collapse', () => {
    const r = read('house', 'My dad collapsed in the garage.')
    expect(ids(r)).toEqual(['victim:dad'])
    expect(r.facts[0].urgent).toBe(true)
  })
  it('does not count people who are outside', () => {
    expect(ids(read('house', "I'm outside with my son."))).toEqual([])
  })
  it('follows pronouns to the right person', () => {
    const r = read('house', 'An intruder is in the garage.', 'My sister is hiding in the office.', "He's in the kitchen now.", 'She is bleeding.')
    expect(room(r, 'subject:subject')).toBe('kitchen')
    expect(room(r, 'victim:sister')).toBe('office')
    expect(r.facts.find(f => f.id === 'victim:sister')?.urgent).toBe(true)
  })
  it('lets the latest word on a door win', () => {
    const r = read('house', 'The front door is locked.', 'Wait, the front door is open.')
    expect(ids(r)).toEqual(['unlocked:front'])
  })
  it('does not read fire trucks or fire exits as fire', () => {
    expect(read('house', 'Is the fire truck coming?', 'We used the fire exit.').facts).toEqual([])
  })
  it('quotes the transcript exactly in every scenario', () => {
    for (const s of SCENARIOS) for (const f of at(s.id, 3).facts) expect(s.updates.flat()[f.line].text).toContain(f.quote)
  })
})

describe('scenarios', () => {
  it('house fire', () => {
    const a = at('house-fire', 1)
    expect(ids(a).sort()).toEqual(['fire:kitchen', 'smoke:hall', 'victim:son'])
    expect(a.decision.code).toBe('stage')
    expect(a.entries[0].openingId).toBe('win-back')
    const b = at('house-fire', 3)
    expect(ids(b)).toEqual(expect.arrayContaining(['smoke:landing', 'victim:mother', 'collapse:dining', 'locked:front']))
    expect(b.targets.map(t => t.roomId)).toEqual(['living', 'back-bed'])
    // Both people stay in the plan, not only the first.
    const actions = b.briefing.filter(l => l.section === 'action').flatMap(l => l.sources)
    expect(actions).toEqual(expect.arrayContaining(['victim:mother', 'victim:son']))
  })
  it('barricade: contain, follow the move, then hand it to the commander', () => {
    const a = at('barricade', 1)
    expect(a.decision.code).toBe('contain')
    expect(room(a, 'subject:subject')).toBe('front-bed')
    expect(ids(a)).toEqual(expect.arrayContaining(['weapon:gun', 'selfharm:risk', 'clear:others']))
    expect(ids(a).some(i => i.startsWith('victim') || i.startsWith('attack'))).toBe(false)
    // Never a climb through a window onto an armed person when a door will do.
    expect(building('bungalow').openings.find(o => o.id === a.entries[0].openingId)?.kind).toBe('door')
    const b = at('barricade', 2)
    expect(room(b, 'subject:subject')).toBe('kitchen')
    expect(b.entries.find(e => e.openingId === 'back')?.blockedBy).toBe('Reported blocked')
    const c = at('barricade', 3)
    expect(c.decision.code).toBe('undetermined')
    expect(room(c, 'victim:brother')).toBe('living')
    expect(ids(c)).not.toContain('clear:others')
  })
  it('gas: stage even with someone down', () => {
    const a = at('gas-welfare', 1)
    expect(ids(a).sort()).toEqual(['gas:kitchen', 'victim:neighbor'])
    expect(room(a, 'victim:neighbor')).toBe('living')
    expect(a.decision.code).toBe('stage')
    expect(a.decision.dissent.join()).toContain('People inside')
    expect(ids(at('gas-welfare', 3))).toEqual(expect.arrayContaining(['electrical:utility', 'locked:front', 'unlocked:back']))
  })
  it('food drive: finds seniors and volunteer and routes around blocked delivery door', () => {
    const a = at('food-drive', 1)
    expect(a.decision.code).toBe('stage')
    expect(room(a, 'victim:seniors')).toBe('reading')
    expect(a.entries[0]?.route).not.toBeNull()
    const b = at('food-drive', 3)
    expect(room(b, 'victim:volunteer')).toBe('class-1')
    expect(b.entries.find(e => e.openingId === 'delivery')?.blockedBy).toBe('Reported blocked')
  })
  it('active threat: go in, by a way that avoids the threat', () => {
    const a = at('active-threat', 1)
    expect(a.decision.code).toBe('enter')
    expect(a.targetRoomId).toBe('gym')
    // A door onto the shooting must never read as hazard-free.
    for (const e of a.entries) expect(e.route!.concerns.length).toBeGreaterThan(0)
    expect(a.briefing.some(l => l.sources.includes('victim:caller') && l.section === 'action' && l.text.includes('Classroom 2 window'.toLowerCase()))).toBe(true)
    expect(a.facts.find(f => f.id === 'victim:caller')?.label).toContain('twelve kids')
    const b = at('active-threat', 2)
    expect(room(b, 'subject:subject')).toBe('corridor')
    expect(room(b, 'victim:staff')).toBe('office')
    const c = at('active-threat', 3)
    expect(room(c, 'subject:subject')).toBe('lobby')
    expect(c.targetRoomId).toBe('lobby')
    expect(c.entries.find(e => e.openingId === 'east')?.route).toBeNull()
  })
})

describe('routes', () => {
  it('never cross fire, collapse or a blocked opening unless the target is there', () => {
    for (const s of SCENARIOS) for (let n = 1; n <= 3; n++) {
      const base = at(s.id, n)
      const c = conditionsFrom(base.facts)
      for (const t of base.targets) {
        const a = plan(base.building, base.lines, base.facts, [], t.factId)
        for (const { route } of [...a.entries, ...a.exits]) {
          if (!route) continue
          for (const r of route.rooms) if (r !== t.roomId) expect(c.impassable.has(r)).toBe(false)
          for (const st of route.steps) expect(c.blockedOpenings.has(st.openingId!)).toBe(false)
        }
      }
    }
  })
  it('end outside on the way out and in the target room on the way in', () => {
    const a = at('house-fire', 1)
    expect(a.entries[0].route!.rooms.at(-1)).toBe('back-bed')
    expect(a.exits[0].route!.steps.at(-1)!.roomId).toBe('outside')
  })
  it('say nothing when nobody has a known location', () => {
    const lines = say('Please hurry, something is wrong.')
    const { facts } = parseCall(building('house'), lines)
    const a = plan(building('house'), lines, facts, [])
    expect(a.decision.code).toBe('undetermined')
    expect(a.entries).toEqual([])
  })
})

describe('grounding', () => {
  const a = at('house-fire', 1)
  const line = (text: string, sources: string[]) => ({ section: 'action' as const, text, sources })
  it('accepts every template line in every scenario', () => {
    for (const s of SCENARIOS) for (let n = 1; n <= 3; n++) {
      const x = at(s.id, n)
      for (const l of x.briefing) expect(groundedLine(x.building, x.facts, l), l.text).toBe(true)
    }
  })
  it('rejects uncited lines, made-up sources and rooms that do not exist', () => {
    expect(groundedLine(a.building, a.facts, line('Go in', []))).toBe(false)
    expect(groundedLine(a.building, a.facts, line('Go in', ['fire:attic']))).toBe(false)
    expect(groundedLine(a.building, a.facts, line('Use the basement', ['plan']))).toBe(false)
  })
  it('falls back to rules when the model fails', async () => {
    const boom = async () => { throw new Error('offline') }
    const r = await analyze(a.building, a.lines, () => {}, { parse: boom, brief: boom })
    expect(r.facts).toEqual(a.facts)
    expect(r.ai.note).toContain('offline')
  })
})
