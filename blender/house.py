"""
Builds the example house in Blender, in feet, to the measurements read off the example photo.

  Blender -b -P blender/house.py -- look      quick picture from the photo's camera
  Blender -b -P blender/house.py -- measure   how far away everything is, and the hazard outlines
  Blender -b -P blender/house.py -- picture   the example photo
  Blender -b -P blender/house.py -- model     house.glb and house.blend

The last three don't depend on each other, so they can run at the same time.

Local axes: x runs along the front wall from its left corner, y runs into the house, z is up.
The viewer stands at about x 34, y -30.
"""
import bpy, json, math, os, sys, time
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
MODE = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'look'
OUT = os.path.join(ROOT, 'public', 'example'); TMP = os.path.join(ROOT, '.cache'); os.makedirs(TMP, exist_ok=True)
R = np.random.default_rng(11)

# From shared/geometry.ts: where the front wall starts, which way it runs, and the photo's camera.
A = (-17.9618, 41.1729); ALONG = (0.904927, -0.425567)
F, HORIZON, EYE, ASPECT = 0.78, 0.276489, 5.2, 2 / 3
L = 31.35; WING = -22.0; DEEP = 26.0; PITCH = 0.37
PLACE = Matrix.Translation((A[0], A[1], 0)) @ Matrix.Rotation(math.atan2(ALONG[1], ALONG[0]), 4, 'Z')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- small helpers ----------
def rgb(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def noise(n, cells, seed, octaves=4):
    """Tiling value noise, 0 to 1."""
    r = np.random.default_rng(seed); out = np.zeros((n, n)); amp = 1; tot = 0
    for _ in range(octaves):
        g = r.random((cells, cells)); t = np.arange(n) / n * cells; i = t.astype(int); f = t - i; f = f * f * (3 - 2 * f); j = (i + 1) % cells
        a = g[i][:, i] * (1 - f) + g[i][:, j] * f; b = g[j][:, i] * (1 - f) + g[j][:, j] * f
        out += amp * (a * (1 - f[:, None]) + b * f[:, None]); tot += amp; amp *= 0.5; cells = min(cells * 2, n)
    return out / tot

def field(x, y, seed, scale):
    """The same idea at loose points, for patches of colour over the ground."""
    r = np.random.default_rng(seed); g = r.random((64, 64)); out = 0; amp = 1; tot = 0
    for o in range(3):
        u = np.asarray(x) / scale * 2 ** o + 1000; v = np.asarray(y) / scale * 2 ** o + 1000; i = np.floor(u).astype(int); j = np.floor(v).astype(int); f = u - i; h = v - j
        f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h); q = lambda a, b: g[a % 64, b % 64]
        out = out + amp * ((q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - h) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * h); tot += amp; amp *= 0.5
    return out / tot

def strokes(n, count, length, width, seed, flat=1.0):
    """Many short strands seen from above, tiling. Returns height, and a shade for each strand."""
    r = np.random.default_rng(seed); H = np.zeros((n, n)); S = np.zeros((n, n)); step = np.arange(-length / 2, length / 2, 0.7)
    x, y, a = r.random(count) * n, r.random(count) * n, r.random(count) * math.pi; z, s, l = r.random(count), r.random(count), 0.5 + r.random(count) * 0.5
    o = np.argsort(z)
    for w in np.arange(-width / 2, width / 2 + 0.01, 0.8):
        for t in step:
            px = (x + np.cos(a) * t * l - np.sin(a) * w)[o]; py = (y + (np.sin(a) * t * l + np.cos(a) * w) * flat)[o]
            i, j = py.astype(int) % n, px.astype(int) % n; keep = z[o] >= H[i, j]; H[i[keep], j[keep]] = z[o][keep]; S[i[keep], j[keep]] = s[o][keep]
    return H, S

def image(name, data, color=True):
    n, m = data.shape[:2]; a = np.ones((n, m, 4), np.float32); a[..., :3] = np.clip(data, 0, 1)
    if color: a[..., :3] = np.where(a[..., :3] <= 0.0031308, a[..., :3] * 12.92, 1.055 * a[..., :3] ** (1 / 2.4) - 0.055)
    im = bpy.data.images.new(name, m, n); im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    im.pixels.foreach_set(a.ravel()); p = os.path.join(TMP, name + '.png'); im.filepath_raw = p; im.file_format = 'PNG'; im.save(); im.pack()
    return im

def bumps(name, h, strength):
    dx = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * strength; dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * strength
    v = np.stack([dx, dy, np.ones_like(h)], -1); v /= np.linalg.norm(v, axis=-1, keepdims=True)
    return image(name, v * 0.5 + 0.5, False)

MATS = {}
def material(name, rough=0.9, tex=None, nor=None, metal=0.0, depth=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; m.use_backface_culling = False; t = m.node_tree; b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Specular IOR Level'].default_value = 0.3 if rough > 0.5 else 0.5
    tint = t.nodes.new('ShaderNodeVertexColor'); tint.layer_name = 'Tint'; tn = None
    if tex:
        tn = t.nodes.new('ShaderNodeTexImage'); tn.image = tex; mix = t.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1
        i = [s for s in mix.inputs if s.type == 'RGBA']; o = [s for s in mix.outputs if s.type == 'RGBA'][0]
        t.links.new(tn.outputs['Color'], i[0]); t.links.new(tint.outputs['Color'], i[1]); t.links.new(o, b.inputs['Base Color'])
    else: t.links.new(tint.outputs['Color'], b.inputs['Base Color'])
    if nor:
        k = t.nodes.new('ShaderNodeTexImage'); k.image = nor; nm = t.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = depth
        t.links.new(k.outputs['Color'], nm.inputs['Color']); t.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    MATS[name] = (m, b, tn); return m

class Build:
    """Collects loose quads and triangles, then becomes one object."""
    def __init__(s, name, mat, part=0): s.name, s.mat, s.part, s.q, s.t = name, mat, part, [], []
    def quads(s, v, c, uv=None):
        v = np.asarray(v, float).reshape(-1, 4, 3); n = len(v); c = np.asarray(c, float); c = np.broadcast_to(c[..., None, :] if c.ndim == 2 else c, (n, 4, 3))
        s.q.append((v, c, np.zeros((n, 4, 2)) if uv is None else np.asarray(uv, float).reshape(-1, 4, 2))); return s
    def tris(s, v, c):
        v = np.asarray(v, float).reshape(-1, 3, 3); n = len(v); c = np.asarray(c, float); c = np.broadcast_to(c[..., None, :] if c.ndim == 2 else c, (n, 3, 3)); s.t.append((v, c)); return s
    def box(s, lo, hi, c, uv=0.25, grain=None):
        """A box. `uv` is texture repeats per foot. `grain` is the axis the wood runs along."""
        x0, y0, z0 = lo; x1, y1, z1 = hi; o = R.random(2) if grain is not None else np.zeros(2)
        P = [[(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], [(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)], [(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)],
             [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], [(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)]]
        T = []
        for f, (a, b) in zip(P, [(0, 2), (0, 2), (1, 2), (1, 2), (0, 1), (0, 1)]):
            if grain is not None and b != grain: a, b = b, a
            T.append([(p[a] * uv + o[0], p[b] * uv + o[1]) for p in f])
        return s.quads(P, c, T)
    def done(s, smooth=False):
        V, C, U, tot, size = [], [], [], [], []
        for v, c, u in s.q: V.append(v.reshape(-1, 3)); C.append(c.reshape(-1, 3)); U.append(u.reshape(-1, 2)); size += [4] * len(v)
        for v, c in s.t: V.append(v.reshape(-1, 3)); C.append(c.reshape(-1, 3)); U.append(np.zeros((v.size // 3, 2))); size += [3] * len(v)
        V, C, U = np.concatenate(V), np.concatenate(C), np.concatenate(U)
        return finish(s.name, V, np.arange(len(V)), np.array(size), C, U, s.mat, s.part, smooth)

def finish(name, V, loops, size, C, U, mat, part, smooth):
    me = bpy.data.meshes.new(name); me.vertices.add(len(V)); me.vertices.foreach_set('co', V.astype(np.float32).ravel()); me.loops.add(len(loops)); me.loops.foreach_set('vertex_index', loops.astype(np.int32))
    me.polygons.add(len(size)); me.polygons.foreach_set('loop_start', np.concatenate([[0], np.cumsum(size)[:-1]]).astype(np.int32))
    me.uv_layers.new(name='UVMap').uv.foreach_set('vector', U.astype(np.float32)[loops if len(U) == len(V) else slice(None)].ravel())
    for n in ('Tint', 'AO'): me.color_attributes.new(n, 'FLOAT_COLOR', 'POINT')
    rgba = np.ones((len(V), 4), np.float32); rgba[:, :3] = C; me.color_attributes['Tint'].data.foreach_set('color', rgba.ravel()); me.color_attributes['AO'].data.foreach_set('color', np.ones(len(V) * 4, np.float32))
    me.update(calc_edges=True); me.validate(); me.polygons.foreach_set('use_smooth', np.full(len(me.polygons), smooth)); me.materials.append(mat)
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); o.matrix_world = PLACE; o['part'] = part
    return o

def sheet(name, mat, xs, ys, height, color, uv, part=0):
    """A smooth surface over a grid."""
    X, Y = np.meshgrid(xs, ys); Z = height(X, Y); n, m = X.shape; k = np.arange(n * m).reshape(n, m)
    f = np.stack([k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]], -1).reshape(-1); C = color(X, Y)
    return finish(name, np.stack([X, Y, Z], -1).reshape(-1, 3), f, np.full(len(f) // 4, 4), C.reshape(-1, 3), np.stack([X, Y], -1).reshape(-1, 2) * uv, mat, part, True)

def cards(p, along, side, l, w, tip=0.0):
    """Leaves: thin diamonds or blades. p is the middle, `tip` narrows them."""
    a, b = along * l[:, None] / 2, side * w[:, None] / 2
    return np.stack([p - a, p + b - a * tip, p + a, p - b - a * tip], 1)

def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def sphere(n): return unit(R.normal(size=(n, 3)))
def shade(c, n, spread, hue=0.0):
    """n versions of a colour, some lighter and some darker."""
    return np.clip(np.asarray(c) * (1 + (R.random((n, 1)) - 0.5) * 2 * spread) * (1 + (R.random((n, 3)) - 0.5) * 2 * hue), 0, 1)

# ---------- materials ----------
st = noise(512, 64, 1, 3) * 0.6 + noise(512, 16, 2, 4) * 0.4
stucco = material('stucco', 0.95, image('stucco', 0.86 + (st[..., None] - 0.5) * 0.28), bumps('stucco_n', st, 3.2))
h, s = strokes(1024, 90000, 34, 1.6, 3); g = noise(1024, 6, 4, 4)
straw = np.stack([0.55 + 0.6 * s, 0.52 + 0.55 * s, 0.45 + 0.42 * s], -1) * (0.45 + 0.62 * h)[..., None] * (0.8 + 0.4 * g)[..., None]
lawn = material('lawn', 1.0, image('lawn', straw), bumps('lawn_n', h, 1.6))
cn = noise(512, 8, 5, 6); sp = noise(512, 128, 6, 2)
concrete = material('concrete', 0.95, image('concrete', 0.8 + ((cn - 0.5) * 0.35 + (sp - 0.5) * 0.3)[..., None]), bumps('concrete_n', sp, 2))
wv = np.arange(512)[None, :] / 512; gr = noise(512, 4, 7, 3)
bands = np.sin((wv * 26 + noise(512, 3, 8, 2) * 5) * 2 * math.pi) * 0.5 + 0.5; fine = np.repeat(np.random.default_rng(9).random((8, 512)), 64, 0); fine = (fine + np.roll(fine, 31, 0)) / 2
wood = material('wood', 0.9, image('wood', 0.62 + (bands * 0.2 + fine * 0.35 + gr * 0.2)[..., None] * 0.85), bumps('wood_n', bands * 0.4 + fine * 0.6, 1.5))
rg = noise(512, 170, 10, 2)
shingle = material('shingle', 0.95, image('shingle', 0.7 + (rg * 0.75)[..., None] * 0.8), bumps('shingle_n', rg, 3))
paint = material('paint', 0.6); matte = material('matte', 1.0); leaf = material('leaf', 0.75); metal = material('metal', 0.45, metal=0.6)
bl = np.ones((256, 8)); bl[np.arange(256) % 16 < 3] = 0.45
glass = material('glass', 0.07, image('blinds', bl[..., None] * np.array([0.9, 1, 0.98])))

WALL = rgb('d6c6aa'); TRIM = rgb('5b5142'); WHITE = rgb('d9d8d2'); SHUT = rgb('5d5641')

# ---------- ground ----------
print('ground')
BED = (0.6, 32.2, 5.5)
def soil(X, Y):
    n = field(X, Y, 21, 9)[..., None]; m = field(X, Y, 22, 2.6)[..., None]
    c = rgb('b09468') * (1 - n) + rgb('8d8452') * n; c = c * (0.72 + 0.55 * m)
    green = np.clip((field(X, Y, 23, 5) - 0.58) * 5, 0, 1)[..., None]; c = c * (1 - green * 0.6) + rgb('6d7541') * green * 0.6
    dirt = np.clip((X - 30.5) / 3, 0, 1) * np.clip((Y + 7) / 1.5, 0, 1); dirt = np.maximum(dirt, np.clip((Y + 3) / 3, 0, 1) * np.clip((-X + 1) / 2, 0, 1) * 0.4)[..., None]
    c = c * (1 - dirt) + rgb('8a745c') * (0.8 + 0.4 * m) * dirt
    return np.broadcast_to(c, X.shape + (3,))
dip = lambda X, Y: (field(X, Y, 24, 6) - 0.5) * 0.12 - 0.04
sheet('ground', lawn, np.arange(-62, 96, 1.0), np.arange(-62, 62, 1.0), dip, soil, 0.11)
r_, a_ = np.meshgrid(np.concatenate([[60], np.geomspace(74, 1100, 80)]), np.linspace(0, 2 * math.pi, 361)); hx, hy = r_ * np.cos(a_) + 17, r_ * np.sin(a_)
def hills(x, y, r):
    k = np.clip((r - 150) / 420, 0, 1); k = k * k * (3 - 2 * k); return k * (18 + 135 * field(x, y, 31, 260) ** 1.5 * (0.75 + 0.5 * field(x, y, 32, 70))) - 0.35
hz = hills(hx, hy, r_); n, m = hx.shape; k = np.arange(n * m).reshape(n, m); dry = field(hx, hy, 33, 60)[..., None]; bushy = np.clip((field(hx, hy, 34, 38) - 0.52) * 6, 0, 1)[..., None] * np.clip((r_ - 170) / 90, 0, 1)[..., None]
hc = (rgb('a08a63') * (0.6 + 0.65 * dry) * (0.8 + 0.4 * field(hx, hy, 35, 14))[..., None]) * (1 - bushy * 0.85) + rgb('4d5438') * bushy * 0.85
f = np.stack([k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]], -1).reshape(-1)
finish('hills', np.stack([hx, hy, hz], -1).reshape(-1, 3), f, np.full(len(f) // 4, 4), hc.reshape(-1, 3), np.zeros((n * m, 2)), matte, 0, True)
b = Build('oaks', leaf)
for i in range(1100):
    r, a = 185 + 520 * R.random() ** 1.3, R.random() * 2 * math.pi; x, y = r * math.cos(a) + 17, r * math.sin(a)
    if i < 26: r = 1; x, y = 34 + R.random() * 75, 62 + R.random() * 40; 
    elif field(x, y, 34, 38) < 0.5: continue
    base = hills(np.array(x), np.array(y), np.hypot(x - 17, y)); size = 4 + 6 * R.random(); nn = 700 if i < 26 else 70
    d = sphere(nn); d[:, 2] = np.abs(d[:, 2]) * 0.8; p = d * size * (0.7 + 0.4 * R.random((nn, 1))) + (x, y, base + size * 0.35); w = np.full(nn, size * (0.17 if i < 26 else 0.5))
    c = shade(rgb('56603f'), nn, 0.4, 0.08) * (0.4 + 0.75 * d[:, 2:3]); b.quads(cards(p, unit(np.cross(d, sphere(nn))), unit(np.cross(d, unit(np.cross(d, sphere(nn))))), w * 1.4, w * 1.2), c)
b.done()

n = 105000; x = 34 + (R.random(n) + R.random(n) - 1) * 44; y = -10.7 - 30 * R.random(n); keep = field(x, y, 25, 3) + R.random(n) * 0.5 > 0.55; x, y = x[keep], y[keep]; n = len(x); back = 9000
x = np.concatenate([x, -28 + R.random(back) * 76]); y = np.concatenate([y, 27.5 + R.random(back) * 20]); n += back
hh = 0.05 + 0.13 * R.random(n) ** 1.5; lean = R.normal(size=(n, 2)) * 0.07; a = R.random(n) * math.pi; w = 0.009 + 0.011 * R.random(n); z = dip(x, y)
v = np.stack([np.stack([x - np.cos(a) * w, y - np.sin(a) * w, z - 0.02], -1), np.stack([x + np.cos(a) * w, y + np.sin(a) * w, z - 0.02], -1), np.stack([x + lean[:, 0], y + lean[:, 1], z + hh], -1)], 1)
gc = np.where((field(x, y, 23, 5) + R.random(n) * 0.3 > 0.72)[:, None], shade(rgb('7c8147'), n, 0.35, 0.05), shade(rgb('c4a878'), n, 0.35, 0.04))
c3 = np.stack([gc * 0.55, gc * 0.55, gc * 1.15], 1); b = Build('grass', matte); b.t.append((v, c3)); b.done()

b = Build('path', concrete); CON = rgb('b3aa9b')
for x in np.arange(-60, 94, 5.2): b.box((x, -10.6, -0.3), (x + 5.14, -6.6, 0.06 + R.random() * 0.015), CON * (0.92 + 0.14 * R.random()), 0.2)
for y in (-6.56, -3.2): b.box((-5.2, y, -0.3), (-0.6, y + 3.3, 0.07), CON * (0.92 + 0.12 * R.random()), 0.2)
b.box((-7.5, 0.15, -0.3), (0, 4, 0.34), CON, 0.2); b.box((8, 26, -0.3), (22, 36, 0.2), CON * 0.95, 0.2); b.done()

# ---------- the five feet: bark, or gravel once it is fixed ----------
edge = lambda X, Y: np.clip(np.minimum(np.minimum((X - BED[0]) / 0.8, (BED[1] - X) / 0.8), np.minimum((-Y + 0.3) / 0.3, (Y + BED[2] + 0.35 * (field(X, X, 26, 3) - 0.5)) / 0.9)), 0, 1)
mound = lambda X, Y: -0.1 + 0.33 * np.sqrt(edge(X, Y)) + (field(X, Y, 27, 1.2) - 0.5) * 0.08 * edge(X, Y)
mxs, mys = np.arange(BED[0] - 0.3, BED[1] + 0.4, 0.35), np.arange(-BED[2] - 0.5, 0.3, 0.3)
def bed(name, base, parts, part):
    sheet(name + '_bed', matte, mxs, mys, mound, lambda X, Y: base * (0.7 + 0.6 * field(X, Y, 28, 0.6))[..., None], 0.2, part); return parts
bed('mulch', rgb('46301f') * 0.75, None, 1)
n = 15000; x = BED[0] + R.random(n) * (BED[1] - BED[0]); y = -R.random(n) * BED[2] - 0.05; keep = edge(x, y) > 0.05; x, y = x[keep], y[keep]; n = len(x)
a = R.random(n) * 2 * math.pi; tilt = R.normal(size=(n, 2)) * 0.32; al = unit(np.stack([np.cos(a), np.sin(a), tilt[:, 0]], -1)); sd = unit(np.stack([-np.sin(a), np.cos(a), tilt[:, 1]], -1))
v = cards(np.stack([x, y, mound(x, y) + 0.02 + 0.05 * R.random(n)], -1), al, sd, 0.12 + 0.32 * R.random(n) ** 1.6, 0.06 + 0.1 * R.random(n), 0.75)
Build('mulch', matte, 1).quads(v, np.where(R.random((n, 1)) < 0.16, shade(rgb('a97a55'), n, 0.3, 0.05), shade(rgb('6f4a37'), n, 0.5, 0.06))).done()
bed('fix_mulch', rgb('8d8a84') * 0.6, None, 0)
n = 11000; x = BED[0] + R.random(n) * (BED[1] - BED[0]); y = -R.random(n) * BED[2] - 0.05; keep = edge(x, y) > 0.05; x, y = x[keep], y[keep]; n = len(x)
ang = R.random(n)[:, None] * 6.28 + np.arange(4) * math.pi / 2; rr = (0.06 + 0.08 * R.random((n, 1))) * (0.7 + 0.6 * R.random((n, 4))); z = mound(x, y)[:, None]
ring = np.stack([x[:, None] + np.cos(ang) * rr, y[:, None] + np.sin(ang) * rr, z + 0 * ang], -1); top = np.stack([x, y, z[:, 0] + 0.05 + 0.07 * R.random(n)], -1)[:, None]
v = np.stack([ring, np.roll(ring, -1, 1), np.broadcast_to(top, ring.shape)], 2).reshape(-1, 3, 3); Build('fix_mulch', matte).tris(v, np.repeat(shade(rgb('aaa59c'), n, 0.3, 0.03), 4, 0)).done()

# ---------- walls ----------
print('house')
def cuts(a, b, step, extra): return np.unique(np.round(np.concatenate([np.linspace(a, b, max(2, int((b - a) / step) + 1)), extra]), 4))
def wall(bd, point, u0, u1, v0, v1, holes=(), c=WALL, uv=0.25, step=0.6, top=None):
    """A wall with openings. `point` turns (u, v) into a position."""
    us, vs = cuts(u0, u1, step, [e for h in holes for e in h[:2]]), cuts(v0, v1, step, [e for h in holes for e in h[2:]]); P, T = [], []
    lift = (lambda u, v: v0 + (v - v0) * (top(u) - v0) / (v1 - v0)) if top else (lambda u, v: v)
    for a, b in zip(us[:-1], us[1:]):
        for d, e in zip(vs[:-1], vs[1:]):
            mu, mv = (a + b) / 2, (d + e) / 2
            if any(h[0] < mu < h[1] and h[2] < mv < h[3] for h in holes): continue
            q = [(a, lift(a, d)), (b, lift(b, d)), (b, lift(b, e)), (a, lift(a, e))]; P.append([point(*p) for p in q]); T.append([(p[0] * uv, p[1] * uv) for p in q])
    bd.quads(P, c, T)
gable = lambda y: 7.95 + PITCH * (min(y, DEEP - y) + 2)
W1, W2 = (11.3, 22.3, 3.3, 7.7), (-12.6, -8.4, 3.0, 7.2); DOOR = (-4.7, -1.6, 0.34, 7.1); BK = [(-14, -9, 3.2, 7), (-2, 2, 4, 7), (10, 19, 0.2, 7), (24, 28, 3.2, 7)]
b = Build('walls', stucco)
wall(b, lambda u, v: (u, 0, v), 0, L, -0.2, 8.05, [W1]); wall(b, lambda u, v: (0, 4 - u, v), 0, 4, -0.2, 8.05); wall(b, lambda u, v: (u, 4, v), WING, 0, -0.2, 8.05, [W2, DOOR])
wall(b, lambda u, v: (L, u, v), 0, DEEP, -0.2, 8, top=gable); wall(b, lambda u, v: (WING, DEEP - u, v), 0, DEEP - 4, -0.2, 8, top=lambda u: gable(DEEP - u)); wall(b, lambda u, v: (-u, DEEP, v), -L, -WING, -0.2, 8.05, [(-h[1], -h[0], h[2], h[3]) for h in BK])
for (x0, x1, z0, z1), y, s in [(W1, 0, 1), (W2, 4, 1), (DOOR, 4, 1)] + [(h, DEEP, -1) for h in BK]:
    d = y + 0.45 * s; b.quads([[(x0, y, z0), (x0, d, z0), (x0, d, z1), (x0, y, z1)], [(x1, d, z0), (x1, y, z0), (x1, y, z1), (x1, d, z1)], [(x0, d, z1), (x1, d, z1), (x1, y, z1), (x0, y, z1)], [(x0, y, z0), (x1, y, z0), (x1, d, z0), (x0, d, z0)]], WALL)
b.done()
# A dark line where stucco meets the ground, as on the real thing.
b = Build('trim', paint); g = Build('glass', glass)
def window(x0, x1, z0, z1, y, s, bars):
    f, d0, d1 = 0.17, sorted((y - 0.1 * s, y + 0.3 * s))[0], sorted((y - 0.1 * s, y + 0.3 * s))[1]
    for lo, hi in [((x0 - 0.1, z0 - 0.1), (x1 + 0.1, z0 + f)), ((x0 - 0.1, z1 - f), (x1 + 0.1, z1 + 0.1)), ((x0 - 0.1, z0), (x0 + f, z1)), ((x1 - f, z0), (x1 + 0.1, z1))] + [((q - 0.09, z0), (q + 0.09, z1)) for q in bars]: b.box((lo[0], d0, lo[1]), (hi[0], d1, hi[1]), WHITE)
    e = y + 0.22 * s; g.quads([[(x0, e, z0), (x1, e, z0), (x1, e, z1), (x0, e, z1)]], rgb('5d6a68'), [[(0, z0 * 0.7), (1, z0 * 0.7), (1, z1 * 0.7), (0, z1 * 0.7)]])
window(*W1, 0, 1, [14.1, 19.5]); window(*W2, 4, 1, [-10.5]); [window(*h, DEEP, -1, [(h[0] + h[1]) / 2]) for h in BK]; g.done()
for x0 in (9.55, 22.55):
    x1, z0, z1 = x0 + 1.5, 3.2, 7.6
    for lo, hi in [((x0, z0), (x0 + 0.17, z1)), ((x1 - 0.17, z0), (x1, z1)), ((x0, z0), (x1, z0 + 0.25)), ((x0, z1 - 0.25), (x1, z1)), ((x0, 5.3), (x1, 5.5))]: b.box((lo[0], -0.13, lo[1]), (hi[0], 0, hi[1]), SHUT)
    b.box((x0 + 0.1, -0.03, z0 + 0.1), (x1 - 0.1, 0, z1 - 0.1), SHUT * 0.5)
    b.quads([[(x0 + 0.15, -0.12, z), (x1 - 0.15, -0.12, z), (x1 - 0.15, -0.04, z + 0.13), (x0 + 0.15, -0.04, z + 0.13)] for z in np.arange(z0 + 0.27, z1 - 0.35, 0.145) if not 5.18 < z < 5.5], SHUT)
b.box((DOOR[0], 4.25, DOOR[2]), (DOOR[1], 4.4, DOOR[3]), rgb('3a2d24')); [b.box((x, 4.18, z), (x + 1.05, 4.26, z + h), rgb('45362b')) for x in (-4.4, -2.95) for z, h in ((0.8, 2.1), (3.3, 3.3))]
b.box((-4.95, 3.9, 0.3), (-4.7, 4.1, 7.35), WHITE * 0.8); b.box((-1.6, 3.9, 0.3), (-1.35, 4.1, 7.35), WHITE * 0.8); b.box((-4.95, 3.9, 7.1), (-1.35, 4.1, 7.35), WHITE * 0.8); b.box((-1.95, 4.05, 3.3), (-1.85, 4.2, 3.6), rgb('b8a06a'))
for x in (-6.6, -14.6, -21.6): b.box((x, -0.35, -0.1), (x + 0.4, 0.05, 7.95), TRIM)
# Eaves, rakes and gutters.
E0, E1 = WING - 1.5, L + 1.75; z = 7.95
b.box((E0, -2.05, z - 0.42), (E1, -1.9, z + 0.22), TRIM); b.box((E0, DEEP + 1.9, z - 0.42), (E1, DEEP + 2.05, z + 0.22), TRIM); b.box((E0, -1.92, z), (E1, 0.1, z + 0.05), TRIM * 1.3); b.box((E0, DEEP - 0.1, z), (E1, DEEP + 1.92, z + 0.05), TRIM * 1.3); b.box((WING, 0, z), (0, 4.1, z + 0.05), TRIM * 1.3)
for x in (E0, E1 - 0.14):
    for y0, y1 in ((-2.05, DEEP / 2), (DEEP + 2.05, DEEP / 2)):
        a, c = z + 0.2, z + 0.2 + PITCH * (DEEP / 2 + 2.05); x1 = x + 0.14
        b.quads([[(x, y0, a - 0.6), (x, y1, c - 0.6), (x, y1, c), (x, y0, a)], [(x1, y0, a - 0.6), (x1, y1, c - 0.6), (x1, y1, c), (x1, y0, a)], [(x, y0, a - 0.6), (x1, y0, a - 0.6), (x1, y1, c - 0.6), (x, y1, c - 0.6)]], TRIM)
for x0, x1 in ((L, E1 - 0.1), (E0 + 0.1, WING)):
    for y0, y1 in ((-2, DEEP / 2), (DEEP + 2, DEEP / 2)): b.quads([[(x0, y0, z), (x1, y0, z), (x1, y1, z + PITCH * (DEEP / 2 + 2)), (x0, y1, z + PITCH * (DEEP / 2 + 2))]], TRIM * 1.2)
b.done()
b = Build('gutter', paint, 2); GUT = rgb('6e6659')
for y, s in ((-2.05, -1), (DEEP + 2.05, 1)):
    o = y + 0.45 * s; b.quads([[(E0, y, z - 0.22), (E1, y, z - 0.22), (E1, o, z - 0.16), (E0, o, z - 0.16)], [(E0, o, z - 0.16), (E1, o, z - 0.16), (E1, o + 0.05 * s, z + 0.2), (E0, o + 0.05 * s, z + 0.2)], [(E0, o - 0.03 * s, z + 0.2), (E1, o - 0.03 * s, z + 0.2), (E1, o - 0.02 * s, z - 0.1), (E0, o - 0.02 * s, z - 0.1)]], GUT)
    for x in (E0, E1): b.quads([[(x, y, z - 0.22), (x, o, z - 0.16), (x, o + 0.05 * s, z + 0.2), (x, y, z + 0.2)]], GUT)
b.done()
b = Build('spouts', paint); b.box((L - 0.55, -0.3, 0.2), (L - 0.25, -0.05, 7.6), GUT * 1.1); b.box((L - 0.55, -2.3, 7.45), (L - 0.25, -0.05, 7.7), GUT * 1.1); b.box((L - 0.55, -1.2, 0.1), (L - 0.25, -0.05, 0.35), GUT * 1.1); b.done()

# ---------- roof, one shingle at a time ----------
rise = lambda d: z + 0.24 + PITCH * d
P, C, T = [], [], []; courses = 34; ex = (DEEP / 2 + 2.12) / courses
for side in (0, 1):
    for i in range(courses):
        d0, d1 = i * ex, (i + 1) * ex + 0.03; x = E0 - 0.05 - R.random() * 0.9
        while x < E1 + 0.05:
            w = 0.75 + R.random() * 0.4; x0, x1 = max(x, E0 - 0.05), min(x + w - 0.02, E1 + 0.05); x += w
            if x1 <= x0: continue
            y0, y1 = (d0 - 2.12, d1 - 2.12) if side == 0 else (DEEP + 2.12 - d0, DEEP + 2.12 - d1); lo, hi = rise(d0) + 0.075 + R.random() * 0.02, rise(d1) + 0.01
            c = shade(rgb('67503f'), 1, 0.2, 0.05)[0] * (0.72 if R.random() < 0.12 else 1); o = R.random()
            P += [[(x0, y0, lo), (x1, y0, lo), (x1, y1, hi), (x0, y1, hi)], [(x0, y0, lo - 0.08), (x1, y0, lo - 0.08), (x1, y0, lo), (x0, y0, lo)]]; C += [c, c * 0.45]; T += [[(x0 * 0.7 + o, 0), (x1 * 0.7 + o, 0), (x1 * 0.7 + o, 0.3), (x0 * 0.7 + o, 0.3)]] * 2
b = Build('roof', shingle, 2).quads(P, np.array(C), T); top = rise(DEEP / 2 + 2.12)
for x in np.arange(E0, E1 - 0.3, 0.72): c = shade(rgb('5f4a3b'), 1, 0.15)[0]; b.quads([[(x, DEEP / 2 - 0.45, top - 0.1), (x + 0.75, DEEP / 2 - 0.45, top - 0.06), (x + 0.75, DEEP / 2, top + 0.13), (x, DEEP / 2, top + 0.09)], [(x + 0.75, DEEP / 2 + 0.45, top - 0.06), (x, DEEP / 2 + 0.45, top - 0.1), (x, DEEP / 2, top + 0.09), (x + 0.75, DEEP / 2, top + 0.13)]], c)
b.done()

def tube(p, q, r0, r1, n, c, bd, cap=None):
    p, q = np.asarray(p, float), np.asarray(q, float); d = unit(q - p); u = unit(np.cross(d, (0.13, 0.9, 0.31))); v = np.cross(d, u); a = np.arange(n) / n * 2 * math.pi; e = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v; A_, B_ = p + e * r0, q + e * r1
    bd.quads(np.stack([A_, np.roll(A_, -1, 0), np.roll(B_, -1, 0), B_], 1), c)
    if cap is not None:
        for ring, m in ((A_, p), (B_, q)): bd.tris(np.stack([ring, np.roll(ring, -1, 0), np.broadcast_to(m, ring.shape)], 1), cap)
b = Build('vents', metal); y = 10.6; r0 = rise(y + 2.12); RUST = rgb('5a4a40')
tube((0.4, y, r0 - 0.2), (0.4, y, r0 + 1.25), 0.13, 0.13, 10, RUST * 1.3, b, RUST); tube((0.4, y, r0 + 1.1), (0.4, y, r0 + 1.3), 0.2, 0.2, 10, RUST, b, RUST); tube((3.6, y, r0 - 0.3), (3.6, y, r0 + 0.55), 0.42, 0.36, 16, RUST, b)
for i in range(22):
    a = i / 22 * 2 * math.pi; pts = [(math.cos(a + t * 0.55) * 0.62 * math.sin(0.55 + t * 2.0), math.sin(a + t * 0.55) * 0.62 * math.sin(0.55 + t * 2.0), 0.5 + 1.0 * t) for t in np.linspace(0, 1, 6)]; pt2 = [(math.cos(a + 0.24 + t * 0.55) * 0.5 * math.sin(0.55 + t * 2.0), math.sin(a + 0.24 + t * 0.55) * 0.5 * math.sin(0.55 + t * 2.0), 0.5 + 1.0 * t) for t in np.linspace(0, 1, 6)]
    o = np.array((3.6, y, r0)); b.quads([[o + pts[j], o + pt2[j], o + pt2[j + 1], o + pts[j + 1]] for j in range(5)], RUST * (0.8 + 0.5 * R.random()))
tube((3.6, y, r0 + 1.45), (3.6, y, r0 + 1.55), 0.35, 0.2, 14, RUST, b, RUST); b.done()

# ---------- pine needles along the eave ----------
xs = np.arange(WING - 1, L + 1.4, 0.25); ds = np.linspace(-0.42, 1.7, 11)
deep = lambda X, D: np.clip(field(X, X * 0 + 3, 41, 3.2) * 1.9 - 0.42 - np.abs(D - 0.1) * 0.62, 0, 0.55) * np.clip((X - WING + 1) / 3, 0, 1)
lie = lambda D: np.where(D < 0, z + 0.12, rise(np.maximum(D, 0)) + 0.06)
sheet('needles_drift', matte, xs, ds, lambda X, D: lie(D) + deep(X, D) * 0.42 - 0.06, lambda X, D: rgb('644531') * (0.7 + 0.6 * field(X, D, 42, 0.4))[..., None], 0.2, 2)
o = bpy.data.objects['needles_drift']; co = np.zeros(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3); co[:, 1] -= 2.12; o.data.vertices.foreach_set('co', co.ravel())
n = 26000; x = WING - 1 + R.random(n) * (L + 2 - WING); d = np.where(R.random(n) < 0.86, R.normal(0.15, 0.42, n), R.random(n) ** 1.6 * 9); d = np.maximum(d, -0.42); thick = deep(x, d); keep = (R.random(n) < thick * 3.4 + 0.03) & (x > E0) & (x < E1); x, d, thick = x[keep], d[keep], thick[keep]; n = len(x)
a = R.random(n) * 2 * math.pi; al = unit(np.stack([np.cos(a), np.sin(a), np.sin(a) * PITCH * (d > 0) + R.normal(size=n) * 0.22], -1)); sd = unit(np.cross(al, unit(np.stack([R.normal(size=n) * 0.4, R.normal(size=n) * 0.4, np.ones(n)], -1))))
v = cards(np.stack([x, d - 2.12, lie(d) + 0.03 + thick * 0.45 * (0.5 + 0.7 * R.random(n))], -1), al, sd, 0.3 + 0.35 * R.random(n), 0.022 + 0.014 * R.random(n), 0.9); Build('needles', matte, 2).quads(v, shade(rgb('9c6e4c'), n, 0.5, 0.07)).done()

# ---------- fence and firewood ----------
def fence(name, runs, part):
    b = Build(name, wood, part)
    for (x0, y0), (x1, y1) in runs:
        l = math.hypot(x1 - x0, y1 - y0); u = np.array([(x1 - x0) / l, (y1 - y0) / l]); nrm = np.array([u[1], -u[0]]); at = lambda s, o, h: (x0 + u[0] * s + nrm[0] * o, y0 + u[1] * s + nrm[1] * o, h); s = 0
        while s < l - 0.2:
            w, h, t = min(0.46, l - s), 6.5 + R.normal() * 0.035, R.normal() * 0.012; c = shade(rgb('6f5c4d'), 1, 0.28, 0.05)[0]; o = R.random(2); P, T = [], []
            for f_ in (0.05, -0.02):
                k = [(s, -0.1), (s + w, -0.1), (s + w, h - 0.14), (s, h - 0.14)]; k2 = [(s, h - 0.14), (s + w, h - 0.14), (s + w - 0.12, h), (s + 0.12, h)]
                for q in (k, k2): P.append([at(e, f_ + t, g_) for e, g_ in q]); T.append([((e - s) * 0.5 + o[0], g_ * 0.16 + o[1]) for e, g_ in q])
            for e in (s, s + w): P.append([at(e, 0.05 + t, -0.1), at(e, -0.02 + t, -0.1), at(e, -0.02 + t, h - 0.14), at(e, 0.05 + t, h - 0.14)]); T.append([(0, 0), (0.05, 0), (0.05, 1), (0, 1)])
            P.append([at(s + 0.12, 0.05 + t, h), at(s + w - 0.12, 0.05 + t, h), at(s + w - 0.12, -0.02 + t, h), at(s + 0.12, -0.02 + t, h)]); T.append([(0, 0)] * 4); b.quads(P, c, T); s += w + 0.025
        for h in (1.0, 5.4): b.quads([[at(0, -0.02, h), at(l, -0.02, h), at(l, -0.02, h + 0.3), at(0, -0.02, h + 0.3)], [at(0, -0.16, h), at(l, -0.16, h), at(l, -0.16, h + 0.3), at(0, -0.16, h + 0.3)], [at(0, -0.02, h + 0.3), at(l, -0.02, h + 0.3), at(l, -0.16, h + 0.3), at(0, -0.16, h + 0.3)]], rgb('5e4d40'), [[(0, 0), (0, l * 0.16), (0.2, l * 0.16), (0.2, 0)]] * 3)
        for s in np.arange(0, l, 8): p = at(s, -0.25, 0); b.box((p[0] - 0.16, p[1] - 0.16, -0.2), (p[0] + 0.16, p[1] + 0.16, 6.3), rgb('5e4d40'), 0.16, 2)
    b.done()
fence('fence_near', [((L + 0.1, 1.9), (L + 5.3, 1.9))], 5); fence('fence', [((L + 5.35, 1.9), (52, 1.9))], 5)
fence('fence_yard', [((52, 1.9), (52, 50)), ((52, 50), (-32, 50)), ((-32, 50), (-32, 5)), ((-32, 5), (WING, 5))], 0)
b = Build('fix_fence', metal); STEEL = rgb('8d959a')
for x in np.arange(L + 0.1, L + 5.2, 0.5): b.quads([[(x, 1.86, 0.1), (x + 0.2, 1.86, 0.1), (x + 0.2, 1.86, 6.3), (x, 1.86, 6.3)], [(x + 0.2, 1.86, 0.1), (x + 0.28, 1.95, 0.1), (x + 0.28, 1.95, 6.3), (x + 0.2, 1.86, 6.3)], [(x + 0.28, 1.95, 0.1), (x + 0.44, 1.95, 0.1), (x + 0.44, 1.95, 6.3), (x + 0.28, 1.95, 6.3)], [(x + 0.44, 1.95, 0.1), (x + 0.5, 1.86, 0.1), (x + 0.5, 1.86, 6.3), (x + 0.44, 1.95, 6.3)]], STEEL)
b.box((L + 0.05, 1.8, 6.2), (L + 5.3, 2.0, 6.45), STEEL * 0.8); b.box((L + 0.05, 1.8, 0), (L + 5.3, 2.0, 0.2), STEEL * 0.8); [b.box((x, 1.8, 0), (x + 0.2, 2.0, 6.5), STEEL * 0.8) for x in (L + 0.05, L + 5.15)]; b.done()

BODIES = []
def body(kind, names, lo, hi, **more): BODIES.append(dict(kind=kind, names=names, lo=[round(float(v), 3) for v in lo], hi=[round(float(v), 3) for v in hi], **more))
def logs(name, ox, oy, part, loose=False):
    """A stack of firewood. `loose` makes every log its own object, so the stack can fall apart."""
    r = np.random.default_rng(5); b = Build(name, matte, part)
    def piece(k, p, q, rad):
        nonlocal b
        if loose: b.name = k; b.done(); b = Build(name, matte, part); body('firewood', [k], p, q, r=round(float(rad), 3))
    for row in range(5):
        for i in range(3):
            rad = 0.27 + 0.05 * r.random(); x = ox + 0.35 + i * 0.64 + (row % 2) * 0.12 + r.normal() * 0.03; zz = 0.28 + row * 0.53; y0, y1 = oy + r.normal() * 0.09, oy + 1.55 + r.normal() * 0.09
            cut = rgb('a58260') * (0.6 + 0.5 * r.random()); bark = rgb('57463a') * (0.7 + 0.6 * r.random()); tube((x, y0, zz), (x + r.normal() * 0.03, y1, zz + r.normal() * 0.02), rad, rad * (0.9 + 0.15 * r.random()), 11, bark, b, cut); tube((x, y0 - 0.004, zz), (x, y0 - 0.002, zz), rad * 0.45, rad * 0.45, 9, cut * 0.75, b, cut * 0.75)
            piece(f'log_{row}{i}', (x, y0, zz), (x, y1, zz), rad)
    for k, p, q, rad in (('stake_0', (ox - 0.12, oy + 0.35, 0), (ox + 0.05, oy + 0.6, 2.3), 0.13), ('stake_1', (ox + 2.55, oy + 0.3, 0), (ox + 1.95, oy + 0.7, 2.5), 0.14)):
        tube(p, q, rad, 0.11, 8, rgb('57463a'), b, rgb('a37b52')); piece(k, p, q, rad)
    if not loose: b.done()
logs('firewood', L + 0.35, -0.3, 3, True); logs('fix_firewood', 2, -34, 0)
body('fence', ['fence_near'], (L + 0.1, 1.72, 0), (L + 5.3, 1.98, 6.5))

# ---------- bins, a porch chair and pots ----------
HULLS = []
def frustum(b, x, y, z0, z1, lo, hi, c, floor=True, lid=True):
    """A box that gets wider or narrower on the way up. `lo` and `hi` are half sizes."""
    q = lambda h, z: [(x - h[0], y - h[1], z), (x + h[0], y - h[1], z), (x + h[0], y + h[1], z), (x - h[0], y + h[1], z)]; A_, B_ = q(lo, z0), q(hi, z1); P = [[A_[i], A_[(i + 1) % 4], B_[(i + 1) % 4], B_[i]] for i in range(4)]
    if lid: P.append(B_)
    if floor: P.append(A_[::-1])
    b.quads(P, c)
CART = rgb('33463c'); x, y = L + 4.1, 0.55; b = Build('bin_cart', paint, 6)
frustum(b, x, y, 0.22, 3.15, (0.72, 0.8), (0.92, 1.04), CART); frustum(b, x, y, 3.05, 3.2, (0.98, 1.1), (0.98, 1.1), CART * 1.15)
frustum(b, x, y - 0.03, 3.2, 3.36, (1.0, 1.14), (0.95, 1.08), CART * 1.3); frustum(b, x, y - 0.05, 3.36, 3.48, (0.95, 1.08), (0.55, 0.65), CART * 1.35)
for k in (-0.45, 0, 0.45): b.quads([[(x + k * 0.8 - 0.05, y - 0.86, 0.5), (x + k * 0.8 + 0.05, y - 0.86, 0.5), (x + k + 0.05, y - 1.05, 2.8), (x + k - 0.05, y - 1.05, 2.8)]], CART * 1.4)
b.quads([[(x - 0.36, y - 1.0, 1.95), (x + 0.36, y - 1.0, 1.95), (x + 0.36, y - 1.045, 2.4), (x - 0.36, y - 1.045, 2.4)]], rgb('c9cdc4'))
tube((x - 0.85, y + 1.18, 3.1), (x + 0.85, y + 1.18, 3.1), 0.05, 0.05, 8, CART * 0.8, b, CART); [tube((x + k, y + 0.72, 0.42), (x + k + 0.2, y + 0.72, 0.42), 0.42, 0.42, 18, rgb('1e1f20'), b, rgb('2c2d2f')) for k in (-0.98, 0.78)]
b.done(); body('bins', ['bin_cart'], (x - 0.98, y - 1.1, 0), (x + 0.98, y + 1.1, 3.48), lbs=48)
TUB = rgb('3f5f78'); x, y = L + 3.75, -2.05; b = Build('bin_tub', paint, 6); r = np.random.default_rng(8)
frustum(b, x, y, 0.02, 1.12, (0.68, 0.48), (0.86, 0.62), TUB, lid=False); frustum(b, x, y, 0.06, 1.1, (0.64, 0.44), (0.8, 0.56), TUB * 0.55, lid=False); frustum(b, x, y, 1.05, 1.18, (0.92, 0.68), (0.92, 0.68), TUB * 1.2, floor=False, lid=False); b.quads([[(x - 0.92, y + s_ * 0.68, 1.18), (x + 0.92, y + s_ * 0.68, 1.18), (x + 0.92, y + s_ * 0.56, 1.18), (x - 0.92, y + s_ * 0.56, 1.18)] for s_ in (-1, 1)] + [[(x + s_ * 0.92, y - 0.68, 1.18), (x + s_ * 0.92, y + 0.68, 1.18), (x + s_ * 0.8, y + 0.68, 1.18), (x + s_ * 0.8, y - 0.68, 1.18)] for s_ in (-1, 1)], TUB * 1.25)
for i in range(6):
    k = -0.42 + i * 0.16; h = 1.35 + 0.6 * r.random(); w = 0.3 + 0.18 * r.random(); a = r.normal() * 0.07; m = r.normal() * 0.18; q = lambda d: [(x + m - w, y + k + d, 0.3), (x + m + w, y + k + d, 0.3), (x + m + w + a, y + k + a + d, h), (x + m - w + a, y + k + a + d, h)]; e, g_ = q(0), q(0.05)
    b.quads([e, g_, [e[3], e[2], g_[2], g_[3]], [e[1], g_[1], g_[2], e[2]], [e[0], g_[0], g_[3], e[3]]], rgb('b08a5c') * (0.75 + 0.5 * r.random()))
b.done(); body('bins', ['bin_tub'], (x - 0.92, y - 0.68, 0), (x + 0.92, y + 0.68, 1.3), lbs=9)

CX, CY, CZ = -5.75, 2.0, 0.34; b = Build('chair', wood, 7); TEAK = rgb('9a6d45'); up = lambda *v: (CX + v[0], CY + v[1], CZ + v[2])
for sx in (-1.08, 0.94):
    b.box(up(sx, -1.0, 0), up(sx + 0.14, -0.82, 1.75), TEAK, 0.4, 2); b.box(up(sx, 0.78, 0), up(sx + 0.14, 0.96, 1.75), TEAK, 0.4, 2); b.box(up(sx - 0.08, -1.15, 1.75), up(sx + 0.22, 1.05, 1.85), TEAK * 1.1, 0.4, 1); b.box(up(sx + 0.02, -0.9, 0.95), up(sx + 0.12, 0.9, 1.15), TEAK * 0.9, 0.4, 1)
for k in np.arange(-0.92, 0.9, 0.31): b.box(up(-0.95, k, 1.08), up(0.95, k + 0.26, 1.16), TEAK, 0.4, 0)
back = lambda u, h, d: up(u, 0.72 + h * 0.3 + d, 1.1 + h)
for u in np.arange(-0.95, 0.9, 0.32): b.quads([[back(u, 0, d), back(u + 0.26, 0, d), back(u + 0.26, 1.75, d), back(u, 1.75, d)] for d in (0, 0.08)] + [[back(u, 1.75, 0), back(u + 0.26, 1.75, 0), back(u + 0.26, 1.75, 0.08), back(u, 1.75, 0.08)]], TEAK, [[(0, 0), (0, 0.1), (0.7, 0.1), (0.7, 0)]] * 3)
b.quads([[back(-1.0, 1.7, -0.03), back(1.0, 1.7, -0.03), back(1.0, 1.95, -0.03), back(-1.0, 1.95, -0.03)], [back(-1.0, 1.7, 0.1), back(1.0, 1.7, 0.1), back(1.0, 1.95, 0.1), back(-1.0, 1.95, 0.1)], [back(-1.0, 1.95, -0.03), back(1.0, 1.95, -0.03), back(1.0, 1.95, 0.1), back(-1.0, 1.95, 0.1)]], TEAK * 1.1)
b.done()
def pillow(b, at, w, d, h, c, n=9):
    """A soft square cushion. `at` turns (across, along, up) into a position."""
    g = np.linspace(-1, 1, n); f = lambda u, v: (1 - abs(u) ** 5) ** 0.5 * (1 - abs(v) ** 5) ** 0.5
    for s_ in (-1, 1): b.quads([[at(u * w, v * d, h / 2 + s_ * h / 2 * f(u, v)) for u, v in ((g[i], g[j]), (g[i + 1], g[j]), (g[i + 1], g[j + 1]), (g[i], g[j + 1]))] for i in range(n - 1) for j in range(n - 1)], c)
b = Build('chair_cushion', matte, 7); CUSH = rgb('c8553d'); pillow(b, lambda u, v, h: up(u, v - 0.1, 1.17 + h), 0.9, 0.86, 0.36, CUSH); pillow(b, lambda u, v, h: up(u, 0.68 + (v + 0.8) * 0.3 - h, 1.62 + v), 0.88, 0.72, 0.3, CUSH * 1.08); b.done(True)
body('furniture', ['chair', 'chair_cushion'], (CX - 1.16, CY - 1.15, CZ), (CX + 1.16, CY + 1.4, CZ + 3.05), lbs=24)

def pot(name, x, y, rad, tall, plant, kind):
    b = Build(name, matte, 8); clay = rgb('b4674a'); prof = [(0.0, 0.0), (0.66, 0.0), (0.92, 0.82), (1.02, 0.82), (1.04, 1.0), (0.9, 1.0), (0.86, 0.9)]
    a = np.arange(22) / 22 * 2 * math.pi; ring = lambda p: np.stack([x + np.cos(a) * p[0] * rad, y + np.sin(a) * p[0] * rad, np.full(22, 0.03 + p[1] * tall)], 1)
    for p, q in zip(prof[:-1], prof[1:]): A_, B_ = ring(p), ring(q); b.quads(np.stack([A_, np.roll(A_, -1, 0), np.roll(B_, -1, 0), B_], 1), shade(clay, 22, 0.08, 0.02))
    S = ring((0.88, 0.9)); b.tris(np.stack([S, np.roll(S, -1, 0), np.broadcast_to((x, y, 0.03 + 0.92 * tall), S.shape)], 1), rgb('3b2b20')); b.done()
    b = Build(name + '_leaf', leaf, 8); r = np.random.default_rng(len(name) + int(rad * 100)); n = 1500 if kind == 'round' else 620; base = np.array((x, y, tall * 0.92))
    if kind == 'round':
        d = unit(r.normal(size=(n, 3))); d[:, 2] = np.abs(d[:, 2]); p = base + d * (r.random(n) ** 0.45)[:, None] * (rad * 1.35, rad * 1.35, plant); u = unit(d + r.normal(size=(n, 3)) * 0.7); v = cards(p, u, unit(np.cross(u, r.normal(size=(n, 3)))), 0.17 + 0.14 * r.random(n), 0.08 + 0.07 * r.random(n), 0.2); c = shade(rgb('5c7a3f'), n, 0.35, 0.07) * (0.35 + 0.8 * r.random((n, 1)))
        w = r.random(n) < 0.12; c[w] = shade(rgb('d8a6b8'), w.sum(), 0.2)
    else:
        a = r.random(n) * 2 * math.pi; o = r.random(n) ** 0.7; d = unit(np.stack([np.cos(a) * o * 0.75, np.sin(a) * o * 0.75, np.ones(n)], -1)); l = plant * (0.6 + 0.5 * r.random(n)); p = base + np.stack([np.cos(a) * o * rad * 0.6, np.sin(a) * o * rad * 0.6, 0 * a], -1) + d * l[:, None] / 2; v = cards(p, d, unit(np.cross(d, r.normal(size=(n, 3)))), l, np.full(n, 0.045), 0.7); c = shade(rgb('7d8c5a'), n, 0.3, 0.06)
    b.quads(v, c); b.done(); HULLS.append((np.array((x, y, tall * 0.95 + plant * 0.45)), np.array((rad * 1.2, rad * 1.2, plant * 0.62)), 8)); body('pots', [name, name + '_leaf'], (x - rad, y - rad, 0), (x + rad, y + rad, tall), top=round(tall + plant, 2), lbs=round(95 * math.pi * (0.8 * rad) ** 2 * tall * 0.8))
pot('pot_a', -0.05, -3.5, 0.66, 1.25, 1.55, 'round'); pot('pot_b', -0.1, -5.15, 0.48, 0.92, 1.35, 'grass')

# ---------- shrubs ----------
print('plants')
SHRUBS = [('shrub_a', 6.4, -2.7, 3.15, 4.5), ('shrub_b', 19.8, -2.95, 3.75, 4.35), ('shrub_c', 27.6, -2.4, 2.1, 3.9), ('shrub_d', -8.8, -1.9, 2.4, 3.7)]
def shrub(name, x, y, rad, tall, kind):
    b = Build(name, leaf, 4); k = {'a': (9000, 0.2, 0.12), 'b': (17000, 0.36, 0.045), 'c': (3600, 0.2, 0.1), 'd': (6000, 0.19, 0.11)}[kind]; n, ln, wd = k
    lobes = sphere(16 if kind != 'c' else 11); lobes[:, 2] = np.abs(lobes[:, 2]) * 0.95 + 0.02; mid = np.array((x, y, tall * 0.42)); size = np.array((rad, rad * 0.86, tall * 0.56)); lc = mid + lobes * size * 0.58; lr = (0.4 + 0.22 * R.random(len(lobes))) * (1 if kind != 'c' else 0.75)
    HULLS.extend((c_, r_ * size * 0.8, 4) for c_, r_ in zip(lc, lr))
    i = R.integers(0, len(lobes), n); d = sphere(n); q = R.random(n) ** 0.4; p = lc[i] + d * (lr[i] * q)[:, None] * size; p[:, 2] = np.abs(p[:, 2]) + 0.08
    if kind == 'b': up = unit((p - (x, y, 0.1)) * (1, 1, 1.5) + R.normal(size=(n, 3)) * 0.55)
    else: up = unit(d * 0.7 + R.normal(size=(n, 3)) * 0.8 + (0, 0, 0.35))
    out = np.linalg.norm((p - mid) / size, axis=1); base = {'a': '66793f', 'b': '566a45', 'c': '7f8765', 'd': '6b7440'}[kind]
    c = shade(rgb(base), n, 0.35, 0.07) * np.clip(0.18 + 0.95 * out ** 1.6, 0.12, 1.25)[:, None]
    if kind == 'd': warm = R.random(n) < 0.2; c[warm] = shade(rgb('9a7a3c'), warm.sum(), 0.3)
    b.quads(cards(p, up, unit(np.cross(up, sphere(n))), ln * (0.65 + 0.7 * R.random(n)), wd * (0.7 + 0.6 * R.random(n)), 0.15), c)
    if kind == 'a': w = (R.random(n) < 0.05) & (out > 0.8); m = w.sum(); b.quads(cards(p[w] + d[w] * 0.08, unit(R.normal(size=(m, 3))), unit(R.normal(size=(m, 3))), np.full(m, 0.13), np.full(m, 0.13)), rgb('e6e2d2'))
    for _ in range(46 if kind != 'c' else 70):
        j = R.integers(0, len(lobes)); e = lc[j] + sphere(1)[0] * lr[j] * size * 0.8; s = np.array((x, y, 0)) + R.normal(size=3) * (0.22, 0.22, 0); m = (s + e) / 2 + R.normal(size=3) * 0.12; tube(s, m, 0.045, 0.03, 4, rgb('5b4a3a'), b); tube(m, e, 0.03, 0.012, 4, rgb('66543f'), b)
    b.done()
for name, *q in SHRUBS: shrub(name, *q, name[-1])

b = Build('pine', leaf); tx, ty = -19, -15; tube((tx, ty, -0.2), (tx + 0.4, ty, 15), 0.75, 0.45, 12, rgb('5a4334'), b); tube((tx + 0.4, ty, 15), (tx, ty, 31), 0.45, 0.08, 9, rgb('5f4837'), b); P, D = [], []
for i in range(150):
    h = 8.5 + 22 * (i / 150) ** 0.9; a = i * 2.4 + R.random(); l = (9.5 * (1 - (h - 7) / 27) + 1.2) * (0.75 + 0.4 * R.random()); s = np.array((tx + 0.2, ty, h)); e = s + (math.cos(a) * l, math.sin(a) * l, l * (0.02 + 0.2 * R.random())); tube(s, e, 0.13 * (1 - h / 40), 0.03, 5, rgb('5a4334'), b)
    m = int(22 * l); t = 0.25 + 0.78 * R.random(m) ** 0.8; q = s + (e - s) * t[:, None] + R.normal(size=(m, 3)) * (0.32 + 0.14 * l * t[:, None]) * (1, 1, 0.5); P.append(q); D.append(np.broadcast_to(unit(e - s), (m, 3)))
P, D = np.concatenate(P), np.concatenate(D); k = 5; P = np.repeat(P, k, 0); D = np.repeat(D, k, 0); n = len(P); dr = unit(D * 0.7 + R.normal(size=(n, 3)) * 0.75 + (0, 0, 0.4)); b.quads(cards(P + dr * 0.25, dr, unit(np.cross(dr, sphere(n))), 0.45 + 0.35 * R.random(n), 0.04 + 0.03 * R.random(n), 0.6), shade(rgb('4f6138'), n, 0.4, 0.07)); b.done()

faces = {o.name: len(o.data.polygons) for o in scene.objects}; print('faces', sum(faces.values()), sorted(faces.items(), key=lambda t: -t[1])[:8])

# ---------- camera, light and picture ----------
cam = bpy.data.cameras.new('photo'); cam.sensor_width = 36; cam.lens = 36 * F; cam.shift_y = HORIZON - ASPECT / 2; cam.shift_y = -(ASPECT / 2 - HORIZON); cam.clip_end = 3000; co = bpy.data.objects.new('photo', cam); co.location = (0, 0, EYE); co.rotation_euler = (math.pi / 2, 0, 0); scene.collection.objects.link(co); scene.camera = co
w = bpy.data.worlds.new('sky'); scene.world = w; w.use_nodes = True; t = w.node_tree; bg = next(x for x in t.nodes if x.type == 'BACKGROUND'); geo = t.nodes.new('ShaderNodeTexCoord'); sep = t.nodes.new('ShaderNodeSeparateXYZ'); ramp = t.nodes.new('ShaderNodeValToRGB'); nz = t.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 2.2; nz.inputs['Detail'].default_value = 6; mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, 4.5); add = t.nodes.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'; add.inputs[1].default_value = 0.22
t.links.new(geo.outputs['Generated'], sep.inputs[0]); t.links.new(geo.outputs['Generated'], mp.inputs[0]); t.links.new(mp.outputs[0], nz.inputs['Vector']); t.links.new(nz.outputs[0], add.inputs[0]); t.links.new(sep.outputs['Z'], add.inputs[2]); t.links.new(add.outputs[0], ramp.inputs[0]); t.links.new(ramp.outputs[0], bg.inputs[0])
ramp.color_ramp.elements[0].position = 0.08; ramp.color_ramp.elements[0].color = (0.62, 0.66, 0.7, 1); ramp.color_ramp.elements[1].position = 0.7; ramp.color_ramp.elements[1].color = (0.36, 0.43, 0.52, 1); bg.inputs[1].default_value = 1.15
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 1.5; sun.angle = 0.35; sun.color = (1, 0.94, 0.85); so = bpy.data.objects.new('sun', sun); so.rotation_euler = (math.radians(48), 0, math.radians(38)); scene.collection.objects.link(so)
scene.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences
# Apple, then Nvidia. Whatever this computer has.
for maker in ('METAL', 'OPTIX', 'CUDA'):
    try:
        pr.compute_device_type = maker; pr.get_devices(); mine = [d for d in pr.devices if d.type == maker]
        if mine: [setattr(d, 'use', d.type == maker) for d in pr.devices]; scene.cycles.device = 'GPU'; print('drawing with', maker, mine[0].name); break
    except TypeError: pass
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast' if MODE != 'none' else 'None'; scene.view_settings.exposure = 0.95
hide = lambda name, off: setattr(bpy.data.objects[name], 'hide_render', off)
for o in scene.objects:
    if o.name.startswith('fix_'): o.hide_render = True
def shoot(path, w, samples):
    scene.render.resolution_x = w; scene.render.resolution_y = round(w * ASPECT); scene.render.resolution_percentage = 100; scene.cycles.samples = samples; scene.cycles.use_denoising = True; scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 91; scene.render.filepath = path; t0 = time.time(); bpy.ops.render.render(write_still=True); print('picture', round(time.time() - t0), 's')

if MODE == 'look':
    shoot(os.path.join(TMP, 'look.jpg'), 960, 40)
    co.location = PLACE @ Vector((62, -34, 26)); d = (PLACE @ Vector((8, 8, 4))) - co.location; co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); cam.shift_y = 0; shoot(os.path.join(TMP, 'look2.jpg'), 960, 24)
    co.location = PLACE @ Vector((-10, 78, 24)); d = (PLACE @ Vector((8, 8, 4))) - co.location; co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); shoot(os.path.join(TMP, 'look3.jpg'), 960, 24)

def measure(w=720, h=480):
    """Looks through the photo's camera and reads off how far away everything is, and what it is."""
    V, Fs, what, base = [], [], [], 0; M = np.array(PLACE)
    def put(v, faces, part, kind): nonlocal base; V.append(v); Fs.extend([[i + base for i in f] for f in faces]); what.extend([(part, kind)] * len(faces)); base += len(v)
    for o in scene.objects:
        if o.type != 'MESH' or o.name.startswith(('fix_', 'grass', 'shrub_', 'pine', 'oaks')) or o.name.endswith('_leaf'): continue
        me = o.data; v = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', v); put(v.reshape(-1, 3), [list(p.vertices) for p in me.polygons], o['part'], o.name)
    t, u = np.meshgrid(np.linspace(0, math.pi, 9), np.linspace(0, 2 * math.pi, 15)[:-1], indexing='ij'); ball = np.stack([np.sin(t) * np.cos(u), np.sin(t) * np.sin(u), np.cos(t)], -1).reshape(-1, 3); bf = [[i * 14 + j, i * 14 + (j + 1) % 14, (i + 1) * 14 + (j + 1) % 14, (i + 1) * 14 + j] for i in range(8) for j in range(14)]
    for c, r, part in HULLS: put(np.maximum(ball * r + c, (-1e9, -1e9, 0)), bf, part, 'shrub')
    V = np.concatenate(V) @ M[:3, :3].T + M[:3, 3]; tree = BVHTree.FromPolygons([tuple(v) for v in V.tolist()], Fs); Z = np.full((h, w), 1e4); I = np.zeros((h, w), np.uint8); inv = PLACE.inverted(); t0 = time.time()
    for j in range(h):
        for i in range(w):
            x, y = (i + 0.5) / w, (j + 0.5) / h; d = Vector(((x - 0.5) / F, 1, -(y * ASPECT - HORIZON) / F)); hit, _, f, _ = tree.ray_cast(Vector((0, 0, EYE)), d.normalized())
            if hit is None: continue
            Z[j, i] = hit.y; part, kind = what[f]
            if kind == 'roof' and (inv @ hit).y > -0.9: part = 0
            I[j, i] = part
    print('measured in', round(time.time() - t0), 's'); return Z, I

if MODE == 'measure':
    Z, I = measure(); h, w = Z.shape; near = Z.min(); d = np.clip(65535 * near / Z, 1, 65535).astype(np.uint16)
    np.concatenate([np.array([w, h, 0, 0], np.uint16), d.ravel()]).tofile(os.path.join(OUT, 'depth.bin')); out = {'w': w, 'h': h}
    for part, name in enumerate(['mulch', 'needles', 'firewood', 'shrub', 'fence', 'bins', 'furniture', 'pots'], 1):
        m = (I == part).ravel(); at = np.flatnonzero(np.diff(m.astype(np.int8))) + 1; runs = np.diff(np.concatenate([[0], at, [m.size]])).tolist(); out[name] = [0] + runs if m[0] else runs
        ys, xs_ = np.nonzero(I == part); print(name, round(m.mean() * 100, 1), '% of the photo, box', [round(float(v), 3) for v in (xs_.min() / w, ys.min() / h, xs_.max() / w, ys.max() / h)])
    json.dump(out, open(os.path.join(OUT, 'masks.json'), 'w'), separators=(',', ':'))
    json.dump(BODIES, open(os.path.join(ROOT, 'shared', 'bodies.json'), 'w'), separators=(',', ':'))

if MODE == 'picture': shoot(os.path.join(OUT, 'house.jpg'), 1536, 96)

if MODE == 'model':
    # Work out how much sky each corner can see, and mix it into the colours so the web page doesn't have to.
    print('soft shadows'); scene.cycles.samples = 32; w_ = scene.world.light_settings; w_.distance = 7
    def soften(objs, hidden):
        for o in scene.objects: o.select_set(o in objs); hid = o.name in hidden; o.hide_render = hid or (o.name.startswith('fix_') and o not in objs)
        bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    t0 = time.time(); meshes = [o for o in scene.objects if o.type == 'MESH']; skip = ('hills', 'oaks'); tints = {}
    # Blender bakes into whichever colour layer it likes, so leave it only one to choose from.
    for o in meshes: c = np.zeros(len(o.data.vertices) * 4, np.float32); o.data.color_attributes['Tint'].data.foreach_get('color', c); tints[o.name] = c.reshape(-1, 4); o.data.color_attributes.remove(o.data.color_attributes['Tint']); o.data.color_attributes.active_color_index = 0; o.data.color_attributes.render_color_index = 0
    # What stays is shaded without the things that get cleared away, or their shade would stay behind on the wall.
    goes = lambda o: o.name in ('mulch', 'mulch_bed', 'needles', 'needles_drift', 'fence_near') or o.name.startswith(('shrub', 'log_', 'stake_', 'bin_', 'chair', 'pot_'))
    old = [o for o in meshes if not o.name.startswith('fix_') and o.name not in skip]; cleared = [o.name for o in meshes if goes(o)]
    soften([o for o in old if not goes(o)], cleared); soften([o for o in old if goes(o)], [])
    soften([o for o in meshes if o.name.startswith('fix_')], cleared); print('took', round(time.time() - t0), 's')
    for o in meshes:
        n = len(o.data.vertices); a, c = np.zeros(n * 4, np.float32), tints[o.name]; o.data.color_attributes['AO'].data.foreach_get('color', a); a = a.reshape(-1, 4); o.data.color_attributes.new('Tint', 'FLOAT_COLOR', 'POINT')
        # Thin loose pieces block their own view of the sky, and the leaves are already darker inside.
        keep = 1 if o.name in skip or o.name in ('glass', 'mulch', 'fix_mulch', 'needles', 'grass') or o.name.startswith('shrub') or o.name.endswith('_leaf') else 0.6 if o.name.startswith(('log_', 'stake_', 'bin_', 'chair', 'pot_')) or o.name in ('trim', 'fix_firewood', 'fix_fence', 'spouts', 'vents', 'pine', 'needles_drift', 'mulch_bed', 'fix_mulch_bed') else 0.15
        c[:, :3] *= keep + (1 - keep) * np.clip(a[:, :1] * 1.08, 0, 1)
        o.data.color_attributes['Tint'].data.foreach_set('color', c.ravel()); o.data.color_attributes.remove(o.data.color_attributes['AO']); o.data.color_attributes.active_color = o.data.color_attributes['Tint']; o.hide_render = False; print(o.name, 'sees', round(float(a[:, 0].mean()), 2), end='; ')
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'house.blend'), compress=True)
    for m, b, tn in MATS.values():
        t = m.node_tree
        for l in list(b.inputs['Base Color'].links): t.links.remove(l)
        if tn: t.links.new(tn.outputs['Color'], b.inputs['Base Color'])
        else: b.inputs['Base Color'].default_value = (1, 1, 1, 1)
    known = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    opt = dict(filepath=os.path.join(OUT, 'house.glb'), export_format='GLB', export_yup=True, export_cameras=False, export_lights=False, export_extras=True, export_animations=False, export_image_format='JPEG', export_image_quality=82, export_vertex_color='NAME', export_vertex_color_name='Tint', export_all_vertex_colors=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=10, export_draco_position_quantization=14, export_draco_normal_quantization=8, export_draco_texcoord_quantization=12, export_draco_color_quantization=6)
    print('not in this Blender:', [k for k in opt if k not in known]); bpy.ops.export_scene.gltf(**{k: v for k, v in opt.items() if k in known})
    print('house.glb', round(os.path.getsize(os.path.join(OUT, 'house.glb')) / 1e6, 2), 'MB')
