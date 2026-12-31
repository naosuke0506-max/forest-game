# 時輪戰記（forest-game）で作業するときの決まり

この CLAUDE.md は、2026-11-08 に作り直した（前のチャットで作ったはずの CLAUDE.md がリポジトリに入っていなかったため、
これまでのコミット・`docs/DESIGN.md`・`README.md`・利用者の依頼から集めた）。足りない約束があれば、ここに書き足す。

## このリポジトリ

- iPad の Safari で遊ぶ 3D の対戦ゲーム。PlayCanvas 2.23.3（`vendor/` に固定）を、ビルドなしの ES モジュールで使う
- 公開は GitHub Pages（main から自動。手順は `README.md`）
- 設計書は `docs/DESIGN.md`（決まったこと ✅／確認が要ること ❓）。遊び方・ファイル構成・URL の切り替えは `README.md`
- 起動の順番は `js/main.js`。題の画面の背景は `js/render/title-scene.js`、大廳は `js/render/hall.js`、曲は `js/audio/music.js`
- 開戰の後は、索敵（`js/ui/matching.js`）→ マップの紹介（`js/render/intro.js`）→ 棺桶（`js/render/coffin.js`）→ 試合（`js/match-session.js`）

## 利用者との約束

- 返事・説明・コミットのメッセージ・コードの注釈は日本語で、やさしい言葉で書く
- 利用者が決めたことは勝手に変えない。変えたほうがよいと思ったら、先に案を出して聞く。決まったことは `docs/DESIGN.md` に書く
- 模型・曲・画像・コードを消す・上書きするのは、利用者が了承してから（了承を得たら、コミットにそう書く）
- 見た目を変える作業は、まず今の画面を撮って弱点を洗い出し、直す方針を伝えてから進める。直した後も撮って確かめる
- iPad で重くしない（基準は iPad Pro M2。画質は `?q=low` / `medium` / `high`）。描画命令・三角形・メモリが変わるときは、数を測って伝える
- できなかったこと・確かめていないことは、そのまま伝える

## 名前の決まり

- ゲームの名前・ボタン・画面の見出しは**漢字だけ**（旧字体・昔の難しい言葉）。知らせや説明の文は今の日本語のまま。数字は算用数字
- ただし、遊ぶのに分からないと困る言葉は分かりやすくする（利用者の指示 2026-11-10。分からなくても困らない物は難しくてよい）：
  読みにくい漢字には**ふりがな**（`js/ui/ruby.js` の `READINGS` に足す。index.html の部品は `data-ruby`）、何をする所か分かりにくい物には
  **今の言葉の短い添え書き**（`<small class="sub">`）。新しい名前・ボタン・見出しを足すときも、そうする
- 名前の一覧は `js/game/data.js`・`js/world/zones.js`・`js/world/time-of-day.js`、ボタンと見出しは `js/ui/labels.js`（`docs/DESIGN.md` の「名前の決まり」）
- ゲームの名前は**時輪戰記**（仮）。蠱毒は戰鬥の形（モード）の名前

## 作業の決まり

- 公開する変更のたびに**版の番号を上げる**：`js/version.js` の `BUILD` と `index.html` の `window.__BUILD` を同じ値に（日付.通し番号。例 `2026-11-08.23`）。
  合わないと、Safari が古いファイルを混ぜたと見て読み込み直す
- 作業は `claude/` で始まるブランチで行い、プルリクエストで main に入れる（マージは利用者。main に入ると公開される）。
  **プルリクエストは聞かずに毎回作る**（利用者の指示。2026-11-08）
- 変えたことは `docs/DESIGN.md` と `README.md`（ファイル構成・遊び方）にも書く
- コミットのメッセージ：1 行目に何をしたか。本文に箇条書きで中身（利用者の指示・数値・版の番号）
- 新しい画像・曲・模型を入れたら、出典をその場所の `CREDITS.md` に書く
- 音：iPad の Safari は、画面に触れて指を離す（click）まで音を出せない。曲は `<audio>` で少しずつ読みながら鳴らす（iPad のメモリ）
- 題の画面の時計の針：刻みの音 1 つ（歩）で 45°、n 歩目の音で n × 45° の所に着き、8 歩ごと（合図・鐘）で真上に来て光る。この仕組みは残す
  （前は「1 拍で 45°・鐘の拍で真上」。題の曲が歷代だけになり、拍ではなく時刻表の歩で進める。前の 6 版の曲の速さ・刻み・鐘を測る手順は、曲と一緒に 2026-11-21 に無くした）
- 曲の言葉が分からないときは、音声認識（faster-whisper）で歌の一部を聞き取る
- **題の曲「歷代」**（2026-11-20。利用者の指示：題の曲は 1 つだけ。前の 6 版と設定の「題曲」は 2026-11-21 に利用者の了承で消した）：時代の曲（利用者が Suno で作った 5 曲）のサビを、
  時計の刻みが速くなる切り替えでつないだ 1 曲。拍ではなく時刻表（`js/audio/title-timeline.js`。`tools/music/build_title.py` が書き出す）で、針（1 歩 45°・合図で真上）・
  歯車の速さ・時代の背景（`js/render/era-backdrop.js`。2D の絵）を動かす（`js/render/title-show.js`）。曲を作り直したら、時刻表も書き直す。
  時代の背景の絵は 1600×900 で考え、iPad の 4:3 で切れないよう、大事な物は横 220〜1380 に置く。全部の時代が混ざる「集結」はまだ無い（できたら最後の時代の後に足す）
- 公開する前に、蠱毒の試合が始まるか（題の画面 → 入 → 戰鬥 → 開戰）も Playwright で確かめる。
  2026-11-10：題の画面の作業（11-08）で index.html から楯擊ボタン（btn-shield）が抜け、開戰で止まって遊べなくなっていた。
  index.html を書き換えるときは、js が使う部品（getElementById の名前）が全部残っているかを見る
- PlayCanvas の `getPosition()`・`getRotation()` は引数を取らない（入れ物を渡しても無視され、中身は変わらない）。返る値は使い回されるので `v.copy(e.getPosition())` と写す（2026-12-04：鎖童の鎖が世界の原点で揺れていた）
- js を書き換えたら、`node --check` だけでなく、ページでモジュールを読み込んで確かめる（関数の中で同じ名前を 2 度宣言しても `node --check` は見つけない。2026-12-29：ult-hero-fx.js の `trails` がぶつかり、題の画面が出なくなった。作業用の場所の `m26/probe.js` が、ページで主なモジュールを読み込んでエラーを出す）
- js のファイルを消す・名前を変えるときは、index.html の `<link rel="modulepreload">` の行も直す（2026-11-14：fence.js を消したのに先読みの行が残り、404 が出た）
- 画面の確かめ方：Playwright と Chromium は入っている。本物のページは森の読み込みが重く、撮るのに時間がかかる。
  題の画面だけを見るときは、`title-scene.js` だけを読み込む小さなページを作業用の場所に作り、リポジトリの直下から配って撮る（そのページはコミットしない）

## 残っていること（2026-11-14 時点）

- **マップは全部「現代」**（2026-11-21。利用者の指示。クリーチャーは環境に合わせ、時代とは関係ない。マップの枚数はまだ決めない）。
  今の森は「ヨーロッパの山村の現代・人が消えた直後」にする（今の木組みの家を生かし、道・電柱・街灯・車などの現代の物を足す）。洞窟は自然のまま
  （人の手を足すなら先に聞く）。3 回に分ける（① 道と電気＝2026-11-21 に作った `js/world/roadside.js` → ② 村の暮らしの物＝2026-11-21 に作った
  → ③ 家の中と人が消えた演出＝2026-11-21 に作った）。車などの細かい模型は、自由に使える無料の模型（CC0 など）を Claude が探す。無い物（車・トラクター・自転車・給油機）は
  Claude が Blender で作った（`tools/make_vehicles.py` → `tools/process_vehicles.mjs`。利用者が選んだ）。詳しくは `docs/DESIGN.md` の「マップと時代」
  - ② の作り：教会とガソリンスタンドの場所は `villages.js` の `specials`（別の乱数。家と畑が避ける）、形は `js/world/landmarks.js`。
    家のまわりの小物・車・自転車・トラクターの置き場所は `js/world/village-life.js`、描くのは `js/world/village-items.js`（小物は近くだけインスタンシング、
    乗り物は場所ごとに 2 つの形へ焼き込む。乗り物の GLB は自分で読む＝材質の名前で色を決める）。小物を足すときは `PROP_INFO` に大きさを書く。
    確かめは作業用の場所の `lifeshot.js`（教会・スタンド・車・小物を昼と夜に撮る）
  - ③ 家の中と人が消えた直後（2026-11-21。利用者が選んだ：家具は全部今の物・演出は「静か」・音は出さない）：家具は `js/world/furniture.js`
    （隠れ場所のベッドとタンスは前と同じ場所・大きさ。村の乱数 rnd は前と同じ回数だけ使い、新しく決める事は家ごとの飾りの乱数 deco で決める＝家の並び・屋根が変わらない。
    家具を変えたら、作業用の場所の `rndcheck.mjs` で前の版と比べる）。置き方は `house-builder.js` の「家具」。点いたままの灯り・テレビ・熾火・夜の窓の灯りは
    `js/world/house-life.js`（光の板と、カメラに近い 3 つだけ本物の光）。家の中の Poly Haven の模型は `PROP_INFO` の `inside`（近くだけ描く）。
    撮るときは作業用の場所の `intshot.js`（撮るカメラの近くで本物の光を選ぶよう、`interior.update` を差し替えている）
- **マップの完成（案）**（2026-12-19。利用者の指示「四階構造・遺跡・神殿・軍事基地・山・氷柱の洞窟の遺跡・夜は霧でダークファンタジーに」）：Claude の案（盆地は残し、まわりの山を歩ける高地にして半径 175 → 230 m・
  地下／地上／台地／頂の四階・高さで濃さが変わる霧・5 回に分ける）を `docs/DESIGN.md` の「マップの完成：四階とダークファンタジーの霧（案）」と claude.ai の Artifact「森のマップ完成の案」に書いた。利用者の返事待ち。
  2 回目の案（2026-12-19。利用者の指示「真ん中に山を作り、螺旋階段のような地面で登ると村」「洞窟の螺旋の山道で神殿・遺跡・軍事施設へ」「神殿から地上・地下へ滝」「大きな湖」「もっと高低差を」）：地形を作り直し、真ん中の山「中嶽」（62 m・頂の村）・北の神殿 104 m・遺跡の台地 43 m・軍の基地・湖・滝 3 つ。`docs/DESIGN.md` の「2 回目の案：真ん中の螺旋の山・滝・湖」と同じ Artifact。試しの地形と Blender の絵は作業用の場所の `m4/`（`proto.py`・`render_proto.py`）。
    利用者がおすすめを全部選んだ（作り直す・半径 240 m・外の崖の棚の道・地形から）。5 回に分ける：① 地形と置き直し（2026-12-19 に作った。`docs/DESIGN.md` の「マップ①：地形の作り直し」）→ ② 滝と湖（2026-12-20 に作った）→ ③ 垂冰窟と遺跡（2026-12-20 に作った。地下の川はまだ）→ ④ 基地（廢營と地下壕。2026-12-20 に作った）→ ⑤ 神殿・霧・色（天祠と嶺道。2026-12-20 に作った）。5 回とも済み
  - **マップ①**：形は `landform.js` の `LAND`（中嶽 `peak`・北の段 `north`・天祠の山 `temple`・鏡湖 `lake`・川 `RIVER_TOP`／`RIVER_LOW`・滝 `river.falls`）。崖の縁の揺れは向きだけで決める（場所で揺らすと上れる所ができる）。
    洞窟は中の形を変えず、`cave-plan.js` の `PLACE` で回して動かした（教会と地下の間も一緒に動くので、教会は野邑）。村・道は `villages.js`（螺旋の道と `fixed` の道は揺らさない）、天渠は `heights-plan.js`（柱は川と道を避けて並べる）。
    崖は上れない（`slope.js` の `slopeMove`＝一番急な向きで見る）。崖の見た目は `ground-blend.js` が急な所に岩を横から貼り、草は急な所に生えない（`ground-cover.js`）。bot は崖をまたぐ所へ道をたどる（`js/game/land-route.js`。`world.route`）。bot・クリーチャーは 1 m 先が 1.6 m より下がっていれば進まない。
    **地形・村・道を変えたら**、作業用の場所の `m6/` の `top.mjs` → `reach.py`（歩ける所を塗る）・`vil.mjs`（村・道の坂）・`walktest2.mjs`（天渠）・`routetest.mjs`（道案内）・`cavecheck.mjs`（洞窟）を回す
  - **霧**（2026-12-20。利用者の指示「霧を先に作り直してください」）：高い所ほど薄い霧は `js/world/height-fog.js`（エンジンの endPS の addFog を差し替える。起動の最初に `main.js` が呼ぶ。
    PlayCanvas を上げたら、console に「高さの霧：エンジンの部品が変わったので、前の霧のまま」が出ていないか見る）。時刻ごとの高さは `time-of-day.js` の `fogH`、描く遠さは `config.js` の `farClip`（560 m）。
    125 m より先の木は板（`trees.js` の「遠くの木の板」。絵は `tools/trees_blender/make_impostors.py` → `pack_impostors.py`。木を作り直したら撮り直す）。
    確かめは作業用の場所の `foglab/`（柱で霧の計算だけ）と `fogshot.js`（盆地・湖の岸・頂・懸橋・北の段・平地を時刻ごとに撮る）
  - **マップ②：滝と湖**（2026-12-20。`docs/DESIGN.md` の「マップ②：滝と湖」）：水の見た目は `js/world/water.js`（川・小川・湖の水面は岸の浅い所ほど透ける＝頂点の色の a・
    滝の幕は奥と手前の 2 枚＝筋の絵の縦は落ち始めてからの秒・しぶきはカメラを向く板を毎フレーム並べ直す・滝壺の泡）、滝と湖の岸の音は `ambience.js`（`water.falls` の大きさと届く遠さ）。
    湧泉（泉の池と小川）の形は `landform.js` の `SPRING`・`BROOK`（`land.spring`。岩は `springRocks`）。透ける物の描く順番は `calculateSortDistance`（幕 → 泡 → しぶき）。
    **描画の部品（render）に付ける形に見える範囲の箱を決めるときは `entity.render.customAabb` に渡す**（形の `setCustomAabb` は部品が付ける時に消す。2026-12-20：しぶきが描かれなかった）。
    水を直す時は、作業用の場所の `wflive.js`（本物のページを 1 回開き、`live_cmd.json` の番号を変えるたびに water.js を読み込み直して撮る）が速い。前と同じ所を撮るのは `wfshot.js`
    2026-12-22 に滝を作り直した（利用者の指示「立体感が無く、のっぺりしている。横や斜めから見ても、滝だけを見ても滝と分かるように」。`docs/DESIGN.md` の「洞窟で外へ飛ばされる不具合と、滝の作り直し」）：
    地上の滝は落ち口から弧を描いて落ちる（`outAt`。前への出は t^0.6）。幕の奥と手前の間に厚み（`depthAt`）、カメラを向く水の束（`updateStrands`）、しぶきは霧・薄い霧・水しぶきの粒の 3 つ。
    滝の線を変えたら、作業用の場所の `m15/arc.mjs`（水が地面から離れているか）、`m14/watercount.mjs`（三角形・頂点を数える）を回し、`m9/live.js` で前・斜め・横・滝壺・崖の上から撮る（`m9/cmd21.json`〜`cmd24.json`）
    2026-12-26（利用者の指示「停止しているようにみえる」「しぶきも小さい」）：水の束の絵も流す（`STRAND_SCROLL`）・幕の流れを速め、筋を短く・水の塊を足した。しぶきの大きさ・昇る高さ・数は落差で決める。
    動いて見えるかは、滝壺の前で間をあけて撮った 2 枚の違う画素の割合で測る（前 2% → 19%）
  - **マップ③：垂冰窟と古蹟**（2026-12-20。`docs/DESIGN.md` の「マップ③：垂冰窟と古蹟」）：縦穴・裂け目・池・石段の線は `js/world/spire-plan.js`（`land.spire`。`landform.js` が作り、`heightAt` を削る）、
    岩の壁・細かい地面・池・針は `js/world/spire.js`、石段と古蹟の石は `js/world/ruins.js`（村の入れ物。切り石 `ashlar`・敷石 `flags` は大廳の画像の使い回し）、古蹟の配置は `js/world/ruins-plan.js`（`plan.ruins`）。
    地面の網は縦穴のまわりだけ抜いて細かく作り直す（`terrain.js` の `patched`・`hole`）。石段の床は扇の面（`floors.addSurface`。前の 5° ごとの坂は、すき間から落ちた）。針の姿は案 A（❓）。
    直したら、作業用の場所の `m6/spwalk.mjs`（計算だけ 18 項目）と `spshot3.js`（本物のページで撮る。撮る時だけ `player.camera.camera.nearClip = 1.3` で手元の武器を写さない）を回す
    縦穴の壁の押し返し（`spire-plan.js` の `wallResolve`）は、壁から 0.6 m までの、縦穴の底にいる人だけを押す（2026-12-22：遠い人まで押していたので、下の洞窟の上り道や崖のふもとを歩く人が縦穴の底へ飛ばされた。
    押し返しの場を足す・変える時は、作業用の場所の `m15/simwalk.mjs`（洞窟と地上を歩かせ、横へ飛ぶ回数を数える）・`m15/pushscan.mjs` を回す）
  - **マップ④：廢營と地下壕**（2026-12-20。`docs/DESIGN.md` の「マップ④：廢營と地下壕」。形・名前・数は Claude の案 ❓）：地下壕の計算（切り通し・通路・部屋 5 つ・縦穴の螺旋の階段・縦坑舎・床の層・壁の場・暗さ `dark`・カメラ `camOk`・視線 `voidAt`）は `js/world/bunker-plan.js`（`land.bunker`。`landform.js` が作り、`heightAt` を削る）、
    形と家具・灯りは `js/world/bunker.js`（廢營の灯りも一緒に描く＝`lamps` の `blink`（点滅）・`night`（夜だけ）・`flood`）。廢營の配置は `js/world/base-plan.js`（`plan.base`。角度と半径で書く。崖の縁は `edge(a)`）、
    形・床・当たり判定・視線は `js/world/base.js`（村の入れ物）、金網と鉄条網の透ける板と探照灯の光の筋は `createBaseFx`。軍の車は `assets/village/military.glb`（`make_vehicles.py` を `SET=military`。`village-items.js` が `mil_` の車を置く時だけ読む）。
    直したら、作業用の場所の `m7/bkwalk.mjs`・`m7/bkfurn.mjs`・`m7/basetest.mjs`（計算だけ。`node --import ./stub.mjs` で playcanvas を空の物に替えて回す）と `bkshot.js`・`baseshot.js`（本物のページで撮る）を回す
    地下壕の入口（崖のふもと。ガソリンスタンドの向かい）の鐵扉は閉じている（2026-12-26。利用者の指示「秘密基地からガソリンスタンドに行ける扉を閉じる。壊せる物は壊せる」）：戸板は `bunker-plan.js` の `leaves`（`open: 0`）・
    戸の所の壁は `gateWall`、壊れるのは木の物と同じ仕組み（`game/wood.js`。丈夫さ `WOOD.hp.iron`・鉄の破片は `wood-fx.js` の `ironBurst`）。中の地図は `js/ui/bunker-map.js`（階ごとの間取り。`minimap.js` が中にいる時に使う）。
    造獸所の降坑の扉の下の壁の帯は、扉の床より 0.1 m 下で止める（`lab-plan.js` の `ringY`。2026-12-26：帯が床と同じ高さで、扉をくぐれなかった）
  - **マップ⑤：天祠と嶺道**（2026-12-20。`docs/DESIGN.md` の「マップ⑤：天祠と嶺道」。形・名前・数・色は Claude の案 ❓。渡雲橋はやめた）：天祠・天梯（石段 3 本）・鐵梯（廢營の鉄の階段塔と橋）・嶺道の配置は `js/world/summit-plan.js`（`plan.summit`。`main.js` が古蹟・廢營の後に作り、段の下の地面を `land.setCarve` で削る。数は `SUMMIT`）、
    形・床・当たり判定・視線は `js/world/summit.js`（村の入れ物。火の場所 `lamps`）。天祠の山の形は `landform.js` の `LAND.temple`（岩の筋 `rib`・尾根の切れ込み `recess`。台へは段からしか上れない）、山の大岩は `summit-plan.js` の `rocks`（props.js の `fixed`）。
    青白い火と鬼火は `js/render/spirit-fire.js`（炎の舌は `miracle-fx.js` の `FIRE_VS`・`FIRE_FS` の色替え）、霧の海と流れる霧は `js/render/fog-sea.js`（時刻ごとの濃さ `SEA`・`MIST`・高さ `SEA_Y`。地面の高さの絵で崖のふもとを薄く）、時刻の霧の色は `time-of-day.js` の `fogTint`。
    **天祠の山・尾根・段を変えたら**、作業用の場所の `m8/sumtest.mjs`（計算だけ。段・塔・橋・道・堂・台へ段のない所から上れない）と `m8/templeflood5.mjs`（ゲームと同じ坂の決まりで、地面から台へ歩いて着けない）・m6／m7 の試験を回し、`templeshot.js`（`VIEWS=tviews4.json`・`TOD`・`EVE`）で撮る
  - **ダークファンタジーの仕上げ**（2026-12-21。利用者の指示「さらにダークファンタジーの雰囲気にするため、出来ることを全てしてください」。Claude が 5 回に分けた：⑥ 空と雲と霧・⑦ 中嶽の山道の城・⑧ 洞窟の口と地底湖と地下の川・⑨ 廢營の地下 3 階の研究所と巨大水槽・⑩ 地下のつながり。`docs/DESIGN.md` の「ダークファンタジーの仕上げ」）
    - **⑥ 空と雲と霧**（2026-12-21 に作った）：空の色と厚みのある雲は `js/world/dark-sky.js`（エンジンの空の部品 skyboxPS に `darkSky()` を差し込む。重ねる空のドームにも `skyDomeChunk`。`main.js` が高さの霧の後に `installDarkSky`）。
      時刻ごとの空の調子は `time-of-day.js` の `mood`（雲の色 `dark`・`lit` は地平線の空の色に掛ける倍率。朝の写真は地平線がとても明るいので小さい値）、霧の色は `fogTint`・`fogMax`、森の色の調子は `grade`（`height-fog.js` の `setSceneGrade`）、
      霧のむらは `fogH` の `amp`・`vary`（`height-fog.js`。雲と同じ模様 `skyNoise`）。雲が太陽・月を隠すと、円盤とまぶしさも弱める（`cloudAt`）。
      確かめは作業用の場所の `m9/live.js`（本物のページを 1 回開き、`live_cmd.json` の番号を変えるたびに JS を動かして撮る。`set` で時刻を替えて撮る）
      **霧溜まりと山の雲**（2026-12-26。利用者の指示「雲は山など高い場所、霧は低い場所に。立体的で、濃く、中が全く見えない」）：`js/render/fog-banks.js`（時刻ごとの霧溜まりの高さ・濃さ・量 `BANK`・漂う速さ `DRIFT`・雲の量 `CLOUDS`・置き方 `CLOUD`）。
      同じ日の 2 回目（利用者の指示「雲は良い感じ」「霧は多すぎる」「霧の高さは下半身に浸かるぐらい」「立体的で、ちょこちょこあり、漂うように動く」）：霧溜まりは**地面から腰の高さまでの塊が所々にある**形
      （地面の高さの絵は `js/world/fog-ground.js`＝水の上は水面・家の床の上は霧なし。雲もこの絵を使う）。霧溜まりの計算は `height-fog.js` の `fogPatchTop`・`fogEnd`（見る線の両端のそばで、層を出る所までを 3 つに区切る）・
      `bankVisibility`（bot の目＝`senses.js` の `fog`。shader と同じ計算なので、shader を変えたら一緒に直す）、空は `dark-sky.js` の `setSkyFog`。
      撮る時は、作業用の場所の `m18/hook.js`（カメラを置き直し、カメラが替わった最初のフレームだけ `fogBanks.update(30, …)` で時刻の値へ合わせる。煙は `coldSmoke.warm`）
    - **冷気の煙**（2026-12-26。利用者の指示「新たに霧ではなく、煙を追加」「煙は濃く白に近い灰色」「冷気のような漂い方」）：`js/render/cold-smoke.js`（湧く所・粒の数 `SMOKE`・流れ方 `FLOW`・時刻の明るさ `LIGHT`・量 `AMOUNT`）。
      湧く所は洞窟の口（`cave-plan.js` の `mouthFaces`）・垂冰窟の縁・地下壕の鐵扉の下・古蹟・天祠・くぼみ（Claude の案）。坂と高さは `fog-ground.js` の絵を JS で引く。
      撮る時は、作業用の場所の `m18/c209.json`（煙だけを読み込み直して、湧く所のそばから撮る）
    - **霧の量を 6 割・うねり・煙を増やす**（2026-12-27。利用者の指示「霧に躍動感・動いてる感」「霧の量は 60% ほどに」「煙をもっと増やして」）：霧の量は `fog-banks.js` の `BANK` の cover、
      流れは `DRIFT`（小さい模様はほぼ逆向きに速く）、うねりと膨らみは `WOBBLE`（shader の `fog_bank4`。`height-fog.js` の `bankPatchTop` も同じ計算）。煙は `SMOKE` と湧く所の数（垂冰窟 6・石碑 6・くぼみ 10）
    - **煙が湧いたり止んだり・高く・村と森にも**（2026-12-27 の 2 回目。利用者の指示「煙の高さを上げて」「煙は常時あるものではなく、消えたり発生したりを繰り返します」「村の中や、森の中でも煙は発生し、雲のように流れます」）：
      湧く所ごとの一回り（湧く → 止む）は `cold-smoke.js` の `CYCLE`（`env`）、昇る高さ・厚み・風に乗る割合は湧く所の種類ごとの `KINDS`（冷気 `COLD`・村と森 `DRIFTER`）、風は `WIND`（向きは `config.js` の `wind.direction` を `main.js` が渡す）。
      村の湧く所は `plan.wells`・`plan.villages`、森は `zones.treeDensity`（`createColdSmoke` に `zones` を渡す）。撮る時は作業用の場所の `m19/mk.py`（`cA.json`＝前の煙・`cB.json`＝今の煙と、22 秒ずつ進めて撮る `tl0`〜`tl7`）
      **煙は地面から離さない**（2026-12-28。利用者の指示）：粒は浮かせず、下の端を地面より少し下（`SINK`）に置いたまま、昇る分（`KINDS` の `rise`）だけ縦に伸ばす（`step` と描く所で同じ式）。
      確かめは `stats` の `foot`（粒の下の端の地面からの高さの一番大きい値）・`off`（0.3 m より浮いた粒の数）。撮る時は作業用の場所の `m20/mk2.py`（いつも湧く写しで前と今を横から撮る。
      煙を差し替えたら、`F.app.on('update')` で新しい煙の `update` を毎フレーム呼ぶ＝main.js が回すのは最初の煙だけ）
    - **⑦ 中嶽の山道の城「嶽道」**（2026-12-21 に作った）：配置は `js/world/peak-plan.js`（`plan.peak`。道のり s m で書く。`main.js` が天祠の後に作り、庇の下の崖を `land.setCarve` で削る）、形・床・当たり判定・視線は `js/world/peak-works.js`
      （門・胸壁・角樓・石垣は村の入れ物。庇の板・氷柱の棘・胸壁の下の岩の帯は `createPeakRock` の 1 つの形）。崖の大岩は `rocks`（props.js の `fixed`）。木・草は `peak.clear`、電柱は `peak.blockAt` で避ける。
      **嶽道を変えたら**、作業用の場所の `m10/peaktest.mjs`（計算だけ。`node --import ./stub.mjs`）と m6／m7／m8 の試験を回し、`m9/live.js` で空から撮る（空にカメラを置くには、`update` でカメラを置き直す差し込みを `code` に書く＝`spawn` の y では浮かない）
    - **⑧ 洞窟の口・地底湖・地下の川・嶽窟**（2026-12-21 に作った）：口の上と両脇の岩の肩は `cave.js` の `skinMouth`（岩の面と同じ形に足す）。地底湖「冥湖」は `cave-plan.js` の `LAKE`（底の形・壁ぎわの浜・岸の外は水面より上）、
      地下の川「冥川」は `RIVER`（通り道 mid の床に溝。水面は床より 0.35 m 下で下るだけ）。水は `pondAt`（湖と川）、水面は `cave.js`（湖は 1 m の升目・川は帯。材質は `water.js` の `pondMaterial`・`caveRiverMaterial`）。
      大空洞の真ん中が湖なので、bot の洞窟の道順は岸の輪（`shoreRing`。道順だけに使う）を回る。**湖・川・洞窟の形を変えたら**、作業用の場所の `m10/laketest.mjs`（計算だけ）と `m6/cavecheck.mjs`・`routetest.mjs` を回す。
      中嶽の東の崖の抜け穴「嶽窟」は `cave-plan.js` の `GAKU` と NODES の K1・KC・K2・KD（置き直した後の地図で書く。地下の洞窟とはつながらない＝升目は 1 層なので、地下の通り道の上に重ねない）。
      道順は出発と同じつながりの組の中で選ぶ（`compOf`）。直したら作業用の場所の `m11/gakutest.mjs`（計算だけ）
    - **⑨ 造獸所（廢營の地下 3 階の研究所）**（2026-12-21 に作った）：形・床・壁・名前の計算は `js/world/lab-plan.js`（`land.bunker.lab`。`bunker-plan.js` が作る。`LAB` に部屋・扉・窓・巨槽・水門の台。
      地下壕の通路の扉は `vest.door`＝返す `vest` は箱なので、設定の値は箱にも入れる。2026-12-21：入れ忘れて地下壕の通路の壁が一部消えた）、形・家具・灯り（`bunker.js` の灯りの並びに足す）は `js/world/lab.js` の `buildLab`（`buildBunker` が呼ぶ）、
      透ける物・動く物（ガラス・液・画面・巨槽の濁りと光の筋・水門・警告灯・巨槽の影）と水門の台 `gate`（扉のボタン。石板と同じ custom の扉。子へは知らせ `labGate`）は `createLab`（`main.js` が呼ぶ）。
      巨槽の獸の模型は利用者が作る（繪の指示文は `docs/creature-models.md`。届くまでは CPU で曲げる影）。部屋の名前の知らせは `land.bunker.nameAt`。
      **造獸所を変えたら**、作業用の場所の `m12/labwalk.mjs`（計算だけ 34 項目）・`m12/labfurn.mjs`（家具を入れた後 17 項目）と `m7/bkwalk.mjs`・`bkfurn.mjs` を回し、`m9/live.js` で撮る（撮る所は `m12/views*.mjs` が書き出す）
    - **⑩ 地下のつながり**（2026-12-21 に作った）：新しい間と口（兵窟と營穴・冥祠・冥瀑と湖穴）と冥瀑の滝 `FALL` は `cave-plan.js` の ⑩ の所（通り道は一番最後に足す＝前の通り道の形が変わらない。新しい通り道は `link: true`）、
      中の建造物は `js/world/cave-works.js`（村の入れ物。`castle.js` が呼ぶ。灯りは地下壕の灯りの並び `cave: true`、火は `spirit-fire.js` の `deep: true`＝昼も夜の明るさ）。冥瀑の滝は `landform.js` が滝の並びに足す（`dim` で暗く・音は地上で鳴らさない `below`）。
      **前からある洞窟の結晶・鍾乳石は、`cave.js` の乱数 `rnd` の使う数を変えない**（新しい通り道は `rndL`。水に入って置けない結晶も `ghost` で同じ数だけ使う）。殻の「口の前は外」は口ごとの `behind`・`behindW`（營穴だけ 2.5 m・4 m。8 m・7 m だと兵窟の壁に穴。口のそばに間を置いたら、作業用の場所の `m14/mouthscan.mjs` で「口の面」の点が口の面の上だけか数える）。
      **洞窟の形・口・中の物を変えたら**、作業用の場所の `m13/linktest.mjs`・`m14/worksroute.mjs`（建造物が道順をふさがない）・`m14/cavemesh.mjs` → `vertcmp5.mjs`（main の殻の頂点と比べる。`--import ./stub2.mjs`）と m6／m10／m11／m12／m7 の試験を回す
  - **三階：天渠と望樓**（2026-12-19。利用者の指示「3 階の層である建造物を、橋などで、地上の森以外の高いものを作りましょう」。形・名前は Claude の案）：森の上 25 m を渡る古い石の水道橋「天渠」・螺旋の段で上る塔「望樓」3 つ・川の上の崩れた所の吊り橋「懸橋」。配置は `js/world/heights-plan.js`（今の種 20261031 の時だけ）、形・床・当たり判定・視線は `js/world/heights.js`（`castle.js` が呼ぶ。村と同じ入れ物＝描画命令は増えない）。木・小物・草・電柱が避ける所は `plan.heights` の `clear`・`inTower`・`footAt`。人は止めるが矢・奇跡は通す円は `obstacles.add` の `air`、矢・奇跡が当たるかは `obstacles.blocksShot`。bot は塔を上らない（❓）。落ちた時の傷（2026-12-19。4 m まで無し・20 m で体力全部・深い水は無し）は `combat.js` の `fallHurt`（数は `data.js` の `FALL.hurt`。確かめは作業用の場所の `fall/falltest.mjs`）。直したら、作業用の場所の `l3/walktest.mjs`（計算だけ。上る・渡る・落ちない・くぐる・矢・視線）と `l3shot.js`（本物のページで撮る）を回す
- **クリーチャーとボス**（2026-12-04）：利用者の案と Claude の案は `docs/DESIGN.md` の「クリーチャーとボス（案）」。
  模型は、利用者が ChatGPT で作った絵をそのまま Tripo に上げて作る（Tripo の指示文は要らない。利用者の指示）
  - **クリーチャー①・村人の成れの果て**（2026-12-04。利用者が決めた：農民は鍬・教導師は本・奴隷は小さい子供で猫背・足に鎖の重り／見た目だけが違うことは無しにする／仕組みを先に作る）：
    耕屍・誦屍・鎖童（名前・数・動きは Claude の案。`docs/DESIGN.md` の「クリーチャー①」）。記録は英雄と同じ形で `creature` が付き、`match.creatures` と
    `match.bodies`（英雄＋クリーチャー）に入る。**戦いの計算・bot の目・捕捉・マルチの送る形は `bodies`、順位・報酬・観戦は `fighters`（英雄だけ）**。
    出す・消す・刻ごとの数・狂信は `js/game/creatures.js`、考えは `js/game/creature-ai.js`、攻撃は `combat.js` の `creatureAttack`（claw）・`creatureChant`（chant）、
    数は `data.js` の `CREATURES`・`CREATURE_WAVES`・`CREATURE_RULES`。入れ物は使い回す（`wake` が中身を全部入れ替える。入れ物そのものは同じ物）。
    見た目（2026-12-04 に利用者の模型へ差し替えた）：体は `assets/creatures/`（`tools/characters/build_creature.py` が `creatures.json` の設定で作る。Meshy の骨は英雄と同じ骨の名前に直し、
    動きは耕屍の模型に入った Meshy の動き＋英雄の被弾・よろめきを骨ごとに移し、足を地面へそろえる。作り直したら、作業用の場所の `footz.py` で動きごとの足の高さを測る）。持つ道具（鍬・本）は `weapons.js` の `MODEL_FILES`、鎖童の鎖と鉄球は `js/render/ball-chain.js`
    （`tools/make_ball_chain.py`）。どの模型・道具・点かは `data.js` の `CREATURES` の `look`、動きの名前は `attack.clip`・`chant.clip`。作るのは `match-session.js` の `creatureView`。
    **クリーチャーを足すときは** `CREATURES`（`look`・背刺を取れるかの `backstab` も）・`CREATURE_WAVES`・`CREATURE_TYPES`（無いと入れ物が作られず森に出ない。2026-12-12 に處刑人で足し忘れた）・持つ道具の模型を `weapons.js` の `MODEL_FILES`（無いと道具が描かれない。2026-12-14 に黑叉の叉で足し忘れた）・`creature-ai.js` の `fight`・`creatures.js` の `candidate`（出る所）・音・ふりがな・`creatures.json` に足す。
    叢鬼は 2026-12-06、籠屍は 2026-12-07 に入れた（下）。斧屍（手斧）は 2026-12-05 に入れた（誦屍の召喚だけで出る。動きは `tools/characters/hatchet_moves.py`。確かめは作業用の場所の `hatchettest.mjs`）。
    確かめは作業用の場所の `creaturetest.mjs`（計算だけ 31 項目）と `creatureshot.js`（本物のページ）・`nettest_cr.js`（2 つのタブでマルチ。この機械は 1 秒に 1 回ほどしか描けないので、決まった秒ではなく出来事を待つ）。`?creatures=0` で出さない
- 大廳の背景は時代ごとにランダムで替わる予定（今は中世の城だけ）。時代を足すときは、広間の形・小物（`hall-room.js`・`hall-props.js`）を時代ごとに作り、
  曲は `music.js` の `HALL_MUSIC` に足す（曲は 8 小節を切り出して継ぎ目なく繰り返す。切り方は `assets/music/CREDITS.md` の大廳の行。切り出しは `tools/music/cut_hall_loop.py`＝
  速さが少しずつ変わる曲でも、測った小節の頭から切る）。中世の大廳の曲は、2026-11-22 に利用者の指示で、時代の曲の中世（題の曲と同じ曲）のサビ後半 8 小節に替えた
- **英雄の動きの完成（案）**（2026-12-28。利用者の指示「今の動きは仮。複数の敵を器用に相手する・自然な動き・攻撃ボタンだけで近い敵へ・狙う遠距離は捕捉が要る・機動力に応じた攻撃」）：
  Claude の案（寄せ・踏み込み・段ごとに選び直す・後ろの敵・つなぎ・英雄ごとの機動力の表・4 回に分ける）を `docs/DESIGN.md` の「英雄の動きの完成（案）」に書いた。
  利用者が選んだ（2026-12-28）：狙う遠距離は捕捉していない時はまっすぐ飛ぶだけ・攻撃の間は選んだ敵へ少し向き直る・仕組みが先（① 共通の仕組み → ② 速い 3 人 → ③ 重い 3 人 → ④ 仕上げ）
  - **① 共通の仕組み**（2026-12-28 に作った）：寄せは `combat.js` の `assistPick`・`assistBegin`・`assistStep`（数は `data.js` の `ASSIST`。英雄ごとの reach・step・track）。攻撃の記録の `a.assist`（選んだ相手・踏み込む長さ）。
    捕捉した相手は `combat.control` の入力 `lockOn`（自分・子）、bot は `assist`（寄せだけ。bot の弓・奇跡の狙いは前と同じ＝`f.human` で分ける）。狙う遠距離は `lockShot`・`shotPoint`、つなぎは `cancelable`、手応えは `f._stop` と出来事 `hitStop`（`character-view.js` の `hitStop`）。
    寄せで体が回った分は見る向きも付いていく（`controller.js` の `assistOwe`。三人称は 1 秒に 360° まで）。踏み込みは `match-session.js` の `assistLunge` で操作側へ写す。訓練場の「群」は `TRAINING.crowd`・`setCrowd`（入れ物 slot 'crowd'）。
    確かめは作業用の場所の `m21/assisttest.mjs`（計算だけ 29 項目）と `m21/assistlive.js`（本物のページの訓練場。CHAR・VIEW）。**英雄の近接の攻撃を足す・変える時は、assisttest を回す**
  - **② 速い 3 人の動き**（2026-12-28。作って、動作監督の画面で見てもらっている所。まだゲームに入れていない）：`tools/characters/shiden_moves.py`（紫電劍聖 dw2_）・`hayate_moves.py`（天翔弓聖 dg2_・bw_bash）・
    `seisai_moves.py`（天啓聖者 mc2_・cl_back・cl_ring）。腰 → 胸 → 腕 → 武器の遅れは `ik_rig.py` の `sample_whip`、足を上げて運ぶのは `step_foot`、左右に映すのは `mirror_keys`。
    新しい動きは新しい名前で作り、前の動きは消さない。形を素早く見るのは作業用の場所の `m22/quick.py`（ゲームの GLB にその場で動きを作って Blender で撮る。`SAVE=` で新しい動きだけ書き出し、`MEASURE=` で刃の通る時刻を測る）、
    動作監督の画面へ入れるのは `m22/merge/merge.mjs`（ゲームの GLB に新しい動きだけを骨の名前で足す）。見てもらって直した後に、build_character.py から呼んでゲームに入れる
  - **戰い方の作り直し（案）**（2026-12-28 の 2 回目。利用者の指示「飛びかかるように一体ずつ仕留める」「刻ごとの強化は無くし、最初から全部の技」「ちがう種類を 1 回挟むと 1 段飛ばす」「英雄ごとのコンボ」「特殊 4 つ・特式 4 つ」「ジャストガード・ジャスト回避」「背刺は特殊攻撃だけ」「致命の字は出さない」）：
    Claude の案（6 人の通常 5・強 3・副 3・特殊 4・特式 4・コンボ 4 つ・共通の仕組み・8 回に分ける）を `docs/DESIGN.md` の「英雄の戰い方の作り直し（案）」と claude.ai の Artifact「英雄の戰い方の作り直し（案）」に書いた。
    利用者が選んだ（2026-12-28）：特殊は 1 ボタン＋スティックの向き・通常／強／副は 3 つのボタン・楯の無い英雄も武器で防禦・仕組みが先（1 回目に共通の仕組み → 2 回目から 1 人ずつ、蒼溟聖騎から）。技の名前・形・数は Claude の案のまま ❓
    ② の動き（上）は、この案の合う所に使い回す
    - **1 回目：共通の仕組み**（2026-12-28 の 2 回目に作った。版 2026-12-28.3。`docs/DESIGN.md` の「1 回目：共通の仕組みを作った」）：技の表は `js/game/kits.js`（`KITS`）、段の数え方は `js/game/chains.js`、技を出す・飛びかかる（行動 `leap`）・特殊・背刺は `js/game/hero-moves.js`（`combat.js` の `control` が呼ぶ。段の覚え `f._chain` は親だけ）。
      ボタンは攻擊・強擊（`btn-heavy`。PC は I）・副（`btn-shield`。U）・防禦（`btn-left`。K。英雄の全員）・特殊（`btn-ctrl`。B。スティックの向きで 4 つ）。刻の報酬の札は無くした（纏と操は初めから）。
      今は前の動きを仮に使い、特殊・特式の半分は名前だけ（`kind: 'planned'`＝押すと「まだ無い」）。2 回目から 1 人ずつ、`KITS` の `clip` を新しい動きに替え、`planned` の技を作る（蒼溟聖騎から）。
      **技・段・コンボを変えたら**、作業用の場所の `m24/kittest.mjs`（37 項目）・`m24/chaintest.mjs`（37 項目）・`m24/assisttest2.mjs` を回す。ボタンを動かしたら `m24/hud/hudlab.js`（3D を読まずに 1024・1180 px で撮って重なりを数える）
    - **技の案が決まった**（2026-12-29。利用者「この案で行きましょう」。`docs/DESIGN.md` の「技の案が決まった」）：特殊の向きは全員同じ（倒さない＝属性の力・**前＝致命**・後ろ＝守る／離れる・横＝遠くへ／動き回る）。
      雷步は後ろへ退いて元の所に雷（`controls.js`）・天翔弓聖の特式は龍卷・凌雲・天啓聖者の特殊の待ち時間は 20 秒。教練「特殊」の手順は、向きの並びから技の名前を引く（`tutorial.js` の `fatalSlot`・`otherSlot`）
    - **回る技の決まり**（2026-12-29。利用者の指示「ゆっくり回って攻撃するとダサい」）：その場で回る時は**回る瞬間だけ速く**（溜め → 0.15〜0.25 秒で 1 回転 → 止め）、
      または**跳んで前へ進みながら、体を斜めに傾けて回って切り刻む**。ゆっくり回る動きは作らない。当たりは刃が速く通る時刻に置く
    - **2 回目：蒼溟聖騎**（2026-12-29。版 2026-12-29.2 でゲームに入れた）：動きは `tools/characters/soumei_moves.py`（sh2_。飛びかかる構え・通常 5・強 3・副 3）。
      `build_character.py` が `characters.json` の `"moves2"` を呼んで模型に焼き込む（**次の英雄も同じ形で足す**＝紫電劍聖なら `"moves2": "shiden_moves"`。作り直したら作業用の場所の `animdiff.mjs` で前の動きが変わっていないか見る）。
      動きの中で跳ぶ技は技の表の `jump`（踏み切り・着地・高さ・頂の所。`hero-moves.js` の `jumpStep`。水玉・楯落）。形を見るのは作業用の場所の `m22/quick.py`、動作監督の画面へは `m22/merge/merge.mjs` → base64 の json。
      **跳ぶ技・技の表を変えたら**、作業用の場所の `m25/jumptest.mjs` も回す。本物のページは `m25/jumplive.js`（訓練場で技を出して高さ・当たりを測る）と `m25/sideshot.js`（横から撮る。`app.timeScale` でゆっくりにし、決まった時刻で止めて撮る）
    - **3 回目：蒼溟聖騎の特殊・特式の動き**（2026-12-29。作って、動作監督の画面で見てもらっている所。まだゲームに入れていない）：水鞭 `sh2_whip`・潜潮と深淵潜 `sh2_dive_in` → `sh2_dive_out`・水鏡 `sh2_mirror`・奔流 `sh2_surf`・
      水龍鞭 `sh2_dragon`・天水鏡 `sh2_sphere_in` → `sh2_sphere_hold` → `sh2_sphere_out`・大海流 `sh2_tide`（`soumei_moves.py`）。動作監督の画面は、`lift` が負の動きで床より下を描かず水たまりを出す。
      見てもらって直した後に、模型へ焼き込み、`KITS.shield` の `sp`・`ex` の `planned` を作る
    - **4 回目：蒼溟聖騎の特殊・特式をゲームへ**（2026-12-29。版 2026-12-29.3。利用者の「次行きましょう」。`docs/DESIGN.md` の「4 回目：蒼溟聖騎の特殊・特式をゲームへ」）：
      体を運ぶ・沈む・はね返す技は `js/game/hero-arts.js`（行動 `kind: 'art'`・段 `a.phase`・段が替わると `a.seq` が増え、`character-view.js` が動きを流し直す。数は `kits.js` の `ARTS`。技の表の `art` で選ぶ）。
      沈んでいる人は `f.submerged`（傷・矢・寄せ・致命・新しい捕捉の外）、はね返すのは `combat.js` の `damage` の頭と `returnShot`（矢・飛ぶ奇跡）。見た目は `ult-hero-fx.js` の「蒼溟聖騎の特殊・特式」（知らせ `waterArt`）、音は `sfx.js` の `waterArt`。
      **次の英雄で体を運ぶ技を作る時も `ARTS` と `hero-arts.js` に足す**（攻撃の行動の種類 `art` は `ATTACK_KINDS` に入れた）。確かめは作業用の場所の `m26/arttest.mjs`（計算だけ 50 項目）と `m26/artshot.js`（訓練場で撮る。ONLY=技）
    - **5 回目：紫電劍聖の動き**（2026-12-29。作って、動作監督の画面で見てもらっている所。まだゲームに入れていない）：`tools/characters/shiden_moves.py` の `build`（sd2_。飛びかかる構え・通常 5・強 3・副 3（蹴り）・
      雷籠・投雷・霆投・稲妻から現れる。② の dw2_ は `build_dw2` に残した）。動作監督の画面へ入れる時は、作業用の場所の `m22/quick.py` の SAVE → `merge/merge.mjs`（`tools/` に写して回す＝@gltf-transform がそこにある）→ base64 の json。
      画面を手元で開いて確かめるのは `m22/artshot.cjs`（全部の人物の json がそろった写し `m22/arttest3/` を配る。視点の名前は front・right・persp など）
    - **6 回目：紫電劍聖をゲームへ**（2026-12-29。版 2026-12-29.4。利用者の「次行きましょう」。`docs/DESIGN.md` の「6 回目：紫電劍聖をゲームへ」）：sd2_ を模型に焼き込み（`"moves2": "shiden_moves"`）、`KITS.sword` を新しい動きに替えた。
      雷溜は相手を抜けて先まで突き抜ける（`jump.pass`・溜めるほど遠く `charge.far`）。雷籠・雷獄・投雷・霆投・千雷步・迅雷背・紫電背は `hero-arts.js`（知らせ `thunderArt`）。稲妻で跳ぶ間は `f.boltForm`（技の間は `combat.js` が消さない）、投げた剣は `f.bladeOut`（`character-view.js` が手の剣を隠す）。
      見た目は `ult-hero-fx.js` の「紫電劍聖の特殊・特式」、音は `sfx.js` の boltCage・bladeThrow。確かめは作業用の場所の `m27/swordtest.mjs`（計算だけ 53 項目）と `m27/swordshot.js`（訓練場で撮る。ONLY=技）
    - **7 回目：巖嶽槍王の動き**（2026-12-29。作って、動作監督の画面で見てもらっている所。まだゲームに入れていない）：`tools/characters/gangaku_moves.py`（gk2_。斧槍を両手で持つ＝右手は持ち手の点・左手は 0.5 m 穂先の側。
      斧の刃の向きは `fix_axe`、両手が届く所へ持つ所を動かすのは `reach_fit`。通常 5・強 3・副 3・飛びかかりの構え・特殊と特式 8 本）。左手が柄から離れていないかは、作業用の場所の `m28/gripcheck.py`（Blender。動きごとに一番離れたフレーム）。
      斧槍は柄のまわりに 180° 回して持つ（`MOUNT = 180`。2026-12-30：利用者の指示「上下逆」で直した）
    - **8 回目：巖嶽槍王をゲームへ**（2026-12-30。版 2026-12-30.1。利用者の「次行きましょう」。`docs/DESIGN.md` の「8 回目：巖嶽槍王をゲームへ」）：gk2_ を模型に焼き込み（`"moves2": "gangaku_moves"`）、`KITS.polearm` を新しい動きに替えた。
      ゲームでも斧槍の模型を持ち手の点で握り、柄のまわりに 180° 回して持つ（`character-view.js` の `showWeapon`。0.55 m ずらすのは模型の無い仮の槍だけ）。当たる向きを体の向きから回すのは技の表の `face`（石突の後ろ突き）、地穿・千岩の岩の槍の知らせは `fx.spikes`。
      地走・越背・越嶽背・投槍・大地割・岩城・岩槍雨は `hero-arts.js`（知らせ `earthArt`）。投げた斧槍は `f.bladeOut`、岩城の壁の輪は `controls.js` の `fortRing`（岩壁と同じ `raiseWall`）。
      見た目は `ult-hero-fx.js` の「巖嶽槍王の特殊・特式」（飛ぶ斧槍は `createWeaponModel('spear')`・鎖の根もとは `character-view.js` の `handPos`）、音は `sfx.js` の earthCrack・spearThrow・chainPull・quakeSlam。確かめは作業用の場所の `m30/speartest.mjs`（計算だけ 60 項目）と `m30/spearshot.js`（訓練場で撮る。ONLY=技）
    - **9 回目：紅焔鎚王の動き**（2026-12-30。動作監督の画面で見てもらい、10 回目でゲームに入れた）：`tools/characters/kouen_moves.py`（ko2_。戰鎚を両手で持つ＝右手は持ち手の点・左手は 0.3 m 柄頭の側。
      鎚の面（灼天の +X の四角い面）はこぶしの甲の側を向くので、叩きつけは柄を寝かせて肘を張る `slam` と、振り下ろす途中の `down` で面を下へ向ける。面の向きは技ごとの `face` と `fix_face`）。
      面が進む向きを向いて当たるかは作業用の場所の `m31/facecheck.py`（SUM=1 で動きごとの平均）、左手が柄から離れていないかは `m28/gripcheck.py`
    - **10 回目：紅焔鎚王をゲームへ**（2026-12-30。版 2026-12-30.2。利用者の「次行きましょう」。`docs/DESIGN.md` の「10 回目：紅焔鎚王をゲームへ」）：ko2_ を模型に焼き込み（`"moves2": "kouen_moves"`）、`KITS.blunt` を新しい動きに替えた（灼天の持つ所は前と同じ＝持ち方は変えていない）。
      技の炎は技の表の `fx.flames`（見た目だけの知らせ）。焦背・灼背は越背と同じ流れ（`ARTS.crush`・知らせ `ARTS.crush.ev`）。咆焔・炎走・焔獄走・大爆炎・天焔は `hero-arts.js`（知らせ `fireArt`）。
      咆焔の炎の中の矢は `heroArts.burns`（`combat.js` の `stepProjectile`）、焔獄走の炎の壁は `heroArts.step`（`combat.js` の update が毎フレーム呼ぶ）。地面の火は前からある `kindle`。
      見た目は `ult-hero-fx.js` の「紅焔鎚王の特殊・特式」（天焔の炎の柱は紅蓮崩天と同じ筒）、炎の壁と技の一瞬の炎（`flare`。火の粉だけだと明るい地面で金色の粒に見えた）は `miracle-fx.js` の炎の舌（地面の火と同じ 1 つの形）。音は `sfx.js` の fireRoar・fireDash。
      確かめは作業用の場所の `m32/hammertest.mjs`（計算だけ 57 項目）と `m32/hammershot.js`（訓練場で撮る。ONLY=技）
    - **11 回目：天翔弓聖の動き**（2026-12-30。動作監督の画面で見てもらい、12 回目でゲームに入れた）：`tools/characters/hayate_moves.py` の `build`（ts2_。② の dg2_ は `build_dg2` に残した）。
      短劍の技は右手・弓の技は左手。技の途中で持ち替える時刻は `SWAP`（動作監督の画面も同じ表で武器を替える）。宙返りは `flip_pose`（脚・腕を体と一緒に回す）、宙の間は足を地面へ合わせない（`make` の `air`）。
      作業用の場所の `m22/quick.py` は、弓をゲームと同じ向き（BOW_HOLD を骨の向きに直した物）で `socket_bow` に付ける。撮った絵を並べるのは `m33/tile.py`、動作監督の画面へは `m33/tools/mkart.py`
    - **12 回目：天翔弓聖をゲームへ**（2026-12-30。版 2026-12-30.3。利用者の「次に行きましょう」。`docs/DESIGN.md` の「12 回目：天翔弓聖をゲームへ」）：ts2_ を模型に焼き込み（`"moves2": "hayate_moves"`）、`KITS.archer` を新しい動きに替えた。
      引絞は前の弓を引く仕組みのまま、動きを技の表の `draw`（in・hold・out）に替えた（`character-view.js` の `drawClip`）。技の途中の持ち替えは技の表の `swap`、宙で射る矢は `fx.down`（体の高さ `f.lift` から斜め下へ）、跳ぶ高さの折れ線は `jump.lift`・下がる道のりは `jump.back`。
      鷹眼・天眼・影矢・影連矢・風翔・龍卷・凌雲は `hero-arts.js`（知らせ `windArt`）。風になって移る間は `f.windForm`（傷を受けない・体を隠す）、2 m より高い間は `f.aloft`（近接が届かない）、天眼の傷 1.2 倍は `f.keenEye`。
      龍卷は `heroArts.step` が吸い込み・打ち上げ、矢と奇跡をそらすのは `heroArts.twisterAt`（`combat.js` の旋風と同じ所）。見た目は `ult-hero-fx.js` の「天翔弓聖の特殊・特式」、音は `sfx.js` の windShot・windDash・windRise・twister・hawkEye。
      確かめは作業用の場所の `m34/bowtest.mjs`（計算だけ 61 項目）と `m34/bowshot.js`（訓練場で撮る。ONLY=技）
    - **13 回目：天啓聖者の動き**（2026-12-31。動作監督の画面で見てもらい、14 回目でゲームに入れた）：`tools/characters/seisai_moves.py` の `build`（tk2_。② の mc2_・cl_back・cl_ring は `build_mc2` に残した）。
      右手に鎚矛、左の拳に護符の鎖。宙返りは天翔弓聖の `flip_pose`（`hayate_moves.py`）を使い、1 回転した後の姿は `p360`（数を続けて、つなぎで逆に回らない）。膝の向きを書いていない姿は `with_knees` で足す。
      動作監督の画面は、tk2_ の間だけ護符を左の拳（socket_L2）から真下へ下げる（`placeTalisman`）。画面へ入れるのは作業用の場所の `m35/tools/mkart.py`
    - **14 回目：天啓聖者をゲームへ**（2026-12-31。版 2026-12-31.1。利用者の「次行きましょう」。`docs/DESIGN.md` の「14 回目：天啓聖者をゲームへ」）：tk2_ を模型に焼き込み（`"moves2": "seisai_moves"`）、`KITS.cleric` と奇跡（`MIRACLES` の clip・time）を新しい動きに替えた。
      技の光は技の表の `fx.light`（見た目だけの知らせ `holyArt` の art 'light'）。斷罪・大斷罪は `hero-arts.js` の `judge`（光の鎖 → 捕らえる `pin` → 弧を描いて背後へ → 背刺か光で打つ。数は `ARTS.judge`・`judge2`）。
      聖火彈の後ろへ跳ぶのは `MIRACLES.fireball.hop`（`combat.js` の `miracleHop`。体を運ぶ間は `match-session.js` の `combatDriven` が計算の位置を写す）。護符は tk2_ の技の間も左の拳へ移す（`placeTalisman`）。
      見た目は `ult-hero-fx.js` の「天啓聖者の技・特殊・特式」（光の鎖の根もとは `character-view.js` の `fistPos`）、音は `sfx.js` の holyChain・holyBind・holyBell。確かめは作業用の場所の `m36/clerictest.mjs`（計算だけ 53 項目）と `m36/clericshot.js`（訓練場で撮る。ONLY=技）
- **英雄の名前と専用の武器**（2026-12-01。利用者が選んだ）：蒼溟聖騎（前の楯劍騎士）・紫電劍聖（劍騎士）・巖嶽槍王（長柄騎士）・紅焔鎚王（打擊騎士）・天翔弓聖（弓兵）・天啓聖者（祓魔僧）。
  中の名前（shield・sword…）と、注釈・文書の古い所の名前は前のまま（読み替える）。武器は選ばず英雄ごとに 1 つ（`LOADOUTS`・名前は `HERO_ARMS`）：
  片手劍「蒼牙」と中楯「溟淵」・雙劍「霹靂」・斧槍「穿嶽」（新しい模型まで槍の形。中は spear）・戰鎚「灼天」・長弓「天穹」と短劍「疾風」・鎚矛「聖裁」と護符「聖印」。
  英雄と専用の武器の 3D は、利用者が Tripo で作り直した（利用者の指示「明らかに英雄感がある、普通の存在ではない見た目」。2026-12-02 に 6 人とも済み）。使わなくなった武器・動きは消さずに残している
  - 新しい模型（2026-12-01 に蒼溟聖騎・紫電劍聖・巖嶽槍王、2026-12-02 に紅焔鎚王・天翔弓聖・天啓聖者。6 人とも利用者が Tripo で作った）：体は `source_models/characters/*_hero.glb` を
    `build_character.py` で作り直した（骨の名前が前と同じなので、動きはそのまま移る）。**マント・武器は体と別に作る**（利用者の指示）。
    武器は `tools/decimate_weapon.py`（Blender。元の模型は 4 万三角形、ゲーム用はさらに 3000 へ。目標は 3 つ目の引数）→ `process_weapons.mjs`（楯の表裏が逆なら `flipFront`、凹凸・金属感の画像を小さくするなら `aux`）。
    マントは `tools/characters/build_cape.py`（体に合わせて置き、骨の鎖を入れる。数は `characters.json` の `cape`）→ `assets/capes/`、
    揺らすのは `js/render/cape.js`（Verlet・体の筒の外へ押し出す・背骨 Spine02 に付ける。遠いマントは揺らさない）、出すのは `character-view.js` の `updateCape`
    （一人称の自分・隠れている間は出さない）。マントを付ける人物は `data.js` の `CHARACTERS` の `cape: true`。
    確かめは作業用の場所の `heroshot.js`（大廳で前・後ろ・横）と `capetest.js`（教練「基本」で立つ・走る・止まる・前転・攻撃。草を消して撮る・マントあり／なしの重さ）
    2026-12-26（利用者の指示「体を貫通していたり、グニャグニャになったり」）：体が左右に回った分の 8 割はマントも回す（`SIM.follow`。前かがみは回さない）・55° より開かない／横へ 32° まで（`swing`・`side`）・
    鋭く折れない（`bend`）。確かめは作業用の場所の `m16/capeshot.js`（訓練場で 6 人を走らせて撮り、`globalThis.__capeProbe` で体の中・抜ける・振れすぎ・折れを数える。`TAG=名前`）
    2026-12-27（利用者の指示「ひらりと躍動感」「ザ・マント」「紙くずのよう」）：骨は布の面（となりの鎖との並び）に沿って回す（`surfaceTurn`）・開きすぎは鎖ごと根もとで回して直す（`limitSwing`。点ごとに切り詰めると折れて紙くずになった）・
    横の鎖（±60° より外）は開きを小さく戻す力を強く（`sideFrom` など）・となりの鎖のずれへ寄せる（`sheet`）・胴の筒は休みの形の点より内へ押さない（付け根が胸の筒の中にあるため）・
    はためき（`flutter`）・空気で遅れる（`air`）。
    2026-12-27 の 2 回目（利用者の指示「長柄騎士のマントですが、小さいっぽくて羽織れておらずそれでクシャクシャ」）：元のマントが体より細いと、体の中の頂点が外へ押し出されて紙くずになる。
    `build_cape.py` の `fit`（m。体の外側からのすき間）を書くと、肩から腰までの体を囲むのに要る倍率を測って、奥行き（背中 ±45°）と横（50〜`fitArc`°）を別々に広げる（裾は `fitTaper` の割合まで戻す・腕は測らない）。
    巖嶽槍王は fit 0.03・bottom 0.2（模型を作り直した）。作り直したら、作業用の場所の `m19/look_cape.py`（Blender で休みの姿勢の体とマントを 4 方向から撮る。`CAPES=フォルダ`）で見る。
    腕の筒は、肩の点（鎖の根もとと 1 つ目＝`cape.js` の `SHOULDER`）を休みの形より内へ押さない（大きいマントは横の鎖の根もとが腕の筒の中に来て、肩の上へはね上がった）。
    どの鎖の何番目の点が振れすぎたかは、`__capeProbe` の `devBy`（`m16/capeshot.js` が出す）
    腰に巻く布（天翔弓聖・天啓聖者）は `characters.json` の `cape` に `"mount": "waist"`（腰の骨 Hip に付ける。体を一周する布は `"wrap": true`）。
    Tripo の弓には弦が無いので、`weapons.js` の `addBowString` が弦を張り、引く間は右手へ寄せる（弓の先は `weapons.json` の `tips` を `BOW_TIPS` に写す）。
    護符「聖印」は利用者の円い板に `tools/make_talisman.py` が鎖を付けた物（板は唱える間に光る）。ふだんは胸に下げ（背骨 Spine02 の入れ物。`character-view.js` の `CHEST`）、
    唱える間だけ左の拳へ光りながら移る（2026-12-04。利用者が「おすすめで」と選んだ。確かめは作業用の場所の `seiin.js`）。弓と腰の布の確かめは作業用の場所の `capetest2.js`（弓を引く・奇跡で光る）
- **英雄の属性と必殺技**（2026-11-25。利用者の指示「必殺技をもっとド派手に。各時代の英雄なので」。`docs/DESIGN.md` の「英雄の属性と必殺技」）：
  属性は楯劍騎士＝水・劍騎士＝雷・長柄騎士＝地・打擊騎士＝炎・弓兵＝風・祓魔僧＝聖（色と紋は `data.js` の `ELEMENT_KINDS`・`ULTIMATES`、紋の絵は `js/ui/crests.js`）。
  必殺技は 1 試合 1 回・延長戰（第 6 刻から。`ULTIMATE.overtime`）でもう 1 回・必殺技の間は無敵。必殺ボタン（前の技能ボタンの所。PC は G。`btn-ult`）。
  利用者が決めた 4 回：① 仕組みと演出の共通部品（2026-11-25 に作った）→ ② 6 人の必殺技（3 人ずつ。Blender で専用の動き）→ ③ 属性と状態異常（濡・重・崩・眩）・属性強化の纏・操 → ④ 従（クリーチャーを作ってから）。
  仕組みは `js/game/ultimate.js`（回数・出せるか）と `combat.js` の `startUlt`・`ultBurst`（1 回目は、どの英雄も仮の属性の衝撃波 `ULT_BURST`、動きも仮 `ULT_POSE`）。
  見た目は `js/render/ult-fx.js`（みんなの画面：渦・輪・半球・柱・属性ごとの粒・本物の光）と `js/render/ult-show.js`（自分の画面だけ：寄るカメラ・黒い帯・集中線・筆の帯と紋と名前・閃光・揺れ・ヒットストップ）。
  音は `sfx.js` の `ultCharge`・`ultBurst`。2 回目は、英雄ごとの技を `startUlt` から分け、`ultFx`・`ultShow` に英雄ごとの見た目を足す。技の姿は `ULTIMATES` の `desc`（長柄騎士・打擊騎士・祓魔僧は Claude の案。作る前に見てもらう）。
  確かめは作業用の場所の `ulttest.mjs`（計算だけ：回数・無敵・衝撃波・延長戰）と `ultshot.js`（教練「必殺」で撮る。CHAR・TOD・VIEW=third で替える。時間を 1/4 にして撮る）。
  一人称の寄るカメラは、閃光の裏で一度に切り替える（滑らせると兜の中が映る）
  - 2 回目の前半（2026-11-25）：楯劍騎士「大海嘯」・劍騎士「雷霆一閃」・弓兵「颶風一矢」を作った（利用者が決めた姿）。数は `data.js` の `ULT_SPECS`、
    中身は `js/game/ult-moves.js`（技の流れ）と `combat.js` の纏う物（`f.aura`：水の衣＝傷半分・ひるまない・矢と奇跡を弾く／雷の衣＝回避が遠く無敵・ときどき自分へ落雷。`updateAura`）。
    見た目は `js/render/ult-hero-fx.js`（水の竜巻・波・稲妻の姿と道・斬撃・落雷・大弓の風・嵐の大矢・壁の破片）、構図の並びは `ult-show.js` の英雄ごとの shots。
    嵐の大矢が家の壁に開ける大きな穴は `arrow-holes.js` の `bigHole`（壁の材質のシェーダーでその所を描かない `applyHoleClip`・縁の絵・`sight.addHole`・その階の当たり判定の円を off）。
    専用の動き（sh_ult・ls_flash・bw_ult）は `tools/characters/ult_moves.py`（build_character.py から呼ぶ）。雙劍は前の dw_ult を使う。
    確かめは作業用の場所の `ulttest2.mjs`（計算だけ 24 項目）と `ultshot.js`（TIMES=撮る時刻の並び・HOUSE=1 で弓兵の前に家を置く。ログの me で体の位置）。
    技で体を動かすときは試合の計算（f.x・f.z）で動かす。必殺技の間は `match-session.js` が計算の位置を操作側へ写す（回避と同じ。前は写さず、本物のページでだけ踏み込みが進まなかった）
  - 2 回目の後半（2026-11-26）：長柄騎士「千岩槍獄」・打擊騎士「紅蓮崩天」・祓魔僧「天門開闢」を作った（Claude の案を利用者が「次行きましょう」で進めた）。6 人とも英雄ごとの技になった
    （仮の `ULT_BURST`・`ULT_POSE` は、英雄ごとの技が無い時の予備として残した）。跳ぶ・浮く・打ち上げられる高さは見た目だけの `f.lift`（当たり判定は地面のまま。
    `character-view.js` が体を持ち上げ、`ult-show.js` のカメラが追う）。打ち上げは `combat.js` の `launch`、閉じ込めは `pin`（ひるみと同じで動けない）。
    纏う物は岩の鎧（`firm`＝水の衣と同じく傷半分・ひるまない・吹き飛ばない。槍を楯で受けた相手はよろめく＝`crush`）・紅蓮の衣（近接が楯を通る・`fireBurst`）・光輪（癒える・`auraReflect`）。
    動きは `ult_moves.py` の `sp_ult`・`mc_ult`/`wh_ult`/`lc_ult`（打擊騎士は武器ごと。`character-view.js` の `HERO_CLIP`）・`cl_gate`。確かめは作業用の場所の `ulttest3.mjs`（計算だけ 30 項目）
  - 3 回目の前半（2026-11-27。利用者が決めた）：新しい状態異常（濡・重・崩・眩）・組み合わせ（消火・感電・泥濘・煽火・不動・盲撃）・纏・刻の報酬。
    数は `data.js` の `ELEMENTS`（water・earth・wind・holy）・`AILMENTS`・`ENCHANT`・`ELEMENT_STEPS`。仕組みは `combat.js` の `afflict`（6 属性。発動は startWet・startHeavy・startBroken・startDazzle）・
    `elementHit`（感電・煽火）・`enchantHit`（纏）。残りの秒は `f.wet`・`f.heavy`・`f.broken`（眩は `f.blind`）。重の転ぶのは getup の動き（`a.time` 秒）、走れないのは `stance.js` の `canRun`。
    刻の報酬は `match.js` の `pickRewards`（屬性強化・變異強化・兵器強化。中身の無い札は `planned` で押せない＝`chooseReward` は選べる札へ）、札の画面は `hud.js` の `showReward`。
    祓魔僧は `createFighter` で全部の奇跡を覚える（教練は setup で 4 つ・3 つに戻す）。見た目は `ult-hero-fx.js` の「状態異常・纏」、音は `sfx.js` の ail*・enchant・combo*。
    確かめは作業用の場所の `ailtest.mjs`（計算だけ 23 項目）と `elemshot.js`（報酬の札・纏の粒・濡・重・崩を撮る。CHAR で人物）
  - 3 回目の後半（2026-11-28。利用者が「この案で」と選んだ）：操。刻の報酬で纏の次に選ぶと操ボタン（`btn-ctrl`。PC は B。攻擊の外の弧の左）。数は `data.js` の `CONTROL`、
    中身は `js/game/controls.js`（水鞭・雷步・岩壁・爆炎・旋風・待ち時間 `f.ctrl.cool`・旋風 `f.gale`・祓魔僧の聖化＝`miracleCdScale`・`holyMark`）。combat.js の動きは `kind: 'control'`
    （効く前に斬られると途切れて待ち時間は始まらない）。岩壁は `combat.walls` に `kind: 'rock'`・`solid`（自分の攻撃も止める・張った人が倒れても残る）で入れ、
    人を止める円（`obstacles.add` → 終わったら `off`）と `sight.addYawBox`（終わったら `off`）を足す。光壁の見た目・音は岩壁では出さない。
    動きは `tools/characters/ctrl_moves.py`（sh_whip・sp_wall・bw_gale。爆炎は今ある mc_c2・wh_cut3・lc_cut1、雷步は f.boltForm で体を隠す）。
    見た目は `ult-hero-fx.js` の「操」、音は `sfx.js` の whip・step・rockWall・blast・gale ほか。教練「操」は待ち時間 4 秒（`f.ctrlFree`）。
    確かめは作業用の場所の `ctrltest.mjs`（計算だけ 28 項目）と `ctrlshot.js`（教練「必殺」で操を覚えさせて撮る。CHAR・TIMES・DIST）
- 技能（スキル）：前の專用技能（反擊・奧義・強靱・剛力・鷹目・神怒。2026-11-10 に作った）は、2026-11-25 に利用者の指示（「今ある技は残しません」）で無くした（`skills.js`・`wrath-wave.js` を消した）。
  残した物：鷹の目の見え方（`heat-vision.js`。`f.hawkEye`）・貫く矢と矢の穴（`arrow-holes.js`・`PIERCE_ARROW`）・大技の動き（`ls_ult`・`dw_ult`・`cl_ult`）・砂煙（`ult-dust.js`）は 2 回目で使う。
  神怒で家・樽が壊れる仕組み（前の `js/world/destruction.js`）は、2026-11-13 に利用者の指示で消した。
  残り：共通技能（案は `docs/DESIGN.md` の「技能」）。刻の報酬は 2026-11-27 に屬性強化・變異強化・兵器強化の 3 枚になったので、共通技能の入れ方は作る時に決め直す
- 2026-11-13：視点を一人称・三人称で切り替えられるようにした（左上の目のボタン・設定の視點・V）。移動スティックでは向きが変わらず、
  見回す操作でだけ体の向きが変わる（全員共通）。大廳に「教練」（チュートリアル。`js/game/tutorial.js`・`js/ui/tutor-panel.js`）を足した。
  教練を足すときは `LESSONS` に置き方（setup）・手順（steps）・相手（bots）を書き、`LESSON_ORDER` に並べる。手順の数え方は `createTutorState`。
  大廳の教練は、人物・武器（`lobby.js` の pane `tchar`。戰鬥の人物と同じ物を 2 か所に出す）→ 教練の札（その人物でできる物だけ。`char` の決まった教練はその人物の時だけ出る）の順（2026-11-28。利用者の指示）。
  撮る時は大廳の `[data-go="tchar"]` → 人物 → `[data-pane="tchar"] .start` → `[data-lesson=…]`（作業用の場所の `tutshot.js`）
  鳶形楯・大楯は物理の攻撃を全部止める（通るのは貫く矢だけ。前は剛力と鷹目の貫く矢）
- 2026-11-14：家の外から隠れる・探す・壁越しの暗殺をできなくした。隠れている人の体はタンスの中・ベッドの下に描く。教練に暗殺・寢臺と暗殺・潛伏を足した。
  動き（攻撃・回避など）の間は移動スティックで動かない。走る・防禦を構えるとスタミナが減り続ける。
- マップを自然にする（2026-11-14。利用者が選んだ：盆地・川は泳げる・抜けられる洞窟 1 つ（中に分かれ道と行き止まり）・3 回に分ける）。
  1 回目（地形・山・川・谷・丘・水・泳ぐ）は作った（`js/world/landform.js`・`js/world/water.js`・`js/game/swim.js`。外周の柵 fence.js は利用者の了承で消した）。
  2 回目（村 3 つ・道・橋）も作った（`js/world/villages.js` が配置、`js/world/castle.js` が形。前の長方形の村は利用者の指示で無くした）。
  3 回目（洞窟・風穴）も作った。3 回とも済み。洞窟は 2026-11-15 に「地下の洞窟」に作り直した（下）。
  残り：泳ぐ専用の動きは無い（這う動きを水面に浮かべている。作るなら Blender が要る）。坂で足を地面に合わせる仕組みも無い（体を傾けるだけ）
- **地下の洞窟**（2026-11-15。`js/world/cave-plan.js` が配置と形、`js/world/cave.js` が見た目）：北西の風穴の口から地下へ。大空洞・広間・口 5 つ。
  形は 0.8 m の升目に焼き、見た目（殻）・床（`floors.js` の地面の下の層）・壁（`obstacles.js` の場）・bot の目（`sight.js` の openAt）が同じ升目を読む。
  通り道や広間を足す・動かすときは `cave-plan.js` の `NODES`・`PASSAGES`・`MOUTHS` を書き換える（上下に重ねない）。床の高さは `settle` が上の地面から決める。
  確かめ方（作業用の場所の計算だけの試験）：全部の通り道を歩けるか・壁を抜けないか・5 つの口から出入りできるか・bot の道順でたどり着けるか。
  口のまわりは、地面の網を抜いて細かい地面を作る（`cave-plan.js` の `holeAt`・`patchAt`。`terrain.js` はそこだけ計算の高さを使う）
  - 洞窟の仕上げ（2026-11-21。利用者が選んだ 4 回の 1 回目）：地上の物の当たり判定（高さの範囲なし）は、地面より 2.5 m 下にいる人に当てない（`obstacles.js` の `UNDER`）。
    口の手前 3 m は外の地面を洞窟の床まで下げる（`carve`）。口の岩の面は形から法線を計算し、ひさしとでこぼこ。口のまわりの岩は `mouthRocks`（props.js の `fixed`）。
    地下の地図は `minimap.js` の `buildCaveMap`（升目の壁からの距離から描く）。地上の地図の口の印は `drawMouth`（いつも同じ大きさ。2026-11-22。確かめは作業用の場所の `mouthmap.js`）。口を直したら、作業用の場所の `cavewalk_rocks.mjs`・`routetest_rocks.mjs`（岩の当たり判定を足した試験）と
    `caveshot.js`（口・中・地図を撮る）を回す。4 回とも済み（2026-11-22）
  - 天坑（2026-11-22。仕上げの 2 回目）：大空洞の天井の穴と、下の池。数と場所は `cave-plan.js` の `SKY`（穴・縦穴・池・天井の持ち上げ）。
    穴の上の足もとは大空洞の床（`layer`）、落ちるのは `js/game/fall.js`（プレイヤーと bot が同じ計算。泳いでいる人は落ちない）、池の水は `pondAt`
    （`terrain.js` の `waterAt` が川と合わせる。地上の地図は川だけの `riverAt`）。見た目（縦穴の壁・ふちの地面・池・光の筋）は `cave.js` の「天坑」。
    bot は穴に入らない（`resolve`）。木・草を避けるのは `skyArea`（村の配置を変えないよう `area` とは分けた）。
    確かめは作業用の場所の `skyfall.mjs`（落ちる・池・岸へ・bot・村の配置が前と同じか）と `skyshot.js`（地上・中から、昼と夜）
  - 教会の中と隠し扉・梯子（2026-11-22。仕上げの 3 回目）：中は `js/world/church.js`（landmarks.js の church から呼ぶ。教会の箱の前・後ろの面は、中への開口をふさがないよう外から見える所だけ）。
    扉は doors.js（両開きは pair・左右を映すのは flip）。隠し扉の縦穴は `cave-plan.js` の `CRYPT`（今の種の教会の場所を書いた。教会の側で、そろっているかを確かめる）、
    下の間 `CH` と地下道 `crypt`（PASSAGES の最後に足す＝前からある通り道の形を変えない）。梯子の操作は `controller.js` の `climb`（grabLadder）、ボタンは match-session.js の `ladderEnd`。
    梯子の動き（ladder_up・ladder_down・ladder_idle）は `body_moves.py` の `ladder_fn`。模型を作り直したら、作業用の場所の `animdiff.mjs` を tools/ の中へ写して回す
    （@gltf-transform は tools/node_modules にある）。確かめは作業用の場所の `laddertest.js`（石板を開ける→下りる→上る）・`churchshot.js`・`cryptcheck.mjs`
  - 井戸の広場と道路（2026-11-22。仕上げの 4 回目）：広場の縁の形は `villages.js` の `shapePlaza`（48 の向きの半径・道の入る所はまっすぐ＝`P.cuts`・`P.inside`・`P.edgeAt`）、
    形は `js/world/plaza.js`（石畳・縁石・井戸のまわりの敷石の輪。castle.js の村の乱数は前と同じ 18 回だけ使う）。アスファルトは `roadside.js` の 1（区間 runs・
    広場の縁でぴったり切る・分かれ道の丸い角 junctions・丸い端 caps・白線と中央線・補修の跡・格子蓋とマンホール・林道の轍）、白い杭は 3b。
    草を生やさない所は `villages.js` の `pavedAt`（舗装と広場）と `trackAt`（林道の轍）。確かめは作業用の場所の `plazacheck.mjs`（村の配置が前と同じ・縁が家にかからない）と
    `roadshot.js`（広場・道・分かれ道・林道を撮る）・`measure_road.js`（重さ）
- **2026-11-14 の大きな依頼（進行中）**。利用者が選んだ順番は「マップを全部先に」：
  ① マップ：洞窟の中から外が見える不具合・坂の上り下りの不自然さ・橋の不自然さ・**橋の所は川幅を広げて橋を長く**・川の中を見えづらく
     （ここまで 2026-11-14 に済み。PR #84）・**地下の大洞窟**（2026-11-15 に済み）・
     **村の家すべてに扉（ボタンで開け閉め）**（2026-11-15 に済み。`js/world/doors.js`。扉のボタン btn-door・PC は T）
  ② 試合の流れ（2026-11-15 に済み）：教練に「暗殺避け」（暗殺・迴避）を足す／教練をクリアしたら自動で待機画面へ戻る／教練中も設定から退出できる／
     開戰の前にマッチング画面（戻れる。bot は bot と書く）→ マップ紹介の映像 → 棺桶の中の視点から始まり、開けて出ると操作できる。
     利用者の追加の指示で、角燈（ランタン。點燈ボタン・PC は N）も足した
  ③ UI（2026-11-16 に済み）：攻撃ボタンなど画面の部品を本格的に作り直す（`docs/DESIGN.md` の「試合の画面の部品」）
  ④ 動き（2026-11-16 に済み）：横歩き・楯を構えた歩き・弓を構えた歩きが不自然（足が止まって浮く・前歩きのまま横へ滑る）のを直す
  詳しくは `docs/DESIGN.md` の「2026-11-14 の大きな依頼」
- **試合の始まり方**（2026-11-15。`js/main.js` の `stage`：lobby → intro → coffin → play）：開戰 → 索敵（`js/ui/matching.js`。相手の顔ぶれは
  `match-session.js` の `planRoster` で先に決める。今は全員 bot）→ マップの紹介（`js/render/intro.js`。映す所は `plans()` に足す。カメラは周りの山より低く）→
  棺桶（`js/render/coffin.js`）→ `session.begin()` で試合が動き出す。それまで `session.update` は呼ばない（staged）。教練と `?intro=0` はすぐ始まる。
  試合・教練から大廳へ戻るのは `js/core/resume.js` の `returnToHall()`（印を付けて読み込み直す。試合の後片付けの仕組みはまだ無い）。
  `player.update` に渡す入力は必ず `input.read()` の形にする（足りない項目があると向きが NaN になり、音の計算でエラーが出る。2026-11-15 に一度起きた）
- **捕捉（ロックオン）**（2026-11-24。利用者の指示）：右の「捕捉」ボタン（PC は Tab）。選ぶ・続ける・狙う所は `js/game/lockon.js`（数は `data.js` の `LOCK`）、
  体を向けるのは `controller.js` の `lockAim`（`updateLook` と `pitch`）、ボタン・照準（`#lockmark`）・外れる訳は `match-session.js` の「捕捉」。
  確かめは作業用の場所の `locktest.js`（教練・基本の案山子で、捕まえる・向き直る・付いていく・解除・遠い・家の壁越し・見失う）
- **コントローラー**（2026-12-03。利用者の指示：画面のボタンで風景が隠れるので、PS5 の DualSense で遊べるように。割り当ては利用者が決めた。Claude の案の分も 2026-12-04 に利用者が了承）：
  読むのは `js/input/gamepad.js`（Gamepad API。試合の中は `input.js` の `read()` の形に、選ぶ画面は十字キー・○・× で部品を押す）。コントローラーの間は body に `.pad` が付いて
  画面のボタンを隠し、右下の札（`js/ui/pad-hud.js`。隠したボタンから写す）だけを出す。**ボタン・操作を足すときは**、`gamepad.js` の割り当て・`pad-hud.js` の `ITEMS`・
  教練の文の書き換え（`tutor-panel.js` の `PAD_KEYS`）・`docs/DESIGN.md` と `README.md` の表にも足す。選ぶ画面を足すときは `gamepad.js` の `LAYERS`（と `PREFER`・`BACK`）に足す。
  確かめは作業用の場所の `padtest.js`（偽のコントローラーで、題の画面 → 大廳 → 開戰 → 試合の各ボタン）。本物の iPad と DualSense では、まだ確かめていない
  - **割り当てを替える**（2026-12-03。利用者の指示）：設定の札「操縱器」で操作ごとにボタンを替え、この端末に保存（`js/input/pad-map.js` が一覧・初めの割り当て `DEFAULT_MAP`・入れ替え・保存、
    `js/ui/pad-remap.js` が欄と押したボタンを拾う画面）。`gamepad.js` の試合の操作は割り当てを読む（決まったボタンを書かない）。**操作を足すときは** `pad-map.js` の `ACTIONS` と
    `DEFAULT_MAP`、`gamepad.js` の `fire` にも足す。オプション・スティック・選ぶ画面の ○ × 十字キーは替えない。確かめは作業用の場所の `padmaptest.js`（偽のコントローラー・32 項目）
- **設定と名乘**（2026-12-03。利用者の指示）：試驗用の欄（進刻・斃傀儡・自斃・刻之長）は利用者の指示で無くした（確かめは URL の `?debug=1`・`?phase=秒`）。
  進刻だけは 2026-12-26 に利用者の指示「フェーズを飛ばすことが出来る設定を復活」で戻した（獨戰と親の試合だけ。`settings.js` の `onSkip`・`setInMatch(v, { skip })`）。
  設定は画面全部を使い、札「基本」「操縱器」で分ける（`js/ui/settings.js`）。名前は初めて「入」を押した時に決めてもらい（`js/ui/namer.js`。決めるまで大廳に入らない）、
  この端末に保存（`js/core/profile.js`）。設定の「改名」でいつでも替えられる。マルチの名簿と試合の顔ぶれに使う（自分の画面では「汝」）。ほかの人から届いた名前は `cleanName` で整えてから使う。
  試験で題の画面から大廳へ進むときは、名乘の画面に名前を入れて「決定」を押す（作業用の場所の `lib.js` の `toHall`）。設定の画面だけを撮るときは作業用の場所の `setlab.js`
- **マルチプレイ（土台）**（2026-12-03。利用者が「おすすめで」と選んだ：合言葉で集まる・空きは bot・親の iPad が試合を計算し、子は操作を送って結果を受け取る・
  あとで Cloudflare の無料の枠で中継）。この回は通信なしの土台：`?net=host` / `?net=join` と `?room=` で、同じブラウザーの 2 つのタブを BroadcastChannel でつなぐ（`js/net/`）。
  子の歩く・走る・泳ぐ・落ちるは子の iPad が計算して位置を送る（手元ですぐ動く）。攻擊などのボタンは親が `combat.control` に通す。回避・必殺技・押される間などは
  親の計算の位置に合わせる（`match-session.js` の `combatDriven`）。親は 1 秒に 20 回、様子（`net/wire.js` の形）と出来事を送り、子は出来事を `combat.replay` などで流し直す
  （音・光・知らせの部品はそのまま動く）。**試合の計算に新しい出来事・記録を足すときは**：出来事は `emit` を通す（子へも届く）・その iPad だけの覚えは `_` で始める（送らない）・
  `isPlayer` は「この iPad の自分」だけ、人が動かすかは `human`（bot の狙い・必殺技の向きなど）。子では `match.update`・`combat.update`・bot は動かない。
  確かめは作業用の場所の `nettest.js`（2 つのタブ：集まる・歩く・斬る・回避・送る量）と `wiretest.mjs`（送る形の計算だけ）。
  2026-12-04：名乘の版（12-03）で、子が試合に入れなくなっていた（`net-host.js` の送る顔ぶれの項目が注釈の中に入った）。**名前・顔ぶれ・試合の始まりを変えたら `nettest.js` も回す**。
  まだ無い物：子の隠れる／探す／壁裏／梯子・抜けた人を bot に替える（名前は 2026-12-03 に名乘で入った）
  - **別々の iPad をつなぐ中継**（2026-12-13。利用者が選んだ：Cloudflare の中継）：中継は `server/relay/`（Workers と Durable Objects。合言葉ごとに 1 つの部屋が WebSocket を持って配る・中身は見ない）。
    道は `net/transport.js` の relay（場所は `RELAY_URL`。空ならタブどうし。切れたらつなぎ直す・様子と操作は溜めない）。親か子かと合言葉は大廳の戰鬥の「相手」（`js/ui/net-pick.js`。獨戰・開座・赴座）→ `loadout.net`。
    置くのは利用者の Cloudflare のアカウント（鍵は request_credential で api.cloudflare.com に。会話に貼らせない）。手順は `README.md` の「マルチの中継を置く」。
    確かめは `server/relay/test.mjs`（`npm run dev` の手元の中継で 15 項目）と、作業用の場所の `nettest_relay.js`（別々の 2 つのブラウザーを手元の中継でつなぎ、相手の画面から試合まで）。
    中継の中身・送る形を変えたら、両方を回す
  - **公開の中継に替えた**（2026-12-13。利用者が選んだ：Cloudflare の鍵が通らず「そちらで完結できませんか」。`docs/DESIGN.md` の「公開の中継（MQTT）に替えた」）：
    ふだんは `transport.js` の mqtt（MQTT の公開サーバー `PUBLIC_BROKERS`＝Eclipse（443 番。学校の Wi-Fi で通りやすいように主にした）→ EMQX → HiveMQ。アカウント・鍵は要らない）。`RELAY_URL` を書けば Cloudflare の中継に戻る（`server/relay/` は残している）。
    つなぎ直し・溜める・間引く・合図は `socketTransport` で共通。試合の始まりは、子から返事が来るまで送り直す（`net-host.js` の `sendStart`）。
    **この作業の機械からは公開の中継へつなげない**（WebSocket と 443 より外の番号が通らない）。確かめは手元の mosquitto（`apt-get install mosquitto`・`listener 9001`＋`protocol websockets`）で、
    作業用の場所の `mqtt/transporttest.mjs`（計算だけ 26 項目）・`nettest_mqtt.js`（`?relay=ws://127.0.0.1:9001/mqtt` で別々の 2 つのブラウザー）。
    2026-12-19：前の同じブラウザーの 2 つのタブの試験（`nettest_hs3.js` など。URL が `?net=` だけで `relay=local` が無い）は、親が最初の幕で 40 分止まった。マルチを確かめる時は `nettest_mqtt.js` を使う
    （mosquitto は作業用の場所の `mqtt/m1.conf` で立てる）。Cloudflare の道は `mqtt/relayclient.mjs`
- **太陽・月のさえぎり**（2026-11-22。利用者の指示：全ての時間帯で、建物や障害物越しに太陽が見えないように）：まぶしさ（`sun-glare.js`）と太陽・月の円盤（`sky-lights.js`）は、
  `sun-glare.js` の `createSkyOcclusion`（地面の起伏・`game/sight.js` の視線をさえぎる物・木の葉）で隠す。新しい建物や大きな物を足すときは、`sight` にも登録する
  （bot の目・三人称のカメラ・太陽が同じ形を使う）。確かめは作業用の場所の `sunshot.js`（朝・昼・夕暮れ・夜に、家の中・家の陰・教会の塔の陰から太陽の方を撮る）
- **まばたき**（2026-12-05。利用者の指示「全キャラ共通」・選んだ「自動で・相手の目にも・疲れると多い」）：決まりは `js/game/blink.js`（数は `data.js` の `BLINK`）、自分の画面は `js/ui/blink.js`
  （まぶたで一瞬真っ暗。画面の部品は見えたまま）、bot・クリーチャーは `combat.js` の毎フレームで閉じ、その間は `senses.js` の `canSee` が見えない。撮る試験は `?blink=0` で画面のまばたきを止める
- **角燈**（2026-11-15。`js/render/lantern.js`）：弱い光（届く 7.5 m・強さ 0.62・影なし）。洞窟の奥は岩の色が暗い分、光を強める（最大 3 倍）。
  利用者の指示は「明るすぎず、むしろ弱いくらい」なので、強くするときは先に聞く
- **2026-11-16 の依頼（済み）**：扉を開ける動き・潜る（息 20 秒）・洞窟の登れない坂と太さ・棺桶は自動で出る・時間が止まる時は鉄の壁・
  弓を引いて歩ける・走りは歩きの 1.5 倍（4.5 m/秒）・普通の走り（jog）と全速力専用（sprint）の動き。詳しくは `docs/DESIGN.md`
  - 洞窟の太さは `cave-plan.js` の `PASSAGES` の `w`（道のりに沿った並び）。口を大きくするときは、口の後ろの岩山（`MOUTHS` の mound）も
    天井の上に岩が残る大きさにする。直した後は、作業用の場所の `cavesteep.mjs`（床の急な升を数える）と `cavewalk.mjs`・`routetest.mjs` を回す
  - 潜る数は `data.js` の `DIVE`、走りの動きの選び方は `character-view.js` の `legs`（run＝小走り・jog＝走り・sprint＝全速力）
  - 動きの姿を確かめるには、大廳の人物に動きを流して撮る（作業用の場所の `posetest.js`。`window.__hall.direct(名前)` → 少し流してから `seek(時刻)`）
- **2026-11-17 の依頼**：刻の並び（朝 3 分・昼 5 分・昼 5 分・夕日 5 分・夜 10 分、その後は朝・昼・夕日・夜を繰り返す。`data.js` の `PHASES`・`PHASE_LOOP`・
  `phaseAt`。終刻と延長戰は無くした。刻の情報は必ず `phaseAt(番号)` で引く）・刻の門（`js/ui/time-gate.js`。絵は `tools/make_gate.py` で Blender が描く。
  `assets/ui/gate/`）・隠れている間の視点（一人称は家具の中の目の位置 `spot.eyeX/eyeZ/eyeH`、三人称は家具の上の前）・
  三人称のカメラは壁・家具・木の幹・岩を貫通しない（`main.js` の `player.cameraClear`。頭からの線と、カメラのまわりの余白まで確かめる）
  設定の試驗用の刻之長（60 秒・30 秒）は端末に残さない（sessionStorage。`settings.js` の `SESSION_KEYS`）。前に試した値が残って「刻が 1 分になっている」と言われたため
- **祓魔僧の奇跡**（2026-11-17。利用者が選んだ：刻の報酬で 3 つから 1 つ覚える（最大 4 つ）・左手の奇跡ボタン＋替ボタン（PC は K・H）・2 回に分ける）。
  1 回目（治癒・蘇生・光壁・淨炎）・2 回目（天光柱・聖火彈・神罰雷。2026-11-18）とも済み。飛ばす奇跡は `combat.js` の `spells`、天光柱は `strikes`。
  数は `data.js` の `MIRACLES`、覚える・替える・待ち時間は `js/game/miracles.js`、唱える・光壁・燃える・蘇るは `combat.js`、見た目は `js/render/miracle-fx.js`、
  動きは `tools/characters/cleric_moves.py`（cl_pray・cl_bless・cl_wall・cl_flame・cl_rise・cl_heaven・cl_cast・cl_throw）、護符の模型は `tools/make_talisman.py`。
  見た目を素早く確かめるには、作業用の場所の `lab/fx.html`（奇跡の見た目だけを空と地面の前に出す）を `fxlab.js`・`fxlab2.js`・`fxsmoke.js`（焦げた後の黒い煙）で撮る（昼と夜）
  奇跡を足すときは、`MIRACLES` に clip・time・at・cd を書き、`castMiracle`（combat.js）・見た目・音（sfx.js の `miracle`）・bot（bot.js）・圖鑑・教練を足す。
  音の注意：`sfx.js` の noiseHit・toneHit・metal の `t` は「今からの秒」（`audio.ctx.currentTime` を渡すと鳴らない。2026-11-17 に神怒の音で見つけた）
- **属性と状態異常**（2026-11-18。利用者の指示）：物理でない攻撃（炎・雷・聖）は楯で受けても半分通る。炎・雷は当たるたびに少し燃える／しびれ、
  状態異常が溜まって 100% で火炎（草・木に燃え移る・回避 3 回／水／治癒で消す・消せないと焦げて倒れる。焦げた体は真っ黒＋黒い煙。赤くしない）・雷痺（無防備＝致命の一撃）。
  数は `data.js` の `ELEMENTS`、仕組みは `combat.js` の `elementHit`・`afflict`・`updateAilments`・`updateFires`、燃える物は `match-session.js` の `flammable`、
  地面の火と火炎の炎は `miracle-fx.js` の 1 つの形（`FIRE_VS`）。暗殺の傷（体力の 6 割・2 割 5 分）は、2026-12-05 に暗殺と一緒に無くした（下の「致命攻撃と背刺」）
- **致命攻撃と背刺・崩し・鎧・刻の回復**（2026-12-05。利用者の指示「共通」。3 回に分けた 1 回目＝① 共通の戦い。② 耕屍を操作できる＝下・③ 1 號藥を試合に、はこれから）：
  **暗殺は無くした**（暗殺ボタン・`assassin.js`・`ASSASSIN`・教練「暗殺・迴避」。利用者の指示）。攻擊ボタンが、無防備な相手（崩し・雷痺・引きずり出されて床に倒れた）の近くで
  「致命」、背刺を取れる相手（英雄・`CREATURES` の `backstab`）の背後で「背刺」に変わる（`match-session.js` の `refreshAttack`）。傷は武器の強さ × 4・× 2.5（利用者が選んだ「武器の強さで」）。
  計算は `js/game/critical.js`（入れられるか `check`・寄る・動き・`CRITICAL.byWeapon`）と `combat.js` の `criticalWound`。される側の動きと、倒れきる時刻・倒れた腰の所は
  `CRITICAL.victims`（模型から測った。動きを作り直したら測り直す）。新しい動き crit_v（前から受けて仰向け）・supine_up（仰向けから起きる）・guard_break（楯を弾かれる）は `body_moves.py`。
  探して見つけた相手は引きずり出して床に倒し、2.6 秒無防備（`HIDE_ACTS` の drag の `down`・`downTime`・`lie`。利用者が選んだ「引きずり出して無防備に」）。
  崩し（スタミナが足りない受け＝楯を弾かれて 2 秒無防備。`guardBreak`）・攻撃 0.6 倍／回避 0.8 倍のスタミナ（`STAMINA_USE`）・鎧の強さ（スーパー／ヘビー。`ARMOR`・`armorOf`）・
  刻ごとに体力 5 割回復（`PHASE_HEAL`）・体力の板は左上の地図の下・敵の頭上の体力の棒（捕捉した相手と、傷を与えて 6 秒。`hud.js` の `updateTags`）。
  確かめは作業用の場所の `crittest.mjs`（計算だけ 52 項目）と `crittut.js`（教練「致命」「背刺」を本物のページで最後まで。LESSON・CHAR）。動きの姿は作業用の場所の `clipsheet.py`（Blender で横から撮る。大廳で撮るより速い）
  - **耕屍を操作できる**（2026-12-05。「共通」の 2 回目。`docs/DESIGN.md` の「耕屍を操作できる」）：耕屍の技（連擊 c1→c2・強擊 heavy・拘束 hook・致命 fm_crit）は `data.js` の `CREATURES.farmer` の
    `moves`（動きは `tools/characters/farmer_moves.py`。fm_chop は使わなくなった）、ボタン → 技は `combat.js` の `creatureControl`、技の効き目は `creatureMove`・`clawEffects`、出血は `bleedBurst`（`ELEMENTS.bleed`）、
    氣力は `CREATURES` の `energy`（時間で溜まる）。英雄の記録を魔物に替えるのは `creatures.js` の `becomeCreature`（`loadout.creature` → `main.js` → `startPracticeMatch`）。
    魔物の画面は `match-session.js` の `beast`（下の氣力の棒 `#energy`・拘束ボタン `showHook`・英雄のボタンを隠す・拘束の踏み込みを操作側へ写す `clawLunge`。2026-12-06 から一人称もできる＝目の位置と上体の傾けは `look.fp`）、血の跡は `js/render/blood.js`（描画命令 1 つ）。
    大廳の教練の「英雄」「魔物」の札は `lobby.js` の `renderSide`（魔物の時は `LESSONS` の `creature` の教練だけ。大廳に魔物の模型を立てるのは `hall.js` の `show`）。
    AI の耕屍は畑を耕す（`creature-ai.js` の tilling・fm_till）。**操作できる魔物を足すときは** `CREATURES` に `play`（必殺・操ボタンの技は `play.ult`・`play.ctrl`）・`moves`・`energy`、`creatureControl`、その魔物の教練、`icons.js` の絵、ボタンの色（`match-session.js` の `BEAST_COLORS`）を足す。
    確かめは作業用の場所の `farmertest.mjs`（計算だけ 60 項目）と `farmtut.js`（本物のページで教練「耕屍」を最後まで）。今はクリーチャー同士は当たらず、AI は操作する耕屍を狙わない（③ で決める）
  - **耕屍の直しと致命攻撃のカメラ**（2026-12-05。利用者の指示。2 回に分けた 1 回目。`docs/DESIGN.md` の「耕屍の直しと致命攻撃のカメラ」）：連擊は踏み込む（`CREATURES.farmer.moves` の `steps`＝[始め, 終わり, m]。
    体を運ぶのは `combat.js` の `clawSteps`。前の人の手前 1.1 m で止まる。動きの足は同じ速さで後ろへ流す＝`farmer_moves.py` の `plant`）。強擊は叩きつけ（英雄の slam_v → うつ伏せから起きる。`REACT.slam_v`・`slamDown`・
    倒れた人の起き方は `f.lieRise`）。耕屍の走りの動きは無くし、歩きを速く流す（速さ 0.4＝1.2 m/秒）。
    致命攻撃・背刺のカメラは `js/render/crit-show.js`（自分が入れる・受ける時。2 人を横から・黒い帯・字・一撃の閃光。置き場所は壁・岩のほか、手前の茂み・若木＝`main.js` の `player.leafy` と背の高い草＝`player.grassAt` も避ける。映している間は、カメラと 2 人の間の木の葉を描かない＝`js/render/leaf-clear.js`）。その間は入れる人も受ける人も無敵（`combat.js` の `critGuard`。
    入れている本人の一撃だけ通す＝`criticalWound`・`lethal`）。英雄の動きを足したら 6 人とも作り直し、前の模型と `animdiff.mjs` で比べる（作業用の場所の `before_slam/`）。
    耕屍の動きの姿は `clipsheet.py` に `TOOL=鍬の GLB`・`STEPS=` を付けて撮る。② 誦屍・鎖童を操作できるようにして教練を足すのは、利用者が技の案を見て足してから
  - **誦屍を操作できる**（2026-12-05。利用者の指示。技の一覧は Claude の案を利用者が「この案で」。`docs/DESIGN.md` の「誦屍」）：連擊 3 段（`moves` の c1 → c2 → c3。段のつながりは `next`）・讀經（長押し）・
    召喚（操ボタン・氣力 1）・呪詛（必殺ボタン・氣力 2）・致命。魔物の必殺・操ボタンが出す技は `CREATURES` の `play.ult`・`play.ctrl`（耕屍は ult＝hook）。
    呼んだ屍は `c.master`（主の番号）・`mood: 'follow'` で付いてくる（`creature-ai.js` の follow。3 体まで・主が倒れると崩れる＝`creatures.js` の `crumble`）。召喚の入れ物は `addCreaturePool` の `summoners`（`slot: 'summon'`。種類は呼んだ時に決め、`syncCreatures` が見た目を作り直す）。
    呪い（`ELEMENTS.curse`。英雄だけ・100% で `curseDeath` → 即死）と衝撃波（`combat.js` の `waves`・`curseWave`・連鎖）。見た目は `js/render/curse-fx.js`（本のページは `view.tool(socket)`、闇の輝石は `view.mount(骨, 物)`）。
    **試合の計算の外（`creatures.js` など）で起きた出来事を子へ届けるときは `combat.notify(名前, 中身)`**。教練で氣力を速く溜めるのは `f.energyFast`。
    確かめは作業用の場所の `preachertest.mjs`（計算だけ 53 項目）と `prtut.js`（本物のページで教練「誦屍」を最後まで）。動きは `tools/characters/preacher_moves.py`
  - **一人称・耕屍と誦屍の直し・發狂**（2026-12-06。利用者の指示。`docs/DESIGN.md` の「クリーチャーの一人称・耕屍と誦屍の直し」）：魔物も一人称にできる（目の位置・上体の傾けは `CREATURES` の `look.fp`）。
    耕屍の強擊（溜めながら 2 歩）・拘束（構えて前傾・だんだん速く＝`lungeEase: 'in'`）・致命（肩を耕すように刺して抜く。受ける側は slam_v）は `farmer_moves.py`。誦屍は走りも歩きの動き（`look.walkRun`）。
    讀經で狂信になった屍は發狂の動き（`combat.js` の `creatureFrenzy`・`action.kind 'frenzy'`・秒は `CREATURE_RULES.frenzy`・動きは `look.frenzy`＝各 `*_moves.py` の `frenzy_keys`）、読み終えた誦屍も發狂。
    狂信の目と闇の気は `js/render/zeal-fx.js`（目の位置は `look.eyes`＝頭の骨から見た m。模型を作り直したら作業用の場所の `eyelocal.mjs` で測り直す）。**クリーチャーを足すときは** `look.frenzy`・`look.eyes` も書く。
    `clipsheet.py` の `STEPS` は前が −Y（Tripo の模型の前）で、4 つ目に `in` を書くとだんだん速く運ぶ。確かめは作業用の場所の `fpshot.js`（CR）・`zealshot.js`（TOD）
  - **鎖童を操作できる**（2026-12-05。利用者の指示「基本的に四足歩行だが攻撃時などは二足歩行に一時的になることもある」。技の一覧は Claude の案を利用者が「この案で」。`docs/DESIGN.md` の「鎖童」）：
    ふだんの動き（idle・walk・back・run・hit・stagger）は四つ足、技（th_c1・th_c2・th_leap・th_bind・th_crit）の間だけ立つ。動きは `tools/characters/thrall_moves.py`（前の 2 本足の動きは `*_up`・`th_lunge` の名前で残している）。
    連擊（まわり全部）・跳躍（長押し）・縛鎖（必殺ボタン・氣力 1。`moves.bind`＝耕屍の拘束と同じ `grab`）・致命。走れるクリーチャーは `run` が 1 より大きい物だけ（`stance.js` の `canRun`）。
    鉄球の引き方は技の動きごとに `ball-chain.js` の `DRIVES`（spin＝振り回す・path＝決めた所へ）。動きを作り直したら、`DRIVES` の秒も合わせる。AI の跳躍の前の身構えは `ai.crouch`。小さい魔物の三人称のカメラは体の大きさで縮める（`match-session.js` の `cameraScale` → `player.setThirdScale`）。
    確かめは作業用の場所の `thralltest.mjs`（計算だけ 36 項目）と `thtut.js`（本物のページで教練「鎖童」を最後まで）
    2026-12-06 に技を作り直した（利用者の指示。`docs/DESIGN.md` の「鎖童の技の作り直し」）：連擊 4 段（th_c1〜th_c4。4 段目だけまわり全部）・擲球（長押し。th_throw・跳ぶ高さは `moves.heavy.hop`）・
    騎頸（走りながら攻擊・氣力 1。飛びかかり th_pounce → 肩に乗って叩く th_ride。数は `moves.ride` と `ride`、計算は `combat.js` の `rideOn`・`rideStep`・`rideBash`・`rideOff`、乗られた人は `riddenBy`）。
    連擊・擲球・騎頸の間は鉄球を両手の間に持つ（`DRIVES` の `hold`）。体が浮く見た目の高さ（`f.lift`）の分、カメラも上がる（`controller.js` の `setLift`）。前の th_spin・th_spin_l・th_leap は使わずに残している。
    乗られている人の bot・案山子は向きを変えない（`bot.js`・`tutorial.js` の `riddenBy`）。
    確かめは作業用の場所の `thralltest2.mjs`（計算だけ 58 項目）と `thtut2.js`（本物のページで教練「鎖童」を最後まで。撮る）・`rideshot.js`／`ridefp.js`（騎頸を三人称・一人称で撮る）。
    試験で `player.setPose`（観戦用）を使うとカメラが三人称になるので、一人称で撮る時は `player.setViewMode('first')` で戻す
    （2026-12-14：URL に `?view=third` を付けると V でも目のボタンでも一人称に替わらない。`setViewMode('first')` だけだと体の一人称の決まりが付かず、カメラが体の中に入る。試験で一人称にする時は URL に view を付けず、`player.setViewMode('first')` と `session.showMyBody(false)` を両方呼ぶ＝作業用の場所の `fpcheck.js`）
  - **叢鬼を操作できる**（2026-12-06。利用者の指示＝技の姿。数・地中で這う・潜るボタンは Claude の案。`docs/DESIGN.md` の「叢鬼」）：ふだんは地中（`f.under`。見た目の高さ `f.lift` が負＝体が沈み頭だけ出る。
    `controller.js` の `setLift` は負も受ける）。潜る・飛び出すは `combat.js` の `burrowIn`・`burrowOut`・`burrowStep`（action 'burrow'・'emerge'）、地中と飛び出す瞬間の傷半分は `damage` の `BU`。
    潜れる所は `match-session.js` の `soilAt`（createCombat・createCreatureDirector に渡す）。抱擁は `hugOn`・`holdHug`・`hugStep`・`hugOff`（抱えられた人は `t.huggedBy`）。
    致命の一撃を受けないのは `CREATURES` の `noFatal`（`critical.js` の `fatalProof`）。ツルの見た目は `js/render/vine-fx.js`（技の `vine`＝[伸び始め, 戻り終わり] 秒）。
    動きは `tools/characters/thicket_moves.py`。確かめは作業用の場所の `thickettest.mjs`（計算だけ 45 項目）と `grtut.js`（本物のページで教練「叢鬼」を最後まで）
  - **籠屍を操作できる**（2026-12-07。利用者の指示＝技の姿。数・出る所・背刺を取れないことは Claude の案。`docs/DESIGN.md` の「籠屍」）：**骨の動き（クリップ）が無い模型**。
    模型は `tools/characters/build_cage.py`（籠と脚 8 本・骨は籠と腿・脛だけ。`cage.json` の `rig` に脚の並び）、見た目は `js/render/cage-view.js`（脚の先を地面に置いて半分ずつ踏み直す・2 本の骨の IK・
    技ごとの籠の姿は `CREATURES.cage.moves` の `pose`＝sweep・smash・rattle・tackle・roll・rise・crush・leap）。`look.rig` の魔物は `creatureView`・大廳の `show` が cage-view を使う（character-view と同じ口を持つ）。
    技：連擊 3 段（c3 の `strikes`＝まばらな踏みつけ）・強擊（体当たり → 倒れる `fall` → 押せば heavy2 で転がって轢く `roll`、押さなければ `after` の rise）・押潰（操ボタン・`hug`）・跳躍（必殺ボタン・`quake`）。
    計算は `combat.js` の `cageStrikes`（踏みつけと倒れる籠）・`cageRoll`・`cageQuake`（出来事 cageStomp・cageFall・cageRollHit・cageLand）、大きい体の押し出しは `bodyBlock`（`CREATURES` の `radius` が 0.5 以上。倒れている籠は前へ伸びた箱＝`cageLying`・`CREATURES.cage.hull`）。
    籠に叩きつけられて突っ伏した人は、倒れた体が籠の外に出るまで滑らせる（`cageClear`。叩きつけの react の push。2026-12-07：跳躍の直撃で子の一人称の目が籠の中に入っていた）。
    致命の一撃は `noFatal`、背刺は `backstab: false`。体の太さは `movement.js` の `radiusOf`・`hitRadius`（扉 1.2 m を通れない＝家に入れない）。
    確かめは作業用の場所の `cagetest.mjs`（計算だけ 57 項目）・`nettest_cage.js`（2 つのタブ：子のそばに籠屍を起こし、技と跳躍の後の子の目を見る）・`cagelab.js`（`lab/cage.html` で籠だけを出して技の姿を撮る。`node cagelab.js 名前 技`）・`cagetut.js`（本物のページで教練「籠屍」を最後まで）
  - **斧屍・處刑人を操作できる**（2026-12-11。利用者の指示「斧屍とチェーンソー男も実装してください」。技・数は Claude の案。`docs/DESIGN.md` の「斧屍を操作できる」「處刑人」）：
    斧屍の投斧（長押し）は `combat.js` の `throwAxe`（飛ぶ手斧は矢と同じ `projectiles` の `kind: 'axe'`・刺さったら拾うまで残る＝`axeOnGround`・投げている間は `f.axeOut`・素手は `fistOf`）、叩斬は必殺ボタン（2026-12-12 に跳斬と替えた。木の物を一撃で壊す＝下）。
    處刑人（`CREATURES.headsman`。体 `assets/creatures/headsman.glb`・チェーンソー `chainsaw.glb`）のチェーンソーは当てている間ずっと削る（技の `grind`＝[始め, 終わり, 間の秒]・`combat.js` の `grindStep`）、
    エンジンの音は `sfx.js` の `sawUpdate`（いちばん近い 1 人だけ鳴らし続ける）。動きは `tools/characters/headsman_moves.py`（腕を組んだ模型なので、歩きの上半身は `creatures.json` の `arms` で構えた姿に差し替える）。
    2026-12-12（利用者の指示）：處刑人は操ボタン＝點火（氣力 1・20 秒で切れる・切れている間は弱い一撃だけ＝技の `ignite`・`f.engine`）・長押し＝蹴擊（尻もち。英雄の動き sit_v・技の `sit`）・
    必殺＝轟回（スーパーアーマーで 5 m 進みながら 6 回振り回す）。咆哮と突進は無くした（動きは模型に残している）。斧屍の持ち方は `creatures.json` の `sockets` の `along`・`palm`（`build_creature.py` の `make_socket`）。
    動きごとに握りを替えるのは `creatures.json` の動きの `grip`、自由な手から柄へ少しずつ移すのは `ik_rig.py` の `gmix`
    確かめは作業用の場所の `hatchettest.mjs`（38 項目）・`headsmantest.mjs`（46 項目）・`hatchtut.js`・`hstut2.js`（本物のページで教練を最後まで）・`hsshot.js`（大廳で處刑人の技の姿）・`hspool.mjs`（處刑人が第 3 刻に本当に森に出るか）・`nettest_hs.js`（2 つのタブで處刑人・斧屍）。試験の `toHall` は、題の画面が出るまで最初の幕に触れ直す（読み込みの前に触れると消える）
  - **黑叉**（2026-12-14。利用者の指示「5体ほどで徘徊する洗練された農家たち」と、叉の型・鉈と松明の型の技。名前・残りの技・数・群れの考えは Claude の案。`docs/DESIGN.md` の「黑叉」）：
    3 回に分けた（① 群れの仕組みと叉の型＝黑叉 `forkman` → ② 鉈と松明の型＝紅炬（火を吹く。鉈・松明の模型は利用者の zip の `鉈.glb`・`松明.glb`）→ ③ 圖鑑＝2026-12-19 に済み（強敵卷の籠屍の後ろ。挿絵は大廳で撮った切り抜き・立ち姿と名場面の繪は同じ日に届いて貼った））。体は 2 つの型で同じ模型。
    動きは `tools/characters/fork_moves.py`（体を運ぶのはゲーム＝`steps`・`lunge`。致命だけ技の動きの中で腰を進め、終わりに `crit.end` の分だけゲームの体を動かす）。
    **群れ**は `CREATURES` の `pack`（数・歩き回る広さ・攻める番の数・囲む半径・背中を突く角度）。出すのは `creatures.js`（全員そろって出す・`c.pack`＝群れの番号・`c.packRank`＝0 が先頭）、
    考えは `creature-ai.js` の `packWander`（先頭の後ろに V の字。遅れた者は先頭の足跡をたどる＝`trailStep`）・`packCall`（気づいたら群れで追う）・`referee`（攻める番を配る）・`packTurn`／`packWait`（番が無ければ囲んで待つ）。
    群れで動く魔物を足すときは `pack` を書けば同じ仕組みに乗る。確かめは作業用の場所の `forktest.mjs`（計算だけ 50 項目）と `forktut.js`（本物のページで教練「黑叉」を最後まで）
  - **紅炬**（2026-12-14。黑叉の ②。利用者の指示「鉈と松明型」・特殊攻撃「松明を口元に構え、火を吹く」。残りの技・名前は Claude の案。`docs/DESIGN.md` の「紅炬」）：
    体は黑叉と同じ模型で、待機・歩き・走りを `look.clips` で `kt_*` に差し替える（`character-view.js`。同じ模型を使う別の魔物はこれで足せる）。動きは `tools/characters/torch_moves.py`（左手の松明は `socket_L2`＝`build_creature.py` の `mirror_socket`）。
    ひとりでは出ず、黑叉の群れに混ざる（`pack.mix`・`packWith`。`creatures.js` の出す所）。火吹・燎原は `combat.js` の `breathStep`（扇・壁で止まる・最初の一回だけひるむ・草に火）、叩きつけは `torchFlare`、松明の打撃は技の `burn`。
    紅炬が点けた火は仲間の魔物を燃やさない（`updateFires` の `kin`）。見た目は `js/render/torch-fx.js`（松明の位置は `look.torch`）。確かめは作業用の場所の `torchtest.mjs`（計算だけ 39 項目）と `torchtut.js`（本物のページで教練「紅炬」を最後まで）
  - **木の物を壊す**（2026-12-12。利用者の指示：扉・タンス・ベッドは壊せるクリーチャーだけ・木は英雄でも頑張れば。利用者が選んだ：大きい魔物も壊せる）：丈夫さは `data.js` の `WOOD`、
    壊せる技は技の `breaks`（斧屍の叩斬 999・耕屍の強擊と籠屍の体当たり 100）とエンジンのかかったチェーンソー（`saw`。傷 × `WOOD.saw`）。木だけは英雄のふつうの攻撃の傷でも削れる。
    当たり・壊れた時の後始末は `js/game/wood.js`（`strike`・`mark`＝親と子の両方で呼ぶ。何度呼んでも 1 回だけ）、`combat.js` の `woodStrike`・`ejectFrom`（隠れていた人を放り出す）、
    出来事は woodBreak・woodHit・woodEject。扉は `doors.js` の `smash`、家具は `furniture.js` の `breakable`（`spot.box`・`spot.parts`）と `furniture-motion.js` の `smash`、木は `trees.js` の `fell`・`shake`（切り株は描画命令 1 つ）。
    見た目は `js/render/wood-fx.js`（家の材質のシェーダーで箱の中を描かない `applyBreakClip`＝24 個まで・破片 160 個で描画命令 1 つ。タンス・ベッドの破片は部屋の中で跳ね返す）。木の楯（`SHIELDS` の `wood`）は仕組みだけで、楯の模型はまだ無い。
    確かめは作業用の場所の `woodtest.mjs`（計算だけ 30 項目）と `woodshot2.js`（本物のページで教練「斧屍」の叩斬でタンス・木を壊して撮る。`woodshot.js` は扉も）・
    `woodshot6.js`（木を横から撮る。立つ所は乾いた平らな所を探す＝川の中だと水の中の色になる）・`nettest_hs3.js`（2 つのタブで、親で壊した扉・木が子でも壊れるか）。
    **2 つのタブの試験は、子を先に大廳まで進めてから親を開く**（2026-12-12：親が試合の森を描き始めると子のタブがほとんど進まず、40 分たっても子が入れなかった）
- **圖鑑**（2026-12-12。利用者の指示「動作と技はいらない・画面一面・英雄とクリーチャーで分ける・本に記しているように・代表の技を 1 つ・本を捲る感じ」）：
  画面いっぱいの書架 → 本（`js/ui/codex.js`）。本の並び（英雄は時代の卷・魔物は強さの卷と特別な個体の本）と文は `js/game/codex.js` の `HERO_VOLUMES`・`BEAST_VOLUMES`・`HERO_RECORDS`・`BEAST_RECORDS`、
  本の見た目は `css/style.css` の `.cx-theme-*`（卷ごと）。挿絵は `assets/codex/<名前>.jpg`（大廳に立たせて白地で撮り、切り抜いた物）。
  **英雄・クリーチャーを足すときは**、`HERO_RECORDS`／`BEAST_RECORDS` に足し（英雄の卷は `CHARACTERS` の `era` で決まる。魔物は卷の `beasts` に足す）、挿絵を撮る（作業用の場所の `portrait.js` → `crop_portraits.py`。見た目だけを素早く見るのは `codexlab.js`、本物のページは `codextest.js`）
  - **圖鑑の底上げ**（2026-12-12 の 2 回目。利用者の指示「本の実写化レベルのリアルさ・ストーリーをドラマチックに・名場面の画像を貼る（画像はチャッピーで作る）」・閉じたら書架へ戻る）：
    本は Blender で描いた写真（`tools/codex/make_decals.py` → `build_books.py` → `pack_books.py`。手順は `build_books.py` の頭。外の画像は使わない＝質感はみな Blender の中の模様）。
    写真は `assets/codex/books/`、写真の中の本・表紙・頁の場所は `js/ui/codex-layout.js`（pack_books.py が書く。手で直さない）。頁の字は写真の頁の上に重ねる（`.cx-page` の mix-blend-mode）。
    物語（傳記・名場面・縁・得手・不得手）は `js/game/codex.js`。**英雄・クリーチャーを足すときは**、英雄なら記録に `scenes`（名場面 3 枚＝`after` 段落の番号・題・説明）と `bonds`、
    魔物なら `scene`（1 枚）を書き、`docs/codex-scenes.md` に名場面の繪の指示文を足す。利用者が繪を送ってきたら `assets/codex/scenes/` に置き（3:2・1536×1024 ほどの JPEG。
    英雄は `<名前>-<1〜3>.jpg`、魔物は `<名前>.jpg`）、`SCENES_READY` にその名前（例 `shield-1`）を足す。英雄の 3 枚は傳記の字の間の挿絵（`js/ui/codex.js` の `taleParts`・`placeFig`）。
    卷・本を足すときは `build_books.py` の `THEMES` に形を足して描き、`.cx-theme-*` の字の色を足す。蒼溟聖騎と水龍の話は利用者が決めた（変えない）。陣（蒼・紅）と縁は Claude の案
    名場面の繪は 2026-12-13 に 25 枚とも届いて貼った。立ち姿（1 人ずつの最初の頁の挿絵）は利用者が ChatGPT で作り直す（指示文は `docs/codex-portraits.md`。
    届いたら `assets/codex/portraits/<名前>.jpg` に置き、`PORTRAITS_READY` に足す。今の切り抜き `assets/codex/<名前>.jpg` は消さない。2026-12-14 に 13 枚とも届いて貼った＝1024×1024・JPEG 品質 82。2026-12-19 に黑叉・紅炬の立ち姿と名場面の繪も届いて貼った）。
    立ち姿は 2026-12-14 から**背景は真っ黒・人物と力の輪郭は黄金色**（利用者の指示。英雄も魔物も）。頁では枠いっぱいの黒い板（`.cx-plate.painted`。卷の色の掛け方はしない）。
    蒼溟聖騎（水龍に背を預け、剣を地に突き刺して腕を組む仁王立ち）・紫電劍聖（赤い目・虎の霊・薄い龍）は利用者が決めた姿、ほかの英雄 4 人と魔物 7 体の背後の存在は Claude の案。指示文は 1 人ずつ丸ごと写して送れる形（【人物】【背後】【姿】【顔つき】【まとう力】【絵の決まり】）。確かめは作業用の場所の `portraitlab.js`（`MOCK=1` で仮の黒地の繪）。指示文を直したら、claude.ai の Artifact「圖鑑の繪の指示文」の札（写す文 `textarea.full` と見せる文 `pre.prompt`）も同じ中身に替える（2026-12-14：替え忘れて、古い白地の指示文のままだった）
    頁の汚れ（2026-12-13）は `tools/codex/make_paper.py` → `assets/codex/paper/`、並べ方は `codex.js` の `ageHtml`（頁の番号で決まる乱数）、濃さは卷ごとの `--age`。
    捲る紙は縦の帯 10 本（`LEAF_STRIPS`・`leafShape`）。帯ごとに頁の中身を写すので、頁の中身に id を付けない。確かめは作業用の場所の `leaflab.js`（捲る途中で止めて撮る。BACK=1 で戻る向き）
  - **中世の魔物を物語に入れた**（2026-12-13。利用者の指示「クリーチャーが全く絡んでこないので、クリーチャーも登場させてください」）：小鬼族（小鬼・鬼獒・鬼犀・鬼象・鬼后・鬼王）と
    僞林（全長 20 m・全高 13 m の大蜘蛛）は利用者が決めた。ほか（吞舟・蔽天・火龍・雷獸・巖巨人・疫鼠と鼠王・骸聖ほか）と名前は Claude の案（`docs/DESIGN.md` の「中世の魔物（案）」）。
    英雄の記録の `foes` が圖鑑の「魔縁」の欄。物語の文の読みにくい名前は「僞林《ぎりん》」と書く（`js/ui/codex.js` の `tx` がふりがなにする。1 人の話の中で初めて出る所だけ）
  - **物語を利用者の筋に書き直した・名場面 1 人 3 枚**（2026-12-13 の 2 回目。利用者が決めた筋：紫電劍聖＝紫の雷の猫の猛獣（6 m・ボス）の試練と決鬪で鎧が独特になった・瓜二つの禁忌の龍（ボス +1）／
    紅焔鎚王＝雪国の魔物に対抗するため、絆のいちばん深い溶岩の竜王を殺めて力を得た・龍族に狙われ、負の感情が止まらない／巖嶽槍王＝洞窟／天翔弓聖＝空の三大王者の鷹（18 m・ボス +2）／
    勢力に骸骨軍・龍族・蟲族）。名前（霆虎・紫霆龍・赫龍王・天鷹ほか）と筋の続きは Claude の案（`docs/DESIGN.md` の「中世の魔物（案）」）。前の火龍・雷獸・蔽天・巖巨人は取り下げた
- **訓練場**（2026-12-12。利用者の指示「チェインカウンターや、難しい条件もすぐに可能とする」。利用者が選んだ：連続で当てた数を数える・自分の溜まりを満タン・好きな相手を出す・
  相手を崩れた状態に・**普通のマップではなく、ただの訓練場**）：大廳の「訓練場」を押すと人物を選ばずにすぐ入る（2026-12-12 の 2 回目。利用者の指示。前に使った人物＝`lastArenaSelf`）。
  自分の人物は中の道具の板の「己」で替える（読み込み直し、相手・動作などは戻す）。`core/resume.js` の `enterArena` が印を付けて読み込み直し、
  `main.js` が森の代わりに `js/world/arena.js` の場を作る（森の部品は空の代わりの物。`land.cave` の `NO_CAVE` など。森の部品を新しく使う所を足したら、訓練場で止まらないか見る）。
  相手は 1 人（英雄の記録を入れ替える `setHero`・魔物の入れ物 slot 'train'）、道具の板・連鎖・状態は `match-session.js` の「訓練場」・`js/game/training.js`・`js/ui/training-panel.js`・`combat.js` の `trainState`。
  訓練場では魔物の自分と相手の魔物も当たる（`combat.js` の `kin`・`creature-ai.js` の `prey`）。確かめは作業用の場所の `arenatest.js`（本物のページ。CHAR・BEAST）
- **一人称は手から肘まで**（2026-12-11。利用者の指示）：自分の体は、前腕・手・指の骨の重みが半分より多い所だけ描く（`character-view.js` の `FP_DECL_VS`・`showFpArms`。影は体全部）。
  攻撃中に腕を肩から先まで潰すのはやめた（刃を隠す `guardEye`・`bladeBlocks` は残した）
- **攻撃中の向き**（2026-12-06。利用者の指示「全キャラ共通：攻撃中、画面スクロールしても体の向きは変わらず入力した時の体の向きで攻撃」）：攻撃の行動は `movement.js` の `ATTACK_KINDS`、
  その間は `holdsFacing(f)` が true で、`moveFighter` は向きを写さない（bot・AI も同じ）。自分の画面はカメラだけ回る（`controller.js` の `holdYaw`。終わったら `CATCH_UP` で体が追いつく）。
  **攻撃の行動の種類を足したら `ATTACK_KINDS` にも足す**。一人称の攻撃中は振る腕（肩から先）を描かず、刃が目の前を通る間は武器ごと隠し、握りの後ろ（石突き）は目に近い所だけ描かない（`character-view.js` の `attackArms`・`guardEye`・`NEAR_PS`。
  利用者が選んだ案 (1)。撮り直すと、画面を埋めていたのは腕の鎧ではなく刃だった。確かめは作業用の場所の `bk169.js`）。鎖童も背刺を取れる（同じ日。される動きは `creatures.json` の as_*_v）。確かめは作業用の場所の `r165test.mjs`・`bk165.js`（三人称）・`bk165c.js`（一人称）
- **歩きの動き**（2026-11-16。`js/render/character-view.js`）：脚の動きは進む向きで選ぶ（`legs`：歩き・走り・後ろ歩き・横歩き strafe_r/l）。
  斜めは腰から下をひねる（`twistLegs`）。楯を構える・弓を引く・横歩きの間は、上半身の層（背骨から上だけを上書き。`setUpper`）で、
  上半身と脚を別々に動かす。全身の動きを足すときは、歩きながらする物かどうかを考えて、上半身の層に入れるかを決める。
  模型を作り直すときは、作業用の場所の `kenshi.gltf`（動きの元。非公開。作業用の場所に無い時は、同じ利用者のリポジトリ mi の `models/kenshi.json` から作る＝2026-12-12）と Blender を使い、作り直した後に
  「前からある動き・形・骨が変わっていないか」を、前の `<名前>.json` と比べて確かめる
- **試合の画面の部品**（2026-11-16。`css/style.css` の `.act-btn` ほか）：黒鉄と古い金。ボタンは金の輪＋色の面＋名前の札で、色は役目で決める。
  ボタンを足す・動かすときは、攻擊ボタンの真ん中（右から 92・下から 124）からの弧の上に置き、輪と札の分（半径 + 9〜11 px）を空ける。
  体力の板は 2026-12-05 から左上の地図の下（`.vitals`。その下に効き目の札 `.buffs`・教練の札 `.tutor`）。幅 1024 px でも重ならないことを確かめる。
  ボタンの中身は `setBtn(el, 絵, 名前, 秒)`、待ち時間は `.cool` と `--cd`。見た目だけを素早く確かめるには、作業用の場所の `hudlab.js`
  （index.html の `#hud` の中身だけを、3D を読み込まずに撮る）
- **作業用の場所は消えることがある**（2026-12-11：作業の機械が替わり、作業用の場所の試験・写し・撮った絵と、コミットしていなかった直しが消えた）。直したら、試験の前でもすぐコミットして送る。書き直したのは `lib.js`（serve・open・toHall・toFight。snap/ は serve が作り直す）・`flowtest.js`・`cagetest.mjs`・`nettest_cage.js` だけ。この文書に出てくるほかの作業用の試験（`thickettest.mjs`・`cagetut.js` など）は今は無いので、要る時に書き直す
- 画面の確かめ（2026-11-15 から）：長く動かす試験用サーバーは時間切れで止まるので、試験の中で小さなサーバーを立てる（作業用の場所の `lib.js` の `serve`）。
  10 分を越える試験は裏で回す。開戰の後の流れを飛ばすときは `?intro=0`。
  `lib.js` は作業中の版と分けた写し（作業用の場所の `snap/`。js・css・index.html だけが写しで、ほかはリポジトリへのリンク）を配る。
  **試験の前に写しを新しくする**（`cp -a js/. snap/js/` など。2026-12-06：古い写しのまま本物のページを撮り、直したはずの所が直っていないように見えた）。`FG_ROOT=/home/user/forest-game` で作業場所そのものも配れる
- 2026-11-10 の大きな依頼は 3 回に分けた（利用者が選んだ）。3 回とも済み（1 回目：見回し・移動・疾驅・楯・bot、2 回目：技能、
  3 回目：劍騎士の雙劍と奧義・祓魔僧の神怒・壊せる物）
- 前からある攻撃の動き：a1〜a3 は槍だけ、heavy は左手の強攻撃（長柄騎士の薙拂）と、前からの専用の動きが無い武器の致命攻撃（`critical.js` の PLAIN）で、専用の動きができるまで使い続ける
- 鎚矛・戰鎚・長柄鎚・短劍の技は、2026-11-09 に利用者の指示どおりの形に作り直した（技の名前は Claude の仮の名前）。動作監督の画面（claude.ai の Artifact「蠱毒 動作監督」）で見てもらって直す。
  両手持ちの姿勢は `tools/characters/weapon_common.py` の `two_hand`（両手の真ん中と、柄の向きを地面の上の向きで書く）。この模型は腕が短いので、両手を体の正面に置く
- 2026-11-14 の利用者の返事で片付けた：試合中の右下のボタンにふりがなは付けない／PR #60（暗殺は見られてから 10 秒できない）は要らないので閉じた／
  前の曲 `title.mp3`・`hall.mp3` は消した／打擊騎士・祓魔僧の左手ボタン（擊碎・重擊）は無くした／短劍の前の動き ma1〜3 は消した
  （弓兵の模型から `tools/strip_clips.mjs` で外した。Blender で作り直さずに、名前で指定した動きだけを模型から外す道具）
- Blender（4.2.9）はリポジトリには無い。この作業場所では作業用の場所に置いてある（無ければ blender.org から取ってくる）。模型を作る手順は `tools/characters/`
