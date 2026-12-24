/** All plan coordinates are in feet. x runs west to east, y runs back (north) to front (south). */

export interface Room {
  id: string
  name: string
  floor: number
  x: number
  y: number
  w: number
  d: number
  /** Other words a caller might use for this room. */
  aliases?: string[]
}

export type OpeningKind = 'door' | 'open' | 'window' | 'stairs'

export interface Opening {
  id: string
  name: string
  a: string
  /** A room id, or 'outside'. */
  b: string
  kind: OpeningKind
  at: [number, number]
  width: number
  aliases?: string[]
}

export interface Building {
  id: string
  name: string
  address: string
  summary: string
  rooms: Room[]
  openings: Opening[]
}

export type FactKind =
  | 'fire' | 'smoke' | 'gas' | 'electrical' | 'collapse'
  | 'weapon' | 'subject' | 'attack' | 'selfharm'
  | 'victim' | 'clear' | 'blocked' | 'locked' | 'unlocked'

/** One thing the caller said. Nothing enters the analysis without a quote behind it. */
export interface Fact {
  id: string
  kind: FactKind
  label: string
  roomId: string | null
  openingId: string | null
  /** Index of the transcript line the quote comes from. */
  line: number
  quote: string
  /** True when the location was worked out from context instead of said outright. */
  inferred: boolean
  /** Victims only: hurt, unresponsive or unable to move. */
  urgent?: boolean
}

export interface Line {
  speaker: 'caller' | 'dispatch'
  text: string
}

export interface Scenario {
  id: string
  title: string
  buildingId: string
  brief: string
  /** The call arrives in parts, so the plan can be re-run as things change. */
  updates: Line[][]
}

export interface RouteStep {
  openingId: string | null
  /** Room being entered; 'outside' for the last step of a way out. */
  roomId: string
  text: string
}

export interface Route {
  entryId: string
  targetRoomId: string
  /** x, y, floor */
  points: [number, number, number][]
  rooms: string[]
  steps: RouteStep[]
  distance: number
  cost: number
  /** Hazards the route passes through or beside, in plain words. */
  concerns: string[]
}

export interface EntryOption {
  openingId: string
  route: Route | null
  /** Why the entry can't be used, when there is no route. */
  blockedBy: string | null
}

export type Position = 'go' | 'hold' | 'no-go' | 'unknown'

export interface Assessment {
  agent: 'threat' | 'hazard' | 'access' | 'people'
  name: string
  position: Position
  confidence: number
  headline: string
  reasons: { text: string; facts: string[] }[]
}

export type DecisionCode = 'enter' | 'stage' | 'contain' | 'undetermined'

export interface Decision {
  code: DecisionCode
  title: string
  reason: string
  dissent: string[]
}

export interface BriefingLine {
  section: 'situation' | 'action' | 'watch'
  text: string
  /** Fact ids, or 'plan' for anything read off the floor plan. */
  sources: string[]
}

export interface Analysis {
  building: Building
  lines: Line[]
  facts: Fact[]
  /** Said not to be there, e.g. "no weapons". */
  denials: string[]
  targets: { factId: string; roomId: string; label: string }[]
  targetRoomId: string | null
  entries: EntryOption[]
  exits: EntryOption[]
  assessments: Assessment[]
  decision: Decision
  briefing: BriefingLine[]
  questions: string[]
  resources: string[]
  ai: { parse: boolean; briefing: boolean; dropped: number; note: string | null }
}

export type StageId = 'read' | 'map' | 'route' | 'assess' | 'brief'

export type StreamEvent =
  | { type: 'stage'; stage: StageId; status: 'running' | 'done'; ms?: number; detail?: string }
  | { type: 'result'; analysis: Analysis }
  | { type: 'error'; message: string }

export const OUTSIDE = 'outside'
