import { isExterior, lower, openingById, roomById, the, threatRoom } from './route.ts'
import type { Assessment, BriefingLine, Building, Decision, EntryOption, Fact } from './types.ts'

/**
 * Four fixed viewpoints and the rules that combine them. These are simplified training rules, not
 * any agency's policy. Have the partner agency review this file before real trainees use it.
 */

const ids = (facts: Fact[]) => facts.map(f => f.id)

export function assess(b: Building, facts: Fact[], best: EntryOption | null, hasTarget: boolean): Assessment[] {
  const of = (...kinds: Fact['kind'][]) => facts.filter(f => kinds.includes(f.kind))
  const victims = of('victim')
  const subject = of('subject')
  const weapon = of('weapon')
  const attack = of('attack')
  const lethalAir = of('fire', 'smoke', 'gas', 'collapse')
  const electrical = of('electrical')
  const route = best?.route ?? null

  const threat: Assessment = { agent: 'threat', name: 'Threat', position: 'go', confidence: 0.5, headline: 'No threat from a person reported', reasons: [] }
  if (attack.length) {
    threat.position = 'go'
    threat.confidence = victims.length ? 0.9 : 0.7
    threat.headline = 'Violence is happening now'
    threat.reasons.push({ text: 'People inside are at risk every minute it continues.', facts: ids([...attack, ...victims]) })
  } else if (subject.length) {
    threat.position = victims.length ? 'hold' : 'no-go'
    threat.confidence = weapon.length ? 0.9 : 0.65
    threat.headline = victims.length ? 'Someone else is inside with the subject' : 'Nobody else is known to be at risk'
    threat.reasons.push({
      text: victims.length ? 'Going in could trigger the harm you are trying to prevent.' : 'Time and distance are on your side. Going in removes both.',
      facts: ids([...subject, ...weapon, ...victims]),
    })
    const harm = of('selfharm')
    if (harm.length) threat.reasons.push({ text: 'This is a crisis call as much as a weapons call.', facts: ids(harm) })
  } else {
    threat.reasons.push({ text: "The caller hasn't mentioned one. That doesn't rule it out.", facts: [] })
  }

  const hazard: Assessment = { agent: 'hazard', name: 'Fire and hazards', position: 'go', confidence: 0.5, headline: 'No fire, gas or structural hazard reported', reasons: [] }
  if (lethalAir.length) {
    const rooms = new Set(lethalAir.map(f => f.roomId))
    const gas = of('gas').length > 0
    const clean = route && !route.rooms.some(r => rooms.has(r)) && !gas
    hazard.position = clean ? 'hold' : 'no-go'
    hazard.confidence = clean ? 0.6 : 0.9
    hazard.headline = clean ? 'The best route avoids the hazards, for now' : 'Not safe without breathing gear'
    if (gas) hazard.headline = 'Gas can ignite from a light switch or a radio'
    hazard.reasons.push({ text: clean ? 'Conditions can change faster than the caller can report them.' : 'Patrol units have no air supply or heat protection.', facts: ids(lethalAir) })
  }
  if (electrical.length) {
    if (hazard.position === 'go') Object.assign(hazard, { position: 'hold', confidence: 0.6, headline: 'Possible live electricity' })
    hazard.reasons.push({ text: of('gas').length ? 'A spark with gas in the air is an explosion risk.' : 'Get the power cut before anyone goes near it.', facts: ids([...electrical, ...of('gas')]) })
  }

  const access: Assessment = { agent: 'access', name: 'Access', position: 'unknown', confidence: 0.4, headline: 'No location to plan a route to', reasons: [] }
  if (hasTarget && route) {
    const entry = openingById(b, route.entryId)!
    access.position = route.concerns.length ? 'hold' : 'go'
    access.confidence = route.concerns.length ? 0.6 : 0.8
    access.headline = route.concerns.length ? `The ${lower(entry.name)} is the best of a bad set` : `Clear route from the ${lower(entry.name)}`
    access.reasons.push({ text: route.concerns.length ? `${route.concerns.join('. ')}.` : `${route.distance} ft, with no reported hazard on the way.`, facts: ['plan'] })
  } else if (hasTarget) {
    Object.assign(access, { position: 'no-go', confidence: 0.85, headline: 'Every route is cut off' })
    access.reasons.push({ text: 'No door or window leads there without crossing fire, collapse or a blocked way.', facts: ['plan'] })
  }

  const people: Assessment = { agent: 'people', name: 'People inside', position: 'unknown', confidence: 0.4, headline: "It isn't known if anyone is inside", reasons: [] }
  const urgent = victims.filter(v => v.urgent)
  if (victims.length) {
    people.position = 'go'
    people.confidence = urgent.length ? 0.85 : 0.65
    people.headline = urgent.length ? `${urgent.length === 1 ? 'Someone is' : `${urgent.length} people are`} hurt or can't move` : `${victims.length === 1 ? 'Someone' : 'People'} inside can't get out alone`
    people.reasons.push({ text: `${victims.map(v => v.label).join('. ')}.`, facts: ids(victims) })
  } else if (of('clear').length) {
    Object.assign(people, { position: 'no-go', confidence: 0.75, headline: 'Nobody to rescue, as far as the caller knows' })
    people.reasons.push({ text: 'With nobody else inside there is no rescue to rush for.', facts: ids(of('clear')) })
  }
  return [threat, hazard, access, people]
}

export function decide(facts: Fact[], assessments: Assessment[], route: boolean): Decision {
  const has = (...kinds: Fact['kind'][]) => facts.some(f => kinds.includes(f.kind))
  const attack = has('attack')
  const lethalAir = has('fire', 'smoke', 'gas', 'collapse')
  const victims = has('victim')
  let d: Omit<Decision, 'dissent'>
  if (attack && !lethalAir && (route || !victims)) {
    d = { code: 'enter', title: 'Go in now', reason: 'Violence is ongoing. Waiting for more units costs more than it saves.' }
  } else if (attack) {
    d = { code: 'undetermined', title: 'Commander to decide', reason: 'Violence is ongoing, but the way in is not safe or not open. These rules can\'t weigh that for you.' }
  } else if (lethalAir) {
    d = { code: 'stage', title: 'Hold for the fire crew', reason: victims ? 'Someone needs help, but going in without breathing gear makes more casualties. Have the route ready to hand over.' : 'Keep people back and hand over what you know.' }
  } else if (has('subject') && victims) {
    d = { code: 'undetermined', title: 'Commander to decide', reason: 'Someone else is inside with the subject. Talking and going in both carry real risk.' }
  } else if (has('subject')) {
    d = { code: 'contain', title: 'Contain and negotiate', reason: 'No one else is known to be in danger. Hold the outside and give talking time to work.' }
  } else if (victims && route) {
    d = { code: 'enter', title: 'Go in now', reason: 'Someone needs help and no hazard has been reported on the way.' }
  } else {
    d = { code: 'undetermined', title: 'Commander to decide', reason: "There isn't enough in the call to support going in or staying out." }
  }
  const against = d.code === 'enter' ? ['hold', 'no-go'] : d.code === 'undetermined' ? [] : ['go']
  const dissent = assessments
    .filter(a => against.includes(a.position) && a.confidence >= 0.6)
    .map(a => `${a.name}: ${lower(a.headline)}`)
  return { ...d, dissent }
}

export function questionsFor(b: Building, facts: Fact[]): string[] {
  const has = (k: Fact['kind']) => facts.some(f => f.kind === k)
  const q: string[] = []
  if (has('victim') && has('clear')) q.push('You said nobody else is inside. Is someone still in there?')
  for (const f of facts) {
    if (f.roomId) continue
    if (f.kind === 'victim') q.push(`Which room is the ${lower(f.label.split(',')[0])} in?`)
    if (f.kind === 'subject' && !threatRoom(facts)) q.push('Where in the building is the subject now?')
    if (f.kind === 'fire' || f.kind === 'smoke' || f.kind === 'gas') q.push(`Where exactly is the ${f.kind === 'gas' ? 'gas smell strongest' : f.kind}?`)
  }
  if (!has('victim') && !has('clear')) q.push('Is anyone still inside? How many?')
  if ((has('subject') || has('attack')) && !has('weapon')) q.push('Does the person have a weapon, or access to one?')
  if (has('attack')) q.push('Is it one attacker or more? What are they wearing?')
  if (has('fire') || has('gas')) q.push('Are there oxygen tanks, propane or other fuel in the building?')
  if (has('subject') && !has('attack')) q.push('Who do they trust? Who should not be put on the phone?')
  if (facts.some(f => f.kind === 'victim' && !f.urgent && f.id !== 'victim:caller')) q.push('Can they walk, hear you and follow instructions?')
  if (!facts.some(f => ['locked', 'unlocked', 'blocked'].includes(f.kind))) q.push(`Is the ${lower(b.openings.find(isExterior)?.name ?? 'front door')} locked?`)
  q.push('Any dogs or other animals inside?')
  return q.slice(0, 5)
}

export function resourcesFor(facts: Fact[], best: EntryOption | null): string[] {
  const has = (...k: Fact['kind'][]) => facts.some(f => k.includes(f.kind))
  const out: string[] = []
  if (has('fire', 'smoke', 'gas', 'collapse')) out.push('Fire and rescue')
  if (has('victim', 'attack', 'selfharm')) out.push('Ambulance')
  if (has('gas')) out.push('Gas shutoff')
  if (has('electrical')) out.push('Power shutoff')
  if (best?.route?.concerns.includes('Needs a ladder')) out.push('Ladder')
  if (has('subject') && !has('attack')) out.push('Crisis negotiator')
  if (has('weapon', 'attack')) out.push('More units for the perimeter')
  return out
}

/** The best way in to one person, and the best way back out. */
export interface PersonPlan { fact: Fact; best: EntryOption | null; exit: EntryOption | null }

export function writeBriefing(b: Building, facts: Fact[], decision: Decision, people: PersonPlan[], resources: string[]): BriefingLine[] {
  const out: BriefingLine[] = []
  const order: Fact['kind'][] = ['attack', 'fire', 'gas', 'subject', 'weapon', 'victim', 'smoke', 'collapse', 'electrical', 'selfharm', 'clear']
  for (const kind of order) for (const f of facts.filter(x => x.kind === kind)) {
    out.push({ section: 'situation', text: `${f.label}${f.urgent ? ', hurt or can\'t move' : ''}${f.inferred ? ' (worked out from context)' : ''}`, sources: [f.id] })
  }

  const basis = ids(facts.filter(f => ['attack', 'fire', 'gas', 'smoke', 'collapse', 'subject', 'victim', 'clear'].includes(f.kind)))
  out.push({ section: 'action', text: `${decision.title}. ${decision.reason}`, sources: basis.length ? basis : ['plan'] })
  if (resources.length) out.push({ section: 'action', text: `Request: ${resources.map((r, i) => (i ? lower(r) : r)).join(', ')}`, sources: basis.length ? basis : ['plan'] })

  const threat = threatRoom(facts)
  if (decision.code === 'contain' && threat) {
    const doors = b.openings.filter(o => isExterior(o) && (o.kind !== 'window' || o.a === threat)).map(o => lower(o.name))
    out.push({ section: 'action', text: `Cover the ways out: ${doors.join(', ')}`, sources: ['plan', ...ids(facts.filter(f => f.kind === 'subject'))] })
  }
  people.forEach(({ fact, best, exit }, i) => {
    const who = lower(fact.label.split(',')[0])
    if (!best?.route) {
      out.push({ section: 'watch', text: `No usable way in to the ${who}`, sources: ['plan', fact.id] })
      return
    }
    const entry = `the ${lower(openingById(b, best.openingId)!.name)}`
    const room = the(roomById(b, best.route.targetRoomId)!.name)
    const lead = i > 0 ? (fact.kind === 'victim' ? `Then for the ${who}, use` : 'Then use')
      : decision.code === 'enter' ? 'Enter by' : decision.code === 'stage' ? 'Give the fire crew' : 'If it comes to going in, use'
    const out1 = exit?.route && fact.kind === 'victim'
      ? exit.openingId === best.openingId ? '. Same way out' : `. Way out: the ${lower(openingById(b, exit.openingId)!.name)}` : ''
    out.push({ section: 'action', text: `${lead} ${entry} to reach ${room}, ${best.route.distance} ft inside${out1}`, sources: ['plan', fact.id] })
    for (const c of best.route.concerns) out.push({ section: 'watch', text: c, sources: ['plan'] })
  })
  for (const f of facts.filter(x => x.kind === 'locked' || x.kind === 'blocked')) out.push({ section: 'watch', text: f.label, sources: [f.id] })
  const seen = new Set<string>()
  return out.filter(l => !seen.has(l.text) && seen.add(l.text))
}
