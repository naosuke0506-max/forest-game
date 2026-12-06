# 誦屍（クリーチャー）の本の技の動きを、誦屍の骨に直接付ける（Blender 4.2。tools/characters/build_creature.py から呼ぶ開発用の道具。2026-12-05）
#
#   利用者の指示（2026-12-05）：誦屍を操作できるように。技の一覧は Claude の案を利用者が選んだ（「この案で」。docs/DESIGN.md「誦屍・鎖童を操作できる」）：
#     pr_c1：連擊の一撃目。右手の本を右の後ろへ引き、手のひら（本）を前に向けて、右から左へ平手で打つ（当たりは 0.30 秒）
#     pr_c2：連擊の二撃目。本を頭の上へ振り上げ、手のひら（本）を下に向けて打ち下ろす（当たりは 0.34 秒）
#     pr_c3：連擊の三撃目。左手も本に添え、胸の前から両手で前へ突き出して押し返す（当たりは 0.42 秒）
#     pr_summon：召喚。本を頭の上へ掲げ（頁を空へ）、左手を地面へ向けて屍を呼ぶ（呼ぶのは 0.95 秒）
#     pr_curse：呪い。胸の前で両手で本を開いて前へ向け（頁が勝手にめくれる＝ゲームが付ける）、震えながら溜め、前へ突き出して衝撃波（1.35 秒）
#     pr_crit：致命攻撃（正面から。無防備な相手へ）。両手で本を頭の上へ振り上げ、角で相手の頭へ打ち下ろす（当たりは 0.86 秒）
#     pr_frenzy：發狂（2026-12-06。利用者の指示「誦屍自身も発狂モーションをします」）。讀經を読み終えると、身をかがめて本を胸に寄せ、
#       はじけるように背を反らして天を仰ぎ、本を高く掲げて左手を広げ、体を震わせて叫ぶ。うなだれてから構えに戻る（1.5 秒。game/data.js の CREATURE_RULES.frenzy）
#   当たる時刻は game/data.js の CREATURES.preacher.moves・crit と同じにする
#
#   本（assets/weapons/book.glb）は右の手のひらの上（socket_book）。頁は手のひらの向き、本の背は指の向き。
#   右手は手のひらの向き palm と指の向き fingers で書く（ik_rig の持ち手の点の向き：blade＝指 × 手のひら、edge＝指）
import math
from ik_rig import *   # noqa: F401,F403
from mathutils import Vector


def hd(a, e=0.0):
    """胸から見た向き：a 度（前 0・右が正）、e 度（上が正）"""
    a, e = math.radians(a), math.radians(e)
    return (math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))


class Book:
    """誦屍の体の寸法（休みの姿勢から測る）で、本を手のひらに載せた書き方を作る"""

    def __init__(self, rig):
        h, K = rig.rest_h, rig.K
        self.sh = -h['R_Upperarm'].x / K       # 肩の幅の半分（m）
        self.ar = rig.AR / K                    # 腕の長さ（m）

    def arm(self, hand, palm, fingers, yaw=0.0, pole=(0.6, -1, -0.2)):
        """右手（両肩の真ん中から、胸の向きで 右・上・前。m）・手のひら（本の頁）の向き palm・指の向き fingers"""
        f = Vector(fingers).normalized()
        n = Vector(palm)
        n = (n - f * n.dot(f)).normalized()
        z = f.cross(n).normalized()
        rh = Vector(hand) - Vector((self.sh, 0, 0))
        return {'grip': rot_y(tuple(rh / self.ar), yaw), 'blade': rot_y(tuple(z), yaw), 'edge': rot_y(tuple(f), yaw),
                'pole': rot_y(pole, yaw)}

    def left_on(self, hand, dx=-0.16, dy=-0.04, dz=-0.02):
        """左手首を、右手の本の左の端あたりへ（両手で本を持つ）。左肩から、腕の長さの割合"""
        return ((hand[0] + dx + self.sh) / self.ar, (hand[1] + dy) / self.ar, (hand[2] + dz) / self.ar)

    def pose(self, base, yaw, chest, hand, palm, fingers, lw=(-0.10, -0.80, 0.25), hip=None, pitch=None, pole=(0.6, -1, -0.2),
             lpole=(-0.6, -1, 0.1), **kw):
        """腰の向き yaw（度）・胸のひねり chest（yaw, pitch, roll）。hand・palm・fingers は胸の向き（腰＋胸のひねり）で書く。
        lw：左手首（左肩から、腕の長さの割合で 右・上・前）"""
        yt = yaw + chest[0]
        R = self.arm(hand, palm, fingers, yt, pole)
        L = {'wrist': rot_y(lw, yt), 'pole': rot_y(lpole, yt)}
        out = P(base, hip_rot=(yaw, base['hip_rot'][1] if pitch is None else pitch, 0), chest=chest, R=R, L=L, **kw)
        if hip is not None:
            out['hip'] = hip
        return out


def stance(B):
    """構え：猫背で膝を少し曲げる。本は胸の前で開いて上へ向け（読む姿）、左手は体の横に下ろす"""
    base = {
        'hip': (0.0, -0.05, 0.0), 'hip_rot': (6, 12, 0), 'chest': (-4, 14, 0), 'look': (0, 10), 'look_k': 0.85,
        'R_clav': 0.0, 'L_clav': 0.0,
        'L_foot': (-0.14, 0.12, 4, 0, 0), 'R_foot': (0.16, -0.12, 18, 0, 0),
    }
    base['R'] = B.arm((0.10, -0.32, 0.32), (0, 1, -0.3), hd(-25, 15), 2)
    base['L'] = {'wrist': rot_y((-0.05, -0.85, 0.20), 2), 'pole': rot_y((-0.6, -1, 0.1), 2)}
    return base


def c1_keys(B, S):
    """一撃目：本を右の後ろへ引き（手のひらは前）、右から左へ平手で打つ"""
    wind = B.pose(S, 24, (18, 4, 0), (0.42, 0.02, -0.02), hd(-10, 0), hd(160, 20), hip=(0.0, -0.06, -0.02), pitch=8,
                  pole=(0.8, -0.6, -0.6), lw=(-0.05, -0.70, 0.40), look=(-10, 4), R_clav=10.0)
    hit = B.pose(S, -10, (-14, 14, 0), (0.04, -0.06, 0.52), hd(-90, 0), hd(10, 10), hip=(0.0, -0.10, 0.06), pitch=16,
                 pole=(0.6, -1, 0), lw=(-0.15, -0.80, 0.05), look=(4, 8), L_foot=(-0.14, 0.22, 4, 0, 0))
    follow = B.pose(hit, -24, (-22, 14, 0), (-0.28, -0.12, 0.30), hd(-110, -10), hd(-60, 0), hip=(0.0, -0.11, 0.05), pitch=16,
                    pole=(0.2, -1, 0.5), lw=(-0.20, -0.85, -0.05))
    keys = [(0.0, S, None), (0.15, wind, 'io'), (0.30, hit, 'i'), (0.42, follow, 'o'), (0.56, P(follow, hip=(0.0, -0.10, 0.04)), 'io'),
            (0.80, P(S, L_foot=(-0.14, 0.18, 4, 0, 0)), 'io')]
    return keys, follow


def c2_keys(B, S, start):
    """二撃目：本を頭の上へ振り上げ（手のひらは前上）、手のひら（本）を下へ向けて打ち下ろす"""
    up = B.pose(S, 8, (6, -10, 0), (0.12, 0.40, 0.06), hd(0, 70), hd(180, 60), hip=(0.0, -0.03, -0.03), pitch=0,
                pole=(1, 0.2, -0.3), lw=(-0.10, -0.55, 0.40), look=(0, -8), R_clav=18.0)
    hit = B.pose(S, -4, (-6, 24, 0), (0.06, -0.14, 0.50), (0, -1, 0.3), hd(0, -20), hip=(0.0, -0.13, 0.08), pitch=22,
                 pole=(0.6, -1, 0), lw=(-0.18, -0.80, 0.15), look=(0, 16), L_foot=(-0.14, 0.24, 4, 0, 0))
    follow = B.pose(hit, -6, (-6, 28, 0), (0.06, -0.30, 0.42), (0, -1, 0.5), hd(0, -40), hip=(0.0, -0.14, 0.08), pitch=24, look=(0, 18))
    keys = [(0.0, start, None), (0.18, up, 'io'), (0.34, hit, 'i'), (0.46, follow, 'o'), (0.60, P(follow, hip=(0.0, -0.12, 0.06)), 'io'),
            (0.86, S, 'io')]
    return keys


def c3_keys(B, S):
    """三撃目：左手も本に添え、胸に引き寄せて溜め、両手で前へ突き出して押し返す（頁を前へ）"""
    hand0 = (0.02, -0.12, 0.18)
    pull = B.pose(S, 0, (0, 2, 0), hand0, (0, 0.2, 1), (0, 1, 0), hip=(0.0, -0.09, -0.05), pitch=4,
                  pole=(0.8, -1, -0.2), lw=B.left_on(hand0), look=(0, 4), R_clav=6.0, L_clav=6.0,
                  R_foot=(0.16, -0.18, 18, 0, 0))
    hand1 = (0.02, -0.04, 0.62)
    hit = B.pose(S, 0, (0, 16, 0), hand1, (0, 0.1, 1), (0, 1, 0), hip=(0.0, -0.12, 0.12), pitch=18,
                 pole=(0.8, -1, 0), lw=B.left_on(hand1), look=(0, 8), L_foot=(-0.14, 0.32, 4, 0, 0), R_foot=(0.16, -0.10, 18, 0, 0))
    hold = B.pose(hit, 0, (0, 18, 0), (0.02, -0.06, 0.60), (0, 0.1, 1), (0, 1, 0), hip=(0.0, -0.12, 0.12), pitch=18,
                  lw=B.left_on((0.02, -0.06, 0.60)))
    keys = [(0.0, S, None), (0.24, pull, 'io'), (0.42, hit, 'l'), (0.62, hold, 'o'), (1.10, S, 'io')]
    return keys


def summon_keys(B, S):
    """召喚：本を頭の上へ掲げ（頁を空へ）、左手を前の地面へ向けて屍を呼ぶ。呼ぶのは 0.95 秒"""
    lift = B.pose(S, 0, (0, -6, 0), (0.14, 0.42, 0.12), (0, 1, 0), hd(-20, 10), hip=(0.0, -0.03, -0.03), pitch=-4,
                  pole=(1, 0.2, -0.4), lw=(-0.10, -0.45, 0.55), look=(0, -18), R_clav=22.0)
    call = B.pose(S, 0, (0, 18, 0), (0.16, 0.46, 0.20), (0, 1, 0.2), hd(-20, 20), hip=(0.0, -0.10, 0.08), pitch=20,
                  pole=(1, 0.2, -0.4), lw=(-0.05, -0.55, 0.75), lpole=(-0.6, -1, 0.3), look=(0, 22), R_clav=22.0,
                  L_foot=(-0.14, 0.26, 4, 0, 0))
    hold = P(call, hip=(0.0, -0.11, 0.09))
    keys = [(0.0, S, None), (0.45, lift, 'io'), (0.80, P(lift, hip=(0.0, -0.02, -0.04)), 'io'), (0.95, call, 'i'), (1.30, hold, 'o'),
            (1.80, S, 'io')]
    return keys


def curse_keys(B, S):
    """呪い：胸の前で両手で本を開いて前へ向け、震えながら溜め（頁が勝手にめくれる）、1.35 秒に前へ突き出して衝撃波"""
    hand0 = (0.04, -0.06, 0.34)
    hold = B.pose(S, 0, (0, 6, 0), hand0, (0, 0.15, 1), (0, 1, 0), hip=(0.0, -0.08, -0.02), pitch=8,
                  pole=(0.8, -1, -0.2), lw=B.left_on(hand0), look=(0, 0), R_clav=6.0, L_clav=6.0,
                  L_foot=(-0.16, 0.16, 4, 0, 0), R_foot=(0.18, -0.16, 18, 0, 0))
    keys = [(0.0, S, None), (0.25, hold, 'io')]
    # 溜め：小刻みに震える（本と胸が細かく揺れる）
    t = 0.25
    for i in range(8):
        t += 0.1
        j = 0.012 if i % 2 else -0.012
        h = (hand0[0] + j, hand0[1] - j * 0.5, hand0[2] + 0.02 * i / 8)
        keys.append((round(t, 3), B.pose(hold, 0, (0, 6 + i * 0.6, j * 100), h, (0, 0.15, 1), (0, 1, 0), hip=(0.0, -0.08 - 0.004 * i, -0.02),
                                          pitch=8 + i * 0.5, lw=B.left_on(h), look=(0, 0)), 'io'))
    hand1 = (0.04, 0.02, 0.66)
    thrust = B.pose(S, 0, (0, 18, 0), hand1, (0, 0.05, 1), (0, 1, 0), hip=(0.0, -0.13, 0.14), pitch=18,
                    pole=(0.8, -1, 0), lw=B.left_on(hand1), look=(0, 6), L_foot=(-0.16, 0.34, 4, 0, 0), R_foot=(0.18, -0.10, 18, 0, 0))
    keys += [(1.35, thrust, 'i'), (1.85, P(thrust, hip=(0.0, -0.13, 0.13)), 'io'), (2.40, S, 'io')]
    return keys


def crit_keys(B, S):
    """致命攻撃（正面から。無防備な相手へ）：両手で本を頭の上へ振り上げ、本の角で相手の頭へ打ち下ろす（される側は crit_v）"""
    hand0 = (0.04, 0.44, 0.04)
    raise_ = B.pose(S, 4, (2, -8, 0), hand0, (-1, 0, 0), (0, 1, 0.3), hip=(0.0, -0.04, -0.04), pitch=-2, pole=(1, 0.4, -0.2),
                    lw=B.left_on(hand0, dx=-0.10, dy=0.0, dz=0.0), lpole=(-1, 0.4, -0.2), look=(0, -14), R_clav=22.0, L_clav=20.0)
    top = P(raise_, hip=(0.0, -0.06, -0.06), look=(0, -10))
    hand1 = (0.04, -0.06, 0.56)
    hit = B.pose(S, 0, (0, 24, 0), hand1, (-1, 0, 0), (0, -0.2, 1), hip=(0.0, -0.16, 0.12), pitch=24, pole=(0.8, -1, 0),
                 lw=B.left_on(hand1, dx=-0.10, dy=0.0, dz=0.0), look=(0, 16), L_foot=(-0.14, 0.30, 4, 0, 0), R_foot=(0.16, -0.14, 18, 20, 0))
    hand2 = (0.04, -0.30, 0.50)
    press = B.pose(hit, 0, (0, 30, 0), hand2, (-1, 0, 0), (0, -0.6, 1), hip=(0.0, -0.22, 0.14), pitch=30,
                   lw=B.left_on(hand2, dx=-0.10, dy=0.0, dz=0.0), look=(0, 24))
    keys = [(0.0, S, None), (0.34, raise_, 'io'), (0.70, top, 'io'), (0.86, hit, 'i'), (1.02, press, 'o'), (1.30, P(press, hip=(0.0, -0.20, 0.12)), 'io'),
            (1.80, S, 'io')]
    return keys


def frenzy_keys(B, S):
    """發狂（1.5 秒）：かがんで本を胸に寄せ（0.22 秒）、背を反らして天を仰ぎ本を掲げ（0.42 秒）、震えて叫び（〜1.06 秒）、
    前へうなだれて（1.24 秒）構えに戻る"""
    hand0 = (0.02, -0.14, 0.20)
    curl = B.pose(S, 0, (0, 30, 0), hand0, (0, 0.2, 1), (0, 1, 0), hip=(0.0, -0.15, 0.0), pitch=22, pole=(0.8, -1, -0.2),
                  lw=(0.30, -0.45, 0.45), look=(0, 34), R_clav=4.0, L_clav=4.0,
                  L_foot=(-0.16, 0.12, 4, 0, 0), R_foot=(0.18, -0.12, 18, 0, 0))
    hand1 = (0.46, 0.40, 0.08)

    def burst(j=0.0, k=0.0):
        h = (hand1[0] + j * 0.6, hand1[1] - abs(j) * 0.4, hand1[2])
        return B.pose(S, 0, (j * 120, -20 + k * 40, j * 260), h, (0, 0.3, 1), (0.35, 1, 0), hip=(0.0, -0.03 - abs(k) * 0.4, -0.05), pitch=-8,
                      pole=(1, 0.3, -0.4), lw=(-0.78 - j * 2, 0.42 + j, 0.12), lpole=(-1, 0.3, -0.2), look=(j * 200, -40 + k * 60),
                      R_clav=24.0, L_clav=24.0, L_foot=(-0.18, 0.10, 4, 0, 0), R_foot=(0.20, -0.14, 18, 0, 0))
    keys = [(0.0, S, None), (0.22, curl, 'io'), (0.42, burst(), 'o')]
    t = 0.42
    for i in range(7):   # 震えて叫ぶ：胸と頭と手が小刻みに揺れる
        t += 0.09
        j = (0.03 if i % 2 else -0.03) * (1 - i / 9)
        keys.append((round(t, 3), burst(j, 0.06 if i % 3 == 1 else 0.0), 'l'))
    slump = B.pose(S, 0, (0, 36, 0), (0.18, -0.40, 0.22), (0, 1, 0), hd(-20, -30), hip=(0.0, -0.16, 0.04), pitch=26,
                   lw=(-0.15, -0.88, 0.25), look=(0, 34), L_foot=(-0.16, 0.12, 4, 0, 0), R_foot=(0.18, -0.12, 18, 0, 0))
    keys += [(1.24, slump, 'io'), (1.50, S, 'io')]
    return keys


def build(rig):
    """誦屍の本の技を作る。返り値：{ 名前: action }（build_creature.py が骨の姿として読み直し、指の握りなどを足す）"""
    B = Book(rig)
    S = stance(B)
    out = {}

    def make(name, keys, loop=False):
        _, act, _ = make_clip(rig, name + '__ik', lambda t, k=keys: sample(k, t), keys[-1][0], loop)
        out[name] = act

    k1, follow = c1_keys(B, S)
    make('pr_c1', k1)
    make('pr_c2', c2_keys(B, S, follow))
    make('pr_c3', c3_keys(B, S))
    make('pr_summon', summon_keys(B, S))
    make('pr_curse', curse_keys(B, S))
    make('pr_crit', crit_keys(B, S))
    make('pr_frenzy', frenzy_keys(B, S))
    return out
