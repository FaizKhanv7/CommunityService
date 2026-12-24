import { expect, it } from 'vitest'
import { verifyFacts } from '../server/ai.ts'
import { BUILDINGS } from '../shared/buildings.ts'
import type { Line } from '../shared/types.ts'

const lines: Line[] = [
  { speaker: 'dispatch', text: 'Is there a fire in the garage?' },
  { speaker: 'caller', text: "No, it's in the kitchen. My son\u2019s upstairs." },
]
const fact = { kind: 'fire' as const, who_or_what: 'Fire', room_id: 'kitchen', opening_id: null, line: 1, quote: "it's in the kitchen", inferred: false, urgent: false }

it('keeps model facts that quote the caller, and drops the rest', () => {
  const r = verifyFacts(BUILDINGS[0], lines, {
    facts: [
      fact,
      { ...fact, kind: 'gas', quote: 'I smell gas' },
      { ...fact, room_id: 'garage', line: 0, quote: 'Is there a fire in the garage?' },
      { ...fact, kind: 'victim', who_or_what: 'Son', room_id: 'attic', line: 0, quote: "My son's upstairs" },
    ],
    denials: ['There is no gas'],
  })
  expect(r.facts.map(f => [f.id, f.roomId, f.line])).toEqual([['fire:kitchen', 'kitchen', 1], ['victim:son', null, 1]])
  expect(r.dropped).toBe(3)
})
