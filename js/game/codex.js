// 圖鑑に載せる文：動きの名前と説明・技の説明（計算には使わない。数値は game/data.js）
//   名前（ボタン・見出し）は漢字だけ（旧字体）、説明は今の日本語（このゲームの決まり。ui/labels.js）
//   技の説明は docs/DESIGN.md の「片手劍の技」「長劍の技」「鎚矛の技」「戰鎚の技」「長柄鎚の技」「短劍の技」「楯の技」「全キャラ共通の技と動き」と同じ

/** 動きの名前（圖鑑の一覧のボタン） */
export const CLIP_NAMES = {
  idle: '待機', walk: '步行', back: '後退', run: '疾走',
  a1: '攻擊1', a2: '攻擊2', a3: '攻擊3', heavy: '強擊', draw: '引弓', shoot: '放矢',
  oh_thrust: '踏込突', oh_rise: '逆袈裟', oh_c1_in: '袈裟斬・入', oh_c1_hold: '袈裟斬・溜', oh_c1_out: '袈裟斬・放', oh_c2: '旋風斬',
  ls_cut1: '唐竹', ls_cut2: '横薙', ls_c1_in: '長突・入', ls_c1_hold: '長突・溜', ls_c1_out: '長突・放', ls_c2: '斬返', ls_ult: '地穿昇斬',
  dw_cut1: '右袈裟', dw_cut2: '左薙', dw_cut3: '十字斬', dw_c1_in: '開斬・入', dw_c1_hold: '開斬・溜', dw_c1_out: '開斬・放', dw_c2: '雙旋',
  dw_ult: '交差滑斬', dw_as_back: '背刺・雙劍', cl_ult: '神威', dw_idle: '雙劍・待機', dw_walk: '雙劍・步行', dw_back: '雙劍・後退', dw_run: '雙劍・疾走',
  mc_cut1: '橫打', mc_cut2: '返打', mc_cut3: '打上', mc_c1_in: '昇擊・入', mc_c1_hold: '昇擊・溜', mc_c1_out: '昇擊・放', mc_c2_hold: '地碎・溜', mc_c2: '地碎',
  mc_as_back: '碎顱・鎚矛',
  wh_cut1: '薙擊', wh_cut2: '返擊', wh_cut3: '天墜', wh_c1_in: '袈裟返・入', wh_c1_hold: '袈裟返・溜', wh_c1_out: '袈裟返・放', wh_c2_hold: '旋擊・溜', wh_c2: '旋擊',
  wh_as_back: '碎顱・戰鎚', wh_idle: '戰鎚・待機', wh_walk: '戰鎚・步行', wh_back: '戰鎚・後退', wh_run: '戰鎚・疾走',
  lc_cut1: '打落', lc_cut2: '撥上', lc_c1_in: '大薙・入', lc_c1_hold: '大薙・溜', lc_c1_out: '大薙・放', lc_c2_hold: '車輪・溜', lc_c2: '車輪',
  lc_as_back: '碎顱・長柄鎚', lc_idle: '長柄鎚・待機', lc_walk: '長柄鎚・步行', lc_back: '長柄鎚・後退', lc_run: '長柄鎚・疾走',
  dg_cut1: '斜斬', dg_cut2: '斬上', dg_cut3: '刺突', dg_c1_in: '亂斬・入', dg_c1_hold: '亂斬・溜', dg_c1_out: '亂斬・放', dg_c2_hold: '雙斬・溜', dg_c2: '雙斬',
  dg_as_back: '背刺・短劍', as_blunt_v: '被碎顱',
  sb_bash: '楯擊', sb_push: '楯押', sb_parry: '受流', sb_charge: '楯突貫',
  guard: '防禦', guard_l: '受・弱', guard_h: '受・強', roll: '前轉', step: '跳避',
  hit_l_f: '輕被彈・前', hit_l_b: '輕被彈・後', hit_l_l: '輕被彈・左', hit_l_r: '輕被彈・右',
  hit_h_f: '重被彈・前', hit_h_b: '重被彈・後', hit_h_l: '重被彈・左', hit_h_r: '重被彈・右',
  stagger_f: '蹌踉・前', stagger_b: '蹌踉・後', stagger_l: '蹌踉・左', stagger_r: '蹌踉・右', hit: '被彈', stagger: '蹌踉', death: '斃',
  as_back: '背刺', as_slide: '滑斬', as_back_v: '被背刺', as_slide_v: '被滑斬', crit_v: '被致命', guard_break: '崩', supine_up: '仰起',
  hide_wd_in: '入簞笥', hide_wd_out: '出簞笥', search_wd: '搜簞笥', drag_wd: '曳出・簞笥', drag_wd_v: '被曳出・簞笥',
  hide_bed_in: '潛牀下', hide_bed_out: '出牀下', search_bed: '搜牀下', drag_bed: '曳出・牀下', drag_bed_v: '被曳出・牀下',
  turn_r: '右轉', turn_l: '左轉',
  crouch: '屈身', crouch_walk: '屈行', prone_down: '伏', prone: '伏臥', crawl: '匍匐', prone_up: '起身',
  cover_l: '壁潛・左覗', cover_r: '壁潛・右覗', cover_walk_l: '壁際・左行', cover_walk_r: '壁際・右行',
};

/** 動きの説明（選んだ動きの下に出す） */
export const CLIP_DESC = {
  idle: '立って構えている', walk: '歩く', back: '後ろへ歩く', run: '走る',
  a1: '通常攻撃の 1 段目', a2: '通常攻撃の 2 段目', a3: '通常攻撃の 3 段目', heavy: '左手ボタンの強い一撃', draw: '弓を引き絞る', shoot: '矢を放つ',
  oh_thrust: '右足を踏み込み、体を巻き込むように回して、右腕を真っ直ぐ突き出す', oh_rise: '左斜め下に溜めた右腕を、右斜め上へ振り払う',
  oh_c1_in: '袈裟斬の溜めに入る', oh_c1_hold: '右腕を右斜め上の後ろへ伸ばしたまま、強く溜める', oh_c1_out: '右斜め上から左下へ振り下ろす',
  oh_c2: '右回りに一回転して払い、逆の左回りに回って最後の一撃',
  ls_cut1: '頭上へ振りかぶり、真上から真っ直ぐ斬り下ろす', ls_cut2: '右から左へ水平に薙ぐ',
  ls_c1_in: '長突の溜めに入る', ls_c1_hold: '剣を頭の右横に構え、切っ先を相手の顔へ向けて溜める', ls_c1_out: '左足で大きく踏み込み、両手で長く突く',
  ls_c2: '右上へ斬り上げ、頭上へ返して、右上から左下へ斬り下ろす',
  mc_cut1: '体の右側から、左側に向かって鎚矛を振り回す', mc_cut2: '左側から、右側に向かって振り回す',
  mc_cut3: '右側の腰あたりで鎚矛を溜め、下から上に向かってかち上げる',
  mc_c1_in: '昇擊の溜めに入る（右の腰へ低く引く）', mc_c1_hold: '腰あたりで鎚矛を溜める', mc_c1_out: '踏み込みながら、下から上へ強くかち上げる',
  mc_c2_hold: 'かち上げた鎚矛を、肩ぐらいの高さで溜める', mc_c2: '一歩進みながら地面に向かって振り下ろし、地面を叩く',
  mc_as_back: '後ろから相手の肩に振り下ろし、跪いたところへ頭に向かって返しで振り下ろす',
  wh_cut1: '脇を開き、肘を曲げて構え、右側から左側に向かって振り回す', wh_cut2: '左側から右側に向かって振り回す',
  wh_cut3: '頭上で強く溜めて、相手に向かって跳び、地面を叩き潰す',
  wh_c1_in: '袈裟返の溜めに入る', wh_c1_hold: '右肩あたりで強く溜める', wh_c1_out: '右斜め上から左斜め下へ振り下ろし、少し溜めて、返しで左斜め下から右斜め上へ振り回す',
  wh_c2_hold: '右斜め上で溜める', wh_c2: '左回りに回転し、右斜め下から左斜め上へかち上げる',
  wh_as_back: '後ろから相手の肩に振り下ろし、跪いたところへ頭に向かって返しで振り下ろす',
  wh_idle: '戰鎚を両手で、体の前に立てて持つ', wh_walk: '戰鎚を両手で持って歩く', wh_back: '戰鎚を両手で持って後ろへ歩く', wh_run: '戰鎚を両手で持って走る',
  lc_cut1: '前に踏み込み、頭上から相手の頭に向かって振り下ろす', lc_cut2: 'そのまま、下から上に向かって返しでかち上げる',
  lc_c1_in: '大薙の溜めに入る', lc_c1_hold: '長柄鎚を右へ引いて溜める', lc_c1_out: '右側から左側に向かって薙ぎ払う',
  lc_c2_hold: '左側に構えて溜める', lc_c2: '左側から右回りをして、回転攻撃をする',
  lc_as_back: '後ろから相手の肩に振り下ろし、跪いたところへ頭に向かって返しで振り下ろす',
  lc_idle: '長柄鎚の柄の先を両手で持ち、体の前に立てる', lc_walk: '長柄鎚を立てて持って歩く', lc_back: '長柄鎚を立てて持って後ろへ歩く', lc_run: '長柄鎚を立てて持って走る',
  dg_cut1: '右上から左下に向かって振り下ろす', dg_cut2: '左下から右上に向かって薙ぎ払う', dg_cut3: '突き刺す',
  dg_c1_in: '亂斬の溜めに入る', dg_c1_hold: '身を沈めて溜める', dg_c1_out: '踏み込みながら、続けて 3 回斬り裂く',
  dg_c2_hold: '短劍を振りかぶって溜める', dg_c2: '続けて 2 回斬り裂く',
  dg_as_back: '後ろから相手の背中を刺す', as_blunt_v: '鈍器の背刺をされる側（肩を打たれて跪き、頭を打たれて倒れる）',
  crit_v: '前から致命の一撃を受ける側（深手を受けてのけぞり、膝が崩れて仰向けに倒れる）', guard_break: '楯を大きく弾かれ、のけぞって無防備になる',
  supine_up: '床に仰向けに倒れた姿から、上体を起こして立ち上がる',
  ls_ult: '頭上へ振りかぶり、真上から振り下ろして切っ先を地面にめり込ませ、引き抜いて砂煙ごと斬り上げる（前の奧義の動き。今は長劍の必殺技の仮の動き）',
  dw_cut1: '右の剣を右上から左下へ斬り下ろす', dw_cut2: '左の剣を左から右へ水平に薙ぐ', dw_cut3: '頭上で交差させた 2 本を、前で十字を描くように斬り下ろす',
  dw_c1_in: '開斬の溜めに入る', dw_c1_hold: '胸の前で 2 本を交差させて溜める', dw_c1_out: '交差させた 2 本を、左右へ大きく開いて斬り払う',
  dw_c2: '2 本を左右へ広げたまま、右回りに一回転して周りを斬る', dw_ult: '2 本を交差させて低く構え、前へ高速で滑りながら、通り抜けざまに左右へ切り裂く（前の奧義の動き。今は使っていない）',
  dw_as_back: '後ろから 2 本を同時に背中へ突き刺し、蹴り飛ばして抜く',
  cl_ult: '胸の前で腕を交差させて宙に浮き、腕を広げて衝撃波を放つ（前の神怒の動き。今は天啓聖者の必殺技の仮の動き）', dw_idle: '2 本を体の前に構えて立つ', dw_walk: '2 本を構えて歩く', dw_back: '2 本を構えて後ろへ下がる', dw_run: '2 本を持って走る',
  sb_bash: '楯を左に溜めて、右へ殴りつける', sb_push: '楯で敵を押し出す', sb_parry: '楯を右に溜めて、左へ払う', sb_charge: '楯を地面に着けて、地面を削りながら突進する',
  guard: '防禦の構え', guard_l: 'ふつうの攻撃を楯や武器で受ける', guard_h: '強い一撃を受けて、体ごと押される', roll: '前へ転がって避ける', step: '後ろへ跳んで避ける',
  hit_l_f: '軽い攻撃を前から受ける', hit_l_b: '軽い攻撃を後ろから受ける', hit_l_l: '軽い攻撃を左から受ける', hit_l_r: '軽い攻撃を右から受ける',
  hit_h_f: '重い攻撃を前から受けて下がる', hit_h_b: '重い攻撃を後ろから受けて下がる', hit_h_l: '重い攻撃を左から受けて下がる', hit_h_r: '重い攻撃を右から受けて下がる',
  stagger_f: '前から崩されてよろめく', stagger_b: '後ろから崩されてよろめく', stagger_l: '左から崩されてよろめく', stagger_r: '右から崩されてよろめく',
  hit: '攻撃を受けてひるむ', stagger: 'よろめく', death: '倒れる',
  as_back: '真後ろから背中へ剣を突き刺し、蹴り飛ばして抜く', as_slide: '滑り込みながら足を斬り、立ち上がって首へ振り下ろす',
  as_back_v: '背刺をされる側', as_slide_v: '滑斬をされる側',
  hide_wd_in: '右の扉を開け、振り向いて後ろ向きに入り、中から扉を閉める', hide_wd_out: '扉を押し開けて出て、タンスに背を向けて立つ',
  search_wd: '両手で両方の扉を開け、身を乗り出して覗く', drag_wd: '胸ぐらをつかんで引き出し、床へ投げ倒して剣を突き下ろす', drag_wd_v: 'タンスから引きずり出される側',
  hide_bed_in: 'しゃがんで手をつき、横へ這ってベッドの下へ入る', hide_bed_out: 'ベッドの下から這い出て、起き上がる',
  search_bed: '片膝をついて身をかがめ、毛布の端を持ち上げて覗く', drag_bed: '腕をつかんで床を引き出し、仰向けにして突き下ろす', drag_bed_v: 'ベッドから引きずり出される側',
  turn_r: 'その場で足を踏んで右へ回る', turn_l: 'その場で足を踏んで左へ回る',
  crouch: 'しゃがむ', crouch_walk: 'しゃがんで歩く', prone_down: '伏せる', prone: '伏せている', crawl: '伏せたまま這う', prone_up: '伏せから起き上がる',
  cover_l: '壁に背を付けて、左を覗く', cover_r: '壁に背を付けて、右を覗く', cover_walk_l: '壁に背を付けたまま左へ歩く', cover_walk_r: '壁に背を付けたまま右へ歩く',
};

/** 動きの分け方（圖鑑の見出し）。キャラが持っていない動きは出さない */
export const CLIP_GROUPS = [
  ['移動', ['idle', 'walk', 'back', 'run', 'turn_r', 'turn_l']],
  ['攻擊', ['a1', 'a2', 'a3', 'heavy', 'draw', 'shoot']],
  ['片手劍之技', ['oh_thrust', 'oh_rise', 'oh_c1_in', 'oh_c1_hold', 'oh_c1_out', 'oh_c2']],
  ['長劍之技', ['ls_cut1', 'ls_cut2', 'ls_c1_in', 'ls_c1_hold', 'ls_c1_out', 'ls_c2', 'ls_ult']],
  ['雙劍之技', ['dw_cut1', 'dw_cut2', 'dw_cut3', 'dw_c1_in', 'dw_c1_hold', 'dw_c1_out', 'dw_c2', 'dw_ult', 'dw_as_back', 'dw_idle', 'dw_walk', 'dw_back', 'dw_run']],
  ['鎚矛之技', ['mc_cut1', 'mc_cut2', 'mc_cut3', 'mc_c1_in', 'mc_c1_hold', 'mc_c1_out', 'mc_c2_hold', 'mc_c2', 'mc_as_back']],
  ['戰鎚之技', ['wh_cut1', 'wh_cut2', 'wh_cut3', 'wh_c1_in', 'wh_c1_hold', 'wh_c1_out', 'wh_c2_hold', 'wh_c2', 'wh_as_back', 'wh_idle', 'wh_walk', 'wh_back', 'wh_run']],
  ['長柄鎚之技', ['lc_cut1', 'lc_cut2', 'lc_c1_in', 'lc_c1_hold', 'lc_c1_out', 'lc_c2_hold', 'lc_c2', 'lc_as_back', 'lc_idle', 'lc_walk', 'lc_back', 'lc_run']],
  ['短劍之技', ['dg_cut1', 'dg_cut2', 'dg_cut3', 'dg_c1_in', 'dg_c1_hold', 'dg_c1_out', 'dg_c2_hold', 'dg_c2', 'dg_as_back']],
  ['楯之技', ['sb_bash', 'sb_push', 'sb_parry', 'sb_charge']],
  ['必殺', ['cl_ult']],
  ['防禦・迴避', ['guard', 'guard_l', 'guard_h', 'roll', 'step']],
  ['被彈', ['hit_l_f', 'hit_l_b', 'hit_l_l', 'hit_l_r', 'hit_h_f', 'hit_h_b', 'hit_h_l', 'hit_h_r', 'stagger_f', 'stagger_b', 'stagger_l', 'stagger_r', 'hit', 'stagger', 'guard_break', 'death']],
  ['致命・背刺', ['as_back', 'as_slide', 'as_back_v', 'as_slide_v', 'as_blunt_v', 'crit_v']],
  ['隱伏', ['hide_wd_in', 'hide_wd_out', 'search_wd', 'drag_wd', 'drag_wd_v', 'hide_bed_in', 'hide_bed_out', 'search_bed', 'drag_bed', 'drag_bed_v']],
  ['姿勢', ['crouch', 'crouch_walk', 'prone_down', 'prone', 'crawl', 'prone_up', 'supine_up']],
  ['壁潛', ['cover_l', 'cover_r', 'cover_walk_l', 'cover_walk_r']],
];

/** 武器の種類（圖鑑に出す） */
export const WEAPON_KIND = {
  armingsword: '斬・突', longsword: '斬・突（兩手）', dualsword: '斬（二刀）', mace: '打', spear: '突', dagger: '斬・突', longbow: '射',
  warhammer: '打・突（兩手）', lucerne: '打・突（兩手）',
};

/**
 * 技（武器・楯ごと）。圖鑑には、出し方（how）・効果（effect）・威力だけを出す（利用者の指示）。
 *   威力は数値（game/data.js）から求める：ref = { w: 武器, t: 'combo'・'charge'・'charge2'・'plain'（技の無い武器のふつうの攻撃）・'heavy'（左手の強い一撃）, i: 段 }、
 *   { shield: 楯の技 }、{ crit: 'back'・'fatal', w: 武器 }（背刺・致命の一撃。武器の強さ × CRITICAL の倍率）。done：ゲームで使える
 */
export const WEAPON_ARTS = {
  armingsword: [
    { name: '踏込突', how: '攻擊ボタン', effect: '通常攻撃 1 段目。前へ細く突く。軽い被弾', ref: { w: 'armingsword', t: 'combo', i: 0 }, done: true },
    { name: '逆袈裟', how: '踏込突の後に攻擊ボタン', effect: '通常攻撃 2 段目。前を広く払う。軽い被弾', ref: { w: 'armingsword', t: 'combo', i: 1 }, done: true },
    { name: '袈裟斬', how: '攻擊ボタンを長押しして離す', effect: '溜攻撃 1。長く溜めるほど強い（1 秒で最大）。重い被弾', ref: { w: 'armingsword', t: 'charge' }, done: true },
    { name: '旋風斬', how: '袈裟斬のすぐ後に、もう一度長押しして離す', effect: '溜攻撃 2。周りをぐるりと斬り、もう一度前を斬る（2 回当たる。2 回目は重い被弾）', ref: { w: 'armingsword', t: 'charge2' }, done: true },
    { name: '背刺', how: '相手の背後で攻擊ボタン（攻擊ボタンが「背刺」に変わる）', effect: '背刺。背中から刺し貫く。相手がどんな状態でも取れる（楯・回避では防げない）', ref: { crit: 'back', w: 'armingsword' }, done: true },
    { name: '滑斬', how: '無防備な相手（楯を崩された・雷痺・引きずり出された）の近くで攻擊ボタン（「致命」に変わる）', effect: '致命の一撃。すれ違いざまに斬り抜ける（床に倒れた相手には、剣を突き下ろす）', ref: { crit: 'fatal', w: 'armingsword' }, done: true },
  ],
  dualsword: [
    { name: '右袈裟', how: '攻擊ボタン', effect: '通常攻撃 1 段目。右の剣で斬り下ろす。軽い被弾', ref: { w: 'dualsword', t: 'combo', i: 0 }, done: true },
    { name: '左薙', how: '右袈裟の後に攻擊ボタン', effect: '通常攻撃 2 段目。左の剣で水平に薙ぐ。軽い被弾', ref: { w: 'dualsword', t: 'combo', i: 1 }, done: true },
    { name: '十字斬', how: '左薙の後に攻擊ボタン', effect: '通常攻撃 3 段目。2 本で十字に斬り下ろす。重い被弾', ref: { w: 'dualsword', t: 'combo', i: 2 }, done: true },
    { name: '開斬', how: '攻擊ボタンを長押しして離す', effect: '溜攻撃 1。交差させた 2 本を左右へ開いて広く斬る。長く溜めるほど強い（1 秒で最大）。重い被弾', ref: { w: 'dualsword', t: 'charge' }, done: true },
    { name: '雙旋', how: '開斬のすぐ後に、もう一度長押しして離す', effect: '溜攻撃 2。2 本を広げて一回転し、周りを斬る（2 回当たる。2 回目は重い被弾）', ref: { w: 'dualsword', t: 'charge2' }, done: true },
    { name: '背刺', how: '相手の背後で攻擊ボタン（攻擊ボタンが「背刺」に変わる）', effect: '背刺。2 本を背中へ突き刺す。相手がどんな状態でも取れる', ref: { crit: 'back', w: 'dualsword' }, done: true },
    { name: '滑斬', how: '無防備な相手（楯を崩された・雷痺・引きずり出された）の近くで攻擊ボタン（「致命」に変わる）', effect: '致命の一撃。すれ違いざまに斬り抜ける', ref: { crit: 'fatal', w: 'dualsword' }, done: true },
  ],
  longsword: [
    { name: '唐竹', how: '攻擊ボタン', effect: '通常攻撃 1 段目。真上から細く斬り下ろす。軽い被弾', ref: { w: 'longsword', t: 'combo', i: 0 }, done: true },
    { name: '横薙', how: '唐竹の後に攻擊ボタン', effect: '通常攻撃 2 段目。前を広く薙ぐ。軽い被弾', ref: { w: 'longsword', t: 'combo', i: 1 }, done: true },
    { name: '長突', how: '攻擊ボタンを長押しして離す', effect: '溜攻撃 1。間合いが長い突き。長く溜めるほど強い（1.1 秒で最大）。重い被弾', ref: { w: 'longsword', t: 'charge' }, done: true },
    { name: '斬返', how: '長突のすぐ後に、もう一度長押しして離す', effect: '溜攻撃 2。2 回斬る（2 回目は重い被弾）', ref: { w: 'longsword', t: 'charge2' }, done: true },
  ],
  mace: [
    { name: '橫打', how: '攻擊ボタン', effect: '通常攻撃 1 段目。右から左へ振り回す。防禦の上からも響く。軽い被弾', ref: { w: 'mace', t: 'combo', i: 0 }, done: true },
    { name: '返打', how: '橫打の後に攻擊ボタン', effect: '通常攻撃 2 段目。左から右へ振り回す。軽い被弾', ref: { w: 'mace', t: 'combo', i: 1 }, done: true },
    { name: '打上', how: '返打の後に攻擊ボタン', effect: '通常攻撃 3 段目。腰で溜めて、下からかち上げる。重い被弾', ref: { w: 'mace', t: 'combo', i: 2 }, done: true },
    { name: '昇擊', how: '攻擊ボタンを長押しして離す', effect: '溜攻撃 1。腰で溜めて、強くかち上げる。長く溜めるほど強い（1 秒で最大）。重い被弾', ref: { w: 'mace', t: 'charge' }, done: true },
    { name: '地碎', how: '昇擊のすぐ後に、もう一度長押しして離す', effect: '溜攻撃 2。肩の高さで溜め、一歩進んで地面を叩く。重い被弾', ref: { w: 'mace', t: 'charge2' }, done: true },
    { name: '碎顱', how: '相手の背後で攻擊ボタン（攻擊ボタンが「背刺」に変わる）', effect: '背刺。肩を打って跪かせ、頭を打つ。相手がどんな状態でも取れる', ref: { crit: 'back', w: 'mace' }, done: true },
    { name: '致命', how: '無防備な相手（楯を崩された・雷痺・引きずり出された）の近くで攻擊ボタン（「致命」に変わる）', effect: '致命の一撃。地碎の動きで叩き潰す', ref: { crit: 'fatal', w: 'mace' }, done: true },
  ],
  warhammer: [
    { name: '薙擊', how: '攻擊ボタン', effect: '通常攻撃 1 段目。肘を曲げて構え、右から左へ振り回す。防禦の上からも響く。軽い被弾', ref: { w: 'warhammer', t: 'combo', i: 0 }, done: true },
    { name: '返擊', how: '薙擊の後に攻擊ボタン', effect: '通常攻撃 2 段目。左から右へ振り回す。軽い被弾', ref: { w: 'warhammer', t: 'combo', i: 1 }, done: true },
    { name: '天墜', how: '返擊の後に攻擊ボタン', effect: '通常攻撃 3 段目。頭上で溜めて跳び、地面を叩き潰す。重い被弾', ref: { w: 'warhammer', t: 'combo', i: 2 }, done: true },
    { name: '袈裟返', how: '攻擊ボタンを長押しして離す', effect: '溜攻撃 1。右上から振り下ろし、返しで振り上げる（2 回当たる）。長く溜めるほど強い（1.2 秒で最大）。重い被弾', ref: { w: 'warhammer', t: 'charge' }, done: true },
    { name: '旋擊', how: '袈裟返のすぐ後に、もう一度長押しして離す', effect: '溜攻撃 2。左回りに回って、かち上げる。重い被弾', ref: { w: 'warhammer', t: 'charge2' }, done: true },
    { name: '碎顱', how: '相手の背後で攻擊ボタン（攻擊ボタンが「背刺」に変わる）', effect: '背刺。肩を打って跪かせ、頭を打つ。相手がどんな状態でも取れる', ref: { crit: 'back', w: 'warhammer' }, done: true },
    { name: '致命', how: '無防備な相手（楯を崩された・雷痺・引きずり出された）の近くで攻擊ボタン（「致命」に変わる）', effect: '致命の一撃。天墜の動きで叩き潰す', ref: { crit: 'fatal', w: 'warhammer' }, done: true },
  ],
  lucerne: [
    { name: '打落', how: '攻擊ボタン', effect: '通常攻撃 1 段目。踏み込んで、頭上から相手の頭へ振り下ろす。軽い被弾', ref: { w: 'lucerne', t: 'combo', i: 0 }, done: true },
    { name: '撥上', how: '打落の後に攻擊ボタン', effect: '通常攻撃 2 段目。返しで下からかち上げる。軽い被弾', ref: { w: 'lucerne', t: 'combo', i: 1 }, done: true },
    { name: '大薙', how: '攻擊ボタンを長押しして離す', effect: '溜攻撃 1。右から左へ大きく薙ぎ払う。長く溜めるほど強い（1.1 秒で最大）。重い被弾', ref: { w: 'lucerne', t: 'charge' }, done: true },
    { name: '車輪', how: '大薙のすぐ後に、もう一度長押しして離す', effect: '溜攻撃 2。右回りに回って周りを薙ぐ（2 回当たる。2 回目は重い被弾）', ref: { w: 'lucerne', t: 'charge2' }, done: true },
    { name: '碎顱', how: '相手の背後で攻擊ボタン（攻擊ボタンが「背刺」に変わる）', effect: '背刺。肩を打って跪かせ、頭を打つ。相手がどんな状態でも取れる', ref: { crit: 'back', w: 'lucerne' }, done: true },
    { name: '致命', how: '無防備な相手（楯を崩された・雷痺・引きずり出された）の近くで攻擊ボタン（「致命」に変わる）', effect: '致命の一撃。打落の動きで頭を打ち落とす', ref: { crit: 'fatal', w: 'lucerne' }, done: true },
  ],
  spear: [
    { name: '連突', how: '攻擊ボタン', effect: '通常攻撃。間合いが一番長い', ref: { w: 'spear', t: 'plain' }, done: true },
    { name: '薙拂', how: '左手ボタン', effect: '強い一撃。前を広く薙ぎ払う。重い被弾', ref: { w: 'spear', t: 'heavy' }, done: true },
    { name: '背突', how: '相手の背後で攻擊ボタン（攻擊ボタンが「背刺」に変わる）', effect: '背刺。背中を深く突く。相手がどんな状態でも取れる', ref: { crit: 'back', w: 'spear' }, done: true },
    { name: '致命', how: '無防備な相手（楯を崩された・雷痺・引きずり出された）の近くで攻擊ボタン（「致命」に変わる）', effect: '致命の一撃。深く踏み込んで突く', ref: { crit: 'fatal', w: 'spear' }, done: true },
  ],
  dagger: [
    { name: '斜斬', how: '攻擊ボタン（持替で持ったとき）', effect: '通常攻撃 1 段目。右上から左下へ斬る。振りが速く、隙が小さい。軽い被弾', ref: { w: 'dagger', t: 'combo', i: 0 }, done: true },
    { name: '斬上', how: '斜斬の後に攻擊ボタン', effect: '通常攻撃 2 段目。左下から右上へ斬り上げる。軽い被弾', ref: { w: 'dagger', t: 'combo', i: 1 }, done: true },
    { name: '刺突', how: '斬上の後に攻擊ボタン', effect: '通常攻撃 3 段目。踏み込んで突き刺す。軽い被弾', ref: { w: 'dagger', t: 'combo', i: 2 }, done: true },
    { name: '亂斬', how: '攻擊ボタンを長押しして離す', effect: '溜攻撃 1。続けて 3 回斬り裂く。長く溜めるほど強い（0.8 秒で最大）', ref: { w: 'dagger', t: 'charge' }, done: true },
    { name: '雙斬', how: '亂斬のすぐ後に、もう一度長押しして離す', effect: '溜攻撃 2。続けて 2 回斬り裂く（2 回目は重い被弾）', ref: { w: 'dagger', t: 'charge2' }, done: true },
    { name: '背刺', how: '相手の背後で攻擊ボタン（攻擊ボタンが「背刺」に変わる）（弓を持っていても、短劍に持ち替えて刺す）', effect: '背刺。背中を刺す。相手がどんな状態でも取れる', ref: { crit: 'back', w: 'dagger' }, done: true },
    { name: '致命', how: '無防備な相手（楯を崩された・雷痺・引きずり出された）の近くで攻擊ボタン（「致命」に変わる）', effect: '致命の一撃。雙斬の動きで斬り裂く', ref: { crit: 'fatal', w: 'dagger' }, done: true },
  ],
  longbow: [
    { name: '射', how: '攻擊ボタンを長押しで引き、離して放つ', effect: '引くほど強く遠くへ飛ぶ。引き切った矢は重い被弾', ref: { w: 'longbow', t: 'plain' }, done: true },
    { name: '持替', how: '左手ボタン', effect: '短劍に持ち替える', ref: null, done: true },
  ],
  kite: [
    { name: '防禦', how: '左手ボタンを押している間', effect: '前からの攻撃を楯で受けて傷を減らす（受けた分だけスタミナが減る。受けきれないと楯を弾かれて崩れ、しばらく無防備＝致命の一撃を受ける）', ref: null, done: true },
    { name: '楯押', how: '左手ボタンを短く押して離す', effect: '押し返してよろめかせる。防禦の上からでも崩れる', ref: { shield: 'push' }, done: true },
    { name: '楯擊', how: '楯擊ボタン（防禦の構えの間に攻擊ボタンでも）', effect: '楯で殴ってひるませる。重い被弾', ref: { shield: 'bash' }, done: true },
  ],
  buckler: [
    { name: '受流', how: '左手ボタンを短く押す', effect: '当たる直前（0.2 秒の間）に払えば、相手の攻撃を弾いて大きくよろめかせる', ref: null, done: false },
    { name: '楯擊', how: '楯擊ボタン', effect: '楯で殴ってひるませる', ref: null, done: false },
  ],
  pavise: [
    { name: '楯押', how: '左手ボタンを短く押す', effect: '押し返して体勢を崩す', ref: null, done: false },
    { name: '楯突貫', how: '楯攻撃ボタン', effect: '約 4 m 突進する。当たった相手を倒す', ref: null, done: false },
  ],
};

/** 全キャラ共通の技と動き */
export const COMMON_ARTS = [
  { name: '迴避', how: '迴避ボタン', desc: '軽い鎧は前転、重い鎧は跳避。避ける間は攻撃が当たらない。ぎりぎりで避けると「ぴったり回避」', done: true },
  { name: '致命', how: '無防備な相手（楯を崩された・雷痺・引きずり出された）の近くで攻擊ボタン（「致命」に変わる）', desc: '致命の一撃。武器の強さの 4 倍の傷（楯・回避では防げない）。倒しきれなければ、相手は倒れた姿から起き上がる', done: true },
  { name: '背刺', how: '相手の背後で攻擊ボタン（「背刺」に変わる。隠れ場所・壁裏からも飛び出して入れられる）', desc: '相手がどんな状態でも取れる（必殺技の間・転がっている間などは除く）。武器の強さの 2.5 倍の傷。背刺を取れないクリーチャーもいる', done: true },
  { name: '屈身・伏', how: '屈身ボタン（押す＝しゃがむ、長押し＝伏せる）', desc: '低くなると見つかりにくく、足音が小さい。遅くなり、走れない', done: true },
  { name: '潛伏・搜索', how: 'ベッド・タンスの近くで潛伏・搜索ボタン', desc: 'ベッドの下・タンスの中に隠れる。探して見つけたら引きずり出し、床に倒れて無防備な相手に致命の一撃を入れる', done: true },
  { name: '壁潛', how: '家の壁の近くで壁潛ボタン', desc: '壁に背を付けて隠れ、角から覗く。通り過ぎて背中を見せた相手に、飛び出して背刺を入れられる', done: true },
  { name: '疾驅斬', how: '走っているときに攻擊ボタン', desc: '走った勢いのまま斬りつける', done: false },
  { name: '乘越・攀登', how: '柵や梯子の近くで', desc: '低い柵や障害物を乗り越え、見張り櫓の梯子を登る', done: false },
];

/**
 * 魔物の分類（案。クリーチャーを作るときに、それぞれの魔物をどれかに入れる）。圖鑑の「得意な魔物」に使う
 */
export const CREATURE_KINDS = {
  beast: { name: '獸', desc: '狼・熊・猪など。速く、群れで襲う' },
  swarm: { name: '蟲', desc: '大蜘蛛・百足など。小さく、数が多い' },
  shell: { name: '甲', desc: '大甲蟲・石の像など。硬い殻で、斬る・突くが通りにくい' },
  dead:  { name: '屍', desc: '屍兵・骸骨など。倒れても起き上がる、ひるまない' },
  ghost: { name: '靈', desc: '亡靈・鬼火など。武器が通りにくく、聖なる力や火に弱い' },
  giant: { name: '巨', desc: '巨人・大熊など。体力が多く一撃が重いが、遅い' },
  plant: { name: '草', desc: '叢鬼など。草木に紛れて地中に潜み、近づいた者へ飛び出す' },   // 2026-12-06
};

/**
 * キャラごとの圖鑑の文：おすすめの武器の組み合わせ（recommend）・戦い方（tactics）・得意な魔物の分類（strong。CREATURE_KINDS）
 */
export const CHAR_GUIDE = {
  // 2026-12-01：武器は英雄ごとに専用の 1 つになった（利用者の指示）。推奨は、その武器の使い方と操・必殺技の使いどころ
  shield: {
    recommend: [['劍「蒼牙」と楯「溟淵」', '受けて返す。技が多く、背刺・滑斬（致命の一撃）も持つ'], ['操「水鞭」', '離れた敵を引き寄せて、楯の届く所で戦う']],
    tactics: '防禦で受け、楯押で体勢を崩してから技で止めを刺す。逃げる敵は水鞭で引き寄せる。囲まれたら大海嘯で押し返す',
    strong: ['beast', 'dead'],
  },
  sword: {
    recommend: [['雙劍「霹靂」', '振りが速く、連撃で押し切る。背刺・滑斬（致命の一撃）も持つ'], ['操「雷步」', '稲妻になって一気に詰める（その間は無敵）']],
    tactics: '楯が無いので、回避の間合いを覚えて当てる。雷步と回避で間を詰め、相手が構える前に斬る',
    strong: ['swarm', 'dead'],
  },
  polearm: {
    recommend: [['斧槍「穿嶽」', '間合いが一番長く、近づく前に突ける'], ['操「岩壁」', '矢を止め、敵の通り道をふさぐ']],
    tactics: '間合いの外から突き、近づかれたら薙拂で離す。弓の相手には岩壁を立てて近づく。狭い家の中や林の密な所は苦手',
    strong: ['giant', 'beast'],
  },
  blunt: {
    recommend: [['戰鎚「灼天」', '両手で振る、いちばん重い一撃。防禦の上からも響く'], ['操「爆炎」', '地面の火で場所を焼き、相手を動かす']],
    tactics: '重い一撃で防禦を崩し、ひるんだ所へ畳みかける。重いので回避は短い跳避。爆炎で逃げ道を焼いてから間合いを詰める',
    strong: ['shell', 'dead'],
  },
  archer: {
    recommend: [['長弓「天穹」と短劍「疾風」', '遠くから射て、近寄られたら短劍に持ち替える'], ['操「旋風」', '寄ってきた敵を吹き飛ばし、矢をそらす']],
    tactics: '草むらや高い所から、気づかれる前に射る。引き切った矢は重い一撃。近寄られたら旋風で吹き飛ばして離れる',
    strong: ['giant', 'beast'],
  },
  cleric: {
    recommend: [['鎚矛「聖裁」と護符「聖印」', '右手の鎚矛で打ち、左手の護符で奇跡を唱える'], ['最初の奇跡', '蘇生か治癒（倒れにくくなる）。弓の相手が多ければ光壁']],
    tactics: '唱える間は動けず、攻撃を受けると途切れる。離れた所で唱えてから戦う。淨炎をまとって打ち合い、危なくなれば治癒。蘇生の加護を先に受けておくと、一度倒されても蘇る。屍と靈には聖なる力がよく効く',
    strong: ['ghost', 'dead'],
  },
};

// ---- 圖鑑の本（2026-12-12。利用者の指示：画面一面・英雄の書と魔物の書・英雄の存在を忘れぬよう本に記すように・本を捲る・
//      代表的な技を 1 つだけ・英雄の書は時代で本が変わる（古臭い本から近未来の本まで）・魔物の書は強さで本が変わる（首領・魔王は禍々しく、特別な個体は専用の本））
//   文と、どの本に誰を載せるか・代表の技を選んだのは Claude（利用者に見てもらう）。動作と技の一覧は、利用者の指示で圖鑑から外した（上の CLIP_NAMES などは残した）

/**
 * 英雄の書の卷（時代の順。曲の時代と同じ 5 つ）：theme は css の本の見た目（.cx-theme-*）。heroes は、その時代の英雄（data.js の CHARACTERS の era。無ければ中世）
 *   sub：今の言葉の短い添え書き。note：まだ誰も載っていない卷の文
 */
export const HERO_VOLUMES = [
  { id: 'genshi', era: 'primeval', name: '原始卷', sub: '石と火の時代', theme: 'genshi', note: '此の卷には、まだ誰の名も刻まれていない。火を囲んだ最初の英雄たちは、これから記される' },
  { id: 'chusei', era: 'medieval', name: '中世卷', sub: '劍と城の時代', theme: 'chusei' },
  { id: 'kinsei', era: 'earlymodern', name: '近世卷', sub: '刀と鐵砲の時代', theme: 'kinsei', note: '此の卷は、まだ白紙である。刀と鐵砲の時代の英雄は、これから記される' },
  { id: 'gendai', era: 'modern', name: '現代卷', sub: '鐵と電氣の時代', theme: 'gendai', note: 'この巻は、まだ印刷されていない。現代の英雄は、これから記録される' },
  { id: 'mirai', era: 'future', name: '未來卷', sub: '光と機械の時代', theme: 'mirai', note: 'RECORD EMPTY ── 未来の英雄の記録は、まだ転送されていない' },
];

/**
 * 魔物の書の卷（強さの順）：tier は等級。special は特別な個体の專用の本（その魔物だけ）。sealed は禍々しい封じの本（まだ載っている魔物がいない）
 *   どの魔物をどの卷に載せるかは Claude の案（體力・出る数・致命が効くかで分けた。處刑人は 1 試合に 1 体だけの特別な個体として專用の本に）
 */
export const BEAST_VOLUMES = [
  { id: 'zohyo', name: '雜兵卷', sub: 'よく出会う魔物', tier: '第壹等', theme: 'zohyo', beasts: ['farmer', 'preacher', 'hatchet', 'thrall', 'thicket'] },
  { id: 'kyoteki', name: '強敵卷', sub: '手ごわい魔物', tier: '第貳等', theme: 'kyoteki', beasts: ['cage'] },
  { id: 'shuryo', name: '首領卷', sub: 'ボス', tier: '第參等', theme: 'shuryo', beasts: [], note: '未だ遭わず。此の卷を開く者は、まだいない' },
  { id: 'maou', name: '魔王卷', sub: '最後のボス', tier: '第肆等', theme: 'maou', beasts: [], note: '封。此の卷に記される名は、まだ無い' },
  { id: 'headsman', name: '處刑人之書', sub: '特別な個体', tier: '特異', theme: 'shokei', beasts: ['headsman'], special: true },
];

/**
 * 英雄の記（傳記）：epithet＝二つ名、tale＝傳記の文（英雄を忘れぬよう記す、昔語りの文）、art＝代表の技（必殺技。名前は data.js の ULTIMATES）と、その短い説明
 */
export const HERO_RECORDS = {
  shield: {
    epithet: '蒼き大海の守り手',
    tale: '海の底のように深い蒼の鎧をまとった聖騎士。中楯「溟淵」で幾千の刃を受け止め、劍「蒼牙」で返した。逃げる敵は水の鞭で引き寄せ、決して逃さなかったという。その楯の後ろにいた者は、一人も倒れなかったと伝わる。',
    art: '楯を頭上に掲げると、足もとから渦巻く水があふれ出し、周りの敵をまとめて押し流す。その後しばらく水の衣をまとい、受ける傷は半分になり、矢を弾く。',
  },
  sword: {
    epithet: '紫の稲妻をまとう劍の聖',
    tale: '楯を持たず、雙劍「霹靂」だけで戦った劍の聖。避けては斬る、その速さは稲妻にたとえられた。ひとたび構えれば、敵は斬られたことにも気付かずに倒れたという。',
    art: '稲妻となって、敵の間を幾度も折れ曲がりながら貫く。体に戻ると同時に一瞬で斬り抜け、最後に落雷が落ちる。',
  },
  polearm: {
    epithet: '岩山を従える槍の王',
    tale: '斧槍「穿嶽」を携えた槍の王。誰よりも長い間合いで敵を寄せつけず、大地から岩の壁を立てて戦の場を作った。重い鎧に身を包み、その足が退いたことは一度も無かったと伝わる。',
    art: '槍を大地に突き立てると、地が割れて岩の槍が次々に突き上がり、敵を打ち上げて閉じ込める。最後に大きな岩の槍が真下から突き上がる。',
  },
  blunt: {
    epithet: '地を砕く紅き炎の王',
    tale: '燃える戰鎚「灼天」で地を砕いた王。その一撃は楯の上からでも響き、打たれた者は鎧ごと崩れた。王の歩いた後には、焼けた大地だけが残ったという。',
    art: '炎の柱の中へ跳び上がり、落ちながら地面へ叩きつける。地が裂け、溶けた岩と炎が噴き上がって、周りを焼き払う。',
  },
  archer: {
    epithet: '風に乗って射る弓の聖',
    tale: '長弓「天穹」を引いた弓の聖。誰よりも遠くから射抜き、寄る者は旋風で吹き飛ばし、短劍「疾風」で退けた。その鷹の目は、壁の向こうの敵さえ見通したと伝わる。',
    art: '鷹の目で建物越しに敵を捉え、嵐をまとう大きな矢を放つ。矢は家さえ貫き、人が通り抜けられるほどの穴を開ける。',
  },
  cleric: {
    epithet: '天の声を受けた聖者',
    tale: '天の声を聞いたという聖者。護符「聖印」で奇跡を唱えて傷を癒やし、倒れた者を蘇らせ、鎚矛「聖裁」で邪を打った。その光に照らされた者は、目がくらんで膝をついたという。',
    art: '宙に浮いて天を仰ぐと、空に光の門が開き、無数の光の槍が降りそそぐ。最後に、門から太い光の柱が落ちる。',
  },
};

/**
 * 魔物の記（傳聞。出会った者たちの話を書き留めた文）：epithet＝二つ名、tale＝傳聞、sign＝見分け方、art＝代表の技（CREATURES の play.moves の名前）と、その短い説明
 */
export const BEAST_RECORDS = {
  farmer: {
    epithet: '畑を耕し続ける屍',
    tale: '村の畑を耕していた者たちの成れの果て。人が消えた後も、屍となって同じ畑を耕し続けている。近づく者があれば鍬を振り上げて襲いかかる。動きは遅いが、鍬の一撃は重く、深い傷を残す。',
    sign: '畑で鍬を振る人影。2、3 体でいることが多い',
    art: ['拘束', '鍬を構えて前へ傾き、だんだん速く駆けて跳びかかる。肩へ鍬を打ち下ろして引き倒し、身動きを封じる。'],
  },
  preacher: {
    epithet: '経を読む屍',
    tale: '本を抱えた教導師の成れの果て。離れた所から、言葉にならない経を読み、周りの屍を狂わせる。読む声が聞こえたら、まず誦屍を探して斬れ。読んでいる途中で斬られると、経は途切れる。',
    sign: '低い読経の声。屍の群れの後ろに立つ',
    art: ['讀經', '本を開いて経を読む。読み終えるまでの間、周りの屍は狂信に陥り、速く、強く、ひるまなくなる。'],
  },
  hatchet: {
    epithet: '手斧を投げる屍',
    tale: '手斧を持った村人の成れの果て。素早く二度叩き、遠くの相手には手斧を投げつける。投げた手斧を拾うまでは素手になる。その隙を逃すな。',
    sign: '手斧を手にした人影。遠くでも油断できない',
    art: ['投斧', '大きく振りかぶって、手斧を投げつける。楯なら止められる。投げた後は、拾いに行くまで素手になる。'],
  },
  thrall: {
    epithet: '鎖を引きずる子',
    tale: '足に鎖で鉄球を付けられた、奴隷の子の成れの果て。四つ足で這い回り、背の高い草に紛れる。鎖を引きずる音が遠くまで聞こえる。走って飛びかかり、肩に乗って頭を叩く。',
    sign: '鎖を引きずる音。草の中を這う小さな影',
    art: ['騎頸', '走りながら飛びかかって肩に乗り、頭を鉄球で何度も叩きつける。楯では防げない。回避で避けよ。'],
  },
  thicket: {
    epithet: '草に潜む鬼',
    tale: '全身を草に覆われた、人の形をした何か。地中に潜んで頭だけを出して待ち、近づいた者へ飛び出す。致命の一撃は効かない。足もとの草むらに気をつけよ。',
    sign: '地面から出た、草の塊のような頭',
    art: ['抱擁', '両腕を広げて抱きしめ、全身の草で何度も刺す。楯では防げない。回避で避けよ。'],
  },
  cage: {
    epithet: '八本の脚で歩く鳥籠',
    tale: '亡者の詰まった大きな鳥籠が、人の脚八本で歩く。遅いが重く、ふつうの攻撃ではひるまない。致命の一撃も効かない。体当たりの後に転んだ時が、唯一の隙である。',
    sign: '籠の中で蠢く亡者の声。脚の音が地を揺らす',
    art: ['強擊', '深く溜めて、籠ごと傾いて体当たりする。そのまま転び、籠を回して轢きながら起き上がる。'],
  },
  headsman: {
    epithet: '鋸を携えた處刑人',
    tale: '頭巾で顔を隠した、屈強な處刑人。誰が、何を裁くために森にいるのかは分からない。エンジンの音が遠くまで響き、その音が近づいたら、逃げるか、覚悟を決めよ。ひるまず、遅いが、一撃は重い。',
    sign: 'チェーンソーのエンジンの音。1 つの試合に 1 体だけ',
    art: ['轟回', 'ひるまずに、チェーンソーを振り回しながら突っ込んでくる。エンジンが切れていても回る。'],
  },
};
