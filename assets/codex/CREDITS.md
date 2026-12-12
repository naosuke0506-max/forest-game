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
