import { inThe, the } from './route.ts'
import type { Building, Fact, FactKind, Line } from './types.ts'

/**
 * Offline call reader. Keyword rules, no model. It only reports what it can quote, and it leaves a
 * location blank when the caller didn't give one.
 */

interface Place { roomId: string; openingId: string | null; index: number }

interface Person {
  key: string
  label: string
  gender: 'm' | 'f' | null
  role: 'none' | 'victim' | 'subject'
  roomId: string | null
  line: number
  quote: string
  inferred: boolean
  urgent: boolean
}

export interface ParseResult { facts: Fact[]; denials: string[] }

const HAZARDS: [FactKind, string, RegExp][] = [
  ['fire', 'Fire', /\b(?:fire(?! (?:truck|engine|department|exit|alarm|extinguisher|crew|door))|flames?|burning)\b/i],
  ['smoke', 'Smoke', /\bsmoke\b/i],
  ['gas', 'Gas smell', /\b(?:gas leak|leaking gas|gas smell|smell(?:s|ing|ed)? (?:of |like |some )?gas|propane|carbon monoxide|gas is (?:on|hissing|leaking))\b/i],
  ['electrical', 'Electrical hazard', /\b(?:spark(?:s|ing)?|live wires?|exposed wir(?:es|ing)|power line)\b/i],
  ['collapse', 'Collapse', /\b(?:collaps(?:ed|ing)|caved in|(?:ceiling|roof|wall|floor) (?:came|fell|is coming) (?:down|in)|gave way)\b/i],
]
const WEAPON = /\b(?:guns?|rifle|shotgun|pistol|handgun|knife|machete|axe|weapons?)\b/i
const ATTACK = /\b(?:gun ?shots?|shots?|shooting|gunfire|opened fire|stabb(?:ed|ing)|attack(?:ed|ing)|beating|choking)\b/i
const SELF_HARM = /\b(?:hurt|harm|kill|shoot|cut)(?:ing)? (?:him|her|them)sel(?:f|ves)\b|\bsuicid/i
const NOBODY = /\b(?:nobody|no one|no-one) (?:else )?(?:is |was )?(?:still )?(?:in|inside)\b|\beveryone(?:'s| is| got| made it) (?:is )?out\b/i
const OUTSIDE = /\b(?:outside|lawn|yard|driveway|across the street|next door|got out|made it out|my car|porch)\b/i
const STUCK = /\b(?:trapped|stuck|hiding|hid|can(?:'|no)t get out|locked in|still in(?:side)?|(?:is|are)n't answering|not answering|won't wake|went (?:back )?in(?:side)?|in there|barricaded in|coughing)\b/i
const URGENT = /\b(?:can(?:'|no)t (?:walk|move|breathe)|(?:is|are)n't (?:moving|breathing)|not (?:moving|breathing|responding)|unconscious|unresponsive|bleeding|injured|is hurt|been (?:shot|stabbed)|passed out|collapsed|on the (?:floor|ground)|use walkers?|wheelchair|coughing)\b/i
const UNSURE = /\b(?:not sure|don't know|might be|maybe|i think)\b/i

const RELATIONS: [RegExp, 'm' | 'f' | null][] = [
  [/\b(?:son|boy|brother|dad|father|husband|grandpa|grandfather|uncle|boyfriend|nephew)\b/i, 'm'],
  [/\b(?:daughter|girl|sister|mom|mum|mother|wife|grandma|grandmother|aunt|girlfriend|niece)\b/i, 'f'],
  [/\b(?:neighbou?r|roommate|coworker|teacher|student|staff|volunteer|senior|seniors|elderly|resident|residents|guest|guests|friend|baby|child|children|kids?|parents|tenant|patient|someone)\b/i, null],
]
const SUBJECT: [RegExp, 'm' | 'f' | null][] = [
  [/\bex-?(?:husband|boyfriend)\b|\bgunman\b|\b(?:a|the|this|some|another|armed) (?:man|guy)\b/i, 'm'],
  [/\bex-?(?:wife|girlfriend)\b|\b(?:a|the|this|some|another|armed) woman\b/i, 'f'],
  [/\b(?:intruder|shooter|burglar|attacker|suspect|robber|stranger)\b|\b(?:someone|somebody) (?:broke|is breaking|breaking) in\b/i, null],
]

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function placeTable(b: Building) {
  const rows: { word: string; roomId: string; openingId: string | null }[] = []
  for (const r of b.rooms) for (const w of [r.name, ...(r.aliases ?? [])]) rows.push({ word: w, roomId: r.id, openingId: null })
  for (const o of b.openings) {
    if (o.kind === 'open') continue
    for (const w of [o.name, ...(o.aliases ?? [])]) rows.push({ word: w, roomId: o.a, openingId: o.id })
  }
  return rows
    .sort((x, y) => y.word.length - x.word.length)
    .map(r => ({ ...r, re: new RegExp(`\\b${escape(r.word)}\\b`, 'gi') }))
}

function findPlaces(text: string, table: ReturnType<typeof placeTable>): Place[] {
  let left = text
  const found: Place[] = []
  for (const row of table) {
    left = left.replace(row.re, (m, index: number) => {
      found.push({ roomId: row.roomId, openingId: row.openingId, index })
      return '#'.repeat(m.length)
    })
  }
  return found.sort((a, b) => a.index - b.index)
}

/** True when the words just before a keyword rule it out ("no", "doesn't have a"). */
function negated(clause: string, index: number) {
  if (UNSURE.test(clause)) return false
  return /(?:\b(?:no|not|never|without)\b|n't\b)(?:\W+\w+){0,3}\W*$/i.test(clause.slice(0, index))
}

export function parseCall(b: Building, lines: Line[]): ParseResult {
  const table = placeTable(b)
  const roomName = (id: string) => b.rooms.find(r => r.id === id)!.name
  const facts = new Map<string, Fact>()
  const people: Person[] = []
  const denials: string[] = []

  const put = (kind: FactKind, key: string, label: string, place: Place | null, line: number, quote: string, inferred = false) => {
    const id = `${kind}:${key}`
    if (facts.has(id)) return
    facts.set(id, { id, kind, label, roomId: place?.roomId ?? null, openingId: place?.openingId ?? null, line, quote, inferred })
  }

  /** Moves the person to the top, so pronouns resolve to whoever was mentioned last. */
  const mention = (key: string, label: string, gender: Person['gender']) => {
    const at = people.findIndex(p => p.key === key)
    const person: Person = at >= 0
      ? people.splice(at, 1)[0]
      : { key, label, gender, role: 'none', roomId: null, line: -1, quote: '', inferred: false, urgent: false }
    people.push(person)
    return person
  }

  lines.forEach((ln, line) => {
    if (ln.speaker !== 'caller') return
    const text = ln.text.replace(/[\u2018\u2019]/g, "'")
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      const quote = sentence.trim()
      if (!quote) continue
      if (NOBODY.test(sentence)) put('clear', 'others', 'Caller says nobody else is inside', null, line, quote)

      const clauses = sentence.split(/,|;|\band\b|\bbut\b/i)
      const places = clauses.map(c => findPlaces(c, table))
      const busy = clauses.map(c =>
        HAZARDS.some(h => h[2].test(c)) || RELATIONS.some(r => r[0].test(c)) || SUBJECT.some(r => r[0].test(c)) || /\b(?:he|she|they)\b/i.test(c))

      /** The place in this clause, or in a neighbouring clause that has nothing else to say. */
      const placeFor = (i: number, index: number): Place | null => {
        const near = (list: Place[]) => list.length
          ? list.reduce((best, p) => Math.abs(p.index - index) < Math.abs(best.index - index) ? p : best)
          : null
        if (places[i].length) return near(places[i])
        for (const j of [i + 1, i - 1]) if (places[j]?.length && !busy[j]) return places[j][0]
        return null
      }

      clauses.forEach((clause, i) => {
        const selfHarm = SELF_HARM.test(clause)
        const pronoun = clause.match(/\b(he|she|they)(?=\b|')/i)?.[1].toLowerCase()
        const outside = OUTSIDE.test(clause)

        // People
        let person: Person | null = null
        const subjectHit = SUBJECT.find(s => s[0].test(clause))
        const callerHit = /\b(?:i'm|i am|we're|we are)\b/i.test(clause) && !outside
          && (places[i].length > 0 || STUCK.test(clause)) && !/\bcalling\b/i.test(clause)
        const relationHit = RELATIONS.find(r => r[0].test(clause))
        if (subjectHit) {
          person = mention('subject', cap(clause.match(subjectHit[0])![0].replace(/^(?:a|the|this|some|another) /i, '')), subjectHit[1])
          person.role = 'subject'
        } else if (callerHit) {
          const group = clause.match(/\bwith (.*?\b(?:kids|children|people|students|others|baby|son|daughter))\b/i)?.[1]
          person = mention('caller', group ? `Caller and ${group.replace(/^(?:the|my) /i, '')}` : 'Caller', null)
          person.role = 'victim'
        } else if (relationHit && !outside) {
          const word = clause.match(relationHit[0])![0].toLowerCase()
          person = mention(word, word === 'staff' ? 'Staff member' : cap(word), relationHit[1])
        } else if (pronoun && !outside) {
          const gender = pronoun === 'he' ? 'm' : pronoun === 'she' ? 'f' : null
          const match = [...people].reverse().find(p => p.key !== 'caller' && (!gender || !p.gender || p.gender === gender))
          if (match) {
            person = mention(match.key, match.label, match.gender)
            person.gender ??= gender
          }
        }

        const weapon = clause.match(WEAPON)
        const attack = selfHarm ? null : clause.match(ATTACK)
        const armed = weapon && !negated(clause, weapon.index!)

        if (person) {
          const holds = armed && /\b(?:has|have|got|with|holding|carrying|waving|grabbed)\b|'s got/i.test(clause)
          const barricaded = /\bbarricaded (?:him|her|them)sel/i.test(clause)
          if (person.role === 'none' && (holds || selfHarm || barricaded)) person.role = 'subject'
          const place = places[i].find(p => !p.openingId) ?? null
          const cue = STUCK.test(clause) || URGENT.test(clause)
          if (person.role === 'none' && (place || cue)) person.role = 'victim'
          if (place) {
            person.roomId = place.roomId
            person.inferred = (!relationHit && !subjectHit && !callerHit) || UNSURE.test(clause)
          }
          if (place || cue || person.line < 0) { person.line = line; person.quote = quote }
          if (URGENT.test(clause) && person.role !== 'subject') person.urgent = true
        }

        // Hazards
        for (const [kind, label, re] of HAZARDS) {
          const hit = clause.match(re)
          if (!hit) continue
          if (kind === 'collapse' && person) continue
          if (negated(clause, hit.index!)) { denials.push(quote); continue }
          const place = placeFor(i, hit.index!)
          put(kind, place?.roomId ?? 'unlocated', place ? `${label} ${place.openingId ? `near ${the(roomName(place.roomId))}` : inThe(roomName(place.roomId))}` : `${label}, location not given`,
            place, line, quote, !!place?.openingId || UNSURE.test(clause))
        }
        if (weapon) {
          if (armed) put('weapon', weapon[0].toLowerCase(), cap(weapon[0].toLowerCase()), null, line, quote)
          else denials.push(quote)
        }
        if (attack) {
          if (negated(clause, attack.index!)) denials.push(quote)
          else {
            const place = placeFor(i, attack.index!)
            put('attack', 'violence', place ? `Violence reported ${inThe(roomName(place.roomId))}` : 'Violence reported', place, line, quote)
          }
        }
        if (selfHarm) put('selfharm', 'risk', 'Threatened to harm themselves', null, line, quote)

        // Doors. The latest word on a door wins.
        const door = places[i].find(p => p.openingId)
        const status: [FactKind, string, RegExp][] = [
          ['unlocked', 'open', /\b(?:unlocked|(?:is|are|was) (?:wide )?open|propped open)\b/i],
          ['locked', 'locked', /\blocked\b/i],
          ['blocked', 'blocked', /\b(?:blocked|jammed|chained|boarded up)\b/i],
        ]
        for (const [kind, word, re] of status) {
          const hit = clause.match(re)
          const place = door ?? (kind === 'blocked' ? places[i][0] : undefined)
          if (!hit || !place || negated(clause, hit.index!)) continue
          const key = place.openingId ?? place.roomId
          for (const k of ['unlocked', 'locked', 'blocked']) facts.delete(`${k}:${key}`)
          const name = place.openingId ? b.openings.find(o => o.id === place.openingId)!.name : cap(roomName(place.roomId))
          put(kind, key, `${name} ${word}`, place, line, quote)
          break
        }
      })
    }
  })

  for (const p of people) {
    if (p.role === 'none') continue
    const where = p.roomId ? `, ${roomName(p.roomId).toLowerCase()}` : ', location not given'
    const id = `${p.role}:${p.key}`
    facts.set(id, {
      id, kind: p.role, label: p.label + where, roomId: p.roomId, openingId: null,
      line: p.line, quote: p.quote, inferred: p.inferred, ...(p.role === 'victim' ? { urgent: p.urgent } : {}),
    })
  }
  // Someone placed inside after "nobody else is in there" overrides it.
  const clear = facts.get('clear:others')
  if (clear && people.some(p => p.role === 'victim' && p.line > clear.line)) facts.delete('clear:others')
  // A located report makes the vague one redundant.
  for (const [kind] of HAZARDS) {
    if ([...facts.values()].some(f => f.kind === kind && f.roomId)) facts.delete(`${kind}:unlocated`)
  }
  return { facts: [...facts.values()].sort((a, c) => a.line - c.line), denials: [...new Set(denials)] }
}
