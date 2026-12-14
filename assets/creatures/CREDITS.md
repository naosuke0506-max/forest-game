# クリーチャーの模型の出典

| ファイル | クリーチャー | 形・質感・骨 | 動き |
|---|---|---|---|
| `farmer.glb` | 耕屍（農民の成れの果て） | 利用者が作成し、Meshy AI で骨と動きを付けた物（2026-12-04） | 下記 |
| `preacher.glb` | 誦屍（教導師の成れの果て） | 利用者が Tripo AI で作成（骨付けも Tripo。2026-12-04） | 下記 |
| `thrall.glb` | 鎖童（奴隷の子の成れの果て） | 同上 | 下記 |
| `hatchet.glb` | 斧屍（手斧を持った村人の成れの果て。2026-12-05） | 利用者が Tripo AI で作成（骨付けも Tripo。2026-12-04） | 下記。手斧の技と待機は Claude が Blender で手と足の位置から作った（`tools/characters/hatchet_moves.py`） |
| `thicket.glb` | 叢鬼（草に覆われた人の成れの果て。2026-12-06） | 利用者が Tripo AI で作成（骨付けも Tripo。2026-12-04） | 下記。歩き・走り・倒れる・起きるは耕屍の Meshy の動きを移した。連擊・強擊・抱擁・潜る・地中の待ち・飛び出す・發狂・待機は Claude が Blender で作った（`tools/characters/thicket_moves.py`） |
| `cage.glb` | 籠屍（亡者の詰まった鳥籠が、人の脚 8 本で歩く。2026-12-07） | 籠と脚の組は利用者が Tripo AI で作成（2026-12-04。`cage.glb`・`cage_leg.glb`）。脚の組を右脚と左脚に切り、籠のまわりに 8 本並べて 1 つの模型にし、骨（籠・腿・脛）を入れたのは Claude（`tools/characters/build_cage.py`） | 動きのクリップは無い。脚はゲームが計算で地面に置き（2 本の骨の IK）、籠の姿も技ごとに計算で決める（`js/render/cage-view.js`） |
| `headsman.glb` | 處刑人（頭巾で顔を隠した、チェーンソーの大男。2026-12-11） | 利用者が Tripo AI で作成（骨付けも Tripo。2026-12-04） | 下記。歩きは Meshy の重い歩き（耕屍の模型に入っている Slow_Orc_Walk）を移し、上半身はチェーンソーを構えた姿に差し替えた。チェーンソーの技・待機・構え・發狂は Claude が Blender で手と足の位置から作った（`tools/characters/headsman_moves.py`） |
| `forkman.glb` | 黑叉（四又鋤を持った、覆面の農家。群れで歩き回る。2026-12-14） | 利用者が Tripo AI で作成（骨付けも Tripo。2026-12-14 に `黑叉.glb` で届いた） | 下記。倒れる・起きるは耕屍の Meshy の動きを移した。叉の技・待機・歩き・走り・發狂は Claude が Blender で手と足の位置から作った（`tools/characters/fork_moves.py`） |
| `ball_chain.glb` | 鎖童の足の鎖と鉄球 | 形と質感は利用者が Tripo AI で作成（2026-12-04）。足首の輪を外し、鎖を 1 本にして骨を入れたのは Claude（`tools/make_ball_chain.py`） | 揺れはゲームが付ける（`js/render/ball-chain.js`） |

- 元の模型（送られたそのまま）は `source_models/creatures/`（体）と `source_models/weapons/`（道具。`tools/decimate_weapon.py` で 4 万三角形にした物）にある。
  斧屍 `hatchet.glb` と手斧 `hand_axe.glb` は 2026-12-05、叢鬼 `thicket.glb` は 2026-12-06、籠屍の籠 `cage.glb` と足 `cage_leg.glb` は 2026-12-07、處刑人 `headsman.glb` とチェーンソー `chainsaw.glb` は 2026-12-11、黑叉 `forkman.glb`（`黑叉.glb`）と四又鋤 `pitchfork.glb`（`四又鋤.glb`）は 2026-12-14 に入れた。2026-12-14 に届いた鉈 `鉈.glb` と松明 `松明.glb`（紅炬の道具）は、次の回で入れる
- 動き：利用者が Meshy AI で耕屍に付けた動き（Meshy の動きの一覧から選んだ物。`farmer.glb` に入っている）を、
  `tools/characters/build_creature.py`（Blender）で 3 体の骨へ移した。どの動きを何に使ったかは `tools/characters/creatures.json`。
  被弾・よろめき（`hit`・`stagger`）だけは天啓聖者の模型の動き（`assets/characters/cleric.glb`。Claude が Blender で手で付けた動き）を移した。
  待機の息・讀經の後の震え・鎖童の猫背と、重りを振り回す腰の回し・指を握る形は、移す時に Claude が足した
- 各 `.json` は、動きの長さ・繰り返すか・その場の動きで進むはずの速さ（模型の大きさのまま）と、ゲームでの縮尺。`ball_chain.json` は鎖の骨の休みの点・鉄球の真ん中と大きさ
