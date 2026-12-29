# 紫電劍聖（雙劍）の新しい攻撃の動き（2026-12-28。英雄の動きの完成 ②。Blender 4.2。build_character.py から呼ぶ開発用の道具）
#
#   利用者の指示（2026-12-28）：「瞬時に複数の敵を相手に器用に相手をする英雄たち。モーションは自然で…機動力に応じた英雄たちそれぞれの攻撃モーション」
#   技の形は Claude の案（docs/DESIGN.md「英雄の動きの完成（案）」の表。紫電劍聖は攻めの速さが一番）：
#     連擊 4 段：右袈裟（dw2_cut1）→ 左薙（dw2_cut2）→ 回り斬り（dw2_cut3。左へ 1 回転して 2 本で 2 回当たる）→ 十字斬（dw2_cut4。跳んで十字に斬り下ろす）
#     振り向き斬り（dw2_back_r・dw2_back_l）：後ろの敵へ、振り向きざまに剣で横に払う（右回り・左回り。体を回すのはゲーム）
#     駆け抜け斬り（溜め。dw2_c1_in → dw2_c1_hold → dw2_c1_out）：低く構えて溜め、離すと前へ駆け抜けながら左右へ斬り開く（体を運ぶのはゲーム）
#     雙旋（dw2_spin）：2 本を広げて左へ 2 回転し、周りを斬る（囲みを崩す）
#   前の動き（dw_cut1〜3・dw_c1_*・dw_c2）は消さずに残している（dualsword_moves.py）
#   作り方：腰 → 胸 → 腕 → 剣の順に少しずつ遅れて動き（ik_rig.sample_whip）、足は上げて運ぶ（滑らない。ik_rig.step_foot）。
#   連擊の次の段は、前の段の「次へ移れる時刻（chain）」の姿から始まる（つながりが途切れない）
import math
from ik_rig import *   # noqa: F401,F403
from dualsword_moves import RS, LS, STANCE

# 次の段へ移れる時刻（秒。data.js の TECHNIQUES の chain と同じにする）
CHAIN = {'dw2_cut1': 0.34, 'dw2_cut2': 0.34, 'dw2_cut3': 0.50}


def norm_yaw(Pz, d):
    """向きの数だけ d 度ずらす（1 回転した後の姿を、同じ向きの小さい数に戻す。姿は変わらない）"""
    out = P(Pz, hip_rot=(Pz['hip_rot'][0] + d,) + tuple(Pz['hip_rot'][1:]), look=(Pz['look'][0] + d,) + tuple(Pz['look'][1:]))
    for s in 'RL':
        ft = list(Pz[s + '_foot'])
        ft[2] += d
        out[s + '_foot'] = tuple(ft)
    return out


def at_chain(keys, t):
    """前の段の chain の時刻に見えている姿（次の段の始まり）"""
    return sample_whip(keys, t)


# ======================= 連擊 =======================
def cut1_keys():
    """右袈裟：後ろ足に体重を乗せて腰から右へ巻き、右の剣を右肩の上へ。左足を踏み出しながら腰 → 胸 → 腕の順に戻して、
    右上から左下へ斬り下ろす。左の剣は左の腰へ引いて、次の左薙の溜めにする"""
    S = STANCE
    load = P(S, hip=(0.04, -0.14, -0.08), hip_rot=(50, 4, 0), chest=(18, -4, 0), look=(0, 2), R_clav=12.0,
             R=RS((0.42, 0.60, -0.15), (0.25, 0.55, -0.80), (1, 0.1, -0.4)),
             L=LS((0.16, -0.32, 0.58), (0.25, 0.65, 0.85)))
    hit = P(S, hip=(0.0, -0.20, 0.28), hip_rot=(-8, 14, 0), chest=(-14, 10, 5), look=(0, 6), R_clav=3.0,
            R=RS((-0.08, 0.02, 1.0), (-0.50, -0.45, 0.72), (0.6, -0.8, 0)),
            L=LS((-0.42, -0.40, 0.20), (-0.55, 0.25, -0.75), (-0.9, -0.5, -0.3)),
            L_foot=(-0.22, 0.48, 4, 0, 0), R_foot=(0.20, -0.30, 28, 22, 0))
    follow = P(hit, hip_rot=(-30, 16, 0), chest=(-24, 14, 6),
               R=RS((-0.55, -0.75, 0.40), (-0.55, -0.70, -0.30), (0.3, -1, 0.4)),
               L=LS((-0.58, -0.18, 0.05), (-0.65, 0.15, -0.70), (-0.9, -0.6, -0.3)))
    hold = P(follow, hip=(0.0, -0.18, 0.26), hip_rot=(-28, 14, 0))
    rec = P(S, hip=(0.0, -0.11, 0.10), L_foot=(-0.21, 0.25, 6, 0, 0))
    return [(0.0, S, None), (0.09, load, 'io'), (0.20, hit, 'i'), (0.27, follow, 'o'), (0.36, hold, 'io'), (0.50, rec, 'io'), (0.64, S, 'io')]


def cut2_keys(start):
    """左薙：右足を前へ踏み替えながら（左足は後ろへ）、腰を左へ巻いて左の剣をさらに引き、腰から戻して左から右へ水平に薙ぐ。
    右の剣は右の腰の低い所へ（次の回り斬りの構え）"""
    S = STANCE
    coil = P(start, hip=(0.0, -0.17, 0.22), hip_rot=(-42, 10, 0), chest=(-26, 6, 0), look=(0, 3), L_clav=8.0,
             L=LS((-0.65, -0.02, -0.05), (-0.70, 0.10, -0.70), (-0.9, -0.6, -0.3)),
             R=RS((0.30, -0.55, 0.38), (0.30, 0.35, 1.0)),
             R_foot=(0.18, 0.12, 22, 0, 0))
    hit = P(coil, hip=(0.02, -0.17, 0.24), hip_rot=(16, 9, 0), chest=(18, 4, 0), look=(0, 4), L_clav=2.0,
            L=LS((0.20, -0.08, 1.0), (0.62, 0.05, 0.78), (-0.4, -1, 0)),
            R=RS((0.45, -0.55, 0.20), (0.55, 0.25, -0.80), (0.8, -0.6, -0.2)),
            R_foot=(0.20, 0.38, 14, 0, 0), L_foot=(-0.22, 0.04, 14, 18, 0))
    follow = P(hit, hip_rot=(40, 7, 0), chest=(24, 4, 0),
               L=LS((0.80, -0.12, 0.45), (0.92, 0.0, -0.25), (-0.2, -1, 0.4)),
               R=RS((0.55, -0.45, 0.05), (0.75, 0.15, -0.65), (0.9, -0.5, -0.2)))
    hold = P(follow, hip=(0.02, -0.16, 0.23), hip_rot=(38, 7, 0))
    rec = P(S, hip=(0.0, -0.11, 0.08), R_foot=(0.20, -0.05, 30, 0, 0), L_foot=(-0.20, 0.10, 8, 0, 0))
    return [(0.0, start, None), (0.09, coil, 'io'), (0.19, hit, 'i'), (0.26, follow, 'o'), (0.34, hold, 'io'), (0.50, rec, 'io'), (0.66, S, 'io')]


def spin_pose(base, yaw, pivot, rel, yaw0, r_arm, l_arm, l_lift=0.0, hip_u=-0.18, pitch=14, chest=(0, 8, -6), r_heel=14):
    """右足のつま先を軸に回る姿（右足はその場で向きだけ変わり、腰と左足は右足のまわりを回る）。
    rel：回り始め（yaw0）の、右足から見た腰と左足の所（{'hip': (右, 前), 'L': (右, 前, 向き)}）。腕は胸から見た向きで書く"""
    d = yaw - yaw0
    hr, _, hf = rot_y((rel['hip'][0], 0, rel['hip'][1]), d)
    lr, _, lf = rot_y((rel['L'][0], 0, rel['L'][1]), d)
    out = P(base, hip=(pivot[0] + hr, hip_u, pivot[1] + hf), hip_rot=(yaw, pitch, 0), chest=chest, look=(yaw + chest[0] * 0.5, 4))
    out['R_foot'] = (pivot[0], pivot[1], pivot[2] + d, r_heel, 0.0)
    out['L_foot'] = (pivot[0] + lr, pivot[1] + lf, rel['L'][2] + d, 10 if l_lift else 0, l_lift)
    out['R'] = chest_arm(r_arm, yaw + chest[0])
    out['L'] = chest_arm(l_arm, yaw + chest[0])
    return out


SPIN_R = RS((0.78, -0.32, 0.38), (0.90, -0.18, -0.38), (0.1, -1, 0.3))   # 左へ回る間、右の剣は腰の高さで右へ広げて刃を後ろへ寝かせる（追いかける）
SPIN_L = LS((-0.70, 0.02, 0.10), (-0.88, 0.22, 0.42), (-0.2, -1, 0.2))    # 左の剣は肩の高さで左へ。刃を前へ（後ろへ回る側なので、刃が追う）


def spin_run(start, t0, t1, y_from, y_to, pivot, rel, y0, steps, plant=(), hip_u=-0.19):
    """左へ回る間のキー（steps 回に分ける）。plant：左足を地面に着く回の番号（ほかは浮かせて回す）"""
    keys = []
    for i in range(1, steps + 1):
        yaw = y_from + (y_to - y_from) * i / steps
        lift = 0.0 if i in plant or i == steps else 0.06
        keys.append((t0 + (t1 - t0) * i / steps, spin_pose(start, yaw, pivot, rel, y0, SPIN_R, SPIN_L, lift, hip_u=hip_u), 'l'))
    return keys


def cut3_keys(start):
    """回り斬り：左薙で右へ巻いた体を、右足のつま先を軸に左へ 1 回転させ、2 本を左右へ広げて周りを斬る。
    右の剣が前を通る所（左へ 90°）と、左の剣が前を通る所（左へ 270°）で当たる。最後は相手へ向いて低く構える"""
    y0 = start['hip_rot'][0]
    rf = start['R_foot']
    pivot = (rf[0], rf[1], rf[2])
    lf = start['L_foot']
    rel = {'hip': (start['hip'][0] - rf[0], start['hip'][2] - rf[1]), 'L': (lf[0] - rf[0], lf[1] - rf[1], lf[2])}
    wind = spin_pose(start, y0 + 12, pivot, rel, y0, RS((0.70, -0.30, 0.05), (0.80, 0.05, -0.55)), LS((0.35, -0.25, 0.70), (0.70, 0.10, 0.70)),
                     hip_u=-0.22, pitch=12, chest=(10, 8, 0))
    keys = [(0.0, start, None), (0.07, wind, 'io'), (0.11, spin_pose(start, y0 - 5, pivot, rel, y0, SPIN_R, SPIN_L, 0.0, hip_u=-0.20), 'i')]
    y_end = 22 - 360
    keys += spin_run(start, 0.11, 0.42, y0 - 5, y_end - 8, pivot, rel, y0, 6, plant=(3,))
    fin = spin_pose(start, y_end, pivot, rel, y0, RS((0.30, -0.50, 0.55), (0.10, 0.35, 1.0)), LS((-0.05, -0.40, 0.70), (0.10, 0.50, 1.0)),
                    hip_u=-0.17, pitch=8, chest=(4, 5, 0))
    keys.append((0.50, fin, 'o'))
    S2 = norm_yaw(STANCE, -360)
    S2 = P(S2, hip=(fin['hip'][0] * 0.5, -0.10, fin['hip'][2] * 0.5))
    keys.append((0.80, S2, 'io'))
    return keys


def cut4_keys(start):
    """十字斬：低く沈んで 2 本を頭の後ろで交差させ、前へ跳んで、着地しながら前で十字に斬り下ろす（重い一撃）。
    着地は左足が前。振り終わったら左足を引いて構えに戻る"""
    S = STANCE
    st = start
    # 沈む：2 本を後ろの低い所へ引いて（翼のように）、前へかがむ
    crouch = P(st, hip=(0.0, -0.36, st['hip'][2] + 0.04), hip_rot=(6, 26, 0), chest=(0, 12, 0), look=(0, 14), R_clav=0.0, L_clav=0.0,
               R=RS((0.40, -0.60, -0.40), (0.45, -0.35, -0.80), (0.9, -0.4, -0.2)),
               L=LS((-0.40, -0.60, -0.40), (-0.45, -0.35, -0.80), (-0.9, -0.4, -0.2)),
               L_foot=(-0.20, st['L_foot'][1], 0, 0, 0), R_foot=(0.20, st['R_foot'][1], 20, 14, 0))
    # 跳ぶ：膝を抱えて浮き、2 本を頭の上で交差させる（体は反る）
    rise = P(crouch, hip=(0.0, -0.06, st['hip'][2] + 0.24), hip_rot=(4, 2, 0), chest=(0, -14, 0), look=(0, 4), R_clav=14.0, L_clav=14.0,
             R=RS((0.02, 0.88, -0.05), (-0.45, 0.62, -0.62), (1, 0.2, -0.3)),
             L=LS((-0.02, 0.88, -0.05), (0.45, 0.62, -0.62), (-1, 0.2, -0.3)),
             L_foot=(-0.20, st['L_foot'][1] + 0.30, 0, 30, 0.30), R_foot=(0.18, st['R_foot'][1] + 0.10, 20, 35, 0.24))
    land = P(crouch, hip=(0.0, -0.27, 0.42), hip_rot=(4, 22, 0), chest=(0, 16, 0), look=(0, 12), R_clav=2.0, L_clav=2.0,
             R=RS((-0.25, -0.35, 0.80), (-0.55, -0.55, 0.62), (0.6, -0.8, 0)),
             L=LS((0.25, -0.35, 0.80), (0.55, -0.55, 0.62), (-0.6, -0.8, 0)),
             L_foot=(-0.22, 0.58, 4, 0, 0), R_foot=(0.22, -0.18, 30, 30, 0))
    low = P(land, hip=(0.0, -0.30, 0.44),
            R=RS((-0.55, -0.80, 0.40), (-0.60, -0.70, -0.20), (0.3, -1, 0.4)),
            L=LS((0.55, -0.80, 0.40), (0.60, -0.70, -0.20), (-0.3, -1, 0.4)))
    hold = P(low, hip=(0.0, -0.28, 0.42))
    rec = P(S, hip=(0.0, -0.13, 0.16), L_foot=(-0.21, 0.30, 6, 0, 0), R_foot=(0.20, -0.20, 36, 0, 0))
    return [(0.0, st, None), (0.11, crouch, 'io'), (0.20, rise, 'o'), (0.28, land, 'i'), (0.35, low, 'o'), (0.56, hold, 'io'),
            (0.74, rec, 'io'), (0.92, S, 'io')]


# ======================= 振り向き斬り（後ろの敵） =======================
def back_keys():
    """振り向き斬り（右回り）：後ろの敵へ体を回すのはゲーム（すばやく右へ回る）。その間、小さく跳んで足を浮かせ（回る間に足が滑らない）、
    頭が先に相手を見て、腰を左へ巻いたまま着地し、腰 → 胸 → 腕の順に戻して、左の剣で左から右へ横に払う。
    左回り（dw2_back_l）は、この動きを左右に映して作る（右の剣で払う）"""
    S = STANCE
    hop = P(S, hip=(0.0, -0.05, 0.02), hip_rot=(-2, 4, 0), chest=(-20, 2, 0), look=(45, 2), L_clav=6.0,
            L=LS((-0.55, -0.10, 0.10), (-0.70, 0.15, -0.65), (-0.9, -0.6, -0.3)),
            R=RS((0.25, -0.50, 0.40), (0.20, 0.45, 1.0)),
            L_foot=(-0.20, 0.14, 8, 20, 0.07), R_foot=(0.20, -0.26, 40, 25, 0.06))
    coil = P(hop, hip=(0.0, -0.20, 0.12), hip_rot=(-38, 11, 0), chest=(-26, 6, 0), look=(0, 4), L_clav=8.0,
             L=LS((-0.66, -0.02, -0.05), (-0.72, 0.10, -0.68), (-0.9, -0.6, -0.3)),
             L_foot=(-0.22, 0.32, 6, 0, 0), R_foot=(0.20, -0.28, 36, 10, 0))
    hit = P(coil, hip=(0.02, -0.18, 0.22), hip_rot=(18, 9, 0), chest=(18, 4, 0), look=(0, 4), L_clav=2.0,
            L=LS((0.20, -0.08, 1.0), (0.62, 0.05, 0.78), (-0.4, -1, 0)),
            R=RS((0.40, -0.55, 0.15), (0.50, 0.20, -0.80), (0.8, -0.6, -0.2)),
            R_foot=(0.20, -0.25, 28, 24, 0))
    follow = P(hit, hip_rot=(40, 7, 0), chest=(24, 4, 0),
               L=LS((0.80, -0.12, 0.45), (0.92, 0.0, -0.25), (-0.2, -1, 0.4)))
    hold = P(follow, hip=(0.02, -0.16, 0.20), hip_rot=(36, 7, 0))
    rec = P(S, hip=(0.0, -0.11, 0.08), L_foot=(-0.21, 0.20, 6, 0, 0))
    return [(0.0, S, None), (0.06, hop, 'o'), (0.14, coil, 'i'), (0.23, hit, 'i'), (0.30, follow, 'o'), (0.40, hold, 'io'),
            (0.56, rec, 'io'), (0.72, S, 'io')]


def back_keys_left():
    """左回りの振り向き斬り：右回りを左右に映す（始めと終わりの構えだけは、いつもの構え）"""
    k = mirror_keys(back_keys())
    k[0] = (0.0, STANCE, None)
    k[-1] = (k[-1][0], STANCE, 'io')
    return k


# ======================= 駆け抜け斬り（溜め）・雙旋 =======================
def ready_pose():
    """駆け抜ける前の構え：低く沈み、前へかがんで、2 本を後ろの低い所へ翼のように引く（後ろ足のかかとを上げる）"""
    return P(STANCE, hip=(0.0, -0.32, 0.04), hip_rot=(8, 28, 0), chest=(2, 12, 0), look=(0, 22), R_clav=0.0, L_clav=0.0,
             R=RS((0.45, -0.55, -0.30), (0.50, -0.30, -0.80), (0.9, -0.4, -0.2)),
             L=LS((-0.45, -0.55, -0.30), (-0.50, -0.30, -0.80), (-0.9, -0.4, -0.2)),
             L_foot=(-0.24, 0.30, 6, 0, 0), R_foot=(0.24, -0.38, 30, 28, 0))


def c1_in_keys():
    return [(0.0, STANCE, None), (0.26, ready_pose(), 'io')]


def c1_hold(t):
    """溜めている間：低い構えのまま、剣がわずかに震え、息で上下する（繰り返す）"""
    C = ready_pose()
    tr = 0.006 * math.sin(2 * math.pi * 11 * t) + 0.004 * math.sin(2 * math.pi * 17 * t + 1)
    br = 0.008 * math.sin(2 * math.pi * t)
    g, h = C['R']['grip'], C['L']['grip']
    return P(C, hip=(C['hip'][0], C['hip'][1] + br, C['hip'][2]),
             R={'grip': (g[0] + tr, g[1] + tr * 0.6, g[2])}, L={'grip': (h[0] - tr, h[1] + tr * 0.6, h[2])})


def c1_out_keys():
    """駆け抜け斬り：後ろ足で地面を蹴って低く跳び出し（体を前へ運ぶのはゲーム）、相手の横を通り抜けざまに、
    後ろへ引いていた 2 本を前から外へ斬り開く。着地して足を滑らせながら止まり、振り返らずに構え直す"""
    R0 = ready_pose()
    push = P(R0, hip=(0.0, -0.28, 0.22), hip_rot=(4, 34, 0), chest=(0, 14, 0), look=(0, 26),
             L_foot=(-0.22, 0.34, 4, 10, 0.06), R_foot=(0.22, -0.30, 20, 50, 0.12))
    slash = P(push, hip=(0.0, -0.30, 0.26), hip_rot=(0, 30, 0), chest=(0, 10, 0), look=(0, 20),
              R=RS((0.80, -0.22, 0.50), (0.88, -0.05, 0.45), (0.3, -1, 0.1)),
              L=LS((-0.80, -0.22, 0.50), (-0.88, -0.05, 0.45), (-0.3, -1, 0.1)),
              L_foot=(-0.24, 0.42, 4, 0, 0.10), R_foot=(0.20, -0.25, 15, 40, 0.14))
    wide = P(slash, hip=(0.0, -0.33, 0.20), hip_rot=(0, 18, 0), chest=(0, 6, 0), look=(0, 10),
             R=RS((0.85, -0.25, 0.05), (0.85, -0.10, -0.50), (0.1, -1, 0.3)),
             L=LS((-0.85, -0.25, 0.05), (-0.85, -0.10, -0.50), (-0.1, -1, 0.3)),
             L_foot=(-0.26, 0.48, 0, 0, 0), R_foot=(0.24, -0.40, 25, 30, 0))
    hold = P(wide, hip=(0.0, -0.31, 0.18))
    rise = P(STANCE, hip=(0.0, -0.15, 0.10), L_foot=(-0.22, 0.30, 6, 0, 0))
    return [(0.0, R0, None), (0.06, push, 'i'), (0.15, slash, 'l'), (0.26, wide, 'o'), (0.44, hold, 'io'), (0.58, rise, 'io'),
            (0.72, STANCE, 'io')]


def spin2_keys(start):
    """雙旋：駆け抜け斬りの後、2 本を広げたまま、右足のつま先を軸に左へ 2 回転して周りを斬る（1 回転ごとに 1 回当たる）"""
    y0 = start['hip_rot'][0]
    rf = start['R_foot']
    pivot = (0.14, 0.06, rf[2])   # 軸足（右足）は、回る前に体の真下へ寄せる（後ろ足のまま回ると、体が後ろの点のまわりを回って流れる）
    lf = start['L_foot']
    # 駆け抜けた後の広い足幅のままだと、左足が大きな円を描いて体が流れるので、回る前に足を寄せる（肩幅ほど）
    rel = {'hip': (-0.18, 0.16), 'L': (-0.38, 0.30, lf[2])}
    wind = spin_pose(start, y0 + 18, pivot, rel, y0, RS((0.70, -0.30, 0.05), (0.80, 0.05, -0.55)), LS((0.35, -0.25, 0.70), (0.70, 0.10, 0.70)),
                     hip_u=-0.24, pitch=14, chest=(12, 8, 0))
    keys = [(0.0, start, None), (0.10, wind, 'io')]
    y_end = 22 - 720
    keys += spin_run(start, 0.10, 0.80, y0 + 18, y_end - 6, pivot, rel, y0, 12, plant=(4, 8), hip_u=-0.21)
    fin = spin_pose(start, y_end, pivot, rel, y0, RS((0.30, -0.50, 0.55), (0.10, 0.35, 1.0)), LS((-0.05, -0.40, 0.70), (0.10, 0.50, 1.0)),
                    hip_u=-0.17, pitch=8, chest=(4, 5, 0))
    keys.append((0.90, fin, 'o'))
    S2 = norm_yaw(STANCE, -720)
    S2 = P(S2, hip=(fin['hip'][0] * 0.5, -0.10, fin['hip'][2] * 0.5))
    keys.append((1.15, S2, 'io'))
    return keys


def build(rig, sources=None, info=None):
    """紫電劍聖の新しい動きを作る。返り値：[(ゲームの名前, action, 情報)]"""
    out = []

    def make(name, keys, **kw):
        out.append(make_clip(rig, name, lambda t: sample_whip(keys, t, **kw), keys[-1][0]))

    k1 = cut1_keys()
    make('dw2_cut1', k1)
    k2 = cut2_keys(at_chain(k1, CHAIN['dw2_cut1']))
    make('dw2_cut2', k2)
    k3 = cut3_keys(at_chain(k2, CHAIN['dw2_cut2']))
    make('dw2_cut3', k3, lead=0.02)
    k4 = cut4_keys(norm_yaw(at_chain(k3, CHAIN['dw2_cut3']), 360))
    make('dw2_cut4', k4, lead=0.02)
    kb = back_keys()
    make('dw2_back_r', kb)
    make('dw2_back_l', back_keys_left())
    ki = c1_in_keys()
    make('dw2_c1_in', ki)
    out.append(make_clip(rig, 'dw2_c1_hold', c1_hold, 1.0, loop=True))
    ko = c1_out_keys()
    make('dw2_c1_out', ko)
    make('dw2_spin', spin2_keys(sample(ko, 0.44)), lead=0.02)
    return out
