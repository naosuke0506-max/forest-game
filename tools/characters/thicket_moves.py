# 叢鬼（そうき。草人間。クリーチャー）の技の動きを、叢鬼の骨に直接付ける（Blender 4.2。tools/characters/build_creature.py から呼ぶ開発用の道具。2026-12-06）
#
#   利用者の指示（2026-12-06）：
#     「大体地中に潜伏しており、姿を現しているのは頭部のみ。敵が近くを通ったら、地上に飛び出ます（その瞬間 50% カット）」
#     gr_c1：通常攻撃 1 段目。右腕でパンチ（当たりは 0.30 秒）
#     gr_c2：通常攻撃 2 段目。振り払った右腕の側面から草が伸びて、敵をツルで叩く（右腕を左肩へ引いて、外へ払う。ツルが当たるのは 0.44 秒。ツルはゲームが描く）
#     gr_heavy：強攻撃。ツルを伸ばして叩きつける（深く溜めて右腕を後ろの上へ振り上げ、前へ振り下ろす。当たりは 1.02 秒）
#     gr_hug：氣力 1 本。大きく両腕を広げて、敵を抱擁し、全身の草でチクチクと刺す（腕を閉じるのは 0.52 秒。2.6 秒まで締めて、突き放す）
#   Claude が足した動き（潜る・出る）：
#     gr_burrow：潜る。しゃがんで両手で土をかき、沈む（ゲームが体を地面の下へ下げる。1.2 秒）
#     gr_under：地中で待つ（繰り返す）。体は地面の下で、頭だけを左右へゆっくり向ける
#     gr_emerge：飛び出す。地面の下で縮こまった姿から、両腕を振り上げて跳び出し、着地して構える（0.9 秒）
#     gr_idle：構え（繰り返す）。gr_frenzy：發狂（誦屍の讀經。1.5 秒）
#   当たる時刻は game/data.js の CREATURES.thicket.moves と同じにする
import math
from ik_rig import *   # noqa: F401,F403


def arm(w, yaw=0.0, pole=(0.6, -1, -0.2)):
    """手首（肩から、腕の長さの割合で 右・上・前。胸の向き）"""
    return {'wrist': rot_y(w, yaw), 'pole': rot_y(pole, yaw)}


def pose(base, yaw, chest, rw, lw, hip=None, pitch=None, rpole=(0.6, -1, -0.2), lpole=(-0.6, -1, -0.2), **kw):
    """腰の向き yaw（度）・胸のひねり chest（yaw, pitch, roll）。rw・lw は右・左の手首（胸の向きで書く）"""
    yt = yaw + chest[0]
    out = P(base, hip_rot=(yaw, base['hip_rot'][1] if pitch is None else pitch, 0), chest=chest,
            R=arm(rw, yt, rpole), L=arm(lw, yt, lpole), **kw)
    if hip is not None:
        out['hip'] = hip
    return out


def stance():
    """構え：少し前かがみで膝を曲げ、両の拳を胸の前の低い所に。左足が前"""
    return {
        'hip': (0.0, -0.07, 0.0), 'hip_rot': (8, 12, 0), 'chest': (-4, 10, 0), 'look': (0, 0), 'look_k': 0.85,
        'R_clav': 0.0, 'L_clav': 0.0,
        'L_foot': (-0.15, 0.16, 4, 0, 0), 'R_foot': (0.18, -0.16, 22, 0, 0),
        'R': arm((0.05, -0.55, 0.55), 4), 'L': arm((-0.05, -0.50, 0.60), 4, (-0.6, -1, -0.2)),
    }


def c1_keys(S):
    """1 段目：右の拳を肩へ引いて（0.16 秒）、左足を踏み出しながらまっすぐ突き出す（0.30 秒）"""
    pull = pose(S, 18, (10, 6, 0), (0.10, -0.30, -0.15), (-0.02, -0.40, 0.70), hip=(0.0, -0.08, -0.03), pitch=8,
                rpole=(0.8, -0.6, -0.4), look=(-10, -2), L_foot=(-0.15, 0.22, 4, 0, 0.04))
    hit = pose(S, -12, (-14, 12, 0), (-0.12, -0.05, 1.02), (-0.15, -0.55, 0.25), hip=(0.0, -0.10, 0.08), pitch=16,
               rpole=(0.6, -1, 0), look=(8, 6), L_foot=(-0.15, 0.30, 4, 0, 0))
    back = P(hit, hip=(0.0, -0.09, 0.06))
    keys = [(0.0, S, None), (0.16, pull, 'io'), (0.30, hit, 'i'), (0.44, back, 'o'), (0.75, P(S, L_foot=(-0.15, 0.22, 4, 0, 0)), 'io')]
    return keys, back


def c2_keys(S, start):
    """2 段目：右腕を左の肩の前へ引き寄せて体を左へひねり（0.16 秒）、右の外へ大きく払う（0.34 秒）。払った腕の側面からツルが伸びる（0.44 秒に当たる）"""
    coil = pose(S, -26, (-20, 8, 0), (-0.55, 0.05, 0.40), (-0.30, -0.50, 0.30), hip=(0.0, -0.09, 0.0), pitch=12,
                rpole=(0.2, -0.6, 0.8), look=(18, 0), R_clav=8.0)
    sweep = pose(S, 14, (20, 10, 0), (0.75, 0.10, 0.55), (-0.30, -0.60, 0.35), hip=(0.0, -0.11, 0.04), pitch=12,
                 rpole=(1, -0.2, -0.5), look=(-10, 2), R_clav=10.0)
    reach = pose(S, 22, (24, 10, 0), (0.95, 0.05, 0.20), (-0.25, -0.62, 0.30), hip=(0.0, -0.11, 0.03), pitch=12,
                 rpole=(1, -0.3, -0.5), look=(-16, 4), R_clav=10.0)
    keys = [(0.0, start, None), (0.16, coil, 'io'), (0.34, sweep, 'i'), (0.48, reach, 'o'), (0.66, P(reach, hip=(0.0, -0.10, 0.02)), 'io'),
            (0.95, S, 'io')]
    return keys


def heavy_keys(S):
    """強攻撃：深くしゃがんで溜め、右腕を後ろの上へ振り上げる（〜0.80 秒。震える）。前へ振り下ろし（0.96 秒）、伸びたツルが叩きつける（1.02 秒）"""
    crouch = pose(S, 22, (16, -6, 0), (0.25, 0.40, -0.30), (-0.20, -0.30, 0.55), hip=(0.0, -0.20, -0.05), pitch=-4,
                  rpole=(1, 0.3, -0.3), look=(-6, -10), R_clav=22.0, L_foot=(-0.15, 0.26, 4, 0, 0))

    def coil(j):
        return pose(S, 26 + j * 40, (20, -10, 0), (0.30, 0.75, -0.40), (-0.30, -0.20, 0.55), hip=(0.0, -0.24, -0.08), pitch=-8,
                    rpole=(1, 0.5, -0.2), look=(-6, -14), R_clav=26.0, L_foot=(-0.15, 0.26, 4, 0, 0))
    slam = pose(S, -16, (-16, 26, 0), (-0.05, -0.30, 0.95), (-0.25, -0.65, 0.20), hip=(0.0, -0.17, 0.12), pitch=26,
                rpole=(0.6, -1, 0), look=(0, 20), L_foot=(-0.15, 0.34, 4, 0, 0), R_foot=(0.18, -0.12, 22, 14, 0))
    keys = [(0.0, S, None), (0.30, crouch, 'io'), (0.56, coil(0), 'io')]
    t = 0.56
    for i in range(3):
        t += 0.07
        keys.append((round(t, 3), coil(0.05 if i % 2 else -0.05), 'l'))
    keys += [(0.82, coil(0), 'l'), (0.96, slam, 'i'), (1.20, P(slam, hip=(0.0, -0.18, 0.12)), 'o'), (1.70, S, 'io')]
    return keys


def hug_keys(S):
    """抱擁（氣力 1 本）：大きく両腕を広げ（0.30 秒。ゲームが前へ踏み込ませる）、腕を閉じて抱きしめる（0.52 秒）。
    締めつけながら体を揺らし（〜2.6 秒）、両手で突き放す（2.8 秒）"""
    spread = pose(S, 0, (0, -8, 0), (0.95, 0.25, 0.25), (-0.95, 0.25, 0.25), hip=(0.0, -0.05, -0.03), pitch=-4,
                  rpole=(1, 0.3, -0.5), lpole=(-1, 0.3, -0.5), look=(0, -6), R_clav=18.0, L_clav=18.0)
    lean = pose(S, 0, (0, 10, 0), (0.90, 0.15, 0.55), (-0.90, 0.15, 0.55), hip=(0.0, -0.08, 0.10), pitch=14,
                rpole=(1, 0.2, -0.4), lpole=(-1, 0.2, -0.4), look=(0, 4), R_clav=14.0, L_clav=14.0, L_foot=(-0.15, 0.32, 4, 0, 0))

    def squeeze(j=0.0):
        return pose(S, j * 30, (j * 20, 14, j * 60), (-0.30, -0.05, 0.62), (0.30, -0.05, 0.62), hip=(0.0, -0.10, 0.10), pitch=16,
                    rpole=(0.6, -0.4, -0.6), lpole=(-0.6, -0.4, -0.6), look=(0, 10), L_foot=(-0.15, 0.32, 4, 0, 0))
    push = pose(S, 0, (0, 6, 0), (0.10, -0.05, 1.0), (-0.10, -0.05, 1.0), hip=(0.0, -0.09, 0.06), pitch=10,
                rpole=(0.6, -1, 0), lpole=(-0.6, -1, 0), look=(0, 4))
    keys = [(0.0, S, None), (0.30, spread, 'o'), (0.42, lean, 'i'), (0.52, squeeze(), 'i')]
    t = 0.52
    for i in range(10):
        t += 0.2
        keys.append((round(t, 3), squeeze(0.06 if i % 2 else -0.06), 'io'))
    keys += [(2.62, squeeze(), 'io'), (2.80, push, 'i'), (3.10, S, 'io')]
    return keys


def under_pose(S):
    """地中の姿：膝を曲げて縮こまり、腕を胸へ寄せる（体は地面の下。頭だけが出る）"""
    return pose(S, 0, (0, 18, 0), (0.10, -0.20, 0.30), (-0.10, -0.20, 0.30), hip=(0.0, -0.30, -0.02), pitch=14,
                look=(0, -14), L_foot=(-0.15, 0.08, 4, 0, 0), R_foot=(0.18, -0.08, 10, 0, 0))


def burrow_keys(S):
    """潜る：しゃがみ（0.25 秒）、両手で前の土を左右へかき分け（〜0.85 秒）、縮こまる（1.2 秒）"""
    U = under_pose(S)
    dig1 = pose(S, 0, (0, 34, 0), (0.30, -0.85, 0.55), (-0.30, -0.85, 0.55), hip=(0.0, -0.28, 0.02), pitch=30, look=(0, 20))
    dig2 = pose(S, 0, (0, 34, 0), (0.65, -0.75, 0.15), (-0.65, -0.75, 0.15), hip=(0.0, -0.30, 0.02), pitch=30, look=(0, 20))
    keys = [(0.0, S, None), (0.25, P(S, hip=(0.0, -0.20, 0.0)), 'io'), (0.42, dig1, 'io'), (0.60, dig2, 'io'), (0.74, dig1, 'io'),
            (0.88, dig2, 'io'), (1.20, U, 'io')]
    return keys


def under_keys(S):
    """地中で待つ（4 秒で繰り返す）：頭だけを左右へゆっくり向ける"""
    U = under_pose(S)
    return [(0.0, U, None), (1.2, P(U, look=(-35, -10)), 'io'), (2.0, P(U, look=(-35, -10)), 'io'), (3.2, P(U, look=(30, -12)), 'io'),
            (4.0, U, 'io')]


def emerge_keys(S):
    """飛び出す：縮こまった姿から（ゲームが体を地面の上へ上げる 0.05〜0.45 秒）、両腕を振り上げて伸び上がり（0.30 秒）、
    着地してかがみ（0.60 秒）、構える（0.9 秒）"""
    U = under_pose(S)
    up = pose(S, 0, (0, -16, 0), (0.45, 0.85, 0.30), (-0.45, 0.85, 0.30), hip=(0.0, 0.04, 0.0), pitch=-10,
              rpole=(1, 0.3, -0.4), lpole=(-1, 0.3, -0.4), look=(0, -16), R_clav=24.0, L_clav=24.0,
              L_foot=(-0.15, 0.10, 4, 30, 0.06), R_foot=(0.18, -0.10, 10, 30, 0.06))
    land = pose(S, 0, (0, 22, 0), (0.30, -0.55, 0.50), (-0.30, -0.55, 0.50), hip=(0.0, -0.22, 0.02), pitch=20, look=(0, 6),
                L_foot=(-0.15, 0.18, 4, 0, 0), R_foot=(0.18, -0.14, 18, 0, 0))
    return [(0.0, U, None), (0.30, up, 'o'), (0.60, land, 'i'), (0.90, S, 'io')]


def frenzy_keys(S):
    """發狂（1.5 秒）：縮こまってから（0.22 秒）、背を反らし両腕を広げて天を仰ぎ（0.42 秒）、震えて叫び（〜1.06 秒）、うなだれて（1.24 秒）構えに戻る"""
    curl = pose(S, 6, (0, 30, 0), (0.15, -0.30, 0.35), (-0.15, -0.30, 0.35), hip=(0.0, -0.17, 0.02), pitch=26, look=(0, 32))

    def burst(j=0.0):
        return pose(S, 0, (j * 120, -18, j * 260), (0.80 + j, 0.40 - abs(j), 0.10), (-0.80 - j, 0.40 - abs(j), 0.10), hip=(0.0, -0.04, -0.05),
                    pitch=-6, rpole=(1, 0.3, -0.4), lpole=(-1, 0.3, -0.4), look=(j * 200, -40), R_clav=22.0, L_clav=22.0)
    keys = [(0.0, S, None), (0.22, curl, 'io'), (0.42, burst(), 'o')]
    t = 0.42
    for i in range(7):
        t += 0.09
        keys.append((round(t, 3), burst((0.03 if i % 2 else -0.03) * (1 - i / 9)), 'l'))
    slump = pose(S, 8, (-4, 32, 0), (0.20, -0.60, 0.30), (-0.20, -0.60, 0.30), hip=(0.0, -0.17, 0.04), pitch=24, look=(0, 30))
    keys += [(1.24, slump, 'io'), (1.50, S, 'io')]
    return keys


def build(rig):
    """叢鬼の技を作る。返り値：{ 名前: action }（build_creature.py が骨の姿として読み直し、指の握りなどを足す）"""
    S = stance()
    out = {}

    def make(name, keys, loop=False):
        _, act, _ = make_clip(rig, name + '__ik', lambda t, k=keys: sample(k, t), keys[-1][0], loop)
        out[name] = act

    k1, back = c1_keys(S)
    make('gr_c1', k1)
    make('gr_c2', c2_keys(S, back))
    make('gr_heavy', heavy_keys(S))
    make('gr_hug', hug_keys(S))
    make('gr_burrow', burrow_keys(S))
    make('gr_under', under_keys(S), loop=True)
    make('gr_emerge', emerge_keys(S))
    make('gr_frenzy', frenzy_keys(S))
    make('gr_idle', [(0.0, S, None), (1.5, P(S, hip=(0.0, -0.08, 0.0), chest=(-4, 12, 0)), 'io'), (3.0, S, 'io')], loop=True)
    return out
