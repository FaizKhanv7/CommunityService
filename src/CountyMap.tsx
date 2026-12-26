import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { DRILL_ZONES, FORSYTH_CENTER, FORSYTH_HUBS, nearestHubs, type HubKind } from '../shared/forsyth.ts'
import { SCENARIOS } from '../shared/scenarios.ts'

const HUB_COLOR: Record<HubKind, string> = {
  fire: '#c23f16',
  sheriff: '#14202b',
  cert: '#0b6f61',
  hospital: '#1f4fd8',
  civic: '#4f5d69',
}

const HUB_TAG: Record<HubKind, string> = {
  fire: 'FIRE',
  sheriff: 'SO',
  cert: 'CERT',
  hospital: 'H',
  civic: 'CIVIC',
}

interface Props {
  scenarioId: string
  onSelectScenario: (id: string) => void
  onOpen3D: () => void
}

export function CountyMap({ scenarioId, onSelectScenario, onOpen3D }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)

  const activeZone = DRILL_ZONES.find(z => z.scenarioId === scenarioId) ?? DRILL_ZONES[0]
  const nearest = nearestHubs(activeZone).slice(0, 3)

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      center: FORSYTH_CENTER,
      zoom: 12,
      zoomControl: true,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map)
    const group = L.layerGroup().addTo(map)
    mapRef.current = map
    layerRef.current = group

    // Fix sizing when toggled from hidden/mount
    const t = setTimeout(() => map.invalidateSize(), 60)
    return () => {
      clearTimeout(t)
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const group = layerRef.current
    if (!map || !group) return
    group.clearLayers()

    // Draw dashed straight-line connectors from active drill zone to 2 closest emergency hubs
    for (const item of nearestHubs(activeZone).slice(0, 2)) {
      L.polyline([[activeZone.lat, activeZone.lng], [item.hub.lat, item.hub.lng]], {
        color: HUB_COLOR[item.hub.kind],
        weight: 2,
        dashArray: '6 6',
        opacity: 0.7,
      }).addTo(group)
    }

    // Real public Forsyth County emergency & civic hubs
    for (const hub of FORSYTH_HUBS) {
      const icon = L.divIcon({
        className: 'hub-pin-wrap',
        html: `<div class="hub-pin" style="background:${HUB_COLOR[hub.kind]}">${HUB_TAG[hub.kind]}</div>`,
        iconSize: [38, 22],
        iconAnchor: [19, 11],
      })
      const popup = `
        <div class="map-pop">
          <strong>${hub.name}</strong>
          <div>${hub.address}</div>
          ${hub.phone ? `<div class="pop-phone">${hub.phone}</div>` : ''}
          <small>${hub.note}</small>
        </div>`
      L.marker([hub.lat, hub.lng], { icon }).bindPopup(popup).addTo(group)
    }

    // Fictional training drill zones (never real private residences)
    for (const z of DRILL_ZONES) {
      const active = z.scenarioId === scenarioId
      const scenario = SCENARIOS.find(s => s.id === z.scenarioId)
      const circle = L.circleMarker([z.lat, z.lng], {
        radius: active ? 13 : 9,
        color: active ? '#1f4fd8' : '#4f5d69',
        weight: active ? 3 : 2,
        fillColor: active ? '#1f4fd8' : '#ffffff',
        fillOpacity: active ? 0.3 : 0.85,
      }).addTo(group)

      const container = document.createElement('div')
      container.className = 'map-pop'
      container.innerHTML = `
        <strong>${scenario?.title ?? z.label}</strong>
        <div>${z.area} · ${z.fictionalAddress}</div>
        <small>Training zone only (fictional building).</small>
      `
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'pop-btn'
      btn.textContent = active ? 'Open 3D model' : 'Load drill in 3D'
      btn.onclick = () => {
        onSelectScenario(z.scenarioId)
        onOpen3D()
      }
      container.appendChild(btn)
      circle.bindPopup(container)
      circle.bindTooltip(active ? `Active: ${z.label}` : z.label, { direction: 'top', offset: [0, -8] })
    }

    map.panTo([activeZone.lat, activeZone.lng], { animate: true, duration: 0.35 })
  }, [scenarioId, activeZone, onSelectScenario, onOpen3D])

  return (
    <div className="county-map-wrap">
      <div ref={containerRef} className="county-map" aria-label="Forsyth County emergency staging map" />
      <aside className="map-card" aria-label="Nearest Forsyth County hubs">
        <div className="map-card-head">
          <strong>Forsyth County · Cumming, GA</strong>
          <span>Drill zones are fictional</span>
        </div>
        <ul>
          {nearest.map(({ hub, miles }) => (
            <li key={hub.id}>
              <div>
                <span className="dot" style={{ background: HUB_COLOR[hub.kind] }} />
                <b>{hub.name}</b>
              </div>
              <em>{miles.toFixed(1)} mi</em>
            </li>
          ))}
        </ul>
        <small className="map-note">Straight-line distance from {activeZone.area}. In a real emergency, call 911.</small>
      </aside>
    </div>
  )
}
