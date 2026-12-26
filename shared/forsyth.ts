// Public civic emergency landmarks in Forsyth County / Cumming, Georgia.
// Training drill zones use fictional buildings and approximate public-area centers —
// no real private residences are mapped or looked up.

export type HubKind = 'fire' | 'sheriff' | 'cert' | 'hospital' | 'civic'

export interface CountyHub {
  id: string
  name: string
  kind: HubKind
  address: string
  phone?: string
  note: string
  lat: number
  lng: number
}

export interface DrillZone {
  scenarioId: string
  label: string
  area: string
  fictionalAddress: string
  lat: number
  lng: number
}

export const FORSYTH_CENTER: [number, number] = [34.215, -84.14]

export const FORSYTH_HUBS: CountyHub[] = [
  {
    id: 'fire-hq',
    name: 'Forsyth County Fire Dept HQ',
    kind: 'fire',
    address: '3520 Settingdown Rd, Cumming, GA 30028',
    phone: '(770) 781-2180',
    note: 'Non-emergency line · Public Safety Complex',
    lat: 34.2717,
    lng: -84.0936,
  },
  {
    id: 'sheriff-hq',
    name: "Forsyth County Sheriff's Office HQ",
    kind: 'sheriff',
    address: '100 E Courthouse Square, Cumming, GA 30040',
    phone: '(770) 781-3087',
    note: '24-hour non-emergency dispatch line',
    lat: 34.2073,
    lng: -84.1394,
  },
  {
    id: 'cert-north',
    name: 'Forsyth County CERT / North Precinct',
    kind: 'cert',
    address: '2310 Keith Bridge Rd, Cumming, GA 30040',
    phone: '(678) 780-1524',
    note: 'Volunteer CERT coordination & training',
    lat: 34.2479,
    lng: -84.1019,
  },
  {
    id: 'northside',
    name: 'Northside Hospital Forsyth',
    kind: 'hospital',
    address: '1200 Northside Forsyth Dr, Cumming, GA 30041',
    note: 'Nearest emergency department & trauma intake',
    lat: 34.2091,
    lng: -84.1481,
  },
  {
    id: 'city-hall',
    name: 'Cumming City Hall',
    kind: 'civic',
    address: '100 E Main St, Cumming, GA 30040',
    note: 'Downtown civic coordination point',
    lat: 34.2069,
    lng: -84.1392,
  },
  {
    id: 'central-park',
    name: 'Central Park Rec Center',
    kind: 'civic',
    address: '2300 Keith Bridge Rd, Cumming, GA 30040',
    note: 'Public park & community gathering hub',
    lat: 34.2476,
    lng: -84.1024,
  },
  {
    id: 'fowler-park',
    name: 'Fowler Park',
    kind: 'civic',
    address: '4110 Carolene Way, Cumming, GA 30040',
    note: 'South Forsyth community recreation hub',
    lat: 34.1493,
    lng: -84.2096,
  },
]

export const DRILL_ZONES: DrillZone[] = [
  {
    scenarioId: 'house-fire',
    label: 'House fire drill',
    area: 'North Cumming area',
    fictionalAddress: '412 Alder Court (fictional)',
    lat: 34.236,
    lng: -84.132,
  },
  {
    scenarioId: 'barricade',
    label: 'Crisis barricade drill',
    area: 'Settingdown / Coal Mountain area',
    fictionalAddress: '9 Quarry Lane (fictional)',
    lat: 34.264,
    lng: -84.121,
  },
  {
    scenarioId: 'gas-welfare',
    label: 'Gas smell welfare drill',
    area: 'South Forsyth area',
    fictionalAddress: '9 Quarry Lane (fictional)',
    lat: 34.172,
    lng: -84.185,
  },
  {
    scenarioId: 'active-threat',
    label: 'Community center threat drill',
    area: 'Midtown Cumming area',
    fictionalAddress: '200 Riverside Drive (fictional)',
    lat: 34.196,
    lng: -84.125,
  },
  {
    scenarioId: 'food-drive',
    label: 'Food drive kitchen fire drill',
    area: 'Keith Bridge / Central Park area',
    fictionalAddress: '200 Riverside Drive (fictional)',
    lat: 34.244,
    lng: -84.088,
  },
]

/** Straight-line distance in miles (Haversine). Not turn-by-turn road routing. */
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 3958.8
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

export function nearestHubs(zone: { lat: number; lng: number }) {
  return FORSYTH_HUBS
    .filter(h => h.kind !== 'civic')
    .map(hub => ({ hub, miles: milesBetween(zone, hub) }))
    .sort((a, b) => a.miles - b.miles)
}
