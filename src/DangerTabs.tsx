import { DANGER, DANGERS, type Danger } from '../shared/dangers.ts'

/** Picks one danger. With `all`, the first choice is every danger together. */
export function DangerTabs<T extends Danger | 'all'>({ value, onPick, all }: { value: T; onPick: (d: T) => void; all?: boolean }) {
  const list = [...(all ? ['all' as const] : []), ...DANGERS] as T[]
  return (
    <div className="dangers" role="group" aria-label="Danger">
      {list.map(d => <button key={d} className={`tab ${d === value ? 'on' : ''}`} aria-pressed={d === value} onClick={() => onPick(d)}>{d === 'all' ? 'All' : DANGER[d as Danger].name}</button>)}
    </div>
  )
}
