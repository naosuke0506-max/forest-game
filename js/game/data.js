// 試合のデータ：キャラ・武器・試合の前に選ぶ武器・フェーズ・ポイント・フェーズ報酬。
// 数値はすべてここに集める（調整しやすく、後で武器や時代を増やしやすくするため）

/**
 * 中世のキャラ（6 種）。
 *   model      ：見た目の模型（assets/characters/<model>.glb）
 *   持つ武器と楯は、試合の前に選ぶ（LOADOUTS）
 *   armor      ：鎧の硬さ（受けるダメージの倍率。小さいほど硬い）
 *   speed      ：移動の速さの倍率（鎧が重いほど遅い）
 *   weight     ：装備の重さ（light 軽装 / medium 中装 / heavy 重装）。回避の仕方が変わる（DODGE）
 *   left       ：左手ボタンでできること（guard 盾で防御 / heavy 強攻撃 / switch 近接武器と持ち替え / null 無し）、leftLabel：ボタンの文字
 *                劍騎士・打擊騎士・祓魔僧は左手ボタンが無い（重擊・擊碎は無くした。強い一撃は攻擊ボタンの長押しの溜攻撃。
 *                打擊騎士・祓魔僧は利用者の指示 2026-11-14）
 *   armorName  ：専用の防具の名前（防具は 1 つだけ）
 *   sight      ：見える距離（m）。bot がこの距離まで目で気づける（兜の覗き穴が狭いほど短い。game/senses.js）
 * 防具はキャラごとに 1 つ（強化は無い）。扱える武器の全体は docs/DESIGN.md
 */
export const CHARACTERS = {
  // 名前は 2026-12-01 に作り直した（利用者が選んだ案 B：属性と戦い方からつけた、この作品だけの異名）。前の名前は、楯劍騎士・劍騎士・長柄騎士・打擊騎士・弓兵・祓魔僧。
  // 中の名前（shield・sword…）は前のまま。desc は戦い方（Claude の案）。cape：マントを着る（assets/capes/。render/cape.js。2026-12-01 に Tripo の英雄の模型と一緒に。天翔弓聖・天啓聖者は腰に巻く布＝2026-12-02）
  shield:  { name: '蒼溟聖騎', model: 'shield', cape: true, weight: 'medium', left: 'guard', leftLabel: '防禦',  armorName: '青鋼板金鎧', armor: 0.85, speed: 1.0,  maxHp: 105, sight: 40,
             desc: '蒼い大海を従える聖騎士。楯「溟淵」で受け止め、劍「蒼牙」と水の鞭で返す。近づいた敵を逃がさない城塞（中装より少し軽い鎧）' },
  sword:   { name: '紫電劍聖', model: 'sword', cape: true, weight: 'medium', left: null, leftLabel: null,     armorName: '十字兜鎧', armor: 0.8,  speed: 0.97, maxHp: 110, sight: 35,
             desc: '紫の稲妻をまとう劍の聖。雙劍「霹靂」の速い連撃と、稲妻になって一気に詰める斬り込み。楯は持たず、避けて斬る（中装より少し重い鎧）' },
  polearm: { name: '巖嶽槍王', model: 'polearm', cape: true, weight: 'heavy', left: 'heavy', leftLabel: '薙拂', armorName: '鋲打重鎧', armor: 0.7,  speed: 0.9,  maxHp: 120, sight: 35,
             desc: '岩山を従える槍の王。斧槍「穿嶽」の一番長い間合いで近づかせず、岩の壁で場所を作る。重い鎧で倒れにくい（重めの重装）' },
  blunt:   { name: '紅焔鎚王', model: 'blunt', cape: true, weight: 'heavy', left: null, leftLabel: null,   armorName: '大兜鎧', armor: 0.75, speed: 0.92, maxHp: 120, sight: 30,
             desc: '燃える鎚で地を砕く王。戰鎚「灼天」の重い一撃は楯の上からも響く。爆炎と地面の火で場所を焼く（重装より少し軽い鎧）' },
  archer:  { name: '天翔弓聖', model: 'archer', cape: true, weight: 'light', left: 'switch', leftLabel: '持替',  armorName: '革鎖輕鎧', armor: 0.95, speed: 1.05, maxHp: 90, sight: 55,
             desc: '風に乗って射る弓の聖。長弓「天穹」で一番遠くから射る。寄られたら旋風で吹き飛ばし、短劍「疾風」に持ち替える（軽装より少し重い）' },
  cleric:  { name: '天啓聖者', model: 'cleric', cape: true, weight: 'light', left: 'miracle', leftLabel: '奇跡',  armorName: '祓魔法衣', armor: 1.0,  speed: 1.08, maxHp: 95, sight: 45,
             desc: '天の声を受けた聖者。護符「聖印」で奇跡を唱え（治癒・蘇生・光壁・光の奇跡）、鎚矛「聖裁」で戦う。長く生き残り、光で目をくらませる（軽装）' },
};

/**
 * 坂の上り下り（game/slope.js）。勾配は「高さ ÷ 水平の長さ」（0.36 ＝ 20 度、0.58 ＝ 30 度、1.0 ＝ 45 度）
 *   free：ここまでは平地と同じ速さ、up：上りの遅くなり方（大きいほど遅い）、upMin：上りの一番遅い倍率、
 *   wall：この勾配の間で上れなくなる（[1.25, 1.55] ＝ 51〜57 度）、downBoost：ゆるい下りで速くなる分、downSteep：急な下りの倍率、
 *   probe：傾きを確かめる先の長さ（m）、lean：体を坂に合わせて傾ける割合（見た目。render/character-view.js）
 */
export const SLOPE = { free: 0.1, up: 1.5, upMin: 0.24, wall: [1.25, 1.55], downBoost: 0.06, downSteep: 0.7, probe: 0.6, lean: 0.45 };

/**
 * 武器。近接は「振りかぶり（windup）→ 当たり → 戻り（recovery）」の順に動く。
 *   damage：ダメージ、reach：間合い（m）、arc：当たる角度（度）、stamina：振るのに使うスタミナ
 *   guardPierce：防御されても通る割合（打撃武器は防御の上から響く）
 * 弓は押している間に引き（drawTime で満タン）、離すと放つ。引いた割合で威力と速さが変わる
 */
export const WEAPONS = {
  armingsword: { name: '片手劍', kind: 'melee', damage: 22, reach: 2.1, arc: 110, windup: 0.22, recovery: 0.34, stamina: 12, guardPierce: 0.0 },
  longsword: { name: '長劍', kind: 'melee', damage: 28, reach: 2.5, arc: 120, windup: 0.28, recovery: 0.38, stamina: 16, guardPierce: 0.0 },
  // 雙劍：劍騎士の片手劍を 2 本（二刀流。利用者の指示 2026-11-10）。1 撃は軽いが速い。左手の剣は模型の socket_L2 に付ける（dual）
  dualsword: { name: '雙劍', kind: 'melee', damage: 19, reach: 2.1, arc: 120, windup: 0.18, recovery: 0.30, stamina: 10, guardPierce: 0.0, stance: 'dw', dual: true },
  mace:      { name: '鎚矛',         kind: 'melee', damage: 32, reach: 1.9, arc: 90,  windup: 0.36, recovery: 0.44, stamina: 18, guardPierce: 0.35 },
  spear:     { name: '槍',           kind: 'melee', damage: 22, reach: 3.1, arc: 34,  windup: 0.22, recovery: 0.30, stamina: 12, guardPierce: 0.0 },
  dagger:    { name: '短劍',         kind: 'melee', damage: 14, reach: 1.5, arc: 90,  windup: 0.16, recovery: 0.26, stamina: 8,  guardPierce: 0.0 },
  // 両手で持つ打撃武器（打擊騎士）。戰鎚は鎚矛より重く遅い。長柄鎚は間合いが長い
  warhammer: { name: '戰鎚',         kind: 'melee', damage: 38, reach: 2.2, arc: 80,  windup: 0.40, recovery: 0.50, stamina: 22, guardPierce: 0.45, stance: 'wh' },
  lucerne:   { name: '長柄鎚',       kind: 'melee', damage: 34, reach: 3.2, arc: 60,  windup: 0.38, recovery: 0.48, stamina: 20, guardPierce: 0.40, stance: 'lc' },
  longbow:   { name: '長弓',         kind: 'bow',   damage: 30, drawTime: 0.75, minDraw: 0.2, speed: 48, stamina: 8, reach: 1.2 },
};

/**
 * 武器の技（片手劍・長劍・鎚矛・戰鎚・長柄鎚・短劍。docs/DESIGN.md の「〇〇の技」）。動きは模型に入っている
 * （tools/characters/onehand_moves.py・longsword_moves.py・mace_moves.py・warhammer_moves.py・lucerne_moves.py・dagger_moves.py）。
 * 技の流れは game/techniques.js
 *   combo：通常攻撃（攻擊ボタンを短く押す）。1 段目 → 2 段目 → また 1 段目
 *   charge：溜攻撃 1（長押しで溜め、離して放つ）。in・hold は溜めに入る・溜めている間の動き。溜めた長さ（full 秒で満タン）で damage [最小, 最大] の間
 *   charge2：溜攻撃 2（溜攻撃 1 の後、すぐもう一度長押しして離す）。hold があれば、溜攻撃 2 を待つ間はその動き（無ければ溜攻撃 1 の振り終わりの姿）
 * 技ごとに：clip 動き、time 長さ（秒。動きを作った速さのまま）、hits 当たる時刻（秒）、damage 武器の damage に掛ける倍率、
 *   reach 間合い（m）、arc 当たる角度（度。当たりが 2 回ある技は 1 回ごと）、stamina、chain 次の技へ移れる時刻（秒。先に押しておけばこの時刻に移る）、
 *   power 威力（l 軽い / h 重い。被弾・防禦の受け方を変える）
 * 数値は仮（遊んで調整する）
 */
export const TECHNIQUES = {
  armingsword: {
    combo: [
      { name: '踏込突', clip: 'oh_thrust', time: 0.7, hits: [0.24], damage: 1.0, reach: 2.3, arc: 40, stamina: 12, chain: 0.4, power: 'l' },
      { name: '逆袈裟', clip: 'oh_rise', time: 0.73, hits: [0.24], damage: 1.05, reach: 2.0, arc: 120, stamina: 12, chain: 0.42, power: 'l' },
    ],
    charge: { name: '袈裟斬', in: 'oh_c1_in', hold: 'oh_c1_hold', clip: 'oh_c1_out', time: 0.8, hits: [0.16], damage: [1.4, 2.0], full: 1.0,
      reach: 2.2, arc: 110, stamina: 20, chain: 0.45, power: 'h' },
    charge2: { name: '旋風斬', clip: 'oh_c2', time: 1.67, hits: [0.54, 1.2], damage: [1.0, 1.5], reach: 2.2, arc: [360, 140], stamina: 24,
      chain: 1.4, power: ['l', 'h'] },
  },
  dualsword: {   // 雙劍（二刀流）：右・左・両方と続けて斬る。1 撃は軽いが速い（技の形は Claude の案。tools/characters/dualsword_moves.py）
    combo: [
      { name: '右袈裟', clip: 'dw_cut1', time: 0.7, hits: [0.22], damage: 0.9, reach: 2.1, arc: 110, stamina: 9, chain: 0.4, power: 'l' },
      { name: '左薙', clip: 'dw_cut2', time: 0.73, hits: [0.27], damage: 0.9, reach: 2.1, arc: 140, stamina: 9, chain: 0.44, power: 'l' },
      { name: '十字斬', clip: 'dw_cut3', time: 0.93, hits: [0.32], damage: 1.5, reach: 2.2, arc: 90, stamina: 14, chain: 0.6, power: 'h' },
    ],
    charge: { name: '開斬', in: 'dw_c1_in', hold: 'dw_c1_hold', clip: 'dw_c1_out', time: 0.7, hits: [0.1], damage: [1.3, 1.9], full: 1.0,
      reach: 2.3, arc: 220, stamina: 20, chain: 0.4, power: 'h' },
    charge2: { name: '雙旋', clip: 'dw_c2', time: 1.1, hits: [0.31, 0.58], damage: [1.0, 1.3], reach: 2.3, arc: [360, 360], stamina: 24,
      chain: 0.9, power: ['l', 'h'] },
  },
  longsword: {   // 片手劍より振りが大きく、隙も少し大きい
    combo: [
      { name: '唐竹', clip: 'ls_cut1', time: 0.93, hits: [0.34], damage: 1.0, reach: 2.6, arc: 50, stamina: 16, chain: 0.58, power: 'l' },
      { name: '横薙', clip: 'ls_cut2', time: 0.97, hits: [0.36], damage: 1.0, reach: 2.5, arc: 150, stamina: 16, chain: 0.6, power: 'l' },
    ],
    charge: { name: '長突', in: 'ls_c1_in', hold: 'ls_c1_hold', clip: 'ls_c1_out', time: 0.93, hits: [0.16], damage: [1.4, 2.0], full: 1.1,
      reach: 3.2, arc: 30, stamina: 26, chain: 0.55, power: 'h' },
    charge2: { name: '斬返', clip: 'ls_c2', time: 1.47, hits: [0.3, 0.78], damage: [1.0, 1.5], reach: 2.6, arc: [110, 110], stamina: 30,
      chain: 1.05, power: ['l', 'h'] },
  },
  mace: {   // 楯劍騎士・打擊騎士・祓魔僧。片手で振る重い鎚。防禦の上から響く（動きの形は利用者の指示 2026-11-09）
    combo: [
      { name: '橫打', clip: 'mc_cut1', time: 0.87, hits: [0.31], damage: 1.0, reach: 1.9, arc: 130, stamina: 16, chain: 0.5, power: 'l' },
      { name: '返打', clip: 'mc_cut2', time: 0.83, hits: [0.27], damage: 1.0, reach: 1.9, arc: 130, stamina: 16, chain: 0.46, power: 'l' },
      { name: '打上', clip: 'mc_cut3', time: 1.17, hits: [0.56], damage: 1.25, reach: 1.9, arc: 60, stamina: 20, chain: 0.85, power: 'h' },
    ],
    charge: { name: '昇擊', in: 'mc_c1_in', hold: 'mc_c1_hold', clip: 'mc_c1_out', time: 0.97, hits: [0.16], damage: [1.4, 2.1], full: 1.0,
      reach: 2.0, arc: 60, stamina: 24, chain: 0.5, power: 'h' },
    charge2: { name: '地碎', hold: 'mc_c2_hold', clip: 'mc_c2', time: 1.2, hits: [0.32], damage: 1.8, reach: 2.1, arc: 100, stamina: 28,
      chain: 0.9, power: 'h' },
  },
  warhammer: {   // 打擊騎士。両手で持つ重い鎚。いちばん遅いが、一撃が重い（動きの形は利用者の指示 2026-11-09）
    combo: [
      { name: '薙擊', clip: 'wh_cut1', time: 1.03, hits: [0.42], damage: 1.0, reach: 2.2, arc: 140, stamina: 22, chain: 0.66, power: 'l' },
      { name: '返擊', clip: 'wh_cut2', time: 0.93, hits: [0.31], damage: 1.0, reach: 2.2, arc: 140, stamina: 22, chain: 0.56, power: 'l' },
      { name: '天墜', clip: 'wh_cut3', time: 1.77, hits: [0.92], damage: 1.5, reach: 2.4, arc: 60, stamina: 30, chain: 1.3, power: 'h' },
    ],
    charge: { name: '袈裟返', in: 'wh_c1_in', hold: 'wh_c1_hold', clip: 'wh_c1_out', time: 1.27, hits: [0.2, 0.6], damage: [1.3, 1.9], full: 1.2,
      reach: 2.3, arc: [80, 80], stamina: 30, chain: 0.85, power: 'h' },
    charge2: { name: '旋擊', hold: 'wh_c2_hold', clip: 'wh_c2', time: 1.4, hits: [0.72], damage: 1.9, reach: 2.3, arc: 120, stamina: 34,
      chain: 1.0, power: 'h' },
  },
  lucerne: {   // 打擊騎士。柄の先を持ち、長い柄で遠くから叩く（動きの形は利用者の指示 2026-11-09）
    combo: [
      { name: '打落', clip: 'lc_cut1', time: 1.0, hits: [0.38], damage: 1.0, reach: 3.3, arc: 40, stamina: 18, chain: 0.62, power: 'l' },
      { name: '撥上', clip: 'lc_cut2', time: 0.93, hits: [0.26], damage: 1.0, reach: 3.1, arc: 40, stamina: 18, chain: 0.52, power: 'l' },
    ],
    charge: { name: '大薙', in: 'lc_c1_in', hold: 'lc_c1_hold', clip: 'lc_c1_out', time: 0.97, hits: [0.22], damage: [1.4, 2.1], full: 1.1,
      reach: 3.3, arc: 160, stamina: 28, chain: 0.6, power: 'h' },
    charge2: { name: '車輪', hold: 'lc_c2_hold', clip: 'lc_c2', time: 1.4, hits: [0.18, 0.79], damage: [1.0, 1.4], reach: [3.3, 3.3], arc: [360, 360], stamina: 30,
      chain: 1.05, power: ['l', 'h'] },
  },
  dagger: {   // 弓兵が持ち替えて使う。軽くて速い。間合いは短い（動きの形は利用者の指示 2026-11-09）
    combo: [
      { name: '斜斬', clip: 'dg_cut1', time: 0.57, hits: [0.18], damage: 1.0, reach: 1.5, arc: 100, stamina: 8, chain: 0.32, power: 'l' },
      { name: '斬上', clip: 'dg_cut2', time: 0.57, hits: [0.17], damage: 1.0, reach: 1.5, arc: 100, stamina: 8, chain: 0.31, power: 'l' },
      { name: '刺突', clip: 'dg_cut3', time: 0.67, hits: [0.22], damage: 1.3, reach: 1.7, arc: 30, stamina: 10, chain: 0.4, power: 'l' },
    ],
    charge: { name: '亂斬', in: 'dg_c1_in', hold: 'dg_c1_hold', clip: 'dg_c1_out', time: 1.0, hits: [0.13, 0.31, 0.49], damage: [0.8, 1.2], full: 0.8,
      reach: 1.7, arc: [110, 110, 110], stamina: 14, chain: 0.62, power: 'l' },
    charge2: { name: '雙斬', hold: 'dg_c2_hold', clip: 'dg_c2', time: 0.87, hits: [0.14, 0.34], damage: [1.0, 1.3], reach: [1.6, 1.6], arc: [110, 110], stamina: 14,
      chain: 0.6, power: ['l', 'h'] },
  },
};
/**
 * 技の操作：hold 長押しと見なす時間（秒。これより早く離せば通常攻撃）、comboWindow 通常攻撃の後に次の段へつながる時間（秒）、
 * followWindow 溜攻撃 1 の後に溜攻撃 2 へつながる時間（秒。放った一撃が当たる時刻から、動きの終わりのこの秒後まで）
 */
export const TECH = { hold: 0.25, comboWindow: 0.4, followWindow: 0.5 };

/**
 * 試合の前に選ぶ武器（キャラごと）。鍛冶・強化は無い。試合の途中では替えられない
 *   main：右手（主の武器）、side：持替で持つ近接武器（弓兵）、shield：左手の楯（楯劍騎士）
 *   並びの最初が、選ばなかったときの物。WEAPONS・SHIELDS に無い物（PLANNED）は、模型と動きができるまで「未完」で選べない
 */
export const LOADOUTS = {
  // 英雄専用の武器（2026-12-01。利用者の指示：武器は選ばず、英雄ごとに 1 つ）。前は何種類から選べた（長劍・長柄鎚・鎚矛など）。
  // 使わなくなった武器・動き（長劍・長柄鎚・打擊騎士の鎚矛…）はコードと模型に残してある（消すのは利用者の了承の後）
  shield:  { main: ['armingsword'], shield: ['kite'] },   // 蒼溟聖騎：片手劍「蒼牙」と中楯（鳶形楯）「溟淵」
  sword:   { main: ['dualsword'] },                       // 紫電劍聖：雙劍「霹靂」
  polearm: { main: ['spear'] },                           // 巖嶽槍王：斧槍「穿嶽」（新しい模型ができるまで、今の槍の形と動き）
  blunt:   { main: ['warhammer'] },                       // 紅焔鎚王：戰鎚「灼天」
  archer:  { main: ['longbow'], side: ['dagger'] },       // 天翔弓聖：長弓「天穹」と短劍「疾風」
  cleric:  { main: ['mace'] },                            // 天啓聖者：鎚矛「聖裁」と護符「聖印」
};
/**
 * 英雄専用の武器の名前（2026-12-01。Claude の案を利用者が「この案で」と選んだ）：人物 → 枠（main・shield・side・talisman）→ { name, kind }。
 *   kind は武器の種類の名前（無ければ WEAPONS・SHIELDS の名前）。巖嶽槍王は斧槍（今は槍の形。Tripo で作り直す）
 */
export const HERO_ARMS = {
  shield:  { main: { name: '蒼牙' }, shield: { name: '溟淵', kind: '中楯' } },
  sword:   { main: { name: '霹靂' } },
  polearm: { main: { name: '穿嶽', kind: '斧槍' } },
  blunt:   { main: { name: '灼天' } },
  archer:  { main: { name: '天穹' }, side: { name: '疾風' } },
  cleric:  { main: { name: '聖裁' }, talisman: { name: '聖印', kind: '護符' } },
};
/** 英雄の武器の名前と種類（{ name, kind }。英雄の武器でなければ種類の名前だけ） */
export function heroArm(char, slot, id = null) {
  const a = HERO_ARMS[char]?.[slot];
  const kind = a?.kind ?? WEAPONS[id]?.name ?? SHIELDS[id]?.name ?? '';
  return { name: a?.name ?? kind, kind };
}
/**
 * 楯の技（docs/DESIGN.md「楯の技」）。楯ごとに 2 つ：左手ボタンを短く押して離す技（tap）と、防禦の構えの間に攻擊ボタンの技（guardAttack）
 *   clip 動き（楯劍騎士の模型に入っている）、time 長さ（秒）、hit 当たる時刻（秒）、reach 間合い（m。体の太さの外から）、arc 当たる角度（度）、
 *   stamina、damage（この値の傷。武器の威力は使わない）、power 受けた側の動き（h：重い被弾）、
 *   push 押し返す距離（m。傷は無く、防禦の上からでも体勢を崩してよろめかせる）、pushTime 押し返す間（秒）
 */
export const SHIELD_SKILLS = {
  push: { name: '楯押', clip: 'sb_push', time: 0.73, hit: 0.30, reach: 1.25, arc: 80, stamina: 14, damage: 0, push: 2.0, pushTime: 0.8 },
  bash: { name: '楯擊', clip: 'sb_bash', time: 0.73, hit: 0.30, reach: 1.2, arc: 100, stamina: 16, damage: 9, power: 'h' },
};
/** 楯ごとの技（小楯の受流・大楯の楯突貫は、その楯の模型ができたら） */
export const SHIELD_MOVES = {
  kite: { tap: 'push', guardAttack: 'bash' },
};

/** 楯。planned：模型と動きがまだ無い */
export const SHIELDS = {
  // cut：防禦で受けたときに減らす割合（物理の攻撃だけ。利用者の指示 2026-11-10：中盾＝鳶形楯 100%・小楯 70%・大楯 100%）
  kite:    { name: '鳶形楯', cut: 1.0 },
  buckler: { name: '小楯', cut: 0.7, planned: true },
  pavise:  { name: '大楯', cut: 1.0, planned: true },
};
/** まだ模型と動きが無い武器の名前（題の画面に「未完」と出す） */
export const PLANNED = {
  falchion: '片刃劍', greatsword: '兩手大劍', pike: '長槍', halberd: '斧槍',
  flail: '連枷', battleaxe: '戰斧', crossbow: '弩',
};

/**
 * 姿勢：立つ・しゃがむ・伏せる（1 つのボタン：押す＝しゃがむ／立つ、長押し＝伏せる）
 *   eye：目の高さ（m）、height：体の高さ（bot から見える割合を数えるのに使う）、speed：歩く速さの倍率（走れない）
 *   noise：足音の大きさの倍率（bot に聞こえる距離）
 */
export const STANCES = {
  stand:  { name: '立',       eye: 1.6,  height: 1.75, speed: 1,    noise: 1 },
  crouch: { name: '屈身',     eye: 1.05, height: 1.15, speed: 0.5,  noise: 0.35 },
  prone:  { name: '伏臥',     eye: 0.32, height: 0.45, speed: 0.22, noise: 0.15 },
};
/** 伏せる・起き上がるのにかかる時間（秒。その間は動けない）。長押しと見なす時間 */
export const STANCE_TIME = { down: 0.7, up: 0.7, hold: 0.45 };

/**
 * bot の目と耳（game/senses.js）
 *   目：前の fov 度の中で、キャラの見える距離（CHARACTERS の sight）まで。体の visible 以上が直接見えれば気づく
 *   耳：音が届く距離（m）の中にいれば気づき、音のした所を覚える。足音は歩き方・姿勢・鎧の重さで変わる
 *   見失ったら：最後に見た（聞いた）所へ行き、lookAround 秒見回す。memory 秒たったら忘れる
 */
export const SENSES = {
  fov: 120,
  visible: 0.5,
  memory: 25,
  track: 10,               // 見つけた相手の居場所が、見失ってもこの秒だけ分かる（利用者の指示 2026-11-10）
  lookAround: 4,
  steps: { run: 22, walk: 10 },
  weight: { light: 0.8, medium: 1, heavy: 1.3 },
  noise: { swing: 12, hit: 25, dodge: 9, bow: 10, search: 8, hide: 4, plunge: 30 },   // plunge：天坑から池へ落ちた水音
};

/**
 * 回避：移動スティックの向きへ（倒していなければ後ろへ）素早く動く。装備の重さで仕方が変わる。
 *   anim：動き（roll 前転 / step 身をかがめて跳ぶ回避ステップ）
 *   duration：かかる時間（秒）、distance：進む距離（m）
 *   invuln：攻撃が当たらない時間 [始め, 終わり]（秒）、stamina：使うスタミナ
 */
export const DODGE = {
  light:  { name: '輕身前轉', anim: 'roll', duration: 0.55, distance: 4.5, invuln: [0.04, 0.38], stamina: 16 },
  medium: { name: '前轉',         anim: 'roll', duration: 0.75, distance: 3.8, invuln: [0.08, 0.42], stamina: 20 },
  heavy:  { name: '跳避',         anim: 'step', duration: 0.5,  distance: 2.4, invuln: [0.04, 0.2],  stamina: 24 },
};

/**
 * 強攻撃（左手ボタン）：ふつうの攻撃に対する倍率。振りかぶりが長く、隙も大きいが、重い。
 * 武器ごとに arc（当たる角度）や guardPierce（防御の上から響く割合）を足せる
 */
export const HEAVY = {
  damage: 1.7, windup: 1.7, recovery: 1.3, stamina: 1.8,
  byWeapon: {
    spear: { arc: 150, reach: 0.9 },          // なぎ払い：広く払う（間合いは少し短い）
    mace: { guardPierce: 0.3 },               // 叩きつけ：防御の上からさらに響く
  },
};

/**
 * 攻撃を受けたときの動き（docs/DESIGN.md「片手劍の技」の被弾・よろめき、「楯の技」の防禦の受け）。動きは模型に入っている（tools/characters/body_moves.py）
 *   hit_l：軽い被弾（ふつうの攻撃）、hit_h：重い被弾（溜攻撃・強攻撃・引き切った矢）、stagger：よろめき（防禦が崩れた・重い被弾でひるんでいる間にまた重い一撃）
 *   guard_l・guard_h：楯で受けた（弱い・強い一撃か鎚矛）。被弾とよろめきは、攻撃された向き（前・後ろ・左・右）で動きが変わる
 *   guard_break：崩し（楯で受けきれず、楯を大きく弾かれた。無防備の長さは GUARD_BREAK.time。2026-12-05）
 *   stun：何もできない時間（秒。動きの終わりより少し早く動けるようにしてある）
 *   push：押された向きへ下がる距離（m。動きを作ったときに体が動いた距離と同じ）、time：その間（秒。動きの長さ）
 */
export const REACT = {
  hit_l:   { stun: 0.28 },
  hit_h:   { stun: 0.62, push: 0.30, time: 0.93 },
  stagger: { stun: 1.1,  push: 0.66, time: 1.4 },
  guard_l: { stun: 0 },
  guard_h: { stun: 0.35 },
  // 崩し（楯を大きく弾かれた。無防備の長さは GUARD_BREAK.time。2026-12-05）
  guard_break: { stun: 0, push: 0.35, time: 0.6 },
  // 耕屍の技を受ける（2026-12-05）：blown 二撃目で吹き飛ばされる（後ろへ push m。lie 秒で倒れきり、仰向けから起き上がる）・
  //   hooked_v 拘束攻撃で引き倒される（引き寄せる分はゲームが決める。無防備の長さは CREATURES.farmer.moves.hook.helpless）。
  //   slide：体の運びは動きに入っていない（ゲームが動かした分を、そのまま見せる。render/character-view.js）
  blown:    { stun: 0.9, push: 3.0, time: 0.62, lie: 0.8, slide: true },
  hooked_v: { stun: 2.9, push: 0, time: 0.4, slide: true },
  // slam_v 強擊で地面に叩きつけられて突っ伏す（2026-12-05。利用者の指示「叩きつけ状態」）：0.32 秒で地面に着き、lie 秒でうつ伏せから起き上がる
  slam_v:   { stun: 1.05, push: 0, time: 0.52, lie: 1.0, slide: true },
  // sit_v 處刑人の蹴擊で尻もちをつく（2026-12-12。利用者の指示「右足でヤンキーキックをして尻もちを付かせます」）：後ろへ押される分（m）は
  //   技の sit が決める（push は使わない）。time 秒で下がりきり（尻が着くのは 0.52 秒）、lie 秒まで座ったまま（その間はひるみ直さない）、
  //   そこから動きの中で立ち上がる（stun 秒で動ける。動きは 2.0 秒）
  sit_v:    { stun: 1.9, push: 0, time: 0.75, lie: 1.15, slide: true },
};

/**
 * 体の向きと首（docs/DESIGN.md「動き」）：見回す（なぞる）と首だけが動き、体の向きは変わらない。体の向きは向きを変えるスティックで変える
 *   neckYaw：首だけで見られる左右（度）、neckUp・neckDown：上・下（度。首と上体で）、headSpeed：首が回る速さ（度/秒）
 *   turn：その場で足踏みしながら回る速さ（度/秒。鎧が重いほど遅い）。bot も同じ速さでしか向きを変えられない
 */
export const BODY_TURN = { neckYaw: 70, neckUp: 55, neckDown: 65, headSpeed: 320, turn: { light: 220, medium: 180, heavy: 150 } };

/**
 * 致命攻撃と背刺（2026-12-05。利用者の指示：暗殺は無くし、致命攻撃を足す。docs/DESIGN.md「致命攻撃と背刺」。計算は game/critical.js）
 *   致命攻撃：無防備な相手（helpless：楯を崩された・雷痺・引きずり出された）に、攻擊ボタンで。届くのは reach m まで
 *   背刺：背刺を取れる相手（英雄・耕屍など。CREATURES の backstab）の背後から、攻擊ボタンで。相手がどんな状態でも取れる（無敵の間は除く）。
 *         相手の背中側の左右 backArc/2 度の中・backReach m 以内で、自分が相手の方を向いている（左右 face/2 度）とき
 *   傷（利用者が選んだ「武器の強さで」）：武器の強さ（WEAPONS の damage。弓兵は短劍）× 倍率（致命攻撃 fatal・背刺 back）× 攻める人の攻擊力。
 *         守る人の防禦力と鎧で減る。楯・回避では防げない。倒しきれなければ、される側は倒れた姿から起き上がる
 *         （うつ伏せから getup 秒・仰向けから getupSupine 秒。仰向けの腰は、起きて立つ所の supineHip m 後ろ）
 *   dash：動き始めの所まで寄る速さ（m/秒）。approach：寄る長さの上限（秒）
 *   moves：攻める側の動きと、される側の動き（前の暗殺の動きを使い回す）。clip 攻める側の動き・speed その速さ・hit 刺す時刻（秒。速さを掛けた後）・
 *     time 動きの長さ（秒）・gap 動き始めの相手との間（m）・victim される側の動き・vhit される側の動きで刺される時刻（秒。hit に合わせて流し始める）・
 *     end 動き終わりの体の位置（右 r・前 f。m）と向き（右回り yaw。度）
 *   byWeapon：武器ごとの動き（back：相手の背中側から・front：前から）。前からの専用の動きが無い武器は、強い技の動き＋される側は crit_v（前から深手を受ける）
 */
export const CRITICAL = {
  fatal: 4, back: 2.5,
  reach: 2.4, backReach: 1.9, backArc: 110, face: 120,
  dash: 8, approach: 0.35, getup: 1.3, getupSupine: 1.45, supineHip: 0.35,
  // される側の動き：倒れきる時刻（lie 秒。傷を受けて生き残ったら、倒れきってから起き上がる）・倒れた腰が前へ動いた分（fwd m。後ろへは負）・
  // 起き上がり方（rise：prone うつ伏せ prone_up・supine 仰向け supine_up）。模型から測った（作業用の場所の hipshift.mjs）
  victims: {
    as_back_v: { lie: 1.85, fwd: 1.10, rise: 'prone' }, as_slide_v: { lie: 2.30, fwd: 0.40, rise: 'prone' },
    as_blunt_v: { lie: 1.98, fwd: 0.40, rise: 'prone' }, crit_v: { lie: 1.20, fwd: -0.66, rise: 'supine' },
    slam_v: { lie: 0.52, fwd: 0, rise: 'prone' },   // 耕屍の致命攻撃（2026-12-06）：地面にうつ伏せに叩きつけられる（腰は立っていた所のまま。REACT.slam_v と同じ動き）
  },
  moves: {
    back:  { clip: 'as_back',  victim: 'as_back_v',  gap: 0.64, hit: 0.40, vhit: 0.40, time: 2.03, end: { r: 0, f: 0, yaw: 0 } },
    slide: { clip: 'as_slide', victim: 'as_slide_v', gap: 2.2,  hit: 0.60, vhit: 0.60, time: 2.6,  end: { r: -0.42, f: 3.02, yaw: 150 } },
    // 鈍器（背後から）：相手の肩に振り下ろし（0.45 秒）、跪いたところへ頭に返しで振り下ろす（1.30 秒で傷）。される側は全員同じ as_blunt_v
    mace_back:      { clip: 'mc_as_back', victim: 'as_blunt_v', gap: 0.95, hit: 1.30, vhit: 1.30, time: 2.2, end: { r: 0, f: 0, yaw: 0 } },
    warhammer_back: { clip: 'wh_as_back', victim: 'as_blunt_v', gap: 1.20, hit: 1.30, vhit: 1.30, time: 2.2, end: { r: 0, f: 0, yaw: 0 } },
    lucerne_back:   { clip: 'lc_as_back', victim: 'as_blunt_v', gap: 1.85, hit: 1.30, vhit: 1.30, time: 2.2, end: { r: 0, f: 0, yaw: 0 } },
    // 短劍・雙劍（背後から）：片手劍の背刺と同じ並び・時刻（される側は as_back_v）
    dagger_back:    { clip: 'dg_as_back', victim: 'as_back_v', gap: 0.64, hit: 0.40, vhit: 0.40, time: 2.03, end: { r: 0, f: 0, yaw: 0 } },
    dualsword_back: { clip: 'dw_as_back', victim: 'as_back_v', gap: 0.64, hit: 0.40, vhit: 0.40, time: 2.03, end: { r: 0, f: 0, yaw: 0 } },
    // 槍（背後から）：専用の動きができるまで、突き（a1）をゆっくり。される側は背刺と同じ as_back_v
    spear_back:     { clip: 'a1', speed: 0.6, victim: 'as_back_v', gap: 1.6, hit: 0.37, vhit: 0.40, time: 1.6, end: { r: 0, f: 0, yaw: 0 } },
    // 前から（専用の動きが無い武器）：強い技の動き。される側は crit_v（前から深手を受けて、のけぞり、膝が崩れて仰向けに倒れる）
    mace_front:      { clip: 'mc_c2', victim: 'crit_v', gap: 1.5, hit: 0.32, vhit: 0.0, time: 1.4, end: { r: 0, f: 0, yaw: 0 } },
    warhammer_front: { clip: 'wh_cut3', victim: 'crit_v', gap: 1.7, hit: 0.92, vhit: 0.0, time: 1.8, end: { r: 0, f: 0, yaw: 0 } },
    dagger_front:    { clip: 'dg_c2', victim: 'crit_v', gap: 1.1, hit: 0.34, vhit: 0.0, time: 1.2, end: { r: 0, f: 0, yaw: 0 } },
    spear_front:     { clip: 'a1', speed: 0.6, victim: 'crit_v', gap: 1.7, hit: 0.37, vhit: 0.0, time: 1.3, end: { r: 0, f: 0, yaw: 0 } },
    lucerne_front:   { clip: 'lc_cut1', victim: 'crit_v', gap: 2.4, hit: 0.38, vhit: 0.0, time: 1.2, end: { r: 0, f: 0, yaw: 0 } },
  },
  byWeapon: {
    armingsword: { back: 'back', front: 'slide' }, dualsword: { back: 'dualsword_back', front: 'slide' },
    mace: { back: 'mace_back', front: 'mace_front' }, warhammer: { back: 'warhammer_back', front: 'warhammer_front' },
    lucerne: { back: 'lucerne_back', front: 'lucerne_front' }, dagger: { back: 'dagger_back', front: 'dagger_front' },
    spear: { back: 'spear_back', front: 'spear_front' },
  },
};

/**
 * 崩し（ガードブレイク。2026-12-05。利用者の指示）：楯で受けた一撃のスタミナが足りなかった（受けきれなかった）ら、傷は受けずに楯を大きく弾かれ、
 *   time 秒の間、無防備になる（致命攻撃を受ける）。動きは guard_break（楯を持つ英雄。tools/characters/body_moves.py）
 */
export const GUARD_BREAK = { time: 2.0 };

/**
 * 木の物を壊す（2026-12-12。利用者の指示「ドア、タンス、ベットは壊せるクリーチャーにしか壊せません。木は英雄でも頑張れば壊せます」。
 *   利用者が選んだ「大きい魔物も」＝斧屍の叩斬・處刑人の回っているチェーンソー・耕屍の強擊・籠屍の体当たり）。計算は game/wood.js、見た目は render/wood-fx.js。
 *   hp：壊れるまでの強さ。扉・タンス・ベッドは、技の breaks（data.js の CREATURES の moves）か、回っているチェーンソーの一削り（傷 × saw）でだけ減る。
 *   木は、近接の一撃の傷（英雄の武器の強さ）でも減る（片手劍で 11 回ほど・戰鎚で 7 回ほど）。倒れた木は切り株を残す（当たり判定は切り株に残る）。
 *   eject：壊されたタンス・ベッドに隠れていた人が放り出され、尻もちをついて無防備でいる秒。
 *   壊れた扉・家具は試合が終わるまで戻らない。木の楯（SHIELDS の wood）は breaks の技を受けると崩れる（今は木の楯が無いので、仕組みだけ）。
 *   fall・lie・sink：木が倒れきる秒・倒れたまま寝ている秒・地面へ沈んで消える秒（見た目だけ。倒れた木には当たらない）
 */
export const WOOD = {
  hp: { door: 60, wardrobe: 100, bed: 100, tree: 250, iron: 200 },   // iron：地下壕の入口の鉄の戸（2026-12-22。Claude の案 ❓。叩斬は一撃・強擊と体当たりは 2 回）
  saw: 5,
  eject: 1.6,
  fall: 1.8, lie: 3.5, sink: 1.6,
};

/**
 * 鎧の強さ（ひるむか。2026-12-05。利用者の指示）
 *   ヘビーアーマー（heavy）：一撃の衝撃が heavy 以上ならふつうにひるむ。それより弱い衝撃は無視して、ひるまない
 *   スーパーアーマー（super）：どんな衝撃でもひるまない（必殺技の間・水の衣・岩の鎧・クリーチャーの狂信。前の「ひるまない」）
 *   衝撃：攻撃の impact（書いてあれば）。無ければ、傷の元の大きさ × （重い攻撃なら hImpact。軽ければ 1）
 *   誰がヘビーアーマーかは、英雄の toughness・クリーチャーの toughness（まだ誰もいない。仕組みだけ）
 */
export const ARMOR = { heavy: 30, hImpact: 1.5 };

/**
 * スタミナの使い方を軽くする（2026-12-05。利用者の指示「全体的に攻撃などで消費するスタミナを減らし」。倍率は Claude の案）：
 *   attack：攻撃（通常攻撃・溜め・強攻撃・疾驅攻撃・楯の技・弓）、dodge：回避。走る・防禦の構え・楯で受けた分は前のまま
 */
export const STAMINA_USE = { attack: 0.6, dodge: 0.8 };

/** 刻が変わるたびに、生きている英雄の体力を、体力の上限のこの割合だけ戻す（2026-12-05。利用者の指示） */
export const PHASE_HEAL = 0.5;

/**
 * タンス・ベッドに隠れる・出る・探す動き（docs/DESIGN.md「隠れる・探す」。動きは tools/characters/hide_moves.py）。
 * どれも、家具の前の「出る所」に家具の方を向いて立ち、動きを最後までしてから隠れる・出る・開ける（利用者の指示）。
 * 探して見つけたら、引きずり出して無防備にする（2026-12-05 から。前は止めを刺した。止めは致命攻撃で刺す）
 *   inClip・inTime：隠れる動きと長さ（秒。終わると隠れる）、outClip・outTime：出る動き（終わると家具に背を向けて立つ）
 *   searchClip・searchTime・revealAt：探す動き・長さ・中が見える時刻（ここで見つかる）
 *   drag：引きずり出す（clip 攻める側・victim される側。2026-12-05 から：down 秒で引きずり出し終わって攻める側は動ける・
 *         される側は床に仰向けで hold 秒の姿のまま、downTime 秒の間は無防備。止めは致命攻撃で、その時は動きの続き（kill 秒で刺す。time 長さ）を流す。
 *         end 刺し終わりの攻める側の体の位置（右 r・前 f）と向き（右回り yaw）。lie 仰向けの体の腰の所（家具の方を向いた時の右 r・前 f）と、
 *         起き上がった時の向き（家具の方からの右回り yaw）。起き上がるのは supine_up）。
 *         lie は hide_moves.py の drag_wd_v・drag_bed_v の倒れた姿から測った（2026-12-05：どちらも頭が右、足が左。起きると左を向く＝yaw -90）。
 *         引きずり出す動きは片手劍・雙劍だけ（ほかの武器は、探す動きのまま。止めは前からの致命攻撃の動き）
 */
export const HIDE_ACTS = {
  wardrobe: { inClip: 'hide_wd_in', inTime: 1.7, outClip: 'hide_wd_out', outTime: 1.0, searchClip: 'search_wd', searchTime: 1.1, revealAt: 0.8,
    drag: { clip: 'drag_wd', victim: 'drag_wd_v', down: 1.2, hold: 1.3, downTime: 2.6, kill: 1.70, time: 2.53, end: { r: 1.22, f: -0.25, yaw: 25 }, lie: { r: 1.05, f: 0.30, yaw: -90 } } },
  bed: { inClip: 'hide_bed_in', inTime: 1.6, outClip: 'hide_bed_out', outTime: 1.47, searchClip: 'search_bed', searchTime: 1.2, revealAt: 0.7,
    drag: { clip: 'drag_bed', victim: 'drag_bed_v', down: 0.9, hold: 1.05, downTime: 2.6, kill: 1.40, time: 2.27, end: { r: 0.02, f: -0.48, yaw: 40 }, lie: { r: 0.0, f: 0.05, yaw: -90 } } },
};

/**
 * 川の中を歩く・泳ぐ（利用者の指示 2026-11-14：川は泳げる。数は Claude の仮の値。game/swim.js）
 *   depth：これより深いと泳ぐ（m）、float：泳いでいる間、足の高さは水面からこれだけ下（頭と肩が水の上）、speed：泳ぐ速さ（m/s。キャラの速さを掛ける）、
 *   tired：スタミナが尽きたら、この割合の速さ、stamina：泳いでいる間 1 秒に減るスタミナ、
 *   wade：水の中を歩く速さ（腰の深さ 1.2 m で、ふだんのこの割合。浅いほど 1 に近い）、noRun：これより深いと走れない（m）
 *   泳いでいる間は、攻撃・防禦・回避・技能・隠れることはできない
 */
export const SWIM = { depth: 1.25, float: 1.28, speed: 1.7, tired: 0.55, stamina: 4, wade: 0.5, noRun: 0.7 };
/**
 * 潜る（利用者の指示 2026-11-16：水中に潜れるように。息を止められる時間も）。泳いでいる間に、姿勢ボタン（潛水・浮上。PC は X）で潜る・浮く。
 *   depth：浮いている所から潜る深さ（m。川床より下へは行かない）、rate：潜る・浮く速さ（m/秒）、speed：潜っている間の泳ぐ速さの割合
 *   breath：息を止められる時間（秒）。尽きると、ひとりでに浮く。recover：水面で 1 秒に戻る息（秒）、min：潜り直せる息の量（秒）
 *   seen：潜っている人が bot に見える距離（m。それより遠いと見えない。水面の下は見えづらい）
 */
export const DIVE = { depth: 1.5, rate: 1.6, speed: 0.85, breath: 20, recover: 2.5, min: 5, seen: 5 };
/**
 * 落ちる（2026-11-22。天坑：地面の穴へ入ると、縦穴を落ちて下の池に飛び込む。利用者の指示）。足もとの床が start（m）より急に低くなると落ちる。
 *   gravity：重さで速くなる割合（m/秒²）、max：一番速い落ちる速さ（m/秒）、air：落ちている間に横へ動ける割合（歩く速さに対して）。
 *   落ちた時の傷（2026-12-19。利用者の指示「落ちた時の傷を入れて」。数は Claude の案）：hurt
 *     safe：この高さ（m）まで落ちても傷は無い、deadly：この高さから落ちると体力が全部なくなる（その間は落ちた高さに比べて増える。
 *     例：8 m で 4 分の 1・12 m で半分・16 m で 4 分の 3）。天渠（25 m）から落ちれば助からない。
 *     water：この深さ（m）より深い水に落ちれば傷は無い（天坑の池）。浅い水は深さの分だけ傷が減る。
 *     reel：体力のこの割合より多く減ると重い被弾の動き、stagger：この割合より多いとよろめく（どちらも少し動けない）
 *     落ちた高さは、落ち始めの足の高さと着いた足の高さの差（game/combat.js の fallHurt。プレイヤー・bot・クリーチャー・マルチの子も同じ）
 */
export const FALL = { start: 1.2, gravity: 13, max: 26, air: 0.35, hurt: { safe: 4, deadly: 20, water: 1.2, reel: 0.1, stagger: 0.4 } };
/**
 * まばたき（2026-12-05。利用者の指示「全キャラ共通でまばたきを追加し、一瞬画面が真っ暗になるように」「自動で相手の目にも、疲れると多い」）。
 *   every：ふだんの間（秒。この間のどこか）、tired：疲れきった時の間（秒）。time：閉じている秒（tiredTime：疲れきった時）。
 *   fresh：スタミナがこの割合より多ければふだん、spent：この割合より少なければ疲れきり（間は 2 つの間で混ぜる）。
 *   自分の画面は一瞬真っ暗（ui/blink.js）。bot・クリーチャーは閉じている間、目で気づけない（game/senses.js の canSee）。計算は game/blink.js
 */
export const BLINK = { every: [6, 10], tired: [2, 4], time: 0.12, tiredTime: 0.16, fresh: 0.5, spent: 0.1 };
/** 梯子（教会の隠し扉の縦穴。2026-11-22）：上り下りする速さ（m/秒）。動き（ladder_up・ladder_down）はこの速さに合わせて流す */
export const LADDER = { speed: 1.25 };

/** 戦闘の決まりごと */
export const COMBAT = {
  staminaRegen: 22,        // 1 秒に戻るスタミナ
  staminaRegenDelay: 0.6,  // 使ってから戻り始めるまで（秒）
  // 走る・防禦を構えるとスタミナが減り続ける（利用者の指示 2026-11-14。数は Claude の仮の値）：1 秒に減る分
  runStamina: 6,           // 走る（満タンから約 16 秒走れる）
  sprintStamina: 7,        // 疾驅（全速力。10 秒で 70）
  guardHoldStamina: 5,     // 防禦を構えている（受けた傷の分は guardStaminaPerDamage で別に減る）
  windedRecover: 40,       // 走って使い切ったら、ここまで戻るまで走れない（息切れ。約 2.4 秒）
  maxStamina: 100,
  guardReduce: 0.75,       // 防御で減らせる割合（盾なし）
  guardReduceShield: 0.9,  // 盾あり（楯ごとの割合は SHIELDS の cut。無いときだけこれ）
  guardHeavyImpact: 26,    // 防禦で受けた一撃がこれより強い（傷の元の大きさ）か、重い攻撃なら「強い受け」（guard_h）。弱ければ「弱い受け」（guard_l）
  guardArc: 120,           // 防御できる角度（前方、度）
  guardStaminaPerDamage: 1.0, // 防御で受けたダメージ 1 ごとに使うスタミナ
  guardMoveScale: 0.5,     // 防御中の移動の速さ
  attackMoveScale: 0,      // 攻撃・回避などの動きの間の移動の速さ（止まる。利用者の指示 2026-11-14。前は 0.55）
  drawMoveScale: 0.5,      // 弓を引いている間の移動の速さ（ゆっくり歩ける。利用者の指示 2026-11-16。脚は歩き・上半身は引く動き：render/character-view.js）
  bodyRadius: 0.4,         // 当たり判定の体の太さ（m）
  bodyHeight: 1.8,
  gravity: 9.8,
};

/**
 * 全速力（疾驅ボタン。利用者の指示 2026-11-10）：押してから動き出すと time 秒の間、移動スティックを倒すと speed m/s で走る。
 * 終わったら cooldown 秒は使えない（待ち時間は Claude の案）。全速力の間の攻擊ボタンは疾驅攻撃（DASH_ATTACKS）
 */
export const SPRINT = { time: 10, cooldown: 10, speed: 8.0 };

/**
 * 捕捉（ロックオン。2026-11-24。利用者の指示）：「捕捉」ボタン（PC は Tab）で、近くの敵を捕まえる。捕まえている間は、スティックを動かさなくても
 *   体が自動でその敵へ向く（体の回る速さは鎧の重さで決まる BODY_TURN.turn）。もう一度押す（「解除」）と外れる。
 *   捕まえられるのは、range m 以内で、見ている向きの前（左右 fov 度の中）にいて、障害物に挟まれずに直接見える敵だけ
 *   （体の点の visible 以上が、目から直接見える。家の壁・家具・木の幹・岩・丘などにさえぎられた点は数えない。game/sight.js）。
 *   外れるのは：解除を押す・相手が倒れる・相手が隠れる（タンス・ベッド）・相手が keep m より遠くへ行く・相手が lost 秒続けて見えない・
 *   自分が倒れる・隠れる・壁に背を付ける・梯子を掴む。数は Claude の仮の値
 */
export const LOCK = { range: 20, keep: 26, fov: 120, visible: 0.3, lost: 1.2, pitch: 0.6 };
/**
 * 訓練場（2026-12-12。利用者の指示「チェインカウンターや、難しい条件もすぐに可能とする」「訓練場は通常のマップではなくただの訓練場です」。
 *   利用者が選んだ：連鎖は連続で当てた数を数える・すぐできるのは「自分の溜まりを満タン」「好きな相手を出す」「相手を崩れた状態に」。数は Claude の案）
 *   場は world/arena.js、連鎖・崩す・溜まりは game/training.js、板は ui/training-panel.js
 *   radius：動ける円の半径 m・wall：石の壁の内側の半径 m・rings：床の距離の輪 m・foeDist：相手を出す所（自分の前 m）・
 *   chain：前に当ててからこの秒の内に当てれば連鎖が続く（受けられた・自分が当てられたら途切れる）・chainShow：途切れた後も出しておく秒・
 *   heal：相手の体力は、当てられずにこの秒たつと満タンに戻る
 */
export const TRAINING = { radius: 19, wall: 20, rings: [3, 6, 10, 15], foeDist: 3.5, chain: 1.6, chainShow: 2.6, heal: 3,
  // 群（2026-12-28。英雄の動きの完成の①。囲まれた時の寄せを試す）：まわりに置く耕屍の数の上限・自分からの遠さ（m）・置く向き（自分の向きから左右の度。数ごと）
  crowd: 4, crowdDist: 3.2, crowdAt: { 2: [-100, 100], 4: [-70, 70, -150, 150] } };

/**
 * 疾驅攻撃（全速力の間の通常攻撃）：威力が大きい反面、隙も大きい（利用者の指示）。動きは、その武器の強い技の動きを使う
 *   clip・time・hits は技と同じ書き方。damage は武器の damage に掛ける倍率、recover は動きの後に動けない時間（秒。隙）、
 *   lunge は振り始めに前へ滑る距離（m）と時間（秒）
 */
export const DASH_ATTACKS = {
  armingsword: { name: '疾驅斬', clip: 'oh_c1_out', time: 0.8, hits: [0.16], damage: 2.0, reach: 2.4, arc: 110 },
  longsword:   { name: '疾驅斬', clip: 'ls_c1_out', time: 0.93, hits: [0.16], damage: 2.0, reach: 3.0, arc: 40 },
  mace:        { name: '疾驅擊', clip: 'mc_c1_out', time: 0.97, hits: [0.16], damage: 2.0, reach: 2.1, arc: 70 },
  warhammer:   { name: '疾驅擊', clip: 'wh_c1_out', time: 1.27, hits: [0.2, 0.6], damage: 1.6, reach: 2.3, arc: 90 },
  lucerne:     { name: '疾驅擊', clip: 'lc_cut1', time: 1.0, hits: [0.38], damage: 2.0, reach: 3.3, arc: 50 },
  dagger:      { name: '疾驅刺', clip: 'dg_cut3', time: 0.67, hits: [0.22], damage: 2.2, reach: 1.9, arc: 40 },
  dualsword:   { name: '疾驅斬', clip: 'dw_cut3', time: 0.93, hits: [0.32], damage: 2.2, reach: 2.3, arc: 90 },
  spear:       { name: '疾驅突', clip: 'heavy', time: 1.27, hits: [0.55], damage: 2.0, reach: 3.3, arc: 60 },
};
/** 疾驅攻撃の共通の数値：隙（動けない秒）・前へ滑る距離と時間・スタミナ・威力 */
export const DASH = { recover: 0.75, lunge: 1.6, lungeTime: 0.35, stamina: 24, power: 'h' };

/**
 * 寄せ（2026-12-28。利用者の指示「ロックオンしていなくても、攻撃ボタンを押すだけで自動で近い敵に攻撃をするように」「瞬時に複数の敵を相手に器用に」。
 *   docs/DESIGN.md の「英雄の動きの完成」。数は Claude の案 ❓）：英雄が近接の攻撃を始めた時に、近い敵を 1 人選び（捕捉していればその相手）、
 *   振りかぶりの間に向きを合わせ、届かなければ相手の手前まで踏み込む。当たる瞬間までは、選んだ敵へ少しだけ向き直る（利用者が選んだ）。連擊の段ごとに選び直す。
 *   計算は game/combat.js の assistBegin・assistStep
 *   英雄ごと：reach 選ぶ遠さ（m。相手の体の縁まで）、step 踏み込む長さの上限（m）、track 当たる瞬間まで選んだ敵を追う速さ（度/秒）
 *   共通：back 後ろの敵も選ぶ近さ（m）、side 選ぶ角度（見ている向き・スティックの向きから左右の度）、bias 向きのずれを遠さに足す重み（m。真後ろで × 2）、stickBias スティックを倒している時の重み（向きを重く見る）、
 *         gap 踏み込みで止まる所（相手の体の縁から、武器の間合いの割合）、snap 最初に向きを合わせる秒（当たる時刻の 6 割より長くしない）、
 *         stick スティックをこれより倒していれば、その向きの敵を先に選ぶ、lock 捕捉した相手を選ぶ遠さの倍率
 */
export const ASSIST = {
  shield:  { reach: 4.5, step: 2.0, track: 160 },   // 蒼溟聖騎：中くらい
  sword:   { reach: 6.0, step: 3.0, track: 200 },   // 紫電劍聖：攻めの速さが一番（稲妻の一歩）
  polearm: { reach: 5.5, step: 1.0, track: 110 },   // 巖嶽槍王：長い間合い・あまり動かない
  blunt:   { reach: 3.5, step: 1.2, track: 100 },   // 紅焔鎚王：一番遅い
  archer:  { reach: 4.0, step: 1.5, track: 220 },   // 天翔弓聖（短劍）
  cleric:  { reach: 4.0, step: 1.5, track: 220 },   // 天啓聖者
  back: 2.5, side: 100, bias: 3, stickBias: 8, gap: 0.7, snap: 0.14, stick: 0.3, lock: 1.5,
  bowRange: 60,   // 矢が捕捉した相手を狙う遠さ（m）
  stop: 0.06,     // 手応え：英雄の近接が当たった一瞬、当てた人の動き（と当てた人・受けた人の見た目）を止める秒
  cancel: 0.05,   // つなぎ：当てた後、最後の当たりからこの秒たてば、戻りを回避・防禦で切れる
};

/** bot 同士で戦う確率（利用者の指示 2026-11-10：bot 同士の戦いを減らす）。別の bot を見つけたとき、この確率で戦う（決めたら fightFor 秒は変えない）。
 *  攻撃してきた相手とは、いつでも戦う */
export const BOT_RIVALRY = { fight: 0.25, fightFor: 20 };

/** bot の名前（練習モードの相手） */
export const BOT_NAMES = ['玄馬', '志乃', '伊吹', '颯', '朱音', '鐵心'];

/**
 * フェーズ（刻）。duration：長さ（秒）、radius：歩ける範囲の半径（m）、time：時間帯（world/time-of-day.js の TIMES）
 * 歩ける範囲はフェーズで広げない（最初から森全体）。
 * 利用者の指示（2026-11-17）：第 1 刻 朝 3 分・第 2 刻 昼 5 分・第 3 刻 昼 5 分・第 4 刻 夕日 5 分・第 5 刻 夜 10 分。
 *   それ以降は、朝・昼・夕日・夜の順に繰り返す（PHASE_LOOP。長さは最初のめぐりと同じ：朝 3 分・昼 5 分・夕日 5 分・夜 10 分）。
 *   最後の 1 人になるまで刻はめぐり続ける（前の「終刻」と延長戰は無くした）。何番目の刻かは phaseAt(番号) で引く
 */
export const AREA_RADIUS = 240;   // js/config.js の world.playRadius と同じ値（端から端まで 480m。2026-12-19：175 → 240）
export const PHASES = [
  { name: '第1刻', duration: 180, radius: AREA_RADIUS, time: 'morning', note: '朝の森。息を潜め、敵を探せ' },
  { name: '第2刻', duration: 300, radius: AREA_RADIUS, time: 'day',     note: '日が高くなった' },
  { name: '第3刻', duration: 300, radius: AREA_RADIUS, time: 'day',     note: '日はまだ高い' },
  { name: '第4刻', duration: 300, radius: AREA_RADIUS, time: 'dusk',    note: '日が傾き、森が赤く染まる' },
  { name: '第5刻', duration: 600, radius: AREA_RADIUS, time: 'night',   note: '長い夜が来た。暗い森に気をつけよ' },
];
/** 第 6 刻からは、朝・昼・夕日・夜を繰り返す（最後の 1 人になるまで） */
export const PHASE_LOOP = [
  { duration: 180, time: 'morning', note: '夜が明けた。刻はまためぐる' },
  { duration: 300, time: 'day',     note: '日が高くなった' },
  { duration: 300, time: 'dusk',    note: '日が傾き、森が赤く染まる' },
  { duration: 600, time: 'night',   note: 'また夜が来た' },
];
const phaseCache = [];
/** i 番目（0 から）の刻。第 6 刻からは PHASE_LOOP を繰り返す（名前は 第 N 刻） */
export function phaseAt(i) {
  if (i < PHASES.length) return PHASES[i];
  if (!phaseCache[i]) phaseCache[i] = { ...PHASE_LOOP[(i - PHASES.length) % PHASE_LOOP.length], name: `第${i + 1}刻`, radius: AREA_RADIUS };
  return phaseCache[i];
}

/**
 * 技能（スキル。docs/DESIGN.md「技能」）：共通技能は、刻を越えるたびの報酬で 3 つから 1 つ選ぶ（最大 4 つ。まだ作っていない）。
 *   type：SKILL_TYPES。planned：まだゲームの中で使えない（今は圖鑑に載せるだけ。数字は案）。
 *   人物ごとの專用技能（反擊・奧義・強靱・剛力・鷹目・神怒）は、利用者の指示（2026-11-25「今ある技は残しません」）で無くし、必殺技に替えた（ULTIMATES）
 */
export const SKILL_TYPES = { finisher: '必殺', buff: '強化', hinder: '妨害', heal: '回復', stealth: '隱密', sense: '探知' };

/**
 * 属性（利用者の指示 2026-11-25：英雄ごとに 1 つ。時代に合う属性）。name：一文字、color・deep：画面の色（明るい色と濃い色）、rgb：3D の光の色（0〜1）。
 *   色は利用者が選んだ（水＝蒼・雷＝白金と紫・地＝琥珀・炎＝紅と橙・風＝翠・聖＝金）
 */
export const ELEMENT_KINDS = {
  water:   { name: '水', color: '#58b4ff', deep: '#0a3470', rgb: [0.32, 0.68, 1.0] },
  thunder: { name: '雷', color: '#e2d4ff', deep: '#3c1c78', rgb: [0.62, 0.5, 1.0] },   // 3D の光は紫を濃く（白金のままだと、光が白く飛ぶ）
  earth:   { name: '地', color: '#f2ae48', deep: '#5c3208', rgb: [0.98, 0.68, 0.26] },
  fire:    { name: '炎', color: '#ff6a2c', deep: '#701004', rgb: [1.0, 0.38, 0.12] },
  wind:    { name: '風', color: '#62e8a2', deep: '#0c4a2c', rgb: [0.42, 0.94, 0.64] },
  holy:    { name: '聖', color: '#ffdc6e', deep: '#6a4606', rgb: [1.0, 0.86, 0.46] },
};

/**
 * 必殺技（利用者の指示 2026-11-25：各時代の英雄なので、ド派手に。docs/DESIGN.md「必殺技」）。
 *   1 つの試合で uses 回だけ。延長戰（overtime 番目の刻から＝第 6 刻。はじめの長い夜の後）に入ると、もう overtimeUses 回使える。
 *   必殺技の間は無敵（利用者の指示）。終わった後も guardAfter 秒は傷を受けない（Claude の案）
 */
export const ULTIMATE = { uses: 1, overtime: 5, overtimeUses: 1, guardAfter: 0.4 };
/**
 * 英雄ごとの必殺技。element：属性（ELEMENT_KINDS）、crest：紋（ui/crests.js）、name：技の名前、desc：利用者が決めた技の姿（2 回目で作る）。
 *   2026-11-25 の 1 回目は、仕組みと演出の共通部品だけ。技そのものは、どの英雄も仮の「属性の衝撃波」（ULT_BURST）。
 *   長柄騎士・打擊騎士・祓魔僧の技の姿は、利用者の「その他を参考に」で Claude が考えた案（2 回目の前に見てもらう）。秒の数は Claude の案
 */
export const ULTIMATES = {
  shield:  { name: '大海嘯', element: 'water', crest: 'wave',
             desc: '楯を頭上に掲げると、足もとから竜巻のように渦を巻く水が湧き上がって大きくあふれ出し、周りに傷と強い吹き飛ばしを与えて、蒼溟聖騎を覆い隠す。その後 10 秒、渦巻く水をまとい、受ける傷が半分になり、ひるまず、矢などの遠くからの攻撃を弾く' },
  sword:   { name: '雷霆一閃', element: 'thunder', crest: 'swords',
             desc: '閃光で目をくらませて稲妻になり、稲妻の姿のまま超高速で 12 回ほど折れ曲がって敵を貫く（貫かれた敵はしびれ続ける）。体に戻ると同時に構え、カメラの向きへ一瞬で踏み込んで間の敵を斬り裂き、最後に落雷が落ちる。その後 10 秒、雷をまとい、回避と疾驅で稲妻になる（回避は遠くまで動けて、その間は無敵。どちらも時々自分に落雷が落ちる）' },
  polearm: { name: '千岩槍獄', element: 'earth', crest: 'mountain',
             desc: '槍を地面へ突き立てると、地が割れて周りから岩の槍が次々に突き上がり、敵を打ち上げて閉じ込める。最後に大きな岩の槍が真下から突き上がる。その後 10 秒、岩の鎧をまとい、受ける傷が半分になり、ひるまず、吹き飛ばされない。槍を楯で受けた相手はよろめく' },
  blunt:   { name: '紅蓮崩天', element: 'fire', crest: 'hammer',
             desc: '武器を振りかぶって炎の柱の中へ跳び上がり、落ちながら地面へ叩きつける。地が裂けて溶けた岩と炎が噴き上がり、周りを焼き払う（当たった敵は火炎になる）。その後 10 秒、紅蓮の炎をまとい、一撃ごとに炎が爆ぜ、楯の上からでも傷が通る' },
  archer:  { name: '颶風一矢', element: 'wind', crest: 'wing',
             desc: '鷹の目で、建物を全部通して敵の姿を捉え、同時に大きな大弓を取り出して、嵐をまとうほど速い大きな矢を放つ。家さえ貫いて、通り抜けられるほどの穴が開く。その後 12 秒、鷹の目で建物越しに敵の姿が見え続ける' },
  cleric:  { name: '天門開闢', element: 'holy', crest: 'halo',
             desc: '宙に浮いて天を仰ぐと、頭上の空に光の門が開き、無数の光の槍が周りへ降りそそぐ（当たった敵は目がくらむ）。最後に門から太い光の柱が落ちる。その後 10 秒、光輪をまとい、傷が少しずつ癒え、受けた攻撃の一部を光で返す' },
};
/**
 * 1 回目の仮の必殺技：属性の衝撃波（どの英雄も同じ。2 回目で英雄ごとの技に替える）。
 *   time 秒の動きの at 秒に、周り radius m へ衝撃波を放つ。damage：傷（端で minK 倍）、物理ではない（楯で受けても半分は通る）、
 *   push・pushMin：吹き飛ぶ距離（m。近いほど遠く）、stun：ひるむ秒。数は Claude の案
 */
export const ULT_BURST = { time: 2.2, at: 1.25, radius: 8, damage: 40, minK: 0.4, push: 6.5, pushMin: 2, stun: 1.3 };
/**
 * 英雄ごとの必殺技の数（2 回目。2026-11-25。利用者が決めた技の姿は ULTIMATES の desc。数は Claude の案。ここに無い英雄は、まだ仮の ULT_BURST）。
 *   time：動きの長さ（秒。この間は無敵）、aura：技の後に纏う物（time 秒）
 *   楯劍騎士（大海嘯）：at 秒に水があふれる。radius m に傷 damage（端で minK 倍。水は物理ではない＝楯でも半分通る）と、強い吹き飛ばし（push〜pushMin m）。
 *     水の衣：受ける傷が cut の割合だけ減る（半分）・ひるまない・矢と飛ぶ奇跡を弾く
 *   劍騎士（雷霆一閃）：flash＝閃光（range m 以内で見えている敵が blind 秒目くらみ）。bolt＝稲妻の姿で turns 回折れて走る（from〜to 秒・range m の中の敵を貫く。
 *     道の幅 width m の中の敵に傷 damage（1 人 maxHits 回まで。その後はしびれだけ）・しびれは技が終わるまで＋para 秒）。stance＝体に戻って構える時刻。dash＝カメラの向き（bot は相手の向き）へ dist m を一瞬で踏み込み、
 *     幅 width m の中の敵を斬る（傷 damage）。strike＝最後の落雷（radius m に傷 damage・雷痺を buildup 溜める）。
 *     雷の衣：回避の距離が dodge 倍で、回避の間はずっと無敵。回避・疾驅の間は稲妻の姿になり、every 秒ごとに自分へ落雷（周り radius m の敵に傷 damage）
 *   弓兵（颶風一矢）：release 秒に嵐の大矢を放つ（speed m/秒・range m までまっすぐ。幅 width m の中の人・木・壁を貫く。傷 damage は楯でも防げない・横へ push m 吹き飛ばす）。
 *     家の壁に通れる穴（幅 hole.w m・高さ hole.h m）。始めから鷹の目（建物越しに敵が見える）で、技の後も hawk 秒続く。大弓は長弓を bow 倍の大きさで持つ
 *   （2 回目の後半。2026-11-26。技の姿は Claude の案を利用者が「次行きましょう」で進めた）
 *   長柄騎士（千岩槍獄）：at 秒に槍を地面へ突き立てる。rings＝岩の槍が輪になって次々に突き上がる（at 秒に r0〜r1 m の帯の敵に傷 damage・
 *     launch m 打ち上げる（見た目）・pin 秒閉じ込める＝動けない）。big＝最後に大きな岩の槍が、閉じ込めた敵（いなければ近くの敵・前 ahead m）の真下から
 *     突き上がる（range m まで。半径 radius m に傷 damage・launch m 打ち上げる）。岩の衣（岩の鎧）：受ける傷が cut だけ減る・ひるまない・吹き飛ばされない・
 *     槍を楯で受けた相手はよろめく
 *   打擊騎士（紅蓮崩天）：炎の柱の中へ跳び上がり（jump：from 秒に跳ぶ・apex 秒に一番高く height m・at 秒に叩きつける。前へ dist m まで。bot は相手の方へ）、
 *     叩きつけると周り radius m に炎の傷 damage（端で minK 倍）・吹き飛ばし（push〜pushMin m）。blaze m 以内は火炎になる（溜まり 100%）、外は buildup %。
 *     地の裂け目 fissures か所に地面の火。紅蓮の衣：近接の一撃ごとに炎が爆ぜる（当てた相手のまわり radius m に炎の傷 damage・火炎を buildup 溜める）・楯の上からでも傷が通る
 *   祓魔僧（天門開闢）：lift m 宙に浮き（rise 秒の間に上がり、down 秒の間に下りる）、at 秒に頭上 gate m に光の門が開く。rain＝from〜to 秒に count 本の光の槍が、
 *     半径 radius m に降る（aim の割合は敵を狙う。fall 秒で落ちる）。当たると半径 hit m に傷 damage・blind 秒目がくらむ（1 人 maxHits 本まで）。
 *     pillar＝at 秒に門から太い光の柱が落ちる（自分のまわり radius m に傷 damage・吹き飛ばし push m）。光輪：1 秒に最大体力の heal ずつ癒える・受けた傷の reflect を光で返す
 *   reach：bot が使う目安の届く所（m）
 *   buildup：当てた相手に溜める自分の属性の状態異常（③-1。2026-11-27。大海嘯＝濡・千岩槍獄＝重・颶風一矢＝崩。雷霆一閃・紅蓮崩天は前から。天門開闢は目くらましを直接かける）
 */
export const ULT_SPECS = {
  shield: { time: 2.2, at: 1.25, radius: 8.5, damage: 46, minK: 0.4, push: 9, pushMin: 3, stun: 1.5, buildup: 100,
            aura: { kind: 'water', time: 30, cut: 0.5 } },
  sword:  { time: 3.0, flash: { at: 0.06, range: 18, blind: 1.3 },
            bolt: { from: 0.38, to: 1.5, turns: 12, range: 16, width: 1.4, damage: 9, maxHits: 3, para: 2.0 },
            stance: 1.5, dash: { at: 1.92, time: 0.12, dist: 11, width: 1.8, damage: 32 },
            strike: { at: 2.3, radius: 3.6, damage: 26, buildup: 60 },
            aura: { kind: 'thunder', time: 30, dodge: 1.7, every: 1.1, radius: 2.6, damage: 12 } },
  archer: { time: 2.4, release: 1.45, bow: 1.8, hawk: 12,
            arrow: { speed: 85, range: 160, width: 1.1, damage: 72, push: 3.5, buildup: 100 },
            hole: { w: 1.7, h: 2.15 } },
  polearm: { time: 2.6, at: 0.62, reach: 6.5,
             rings: [{ at: 0.72, r0: 0.6, r1: 3.3 }, { at: 0.98, r0: 3.3, r1: 5.1 }, { at: 1.24, r0: 5.1, r1: 6.9 }],
             damage: 16, launch: 1.2, pin: 1.8, buildup: 40,
             big: { at: 1.85, range: 8, ahead: 3.5, radius: 1.6, damage: 34, launch: 2.6, buildup: 60 },
             aura: { kind: 'rock', time: 30, cut: 0.5 } },
  blunt:   { time: 2.4, at: 1.3, reach: 9,
             jump: { from: 0.42, apex: 0.95, height: 3.6, dist: 5.5 },
             radius: 7, damage: 44, minK: 0.4, push: 6, pushMin: 2, stun: 1.2, blaze: 3.5, buildup: 60, fissures: 7,
             aura: { kind: 'fire', time: 30, radius: 2.2, damage: 8, buildup: 25 } },
  cleric:  { time: 3.0, at: 0.75, reach: 8, lift: 1.3, rise: [0.1, 0.7], down: [2.55, 2.95], gate: 9,
             rain: { from: 0.95, to: 2.2, count: 22, radius: 9, aim: 0.5, fall: 0.18, hit: 1.1, damage: 11, blind: 1.6, maxHits: 3 },
             pillar: { at: 2.35, radius: 4.2, damage: 30, push: 5 },
             aura: { kind: 'holy', time: 30, heal: 0.025, reflect: 0.3 } },
};

/**
 * 仮の必殺技の動き（2 回目で、英雄ごとの専用の動きを Blender で作る）：今ある大きな技の動きを、衝撃波の時刻に合わせて流す。
 *   持っている武器ごと（祓魔僧は人物で cl_ult）。pre：溜めの間に流す動き（無ければ clip をゆっくり流す）、clip：放つ動き、hit：clip の中の、放つ時刻（秒）
 */
export const ULT_POSE = {
  armingsword: { clip: 'oh_c2', hit: 1.2 },
  mace:        { pre: 'mc_c2_hold', clip: 'mc_c2', hit: 0.32 },
  dualsword:   { clip: 'dw_c2', hit: 0.58 },
  longsword:   { clip: 'ls_ult', hit: 0.42 },
  greatsword:  { clip: 'ls_ult', hit: 0.42 },
  spear:       { clip: 'heavy', hit: 0.62 },
  warhammer:   { pre: 'wh_c2_hold', clip: 'wh_c2', hit: 0.72 },
  lucerne:     { pre: 'lc_c2_hold', clip: 'lc_c2', hit: 0.79 },
  dagger:      { pre: 'dg_c2_hold', clip: 'dg_c2', hit: 0.34 },
  longbow:     { pre: 'draw', clip: 'shoot', hit: 0.04 },
  cleric:      { clip: 'cl_ult', hit: 1.4 },
};

/**
 * 祓魔僧の奇跡（利用者の指示 2026-11-17：刻の報酬で 3 つから 1 つ選んで覚える。持てるのは最大 4 つ。左手の奇跡ボタンで唱え、替ボタンで選ぶ）。
 *   2 回に分けて作った（利用者が選んだ）：1 回目は自分に掛ける奇跡（治癒・蘇生・光壁・淨炎）、2 回目は飛ばす・落とす奇跡（天光柱・聖火彈・神罰雷）。
 *   clip・time：唱える動きと長さ（秒）、at：効き目が出る時刻（それより前に攻撃を受けてひるむと、唱えるのが途切れる。待ち時間は始まらない）、
 *   cd：唱えた後の待ち時間（秒）、short：刻の褒美の札に出す短い説明。数字は Claude の案（遊んでみて直す）。effect は game/miracles.js と combat.js が見る
 */
export const MIRACLES = {
  heal:   { name: '治癒', short: '体力の 4 割が戻る', type: 'heal', effect: 'heal', clip: 'tk2_heal', time: 1.3, at: 0.9, cd: 40, amount: 0.4,
            desc: '片膝を着き、護符を額へ寄せて祈り、体力の 4 割が戻る。燃えているのも消える' },
  revive: { name: '蘇生', short: '倒されても一度だけ蘇る', type: 'heal', effect: 'revive', clip: 'tk2_revive', time: 1.7, at: 1.1, cd: 90, life: 90, hp: 0.4, invuln: 3,
            desc: '胸の前で腕を交差させて身を縮め、天へ両腕を広げて、90 秒の間、加護を受ける。その間に倒されると、一度だけ光の中から蘇る（体力 4 割。蘇ってから 3 秒は傷を受けない）' },
  wall:   { name: '光壁', short: '光の壁で攻撃と矢を防ぐ', type: 'buff', effect: 'wall', clip: 'tk2_s3', time: 0.9, at: 0.55, cd: 35, life: 10, guard: 70, width: 3.2, height: 2.6, ahead: 1.5,
            desc: '護符を前へ突き出し、前に光の壁（幅 3.2 m・高さ 2.6 m）を 10 秒張る。向こうからの攻撃と矢を、傷 70 の分まで受け止める（超えると砕ける）。人は通り抜けられる' },
  flame:  { name: '淨炎', short: '鎚矛に炎。当てた相手が燃える', type: 'buff', effect: 'flame', clip: 'tk2_flame', time: 1.1, at: 0.7, cd: 45, life: 15, fire: 0.3, buildup: 30,
            desc: '護符を鎚矛の柄に沿って滑らせて清め、鋭く振り下ろして、15 秒、清めの炎をまとわせる。当たるたびに炎の傷（武器の 3 割。楯でも半分は通る）を足し、少し燃やし、火炎を 30% 溜める' },
  // 2 回目（2026-11-17。飛ばす・落とす奇跡）
  //   天光柱：range m 以内・前 35 度の中の一番近い敵のまわり（いなければ center m 先）に、dur 秒の間に count 本の光の柱が降る。
  //     1 本ごとに warn 秒前に地面に光の輪が出る（見て避けられる）。半径 radius m に傷 damage と、blind 秒の目くらまし
  pillar:   { name: '天光柱', short: '空から光の柱が降りそそぐ', type: 'finisher', effect: 'pillar', clip: 'tk2_pillar', time: 1.57, at: 1.0, cd: 50,
              range: 18, center: 9, spread: 3.0, count: 7, dur: 2.0, warn: 0.55, radius: 1.2, damage: 16, blind: 2.5,
              desc: '鎚矛を天へ突き上げて光を呼び、前へ振り下ろす。前の敵のまわり（いなければ 9 m 先）に、2 秒の間に光の柱が 7 本ばらばらに降る（降る少し前に地面に光の輪が出る）。当たると傷 16 と、2.5 秒目がくらむ（聖の力。楯で受けても半分は通る）' },
  //   （2026-12-31 の 14 回目）奇跡の動きは天啓聖者の新しい動き tk2_。聖火彈は後ろへ跳びながら放つ（hop：at の秒の間に h m 跳び、後ろへ back m。見た目の高さ f.lift）
//   聖火彈：speed m/秒で飛ぶ火の玉。seek m 以内・前 50 度の中の一番近い敵を、1 秒に turn 度まで曲がって追う。life 秒で消える。
  //     人・壁・木・地面に当たると爆発：半径 radius m に傷 damage（端で minK 倍）・外へ吹き飛ばす（push〜pushMin m）・burn 秒燃える
  fireball: { name: '聖火彈', short: '敵を追う火の玉。爆発して吹き飛ばす', type: 'finisher', effect: 'fireball', clip: 'tk2_fireball', time: 1.03, at: 0.42, cd: 35,
              hop: { at: [0.16, 0.58], h: 0.4, apex: 0.45, back: 3 },
              speed: 11, turn: 95, life: 3.5, seek: 25, radius: 3, damage: 26, minK: 0.4, push: 4, pushMin: 1.2, buildup: 60,
              desc: '後ろへ跳びながら、護符を握った拳を突き出して火の玉を放つ。前の敵を追いかけ（曲がり方には限りがある）、当たると爆発する（周り 3 m に炎の傷 26〜10・外へ吹き飛ばす・少し燃やし、火炎を最大 60% 溜める。楯では半分）' },
  //   神罰雷：speed m/秒でまっすぐ飛ぶ雷の槍（range m まで）。当たると傷 damage と、shock 秒しびれて動けない。楯で受けると傷は半分・しびれは guardShock 秒
  thunder:  { name: '神罰雷', short: '雷の槍。当たった相手は雷痺する', type: 'finisher', effect: 'thunder', clip: 'tk2_thunder', time: 1.03, at: 0.62, cd: 40,
              speed: 42, range: 45, damage: 28, buildup: 100,
              desc: '左の拳を天へ突き上げて雷を受け、雷の槍を担いで投げる（まっすぐ速く、45 m まで。上下の向きも狙える）。当たると雷の傷 28・少ししびれ、雷痺を 100% 溜める（そのまま雷痺して無防備になる。楯で受けると傷も溜まりも半分）' },
};
/**
 * 属性と状態異常（利用者の指示 2026-11-18）。炎・雷・聖（天光柱・必殺技の衝撃波）は物理ではない：
 *   楯で前から受けても、guardPass の割合は通る（鳶形楯・大楯でも半分）。
 *   炎・雷は当たるたびに状態異常が溜まり（蓄積。0〜100%。溜まる量は攻撃ごとに違う）、100% で発動する。
 *   溜まりは decayDelay 秒の間、新しく溜まらないと、1 秒に decay % ずつ減る（Claude の案）
 *   炎：当たるたびに少し燃える（slip 秒・1 秒に slipDps）。100% で火炎：blaze 秒、強く燃える（1 秒に blazeDps）。その間に草・木に触れると火が移る
 *       （地面の火 ground。触れた人も燃えて溜まる。燃やした本人には効かない）。消し方：回避を dodges 回続ける（間が gap 秒以内）・水に入る・治癒。
 *       消せないまま時間が来ると、焦げて倒れる
 *   雷：当たるたびに少ししびれる（jolt 秒）。100% で雷痺：paralysis 秒しびれ続けて無防備（致命の一撃を受ける）
 */
/*
 *   （2026-11-27。③-1。利用者が決めた：新しい状態異常 4 つと、属性どうしの組み合わせ。数は Claude の案）
 *   水：100% で濡：wet 秒、歩き・走りが slow 倍・スタミナの戻りが regen 倍。濡れた時に燃えている・火炎は消える。
 *       消火（いつも）：濡れている間は燃え始めず、炎の溜まりが fireCut 倍。感電：濡れている相手には雷の傷と溜まりが shock 倍。泥濘：濡れている相手には地が mud 倍溜まる
 *   地：100% で重：発動した時に転ぶ（fall 秒、倒れて起き上がる）。heavy 秒、回避の距離が dodge 倍・走れない。
 *       不動：重い間は風が溜まらず、吹き飛ばされない
 *   風：100% で崩：push m 吹き飛ばされ、stagger 秒よろめく（その間は防禦できない）。
 *       煽火：燃えている・火炎の相手に風が当たると、まわり fan.radius m の敵にも炎が fan.buildup 溜まって燃える
 *   聖：100% で眩：blind 秒、目がくらむ（天光柱と同じ。bot は相手を見失う）。盲撃：目がくらんでいる相手には、致命攻撃（背刺の外）の傷が 1.25 倍（2026-12-05 から。前は前・横からの暗殺も後ろからと同じ傷）
 */
export const ELEMENTS = {
  guardPass: 0.5,
  fire: { slip: 3, slipDps: 2, decay: 8, decayDelay: 4, blaze: 10, blazeDps: 4, dodges: 3, gap: 1.6,
          ground: { life: { grass: 7, tree: 12 }, radius: { grass: 1.1, tree: 1.4 }, dps: 4, buildup: 15, max: 32, every: 0.25 } },
  thunder: { jolt: 0.45, decay: 8, decayDelay: 4, paralysis: 3.5 },
  water: { decay: 8, decayDelay: 4, wet: 8, slow: 0.8, regen: 0.5, fireCut: 0.5, shock: 1.5, mud: 1.5 },
  earth: { decay: 8, decayDelay: 4, heavy: 6, fall: 1.2, dodge: 0.5 },
  wind:  { decay: 8, decayDelay: 4, push: 4, stagger: 2.0, fan: { radius: 3, buildup: 30 } },
  holy:  { decay: 8, decayDelay: 4, blind: 3 },
  // 出血（2026-12-05。利用者の指示：耕屍の鍬で溜まる）：100% で体力の上限の burst の割合の傷（楯・鎧では減らない）。地面に血の跡が残る（render/blood.js）。
  //   属性ではない（纏・刻の報酬には出ない）。数は Claude の案
  bleed: { decay: 6, decayDelay: 5, burst: 0.25 },
  // 呪い（2026-12-05。利用者の指示「呪いは100%に達すると即死する状態異常」「100%に達したら、体から闇の輝石が突き出てきて即死するように」）：
  //   誦屍の呪詛の衝撃波 1 つで wave 溜まる（楯で受けると半分・回避で避ける）。英雄だけに溜まる。治癒と光の纏で消える。
  //   属性ではない（纏・刻の報酬には出ない）。数は Claude の案
  curse: { decay: 5, decayDelay: 4, wave: 35 },
};
/** 状態異常の名前（溜まりの棒・知らせ。属性 → 状態異常） */
export const AILMENTS = { fire: '火炎', thunder: '雷痺', water: '濡', earth: '重', wind: '崩', holy: '眩', bleed: '出血', curse: '呪' };
/**
 * 属性強化（刻の報酬。2026-11-27。利用者が決めた：報酬の 3 枚のうち 1 枚はいつも属性強化。纏 → 操 → 従の順に 1 段ずつ）
 *   纏（enchant）：試合の終わりまで、武器に自分の属性を纏う。近接・矢が当たるたびに、属性の傷（武器の傷の damage 倍。楯でも半分通る）と、
 *     状態異常の溜まり buildup。操・従は、まだ作っていない（操は ③-2、従はクリーチャーを作ってから）
 */
export const ENCHANT = { damage: 0.2, buildup: 20 };
export const ELEMENT_STEPS = [
  { id: 'enchant', name: '纏', short: '武器に属性を纏う' },
  { id: 'control', name: '操', short: '属性を操る技（操ボタンが増える）' },
  { id: 'servant', name: '従', short: '属性の魔物を従える', planned: true },
];
/**
 * 操（属性強化の 2 段目。2026-11-28。利用者が選んだ案。数は Claude の案）：操ボタン（PC は B）で、その人の属性を操る技。待ち時間 cd 秒。
 *   clip：動き（time 秒に合わせて流す。at 秒に効く）。英雄ごと：
 *   楯劍騎士「水鞭」：前 range m・arc 度を水の鞭でなぎ払う（傷 damage・濡 buildup・pull m 引き寄せる）
 *   劍騎士「雷步」：見ている向きへ dist m、稲妻になって移る（travel 秒。その間は無敵）。通り道の幅 width m の敵に傷 damage・雷 buildup
 *   長柄騎士「岩壁」：前 ahead m に岩の壁（幅 width m・高さ height m・life 秒）。攻撃と矢を止め（hp まで受けると崩れる）、人も通れない
 *   打擊騎士「爆炎」：前 ahead m の地面を叩いて爆炎（半径 radius m に炎の傷 damage・炎 buildup・push m 吹き飛ばす・地面の火 fires か所）
 *   弓兵「旋風」：life 秒、自分のまわりに旋風（半径 radius m。矢と飛ぶ奇跡をそらす。始めに近くの敵を push m 吹き飛ばし・崩 buildup）
 *   祓魔僧：ボタンは増やさない（奇跡のボタンがあるため）。奇跡の待ち時間が cdCut だけ短く、攻める奇跡が当たると眩が buildup 溜まる
 */
export const CONTROL = {
  shield:  { name: '水鞭', el: 'water', clip: 'sh2_whip', time: 1.0, at: 0.42, cd: 22, range: 6, arc: 70, damage: 14, buildup: 40, pull: 1.5 },
  sword:   { name: '雷步', el: 'thunder', clip: null, time: 0.45, at: 0.06, cd: 18, dist: 6, travel: 0.18, width: 1.6, damage: 10, buildup: 30, trap: 2.4, trapDamage: 12, trapBuildup: 45 },   // 後ろへ退く。trap 元いた所に落ちる雷の半径
  // 岩壁の動きは gk2_wall（2026-12-30 の 8 回目。後ろへ跳び退き（back＝[始め, 終わり, m]）、前の地面をすくい上げる。前の sp_wall は残している）
  polearm: { name: '岩壁', el: 'earth', clip: 'gk2_wall', time: 1.07, at: 0.42, back: [0, 0.24, 1.4], cd: 28, ahead: 2.2, width: 4, height: 2.2, life: 10, hp: 120 },
  // 打擊騎士は叩きつけの動きを武器ごとに使う（[動き, 叩く秒, 動きの長さ]。鎚矛「地碎」・戰鎚・長柄鎚「打落」）。
  //   紅焔鎚王の戰鎚「灼天」は ko2_blast（2026-12-30 の 10 回目。右肩へ担いで斜めに叩きつける。前の wh_cut3 は残している）
  blunt:   { name: '爆炎', el: 'fire', clip: { mace: ['mc_c2', 0.32, 1.0], warhammer: ['ko2_blast', 0.36, 1.1], lucerne: ['lc_cut1', 0.38, 0.85] }, cd: 22,
             ahead: 3, radius: 2.8, damage: 16, buildup: 40, push: 1.6, fires: 3 },
  archer:  { name: '旋風', el: 'wind', clip: 'bw_gale', time: 0.8, at: 0.35, cd: 25, life: 3, radius: 3.2, push: 3, buildup: 40, stun: 0.6 },
  cleric:  { name: '聖化', el: 'holy', passive: true, cdCut: 0.2, buildup: 30 },
};

/** 奇跡を持てる数（2026-11-27 から、祓魔僧は初めから全部の奇跡を使える＝7 つ。前は刻の褒美で 1 つずつ・最大 4 つ） */
export const MIRACLE_SLOTS = 7;
/** 蘇る動きの長さ（秒。cl_rise。この間と、その後 MIRACLES.revive.invuln 秒は傷を受けない） */
export const REVIVE_TIME = 1.9;

/**
 * 貫く矢（f.pierceArrow が付いている人が次に放つ 1 本。人も木も壁も貫く）：傷・速さの倍率と飛ぶ秒。
 *   前は弓兵の鷹目で使った（2026-11-25 に無くした）。2 回目で、弓兵の必殺技「颶風一矢」の大きな矢に使う
 */
export const PIERCE_ARROW = { damage: 2.0, speed: 1.3, life: 3 };
/** 鷹の目（白黒にして、range m 以内の敵の体温を壁越しに描く。render/heat-vision.js）。前は弓兵の鷹目。2 回目で「颶風一矢」の後に使う（f.hawkEye：残りの秒） */
export const HAWK_EYE = { range: 80 };
export const SHARED_SKILLS = {
  imbue:   { name: '屬性付與', type: 'buff', time: 15, cd: 60, planned: true,
             desc: '15 秒、武器にマップの屬性を宿す（森は火。当たった相手は燃えて少しずつ傷が増え、草や木に燃え移る）' },
  warcry:  { name: '鬨聲', type: 'hinder', time: 0, cd: 45, planned: true,
             desc: '雄叫び。周り 8 m の敵が 1 秒ひるみ、自分のスタミナが全部戻る。大きな声なので居場所が知れる' },
  gale:    { name: '疾風', type: 'buff', time: 8, cd: 40, planned: true,
             desc: '8 秒、移動が 30% 速くなり、走る・回避でスタミナが減らない' },
  ironskin:{ name: '鐵膚', type: 'buff', time: 8, cd: 50, planned: true,
             desc: '8 秒、受ける傷が 40% 減り、軽い攻撃ではひるまない' },
  bandage: { name: '止血', type: 'heal', time: 4, cd: 60, planned: true,
             desc: '4 秒かけて体力の 35% が戻る。その間は攻撃できず、ゆっくり歩く' },
  smoke:   { name: '煙玉', type: 'hinder', time: 8, cd: 45, planned: true,
             desc: '投げた所に煙が 8 秒広がる（半径 6 m）。中も、その向こうも見えない' },
  shadow:  { name: '隱形', type: 'stealth', time: 10, cd: 50, planned: true,
             desc: '10 秒、足音と息遣いがしない。しゃがみ歩きが、ふつうの歩きと同じ速さになる' },
  foresee: { name: '見切', type: 'buff', time: 5, cd: 40, planned: true,
             desc: '5 秒以内に受けた最初の攻撃を、自動でぴったり回避する。そのあと周りが 2 秒ゆっくりになる' },
};

/**
 * 戰鬥（試合の形）と戰場（マップ）。大廳の「戰鬥」から選ぶ。今は蠱毒と森だけ
 */
export const MODES = {
  kodoku: { name: '蠱毒', desc: '4 人で、最後の 1 人になるまで生き残りを争う。試合は刻（こく）という区切りで進み、時間が来るたびに次の刻へ移って、越えると褒美を選べる。刻は朝 3 分・昼 5 分・昼 5 分・夕日 5 分・夜 10 分と進み、その後は朝・昼・夕日・夜を繰り返す。相手はコンピューターが動かす bot か、下の「相手」で友達と（4 人まで。空いた所は bot）' },
};
export const MAPS = {
  forest: { name: '森', desc: '混淆林・深林・大草原・村。端から端まで 350m。刻が進むと、朝から昼・夕暮れ・夜へ移る' },
};
/** 時代（キャラ・兵器の時代。今は中世だけ。キャラに era が無ければ中世） */
export const ERAS = { medieval: { name: '中世' } };

/**
 * 兵器と變異：試合の前に、キャラの時代のものからそれぞれ 1 つだけ選ぶ。強いほど遅く届く
 *   tier：この番号の刻（1 なら第1刻）を越えたとき（時間が止まる間）に届く
 *   兵器は届くと近くに来る（馬は呼ぶと来る、攻城兵器は近くに置かれる）。變異はクリーチャーに変わる藥で、届いた後いつでも飲める
 *   planned：中身（乗る・撃つ・クリーチャーになる）はまだ無い。今は届いた知らせだけ
 */
export const ARMS = {
  horse:     { name: '馬',     tier: 1, era: 'medieval', desc: '速く走れる。呼ぶと来る', planned: true },
  barded:    { name: '鎧馬',   tier: 2, era: 'medieval', desc: '鎧を着けた馬。矢や刃に強い。呼ぶと来る', planned: true },
  ballista:  { name: '弩砲',   tier: 3, era: 'medieval', desc: '大きな弩。遠くの敵を貫く。近くに置かれる', planned: true },
  trebuchet: { name: '投石機', tier: 4, era: 'medieval', desc: '大きな石を遠くへ投げる。近くに置かれる', planned: true },
};
export const MUTATIONS = {
  potion1: { name: '1號藥', tier: 1, era: 'medieval', creature: null, desc: '飲むと小さなクリーチャーに変わる', planned: true },
  potion2: { name: '2號藥', tier: 2, era: 'medieval', creature: null, desc: '飲むと中くらいのクリーチャーに変わる', planned: true },
  potion3: { name: '3號藥', tier: 3, era: 'medieval', creature: null, desc: '飲むと大きなクリーチャーに変わる', planned: true },
  potion4: { name: '4號藥', tier: 4, era: 'medieval', creature: null, desc: '飲むと最も強いクリーチャーに変わる', planned: true },
};

/**
 * クリーチャー（2026-12-04。利用者の指示：人の形から作る。1 体目は「消えた村人の成れの果て」の 3 種。
 *   農民は鍬・教導師は本・奴隷は子供のように小さい体で猫背、足に鎖で重りを付けられている。色んな時代が混ざるが、見た目だけが違う物は作らない）。
 *   戦い方の違い・名前・数は Claude の案（docs/DESIGN.md「クリーチャー」）。模型は利用者が Tripo・Meshy で作った物（2026-12-04。tools/characters/build_creature.py）
 *   name：知らせ・圖鑑の名前、era：着ている物の時代、kind：圖鑑の分類（game/codex.js の CREATURE_KINDS）
 *   hp・armor（受ける傷の倍率）・weight（重さ：ひるみ・足音）・size（体の大きさ。目の高さ・当たる高さ・模型の大きさ）
 *   speed：歩きの速さ（英雄の歩き 3 m/s に掛ける）、run：追う時はその何倍か（英雄の走り 4.5 m/s より遅い＝走れば逃げられる）、
 *   amble：追っていない間（うろつく・探す・帰る）の歩きをさらに何倍にするか（無ければ 1）
 *   look：見た目（model＝assets/creatures/ の模型、tools＝手に持つ道具 { id（render/weapons.js）, socket（模型の点）, rot（度） }、chain＝足首の鎖と鉄球）
 *   sight：目の届く距離（m。前の 120 度）、hear：耳の良さ（音が届く距離の倍率）、home：居場所のまわりを歩き回る広さ（m）、give：見失ってから諦めるまで（秒）
 *   attack：攻撃（reach・arc・windup・recovery・damage・power・guardPierce は武器と同じ。cool：次の攻撃まで（秒）・clip：模型の動きの名前）
 */
// backstab：背後から背刺を取れるか（2026-12-05。耕屍は利用者の指示。2026-12-06 に利用者の指示「鎖童に対してバックスタブ、正面からの致命の一撃も可能。誦屍も同じく」で、
//   鎖童も取れるようにした（前は Claude の案で「小さく取れない」）。正面からの致命の一撃は、どのクリーチャーも無防備な時に入れられる（game/critical.js）
export const CREATURES = {
  // 耕屍：鍬を持った農民の成れの果て（今の作業着）。遅いが、鍬の振り下ろしが重い。楯で受けると鍬で楯を引っ掛けられ、スタミナを大きく削られる（drain）。
  // 2〜3 体で畑にいる（群れ group）
  // 2026-12-05（利用者の指示「共通」の 2 回目）：走れない（run 1）・鍬の傷は出血を溜める・ふだんは畑を耕す（till）・技は 4 つ（moves）。
  //   正面からだけ致命攻撃を入れられる（crit）。エネルギー（必殺技のゲージ。時間で溜まる）は 1 つだけで、拘束攻撃（hook）に使う。
  //   プレイヤーが操作する時（教練。③ で 1 號藥）の体力は play.hp。数は Claude の案（docs/DESIGN.md「耕屍を操作する」）
  farmer: { name: '耕屍', era: '現代', kind: 'dead', backstab: true, hp: 70, armor: 1.0, weight: 'medium', size: 1.0, speed: 0.4, run: 1.0, sight: 32, hear: 1, home: 10, give: 8, group: [2, 3],
    // speed 0.4（2026-12-05。利用者の指示「走るモーションはなくして、歩きモーションを少し早くして」）：1.2 m/秒＝歩きの動きを約 1.5 倍で流す速さ
    look: { model: 'farmer', tools: [{ id: 'hoe', socket: 'socket_R', rot: [90, 0, 0] }], frenzy: 'fm_frenzy',
      eyes: [[-0.0413, 0.1116, 0.1141], [0.0262, 0.1100, 0.1156]] },
    till: { clip: 'fm_till', stay: [6, 14] },   // 畑に出た耕屍は、立ち止まると耕す（stay 秒の間。その後、畑の別の所へ）
    energy: { max: 1, refill: 20 },             // エネルギー：max 本まで。1 本溜まるのに refill 秒
    // 操作する時（教練。③ で 1 號藥）：体力・体力の板と攻擊ボタンの絵（ui/icons.js）・大廳の教練で出す説明と技
    play: { hp: 150, icon: 'hoe', ult: 'hook', desc: '畑を耕していた村人の成れの果て。遅く、走れないが、鍬は重く当たり、出血させる。氣力が満ちると拘束攻撃',
      moves: [['連擊', '短く押す：踏み込んで振り下ろす → 踏み込んで薙ぎ払う（当たると吹き飛ばす）'], ['強擊', '長く押す：溜めながら一歩ずつ踏み込み、重い鎧の相手でも地面に叩きつけて突っ伏させる（扉・タンス・ベッドは一撃で壊れる）'],
        ['拘束', '氣力を使う：鍬を構えて前へ傾き、だんだん速く駆けて跳びかかり、肩へ打ち下ろして引き倒す（無防備に）'], ['致命', '無防備な相手へ、正面から：肩へ鍬を打ち込み、地面へ引き倒して引き抜く']] },
    // 技（tools/characters/farmer_moves.py。前の強攻撃 fm_heavy_meshy は Meshy の動き）。windup：当たる時刻（動きの中の秒）・time：動きの長さ。
    //   bleed：出血の溜まり（ELEMENTS.bleed）。c1 の chain：まともに当たると、この秒の間ひるむ（二撃目がつながる）・link：二撃目へ移れる時刻。
    //   steps（2026-12-05。利用者の指示「振り上げるのと同時に右足を踏み込み…左足を前に踏み込ませ」）：[始め, 終わり, m] の間に前へ踏み込む
    //   （動きの足の運びと同じ。前に人がいれば手前で止まる。combat.js の clawSteps）。c1 の 2 つ目は構えへ戻る足（二撃目へ移れば踏まない）。
    //   c2 の blow：まともに当たると、この m 後ろへ吹き飛ばされて仰向けに倒れる（英雄の blown の動き → 仰向けから起きる）。
    //   heavy の impact：ヘビーアーマーでもひるむ強さ（ARMOR.heavy より上）・slam：地面に叩きつけられて突っ伏す（英雄の slam_v の動き → 伏せから起きる。
    //   2026-12-05 に利用者の指示で、強いよろめきから替えた）。drain：楯で受けた相手のスタミナを削る。
    //   hook（拘束攻撃・エネルギー energy 本）：lungeAt の間に lunge m 踏み込み、楯では受けられない（grab。回避はできる）。
    //   当たると相手を pull m の所まで引き寄せ（英雄の hooked_v の動き）、helpless 秒無防備にする（致命攻撃を受ける）
    moves: {
      c1:    { clip: 'fm_c1', windup: 0.34, time: 1.07, link: 0.48, next: 'c2', reach: 2.2, arc: 70, damage: 12, power: 'l', bleed: 18, chain: 0.8, steps: [[0.02, 0.30, 0.5], [0.66, 0.98, 0.5]] },
      c2:    { clip: 'fm_c2', windup: 0.48, time: 1.27, reach: 2.3, arc: 150, damage: 18, power: 'h', bleed: 22, blow: 3.0, steps: [[0.16, 0.42, 0.5]] },
      // 2026-12-06（利用者の指示）：強攻撃は「溜めている間はゆっくりと一歩ずつ踏み込む」（steps の 2 歩。当たりは 1.55 秒）・
      //   拘束は「武器をゆっくりと上に構え、やや前傾姿勢になりながら、加速して、降りかかる」（lungeEase 'in'＝だんだん速く。当たりは 1.40 秒）
      //   breaks（2026-12-12）：木の物を壊す力（WOOD。扉・タンス・ベッドは一撃。木は 3 回ほど）
      heavy: { clip: 'fm_heavy', windup: 1.55, time: 2.4, reach: 2.4, arc: 50, damage: 30, power: 'h', bleed: 34, impact: 60, slam: true, guardPierce: 0.2, drain: 45, breaks: 100,
        steps: [[0.40, 0.80, 0.35], [0.95, 1.35, 0.35]] },
      hook:  { clip: 'fm_hook', windup: 1.40, time: 2.3, reach: 1.9, arc: 80, damage: 10, power: 'h', bleed: 30, lunge: 4.0, lungeAt: [0.62, 1.40], lungeEase: 'in',
        grab: true, pull: 1.5, helpless: 2.2, energy: 1 },
    },
    // 致命攻撃（正面から、無防備な相手へ）：傷は base × CRITICAL.fatal。2026-12-06（利用者の指示「肩を耕すように突き刺し、引き抜いて」）：
    //   耕す時のように鍬を振り上げて肩へ打ち込み（0.78 秒）、手前へ引いて地面へうつ伏せに叩きつけ（される側は slam_v）、引き抜く
    crit: { clip: 'fm_crit', victim: 'slam_v', gap: 1.45, hit: 0.78, vhit: 0.0, time: 1.95, base: 22, end: { r: 0, f: 0, yaw: 0 } },
    // 考え（creature-ai.js）：cool 次の技まで（秒）・heavyOdds 強攻撃を選ぶ割合（相手が楯を構えていれば guardOdds）・hookFrom 拘束攻撃を狙う間合い（m）
    ai: { cool: 1.0, heavyOdds: 0.25, guardOdds: 0.6, hookFrom: [2.8, 5.0] },
    attack: { reach: 2.2, arc: 70, windup: 0.34, recovery: 0.73, damage: 12, power: 'l', cool: 1.0, clip: 'fm_c1' } },
  // 誦屍：本を持った教導師の成れの果て（近世の法衣）。相手から離れて本を読み（讀經）、まわりの仲間を「狂信」にする（速く・強く・ひるまない）。
  // 近づかれると本で打って押し返す。讀經の途中で斬られると途切れる
  // 2026-12-05（利用者の指示「誦屍は走れない。エネルギーは2ゲージ。1ゲージを消費してランダムに農民を召喚する（永遠に追従する）。2ゲージを消費して呪いを発動し…」）：
  //   走れない（run 1）・氣力 2 つ。技は Claude の案を利用者が選んだ（「この案で」。docs/DESIGN.md「誦屍・鎖童を操作できる」）：
  //   連擊（本で 3 回。c1 → c2 → c3。3 回目で押し返す）・讀經（長押し。自分と仲間が狂信）・召喚（氣力 1 つ）・呪詛（氣力 2 つ）・致命（本の角で頭を打つ）。
  //   動きは tools/characters/preacher_moves.py（pr_c1〜c3・pr_summon・pr_curse・pr_crit）。数は Claude の案
  preacher: { name: '誦屍', era: '近世', kind: 'dead', backstab: true, hp: 60, armor: 1.05, weight: 'light', size: 1.0, speed: 0.75, run: 1.0, sight: 38, hear: 1.25, home: 8, give: 10,
    // walkRun：速く動いても走りの動きにせず、歩きの動きを速く流す（2026-12-06。利用者の指示「誦屍の歩きモーションをそのまま走りでも」）
    look: { model: 'preacher', tools: [{ id: 'book', socket: 'socket_book' }], walkRun: true, frenzy: 'pr_frenzy',
      eyes: [[0.0193, 0.1197, 0.0542], [-0.0310, 0.1197, -0.0011]] },
    keep: [7, 13],   // 相手との間合い（m）：近いと下がり、遠いと寄る
    chant: { time: 3.2, at: 0.8, radius: 14, zeal: 7, cool: 8, clip: 'pr_chant' },   // 讀經：at 秒から読み終わるまで、radius m の仲間（と自分）に zeal 秒の狂信。cool 秒ごと
    energy: { max: 2, refill: 15 },   // 氣力：2 つまで。1 つ溜まるのに refill 秒
    play: { hp: 120, icon: 'book', ult: 'curse', ctrl: 'summon', desc: '本を持った教導師の成れの果て。遅く、走れない。屍を呼んで従え、氣力が満ちると闇の呪詛を放つ',
      moves: [['連擊', '短く押す：本で 3 回打つ（3 回目で押し返す）'], ['讀經', '長く押す：3 秒読む。自分とまわりの屍が狂信（速く・強く・ひるまない）'],
        ['召喚', '操ボタン・氣力 1 つ：耕屍か斧屍が地面から這い出て、ずっと付いてくる（3 体まで）'],
        ['呪詛', '必殺ボタン・氣力 2 つ：本から闇の衝撃波。吹き飛ばして呪いを溜める。付いてくる屍に当たると、屍からも衝撃波'], ['致命', '無防備な相手へ、正面から']] },
    // 技。c1・c2 の next：当たった後の link 秒で次の段へ移れる（押してあれば）。c3 の push：押し返す m
    moves: {
      c1:     { clip: 'pr_c1', windup: 0.30, time: 0.80, link: 0.34, next: 'c2', reach: 1.8, arc: 90, damage: 7, power: 'l', chain: 0.5 },
      c2:     { clip: 'pr_c2', windup: 0.34, time: 0.86, link: 0.40, next: 'c3', reach: 1.8, arc: 60, damage: 9, power: 'l', chain: 0.55 },
      c3:     { clip: 'pr_c3', windup: 0.42, time: 1.10, reach: 1.9, arc: 70, damage: 10, power: 'h', push: 2.2 },
      summon: { clip: 'pr_summon', windup: 0.95, time: 1.8, energy: 1, summon: true },
      curse:  { clip: 'pr_curse', windup: 1.35, time: 2.4, energy: 2, curse: true },
    },
    crit: { clip: 'pr_crit', victim: 'crit_v', gap: 1.15, hit: 0.86, vhit: 0.0, time: 1.8, base: 14, end: { r: 0, f: 0, yaw: 0 } },
    // 召喚（Claude の案）：kinds から 1 つを選んで、前 dist m の地面から這い出させる（prone_up）。付いてくるのは max 体まで（多いと古いものから崩れる）。
    //   付いてくる屍は、主の follow m のあたりを歩き、主から leash m の内の英雄を狙う。主が倒れると崩れる。遅れると catchUp 倍まで速く歩く
    summon: { kinds: ['farmer', 'hatchet'], max: 3, dist: 2.2, follow: [2.2, 3.6], leash: 14, catchUp: 2.2, warp: 30 },
    // 呪詛（利用者の指示）：前へ闇の衝撃波。range m まで speed m/秒で広がる（左右 half 度）。当たると damage の傷（闇＝楯で受けても半分通る）・
    //   吹き飛ばして（push m・仰向け）・呪いを ELEMENTS.curse.wave 溜める。付いてくる屍に当たると、その屍から chain の衝撃波（まわり全部）が出る（連鎖）。
    //   1 回の呪詛で、1 人に当たるのは 1 度だけ
    curse: { range: 10, half: 34, speed: 13, damage: 8, push: 3.0, chain: { range: 5, speed: 10 } },
    // 考え（AI の誦屍。Claude の案）：summonAt＝この近さに相手を見つけたら呼ぶ・curseFrom＝この間合いで前にいれば呪詛
    ai: { cool: 1.2, summonAt: 18, curseFrom: [3, 9] },
    attack: { reach: 1.8, arc: 90, windup: 0.4, recovery: 0.5, damage: 9, power: 'l', cool: 1.4, push: 1.6, clip: 'pr_strike' } },
  // 鎖童：鎖で重りを付けられた奴隷の子の成れの果て（古代のぼろ）。小さく、背の高い草に隠れる。重りを引きずる音が遠くまで聞こえる（rattle m）。
  // 歩き（うろつく・探す・帰る）は amble 倍に遅い（2026-12-04）。重りの届く所（reach）は鎖と鉄球の模型の長さに合わせて 2.0 m
  // 2026-12-05（利用者の指示「鎖童：基本的に四足歩行だが攻撃時などは二足歩行に一時的になることもある」）：ふだんは四つ足で這い（待機・歩き・走り・ひるみ）、
  //   攻める時だけ立ち上がる。技は Claude の案を利用者が選んだ（「この案で」。docs/DESIGN.md「鎖童」）：連擊（立ってまわり、鉄球を振り回す。まわり全部）・
  //   跳躍（長押し。前へ跳んで、着いてすぐ振り回す）・縛鎖（必殺ボタン・氣力 1 つ。駆け寄って鉄球を蹴り投げ、鎖で足を縛って引き倒す。楯では防げない・回避で避けられる）・
  //   致命（鉄球を頭の上から叩きつける）。動きは tools/characters/thrall_moves.py。数は Claude の案。背刺は 2026-12-06 から取れる（利用者の指示）
  // 2026-12-06（利用者の指示）：連擊を 4 段（上から・上から叩きつけ・下から振り上げ・まわり全部）、強攻撃を擲球（深く溜めて大きく跳び、鉄球を投げつける）、
  //   走りながらの攻擊を騎頸（氣力 1。飛びかかって肩に乗り、頭を叩く）にした。前の跳躍（th_leap）と、まわる連擊（th_spin・th_spin_l）の動きは模型に残している
  thrall: { name: '鎖童', era: '古代', kind: 'dead', backstab: true, hp: 45, armor: 1.1, weight: 'heavy', size: 0.66, speed: 0.7, run: 1.3, amble: 0.4, sight: 26, hear: 1.4, home: 6, give: 12, rattle: 16,
    look: { model: 'thrall', chain: true, fp: { aim: 0.25 }, frenzy: 'th_frenzy',   // fp：一人称（四つ足なので、見上げ・見下ろしで上体を少しだけ傾ける。render/character-view.js）
      eyes: [[0.0514, 0.1121, 0.0356], [-0.0180, 0.1121, -0.0338]] },
    energy: { max: 1, refill: 15 },   // 氣力：1 つだけ。溜まるのに refill 秒
    play: { hp: 90, icon: 'ball', ult: 'bind', desc: '鎖で重りを付けられた奴隷の子の成れの果て。小さく、四つ足で這い回る。立ち上がって鉄球を振るい、跳びかかる。走りながら飛びかかって肩に乗り、頭を叩く。氣力が満ちると鎖で足を縛る',
      moves: [['連擊', '短く押す：立ち上がって鉄球を振るう。1 段目は上から振りかぶり、2 段目も上から叩きつけ、3 段目は下から振り上げ、4 段目はまわって、まわり全部を巻き込む（吹き飛ばす）'],
        ['擲球', '長く押す：深く溜めてから大きく跳び、鉄球を相手へ投げつけて吹き飛ばす'],
        ['騎頸', '走りながら攻擊・氣力 1 つ：相手へ飛びかかって肩に乗り、頭を鉄球で何度も叩きつける（楯では防げない。回避で避けられる。氣力が無ければ連擊）'],
        ['縛鎖', '必殺ボタン・氣力 1 つ：駆け寄って鉄球を蹴り投げ、鎖で足を縛って引き倒す（楯では防げない。回避で避けられる）'], ['致命', '無防備な相手へ、正面から（鉄球を頭の上から叩きつける）']] },
    // 技（2026-12-06。利用者の指示で作り直した）。どれも立ち上がってから当たり、四つ足へ戻って終わる。鉄球は両手で持つ（render/ball-chain.js の hold）。
    //   連擊 c1〜c4：c1 上から振りかぶって振り下ろす → c2 もう一度上から叩きつける → c3 下から振り上げる → c4 まわって鉄球を振り回し、まわり全部（arc 360）。
    //     c1〜c3 の chain：まともに当たると、この秒の間ひるむ（次の段がつながる）。c4 の blow：吹き飛ばして仰向けに倒す（m）。
    //   heavy（擲球）：深く溜めて（身震い）、lungeAt の間に lunge m 大きく跳び（hop＝[始め, 終わり, 高さ m]。見た目の高さ f.lift）、宙で鉄球を投げつけて吹き飛ばす。
    //     前に人がいれば、その pull m 手前で跳ぶのをやめる（鎖の長さの分、鉄球が届く）。
    //   ride（騎頸。走りながら攻擊・氣力 1）：前の人へ飛びかかり（hop）、当たれば肩に乗る（下の ride。楯では防げない grab。回避はできる）。外れたら着地する。
    //   bind（縛鎖）：lungeAt の間に lunge m 四つ足で駆け寄り、立って鉄球を蹴り投げる。grab＝楯では防げない（回避はできる）。
    //     当たると相手を pull m の所まで引き寄せて膝をつかせ（英雄の hooked_v の動き。耕屍の拘束と同じ）、helpless 秒無防備にする
    moves: {
      c1:    { clip: 'th_c1', windup: 0.46, time: 1.0, link: 0.62, next: 'c2', reach: 1.5, arc: 110, damage: 8, power: 'l', chain: 0.7 },
      c2:    { clip: 'th_c2', windup: 0.40, time: 1.0, link: 0.55, next: 'c3', reach: 1.5, arc: 100, damage: 9, power: 'l', chain: 0.7 },
      c3:    { clip: 'th_c3', windup: 0.40, time: 1.0, link: 0.55, next: 'c4', reach: 1.5, arc: 110, damage: 10, power: 'l', chain: 0.8 },
      c4:    { clip: 'th_c4', windup: 0.42, time: 1.0, reach: 2.0, arc: 360, damage: 12, power: 'h', blow: 2.2 },
      heavy: { clip: 'th_throw', windup: 1.18, time: 1.9, reach: 1.8, arc: 90, damage: 18, power: 'h', guardPierce: 0.1, blow: 3.5, lunge: 2.2, lungeAt: [0.76, 1.28], pull: 1.3, hop: [0.74, 1.30, 1.1] },
      ride:  { clip: 'th_pounce', windup: 0.32, time: 0.85, reach: 1.0, arc: 70, damage: 4, power: 'l', grab: true, ride: true, lunge: 2.6, lungeAt: [0.04, 0.30], pull: 0.6, hop: [0.04, 0.52, 0.85], energy: 1 },
      bind:  { clip: 'th_bind', windup: 0.92, time: 1.66, reach: 1.9, arc: 70, damage: 6, power: 'l', lunge: 2.2, lungeAt: [0.02, 0.44], grab: true, pull: 1.3, helpless: 2.0, energy: 1 },
    },
    // 騎頸で肩に乗った後（game/combat.js の ride）：相手と同じ向きで、相手の首の back m 後ろ・lift m の高さ（見た目だけ。当たり判定は地面）に座り、
    //   hits の秒に頭を叩く（damage。楯では防げない。叩かれる間、相手は動けない）。off[0] 秒に肩を蹴って後ろへ跳び降り（相手はよろめいて前へ）、
    //   off[1] 秒に着地（offBack m 後ろへ）。乗っている間、鎖童はひるまない（スーパーアーマー）。相手か鎖童が倒れたら、その場で落ちる
    ride: { clip: 'th_ride', time: 2.73, hits: [0.62, 1.02, 1.42, 1.85], damage: [6, 6, 6, 10], lift: 1.3, back: 0.12, off: [2.02, 2.40], offBack: 1.2 },
    crit: { clip: 'th_crit', victim: 'crit_v', gap: 1.15, hit: 0.95, vhit: 0.0, time: 1.8, base: 14, end: { r: 0, f: 0, yaw: 0 } },
    // 考え（AI の鎖童）：leapFrom＝この間合いで前にいれば擲球（待ち時間が crouch 秒より短くなったら、その間合いで身構えて待つ）・hookFrom＝氣力があればこの間合いで縛鎖・近いと連擊（heavyOdds の割合で、その場で擲球）
    // rideFrom＝氣力があり、騎頸を選んだ（rideOdds の割合。残りは縛鎖）時に、この間合いで前にいれば飛びかかる
    ai: { cool: 1.4, heavyOdds: 0.1, guardOdds: 0.1, leapFrom: [2.8, 4.0], hookFrom: [2.4, 4.0], rideFrom: [1.6, 3.2], rideOdds: 0.5, crouch: 1.2 },
    attack: { reach: 1.5, arc: 110, windup: 0.46, recovery: 0.54, damage: 8, power: 'l', cool: 1.4, clip: 'th_c1' } },
  // 斧屍：手斧を持った村人の成れの果て（今の作業着。2026-12-05。利用者の指示「耕屍以外にも斧屍も召喚できる」＝誦屍の召喚で、耕屍か斧屍が出る）。
  //   森には出ない（CREATURE_WAVES に無い。召喚だけ）。技・数は Claude の案（docs/DESIGN.md「クリーチャーとボス（案）」の「近くでは手斧で素早く 2 回叩く」）：
  //   耕屍より体力が少なく少し速い。手斧で素早く 2 回叩く（一撃目は短くひるませ、二撃目につながる）。正面から致命攻撃。背刺を取れる。
  //   動きは tools/characters/hatchet_moves.py（ax_c1・ax_c2・ax_crit・待機 ax_idle）。
  //   2026-12-11（利用者の指示「斧屍も実装してください」＝操作できる魔物に。技は Claude の案＝前の案の「8〜15 m から斧を投げる。投げた後は、
  //   拾いに行くまで素手（隙になる）」を入れた）：投斧（長押し。heavy）・叩斬（必殺ボタン・氣力 1。2026-12-12 に跳斬から替えた）。投げた後は拾うまで素手（axe の fist）
  hatchet: { name: '斧屍', era: '現代', kind: 'dead', backstab: true, hp: 55, armor: 1.0, weight: 'medium', size: 1.0, speed: 0.5, run: 1.0, sight: 30, hear: 1.1, home: 8, give: 8,
    // tools の thrown：投げている間（f.axeOut）は手に持たない（投げた手斧は render/projectiles.js が描く）
    look: { model: 'hatchet', tools: [{ id: 'hand_axe', socket: 'socket_R', rot: [90, 0, 0], thrown: true }], frenzy: 'ax_frenzy',
      eyes: [[0.0391, 0.1002, 0.0230], [-0.0117, 0.1002, -0.0278]] },
    moves: {
      // 一撃目は一歩踏み込む（2026-12-12。利用者の指示「斜め上から斜め下に向かって振り下ろす。（一歩前進）」。steps は tools/characters/hatchet_moves.py の C1_STEPS と同じ）
      c1: { clip: 'ax_c1', windup: 0.28, time: 0.77, link: 0.34, next: 'c2', reach: 1.9, arc: 70, damage: 9, power: 'l', bleed: 14, chain: 0.55, steps: [[0.04, 0.26, 0.4]] },
      // 二撃目は低い構えからのかち上げ（2026-12-12。利用者の指示。前は横の払いだったので広かった arc 120 を、前だけの 70 にした）
      c2: { clip: 'ax_c2', windup: 0.26, time: 0.80, reach: 2.0, arc: 70, damage: 11, power: 'l', bleed: 18 },
      // 投斧（2026-12-11。長押し）：右肩の後ろへ大きく振りかぶり、windup 秒に手斧を前へ投げる（下の axe。矢と同じく飛び、楯で止まる）。手斧が無いと出せない
      heavy: { clip: 'ax_throw', windup: 0.50, time: 1.0, throw: true, power: 'h', quiet: true },
      // 叩斬（2026-12-12。必殺ボタン・氣力 1。利用者の指示「木で作られたもの、ドアやタンス、ベット、木の盾とか、木そのものとか。それらに特効を持つ攻撃で、
      //   一撃で破壊します。両手で構え、右側からフルスイングで薙ぎ払います。全身を使います」。前の跳斬は利用者の了承で無くした＝動き ax_leap は模型に残している）：
      //   両手で手斧を右肩の後ろへ引いて溜め、右から左へ胸の高さを広く薙ぐ。breaks：木の物（扉・タンス・ベッド・木・木の楯）を一撃で壊す（WOOD）。
      //   人には重い一撃（重い鎧でもひるむ impact）。手斧が無いと出せない
      cleave: { clip: 'ax_cleave', windup: 0.80, time: 1.55, reach: 2.1, arc: 150, damage: 18, power: 'h', bleed: 26, impact: 60, energy: 1, needAxe: true, breaks: 999 },
    },
    crit: { clip: 'ax_crit', victim: 'crit_v', gap: 1.15, hit: 0.86, vhit: 0.0, time: 1.8, base: 16, end: { r: 0, f: 0, yaw: 0 } },
    // 投げた手斧（2026-12-11。game/combat.js の throwAxe）：speed m/秒で、見ている上下の向き＋up 度へ投げる（AI は相手へ届く向き）。回りながら飛ぶ。
    //   当たると damage（重い一撃）と出血 bleed。楯・防禦で止まる（矢と同じ）。当たった後は相手の足もとへ落ち、外れたら地面・木・壁に刺さる。
    //   投げた後は素手：連擊の傷が fist 倍・出血なし・届く所が fistReach m 短い。落ちた手斧の pick m 以内へ行くと拾う。back 秒拾わなければ、腰の予備を出す
    axe: { speed: 17, up: 6, damage: 16, bleed: 22, pick: 1.3, back: 20, fist: 0.5, fistReach: 0.3 },
    energy: { max: 1, refill: 16 },   // 氣力：1 本（操作する時の叩斬。AI も氣力が満ちると薙ぎ払う）
    // 操作する時（教練）：体力・攻擊ボタンの絵（ui/icons.js）・大廳の教練で出す説明と技
    play: { hp: 130, icon: 'axe', ult: 'cleave', desc: '手斧を持った村人の成れの果て。素早く 2 回叩き、遠くの相手へ手斧を投げる。投げた手斧は拾うまで素手になる。氣力が満ちると、木の物を一撃で壊す叩斬',
      moves: [['連擊', '短く押す：一歩踏み込んで斜めに叩き下ろす → 低く構えてかち上げる（一撃目がまともに当たると、二撃目につながる）'],
        ['投斧', '長く押す：大きく振りかぶって手斧を投げる（楯で止まる）。投げた後は拾うまで素手（傷が半分・出血しない）。落ちた手斧のそばへ行くと拾う'],
        ['叩斬', '必殺ボタン・氣力 1 つ：両手で構え、右から全身で薙ぎ払う。扉・タンス・ベッド・木・木の楯を一撃で壊す（タンス・ベッドに隠れた人は放り出される）'],
        ['致命', '無防備な相手へ、正面から：頭上へ振りかぶって叩き込む']] },
    // 考え（AI の斧屍。Claude の案）：throwFrom＝この間合いで見えていれば、throwOdds の割合で手斧を投げる（投げた後は拾いに行く）・
    //   cleaveFrom＝氣力があり、この間合いで前にいれば叩斬（2026-12-12 に跳斬から替えたので、近い間合い）
    ai: { cool: 0.8, throwFrom: [6, 14], throwOdds: 0.5, cleaveFrom: [0.8, 2.0] },
    attack: { reach: 1.9, arc: 70, windup: 0.28, recovery: 0.49, damage: 9, power: 'l', cool: 0.8, clip: 'ax_c1' } },
  // 處刑人（しょけいにん。2026-12-11。利用者の案「タフで強靭な、屈強な処刑人。チェーンソーかノコギリを持ち、頭は隠れている」・
  //   利用者の指示「チェーンソー男も実装してください」）。技・数・出る所は Claude の案（docs/DESIGN.md「處刑人」。プルリクエストで聞く）：
  //   体力が多く、ひるまない（ヘビーアーマー）、遅い大振り。チェーンソーは当てている間ずっと削る（moves の grind＝[始め, 終わり, 間の秒]。
  //   その間 grind の秒ごとに damage の傷。楯で受けると 1 回ごとに drain だけスタミナが減る＝楯が崩れやすい）。エンジンの音が遠くまで聞こえる
  //   （engine：audio/sfx.js の engine。idle・rev＝回る音の高さ Hz・far＝聞こえる距離 m）。正面から致命攻撃（蹴り倒して振り下ろす）。背刺を取れる。
  //   血は出さない（出血を溜めない。当たる所は火花＝render/ult-hero-fx.js と音だけ）。
//   2026-12-12（利用者の指示）：エンジンをかけるボタン（操ボタン・氣力 1）を足し、エンジンは time 秒で勝手に切れる。切れている間のチェーンソーは
//   削らず、弱い一撃 off だけ（利用者が選んだ「弱い一撃だけ」）。強擊は右足の蹴り（尻もちをつかせる）・轟回は振り回しながらの突進に替え、咆哮と突進は無くした
//   （利用者が選んだ「操ボタン・咆哮は無くす」）。
//   動きは tools/characters/headsman_moves.py（hs_c1・hs_c2・hs_start・hs_kick・hs_rush・hs_crit・hs_frenzy・待機 hs_idle・歩き hs_walk。
//   前の hs_charge・hs_spin・hs_roar は使わずに残している）
  headsman: { name: '處刑人', era: '現代', kind: 'dead', backstab: true, toughness: 'heavy', hp: 240, armor: 0.8, weight: 'heavy', size: 1.12,
    speed: 0.42, run: 1.0, sight: 32, hear: 1.0, home: 10, give: 40,
    look: { model: 'headsman', tools: [{ id: 'chainsaw', socket: 'socket_R', rot: [90, 0, 0] }], frenzy: 'hs_frenzy',
      fp: { up: 0.12 },   // 一人称の目（2026-12-12）：猫背で頭が低く、ふつうの高さでは目が構えた前腕の間に入って画面が埋まった。16 cm 上げる（目の高さ 1.66 m・チェーンソーと手が下に見える）
      eyes: [[0.0169, 0.0477, 0.0101], [-0.0139, 0.0477, -0.0139]] },
    // engine：エンジン（2026-12-12）。time＝かけてから勝手に切れるまでの秒・off＝切れている間のチェーンソーの一撃（削らない。傷と、楯で受けた時のスタミナ）
    engine: { idle: 46, rev: 150, far: 55, time: 20, off: { damage: 8, drain: 6 } },
    moves: {
      // 連擊：右から左へ横に薙ぐ（まわりの広い範囲）→ 頭の上から振り下ろして押し付ける（前の狭い範囲・長く削る）
      // 2026-12-12（利用者の指示）：一撃目は一歩踏み込む（steps は tools/characters/headsman_moves.py の C1_STEPS と同じ）。
      //   二撃目は胸の高さから低くかがむまで刻み下ろす（前は真上から振り下ろしていた）。削る間が長くなった分、一削りの傷を 6→5
      c1: { clip: 'hs_c1', windup: 0.42, time: 1.15, link: 0.74, next: 'c2', reach: 2.4, arc: 150, damage: 5, power: 'l', drain: 3, grind: [0.42, 0.68, 0.085], steps: [[0.18, 0.42, 0.45]] },
      c2: { clip: 'hs_c2', windup: 0.55, time: 1.4, reach: 2.5, arc: 50, damage: 5, power: 'l', drain: 4, grind: [0.55, 0.95, 0.075] },
      // 蹴擊（長押し。2026-12-12。利用者の指示「右足でヤンキーキックをして尻もちを付かせます」）：右足の裏で胸を蹴り、後ろへ sit m 押して尻もちをつかせる
      //   （英雄は sit_v の動き＝座って立ち上がるまで。クリーチャーは強くよろめく）。楯で受けると尻もちはつかず、スタミナが drain 減る
      heavy: { clip: 'hs_kick', windup: 0.34, time: 1.0, reach: 1.7, arc: 60, damage: 6, power: 'h', drain: 25, sit: 1.1 },
      // 轟回（必殺ボタン・氣力 2。2026-12-12 に作り直した。利用者の指示「スーパーアーマーとなり、乱暴にチェーンソーを振り回しながら突進します」）：
      //   lungeAt の間に前へ lunge m 同じ速さで進みながら、右へ左へ 6 回振り回して削り続ける。前に人がいれば halt m の所で止まって削る（押し込まない）。
      //   その間はスーパーアーマー（armor）。エンジンが切れていても、この技の間だけは回る（revs）
      spin: { clip: 'hs_rush', windup: 0.40, time: 2.4, reach: 2.5, arc: 140, damage: 5, power: 'l', drain: 3, grind: [0.40, 2.0, 0.1], energy: 2,
        lunge: 5.0, lungeAt: [0.40, 2.0], lungeEase: 'lin', aim: false, halt: 1.3, armor: 'super', revs: true },
      // 點火（操ボタン・氣力 1。2026-12-12。利用者の指示「エンジンをかけるボタンを用意してください。エンジンをかけるのにエネルギーを1必要とします」）：
      //   紐を引いてエンジンをかける。windup 秒にかかり、engine.time 秒で勝手に切れる（かかっている間に押すと、残りが engine.time 秒に戻る）
      engine: { clip: 'hs_start', windup: 0.45, time: 1.1, ignite: true, energy: 1, quiet: true },
    },
    crit: { clip: 'hs_crit', victim: 'crit_v', gap: 1.1, hit: 1.45, vhit: 1.10, time: 2.4, base: 22, end: { r: 0, f: 0, yaw: 0 } },
    energy: { max: 2, refill: 18 },   // 氣力：2 本（點火に 1・轟回に 2）
    play: { hp: 260, icon: 'saw', ult: 'spin', ctrl: 'engine',
      desc: '頭巾で顔を隠した、屈強な處刑人。エンジンをかけたチェーンソーは、当てている間ずっと削る。ひるまず、遅いが重い。エンジンの音が遠くまで響く',
      moves: [['點火', '操ボタン・氣力 1 つ：紐を引いてエンジンをかける（20 秒で勝手に切れる。切れている間のチェーンソーは削らず、弱く当たるだけ）'],
        ['連擊', '短く押す：一歩踏み込んで右から左へ横に薙ぐ → 胸の高さから低くかがむまで刻み下ろす（エンジンがかかっていれば、当てている間ずっと削る。扉・タンス・ベッド・木も削って壊す）'],
        ['蹴擊', '長く押す：右足で胸を蹴り、尻もちをつかせる（楯で受けると、スタミナが大きく減る）'],
        ['轟回', '必殺ボタン・氣力 2 つ：ひるまず、チェーンソーを振り回しながら突っ込む（エンジンが切れていても回る）'],
        ['致命', '無防備な相手へ、正面から：胸を蹴って倒し、振り下ろす']] },
    // 考え（AI の處刑人。Claude の案。2026-12-12 に作り直した）：igniteFrom＝獲物を見つけて、この近さならエンジンをかける・
    //   spinFrom＝エンジンがかかっていて氣力が 2 本あり、この間合いで前にいれば轟回・kickOdds／guardKick＝蹴りの届く所で蹴る割合（楯を構えていない／いる）
    ai: { cool: 1.5, heavyOdds: 0, guardOdds: 0, igniteFrom: 14, spinFrom: [1.6, 4.5], kickOdds: 0.25, guardKick: 0.7 },
    attack: { reach: 2.4, arc: 150, windup: 0.42, recovery: 0.73, damage: 5, power: 'l', cool: 1.5, clip: 'hs_c1' } },
  // 黑叉（こくさ。2026-12-14。利用者の指示「5体ほどで徘徊する洗練された農家たち」・叉の型の技の姿。名前・数・技の残り・群れの動きは Claude の案。docs/DESIGN.md「黑叉」）：
  //   四又鋤（叉）を持った農家。群れ（pack）で村のまわりを歩き回り、1 体が見つけると群れ全部が追う。攻めるのは一度に pack.attackers 体まで
  //   （ほかは相手のまわりを囲んで待ち、背を向けた相手には後ろの者が割り込む。game/creature-ai.js の「群れ」）。走れる（run）。背刺を取れる。
  //   技（利用者の指示）：連擊の一撃目＝低い構えから一歩前に進み、すくうように下から上へ突き刺す・強擊の一段目＝上に溜めながら三歩大きく前に進み、
  //   地面へ振り下ろす・押出（特殊攻撃）＝柄の端と叉の根元を持ち、柄の中ほどを当てて押し出す。ほか（二撃目・三撃目・強擊の二段目・突貫・致命）は Claude の案。
  //   動きは tools/characters/fork_moves.py（kf_c1〜c3・kf_heavy・kf_heavy2・kf_push・kf_charge・kf_crit・kf_frenzy・待機 kf_idle・歩き kf_walk・走り kf_run）
  forkman: { name: '黑叉', era: '現代', kind: 'dead', backstab: true, hp: 75, armor: 1.0, weight: 'medium', size: 1.0, speed: 0.5, run: 1.7, sight: 34, hear: 1.2, home: 30, give: 14,
    look: { model: 'forkman', tools: [{ id: 'pitchfork', socket: 'socket_R', rot: [90, 0, 0] }], frenzy: 'kf_frenzy',
      eyes: [[-0.0029, 0.0737, -0.0384], [0.0385, 0.0737, -0.0008]] },   // 目は麦わら帽子のつばのすぐ下（作業用の場所の eyelocal.mjs で測った）
    // 群れ（2026-12-14。Claude の案）：size 体で出る（game/creatures.js）。roam：先頭が歩き回る広さ（出た所から m）・gap：隊列の間（m）・
    //   call：見つけた・斬られたと群れに知らせる遠さ（m）・attackers：一度に攻める数・ring：待つ者が相手を囲む半径（m）・turn：1 体が攻め続ける長さの上限（秒）・
    //   rest：攻め終えた者が、また攻めるまで待つ秒・flank：背を向けた相手（背中側の左右 flank 度の中）には、待っている者も割り込む
    //   mix：群れに混ぜる別の魔物と、その数 [少なくとも, 多くとも]（紅炬。2026-12-14。群れの数 size に入る）
    pack: { size: [4, 5], roam: 38, gap: 1.6, call: 32, attackers: 2, ring: 3.8, turn: 4.5, rest: 1.6, flank: 60, mix: { torchman: [1, 2] } },
    moves: {
      // 一撃目（利用者の指示）：低い構えから一歩前に進み、すくうように下から上へ突き刺す（steps は fork_moves.py の C1_STEPS と同じ）
      c1: { clip: 'kf_c1', windup: 0.40, time: 0.95, link: 0.50, next: 'c2', reach: 2.6, arc: 40, damage: 10, power: 'l', bleed: 12, chain: 0.6, steps: [[0.14, 0.38, 0.55]] },
      // 二撃目（Claude の案）：引き戻して腰をひねり、もう一歩踏み込んで胸へまっすぐ突く
      c2: { clip: 'kf_c2', windup: 0.28, time: 0.85, link: 0.40, next: 'c3', reach: 2.7, arc: 35, damage: 12, power: 'l', bleed: 14, chain: 0.6, steps: [[0.10, 0.28, 0.45]] },
      // 三撃目（Claude の案）：体を右へひねって溜め、叉の頭で腰の高さを右から左へ広く薙ぎ払う（まともに当たると吹き飛ばす）
      c3: { clip: 'kf_c3', windup: 0.45, time: 1.25, reach: 2.5, arc: 140, damage: 16, power: 'h', blow: 2.5 },
      // 強擊の一段目（利用者の指示）：上に溜めながら三歩大きく前に進み、地面へ振り下ろす（叩きつける＝slam。重い鎧でもひるむ impact。楯の上からも少し通る）。
      //   当たった後に攻擊ボタンをもう一度押すと二段目（next）。steps は fork_moves.py の HEAVY_STEPS と同じ。breaks：扉・タンス・ベッドは一撃で壊れる
      heavy: { clip: 'kf_heavy', windup: 1.36, time: 2.6, link: 1.50, next: 'heavy2', reach: 2.6, arc: 40, damage: 26, power: 'h', bleed: 20, impact: 60, slam: true,
        guardPierce: 0.2, drain: 35, breaks: 100, steps: [[0.30, 0.60, 0.6], [0.60, 0.90, 0.6], [0.90, 1.20, 0.6]] },
      // 強擊の二段目（Claude の案）：地面に刺さった叉を引き抜きざま、下から前へ大きくすくい上げて跳ね飛ばす（吹き飛ばす）
      heavy2: { clip: 'kf_heavy2', windup: 0.42, time: 1.3, reach: 2.5, arc: 60, damage: 18, power: 'h', bleed: 16, blow: 3.5, steps: [[0.15, 0.40, 0.5]] },
      // 押出（操ボタン・氣力 1。利用者の指示「柄の端とフォークの根元を持ち、柄の中間の部分を敵に当てて押し出す」）：柄の中ほどを胸に当て、
      //   push m 後ろへ押し出してよろめかせる（pushStun 秒。楯で受けても押し出される＝楯の上から押す。楯で受けた相手のスタミナは drain 減る）
      push: { clip: 'kf_push', windup: 0.44, time: 1.2, reach: 1.7, arc: 90, damage: 6, power: 'h', push: 2.6, pushStun: 0.9, pushTime: 0.55, drain: 20, energy: 1,
        steps: [[0.26, 0.46, 0.6]] },
      // 突貫（必殺ボタン・氣力 2。Claude の案）：叉を腰で水平に構えて lungeAt の間に lunge m 走り込み、突き上げる。走り込む間はひるまない（スーパーアーマー）。
      //   前に人がいれば halt m の所で止まる。まともに当たると吹き飛ばす
      charge: { clip: 'kf_charge', windup: 1.30, time: 2.0, reach: 2.4, arc: 50, damage: 22, power: 'h', bleed: 22, blow: 4.0, energy: 2,
        lunge: 5.0, lungeAt: [0.35, 1.25], lungeEase: 'lin', halt: 1.4, armor: 'super' },
    },
    // 致命攻撃（Claude の案）：胸へ突き立てて押し倒し（0.62 秒。される側は crit_v）、二歩踏み込んで倒れた相手へ突き下ろし、踏みつけて引き抜く。
    //   踏み込む 0.9 m は動きの中で腰を運び、終わりに体を前へ移す（end.f。fork_moves.py の CRIT_END）
    crit: { clip: 'kf_crit', victim: 'crit_v', gap: 1.6, hit: 0.62, vhit: 0.0, time: 2.6, base: 18, end: { r: 0, f: 0.9, yaw: 0 } },
    energy: { max: 2, refill: 16 },   // 氣力：2 本（押出に 1・突貫に 2）
    play: { hp: 150, icon: 'fork', ult: 'charge', ctrl: 'push',
      desc: '四又鋤（叉）を持った農家たち。群れで村のまわりを歩き回り、1 体が見つけると群れ全部で囲む。長い叉で遠くから突き、走って追う',
      moves: [['連擊', '短く押す：低い構えから一歩踏み込んですくい突く → もう一歩踏み込んで胸を突く → 右から左へ広く薙ぎ払う（三撃目は吹き飛ばす）'],
        ['強擊', '長く押す：叉を振りかぶって溜めながら三歩進み、地面へ叩きつける（突っ伏させる）。当たった後にもう一度押すと、引き抜きざまにすくい上げて跳ね飛ばす'],
        ['押出', '操ボタン・氣力 1 つ：柄の端と叉の根元を持ち、柄の中ほどで相手を押し出す（楯の上からも押す）'],
        ['突貫', '必殺ボタン・氣力 2 つ：叉を腰で構えて走り込み、突き上げる（走り込む間はひるまない）'],
        ['致命', '無防備な相手へ、正面から：胸へ突き立てて押し倒し、踏み込んで突き下ろす']] },
    // 考え（AI の黑叉。Claude の案）：heavyOdds／guardOdds＝届く所で強擊を選ぶ割合（楯を構えていない／いる）・heavy2Odds＝強擊が当たった後に二段目を続ける割合・
    //   pushFrom＝氣力があり、この近さで相手が楯を構えていれば押出（構えていなければ pushOdds の割合）・
    //   chargeFrom＝氣力が 2 本あり、この間合いで前にいれば、chargeOdds の割合で突貫（間合いに入るたびに 1 度決める）
    ai: { cool: 1.1, heavyOdds: 0.2, guardOdds: 0.5, heavy2Odds: 0.6, pushFrom: [0.8, 1.9], pushOdds: 0.25, chargeFrom: [3.5, 6.5], chargeOdds: 0.35 },
    attack: { reach: 2.6, arc: 40, windup: 0.40, recovery: 0.55, damage: 10, power: 'l', cool: 1.1, clip: 'kf_c1' } },
  // 紅炬（こうきょ。2026-12-14。利用者の指示「鉈と松明型」・特殊攻撃「松明を口元に構え、火を吹く」。名前・残りの技・数は Claude の案。docs/DESIGN.md「黑叉」の ②）：
  //   黑叉の群れに混ざって歩く、右手に鉈・左手に燃える松明を持った農家（体は黑叉と同じ模型。動きは look.clips の kt_* に差し替える）。
  //   群れは黑叉と同じ（pack は下で黑叉の物を写す。出すのは黑叉の群れの中＝packWith。game/creatures.js）。
  //   動きは tools/characters/torch_moves.py（kt_c1〜c3・kt_heavy・kt_heavy2・kt_breath・kt_sweep・kt_crit・kt_frenzy・待機 kt_idle・歩き kt_walk・走り kt_run）
  torchman: { name: '紅炬', era: '現代', kind: 'dead', backstab: true, hp: 70, armor: 1.0, weight: 'medium', size: 1.0, speed: 0.5, run: 1.7, sight: 34, hear: 1.2, home: 30, give: 14,
    packWith: 'forkman',
    // torch：松明の火の所（左手の入れ物 socket_L2 から見た、松明の頭の向き -Z へ tip m。render/torch-fx.js が火を付ける）
    look: { model: 'forkman', clips: { idle: 'kt_idle', walk: 'kt_walk', back: 'kt_back', run: 'kt_run' },
      tools: [{ id: 'machete', socket: 'socket_R', rot: [90, 0, 0] }, { id: 'torch', socket: 'socket_L2', rot: [90, 0, 0] }], frenzy: 'kt_frenzy',
      fp: { fire: { down: 35, out: 35 } },   // 一人称：火吹・燎原の間は左腕を下げて外へ開き、口元の松明を左下へ出す（度。render/character-view.js。画面の真ん中に松明が立って相手が見えなかった）
      torch: { socket: 'socket_L2', tip: 0.44 },
      eyes: [[-0.0029, 0.0737, -0.0384], [0.0385, 0.0737, -0.0008]] },   // 目は黑叉と同じ（同じ模型）
    moves: {
      // 一撃目：一歩踏み込んで、鉈を右上から左下へ袈裟に斬り下ろす（出血）
      c1: { clip: 'kt_c1', windup: 0.30, time: 0.80, link: 0.50, next: 'c2', reach: 1.9, arc: 90, damage: 9, power: 'l', bleed: 14, chain: 0.5, steps: [[0.06, 0.28, 0.45]] },
      // 二撃目：もう一歩踏み込み、鉈を左下から右上へ斬り上げる
      c2: { clip: 'kt_c2', windup: 0.24, time: 0.75, link: 0.40, next: 'c3', reach: 1.9, arc: 90, damage: 10, power: 'l', bleed: 14, chain: 0.5, steps: [[0.06, 0.22, 0.35]] },
      // 三撃目：燃える松明で左から右へ殴りつける（少し燃え、火炎が溜まる。まともに当たると吹き飛ばす）
      c3: { clip: 'kt_c3', windup: 0.42, time: 1.15, reach: 1.9, arc: 120, damage: 12, power: 'h', burn: 30, blow: 2.0 },
      // 強擊の一段目：鉈を振りかぶって大きく一歩踏み込み、真上から叩き割る（突っ伏させる。扉・タンス・ベッドは一撃で壊れる）。当たった後にもう一度押すと二段目
      heavy: { clip: 'kt_heavy', windup: 0.95, time: 1.75, link: 1.15, next: 'heavy2', reach: 2.0, arc: 50, damage: 24, power: 'h', bleed: 24, impact: 60, slam: true,
        guardPierce: 0.2, drain: 30, breaks: 100, steps: [[0.70, 0.92, 0.6]] },
      // 強擊の二段目：松明を前の地面へ叩きつけ、火の粉を散らす（前 fwd m のまわり r m。炎の傷・よろめく。草・木に火が移る。combat.js の torchFlare）
      heavy2: { clip: 'kt_heavy2', windup: 0.46, time: 1.35, flare: { fwd: 1.1, r: 2.0, damage: 10, burn: 35, push: 1.5 } },
      // 火吹き（操ボタン・氣力 1。利用者の指示「松明を口元に構え、火を吹く」）：fire＝[吹き始め, 吹き終わり, 間の秒]。口の前 range m・左右 half 度の扇に炎
      //   （初めて入った時だけひるむ。あとは燃える傷と火炎の溜まり。楯で半分。草・木に火が移る。combat.js の breathStep）
      breath: { clip: 'kt_breath', windup: 0.62, time: 2.3, fire: [0.62, 1.75, 0.15], range: 5.0, half: 20, damage: 3, burn: 9, energy: 1 },
      // 燎原（必殺ボタン・氣力 2。Claude の案）：吹きながら体ごと左から右へ turn 度振り、前を広く焼き払う。その間はひるまない（スーパーアーマー）
      sweep: { clip: 'kt_sweep', windup: 0.72, time: 2.6, fire: [0.72, 1.92, 0.12], turn: [-60, 60], range: 5.5, half: 22, damage: 3, burn: 11, energy: 2, armor: 'super' },
    },
    // 致命攻撃（Claude の案）：鉈で斬り下ろして倒し（0.62 秒。される側は crit_v）、踏み込んでしゃがみ、倒れた相手へ松明を押し付ける。
    //   踏み込む 0.6 m は動きの中で腰を運び、終わりに体を前へ移す（end.f。torch_moves.py の CRIT_END）
    crit: { clip: 'kt_crit', victim: 'crit_v', gap: 1.4, hit: 0.62, vhit: 0.0, time: 2.6, base: 18, end: { r: 0, f: 0.6, yaw: 0 } },
    energy: { max: 2, refill: 16 },   // 氣力：2 本（火吹きに 1・燎原に 2）
    play: { hp: 140, icon: 'torch', ult: 'sweep', ctrl: 'breath',
      desc: '鉈と燃える松明を持った農家。黑叉の群れに混ざって歩く。鉈で斬り、松明で殴り、口の前に構えた松明から火を吹いて草も人も焼く',
      moves: [['連擊', '短く押す：一歩踏み込んで袈裟に斬る → もう一歩踏み込んで斬り上げる → 燃える松明で殴りつける（三撃目は燃やして吹き飛ばす）'],
        ['強擊', '長く押す：鉈を振りかぶって踏み込み、真上から叩き割る（突っ伏させる）。当たった後にもう一度押すと、松明を地面へ叩きつけて火の粉を散らす'],
        ['火吹', '操ボタン・氣力 1 つ：松明を口元に構え、前へ火を吹く（草・木に火が移る。楯で受けても半分は通る）'],
        ['燎原', '必殺ボタン・氣力 2 つ：火を吹きながら左から右へ振り、前を広く焼き払う（吹いている間はひるまない）'],
        ['致命', '無防備な相手へ、正面から：鉈で斬り倒し、しゃがんで松明を押し付ける']] },
    // 考え（AI の紅炬。Claude の案）：breathFrom＝氣力があり、この間合いで前にいれば、breathOdds の割合で火吹き（間合いに入るたびに 1 度決める）・
    //   sweepFrom＝氣力が 2 本あり、この間合いで前にいれば、sweepOdds の割合で燎原・heavyOdds／guardOdds・heavy2Odds は黑叉と同じ
    ai: { cool: 1.1, heavyOdds: 0.2, guardOdds: 0.45, heavy2Odds: 0.6, breathFrom: [2.0, 4.6], breathOdds: 0.5, sweepFrom: [1.5, 5.0], sweepOdds: 0.5 },
    attack: { reach: 1.9, arc: 90, windup: 0.30, recovery: 0.5, damage: 9, power: 'l', cool: 1.1, clip: 'kt_c1' } },
  // 叢鬼（そうき。2026-12-06。利用者の指示「草人間」。名前は Claude の案のまま。籠屍と一緒に、名前を替えるかをプルリクエストで聞く）：
  //   全身が草に覆われた人の形。利用者の指示「大体地中に潜伏しており、姿を現しているのは頭部のみ。敵が近くを通ったら、地上に飛び出ます（その瞬間 50% カット）」。
  //   技（利用者の指示）：連擊 1 段目＝右腕で殴る・2 段目＝振り払った右腕の側面から草が伸びて、ツルで叩く・強擊＝ツルを伸ばして叩きつける・
  //   氣力 1 本＝抱擁（大きく両腕を広げて抱きしめ、全身の草でチクチクと刺す）。正面からの致命の一撃は入れられない（noFatal。利用者の指示）。
  //   背刺は取れる（Claude の案。人の形で、地上に出ていれば背中がある。プルリクエストで聞く）。数・潜る仕組みは Claude の案。
  //   動きは tools/characters/thicket_moves.py（gr_c1・gr_c2・gr_heavy・gr_hug・gr_burrow・gr_under・gr_emerge・gr_frenzy・待機 gr_idle）
  thicket: { name: '叢鬼', era: '現代', kind: 'plant', backstab: true, noFatal: true, hp: 60, armor: 1.0, weight: 'medium', size: 1.0, speed: 0.55, run: 1.0, sight: 16, hear: 1.2, home: 3, give: 6,
    look: { model: 'thicket', frenzy: 'gr_frenzy', eyes: [[0.0199, 0.1088, 0.0287], [-0.0199, 0.1132, -0.0287]] },
    // 潜る（game/combat.js の burrowStep）：depth＝地中の見た目の高さ（m。f.lift。頭だけが地面の上に出る。模型の gr_under の首の高さから決めた）。
    //   潜る動き（time 秒。sink の間に沈む）・飛び出す動き（emerge。rise の間に上がる）。飛び出す時と、地中にいる間に受けた傷は cut の割合だけ減る
    //   （利用者の指示「その瞬間 50% カット」。地中で斬られると、驚いて飛び出す）。
    //   near：AI の叢鬼が飛び出す近さ（m）・seen：地中の叢鬼に気づける近さ（m。頭しか出ていない）・crawl：操作している人が地中を這う速さ（歩きの何倍か）・
    //   hide：見失ってからこの秒で、また潜る（AI）
    burrow: { depth: -1.16, time: 1.2, sink: [0.30, 1.10], clip: 'gr_burrow', under: 'gr_under',
      emerge: { clip: 'gr_emerge', time: 0.9, rise: [0.04, 0.40], cut: 0.5, cutTime: 0.5 }, near: 3.4, seen: 6, crawl: 0.45, hide: 4 },
    energy: { max: 1, refill: 18 },
    play: { hp: 130, icon: 'vine', ult: 'hug', ctrl: 'burrow', desc: '全身が草に覆われた人の形。地中に潜んで頭だけを出し、近づいた敵へ飛び出す。拳とツルで打ち、氣力が満ちると抱きしめて全身の草で刺す',
      moves: [['潛地', '操ボタン：地中に潜る（頭だけが出る。ゆっくり這える）。もう一度押すか攻擊ボタンで飛び出す（飛び出す時は傷が半分）'],
        ['連擊', '短く押す：右腕で殴る → 払った腕からツルが伸びて叩く'], ['強擊', '長く押す：深く溜めて、ツルを伸ばして遠くの相手へ叩きつける'],
        ['抱擁', '必殺ボタン・氣力 1 つ：両腕を広げて抱きしめ、全身の草で何度も刺す（楯では防げない。回避で避けられる）']] },
    // 技。c2・heavy の vine：ツルが伸びる [始め, 終わり]（秒。見た目は render/vine-fx.js）。hug（抱擁）：当たると下の hug の間、相手を抱えて刺す
    moves: {
      c1:    { clip: 'gr_c1', windup: 0.30, time: 0.75, link: 0.36, next: 'c2', reach: 1.7, arc: 70, damage: 8, power: 'l', chain: 0.55 },
      c2:    { clip: 'gr_c2', windup: 0.44, time: 0.95, reach: 2.9, arc: 130, damage: 11, power: 'h', bleed: 12, vine: [0.30, 0.70] },
      heavy: { clip: 'gr_heavy', windup: 1.02, time: 1.7, reach: 4.4, arc: 26, damage: 20, power: 'h', impact: 50, guardPierce: 0.2, drain: 30, bleed: 16, vine: [0.82, 1.42] },
      hug:   { clip: 'gr_hug', windup: 0.52, time: 3.1, reach: 1.5, arc: 70, damage: 4, power: 'l', grab: true, hug: true, lunge: 1.2, lungeAt: [0.10, 0.50], pull: 0.7, energy: 1 },
    },
    // 抱擁（Claude の案の数）：抱えた相手を前 gap m に置き、hits の秒（動きの中の時刻）に刺す（damage・出血 bleed。楯では防げない）。
    //   off 秒に突き放す（push m よろめいて下がる）。叢鬼が強くひるむ（stun が break 秒より長い一撃を受けた）か倒れると、その場で放す。空振りは windup + miss 秒で終える
    hug: { gap: 0.62, hits: [0.80, 1.04, 1.28, 1.52, 1.76, 2.00, 2.24, 2.48], damage: 3, bleed: 10, off: 2.80, push: 1.6, break: 0.5, miss: 0.6 },
    // 考え（AI の叢鬼。Claude の案）：hugFrom＝氣力があり、この間合いで前にいれば抱擁・heavyFrom＝この間合いで前にいればツルを叩きつける
    ai: { cool: 1.0, heavyOdds: 0.2, guardOdds: 0.5, hugFrom: [0.8, 2.2], heavyFrom: [3.0, 4.2] },
    attack: { reach: 1.7, arc: 70, windup: 0.30, recovery: 0.45, damage: 8, power: 'l', cool: 1.0, clip: 'gr_c1' } },
  // 籠屍（かごかばね。2026-12-07。利用者の指示「籠蜘蛛」。名前は Claude の案。叢鬼と一緒に、名前を替えるかをプルリクエストで聞く）：
  //   亡者の詰まった大きな鳥籠（高さ 2 m）が、人の脚 8 本で蜘蛛のように歩く。模型は tools/characters/build_cage.py、見た目は js/render/cage-view.js
  //   （動きのクリップは無い。脚は計算で地面に置き、技ごとの籠と脚の姿も計算で決める。技の pose がその名前）。
  //   技（利用者の指示）：連擊 1 段目＝手足で薙ぎ払う・2 段目＝手足で叩きつける・3 段目＝籠を揺らしながら手足をまばらに叩きつける・
  //   強擊 1 段目＝深く溜めて籠ごと傾かせ、体当たり → 転倒（転倒にも傷）・強擊 2 段目＝手足をばたつかせながら籠を回転させて轢く → 立ち上がる・
  //   氣力 2 本：1 本＝手足で拘束して籠で押し潰す・2 本＝低く溜めて高く跳び、落ちて潰す（直撃は突っ伏す・当たった相手は吹き飛ぶ）。
  //   致命の一撃は入れられない（noFatal。利用者の指示）。背刺も取れない（Claude の案：籠に背中が無い。プルリクエストで聞く）。数は Claude の案。
  //   toughness 'heavy'：ヘビーアーマー（ふつうの攻撃ではひるまない）。radius：動く時の体の太さ（m。家の扉 1.2 m は通れない）・
  //   hitR：当たる太さ（m。英雄は COMBAT.bodyRadius）・shape：目と体の高さ（m。英雄は STANCES）
  cage: { name: '籠屍', era: '現代', kind: 'dead', backstab: false, noFatal: true, toughness: 'heavy', hp: 160, armor: 0.8, weight: 'heavy', size: 1.0,
    speed: 0.45, run: 1.0, sight: 30, hear: 1.1, home: 12, give: 14, radius: 0.62, hitR: 0.95, shape: { eye: 2.3, height: 2.8 },
    // hull：籠の形（m。r＝太さの半分・len＝長さの半分・lieFwd＝前へ倒れた時の真ん中が前へ何 m。render/cage-view.js の RIG.cageR・cageH・LIE_H と同じ）。
    //   倒れた籠の中へ人を入れない（combat.js の cageLying・bodyBlock）・籠に叩きつけられて倒れた人を籠の外へ滑らせる（cageClear）
    hull: { r: 0.78, len: 1.0, lieFwd: 0.95 },
    // rig：骨の動きを計算で付ける模型（render/cage-view.js）・cam：三人称のカメラの大きさ・hall：大廳のカメラ（画角の倍・見る所を上げる m）・fp.eye：一人称の目（体の向きの座標。前は -Z。籠の前の上）
    look: { model: 'cage', rig: true, cam: 1.7, hall: { fov: 1.3, up: 0.35 }, frenzy: 'frenzy', fp: { eye: [0, 2.45, -1.0] } },
    energy: { max: 2, refill: 16 },   // 氣力：2 本まで（利用者の指示）。1 本溜まるのに refill 秒
    play: { hp: 240, icon: 'cage', ult: 'leap', ctrl: 'crush', desc: '亡者の詰まった大きな鳥籠が、人の脚 8 本で歩く。遅いが重く、ふつうの攻撃ではひるまない。体当たりで転び、籠を転がして轢く。致命の一撃は効かない',
      moves: [['連擊', '短く押す：手足で薙ぎ払う → 手足で叩きつける → 籠を揺らしながら手足をまばらに叩きつける'],
        ['強擊', '長く押す：深く溜め、籠ごと傾いて体当たり（そのまま転び、倒れる籠にも傷。扉・タンス・ベッドは壊れる）。転んだ間にもう一度押すと、籠を回して轢き、立ち上がる'],
        ['押潰', '操ボタン・氣力 1 本：手足で相手を捕まえ、籠で 2 度押し潰す（楯では防げない。回避で避けられる）'],
        ['跳躍', '必殺ボタン・氣力 2 本：低く溜めて高く跳び、相手の上へ落ちる。直撃は突っ伏し、まわりは吹き飛ぶ（楯では防げない）']] },
    // 技。pose：見た目の姿（render/cage-view.js）。c3 の strikes：まばらな踏みつけ（[秒, 右 m, 前 m, 半径 m, 傷, 強さ]。chain でひるむ）。
    //   heavy（体当たり）：lungeAt の間に lunge m 突っ込み、windup 秒に当たって吹き飛ばす（blow）。籠は fall の秒に前へ倒れ、倒れた所（前 fwd m・半径 r m）の相手にも傷（突っ伏す）。
    //     転んだ後の link 秒からもう一度押すと heavy2、押さなければ after（rise＝立ち上がる）。heavy2（轢く）：籠を回しながら lunge m 転がり、
    //     roll の間に籠に触れた相手を 1 度ずつ轢く（突っ伏す）。終わりに立ち上がる（動きの中）。
    //   crush（押し潰し）：手足で捕まえる（grab＝楯では防げない）。当たると下の hug の間、相手を籠の前に押さえて潰す。
    //   leap（跳躍）：windup までに lunge m 先（相手の所まで）へ hop の高さで跳び、着いた所のまわり quake に当たる（inner＝直撃で突っ伏す・outer＝吹き飛ぶ）
    moves: {
      c1:     { pose: 'sweep', windup: 0.55, time: 1.15, link: 0.68, next: 'c2', reach: 2.6, arc: 160, damage: 11, power: 'l', chain: 0.75 },
      c2:     { pose: 'smash', windup: 0.62, time: 1.3, link: 0.8, next: 'c3', reach: 2.5, arc: 100, damage: 15, power: 'h', chain: 0.9 },
      c3:     { pose: 'rattle', windup: 0.42, time: 1.85, range: 2.6,
        strikes: [[0.42, 0.7, 1.7, 0.8, 5, 'l'], [0.62, -0.8, 2.0, 0.8, 5, 'l'], [0.82, 0.3, 2.4, 0.8, 5, 'l'], [1.02, -0.4, 1.5, 0.8, 5, 'l'], [1.24, 0.9, 2.2, 0.8, 9, 'h']], chain: 0.45 },
      heavy:  { pose: 'tackle', windup: 1.12, time: 2.35, link: 1.62, next: 'heavy2', after: 'rise', reach: 1.9, arc: 110, damage: 20, power: 'h', impact: 60, blow: 2.6, breaks: 100,
        lunge: 2.6, lungeAt: [0.86, 1.14], pull: 1.0, fall: { at: 1.5, fwd: 1.9, r: 1.3, damage: 14 } },
      heavy2: { pose: 'roll', windup: 0.2, time: 2.6, range: 5.5, aim: false, lunge: 5.3, lungeAt: [0.2, 1.45], lungeEase: 'lin', roll: { from: 0.2, to: 1.45, r: 1.1, damage: 16 } },
      rise:   { pose: 'rise', windup: 0, time: 1.25, quiet: true },
      crush:  { pose: 'crush', windup: 0.5, time: 2.9, reach: 1.9, arc: 80, damage: 4, power: 'l', grab: true, hug: true, lunge: 1.2, lungeAt: [0.05, 0.45], pull: 1.05, energy: 1 },
      leap:   { pose: 'leap', windup: 1.95, time: 2.85, lunge: 8.0, lungeAt: [0.95, 1.95], lungeEase: 'lin', pull: 0, hop: [0.95, 1.95, 4.2], energy: 2,
        quake: { inner: 1.4, outer: 3.8, damage: 26, outerDamage: 14, blow: 3.2 } },
    },
    // 押し潰し（Claude の案の数）：捕まえた相手を籠の前 gap m に押さえ、hits の秒に籠で潰す（damage。楯では防げない）。
    //   最後の一回で突っ伏させる（slamLast）。off 秒に放す。籠屍が強くひるむ（stun が break 秒より長い）か倒れると、その場で放す。空振りは windup + miss 秒で終える
    hug: { gap: 1.05, hits: [1.35, 2.05], damage: [12, 20], power: 'h', off: 2.35, push: 0, slamLast: true, break: 0.7, miss: 0.7 },
    // 考え（AI の籠屍。Claude の案）：leapFrom＝氣力が 2 本あり、この間合いで前にいれば跳ぶ・crushFrom＝氣力があり、この間合いなら押し潰す・
    //   tackleFrom＝この間合いで前にいれば体当たり（heavyOdds の割合。楯を構えていれば guardOdds）・rollOdds＝体当たりの後に轢く割合
    ai: { cool: 1.3, heavyOdds: 0.35, guardOdds: 0.6, rollOdds: 0.6, leapFrom: [4.5, 9.0], crushFrom: [1.2, 2.6], crushOdds: 0.5, tackleFrom: [2.4, 4.3] },
    attack: { reach: 2.6, arc: 160, windup: 0.55, recovery: 0.6, damage: 11, power: 'l', cool: 1.3 } },
};
/** クリーチャーの種類の並び（出す順・圖鑑の順）。斧屍は森には出ない（誦屍の召喚だけ）。叢鬼は 2026-12-06、籠屍は 2026-12-07、處刑人は 2026-12-11 から。
 *  ここに無い種類は入れ物が作られず、森に出ない（2026-12-12：處刑人を足し忘れ、CREATURE_WAVES に書いても出なかった） */
// 紅炬（torchman。2026-12-14）の群れは黑叉と同じ物（同じ群れで歩くので、考えが同じ数を読む）
CREATURES.torchman.pack = CREATURES.forkman.pack;
export const CREATURE_TYPES = ['farmer', 'preacher', 'thrall', 'hatchet', 'thicket', 'cage', 'headsman', 'forkman', 'torchman'];
/**
 * 刻ごとに森にいるクリーチャーの数（Claude の案）。第 1 刻（朝）から順に。最後の行より後の刻は、最後の行のまま
 * 倒されると、CREATURE_RULES.respawn 秒の後に、誰にも見られていない所へまた出る
 */
// 叢鬼（thicket。2026-12-06）：村の外の草地・畑の縁に、地中に潜んで出る（game/creatures.js の candidate。数は Claude の案）
// 籠屍（cage。2026-12-07）：大きく強いので、第 2 刻から 1 体、夜から 2 体（村の広場か、村の外の開けた所。数は Claude の案）
// 黑叉（forkman。2026-12-14。Claude の案）：群れ 1 つ（4〜5 体）が第 2 刻から。倒されて足りなくなっても、群れの小さい方の数（pack.size[0]）まで減るまでは足さない
//   紅炬（torchman）は黑叉の群れに混ざる（pack.mix の 1〜2 体。黑叉 3 ＋紅炬 2 で、群れ 1 つ分）
export const CREATURE_WAVES = [
  { farmer: 3, preacher: 0, thrall: 1, thicket: 1, cage: 0, headsman: 0, forkman: 0, torchman: 0 },   // 第 1 刻（朝）
  { farmer: 4, preacher: 1, thrall: 2, thicket: 1, cage: 1, headsman: 0, forkman: 3, torchman: 2 },   // 第 2 刻（昼）
  { farmer: 5, preacher: 1, thrall: 2, thicket: 2, cage: 1, headsman: 1, forkman: 3, torchman: 2 },   // 第 3 刻（昼）。處刑人（2026-12-11。Claude の案）は第 3 刻から 1 人
  { farmer: 5, preacher: 2, thrall: 3, thicket: 2, cage: 1, headsman: 1, forkman: 3, torchman: 2 },   // 第 4 刻（夕日）
  { farmer: 6, preacher: 2, thrall: 4, thicket: 3, cage: 2, headsman: 1, forkman: 3, torchman: 2 },   // 第 5 刻（夜）から
];
/**
 * クリーチャーの決まり（Claude の案）
 *   far：英雄からこの距離（m）より遠い所に出す。unseen：見通しがさえぎられていれば、この距離でもよい
 *   respawn：倒されてから次が出るまで（秒）、gap：続けて出す間（秒）、corpse：倒れた体が残る時間（秒。最後の sink 秒で地面へ沈む）
 *   cull：カメラからこの距離（m）より遠いクリーチャーは描かない（iPad の重さ）、doze：英雄の誰からもこの距離（m）より遠いと、考えるのを間引く
 *   botEngage：bot がクリーチャーと戦う近さ（m。より遠いクリーチャーは、攻めてこない限り相手にしない）
 *   zealSpeed・zealAttack：狂信（誦屍の讀經）の間の速さと攻めの倍率。ひるまないのは game/combat.js の steady
 *   frenzy：發狂の動きの秒（2026-12-06。利用者の指示「讀經をしたら、範囲内の屍は強制的に狂信モーションを行う。誦屍自身も発狂モーション」）。
 *     狂信になった屍は、していることをやめて CREATURES の look.frenzy の動きをする（game/combat.js の creatureFrenzy）。誦屍は読み終えた時。
 *     狂信の間は目が光り、体に闇の気をまとう（look.eyes＝頭の骨 Head から見た両目の位置。m。render/zeal-fx.js）
 *   mindHz：考える回数（1 秒に）。doze より遠いと、この 1/4
 */
export const CREATURE_RULES = { far: 34, unseen: 20, respawn: 25, gap: 2.5, corpse: 9, sink: 1.5, cull: 75, doze: 80, botEngage: 9,
  zealSpeed: 1.3, zealAttack: 1.3, frenzy: 1.5, mindHz: 6 };

/** ポイント */
export const POINTS = {
  phaseSurvive: [50, 75, 100, 150, 200], // フェーズを生き残るたび（フェーズの番号ごと。第 6 刻からは最後の値）
  killCreature: 30,
  killPlayer: 150,
  killMutatedPlayer: 250,   // クリーチャー状態（変異薬）のプレイヤーを倒す
  killEnhancedPlayer: 200,  // 肉体強化状態のプレイヤーを倒す
  lastSurvivor: 600,        // 最後の生き残り
};

/**
 * 刻（フェーズ）が変わったら、全員がこの秒数だけ止まる（利用者の指示）：時間が止まり、誰も動けず、攻撃も当たらない（矢も止まる）。
 * その間にフェーズ報酬を選ぶ（REWARD_PICK_TIME 秒。過ぎたら最初の候補を自動で選ぶ）
 */
export const PHASE_FREEZE = 5;
/** 刻の終わりの、この秒数から 1 秒ごとに時計台の秒針の音（カチッ）を鳴らす。0 秒で鐘（カーンカーン） */
export const PHASE_TICKS = 10;
/** 報酬を選べる時間（秒）：刻の門（js/ui/time-gate.js）が一気に開き始めるまで。過ぎたら最初の候補を自動で選ぶ */
export const REWARD_PICK_TIME = PHASE_FREEZE - 0.45;

/**
 * フェーズ報酬（ステータス向上）。values はフェーズの番号ごとの強さ。
 * スキルは、戦闘ができてから（手順 2 以降）足す
 */
export const REWARDS = [
  { id: 'maxHp',   name: '體力上限',     unit: '',  values: [10, 15, 20, 30, 40],  apply: (f, v) => { f.stats.maxHp += v; f.stats.hp += v; } },
  { id: 'attack',  name: '攻擊力',       unit: '%', values: [5, 8, 10, 14, 18],    apply: (f, v) => { f.stats.attack *= 1 + v / 100; } },
  { id: 'defense', name: '防禦力',       unit: '%', values: [5, 8, 10, 14, 18],    apply: (f, v) => { f.stats.defense *= 1 + v / 100; } },
  { id: 'speed',   name: '迅速',         unit: '%', values: [3, 4, 5, 6, 8],       apply: (f, v) => { f.stats.speed *= 1 + v / 100; } },
  { id: 'stamina', name: '氣力',         unit: '',  values: [10, 15, 20, 25, 30],  apply: (f, v) => { f.stats.maxStamina += v; } },
];
