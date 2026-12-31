// 英雄の戰い方（2026-12-28 の 2 回目。利用者の指示「飛びかかるように、一体ずつ確実に仕留めていく」「刻ごとの強化は無くし、最初から全部の技」。
//   docs/DESIGN.md の「英雄の戰い方の作り直し（案）」）。計算だけ（PlayCanvas に依存しない）。
//   1 回目（この版）は共通の仕組みだけ：技の動きは、今の模型に入っている動きを仮に使う（2 回目から 1 人ずつ、新しい動きに替える。蒼溟聖騎から）
//
//   英雄ごとに：
//     n（通常 5 段）・h（強 3 段）・s（副 3 段）：連擊の段。段の数え方は game/chains.js（ちがう種類を 1 回挟むと 1 段飛ばす）
//     sp（特殊 4 つ）・ex（特式 4 つ。必殺技の後の衣の間だけ、特殊が替わる）：特殊ボタン＋押した時の移動スティックの向き
//       （倒さない・前・後ろ・横の順。利用者が選んだ）。向きの役目は全員そろえる（2026-12-29。利用者が「この案で」と決めた）：
//       倒さない＝その英雄の属性の力・前＝致命（背後へ回り込んで背刺）・後ろ＝守る／離れる・横＝遠くの敵へ／動き回る。
//       特式の待ち時間は特殊の半分ほど
//     combos（4 つ）：決まった順で最後まで出すと、最後の一撃に締めの効き目が付く
//   段の書き方：
//     name 技の名前、clip 動き（今は仮）、time 長さ（秒）、hits 当たる時刻（秒。動きの始めから）、dmg 武器の傷に掛ける倍率（当たりごとの並びでもよい）、
//     reach 間合い（m）、arc 当たる角度（度。360 はまわり全部）、face 当たる向き（体の前からの度。180 は真後ろ＝石突）、power 威力（l 軽い / h 重い＝大きくひるむ）、stamina、chain 次の段へ移れる時刻（秒）、
//     leap 相手へ跳ぶ遠さ（m。負は後ろへ跳ぶ）、
//     jump 動きの中で跳ぶ（2026-12-29。蒼溟聖騎の水玉・楯落）：{ at: [踏み切り, 着地] 秒, h 頂の高さ m, apex 頂の時刻（at の間の割合）, go 相手がいない時に前へ進む m, near 相手の体からこの m 手前に降りる（1.0） }。
//       その間は体を相手の手前まで運び（leap m まで）、f.lift で浮かせる（速く上がる → 頂で少し止まる → 速く落ちる）。跳ぶ技は、前の飛びかかり（lead の構え）をしない、
//       天翔弓聖（2026-12-30 の 12 回目）：back 後ろへ跳ぶ m（数なら at の間・[始め, 終わり, m] ならその間。相手へは寄らない）・move 相手へ寄るのはこの秒まで（踏跳）・
//       lift 高さの折れ線 [[秒, m], …]（h と apex の代わり。踏跳＝頭を踏む高さから、もう一度高く跳ぶ）、
//     swap 技の途中で持ち替える（[秒, 'primary' 弓 | 'sidearm' 短劍]。天翔弓聖の蹴射）、
//     charge 長く押すと溜める（in 溜めに入る動き・hold 溜めている動き・full 満ちるまでの秒・dmg [最小, 最大]）。溜めている間はひるまない、
//     fx 効き目：el と buildup（属性の状態異常を溜める）・push（押し出す m）・pull（引き寄せる m）・launch（浮かせる m）・drain（防禦の上から削るスタミナ）・
//       topple（よろめいている相手を崩して無防備に）・guard（[始め, 終わり] 秒の間は前からの攻撃を防禦の判定で受ける）・cast（奇跡を出す）・
//       shots（矢を放つ時刻の並び）・spread（矢を広げる角度）・hop（当たった後に後ろへ跳ぶ m）・spikes（岩の槍の見た目を出す。地穿・千岩）・
//       flames（炎の見た目を出す。'burst' 叩いた所が爆ぜる・'ring' まわりに炎の輪・'swirl' 炎の渦・'pillars' 前へ火柱 3 本。紅焔鎚王）・
//       gust（風の見た目を出す。'pierce' 突いた所に風の渦・'spin' 回る体のまわりに風の輪。天翔弓聖）・down（矢を前の下へ向けて放つ度。宙から射る技。捕捉していればその相手へ）
//   数は Claude の案（遊んで調整する）。名前は docs/DESIGN.md の表のまま

/** 段の数え方とつなぐ時間（game/chains.js）：window 次の段へつながる時刻（chain）から、続けて押せる秒。after 動きの終わりからも、最低この秒は続けられる */
export const CHAIN = { window: 0.6, after: 0.2 };
/**
 * 飛びかかる（寄せの作り直し）：speed 跳ぶ速さ（m/秒。遠い相手ほど跳ぶ前の間が長い）、lead 跳ぶ前の間の上限（秒）、far この m より遠くへ跳ぶ時は宙に浮く、
 *   rise 浮く高さ（跳ぶ遠さの割合。最大 maxRise m）、pick 相手を選ぶ時に足す遠さ（m）、keep 同じ相手を狙い続ける遠さ（m。跳ぶ遠さに足す）、
 *   switch スティックをこの角度より別の向きへ倒したら、狙う相手を替える（度）
 */
export const LEAP = { speed: 15, lead: 0.42, far: 2.5, rise: 0.13, maxRise: 1.3, pick: 1.0, keep: 3.0, switch: 70, track: 260 };
/**
 * 防禦とジャスト（全員）：weaponCut 武器で受けた時に減らす割合（3 割は通る）、weaponStamina 武器で受けた時のスタミナの倍率、
 *   guard ジャストガードの秒（防禦を押してから）、window ジャストガードの後に強化版が出る秒、
 *   boost 強化版（dmg 傷の倍率・buildup 溜まりの倍率・rate 速さの倍率）、recoil 弾かれた相手がよろめく動き、
 *   dodge ジャスト回避の秒（回避を始めてから、この秒までに攻撃が来た）、slow 攻めた相手の速さの倍率、slowTime その秒
 */
export const JUST = { weaponCut: 0.7, weaponStamina: 1.5, guard: 0.2, window: 1.2, boost: { dmg: 1.5, buildup: 2, rate: 1.15 }, recoil: 'hit_h', dodge: 0.2, slow: 0.3, slowTime: 2.0 };
/** 特殊ボタンのスティックの向き：dead これより倒していなければ「倒さない」。教練の待ち時間（f.spFree）は free 秒 */
export const SPECIAL = { dead: 0.45, free: 3 };
/** 必殺技の後の衣の長さ（秒。前は 10 秒。この間、特殊攻撃が特式攻撃に替わる） */
export const AURA_TIME = 30;
/** 背刺の特殊（致命の特殊）：reach 跳ぶ遠さ（m）、behind 相手の背中から何 m 後ろへ回るか、time 回り込む秒、aware 相手がこちらを向いていればただの重い一撃（相手の向きからこの角度の中）、
 *   dmg 重い一撃の倍率 */
export const FATAL_SPECIAL = { reach: 8, behind: 1.1, time: 0.32, aware: 60, dmg: 2.2 };
/**
 * 体を運ぶ・沈む・映す特殊と特式（2026-12-29 の 4 回目。game/hero-arts.js）。秒は動きの始めから（動きは tools/characters/soumei_moves.py。
 * 当たる時刻・高さ・進む長さは動作監督の画面で見てもらった物と同じ）。dmg は武器の傷に掛ける倍率。armor：その技の間の鎧（'super' ひるまない・'heavy' 弱い一撃ではひるまない）。
 * 数は Claude の案（遊んで調整する）
 *   dive 潜潮・深淵潜：沈む動き（clipIn・inTime。liftIn の高さへ沈む。hide[0] 秒から傷を受けない）→ 水の下を speed m/秒で相手の背中の behind m 後ろへ（swimMax 秒まで）→
 *     飛び出す動き（clipOut・outTime。liftOut。hide[1] 秒まで傷を受けない）。thrust 秒で突く（最後の 1 人は背刺を入れられれば背刺、ほかは thrustReach m までの深い突き＝
 *     背中側から back 倍・前から dmg 倍・濡を buildup・push m 押す）。深淵潜は next 秒で次の相手へ潜り直す
 *   mirror 水鏡：open の秒の間、前 arc 度から来た攻撃をはね返す（近接の相手は recoil m よろめいて stun 秒動けず、濡を wet。矢と飛ぶ奇跡は撃った人へ返す）。
 *     はね返したら、次の技が強化版（just 秒の間）
 *   surf 奔流：スティックの横へ go[2] m（go[0]〜go[1] 秒）。その向きの aim 度の中・aimReach m の中に敵がいれば、その敵へ。通り道の width m の中の敵に dmg・濡を buildup・
 *     横へ push m 押し流す（もう濡れていた敵は倒れる）
 *   dragon 水龍鞭：hits の秒に、前 reach m・arc 度へ水の龍。当たると濡が満ちる。go で少し踏み込む
 *   sphere 天水鏡：包む（clipIn）→ 保つ（hold 秒まで。minHold 秒の後はボタンで弾けさせる）→ 弾ける（clipOut。burst 秒にまわり radius m へ dmg・濡を buildup・push m 押す）。
 *     包み始めの guardFrom 秒から弾けるまで、どの向きの攻撃もはね返す
 *   tide 大海流：大波に乗って前へ go[2] m。lift の高さで波の上。ride の秒の間、前と下の width m の敵を呑み込み（dmg・濡を buildup・carry m 運ぶ）、
 *     slam 秒にまわり slamR m へ叩きつける（slamDmg・濡が満ちる・倒れる）
 *   紫電劍聖（2026-12-29 の 6 回目。動きは tools/characters/shiden_moves.py の sd2_）：
 *   cage 雷籠：at 秒に 2 本を地へ突き立て、まわり radius m に雷の籠（life 秒見える）。中の敵に dmg・雷を buildup・numb 秒しびれる（スーパーアーマーはしびれない）
 *   prison 雷獄：雷籠と同じ動き。籠は radius m・life 秒残り、every 秒ごとに中の敵へ雷が落ちる（boltDmg・雷を boltBuildup。初めの一撃は雷籠と同じ）
 *   throw 投雷・throw2 霆投：release の秒に剣を雷にして投げる（右 → 左。reach m の中の敵へ、speed m/秒で追う。当たると dmg・雷を buildup・少ししびれる）。
 *     投げ終わったら、刺さった敵へ順に稲妻で跳び（dash m/秒・体を隠す・傷を受けない）、剣を抜いて cuts の動きで斬る（cutDmg）。霆投は 2 体へ（1 体しかいなければ同じ敵へ 2 本）
 *   thousand 千雷步：稲妻になって、reach m の中の敵から count 体の間を次々に抜ける（2 体目からは今いる所から hop m の中。相手の体の pass m 先まで。speed m/秒・体を隠す・傷を受けない）。
 *     通り道の width m の中の敵に dmg・雷を buildup・しびれ。最後は away m 先に着いて、稲妻から姿を現す（clipOut）
 *   boltback 迅雷背・紫電背：稲妻で reach m の中の敵の背中の behind m 後ろへ（dash m/秒）。最後の 1 人は背刺を入れられれば背刺、ほかは突き（stab の動き。
 *     背中側から dmg 倍・雷を buildup）。紫電背は刺したら次の敵へ（chain 人まで）
 *   巖嶽槍王（2026-12-30 の 8 回目。動きは tools/characters/gangaku_moves.py の gk2_）：
 *   crack 地走：at 秒に石突きで地を突くと、体の ahead m 前から地割れが speed m/秒で len m 走る。割れ目の width m の中の敵に dmg（属性の傷）・重を buildup・pin 秒足が止まる
 *   vault 越背・越嶽背：遠ければ run の構えで相手の near m 手前まで跳ぶ（runSpeed m/秒・runMax 秒まで）→ plant 秒に穂先を突いて跳び越え（h m・頂は apex）、
 *     turn の秒の間に宙で 180° 回り、land 秒に相手の背中の behind m 後ろへ着くと同時に突く（最後の 1 人は背刺を入れられれば背刺、ほかは背中側から back 倍・前から dmg 倍の突き）。
 *     越嶽背は next 秒で次の相手へ（chain 人まで）
 *   spear 投槍：release 秒に投げる（reach m の中の敵へ、speed m/秒で追う。当たると dmg・重を buildup）→ 引く動き（clipPull・pullTime）の drag 秒の間に、
 *     刺さった敵を岩の鎖で体の stop m 前まで引き寄せ、catchAt 秒に戻った斧槍を受け止める（back＝[始め, 終わり, m] 後ろへ下がる）。当たらなければ reach m 先から戻る
 *   quake 大地割：jump 秒の間に跳んで（h m・前へ go m）、at 秒に叩きつけると、まわり radius m へ地割れが speed m/秒で広がる。dmg・重が満ちる（buildup）・push m 押す
 *   fort 岩城：at 秒に、まわり radius m を segs 枚の岩の壁で囲む（height m・life 秒。1 枚の丈夫さ hp。人も矢も通さない）。輪の上にいた敵に dmg
 *   sky 岩槍雨：release 秒に空へ投げ、rain の秒の間に、狙った所（reach m の中の敵。いなければ前 ahead m）の半径 radius m へ drops 本の岩の槍が降る
 *     （降り始めてから fall 秒で地に着く。着いた所の hitR m の敵に dmg・重を buildup）。catchAt 秒に落ちてきた斧槍を受け止める
 *   紅焔鎚王（2026-12-30 の 10 回目。動きは tools/characters/kouen_moves.py の ko2_）：
 *   crush 焦背・灼背：越背と同じ流れ（遠ければ構えで跳び寄る → plant 秒に跳んで宙で 180° 回り、land 秒に相手の背中の後ろへ降りて押し潰す。最後の 1 人は背刺）。
 *     el の属性を buildup・知らせは ev。灼背は next 秒で次の相手へ（chain 人まで）
 *   roar 咆焔：at 秒に雄叫びで体から炎を吹き上げ、まわり radius m の敵に dmg・火炎を buildup・push m 押し返す（stun 秒ひるむ。楯で受けても押される。スーパーアーマーは押されない）。
 *     burn の秒の間は、radius m の中へ飛んで来た矢が燃え落ちる（combat.js の stepProjectile が burns を聞く）
 *   rush 炎走・hell 焔獄走：スティックの横へ go[2] m（go[0]〜go[1] 秒）突っ走る。その向きの aim 度の中・aimReach m の中に敵がいれば、その敵へ
 *     （炎走は相手の near m 手前で止まる。焔獄走は止まらずに突き抜ける＝pass）。通り道の width m の中の敵に passDmg・火炎を passBuildup・横へ passPush m 押しのける。
 *     hit 秒に前 hitReach m・arc 度をかち上げる（dmg・火炎を buildup・launch m 浮かせる）。
 *     炎走は通った道に trail m ごとに地面の火（草の火と同じ）、焔獄走は通った後に炎の壁（wall：life 秒・太さ width m・every 秒ごとに dmg・火炎を buildup。
 *     block＝敵は壁を越えられない＝敵を分ける）
 *   blast3 大爆炎：hits の秒に前 ahead m を 3 回叩き、だんだん広く爆ぜる（radius・dmg・buildup・push は 1 打ごと）。3 打目は jump の秒の間に跳んで（h m・前へ go m）叩く。
 *     3 打目のまわりに fires か所の地面の火
 *   pillar 天焔：at 秒に、まわり radius m へ炎が speed m/秒で広がり（当たると dmg・火炎が満ちる＝buildup・push m 押す）、天まで届く炎の柱が life 秒立つ。
 *     まわりに fires か所の地面の火
 * 天翔弓聖（2026-12-30 の 12 回目。動きは tools/characters/hayate_moves.py の ts2_）：
 *   hawk 鷹眼・天眼：at 秒に鷹の目（技の表の time 秒。天眼は keen 倍の傷も）
 *   shadow 影矢・shadow2 影連矢：release の秒に追う矢（speed m/秒・dmg は弓の傷の倍・崩を buildup）を放ち、swap 秒に短劍へ。刺さった相手の背中の向きの behind m へ
 *     風になって dash m/秒で移り、stabs（[動きのこの秒から, この秒の間, この秒に刺す]）の順に刺す（背中からは back 倍・前からは stabDmg 倍）。最後の 1 人は背刺を取れれば背刺
 *   soar 風翔：go（[始め, 終わり, m]）の間に倒した横へ流れ、lift の高さ（m）へ舞い上がる。aloftAt m より高い間は近接が届かない。at 秒に前の下 down 度へ射る（捕捉していればその相手へ）
 *   tornado 龍卷：at 秒にその場へ半径 radius m の竜巻（life 秒）。中の敵を pull m/秒で芯へ吸い込み、every 秒ごとに dmg・崩、芯 core m の中は浮かせて離さない。
 *     竜巻の中を通る矢・奇跡はそれる
 *   glide 凌雲：liftIn の高さへ舞い上がり（go の間に倒した横へ）、hold 秒の間 liftHold の高さで、スティックの向きへ speed m/秒で飛びながら 0.5 秒ごとに下へ射る。liftOut で降りる * 天啓聖者（2026-12-31 の 14 回目。動きは tools/characters/seisai_moves.py の tk2_）：
 *   judge 斷罪・judge2 大斷罪：casts の秒に左の拳から光の鎖を投げる（reach m の中の敵へ、speed m/秒で追う。当たると武器の chainDmg 倍の軽い傷・聖を chainBuildup・
 *     打つまで足が止まる＝pin）。避けられた・ジャストガードで弾かれたら、鎖は消えて技も終わる。dashes（[始め, 終わり]）の間に、鎖に引かれるように
 *     相手のまわりを回って背中の behind m 後ろへ（半ばで swing m 外へふくらむ）。最後の 1 人は背刺を取れれば背刺、ほかは smites の秒に
 *     鎚矛で打つ（背中側から back 倍・前から dmg 倍。聖を buildup）。大斷罪は 2 本目の鎖で 2 人目へ（いなければ同じ敵へもう一度）
 */
export const ARTS = {
  dive: { clipIn: 'sh2_dive_in', inTime: 0.4, clipOut: 'sh2_dive_out', outTime: 0.8667, depth: -1.1, hide: [0.2, 0.1], speed: 14, swimMax: 0.8, behind: 0.9,
    thrust: 0.24, thrustReach: 2.2, next: 0.5, dmg: 1.6, back: 2.4, buildup: 40, push: 1.0, stun: 0.6, reach: 8, armor: null,
    liftIn: [[0.06, 0], [0.26, -0.35], [0.40, -1.1]], liftOut: [[0, -1.1], [0.12, -0.6], [0.24, 0.35], [0.34, 0.25], [0.46, 0]] },
  mirror: { clip: 'sh2_mirror', time: 1.3, open: [0.09, 1.08], arc: 180, recoil: 1.2, stun: 0.9, wet: 25, just: 1.2, armor: 'heavy' },
  surf: { clip: 'sh2_surf', time: 1.0, go: [0.08, 0.82, 10], aim: 50, aimReach: 14, width: 1.5, dmg: 0.9, push: 2.5, stun: 0.8, buildup: 35, armor: 'super' },
  dragon: { clip: 'sh2_dragon', time: 1.6, hits: [0.44, 0.96], go: [0.24, 0.96, 1.4], reach: 10, arc: 50, dmg: 1.3, push: 1.5, armor: 'heavy' },
  sphere: { clipIn: 'sh2_sphere_in', inTime: 0.4667, clipHold: 'sh2_sphere_hold', hold: 3, minHold: 0.5, clipOut: 'sh2_sphere_out', outTime: 0.8, burst: 0.12, guardFrom: 0.15,
    radius: 4.5, dmg: 1.2, push: 3, stun: 0.9, buildup: 60, recoil: 1.6, wet: 25, just: 1.2, armor: 'super' },
  tide: { clip: 'sh2_tide', time: 1.8, go: [0.30, 1.46, 14], aimReach: 16, ride: [0.34, 1.24], width: 2.0, carry: 3, dmg: 0.7, buildup: 50, slam: 1.46, slamR: 3.5, slamDmg: 1.6,
    lift: [[0.30, 0], [0.42, 0.9], [0.56, 1.4], [1.24, 1.5], [1.34, 2.1], [1.40, 1.6], [1.46, 0]], armor: 'super' },
  // 紫電劍聖（6 回目）
  cage: { clip: 'sd2_cage', time: 1.3, at: 0.34, radius: 3, dmg: 0.6, buildup: 30, numb: 1.5, life: 1.5, armor: 'heavy' },
  prison: { clip: 'sd2_cage', time: 1.3, at: 0.34, radius: 6, dmg: 0.4, buildup: 20, numb: 1.0, life: 3, every: 0.4, boltDmg: 0.35, boltBuildup: 18, armor: 'heavy' },
  throw: { clip: 'sd2_throw', time: 0.7333, release: [0.30], reach: 12, speed: 34, dmg: 0.8, buildup: 25, numb: 0.45, dash: 38, stop: 0.9,
    cuts: [['sd2_n1', 0.7, 0.09]], cutDmg: 1.4, cutReach: 2.6, cutBuildup: 20, armor: null },
  throw2: { clip: 'sd2_throw2', time: 0.9667, release: [0.28, 0.52], reach: 12, speed: 34, dmg: 0.8, buildup: 25, numb: 0.45, dash: 38, stop: 0.9,
    cuts: [['sd2_n2', 0.6333, 0.21], ['sd2_n1', 0.7, 0.09]], cutDmg: 1.4, cutReach: 2.6, cutBuildup: 20, armor: null },
  thousand: { reach: 6, hop: 8, count: 3, speed: 36, pass: 1.4, width: 1.6, dmg: 0.9, buildup: 30, numb: 0.45, away: 3, clipOut: 'sd2_flash', outTime: 0.6667, armor: null },
  boltback: { reach: 8, dash: 40, behind: 1.1, stab: ['sd2_h1_out', 0.6, 0.15], dmg: 1.6, back: 2.2, buildup: 30, push: 0.8, stun: 0.5, next: 0.42,
    clipOut: 'sd2_flash', outTime: 0.6667, armor: null },
  // 巖嶽槍王（8 回目）
  crack: { clip: 'gk2_crack', time: 1.0, at: 0.34, ahead: 0.8, len: 10, speed: 24, width: 1.6, dmg: 0.8, buildup: 35, pin: 1.0, armor: 'heavy' },
  vault: { clip: 'gk2_vault', time: 1.27, reach: 8, run: 'gk2_lead', runSpeed: 15, runMax: 0.42, near: 2.4, plant: 0.22, land: 0.62, h: 1.35, apex: 0.45,
    turn: [0.30, 0.56], behind: 1.1, dmg: 1.6, back: 2.4, buildup: 30, push: 1.0, stun: 0.6, next: 0.95, armor: 'heavy' },
  spear: { clip: 'gk2_throw', time: 0.9, release: 0.38, reach: 15, speed: 30, dmg: 1.3, buildup: 25, clipPull: 'gk2_pull', pullTime: 0.73, drag: [0.04, 0.36], stop: 1.8,
    catchAt: 0.40, back: [0.10, 0.34, 0.4], armor: null },
  quake: { clip: 'gk2_quake', time: 1.33, jump: [0.22, 0.63], h: 1.4, apex: 0.5, go: 1.8, at: 0.63, radius: 8, speed: 20, dmg: 1.3, buildup: 100, push: 1.6, stun: 0.8, armor: 'super' },
  fort: { clip: 'gk2_fort', time: 1.4, at: 0.36, radius: 5, segs: 14, height: 2.6, life: 8, hp: 160, dmg: 0.5, armor: 'heavy' },
  sky: { clip: 'gk2_sky', time: 1.3, release: 0.38, catchAt: 1.05, reach: 15, ahead: 8, radius: 4, drops: 12, rain: [0.60, 1.0], fall: 0.3, hitR: 1.1, dmg: 0.45, buildup: 14,
    armor: 'heavy' },
  // 紅焔鎚王（10 回目）
  crush: { clip: 'ko2_crush', time: 1.3, reach: 8, run: 'ko2_lead', runSpeed: 14, runMax: 0.45, near: 2.6, plant: 0.24, land: 0.64, h: 1.3, apex: 0.45,
    turn: [0.30, 0.58], behind: 1.2, dmg: 1.6, back: 2.4, buildup: 30, push: 1.2, stun: 0.6, next: 1.0, el: 'fire', ev: 'fireArt', armor: 'heavy' },
  roar: { clip: 'ko2_roar', time: 1.47, at: 0.45, radius: 4, dmg: 0.5, buildup: 25, push: 2.2, stun: 0.6, burn: [0.35, 1.3], armor: 'super' },
  rush: { clip: 'ko2_rush', time: 1.47, go: [0.12, 0.92, 8], aim: 50, aimReach: 10, near: 1.4, width: 1.4, passDmg: 0.6, passBuildup: 20, passPush: 1.2,
    hit: 1.0, hitReach: 2.4, arc: 120, dmg: 1.4, buildup: 25, launch: 1.0, trail: 1.6, armor: 'heavy' },
  hell: { clip: 'ko2_hell', time: 1.83, go: [0.14, 1.21, 12], aim: 50, aimReach: 14, pass: true, width: 1.6, passDmg: 0.8, passBuildup: 30, passPush: 2.0,
    hit: 1.28, hitReach: 2.6, arc: 140, dmg: 1.5, buildup: 35, launch: 1.2,
    wall: { life: 7, width: 1.0, height: 2.6, every: 0.5, dmg: 0.25, buildup: 20, block: true }, armor: 'super' },
  blast3: { clip: 'ko2_blast3', time: 1.9, hits: [0.32, 0.72, 1.20], ahead: [1.6, 1.6, 1.4], radius: [2.4, 3.2, 4.0], dmg: [0.8, 0.9, 1.3], buildup: [25, 25, 50],
    push: [1.0, 1.3, 2.0], jump: [0.84, 1.20], h: 1.0, apex: 0.5, go: 1.0, fires: 3, armor: 'super' },
  pillar: { clip: 'ko2_pillar', time: 1.67, at: 0.50, radius: 6, speed: 18, dmg: 1.2, buildup: 100, push: 2.2, stun: 0.7, life: 3.0, fires: 6, armor: 'super' },
  // 天翔弓聖（12 回目）
  hawk: { clip: 'ts2_hawk', time: 0.9333, at: 0.30, armor: null },
  shadow: { clip: 'ts2_shadow', time: 1.4, release: [0.22], swap: 0.36, reach: 14, speed: 40, dmg: 0.6, buildup: 15, dash: 34, behind: 1.0,
    stabs: [[0.66, 0.74, 0.20]], stabReach: 1.4, stabDmg: 1.3, back: 2.2, push: 1.0, stun: 0.6, armor: null },
  shadow2: { clip: 'ts2_shadow2', time: 1.8667, release: [0.17, 0.29], swap: 0.36, reach: 14, speed: 40, dmg: 0.6, buildup: 15, dash: 34, behind: 1.0,
    stabs: [[0.56, 0.36, 0.16], [1.10, 0.77, 0.16]], stabReach: 1.4, stabDmg: 1.3, back: 2.2, push: 1.0, stun: 0.6, armor: null },
  soar: { clip: 'ts2_soar', time: 1.7333, go: [0.14, 0.42, 4], aloftAt: 2, at: 0.86, down: 55, reach: 20, dmg: 1.6, buildup: 25,
    lift: [[0.14, 0], [0.24, 0.3], [0.42, 3.6], [0.62, 5.6], [0.86, 6], [1.0, 5.6], [1.14, 3.8], [1.34, 0]], armor: null },
  tornado: { clip: 'ts2_tornado', time: 1.4667, at: 0.42, radius: 5, life: 4.5, every: 0.5, pull: 6, core: 1.6, lift: 1.2, dmg: 0.15, buildup: 12, armor: 'heavy' },
  glide: { clipIn: 'ts2_glide_in', inTime: 0.6, clipHold: 'ts2_glide', hold: 4, clipOut: 'ts2_glide_out', outTime: 0.7333, go: [0, 0.6, 3], speed: 3.5, aloftAt: 2,
    down: 50, reach: 22, dmg: 1.0, buildup: 12,
    liftIn: [[0, 0], [0.12, 0.5], [0.6, 10]], liftHold: [[0, 10], [1, 10.4], [2, 10], [3, 10.4], [4, 10]], liftOut: [[0, 10], [0.5, 0.8], [0.7333, 0]], armor: null },  // 天啓聖者（14 回目）
  judge: { clip: 'tk2_judge', time: 1.5, casts: [0.16], dashes: [[0.40, 0.76]], smites: [0.90], reach: 10, speed: 60, chainDmg: 0.15, chainBuildup: 10,
    behind: 1.0, swing: 0.6, smiteReach: 1.9, dmg: 1.6, back: 2.2, buildup: 30, push: 1.0, stun: 0.6, armor: 'super' },
  judge2: { clip: 'tk2_judge2', time: 2.4333, casts: [0.16, 1.14], dashes: [[0.40, 0.76], [1.26, 1.60]], smites: [0.90, 1.76], reach: 10, speed: 60, chainDmg: 0.15, chainBuildup: 10,
    behind: 1.0, swing: 0.6, smiteReach: 1.9, dmg: 1.6, back: 2.2, buildup: 30, push: 1.0, stun: 0.6, armor: 'super' },
};

// 段を作る（足りない項目はふつうの値）
const step = (o) => ({ dmg: 1, reach: 2.1, arc: 110, power: 'l', stamina: 12, leap: 0, ...o, chain: o.chain ?? Math.min(o.time - 0.1, (o.hits?.at(-1) ?? 0.3) + 0.2) });

/**
 * 6 人の技。2 回目から 1 人ずつ新しい動きに替える（蒼溟聖騎は 2026-12-29 に sh2_、紫電劍聖は同じ日に sd2_、巖嶽槍王は 2026-12-30 に gk2_、紅焔鎚王は同じ日に ko2_、天翔弓聖は同じ日に ts2_、天啓聖者は 2026-12-31 に tk2_ へ替えた）。
 * sub：副ボタンの名前、guardClip：防禦の構えの動き（模型に guard が無い天翔弓聖だけ）、lead：跳ぶ間の動き（構え）
 */
export const KITS = {
  // ===================== 蒼溟聖騎（片手劍・中楯・水）：楯で崩し、水で濡らし、波で囲みを払う =====================
  shield: {
    // 動きは tools/characters/soumei_moves.py（sh2_。2026-12-29。当たる時刻は動きの中で刃・楯が当たる所）
    sub: '楯擊', lead: 'sh2_lead',
    n: [
      step({ name: '躍斬', clip: 'sh2_n1', time: 0.8, hits: [0.16], dmg: 1.3, reach: 2.3, arc: 110, power: 'h', stamina: 14, leap: 7, fx: { el: 'water', buildup: 12 } }),
      step({ name: '追斬', clip: 'sh2_n2', time: 0.73, hits: [0.24], dmg: 1.05, reach: 2.1, arc: 120, stamina: 12, leap: 1.5, fx: { el: 'water', buildup: 10 } }),
      step({ name: '潮楯', clip: 'sh2_n3', time: 0.73, hits: [0.3], dmg: 0.8, reach: 4, arc: 60, stamina: 12, fx: { el: 'water', buildup: 25, guard: [0, 0.42] } }),
      step({ name: '渦斬', clip: 'sh2_n4', time: 1.0, hits: [0.42], dmg: 1.1, reach: 2.3, arc: 360, stamina: 16, leap: 1, chain: 0.8, fx: { el: 'water', buildup: 15 } }),
      step({ name: '海裂', clip: 'sh2_n5', time: 1.2, hits: [0.32], dmg: 1.6, reach: 3.2, arc: 70, power: 'h', stamina: 18, leap: 1, chain: 0.9 }),
    ],
    h: [
      // 水玉：溜めを離すと、敵へ跳びかかって楯の面を地面へ叩きつける（利用者の指示 2026-12-29「その場ではなく、敵目掛けて飛びかかり、地面に叩きつける」）
      step({ name: '水玉', clip: 'sh2_h1_out', time: 1.4, hits: [0.62], dmg: 1.2, reach: 3.2, arc: 360, power: 'h', stamina: 20, leap: 6, chain: 1.0,
        jump: { at: [0.1, 0.62], h: 1.2, apex: 0.54, go: 3 },
        charge: { in: 'sh2_h1_in', hold: 'sh2_h1_hold', full: 1.0, dmg: [1.0, 1.8] }, fx: { push: 2.4, el: 'water', buildup: 20 } }),
      step({ name: '水柱', clip: 'sh2_h2', time: 1.17, hits: [0.56], dmg: 1.3, reach: 2.6, arc: 60, power: 'h', stamina: 18, leap: 3, chain: 0.85, fx: { launch: 1.2, el: 'water', buildup: 30 } }),
      step({ name: '大渦', clip: 'sh2_h3', time: 1.67, hits: [0.48, 1.06], dmg: [0.9, 1.2], reach: 3.5, arc: 360, power: ['l', 'h'], stamina: 22, chain: 1.3, fx: { pull: 1.2, el: 'water', buildup: 35 } }),
    ],
    s: [
      step({ name: '楯擊', clip: 'sh2_s1', time: 0.73, hits: [0.3], dmg: 0.5, reach: 1.6, arc: 100, power: 'h', stamina: 14, leap: 3, fx: { drain: 30 } }),
      step({ name: '楯押', clip: 'sh2_s2', time: 0.73, hits: [0.3], dmg: 0, reach: 1.5, arc: 80, stamina: 14, leap: 1, fx: { push: 2, drain: 20 } }),
      // 楯落：高く跳んで落ち、楯の縁を地面へ叩きつける（利用者の指示 2026-12-29「高く飛んで落下するように」）
      step({ name: '楯落', clip: 'sh2_s3', time: 1.4, hits: [0.8], dmg: 0.9, reach: 1.7, arc: 100, power: 'h', stamina: 18, leap: 3, chain: 1.0,
        jump: { at: [0.22, 0.8], h: 1.75, apex: 0.48, go: 1.5 }, fx: { topple: true, drain: 25 } }),
    ],
    // 特殊・特式（2026-12-29 の 4 回目）：水鞭は操（game/controls.js）、ほかは game/hero-arts.js（art の名前で ARTS の数を使う）
    sp: [
      { name: '水鞭', kind: 'ctrl', cd: 14 },
      { name: '潜潮', kind: 'fatal', art: 'dive', chain: 1, cd: 20 },
      { name: '水鏡', kind: 'art', art: 'mirror', cd: 18 },
      { name: '奔流', kind: 'art', art: 'surf', cd: 16 },
    ],
    ex: [
      { name: '水龍鞭', kind: 'art', art: 'dragon', cd: 7 },
      { name: '深淵潜', kind: 'fatal', art: 'dive', chain: 3, reach: 12, cd: 12 },
      { name: '天水鏡', kind: 'art', art: 'sphere', cd: 9 },
      { name: '大海流', kind: 'art', art: 'tide', cd: 8 },
    ],
    combos: [
      { name: '崩陣', seq: 'nsnsn', fin: 'break', note: '海裂が防禦を砕き、相手は無防備に' },
      { name: '渦潮', seq: 'nnnnn', fin: 'wide', note: '海裂がまわり全部へ届く' },
      { name: '濡潮', seq: 'hnh', fin: 'fill', note: '大渦で濡が満ちる' },
      { name: '斷潮', seq: 'shs', fin: 'down', note: '楯落で倒れた相手に致命' },
    ],
  },
  // ===================== 紫電劍聖（雙劍・雷）：稲妻の一歩で敵から敵へ跳び、一体ずつ斬り伏せる =====================
  sword: {
    // 動きは tools/characters/shiden_moves.py（sd2_。2026-12-29 の 6 回目。当たる時刻は動きの中で刃・足の先が前を通る所。作業用の場所の m22/quick.py の MEASURE で測った）
    sub: '蹴擊', lead: 'sd2_lead',
    n: [
      step({ name: '迅斬', clip: 'sd2_n1', time: 0.7, hits: [0.09], dmg: 1.3, reach: 2.3, arc: 220, power: 'h', stamina: 12, leap: 9, chain: 0.42, fx: { el: 'thunder', buildup: 10 } }),
      step({ name: '右袈裟', clip: 'sd2_n2', time: 0.63, hits: [0.21], dmg: 0.9, reach: 2.1, arc: 110, stamina: 9, leap: 1.5, chain: 0.34 }),
      step({ name: '左薙', clip: 'sd2_n3', time: 0.67, hits: [0.19], dmg: 0.9, reach: 2.1, arc: 140, stamina: 9, leap: 1, chain: 0.34 }),
      // 回斬：跳んで体を傾け、宙で 1 回転（回る技の決まり「跳んで斜めに回る」）
      step({ name: '回斬', clip: 'sd2_n4', time: 0.93, hits: [0.32, 0.45], dmg: [0.8, 0.9], reach: 2.3, arc: 360, stamina: 14, leap: 1.5, chain: 0.7,
        jump: { at: [0.22, 0.58], h: 0.75, apex: 0.45, go: 1.5 } }),
      step({ name: '十字斬', clip: 'sd2_n5', time: 0.93, hits: [0.28], dmg: 1.5, reach: 2.2, arc: 90, power: 'h', stamina: 14, leap: 2, fx: { el: 'thunder', buildup: 30 } }),
    ],
    h: [
      // 雷溜：交差させた切っ先で前へ突き抜け、抜けざまに斬り開く（相手の体を抜けて pass m 先まで。溜めるほど遠く＝charge.far。溜めなくても 5.5 m）
      step({ name: '雷溜', clip: 'sd2_h1_out', time: 0.87, hits: [0.15], dmg: 1.3, reach: 2.6, arc: 360, power: 'h', stamina: 18, leap: 8, chain: 0.6,
        jump: { at: [0.04, 0.26], h: 0, apex: 0.5, go: 5.5, pass: 2.0 },
        charge: { in: 'sd2_h1_in', hold: 'sd2_h1_hold', full: 1.0, dmg: [1.2, 1.9], far: [5.5, 8] }, fx: { el: 'thunder', buildup: 20 } }),
      // 雙旋：右へ巻いて溜め、左へ一気に 2 回転（回る技の決まり「回る瞬間だけ速く」。1 回転 0.2 秒）
      step({ name: '雙旋', clip: 'sd2_h2', time: 1.13, hits: [0.30, 0.43, 0.50, 0.62], dmg: [0.5, 0.5, 0.55, 0.7], reach: 2.4, arc: 360, power: ['l', 'l', 'l', 'h'], stamina: 20, chain: 0.92 }),
      // 雷墜：高く跳んで、落ちながら 2 本を地面へ突き立てる
      step({ name: '雷墜', clip: 'sd2_h3', time: 1.5, hits: [0.82], dmg: 1.6, reach: 4, arc: 360, power: 'h', stamina: 22, leap: 3, chain: 1.2,
        jump: { at: [0.20, 0.82], h: 2.2, apex: 0.55, go: 2 }, fx: { el: 'thunder', buildup: 45 } }),
    ],
    s: [
      step({ name: '雷脚', clip: 'sd2_s1', time: 0.8, hits: [0.26], dmg: 0.6, reach: 1.7, arc: 90, power: 'h', stamina: 12, leap: 3, chain: 0.56,
        jump: { at: [0.10, 0.42], h: 0.5, apex: 0.45, go: 2.5 }, fx: { drain: 30 } }),
      step({ name: '旋脚', clip: 'sd2_s2', time: 0.83, hits: [0.23], dmg: 0.6, reach: 1.8, arc: 160, stamina: 10, leap: 1, chain: 0.56, fx: { push: 1.6 } }),
      // 踵落：跳んで伸ばした右脚を振り上げ、落ちながら踵を落とす
      step({ name: '踵落', clip: 'sd2_s3', time: 1.07, hits: [0.5], dmg: 0.8, reach: 1.7, arc: 90, power: 'h', stamina: 12, leap: 1.5,
        jump: { at: [0.14, 0.62], h: 1.0, apex: 0.45, go: 1.2 }, fx: { topple: true } }),
    ],
    // 特殊・特式（2026-12-29 の 6 回目）：雷步は操（game/controls.js）、ほかは game/hero-arts.js（art の名前で ARTS の数を使う）
    sp: [
      { name: '雷籠', kind: 'art', art: 'cage', cd: 16 },            // 2 本を地に突き立て、まわり 3 m に雷の籠（1.5 秒しびれる）
      { name: '迅雷背', kind: 'fatal', art: 'boltback', chain: 1, cd: 18 },   // 稲妻で背後へ回り、2 本で背中を刺す
      { name: '雷步', kind: 'ctrl', cd: 12 },                         // 稲妻で後ろへ 6 m 退き、元いた所に雷（controls.js）
      { name: '投雷', kind: 'art', art: 'throw', cd: 14 },            // 右の剣を雷にして投げ、刺さった敵へ跳んで斬る
    ],
    ex: [
      { name: '雷獄', kind: 'art', art: 'prison', cd: 8 },            // 雷の籠が大きくなり（6 m）、中に雷が落ち続ける（3 秒）
      { name: '紫電背', kind: 'fatal', art: 'boltback', chain: 2, cd: 10 },   // 刺したら稲妻のまま次の敵へ（最後の 1 人に背刺）
      { name: '千雷步', kind: 'art', art: 'thousand', cd: 7 },         // 近くの敵 3 体の間を稲妻で抜けて斬り、離れた所へ着く
      { name: '霆投', kind: 'art', art: 'throw2', cd: 8 },            // 2 本とも投げ、2 体へ続けて跳んで斬る
    ],
    combos: [
      { name: '雷連', seq: 'nnnnn', fin: 'double', note: '十字斬の傷が 2 倍' },
      { name: '雷崩', seq: 'nsn', fin: 'break', note: '左薙が防禦を崩す' },
      { name: '痺雷', seq: 'hhh', fin: 'fill', note: '雷痺が満ちる（無防備＝致命へ）' },
      { name: '雷渦', seq: 'nnhnn', fin: 'wide', note: '十字斬の雷がまわりへ広がる' },
    ],
  },
  // ===================== 巖嶽槍王（斧槍・地・重い）：長い柄で間合いを支配し、岩で足を止めて仕留める =====================
  //   動きは tools/characters/gangaku_moves.py（gk2_。2026-12-30 の 8 回目。当たる時刻は斧の刃・穂先・石突き・足が前を通る所。作業用の場所の m22/quick.py の MEASURE で測った）。
  //   跳ぶ高さ・進む長さは、動作監督の画面で見てもらった物と同じ
  polearm: {
    sub: '柄擊', lead: 'gk2_lead',
    n: [
      // 跳穿：石突きを後ろの地に突いて跳び、宙で頭の上へ掲げ、着地と同時に前下へ突き下ろす（穂先が届く所＝相手の 1.8 m 手前へ降りる）
      step({ name: '跳穿', clip: 'gk2_n1', time: 1.27, hits: [0.62], dmg: 1.4, reach: 3.1, arc: 50, power: 'h', stamina: 16, leap: 6, chain: 0.95,
        jump: { at: [0.20, 0.62], h: 1.25, apex: 0.55, go: 2, near: 1.8 }, fx: { el: 'earth', buildup: 12 } }),
      step({ name: '薙払', clip: 'gk2_n2', time: 0.87, hits: [0.26], dmg: 1.0, reach: 2.9, arc: 220, stamina: 12, leap: 1, chain: 0.52 }),
      step({ name: '返突', clip: 'gk2_n3', time: 0.73, hits: [0.24], dmg: 1.1, reach: 4, arc: 34, stamina: 12, leap: 1.5, chain: 0.46 }),
      // 車輪：右へ巻いて溜め、左へ一気に 1 回転（回る技の決まり「回る瞬間だけ速く」。0.30 秒で 1 回転）
      step({ name: '車輪', clip: 'gk2_n4', time: 0.93, hits: [0.29, 0.50], dmg: [0.6, 0.7], reach: 3.0, arc: 360, stamina: 14, chain: 0.66 }),
      // 地穿：前の地面へ突き立てると、前へ 8 m 岩の槍が走る（spikes：岩の槍の見た目）
      step({ name: '地穿', clip: 'gk2_n5', time: 1.13, hits: [0.34], dmg: 1.6, reach: 8, arc: 26, power: 'h', stamina: 18, chain: 0.9,
        fx: { launch: 1.0, el: 'earth', buildup: 25, spikes: true } }),
    ],
    h: [
      // 岩突：溜めて突進し、両手で突き込む（溜めるほど遠く＝charge.far。溜めなくても 5 m）
      step({ name: '岩突', clip: 'gk2_h1_out', time: 0.93, hits: [0.26], dmg: 1.6, reach: 3.2, arc: 40, power: 'h', stamina: 20, leap: 8, chain: 0.55,
        jump: { at: [0.05, 0.30], h: 0, apex: 0.5, go: 5, near: 1.7 },
        charge: { in: 'gk2_h1_in', hold: 'gk2_h1_hold', full: 1.0, dmg: [1.4, 2.1], far: [5, 8] }, fx: { drain: 35, el: 'earth', buildup: 20 } }),
      // 大薙：右の後ろの低い所へ溜め、左へ一気に 1 回転（0.27 秒）。腕も前へ振り抜く
      step({ name: '大薙', clip: 'gk2_h2', time: 1.1, hits: [0.39, 0.56], dmg: [0.7, 0.9], reach: 3.1, arc: 360, power: ['l', 'h'], stamina: 20, leap: 1, chain: 0.8,
        fx: { el: 'earth', buildup: 30 } }),
      // 千岩：縦に持ち上げて小さく跳び、石突きを足もとへ叩きつけると、まわりから岩の槍
      step({ name: '千岩', clip: 'gk2_h3', time: 1.13, hits: [0.40], dmg: 1.4, reach: 4, arc: 360, power: 'h', stamina: 22, chain: 0.85,
        jump: { at: [0.10, 0.40], h: 0.4, apex: 0.55, go: 0 }, fx: { el: 'earth', buildup: 45, spikes: true } }),
    ],
    s: [
      // 石突：振り向かずに石突きで真後ろを突き（face 180＝後ろ向きの当たり）、返して前を払う
      step({ name: '石突', clip: 'gk2_s1', time: 0.87, hits: [0.22, 0.44], dmg: [0.7, 0.6], reach: [2.4, 2.8], arc: [120, 160], face: [180, 0], stamina: 12, chain: 0.6,
        fx: { drain: 20 } }),
      step({ name: '柄打', clip: 'gk2_s2', time: 0.8, hits: [0.27], dmg: 0.8, reach: 2.2, arc: 70, power: 'h', stamina: 12, leap: 1, chain: 0.52, fx: { launch: 1.0 } }),
      // 棒跳：穂先を前の地面に突いて棒高跳びのように跳び、両足で踏みつける（相手のすぐ前へ降りる）
      step({ name: '棒跳', clip: 'gk2_s3', time: 1.2, hits: [0.60], dmg: 1.0, reach: 2.0, arc: 90, power: 'h', stamina: 18, leap: 2.5, chain: 0.95,
        jump: { at: [0.24, 0.62], h: 1.25, apex: 0.5, go: 2, near: 0.7 }, fx: { topple: true } }),
    ],
    // 特殊・特式（2026-12-30 の 8 回目）：岩壁は操（game/controls.js）、ほかは game/hero-arts.js（art の名前で ARTS の数を使う）
    sp: [
      { name: '地走', kind: 'art', art: 'crack', cd: 16 },             // 石突きで地を突き、前へ 10 m 地割れ（1 秒足が止まる・重が溜まる）
      { name: '越背', kind: 'fatal', art: 'vault', chain: 1, cd: 20 },  // 斧槍を支えに相手を跳び越え、着地と同時に背中を突く
      { name: '岩壁', kind: 'ctrl', cd: 20 },                          // 後ろへ跳び退き、前に岩の壁
      { name: '投槍', kind: 'art', art: 'spear', cd: 16 },             // 斧槍を投げ、岩の鎖で手もとへ戻す（当たった敵を引き寄せる）
    ],
    ex: [
      { name: '大地割', kind: 'art', art: 'quake', cd: 8 },            // 跳んで叩きつけ、まわり 8 m へ地割れ（重が満ちる）
      { name: '越嶽背', kind: 'fatal', art: 'vault', chain: 2, cd: 12 }, // 続けて 2 体まで跳び越えて突く（最後の 1 人に背刺）
      { name: '岩城', kind: 'art', art: 'fort', cd: 10 },              // まわり 5 m を岩の壁で囲み、中の敵と 1 対 1 に（8 秒）
      { name: '岩槍雨', kind: 'art', art: 'sky', cd: 8 },              // 斧槍を空へ投げると、半径 4 m に岩の槍が雨のように降る
    ],
    combos: [
      { name: '千槍', seq: 'nnnnn', fin: 'wide', note: '地穿の岩の槍が遠くまで伸びる' },
      { name: '崩岩', seq: 'nsns', fin: 'break', note: '棒跳が防禦を崩す' },
      { name: '重岩', seq: 'hsh', fin: 'fill', note: '重が満ちる' },
      { name: '岩獄', seq: 'nhnhn', fin: 'wide', note: '地穿の岩の槍がまわり全部に立つ' },
    ],
  },
  // ===================== 紅焔鎚王（戰鎚・炎・いちばん重い）：飛び込んで叩き潰し、炎で焼き尽くす =====================
  //   動きは tools/characters/kouen_moves.py（ko2_。2026-12-30 の 10 回目。当たる時刻は鎚の頭が速く通る所。作業用の場所の m22/quick.py の MEASURE で測った）。
  //   跳ぶ高さ・進む長さは、動作監督の画面で見てもらった物と同じ
  blunt: {
    sub: '體擊', lead: 'ko2_lead',
    n: [
      // 跳碎：深く沈んで全身で跳び、宙で背中へ振りかぶって、着地と同時に前の地面ごと叩き潰す（鎚の頭が届く所＝相手の 1.3 m 手前へ降りる）
      step({ name: '跳碎', clip: 'ko2_n1', time: 1.4, hits: [0.70], dmg: 1.5, reach: 2.6, arc: 80, power: 'h', stamina: 22, leap: 5, chain: 1.05,
        jump: { at: [0.24, 0.70], h: 1.2, apex: 0.5, go: 2, near: 1.3 }, fx: { el: 'fire', buildup: 12, flames: 'burst' } }),
      step({ name: '薙擊', clip: 'ko2_n2', time: 0.93, hits: [0.31], dmg: 1.0, reach: 2.3, arc: 150, stamina: 20, leap: 1, chain: 0.6 }),
      step({ name: '返擊', clip: 'ko2_n3', time: 0.87, hits: [0.26], dmg: 1.0, reach: 2.3, arc: 140, stamina: 20, leap: 1, chain: 0.55 }),
      // 旋擊：右の後ろの低い所へ溜め、左足を軸に一気に 1 回転（回る技の決まり「回る瞬間だけ速く」。0.23 秒で 1 回転）
      step({ name: '旋擊', clip: 'ko2_n4', time: 1.0, hits: [0.34], dmg: 1.3, reach: 2.5, arc: 360, power: 'h', stamina: 24, leap: 0.5, chain: 0.7 }),
      // 天墜：頭の上へ振りかぶって伸び上がり（小さく跳ぶ）、真上から前の地面へ叩きつけると、まわり 3 m が爆ぜる
      step({ name: '天墜', clip: 'ko2_n5', time: 1.27, hits: [0.42], dmg: 1.7, reach: 3, arc: 360, power: 'h', stamina: 26, leap: 0.5, chain: 0.95,
        jump: { at: [0.14, 0.42], h: 0.3, apex: 0.55, go: 0.5, near: 1.2 }, fx: { el: 'fire', buildup: 25, flames: 'ring' } }),
    ],
    h: [
      // 灼溜：頭を右の後ろの地面すれすれへ下げて炎を溜め、右の後ろから頭の上へ大きく弧を描いて叩きつける（溜めるほど大きく爆ぜる）
      step({ name: '灼溜', clip: 'ko2_h1_out', time: 1.2, hits: [0.40], dmg: 1.5, reach: 2.5, arc: 90, power: 'h', stamina: 24, leap: 1, chain: 0.85,
        charge: { in: 'ko2_h1_in', hold: 'ko2_h1_hold', full: 1.2, dmg: [1.5, 2.4] }, fx: { el: 'fire', buildup: 30, flames: 'burst' } }),
      // 炎渦：0.24 秒溜め、左へ一気に 2 回転（1 回転 0.21 秒）。腰より低い所を払う
      step({ name: '炎渦', clip: 'ko2_h2', time: 1.3, hits: [0.36, 0.58], dmg: [0.8, 0.9], reach: 2.6, arc: 360, power: ['l', 'h'], stamina: 26, chain: 0.9,
        fx: { el: 'fire', buildup: 15, flames: 'swirl' } }),
      // 噴火：右肩から担ぎ上げて左膝を上げ、踏みしめて叩きつけると、前へ火柱が 3 本（6 m）
      step({ name: '噴火', clip: 'ko2_h3', time: 1.3, hits: [0.44], dmg: 1.5, reach: 6, arc: 40, power: 'h', stamina: 28, chain: 1.0, fx: { el: 'fire', buildup: 45, flames: 'pillars' } }),
    ],
    s: [
      // 肩當：戰鎚を右の腰の後ろへ低く引き、左肩を前へ低く構えて 3 m 蹴り出し、左肩からぶつかる
      step({ name: '肩當', clip: 'ko2_s1', time: 0.9, hits: [0.30], dmg: 0.6, reach: 1.6, arc: 90, power: 'h', stamina: 16, leap: 3, chain: 0.6,
        jump: { at: [0.12, 0.30], h: 0, apex: 0.5, go: 2.5, near: 0.5 }, fx: { drain: 40 } }),
      step({ name: '柄突', clip: 'ko2_s2', time: 0.73, hits: [0.22], dmg: 0.6, reach: 1.8, arc: 60, power: 'h', stamina: 14, leap: 1, chain: 0.5, fx: { drain: 25 } }),
      // 掴投：左手で首元をつかみ（0.24 秒・軽い）、持ち上げて前の地面へ叩きつける（0.70 秒。よろめいた相手は倒れて無防備）
      step({ name: '掴投', clip: 'ko2_s3', time: 1.33, hits: [0.24, 0.70], dmg: [0.2, 1.0], reach: [1.6, 1.9], arc: [70, 90], power: ['l', 'h'], stamina: 20, leap: 1, chain: 1.0,
        fx: { topple: true } }),
    ],
    // 特殊・特式（2026-12-30 の 10 回目）：爆炎は操（game/controls.js）、ほかは game/hero-arts.js（art の名前で ARTS の数を使う）
    sp: [
      { name: '爆炎', kind: 'ctrl', cd: 14 },                          // 右肩へ担いで斜めに叩きつけ、前の地面が爆ぜる（半径 2.8 m）
      { name: '焦背', kind: 'fatal', art: 'crush', chain: 1, cd: 20 },  // 跳んで宙で振り向き、背中の後ろへ降りながら押し潰す
      { name: '咆焔', kind: 'art', art: 'roar', cd: 18 },              // 雄叫びで体から炎を吹き上げ、まわり 4 m を押し返す・矢が燃え落ちる
      { name: '炎走', kind: 'art', art: 'rush', cd: 16 },              // 倒した向きへ 8 m 突っ走ってかち上げる。通った道が燃える
    ],
    ex: [
      { name: '大爆炎', kind: 'art', art: 'blast3', cd: 8 },           // 3 回続けて叩き、だんだん広く爆ぜる（半径 4 m まで）
      { name: '灼背', kind: 'fatal', art: 'crush', chain: 2, cd: 12 },  // 続けて 2 体まで押し潰す（最後の 1 人に背刺）
      { name: '天焔', kind: 'art', art: 'pillar', cd: 10 },            // 天まで届く炎の柱。まわり 6 m の火炎が満ちる
      { name: '焔獄走', kind: 'art', art: 'hell', cd: 10 },            // 12 m 突き抜け、通った後に炎の壁（敵を分ける）
    ],
    combos: [
      { name: '灼天', seq: 'nnnnn', fin: 'wide', note: '天墜が大きな爆発に' },
      { name: '碎鎧', seq: 'nsn', fin: 'break', note: '返擊が防禦を砕く' },
      { name: '業火', seq: 'hhh', fin: 'fill', note: '火炎が満ちる' },
      { name: '爆碎', seq: 'shs', fin: 'down', note: '叩きつけた相手は無防備に' },
    ],
  },
  // ===================== 天翔弓聖（長弓・短劍・風・いちばん身軽）：風で跳び込んで斬り、蹴り離して射抜く =====================
  //   通常・副は短劍、強は弓（押したボタンに合わせて、ひとりでに持ち替える）。蹴りの動きはまだ無いので、短劍の動きを使い回す
  archer: {
    // 動きは tools/characters/hayate_moves.py の build（ts2_。2026-12-30 の 12 回目。当たる時刻は動きの中で刃・足が当たる所・矢を放つ所）。
    // 短劍の技は右手に短劍、弓の技は左手に長弓。技の途中で持ち替える物は swap（[秒, 'primary' 弓 | 'sidearm' 短劍]）
    // draw：引絞（強 1）の弓を引く動き（in 引き始め → hold 引ききって構える → out 放つ）。前の draw・shoot の代わり（引く秒・歩きながら引けるのは前のまま）
    sub: '蹴擊', lead: 'ts2_lead', guardClip: 'dg_c1_hold',
    draw: { in: 'ts2_h1_in', hold: 'ts2_h1_hold', out: 'ts2_h1_out' },
    n: [
      // 風穿：風に乗って低く飛び（lead の構え）、着地の勢いで突き込み、刺したまま手首をひねって引き抜く
      step({ name: '風穿', clip: 'ts2_n1', time: 0.93, hits: [0.14], dmg: 1.4, reach: 1.8, arc: 40, power: 'h', stamina: 10, leap: 8, chain: 0.72, fx: { el: 'wind', buildup: 12, gust: 'pierce' } }),
      step({ name: '斜斬', clip: 'ts2_n2', time: 0.57, hits: [0.18], dmg: 1.0, reach: 1.6, arc: 100, stamina: 8, leap: 1, chain: 0.30 }),
      step({ name: '斬上', clip: 'ts2_n3', time: 0.6, hits: [0.17], dmg: 1.0, reach: 1.6, arc: 100, stamina: 8, leap: 1, chain: 0.31 }),
      // 旋斬：前へ跳んで、体を斜めに傾けたまま宙で 2 回転（回る技の決まり「跳んで斜めに回って切り刻む」）
      step({ name: '旋斬', clip: 'ts2_n4', time: 0.97, hits: [0.31, 0.48], dmg: [0.9, 1.0], reach: 1.9, arc: 360, stamina: 10, leap: 1.5, chain: 0.80,
        jump: { at: [0.21, 0.68], h: 0.7, apex: 0.45, go: 1.5, near: 0.9 }, fx: { gust: 'spin' } }),
      // 蹴射：前蹴りで押し離し、その反動で後ろへ跳び（back m）、宙で弓へ持ち替えて斜め下へ射る（down 度）
      step({ name: '蹴射', clip: 'ts2_n5', time: 1.27, hits: [0.20], dmg: 1.0, reach: 1.7, arc: 110, stamina: 10, chain: 0.95, swap: [0.36, 'primary'],
        jump: { at: [0.26, 0.84], h: 1.1, apex: 0.4, back: 3 }, fx: { shots: [0.60], down: 20, push: 1.2 } }),
    ],
    h: [
      { name: '引絞', bow: 'draw', stamina: 8, chain: 0 },
      // 三連：0.20・0.40・0.60 秒に射る（1 本ごとに少し下がる）
      step({ name: '三連', clip: 'ts2_h2', time: 0.97, hits: [], stamina: 12, chain: 0.75, fx: { shots: [0.20, 0.40, 0.60], el: 'wind', buildup: 12 } }),
      // 天翔射：真上へ跳んで後ろへ宙返りし（後ろへ 3 m）、頂で体が下を向いた所で、下へ 5 本を散らして射る
      step({ name: '天翔射', clip: 'ts2_h3', time: 1.3, hits: [], stamina: 16, chain: 1.1, jump: { at: [0.20, 1.04], h: 2.5, apex: 0.6, back: 3 },
        fx: { shots: [0.70], spread: 26, count: 5, down: 50, el: 'wind', buildup: 20 } }),
    ],
    s: [
      // 前蹴：駆け込んで跳び、宙で抱えた右足を相手の胸へ蹴り出す
      step({ name: '前蹴', clip: 'ts2_s1', time: 0.87, hits: [0.32], dmg: 0.6, reach: 1.6, arc: 60, power: 'h', stamina: 9, leap: 3, chain: 0.66,
        jump: { at: [0.12, 0.5], h: 0.55, apex: 0.5, go: 3, near: 0.8 }, fx: { drain: 30 } }),
      // 回蹴：左足を軸に 0.14 秒で 3/4 回り、勢いで後ろ蹴り（回る技の決まり「回る瞬間だけ速く」。後ろの敵にも当たる）
      step({ name: '回蹴', clip: 'ts2_s2', time: 0.8, hits: [0.27], dmg: 0.6, reach: 1.8, arc: 360, stamina: 10, chain: 0.60, fx: { push: 1.2 } }),
      // 踏跳：低く駆けて跳び、相手の頭を踏みつけ（0.28 秒。高さは lift の折れ線）、その足で蹴って高く跳び上がり、後ろへ宙返りして下がる（back＝[始め, 終わり, m]）
      step({ name: '踏跳', clip: 'ts2_s3', time: 1.1, hits: [0.28], dmg: 0.7, reach: 1.6, arc: 90, power: 'h', stamina: 10, leap: 2, chain: 0.9,
        jump: { at: [0.08, 0.84], move: 0.28, near: 0.5, back: [0.36, 0.84, 2],
          lift: [[0.08, 0], [0.18, 1.05], [0.28, 1.4], [0.36, 1.5], [0.56, 2.2], [0.72, 1.5], [0.84, 0]] }, fx: { topple: true } }),
    ],
    sp: [
      { name: '鷹眼', kind: 'hawk', art: 'hawk', cd: 30, time: 8 },
      { name: '影矢', kind: 'fatal', art: 'shadow', chain: 1, cd: 18, reach: 14 },   // 矢を放ち、刺さった相手の背後へ風になって移り、短劍で刺す
      { name: '旋風', kind: 'ctrl', cd: 16 },
      { name: '風翔', art: 'soar', cd: 14 },     // 風で真上へ 6 m 舞い上がり、宙で引き絞って下へ射る
    ],
    ex: [
      { name: '天眼', kind: 'hawk', art: 'hawk', cd: 15, time: 20, keen: 1.2 },   // 鷹眼が 20 秒・見えた敵の弱い所を突く（傷 1.2 倍）
      { name: '影連矢', kind: 'fatal', art: 'shadow2', chain: 2, cd: 10, reach: 14 },
      { name: '龍卷', art: 'tornado', cd: 12 },  // 大きな竜巻をその場に置く（前の案の「颶風」。コンボの名前と同じだったので替えた）
      { name: '凌雲', art: 'glide', cd: 12 },    // 風に乗って 4 秒宙を飛び、上から射続ける（前の案の「天翔」）
    ],
    combos: [
      { name: '疾風', seq: 'nnnnn', fin: 'double', note: '蹴射の傷が 2 倍' },
      { name: '天翔', seq: 'nhnhn', fin: 'wide', note: '蹴射がまわりへ散る' },
      { name: '颶風', seq: 'hhh', fin: 'fill', note: '崩が満ちる' },
      { name: '鷹落', seq: 'sns', fin: 'down', note: '踏まれた相手は無防備に' },
    ],
  },
  // ===================== 天啓聖者（鎚矛・護符・聖）：光で守りながら打ち、奇跡で癒やし、裁く =====================
  //   前の奇跡 7 つは、特殊（治癒・聖火彈・神罰雷）・特式（蘇生・淨炎・天光柱）・副（光壁）に入れた。致命の斷罪は前（全員そろえる）
  cleric: {
    // 動きは tools/characters/seisai_moves.py の build（tk2_。2026-12-31 の 14 回目。当たる時刻は動きの中で鎚矛・拳が当たる所）。
    // 右手に鎚矛「聖裁」、左の拳に護符「聖印」の鎖（tk2_ の技の間は護符が拳から下がる＝render/character-view.js の placeTalisman）。
    // fx.light：聖の光の見た目（render/ult-hero-fx.js の「天啓聖者の技」。slam 着地の光の輪・smite 天槌の光の柱・ring 光輪・pillar 聖柱・palm 光掌・back 背光）
    sub: '光擊', lead: 'tk2_lead',
    n: [
      // 光躍：飛びかかりの宙（lead の構え）から頭の上を越えて振り下ろし、着地と同時に地面ごと叩く
      step({ name: '光躍', clip: 'tk2_n1', time: 0.93, hits: [0.14], dmg: 1.4, reach: 2.0, arc: 80, power: 'h', stamina: 18, leap: 6, chain: 0.55,
        fx: { el: 'holy', buildup: 10, light: 'slam' } }),
      step({ name: '橫打', clip: 'tk2_n2', time: 0.87, hits: [0.32], dmg: 1.0, reach: 1.9, arc: 130, stamina: 16, leap: 1, chain: 0.50 }),
      step({ name: '返打', clip: 'tk2_n3', time: 0.87, hits: [0.25], dmg: 1.0, reach: 1.9, arc: 130, stamina: 16, leap: 1, chain: 0.48 }),
      step({ name: '打上', clip: 'tk2_n4', time: 1.07, hits: [0.38], dmg: 1.2, reach: 1.9, arc: 60, power: 'h', stamina: 18, leap: 0.5, chain: 0.62, fx: { launch: 1.0 } }),
      // 天槌：鎚矛を振り上げて跳び、膝を抱えて前へ宙返り（回る技の決まり「跳んで前へ進みながら回る」）、回り終わりに叩きつけて着地。まわり全部に光の柱
      step({ name: '天槌', clip: 'tk2_n5', time: 1.33, hits: [0.60], dmg: 1.6, reach: 3, arc: 360, power: 'h', stamina: 22, leap: 1.5, chain: 1.0,
        jump: { at: [0.20, 0.60], h: 1.5, apex: 0.45, go: 1.5, near: 1.0 }, fx: { el: 'holy', buildup: 30, light: 'smite' } }),
    ],
    h: [
      // 聖溜：鎚矛を頭の上へ掲げ、左の拳を鎚矛の頭へ差し上げて光を溜め（in → hold）、踏み込んで振り下ろす
      step({ name: '聖溜', clip: 'tk2_h1_out', time: 0.93, hits: [0.16], dmg: 1.4, reach: 2.2, arc: 100, power: 'h', stamina: 22, leap: 1, chain: 0.70,
        charge: { in: 'tk2_h1_in', hold: 'tk2_h1_hold', full: 1.0, dmg: [1.2, 2.0] }, fx: { el: 'holy', buildup: 20, light: 'slam' } }),
      // 光輪：胸の前に集めて小さく跳び、両腕を広げて 0.18 秒で 1 回転（回る技の決まり「回る瞬間だけ速く」）、まわりへ光の輪
      step({ name: '光輪', clip: 'tk2_h2', time: 0.97, hits: [0.46], dmg: 0.9, reach: 4, arc: 360, stamina: 20, chain: 0.62,
        jump: { at: [0.26, 0.52], h: 0.2, apex: 0.5 }, fx: { el: 'holy', buildup: 30, push: 1.0, light: 'ring' } }),
      // 聖柱：両手で掲げて小さく跳び、地面へ突き立てる。前に光の柱が立つ
      step({ name: '聖柱', clip: 'tk2_h3', time: 1.33, hits: [0.40], dmg: 1.4, reach: 3.2, arc: 70, power: 'h', stamina: 22, leap: 1, chain: 0.95,
        jump: { at: [0.16, 0.40], h: 0.3, apex: 0.5, go: 0.5, near: 1.2 }, fx: { el: 'holy', buildup: 45, light: 'pillar' } }),
    ],
    s: [
      // 光掌：左の拳を腰へ引いて踏み込み、相手の胸へ突き出す（スタミナを奪う）
      step({ name: '光掌', clip: 'tk2_s1', time: 0.77, hits: [0.24], dmg: 0.6, reach: 1.8, arc: 70, power: 'h', stamina: 14, leap: 3, chain: 0.52,
        fx: { drain: 30, el: 'holy', buildup: 10, light: 'palm' } }),
      // 背光：振り向かずに肩越しに後ろを見て、左の拳を後ろへ突き出す（光は拳から後ろへ、まわりへ広がる）
      step({ name: '背光', clip: 'tk2_s2', time: 0.70, hits: [0.22], dmg: 0.7, reach: 2.2, arc: 360, stamina: 14, chain: 0.54, fx: { el: 'holy', buildup: 15, light: 'back' } }),
      // 光壁：左の拳で右から左へ光の線を描き、前へ押し出して壁を立てる
      step({ name: '光壁', clip: 'tk2_s3', time: 0.90, hits: [0.55], dmg: 0, reach: 0, arc: 0, stamina: 16, chain: 0.75, fx: { cast: 'wall', guard: [0, 0.55], topple: true } }),
    ],
    //   待ち時間は特殊としては前の奇跡（35〜40 秒）より短く 20 秒（2026-12-29。利用者が決めた）
    sp: [
      { name: '治癒', kind: 'miracle', id: 'heal', cd: 20 },
      { name: '斷罪', kind: 'fatal', art: 'judge', cd: 20, reach: 10 },   // 光の鎖で捕らえ、鎖に引かれて背後へ回り込み、後頭部へ振り下ろす（背刺）
      { name: '聖火彈', kind: 'miracle', id: 'fireball', cd: 20 },
      { name: '神罰雷', kind: 'miracle', id: 'thunder', cd: 20 },
    ],
    ex: [
      { name: '蘇生', kind: 'miracle', id: 'revive', cd: 30 },   // 衣の 30 秒に 1 回
      { name: '大斷罪', kind: 'fatal', art: 'judge2', cd: 12, reach: 10 },   // 斷罪の後、2 本目の鎖で 2 人目へ（最後の 1 人は背刺）
      { name: '淨炎', kind: 'miracle', id: 'flame', cd: 10 },
      { name: '天光柱', kind: 'miracle', id: 'pillar', cd: 10 },
    ],
    combos: [
      { name: '聖裁', seq: 'nnnnn', fin: 'wide', note: '天槌が大きく広がる' },
      { name: '破邪', seq: 'nsnsn', fin: 'break', note: '天槌が防禦を砕く' },
      { name: '眩光', seq: 'hsh', fin: 'fill', note: '眩が満ちる' },
      { name: '天罰', seq: 'nnhn', fin: 'down', note: '打ち上げた相手は落ちて無防備に' },
    ],
  },
};

/** その人の技（英雄でなければ null） */
export const kitOf = (f) => (f && !f.creature ? KITS[f.char] || null : null);
/** 特殊ボタンの向き → 何番目の技か（0 倒さない・1 前・2 後ろ・3 横）。moveX 右・moveY 前（移動スティック） */
export function specialSlot(moveX = 0, moveY = 0) {
  const ax = Math.abs(moveX), ay = Math.abs(moveY);
  if (Math.hypot(moveX, moveY) < SPECIAL.dead) return 0;
  if (ay >= ax) return moveY > 0 ? 1 : 2;
  return 3;
}
/** 今出る特殊（特式の間は特式。特式がまだ無ければ、同じ向きの特殊） */
export function specialOf(f, slot) {
  const K = kitOf(f);
  if (!K) return null;
  const ex = f.aura ? K.ex[slot] : null;
  return ex && ex.kind !== 'planned' ? { ...ex, ex: true, slot } : { ...K.sp[slot], ex: false, slot };
}
