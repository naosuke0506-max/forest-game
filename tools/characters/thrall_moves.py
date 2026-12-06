# 鎖童（クリーチャー）の四つ足の動きを、鎖童の骨に直接付ける（Blender 4.2。tools/characters/build_creature.py から呼ぶ開発用の道具。2026-12-05）
#
#   利用者の指示（2026-12-05）：「鎖童は基本的に四足歩行だが、攻撃時などは二足歩行に一時的になることもある」
#     th_idle：四つ足で待つ（手のひらと足の指で地面に着き、膝を深く曲げる。息をして、首をかしげる）
#     th_crawl：四つ足で歩く（右後ろ → 右前 → 左後ろ → 左前の順に 1 本ずつ出す。腰と肩を左右へ揺らす）
#     th_scuttle：四つ足で走る（両手 → 両足の順に跳ねる。背中を丸めて伸ばす）
#     th_crawl_back：四つ足で後ろへ歩く（th_crawl の足の運びを逆に）
#     th_hit・th_stagger：四つ足のままひるむ・よろめく
#   攻める時だけ立ち上がる（連擊 th_c1・th_c2＝1 回まわって鉄球を振り回す・跳躍 th_leap・縛鎖 th_bind・致命 th_crit）。
#   th_frenzy：發狂（2026-12-06。利用者の指示「誦屍が讀經をしたら、範囲内の屍は強制的に狂信モーションを行う」）：四つ足で縮こまってから、
#     後ろ足で立ち上がって背を反らし、両腕を振り上げて天を仰ぎ、震えて叫んで四つ足へ戻る（1.5 秒。game/data.js の CREATURE_RULES.frenzy）
#   技の名前と数は Claude の案を利用者が選んだ（docs/DESIGN.md「鎖童」）。当たる時刻は js/game/data.js の CREATURES.thrall.moves と同じにする
#   鎖童の腕は脚の半分ほどの長さしかないので、腰を肩より高く上げた前かがみの這い方になる（熊の這い方）
#
#   書き方は ik_rig.py（手と足の位置で体を動かす）。手は地面の上の点（wrist_w。m）で書き、手のひらを地面に伏せる（blade・edge）
import math
from ik_rig import *   # noqa: F401,F403
from mathutils import Vector


class Quad:
    """鎖童の体の寸法（休みの姿勢から測る）と、四つ足の姿の書き方"""

    def __init__(self, rig):
        self.rig = rig
        h, K = rig.rest_h, rig.K
        self.K = K
        self.hip0 = h['Hip'].z / K                               # 休みの姿勢の腰の高さ（m）
        self.leg = sum(rig.leg['L']) / K                          # 脚の長さ（m）
        self.ar = rig.AR / K                                      # 腕の長さ（m）

    def shoulders(self, pose):
        """腰と胸の姿から、両肩の地面の上の位置（右・上・前。m）を測る"""
        dummy = {'wrist': (0, -1, 0), 'pole': (0, -1, 0)}
        W, H = self.rig.solve(P(pose, R=dummy, L=dummy))
        out = {}
        for s in 'RL':
            v = H[f'{s}_Upperarm'] / self.K
            out[s] = (v.dot(RIGHT), v.dot(UP), v.dot(FWD))
        return out

    def hands(self, pose, R=(0.0, 0.0, 0.0), L=(0.0, 0.0, 0.0), spread=1.15, ahead=0.06):
        """手を地面に着ける：肩の真下より少し前・少し外。R・L：その手の（右・浮き・前）のずれ（m）"""
        sh = self.shoulders(pose)
        out = {}
        for s, d in (('R', R), ('L', L)):
            r, _, f = sh[s]
            w = (r * spread + d[0], 0.045 + d[1], f + ahead + d[2])
            sign = 1 if s == 'R' else -1
            # 手のひらを地面に伏せ、指を前（少し内）へ：持ち手の点の +Z（親指の側）は内、+X（指）は前
            blade, edge = (-sign * 0.95, 0.0, 0.3), (0.15 * sign, -0.15, 1.0)
            if d[1] > 0.01:   # 浮いた手は手首を少し曲げて前へ
                edge = (0.15 * sign, -0.6, 1.0)
            out[s] = hand_spec(s, w, (0.5 * sign, 0.3, -1.0), blade, edge, HANG[s], 1.0)
        return out


# 立った時の、垂らした手首（肩から、腕の長さの割合で 右・上・前）
HANG = {'R': (0.08, -0.86, 0.18), 'L': (-0.08, -0.86, 0.18)}


def hand_spec(s, wrist_w, pole, blade, edge, wrist, w_mix):
    """手の書き方：地面の上の点 wrist_w と、肩からの位置 wrist を w_mix で混ぜる（四つ足 1 ↔ 立つ 0）。
    手の向き：持ち手の点の +Z（親指の側）＝blade、+X（指）＝edge。左手は楯と同じ書き方（up・normal）で向ける"""
    out = {'wrist_w': wrist_w, 'wrist': wrist, 'w_mix': w_mix, 'pole': pole}
    if s == 'R':
        out.update(blade=blade, edge=edge)
    else:
        out.update(up=blade, normal=edge)
    return out


def base(Q):
    """四つ足の構え（手はまだ書かない）"""
    return {
        'hip': (0.0, 0.48 - Q.hip0, -0.02), 'hip_rot': (0, 68, 0), 'chest': (0, 30, 0),
        'look': (0, -6), 'look_k': 0.95, 'R_clav': 6.0, 'L_clav': 6.0,
        # 足：母趾球で立ち、かかとを上げる（かかとの上げ 35 度）。膝は外へ開いて前へ
        'L_foot': (-0.15, -0.02, -10, 35, 0.0, 20), 'R_foot': (0.15, -0.02, 10, 35, 0.0, 20),
        'L_knee': (-0.45, -0.1, 1), 'R_knee': (0.45, -0.1, 1),
    }


def with_hands(Q, p, R=(0.0, 0.0, 0.0), L=(0.0, 0.0, 0.0)):
    hs = Q.hands(p, R, L)
    return P(p, R=hs['R'], L=hs['L'])


def idle_fn(Q):
    """待機（3 秒）：息をして背中が上下し、首を左右へかしげる。手足は地面に着いたまま"""
    B = base(Q)

    def fn(t):
        ph = t / 3.0 * 2 * math.pi
        b = math.sin(ph)
        p = P(B, hip=(0.0, B['hip'][1] + 0.012 * b, B['hip'][2]), chest=(3 * math.sin(ph * 0.5), 30 + 2.5 * b, 0),
              look=(14 * math.sin(ph * 0.5), -6 + 4 * math.sin(ph * 2)))
        return with_hands(Q, p)
    return fn


def gait_fn(Q, dur, stride, duty, offs, lift_h, lift_f, bob, sway, back=False, bound=False):
    """歩き・走り：offs＝手足が地面に着く時の、周期の中の位置（RH 右足・RF 右手・LH 左足・LF 左手）。
    地面に着いている間は、手足は体に対して後ろへ同じ速さで流れる（地面に止まって見える）。浮いている間は前へ戻す"""
    B = base(Q)
    sgn = -1 if back else 1

    def limb(ph, off):
        q = (ph - off) % 1.0
        if q < duty:
            return sgn * stride * (0.5 - q / duty), 0.0, 0.0
        u = (q - duty) / (1 - duty)
        e = u * u * (3 - 2 * u)
        return sgn * stride * (-0.5 + e), math.sin(math.pi * u), u

    def fn(t):
        ph = (t / dur) % 1.0
        w = 2 * math.pi * ph
        rh, rf, lh, lf = (limb(ph, offs[k]) for k in ('RH', 'RF', 'LH', 'LF'))
        if bound:
            # 跳ねる：両手が着く時に背中を丸め、両足が着く時に伸ばす
            flex = math.sin(w + 0.6)
            hip = (0.0, B['hip'][1] + bob * math.sin(2 * w), B['hip'][2] + 0.05 * flex)
            rot = (0, 68 + 8 * flex, 0)
            chest = (0, 30 - 10 * flex, 0)
            look = (0, -10 + 6 * flex)
        else:
            # 歩き：体は着いている後ろ足の側へ寄り、背骨は踏み出す側へねじれる
            hip = (sway * math.sin(w), B['hip'][1] + bob * math.cos(2 * w), B['hip'][2])
            rot = (6 * math.sin(w), 68, 5 * math.sin(w))
            chest = (-9 * math.sin(w), 30 + 2 * math.cos(2 * w), -4 * math.sin(w))
            look = (5 * math.sin(w), -6)
        p = P(B, hip=hip, hip_rot=rot, chest=chest, look=look,
              R_foot=(0.15, -0.02 + rh[0], 10, 35 + 25 * rh[1], lift_f * rh[1], 20),
              L_foot=(-0.15, -0.02 + lh[0], -10, 35 + 25 * lh[1], lift_f * lh[1], 20))
        return with_hands(Q, p, R=(0.0, lift_h * rf[1], rf[0]), L=(0.0, lift_h * lf[1], lf[0]))
    return fn


# ======================= 立って攻める（連擊・跳躍・縛鎖・致命） =======================
# 鉄球の鎖は左の足首に付いている。立ち上がって左脚を振る・回る・蹴り上げると、鉄球が付いて回る（揺れはゲームの render/ball-chain.js）。
# どの技も四つ足の構えから始まり、四つ足の構えへ戻る（前後の動きとなめらかにつながる）


def stand(Q, yaw=0.0, hip=(0.0, -0.10, 0.0), pitch=20, chest=(0, 14, 0), look=(0, 6), R=None, L=None, rpole=(0.5, -1, -0.3), lpole=(-0.5, -1, -0.3),
          lf=(-0.15, 0.0, -8, 0, 0, 0), rf=(0.15, 0.02, 8, 0, 0, 0), origin=(0.0, 0.0), **kw):
    """立った姿（猫背）。yaw：体の向き（度。右が正）。手首 R・L は胸の向きで（肩から、腕の長さの割合）。足 lf・rf は体の向きで書き、origin を軸に回す"""
    QB = with_hands(Q, base(Q))
    R = R or HANG['R']
    L = L or HANG['L']
    arms = {}
    for s_, w, pole in (('R', R, rpole), ('L', L, lpole)):
        sign = 1 if s_ == 'R' else -1
        arms[s_] = hand_spec(s_, QB[s_]['wrist_w'], rot_y(pole, yaw), rot_y((0, 0, 1), yaw), rot_y((0.1 * sign, -1, 0.1), yaw), rot_y(w, yaw), 0.0)
    out = P(base(Q), hip=(hip[0], hip[1], hip[2]), hip_rot=(yaw, pitch, 0), chest=chest, look=(look[0] + yaw, look[1]), look_k=0.85,
            R=arms['R'], L=arms['L'], L_foot=foot_at(origin, yaw, lf), R_foot=foot_at(origin, yaw, rf),
            L_knee=rot_y((-0.2, 0, 1), yaw), R_knee=rot_y((0.2, 0, 1), yaw), R_clav=0.0, L_clav=0.0)
    out.update(kw)
    return out


def quad(Q, yaw=0.0, **kw):
    """四つ足の構え（yaw 度向いた）。手は地面に"""
    b = base(Q)
    p = P(b, hip_rot=(yaw, b['hip_rot'][1], 0), look=(yaw, b['look'][1]),
          L_foot=foot_at((0, 0), yaw, b['L_foot']), R_foot=foot_at((0, 0), yaw, b['R_foot']),
          L_knee=rot_y(b['L_knee'], yaw), R_knee=rot_y(b['R_knee'], yaw), **kw)
    hs = Q.hands(p)
    if yaw:
        for s_ in 'RL':
            for k in ('pole', 'blade', 'edge', 'up', 'normal'):
                if k in hs[s_]:
                    hs[s_][k] = rot_y(hs[s_][k], yaw)
    return P(p, R=hs['R'], L=hs['L'])


def spin_keys(Q, d, t0=0.0, hit=0.42, dur=1.0):
    """連擊：立ち上がって 1 回まわり、外へ振り出した左脚の鉄球を振り回す（まわり全部に当たる）。d：回る向き（1 右・-1 左）。
    右足を軸に、母趾球でまわる。当たりは hit 秒（まわる途中）"""
    Q0 = quad(Q)
    rise = stand(Q, hip=(0.0, -0.22, 0.0), pitch=34, chest=(0, 18, 0), R=(0.30, -0.70, 0.30), L=(-0.30, -0.70, 0.30),
                 lf=(-0.22, -0.10, -10, 0, 0.0, 0), rf=(0.10, 0.04, 8, 15, 0, 0))
    wind = stand(Q, yaw=-35 * d, hip=(0.0, -0.20, 0.0), pitch=26, chest=(-10 * d, 14, 0), R=(0.55, -0.45, 0.10), L=(-0.55, -0.45, 0.10),
                 lf=(-0.30, -0.18, -20, 0, 0.06, 0), rf=(0.06, 0.0, 8, 20, 0, 0))
    keys = [(t0, Q0, None), (t0 + 0.16, rise, 'io'), (t0 + 0.26, wind, 'io')]
    # まわる：左脚は外へ伸ばして浮かせ（鉄球を引く）、腕は広げて釣り合いを取る。右足は母趾球を軸に
    n = 6
    for i in range(1, n + 1):
        u = i / n
        yaw = -35 * d + (360 + 35) * d * u
        t = t0 + 0.26 + (0.66 - 0.26) * u
        lift = 0.28 * math.sin(math.pi * min(1.0, u * 1.1))
        keys.append((t, stand(Q, yaw=yaw, hip=(0.0, -0.16, 0.0), pitch=22, chest=(8 * d, 10, -10 * d), look=(10 * d, 6),
                              R=(0.75, -0.25, 0.05), L=(-0.75, -0.25, 0.05),
                              lf=(-0.48, -0.06, -30, 0, lift, 0), rf=(0.06, 0.0, 8, 25, 0, 0)), 'l' if 1 < i < n else ('i' if i == 1 else 'o')))
    land = stand(Q, yaw=360 * d, hip=(0.0, -0.24, 0.02), pitch=36, chest=(0, 20, 0), R=(0.30, -0.70, 0.35), L=(-0.30, -0.70, 0.35),
                 lf=(-0.18, -0.12, -10, 0, 0, 0), rf=(0.12, 0.04, 8, 10, 0, 0))
    keys += [(t0 + 0.78, land, 'o'), (t0 + dur, quad(Q, yaw=360 * d), 'io')]
    return keys


def leap_keys(Q):
    """跳躍（長押し）：四つ足で縮こまって溜め、前へ跳ぶ（体を運ぶのはゲーム）。立って着き、そのまま 1 回まわって振り回す。
    跳ぶのは 0.40〜0.78 秒・まわるのは 1.04〜1.44 秒（当たりは 1.23 秒）・四つ足へ戻るのは 1.88 秒"""
    Q0 = quad(Q)
    coil = with_hands(Q, P(base(Q), hip=(0.0, base(Q)['hip'][1] - 0.10, -0.10), hip_rot=(0, 72, 0), chest=(0, 36, 0), look=(0, -18)))
    fly = stand(Q, hip=(0.0, 0.30, 0.0), pitch=40, chest=(0, -6, 0), look=(0, 0), R=(0.35, 0.10, 0.75), L=(-0.35, 0.10, 0.75),
                lf=(-0.15, -0.35, -8, 40, 0.45, 0), rf=(0.15, -0.30, 8, 40, 0.50, 0))
    tuck = stand(Q, hip=(0.0, 0.16, 0.0), pitch=30, chest=(0, 12, 0), R=(0.40, -0.30, 0.40), L=(-0.40, -0.30, 0.40),
                 lf=(-0.18, 0.12, -8, 0, 0.30, 0), rf=(0.16, 0.15, 8, 0, 0.32, 0))
    land = stand(Q, hip=(0.0, -0.30, 0.04), pitch=40, chest=(0, 22, 0), R=(0.45, -0.55, 0.30), L=(-0.45, -0.55, 0.30),
                 lf=(-0.20, -0.08, -10, 0, 0, 0), rf=(0.14, 0.06, 8, 10, 0, 0))
    keys = [(0.0, Q0, None), (0.30, coil, 'io'), (0.42, fly, 'o'), (0.62, tuck, 'io'), (0.78, land, 'i')]
    return keys + spin_keys(Q, 1, t0=0.78, dur=1.10)[2:]


def bind_keys(Q):
    """縛鎖（氣力 1 つ）：四つ足で 2 回跳ねて駆け寄り（0〜0.44 秒。体を運ぶのはゲーム）、立ち上がって、鎖の付いた左脚を後ろへ大きく引いて溜め、
    前へ蹴り上げて鉄球を相手の足もとへ投げる。当たり（鎖が足に巻き付く）は 0.92 秒。巻き付いたら左脚を引き戻して相手を引き倒し、四つ足へ戻る（1.68 秒）"""
    Q0 = quad(Q)
    dash = gait_fn(Q, **DASH)
    keys = [(0.0, Q0, None)]
    n = 12
    for i in range(1, n + 1):
        t = 0.44 * i / n
        keys.append((t, dash(t), 'l'))
    rise = stand(Q, hip=(0.0, -0.18, 0.0), pitch=30, chest=(0, 16, 0), R=(0.30, -0.70, 0.35), L=(-0.30, -0.70, 0.35),
                 lf=(-0.15, -0.05, -8, 0, 0, 0), rf=(0.14, 0.04, 8, 0, 0, 0))
    cock = stand(Q, yaw=-25, hip=(0.0, -0.14, -0.04), pitch=10, chest=(20, 6, 0), look=(25, 4), R=(0.40, -0.40, 0.55), L=(-0.55, -0.35, 0.15),
                 lf=(-0.14, -0.55, -15, 60, 0.30, 0), rf=(0.12, 0.05, 15, 0, 0, 0))
    kick = stand(Q, yaw=10, hip=(0.0, -0.12, 0.06), pitch=-6, chest=(-10, 0, 0), look=(-10, 0), R=(0.30, -0.30, -0.30), L=(-0.30, -0.10, 0.30),
                 lf=(-0.12, 0.62, -5, -35, 0.50, 0), rf=(0.12, 0.00, 10, 20, 0, 0))
    hold = stand(Q, yaw=0, hip=(0.0, -0.18, 0.0), pitch=14, chest=(0, 10, 0), R=(0.30, -0.50, 0.30), L=(-0.30, -0.50, 0.30),
                 lf=(-0.14, 0.40, -5, -10, 0.12, 0), rf=(0.13, 0.0, 8, 0, 0, 0))
    yank = stand(Q, yaw=-10, hip=(0.0, -0.26, -0.06), pitch=36, chest=(10, 22, 0), look=(5, 10), R=(0.45, -0.50, 0.40), L=(-0.45, -0.50, 0.40),
                 lf=(-0.16, -0.40, -10, 30, 0.10, 0), rf=(0.14, 0.08, 8, 15, 0, 0))
    return keys + [(0.56, rise, 'io'), (0.74, cock, 'io'), (0.86, kick, 'o'), (1.00, hold, 'io'), (1.14, hold, 'l'),
                   (1.30, yank, 'o'), (1.68, quad(Q), 'io')]


def crit_keys(Q):
    """致命（無防備で倒れた相手へ、正面から）：立ち上がり、左脚を後ろへ引いて溜め、前へ高く振り上げて（かかと落とし）、
    鉄球を頭の上から相手の頭へ叩きつける。当たりは 0.95 秒"""
    Q0 = quad(Q)
    rise = stand(Q, hip=(0.0, -0.16, 0.0), pitch=24, chest=(0, 14, 0), R=(0.30, -0.70, 0.30), L=(-0.30, -0.70, 0.30),
                 lf=(-0.15, -0.05, -8, 0, 0, 0), rf=(0.14, 0.04, 8, 0, 0, 0))
    back = stand(Q, yaw=-10, hip=(0.0, -0.12, -0.04), pitch=8, chest=(10, 2, 0), look=(10, 10), R=(0.45, -0.35, 0.40), L=(-0.50, -0.30, 0.20),
                 lf=(-0.14, -0.55, -10, 60, 0.30, 0), rf=(0.13, 0.04, 8, 0, 0, 0))
    high = stand(Q, yaw=0, hip=(0.0, -0.08, 0.02), pitch=-14, chest=(0, -10, 0), look=(0, -6), R=(0.50, -0.10, -0.10), L=(-0.50, -0.10, -0.10),
                 lf=(-0.12, 0.42, -5, -60, 0.85, 0), rf=(0.12, 0.00, 8, 15, 0, 0))
    slam = stand(Q, yaw=0, hip=(0.0, -0.34, 0.10), pitch=40, chest=(0, 26, 0), look=(0, 30), R=(0.40, -0.60, 0.40), L=(-0.40, -0.60, 0.40),
                 lf=(-0.14, 0.42, -5, -10, 0.04, 0), rf=(0.13, -0.08, 8, 25, 0, 0))
    return [(0.0, Q0, None), (0.22, rise, 'io'), (0.60, back, 'io'), (0.80, high, 'o'), (0.95, slam, 'i'), (1.25, slam, 'l'),
            (1.80, quad(Q), 'io')]


def frenzy_keys(Q):
    """發狂（1.5 秒）：四つ足で縮こまり（0.22 秒）、立ち上がって背を反らし両腕を振り上げ（0.46 秒）、震えて叫び（〜1.08 秒）、
    前へかがんで（1.26 秒）四つ足へ戻る"""
    Q0 = quad(Q)
    B = base(Q)
    coil = with_hands(Q, P(B, hip=(0.0, B['hip'][1] - 0.08, B['hip'][2] - 0.06), hip_rot=(0, 74, 0), chest=(0, 38, 0), look=(0, -20)))

    def rear(j=0.0, k=0.0):
        return stand(Q, yaw=j * 100, hip=(0.0, -0.10 - abs(k) * 0.4, -0.04), pitch=-4, chest=(j * 120, -14 + k * 40, j * 260), look=(j * 200, -36 + k * 60),
                     R=(0.62 + j, 0.36, 0.10), L=(-0.62 - j, 0.36, 0.10), rpole=(0.6, -0.2, -0.6), lpole=(-0.6, -0.2, -0.6),
                     lf=(-0.16, -0.04, -10, 0, 0, 0), rf=(0.16, 0.02, 10, 0, 0, 0))
    keys = [(0.0, Q0, None), (0.22, coil, 'io'), (0.46, rear(), 'o')]
    t = 0.46
    for i in range(7):
        t += 0.09
        j = (0.03 if i % 2 else -0.03) * (1 - i / 9)
        keys.append((round(t, 3), rear(j, 0.06 if i % 3 == 1 else 0.0), 'l'))
    bow = stand(Q, hip=(0.0, -0.24, 0.02), pitch=40, chest=(0, 24, 0), look=(0, 10), R=(0.30, -0.70, 0.35), L=(-0.30, -0.70, 0.35),
                lf=(-0.16, -0.06, -10, 0, 0, 0), rf=(0.16, 0.02, 10, 10, 0, 0))
    keys += [(1.26, bow, 'io'), (1.50, Q0, 'io')]
    return keys


def hit_keys(Q, big=False):
    """ひるむ（四つ足のまま）：打たれて、手を浮かせながら腰を後ろへ引き、頭をのけぞらせる。big＝強くよろめく（横へよろけて、片手を着き直す）"""
    Q0 = quad(Q)
    B = base(Q)
    y0, z0 = B['hip'][1], B['hip'][2]
    if not big:
        recoil = with_hands(Q, P(B, hip=(0.0, y0 + 0.04, z0 - 0.10), hip_rot=(0, 56, 0), chest=(0, 14, 0), look=(0, 14)),
                            R=(0.0, 0.06, -0.05), L=(0.0, 0.06, -0.05))
        return [(0.0, Q0, None), (0.12, recoil, 'o'), (0.40, Q0, 'io')]
    recoil = with_hands(Q, P(B, hip=(0.04, y0 + 0.06, z0 - 0.20), hip_rot=(14, 46, 8), chest=(10, 4, 0), look=(20, 22)),
                        R=(0.04, 0.26, -0.08), L=(0.0, 0.10, -0.10))
    stumble = with_hands(Q, P(B, hip=(-0.05, y0 - 0.02, z0 - 0.24), hip_rot=(-10, 62, -6), chest=(-6, 26, 0), look=(-12, -4)),
                         R=(0.06, 0.0, -0.10), L=(-0.04, 0.0, -0.04))
    settle = with_hands(Q, P(B, hip=(0.0, y0 + 0.01, z0 - 0.08), hip_rot=(4, 64, 0), chest=(0, 28, 0), look=(4, -2)))
    return [(0.0, Q0, None), (0.16, recoil, 'o'), (0.46, stumble, 'io'), (0.80, settle, 'io'), (1.27, Q0, 'io')]


# 歩き：ゲームの速さ（うろつく 0.84 m/秒〜走りに替わる 1.6 m/秒）を、流す速さ 1.3〜2.5 倍で足が滑らずに出せる歩幅と速さ
#   （腕が短いので歩幅は 0.42 m まで。その分、手足を速く運ぶ＝這い回る子供の小刻みな動き）
WALK = dict(dur=0.65, stride=0.42, duty=0.66, offs={'RH': 0.0, 'RF': 0.25, 'LH': 0.5, 'LF': 0.75}, lift_h=0.08, lift_f=0.07, bob=0.012, sway=0.02)
RUN = dict(dur=0.56, stride=0.62, duty=0.42, offs={'RF': 0.0, 'LF': 0.07, 'RH': 0.5, 'LH': 0.57}, lift_h=0.14, lift_f=0.11, bob=0.03, sway=0.0, bound=True)
# 縛鎖の駆け寄り：走りより速く大きく跳ねる（0.22 秒で 1 回。ゲームが 0.44 秒で 2.2 m 運ぶ速さに合わせた）
DASH = dict(RUN, dur=0.22, stride=0.66, duty=0.40)


def build(rig):
    """鎖童の四つ足の動きを作る。返り値：{ 名前: action }（build_creature.py が骨の姿として読み直す）"""
    Q = Quad(rig)
    print('鎖童の寸法 腰', round(Q.hip0, 3), '脚', round(Q.leg, 3), '腕', round(Q.ar, 3))
    out = {}

    def make(name, fn, dur, loop=False):
        _, act, _ = make_clip(rig, name + '__ik', fn, dur, loop)
        out[name] = act

    make('th_idle', idle_fn(Q), 3.0, True)
    make('th_crawl', gait_fn(Q, **WALK), WALK['dur'], True)
    make('th_crawl_back', gait_fn(Q, back=True, **WALK), WALK['dur'], True)
    make('th_scuttle', gait_fn(Q, **RUN), RUN['dur'], True)

    def make_keys(name, keys):
        make(name, lambda t, k=keys: sample(k, t), keys[-1][0])

    make_keys('th_c1', spin_keys(Q, 1))
    make_keys('th_c2', spin_keys(Q, -1, hit=0.45, dur=1.05))
    make_keys('th_leap', leap_keys(Q))
    make_keys('th_bind', bind_keys(Q))
    make_keys('th_crit', crit_keys(Q))
    make_keys('th_hit', hit_keys(Q))
    make_keys('th_stagger', hit_keys(Q, big=True))
    make_keys('th_frenzy', frenzy_keys(Q))
    return out
