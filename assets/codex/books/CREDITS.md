# 圖鑑の本の写真の出典

圖鑑（`js/ui/codex.js`）の書架・閉じた本（表紙）・開いた本の写真。2026-12-12 に Claude が Blender（4.2・Cycles）で描いた物。

- 描いた道具：`tools/codex/build_books.py`（形・革・紙・布・木・金物・血・錆の質感は、みな Blender の中の模様で作った。外から取ってきた画像・模型は使っていない）
- 表紙・背・札の字と血の跡の形：`tools/codex/make_decals.py` が作った白黒の型。字の形は Noto Serif CJK JP・Noto Sans CJK JP
  （SIL Open Font License 1.1。絵に焼き込んだだけで、字の形そのものは配っていない）
- `tools/codex/pack_books.py` が 2400×1600 の PNG を WebP（品質 88）にした

| 絵 | 中身 |
|---|---|
| shelf.webp | 木の本棚の 2 段に並ぶ 10 冊と、段の前の真鍮の札 |
| <卷>_cover.webp | 机の上に置いた閉じた本（genshi・chusei・kinsei・gendai・mirai・zohyo・kyoteki・shuryo・maou・shokei） |
| <卷>_open.webp | 机の上で開いた本（封じられた shuryo・maou には無い） |

## 名場面の繪（`assets/codex/scenes/`）

利用者が ChatGPT で作る繪（指示文は `docs/codex-scenes.md`）。置いたら、この下に名前と作った日を書き足す。

| 繪 | 作った日 | 作り方 |
|---|---|---|
| shield-1〜3・sword-1〜3・polearm-1〜3・blunt-1〜3・archer-1〜3・cleric-1〜3（英雄 18 枚） | 2026-12-13 | 利用者が ChatGPT で作った |
| farmer・preacher・hatchet・thrall・thicket・cage（魔物 6 枚） | 2026-12-13 | 利用者が ChatGPT で作った |
| headsman | 2026-12-13 | 利用者が作った（送られてきた画像の名前から、Adobe Firefly で作った物） |

どれも 1536×1024 のまま、JPEG（品質 82・漸進）に縮めた。25 枚で 7.6 MB（1 枚 230〜400 KB）。
