"""圖鑑の頁の汚れ（2026-12-13。利用者の指示「紙・ページにシミとかがないのでもっとリアルに」）。

本の写真（build_books.py）の頁の上に、頁ごとに違う汚れを重ねるための絵を、乱数で描く（外の画像は使わない）。
  python3 tools/codex/make_paper.py   → assets/codex/paper/*.webp

  mottle.webp  頁全体のむら（黄ばみの雲・細かい点）。頁ごとに違う所を切り取って使う
  edge.webp    縁の焼け（右の頁＝のどが左。左の頁は左右を映して使う）。縁から入る茶色と、その境の濃い線
  grain.webp   紙の繊維（繰り返して敷く）
  stains.webp  汚れの部品 16 個（4×4 のます）：0〜3 狐斑の群れ・4〜6 水の染み・7〜8 茶碗の輪・9〜10 指の跡・
               11 水の滴の跡・12 墨の飛び・13 湿りの雲・14 細かい狐斑・15 指でこすった跡
色はみな「紙に染みた茶色」で、透明度が汚れの濃さ。頁（.cx-page）は multiply で写真に重なるので、写真の明るさに沿って暗くなる。
並べ方・濃さは js/ui/codex.js の ageHtml と css/style.css の .pg-age。
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'assets', 'codex', 'paper')
rng = np.random.default_rng(20261213)


def noise(h, w, beta, r=rng):
    """1/f^beta の雲のような乱れ（FFT で作るので上下左右がつながる）。平均 0・ばらつき 1"""
    f = np.fft.fft2(r.standard_normal((h, w)))
    fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
    k = np.sqrt(fx * fx + fy * fy); k[0, 0] = 1
    f /= k ** (beta / 2); f[0, 0] = 0
    n = np.real(np.fft.ifft2(f))
    return (n - n.mean()) / n.std()


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def rgba(color, alpha):
    """color：(h,w,3) か (3,) の 0〜255、alpha：(h,w) の 0〜1"""
    h, w = alpha.shape
    c = np.broadcast_to(np.asarray(color, np.float32), (h, w, 3))
    out = np.dstack([c, np.clip(alpha, 0, 1)[..., None] * 255])
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA')


def save(img, name, q=86):
    p = os.path.join(OUT, name)
    img.save(p, 'WEBP', quality=q, method=6, alpha_quality=q)
    print(name, img.size, os.path.getsize(p) // 1024, 'KB')


def splat(a, cx, cy, r, v, wrap=False):
    """a に、(cx,cy) を中心に半径 r のぼかした点を足す（v は濃さ）"""
    h, w = a.shape
    R = int(r * 3) + 2
    ys = np.arange(int(cy) - R, int(cy) + R + 1); xs = np.arange(int(cx) - R, int(cx) + R + 1)
    g = np.exp(-(((ys[:, None] - cy) ** 2 + (xs[None, :] - cx) ** 2) / (2 * r * r))) * v
    if wrap:
        a[np.ix_(ys % h, xs % w)] += g
    else:
        my = (ys >= 0) & (ys < h); mx = (xs >= 0) & (xs < w)
        a[np.ix_(ys[my], xs[mx])] += g[np.ix_(my, mx)]


# ---- 頁全体のむら ----
def make_mottle():
    h, w = 1024, 768
    big, mid, fine = noise(h, w, 3.2), noise(h, w, 2.4), noise(h, w, 1.6)
    a = 0.075 * smooth(-0.6, 1.8, big + 0.45 * mid) + 0.025 * smooth(0.6, 2.6, mid) + 0.008 * np.clip(fine, 0, 3) / 3
    # 細かい点（ほこり・紙の中の粒）
    for _ in range(170):
        r = rng.uniform(0.45, 1.1)
        splat(a, rng.uniform(0, w), rng.uniform(0, h), r, rng.uniform(0.04, 0.24))
    t = smooth(-1, 1.5, big)[..., None]
    col = (1 - t) * np.array([168, 128, 62]) + t * np.array([128, 84, 38])
    save(rgba(col, a), 'mottle.webp', q=76)


# ---- 縁の焼け（右の頁：のどが左 x=0・外の縁が右） ----
def make_edge():
    h, w = 1024, 768
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = x / w, y / h
    # 縁からの近さ（外の縁・上・下は強く、のどは弱く。隅はもっと強く）
    d = np.minimum.reduce([(1 - u) * 0.8, v * 1.1, (1 - v) * 1.25, u * 6.0])
    wav = noise(h, w, 3.4) * 0.012 + noise(h, w, 2.2) * 0.0015
    band = 0.03 + 0.025 * smooth(-1, 1.5, noise(h, w, 3.6))
    corner = np.exp(-(((1 - u) ** 2 + (np.minimum(v, 1 - v)) ** 2) / 0.010)) * 0.14
    dd = d + wav
    fill = 0.20 * (1 - smooth(0, band, dd)) + 0.07 * (1 - smooth(0, band * 3.2, dd)) + corner
    rim = np.exp(-(((dd - band) / 0.0028) ** 2)) * 0.10 * smooth(-0.8, 1.2, noise(h, w, 3.0))
    a = fill + rim
    a *= 0.85 + 0.3 * smooth(-2, 2, noise(h, w, 3.0))
    col = np.array([132, 86, 36])
    save(rgba(col, a), 'edge.webp', q=82)


# ---- 紙の繊維（つながる 512 の模様） ----
def make_grain():
    n = 512
    a = 0.016 * np.clip(noise(n, n, 0.9) + 1, 0, 4)
    for _ in range(170):   # 短い繊維（薄く・ほぼまっすぐ）
        L = rng.uniform(5, 20); ang = rng.uniform(0, np.pi); bend = rng.uniform(-0.012, 0.012)
        x0, y0 = rng.uniform(0, n), rng.uniform(0, n); vv = rng.uniform(0.025, 0.06)
        for s in np.linspace(0, L, int(L * 1.5)):
            aa = ang + bend * s
            splat(a, x0 + np.cos(aa) * s, y0 + np.sin(aa) * s, 0.55, vv, wrap=True)
    col = np.array([120, 92, 58])
    save(rgba(col, a * 0.9), 'grain.webp', q=84)


# ---- 汚れの部品（4×4 のます。1 ます 384） ----
C = 384


def cell_grid():
    y, x = np.mgrid[0:C, 0:C].astype(np.float32)
    return (x - C / 2), (y - C / 2)


def fox_cluster(n_spots, spread, big=False):
    """狐斑：濃い芯と、まわりのにじみ。群れになって出る"""
    a = np.zeros((C, C), np.float32); core = np.zeros((C, C), np.float32)
    for _ in range(n_spots):
        cx = C / 2 + rng.normal(0, spread); cy = C / 2 + rng.normal(0, spread * 0.8)
        if not (24 < cx < C - 24 and 24 < cy < C - 24):
            continue
        r = rng.uniform(1.0, 3.2) * (1.8 if big and rng.random() < 0.25 else 1)
        splat(core, cx, cy, r, rng.uniform(0.5, 0.9))
        splat(a, cx, cy, r * rng.uniform(2.5, 4.5), rng.uniform(0.10, 0.22))
    x, y = cell_grid()
    a *= 0.75 + 0.5 * smooth(-1.5, 1.5, noise(C, C, 2.4))
    t = np.clip(core, 0, 1)
    col = (1 - t[..., None]) * np.array([150, 92, 40]) + t[..., None] * np.array([104, 50, 20])
    return col, np.clip(a + core, 0, 1) * (1 - smooth(C * 0.42, C * 0.5, np.maximum(abs(x), abs(y))))


def blob(rad, irr, beta=2.2):
    """形のゆがんだ丸：中からの符号つきの距離（外が正）"""
    x, y = cell_grid()
    ang = np.arctan2(y, x); r = np.sqrt(x * x + y * y)
    # 角度にそってゆがみ（つながるように、円の上の雲から引く）
    m = 512; ring = noise(1, m, beta)[0]
    pos = (ang + np.pi) / (2 * np.pi) * m
    i0 = pos.astype(int) % m; f = pos - np.floor(pos)
    rr = ring[i0] * (1 - f) + ring[(i0 + 1) % m] * f   # 間をなめらかに
    R = rad * (1 + irr * rr * 0.22)
    return r - R


def tide(rad, irr):
    """水の染み：薄い中と、乾いた時の濃い縁"""
    sd = blob(rad, irr, 3.4) + noise(C, C, 3.6) * 7.0 + noise(C, C, 2.0) * 0.6
    inner = (1 - smooth(-6, 1, sd)) * (0.06 + 0.06 * smooth(-1, 1.5, noise(C, C, 3.0)))
    rim = np.exp(-((sd + 1.6) / 1.8) ** 2) * 0.42 + np.exp(-((sd + 6) / 4.0) ** 2) * 0.08
    rim *= 0.65 + 0.5 * smooth(-1.2, 1.2, noise(C, C, 2.0))
    return np.array([126, 82, 34]), inner + rim


def coffee(rad):
    sd = blob(rad, 0.15, 3.0)
    x, y = cell_grid(); ang = np.arctan2(y, x)
    thick = 2.0 + 3.5 * (0.5 + 0.5 * np.cos(ang - rng.uniform(0, 6.28)))
    gap = smooth(-0.6, 0.2, noise(C, C, 3.0))   # 輪の切れ目
    rim = np.exp(-((sd + thick / 2) / thick) ** 2) * 0.42 * gap
    fill = (1 - smooth(-3, 0, sd)) * 0.035
    return np.array([110, 62, 24]), rim + fill


def thumb(rx, ry, ang0):
    """指の跡：楕円の筋（指紋）を、ぼかした楕円の中に"""
    x, y = cell_grid()
    c, s = np.cos(ang0), np.sin(ang0)
    xr, yr = (x * c + y * s) / rx, (-x * s + y * c) / ry
    q = np.sqrt(xr * xr + yr * yr)
    warp = noise(C, C, 3.6) * 0.035
    ridge = 0.5 + 0.5 * np.sin(2 * np.pi * (q + warp) * rx / 6.5)
    env = np.exp(-(q ** 2) * 2.4) * smooth(-1.4, 0.6, noise(C, C, 3.2)) * smooth(-0.9, 0.9, noise(C, C, 2.3))
    return np.array([78, 64, 50]), ridge ** 3 * env * 0.24 + env * 0.04


def drops():
    a = np.zeros((C, C), np.float32)
    x, y = cell_grid()
    for _ in range(7):
        cx, cy = rng.uniform(-120, 120), rng.uniform(-120, 120); R = rng.uniform(6, 22)
        r = np.sqrt((x - cx) ** 2 + (y - cy) ** 2) + noise(C, C, 2.0) * 1.2
        a += np.exp(-((r - R) / 1.6) ** 2) * 0.30 + (r < R) * 0.03
    return np.array([120, 80, 36]), a


def ink():
    a = np.zeros((C, C), np.float32)
    sd = blob(26, 0.5, 2.0)
    a += 1 - smooth(-1.5, 1.5, sd)
    for _ in range(16):   # 飛び散った小さい粒
        ang = rng.uniform(0, 6.28); dist = rng.uniform(34, 120)
        splat(a, C / 2 + np.cos(ang) * dist, C / 2 + np.sin(ang) * dist, rng.uniform(0.8, 3.0), rng.uniform(0.7, 1.4))
    return np.array([34, 26, 20]), np.clip(a, 0, 1) * (0.62 + 0.1 * smooth(-1, 1, noise(C, C, 2.6)))


def damp():
    x, y = cell_grid()
    env = np.exp(-((x / 120) ** 2 + (y / 100) ** 2) * 1.6)
    a = env * (0.05 + 0.08 * smooth(-0.8, 1.6, noise(C, C, 3.4)))
    return np.array([150, 112, 48]), a


def fine_fox():
    a = np.zeros((C, C), np.float32)
    for _ in range(70):
        cx, cy = rng.uniform(20, C - 20), rng.uniform(20, C - 20)
        splat(a, cx, cy, rng.uniform(0.6, 1.6), rng.uniform(0.3, 0.7))
        splat(a, cx, cy, rng.uniform(2.5, 5), rng.uniform(0.04, 0.1))
    return np.array([118, 62, 26]), a


def rub():
    x, y = cell_grid()
    q = (x / 150) ** 2 + (y / 70) ** 2
    a = np.exp(-q * 2.0) * 0.16 * smooth(-1.5, 1.2, noise(C, C, 1.8) + noise(C, C, 3.0))
    return np.array([70, 62, 54]), a


def make_stains():
    parts = [
        fox_cluster(26, 34), fox_cluster(14, 22, big=True), fox_cluster(46, 60), fox_cluster(9, 16, big=True),
        tide(112, 1.0), tide(92, 1.4), tide(118, 0.8),
        coffee(118), coffee(96),
        thumb(78, 108, 0.35), thumb(70, 96, -0.5),
        drops(), ink(), damp(), fine_fox(), rub(),
    ]
    W = C * 4
    col = np.zeros((W, W, 3), np.float32); al = np.zeros((W, W), np.float32)
    x, y = cell_grid()
    fade = 1 - smooth(C * 0.44, C * 0.5, np.maximum(abs(x), abs(y)))   # ますの縁で必ず 0（隣が混ざらない）
    for i, (c, a) in enumerate(parts):
        r, k = divmod(i, 4)
        col[r * C:(r + 1) * C, k * C:(k + 1) * C] = np.broadcast_to(np.asarray(c, np.float32), (C, C, 3))
        al[r * C:(r + 1) * C, k * C:(k + 1) * C] = np.clip(a, 0, 1) * fade
    save(rgba(col, al), 'stains.webp', q=84)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    make_mottle(); make_edge(); make_grain(); make_stains()
