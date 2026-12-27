# 英雄のマント（揺れもの）を作る（Blender 4.2 で実行する開発用の道具。ゲームは読み込まない）。2026-12-01
#
#   blender -b --python tools/characters/build_cape.py -- <キャラ名> [出力フォルダ（既定 assets/capes）]
#
# 1. ゲーム用に作ったキャラの模型（assets/characters/<名前>.glb）を休みの姿勢で読み、首・肩・腰の骨の位置と、体の表面を測る
# 2. 利用者が Tripo で作ったマント（source_models/capes/、骨なし）を軽くし、首の輪が首を囲むよう、肩幅に合わせて大きさと位置を決める
#    （characters.json の "cape"：bottom＝マントの下の端の高さ（体の高さを 1 として）、widen＝横だけ広げる倍率、lift＝首の輪の高さのずれ、back＝背中へのずれ）
# 3. 体にめり込んだ所は、体の表面の外へ押し出す（休みの姿勢で）
# 4. 首のまわりの向き（chains：度。0＝真後ろ、正＝体の左）ごとに、マントの表面に沿って上から下へ骨の鎖を作る（segments 本ずつ）。
#    首の輪と肩の所（鎖の始まりより上）は、首の根もとの骨 cape_anchor にくっつけ、下は鎖に付ける（向きと高さでなめらかに分ける）
# 5. 骨付きの GLB と <名前>.json（鎖の骨の名前・体に当たる筒・揺れの数）を書き出す。揺らすのは js/render/cape.js
#
# 腰に巻く布（mount: "waist"。2026-12-02：天翔弓聖の燕尾・天啓聖者の前垂れと後ろ垂れ）は、首の代わりに腰の帯で付ける：
#   帯の上の端を腰の骨（Waist）の高さ（＋lift）へ置き、丈（bottom まで）で縦の大きさを、帯が体を gap だけ空けて囲むように横と奥行きの大きさを決める
#   （Tripo の布は帯の穴に比べて丈がとても長いので、縦に縮むことになる）。
#   鎖の向きは体の真ん中から測り、帯の上の端から start 下で鎖を始める。帯は腰の骨 Hip にくっつける。
#   wrap: true は、鎖が体をぐるりと囲む（一番後ろの向きの鎖と一番前の向きの鎖の間もつなぐ。前の真ん中で布が裂けないように）
import bpy, sys, os, json, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
name = args[0]
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.normpath(os.path.join(here, '..', '..'))
out_dir = args[1] if len(args) > 1 else os.path.join(root, 'assets', 'capes')
cfg = json.load(open(os.path.join(here, 'characters.json')))
C = cfg['characters'][name]['cape']
TRIS = C.get('tris', 4000)
SEG = C.get('segments', 4)

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene


def load(p):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=p)
    return [o for o in bpy.data.objects if o not in before]


# ---- 1. 体（休みの姿勢） ----
body_objs = load(os.path.join(root, 'assets', 'characters', f'{name}.glb'))
arm = next(o for o in body_objs if o.type == 'ARMATURE')
arm.data.pose_position = 'REST'
if arm.animation_data:
    arm.animation_data.action = None
    for tr in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(tr)
body = max((o for o in body_objs if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
be = body.evaluated_get(dg)
bm = be.to_mesh()
BV = [be.matrix_world @ v.co for v in bm.vertices]
BP = [tuple(p.vertices) for p in bm.polygons]
bvh = BVHTree.FromPolygons(BV, BP)
be.to_mesh_clear()
B = {b.name: arm.matrix_world @ b.head_local for b in arm.data.bones}
neck, neck2, sp2, hip = B['NeckTwist01'], B['NeckTwist02'], B['Spine02'], B['Hip']
shL, shR = B['L_Upperarm'], B['R_Upperarm']
# 胴の幅：胸の高さ（T ポーズの腕より下）で、体の横の広がり（鎧の肩当て・胸当ての分も入る）。骨の肩の間の長さでは、鎧の分が入らず小さすぎた
slab = [q for q in BV if sp2.z - 0.06 < q.z < sp2.z - 0.01 and abs(q.x - neck.x) < 0.35]
span = max(q.x for q in slab) - min(q.x for q in slab)
depth = max(q.y for q in slab) - min(q.y for q in slab)
backY = max(q.y for q in slab)
up = Vector((0, 0, 1))
MOUNT = C.get('mount', 'neck')
WRAP = bool(C.get('wrap', False))
print('体：首', tuple(round(v, 3) for v in neck), '胴の幅', round(span, 3), '厚み', round(depth, 3), '背中', round(backY, 3),
      '高さ', round(max(v.z for v in BV) - min(v.z for v in BV), 3))

# ---- 2. マント：軽くして、首と肩に合わせる ----
cape_objs = load(os.path.join(root, 'source_models', 'capes', C['source']))
cm = [o for o in cape_objs if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in cm: o.select_set(True)
bpy.context.view_layer.objects.active = cm[0]
if len(cm) > 1: bpy.ops.object.join()
cape = bpy.context.view_layer.objects.active
cape.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.0001)
bpy.ops.object.mode_set(mode='OBJECT')
if cape.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
tris = sum(len(p.vertices) - 2 for p in cape.data.polygons)
if tris > TRIS:
    d = cape.modifiers.new('decimate', 'DECIMATE'); d.ratio = TRIS / tris
    bpy.ops.object.modifier_apply(modifier='decimate')
bpy.ops.object.shade_smooth_by_angle(angle=0.6)
V = cape.data.vertices
zt = max(v.co.z for v in V); zb = min(v.co.z for v in V); H = zt - zb
# 首の輪：上の 6% の頂点の真ん中。上の方（上から 25%）の幅を肩幅に合わせる
topv = [v.co for v in V if v.co.z > zt - 0.06 * H]
ring = Vector(((min(p.x for p in topv) + max(p.x for p in topv)) / 2, (min(p.y for p in topv) + max(p.y for p in topv)) / 2, zt))
WID = C.get('widen', 1.0)
if MOUNT == 'waist':
    # 腰の帯：帯の上の端を腰の骨（Waist）の高さへ置き、丈（bottom まで）で大きさを決める（縦横同じ倍率。柄がつぶれない）。
    # Tripo のマントは帯の穴に比べて丈がとても長い（燕尾は約 4 倍）ので、そのままでは帯が腰より細い。
    # そこで高さごとに、体を囲むのに要るだけ横と奥行きを広げる（体の半径＋gap ÷ 布の内側の半径。帯で一番広げ、下へ行くほど元の幅へ戻す）
    wz = B['Waist'].z + C.get('lift', 0.0)
    wsl = [q for q in BV if wz - 0.05 < q.z < wz - 0.01 and abs(q.x - hip.x) < 0.3]
    bx0, bx1 = min(q.x for q in wsl), max(q.x for q in wsl)
    by0, by1 = min(q.y for q in wsl), max(q.y for q in wsl)
    s = (wz - C['bottom']) / H
    target = Vector(((bx0 + bx1) / 2, (by0 + by1) / 2 + C.get('back', 0.0), wz))
    for v in V:
        d = (v.co - ring) * s
        d.x *= WID
        v.co = target + d
    cape.data.update()
    gap = C.get('gap', 0.012)
    cv = BVHTree.FromPolygons([v.co.copy() for v in V], [tuple(p.vertices) for p in cape.data.polygons])
    # 帯の所（上から 2〜8%）で、体を gap だけ空けて囲むのに要る横の倍率（体の半径＋gap ÷ 布の内側の半径。一番大きい向き）
    need = 1.0
    L = wz - C['bottom']
    for frac in (0.02, 0.04, 0.06, 0.08):
        z = wz - L * frac
        for ang in range(0, 360, 15):
            r = math.radians(ang); dv = Vector((math.sin(r), math.cos(r), 0))
            c0 = Vector((target.x, target.y, z))
            hc = cv.ray_cast(c0, dv, 1.0)                    # 布の内側（真ん中から外へ、最初に当たる所）
            hb = bvh.ray_cast(c0 + dv * 1.0, -dv, 1.0)       # 体の外側（外から真ん中へ、最初に当たる所）
            if hc[0] is None or hb[0] is None: continue
            rc, rb = hc[3], 1.0 - hb[3]
            if rc > 1e-4 and rb > 0: need = max(need, (rb + gap) / rc)
    # 横と奥行きを同じ倍率で広げる（帯がちょうど腰を囲む。裾の広がりの割合は元のまま）。縦は丈のまま＝柄は縦に縮む
    for v in V:
        v.co.x = target.x + (v.co.x - target.x) * need
        v.co.y = target.y + (v.co.y - target.y) * need
    print('腰の帯：高さ', round(wz, 3), '体の幅', round(bx1 - bx0, 3), '厚み', round(by1 - by0, 3), '丈の倍率', round(s, 3),
          '横の倍率', round(s * need, 3), '（縦に', round(need, 2), '分の 1 に縮めた）')
else:
    # 大きさは丈で決める：首の輪の上の端から、bottom（体の高さを 1 として、マントの下の端の高さ）まで。
    # 胴の幅で合わせると、鎧の肩当てや T ポーズの腕が入って測れず、大きすぎたり小さすぎたりした。横だけ widen 倍に広げられる
    s = (neck2.z + C.get('lift', 0.0) - C['bottom']) / H
    # 首の輪の上の端を、首の骨（NeckTwist02）の少し下へ
    target = Vector((neck.x, neck.y + C.get('back', 0.0), neck2.z + C.get('lift', 0.0)))
    for v in V:
        d = (v.co - ring) * s
        d.x *= WID
        v.co = target + d
cape.data.update()
print('マント：大きさ', round(s, 3), '三角形', tris, '→', sum(len(p.vertices) - 2 for p in cape.data.polygons))

# ---- 2b. 体に羽織らせる（fit：首に付けるマントだけ。2026-12-27。利用者の指示「長柄騎士のマントが小さく、羽織れておらずクシャクシャ」） ----
#   マントの元の模型が体（大きい肩当て・背中の鎧）より細いと、ほとんどの頂点が体の中に入り、3. で外へ押し出されて紙くずのようになる。
#   そこで肩の少し下から腰までの高さごとに「体の外側＋fit（m）」を囲むのに要る倍率を測り、まず奥行き（背中の向き ±45°。首より後ろだけ）、
#   次に横（横の向き 50〜fitArc°）を広げる（同じ倍率で全部を広げると、背中に合わせた分だけ横が鐘のように広がった）。腕は T ポーズで横へ
#   伸びているので、腕の頂点は測らない。首の輪（上の端）は首を囲むよう 1 倍のまま、肩の高さで全部の倍率にし、腰より下は fitTaper の割合まで戻す
FIT = C.get('fit')
if MOUNT != 'waist' and FIT:
    ARM = ('Upperarm', 'Forearm', 'Elbow', 'Hand', 'Pinky', 'Ring', 'Mid', 'Index', 'Thumb')
    gname = {g.index: g.name for g in body.vertex_groups}
    armv = []
    for bv in body.data.vertices:
        w = sum(g.weight for g in bv.groups if any(k in gname.get(g.group, '') for k in ARM))
        armv.append(w > 0.5)
    TP = [p for p in BP if not any(armv[i] for i in p)]
    tbvh = BVHTree.FromPolygons(BV, TP)
    cx, cy = neck.x, neck.y
    arc = C.get('fitArc', 115)
    ztop = max(v.co.z for v in V); zb0 = min(v.co.z for v in V)
    zs = [shL.z + (hip.z - shL.z) * f for f in (0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1.0)]
    taper = C.get('fitTaper', 0.6)

    def measure(angs):
        """向きの並び angs で、布の内側が体の外側＋fit に届くのに要る倍率（大きい順）"""
        cv = BVHTree.FromPolygons([v.co.copy() for v in V], [tuple(p.vertices) for p in cape.data.polygons])
        out = []
        for z in zs:
            for ang in angs:
                r = math.radians(ang); dv = Vector((math.sin(r), math.cos(r), 0))
                c0 = Vector((cx, cy, z))
                hc = cv.ray_cast(c0, dv, 1.5)                  # 布の内側（軸から外へ、最初に当たる所）
                hb = tbvh.ray_cast(c0 + dv * 1.5, -dv, 1.5)    # 体の外側（外から軸へ、最初に当たる所）
                if hc[0] is None or hb[0] is None: continue
                rc, rb = hc[3], 1.5 - hb[3]
                if rc > 1e-4 and rb > 0: out.append(((rb + FIT) / rc, round((shL.z - z) / max(1e-6, shL.z - hip.z), 2), ang, round(rb, 3), round(rc, 3)))
        out.sort(reverse=True)
        if os.environ.get('FITLOG'): print('羽織らせる：大きい順', [tuple(round(x, 3) if isinstance(x, float) else x for x in n) for n in out[:8]])
        return min(C.get('fitMax', 2.2), max([1.0] + [n[0] for n in out]))

    def prof(z, need):
        """高さ z での倍率（首の輪 1 → 肩 need → 腰 need → 裾 1＋(need−1)×taper）"""
        if z >= shL.z:
            t = (ztop - z) / max(1e-6, ztop - shL.z)
            return 1 + (need - 1) * (t * t * (3 - 2 * t))
        if z >= hip.z: return need
        t = (hip.z - z) / max(1e-6, hip.z - zb0)
        return need + (1 + (need - 1) * taper - need) * t

    ky = measure(range(-45, 46, 5))
    for v in V:
        if v.co.y > cy: v.co.y = cy + (v.co.y - cy) * prof(v.co.z, ky)
    cape.data.update()
    kx = measure([a for a in range(-arc, arc + 1, 5) if abs(a) >= 50])
    for v in V:
        v.co.x = cx + (v.co.x - cx) * prof(v.co.z, kx)
    cape.data.update()
    print('羽織らせる：奥行き', round(ky, 3), '横', round(kx, 3), '（裾は 1＋(倍率−1)×', taper, '）腕を除いた体の面', len(TP), '/', len(BP))

# ---- 3. 体にめり込んだ所を外へ押し出す ----
MARGIN = C.get('margin', 0.012)
pushed = 0
for v in V:
    hit, nrm, idx, dist = bvh.find_nearest(v.co, 0.25)
    if hit is None: continue
    dd = (v.co - hit).dot(nrm)
    if dd < MARGIN:
        v.co = hit + nrm * MARGIN + (v.co - hit - nrm * dd)
        pushed += 1
cape.data.update()
print('押し出した頂点', pushed, '/', len(V))

# ---- 4. 骨の鎖 ----
zt = max(v.co.z for v in V); zb = min(v.co.z for v in V)
if MOUNT == 'waist':
    z0 = zt - C.get('start', 0.04)                       # 鎖の始まり（帯の上の端の少し下）。ここより上は腰にくっつける
    ctr = Vector((target.x, target.y, 0))                # 向きは体の真ん中から測る
else:
    z0 = min(shL.z, zt - 0.02) - C.get('start', 0.02)   # 鎖の始まり（肩の高さの少し下）。ここより上は首の根もとにくっつける
    ctr = Vector((neck.x, neck.y, 0))


def ang_of(p):
    """首（腰に巻く布は体の真ん中）の真上から見た向き（度）。0＝真後ろ（+Y）、正＝体の左（+X）"""
    return math.degrees(math.atan2(p.x - ctr.x, p.y - ctr.y))


def adiff(a, b):
    return (a - b + 180) % 360 - 180


cbvh = BVHTree.FromPolygons([v.co.copy() for v in V], [tuple(p.vertices) for p in cape.data.polygons])


def surface_at(theta, z, band=0.03, spread=14):
    """向き theta・高さ z で、マントの一番外側の面の点（外から首の軸へ向けて光線を飛ばし、最初に当たった所。無ければ None）。
    頂点を探す前のやり方は、減らした形では頂点がまばらで、途中の高さで点が見つからないことがあった"""
    # 布の重なりのすき間を光線が抜けることがある（腰に巻く布）ので、当たらなければ少し横の向きも試す
    for off in (0, 4, -4, 8, -8):
        r = math.radians(theta + off)
        d = Vector((math.sin(r), math.cos(r), 0))
        o = Vector((ctr.x, ctr.y, z)) + d * 1.5
        hit, nrm, idx, dist = cbvh.ray_cast(o, -d, 1.5)
        if hit is not None: return hit.copy()
    return None


chains = []
for theta in C['chains']:
    # 下の端：その向きでマントがある一番低い所
    lows = [v.co.z for v in V if abs(adiff(ang_of(v.co), theta)) < 12 and v.co.z < z0]
    if not lows: print('鎖なし（その向きにマントが無い）', theta); continue
    zl = min(lows) + 0.01
    if z0 - zl < 0.08: print('鎖なし（短い）', theta, round(z0 - zl, 3)); continue
    pts = []
    for j in range(SEG + 1):
        z = z0 + (zl - z0) * j / SEG
        p = surface_at(theta, z)
        if p is None: break
        pts.append(p)
    if len(pts) >= 3: chains.append({'theta': theta, 'pts': pts})
    else: print('鎖なし（途中に点が無い）', theta, len(pts))
print('鎖', [(c['theta'], len(c['pts']) - 1) for c in chains])

# 骨を作る：cape_anchor（首の根もと）と、鎖ごとの骨 cape_<鎖>_<段>
ad = bpy.data.armatures.new('CapeRig')
rig = bpy.data.objects.new('CapeRig', ad)
scn.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
eb = ad.edit_bones
ANCHOR = 'Hip' if MOUNT == 'waist' else 'Spine02'      # キャラのこの骨にくっつく（腰に巻く布は腰の骨）
pin = hip if MOUNT == 'waist' else neck
an = eb.new('cape_anchor'); an.head = Vector((pin.x, pin.y, pin.z)); an.tail = an.head + up * 0.05
names = []
for ci, c in enumerate(chains):
    prev = an; row = []
    for j in range(len(c['pts']) - 1):
        b = eb.new(f'cape_{ci}_{j}')
        b.head = c['pts'][j]; b.tail = c['pts'][j + 1]
        b.parent = prev; b.use_connect = j > 0
        prev = b; row.append(b.name)
    names.append(row)
bpy.ops.object.mode_set(mode='OBJECT')

# 重み：鎖の始まりより上は cape_anchor。下は、向きで両どなりの鎖に分け、高さで段の骨に分ける
for n in ['cape_anchor'] + [b for r in names for b in r]:
    cape.vertex_groups.new(name=n)
G = {g.name: g for g in cape.vertex_groups}
order = sorted(range(len(chains)), key=lambda i: chains[i]['theta'])
BLEND = 0.05
for v in V:
    p = v.co
    if p.z >= z0 + BLEND:
        G['cape_anchor'].add([v.index], 1.0, 'REPLACE'); continue
    a = ang_of(p)
    # 両どなりの鎖と割合
    ths = [chains[i]['theta'] for i in order]
    if WRAP and (a <= ths[0] or a >= ths[-1]):
        # ぐるりと囲む布：一番後ろの向きの鎖（ths[-1]）から、回って一番初めの鎖（ths[0]）までの間を分ける
        t = ((a - ths[-1]) % 360) / max(1e-6, ths[0] + 360 - ths[-1])
        pair = [(order[-1], 1 - t), (order[0], t)]
    elif a <= ths[0]: pair = [(order[0], 1.0)]
    elif a >= ths[-1]: pair = [(order[-1], 1.0)]
    else:
        k = next(k for k in range(len(ths) - 1) if ths[k] <= a <= ths[k + 1])
        t = (a - ths[k]) / max(1e-6, ths[k + 1] - ths[k])
        pair = [(order[k], 1 - t), (order[k + 1], t)]
    top = max(0.0, min(1.0, (p.z - z0) / BLEND)) if p.z > z0 else 0.0   # 鎖の始まりのすぐ上は、首の根もとと混ぜる
    if top > 0: G['cape_anchor'].add([v.index], top, 'ADD')
    for ci, w in pair:
        pts = chains[ci]['pts']; row = names[ci]
        n = len(row)
        # 高さで段を決める（段の頭から次の段の頭までを、上の段から下の段へなめらかに）
        zs = [q.z for q in pts]
        if p.z >= zs[0]: j, t = 0, 0.0
        elif p.z <= zs[-1]: j, t = n - 1, 1.0
        else:
            j = next(j for j in range(n) if zs[j] >= p.z >= zs[j + 1])
            t = (zs[j] - p.z) / max(1e-6, zs[j] - zs[j + 1])
        ww = w * (1 - top)
        if j < n - 1:
            G[row[j]].add([v.index], ww * (1 - t), 'ADD')
            G[row[j + 1]].add([v.index], ww * t, 'ADD')
        else:
            G[row[j]].add([v.index], ww, 'ADD')
mod = cape.modifiers.new('rig', 'ARMATURE'); mod.object = rig
cape.parent = rig

# ---- 体に当たる筒（ゲームで鎖を押し出す）：骨 a → b、太さ r（体の頂点のうち、その骨の間にある物の 7 割までの距離） ----
CAPS = [('Hip', 'Spine02'), ('Spine02', 'NeckTwist01'), ('L_Thigh', 'L_Calf'), ('L_Calf', 'L_Foot'), ('R_Thigh', 'R_Calf'), ('R_Calf', 'R_Foot'),
        ('L_Upperarm', 'L_Forearm'), ('R_Upperarm', 'R_Forearm')]
caps = []
for a, b in CAPS:
    A, Bp = B[a], B[b]
    ab = Bp - A; L2 = ab.length_squared
    side = 1 if a.startswith('L_') else -1 if a.startswith('R_') else 0
    ds = []
    for q in BV:
        if side and (q.x - neck.x) * side < 0.02: continue   # 左右の脚・腕は、その側の体だけで測る（反対の脚が入って太くなりすぎた）
        t = (q - A).dot(ab) / L2
        if t < 0.1 or t > 0.9: continue
        dd = (q - (A + ab * t)).length
        if dd < 0.16: ds.append(dd)
    ds.sort()
    r = ds[int(len(ds) * 0.6)] if ds else 0.06
    caps.append({'a': a, 'b': b, 'r': round(r, 4)})
print('筒', caps)

# ---- 5. 書き出す ----
for img in bpy.data.images:
    if img.size[0] > C.get('tex', 1024): img.scale(C.get('tex', 1024), C.get('tex', 1024))
for o in body_objs: bpy.data.objects.remove(o, do_unlink=True)
os.makedirs(out_dir, exist_ok=True)
out = os.path.join(out_dir, f'{name}.glb')
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True); cape.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animations=False,
                          export_image_format='JPEG', export_jpeg_quality=85)
meta = {
    'anchor': ANCHOR,                # キャラのこの骨に付いて動く（首の輪と肩。腰に巻く布は帯で、腰の骨 Hip）
    'wrap': WRAP,                    # 鎖が体をぐるりと囲む（一番後ろと一番前の鎖もつなぐ）
    'chains': names,                 # 鎖ごとの骨（上から下）
    # 鎖の点（骨の頭と、一番下の骨の先）。glTF の向き（Y が上）・模型の大きさ 1 に対して
    'points': [[[round(q.x, 4), round(q.z, 4), round(-q.y, 4)] for q in c['pts']] for c in chains],
    'thetas': [c['theta'] for c in chains],
    'capsules': caps,                # 体に当たる筒（キャラの骨 a → b、太さ r。模型の大きさ 1 に対して）
    'tris': sum(len(p.vertices) - 2 for p in cape.data.polygons),
    'sim': C.get('sim', {}),         # 揺れの数（無ければ js/render/cape.js の既定）
}
json.dump(meta, open(os.path.join(out_dir, f'{name}.json'), 'w'), ensure_ascii=False, indent=1)
print('書き出し', out, '三角形', meta['tris'], '鎖', len(names))
