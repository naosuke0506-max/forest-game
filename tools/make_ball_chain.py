# 鎖童の「鎖と鉄球」をゲーム用に作る（Blender 4.2 で実行する開発用の道具。2026-12-04）
#
#   blender -b --python tools/make_ball_chain.py -- <元の GLB> <出力先フォルダ>
#
# 元は利用者が Tripo で作った模型（source_models/weapons/ball_chain.glb。decimate_weapon.py で 4 万三角形にした物）。
# 1. 足首の輪（シャックル）の所を外す（輪は鎖童の体の模型の左の足首に付いている）
# 2. 足首の側を原点にして、鎖を下（-Z）へ垂らした向きにし、大きさを SCALE 倍にする
# 3. 鎖を SEGS 本の骨（seg0〜）に分け、鉄球を 1 本の骨（ball）にして、頂点をどれか 1 本の骨に付ける（曲がるのは骨と骨の間だけ）
# 4. 質感の画像を小さくして GLB に書き出す。骨の休みの点などは ball_chain.json（render/ball-chain.js が読む）
#    三角形は、この後 tools/process_weapons.mjs で減らす（node process_weapons.mjs <ここの出力先> ../assets/creatures ball_chain）
import bpy, bmesh, sys, os, json, math
from mathutils import Vector

src, out_dir = sys.argv[sys.argv.index('--') + 1:]
SCALE = 1.4        # 元の模型の大きさ 1 ＝ 1 m として、何倍にするか（鉄球の直径 約 0.28 m・鎖 約 0.9 m）
SEGS = 7           # 鎖の骨の数
CUT = 0.385        # 元の模型で、この X より先（足首の輪）を外す
BALL_FROM = -0.268 # 元の模型で、この X より先が鉄球（鉄球の輪を含む）
TEX = 512          # 質感の画像の大きさ

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(x for x in bpy.data.objects if x.type == 'MESH')
for x in list(bpy.data.objects):
    if x is not o: bpy.data.objects.remove(x, do_unlink=True)
bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
o.parent = None

# 1. 足首の輪を外す
bm = bmesh.new(); bm.from_mesh(o.data)
# Tripo の模型は、鉄球から鎖が 2 本並んで出ている（上から見ると 2 本）。1 本（Y が正の側）だけ残す
cut = [f for f in bm.faces if f.calc_center_median().x > CUT or (f.calc_center_median().x > -0.287 and f.calc_center_median().y < -0.012)]
bmesh.ops.delete(bm, geom=cut, context='FACES')
loose = [v for v in bm.verts if not v.link_faces]
bmesh.ops.delete(bm, geom=loose, context='VERTS')
# 外した所の残りの小さなかけら（つながっていない島）を消す。頂点は画像の継ぎ目で分かれているので、同じ位置の頂点はつながっていると見る
bm.verts.ensure_lookup_table()
par = list(range(len(bm.verts)))
def find(i):
    while par[i] != i: par[i] = par[par[i]]; i = par[i]
    return i
def union(a, b):
    a, b = find(a), find(b)
    if a != b: par[a] = b
at = {}
for v in bm.verts:
    k = (round(v.co.x, 4), round(v.co.y, 4), round(v.co.z, 4))
    if k in at: union(v.index, at[k])
    else: at[k] = v.index
for e in bm.edges: union(e.verts[0].index, e.verts[1].index)
groups = {}
for v in bm.verts: groups.setdefault(find(v.index), []).append(v)
islands = sorted(groups.values(), key=len, reverse=True)
small = [v for comp in islands[1:] if len(comp) < len(islands[0]) * 0.05 for v in comp]
bmesh.ops.delete(bm, geom=small, context='VERTS')
print('島', [len(c) for c in islands[:6]], '消した頂点', len(small))
# 2. 向きと大きさ：元の X（輪の側 → 鉄球）を下（-Z）へ。断面の真ん中を軸に
zc = 0.098
yc = sum(v.co.y for v in bm.verts if v.co.x > BALL_FROM + 0.03) / max(1, sum(1 for v in bm.verts if v.co.x > BALL_FROM + 0.03))   # 残した鎖の真ん中
for v in bm.verts:
    x, y, z = v.co
    if x > BALL_FROM: y -= yc * min(1.0, (x - BALL_FROM) / 0.05)   # 鎖を鉄球の真ん中の線へ寄せる（鉄球の輪の所で、なめらかに）
    v.co = Vector((y * SCALE, (z - zc) * SCALE, (x - CUT) * SCALE))   # (x, y, z) → (y, z, x)：回す（裏返さない）
bm.to_mesh(o.data); bm.free()
o.data.update()

# 三角形は、ここでは減らさない（Blender の「減らす」では細い鎖の輪がちぎれた）。
# 書き出した後に tools/process_weapons.mjs の ball_chain（meshoptimizer。形の誤差を見ながら減らす）で減らす
tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
tris_after = tris
for img in bpy.data.images:
    if img.size[0] > TEX: img.scale(TEX, TEX)

# 3. 骨
chain_len = (CUT - BALL_FROM) * SCALE
seg = chain_len / SEGS
zs = [v.co.z for v in o.data.vertices]
ball_end = -min(zs)
ball_r = (ball_end - chain_len) * 0.5 * 0.92   # 鉄球の輪の分を少し引く
ball_at = ball_end - ball_r                     # 鉄球の真ん中（原点からの距離）
arm = bpy.data.armatures.new('chain_rig'); A = bpy.data.objects.new('chain_rig', arm)
bpy.context.scene.collection.objects.link(A)
bpy.context.view_layer.objects.active = A
bpy.ops.object.mode_set(mode='EDIT')
prev = None
names = []
for i in range(SEGS):
    b = arm.edit_bones.new(f'seg{i}')
    b.head = (0, 0, -i * seg); b.tail = (0, 0, -(i + 1) * seg)
    if prev: b.parent = prev; b.use_connect = True
    prev = b; names.append(b.name)
b = arm.edit_bones.new('ball'); b.head = (0, 0, -chain_len); b.tail = (0, 0, -ball_at); b.parent = prev; b.use_connect = True
names.append('ball')
bpy.ops.object.mode_set(mode='OBJECT')
groups = {n: o.vertex_groups.new(name=n) for n in names}
for v in o.data.vertices:
    dd = -v.co.z
    n = 'ball' if dd >= chain_len else f'seg{min(SEGS - 1, int(dd / seg))}'
    groups[n].add([v.index], 1.0, 'REPLACE')
o.parent = A
m = o.modifiers.new('arm', 'ARMATURE'); m.object = A
o.name = 'ball_chain'

os.makedirs(out_dir, exist_ok=True)
for x in bpy.data.objects: x.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(out_dir, 'ball_chain.glb'), export_format='GLB', export_animations=False,
                          export_image_format='JPEG', export_jpeg_quality=85, use_selection=True)
# 休みの点（ゲームの座標：Y が上。鎖は -Y へ垂れる）
points = [[0, -i * seg, 0] for i in range(SEGS + 1)]
meta = {'segments': SEGS, 'bones': names, 'points': [[round(c, 4) for c in p] for p in points],
        'ballAt': round(ball_at, 4), 'ballR': round(ball_r, 4), 'length': round(chain_len, 4), 'tris': tris_after}
json.dump(meta, open(os.path.join(out_dir, 'ball_chain.json'), 'w'), ensure_ascii=False, indent=1)
print('書き出し 三角形', tris, '鎖', round(chain_len, 3), 'm 鉄球の真ん中', round(ball_at, 3), '半径', round(ball_r, 3))
