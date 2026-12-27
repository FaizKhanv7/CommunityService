/**
 * The parts of a storm you can see: water, rain, snow, icicles, blowing leaves and loose bark. The code here runs
 * on the graphics card and is shared by the 3D house (model.ts) and by uploaded photos (replay.ts).
 *
 * Everything is worked out in the house's own feet: along the wall, up, and out from the wall.
 */
import type { Storms } from '../shared/dangers.ts'
import type { Kind } from '../shared/hazards.ts'
import type { Scene } from '../shared/scene.ts'
import { sizeOf, type Storm } from '../shared/storm.ts'

export const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }`

/** The house on the ground. `home` is where the wall starts and which way it runs, and `away` points out from it. */
export const PLACE = `
uniform vec4 home; uniform vec2 away; uniform vec4 roof; uniform float eave;
vec3 outside(vec3 l){ vec2 q = home.xy + home.zw*l.x + away*l.z; return vec3(q.x, l.y, q.y); }
vec3 inside(vec3 w){ vec2 d = w.xz - home.xy; return vec3(dot(d, home.zw), w.y, dot(d, away)); }
/* 0 under the roof, 1 out in the open. */
float open(vec3 l){ if (l.y > eave - .1) return 1.; vec2 a = smoothstep(vec2(roof.x, roof.z) - .4, vec2(roof.x, roof.z) + .5, l.xz), b = smoothstep(vec2(roof.y, roof.w) + .4, vec2(roof.y, roof.w) - .5, l.xz); return 1. - a.x*a.y*b.x*b.y; }`

/** Loose bark, leaves and needles. Moves one chip from where it lay, given its own random number. */
export const LOOSEN = `
uniform int storm; uniform float clock, went, water, pace; uniform vec3 blow;
/* w is its size: it shrinks to nothing once it has blown out of sight. */
vec4 loosen(vec3 m, float h){
  float h2 = fract(h*57.31), h3 = fract(h*113.7), h4 = fract(h*331.1);
  if (storm == 1 || storm == 5) {
    float start = went + max(0., m.y - .15)/max(pace, .001) + h*2.2, t = clock - start; if (storm == 5 && h2 > .5) return vec4(m, 1.);
    if (t <= 0. || water < .02) return vec4(m, 1.);
    float slow = storm == 5 ? .35 : 1., k = t*slow, lift = storm == 5 ? 1. : smoothstep(m.y - .08, m.y + .05, water);
    vec3 p = m + vec3(-(.35+.75*h3)*k + 1.6*sin(m.z*.6 + k*.22), 0., (.18+.55*h2)*k + 1.1*sin(m.x*.45 + k*.27) - 1.1*sin(m.x*.45));
    p.y = mix(m.y, water + .03 + .035*sin(1.7*clock + p.x*.8), min(1., t*1.4)); p.z = max(p.z, m.z < -.2 ? m.z : .15); return vec4(mix(m, p, lift), 1.);
  }
  if (storm == 2) {
    float t = clock - went - h*8.; if (t <= 0.) return vec4(m, 1.);
    float v = 13. + 22.*h2; vec3 p = m + blow*(v*t + 5.*t*t) + vec3(1.3*sin(t*3.+h*40.), 0., 1.3*cos(t*2.3+h*31.));
    p.y = m.y + abs(sin(t*(1.5+2.*h3)+.05))*(1. + 5.*h4*h4) * min(1., t*2.5);
    /* It meets the wall and climbs over the roof or skitters along it. */
    if (p.z < .3 && m.z > 0. && p.x > roof.x && p.x < roof.y) { float in_ = .3 - p.z; if (h3 < .3) p.y += in_*1.4; else { p.x += in_*sign(blow.x+.01)*.8; p.z = .3 + .5*h4; } }
    return vec4(p, smoothstep(3.6, 2.6, t));
  }
  return vec4(m, 1.);
}`

/**
 * Everything in the air, as thin ribbons that always face you. Each one works out its own place from its number,
 * so thousands of them cost almost nothing. The caller supplies `clip`, which puts a point on the screen.
 */
export const AIR = `
in vec2 p; uniform int what; uniform float time, amount, unit; uniform vec2 size; uniform vec3 gale; uniform vec4 gutter; out vec2 at; out vec4 tint; flat out int kind;
uint mixed(uint x){ x = x*747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x)*277803737u; return (x >> 22u) ^ x; }
void main(){
  uint seed = mixed(uint(gl_InstanceID) + uint(what)*7919u); float r[6]; for (int i = 0; i < 6; i++) { seed = mixed(seed); r[i] = float(seed)/4294967295.; }
  vec3 a, b; float wide = .02, thin = 1.; tint = vec4(1); kind = what; at = p;
  if (what == 0) { /* rain */
    float v = 27. + 9.*r[3], fall = fract(r[1] + time*v/28.), y = 28.*(1.-fall); vec3 dir = normalize(vec3(gale.x*.35, -1., gale.z*.35));
    a = vec3(mix(-48., 66., r[0]), y, mix(-24., 48., r[2])); a.xz -= dir.xz*y; b = a - dir*(.7+.6*r[4]); wide = .02; tint = vec4(.84,.89,.95, .62*(.5+.5*r[5])); if (open(a) < .5) tint.a = 0.;
  } else if (what == 1) { /* snowflakes */
    float v = 2.6 + 2.2*r[3], y = 24.*(1.-fract(r[1] + time*v/24.)); a = vec3(mix(-46., 64., r[0]) + .9*sin(time*.9 + r[4]*40.) - gale.x*(24.-y)*.25, y, mix(-24., 46., r[2]) + .9*cos(time*.7 + r[5]*40.)); wide = .035 + .045*r[4]; b = a + vec3(0., wide, 0.); tint = vec4(1., 1., 1., .95); if (open(a) < .5) tint.a = 0.;
  } else if (what == 2) { /* leaves on the wind */
    float v = 24. + 26.*r[3], go = fract(r[1] + time*v/110.); vec3 side = vec3(-gale.z, 0., gale.x), mid = vec3(14., 0., 10.); float h = r[4]*r[4];
    a = mid + gale*(go*110.-55.) + side*(r[2]*80.-40.); a.y = .3 + h*13. + (1.+2.*h)*sin(time*(1.3+r[5]*2.) + r[0]*40.); float w1 = time*(5.+7.*r[5]) + r[0]*30.; vec3 d = vec3(cos(w1)*.8, sin(w1*1.3), sin(w1)*.8); float len = .13 + .15*r[0]; b = a + d*len; wide = len*.55*(.25+.75*abs(cos(w1*.7)));
    tint = vec4(mix(vec3(.30,.19,.09), vec3(.55,.36,.13), r[5]) * mix(1., .75, r[2]), smoothstep(0., .1, go)*smoothstep(1., .9, go)); if (open(a) < .5 || a.y < .1) tint.a = 0.;
  } else if (what == 3) { /* streaks of dust */
    float v = 60. + 40.*r[3], go = fract(r[1] + time*v/130.); vec3 side = vec3(-gale.z, 0., gale.x), mid = vec3(14., 0., 10.); a = mid + gale*(go*130.-65.) + side*(r[2]*90.-45.); a.y = .2 + 15.*r[4]*r[4] + .5*sin(go*20.+r[0]*9.); b = a - gale*(2.5+3.5*r[5]) + vec3(0., .12*sin(r[0]*50.+time), 0.); wide = .02; tint = vec4(.86,.85,.82, .17*sin(go*3.14159)); if (open(a) < .5) tint.a = 0.;
  } else if (what == 4) { /* water over the edge of a blocked gutter */
    float lane = floor(r[0]*80.), s = mix(gutter.x, gutter.y, (lane + .5 + (r[2]-.5)*.9)/80.), pour = smoothstep(.45, .8, fract(sin(lane*91.7)*431.3) + .1*sin(time*.8+lane)); float T = sqrt(2.*gutter.w/32.2), t = fract(r[1] + time/T)*T;
    a = vec3(s + (r[3]-.5)*.12 + gale.x*t*.6, gutter.w - 16.1*t*t, gutter.z + .1 + (.55+.7*r[4])*t); float sp = 32.2*t; b = a + vec3(0., min(.16 + sp*.04, gutter.w - a.y), -.012); wide = .035 + .05*r[5]; tint = vec4(.84,.89,.94, .6*pour);
  } else if (what == 5) { /* icicles */
    float s = mix(gutter.x, gutter.y, (float(gl_InstanceID) + .5 + (r[2]-.5)*.9)/170.), bunch = .35 + .9*fract(sin(floor(s*.8)*17.3)*911.7); float len = amount*(.25 + 1.5*r[0]*r[0])*bunch;
    a = vec3(s, gutter.w - .12, gutter.z + .02); b = a - vec3(0., len, 0.); wide = .055 + .05*r[3] + .03*len; thin = 0.; tint = vec4(.86,.94,1., .85); if (len < .03) tint.a = 0.;
  } else { /* drops hitting the water and the path */
    float n = floor(time*2.2 + r[1]*9.), t = fract(time*2.2 + r[1]*9.), q = fract(sin((r[0] + n)*78.23)*4371.7), w2 = fract(sin((r[2] + n)*39.4)*1931.3); a = vec3(mix(-26., 44., q), gutter.w + .02 + .32*t*(1.-t)*4.*r[3], mix(.2, 22., w2)); b = a + vec3((r[4]-.5)*.1, .06, 0.); wide = .02; tint = vec4(.88,.93,.97, .5*(1.-t)); if (open(a) < .5) tint.a = 0.;
  }
  vec4 A = clip(outside(a)), B = clip(outside(b));
  if (tint.a <= 0. || A.w < 1.2 || B.w < 1.2) { gl_Position = vec4(2., 2., 2., 1.); return; }
  tint.a *= smoothstep(1.2, 6., A.w);
  vec2 q = A.xy/A.w*size, w = B.xy/B.w*size, d = q - w; float l = max(length(d), .001); d /= l;
  /* Never thinner than a pixel: fade it instead. */
  float px = wide*unit*2./A.w, full = max(px, 1.4); tint.a *= clamp(px/full, .25, 1.);
  vec2 spot = mix(w, q, p.x) + vec2(-d.y, d.x)*(p.y-.5)*full*mix(1., p.x, 1.-thin);
  float z = mix(B.z/B.w, A.z/A.w, p.x); gl_Position = vec4(spot/size, z, 1.);
}`
export const AIR_COLOR = `precision highp float; in vec2 at; in vec4 tint; flat in int kind; uniform float light; out vec4 o;
void main(){ float e = 1.-abs(at.y*2.-1.), a = tint.a; vec3 c = tint.rgb*light;
  if (kind == 1) { vec2 q = at*2.-1.; a *= smoothstep(1., .35, dot(q,q)); }
  else if (kind == 2) a *= step(abs(at.y*2.-1.), 1.-pow(abs(at.x*2.-1.), 2.2));
  else if (kind == 5) { c = mix(vec3(.55,.68,.80), vec3(1.), pow(e, 2.)*.8 + .25*(1.-at.x))*light; a *= smoothstep(0., .35, e)*mix(.55, .95, at.x); }
  else a *= smoothstep(0., .6, e)*(kind == 3 ? sin(at.x*3.14159) : 1.);
  o = vec4(c, a); }`

/** How many of each to draw, by number in AIR. */
export const HOW_MANY = [7000, 5200, 420, 520, 9000, 170, 1100]

/** The surface of the water. The caller supplies `mirror(world, normal, view)`, the colour it reflects. */
export const WATER = `
uniform float time, level, light, pool, wetness; uniform vec4 things[24]; uniform vec4 blocks[2]; uniform float fall;
float swell(vec2 p){ return noise(p*.55 + vec2(time*.22, -time*.13))*.6 + noise(p*1.5 + vec2(-time*.45, time*.31))*.27 + noise(p*4.1 + vec2(time*.9, time*.6))*.09; }
/* Rings where raindrops land. */
vec2 rings(vec2 p){ vec2 c = floor(p), s = vec2(0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = c + vec2(i, j); float n = time*1.3 + hash(g)*7., t = fract(n), k = floor(n); vec2 q = g + vec2(hash(g + k*3.1), hash(g.yx + k*5.7)); vec2 d = p - q; float l = length(d); s += d/max(l,.01)*sin((l - t*.9)*34.)*smoothstep(.16, 0., abs(l - t*.9))*(1.-t); } return s; }
float beside(vec2 l){ float d = 99.; for (int i = 0; i < 2; i++) { if (blocks[i].y <= blocks[i].x) continue; vec2 q = max(vec2(blocks[i].x, blocks[i].z) - l, l - vec2(blocks[i].y, blocks[i].w)); d = min(d, length(max(q, 0.)) + min(max(q.x, q.y), 0.)); } return d; }
vec4 surface(vec3 w, vec3 eye){
  vec3 l = inside(w); vec3 to = eye - w; float far = length(to), wall = beside(l.xz); vec3 V = to/far;
  float e = .06 + far*.0012, h0 = swell(l.xz); vec2 slope = (vec2(swell(l.xz + vec2(e, 0.)), swell(l.xz + vec2(0., e))) - h0)/e * mix(.13, .05, pool);
  if (fall > 0.) slope += rings(l.xz*1.25)*.16*fall*smoothstep(60., 12., far);
  float foam = 0.;
  /* Rings spread out from whatever is floating, and from the wall. */
  for (int i = 0; i < 24; i++) { vec4 t = things[i]; if (t.w <= 0.) continue; vec2 d = l.xz - t.xy; float r = length(d), out_ = r - t.z; if (out_ > 5.) continue; float ring = sin(out_*7. - time*5.)*exp(-max(out_, 0.)*1.1)*t.w; slope += d/max(r, .01)*ring*.16; foam += smoothstep(.45, .0, abs(out_ - .1))*noise(l.xz*7. + time)*t.w*.45; }
  slope += vec2(0., cos(wall*6. - time*3.)*exp(-max(wall, 0.)*1.3)*.07);
  foam += smoothstep(.5, .0, wall + .25*noise(l.xz*3. + time*.5))*noise(l.xz*9. - time*.8)*.6;
  vec3 N = normalize(vec3(-(home.z*slope.x + away.x*slope.y), 1., -(home.w*slope.x + away.y*slope.y)));
  float F = .03 + .97*pow(1. - max(dot(N, V), 0.), 5.); vec3 silt = mix(vec3(.17,.15,.115), vec3(.24,.21,.16), noise(l.xz*.25 + time*.05) + h0*.4)*light;
  vec3 c = mix(silt, mirror(w, N, V), clamp(F*1.15 + .1, 0., .92)); c += vec3(.62,.64,.62)*light*foam*(1.-pool);
  float a = mix(.62, .95, smoothstep(0., .9, level));
  if (pool > 0.) { float m = noise(l.xz*.42 + 3.)*.62 + noise(l.xz*1.3)*.24 + wetness*exp(-max(l.z - .2, 0.)*.32)*.75*smoothstep(-24., -18., l.x)*smoothstep(34., 30., l.x); a = smoothstep(.86 - .42*pool, .95 - .42*pool, m)*.7; c = mix(mirror(w, N, V)*.9, silt*.55, .3); }
  return vec4(c, a);
}`

/** How deep the snow lies at a spot, as a share of the slider. Soft drifts, higher against the wall. */
export const DRIFT = `float drift(vec2 p){ return .72 + .34*noise(p*.16 + 5.) + .16*noise(p*.55) + .05*noise(p*2.3); }`

/** What the shaders need to know about a storm, in plain numbers. */
export interface Weather {
  danger: Storms
  /** Feet of standing water. */
  water: number
  /** 1 for puddles that only lie in places, 0 for a flood that covers everything. */
  pool: number
  /** How strongly a blocked gutter is spilling over, 0 to 1. */
  spill: number
  /** Feet of snow, and feet of icicle. */
  snow: number; ice: number
  /** How hard plants are being blown about, and how far snow has bent them. */
  sway: number; load: number
  /** How dark the sky is. */
  dark: number
  /** What is in the air, and how much of it: numbers from AIR. */
  air: [what: number, amount: number][]
  gale: [number, number, number]
}

const ramp = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

export function weatherOf(s: Storm): Weather {
  const { danger, level, clock, blow } = s, gutter = s.kinds.indexOf('needles'), went = gutter < 0 ? Infinity : s.when[gutter], since = clock - went, clogged = gutter >= 0 && !s.fixed.has(gutter)
  const w: Weather = { danger, water: 0, pool: 0, spill: 0, snow: 0, ice: 0, sway: 0.03, load: 0, dark: ramp(clock, 0, 2.5), air: [], gale: [blow[0], 0, blow[2]] }
  if (danger === 'flood') { w.water = level / 12; w.dark *= 0.75; w.air = [[0, 0.1], [6, 0.35]] }
  if (danger === 'wind') { const k = level / 110; w.sway = 0.03 + 1.1 * k * k * s.gust + 0.12 * k; w.dark *= 0.35 + 0.65 * k; w.air = [[2, Math.min(1, k * 1.5)], [3, Math.min(1, k * 1.7)]] }
  if (danger === 'quake') { w.dark = 0; w.sway = 0.03 + level / 260 }
  if (danger === 'snow') { w.snow = level / 12; w.load = ramp(level, 3, 16); w.dark *= 0.45; w.gale = [0.35, 0, -0.1]; if (clogged && since > 0) w.ice = ramp(since, 0, 9) * Math.min(1, 0.35 + level / 22); w.air = [[1, 1], [5, w.ice]] }
  if (danger === 'rain') { const k = level / 6; w.water = 0.035 + 0.12 * ramp(clock, 1, 12) * k; w.pool = Math.min(1, 0.12 + ramp(clock, 1, 14) * (0.35 + 0.65 * k)); w.dark *= 0.65 + 0.35 * k; w.sway = 0.06 + 0.1 * k; if (clogged && since > 0) w.spill = ramp(since, 0, 3) * Math.min(1, 0.3 + k); w.air = [[0, 0.25 + 0.75 * k], [6, 0.3 + 0.7 * k], [4, w.spill]]; w.gale = [blow[0] * 0.5, 0, blow[2] * 0.5] }
  return w
}

export const NUMBER: Record<Storms, number> = { flood: 1, wind: 2, quake: 3, snow: 4, rain: 5 }

/** The roof over the walls, and the gutter along it: spans along the wall and out from it, and heights. */
export interface Eaves { roof: [number, number, number, number]; eave: number; gutter: [number, number, number, number] }
export const EXAMPLE_EAVES: Eaves = { roof: [-23.5, 33.1, -28.1, 2.3], eave: 7.95, gutter: [-22.5, 32.4, 2.5, 7.95] }

/** In a photo the gutter is wherever the needles were found. The roof is taken to reach a little past the wall. */
export function eavesOf(scene: Scene, kinds: Kind[]): Eaves {
  const f = scene.footing, g = kinds.indexOf('needles'), m = g < 0 ? null : sizeOf(scene, g), y = m ? Math.min(10, Math.max(6.5, m.size.base + 0.1)) : 8, out = m ? Math.min(3, Math.max(0.4, m.front)) : 1.4
  return { roof: [f.cornerLeft ? -1.5 : -90, f.cornerRight ? f.length + 1.5 : f.length + 90, -40, out - 0.2], eave: y, gutter: m ? [m.mid[0] - m.size.w / 2, m.mid[0] + m.size.w / 2, out + 0.05, y] : [0, f.length, out, y] }
}
