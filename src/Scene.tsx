import { Line, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import * as THREE from 'three'
import { conditionsFrom, insideOf, isExterior, outward, roomById } from '../shared/route.ts'
import type { Building, Fact, Opening, Room, Route } from '../shared/types.ts'
import { along, buildWalls, extent, floorsOf, roomAt, routeLength, type Box } from './geometry.ts'

export interface SceneProps {
  building: Building
  facts: Fact[]
  route: Route | null
  selectedEntry: string | null
  onSelectEntry: (id: string) => void
  /** 'all' or one floor number */
  floor: 'all' | number
  showReports: boolean
  walk: number | null
}

const COLORS = { fire: '#d2451e', smoke: '#59626a', gas: '#a08c00', electrical: '#c98a00', collapse: '#7a6a58', subject: '#a3123a', victim: '#0b7a6b', route: '#1f4fd8' }
const STOREY = 9.5
/** In the overview, upper floors sit behind the ground floor instead of on top, so nothing is hidden. */
const GAP = 9
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Boxes({ boxes, base, color, opacity = 1 }: { boxes: Box[]; base: number; color: string; opacity?: number }) {
  return boxes.map((b, i) => (
    <mesh key={i} position={[b.x, base + (b.from + b.to) / 2, b.y]} castShadow={opacity === 1} receiveShadow>
      <boxGeometry args={[b.w, b.to - b.from, b.d]} />
      <meshStandardMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
    </mesh>
  ))
}

function Flames({ room, base }: { room: Room; base: number }) {
  const group = useRef<THREE.Group>(null)
  const spots = useMemo(() => Array.from({ length: 14 }, (_, i) => ({
    x: room.x + room.w * (0.15 + 0.7 * ((i * 0.618) % 1)), y: room.y + room.d * (0.15 + 0.7 * ((i * 0.755 + 0.2) % 1)), h: 1.6 + ((i * 7) % 5) * 0.45,
  })), [room])
  useFrame(({ clock }) => {
    if (still()) return
    group.current?.children.forEach((m, i) => { m.scale.y = 0.85 + 0.25 * Math.sin(clock.elapsedTime * (3 + (i % 4)) + i) })
  })
  return (
    <group ref={group}>
      {spots.map((s, i) => (
        <mesh key={i} position={[s.x, base + s.h / 2, s.y]}>
          <coneGeometry args={[0.55, s.h, 6]} />
          <meshStandardMaterial color={i % 3 ? '#e8602c' : '#f4a340'} emissive="#d2451e" emissiveIntensity={0.7} />
        </mesh>
      ))}
    </group>
  )
}

function Rubble({ room, base }: { room: Room; base: number }) {
  return Array.from({ length: 16 }, (_, i) => {
    const s = 0.7 + ((i * 5) % 4) * 0.5
    return (
      <mesh key={i} castShadow rotation={[i, i * 1.7, i * 0.6]}
        position={[room.x + room.w * (0.15 + 0.7 * ((i * 0.618) % 1)), base + 0.5, room.y + room.d * (0.15 + 0.7 * ((i * 0.755) % 1))]}>
        <boxGeometry args={[s * 1.6, 0.4, s]} />
        <meshStandardMaterial color={COLORS.collapse} />
      </mesh>
    )
  })
}

function Volume({ room, base, height, color, opacity }: { room: Room; base: number; height: number; color: string; opacity: number }) {
  return (
    <mesh position={[room.x + room.w / 2, base + height / 2 + 0.05, room.y + room.d / 2]} renderOrder={2}>
      <boxGeometry args={[room.w - 0.6, height, room.d - 0.6]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  )
}

function Person({ x, y, base, color, ring }: { x: number; y: number; base: number; color: string; ring: boolean }) {
  return (
    <group position={[x, base, y]}>
      <mesh position={[0, 2.3, 0]} castShadow><capsuleGeometry args={[0.75, 2.4, 4, 12]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 4.9, 0]} castShadow><sphereGeometry args={[0.65, 16, 12]} /><meshStandardMaterial color={color} /></mesh>
      {ring && <mesh rotation-x={-Math.PI / 2} position={[0, 0.2, 0]}><ringGeometry args={[1.7, 2.2, 32]} /><meshBasicMaterial color={color} /></mesh>}
    </group>
  )
}

function Entry({ building, opening, state, hover, onHover, onSelect }: { building: Building; opening: Opening; state: 'selected' | 'blocked' | 'open'; hover: boolean; onHover: (id: string | null) => void; onSelect: () => void }) {
  const [dx, dy] = outward(building, opening)
  const color = state === 'selected' ? COLORS.route : state === 'blocked' ? COLORS.subject : hover ? '#4a5a68' : '#8d9aa5'
  useEffect(() => {
    document.body.style.cursor = hover ? 'pointer' : ''
    return () => { document.body.style.cursor = '' }
  }, [hover])
  return (
    <group position={[opening.at[0] + dx * 2.4, opening.kind === 'window' ? 2.4 : 0.3, opening.at[1] + dy * 2.4]}>
      <mesh rotation={[Math.PI / 2, 0, Math.atan2(dx, -dy)]} scale={state === 'selected' ? 1.35 : 1}
        onClick={e => { e.stopPropagation(); onSelect() }}
        onPointerOver={e => { e.stopPropagation(); onHover(opening.id) }} onPointerOut={() => onHover(null)}>
        {state === 'blocked' ? <boxGeometry args={[1.8, 0.7, 0.5]} /> : <coneGeometry args={[0.95, 2, 3]} />}
        <meshStandardMaterial color={color} />
      </mesh>
    </group>
  )
}

function OverviewCamera({ building, floor }: { building: Building; floor: 'all' | number }) {
  const { camera, size, controls } = useThree()
  const aspect = size.width / size.height
  useEffect(() => {
    const e = extent(building)
    const floors = floor === 'all' ? floorsOf(building).length : 1
    const depth = e.d * floors + GAP * (floors - 1)
    const reach = Math.max((e.w + 16) / aspect, (depth + 18) * 0.88)
    const mid = floor === 'all' ? -((floors - 1) * (e.d + GAP)) / 2 : -floorsOf(building).indexOf(floor) * (e.d + GAP)
    camera.position.set(reach * 0.25, reach * 1.5, mid + reach * 1.05)
    camera.lookAt(0, 0, mid)
    const orbit = controls as unknown as { target: THREE.Vector3; update(): void } | null
    if (orbit) { orbit.target.set(0, 0, mid); orbit.update() }
  }, [building, floor, aspect, camera, controls])
  return null
}

function WalkCamera({ building, route, t, facts }: { building: Building; route: Route; t: number; facts: Fact[] }) {
  const { camera, scene } = useThree()
  const smoke = useMemo(() => conditionsFrom(facts).smoke, [facts])
  const aim = useRef<THREE.Vector3 | null>(null)
  useEffect(() => () => { scene.fog = null; aim.current = null }, [scene])
  useFrame(() => {
    const e = extent(building)
    const first = floorsOf(building)[0]
    const at = (k: number) => {
      const p = along(route, k)
      return { p, v: new THREE.Vector3(p.x - e.cx, (p.floor - first) * STOREY + 5.4, p.y - e.cy) }
    }
    // Stop a few feet short, so the person at the end is in view.
    const k = t * (1 - Math.min(8 / routeLength(route), 0.4))
    const now = at(k)
    const ahead = at(Math.min(k + 0.07, 1)).v
    // Rising through a stairwell shouldn't point the camera at the ceiling.
    ahead.y = now.v.y - 0.3
    if (Math.hypot(ahead.x - now.v.x, ahead.z - now.v.z) > 0.4) {
      aim.current ??= ahead.clone().sub(now.v)
      aim.current.lerp(ahead.sub(now.v), still() ? 1 : 0.12)
    }
    camera.position.copy(now.v)
    if (aim.current) camera.lookAt(now.v.clone().add(aim.current))
    const room = roomAt(building, now.p.x, now.p.y, Math.round(now.p.floor))
    const thick = room && smoke.has(room.id)
    scene.fog = thick ? new THREE.FogExp2('#3a4046', 0.2) : null
  })
  return null
}

function floorOffset(b: Building, floor: number, walking: boolean): [number, number, number] {
  const i = floorsOf(b).indexOf(floor)
  return walking ? [0, i * STOREY, 0] : [0, 0, -i * (extent(b).d + GAP)]
}

function reportsByRoom(facts: Fact[]) {
  const map = new Map<string, Fact[]>()
  for (const f of facts) {
    if (!f.roomId || ['blocked', 'locked', 'unlocked'].includes(f.kind)) continue
    map.set(f.roomId, [...(map.get(f.roomId) ?? []), f])
  }
  return map
}

interface Label { key: string; at: THREE.Vector3; className: string; content: ReactNode }

/** Room names, reports and the chosen entry. Plain DOM over the canvas, moved by <Track>. */
function labelsFor(p: SceneProps, hover: string | null): Label[] {
  const { building: b } = p
  const e = extent(b)
  const byRoom = reportsByRoom(p.facts)
  const floors = floorsOf(b)
  const out: Label[] = []
  const put = (key: string, x: number, h: number, y: number, floor: number, className: string, content: ReactNode) => {
    if (p.floor !== 'all' && p.floor !== floor) return
    out.push({ key, at: new THREE.Vector3(x - e.cx, h, y - e.cy + floorOffset(b, floor, false)[2]), className, content })
  }
  if (floors.length > 1) floors.forEach((f, i) => put(`floor-${f}`, e.cx - e.w / 2 - 1, 0, e.cy - e.d / 2 - 3.5, f, 'tag tag-floor', i === 0 ? 'Ground floor' : i === 1 ? 'Upstairs' : `Floor ${i + 1}`))
  for (const r of b.rooms) {
    const here = p.showReports ? byRoom.get(r.id) ?? [] : []
    const someone = here.some(f => f.kind === 'victim' || f.kind === 'subject')
    put(r.id, r.x + r.w / 2, someone ? 7.2 : 1, r.y + r.d * 0.45, r.floor, 'tag', (
      <><span>{r.name}</span>{here.map(f => <b key={f.id} className={`k-${f.kind}`}>{shortLabel(f)}</b>)}</>
    ))
  }
  p.route?.points.forEach((q, i, all) => {
    const next = all[i + 1]
    if (!next || next[2] === q[2]) return
    put(`stairs-${i}`, q[0], 1, q[1] + 2.6, q[2], 'tag tag-entry', next[2] > q[2] ? 'Up the stairs' : 'Down the stairs')
    put(`stairs-${i}-end`, next[0], 1, next[1] + 2.6, next[2], 'tag tag-entry', 'From the stairs')
  })
  for (const id of new Set([hover, p.selectedEntry])) {
    const o = b.openings.find(x => x.id === id)
    if (!o) continue
    const [dx, dy] = outward(b, o)
    put(`entry-${o.id}`, o.at[0] + dx * 5.4, 1, o.at[1] + dy * 5.4, roomById(b, insideOf(o))!.floor, 'tag tag-entry', o.name)
  }
  return out
}

/** Keeps each label over its point in the scene. */
function Track({ labels, layer }: { labels: Label[]; layer: RefObject<HTMLDivElement | null> }) {
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    labels.forEach((l, i) => {
      const el = layer.current?.children[i] as HTMLElement | undefined
      if (!el) return
      v.copy(l.at).project(camera)
      el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2 * size.width).toFixed(1)}px, ${((1 - v.y) / 2 * size.height).toFixed(1)}px)`
      el.style.visibility = v.z < 1 ? 'visible' : 'hidden'
    })
  })
  return null
}

function World(props: SceneProps & { hover: string | null; onHover: (id: string | null) => void }) {
  const { building, facts, route, selectedEntry, onSelectEntry, floor, showReports, walk, hover, onHover } = props
  const e = extent(building)
  const floors = floorsOf(building)
  const walking = walk !== null && route !== null
  const height = walking ? 8.6 : 4
  const lift = (f: number): [number, number, number] => floorOffset(building, f, walking)
  const shown = (f: number) => walking || floor === 'all' || floor === f
  const shells = useMemo(() => floors.map(f => ({ f, ...buildWalls(building, f, height) })), [building, height]) // eslint-disable-line
  const c = useMemo(() => conditionsFrom(facts), [facts])

  const byRoom = useMemo(() => reportsByRoom(facts), [facts])

  /** The route, split where it changes floor so each part can hide with its floor. */
  const legs = useMemo(() => {
    if (!route) return []
    const out: { floor: number; points: [number, number, number][] }[] = []
    for (const p of route.points) {
      const last = out[out.length - 1]
      if (last?.floor === p[2]) last.points.push(p)
      else out.push({ floor: p[2], points: [p] })
    }
    return out
  }, [route])

  return (
    <group position={[-e.cx, 0, -e.cy]}>
      <mesh rotation-x={-Math.PI / 2} position={[e.cx, -0.35, e.cy]} receiveShadow>
        <planeGeometry args={[600, 600]} />
        <meshStandardMaterial color="#dfe5e9" />
      </mesh>

      {shells.filter(s => shown(s.f)).map(({ f, walls, glass }) => (
        <group key={f} position={lift(f)}>
          <Boxes boxes={walls} base={0} color="#ffffff" />
          <Boxes boxes={glass} base={0} color="#6fa8d6" opacity={0.45} />
        </group>
      ))}

      {building.rooms.filter(r => shown(r.floor)).map(r => {
        const y = 0
        const here = showReports ? byRoom.get(r.id) ?? [] : []
        const people = here.filter(f => f.kind === 'victim' || f.kind === 'subject')
        const why = c.impassable.get(r.id)
        const tint = !showReports ? '#f1f4f6' : why === 'fire' ? '#f3cdbf' : why === 'collapse' ? '#ddd3c6' : '#f1f4f6'
        return (
          <group key={r.id} position={lift(r.floor)}>
            <mesh position={[r.x + r.w / 2, y - 0.12, r.y + r.d / 2]} receiveShadow>
              <boxGeometry args={[r.w, 0.24, r.d]} />
              <meshStandardMaterial color={tint} />
            </mesh>
            {showReports && why === 'fire' && <Flames room={r} base={y} />}
            {showReports && why === 'collapse' && <Rubble room={r} base={y} />}
            {showReports && c.smoke.has(r.id) && !walking && <Volume room={r} base={y} height={3.4} color={COLORS.smoke} opacity={0.5} />}
            {showReports && c.gas.has(r.id) && <Volume room={r} base={y} height={walking ? 3 : 1.6} color="#d8c21a" opacity={0.4} />}
            {people.map((p, i) => (
              <Person key={p.id} base={y} color={p.kind === 'subject' ? COLORS.subject : COLORS.victim} ring={p.kind === 'subject'}
                x={r.x + r.w / 2 + (i - (people.length - 1) / 2) * 4} y={r.y + r.d / 2 + Math.min(1.5, r.d * 0.15)} />
            ))}
          </group>
        )
      })}

      {building.openings.filter(o => o.kind === 'stairs').map(o => {
        const f = Math.min(roomById(building, o.a)!.floor, roomById(building, o.b)!.floor)
        if (!shown(f)) return null
        return (
          <group key={o.id} position={lift(f)}>
            {Array.from({ length: 6 }, (_, i) => (
              <mesh key={i} position={[o.at[0], (i + 1) * 0.3, o.at[1] + 3 - i]} castShadow>
                <boxGeometry args={[o.width, (i + 1) * 0.6, 1]} /><meshStandardMaterial color="#c3ccd3" />
              </mesh>
            ))}
          </group>
        )
      })}

      {!walking && building.openings.filter(isExterior).map(o => {
        const f = roomById(building, insideOf(o))!.floor
        if (!shown(f)) return null
        const state = o.id === selectedEntry ? 'selected' : showReports && c.blockedOpenings.has(o.id) ? 'blocked' : 'open'
        return (
          <group key={o.id} position={lift(f)}>
            <Entry building={building} opening={o} state={state} hover={hover === o.id} onHover={onHover} onSelect={() => onSelectEntry(o.id)} />
          </group>
        )
      })}

      {!walking && legs.map((leg, i) => {
        if (!shown(leg.floor)) return null
        const place = (p: [number, number, number]): [number, number, number] => [p[0], 0.7, p[1] + lift(p[2])[2]]
        return (
          <group key={i}>
            {leg.points.length > 1 && <Line points={leg.points.map(place)} color={COLORS.route} lineWidth={5} />}
            {[i > 0 && leg.points[0], i < legs.length - 1 && leg.points[leg.points.length - 1]].map((p, k) => p && (
              <mesh key={k} position={place(p)}><sphereGeometry args={[0.8, 16, 12]} /><meshBasicMaterial color={COLORS.route} /></mesh>
            ))}
          </group>
        )
      })}
      {!walking && route && (() => {
        const p = route.points[route.points.length - 1]
        return shown(p[2]) && (
          <mesh position={[p[0], 0.4, p[1] + lift(p[2])[2]]} rotation-x={-Math.PI / 2}><ringGeometry args={[0.9, 1.4, 32]} /><meshBasicMaterial color={COLORS.route} /></mesh>
        )
      })()}
    </group>
  )
}

function shortLabel(f: Fact) {
  if (f.kind === 'victim' || f.kind === 'subject') return f.label.split(',')[0]
  return { fire: 'Fire', smoke: 'Smoke', gas: 'Gas', electrical: 'Sparks', collapse: 'Collapse', attack: 'Violence' }[f.kind as string] ?? f.label
}

export function Scene(props: SceneProps) {
  const walking = props.walk !== null && props.route !== null
  const layer = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<string | null>(null)
  const labels = walking ? [] : labelsFor(props, hover)
  return (
    <>
    <Canvas flat shadows camera={{ fov: 32, near: 0.2, far: 900 }} dpr={[1, 2]} aria-label={`3D model of the ${props.building.name.toLowerCase()}`}>
      <color attach="background" args={['#dfe5e9']} />
      <hemisphereLight args={['#ffffff', '#c4ced6', 2.1]} />
      <directionalLight position={[35, 70, 45]} intensity={1.5} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-70} shadow-camera-right={70} shadow-camera-top={70} shadow-camera-bottom={-70} shadow-bias={-0.0008} />
      <World {...props} hover={hover} onHover={setHover} />
      <Track labels={labels} layer={layer} />
      {walking
        ? <WalkCamera building={props.building} route={props.route!} t={props.walk!} facts={props.facts} />
        : <><OrbitControls makeDefault maxPolarAngle={1.45} minDistance={20} maxDistance={260} /><OverviewCamera building={props.building} floor={props.floor} /></>}
      <Lens fov={walking ? 68 : 32} />
    </Canvas>
    <div ref={layer} className="labels">{labels.map(l => <div key={l.key} className={l.className}>{l.content}</div>)}</div>
    </>
  )
}

function Lens({ fov }: { fov: number }) {
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera
  useEffect(() => { camera.fov = fov; camera.updateProjectionMatrix() }, [camera, fov])
  return null
}
