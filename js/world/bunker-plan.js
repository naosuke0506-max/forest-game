// 地下壕（ちかごう）の計算（2026-12-20。マップの完成の ④「廢營と地下壕」。計算だけ。PlayCanvas に依存しない）。
// 利用者の指示（2026-12-19）：「螺旋階段状に進む、洞窟の山道で、神殿や遺跡、軍事施設につながる道」「地上からは、それが見える」「もっと高低差を作って良い」。
// 形・場所・数・名前は Claude の案（docs/DESIGN.md の「マップ④：廢營と地下壕」❓）。
//
// 盆地（北東の道の近く）の崖のふもとに、コンクリートの切り通しと鉄の扉（入口）。中は山の中のまっすぐな通路で、両側に部屋が 5 つ
// （衛所・寝室・指揮所・武器庫・発電室）。奥は縦穴（深さ 48 m）で、壁に沿った螺旋の階段を 4 周上ると、北東の台地（廢營・48 m）の上の
// 丸いコンクリートの建物（縦坑舎）に出る。
//
// 向き：縦穴の真ん中 S から、盆地の真ん中へ向かう向き（北の段の向き a の逆）を「前」にした座標 (s, t)：
//   s：縦穴から奥（山の方）へ正。入口は s が負の所。t：横（a が増える向き＝西寄り）
// 地面：入口の切り通しだけ、地面を床の高さまで削る（carve）。地面の網はそこだけ抜き（holeAt）、細かく作り直す（patchAt。world/bunker.js）。
//   縦穴の上（縦坑舎の床の下）も網を抜く（縦坑舎の床が覆う）
// 床（world/floors.js の地面の下の層）：通路・部屋・縦穴の階段・縦坑舎の床。中にいる人（足が床と天井の間）だけが立つ
// 壁（world/obstacles.js の場）：厚みのある線分（高さの範囲つき）。視線（game/sight.js）は中の空いた所だけ見通せる（voidAt）
import { createLabPlan, LAB } from './lab-plan.js';

const DEG = Math.PI / 180;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;

/** 形の数（Claude の案） */
export const BUNKER = {
  name: '地下壕',
  a: 136,            // 北の段の向き（度。atan2(x, z)）：入口・通路・縦穴が並ぶ向き
  r: 181,            // 縦穴の真ん中の、マップの真ん中からの距離（m）
  floor: 0,          // 通路と部屋の床の高さ（m）
  cut: -0.15,        // 切り通しの地面の高さ（床より少し下。コンクリートの前庭を上に貼る）
  // 切り通し：s の範囲（口 → 扉の面）・横の半分（削る所の端。壁の真ん中）・壁の厚さ
  notch: { s0: -48, s1: -41, half: 4.2, wall: 1.5 },
  // 扉：幅・高さ
  door: { w: 3.4, h: 3.3 },
  // 通路：横の半分（中）・壁の厚さ・天井の高さ・奥の端（縦穴の壁）
  hall: { half: 2.0, wall: 0.4, ceil: 3.6, end: -5.2 },
  // 部屋（s0〜s1・t0〜t1 は壁の中の面。door：通路の壁の出入り口の真ん中の s。天井 3.2 m）
  rooms: [
    { id: 'guard', name: '衛所', s0: -38.6, s1: -34.0, t0: 2.4, t1: 7.0, door: -36.3 },
    { id: 'dorm', name: '寝室', s0: -32.0, s1: -22.0, t0: -11.0, t1: -2.4, door: -27.0 },
    { id: 'command', name: '指揮所', s0: -31.0, s1: -19.0, t0: 2.4, t1: 13.0, door: -24.0 },
    { id: 'armory', name: '武器庫', s0: -18.0, s1: -11.0, t0: -9.0, t1: -2.4, door: -14.5 },
    { id: 'power', name: '発電室', s0: -16.0, s1: -9.4, t0: 2.4, t1: 9.5, door: -12.4 },
  ],
  roomCeil: 3.2,
  roomDoor: 1.4,     // 部屋の出入り口の幅
  // 縦穴：井（真ん中の吹き抜け）の半径・壁の中の面の半径・壁の厚さ・底と上の高さ・回る数・階段の始まりの向き（度。0 が入口の向き）
  shaft: { rIn: 1.9, rOut: 5.6, wall: 0.4, y0: 0, y1: 48.05, turns: 4, start: 28, landing: 45 },
  // 縦坑舎（台地の上の丸い建物）：壁の中の面の半径・壁の厚さ・高さ・扉の向き（度）と幅・縦穴のまわりの手すりの半径
  house: { r: 9.6, wall: 0.5, h: 4.3, door: -34, doorW: 2.6, parapet: 5.78 },
};

/**
 * @param {number} seed 種（今は使わない。形は決まった数）
 * @param {(x: number, z: number) => number} base 削る前の地面の高さ（川・洞窟・垂冰窟を掘った後）
 */
export function createBunkerPlan(seed, base, { size = 640, seg = 256 } = {}) {
  const B = BUNKER, Sh = B.shaft, Ho = B.house, N = B.notch, Hl = B.hall;
  const A = B.a * DEG;
  // 外向き（山の方）u と横 v（世界の x, z）
  const u = [Math.sin(A), Math.cos(A)], v = [Math.cos(A), -Math.sin(A)];
  const S = { x: u[0] * B.r, z: u[1] * B.r };
  const toW = (s, t) => [S.x + u[0] * s + v[0] * t, S.z + u[1] * s + v[1] * t];
  const toL = (x, z) => { const dx = x - S.x, dz = z - S.z; return [dx * u[0] + dz * u[1], dx * v[0] + dz * v[1]]; };
  // 造獸所（2026-12-21。⑨。world/lab-plan.js）：通路の奥の左の壁の扉 → 前室 → 降坑（2 本目の螺旋の階段）→ 地下 3 階
  const lab = LAB.ready || globalThis.__FG_LAB ? createLabPlan({ toW }) : null;
  /** 縦穴のまわりの向き（度）：0 が入口の向き（-s）、t が正の向きへ増える */
  const phiOf = (s, t) => mod(Math.atan2(t, -s) / DEG, 360);
  const pitch = (Sh.y1 - Sh.y0) / Sh.turns;
  const lowEnd = Sh.start + (2.3 / pitch) * 360;   // 階段の 1 周目の低い所（下をくぐれない所）の終わり
  const openHalf = Math.asin(Hl.half / Sh.rOut) / DEG + 0.5;   // 縦穴の壁の、通路の出入り口の半分の角度

  // ---- 地面：切り通しを削る ----
  const inNotch = (s, t) => s >= N.s0 && s <= N.s1 && Math.abs(t) <= N.half;
  function carve(x, z, h) {
    const [s, t] = toL(x, z);
    if (!inNotch(s, t)) return h;
    return B.cut;   // 切り通しの中は平らに（低い所も前庭の高さまで埋める）
  }
  // 地面の網を抜く升：切り通しのまわり（細かく作り直す）と、縦坑舎の床の下
  const half = size / 2, cell = size / seg;
  const patchBox = { s0: N.s0 - 3, s1: N.s1 + 4.5, t: N.half + 3.5 };   // 細かく作り直す所（切り通しのまわり 3〜4.5 m）
  const inPatchL = (s, t) => s >= patchBox.s0 && s <= patchBox.s1 && Math.abs(t) <= patchBox.t;
  // 升の 4 隅のどれかが入る升を抜く。頂点で決める（terrain.js の hole と同じ決め方）
  const holeAt = (x, z) => {
    const [s, t] = toL(x, z);
    if (inPatchL(s, t)) return true;
    return Math.hypot(x - S.x, z - S.z) < Sh.rOut + Sh.wall + 0.05;   // 縦穴の上（縦坑舎の床が覆う）
  };
  // 抜いた升の一覧（細かい地面を作る所：切り通しのまわりだけ）
  const notchCells = [];
  {
    const c = [toW(patchBox.s0, -patchBox.t), toW(patchBox.s0, patchBox.t), toW(patchBox.s1, -patchBox.t), toW(patchBox.s1, patchBox.t)];
    const xs = c.map((p) => p[0]), zs = c.map((p) => p[1]);
    const i0 = Math.floor((Math.min(...xs) + half) / cell) - 1, i1 = Math.ceil((Math.max(...xs) + half) / cell) + 1;
    const j0 = Math.floor((Math.min(...zs) + half) / cell) - 1, j1 = Math.ceil((Math.max(...zs) + half) / cell) + 1;
    const hv = (i, j) => { const [s, t] = toL(-half + i * cell, -half + j * cell); return inPatchL(s, t); };
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (hv(i, j) || hv(i + 1, j) || hv(i, j + 1) || hv(i + 1, j + 1)) notchCells.push([i, j]);
  }
  const notchSet = new Set(notchCells.map(([i, j]) => i * 4096 + j));
  /** 計算の高さを使う所（細かい地面の所） */
  const patchAt = (x, z) => {
    const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell);
    return notchSet.has(i * 4096 + j);
  };
  /** 木・草・小物を置かない度合い（切り通しと前庭のまわり） */
  const area = (x, z) => {
    const [s, t] = toL(x, z);
    const ds = Math.max(N.s0 - 6 - s, s - N.s1 - 2, 0), dt = Math.max(Math.abs(t) - N.half - 2.5, 0);
    return 1 - smooth(0, 3, Math.hypot(ds, dt));
  };

  // ---- 中の空いた所（床と天井の間）：箱（s, t の範囲）と縦穴と縦坑舎 ----
  const boxes = [];
  const addBox = (s0, s1, t0, t1, floor, ceil, kind) => boxes.push({ s0, s1, t0, t1, floor, ceil, kind });
  const doorS = N.s1;   // 扉の面（壁の真ん中）
  addBox(doorS - N.wall / 2 - 0.6, doorS + N.wall / 2 + 0.05, -B.door.w / 2, B.door.w / 2, B.floor, B.door.h, 'door');   // 扉の所（壁の厚み）
  const hallS0 = doorS + N.wall / 2;   // 通路の始まり（扉の面の中の面）
  addBox(hallS0, Hl.end, -Hl.half, Hl.half, B.floor, Hl.ceil, 'hall');
  for (const r of B.rooms) {
    addBox(r.s0, r.s1, r.t0, r.t1, B.floor, B.roomCeil, r.id);
    // 出入り口（通路の壁の厚み）
    const sd = Math.sign(r.t0 + r.t1);
    addBox(r.door - B.roomDoor / 2, r.door + B.roomDoor / 2, sd > 0 ? Hl.half - 0.02 : -Hl.half - Hl.wall - 0.02, sd > 0 ? Hl.half + Hl.wall + 0.02 : -Hl.half + 0.02, B.floor, 2.25, 'doorway');
  }

  // ---- 縦穴の階段 ----
  /** 階段の高さの並び（その向きの各周の高さ）。向き phi（度） */
  const stairU = (phi) => mod(phi - Sh.start, 360) / 360;
  const onLanding = (phi) => mod(phi - Sh.start, 360) <= Sh.landing;

  /** 立つ床（地面の下の層。world/floors.js）：中にいる人だけ { floor } */
  function layer(x, z, y) {
    if (y === null || y === undefined) return null;
    const dx = x - S.x, dz = z - S.z;
    if (Math.abs(dx) > 70 || Math.abs(dz) > 70) return null;
    const [s, t] = toL(x, z);
    let best = -Infinity;
    for (const b of boxes) {
      if (s < b.s0 || s > b.s1 || t < b.t0 || t > b.t1) continue;
      if (y >= b.ceil || y < b.floor - 1.5 || b.floor > y + 0.65) continue;
      if (b.floor > best) best = b.floor;
    }
    const d = Math.hypot(s, t);
    if (d < Sh.rOut + Sh.wall + 0.02 && y > Sh.y0 - 1.5 && y < Sh.y1 + 3) {
      const phi = phiOf(s, t);
      if (d < Sh.rOut + 0.05) {
        // 底
        if (Sh.y0 <= y + 0.65 && Sh.y0 > best) best = Sh.y0;
        // 階段（井のふちより外）
        if (d >= Sh.rIn - 0.08) {
          const uu = stairU(phi);
          for (let k = 0; k < Sh.turns; k++) {
            const h = Sh.y0 + pitch * (k + uu);
            if (h <= y + 0.65 && h >= y - 3 && h > best) best = h;
          }
          if (onLanding(phi) && Sh.y1 <= y + 0.65 && Sh.y1 >= y - 3) best = Math.max(best, Sh.y1);
        }
      }
      // 縦坑舎の床（縦穴の壁の上から外）
      if (d >= Sh.rOut - 0.02 && y > Sh.y1 - 1.5 && y < Sh.y1 + Ho.h) best = Math.max(best, Sh.y1);
    }
    if (d >= Sh.rOut - 0.02 && d <= Ho.r + 0.05 && y > Sh.y1 - 1.5 && y < Sh.y1 + Ho.h) best = Math.max(best, Sh.y1);
    if (lab) best = Math.max(best, lab.layer(s, t, y));   // 造獸所（前室・降坑・地下 3 階）
    return best > -Infinity ? { floor: best } : null;
  }

  /** 中の空いた所か（視線が通る。game/sight.js の openAt） */
  function voidAt(x, y, z, margin = 0) {
    const dx = x - S.x, dz = z - S.z;
    if (Math.abs(dx) > 70 || Math.abs(dz) > 70) return false;
    const [s, t] = toL(x, z);
    for (const b of boxes) {
      if (s < b.s0 + margin || s > b.s1 - margin || t < b.t0 + margin || t > b.t1 - margin) continue;
      if (y > b.floor - 0.2 + margin && y < b.ceil - margin) return true;
    }
    const d = Math.hypot(s, t);
    if (d < Sh.rOut - margin && y > Sh.y0 - 0.2 + margin && y < Sh.y1 + Ho.h - margin) return true;
    if (d < Ho.r - margin && y > Sh.y1 - 0.2 + margin && y < Sh.y1 + Ho.h - margin) return true;
    return !!lab && lab.voidAt(s, t, y, margin);
  }

  /** 中にいる度合い（0〜1。暗さ・角燈。入口の近くは外の光が入るので薄い。縦坑舎の中は 0＝ふつうの家と同じ） */
  function inside(x, z, y) {
    if (y === null || y === undefined) return 0;
    const dx = x - S.x, dz = z - S.z;
    if (Math.abs(dx) > 70 || Math.abs(dz) > 70) return 0;
    const [s, t] = toL(x, z);
    const li = lab ? lab.inside(s, t, y) : 0;   // 造獸所の中は真っ暗（灯りだけ）
    if (li) return li;
    const d = Math.hypot(s, t);
    if (d < Sh.rOut + 0.3 && y > Sh.y0 - 1 && y < Sh.y1 - 0.5) return 1 - 0.5 * smooth(Sh.y1 - 12, Sh.y1 - 0.5, y);   // 縦穴：上ほど縦坑舎の灯りが届く
    for (const b of boxes) {
      if (s < b.s0 - 0.3 || s > b.s1 + 0.3 || t < b.t0 - 0.3 || t > b.t1 + 0.3) continue;
      if (y > b.floor - 1 && y < b.ceil + 0.5) return 0.35 + 0.65 * smooth(hallS0 - 0.5, hallS0 + 9, s);
    }
    return 0;
  }
  /** 暗さ（main.js が空と太陽の光を弱める） */
  const dark = (x, y, z) => inside(x, z, y);

  // ---- 壁（厚みのある線分）：{ a: [x, z], b: [x, z], h: 厚さの半分, y0, y1 } ----
  const walls = [];
  const wseg = (s0, t0, s1, t1, h, y0, y1, kind = '') => { walls.push({ a: toW(s0, t0), b: toW(s1, t1), h, y0, y1, kind, l: { s0, t0, s1, t1 } }); };
  /** 切り通しの壁の上の高さ（外の地面）：s ごと */
  const wallTop = (s, side) => { const [x, z] = toW(s, side * (N.half + N.wall / 2)); return Math.max(base(x, z), B.cut) + 0.35; };
  // 切り通しの左右の壁（1 m ごとに区切る。上の高さが外の地面に合わせて変わる）
  const notchEnd = { '-1': N.s0, '1': N.s0 };
  for (const side of [-1, 1]) {
    let s = N.s1;
    // 外の地面が床より 0.25 m 以上高い所まで（口の方は地面が低いので壁は要らない）
    let sEnd = N.s0;
    for (let q = N.s1; q >= N.s0; q -= 0.25) { if (wallTop(q, side) - 0.35 < B.cut + 0.25) { sEnd = q; break; } }
    notchEnd[String(side)] = sEnd;
    while (s > sEnd + 1e-6) {
      const s2 = Math.max(sEnd, s - 1);
      wseg(s, side * N.half, s2, side * N.half, N.wall / 2, -5, Math.max(wallTop(s, side), wallTop(s2, side)) - 0.15, 'notch');
      s = s2;
    }
  }
  // 扉の面の壁（扉の左右。上の高さは外の地面に合わせる）
  /** 扉の面の上の高さ（外＝山の側の地面 + 0.4） */
  const faceTop = (t) => { const [x, z] = toW(doorS + N.wall / 2, t); return Math.max(base(x, z), B.door.h + 0.6) + 0.4; };
  for (const side of [-1, 1]) {
    const t0 = B.door.w / 2 + 0.05, t1 = N.half + N.wall / 2;
    for (let t = t0; t < t1 - 1e-6; t += 1) { const t2 = Math.min(t1, t + 1); wseg(doorS, side * t, doorS, side * t2, N.wall / 2, -5, Math.max(faceTop(side * t), faceTop(side * t2)) - 0.2, 'face'); }
  }
  // 扉の戸板（2 枚。鉄）：左は外へ開ききって壁に沿う・右は 130 度開いて切り通しへ出ている（当たる）。hinge：蝶番（s, t）・dir：戸板の向き
  // 入口の鉄の戸 2 枚：閉めてある（2026-12-22。利用者の指示「秘密基地からガソリンスタンドに行くことが出来る扉を閉じる（壁などを破壊できるものはそれを破壊出来る）」。
  //   前は左が開ききり・右が 130 度開いていた）。壊れる仕組みは game/wood.js（種類 iron。world/bunker.js の gate）。
  //   戸は扉の面の張り出した枠（0.3 m）の前に付く。人を止める壁の線は 1 本（gateWall。壊れたら off＝wallResolve が見ない）
  const leaves = [
    { hinge: [doorS - N.wall / 2, -B.door.w / 2], open: 0, side: -1 },
    { hinge: [doorS - N.wall / 2, B.door.w / 2], open: 0, side: 1 },
  ].map((q) => { const a = q.open * DEG; return { ...q, dir: [-Math.sin(a), q.side * -Math.cos(a)], w: B.door.w / 2, h: B.door.h - 0.08, thick: 0.22 }; });
  const gateS = doorS - N.wall / 2 - 0.41;   // 閉じた戸の厚みの真ん中（world/bunker.js の戸板の置き場所と同じ）
  wseg(gateS, -B.door.w / 2 - 0.2, gateS, B.door.w / 2 + 0.2, 0.13, -1, B.door.h, 'gate');
  const gateWall = walls[walls.length - 1];
  // 通路の左右の壁（部屋の出入り口を空ける）
  for (const side of [-1, 1]) {
    const gaps = B.rooms.filter((r) => Math.sign(r.t0 + r.t1) === side).map((r) => [r.door - B.roomDoor / 2, r.door + B.roomDoor / 2]);
    if (side < 0 && lab) gaps.push([lab.vest.door - lab.vest.doorW / 2, lab.vest.door + lab.vest.doorW / 2]);   // 造獸所の前室の扉
    gaps.sort((p, q) => p[0] - q[0]);
    let s = hallS0 - 0.3;
    for (const [g0, g1] of gaps) { wseg(s, side * (Hl.half + Hl.wall / 2), g0, side * (Hl.half + Hl.wall / 2), Hl.wall / 2, -1, Hl.ceil + 0.2, 'hall'); s = g1; }
    // 縦穴の壁まで（縦穴の壁の外の面で止める）
    const tW = Hl.half + Hl.wall / 2, sEnd = -Math.sqrt(Math.max(0, (Sh.rOut + Sh.wall) ** 2 - tW * tW)) + 0.2;
    wseg(s, side * tW, sEnd, side * tW, Hl.wall / 2, -1, Hl.ceil + 0.2, 'hall');
  }
  // 部屋の壁（通路の側は上の通路の壁）
  for (const r of B.rooms) {
    const out = r.t0 > 0 ? r.t1 + Hl.wall / 2 : r.t0 - Hl.wall / 2, inn = r.t0 > 0 ? r.t0 - Hl.wall / 2 : r.t1 + Hl.wall / 2;
    wseg(r.s0 - Hl.wall / 2, inn, r.s0 - Hl.wall / 2, out, Hl.wall / 2, -1, B.roomCeil + 0.2, 'room');
    wseg(r.s1 + Hl.wall / 2, inn, r.s1 + Hl.wall / 2, out, Hl.wall / 2, -1, B.roomCeil + 0.2, 'room');
    wseg(r.s0 - Hl.wall / 2, out, r.s1 + Hl.wall / 2, out, Hl.wall / 2, -1, B.roomCeil + 0.2, 'room');
  }
  // 縦穴の壁（通路の出入り口を空ける）：32 の辺
  const ring = (R, h, y0, y1, from, to, kind, n = 32) => {
    // from〜to（度）の弧を n 分の 1 周ごとの線分に
    const span = mod(to - from, 360) || 360, k = Math.max(1, Math.round((span / 360) * n));
    for (let i = 0; i < k; i++) {
      const p0 = (from + (span * i) / k) * DEG, p1 = (from + (span * (i + 1)) / k) * DEG;
      const L = (p) => [-Math.cos(p) * R, Math.sin(p) * R];   // phi → (s, t)
      const [s0, t0] = L(p0), [s1, t1] = L(p1);
      wseg(s0, t0, s1, t1, h, y0, y1, kind);
    }
  };
  // 外の壁：底の出入り口のまわりは扉の高さより上だけ
  ring(Sh.rOut + Sh.wall / 2, Sh.wall / 2, Sh.y0 - 1, Sh.y1 - 0.1, openHalf, -openHalf, 'shaft');
  ring(Sh.rOut + Sh.wall / 2, Sh.wall / 2, Hl.ceil - 0.2, Sh.y1 - 0.1, -openHalf, openHalf, 'shaft', 32);
  // 井の手すり（階段の上の人だけ。底にいる人は井の中を歩ける）
  ring(Sh.rIn - 0.04, 0.04, 0.7, Sh.y1 + 1.2, 0, 360, 'rail', 40);
  // 1 周目の低い所（階段の下をくぐれない）：井のふちと、低い所の終わりの縦の壁（底にいる人だけ）
  ring(Sh.rIn - 0.04, 0.04, Sh.y0 - 1, 0.6, Sh.start + 8, lowEnd, 'wedge', 40);
  {
    const p = lowEnd * DEG, L = (R) => [-Math.cos(p) * R, Math.sin(p) * R];
    const [s0, t0] = L(Sh.rIn), [s1, t1] = L(Sh.rOut);
    wseg(s0, t0, s1, t1, 0.15, Sh.y0 - 1, 0.6, 'wedge');
  }
  // 上の踊り場の終わり（落ちないように）と、縦坑舎の床から縦穴へ落ちないための手すり（踊り場の所だけ空ける）
  {
    const p = (Sh.start + Sh.landing) * DEG, L = (R) => [-Math.cos(p) * R, Math.sin(p) * R];
    const [s0, t0] = L(Sh.rIn), [s1, t1] = L(Sh.rOut + 0.1);
    wseg(s0, t0, s1, t1, 0.08, Sh.y1 - 0.6, Sh.y1 + 1.5, 'landing');
  }
  ring(Ho.parapet, 0.15, Sh.y1 - 0.6, Sh.y1 + 1.5, Sh.start + Sh.landing - 3, Sh.start + 4, 'parapet', 40);
  // 縦坑舎の壁（扉を空ける）
  const doorHalf = (Math.asin(Ho.doorW / 2 / Ho.r) / DEG);
  ring(Ho.r + Ho.wall / 2, Ho.wall / 2, Sh.y1 - 1, Sh.y1 + Ho.h + 0.5, Ho.door + doorHalf, Ho.door - doorHalf, 'house', 40);

  // 造獸所の壁
  for (const w of lab?.walls || []) wseg(w.s0, w.t0, w.s1, w.t1, w.h, w.y0, w.y1, w.kind);

  // 線分の格子（8 m）
  const WCELL = 8, wgrid = new Map(), wkey = (i, j) => i * 4096 + j;
  for (const w of walls) {
    const r = w.h + 1;
    for (let i = Math.floor((Math.min(w.a[0], w.b[0]) - r) / WCELL); i <= Math.floor((Math.max(w.a[0], w.b[0]) + r) / WCELL); i++)
      for (let j = Math.floor((Math.min(w.a[1], w.b[1]) - r) / WCELL); j <= Math.floor((Math.max(w.a[1], w.b[1]) + r) / WCELL); j++) {
        const k = wkey(i, j);
        if (!wgrid.has(k)) wgrid.set(k, []);
        wgrid.get(k).push(w);
      }
  }
  /** 壁から押し出す（world/obstacles.js の場） */
  function wallResolve(p, radius) {
    if (p.y === undefined || p.y === null) return;
    const list = wgrid.get(wkey(Math.floor(p.x / WCELL), Math.floor(p.z / WCELL)));
    if (!list) return;
    for (let it = 0; it < 2; it++) {
      for (const w of list) {
        if (w.off || p.y < w.y0 || p.y > w.y1) continue;   // off：壊れた入口の鉄の戸
        const ex = w.b[0] - w.a[0], ez = w.b[1] - w.a[1], L2 = ex * ex + ez * ez || 1;
        const k = Math.min(1, Math.max(0, ((p.x - w.a[0]) * ex + (p.z - w.a[1]) * ez) / L2));
        const qx = w.a[0] + ex * k, qz = w.a[1] + ez * k;
        const dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz), min = radius + w.h;
        if (d < min) {
          if (d > 1e-6) { p.x = qx + (dx / d) * min; p.z = qz + (dz / d) * min; }
          else { const L = Math.sqrt(L2); p.x = qx - (ez / L) * min; p.z = qz + (ex / L) * min; }
        }
      }
    }
  }

  /** 三人称のカメラを置いてよい所（中の空いた所の、壁・天井から 0.25 m 内） */
  const camOk = (x, y, z) => voidAt(x, y, z, 0.25);
  /** 今いる所の名前（地下壕・造獸所とその部屋。外なら null。match-session.js の知らせ） */
  function nameAt(x, z, y) {
    if (y === null || y === undefined) return null;
    const dx = x - S.x, dz = z - S.z;
    if (Math.abs(dx) > 70 || Math.abs(dz) > 70) return null;
    const [s, t] = toL(x, z);
    const n = lab ? lab.nameAt(s, t, y) : null;
    if (n) return n;
    return inside(x, z, y) > 0.3 && y < Sh.y1 - 0.5 ? B.name : null;
  }

  return {
    ...B, S, u, v, toW, toL, phiOf, pitch, lowEnd, openHalf, hallS0, doorS, notchEnd, wallTop, faceTop,
    carve, holeAt, patchAt, notchCells, area, layer, voidAt, inside, dark, camOk, walls, wallResolve, boxes, leaves, gateS, gateWall,
    stairU, onLanding, lab, nameAt,
    /** 縦穴の階段の、道のり（0〜1）の所：{ x, z, y, phi }（真ん中の線。半径は rIn と rOut の真ん中） */
    stairAt(f, R = (Sh.rIn + Sh.rOut) / 2) {
      const phi = Sh.start + f * Sh.turns * 360, p = phi * DEG;
      const [x, z] = toW(-Math.cos(p) * R, Math.sin(p) * R);
      return { x, z, y: Sh.y0 + pitch * Sh.turns * f, phi: mod(phi, 360) };
    },
    /** 縦坑舎の床の、向き phi（度）・半径 R の所 */
    houseAt(phi, R) { const p = phi * DEG; const [x, z] = toW(-Math.cos(p) * R, Math.sin(p) * R); return { x, z, y: Sh.y1 }; },
  };
}
