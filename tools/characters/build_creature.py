# クリーチャーの模型をゲーム用に作る（Blender 4.2 で実行する開発用の道具。ゲームは読み込まない。2026-12-04）
#
#   blender -b --python tools/characters/build_creature.py -- <クリーチャーの名前> <出力先フォルダ>
#
# 1. 利用者が Tripo・Meshy で作った体（source_models/creatures/）を読み込む。Meshy の骨（Mixamo の名前）は、英雄と同じ名前
#    （Hip・Waist・Spine01・Spine02・NeckTwist01・NeckTwist02・Head・L_Upperarm …）に直す（ゲームの部品が骨の名前で探すため）
# 2. 動きを移す（設定は tools/characters/creatures.json）。動きの元は 2 つ：
#      meshy：耕屍の模型に入っていた Meshy の動き（ふらつく歩き・猫背の歩き・起き上がる・両手の振り下ろし・倒れる など）
#      hero:<名前>：英雄の模型（assets/characters/）の動き（ひるみ・よろめき）
#    骨の休みの姿勢の向きの違いは、build_character.py と同じく骨ごとの補正で吸収する（その作り方を写した）
# 3. 道具を持つ手の指を握らせ、猫背を足し、待機（止めた姿で息をする）を作る。腰の前後左右の動きは消し（ゲームが体を動かす）、
#    上下の動きは残す。そのうえで、動きの中のいちばん低い足を地面へそろえる（体と脚の長さが元の動きと違うと、浮く・沈むため）
# 4. 道具を付ける所（socket_*）を手の形から決めて骨に付け、三角形を減らし、質感の画像を小さくして GLB に書き出す。
#    動きの長さ・速さは <名前>.json に書く（英雄の模型の .json と同じ形。render/character-view.js がそのまま読む）
import bpy, sys, os, json, math, re
import numpy as np
from mathutils import Matrix, Quaternion, Vector

name, out_dir = sys.argv[sys.argv.index('--') + 1:]
here = os.path.dirname(os.path.abspath(__file__))
repo = os.path.join(here, '..', '..')
cfg = json.load(open(os.path.join(here, 'creatures.json')))
C = cfg['creatures'][name]
FPS = 30

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
scn.render.fps = FPS


def load(p):
    before = set(bpy.data.objects)
    acts_before = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=p)
    new = [o for o in bpy.data.objects if o not in before]
    acts = [a for a in bpy.data.actions if a not in acts_before]
    return new, next(o for o in new if o.type == 'ARMATURE'), acts


# ---- 骨の名前（Mixamo → 英雄＝Tripo） ----
P = 'mixamorig:'
MX = {'Hips': 'Hip', 'Spine': 'Waist', 'Spine1': 'Spine01', 'Spine2': 'Spine02', 'Neck': 'NeckTwist01', 'Head': 'Head'}
for s, side in (('L', 'Left'), ('R', 'Right')):
    MX.update({f'{side}Shoulder': f'{s}_Clavicle', f'{side}Arm': f'{s}_Upperarm', f'{side}ForeArm': f'{s}_Forearm', f'{side}Hand': f'{s}_Hand',
               f'{side}UpLeg': f'{s}_Thigh', f'{side}Leg': f'{s}_Calf', f'{side}Foot': f'{s}_Foot', f'{side}ToeBase': f'{s}_ToeBase'})
    for f, mf in (('Thumb', 'Thumb'), ('Index', 'Index'), ('Mid', 'Middle'), ('Ring', 'Ring'), ('Pinky', 'Pinky')):
        for k in (1, 2, 3, 4): MX[f'{side}Hand{mf}{k}'] = f'{s}_{f}{k}'
TRIPO_OF_MX = {P + a: b for a, b in MX.items()}

# 次の骨（休みの姿勢の骨の向きを測るのに使う）
NXT = {'Hip': 'Waist', 'Waist': 'Spine01', 'Spine01': 'Spine02', 'Spine02': 'NeckTwist01', 'NeckTwist01': 'NeckTwist02', 'NeckTwist02': 'Head'}
for s in 'LR':
    NXT.update({f'{s}_Clavicle': f'{s}_Upperarm', f'{s}_Upperarm': f'{s}_Forearm', f'{s}_Forearm': f'{s}_Hand',
                f'{s}_Hand': f'{s}_Mid1', f'{s}_Thigh': f'{s}_Calf', f'{s}_Calf': f'{s}_Foot', f'{s}_Foot': f'{s}_ToeBase'})
    for f in ('Thumb', 'Index', 'Mid', 'Ring', 'Pinky'):
        NXT[f'{s}_{f}1'] = f'{s}_{f}2'; NXT[f'{s}_{f}2'] = f'{s}_{f}3'
MAIN = list(NXT.keys()) + ['Head'] + [f'{s}_{b}' for s in 'LR' for b in ('ToeBase',)] + \
       [f'{s}_{f}3' for s in 'LR' for f in ('Thumb', 'Index', 'Mid', 'Ring', 'Pinky')]


def to_tripo_names(A):
    """Meshy の骨（Mixamo の名前）を英雄と同じ名前に直し、首の骨を 2 つに分ける（英雄は NeckTwist01・NeckTwist02 の 2 つ）。
    骨の名前を変えると、体の重み（頂点のグループ）の名前も一緒に変わる"""
    for b in A.data.bones:
        if b.name in TRIPO_OF_MX: b.name = TRIPO_OF_MX[b.name]
    bpy.context.view_layer.objects.active = A
    bpy.ops.object.mode_set(mode='EDIT')
    eb = A.data.edit_bones
    neck, head = eb['NeckTwist01'], eb['Head']
    mid = (neck.head + head.head) / 2
    n2 = eb.new('NeckTwist02')
    n2.head = mid; n2.tail = head.head + (head.head - mid) * 0.01 if (head.head - mid).length < 1e-4 else head.head
    n2.roll = neck.roll
    n2.parent = neck; n2.use_connect = False
    neck.tail = mid
    head.parent = n2
    bpy.ops.object.mode_set(mode='OBJECT')


def rest_dir(bones, n, nxt):
    """骨 n の休みの姿勢の向き（次の骨の頭への向き）。次の骨が無ければ、その次へ"""
    m = nxt.get(n)
    while m is not None and m not in bones: m = nxt.get(m)
    if m is None or n not in bones: return None
    d = bones[m].head_local - bones[n].head_local
    return d.normalized() if d.length > 1e-6 else None


# ---- 体を読み込む ----
src_path = os.path.join(repo, 'source_models', 'creatures', C['source'])
body_objs, T, _acts = load(src_path)
if T.animation_data:
    for tr in list(T.animation_data.nla_tracks): T.animation_data.nla_tracks.remove(tr)
    T.animation_data.action = None
for a in _acts: bpy.data.actions.remove(a)
if C.get('rig') == 'meshy': to_tripo_names(T)
TB = T.data.bones
order = []
def _walk(b):
    order.append(b)
    for c in b.children: _walk(c)
for b in TB:
    if b.parent is None: _walk(b)
T.animation_data_create()

# ---- 道具を付ける所 ----
#   hand：握った手の中。+Z（ゲームでは +Y）＝柄から道具の頭への向き（親指の側）、+X＝打つ向き（手の指の向き）
#   palm：手のひらの上。+Z＝手のひらの向き（本の上）、+X＝指の向き（本の背）
#   ankle：足首の輪。+Z＝下（地面）、+X＝前
def make_socket(sname, bone, kind, along=0.75, palm_k=0.45):
    """道具を付ける点。hand：手の中（z＝人差し指の側＝柄の頭の側、x＝指の向き）。along・palm_k：手首から指の付け根までの長さ hl に対して、
    指の向きへ along、手のひらの側へ palm_k ずらした所（creatures.json の sockets に along・palm を書くと替えられる。2026-12-12：
    斧屍は指が小さく、前の 0.75・0.45 では柄が指の輪の外＝手のひらから 2〜3 cm 浮いた所を通っていた）"""
    b = TB[bone]
    s = bone[0]
    if kind == 'ankle':
        z = Vector((0, 0, -1)); x = Vector((0, -1, 0))
        foot = b.head_local
        origin = foot + Vector((0, 0, (TB[f'{s}_Calf'].head_local - foot).length * 0.12))
    else:
        d = (TB[f'{s}_Mid1'].head_local - b.head_local)
        hl = d.length; d = d.normalized()
        across = (TB[f'{s}_Index1'].head_local - TB[f'{s}_Pinky1'].head_local).normalized()
        palm = across.cross(d).normalized() * (1 if s == 'R' else -1)
        if kind == 'hand':
            z = across; x = (d - z * d.dot(z)).normalized()
            origin = b.head_local + d * hl * along + palm * hl * palm_k
        else:
            z = palm; x = (d - z * d.dot(z)).normalized()
            origin = b.head_local + d * hl * 0.6 + palm * hl * 0.25
    y = z.cross(x).normalized(); x = y.cross(z).normalized()
    M = Matrix((x, y, z)).transposed().to_4x4(); M.translation = origin
    e = bpy.data.objects.new(sname, None); scn.collection.objects.link(e)
    e.parent = T; e.parent_type = 'BONE'; e.parent_bone = bone
    bpy.context.view_layer.update()
    e.matrix_world = T.matrix_world @ M
    print('付ける所', sname, bone, kind)
    return e


# ---- 自分で作る動き（2026-12-05。耕屍の鍬の技。tools/characters/farmer_moves.py） ----
#   英雄の動きを作る道具（ik_rig.py。手と足の位置で体を動かす）を、英雄と同じ名前に直したこの骨にそのまま使う。
#   手の持ち手の点は、ゲームで道具を付ける所と同じ作り方（make_socket の hand）。作った動きは、ほかの元の動きと同じく
#   骨の姿の並びとして読み直し、指の握りを足す（腰の前後左右の動きは、そのまま残す＝足が地面を滑らないように）
moves_made = {}
def made_moves(module):
    if module in moves_made: return moves_made[module]
    sys.path.insert(0, here)
    import importlib, ik_rig
    T.animation_data.action = None
    for pb in T.pose.bones:
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
    bpy.context.view_layer.update()
    # 動きを作る時の手の点も、ゲームで道具を付ける点と同じ所にする（sockets の along・palm）
    so = {sp['bone']: sp for sp in C.get('sockets', {}).values() if sp.get('kind') == 'hand'}
    opt = lambda bone: dict(along=so.get(bone, {}).get('along', 0.75), palm_k=so.get(bone, {}).get('palm', 0.45))
    sr, sl = make_socket('ik_socket_R', 'R_Hand', 'hand', **opt('R_Hand')), make_socket('ik_socket_L', 'L_Hand', 'hand', **opt('L_Hand'))
    body = max((o for o in bpy.data.objects if o.type == 'MESH' and o in body_objs), key=lambda o: len(o.data.vertices))
    zs = [(body.matrix_world @ v.co).z for v in body.data.vertices]
    K = (max(zs) - min(zs)) / 1.8          # 1.8 m の人として書く（ゲームでも身長 1.8 m に合わせて描く）
    rig = ik_rig.Rig(T, sr, sl, K)
    rig.set_body(body)
    mod = importlib.import_module(module)
    moves_made[module] = mod.build(rig)
    for e in (sr, sl): bpy.data.objects.remove(e, do_unlink=True)
    print('自分で作った動き', module, sorted(moves_made[module]))
    return moves_made[module]


def sample_moves(spec):
    """自分で作った動きを、骨の姿の並び（フレームごとに、骨の名前 → 体の空間の行列）にする"""
    act = made_moves(spec['from'].split(':', 1)[1])[spec['clip']]
    T.animation_data.action = act
    f0, f1 = map(int, act.frame_range)
    frames = []
    for f in range(f0, f1 + 1):
        scn.frame_set(f)
        frames.append({b.name: T.pose.bones[b.name].matrix.copy() for b in order})
    T.animation_data.action = None
    return frames, 1.0


# ---- 動きの元を読み込む ----
sources = {}
def source(key):
    """動きの元：(骨, 動き, 対応（Tripo の名前 → 元の名前）, 次の骨, 腰の骨)"""
    if key in sources: return sources[key]
    if key == 'meshy':
        objs, S, acts = load(os.path.join(repo, 'source_models', 'creatures', cfg['sources']['meshy']))
        # Meshy の動きの名前は「Attack_SmartRigArmature」のよう（同じ模型を 2 回読むと「.001」が付く）
        actions = {re.sub(r'(_SmartRigArmature)?(\.\d+)?$', '', a.name): a for a in acts}
        print('Meshy の動き', sorted(actions))
        t2s = {b: a for a, b in TRIPO_OF_MX.items() if not b.endswith('4')}
        nxt = {}
        for t, s in t2s.items():
            # 元の骨の「次の骨」：英雄の名前の次の骨を、元の名前へ戻して使う（首は Neck → Head）
            n = NXT.get(t)
            while n is not None and n not in t2s: n = NXT.get(n)
            if n: nxt[s] = t2s[n]
        hips = P + 'Hips'
    else:
        hero = key.split(':', 1)[1]
        objs, S, acts = load(os.path.join(repo, 'assets', 'characters', f'{hero}.glb'))
        # 英雄の模型の動きの名前は、読み込むと「hit_Armature」のように骨の名前が付くことがある
        arm = S.data.name
        actions = {re.sub(r'(_' + re.escape(arm) + r'|_Armature)?(\.\d+)?$', '', a.name): a for a in acts}
        print('英雄の動き', len(actions), sorted(actions)[:12])
        t2s = {n: n for n in MAIN if n in S.data.bones}
        nxt = dict(NXT)
        hips = 'Hip'
    for o in objs:
        if o.type == 'MESH': o.hide_render = True
    S.animation_data_create()
    for tr in list(S.animation_data.nla_tracks): S.animation_data.nla_tracks.remove(tr)
    sources[key] = (S, actions, t2s, nxt, hips, objs)
    return sources[key]


def sample(spec):
    """動きを Tripo の骨の姿の並び（フレームごとに、骨の名前 → 体の空間の行列）にする"""
    if spec['from'].startswith('moves:'): return sample_moves(spec)
    S, actions, t2s, nxt_src, hips, _ = source(spec['from'])
    SB = S.data.bones
    corr = {}
    for t, s in t2s.items():
        if t not in TB or s not in SB: continue
        ds, dt_ = rest_dir(SB, s, nxt_src), rest_dir(TB, t, NXT)
        corr[t] = dt_.rotation_difference(ds) if (ds and dt_) else None
    def get_corr(t):
        b = TB[t]
        while b is not None:
            if corr.get(b.name) is not None: return corr[b.name]
            b = b.parent
        return Quaternion()
    scale = TB['Hip'].head_local.z / SB[hips].head_local.z
    act = actions.get(spec['clip'])
    if not act: raise SystemExit(f'動きが見つからない: {spec}')
    S.animation_data.action = act
    f0, f1 = act.frame_range
    if 'trim' in spec:
        a, b = spec['trim']; f0, f1 = f0 + a * FPS, min(f1, f0 + b * FPS)
    if spec.get('still') == 'feet':
        # 両足が地面に着いて、そろっている姿で止める（足の高さの差を重く見る。横の近さだけで選ぶと、片足を上げて通り過ぎる所になる）
        best = None
        for f in range(int(f0), int(f1) + 1):
            scn.frame_set(f)
            a_, b_ = (S.pose.bones[t2s[n]].head for n in ('L_Foot', 'R_Foot'))
            d = Vector((a_.x - b_.x, a_.y - b_.y)).length + 3 * abs(a_.z - b_.z)
            if best is None or d < best[0]: best = (d, f)
        f0 = f1 = best[1]
        print('  足がそろった姿', round((best[1] - act.frame_range[0]) / FPS, 2), '秒')
    elif 'still' in spec:
        f0 = f1 = act.frame_range[0] + spec['still'] * FPS
    frames = []
    n = int(round(f1 - f0)) + 1
    # warp：時刻の伸び縮み（[[元の秒, 出来上がりの秒], ...]。強攻撃の振りかぶりを遅く・頂で溜める。間はまっすぐつなぐ）
    W_ = spec.get('warp')
    if W_:
        n = int(round(W_[-1][1] * FPS)) + 1
    def src_frame(i):
        if not W_: return f0 + i
        t = i / FPS
        for (a0, b0), (a1, b1) in zip(W_, W_[1:]):
            if t <= b1 or (a1, b1) == tuple(W_[-1]):
                u = 0.0 if b1 <= b0 else min(1.0, max(0.0, (t - b0) / (b1 - b0)))
                return act.frame_range[0] + (a0 + (a1 - a0) * u) * FPS
        return f1
    hip0 = None
    for i in range(n):
        f = src_frame(i)
        scn.frame_set(int(f), subframe=f - int(f))
        Mw = {}
        for b in order:
            R_b = b.matrix_local
            base = Mw[b.parent.name] @ (b.parent.matrix_local.inverted() @ R_b) if b.parent else R_b.copy()
            s = t2s.get(b.name)
            if s and s in SB:
                sp = S.pose.bones[s]
                q = sp.matrix.to_quaternion() @ SB[s].matrix_local.to_quaternion().inverted() @ get_corr(b.name) @ R_b.to_quaternion()
                loc = base.to_translation()
                if b.name == 'Hip':
                    off = (sp.matrix.to_translation() - SB[s].matrix_local.to_translation()) * scale
                    if hip0 is None: hip0 = off.copy()
                    loc = R_b.to_translation() + off
                Mb = Matrix.Translation(loc) @ q.to_matrix().to_4x4()
            else:
                Mb = base
            Mw[b.name] = Mb
        frames.append(Mw)
    return frames, scale


def locals_of(Mw):
    """体の空間の行列 → 骨ごとの基の回転（と腰の位置）"""
    out = {}
    for b in order:
        Mb = Mw[b.name]
        basis = ((b.parent.matrix_local.inverted() @ b.matrix_local).inverted() @ Mw[b.parent.name].inverted() @ Mb) if b.parent else (b.matrix_local.inverted() @ Mb)
        out[b.name] = (basis.to_quaternion(), basis.to_translation())
    return out


def rest_axis(bone, v):
    """体の空間の向き v を、骨の休みの姿勢の中の向きにする（骨の基の回転に掛ける回転の軸）"""
    return (TB[bone].matrix_local.to_quaternion().inverted() @ Vector(v)).normalized()


# 指を握る：指の骨を手のひらの側へ曲げる軸（休みの姿勢で測る）
CURL = {}
for s, cs in (('R', 1), ('L', -1)):
    if f'{s}_Index1' not in TB or f'{s}_Pinky1' not in TB: continue
    hand = TB[f'{s}_Hand']
    d = (TB[f'{s}_Mid1'].head_local - hand.head_local).normalized()
    across = (TB[f'{s}_Index1'].head_local - TB[f'{s}_Pinky1'].head_local).normalized()
    palm = across.cross(d).normalized() * cs
    for f in ('Index', 'Mid', 'Ring', 'Pinky', 'Thumb'):
        for k in (1, 2, 3):
            bn = f'{s}_{f}{k}'
            if bn not in TB: continue
            fd = rest_dir(TB, bn, NXT) or d
            ax = fd.cross(palm).normalized()
            # 曲げた指先が手のひらの側へ行く向きか確かめる
            if (Quaternion(ax, 0.5) @ fd).dot(palm) < 0: ax = -ax
            CURL[bn] = (s, rest_axis(bn, ax), f == 'Thumb')


def finish(frames, spec, grip):
    """骨ごとの基の回転の並びに、指の握り・猫背・腰のまわりを足す"""
    L = [locals_of(Mw) for Mw in frames]
    n = len(L)
    hunch = math.radians(spec.get('hunch', 0))
    hx = {bn: rest_axis(bn, (1, 0, 0)) for bn in ('Waist', 'Spine01', 'Spine02') if bn in TB}
    for i, fr in enumerate(L):
        for bn, (s, ax, thumb) in CURL.items():
            if s in grip:
                a = math.radians(grip[s]) * (0.45 if thumb else 1.0)
                q, t = fr[bn]; fr[bn] = (q @ Quaternion(ax, a), t)
        if hunch:
            for bn, ax in hx.items():
                q, t = fr[bn]; fr[bn] = (q @ Quaternion(ax, hunch / 3), t)
        if 'spin' in spec:
            a, b, deg = spec['spin']
            tt = i / FPS
            u = min(1.0, max(0.0, (tt - a) / max(1e-3, b - a)))
            u = u * u * (3 - 2 * u)
            q, t = fr['Hip']
            ax = rest_axis('Hip', (0, 0, 1))
            fr['Hip'] = (q @ Quaternion(ax, math.radians(deg) * u), t)
    return L


def breathe(L, secs):
    """1 つの姿から、息をする待機を作る（背中と頭がゆっくり上下する）"""
    base = L[0]
    n = int(secs * FPS)
    out = []
    ax = {bn: rest_axis(bn, (1, 0, 0)) for bn in ('Spine01', 'Spine02', 'Head') if bn in TB}
    side = rest_axis('Head', (0, 1, 0)) if 'Head' in TB else None
    for i in range(n + 1):
        w = 2 * math.pi * i / n
        fr = dict(base)
        for bn, k in (('Spine01', 2.0), ('Spine02', 2.5), ('Head', -3.0)):
            if bn in ax:
                q, t = fr[bn]; fr[bn] = (q @ Quaternion(ax[bn], math.radians(k * math.sin(w))), t)
        if side is not None:
            q, t = fr['Head']; fr['Head'] = (q @ Quaternion(side, math.radians(4 * math.sin(w * 0.5 + 0.7))), t)
        out.append(fr)
    return out


def tremble(L, secs):
    """最後の姿のまま、震えながら留まる（讀經）"""
    last = L[-1]
    n = int(secs * FPS)
    ax = {bn: rest_axis(bn, (1, 0, 0)) for bn in ('Spine02', 'Head', 'R_Upperarm', 'L_Upperarm') if bn in TB}
    out = list(L)
    for i in range(1, n + 1):
        fr = dict(last)
        for j, (bn, a) in enumerate(ax.items()):
            q, t = fr[bn]; fr[bn] = (q @ Quaternion(a, math.radians(1.6 * math.sin(i * 1.9 + j * 1.3) + 2.5 * math.sin(i * 0.21 + j))), t)
        out.append(fr)
    return out


made, info = [], {}
for gname, spec in C['clips'].items():
    frames, scale = sample(spec)
    L = finish(frames, spec, spec.get('grip') or C.get('grip', {}))   # grip：その動きだけの指の握り（斧屍の叩斬は両手で握る。2026-12-12）
    if 'legs' in spec:
        # 脚だけ別の動きの姿にする（誦屍の讀經：脚を大きく開くと法衣の裾が伸びるので、脚は歩きの姿のまま）
        lf, _ = sample({'from': spec['from'], **spec['legs']})
        leg = locals_of(lf[0])
        names = ['Hip', 'Pelvis'] + [f'{s_}_{b_}' for s_ in 'LR' for b_ in ('Thigh', 'Calf', 'Foot', 'ToeBase')]
        for fr in L:
            for bn in names:
                if bn in leg: fr[bn] = leg[bn]
    if 'arms' in spec:
        # 上半身（腰の骨 Waist から上）だけ別の動きにする（處刑人の歩き：脚は Meshy の歩き、腕はチェーンソーを両手で構えた姿。2026-12-11）。
        #   腕の動きの方が短ければ、繰り返して使う
        af, _ = sample(spec['arms'])
        AL = finish(af, spec['arms'], C.get('grip', {}))
        #   root：差し替える所の根の骨（ふだんは腰の骨 Waist から上全部。斧屍の歩きは右腕 R_Clavicle から先だけ＝体の揺れは歩きのまま、
        #   手斧を提げた腕だけ構えの姿にする。2026-12-12：Meshy の歩きの腕の振りで、手斧が上下左右にばたついていた）
        upper = []
        def _up(b): upper.append(b.name); [_up(c) for c in b.children]
        _up(TB[spec['arms'].get('root', 'Waist')])
        for i, fr in enumerate(L):
            src = AL[i % len(AL)]
            for bn in upper:
                if bn in src: fr[bn] = src[bn]
    if spec.get('reverse'): L = L[::-1]
    if 'still' in spec: L = breathe(L, spec.get('time', 3.0))
    if 'hold' in spec: L = tremble(L, spec['hold'])
    # その場で動くようにする（腰の前後左右の動きを消す。上下の動きは残す。倒れる・起き上がるは move で前後左右も残す）。進む速さは足の滑りと腰の動きから測る
    #   腰の位置 t は腰の骨の休みの向きの中の値（この模型では骨の Y が上）なので、体の空間（Z が上）に直してから横の 2 つを消す
    hip_rot = TB['Hip'].matrix_local.to_quaternion()
    pts = [hip_rot @ fr['Hip'][1] for fr in L]
    dur = (len(L) - 1) / FPS
    travel = (pts[-1] - pts[0]); travel.z = 0
    keep = spec.get('move') or spec['from'].startswith('moves:')
    if not keep:
        for fr, w in zip(L, pts):
            q, _ = fr['Hip']; fr['Hip'] = (q, hip_rot.inverted() @ Vector((0, 0, w.z)))
    act = bpy.data.actions.new(gname); act.use_fake_user = True
    T.animation_data.action = act
    foot_v, prev = [], None
    for i, fr in enumerate(L):
        for b in order:
            pb = T.pose.bones[b.name]
            q, t = fr[b.name]
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = q
            pb.keyframe_insert('rotation_quaternion', frame=i, group=b.name)
            if b.name == 'Hip':
                pb.location = t
                pb.keyframe_insert('location', frame=i, group=b.name)
    # 足を地面にそろえる：動きの中でいちばん低い足首を、休みの姿勢の足首の高さに合わせる（腰を上下に一定だけずらす）。
    #   元の動きの体と脚の長さが違うと、沈んだり浮いたりするため。倒れる（move）・起き上がる（prone_up）はそのまま
    if not spec.get('move') and gname != 'prone_up':
        feet = [n for n in ('L_Foot', 'R_Foot', 'L_ToeBase', 'R_ToeBase') if n in T.pose.bones]
        rest_low = min(TB[n].head_local.z for n in feet)
        low = None
        for i in range(len(L)):
            scn.frame_set(i)
            z = min(T.pose.bones[n].head.z for n in feet)
            low = z if low is None else min(low, z)
        shift = hip_rot.inverted() @ Vector((0, 0, rest_low - low))
        pb = T.pose.bones['Hip']
        for i, fr in enumerate(L):
            q, t = fr['Hip']; t = t + shift; fr['Hip'] = (q, t)
            pb.location = t
            pb.keyframe_insert('location', frame=i, group='Hip')
        print('  足を地面へ', gname, round((rest_low - low) / max(1e-6, TB['Hip'].head_local.z), 3), '（腰の高さに対して）')
    # 進む速さ：地面に着いている方の足が後ろへ滑る速さ（その場の歩き・走り）
    if spec.get('loop') and gname in ('walk', 'back', 'run'):
        for i in range(len(L)):
            scn.frame_set(i)
            feet = [(T.matrix_world @ T.pose.bones[n].head) for n in ('L_Foot', 'R_Foot')]
            low = min(range(2), key=lambda k: feet[k].z)
            if prev is not None and prev[0] == low:
                d = feet[low] - prev[1]; d.z = 0
                foot_v.append(d.length * FPS)
            prev = (low, feet[low])
    speed = max(travel.length / dur if dur > 0 else 0, float(np.median(foot_v)) if foot_v else 0) if gname in ('walk', 'back', 'run') else 0
    info[gname] = {'duration': round(dur, 4), 'loop': bool(spec.get('loop')), 'speed': round(speed, 4)}
    made.append(act)
    print('動き', gname, '←', spec['from'], spec['clip'], len(L), 'フレーム', info[gname])

# 元の骨と形は外す
T.animation_data.action = None
for key, (S, _, _, _, _, objs) in sources.items():
    for o in objs: bpy.data.objects.remove(o, do_unlink=True)
for pb in T.pose.bones:
    pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
bpy.context.view_layer.update()

def mirror_socket(sname, of):
    """左手に道具を持つ点（2026-12-14。紅炬の松明）：右手の持ち手の点 of を、体の左右で映して左手に付ける
    （tools/characters/ik_rig.py の sL2・build_character.py の socket_L2 と同じ作り方。動きを作った時の左手の握りと同じ所になる）"""
    bl = T.data.bones
    mr = T.matrix_world.inverted() @ bpy.data.objects[of].matrix_world
    S_ = Matrix(((-1, 0, 0), (0, 1, 0), (0, 0, 1)))
    rl = S_ @ mr.to_3x3() @ Matrix(((1, 0, 0), (0, -1, 0), (0, 0, 1)))
    e = bpy.data.objects.new(sname, None); scn.collection.objects.link(e)
    e.parent = T; e.parent_type = 'BONE'; e.parent_bone = 'L_Hand'
    bpy.context.view_layer.update()
    e.matrix_world = T.matrix_world @ (Matrix.Translation(S_ @ mr.translation) @ rl.to_4x4())
    print('付ける所', sname, 'L_Hand', '映す', of)


for sname, sp in C.get('sockets', {}).items():
    if sp['kind'] == 'mirror':
        mirror_socket(sname, sp['of'])
    else:
        make_socket(sname, sp['bone'], sp['kind'], sp.get('along', 0.75), sp.get('palm', 0.45))

# ---- 三角形を減らす・質感の画像を小さくする ----
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
mesh = max(meshes, key=lambda o: len(o.data.polygons))
for o in meshes:
    if o is not mesh: bpy.data.objects.remove(o, do_unlink=True)
tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
ratio = min(1.0, C['targetTris'] / tris)
if ratio < 1:
    bpy.context.view_layer.objects.active = mesh
    d = mesh.modifiers.new('decimate', 'DECIMATE'); d.ratio = ratio
    while mesh.modifiers[0] != d: bpy.ops.object.modifier_move_up(modifier='decimate')
    bpy.ops.object.modifier_apply(modifier='decimate')
size = C['textureSize']
for img in bpy.data.images:
    if img.size[0] > size: img.scale(size, size)
zs = [(mesh.matrix_world @ v.co).z for v in mesh.data.vertices]
height = max(zs) - min(zs)

for a in list(bpy.data.actions):
    if a not in made: bpy.data.actions.remove(a)
T.animation_data.action = None
for a in made:
    tr = T.animation_data.nla_tracks.new(); tr.name = a.name; tr.strips.new(a.name, 0, a)
os.makedirs(out_dir, exist_ok=True)
out = os.path.join(out_dir, f'{name}.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animation_mode='NLA_TRACKS',
                          export_force_sampling=True, export_optimize_animation_size=True,
                          export_image_format='JPEG', export_jpeg_quality=85)
tris_after = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
meta = {'scale': round(1.8 / height, 4), 'tris': tris_after, 'group': 'creature', 'clips': info}
json.dump(meta, open(os.path.join(out_dir, f'{name}.json'), 'w'), ensure_ascii=False, indent=1)
print('書き出し', out, '三角形', tris, '→', tris_after, '高さ', round(height, 3))
