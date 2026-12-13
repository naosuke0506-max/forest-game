# 圖鑑の本の写真を、ゲームで使う形にする（2026-12-12）
#   build_books.py が撮った PNG（と layout.json）→ assets/codex/books/<名前>.webp と、配置の js/ui/codex-layout.js
#   使い方：python3 tools/codex/pack_books.py tools/codex/build/render [assets/codex/books] [js/ui/codex-layout.js]
import json, os, sys
from PIL import Image

SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else 'assets/codex/books'
JS = sys.argv[3] if len(sys.argv) > 3 else 'js/ui/codex-layout.js'
Q = 88   # WebP の画質（2400×1600 で 1 枚 30〜250 KB ほど。82 だと紙のなめらかな所に少し升目が見えた）
os.makedirs(OUT, exist_ok=True)
L = json.load(open(os.path.join(SRC, 'layout.json')))

def box(pts, nd=4):
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return [round(min(xs), nd), round(min(ys), nd), round(max(xs), nd), round(max(ys), nd)]

sizes = {}
def pack(name):
    src = os.path.join(SRC, name + '.png')
    if not os.path.exists(src): return None
    im = Image.open(src).convert('RGB')
    dst = os.path.join(OUT, name + '.webp')
    im.save(dst, 'WEBP', quality=Q, method=6)
    sizes[name] = os.path.getsize(dst)
    return f'./{OUT}/{name}.webp'

art = {'res': None, 'shelf': None, 'themes': {}}
if 'shelf' in L and pack('shelf'):
    S = L['shelf']; art['res'] = S['res']
    art['shelf'] = {'img': f'./{OUT}/shelf.webp', 'books': {t: box(q) for t, q in S['books'].items()},
                    'plaques': {k: [round(v[0], 4), round(v[1], 4)] for k, v in S['plaques'].items()}}
for t, v in L.items():
    if t == 'shelf': continue
    e = {}
    if 'cover' in v and (u := pack(f'{t}_cover')):
        e['cover'] = u; e['coverBox'] = box(v['cover']['quad'])
        art['res'] = art['res'] or v['cover']['res']
    if 'open' in v and (u := pack(f'{t}_open')):
        o = v['open']
        e['open'] = u; e['pages'] = {k: box(p['quad']) for k, p in o['pages'].items()}
        e['spine'] = round(o['spine'], 4); e['board'] = box(o['board'])
    if e: art['themes'][t] = e

head = ('// 圖鑑の本の写真の配置（tools/codex/pack_books.py が書き出す。手で直さない）\n'
        '//   座標は写真の幅・高さを 1 とした割合 [左, 上, 右, 下]。写真は tools/codex/build_books.py（Blender）で撮った物\n')
def dump(o, ind=''):   # 1 冊を 1 行に（読みやすく・差分が小さく）
    if isinstance(o, dict) and any(isinstance(v, dict) for v in o.values()):
        return '{\n' + ',\n'.join(f'{ind}  {json.dumps(k)}: {dump(v, ind + "  ")}' for k, v in o.items()) + f'\n{ind}}}'
    return json.dumps(o, ensure_ascii=False, separators=(', ', ': '))
open(JS, 'w').write(head + 'export const BOOK_ART = ' + dump(art) + ';\n')
tot = sum(sizes.values())
for k, s in sorted(sizes.items()): print(f'{k:16s} {s / 1024:7.0f} KB')
print(f'合計 {tot / 1024 / 1024:.1f} MB（{len(sizes)} 枚）')
