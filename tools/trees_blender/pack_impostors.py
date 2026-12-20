# 遠くの木の写真（make_impostors.py が撮った <種類>_<向き>.png）を 1 枚の画像にまとめる（2026-12-20）
#
# 使い方：python3 tools/trees_blender/pack_impostors.py <作業のフォルダ> assets/trees_blender
#   → impostors.webp（横に種類。1 枚 256×256）と impostors.json（種類ごとの板の大きさ・画像の中の場所）
#
# 透明な所の色は、近くの葉の色で埋める（小さく縮めた画像＝mipmap で、葉の縁が黒くにじまないように）
import sys, os, json
import numpy as np
from PIL import Image

WORK, DST = sys.argv[1], sys.argv[2]
TYPES = ['fir', 'red_pine', 'broadleaf', 'birch']   # 枯れ木は細くて遠くでは見えないので撮らない
VIEWS = [0]
T = 256
info = json.load(open(os.path.join(WORK, 'impostors.json')))

def dilate(a):
    rgb = a[..., :3].astype(np.float32)
    w = (a[..., 3] > 8).astype(np.float32)
    acc, wt = rgb * w[..., None], w.copy()
    for _ in range(24):   # 24 画素まで広げる
        if wt.min() > 0: break
        pad = np.pad(acc, ((1, 1), (1, 1), (0, 0)), mode='edge'), np.pad(wt, 1, mode='edge')
        s, sw = np.zeros_like(acc), np.zeros_like(wt)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                s += pad[0][1 + dy:1 + dy + acc.shape[0], 1 + dx:1 + dx + acc.shape[1]]
                sw += pad[1][1 + dy:1 + dy + wt.shape[0], 1 + dx:1 + dx + wt.shape[1]]
        empty = wt == 0
        acc[empty] = s[empty]
        wt[empty] = sw[empty]
    out = np.where(wt[..., None] > 0, acc / np.maximum(wt, 1e-6)[..., None], 0)
    keep = a[..., 3] > 8
    out[keep] = a[..., :3][keep]
    return np.dstack([np.clip(out, 0, 255).astype(np.uint8), a[..., 3]])

atlas = np.zeros((T * len(VIEWS), T * len(TYPES), 4), np.uint8)
layout = {'tile': T, 'cols': len(TYPES), 'rows': len(VIEWS), 'types': {}}
for i, name in enumerate(TYPES):
    for j, v in enumerate(VIEWS):
        a = np.array(Image.open(os.path.join(WORK, f'{name}_{v}.png')).convert('RGBA'))
        atlas[j * T:(j + 1) * T, i * T:(i + 1) * T] = dilate(a)
    m = info[name]
    layout['types'][name] = {'col': i, 'span': m['span'], 'bottom': m['bottom']}
Image.fromarray(atlas, 'RGBA').save(os.path.join(DST, 'impostors.webp'), 'WEBP', quality=88, alpha_quality=100, method=6)
json.dump(layout, open(os.path.join(DST, 'impostors.json'), 'w'), indent=1)
print('まとめた', atlas.shape, os.path.getsize(os.path.join(DST, 'impostors.webp')), 'bytes')
