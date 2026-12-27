/**
 * Everything besides fire: what each thing by the wall does in a flood, high wind, an earthquake, snow or heavy rain.
 *
 * Each thing gives way at some level: so many inches of water, so many miles an hour. The levels come from
 * its measured size and a typical weight for that kind of thing. They are estimates for ranking what to fix.
 */
import { HAZARDS, type Kind } from './hazards.ts'

export const DANGERS = ['fire', 'flood', 'wind', 'quake', 'snow', 'rain'] as const
export type Danger = (typeof DANGERS)[number]
export type Storms = Exclude<Danger, 'fire'>

export interface DangerInfo {
  name: string
  /** The top of the slider, and where it starts. */
  max: number; start: number; step: number
  /** What the slider says. */
  says: (level: number) => string
  /** While it plays, before anything has given way. */
  title: string
  /** When every fix is in and nothing has given way. */
  calm: string
  /** The button that opens the replay. */
  watch: string
}

/** Words for shaking, from the scale the US Geological Survey uses on its ShakeMaps. */
const shaking = (pct: number) => pct < 9 ? 'Light' : pct < 18 ? 'Strong' : pct < 34 ? 'Very strong' : pct < 65 ? 'Severe' : 'Violent'
const inches = (v: number) => `${v} ${v === 1 ? 'inch' : 'inches'}`

export const DANGER: Record<Danger, DangerInfo> = {
  fire: { name: 'Fire', max: 80, start: 40, step: 1, says: v => `Wind ${v} mph`, title: 'Embers are landing', calm: 'Nothing has caught', watch: 'Watch the embers' },
  flood: { name: 'Flood', max: 36, start: 18, step: 1, says: v => `${inches(v)} of water`, title: 'The water is rising', calm: 'Nothing floated off', watch: 'Watch the water rise' },
  wind: { name: 'Wind', max: 110, start: 65, step: 1, says: v => `Gusts of ${v} mph`, title: 'The wind is picking up', calm: 'Nothing blew away', watch: 'Watch the wind' },
  quake: { name: 'Earthquake', max: 100, start: 60, step: 1, says: v => `${shaking(v)} shaking, ${(v / 100).toFixed(2)} g`, title: 'The ground is shaking', calm: 'Nothing fell over', watch: 'Watch it shake' },
  snow: { name: 'Snow', max: 24, start: 12, step: 1, says: v => `${inches(v)} of snow`, title: 'The snow is building up', calm: 'The house is ready for it', watch: 'Watch it snow' },
  rain: { name: 'Heavy rain', max: 6, start: 3, step: 0.5, says: v => `${inches(v)} an hour`, title: 'The rain is getting heavier', calm: 'The water drains away', watch: 'Watch it rain' },
}

/** In feet: along the wall, out from it, how tall, and how high its underside sits. */
export interface Size { w: number; d: number; h: number; base: number; /** Pounds, when we know better than the usual weight. */ lbs?: number }

const hold = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Typical weights, in pounds. A part-full bin, a light chair, a pot of damp soil. */
export function weigh(kind: Kind, { w, d, h, lbs }: Size): number {
  if (lbs) return lbs
  const box = w * d * h
  switch (kind) {
    case 'bins': return hold(box * 3.2, 5, 90)
    case 'furniture': return hold(box * 1.5, 8, 120)
    case 'pots': return hold(box * 26, 5, 220)
    case 'firewood': return box * 24
    case 'fence': return w * h * 5
    case 'deck': return w * d * 9
    default: return Math.max(4, box * 4)
  }
}
/** How much of its outline catches the wind. A chair is mostly gaps. */
export const solid = (kind: Kind) => kind === 'furniture' ? 0.5 : kind === 'pots' ? 0.75 : 1
/** Pounds of push on each square foot, at one foot per second. Air at sea level, on a flat-sided box. */
export const PUSH = 0.00256 * 1.2 / 1.467 ** 2

/** The gust that first slides it along the ground or tips it over, in mph. */
function gust(kind: Kind, s: Size) {
  const lbs = weigh(kind, s), sail = Math.max(s.w, s.d) * s.h * solid(kind) * 0.00256 * 1.2, half = Math.min(s.w, s.d) / 2
  return Math.sqrt(Math.min(0.5 * lbs / sail, lbs * half / (sail * s.h * 0.5)))
}

export interface Harm {
  why: string
  /** "The bins floated off first." */
  gives: string
  /** The level at which it gives way, in the slider's own units. */
  at: (s: Size) => number
}

export const HARM: Partial<Record<Kind, Partial<Record<Storms, Harm>>>> = {
  mulch: {
    flood: { gives: 'floated off', why: 'Bark floats. It drifts away and clogs the drains that should be emptying the street.', at: () => 2 },
    wind: { gives: 'blew away', why: 'Strong gusts lift the chips and throw them at windows.', at: () => 45 },
    rain: { gives: 'washed out', why: 'Deep bark holds water against the wall, then a hard rain washes it into the drains.', at: () => 2.5 },
  },
  needles: {
    snow: { gives: 'iced up', why: 'Melting snow can\'t drain, so it freezes in the gutter and backs up under the shingles.', at: () => 3 },
    rain: { gives: 'spilled over', why: 'A blocked gutter spills over, and all that water lands at the foot of the wall.', at: () => 1 },
  },
  firewood: {
    flood: { gives: 'floated off', why: 'Logs float, and moving water swings them into doors and windows.', at: () => 6 },
    wind: { gives: 'came loose', why: 'Hurricane gusts can roll loose logs into the wall.', at: () => 95 },
    quake: { gives: 'fell over', why: 'A loose stack this tall comes down in a strong quake, and it can block the way out.', at: s => hold(75 / s.h, 15, 60) },
  },
  shrub: {
    wind: { gives: 'whipped the wall', why: 'Branches this close whip against the wall and the glass.', at: s => hold(66 - s.h * 4, 35, 70) },
    snow: { gives: 'bent over', why: 'Wet snow bends the branches down against the wall and the window.', at: () => 6 },
  },
  fence: { wind: { gives: 'came down', why: 'A solid fence catches wind like a sail. When a panel goes, it can hit the house.', at: s => hold(66 * Math.sqrt(6 / Math.max(2, s.h)), 50, 100) } },
  leaves: {
    flood: { gives: 'floated off', why: 'Leaves float straight to the nearest drain and block it.', at: () => 1 },
    wind: { gives: 'blew away', why: 'Loose leaves pile up in gutters and against vents.', at: () => 18 },
    rain: { gives: 'blocked the drains', why: 'Wet leaves mat over a drain, and the water backs up to the wall.', at: () => 1.5 },
  },
  deck: {
    flood: { gives: 'floated off', why: 'A deck that isn\'t bolted down can lift and swing against the house.', at: s => hold((s.base + s.h * 0.6) * 12, 10, 34) },
    quake: { gives: 'pulled loose', why: 'Decks that are only nailed on can pull away from the wall.', at: () => 50 },
    snow: { gives: 'sagged', why: 'Wet snow is heavy, and an old deck may not hold a deep load.', at: () => 18 },
  },
  furniture: {
    flood: { gives: 'floated off', why: 'Chairs float off the porch and get pushed into doors and windows.', at: s => hold(s.base * 12 + s.h * 3, 5, 34) },
    wind: { gives: 'blew away', why: 'A light chair turns into something that can break a window.', at: s => gust('furniture', s) },
  },
  bins: {
    flood: { gives: 'floated off', why: 'Bins float in a few inches of water and spill whatever is inside.', at: s => s.base * 12 + hold(weigh('bins', s) / (62.4 * s.w * s.d) * 12, 1, 12) },
    wind: { gives: 'blew over', why: 'A part-empty bin slides or tips well before the roof is at risk.', at: s => gust('bins', s) },
    quake: { gives: 'fell over', why: 'Tall, narrow bins rock and topple.', at: s => hold(Math.min(s.w, s.d) / s.h * 100, 20, 200) },
  },
  tree: {
    wind: { gives: 'lost branches', why: 'Gusts snap branches, and these are right over the roof.', at: () => 48 },
    snow: { gives: 'bent down', why: 'Wet snow snaps branches onto the roof.', at: () => 5 },
  },
  vent: {
    flood: { gives: 'let the water in', why: 'Once the water reaches this opening, it pours in under the house.', at: s => Math.max(1, s.base * 12) },
    snow: { gives: 'got blocked', why: 'Snow can cover a vent and trap exhaust gas indoors.', at: s => Math.max(3, s.base * 12) },
  },
  pots: {
    wind: { gives: 'blew over', why: 'A tall plant catches the wind and pulls the pot over with it.', at: s => gust('pots', s) },
    quake: { gives: 'fell over', why: 'Heavy pots tip and roll, often right by the door you need.', at: s => hold(Math.min(s.w, s.d) * 0.72 / (s.h * 1.05) * 100, 15, 200) },
  },
}

/** The level at which this thing gives way, or null if this danger doesn't move it within the slider's range. */
export function breaks(kind: Kind, danger: Storms, size: Size): number | null {
  const at = HARM[kind]?.[danger]?.at(size)
  return at === undefined || at > DANGER[danger].max ? null : at
}

/** 0 to 1. The sooner it gives way, the higher it scores. */
export const score = (at: number | null, danger: Storms) => at === null ? 0 : hold(1 - at / DANGER[danger].max, 0.05, 1)

export const whyOf = (kind: Kind, danger: Danger) => danger === 'fire' ? HAZARDS[kind].why : HARM[kind]?.[danger]?.why
