# 黑叉（クリーチャー）の四又鋤（叉）の技の動きを、黑叉の骨に直接付ける（Blender 4.2。tools/characters/build_creature.py から呼ぶ開発用の道具。2026-12-14）
#
#   黑叉は、5 体ほどで村のまわりを歩き回る、洗練された農家たち（利用者の指示 2026-12-14。叉の型）。技の姿：
#     kf_c1：連擊の一撃目（利用者の指示）。低い構えから、一歩前に進み、すくうように下から上へと突き刺す（当たりは 0.40 秒）
#     kf_c2：二撃目（Claude の案）。叉を引き戻して腰をひねり、もう一歩踏み込んで胸へまっすぐ突く（0.28 秒）
#     kf_c3：三撃目（Claude の案）。体を右へひねって溜め、叉の頭で腰の高さを右から左へ広く薙ぎ払う（0.45 秒。当たると吹き飛ばす）
#     kf_heavy：強擊の一段目（利用者の指示）。叉を頭の上へ振りかぶって溜めながら、三歩大きく前に進み、勢いよく地面へ振り下ろす（1.36 秒）
#     kf_heavy2：強擊の二段目（Claude の案）。地面に刺さった叉を引き抜きざま、下から前へ大きくすくい上げて跳ね飛ばす（0.42 秒）
#     kf_push：押出（特殊攻撃。利用者の指示）。左手を叉の根元へ滑らせ、柄の端と叉の根元を持って、柄の中ほどを相手に当てて押し出す（0.44 秒）
#     kf_charge：突貫（必殺ボタン。Claude の案）。叉を腰で水平に構えて走り込み、最後に突き上げる（体を運ぶのはゲーム。当たりは 1.30 秒）
#     kf_crit：致命攻撃（正面から。無防備な相手へ。Claude の案）。胸へ突き立てて押し倒し（0.62 秒。される側は crit_v）、
#       踏み込んで倒れた相手へ突き下ろし、足で踏んで引き抜く
#     kf_frenzy：發狂（誦屍の讀經。1.5 秒）。叉を頭の上へ突き上げ、震えながら叫ぶ
#     kf_idle（待機）・kf_walk（歩き。叉を斜めに立てて持つ）・kf_run（走り。叉を腰で前へ構える）
#   当たる時刻・踏み込みは game/data.js の CREATURES.forkman.moves と同じにする
#
#   叉（assets/weapons/pitchfork.glb）：右手（後ろの手）は柄尻を握る（socket_R。tools/process_weapons.mjs の grip 0.06）。
#   右手の持ち手の点から、親指の側（+Z）へ 1.41 m で叉の先、叉の根元（歯の付け根）は FORK_ROOT m。歯の並ぶ向きが拳の甲の向き（+X）。
#   左手（前の手）は、右手から柄の上を叉の側へ lh m の所を握る（ik_rig.py の L の hilt が正＝頭の側）。押出では叉の根元まで滑らせる
import math
from ik_rig import *   # noqa: F401,F403
from mathutils import Vector

LH = 0.42          # ふだんの左手：右手から柄の上を叉の側へ（m。届かなければ右手の側へ滑らせる＝Fork.reach_lh）
FORK_ROOT = 1.0    # 叉の根元（歯の付け根の少し手前）：右手から（m）
LEFT_E = (-1, 0, 0)   # 歯の並ぶ向き：左（右手は上から握る＝歯が横に寝る）


def hd(a, e=0.0):
    """胸から見た向き：a 度（前 0・右が正）、e 度（上が正）"""
    a, e = math.radians(a), math.radians(e)
    return (math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))


class Fork:
    """黑叉の体の寸法（休みの姿勢から測る）で、叉の両手持ちの書き方を作る"""

    def __init__(self, rig):
        h, K = rig.rest_h, rig.K
        self.sh = -h['R_Upperarm'].x / K       # 肩の幅の半分（m）
        self.ar = rig.AR / K                    # 腕の長さ（m）
        print('黑叉の寸法', '肩の幅の半分', round(self.sh, 3), '腕', round(self.ar, 3), '肩の高さ', round(h['R_Upperarm'].z / K, 3),
              '腰の高さ', round(h['Hip'].z / K, 3), '肩の前後', round(-h['R_Upperarm'].y / K, 3), round(-h['Spine02'].y / K, 3))

    def arms(self, rear, d, yaw=0.0, lh=LH, edge=LEFT_E, pole=(0.7, -0.4, -1), lpole=(-0.6, -1, 0.1), reach=0.46):
        """右手（柄尻）の所 rear（m。両肩の真ん中から、胸の向きで 右・上・前）と叉の向き d から、右手と左手の書き方。
        lh：左手は柄の上を叉の側へ lh m。edge：歯の並ぶ向き（胸の向き。叉の向きに直角にして使う）"""
        dn = Vector(d).normalized()
        lh = self.reach_lh(Vector(rear), dn, lh, reach)
        rh = Vector(rear) - Vector((self.sh, 0, 0))
        R = {'grip': rot_y(tuple(rh / self.ar), yaw), 'blade': rot_y(tuple(dn), yaw), 'edge': rot_y(tuple(edge), yaw),
             'pole': rot_y(pole, yaw)}
        L = {'hilt': lh, 'grip2': 1.0, 'roll': 0.0, 'pole': rot_y(lpole, yaw)}
        return R, L

    def reach_lh(self, rear, dn, lh, R=0.46, lo=0.22):
        """左手が届く所（左肩から R m 以内）まで、柄の上を右手の側へ滑らせた lh（この体は腕が短く、決めた所に届かないことがある）"""
        v = rear - Vector((-self.sh, 0, 0))
        if (v + dn * lh).length <= R:
            return lh
        b = v.dot(dn)
        disc = b * b - v.length_squared + R * R
        if disc < 0:
            return max(lo, min(lh, -b))
        return max(lo, min(lh, -b + math.sqrt(disc)))

    def pose(self, base, yaw, chest, rear, d, hip=None, pitch=None, lh=LH, edge=LEFT_E, pole=(0.7, -0.4, -1), lpole=(-0.6, -1, 0.1), reach=0.46, **kw):
        """腰の向き yaw（度）・胸のひねり chest（yaw, pitch, roll）。rear・d・edge は胸の向き（腰＋胸のひねり）で書く"""
        yt = yaw + chest[0]
        R, L = self.arms(rear, d, yt, lh, edge, pole, lpole, reach)
        out = P(base, hip_rot=(yaw, base['hip_rot'][1] if pitch is None else pitch, 0), chest=chest, R=R, L=L, **kw)
        if hip is not None:
            out['hip'] = hip
        return out


# 構えの足（左足が前。右足は後ろで外へ開く）
SL, SR = (-0.14, 0.22, 8, 0, 0), (0.22, -0.22, 38, 0, 0)


def stance(F):
    """構え：体を右へ開いて腰を少し落とし、左足が前。右手は右の腰で柄尻を握り、叉を前へ向ける（歯は横に寝る）"""
    base = {
        'hip': (0.0, -0.07, 0.0), 'hip_rot': (32, 8, 0), 'chest': (10, 8, 0), 'look': (0, 0), 'look_k': 0.85,
        'R_clav': 0.0, 'L_clav': 0.0, 'L_foot': SL, 'R_foot': SR,
    }
    base['R'], base['L'] = F.arms((0.20, -0.33, 0.04), hd(-42, 10), 42)
    return base


def stepped(t0, t1, dist):
    """ゲームが体を前へ運ぶ分（game/combat.js の clawSteps と同じ：始めに速く、終わりにゆっくり）。t 秒までに進んだ m"""
    def moved(t):
        u = min(1.0, max(0.0, (t - t0) / (t1 - t0)))
        return dist * (1 - (1 - u) * (1 - u))
    return moved


def steps_moved(steps):
    """steps：[(始め, 終わり, m)] の合わせて進んだ m"""
    fs = [stepped(*s) for s in steps]
    return lambda t: sum(f(t) for f in fs)


def lunged(t0, t1, dist, ease='lin'):
    """ゲームの突進（combat.js の lunge。lin＝同じ速さ・in＝だんだん速く）"""
    def moved(t):
        u = min(1.0, max(0.0, (t - t0) / (t1 - t0)))
        return dist * (u if ease == 'lin' else u * u)
    return moved


def foot_path(keys):
    """足の通り道：[(時刻, (右, 前（地面の上。動きの始めの体から m）, 向き, かかと, 浮き[, つま先]))]。間はなめらかにつなぐ"""
    def fn(t):
        if t <= keys[0][0]:
            return keys[0][1]
        if t >= keys[-1][0]:
            return keys[-1][1]
        i = max(j for j in range(len(keys) - 1) if keys[j][0] <= t)
        (t0, a), (t1, b) = keys[i], keys[i + 1]
        u = (t - t0) / (t1 - t0)
        u = u * u * (3 - 2 * u)
        n = max(len(a), len(b))
        a, b = list(a) + [0.0] * (n - len(a)), list(b) + [0.0] * (n - len(b))
        out = [x + (y - x) * u for x, y in zip(a, b)]
        if len(out) > 4 and b[4] == 0 and a[4] == 0 and i + 1 < len(keys):   # 着いたまま運ぶ足は浮かせない
            out[4] = 0.0
        return tuple(out)
    return fn


def lifted(a, b, h):
    """a から b へ、途中で h m 浮かせて運ぶ足の通り道の真ん中の点"""
    m = [(x + y) / 2 for x, y in zip(a, b)]
    m[4] = h
    return tuple(m)


def compose(keys, feet, moved=lambda t: 0.0, root=False):
    """上半身は keys（姿勢の並び）、足は feet（'L'・'R' → foot_path。地面の上の位置）で決め、ゲームが体を運ぶ分 moved(t) だけ足を後ろへずらす
    （着いている足が地面に止まって見える）。root：ゲームは体を運ばず、動きの中で腰を前へ moved(t) 運ぶ（致命攻撃。
    ゲームは動きの終わりに体を CREATURES の crit.end の f m 前へ移す＝game/critical.js）"""
    def fn(t):
        p = sample(keys, t)
        m = moved(t)
        if root:
            h = p['hip']
            p['hip'] = (h[0], h[1], h[2] + m)
        for s in 'LR':
            f = list(feet[s](t))
            if not root:
                f[1] -= m
            p[s + '_foot'] = tuple(f)
        return p
    return fn


# ---- 待機・歩き・走り ----
WALK_T = 1.0      # 歩きの 1 回り（2 歩）の秒
WALK_V = 1.5      # 歩きの速さ（m/秒。game/data.js の forkman の speed 0.5 × 3 m/秒）
RUN_T = 0.7       # 走りの 1 回り
RUN_V = 2.55      # 走りの速さ（speed 0.5 × run 1.7 × 3 m/秒）


def gait_foot(phase, x, yaw0, stride, duty, lift):
    """歩き・走りの足（右, 前, 向き, かかと, 浮き）。phase 0〜1：0 でかかとが着き（前）、duty で離れる（後ろ）。
    着いている間は同じ速さで後ろへ流れ（地面に止まって見える）、離れている間は浮いて前へ運ぶ（headsman_moves.py と同じ）"""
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


def walk_fn(F, S):
    """歩き（1 秒で 2 歩）：背筋を伸ばし、叉は右の腰で柄尻を持って、左手で斜めに立てる（歯は左上）。腰は振る脚の側へ少し回り、
    胸は逆へ回して、叉がぶれないようにする"""
    duty = 0.6
    stride = WALK_V * WALK_T * duty

    def fn(t):
        u = (t / WALK_T) % 1.0
        c = math.cos(4 * math.pi * u)
        y = -0.05 + 0.025 * (1 - c) / 2
        x = -0.03 * math.sin(2 * math.pi * (u - 0.06))
        yaw = 6 - 6 * math.sin(2 * math.pi * (u - 0.06))
        cy = 2 - (yaw - 6) * 0.8
        roll = 2.5 * math.sin(2 * math.pi * (u - 0.06))
        return F.pose(S, yaw, (cy, 4, roll), (0.16, -0.38 + 0.01 * c, 0.12), hd(-50, 55), hip=(x, y, 0.0), pitch=5, look=(0, 0),
                      lpole=(-0.7, -1, -0.1), L_foot=gait_foot(u, -0.13, -4, stride, duty, 0.10), R_foot=gait_foot(u - 0.5, 0.16, 8, stride, duty, 0.10))
    return fn


def run_fn(F, S):
    """走り（0.7 秒で 2 歩）：前へ傾き、叉は腰で前へ低く構える（歯は横）"""
    duty = 0.4
    stride = RUN_V * RUN_T * duty

    def fn(t):
        u = (t / RUN_T) % 1.0
        c = math.cos(4 * math.pi * u)
        y = -0.08 + 0.05 * (1 - c) / 2
        x = -0.025 * math.sin(2 * math.pi * (u - 0.1))
        yaw = 14 - 8 * math.sin(2 * math.pi * (u - 0.1))
        cy = 4 - (yaw - 14) * 0.9
        return F.pose(S, yaw, (cy, 10, 0), (0.20, -0.38 + 0.015 * c, 0.06), hd(-18, 4), hip=(x, y, 0.06), pitch=16, look=(0, -6),
                      L_foot=gait_foot(u, -0.12, -4, stride, duty, 0.16), R_foot=gait_foot(u - 0.5, 0.14, 8, stride, duty, 0.16))
    return fn


def idle_keys(F, S):
    """待機（3 秒で繰り返す）：構えたまま息をし、あたりを少し見回す"""
    return [(0.0, S, None), (1.0, P(S, hip=(0.0, -0.085, 0.0), chest=(6, 10, 0), look=(-14, 2)), 'io'),
            (2.0, P(S, hip=(0.0, -0.075, 0.0), chest=(6, 9, 0), look=(10, 0)), 'io'), (3.0, S, 'io')]


# ---- 連擊 ----
C1_STEPS = [(0.14, 0.38, 0.55)]
C2_STEPS = [(0.10, 0.28, 0.45)]


def c1_fn(F, S):
    """一撃目（利用者の指示）：腰を落とし叉の先を地面近くまで下げ（0.14 秒）、左足を一歩前へ踏み出しながら（0.14〜0.38）、
    叉を下から上へすくうように突き上げる（当たりは 0.40 秒）。右足を引き寄せて構えに戻る（0.62〜0.86 秒）"""
    crouch = F.pose(S, 36, (6, 14, 0), (0.22, -0.44, 0.0), hd(-42, -26), hip=(0.0, -0.20, -0.02), pitch=16, look=(0, 6))
    low = F.pose(S, 30, (4, 16, 0), (0.20, -0.46, 0.08), hd(-34, -20), hip=(0.0, -0.22, 0.04), pitch=18, look=(0, 6))
    scoop = F.pose(S, 22, (2, 12, 0), (0.18, -0.42, 0.24), hd(-24, -2), hip=(0.0, -0.18, 0.08), pitch=16, look=(0, 2))
    hit = F.pose(S, 10, (-4, 4, 0), (0.12, -0.30, 0.40), hd(-6, 22), hip=(0.0, -0.11, 0.10), pitch=10, look=(0, -8),
                 lpole=(-0.6, -1, -0.2), R_clav=6.0)
    follow = F.pose(S, 6, (-4, 0, 0), (0.10, -0.24, 0.42), hd(-2, 30), hip=(0.0, -0.10, 0.08), pitch=8, look=(0, -12),
                    lpole=(-0.6, -1, -0.3), R_clav=8.0, L_clav=6.0)
    keys = [(0.0, S, None), (0.14, crouch, 'io'), (0.28, low, 'io'), (0.35, scoop, 'i'), (0.40, hit, 'l'), (0.52, follow, 'o'),
            (0.70, P(follow, hip=(0.0, -0.10, 0.06)), 'io'), (0.95, S, 'io')]
    mv = steps_moved(C1_STEPS)
    L1 = (SL[0], SL[1] + 0.63, SL[2], 0, 0)
    R0 = SR
    R1 = (SR[0], SR[1] + 0.55, SR[2], 0, 0)
    feet = {'L': foot_path([(0.0, SL), (0.14, SL), (0.26, lifted(SL, L1, 0.12)), (0.36, L1)]),
            'R': foot_path([(0.0, R0), (0.62, R0), (0.74, lifted(R0, R1, 0.06)), (0.86, R1)])}
    return keys, compose(keys, feet, mv), follow


def c2_fn(F, S, start):
    """二撃目（Claude の案）：右足を引き寄せながら叉を腰へ引き戻して溜め（0.12 秒）、左足をもう一歩踏み込んで、
    腰をひねって胸へまっすぐ突く（当たりは 0.28 秒）。右足を引き寄せて構えに戻る"""
    chamber = F.pose(S, 40, (8, 8, 0), (0.26, -0.32, -0.18), hd(-48, 8), hip=(0.0, -0.11, -0.07), pitch=4, look=(0, 0))
    hit = F.pose(S, 2, (-10, 10, 0), (0.08, -0.28, 0.42), hd(8, 6), hip=(0.0, -0.15, 0.17), pitch=18, look=(0, 2),
                 lpole=(-0.5, -1, -0.2), R_clav=4.0)
    hold = P(hit, hip=(0.0, -0.15, 0.16))
    keys = [(0.0, start, None), (0.12, chamber, 'io'), (0.22, P(chamber, hip=(0.0, -0.11, 0.02)), 'i'), (0.28, hit, 'l'), (0.40, hold, 'o'),
            (0.85, S, 'io')]
    mv = steps_moved(C2_STEPS)
    # 始め：一撃目の後（左足が前 0.30・右足は後ろ -0.77。体から）
    L0, R0 = (SL[0], 0.30, SL[2], 0, 0), (SR[0], -0.77, SR[2], 0, 0)
    R1 = (SR[0], -0.42, SR[2], 0, 0)
    L1 = (SL[0], 0.30 + 0.45 + 0.02, SL[2], 0, 0)
    R2 = (SR[0], -0.22 + 0.45, SR[2], 0, 0)
    feet = {'L': foot_path([(0.0, L0), (0.10, L0), (0.19, lifted(L0, L1, 0.10)), (0.28, L1), (0.85, (SL[0], 0.22 + 0.45, SL[2], 0, 0))]),
            'R': foot_path([(0.0, R0), (0.05, lifted(R0, R1, 0.05)), (0.10, R1), (0.50, R1), (0.62, lifted(R1, R2, 0.05)), (0.74, R2)])}
    return keys, compose(keys, feet, mv), hold


def c3_fn(F, S, start):
    """三撃目（Claude の案）：右足を引き寄せ、体を右へ大きくひねって叉を右へ引いて溜め（0.22 秒）、
    左足を軸に体を左へ回して、叉の頭で腰の高さを右から左へ薙ぎ払う（当たりは 0.45 秒）。振り切って構えに戻る"""
    wind = F.pose(S, 58, (34, 6, 4), (0.20, -0.34, 0.04), hd(-16, -4), hip=(0.02, -0.12, -0.04), pitch=8, look=(30, 0),
                  pole=(0.8, -0.3, -0.8), lpole=(-0.5, -1, 0.3))
    pre = F.pose(S, 34, (16, 8, 2), (0.18, -0.34, 0.10), hd(-16, -4), hip=(0.0, -0.14, 0.0), pitch=10, look=(8, 2))
    hit = F.pose(S, 6, (-4, 10, -4), (0.14, -0.32, 0.18), hd(-2, -6), hip=(-0.02, -0.15, 0.05), pitch=12, look=(-6, 2))
    follow = F.pose(S, -36, (-30, 10, -8), (0.10, -0.30, 0.16), hd(-14, -2), hip=(-0.05, -0.15, 0.05), pitch=12, look=(-40, 2),
                    pole=(0.6, -0.5, -0.6), lpole=(-0.8, -0.8, 0.4))
    hold = P(follow, hip=(-0.05, -0.14, 0.04))
    keys = [(0.0, start, None), (0.22, wind, 'io'), (0.38, pre, 'i'), (0.45, hit, 'l'), (0.62, follow, 'o'), (0.85, hold, 'io'), (1.25, S, 'io')]
    # 始め：二撃目の後（左足 0.30＝体から・右足 -0.22）。左足を軸に回る（右足はかかとを上げて回し、終わりに構えの所へ）
    L0 = (SL[0], 0.30, SL[2], 0, 0)
    R0 = (SR[0], -0.22, SR[2], 0, 0)
    Rw = (SR[0], -0.30, 56, 0, 0)
    Rf = (SR[0] - 0.02, -0.18, -14, 36, 0, 30)
    feet = {'L': foot_path([(0.0, L0), (0.45, (SL[0], 0.30, 0, 0, 0)), (0.62, (SL[0], 0.30, -18, 0, 0)), (1.0, L0), (1.25, (SL[0], SL[1] + 0.0, SL[2], 0, 0))]),
            'R': foot_path([(0.0, R0), (0.22, Rw), (0.45, (SR[0], -0.24, 20, 20, 0, 14)), (0.62, Rf), (0.90, Rf), (1.10, (SR[0], -0.22, SR[2], 0, 0.04)), (1.25, SR)])}
    # 体は動かさない（足だけで回る）。L は終わりに構えの前 0.22 へ（0.30 から少し引く）
    return keys, compose(keys, feet)


# ---- 強擊 ----
HEAVY_STEPS = [(0.30, 0.60, 0.6), (0.60, 0.90, 0.6), (0.90, 1.20, 0.6)]
HEAVY_HIT = 1.36


def heavy_fn(F, S):
    """強擊の一段目（利用者の指示）：叉を頭の上へ振りかぶり（柄尻の右手は額の前、叉は頭の後ろへ寝かせる）、溜めたまま
    右・左・右と三歩大きく前へ進み（体はゲームが運ぶ）、体を反らしてから、勢いよく前の地面へ振り下ろす（当たりは 1.36 秒）。
    地面に刺さった叉を、柄を手前へこじって抜き、足をそろえて構えに戻る"""
    def over(hip=(0.0, -0.06, 0.0), pitch=6, rear=(0.12, 0.34, 0.20), d=hd(-6, 150), yaw=6, chest=(0, -4, 0), look=(0, -4)):
        """振りかぶったまま：右手（柄尻）は額の前の上、叉は頭の後ろの上へ（歯は背中の上）"""
        return F.pose(S, yaw, chest, rear, d, hip=hip, pitch=pitch, pole=(1, 0.3, -0.3), lpole=(-1, 0.4, -0.2), look=look,
                      edge=(-1, 0, 0), R_clav=18.0, L_clav=16.0)
    k = [(0.0, S, None),
         (0.26, over(hip=(0.0, -0.08, 0.0), pitch=8), 'io'),
         (0.45, over(hip=(0.0, -0.04, 0.04), pitch=14, yaw=-4), 'io'),
         (0.60, over(hip=(0.0, -0.10, 0.05), pitch=16, yaw=-2), 'io'),
         (0.75, over(hip=(0.0, -0.04, 0.05), pitch=16, yaw=6), 'io'),
         (0.90, over(hip=(0.0, -0.10, 0.05), pitch=16, yaw=2), 'io'),
         (1.05, over(hip=(0.0, -0.04, 0.05), pitch=14, yaw=-4), 'io'),
         (1.20, over(hip=(0.0, -0.10, 0.02), pitch=6, yaw=-6), 'i'),
         # 頂：体を反らしきって、叉を背中の後ろへいちばん深く引く
         (1.28, over(hip=(0.0, -0.09, -0.04), pitch=-6, rear=(0.10, 0.37, 0.14), d=hd(-6, 162), chest=(0, -14, 0), look=(0, -8)), 'o'),
         # 振り下ろす：叉が頭の上（真上）→ 前の斜め上 → 前の地面へ
         (1.31, F.pose(S, -4, (0, -4, 0), (0.10, 0.20, 0.22), hd(4, 96), hip=(0.0, -0.10, 0.0), pitch=2, pole=(1, 0.3, -0.3),
                       lpole=(-1, 0.4, -0.2), look=(0, -2), R_clav=16.0, L_clav=14.0), 'i'),
         (1.335, F.pose(S, -6, (0, 10, 0), (0.08, -0.02, 0.32), hd(6, 40), hip=(0.0, -0.14, 0.06), pitch=14, pole=(0.8, -0.3, -0.6),
                        lpole=(-0.8, -0.3, -0.4), look=(0, 6), R_clav=10.0, L_clav=8.0), 'i')]
    hit = F.pose(S, -8, (-2, 26, 0), (0.06, -0.40, 0.40), hd(10, -36), hip=(0.0, -0.22, 0.12), pitch=26, pole=(0.7, -0.6, -0.4),
                 lpole=(-0.7, -0.6, -0.1), look=(0, 22))
    k.append((HEAVY_HIT, hit, 'l'))
    k.append((1.48, P(hit, hip=(0.0, -0.25, 0.13), pitch=28), 'o'))
    k.append((1.70, P(hit, hip=(0.0, -0.23, 0.12)), 'io'))
    # こじって抜く（叉の先は地面のまま、柄尻を下げて手前へ）
    k.append((1.95, F.pose(S, -2, (0, 14, 0), (0.08, -0.48, 0.18), hd(2, -8), hip=(0.0, -0.18, 0.06), pitch=16, look=(0, 10)), 'io'))
    k.append((2.25, P(S, hip=(0.0, -0.09, 0.02)), 'io'))
    k.append((2.60, S, 'io'))
    mv = steps_moved(HEAVY_STEPS)
    # 足（地面の上）：右・左・右と、1 歩で 1.2 m ずつ前へ（体は 1 歩で 0.6 m 進む）
    R0, L0 = SR, SL
    R1 = (0.19, -0.22 + 1.20, 8, 0, 0)
    L1 = (-0.15, 0.22 + 1.20, 4, 0, 0)
    R2 = (0.19, R1[1] + 1.20, 10, 0, 0)
    # 振り下ろした後：右足が前（体から +0.38）・左足が後ろ（-0.38）。抜いた後、右足を後ろへ・左足を前へ戻す（体は動かない）
    end = 1.8   # 体が進みきった所
    Rb = (SR[0], end + SR[1], SR[2], 0, 0)
    Lb = (SL[0], end + SL[1], SL[2], 0, 0)
    feet = {'R': foot_path([(0.0, R0), (0.30, R0), (0.45, lifted(R0, R1, 0.20)), (0.60, R1), (0.90, R1), (1.05, lifted(R1, R2, 0.20)), (1.20, R2),
                            (1.95, R2), (2.10, lifted(R2, Rb, 0.06)), (2.25, Rb)]),
            'L': foot_path([(0.0, L0), (0.60, L0), (0.75, lifted(L0, L1, 0.20)), (0.90, L1), (1.20, (L1[0], L1[1], L1[2], 30, 0)), (2.20, (L1[0], L1[1], L1[2], 20, 0)),
                            (2.35, lifted(L1, Lb, 0.06)), (2.50, Lb)])}
    return k, compose(k, feet, mv), hit


def heavy2_fn(F, S, start):
    """強擊の二段目（Claude の案）：地面に刺さった叉の柄を握り直して腰を落とし（0.18 秒）、左足を踏み込みながら（0.15〜0.40）、
    叉を地面から引き抜きざま、下から前へ大きくすくい上げる（当たりは 0.42 秒。当たると跳ね飛ばす）。構えに戻る"""
    brace = F.pose(S, 10, (0, 22, 0), (0.12, -0.50, 0.16), hd(-10, -30), hip=(0.0, -0.26, 0.04), pitch=22, look=(0, 16))
    hit = F.pose(S, 0, (-6, -2, 0), (0.08, -0.36, 0.36), hd(6, 46), hip=(0.0, -0.10, 0.08), pitch=4, look=(0, -14),
                 lpole=(-0.6, -1, -0.3), R_clav=8.0, L_clav=6.0)
    follow = F.pose(S, -2, (-6, -8, 0), (0.08, -0.22, 0.36), hd(8, 66), hip=(0.0, -0.08, 0.04), pitch=0, look=(0, -20),
                    pole=(0.8, -0.2, -0.6), lpole=(-0.7, -0.6, -0.4), R_clav=12.0, L_clav=10.0)
    keys = [(0.0, start, None), (0.18, brace, 'io'), (0.34, P(brace, hip=(0.0, -0.22, 0.08)), 'i'), (0.42, hit, 'l'), (0.58, follow, 'o'),
            (0.80, P(follow, hip=(0.0, -0.09, 0.03)), 'io'), (1.30, S, 'io')]
    mv = steps_moved([(0.15, 0.40, 0.5)])
    # 始め：強擊の一段目の後（右足が前 +0.38・左足が後ろ -0.38。体から）
    R0, L0 = (0.19, 0.38, 10, 0, 0), (-0.15, -0.38, 4, 30, 0)
    L1 = (SL[0], 0.38 + 0.5 + 0.1, SL[2], 0, 0)
    R1 = (SR[0], -0.22 + 0.5, SR[2], 0, 0)
    feet = {'L': foot_path([(0.0, L0), (0.15, (L0[0], L0[1], L0[2], 10, 0)), (0.28, lifted(L0, L1, 0.16)), (0.40, L1), (1.30, (SL[0], 0.22 + 0.5, SL[2], 0, 0))]),
            'R': foot_path([(0.0, R0), (0.60, R0), (0.78, lifted(R0, R1, 0.08)), (0.95, R1)])}
    return keys, compose(keys, feet, mv)


# ---- 押出（特殊攻撃） ----
PUSH_STEPS = [(0.26, 0.46, 0.6)]
PUSH_LH = 0.90     # 押出の左手：叉の根元（右手から 0.9 m。腕の短い体で、両手を肩幅より広く開いて届く所）


def push_fn(F, S):
    """押出（利用者の指示）：左手を柄の上で叉の根元まで滑らせ（0.06〜0.22 秒）、柄を胸の前で横に寝かせて引き寄せ、
    左足を踏み込みながら（0.26〜0.46）、両腕を突き出して柄の中ほどを相手に当てて押し出す（当たりは 0.44 秒）。
    両腕を戻し、左手を柄の中ほどへ戻して構えに戻る"""
    # 柄を横に寝かせる：右手（柄尻）は右、叉は左へ。歯は前（edge 前）
    def bar(f, u=-0.20, hip=(0.0, -0.10, 0.0), pitch=8, yaw=4, chest=(-4, 6, 0), look=(0, 0), clav=0.0):
        return F.pose(S, yaw, chest, (PUSH_LH / 2, u, f), hd(-90, 4), hip=hip, pitch=pitch, lh=PUSH_LH, edge=(0, 0, 1), reach=0.53,
                      pole=(0.8, -1, -0.4), lpole=(-0.8, -1, -0.4), look=look, R_clav=clav, L_clav=clav)
    slide = F.pose(S, 16, (2, 8, 0), (0.22, -0.32, 0.06), hd(-50, 6), lh=0.75, hip=(0.0, -0.09, 0.0), pitch=8)
    pull = bar(0.10, hip=(0.0, -0.12, -0.04), pitch=6, yaw=8, chest=(-2, 4, 0))
    hit = bar(0.36, u=-0.18, hip=(0.0, -0.15, 0.17), pitch=18, yaw=0, chest=(-4, 10, 0), look=(0, 4), clav=8.0)
    hold = P(hit, hip=(0.0, -0.15, 0.16))
    back = bar(0.16, hip=(0.0, -0.10, 0.02), pitch=8, yaw=8)
    keys = [(0.0, S, None), (0.10, slide, 'io'), (0.22, pull, 'io'), (0.36, P(pull, hip=(0.0, -0.13, 0.02)), 'i'), (0.44, hit, 'l'),
            (0.58, hold, 'o'), (0.80, back, 'io'), (0.95, F.pose(S, 16, (2, 8, 0), (0.22, -0.32, 0.06), hd(-50, 6), lh=0.75, hip=(0.0, -0.09, 0.0), pitch=8), 'io'),
            (1.20, S, 'io')]
    mv = steps_moved(PUSH_STEPS)
    L1 = (SL[0], SL[1] + 0.62, 0, 0, 0)
    R1 = (SR[0], SR[1] + 0.6, SR[2], 0, 0)
    feet = {'L': foot_path([(0.0, SL), (0.10, (SL[0], SL[1], 0, 0, 0)), (0.26, (SL[0], SL[1], 0, 0, 0)), (0.36, lifted((SL[0], SL[1], 0, 0, 0), L1, 0.10)), (0.46, L1),
                            (1.20, (SL[0], SL[1] + 0.6, SL[2], 0, 0))]),
            'R': foot_path([(0.0, SR), (0.10, (SR[0], SR[1], 20, 0, 0)), (0.46, (SR[0], SR[1], 20, 20, 0, 16)), (0.70, (SR[0], SR[1], 20, 0, 0)),
                            (0.86, lifted((SR[0], SR[1], 20, 0, 0), R1, 0.06)), (1.0, R1)])}
    return keys, compose(keys, feet, mv)


# ---- 突貫（必殺ボタン） ----
CHARGE_LUNGE = (0.35, 1.25, 5.0)
CHARGE_HIT = 1.30


def charge_fn(F, S):
    """突貫（Claude の案）：身をかがめて叉を腰で水平に構え（0.30 秒）、前へ傾いて走り込み（0.35〜1.25 秒で 5 m。体はゲームが運ぶ）、
    最後の一歩で踏ん張って、叉を突き上げる（当たりは 1.30 秒）。構えに戻る"""
    l0, l1, dist = CHARGE_LUNGE
    mv = lunged(l0, l1, dist)
    level = F.pose(S, 18, (4, 14, 0), (0.22, -0.36, -0.06), hd(-22, 0), hip=(0.0, -0.16, 0.04), pitch=18, look=(0, -6))
    run = lambda k: F.pose(S, 16 + k * 4, (4 - k * 3, 14, 0), (0.22, -0.36 + 0.01 * k, -0.04), hd(-18, 2), hip=(0.0, -0.13 - 0.03 * abs(k), 0.10),
                           pitch=22, look=(0, -10))
    hit = F.pose(S, 4, (-6, 6, 0), (0.12, -0.30, 0.40), hd(2, 22), hip=(0.0, -0.14, 0.12), pitch=14, look=(0, -6), lpole=(-0.6, -1, -0.2), R_clav=6.0)
    follow = F.pose(S, 2, (-6, 2, 0), (0.10, -0.24, 0.42), hd(4, 34), hip=(0.0, -0.12, 0.08), pitch=10, look=(0, -10), lpole=(-0.6, -1, -0.3), R_clav=8.0)
    keys = [(0.0, S, None), (0.30, level, 'io')]
    t, k = 0.30, 1
    while t + 0.15 < 1.20:
        t += 0.15
        keys.append((round(t, 3), run(k), 'io'))
        k = -k
    keys += [(1.22, P(level, hip=(0.0, -0.18, 0.10), pitch=20), 'io'), (CHARGE_HIT, hit, 'l'), (1.45, follow, 'o'), (1.65, P(follow, hip=(0.0, -0.11, 0.06)), 'io'),
             (2.0, S, 'io')]
    # 足：走る間は 0.30 秒で 2 歩（1 歩で体は 0.83 m 進む）。始めと終わりは構えの足
    T = 0.30
    stride = dist / (l1 - l0) * T * 0.42

    def gait(t, side):
        u = (t - l0) / T + (0.5 if side == 'R' else 0.0)
        x, yaw = (SL[0], -2) if side == 'L' else (0.16, 12)
        g = gait_foot(u, x, yaw, stride, 0.42, 0.16)
        return (g[0], g[1] + mv(t), g[2], g[3], g[4])
    def foot(side):
        base = SL if side == 'L' else SR
        a = gait(l0 + 0.02, side)
        b = gait(l1 - 0.02, side)
        endp = (base[0], dist + base[1], base[2], 0, 0)
        def fn(t):
            if t < l0:
                u = t / l0
                u = u * u * (3 - 2 * u)
                return tuple(x + (y - x) * u for x, y in zip(base, a))
            if t <= l1:
                return gait(t, side)
            u = min(1.0, (t - l1) / 0.25)
            u = u * u * (3 - 2 * u)
            return tuple(x + (y - x) * u for x, y in zip(b, endp))
        return fn
    feet = {'L': foot('L'), 'R': foot('R')}
    return keys, compose(keys, feet, mv)


# ---- 致命攻撃 ----
def crit_fn(F, S):
    """致命攻撃（2.6 秒。正面から。無防備な相手へ）：叉を引いて溜め（0.40 秒）、胸へ突き立てる（0.62 秒。される側は crit_v で仰向けに倒れ始める）、
    押し倒すように突き込み、二歩踏み込んで（1.05〜1.45）、頭の上へ持ち上げた叉を、倒れた相手へ突き下ろす（1.65 秒）。
    右足で踏みつけて引き抜き（2.05 秒）、構えに戻る。踏み込む 0.9 m は動きの中で腰を運ぶ（ゲームは終わりに体を 0.9 m 前へ移す＝crit.end）"""
    chamber = F.pose(S, 36, (8, 6, 0), (0.24, -0.32, -0.12), hd(-44, 12), hip=(0.0, -0.10, -0.05), pitch=6, look=(0, -2))
    stab = F.pose(S, 4, (-8, 6, 0), (0.08, -0.26, 0.40), hd(4, 16), hip=(0.0, -0.12, 0.12), pitch=12, look=(0, 0), lpole=(-0.5, -1, -0.2), R_clav=6.0)
    drive = F.pose(S, 2, (-6, 18, 0), (0.08, -0.36, 0.42), hd(4, -14), hip=(0.0, -0.18, 0.14), pitch=20, look=(0, 14), lpole=(-0.5, -1, -0.1))
    lift = F.pose(S, 2, (0, -6, 0), (0.08, 0.10, 0.18), hd(-2, 70), hip=(0.0, -0.06, 0.0), pitch=4, pole=(1, 0.2, -0.4), lpole=(-1, 0.2, -0.3),
                  look=(0, 18), R_clav=16.0, L_clav=12.0)
    top = P(lift, hip=(0.0, -0.07, -0.03))
    down = F.pose(S, 0, (0, 34, 0), (0.06, -0.44, 0.38), hd(0, -62), hip=(0.0, -0.28, 0.14), pitch=32, look=(0, 36), pole=(0.6, -0.6, -0.5),
                  lpole=(-0.6, -0.6, -0.2))
    press = P(down, hip=(0.0, -0.30, 0.15), pitch=34)
    yank = F.pose(S, -4, (0, 8, 0), (0.08, -0.18, 0.20), hd(4, 30), hip=(0.0, -0.14, -0.02), pitch=6, look=(0, 16), R_clav=6.0)
    keys = [(0.0, S, None), (0.40, chamber, 'io'), (0.56, P(chamber, hip=(0.0, -0.11, 0.02)), 'i'), (0.62, stab, 'l'), (0.80, drive, 'o'),
            (1.05, P(drive, hip=(0.0, -0.16, 0.10)), 'io'), (1.30, lift, 'io'), (1.50, top, 'io'), (1.60, P(top, hip=(0.0, -0.06, 0.02)), 'i'),
            (1.65, down, 'l'), (1.85, press, 'o'), (2.05, yank, 'o'), (2.60, S, 'io')]
    mv = steps_moved([(1.05, 1.45, CRIT_END)])
    # 足：始めは構え。二歩で 0.9 m 踏み込み（右・左）、踏みつける右足を上げて下ろし、終わりに構えの所へ
    R1 = (0.18, SR[1] + 0.9 + 0.30, 10, 0, 0)
    L1 = (SL[0], SL[1] + 0.9, SL[2], 0, 0)
    Rs = (0.12, R1[1] + 0.30, 4, 0, 0.18)
    Rb = (SR[0], SR[1] + 0.9, SR[2], 0, 0)
    feet = {'R': foot_path([(0.0, SR), (1.05, SR), (1.20, lifted(SR, R1, 0.16)), (1.32, R1), (1.80, R1), (1.92, Rs), (2.05, (Rs[0], Rs[1], 4, 0, 0.10)),
                            (2.25, lifted(Rs, Rb, 0.08)), (2.45, Rb)]),
            'L': foot_path([(0.0, SL), (1.25, SL), (1.36, lifted(SL, L1, 0.12)), (1.45, L1)])}
    return keys, compose(keys, feet, mv, root=True)


CRIT_END = 0.9   # 致命攻撃で前へ進んだ m（game/data.js の CREATURES.forkman.crit.end.f と同じ）


def frenzy_keys(F, S):
    """發狂（1.5 秒）：かがんで叉を胸に引き寄せ（0.22 秒）、背を反らして叉を頭の上へ突き上げ（0.42 秒）、天を仰いで震えて叫び（〜1.06 秒）、
    前へうなだれて（1.24 秒）構えに戻る"""
    curl = F.pose(S, 12, (0, 30, 0), (0.16, -0.30, 0.10), hd(-30, 50), hip=(0.0, -0.17, 0.02), pitch=26, look=(0, 32), R_clav=2.0, L_clav=2.0)

    def burst(j=0.0, k=0.0):
        return F.pose(S, 2, (j * 120, -16 + k * 40, j * 260), (0.10 + j * 0.4, 0.22 - abs(j), 0.14), hd(-8, 80), hip=(0.0, -0.03 - abs(k) * 0.4, -0.05),
                      pitch=-6, pole=(1, 0.3, -0.3), lpole=(-1, 0.4, -0.2), look=(j * 200, -38 + k * 60), R_clav=22.0, L_clav=18.0)
    keys = [(0.0, S, None), (0.22, curl, 'io'), (0.42, burst(), 'o')]
    t = 0.42
    for i in range(7):
        t += 0.09
        j = (0.03 if i % 2 else -0.03) * (1 - i / 9)
        keys.append((round(t, 3), burst(j, 0.06 if i % 3 == 1 else 0.0), 'l'))
    slump = F.pose(S, 14, (-4, 30, 0), (0.18, -0.40, 0.06), hd(-30, 20), hip=(0.0, -0.17, 0.04), pitch=24, look=(0, 30))
    keys += [(1.24, slump, 'io'), (1.50, S, 'io')]
    return keys


def build(rig):
    """黑叉の叉の技を作る。返り値：{ 名前: action }（build_creature.py が骨の姿として読み直し、指の握りなどを足す）"""
    F = Fork(rig)
    S = stance(F)
    out = {}

    def make(name, keys=None, loop=False, fn=None, dur=None):
        _, act, _ = make_clip(rig, name + '__ik', fn or (lambda t, k=keys: sample(k, t)), dur or keys[-1][0], loop)
        out[name] = act

    make('kf_idle', idle_keys(F, S), loop=True)
    make('kf_walk', fn=walk_fn(F, S), dur=WALK_T, loop=True)
    make('kf_run', fn=run_fn(F, S), dur=RUN_T, loop=True)
    k1, f1, follow1 = c1_fn(F, S)
    make('kf_c1', k1, fn=f1)
    k2, f2, hold2 = c2_fn(F, S, follow1)
    make('kf_c2', k2, fn=f2)
    k3, f3 = c3_fn(F, S, hold2)
    make('kf_c3', k3, fn=f3)
    kh, fh, hith = heavy_fn(F, S)
    make('kf_heavy', kh, fn=fh)
    kh2, fh2 = heavy2_fn(F, S, hith)
    make('kf_heavy2', kh2, fn=fh2)
    kp, fp = push_fn(F, S)
    make('kf_push', kp, fn=fp)
    kc, fc = charge_fn(F, S)
    make('kf_charge', kc, fn=fc)
    kx, fx = crit_fn(F, S)
    make('kf_crit', kx, fn=fx)
    make('kf_frenzy', frenzy_keys(F, S))
    return out
