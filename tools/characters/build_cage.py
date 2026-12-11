# 籠屍（籠蜘蛛）の模型を作る（2026-12-07。Blender 4.2 で動かす開発用の道具）
#
#   blender -b --python tools/characters/build_cage.py -- [出力のフォルダ（既定 assets/creatures）]
#
# 元の模型（利用者が Tripo で作った物。source_models/creatures/）：
#   cage.glb     … 中に亡者が詰まった鳥籠（高さ 1 m）
#   cage_leg.glb … 仰向けに寝た人の脚 2 本の組（長さ 1 m。尻の側が -X、つま先が +X、膝頭が +Z）
# 脚の組を右脚（+Y の側）と左脚（-Y の側）に切り分け、籠のまわりに 8 本（右に右脚 4 本・左に左脚 4 本）並べる。
# 骨は「籠（Body）」と、脚ごとに「腿（LegN_A）・脛（LegN_B）・つま先の印（LegN_T）」。骨の動き（クリップ）は作らない：
# ゲームの中で、脚を 2 本の骨の IK で地面に置き、籠の姿も計算で決める（js/render/cage-view.js）。
# 籠は 1 つ、脚 8 本は 1 つの形にまとめる（描画命令は 2 つ）。書き出す情報（cage.json）に、骨の名前と脚の並びを書く
import bpy, bmesh, sys, os, json, math
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
out_dir = args[0] if args else os.path.join(root, 'assets', 'creatures')
SRC = os.path.join(root, 'source_models', 'creatures')

CAGE_SCALE = 2.0      # 籠の高さ 1 m → 2 m（「遅いが大きく重い」）
LEG_SCALE = 1.6       # 脚の長さ 1 m → 1.6 m（籠を持ち上げて歩けるように、人より長い）
BODY_Z = 0.85         # 立っている時の籠の底の高さ（m）
HIP_R, HIP_Z = 0.60, 0.20   # 脚の付け根：籠の真ん中からの距離（籠の半径 0.78 m の内側＝格子の間から出る）・籠の底からの高さ
# 脚の向き（度。前＝-Y から右回り）。右に 4 本・左に 4 本（蜘蛛のように前と後ろへ広げる）
ANGLES = [35, 72, 110, 150, -35, -72, -110, -150]
CAGE_TRIS, LEG_TRIS, TEX = 9000, 1100, 1024
# 元の脚の形（測った値）：尻の端 x=-0.5・膝 x=0.01・つま先 x=0.5、脚の軸は y=±0.068・z=0.09
HIP_X, KNEE_X, TOE_X, AXIS_Y, AXIS_Z = -0.5, 0.01, 0.5, 0.068, 0.09
BLEND = 0.05          # 膝のまわりで腿と脛の重みを混ぜる幅（元の m。±）

bpy.ops.wm.read_factory_settings(use_empty=True)

def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    o = objs[0]
    # 入れ物（空の親）を外して、形を世界の座標に焼く
    for x in bpy.data.objects:
        if x not in before and x.type != 'MESH': pass
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o

def clean(o):
    """同じ位置の頂点をつなげ、法線を付け直す（tools/decimate_weapon.py と同じ）"""
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.0001)
    bpy.ops.object.mode_set(mode='OBJECT')
    if o.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.object.shade_smooth_by_angle(angle=0.6)

def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)

def decimate(o, target):
    n = tris(o)
    if n <= target: return
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True); bpy.context.view_layer.objects.active = o
    d = o.modifiers.new('decimate', 'DECIMATE'); d.ratio = target / n
    bpy.ops.object.modifier_apply(modifier='decimate')

# ---- 籠 ----
cage = load(os.path.join(SRC, 'cage.glb'))
cage.name = 'Cage'
clean(cage)
c_before = tris(cage)
decimate(cage, CAGE_TRIS)
for v in cage.data.vertices: v.co = v.co * CAGE_SCALE + Vector((0, 0, BODY_Z))
print('籠', c_before, '→', tris(cage))

# ---- 脚：右脚と左脚に切り分ける ----
pair = load(os.path.join(SRC, 'cage_leg.glb'))
clean(pair)
halves = {}
for side in (1, -1):   # 1：右脚（+Y）・-1：左脚（-Y）
    bpy.ops.object.select_all(action='DESELECT')
    pair.select_set(True); bpy.context.view_layer.objects.active = pair
    bpy.ops.object.duplicate()
    h = bpy.context.active_object
    h.name = 'LegR' if side > 0 else 'LegL'
    bm = bmesh.new(); bm.from_mesh(h.data)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    # 真ん中（y=0）で切り、反対側を捨てて切り口をふさぐ
    res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, 0), plane_no=(0, side, 0), clear_inner=True)
    cut = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
    if cut: bmesh.ops.holes_fill(bm, edges=cut, sides=0)
    bm.to_mesh(h.data); bm.free()
    decimate(h, LEG_TRIS)
    # 尻の端を原点に、脚の軸を +X に（膝頭は +Z のまま）
    for v in h.data.vertices:
        v.co = Vector(((v.co.x - HIP_X) * LEG_SCALE, (v.co.y - side * AXIS_Y) * LEG_SCALE, (v.co.z - AXIS_Z) * LEG_SCALE))
    halves[side] = h
    print('脚', h.name, tris(h))
bpy.data.objects.remove(pair, do_unlink=True)

THIGH = (KNEE_X - HIP_X) * LEG_SCALE
SHIN = (TOE_X - KNEE_X) * LEG_SCALE

# ---- 骨 ----
arm_data = bpy.data.armatures.new('CageRig')
rig = bpy.data.objects.new('CageRig', arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True); bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
eb = arm_data.edit_bones
body = eb.new('Body'); body.head = (0, 0, BODY_Z); body.tail = (0, 0, BODY_Z + 1.0)
legs = []
for i, a in enumerate(ANGLES):
    r = math.radians(a)
    d = Vector((math.sin(r), -math.cos(r), 0))
    hip = Vector((0, 0, BODY_Z + HIP_Z)) + d * HIP_R
    knee = hip + d * THIGH
    toe = hip + d * (THIGH + SHIN)
    A = eb.new(f'Leg{i}_A'); A.head = hip; A.tail = knee; A.parent = body
    B = eb.new(f'Leg{i}_B'); B.head = knee; B.tail = toe; B.parent = A; B.use_connect = True
    T = eb.new(f'Leg{i}_T'); T.head = toe; T.tail = toe + Vector((0, 0, 0.05)); T.parent = B; T.use_deform = False
    legs.append({'a': f'Leg{i}_A', 'b': f'Leg{i}_B', 't': f'Leg{i}_T', 'angle': a, 'side': 'R' if a > 0 else 'L',
                 'hip': [round(hip.x, 4), round(hip.z, 4), round(-hip.y, 4)]})   # 書き出す情報は glTF の座標（Y が上・前は +Z）
    for nm in (A, B, T): nm.roll = 0
bpy.ops.object.mode_set(mode='OBJECT')

# ---- 籠：籠の骨に全部 ----
vg = cage.vertex_groups.new(name='Body')
vg.add([v.index for v in cage.data.vertices], 1.0, 'REPLACE')

# ---- 脚：8 本を並べて重みを付け、1 つにまとめる ----
copies = []
for i, a in enumerate(ANGLES):
    src = halves[1 if a > 0 else -1]
    o = src.copy(); o.data = src.data.copy(); o.name = f'Leg{i}'
    bpy.context.scene.collection.objects.link(o)
    ga = o.vertex_groups.new(name=f'Leg{i}_A'); gb = o.vertex_groups.new(name=f'Leg{i}_B')
    k = THIGH; w = BLEND * LEG_SCALE
    for v in o.data.vertices:
        u = min(1, max(0, (v.co.x - (k - w)) / (2 * w)))   # 0＝腿・1＝脛
        if u < 1: ga.add([v.index], 1 - u, 'REPLACE')
        if u > 0: gb.add([v.index], u, 'REPLACE')
    r = math.radians(a)
    d = Vector((math.sin(r), -math.cos(r), 0))
    hip = Vector((0, 0, BODY_Z + HIP_Z)) + d * HIP_R
    rot = Matrix.Rotation(math.atan2(d.y, d.x), 4, 'Z')   # +X → 外へ
    for v in o.data.vertices: v.co = (rot @ v.co) + hip
    copies.append(o)
for h in halves.values(): bpy.data.objects.remove(h, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for o in copies: o.select_set(True)
bpy.context.view_layer.objects.active = copies[0]
bpy.ops.object.join()
legs_obj = bpy.context.active_object
legs_obj.name = 'Legs'

for o in (cage, legs_obj):
    o.data.validate(clean_customdata=False)   # 減らした後に残る、つぶれた面を外す（そのままだと書き出しで「形が正しくない」と出る）
    o.parent = rig
    m = o.modifiers.new('rig', 'ARMATURE'); m.object = rig

for img in bpy.data.images:
    if img.size[0] > TEX: img.scale(TEX, TEX)

os.makedirs(out_dir, exist_ok=True)
out = os.path.join(out_dir, 'cage.glb')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_skins=True,
                          export_image_format='JPEG', export_jpeg_quality=85)
t_cage, t_legs = tris(cage), tris(legs_obj)
meta = {'scale': 1, 'tris': t_cage + t_legs, 'group': 'creature', 'clips': {},
        # cage-view.js が読む：骨の名前・脚の並び（angle は前から右回りの度）・腿と脛の長さ・立った時の籠の底の高さ・籠の大きさ（m）
        'rig': {'body': 'Body', 'legs': legs, 'thigh': round(THIGH, 4), 'shin': round(SHIN, 4), 'bodyY': BODY_Z, 'hipY': HIP_Z,
                'hipR': HIP_R, 'cageR': round(0.388 * CAGE_SCALE, 3), 'cageH': CAGE_SCALE},
        'triangles': {'cage': t_cage, 'legs': t_legs}}
json.dump(meta, open(os.path.join(out_dir, 'cage.json'), 'w'), ensure_ascii=False, indent=1)
print('書き出し', out, '三角形 籠', t_cage, '脚', t_legs)
