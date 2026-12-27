/** Draws the photo at dusk with embers in the air and fire on whatever caught. Plain WebGL 2. */
import { toPhoto, toWorld } from '../shared/geometry.ts'
import { Embers, type Wind } from '../shared/embers.ts'
import { Fire } from '../shared/fire.ts'
import type { Kind } from '../shared/hazards.ts'
import { facingOf, type Scene } from '../shared/scene.ts'
import type { Danger, Size } from '../shared/dangers.ts'
import { EXAMPLE_BLOCKS, EXAMPLE_BUSHES, EXAMPLE_PIECES } from '../shared/example.ts'
import { blocksOf, piecesOf, sizeOf, Storm } from '../shared/storm.ts'
import { behindOf } from './behind.ts'
import { StormPhoto } from './stormphoto.ts'

export interface Frame { x: number; y: number; w: number; h: number }

const QUAD = `#version 300 es
in vec2 p; uniform vec4 frame; uniform vec2 size; out vec2 uv; out float down, edge, mag;
void main(){ vec2 px = p * size; down = p.y; uv = (px - frame.xy) / frame.zw; edge = 0.; mag = 1.; gl_Position = vec4(p.x*2.-1., 1.-p.y*2., 0, 1); }`

const PHOTO = `#version 300 es
precision highp float;
in vec2 uv; in float down, edge, mag; out vec4 o;
uniform sampler2D photo, dist, fire, facing; uniform float time, dusk, paper, glow, shade, aspect, focal, horizon, eye, rim, painted, unit; uniform vec4 lamp[8];
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return noise(p)*.55 + noise(p*2.1+7.)*.3 + noise(p*4.3+3.)*.15; }
vec3 world(vec2 q){ float z = 1. / texture(dist, q).r; return vec3((q.x-.5)*z/focal, eye-(q.y*aspect-horizon)*z/focal, z); }
void main(){
  if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) { o = vec4(mix(vec3(.055,.075,.106), vec3(1), paper), 1); return; }
  // Where the surface jumps from near to far there is nothing to see in between, so open a gap instead of stretching the photo.
  float dense = abs(determinant(mat2(dFdx(uv), dFdy(uv)))) * unit * mag * mag;
  vec4 shot = texture(photo, uv);
  if (shot.a < .5 || (edge > .008 && dense < .5)) discard;
  vec3 day = shot.rgb, lin = pow(day, vec3(2.2));
  float grey = dot(lin, vec3(.2,.7,.1));
  vec3 night = mix(lin, vec3(grey), .35) * vec3(.085,.115,.21);
  vec3 c = mix(lin, night, dusk);
  vec3 w = world(uv), n = normalize(texture(facing, uv).rgb + vec3(0, 0, -1e-4));
  float flick = .82 + .3*noise(vec2(time*7., 1.));
  for (int i = 0; i < 8; i++) {
    if (lamp[i].w <= 0.) continue;
    vec3 d = lamp[i].xyz - w; float r2 = dot(d,d);
    float face = max(0., dot(n, normalize(d)))*.8 + .2;
    c += lin * vec3(1., .40, .11) * lamp[i].w * face * flick * 5.5 / (3. + r2);
  }
  vec4 here = texture(fire, uv);
  float t = 1. / texture(dist, uv).r;
  // The wildfire itself, behind the hills. Bright sky takes the light and the dark hills stay dark.
  float away = smoothstep(.05, .13, lin.b - lin.r) * smoothstep(.12, .3, grey) * smoothstep(.31, .26, uv.y) * smoothstep(30., 60., t) * glow, smoke = fbm(vec2(uv.x*7. - time*.03, uv.y*16. + time*.02));
  vec2 g = (uv - vec2(.2, .23)) / vec2(.34, .13);
  c = mix(c, c*vec3(.6,.42,.45), away) + (vec3(.95,.2,.018)*exp(-dot(g,g)) * (.2 + 1.1*smoke) + vec3(.07,.014,.006)*smoke) * away * (.92 + .12*noise(vec2(time*2.5, 4.)));
  // Embers glowing in the material itself.
  float bed = here.r * smoothstep(.42, .8, fbm(uv*vec2(420., 420.*aspect) + time*.12)) ;
  c = mix(c, c*.35, here.r*.6);
  c += vec3(1., .30, .05) * bed * 1.5 * min(1., painted + .5);
  // Flames: look down the photo for something burning below this spot.
  float heat = 0.;
  float foot = focal / (t * aspect), jitter = hash(gl_FragCoord.xy);
  for (int k = 0; k < 18; k++) {
    float up = k == 0 ? 0. : (float(k) + jitter - .5)*.23;
    float sway = (fbm(vec2(uv.x*60., uv.y*60.*aspect + time*2.6)) - .5) * up * .4;
    vec2 q = uv + vec2(sway*foot*aspect, up*foot);
    if (q.y > 1.) break;
    vec4 b = texture(fire, q); float tall = b.g*4.;
    if (tall <= 0. || up > tall) continue;
    float tongue = fbm(vec2(q.x*95., uv.y*42.*aspect + time*4.2));
    tongue = tongue*.72 + noise(vec2(q.x*310., uv.y*120.*aspect + time*10.))*.28;
    float v = smoothstep(.15,.9,b.r) * smoothstep(up/tall*.52+.24, up/tall*.52+.68, tongue);
    heat = max(heat, v);
  }
  heat *= painted;
  // Red where a tongue thins out, orange through the body, pale only at the hottest core.
  vec3 flame = mix(vec3(.85,.08,.008), vec3(1.35,.36,.03), smoothstep(.12,.5,heat));
  flame = mix(flame, vec3(1.75,.86,.2), smoothstep(.55,1.,heat));
  c = c*(1.-heat*.7) + flame*smoothstep(.03,.55,heat);
  c *= 1. - shade*smoothstep(.55, 1., down);
  c = c / (1. + max(vec3(0), c-.6)*.55);
  c = pow(c, vec3(1./2.2));
  // The photo ends somewhere. Let it fall off into the dark when you look past its edge.
  vec2 b = min(uv, 1.-uv);
  o = vec4(mix(vec3(.055,.075,.106), c, mix(1., smoothstep(0., .06, b.x) * smoothstep(0., .06, b.y), rim)), 1);
}`

/** Moves a point the way the camera has moved, then puts it on the screen. */
const VIEW = `uniform vec4 frame; uniform vec2 size; uniform mat3 turn; uniform vec3 pivot, shift; uniform float focal, horizon, eye, aspect;
vec3 moved(vec3 q){ return turn*(q - pivot) + pivot - shift; }
vec4 onScreen(vec3 q){ float z = q.z; vec2 at = vec2(.5 + focal*q.x/z, (horizon + focal*(eye - q.y)/z)/aspect) * frame.zw + frame.xy;
  return vec4((at.x/size.x*2.-1.)*z, (1.-at.y/size.y*2.)*z, (401.*z - 800.)/399., z); }`

const RELIEF = `#version 300 es
precision highp float; uniform sampler2D dist; uniform ivec2 grid; ${VIEW}
out vec2 uv; out float down, edge, mag;
float iz(ivec2 g){ return texelFetch(dist, clamp(g, ivec2(0), grid-1), 0).r; }
void main(){
  ivec2 g = ivec2(gl_VertexID % grid.x, gl_VertexID / grid.x);
  uv = (vec2(g)+.5)/vec2(grid); if (g.x == 0) uv.x = 0.; if (g.y == 0) uv.y = 0.; if (g.x == grid.x-1) uv.x = 1.; if (g.y == grid.y-1) uv.y = 1.;
  float d = iz(g), z = 1./d; edge = 0.;
  // Going down the photo, flat ground gets nearer at a steady rate. Only a change faster than that is a real edge.
  float ground = 1.2*aspect/(float(grid.y)*focal*eye);
  for (int k = -1; k <= 1; k += 2) edge = max(edge, max(abs(iz(g+ivec2(k,0)) - d), abs(iz(g+ivec2(0,k)) - d) - ground) * z);
  vec3 q = moved(vec3((uv.x-.5)*z/focal, eye - (uv.y*aspect-horizon)*z/focal, z));
  mag = z / max(q.z, 1.); gl_Position = onScreen(q); down = .5 - .5*gl_Position.y/gl_Position.w;
}`

/** Upright flames, for when the camera is off to one side and paint on the photo would look flat. */
const TONGUE = `#version 300 es
precision highp float; in vec2 p; in vec4 foot; in vec2 burn; ${VIEW}
out vec2 at; out float hot, seed;
void main(){ vec3 q = moved(foot.xyz); float tall = foot.w; q += vec3((p.x-.5)*tall*1.15, (p.y*1.5-.15)*tall, -1.7); at = p; hot = burn.x; seed = burn.y; gl_Position = onScreen(q); }`
const TONGUE_COLOR = `#version 300 es
precision highp float; in vec2 at; in float hot, seed; uniform float time, painted; out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  float x = (at.x-.5)*2., up = at.y, lean = (noise(vec2(seed*50., up*2. - time*1.7))-.5)*up*.9;
  vec2 q = vec2((x+lean)*2.7 + seed*61., up*2.1 - time*2.3 + seed*13.);
  float tongue = noise(q)*.5 + noise(q*2.3+7.)*.32 + noise(q*5.1+3.)*.18, wall = 1. - (x+lean*.6)*(x+lean*.6);
  float cut = up*.62 + .2 + (1.-wall)*.42;
  float heat = smoothstep(cut, cut+.36, tongue) * smoothstep(0., .25, wall) * smoothstep(0., .1, up) * hot;
  vec3 c = mix(vec3(.85,.08,.008), vec3(1.35,.36,.03), smoothstep(.1,.45,heat)); c = mix(c, vec3(1.75,.86,.2), smoothstep(.55,1.,heat));
  float a = smoothstep(.02, .5, heat) * (1.-painted) * .85;
  o = vec4(pow(c / (1. + max(vec3(0), c-.6)*.55), vec3(1./2.2)) * a, a);
}`

const STREAK = `#version 300 es
in vec2 p; in vec4 ends; in vec3 look; uniform vec2 size; uniform vec4 frame; out float side; out float glow;
void main(){ vec2 a = ends.xy*frame.zw+frame.xy, b = ends.zw*frame.zw+frame.xy, d = b-a; float l = max(length(d), .001); d /= l;
  vec2 q = mix(a - d*look.x*.5, b + d*look.x*.5, p.x) + vec2(-d.y, d.x)*(p.y-.5)*look.x; side = p.y; glow = look.y;
  gl_Position = vec4(q.x/size.x*2.-1., 1.-q.y/size.y*2., look.z, 1); }`
const SPARK = `#version 300 es
precision mediump float; in float side; in float glow; out vec4 o;
void main(){ float e = 1.-abs(side*2.-1.); o = vec4(mix(vec3(1.,.42,.08), vec3(1.,.85,.6), e*glow), smoothstep(0.,.5,e)*glow); }`

function program(gl: WebGL2RenderingContext, v: string, f: string) {
  const p = gl.createProgram()
  for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
    const sh = gl.createShader(t)!
    gl.shaderSource(sh, s); gl.compileShader(sh)
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader')
    gl.attachShader(p, sh)
  }
  gl.linkProgram(p)
  return p
}

export const COUNT = 1500
/** Slows ignition down so you can watch it happen. It is the same for everything, so the order stays honest. */
const PACE = 0.14

/** One run of the ember and fire simulations, moved on a thirtieth of a second at a time. */
export class Run {
  readonly embers: Embers; readonly fire: Fire
  clock = 0
  constructor(scene: Scene, kinds: Kind[], fixed: Set<number>, wind: Wind) {
    this.embers = new Embers(scene, kinds, fixed, wind, COUNT, 3)
    this.fire = new Fire(scene, kinds, fixed)
  }
  advance() {
    let k = 0
    this.embers.step(h => { if (h.lit && (Math.imul(++k + Math.round(this.clock * 30) * 131 + h.i * 7 + h.j * 13, 2654435761) >>> 0) / 4294967296 < PACE) this.fire.ignite(h.hazard, h.i, h.j) })
    this.fire.step(1 / 30)
    this.clock += 1 / 30
  }
}

export interface Setup {
  danger: Danger
  /** Where the slider is, in that danger's own units. */
  level: number
  /** Which way the wind comes from, in degrees. 0 is square on to the wall. */
  from: number
  fixed: Set<number>
}
/** What has given way so far, in order, how long it has run, and how far the water or wind has got. */
export type Tell = (gone: number[], seconds: number, level: number) => void

/** Plays whichever danger is chosen, and starts again whenever a change would undo something that already happened. */
export class Play {
  run: Run | null = null; storm: Storm | null = null
  private owed = 0; private readonly sizes: (Size | null)[]
  constructor(private readonly scene: Scene, private readonly kinds: Kind[], public setup: Setup, private readonly still: boolean, private readonly tell: Tell, private readonly example = false) {
    this.sizes = kinds.map((_, i) => sizeOf(scene, i)?.size ?? null)
    this.restart()
  }
  get clock() { return this.storm?.clock ?? this.run?.clock ?? 0 }
  set(change: Partial<Setup>, again = false) {
    const was = this.setup, now = this.setup = { ...was, ...change }, { storm, run } = this
    if (again || this.still || now.danger !== was.danger || now.fixed !== was.fixed) return this.restart()
    run?.embers.setWind({ mph: now.level, from: now.from })
    if (!storm) return
    storm.setWind(now.from)
    if (now.level !== was.level && (storm.danger === 'quake' || storm.gone.some(i => storm.at[i]! > now.level))) this.restart()
    else storm.target = now.level
  }
  restart() {
    const { scene, kinds, example, setup: { danger, level, from, fixed } } = this
    this.run = danger === 'fire' ? new Run(scene, kinds, fixed, { mph: level, from }) : null
    this.storm = danger === 'fire' ? null : new Storm(danger, level, from, kinds, fixed, example ? EXAMPLE_PIECES : piecesOf(scene, kinds), this.sizes, example ? EXAMPLE_BLOCKS : blocksOf(scene.footing), example ? EXAMPLE_BUSHES : [])
    // With reduced motion there is no animation: jump to how it looks at the end.
    if (this.still) for (let i = 0; i < (danger === 'quake' ? 420 : danger === 'wind' ? 240 : danger === 'flood' ? 680 : 1000); i++) this.step()
    this.report()
  }
  private step() { this.run?.advance(); this.storm?.step() }
  private report() { this.tell([...this.storm?.gone ?? this.run!.fire.caught], this.clock, this.storm?.level ?? this.setup.level) }
  /** Moves on by however long the last frame took. */
  on(dt: number) {
    if (this.still) return
    this.owed = Math.min(this.owed + dt, 0.1)
    const before = Math.floor(this.clock * 4)
    while (this.owed >= 1 / 30) { this.step(); this.owed -= 1 / 30 }
    if (Math.floor(this.clock * 4) !== before) this.report()
  }
}

/** Packs the fire's lights for the shader: position, then brightness. */
export function lampsOf(fire: Fire) {
  const out = new Float32Array(32)
  fire.lights().forEach(l => out.set([l.x, l.y, l.z, Math.min(6, Math.sqrt(l.power) * 0.55)], l.slot * 4))
  return out
}

export interface Look {
  frame: Frame
  time: number
  /** 0 is the photo as taken, 1 is dusk. */
  dusk: number
  /** Colour around the photo: 0 is dusk, 1 is white. */
  paper: number
  /** How strongly the distant wildfire lights the sky. */
  glow: number
  /** Darkens the foot of the screen so words stay readable over it. */
  shade: number
  fire: { w: number; h: number; pixels: Uint8Array }
  lamps: Float32Array
  /** Ember positions, and how many of them to show. */
  embers: Float32Array; awake: number
  /** Where the camera has moved to. Leave it out to see the photo exactly as taken. */
  pose?: Pose
  /** Any danger but fire. */
  storm?: Storm | null
}

/** Degrees round the house, degrees up, and how far towards it, from 0 to 1. */
export interface Pose { turn: number; rise: number; near: number }
export const HOME: Pose = { turn: 0, rise: 0, near: 0 }

const NAMES = ['photo', 'dist', 'facing', 'fire'] as const
export const TONGUES = 1400

/** Everything that touches the graphics card. */
export class Painter {
  private gl: WebGL2RenderingContext
  private photo: WebGLProgram; private spark: WebGLProgram; private relief: WebGLProgram; private tongue: WebGLProgram
  private backdrop: (fenceGone: boolean) => Record<'photo' | 'dist' | 'facing', WebGLTexture>
  private behind: Record<'photo' | 'dist' | 'facing', WebGLTexture>
  private mesh: WebGLVertexArrayObject; private cells: number; private vaoTongue: WebGLVertexArrayObject; private feet = new Float32Array(TONGUES * 6); private feetBuf: WebGLBuffer
  private tex: Record<'photo' | 'dist' | 'fire' | 'facing', WebGLTexture>
  private ends = new Float32Array(COUNT * 7); private buf: WebGLBuffer; private quad: WebGLBuffer
  private vaoPhoto: WebGLVertexArrayObject; private vaoSpark: WebGLVertexArrayObject

  constructor(private canvas: HTMLCanvasElement, private img: HTMLImageElement, private scene: Scene, private kinds: Kind[]) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false })
    if (!gl) throw new Error('no webgl2')
    this.gl = gl
    this.photo = program(gl, QUAD, PHOTO); this.spark = program(gl, STREAK, SPARK); this.relief = program(gl, RELIEF, PHOTO); this.tongue = program(gl, TONGUE, TONGUE_COLOR)
    const tex = (filter: number) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    const photo = tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    // Half floats blend smoothly on every WebGL 2 device; full floats often can't.
    // One over distance is what changes evenly across a flat surface in a photo. Blending plain distance leaves stripes on the ground.
    const dist = tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, scene.w, scene.h, 0, gl.RED, gl.FLOAT, scene.Z.map(z => 1 / z))
    const facing = tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, scene.w, scene.h, 0, gl.RGB, gl.FLOAT, scene.N)
    this.tex = { photo, dist, facing, fire: tex(gl.LINEAR) }
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    this.vaoPhoto = gl.createVertexArray(); gl.bindVertexArray(this.vaoPhoto); this.corner(this.photo)
    this.vaoSpark = gl.createVertexArray(); gl.bindVertexArray(this.vaoSpark); this.corner(this.spark)
    this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.ends.byteLength, gl.DYNAMIC_DRAW)
    for (const [n, size, at] of [['ends', 4, 0], ['look', 3, 16]] as const) { const l = gl.getAttribLocation(this.spark, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 28, at); gl.vertexAttribDivisor(l, 1) }

    // The same photo as a surface in space, plus a second surface for what the shrubs and logs were hiding.
    const { w, h } = scene
    this.backdrop = fenceGone => {
      const back = behindOf(scene, img, kinds, fenceGone); gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
      const bp = tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, back.color)
      const bd = tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, back.Z.map(z => 1 / z))
      const bn = tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, w, h, 0, gl.RGB, gl.FLOAT, facingOf(scene.cam, back.Z, w, h))
      return { photo: bp, dist: bd, facing: bn }
    }
    this.behind = this.backdrop(false)
    this.cells = (w - 1) * (h - 1) * 6
    const order = new Uint32Array(this.cells)
    for (let j = 0, n = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const c = j * w + i; order[n++] = c; order[n++] = c + w; order[n++] = c + 1; order[n++] = c + 1; order[n++] = c + w; order[n++] = c + w + 1 }
    this.mesh = gl.createVertexArray(); gl.bindVertexArray(this.mesh)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW)
    this.vaoTongue = gl.createVertexArray(); gl.bindVertexArray(this.vaoTongue); this.corner(this.tongue)
    this.feetBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.feetBuf); gl.bufferData(gl.ARRAY_BUFFER, this.feet.byteLength, gl.DYNAMIC_DRAW)
    for (const [n, size, at] of [['foot', 4, 0], ['burn', 2, 16]] as const) { const l = gl.getAttribLocation(this.tongue, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 24, at); gl.vertexAttribDivisor(l, 1) }
    gl.bindVertexArray(null)
  }

  private weather: StormPhoto | null = null

  private corner(p: WebGLProgram) { const { gl } = this, l = gl.getAttribLocation(p, 'p'); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0) }

  draw({ frame, time, dusk, paper, glow, shade, fire, lamps, embers: p, awake, pose = HOME, storm = null }: Look) {
    const { gl, canvas, scene } = this, dpr = Math.min(devicePixelRatio, 2), W = canvas.clientWidth, H = canvas.clientHeight
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr) }
    gl.viewport(0, 0, canvas.width, canvas.height)
    const { cam, footing } = scene, flat = Math.abs(pose.turn) + Math.abs(pose.rise) < 0.02 && pose.near < 0.001
    const ty = pose.turn * Math.PI / 180, tx = pose.rise * Math.PI / 180, cy = Math.cos(ty), sy = Math.sin(ty), cx = Math.cos(tx), sx = Math.sin(tx)
    const pivot = [(footing.a[0] + footing.b[0]) / 2, 4, (footing.a[1] + footing.b[1]) / 2], shift = [0, 0, pose.near * Math.max(0, pivot[2] - 9)]
    // Turn about the upright axis, then tip towards the viewer. Written out by row; the shader wants columns.
    const R = [cy, 0, sy, -sx * sy, cx, sx * cy, -cx * sy, -sx, cx * cy]
    const columns = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]
    const move = (x: number, y: number, z: number): [number, number, number] => { x -= pivot[0]; y -= pivot[1]; z -= pivot[2]; return [R[0] * x + R[1] * y + R[2] * z + pivot[0], R[3] * x + R[4] * y + R[5] * z + pivot[1], R[6] * x + R[7] * y + R[8] * z + pivot[2] - shift[2]] }
    // Flames start as paint on the photo and stand up as you move off to the side.
    const painted = flat ? 1 : 1 - Math.min(1, Math.max(0, (Math.abs(pose.turn) + Math.abs(pose.rise) * 1.5 + pose.near * 12 - 3) / 4))

    if (storm) {
      this.weather ??= new StormPhoto(gl, scene, this.kinds, this.quad, this.img, this.tex, this.behind, () => this.backdrop(true), { vao: this.mesh, count: this.cells })
      return this.weather.draw(storm, time, { frame: [frame.x, frame.y, frame.w, frame.h], size: [W, H], turn: columns, pivot, shift, dpr, rim: flat ? 0 : Math.min(1, (Math.abs(pose.turn) + Math.abs(pose.rise) + pose.near * 10) / 5) })
    }

    const use = (program: WebGLProgram) => {
      gl.useProgram(program)
      const u = (n: string) => gl.getUniformLocation(program, n)
      gl.uniform4f(u('frame'), frame.x, frame.y, frame.w, frame.h); gl.uniform2f(u('size'), W, H)
      gl.uniformMatrix3fv(u('turn'), false, columns); gl.uniform3fv(u('pivot'), pivot); gl.uniform3fv(u('shift'), shift); gl.uniform2i(u('grid'), scene.w, scene.h)
      for (const [n, v] of Object.entries({ time: time % 1000, dusk, paper, glow, shade, painted, aspect: cam.aspect, focal: cam.f, horizon: cam.horizon, eye: cam.eye, unit: frame.w * frame.h * dpr * dpr, rim: flat ? 0 : Math.min(1, (Math.abs(pose.turn) + Math.abs(pose.rise) + pose.near * 10) / 5) })) gl.uniform1f(u(n), v)
      gl.uniform4fv(u('lamp'), lamps)
      return u
    }
    const bind = (u: (n: string) => WebGLUniformLocation | null, set: Record<(typeof NAMES)[number], WebGLTexture>) => NAMES.forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, set[n]); gl.uniform1i(u(n), i) })

    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true)
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.tex.fire); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, fire.w, fire.h, 0, gl.RG, gl.UNSIGNED_BYTE, fire.pixels)
    if (flat) {
      bind(use(this.photo), this.tex); gl.bindVertexArray(this.vaoPhoto)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    } else {
      gl.clearColor(0.055, 0.075, 0.106, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST)
      const u = use(this.relief); gl.bindVertexArray(this.mesh)
      bind(u, this.tex); gl.drawElements(gl.TRIANGLES, this.cells, gl.UNSIGNED_INT, 0)
      bind(u, { ...this.behind, fire: this.tex.fire }); gl.uniform1f(u('painted'), 0); gl.uniform1f(u('unit'), 1e12)
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 4); gl.drawElements(gl.TRIANGLES, this.cells, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL)
      gl.depthMask(false); gl.enable(gl.BLEND)
      if (painted < 1) {
        const n = plant(this.scene, fire, this.feet)
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); use(this.tongue); gl.bindVertexArray(this.vaoTongue)
        gl.bindBuffer(gl.ARRAY_BUFFER, this.feetBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.feet.subarray(0, n * 6))
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n)
      }
    }

    let n = 0
    for (let k = 0; k < Math.min(COUNT, awake); k++) {
      const o = k * 8, head: [number, number, number] = [p[o], p[o + 1], p[o + 2]], tail: [number, number, number] = [p[o] - p[o + 3] * 0.022, p[o + 1] - p[o + 4] * 0.022, Math.max(2, p[o + 2] - p[o + 5] * 0.022)]
      const A = flat ? head : move(...head), B = flat ? tail : move(...tail), Z = A[2]
      if (Z < 2 || B[2] < 2) continue
      const a = toPhoto(cam, A), b = toPhoto(cam, B)
      if (flat) {
        if (a[0] < 0 || a[0] >= 1 || a[1] < 0 || a[1] >= 1) continue
        if (Z > scene.Z[Math.floor(a[1] * scene.h) * scene.w + Math.floor(a[0] * scene.w)] + 0.3) continue
      }
      const fade = Math.min(1, p[o + 6] * 4)
      this.ends.set([a[0], a[1], b[0], b[1], Math.min(4.5, (0.7 + p[o + 7]) * 26 / Z + 0.5), fade * (0.55 + 0.45 * p[o + 7]), (401 - 800 / Z) / 399], n++ * 7)
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.useProgram(this.spark); gl.bindVertexArray(this.vaoSpark)
    gl.uniform2f(gl.getUniformLocation(this.spark, 'size'), W, H); gl.uniform4f(gl.getUniformLocation(this.spark, 'frame'), frame.x, frame.y, frame.w, frame.h)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ends.subarray(0, n * 7))
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n)
    gl.depthMask(true)
  }
}

/** Plants one flame every few burning cells, writing six numbers for each. Taller fires need fewer. Returns how many. */
export function plant({ cam, Z, w, h }: Scene, fire: Look['fire'], feet: Float32Array) {
  let n = 0
  for (let j = 0; j < fire.h; j++) for (let i = 0; i < fire.w; i++) {
    const c = j * fire.w + i, heat = fire.pixels[c * 2] / 255
    if (heat < 0.12) continue
    const tall = fire.pixels[c * 2 + 1] / 255 * 4, gap = Math.max(3, Math.round(tall * 1.9)), odd = (Math.imul(c + 1, 2654435761) >>> 0) / 4294967296
    if (odd > 1 / (gap * gap) || n >= TONGUES) continue
    const u = (i + 0.5) / fire.w, v = (j + 0.5) / fire.h, q = toWorld(cam, [u, v], Z[Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w))])
    feet.set([q[0], q[1], q[2], tall * (0.7 + (odd * gap * gap) * 0.6) * (0.4 + 0.6 * heat), heat, odd * 997 % 1], n++ * 6)
  }
  return n
}

/** The replay screen: a live run you can change while it plays. */
export class Replay {
  private painter: Painter; private play: Play
  private raf = 0; private last = 0
  frame: Frame = { x: 0, y: 0, w: 1, h: 1 }
  readonly drag = 0.06
  /** Where the camera is heading. It eases there. */
  aim: Pose = { ...HOME }; private pose: Pose = { ...HOME }; private touched = false

  constructor(private canvas: HTMLCanvasElement, img: HTMLImageElement, scene: Scene, kinds: Kind[], setup: Setup, private still: boolean, tell: Tell) {
    this.painter = new Painter(canvas, img, scene, kinds)
    this.play = new Play(scene, kinds, setup, still, tell)
    this.raf = requestAnimationFrame(this.tick)
  }

  set(change: Partial<Setup>, again = false) { this.play.set(change, again) }

  look(change: Partial<Pose>) {
    const hold = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v)), a = { ...this.aim, ...change }
    this.touched = true
    this.aim = { turn: hold(a.turn, -17, 17), rise: hold(a.rise, -2, 9), near: hold(a.near, 0, 0.55) }
  }

  private tick = (now: number) => {
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000), ease = this.still ? 1 : 1 - Math.exp(-dt * 7)
    this.play.on(dt)
    const t = this.play.clock
    // Until someone takes hold of it, drift a little so the depth is easy to see.
    const aim = this.touched || this.still ? this.aim : { turn: Math.sin(t * 0.4) * 1.7 * Math.min(1, t / 6), rise: 0, near: 0.04 * Math.min(1, t / 6) }
    this.pose = { turn: this.pose.turn + (aim.turn - this.pose.turn) * ease, rise: this.pose.rise + (aim.rise - this.pose.rise) * ease, near: this.pose.near + (aim.near - this.pose.near) * ease }
    this.last = now
    this.draw(now / 1000)
    this.raf = requestAnimationFrame(this.tick)
  }

  private draw(time: number) {
    const { run, clock, storm } = this.play, { still, pose } = this
    // Crop in slightly once the camera moves, so the edge of the photo stays out of view for longer.
    const z = 1 + 0.07 * Math.min(1, (Math.abs(pose.turn) + Math.abs(pose.rise)) / 2), { x, y, w, h } = this.frame, W = this.canvas.clientWidth, H = this.canvas.clientHeight
    const frame = { x: W / 2 - (W / 2 - x) * z, y: H / 2 - (H / 2 - y) * z, w: w * z, h: h * z }
    const none = { frame, time: still ? 0 : time, paper: 0, shade: 0, pose: this.pose }
    if (storm) return this.painter.draw({ ...none, dusk: 0, glow: 0, fire: { w: 1, h: 1, pixels: new Uint8Array(2) }, lamps: new Float32Array(32), embers: new Float32Array(0), awake: 0, storm })
    if (!run) return
    // Embers arrive over the first few seconds instead of all at once.
    this.painter.draw({ ...none, dusk: still ? 1 : Math.min(1, 0.25 + clock / 1.6), glow: 0, fire: run.fire, lamps: lampsOf(run.fire), embers: run.embers.p, awake: still ? COUNT : 60 + clock * 260 })
  }

  stop() { cancelAnimationFrame(this.raf) }
}
