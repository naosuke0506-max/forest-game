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
          lf=(-0.15, 0.0, -8, 0, 0, 0), rf=(0.15, 0.02, 8, 0, 0, 0), origin=(0.0, 0.0), hands=None, **kw):
    """立った姿（猫背）。yaw：体の向き（度。右が正）。手首 R・L は胸の向きで（肩から、腕の長さの割合）。足 lf・rf は体の向きで書き、origin を軸に回す。
    hands：手の向き {'R': (親指の向き, 指の向き), 'L': …}（体の向きで。2026-12-06：鉄球を両手で挟んで持つ。無ければ垂らした手）"""
    QB = with_hands(Q, base(Q))
    R = R or HANG['R']
    L = L or HANG['L']
    arms = {}
    for s_, w, pole in (('R', R, rpole), ('L', L, lpole)):
        sign = 1 if s_ == 'R' else -1
        bl, ed = hands[s_] if hands else ((0, 0, 1), (0.1 * sign, -1, 0.1))
        arms[s_] = hand_spec(s_, QB[s_]['wrist_w'], rot_y(pole, yaw), rot_y(bl, yaw), rot_y(ed, yaw), rot_y(w, yaw), 0.0)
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


# ======================= 2026-12-06：鉄球を両手で持つ技（連擊 4 段・擲球・騎頸） =======================
# 利用者の指示（2026-12-06）：「通常攻撃 1 段目は、鉄球を持って上から振りかぶり、2 段目も上から叩きつけ、3 段目は下から上へと振り上げ、
#   4 段目は周囲を巻き込む範囲攻撃。ダッシュ拘束攻撃を追加し、ダッシュしている状態からのみ派生可能で、敵に向かって飛びかかり、肩に乗っかり、
#   頭を鉄球で何度も叩きつける。強攻撃 1 段目は、深く溜めてから、大きく跳躍し、鉄球を敵に目掛けて投げつけ、吹き飛ばす。2 段目は無し」
# 鉄球は左の足首から鎖でつながっている。両手で持つ間は、ゲーム（render/ball-chain.js の DRIVES の hold）が鉄球を両手の真ん中へ引く。
# 鎖は足首から鉄球の真ん中まで 1.64（この台本の単位＝背の高さ 1.8 の人の m。ゲームの 1.08 m）。両手を高く上げる時は、左足を前へ出すか腰を落として届くようにする
BALL_R = 0.216      # 鉄球の半径（この台本の単位）
GRIP_IN = 0.20      # 手首を、体の真ん中から左右へこれだけ離す（鉄球を両手の手のひらで挟む）
# 手の向き（親指, 指）：鉄球を左右から挟む＝手のひらが向かい合う。前で持つ時は指を前へ、頭の上では指を上へ
HOLD_FRONT = {'R': ((0, 1, 0), (0, 0.3, 1)), 'L': ((0, 1, 0), (0, 0.3, 1))}
HOLD_HIGH = {'R': ((0, 0.2, -1), (0, 1, 0.3)), 'L': ((0, 0.2, -1), (0, 1, 0.3))}
HOLD_LOW = {'R': ((0, 0.3, 1), (0, -1, 0.3)), 'L': ((0, 0.3, 1), (0, -1, 0.3))}


def hold(Q, up, fwd):
    """両手で鉄球を挟んで持つ手首（右・上・前。肩から、腕の長さの割合）。up・fwd は両手で同じ"""
    sw = Q.sw
    return dict(R=((-sw + GRIP_IN) / Q.ar, up, fwd), L=((sw - GRIP_IN) / Q.ar, up, fwd))


def held(Q, up, fwd, kind=None, **kw):
    """鉄球を両手で持って立つ姿（kind：手の向き。無ければ高さで選ぶ）"""
    if kind is None:
        kind = HOLD_HIGH if up > 0.45 else HOLD_LOW if up < -0.55 else HOLD_FRONT
    return stand(Q, hands=kind, **hold(Q, up, fwd), **kw)


def combo_keys(Q):
    """連擊 4 段（それぞれ 1 つの動き。2〜4 段目は、前の段の「つながる時刻」の姿から始まる）。
    返り値：{ 名前: keys }。当たり（game/data.js の CREATURES.thrall.moves と同じ）：c1 0.46・c2 0.40・c3 0.40・c4 0.42 秒"""
    Q0 = quad(Q)
    # 1 段目：立ち上がりながら左足で鎖を跳ね上げて鉄球を両手で受け、頭の上へ振りかぶって、上から前へ振り下ろす
    grab1 = held(Q, -0.45, 0.55, hip=(0.0, -0.24, 0.0), pitch=36, chest=(0, 20, 0), look=(0, 14),
                 lf=(-0.20, -0.30, -10, 40, 0.18, 0), rf=(0.12, 0.04, 8, 10, 0, 0))
    up1 = held(Q, 0.80, -0.32, hip=(0.0, -0.14, -0.02), pitch=0, chest=(0, -20, 0), look=(0, -8),
               lf=(-0.16, 0.10, -8, 0, 0, 0), rf=(0.14, 0.22, 10, 0, 0, 0))
    hit1 = held(Q, -0.15, 0.92, hip=(0.0, -0.26, 0.06), pitch=40, chest=(0, 28, 0), look=(0, 22),
                lf=(-0.16, 0.06, -8, 0, 0, 0), rf=(0.14, 0.30, 10, 10, 0, 0))
    end1 = held(Q, -0.58, 0.72, hip=(0.0, -0.30, 0.08), pitch=48, chest=(0, 32, 0), look=(0, 26),
                lf=(-0.16, 0.04, -8, 0, 0, 0), rf=(0.14, 0.30, 10, 15, 0, 0))
    drop = stand(Q, hip=(0.0, -0.26, 0.04), pitch=40, chest=(0, 22, 0), R=(0.30, -0.70, 0.35), L=(-0.30, -0.70, 0.35),
                 lf=(-0.16, 0.0, -8, 0, 0, 0), rf=(0.14, 0.16, 8, 10, 0, 0))
    c1 = [(0.0, Q0, None), (0.16, grab1, 'io'), (0.32, up1, 'o'), (0.46, hit1, 'i'), (0.62, end1, 'o'), (0.80, drop, 'io'), (1.0, Q0, 'io')]
    # 2 段目：前へ一歩出ながら、もう一度頭の上高く持ち上げ（背伸び）、深くかがんで前の地面へ叩きつける
    up2 = held(Q, 0.84, -0.28, hip=(0.0, -0.04, 0.02), pitch=-4, chest=(0, -22, 0), look=(0, -10),
               lf=(-0.16, 0.20, -8, 0, 0, 0), rf=(0.14, 0.40, 10, 20, 0.04, 0))
    hit2 = held(Q, -0.80, 0.70, hip=(0.0, -0.40, 0.12), pitch=54, chest=(0, 36, 0), look=(0, 34),
                lf=(-0.18, 0.18, -8, 0, 0, 0), rf=(0.16, 0.46, 10, 10, 0, 0))
    end2 = held(Q, -0.84, 0.62, hip=(0.0, -0.42, 0.10), pitch=56, chest=(0, 38, 0), look=(0, 30),
                lf=(-0.18, 0.18, -8, 0, 0, 0), rf=(0.16, 0.46, 10, 10, 0, 0))
    drop2 = stand(Q, hip=(0.0, -0.30, 0.06), pitch=44, chest=(0, 26, 0), R=(0.30, -0.70, 0.35), L=(-0.30, -0.70, 0.35),
                  lf=(-0.16, 0.10, -8, 0, 0, 0), rf=(0.14, 0.30, 8, 10, 0, 0))
    c2 = [(0.0, end1, None), (0.20, up2, 'io'), (0.40, hit2, 'i'), (0.55, end2, 'o'), (0.75, drop2, 'io'), (1.0, Q0, 'io')]
    # 3 段目：足を開いて腰を落とし、鉄球を股の間から後ろへ引いて、下から上へ大きく振り上げる（背を反らして頭の上まで）
    back3 = held(Q, -0.92, -0.10, hip=(0.0, -0.42, -0.02), pitch=58, chest=(0, 30, 0), look=(0, 20),
                 lf=(-0.26, 0.14, -14, 0, 0, 0), rf=(0.24, 0.30, 14, 0, 0, 0))
    hit3 = held(Q, 0.62, 0.70, hip=(0.0, -0.08, 0.04), pitch=2, chest=(0, -14, 0), look=(0, -18),
                lf=(-0.22, 0.14, -12, 0, 0, 0), rf=(0.20, 0.32, 12, 20, 0.02, 0))
    end3 = held(Q, 0.90, 0.16, hip=(0.0, -0.04, 0.0), pitch=-6, chest=(0, -20, 0), look=(0, -24),
                lf=(-0.20, 0.12, -10, 0, 0, 0), rf=(0.18, 0.30, 10, 20, 0.02, 0))
    drop3 = stand(Q, hip=(0.0, -0.22, 0.0), pitch=34, chest=(0, 18, 0), R=(0.30, -0.70, 0.30), L=(-0.30, -0.70, 0.30),
                  lf=(-0.18, 0.08, -10, 0, 0, 0), rf=(0.14, 0.20, 8, 10, 0, 0))
    c3 = [(0.0, end2, None), (0.18, back3, 'io'), (0.40, hit3, 'o'), (0.55, end3, 'o'), (0.78, drop3, 'io'), (1.0, Q0, 'io')]
    # 4 段目：頭の上から鉄球を離し、1 回まわって鎖で振り回す（まわり全部。前の連擊 th_spin と同じまわり方）
    sk = spin_keys(Q, 1)
    c4 = [(0.0, end3, None)] + sk[2:]
    return {'th_c1': c1, 'th_c2': c2, 'th_c3': c3, 'th_c4': c4}


def throw_keys(Q):
    """擲球（強攻撃。長押し）：鉄球を両手で拾い、深くかがんで震えながら溜め（〜0.72 秒）、大きく跳び（高さはゲームが上げる。0.72〜1.30 秒）、
    宙で頭の後ろへ振りかぶって、1.10 秒に相手へ投げつける（鎖の伸びる所まで。当たりは 1.15 秒）。着いて（1.30 秒）四つ足へ戻る（1.90 秒）"""
    Q0 = quad(Q)
    grab = held(Q, -0.40, 0.50, hip=(0.0, -0.24, 0.0), pitch=36, chest=(0, 20, 0), look=(0, 12),
                lf=(-0.20, -0.30, -10, 40, 0.18, 0), rf=(0.12, 0.04, 8, 10, 0, 0))

    def coil(j=0.0):
        return held(Q, 0.70, -0.30, hip=(0.0, -0.46, -0.04), pitch=50, chest=(j * 3, 28, j * 4), look=(0, 22),
                    lf=(-0.22, -0.02, -12, 0, 0, 0), rf=(0.20, 0.08, 12, 0, 0, 0))
    jump = held(Q, 0.86, -0.20, hip=(0.0, 0.08, 0.0), pitch=10, chest=(0, -6, 0), look=(0, -4),
                lf=(-0.14, -0.16, -8, 50, 0.10, 0), rf=(0.14, -0.10, 8, 50, 0.12, 0))
    wind = held(Q, 0.80, -0.38, hip=(0.0, 0.0, 0.0), pitch=-4, chest=(0, -22, 0), look=(0, -6),
                lf=(-0.16, 0.10, -8, 20, 0.34, 0), rf=(0.16, 0.16, 8, 20, 0.38, 0))
    throw = stand(Q, hip=(0.0, -0.02, 0.06), pitch=34, chest=(0, 34, 0), look=(0, 18), R=(0.10, 0.10, 0.95), L=(-0.10, 0.10, 0.95),
                  rpole=(0.6, -0.6, -0.5), lpole=(-0.6, -0.6, -0.5),
                  lf=(-0.16, -0.30, -8, 40, 0.30, 0), rf=(0.16, -0.20, 8, 40, 0.30, 0))
    land = stand(Q, hip=(0.0, -0.36, 0.06), pitch=44, chest=(0, 28, 0), look=(0, 20), R=(0.40, -0.60, 0.40), L=(-0.40, -0.60, 0.40),
                 lf=(-0.20, -0.06, -10, 0, 0, 0), rf=(0.16, 0.06, 8, 10, 0, 0))
    keys = [(0.0, Q0, None), (0.16, grab, 'io'), (0.34, coil(), 'io')]
    for i, t in enumerate((0.44, 0.52, 0.60, 0.68)):
        keys.append((t, coil(1 if i % 2 else -1), 'l'))
    keys += [(0.78, jump, 'o'), (0.98, wind, 'io'), (1.12, throw, 'o'), (1.30, land, 'i'), (1.55, land, 'l'), (1.90, Q0, 'io')]
    return keys


# 騎頸（ダッシュ拘束。走る間の攻擊ボタン・氣力 1）：
#   th_pounce＝四つ足で駆けたまま、相手の頭へ跳びかかる（0.32 秒に両腕で頭をつかむ。つかめなければ着いて四つ足へ。0.85 秒）
#   th_ride＝つかんだら（ゲームが th_pounce から替える。向きは相手と同じ向きに替わる）、頭をつかんだまま体を半回りさせて相手の肩にまたがり
#     （相手の頭は鎖童の腹の前・すねは相手の胸の前に垂らす）、鉄球を拾い上げて、頭の上から 4 回叩きつける（0.62・1.02・1.42・1.85 秒）。
#     最後に肩を蹴って後ろ（相手の背中の側）へ跳び降り、四つ足へ戻る（2.75 秒。相手に背を向けて着く）。
#     座っている間の体の高さは、ゲームが相手の首の高さに合わせる（腰の高さ RIDE_HIP）
RIDE_HIP = 0.30   # 座る姿の腰の高さ（この台本の単位。ゲームはここを相手の首の付け根の高さに置く。game/data.js の ride.seat）


def pounce_keys(Q):
    Q0 = quad(Q)
    B = base(Q)
    spring = with_hands(Q, P(B, hip=(0.0, B['hip'][1] - 0.08, B['hip'][2] - 0.06), hip_rot=(0, 74, 0), chest=(0, 34, 0), look=(0, -16)))
    fly = stand(Q, hip=(0.0, 0.16, 0.06), pitch=62, chest=(0, 10, 0), look=(0, -20), R=(0.30, 0.55, 0.75), L=(-0.30, 0.55, 0.75),
                rpole=(0.7, -0.4, -0.4), lpole=(-0.7, -0.4, -0.4),
                lf=(-0.14, -0.50, -8, 60, 0.40, 0), rf=(0.14, -0.44, 8, 60, 0.36, 0))
    grab = stand(Q, hip=(0.0, 0.10, 0.10), pitch=40, chest=(0, 16, 0), look=(0, 0), R=(0.20, 0.30, 0.85), L=(-0.20, 0.30, 0.85),
                 rpole=(0.7, -0.4, -0.4), lpole=(-0.7, -0.4, -0.4),
                 lf=(-0.20, 0.10, -8, 20, 0.40, 0), rf=(0.20, 0.14, 8, 20, 0.40, 0))
    land = stand(Q, hip=(0.0, -0.34, 0.06), pitch=46, chest=(0, 28, 0), look=(0, 18), R=(0.40, -0.60, 0.45), L=(-0.40, -0.60, 0.45),
                 lf=(-0.20, -0.04, -10, 0, 0, 0), rf=(0.16, 0.06, 8, 10, 0, 0))
    return [(0.0, Q0, None), (0.08, spring, 'io'), (0.20, fly, 'o'), (0.32, grab, 'io'), (0.52, land, 'i'), (0.85, Q0, 'io')]


def ride_keys(Q):
    Q0 = quad(Q)
    hy = RIDE_HIP - Q.hip0          # 座る姿の腰（休みの腰の高さからのずれ）
    LEGS = dict(lf=(-0.24, 0.26, -20, 30, RIDE_HIP - 0.44, 0), rf=(0.24, 0.26, 20, 30, RIDE_HIP - 0.44, 0))

    def seat(up, fwd, pitch=34, chest=22, look=24, kind=None, j=0.0):
        """相手の肩にまたがって座る：太ももを相手の肩の上から前へ出し、すねを相手の胸の前に垂らす。相手の頭は腹の前"""
        return held(Q, up, fwd, kind=kind, hip=(0.0, hy, 0.0), pitch=pitch, chest=(j * 6, chest, j * 5), look=(j * 10, look),
                    rpole=(0.6, -0.5, -0.4), lpole=(-0.6, -0.5, -0.4), **LEGS)
    # つかんだ所：相手の方を向いて（体の向き 180 度）、両腕で頭を抱える
    grab = stand(Q, yaw=180, hip=(0.0, hy + 0.06, 0.0), pitch=40, chest=(0, 16, 0), look=(0, 0), R=(0.20, 0.30, 0.85), L=(-0.20, 0.30, 0.85),
                 rpole=(0.7, -0.4, -0.4), lpole=(-0.7, -0.4, -0.4),
                 lf=(-0.20, 0.10, -8, 20, RIDE_HIP - 0.10, 0), rf=(0.20, 0.14, 8, 20, RIDE_HIP - 0.10, 0))
    swing = stand(Q, yaw=90, hip=(0.0, hy + 0.04, 0.0), pitch=36, chest=(0, 20, 0), look=(0, 20), R=(0.20, -0.10, 0.80), L=(-0.20, -0.10, 0.80),
                  rpole=(0.7, -0.4, -0.4), lpole=(-0.7, -0.4, -0.4),
                  lf=(-0.24, 0.20, -20, 30, RIDE_HIP - 0.30, 0), rf=(0.24, 0.20, 20, 30, RIDE_HIP - 0.30, 0))
    keys = [(0.0, grab, None), (0.12, swing, 'io'), (0.26, seat(-0.30, 0.66, pitch=44, chest=28, look=30), 'io')]
    # 叩く：頭の上へ振り上げ（背を反らす）→ 腹の前（相手の頭のてっぺん）へ振り下ろす。4 回目は高く大きく
    for i, hit in enumerate((0.62, 1.02, 1.42, 1.85)):
        big = i == 3
        keys.append((hit - (0.26 if big else 0.20), seat(0.90 if big else 0.78, -0.10, pitch=6 if big else 14, chest=-18 if big else -8, look=-6, j=(-1) ** i), 'io'))
        keys.append((hit, seat(-0.22, 0.70, pitch=44, chest=30, look=36, j=(-1) ** i * 0.5), 'i'))
    # 跳び降りる：肩を蹴って後ろ（相手の背中の側）へ（ゲームが体を後ろへ運び、高さを下げる。1.95〜2.40 秒）
    push = stand(Q, hip=(0.0, hy + 0.10, -0.04), pitch=10, chest=(0, -10, 0), look=(0, 6), R=(0.50, 0.10, 0.30), L=(-0.50, 0.10, 0.30),
                 lf=(-0.18, 0.36, -10, 0, RIDE_HIP - 0.30, 0), rf=(0.18, 0.36, 10, 0, RIDE_HIP - 0.30, 0))
    fall = stand(Q, hip=(0.0, -0.10, -0.04), pitch=20, chest=(0, 8, 0), look=(0, 10), R=(0.55, -0.20, 0.30), L=(-0.55, -0.20, 0.30),
                 lf=(-0.18, 0.06, -10, 20, 0.16, 0), rf=(0.18, 0.10, 10, 20, 0.14, 0))
    land = stand(Q, hip=(0.0, -0.36, 0.06), pitch=46, chest=(0, 28, 0), look=(0, 18), R=(0.40, -0.60, 0.45), L=(-0.40, -0.60, 0.45),
                 lf=(-0.20, -0.04, -10, 0, 0, 0), rf=(0.16, 0.06, 8, 10, 0, 0))
    keys += [(2.02, push, 'o'), (2.22, fall, 'io'), (2.40, land, 'i'), (2.75, Q0, 'io')]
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

    # 両手で鉄球を持つ技の手首の置き場所：肩の横の位置（体の真ん中から。立った姿で測る）
    Q.sw = abs(Q.shoulders(stand(Q))['R'][0])
    print('鎖童の肩の幅の半分', round(Q.sw, 3))
    # 2026-12-06：連擊は 4 段に作り直した（鉄球を両手で持つ）。前の連擊（まわって振り回す）は th_spin・th_spin_l の名前で残す（th_spin は 4 段目と同じまわり方）。
    #   前の跳躍 th_leap も残す（使わない。強攻撃は擲球 th_throw になった）
    make_keys('th_spin', spin_keys(Q, 1))
    make_keys('th_spin_l', spin_keys(Q, -1, hit=0.45, dur=1.05))
    for name, keys in combo_keys(Q).items():
        make_keys(name, keys)
    make_keys('th_throw', throw_keys(Q))
    make_keys('th_pounce', pounce_keys(Q))
    make_keys('th_ride', ride_keys(Q))
    make_keys('th_leap', leap_keys(Q))
    make_keys('th_bind', bind_keys(Q))
    make_keys('th_crit', crit_keys(Q))
    make_keys('th_hit', hit_keys(Q))
    make_keys('th_stagger', hit_keys(Q, big=True))
    make_keys('th_frenzy', frenzy_keys(Q))
    return out
