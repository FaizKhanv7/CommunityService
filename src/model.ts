/**
 * Shows the example house as a real 3D model. The model is built in Blender by blender/house.py, in feet,
 * and shares its coordinates with the ember simulation, so every flame and ember lands where the simulation put it.
 */
import * as THREE from 'three'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { P2, P3 } from '../shared/geometry.ts'
import type { Kind } from '../shared/hazards.ts'
import type { Scene } from '../shared/scene.ts'
import { FIVE_FT } from './house.ts'
import type { Storm } from '../shared/storm.ts'
import { EXAMPLE_BLOCKS } from '../shared/example.ts'
import { COUNT, HOME, lampsOf, plant, Play, TONGUES, type Pose, type Setup, type Tell } from './replay.ts'
import { StormView } from './stormview.ts'

/** The house in its own feet: along the front wall, into the house, up. */
const LEFT = -22, RIGHT = 31.35, DEEP = 26

export interface View { eye: P3; at: P3 }
export interface Shot {
  view: View
  time: number
  /** 0 is a grey day, 1 is dusk. */
  dusk: number
  /** How strongly the distant wildfire lights the sky. */
  glow: number
  /** How much of the five-foot line has been painted, 0 to 1. */
  line: number
  fixed: ReadonlySet<Kind>
  fire: { w: number; h: number; pixels: Uint8Array }
  lamps: Float32Array
  embers: Float32Array; awake: number
  /** Any danger but fire. */
  storm?: Storm | null
}

/** Which objects belong to which hazard, and what takes their place once it is fixed. */
const PARTS: Partial<Record<Kind, { gone: string[]; there: string[] }>> = {
  mulch: { gone: ['mulch', 'mulch_bed'], there: ['fix_mulch', 'fix_mulch_bed'] },
  needles: { gone: ['needles', 'needles_drift'], there: [] },
  firewood: { gone: [...[0, 1, 2, 3, 4].flatMap(r => [0, 1, 2].map(i => `log_${r}${i}`)), 'stake_0', 'stake_1'], there: ['fix_firewood'] },
  shrub: { gone: ['shrub_a', 'shrub_b', 'shrub_c', 'shrub_d'], there: [] },
  fence: { gone: ['fence_near'], there: ['fix_fence'] },
  bins: { gone: ['bin_cart', 'bin_tub'], there: [] },
  furniture: { gone: ['chair', 'chair_cushion'], there: [] },
  pots: { gone: ['pot_a', 'pot_a_leaf', 'pot_b', 'pot_b_leaf'], there: [] },
}

let loading: Promise<THREE.Group> | null = null
export function loadHouse() {
  return loading ??= new Promise<THREE.Group>((done, fail) => {
    const loader = new GLTFLoader()
    loader.setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/'))
    loader.load('/example/house.glb', g => done(g.scene), undefined, e => { loading = null; fail(e) })
  })
}

const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return noise(p)*.5 + noise(p*2.1+7.)*.27 + noise(p*4.3+3.)*.15 + noise(p*8.7+1.)*.08; }`

const SKY_V = `varying vec3 dir; void main(){ dir = position; vec4 q = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = q.xyww; }`
/** `wild` points at the wildfire. */
const SKY_F = `varying vec3 dir; uniform float dusk, glow, time, gloom, haste; uniform vec3 wild; ${NOISE}
void main(){
  vec3 d = normalize(dir); float up = max(d.y, 0.);
  vec2 q = d.xz / (up + .22); float cloud = fbm(q*1.1 + time*.004), wisp = fbm(q*vec2(.7, 2.2) + 9. - time*.006);
  vec3 day = mix(vec3(.80,.83,.86), vec3(.60,.67,.75), smoothstep(0., .8, up)) * (.9 + .16*cloud);
  vec3 night = mix(vec3(.13,.14,.20), vec3(.03,.045,.085), smoothstep(0., .6, up)); night += vec3(.05,.045,.055) * (cloud-.45);
  float near = pow(max(0., dot(normalize(vec3(d.x, 0., d.z)), wild))*.5+.5, 2.2), low = exp(-up*3.2);
  vec3 fire = mix(vec3(.55,.13,.07), vec3(1.,.36,.13), low*near) * (low*.95 + .28*smoothstep(.35,.75,cloud)) * (.18+near);
  float smoke = smoothstep(.42, .78, wisp) * exp(-up*1.7) * near;
  vec3 c = night + fire*glow; c = mix(c, vec3(.13,.075,.07) + fire*.28*glow, smoke*.65*glow);
  // Storm clouds: low, heavy and moving.
  if (gloom > 0.) { vec2 r = d.xz/(up + .16) + vec2(-.05, .012)*time*haste*.25; float big = fbm(r*.8), small = fbm(r*2.7 + big*2.); float lump = smoothstep(.25, .8, big*.7 + small*.3);
    vec3 grey = mix(vec3(.15,.17,.195), vec3(.44,.47,.50), lump); grey = mix(grey, vec3(.40,.43,.455), exp(-up*7.)*.8); day = mix(day, grey, gloom); }
  gl_FragColor = vec4(mix(day, c, dusk), 1.);
  #include <colorspace_fragment>
}`

const FLAME_V = `attribute vec4 foot; attribute vec2 burn; varying vec2 at; varying float hot, seed;
void main(){ vec3 q = foot.xyz; q.z = -q.z; vec3 to = cameraPosition - q; to = normalize(vec3(to.x, 0., to.z)); vec3 side = vec3(to.z, 0., -to.x);
  q += side*(position.x-.5)*foot.w*1.15 + vec3(0., (position.y*1.5-.15)*foot.w, 0.) + to*.7;
  at = position.xy; hot = burn.x; seed = burn.y; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`
const FLAME_F = `varying vec2 at; varying float hot, seed; uniform float time; ${NOISE}
void main(){
  float x = (at.x-.5)*2., up = at.y, lean = (noise(vec2(seed*50., up*2. - time*1.7))-.5)*up*.9;
  vec2 q = vec2((x+lean)*2.7 + seed*61., up*2.1 - time*2.3 + seed*13.);
  float tongue = noise(q)*.5 + noise(q*2.3+7.)*.32 + noise(q*5.1+3.)*.18, wall = 1. - (x+lean*.6)*(x+lean*.6), cut = up*.62 + .2 + (1.-wall)*.42;
  float heat = smoothstep(cut, cut+.36, tongue) * smoothstep(0., .25, wall) * smoothstep(0., .1, up) * hot;
  vec3 c = mix(vec3(.85,.08,.008), vec3(1.35,.36,.03), smoothstep(.1,.45,heat)); c = mix(c, vec3(1.75,.86,.2), smoothstep(.55,1.,heat));
  float a = smoothstep(.02, .5, heat) * .85; gl_FragColor = vec4(pow(c / (1. + max(vec3(0), c-.6)*.55), vec3(1./2.2)) * a, a);
}`

const EMBER_V = `attribute vec3 head, tail; attribute vec2 look; uniform vec2 size; varying float side, bright;
void main(){ vec4 a = projectionMatrix * viewMatrix * vec4(head.xy, -head.z, 1.), b = projectionMatrix * viewMatrix * vec4(tail.xy, -tail.z, 1.);
  side = position.y; bright = look.y;
  if (a.w < 1. || b.w < 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec2 p = a.xy/a.w*size, q = b.xy/b.w*size, d = p-q; float l = max(length(d), .001), wide = min(4.5, look.x*26./a.w + .7); d /= l;
  if (l > size.x*.35) bright = 0.;
  vec2 at = mix(p + d*wide*.5, q - d*wide*.5, position.x) + vec2(-d.y, d.x)*(position.y-.5)*wide*2.;
  gl_Position = vec4(at/size, mix(a.z/a.w, b.z/b.w, position.x), 1.); }`
const EMBER_F = `varying float side, bright; void main(){ float e = 1.-abs(side*2.-1.); gl_FragColor = vec4(mix(vec3(1.,.42,.08), vec3(1.,.85,.6), e*bright), smoothstep(0.,.5,e)*bright); }`

const LINE_V = `attribute float along; varying float s; varying vec2 where; void main(){ s = along; vec4 w = modelMatrix * vec4(position, 1.); where = w.xz; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z -= .0016*gl_Position.w; }`
const LINE_F = `varying float s; varying vec2 where; uniform float line, dusk; ${NOISE}
void main(){ if (s > line || noise(where*9.) < .16) discard; gl_FragColor = vec4(vec3(1., .31, .597) * mix(1., .93, dusk), smoothstep(0., .012, line - s) * .96); }`

/** Everything on the graphics card for one canvas. */
export class Model {
  private gl: THREE.WebGLRenderer
  private world = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(40, 1.5, 1, 2500)
  private objects = new Map<string, THREE.Object3D>()
  private u = { time: { value: 0 }, dusk: { value: 0 }, glow: { value: 0 }, line: { value: 0 }, size: { value: new THREE.Vector2(1, 1) }, gloom: { value: 0 }, haste: { value: 1 }, wild: { value: new THREE.Vector3(-0.55, 0, -0.83).normalize() } }
  private onFire: Record<string, THREE.IUniform>
  private fireTex = new THREE.DataTexture(new Uint8Array(2), 1, 1, THREE.RGFormat)
  private sky = new THREE.HemisphereLight(); private sun = new THREE.DirectionalLight(); private lamps: THREE.PointLight[] = []
  private feet = new THREE.InstancedInterleavedBuffer(new Float32Array(TONGUES * 6), 6); private flames: THREE.InstancedBufferGeometry
  private trails = new THREE.InstancedInterleavedBuffer(new Float32Array(COUNT * 8), 8); private sparks: THREE.InstancedBufferGeometry
  private showing = ''; private shadowAt = -1; private view3d: StormView; private last: Storm | null = null; private frame = 0

  constructor(private canvas: HTMLCanvasElement, house: THREE.Group, private scene: Scene) {
    const gl = this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    gl.toneMapping = THREE.AgXToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = false
    const { cam } = scene, inverse = new THREE.DataTexture(scene.Z.map(z => 1 / z), scene.w, scene.h, THREE.RedFormat, THREE.FloatType)
    inverse.needsUpdate = true
    this.fireTex.minFilter = this.fireTex.magFilter = THREE.LinearFilter
    this.onFire = { fireMap: { value: this.fireTex }, nearMap: { value: inverse }, lens: { value: new THREE.Vector4(cam.f, cam.horizon, cam.eye, cam.aspect) }, time: this.u.time }

    this.view3d = new StormView(this.world, this.objects, scene, EXAMPLE_BLOCKS); this.u.gloom = this.view3d.gloom as { value: number }; this.u.haste = this.view3d.haste as { value: number }

    // Meshes are shared between screens, so work on copies of the materials.
    const root = house.clone(true), done = new Map<THREE.Material, THREE.Material>()
    root.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return
      const name = o.name, plantish = /^(shrub|pine|oaks|grass|pot_._leaf)/.test(name)
      let m = done.get(o.material as THREE.Material) as THREE.MeshStandardMaterial | undefined
      if (!m) done.set(o.material as THREE.Material, m = this.scorch((o.material as THREE.MeshStandardMaterial).clone(), name, o))
      if (name === 'mulch') m = this.scorch((o.material as THREE.MeshStandardMaterial).clone(), name, o)
      if (plantish) { m = this.scorch((o.material as THREE.MeshStandardMaterial).clone(), name, o, true); round(o, name) }
      o.material = m; o.receiveShadow = true; o.castShadow = !/^(grass|ground|hills|oaks|path|mulch|fix_mulch|needles)/.test(name)
      this.objects.set(name, o)
    })
    this.world.add(root)

    const uniforms = this.u, dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({ vertexShader: SKY_V, fragmentShader: SKY_F, uniforms, side: THREE.BackSide, depthWrite: false, toneMapped: false }))
    dome.frustumCulled = false; dome.renderOrder = -1; this.world.add(dome)
    this.world.fog = new THREE.Fog(0xffffff, 90, 900)

    const f = scene.footing, spot = (s: number, into: number, y: number) => new THREE.Vector3(...three(place(scene, s, into, y)))
    this.sun.position.copy(spot(-20, -46, 42)); this.sun.target.position.copy(spot(12, 8, 0)); this.sun.castShadow = true
    const sc = this.sun.shadow; sc.mapSize.set(2048, 2048); sc.bias = -0.0006; sc.normalBias = 0.12; Object.assign(sc.camera, { left: -52, right: 52, top: 42, bottom: -42, near: 1, far: 170 }); sc.radius = 3
    this.world.add(this.sky, this.sun, this.sun.target)
    for (let i = 0; i < 8; i++) { const l = new THREE.PointLight(0xff7a2a, 0, 46, 1.7); this.lamps.push(l); this.world.add(l) }

    const quad = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3), index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1)
    const many = (buf: THREE.InstancedInterleavedBuffer, attrs: [string, number, number][], mat: THREE.ShaderMaterialParameters, order: number) => {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', quad); g.setIndex(index); buf.setUsage(THREE.DynamicDrawUsage)
      for (const [n, size, at] of attrs) g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, size, at))
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, ...mat })); m.frustumCulled = false; m.renderOrder = order; this.world.add(m)
      return g
    }
    this.flames = many(this.feet, [['foot', 4, 0], ['burn', 2, 4]], { vertexShader: FLAME_V, fragmentShader: FLAME_F, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, 3)
    this.sparks = many(this.trails, [['head', 3, 0], ['tail', 3, 3], ['look', 2, 6]], { vertexShader: EMBER_V, fragmentShader: EMBER_F, blending: THREE.AdditiveBlending }, 4)
    const paint = new THREE.Mesh(this.paintLine(f.length), new THREE.ShaderMaterial({ uniforms, vertexShader: LINE_V, fragmentShader: LINE_F, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); paint.renderOrder = 2; this.world.add(paint)
  }

  /** Lets the simulation's fire char and light the surface it is burning. */
  private scorch(m: THREE.MeshStandardMaterial, name: string, o: THREE.Mesh, leafy = false) {
    if (name !== 'mulch' && !leafy) name = ''
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.onFire)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 spot;').replace('#include <project_vertex>', '#include <project_vertex>\nspot = (modelMatrix * vec4(transformed, 1.)).xyz;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 spot; uniform sampler2D fireMap, nearMap; uniform vec4 lens; uniform float time; ${NOISE.replace(/\b(hash|noise|fbm)\b/g, 'ff_$1')}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  float ffHeat = 0.; { float z = -spot.z; vec2 q = vec2(.5 + lens.x*spot.x/z, (lens.y + lens.x*(lens.z-spot.y)/z)/lens.w);
    if (z > 2. && q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1. && abs(1./texture2D(nearMap, q).r - z) < ${leafy ? '3.4' : '1.1'}) ffHeat = texture2D(fireMap, q).r; }
  diffuseColor.rgb *= 1. - .82*smoothstep(.25, .95, ffHeat);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { float n = ff_noise(spot.xz*5. + spot.y*4. + time*.7)*.6 + ff_noise(spot.xz*17. + spot.y*13. - time*1.4)*.4; totalEmissiveRadiance += vec3(2.6, .55, .06) * smoothstep(.05, .5, ffHeat) * smoothstep(.45, .8, n); }`)
      // Leaves are lit as part of a round bush, so both faces of a leaf use the same direction.
      if (leafy) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      this.view3d.patch(s, name, o, leafy)
    }
    m.customProgramCacheKey = () => `ff${leafy}${name === 'mulch'}`
    if (leafy) m.side = THREE.DoubleSide
    return m
  }

  /** The five-foot line all the way round the house, and the words beside it. */
  private paintLine(wall: number) {
    const at: P2[] = [], put = (s: number, d: number) => at.push([s, d]), corner = (s: number, d: number, from: number) => { for (let i = 0; i <= 12; i++) { const a = from + i / 12 * Math.PI / 2; put(s + Math.sin(a) * 5, d - Math.cos(a) * 5) } }
    const run = (a: P2, b: P2) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let i = 1; i < n; i++) put(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) }
    run([LEFT, -5], [RIGHT, -5]); corner(RIGHT, 0, 0); run([RIGHT + 5, 0], [RIGHT + 5, DEEP]); corner(RIGHT, DEEP, Math.PI / 2); run([RIGHT, DEEP + 5], [LEFT, DEEP + 5]); corner(LEFT, DEEP, Math.PI); run([LEFT - 5, DEEP], [LEFT - 5, 0]); corner(LEFT, 0, Math.PI * 1.5); at.push(at[0])
    const pos: number[] = [], how: number[] = []
    const ribbon = (pts: P2[], wide: number, from: number, to: number) => {
      let total = 0; const len = pts.map((p, i) => i ? total += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0)
      const side = pts.map((_, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l * wide / 2, (b[0] - a[0]) / l * wide / 2] })
      for (let i = 0; i + 1 < pts.length; i++) for (const [k, o] of [[i, 1], [i + 1, 1], [i, -1], [i, -1], [i + 1, 1], [i + 1, -1]] as const) {
        const s = pts[k][0] + side[k][0] * o, d = pts[k][1] + side[k][1] * o, bed = s > 0 && s < 33 && d < 0 && d > -5.6 ? 0.24 : 0.12
        pos.push(...three(place(this.scene, s, d, bed))); how.push(from + (to - from) * len[k] / total)
      }
    }
    ribbon(at, 0.62, 0, 0.9)
    FIVE_FT.forEach((stroke, i) => {
      const pts = stroke.flatMap((p, k) => k ? [1, 2, 3, 4].map(t => [stroke[k - 1][0] + (p[0] - stroke[k - 1][0]) * t / 4, stroke[k - 1][1] + (p[1] - stroke[k - 1][1]) * t / 4] as P2) : [p])
      ribbon(pts.map(([u, v]) => [wall * 0.42 + (u - 2.3) * 1.5, -9.7 + v * 1.25]), 0.42, 0.9 + i * 0.02, 0.92 + i * 0.02)
    })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('along', new THREE.Float32BufferAttribute(how, 1))
    return g
  }

  /** Points the camera. On a tall phone the subject sits above the words. */
  aim({ eye, at }: View) {
    const W = this.canvas.clientWidth || 1, H = this.canvas.clientHeight || 1, tall = W < H * 0.9, c = this.camera
    c.aspect = W / H
    // A phone's 65 degree width of view, unless the screen is too tall for that.
    c.fov = tall ? 62 : Math.min(52, 2 * Math.atan(Math.tan(33 * Math.PI / 180) / c.aspect) * 180 / Math.PI)
    if (tall) c.setViewOffset(W, H, 0, H * 0.14, W, H); else c.clearViewOffset()
    c.position.set(...three(eye)); c.lookAt(...three(at)); c.updateProjectionMatrix(); c.updateMatrixWorld()
  }

  get wide() { return this.canvas.clientWidth > this.canvas.clientHeight * 1.7 }

  /** Where a point of the house lands on the canvas, from 0 to 1 each way. */
  onScreen(p: P3): P2 { const v = new THREE.Vector3(...three(p)).project(this.camera); return [v.x / 2 + 0.5, 0.5 - v.y / 2] }

  draw({ view, time, dusk, glow, line, fixed, fire, lamps, embers: p, awake, storm = null }: Shot) {
    const { gl, canvas, u } = this, W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(devicePixelRatio, 1.75)
    if (!W || !H) return
    if (canvas.width !== Math.floor(W * dpr) || canvas.height !== Math.floor(H * dpr)) { gl.setPixelRatio(dpr); gl.setSize(W, H, false) }
    if (storm !== this.last) { this.view3d.reset(); this.last = storm; this.showing = '-' }
    this.aim(view)
    if (storm?.danger === 'quake') { const { along: a, out: o } = this.scene.footing, [x, y, z] = storm.ground; this.camera.position.x -= (a[0] * x + o[0] * z) * 2.2; this.camera.position.y -= y * 2.2; this.camera.position.z += (a[1] * x + o[1] * z) * 2.2; this.camera.updateMatrixWorld() }
    u.time.value = time % 1000; u.dusk.value = dusk; u.glow.value = glow; u.line.value = line; u.size.value.set(W, H)

    const mix = (a: number, b: number) => a + (b - a) * dusk
    this.sky.color.setRGB(mix(0.86, 0.2 + 0.1 * glow), mix(0.92, 0.23), mix(1, 0.4)); this.sky.groundColor.setRGB(mix(0.5, 0.1 + 0.07 * glow), mix(0.43, 0.07), mix(0.34, 0.07)); this.sky.intensity = mix(2.5, 1.35)
    this.sun.color.setRGB(1, mix(0.94, 0.42), mix(0.85, 0.2)); this.sun.intensity = mix(1.9, 0.12 + 1.15 * glow)
    ;(this.world.fog as THREE.Fog).color.setRGB(mix(0.6, 0.05 + 0.2 * glow), mix(0.64, 0.05 + 0.045 * glow), mix(0.68, 0.08 + 0.01 * glow))
    gl.toneMappingExposure = storm ? 1.3 : mix(1.0, 1.15)

    // Under heavy cloud the light is even and grey, and shadows all but disappear.
    const moving = this.view3d.update(storm, time, this.camera, W, H), g = this.view3d.gloom.value as number, white = storm?.danger === 'snow' ? 1 : 0, to = (c: THREE.Color, r: number, gr: number, b: number) => c.lerp(new THREE.Color(r, gr, b), g)
    if (storm) { this.sky.intensity = 1.5; this.sun.intensity = 3.3 }
    if (g > 0) { to(this.sky.color, 0.62, 0.69, 0.76); to(this.sky.groundColor, 0.3 + 0.35 * white, 0.29 + 0.37 * white, 0.27 + 0.42 * white); this.sky.intensity += (1.45 + 0.95 * white - this.sky.intensity) * g; to(this.sun.color, 0.8, 0.87, 0.95); this.sun.intensity += (0.95 - this.sun.intensity) * g; to((this.world.fog as THREE.Fog).color, 0.4, 0.43, 0.455) }
    const thick = storm && (storm.danger === 'rain' ? 0.45 + storm.level / 9 : storm.danger === 'snow' ? 0.9 : storm.danger === 'wind' ? 0.12 : 0.06) || 0; Object.assign(this.world.fog!, { near: 90 - 70 * thick * g, far: 900 - 760 * Math.min(1, thick * g * 1.1) })

    const now = [...fixed].sort().join()
    if (now !== this.showing || this.shadowAt < 0) {
      for (const [kind, part] of Object.entries(PARTS)) { const f = fixed.has(kind as Kind); for (const n of part!.gone) this.show(n, !f); for (const n of part!.there) this.show(n, f) }
      this.showing = now; this.shadowAt = 1; gl.shadowMap.needsUpdate = true
    }
    if (moving && ++this.frame % 3 === 0) gl.shadowMap.needsUpdate = true

    const tex = this.fireTex
    if (tex.image.width !== fire.w || tex.image.height !== fire.h) { tex.dispose(); tex.image = { width: fire.w, height: fire.h, data: new Uint8Array(fire.pixels) } } else (tex.image.data as Uint8Array).set(fire.pixels)
    tex.unpackAlignment = 1; tex.needsUpdate = true
    this.flames.instanceCount = plant(this.scene, fire, this.feet.array as Float32Array); this.feet.needsUpdate = true
    this.lamps.forEach((l, i) => { const [x, y, z, power] = lamps.subarray(i * 4, i * 4 + 4); l.position.set(x, y + 0.6, -(z - 1.6)); l.intensity = power * 24 * (0.86 + 0.14 * Math.sin(time * 11 + i * 2.1) * Math.sin(time * 7.3 + i)) })

    const t = this.trails.array as Float32Array
    let n = 0
    for (let k = 0; k < Math.min(COUNT, awake); k++) {
      const o = k * 8, fade = Math.min(1, p[o + 6] * 4)
      if (p[o + 6] < 0) continue
      t.set([p[o], p[o + 1], p[o + 2], p[o] - p[o + 3] * 0.024, p[o + 1] - p[o + 4] * 0.024, p[o + 2] - p[o + 5] * 0.024, 0.7 + p[o + 7], fade * (0.55 + 0.45 * p[o + 7])], n++ * 8)
    }
    this.sparks.instanceCount = n; this.trails.needsUpdate = true
    this.view3d.reflect(gl, this.camera, W, H)
    gl.render(this.world, this.camera)
  }

  private show(name: string, on: boolean) { const o = this.objects.get(name); if (o) o.visible = on }

  /** Frees the graphics card. The meshes themselves are kept for the next screen. */
  stop() { this.view3d.stop(); this.gl.dispose() }
}

/** From the house's own feet to the simulation's. */
export function place(scene: Scene, s: number, into: number, up: number): P3 {
  const { a, along, out } = scene.footing
  return [a[0] + along[0] * s - out[0] * into, up, a[1] + along[1] * s - out[1] * into]
}
const three = ([x, y, z]: P3): P3 => [x, y, -z]

/** Gives a bush made of flat leaves the soft shading of a round one. */
function round(o: THREE.Mesh, name: string) {
  const g = o.geometry
  if (g.userData.round) return
  g.computeBoundingBox()
  const p = g.attributes.position, b = g.boundingBox!, c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).multiplyScalar(0.5), n = new Float32Array(p.count * 3), v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    if (name === 'grass' || name === 'oaks') v.set(0, 1, 0)
    else v.set((p.getX(i) - c.x) / r.x, (p.getY(i) - c.y) / r.y + 0.35, (p.getZ(i) - c.z) / r.z).normalize()
    n.set([v.x, v.y, v.z], i * 3)
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.userData.round = true
}

const hold = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

const NO_FIRE = { w: 1, h: 1, pixels: new Uint8Array(2) }, NO_LAMPS = new Float32Array(32)

/** The replay screen for the example house. You can go all the way round this one. */
export class HouseReplay {
  private model: Model; private play: Play; private raf = 0; private last = 0; private touched = false
  aim: Pose = { ...HOME }; private pose: Pose = { ...HOME }
  /** Degrees turned for each pixel dragged. */
  readonly drag = 0.24

  constructor(canvas: HTMLCanvasElement, house: THREE.Group, private scene: Scene, private kinds: Kind[], setup: Setup, private still: boolean, tell: Tell) {
    this.model = new Model(canvas, house, scene); this.play = new Play(scene, kinds, setup, still, tell, true); this.raf = requestAnimationFrame(this.tick)
  }

  set(change: Partial<Setup>, again = false) { this.play.set(change, again) }
  look(change: Partial<Pose>) { const a = { ...this.aim, ...change }; this.touched = true; this.aim = { turn: a.turn, rise: hold(a.rise, -6, 62), near: hold(a.near, -0.2, 0.75) } }

  private view({ turn, rise, near }: Pose): View {
    const az = (32 - turn) * Math.PI / 180, round = (1 - Math.cos(az)) / 2, up = (9 + rise + 13 * Math.min(1, round * 2)) * Math.PI / 180, mid = [14.5 - 9.5 * round, 3.5 + 9.5 * round, 4.4 + 0.6 * round], back = this.model.wide ? 53 : 44
    let r = back - near * (back - 3)
    const at = () => [mid[0] + r * Math.cos(up) * Math.sin(az), mid[1] - r * Math.cos(up) * Math.cos(az)]
    // Never end up inside the walls, and stand well back and higher up at the sides and behind.
    const gap = 30 - 32 * near
    while (r < 90) { const [s, d] = at(); if (s < LEFT - gap || s > RIGHT + gap || d < -7 || d > DEEP + gap) break; r += 0.25 }
    const [s, d] = at()
    return { eye: place(this.scene, s, d, Math.max(1.6, mid[2] + r * Math.sin(up))), at: place(this.scene, mid[0], mid[1], mid[2]) }
  }

  private tick = (now: number) => {
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000); this.last = now
    this.play.on(dt)
    // Until someone takes hold of it, drift slowly so the depth is easy to see.
    const { clock: t, run, storm } = this.play, ease = this.still ? 1 : 1 - Math.exp(-dt * 7), aim = this.touched || this.still ? this.aim : { turn: Math.sin(t * 0.16) * 24, rise: 3 * Math.sin(t * 0.11), near: 0.1 * Math.min(1, t / 8) }, p = this.pose
    this.pose = { turn: p.turn + (aim.turn - p.turn) * ease, rise: p.rise + (aim.rise - p.rise) * ease, near: p.near + (aim.near - p.near) * ease }
    const fixed = new Set([...this.play.setup.fixed].map(i => this.kinds[i])), shot = { view: this.view(this.pose), time: this.still ? 0 : now / 1000, line: 0, fixed }
    if (storm) this.model.draw({ ...shot, dusk: 0, glow: 0, fire: NO_FIRE, lamps: NO_LAMPS, embers: NO_LAMPS, awake: 0, storm })
    else if (run) this.model.draw({ ...shot, dusk: this.still ? 1 : Math.min(1, 0.25 + t / 1.6), glow: 0.8, fire: run.fire, lamps: lampsOf(run.fire), embers: run.embers.p, awake: this.still ? COUNT : 60 + t * 260 })
    this.raf = requestAnimationFrame(this.tick)
  }
  stop() { cancelAnimationFrame(this.raf); this.model.stop() }
}
