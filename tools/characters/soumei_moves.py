# 蒼溟聖騎（片手劍「蒼牙」・中楯「溟淵」・水）の新しい技の動き（2026-12-29。英雄の戰い方の作り直し 2 回目。Blender 4.2。build_character.py から呼ぶ開発用の道具）
#
#   利用者の指示（2026-12-28・12-29）：「歴戦の猛者ということで、複数戦も慣れていて、飛びかかるように、一体ずつ確実に仕留めていく攻撃モーション」
#     「回転攻撃など、ゆっくり回って攻撃するとダサくなるので、その場でやる場合は回る瞬間だけ速く」
#     「空中にジャンプして前進しながら身体が斜めになりながら回転して切り刻んだりとかもカッコ良い」
#   技の形は docs/DESIGN.md の「英雄の戰い方の作り直し」の蒼溟聖騎の表（★ は利用者の例）：
#     飛びかかる構え（sh2_lead）：かがむ → 跳ぶ → 宙で膝を抱え、剣を頭の上へ（体を運ぶ・浮かせるのはゲーム）
#     通常 5 段：躍斬★（sh2_n1。宙から落ちて斬り下ろす）→ 追斬★（sh2_n2。踏み込んで横に斬る）→ 潮楯★（sh2_n3。楯を構えて突き出す）→
#                渦斬（sh2_n4。跳んで、体を斜めに傾けて速く回って斬る）→ 海裂（sh2_n5。剣を掲げて地面まで斬り下ろす）
#     強 3 段：水玉★（sh2_h1_in → sh2_h1_hold → sh2_h1_out。かがんで力を溜め、楯を地面に叩きつける）→ 水柱（sh2_h2。剣を地面に突き立てる）→
#              大渦（sh2_h3。その場で 2 回、溜めて一気に回る）
#     副 3 段：楯擊（sh2_s1。楯の面で打つ）→ 楯押（sh2_s2。両腕で押し返す）→ 楯落（sh2_s3。跳び上がって楯の縁を叩きつける）
#   回る技は「溜め → 0.2 秒ほどで一気に回る → 止め」。ゆっくり回る所を作らない
#   前の動き（oh_*・sb_*・mc_*）は消さずに残している
import math
from ik_rig import *   # noqa: F401,F403
from onehand_moves import STANCE as OH
from dualsword_moves import RS


def SH(wrist, normal=(-0.25, 0, 1), up=(0, 1, 0), pole=(-1, -0.6, 0)):
    """左手の楯：手首の所（左肩から・腕の長さの割合）と、楯の表の向き・上の向き"""
    return {'wrist': wrist, 'normal': normal, 'up': up, 'pole': pole}


# 構え（片手劍の構えと同じ。剣の拳は柄の向きから自動で決める）
STANCE = P(OH, R=RS((0.18, -0.55, 0.55), (-0.1, 0.45, 1.0)), L=SH((-0.05, -0.42, 0.62)))
STANCE['R'] = RS((0.18, -0.55, 0.55), (-0.1, 0.45, 1.0))
STANCE['L'] = SH((-0.05, -0.42, 0.62))

# 次の段へ移れる時刻（kits.js の chain と同じにする）
CHAIN = {'sh2_n1': 0.36, 'sh2_n2': 0.44, 'sh2_n3': 0.50, 'sh2_n4': 0.80, 'sh2_h1_out': 0.85, 'sh2_h2': 0.85, 'sh2_s1': 0.50, 'sh2_s2': 0.50}


def turn_spec(spec, yaw):
    """腕・楯の書き方を、右へ yaw 度回した向きの座標へ（体ごと回る間）"""
    out = dict(spec)
    for k in ('grip', 'blade', 'edge', 'pole', 'wrist', 'normal', 'up'):
        if k in out:
            out[k] = rot_y(out[k], yaw)
    return out


def with_yaw(Pz, d):
    """姿勢の向きの数だけ d 度ずらす（姿は同じ。1 回転した後を、つながる数で書く）"""
    out = P(Pz, hip_rot=(Pz['hip_rot'][0] + d,) + tuple(Pz['hip_rot'][1:]), look=(Pz['look'][0] + d,) + tuple(Pz['look'][1:]))
    for s in 'RL':
        ft = list(Pz[s + '_foot'])
        ft[2] += d
        out[s + '_foot'] = tuple(ft)
    return out


def spun(base, yaw, y0, R, L, hip=(0.0, -0.18, 0.1), pitch=12, roll=0.0, chest=(0, 6, 0), lift=None, center=(0.0, 0.0), look_lead=0.0):
    """体ごと右へ（yaw − y0）度回った姿。足は center のまわりを回り、腕と楯は胸から見た向き（R・L は y0 の向きで書く）"""
    d = yaw - y0
    out = P(base, hip=hip, hip_rot=(yaw, pitch, roll), chest=chest, look=(yaw + chest[0] + look_lead, 4))
    for s in 'RL':
        r, f, fy, heel = (list(base[s + '_foot']) + [0, 0, 0, 0])[:4]
        rr, _, ff = rot_y((r - center[0], 0, f - center[1]), d)
        up = (lift or {}).get(s, 0.0)
        out[s + '_foot'] = (center[0] + rr, center[1] + ff, fy + d, 20 if up else heel, up)
    out['R'] = turn_spec(R, d)
    out['L'] = turn_spec(L, d)
    return out


# ======================= 飛びかかる構え =======================
def air_pose():
    """宙：膝を抱えて体を丸め、剣を頭の上から後ろへ振りかぶる。楯は胸の前"""
    S = STANCE
    return P(S, hip=(0.0, 0.0, 0.0), hip_rot=(14, 2, 0), chest=(2, -10, 0), look=(0, -2),
             R=RS((0.14, 0.88, 0.10), (0.05, 0.35, -1.0), pole=(0.6, 0.2, -1)), R_clav=14.0,
             L=SH((-0.08, -0.22, 0.58), (-0.2, 0.1, 1)),
             L_foot=(-0.18, 0.22, 10, 18, 0.34), R_foot=(0.18, -0.12, 30, 26, 0.26))


def lead_keys():
    S = STANCE
    crouch = P(S, hip=(0.0, -0.24, 0.02), hip_rot=(30, 20, 0), chest=(8, 10, 0), look=(0, 8),
               R=RS((0.32, 0.30, -0.08), (0.15, 0.55, -0.8), pole=(0.8, -0.2, -0.6)), R_clav=8.0,
               L=SH((-0.06, -0.34, 0.62)))
    push = P(crouch, hip=(0.0, -0.04, 0.10), hip_rot=(22, 10, 0), chest=(4, 0, 0), look=(0, 0),
             R=RS((0.20, 0.70, 0.04), (0.08, 0.45, -0.9), pole=(0.7, 0.1, -0.8)), R_clav=12.0,
             L_foot=(-0.20, 0.10, 8, 38, 0), R_foot=(0.20, -0.30, 40, 44, 0))
    A = air_pose()
    A2 = P(A, chest=(2, -12, 0), R=RS((0.14, 0.92, 0.04), (0.05, 0.30, -1.0), pole=(0.6, 0.2, -1)))
    return [(0.0, S, None), (0.07, crouch, 'io'), (0.14, push, 'i'), (0.24, A, 'o'), (0.42, A2, 'io')]


# ======================= 通常 =======================
def n1_keys():
    """躍斬：宙から落ちながら剣を振り下ろし、着地と同時に前を斬り下ろす。深くかがんで、切っ先は地面のそば（隙が大きい）"""
    S = STANCE
    A = air_pose()
    drop = P(A, chest=(0, -14, 0), R=RS((0.10, 0.84, 0.34), (0.0, 0.85, 0.5), pole=(0.6, 0, -1)),
             L_foot=(-0.20, 0.30, 8, 8, 0.10), R_foot=(0.20, -0.28, 36, 10, 0.08))
    land = P(S, hip=(0.0, -0.24, 0.12), hip_rot=(6, 20, 0), chest=(0, 8, 0), look=(0, 8),
             R=RS((0.06, 0.40, 0.85), (0.0, 0.55, 0.85), pole=(0.6, -0.4, -0.6)), R_clav=8.0,
             L=SH((-0.20, -0.40, 0.42), (-0.55, 0, 0.8)),
             L_foot=(-0.22, 0.34, 6, 0, 0), R_foot=(0.22, -0.36, 40, 12, 0))
    hit = P(land, hip=(0.0, -0.32, 0.18), hip_rot=(0, 28, 0), chest=(-4, 16, 0), look=(0, 14),
            R=RS((-0.02, -0.28, 1.0), (-0.05, -0.35, 1.0), pole=(0.5, -1, 0)), R_clav=2.0,
            L=SH((-0.36, -0.46, 0.24), (-0.8, 0, 0.6)))
    follow = P(hit, hip=(0.0, -0.35, 0.20), chest=(-6, 20, 0),
               R=RS((-0.06, -0.74, 0.74), (-0.15, -0.9, 0.4), pole=(0.4, -1, 0.2)))
    hold = P(follow, hip=(0.0, -0.33, 0.19))
    rec = P(S, hip=(0.0, -0.14, 0.06), hip_rot=(16, 12, 0))
    return [(0.0, A, None), (0.08, drop, 'i'), (0.12, land, 'l'), (0.16, hit, 'l'), (0.26, follow, 'o'), (0.45, hold, 'io'), (0.62, rec, 'io'), (0.80, S, 'io')]


def n2_keys(start):
    """追斬：剣を左へ引いて腰を左へ巻き、右足を踏み込みながら左から右へ水平に斬る"""
    S = STANCE
    coil = P(start, hip=(0.0, -0.20, 0.14), hip_rot=(-38, 12, 0), chest=(-16, 6, 0), look=(0, 4),
             R=RS((-0.48, -0.08, 0.34), (-0.85, 0.1, -0.35), pole=(0.3, -1, 0.4)), R_clav=4.0,
             L=SH((-0.18, -0.46, 0.42), (-0.5, 0, 0.85)),
             R_foot=(0.20, -0.10, 30, 20, 0))
    hit = P(coil, hip=(0.0, -0.22, 0.30), hip_rot=(12, 12, 0), chest=(8, 6, 0), look=(0, 5),
            R=RS((0.16, -0.06, 0.96), (0.65, 0.0, 0.75), pole=(0.4, -1, -0.2)), R_clav=2.0,
            L=SH((-0.30, -0.44, 0.30), (-0.75, 0, 0.65)),
            R_foot=(0.18, 0.46, 20, 0, 0), L_foot=(-0.20, 0.06, 14, 22, 0))
    follow = P(hit, hip_rot=(42, 10, 0), chest=(16, 5, 0),
               R=RS((0.76, -0.08, 0.38), (0.92, 0.0, -0.32), pole=(0.8, -0.6, -0.3)))
    hold = P(follow, hip=(0.0, -0.21, 0.29))
    rec = P(S, hip=(0.0, -0.10, 0.06))
    return [(0.0, start, None), (0.10, coil, 'io'), (0.24, hit, 'i'), (0.32, follow, 'o'), (0.45, hold, 'io'), (0.73, rec, 'io')]


def n3_keys(start):
    """潮楯：足を広げて踏ん張り、楯を顔の高さに構え（防禦の判定）、腰から楯を前へ突き出す（楯から水しぶき）"""
    S = STANCE
    brace = P(start, hip=(0.0, -0.20, 0.05), hip_rot=(12, 10, 0), chest=(2, 6, 0), look=(0, 2),
              R=RS((0.36, -0.52, 0.04), (0.2, 0.3, 1.0), pole=(0.8, -0.6, -0.3)), R_clav=0.0,
              L=SH((0.12, -0.14, 0.56), (0.0, 0.0, 1)), L_clav=6.0,
              L_foot=(-0.24, 0.26, 8, 0, 0), R_foot=(0.24, -0.32, 40, 0, 0))
    push = P(brace, hip=(0.0, -0.22, 0.20), hip_rot=(-12, 12, 0), chest=(-10, 8, 0),
             L=SH((0.14, -0.18, 0.96), (0.05, 0.05, 1)), L_clav=4.0,
             R_foot=(0.24, -0.30, 36, 22, 0))
    hold = P(push, hip=(0.0, -0.21, 0.19))
    rec = P(S, hip=(0.0, -0.10, 0.04))
    return [(0.0, start, None), (0.12, brace, 'io'), (0.22, brace, 'io'), (0.30, push, 'i'), (0.42, hold, 'o'), (0.73, rec, 'io')]


def n4_keys(start):
    """渦斬：かがんで体を右へ巻き、跳び上がって体を斜めに傾け、左へ一気に 1 回転して斬る（宙で 0.26 秒）。着地して振り抜く"""
    S = STANCE
    y0 = 70.0
    Rarm = RS((0.78, -0.06, 0.42), (0.95, 0.02, 0.25), pole=(0.3, -1, -0.4))      # 剣を右へ水平に伸ばす（y0 の向きで書く）
    Larm = SH((-0.12, -0.38, 0.40), (-0.35, 0, 1))                                   # 楯は胸に引きつける
    base = P(start, L_foot=(-0.22, 0.12, 8, 0, 0), R_foot=(0.22, -0.20, 40, 0, 0))
    coil = spun(base, y0, y0, RS((0.55, -0.12, -0.28), (0.7, 0.1, -0.7), pole=(0.8, -0.6, -0.4)), Larm,
                hip=(0.0, -0.28, 0.02), pitch=20, chest=(18, 10, 0), look_lead=-60)
    coil['L_foot'] = base['L_foot']
    coil['R_foot'] = base['R_foot']
    take = P(coil, hip=(0.0, 0.02, 0.08), hip_rot=(y0 - 6, 10, 0),
             L_foot=(-0.22, 0.12, 8, 40, 0), R_foot=(0.22, -0.20, 40, 46, 0))
    keys = [(0.0, start, None), (0.16, coil, 'io'), (0.24, take, 'i')]
    # 宙：0.28〜0.56 秒で左へ 380 度。体は 32 度傾け、足は抱える
    n = 8
    for i in range(1, n + 1):
        u = i / n
        yaw = y0 - 380 * u
        roll = 38 * math.sin(math.pi * min(1, u * 1.15))
        hip_u = 0.30 + 0.06 * math.sin(math.pi * u)
        keys.append((0.28 + 0.28 * u, spun(base, yaw, y0, Rarm, Larm, hip=(0.0, hip_u, 0.10), pitch=6, roll=roll, chest=(-6, 2, 0),
                                           lift={'R': 0.60, 'L': 0.68}, center=(0.0, -0.04), look_lead=-20), 'l'))
    ye = y0 - 380
    land = spun(base, ye - 8, y0, RS((-0.40, -0.30, 0.70), (-0.75, -0.15, 0.6), pole=(0.3, -1, 0.3)), SH((-0.30, -0.44, 0.30), (-0.75, 0, 0.65)),
                hip=(0.0, -0.26, 0.14), pitch=18, chest=(-10, 10, 0), center=(0.0, -0.04), look_lead=10)
    keys.append((0.66, land, 'o'))
    hold = P(land, hip=(0.0, -0.24, 0.13))
    keys.append((0.80, hold, 'io'))
    keys.append((1.0, with_yaw(P(S, hip=(0.0, -0.10, 0.04)), -360), 'io'))
    return keys


def n5_keys(start):
    """海裂：右足を踏み出しながら剣を頭の上へ高く掲げ、体ごと地面まで斬り下ろす（水の刃が前へ走る）"""
    S = STANCE
    raise_ = P(start, hip=(0.0, -0.06, 0.02), hip_rot=(16, -4, 0), chest=(6, -14, 0), look=(0, -6),
               R=RS((0.04, 0.96, 0.02), (0.0, 0.40, -1.0), pole=(0.6, 0.2, -1)), R_clav=16.0,
               L=SH((-0.16, -0.40, 0.50), (-0.45, 0, 0.9)),
               R_foot=(0.20, -0.05, 30, 18, 0))
    over = P(raise_, chest=(2, -6, 0), R=RS((0.0, 0.82, 0.50), (0.0, 0.92, 0.38), pole=(0.6, 0, -1)))
    hit = P(S, hip=(0.0, -0.38, 0.32), hip_rot=(-4, 30, 0), chest=(0, 18, 0), look=(0, 16),
            R=RS((-0.02, -0.46, 0.96), (0.0, -0.72, 0.70), pole=(0.5, -1, 0)), R_clav=2.0,
            L=SH((-0.36, -0.46, 0.20), (-0.85, 0, 0.5)),
            R_foot=(0.20, 0.56, 10, 0, 0), L_foot=(-0.20, -0.10, 12, 32, 0))
    hold = P(hit, hip=(0.0, -0.37, 0.31))
    rise = P(S, hip=(0.0, -0.16, 0.14), hip_rot=(10, 14, 0), R_foot=(0.20, 0.10, 24, 0, 0))
    return [(0.0, start, None), (0.14, raise_, 'io'), (0.24, over, 'i'), (0.32, hit, 'l'), (0.50, hold, 'o'), (0.85, rise, 'io'), (1.2, S, 'io')]


# ======================= 強 =======================
def charge_pose():
    """水玉の溜め：膝を曲げて低くかがみ、楯を顔の前へ、剣は楯の後ろで立てる（体を水玉が包む）"""
    return P(STANCE, hip=(0.0, -0.30, 0.0), hip_rot=(18, 16, 0), chest=(4, 12, 0), look=(0, 6),
             R=RS((-0.06, -0.30, 0.42), (-0.25, 0.85, 0.2), pole=(0.6, -0.6, -0.4)), R_clav=0.0,
             L=SH((-0.04, -0.20, 0.50), (-0.1, 0.1, 1)), L_clav=4.0,
             L_foot=(-0.26, 0.18, 4, 0, 0), R_foot=(0.26, -0.26, 36, 0, 0))


def h1_in_keys():
    S, C = STANCE, charge_pose()
    mid = P(S, hip=(0.0, -0.18, 0.0), hip_rot=(22, 12, 0), R=RS((0.06, -0.40, 0.48), (-0.15, 0.7, 0.6)))
    return [(0.0, S, None), (0.14, mid, 'io'), (0.33, C, 'o')]


def h1_hold(t):
    """溜めている間：力で腕がわずかに震え、息で上下する"""
    C = charge_pose()
    tr = 0.006 * math.sin(2 * math.pi * 11 * t) + 0.004 * math.sin(2 * math.pi * 17 * t + 1)
    br = 0.008 * math.sin(2 * math.pi * t)
    w = C['L']['wrist']
    return P(C, hip=(C['hip'][0], C['hip'][1] + br, C['hip'][2]), L=SH((w[0] + tr, w[1] + tr * 0.6, w[2]), (-0.1, 0.1, 1)))


def h1_out_keys():
    """水玉の放ち：少し伸び上がって楯を胸の高さへ振り上げ、膝を深く曲げて楯の面を地面に叩きつける（水玉が割れて波）"""
    S, C = STANCE, charge_pose()
    up = P(C, hip=(0.0, -0.12, 0.02), hip_rot=(16, 4, 0), chest=(4, -6, 0), look=(0, 0),
           L=SH((-0.04, 0.30, 0.48), (0.0, -0.55, 0.85)), L_clav=14.0,
           R=RS((0.36, -0.36, 0.14), (0.35, 0.45, 0.8), pole=(0.8, -0.6, -0.3)))
    slam = P(C, hip=(0.0, -0.44, 0.16), hip_rot=(10, 30, 0), chest=(0, 24, 0), look=(0, 18),
             L=SH((-0.08, -0.86, 0.56), (0.0, -1.0, 0.25), up=(0, 0.2, 1)), L_clav=0.0,
             R=RS((0.36, -0.50, 0.22), (0.35, 0.35, 0.85), pole=(0.8, -0.6, -0.2)),
             L_foot=(-0.28, 0.24, 4, 0, 0), R_foot=(0.28, -0.30, 36, 20, 0))
    hold = P(slam, hip=(0.0, -0.42, 0.15))
    rise = P(S, hip=(0.0, -0.18, 0.06), hip_rot=(18, 12, 0))
    return [(0.0, C, None), (0.14, up, 'io'), (0.32, slam, 'i'), (0.50, hold, 'o'), (0.85, rise, 'io'), (1.2, S, 'io')]


def h2_keys(start):
    """水柱：剣を逆さに高く持ち上げ、右膝を地面につきながら、剣を前の地面へ突き立てる（相手の足もとから水柱）"""
    S = STANCE
    lift = P(start, hip=(0.0, -0.06, 0.10), hip_rot=(12, 4, 0), chest=(4, -6, 0), look=(0, 4),
             R=RS((0.04, 0.58, 0.55), (0.0, -1.0, 0.15), pole=(0.7, 0.2, -0.6)), R_clav=14.0,
             L=SH((-0.30, -0.40, 0.30), (-0.8, 0, 0.6)),
             L_foot=(-0.20, 0.30, 6, 0, 0))
    drop = P(lift, hip=(0.0, -0.30, 0.18), hip_rot=(10, 16, 0), chest=(2, 8, 0), R=RS((0.02, 0.10, 0.80), (0.0, -1.0, 0.12)))
    plunge = P(S, hip=(0.0, -0.52, 0.24), hip_rot=(8, 24, 0), chest=(0, 16, 0), look=(0, 18),
               R=RS((0.0, -0.74, 0.86), (0.0, -1.0, 0.08), pole=(0.6, -0.4, -0.6)), R_clav=0.0,
               L=SH((-0.36, -0.52, 0.26), (-0.85, 0, 0.5)),
               L_foot=(-0.20, 0.42, 4, 0, 0), R_foot=(0.20, -0.46, 40, 62, 0))
    hold = P(plunge, hip=(0.0, -0.51, 0.23))
    pull = P(S, hip=(0.0, -0.20, 0.12), hip_rot=(16, 12, 0), R=RS((0.10, -0.10, 0.70), (0.0, 0.6, 0.8)))
    return [(0.0, start, None), (0.20, lift, 'io'), (0.42, drop, 'i'), (0.56, plunge, 'l'), (0.80, hold, 'o'), (1.0, pull, 'io'), (1.17, S, 'io')]


def h3_keys(start):
    """大渦：楯を掲げて体を右へ巻き、左へ一気に回って斬る（0.2 秒）。止めて巻き直し、もう一度一気に回り、剣を下から上へ振り上げて渦を立てる"""
    S = STANCE
    y0 = 85.0
    base = P(start, L_foot=(-0.22, 0.10, 8, 0, 0), R_foot=(0.22, -0.18, 40, 0, 0))
    Lhigh = SH((-0.06, 0.28, 0.34), (0.0, -0.5, 0.85))                               # 楯を頭の上へ掲げる
    Rlow = RS((0.80, -0.20, 0.36), (0.95, -0.12, 0.2), pole=(0.3, -1, -0.4))         # 剣は右へ伸ばして低く
    Rcoil = RS((0.52, -0.20, -0.30), (0.7, 0.0, -0.7), pole=(0.8, -0.6, -0.4))
    c = (0.0, -0.04)
    keys = [(0.0, start, None)]
    coil1 = spun(base, y0, y0, Rcoil, Lhigh, hip=(0.0, -0.26, 0.04), pitch=16, chest=(18, 8, 0), center=c, look_lead=-60)
    keys.append((0.30, coil1, 'io'))
    keys.append((0.38, P(coil1, hip=(0.0, -0.27, 0.04)), 'io'))
    # 1 回目：0.38〜0.58 秒で左へ 380 度
    n = 6
    for i in range(1, n + 1):
        u = i / n
        yaw = y0 - 380 * u
        lift = {'R': 0.05} if i in (2, 3) else {'L': 0.05} if i in (4, 5) else None
        keys.append((0.38 + 0.20 * u, spun(base, yaw, y0, Rlow, Lhigh, hip=(0.0, -0.22, 0.04), pitch=10, chest=(-6, 4, 0), lift=lift, center=c, look_lead=-20), 'i' if i == 1 else 'l'))
    y1 = y0 - 380
    keys.append((0.66, spun(base, y1 - 14, y0, Rlow, Lhigh, hip=(0.0, -0.24, 0.04), pitch=12, chest=(-10, 6, 0), center=c), 'o'))
    # 巻き直す（右へ 70 度）
    y2 = y1 - 14 + 70
    keys.append((0.92, spun(base, y2, y0, Rcoil, Lhigh, hip=(0.0, -0.28, 0.04), pitch=16, chest=(18, 8, 0), center=c, look_lead=-60), 'io'))
    # 2 回目：0.95〜1.17 秒で左へ 400 度。剣は低い所から高い所へ
    for i in range(1, n + 1):
        u = i / n
        yaw = y2 - 400 * u
        lift = {'L': 0.05} if i in (2, 3) else {'R': 0.05} if i in (4, 5) else None
        rg = (0.80, -0.20 + 0.75 * u, 0.36 - 0.10 * u)
        rb = (0.90, -0.12 + 0.9 * u, 0.2)
        keys.append((0.95 + 0.22 * u, spun(base, yaw, y0, RS(rg, rb, pole=(0.3, -1, -0.4)), Lhigh, hip=(0.0, -0.22 + 0.06 * u, 0.04), pitch=10 - 6 * u,
                                            chest=(-6, 4 - 6 * u, 0), lift=lift, center=c, look_lead=-20), 'i' if i == 1 else 'l'))
    y3 = y2 - 400
    fin = spun(base, y3 - 10, y0, RS((0.10, 0.90, 0.20), (0.05, 1.0, 0.1), pole=(0.6, 0.2, -1)), SH((-0.20, -0.30, 0.40), (-0.5, 0, 0.85)),
               hip=(0.0, -0.14, 0.04), pitch=-2, chest=(0, -8, 0), center=c)
    keys.append((1.30, fin, 'o'))
    # 構えの向きへ（回った分を、つながる数で書く）
    k = round((y3 - 10 - STANCE['hip_rot'][0]) / 360)
    keys.append((1.67, with_yaw(P(S, hip=(0.0, -0.10, 0.04)), 360 * k), 'io'))
    return keys


# ======================= 副（楯） =======================
def s1_keys(start):
    """楯擊：楯を胸に引きつけて左肩から前へ出し、左足を踏み込みながら楯の面を叩きつける"""
    S = STANCE
    load = P(start, hip=(0.0, -0.20, 0.0), hip_rot=(-28, 14, 0), chest=(-12, 8, 0), look=(10, 4),
             L=SH((-0.10, -0.34, 0.36), (-0.45, 0, 1)), L_clav=6.0,
             R=RS((0.38, -0.50, 0.0), (0.2, 0.3, 1.0), pole=(0.8, -0.6, -0.3)))
    hit = P(load, hip=(0.0, -0.24, 0.44), hip_rot=(-46, 22, 0), chest=(-16, 12, 0), look=(30, 6),
            L=SH((0.06, -0.24, 1.0), (0.0, 0, 1)), L_clav=12.0,
            L_foot=(-0.16, 0.70, -10, 0, 0), R_foot=(0.20, -0.26, 30, 30, 0))
    hold = P(hit, hip=(0.0, -0.21, 0.31))
    rec = P(S, hip=(0.0, -0.10, 0.06), L_foot=(-0.20, 0.22, 8, 0, 0))
    return [(0.0, start, None), (0.10, load, 'io'), (0.30, hit, 'i'), (0.42, hold, 'o'), (0.73, rec, 'io')]


def s2_keys(start):
    """楯押：低く構えて剣の柄頭を楯の裏に当て、両腕と腰で楯を前へ押し出す"""
    S = STANCE
    load = P(start, hip=(0.0, -0.26, 0.02), hip_rot=(-14, 16, 0), chest=(-6, 10, 0), look=(4, 4),
             L=SH((0.10, -0.30, 0.36), (0.0, 0, 1)), L_clav=4.0,
             R=RS((-0.22, -0.36, 0.30), (0.15, 0.95, 0.1), pole=(0.6, -0.8, -0.2)),
             L_foot=(-0.24, 0.20, 6, 0, 0), R_foot=(0.24, -0.34, 38, 0, 0))
    push = P(load, hip=(0.0, -0.22, 0.42), hip_rot=(-8, 20, 0), chest=(-4, 14, 0),
             L=SH((0.12, -0.26, 0.98), (0.0, 0, 1)), L_clav=10.0,
             R=RS((-0.22, -0.30, 0.68), (0.15, 0.95, 0.1), pole=(0.6, -0.8, -0.2)),
             L_foot=(-0.24, 0.52, 6, 0, 0), R_foot=(0.24, -0.10, 36, 34, 0))
    hold = P(push, hip=(0.0, -0.21, 0.29))
    rec = P(S, hip=(0.0, -0.10, 0.06))
    return [(0.0, start, None), (0.12, load, 'io'), (0.30, push, 'i'), (0.45, hold, 'o'), (0.73, rec, 'io')]


def s3_keys(start):
    """楯落：かがんで跳び上がり、楯を頭の上へ振り上げ、落ちながら楯の下の縁を前の地面へ叩きつける"""
    S = STANCE
    crouch = P(start, hip=(0.0, -0.28, 0.02), hip_rot=(-10, 18, 0), chest=(-4, 10, 0), look=(0, 6),
               L=SH((-0.08, -0.40, 0.42), (-0.3, 0, 1)),
               R=RS((0.38, -0.52, 0.0), (0.2, 0.3, 1.0), pole=(0.8, -0.6, -0.3)),
               L_foot=(-0.22, 0.14, 6, 0, 0), R_foot=(0.22, -0.24, 38, 0, 0))
    jump = P(crouch, hip=(0.0, 0.32, 0.12), hip_rot=(-6, 0, 0), chest=(-2, -12, 0), look=(0, -4),
             L=SH((-0.04, 0.60, 0.36), (0.0, 0.2, 1)), L_clav=18.0,
             L_foot=(-0.20, 0.20, 6, 18, 0.36), R_foot=(0.20, -0.14, 34, 22, 0.30))
    slam = P(S, hip=(0.0, -0.42, 0.26), hip_rot=(-8, 28, 0), chest=(-4, 22, 0), look=(0, 18),
             L=SH((-0.08, -0.78, 0.70), (0.0, 0.1, 1)), L_clav=0.0,
             R=RS((0.42, -0.50, 0.10), (0.3, 0.2, 1.0), pole=(0.8, -0.6, -0.3)),
             L_foot=(-0.22, 0.36, 6, 0, 0), R_foot=(0.22, -0.30, 38, 24, 0))
    hold = P(slam, hip=(0.0, -0.40, 0.25))
    rec = P(S, hip=(0.0, -0.14, 0.08))
    return [(0.0, start, None), (0.12, crouch, 'io'), (0.28, jump, 'o'), (0.45, slam, 'i'), (0.60, hold, 'o'), (1.0, rec, 'io')]


def build(rig, sources=None, info=None):
    """蒼溟聖騎の新しい動きを作る。返り値：[(ゲームの名前, action, 情報)]"""
    out = []

    def make(name, keys, **kw):
        out.append(make_clip(rig, name, lambda t: sample_whip(keys, t, **kw), keys[-1][0]))

    make('sh2_lead', lead_keys())
    k1 = n1_keys()
    make('sh2_n1', k1)
    k2 = n2_keys(sample(k1, CHAIN['sh2_n1']))
    make('sh2_n2', k2)
    k3 = n3_keys(sample(k2, CHAIN['sh2_n2']))
    make('sh2_n3', k3)
    k4 = n4_keys(sample(k3, CHAIN['sh2_n3']))
    make('sh2_n4', k4, lead=0.015, lag=0.015)
    k5 = n5_keys(with_yaw(sample(k4, CHAIN['sh2_n4']), 360))
    make('sh2_n5', k5)
    make('sh2_h1_in', h1_in_keys())
    out.append(make_clip(rig, 'sh2_h1_hold', h1_hold, 1.0, loop=True))
    ko = h1_out_keys()
    make('sh2_h1_out', ko)
    kh2 = h2_keys(sample(ko, CHAIN['sh2_h1_out']))
    make('sh2_h2', kh2)
    make('sh2_h3', h3_keys(sample(kh2, CHAIN['sh2_h2'])), lead=0.015, lag=0.015)
    ks1 = s1_keys(STANCE)
    make('sh2_s1', ks1)
    ks2 = s2_keys(sample(ks1, CHAIN['sh2_s1']))
    make('sh2_s2', ks2)
    make('sh2_s3', s3_keys(sample(ks2, CHAIN['sh2_s2'])))
    return out
