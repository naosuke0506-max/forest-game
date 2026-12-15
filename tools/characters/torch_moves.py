# 紅炬（クリーチャー）の鉈と松明の技の動きを、黑叉の骨に直接付ける（Blender 4.2。tools/characters/build_creature.py から呼ぶ開発用の道具。2026-12-14）
#
#   紅炬は、黑叉の群れにまじって歩き回る、鉈と松明の型の農家（利用者の指示 2026-12-14「鉈と松明型」。体は黑叉と同じ模型）。
#   右手に鉈（socket_R）、左手に火の付いた松明（socket_L2＝右手の持ち手の点を体の左右で映した所）。技の姿：
#     kt_breath：火吹き（特殊攻撃。利用者の指示「松明を口元に構え、火を吹く」）。松明を口の前へ立てて構え（0.30 秒）、胸を反らして息を吸い（0.55 秒）、
#       前へ身を乗り出して、松明の火へ吹きつけ続ける（0.62〜1.75 秒。炎はゲームが出す）。松明を下ろして構えに戻る
#     ほかは Claude の案：
#     kt_c1：連擊の一撃目。左足を踏み出しながら、鉈を右肩の上から左下へ斜めに斬り下ろす（袈裟斬り。当たりは 0.30 秒）
#     kt_c2：二撃目。手首を返し、左下から右上へ斬り上げる（0.24 秒）
#     kt_c3：三撃目。体を左へひねって松明を引き、左から右へ顔の高さを松明で殴りつける（0.42 秒。燃える）
#     kt_heavy：強擊の一段目。鉈を頭の後ろへ振りかぶって溜め、左足を大きく踏み込んで、真上から叩き割る（0.95 秒）
#     kt_heavy2：強擊の二段目。松明を左肩の上へ振り上げ、前の地面へ叩きつけて火の粉を散らす（0.46 秒。まわりの草が燃える）
#     kt_sweep：燎原（必殺ボタン）。松明を口の前へ構えて深く吸い、左から右へ体を回しながら、前を広く焼き払う（0.72〜1.92 秒）
#     kt_crit：致命攻撃（正面から。無防備な相手へ）。鉈を胸へ叩き込んで押し倒し（0.62 秒。される側は crit_v）、踏み込んでかがみ、
#       倒れた相手へ松明を押しつけて（1.45〜1.95 秒）、身を起こす。踏み込む CRIT_END m は動きの中で腰を運ぶ
#     kt_frenzy：發狂（誦屍の讀經。1.5 秒）。鉈と松明を頭の上へ突き上げ、震えながら叫ぶ
#     kt_idle（待機）・kt_walk（歩き）・kt_run（走り）。歩き・走りの間も松明を胸の高さで前へ掲げる（足もとを照らす）
#   当たる時刻・踏み込みは game/data.js の CREATURES.torchman.moves と同じにする
#
#   鉈（assets/weapons/machete.glb）：右手の持ち手の点から、親指の側へ刃先、刃（ふくらんだ側）は拳の甲の向き（斧屍の手斧と同じ書き方。振りの軸 × 刃の向き＝刃）。
#   松明（assets/weapons/torch.glb）：左手の持ち手の点から、親指の側へ火の付く頭（0.25〜0.49 m 先）。拳の中を棒が通るように握る（ik_rig.py の auto）
import math
from ik_rig import *   # noqa: F401,F403
from mathutils import Vector
from fork_moves import hd, stepped, steps_moved, foot_path, lifted, compose, gait_foot


class Torch:
    """紅炬の体の寸法（休みの姿勢から測る。黑叉と同じ体）で、右手の鉈と左手の松明の書き方を作る"""

    def __init__(self, rig):
        h, K = rig.rest_h, rig.K
        self.sh = -h['R_Upperarm'].x / K       # 肩の幅の半分（m）
        self.ar = rig.AR / K                    # 腕の長さ（m）

    def right(self, hand, d, yaw=0.0, pole=(0.6, -1, -0.2), axis=(1, 0, 0)):
        """鉈：右手の持ち手 hand（m。両肩の真ん中から、胸の向きで 右・上・前）と刃先の向き d。
        axis：振りの軸（胸の向き。右 (1,0,0) なら縦に振り下ろす、上 (0,1,0) なら左から右へ横に払う）。刃は axis × 刃先の向き"""
        dn = Vector(d).normalized()
        rh = Vector(hand) - Vector((self.sh, 0, 0))
        e = Vector(axis).normalized().cross(dn)
        if e.length < 0.2:
            e = Vector((1, 0, 0)).cross(dn)
        e.normalize()
        return {'grip': rot_y(tuple(rh / self.ar), yaw), 'blade': rot_y(tuple(dn), yaw), 'edge': rot_y(tuple(e), yaw),
                'pole': rot_y(pole, yaw)}

    def left(self, hand, d, yaw=0.0, pole=(-0.6, -1, 0.1)):
        """松明：左手の持ち手 hand（m。両肩の真ん中から）と、火の付く頭の向き d。拳の中を棒が通るように握る（auto）"""
        lh = Vector(hand) + Vector((self.sh, 0, 0))
        return {'grip': rot_y(tuple(lh / self.ar), yaw), 'blade': rot_y(tuple(Vector(d).normalized()), yaw), 'auto': 1.0, 'roll': 0.0,
                'pole': rot_y(pole, yaw)}

    def pose(self, base, yaw, chest, hand, d, torch=None, hip=None, pitch=None, pole=(0.6, -1, -0.2), lpole=(-0.6, -1, 0.1),
             axis=(1, 0, 0), **kw):
        """腰の向き yaw（度）・胸のひねり chest（yaw, pitch, roll）。hand・d・axis・torch は胸の向き（腰＋胸のひねり）で書く。
        torch：(左手の所, 頭の向き)。書かなければ構えの松明（TORCH_UP）"""
        yt = yaw + chest[0]
        R = self.right(hand, d, yt, pole, axis)
        lh, ld = torch or TORCH_UP
        L = self.left(lh, ld, yt, lpole)
        out = P(base, hip_rot=(yaw, base['hip_rot'][1] if pitch is None else pitch, 0), chest=chest, R=R, L=L, **kw)
        if hip is not None:
            out['hip'] = hip
        return out


# 構えの松明：左の胸の前で、頭を上へ少し前へ傾けて掲げる（足もとと前を照らす）
TORCH_UP = ((-0.24, -0.22, 0.30), hd(-10, 62))
# 構えの足（左足が前。右足は後ろで外へ開く）
SL, SR = (-0.15, 0.18, 6, 0, 0), (0.19, -0.18, 26, 0, 0)


def stance(T):
    """構え：膝を少し曲げ、左足が前。鉈は右の腰の横で刃先を前へ低く提げ（刃は下）、松明は左の胸の前で掲げる"""
    base = {
        'hip': (0.0, -0.07, 0.0), 'hip_rot': (14, 10, 0), 'chest': (-4, 8, 0), 'look': (0, 0), 'look_k': 0.85,
        'R_clav': 0.0, 'L_clav': 0.0, 'L_foot': SL, 'R_foot': SR,
    }
    yt = 14 - 4
    base['R'] = T.right((0.26, -0.42, 0.20), hd(6, -8), yt, pole=(0.7, -0.6, -0.5))
    base['L'] = T.left(*TORCH_UP, yaw=yt)
    return base


# ---- 待機・歩き・走り ----
WALK_T = 1.0      # 歩きの 1 回り（2 歩）の秒（黑叉と同じ）
WALK_V = 1.5      # 歩きの速さ（m/秒。game/data.js の torchman の speed 0.5 × 3 m/秒）
RUN_T = 0.7
RUN_V = 2.55      # 走りの速さ（speed 0.5 × run 1.7 × 3 m/秒）


def idle_keys(T, S):
    """待機（3 秒で繰り返す）：構えたまま息をし、松明を少し揺らしてあたりを見回す"""
    a = T.pose(S, 14, (2, 10, 0), (0.26, -0.43, 0.20), hd(6, -8), torch=((-0.25, -0.20, 0.32), hd(-14, 64)), hip=(0.0, -0.08, 0.0),
               pole=(0.7, -0.6, -0.5), look=(-14, 2))
    b = T.pose(S, 14, (-6, 9, 0), (0.26, -0.42, 0.20), hd(6, -8), torch=((-0.22, -0.23, 0.30), hd(-6, 60)), hip=(0.0, -0.075, 0.0),
               pole=(0.7, -0.6, -0.5), look=(10, 0))
    return [(0.0, S, None), (1.0, a, 'io'), (2.0, b, 'io'), (3.0, S, 'io')]


def walk_fn(T, S):
    """歩き（1 秒で 2 歩）：背を少し丸め、松明を胸の前で掲げて前を照らす。鉈は右手に提げ、歩みに合わせて少し揺れる"""
    duty = 0.6
    stride = WALK_V * WALK_T * duty

    def fn(t):
        u = (t / WALK_T) % 1.0
        c = math.cos(4 * math.pi * u)
        s = math.sin(2 * math.pi * (u - 0.06))
        y = -0.05 + 0.025 * (1 - c) / 2
        yaw = 6 - 6 * s
        cy = 2 - (yaw - 6) * 0.8
        return T.pose(S, yaw, (cy, 6, 2.5 * s), (0.24, -0.44 + 0.01 * c, 0.14 + 0.05 * s), hd(4, -20 + 6 * s),
                      torch=((-0.24, -0.20 + 0.008 * c, 0.30), hd(-10, 62)), hip=(-0.03 * s, y, 0.0), pitch=6, pole=(0.7, -0.6, -0.5),
                      look=(0, 0), L_foot=gait_foot(u, -0.13, -4, stride, duty, 0.10), R_foot=gait_foot(u - 0.5, 0.15, 8, stride, duty, 0.10))
    return fn


def run_fn(T, S):
    """走り（0.7 秒で 2 歩）：前へ傾き、松明は前へ突き出して低く、鉈は右の腰で腕と一緒に振る"""
    duty = 0.4
    stride = RUN_V * RUN_T * duty

    def fn(t):
        u = (t / RUN_T) % 1.0
        c = math.cos(4 * math.pi * u)
        s = math.sin(2 * math.pi * (u - 0.1))
        y = -0.08 + 0.05 * (1 - c) / 2
        yaw = 10 - 8 * s
        cy = 2 - (yaw - 10) * 0.9
        return T.pose(S, yaw, (cy, 12, 0), (0.26, -0.36, 0.10 + 0.14 * s), hd(4, -10 + 18 * s), torch=((-0.20, -0.22, 0.36 - 0.06 * s), hd(-6, 40)),
                      hip=(-0.025 * s, y, 0.06), pitch=16, pole=(0.7, -0.6, -0.5), look=(0, -6),
                      L_foot=gait_foot(u, -0.12, -4, stride, duty, 0.16), R_foot=gait_foot(u - 0.5, 0.14, 8, stride, duty, 0.16))
    return fn


# ---- 連擊 ----
C1_STEPS = [(0.06, 0.28, 0.45)]
C2_STEPS = [(0.06, 0.22, 0.35)]
# 松明を脇へ広げて釣り合いを取る所（鉈を振る間）
TORCH_OUT = ((-0.36, -0.10, 0.16), hd(-40, 56))


def c1_fn(T, S):
    """一撃目：左足を一歩踏み出しながら（0.06〜0.28）鉈を右肩の上へ振りかぶり、左足が着くと右上から左下へ斜めに斬り下ろす（当たりは 0.30 秒）。
    松明は左へ広げて釣り合いを取る。後ろに残った右足を引き寄せて構えに戻る"""
    X = (0.8, -0.55, 0)   # 振りの軸：右上から左下への斜め
    wind = T.pose(S, 30, (16, -4, 0), (0.30, 0.18, -0.04), hd(170, -10), torch=TORCH_OUT, axis=X, hip=(0.0, -0.05, -0.02), pitch=6,
                  pole=(1, 0.2, -0.3), look=(-10, -2), R_clav=16.0)
    land = T.pose(S, 18, (8, 4, 0), (0.24, 0.12, 0.10), hd(150, 20), torch=TORCH_OUT, axis=X, hip=(0.0, -0.10, 0.02), pitch=12,
                  pole=(1, 0.1, -0.3), look=(-4, 2), R_clav=12.0)
    hit = T.pose(S, -10, (-14, 20, -4), (0.02, -0.20, 0.48), hd(-22, 22), torch=((-0.40, -0.16, 0.06), hd(-60, 50)), axis=X,
                 hip=(0.0, -0.15, 0.08), pitch=22, pole=(0.7, -0.8, -0.1), look=(2, 10))
    follow = T.pose(S, -22, (-20, 26, -6), (-0.20, -0.50, 0.26), hd(-75, -20), torch=((-0.42, -0.20, -0.02), hd(-80, 48)), axis=X,
                    hip=(-0.02, -0.17, 0.08), pitch=24, pole=(0.3, -1, 0.3), look=(8, 14))
    hold = P(follow, hip=(-0.02, -0.16, 0.07))
    keys = [(0.0, S, None), (0.12, wind, 'io'), (0.22, land, 'i'), (0.30, hit, 'l'), (0.42, follow, 'o'), (0.54, hold, 'io'), (0.80, S, 'io')]
    mv = steps_moved(C1_STEPS)
    L1 = (SL[0], SL[1] + 0.50, SL[2], 0, 0)
    R1 = (SR[0], SR[1] + 0.45, SR[2], 0, 0)
    feet = {'L': foot_path([(0.0, SL), (0.06, SL), (0.17, lifted(SL, L1, 0.10)), (0.28, L1)]),
            'R': foot_path([(0.0, SR), (0.56, SR), (0.67, lifted(SR, R1, 0.06)), (0.78, R1)])}
    return keys, compose(keys, feet, mv), hold


def c2_fn(T, S, start):
    """二撃目：手首を返して鉈を左の腰へ低く構え（0.12 秒）、右足を寄せながら左下から右上へ斬り上げる（当たりは 0.24 秒）"""
    X = (-0.7, -0.7, 0)   # 振りの軸：左下から右上への斜め（刃は軸 × 刃先の向き＝上へ進む向き）
    low = T.pose(S, -24, (-18, 20, 0), (-0.16, -0.48, 0.30), hd(-60, -30), torch=TORCH_OUT, axis=X, hip=(0.0, -0.15, 0.04), pitch=20,
                 pole=(0.4, -1, 0.3), look=(8, 12))
    hit = T.pose(S, 6, (4, 6, 0), (0.12, -0.10, 0.50), hd(30, 30), torch=((-0.38, -0.12, 0.10), hd(-50, 56)), axis=X,
                 hip=(0.0, -0.10, 0.08), pitch=10, pole=(0.8, -0.8, -0.2), look=(-2, 0))
    follow = T.pose(S, 22, (16, -6, 0), (0.30, 0.20, 0.22), hd(120, 60), torch=TORCH_OUT, axis=X, hip=(0.0, -0.06, 0.04), pitch=4,
                    pole=(1, 0.2, -0.4), look=(-10, -6), R_clav=16.0)
    hold = P(follow, hip=(0.0, -0.07, 0.03))
    keys = [(0.0, start, None), (0.12, low, 'io'), (0.19, P(low, hip=(0.0, -0.13, 0.06)), 'i'), (0.24, hit, 'l'), (0.36, follow, 'o'),
            (0.48, hold, 'io'), (0.75, S, 'io')]
    mv = steps_moved(C2_STEPS)
    # 始め：一撃目のつなぎ（link 0.50 秒）の所（左足が前 SL+0.05・右足は後ろに残ったまま SR-0.45。体から）。
    #   右足は、かがむ間に寄せる（体が運ばれた後に構えの所 SR へ着く）。左足は踏み込み、終わりに構えの所へ戻す
    L0, R0 = (SL[0], SL[1] + 0.05, SL[2], 0, 0), (SR[0], SR[1] - 0.45, SR[2], 0, 0)
    L1 = (SL[0], SL[1] + 0.05 + 0.35, SL[2], 0, 0)
    Le = (SL[0], SL[1] + 0.35, SL[2], 0, 0)
    R1 = (SR[0], SR[1] + 0.35, SR[2], 0, 0)
    feet = {'L': foot_path([(0.0, L0), (0.06, L0), (0.14, lifted(L0, L1, 0.08)), (0.22, L1), (0.52, L1), (0.62, lifted(L1, Le, 0.04)), (0.72, Le)]),
            'R': foot_path([(0.0, R0), (0.03, R0), (0.10, lifted(R0, R1, 0.07)), (0.17, R1)])}
    return keys, compose(keys, feet, mv), hold


def c3_fn(T, S, start):
    """三撃目：体を左へ大きくひねって松明を左の後ろへ引き（0.24 秒）、右足を軸に体を右へ回して、
    松明で顔の高さを左から右へ殴りつける（当たりは 0.42 秒）。鉈は右の腰へ引いておく。振り切って構えに戻る"""
    lo = (0.30, -0.40, 0.0)        # 鉈：右の腰の横（刃先は前の下）
    wind = T.pose(S, -40, (-30, 6, -4), lo, hd(20, -30), torch=((-0.42, -0.02, -0.18), hd(-130, 40)), hip=(-0.03, -0.12, -0.03), pitch=8,
                  pole=(0.7, -0.6, -0.5), lpole=(-0.6, -0.6, -0.8), look=(-20, 0))
    pre = T.pose(S, -14, (-12, 8, 0), lo, hd(20, -30), torch=((-0.36, 0.0, 0.14), hd(-70, 24)), hip=(-0.01, -0.13, 0.02), pitch=10,
                 pole=(0.7, -0.6, -0.5), lpole=(-0.8, -0.6, -0.3), look=(-4, 0))
    hit = T.pose(S, 12, (8, 8, 4), lo, hd(20, -30), torch=((-0.02, 0.02, 0.44), hd(20, 18)), hip=(0.02, -0.14, 0.06), pitch=12,
                 pole=(0.7, -0.6, -0.5), lpole=(-0.6, -1, -0.2), look=(0, 2))
    follow = T.pose(S, 40, (30, 8, 8), lo, hd(20, -30), torch=((0.22, -0.06, 0.30), hd(80, 10)), hip=(0.04, -0.14, 0.05), pitch=12,
                    pole=(0.7, -0.6, -0.5), lpole=(-0.2, -1, -0.6), look=(24, 2))
    hold = P(follow, hip=(0.04, -0.13, 0.04))
    keys = [(0.0, start, None), (0.24, wind, 'io'), (0.36, pre, 'i'), (0.42, hit, 'l'), (0.58, follow, 'o'), (0.80, hold, 'io'), (1.15, S, 'io')]
    # 始め：二撃目の後（左足 0.18・右足 -0.18。体から＝構えの足）。右足を軸に回る（左足はかかとを上げて回し、終わりに構えの所へ）
    Lw = (SL[0] - 0.02, SL[1] + 0.04, -24, 0, 0)
    Lf = (SL[0] + 0.02, SL[1], 30, 30, 0, 20)
    feet = {'R': foot_path([(0.0, SR), (0.24, (SR[0], SR[1], 10, 0, 0)), (0.58, (SR[0], SR[1], 40, 10, 0)), (0.90, (SR[0], SR[1], 30, 0, 0)), (1.15, SR)]),
            'L': foot_path([(0.0, SL), (0.24, Lw), (0.42, (SL[0], SL[1] + 0.02, 10, 16, 0, 10)), (0.58, Lf), (0.85, Lf), (1.02, (SL[0], SL[1], SL[2], 0, 0.04)),
                            (1.15, SL)])}
    return keys, compose(keys, feet)


# ---- 強擊 ----
HEAVY_STEPS = [(0.70, 0.92, 0.6)]
HEAVY_HIT = 0.95


def heavy_fn(T, S):
    """強擊の一段目：鉈を頭の後ろへ大きく振りかぶり（0.40 秒）、松明を前へ突き出して狙いを付けて溜め（〜0.70 秒）、
    左足を大きく踏み込みながら（0.70〜0.92）、真上から叩き割る（当たりは 0.95 秒）。刃を地面から引き抜いて構えに戻る"""
    X = (1, 0, 0)   # 振りの軸：右＝真上から下へ
    raise_ = T.pose(S, 10, (4, -6, 0), (0.12, 0.40, 0.02), hd(170, 55), torch=((-0.30, -0.06, 0.40), hd(-20, 40)), axis=X,
                    hip=(0.0, -0.05, -0.04), pitch=-2, pole=(1, 0.4, -0.2), lpole=(-0.7, -0.8, -0.2), look=(0, -6), R_clav=20.0)
    coil = T.pose(S, 12, (6, -12, 0), (0.12, 0.44, -0.04), hd(175, 45), torch=((-0.30, -0.08, 0.42), hd(-16, 36)), axis=X,
                  hip=(0.0, -0.08, -0.06), pitch=-6, pole=(1, 0.4, -0.2), lpole=(-0.7, -0.8, -0.2), look=(0, -8), R_clav=22.0)
    drop = T.pose(S, 2, (0, 6, 0), (0.10, 0.34, 0.30), hd(40, 70), torch=TORCH_OUT, axis=X, hip=(0.0, -0.10, 0.04), pitch=8,
                  pole=(1, 0.2, -0.3), look=(0, 2), R_clav=14.0)
    hit = T.pose(S, -4, (-6, 30, 0), (0.06, -0.30, 0.56), hd(-4, -40), torch=((-0.40, -0.22, 0.10), hd(-60, 44)), axis=X,
                 hip=(0.0, -0.24, 0.12), pitch=30, pole=(0.6, -1, 0), look=(0, 24))
    press = P(hit, hip=(0.0, -0.27, 0.13), pitch=32)
    pull = T.pose(S, -4, (0, 10, 0), (0.20, -0.12, 0.26), hd(30, 30), torch=TORCH_OUT, hip=(0.0, -0.14, 0.0), pitch=8, pole=(0.6, -1, 0.3),
                  look=(0, 10))
    keys = [(0.0, S, None), (0.40, raise_, 'io'), (0.70, coil, 'io'), (0.88, drop, 'i'), (HEAVY_HIT, hit, 'l'), (1.08, press, 'o'),
            (1.28, P(press, hip=(0.0, -0.25, 0.12)), 'io'), (1.48, pull, 'io'), (1.75, S, 'io')]
    mv = steps_moved(HEAVY_STEPS)
    L1 = (SL[0], SL[1] + 0.6 + 0.12, SL[2], 0, 0)
    R1 = (SR[0], SR[1] + 0.6, SR[2], 0, 0)
    Le = (SL[0], SL[1] + 0.6, SL[2], 0, 0)
    feet = {'L': foot_path([(0.0, SL), (0.70, SL), (0.81, lifted(SL, L1, 0.14)), (0.92, L1), (1.50, L1), (1.62, lifted(L1, Le, 0.05)), (1.75, Le)]),
            'R': foot_path([(0.0, SR), (0.92, (SR[0], SR[1], SR[2], 20, 0)), (1.40, (SR[0], SR[1], SR[2], 10, 0)), (1.52, lifted(SR, R1, 0.06)), (1.64, R1)])}
    return keys, compose(keys, feet, mv), hit


def heavy2_fn(T, S, start):
    """強擊の二段目：刃を引き抜きざま身を起こし、松明を左肩の上へ振り上げ（0.28 秒）、深くかがみながら前の地面へ叩きつける
    （当たりは 0.46 秒。火の粉が散って、まわりの草が燃える）。構えに戻る"""
    lo = (0.30, -0.34, 0.04)
    up = T.pose(S, -10, (-10, -8, 0), lo, hd(30, -20), torch=((-0.22, 0.34, -0.02), hd(-150, 40)), hip=(0.0, -0.06, -0.02), pitch=2,
                pole=(0.7, -0.6, -0.5), lpole=(-0.8, 0.2, -0.4), look=(0, -6), L_clav=18.0)
    slam = T.pose(S, 4, (0, 34, 0), lo, hd(30, -20), torch=((-0.10, -0.40, 0.52), hd(-4, -50)), hip=(0.0, -0.32, 0.10), pitch=36,
                  pole=(0.7, -0.6, -0.5), lpole=(-0.6, -0.6, -0.4), look=(0, 30))
    hold = P(slam, hip=(0.0, -0.34, 0.10), pitch=38)
    keys = [(0.0, start, None), (0.28, up, 'io'), (0.40, P(up, hip=(0.0, -0.12, 0.02)), 'i'), (0.46, slam, 'l'), (0.62, hold, 'o'),
            (0.90, P(hold, hip=(0.0, -0.28, 0.08)), 'io'), (1.35, S, 'io')]
    # 始め：強擊の一段目の後（左足 +0.30・右足は構え -0.18。体から）。終わりに左足を構えの所へ
    L0 = (SL[0], SL[1] + 0.12, SL[2], 0, 0)
    feet = {'L': foot_path([(0.0, L0), (1.10, L0), (1.22, lifted(L0, SL, 0.05)), (1.35, SL)]),
            'R': foot_path([(0.0, SR), (0.46, (SR[0], SR[1], SR[2], 24, 0)), (1.0, SR)])}
    return keys, compose(keys, feet)


# ---- 火吹き（特殊攻撃）・燎原（必殺ボタン） ----
BREATH = (0.62, 1.75)    # 炎を吹いている間（秒。game/data.js の moves.breath.fire と同じ）
SWEEP = (0.72, 1.92)     # 燎原：左から右へ焼き払う間（moves.sweep.fire と同じ）
SWEEP_YAW = 60           # 燎原：胸の向きを、前から左右へ何度まで回すか（moves.sweep.turn と同じ）
# 口の前の松明：左手は口の下の前、頭は上へ立てて少し前へ（火が口の 0.3 m 前に来る）
MOUTH = ((-0.06, -0.24, 0.30), hd(8, 72))
LOW_R = (0.30, -0.40, 0.02)   # 火を吹く間の鉈：右の腰の横に下げる


def breath_fn(T, S):
    """火吹き（利用者の指示「松明を口元に構え、火を吹く」）：松明を口の前へ立てて構え（0.30 秒）、胸を反らして息を吸い（0.55 秒）、
    前へ身を乗り出して、松明の火へ吹きつけ続ける（0.62〜1.75 秒）。息を吐ききって、松明を下ろして構えに戻る（2.30 秒）"""
    hold = T.pose(S, 6, (0, 4, 0), LOW_R, hd(10, -40), torch=MOUTH, hip=(0.0, -0.08, 0.0), pitch=6, pole=(0.7, -0.6, -0.5),
                  lpole=(-0.8, -1, -0.2), look=(0, 0))
    inhale = T.pose(S, 6, (0, -12, 0), LOW_R, hd(10, -40), torch=((-0.06, -0.20, 0.26), hd(8, 76)), hip=(0.0, -0.05, -0.05), pitch=-2,
                    pole=(0.7, -0.6, -0.5), lpole=(-0.8, -1, -0.2), look=(0, -12))

    def blow(k=0.0):
        return T.pose(S, 4, (0, 14 + k, 0), LOW_R, hd(10, -40), torch=((-0.06, -0.26, 0.34), hd(6, 66)), hip=(0.0, -0.12, 0.06), pitch=12,
                      pole=(0.7, -0.6, -0.5), lpole=(-0.8, -1, -0.2), look=(0, 2 - k))
    keys = [(0.0, S, None), (0.30, hold, 'io'), (0.55, inhale, 'io'), (BREATH[0], blow(), 'i')]
    t, i = BREATH[0], 0
    while t + 0.14 < BREATH[1]:
        t += 0.14
        keys.append((round(t, 3), blow(1.5 if i % 2 else -1.0), 'io'))
        i += 1
    keys += [(BREATH[1], blow(), 'io'), (1.95, P(hold, hip=(0.0, -0.10, 0.02)), 'io'), (2.30, S, 'io')]
    feet = {'L': foot_path([(0.0, SL), (2.30, SL)]), 'R': foot_path([(0.0, SR), (0.62, (SR[0], SR[1], SR[2], 16, 0)), (1.75, (SR[0], SR[1], SR[2], 16, 0)), (2.30, SR)])}
    return keys, compose(keys, feet)


def sweep_fn(T, S):
    """燎原（必殺ボタン）：松明を口の前へ構えて体を左へひねり（0.36 秒）、深く息を吸い（0.66 秒）、
    火を吹きながら、腰と胸を左から右へ回して前を広く焼き払う（0.72〜1.92 秒）。吹き終えて構えに戻る（2.60 秒）"""
    def at(turn, k=0.0, inhale=False):
        """turn：胸の向き（度。左が負）"""
        hy = turn * 0.55
        if inhale:
            return T.pose(S, hy, (turn - hy, -14, 0), LOW_R, hd(10, -40), torch=((-0.06, -0.20, 0.26), hd(8, 76)), hip=(0.0, -0.06, -0.05), pitch=-2,
                          pole=(0.7, -0.6, -0.5), lpole=(-0.8, -1, -0.2), look=(0, -14))
        return T.pose(S, hy, (turn - hy, 14 + k, 0), LOW_R, hd(10, -40), torch=((-0.06, -0.26, 0.34), hd(6, 66)), hip=(0.0, -0.13, 0.06), pitch=12,
                      pole=(0.7, -0.6, -0.5), lpole=(-0.8, -1, -0.2), look=(0, 2 - k))
    keys = [(0.0, S, None), (0.36, at(-SWEEP_YAW + 6, inhale=True), 'io'), (0.66, at(-SWEEP_YAW - 4, inhale=True), 'io'), (SWEEP[0], at(-SWEEP_YAW), 'i')]
    n = 8
    for i in range(1, n + 1):
        u = i / n
        keys.append((round(SWEEP[0] + (SWEEP[1] - SWEEP[0]) * u, 3), at(-SWEEP_YAW + 2 * SWEEP_YAW * u, 1.5 if i % 2 else -1.0), 'l'))
    keys += [(2.15, at(SWEEP_YAW - 10), 'o'), (2.60, S, 'io')]
    # 足：左足は前のまま、つま先の向きだけ回す。右足はかかとを上げて回す
    feet = {'L': foot_path([(0.0, SL), (0.66, (SL[0], SL[1], -20, 0, 0)), (SWEEP[1], (SL[0], SL[1], 26, 0, 0)), (2.60, SL)]),
            'R': foot_path([(0.0, SR), (0.66, (SR[0], SR[1], 4, 10, 0)), (SWEEP[1], (SR[0], SR[1], 50, 24, 0, 14)), (2.30, (SR[0], SR[1], 34, 0, 0)), (2.60, SR)])}
    return keys, compose(keys, feet)


# ---- 致命攻撃 ----
CRIT_END = 0.6   # 致命攻撃で前へ進んだ m（game/data.js の CREATURES.torchman.crit.end.f と同じ）


def crit_fn(T, S):
    """致命攻撃（2.6 秒）：鉈を頭の上へ振りかぶって溜め（0.40 秒）、胸へ叩き込む（0.62 秒。される側は crit_v で仰向けに倒れ始める）。
    押し倒すように振り抜き、踏み込んで深くかがみ（1.05〜1.35）、倒れた相手へ松明を押しつける（1.45〜1.95 秒）。身を起こして構えに戻る"""
    X = (1, 0.15, 0)
    raise_ = T.pose(S, 8, (4, -6, 0), (0.12, 0.40, 0.02), hd(170, 55), torch=TORCH_OUT, axis=X, hip=(0.0, -0.05, -0.04), pitch=-2,
                    pole=(1, 0.4, -0.2), look=(0, -10), R_clav=20.0)
    top = P(raise_, hip=(0.0, -0.07, -0.06), look=(0, -8))
    hit = T.pose(S, -4, (-6, 18, 0), (0.06, -0.02, 0.56), hd(-6, -22), torch=((-0.40, -0.16, 0.06), hd(-60, 50)), axis=X,
                 hip=(0.0, -0.14, 0.10), pitch=20, pole=(0.6, -1, 0), look=(0, 12))
    through = T.pose(S, -6, (-8, 30, 0), (0.00, -0.34, 0.44), hd(-20, -56), torch=((-0.40, -0.18, 0.04), hd(-60, 50)), axis=X,
                     hip=(0.0, -0.22, 0.12), pitch=28, pole=(0.5, -1, 0.1), look=(0, 22))
    kneel = T.pose(S, 6, (0, 40, 0), (0.32, -0.46, 0.0), hd(20, -30), torch=((-0.20, -0.30, 0.40), hd(-10, 10)), hip=(0.0, -0.40, 0.10), pitch=40,
                   pole=(0.7, -0.6, -0.5), lpole=(-0.7, -0.8, -0.2), look=(0, 34))

    def burn(k=0.0):
        return T.pose(S, 6, (0, 44, 0), (0.32, -0.46, 0.0), hd(20, -30), torch=((-0.14, -0.52 + k, 0.46), hd(-4, -46)), hip=(0.0, -0.46, 0.12),
                      pitch=44, pole=(0.7, -0.6, -0.5), lpole=(-0.7, -0.8, -0.2), look=(0, 40))
    rise = T.pose(S, 4, (0, 14, 0), (0.28, -0.40, 0.12), hd(10, -12), torch=TORCH_UP, hip=(0.0, -0.14, 0.02), pitch=10, pole=(0.7, -0.6, -0.5),
                  look=(0, 14))
    keys = [(0.0, S, None), (0.30, raise_, 'io'), (0.54, top, 'io'), (0.58, P(top, hip=(0.0, -0.05, 0.0)), 'i'), (0.62, hit, 'l'),
            (0.78, through, 'o'), (1.05, P(through, hip=(0.0, -0.20, 0.10)), 'io'), (1.35, kneel, 'io'), (1.45, burn(), 'i'),
            (1.60, burn(0.03), 'io'), (1.75, burn(-0.02), 'io'), (1.95, burn(0.02), 'io'), (2.25, rise, 'io'), (2.60, S, 'io')]
    mv = steps_moved([(1.05, 1.35, CRIT_END)])
    R1 = (SR[0], SR[1] + CRIT_END + 0.20, SR[2], 0, 0)
    L1 = (SL[0], SL[1] + CRIT_END, SL[2], 0, 0)
    Rb = (SR[0], SR[1] + CRIT_END, SR[2], 0, 0)
    feet = {'R': foot_path([(0.0, SR), (1.05, SR), (1.18, lifted(SR, R1, 0.12)), (1.30, R1), (2.20, R1), (2.36, lifted(R1, Rb, 0.06)), (2.50, Rb)]),
            'L': foot_path([(0.0, SL), (1.15, SL), (1.26, lifted(SL, L1, 0.10)), (1.35, L1)])}
    return keys, compose(keys, feet, mv, root=True)


def frenzy_keys(T, S):
    """發狂（1.5 秒）：かがんで鉈と松明を胸に引き寄せ（0.22 秒）、背を反らして両方を頭の上へ突き上げ（0.42 秒）、天を仰いで震えて叫び（〜1.06 秒）、
    前へうなだれて（1.24 秒）構えに戻る"""
    curl = T.pose(S, 8, (0, 30, 0), (0.14, -0.22, 0.24), hd(10, 50), torch=((-0.14, -0.24, 0.26), hd(-10, 50)), hip=(0.0, -0.17, 0.02), pitch=26,
                  look=(0, 32))

    def burst(j=0.0, k=0.0):
        return T.pose(S, 0, (j * 120, -18 + k * 40, j * 260), (0.30 + j * 0.6, 0.42 - abs(j), 0.06), hd(15, 78),
                      torch=((-0.30 - j * 0.6, 0.42 - abs(j), 0.06), hd(-15, 78)), hip=(0.0, -0.04 - abs(k) * 0.4, -0.05),
                      pitch=-6, pole=(1, 0.3, -0.4), lpole=(-1, 0.3, -0.4), look=(j * 200, -40 + k * 60), R_clav=22.0, L_clav=22.0)
    keys = [(0.0, S, None), (0.22, curl, 'io'), (0.42, burst(), 'o')]
    t = 0.42
    for i in range(7):
        t += 0.09
        j = (0.03 if i % 2 else -0.03) * (1 - i / 9)
        keys.append((round(t, 3), burst(j, 0.06 if i % 3 == 1 else 0.0), 'l'))
    slump = T.pose(S, 8, (-4, 32, 0), (0.22, -0.40, 0.20), hd(10, 20), torch=((-0.20, -0.36, 0.24), hd(-10, 30)), hip=(0.0, -0.17, 0.04), pitch=24,
                   look=(0, 30))
    keys += [(1.24, slump, 'io'), (1.50, S, 'io')]
    return keys


def build(rig):
    """紅炬の鉈と松明の技を作る。返り値：{ 名前: action }（build_creature.py が骨の姿として読み直し、指の握りなどを足す）"""
    T = Torch(rig)
    S = stance(T)
    out = {}

    def make(name, keys=None, loop=False, fn=None, dur=None):
        _, act, _ = make_clip(rig, name + '__ik', fn or (lambda t, k=keys: sample(k, t)), dur or keys[-1][0], loop)
        out[name] = act

    make('kt_idle', idle_keys(T, S), loop=True)
    make('kt_walk', fn=walk_fn(T, S), dur=WALK_T, loop=True)
    make('kt_run', fn=run_fn(T, S), dur=RUN_T, loop=True)
    k1, f1, h1 = c1_fn(T, S)
    make('kt_c1', k1, fn=f1)
    k2, f2, h2 = c2_fn(T, S, h1)
    make('kt_c2', k2, fn=f2)
    k3, f3 = c3_fn(T, S, h2)
    make('kt_c3', k3, fn=f3)
    kh, fh, hh = heavy_fn(T, S)
    make('kt_heavy', kh, fn=fh)
    kh2, fh2 = heavy2_fn(T, S, hh)
    make('kt_heavy2', kh2, fn=fh2)
    kb, fb = breath_fn(T, S)
    make('kt_breath', kb, fn=fb)
    ks, fs = sweep_fn(T, S)
    make('kt_sweep', ks, fn=fs)
    kx, fx = crit_fn(T, S)
    make('kt_crit', kx, fn=fx)
    make('kt_frenzy', frenzy_keys(T, S))
    return out
