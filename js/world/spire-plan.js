// 垂冰窟（すいひょうくつ）の形（計算だけ。PlayCanvas に依存しない）。2026-12-20。マップの完成の ③（垂冰窟と古蹟）。
// 利用者の指示（2026-12-19）：「氷柱のようにとんがっている洞窟の遺跡（三階などにつながる）」「螺旋階段状に進む、洞窟の山道で、神殿や遺跡、軍事施設につながる道」
//   「地上からは、それが見える」。形・数・名前は Claude の案（docs/DESIGN.md の「マップ③：垂冰窟と古蹟」）。
// 形：
//   ・縦穴：北の段（古蹟の台地。43 m）の東に開いた、半径 14 m・深さ 42 m の丸い縦穴。上は空へ開いている（底へ空の光が落ちる）
//   ・裂け目：盆地の崖のふもとから縦穴の底へ、崖を縦に割った細い谷（幅 4.6〜7.6 m。上も空へ開いている）。盆地から見える
//   ・底：池（深さ 3.4 m。上から落ちても泳げる深さ）と、裂け目の口の前の浜（乾いた岩）、壁ぎわの岩の棚
//   ・石段：壁に沿って 1 周と 4 分の 1 まわって上る古い石段（幅 3 m・踊り場 2 つ）。2 周目で裂け目の上を石の橋で渡り、
//     西（古蹟の真ん中の方）で台地の上へ出る
// 地面の高さ（world/landform.js の heightAt）は、縦穴と裂け目の中を底の高さにする（上が空へ開いているので、洞窟の「地面の下の層」は使わない）。
//   壁の当たり判定（wall）・石段（stairs。world/floors.js の坂）・池（water）・地面の網を抜く所（holeAt・patchAt）・木や草を置かない所（area）もここで決める
import { fbm } from '../core/random.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;

/** 数（Claude の案） */
export const SPIRE = {
  name: '垂冰窟',
  a: 168, r: 178,          // 縦穴の真ん中：向き（度。atan2(x, z)：180 が北）と、マップの真ん中からの距離（北の段の上）
  R: 14, wob: 0.9,         // 壁の半径と、向きによる揺れ（±m）
  floor: 0.9,              // 底の浜（裂け目の口の前）の高さ
  shelf: 0.55,             // 石段の下の岩の棚の高さ
  // 池：水面・深さ・壁から池の縁まで（m）・浜の所で縁を引っ込める長さ・浜の広がり（裂け目の向きから ±度）
  pool: { surface: 0.1, depth: 3.4, inset: 1.8, beach: 8.5, beachA: 34 },
  // 裂け目の真ん中の線：縦穴の真ん中から外（盆地の方）へ d m、横へ lat m の点を通る。hw：幅の半分（縦穴の側 → 口）
  gorge: { d: [-3, 6, 17, 31, 47], lat: [0, 1.3, -1.8, 0.6, 0.2], hw: [3.0, 2.4, 2.3, 2.9, 3.8] },
  // 石段：幅・始まり（裂け目の向きから何度先）・上る角度（度。450 = 1 周と 4 分の 1）・踊り場（[道のりの割合, 長さ m]）・上の踊り場の長さ
  stairs: { w: 3.0, start: 24, span: 450, landings: [[0.33, 4.2], [0.66, 4.2]], top: 3.6, seg: 5 },
  hole: 2.2,               // 地面の網を抜く広さ（壁の外へ m。抜いた所は world/spire.js が細かい地面を作る）
};

/**
 * @param {number} seed 種
 * @param {(x: number, z: number) => number} base 縦穴を掘る前の地面の高さ（world/landform.js の、川と洞窟の口を掘った後）
 * @param {{ size: number, seg: number }} grid 地面の網の一辺と分割数（world/terrain.js と同じ。抜く升を決める）
 */
export function createSpirePlan(seed, base, { size = 640, seg = 256 } = {}) {
  const S = SPIRE;
  const cx = Math.sin(S.a * DEG) * S.r, cz = Math.cos(S.a * DEG) * S.r;
  // 角度 θ は atan2(z - cz, x - cx)（度）。裂け目の向き：縦穴の真ん中からマップの真ん中（盆地）の方
  const thG = Math.atan2(-cz, -cx) / DEG;
  const ux = -cx / Math.hypot(cx, cz), uz = -cz / Math.hypot(cx, cz);   // 外（盆地）へ
  const lx = uz, lz = -ux;                                                // 横
  const mod360 = (a) => ((a % 360) + 360) % 360;
  /** 壁の半径（向きθで揺れる。当たり判定と見た目の、壁の基準の面） */
  const Rw = (th) => {
    const a = th * DEG;
    return S.R + S.wob * (2 * fbm(Math.cos(a) * 1.4 + 5, Math.sin(a) * 1.4 - 3, seed + 701, 3) - 1) + 0.25 * Math.sin(a * 7 + 1.1);
  };

  // ---- 裂け目の真ん中の線（なめらかに）と、幅の半分 ----
  const G = S.gorge;
  const ctrl = G.d.map((d, i) => [cx + ux * d + lx * G.lat[i], cz + uz * d + lz * G.lat[i]]);
  const gpts = [];
  {
    const P = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]];
    for (let i = 1; i < P.length - 2; i++) {
      const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 1.0));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        const c = (j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
        gpts.push([c(0), c(1)]);
      }
    }
    gpts.push(ctrl[ctrl.length - 1]);
  }
  const gs = new Float32Array(gpts.length);
  for (let i = 1; i < gpts.length; i++) gs[i] = gs[i - 1] + Math.hypot(gpts[i][0] - gpts[i - 1][0], gpts[i][1] - gpts[i - 1][1]);
  const gLen = gs[gs.length - 1];
  /** 裂け目の幅の半分（s：縦穴の側からの道のり） */
  const hwAt = (s) => {
    const f = Math.min(G.hw.length - 1.0001, Math.max(0, (s / gLen) * (G.hw.length - 1))), i = Math.floor(f), t = f - i;
    return lerp(G.hw[i], G.hw[i + 1], t * t * (3 - 2 * t)) + 0.35 * (fbm(s * 0.15, 2.3, seed + 711) - 0.5);
  };
  /** 裂け目の線に一番近い所：{ d（距離）, s（道のり）, side（左右の符号）} */
  function gNear(x, z) {
    let bd = Infinity, bs = 0, side = 1;
    for (let i = 0; i < gpts.length - 1; i++) {
      const ax = gpts[i][0], az = gpts[i][1], dx = gpts[i + 1][0] - ax, dz = gpts[i + 1][1] - az;
      const L2 = dx * dx + dz * dz || 1;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / L2));
      const px = ax + dx * t - x, pz = az + dz * t - z, d = Math.hypot(px, pz);
      if (d < bd) { bd = d; bs = gs[i] + t * (gs[i + 1] - gs[i]); side = (dx * (z - az) - dz * (x - ax)) >= 0 ? 1 : -1; }
    }
    return { d: bd, s: bs, side };
  }
  // 裂け目の口（盆地の側の端）の床の高さ：その場所の地面
  const mouthY = base(...gpts[gpts.length - 1]);

  // ---- 範囲（距離の場。負は中） ----
  const BB = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const [x, z] of gpts) { BB.x0 = Math.min(BB.x0, x); BB.x1 = Math.max(BB.x1, x); BB.z0 = Math.min(BB.z0, z); BB.z1 = Math.max(BB.z1, z); }
  const RM = S.R + S.wob + 0.5;
  BB.x0 = Math.min(BB.x0 - 6, cx - RM); BB.x1 = Math.max(BB.x1 + 6, cx + RM); BB.z0 = Math.min(BB.z0 - 6, cz - RM); BB.z1 = Math.max(BB.z1 + 6, cz + RM);
  const PAD = 12;   // 範囲の外とみなす遠さ（m）
  const far = (x, z) => x < BB.x0 - PAD || x > BB.x1 + PAD || z < BB.z0 - PAD || z > BB.z1 + PAD;
  const thOf = (x, z) => Math.atan2(z - cz, x - cx) / DEG;
  const sdPit = (x, z) => Math.hypot(x - cx, z - cz) - Rw(thOf(x, z));
  const sdGorge = (x, z) => { const q = gNear(x, z); return q.d - hwAt(q.s); };
  /** 縦穴と裂け目の中から外へ（m。負は中）。遠い所は大きな数 */
  const sd = (x, z) => (far(x, z) ? 99 : Math.min(sdPit(x, z), sdGorge(x, z)));

  // ---- 池の縁と底 ----
  const PL = S.pool;
  const beachK = (th) => { const d = Math.abs(((th - thG + 540) % 360) - 180); return 1 - smooth(PL.beachA * 0.55, PL.beachA, d); };
  /** 池の縁の半径（向きθ） */
  const poolR = (th) => Rw(th) - PL.inset - PL.beach * beachK(th) + 0.4 * (fbm(Math.cos(th * DEG) * 3 + 9, Math.sin(th * DEG) * 3, seed + 721) - 0.5);
  const bump = (x, z) => (fbm(x * 0.35, z * 0.35, seed + 731) - 0.5);
  /** 縦穴と裂け目の底の高さ（中の地点で） */
  function floorAt(x, z) {
    if (sdPit(x, z) < 0) {
      const r = Math.hypot(x - cx, z - cz), th = thOf(x, z), pr = poolR(th);
      if (r < pr + 0.05) {
        // 池の底：縁から 1 m で深さいっぱい（石段から落ちても、深い水に落ちる）
        return PL.surface + 0.2 - (PL.depth + 0.2) * smooth(pr + 0.05, pr - 1.0, r) + bump(x, z) * 0.5 * smooth(pr - 1, pr - 3, r);
      }
      // 乾いた所：浜（裂け目の口の前）は床の高さ、壁ぎわは岩の棚。池の縁から上る
      const dry = lerp(S.shelf, S.floor, beachK(th));
      return lerp(PL.surface + 0.25, dry, smooth(pr, pr + 1.8, r)) + bump(x, z) * 0.35;
    }
    const q = gNear(x, z);
    const t = Math.min(1, Math.max(0, q.s / gLen));
    return lerp(S.floor, Math.min(mouthY, S.floor + 3), smooth(0, 1, t)) + bump(x, z) * 0.3 * (1 - t);
  }
  /** 地面の高さを掘る（縦穴と裂け目の中は底の高さ。外はそのまま） */
  function carve(x, z, h) {
    if (far(x, z)) return h;
    if (sd(x, z) >= 0) return h;
    return Math.min(h, floorAt(x, z));
  }
  /** 池の水：{ surface, hw, d, s, pool: true } か null */
  function water(x, z) {
    if (far(x, z)) return null;
    const r = Math.hypot(x - cx, z - cz);
    if (r > S.R + S.wob + 1) return null;
    return r < poolR(thOf(x, z)) + 0.35 ? { surface: PL.surface, hw: 99, d: 0, s: 0, pool: true } : null;
  }

  // ---- 石段：壁に沿う線（1° ごと）。踊り場は平ら、ほかは同じ勾配 ----
  const ST = S.stairs;
  const th0 = thG + ST.start, th1 = th0 + ST.span;
  const path = [];
  for (let k = 0; k <= ST.span; k++) {
    const th = th0 + k, r = Rw(th) - ST.w / 2 - 0.08;
    path.push({ th, r, x: cx + Math.cos(th * DEG) * r, z: cz + Math.sin(th * DEG) * r, s: 0 });
  }
  for (let k = 1; k < path.length; k++) path[k].s = path[k - 1].s + Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
  const pLen = path[path.length - 1].s;
  const last = path[path.length - 1];
  // 上の端：壁の外 1 m の地面（台地）の高さにそろえる
  const yTop = base(cx + Math.cos(th1 * DEG) * (Rw(th1) + 1.2), cz + Math.sin(th1 * DEG) * (Rw(th1) + 1.2));
  const yBot = S.floor + 0.12;
  // 平らな所（道のり）：踊り場と上の端
  const flats = ST.landings.map(([f, L]) => [f * pLen - L / 2, f * pLen + L / 2]);
  flats.push([pLen - ST.top, pLen + 1]);
  const flatLen = flats.reduce((a, [p, q]) => a + Math.min(q, pLen) - p, 0);
  const grade = (yTop - yBot) / (pLen - flatLen - 1.2);
  /** 石段の上の高さ（道のり s）。始めの 1.2 m は浜の上の平らな所 */
  const stairY = (s) => {
    let run = Math.max(0, Math.min(s, pLen) - 1.2);
    for (const [p, q] of flats) if (s > p) run -= Math.min(s, q) - p;
    return yBot + grade * Math.max(0, run);
  };
  for (const p of path) p.y = stairY(p.s);
  /** 道のり s の石段の点 */
  const pathAt = (s) => {
    const f = Math.min(path.length - 1.0001, Math.max(0, (s / pLen) * (path.length - 1)));
    let i = Math.floor(f);
    while (i < path.length - 2 && path[i + 1].s < s) i++;
    while (i > 0 && path[i].s > s) i--;
    const a = path[i], b = path[i + 1], t = Math.min(1, Math.max(0, (s - a.s) / ((b.s - a.s) || 1)));
    return { th: lerp(a.th, b.th, t), r: lerp(a.r, b.r, t), x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), y: stairY(s), s };
  };
  // 裂け目の上を渡る所（2 周目）：裂け目の向きのまわり ±(裂け目の幅の角度＋余り)
  const gHalfA = (Math.asin(Math.min(0.95, (hwAt(0) + 0.6) / S.R)) / DEG) + 4;
  const bridgeTh = [thG + 360 - gHalfA, thG + 360 + gHalfA];
  const onBridge = (th) => th >= bridgeTh[0] && th <= bridgeTh[1];
  // 坂（world/floors.js の addRamp）：ST.seg 度ごとの、石段の向きの四角
  const ramps = [];
  for (let th = th0; th < th1 - 1e-6; th += ST.seg) {
    const a = pathAt(path[Math.round(th - th0)].s), b = pathAt(path[Math.min(path.length - 1, Math.round(th - th0 + ST.seg))].s);
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, L = Math.hypot(b.x - a.x, b.z - a.z);
    ramps.push({ cx: mx, cz: mz, yaw: Math.atan2(b.x - a.x, b.z - a.z) / DEG, hw: ST.w / 2, hd: L / 2 + 0.06, y0: a.y, y1: b.y, th: (a.th + b.th) / 2, bridge: onBridge((a.th + b.th) / 2) });
  }

  // 床の面（world/floors.js の addSurface。2026-12-20）：30° ずつの扇。中の高さは石段の線の高さ（向き θ で決まる）。
  //   外の端は壁の中まで（0.4 m）伸ばす（前は 5° ごとの四角で、壁の揺れで四角の向きが変わり、壁ぎわと石橋の外の端にすき間ができて落ちた）
  const RWT = [];
  for (let k = 0; k <= 720; k++) RWT.push(Rw(k * 0.5));
  const RwFast = (th) => { const t = mod360(th) * 2, i = Math.min(719, Math.floor(t)), f = t - i; return lerp(RWT[i], RWT[i + 1], f); };
  const yAtTh = (th) => {
    const k = th - th0;
    if (k < 0 || k > ST.span) return null;
    const i = Math.min(path.length - 2, Math.floor(k)), f = k - i;
    return lerp(path[i].y, path[i + 1].y, f);
  };
  const surfaces = [];
  for (let ta = th0; ta < th1 - 1e-6; ta += 30) {
    const tb = Math.min(th1, ta + 30);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let th = ta; th <= tb + 1e-6; th += 1) for (const r of [Rw(th) - ST.w - 0.3, Rw(th) + 0.6]) {
      const x = cx + Math.cos(th * DEG) * r, z = cz + Math.sin(th * DEG) * r;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    surfaces.push({
      cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, yaw: 0, hw: (x1 - x0) / 2 + 0.2, hd: (z1 - z0) / 2 + 0.2,
      at: (x, z) => {
        const th = ta + mod360(Math.atan2(z - cz, x - cx) / DEG - ta);
        if (th > tb) return null;
        const r = Math.hypot(x - cx, z - cz), rw = RwFast(th);
        if (r < rw - ST.w - 0.08 || r > rw + 0.4) return null;
        return yAtTh(th);
      },
    });
  }

  // ---- 壁の当たり判定（world/obstacles.js の addField）：縦穴と裂け目の中にいる人を、壁の外（岩の中）へ出さない ----
  const grad = (x, z) => { const e = 0.06; return [(sd(x + e, z) - sd(x - e, z)) / (2 * e), (sd(x, z + e) - sd(x, z - e)) / (2 * e)]; };
  /** 位置 p（{x, z, y}）を、半径 radius の円として壁から押し戻す。岩の上（台地・崖の上）にいる人には効かない */
  function wallResolve(p, radius) {
    if (p.y === undefined || p.y === null || far(p.x, p.z)) return;
    const s = sd(p.x, p.z);
    if (s < -radius - 0.02) return;
    // 壁のすぐそば（壁から 0.6 m まで入り込んだ人）だけ押す（2026-12-22）。前は壁から遠い人も押していたので、
    // 崖のふもとの地面や、下の洞窟（上り道 up-a）を歩く人を、縦穴の中へ 10〜37 m も引き込んでいた（「外の決まった所へ飛ばされる」不具合）
    if (s > radius + 0.6) return;
    // 押し出す先が岩の中（その場所の地面が、足から上がれる段差 0.65 m より高い）のときだけ。浅い所（裂け目の口の外・石段の上の端）は止めない
    const [gx, gz] = grad(p.x, p.z), gl = Math.hypot(gx, gz) || 1;
    const ox = p.x + (gx / gl) * (radius + 0.05), oz = p.z + (gz / gl) * (radius + 0.05);
    if (!(base(ox, oz) > p.y + 0.65)) return;
    // 縦穴・裂け目の底にいる人だけ。地上（掘る前の地面の高さ）に立つ人と、底より深い所（地下の洞窟）にいる人は押さない
    if (p.y > base(p.x, p.z) - 0.65) return;
    const ix = p.x - (gx / gl) * (Math.max(0, s) + 0.1), iz = p.z - (gz / gl) * (Math.max(0, s) + 0.1);
    if (p.y < floorAt(ix, iz) - 2.5) return;
    const push = s + radius + 0.02;
    p.x -= (gx / gl) * push; p.z -= (gz / gl) * push;
  }

  // ---- 地面の網を抜く所と、細かい地面を作る所 ----
  const half = size / 2, cell = size / seg;
  /** 地面の網の頂点 (x, z) を抜くか（縦穴と裂け目の中と、その外 hole m） */
  const holeAt = (x, z) => !far(x, z) && sd(x, z) < S.hole;
  const holeV = (ix, iz) => holeAt(-half + ix * cell, -half + iz * cell);
  /** (x, z) を含む地面の網の升が抜かれているか（そこは計算の高さで歩く。world/terrain.js の heightAt） */
  const patchAt = (x, z) => {
    if (far(x, z)) return false;
    const ix = Math.floor((x + half) / cell), iz = Math.floor((z + half) / cell);
    return holeV(ix, iz) || holeV(ix + 1, iz) || holeV(ix, iz + 1) || holeV(ix + 1, iz + 1);
  };
  /** 抜かれた升の一覧（細かい地面を作る。world/spire.js）：[ix, iz] */
  function holedCells() {
    const out = [];
    const i0 = Math.floor((BB.x0 - S.hole - cell + half) / cell), i1 = Math.ceil((BB.x1 + S.hole + cell + half) / cell);
    const j0 = Math.floor((BB.z0 - S.hole - cell + half) / cell), j1 = Math.ceil((BB.z1 + S.hole + cell + half) / cell);
    for (let iz = j0; iz <= j1; iz++) for (let ix = i0; ix <= i1; ix++) if (holeV(ix, iz) || holeV(ix + 1, iz) || holeV(ix, iz + 1) || holeV(ix + 1, iz + 1)) out.push([ix, iz]);
    return out;
  }

  /** 木・草・小物を置かない所（0〜1）：縦穴と裂け目の中と、ふちの 3 m */
  const area = (x, z) => (far(x, z) ? 0 : 1 - smooth(1.2, 3.5, sd(x, z)));
  /** 縦穴の中の暗さ（0〜1。深いほど暗い。main.js が空と太陽の光を弱める） */
  function dark(x, y, z) {
    if (far(x, z) || sd(x, z) > 0.5) return 0;
    const top = base(x, z) > y + 2 ? base(x, z) : yTop;
    return 0.55 * smooth(4, 34, top - y);
  }

  return {
    ...S, x: cx, z: cz, thG, Rw, sd, sdPit, sdGorge, gNear, hwAt, floorAt, carve, water, poolR, beachK, base,
    gorge: { points: gpts, s: gs, length: gLen, mouthY, u: [ux, uz] },
    stairs: { w: ST.w, top: ST.top, path, pathAt, length: pLen, y: stairY, yAtTh, th0, th1, yTop, yBot, grade, ramps, surfaces, bridgeTh, onBridge, flats },
    bbox: BB, wallResolve, holeAt, patchAt, holedCells, area, dark,
    grid: { half, cell, seg },
  };
}
