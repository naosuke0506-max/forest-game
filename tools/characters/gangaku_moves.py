# 巖嶽槍王（斧槍「穿嶽」・地・重い）の新しい技の動き（2026-12-29。英雄の戰い方の作り直し 7 回目。Blender 4.2。build_character.py から呼ぶ開発用の道具）
#
#   技の名前と形は docs/DESIGN.md の「英雄ごとの技（案）」の巖嶽槍王の表（利用者が「この案で」と決めた）。動きの形は Claude の案。
#   回る技は利用者の決まり（2026-12-29）：その場で回る時は、溜め → 回る瞬間だけ速く（0.15〜0.25 秒で 1 回転）→ 止める
#   今の模型の動き（a1〜a3・heavy・sp_wall）は消さない。新しい動きの名前は gk2_
#
#   持ち方：右手は石突きの側（持ち手の点。石突きから 0.625 m）、左手はその GAP m 前（穂先の側）を握る両手持ち。
#     体を右へ開き、左足・左手が前（槍の構え）。両手の拳の中を柄が通る（右手 auto・左手 grip2。ik_rig.py の auto_grip）
#   体を運ぶ・浮かせる・回すのはゲーム（技の表の jump・leap・art）。この動きの中では、体の向きと手足の形だけを作る
import math
from mathutils import Vector
from ik_rig import *   # noqa: F401,F403

# この模型の腕の長さ（肩から手首）と肩幅の半分（m。Blender で測った）
AR_G, SH_G = 0.545, 0.211
GAP = 0.50      # 左手は右手から柄の上を穂先の側へこの m
MOUNT = 180     # 穿嶽は持ち手の点で柄のまわりに 180° 回して付ける（2026-12-30。利用者の指示「ハルバートの向きが上下逆」）。
#                 構えで斧の大きい刃が下・鉤が上になり、手首を自然な向きのまま刃の向きを決められる（ゲームは character-view.js、動作監督の画面も同じ向きで付ける）


def hd(a, e=0.0):
    """向き：a 度（前 0・右が正）、e 度（上が正）"""
    a, e = math.radians(a), math.radians(e)
    return (math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))


REACH = 0.52    # 肩から持ち手の点まで届くいちばんの遠さ（m。腕 0.545 m と手首から持ち手の点まで。肘が伸びきらない所）


def reach_fit(rc, dn, gap, gmix):
    """両手が届く所へ、持つ所を動かす（胸から見た右手の持ち手の点 rc・柄の向き dn）。
    まず柄の上を滑らせ（柄の線は変えない）、それでも届かなければ両肩の前の方へ寄せる"""
    shR, shL = Vector((SH_G, 0, 0)), Vector((-SH_G, 0, 0))

    def over(r):
        v = max(0.0, (r - shR).length - REACH)
        if gmix > 0.3:
            v += max(0.0, (r + dn * gap - shL).length - REACH)
        return v
    if over(rc) < 1e-4:
        return rc
    best = None
    for i in range(1, 61):
        for sg in (-1, 1):
            r = rc + dn * (sg * 0.01 * i)
            if over(r) < 1e-4:
                best = r
                break
        if best is not None:
            break
    if best is not None:
        return best
    # 柄の上を滑らせても届かない：一番ましな所から、両肩の前（胸の前 0.25 m・肩より 0.15 m 下）へ寄せる
    r = min((rc + dn * (0.01 * i) for i in range(-60, 61)), key=over)
    c = Vector((0.0, -0.15, 0.25)) - dn * (gap / 2)
    for k in range(1, 21):
        q = r.lerp(c, k / 20)
        if over(q) < 1e-4:
            return q
    return c


def hands(mid, d, yt, gap=GAP, pole=(0.6, -1, -0.5), lpole=(-0.7, -1, -0.2), roll=0.0, lroll=0.0, gmix=1.0, free=(-0.35, -0.85, 0.3), right=None):
    """両手持ちの右手と左手：両手の真ん中 mid（m。両肩の真ん中から、胸の向きで 右・上・前）と柄の向き d（胸の向き。穂先の側）。
    yt：胸の向き（度）。右手は真ん中から石突きの側へ gap/2、左手は穂先の側へ gap/2。
    right：真ん中の代わりに右手の持ち手の点を書く（片手で持つ時）。gmix：左手が柄を握る割合（0 は離して free の所＝左肩から・腕の長さの割合・胸の向き）"""
    dn = Vector(d).normalized()
    rc = Vector(right) if right is not None else Vector(mid) - dn * (gap / 2)
    rc = reach_fit(rc, dn, gap, gmix)
    rh = rc - Vector((SH_G, 0, 0))
    R = {'grip': rot_y(tuple(rh / AR_G), yt), 'blade': rot_y(tuple(dn), yt), 'edge': (0, 0, 1),
         'pole': rot_y(pole, yt), 'auto': 1.0, 'roll': roll}
    L = {'hilt': gap, 'grip2': 1.0, 'slide': 1.0, 'roll': lroll, 'pole': rot_y(lpole, yt), 'gmix': gmix, 'free': rot_y(free, yt)}
    return R, L


# 刃がどちらの側を向いてもよい形の axe（柄が立つ・柄の向きに近い）：fix_axe は、手首の回しが小さい方の側に刃を向ける
SOFT_AXES = {(1, 0, 0), (0, 0, 1), (0, 0, -1)}
WRIST = 85.0    # 手首の回しのいちばん大きい角度（度。0 が拳の甲と前腕がまっすぐ）


def G(base, yaw, chest, mid, d, hip=None, pitch=None, gap=GAP, pole=(0.6, -1, -0.5), lpole=(-0.7, -1, -0.2), roll=0.0, lroll=0.0,
      axe=None, gmix=1.0, free=(-0.35, -0.85, 0.3), right=None, **kw):
    """両手持ちの姿勢：腰の向き yaw（度）・胸のひねり chest。mid は胸から見た両手の真ん中（m）、
    d =（方位, 仰角）は柄（穂先の側）の向きを地面の上の向きで（方位：相手の方が 0 度・右が正。仰角：上が正）。
    axe：斧の大きい刃を向けたい向き（地面の上の向き（右, 上, 前））。fix_axe が手首の回し（roll）を決める"""
    yt = yaw + chest[0]
    R, L = hands(mid, hd(d[0] - yt, d[1]), yt, gap, pole, lpole, roll, lroll, gmix, free, right)
    out = P(base, hip_rot=(yaw, base['hip_rot'][1] if pitch is None else pitch, 0), chest=chest, R=R, L=L, **kw)
    out['axe'] = tuple(axe) if axe is not None else None
    out['axe_soft'] = out['axe'] in SOFT_AXES
    if hip:
        out['hip'] = hip
    return out


def free_dir(a, e, yt, k=0.92):
    """左手を離した時の腕の向き：地面の上の向き（a 度・e 度）へ伸ばす（胸の向き yt で書き直す）"""
    return tuple(x * k for x in hd(a - yt, e))


def fix_axe(rig, keys):
    """axe を書いた姿勢の手首の回し（roll）を、斧の大きい刃がその向きになるように決める
    （大きい刃は、そのまま付けると持ち手の点の −X の側、MOUNT 180 で付けると +X の側）。
    axe_soft の姿勢は、刃を逆の側へ向けた方が手首の回しが小さければ、そちらにする。手首の回しは WRIST 度まで。
    前の姿勢の roll から 180° より離れないよう、回しの数をつなぐ"""
    def solve_roll(p, w, roll):
        for _ in range(3):
            p['R'] = dict(p['R'], roll=roll)
            W, H = rig.solve(p)
            q = W['R_Hand'] @ rig.rest_q['R_Hand'] @ rig.sR.to_quaternion()
            z, big = q @ Vector((0, 0, 1)), (q @ Vector((1, 0, 0))) * (1 if MOUNT == 180 else -1)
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
            roll = max(-WRIST, min(WRIST, roll))   # 手首を折らない（投げる・斜めに突く・叩きつける所は、刃が少し横を向く）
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
    """向きの数だけ d 度ずらす（1 回転した後の姿を、同じ向きの小さい数に戻す。姿は変わらない。手の向きは体の向きの座標なのでそのまま）"""
    out = P(Pz, hip_rot=(Pz['hip_rot'][0] + d,) + tuple(Pz['hip_rot'][1:]), look=(Pz['look'][0] + d,) + tuple(Pz['look'][1:]))
    for s in 'RL':
        ft = list(Pz[s + '_foot'])
        ft[2] += d
        out[s + '_foot'] = tuple(ft)
    return out


def spin_at(base, yaw, y0, pivot, hip_u, chest, mid, rel, el, pitch=10, r_lift=0.0, l_lift=0.0, axe_lead=True, look_lead=0.0, gap=GAP):
    """その場で回る姿：体を yaw 度に向け、足と腰を pivot（右 m, 前 m）のまわりに回す（base は y0 の向きの姿）。
    柄は体の向きから rel 度・仰角 el。axe_lead：左へ回る時に斧の刃が先に立つ向き"""
    d = yaw - y0
    phi = yaw + rel
    out = G(base, yaw, chest, mid, (phi, el), pitch=pitch, axe=hd(phi - 90, 0) if axe_lead else None, gap=gap)
    hr, _, hf = rot_y((base['hip'][0] - pivot[0], 0, base['hip'][2] - pivot[1]), d)
    out['hip'] = (pivot[0] + hr, hip_u, pivot[1] + hf)
    for s, lift in (('R', r_lift), ('L', l_lift)):
        ft = list(base[s + '_foot']) + [0, 0, 0]
        rr, _, ff = rot_y((ft[0] - pivot[0], 0, ft[1] - pivot[1]), d)
        out[s + '_foot'] = (pivot[0] + rr, pivot[1] + ff, ft[2] + d, 20 if lift else ft[3], lift)
    out['look'] = (yaw + chest[0] + look_lead, 4)
    return out


# 構え：体を右へ 30° 開き、左足が前・右足が後ろ。右手は右の腰、左手は前で、穂先を相手の胸へ向ける
_B = {
    'hip': (0.02, -0.10, 0.0), 'hip_rot': (30, 6, 0), 'chest': (12, 4, 0), 'look': (0, 2), 'look_k': 0.9,
    'R': {}, 'L': {}, 'R_clav': 0.0, 'L_clav': 0.0,
    'L_foot': (-0.14, 0.26, 18, 0, 0), 'R_foot': (0.24, -0.24, 62, 0, 0),
}
STANCE = G(_B, 30, (12, 4, 0), (-0.02, -0.32, 0.30), (0, 18), axe=(0, -1, 0))

# 次の段へ移れる時刻（kits.js の chain と同じにする）
GK_CHAIN = {'gk2_n1': 0.95, 'gk2_n2': 0.52, 'gk2_n3': 0.46, 'gk2_n4': 0.66, 'gk2_h1_out': 0.55, 'gk2_h2': 0.80, 'gk2_s1': 0.60, 'gk2_s2': 0.52}


# ======================= 飛びかかる構え =======================
def lead_keys():
    """重く跳ぶ：沈んで斧槍を右の腰の低い所へ引き、後ろ足で蹴って、体を前へ倒した宙の姿（左膝を前へ・右脚は後ろへ流す。体を運ぶのはゲーム）"""
    S = STANCE
    crouch = G(S, 34, (10, 14, 0), (0.06, -0.42, 0.20), (4, -6), hip=(0.02, -0.30, -0.06), pitch=22, axe=(0, -1, 0), look=(0, 6),
               L_foot=(-0.16, 0.20, 18, 0, 0), R_foot=(0.24, -0.36, 60, 0, 0))
    push = G(crouch, 30, (8, 12, 0), (0.06, -0.40, 0.24), (2, -4), hip=(0.0, -0.06, 0.20), pitch=26, axe=(0, -1, 0),
             L_foot=(-0.15, 0.20, 18, 40, 0.02), R_foot=(0.22, -0.38, 60, 70, 0.06))
    air = G(push, 26, (6, 10, 0), (0.08, -0.36, 0.28), (0, -2), hip=(0.0, 0.10, 0.12), pitch=22, axe=(0, -1, 0), look=(0, 4),
            L_foot=(-0.12, 0.42, 10, 20, 0.55), R_foot=(0.18, -0.52, 50, 80, 0.45))
    air2 = P(air, hip=(0.0, 0.12, 0.14))
    return [(0.0, S, None), (0.08, crouch, 'io'), (0.14, push, 'i'), (0.26, air, 'o'), (0.42, air2, 'io')]


# ======================= 通常 =======================
def n1_keys():
    """跳穿：深く沈んで石突きを後ろの地面に突き、それを梃子に跳び上がる。宙で斧槍を頭の上へ掲げて穂先を前下へ向け、
    落ちながら全身で突き下ろす（着地と同時に当たり、穂先が地面に刺さる）。引き抜いて構え直す"""
    S = STANCE
    load = G(S, 40, (12, 18, 0), (0.10, -0.45, 0.10), (0, 50), hip=(0.02, -0.34, -0.10), pitch=22, look=(0, 10), axe=(0, 0, 1),
             L_foot=(-0.16, 0.24, 18, 0, 0), R_foot=(0.26, -0.40, 62, 0, 0))
    spring = G(load, 30, (6, 8, 0), (0.06, -0.30, 0.25), (0, 60), hip=(0.0, -0.04, 0.22), pitch=14, axe=(0, 0, 1),
               L_foot=(-0.15, 0.26, 18, 45, 0.04), R_foot=(0.24, -0.42, 62, 75, 0.10))
    rise = G(spring, 20, (0, -8, 0), (0.0, 0.10, 0.20), (0, 50), hip=(0.0, 0.08, 0.15), pitch=0, R_clav=10.0, L_clav=8.0, look=(0, 0), axe=(0, 0, 1),
             L_foot=(-0.14, 0.38, 10, 20, 0.50), R_foot=(0.16, -0.05, 30, 40, 0.42))
    cock = G(rise, 10, (0, -18, 0), (0.0, 0.42, -0.02), (0, -30), hip=(0.0, 0.10, 0.10), pitch=-6, R_clav=18.0, L_clav=16.0, look=(0, 14), axe=(0, 0, -1),
             L_foot=(-0.14, 0.30, 10, 30, 0.55), R_foot=(0.14, 0.02, 20, 50, 0.50))
    strike = G(cock, 24, (4, 26, 0), (0.0, 0.0, 0.50), (0, -62), hip=(0.0, -0.40, 0.34), pitch=30, R_clav=4.0, L_clav=4.0, look=(0, 22), axe=(0, 0, -1),
               L_foot=(-0.18, 0.55, 15, 0, 0), R_foot=(0.26, -0.18, 58, 40, 0))
    sink = G(strike, 24, (4, 28, 0), (0.0, -0.06, 0.50), (0, -64), hip=(0.0, -0.44, 0.36), pitch=32, axe=(0, 0, -1))
    hold = P(sink, hip=(0.0, -0.43, 0.35))
    pull = G(S, 30, (10, 8, 0), (0.0, -0.26, 0.32), (0, 5), hip=(0.02, -0.20, 0.18), pitch=10, axe=(0, -1, 0),
             L_foot=(-0.16, 0.40, 15, 0, 0), R_foot=(0.24, -0.20, 60, 0, 0))
    return [(0.0, S, None), (0.12, load, 'io'), (0.22, spring, 'i'), (0.32, rise, 'o'), (0.44, cock, 'io'), (0.62, strike, 'i'), (0.70, sink, 'o'),
            (0.95, hold, 'io'), (1.10, pull, 'io'), (1.27, S, 'io')]


def n2_keys(start):
    """薙払：引き抜きながら体を右へ巻き、斧槍を右の後ろへ構える。右足を前へ踏み込み、腰から左へ戻して、斧の刃で右から左へ大きく薙ぐ（前 180°）"""
    S = STANCE
    wind = G(start, 70, (24, 6, 0), (0.18, -0.26, 0.10), (110, 8), hip=(0.02, -0.20, 0.10), pitch=8, look=(10, 2), axe=hd(20, 0),
             L_foot=(-0.16, 0.40, 30, 0, 0), R_foot=(0.26, -0.22, 75, 0, 0))
    m1 = G(wind, 40, (10, 8, 0), (0.12, -0.28, 0.22), (60, 4), hip=(0.0, -0.22, 0.18), pitch=10, axe=hd(-30, 0), R_foot=(0.24, -0.02, 50, 10, 0))
    hit = G(wind, 0, (-14, 10, 0), (0.0, -0.28, 0.36), (0, 2), hip=(0.0, -0.24, 0.30), pitch=12, look=(0, 4), axe=hd(-90, 0),
            L_foot=(-0.18, 0.44, 10, 0, 0), R_foot=(0.22, 0.10, 20, 20, 0))
    m2 = G(hit, -30, (-22, 8, 0), (-0.10, -0.28, 0.28), (-60, 2), hip=(0.0, -0.24, 0.30), axe=hd(-150, 0))
    follow = G(hit, -45, (-26, 8, 0), (-0.18, -0.30, 0.16), (-105, 0), hip=(0.0, -0.23, 0.28), look=(-6, 4), axe=hd(165, 0))
    hold = P(follow, hip=(0.0, -0.22, 0.27))
    rec = G(S, 20, (6, 6, 0), (-0.05, -0.30, 0.30), (-20, 12), hip=(0.02, -0.14, 0.12), axe=(0, -1, 0),
            L_foot=(-0.15, 0.32, 18, 0, 0), R_foot=(0.24, -0.12, 60, 0, 0))
    return [(0.0, start, None), (0.14, wind, 'io'), (0.20, m1, 'i'), (0.26, hit, 'l'), (0.31, m2, 'l'), (0.37, follow, 'o'), (0.52, hold, 'io'),
            (0.68, rec, 'io'), (0.85, S, 'io')]


def n3_keys(start):
    """返突：薙いだ斧槍を前へ返しながら右の腰へ引き、後ろ足で蹴って左足を大きく踏み出し、両手でまっすぐ突く（遠くまで届く）"""
    S = STANCE
    back = G(start, 40, (10, 4, 0), (0.0, -0.30, 0.20), (-50, 8), hip=(0.0, -0.20, 0.10), axe=(0, -1, 0))
    pull = G(start, 48, (14, 2, 0), (0.10, -0.30, 0.02), (0, 10), hip=(0.0, -0.18, -0.04), pitch=4, look=(0, 2), axe=(0, -1, 0),
             L_foot=(-0.16, 0.30, 20, 0, 0), R_foot=(0.24, -0.30, 65, 0, 0))
    thrust = G(pull, 14, (0, 10, 0), (-0.06, -0.20, 0.66), (0, 4), hip=(0.0, -0.22, 0.46), pitch=14, look=(0, 4), axe=(0, -1, 0),
               L_foot=(-0.18, 0.80, 12, 0, 0), R_foot=(0.24, -0.16, 62, 40, 0))
    extend = G(thrust, 12, (0, 12, 0), (-0.06, -0.20, 0.72), (0, 3), hip=(0.0, -0.23, 0.50), pitch=15, axe=(0, -1, 0))
    hold = P(extend, hip=(0.0, -0.22, 0.48))
    rec = G(S, 26, (10, 6, 0), (-0.03, -0.30, 0.34), (0, 14), hip=(0.02, -0.14, 0.22), axe=(0, -1, 0), L_foot=(-0.16, 0.50, 15, 0, 0), R_foot=(0.24, -0.20, 60, 0, 0))
    return [(0.0, start, None), (0.07, back, 'io'), (0.13, pull, 'io'), (0.24, thrust, 'i'), (0.30, extend, 'o'), (0.46, hold, 'io'),
            (0.60, rec, 'io'), (0.75, S, 'io')]


def n4_keys(start):
    """車輪：突いた所から体を右へ巻いて溜め（斧槍は右の後ろ）、左足のつま先を軸に左へ一気に 1 回転（0.23 秒）。
    斧槍は胸の高さで右前へ伸ばしたまま体に付いて回り、まわり全部を払う。止めて構え直す"""
    S = STANCE
    y0 = 30
    base = P(S, hip=(0.02, -0.18, 0.0))
    pivot = (S['L_foot'][0], S['L_foot'][1])
    wind = spin_at(base, 75, y0, pivot, -0.20, (22, 8, 0), (0.22, -0.24, 0.10), 48, 2, pitch=10)
    keys = [(0.0, start, None), (0.16, wind, 'io')]
    y_end = 75 - 380
    n = 8
    for i in range(1, n + 1):
        y = 75 + (y_end - 75) * i / n
        keys.append((0.20 + 0.24 * i / n, spin_at(base, y, y0, pivot, -0.22, (6, 8, 0), (0.24, -0.22, 0.26), 50, 0, pitch=10,
                                                     r_lift=0.0 if i in (4, n) else 0.08), 'i' if i == 1 else 'l'))
    # 回りきった勢いで、斧槍は体の前を左へ抜ける（止め）
    stop = spin_at(base, y_end - 12, y0, pivot, -0.24, (-18, 10, 0), (-0.12, -0.28, 0.26), -55, 0, pitch=12)
    keys.append((0.52, stop, 'o'))
    hold = P(stop, hip=(stop['hip'][0], -0.22, stop['hip'][2]))
    keys.append((0.66, hold, 'io'))
    keys.append((0.95, norm_yaw(S, -360), 'io'))
    return keys


def n5_keys(start):
    """地穿：斧槍を頭の上へ持ち上げて穂先を真下へ向け（左膝を上げる）、左足で地を踏みしめながら、前の地面へ深く突き立てる
    （ゲームでは前へ岩の槍が走る）。突き立てたまま構え、引き抜いて立つ"""
    S = STANCE
    raise_ = G(start, 20, (0, -10, 0), (0.0, 0.40, 0.22), (0, -78), hip=(0.0, -0.04, 0.08), pitch=-4, R_clav=16.0, L_clav=14.0, look=(0, 10), axe=(1, 0, 0),
               L_foot=(-0.14, 0.30, 15, 30, 0.12), R_foot=(0.24, -0.24, 60, 0, 0))
    stab = G(raise_, 22, (4, 22, 0), (0.0, 0.0, 0.42), (0, -66), hip=(0.0, -0.38, 0.24), pitch=24, R_clav=2.0, L_clav=2.0, look=(0, 22), axe=(1, 0, 0),
             L_foot=(-0.18, 0.52, 15, 0, 0), R_foot=(0.26, -0.26, 60, 30, 0))
    settle = G(stab, 22, (4, 24, 0), (0.0, -0.04, 0.42), (0, -67), hip=(0.0, -0.42, 0.26), pitch=26, axe=(1, 0, 0))
    hold = P(settle, hip=(0.0, -0.41, 0.25))
    pull = G(S, 28, (8, 6, 0), (0.0, -0.20, 0.34), (0, 30), hip=(0.02, -0.18, 0.16), axe=(0, -1, 0), L_foot=(-0.16, 0.42, 15, 0, 0))
    return [(0.0, start, None), (0.18, raise_, 'io'), (0.34, stab, 'i'), (0.42, settle, 'o'), (0.78, hold, 'io'), (0.98, pull, 'io'), (1.15, S, 'io')]


# ======================= 強 =======================
def h1_charge_pose():
    """岩突の溜め：低く沈み、斧槍を右の腰へ引いて穂先を前へまっすぐ（ゲームでは体が岩で包まれる）"""
    return G(STANCE, 40, (12, 16, 0), (0.12, -0.36, 0.02), (0, 4), hip=(0.02, -0.34, -0.12), pitch=20, look=(0, 8), axe=(0, -1, 0),
             L_foot=(-0.18, 0.34, 18, 0, 0), R_foot=(0.26, -0.46, 65, 0, 0))


def h1_in_keys():
    return [(0.0, STANCE, None), (0.30, h1_charge_pose(), 'io')]


def h1_hold_pose(C, t):
    """溜め（繰り返す 1 秒）：斧槍が細かく震え、息で上下する（C は刃の向きを決めた後の溜めの姿）"""
    tr = 0.006 * math.sin(2 * math.pi * 9 * t) + 0.004 * math.sin(2 * math.pi * 14 * t + 0.7)
    br = 0.010 * math.sin(2 * math.pi * t)
    g = C['R']['grip']
    return P(C, hip=(C['hip'][0], C['hip'][1] + br, C['hip'][2]), R={'grip': (g[0] + tr, g[1] + tr * 0.4, g[2] - tr * 0.3)})


def h1_out_keys():
    """岩突を放つ：後ろ足で蹴って前へ突進し（ゲームでは 5 m）、走りながら両手でまっすぐ突き込む。踏みとどまって構え直す"""
    S = STANCE
    C = h1_charge_pose()
    push = G(C, 30, (6, 18, 0), (0.10, -0.34, 0.06), (0, 4), hip=(0.0, -0.26, 0.12), pitch=26, axe=(0, -1, 0),
             L_foot=(-0.18, 0.34, 18, 30, 0.02), R_foot=(0.24, -0.50, 65, 80, 0.08))
    rush = G(push, 24, (4, 16, 0), (0.08, -0.32, 0.12), (0, 4), hip=(0.0, -0.18, 0.18), pitch=28, axe=(0, -1, 0),
             L_foot=(-0.14, 0.55, 12, 20, 0.25), R_foot=(0.20, -0.40, 55, 60, 0.10))
    thrust = G(rush, 12, (0, 14, 0), (-0.06, -0.20, 0.70), (0, 2), hip=(0.0, -0.24, 0.40), pitch=20, axe=(0, -1, 0),
               L_foot=(-0.18, 0.80, 12, 0, 0), R_foot=(0.24, -0.20, 62, 50, 0.04))
    drive = G(thrust, 12, (0, 16, 0), (-0.06, -0.20, 0.76), (0, 2), hip=(0.0, -0.26, 0.46), pitch=22, axe=(0, -1, 0))
    hold = P(drive, hip=(0.0, -0.25, 0.45))
    rec = G(S, 26, (10, 6, 0), (-0.03, -0.30, 0.34), (0, 14), hip=(0.02, -0.14, 0.22), axe=(0, -1, 0), L_foot=(-0.16, 0.50, 15, 0, 0))
    return [(0.0, C, None), (0.06, push, 'i'), (0.16, rush, 'l'), (0.26, thrust, 'i'), (0.34, drive, 'o'), (0.55, hold, 'io'), (0.75, rec, 'io'),
            (0.95, S, 'io')]


def h2_keys(start):
    """大薙：体を右へ深く巻き、斧槍を右の後ろの低い所へ溜め（0.26 秒）、左足を軸に左へ一気に 1 回転（0.22 秒）して、
    腕を伸ばしきった斧槍で腰の高さのまわりを薙ぎ払う。勢いのまま斧槍を前へ回して構え直す"""
    S = STANCE
    y0 = 30
    base = P(S, hip=(0.02, -0.26, 0.0))
    pivot = (S['L_foot'][0], S['L_foot'][1])
    wind = spin_at(base, 80, y0, pivot, -0.30, (24, 12, 0), (0.30, -0.36, 0.05), 70, -10, pitch=14)
    keys = [(0.0, start, None), (0.12, P(wind, hip=(wind['hip'][0], -0.24, wind['hip'][2])), 'io'), (0.26, wind, 'io')]
    y_end = 80 - 360
    n = 8
    for i in range(1, n + 1):
        y = 80 + (y_end - 80) * i / n
        k = i / n
        # 回りながら腕も前へ振り抜く（斧槍は体より少し先へ行く）
        keys.append((0.30 + 0.22 * k, spin_at(base, y, y0, pivot, -0.32, (10 - 12 * k, 12, 0), (0.32 - 0.20 * k, -0.34, 0.12 + 0.08 * k), 70 - 55 * k, -8, pitch=14,
                                                 r_lift=0.0 if i in (4, n) else 0.10), 'i' if i == 1 else 'l'))
    # 勢いのまま、斧槍は体の前を左へ抜けて止まる
    dec = spin_at(base, y_end - 18, y0, pivot, -0.30, (-14, 12, 0), (-0.08, -0.32, 0.24), -30, -4, pitch=14)
    keys.append((0.60, dec, 'o'))
    low = P(dec, hip=(dec['hip'][0], -0.28, dec['hip'][2]))
    keys.append((0.80, low, 'io'))
    keys.append((1.10, norm_yaw(S, -360), 'io'))
    return keys


def h3_keys(start):
    """千岩：斧槍を縦に（穂先を上）両手で頭の高さへ持ち上げて小さく跳び、着地と同時に石突きを足もとの地面へ叩きつける
    （ゲームではまわりから岩の槍が立つ）。叩きつけた斧槍を握ったまま構え、構え直す"""
    S = STANCE
    up = G(start, 20, (0, -12, 0), (0.0, 0.12, 0.24), (0, 84), hip=(0.0, 0.06, 0.06), pitch=-4, R_clav=12.0, L_clav=10.0, look=(0, 6),
           L_foot=(-0.16, 0.28, 15, 30, 0.18), R_foot=(0.22, -0.10, 50, 40, 0.16), axe=(1, 0, 0))
    slam = G(up, 24, (4, 20, 0), (0.0, -0.18, 0.32), (0, 82), hip=(0.0, -0.44, 0.10), pitch=22, R_clav=2.0, L_clav=2.0, look=(0, 16), axe=(1, 0, 0),
             L_foot=(-0.26, 0.30, 25, 0, 0), R_foot=(0.28, -0.24, 60, 0, 0))
    settle = G(slam, 24, (4, 22, 0), (0.0, -0.21, 0.32), (0, 82), hip=(0.0, -0.47, 0.10), pitch=24, axe=(1, 0, 0))
    hold = P(settle, hip=(0.0, -0.46, 0.10))
    rec = G(S, 28, (10, 6, 0), (0.0, -0.22, 0.30), (0, 40), hip=(0.02, -0.18, 0.06), axe=(0, -1, 0))
    return [(0.0, start, None), (0.20, up, 'io'), (0.40, slam, 'i'), (0.48, settle, 'o'), (0.80, hold, 'io'), (0.98, rec, 'io'), (1.15, S, 'io')]


# ======================= 副 =======================
def s1_keys(start):
    """石突：振り向かずに後ろを見て、両手で斧槍を後ろへ引き、石突きで真後ろを突く。返す勢いで斧槍を右へ回し、前を右から左へ払う"""
    S = STANCE
    load = G(start, 34, (14, 2, 0), (0.0, -0.28, 0.42), (0, 10), hip=(0.02, -0.12, 0.04), look=(70, 0), axe=(0, -1, 0))
    back = G(load, 20, (10, -2, 0), (0.30, -0.30, -0.10), (0, 6), hip=(0.02, -0.16, -0.14), look=(90, 0), axe=(0, -1, 0),
             L_foot=(-0.14, 0.30, 18, 0, 0), R_foot=(0.26, -0.40, 65, 0, 0))
    turn = G(back, 50, (20, 4, 0), (0.20, -0.28, 0.26), (70, 6), hip=(0.0, -0.18, 0.02), look=(10, 2), axe=hd(-20, 0))
    hit = G(turn, 0, (-14, 8, 0), (0.0, -0.28, 0.34), (0, 2), hip=(0.0, -0.20, 0.20), look=(0, 4), axe=hd(-90, 0),
            R_foot=(0.24, -0.10, 40, 10, 0))
    follow = G(hit, -30, (-20, 8, 0), (-0.12, -0.28, 0.24), (-80, 0), hip=(0.0, -0.20, 0.20), axe=hd(-170, 0))
    hold = P(follow, hip=(0.0, -0.19, 0.19))
    return [(0.0, start, None), (0.10, load, 'io'), (0.22, back, 'i'), (0.30, P(back, hip=(0.02, -0.17, -0.16)), 'o'), (0.36, turn, 'io'),
            (0.44, hit, 'i'), (0.50, follow, 'o'), (0.60, hold, 'io'), (0.85, S, 'io')]


def s2_keys(start):
    """柄打：斧槍を体の左で縦に回す（穂先を上 → 後ろ → 下）。穂先が後ろへ下がるのと入れ替わりに、石突きが前の低い所から顎の高さへ
    かち上がる（当たると浮かせる）。回した勢いのまま穂先を前へ戻して構え直す"""
    S = STANCE
    up = G(start, 14, (4, 2, 0), (-0.10, -0.10, 0.25), (0, 72), hip=(0.0, -0.12, 0.06), axe=(1, 0, 0))
    over = G(up, 10, (2, 0, 0), (-0.18, -0.05, 0.20), (180, 60), hip=(0.0, -0.16, 0.08), axe=(1, 0, 0))
    low = G(over, 6, (0, 10, 0), (-0.18, -0.30, 0.24), (180, 10), hip=(0.0, -0.28, 0.20), pitch=14, axe=(1, 0, 0), look=(0, 6),
            L_foot=(-0.16, 0.50, 12, 0, 0), R_foot=(0.24, -0.20, 55, 30, 0))
    hit = G(low, 4, (0, -6, 0), (-0.14, -0.06, 0.30), (180, -40), hip=(0.0, -0.12, 0.30), pitch=-4, R_clav=8.0, L_clav=8.0, axe=(1, 0, 0), look=(0, 8),
            R_foot=(0.22, -0.10, 50, 40, 0.02))
    follow = G(hit, 4, (0, -10, 0), (-0.12, 0.14, 0.36), (180, -78), hip=(0.0, -0.06, 0.30), pitch=-6, R_clav=16.0, L_clav=14.0, axe=(1, 0, 0))
    down = G(follow, 8, (2, -6, 0), (-0.12, 0.10, 0.36), (0, -84), hip=(0.0, -0.08, 0.28), axe=(1, 0, 0))
    fwd = G(down, 20, (8, 2, 0), (-0.06, 0.04, 0.30), (0, -25), hip=(0.0, -0.12, 0.24), axe=(0, -1, 0))
    return [(0.0, start, None), (0.08, up, 'io'), (0.15, over, 'l'), (0.21, low, 'io'), (0.27, hit, 'i'), (0.34, follow, 'o'), (0.43, down, 'io'),
            (0.54, fwd, 'io'), (0.80, S, 'io')]


def vault_keys(S):
    """斧槍を支えに跳ぶ（棒跳・越背）：前の地面に穂先を突いて踏み切り、両腕を伸ばして体を柄の上へ持ち上げ、両脚をそろえて前へ振り出す"""
    plant = G(S, 16, (0, 10, 0), (0.0, -0.02, 0.38), (0, -52), hip=(0.0, -0.24, 0.12), pitch=16, look=(0, 8), axe=(1, 0, 0),
              L_foot=(-0.14, 0.40, 10, 0, 0), R_foot=(0.22, -0.28, 45, 50, 0.02))
    take = G(plant, 10, (0, 4, 0), (0.0, -0.20, 0.30), (0, -68), hip=(0.0, -0.02, 0.20), pitch=6, axe=(1, 0, 0),
             L_foot=(-0.12, 0.30, 10, 40, 0.06), R_foot=(0.18, -0.10, 30, 60, 0.20))
    over = G(take, 6, (0, -6, 0), (0.0, -0.40, 0.38), (0, -88), hip=(0.0, 0.0, 0.02), pitch=-12, look=(0, 10), axe=(1, 0, 0),
             L_foot=(-0.10, 0.45, 5, 10, 0.55), R_foot=(0.10, 0.40, 5, 10, 0.50))
    return plant, take, over


def s3_keys(start):
    """棒跳：前の地面に穂先を突いて踏み切り、柄の上へ体を持ち上げて両脚を前へ振り出す。宙で斧槍を抜いて右へ掲げ、
    両足をそろえて相手を踏みつける（よろめいた相手を倒す）。着地して構え直す"""
    S = STANCE
    plant, take, over = vault_keys(start)
    side = G(over, 14, (4, -6, 0), (0.12, -0.30, 0.08), (90, -30), hip=(0.0, 0.02, 0.0), pitch=-8, axe=(0, -1, 0),
             L_foot=(-0.10, 0.48, 5, 0, 0.58), R_foot=(0.10, 0.46, 5, 0, 0.56))
    lift = G(side, 20, (6, -6, 0), (0.15, -0.10, 0.05), (140, 55), hip=(0.0, 0.04, 0.0), pitch=-6, axe=(0, -1, 0),
             L_foot=(-0.10, 0.50, 5, 0, 0.60), R_foot=(0.10, 0.48, 5, 0, 0.58))
    stomp = G(lift, 16, (4, -10, 0), (0.15, -0.05, 0.0), (150, 60), hip=(0.0, 0.0, -0.12), pitch=-14, axe=(0, -1, 0), look=(0, 14),
              L_foot=(-0.12, 0.62, 5, -20, 0.36), R_foot=(0.12, 0.62, 5, -20, 0.36))
    land = G(stomp, 26, (8, 14, 0), (0.10, -0.30, 0.20), (60, 20), hip=(0.0, -0.36, 0.30), pitch=16, axe=(0, -1, 0), look=(0, 8),
             L_foot=(-0.16, 0.42, 12, 0, 0), R_foot=(0.18, 0.18, 30, 0, 0))
    hold = P(land, hip=(0.0, -0.34, 0.29))
    rec = G(S, 28, (10, 6, 0), (-0.02, -0.30, 0.32), (10, 16), hip=(0.02, -0.14, 0.18), axe=(0, -1, 0), L_foot=(-0.15, 0.40, 15, 0, 0), R_foot=(0.22, -0.12, 58, 0, 0))
    return [(0.0, start, None), (0.12, plant, 'io'), (0.24, take, 'i'), (0.36, over, 'o'), (0.41, side, 'l'), (0.48, lift, 'o'), (0.60, stomp, 'i'),
            (0.68, land, 'o'), (0.85, hold, 'io'), (1.02, rec, 'io'), (1.20, S, 'io')]


# ======================= 特殊・特式 =======================
def crack_keys():
    """地走：斧槍を返して穂先を右肩の上へ（石突きが前下）、左膝を上げ、踏みしめると同時に石突きで前の地面を突く（ゲームでは前へ地割れが走る）"""
    S = STANCE
    flip = G(S, 24, (6, -8, 0), (0.05, 0.0, 0.22), (160, 55), hip=(0.0, -0.08, 0.0), R_clav=10.0, look=(0, 4), axe=(1, 0, 0),
             L_foot=(-0.14, 0.30, 15, 30, 0.14))
    strike = G(flip, 22, (2, 22, 0), (0.0, -0.32, 0.40), (175, 52), hip=(0.0, -0.40, 0.20), pitch=24, look=(0, 22), axe=(1, 0, 0),
               L_foot=(-0.18, 0.50, 15, 0, 0), R_foot=(0.26, -0.26, 60, 30, 0))
    settle = G(strike, 22, (2, 24, 0), (0.0, -0.35, 0.40), (175, 52), hip=(0.0, -0.43, 0.21), pitch=26, axe=(1, 0, 0))
    hold = P(settle, hip=(0.0, -0.42, 0.21))
    top = G(S, 26, (8, 0, 0), (0.0, -0.05, 0.26), (90, 80), hip=(0.02, -0.16, 0.12), axe=(1, 0, 0), L_foot=(-0.16, 0.40, 15, 0, 0))
    return [(0.0, S, None), (0.18, flip, 'io'), (0.34, strike, 'i'), (0.42, settle, 'o'), (0.70, hold, 'io'), (0.84, top, 'io'), (1.00, S, 'io')]


def vault_back_keys():
    """越背（越嶽背も同じ動き）：前の地面に穂先を突いて相手を跳び越え（ゲームでは宙で体が 180° 回る）、柄を引き抜いて右の腰へ取り、
    着地と同時に相手の背中へ両手で突き込む"""
    S = STANCE
    plant, take, over = vault_keys(S)
    over = P(over, L_foot=(-0.10, 0.30, 5, 20, 0.62), R_foot=(0.10, 0.26, 5, 20, 0.58))
    swing = G(over, 14, (4, -4, 0), (0.06, -0.30, 0.34), (15, -35), hip=(0.0, 0.02, 0.02), pitch=-6, axe=(0, -1, 0),
              L_foot=(-0.10, 0.30, 5, 20, 0.62), R_foot=(0.10, 0.26, 5, 20, 0.58))
    ready = G(swing, 30, (10, 4, 0), (0.12, -0.32, 0.06), (0, -4), hip=(0.0, 0.0, 0.02), pitch=6, axe=(0, -1, 0),
              L_foot=(-0.12, 0.34, 10, 10, 0.45), R_foot=(0.16, -0.10, 40, 20, 0.40))
    thrust = G(ready, 14, (0, 10, 0), (-0.06, -0.22, 0.62), (0, -6), hip=(0.0, -0.30, 0.36), pitch=16, axe=(0, -1, 0), look=(0, 6),
               L_foot=(-0.18, 0.62, 12, 0, 0), R_foot=(0.24, -0.16, 60, 40, 0))
    drive = G(thrust, 12, (0, 12, 0), (-0.06, -0.22, 0.68), (0, -6), hip=(0.0, -0.32, 0.40), pitch=17, axe=(0, -1, 0))
    hold = P(drive, hip=(0.0, -0.31, 0.39))
    rec = G(S, 26, (10, 6, 0), (-0.03, -0.30, 0.34), (0, 14), hip=(0.02, -0.14, 0.22), axe=(0, -1, 0), L_foot=(-0.16, 0.50, 15, 0, 0))
    return [(0.0, S, None), (0.12, plant, 'io'), (0.22, take, 'i'), (0.34, over, 'o'), (0.42, swing, 'io'), (0.52, ready, 'io'), (0.62, thrust, 'i'),
            (0.70, drive, 'o'), (0.85, hold, 'io'), (1.05, rec, 'io'), (1.25, S, 'io')]


def wall_keys():
    """岩壁：後ろへ跳び退いて低く構え、穂先で前の地面をすくい上げるように斧槍を高く振り上げる（ゲームでは前に岩の壁が立つ）"""
    S = STANCE
    hop = G(S, 30, (10, 0, 0), (0.0, -0.20, 0.24), (0, 30), hip=(0.02, 0.0, -0.10), pitch=-2, axe=(0, -1, 0),
            L_foot=(-0.14, 0.20, 18, 30, 0.10), R_foot=(0.24, -0.30, 62, 40, 0.12))
    land = G(S, 26, (8, 22, 0), (0.0, -0.40, 0.40), (0, -32), hip=(0.02, -0.40, -0.05), pitch=24, axe=(0, -1, 0), look=(0, 10),
             L_foot=(-0.18, 0.30, 18, 0, 0), R_foot=(0.26, -0.36, 60, 0, 0))
    scoop = G(land, 20, (0, -12, 0), (0.0, 0.25, 0.28), (0, 62), hip=(0.0, -0.08, 0.10), pitch=-6, R_clav=14.0, L_clav=12.0, look=(0, 14), axe=(0, -1, 0),
              L_foot=(-0.18, 0.36, 18, 0, 0), R_foot=(0.26, -0.30, 60, 20, 0))
    high = G(scoop, 20, (0, -14, 0), (0.0, 0.32, 0.24), (0, 70), hip=(0.0, -0.06, 0.08), pitch=-8, axe=(0, -1, 0))
    hold = P(high, hip=(0.0, -0.07, 0.08))
    return [(0.0, S, None), (0.10, hop, 'o'), (0.24, land, 'io'), (0.42, scoop, 'i'), (0.50, high, 'o'), (0.80, hold, 'io'), (1.05, S, 'io')]


def throw_poses(S, up=0.0):
    """投げる姿：左手を離して相手へ向け、右手で斧槍を肩の上へ担ぐ（穂先は前）・引き絞る・投げる・投げ終わり。up：上へ投げる角度"""
    aim = G(S, 60, (20, -6 - up * 0.2, 0), None, (0, 8 + up), right=(0.30, 0.12, -0.28), pitch=2 - up * 0.1, hip=(0.02, -0.12, -0.06), look=(0, 2 + up * 0.3),
            gmix=0.0, free=free_dir(0, 8 + up * 0.5, 80), R_clav=10.0, axe=(0, -1, 0),
            L_foot=(-0.16, 0.20, 18, 0, 0), R_foot=(0.24, -0.30, 70, 0, 0))
    load = G(aim, 70, (24, -10 - up * 0.25, 0), None, (0, 10 + up), right=(0.34, 0.16, -0.42), hip=(0.02, -0.14, -0.10), pitch=-2 - up * 0.15,
             gmix=0.0, free=free_dir(0, 10 + up * 0.5, 94), R_clav=14.0, axe=(0, -1, 0), L_foot=(-0.18, 0.50, 15, 0, 0))
    rel = G(load, -10, (-12, 12 - up * 0.2, 0), None, (0, 6 + up), right=(0.05, 0.08 + up * 0.006, 0.50), hip=(0.0, -0.18, 0.24), pitch=14 - up * 0.2,
            gmix=0.0, free=free_dir(-60, -30, -22), R_clav=6.0, axe=(0, -1, 0), L_foot=(-0.18, 0.55, 12, 0, 0), R_foot=(0.24, -0.22, 50, 40, 0))
    fol = G(rel, -24, (-18, 16, 0), None, (-10, -10 + up * 0.5), right=(-0.10, -0.20, 0.45), hip=(0.0, -0.20, 0.26), pitch=16,
            gmix=0.0, free=free_dir(-80, -40, -42), axe=(0, -1, 0))
    return aim, load, rel, fol


def throw_keys():
    """投槍：左手を離して相手へ向け、右手で斧槍を肩の上へ担いで引き絞り、左足を踏み出して投げる（0.38 秒で手を離す。飛ばすのはゲーム）。
    投げた後は、両手を前へ出して岩の鎖を握る構えで待つ（gk2_pull で手もとへ引き戻す）"""
    S = STANCE
    aim, load, rel, fol = throw_poses(S)
    ready = G(fol, 34, (10, 6, 0), (0.0, -0.20, 0.40), (0, 8), hip=(0.02, -0.18, 0.16), pitch=10, gmix=0.0, free=free_dir(0, 4, 44), axe=(0, -1, 0),
              L_foot=(-0.18, 0.45, 15, 0, 0), R_foot=(0.24, -0.20, 62, 0, 0))
    return [(0.0, S, None), (0.16, aim, 'io'), (0.28, load, 'io'), (0.38, rel, 'i'), (0.46, fol, 'o'), (0.66, ready, 'io'), (0.90, ready, 'io')]


def pull_keys():
    """投槍の引き戻し：岩の鎖を両手で握って腰を落とし、体ごと後ろへ引く。戻ってきた斧槍を右手で受け止め（0.40 秒）、左手を添えて構え直す"""
    S = STANCE
    *_, fol = throw_poses(S)
    ready = G(fol, 34, (10, 6, 0), (0.0, -0.20, 0.40), (0, 8), hip=(0.02, -0.18, 0.16), pitch=10, gmix=0.0, free=free_dir(0, 4, 44), axe=(0, -1, 0),
              L_foot=(-0.18, 0.45, 15, 0, 0), R_foot=(0.24, -0.20, 62, 0, 0))
    haul = G(ready, 50, (18, -8, 0), (0.12, -0.30, 0.0), (0, 10), hip=(0.02, -0.30, -0.18), pitch=-10, gmix=0.0, free=free_dir(0, 0, 68, 0.75), axe=(0, -1, 0),
             look=(0, 2), L_foot=(-0.18, 0.40, 15, 0, 0), R_foot=(0.26, -0.40, 65, 0, 0))
    catch = G(haul, 40, (14, 6, 0), (0.06, -0.30, 0.22), (0, 12), hip=(0.02, -0.26, -0.06), pitch=8, gmix=0.6, free=free_dir(0, 0, 54, 0.75), axe=(0, -1, 0))
    grip = G(catch, 32, (12, 5, 0), (0.0, -0.31, 0.28), (0, 16), hip=(0.02, -0.16, -0.02), axe=(0, -1, 0))
    return [(0.0, ready, None), (0.16, haul, 'io'), (0.32, P(haul, hip=(0.02, -0.31, -0.20)), 'io'), (0.40, catch, 'o'), (0.54, grip, 'io'), (0.75, S, 'io')]


def quake_keys():
    """大地割：沈んで跳び上がり、宙で斧槍を頭の上から背中へ大きく振りかぶる。頭の上を回して、着地と同時に斧の刃を前の地面へ叩きつける
    （ゲームではまわり全部へ地割れが走る）"""
    S = STANCE
    crouch = G(S, 20, (4, 16, 0), (0.05, -0.40, 0.25), (0, 0), hip=(0.0, -0.34, 0.0), pitch=18, axe=(0, -1, 0),
               L_foot=(-0.18, 0.28, 15, 0, 0), R_foot=(0.22, -0.22, 50, 0, 0))
    up = G(crouch, 14, (0, -6, 0), (0.0, 0.20, 0.10), (0, 70), hip=(0.0, 0.04, 0.05), pitch=0, axe=(0, 0, -1), R_clav=12.0, L_clav=10.0,
           L_foot=(-0.16, 0.30, 10, 30, 0.30), R_foot=(0.18, -0.16, 40, 50, 0.26))
    rise = G(up, 10, (0, -18, 0), (0.0, 0.40, -0.06), (180, 35), hip=(0.0, 0.10, 0.05), pitch=-10, axe=(0, 0, -1), R_clav=18.0, L_clav=16.0, look=(0, 12),
             L_foot=(-0.14, 0.30, 10, 20, 0.45), R_foot=(0.16, -0.20, 30, 50, 0.40))
    apex = G(rise, 10, (0, -24, 0), (0.0, 0.42, -0.10), (180, 15), hip=(0.0, 0.10, 0.04), pitch=-12, axe=(0, 0, -1),
             L_foot=(-0.14, 0.34, 10, 20, 0.48), R_foot=(0.16, -0.10, 30, 50, 0.44))
    top = G(apex, 12, (0, -10, 0), (0.0, 0.42, 0.12), (0, 80), hip=(0.0, 0.04, 0.12), pitch=0, axe=(0, 0, 1))
    slam = G(top, 20, (2, 26, 0), (0.0, -0.25, 0.50), (0, -30), hip=(0.0, -0.46, 0.30), pitch=30, axe=(0, -1, 0.3), look=(0, 22), R_clav=2.0, L_clav=2.0,
             L_foot=(-0.24, 0.48, 15, 0, 0), R_foot=(0.26, -0.20, 55, 30, 0))
    settle = G(slam, 20, (2, 28, 0), (0.0, -0.28, 0.50), (0, -32), hip=(0.0, -0.49, 0.31), pitch=31, axe=(0, -1, 0.3))
    hold = P(settle, hip=(0.0, -0.48, 0.31))
    rec = G(S, 28, (8, 8, 0), (0.0, -0.26, 0.34), (0, 6), hip=(0.02, -0.20, 0.18), axe=(0, -1, 0), L_foot=(-0.18, 0.42, 15, 0, 0))
    return [(0.0, S, None), (0.14, crouch, 'io'), (0.24, up, 'i'), (0.34, rise, 'o'), (0.46, apex, 'io'), (0.55, top, 'i'), (0.63, slam, 'l'),
            (0.70, settle, 'o'), (1.00, hold, 'io'), (1.18, rec, 'io'), (1.35, S, 'io')]


def fort_keys():
    """岩城：斧槍を縦に持ち上げ、右足のそばの地面へ石突きを突き立てる。左手を離して低く横へ払い、手のひらを上へ高く掲げる
    （ゲームではまわりに岩の壁が立ち上がる）。王のように立ち、左手を戻して構え直す"""
    S = STANCE
    lift = G(S, 20, (0, -6, 0), (0.0, -0.05, 0.25), (0, 85), hip=(0.0, -0.08, 0.0), R_clav=6.0, axe=(1, 0, 0))
    plant = G(lift, 10, (0, 10, 0), (0.16, -0.30, 0.18), (10, 86), hip=(0.0, -0.36, 0.05), pitch=12, look=(0, 10), axe=(1, 0, 0), gmix=0.6,
              free=free_dir(-60, -40, 10, 0.8), L_foot=(-0.30, 0.18, 0, 0, 0), R_foot=(0.30, -0.10, 40, 0, 0))
    spread = G(plant, 6, (-6, 6, 0), (0.16, -0.30, 0.18), (10, 86), hip=(0.0, -0.32, 0.05), pitch=8, axe=(1, 0, 0), gmix=0.0,
               free=free_dir(-80, -35, 0, 0.92), look=(-20, 4))
    raise_ = G(spread, 4, (-8, -8, 0), (0.16, -0.26, 0.18), (10, 86), hip=(0.0, -0.20, 0.04), pitch=-2, axe=(1, 0, 0), gmix=0.0,
               free=free_dir(-70, 55, -4, 0.95), look=(-10, 14), L_clav=14.0)
    hold = P(raise_, hip=(0.0, -0.19, 0.04))
    regrip = G(S, 20, (4, 2, 0), (0.06, -0.20, 0.24), (5, 70), hip=(0.0, -0.14, 0.02), axe=(1, 0, 0))
    return [(0.0, S, None), (0.18, lift, 'io'), (0.36, plant, 'i'), (0.55, spread, 'io'), (0.80, raise_, 'io'), (1.00, hold, 'io'), (1.18, regrip, 'io'),
            (1.40, S, 'io')]


def skythrow_keys():
    """岩槍雨：左手を離して空を指し、体を反らして斧槍を担ぎ、空へ向けて投げ上げる（0.38 秒）。左手で降らせる所を指し示し、
    落ちてきた斧槍を右手で頭の上で受け止めて（1.05 秒）構え直す"""
    S = STANCE
    aim, load, rel, fol = throw_poses(S, up=45)
    point = G(fol, 20, (0, 6, 0), None, (0, 30), right=(0.24, -0.40, 0.10), hip=(0.0, -0.16, 0.16), pitch=6, gmix=0.0, free=free_dir(0, -10, 20, 0.95),
              axe=(0, -1, 0), look=(0, 8))
    catch = G(point, 24, (6, -10, 0), None, (0, 80), right=(0.22, 0.46, 0.06), hip=(0.0, -0.06, 0.12), pitch=-4, gmix=0.0, free=free_dir(-30, -20, 30, 0.8),
              axe=(1, 0, 0), look=(0, 20), R_clav=16.0)
    take = G(catch, 26, (8, 0, 0), (0.0, -0.10, 0.28), (0, 50), hip=(0.02, -0.18, 0.08), axe=(0, -1, 0))
    return [(0.0, S, None), (0.16, aim, 'io'), (0.28, load, 'io'), (0.38, rel, 'i'), (0.46, fol, 'o'), (0.70, point, 'io'), (0.92, point, 'io'),
            (1.05, catch, 'o'), (1.15, take, 'io'), (1.30, S, 'io')]


def build(rig, sources=None, info=None):
    """巖嶽槍王の新しい技の動き（gk2_）を作る。返り値：[(ゲームの名前, action, 情報)]"""
    import os
    only = set(filter(None, os.environ.get('GK_ONLY', '').split(',')))   # 作業用：名前を書いた動きだけ作る（撮る・測るのを速く）
    out = []

    def make(name, keys, **kw):
        keys = fix_axe(rig, keys)
        if not only or name in only:
            out.append(make_clip(rig, name, lambda t: sample_whip(keys, t, **kw), keys[-1][0]))
        return keys

    def at_(keys, t):
        return sample(keys, t)

    make('gk2_lead', lead_keys())
    k1 = make('gk2_n1', n1_keys())
    k2 = make('gk2_n2', n2_keys(at_(k1, GK_CHAIN['gk2_n1'])), lead=0.02, lag=0.02)
    k3 = make('gk2_n3', n3_keys(at_(k2, GK_CHAIN['gk2_n2'])))
    k4 = make('gk2_n4', n4_keys(at_(k3, GK_CHAIN['gk2_n3'])), lead=0.015, lag=0.015)
    make('gk2_n5', n5_keys(norm_yaw(at_(k4, GK_CHAIN['gk2_n4']), 360)))
    kin = make('gk2_h1_in', h1_in_keys())
    C = kin[-1][1]
    if not only or 'gk2_h1_hold' in only:
        out.append(make_clip(rig, 'gk2_h1_hold', lambda t: h1_hold_pose(C, t), 1.0, loop=True))
    ko = make('gk2_h1_out', h1_out_keys())
    kh2 = make('gk2_h2', h2_keys(at_(ko, GK_CHAIN['gk2_h1_out'])), lead=0.015, lag=0.015)
    make('gk2_h3', h3_keys(norm_yaw(at_(kh2, GK_CHAIN['gk2_h2']), 360)))
    ks1 = make('gk2_s1', s1_keys(STANCE))
    ks2 = make('gk2_s2', s2_keys(at_(ks1, GK_CHAIN['gk2_s1'])))
    make('gk2_s3', s3_keys(at_(ks2, GK_CHAIN['gk2_s2'])))
    make('gk2_crack', crack_keys())
    make('gk2_vault', vault_back_keys())
    make('gk2_wall', wall_keys())
    make('gk2_throw', throw_keys())
    make('gk2_pull', pull_keys())
    make('gk2_quake', quake_keys())
    make('gk2_fort', fort_keys())
    make('gk2_sky', skythrow_keys())
    return out
