# 圖鑑の本の「刷り物」を作る（2026-12-12。利用者の指示「本の実写化レベルのリアルさ」）。
#   本の表紙の題（金の箔押し・焼き印・墨・銀の箔・光る字）、題簽、ガムテープの札、血の飛沫、汚れ、爪の跡、真鍮の札の彫り字などを、
#   白黒の型（白＝そこに付ける）の PNG にする。Blender の build_books.py が、この型で表紙に箔・墨・血を載せる。
#   使い方（普通の Python。PIL が要る）：python3 tools/codex/make_decals.py [出す所＝tools/codex/build/decals]
#   字の形は Noto Serif CJK JP（SIL Open Font License。Debian の fonts-noto-cjk）。絵に焼き込むだけで、字の形そのものは配らない
import math, os, random, sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), 'build', 'decals')
os.makedirs(OUT, exist_ok=True)
SERIF_B = '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'
SERIF_R = '/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc'
GOTHIC = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'


def font(size, path=SERIF_B):
    return ImageFont.truetype(path, size, index=0)   # index 0 は JP の字形


def canvas(w, h):
    return Image.new('L', (w, h), 0)


def save(im, name):
    im.save(os.path.join(OUT, name + '.png'))


def text_c(dr, cx, cy, s, f, fill=255, spacing=0):
    """横書きを (cx, cy) の真ん中に置く。spacing は字の間（字の大きさに対する割合）"""
    if spacing:
        ws = [dr.textbbox((0, 0), ch, font=f)[2] for ch in s]
        gap = f.size * spacing
        total = sum(ws) + gap * (len(s) - 1)
        x = cx - total / 2
        for ch, w in zip(s, ws):
            bb = dr.textbbox((0, 0), ch, font=f)
            dr.text((x, cy - (bb[1] + bb[3]) / 2), ch, font=f, fill=fill)
            x += w + gap
        return
    bb = dr.textbbox((0, 0), s, font=f)
    dr.text((cx - (bb[0] + bb[2]) / 2, cy - (bb[1] + bb[3]) / 2), s, font=f, fill=fill)


def text_v(dr, cx, top, s, f, fill=255, gap=0.12):
    """縦書き：上から 1 字ずつ"""
    y = top
    for ch in s:
        bb = dr.textbbox((0, 0), ch, font=f)
        dr.text((cx - (bb[0] + bb[2]) / 2, y - bb[1]), ch, font=f, fill=fill)
        y += (bb[3] - bb[1]) + f.size * gap


# ---- 表紙の題（1024 × 1360。表紙の板の上の面に、そのまま貼る） ----
W, H = 1024, 1360


def frame(dr, inset, width, fill=255):
    dr.rectangle([inset, inset, W - inset, H - inset], outline=fill, width=width)


def fleuron(dr, cx, cy, r, fill=255):
    """唐草風の小さな飾り（菱と 4 つの葉）"""
    dr.polygon([(cx, cy - r), (cx + r * .55, cy), (cx, cy + r), (cx - r * .55, cy)], fill=fill)
    for a in range(4):
        t = a * math.pi / 2 + math.pi / 4
        x, y = cx + math.cos(t) * r * .95, cy + math.sin(t) * r * .95
        dr.ellipse([x - r * .22, y - r * .22, x + r * .22, y + r * .22], fill=fill)


def title_chusei():
    im = canvas(W, H); dr = ImageDraw.Draw(im)
    frame(dr, 60, 10); frame(dr, 84, 4)
    for x, y in [(84, 84), (W - 84, 84), (84, H - 84), (W - 84, H - 84)]: fleuron(dr, x, y, 40)
    dr.line([(180, 300), (W - 180, 300)], fill=255, width=4)
    text_c(dr, W / 2, 230, '英雄之書', font(96), spacing=.35)
    text_c(dr, W / 2, 640, '中世卷', font(230), spacing=.12)
    fleuron(dr, W / 2, 900, 60)
    dr.line([(260, 900), (W / 2 - 90, 900)], fill=255, width=5); dr.line([(W / 2 + 90, 900), (W - 260, 900)], fill=255, width=5)
    text_c(dr, W / 2, 1060, '劍與城之代', font(64, SERIF_R), spacing=.5)
    save(im, 'title_chusei')


def title_genshi():
    # 焼き印：太く、少しぶれた字（2 回ずらして押した跡）
    im = canvas(W, H); dr = ImageDraw.Draw(im)
    rnd = random.Random(3)
    for k in range(2):
        ox, oy = rnd.uniform(-5, 5), rnd.uniform(-5, 5)
        text_c(dr, W / 2 + ox, 330 + oy, '英雄之書', font(110), spacing=.3)
        text_c(dr, W / 2 + ox, 720 + oy, '原始', font(300), spacing=.05)
        text_c(dr, W / 2 + ox, 1040 + oy, '卷', font(220))
    im = im.filter(ImageFilter.GaussianBlur(2.2))
    save(im, 'title_genshi')


def title_gendai():
    im = canvas(W, H); dr = ImageDraw.Draw(im)
    dr.rectangle([120, 120, W - 120, 128], fill=255); dr.rectangle([120, H - 128, W - 120, H - 120], fill=255)
    text_c(dr, W / 2, 300, '英雄之書', font(84, SERIF_R), spacing=.45)
    text_c(dr, W / 2, 600, '現代卷', font(190), spacing=.15)
    dr.rectangle([W / 2 - 160, 760, W / 2 + 160, 764], fill=255)
    text_c(dr, W / 2, 880, '鐵と電氣の時代', font(54, SERIF_R), spacing=.3)
    save(im, 'title_gendai')


def title_mirai():
    im = canvas(W, H); dr = ImageDraw.Draw(im)
    # 回路のような細い線と、角の切れた枠
    c = 70
    dr.line([(c + 40, c), (W - c, c), (W - c, H - c - 40), (W - c - 40, H - c), (c, H - c), (c, c + 40), (c + 40, c)], fill=255, width=4)
    rnd = random.Random(7)
    for i in range(16):
        y = 1000 + i * 18
        x0 = rnd.randint(120, 400); x1 = x0 + rnd.randint(80, 420)
        dr.line([(x0, y), (x1, y)], fill=150, width=2)
        dr.ellipse([x1 - 5, y - 5, x1 + 5, y + 5], fill=255)
    text_c(dr, W / 2, 330, '英雄之書', font(80, GOTHIC), spacing=.6)
    text_c(dr, W / 2, 610, '未來卷', font(200, GOTHIC), spacing=.18)
    text_c(dr, W / 2, 830, 'CHRONICLE  OF  HEROES  //  VOL.V', font(34, GOTHIC), spacing=.05)
    save(im, 'title_mirai')


def title_kinsei():
    # 題簽（細長い白い紙）の形と、その上の墨の字（縦書き）。和本は右綴じなので、題簽は表紙の左上に貼る
    shape = canvas(W, H); ds = ImageDraw.Draw(shape)
    x0, y0, x1, y1 = 110, 70, 320, 930
    ds.rectangle([x0, y0, x1, y1], fill=255)
    ink = canvas(W, H); di = ImageDraw.Draw(ink)
    di.rectangle([x0 + 16, y0 + 16, x1 - 16, y1 - 16], outline=255, width=3)
    text_v(di, (x0 + x1) / 2, y0 + 56, '英雄之書', font(104, SERIF_R), gap=.06)
    text_v(di, (x0 + x1) / 2, y0 + 560, '近世卷', font(70, SERIF_R), gap=.06)
    save(shape, 'label_kinsei')
    save(ink.filter(ImageFilter.GaussianBlur(.8)), 'title_kinsei')


def title_beast(name, vol, sub, path_name):
    im = canvas(W, H); dr = ImageDraw.Draw(im)
    text_c(dr, W / 2, 270, name, font(90), spacing=.35)
    text_c(dr, W / 2, 640, vol, font(210), spacing=.1)
    if sub: text_c(dr, W / 2, 900, sub, font(70, SERIF_R), spacing=.4)
    save(im, path_name)


def tape_zohyo():
    # ガムテープ（布の養生テープ）の形と、その上の手書きの字（筆圧のむら＝少し揺らす）
    shape = canvas(W, H); ds = ImageDraw.Draw(shape)
    rnd = random.Random(11)
    pts = []
    x0, x1, yc, hh = 150, W - 140, 520, 150
    for i in range(24):   # 上の縁（ちぎった跡）
        pts.append((x0 + (x1 - x0) * i / 23, yc - hh + rnd.uniform(-6, 6)))
    for i in range(10):   # 右の端：ちぎれたぎざぎざ
        pts.append((x1 + rnd.uniform(-14, 14), yc - hh + 2 * hh * i / 9))
    for i in range(24):
        pts.append((x1 - (x1 - x0) * i / 23, yc + hh + rnd.uniform(-6, 6)))
    for i in range(10):
        pts.append((x0 + rnd.uniform(-14, 14), yc + hh - 2 * hh * i / 9))
    ds.polygon(pts, fill=255)
    shape = shape.rotate(-3, resample=Image.BICUBIC, center=(W / 2, yc))
    ink = canvas(W, H); di = ImageDraw.Draw(ink)
    f = font(118, GOTHIC)
    x = 200
    for ch in '魔物の記録':
        bb = di.textbbox((0, 0), ch, font=f)
        di.text((x, yc - 118 + rnd.uniform(-10, 10)), ch, font=f, fill=255)
        x += (bb[2] - bb[0]) * rnd.uniform(.95, 1.02)
    f2 = font(52, GOTHIC)
    di.text((300, yc + 50), '雜兵 ── 生きて帰れ', font=f2, fill=255)
    ink = ink.rotate(-3, resample=Image.BICUBIC, center=(W / 2, yc)).filter(ImageFilter.GaussianBlur(1.2))
    save(shape, 'tape_zohyo'); save(ink, 'title_zohyo')


def stencil_shokei():
    im = canvas(W, H); dr = ImageDraw.Draw(im)
    f = font(190, GOTHIC)
    text_v(dr, W / 2, 140, '處刑人', f, gap=.06)
    text_c(dr, W / 2, 1180, '之書', font(120, GOTHIC), spacing=.3)
    # 型紙の切れ目（字を横に切る細い隙間）
    for y in range(150, 1260, 96): dr.rectangle([0, y, W, y + 9], fill=0)
    im = im.filter(ImageFilter.GaussianBlur(1.5))
    rnd = random.Random(5)
    px = im.load()
    for _ in range(40000):   # 塗料のかすれ
        x, y = rnd.randrange(W), rnd.randrange(H)
        if px[x, y] > 0: px[x, y] = int(px[x, y] * rnd.uniform(.2, .8))
    save(im.filter(ImageFilter.GaussianBlur(.8)), 'title_shokei')


# ---- 血・汚れ・爪の跡 ----
def splatter(seed, size=1024, n=1, drips=True, name='blood'):
    rnd = random.Random(seed)
    im = canvas(size, size); dr = ImageDraw.Draw(im)
    for _ in range(n):
        cx, cy = rnd.uniform(.3, .7) * size, rnd.uniform(.3, .7) * size
        r = rnd.uniform(.08, .14) * size
        ph = [rnd.uniform(0, 6.28) for _ in range(5)]
        blob = [(cx + math.cos(a) * r * rr, cy + math.sin(a) * r * rr)
                for k in range(120) for a in [2 * math.pi * k / 120]
                for rr in [1 + .13 * math.sin(3 * a + ph[0]) + .08 * math.sin(5 * a + ph[1]) + .05 * math.sin(9 * a + ph[2])
                           + .03 * math.sin(17 * a + ph[3])]]
        dr.polygon(blob, fill=255)   # 丸ではなく、ゆがんだ溜まり
        for _ in range(60):   # 飛び散った粒
            a = rnd.uniform(0, 2 * math.pi); d = r * rnd.uniform(1.0, 3.2); s = r * rnd.uniform(.02, .16) * (1.6 - d / (3.2 * r))
            x, y = cx + math.cos(a) * d, cy + math.sin(a) * d
            dr.ellipse([x - s, y - s * rnd.uniform(.6, 1.0), x + s, y + s], fill=255)
            if rnd.random() < .35:   # 筋
                dr.line([(cx + math.cos(a) * r * .8, cy + math.sin(a) * r * .8), (x, y)], fill=255, width=max(1, int(s * .6)))
        if drips:
            for _ in range(rnd.randint(2, 5)):   # 垂れ
                x = cx + rnd.uniform(-r * .7, r * .7); w = rnd.uniform(.012, .03) * size; L = rnd.uniform(.1, .32) * size
                dr.rounded_rectangle([x - w / 2, cy, x + w / 2, cy + r * .4 + L], radius=w / 2, fill=255)
                dr.ellipse([x - w * .8, cy + r * .4 + L - w * .8, x + w * .8, cy + r * .4 + L + w * .8], fill=255)
    im = im.filter(ImageFilter.GaussianBlur(1.6))
    # 濃さ：乾いた血は縁が濃く（輪じみ）、中は薄くむらがある
    rim = ImageChops.subtract(im, im.filter(ImageFilter.GaussianBlur(9)))
    mott = canvas(size, size); md = ImageDraw.Draw(mott)
    for _ in range(160):
        x, y, q = rnd.uniform(0, size), rnd.uniform(0, size), rnd.uniform(6, 40)
        md.ellipse([x - q, y - q, x + q, y + q], fill=int(rnd.uniform(0, 255)))
    mott = mott.filter(ImageFilter.GaussianBlur(14))
    px, rp, mp = im.load(), rim.load(), mott.load()
    out = canvas(size, size); op = out.load()
    for y in range(size):
        for x in range(size):
            v = px[x, y]
            if v: op[x, y] = min(255, int(v * (.55 + .3 * mp[x, y] / 255) + rp[x, y] * 2.2))
    save(out.filter(ImageFilter.GaussianBlur(1.0)), name)


def stain_ring(seed, name):
    """コップの輪の跡（縁が濃い）"""
    rnd = random.Random(seed)
    size = 1024
    im = canvas(size, size); dr = ImageDraw.Draw(im)
    cx = cy = size / 2; r = size * .36
    ph = [rnd.uniform(0, 6.28) for _ in range(3)]
    for i in range(14):   # 少しずつずれた輪を重ね、向きで濃さを変える（途切れそうに薄い所もある）
        rr = r * rnd.uniform(.97, 1.02); ox, oy = rnd.uniform(-6, 6), rnd.uniform(-6, 6)
        for k in range(180):
            a = 2 * math.pi * k / 180
            v = .55 + .45 * math.sin(a + ph[0]) * math.sin(2 * a + ph[1])
            if v < .25: continue
            x, y = cx + ox + math.cos(a) * rr, cy + oy + math.sin(a) * rr
            w = size * .006
            dr.ellipse([x - w, y - w, x + w, y + w], fill=max(int(255 * v * rnd.uniform(.5, 1)), 0))
    save(im.filter(ImageFilter.GaussianBlur(3)), name)


def dirt(seed, name, size=1024):
    rnd = random.Random(seed)
    im = canvas(size, size); dr = ImageDraw.Draw(im)
    for _ in range(90):
        x, y = rnd.uniform(0, size), rnd.uniform(0, size); r = rnd.uniform(10, 90)
        dr.ellipse([x - r, y - r * rnd.uniform(.4, 1), x + r, y + r], fill=int(rnd.uniform(40, 160)))
    save(im.filter(ImageFilter.GaussianBlur(26)), name)


def claw(name='claw'):
    """3 本の爪の跡（斜めに、表紙を裂いた）"""
    im = canvas(W, H); dr = ImageDraw.Draw(im)
    for i in range(3):
        x0, y0 = 300 + i * 120, 260 + i * 30
        x1, y1 = x0 + 330, y0 + 820
        steps = 40
        for s in range(steps):
            t = s / (steps - 1)
            w = 34 * math.sin(math.pi * min(1, t * 1.1)) + 2
            x, y = x0 + (x1 - x0) * t + math.sin(t * 9 + i) * 6, y0 + (y1 - y0) * t
            dr.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=255)
    save(im.filter(ImageFilter.GaussianBlur(2)), name)


def plaque(text, name):
    """真鍮の札の彫り字（横長 1600 × 300）"""
    im = canvas(1600, 300); dr = ImageDraw.Draw(im)
    dr.rectangle([24, 24, 1576, 276], outline=255, width=6)
    text_c(dr, 800, 150, text, font(150), spacing=.5)
    save(im.filter(ImageFilter.GaussianBlur(1)), name)


def runes(name='runes_maou'):
    """魔王卷：目のまわりの、引っかいて刻んだ印（どの国の字でもない）"""
    rnd = random.Random(13)
    im = canvas(W, H); dr = ImageDraw.Draw(im)
    cx, cy = W / 2, H / 2
    for k in range(36):
        a = k / 36 * 2 * math.pi
        r0 = 330 + rnd.uniform(-10, 10)
        x, y = cx + math.cos(a) * r0, cy + math.sin(a) * r0 * 1.25
        for _ in range(3):
            dx, dy = rnd.uniform(-26, 26), rnd.uniform(-26, 26)
            dr.line([(x, y), (x + dx, y + dy)], fill=255, width=5)
            x, y = x + dx, y + dy
    text_c(dr, cx, 150, '魔王卷', font(120), spacing=.4)
    save(im.filter(ImageFilter.GaussianBlur(1.2)), name)


def ruled(name='ruled'):
    """大學ノートの罫線（青い横線と赤い縦線）の型：横線は R、縦の余白線は G に入れる"""
    w, h = 1024, 1400
    im = Image.new('RGB', (w, h), 0); dr = ImageDraw.Draw(im)
    for y in range(150, h - 60, 42): dr.line([(0, y), (w, y)], fill=(255, 0, 0), width=2)
    dr.line([(150, 0), (150, h)], fill=(0, 255, 0), width=3)
    im.filter(ImageFilter.GaussianBlur(.6)).save(os.path.join(OUT, name + '.png'))


title_chusei(); title_genshi(); title_gendai(); title_mirai(); title_kinsei()
title_beast('魔物之書', '強敵卷', '手強き者共', 'title_kyoteki')
title_beast('魔物之書', '首領卷', '', 'title_shuryo')
tape_zohyo(); stencil_shokei(); runes()
for i in range(6): splatter(100 + i, name=f'blood{i}', drips=i % 2 == 0)
for i in range(3): stain_ring(200 + i, f'ring{i}')
for i in range(3): dirt(300 + i, f'dirt{i}')
claw(); ruled()
plaque('英雄之書', 'plaque_hero'); plaque('魔物之書', 'plaque_beast')
print('decals ->', OUT)
