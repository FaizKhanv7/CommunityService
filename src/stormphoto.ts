/**
 * Plays a flood, wind, snow, rain or an earthquake in someone's own photo. The photo is a surface in space, so a bin
 * can be lifted out of it and moved, the water can mirror it, and snow can settle on whatever faces up.
 */
import { toWorld } from '../shared/geometry.ts'
import type { Kind } from '../shared/hazards.ts'
import { dice, type Scene } from '../shared/scene.ts'
import { blocksOf, LOOSE, matrixOf, sizeOf, type Storm } from '../shared/storm.ts'
import { liftOf } from './behind.ts'
import { AIR, AIR_COLOR, eavesOf, HOW_MANY, LOOSEN, NOISE, NUMBER, PLACE, WATER, weatherOf } from './weather.ts'

const HEAD = `#version 300 es
precision highp float; precision highp int; `
const VIEW = `uniform vec4 frame; uniform vec2 size; uniform mat3 turn; uniform vec3 pivot, shift; uniform float focal, horizon, eye, aspect;
vec3 moved(vec3 q){ return turn*(q - pivot) + pivot - shift; }
vec4 onScreen(vec3 q){ float z = q.z; vec2 at = vec2(.5 + focal*q.x/z, (horizon + focal*(eye - q.y)/z)/aspect) * frame.zw + frame.xy;
  return vec4((at.x/size.x*2.-1.)*z, (1.-at.y/size.y*2.)*z, (401.*z - 800.)/399., z); }
vec2 inPhoto(vec3 q){ return vec2(.5 + focal*q.x/q.z, (horizon + focal*(eye - q.y)/q.z)/aspect); }`

/** `part` 0 is the photo, 1 is one loose thing, 2 is what we filled in behind them. */
const SURFACE = `${HEAD} uniform sampler2D dist, facing, soft; uniform ivec2 grid; uniform mat4 body; uniform int part; uniform float flip, surfaceY, sway, load, snow, time; uniform vec3 blow; ${VIEW} ${PLACE}
out vec2 uv; out vec3 at; out float edge, mag;
float iz(ivec2 g){ return texelFetch(dist, clamp(g, ivec2(0), grid-1), 0).r; }
void main(){
  ivec2 g = ivec2(gl_VertexID % grid.x, gl_VertexID / grid.x);
  uv = (vec2(g)+.5)/vec2(grid); if (g.x == 0) uv.x = 0.; if (g.y == 0) uv.y = 0.; if (g.x == grid.x-1) uv.x = 1.; if (g.y == grid.y-1) uv.y = 1.;
  float d = iz(g), z = 1./d; edge = 0.; float ground = 1.2*aspect/(float(grid.y)*focal*eye);
  for (int k = -1; k <= 1; k += 2) edge = max(edge, max(abs(iz(g+ivec2(k,0)) - d), abs(iz(g+ivec2(0,k)) - d) - ground) * z);
  vec3 q = vec3((uv.x-.5)*z/focal, eye - (uv.y*aspect-horizon)*z/focal, z);
  if (part == 0) {
    float tall = texelFetch(soft, g, 0).r*10.;
    if (tall > 0.) { vec3 l = inside(q); float room = smoothstep(0., .5, l.z), ph = l.x*1.7 + l.y*2.3, push = sway*(.24 + .15*sin(time*5.1 + l.x*.8) + .08*sin(time*9.7 + ph))*pow(tall, 1.3)*.8*room;
      vec3 b = blow*push; b.z = max(b.z, -.35*max(0., l.z)); q += outside(b) - outside(vec3(0)) + vec3(sin(time*13.+ph), .4*cos(time*11.+ph*1.7), 0.)*sway*.05*min(1., tall)*room; q.y -= load*tall*.12 + push*push*.12; }
    else if (z < 200. && (q.y < .5 || q.y > eave - .2)) q.y += snow*open(inside(q) + vec3(0., .05, 0.))*smoothstep(.55, .85, texelFetch(facing, g, 0).y);
  }
  q = (body*vec4(q, 1.)).xyz; at = q; if (flip > .5) q.y = 2.*surfaceY - q.y;
  q = moved(q); mag = z/max(q.z, 1.); gl_Position = onScreen(q);
}`
const SURFACE_COLOR = `${HEAD} in vec2 uv; in vec3 at; in float edge, mag; out vec4 o;
uniform sampler2D photo, dist, facing, soft, mask; uniform int part; uniform float flip, surfaceY, snow, wet, bare, gloom, unit2, rim, time, haste; ${NOISE} ${PLACE}
float fbm(vec2 p){ return noise(p)*.55 + noise(p*2.1+7.)*.3 + noise(p*4.3+3.)*.15; }
void main(){
  float m = texture(mask, uv).r; if (part == 0 && m > .5 || part == 1 && m < .5) discard;
  if (flip > .5 && at.y < surfaceY - .03) discard;
  if (part < 2) { float dense = abs(determinant(mat2(dFdx(uv), dFdy(uv)))) * unit2 * mag * mag; if (edge > .008 && dense < .35) discard; }
  vec3 lin = pow(texture(photo, uv).rgb, vec3(2.2)), n = normalize(texture(facing, uv).rgb + vec3(0, 0, -1e-4)), l = inside(at); vec2 s = texture(soft, uv).rg;
  float z = 1./texture(dist, uv).r, grey = dot(lin, vec3(.2,.7,.1)), clear_ = open(l + vec3(0., .05, 0.));
  if (part != 1) lin *= 1. - .55*bare*smoothstep(.3, .7, s.g);
  float w = wet*clear_*smoothstep(.3, .8, n.y); lin *= 1. - .45*w;
  if (snow > .001 && z < 220.) { float g = noise(l.xz*2.7 + l.y*2.)*.6 + noise(l.xz*9. + l.y*6.)*.4, leaf = step(.01, s.r)*float(part == 0), up = n.y + (g - .5)*mix(.4, .8, leaf), cover = smoothstep(.0, .22, snow)*clear_*smoothstep(mix(.4, .0, leaf), mix(.72, .5, leaf), up);
    vec3 white = mix(vec3(.55,.62,.72), vec3(.95,.97,1.), clamp(.45 + grey*1.1 + .25*(g-.5) + .2*(noise(l.xz*.3)-.5), 0., 1.)); lin = mix(lin, white, cover); }
  // Heavy cloud: less light, less colour.
  vec3 c = mix(lin, mix(lin, vec3(grey), .4)*vec3(.60,.65,.72), gloom);
  float sky = smoothstep(45., 80., z)*smoothstep(.12, .3, grey)*smoothstep(-.03, .03, lin.b - lin.r)*smoothstep(.55, .35, uv.y);
  if (sky*gloom > 0.) { vec2 r = vec2(uv.x*2.6, 1./(uv.y + .35))*vec2(1., 1.6) + vec2(-.03, 0.)*time*haste*.3; float big = fbm(r), lump = smoothstep(.25, .8, big*.7 + fbm(r*2.7 + big*2.)*.3); c = mix(c, mix(vec3(.12,.14,.165), vec3(.40,.43,.46), lump), sky*gloom*.92); }
  c = pow(c/(1. + max(vec3(0), c - .6)*.55), vec3(1./2.2));
  vec2 b = min(uv, 1.-uv); if (part != 1) c = mix(vec3(.055,.075,.106), c, mix(1., smoothstep(0., .05, b.x)*smoothstep(0., .05, b.y), rim));
  o = vec4(c, 1.);
}`

const WATER_V = `${HEAD} in vec2 p; uniform float level; ${VIEW} ${PLACE} out vec3 w; void main(){ w = outside(vec3(mix(-160., 190., p.x), level, mix(-160., 160., p.y))); gl_Position = onScreen(moved(w)); }`
const WATER_F = `${HEAD} in vec3 w; out vec4 o; uniform sampler2D mirrorMap; uniform vec2 pixels; uniform vec3 stand; ${VIEW} ${NOISE} ${PLACE}
vec3 mirror(vec3 p, vec3 N, vec3 V){ vec2 q = gl_FragCoord.xy/pixels + N.xz*vec2(.10, -.15)/(1. + distance(p, stand)*.012); return pow(texture(mirrorMap, clamp(q, .004, .996)).rgb, vec3(2.2)); }
${WATER}
void main(){ vec2 q = inPhoto(w); if (w.z < 2. || q.x < 0. || q.x > 1. || q.y > 1. || beside(inside(w).xz) < -.02) discard;
  vec4 c = surface(w, stand); vec2 b = min(q, 1.-q); c.a *= smoothstep(0., .03, b.x)*smoothstep(0., .03, b.y)*smoothstep(150., 90., distance(w, stand)); o = vec4(pow(c.rgb/(1. + max(vec3(0), c.rgb - .6)*.55), vec3(1./2.2)), c.a); }`

/** Bits of the photo's own bark, cut loose. */
const CHIP = `${HEAD} in vec2 p; in vec4 mid; in vec3 from; ${VIEW} ${PLACE} ${LOOSEN} out vec2 uv; out vec2 corner;
void main(){ vec4 g = loosen(mid.xyz, mid.w); float gone = distance(g.xyz, mid.xyz); if (gone < .02) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float a = mid.w*40. + min(gone, 60.)*(storm == 2 ? 2.2 : .3)*(mid.w - .4), wide = (.10 + .13*fract(mid.w*91.))*g.w; vec2 c = (p - .5)*2.; corner = c;
  vec2 k = vec2(c.x*cos(a) - c.y*sin(a)*.5, c.x*sin(a) + c.y*cos(a)*.5)*wide; vec3 q = moved(outside(g.xyz)); q += vec3(k.x, k.y*(storm == 2 ? 1. : .45), -.05); uv = from.xy + c*from.z; gl_Position = onScreen(q); }`
const CHIP_COLOR = `${HEAD} in vec2 uv, corner; uniform sampler2D photo; uniform float light; out vec4 o; void main(){ if (abs(corner.y) > 1. - corner.x*corner.x*.8) discard; o = vec4(texture(photo, uv).rgb*mix(1., light, .6), 1.); }`

/** A round log, for firewood that has rolled off the pile. The photo only ever saw one end of it. */
const LOG = `${HEAD} in vec3 spot; uniform mat4 body; uniform vec3 mid, half_; uniform float flip, surfaceY; ${VIEW} ${PLACE} out vec3 at, n, own; void main(){ own = spot; vec3 l = mid + vec3(spot.xy*half_.x, spot.z*half_.z); at = (body*vec4(outside(l), 1.)).xyz;
  n = mat3(body)*(outside(vec3(length(spot.xy) < .5 || abs(spot.z) > 1. ? vec3(0, 0, sign(spot.z)) : vec3(spot.xy, 0.))) - outside(vec3(0))); vec3 q = at; if (flip > .5) q.y = 2.*surfaceY - q.y; gl_Position = onScreen(moved(q)); }`
const LOG_COLOR = `${HEAD} in vec3 at, n, own; uniform vec3 bark, wood; uniform float flip, surfaceY, light, snow; out vec4 o; ${NOISE}
void main(){ if (flip > .5 && at.y < surfaceY - .03) discard; float a = atan(own.y, own.x), r = length(own.xy), end = step(.995, abs(own.z)); vec3 N = normalize(n);
  vec3 c = mix(bark*(.65 + .7*noise(vec2(a*9., own.z*3.))), wood*(.85 + .2*sin(r*38.))*mix(1., .55, smoothstep(.86, .96, r)), end); c *= .55 + .55*max(0., N.y) + .2*max(0., -N.z); c = mix(c, vec3(.9,.93,.97), smoothstep(.0,.2,snow)*smoothstep(.4,.8,N.y));
  o = vec4(pow(c*mix(1., light, .8), vec3(1./2.2)), 1.); }`

type Value = number | number[] | Float32Array | WebGLTexture
/** Links a program and works out how to set each of its inputs. */
class Program {
  private readonly set = new Map<string, (v: Value) => void>()
  readonly id: WebGLProgram
  constructor(private readonly gl: WebGL2RenderingContext, v: string, f: string) {
    const p = this.id = gl.createProgram()
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const sh = gl.createShader(t)!; gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader'); gl.attachShader(p, sh) }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? 'program')
    let unit = 0
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const u = gl.getActiveUniform(p, i)!, at = gl.getUniformLocation(p, u.name)!, name = u.name.replace('[0]', '')
      const by: Record<number, (v: Value) => void> = {
        [gl.FLOAT]: x => gl.uniform1f(at, x as number), [gl.INT]: x => gl.uniform1i(at, x as number), [gl.FLOAT_VEC2]: x => gl.uniform2fv(at, x as number[]), [gl.FLOAT_VEC3]: x => gl.uniform3fv(at, x as number[]), [gl.FLOAT_VEC4]: x => gl.uniform4fv(at, x as number[]),
        [gl.INT_VEC2]: x => gl.uniform2iv(at, x as number[]), [gl.FLOAT_MAT3]: x => gl.uniformMatrix3fv(at, false, x as number[]), [gl.FLOAT_MAT4]: x => gl.uniformMatrix4fv(at, false, x as Float32Array),
      }
      if (u.type === gl.SAMPLER_2D) { const k = unit++; by[gl.SAMPLER_2D] = x => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, x as WebGLTexture); gl.uniform1i(at, k) } }
      this.set.set(name, by[u.type])
    }
  }
  use(values: Record<string, Value>) { this.gl.useProgram(this.id); this.give(values) }
  give(values: Record<string, Value>) { for (const k in values) this.set.get(k)?.(values[k]) }
}

/** Where the camera is, worked out by the painter. */
export interface Eye { frame: number[]; size: number[]; turn: number[]; pivot: number[]; shift: number[]; rim: number; dpr: number }
interface Surface { photo: WebGLTexture; dist: WebGLTexture; facing: WebGLTexture }
const CHIPS = 2600, STILL = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])

export class StormPhoto {
  private readonly surface: Program; private readonly water: Program; private readonly air: Program; private readonly chip: Program; private readonly log: Program; private readonly round: { vao: WebGLVertexArrayObject; count: number }; private readonly bark: number[]; private readonly wood: number[]
  private readonly masks = new Map<number, WebGLTexture>(); private readonly gone: WebGLTexture; private goneFor = ''; private readonly soft: WebGLTexture
  /** Triangles for each loose thing, worked out the first time a storm needs them. */
  private lists = new Map<string, { vao: WebGLVertexArrayObject; count: number }>()
  private readonly quad: Record<'water' | 'air' | 'chip', WebGLVertexArrayObject>; private chips = 0
  private readonly mirror: WebGLFramebuffer; private readonly mirrorMap: WebGLTexture; private readonly mirrorDepth: WebGLRenderbuffer; private mw = 0; private mh = 0
  private readonly place: Record<string, Value>

  constructor(private readonly gl: WebGL2RenderingContext, private readonly scene: Scene, private readonly kinds: Kind[], corner: WebGLBuffer, img: CanvasImageSource, private readonly front: Surface, private readonly behind: Surface, private readonly bare: () => Surface, private readonly mesh: { vao: WebGLVertexArrayObject; count: number }) {
    const { w, h, what, footing: f, cam, Z } = scene
    this.surface = new Program(gl, SURFACE, SURFACE_COLOR); this.water = new Program(gl, WATER_V, WATER_F); this.chip = new Program(gl, CHIP, CHIP_COLOR)
    this.air = new Program(gl, `${HEAD} ${VIEW} ${PLACE} vec4 clip(vec3 w){ return onScreen(moved(w)); } ${AIR.replace('uniform vec2 size; ', '')}`, `#version 300 es\n${AIR_COLOR}`)
    const tex = (inside: number, format: number, data: Uint8Array | null) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, format, gl.UNSIGNED_BYTE, data); return t }
    gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    kinds.forEach((k, i) => { if (LOOSE.has(k)) this.masks.set(i, tex(gl.R8, gl.RED, this.maskOf([i]))) })
    this.gone = tex(gl.R8, gl.RED, new Uint8Array(w * h))
    // How tall a plant is at each spot, and where loose bark or leaves lie.
    const soft = new Uint8Array(w * h * 2), foot = kinds.map((k, i) => k === 'shrub' || k === 'tree' ? sizeOf(scene, i)?.size.base ?? 0 : 0)
    for (let c = 0; c < w * h; c++) { const k = kinds[what[c] - 1]; if (k === 'shrub' || k === 'tree') soft[c * 2] = Math.max(1, Math.min(255, (cam.eye - ((Math.floor(c / w) + 0.5) / h * cam.aspect - cam.horizon) * Z[c] / cam.f - (k === 'tree' ? foot[what[c] - 1] : 0)) * 25.5)); if (k === 'mulch' || k === 'leaves') soft[c * 2 + 1] = 255 }
    // The outline of a plant stays put and only its middle moves, so it never tears away from the wall behind it.
    const deep = new Uint8Array(w * h), REACH = 9
    for (let d = 1; d <= REACH; d++) { const now = deep.slice(); for (let c = 0; c < w * h; c++) if (soft[c * 2] && deep[c] === d - 1 && [-1, 1, -w, w].every(o => (soft[(c + o) * 2] && deep[c + o] >= d - 1))) now[c] = d; deep.set(now) }
    for (let c = 0; c < w * h; c++) soft[c * 2] = soft[c * 2] * Math.max(0, deep[c] - 1) / (REACH - 1)
    this.soft = tex(gl.RG8, gl.RG, soft)

    const eaves = eavesOf(scene, kinds), blocks = blocksOf(f)
    this.place = { home: [f.a[0], f.a[1], f.along[0], f.along[1]], away: [f.out[0], f.out[1]], roof: eaves.roof, eave: eaves.eave, gutter: eaves.gutter, blocks: [...blocks[0], 0, 0, 0, 0], focal: cam.f, horizon: cam.horizon, eye: cam.eye, aspect: cam.aspect, grid: [w, h] }

    const vao = (p: Program) => { const v = gl.createVertexArray(), l = gl.getAttribLocation(p.id, 'p'); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, corner); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); return v }
    this.quad = { water: vao(this.water), air: vao(this.air), chip: vao(this.chip) }
    const cells: number[] = [], roll = dice(31), data = new Float32Array(CHIPS * 7)
    for (let c = 0; c < w * h; c++) if (soft[c * 2 + 1]) cells.push(c)
    // Far bark covers fewer cells for its size, so weigh each cell by the ground it covers.
    const far = cells.reduce((m, c) => Math.max(m, Z[c]), 1)
    for (let tries = 0; cells.length && this.chips < CHIPS && tries < CHIPS * 12; tries++) {
      const c = cells[Math.floor(roll() * cells.length)]; if (roll() > (Z[c] / far) ** 3) continue
      const u = (c % w + roll()) / w, v = (Math.floor(c / w) + roll()) / h, p = toWorld(cam, [u, v], Z[c]), dx = p[0] - f.a[0], dz = p[2] - f.a[1]
      data.set([dx * f.along[0] + dz * f.along[1], Math.max(0.03, p[1]), dx * f.out[0] + dz * f.out[1], roll(), u, v, 0.16 * cam.f / Z[c]], this.chips++ * 7)
    }
    gl.bindVertexArray(this.quad.chip); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    for (const [n, size, at] of [['mid', 4, 0], ['from', 3, 16]] as const) { const l = gl.getAttribLocation(this.chip.id, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 28, at); gl.vertexAttribDivisor(l, 1) }

    // One log, used for all of them, in the colours of the pile in the photo.
    this.log = new Program(gl, LOG, LOG_COLOR); const pts: number[] = [], N = 14
    for (let k = 0; k < N; k++) { const a = k / N * 2 * Math.PI, b = (k + 1) / N * 2 * Math.PI, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)]; pts.push(...A, -0.99, ...B, -0.99, ...A, 0.99, ...A, 0.99, ...B, -0.99, ...B, 0.99); for (const z of [-1.001, 1.001]) pts.push(0, 0, z, ...A, z, ...B, z) }
    const v = gl.createVertexArray(), l = gl.getAttribLocation(this.log.id, 'spot'); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); this.round = { vao: v, count: pts.length / 3 }
    const pile = tones(img, w, h, c => kinds[what[c] - 1] === 'firewood'); this.bark = pile[0]; this.wood = pile[1]

    this.mirror = gl.createFramebuffer(); this.mirrorMap = tex(gl.RGBA8, gl.RGBA, null); this.mirrorDepth = gl.createRenderbuffer()
    gl.bindVertexArray(null)
  }

  private noFence: Surface | null = null
  private readonly lifts = new Map<number, Uint8Array>()
  private maskOf(which: number[]) {
    const { w, h } = this.scene, all = new Uint8Array(w * h)
    for (const i of which) { let m = this.lifts.get(i); if (!m) this.lifts.set(i, m = liftOf(this.scene, this.kinds, i)); if (which.length === 1) return m; for (let c = 0; c < all.length; c++) all[c] |= m[c] }
    return all
  }

  /** The triangles of each loose thing. A stack of logs is shared out to whichever log is nearest. */
  private listFor(storm: Storm, k: number) {
    const b = storm.bodies[k], mates = storm.bodies.map((x, i) => ({ x, i })).filter(e => e.x.hazard === b.hazard), key = `${b.hazard}:${b.home.map(v => v.toFixed(2))}`, old = this.lists.get(key)
    if (old) return old
    const { gl, scene: { w, h, cam, footing: f, Z } } = this, m = this.maskOf([b.hazard]), lists = mates.map(() => [] as number[])
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
      const c = j * w + i
      if (!(m[c] || m[c + 1] || m[c + w] || m[c + w + 1])) continue
      let n = 0
      if (mates.length > 1) { const p = toWorld(cam, [(i + 1) / w, (j + 1) / h], Z[c]), s = (p[0] - f.a[0]) * f.along[0] + (p[2] - f.a[1]) * f.along[1]; let best = Infinity; mates.forEach(({ x }, q) => { const d = Math.hypot(x.home[0] - s, x.home[1] - p[1]); if (d < best) { best = d; n = q } }) }
      lists[n].push(c, c + w, c + 1, c + 1, c + w, c + w + 1)
    }
    mates.forEach(({ x }, q) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(lists[q]), gl.STATIC_DRAW); this.lists.set(`${x.hazard}:${x.home.map(v => v.toFixed(2))}`, { vao, count: lists[q].length }) })
    gl.bindVertexArray(null)
    return this.lists.get(key)!
  }

  draw(storm: Storm, time: number, eye: Eye) {
    const { gl, scene: { footing: f, w: gw, h: gh, cam }, kinds } = this, w = weatherOf(storm), [W, H] = eye.size, pw = gl.canvas.width, ph = gl.canvas.height, bark = Math.min(...kinds.map((k, i) => k === 'mulch' || k === 'leaves' ? storm.when[i] : Infinity)), went = bark === Infinity ? 1e9 : bark
    // An earthquake moves whoever is holding the camera's idea of still.
    const g = storm.danger === 'quake' ? storm.ground : [0, 0, 0], shift = [eye.shift[0] - (f.along[0] * g[0] + f.out[0] * g[2]) * 2.2, eye.shift[1] - g[1] * 2.2, eye.shift[2] - (f.along[1] * g[0] + f.out[1] * g[2]) * 2.2]
    const rain = w.danger === 'rain', light = 1 - 0.4 * w.dark
    const things = new Float32Array(96); let k = 0
    if (w.danger === 'flood') for (const b of storm.bodies) if (k < 24 && b.p[1] < w.water + b.reach) things.set([b.p[0], b.p[2], Math.min(b.half[0], b.half[2]) + b.rad + 0.1, b.awake ? 0.8 : 0.35], k++ * 4)
    const back = (v: number[]) => { const R = eye.turn, d = [v[0] + shift[0] - eye.pivot[0], v[1] + shift[1] - eye.pivot[1], v[2] + shift[2] - eye.pivot[2]]; return [0, 1, 2].map(i => R[i * 3] * d[0] + R[i * 3 + 1] * d[1] + R[i * 3 + 2] * d[2] + eye.pivot[i]) }
    const all: Record<string, Value> = {
      ...this.place, frame: eye.frame, size: eye.size, turn: eye.turn, pivot: eye.pivot, shift, time: time % 1000, clock: storm.clock, storm: NUMBER[w.danger], water: w.water, level: w.water, surfaceY: w.water, pace: 0.14, went, blow: storm.blow, gale: w.gale, sway: w.sway, load: w.load, snow: w.snow,
      wet: rain ? Math.min(1, storm.clock / 5) : w.danger === 'flood' ? 0.4 * Math.min(1, storm.clock / 4) : 0, bare: Math.min(1, Math.max(0, (storm.clock - went) / 7)) * (rain ? 0.6 : 1), gloom: w.dark, haste: w.danger === 'wind' ? 5 : 1.6, light, rim: eye.rim, unit: cam.f * eye.frame[2], unit2: eye.frame[2] * eye.frame[3] * eye.dpr * eye.dpr,
      pool: w.pool, wetness: w.spill, fall: rain ? Math.min(1, storm.level / 3) : 0.12, things, stand: back([0, cam.eye, 0]), pixels: [pw, ph], mirrorMap: this.mirrorMap, soft: this.soft,
    }

    // Anything that has moved, or that a fix has taken away, leaves a gap in the photo. A metal fence stands where the old one did.
    const out = kinds.flatMap((x, i) => LOOSE.has(x) && ((storm.fixed.has(i) && x !== 'fence') || storm.bodies.some(b => b.hazard === i && b.awake)) ? [i] : []), key = out.join()
    if (key !== this.goneFor) { this.goneFor = key; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.gone); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gw, gh, gl.RED, gl.UNSIGNED_BYTE, this.maskOf(out)) }

    const hidden = out.some(i => kinds[i] === 'fence' || kinds[i] === 'deck') ? this.noFence ??= this.bare() : this.behind
    const surfaces = (flip: number) => {
      const s = this.surface
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0.055, 0.075, 0.106, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      s.use({ ...all, ...this.front, mask: this.gone, part: 0, flip, body: STILL }); gl.bindVertexArray(this.mesh.vao); gl.drawElements(gl.TRIANGLES, this.mesh.count, gl.UNSIGNED_INT, 0)
      storm.bodies.forEach((b, i) => { if (!out.includes(b.hazard) || b.rad) return; const l = this.listFor(storm, i); s.give({ part: 1, mask: this.masks.get(b.hazard)!, body: matrixOf(b, f) }); gl.bindVertexArray(l.vao); gl.drawElements(gl.TRIANGLES, l.count, gl.UNSIGNED_INT, 0) })
      s.give({ ...hidden, part: 2, body: STILL }); gl.bindVertexArray(this.mesh.vao); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 4); gl.drawElements(gl.TRIANGLES, this.mesh.count, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL)
      const logs = storm.bodies.filter(b => b.rad && out.includes(b.hazard))
      if (logs.length) { this.log.use({ ...all, flip, bark: this.bark, wood: this.wood }); gl.bindVertexArray(this.round.vao); for (const b of logs) { this.log.give({ body: matrixOf(b, f), mid: b.home, half_: [b.rad, b.rad, b.half[2] + b.rad * 0.6] }); gl.drawArrays(gl.TRIANGLES, 0, this.round.count) } }
    }
    const wetNow = w.water > 0.02
    if (wetNow) {
      const mw = Math.round(pw / 2), mh = Math.round(ph / 2)
      if (mw !== this.mw || mh !== this.mh) {
        this.mw = mw; this.mh = mh; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.mirrorMap); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, mw, mh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.mirrorDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, mw, mh)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.mirror); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.mirrorMap, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.mirrorDepth)
      }
      // The picture being drawn into can't also be bound for reading.
      all.mirrorMap = this.soft
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.mirror); gl.viewport(0, 0, mw, mh); surfaces(1); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, pw, ph)
      all.mirrorMap = this.mirrorMap
    }
    surfaces(0)

    if (went < 1e9 && this.chips) { this.chip.use({ ...all, photo: this.front.photo }); gl.bindVertexArray(this.quad.chip); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.chips) }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false)
    if (wetNow) { this.water.use(all); gl.bindVertexArray(this.quad.water); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4) }
    // Keep the weather inside the picture.
    const [x, y, fw, fh] = eye.frame, d = eye.dpr
    gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.max(0, Math.round(x * d)), Math.max(0, Math.round((H - y - fh) * d)), Math.round(Math.min(W, x + fw) * d) - Math.max(0, Math.round(x * d)), Math.round(Math.min(H, H - y) * d) - Math.max(0, Math.round((H - y - fh) * d)))
    this.air.use({ ...all, light: 1 }); gl.bindVertexArray(this.quad.air)
    for (const [what, amount] of w.air) if (amount > 0.01) { this.air.give({ what, amount }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(HOW_MANY[what] * (what === 5 ? 1 : Math.min(1, amount)))) }
    gl.disable(gl.SCISSOR_TEST); gl.depthMask(true); gl.bindVertexArray(null)
  }
}

/** The darker and the lighter colour of something in the photo. */
function tones(img: CanvasImageSource, w: number, h: number, mine: (c: number) => boolean): [number[], number[]] {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0, w, h)
  const d = g.getImageData(0, 0, w, h).data, all: number[][] = []
  for (let k = 0; k < w * h; k++) if (mine(k)) all.push([d[k * 4], d[k * 4 + 1], d[k * 4 + 2]].map(v => (v / 255) ** 2.2))
  if (all.length < 20) return [[0.09, 0.05, 0.03], [0.4, 0.24, 0.12]]
  all.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])
  const mean = (from: number, to: number) => { const part = all.slice(Math.floor(all.length * from), Math.ceil(all.length * to)); return [0, 1, 2].map(i => part.reduce((n, p) => n + p[i], 0) / part.length) }
  return [mean(0.08, 0.35), mean(0.65, 0.95)]
}
