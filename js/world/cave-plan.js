// 洞窟の配置と形（計算だけ。PlayCanvas に依存しない）。world/landform.js が作り、world/cave.js が形にする。
// 利用者の指示（2026-11-14）：
//   「左上の入り口から、マップの地下を洞窟が占領しています。全て洞窟というわけではないですが、入り組んでいます」
//   「洞窟内にはとても広い空洞なども作ってください」「洞窟内から外が見えたりする」（→ 見えないように）
//   出入り口は北西（風穴の口 2 つ）のほかに、遠くに 3 か所（利用者が選んだ「北西＋遠くに出口も」）
// 作り方：
//   ・通り道（幅と天井の高さを持つ線）と、広間（円）を、地図の上に並べる。上下に重ならないように置く（地図の 1 点に洞窟は 1 つだけ）
//   ・床の高さは、上の地面（川床も）より「岩の厚み＋天井の高さ」だけ低い所まで下げ、坂が急になりすぎないように決める
//   ・口：地面を掘った切り通し（屋根なし）の突き当たりの岩の面に開く。口の後ろは岩山（口ごとの小さな岩山か、風穴の大きな岩山）
//   ・形は 0.8 m の升目に焼いておく（壁からの距離・床・天井）。見た目（world/cave.js）も、当たり判定も、同じ升目から作る
import { fbm, createRandom } from '../core/random.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/** 数（m）。Claude の仮の値 */
export const CAVE = {
  step: 1.5,        // 通り道を区切る長さ
  cell: 0.8,        // 形を焼く升目
  cover: 3.5,       // 天井の上に残す岩の厚み（地面・川床まで）
  coverMouth: 1.3,  // 口のすぐ後ろで残す岩の厚み
  grade: 0.25,      // 床の坂の一番急な勾配（14 度）
  wallH: 2.3,       // 壁がまっすぐ立ち上がる高さ（その上は丸い天井）
  hill: 13,         // 風穴の岩山の高さ
  drop: 4.9,        // 平らな所の口：切り通しが地面から下る深さ
};

/**
 * 口のまわりの、細かく作り直す地面の広さ（口の枠で。m）：front 切り通しの外の端より外へ、back 口の面より奥へ、side 通り道の壁より横へ。
 * 地面の網を抜く所（holeAt）より、網 1 升の対角（3.7 m）より広く取る（抜いた升を、細かい地面がすっかり覆うように）
 */
export const PATCH = { front: 5.5, back: 7.5, side: 13 };

// ---- 配置（地図の上の点。北は -Z、東は +X）。y は床の高さの目安（実際は settle が上の地面を見て決め直す） ----
// r：広間の半径、h：天井の高さ、name：広間の名前
const NODES = {
  // 風穴（北西の岩山の中。上の段）
  A:  { x: -104.5, z: -49.5 },                         // 口 A（道の行き止まり）
  U1: { x: -110, z: -57, r: 4.6, h: 4.4, y: -1 },      // 入ってすぐの間（ここから地下へ下りる道が分かれる）
  U2: { x: -120, z: -73, y: 2 },
  U3: { x: -125, z: -92, y: 7 },
  B:  { x: -131, z: -104 },                            // 口 B（北西の山の側）
  UD: { x: -147, z: -53, r: 3.6, h: 4.2, y: 2.5 },     // 上の段の行き止まりの間
  // 地下
  H:  { x: -38, z: 12, r: 21, h: 13, y: -22, name: '大空洞' },
  N1: { x: -26, z: -20, r: 5, h: 5, y: -17 },
  N2: { x: -2, z: -50, y: -17 },
  NC: { x: 28, z: -76, r: 11, h: 7.5, y: -15 },
  F:  { x: 3, z: -148 },                               // 口：滝のそば（滝壺の東の岸。北の山のふもとへ入る）
  EC: { x: 94, z: 24, r: 12, h: 8, y: -15 },
  E:  { x: 127, z: 56 },                               // 口：東の大草原の岩場
  S1: { x: -30, z: 46, y: -16 },
  S2: { x: -36, z: 80, y: -14 },
  SC: { x: -12, z: 110, r: 14, h: 9, y: -12 },   // 南の口（床 -3）へ上る道が急にならないよう、広間を浅くした（前は -16。広間のふちに急な坂ができていた）
  S:  { x: -22, z: 149 },                              // 口：南の山のふもと
  C1: { x: -8, z: 22, y: -17 },
  C2: { x: 20, z: 30, y: -17 },
  C3: { x: 54, z: 34, y: -17 },
  // 行き止まりの間
  D1: { x: -66, z: 66, r: 6, h: 5, y: -14 },
  D2: { x: -8, z: -88, r: 5, h: 4.6, y: -15 },
  D3: { x: 128, z: -2, r: 6, h: 5, y: -13 },
  D4: { x: 2, z: 58, r: 6, h: 5, y: -16 },
  D5: { x: -90, z: 28, r: 7, h: 6, y: -15 },
  D5b: { x: -104, z: 46, r: 4, h: 4, y: -13 },
  D6: { x: 64, z: -8, r: 5, h: 4.6, y: -16 },
  D7: { x: -58, z: 128, r: 5, h: 4.6, y: -11 },
  // 教会の下の小さな間（2026-11-22。洞窟の仕上げ ③）：ここから縦穴の梯子で、教会の祭壇の後ろの隠し扉へ上がる（CRYPT）
  CH: { x: -70.13, z: 46.3, r: 2.4, h: 3.4, y: -7.4 },
  // 分かれ目（2026-12-21。⑩ 地下のつながり）：滝のそばの口への通り道の、前は名前の無かった途中の点。jit：前と同じく乱数で少しずらす
  // （乱数を前と同じ順に使う＝前からある通り道の形が変わらない）。ここから廢營の口（兵窟）と、古蹟の下（冥祠）へ分かれる
  FJ1: { x: 35, z: -130, jit: true },
  FJ2: { x: 15, z: -159, jit: true },
};
// 通り道：pts は通る所（広間・口の名前か [x, z]）、w は幅、h は天井の高さ、hill：上に風穴の岩山を盛る
//   w・h は数（どこも同じ）か、並び（始めから終わりへ、道のりを等分した所の値。間はなめらかにつなぐ）。h を書かなければ幅から決める（widthToH）
//   利用者の指示（2026-11-16）：同じ大きさの通路のまま繋がっている印象なので、太さをまばらに。特に入り口は大きくして、進めば進むほど細く。
//   逆に広くなる所もある。→ 口は幅 7.5〜8.5 m・高さ 6〜6.5 m。奥へ行くほど 2 m 前後まで細くなり、広間の手前や途中でまた広がる
const PASSAGES = [
  // 風穴（上の段）：口 A → 入ってすぐの間 → 口 B。行き止まり 1 つ
  { id: 'up-a', pts: ['A', 'U1'], w: [8.5, 6.4], h: [6.5, 5.2], hill: true },
  { id: 'up-main', pts: ['U1', [-116, -63], 'U2', [-123, -84], 'U3', [-128, -99], 'B'], w: [5.2, 3.2, 2.4, 3.6, 2.6, 4.4, 7.5], h: [4.6, 3.6, 3.0, 4.0, 3.2, 4.4, 6.0], hill: true },
  { id: 'up-dead', pts: ['U2', [-131, -68], [-140, -61], 'UD'], w: [2.6, 1.9, 2.8], hill: true },
  // 地下へ下りる道：入ってすぐの間 → 大空洞（下りるほど細くなり、大空洞の手前で広がる）
  { id: 'descent', pts: ['U1', [-98, -66], [-84, -62], [-72, -46], [-66, -26], [-58, -6], 'H'], w: [5.0, 3.8, 2.8, 2.1, 2.6, 4.2, 6.5], hillTo: 2 },
  // 北：大空洞 → 川の下 → 北の間 → 滝のそばの口
  { id: 'north', pts: ['H', 'N1', [-14, -34], 'N2', [14, -62], 'NC'], w: [5.0, 3.0, 2.2, 3.4, 2.4, 4.0] },
  { id: 'falls', pts: ['NC', [31, -104], 'FJ1', [29, -150], 'FJ2', 'F'], w: [3.6, 2.4, 2.0, 3.2, 5.0, 7.5], h: [3.8, 3.0, 2.8, 3.6, 4.8, 6.0] },
  // 東：北の間 → 野邑の下 → 東の間 → 東の口
  { id: 'east', pts: ['NC', [58, -60], [82, -34], [96, -6], 'EC'], w: [3.8, 2.3, 3.2, 2.2, 4.2] },
  { id: 'east-out', pts: ['EC', [110, 42], 'E'], w: [4.2, 3.0, 5.0, 7.8], h: [4.2, 3.4, 4.8, 6.2] },
  // 南：大空洞 → 南の間 → 南の口
  { id: 'south', pts: ['H', 'S1', 'S2', 'SC'], w: [5.0, 2.8, 3.6, 2.4, 4.0] },
  { id: 'south-out', pts: ['SC', [-17, 132], 'S'], w: [4.4, 3.2, 5.2, 8.0], h: [4.2, 3.6, 5.0, 6.2] },
  // 真ん中：大空洞 → 広い川の下 → 東の間
  { id: 'mid', pts: ['H', 'C1', 'C2', 'C3', [76, 30], 'EC'], w: [4.4, 2.4, 2.0, 3.4, 2.2, 3.8] },
  // 輪：南の間 → 川の下 → 東の間／北の脇道
  { id: 'ring', pts: ['SC', [20, 108], [48, 90], [70, 64], 'EC'], w: [3.4, 2.0, 2.8, 1.9, 3.4] },
  { id: 'link', pts: ['N1', [-13, 0], 'C1'], w: [2.6, 1.9, 2.6] },
  // 行き止まり（細い。奥の間で少し広がる）
  { id: 'dead1', pts: ['S1', [-50, 56], 'D1'], w: [2.6, 1.9, 2.8] },
  { id: 'dead2', pts: ['N2', [-4, -72], 'D2'], w: [2.4, 1.9, 2.6] },
  { id: 'dead3', pts: ['EC', [114, 10], 'D3'], w: [3.0, 2.0, 2.8] },
  { id: 'dead4', pts: ['C1', [-2, 42], 'D4'], w: [2.4, 1.9, 2.8] },
  { id: 'dead5', pts: ['H', [-66, 18], 'D5', 'D5b'], w: [4.2, 2.6, 3.4, 2.0] },
  { id: 'dead6', pts: ['C3', [60, 12], 'D6'], w: [2.6, 1.9, 2.6] },
  { id: 'dead7', pts: ['SC', [-38, 120], 'D7'], w: [3.0, 2.0, 2.6] },
  // 教会への地下道（2026-11-22。利用者の指示：教会の隠し扉から、地下の洞窟に繋がる通路があり、梯子で出たり入ったりできる）。
  // 行き止まりの間 D1 から、西を回って教会の下の間 CH へ上っていく（約 29 m で 6.6 m 上る。勾配の決まりの中）。
  // 一番最後に足す（途中の点をずらす乱数を、前からある通り道の後で使う＝前からある通り道の形が変わらない）
  { id: 'crypt', pts: ['D1', [-75, 61], [-77.5, 52], 'CH'], w: [2.3, 2.0, 2.4], h: [3.0, 2.6, 3.2] },
];
/**
 * 教会の隠し扉の縦穴（2026-11-22）：教会の後ろの半円の張り出し（祭壇の後ろ）の床から、下の間 CH の天井まで。教会の向きにそろえた四角（半分の幅 half）。
 * 教会の場所は村の配置（world/villages.js の specials）で決まるので、今の種（20261031）の教会の場所を書いた。
 * 教会の側（world/crypt.js）が、教会の床の穴がここにそろっているかを確かめる（種を変えて合わないときは、隠し扉を作らない）
 */
export const CRYPT = { x: -70.13, z: 46.3, yaw: 110.09, half: 0.6, node: 'CH' };
// 口：from は外から来る所（切り通しの始まり）、drop は切り通しが下る深さ、mound は口の後ろの岩山 { h 高さ, r 半径 }（風穴は大きな岩山があるので無し）
const MOUTHS = {
  A: { from: [-98, -42], drop: 0, name: '風穴' },
  B: { from: [-134.5, -110.5], drop: 0, name: '風穴' },
  // 口を大きくした（幅 7.5〜8 m・高さ 6 m。2026-11-16）ので、口の後ろの岩山も大きくした（前は高さ 4〜5 m・半径 15 m。天井の上に岩を残すため）
  F: { from: [-4.5, -141.5], drop: 0.7, mound: { h: 10.5, r: 23 }, name: '瀧穴' },
  E: { from: [141, 68], drop: CAVE.drop, mound: { h: 7.5, r: 22 }, name: '野穴' },
  S: { from: [-27, 163], drop: CAVE.drop, mound: { h: 7.5, r: 22 }, name: '南穴' },
};
// 大空洞の中に立つ岩の柱（天井まで届く）
// 通り道の入る所（北西・北東・東・南・西）を避けて置く
const PILLARS = [{ x: -47, z: 19, r: 2.3 }, { x: -29, z: 7, r: 1.9 }, { x: -41, z: 25, r: 1.6 }, { x: -50, z: 9, r: 1.4 }];
/**
 * 天坑（大空洞の天井に開いた穴。2026-11-22。利用者の指示：地上から見ると大きく穴が開いた地面で、入ろうとすると落ちて池に飛び込む。
 * 洞窟の中から見ると、天井に穴が開いていて、唯一空が見える所）。
 * 場所：大空洞の南の、上の岩が一番薄い所（地面から天井まで約 8 m）。道・家・柱から離した（計算で探した）。
 *   r：地面の穴の半径（縦穴の一番細い所）、low：縦穴の下の端（大空洞の天井）の半径（下ほど広い）、lip：穴のふちで地面が穴へ下る幅、dip：その深さ、
 *   pond：池の半径、depth：池の一番深い所（m）、lift：穴のまわりの天井を、穴へ向かって持ち上げる高さ（天井と縦穴の壁を丸くつなぐ）
 */
export const SKY = { x: -40, z: 2, r: 4.3, low: 5.4, lip: 1.1, dip: 0.75, pond: 7.6, depth: 2.7, lift: 1.4, name: '天坑' };
/**
 * 天坑の穴の形のゆがみ（向き a ラジアンで、半径に掛ける倍率 0.82〜1.18）：まん丸の穴は、地面を丸く切り抜いたように見えるので。
 * 穴・ふち・縦穴・天井の穴の半径に掛ける（池と、地面を作り直す範囲は丸いまま）。world/cave.js も同じ形を使う
 */
export const skyWarp = (a) => 1 + 0.08 * Math.sin(3 * a + 1.3) + 0.06 * Math.sin(5 * a + 0.4) + 0.035 * Math.sin(9 * a + 2.1);
/**
 * 地底湖「冥湖」（2026-12-21。利用者の指示「洞窟内の湖が狭いのでもう少し広くして」。形・名前・数は Claude の案）：
 * 天坑の下の池（半径 7.6 m）を、大空洞の床いっぱいに広げた湖にした。天坑の穴は湖の上にある（落ちると湖に飛び込む）。岩の柱は湖の中に立つ。
 *   x・z：真ん中（前の地形の時の数。PLACE で置き直す）、r：半径の目安（向きで lakeWarp 倍）、depth：一番深い所（m）
 */
export const LAKE = { x: -39.5, z: 5, r: 12.5, depth: 3.6, name: '冥湖' };
/** 地底湖の岸の形（向き a ラジアンで、半径に掛ける倍率 0.8〜1.2） */
export const lakeWarp = (a) => 1 + 0.1 * Math.sin(2 * a + 0.7) + 0.07 * Math.sin(3 * a + 2.2) + 0.035 * Math.sin(7 * a + 1.1);
/**
 * 地下の川「冥川」（2026-12-21。利用者の指示「川なども追加」）：東の間から、真ん中の通り道（mid）の床の溝を流れて、地底湖へ注ぐ。
 *   passage：流れる通り道、depth：真ん中の深さ（歩いて渡れる浅さ）、w：川幅の半分の目安（通り道の幅の割合・最小・最大）
 */
export const RIVER = { passage: 'mid', depth: 0.42, w: [0.42, 0.45, 1.2], name: '冥川' };
/**
 * 川の流れる通り道の並び（上流から。2026-12-21 の ⑩：冥瀑の滝壺 → 東の行き止まりの間 → 東の間 → 冥川）。
 * [通り道, 向き]：rev は通り道の点の並びの逆向きに流れる。水面は下るだけ
 */
RIVER.chain = [['lakefall', 'rev'], ['dead3', 'rev'], ['mid', 'rev']];

/**
 * 洞窟の置き場所（2026-12-19。地形を作り直した＝真ん中に中嶽・北に段・南東に鏡湖。利用者の了承で、洞窟の口・教会は置き直す）。
 * 洞窟の形（広間・通り道・口の並び）は前のまま、全部の点を rot 度回し（地図の上で時計回り）、大空洞 H が to に来るように動かす。
 * 上に書いた NODES・PASSAGES・MOUTHS・PILLARS・SKY・CRYPT の数と、その注釈の方角は、前の地形のときの物（ここで置き直す）。
 * 置き直した後：天坑は盆地の西（川が落ちる所）、口 A・B は西の森、F は中瀑の淵のそば、E は中嶽の南、S は南西。教会の隠し扉は西の村（野邑）
 */
export const PLACE = { rot: 25, from: [-38, 12], to: [-110, 0] };
{
  const a = (PLACE.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const rx = (x, z) => x * c - z * s, rz = (x, z) => x * s + z * c;
  const tx = PLACE.to[0] - rx(PLACE.from[0], PLACE.from[1]), tz = PLACE.to[1] - rz(PLACE.from[0], PLACE.from[1]);
  const put = (x, z) => [rx(x, z) + tx, rz(x, z) + tz];
  const move = (o) => { [o.x, o.z] = put(o.x, o.z); };
  for (const n of Object.values(NODES)) move(n);
  for (const p of PASSAGES) p.pts = p.pts.map((q) => (typeof q === 'string' ? q : put(q[0], q[1])));
  for (const m of Object.values(MOUTHS)) m.from = put(m.from[0], m.from[1]);
  for (const p of PILLARS) move(p);
  move(SKY);
  move(LAKE);
  move(CRYPT);
  CRYPT.yaw -= PLACE.rot;   // 向き（北から… atan2(x, z) の度）は回した分だけ減る
}

/**
 * 嶽窟（がっくつ。2026-12-21。ダークファンタジーの仕上げ ⑧。利用者の指示「ちっちゃな洞窟を足すのもあり」。場所・形・名前は Claude の案 ❓）：
 * 中嶽の東の棚の道（landform.js の spiralRoad の道のり s 316 と 360）の内の崖に口が 2 つある、短い抜け穴。中ほどに鍾乳石の下がる小さな間と、
 * その奥の行き止まりの小さな間。地下の洞窟とはつながっていない（升目は 1 層なので、地下の通り道の上に重ねられない。
 * 中嶽の下は地下の通り道が多く、重ならないのは東の棚だけだった）。
 * ここは置き直した後の地図で書く（PLACE で動かさない）。口は崖のふもとから 2.6 m 奥、外から来る所（from）はふもとの 5 m 手前（棚の上）。
 * 通り道は最後に足す（途中の点をずらす乱数を、前からある通り道の後で使う＝前からある通り道の形が変わらない）
 */
export const GAKU = { x: 40, z: 15, r: 24, name: '嶽窟' };   // 名前の知らせに使う円（真ん中と半径）
Object.assign(NODES, {
  K1: { x: 40.06, z: 31.31 },                              // 口（道のり s 316 の内の崖）
  KC: { x: 39.24, z: 13.78, r: 4.6, h: 5.2, y: 27.4, spikes: 6 },     // 鍾乳石の間（spikes：鍾乳石の多さの倍率。world/cave.js）
  K2: { x: 47.42, z: -0.48 },                               // 口（道のり s 360 の内の崖）
  KD: { x: 34.0, z: 12.4, r: 2.7, h: 3.6, y: 27.8, spikes: 4 },      // 奥の行き止まりの小さな間
});
PASSAGES.push(
  { id: 'gaku-a', pts: ['K1', [36.8, 22.0], 'KC'], w: [4.8, 2.6, 3.4], h: [4.2, 3.0, 3.8], gaku: true },
  { id: 'gaku-b', pts: ['KC', [41.0, 5.8], 'K2'], w: [3.4, 2.2, 4.6], h: [3.8, 2.9, 4.1], gaku: true },
  { id: 'gaku-d', pts: ['KC', 'KD'], w: [2.4, 2.0], h: [3.2, 3.0], gaku: true },
);
Object.assign(MOUTHS, {
  K1: { from: [46.05, 35.99], drop: 0, cliff: true, name: '嶽窟' },   // cliff：崖の口（口の上の大岩を置かない・岩の肩を短く。world/cave.js）
  K2: { from: [55.02, -0.56], drop: 0, cliff: true, name: '嶽窟' },
});

/**
 * 地下のつながり（2026-12-21。ダークファンタジーの仕上げ ⑩。利用者の指示「湖と洞窟が繋がって」「軍事基地と繋がって」「遺跡と繋がって」
 * 「湖と繋がっていて洞窟内に滝」「洞窟内に建造物（遺跡や軍事基地、研究所なども）」。場所・形・名前は Claude の案 ❓）。置き直した後の地図で書く。
 *   ・兵窟（へいくつ）：滝のそばの口への通り道の分かれ目 FJ1 から東へ。軍が掘り抜いた坑道と、置き去りの野営の間。口は「營穴」（廢營の台地の西の斜面のふもと。
 *     北の段との間のくぼみ。道から 20 m 北。坑道は台地の下で折り返して下る＝口の床は外の地面と同じ高さ・崖の口）
 *   ・冥祠（めいし）：分かれ目 FJ2 から南へ、北の段（古蹟）の真下の古い地下の祠（石の柱・祭壇）。行き止まり（古蹟の古祠の 43 m 下）
 *   ・冥瀑（めいばく）：東の行き止まりの間 D3 から北東へ、鏡湖の岸の下の間。湖の水が天井の裂け目から落ちる地下の滝と滝壺。
 *     滝壺の水は通り道を流れて東の間 → 冥川 → 冥湖へ（RIVER.chain）。口は「湖穴」（鏡湖の南西の岸の岩場。西を向く）
 * 通り道は一番最後に足す（途中の点をずらす乱数を、前からある通り道の後で使う＝前からある通り道の形が変わらない）
 */
Object.assign(NODES, {
  MC: { x: 60, z: -110, r: 7, h: 4.6, y: -9, name: '兵窟' },
  BM: { x: 57.6, z: -130.1 },                                // 口（營穴）
  RT: { x: 4, z: -159, r: 11, h: 8.5, y: -3, name: '冥祠' },
  WF: { x: 77, z: 102, r: 9, h: 7.5, y: -12.5, name: '冥瀑' },
  LM: { x: 58, z: 152 },                                     // 口（湖穴）
});
PASSAGES.push(
  { id: 'gun', pts: ['FJ1', [33, -104], 'MC', [76, -118], [69, -132], 'BM'], w: [3.0, 2.6, 4.0, 3.0, 3.2, 4.0], h: [3.6, 3.4, 4.4, 3.8, 3.6, 3.6], works: 'gun', link: true },
  { id: 'temple', pts: ['FJ2', [9, -142], [6, -150], 'RT'], w: [2.8, 2.4, 3.0, 4.2], h: [3.4, 3.2, 4.2, 5.4], works: 'temple', link: true },
  { id: 'lakefall', pts: ['D3', [56, 71], [65, 86], 'WF'], w: [2.8, 2.4, 2.8, 4.0], h: [3.4, 3.2, 3.6, 4.6], link: true },
  { id: 'lakeout', pts: ['WF', [67, 117], [62, 135], 'LM'], w: [4.0, 2.8, 3.2, 5.0], h: [4.4, 3.4, 4.0, 5.6], link: true },
);
Object.assign(MOUTHS, {
  BM: { from: [53, -124], drop: 0, cliff: true, band: 30, behind: 2.5, behindW: 4, name: '營穴' },   // behind：下の「殻の口の前は外」を切り通しの始まりから 2.5 m まで（8 m だと、後ろの兵窟の南の壁まで外になって穴が開いた）。behindW：そこの横の幅（7 m だと、兵窟の南の端の壁が 1 枚抜けた）
  LM: { from: [41, 156], drop: CAVE.drop, mound: { h: 7.5, r: 20 }, band: 30, name: '湖穴' },
});
/**
 * 冥瀑の滝（2026-12-21）：鏡湖の底の裂け目から、天井の穴を通って落ちる水と、下の滝壺。
 *   x・z：滝の真ん中、w：幕の幅、pool：滝壺の半径、depth：滝壺の一番深い所（m）、lift：天井の裂け目の深さ（m）、dir：幕の横の向き（間の壁に沿う）
 */
export const FALL = { x: 83.2, z: 104.6, w: 3.2, pool: 4.4, depth: 1.7, lift: 2.4, dir: [0.39, -0.92], name: '冥瀑' };

/** なめらかな線（Catmull-Rom）で、step m ごとに区切る */
function spline(pts, step) {
  const out = [];
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const c = (j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([c(0), c(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * 洞窟の配置を作る。地面の高さが要る所（床の高さ・切り通し・升目）は、後で settle(ground) を呼んでから使える
 * @param {number} seed 種
 */
export function createCavePlan(seed) {
  const rnd = createRandom(seed + 8642);

  // ---- 1. 口の向き（外 → 口）と、口の枠（s：口から奥へ、l：横） ----
  const mouths = Object.entries(MOUTHS).map(([id, m]) => {
    const n = NODES[id], dx = n.x - m.from[0], dz = n.z - m.from[1], L = Math.hypot(dx, dz);
    return { id, name: m.name, x: n.x, z: n.z, from: m.from, len: L, in: [dx / L, dz / L], drop: m.drop, mound: m.mound || null, cliff: !!m.cliff, band: m.band || 0, behind: m.behind ?? 8, behindW: m.behindW ?? 7, hw: 1.7, h: 3.6, y: 0, yFrom: 0 };
  });
  const mouthOf = Object.fromEntries(mouths.map((m) => [m.id, m]));
  /** 口の枠での座標：s（口の面から奥へ +）、l（横。右が +） */
  const frame = (m, x, z) => { const dx = x - m.x, dz = z - m.z; return [dx * m.in[0] + dz * m.in[1], dx * m.in[1] - dz * m.in[0]]; };

  // ---- 2. 通り道を区切る。広間・口・分かれ目の点は、通り道どうしで同じ点を使う ----
  const samples = [];           // { x, z, hw, h, y, lim, fixed, adj: [[相手, 長さ]], node, pid, open, dist }
  const nodeSample = {};
  // 分かれ目の点（jit）の、乱数でずらした場所（前は名前の無い途中の点だった所。同じ乱数で同じだけずらす）
  const jitPos = {};
  const getNode = (id, hw, h) => {
    if (!nodeSample[id]) {
      const n = jitPos[id] ? { x: jitPos[id][0], z: jitPos[id][1], y: NODES[id].y } : NODES[id];
      nodeSample[id] = { x: n.x, z: n.z, hw, h, y: n.y ?? 0, fixed: !!mouthOf[id], adj: [], node: id, open: 0 };
      samples.push(nodeSample[id]);
    } else if (!nodeSample[id].jit) { nodeSample[id].hw = Math.max(nodeSample[id].hw, hw); nodeSample[id].h = Math.max(nodeSample[id].h, h); }
    return nodeSample[id];   // 分かれ目の点は、幅・天井を前のまま（前からある通り道の形を変えない）
  };
  const link = (a, b) => { const L = Math.hypot(a.x - b.x, a.z - b.z); a.adj.push([b, L]); b.adj.push([a, L]); };
  const passages = PASSAGES.map((p) => {
    // 通る点：口から入る通り道は、口の向きにまっすぐ 3.5 m 入ってから曲がる（口の面に対して斜めにならないように）
    const ctrl = [];
    p.pts.forEach((q, i) => {
      if (typeof q === 'string' && NODES[q].jit) {
        // 分かれ目：初めて出てきた時に、名前の無い途中の点と同じく乱数でずらす（2 回目からは同じ場所）
        if (!jitPos[q]) jitPos[q] = [NODES[q].x + (rnd.next() - 0.5) * 3, NODES[q].z + (rnd.next() - 0.5) * 3];
        ctrl.push(jitPos[q]);
      } else if (typeof q === 'string') {
        const n = NODES[q], m = mouthOf[q];
        if (m && i > 0) ctrl.push([n.x - m.in[0] * -3.5, n.z - m.in[1] * -3.5]);
        ctrl.push([n.x, n.z]);
        if (m && i === 0) ctrl.push([n.x + m.in[0] * 3.5, n.z + m.in[1] * 3.5]);
      } else ctrl.push([q[0] + (rnd.next() - 0.5) * 3, q[1] + (rnd.next() - 0.5) * 3]);   // 途中の点は少しずらす（まっすぐになりすぎないように）
    });
    const P = spline(ctrl, CAVE.step);
    const first = p.pts[0], last = p.pts[p.pts.length - 1];
    // 幅と天井：道のりに沿った並び（始め → 終わり）をなめらかにつなぐ。天井を書いていなければ幅から決める
    const along = (v, t) => {
      if (!Array.isArray(v)) return v;
      const f = Math.min(v.length - 1.0001, Math.max(0, t * (v.length - 1))), i = Math.floor(f), u = f - i;
      return lerp(v[i], v[i + 1], u * u * (3 - 2 * u));
    };
    const widthToH = (w) => Math.max(2.7, Math.min(6.4, 2.0 + 0.58 * w));
    const wAt = (t) => along(p.w, t), hAt = (t) => (p.h !== undefined ? along(p.h, t) : widthToH(wAt(t)));
    const hw = wAt(0) / 2;   // 途中で通る広間（名前の点）の、入れ替える前の仮の幅
    const list = P.map(([x, z], i) => {
      const t = i / (P.length - 1);
      if (i === 0 && typeof first === 'string') return getNode(first, wAt(0) / 2, hAt(0));
      if (i === P.length - 1 && typeof last === 'string') return getNode(last, wAt(1) / 2, hAt(1));
      // 幅と天井は、場所ごとにも変える（同じ太さの管にならないように）：ゆるい揺れ（0.78〜1.3 倍）と、ところどころのふくらみ（〜1.7 倍）・くびれ
      const n1 = fbm(x * 0.11, z * 0.11, seed + 771), n2 = fbm(x * 0.045 + 17, z * 0.045, seed + 775);
      const k = (0.78 + 0.52 * n1) * (1 + 0.7 * smooth(0.62, 0.8, n2)) * (1 - 0.14 * smooth(0.36, 0.22, n2));
      const s = { x, z, hw: Math.max(0.92, (wAt(t) / 2) * k), h: Math.max(2.6, hAt(t) * (0.88 + 0.3 * fbm(x * 0.09 + 40, z * 0.09, seed + 773)) * (1 + 0.25 * smooth(0.62, 0.8, n2))), y: 0, fixed: false, adj: [], node: null, pid: p.id, open: 0 };
      samples.push(s);
      return s;
    });
    // 途中で通る広間（名前の点）は、その点に一番近い区切りを広間の点に置き換える
    p.pts.slice(1, -1).forEach((q) => {
      if (typeof q !== 'string') return;
      const n = jitPos[q] ? { x: jitPos[q][0], z: jitPos[q][1] } : NODES[q];
      let b = 1, bd = Infinity;
      for (let i = 1; i < list.length - 1; i++) { const d = Math.hypot(list[i].x - n.x, list[i].z - n.z); if (d < bd) { bd = d; b = i; } }
      const old = list[b];
      // 分かれ目：その区切りをそのまま分かれ目の点にする（場所・幅・天井・並びの順は前のまま）
      if (NODES[q].jit && !nodeSample[q]) { old.node = q; old.jit = true; nodeSample[q] = old; return; }
      samples.splice(samples.indexOf(old), 1);
      { const tq = b / (list.length - 1); list[b] = getNode(q, wAt(tq) / 2, hAt(tq)); }
    });
    for (let i = 0; i < list.length - 1; i++) link(list[i], list[i + 1]);
    return { ...p, samples: list };
  });
  // 広間の点：半径と天井は広間の大きさ
  for (const [id, n] of Object.entries(NODES)) if (nodeSample[id] && n.r) { nodeSample[id].room = { r: n.r, h: n.h, spikes: n.spikes || 1 }; }
  // 嶽窟の点の印（world/cave.js は、嶽窟の明かり・鍾乳石を別の乱数で置く＝地下の洞窟の形は前のまま）
  for (const p of passages) if (p.gaku) for (const s of p.samples) s.gaku = true;
  // ⑩ の通り道だけの点の印（world/cave.js は、ここの明かりを別の乱数で置く＝前からある洞窟の結晶の場所を変えない）。前の通り道と分け合う点（D3・FJ1・FJ2）は印を付けない
  { const old = new Set(passages.filter((p) => !p.link).flatMap((p) => p.samples)); for (const p of passages) if (p.link) for (const s of p.samples) if (!old.has(s)) s.link = true; }
  for (const m of mouths) { const s = nodeSample[m.id]; m.hw = s.hw; m.h = s.h; }

  // ---- 3. 岩山：風穴の大きな岩山（上の段の通り道の上）と、口ごとの小さな岩山。口の前（切り通しの通る所）には盛らない ----
  const hillSegs = [];   // [ax, az, bx, bz, 高さの倍率]
  for (const p of passages) {
    if (!p.hill && !p.hillTo) continue;
    const n = p.hillTo ? Math.ceil(p.samples.length * 0.16) : p.samples.length - 1;
    for (let i = 0; i < n; i++) {
      const a = p.samples[i], b = p.samples[i + 1];
      hillSegs.push([a.x, a.z, b.x, b.z, p.hillTo ? 1 - i / n : 1]);
    }
  }
  const rough = (x, z) => 0.78 + 0.44 * fbm(x * 0.07, z * 0.07, seed + 611);
  /** 岩山の高さ（地面に足す分） */
  function hill(x, z) {
    let h = 0;
    for (const [ax, az, bx, bz, k] of hillSegs) {
      if (Math.abs(x - (ax + bx) / 2) > 24 || Math.abs(z - (az + bz) / 2) > 24) continue;
      const dx = bx - ax, dz = bz - az, u = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const e = Math.hypot(ax + dx * u - x, az + dz * u - z) - 1.7;
      if (e > 20) continue;
      h = Math.max(h, (CAVE.hill * (1 - smooth(6, 20, e)) + 2.5 * (1 - smooth(0, 8, e))) * k);
    }
    for (const m of mouths) {
      if (!m.mound) continue;
      const cx = m.x + m.in[0] * m.mound.r * 0.5, cz = m.z + m.in[1] * m.mound.r * 0.5;
      const d = Math.hypot(x - cx, z - cz);
      if (d < m.mound.r) h = Math.max(h, m.mound.h * (1 - smooth(m.mound.r * 0.3, m.mound.r, d)));
    }
    if (h <= 0) return 0;
    h *= rough(x, z);
    // 口の前：切り通しの通る所（幅＋両脇 2.5 m）には盛らない。その外 5 m で元の岩山へ。口から外へ離れるほど低く
    for (const m of mouths) {
      const [s, l] = frame(m, x, z);
      if (s >= 0 || s < -m.len - 26) continue;
      // band：横に遠い所（切り通しから band m より外）は低くしない（2026-12-21。⑩ の口だけ。横へどこまでも効くと、新しい口の前の帯が
      // ほかの口の岩山まで低くした。前からある口は前のまま＝岩山の形を変えない）
      if (m.band && (!m.mound || Math.abs(l) > m.hw + m.band)) continue;   // 岩山の無い ⑩ の口（崖の口）は、前の岩山を低くしない
      const side = smooth(m.hw + 2.5, m.hw + 7.5, Math.abs(l));
      h *= side * (1 - 0.55 * smooth(0, 14, -s));
    }
    return h;
  }

  // ここから下は settle の後で使える
  let ground = null;       // 岩山を足し、川を掘った後の地面の高さ（切り通しを掘る前）
  let baked = null;

  /** 切り通し（口の前の、屋根の無い掘った道）：口の枠で s が -len〜0 の間。床は外の地面の高さから口の床の高さへまっすぐ */
  function carve(x, z, h) {
    for (const m of mouths) {
      const [s, l] = frame(m, x, z);
      if (s > 0 || s < -m.len - 4 || Math.abs(l) > m.hw + 4) continue;
      const floor = lerp(m.yFrom, m.y, Math.min(1, Math.max(0, (s + m.len) / m.len)));
      const k = smooth(0.5, 3.5, Math.abs(l) - m.hw);            // 幅の中は床、両脇 3 m で元の地面へ
      const end = smooth(-m.len - 4, -m.len + 1.5, s);            // 外の端はなだらかに始まる
      const cut = floor + (Math.max(h, floor) - floor) * k;
      h = h + (cut - h) * end;
      // 口の手前 3 m：洞窟の穴が開いている所は、洞窟の床（真ん中が少し低く、奥へ下る）の高さまで下げる。前は外の地面が平らなまま
      // 口まで来ていて、洞窟の床より 0.2〜1.2 m 高く、その段の下が抜けて空が見えていた（2026-11-21。利用者の指摘「入り口の地面がおかしい」）
      if (baked && s > -3) {
        const q = at(m.x + m.in[0] * 0.4 + m.in[1] * l, m.z + m.in[1] * 0.4 - m.in[0] * l);
        if (q && q.d < -0.05) h = h + (Math.min(h, q.floor + 0.02) - h) * smooth(-3, -0.3, s) * smooth(-0.05, -0.6, q.d);
      }
    }
    // 天坑のふち：地面が穴へ向かって丸く下る（穴の縁が、地面にナイフで切ったような段にならないように）
    const ds = skyN(x, z);
    if (ds < SKY.r + SKY.lip) h -= SKY.dip * (1 - smooth(SKY.r - 0.2, SKY.r + SKY.lip, ds));
    return h;
  }

  /**
   * 床の高さを決め、形を升目に焼く
   * @param {(x: number, z: number) => number} groundFn 岩山を足し、川を掘った後の地面の高さ
   */
  function settle(groundFn) {
    ground = groundFn;
    // 口の床：外から来る所の地面の高さから、drop だけ下がった所
    for (const m of mouths) {
      m.yFrom = ground(m.from[0], m.from[1]);
      m.y = m.yFrom - m.drop;
      nodeSample[m.id].y = m.y;
    }
    // 上の岩の厚みから決まる、床の一番高い所（lim）
    // まわりの地面の一番低い所。口の面より前（切り通しの側）の地面は数えない（そこは岩の面でふさぐ）
    const front = (x, z) => { for (const m of mouths) { const [fs, fl] = frame(m, x, z); if (fs < 0.3 && fs > -m.len - 8 && Math.abs(fl) < m.hw + 9) return true; } return false; };
    const minGround = (x, z, r) => {
      let g = ground(x, z);
      for (let a = 0; a < 8; a++) for (const k of [0.6, 1]) {
        const px = x + Math.cos(a * Math.PI / 4) * r * k, pz = z + Math.sin(a * Math.PI / 4) * r * k;
        if (!front(px, pz)) g = Math.min(g, ground(px, pz));
      }
      return g;
    };
    for (const s of samples) {
      if (s.fixed) { s.lim = s.y; continue; }
      let near = Infinity;
      for (const m of mouths) near = Math.min(near, Math.hypot(s.x - m.x, s.z - m.z));
      const cover = lerp(CAVE.coverMouth, CAVE.cover, smooth(5, 20, near));
      const r = s.room ? s.room.r : s.hw + 1.5, h = s.room ? s.room.h : s.h;
      s.lim = minGround(s.x, s.z, r) - cover - h;
    }
    // 目安の高さ（tgt）：広間・分かれ目の y の間を、通り道に沿ってまっすぐつなぐ。広間の中は広間の高さ
    for (const s of samples) s.tgt = s.y;
    for (const p of passages) {
      const list = p.samples;
      let i0 = 0;
      for (let i = 1; i < list.length; i++) {
        if (!list[i].node || list[i].jit) continue;   // 分かれ目は、前と同じく途中の点として高さを決める
        const a = list[i0], b = list[i];
        for (let k = i0 + 1; k < i; k++) list[k].tgt = lerp(a.tgt, b.tgt, (k - i0) / (i - i0));
        i0 = i;
      }
    }
    for (const s of samples) {
      if (s.node && s.room) for (const t of samples) if (!t.fixed && t !== s && Math.hypot(t.x - s.x, t.z - s.z) < s.room.r) t.tgt = Math.min(t.tgt, s.tgt);
    }
    // 口へ上がりきれる高さ（low）：どの口からも、勾配の中で届く高さより低くはしない（目安が深すぎる所は上げる）
    const walk = (start) => {
      const dist = new Map([[start, 0]]), queue = [start];
      while (queue.length) {
        queue.sort((a, b) => dist.get(a) - dist.get(b));
        const s = queue.shift();
        for (const [t, L] of s.adj) { const d = dist.get(s) + L; if (d < (dist.get(t) ?? Infinity)) { dist.set(t, d); queue.push(t); } }
      }
      return dist;
    };
    for (const s of samples) s.low = -Infinity;
    for (const m of mouths) {
      const dist = walk(nodeSample[m.id]);
      for (const [s, d] of dist) s.low = Math.max(s.low, m.y - CAVE.grade * 0.92 * d);
    }
    // 床の高さ：「岩の厚みの許す高さ」と「目安（口へ届く高さまで上げた物）」の低い方から始めて、
    // 隣との高さの差が勾配をこえる所を下げていく（口の床は動かさない）
    for (const s of samples) if (!s.fixed) s.y = Math.min(s.lim, Math.max(s.tgt, s.low));
    for (let it = 0; it < 600; it++) {
      let moved = false;
      for (const s of samples) {
        if (s.fixed) continue;
        for (const [t, L] of s.adj) if (s.y > t.y + CAVE.grade * L + 1e-4) { s.y = t.y + CAVE.grade * L; moved = true; }
      }
      if (!moved) break;
    }
    // 口からの道のり（暗さに使う）
    for (const s of samples) s.dist = Infinity;
    for (const m of mouths) for (const [s, d] of walk(nodeSample[m.id])) s.dist = Math.min(s.dist, d);
    baked = bake();
    // 天坑の高さ：地面の穴のふち（穴の半径の所の地面のならし）と、縦穴の下の端（その半径の所の天井のならし）
    {
      let t = 0, c = 0;
      for (let a = 0; a < 16; a++) {
        const an = (a / 16) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), w = skyWarp(an);
        t += ground(SKY.x + ca * SKY.r * w, SKY.z + sa * SKY.r * w);
        c += at(SKY.x + ca * SKY.low * w, SKY.z + sa * SKY.low * w)?.ceil ?? -10;
      }
      sky.top = t / 16; sky.ceil = c / 16;
    }
    // 教会の下の間の床と天井（縦穴の真下）
    { const q = at(CRYPT.x, CRYPT.z); if (q) { crypt.floor = q.floor; crypt.ceil = q.ceil; } }
    return api;
  }

  // ---- 4. 形を升目に焼く：壁からの距離 D（中は負）・床 F・天井 C・口からの道のり S・屋根の無さ O・壁の高さ W ----
  function bake() {
    const G = CAVE.cell;
    // 部品：通り道の区切り（両端の半径・床・天井）と、広間（円）と、切り通し（屋根なし）
    const segs = [];
    const seen = new Set();
    for (const s of samples) for (const [t] of s.adj) {
      const key = samples.indexOf(s) < samples.indexOf(t) ? `${samples.indexOf(s)}_${samples.indexOf(t)}` : `${samples.indexOf(t)}_${samples.indexOf(s)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      segs.push({ ax: s.x, az: s.z, bx: t.x, bz: t.z, ra: s.hw, rb: t.hw, ya: s.y, yb: t.y, ha: s.h, hb: t.h, da: s.dist, db: t.dist, open: 0 });
    }
    // 広間：床は平らな円にしない。広間の中を通る通り道の区切り（と真ん中）の床の高さを、近い物ほど強く混ぜた高さにする
    // （利用者の指示 2026-11-16：洞窟内に登れない坂がある。前は、広間の床＝真ん中の高さの平らな円で、通り道が広間に入るふちで
    //   床が 2〜3 m 一気に変わり、最大 48 度の坂になっていた）
    for (const s of samples) {
      if (!s.room) continue;
      const mem = samples.filter((t) => !t.fixed && Math.hypot(t.x - s.x, t.z - s.z) < s.room.r + 2.5);
      const floorAt = (x, z) => {
        let a = 0, w = 0;
        for (const t of mem) { const q = 1 / ((t.x - x) ** 2 + (t.z - z) ** 2 + 6); a += t.y * q; w += q; }
        return w > 0 ? a / w : s.y;
      };
      segs.push({ ax: s.x, az: s.z, bx: s.x, bz: s.z, ra: s.room.r, rb: s.room.r, ya: s.y, yb: s.y, ha: s.room.h, hb: s.room.h, da: s.dist, db: s.dist, open: 0, room: true, floorAt });
    }
    for (const m of mouths) segs.push({ ax: m.from[0], az: m.from[1], bx: m.x, bz: m.z, ra: m.hw + 0.4, rb: m.hw, ya: m.yFrom, yb: m.y, ha: 30, hb: 30, da: 0, db: 0, open: 1 });
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const g of segs) { const r = Math.max(g.ra, g.rb) + 4; x0 = Math.min(x0, g.ax - r, g.bx - r); x1 = Math.max(x1, g.ax + r, g.bx + r); z0 = Math.min(z0, g.az - r, g.bz - r); z1 = Math.max(z1, g.az + r, g.bz + r); }
    x0 = Math.floor(x0 / G) * G; z0 = Math.floor(z0 / G) * G;
    const nx = Math.ceil((x1 - x0) / G) + 1, nz = Math.ceil((z1 - z0) / G) + 1;
    // 近くの部品を引く升目（8 m）
    const BC = 8, bx = Math.ceil((x1 - x0) / BC) + 1, bz = Math.ceil((z1 - z0) / BC) + 1;
    const bins = Array.from({ length: bx * bz }, () => []);
    segs.forEach((g, i) => {
      const r = Math.max(g.ra, g.rb) + 3.5;
      for (let gx = Math.max(0, Math.floor((Math.min(g.ax, g.bx) - r - x0) / BC)); gx <= Math.min(bx - 1, Math.floor((Math.max(g.ax, g.bx) + r - x0) / BC)); gx++) {
        for (let gz = Math.max(0, Math.floor((Math.min(g.az, g.bz) - r - z0) / BC)); gz <= Math.min(bz - 1, Math.floor((Math.max(g.az, g.bz) + r - z0) / BC)); gz++) bins[gz * bx + gx].push(i);
      }
    });
    const N = nx * nz;
    const D = new Float32Array(N).fill(9), F = new Float32Array(N), C = new Float32Array(N), S = new Float32Array(N), O = new Float32Array(N), W = new Float32Array(N);
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      const x = x0 + ix * G, z = z0 + iz * G;
      const list = bins[Math.min(bz - 1, Math.floor((z - z0) / BC)) * bx + Math.min(bx - 1, Math.floor((x - x0) / BC))];
      if (!list.length) continue;
      // 口の面より前（切り通しの中）か：そこは屋根が無く、床は切り通しの床（world/landform.js が掘る高さと同じ）。
      // 口の面より奥では、切り通しの部品は床・天井に混ぜない（口の面で、床が切り通しの床とぴったりつながる）
      const cutM = inCut(x, z), frontOf = cutM ? [cutM, frame(cutM, x, z)[0]] : null;
      let d = 9, wSum = 0, f = 0, hd = 0, hw = 0, sd = 0, od = 0, rr = 0;
      for (const i of list) {
        const g = segs[i], dx = g.bx - g.ax, dz = g.bz - g.az, L2 = dx * dx + dz * dz;
        const t = L2 > 0 ? Math.min(1, Math.max(0, ((x - g.ax) * dx + (z - g.az) * dz) / L2)) : 0;
        const r = lerp(g.ra, g.rb, t), e = Math.hypot(g.ax + dx * t - x, g.az + dz * t - z) - r;
        if (e > 3) continue;
        if (e < d) d = e;
        // 床・天井は、近い部品ほど強く混ぜる（中は 1、壁の外 2.5 m で 0）
        if (g.open) continue;   // 切り通しは、壁からの距離だけに使う
        const w = smooth(2.5, -0.6, e) ** 2 * (g.room ? 3 : 1) + 1e-6;
        wSum += w; f += (g.floorAt ? g.floorAt(x, z) : lerp(g.ya, g.yb, t)) * w; sd += lerp(g.da, g.db, t) * w; rr += r * w;
        hd += lerp(g.ha, g.hb, t) * w; hw += w;
      }
      if (d > 2.9) continue;
      if (frontOf) {
        const [m, fs] = frontOf;
        f = lerp(m.yFrom, m.y, Math.min(1, Math.max(0, (fs + m.len) / m.len)));
        od = 1; sd = 0; rr = m.hw; hd = hw > 0 ? hd / hw : m.h;
      } else {
        if (wSum <= 0) continue;
        f /= wSum; sd /= wSum; rr /= wSum; hd /= hw;
      }
      // 壁のでこぼこ：広い所ほど大きく（通り道は ±0.3 m、広間は ±1.3 m）
      const amp = 0.3 + Math.min(1, Math.max(0, (rr - 2) / 8)) * 1.0;
      d += (fbm(x * 0.21, z * 0.21, seed + 901) - 0.5) * 2 * amp * (1 - od);
      // 岩の柱（大空洞）：柱の中は壁
      for (const p of PILLARS) d = Math.max(d, p.r * (0.85 + 0.3 * fbm(x * 0.5, z * 0.5, seed + 905)) - Math.hypot(x - p.x, z - p.z));
      const k = iz * nx + ix;
      if (!frontOf && wSum <= 0) continue;
      D[k] = d;
      // 床：広間はすり鉢に少しくぼませ、細かいでこぼこを足す
      const fl = f - Math.min(0.9, Math.max(0, rr - 5) * 0.06) * smooth(0, rr * 0.8, -d) + (fbm(x * 0.33, z * 0.33, seed + 907) - 0.5) * 0.25 * (1 - od);
      F[k] = fl;
      // 天井：壁の所は wallH、中へ入るほど高く（広間は壁から 6 m で一番高い）。でこぼこを足す
      const wallH = Math.min(CAVE.wallH, hd * 0.62);
      const u = Math.min(1, Math.max(0, -d / Math.min(6, Math.max(1.2, rr))));
      const dome = Math.sqrt(1 - (1 - u) * (1 - u));
      C[k] = fl + wallH + (hd - wallH) * dome * (0.86 + 0.28 * fbm(x * 0.16, z * 0.16, seed + 909));
      S[k] = sd; O[k] = od; W[k] = wallH;
    }
    // 天坑の下：地底湖（床をすり鉢にくぼませる。2026-12-21 に池を湖に広げた）と、穴のまわりの天井（穴へ向かって持ち上げ、縦穴の壁と丸くつなぐ）。
    // 天井は床から決めたので、床をくぼませるのは天井を決めた後（湖の所の天井まで下がらないように）
    {
      const R = LAKE.r * 1.25 + 4;
      const ix0 = Math.max(0, Math.floor((LAKE.x - R - x0) / G)), ix1 = Math.min(nx - 1, Math.ceil((LAKE.x + R - x0) / G));
      const iz0 = Math.max(0, Math.floor((LAKE.z - R - z0) / G)), iz1 = Math.min(nz - 1, Math.ceil((LAKE.z + R - z0) / G));
      let a = 0, n = 0;
      for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
        const k = iz * nx + ix;
        if (D[k] < 0 && lakeN(x0 + ix * G, z0 + iz * G) < LAKE.r) { a += F[k]; n++; }
      }
      // 水面：湖のあたりの床の高さのならしより少し下（岸の線は、床のでこぼこに沿ってくねる）
      sky.surface = (n ? a / n : -20) - 0.22;
      for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
        const k = iz * nx + ix, x = x0 + ix * G, z = z0 + iz * G, ds = Math.hypot(x - SKY.x, z - SKY.z);
        if (D[k] > 2.9) continue;
        const dn = ds / skyWarp(Math.atan2(z - SKY.z, x - SKY.x));   // 穴の形にならした距離
        C[k] += SKY.lift * (1 - smooth(SKY.low, SKY.low + 3.6, dn));
        const ln = lakeN(x, z);
        // 湖のまわり（岸の外）は、床を水面より 0.15 m 以上に上げる（水面とほとんど同じ高さの平らな床が広がると、水がまだらに透けて見えた。2026-12-21 に撮って直した）
        if (ln >= LAKE.r && ln < LAKE.r * 1.25 + 1.5) F[k] = Math.max(F[k], sky.surface + 0.15 + 0.2 * smooth(LAKE.r, LAKE.r * 1.25 + 1.5, ln));
        if (ln < LAKE.r) {
          // 湖の底：真ん中の広い所は深く、岸の 6〜7 m でなだらかに浅く（泳ぐ所から歩いて上がれる）
          let bowl = sky.surface + 0.3 - (LAKE.depth + 0.3) * (1 - smooth(LAKE.r * 0.45, LAKE.r, ln)) + (fbm(x * 0.4, z * 0.4, seed + 913) - 0.5) * 0.35;
          // 壁ぎわは浜を残す（壁から 1.6 m は乾いた床。湖を歩いて一周できる）
          bowl = lerp(bowl, sky.surface + 0.35, smooth(-4.6, -1.6, D[k]));
          // 底の形は湖の形で決める（元の床に合わせると、水面すれすれの床がまだらに残る）。岸の近くは、元の床が高ければそれを残す
          F[k] = lerp(bowl, Math.max(F[k], bowl), smooth(LAKE.r * 0.9, LAKE.r, ln));
        }
        // 天坑の真下はいつも深い（落ちてきた人が水に落ちる。前の池と同じ深さ）
        if (ds < SKY.pond + 2) F[k] = Math.min(F[k], sky.surface + 0.3 - (SKY.depth + 0.3) * (1 - smooth(SKY.r * 1.25 + 0.6, SKY.pond + 2, ds)));
      }
    }
    // 地下の川（2026-12-21）：通り道 RIVER.passage の床に溝を掘る。上の端（東の間）から湖へ、水面は下るだけ（上り坂の所は溝を深く）
    // ⑩（2026-12-21）：上の端を冥瀑の滝壺にした（RIVER.chain の通り道を順につなぐ。滝壺 → 東の行き止まりの間 → 東の間 → 大空洞）。
    // 東の間から下は前と同じ水面（東の間の床が前の川の始まりなので、上から来る水面はそこで前の水面に下りる）
    const RV = new Float32Array(nx * nz).fill(NaN);
    const riverPts = [];
    {
      const list = [];
      const add = (q) => { if (list[list.length - 1] !== q) list.push(q); };
      if (nodeSample.WF) add({ x: FALL.x, z: FALL.z, hw: FALL.pool, pool: true });   // 滝壺の真ん中から
      for (const [id, dir] of RIVER.chain) {
        const pas = passages.find((q) => q.id === id);
        if (pas) for (const q of dir === 'rev' ? [...pas.samples].reverse() : pas.samples) add(q);
      }
      let sfc = Infinity;
      for (const q of list) {
        if (lakeN(q.x, q.z) < LAKE.r * 0.95) break;   // 湖に入ったら終わり
        const k = Math.round((q.z - z0) / G) * nx + Math.round((q.x - x0) / G);
        const fl = F[k] ?? q.y;
        sfc = Math.min(sfc, fl - 0.35);   // 水面はまわりの床より 0.35 m 下（床のでこぼこで岸が水に沈まないように）
        // 湖の近くでは、湖の水面へ寄せる（最後は小さな早瀬で湖へ）
        const toLake = 1 - smooth(LAKE.r * 1.0, LAKE.r * 1.6, lakeN(q.x, q.z));
        const y = Math.max(sky.surface, sfc + (sky.surface + 0.12 - sfc) * toLake * 0.6);
        const rw = Math.min(RIVER.w[2], Math.max(RIVER.w[1], q.hw * RIVER.w[0]));
        riverPts.push({ x: q.x, z: q.z, y: Math.min(y, riverPts.length ? riverPts[riverPts.length - 1].y : y), rw });   // 水面は下るだけ
      }
      // 冥瀑の滝壺：滝の下をすり鉢にくぼませ、水面は川の始まりの高さ（岸のでこぼこで形がゆがむ）
      if (riverPts.length && nodeSample.WF) {
        const sf = riverPts[0].y, R = FALL.pool + 1.2;
        fallInfo.surface = sf;
        for (let iz = Math.max(0, Math.floor((FALL.z - R - z0) / G)); iz <= Math.min(nz - 1, Math.ceil((FALL.z + R - z0) / G)); iz++) {
          for (let ix = Math.max(0, Math.floor((FALL.x - R - x0) / G)); ix <= Math.min(nx - 1, Math.ceil((FALL.x + R - x0) / G)); ix++) {
            const k = iz * nx + ix, x = x0 + ix * G, z = z0 + iz * G;
            if (D[k] > 0.3) continue;
            const a = Math.atan2(z - FALL.z, x - FALL.x), r = FALL.pool * (0.86 + 0.28 * fbm(Math.cos(a) * 1.7 + 9, Math.sin(a) * 1.7, seed + 921));
            const e = Math.hypot(x - FALL.x, z - FALL.z) / r;
            if (e > 1.25) continue;
            // 底：真ん中ほど深い。ふちは水面の 0.5 m 上まで（それより高い床は削る＝滝壺のまわりの岸）
            const bed = e < 1 ? sf - 0.05 - FALL.depth * (1 - smooth(0.25, 1, e)) + (fbm(x * 0.8, z * 0.8, seed + 923) - 0.5) * 0.12 : sf - 0.05 + 0.55 * smooth(1, 1.25, e);
            F[k] = Math.min(F[k], bed);
            if (e < 1.08 && (isNaN(RV[k]) || sf < RV[k])) RV[k] = sf;
          }
        }
        // 滝の上：天井を細い裂け目の形に持ち上げる（湖の底の裂け目から落ちる水が、暗い割れ目から出てくるように）。上の湖の底までは届かない
        for (let iz = Math.max(0, Math.floor((FALL.z - 4 - z0) / G)); iz <= Math.min(nz - 1, Math.ceil((FALL.z + 4 - z0) / G)); iz++) {
          for (let ix = Math.max(0, Math.floor((FALL.x - 4 - x0) / G)); ix <= Math.min(nx - 1, Math.ceil((FALL.x + 4 - x0) / G)); ix++) {
            const k = iz * nx + ix, x = x0 + ix * G, z = z0 + iz * G;
            if (D[k] > 0.3) continue;
            const along = Math.abs((x - FALL.x) * FALL.dir[0] + (z - FALL.z) * FALL.dir[1]), across = Math.abs((x - FALL.x) * FALL.dir[1] - (z - FALL.z) * FALL.dir[0]);
            C[k] += FALL.lift * (1 - smooth(FALL.w * 0.5, FALL.w * 0.5 + 1.6, along)) * (1 - smooth(0.6, 2.2, across));
          }
        }
        { const q = Math.round((FALL.z - z0) / G) * nx + Math.round((FALL.x - x0) / G); fallInfo.top = C[q]; fallInfo.ceil = C[q] - FALL.lift; }
      }
      // 溝：川の線からの横の距離で、真ん中ほど深く。岸は rw の外 0.8 m でなだらかに床へ
      for (let i = 0; i + 1 < riverPts.length; i++) {
        const A = riverPts[i], B = riverPts[i + 1], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1;
        const rr = Math.max(A.rw, B.rw) + 1.2;
        const jx0 = Math.max(0, Math.floor((Math.min(A.x, B.x) - rr - x0) / G)), jx1 = Math.min(nx - 1, Math.ceil((Math.max(A.x, B.x) + rr - x0) / G));
        const jz0 = Math.max(0, Math.floor((Math.min(A.z, B.z) - rr - z0) / G)), jz1 = Math.min(nz - 1, Math.ceil((Math.max(A.z, B.z) + rr - z0) / G));
        for (let iz = jz0; iz <= jz1; iz++) for (let ix = jx0; ix <= jx1; ix++) {
          const k = iz * nx + ix;
          if (D[k] > 0.3) continue;
          const x = x0 + ix * G, z = z0 + iz * G, t = Math.min(1, Math.max(0, ((x - A.x) * dx + (z - A.z) * dz) / L2));
          const e = Math.hypot(A.x + dx * t - x, A.z + dz * t - z), rw = lerp(A.rw, B.rw, t), y = lerp(A.y, B.y, t);
          const W2 = rw + 0.8;
          if (e > W2) continue;
          // 川床：真ん中ほど深い。岸：水際から 0.8 m で水面の 0.6 m 上まで（それより高い床＝上り坂の所は、ここまで削る）
          const bed = e < rw ? y - 0.03 - RIVER.depth * (1 - (e / rw) ** 2) + (fbm(x * 0.7, z * 0.7, seed + 917) - 0.5) * 0.08 : y - 0.03 + 0.63 * smooth(rw, W2, e);
          F[k] = Math.min(F[k], bed);
          if (e < rw + 0.5 && (isNaN(RV[k]) || y < RV[k])) RV[k] = y;
        }
      }
    }
    return { G, x0, z0, nx, nz, D, F, C, S, O, W, RV, riverPts };
  }
  // 天坑の高さ（settle が決める）：top 地面の穴のふちの高さ、ceil 縦穴の下の端（天井）の高さ、surface 池の水面
  const sky = { ...SKY, top: 0, ceil: -10, surface: -20 };
  // 冥瀑の滝（bake が決める）：surface 滝壺の水面、top 裂け目の上の端（水が出てくる所）、ceil 裂け目のまわりの天井
  const fallInfo = { ...FALL, surface: null, top: null, ceil: null };
  /** 天坑の真ん中からの距離 */
  const skyDist = (x, z) => Math.hypot(x - SKY.x, z - SKY.z);
  /** 天坑の穴の形にならした距離（穴のゆがみで割る。SKY の r・lip・low と比べる） */
  const skyN = (x, z) => skyDist(x, z) / skyWarp(Math.atan2(z - SKY.z, x - SKY.x));
  /** 地底湖の岸の形にならした距離（LAKE.r と比べる） */
  const lakeN = (x, z) => Math.hypot(x - LAKE.x, z - LAKE.z) / lakeWarp(Math.atan2(z - LAKE.z, x - LAKE.x));
  /** 縦穴の、高さ y での半径（下ほど広い。地面のふちより上・天井より下は穴の半径） */
  const shaftR = (y) => lerp(SKY.low, SKY.r, smooth(sky.ceil, sky.top - SKY.lip * 0.6, y));
  // 教会の隠し扉の縦穴（CRYPT）：教会の向きの座標（真ん中から。lx 横・lz 前）と、地面の網を抜く・作り直す半径
  //   縦穴（1.2 m 四方）は地面の網の升（2.6 m）より小さいので、真ん中から 2.7 m の中に角がある升を抜く（縦穴に掛かる升は必ず抜ける）。
  //   抜いた升は真ん中から 6.4 m まで広がるので、細かい地面は 7.4 m まで作る（world/crypt.js）
  const cryptA = (CRYPT.yaw * Math.PI) / 180, cryptR = [Math.cos(cryptA), -Math.sin(cryptA)], cryptF = [Math.sin(cryptA), Math.cos(cryptA)];
  const cryptLocal = (x, z) => { const dx = x - CRYPT.x, dz = z - CRYPT.z; return [dx * cryptR[0] + dz * cryptR[1], dx * cryptF[0] + dz * cryptF[1]]; };
  const CRYPT_HOLE = 2.7, CRYPT_PATCH = 7.4;
  const crypt = { ...CRYPT, floor: -7, ceil: -4, top: null, hole: CRYPT_HOLE, patch: CRYPT_PATCH, r: cryptR, f: cryptF };
  /** 教会の縦穴の中か（教会の床より下。top は教会が決める＝world/church.js の setCryptTop。決まっていなければ縦穴は無い） */
  const inCryptShaft = (x, z, y, m = 0) => {
    if (crypt.top === null || y === null || y === undefined || y > crypt.top - 0.5 || y < crypt.floor - 2.5) return false;
    const [lx, lz] = cryptLocal(x, z);
    return Math.max(Math.abs(lx), Math.abs(lz)) < CRYPT.half - m;
  };
  // 天坑のまわりの地面：網を抜く半径（穴のふちの下りの外まで）と、細かい地面を作る半径（抜いた網の升の対角 3.7 m より外まで）
  const SKY_HOLE = (SKY.r + SKY.lip) * 1.18 + 0.4, SKY_PATCH = SKY_HOLE + 4.1;   // 1.18：穴のゆがみの一番大きい倍率
  /** 縦穴の中か（天井より上・地面より下の、穴の中） */
  const inShaft = (x, y, z, margin = 0) => y > sky.ceil - 0.6 && y < sky.top + 0.4 && skyN(x, z) < shaftR(y) - margin;

  /** 升目から読む（4 点の間をなめらかに）。洞窟から遠ければ null */
  const out = { d: 0, floor: 0, ceil: 0, dist: 0, open: 0 };
  /**
   * 口のまわりに置く岩（森の小物の岩の模型。world/props.js が置く）。2026-11-21：利用者の指摘「入り口が平ら」。
   * 平らな岩の面と、つるっとした盛り土を隠し、自然な岩場の口にする：
   *   ・口の両脇に縦に起こした大岩（崖の一部）と、その外の大岩
   *   ・口の上（岩山の上、口の面のすぐ後ろ）に、口へかぶさる大岩（ひさし）
   *   ・切り通しの壁ぎわの岩と、壁ぎわに落ちた小さな岩（通り道は空ける）
   * 返す形：{ id, x, z, scale, yaw, pitch, roll, sink（高さに対する埋める割合）, r（当たり判定の半径。0 は無し）, vi（模型の型の番号） }
   */
  function mouthRocks() {
    const out = [];
    mouths.forEach((m, mi) => {
      const rnd = createRandom(seed + 9100 + mi * 131);
      const r = () => rnd.next();
      const faceYaw = (Math.atan2(-m.in[0], -m.in[1]) * 180) / Math.PI;   // 外を向く向き
      const put = (id, s, l, scale, o = {}) => {
        const x = m.x + m.in[0] * s + m.in[1] * l, z = m.z + m.in[1] * s - m.in[0] * l;
        out.push({ id, x, z, scale, yaw: faceYaw + (o.yaw ?? (r() - 0.5) * 50), pitch: o.pitch ?? (r() - 0.5) * 24, roll: o.roll ?? (r() - 0.5) * 24,
          sink: o.sink ?? 0.3, r: o.r ?? 0, vi: Math.floor(r() * 8) });
      };
      for (const sd of [-1, 1]) {
        // 口の両脇：縦に起こした大岩（長い向きを上へ）。内側の端が通り道の外に来るように
        put('rock_large', -1.0 + r() * 0.5, sd * (m.hw + 3.6 + r() * 0.5), 2.8 + r() * 0.6, { yaw: (r() - 0.5) * 16, pitch: 68 + r() * 16, roll: sd * (4 + r() * 8), sink: 0.22, r: 2.2 });
        // その外：斜めに寄りかかる大岩
        put('rock_large', -3.0 - r() * 2.0, sd * (m.hw + 6.2 + r() * 1.2), 2.2 + r() * 0.6, { pitch: 25 + r() * 25, sink: 0.3, r: 2.0 });
        // 切り通しの壁ぎわ（坂の上）
        for (const t of [0.35, 0.72]) put('rock_medium', -m.len * t - r() * 1.5, sd * (m.hw + 2.3 + r() * 1.2), 1.3 + r() * 0.6, { sink: 0.35, r: 0.8 });
        // 壁ぎわに落ちた小さな岩（通り道の端。真ん中は空ける）
        put('rock_medium', -1.8 - r() * Math.max(1, m.len - 3), sd * (m.hw - 0.1 + r() * 0.3), 0.55 + r() * 0.3, { sink: 0.28, r: 0.45 });
      }
      // 口の上：岩山の上から、口の前へかぶさる大岩 3 つ（ひさし。下の通り道より十分高い）。崖の口は置かない（急な崖に浮いて見えた）
      if (!m.cliff) for (const k of [-1, 0, 1]) put('rock_large', 1.5 + r() * 1.4, k * m.hw * 0.8 + (r() - 0.5) * 1.2, 2.4 + r() * 0.6, { pitch: (r() - 0.5) * 20, roll: (r() - 0.5) * 20, sink: 0.38, r: 1.4 });
    });
    return out;
  }

  /**
   * 天坑のふちに置く岩（world/props.js が置く。形は mouthRocks と同じ）：ふちから穴へ張り出す大岩（間は通れるように空ける）と、
   * その外に散らばる岩。穴のふちが、地面を丸く切り抜いただけに見えないように
   */
  function skyRocks() {
    const out = [], rnd = createRandom(seed + 9400), r = () => rnd.next();
    const put = (id, a, d, scale, o = {}) => {
      const x = SKY.x + Math.cos(a) * d, z = SKY.z + Math.sin(a) * d;
      out.push({ id, x, z, scale, yaw: o.yaw ?? r() * 360, pitch: o.pitch ?? (r() - 0.5) * 30, roll: o.roll ?? (r() - 0.5) * 30, sink: o.sink ?? 0.32, r: o.r ?? 0, vi: Math.floor(r() * 8) });
    };
    // ふちの大岩 3 つ：ふちの下りのすぐ外に、半分埋めて穴の方へ傾ける（縦穴の中へは出さない。前は縦穴の壁から突き出て、下から黒い塊に見えた）。
    // 大きすぎると、近づいても岩で穴が見えない（2026-11-22 に撮って小さくした）。間は 4 m 以上空く
    for (let k = 0; k < 3; k++) {
      const a = ((k + 0.15 + r() * 0.5) / 3) * Math.PI * 2, w = skyWarp(a);
      put('rock_large', a, (SKY.r + SKY.lip) * w + 1.1 + r() * 0.5, 0.85 + r() * 0.3, { pitch: 8 + r() * 10, yaw: (a * 180) / Math.PI + 90 + (r() - 0.5) * 40, sink: 0.45, r: 0.8 });
    }
    // 外に散らばる小さめの岩
    for (let k = 0; k < 5; k++) { const a = r() * Math.PI * 2; put('rock_medium', a, (SKY.r + SKY.lip) * skyWarp(a) + 1.0 + r() * 3.2, 0.5 + r() * 0.5, { r: 0.4 }); }
    return out;
  }

  function at(x, z) {
    const b = baked;
    const fx = (x - b.x0) / b.G, fz = (z - b.z0) / b.G, ix = Math.floor(fx), iz = Math.floor(fz);
    if (ix < 0 || iz < 0 || ix >= b.nx - 1 || iz >= b.nz - 1) return null;
    const k = iz * b.nx + ix, k2 = k + b.nx;
    const d00 = b.D[k], d10 = b.D[k + 1], d01 = b.D[k2], d11 = b.D[k2 + 1];
    if (d00 > 2.9 && d10 > 2.9 && d01 > 2.9 && d11 > 2.9) return null;
    const tx = fx - ix, tz = fz - iz;
    const mix = (A) => {
      // 形の無い点（遠い点）は混ぜない
      let s = 0, w = 0;
      if (d00 <= 2.9) { const q = (1 - tx) * (1 - tz); s += A[k] * q; w += q; }
      if (d10 <= 2.9) { const q = tx * (1 - tz); s += A[k + 1] * q; w += q; }
      if (d01 <= 2.9) { const q = (1 - tx) * tz; s += A[k2] * q; w += q; }
      if (d11 <= 2.9) { const q = tx * tz; s += A[k2 + 1] * q; w += q; }
      return w > 0 ? s / w : 0;
    };
    out.d = (d00 * (1 - tx) + d10 * tx) * (1 - tz) + (d01 * (1 - tx) + d11 * tx) * tz;
    out.floor = mix(b.F); out.ceil = mix(b.C); out.dist = mix(b.S); out.open = mix(b.O);
    return out;
  }

  /** 口の面より前の、切り通しの中か（その口を返す。違えば null）。ここは屋根が無く、床は掘った地面 */
  const inCut = (x, z) => {
    for (const m of mouths) { const [s, l] = frame(m, x, z); if (s < 0 && s > -m.len - 4 && Math.abs(l) < m.hw + 4.5) return m; }
    return null;
  };
  /** 口の面より奥か（その口の通り道の幅の中で）。口の外（切り通し）は false */
  const behindMouth = (x, z) => {
    for (const m of mouths) {
      const [s, l] = frame(m, x, z);
      if (s < 0 && s > -m.len - 6 && Math.abs(l) < m.hw + 6) return false;
    }
    return true;
  };

  // 地底湖の岸の輪（2026-12-21。bot の道順だけに使う）：大空洞の真ん中は湖になったので、通り道どうしを岸に沿ってつなぐ。
  // 深い水の点（wetAt）は道順で 8 倍の長さに数える（泳いで渡るのは、ほかに道が無い時だけ）
  const wetMemo = new Map();
  const wetAt = (q) => {
    let v = wetMemo.get(q);
    if (v === undefined) { const w = api.pondAt(q.x, q.z); v = !!w && w.depth > 1.0; wetMemo.set(q, v); }
    return v;
  };
  const extraLinks = new Map();
  const linksOf = (q) => { const e = extraLinks.get(q); return e ? (q.adj ? q.adj.concat(e) : e) : q.adj || []; };
  const addLink = (a, b) => { const L = Math.hypot(a.x - b.x, a.z - b.z); for (const [p, o] of [[a, b], [b, a]]) { if (!extraLinks.has(p)) extraLinks.set(p, []); extraLinks.get(p).push([o, L]); } };
  /** 2 点の間が、壁にも深い水にもかからずに歩けるか（4 か所を見る） */
  const walkable = (a, b) => {
    for (let i = 1; i <= 4; i++) {
      const t = i / 5, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, q = at(x, z);
      if (!q || q.d > -0.5) return false;
      const w = api.pondAt(x, z); if (w && w.depth > 1.0) return false;
    }
    return true;
  };
  // 通り道の点のつながりの組（嶽窟は地下の洞窟とつながっていない）。道順の行き先は、出発と同じ組の中から選ぶ
  let comps = null;
  const compOf = (q) => {
    if (!comps) {
      comps = new Map();
      let id = 0;
      for (const s0 of samples) {
        if (comps.has(s0)) continue;
        const stack = [s0];
        comps.set(s0, id);
        while (stack.length) { const q2 = stack.pop(); for (const [t] of q2.adj) if (!comps.has(t)) { comps.set(t, id); stack.push(t); } }
        id++;
      }
    }
    return comps.get(q) ?? comps.get(nodeSample.H);   // 岸の輪の点は大空洞の組
  };
  let shore = null;
  function shoreRing() {
    if (shore) return shore;
    const N = 64, ring = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      let r = 3, found = false;
      for (; r < 32; r += 0.4) if (!api.pondAt(LAKE.x + ca * r, LAKE.z + sa * r)) { found = true; break; }
      if (!found) { ring.push(null); continue; }
      // 岸から 0〜2.4 m の乾いた所で、壁からいちばん遠い所
      let best = null, bd = -0.55;
      for (let t = 0.2; t <= 2.4; t += 0.2) {
        const x = LAKE.x + ca * (r + t), z = LAKE.z + sa * (r + t), q = at(x, z);
        if (!q || api.pondAt(x, z)) continue;
        const d = at(x, z).d;
        if (d < bd) { bd = d; best = { x, z }; }
      }
      ring.push(best);
    }
    const nodes = ring.filter(Boolean);
    for (let i = 0; i < N; i++) {
      const a = ring[i], b = ring[(i + 1) % N];
      if (a && b && Math.hypot(a.x - b.x, a.z - b.z) < 4.5 && walkable(a, b)) addLink(a, b);
    }
    // 岸の近くの乾いた通り道の点を、いちばん近い岸の点とつなぐ
    for (const s of samples) {
      if (wetAt(s) || Math.hypot(s.x - LAKE.x, s.z - LAKE.z) > LAKE.r * 1.3 + 10) continue;
      let b = null, bd = 6;
      for (const n of nodes) { const d = Math.hypot(n.x - s.x, n.z - s.z); if (d < bd) { bd = d; b = n; } }
      if (b && walkable(s, b)) addLink(s, b);
    }
    shore = { nodes };
    return shore;
  }

  const api = {
    CAVE, mouths, passages, samples, pillars: PILLARS, hill, carve, settle, at, frame, mouthRocks, skyRocks,
    get baked() { return baked; },
    /** 洞窟の空いた所（屋根の下）の中か。(x, y, z)。bot の目・矢・カメラが使う */
    voidAt(x, y, z) {
      if (inShaft(x, y, z)) return true;   // 天坑の縦穴（地面の穴から大空洞まで、空いている）
      const q = at(x, z);
      if (!q || q.d > 0 || inCut(x, z)) return false;
      return y > q.floor - 0.4 && y < q.ceil;
    },
    /**
     * 洞窟の中にいるか（0〜1）。暗さ・音のこもり・足もとの床に使う。屋根のある所で、天井より下にいるとき
     * y を渡さなければ、地図の上の位置だけで見る
     */
    inside(x, z, y = null) {
      const q = at(x, z);
      if (!q || q.d > 0.6) return 0;
      if (y !== null && (y > q.ceil + 0.4 || y < q.floor - 2)) return 0;
      return (1 - Math.min(1, q.open * 1.6)) * smooth(0.6, -0.4, q.d);
    },
    /** 足もとの床（洞窟の中にいる人だけ）：{ floor, ceil } か null。world/floors.js が使う */
    layer(x, z, y) {
      if (y === null || y === undefined) return null;
      const q = at(x, z);
      if (!q || q.d > 0.9) return null;
      // 天坑の穴の上（地面の穴のふちより内）と縦穴の中：足もとは下の大空洞の床（池の底）。そこへ落ちる（game/fall.js）
      if (skyN(x, z) < SKY.r - 0.05 && y < sky.top + 1.5 && y > q.floor - 2.5) return q;
      // 教会の隠し扉の縦穴の中（梯子から手を離した人など）：足もとは下の間の床
      if (inCryptShaft(x, z, y)) return q;
      if (y > q.ceil + 0.3 || y < q.floor - 2.5) return null;
      if (inCut(x, z)) return null;   // 口の面より前は、掘った地面の上（口の面で、同じ高さにつながる）
      return q;
    },
    /**
     * 壁：洞窟の中にいる人（足の高さ y）を、壁から radius だけ離れた所へ押し戻す。world/obstacles.js の「場」として登録する。
     * 切り通しの外の端のあたり（屋根が無く、地面とつながる所）は押さない
     */
    resolve(p, radius) {
      if (p.y === undefined || p.y === null) return;
      // 天坑：縦穴の中を落ちている人は、縦穴の壁の内に留める。bot は穴へ入らない（ふちの外へ押し戻す。人は落ちられる）
      // （距離は穴の形にならした物。同じ向きのまま、ならした距離が lim になる所へ動かす）
      const ds = skyN(p.x, p.z);
      if (ds < SKY.r + SKY.lip + 1.6) {
        if (p.y < sky.top - SKY.dip - 0.4 && p.y > sky.ceil - 0.3) {
          const lim = SKY.r - radius - 0.1;
          if (ds > lim) { p.x = SKY.x + ((p.x - SKY.x) * lim) / ds; p.z = SKY.z + ((p.z - SKY.z) * lim) / ds; }
          return;
        }
        if (p.isPlayer === false && p.y > sky.top - SKY.dip - 0.4) {
          const lim = SKY.r + SKY.lip + 0.3 + radius;
          if (ds < lim) {
            if (ds < 1e-3) { p.x = SKY.x + lim; return; }
            p.x = SKY.x + ((p.x - SKY.x) * lim) / ds; p.z = SKY.z + ((p.z - SKY.z) * lim) / ds;
          }
          return;
        }
      }
      const q = at(p.x, p.z);
      if (!q || q.d > 1.2 || q.d < -radius - 0.4) return;
      if (p.y > q.ceil + 0.3 || p.y < q.floor - 2.5) return;
      const lim = -radius - 0.08, d = q.d;
      if (d <= lim) return;
      // 切り通し：外の端の 5 m は壁にしない（地面とつながっている）
      if (q.open > 0.5) {
        for (const m of mouths) { const [s, l] = frame(m, p.x, p.z); if (s < -m.len + 5 && s > -m.len - 6 && Math.abs(l) < m.hw + 6) return; }
      }
      // 壁の向き（距離が増える向き）へ、足りない分だけ戻す
      const e = 0.3;
      const gx = (at(p.x + e, p.z)?.d ?? d) - (at(p.x - e, p.z)?.d ?? d), gz = (at(p.x, p.z + e)?.d ?? d) - (at(p.x, p.z - e)?.d ?? d);
      const gl = Math.hypot(gx, gz);
      if (gl < 1e-5) return;
      const push = Math.min(0.6, d - lim);
      p.x -= (gx / gl) * push; p.z -= (gz / gl) * push;
    },
    /** 地面を細かく作り直す所（口のまわり）の中か：{ mouth } か null。world/terrain.js が、ここは計算の高さを使う */
    patchAt(x, z) {
      if (skyDist(x, z) < SKY_PATCH) return sky;   // 天坑のまわり（world/cave.js が細かい地面を作る）
      if (Math.hypot(x - CRYPT.x, z - CRYPT.z) < CRYPT_PATCH) return crypt;   // 教会の隠し扉の縦穴のまわり（world/crypt.js が細かい地面を作る）
      for (const m of mouths) { const [s, l] = frame(m, x, z); if (s > -m.len - PATCH.front && s < PATCH.back && Math.abs(l) < m.hw + PATCH.side) return m; }
      return null;
    },
    /** 地面の網を抜く所（口の岩の面をまたぐ所と、切り通し）：網の升の四隅のどれかがここに入れば、その升は描かない */
    holeAt(x, z) {
      if (skyDist(x, z) < SKY_HOLE) return true;   // 天坑の穴とふち
      if (Math.hypot(x - CRYPT.x, z - CRYPT.z) < CRYPT_HOLE) return true;   // 教会の隠し扉の縦穴
      for (const m of mouths) {
        const [s, l] = frame(m, x, z);
        if (s > -m.len - 0.5 && s < 2.7 && Math.abs(l) < m.hw + 4.5) return true;
        if (Math.abs(s) < 2.7 && Math.abs(l) < m.hw + 7.8) return true;
      }
      return false;
    },
    /** 木・草・小物を置かない所（0〜1）：口のまわりの作り直す地面と、その外 3 m */
    area(x, z) {
      let a = 0;
      for (const m of mouths) {
        const [s, l] = frame(m, x, z);
        const ds = Math.max(-m.len - PATCH.front - s, s - PATCH.back, 0), dl = Math.max(Math.abs(l) - (m.hw + 9), 0);
        a = Math.max(a, 1 - smooth(0, 3, Math.hypot(ds, dl)));
      }
      return a;
    },
    behindMouth,
    /** 天坑：{ x, z, r（地面の穴の半径）, low（天井の穴の半径）, lip, dip, pond（池の半径）, top（ふちの地面）, ceil（天井の穴）, surface（池の水面）, hole, patch, name } */
    get sky() { return { ...sky, hole: SKY_HOLE, patch: SKY_PATCH }; },
    /**
     * 教会の隠し扉の縦穴：{ x, z, yaw, half（四角の半分の幅）, floor・ceil（下の間の床と天井）, hole・patch（地面の網を抜く・作り直す半径）,
     *   r・f（教会の横と前の向き）}。world/crypt.js・world/cave.js が使う
     */
    get crypt() { return crypt; },
    /** 教会の縦穴の上の端（教会の床の高さ）を決める（world/church.js。隠し扉を作ったときだけ） */
    setCryptTop(y) { crypt.top = y; },
    /** 教会の縦穴の中か（教会の床より下）。margin：壁から離す分 */
    inCryptShaft,
    /** 教会の隠し扉の縦穴の向きの座標（真ん中から [横, 前]） */
    cryptLocal,
    /** 天坑の縦穴の中か（落ちている人。三人称のカメラは、ここから出ない）。margin：壁から離す分 */
    inShaft,
    /** 天坑の下の池の水：{ surface（水面）, depth（深さ）} か、池でなければ null（world/terrain.js の waterAt が川と合わせる） */
    pondAt(x, z) {
      const q0 = lakeN(x, z) < LAKE.r * 1.25 + 0.6;
      let surface = q0 ? sky.surface : null;
      if (surface == null) {   // 地下の川
        const b = baked, ix = Math.round((x - b.x0) / b.G), iz = Math.round((z - b.z0) / b.G);
        if (ix < 0 || iz < 0 || ix >= b.nx || iz >= b.nz) return null;
        const r = b.RV[iz * b.nx + ix];
        if (isNaN(r)) return null;
        surface = r;
      }
      const q = at(x, z);
      if (!q) return null;
      const depth = surface - q.floor;
      return depth > 0 ? { surface, depth } : null;
    },
    /** 地底湖：{ x, z, r, depth, name, surface, radius(a)（向き a の岸までの半径の目安）} */
    get lake() { return { ...LAKE, surface: sky.surface, radius: (a) => LAKE.r * lakeWarp(a) }; },
    /** 地下の川の線：[{ x, z, y（水面）, rw（川幅の半分）}]（上の端から湖へ。上の端は冥瀑の滝壺の真ん中） */
    get river() { return baked?.riverPts || []; },
    /** 冥瀑の滝：{ x, z, w（幕の幅）, pool（滝壺の半径）, dir（幕の横の向き）, surface（滝壺の水面）, top（水が出てくる裂け目の上の端）, ceil（まわりの天井）, name } */
    get fall() { return fallInfo; },
    /** 名前の付いた点（部屋・口）の写し：{ x, z, r, h, y, name }。置き直した後の地図の座標。world/cave-works.js が部屋の真ん中を知るのに使う */
    node(id) { const n = NODES[id]; return n ? { ...n, ...(jitPos[id] ? { x: jitPos[id][0], z: jitPos[id][1] } : {}) } : null; },
    /** 天坑から入る空の光（0〜1）：穴の真下は 1、まわり 12 m で 0。洞窟の中の暗さを弱める（main.js） */
    skyLight(x, z) { return 1 - smooth(SKY.low - 1.5, SKY.low + 12, skyDist(x, z)); },
    /** 木・草・小物を置かない所（天坑のまわり。0〜1）。村の配置は変えないため、area とは分ける（world/zones.js が合わせる） */
    skyArea(x, z) { return 1 - smooth(SKY_HOLE + 0.5, SKY_HOLE + 3.5, skyDist(x, z)); },   // 草は穴のふちの少し外まで生える
    /**
     * 道順（bot が洞窟の中を歩くのに使う）：通り道の点をたどって、(x, z) から行き先まで。[{ x, z }] か、たどれなければ null
     * @param {{ x: number, z: number } | { mouth: string } | { room: true, pick: number }} to
     *   x・z：洞窟の中の行き先、mouth：その口から外へ出る（最後は切り通しの外）、room：広間のどれか（pick は 0〜1 の乱数）
     */
    route(x, z, to) {
      const sh = shoreRing();
      // 深い水（地底湖の真ん中）の点は行き先・出発に選ばない（岸の輪の点を使う）
      const nearestTo = (px, pz) => {
        let b = null, bd = Infinity;
        for (const s of samples) { if (wetAt(s)) continue; const d = Math.hypot(s.x - px, s.z - pz); if (d < bd) { bd = d; b = s; } }
        for (const s of sh.nodes) { const d = Math.hypot(s.x - px, s.z - pz); if (d < bd) { bd = d; b = s; } }
        return bd < 30 ? b : null;
      };
      const start = nearestTo(x, z);
      if (!start) return null;
      let goal = null, tail = [];
      const home = compOf(start);
      if (to.mouth) {
        let m = mouthOf[to.mouth];
        // つながっていない口（嶽窟と地下の洞窟）なら、同じ組のいちばん近い口へ
        if (!m || compOf(nodeSample[m.id]) !== home) {
          m = null;
          let bd = Infinity;
          for (const o of mouths) { if (compOf(nodeSample[o.id]) !== home) continue; const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; m = o; } }
          if (!m) return null;
        }
        goal = nodeSample[m.id]; tail = [{ x: m.from[0] - m.in[0] * 2.5, z: m.from[1] - m.in[1] * 2.5 }];
      } else if (to.room) { const rooms = samples.filter((q) => q.room && q !== start && compOf(q) === home); goal = rooms[Math.min(rooms.length - 1, Math.floor(to.pick * rooms.length))]; }
      else goal = nearestTo(to.x, to.z);
      if (goal && wetAt(goal)) goal = nearestTo(goal.x, goal.z);   // 大空洞の真ん中（湖の中）へ行く bot は、いちばん近い岸へ
      if (!goal) return null;
      const prev = new Map([[start, null]]), dist = new Map([[start, 0]]), queue = [start];
      while (queue.length) {
        queue.sort((a, b) => dist.get(a) - dist.get(b));
        const q = queue.shift();
        if (q === goal) break;
        for (const [t, L] of linksOf(q)) { const d = dist.get(q) + L * (wetAt(t) ? 8 : 1); if (d < (dist.get(t) ?? Infinity)) { dist.set(t, d); prev.set(t, q); queue.push(t); } }
      }
      if (!prev.has(goal)) return null;
      const pts = [];
      for (let q = goal; q; q = prev.get(q)) pts.push({ x: q.x, z: q.z });
      pts.reverse();
      // 点を間引く（2 つに 1 つ。曲がり角で壁に当たらない細かさ）。最後の点は必ず入れる
      const thin = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
      return [...thin, ...tail];
    },
    /** 口の一覧（bot が入る口を選ぶ）：[{ id, x, z（切り通しの外の端）}] */
    get entrances() { return mouths.map((m) => ({ id: m.id, x: m.from[0] - m.in[0] * 2, z: m.from[1] - m.in[1] * 2 })); },
    /** 口の外の端と、外へ向く向き（煙が口から流れ出る。render/cold-smoke.js。2026-12-26）：[{ id, x, z, out: [x, z], hw, cliff }] */
    get mouthFaces() { return mouths.map((m) => ({ id: m.id, x: m.from[0], z: m.from[1], out: [-m.in[0], -m.in[1]], hw: m.hw, cliff: m.cliff })); },
    /** 一番近い口の名前 */
    nearestMouth(x, z) { let b = null, bd = Infinity; for (const m of mouths) { const d = Math.hypot(m.x - x, m.z - z); if (d < bd) { bd = d; b = m.id; } } return b; },
    /** 地下の地図に書く名前（広間）：[{ name, x, z }] */
    get names() { return Object.values(NODES).filter((n) => n.name).map((n) => ({ name: n.name, x: n.x, z: n.z })); },
    /** 今いる所の名前（「〜に入った」の知らせ）：大空洞の中は「大空洞」、深い所は「地底洞」、中嶽の東の崖の中は「嶽窟」、北西の岩山の中は「風穴」 */
    nameAt(x, z) {
      const H = NODES.H;
      if (Math.hypot(x - GAKU.x, z - GAKU.z) < GAKU.r) { const g = at(x, z); if (g && g.floor > 12) return GAKU.name; }   // 下の地下の通り道（床 -15 ほど）は別
      if (Math.hypot(x - H.x, z - H.z) < H.r + 2) return H.name;
      // ⑩ の名前のある間（兵窟・冥祠・冥瀑）
      for (const id of ['MC', 'RT', 'WF']) { const n = NODES[id]; if (Math.hypot(x - n.x, z - n.z) < n.r + 2) return n.name; }
      const q = at(x, z);
      return q && q.floor < -7 ? '地底洞' : '風穴';
    },
  };
  return api;
}
