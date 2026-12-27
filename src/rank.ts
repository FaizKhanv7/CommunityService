/** Scores everything found, for each danger and for all of them together. */
import { breaks, DANGER, DANGERS, score, type Danger } from '../shared/dangers.ts'
import { tally } from '../shared/embers.ts'
import type { Hazard } from '../shared/hazards.ts'
import type { Scene } from '../shared/scene.ts'
import { sizeOf } from '../shared/storm.ts'

export type Rates = Record<Danger, number[]>

/**
 * How bad each hazard is in each danger, 0 to 1. Fire is its share of the embers that took hold, next to the worst one.
 * Everything else is how soon it gives way: a bin that floats in four inches scores higher than a deck that needs thirty.
 */
export function rate(scene: Scene, hazards: Hazard[]): Rates {
  const kinds = hazards.map(h => h.kind), lit = tally(scene, kinds).map(t => t.lit), most = Math.max(1, ...lit), sizes = hazards.map((_, i) => sizeOf(scene, i)?.size ?? null)
  return Object.fromEntries(DANGERS.map(d => [d, d === 'fire' ? lit.map(v => v / most) : kinds.map((k, i) => { const at = sizes[i] && breaks(k, d, sizes[i]); return score(at !== null && at <= DANGER[d].max ? at : null, d) })])) as Rates
}

export interface Job { hazard: Hazard; ids: string[]; side: number; points: number; share: number; helps: Danger[] }

/** Ranks the jobs on every side of the house. Three shrubs along one wall are one job. */
export function rank(sides: { hazards: Hazard[]; rates: Rates | null }[], only: Danger | 'all'): Job[] {
  const dangers: readonly Danger[] = only === 'all' ? DANGERS : [only]
  const jobs = sides.flatMap(({ hazards, rates }, side) => !rates ? [] : [...new Set(hazards.map(h => h.kind))].map(kind => {
    const mine = hazards.map((h, i) => ({ h, i })).filter(x => x.h.kind === kind), worst = (d: Danger) => Math.max(...mine.map(x => rates[d][x.i]))
    const each = mine.map(x => dangers.reduce<number>((n, d) => n + rates[d][x.i], 0)), top = mine[each.indexOf(Math.max(...each))]
    return { hazard: top.h, ids: [top.h.id, ...mine.filter(x => x !== top).map(x => x.h.id)], side, points: dangers.reduce<number>((n, d) => n + worst(d), 0), share: 0, helps: DANGERS.filter(d => worst(d) >= 0.05) }
  })).filter(j => j.points >= 0.005).sort((a, b) => b.points - a.points)
  for (const j of jobs) j.share = j.points / jobs[0].points
  return jobs
}
