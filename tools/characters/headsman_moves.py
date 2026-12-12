# 處刑人（クリーチャー）のチェーンソーの技の動きを、處刑人の骨に直接付ける（Blender 4.2。tools/characters/build_creature.py から呼ぶ開発用の道具。2026-12-11）
#
#   處刑人は、利用者の案（docs/DESIGN.md「クリーチャーとボス（案）」：タフで強靭な、屈強な処刑人。チェーンソーかノコギリを持ち、頭は隠れている）。
#   利用者の指示（2026-12-11「斧屍とチェーンソー男も実装してください」）。技の姿は Claude の案：
#     hs_c1：連擊の一撃目。体を右へひねって溜め、チェーンソーを右から左へ横に薙ぐ（刃が当たっている間 0.42〜0.68 秒、何度も削る）
#     hs_c2：連擊の二撃目。頭の上へ振りかぶり、前へ振り下ろして、そのまま押し付けて削る（0.55〜0.85 秒）
#     hs_charge：突進（長押し）。腰を落として溜め、チェーンソーを前へ突き出したまま突っ込む（体を運ぶのはゲーム。刃が当たるのは 0.45〜1.0 秒）
#     hs_spin：轟回（必殺ボタン）。右へ大きくひねって溜め、チェーンソーを外へ突き出したまま、左回りに 2 回まわる（0.45〜1.55 秒。まわり全部）
#     hs_roar：咆哮（操ボタン）。チェーンソーを頭の上へ掲げ、背を反らして吹かす（エンジンの音で、まわりの英雄がすくむ。0.60 秒）
#     hs_crit：致命攻撃（正面から。無防備な相手へ）。右足で胸を蹴って仰向けに倒し（0.35 秒）、頭の上へ振りかぶって、倒れた相手へ振り下ろす（1.45 秒）
#     hs_frenzy：發狂（誦屍の讀經）。チェーンソーを掲げて吹かしながら、震えて叫ぶ（1.5 秒。game/data.js の CREATURE_RULES.frenzy）
#     hs_hold：歩きの腕（チェーンソーを両手で腰の前に構えた姿。build_creature.py が Meshy の歩きの脚と合わせる＝creatures.json の arms）
#   当たる時刻は game/data.js の CREATURES.headsman.moves・crit と同じにする
#
#   チェーンソー（assets/weapons/chainsaw.glb）：右手は後ろの取っ手（socket_R）。持ち手の向きで +Z が刃（ガイドバーの先）・+X が切る縁（下）。
#   左手は上の前の取っ手（weapons.json の front を持ち手の向きに直した FRONT。ik_rig.py の L の 'front'）。
#   書き方は hatchet_moves.py の手斧と同じ（振りの軸 axis × 刃の向き＝切る縁の向き。前の取っ手は切る縁と反対の側）
import math
from ik_rig import *   # noqa: F401,F403
from mathutils import Vector

# 前の取っ手：右手の持ち手の点から、持ち手の向き（+X 切る縁・+Z 刃）で m（weapons.json の chainsaw.front は刃が -Z の向きなので、Z を裏返す）
FRONT = (-0.166, 0.0, 0.365)


def hd(a, e=0.0):
    """胸から見た向き：a 度（前 0・右が正）、e 度（上が正）"""
    a, e = math.radians(a), math.radians(e)
    return (math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))


class Saw:
    """處刑人の体の寸法（休みの姿勢から測る）で、チェーンソーの両手持ちの書き方を作る"""

    def __init__(self, rig):
        h, K = rig.rest_h, rig.K
        self.sh = -h['R_Upperarm'].x / K       # 肩の幅の半分（m）
        self.ar = rig.AR / K                    # 腕の長さ（m）

    def arms(self, mid, d, yaw=0.0, pole=(0.6, -1, -0.2), lpole=(-0.6, -1, -0.2), axis=(1, 0, 0)):
        """両手の真ん中 mid（m。両肩の真ん中から、胸の向きで 右・上・前）と刃の向き d から、右手と左手の書き方。
        axis：振りの軸（胸の向き。右 (1,0,0) なら縦に振る＝切る縁が下・前、上 (0,1,0) なら左から右へ、下 (0,-1,0) なら右から左へ横に薙ぐ）"""
        dn = Vector(d).normalized()
        e = Vector(axis).normalized().cross(dn)
        if e.length < 0.2:
            e = Vector((1, 0, 0)).cross(dn)
        e.normalize()
        off = dn * FRONT[2] - e * FRONT[0]          # 右手 → 左手（前の取っ手）
        rh = Vector(mid) - off / 2 - Vector((self.sh, 0, 0))
        R = {'grip': rot_y(tuple(rh / self.ar), yaw), 'blade': rot_y(tuple(dn), yaw), 'edge': rot_y(tuple(e), yaw), 'pole': rot_y(pole, yaw)}
        L = {'front': FRONT, 'bar': 1.0, 'roll': 0.0, 'pole': rot_y(lpole, yaw)}
        return R, L

    def pose(self, base, yaw, chest, mid, d, hip=None, pitch=None, pole=(0.6, -1, -0.2), lpole=(-0.6, -1, -0.2), axis=(1, 0, 0), **kw):
        """腰の向き yaw（度）・胸のひねり chest（yaw, pitch, roll）。mid・d・axis は胸の向き（腰＋胸のひねり）で書く"""
        yt = yaw + chest[0]
        R, L = self.arms(mid, d, yt, pole, lpole, axis)
        out = P(base, hip_rot=(yaw, base['hip_rot'][1] if pitch is None else pitch, 0), chest=chest, R=R, L=L, **kw)
        if hip is not None:
            out['hip'] = hip
        return out


def stance(A):
    """構え：脚を広く開いて腰を落とし、チェーンソーを腰の前に両手で構える（刃は前へ少し上向き。切る縁は下）"""
    base = {
        'hip': (0.0, -0.07, 0.0), 'hip_rot': (8, 10, 0), 'chest': (-4, 8, 0), 'look': (0, 2), 'look_k': 0.85,
        'R_clav': 0.0, 'L_clav': 0.0,
        'L_foot': (-0.20, 0.16, -6, 0, 0), 'R_foot': (0.22, -0.16, 22, 0, 0),
    }
    base['R'], base['L'] = A.arms((0.06, -0.34, 0.36), hd(-4, 10), 4)
    return base


def c1_keys_v1(A, S):
    """（2026-12-11。2026-12-12 に c1_keys へ作り直した。使っていない）一撃目（1.15 秒）：右へひねって右の後ろへ引き（0.30 秒）、右から左へ横に薙ぐ（刃が当たるのは 0.42〜0.68 秒）。切る縁は左（薙ぐ向き）"""
    X = (0.12, -1.0, 0)
    wind = A.pose(S, 34, (24, 6, 0), (0.30, -0.18, 0.22), hd(80, 2), axis=X, hip=(0.0, -0.09, -0.02), pitch=8, pole=(1, -0.3, -0.6),
                  lpole=(-0.4, -1, 0.4), look=(-6, 0), L_foot=(-0.20, 0.20, -6, 0, 0.04), R_foot=(0.24, -0.18, 30, 0, 0))
    hit = A.pose(S, 18, (14, 8, 0), (0.24, -0.14, 0.46), hd(36, 0), axis=X, hip=(0.0, -0.11, 0.03), pitch=12, look=(0, 2),
                 L_foot=(-0.20, 0.26, -6, 0, 0))
    mid = A.pose(S, 0, (0, 10, 0), (0.00, -0.13, 0.56), hd(-8, 0), axis=X, hip=(0.0, -0.12, 0.05), pitch=14, look=(0, 2))
    end = A.pose(S, -24, (-20, 10, 0), (-0.26, -0.16, 0.42), hd(-58, -2), axis=X, hip=(0.0, -0.12, 0.04), pitch=14, pole=(0.4, -1, 0.4),
                 lpole=(-1, -0.6, -0.2), look=(4, 2))
    follow = A.pose(S, -30, (-26, 12, 0), (-0.30, -0.24, 0.28), hd(-84, -8), axis=X, hip=(0.0, -0.12, 0.03), pitch=14, pole=(0.3, -1, 0.5),
                    lpole=(-1, -0.6, -0.4), look=(6, 4))
    keys = [(0.0, S, None), (0.30, wind, 'io'), (0.42, hit, 'i'), (0.55, mid, 'l'), (0.68, end, 'l'), (0.85, follow, 'o'),
            (1.15, S, 'io')]
    return keys, follow


def c2_keys_v1(A, S, start):
    """（2026-12-11。2026-12-12 に c2_keys へ作り直した。使っていない）二撃目（1.35 秒）：頭の上へ振りかぶり（0.40〜0.48 秒）、前へ振り下ろして（0.55 秒）、押し付けて削る（〜0.85 秒）。切る縁は前・下"""
    raise_ = A.pose(S, 8, (4, -10, 0), (0.08, 0.30, 0.10), hd(0, 72), hip=(0.0, -0.05, -0.04), pitch=0, pole=(1, 0.2, -0.4),
                    lpole=(-1, 0.2, -0.3), look=(0, -8), R_clav=14.0, L_clav=10.0)
    top = A.pose(S, 8, (4, -14, 0), (0.06, 0.36, 0.04), hd(0, 86), hip=(0.0, -0.05, -0.06), pitch=-2, pole=(1, 0.2, -0.4),
                 lpole=(-1, 0.2, -0.3), look=(0, -6), R_clav=16.0, L_clav=12.0)
    chop = A.pose(S, -2, (-2, 24, 0), (0.04, -0.10, 0.52), hd(0, -14), hip=(0.0, -0.12, 0.07), pitch=20, look=(0, 10),
                  L_foot=(-0.20, 0.30, -6, 0, 0))
    press = A.pose(S, -2, (-2, 32, 0), (0.04, -0.28, 0.48), hd(0, -30), hip=(0.0, -0.17, 0.09), pitch=24, look=(0, 16),
                   L_foot=(-0.20, 0.30, -6, 0, 0))
    pull = A.pose(S, 2, (0, 14, 0), (0.06, -0.26, 0.38), hd(-4, 6), hip=(0.0, -0.10, 0.02), pitch=14, look=(0, 6),
                  L_foot=(-0.20, 0.22, -6, 0, 0))
    keys = [(0.0, start, None), (0.40, raise_, 'io'), (0.48, top, 'io'), (0.55, chop, 'i'), (0.70, P(chop, hip=(0.0, -0.15, 0.08)), 'l'),
            (0.85, press, 'o'), (1.05, pull, 'io'), (1.35, S, 'io')]
    return keys



# ---- 2026-12-12 に作り直した・足した動き（利用者の指示） ----
#   歩き：前は Meshy の「オークの重い歩き」（5.5 秒で 1 回り・進む速さ 0.28 m/秒）を 4.5 倍の速さで流していたので、体が左右に大きく揺れ、
#   腕だけ構えの姿に替えたチェーンソーの角度が上下にぶれた。重い歩きを手と足の位置から作る（hs_walk）
#   一撃目：前は足が止まったまま腕だけで横に振っていた → 一歩踏み込み、腰から振る（C1_STEPS）
#   二撃目：前は真上まで振り上げていた → 胸の高さに構え、低い姿勢になるまで上から下へ刻みながら切り下ろす
#   エンジン（hs_start）・蹴り（hs_kick）・轟回（hs_rush）を足した
C1_STEPS = [(0.18, 0.42, 0.45)]   # 一撃目の踏み込み（game/data.js の CREATURES.headsman.moves.c1 の steps と同じ）
WALK_T = 31 / 30                    # 歩きの 1 回り（2 歩）の秒（30 コマで割り切れる長さ＝繰り返しの継ぎ目が合う）
WALK_V = 1.26                      # 歩きの速さ（m/秒。game/data.js の headsman の speed 0.42 × 3 m/秒）
RUSH = (0.40, 2.00, 5.0)           # 轟回で前へ進む [始め, 終わり, m]（data.js の spin の lungeAt・lunge と同じ）


def stepped(t0, t1, dist):
    """ゲームが体を前へ運ぶ分（game/combat.js の claw の steps と同じ：始めに速く、終わりにゆっくり）。t 秒までに進んだ m"""
    def moved(t):
        u = min(1.0, max(0.0, (t - t0) / (t1 - t0)))
        return dist * (1 - (1 - u) * (1 - u))
    return moved


def gait_foot(phase, x, yaw0, stride, duty, lift):
    """歩き・走りの足（右, 前, 向き, かかと, 浮き）。phase 0〜1：0 でかかとが着き（前）、duty で離れる（後ろ）。
    着いている間は同じ速さで後ろへ流れ（地面に止まって見える）、離れている間は浮いて前へ運ぶ"""
    phase %= 1.0
    if phase < duty:
        u = phase / duty
        z = stride / 2 - stride * u
        heel = 30 * max(0.0, (u - 0.72) / 0.28)
        return (x, z, yaw0, heel, 0.0)
    u = (phase - duty) / (1 - duty)
    k = u * u * (3 - 2 * u)
    z = -stride / 2 + stride * k
    heel = 30 * max(0.0, 1 - u / 0.6)
    return (x, z, yaw0, heel, lift * math.sin(math.pi * u))


def walk_fn(A, S):
    """重い歩き（1.03 秒で 2 歩）：腰を落とし、着く足に体重を乗せて少し沈み、腰は振る脚の側へ少し回る。
    胸は腰と逆へ回して、チェーンソーの向きを前に保つ（構えがぶれない）"""
    duty = 0.62
    stride = WALK_V * WALK_T * duty

    def fn(t):
        u = (t / WALK_T) % 1.0
        c = math.cos(4 * math.pi * u)
        y = -0.115 + 0.035 * (1 - c) / 2                       # 両足が着いた時に低く
        x = -0.035 * math.sin(2 * math.pi * (u - 0.06))          # 着いている足の上へ体重
        yaw = 8 - 7 * math.sin(2 * math.pi * (u - 0.06))         # 振る脚の側へ腰が回る
        cy = -4 - (yaw - 8) * 0.9                                # 胸は逆へ回す（チェーンソーは前のまま）
        roll = 3 * math.sin(2 * math.pi * (u - 0.06))
        p = A.pose(S, yaw, (cy, 10, roll), (0.06, -0.34 + 0.012 * c, 0.36), hd(-4, 10), hip=(x, y, 0.0), pitch=12, look=(0, 2),
                   L_foot=gait_foot(u, -0.20, -6, stride, duty, 0.11), R_foot=gait_foot(u - 0.5, 0.22, 16, stride, duty, 0.11))
        return p
    return fn


def c1_keys(A, S):
    """一撃目（1.15 秒。利用者の指示「一歩前進を忘れずに、手打ちっぽくなってるので修正」）：右へ大きくひねって溜めながら左足を一歩踏み込み、
    左足が着くと腰から先に左へほどき、腕とチェーンソーが後からついてきて右から左へ横に薙ぐ（刃が当たるのは 0.42〜0.68 秒）。
    右のかかとを上げて返し、振り切った後で後ろに残った右足を引き寄せる。体はゲームが前へ運ぶ（C1_STEPS）"""
    X = (0.12, -1.0, 0)
    a = stepped(*C1_STEPS[0])
    Rb = -0.16 - C1_STEPS[0][2]
    wind = A.pose(S, 42, (28, 6, 0), (0.32, -0.18, 0.18), hd(86, 2), axis=X, hip=(0.04, -0.10, -0.02), pitch=8, pole=(1, -0.3, -0.6),
                  lpole=(-0.4, -1, 0.4), look=(-8, 0), L_foot=(-0.20, 0.16, -6, 0, 0.08), R_foot=(0.22, -0.16 - a(0.30), 30, 0, 0))
    hit = A.pose(S, 14, (6, 8, 0), (0.30, -0.16, 0.42), hd(50, 0), axis=X, hip=(0.0, -0.13, 0.04), pitch=12, look=(0, 2),
                 L_foot=(-0.20, 0.16, -6, 0, 0), R_foot=(0.22, Rb, 26, 10, 0))
    mid = A.pose(S, -18, (-10, 10, -4), (0.10, -0.14, 0.56), hd(18, 0), axis=X, hip=(-0.03, -0.14, 0.06), pitch=14, look=(0, 2),
                 L_foot=(-0.20, 0.16, -10, 0, 0), R_foot=(0.22, Rb, 10, 34, 0, 20))
    end = A.pose(S, -40, (-24, 12, -6), (-0.16, -0.16, 0.46), hd(-20, -2), axis=X, hip=(-0.05, -0.14, 0.05), pitch=14, pole=(0.4, -1, 0.4),
                 lpole=(-1, -0.6, -0.2), look=(-6, 2), L_foot=(-0.20, 0.16, -16, 0, 0), R_foot=(0.20, Rb, -6, 50, 0, 35))
    follow = A.pose(S, -48, (-28, 12, -6), (-0.24, -0.24, 0.30), hd(-40, -8), axis=X, hip=(-0.05, -0.14, 0.04), pitch=14, pole=(0.3, -1, 0.5),
                    lpole=(-1, -0.6, -0.4), look=(-10, 4), L_foot=(-0.20, 0.16, -16, 0, 0), R_foot=(0.20, Rb, -6, 50, 0, 35))
    mid2 = P(S, R_foot=(0.22, (Rb - 0.16) / 2, 20, 10, 0.09), hip=(0.0, -0.10, 0.02))
    keys = [(0.0, S, None), (0.30, wind, 'io'), (0.42, hit, 'i'), (0.55, mid, 'l'), (0.68, end, 'l'), (0.85, follow, 'o'),
            (0.98, mid2, 'io'), (1.15, S, 'io')]
    fn = plant(keys, [('R', C1_STEPS[0][0], C1_STEPS[0][1], C1_STEPS[0][2], -0.16)])
    return keys, fn, follow


def c2_keys(A, S, start):
    """二撃目（1.4 秒。利用者の指示「上に上げすぎているので、胸あたりにしてください。低い姿勢になるくらい上から下までチェーンソーで切り刻みます」）：
    後ろに残った右足を引き寄せながら、チェーンソーを胸の高さに構え（刃は前へ少しだけ上向き。0.48 秒）、0.55 秒から腰を落としながら
    上から下へ、小刻みに押し引きして刻み下ろし（〜0.95 秒）、深くかがんで止まる。切る縁は前・下"""
    lift = A.pose(S, 6, (2, 4, 0), (0.04, -0.12, 0.38), hd(0, 16), hip=(0.0, -0.06, -0.02), pitch=6, pole=(1, 0.0, -0.4),
                  lpole=(-1, 0.0, -0.3), look=(0, -2), R_clav=8.0, L_clav=6.0, R_foot=(0.22, -0.10, 20, 0, 0))
    top = A.pose(S, 6, (2, 2, 0), (0.04, -0.08, 0.42), hd(0, 20), hip=(0.0, -0.05, -0.03), pitch=4, pole=(1, 0.0, -0.4),
                 lpole=(-1, 0.0, -0.3), look=(0, -4), R_clav=10.0, L_clav=8.0, R_foot=(0.22, -0.10, 20, 0, 0))

    def cut(u, j=0.0):
        """u：0（胸の高さ）〜1（低い所）。j：押し引きの小刻み（−1〜1）"""
        return A.pose(S, 4 - 6 * u, (0, 4 + 30 * u, 0), (0.04, -0.08 - 0.50 * u + 0.03 * j, 0.46 + 0.06 * u + 0.04 * j), hd(0, 14 - 56 * u + 4 * j),
                      hip=(0.0, -0.07 - 0.27 * u, 0.02 + 0.12 * u), pitch=8 + 26 * u, look=(0, 2 + 26 * u),
                      L_foot=(-0.22, 0.24, -6, 0, 0), R_foot=(0.24, -0.12, 22, 10 * u, 0))
    keys = [(0.0, start, None), (0.14, P(lift, R_foot=(0.22, -0.40, 20, 0, 0.08)), 'io'), (0.30, lift, 'io'), (0.48, top, 'io'), (0.55, cut(0), 'i')]
    n = 8
    for i in range(1, n + 1):
        u = i / n
        keys.append((round(0.55 + 0.40 * u, 3), cut(u, 1 if i % 2 else -1), 'l'))
    low = cut(1.0)
    keys += [(1.10, P(low, hip=(0.0, -0.33, 0.13)), 'o'), (1.40, S, 'io')]
    return keys


def start_keys(A, S):
    """エンジンをかける（1.1 秒。2026-12-12。利用者の指示「エンジンをかけるボタンを用意してください」。姿は Claude の案）：
    チェーンソーを右の下へ振り下ろし（0.25 秒）、体ごと胸の高さへ引き上げてエンジンをかけ（0.42 秒。ゲームは 0.45 秒にかかる）、
    震えながら吹かして（〜0.85 秒）構えに戻る"""
    down = A.pose(S, 18, (10, 16, 0), (0.20, -0.50, 0.22), hd(10, -10), hip=(0.0, -0.17, -0.02), pitch=20, pole=(0.8, -0.8, -0.4),
                  look=(0, 14), L_foot=(-0.20, 0.16, -6, 0, 0), R_foot=(0.22, -0.16, 22, 0, 0))

    def rev(j=0.0):
        return A.pose(S, -2 + j * 30, (-4 + j * 20, -4, j * 50), (0.06, -0.12 + abs(j) * 0.5, 0.34), hd(-4, 24 + j * 60), hip=(0.0, -0.04, -0.02),
                      pitch=4, look=(j * 40, -6), R_clav=8.0, L_clav=6.0)
    keys = [(0.0, S, None), (0.25, down, 'io'), (0.42, rev(), 'o')]
    t, i = 0.42, 0
    while t + 0.06 < 0.85:
        t += 0.06
        keys.append((round(t, 3), rev(0.04 if i % 2 else -0.04), 'l'))
        i += 1
    keys += [(1.10, S, 'io')]
    return keys


def kick_keys(A, S):
    """蹴り（1.0 秒。2026-12-12。利用者の指示「右足でヤンキーキックをして尻もちを付かせます」）：右の膝を高く抱え上げ（0.20 秒）、
    体を後ろへ反らしながら足の裏で前へ押し蹴り（0.34 秒に当たる）、足を引いて（0.48 秒）下ろし（0.62 秒）、構えに戻る。
    チェーンソーは右の腰の前に提げたまま"""
    hold = dict(mid=(0.10, -0.30, 0.30), d=hd(-6, 6))
    chamber = A.pose(S, 12, (2, 0, 0), hold['mid'], hold['d'], hip=(0.0, -0.05, -0.05), pitch=-4, look=(0, 6),
                     L_foot=(-0.18, 0.12, -6, 0, 0), R_foot=(0.16, 0.24, 10, 30, 0.62), R_knee=(0.1, 0.7, 1))
    kick = A.pose(S, 16, (4, -8, 0), (0.12, -0.24, 0.26), hd(-8, 10), hip=(0.0, -0.03, -0.12), pitch=-20, look=(0, 12),
                  L_foot=(-0.18, 0.06, -6, 0, 0), R_foot=(0.12, 0.82, 2, -60, 0.78), R_knee=(0.1, 0.5, 1))
    back = A.pose(S, 12, (2, 0, 0), hold['mid'], hold['d'], hip=(0.0, -0.05, -0.05), pitch=-4, look=(0, 8),
                  L_foot=(-0.18, 0.12, -6, 0, 0), R_foot=(0.18, 0.28, 12, 10, 0.36), R_knee=(0.1, 0.7, 1))
    land = A.pose(S, 8, (0, 6, 0), hold['mid'], hold['d'], hip=(0.0, -0.10, 0.0), pitch=8, look=(0, 4),
                  L_foot=(-0.20, 0.16, -6, 0, 0), R_foot=(0.22, -0.08, 20, 0, 0))
    keys = [(0.0, S, None), (0.20, chamber, 'io'), (0.34, kick, 'o'), (0.42, P(kick, hip=(0.0, -0.03, -0.11)), 'io'), (0.52, back, 'io'),
            (0.64, land, 'io'), (1.0, S, 'io')]
    return keys


def rush_keys(A, S):
    """轟回（2.4 秒。2026-12-12。利用者の指示「スーパーアーマーとなり、乱暴にチェーンソーを振り回しながら突進します。前に向かって前進しながら、
    チェーンソーを何回も振り回します」）：腰を落として右の後ろへ引き（0.30 秒）、0.40〜2.00 秒は前へ走りながら（体を運ぶのはゲーム。足は rush_fn）、
    右上から左下・左下から右上へ斜めに 6 回振り回す（振りの端は横、間に体の前を通る）。振りごとに体ごと大きくひねる。走り終えたら低く構えて止まる。
    切る縁は振る向きに向け、振りの端では下へ向けてつなぐ（刃が裏返るのを、遅い端で済ませる）"""
    wind = A.pose(S, 34, (22, 12, 0), (0.30, -0.10, 0.22), hd(84, 10), axis=(0.12, -1.0, 0), hip=(0.0, -0.16, -0.04), pitch=14,
                  pole=(1, -0.3, -0.6), lpole=(-0.4, -1, 0.4), look=(-10, 6))

    def end(sgn, high):
        up, el = (0.12, 14) if high else (-0.14, -22)
        d = hd(38 * sgn, el)
        ax = tuple(Vector(d).cross(Vector((0, -1, 0))))
        right = sgn > 0
        return A.pose(S, 24 * sgn, (16 * sgn, 12, -5 * sgn), (0.30 * sgn, -0.16 + up, 0.38), d, axis=ax, hip=(0.0, -0.13, 0.08), pitch=16,
                      pole=(1, -0.3, -0.4) if right else (0.4, -1, 0.4), lpole=(-0.4, -1, 0.4) if right else (-1, -0.6, -0.2), look=(-8 * sgn, 6))

    def mid(left):
        X = (0.12, -1.0, 0) if left else (0.12, 1.0, 0)
        return A.pose(S, 0, (0, 12, 0), (0.04, -0.18, 0.56), hd(0, -4), axis=X, hip=(0.0, -0.13, 0.09), pitch=16,
                      pole=(0.7, -0.8, 0.0), lpole=(-0.7, -0.8, 0.0), look=(0, 6))
    t0, t1, n = RUSH[0], RUSH[1], 6
    dt = (t1 - t0) / n
    keys = [(0.0, S, None), (0.30, wind, 'io'), (t0, end(1, True), 'i')]
    for i in range(n):
        left = i % 2 == 0                      # 偶数番目：右上から左下へ、奇数番目：左下から右上へ
        keys.append((round(t0 + dt * (i + 0.5), 3), mid(left), 'l'))
        keys.append((round(t0 + dt * (i + 1), 3), end(-1 if left else 1, not left), 'o' if i == n - 1 else 'io'))
    settle = A.pose(S, 0, (0, 18, 0), (0.08, -0.30, 0.40), hd(-6, 4), hip=(0.0, -0.17, 0.04), pitch=18, look=(0, 8))
    keys += [(2.18, settle, 'io'), (2.40, S, 'io')]
    return keys


def rush_fn(A, S, keys):
    """轟回の足：走っている間（RUSH の始め〜終わり）は、走りの足（0.5 秒で 2 歩）で地面を蹴る。前後は姿勢の足へなめらかに戻す"""
    t0, t1, dist = RUSH
    v = dist / (t1 - t0)
    T, duty = 0.5, 0.42
    stride = v * T * duty

    def fn(t):
        p = sample(keys, t)
        if t0 - 0.1 < t < t1 + 0.12:
            w = min(1.0, (t - (t0 - 0.1)) / 0.1, ((t1 + 0.12) - t) / 0.12)
            u = (t - t0) / T
            lf = gait_foot(u, -0.20, -4, stride, duty, 0.16)
            rf = gait_foot(u - 0.5, 0.22, 12, stride, duty, 0.16)
            for side, ft in (('L', lf), ('R', rf)):
                cur = list(p[side + '_foot']) + [0, 0, 0]
                p[side + '_foot'] = tuple(cur[k] * (1 - w) + ft[k] * w for k in range(5))
            hip = list(p['hip'])
            hip[1] += 0.03 * w * math.cos(4 * math.pi * u)
            p['hip'] = tuple(hip)
        return p
    return fn


def plant(keys, plants):
    """踏み込みの間に着いている足（plants：[(左右, 始め, 終わり, 進む m, 始めの前の位置)]）を、ゲームが体を運ぶのに合わせて後ろへ流す"""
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

def charge_keys(A, S):
    """突進（1.6 秒）：腰を落として右の腰へ引き（0.25 秒）、前へ突き出して（0.45 秒）、そのまま大股で突っ込み（〜0.95 秒。体を運ぶのはゲーム）、構えに戻る"""
    coil = A.pose(S, 16, (10, 4, 0), (0.16, -0.30, 0.12), hd(0, 8), hip=(0.0, -0.15, -0.07), pitch=6, look=(0, 0),
                  L_foot=(-0.20, 0.14, -6, 0, 0), R_foot=(0.22, -0.26, 26, 25, 0))

    def run(lead, k):
        lf = (-0.18, 0.42, -6, 0, 0) if lead == 'L' else (-0.18, -0.30, -6, 35, 0.06)
        rf = (0.20, -0.32, 20, 35, 0.06) if lead == 'L' else (0.20, 0.40, 14, 0, 0)
        return A.pose(S, -4 + k, (-4, 20, 0), (0.02, -0.12, 0.64), hd(0, 2), hip=(0.0, -0.11 + 0.02 * abs(k), 0.10), pitch=24, look=(0, 6),
                      L_foot=lf, R_foot=rf)
    keys = [(0.0, S, None), (0.25, coil, 'io'), (0.45, run('L', 0), 'o'), (0.62, run('R', 2), 'io'), (0.80, run('L', -2), 'io'),
            (0.95, run('R', 0), 'io'), (1.20, P(S, hip=(0.0, -0.10, 0.03), L_foot=(-0.20, 0.24, -6, 0, 0)), 'io'), (1.60, S, 'io')]
    return keys


def spin_keys(A, S):
    """轟回（2.0 秒）：右へ大きくひねって溜め（0.30 秒）、チェーンソーを右の外へ突き出したまま、左回りに 2 回まわる（0.45〜1.55 秒）。
    足は体と一緒に回し、片足ずつ浮かせて踏み替える。まわり終えたら低く構えて止まる"""
    X = (0.12, -1.0, 0)

    def turn(yaw, lift_l=0.0, lift_r=0.0, k=1.0):
        return A.pose(S, yaw, (6, 10, -6), (0.36, -0.10, 0.44), hd(72, 0), axis=X, hip=(0.0, -0.14, 0.0), pitch=12,
                      pole=(1, -0.4, -0.3), lpole=(-0.5, -1, 0.5), look=(yaw - 30, 2),
                      L_foot=foot_at((0, 0), yaw, (-0.22, 0.10, -6, 0, lift_l)), R_foot=foot_at((0, 0), yaw, (0.24, -0.10, 22, 0, lift_r)),
                      L_knee=rot_y((-0.3, 0, 1), yaw), R_knee=rot_y((0.3, 0, 1), yaw))
    wind = A.pose(S, 40, (22, 8, 0), (0.30, -0.20, 0.30), hd(92, -4), axis=X, hip=(0.0, -0.12, -0.02), pitch=8, pole=(1, -0.3, -0.6),
                  lpole=(-0.4, -1, 0.4), look=(10, 0), L_foot=(-0.20, 0.18, -6, 0, 0), R_foot=(0.24, -0.18, 30, 0, 0))
    keys = [(0.0, S, None), (0.30, wind, 'io'), (0.45, turn(24), 'i')]
    n = 14
    for i in range(1, n + 1):
        u = i / n
        yaw = 24 - 744 * u
        ph = (i % 4)
        keys.append((round(0.45 + 1.10 * u, 3), turn(yaw, 0.10 if ph == 1 else 0.0, 0.10 if ph == 3 else 0.0), 'l' if i < n else 'o'))
    settle = A.pose(S, -720, (0, 16, 0), (0.10, -0.30, 0.40), hd(-6, 4), hip=(0.0, -0.16, 0.03), pitch=16, look=(-720, 6),
                    L_foot=foot_at((0, 0), -720, (-0.22, 0.18, -6, 0, 0)), R_foot=foot_at((0, 0), -720, (0.24, -0.16, 22, 0, 0)))
    end = A.pose(S, -712, (-4, 8, 0), (0.06, -0.34, 0.36), hd(-4, 10), hip=S['hip'], pitch=S['hip_rot'][1], look=(-720, S['look'][1]),
                 L_foot=foot_at((0, 0), -720, S['L_foot']), R_foot=foot_at((0, 0), -720, S['R_foot']))
    keys += [(1.75, settle, 'o'), (2.0, end, 'io')]
    return keys


def roar_keys(A, S, dur=1.8, shake=0.6):
    """咆哮（1.8 秒）：チェーンソーを頭の上へ掲げ（0.35 秒）、背を反らして吹かし（0.60〜1.30 秒は震える）、下ろして構えに戻る。
    發狂（1.5 秒）も同じ姿で、震えを大きくする"""
    def up(j=0.0, k=0.0):
        return A.pose(S, j * 40, (j * 30, -16 + k * 30, j * 60), (0.12 + j * 0.2, 0.30, 0.20), hd(4, 74), hip=(0.0, -0.06, -0.05), pitch=-4,
                      pole=(1, 0.2, -0.4), lpole=(-1, 0.2, -0.3), look=(j * 80, -28 + k * 40), R_clav=18.0, L_clav=14.0)
    t1 = 0.35 * dur / 1.8
    keys = [(0.0, S, None), (t1, up(), 'io')]
    t = t1
    end = dur - 0.5 * dur / 1.8
    i = 0
    while t + 0.08 < end:
        t += 0.08
        j = (shake if i % 2 else -shake) * 0.05 * (1 - (t - t1) / (end - t1) * 0.5)
        keys.append((round(t, 3), up(j, 0.05 if i % 3 == 1 else 0.0), 'l'))
        i += 1
    keys += [(round(end + 0.2 * dur / 1.8, 3), P(up(), hip=(0.0, -0.08, 0.0)), 'io'), (dur, S, 'io')]
    return keys


def crit_keys(A, S):
    """致命攻撃（2.4 秒。正面から。無防備な相手へ）：右足で相手の胸を蹴り（0.35 秒。される側は crit_v で仰向けに倒れ始める）、
    頭の上へ振りかぶって溜め（0.70〜1.20 秒）、一歩踏み込んで倒れた相手へ振り下ろし（1.45 秒）、押し付けて（〜1.85 秒）引き上げる"""
    kick_up = A.pose(S, 4, (0, 4, 0), (0.12, -0.24, 0.24), hd(-10, 30), hip=(0.0, -0.04, -0.06), pitch=0, look=(0, 6),
                     L_foot=(-0.18, 0.10, -6, 0, 0), R_foot=(0.18, 0.30, 4, 0, 0.42))
    kick = A.pose(S, 6, (0, 0, 0), (0.12, -0.22, 0.20), hd(-12, 36), hip=(0.0, -0.03, -0.10), pitch=-4, look=(0, 8),
                  L_foot=(-0.18, 0.06, -6, 0, 0), R_foot=(0.16, 0.62, 2, -30, 0.55))
    back = A.pose(S, 4, (0, 6, 0), (0.10, -0.24, 0.26), hd(-8, 24), hip=(0.0, -0.08, -0.02), pitch=6, look=(0, 12),
                  L_foot=(-0.18, 0.10, -6, 0, 0), R_foot=(0.20, 0.10, 10, 0, 0))
    raise_ = A.pose(S, 6, (2, -10, 0), (0.08, 0.32, 0.10), hd(0, 76), hip=(0.0, -0.05, -0.04), pitch=0, pole=(1, 0.2, -0.4),
                    lpole=(-1, 0.2, -0.3), look=(0, 14), R_clav=16.0, L_clav=12.0, L_foot=(-0.18, 0.10, -6, 0, 0), R_foot=(0.20, 0.06, 10, 0, 0))
    top = P(raise_, hip=(0.0, -0.06, -0.07))
    chop = A.pose(S, -2, (-2, 40, 0), (0.04, -0.42, 0.62), hd(0, -40), hip=(0.0, -0.26, 0.16), pitch=34, look=(0, 30),
                  L_foot=(-0.18, 0.46, -6, 0, 0), R_foot=(0.22, -0.10, 20, 30, 0))
    press = A.pose(S, -2, (-2, 44, 0), (0.04, -0.50, 0.60), hd(0, -48), hip=(0.0, -0.30, 0.17), pitch=36, look=(0, 34),
                   L_foot=(-0.18, 0.46, -6, 0, 0), R_foot=(0.22, -0.10, 20, 30, 0))
    pull = A.pose(S, 2, (0, 14, 0), (0.06, -0.24, 0.40), hd(-4, 14), hip=(0.0, -0.12, 0.04), pitch=14, look=(0, 12),
                  L_foot=(-0.20, 0.24, -6, 0, 0))
    keys = [(0.0, S, None), (0.22, kick_up, 'io'), (0.35, kick, 'i'), (0.55, back, 'o'), (0.85, raise_, 'io'), (1.20, top, 'io'),
            (1.36, P(top, hip=(0.0, -0.05, 0.0)), 'i'), (1.45, chop, 'l'), (1.62, P(chop, hip=(0.0, -0.28, 0.16)), 'o'), (1.85, press, 'io'),
            (2.10, pull, 'io'), (2.40, S, 'io')]
    return keys


def build(rig):
    """處刑人のチェーンソーの技を作る。返り値：{ 名前: action }（build_creature.py が骨の姿として読み直し、指の握りなどを足す）"""
    A = Saw(rig)
    S = stance(A)
    out = {}

    def make(name, keys, loop=False, fn=None, dur=None):
        _, act, _ = make_clip(rig, name + '__ik', fn or (lambda t, k=keys: sample(k, t)), dur or keys[-1][0], loop)
        out[name] = act

    k1, f1, follow = c1_keys(A, S)
    make('hs_c1', k1, fn=f1)
    make('hs_c2', c2_keys(A, S, follow))
    make('hs_charge', charge_keys(A, S))      # 前の強攻撃（突進）。2026-12-12 から蹴りに替わり、使っていない
    make('hs_spin', spin_keys(A, S))          # 前の轟回（その場で 2 回まわる）。2026-12-12 から hs_rush に替わり、使っていない
    make('hs_roar', roar_keys(A, S))          # 前の咆哮。2026-12-12 に利用者の指示で無くし、使っていない
    make('hs_crit', crit_keys(A, S))
    make('hs_frenzy', roar_keys(A, S, 1.5, 1.6))
    make('hs_start', start_keys(A, S))
    make('hs_kick', kick_keys(A, S))
    kr = rush_keys(A, S)
    make('hs_rush', kr, fn=rush_fn(A, S, kr))
    make('hs_walk', None, loop=True, fn=walk_fn(A, S), dur=WALK_T)
    make('hs_idle', [(0.0, S, None), (1.5, P(S, hip=(0.0, -0.085, 0.0), chest=(-4, 10, 0)), 'io'), (3.0, S, 'io')], loop=True)
    # 歩きの腕（2026-12-11 の歩き＝Meshy の脚と合わせた。2026-12-12 から hs_walk に替わり、使っていない）
    make('hs_hold', [(0.0, S, None), (0.75, P(S, chest=(-4, 10, 2)), 'io'), (1.5, S, 'io'), (2.25, P(S, chest=(-4, 10, -2)), 'io'), (3.0, S, 'io')], loop=True)
    return out
