# 耕屍（クリーチャー）の鍬の技の動きを、耕屍の骨に直接付ける（Blender 4.2。tools/characters/build_creature.py から呼ぶ開発用の道具。2026-12-05）
#
#   利用者の指示（2026-12-05「共通」の耕屍）：
#     通常攻撃：より早く一撃目を入れ（fm_c1）、二撃目は斜め上から斜め下へ振り下ろす、横に広い攻撃（fm_c2）。一撃目をモロに食らえば二撃目がつながる
#     強攻撃：頭上から振り下ろす。遅く簡単に避けられる（fm_heavy。Meshy の振り下ろしを溜めを長くして使う。creatures.json の warp）
#     拘束攻撃（エネルギーを使う）：かなり大きく踏み込み、勢いのまま鍬を相手の肩目掛けて振り下ろし、引き倒す（fm_hook）
#     致命攻撃（正面からだけ）：頭上へ振りかぶり、無防備な相手へ突き立てて引き抜く（fm_crit）
#     ふだんは畑を耕している（fm_till。繰り返す）
#   動きの形・時刻は Claude の案。当たる時刻は game/data.js の CREATURES.farmer.moves と同じにする
#
#   鍬（assets/weapons/hoe.glb）：右手の持ち手の点（socket_R）から、親指の側（+Z）へ 1.0 m で刃、刃は拳の甲の向き（+X）。
#   左手は柄の後ろ（柄尻の近く）を握る（ik_rig.py の hilt・grip2）。右手の拳の向きは、刃が振る向きの先に来るように決める
#   （振りの軸 axis のまわりに回すときの、刃の進む向き＝axis × 柄の向き。前腕から決める auto では、両手持ちの右の前腕が内へ向くため、
#   当たる時に刃が横を向いた）
import math
from ik_rig import *   # noqa: F401,F403
from mathutils import Vector

HILT = -0.38    # 左手：右手から柄尻の側へ 0.38 m


def hd(a, e=0.0):
    """胸から見た向き：a 度（前 0・右が正）、e 度（上が正）"""
    a, e = math.radians(a), math.radians(e)
    return (math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))


class Hoe:
    """耕屍の体の寸法（休みの姿勢から測る）で、両手持ちの書き方を作る"""

    def __init__(self, rig):
        h, K = rig.rest_h, rig.K
        self.sh = -h['R_Upperarm'].x / K       # 肩の幅の半分（m）
        self.ar = rig.AR / K                    # 腕の長さ（m）

    def arms(self, mid, d, yaw=0.0, pole=(0.6, -1, -0.2), lpole=(-0.6, -1, -0.3), axis=(1, 0, 0)):
        """両手の真ん中 mid（m。両肩の真ん中から、胸の向きで 右・上・前）と柄の向き d（頭の側）から、右手と左手の書き方。
        axis：振りの軸（胸の向き。右 (1,0,0) なら縦に振り下ろす。刃は axis × 柄の向き へ向く）"""
        dn = Vector(d).normalized()
        rh = Vector(mid) + dn * (abs(HILT) / 2) - Vector((self.sh, 0, 0))
        e = Vector(axis).normalized().cross(dn)
        if e.length < 0.2:
            e = Vector((1, 0, 0)).cross(dn)
        e.normalize()
        R = {'grip': rot_y(tuple(rh / self.ar), yaw), 'blade': rot_y(tuple(dn), yaw), 'edge': rot_y(tuple(e), yaw),
             'pole': rot_y(pole, yaw)}
        L = {'hilt': HILT, 'grip2': 1.0, 'slide': 1.0, 'roll': 0.0, 'pole': rot_y(lpole, yaw)}
        return R, L

    def pose(self, base, yaw, chest, mid, d, hip=None, pitch=None, pole=(0.6, -1, -0.2), lpole=(-0.6, -1, -0.3), axis=(1, 0, 0), **kw):
        """腰の向き yaw（度）・胸のひねり chest（yaw, pitch, roll）。mid・d・axis は胸の向き（腰＋胸のひねり）で書く"""
        yt = yaw + chest[0]
        R, L = self.arms(mid, d, yt, pole, lpole, axis)
        out = P(base, hip_rot=(yaw, base['hip_rot'][1] if pitch is None else pitch, 0), chest=chest, R=R, L=L, **kw)
        if hip is not None:
            out['hip'] = hip
        return out


def stance(H):
    """構え：猫背で膝を曲げ、左足が前。鍬は体の前で斜めに持ち、刃を右上へ立てる"""
    base = {
        'hip': (0.0, -0.08, 0.0), 'hip_rot': (16, 12, 0), 'chest': (-8, 14, 0), 'look': (0, 0), 'look_k': 0.85,
        'R_clav': 0.0, 'L_clav': 0.0,
        'L_foot': (-0.17, 0.14, 2, 0, 0), 'R_foot': (0.20, -0.20, 28, 0, 0),
    }
    R, L = H.arms((0.02, -0.30, 0.30), hd(30, 50), 8)
    base['R'], base['L'] = R, L
    return base


def stepped(t0, t1, dist):
    """ゲームが体を前へ運ぶ分（game/combat.js の claw の steps と同じ：始めに速く、終わりにゆっくり）。t 秒までに進んだ m"""
    def moved(t):
        u = min(1.0, max(0.0, (t - t0) / (t1 - t0)))
        return dist * (1 - (1 - u) * (1 - u))
    return moved


def plant(keys, plants):
    """keys の姿勢のうち、踏み込みの間に着いている足（plants：[(左右 'L'・'R', 始め, 終わり, 進む m, 始めの前の位置)]）を、
    ゲームが体を運ぶのに合わせて後ろへ流す（地面に止まって見える）。返り値：時刻 → 姿勢"""
    def fn(t):
        p = sample(keys, t)
        for side, t0, t1, dist, z0 in plants:
            if t0 <= t <= t1:
                ft = list(p[side + '_foot']) + [0, 0, 0]
                ft[1] = z0 - stepped(t0, t1, dist)(t)
                ft[4] = 0.0
                p[side + '_foot'] = tuple(ft[:5])
        return p
    return fn


# 一撃目・二撃目の踏み込み（game/data.js の CREATURES.farmer.moves の steps と同じ：[始め, 終わり, 進む m]）
C1_STEPS = [(0.02, 0.30, 0.5), (0.66, 0.98, 0.5)]
C2_STEPS = [(0.16, 0.42, 0.5)]


def c1_keys(H, S):
    """一撃目（2026-12-05 に作り直した。利用者の指示「振り上げるのと同時に右足を踏み込み、振り下ろす」）：
    右足を大きく前へ踏み出しながら鍬を頭の上へ振り上げ、右足が着くと同時に前へ振り下ろす（当たりは 0.36 秒）。
    その後、左足を前へ運んで構えに戻る（体はゲームが前へ運ぶ。C1_STEPS）"""
    a1 = stepped(*C1_STEPS[0])
    a2 = stepped(*C1_STEPS[1])
    Lz = lambda t: 0.14 - a1(t)                       # 一歩目の間、左足は着いたまま
    Rw = lambda k: -0.20 + 1.0 * k                    # 右足が地面の上で進む所（始めの体から。1.0 m 先へ）
    # 一歩目：右足を上げて前へ、鍬を右肩の上へ振り上げる
    rise = H.pose(S, 14, (6, 2, 0), (0.10, 0.12, 0.14), hd(150, 52), hip=(0.0, -0.06, 0.0), pitch=8, pole=(1, 0.3, -0.2),
                  lpole=(-0.4, -0.2, 0.6), look=(-4, 0), R_clav=12.0, L_clav=8.0,
                  L_foot=(-0.17, Lz(0.12), 2, 10, 0), R_foot=(0.19, Rw(0.35) - a1(0.12), 16, 0, 0.12))
    top = H.pose(S, 2, (2, -4, 0), (0.06, 0.28, 0.06), hd(172, 62), hip=(0.0, -0.05, 0.02), pitch=4, pole=(1, 0.4, -0.2),
                 lpole=(-0.8, 0.3, -0.2), look=(0, -6), R_clav=18.0, L_clav=14.0,
                 L_foot=(-0.17, Lz(0.22), 2, 25, 0), R_foot=(0.19, Rw(0.85) - a1(0.22), 10, 0, 0.07))
    # 右足が着く：振り下ろし始める
    land = H.pose(S, 0, (0, 4, 0), (0.04, 0.24, 0.12), hd(176, 50), hip=(0.0, -0.10, 0.06), pitch=10, pole=(1, 0.4, -0.2),
                  lpole=(-0.8, 0.3, -0.2), look=(0, -2), R_clav=16.0, L_clav=12.0,
                  L_foot=(-0.17, -0.36, 2, 30, 0), R_foot=(0.19, 0.30, 8, 0, 0))
    hit = H.pose(S, -6, (-4, 22, 0), (0.0, -0.16, 0.42), hd(4, -22), hip=(0.0, -0.17, 0.12), pitch=24, pole=(0.6, -1, 0), lpole=(-0.6, -1, 0),
                 look=(0, 8), L_foot=(-0.17, -0.36, 2, 34, 0), R_foot=(0.19, 0.30, 8, 0, 0))
    follow = H.pose(hit, -8, (-6, 26, 0), (-0.04, -0.30, 0.36), hd(-6, -46), hip=(0.0, -0.20, 0.14), pitch=26, pole=(0.5, -1, 0.2), lpole=(-0.8, -1, 0))
    hold = P(follow, hip=(0.0, -0.19, 0.13))
    # 二歩目：右足は着いたまま、左足を前へ運んで構えに戻る（鍬も構えへ）
    Lw = lambda k: -0.36 + 1.0 * k                    # 左足が地面の上で進む所（二歩目の始めの体から）
    r1 = H.pose(S, 4, (-2, 18, 0), (0.0, -0.26, 0.32), hd(10, -10), hip=(0.0, -0.15, 0.08), pitch=18, pole=(0.6, -1, 0), lpole=(-0.6, -1, 0),
                look=(0, 4), L_foot=(-0.17, Lw(0.33) - a2(0.76), 2, 0, 0.10), R_foot=(0.19, 0.30 - a2(0.76), 8, 0, 0))
    r2 = H.pose(S, 12, (-6, 15, 0), (0.02, -0.28, 0.30), hd(24, 30), hip=(0.0, -0.10, 0.02), pitch=13, look=(0, 2),
                L_foot=(-0.17, Lw(0.82) - a2(0.88), 2, 0, 0.06), R_foot=(0.19, 0.30 - a2(0.88), 16, 0, 0))
    keys = [(0.0, S, None), (0.12, rise, 'io'), (0.22, top, 'io'), (0.30, land, 'i'), (0.36, hit, 'l'), (0.48, follow, 'o'),
            (0.66, hold, 'io'), (0.76, r1, 'io'), (0.88, r2, 'io'), (0.98, P(S, R_foot=(0.20, -0.20, 28, 0, 0)), 'io'), (1.08, S, 'io')]
    fn = plant(keys, [('L', C1_STEPS[0][0], 0.30, C1_STEPS[0][2], 0.14), ('R', C1_STEPS[1][0], C1_STEPS[1][1], C1_STEPS[1][2], 0.30)])
    return keys, fn, follow


def c2_keys(H, S, start):
    """二撃目（2026-12-05 に作り直した。利用者の指示「体を右に溜めてから左足を前に踏み込ませ、左に向かって体を捻り薙ぎ払う」）：
    一撃目の後（右足が前）から、体を右へひねって鍬を右の後ろへ引き（溜め）、左足を大きく前へ踏み込みながら、
    体を左へひねって鍬を右から左へ横に薙ぎ払う（当たりは 0.50 秒）。終わりは構え（左足が前）。体はゲームが前へ運ぶ（C2_STEPS）"""
    X = (0.3, -0.95, 0)   # 振りの軸：ほぼ縦（横に薙ぐ）。少しだけ右上から左下へ
    a = stepped(*C2_STEPS[0])
    Lw = lambda k: -0.36 + 1.0 * k                    # 左足が地面の上で進む所（始めの体から。1.0 m 先へ）
    coil = H.pose(S, 40, (18, 6, 0), (0.24, -0.10, 0.04), hd(128, 14), axis=X, hip=(0.0, -0.13, -0.02), pitch=10, pole=(1, 0.2, -0.4),
                  lpole=(-0.3, -0.5, 0.7), look=(-32, 0), R_clav=10.0, L_clav=10.0,
                  L_foot=(-0.17, -0.36, 6, 32, 0), R_foot=(0.19, 0.30, 20, 0, 0))
    s1 = H.pose(S, 34, (16, 8, 0), (0.24, -0.08, 0.08), hd(122, 12), axis=X, hip=(0.0, -0.12, 0.0), pitch=12, pole=(1, 0.2, -0.4),
                lpole=(-0.3, -0.5, 0.7), look=(-28, 0), R_clav=10.0, L_clav=10.0,
                L_foot=(-0.17, Lw(0.38) - a(0.26), 4, 0, 0.12), R_foot=(0.19, 0.30 - a(0.26), 20, 0, 0))
    s2 = H.pose(S, 16, (8, 10, 0), (0.18, -0.10, 0.24), hd(78, 8), axis=X, hip=(0.0, -0.13, 0.04), pitch=14, pole=(1, -0.2, -0.3),
                lpole=(-0.4, -0.6, 0.6), look=(-12, 2), R_clav=6.0,
                L_foot=(-0.17, Lw(0.88) - a(0.36), 2, 0, 0.05), R_foot=(0.19, 0.30 - a(0.36), 20, 10, 0))
    land = P(s2, hip=(0.0, -0.15, 0.06), L_foot=(-0.17, 0.14, 2, 0, 0), R_foot=(0.19, -0.20, 22, 18, 0))
    hit = H.pose(S, -6, (-12, 12, 0), (0.0, -0.12, 0.42), hd(-6, -4), axis=X, hip=(0.0, -0.16, 0.08), pitch=16, pole=(0.7, -0.8, -0.2),
                 lpole=(-0.8, -0.8, 0.2), look=(4, 4), L_foot=(-0.17, 0.14, 2, 0, 0), R_foot=(0.20, -0.20, 22, 24, 0))
    follow = H.pose(hit, -34, (-20, 14, 0), (-0.24, -0.16, 0.26), hd(-84, -12), axis=X, hip=(0.0, -0.17, 0.06), pitch=16, pole=(0.3, -1, 0.4),
                    lpole=(-1, -0.6, 0.2), look=(18, 6))
    hold = P(follow, hip=(0.0, -0.16, 0.05))
    keys = [(0.0, start, None), (0.16, coil, 'io'), (0.26, s1, 'io'), (0.36, s2, 'io'), (0.42, land, 'i'), (0.50, hit, 'l'),
            (0.62, follow, 'o'), (0.85, hold, 'io'), (1.25, S, 'io')]
    fn = plant(keys, [('R', C2_STEPS[0][0], C2_STEPS[0][1], C2_STEPS[0][2], 0.30)])
    return keys, fn


def hook_keys(H, S):
    """拘束攻撃：身をかがめて鍬を右肩の上へ振りかぶり、大きく踏み込んで（ゲームが体を前へ運ぶ）、相手の肩へ振り下ろし、
    鍬を引いて相手を引き倒す。当たりは 0.62 秒・引き倒すのは 0.62〜0.95 秒"""
    crouch = H.pose(S, 22, (6, 6, 0), (0.12, 0.12, 0.10), hd(160, 55), hip=(0.0, -0.20, -0.04), pitch=18, pole=(1, 0.3, -0.2),
                    lpole=(-0.4, -0.2, 0.6), look=(-4, -4), R_clav=14.0, L_clav=10.0,
                    L_foot=(-0.17, 0.16, 2, 0, 0), R_foot=(0.20, -0.26, 28, 10, 0))
    # 踏み込み（体はゲームが前へ運ぶので、着いている足は後ろへ流れる）
    s1 = H.pose(crouch, 14, (4, 10, 0), (0.12, 0.14, 0.12), hd(165, 52), hip=(0.0, -0.12, 0.10), pitch=30, pole=(1, 0.3, -0.2),
                lpole=(-0.4, -0.2, 0.6), look=(0, -8), L_foot=(-0.17, 0.02, 2, 30, 0), R_foot=(0.20, 0.42, 20, 0, 0.12))
    s2 = H.pose(crouch, 10, (2, 10, 0), (0.12, 0.16, 0.14), hd(170, 50), hip=(0.0, -0.10, 0.12), pitch=30, pole=(1, 0.3, -0.2),
                lpole=(-0.4, -0.2, 0.6), look=(0, -8), L_foot=(-0.17, 0.48, 2, 0, 0.10), R_foot=(0.20, -0.10, 20, 35, 0))
    land = H.pose(crouch, 6, (0, 8, 0), (0.06, 0.20, 0.18), hd(175, 62), hip=(0.0, -0.16, 0.14), pitch=24, pole=(1, 0.3, -0.2),
                  lpole=(-0.5, -0.2, 0.5), look=(0, -6), L_foot=(-0.17, 0.44, 2, 0, 0), R_foot=(0.20, -0.34, 24, 28, 0))
    hit = H.pose(land, 0, (0, 14, 0), (0.0, 0.04, 0.44), hd(0, -8), hip=(0.0, -0.18, 0.18), pitch=22, pole=(0.6, -1, -0.2), lpole=(-0.6, -1, -0.1),
                 look=(0, 0), R_clav=4.0, L_clav=4.0)
    # 引き倒す：鍬を腰へ引き寄せ、体を後ろへ起こす
    pull = H.pose(hit, -4, (0, 2, 0), (0.0, -0.34, 0.20), hd(0, -36), hip=(0.0, -0.24, 0.0), pitch=4, pole=(0.6, -1, 0.3), lpole=(-0.6, -1, 0.3),
                  look=(0, 14), R_clav=0.0, L_clav=0.0, L_foot=(-0.17, 0.30, 2, 0, 0), R_foot=(0.20, -0.30, 24, 0, 0))
    hold = P(pull, hip=(0.0, -0.23, -0.01))
    keys = [(0.0, S, None), (0.16, crouch, 'io'), (0.30, s1, 'io'), (0.44, s2, 'io'), (0.54, land, 'o'), (0.62, hit, 'i'),
            (0.82, pull, 'o'), (1.05, hold, 'io'), (1.50, S, 'io')]
    return keys


def crit_keys(H, S):
    """致命攻撃（正面から。無防備な相手へ）：頭上へ大きく振りかぶって溜め、一歩踏み込んで相手の胸へ鍬を突き立て、
    体重をかけて押し込み、ねじって引き抜く。当たりは 0.95 秒"""
    raise_ = H.pose(S, 8, (0, -8, 0), (0.04, 0.32, 0.04), hd(176, 58), hip=(0.0, -0.05, -0.04), pitch=-2, pole=(1, 0.4, -0.2),
                    lpole=(-1, 0.4, -0.2), look=(0, -10), R_clav=18.0, L_clav=16.0)
    top = P(raise_, hip=(0.0, -0.08, -0.06), look=(0, -6))
    hit = H.pose(S, 0, (0, 24, 0), (0.0, -0.14, 0.38), hd(0, -42), hip=(0.0, -0.22, 0.14), pitch=26, pole=(0.6, -1, 0), lpole=(-0.6, -1, 0),
                 look=(0, 24), L_foot=(-0.17, 0.32, 2, 0, 0), R_foot=(0.20, -0.18, 24, 22, 0))
    press = H.pose(hit, 0, (0, 28, 0), (0.0, -0.22, 0.34), hd(0, -50), hip=(0.0, -0.27, 0.16), pitch=30, look=(0, 28))
    twist = H.pose(press, 14, (6, 22, 0), (0.0, -0.20, 0.32), hd(14, -44), hip=(0.0, -0.25, 0.14), pitch=26, look=(-4, 24))
    pull = H.pose(S, -6, (0, 4, 0), (0.0, -0.10, 0.18), hd(10, 22), hip=(0.0, -0.14, -0.02), pitch=6, pole=(0.6, -1, 0.3), lpole=(-0.6, -1, 0.3),
                  look=(0, 10), L_foot=(-0.17, 0.24, 2, 0, 0))
    keys = [(0.0, S, None), (0.32, raise_, 'io'), (0.72, top, 'io'), (0.88, P(top, hip=(0.0, -0.06, 0.0)), 'i'), (0.95, hit, 'l'),
            (1.12, press, 'o'), (1.34, twist, 'io'), (1.56, pull, 'io'), (1.95, S, 'io')]
    return keys


def till_keys(H, S):
    """畑を耕す（繰り返す）：鍬を胸の高さへ振り上げ、前の地面へ打ち込み、手前へ土を引き寄せる"""
    ground = H.pose(S, 6, (-2, 26, 0), (0.0, -0.30, 0.30), hd(2, -56), hip=(0.0, -0.18, 0.06), pitch=22, pole=(0.6, -1, 0), lpole=(-0.6, -1, 0),
                    look=(0, 30), L_foot=(-0.17, 0.18, 2, 0, 0), R_foot=(0.20, -0.20, 26, 0, 0))
    drag = H.pose(ground, 6, (-2, 24, 0), (0.0, -0.36, 0.18), hd(2, -66), hip=(0.0, -0.20, 0.0), pitch=20, look=(0, 30))
    lift = H.pose(S, 14, (2, 8, 0), (0.06, 0.02, 0.20), hd(40, 72), hip=(0.0, -0.10, 0.0), pitch=12, pole=(1, 0.2, -0.3), lpole=(-0.5, -0.4, 0.5),
                  look=(0, 16), R_clav=8.0, L_clav=6.0, L_foot=(-0.17, 0.18, 2, 0, 0), R_foot=(0.20, -0.20, 26, 0, 0))
    top = H.pose(lift, 14, (2, 4, 0), (0.08, 0.12, 0.16), hd(80, 82), hip=(0.0, -0.08, -0.02), pitch=10, look=(0, 18), R_clav=10.0, L_clav=8.0)
    keys = [(0.0, ground, None), (0.55, drag, 'io'), (1.05, lift, 'io'), (1.40, top, 'o'), (1.62, ground, 'i'), (2.20, ground, 'l')]
    return keys


def build(rig):
    """耕屍の鍬の技を作る。返り値：{ 名前: action }（build_creature.py が骨の姿として読み直し、指の握りなどを足す）"""
    H = Hoe(rig)
    S = stance(H)
    out = {}

    def make(name, keys, loop=False):
        _, act, _ = make_clip(rig, name + '__ik', lambda t, k=keys: sample(k, t), keys[-1][0], loop)
        out[name] = act

    def make_fn(name, fn, dur):
        _, act, _ = make_clip(rig, name + '__ik', fn, dur, False)
        out[name] = act

    k1, f1, follow = c1_keys(H, S)
    make_fn('fm_c1', f1, k1[-1][0])
    k2, f2 = c2_keys(H, S, follow)
    make_fn('fm_c2', f2, k2[-1][0])
    make('fm_hook', hook_keys(H, S))
    make('fm_crit', crit_keys(H, S))
    make('fm_till', till_keys(H, S), loop=True)
    return out
