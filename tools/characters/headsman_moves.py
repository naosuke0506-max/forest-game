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


def c1_keys(A, S):
    """一撃目（1.15 秒）：右へひねって右の後ろへ引き（0.30 秒）、右から左へ横に薙ぐ（刃が当たるのは 0.42〜0.68 秒）。切る縁は左（薙ぐ向き）"""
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


def c2_keys(A, S, start):
    """二撃目（1.35 秒）：頭の上へ振りかぶり（0.40〜0.48 秒）、前へ振り下ろして（0.55 秒）、押し付けて削る（〜0.85 秒）。切る縁は前・下"""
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

    def make(name, keys, loop=False):
        _, act, _ = make_clip(rig, name + '__ik', lambda t, k=keys: sample(k, t), keys[-1][0], loop)
        out[name] = act

    k1, follow = c1_keys(A, S)
    make('hs_c1', k1)
    make('hs_c2', c2_keys(A, S, follow))
    make('hs_charge', charge_keys(A, S))
    make('hs_spin', spin_keys(A, S))
    make('hs_roar', roar_keys(A, S))
    make('hs_crit', crit_keys(A, S))
    make('hs_frenzy', roar_keys(A, S, 1.5, 1.6))
    make('hs_idle', [(0.0, S, None), (1.5, P(S, hip=(0.0, -0.085, 0.0), chest=(-4, 10, 0)), 'io'), (3.0, S, 'io')], loop=True)
    # 歩きの腕：構えたまま、少しだけ上下に揺れる（脚は Meshy の歩き。creatures.json の walk・back の arms）
    make('hs_hold', [(0.0, S, None), (0.75, P(S, chest=(-4, 10, 2)), 'io'), (1.5, S, 'io'), (2.25, P(S, chest=(-4, 10, -2)), 'io'), (3.0, S, 'io')], loop=True)
    return out
