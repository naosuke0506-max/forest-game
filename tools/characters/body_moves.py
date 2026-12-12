# 全キャラの体の動きを、Tripo の骨に直接付ける（Blender 4.2。tools/characters/build_character.py から呼ぶ開発用の道具）
#
#   turn_r・turn_l  その場で足踏みしながら右回り・左回り（向きを変えるスティック。体の向きはゲームが回す）
#   strafe_r・strafe_l  横歩き（顔と体は前を向いたまま、右・左へ足を開いては寄せて進む。2026-11-16）
#   jog・sprint     普通の走り（ゆっくり大きく足と腕を振る）・全速力（前傾姿勢で全力で走る）。2026-11-16
#   door            扉を開ける・閉める（左手を伸ばして押す・引く。ゲームでは上半身だけに重ねる）。2026-11-16
#   ladder_up・ladder_down・ladder_idle  梯子を上る・下りる・掴まって止まる（教会の隠し扉の縦穴。2026-11-22。利用者が選んだ「専用の動き」）
#   crouch_walk     しゃがみ歩き（深くしゃがんで歩く。顔はまっすぐ前）。前の動き（make_motions.py の中腰の物）と入れ替える
#   prone_up        伏せから起き上がる（腕で押し上げる → 片膝を引き寄せる → 片膝立ち → 立つ）。前の動きと入れ替える
#   crit_v          前から致命の一撃を受ける（のけぞって 2 歩よろけ、尻もちをついて仰向けに倒れる。2026-12-05）
#   supine_up       仰向けから起き上がる（致命の一撃・引きずり出された後。2026-12-05）
#   guard_break     崩し（楯・武器を外へ大きく弾かれ、胸を開いてふらつき、立て直す。2026-12-05）
#   blown           吹き飛ばされる（耕屍の二撃目。後ろへ飛んで背中から落ち、仰向けに倒れる。2026-12-05）
#   hooked_v        耕屍の拘束攻撃を受ける（左肩に鍬を打ち込まれ、前へ引き倒されて両膝をつき、うなだれる → 立ち上がる。2026-12-05）
#   hit_l_<向き>    被弾（軽い）：攻撃された向き（f 前・b 後ろ・l 左・r 右）と反対へ、体がはじかれる
#   hit_h_<向き>    被弾（重い）：大きくのけぞり、押された向きへ一歩よろける
#   stagger_<向き>  よろめき（防御を崩された・長いひるみ）：腕が泳ぎ、何歩もよろけてから立て直す
#   楯を持つキャラだけ：
#     guard_l・guard_h 防禦で受けた（弱い・強い）。崩れたときは stagger_f（楯が外へはね飛ばされる）
#     sb_bash 楯擊・sb_push 楯押・sb_parry 受流・sb_charge 楯突貫
# 這う・伏せ・伏せる（make_motions.py から移した物）は、顔がまっすぐ前（水平）を向くように首と頭を直す
#
# 重い被弾・よろめきは、押された向きへ体が動いたまま終わる（どれだけ動いたかは「shift」に書く。ゲームに入れるときに使う）
import math
from mathutils import Vector
from ik_rig import *   # noqa: F401,F403
from onehand_moves import STANCE as SWORD_STANCE

DIRS = {'f': 0.0, 'b': 180.0, 'l': -90.0, 'r': 90.0}   # 攻撃してきた向き（体の前から右へ 度）


def add(a, b, k=1.0):
    return tuple(x + y * k for x, y in zip(a, b))


# 右手の武器の持ち方（動きの元の武器の種類ごと）：刃先（槍は穂先）の向きと刃の幅の向き。弓兵は右手に何も持たない
CARRY = {
    '1hs': ((-0.1, 0.8, 0.6), (1, 0, 0)), '2h': ((-0.1, 0.8, 0.6), (1, 0, 0)), 'mc': ((-0.05, 0.85, 0.5), (1, 0, 0)),
    'sp': ((0.0, 0.22, 1.0), (1, 0, 0)), 'bw': None,
}
FLAT = ((0.0, 0.02, 1.0), (1, 0, 0))   # 手を地面に着いているとき：武器は地面に沿って前へ
CARRY_NOW = [None]                       # 今作っているキャラの持ち方（build が決める）


def carry(spec, how=None):
    """右手の書き方に、武器の向きを足す"""
    c = how or CARRY_NOW[0]
    if not c:
        return spec
    return dict(spec, blade=c[0], edge=c[1])


def ready(shield):
    """どのキャラにも合う、構えた立ち姿（反動の動きの始まりと終わり）"""
    base = {
        'hip': (0.0, -0.05, 0.0), 'hip_rot': (8, 5, 0), 'chest': (2, 3, 0), 'look': (0, 0), 'look_k': 0.9,
        'R': {'wrist': (0.14, -0.70, 0.40), 'pole': (0.5, -1, -0.4)},
        'L': {'wrist': (-0.10, -0.62, 0.45), 'pole': (-0.8, -1, -0.2)},
        'R_clav': 0.0, 'L_clav': 0.0,
        'L_foot': (-0.16, 0.08, 6, 0, 0, 0), 'R_foot': (0.17, -0.14, 22, 0, 0, 0),
    }
    if shield:
        base['L'] = {'wrist': (-0.05, -0.45, 0.62), 'normal': (-0.2, 0, 1), 'up': (0, 1, 0), 'pole': (-1, -0.6, 0)}
    base['R'] = carry(base['R'])
    return base


# ======================= しゃがみ歩き =======================
def crouch_walk_fn(hip_u, shield, step=0.30, dur=1.1, duty=0.62):
    """深くしゃがんで歩く（その場）。足は地面に着いている間、まっすぐ後ろへ送る（滑らない）"""
    base = ready(shield)

    def foot(ph, r, yaw):
        if ph < duty:                                   # 地面に着いて、後ろへ送る
            u = ph / duty
            f = step * (0.5 - u)
            heel = 28 * max(0.0, (u - 0.72) / 0.28)       # 終わりにかかとを上げて蹴る
            return (r, f, yaw, heel, 0.0, 0.0)
        u = (ph - duty) / (1 - duty)                    # 浮かせて前へ運ぶ
        e = u * u * (3 - 2 * u)
        f = step * (-0.5 + e)
        return (r, f, yaw, 28 * (1 - u) - 8 * u, 0.075 * math.sin(math.pi * u), 0.0)

    def fn(t):
        ph = (t / dur) % 1.0
        sway = -0.022 * math.cos(2 * math.pi * (ph - duty / 2))
        bob = -0.012 * math.cos(4 * math.pi * (ph - 0.1))
        yaw = 5 * math.sin(2 * math.pi * ph)
        p = P(base, hip=(sway, hip_u + bob, 0.02), hip_rot=(yaw, 30, 0), chest=(-yaw * 0.7, 10, 0), look=(0, 0), look_k=1.0,
              L_foot=foot(ph, -0.15, 2), R_foot=foot((ph + 0.5) % 1.0, 0.15, 8))
        sw = 0.04 * math.sin(2 * math.pi * ph)
        p['R'] = carry({'wrist': (0.15, -0.50 + 0.02 * math.sin(4 * math.pi * ph), 0.55 + sw), 'pole': (0.5, -1, -0.3)})
        if shield:
            p['L'] = {'wrist': (-0.02, -0.38, 0.62), 'normal': (-0.15, 0.05, 1), 'up': (0, 1, 0), 'pole': (-1, -0.6, 0)}
        else:
            p['L'] = {'wrist': (-0.12, -0.50, 0.50 - sw), 'pole': (-0.6, -1, -0.2)}
        return p
    return fn, dur, 2 * step / dur


# ======================= 伏せから起き上がる =======================
def prone_up_keys(shield):
    """伏せ → 腕立てのように押し上げる → 膝を引き寄せて四つんばい → 右足を前へ出して片膝立ち → 立つ"""
    S = ready(shield)

    def arms(rw, lw, mixw, rpole, lpole, rrel=(0.15, -0.62, 0.48), lrel=(-0.12, -0.55, 0.48), sh=None):
        R = carry({'wrist': rrel, 'wrist_w': rw, 'w_mix': mixw, 'pole': rpole}, FLAT if (mixw and CARRY_NOW[0]) else None)
        L = {'wrist': lrel, 'wrist_w': lw, 'w_mix': mixw, 'pole': lpole}
        if shield:
            n, u = sh or ((-0.2, 0, 1), (0, 1, 0))
            L.update(normal=n, up=u)
            if mixw == 0:
                L['wrist'] = (-0.05, -0.45, 0.62)
        return R, L

    def pose(hip, rot, chest, lf, rf, lk, rk, R, L):
        return P(S, hip=hip, hip_rot=rot, chest=chest, look=(0, 0), look_k=1.0, R=R, L=L,
                 L_foot=lf, R_foot=rf, L_knee=lk, R_knee=rk)
    flat_sh = ((-0.3, 1, 0.2), (0, 0.2, 1))
    down = (0, -1, 0.2)
    R, L = arms((0.15, 0.06, 0.62), (-0.15, 0.06, 0.62), 1, (0.4, -1, -0.3), (-0.4, -1, -0.3), sh=flat_sh)
    prone = pose((0.0, -0.86, 0.0), (0, 84, 0), (0, -12, 0), (-0.12, -0.88, 0, 78, 0, 0), (0.12, -0.88, 0, 78, 0, 0), down, down, R, L)
    R, L = arms((0.17, 0.02, 0.42), (-0.17, 0.02, 0.42), 1, (0.6, -0.3, -1), (-0.6, -0.3, -1), sh=flat_sh)
    push = pose((0.0, -0.74, -0.04), (0, 70, 0), (0, -6, 0), (-0.12, -0.84, 0, 80, 0, 0), (0.12, -0.84, 0, 80, 0, 0), down, down, R, L)
    R, L = arms((0.17, 0.02, 0.40), (-0.17, 0.02, 0.40), 1, (0.6, -0.3, -1), (-0.6, -0.3, -1), sh=flat_sh)
    fours = pose((0.0, -0.46, -0.14), (0, 62, 0), (0, 0, 0), (-0.12, -0.52, 0, 82, 0, 0), (0.14, -0.50, 4, 82, 0, 0), (0, -0.3, 1), (0, -0.3, 1), R, L)
    R, L = arms((0.17, 0.02, 0.40), (-0.17, 0.02, 0.40), 0, (0.5, -1, -0.4), (-0.8, -1, -0.2))
    kneel = pose((0.0, -0.46, -0.02), (6, 12, 0), (0, 6, 0), (-0.13, -0.42, 2, 80, 0, 0), (0.16, 0.34, 10, 0, 0, 0), (0, -0.2, 1), (0.1, 0, 1), R, L)
    rise = pose((0.0, -0.20, 0.10), (8, 16, 0), (2, 4, 0), (-0.14, -0.16, 4, 40, 0, 0), (0.16, 0.30, 12, 0, 0, 0), (0, 0, 1), (0.1, 0, 1), R, L)
    end = pose(S['hip'], S['hip_rot'], S['chest'], S['L_foot'], S['R_foot'], (-0.12, 0, 1), (0.12, 0, 1), R, L)
    return [(0.0, prone, None), (0.28, push, 'io'), (0.52, fours, 'io'), (0.78, kneel, 'io'), (1.02, rise, 'io'), (1.30, end, 'o')]


# ======================= 被弾・よろめき =======================
def recoil(base, a, k, arms=0.0):
    """攻撃された向き a から k の強さで体がはじかれた姿勢。arms：腕が外へ泳ぐ量"""
    ra = math.radians(a)
    sa, ca = math.sin(ra), math.cos(ra)
    pr, pf = -sa, -ca                                     # 押される向き（右・前）
    hp, hr, cs = base['hip'], base['hip_rot'], base['chest']
    out = P(base,
            hip=(hp[0] + pr * 0.05 * k, hp[1] - 0.028 * k, hp[2] + pf * 0.05 * k),
            hip_rot=(hr[0] - 7 * sa * k, hr[1] - 7 * ca * k, hr[2] - 7 * sa * k),
            chest=(cs[0] - 14 * sa * k, cs[1] - 16 * ca * k, cs[2] - 14 * sa * k),
            look=(-18 * sa * k, -14 * ca * k))
    rw, lw = base['R']['wrist'], base['L']['wrist']
    if 'blade' in base['R']:   # 武器も押された向きへ傾く
        out['R'] = dict(base['R'], blade=add(base['R']['blade'], (pr * 0.18 * k + 0.3 * arms, 0, pf * 0.18 * k)))
        base = dict(base, R=out['R'])
    out['R'] = dict(base['R'], wrist=add(rw, (pr * 0.12 * k + 0.45 * arms, 0.07 * k + 0.42 * arms, pf * 0.12 * k - 0.25 * arms)))
    out['L'] = dict(base['L'], wrist=add(lw, (pr * 0.12 * k - 0.45 * arms, 0.07 * k + 0.42 * arms, pf * 0.12 * k - 0.25 * arms)))
    return out


def moved(p, a, dist, feet=None):
    """押された向きへ dist m 動いた姿勢（腰と、feet に書いた足）"""
    ra = math.radians(a)
    pr, pf = -math.sin(ra), -math.cos(ra)
    out = P(p, hip=(p['hip'][0] + pr * dist, p['hip'][1], p['hip'][2] + pf * dist))
    for s, d, lift in feet or []:
        ft = p[s + '_foot']
        out[s + '_foot'] = (ft[0] + pr * d, ft[1] + pf * d, ft[2], ft[3], lift, ft[5])
    return out


def lead_foot(base, a):
    """押される向きの側にある足（先に下がる足）"""
    ra = math.radians(a)
    pr, pf = -math.sin(ra), -math.cos(ra)
    dl = base['L_foot'][0] * pr + base['L_foot'][1] * pf
    dr = base['R_foot'][0] * pr + base['R_foot'][1] * pf
    return ('L', 'R') if dl >= dr else ('R', 'L')


def hit_light_keys(base, a):
    imp = recoil(base, a, 1.0)
    reb = mix(base, imp, -0.25)
    return [(0.0, base, None), (0.06, imp, 'o'), (0.18, reb, 'io'), (0.45, base, 'io')]


def hit_heavy_keys(base, a):
    A, B = lead_foot(base, a)
    imp = recoil(base, a, 2.6, arms=0.6)
    s1 = moved(recoil(base, a, 2.1, arms=0.5), a, 0.20, [(A, 0.30, 0.07)])
    s1b = moved(recoil(base, a, 1.5, arms=0.35), a, 0.26, [(A, 0.34, 0.0)])
    s2 = moved(recoil(base, a, 0.9, arms=0.15), a, 0.30, [(A, 0.34, 0.0), (B, 0.20, 0.05)])
    rec = moved(recoil(base, a, 0.3), a, 0.30, [(A, 0.34, 0.0), (B, 0.28, 0.0)])
    end = moved(base, a, 0.30, [(A, 0.30, 0.0), (B, 0.30, 0.0)])
    keys = [(0.0, base, None), (0.08, imp, 'o'), (0.22, s1, 'io'), (0.32, s1b, 'o'), (0.48, s2, 'io'), (0.68, rec, 'io'), (0.95, end, 'io')]
    return keys, 0.30


def stagger_keys(base, a, shield):
    A, B = lead_foot(base, a)
    ra = math.radians(a)
    imp = recoil(base, a, 3.0, arms=1.0)
    if shield and abs(a) < 1:
        # 防禦を崩された：楯が外（左上）へはね飛ばされる
        imp['L'] = dict(imp['L'], wrist=(-0.62, -0.05, 0.25), normal=(-0.7, 0.45, 0.55), up=(0.2, 1, -0.2))
    w1 = moved(recoil(base, a, 2.7, arms=0.95), a, 0.22, [(A, 0.36, 0.08)])
    w1 = P(w1, chest=add(w1['chest'], (8 * math.cos(ra), 0, 10)))
    w2 = moved(recoil(base, a, 2.2, arms=0.8), a, 0.42, [(A, 0.36, 0.0), (B, 0.62, 0.09)])
    w2 = P(w2, chest=add(w2['chest'], (-10 * math.cos(ra), 4, -12)), look=add(w2['look'], (12, 6)))
    w3 = moved(recoil(base, a, 1.4, arms=0.6), a, 0.56, [(A, 0.72, 0.08), (B, 0.62, 0.0)])
    w3 = P(w3, chest=add(w3['chest'], (6, -4, 8)))
    reg = moved(recoil(base, a, 0.5, arms=0.2), a, 0.62, [(A, 0.72, 0.0), (B, 0.62, 0.0)])
    end = moved(base, a, 0.66, [(A, 0.66, 0.0), (B, 0.66, 0.0)])
    if shield and abs(a) < 1:
        for p in (w1, w2):
            p['L'] = dict(p['L'], wrist=(-0.55, -0.15, 0.25), normal=(-0.7, 0.3, 0.6), up=(0.15, 1, -0.1))
    keys = [(0.0, base, None), (0.09, imp, 'o'), (0.28, w1, 'io'), (0.50, w2, 'io'), (0.72, w3, 'io'), (0.98, reg, 'io'), (1.40, end, 'io')]
    return keys, 0.66


# ======================= 楯劍騎士：防禦で受ける =======================
def guard_pose():
    """楯を顔と胸の前に上げて構え、剣は楯の後ろで備える"""
    return P(SWORD_STANCE, hip=(0.0, -0.10, -0.02), hip_rot=(18, 9, 0), chest=(6, 6, 0), look=(0, 0),
             R={'grip': (0.18, -0.35, 0.30), 'blade': (-0.15, 0.75, 0.6), 'edge': (0.7, 0, -0.7), 'pole': (0.7, -1, -0.3)},
             L={'wrist': (0.28, -0.20, 0.62), 'normal': (0.05, 0.05, 1), 'up': (0, 1, 0.12), 'pole': (-1, -0.4, -0.1)},
             L_foot=(-0.20, 0.12, 10, 0, 0), R_foot=(0.20, -0.24, 32, 0, 0))


def guard_keys(heavy):
    G = guard_pose()
    if not heavy:
        imp = P(G, hip=(0.0, -0.13, -0.06), chest=(6, 2, 0),
                L={'wrist': (0.26, -0.18, 0.48), 'normal': (0.0, 0.22, 1)})
        return [(0.0, G, None), (0.06, imp, 'o'), (0.18, mix(G, imp, -0.15), 'io'), (0.40, G, 'io')]
    imp = P(G, hip=(0.0, -0.17, -0.14), hip_rot=(26, 2, 0), chest=(10, -10, 0), look=(4, -6),
            R={'grip': (0.55, -0.10, 0.05), 'blade': (0.4, 0.7, 0.3), 'edge': (0.5, -0.3, -0.8), 'pole': (1, -0.4, -0.3)},
            L={'wrist': (0.22, -0.12, 0.32), 'normal': (0.05, 0.35, 1), 'up': (0, 1, -0.2)}, L_clav=10.0,
            L_foot=(-0.20, 0.02, 10, 0, 0), R_foot=(0.20, -0.34, 32, 0, 0))
    hold = P(imp, hip=(0.0, -0.16, -0.16), chest=(8, -4, 0), L_clav=6.0)
    step = P(G, hip=(0.0, -0.12, -0.08), L_foot=(-0.20, 0.08, 10, 0, 0.04))
    return [(0.0, G, None), (0.07, imp, 'o'), (0.22, hold, 'io'), (0.48, step, 'io'), (0.75, G, 'io')]


# ======================= 楯劍騎士：楯の技 =======================
def bash_keys():
    """楯擊：楯を左に溜めて、右へ向かって殴りつける"""
    S = SWORD_STANCE
    wind = P(S, hip=(0.0, -0.10, -0.04), hip_rot=(-15, 8, 0), chest=(-22, 4, 0), look=(0, 0),
             L={'wrist': (-0.48, -0.32, 0.28), 'normal': (-0.85, 0, 0.5), 'up': (0, 1, 0), 'pole': (-0.8, -0.8, -0.3)},
             R={'grip': (0.35, -0.45, -0.05), 'blade': (0.2, 0.4, 1), 'edge': (1, 0, 0), 'pole': (0.6, -1, -0.5)})
    hit = P(S, hip=(0.0, -0.12, 0.16), hip_rot=(38, 12, 0), chest=(14, 8, 0), look=(0, 0),
            L={'wrist': (0.42, -0.20, 0.60), 'normal': (0.75, 0, 0.65), 'up': (0, 1, 0), 'pole': (-0.4, -1, -0.6)},
            R={'grip': (0.40, -0.50, -0.10), 'blade': (0.1, 0.5, 1), 'edge': (1, 0, 0), 'pole': (0.6, -1, -0.5)},
            L_foot=(-0.20, 0.36, 15, 0, 0), R_foot=(0.20, -0.26, 40, 15, 0))
    follow = P(hit, hip_rot=(46, 10, 0), L={'wrist': (0.55, -0.28, 0.40), 'normal': (0.9, 0, 0.4)})
    return [(0.0, S, None), (0.16, wind, 'io'), (0.30, hit, 'i'), (0.42, follow, 'o'), (0.75, S, 'io')]


def push_keys():
    """楯押：体を低くして楯の後ろに肩を入れ、踏み込んで押し出す"""
    S = SWORD_STANCE
    tuck = P(S, hip=(0.0, -0.18, -0.04), hip_rot=(32, 16, 0), chest=(8, 12, 0), look=(0, 0),
             L={'wrist': (0.08, -0.38, 0.34), 'normal': (-0.05, 0, 1), 'up': (0, 1, 0), 'pole': (-1, -0.5, 0)})
    shove = P(S, hip=(0.0, -0.16, 0.30), hip_rot=(12, 20, 0), chest=(4, 10, 0), look=(0, 0),
              L={'wrist': (0.12, -0.28, 0.86), 'normal': (0, 0.05, 1), 'up': (0, 1, 0), 'pole': (-1, -0.6, 0)},
              L_foot=(-0.20, 0.42, 10, 0, 0), R_foot=(0.20, -0.20, 36, 28, 0))
    hold = P(shove, hip=(0.0, -0.15, 0.31))
    back = P(S, hip=(0.0, -0.10, 0.12), L_foot=(-0.20, 0.26, 9, 0, 0.04))
    return [(0.0, S, None), (0.14, tuck, 'io'), (0.30, shove, 'i'), (0.42, hold, 'o'), (0.58, back, 'io'), (0.75, S, 'io')]


def parry_keys():
    """受流：楯を右に溜めて、左へ向かって楯で払う"""
    S = SWORD_STANCE
    wind = P(S, hip=(0.0, -0.09, 0.0), hip_rot=(40, 8, 0), chest=(12, 4, 0), look=(0, 0),
             L={'wrist': (0.48, -0.30, 0.48), 'normal': (0.55, 0, 0.85), 'up': (0, 1, 0), 'pole': (-0.5, -1, -0.6)})
    sweep = P(S, hip=(0.0, -0.11, 0.04), hip_rot=(-8, 10, 0), chest=(-16, 6, 0), look=(0, 0),
              L={'wrist': (-0.40, -0.25, 0.58), 'normal': (-0.75, 0, 0.65), 'up': (0, 1, 0), 'pole': (-1, -0.6, -0.2)})
    follow = P(sweep, hip_rot=(-14, 9, 0), L={'wrist': (-0.55, -0.35, 0.38), 'normal': (-0.9, 0, 0.4)})
    return [(0.0, S, None), (0.10, wind, 'io'), (0.22, sweep, 'i'), (0.32, follow, 'o'), (0.55, S, 'io')]


def charge_fn():
    """楯突貫：楯の下を地面に着け、体を預けて地面を削りながら走る（その場。進むのはゲームが動かす）"""
    S = SWORD_STANCE
    hold_L = {'center_w': (-0.10, 0.62, 0.42), 'normal': (-0.2, 0, 1), 'up': (0, 1, 0), 'pole': (-1, -0.6, 0)}
    shield_L = {'center_w': (-0.05, 0.50, 0.62), 'normal': (0, 0.12, 1), 'up': (0, 1, -0.22), 'pole': (-1, -0.8, 0)}
    S2 = P(S, L=hold_L)
    low = P(S2, hip=(0.0, -0.24, 0.10), hip_rot=(14, 30, 0), chest=(4, 10, 0), look=(0, 0),
            R={'grip': (0.30, -0.45, -0.10), 'blade': (0.1, 0.5, 1), 'edge': (1, 0, 0), 'pole': (0.6, -1, -0.5)})
    plant = P(low, L=shield_L, L_foot=(-0.20, 0.16, 8, 0, 0), R_foot=(0.20, -0.30, 30, 20, 0))
    stride, cyc, duty = 0.62, 0.42, 0.55

    def foot(ph, r, yaw):
        if ph < duty:
            u = ph / duty
            return (r, stride * (0.5 - u), yaw, 30 * max(0.0, (u - 0.6) / 0.4), 0.0)
        u = (ph - duty) / (1 - duty)
        e = u * u * (3 - 2 * u)
        return (r, stride * (-0.5 + e), yaw, 30 * (1 - u), 0.11 * math.sin(math.pi * u))

    def run(t):
        ph = (t / cyc) % 1.0
        bob = -0.02 * math.cos(4 * math.pi * ph)
        jit = 0.008 * math.sin(2 * math.pi * 23 * t)   # 地面を削ってがたつく
        return P(low, hip=(0.0, -0.24 + bob, 0.10), L=dict(shield_L, center_w=(-0.05, 0.50 + jit, 0.62)),
                 L_foot=foot(ph, -0.17, 5), R_foot=foot((ph + 0.5) % 1.0, 0.17, 12))
    t_run0, t_run1, end = 0.24, 1.24, 1.55
    head_keys = [(0.0, S2, None), (t_run0, plant, 'io')]
    tail_keys = [(t_run1, run(t_run1), None), (1.38, P(S2, hip=(0.0, -0.12, 0.04)), 'io'), (end, S2, 'io')]

    def fn(t):
        if t <= t_run0:
            return sample(head_keys, t)
        if t >= t_run1:
            return sample(tail_keys, t)
        w = min(1.0, (t - t_run0) / 0.12)                 # 構えから走りへ、少しずつ移る
        return mix(plant, run(t), w)
    return fn, end, stride * 2 / cyc


# ======================= 壁際を歩く（壁に背を付けたまま横へ） =======================
def cover_walk_fn(side, shield, step=0.40, dur=0.70):
    """壁に背を付けたまま、体の右（side='r'）か左（'l'）へ、足を寄せては開いて進む（その場）。顔は進む向き"""
    s = 1 if side == 'r' else -1
    held = ((0.0, 1.0, 0.12), (1, 0, 0)) if CARRY_NOW[0] else None   # 武器は体の前で立てる（壁に当たらない）

    def foot(ph, r0, lead):
        # 先の足（進む側）は 0〜0.4 で踏み出し、あとの足は 0.5〜0.9 で寄せる。体はずっと同じ速さで進む
        a = 0.0 if lead else 0.5
        q = (ph - a) % 1.0
        amp = 0.6 * step
        if q < 0.4:
            u = q / 0.4
            e = u * u * (3 - 2 * u)
            return (r0 + s * amp * (e - 0.5), 0.04, 0, 0, 0.05 * math.sin(math.pi * u), 0.0)
        u = (q - 0.4) / 0.6
        return (r0 + s * amp * (0.5 - u), 0.04, 0, 0, 0.0, 0.0)

    def fn(t):
        ph = (t / dur) % 1.0
        sway = s * 0.015 * math.sin(2 * math.pi * ph)
        p = {'hip': (sway, -0.07 - 0.01 * math.cos(4 * math.pi * ph), -0.02), 'hip_rot': (0, -2, 0), 'chest': (0, -4, 0),
             'look': (s * 62, 4), 'look_k': 0.9, 'R_clav': 0.0, 'L_clav': 0.0,
             'R': carry({'wrist': (0.12, -0.40, 0.32), 'pole': (0.9, -1, 0.1)}, held),
             'L': {'wrist': (-0.18, -0.66, 0.12), 'pole': (-0.9, -1, 0)},
             'L_foot': foot(ph, -0.13, s < 0), 'R_foot': foot(ph, 0.13, s > 0)}
        if shield:
            p['L'] = {'wrist': (-0.04, -0.46, 0.42), 'normal': (-0.3, 0, 1), 'up': (0, 1, 0), 'pole': (-1, -0.7, 0)}
        return p
    return fn, dur, step / dur


# ======================= 横歩き（顔と体は前を向いたまま、右か左へ） =======================
def strafe_fn(side, shield, step=0.72, dur=0.42):
    """体の右（side='r'）か左（'l'）へ、足を開いては寄せて進む（その場）。顔と胸は前を向いたまま（利用者の指示 2026-11-14：
    横歩きが、前歩きと同じ歩き方で横に滑って不自然）。先の足（進む側）を踏み出し、あとの足を寄せる。体はずっと同じ速さで進む。
    歩幅 0.72・0.42 秒で 1 回り（身長 1.8 m で約 1.7 m/秒。ゲームの歩き 3.0・走り 5.2 m/秒には、動きを速めて合わせる）。
    足は地面に着いている間、まっすぐ進む向きと逆へ送る（滑らない）。腕と武器は構えた立ち姿のまま（ゲームでは、上半身は
    持っている武器の歩きの動きを重ねるので、ここの腕は「上半身を重ねないとき」の姿）"""
    s = 1 if side == 'r' else -1
    base = ready(shield)
    amp = 0.6 * step        # 足が左右に動く幅（着いている間に、体はこの分だけ進む）
    swing = 0.4             # 1 回りのうち、足が浮いている割合

    def foot(ph, r0, f0, yaw, lead):
        q = (ph - (0.0 if lead else 0.5)) % 1.0
        if q < swing:                                    # 浮かせて、進む向きへ運ぶ
            u = q / swing
            e = u * u * (3 - 2 * u)
            return (r0 + s * amp * (e - 0.5), f0, yaw, 10 * math.sin(math.pi * u), 0.075 * math.sin(math.pi * u), 0.0)
        u = (q - swing) / (1 - swing)                    # 着いて、進む向きと逆へ送る
        return (r0 + s * amp * (0.5 - u), f0, yaw, 0, 0.0, 0.0)

    def fn(t):
        ph = (t / dur) % 1.0
        bob = -0.022 * abs(math.sin(2 * math.pi * ph))          # 足を開いた時に少し沈む
        sway = s * 0.02 * math.sin(2 * math.pi * (ph - 0.1))     # 腰が、踏み出す足の方へ少し寄る
        lean = s * 3.0                                           # 進む向きへ少し傾く
        p = dict(base)
        p['hip'] = (sway, -0.095 + bob, 0.0)                     # 歩幅が広いので、腰を落とす
        p['hip_rot'] = (-s * 4, 6, lean)
        p['chest'] = (s * 3, 3, -lean * 0.5)
        p['look'] = (0, 0)
        p['look_k'] = 1.0
        # 足幅は広め（寄せた足が、踏み出す足にぶつからない）。進む側の足を少し前、あとの足を少し後ろ
        p['R_foot'] = foot(ph, 0.25, 0.03 if s > 0 else -0.05, 14, s > 0)
        p['L_foot'] = foot(ph, -0.25, 0.03 if s < 0 else -0.05, -10, s < 0)
        return p
    return fn, dur, step / dur


# ======================= 走り（ゆっくり大きく）・全速力（前傾で全力） =======================
def run_fn(shield, speed, dur, duty, f_td, lean, knee, arm, hip_u, bob):
    """走る動き（その場）。利用者の指示（2026-11-16。全キャラ共通）：
      普通の走り＝ゆっくり足と腕を振って走る（jog）／全速力＝前傾姿勢になって全力で走る（sprint）
    speed：この動きを 1 倍で流したときに進む速さ（m/秒。身長 1.8 m）、dur：2 歩で 1 回りの秒、duty：1 回りのうち足が着いている割合
    （0.5 より小さい＝両足とも浮く間がある）、f_td：着く所（体の真下から前へ m）、lean：前傾（腰・胸の度）、knee：浮いた足を上げる高さ（m）、
    arm：腕の振り（前の手首・後ろの手首。肩から、腕の長さを 1 として 右・上・前）、hip_u：腰の高さ（立ち姿から m）、bob：上下の揺れ（m）
    足は地面に着いている間、まっすぐ後ろへ同じ速さで送る（滑らない）。離れる前にかかとを上げて蹴り、浮いたら後ろで畳んでから膝を前へ出す"""
    base = ready(shield)
    dist = speed * duty * dur          # 着いている間に、足が体の下を後ろへ動く長さ
    f_to = f_td - dist                 # 離れる所

    def foot(q, r, yaw):
        if q < duty:
            u = q / duty
            heel = 55 * max(0.0, (u - 0.55) / 0.45) ** 1.5      # 終わりにかかとを上げて蹴る
            return (r, f_td - dist * u, yaw, heel, 0.0, 0.0)
        v = (q - duty) / (1 - duty)
        e = v * v * (3 - 2 * v)
        # 前へ運ぶ：始めは後ろに残って高く畳み、あとから膝といっしょに前へ出る
        f = f_to + (f_td - f_to) * (e ** 1.25) + 0.05 * math.sin(math.pi * v)
        lift = knee * math.sin(math.pi * min(1.0, v ** 0.8)) + 0.10 * knee * math.sin(2 * math.pi * v)
        heel = 55 * (1 - v) ** 2 * (1 if v < 0.6 else 0) + 8 * math.sin(math.pi * v)
        return (r, f, yaw, heel, max(0.0, lift), -12 * math.sin(math.pi * v))

    (afr, afu, aff), (abr, abu, abf) = arm

    def fn(t):
        ph = (t / dur) % 1.0                         # 0：右足が着く
        qR, qL = ph, (ph + 0.5) % 1.0
        # 腰：着いた足の上で沈み、浮いている間に上がる。腰は出す足の側へ少し回り、胸は逆へ回る
        up = hip_u + bob * math.cos(4 * math.pi * (ph - duty * 0.5 - 0.25))
        tw = 7 * math.sin(2 * math.pi * (ph + 0.12))
        p = dict(base)
        p['hip'] = (0.012 * math.sin(2 * math.pi * ph), up, 0.02)
        p['hip_rot'] = (tw, lean[0], 0)
        p['chest'] = (-tw * 1.5, lean[1], 0)
        p['look'] = (0, -lean[0] * 0.2)
        p['look_k'] = 1.0
        p['R_foot'] = foot(qR, 0.10, 4)
        p['L_foot'] = foot(qL, -0.10, -4)
        # 腕：脚と逆（右足が前のとき、右腕は後ろ）。肘を曲げたまま前後に振る
        k = 0.5 - 0.5 * math.cos(2 * math.pi * (ph - 0.5 * duty))   # 0：右足が体の下、1：左足が体の下
        sR = k * k * (3 - 2 * k)                   # 右腕：左足が出るとき前
        sL = 1 - sR
        p['R'] = carry({'wrist': (abr + (afr - abr) * sR, abu + (afu - abu) * sR, abf + (aff - abf) * sR), 'pole': (0.7, -0.5, -1)})
        if shield:
            # 楯の腕は大きく振らない（楯を体の横に引き付けて、小さく前後に揺らす）
            p['L'] = {'wrist': (-0.16, -0.46, 0.16 + 0.10 * (sL - 0.5)), 'normal': (-0.9, 0.05, 0.45), 'up': (0, 1, 0), 'pole': (-1, -0.6, -0.3)}
        else:
            p['L'] = {'wrist': (-(abr + (afr - abr) * sL), abu + (afu - abu) * sL, abf + (aff - abf) * sL), 'pole': (-0.7, -0.5, -1)}
        return p
    return fn, dur, speed


def jog_fn(shield):
    """普通の走り：ゆっくり、大きく足と腕を振る（2 歩で 0.72 秒・4.2 m/秒。ゲームの走り 4.5 m/秒では 1.07 倍の速さで流す）"""
    return run_fn(shield, speed=4.2, dur=0.72, duty=0.33, f_td=0.37, lean=(7, 5), knee=0.30,
                  arm=((0.11, -0.36, 0.42), (0.21, -0.62, -0.06)), hip_u=-0.085, bob=0.028)


def sprint_fn(shield):
    """全速力：前傾姿勢で、腕を大きく振り、膝を高く上げて全力で走る（2 歩で 0.44 秒・8.0 m/秒）"""
    return run_fn(shield, speed=8.0, dur=0.44, duty=0.27, f_td=0.30, lean=(19, 11), knee=0.46,
                  arm=((0.06, -0.12, 0.58), (0.25, -0.60, -0.30)), hip_u=-0.075, bob=0.034)


# ======================= 扉を開ける・閉める（左手を伸ばして押す・引く） =======================
def door_keys(shield):
    """扉に左手（楯を持つ人は楯の腕）を伸ばして、押し開ける・引いて閉める（利用者の指示 2026-11-16：扉を開けるモーション）。
    ゲームでは上半身だけに重ねる（歩きながらでも出せる）ので、脚は構えた立ち姿のまま"""
    base = ready(shield)
    L0 = base['L']
    reach = P(base, hip=(0.0, -0.05, 0.03), hip_rot=(-6, 7, 0), chest=(-10, 5, 0), look=(-4, -4))
    push = P(base, hip=(0.0, -0.06, 0.08), hip_rot=(-10, 10, 0), chest=(-16, 8, 0), look=(-4, -6))
    if shield:
        reach['L'] = dict(L0, wrist=(-0.04, -0.34, 0.66))
        push['L'] = dict(L0, wrist=(0.02, -0.30, 0.88))
    else:
        reach['L'] = {'wrist': (-0.04, -0.26, 0.70), 'pole': (-1, -0.5, -0.3)}
        push['L'] = {'wrist': (0.02, -0.22, 0.93), 'pole': (-1, -0.4, -0.2)}
    return [(0.0, base, None), (0.16, reach, 'io'), (0.32, push, 'io'), (0.42, push, 'io'), (0.62, base, 'io')]


# ======================= 梯子（教会の隠し扉の縦穴。2026-11-22） =======================
LADDER_D = 0.6          # 1 回り（右手と左足、左手と右足が 1 回ずつ）で上る高さ（m。横木 2 段）
LADDER_DUR = 0.7        # 1 回りの秒（0.86 m/秒。ゲームは上り下りの速さ 1.25 m/秒に合わせて速めて流す）
LADDER_STANCE = 0.6     # 1 回りのうち、手足が横木を掴んでいる（乗っている）割合


def ladder_fn(shield):
    """梯子を上る（その場。体の前 0.33 m に梯子）。右手と左足、左手と右足が組になって交互に、横木 2 段ずつ上へ掴み直す。
    掴んでいる手足は、体が上がる分だけ体に対して下がる（梯子に止まっている）。離れている手足は、少し手前へ引いてから上の横木へ。
    体はまっすぐで、少し前へ傾き、膝を軽く曲げる。上を見る"""
    D, dur, st = LADDER_D, LADDER_DUR, LADDER_STANCE
    drop = D * st                       # 掴んでいる間に、体に対して下がる長さ

    def limb(ph, hi, f0, back):
        """高さ（掴んだときが hi）と、前への位置。ph：0 で掴む"""
        q = ph % 1.0
        if q < st:
            return hi - drop * (q / st), f0, 0.0
        v = (q - st) / (1 - st)
        e = v * v * (3 - 2 * v)
        return hi - drop + drop * e, f0 - back * math.sin(math.pi * v), v

    def fn(t):
        ph = (t / dur) % 1.0
        # 右手と左足は 0 で掴み、左手と右足は 0.5 で掴む
        rh = limb(ph, 2.08, 0.28, 0.10)
        lh = limb(ph + 0.5, 2.08, 0.28, 0.10)
        rf = limb(ph + 0.5, 0.50, 0.17, 0.12)
        lf = limb(ph, 0.50, 0.17, 0.12)
        sway = 0.025 * math.sin(2 * math.pi * (ph - 0.15))   # 腰は、掴んでいる足の側へ少し寄る
        p = {
            # 腰は立ち姿より少し上（足は横木の上＝足もとより 0.1〜0.5 m 上なので。前は腰が低く、しゃがんだ形に見えた）
            'hip': (sway, 0.08 + 0.015 * math.cos(4 * math.pi * ph), -0.02), 'hip_rot': (0, 10, 0), 'chest': (0, 5, 0),
            'look': (0, -14), 'look_k': 0.9, 'R_clav': 6.0, 'L_clav': 6.0,
            'R': {'wrist_w': (0.21, rh[0], rh[1]), 'pole': (0.9, -1, -0.6)},
            'L': {'wrist_w': (-0.21, lh[0], lh[1]), 'pole': (-0.9, -1, -0.6)},
            # 足：横木の上に母趾球。離れている間は、かかとを下げてつま先を上げる
            'R_foot': (0.12, rf[1], 4, -10 * math.sin(math.pi * rf[2]), rf[0], 0.0),
            'L_foot': (-0.12, lf[1], -4, -10 * math.sin(math.pi * lf[2]), lf[0], 0.0),
            'R_knee': (0.25, 0, 1), 'L_knee': (-0.25, 0, 1),
        }
        return p
    return fn, dur, D / dur


# ======================= その場で回る（向きを変えるスティック） =======================
TURN_DEG_S = 150.0   # この動きを 1 倍で流したときに体が回る速さ（度/秒）。ゲームは実際に回る速さとの比で流す（情報の turn）


def turn_fn(side, shield, dur=0.8, stance=0.6):
    """その場で足踏みしながら、右（side='r'）か左（'l'）へ回る（体の向きはゲームが回す。この動きは向きを変えない）。
    地面に着いている足は、体が回るのと逆へ回る（体が回っても地面に止まって見える）。浮いた足は回る向きへ大きく踏み出す。
    2 歩で 1 回り（dur 秒で TURN_DEG_S × dur 度）。頭は回る向きを先に見る"""
    s = 1 if side == 'r' else -1
    A = TURN_DEG_S * dur * stance   # 足が着いている間に体が回る角度
    base = ready(shield)

    def foot(ph, off, ft):
        q = (ph - off) % 1.0
        if q < stance:                     # 着いている：回る向きと逆へ（地面に止まって見える）
            a, lift = s * A * (0.5 - q / stance), 0.0
        else:                              # 浮いている：回る向きへ踏み出す
            u = (q - stance) / (1 - stance)
            a, lift = s * A * (-0.5 + u * u * (3 - 2 * u)), 0.07 * math.sin(math.pi * u)
        return foot_at((0.0, 0.0), a, (ft[0], ft[1], ft[2], 0, lift, 0))

    def fn(t):
        ph = (t / dur) % 1.0
        p = dict(base)
        p['hip'] = (0.0, -0.05 - 0.018 * abs(math.sin(2 * math.pi * ph)), 0.0)
        p['hip_rot'] = (s * 8, 5, 0)
        p['chest'] = (s * 5, 3, 0)
        p['look'] = (s * 28, 0)
        p['L_foot'] = foot(ph, 0.0, (-0.15, 0.02, 4))
        p['R_foot'] = foot(ph, 0.5, (0.15, -0.02, -4))
        return p
    return fn, dur


# ======================= 暗殺される側 =======================
AS_BACK_GAP, AS_SLIDE_GAP = 0.64, 2.2   # onehand_moves.py と同じ並び（暗殺する側から見た、相手の立つ所）


def as_back_v_keys(shield):
    """背刺をされる：後ろからつかまれ、背中を刺されてのけぞる。体が崩れかけたところを蹴り飛ばされ、うつ伏せに倒れる"""
    S = ready(shield)
    calm = P(S, hip=(0.0, -0.02, 0.0), hip_rot=(4, 3, 0), chest=(0, 2, 0), look=(10, 4))
    grabbed = P(calm, hip=(0.0, -0.03, -0.02), chest=(0, -6, 0), look=(4, -16), L_clav=8.0, R_clav=8.0,
                R=dict(calm['R'], wrist=add(calm['R']['wrist'], (0.10, 0.20, -0.10))),
                L=dict(calm['L'], wrist=add(calm['L']['wrist'], (-0.10, 0.20, -0.10))))
    stabbed = P(calm, hip=(0.0, -0.08, 0.06), hip_rot=(0, -10, 0), chest=(0, -24, 0), look=(0, -30), R_clav=12.0, L_clav=12.0,
                R=dict(calm['R'], wrist=add(calm['R']['wrist'], (0.35, 0.40, -0.15))),
                L=dict(calm['L'], wrist=add(calm['L']['wrist'], (-0.35, 0.40, -0.15))),
                L_foot=add(S['L_foot'], (0, 0, 0, 25, 0, 0)), R_foot=add(S['R_foot'], (0, 0, 0, 20, 0, 0)))
    sag = P(stabbed, hip=(0.0, -0.16, 0.04), hip_rot=(0, 4, 0), chest=(0, 12, 0), look=(0, 25), R_clav=0.0, L_clav=0.0,
            R=dict(calm['R'], wrist=add(calm['R']['wrist'], (0.10, -0.10, -0.20))),
            L=dict(calm['L'], wrist=add(calm['L']['wrist'], (-0.10, -0.10, -0.20))))
    kicked = P(sag, hip=(0.0, -0.18, 0.45), hip_rot=(0, 45, 0), chest=(0, 20, 0), look=(0, 10),
               R=dict(calm['R'], wrist=add(calm['R']['wrist'], (0.30, 0.20, -0.45))),
               L=dict(calm['L'], wrist=add(calm['L']['wrist'], (-0.30, 0.20, -0.45))),
               L_foot=(-0.16, 0.45, 6, 30, 0.08, 0), R_foot=(0.17, -0.05, 22, 50, 0.0, 0))
    falling = P(kicked, hip=(0.0, -0.58, 0.95), hip_rot=(0, 72, 0), chest=(0, 5, 0), look=(0, -10),
                L_foot=(-0.16, 0.30, 6, 70, 0.0, 0), R_foot=(0.17, 0.10, 22, 70, 0.0, 0))
    lying = P(falling, hip=(0.0, -0.87, 1.10), hip_rot=(-6, 88, 4), chest=(0, 0, -6), look=(65, 40),
              R=dict(calm['R'], wrist=add(calm['R']['wrist'], (0.30, 0.05, 0.60))),
              L=dict(calm['L'], wrist=add(calm['L']['wrist'], (-0.25, 0.10, 0.20))),
              L_foot=(-0.16, 0.18, 0, 80, 0.0, 0), R_foot=(0.17, 0.22, 10, 80, 0.0, 0))
    return [(0.0, calm, None), (0.25, grabbed, 'o'), (0.40, stabbed, 'o'), (0.95, sag, 'io'), (1.20, P(sag, hip=(0.0, -0.18, 0.08)), 'io'),
            (1.32, kicked, 'o'), (1.62, falling, 'i'), (1.85, lying, 'o'), (2.20, lying, 'l')]


def as_slide_v_keys(shield):
    """滑斬をされる：滑り込んだ相手に足を斬られて両膝をつき、後ろから首を斬られて前へ倒れる"""
    S = ready(shield)
    alert = P(S, look=(0, 12))
    see = P(S, hip=(0.0, -0.08, 0.0), chest=(-6, 6, 0), look=(-14, 30),
            R=dict(S['R'], wrist=add(S['R']['wrist'], (0.0, 0.15, 0.10))))
    cut = P(S, hip=(0.04, -0.30, -0.02), hip_rot=(-10, 18, -8), chest=(0, 10, -6), look=(10, 20), R_clav=10.0, L_clav=10.0,
            R=dict(S['R'], wrist=add(S['R']['wrist'], (0.30, 0.35, -0.10))),
            L=dict(S['L'], wrist=add(S['L']['wrist'], (-0.30, 0.35, -0.10))),
            L_foot=(-0.16, 0.05, 6, 30, 0, 0), R_foot=(0.20, -0.10, 22, 45, 0, 0))
    knees = {'L_knee': (0, -0.2, 1), 'R_knee': (0, -0.2, 1)}
    kneel = P(S, hip=(0.0, -0.52, 0.02), hip_rot=(0, 8, 0), chest=(0, 12, 0), look=(0, 28), R_clav=0.0, L_clav=0.0,
              R=dict(S['R'], wrist=add(S['R']['wrist'], (-0.05, -0.15, -0.05))),
              L=dict(S['L'], wrist=add(S['L']['wrist'], (0.05, -0.15, -0.05))),
              L_foot=(-0.13, -0.42, 0, 80, 0, 0), R_foot=(0.13, -0.42, 0, 80, 0, 0), **knees)
    sway = P(kneel, hip_rot=(4, 10, 3), look=(6, 32))
    struck = P(kneel, chest=(0, 32, 0), look=(0, 75), hip=(0.0, -0.54, 0.05))
    slump = P(struck, hip=(0.0, -0.60, 0.15), hip_rot=(0, 40, 0), chest=(0, 30, 0))
    lying = P(kneel, hip=(0.0, -0.87, 0.40), hip_rot=(5, 86, -4), chest=(0, 0, 4), look=(-60, 40),
              R=dict(S['R'], wrist=add(S['R']['wrist'], (0.25, 0.10, 0.50))),
              L=dict(S['L'], wrist=add(S['L']['wrist'], (-0.30, 0.10, 0.30))),
              L_foot=(-0.13, -0.50, 0, 82, 0, 0), R_foot=(0.15, -0.48, 6, 82, 0, 0), L_knee=(0, -1, 0.1), R_knee=(0, -1, 0.1))
    base_k = {'L_knee': (-0.12, 0, 1), 'R_knee': (0.12, 0, 1)}
    alert, see, cut = P(alert, **base_k), P(see, **base_k), P(cut, **knees)
    return [(0.0, alert, None), (0.45, see, 'io'), (0.62, cut, 'o'), (0.95, kneel, 'io'), (1.45, sway, 'io'), (1.58, struck, 'o'),
            (1.88, slump, 'io'), (2.30, lying, 'i'), (2.60, lying, 'l')]


def as_blunt_v_keys(shield):
    """鈍器（鎚矛・戰鎚・長柄鎚）の暗殺をされる：後ろから右肩を打たれて崩れ、両膝をつく。うなだれたところを頭の上から打たれ、前へ倒れる。
    時刻は weapon_common.py の AS_BLUNT（肩 0.45 秒・頭 1.30 秒）"""
    S = ready(shield)
    base_k = {'L_knee': (-0.12, 0, 1), 'R_knee': (0.12, 0, 1)}
    knees = {'L_knee': (0, -0.2, 1), 'R_knee': (0, -0.2, 1)}
    calm = P(S, hip=(0.0, -0.02, 0.0), hip_rot=(4, 3, 0), chest=(0, 2, 0), look=(10, 4), **base_k)
    # 右肩を打たれる：右肩が落ち、体が右へよじれて沈む。腕ははね上がる
    struck = P(calm, hip=(0.03, -0.14, 0.04), hip_rot=(-6, 10, -10), chest=(-8, 16, -14), look=(-14, 24), R_clav=-10.0, L_clav=8.0,
               R=dict(calm['R'], wrist=add(calm['R']['wrist'], (0.25, 0.10, -0.10))),
               L=dict(calm['L'], wrist=add(calm['L']['wrist'], (-0.30, 0.30, -0.05))),
               L_foot=add(S['L_foot'], (0, 0, 0, 10, 0, 0)), R_foot=add(S['R_foot'], (0.02, 0, 0, 25, 0, 0)))
    buckle = P(struck, hip=(0.02, -0.34, 0.05), hip_rot=(-2, 14, -6), chest=(-4, 18, -8), look=(-6, 30), R_clav=-6.0, L_clav=0.0,
               R=dict(calm['R'], wrist=add(calm['R']['wrist'], (0.10, -0.10, -0.05))),
               L=dict(calm['L'], wrist=add(calm['L']['wrist'], (-0.05, -0.05, 0.05))),
               L_foot=(-0.14, -0.20, 0, 50, 0, 0), R_foot=(0.15, -0.25, 6, 60, 0, 0), **knees)
    # 両膝をつき、うなだれる
    kneel = P(S, hip=(0.0, -0.52, 0.02), hip_rot=(0, 10, 0), chest=(0, 14, -4), look=(0, 32), R_clav=-4.0, L_clav=0.0,
              R=dict(S['R'], wrist=add(S['R']['wrist'], (0.0, -0.15, -0.05))),
              L=dict(S['L'], wrist=add(S['L']['wrist'], (0.05, -0.15, -0.05))),
              L_foot=(-0.13, -0.42, 0, 80, 0, 0), R_foot=(0.13, -0.42, 0, 80, 0, 0), **knees)
    sway = P(kneel, hip_rot=(3, 8, 2), chest=(0, 10, -2), look=(4, 22))
    # 頭を上から打たれる：首が前へ折れ、体ごと前へ崩れて、うつ伏せに倒れる
    hit = P(kneel, hip=(0.0, -0.55, 0.05), chest=(0, 34, 0), look=(0, 78))
    slump = P(hit, hip=(0.0, -0.62, 0.16), hip_rot=(0, 42, 0), chest=(0, 30, 0))
    lying = P(kneel, hip=(0.0, -0.87, 0.40), hip_rot=(5, 86, -4), chest=(0, 0, 4), look=(-60, 40),
              R=dict(S['R'], wrist=add(S['R']['wrist'], (0.25, 0.10, 0.50))),
              L=dict(S['L'], wrist=add(S['L']['wrist'], (-0.30, 0.10, 0.30))),
              L_foot=(-0.13, -0.50, 0, 82, 0, 0), R_foot=(0.15, -0.48, 6, 82, 0, 0), L_knee=(0, -1, 0.1), R_knee=(0, -1, 0.1))
    return [(0.0, calm, None), (0.40, calm, 'l'), (0.50, struck, 'o'), (0.70, buckle, 'io'), (0.92, kneel, 'io'), (1.18, sway, 'io'),
            (1.28, sway, 'l'), (1.36, hit, 'o'), (1.62, slump, 'io'), (1.98, lying, 'i'), (2.20, lying, 'l')]


# ======================= 致命攻撃（2026-12-05） =======================
# 致命攻撃を前から受ける（crit_v）は仰向けに倒れ、起き上がりは仰向けから（supine_up）。引きずり出された相手（床に仰向け）の起き上がりも同じ動き
SUPINE_HIP = 0.35   # 仰向けの腰は、起き上がった後に立つ所の 0.35 m 後ろ（game/data.js の CRITICAL.supineHip と同じ値）


def _arms_free(shield, rrel, lrel, rw=(0.25, 0.04, -0.6), lw=(-0.25, 0.04, -0.6), mix_r=0.0, mix_l=0.0,
               rpole=(0.5, -1, -0.4), lpole=(-0.8, -1, -0.2), sh=None, flat=False):
    """腕の書き方を、どの姿でも同じ形にそろえる（肩からの位置 rrel・lrel と、地面の上の点 rw・lw の間を mix で。混ぜ方が切り替わっても滑らかに）"""
    R = carry({'wrist': rrel, 'wrist_w': rw, 'w_mix': mix_r, 'pole': rpole}, FLAT if (flat and CARRY_NOW[0]) else None)
    L = {'wrist': lrel, 'wrist_w': lw, 'w_mix': mix_l, 'pole': lpole}
    if shield:
        n, u = sh or ((-0.2, 0, 1), (0, 1, 0))
        L.update(normal=n, up=u)
    return R, L


def _pose(S, hip, rot, chest, look, lf, rf, lk, rk, R, L, clav=(0.0, 0.0), look_k=0.9):
    return P(S, hip=hip, hip_rot=rot, chest=chest, look=look, look_k=look_k, R=R, L=L, L_foot=lf, R_foot=rf,
             L_knee=lk, R_knee=rk, L_clav=clav[0], R_clav=clav[1])


def crit_v_keys(shield):
    """前から致命の一撃を受ける（一撃が入った時から流す）：大きくのけぞって 2 歩よろけ、膝が抜けて尻もちをつき、仰向けに倒れる。
    倒れきるのは 1.20 秒。腰は前から 0.66 m 後ろ（game/data.js の CRITICAL.victims）"""
    S = ready(shield)
    up_k, sit_k = (-0.12, 0, 1), (0, 1, 0.5)
    shR, shL = S['R']['wrist'], S['L']['wrist']
    sh_up = ((0, 1, 0.2), (0, 0.2, 1))   # 楯：地面に仰向け（面を上へ）
    R, L = _arms_free(shield, shR, shL)
    calm = _pose(S, S['hip'], S['hip_rot'], S['chest'], (0, 0), S['L_foot'], S['R_foot'], up_k, (0.12, 0, 1), R, L)
    # 一撃：のけぞり、両腕がはね上がる
    R, L = _arms_free(shield, add(shR, (0.30, 0.35, -0.30)), add(shL, (-0.30, 0.35, -0.30)))
    imp = _pose(S, (0.0, -0.10, -0.12), (0, -14, 0), (0, -24, 0), (0, -30), S['L_foot'], (0.17, -0.14, 22, 25, 0, 0), up_k, (0.12, 0, 1), R, L,
                clav=(12.0, 12.0))
    # よろける：右足を大きく後ろへ。手は傷口（腹）へ（楯の腕は下がる）
    R, L = _arms_free(shield, (-0.10, -0.55, 0.22), (-0.25, -0.62, 0.10) if shield else (0.10, -0.55, 0.22))
    reel = _pose(S, (0.0, -0.14, -0.38), (0, -10, 5), (0, -16, 8), (0, -18), (-0.16, -0.02, 6, 25, 0.04, 0), (0.17, -0.55, 22, 0, 0, 0),
                 up_k, (0.12, 0, 1), R, L)
    # 膝が抜ける：体が沈み、前へ丸まる
    give = _pose(S, (0.0, -0.40, -0.50), (0, -4, 3), (0, 8, 0), (0, 10), (-0.16, -0.22, 6, 0, 0, 0), (0.17, -0.55, 22, 0, 0, 0),
                 (-0.12, 0.2, 1), (0.12, 0.2, 1), R, L)
    # 尻もち：両手を後ろの地面に着き、膝を立てる
    R, L = _arms_free(shield, shR, shL, rw=(0.26, 0.04, -0.92), lw=(-0.26, 0.04, -0.92), mix_r=1.0, mix_l=1.0,
                      rpole=(0.6, -0.3, -1), lpole=(-0.6, -0.3, -1), sh=sh_up, flat=True)
    sit = _pose(S, (0.0, -0.78, -0.62), (0, -30, 0), (0, -6, 0), (0, -10), (-0.14, -0.12, 0, -10, 0, 0), (0.16, -0.18, 8, -10, 0, 0),
                sit_k, sit_k, R, L)
    # 仰向けに倒れる：腕は横へ投げ出し、脚は前へ伸びる
    R, L = _arms_free(shield, shR, shL, rw=(0.50, 0.04, -0.72), lw=(-0.50, 0.04, -0.72), mix_r=1.0, mix_l=1.0,
                      rpole=(0.3, 1, -0.2), lpole=(-0.3, 1, -0.2), sh=sh_up, flat=True)
    back = _pose(S, (0.0, -0.86, -0.66), (0, -70, 0), (0, -8, 0), (0, -55), (-0.13, 0.10, 0, -10, 0, 0), (0.14, 0.12, 6, -10, 0, 0),
                 (0, 1, 0.2), (0, 1, 0.2), R, L, look_k=0.6)
    lying = _pose(S, (0.0, -0.88, -0.66), (0, -84, 0), (0, -6, 0), (0, -70), (-0.12, 0.19, -8, -10, 0, 0), (0.13, 0.20, 10, -10, 0, 0),
                  (0, 1, 0.1), (0, 1, 0.1), R, L, look_k=0.6)
    return [(0.0, calm, None), (0.08, imp, 'o'), (0.30, reel, 'io'), (0.52, give, 'io'), (0.74, sit, 'i'), (1.00, back, 'io'),
            (1.20, lying, 'o'), (1.50, lying, 'l')]


def supine_up_keys(shield):
    """仰向けから起き上がる：上体を起こして手を後ろに着き、膝を立てて座る → 手を前に着いてしゃがむ → 立つ。
    始めの腰は、立つ所の SUPINE_HIP m 後ろ（頭は後ろ、足は前）"""
    S = ready(shield)
    hb = -SUPINE_HIP
    sh_up = ((0, 1, 0.2), (0, 0.2, 1))
    shR, shL = S['R']['wrist'], S['L']['wrist']
    R, L = _arms_free(shield, shR, shL, rw=(0.50, 0.04, hb - 0.06), lw=(-0.50, 0.04, hb - 0.06), mix_r=1.0, mix_l=1.0,
                      rpole=(0.3, 1, -0.2), lpole=(-0.3, 1, -0.2), sh=sh_up, flat=True)
    lying = _pose(S, (0.0, -0.88, hb), (0, -84, 0), (0, -6, 0), (0, -70), (-0.12, hb + 0.85, -8, -10, 0, 0), (0.13, hb + 0.86, 10, -10, 0, 0),
                  (0, 1, 0.1), (0, 1, 0.1), R, L, look_k=0.6)
    # 上体を起こす：両手を腰の後ろに着く
    R, L = _arms_free(shield, shR, shL, rw=(0.24, 0.04, hb - 0.30), lw=(-0.24, 0.04, hb - 0.30), mix_r=1.0, mix_l=1.0,
                      rpole=(0.6, -0.3, -1), lpole=(-0.6, -0.3, -1), sh=sh_up, flat=True)
    prop = _pose(S, (0.0, -0.86, hb), (0, -40, 0), (0, 12, 0), (0, -10), (-0.13, hb + 0.70, -4, -6, 0, 0), (0.14, hb + 0.72, 6, -6, 0, 0),
                 (0, 1, 0.6), (0, 1, 0.6), R, L)
    # 膝を立てて座る
    sit = _pose(S, (0.0, -0.80, hb + 0.05), (0, 0, 0), (0, 18, 0), (0, 10), (-0.14, 0.12, 0, 0, 0, 0), (0.15, 0.10, 6, 0, 0, 0),
                (-0.1, 0.6, 1), (0.1, 0.6, 1), R, L)
    # 手を前の地面に着いて、しゃがむ
    R, L = _arms_free(shield, shR, shL, rw=(0.18, 0.04, 0.34), lw=(-0.18, 0.04, 0.34), mix_r=1.0, mix_l=1.0,
                      rpole=(0.6, -0.3, -1), lpole=(-0.6, -0.3, -1), sh=((-0.3, 1, 0.2), (0, 0.2, 1)), flat=True)
    squat = _pose(S, (0.0, -0.55, -0.10), (0, 38, 0), (0, 14, 0), (0, 15), (-0.14, 0.12, 0, 0, 0, 0), (0.15, 0.10, 6, 0, 0, 0),
                  (-0.12, 0, 1), (0.12, 0, 1), R, L)
    # 立つ
    R, L = _arms_free(shield, shR, shL)
    rise = _pose(S, (0.0, -0.25, -0.04), (6, 16, 0), (2, 4, 0), (0, 4), (-0.16, 0.10, 6, 0, 0, 0), (0.17, -0.06, 22, 0, 0, 0),
                 (-0.12, 0, 1), (0.12, 0, 1), R, L)
    end = _pose(S, S['hip'], S['hip_rot'], S['chest'], (0, 0), S['L_foot'], S['R_foot'], (-0.12, 0, 1), (0.12, 0, 1), R, L)
    return [(0.0, lying, None), (0.30, prop, 'io'), (0.58, sit, 'io'), (0.85, squat, 'io'), (1.15, rise, 'io'), (1.45, end, 'o')]


def guard_break_keys(shield):
    """崩し（防禦を崩された。2026-12-05）：受けた楯（楯の無い人は武器と腕）を外へ大きく弾かれ、のけぞって 2 歩下がる。
    胸を開いたまま、ふらついて立て直せない間（無防備。game/data.js の GUARD_BREAK.time 2.0 秒）を見せてから、構え直す。
    下がる分は 0.35 m（REACT.guard_break の push と同じ）"""
    S = ready(shield)
    a = 0.0
    A, B = lead_foot(S, a)
    imp = recoil(S, a, 3.4, arms=1.3)
    if shield:
        imp['L'] = dict(imp['L'], wrist=(-0.72, 0.05, 0.12), normal=(-0.8, 0.5, 0.25), up=(0.2, 1, -0.3))
    imp = P(imp, L_clav=14.0, R_clav=14.0)
    w1 = moved(recoil(S, a, 3.0, arms=1.2), a, 0.18, [(A, 0.30, 0.08)])
    w2 = moved(recoil(S, a, 2.6, arms=1.1), a, 0.32, [(A, 0.30, 0.0), (B, 0.40, 0.08)])
    # ふらつく（胸を開いたまま。腕は外へ泳ぐ）
    o1 = moved(recoil(S, a, 2.2, arms=1.0), a, 0.35, [(A, 0.30, 0.0), (B, 0.40, 0.0)])
    o1 = P(o1, chest=add(o1['chest'], (8, 0, 6)), look=add(o1['look'], (10, 0)))
    o2 = moved(recoil(S, a, 2.0, arms=0.9), a, 0.35, [(A, 0.30, 0.0), (B, 0.40, 0.0)])
    o2 = P(o2, chest=add(o2['chest'], (-8, 2, -6)), look=add(o2['look'], (-10, 4)))
    o3 = moved(recoil(S, a, 1.6, arms=0.7), a, 0.35, [(A, 0.30, 0.0), (B, 0.40, 0.0)])
    if shield:
        for p in (w1, w2, o1, o2, o3):
            k = 1.0 if p is not o3 else 0.7
            p['L'] = dict(p['L'], wrist=add((-0.62, -0.10, 0.20), (0, -0.15 * (1 - k), 0.1 * (1 - k))), normal=(-0.75, 0.35, 0.5), up=(0.15, 1, -0.15))
    reg = moved(recoil(S, a, 0.6, arms=0.2), a, 0.35, [(A, 0.35, 0.0), (B, 0.35, 0.0)])
    end = moved(S, a, 0.35, [(A, 0.35, 0.0), (B, 0.35, 0.0)])
    keys = [(0.0, S, None), (0.10, imp, 'o'), (0.32, w1, 'io'), (0.56, w2, 'io'), (0.86, o1, 'io'), (1.16, o2, 'io'), (1.46, o3, 'io'),
            (1.74, reg, 'io'), (2.00, end, 'io')]
    return keys, 0.35


# ======================= 耕屍の技を受ける（2026-12-05） =======================
def blown_keys(shield):
    """吹き飛ばされる（耕屍の二撃目）：一撃でのけぞって足が浮き、後ろへ飛んで背中から落ち、仰向けに倒れる。
    体はゲームが後ろへ運ぶ（game/data.js の CREATURES.farmer の blow）。倒れきるのは 0.80 秒。
    倒れた姿は仰向けから起き上がる動き（supine_up）の始めと同じ（腰は立つ所の SUPINE_HIP m 後ろ）"""
    S = ready(shield)
    hb = -SUPINE_HIP
    up_k = (-0.12, 0, 1)
    shR, shL = S['R']['wrist'], S['L']['wrist']
    sh_up = ((0, 1, 0.2), (0, 0.2, 1))
    R, L = _arms_free(shield, shR, shL)
    calm = _pose(S, S['hip'], S['hip_rot'], S['chest'], (0, 0), S['L_foot'], S['R_foot'], up_k, (0.12, 0, 1), R, L)
    # 一撃：胸から後ろへのけぞり、両腕が前へ投げ出される
    R, L = _arms_free(shield, add(shR, (0.20, 0.25, 0.30)), add(shL, (-0.20, 0.25, 0.30)))
    imp = _pose(S, (0.0, -0.06, -0.14), (0, -18, 0), (0, -26, 0), (0, -34), S['L_foot'], (0.17, -0.10, 22, 25, 0.02, 0), up_k, (0.12, 0, 1), R, L,
                clav=(12.0, 12.0))
    # 宙へ：足が地面を離れ、体が後ろへ倒れていく（膝は軽く曲がる）
    R, L = _arms_free(shield, add(shR, (0.30, 0.45, 0.20)), add(shL, (-0.30, 0.45, 0.20)))
    air = _pose(S, (0.0, 0.02, -0.22), (0, -40, 0), (0, -18, 0), (0, -40), (-0.14, 0.28, 0, 0, 0.36, 0), (0.15, 0.22, 10, 0, 0.42, 0),
                (0, 0.6, 1), (0, 0.6, 1), R, L, clav=(10.0, 10.0))
    fall = _pose(S, (0.0, -0.46, -0.30), (0, -66, 0), (0, -12, 0), (0, -50), (-0.13, 0.50, 0, -10, 0.40, 0), (0.14, 0.46, 6, -10, 0.46, 0),
                 (0, 1, 0.3), (0, 1, 0.3), R, L, look_k=0.7)
    # 背中から落ちる：腕は横へ投げ出し、脚は前へ（supine_up の始めの姿）
    R, L = _arms_free(shield, shR, shL, rw=(0.50, 0.04, hb - 0.06), lw=(-0.50, 0.04, hb - 0.06), mix_r=1.0, mix_l=1.0,
                      rpole=(0.3, 1, -0.2), lpole=(-0.3, 1, -0.2), sh=sh_up, flat=True)
    lying = _pose(S, (0.0, -0.88, hb), (0, -84, 0), (0, -6, 0), (0, -70), (-0.12, hb + 0.85, -8, -10, 0, 0), (0.13, hb + 0.86, 10, -10, 0, 0),
                  (0, 1, 0.1), (0, 1, 0.1), R, L, look_k=0.6)
    bounce = P(lying, hip=(0.0, -0.82, hb), hip_rot=(0, -76, 0), look=(0, -58))
    return [(0.0, calm, None), (0.06, imp, 'o'), (0.24, air, 'io'), (0.46, fall, 'i'), (0.58, lying, 'i'), (0.68, bounce, 'o'),
            (0.80, lying, 'io'), (1.10, lying, 'l')]


def slam_v_keys(shield):
    """耕屍の強擊で叩きつけられる（2026-12-05。利用者の指示「地面に叩きつけられ突っ伏す」）：上から打たれて肩と頭が押し下げられ、
    膝が抜けて前へ崩れ、うつ伏せに叩きつけられて一度はね、突っ伏す。倒れた姿は伏せから起き上がる動き（prone_up）の始めと同じ
    （腰は立っていた所のまま）。叩きつけられるのは 0.32 秒（game/data.js の REACT.slam_v）"""
    S = ready(shield)
    prone = prone_up_keys(shield)[0][1]
    up_k = (-0.12, 0, 1)
    shR, shL = S['R']['wrist'], S['L']['wrist']
    R, L = _arms_free(shield, shR, shL)
    calm = _pose(S, S['hip'], S['hip_rot'], S['chest'], (0, 0), S['L_foot'], S['R_foot'], up_k, (0.12, 0, 1), R, L)
    # 一撃：上から押しつぶされ、肩と頭が落ちて膝が曲がる（腕は前へ垂れる）
    R, L = _arms_free(shield, add(shR, (0.06, -0.10, 0.16)), add(shL, (-0.06, -0.10, 0.16)))
    imp = _pose(S, (0.0, -0.26, 0.04), (0, 30, 0), (0, 28, 0), (0, 34), S['L_foot'], (0.17, -0.14, 22, 20, 0, 0),
                (-0.12, 0.4, 1), (0.12, 0.4, 1), R, L, clav=(-12.0, -12.0))
    # 膝が地面へ落ち、前へ倒れていく（手を前へ出す）
    R, L = _arms_free(shield, add(shR, (0.10, -0.06, 0.34)), add(shL, (-0.10, -0.06, 0.34)))
    buckle = _pose(S, (0.0, -0.58, 0.02), (0, 58, 0), (0, 12, 0), (0, 22), (-0.13, -0.42, 0, 62, 0, 0), (0.14, -0.40, 6, 62, 0, 0),
                   (0, -0.6, 1), (0, -0.6, 1), R, L)
    bounce = P(prone, hip=(0.0, -0.79, 0.0), hip_rot=(0, 76, 0))
    return [(0.0, calm, None), (0.06, imp, 'o'), (0.20, buckle, 'i'), (0.32, prone, 'i'), (0.40, bounce, 'o'), (0.52, prone, 'io'),
            (0.80, prone, 'l')]


def sit_v_keys(shield):
    """處刑人の蹴り（ヤンキーキック）で尻もちをつく（2026-12-12。利用者の指示「右足でヤンキーキックをして尻もちを付かせます」）：
    胸を蹴られて体がくの字に折れ、後ろへよろけて膝が抜け、尻から落ちて両手を後ろに着く。座ったまま頭を振り、
    手を前に着いてしゃがみ、立ち上がる（起き上がりまで、この 1 本の動き）。体はゲームが後ろへ運ぶ（game/data.js の REACT.sit_v。
    動きには体の運びを入れない）。尻が地面に着くのは 0.52 秒、立ち上がり始めるのは 1.15 秒（REACT.sit_v の lie）。
    座った腰は立つ所の 0.30 m 後ろ（立ち上がると、ちょうど立つ所に来る）"""
    S = ready(shield)
    up_k, sit_k = (-0.12, 0, 1), (0, 1, 0.5)
    shR, shL = S['R']['wrist'], S['L']['wrist']
    sh_up = ((0, 1, 0.2), (0, 0.2, 1))   # 楯：地面に着く（面を上へ）
    hb = -0.30
    R, L = _arms_free(shield, shR, shL)
    calm = _pose(S, S['hip'], S['hip_rot'], S['chest'], (0, 0), S['L_foot'], S['R_foot'], up_k, (0.12, 0, 1), R, L)
    # 蹴られる：胸から体がくの字に折れ、腰が後ろへ押される。腕は腹の前へ縮まる
    R, L = _arms_free(shield, (0.02, -0.50, 0.30), (-0.02, -0.52, 0.30) if not shield else (-0.10, -0.50, 0.40))
    imp = _pose(S, (0.0, -0.10, -0.10), (0, 22, 0), (0, 24, 0), (0, 26), S['L_foot'], (0.17, -0.14, 22, 20, 0, 0),
                (-0.12, 0.2, 1), (0.12, 0.2, 1), R, L, clav=(-8.0, -8.0))
    # 後ろへ飛ばされる：上体が反り返り、右足を大きく後ろへ着く。腕は前へ投げ出される
    R, L = _arms_free(shield, add(shR, (0.22, 0.38, 0.10)), add(shL, (-0.22, 0.38, 0.10)))
    reel = _pose(S, (0.0, -0.20, -0.16), (0, -16, 4), (0, -20, 0), (0, -24), (-0.16, 0.10, 6, -10, 0.10, 0), (0.17, -0.42, 22, 30, 0, 0),
                 up_k, (0.12, 0.2, 1), R, L, clav=(12.0, 12.0))
    # 膝が抜けて、尻が落ちていく：手を後ろの地面へ伸ばす
    R, L = _arms_free(shield, shR, shL, rw=(0.26, 0.04, hb - 0.40), lw=(-0.26, 0.04, hb - 0.40), mix_r=0.6, mix_l=0.6,
                      rpole=(0.6, -0.3, -1), lpole=(-0.6, -0.3, -1), sh=sh_up, flat=True)
    drop = _pose(S, (0.0, -0.52, hb + 0.02), (0, -18, 0), (0, -8, 0), (0, -14), (-0.14, 0.18, 0, -10, 0.06, 0), (0.16, 0.06, 8, 0, 0, 0),
                 (-0.1, 0.8, 1), (0.1, 0.8, 1), R, L)
    # 尻から落ちる：両手を後ろに着き、膝を立てる。一度はねる
    R, L = _arms_free(shield, shR, shL, rw=(0.26, 0.04, hb - 0.34), lw=(-0.26, 0.04, hb - 0.34), mix_r=1.0, mix_l=1.0,
                      rpole=(0.6, -0.3, -1), lpole=(-0.6, -0.3, -1), sh=sh_up, flat=True)
    land = _pose(S, (0.0, -0.80, hb), (0, -26, 0), (0, -6, 0), (0, -12), (-0.14, 0.18, 0, -10, 0, 0), (0.15, 0.14, 8, -10, 0, 0),
                 sit_k, sit_k, R, L)
    bounce = P(land, hip=(0.0, -0.75, hb), hip_rot=(0, -32, 0), look=(0, -20))
    # 座ったまま、頭を振る（ふらつく）
    sit = P(land, hip_rot=(0, -14, 0), chest=(0, 4, 0), look=(-14, 8))
    daze = P(land, hip_rot=(0, -10, 0), chest=(0, 6, 0), look=(14, 4))
    # 立ち上がる支度：上体を起こし、手を地面から離す
    R2, L2 = _arms_free(shield, shR, shL, rw=(0.26, 0.04, hb - 0.10), lw=(-0.26, 0.04, hb - 0.10), mix_r=0.5, mix_l=0.5,
                        rpole=(0.6, -0.3, -1), lpole=(-0.6, -0.3, -1), sh=sh_up, flat=True)
    lean = _pose(S, (0.0, -0.80, hb + 0.04), (0, 4, 0), (0, 18, 0), (0, 8), (-0.14, 0.12, 0, 0, 0, 0), (0.15, 0.10, 6, 0, 0, 0),
                 (-0.1, 0.6, 1), (0.1, 0.6, 1), R2, L2)
    # 手を前の地面に着いて、しゃがむ → 立つ（仰向けから起きる supine_up の後ろ半分と同じ）
    R, L = _arms_free(shield, shR, shL, rw=(0.18, 0.04, 0.34), lw=(-0.18, 0.04, 0.34), mix_r=1.0, mix_l=1.0,
                      rpole=(0.6, -0.3, -1), lpole=(-0.6, -0.3, -1), sh=((-0.3, 1, 0.2), (0, 0.2, 1)), flat=True)
    squat = _pose(S, (0.0, -0.55, -0.10), (0, 38, 0), (0, 14, 0), (0, 15), (-0.14, 0.12, 0, 0, 0, 0), (0.15, 0.10, 6, 0, 0, 0),
                  (-0.12, 0, 1), (0.12, 0, 1), R, L)
    R, L = _arms_free(shield, shR, shL)
    rise = _pose(S, (0.0, -0.25, -0.04), (6, 16, 0), (2, 4, 0), (0, 4), (-0.16, 0.10, 6, 0, 0, 0), (0.17, -0.06, 22, 0, 0, 0),
                 (-0.12, 0, 1), (0.12, 0, 1), R, L)
    end = _pose(S, S['hip'], S['hip_rot'], S['chest'], (0, 0), S['L_foot'], S['R_foot'], (-0.12, 0, 1), (0.12, 0, 1), R, L)
    return [(0.0, calm, None), (0.06, imp, 'o'), (0.24, reel, 'io'), (0.42, drop, 'i'), (0.52, land, 'i'), (0.60, bounce, 'o'),
            (0.72, land, 'io'), (0.92, sit, 'io'), (1.08, daze, 'io'), (1.20, lean, 'io'), (1.44, squat, 'io'), (1.72, rise, 'io'),
            (2.00, end, 'o')]


def hooked_v_keys(shield):
    """耕屍の拘束攻撃を受ける：左肩に鍬を打ち込まれて肩が落ち、前へ引き倒されて両膝をつく。うなだれたまま動けない
    （無防備。game/data.js の CREATURES.farmer の hook.helpless 秒）。その後、片膝立ちから立ち上がる。
    体はゲームが耕屍の前へ引き寄せる"""
    S = ready(shield)
    base_k = {'L_knee': (-0.12, 0, 1), 'R_knee': (0.12, 0, 1)}
    knees = {'L_knee': (0, -0.2, 1), 'R_knee': (0, -0.2, 1)}
    calm = P(S, hip=(0.0, -0.02, 0.0), hip_rot=(-4, 3, 0), chest=(0, 2, 0), look=(-6, 4), **base_k)
    # 左肩を打たれる：左肩が落ち、体が左へよじれて沈む
    struck = P(calm, hip=(-0.03, -0.14, 0.06), hip_rot=(6, 12, 10), chest=(8, 18, 14), look=(14, 26), L_clav=-12.0, R_clav=8.0,
               R=dict(calm['R'], wrist=add(calm['R']['wrist'], (0.30, 0.28, -0.05))),
               L=dict(calm['L'], wrist=add(calm['L']['wrist'], (-0.12, -0.12, 0.05))),
               L_foot=add(S['L_foot'], (0, 0, 0, 25, 0, 0)), R_foot=add(S['R_foot'], (0, 0, 0, 10, 0, 0)))
    # 前へ引かれる：膝が抜ける
    pulled = P(struck, hip=(-0.02, -0.34, 0.16), hip_rot=(4, 20, 6), chest=(6, 24, 8), look=(8, 30), L_clav=-10.0, R_clav=4.0,
               R=dict(calm['R'], wrist=add(calm['R']['wrist'], (0.15, -0.05, 0.10))),
               L=dict(calm['L'], wrist=add(calm['L']['wrist'], (-0.05, -0.15, 0.08))),
               L_foot=(-0.14, -0.12, 0, 50, 0, 0), R_foot=(0.15, -0.10, 6, 55, 0, 0), **knees)
    # 両膝をつき、うなだれる（左肩は落ちたまま）
    kneel = P(S, hip=(0.0, -0.52, 0.10), hip_rot=(2, 12, 4), chest=(4, 18, 8), look=(6, 34), L_clav=-10.0, R_clav=0.0,
              R=dict(S['R'], wrist=add(S['R']['wrist'], (0.02, -0.15, 0.0))),
              L=dict(S['L'], wrist=add(S['L']['wrist'], (0.04, -0.22, 0.0))),
              L_foot=(-0.13, -0.32, 0, 80, 0, 0), R_foot=(0.13, -0.32, 0, 80, 0, 0), **knees)
    sway = P(kneel, hip_rot=(5, 9, 6), chest=(2, 14, 10), look=(10, 26))
    # 立ち上がる：右足を前へ出して片膝立ち → 立つ
    one = P(kneel, hip=(0.0, -0.46, 0.02), hip_rot=(6, 12, 0), chest=(0, 6, 0), look=(0, 6), L_clav=0.0,
            R=dict(S['R']), L=dict(S['L']),
            L_foot=(-0.13, -0.36, 2, 80, 0, 0), R_foot=(0.16, 0.30, 10, 0, 0, 0), L_knee=(0, -0.2, 1), R_knee=(0.1, 0, 1))
    rise = P(one, hip=(0.0, -0.20, 0.08), hip_rot=(8, 14, 0), chest=(2, 4, 0), L_foot=(-0.14, -0.16, 4, 40, 0, 0), R_foot=(0.16, 0.26, 12, 0, 0, 0),
             L_knee=(0, 0, 1))
    end = P(S, **base_k)
    return [(0.0, calm, None), (0.08, struck, 'o'), (0.28, pulled, 'io'), (0.50, kneel, 'io'), (1.20, sway, 'io'), (1.90, kneel, 'io'),
            (2.20, kneel, 'l'), (2.46, one, 'io'), (2.70, rise, 'io'), (2.95, end, 'o')]


# ======================= まとめて作る =======================
def build(rig, has_shield, made_by_name, group=None):
    """返り値：[(ゲームの名前, action, 情報)]。made_by_name：今までに作った動き（名前 → action）"""
    out = []
    CARRY_NOW[0] = CARRY.get(group)
    base = ready(has_shield)
    # しゃがみ歩きの腰の高さ：しゃがみ（その場）の最初の姿に合わせる
    import bpy
    T = rig.T
    T.animation_data.action = made_by_name['crouch']
    bpy.context.scene.frame_set(0)
    crouch_hip = T.pose.bones['Hip'].head.z
    T.animation_data.action = None
    hip_u = (crouch_hip - rig.rest_h['Hip'].z) / rig.K + 0.03
    fn, dur, spd = crouch_walk_fn(hip_u, has_shield)
    out.append(make_clip(rig, 'crouch_walk', fn, dur, loop=True, speed=spd * rig.K))
    ku = prone_up_keys(has_shield)
    out.append(make_clip(rig, 'prone_up', lambda t: sample(ku, t), ku[-1][0]))
    for d, a in DIRS.items():
        k = hit_light_keys(base, a)
        out.append(make_clip(rig, f'hit_l_{d}', lambda t, k=k: sample(k, t), k[-1][0]))
        k, shift = hit_heavy_keys(base, a)
        name, act, meta = make_clip(rig, f'hit_h_{d}', lambda t, k=k: sample(k, t), k[-1][0])
        meta['shift'] = round(shift * rig.K, 4)
        out.append((name, act, meta))
        k, shift = stagger_keys(base, a, has_shield)
        name, act, meta = make_clip(rig, f'stagger_{d}', lambda t, k=k: sample(k, t), k[-1][0])
        meta['shift'] = round(shift * rig.K, 4)
        out.append((name, act, meta))
    if has_shield:
        for heavy, name in ((False, 'guard_l'), (True, 'guard_h')):
            k = guard_keys(heavy)
            out.append(make_clip(rig, name, lambda t, k=k: sample(k, t), k[-1][0]))
        for name, k in (('sb_bash', bash_keys()), ('sb_push', push_keys()), ('sb_parry', parry_keys())):
            out.append(make_clip(rig, name, lambda t, k=k: sample(k, t), k[-1][0]))
        fn, dur, spd = charge_fn()
        out.append(make_clip(rig, 'sb_charge', fn, dur, speed=spd * rig.K))
    # 壁際を歩く（右へ・左へ）
    for side in ('r', 'l'):
        fn, dur, spd = cover_walk_fn(side, has_shield)
        out.append(make_clip(rig, f'cover_walk_{side}', fn, dur, loop=True, speed=spd * rig.K))
    # 横歩き（右へ・左へ）
    for side in ('r', 'l'):
        fn, dur, spd = strafe_fn(side, has_shield)
        out.append(make_clip(rig, f'strafe_{side}', fn, dur, loop=True, speed=spd * rig.K))
    # 普通の走り（ゆっくり大きく）と、全速力（前傾で全力）
    for name, mk in (('jog', jog_fn), ('sprint', sprint_fn)):
        fn, dur, spd = mk(has_shield)
        out.append(make_clip(rig, name, fn, dur, loop=True, speed=spd * rig.K))
    # 扉を開ける・閉める
    kd = door_keys(has_shield)
    out.append(make_clip(rig, 'door', lambda t: sample(kd, t), kd[-1][0]))
    # 梯子：上る・下りる（上るのを逆に流す）・掴まって止まる（上る途中の姿のまま）
    fn, dur, spd = ladder_fn(has_shield)
    out.append(make_clip(rig, 'ladder_up', fn, dur, loop=True, speed=spd * rig.K))
    out.append(make_clip(rig, 'ladder_down', lambda t, fn=fn, dur=dur: fn(dur - t), dur, loop=True, speed=spd * rig.K))
    hold = fn(dur * 0.25)
    out.append(make_clip(rig, 'ladder_idle', lambda t, hold=hold: hold, 1.0, loop=True))
    # その場で回る（右回り・左回り）
    for side in ('r', 'l'):
        fn, dur = turn_fn(side, has_shield)
        name, act, meta = make_clip(rig, f'turn_{side}', fn, dur, loop=True)
        meta['turn'] = TURN_DEG_S
        out.append((name, act, meta))
    # 背刺・致命攻撃をされる側（前の暗殺の動きを使い回す：背刺・滑斬・鈍器。2026-12-05 に前からの致命の一撃 crit_v を足した）
    for name, k in (('as_back_v', as_back_v_keys(has_shield)), ('as_slide_v', as_slide_v_keys(has_shield)),
                    ('as_blunt_v', as_blunt_v_keys(has_shield)), ('crit_v', crit_v_keys(has_shield)),
                    ('supine_up', supine_up_keys(has_shield))):
        out.append(make_clip(rig, name, lambda t, k=k: sample(k, t), k[-1][0]))
    # 耕屍の技を受ける（2026-12-05）：二撃目で吹き飛ばされる（blown）・拘束攻撃で引き倒されて両膝をつく（hooked_v）・
    # 強擊で地面に叩きつけられて突っ伏す（slam_v）・處刑人の蹴りで尻もちをつく（sit_v。2026-12-12）
    for name, k in (('blown', blown_keys(has_shield)), ('hooked_v', hooked_v_keys(has_shield)), ('slam_v', slam_v_keys(has_shield)),
                    ('sit_v', sit_v_keys(has_shield))):
        out.append(make_clip(rig, name, lambda t, k=k: sample(k, t), k[-1][0]))
    # 崩し（楯・武器を大きく弾かれる。2026-12-05）
    k, shift = guard_break_keys(has_shield)
    name, act, meta = make_clip(rig, 'guard_break', lambda t, k=k: sample(k, t), k[-1][0])
    meta['shift'] = round(shift * rig.K, 4)
    out.append((name, act, meta))
    # 這う・伏せ・伏せる：顔をまっすぐ前（水平）へ
    for n in ('crawl', 'prone', 'prone_down'):
        if n in made_by_name:
            level_head(rig, made_by_name[n], 0.0, 1.0)
    return out
