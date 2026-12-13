# 圖鑑の頁の汚れ（assets/codex/paper/）

| ファイル | 中身 | 出典 |
|---|---|---|
| mottle.webp | 頁全体の黄ばみのむら・細かい点 | Claude が乱数で描いた（`tools/codex/make_paper.py`。外の画像は使っていない） |
| edge.webp | 縁の焼け（右の頁の形。左の頁は映して使う） | 同じ |
| grain.webp | 紙の繊維（繰り返して敷く） | 同じ |
| stains.webp | 汚れの部品 16 個（狐斑・水の染み・茶碗の輪・指の跡・水の滴・墨の飛び・湿りの雲・こすった跡） | 同じ |

2026-12-13。利用者の指示「紙・ページにシミとかがないのでもっとリアルに」。並べ方は `js/ui/codex.js` の `ageHtml`、濃さは `css/style.css` の `--age`。
