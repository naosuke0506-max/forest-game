# 圖鑑の挿絵の出典

圖鑑（`js/ui/codex.js`）の本の頁に載せる絵。新しい絵を描いたのではなく、ゲームの中の模型を撮った物（2026-12-12）。

- 撮り方：大廳に人物・クリーチャーを立たせ、部屋の物を消して白い背景にし、左上の前からの光と右後ろからの弱い縁の光で、
  正面のやや右から望遠で撮った（作業用の試験 `portrait.js`。リポジトリには入れていない）。それを切り抜き、白地の JPEG（高さ 720 px）にした
- 頁には、紙に刷ったように重ねて出す（CSS の `mix-blend-mode`。白は紙の色になる）

| 絵 | 元の模型 | 出典 |
|---|---|---|
| shield・sword・polearm・blunt・archer・cleric | 英雄 6 人の体・マント・専用の武器（`assets/characters/`・`assets/capes/`・`assets/weapons/`） | 利用者が Tripo AI で作った模型（`assets/characters/CREDITS.md`・`assets/weapons/CREDITS.md`） |
| farmer・preacher・thrall・hatchet・thicket・headsman | クリーチャーの体と道具（`assets/creatures/`・`assets/weapons/`） | 利用者が作った模型（`assets/creatures/CREDITS.md`） |
| cage | 籠屍（`assets/creatures/cage.glb`） | `assets/creatures/CREDITS.md` |
| forkman・torchman | 黑叉・紅炬の体と道具（`assets/creatures/forkman.glb`・`assets/weapons/` の四又鋤・鉈・松明。2026-12-19 に撮った） | 利用者が Tripo で作った模型（`assets/creatures/CREDITS.md`・`assets/weapons/CREDITS.md`） |

## 立ち姿の繪（`portraits/`。2026-12-14）

1 人ずつの最初の頁の挿絵（`js/game/codex.js` の `PORTRAITS_READY` に入っている人物は、上の切り抜きの代わりにこちらを出す。切り抜きは消さずに残している）。

| 絵 | 出典 |
|---|---|
| shield・sword・polearm・blunt・archer・cleric・farmer・preacher・hatchet・thrall・thicket・cage・headsman（13 枚） | 利用者が ChatGPT で作った繪（2026-12-14。指示文は `docs/codex-portraits.md`。添付に上の切り抜きを使った） |
| forkman・torchman（2 枚） | 利用者が ChatGPT で作った繪（2026-12-19。同じ形） |

- 届いた繪は 1254×1254 の PNG。黒に近い所（0〜3）を真っ黒にそろえ、1024×1024・JPEG 品質 82 に縮めた（13 枚で 2.4 MB）

## 名場面の繪（`scenes/`）

| 絵 | 出典 |
|---|---|
| 英雄 18 枚・魔物 7 枚（2026-12-13） | 利用者が作った繪（ChatGPT。處刑人の 1 枚は Adobe Firefly。指示文は `docs/codex-scenes.md`） |
| forkman・torchman（2026-12-19） | 利用者が ChatGPT で作った繪（1536×1024 の PNG を JPEG 品質 82 に） |
