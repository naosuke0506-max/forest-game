# 圖鑑の本を、写真のように描く（2026-12-12。利用者の指示「図鑑のクオリティを底上げ。本の実写化レベルのリアルさ」）。
#   Blender（Cycles）で、本の形・革・紙・布・木・金物・血をその場で作り（読み込む画像は make_decals.py の白黒の型だけ）、
#   書架（棚に並ぶ 10 冊）・開いた本（卷ごと）・閉じた表紙（卷ごと）を真上や正面から撮る。
#   字（本文）は画面の側（js/ui/codex.js）で、撮った紙の上に重ねる。その場所（頁の四隅・表紙・棚の本）は layout.json に書き出す。
#
#   使い方：
#     python3 tools/codex/make_decals.py tools/codex/build/decals
#     blender -b -P tools/codex/build_books.py -- --decals tools/codex/build/decals --out tools/codex/build/render \
#       [--only chusei,zohyo] [--what shelf,open,cover] [--res 2400x1600] [--samples 40]
#     python3 tools/codex/pack_books.py tools/codex/build/render   （WebP にして assets/codex/books/ に置き、配置を js/ui/codex-layout.js に）
#   1 枚 5〜6 分（4 つの CPU・2400×1600・40 回）。--only で一部の卷だけ描き直せる（layout.json は前の分と合わさる）。
#   描き直しても、書架の本の場所・頁の四隅が変わらなければ、画面の側は直さなくてよい（変わったら pack_books.py が書く表も変わる）
import bpy, bmesh, math, json, os, sys, random
from mathutils import Vector, Matrix, Euler
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
DECALS = os.path.abspath(arg('--decals', os.path.join(os.path.dirname(__file__), 'build', 'decals')))
OUT = os.path.abspath(arg('--out', os.path.join(os.path.dirname(__file__), 'build', 'render')))
ONLY = [s for s in (arg('--only', '') or '').split(',') if s]
WHAT = (arg('--what', 'shelf,open,cover')).split(',')
RES = [int(v) for v in arg('--res', '2400x1600').split('x')]
SAMPLES = int(arg('--samples', '64'))
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- 場面
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.cycles.glossy_bounces = 3
    sc.cycles.transparent_max_bounces = 12
    sc.render.resolution_x, sc.render.resolution_y = RES
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.render.film_transparent = False
    w = bpy.data.worlds.new('world'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    rp = nt.nodes.new('ShaderNodeValToRGB'); el = rp.color_ramp.elements
    el[0].position, el[0].color = 0.35, (0.004, 0.003, 0.002, 1); el[1].position, el[1].color = 1.0, (0.16, 0.11, 0.07, 1)
    nt.links.new(sep.outputs[2], rp.inputs[0])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 2.2; nz.inputs['Detail'].default_value = 1.0
    nt.links.new(tc.outputs['Generated'], nz.inputs['Vector'])
    blob = nt.nodes.new('ShaderNodeValToRGB'); e2 = blob.color_ramp.elements
    e2[0].position, e2[0].color = 0.58, (0, 0, 0, 1); e2[1].position, e2[1].color = 0.68, (1.6, 1.3, 0.95, 1)
    nt.links.new(nz.outputs['Fac'], blob.inputs[0])
    mx = nt.nodes.new('ShaderNodeMixRGB'); mx.blend_type = 'ADD'; mx.inputs[0].default_value = 1.0
    nt.links.new(rp.outputs[0], mx.inputs[1])
    ml = nt.nodes.new('ShaderNodeMixRGB'); ml.blend_type = 'MULTIPLY'; ml.inputs[0].default_value = 1.0
    nt.links.new(blob.outputs[0], ml.inputs[1]); nt.links.new(rp.outputs[0], ml.inputs[2])
    nt.links.new(ml.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.0
    return sc

# ---------------------------------------------------------------- 節点の手伝い
class Mat:
    def __init__(self, name):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True
        self.nt = self.m.node_tree; self.nt.nodes.clear()
        self.out = self.n('ShaderNodeOutputMaterial')
        self.b = self.n('ShaderNodeBsdfPrincipled')
        self.l(self.b.outputs[0], self.out.inputs[0])
        self.tc = self.n('ShaderNodeTexCoord')
    def n(self, t, **kw):
        node = self.nt.nodes.new(t)
        for k, v in kw.items():
            if hasattr(node, k): setattr(node, k, v)
            else: node.inputs[k].default_value = v
        return node
    def l(self, a, b): self.nt.links.new(a, b)
    def coord(self, space='Object', scale=(1, 1, 1), rot=(0, 0, 0)):
        mp = self.n('ShaderNodeMapping'); mp.inputs['Scale'].default_value = scale; mp.inputs['Rotation'].default_value = rot
        self.l(self.tc.outputs[space], mp.inputs['Vector']); return mp.outputs[0]
    def noise(self, vec, scale, detail=6, rough=0.55, distort=0.0):
        t = self.n('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = detail
        t.inputs['Roughness'].default_value = rough; t.inputs['Distortion'].default_value = distort
        self.l(vec, t.inputs['Vector']); return t
    def voronoi(self, vec, scale, feature='F1', rand=1.0):
        t = self.n('ShaderNodeTexVoronoi'); t.feature = feature; t.inputs['Scale'].default_value = scale
        t.inputs['Randomness'].default_value = rand; self.l(vec, t.inputs['Vector']); return t
    def wave(self, vec, scale, kind='BANDS', direction='X', distort=0.0, detail=2.0, profile='SIN'):
        t = self.n('ShaderNodeTexWave'); t.wave_type = kind
        if kind == 'BANDS': t.bands_direction = direction
        else: t.rings_direction = direction
        t.wave_profile = profile
        t.inputs['Scale'].default_value = scale; t.inputs['Distortion'].default_value = distort; t.inputs['Detail'].default_value = detail
        self.l(vec, t.inputs['Vector']); return t
    def ramp(self, inp, stops):
        r = self.n('ShaderNodeValToRGB'); el = r.color_ramp.elements
        el[0].position, el[0].color = stops[0][0], (*stops[0][1], 1) if len(stops[0][1]) == 3 else stops[0][1]
        el[1].position, el[1].color = stops[-1][0], (*stops[-1][1], 1) if len(stops[-1][1]) == 3 else stops[-1][1]
        for p, c in stops[1:-1]:
            e = el.new(p); e.color = (*c, 1) if len(c) == 3 else c
        self.l(inp, r.inputs[0]); return r.outputs[0]
    def mix(self, fac, a, b, blend='MIX'):
        x = self.n('ShaderNodeMixRGB'); x.blend_type = blend
        for sock, v in ((x.inputs['Fac'], fac), (x.inputs['Color1'], a), (x.inputs['Color2'], b)):
            if isinstance(v, (int, float)): sock.default_value = v if sock.type == 'VALUE' else (v, v, v, 1)
            elif isinstance(v, tuple): sock.default_value = (*v, 1) if len(v) == 3 else v
            else: self.l(v, sock)
        return x.outputs[0]
    def math(self, op, a, b=0.0, clamp=False):
        x = self.n('ShaderNodeMath'); x.operation = op; x.use_clamp = clamp
        for sock, v in ((x.inputs[0], a), (x.inputs[1], b)):
            if isinstance(v, (int, float)): sock.default_value = v
            else: self.l(v, sock)
        return x.outputs[0]
    def maprange(self, v, a0, a1, b0, b1):
        x = self.n('ShaderNodeMapRange'); x.inputs[1].default_value = a0; x.inputs[2].default_value = a1
        x.inputs[3].default_value = b0; x.inputs[4].default_value = b1; self.l(v, x.inputs[0]); return x.outputs[0]
    def bump(self, height, strength=0.3, distance=0.0006, normal=None):
        x = self.n('ShaderNodeBump'); x.inputs['Strength'].default_value = strength; x.inputs['Distance'].default_value = distance
        self.l(height, x.inputs['Height'])
        if normal is not None: self.l(normal, x.inputs['Normal'])
        return x.outputs[0]
    def ao(self, distance=0.01):
        x = self.n('ShaderNodeAmbientOcclusion'); x.inputs['Distance'].default_value = distance; x.samples = 8; x.only_local = True; return x.outputs['AO']
    def image(self, path, space='UV', non_color=True, extension='CLIP'):
        x = self.n('ShaderNodeTexImage'); x.image = bpy.data.images.load(path, check_existing=True)
        if non_color: x.image.colorspace_settings.name = 'Non-Color'
        x.extension = extension; self.l(self.tc.outputs[space], x.inputs['Vector']); return x
    def set(self, **kw):
        for k, v in kw.items():
            sock = self.b.inputs[k]
            if isinstance(v, (int, float)): sock.default_value = v
            elif isinstance(v, tuple): sock.default_value = (*v, 1) if (len(v) == 3 and sock.type == 'RGBA') else v
            else: self.l(v, sock)
        return self

def srgb(c):
    """sRGB の 0〜255 → 線形"""
    def f(x):
        x = x / 255
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return tuple(f(v) for v in c)

# ---------------------------------------------------------------- 質感
def mat_leather(name, base, dark, grain=520, rough=(0.42, 0.68), crease=1.0, wear=None, sheen=0.0):
    M = Mat(name)
    co = M.coord('Object')
    # 粒（革のしぼ）：ぼかした voronoi を少しゆがめて
    warp = M.noise(co, 40, 4)
    wco = M.mix(0.04, co, warp.outputs['Color'], 'LINEAR_LIGHT')
    vor = M.voronoi(wco, grain, 'SMOOTH_F1')
    pits = M.ramp(vor.outputs['Distance'], [(0.0, (0, 0, 0)), (0.55, (1, 1, 1))])
    # 大きなしわと色むら
    big = M.noise(co, 3.2, 12, 0.62, 0.3)
    creaseM = M.ramp(big.outputs['Fac'], [(0.47, (0, 0, 0)), (0.5, (1, 1, 1)), (0.53, (0, 0, 0))])
    mott = M.noise(co, 14, 8, 0.6)
    col = M.mix(M.math('MULTIPLY', mott.outputs['Fac'], 0.9), base, dark)
    col = M.mix(M.math('MULTIPLY', creaseM, 0.55 * crease), col, tuple(v * 0.45 for v in dark))
    col = M.mix(M.math('MULTIPLY', M.math('SUBTRACT', 1.0, pits), 0.35), col, tuple(v * 0.6 for v in dark))
    if wear:   # 擦れて明るくなった所（角・縁）
        ed = M.n('ShaderNodeBevel'); ed.inputs['Radius'].default_value = 0.004
        geo = M.n('ShaderNodeNewGeometry')
        dot = M.n('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'; M.l(ed.outputs[0], dot.inputs[0]); M.l(geo.outputs['Normal'], dot.inputs[1])
        edge = M.ramp(dot.outputs['Value'], [(0.80, (1, 1, 1)), (0.98, (0, 0, 0))])
        wn = M.noise(co, 60, 6)
        edge = M.math('MULTIPLY', edge, M.maprange(wn.outputs['Fac'], 0.35, 0.65, 0.2, 1.0), True)
        col = M.mix(edge, col, wear)
    dirt = M.ao(0.006)
    col = M.mix(M.math('SUBTRACT', 1.0, dirt), col, (0.01, 0.008, 0.006), 'MIX')
    rgh = M.maprange(mott.outputs['Fac'], 0.3, 0.7, rough[0], rough[1])
    h = M.math('ADD', M.math('MULTIPLY', pits, 0.6), M.math('MULTIPLY', creaseM, -0.8))
    M.set(**{'Base Color': col, 'Roughness': rgh, 'Specular IOR Level': 0.32, 'Normal': M.bump(h, 0.45, 0.0005)})
    if sheen: M.set(**{'Sheen Weight': sheen, 'Sheen Roughness': 0.4})
    return M.m

def mat_paper(name, base, aged=0.5, fiber=1.0, foxing=0.3, edge=0.5, ruled=None, mirror=False, stains=0.0, wet=False):
    M = Mat(name)
    co = M.coord('Object')
    fib = M.noise(M.coord('Object', (1, 3.5, 1)), 900, 10, 0.7)
    mott = M.noise(co, 9, 8, 0.6)
    col = M.mix(M.math('MULTIPLY', fib.outputs['Fac'], 0.18 * fiber), base, tuple(v * 0.78 for v in base))
    agedC = (base[0] * 0.86, base[1] * 0.72, base[2] * 0.48)
    col = M.mix(M.math('MULTIPLY', M.maprange(mott.outputs['Fac'], 0.35, 0.7, 0, 1), aged), col, agedC)
    if foxing:
        sp = M.voronoi(M.coord('Object'), 26, 'F1')
        spot = M.ramp(sp.outputs['Distance'], [(0.0, (1, 1, 1)), (0.10, (0, 0, 0))])
        sel = M.ramp(sp.outputs['Color'], [(0.0, (0, 0, 0)), (1.0 - foxing * 0.35, (0, 0, 0)), (1.0, (1, 1, 1))])
        col = M.mix(M.math('MULTIPLY', M.math('MULTIPLY', spot, sel), 0.6), col, (base[0] * 0.55, base[1] * 0.38, base[2] * 0.18))
    if edge:   # 頁の縁が焼けて濃い
        sep = M.n('ShaderNodeSeparateXYZ'); M.l(M.tc.outputs['UV'], sep.inputs[0])
        du = M.math('MINIMUM', sep.outputs[0], M.math('SUBTRACT', 1.0, sep.outputs[0]))
        dv = M.math('MINIMUM', sep.outputs[1], M.math('SUBTRACT', 1.0, sep.outputs[1]))
        d = M.math('MINIMUM', du, dv)
        en = M.noise(co, 30, 6)
        d = M.math('ADD', d, M.math('MULTIPLY', M.math('SUBTRACT', en.outputs['Fac'], 0.5), 0.03))
        burn = M.math('POWER', M.maprange(d, 0.0, 0.13, 1.0, 0.0), 2.2)
        burn = M.math('MULTIPLY', burn, edge)
        col = M.mix(burn, col, (base[0] * 0.6, base[1] * 0.45, base[2] * 0.25))
    if ruled:
        img = M.image(ruled, 'UV')
        if mirror:
            mp = M.n('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (-1, 1, 1); mp.inputs['Location'].default_value = (1, 0, 0)
            M.l(M.tc.outputs['UV'], mp.inputs['Vector']); M.l(mp.outputs[0], img.inputs['Vector'])
        sep = M.n('ShaderNodeSeparateColor'); M.l(img.outputs['Color'], sep.inputs[0])
        col = M.mix(M.math('MULTIPLY', sep.outputs[0], 0.55), col, srgb((120, 160, 205)))
        col = M.mix(M.math('MULTIPLY', sep.outputs[1], 0.6), col, srgb((205, 90, 90)))
    M.set(**{'Base Color': col, 'Roughness': 0.88, 'Normal': M.bump(fib.outputs['Fac'], 0.06, 0.0002)})
    return M.m

def mat_page_edge(name, base, gilt=False, dirt=0.3):
    M = Mat(name)
    co = M.coord('Object')
    wav = M.wave(co, 900, 'BANDS', 'Z', 3.0, 2.0)   # 紙の重なりの細い筋（object の z 方向）
    n = M.noise(co, 80, 4)
    lines = M.ramp(wav.outputs['Fac'], [(0.0, (0.55, 0.55, 0.55)), (0.5, (1, 1, 1)), (1.0, (0.7, 0.7, 0.7))])
    if gilt:
        col = M.mix(0.4, (0.80, 0.58, 0.24), lines, 'MULTIPLY')
        M.set(**{'Base Color': col, 'Metallic': 1.0, 'Roughness': M.maprange(n.outputs['Fac'], 0.3, 0.7, 0.25, 0.5)})
    else:
        col = M.mix(1.0, base, lines, 'MULTIPLY')
        col = M.mix(M.math('MULTIPLY', n.outputs['Fac'], dirt), col, (base[0] * 0.5, base[1] * 0.42, base[2] * 0.3))
        M.set(**{'Base Color': col, 'Roughness': 0.9})
    M.set(**{'Normal': M.bump(wav.outputs['Fac'], 0.25, 0.0002)})
    return M.m

def mat_cloth(name, base, dark, scale=1100, fuzz=0.4):
    M = Mat(name)
    co = M.coord('Object')
    a = M.wave(co, scale, 'BANDS', 'X', 1.2, 1.0, 'SIN'); b = M.wave(co, scale, 'BANDS', 'Y', 1.2, 1.0, 'SIN')
    weave = M.math('MULTIPLY', a.outputs['Fac'], b.outputs['Fac'])
    mott = M.noise(co, 12, 8, 0.6)
    col = M.mix(M.math('MULTIPLY', mott.outputs['Fac'], 0.7), base, dark)
    col = M.mix(M.math('MULTIPLY', M.math('SUBTRACT', 1, weave), 0.35), col, tuple(v * 0.55 for v in dark))
    dirt = M.ao(0.006)
    col = M.mix(M.math('SUBTRACT', 1.0, dirt), col, (0.01, 0.01, 0.008))
    M.set(**{'Base Color': col, 'Roughness': 0.86, 'Sheen Weight': fuzz, 'Sheen Roughness': 0.6,
             'Normal': M.bump(weave, 0.35, 0.0003)})
    return M.m

def mat_wood(name, light, dark, scale=3.0, coat=0.5, grain_dir='Y'):
    M = Mat(name)
    sc = (1, 0.12, 1) if grain_dir == 'Y' else (0.12, 1, 1)
    co = M.coord('Object', sc)
    rings = M.wave(co, scale, 'RINGS', 'Z', 9.0, 3.0)
    fine = M.noise(M.coord('Object', (2, 0.05, 2) if grain_dir == 'Y' else (0.05, 2, 2)), 120, 6, 0.6)
    col = M.mix(M.ramp(rings.outputs['Fac'], [(0.0, (1, 1, 1)), (0.6, (0.3, 0.3, 0.3)), (1.0, (0, 0, 0))]), light, dark)
    col = M.mix(M.math('MULTIPLY', fine.outputs['Fac'], 0.5), col, tuple(v * 0.6 for v in dark))
    sc2 = M.noise(M.coord('Object', (1, 30, 1)), 25, 3)
    scratch = M.ramp(sc2.outputs['Fac'], [(0.0, (0, 0, 0)), (0.78, (0, 0, 0)), (0.8, (1, 1, 1))])
    rough = M.maprange(scratch, 0, 1, 0.38, 0.6)
    M.set(**{'Base Color': col, 'Roughness': rough, 'Coat Weight': coat, 'Coat Roughness': 0.18,
             'Normal': M.bump(M.math('ADD', fine.outputs['Fac'], M.math('MULTIPLY', scratch, -0.4)), 0.12, 0.0004)})
    return M.m

def mat_metal(name, base, rough=0.32, rust=0.0, scratches=0.5, tarnish=0.5, rust_col=(0.075, 0.026, 0.010)):
    M = Mat(name)
    co = M.coord('Object')
    n = M.noise(co, 60, 8, 0.6)
    sc = M.noise(M.coord('Object', (1, 40, 1), (0, 0, 0.6)), 30, 2)
    scr = M.ramp(sc.outputs['Fac'], [(0.0, (0, 0, 0)), (0.82, (0, 0, 0)), (0.84, (1, 1, 1))])
    rgh = M.maprange(n.outputs['Fac'], 0.3, 0.7, rough * 0.7, rough * 1.4)
    rgh = M.mix(M.math('MULTIPLY', scr, scratches), rgh, 0.12)
    col = base
    if tarnish:
        dirt = M.ao(0.004)
        col = M.mix(M.math('MULTIPLY', M.math('SUBTRACT', 1.0, dirt), tarnish), col, tuple(v * 0.25 for v in base))
    met = 1.0
    if rust:
        rn = M.noise(co, 18, 10, 0.65, 0.4)
        rm = M.ramp(rn.outputs['Fac'], [(0.0, (0, 0, 0)), (max(0.01, 0.62 - rust * 0.3), (0, 0, 0)), (0.68 - rust * 0.25, (1, 1, 1))])
        rn2 = M.noise(co, 140, 6)
        rc = M.mix(rn2.outputs['Fac'], rust_col, (rust_col[0] * 2.4, rust_col[1] * 1.7, rust_col[2] * 1.2))
        col = M.mix(rm, col, rc)
        met = M.math('SUBTRACT', 1.0, rm)
        rgh = M.mix(rm, rgh, 0.92)
        M.set(**{'Normal': M.bump(M.math('ADD', rm, M.math('MULTIPLY', rn2.outputs['Fac'], 0.5)), 0.35, 0.0004)})
    M.set(**{'Base Color': col, 'Metallic': met, 'Roughness': rgh})
    return M.m

def mat_simple(name, color, rough=0.5, metallic=0.0, **kw):
    M = Mat(name)
    M.set(**{'Base Color': color, 'Roughness': rough, 'Metallic': metallic}, **kw)
    return M.m

def mat_bone(name):
    M = Mat(name)
    co = M.coord('Object')
    n = M.noise(co, 50, 8, 0.6)
    col = M.mix(n.outputs['Fac'], srgb((222, 210, 180)), srgb((160, 140, 105)))
    M.set(**{'Base Color': col, 'Roughness': 0.55, 'Subsurface Weight': 0.2, 'Subsurface Radius': (0.004, 0.002, 0.001), 'Normal': M.bump(n.outputs['Fac'], 0.2, 0.0005)})
    return M.m

def mat_skin(name):
    M = Mat(name)
    co = M.coord('Object')
    vein = M.voronoi(M.mix(0.08, co, M.noise(co, 20, 4).outputs['Color'], 'LINEAR_LIGHT'), 55, 'DISTANCE_TO_EDGE')
    vm = M.ramp(vein.outputs['Distance'], [(0.0, (1, 1, 1)), (0.035, (0, 0, 0))])
    mott = M.noise(co, 10, 8, 0.6)
    col = M.mix(mott.outputs['Fac'], srgb((100, 72, 62)), srgb((52, 28, 26)))
    col = M.mix(M.math('MULTIPLY', vm, 0.85), col, srgb((48, 8, 22)))
    wr = M.noise(M.coord('Object', (1, 6, 1)), 40, 6, 0.7)
    M.set(**{'Base Color': col, 'Roughness': M.maprange(mott.outputs['Fac'], 0.3, 0.7, 0.35, 0.6), 'Subsurface Weight': 0.35,
             'Subsurface Radius': (0.008, 0.003, 0.002), 'Coat Weight': 0.25, 'Coat Roughness': 0.3,
             'Normal': M.bump(M.math('ADD', M.math('MULTIPLY', vm, 0.5), wr.outputs['Fac']), 0.35, 0.0006)})
    return M.m

def mat_eye(name):
    """白目（赤い筋）・黄金の虹彩・縦長の瞳。object の -Y が前（目の正面）"""
    M = Mat(name)
    co = M.coord('Object')
    sep = M.n('ShaderNodeSeparateXYZ'); M.l(co, sep.inputs[0])
    # 正面からの角度（x, z の距離）
    r = M.math('SQRT', M.math('ADD', M.math('MULTIPLY', sep.outputs[0], sep.outputs[0]), M.math('MULTIPLY', sep.outputs[2], sep.outputs[2])))
    front = M.math('LESS_THAN', sep.outputs[1], 0.0)
    iris = M.math('MULTIPLY', M.math('LESS_THAN', r, 0.0105), front)
    # 縦長の瞳：x を 3 倍にした距離
    rp = M.math('SQRT', M.math('ADD', M.math('MULTIPLY', M.math('MULTIPLY', sep.outputs[0], 3.2), M.math('MULTIPLY', sep.outputs[0], 3.2)),
                                 M.math('MULTIPLY', sep.outputs[2], sep.outputs[2])))
    pupil = M.math('MULTIPLY', M.math('LESS_THAN', rp, 0.0095), front)
    radial = M.wave(co, 900, 'RINGS', 'Y', 6.0, 4.0)
    irisC = M.mix(radial.outputs['Fac'], srgb((235, 170, 40)), srgb((150, 30, 10)))
    vein = M.voronoi(co, 120, 'DISTANCE_TO_EDGE')
    vm = M.ramp(vein.outputs['Distance'], [(0.0, (1, 1, 1)), (0.03, (0, 0, 0))])
    white = M.mix(M.math('MULTIPLY', vm, 0.8), srgb((225, 205, 190)), srgb((150, 15, 15)))
    col = M.mix(iris, white, irisC)
    col = M.mix(pupil, col, (0.0, 0.0, 0.0))
    M.set(**{'Base Color': col, 'Roughness': 0.25, 'Coat Weight': 1.0, 'Coat Roughness': 0.02,
             'Emission Color': srgb((255, 120, 20)), 'Emission Strength': M.math('MULTIPLY', M.math('SUBTRACT', iris, pupil), 1.6),
             'Subsurface Weight': 0.15})
    return M.m

def mat_screen(name, decal=None):
    M = Mat(name)
    em = (0, 0, 0)
    strength = 0.0
    if decal:
        img = M.image(decal, 'UV')
        strength = M.math('MULTIPLY', img.outputs['Color'], 6.0)
        em = srgb((90, 220, 255))
    grid = M.wave(M.coord('UV'), 60, 'BANDS', 'Y', 0.0, 0.0, 'SAW')
    g = M.ramp(grid.outputs['Fac'], [(0.0, (0, 0, 0)), (0.97, (0, 0, 0)), (1.0, (1, 1, 1))])
    strength = M.math('ADD', strength, M.math('MULTIPLY', g, 0.08))
    M.set(**{'Base Color': (0.004, 0.006, 0.01), 'Roughness': 0.04, 'Coat Weight': 1.0, 'Coat Roughness': 0.01,
             'Emission Color': em if isinstance(em, tuple) and decal else srgb((90, 220, 255)), 'Emission Strength': strength})
    return M.m

def mat_decal(name, mask_path, shader, invert=False, threshold=None, bump=0.0, channel=None):
    """白黒の型で、shader（Principled の設定の dict）を表紙の上に載せる（型の黒い所は透ける）"""
    M = Mat(name)
    img = M.image(mask_path, 'UV')
    fac = img.outputs['Color']
    if channel is not None:
        sep = M.n('ShaderNodeSeparateColor'); M.l(img.outputs['Color'], sep.inputs[0]); fac = sep.outputs[channel]
    if invert: fac = M.math('SUBTRACT', 1.0, fac)
    if threshold: fac = M.maprange(fac, threshold[0], threshold[1], 0, 1)
    for k, v in shader.items():
        if callable(v): v = v(M)
        M.set(**{k: v})
    if bump:
        M.set(**{'Normal': M.bump(fac, bump, 0.0004)})
    tr = M.n('ShaderNodeBsdfTransparent')
    mx = M.n('ShaderNodeMixShader'); M.l(fac, mx.inputs[0]); M.l(tr.outputs[0], mx.inputs[1]); M.l(M.b.outputs[0], mx.inputs[2])
    M.l(mx.outputs[0], M.out.inputs[0])
    M.m.blend_method = 'HASHED'
    return M.m

def mat_blood(name, mask_path, fresh=False, gain=1.0):
    """血の跡：型の濃さ（縁が濃い）で、薄く染みた赤茶〜濃い黒赤。fresh は濡れて光る"""
    M = Mat(name)
    img = M.image(mask_path, 'UV')
    n = M.noise(M.coord('Object'), 500, 6)
    dens = M.math('MULTIPLY', img.outputs['Color'], M.maprange(n.outputs['Fac'], 0.3, 0.7, 0.8 * gain, 1.15 * gain))
    alpha = M.maprange(dens, 0.03, 0.30, 0.0, 1.0)
    if fresh:
        col = M.mix(M.maprange(dens, 0.2, 0.9, 0, 1), srgb((128, 14, 14)), srgb((42, 2, 4)))
        M.set(**{'Base Color': col, 'Roughness': 0.1, 'Coat Weight': 0.9, 'Coat Roughness': 0.05,
                 'Normal': M.bump(dens, 0.25, 0.0004)})
    else:
        col = M.mix(M.maprange(dens, 0.15, 0.85, 0, 1), srgb((150, 66, 48)), srgb((52, 10, 8)))
        M.set(**{'Base Color': col, 'Roughness': M.maprange(dens, 0.2, 0.9, 0.75, 0.35)})
    tr = M.n('ShaderNodeBsdfTransparent')
    mx = M.n('ShaderNodeMixShader'); M.l(alpha, mx.inputs[0]); M.l(tr.outputs[0], mx.inputs[1]); M.l(M.b.outputs[0], mx.inputs[2])
    M.l(mx.outputs[0], M.out.inputs[0])
    return M.m

def foil(color=(0.95, 0.70, 0.30), rough=0.22, vary=(0.6, 1.8)):
    def f(M):
        n = M.noise(M.coord('Object'), 300, 6)
        return M.maprange(n.outputs['Fac'], 0.3, 0.7, rough * vary[0], rough * vary[1])
    return {'Base Color': color, 'Metallic': 1.0, 'Roughness': f}

# ---------------------------------------------------------------- 形
def mesh_obj(name, verts, faces, mat=None, uvs=None, smooth=False, mats=None, mat_idx=None):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    if uvs:
        uv = me.uv_layers.new(name='UV')
        for poly in me.polygons:
            for li, vi in zip(poly.loop_indices, poly.vertices):
                uv.data[li].uv = uvs[vi]
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if mats:
        for m in mats: me.materials.append(m)
        if mat_idx:
            for poly, i in zip(me.polygons, mat_idx): poly.material_index = i
    elif mat: me.materials.append(mat)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return ob

def box(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.0008, segs=3):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = mesh_obj(name, v, f, mat)
    if bevel:
        bv = ob.modifiers.new('bevel', 'BEVEL'); bv.width = bevel; bv.segments = segs; bv.limit_method = 'NONE'; bv.harden_normals = False
        for p in ob.data.polygons: p.use_smooth = True
    return ob

def plane(name, x0, x1, y0, y1, z, mat, sub=1):
    verts, faces, uvs = [], [], []
    for j in range(sub + 1):
        for i in range(sub + 1):
            u, v = i / sub, j / sub
            verts.append((x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z)); uvs.append((u, v))
    for j in range(sub):
        for i in range(sub):
            a = j * (sub + 1) + i
            faces.append((a, a + 1, a + sub + 2, a + sub + 1))
    return mesh_obj(name, verts, faces, mat, uvs)

def decal(name, x0, x1, y0, y1, z, mask, shader, **kw):
    return plane(name, x0, x1, y0, y1, z, mat_decal(name, mask, shader, **kw))

def surf_decal(name, x0, x1, y0, y1, surf, mat, n=24, lift=0.00025):
    """曲がった頁の上に沿わせて貼る（surf(x, y) が頁の高さ）"""
    verts, faces, uvs = [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n
            verts.append((x, y, surf(x, y) + lift)); uvs.append((i / n, j / n))
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i; faces.append((a, a + 1, a + n + 2, a + n + 1))
    return mesh_obj(name, verts, faces, mat, uvs, smooth=True)

def cylinder(name, p0, p1, r, mat, n=16, caps=True):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0; L = d.length
    q = d.to_track_quat('Z', 'Y')
    verts, faces = [], []
    for k in range(2):
        for i in range(n):
            a = 2 * math.pi * i / n
            verts.append((r * math.cos(a), r * math.sin(a), L * k))
    for i in range(n): faces.append((i, (i + 1) % n, n + (i + 1) % n, n + i))
    if caps: faces.append(tuple(range(n - 1, -1, -1))); faces.append(tuple(range(n, 2 * n)))
    ob = mesh_obj(name, verts, faces, mat, smooth=True)
    ob.matrix_world = Matrix.Translation(p0) @ q.to_matrix().to_4x4()
    return ob

def torus_link(name, at, rot, R, r, mat, stretch=1.6):
    """鎖の輪 1 つ（長円の輪）"""
    verts, faces = [], []
    nu, nv = 20, 10
    for i in range(nu):
        a = 2 * math.pi * i / nu
        cx, cy = math.cos(a) * R * stretch, math.sin(a) * R
        for j in range(nv):
            b = 2 * math.pi * j / nv
            nx, ny = math.cos(a), math.sin(a)
            verts.append((cx + nx * r * math.cos(b), cy + ny * r * math.cos(b), r * math.sin(b)))
    for i in range(nu):
        for j in range(nv):
            a, b2 = i * nv + j, ((i + 1) % nu) * nv + j
            faces.append((a, b2, ((i + 1) % nu) * nv + (j + 1) % nv, i * nv + (j + 1) % nv))
    ob = mesh_obj(name, verts, faces, mat, smooth=True)
    ob.matrix_world = Matrix.Translation(at) @ rot.to_matrix().to_4x4()
    return ob

def chain(name, pts, link, mat, wire=None, sag=0.0):
    """pts をつなぐ鎖（輪を交互に 90° ねじって並べる）"""
    wire = wire or link * 0.28
    step = link * 2 * 1.6 * 0.78
    obs = []
    k = 0
    for a, b in zip(pts[:-1], pts[1:]):
        a, b = Vector(a), Vector(b)
        L = (b - a).length; n = max(1, int(L / step))
        for i in range(n):
            t = (i + 0.5) / n
            p = a.lerp(b, t)
            p.z += -sag * math.sin(math.pi * t)
            d = (b - a).normalized()
            q = d.to_track_quat('X', 'Z')
            rot = q.to_euler(); m = q.to_matrix()
            twist = Matrix.Rotation(math.pi / 2 if k % 2 else 0.0, 3, 'X')
            obs.append(torus_link(f'{name}{k}', p, (m @ twist).to_quaternion(), link, wire, mat))
            k += 1
    return obs

def rivet(name, at, r, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=at, segments=16, ring_count=8)
    ob = bpy.context.active_object; ob.name = name; ob.scale.z = 0.45
    ob.data.materials.append(mat)
    for p in ob.data.polygons: p.use_smooth = True
    return ob

# ---------------------------------------------------------------- 頁の塊（開いた本の片側）
def page_block(name, side, W, H, S, z0, mats, deckle=0.0, seed=0, curl=1.0, fan=0.0045):
    """side：+1 右頁・−1 左頁。u（背からの距離）0〜W、高さ H、厚み S。上の面は紙、まわりは頁の縁。
       背の近くで紙が沈み（のど）、外の縁へ少し下がる。外の縁の先 fan m は、重なった頁の縁が斜めに見える所（縁の質感）"""
    rnd = random.Random(seed)
    nx, ny, nf = 72, 40, 5
    def ztop(u):
        u = min(u, W)
        g = 1 - math.exp(-u / (0.022 * curl))
        return z0 + S * g * (1 - 0.22 * (u / W) ** 1.6) + 0.004 * math.sin(math.pi * min(1, u / 0.09)) * (1 - u / W) * curl
    ph = [rnd.uniform(0, 6.28) for _ in range(6)]
    def cockle(u, v):   # 紙のうねり（±1 mm ほど。のどと縁では小さく）
        k = min(1.0, u / 0.03) * min(1.0, (W - u) / 0.01 + 0.2)
        return k * 0.0007 * (math.sin(u * 61 + ph[0]) * math.sin(v * 37 + ph[1]) + 0.6 * math.sin(u * 23 + v * 41 + ph[2])
                             + 0.4 * math.sin(u * 97 - v * 19 + ph[3]))
    verts, faces, uvs, idx = [], [], [], []
    cols = [W * i / nx for i in range(nx + 1)]
    zW = ztop(W)
    fanc = [(W + fan * (k / nf) ** 0.8, zW - (zW - z0) * 0.85 * (k / nf) ** 1.5) for k in range(1, nf + 1)]
    grid = {}
    # ちぎった紙の縁：なめらかなうねり（いくつかの波を重ねる）に小さなささくれ。1 点ずつ乱数だと、のこぎりの歯のように揃って見えた（2026-12-12）
    dph = [rnd.uniform(0, 6.28) for _ in range(9)]
    def tear(t, k):
        if not deckle: return 0.0
        w = (0.55 * math.sin(t * 23 + dph[k]) + 0.3 * math.sin(t * 61 + dph[k + 1]) + 0.2 * math.sin(t * 149 + dph[k + 2]))
        return deckle * (w + rnd.uniform(-0.18, 0.18))
    for j in range(ny + 1):
        v = -H / 2 + H * j / ny
        dv = tear(v, 0)
        for i in range(nx + 1 + nf):
            if i <= nx: u, z = cols[i], ztop(cols[i]) + cockle(cols[i], v)
            else: u, z = fanc[i - nx - 1]
            ex = dv if (deckle and i >= nx) else 0.0
            ey = tear(min(u, W) * (1 if j == 0 else -1.3), 3 if j == 0 else 6) * (1.0 if u > 0.012 else u / 0.012) if (deckle and j in (0, ny)) else 0.0
            grid[(i, j)] = len(verts)
            verts.append((side * (u + ex), v + ey, z)); uvs.append((min(1.0, u / W), j / ny))
    for j in range(ny):
        for i in range(nx + nf):
            a, b, c, d = grid[(i, j)], grid[(i + 1, j)], grid[(i + 1, j + 1)], grid[(i, j + 1)]
            faces.append((a, b, c, d) if side > 0 else (a, d, c, b)); idx.append(0 if i < nx else 1)
    # まわりの壁：外の縁・頭（v=+H/2）・地（v=−H/2）
    def skirt(chain_ids):
        for a, b in zip(chain_ids[:-1], chain_ids[1:]):
            pa, pb = verts[a], verts[b]
            ia = len(verts); verts.append((pa[0], pa[1], z0)); uvs.append(uvs[a])
            ib = len(verts); verts.append((pb[0], pb[1], z0)); uvs.append(uvs[b])
            f = (a, b, ib, ia)
            faces.append(f if side > 0 else f[::-1]); idx.append(1)
    last = nx + nf
    skirt([grid[(last, j)] for j in range(ny + 1)])
    skirt([grid[(i, ny)] for i in range(last, -1, -1)])
    skirt([grid[(i, 0)] for i in range(last + 1)])
    ob = mesh_obj(name, verts, faces, uvs=uvs, mats=mats, mat_idx=idx, smooth=True)
    return ob, ztop, (lambda u, v: ztop(u) + cockle(min(max(u, 0.0), W), v))

# ---------------------------------------------------------------- 卷ごとの本
#   W・H：表紙の板の幅・高さ（m）、T：閉じた厚み、board：板の厚み、over：板が頁より出る分
THEMES = {
    'genshi': dict(W=0.205, H=0.285, T=0.075, board=0.006, over=0.006, label='原始卷'),
    'chusei': dict(W=0.190, H=0.262, T=0.058, board=0.005, over=0.004, label='中世卷'),
    'kinsei': dict(W=0.172, H=0.250, T=0.016, board=0.0008, over=0.0005, label='近世卷', rtl=True),
    'gendai': dict(W=0.160, H=0.234, T=0.036, board=0.003, over=0.003, label='現代卷'),
    'mirai': dict(W=0.180, H=0.250, T=0.012, board=0.004, over=0.0, label='未來卷'),
    'zohyo': dict(W=0.150, H=0.212, T=0.024, board=0.0018, over=0.002, label='雜兵卷'),
    'kyoteki': dict(W=0.192, H=0.265, T=0.060, board=0.005, over=0.004, label='強敵卷'),
    'shuryo': dict(W=0.205, H=0.285, T=0.070, board=0.006, over=0.005, label='首領卷', sealed=True),
    'maou': dict(W=0.220, H=0.300, T=0.080, board=0.007, over=0.005, label='魔王卷', sealed=True),
    'shokei': dict(W=0.185, H=0.255, T=0.052, board=0.006, over=0.004, label='處刑人之書'),
}
HERO_ORDER = ['genshi', 'chusei', 'kinsei', 'gendai', 'mirai']
BEAST_ORDER = ['zohyo', 'kyoteki', 'shuryo', 'maou', 'shokei']
D = lambda n: os.path.join(DECALS, n + '.png')

def materials(theme):
    """卷ごとの質感：cover（表紙）・paper（頁）・edge（頁の縁）・inner（見返し）"""
    if theme == 'genshi':
        return dict(cover=mat_leather('hide', srgb((150, 112, 72)), srgb((88, 60, 36)), grain=160, rough=(0.55, 0.85), crease=1.6, wear=srgb((182, 150, 110))),
                    paper=lambda m: mat_paper('paper' + m, srgb((206, 184, 146)), aged=0.9, fiber=2.2, foxing=0.5, edge=0.7, mirror=m == 'L'),
                    edge=mat_page_edge('edge', srgb((190, 166, 128)), dirt=0.6))
    if theme == 'chusei':
        return dict(cover=mat_leather('oxblood', srgb((104, 22, 20)), srgb((46, 8, 8)), grain=600, rough=(0.38, 0.6), wear=srgb((128, 52, 38))),
                    paper=lambda m: mat_paper('parch' + m, srgb((232, 212, 172)), aged=0.95, foxing=0.45, edge=0.75, mirror=m == 'L'),
                    edge=mat_page_edge('gilt', srgb((220, 200, 160)), gilt=True))
    if theme == 'kinsei':
        return dict(cover=mat_cloth('indigo', srgb((30, 42, 92)), srgb((12, 18, 46)), scale=2200, fuzz=0.08),
                    paper=lambda m: mat_paper('washi' + m, srgb((236, 226, 202)), aged=0.4, fiber=2.8, foxing=0.15, edge=0.3, mirror=m == 'L'),
                    edge=mat_page_edge('edge', srgb((228, 216, 190)), dirt=0.2))
    if theme == 'gendai':
        return dict(cover=mat_cloth('cloth', srgb((36, 58, 44)), srgb((18, 30, 22)), scale=1400),
                    paper=lambda m: mat_paper('paper' + m, srgb((240, 234, 220)), aged=0.15, fiber=0.6, foxing=0.04, edge=0.12, mirror=m == 'L'),
                    edge=mat_page_edge('edge', srgb((236, 230, 214)), dirt=0.1))
    if theme == 'mirai':
        return dict(cover=mat_metal('anod', srgb((22, 24, 28)), rough=0.35, scratches=0.2, tarnish=0.2),
                    paper=lambda m: mat_screen('screen' + m), edge=mat_metal('rim', srgb((60, 64, 70)), rough=0.3))
    if theme == 'zohyo':
        return dict(cover=mat_cloth('canvas', srgb((150, 128, 92)), srgb((84, 68, 46)), scale=700, fuzz=0.3),
                    paper=lambda m: mat_paper('note' + m, srgb((238, 234, 222)), aged=0.35, fiber=0.5, foxing=0.1, edge=0.3, ruled=D('ruled'), mirror=m == 'L'),
                    edge=mat_page_edge('edge', srgb((232, 228, 216)), dirt=0.5))
    if theme == 'kyoteki':
        return dict(cover=mat_leather('black', srgb((26, 24, 24)), srgb((10, 9, 9)), grain=500, rough=(0.35, 0.6), wear=srgb((70, 62, 56))),
                    paper=lambda m: mat_paper('paper' + m, srgb((222, 212, 190)), aged=0.5, foxing=0.3, edge=0.6, mirror=m == 'L'),
                    edge=mat_page_edge('edge', srgb((150, 138, 118)), dirt=0.8))
    if theme == 'shuryo':
        return dict(cover=mat_leather('dark', srgb((40, 30, 24)), srgb((14, 10, 8)), grain=420, crease=1.3, wear=srgb((80, 62, 48))),
                    paper=lambda m: mat_paper('paper' + m, srgb((200, 184, 150)), aged=0.9, mirror=m == 'L'),
                    edge=mat_page_edge('edge', srgb((120, 106, 84)), dirt=0.9))
    if theme == 'maou':
        return dict(cover=mat_skin('skin'),
                    paper=lambda m: mat_paper('paper' + m, srgb((190, 170, 150)), aged=1.0, mirror=m == 'L'),
                    edge=mat_page_edge('edge', srgb((110, 60, 50)), dirt=1.0))
    if theme == 'shokei':
        return dict(cover=mat_leather('grime', srgb((44, 36, 30)), srgb((18, 14, 12)), grain=380, crease=1.4),
                    paper=lambda m: mat_paper('paper' + m, srgb((214, 204, 184)), aged=0.6, foxing=0.2, edge=0.5, mirror=m == 'L'),
                    edge=mat_page_edge('edge', srgb((150, 120, 100)), dirt=0.9))
    raise KeyError(theme)

# 共通の小物の質感（場面ごとに作る）
def common_mats():
    return dict(
        brass=mat_metal('brass', srgb((200, 154, 76)), rough=0.26, scratches=0.35, tarnish=0.4),
        iron=mat_metal('iron', srgb((58, 56, 54)), rough=0.48, rust=0.25, tarnish=0.6),
        rusty=mat_metal('rusty', srgb((64, 58, 54)), rough=0.55, rust=0.7, tarnish=0.5),
        steel=mat_metal('steel', srgb((150, 150, 152)), rough=0.28, scratches=0.8, tarnish=0.5),
        bone=mat_bone('bone'),
        thong=mat_leather('thong', srgb((110, 76, 44)), srgb((60, 40, 22)), grain=900, rough=(0.5, 0.75)),
        thread=mat_cloth('thread', srgb((228, 222, 208)), srgb((180, 172, 150)), scale=3000, fuzz=0.5),
        elastic=mat_cloth('elastic', srgb((22, 22, 24)), srgb((8, 8, 9)), scale=1800, fuzz=0.2),
        ribbon=mat_cloth('ribbon', srgb((140, 18, 24)), srgb((70, 8, 12)), scale=2600, fuzz=0.6),
        eye=mat_eye('eye'), skin=mat_skin('lid'),
    )

BLOOD = {'Base Color': srgb((70, 4, 6)), 'Roughness': 0.28, 'Coat Weight': 0.6, 'Coat Roughness': 0.12}
DRIED = {'Base Color': srgb((48, 10, 8)), 'Roughness': 0.6}
INK = {'Base Color': srgb((24, 18, 14)), 'Roughness': 0.55}

def cover_dress(theme, C, W, H, ztop, x0=0.0, flip=1):
    """表紙の上の飾り（題・金物・鎖・血）。表紙の板の上の面は x0〜x0+flip*W、y −H/2〜H/2、高さ ztop。
       flip = 1：背が左（x0）・前小口が右。閉じた本の表紙に使う"""
    xs = lambda a, b: (x0 + flip * a, x0 + flip * b) if flip > 0 else (x0 + flip * b, x0 + flip * a)
    z = ztop + 0.0002
    X0, X1 = xs(0, W)
    full = lambda nm, mask, sh, **kw: decal(nm, X0, X1, -H / 2, H / 2, z, mask, sh, **kw)
    if theme == 'chusei':
        full('title', D('title_chusei'), foil(), bump=0.5)
        for sx in (0, 1):
            for sy in (-1, 1):   # 真鍮の角金具（三角の板と鋲）
                cx = X1 if sx else X0; s = 0.034
                if flip > 0 and not sx: continue   # 背の側には付けない
                ax = -1 if sx else 1
                v = [(cx, sy * H / 2, ztop), (cx + ax * s, sy * H / 2, ztop), (cx, sy * (H / 2 - s), ztop)]
                ob = mesh_obj('corner', [(p[0], p[1], p[2] + 0.0012) for p in v] + [(p[0], p[1], p[2] - 0.0001) for p in v],
                              [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], C['brass'])
                bv = ob.modifiers.new('b', 'BEVEL'); bv.width = 0.0006; bv.segments = 2
                rivet('rv', (cx + ax * s * 0.28, sy * (H / 2 - s * 0.28), ztop + 0.0014), 0.0022, C['brass'])
        for yy in (-0.06, 0.06):   # 留め金（前小口の側）
            bx0, bx1 = xs(W - 0.028, W + 0.002)
            box('clasp', bx0, bx1, yy - 0.011, yy + 0.011, ztop, ztop + 0.0022, C['brass'], 0.0007)
            rivet('cr', (xs(W - 0.02, W - 0.02)[0], yy, ztop + 0.0025), 0.0024, C['brass'])
    elif theme == 'genshi':
        full('title', D('title_genshi'), {'Base Color': srgb((28, 16, 8)), 'Roughness': 0.9}, bump=-0.6)
        # 背の側の革紐のかがり（5 か所）と、骨の留め具
        for i in range(7):
            y = -H / 2 + H * (i + 0.5) / 7
            a, b = xs(-0.004, 0.012)
            cylinder('lace', (a, y - 0.004, ztop + 0.0012), (b, y + 0.004, ztop + 0.0012), 0.0018, C['thong'])
        bx, _ = xs(W - 0.012, W - 0.012)
        cylinder('toggle', (bx, -0.03, ztop + 0.005), (bx, 0.03, ztop + 0.005), 0.0045, C['bone'])
        bx0, bx1 = xs(W - 0.012, W + 0.03)
        cylinder('strap', (bx0, 0, ztop + 0.002), (bx1, 0, ztop + 0.001), 0.003, C['thong'])
    elif theme == 'kinsei':
        decal('label', X0, X1, -H / 2, H / 2, z, D('label_kinsei'), {'Base Color': srgb((236, 228, 206)), 'Roughness': 0.85})
        decal('title', X0, X1, -H / 2, H / 2, z + 0.0001, D('title_kinsei'), INK)
        # 四つ目綴じ：右の縁（背）の近くの 4 つの穴と白い糸
        for i in range(4):
            y = -H / 2 + H * (0.12 + 0.76 * i / 3)
            a, b = xs(W - 0.012, W + 0.001)
            cylinder('thr', (a, y, ztop + 0.0006), (b, y, ztop + 0.0006), 0.0008, C['thread'])
        for i in range(3):
            y0 = -H / 2 + H * (0.12 + 0.76 * i / 3); y1 = -H / 2 + H * (0.12 + 0.76 * (i + 1) / 3)
            a, _ = xs(W - 0.012, W)
            cylinder('thr2', (a, y0, ztop + 0.0006), (a, y1, ztop + 0.0006), 0.0008, C['thread'])
    elif theme == 'gendai':
        # 銀の箔は、ざらつきの揺れを小さく（揺れが大きいと、字が石のまだら模様に見えた。2026-12-12）
        full('title', D('title_gendai'), foil((0.80, 0.82, 0.84), 0.3, (0.85, 1.15)), bump=0.15)
    elif theme == 'mirai':
        a, b = xs(0.008, W - 0.008)
        plane('glass', a, b, -H / 2 + 0.008, H / 2 - 0.008, ztop + 0.0003, mat_screen('front', D('title_mirai')))
        e0, e1 = xs(W - 0.003, W - 0.001)
        box('strip', e0, e1, -H / 2 + 0.02, H / 2 - 0.02, ztop - 0.002, ztop + 0.0005,
            mat_simple('glow', (0.1, 0.5, 0.7), 0.3, **{'Emission Color': srgb((90, 220, 255)), 'Emission Strength': 4.0}), 0.0003)
    elif theme == 'zohyo':
        full('dirt', D('dirt0'), {'Base Color': srgb((40, 30, 18)), 'Roughness': 0.95}, threshold=(0.25, 1.2))
        decal('tape', X0, X1, -H / 2, H / 2, z + 0.0001, D('tape_zohyo'), {'Base Color': srgb((206, 196, 170)), 'Roughness': 0.7})
        decal('hand', X0, X1, -H / 2, H / 2, z + 0.0002, D('title_zohyo'), INK)
        bx0, bx1 = xs(W * 0.42, W * 0.62)
        plane('blood', bx0 - 0.04, bx1 + 0.04, -H * 0.42, -H * 0.06, z + 0.0003, mat_blood('blood', D('blood2')))
        ex, _ = xs(W - 0.016, W - 0.016)
        box('band', ex - 0.003, ex + 0.003, -H / 2 - 0.001, H / 2 + 0.001, ztop, ztop + 0.0014, C['elastic'], 0.0005)
    elif theme == 'kyoteki':
        full('title', D('title_kyoteki'), {'Base Color': srgb((150, 146, 140)), 'Metallic': 0.55, 'Roughness': 0.45}, bump=-0.4)
        full('claw', D('claw'), {'Base Color': srgb((70, 54, 40)), 'Roughness': 0.95}, bump=-1.2)
        for yy in (-H * 0.36, H * 0.36):   # 鉄の帯と鋲
            a, b = xs(-0.002, W + 0.002)
            box('band', a, b, yy - 0.011, yy + 0.011, ztop, ztop + 0.0018, C['iron'], 0.0006)
            for k in range(6):
                rx, _ = xs(0.016 + (W - 0.03) * k / 5, 0)
                rivet('r', (rx, yy, ztop + 0.0019), 0.0022, C['iron'])
    elif theme == 'shuryo':
        full('title', D('title_shuryo'), {'Base Color': srgb((30, 26, 22)), 'Roughness': 0.6}, bump=-0.5)
        a, b = xs(-0.01, W + 0.01)
        chain('ch1', [(a, -H / 2 - 0.01, ztop + 0.006), (b, H / 2 + 0.01, ztop + 0.006)], 0.007, C['iron'])
        chain('ch2', [(a, H / 2 + 0.01, ztop + 0.009), (b, -H / 2 - 0.01, ztop + 0.009)], 0.007, C['iron'])
        cx, _ = xs(W / 2, 0)
        box('lock', cx - 0.022, cx + 0.022, -0.03, 0.018, ztop + 0.008, ztop + 0.022, C['iron'], 0.003)
        decal('key', cx - 0.006, cx + 0.006, -0.014, 0.002, ztop + 0.0222, D('blood0'), {'Base Color': (0.0, 0.0, 0.0), 'Roughness': 1.0})
        cylinder('shk1', (cx - 0.014, 0.018, ztop + 0.015), (cx - 0.014, 0.042, ztop + 0.015), 0.0035, C['iron'])
        cylinder('shk2', (cx + 0.014, 0.018, ztop + 0.015), (cx + 0.014, 0.042, ztop + 0.015), 0.0035, C['iron'])
        cylinder('shk3', (cx - 0.016, 0.042, ztop + 0.015), (cx + 0.016, 0.042, ztop + 0.015), 0.0035, C['iron'])
    elif theme == 'maou':
        full('runes', D('runes_maou'), {'Base Color': srgb((90, 10, 12)), 'Roughness': 0.4,
                                         'Emission Color': srgb((255, 40, 20)), 'Emission Strength': 0.6}, bump=-0.8)
        cx, _ = xs(W / 2, 0)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.03, location=(cx, 0, ztop - 0.012), segments=48, ring_count=24)
        eye = bpy.context.active_object; eye.name = 'eye'; eye.data.materials.append(C['eye'])
        for p in eye.data.polygons: p.use_smooth = True
        eye.rotation_euler = (math.radians(-90), 0, 0)   # 目の前（−Y）を上（+Z）へ
        for s in (-1, 1):   # まぶた（上下の厚い皮のひだ）
            bpy.ops.mesh.primitive_torus_add(major_radius=0.031, minor_radius=0.008, location=(cx, s * 0.016, ztop + 0.002))
            lid = bpy.context.active_object; lid.scale = (1.15, 0.55, 0.7); lid.data.materials.append(C['skin'])
            for p in lid.data.polygons: p.use_smooth = True
        a, b = xs(-0.012, W + 0.012)
        chain('ch1', [(a, H * 0.38, ztop + 0.006), (b, H * 0.30, ztop + 0.006)], 0.0075, C['rusty'], sag=0.002)
        chain('ch2', [(a, -H * 0.34, ztop + 0.006), (b, -H * 0.40, ztop + 0.006)], 0.0075, C['rusty'], sag=0.002)
        plane('blood', X0, X1, -H / 2, H / 2, z + 0.0003, mat_blood('blood', D('blood1'), gain=0.9))
    elif theme == 'shokei':
        a, b = xs(0.01, W - 0.006)
        box('plate', a, b, -H / 2 + 0.012, H / 2 - 0.012, ztop, ztop + 0.0025, C['rusty'], 0.0012)
        for i in range(5):
            for xx in (0.02, W - 0.02):
                rx, _ = xs(xx, 0)
                rivet('r', (rx, -H / 2 + 0.03 + (H - 0.06) * i / 4, ztop + 0.0026), 0.0026, C['iron'])
        decal('title', X0, X1, -H / 2, H / 2, ztop + 0.0028, D('title_shokei'), {'Base Color': srgb((200, 190, 170)), 'Roughness': 0.75})
        plane('blood', X0, X1, -H / 2, H / 2, ztop + 0.0029, mat_blood('blood', D('blood0'), fresh=True))
        # チェーンソーの鎖（横に巻いた刃）
        a, b = xs(-0.012, W + 0.012)
        saw_chain('saw', a, b, -H * 0.18, ztop + 0.0045, C['steel'])

def saw_chain(name, xa, xb, y, z, mat):
    n = int(abs(xb - xa) / 0.0095)
    for i in range(n):
        x = xa + (xb - xa) * (i + 0.5) / n
        box(f'{name}l{i}', x - 0.0042, x + 0.0042, y - 0.0035, y + 0.0035, z - 0.0012, z + 0.0012, mat, 0.0006)
        if i % 2 == 0:   # 刃（上へ立った鉤）
            box(f'{name}t{i}', x - 0.003, x + 0.0035, y + 0.0028, y + 0.0062, z - 0.001, z + 0.0016, mat, 0.0005)
        cylinder(f'{name}p{i}', (x - 0.0047, y, z - 0.0016), (x - 0.0047, y, z + 0.0016), 0.0012, mat)

# ---------------------------------------------------------------- 閉じた本（背が x=0・前小口が x=W、表紙が上 z=T）
def closed_book(theme, C=None, at=Matrix(), dress=True):
    P = THEMES[theme]; W, H, T, tb = P['W'], P['H'], P['T'], P['board']
    M = materials(theme)
    C = C or common_mats()
    obs0 = set(bpy.data.objects)
    if theme == 'mirai':
        box('slab', 0, W, -H / 2, H / 2, 0, T, M['cover'], 0.004, 5)
    else:
        box('back', 0.002, W, -H / 2, H / 2, 0, tb, M['cover'], 0.0012 if tb > 0.002 else 0.0003)
        box('front', 0.002, W, -H / 2, H / 2, T - tb, T, M['cover'], 0.0012 if tb > 0.002 else 0.0003)
        o = P['over']
        box('pages', 0.004, W - o, -H / 2 + o, H / 2 - o, tb, T - tb, M['edge'], 0.0006)
        # 丸い背（半円の筒）
        r = T / 2; n = 20
        verts, faces = [], []
        for k in range(2):
            for i in range(n + 1):
                a = math.pi / 2 + math.pi * i / n
                verts.append((0.004 + math.cos(a) * r * (0.35 if theme != 'kinsei' else 0.05), (-H / 2 if k == 0 else H / 2), T / 2 + math.sin(a) * r))
        for i in range(n): faces.append((i, i + 1, n + 1 + i + 1, n + 1 + i))
        sp = mesh_obj('spine', verts, faces, M['cover'], smooth=True)
        sol = sp.modifiers.new('s', 'SOLIDIFY'); sol.thickness = tb
    if dress:
        cover_dress(theme, C, W, H, T)
    for ob in set(bpy.data.objects) - obs0:
        if ob.parent is None: ob.matrix_world = at @ ob.matrix_world
    return M

# ---------------------------------------------------------------- 机・光・カメラ
def mat_desk(name, light, dark):
    """机の板：幅 14 cm ほどの板を並べ、板ごとに色と木目をずらす。継ぎ目は暗い溝"""
    M = Mat(name)
    co = M.coord('Object')
    sep = M.n('ShaderNodeSeparateXYZ'); M.l(co, sep.inputs[0])
    plank = M.math('FLOOR', M.math('DIVIDE', sep.outputs[1], 0.14))
    frac = M.math('FRACT', M.math('DIVIDE', sep.outputs[1], 0.14))
    seam = M.math('LESS_THAN', frac, 0.012)
    comb = M.n('ShaderNodeCombineXYZ')
    M.l(M.math('ADD', sep.outputs[0], M.math('MULTIPLY', plank, 3.7)), comb.inputs[0])
    M.l(M.math('MULTIPLY', sep.outputs[1], 1.6), comb.inputs[1]); M.l(M.math('MULTIPLY', plank, 1.3), comb.inputs[2])
    mp = M.n('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.08, 1, 1); M.l(comb.outputs[0], mp.inputs['Vector'])
    rings = M.wave(mp.outputs[0], 9, 'BANDS', 'Y', 14.0, 5.0)
    fine = M.noise(mp.outputs[0], 90, 8, 0.65, 1.2)
    tint = M.noise(comb.outputs[0], 0.6, 2)
    base = M.mix(M.maprange(tint.outputs['Fac'], 0.35, 0.65, 0, 1), light, tuple(v * 0.75 for v in light))
    col = M.mix(M.math('MULTIPLY', rings.outputs['Fac'], 0.55), base, dark)
    col = M.mix(M.math('MULTIPLY', fine.outputs['Fac'], 0.22), col, tuple(v * 0.5 for v in dark))
    col = M.mix(seam, col, (0.004, 0.003, 0.002))
    wear = M.noise(co, 2.5, 6)
    rough = M.maprange(wear.outputs['Fac'], 0.3, 0.7, 0.32, 0.62)
    h = M.math('ADD', M.math('MULTIPLY', fine.outputs['Fac'], 0.4), M.math('MULTIPLY', seam, -1.5))
    M.set(**{'Base Color': col, 'Roughness': rough, 'Coat Weight': 0.35, 'Coat Roughness': 0.25, 'Normal': M.bump(h, 0.25, 0.0006)})
    return M.m

def desk(theme):
    if theme == 'mirai':
        m = mat_metal('deskm', srgb((30, 32, 36)), rough=0.45, scratches=0.4, tarnish=0.1)
    else:
        m = mat_desk('desk', srgb((70, 42, 24)), srgb((22, 12, 6)))
    plane('desk', -1.4, 1.4, -1.0, 1.0, 0.0, m)

def lights(kind='desk', theme=''):
    def area(name, loc, target, size, power, color):
        L = bpy.data.lights.new(name, 'AREA'); L.size = size; L.energy = power; L.color = color
        ob = bpy.data.objects.new(name, L); bpy.context.collection.objects.link(ob); ob.location = loc
        d = Vector(target) - Vector(loc); ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        return ob
    if kind == 'desk':
        warm = (1.0, 0.80, 0.58) if theme not in ('mirai',) else (0.85, 0.92, 1.0)
        # 鍵の光：左上の低めの所からの灯り（スポットで本のまわりを明るく、机の端は暗く）。頁の反りとのどの影が出る
        S_ = bpy.data.lights.new('key', 'SPOT'); S_.energy = 170; S_.color = warm; S_.shadow_soft_size = 0.22
        S_.spot_size = math.radians(44); S_.spot_blend = 1.0
        ob = bpy.data.objects.new('key', S_); bpy.context.collection.objects.link(ob); ob.location = (-0.62, 0.42, 0.62)
        ob.rotation_euler = (Vector((0.03, -0.02, 0)) - ob.location).to_track_quat('-Z', 'Y').to_euler()
        if theme == 'mirai': area('fill', (1.1, -0.2, 0.25), (0, 0, 0), 0.6, 12, (0.72, 0.82, 1.0))
        else: area('fill', (0.7, -0.5, 0.8), (0, 0, 0), 1.2, 7, (0.72, 0.82, 1.0))
        if theme == 'maou':
            area('red', (0.3, -0.5, 0.25), (0, 0, 0.02), 0.4, 12, (1.0, 0.12, 0.05))
    else:   # 書架
        area('key', (-1.0, -1.5, 1.7), (0.1, 0, 0.42), 0.8, 230, (1.0, 0.78, 0.52))
        area('fill', (1.4, -1.6, 0.6), (0, 0, 0.4), 1.6, 30, (0.65, 0.78, 1.0))
        area('top', (0, -0.45, 1.2), (0, 0, 0.5), 1.0, 22, (1.0, 0.86, 0.66))

def top_camera(width_m, aspect):
    cam = bpy.data.cameras.new('cam'); cam.lens = 50; cam.sensor_width = 36; cam.sensor_fit = 'HORIZONTAL'
    ob = bpy.data.objects.new('cam', cam); bpy.context.collection.objects.link(ob)
    d = 0.050 * width_m / 0.036
    ob.location = (0, 0, d); ob.rotation_euler = (0, 0, 0)
    bpy.context.scene.camera = ob
    return ob

def project(cam, co):
    v = world_to_camera_view(bpy.context.scene, cam, Vector(co))
    return [round(v.x, 5), round(1 - v.y, 5)]

def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('rendered', path, flush=True)

# ---------------------------------------------------------------- 開いた本
def open_book(theme, layout):
    sc = reset()
    P = THEMES[theme]; W, H, T, tb, o = P['W'], P['H'], P['T'], P['board'], P['over']
    M = materials(theme); C = common_mats()
    desk(theme); lights('desk', theme)
    spine = 0.006 if theme != 'mirai' else 0.004
    # 表紙の板（開いて机に置いた）と背
    if theme == 'mirai':
        for s in (-1, 1):
            box('half', min(s * spine, s * (spine + W)), max(s * spine, s * (spine + W)), -H / 2, H / 2, 0, T * 0.5, M['cover'], 0.003, 4)
        cylinder('hinge', (0, -H / 2 + 0.01, T * 0.3), (0, H / 2 - 0.01, T * 0.3), 0.004, C['steel'])
        z0 = T * 0.5
        S = 0.0
    else:
        for s in (-1, 1):
            box('board', min(s * spine, s * (spine + W)), max(s * spine, s * (spine + W)), -H / 2, H / 2, 0, tb, M['cover'], 0.0012 if tb > 0.002 else 0.0003)
        box('spineb', -spine, spine, -H / 2, H / 2, -0.001, tb * 0.6, M['cover'], 0.0005)
        z0 = tb
        S = (T - 2 * tb) / 2
    rects = {}; surfs = {}
    Wp, Hp = W - o - 0.002, H - 2 * o
    for side, tag in ((-1, 'L'), (1, 'R')):
        if theme == 'mirai':
            x0, x1 = sorted((side * (spine + 0.008), side * (spine + W - 0.008)))
            plane('screen' + tag, x0, x1, -H / 2 + 0.008, H / 2 - 0.008, z0 + 0.0003, M['paper'](tag))
            ztop = lambda u: z0 + 0.0003
            uW, gx = W - 0.016, spine + 0.008
            corners = [(side * gx, H / 2 - 0.008), (side * (gx + uW), H / 2 - 0.008), (side * (gx + uW), -H / 2 + 0.008), (side * gx, -H / 2 + 0.008)]
            zc = [ztop(0)] * 4
        else:
            pb, ztop, sf = page_block('pages' + tag, side, Wp, Hp, S, z0, [M['paper'](tag), M['edge']],
                                      deckle=0.0025 if theme == 'genshi' else 0.0, seed=7 if side > 0 else 8)
            surfs[tag] = (lambda sf_: (lambda x, y: sf_(abs(x) - 0.0015, y)))(sf)
            pb.location.x = side * 0.0015
            gx = 0.0015; uW = Wp
            corners = [(side * gx, Hp / 2), (side * (gx + uW), Hp / 2), (side * (gx + uW), -Hp / 2), (side * gx, -Hp / 2)]
            zc = [ztop(0), ztop(uW), ztop(uW), ztop(0)]
        rects[tag] = (corners, zc, ztop, gx, uW)
    # 卷ごとの小物
    if theme == 'gendai':   # しおりの紐（右頁の下へ垂れる）
        zz = rects['R'][2](0.08) + 0.0004
        box('ribbon', 0.06, 0.066, -Hp / 2 - 0.05, -Hp / 2 + 0.02, zz - 0.0003, zz, C['ribbon'], 0.0002)
    if theme == 'chusei':   # 開いた留め金の帯（前小口の外）
        for yy in (-0.06, 0.06):
            for s in (-1, 1):
                x0 = s * (spine + W - 0.002)
                box('strap', min(x0, x0 + s * 0.03), max(x0, x0 + s * 0.03), yy - 0.008, yy + 0.008, 0, 0.0025, M['cover'], 0.0008)
                bx = x0 + s * 0.03
                box('catch', min(bx, bx + s * 0.014), max(bx, bx + s * 0.014), yy - 0.01, yy + 0.01, 0, 0.003, C['brass'], 0.0008)
        for s in (-1, 1):
            for sy in (-1, 1):
                cx = s * (spine + W); sz = 0.03
                v = [(cx, sy * H / 2, tb), (cx - s * sz, sy * H / 2, tb), (cx, sy * (H / 2 - sz), tb)]
                ob = mesh_obj('corner', [(p[0], p[1], p[2] + 0.0012) for p in v] + [(p[0], p[1], p[2] - 0.0001) for p in v],
                              [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], C['brass'])
                for p in ob.data.polygons: p.flip() if s * sy < 0 else None
    if theme == 'zohyo':
        surf_decal('ring', 0.06, 0.13, -0.10, -0.03, surfs['R'], mat_decal('ring', D('ring1'), {'Base Color': srgb((128, 88, 50)), 'Roughness': 0.85}))
        # 血の跡は字に重ならないよう、頁の外の上の角へ（2026-12-12：頁の真ん中だと見出しが読めなかった）
        surf_decal('bl', -0.146, -0.094, 0.050, 0.102, surfs['L'], mat_blood('bl', D('blood3'), gain=0.85))
        box('band', -spine - W - 0.02, -spine - W - 0.014, -H / 2, H / 2, 0, 0.0014, C['elastic'], 0.0005)
    if theme == 'shokei':
        # 血の跡は左右の頁の外の上の角へ（真ん中だと字が読めなかった）。画面の側（css の .cx-theme-shokei）は、そこを避けて字を流す
        surf_decal('b1', 0.128, 0.180, 0.073, 0.125, surfs['R'], mat_blood('b1', D('blood4'), gain=0.8))
        surf_decal('b2', -0.180, -0.128, 0.073, 0.125, surfs['L'], mat_blood('b2', D('blood5'), gain=0.7))
        saw_chain('saw', -spine - W - 0.03, spine + W + 0.03, -H / 2 - 0.03, 0.003, C['steel'])
    if theme == 'kyoteki':
        for s in (-1, 1):
            for yy in (-H * 0.36, H * 0.36):
                x0 = s * (spine + W - 0.012)
                box('bandE', min(x0, x0 + s * 0.014), max(x0, x0 + s * 0.014), yy - 0.011, yy + 0.011, 0, tb + 0.0018, C['iron'], 0.0006)
    if theme == 'genshi':
        for s in (-1, 1):
            cylinder('thong', (s * (spine + W + 0.002), 0, 0.002), (s * (spine + W + 0.06), 0.02, 0.002), 0.003, C['thong'])
    # カメラ：本の幅が、撮る幅の 0.80 に
    bookW = 2 * (spine + W) + 0.02
    aspect = RES[0] / RES[1]
    cam = top_camera(bookW / 0.80, aspect)
    bpy.context.view_layer.update()
    L = {'res': RES, 'pages': {}}
    for tag, (corners, zc, ztop, gx, uW) in rects.items():
        L['pages'][tag] = {'quad': [project(cam, (c[0], c[1], z)) for c, z in zip(corners, zc)]}
    L['spine'] = project(cam, (0, 0, z0))[0]
    L['board'] = [project(cam, (-(spine + W), H / 2, 0)), project(cam, (spine + W, -H / 2, 0))]
    layout.setdefault(theme, {})['open'] = L
    render(os.path.join(OUT, f'{theme}_open.png'))
    return cam

# ---------------------------------------------------------------- 閉じた表紙（開いた本と同じカメラ。本は右半分＝背が真ん中）
def cover_shot(theme, layout):
    reset()
    P = THEMES[theme]; W, H = P['W'], P['H']
    desk(theme); lights('desk', theme)
    spine = 0.006 if theme != 'mirai' else 0.004
    closed_book(theme, at=Matrix.Translation((spine, 0, 0)))
    bookW = 2 * (spine + W) + 0.02
    cam = top_camera(bookW / 0.80, RES[0] / RES[1])
    bpy.context.view_layer.update()
    T = P['T']
    layout.setdefault(theme, {})['cover'] = {'res': RES, 'quad': [project(cam, c) for c in
        [(spine, H / 2, T), (spine + W, H / 2, T), (spine + W, -H / 2, T), (spine, -H / 2, T)]]}
    render(os.path.join(OUT, f'{theme}_cover.png'))

# ---------------------------------------------------------------- 書架
def shelf_shot(layout):
    reset()
    C = common_mats()
    lights('shelf')
    wood = mat_wood('shelfwood', srgb((78, 46, 26)), srgb((30, 16, 8)), 3.0, 0.45, 'X')
    back = mat_wood('backwood', srgb((54, 32, 18)), srgb((22, 12, 6)), 2.0, 0.2, 'Y')
    Wc, D_, levels = 1.32, 0.26, [0.0, 0.46]
    box('backp', -Wc / 2, Wc / 2, 0.0, 0.02, -0.06, 0.95, back, 0.002)
    for z in levels:
        box('shelfb', -Wc / 2, Wc / 2, -D_, 0.0, z - 0.028, z, wood, 0.003)
        box('lip', -Wc / 2, Wc / 2, -D_ - 0.004, -D_ + 0.016, z, z + 0.026, wood, 0.003)
    box('top', -Wc / 2 - 0.03, Wc / 2 + 0.03, -D_ - 0.02, 0.02, 0.92, 0.96, wood, 0.004)
    for s in (-1, 1):
        box('side', s * Wc / 2 - (0.03 if s > 0 else 0), s * Wc / 2 + (0.03 if s < 0 else 0), -D_ - 0.02, 0.02, -0.06, 0.96, wood, 0.004)
    box('floor', -2, 2, -2, 0.5, -0.07, -0.06, mat_wood('floor', srgb((60, 40, 26)), srgb((20, 12, 8)), 3, 0.3, 'X'), 0.0)
    plane('wall', -2.5, 2.5, 0.021, 0.022, 0, mat_simple('wall', srgb((30, 24, 20)), 0.9))
    # 真鍮の札（棚の前の縁）
    PM = Mat('plaque'); bn = PM.noise(PM.coord('Object', (1, 60, 1)), 40, 3)   # 横に擦った細い筋（ヘアライン）
    PM.set(**{'Base Color': srgb((214, 168, 92)), 'Metallic': 1.0, 'Roughness': PM.maprange(bn.outputs['Fac'], 0.3, 0.7, 0.28, 0.4)})
    plaque_m = PM.m
    for z, nm in ((0.46, 'plaque_hero'), (0.0, 'plaque_beast')):
        # 札は棚板の前の縁に打ちつける（本の前をふさがない）。磨いた真鍮
        pw, ph, zb = 0.30, 0.05, z - 0.026
        pl = box('plaque', -pw / 2, pw / 2, -D_ - 0.007, -D_ - 0.004, zb, zb + ph, plaque_m, 0.0012)
        for sx in (-1, 1): rivet('pr', (sx * (pw / 2 - 0.008), -D_ - 0.0072, zb + ph / 2), 0.0028, plaque_m)
        dm = mat_decal('engr', D(nm), {'Base Color': srgb((14, 10, 5)), 'Roughness': 0.75}, bump=-0.8)
        verts = [(-pw / 2 + 0.004, -D_ - 0.0072, zb + 0.003), (pw / 2 - 0.004, -D_ - 0.0072, zb + 0.003),
                 (pw / 2 - 0.004, -D_ - 0.0072, zb + ph - 0.003), (-pw / 2 + 0.004, -D_ - 0.0072, zb + ph - 0.003)]
        mesh_obj('engr', verts, [(0, 1, 2, 3)], dm, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    # 本を立てて並べる（表紙を前へ。少し後ろへもたれる）
    hot = {}
    for row, (z, order) in enumerate(((0.46, HERO_ORDER), (0.0, BEAST_ORDER))):
        widths = [THEMES[t]['W'] for t in order]
        gap = (Wc - 0.08 - sum(widths)) / (len(order) - 1)
        x = -Wc / 2 + 0.04
        rnd = random.Random(row)
        for t in order:
            P = THEMES[t]; W, H, T = P['W'], P['H'], P['T']
            lean = math.radians(rnd.uniform(7, 11))
            # 本の局所（背 x=0・前小口 x=W・高さ y・表紙 z=T）→ 立てる：y→z、z→−y。下の縁を棚に
            base = Matrix.Translation((x, -D_ + 0.05 + T, z + 0.001)) @ Matrix.Rotation(-lean, 4, 'X') \
                @ Matrix.Translation((0, 0, H / 2)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
            closed_book(t, C, at=base)
            corners = [base @ Vector(c) for c in [(0, H / 2, T), (W, H / 2, T), (W, -H / 2, T), (0, -H / 2, T)]]
            hot[t] = corners
            x += W + gap
    cam = bpy.data.cameras.new('cam'); cam.lens = 42; cam.sensor_width = 36
    co = bpy.data.objects.new('cam', cam); bpy.context.collection.objects.link(co)
    co.location = (0, -D_ - 1.95, 0.45); co.rotation_euler = (math.radians(90), 0, 0)
    bpy.context.scene.camera = co
    bpy.context.view_layer.update()
    layout['shelf'] = {'res': RES, 'books': {t: [project(co, c) for c in cs] for t, cs in hot.items()},
                       'plaques': {'hero': project(co, (0, -D_ - 0.007, 0.46 - 0.001)), 'beast': project(co, (0, -D_ - 0.007, -0.001))}}
    render(os.path.join(OUT, 'shelf.png'))

# ----------------------------------------------------------------
layout_path = os.path.join(OUT, 'layout.json')
layout = json.load(open(layout_path)) if os.path.exists(layout_path) else {}
themes = [t for t in THEMES if not ONLY or t in ONLY]
if 'shelf' in WHAT and (not ONLY or 'shelf' in ONLY):
    shelf_shot(layout); json.dump(layout, open(layout_path, 'w'), ensure_ascii=False, indent=1)
for t in themes:
    if 'open' in WHAT and not THEMES[t].get('sealed'):
        open_book(t, layout); json.dump(layout, open(layout_path, 'w'), ensure_ascii=False, indent=1)
    if 'cover' in WHAT:
        cover_shot(t, layout); json.dump(layout, open(layout_path, 'w'), ensure_ascii=False, indent=1)
print('done', flush=True)
