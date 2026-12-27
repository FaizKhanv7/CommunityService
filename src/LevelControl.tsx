import { useRef, useState } from 'react'
import { DANGER, type Danger } from '../shared/dangers.ts'
import type { Wind } from '../shared/embers.ts'

const FROM = [[-90, 'from the right'], [-45, 'from the front right'], [30, 'from the front'], [60, 'from the front left'], [90, 'from the left'], [180, 'over the roof']] as const
const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']

const nearest = (deg: number) => FROM.reduce((a, b) => { const gap = (x: number) => Math.abs(((deg - x + 540) % 360) - 180); return gap(b[0]) < gap(a[0]) ? b : a })

interface Props { danger: Danger; level: number; from: number; onLevel: (v: number) => void; onWind: (w: Wind) => void; onFrom: (deg: number) => void; onAgain: () => void }

/** The slider for one danger. Fire and wind also ask which way it blows, and can read today's weather. */
export function LevelControl({ danger, level, from, onLevel, onWind, onFrom, onAgain }: Props) {
  const d = DANGER[danger], blows = danger === 'fire' || danger === 'wind'
  const box = useRef<HTMLDialogElement>(null)
  const [town, setTown] = useState(''), [facing, setFacing] = useState(4), [note, setNote] = useState(''), [busy, setBusy] = useState(false)

  const live = async (place = town) => {
    setBusy(true); setNote('')
    try {
      const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(place.split(',')[0].trim())}`).then(r => r.json())
      const at = g.results?.[0]
      if (!at) { setNote(`We couldn't find "${place}". Try the nearest larger town.`); return }
      const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${at.latitude}&longitude=${at.longitude}&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=mph`).then(r => r.json())
      const mph = Math.round(w.current.wind_gusts_10m)
      onWind({ mph: Math.min(d.max, Math.max(0, mph)), from: ((w.current.wind_direction_10m - facing * 45 + 540) % 360) - 180 })
      setNote(`${at.name}, ${at.admin1 ?? at.country}: gusts of ${mph} mph from the ${POINTS[Math.round(w.current.wind_direction_10m / 45) % 8]} right now.`)
    } catch { setNote('The weather service did not answer. Set the wind by hand instead.') } finally { setBusy(false) }
  }

  return (
    <div className="wind">
      <label htmlFor="level">{d.says(level)}</label>
      {blows ? <select aria-label="Wind direction" value={nearest(from)[0]} onChange={e => onFrom(Number(e.target.value))}>{FROM.map(([deg, n]) => <option key={deg} value={deg}>{n}</option>)}</select> : <span />}
      <input id="level" type="range" min={0} max={d.max} step={d.step} value={level} aria-valuetext={d.says(level)} style={{ '--at': `${level / d.max * 100}%` } as React.CSSProperties} onChange={e => onLevel(Number(e.target.value))} />
      <div className="row">{blows ? <button className="link" onClick={() => box.current?.showModal()}>Use today's wind</button> : <span />}<button className="link" onClick={onAgain}>Start again</button></div>
      <dialog ref={box} onClick={e => { if (e.target === box.current) box.current?.close() }}>
        <form onSubmit={e => { e.preventDefault(); void live() }}>
          <h2>Use today's wind</h2>
          <label>Your town<input value={town} onChange={e => setTown(e.target.value)} placeholder="e.g. Cumming, GA" required maxLength={80} autoComplete="address-level2" /></label>
          <label>This wall faces<select value={facing} onChange={e => setFacing(Number(e.target.value))}>{POINTS.map((p, i) => <option key={p} value={i}>{p}</option>)}</select></label>
          <p aria-live="polite">{note || 'The town name goes to Open-Meteo, a free weather service. Nothing else does.'}</p>
          <div className="row"><button className="btn accent" disabled={busy}>{busy ? 'Checking' : 'Get the wind'}</button><button type="button" className="link" disabled={busy} onClick={() => { setTown('Cumming, GA'); void live('Cumming, GA') }}>Try Cumming, GA</button><button type="button" className="link" onClick={() => box.current?.close()}>Close</button></div>
        </form>
      </dialog>
    </div>
  )
}
