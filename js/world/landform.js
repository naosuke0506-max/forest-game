// 地形の形（計算だけ。PlayCanvas に依存しない）。
// 2026-12-19 に作り直した（2 回目の案）。利用者の指示：「マップの中心に山を作り、螺旋階段のような地面で、登っていくと村がある」
//   「螺旋階段状に進む、洞窟の山道で、神殿や遺跡、軍事施設につながる道」「神殿などの建造物から地上、地下と滝などを流しても」
//   「大きな湖」「地上からは、それが見える」「もっと高低差を作って良い」。
//   利用者が選んだ：地形を作り直す（村・洞窟の口・教会・天渠を置き直す）・歩ける半径 240 m・中嶽の道は外の崖の棚・地形から作る。
//   形・場所・数・名前は Claude の案（docs/DESIGN.md の「2 回目の案：真ん中の螺旋の山・滝・湖」）。
// 前の地形（盆地・北の山の谷を下る川・滝 1 つ）は、利用者の了承で作り直した。
//
// 形（地図の上で北は -Z、東は +X。向き a は北から時計回りではなく atan2(x, z)：0 が南、90 が東、180 が北）：
//   中嶽（真ん中の山。62 m）：ふもとから頂まで、崖の棚（幅約 16 m）が 1 周半まわって上る。棚の外と内は上れない崖（64 度）。頂は村（嶺邑）
//   北の段（a 125〜212 度。盆地から 43 m の崖の上）：西は遺跡の台地（古蹟・43 m）、東は軍の基地の台地（廢營・48 m）。後ろは山（上れない）
//   天祠の山（北の段の後ろ。頂 104 m）：神殿の台。前の崖から天瀑が北の段へ落ちる
//   川：天瀑の淵（北の段）→ 中瀑（北の段の縁から盆地へ 43 m）→ 盆地を南西へ → 天坑（地下の大空洞の天井の穴）へ落ちる（落瀑）
//   鏡湖（南東の湖。水面 -1 m・深い所 9 m）・外の山（歩ける円の外）
//   地下の洞窟（world/cave-plan.js）は、前の形のまま、回して西へ動かした（天坑が盆地の西に来るように）
import { fbm } from '../core/random.js';
import { createCavePlan } from './cave-plan.js';
import { createSpirePlan } from './spire-plan.js';
import { createBunkerPlan } from './bunker-plan.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const mod = (a, n) => ((a % n) + n) % n;
/** 向き（度）：atan2(x, z)。0〜360 */
const angOf = (x, z) => mod(Math.atan2(x, z) / DEG, 360);

/** 形の数（Claude の案） */
export const LAND = {
  rim: { start: 232, end: 300, h: 76 },                 // 外の山：歩ける円（240 m）の少し内から上る
  hills: 5.5,                                            // 盆地の丘の高さの幅（m）
  // 中嶽：H 頂の高さ・R0 ふもとの道の半径・R1 頂の道の半径・turns 回る数・edge 道の真ん中から棚の外の縁まで・steep 崖の傾き（高さ÷横）・
  // phi0 道の始まりの向き（度）・top 頂の台の半径・wob 棚の縁の揺れ [3 倍の波の高さ, ずれ, 7 倍の波の高さ, ずれ]
  peak: { id: 'peak', name: '中嶽', x: 0, z: 0, H: 62, R0: 92, R1: 40, turns: 1.5, edge: 5.5, steep: 2.1, phi0: 192.1, top: 36, wob: [4.5, 0.7, 2.5, 2.1] },
  // 北の段：a0〜a1 の向き・rIn 崖の上の縁の半径・rBack 後ろの山の始まり・y 遺跡の台地の高さ・yBase 基地の台地の高さ・base 基地の向き・
  // steep 崖の傾き・back 後ろの山の傾き・ridge 後ろの山の頂の高さ
  north: { a0: 125, a1: 212, rIn: 158, rBack: 201, y: 43, yBase: 48, base: [125, 150], rise: [150, 160], steep: 2.3, back: 2.0, ridge: 82 },
  // 天祠の山：神殿の台の真ん中・高さ・台の半径・崖の傾き・rib 岩の筋の張り出し（m。2026-12-20 マップ⑤）
  temple: { name: '天祠', x: -20, z: -222, y: 104, r: 15, steep: 2.2, rib: 8.5 },
  // 後ろの山の斜面の入り江（2026-12-20 マップ⑤）：斜面のふもとを奥へ引っ込める深さ（m）と、引っ込めない所（天祠の山の前。角度）
  recess: { depth: 7, keep: [170, 200] },
  // 鏡湖：真ん中・横と縦の半径・水面の高さ・深さ
  lake: { name: '鏡湖', x: 122, z: 135, ax: 58, az: 46, surface: -1.0, depth: 9 },
};

// 川の道筋：天瀑の淵（北の段の上）→ 中瀑の落ち口（北の段の縁）→ 中瀑の淵（盆地）→ 南西 → 天坑のふち（最後の点は天坑の場所から決める）。
// LIPS：滝（落ち口の点・落ちる先の点）。その間（gap）は川床を掘らず、水面も描かない（滝の幕が覆う。world/water.js）
const RIVER_TOP = [[-16, -183], [-20, -172], [-25, -162], [-27.4, -156.4]];     // 北の段の上の流れ（天瀑の淵 → 中瀑の落ち口）
const RIVER_LOW = [[-24, -137], [-40, -128], [-62, -116], [-84, -98], [-100, -72], [-109, -44], [-110, -26]];   // 盆地の川（中瀑の淵 → 天坑の手前）
// 湧泉（2026-12-20。マップ②。場所・形は Claude の案）：天坑へ落ちた水が地下を通り、鏡湖の南の山すその岩の割れ目から湧き出る（という見立て）。
// 割れ目から落ちる小さな滝（src → 泉の池）→ 泉の池（pool。歩ける円の縁）→ 小川（BROOK。幅 4 m・浅い）→ 鏡湖。割れ目は歩ける円の外（さわれない）
const SPRING = { name: '湧泉', src: [93.4, 226.4], top: 5.6, pool: [94.2, 215.2], poolR: 4.6, poolDepth: 1.3, surface: -0.55, width: 4, depth: 0.55, mound: 0.9 };
const BROOK = [[94.2, 215.2], [94.9, 208], [94.5, 200], [95.3, 192], [96.2, 185], [96.8, 177]];
const STEP = 1.5;          // 川の線を区切る長さ（m）
const REACH = 64;          // 川から離れて谷の形が届く遠さ（m）
const CELL = 8;            // 近くの川の区切りを探すための升目（m）

/** なめらかな線（Catmull-Rom）で点の間を細かく区切る */
function sampleSpline(pts, step) {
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
 * 螺旋の棚の山（中嶽）の高さ。崖の棚が turns 回まわって、ふもと（高さ 0）から頂（H）まで上る
 * @returns {number} 高さ（山の外なら -Infinity）
 */
function spiralHeight(P, x, z, noise) {
  const dx = x - P.x, dz = z - P.z, D = Math.hypot(dx, dz);
  if (D > P.R0 + P.edge + 14) return -Infinity;
  const th = Math.atan2(dx, dz);
  const wob = P.wob[0] * Math.sin(3 * th + P.wob[1]) + P.wob[2] * Math.sin(7 * th + P.wob[3]);
  const base = mod(th - P.phi0 * DEG, TAU);
  let h = -Infinity;
  for (let k = 0; k < 4; k++) {
    const t = (base + TAU * k) / (TAU * P.turns);
    if (t > 1) break;
    const out = D - (P.R0 - (P.R0 - P.R1) * t + wob) - P.edge;
    h = Math.max(h, P.H * t - P.steep * Math.max(0, out + noise));
  }
  const outTop = D - P.top - wob * 0.4;
  return Math.max(h, P.H - P.steep * Math.max(0, outTop + noise));
}

/**
 * @param {number} seed 種
 * @param {{ playRadius: number, size: number, seg?: number }} o playRadius：歩ける範囲の半径、size：地面の一辺、seg：地面の網の分割数（垂冰窟のまわりで網を抜く升）
 */
export function createLandform(seed, { playRadius, size, seg = 256 }) {
  const half = size / 2;
  const P = LAND.peak, N = LAND.north, T = LAND.temple, K = LAND.lake;
  /** 後から削る所（2026-12-20。マップ⑤：天梯と鐵梯の橋の下。world/summit-plan.js の carve。main.js が地面を作る前に setCarve で渡す） */
  let extraCarve = null;

  /**
   * 崖の縁のでこぼこ（m。縁を横へずらす）：山・段の真ん中から見た向きだけで決まる（縁に沿って揺れる）。
   * 外へ向かう向きには変わらないので、崖の傾きを緩めない（前は場所の揺れで、崖に上れる所ができた）
   */
  const ring = (cx, cz, R, k) => (x, z) => { const a = Math.atan2(x - cx, z - cz); return (fbm(Math.sin(a) * R / 6 + k, Math.cos(a) * R / 6 - k, seed + 611, 3) - 0.5) * 3; };
  const peakNoise = ring(P.x, P.z, 90, 0), tierNoise = ring(0, 0, 160, 37), backNoise = ring(0, 0, 200, 71), templeNoise = ring(T.x, T.z, 40, 113);
  /**
   * 天祠の山の岩の筋（2026-12-20。マップ⑤。前はつるりとした円錐で、砂山のように見えた）：神殿の台の縁から下へ行くほど、
   * 張り出しが強くなる（向きだけで決まる波の正の所だけ。溝も掘ると、後ろの山の斜面との間に上れる緩い谷ができた）。張り出しは外へ向かうほどゆっくり増えるので、崖の傾きは 1.6 より緩くならない（上れない）。
   * 天瀑の湧き口のある正面（±17〜31°）は弱める（滝の幕が崖に沿うように）
   */
  const TF = Math.atan2(RIVER_TOP[0][0] - T.x, RIVER_TOP[0][1] - T.z);
  function templeRib(x, z, below) {
    if (below <= 0) return 0;
    const th = Math.atan2(x - T.x, z - T.z);
    const dth = Math.abs(mod(th - TF + Math.PI, TAU) - Math.PI);
    const rib = Math.max(0, 0.55 * Math.sin(7 * th + 1.3) + 0.3 * Math.sin(13 * th + 0.4) + 0.15 * Math.sin(23 * th + 2.2));
    return T.rib * rib * smooth(0.3, 0.55, dth) * smooth(0, 28, below);
  }
  /**
   * 後ろの山の斜面の入り江（2026-12-20。マップ⑤。前は同じ傾きの斜面がまっすぐ続き、壁のように見えた）：向きだけで決まる深さだけ、
   * 斜面のふもとを奥（外）へ引っ込める（前へは出さない＝段の上の物にかからない）。間に残った所が張り出した尾根の脚に見える
   */
  function recessAt(a) {
    const R = LAND.recess;
    if (a > R.keep[0] - 6 && a < R.keep[1] + 6) return R.depth * (1 - smooth(R.keep[0] - 6, R.keep[0], a) * (1 - smooth(R.keep[1], R.keep[1] + 6, a))) * qAt(a);
    return R.depth * qAt(a);
  }
  const qAt = (a) => smooth(0.45, 0.85, 0.5 + 0.3 * Math.sin(a * DEG * 23 + 0.7) + 0.2 * Math.sin(a * DEG * 41 + 2.1));

  /** 外の山（歩ける円の外）：尾根と谷 */
  function mountain(x, z) {
    const r = Math.hypot(x, z);
    if (r < LAND.rim.start) return 0;
    const t = smooth(LAND.rim.start, LAND.rim.end, r);
    const ridge = 1 - Math.abs(fbm(x * 0.016, z * 0.016, seed + 301) * 2 - 1);
    return LAND.rim.h * t ** 1.1 * (0.65 + 0.6 * ridge) + (fbm(x * 0.06, z * 0.06, seed + 303) - 0.5) * 6 * t;
  }

  /** 北の段の高さ（向き a・半径 r）：遺跡の台地 43 m → 基地の台地 48 m */
  const tierY = (a) => lerp(N.yBase, N.y, smooth(N.rise[0], N.rise[1], a));
  /** 北の段の縁の半径（揺れ ±6 m） */
  const tierIn = (a) => N.rIn + (fbm(a * 0.045, 3.1, seed + 501) - 0.5) * 12;
  /** 北の段と後ろの山と天祠の山の高さ（無ければ -Infinity） */
  function northHeight(x, z) {
    const r = Math.hypot(x, z);
    if (r < 120) return -Infinity;
    const a = angOf(x, z);
    const outA = Math.max(0, N.a0 - a, a - N.a1) * DEG * r;   // 段の端から外へ（弧の長さ m）
    let h = -Infinity;
    if (outA < 70) {
      const yT = tierY(Math.min(N.a1, Math.max(N.a0, a)));
      const rin = tierIn(a);
      // 縁の揺れは縁の半径だけを動かす（段の上の平らな所は yT のまま）
      const out = Math.hypot(Math.max(0, rin - r + tierNoise(x, z)), outA);
      h = yT - N.steep * out;
      // 後ろの山：段の奥（rBack より外）から上る（上れない傾き）。頂は ridge の高さに揃える
      const rb = r - N.rBack + backNoise(x, z) - recessAt(a);
      if (rb > 0) h = Math.max(h, Math.min(N.ridge + (fbm(x * 0.02, z * 0.02, seed + 521) - 0.5) * 24, yT + N.back * rb) - N.steep * outA);
    }
    // 天祠の山
    const dT = Math.hypot(x - T.x, z - T.z);
    if (dT < 90) {
      const below = dT - T.r + templeNoise(x, z), c0 = T.y - T.steep * Math.max(0, below);
      // 岩の筋は、山が後ろの斜面・段より 2〜10 m 高い所だけ（斜面とぶつかる所に筋があると、間に上れる緩い谷ができた）
      const k = h === -Infinity ? 1 : smooth(2, 10, c0 - h);
      h = Math.max(h, T.y - T.steep * Math.max(0, below - templeRib(x, z, below) * k));
    }
    return h;
  }

  /** 鏡湖の広がり（1 が岸。1 より小さいと湖の中） */
  const lakeD = (x, z) => Math.hypot((x - K.x) / K.ax, (z - K.z) / K.az) + (fbm(x * 0.04, z * 0.04, seed + 541) - 0.5) * 0.18;
  /** 湖の底（湖の外は Infinity） */
  function lakeBed(x, z) {
    const d = lakeD(x, z);
    if (d > 1.45) return Infinity;
    if (d < 1) return K.surface - 0.35 - K.depth * smooth(0.98, 0.3, d);
    return K.surface - 0.35 + 5 * smooth(1, 1.45, d) ** 1.4 * (d - 1) / 0.45;   // 岸：水際から上る（外へ行くと元の地面）
  }

  /** 谷を掘る前の高さ：盆地の丘＋外の山＋中嶽＋北の段＋天祠の山。湖は削る */
  function natural(x, z) {
    const hills = (fbm(x * 0.018, z * 0.018, seed) - 0.5) * LAND.hills;
    const bumps = (fbm(x * 0.09, z * 0.09, seed + 7) - 0.5) * 1.0;
    let h = hills + bumps + mountain(x, z);
    h = Math.max(h, spiralHeight(P, x, z, peakNoise(x, z)));
    h = Math.max(h, northHeight(x, z));
    const lb = lakeBed(x, z);
    if (lb < h) h = lb;
    return h;
  }

  // ---- 洞窟（world/cave-plan.js）：天坑の場所が川の終わりになる ----
  const cave = createCavePlan(seed);
  const sky = cave.sky;

  // ---- 川の線と、線に沿った水の高さ・幅・深さ ----
  // 天坑の手前まで来た川は、天坑のふち（穴の縁から 0.6 m 手前）で終わる
  const lowEnd = RIVER_LOW[RIVER_LOW.length - 1];
  const sdx = sky.x - lowEnd[0], sdz = sky.z - lowEnd[1], sl = Math.hypot(sdx, sdz) || 1;
  const rim = [sky.x - (sdx / sl) * (sky.r + 0.6), sky.z - (sdz / sl) * (sky.r + 0.6)];
  const top = sampleSpline(RIVER_TOP, STEP), low = sampleSpline([...RIVER_LOW, rim], STEP);
  // 滝の間（中瀑）：上の流れの終わりから下の流れの始まりまで、まっすぐ STEP ごと
  const gapPts = [];
  {
    const a = top[top.length - 1], b = low[0], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(L / STEP));
    for (let k = 1; k < n; k++) gapPts.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
  }
  const S = [...top, ...gapPts, ...low];
  const n = S.length;
  const sAt = new Float32Array(n);
  for (let i = 1; i < n; i++) sAt[i] = sAt[i - 1] + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]);
  const length = sAt[n - 1];
  const sLip = sAt[top.length - 1], sPool = sAt[top.length + gapPts.length];   // 中瀑の落ち口・淵
  const inGap = (s) => s > sLip + 0.05 && s < sPool - 0.05;
  const section = (i) => (sAt[i] <= sLip + 1e-4 ? 0 : sAt[i] >= sPool - 1e-4 ? 2 : 1);   // 0 北の段・1 滝・2 盆地
  // 幅（m）：北の段の流れは細い（5 m）、淵は広い、盆地は 8〜12 m、天坑の手前で細くなる
  const widthAt = (s) => {
    if (s <= sLip) return lerp(9, 5.5, smooth(0, 10, s));
    if (s < sPool) return 7;
    let w = 9.5 + (fbm(s * 0.02, 1.7, seed + 311) - 0.5) * 4;
    w = lerp(w, 14, 1 - smooth(4, 22, s - sPool));               // 中瀑の淵
    w = lerp(w, sky.r * 1.7, smooth(length - 30, length - 4, s));   // 天坑のふちで穴の幅へ
    return w;
  };
  // 深さ（真ん中。m）：盆地は泳ぐ深さ、淵は深い、北の段の流れは浅い
  const depthAt = (s) => {
    if (s <= sLip) return lerp(2.4, 0.6, smooth(0, 9, s));        // 天瀑の淵は深い
    if (s < sPool) return 0.5;
    return lerp(3.2, 2.0, smooth(4, 20, s - sPool));
  };
  // 水面の高さ：川の線の上の地面（同じ区切りの中で前後をならした）から谷の深さだけ下げ、下流へ行くほど低いか同じ（逆に流れない）
  const valleyDepth = (s) => (s <= sLip ? 1.4 : lerp(2.2, 3.4, smooth(0, 1, Math.sin(Math.min(1, Math.max(0, (s - sPool) / ((length - sPool) * 0.9))) * Math.PI))));
  const nat = Array.from(S, ([x, z]) => natural(x, z));
  const level = new Float32Array(n);
  {
    let run = Infinity;
    for (let i = 0; i < n; i++) {
      const sec = section(i);
      if (sec === 1) { level[i] = run; continue; }
      let sum = 0, c = 0;
      for (let k = -7; k <= 7; k++) { const j = Math.min(n - 1, Math.max(0, i + k)); if (section(j) !== sec) continue; sum += nat[j]; c++; }
      run = Math.min(run, sum / c - valleyDepth(sAt[i]));
      level[i] = run;
    }
    // 滝の間：落ち口の高さから淵の高さへ（水面は描かない）
    const iLip = top.length - 1, iPool = top.length + gapPts.length;
    for (let i = iLip + 1; i < iPool; i++) level[i] = lerp(level[iLip], level[iPool], (sAt[i] - sLip) / (sPool - sLip));
  }
  const levelAt = (s) => {
    let i = Math.min(n - 2, Math.max(0, Math.floor((s / length) * (n - 1))));
    while (i < n - 2 && sAt[i + 1] < s) i++;
    while (i > 0 && sAt[i] > s) i--;
    const t = Math.min(1, Math.max(0, (s - sAt[i]) / ((sAt[i + 1] - sAt[i]) || 1)));
    return lerp(level[i], level[i + 1], t);
  };

  // 近くの川の区切りを探す升目
  const G = Math.ceil(size / CELL) + 2;
  const grid = new Map();
  const key = (gx, gz) => gx * 4096 + gz;
  const rc = Math.ceil(REACH / CELL) + 1;
  for (let i = 0; i < n - 1; i++) {
    const gx0 = Math.floor((S[i][0] + half) / CELL), gz0 = Math.floor((S[i][1] + half) / CELL);
    for (let gx = gx0 - rc; gx <= gx0 + rc; gx++) for (let gz = gz0 - rc; gz <= gz0 + rc; gz++) {
      if (gx < -1 || gz < -1 || gx > G || gz > G) continue;
      const k = key(gx, gz);
      let l = grid.get(k);
      if (!l) grid.set(k, (l = []));
      if (l[l.length - 1] !== i) l.push(i);
    }
  }
  /** (x, z) に一番近い川の線の点：{ d（距離）, s（線に沿った長さ）} か、遠ければ null */
  function nearest(x, z) {
    const l = grid.get(key(Math.floor((x + half) / CELL), Math.floor((z + half) / CELL)));
    if (!l) return null;
    let bd = Infinity, bs = 0;
    for (const i of l) {
      const ax = S[i][0], az = S[i][1], dx = S[i + 1][0] - ax, dz = S[i + 1][1] - az;
      const L2 = dx * dx + dz * dz || 1;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / L2));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < bd) { bd = d; bs = sAt[i] + t * (sAt[i + 1] - sAt[i]); }
    }
    return bd <= REACH ? { d: bd, s: bs } : null;
  }

  // ---- 湧泉の泉の池と小川（2026-12-20）：水面は池の高さから湖の高さへまっすぐ下がる ----
  const SP = SPRING;
  const brookPts = sampleSpline(BROOK, 1);
  const brookS = new Float32Array(brookPts.length);
  for (let i = 1; i < brookPts.length; i++) brookS[i] = brookS[i - 1] + Math.hypot(brookPts[i][0] - brookPts[i - 1][0], brookPts[i][1] - brookPts[i - 1][1]);
  const brookLen = brookS[brookS.length - 1];
  const BB = [Infinity, -Infinity, Infinity, -Infinity];   // 小川と池のまわり 12 m の四角（この外は調べない）
  for (const [x, z] of [...brookPts, SP.pool]) { BB[0] = Math.min(BB[0], x - 12); BB[1] = Math.max(BB[1], x + 12); BB[2] = Math.min(BB[2], z - 12); BB[3] = Math.max(BB[3], z + 12); }
  const outBB = (x, z) => x < BB[0] || x > BB[1] || z < BB[2] || z > BB[3];
  const brookLevel = (s) => lerp(SP.surface, K.surface, Math.min(1, Math.max(0, s / (brookLen - 9))));   // 湖の岸の 9 m 手前で湖の高さになる（岸の低い所で水面が浮かない）
  /** 小川の線に一番近い所：{ d, s } */
  function brookNear(x, z) {
    let bd = Infinity, bs = 0;
    for (let i = 0; i < brookPts.length - 1; i++) {
      const ax = brookPts[i][0], az = brookPts[i][1], dx = brookPts[i + 1][0] - ax, dz = brookPts[i + 1][1] - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < bd) { bd = d; bs = brookS[i] + t * (brookS[i + 1] - brookS[i]); }
    }
    return { d: bd, s: bs };
  }
  /** 泉の池と小川の水：{ surface, hw, d, s, brook: true } か null */
  function brookWater(x, z) {
    if (outBB(x, z)) return null;
    const dp = Math.hypot(x - SP.pool[0], z - SP.pool[1]);
    if (dp < SP.poolR + 0.4) return { surface: SP.surface, hw: SP.poolR, d: dp, s: 0, brook: true };
    const q = brookNear(x, z);
    return q.d <= SP.width / 2 + 0.5 ? { surface: brookLevel(q.s), hw: SP.width / 2, d: q.d, s: q.s, brook: true } : null;
  }
  /**
   * 泉の池と小川を掘る：池・川床（真ん中ほど深い）と、岸から元の地面へ戻る斜面。
   * 湖の南は湖の水面とほとんど同じ高さの低い所なので、泉のまわりと小川の上の方の地面を少し盛ってから掘る（湧いた水が運んだ砂の高まり。
   * 盛らないと、池の水面のほうが岸より高くなる）。山の斜面（地面が 1 m より高い所）は盛らない
   */
  function brookCarve(x, z, h) {
    if (outBB(x, z)) return h;
    const dp = Math.hypot(x - SP.pool[0], z - SP.pool[1]);
    const q = brookNear(x, z);
    const raise = Math.max(1 - smooth(SP.poolR, SP.poolR + 11, dp), 0.7 * (1 - smooth(SP.width / 2 + 1, SP.width / 2 + 7, q.d)) * (1 - smooth(0.45, 0.85, q.s / brookLen)));
    h += SP.mound * raise * (1 - smooth(0.4, 1.6, h));
    const cut = (d, hw, V, depth, reach) => {
      if (d < hw) return Math.min(h, V - depth * (1 - (d / hw) ** 2));
      const bank = V + 0.15 + (d - hw) * 0.35;
      return h < bank ? h : bank + (h - bank) * smooth(hw, hw + reach, d);
    };
    if (dp < SP.poolR + 6) h = cut(dp, SP.poolR, SP.surface, SP.poolDepth, 5);
    if (q.d < SP.width / 2 + 5) h = cut(q.d, SP.width / 2, brookLevel(q.s), SP.depth, 4);
    return h;
  }

  /** 地面の高さ（村を平らにする前）：形に、川の谷と川床を掘り、洞窟の口の前の切り通しと、垂冰窟の縦穴と裂け目を掘る */
  function heightAt(x, z) {
    const h = bunker.carve(x, z, spire.carve(x, z, cave.carve(x, z, riverHeight(x, z))));
    return extraCarve ? extraCarve(x, z, h) : h;
  }

  /** 川の谷と川床、泉の池と小川を掘った高さ */
  function riverHeight(x, z) {
    return brookCarve(x, z, riverValley(x, z));
  }
  function riverValley(x, z) {
    const h0 = natural(x, z) + cave.hill(x, z);
    const q = nearest(x, z);
    if (!q || inGap(q.s)) return h0;
    const hw = widthAt(q.s) / 2, V = levelAt(q.s);
    if (q.d < hw) return Math.min(h0, V - depthAt(q.s) * (1 - (q.d / hw) ** 2));   // 川床（真ん中ほど深い）
    // 岸から谷の斜面：水際の少し上から上っていき、谷の幅の外で元の地面へ戻る。北の段の流れは浅い谷
    const vw = q.s <= sLip ? 6 : 14 + valleyDepth(q.s) * 4;
    const bank = V + 0.18 + (q.d - hw) * 0.3;
    if (h0 < bank) return h0;
    const k = smooth(hw, hw + vw, q.d);
    const v = bank + (h0 - bank) * k;
    // 盆地の川の谷は、中嶽の崖と棚を削らない（谷の斜面は崖のふもとで止まる）
    return q.s >= sPool && q.d > hw + 2 ? Math.max(v, spiralHeight(P, x, z, peakNoise(x, z))) : v;
  }

  /** 湖の水：{ surface, hw, d, s, lake: true } か null */
  function lakeWater(x, z) {
    if (Math.abs(x - K.x) > K.ax * 1.3 || Math.abs(z - K.z) > K.az * 1.3) return null;
    return lakeD(x, z) < 1.06 ? { surface: K.surface, hw: 99, d: 0, s: 0, lake: true } : null;
  }
  /** (x, z) の水面：{ surface（水面の高さ）, hw（川の幅の半分）, d（川の真ん中からの距離）, s } か、水の外なら null（湖も） */
  function waterLevel(x, z) {
    const q = nearest(x, z);
    if (q && !inGap(q.s)) {
      const hw = widthAt(q.s) / 2;
      if (q.d <= hw + 0.6 && Math.hypot(x - sky.x, z - sky.z) > sky.r + 0.3) return { surface: levelAt(q.s), hw, d: q.d, s: q.s };
    }
    return lakeWater(x, z) ?? brookWater(x, z) ?? spire.water(x, z);
  }

  /** 水辺の度合い（0〜1）：水の中と岸の 2〜4 m は 1、そこから 8 m で 0（木・草・小物を置かない、川原の色） */
  function wet(x, z) {
    let w = 0;
    const q = nearest(x, z);
    if (q) w = 1 - smooth(widthAt(q.s) / 2 + 2, widthAt(q.s) / 2 + 10, q.d);
    if (Math.abs(x - K.x) < K.ax * 1.6 && Math.abs(z - K.z) < K.az * 1.6) w = Math.max(w, 1 - smooth(1.04, 1.2, lakeD(x, z)));
    if (!outBB(x, z)) {   // 泉の池と小川（2026-12-20）
      w = Math.max(w, 1 - smooth(SP.poolR + 1.5, SP.poolR + 6, Math.hypot(x - SP.pool[0], z - SP.pool[1])));
      w = Math.max(w, 1 - smooth(SP.width / 2 + 1.2, SP.width / 2 + 5, brookNear(x, z).d));
    }
    return w;
  }
  cave.settle(riverHeight);   // 洞窟の床の高さを決め、形を升目に焼く（上の地面と川床の高さが要る）
  // 垂冰窟（2026-12-20。world/spire-plan.js）：北の段の東に開いた縦穴と、盆地の崖のふもとからの裂け目。
  //   壁の上の高さ（掘る前の地面）は、川と洞窟の口を掘った後の高さ（洞窟の床を決めた後で作る）
  const spire = createSpirePlan(seed, (x, z) => cave.carve(x, z, riverHeight(x, z)), { size, seg });
  // 地下壕（2026-12-20。world/bunker-plan.js）：盆地の崖のふもとの入口（切り通しを掘る）から、山の中の通路と部屋、縦穴の螺旋の階段で北東の台地（廢營）へ
  const bunker = createBunkerPlan(seed, (x, z) => spire.carve(x, z, cave.carve(x, z, riverHeight(x, z))), { size, seg });

  /** 崖の度合い（0〜1）：中嶽・北の段・天祠の山の崖の面（傾きから。木を置かない・岩の色） */
  function cliff(x, z) {
    const r = Math.hypot(x, z);
    const nearPeak = Math.hypot(x - P.x, z - P.z) < P.R0 + P.edge + 16;
    if (!nearPeak && r < 118) return 0;
    if (!nearPeak && !(r > 118 && angOf(x, z) > N.a0 - 25 && angOf(x, z) < N.a1 + 25)) return 0;
    const e = 1.4;
    const gx = natural(x + e, z) - natural(x - e, z), gz = natural(x, z + e) - natural(x, z - e);
    return smooth(0.9, 1.6, Math.hypot(gx, gz) / (2 * e));
  }
  /** 岩場の度合い（0〜1）：外の山の高い所・崖・洞窟の岩山（木がまばらで、岩が多い） */
  const rocky = (x, z) => Math.max(smooth(14, 34, mountain(x, z)), cliff(x, z), smooth(3, 9, cave.hill(x, z)));

  // ---- 滝（world/water.js が描く）：天瀑（天祠の山の崖 → 北の段の淵）・中瀑（北の段の縁 → 盆地の淵）・落瀑（川 → 天坑の穴 → 地下の池）
  const falls = [];
  {
    // 中瀑
    const iLip = top.length - 1, a = S[iLip], b = S[top.length + gapPts.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    falls.push({ id: 'mid', name: '中瀑', x: a[0], z: a[1], dx: dx / L, dz: dz / L, run: L, width: widthAt(sLip - 0.1) + 1,
      top: levelAt(sLip - 0.1), bottom: levelAt(sPool + 0.5), poolS: sPool + 6 });
    // 天瀑：天祠の山の前の崖の湧き口（高さ 88 m）から、北の段の淵（川の始まり）へ
    const p0 = S[0], ux = p0[0] - T.x, uz = p0[1] - T.z, ul = Math.hypot(ux, uz) || 1;
    const yTop = 88, dSpring = T.r + (T.y - yTop) / T.steep;                    // 湧き口：神殿の台の縁から崖を下った所
    const sx = T.x + (ux / ul) * dSpring, sz = T.z + (uz / ul) * dSpring;
    const run = Math.hypot(p0[0] - sx, p0[1] - sz);
    // spring：川から落ちるのではなく、崖の割れ目から湧き出る（幕の上の端をぼかす。world/water.js）
    falls.push({ id: 'sky', name: '天瀑', x: sx, z: sz, dx: ux / ul, dz: uz / ul, run, width: 6.5, top: yTop, bottom: levelAt(0), poolS: 2, spring: true });
    // 落瀑：川の終わり（天坑のふち）から穴の中へ、地下の池の水面まで（2026-12-20：前は池の水面より 1.5 m 下まで垂れていた）
    const e = S[n - 1];
    falls.push({ id: 'sink', name: '落瀑', x: e[0], z: e[1], dx: sdx / sl, dz: sdz / sl, run: sky.r * 0.9, width: Math.min(widthAt(length), sky.r * 1.5),
      top: levelAt(length), bottom: cave.sky.surface ?? levelAt(length) - 20, toCave: true });   // cave.sky は呼ぶたびの写し（池の水面は settle の後に決まる）
    // 湧泉（2026-12-20）：山すその岩の割れ目から泉の池へ。幕の下の端が池の縁から 1.2 m 内に落ちるように、前へ出る分（run）を決める。
    // bulge：落ちながら崖から離れる分（m。前の滝はみな 2.6）
    const qx = SP.pool[0] - SP.src[0], qz = SP.pool[1] - SP.src[1], ql = Math.hypot(qx, qz), bulge = 2.2;
    falls.push({ id: 'spring', name: SP.name, x: SP.src[0], z: SP.src[1], dx: qx / ql, dz: qz / ql, run: ql - (SP.poolR - 1.2) + 0.3 - bulge, bulge,
      width: 2.2, top: SP.top, bottom: SP.surface, spring: true, small: true });
    // 冥瀑（2026-12-21。⑩ 地下のつながり）：鏡湖の底の割れ目から、洞窟の天井を伝って地下の滝壺へ（cave-plan.js の FALL）。
    // 割れ目は FALL.dir に沿って細長いので、幕の横はその向き。前（dx, dz）は滝壺の広間（冥瀑の間）の真ん中へ。ほとんど真下に落ちる（bulge 小）
    const cf = cave.fall;
    if (cf && cf.top != null && cf.surface != null) {
      falls.push({ id: 'deep', name: cf.name, x: cf.x, z: cf.z, dx: cf.dir[1], dz: -cf.dir[0], run: 0, bulge: 0.45,
        width: cf.w, top: cf.top - 0.1, bottom: cf.surface, toCave: true, spring: true, dim: 0.45 });   // dim：日の光の届かない洞窟の中なので、幕・泡・しぶきを暗く
    }
  }

  /**
   * 湧泉のまわりの岩（world/props.js が置く。形は cave-plan.js の mouthRocks と同じ）：割れ目の両脇とひさしの大岩・滝の脇の岩・池の縁の岩。
   * 割れ目と幕の上の端を岩で囲み、ただの斜面から水が出ているように見えないように
   */
  function springRocks() {
    const out = [], f = falls.find((q) => q.id === 'spring'), nx = -f.dz, nz = f.dx;
    let k = 0;
    const r = () => { k++; return (Math.sin(k * 127.1 + 311.7) * 43758.5453) % 1 * 0.5 + 0.5; };   // 決まった並びの 0〜1（種に依らない）
    const put = (id, fwd, side, scale, o = {}) => {
      const x = f.x + f.dx * fwd + nx * side, z = f.z + f.dz * fwd + nz * side;
      out.push({ id, x, z, scale, yaw: o.yaw ?? r() * 360, pitch: o.pitch ?? (r() - 0.5) * 30, roll: o.roll ?? (r() - 0.5) * 30, sink: o.sink ?? 0.32, r: o.r ?? 0, vi: o.vi ?? Math.floor(r() * 8) });
    };
    const face = (Math.atan2(f.dx, f.dz) * 180) / Math.PI;
    // 割れ目の両脇：縦に起こした大岩（間 2.6 m が割れ目）。その上にかぶさる大岩（ひさし）
    for (const sd of [-1, 1]) put('rock_large', 0.4, sd * 2.5, 1.9, { yaw: face + sd * 12, pitch: 70, roll: sd * 8, sink: 0.25 });
    put('rock_large', -0.6, 0.2, 2.1, { yaw: face + 90, pitch: 12, roll: 0, sink: 0.2 });
    // 滝の脇（斜面）：中くらいの岩
    for (const sd of [-1, 1]) for (const t of [0.35, 0.65]) put('rock_medium', f.run * t + 1.2, sd * (2.0 + r() * 0.6), 0.9 + r() * 0.4, { sink: 0.4 });
    // 池の縁：低い岩（人を止める。池へは北から入れる）
    const pw = Math.hypot(SP.pool[0] - f.x, SP.pool[1] - f.z);
    for (const a of [-1.15, -0.55, 0.55, 1.15]) put('rock_medium', pw - Math.cos(a) * (SP.poolR + 0.6), Math.sin(a) * (SP.poolR + 0.6), 0.75 + r() * 0.35, { sink: 0.4, r: 0.55 });
    return out;
  }

  return {
    heightAt, natural, mountain, nearest, waterLevel, wet, rocky, cliff, cave, spire, bunker,
    /** 後から削る所を渡す（天梯の下。fn(x, z, h) → 削った高さ） */
    setCarve(fn) { extraCarve = fn; },
    /** 洞窟の口の前の切り通しを掘る前の高さ（岩山の上の高さ） */
    uncarved: (x, z) => riverHeight(x, z),
    river: { points: S, s: sAt, length, sLip, sPool, inGap, fords: [], levelAt, widthAt, depthAt, fall: falls[0], falls },
    lake: { ...K, at: lakeWater, d: lakeD },
    /** 湧泉（2026-12-20）：泉の池（pool・poolR・surface）・小川の線（points）と水面の高さ（levelAt）・まわりの岩（rocks） */
    spring: { ...SP, points: brookPts, s: brookS, length: brookLen, levelAt: brookLevel, near: (x, z) => (outBB(x, z) ? null : brookNear(x, z)), rocks: springRocks },
    peak: P, north: N, temple: T,
    /** 北の段の高さと縁（中なら { y, edge（縁の半径）}） */
    tierAt(x, z) { const a = angOf(x, z); if (a < N.a0 || a > N.a1) return null; return { y: tierY(a), edge: tierIn(a), a }; },
    /** 中嶽の道の真ん中の線（ふもと → 頂）：[x, z, y] の並び（step m ごと） */
    spiralRoad(step = 2) {
      const out = [];
      let t = 0;
      while (t <= 1.0001) {
        const th = P.phi0 * DEG + TAU * P.turns * t;
        const wob = P.wob[0] * Math.sin(3 * th + P.wob[1]) + P.wob[2] * Math.sin(7 * th + P.wob[3]);
        const rr = P.R0 - (P.R0 - P.R1) * t + wob;
        out.push([P.x + rr * Math.sin(th), P.z + rr * Math.cos(th), P.H * t]);
        const dr = Math.abs(P.R0 - P.R1) / (TAU * P.turns);
        t += step / Math.hypot(rr * TAU * P.turns, P.H, dr * TAU * P.turns);
      }
      return out;
    },
    /** 中嶽の道の、高さ y の所（天渠のつなぎ目） */
    spiralAt(y) {
      const t = y / P.H, th = P.phi0 * DEG + TAU * P.turns * t;
      const wob = P.wob[0] * Math.sin(3 * th + P.wob[1]) + P.wob[2] * Math.sin(7 * th + P.wob[3]);
      const rr = P.R0 - (P.R0 - P.R1) * t + wob;
      return { x: P.x + rr * Math.sin(th), z: P.z + rr * Math.cos(th), y, t, th, r: rr };
    },
  };
}
