import { useRef, useState } from 'react'
import type { Wind } from '../shared/embers.ts'

const FROM = [[-90, 'from the right'], [-45, 'from the front right'], [30, 'from the front'], [60, 'from the front left'], [90, 'from the left'], [180, 'over the roof']] as const
const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']

const nearest = (deg: number) => FROM.reduce((a, b) => { const gap = (x: number) => Math.abs(((deg - x + 540) % 360) - 180); return gap(b[0]) < gap(a[0]) ? b : a })

export function WindControl({ wind, onWind, onAgain }: { wind: Wind; onWind: (w: Wind) => void; onAgain: () => void }) {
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
      onWind({ mph: Math.min(80, Math.max(0, mph)), from: ((w.current.wind_direction_10m - facing * 45 + 540) % 360) - 180 })
      setNote(`${at.name}, ${at.admin1 ?? at.country}: gusts of ${mph} mph from the ${POINTS[Math.round(w.current.wind_direction_10m / 45) % 8]} right now.`)
    } catch { setNote('The weather service did not answer. Set the wind by hand instead.') } finally { setBusy(false) }
  }

  return (
    <div className="wind">
      <label htmlFor="mph">Wind {wind.mph} mph</label>
      <select aria-label="Wind direction" value={nearest(wind.from)[0]} onChange={e => onWind({ ...wind, from: Number(e.target.value) })}>{FROM.map(([d, n]) => <option key={d} value={d}>{n}</option>)}</select>
      <input id="mph" type="range" min={0} max={80} step={1} value={wind.mph} style={{ '--at': `${wind.mph / 0.8}%` } as React.CSSProperties} onChange={e => onWind({ ...wind, mph: Number(e.target.value) })} />
      <div className="row"><button className="link" onClick={() => box.current?.showModal()}>Use today's wind</button><button className="link" onClick={onAgain}>Start again</button></div>
      <dialog ref={box} onClick={e => { if (e.target === box.current) box.current?.close() }}>
        <form onSubmit={e => { e.preventDefault(); void live() }}>
          <h2>Use today's wind</h2>
          <label>Your town<input value={town} onChange={e => setTown(e.target.value)} placeholder="e.g. Cumming, GA" required maxLength={80} autoComplete="address-level2" /></label>
          <label>This wall faces<select value={facing} onChange={e => setFacing(Number(e.target.value))}>{POINTS.map((p, i) => <option key={p} value={i}>{p}</option>)}</select></label>
          <p aria-live="polite">{note || 'The town name goes to Open-Meteo, a free weather service. Nothing else does.'}</p>
          <div className="row"><button className="btn" disabled={busy}>{busy ? 'Checking' : 'Get the wind'}</button><button type="button" className="link" disabled={busy} onClick={() => { setTown('Cumming, GA'); void live('Cumming, GA') }}>Try Cumming, GA</button><button type="button" className="link" onClick={() => box.current?.close()}>Close</button></div>
        </form>
      </dialog>
    </div>
  )
}
