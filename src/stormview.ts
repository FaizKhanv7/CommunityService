/**
 * Draws a flood, wind, snow, rain or an earthquake on the 3D example house: the water and what it mirrors, the snow
 * on the ground and roof, whatever is in the air, plants bending, and each loose thing where the simulation put it.
 */
import * as THREE from 'three'
import { EXAMPLE_BUSHES } from '../shared/example.ts'
import type { Scene } from '../shared/scene.ts'
import type { Block, Body, Storm } from '../shared/storm.ts'
import { AIR, AIR_COLOR, DRIFT, EXAMPLE_EAVES, HOW_MANY, LOOSEN, NOISE, NUMBER, PLACE, WATER, weatherOf, type Weather } from './weather.ts'

/** The shared snippets, renamed so they can't clash with three.js or the fire's own helpers. */
const own = (s: string) => s.replace(/\b(hash|noise|open|inside|outside|home|away|roof|eave|drift)\b/g, 'st_$1')
const FAR_ENOUGH = 130

/** How far each plant gives, next to a shrub. */
const GIVES: Record<string, number> = { pine: 0.1, grass: 0.6, oaks: 0, pot_a_leaf: 0.8, pot_b_leaf: 0.9 }

const WATER_V = `varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`
const WATER_F = `varying vec3 w; uniform sampler2D mirrorMap; uniform mat4 mirrorAt; ${NOISE} ${PLACE}
vec3 mirror(vec3 p, vec3 N, vec3 V){ vec4 q = mirrorAt * vec4(p, 1.); vec2 uv = q.xy/q.w + N.xz*vec2(.11, .16)/(1. + distance(p, cameraPosition)*.012); return texture2D(mirrorMap, clamp(uv, .004, .996)).rgb; }
${WATER}
void main(){ if (beside(inside(w).xz) < -.02) discard; vec4 c = surface(w, cameraPosition); c.a *= smoothstep(150., 90., length(inside(w).xz - vec2(12., 0.))); gl_FragColor = c;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** The top of the snow at a spot. `kind` 0 is the ground, 1 and 2 are the two sides of the roof. */
const SNOW = own(`uniform float snow, side; uniform vec4 home, roof; uniform vec2 away; uniform float eave; varying float deep; ${NOISE} ${DRIFT}
float thick(vec2 p){
  if (side > .5) { float a = min(p.x + 23.6, 33.2 - p.x), b = side < 1.5 ? 2.2 - p.y : p.y + 28.2; float e = 1. - pow(1. - clamp(min(a, b)/.75, 0., 1.), 2.4); return snow*.92*e*drift(p + 40.); }
  vec2 q = max(vec2(roof.x, roof.z) - p, p - vec2(roof.y, roof.w)); float out_ = max(q.x, q.y);
  return snow*drift(p)*smoothstep(-1.6, .9, out_) * (1. + .35*exp(-max(out_ - .6, 0.)*.5));
}
float top(vec2 p){ return (side > .5 ? 8.21 + .37*(side < 1.5 ? 2.12 - p.y : p.y + 28.12) : .06) + thick(p); }`)

/** Things in the scene that are too small or too low to be worth mirroring. */
const UNSEEN = /^(grass|ground|path|mulch|mulch_bed|fix_mulch|fix_mulch_bed|oaks)$/

export class StormView {
  private readonly u: Record<string, THREE.IUniform>
  private readonly water: THREE.Mesh; private readonly air: THREE.Mesh[]; private readonly snow: THREE.Mesh[]
  private readonly mirror = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType, samples: 0 }); private readonly eye = new THREE.PerspectiveCamera()
  private readonly rest = new Map<string, THREE.Matrix4>()
  private readonly common = new THREE.Matrix4()
  /** The storm's colour of light, from 0 on a clear day to 1. */
  readonly gloom: THREE.IUniform = { value: 0 }
  readonly haste: THREE.IUniform = { value: 0 }
  now: Weather | null = null

  constructor(private readonly world: THREE.Scene, private readonly objects: Map<string, THREE.Object3D>, scene: Scene, blocks: Block[]) {
    const f = scene.footing, E = EXAMPLE_EAVES
    this.common.makeBasis(new THREE.Vector3(f.along[0], 0, -f.along[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(f.out[0], 0, -f.out[1])).setPosition(f.a[0], 0, -f.a[1])
    this.u = {
      time: { value: 0 }, clock: { value: 0 }, storm: { value: 0 }, water: { value: 0 }, level: { value: 0 }, pace: { value: 0.14 }, blow: { value: new THREE.Vector3() }, sway: { value: 0.03 }, load: { value: 0 }, snow: { value: 0 }, wet: { value: 0 },
      home: { value: new THREE.Vector4(f.a[0], -f.a[1], f.along[0], -f.along[1]) }, away: { value: new THREE.Vector2(f.out[0], -f.out[1]) }, roof: { value: new THREE.Vector4(...E.roof) }, eave: { value: E.eave }, gutter: { value: new THREE.Vector4(...E.gutter) },
      gale: { value: new THREE.Vector3() }, unit: { value: 1 }, size: { value: new THREE.Vector2(1, 1) }, light: { value: 1 }, pool: { value: 0 }, wetness: { value: 0 }, fall: { value: 0 },
      things: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, blocks: { value: blocks.map(b => new THREE.Vector4(...b)) }, mirrorMap: { value: this.mirror.texture }, mirrorAt: { value: new THREE.Matrix4() },
    }
    // The snippets' own names in the shaders that share a program with three.js.
    for (const n of ['home', 'away', 'roof', 'eave']) this.u[`st_${n}`] = this.u[n]

    const flat = new THREE.PlaneGeometry(320, 320).rotateX(-Math.PI / 2).translate(12, 0, 0)
    this.water = new THREE.Mesh(flat, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: WATER_V, fragmentShader: WATER_F, transparent: true, depthWrite: false, toneMapped: true })); this.water.renderOrder = 2; this.put(this.water)

    const p = new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2), index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1)
    this.air = HOW_MANY.map((_, what) => {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('p', p); g.setIndex(index); g.instanceCount = 0
      const m = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...this.u, what: { value: what }, amount: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `precision highp float; precision highp int; uniform mat4 projectionMatrix, viewMatrix; vec4 clip(vec3 w){ return projectionMatrix * viewMatrix * vec4(w, 1.); } ${PLACE} ${AIR}`, fragmentShader: AIR_COLOR }))
      m.frustumCulled = false; m.renderOrder = 3; m.visible = false; world.add(m); return m
    })

    // The ground out to the hills, then both sides of the roof.
    this.snow = [[-70, 92, 170, -80, 74, 160], [-23.6, 33.2, 150, -13, 2.2, 44], [-23.6, 33.2, 150, -28.2, -13, 44]].map(([s0, s1, n, o0, o1, k], side) => {
      const g = new THREE.PlaneGeometry(s1 - s0, o1 - o0, n, k).rotateX(-Math.PI / 2).translate((s0 + s1) / 2, 0, (o0 + o1) / 2), m = new THREE.MeshStandardMaterial({ color: 0xf1f5fa, roughness: 0.82 })
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, this.u, { side: { value: side } })
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SNOW}`)
          .replace('#include <beginnormal_vertex>', `float h0 = top(position.xz); vec3 objectNormal = normalize(vec3(h0 - top(position.xz + vec2(.12, 0.)), .12, h0 - top(position.xz + vec2(0., .12))));`)
          .replace('#include <begin_vertex>', `vec3 transformed = vec3(position.x, h0, position.z); deep = thick(position.xz);`)
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float deep;').replace('#include <color_fragment>', '#include <color_fragment>\nif (deep < .012) discard;')
      }
      m.customProgramCacheKey = () => 'snow'
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false; this.put(mesh); return mesh
    })
  }

  private put(m: THREE.Object3D) { m.matrixAutoUpdate = false; m.matrix.copy(this.common); this.world.add(m) }

  /** Teaches one material about the weather: plants bend, loose bark comes away, snow settles and rain darkens. */
  patch(s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }, name: string, mesh: THREE.Mesh, leafy: boolean) {
    const g = mesh.geometry, gives = GIVES[name] ?? 1
    if (!g.boundingBox) g.computeBoundingBox()
    const b = g.boundingBox!, st = own
    Object.assign(s.uniforms, this.u, { went: this.went, bush: { value: new THREE.Vector4((b.min.x + b.max.x) / 2, Math.max(0, b.min.y), (b.min.z + b.max.z) / 2, b.max.y - Math.max(0, b.min.y)) }, gives: { value: gives } })
    if (leafy) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float sway, load, time, gives; uniform vec3 blow; uniform vec4 bush;').replace('#include <begin_vertex>', `#include <begin_vertex>
  { float up = clamp((position.y - bush.y)/bush.w, 0., 1.2), k = pow(up, 1.5)*bush.w, ph = position.x*1.7 + position.z*2.3;
    float push = sway*(.30 + .17*sin(time*5.1 + position.x*.8) + .1*sin(time*9.7 + ph));
    transformed += blow*push*k*gives; transformed.y -= push*push*k*.55*gives;
    transformed += vec3(sin(time*13. + ph*3.), .5*cos(time*11. + ph*2.), sin(time*15. + ph*2.3))*sway*.06*gives*min(1., up*2.);
    float s = load*up*min(1., gives*1.2); transformed.y -= s*up*bush.w*.3; transformed.xz += (position.xz - bush.xz)*s*.2;
    if (position.z > 0. && bush.w < 8.) transformed.z = max(transformed.z, .1); }`)
    if (name === 'mulch') {
      loosenUp(g)
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 mid; ${st('uniform vec4 roof;')}\n${st(LOOSEN)}`).replace('#include <begin_vertex>', `#include <begin_vertex>
  if (storm > 0) { vec4 g = loosen(mid.xyz, mid.w); float far = min(length(g.xyz - mid.xyz), 60.); vec3 r = position - mid.xyz;
    if (far > .001) { float a = far*(storm == 2 ? 1.6 : .22)*(mid.w - .5)*4.; vec3 k = normalize(storm == 2 ? vec3(mid.w - .5, .4, .6 - mid.w) : vec3(0., 1., 0.)); r = r*cos(a) + cross(k, r)*sin(a) + k*dot(k, r)*(1. - cos(a)); }
    transformed = g.xyz + r*g.w; }`)
    }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float wet, snow; ${st(NOISE)} ${st(PLACE)}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (wet + snow > .001) { float up = dot(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz)); vec3 at = st_inside(spot); float sky = st_open(at + vec3(0., .05, 0.));
    float w = wet*sky*smoothstep(-.2, .5, up); diffuseColor.rgb *= 1. - .42*w; roughnessFactor = mix(roughnessFactor, .28, w*.8);
    float n = st_noise(at.xz*3.1 + at.y*2.)*.6 + st_noise(at.xz*11. + at.y*7.)*.4, cover = smoothstep(.0, .22, snow)*sky*smoothstep(${leafy ? '.12, .55' : '.35, .7'}, up + (n - .5)*${leafy ? '.9' : '.45'});
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86,.89,.93), cover); roughnessFactor = mix(roughnessFactor, .85, cover); }`)
  }
  private readonly went: THREE.IUniform = { value: 1e9 }

  /** Puts everything where the storm has it. Returns whether shadows need redrawing. */
  update(storm: Storm | null, time: number, camera: THREE.PerspectiveCamera, W: number, H: number) {
    const u = this.u, w = this.now = storm && weatherOf(storm)
    u.time.value = time % 1000; u.size.value.set(W, H); u.unit.value = camera.projectionMatrix.elements[5] * H / 2
    this.water.visible = !!w && w.water > 0.02; this.snow.forEach(m => { m.visible = !!w && w.snow > 0.01 })
    this.air.forEach(m => { m.visible = false })
    this.gloom.value = w?.dark ?? 0
    if (!storm || !w) { u.storm.value = 0; u.sway.value = 0.03; u.load.value = u.snow.value = u.wet.value = 0; this.went.value = 1e9; return false }
    const mulch = storm.kinds.indexOf('mulch'), rain = w.danger === 'rain'
    u.storm.value = NUMBER[w.danger]; u.clock.value = storm.clock; u.water.value = w.water; u.level.value = w.water; u.blow.value.set(...storm.blow); u.gale.value.set(...w.gale)
    u.sway.value = w.sway; u.load.value = w.load; u.snow.value = w.snow; u.wet.value = rain ? Math.min(1, storm.clock / 5) : w.danger === 'flood' ? 0.5 * Math.min(1, storm.clock / 4) : 0
    u.pool.value = w.pool; u.wetness.value = w.spill; u.fall.value = rain ? Math.min(1, storm.level / 3) : w.danger === 'flood' ? 0.15 : 0; u.light.value = 1 - 0.45 * w.dark
    this.went.value = mulch < 0 ? 1e9 : storm.when[mulch] === Infinity ? 1e9 : storm.when[mulch]
    this.haste.value = w.danger === 'wind' ? 5 : 1.6
    for (const [what, amount] of w.air) { const m = this.air[what]; m.visible = amount > 0.01; (m.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(HOW_MANY[what] * (what === 5 ? 1 : Math.min(1, amount))); (m.material as THREE.RawShaderMaterial).uniforms.amount.value = amount }

    this.water.matrix.copy(this.common).setPosition(this.common.elements[12], w.water, this.common.elements[14])
    let moving = false
    const things = u.things.value as THREE.Vector4[]; let k = 0
    if (w.danger === 'flood') for (const [s, , o, r] of EXAMPLE_BUSHES) if (k < 24) things[k++].set(s, o, r * 0.45, 0.35)
    for (const b of storm.bodies) {
      if (!b.awake && !b.names?.some(n => this.rest.has(n))) continue
      moving ||= b.awake; this.move(b)
      if (w.danger === 'flood' && k < 24 && b.p[1] < w.water + b.reach) things[k++].set(b.p[0], b.p[2], Math.min(b.half[0], b.half[2]) + b.rad + 0.1, b.awake ? 0.8 : 0.4)
    }
    for (; k < 24; k++) things[k].w = 0
    return moving
  }

  /** Puts back anything a storm has moved. */
  reset() { for (const [n, m] of this.rest) { const o = this.objects.get(n)!; o.matrix.copy(m); o.matrixAutoUpdate = true; o.visible = true } this.rest.clear() }

  private readonly q = new THREE.Quaternion(); private readonly m = new THREE.Matrix4(); private readonly t = new THREE.Matrix4()
  private move(b: Body) {
    const m = this.m.makeRotationFromQuaternion(this.q.set(...b.q)).setPosition(...b.p).multiply(this.t.makeTranslation(-b.home[0], -b.home[1], -b.home[2])).premultiply(this.common), near = Math.hypot(b.p[0] - b.home[0], b.p[2] - b.home[2]) < FAR_ENOUGH
    for (const n of b.names ?? []) {
      const o = this.objects.get(n)
      if (!o) continue
      if (!this.rest.has(n)) { o.updateMatrix(); this.rest.set(n, o.matrix.clone()); o.matrixAutoUpdate = false }
      o.matrix.copy(m); o.visible = near
    }
  }

  /** Draws the scene upside down from below the water, for the surface to mirror. */
  reflect(gl: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, W: number, H: number) {
    if (!this.water.visible) return
    const k = Math.min(0.6, 900 / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k), y = this.now!.water, e = this.eye
    if (this.mirror.width !== w || this.mirror.height !== h) this.mirror.setSize(w, h)
    const at = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), front = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld)
    if (at.y <= y) return
    e.position.set(at.x, 2 * y - at.y, at.z); e.up.set(up.x, -up.y, up.z); e.lookAt(at.x + front.x, 2 * y - at.y - front.y, at.z + front.z); e.updateMatrixWorld()
    e.projectionMatrix.copy(camera.projectionMatrix); e.matrixWorldInverse.copy(e.matrixWorld).invert()
    ;(this.u.mirrorAt.value as THREE.Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(e.projectionMatrix).multiply(e.matrixWorldInverse)
    // Cut off everything under the water by tilting the near plane onto it (Lengyel, 2005).
    const p = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y).applyMatrix4(e.matrixWorldInverse), c = new THREE.Vector4(p.normal.x, p.normal.y, p.normal.z, p.constant), P = e.projectionMatrix.elements
    const q = new THREE.Vector4((Math.sign(c.x) + P[8]) / P[0], (Math.sign(c.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); c.multiplyScalar(2 / c.dot(q)); P[2] = c.x; P[6] = c.y; P[10] = c.z + 1; P[14] = c.w
    e.projectionMatrixInverse.copy(e.projectionMatrix).invert()
    const hidden = [this.water, ...this.air, ...this.objects.values()].filter(o => o.visible && (o === this.water || !o.name || UNSEEN.test(o.name))); hidden.forEach(o => { o.visible = false })
    const auto = gl.shadowMap.needsUpdate; gl.shadowMap.needsUpdate = false
    gl.setRenderTarget(this.mirror); gl.clear(); gl.render(this.world, e); gl.setRenderTarget(null)
    gl.shadowMap.needsUpdate = auto; hidden.forEach(o => { o.visible = true })
  }

  stop() { this.mirror.dispose() }
}

/** Finds each chip of bark in the merged mesh, and gives its corners the chip's middle and a random number. */
function loosenUp(g: THREE.BufferGeometry) {
  if (g.attributes.mid) return
  const p = g.attributes.position, idx = g.index!, up = new Int32Array(p.count).map((_, i) => i), seen = new Map<string, number>()
  const root = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i] } return i }
  const join = (a: number, b: number) => { a = root(a); b = root(b); if (a !== b) up[a] = b }
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`, o = seen.get(k); if (o === undefined) seen.set(k, i); else join(i, o) }
  for (let i = 0; i < idx.count; i += 3) { join(idx.getX(i), idx.getX(i + 1)); join(idx.getX(i), idx.getX(i + 2)) }
  const sum = new Float32Array(p.count * 4), mid = new Float32Array(p.count * 4)
  for (let i = 0; i < p.count; i++) { const r = root(i) * 4; sum[r] += p.getX(i); sum[r + 1] += p.getY(i); sum[r + 2] += p.getZ(i); sum[r + 3]++ }
  for (let i = 0; i < p.count; i++) { const r = root(i), o = r * 4, n = sum[o + 3]; mid.set([sum[o] / n, sum[o + 1] / n, sum[o + 2] / n, (Math.imul(r + 1, 2654435761) >>> 0) / 4294967296], i * 4) }
  g.setAttribute('mid', new THREE.BufferAttribute(mid, 4))
}
