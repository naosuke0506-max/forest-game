// マップのエリア分け（計算だけ。PlayCanvas に依存しない）。
//   その他：森と草原が混ざる森（mixed）
//   北西：深い森（deep）。木が密で、空がほぼ葉で覆われる。霧も濃い。北の山のふもとまで
//   東：大草原（prairie）。木はまばらで、背の高い草が茂る
//   村（castle という名前のまま）：嶺邑（中嶽の頂）・湖邑・野邑の 3 つ（world/villages.js。2026-12-19 に置き直した）。家・広場・畑のまわり。木や岩を置かない
//   道（path）：村と村・盆地の真ん中・北西の深い森をつなぐ曲がりくねった土の道（world/villages.js）
// 地図の上で北は -Z、東は +X。境目はノイズで揺らし、なめらかに混ぜる。
// 2026-11-14（利用者の指示：マップを自然に）：深い森と大草原を、扇形から、まわりの形が揺れた丸い広がりに変えた。
// 川と岸（world/landform.js の wet）と山の高い所（rocky）には、木を置かない・少なくする
import { fbm } from '../core/random.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const DEG = Math.PI / 180;

export const ZONE_NAMES = { mixed: '混淆林', deep: '幽邃林', prairie: '大曠野', castle: '邑' };   // 場所の名前（漢字だけ・旧字体）

/**
 * @param {number} seed 種（同じ種なら同じ配置）
 * @param {number} radius 歩ける範囲の半径
 * @param {object} [land] world/landform.js（川・山）
 * @param {object} [plan] world/villages.js（村・道・橋）
 */
export function createZones(seed, radius, land = null, plan = null) {
  const centerR = radius * 0.34;              // 中央の森の半径（約 60m）
  // 村（2026-11-14 から 3 つ。world/villages.js）：村の広がり（家・広場・畑のまわり）が「村」のエリア。castle は真ん中の山の頂の嶺邑（2026-12-19）
  const villages = plan ? plan.villages : [];
  const main = villages.find((v) => v.id === 'summit') || villages[0] || { x: 0, z: 0 };
  const castle = { x: main.x, z: main.z };
  // 深い森（北西）と大草原（東）の広がり：真ん中と半径。縁はノイズで揺らす
  // 2026-12-19（半径 240 m に広げた）：深い森は北西（北の段の崖のふもと〜西の道）、大草原は東（中嶽と東の山の間）。中瀑と滝壺は深い森に入れない
  const blobs = {
    deep: { x: -150, z: -70, r: 72 },
    prairie: { x: 160, z: -30, r: 62 },
  };
  const sectors = { deep: { ang: 320, half: 50 }, prairie: { ang: 95, half: 45 } };   // 向き（ミニマップなどで使う）

  // 道（world/villages.js）：村と村・盆地の真ん中・北西の深い森をつなぐ、曲がりくねった道。ミニマップに描く折れ線
  const paths = plan ? plan.roads.map((r) => r.pts.map(([x, z]) => ({ x, z }))) : [];

  /** 道の上か（1 = 道の真ん中、0 = 道ではない） */
  const path = (x, z) => Math.max(plan ? plan.pathAt(x, z) : 0, plan?.base ? plan.base.yard(x, z) : 0, plan?.summit ? plan.summit.pathAt(x, z) : 0);   // 嶺道の踏み跡（2026-12-20）も   // 廢營の踏み固めた土（2026-12-20）も
  const paved = (x, z) => (plan?.pavedAt ? plan.pavedAt(x, z) : 0) || (plan?.ruins?.paved(x, z) ? 1 : 0) || (plan?.base?.paved(x, z) ? 1 : 0) || (plan?.summit?.paved(x, z) ? 1 : 0);   // 舗装（アスファルトと広場の石畳）の上か。草を生やさない（2026-11-22）
  // 林道の上の草の多さ（2026-11-22）：2 本の轍（真ん中から 0.45〜1.05 m）はほぼ無し、轍の間の筋は多め。林道の外は null（今までどおり）
  const trackGrass = (x, z) => {
    const l = plan?.trackAt ? plan.trackAt(x, z) : null;
    if (l === null) return null;
    const a = Math.abs(l);
    return a < 0.32 ? 0.75 : a < 0.45 ? 0.3 : a < 1.05 ? 0.02 : a < 1.25 ? 0.25 : null;
  };

  /** 地点 (x, z) が、それぞれのエリアにどれだけ属するか（合わせて 1） */
  function weights(x, z) {
    const wobble = (fbm(x * 0.012, z * 0.012, seed + 77) - 0.5) * 30;   // 境目の揺らぎ（m）
    const blob = (b) => 1 - smooth(b.r - 22, b.r + 18, Math.hypot(x - b.x, z - b.z) + wobble);
    const castleW = plan ? plan.areaAt(x, z) : 0;
    const deep = blob(blobs.deep) * (1 - castleW);
    const prairie = Math.min(1 - deep, blob(blobs.prairie)) * (1 - castleW);
    const mixed = Math.max(0, 1 - deep - prairie - castleW);
    return { mixed, deep, prairie, castle: castleW };
  }

  /** 一番強いエリアの名前 */
  function zoneAt(x, z) {
    const w = weights(x, z);
    let best = 'mixed';
    for (const k of Object.keys(w)) if (w[k] > w[best]) best = k;
    return best;
  }

  /** 水辺（0〜1。川の中と岸。world/landform.js）・岩場（0〜1。山の高い所） */
  const wet = (x, z) => (land ? land.wet(x, z) : 0);
  const rocky = (x, z) => (land ? land.rocky(x, z) : 0);
  /** 洞窟の口のまわり（切り通しと岩の面）と天坑のまわり（0〜1。木・草・小物を置かない。world/cave-plan.js） */
  // 天坑のまわり（skyArea）と、垂冰窟の縦穴・裂け目の中とふち（world/spire-plan.js の area。2026-12-20）も
  const caveArea = (x, z) => (land?.cave ? Math.max(land.cave.area(x, z), land.cave.skyArea(x, z), land.spire?.area(x, z) ?? 0, land.bunker?.area(x, z) ?? 0) : 0);
  /** 三階（天渠・望樓）の下とまわり（0〜1。木・森の小物を置かない。world/heights-plan.js。2026-12-19） */
  const highArea = (x, z) => Math.max(plan?.heights ? plan.heights.clear(x, z) : 0, plan?.ruins ? plan.ruins.clear(x, z) : 0, plan?.base ? plan.base.clear(x, z) : 0, plan?.summit ? plan.summit.clear(x, z) : 0, plan?.peak ? plan.peak.clear(x, z) : 0);   // 中嶽の山道の城（2026-12-21）も   // 天祠・天梯・嶺道（2026-12-20）も   // 廢營（2026-12-20）も   // 古蹟のまわり（2026-12-20）も
  /** 望樓（塔）の中か（草を生やさない） */
  const inTower = (x, z) => !!plan?.heights?.inTower(x, z);
  /** 洞窟の中か（0〜1。y があれば岩山の上は外） */
  const caveAt = (x, z, y = null) => (land?.cave ? land.cave.inside(x, z, y) : 0);
  /** 崖の面（0〜1。world/landform.js の cliff。2026-12-19）：木を置かない */
  const cliff = (x, z) => (land?.cliff ? land.cliff(x, z) : 0);
  /** 木の多さ（中央の森を 1 とした倍率）。道の上・村の家のまわり・川と岸・洞窟・崖の面には置かない。山の高い所はまばら */
  function treeDensity(x, z) {
    const w = weights(x, z);
    return (w.mixed * 1 + w.deep * 3.2 + w.prairie * 0.06) * (1 - path(x, z)) * (1 - wet(x, z)) * (1 - 0.8 * rocky(x, z)) * (1 - cliff(x, z)) * (1 - caveArea(x, z)) * (1 - highArea(x, z));
  }
  /** 一番近い村（その広がりの中なら。名前を出す・村の音） */
  const villageAt = (x, z) => (plan ? plan.villageAt(x, z) : null);

  const plazas = plan ? plan.wells.map((w) => w.plaza) : [];   // 村の広場（石畳の足音。audio/sfx.js）
  /** 洞窟の中の、今いる所の名前（風穴・地底洞・大空洞） */
  const caveName = (x, z) => (land?.cave ? land.cave.nameAt(x, z) : '風穴');
  return { weights, zoneAt, path, paved, trackGrass, treeDensity, wet, rocky, cliff, caveArea, highArea, inTower, caveAt, caveName, castle, villages, villageAt, plazas, paths, centerR, sectors, blobs,
    cave: land?.cave || null };   // cave：洞窟の形（地下の地図。ui/minimap.js）
}
