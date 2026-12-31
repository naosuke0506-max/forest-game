# 紅焔鎚王（戰鎚「灼天」・炎・いちばん重い）の新しい技の動き（2026-12-30。英雄の戰い方の作り直し 9 回目。Blender 4.2。build_character.py から呼ぶ開発用の道具）
#
#   技の名前と形は docs/DESIGN.md の「英雄ごとの技（案）」の紅焔鎚王の表（利用者が「この案で」と決めた）。動きの形は Claude の案。
#   回る技は利用者の決まり（2026-12-29）：その場で回る時は、溜め → 回る瞬間だけ速く（0.15〜0.25 秒で 1 回転）→ 止める
#   今の模型の動き（wh_ の戰鎚の動き・mc_・lc_）は消さない。新しい動きの名前は ko2_
#
#   持ち方：今の戰鎚の動き（warhammer_moves.py）と同じ両手持ち。右手は持ち手の点（柄頭から 0.36 m）、左手はその GAP m 柄頭の側。
#     灼天の頭は、模型の +X の側が平らな鎚の面、−X の側が尖った嘴。叩く・振り抜く向きの先に鎚の面が来るよう、
#     手首の回し（roll）を face で決める（fix_face。巖嶽槍王の fix_axe と同じ考え）
#   体を運ぶ・浮かせる・回すのはゲーム（技の表の jump・leap・art）。この動きの中では、体の向きと手足の形だけを作る
import math
import os
from mathutils import Vector
from ik_rig import *   # noqa: F401,F403

# この模型の腕の長さ（肩から手首）と肩幅の半分（m。Blender で測った。巖嶽槍王より腕が短い）
AR_K, SH_K = 0.472, 0.211
GAP = 0.30      # 左手は右手から柄の上を柄頭の側へこの m（今の戰鎚の動きと同じ）
REACH = 0.45    # 肩から持ち手の点まで届くいちばんの遠さ（m。肘が伸びきらない所）


def hd(a, e=0.0):
    """向き：a 度（前 0・右が正）、e 度（上が正）"""
    a, e = math.radians(a), math.radians(e)
    return (math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))


def arc(th, az=0.0):
    """縦に振る時の柄の向き：前から上へ th 度（90 が真上・180 が真後ろ・−90 が真下）、その縦の面の向き az 度。G の d の形 (方位, 仰角) で返す"""
    th = (th + 180) % 360 - 180
    if abs(th) <= 90:
        return (az, th)
    return (az + 180, 180 - th if th > 0 else -180 - th)


def arc_face(th, az=0.0):
    """縦に前へ振り下ろす時（頭が上を通って前へ回る）の鎚の面の向き：柄から 90° 進む側（地面の上の向き（右, 上, 前））"""
    a = math.radians(th - 90)
    f, u = math.cos(a), math.sin(a)
    s, c = math.sin(math.radians(az)), math.cos(math.radians(az))
    return (f * s, u, f * c)


def reach_fit(rc, dn, gap, gmix):
    """両手が届く所へ、持つ所を動かす（胸から見た右手の持ち手の点 rc・柄の向き dn＝頭の側）。左手は柄頭の側 gap m。
    まず柄の上を滑らせ（柄の線は変えない）、それでも届かなければ両肩の前の方へ寄せる"""
    shR, shL = Vector((SH_K, 0, 0)), Vector((-SH_K, 0, 0))

    def over(r):
        v = max(0.0, (r - shR).length - REACH)
        if gmix > 0.3:
            v += max(0.0, (r - dn * gap - shL).length - REACH)
        return v
    if over(rc) < 1e-4:
        return rc
    for i in range(1, 61):
        for sg in (-1, 1):
            r = rc + dn * (sg * 0.01 * i)
            if over(r) < 1e-4:
                return r
    r = min((rc + dn * (0.01 * i) for i in range(-60, 61)), key=over)
    c = Vector((0.0, -0.15, 0.22)) + dn * (gap / 2)
    for k in range(1, 21):
        q = r.lerp(c, k / 20)
        if over(q) < 1e-4:
            return q
    return c


def hands(mid, d, yt, gap=GAP, pole=(0.6, -1, -0.4), lpole=(-0.6, -1, -0.3), roll=0.0, lroll=0.0, gmix=1.0, free=(-0.35, -0.85, 0.3), right=None):
    """両手持ちの右手と左手：両手の真ん中 mid（m。両肩の真ん中から、胸の向きで 右・上・前）と柄の向き d（胸の向き。頭の側）。
    yt：胸の向き（度）。右手は真ん中から頭の側へ gap/2、左手は柄頭の側へ gap/2。
    right：真ん中の代わりに右手の持ち手の点を書く（片手で持つ時）。gmix：左手が柄を握る割合（0 は離して free の所＝左肩から・腕の長さの割合・胸の向き）"""
    dn = Vector(d).normalized()
    rc = Vector(right) if right is not None else Vector(mid) + dn * (gap / 2)
    rc = reach_fit(rc, dn, gap, gmix)
    rh = rc - Vector((SH_K, 0, 0))
    R = {'grip': rot_y(tuple(rh / AR_K), yt), 'blade': rot_y(tuple(dn), yt), 'edge': (0, 0, 1),
         'pole': rot_y(pole, yt), 'auto': 1.0, 'roll': roll}
    L = {'hilt': -gap, 'grip2': 1.0, 'slide': 1.0, 'roll': lroll, 'pole': rot_y(lpole, yt), 'gmix': gmix, 'free': rot_y(free, yt)}
    return R, L


WRIST = 85.0    # 手首の回しのいちばん大きい角度（度）


def G(base, yaw, chest, mid, d, hip=None, pitch=None, gap=GAP, pole=(0.6, -1, -0.4), lpole=(-0.6, -1, -0.3), roll=0.0, lroll=0.0,
      face=None, soft=False, gmix=1.0, free=(-0.35, -0.85, 0.3), right=None, **kw):
    """両手持ちの姿勢：腰の向き yaw（度）・胸のひねり chest。mid は胸から見た両手の真ん中（m）、
    d =（方位, 仰角）は柄（頭の側）の向きを地面の上の向きで（方位：相手の方が 0 度・右が正。仰角：上が正）。
    face：鎚の面を向けたい向き（地面の上の向き（右, 上, 前））。soft：面と嘴のどちらを向けてもよい（手首の回しが小さい方）"""
    yt = yaw + chest[0]
    R, L = hands(mid, hd(d[0] - yt, d[1]), yt, gap, pole, lpole, roll, lroll, gmix, free, right)
    out = P(base, hip_rot=(yaw, base['hip_rot'][1] if pitch is None else pitch, 0), chest=chest, R=R, L=L, **kw)
    out['axe'] = tuple(face) if face is not None else None   # 中の名前は巖嶽槍王と同じ axe（鎚の面の向き）
    out['axe_soft'] = bool(soft)
    if hip:
        out['hip'] = hip
    return out


def free_dir(a, e, yt, k=0.92):
    """左手を離した時の腕の向き：地面の上の向き（a 度・e 度）へ伸ばす（胸の向き yt で書き直す）"""
    return tuple(x * k for x in hd(a - yt, e))


def fix_face(rig, keys):
    """face を書いた姿勢の手首の回し（roll）を、鎚の面（持ち手の点の +X の側）がその向きになるように決める。
    soft の姿勢は、嘴の側を向けた方が手首の回しが小さければ、そちらにする。手首の回しは WRIST 度まで。
    前の姿勢の roll から 180° より離れないよう、回しの数をつなぐ"""
    def solve_roll(p, w, roll):
        for _ in range(3):
            p['R'] = dict(p['R'], roll=roll)
            W, H = rig.solve(p)
            q = W['R_Hand'] @ rig.rest_q['R_Hand'] @ rig.sR.to_quaternion()
            z, big = q @ Vector((0, 0, 1)), q @ Vector((1, 0, 0))
            wp = w - z * w.dot(z)
            if wp.length < 1e-4:
                break
            wp.normalize()
            ang = math.degrees(math.atan2(big.cross(wp).dot(z), big.dot(wp)))
            if abs(ang) < 0.5:
                break
            roll += ang
        return (roll + 180) % 360 - 180

    out, last = [], 0.0
    for t, p, e in keys:
        want = p.get('axe')
        p = P(p)
        if want:
            r0 = p['R'].get('roll', 0.0)
            roll = solve_roll(p, V(*want), r0)
            if p.get('axe_soft'):
                r2 = solve_roll(p, -V(*want), r0)
                if abs(r2) < abs(roll):
                    roll = r2
            roll = max(-WRIST, min(WRIST, roll))
            while roll - last > 180:
                roll -= 360
            while roll - last < -180:
                roll += 360
            p['R'] = dict(p['R'], roll=roll)
        last = p['R'].get('roll', 0.0)
        p['axe'] = None
        p['axe_soft'] = None
        out.append((t, p, e))
    return out


def norm_yaw(Pz, d):
    """向きの数だけ d 度ずらす（1 回転した後の姿を、同じ向きの小さい数に戻す。姿は変わらない）"""
    out = P(Pz, hip_rot=(Pz['hip_rot'][0] + d,) + tuple(Pz['hip_rot'][1:]), look=(Pz['look'][0] + d,) + tuple(Pz['look'][1:]))
    for s in 'RL':
        ft = list(Pz[s + '_foot'])
        ft[2] += d
        out[s + '_foot'] = tuple(ft)
    return out


def spin_at(base, yaw, y0, pivot, hip_u, chest, mid, rel, el, pitch=10, r_lift=0.0, l_lift=0.0, look_lead=0.0, lean=0.0):
    """その場で回る姿：体を yaw 度に向け、足と腰を pivot（右 m, 前 m）のまわりに回す（base は y0 の向きの姿）。
    柄は体の向きから rel 度・仰角 el。左へ回るので、鎚の面は柄の左（進む側）を向く。lean：回る外へ体を倒す（度。鎚の重さ）"""
    d = yaw - y0
    phi = yaw + rel
    out = G(base, yaw, chest, mid, (phi, el), pitch=pitch, face=hd(phi - 90, 0))
    hr, _, hf = rot_y((base['hip'][0] - pivot[0], 0, base['hip'][2] - pivot[1]), d)
    out['hip'] = (pivot[0] + hr, hip_u, pivot[1] + hf)
    if lean:
        out['hip_rot'] = (out['hip_rot'][0], out['hip_rot'][1], lean)
    for s, lift in (('R', r_lift), ('L', l_lift)):
        ft = list(base[s + '_foot']) + [0, 0, 0]
        rr, _, ff = rot_y((ft[0] - pivot[0], 0, ft[1] - pivot[1]), d)
        out[s + '_foot'] = (pivot[0] + rr, pivot[1] + ff, ft[2] + d, 20 if lift else ft[3], lift)
    out['look'] = (yaw + chest[0] + look_lead, 4)
    return out


# 構え：体を右へ 28° 開き、左足が前・右足が後ろ。戰鎚は体の正面で頭を右上へ立てる（今の待機 wh_idle に近い形）。腰は低く重く
_B = {
    'hip': (0.02, -0.12, -0.02), 'hip_rot': (28, 6, 0), 'chest': (6, 4, 0), 'look': (0, 2), 'look_k': 0.9,
    'R': {}, 'L': {}, 'R_clav': 0.0, 'L_clav': 0.0,
    'L_foot': (-0.18, 0.22, 14, 0, 0), 'R_foot': (0.24, -0.28, 50, 0, 0),
}
STANCE = G(_B, 28, (6, 4, 0), (0.0, -0.24, 0.26), (140, 70), face=(0, 0, 1), soft=True)

# 次の段へ移れる時刻（kits.js の chain と同じにする）
KO_CHAIN = {'ko2_n1': 1.05, 'ko2_n2': 0.55, 'ko2_n3': 0.50, 'ko2_n4': 0.70, 'ko2_h1_out': 0.80, 'ko2_h2': 0.95, 'ko2_s1': 0.55, 'ko2_s2': 0.50}

# 頭の上へ振りかぶった姿（頭が背中の側）：縦に振り下ろす技の溜め
def overhead(base, yaw=20, th=150, hip=(0.0, -0.10, -0.04), pitch=-6, chest=(2, -16, 0), mid=(0.02, 0.30, -0.02), **kw):
    return G(base, yaw, chest, mid, arc(th), hip=hip, pitch=pitch, R_clav=16.0, L_clav=14.0, look=(0, 8), face=arc_face(th), **kw)


def slam(base, deep=0.0, yaw=22, chest_turn=4, hip_x=0.0, **kw):
    """振り下ろして前の地面を叩いた姿（鎚の面が下）。deep：叩いた後に沈む分（0〜1）。
    この持ち方では、鎚の面は拳の甲の側（前腕の延長の側）。柄を立てて叩くと面が上を向くので、
    柄を少し寝かせ（前下 35°）、両手を低く前へ出して肘を外の上へ張る（面が下を向く。手首の曲げ 50° ほど）"""
    return G(base, yaw, (chest_turn, 26 + 4 * deep, 0), (0.0, -0.30 - 0.04 * deep, 0.40), arc(-35 - 3 * deep),
             hip=(hip_x, -0.46 - 0.05 * deep, 0.30 + 0.01 * deep), pitch=30 + 3 * deep, pole=(0.8, 0.8, 0.2),
             R_clav=2.0, L_clav=2.0, look=(0, 22), face=(0, -1, 0), **kw)


def down(base, yaw=20, th=20, chest=(3, 14, 0), mid=(0.0, 0.04, 0.44), hip=(0.0, -0.24, 0.22), pitch=16, **kw):
    """振り下ろす途中（頭が前の胸の高さ）：鎚の面が進む向き（前下）を向く"""
    return G(base, yaw, chest, mid, arc(th), hip=hip, pitch=pitch, pole=(0.7, 0.2, -0.1), R_clav=8.0, L_clav=6.0, face=arc_face(th), **kw)


# ======================= 飛びかかる構え =======================
def lead_keys():
    """重く跳ぶ：沈んで戰鎚を右肩の後ろへ担ぎ上げ、後ろ足で蹴る。宙では戰鎚を頭の上の後ろへ振りかぶり、膝を抱えて落ちる構え（体を運ぶのはゲーム）"""
    S = STANCE
    crouch = G(S, 32, (8, 16, 0), (0.12, 0.04, 0.06), arc(150, 20), hip=(0.02, -0.34, -0.08), pitch=24, face=arc_face(150, 20), look=(0, 6),
               R_clav=10.0, L_foot=(-0.18, 0.20, 14, 0, 0), R_foot=(0.24, -0.38, 50, 0, 0))
    push = G(crouch, 26, (4, 10, 0), (0.08, 0.20, 0.0), arc(160, 10), hip=(0.0, -0.06, 0.20), pitch=22, face=arc_face(160, 10), R_clav=14.0, L_clav=10.0,
             L_foot=(-0.17, 0.20, 14, 40, 0.02), R_foot=(0.22, -0.40, 50, 70, 0.06))
    air = overhead(push, yaw=18, th=165, hip=(0.0, 0.10, 0.10), pitch=10,
                   L_foot=(-0.14, 0.40, 10, 20, 0.55), R_foot=(0.18, -0.20, 40, 70, 0.45))
    air2 = P(air, hip=(0.0, 0.12, 0.12))
    return [(0.0, S, None), (0.10, crouch, 'io'), (0.16, push, 'i'), (0.28, air, 'o'), (0.43, air2, 'io')]


# ======================= 通常 =======================
def n1_keys():
    """跳碎：深く沈んで戰鎚を後ろの低い所へ引き、全身で跳び上がる。宙で戰鎚を頭の上から背中へ大きく振りかぶり、
    落ちながら全身で振り下ろして、着地と同時に前の地面ごと叩き潰す（0.70 秒）。重く沈み、引き上げて構え直す"""
    S = STANCE
    load = G(S, 36, (12, 22, 0), (0.14, -0.36, 0.0), arc(200, 30), hip=(0.02, -0.38, -0.10), pitch=26, look=(0, 10), face=arc_face(200, 30),
             L_foot=(-0.18, 0.22, 14, 0, 0), R_foot=(0.26, -0.40, 52, 0, 0))
    spring = G(load, 26, (4, 6, 0), (0.08, -0.10, 0.16), arc(240), hip=(0.0, -0.02, 0.22), pitch=12, face=arc_face(240),
               L_foot=(-0.17, 0.24, 14, 45, 0.04), R_foot=(0.24, -0.42, 52, 75, 0.10))
    rise = G(spring, 20, (0, -8, 0), (0.04, 0.24, 0.12), arc(300), hip=(0.0, 0.08, 0.16), pitch=0, R_clav=14.0, L_clav=10.0, look=(0, 2), face=arc_face(300),
             L_foot=(-0.14, 0.38, 10, 20, 0.50), R_foot=(0.16, -0.06, 30, 40, 0.42))
    cock = overhead(rise, yaw=14, th=160, hip=(0.0, 0.10, 0.10), pitch=-10, chest=(0, -22, 0), mid=(0.02, 0.34, -0.06),
                    L_foot=(-0.14, 0.30, 10, 30, 0.55), R_foot=(0.14, 0.0, 20, 50, 0.50))
    top = G(cock, 18, (2, -4, 0), (0.0, 0.36, 0.18), arc(80), hip=(0.0, 0.04, 0.16), pitch=4, R_clav=14.0, L_clav=12.0, face=arc_face(80),
            L_foot=(-0.16, 0.40, 10, 20, 0.30), R_foot=(0.16, -0.04, 30, 40, 0.30))
    hit = slam(top, L_foot=(-0.22, 0.50, 15, 0, 0), R_foot=(0.26, -0.20, 55, 40, 0))
    sink = slam(hit, deep=1.0)
    hold = P(sink, hip=(sink['hip'][0], sink['hip'][1] + 0.01, sink['hip'][2]))
    heave = G(sink, 26, (8, 12, 0), (0.06, -0.16, 0.30), arc(30, 30), hip=(0.02, -0.26, 0.20), pitch=14, face=(0, 0, 1), soft=True,
              L_foot=(-0.18, 0.40, 14, 0, 0), R_foot=(0.24, -0.20, 50, 0, 0))
    return [(0.0, S, None), (0.14, load, 'io'), (0.24, spring, 'i'), (0.36, rise, 'o'), (0.50, cock, 'io'), (0.62, top, 'i'), (0.66, down(top), 'l'), (0.70, hit, 'l'),
            (0.78, sink, 'o'), (1.05, hold, 'io'), (1.22, heave, 'io'), (1.40, S, 'io')]


def n2_keys(start):
    """薙擊：引き上げながら体を右へ巻き、戰鎚を右の後ろへ構える。左足へ体重を移し、腰から左へ戻して、鎚の面で右から左へ大きく振り抜く（前 150°）"""
    S = STANCE
    wind = G(start, 74, (26, 6, 0), (0.20, -0.14, 0.04), (120, 12), hip=(0.02, -0.20, 0.04), pitch=8, look=(10, 2), face=hd(30, 0),
             L_foot=(-0.18, 0.36, 26, 0, 0), R_foot=(0.26, -0.24, 70, 0, 0))
    m1 = G(wind, 44, (12, 8, 0), (0.14, -0.18, 0.20), (64, 6), hip=(0.0, -0.22, 0.14), pitch=10, face=hd(-26, 0), R_foot=(0.24, -0.10, 52, 20, 0))
    hit = G(wind, 0, (-14, 10, 0), (0.0, -0.20, 0.38), (0, 4), hip=(0.0, -0.26, 0.24), pitch=12, look=(0, 4), face=hd(-90, 0),
            L_foot=(-0.20, 0.40, 10, 0, 0), R_foot=(0.24, -0.02, 30, 40, 0))
    m2 = G(hit, -34, (-22, 8, 0), (-0.12, -0.20, 0.28), (-62, 2), hip=(0.0, -0.26, 0.24), face=hd(-150, 0))
    follow = G(hit, -50, (-26, 10, 0), (-0.20, -0.24, 0.12), (-110, -6), hip=(0.0, -0.27, 0.22), look=(-6, 4), face=hd(160, 0))
    hold = P(follow, hip=(0.0, -0.26, 0.21))
    rec = G(S, 16, (4, 6, 0), (-0.04, -0.24, 0.26), (-40, 50), hip=(0.02, -0.16, 0.06), face=(0, 0, 1), soft=True,
            L_foot=(-0.18, 0.30, 14, 0, 0), R_foot=(0.24, -0.16, 50, 0, 0))
    return [(0.0, start, None), (0.18, wind, 'io'), (0.25, m1, 'i'), (0.31, hit, 'l'), (0.36, m2, 'l'), (0.42, follow, 'o'), (0.55, hold, 'io'),
            (0.74, rec, 'io'), (0.95, S, 'io')]


def n3_keys(start):
    """返擊：振り抜いた勢いを左で止めて溜め、右足を前へ踏み込みながら、左から右へ打ち返す（鎚の面で。返しの勢いで体が右へ開く）"""
    S = STANCE
    load = G(start, -46, (-24, 8, 0), (-0.22, -0.16, 0.10), (-118, 10), hip=(0.0, -0.24, 0.18), pitch=10, look=(-6, 2), face=hd(-30, 0),
             L_foot=(-0.20, 0.40, 10, 0, 0), R_foot=(0.24, -0.04, 30, 30, 0))
    m1 = G(load, -20, (-12, 8, 0), (-0.14, -0.18, 0.26), (-60, 6), hip=(0.0, -0.24, 0.24), face=hd(30, 0))
    hit = G(load, 18, (12, 10, 0), (0.04, -0.20, 0.38), (0, 6), hip=(0.0, -0.26, 0.32), pitch=12, look=(0, 4), face=hd(90, 0),
            L_foot=(-0.20, 0.40, 10, 30, 0), R_foot=(0.20, 0.24, 20, 0, 0))
    m2 = G(hit, 44, (20, 8, 0), (0.14, -0.18, 0.28), (62, 4), hip=(0.0, -0.26, 0.32), face=hd(150, 0))
    follow = G(hit, 64, (26, 10, 0), (0.22, -0.22, 0.10), (112, -4), hip=(0.0, -0.27, 0.30), look=(6, 4), face=hd(-160, 0))
    hold = P(follow, hip=(0.0, -0.26, 0.29))
    rec = G(S, 36, (8, 6, 0), (0.04, -0.24, 0.24), (120, 55), hip=(0.02, -0.16, 0.12), face=(0, 0, 1), soft=True,
            L_foot=(-0.18, 0.30, 14, 0, 0), R_foot=(0.24, -0.10, 50, 0, 0))
    return [(0.0, start, None), (0.12, load, 'io'), (0.20, m1, 'i'), (0.26, hit, 'l'), (0.31, m2, 'l'), (0.37, follow, 'o'), (0.50, hold, 'io'),
            (0.68, rec, 'io'), (0.88, S, 'io')]


def n4_keys(start):
    """旋擊：体を右へ深く巻いて戰鎚を右の後ろの低い所へ溜め（0.20 秒）、左足を軸に左へ一気に 1 回転（0.24 秒）。
    戰鎚は腕を伸ばして腰の高さに出したまま体に付いて回り、まわり全部を払う。鎚の重さで体が外へ傾き、回りきって止める"""
    S = STANCE
    y0 = 28
    base = P(S, hip=(0.02, -0.22, 0.0))
    pivot = (S['L_foot'][0], S['L_foot'][1])
    wind = spin_at(base, 82, y0, pivot, -0.28, (24, 10, 0), (0.24, -0.26, 0.06), 56, -6, pitch=12)
    keys = [(0.0, start, None), (0.10, P(wind, hip=(wind['hip'][0], -0.24, wind['hip'][2])), 'io'), (0.20, wind, 'io')]
    y_end = 82 - 380
    n = 8
    for i in range(1, n + 1):
        y = 82 + (y_end - 82) * i / n
        keys.append((0.22 + 0.24 * i / n, spin_at(base, y, y0, pivot, -0.30, (6, 10, 0), (0.24, -0.24, 0.22), 52, -4, pitch=12,
                                                     r_lift=0.0 if i in (4, n) else 0.08, lean=-8), 'i' if i == 1 else 'l'))
    # 回りきった勢いで、戰鎚は体の前を左へ抜けて止まる（重いので体が持っていかれる）
    stop = spin_at(base, y_end - 16, y0, pivot, -0.30, (-20, 12, 0), (-0.16, -0.26, 0.20), -60, -10, pitch=14)
    keys.append((0.56, stop, 'o'))
    hold = P(stop, hip=(stop['hip'][0], -0.28, stop['hip'][2]))
    keys.append((0.70, hold, 'io'))
    keys.append((1.00, norm_yaw(S, -360), 'io'))
    return keys


def n5_keys(start):
    """天墜：戰鎚を頭の上へ高く振りかぶって伸び上がり（小さく跳ぶ）、真上から前の地面へ全身で振り下ろす（0.42 秒。地面が爆ぜる）。
    叩きつけたまま重く沈み、引き上げて構え直す"""
    S = STANCE
    up = overhead(start, yaw=18, th=135, hip=(0.0, 0.02, 0.02), pitch=-8, chest=(0, -20, 0), mid=(0.02, 0.36, 0.02),
                  L_foot=(-0.16, 0.30, 12, 30, 0.10), R_foot=(0.22, -0.20, 46, 50, 0.08))
    top = overhead(up, yaw=18, th=168, hip=(0.0, 0.06, 0.0), pitch=-12, chest=(0, -26, 0), mid=(0.02, 0.38, -0.08),
                   L_foot=(-0.16, 0.30, 12, 30, 0.18), R_foot=(0.22, -0.20, 46, 50, 0.16))
    mid_ = G(top, 20, (2, 4, 0), (0.0, 0.34, 0.20), arc(75), hip=(0.0, -0.06, 0.12), pitch=6, R_clav=14.0, L_clav=12.0, face=arc_face(75),
             L_foot=(-0.18, 0.40, 12, 10, 0.06), R_foot=(0.22, -0.20, 46, 40, 0.04))
    hit = slam(mid_, L_foot=(-0.24, 0.42, 15, 0, 0), R_foot=(0.26, -0.24, 52, 30, 0))
    sink = slam(hit, deep=1.0)
    hold = P(sink, hip=(sink['hip'][0], sink['hip'][1] + 0.01, sink['hip'][2]))
    heave = G(sink, 24, (6, 10, 0), (0.06, -0.18, 0.30), arc(40, 30), hip=(0.02, -0.26, 0.16), pitch=14, face=(0, 0, 1), soft=True)
    return [(0.0, start, None), (0.16, up, 'io'), (0.30, top, 'o'), (0.38, mid_, 'i'), (0.40, down(mid_), 'l'), (0.42, hit, 'l'), (0.50, sink, 'o'), (0.85, hold, 'io'),
            (1.05, heave, 'io'), (1.25, S, 'io')]


# ======================= 強 =======================
def h1_charge_pose():
    """灼溜の溜め：右へ深く巻いて腰を落とし、戰鎚の頭を右の後ろの地面すれすれへ下げる（ゲームでは頭に炎が溜まる）"""
    return G(STANCE, 70, (22, 18, 0), (0.10, -0.34, 0.22), (215, -30), hip=(0.02, -0.40, -0.10), pitch=22, look=(-4, 6), face=(0, 0, -1), soft=True,
             L_foot=(-0.20, 0.30, 20, 0, 0), R_foot=(0.28, -0.40, 70, 0, 0))


def h1_in_keys():
    return [(0.0, STANCE, None), (0.36, h1_charge_pose(), 'io')]


def h1_hold_pose(C, t):
    """溜め（繰り返す 1 秒）：戰鎚が細かく震え、息で上下する（C は面の向きを決めた後の溜めの姿）"""
    tr = 0.006 * math.sin(2 * math.pi * 9 * t) + 0.004 * math.sin(2 * math.pi * 14 * t + 0.7)
    br = 0.012 * math.sin(2 * math.pi * t)
    g = C['R']['grip']
    return P(C, hip=(C['hip'][0], C['hip'][1] + br, C['hip'][2]), R={'grip': (g[0] + tr, g[1] + tr * 0.4, g[2] - tr * 0.3)})


def h1_out_keys():
    """灼溜を放つ：溜めた所から戰鎚を右の後ろから頭の上へ大きく弧を描いて振り上げ、左足を踏み込んで前の地面へ叩きつける（0.40 秒。
    溜めた分だけ大きく爆ぜる）。重く沈み、引き上げて構え直す"""
    S = STANCE
    C = h1_charge_pose()
    sw1 = G(C, 50, (14, 6, 0), (0.22, -0.10, 0.0), (150, 30), hip=(0.02, -0.26, -0.04), pitch=10, face=arc_face(150, 30),
            L_foot=(-0.20, 0.34, 20, 0, 0), R_foot=(0.28, -0.40, 70, 40, 0))
    sw2 = overhead(sw1, yaw=30, th=120, hip=(0.0, -0.10, 0.04), pitch=-4, chest=(6, -14, 0), mid=(0.06, 0.34, 0.06),
                   L_foot=(-0.20, 0.44, 16, 20, 0.10), R_foot=(0.26, -0.36, 60, 60, 0.02))
    sw3 = G(sw2, 22, (2, 6, 0), (0.0, 0.26, 0.26), arc(60), hip=(0.0, -0.16, 0.18), pitch=10, R_clav=12.0, L_clav=10.0, face=arc_face(60),
            L_foot=(-0.22, 0.52, 14, 0, 0.02))
    hit = slam(sw3, L_foot=(-0.24, 0.56, 14, 0, 0), R_foot=(0.26, -0.26, 54, 50, 0))
    sink = slam(hit, deep=1.0)
    hold = P(sink, hip=(sink['hip'][0], sink['hip'][1] + 0.01, sink['hip'][2]))
    heave = G(sink, 24, (6, 10, 0), (0.06, -0.18, 0.32), arc(40, 30), hip=(0.02, -0.26, 0.22), pitch=14, face=(0, 0, 1), soft=True)
    return [(0.0, C, None), (0.14, sw1, 'i'), (0.25, sw2, 'l'), (0.34, sw3, 'l'), (0.37, down(sw3), 'l'), (0.40, hit, 'l'), (0.48, sink, 'o'), (0.80, hold, 'io'),
            (1.00, heave, 'io'), (1.20, S, 'io')]


def h2_keys(start):
    """炎渦：体を右へ深く巻いて戰鎚を右の後ろの低い所へ溜め（0.24 秒）、左足を軸に左へ一気に 2 回転（0.44 秒）。
    戰鎚は腕を伸ばしきって腰より低い所を払い、鎚の重さで体が外へ傾く。回りきって踏ん張り、構え直す"""
    S = STANCE
    y0 = 28
    base = P(S, hip=(0.02, -0.26, 0.0))
    pivot = (S['L_foot'][0], S['L_foot'][1])
    wind = spin_at(base, 86, y0, pivot, -0.34, (26, 14, 0), (0.28, -0.34, 0.0), 70, -16, pitch=16)
    keys = [(0.0, start, None), (0.12, P(wind, hip=(wind['hip'][0], -0.30, wind['hip'][2])), 'io'), (0.24, wind, 'io')]
    y_end = 86 - 740
    n = 16
    for i in range(1, n + 1):
        y = 86 + (y_end - 86) * i / n
        k = i / n
        keys.append((0.26 + 0.44 * k, spin_at(base, y, y0, pivot, -0.36, (8, 12, 0), (0.28, -0.32, 0.16), 58, -14, pitch=14,
                                                 r_lift=0.0 if i % 4 == 0 else 0.10, lean=-12), 'i' if i == 1 else 'l'))
    dec = spin_at(base, y_end - 20, y0, pivot, -0.34, (-18, 14, 0), (-0.14, -0.30, 0.20), -50, -14, pitch=16)
    keys.append((0.80, dec, 'o'))
    low = P(dec, hip=(dec['hip'][0], -0.32, dec['hip'][2]))
    keys.append((0.98, low, 'io'))
    keys.append((1.30, norm_yaw(S, -720), 'io'))
    return keys


def h3_keys(start):
    """噴火：戰鎚を右肩から頭の上へ担ぎ上げて左膝を上げ、踏みしめると同時に前の地面へ叩きつける（0.44 秒）。
    そのまま頭を地面に押し込むように体重をかけ（ゲームでは前へ火柱が 3 本立つ）、引き抜いて構え直す"""
    S = STANCE
    lift = overhead(start, yaw=24, th=140, hip=(0.0, -0.04, -0.02), pitch=-4, chest=(4, -16, 0), mid=(0.08, 0.32, 0.0),
                    L_foot=(-0.16, 0.26, 14, 30, 0.16), R_foot=(0.24, -0.28, 50, 0, 0))
    top = overhead(lift, yaw=22, th=165, hip=(0.0, -0.02, -0.04), pitch=-8, chest=(2, -22, 0), mid=(0.04, 0.36, -0.06),
                   L_foot=(-0.16, 0.30, 14, 30, 0.20))
    mid_ = G(top, 22, (2, 6, 0), (0.0, 0.28, 0.22), arc(70), hip=(0.0, -0.12, 0.10), pitch=8, R_clav=12.0, L_clav=10.0, face=arc_face(70),
             L_foot=(-0.20, 0.44, 14, 0, 0.04))
    hit = slam(mid_, L_foot=(-0.24, 0.48, 14, 0, 0), R_foot=(0.26, -0.30, 52, 30, 0))
    press = slam(hit, deep=1.4)
    hold = P(press, hip=(press['hip'][0], press['hip'][1] + 0.01, press['hip'][2]))
    heave = G(press, 24, (6, 10, 0), (0.06, -0.18, 0.30), arc(40, 30), hip=(0.02, -0.26, 0.16), pitch=14, face=(0, 0, 1), soft=True)
    return [(0.0, start, None), (0.18, lift, 'io'), (0.32, top, 'o'), (0.40, mid_, 'i'), (0.42, down(mid_), 'l'), (0.44, hit, 'l'), (0.54, press, 'o'), (0.92, hold, 'io'),
            (1.10, heave, 'io'), (1.30, S, 'io')]


# ======================= 副 =======================
def s1_keys(start):
    """肩當：戰鎚を右の腰の後ろへ低く引いて（頭は右の後ろの下）、体を右へ大きく開き、左肩を前へ低く構えて後ろ足で蹴り出す
    （ゲームでは 3 m 突っ込む）。前へ倒れ込むように左肩からぶつかり（0.30 秒）、踏みとどまって構え直す"""
    S = STANCE
    load = G(start, 72, (18, 18, 0), (0.22, -0.34, -0.02), (150, -35), hip=(0.02, -0.32, -0.08), pitch=22, look=(-50, 4), face=(0, 0, 1), soft=True,
             L_clav=-8.0, L_foot=(-0.18, 0.26, 30, 0, 0), R_foot=(0.26, -0.38, 80, 0, 0))
    drive = G(load, 82, (22, 22, 0), (0.24, -0.34, -0.04), (155, -35), hip=(0.0, -0.32, 0.22), pitch=30, look=(-60, 2), face=(0, 0, 1), soft=True,
              L_clav=-14.0, L_foot=(-0.16, 0.52, 30, 30, 0.10), R_foot=(0.24, -0.42, 80, 80, 0.08))
    hit = G(drive, 80, (20, 18, 0), (0.24, -0.34, -0.02), (152, -35), hip=(0.0, -0.34, 0.38), pitch=26, look=(-60, 2), face=(0, 0, 1), soft=True,
            L_clav=-18.0, L_foot=(-0.20, 0.64, 30, 0, 0), R_foot=(0.24, -0.12, 80, 50, 0))
    hold = P(hit, hip=(0.0, -0.33, 0.37))
    rec = G(S, 40, (10, 8, 0), (0.08, -0.24, 0.22), (130, 50), hip=(0.02, -0.18, 0.22), face=(0, 0, 1), soft=True,
            L_foot=(-0.18, 0.44, 16, 0, 0), R_foot=(0.24, -0.14, 52, 0, 0))
    return [(0.0, start, None), (0.12, load, 'io'), (0.22, drive, 'i'), (0.30, hit, 'o'), (0.50, hold, 'io'), (0.70, rec, 'io'), (0.90, S, 'io')]


def s2_keys(start):
    """柄突：戰鎚の頭を右肩の後ろへ倒し、柄頭を相手へ向けて両手で引き、左足を踏み込んで柄頭で鋭く突く（構えた相手をよろめかせる）"""
    S = STANCE
    pull = G(start, 40, (12, 6, 0), (0.10, -0.06, 0.04), (180, 30), hip=(0.02, -0.18, -0.06), pitch=6, look=(0, 4), face=(0, 1, 0), soft=True,
             L_foot=(-0.18, 0.26, 18, 0, 0), R_foot=(0.26, -0.30, 58, 0, 0))
    hit = G(pull, 20, (2, 10, 0), (0.0, -0.10, 0.48), (180, 8), hip=(0.0, -0.24, 0.28), pitch=14, look=(0, 4), face=(0, 1, 0), soft=True,
            L_foot=(-0.20, 0.58, 14, 0, 0), R_foot=(0.24, -0.18, 56, 40, 0))
    ext = G(hit, 18, (0, 12, 0), (0.0, -0.10, 0.52), (180, 6), hip=(0.0, -0.25, 0.30), pitch=15, face=(0, 1, 0), soft=True)
    hold = P(ext, hip=(0.0, -0.24, 0.27))
    rec = G(S, 30, (8, 6, 0), (0.02, -0.22, 0.26), (150, 55), hip=(0.02, -0.16, 0.16), face=(0, 0, 1), soft=True,
            L_foot=(-0.18, 0.40, 16, 0, 0), R_foot=(0.24, -0.16, 52, 0, 0))
    return [(0.0, start, None), (0.12, pull, 'io'), (0.22, hit, 'i'), (0.28, ext, 'o'), (0.42, hold, 'io'), (0.58, rec, 'io'), (0.75, S, 'io')]


def s3_keys(start):
    """掴投：左手を柄から離して相手の首元をつかみ（0.24 秒）、右手の戰鎚を引いて体を開き、相手を持ち上げて右から前の地面へ叩きつける（0.70 秒）。
    左手を柄へ戻して構え直す（相手を運ぶのはゲーム）"""
    S = STANCE
    reach = G(start, 30, (10, 10, 0), None, (150, 60), right=(0.30, -0.24, 0.10), hip=(0.0, -0.22, 0.16), pitch=12, look=(0, 6),
              gmix=0.0, free=free_dir(0, 10, 40, 0.95), face=(0, 0, 1), soft=True, L_clav=6.0,
              L_foot=(-0.20, 0.44, 16, 0, 0), R_foot=(0.24, -0.22, 52, 30, 0))
    grab = G(reach, 30, (10, 10, 0), None, (150, 60), right=(0.30, -0.24, 0.10), hip=(0.0, -0.24, 0.18), pitch=12,
             gmix=0.0, free=free_dir(0, 12, 40, 0.80), face=(0, 0, 1), soft=True, L_clav=8.0)
    lift = G(grab, 10, (-6, -12, 0), None, (150, 60), right=(0.32, -0.20, 0.02), hip=(0.0, -0.18, 0.08), pitch=-8, look=(-10, 20),
             gmix=0.0, free=free_dir(-20, 60, 10, 0.90), face=(0, 0, 1), soft=True, L_clav=20.0,
             L_foot=(-0.20, 0.36, 16, 0, 0), R_foot=(0.24, -0.26, 52, 0, 0))
    over = G(lift, 30, (6, 8, 0), None, (150, 60), right=(0.30, -0.22, 0.06), hip=(0.0, -0.26, 0.14), pitch=14, look=(0, 16),
             gmix=0.0, free=free_dir(-10, 20, 30, 0.95), face=(0, 0, 1), soft=True, L_clav=12.0)
    hit = G(over, 34, (10, 28, 0), None, (150, 60), right=(0.30, -0.24, 0.08), hip=(0.0, -0.46, 0.24), pitch=30, look=(0, 30),
            gmix=0.0, free=free_dir(10, -60, 34, 0.95), face=(0, 0, 1), soft=True, L_clav=-4.0,
            L_foot=(-0.24, 0.48, 16, 0, 0), R_foot=(0.26, -0.24, 54, 30, 0))
    hold = P(hit, hip=(0.0, -0.45, 0.24))
    regrip = G(S, 30, (8, 10, 0), (0.0, -0.24, 0.28), (140, 66), hip=(0.02, -0.24, 0.14), pitch=10, gmix=0.6, free=free_dir(0, -20, 34, 0.8),
               face=(0, 0, 1), soft=True)
    return [(0.0, start, None), (0.14, reach, 'io'), (0.24, grab, 'o'), (0.44, lift, 'io'), (0.58, over, 'i'), (0.70, hit, 'l'), (0.90, hold, 'io'),
            (1.12, regrip, 'io'), (1.35, S, 'io')]


# ======================= 特殊・特式 =======================
def blast_keys():
    """爆炎：戰鎚を右肩へ担ぎ上げ、左足を踏み込んで前の地面へ斜めに叩きつける（0.36 秒。ゲームでは叩いた所が爆ぜる）"""
    S = STANCE
    up = G(S, 44, (12, -10, 0), (0.12, 0.26, -0.04), arc(150, 30), hip=(0.02, -0.10, -0.04), pitch=-4, R_clav=14.0, L_clav=10.0, look=(0, 6),
           face=arc_face(150, 30), L_foot=(-0.16, 0.26, 14, 30, 0.12))
    m = G(up, 24, (4, 8, 0), (0.04, 0.16, 0.26), arc(60, -10), hip=(0.0, -0.20, 0.12), pitch=10, R_clav=10.0, L_clav=8.0, face=arc_face(60, -10),
          L_foot=(-0.20, 0.44, 14, 0, 0.02))
    hit = slam(m, yaw=14, L_foot=(-0.24, 0.48, 14, 0, 0), R_foot=(0.26, -0.24, 54, 40, 0))
    sink = slam(hit, deep=1.0, yaw=14)
    hold = P(sink, hip=(sink['hip'][0], sink['hip'][1] + 0.01, sink['hip'][2]))
    heave = G(sink, 24, (6, 10, 0), (0.06, -0.18, 0.30), arc(40, 30), hip=(0.02, -0.26, 0.16), pitch=14, face=(0, 0, 1), soft=True)
    return [(0.0, S, None), (0.18, up, 'io'), (0.30, m, 'i'), (0.33, down(m, yaw=16), 'l'), (0.36, hit, 'l'), (0.44, sink, 'o'), (0.74, hold, 'io'), (0.92, heave, 'io'), (1.10, S, 'io')]


def crush_keys():
    """焦背・灼背：深く沈んで跳び上がり、宙で戰鎚を頭の上から背中へ振りかぶる（ゲームでは相手を跳び越えて宙で 180° 回る）。
    相手の背中の後ろへ降りながら振り下ろし、背中から押し潰す（0.64 秒）。重く沈み、引き上げて構え直す"""
    S = STANCE
    load = G(S, 30, (8, 22, 0), (0.10, -0.36, 0.06), arc(210, 20), hip=(0.02, -0.40, -0.06), pitch=26, look=(0, 14), face=arc_face(210, 20),
             L_foot=(-0.18, 0.22, 14, 0, 0), R_foot=(0.24, -0.34, 50, 0, 0))
    spring = G(load, 22, (2, 0, 0), (0.06, 0.04, 0.12), arc(260), hip=(0.0, 0.02, 0.14), pitch=6, face=arc_face(260),
               L_foot=(-0.16, 0.24, 14, 50, 0.06), R_foot=(0.22, -0.34, 50, 75, 0.12))
    tuck = overhead(spring, yaw=16, th=150, hip=(0.0, 0.14, 0.04), pitch=-14, chest=(0, -24, 0), mid=(0.02, 0.34, -0.04),
                    L_foot=(-0.12, 0.34, 8, 20, 0.62), R_foot=(0.12, 0.10, 20, 40, 0.58))
    cock = overhead(tuck, yaw=16, th=172, hip=(0.0, 0.12, 0.02), pitch=-16, chest=(0, -28, 0), mid=(0.02, 0.38, -0.08),
                    L_foot=(-0.14, 0.30, 8, 20, 0.50), R_foot=(0.14, -0.02, 20, 40, 0.46))
    top = G(cock, 18, (2, -4, 0), (0.0, 0.36, 0.18), arc(80), hip=(0.0, 0.04, 0.14), pitch=4, R_clav=14.0, L_clav=12.0, face=arc_face(80),
            L_foot=(-0.16, 0.40, 10, 20, 0.20), R_foot=(0.16, -0.06, 30, 40, 0.20))
    hit = slam(top, L_foot=(-0.22, 0.46, 15, 0, 0), R_foot=(0.26, -0.22, 55, 40, 0))
    sink = slam(hit, deep=1.0)
    hold = P(sink, hip=(sink['hip'][0], sink['hip'][1] + 0.01, sink['hip'][2]))
    heave = G(sink, 24, (6, 10, 0), (0.06, -0.18, 0.30), arc(40, 30), hip=(0.02, -0.26, 0.16), pitch=14, face=(0, 0, 1), soft=True)
    return [(0.0, S, None), (0.14, load, 'io'), (0.24, spring, 'i'), (0.36, tuck, 'o'), (0.48, cock, 'io'), (0.58, top, 'i'), (0.61, down(top), 'l'), (0.64, hit, 'l'),
            (0.72, sink, 'o'), (0.95, hold, 'io'), (1.12, heave, 'io'), (1.30, S, 'io')]


def roar_keys():
    """咆焔：戰鎚の頭を右の地面へ突き立てて右手で柄を握ったまま、左手を離して胸を張り、拳を握って天を仰ぎ雄叫びを上げる
    （0.45 秒。ゲームでは体から炎が吹き上がり、まわりを押し返す）。左手を柄へ戻して構え直す"""
    S = STANCE
    plant = G(S, 26, (6, 10, 0), (0.16, -0.30, 0.20), (60, -55), hip=(0.02, -0.24, 0.02), pitch=12, look=(0, 4), face=(0, -1, 0), soft=True,
              L_foot=(-0.24, 0.20, 10, 0, 0), R_foot=(0.28, -0.20, 46, 0, 0))
    load = G(plant, 22, (2, 22, 0), None, (60, -55), right=(0.32, -0.34, 0.20), hip=(0.02, -0.34, 0.0), pitch=22, look=(0, 16),
             gmix=0.0, free=free_dir(-30, -60, 22, 0.85), face=(0, -1, 0), soft=True, L_clav=-6.0,
             L_foot=(-0.26, 0.20, 10, 0, 0), R_foot=(0.30, -0.20, 46, 0, 0))
    roar = G(load, 20, (-4, -18, 0), None, (60, -55), right=(0.36, -0.30, 0.18), hip=(0.02, -0.18, -0.04), pitch=-10, look=(0, 34),
             gmix=0.0, free=free_dir(-60, 40, 16, 0.80), face=(0, -1, 0), soft=True, L_clav=24.0, R_clav=6.0,
             L_foot=(-0.28, 0.20, 10, 0, 0), R_foot=(0.30, -0.20, 46, 0, 0))
    hold = P(roar, hip=(0.02, -0.17, -0.05), look=(0, 36))
    back = G(S, 26, (6, 6, 0), (0.06, -0.26, 0.24), (90, 10), hip=(0.02, -0.18, 0.0), gmix=0.6, free=free_dir(0, -20, 32, 0.8), face=(0, 0, 1), soft=True)
    return [(0.0, S, None), (0.16, plant, 'io'), (0.30, load, 'io'), (0.45, roar, 'i'), (0.55, P(roar, hip=(0.02, -0.16, -0.06)), 'o'), (1.05, hold, 'io'),
            (1.25, back, 'io'), (1.45, S, 'io')]


def run_pose(base, k, yaw, chest, mid, d, hip_u, pitch, face, stride=0.42, **kw):
    """走りの 1 歩（k：0 は右足が前・1 は左足が前）。腕と戰鎚は同じ形のまま、脚だけ大きく前後に運ぶ"""
    rz = stride if k == 0 else -stride
    lz = -rz
    return G(base, yaw, chest, mid, d, hip=(0.0, hip_u, 0.06), pitch=pitch, face=face, soft=True,
             R_foot=(0.14, rz, 8, 0 if rz > 0 else 60, 0.0 if rz > 0 else 0.20),
             L_foot=(-0.14, lz, -4, 0 if lz > 0 else 60, 0.0 if lz > 0 else 0.20), **kw)


def rush_keys():
    """炎走：戰鎚を右肩に担ぎ（頭は肩の後ろ）、左肩を前へ低く構えて突っ走る（ゲームでは 8 m。通った道が燃える）。
    走り抜けた所で踏みとどまり、戰鎚を右下から前へかち上げる（1.00 秒）"""
    S = STANCE
    set_ = G(S, 50, (16, 18, 0), (0.20, 0.02, 0.06), (165, 30), hip=(0.02, -0.30, -0.06), pitch=22, look=(-20, 6), face=(0, 1, 0), soft=True,
             L_clav=-6.0, L_foot=(-0.18, 0.24, 24, 0, 0), R_foot=(0.24, -0.34, 66, 0, 0))
    keys = [(0.0, S, None), (0.10, set_, 'io')]
    for i, t in enumerate((0.18, 0.31, 0.44, 0.57, 0.70, 0.83)):   # 1 歩 0.13 秒（ゲームでは 8 m を約 0.8 秒で走る）
        keys.append((t, run_pose(set_, i % 2, 40, (14, 20, 0), (0.20, 0.02, 0.06), (165, 30), -0.22, 26, (0, 1, 0), look=(-12, 6), L_clav=-8.0), 'l'))
    plant = G(set_, 46, (16, 16, 0), (0.22, -0.40, -0.02), (150, -40), hip=(0.02, -0.36, 0.10), pitch=20, face=(0, 0, 1), soft=True,
              L_foot=(-0.20, 0.40, 20, 0, 0), R_foot=(0.24, -0.22, 60, 30, 0))
    low = G(plant, 30, (8, 12, 0), (0.14, -0.30, 0.26), (70, -50), hip=(0.0, -0.26, 0.18), pitch=16, pole=(0.5, -1, -0.5), face=hd(0, 20),
            L_foot=(-0.20, 0.44, 14, 0, 0), R_foot=(0.24, -0.12, 50, 40, 0))
    hit = G(low, 10, (-4, -6, 0), (0.0, 0.18, 0.38), (0, 30), hip=(0.0, -0.14, 0.24), pitch=-2, pole=(0.3, -1, -0.8), R_clav=12.0, L_clav=10.0,
            look=(0, 12), face=(0, 0.8, 0.6), L_foot=(-0.20, 0.44, 14, 0, 0), R_foot=(0.24, -0.06, 40, 50, 0))
    fol = G(hit, 4, (-6, -12, 0), (0.0, 0.30, 0.26), (0, 62), hip=(0.0, -0.12, 0.22), pitch=-6, pole=(0.3, -1, -0.8), R_clav=16.0, L_clav=14.0,
            face=(0, 0.6, -0.8))
    hold = P(fol, hip=(0.0, -0.13, 0.21))
    return keys + [(0.92, plant, 'io'), (0.965, low, 'i'), (1.00, hit, 'l'), (1.08, fol, 'o'), (1.23, hold, 'io'), (1.48, S, 'io')]


def blast3_keys():
    """大爆炎：前の地面を 3 回続けて叩く。1 打目は右上から斜めに（0.32 秒）、2 打目は引き上げて左上から斜めに（0.72 秒）、
    3 打目は跳び上がって頭の上から真下へ（1.20 秒）。だんだん大きく（ゲームでは爆ぜる輪が広がる）"""
    S = STANCE
    up1 = G(S, 44, (12, -10, 0), (0.12, 0.26, -0.04), arc(150, 30), hip=(0.02, -0.10, -0.04), pitch=-4, R_clav=14.0, L_clav=10.0, face=arc_face(150, 30),
            L_foot=(-0.16, 0.26, 14, 30, 0.10))
    hit1 = slam(up1, yaw=16, L_foot=(-0.22, 0.40, 14, 0, 0))
    up2 = G(hit1, 0, (-12, -10, 0), (-0.14, 0.26, -0.02), arc(150, -30), hip=(0.0, -0.12, 0.10), pitch=-4, R_clav=12.0, L_clav=14.0, face=arc_face(150, -30),
            look=(0, 6), R_foot=(0.24, -0.10, 30, 30, 0.08))
    hit2 = slam(up2, yaw=-6, chest_turn=-6, R_foot=(0.24, 0.10, 20, 0, 0))
    crouch = G(hit2, 20, (4, 24, 0), (0.06, -0.30, 0.24), arc(200, 20), hip=(0.0, -0.44, 0.10), pitch=24, face=arc_face(200, 20),
               L_foot=(-0.20, 0.30, 14, 0, 0), R_foot=(0.24, -0.20, 50, 0, 0))
    jump = overhead(crouch, yaw=18, th=165, hip=(0.0, 0.10, 0.10), pitch=-12, chest=(0, -26, 0), mid=(0.02, 0.38, -0.08),
                    L_foot=(-0.14, 0.30, 10, 30, 0.45), R_foot=(0.16, -0.10, 30, 50, 0.40))
    top = G(jump, 18, (2, -4, 0), (0.0, 0.36, 0.18), arc(80), hip=(0.0, 0.04, 0.14), pitch=4, R_clav=14.0, L_clav=12.0, face=arc_face(80),
            L_foot=(-0.16, 0.38, 10, 20, 0.20), R_foot=(0.16, -0.10, 30, 40, 0.20))
    hit3 = slam(top, L_foot=(-0.24, 0.46, 15, 0, 0), R_foot=(0.26, -0.24, 54, 40, 0))
    sink = slam(hit3, deep=1.0)
    hold = P(sink, hip=(sink['hip'][0], sink['hip'][1] + 0.01, sink['hip'][2]))
    heave = G(sink, 24, (6, 10, 0), (0.06, -0.18, 0.30), arc(40, 30), hip=(0.02, -0.26, 0.16), pitch=14, face=(0, 0, 1), soft=True)
    return [(0.0, S, None), (0.18, up1, 'io'), (0.27, down(up1, yaw=18, th=30), 'i'), (0.32, hit1, 'l'), (0.42, slam(hit1, deep=0.5, yaw=16), 'o'), (0.58, up2, 'io'), (0.67, down(up2, yaw=-4, chest=(-4, 14, 0), th=30), 'i'), (0.72, hit2, 'l'),
            (0.84, crouch, 'io'), (0.96, jump, 'o'), (1.12, top, 'i'), (1.16, down(top), 'l'), (1.20, hit3, 'l'), (1.28, sink, 'o'), (1.55, hold, 'io'), (1.72, heave, 'io'),
            (1.90, S, 'io')]


def pillar_keys():
    """天焔：戰鎚を両手で頭の上へ真っすぐ突き上げ、胸を反らして天を仰ぎ雄叫びを上げる（0.50 秒。ゲームでは天まで届く炎の柱が立つ）。
    掲げたまま炎を浴び、ゆっくり下ろして構え直す"""
    S = STANCE
    low = G(S, 20, (2, 20, 0), (0.0, -0.36, 0.20), (0, -30), hip=(0.0, -0.38, 0.0), pitch=22, look=(0, 14), face=(0, 0, 1), soft=True,
            L_foot=(-0.24, 0.18, 8, 0, 0), R_foot=(0.26, -0.18, 40, 0, 0))
    lift = G(low, 10, (0, -6, 0), (0.0, 0.10, 0.20), (0, 70), hip=(0.0, -0.20, 0.0), pitch=0, R_clav=10.0, L_clav=10.0, look=(0, 20), face=(0, 0, 1), soft=True)
    raise_ = G(lift, 4, (0, -22, 0), (0.0, 0.42, 0.06), (0, 88), hip=(0.0, -0.10, -0.04), pitch=-12, R_clav=22.0, L_clav=22.0, look=(0, 40), face=(0, 0, 1), soft=True,
               L_foot=(-0.26, 0.18, 8, 0, 0), R_foot=(0.26, -0.18, 40, 0, 0))
    hold = P(raise_, hip=(0.0, -0.09, -0.05), look=(0, 42))
    down = G(S, 20, (4, 4, 0), (0.0, -0.04, 0.24), (60, 75), hip=(0.02, -0.16, 0.0), face=(0, 0, 1), soft=True)
    return [(0.0, S, None), (0.22, low, 'io'), (0.38, lift, 'i'), (0.50, raise_, 'o'), (1.10, hold, 'io'), (1.40, down, 'io'), (1.65, S, 'io')]


def hell_keys():
    """焔獄走：戰鎚の頭を右の後ろの地面に引きずりながら突っ走り（ゲームでは 12 m。通った後に炎の壁が立つ）、
    走り抜けた所で踏みとどまって、地面から右下 → 前上へ大きくかち上げる（1.28 秒）"""
    S = STANCE
    drag = G(S, 40, (14, 20, 0), (0.18, -0.34, 0.10), (175, -40), hip=(0.02, -0.30, -0.06), pitch=24, look=(-12, 6), face=(0, -1, 0), soft=True,
             L_foot=(-0.18, 0.24, 20, 0, 0), R_foot=(0.24, -0.34, 60, 0, 0))
    keys = [(0.0, S, None), (0.12, drag, 'io')]
    for i, t in enumerate((0.21, 0.34, 0.47, 0.60, 0.73, 0.86, 0.99, 1.12)):   # 1 歩 0.13 秒（ゲームでは 12 m を約 1.1 秒で走る）
        keys.append((t, run_pose(drag, i % 2, 30, (12, 22, 0), (0.18, -0.34, 0.10), (175, -40), -0.22, 28, (0, -1, 0), stride=0.46, look=(-8, 6)), 'l'))
    plant = G(drag, 44, (16, 18, 0), (0.20, -0.40, 0.08), (175, -40), hip=(0.02, -0.38, 0.10), pitch=22, face=(0, -1, 0), soft=True,
              L_foot=(-0.20, 0.44, 20, 0, 0), R_foot=(0.24, -0.22, 60, 30, 0))
    low = G(plant, 30, (8, 12, 0), (0.14, -0.30, 0.26), (70, -50), hip=(0.0, -0.26, 0.18), pitch=16, pole=(0.5, -1, -0.5), face=hd(0, 20),
            L_foot=(-0.20, 0.44, 14, 0, 0), R_foot=(0.24, -0.12, 50, 40, 0))
    hit = G(low, 6, (-6, -8, 0), (0.0, 0.20, 0.38), (0, 34), hip=(0.0, -0.14, 0.26), pitch=-4, pole=(0.3, -1, -0.8), R_clav=12.0, L_clav=10.0,
            look=(0, 14), face=(0, 0.8, 0.6), L_foot=(-0.20, 0.48, 14, 0, 0), R_foot=(0.24, -0.04, 40, 50, 0))
    fol = G(hit, 0, (-6, -16, 0), (0.0, 0.34, 0.22), (0, 70), hip=(0.0, -0.10, 0.22), pitch=-8, pole=(0.3, -1, -0.8), R_clav=18.0, L_clav=16.0,
            look=(0, 24), face=(0, 0.5, -0.85))
    hold = P(fol, hip=(0.0, -0.11, 0.21))
    return keys + [(1.21, plant, 'io'), (1.245, low, 'i'), (1.28, hit, 'l'), (1.35, fol, 'o'), (1.55, hold, 'io'), (1.82, S, 'io')]


def build(rig, sources=None, info=None):
    """紅焔鎚王の新しい技の動き（ko2_）を作る。返り値：[(ゲームの名前, action, 情報)]"""
    import os
    only = set(filter(None, os.environ.get('KO_ONLY', '').split(',')))   # 作業用：名前を書いた動きだけ作る（撮る・測るのを速く）
    out = []

    def make(name, keys, **kw):
        keys = fix_face(rig, keys)
        if not only or name in only:
            out.append(make_clip(rig, name, lambda t: sample_whip(keys, t, **kw), keys[-1][0]))
        return keys

    def at_(keys, t):
        return sample(keys, t)

    make('ko2_lead', lead_keys())
    k1 = make('ko2_n1', n1_keys())
    k2 = make('ko2_n2', n2_keys(at_(k1, KO_CHAIN['ko2_n1'])), lead=0.02, lag=0.03)
    k3 = make('ko2_n3', n3_keys(at_(k2, KO_CHAIN['ko2_n2'])), lead=0.02, lag=0.03)
    k4 = make('ko2_n4', n4_keys(at_(k3, KO_CHAIN['ko2_n3'])), lead=0.015, lag=0.02)
    make('ko2_n5', n5_keys(norm_yaw(at_(k4, KO_CHAIN['ko2_n4']), 360)))
    kin = make('ko2_h1_in', h1_in_keys())
    C = kin[-1][1]
    if not only or 'ko2_h1_hold' in only:
        out.append(make_clip(rig, 'ko2_h1_hold', lambda t: h1_hold_pose(C, t), 1.0, loop=True))
    ko = make('ko2_h1_out', h1_out_keys())
    kh2 = make('ko2_h2', h2_keys(at_(ko, KO_CHAIN['ko2_h1_out'])), lead=0.015, lag=0.02)
    make('ko2_h3', h3_keys(norm_yaw(at_(kh2, KO_CHAIN['ko2_h2']), 720)))
    ks1 = make('ko2_s1', s1_keys(STANCE))
    ks2 = make('ko2_s2', s2_keys(at_(ks1, KO_CHAIN['ko2_s1'])))
    make('ko2_s3', s3_keys(at_(ks2, KO_CHAIN['ko2_s2'])))
    make('ko2_blast', blast_keys())
    make('ko2_crush', crush_keys())
    make('ko2_roar', roar_keys())
    make('ko2_rush', rush_keys())
    make('ko2_blast3', blast3_keys())
    make('ko2_pillar', pillar_keys())
    make('ko2_hell', hell_keys())
    return out
