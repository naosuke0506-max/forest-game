# 斧屍（クリーチャー）の手斧の技の動きを、斧屍の骨に直接付ける（Blender 4.2。tools/characters/build_creature.py から呼ぶ開発用の道具。2026-12-05）
#
#   斧屍は、誦屍が召喚する屍の 1 つ（利用者の指示 2026-12-05「耕屍以外にも斧屍も召喚できる」）。技は Claude の案
#   （docs/DESIGN.md「クリーチャーとボス（案）」の「近くでは手斧で素早く 2 回叩く」）：
#     ax_c1：右肩の上へ振りかぶり、斜め上から前へ素早く叩き下ろす（当たりは 0.28 秒）
#     ax_c2：一撃目の後、体を左へひねって溜め、手斧を左から右へ横に払う（当たりは 0.26 秒）
#     ax_crit：致命攻撃（正面から。無防備な相手へ）：頭上へ振りかぶり、首元へ叩き込んで、倒れる相手へ押し込んで引き抜く（当たりは 0.86 秒）
#     ax_frenzy：發狂（2026-12-06。利用者の指示「誦屍が讀經をしたら、範囲内の屍は強制的に狂信モーションを行う」）：かがんでから、
#       背を反らして手斧を高く突き上げ、左手を広げて天を仰ぎ、震えながら叫ぶ（1.5 秒。game/data.js の CREATURE_RULES.frenzy）
#     ax_throw：投斧（2026-12-11。利用者の指示「斧屍も実装して」＝操作できるように。技は Claude の案）：体を右へひねって手斧を頭の後ろへ振りかぶり、
#       左手で狙って、左足を踏み出しながら肩の上から投げる（手を離すのは 0.50 秒。手斧はゲームが飛ばし、手からは消える）
#     ax_leap：跳斬（同じ日）：深くかがんで手斧を腰の後ろへ引き、跳んで（0.30〜0.78 秒。高さと前へ進むのはゲームの f.lift と踏み込み）
#       空中で頭の上へ振りかぶり、着く時（0.80 秒）に前の地面へ叩き下ろす
#   当たる時刻は game/data.js の CREATURES.hatchet.moves・crit と同じにする
#
#   手斧（assets/weapons/hand_axe.glb）：右手の持ち手の点（socket_R）から、親指の側へ柄の先（頭）、刃は拳の甲の向き。
#   左手は空いている（体の前で釣り合いを取る）。書き方は farmer_moves.py の鍬と同じ（振りの軸 axis × 柄の向き＝刃の向き）
import math
from ik_rig import *   # noqa: F401,F403
from mathutils import Vector


def hd(a, e=0.0):
    """胸から見た向き：a 度（前 0・右が正）、e 度（上が正）"""
    a, e = math.radians(a), math.radians(e)
    return (math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))


class Axe:
    """斧屍の体の寸法（休みの姿勢から測る）で、片手持ちの書き方を作る"""

    def __init__(self, rig):
        h, K = rig.rest_h, rig.K
        self.sh = -h['R_Upperarm'].x / K       # 肩の幅の半分（m）
        self.ar = rig.AR / K                    # 腕の長さ（m）

    def arm(self, hand, d, yaw=0.0, pole=(0.6, -1, -0.2), axis=(1, 0, 0)):
        """右手の持ち手 hand（m。両肩の真ん中から、胸の向きで 右・上・前）と柄の向き d（頭の側）。
        axis：振りの軸（胸の向き。右 (1,0,0) なら縦に振り下ろす、上 (0,1,0) なら左から右へ横に払う）。刃は axis × 柄の向き"""
        dn = Vector(d).normalized()
        rh = Vector(hand) - Vector((self.sh, 0, 0))
        e = Vector(axis).normalized().cross(dn)
        if e.length < 0.2:
            e = Vector((1, 0, 0)).cross(dn)
        e.normalize()
        return {'grip': rot_y(tuple(rh / self.ar), yaw), 'blade': rot_y(tuple(dn), yaw), 'edge': rot_y(tuple(e), yaw),
                'pole': rot_y(pole, yaw)}

    def pose(self, base, yaw, chest, hand, d, lw=(-0.12, -0.78, 0.30), hip=None, pitch=None, pole=(0.6, -1, -0.2),
             lpole=(-0.6, -1, 0.1), axis=(1, 0, 0), **kw):
        """腰の向き yaw（度）・胸のひねり chest（yaw, pitch, roll）。hand・d・axis は胸の向き（腰＋胸のひねり）で書く。
        lw：左手首（左肩から、腕の長さの割合で 右・上・前）"""
        yt = yaw + chest[0]
        R = self.arm(hand, d, yt, pole, axis)
        L = {'wrist': rot_y(lw, yt), 'pole': rot_y(lpole, yt)}
        out = P(base, hip_rot=(yaw, base['hip_rot'][1] if pitch is None else pitch, 0), chest=chest, R=R, L=L, **kw)
        if hip is not None:
            out['hip'] = hip
        return out


def stance(A):
    """構え：猫背で膝を曲げ、左足が前。手斧は右の腰の前で、頭を前へ少し立てて持つ。左手は体の前に浮かせる"""
    base = {
        'hip': (0.0, -0.08, 0.0), 'hip_rot': (12, 14, 0), 'chest': (-6, 12, 0), 'look': (0, 0), 'look_k': 0.85,
        'R_clav': 0.0, 'L_clav': 0.0,
        'L_foot': (-0.16, 0.16, 4, 0, 0), 'R_foot': (0.19, -0.18, 26, 0, 0),
    }
    base['R'] = A.arm((0.24, -0.30, 0.28), hd(10, 40), 6)
    base['L'] = {'wrist': rot_y((-0.05, -0.62, 0.42), 6), 'pole': rot_y((-0.6, -1, 0.1), 6)}
    return base


def c1_keys(A, S):
    """一撃目：右肩の上へ振りかぶり、左足を少し踏み出しながら斜め上から前へ叩き下ろす"""
    wind = A.pose(S, 26, (14, 0, 0), (0.24, 0.22, -0.02), hd(150, 42), hip=(0.0, -0.06, -0.02), pitch=8, pole=(1, 0.3, -0.3),
                  lw=(-0.10, -0.45, 0.55), look=(-8, -2), R_clav=16.0,
                  L_foot=(-0.16, 0.24, 4, 0, 0.05))
    hit = A.pose(S, -8, (-10, 20, 0), (0.04, -0.06, 0.60), hd(-10, -16), axis=(1, 0.25, 0), hip=(0.0, -0.13, 0.06), pitch=22,
                 pole=(0.6, -1, 0), lw=(-0.20, -0.80, 0.10), look=(0, 10),
                 L_foot=(-0.16, 0.30, 4, 0, 0))
    follow = A.pose(hit, -16, (-16, 24, 0), (-0.12, -0.38, 0.32), hd(-40, -62), axis=(1, 0.25, 0), hip=(0.0, -0.15, 0.06), pitch=24,
                    pole=(0.4, -1, 0.3), lw=(-0.25, -0.85, -0.05))
    hold = P(follow, hip=(0.0, -0.14, 0.05))
    keys = [(0.0, S, None), (0.14, wind, 'io'), (0.28, hit, 'i'), (0.40, follow, 'o'), (0.52, hold, 'io'),
            (0.78, P(S, L_foot=(-0.16, 0.22, 4, 0, 0)), 'io')]
    return keys, follow


def c2_keys(A, S, start):
    """二撃目：体を左へひねって手斧を左の後ろへ引き（溜め）、右へ横に払う"""
    X = (0.15, 1.0, 0)   # 振りの軸：ほぼ縦（左から右へ横に払う）
    coil = A.pose(S, -22, (-18, 10, 0), (-0.26, -0.02, 0.18), hd(-125, 12), axis=X, hip=(0.0, -0.11, 0.0), pitch=12,
                  pole=(0.2, -0.6, 0.8), lw=(-0.05, -0.75, -0.15), look=(16, 0), R_clav=6.0,
                  L_foot=(-0.16, 0.22, 4, 0, 0), R_foot=(0.19, -0.18, 26, 0, 0))
    hit = A.pose(S, 6, (6, 14, 0), (0.10, -0.06, 0.52), hd(15, 2), axis=X, hip=(0.0, -0.13, 0.04), pitch=14,
                 pole=(0.8, -0.8, -0.2), lw=(-0.22, -0.72, 0.20), look=(-4, 4))
    follow = A.pose(hit, 24, (18, 14, 0), (0.36, -0.10, 0.22), hd(105, -4), axis=X, hip=(0.0, -0.13, 0.03), pitch=14,
                    pole=(1, -0.4, -0.4), lw=(-0.20, -0.70, 0.30), look=(-14, 4))
    hold = P(follow, hip=(0.0, -0.12, 0.02))
    keys = [(0.0, start, None), (0.12, coil, 'io'), (0.26, hit, 'l'), (0.38, follow, 'o'), (0.52, hold, 'io'), (0.80, S, 'io')]
    return keys


def crit_keys(A, S):
    """致命攻撃（正面から。無防備な相手へ）：頭上へ振りかぶって溜め、相手の首元へ斜めに叩き込み、仰向けに倒れる相手へ
    押し込んで、ねじって引き抜く（される側は crit_v。叩き込む時刻から倒れ始める）"""
    raise_ = A.pose(S, 10, (4, -6, 0), (0.12, 0.40, 0.02), hd(170, 55), hip=(0.0, -0.05, -0.04), pitch=-2, pole=(1, 0.4, -0.2),
                    lw=(-0.15, 0.10, 0.45), look=(0, -12), R_clav=20.0, L_clav=10.0)
    top = P(raise_, hip=(0.0, -0.07, -0.06), look=(0, -8))
    hit = A.pose(S, -4, (-6, 18, 0), (0.06, -0.02, 0.56), hd(-6, -22), hip=(0.0, -0.14, 0.10), pitch=20, pole=(0.6, -1, 0),
                 lw=(-0.20, -0.65, 0.35), look=(0, 12), L_foot=(-0.16, 0.30, 4, 0, 0), R_foot=(0.19, -0.16, 24, 20, 0))
    press = A.pose(hit, -4, (-6, 30, 0), (0.06, -0.26, 0.52), hd(-4, -52), hip=(0.0, -0.24, 0.15), pitch=32, look=(0, 26))
    twist = A.pose(press, 10, (6, 30, 0), (0.08, -0.32, 0.46), hd(20, -60), hip=(0.0, -0.27, 0.15), pitch=32, look=(-4, 28))
    pull = A.pose(S, -4, (0, 6, 0), (0.18, -0.06, 0.22), hd(30, 30), hip=(0.0, -0.14, -0.02), pitch=8, pole=(0.6, -1, 0.3),
                  look=(0, 10), L_foot=(-0.16, 0.24, 4, 0, 0))
    keys = [(0.0, S, None), (0.30, raise_, 'io'), (0.66, top, 'io'), (0.80, P(top, hip=(0.0, -0.05, 0.0)), 'i'), (0.86, hit, 'l'),
            (1.02, press, 'o'), (1.24, twist, 'io'), (1.46, pull, 'io'), (1.80, S, 'io')]
    return keys


def throw_keys(A, S):
    """投斧（1.0 秒）：右へひねって手斧を頭の後ろへ振りかぶり、左手を前へ伸ばして狙い（0.30 秒）、
    左足を踏み出しながら肩の上から前へ投げ（手を離すのは 0.50 秒）、腕を左下へ振り抜いて（0.64 秒）構えに戻る"""
    wind = A.pose(S, 34, (18, -8, 0), (0.18, 0.30, -0.22), hd(175, 25), hip=(0.0, -0.08, -0.06), pitch=0, pole=(1, 0.2, -0.6),
                  lw=(0.10, -0.05, 0.85), lpole=(-0.8, -0.6, 0.0), look=(-30, -6), R_clav=18.0,
                  L_foot=(-0.16, 0.18, 4, 0, 0.06), R_foot=(0.19, -0.20, 30, 0, 0))
    cock = P(wind, hip=(0.0, -0.10, -0.08), look=(-32, -4))
    rel = A.pose(S, -4, (-8, 6, 0), (0.12, 0.28, 0.52), hd(5, 30), hip=(0.0, -0.10, 0.08), pitch=14, pole=(0.8, -0.6, -0.2),
                 lw=(-0.30, -0.55, 0.20), look=(4, 0), R_clav=10.0,
                 L_foot=(-0.16, 0.34, 4, 0, 0), R_foot=(0.19, -0.16, 26, 25, 0))
    follow = A.pose(S, -22, (-16, 28, 0), (-0.22, -0.40, 0.34), hd(-60, -40), hip=(0.0, -0.15, 0.10), pitch=26, pole=(0.3, -1, 0.4),
                    lw=(-0.30, -0.80, -0.10), look=(10, 18),
                    L_foot=(-0.16, 0.34, 4, 0, 0), R_foot=(0.19, -0.14, 26, 35, 0))
    back = P(S, L_foot=(-0.16, 0.24, 4, 0, 0))
    return [(0.0, S, None), (0.30, wind, 'io'), (0.42, cock, 'io'), (0.50, rel, 'i'), (0.64, follow, 'o'), (0.80, back, 'io'), (1.0, S, 'io')]


def leap_keys(A, S):
    """跳斬（1.55 秒）：深くかがんで手斧を腰の後ろへ引き（0.26 秒）、伸び上がって跳び（0.30 秒）、空中で脚をたたみ、
    背を反らして手斧を頭の上へ振りかぶり（0.52 秒）、振り下ろしながら落ちて（0.72 秒）、着く時に前の地面へ叩き込む（0.80 秒）。
    低くかがんだまま一呼吸おき（〜1.10 秒）、手斧を引き抜いて構えに戻る"""
    crouch = A.pose(S, 14, (6, 34, 0), (0.30, -0.42, -0.20), hd(165, -25), hip=(0.0, -0.30, -0.04), pitch=34, pole=(0.8, -0.8, -0.4),
                    lw=(-0.10, -0.75, -0.30), look=(0, 30),
                    L_foot=(-0.18, 0.16, 4, 0, 0), R_foot=(0.20, -0.20, 26, 20, 0))
    spring = A.pose(S, 6, (2, 4, 0), (0.24, 0.10, -0.10), hd(170, 20), hip=(0.0, 0.0, 0.04), pitch=8, pole=(1, 0, -0.5),
                    lw=(-0.10, -0.20, 0.70), look=(0, 0),
                    L_foot=(-0.16, 0.14, 4, 30, 0.10), R_foot=(0.19, -0.26, 26, 50, 0.16))
    apex = A.pose(S, 4, (0, -14, 0), (0.14, 0.48, -0.08), hd(178, 55), hip=(0.0, -0.02, 0.0), pitch=-4, pole=(1, 0.5, -0.3),
                  lw=(-0.15, 0.10, 0.70), lpole=(-0.8, -0.4, 0.0), look=(0, -10), R_clav=22.0, L_clav=8.0,
                  L_foot=(-0.16, 0.22, 4, 20, 0.34), R_foot=(0.19, -0.12, 20, 40, 0.42))
    fall = A.pose(S, 0, (-4, 4, 0), (0.10, 0.40, 0.30), hd(40, 70), axis=(1, 0.1, 0), hip=(0.0, -0.04, 0.04), pitch=10, pole=(1, 0.2, -0.3),
                  lw=(-0.20, -0.30, 0.55), look=(0, 4), R_clav=14.0,
                  L_foot=(-0.16, 0.26, 4, 10, 0.24), R_foot=(0.19, -0.10, 20, 20, 0.28))
    chop = A.pose(S, -4, (-6, 36, 0), (0.06, -0.50, 0.62), hd(-4, -58), axis=(1, 0.1, 0), hip=(0.0, -0.36, 0.12), pitch=40,
                  pole=(0.6, -1, 0), lw=(-0.30, -0.70, 0.20), look=(0, 30),
                  L_foot=(-0.20, 0.30, 4, 0, 0), R_foot=(0.22, -0.18, 26, 30, 0))
    sit = P(chop, hip=(0.0, -0.38, 0.12), look=(0, 26))
    pull = A.pose(S, -4, (0, 10, 0), (0.20, -0.10, 0.24), hd(30, 34), hip=(0.0, -0.16, 0.0), pitch=12, pole=(0.6, -1, 0.3),
                  look=(0, 10), L_foot=(-0.18, 0.24, 4, 0, 0))
    return [(0.0, S, None), (0.26, crouch, 'io'), (0.34, spring, 'o'), (0.52, apex, 'io'), (0.72, fall, 'i'), (0.80, chop, 'l'),
            (0.92, P(chop, hip=(0.0, -0.40, 0.12)), 'o'), (1.10, sit, 'io'), (1.32, pull, 'io'), (1.55, S, 'io')]


def frenzy_keys(A, S):
    """發狂（1.5 秒）：かがんで手斧を胸に引き寄せ（0.22 秒）、背を反らして手斧を高く突き上げ左手を広げ（0.42 秒）、震えて叫び（〜1.06 秒）、
    前へうなだれて（1.24 秒）構えに戻る"""
    curl = A.pose(S, 6, (0, 30, 0), (0.14, -0.16, 0.24), hd(10, 60), hip=(0.0, -0.17, 0.02), pitch=26, lw=(0.25, -0.50, 0.40), look=(0, 32))

    def burst(j=0.0, k=0.0):
        return A.pose(S, 0, (j * 120, -18 + k * 40, j * 260), (0.34 + j * 0.6, 0.42 - abs(j), 0.06), hd(15, 78), hip=(0.0, -0.04 - abs(k) * 0.4, -0.05),
                      pitch=-6, pole=(1, 0.3, -0.4), lw=(-0.80 - j * 2, 0.40 + j, 0.12), lpole=(-1, 0.3, -0.2), look=(j * 200, -40 + k * 60),
                      R_clav=22.0, L_clav=22.0)
    keys = [(0.0, S, None), (0.22, curl, 'io'), (0.42, burst(), 'o')]
    t = 0.42
    for i in range(7):
        t += 0.09
        j = (0.03 if i % 2 else -0.03) * (1 - i / 9)
        keys.append((round(t, 3), burst(j, 0.06 if i % 3 == 1 else 0.0), 'l'))
    slump = A.pose(S, 8, (-4, 32, 0), (0.22, -0.40, 0.20), hd(10, 20), hip=(0.0, -0.17, 0.04), pitch=24, lw=(-0.15, -0.85, 0.20), look=(0, 30))
    keys += [(1.24, slump, 'io'), (1.50, S, 'io')]
    return keys


def build(rig):
    """斧屍の手斧の技を作る。返り値：{ 名前: action }（build_creature.py が骨の姿として読み直し、指の握りなどを足す）"""
    A = Axe(rig)
    S = stance(A)
    out = {}

    def make(name, keys, loop=False):
        _, act, _ = make_clip(rig, name + '__ik', lambda t, k=keys: sample(k, t), keys[-1][0], loop)
        out[name] = act

    k1, follow = c1_keys(A, S)
    make('ax_c1', k1)
    make('ax_c2', c2_keys(A, S, follow))
    make('ax_crit', crit_keys(A, S))
    make('ax_frenzy', frenzy_keys(A, S))
    make('ax_throw', throw_keys(A, S))
    make('ax_leap', leap_keys(A, S))
    make('ax_idle', [(0.0, S, None), (1.5, P(S, hip=(0.0, -0.09, 0.0), chest=(-6, 14, 0)), 'io'), (3.0, S, 'io')], loop=True)
    return out
