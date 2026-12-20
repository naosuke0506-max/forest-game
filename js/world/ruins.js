// 垂冰窟の石段と古蹟（2026-12-20。マップの完成の ③）。形・数・名前は Claude の案（docs/DESIGN.md の「マップ③：垂冰窟と古蹟」）
//   ・垂冰窟の石段：縦穴の壁に沿って 1 周と 4 分の 1 まわって上る、古い石の段（壁から張り出した段・内側の欄干・裂け目の上の石橋・上の門）。
//     道の線・高さ・坂は world/spire-plan.js の stairs（このファイルは形と、床・当たり判定・視線の登録）
//   ・村と同じ入れ物（B）に貯める。切り石（ashlar）と敷石（flags）は大廳の壁と床の画像（読み込み済み＝メモリは増えない。描画命令 +2）
//   ・歩ける面は world/floors.js（石段の坂）。欄干は world/obstacles.js の高さの範囲つきの円（air＝下に物を置ける・下を飛ぶ矢を止めない）。
//     視線は game/sight.js（bot の目・三人称のカメラ・太陽のさえぎり）
import { box, obox, prism, v3 } from './build-kit.js';
import { createRandom } from '../core/random.js';

const STONE = [0.92, 0.95, 1.0];   // 冷えた古い石（少し青い。画像の色は build-kit.js の ashlar・flags で冷たくしてある）
const RIME = [0.93, 0.96, 1.0];    // 霜（段の壁ぎわと欄干の上）
const MOSS = [0.58, 0.64, 0.52];   // 底の近くの苔
const DEG = Math.PI / 180;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * @param {object} B 村の入れ物（build-kit.js の builder）
 * @param {{ land: object, terrain: object, obstacles: object, floors: object, sight?: object, seed: number }} ctx
 */
export function buildRuins(B, { land, rp = null, terrain, obstacles, floors, sight = null, seed = 1 }) {
  const SP = land?.spire;
  if (!SP) return null;
  const rand = createRandom(seed + 977), rnd = () => rand.next();
  const stat = { circles: 0, floors: 0, sight: 0, steps: 0, columns: 0 };
  const footprints = [];
  buildStairs(B, SP, { obstacles, floors, sight, rnd, stat, terrain });
  if (rp) buildKoseki(B, rp, { obstacles, floors, sight, rnd, stat, terrain });
  return { footprints, stat };
}

/** 垂冰窟の石段（段・下の石の腹・内側の欄干・裂け目の上の石橋・上の門） */
function buildStairs(B, SP, { obstacles, floors, sight, rnd, stat, terrain }) {
  const ST = SP.stairs, W = SP.stairs.w ?? 3, cx = SP.x, cz = SP.z;
  const RISE = 0.2;          // 段の高さ（m）
  const DEPTH = 0.85;        // 段の下の石の厚み（段の線から下へ）
  const INTO = 0.35;         // 壁の中へ埋める長さ（壁との間にすき間を作らない）
  const rad = (th) => [Math.cos(th * DEG), 0, Math.sin(th * DEG)];
  const tan = (th) => [-Math.sin(th * DEG), 0, Math.cos(th * DEG)];
  const P = (th, r, y) => [cx + Math.cos(th * DEG) * r, y, cz + Math.sin(th * DEG) * r];
  const rIn = (th) => SP.Rw(th) - 0.08 - W;      // 内側の縁（縦穴の真ん中の側）
  const rOut = (th) => SP.Rw(th) + INTO;          // 外側（壁の中まで）
  const yTop = ST.yTop;
  // 石の色：下ほど苔、上ほど霜。段ごとに少しずつ違う
  const tone = (y, k = 1) => {
    const c = mix(mix(MOSS, STONE, clamp01((y - 1) / 6)), RIME, 0.35 * clamp01((y - 18) / 24));
    return [c[0] * k, c[1] * k, c[2] * k];
  };

  // ---- 区切り：平らな所（始めの 1.2 m・踊り場・上の端）と、その間の坂 ----
  const flats = [[0, 1.2], ...ST.flats.map(([a, b]) => [a, Math.min(b, ST.length)])].sort((a, b) => a[0] - b[0]);
  const pieces = [];   // { s0, s1, flat }
  let s = 0;
  for (const [a, b] of flats) {
    if (a > s + 1e-3) pieces.push({ s0: s, s1: a, flat: false });
    pieces.push({ s0: a, s1: b, flat: true });
    s = b;
  }
  if (s < ST.length - 1e-3) pieces.push({ s0: s, s1: ST.length, flat: false });

  // ---- 段（踏み面・蹴上げ・内側の面・下の腹） ----
  const bridgeK = (th) => {   // 裂け目の上の石橋：0（端）〜1（真ん中）
    const [b0, b1] = ST.bridgeTh;
    return th <= b0 || th >= b1 ? -1 : Math.sin(((th - b0) / (b1 - b0)) * Math.PI);
  };
  /** 段の下の腹の深さ（石橋の所はアーチ：端は深く、真ん中は薄い） */
  const depthAt = (th) => { const k = bridgeK(th); return k < 0 ? DEPTH : 0.75 + 3.4 * (1 - k) ** 2; };
  const tread = (thA, thB, y, yLineA, yLineB, shadeK) => {
    const nA = Math.max(1, Math.ceil(Math.abs(thB - thA) / 3));   // 3° ごとに分ける（踊り場は長い）
    for (let i = 0; i < nA; i++) {
      const a = thA + ((thB - thA) * i) / nA, b = thA + ((thB - thA) * (i + 1)) / nA;
      const ya = yLineA + ((yLineB - yLineA) * i) / nA, yb = yLineA + ((yLineB - yLineA) * (i + 1)) / nA;
      const onB = bridgeK((a + b) / 2) >= 0;
      const ro = (t) => (onB ? SP.Rw(t) - 0.08 : rOut(t));
      // 踏み面
      B.quad('flags', P(a, rIn(a), y), P(a, ro(a), y), P(b, ro(b), y), P(b, rIn(b), y), [0, 1, 0], tone(y, shadeK), [1, 1.06, 1.06, 1]);
      // 内側の面（段の上から腹まで）と、下の腹
      const da = ya - depthAt(a), db = yb - depthAt(b), m = rad((a + b) / 2);
      B.quad('ashlar', P(a, rIn(a), da), P(b, rIn(b), db), P(b, rIn(b), y), P(a, rIn(a), y), v3.mul(m, -1), tone(y, 0.86 * shadeK));
      B.quad('ashlar', P(a, rIn(a), da), P(a, ro(a), da), P(b, ro(b), db), P(b, rIn(b), db), [0, -1, 0], tone(y, 0.6));
      // 石橋の外側の面（裂け目の側。壁が無い）
      if (onB) B.quad('ashlar', P(b, ro(b), db), P(a, ro(a), da), P(a, ro(a), y), P(b, ro(b), y), m, tone(y, 0.8 * shadeK));
    }
  };
  for (const pc of pieces) {
    const A = ST.pathAt(pc.s0), Bp = ST.pathAt(pc.s1);
    if (pc.flat) {
      tread(A.th, Bp.th, A.y + 0.02, A.y, Bp.y, 0.97);
      // 踊り場の端の蹴上げは、次の坂の最初の段が作る
      continue;
    }
    const n = Math.max(1, Math.round((Bp.y - A.y) / RISE));
    const ds = (pc.s1 - pc.s0) / n, h = (Bp.y - A.y) / n;
    for (let k = 0; k < n; k++) {
      const qa = ST.pathAt(pc.s0 + k * ds), qb = ST.pathAt(pc.s0 + (k + 1) * ds);
      const y = A.y + (k + 0.5) * h + 0.02;            // 踏み面：段の真ん中で坂の線と同じ高さ
      const shadeK = 0.9 + 0.16 * rnd();
      tread(qa.th, qb.th, y, qa.y, qb.y, shadeK);
      // 蹴上げ（前の段の踏み面からこの段の踏み面まで）
      const yPrev = k === 0 ? A.y + 0.02 : y - h, th = qa.th, onB = bridgeK(th) >= 0;
      const ro = onB ? SP.Rw(th) - 0.08 : rOut(th);
      B.quad('ashlar', P(th, ro, yPrev), P(th, rIn(th), yPrev), P(th, rIn(th), y), P(th, ro, y), v3.mul(tan(th), -1), tone(y, 0.78 * shadeK));
      stat.steps++;
    }
  }

  // ---- 床（坂）と視線 ----
  if (sight) sight.beginGroup([cx, (ST.yBot + yTop) / 2, cz], [1, 0, 0], [0, 1, 0], [0, 0, 1], SP.R * 2 + 6, yTop - ST.yBot + 8, SP.R * 2 + 6);
  // 歩ける面：30° ずつの扇（world/spire-plan.js の stairs.surfaces。中の高さは石段の線）
  for (const sf of ST.surfaces) { floors.addSurface(sf); stat.floors++; }
  for (const r of ST.ramps) {
    if (sight) {
      // 段の石の塊：坂に沿った箱（厚みは段の下の腹まで）
      const yaw = r.yaw * DEG, f = [Math.sin(yaw), 0, Math.cos(yaw)], L = r.hd * 2;
      const a = v3.norm([f[0] * L, r.y1 - r.y0, f[2] * L]), nn = [Math.cos(yaw), 0, -Math.sin(yaw)], b = v3.cross(nn, a);
      const d = depthAt(r.th);
      sight.addBox([r.cx, (r.y0 + r.y1) / 2 - d / 2, r.cz], a, b[1] < 0 ? v3.mul(b, -1) : b, nn, Math.hypot(L, r.y1 - r.y0), d, r.hw * 2);
      stat.sight++;
    }
  }

  // ---- 欄干（内側。ところどころ崩れて無い。石橋は両側とも） ----
  const PH = 0.8, PT = 0.34;   // 高さ・厚み
  const rail = (th0, th1, side) => {   // side：-1 内側、+1 外側（石橋だけ）
    const rAt = (th) => (side < 0 ? rIn(th) + PT / 2 : SP.Rw(th) - 0.08 - PT / 2);
    const unit = 1.15;   // 1 つの石の長さ（m）
    const r0 = rAt(th0), n = Math.max(1, Math.round(((th1 - th0) * DEG * r0) / unit));
    for (let i = 0; i < n; i++) {
      const a = th0 + ((th1 - th0) * i) / n, b = th0 + ((th1 - th0) * (i + 1)) / n, m = (a + b) / 2;
      const ya = yOnTh(a), yb = yOnTh(b), ym = (ya + yb) / 2;
      // 崩れた所：下が深い池で、橋の上でないところだけ。4 つに 1 つほど
      const below = SP.water?.(...xzAt(m, rAt(m) - 1.2));
      const onB = bridgeK(m) >= 0;
      const roll = rnd();
      if (side < 0 && !onB && below && ym > 3 && roll < 0.22) continue;
      const hgt = side < 0 && !onB && roll < 0.36 ? PH * (0.35 + 0.5 * rnd()) : PH;   // 欠けて低い石
      const pa = P(a, rAt(a), ya), pb = P(b, rAt(b), yb);
      const along = v3.sub(pb, pa), L = Math.hypot(...along) - 0.03, A = v3.norm(along);
      const N = rad(m), Bv = v3.norm(v3.cross(A, N));
      const up = Bv[1] < 0 ? v3.mul(Bv, -1) : Bv;
      const ctr = v3.add(v3.mul(v3.add(pa, pb), 0.5), v3.mul(up, hgt / 2 - 0.1));
      obox(B, 'ashlar', ctr, A, up, N, L, hgt + 0.2, PT, tone(ym + 10, 0.92 + 0.1 * rnd()));
      // 当たり判定：足の高さが石段の高さの近くにいる人だけ
      for (let t = 0.2; t < 1; t += 0.3) {
        const th = a + (b - a) * t, [x, z] = xzAt(th, rAt(th)), y = yOnTh(th);
        obstacles.add(x, z, 0.22, true, { y0: y - 0.7, y1: y + 0.7, air: true }); stat.circles++;
      }
    }
  };
  const thOfS = (s) => ST.pathAt(s).th;
  const yOnTh = (th) => {   // 石段の線の高さ（向き θ。道の線は 1° ごと）
    const k = Math.max(0, Math.min(ST.path.length - 1, th - ST.th0)), i = Math.min(ST.path.length - 2, Math.floor(k)), t = k - i;
    return ST.path[i].y + (ST.path[i + 1].y - ST.path[i].y) * t;
  };
  const xzAt = (th, r) => [cx + Math.cos(th * DEG) * r, cz + Math.sin(th * DEG) * r];
  // 内側：始めの 1.2 m の後から、上の端の手前まで
  rail(thOfS(1.6), thOfS(ST.length - ST.top * 0.2), -1);
  rail(ST.bridgeTh[0] + 0.5, ST.bridgeTh[1] - 0.5, 1);

  // ---- 上の門：台地へ出る所の、2 本の石の柱と横木（盆地からも見える） ----
  {
    const thM = thOfS(ST.length - ST.top / 2), out = rad(thM), t = tan(thM);
    const rr = SP.Rw(thM) + 1.0, [gx, gz] = xzAt(thM, rr);
    const gy = terrain.heightAt(gx, gz);
    const yaw = Math.atan2(out[0], out[2]) / DEG;   // 門の前（外）の向き
    const half = W / 2 + 0.6, PW = 0.85, PHt = 4.8;
    for (const sg of [-1, 1]) {
      const px = gx + t[0] * half * sg, pz = gz + t[2] * half * sg;
      const py = Math.min(terrain.heightAt(px, pz), gy) - 0.4;
      box(B, 'ashlar', px, py, pz, PW, PW, PHt + 0.4 + (gy - py - 0.4), yaw, { shade: tone(yTop, 0.9), grad: [0.8, 1] });
      box(B, 'ashlar', px, gy + PHt, pz, PW + 0.25, PW + 0.25, 0.32, yaw, { shade: tone(yTop, 1), bottom: true });
      obstacles.add(px, pz, PW * 0.62, true); stat.circles++;
      if (sight) { sight.addYawBox(px, py, pz, PW, PW, PHt + (gy - py), yaw); stat.sight++; }
    }
    // 横木（少し傾いた、割れた石）
    const ctr = [gx, gy + PHt + 0.32 + 0.38, gz], L = half * 2 + 1.6;
    const A = v3.norm([t[0], 0.03, t[2]]), N = out, U = v3.norm(v3.cross(N, A));
    obox(B, 'ashlar', ctr, A, U[1] < 0 ? v3.mul(U, -1) : U, N, L, 0.76, 0.95, tone(yTop, 0.95));
    if (sight) { sight.addYawBox(gx, gy + PHt, gz, L, 0.95, 1.1, yaw); stat.sight++; }
  }
  if (sight) sight.endGroup();
}

// ---- 古蹟（台地の上の遺跡）：参道の石畳・石柱・古祠・石碑・石橋。配置は world/ruins-plan.js ----
function buildKoseki(B, rp, { obstacles, floors, sight, rnd, stat, terrain }) {
  const H = terrain.heightAt;
  const tone = (y, g, k = 1) => {   // 足もとは苔、上ほど霜
    const c = mix(mix(MOSS, STONE, clamp01((y - g) / 1.6)), RIME, 0.4 * clamp01((y - g - 2.5) / 4));
    return [c[0] * k, c[1] * k, c[2] * k];
  };
  const solid = (x, z, r, range) => { stat.circles++; return obstacles.add(x, z, r, true, range); };

  // 石柱：台・柱・頭（立っている物）、折れた口、根元だけ、倒れて転がった石（太鼓のような輪切り）
  const column = (x, z, gy, r, h, state, fallYaw, yaw = 0) => {
    stat.columns++;
    const PL = r * 2.4;
    box(B, 'ashlar', x, gy - 0.35, z, PL, PL, 0.7, yaw, { shade: tone(gy, gy, 0.92) });
    const base = gy + 0.35;
    const sh = (0.92 + 0.12 * rnd());
    if (state === 'fallen') {
      prism(B, 'ashlar', [x, base + 0.25, z], [0, 1, 0], 0.5, r, 10, tone(base, gy, sh), { capShade: tone(base, gy, 0.75 * sh) });
      const f = [Math.sin(fallYaw * DEG), 0, Math.cos(fallYaw * DEG)];
      let t = r + 0.9;
      for (let k = 0; k < 3; k++) {
        const len = 1.3 + rnd() * 0.5, a = (fallYaw + (rnd() - 0.5) * 24) * DEG, ax = [Math.sin(a), 0, Math.cos(a)];
        const c = [x + f[0] * (t + len / 2), H(x + f[0] * (t + len / 2), z + f[2] * (t + len / 2)) + r * 0.92, z + f[2] * (t + len / 2)];
        prism(B, 'ashlar', c, ax, len, r, 10, tone(c[1], c[1] - r, sh * 0.95), { capShade: tone(c[1], c[1] - r, 0.7 * sh) });
        for (const o of [-0.3, 0.3]) solid(c[0] + ax[0] * len * o, c[2] + ax[2] * len * o, r + 0.08);
        t += len + 0.15 + rnd() * 0.5;
      }
      solid(x, z, PL * 0.55);
      if (sight) { sight.addCyl(x, z, r, gy, base + 0.5); stat.sight++; }
      return;
    }
    const hh = state === 'stump' ? 0.55 + rnd() * 0.3 : h;
    // 柱：真ん中が少しふくらむ（昔の石柱のように）
    prism(B, 'ashlar', [x, base + hh / 2, z], [0, 1, 0], hh, r, 10, tone(base + hh * 0.6, gy, sh), { caps: state !== 'whole', bulge: hh > 2 ? 0.04 : 0, capShade: tone(base + hh, gy, 0.8 * sh) });
    if (state === 'whole') {
      const top = base + hh;
      prism(B, 'ashlar', [x, top + 0.13, z], [0, 1, 0], 0.26, r * 1.28, 10, tone(top, gy, sh), { capShade: tone(top + 1, gy, sh) });
      box(B, 'ashlar', x, top + 0.26, z, r * 2.7, r * 2.7, 0.34, yaw, { shade: tone(top + 1, gy, 1.02 * sh) });
    } else if (state === 'broken') {
      // 折れた口：斜めに欠けた石を 1 つ載せる
      const top = base + hh, a = rnd() * 6.28, n = v3.norm([Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45]);
      const u = v3.norm(v3.cross(n, [0, 0, 1])), w = v3.cross(n, u);
      obox(B, 'ashlar', [x + Math.cos(a) * r * 0.25, top + 0.12, z + Math.sin(a) * r * 0.25], u, w, n, r * 1.3, r * 1.2, 0.3, tone(top, gy, 0.9 * sh));
      // 折れた先は足もとに転がる
      const d = 1.2 + rnd() * 1.5, b = fallYaw * DEG, cx = x + Math.sin(b) * d, cz = z + Math.cos(b) * d, len = 0.9 + rnd() * 0.6;
      const ax = [Math.cos(b + 1.2), 0, -Math.sin(b + 1.2)];
      prism(B, 'ashlar', [cx, H(cx, cz) + r * 0.92, cz], ax, len, r, 10, tone(H(cx, cz) + r, H(cx, cz), 0.9 * sh));
      solid(cx, cz, r + 0.1);
    }
    solid(x, z, Math.max(r + 0.08, PL * 0.5));
    if (sight) { sight.addCyl(x, z, r, gy, base + hh); stat.sight++; }
  };

  // ---- 参道の石畳（門の外から石橋の東の端まで・石橋の西の道）。石は少し傾き、ところどころ欠けている ----
  const pave = (a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, yaw = Math.atan2(ux, uz) / DEG;
    const T = rp.way.tile, n = Math.max(1, Math.round(L / T)), m = Math.round(rp.way.w / T);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      if (rnd() < 0.07) continue;
      const t = (i + 0.5) * (L / n), l = (j + 0.5 - m / 2) * T + (i % 2 ? T * 0.25 : 0);
      if (Math.abs(l) > rp.way.w / 2) continue;
      const x = a[0] + ux * t + uz * l, z = a[1] + uz * t - ux * l, y = H(x, z);
      // 石は地面から 4〜6 cm だけ出す・すき間は細く（2026-12-20：前は間が広く厚い板で、草の上に浮いた板に見えた）
      box(B, 'flags', x, y - 0.14, z, T * (0.95 + 0.04 * rnd()), (L / n) * (0.95 + 0.04 * rnd()), 0.18 + 0.02 * rnd(), yaw + (rnd() - 0.5) * 3, { shade: tone(y + 0.4, y, 0.85 + 0.2 * rnd()) });
    }
  };
  for (let i = 1; i < rp.pts.length; i++) pave(rp.pts[i - 1], rp.pts[i]);
  pave(rp.west[0], rp.west[1]);

  // ---- 参道の石柱 ----
  for (const c of rp.columns) column(c.x, c.z, H(c.x, c.z), 0.44, c.h, c.state, c.fall, c.yaw);

  // ---- 古祠：二段の台・まわりの柱（南西の角は梁を載せて立つ）・真ん中の祭壇・落ちた梁 ----
  {
    const SH = rp.shrine, g = SH.ground, f = [Math.sin(SH.yaw * DEG), 0, Math.cos(SH.yaw * DEG)], r = [Math.cos(SH.yaw * DEG), 0, -Math.sin(SH.yaw * DEG)];
    const at = (a, b) => [SH.x + r[0] * a + f[0] * b, SH.z + r[2] * a + f[2] * b];
    box(B, 'ashlar', SH.x, SH.low - 0.4, SH.z, SH.d + 1.0, SH.w + 1.0, g + 0.31 - (SH.low - 0.4), SH.yaw, { shade: tone(g, g, 0.86), grad: [0.7, 1] });
    box(B, 'flags', SH.x, g + 0.31, SH.z, SH.d, SH.w, 0.31, SH.yaw, { shade: tone(g + 0.5, g, 0.95) });
    floors.addFloor({ cx: SH.x, cz: SH.z, yaw: SH.yaw, hw: (SH.d + 1.0) / 2, hd: (SH.w + 1.0) / 2, y: g + 0.31 });
    floors.addFloor({ cx: SH.x, cz: SH.z, yaw: SH.yaw, hw: SH.d / 2, hd: SH.w / 2, y: g + 0.62 });
    stat.floors += 2;
    if (sight) { sight.addYawBox(SH.x, SH.low - 0.4, SH.z, SH.d + 1.0, SH.w + 1.0, g + 0.62 - SH.low + 0.4, SH.yaw); stat.sight++; }
    const top = g + 0.62;
    for (const c of SH.columns) column(c.x, c.z, top, SH.colR, c.h, c.state, c.fall, SH.yaw);
    // 梁：立っている柱どうし（となり）
    const whole = SH.columns.filter((c) => c.state === 'whole');
    for (let i = 0; i < whole.length; i++) for (let j = i + 1; j < whole.length; j++) {
      const A = whole[i], Bc = whole[j], d = Math.hypot(A.x - Bc.x, A.z - Bc.z);
      if (d > 3.4) continue;
      const y = top + 0.35 + SH.colH + 0.26 + 0.34;
      const ax = v3.norm([Bc.x - A.x, 0, Bc.z - A.z]), nn = v3.cross(ax, [0, 1, 0]);
      obox(B, 'ashlar', [(A.x + Bc.x) / 2, y + 0.3, (A.z + Bc.z) / 2], ax, [0, 1, 0], nn, d + SH.colR * 2.4, 0.6, 0.72, tone(y + 1, g, 1.0));
      if (sight) { sight.addBox([(A.x + Bc.x) / 2, y + 0.3, (A.z + Bc.z) / 2], ax, [0, 1, 0], nn, d + 0.8, 0.6, 0.72); stat.sight++; }
    }
    // 祭壇
    {
      const [x, z] = at(0, -SH.w * 0.12);
      box(B, 'ashlar', x, top, z, 1.15, 1.9, 1.0, SH.yaw, { shade: tone(top + 1.2, top, 0.95), grad: [0.8, 1] });
      box(B, 'ashlar', x, top + 1.0, z, 1.35, 2.1, 0.16, SH.yaw, { shade: tone(top + 3, top, 1.05) });
      solid(x, z, 1.0);
      if (sight) { sight.addYawBox(x, top, z, 1.35, 2.1, 1.16, SH.yaw); stat.sight++; }
    }
    // 落ちた梁（台の上に斜めに）
    {
      const [x, z] = at(-SH.d * 0.18, SH.w * 0.28), a = (SH.yaw + 25) * DEG, ax = [Math.sin(a), 0.08, Math.cos(a)];
      obox(B, 'ashlar', [x, top + 0.32, z], v3.norm(ax), [0, 1, 0], v3.norm(v3.cross(ax, [0, 1, 0])), 3.1, 0.6, 0.7, tone(top + 2, top, 0.92));
      for (const o of [-1, 0, 1]) solid(x + Math.sin(a) * o * 1.1, z + Math.cos(a) * o * 1.1, 0.42);
    }
  }

  // ---- 石碑 ----
  for (const st of rp.stelae) {
    const y = H(st.x, st.z), a = st.yaw * DEG, f = [Math.sin(a), 0, Math.cos(a)], r = [Math.cos(a), 0, -Math.sin(a)];
    const lean = st.lean * DEG, up = v3.norm([f[0] * Math.sin(lean), Math.cos(lean), f[2] * Math.sin(lean)]);
    box(B, 'ashlar', st.x, y - 0.3, st.z, st.w + 0.5, st.t + 0.5, 0.5, st.yaw, { shade: tone(y, y, 0.85) });
    obox(B, 'ashlar', [st.x + up[0] * (st.h / 2 + 0.2), y + 0.2 + up[1] * st.h / 2, st.z + up[2] * (st.h / 2 + 0.2)], r, up, v3.norm(v3.cross(r, up)), st.w, st.h, st.t, tone(y + st.h, y, 0.95));
    solid(st.x, st.z, Math.max(st.w, st.t) * 0.55);
    if (sight) { sight.addYawBox(st.x, y, st.z, st.w, st.t, st.h, st.yaw); stat.sight++; }
  }

  // ---- 石橋：床・両端の坂・アーチ・アーチの上の壁・岸の台・欄干（南の真ん中は崩れている） ----
  {
    const BR = rp.bridge, D = [BR.dir[0], 0, BR.dir[1]], N = [BR.dir[1], 0, -BR.dir[0]], U = [0, 1, 0];
    const at = (t, l = 0) => [BR.from[0] + BR.dir[0] * t + N[0] * l, BR.from[1] + BR.dir[1] * t + N[2] * l];
    const RAMP = 2.4, y = BR.y, TH = 0.5;
    const g0 = H(...at(0)), g1 = H(...at(BR.len));
    // 床
    {
      const t0 = RAMP, t1 = BR.len - RAMP, [x, z] = at((t0 + t1) / 2);
      obox(B, 'flags', [x, y - TH / 2, z], D, U, N, t1 - t0, TH, BR.w, tone(y, y - 2, 0.96));
      floors.addFloor({ cx: x, cz: z, yaw: BR.yaw, hw: BR.w / 2, hd: (t1 - t0) / 2 + 0.05, y }); stat.floors++;
      for (const [ta, tb, ya, yb] of [[0, RAMP, g0, y], [BR.len - RAMP, BR.len, y, g1]]) {
        const [mx, mz] = at((ta + tb) / 2), A = v3.norm([D[0] * (tb - ta), yb - ya, D[2] * (tb - ta)]), Bu = v3.cross(N, A);
        obox(B, 'flags', [mx, (ya + yb) / 2 - TH / 2, mz], A, Bu[1] < 0 ? v3.mul(Bu, -1) : Bu, N, Math.hypot(tb - ta, yb - ya) + 0.05, TH, BR.w, tone(y, y - 2, 0.94));
        floors.addRamp({ cx: mx, cz: mz, yaw: BR.yaw, hw: BR.w / 2, hd: (tb - ta) / 2, y0: ya, y1: yb }); stat.floors++;
      }
      if (sight) { sight.addBox([x, y - TH / 2, z], D, U, N, t1 - t0, TH, BR.w); stat.sight++; }
    }
    // アーチ（円の弧）。弧の高さから円の半径を決める
    const S = BR.span, rise = BR.rise, yS = BR.surface + 0.25, Rc = (S * S / 4 + rise * rise) / (2 * rise), cy = yS + rise - Rc;
    const tA = BR.mid - S / 2, tB = BR.mid + S / 2, ph = Math.asin((S / 2) / Rc), NV = 11, RING = 0.55;
    for (let k = 0; k < NV; k++) {
      const a0 = -ph + (2 * ph * k) / NV, a1 = -ph + (2 * ph * (k + 1)) / NV, am = (a0 + a1) / 2;
      const tm = BR.mid + Math.sin(am) * (Rc + RING / 2), ym = cy + Math.cos(am) * (Rc + RING / 2);
      const [x, z] = at(tm), tg = v3.norm([D[0] * Math.cos(am), -Math.sin(am), D[2] * Math.cos(am)]), rd = v3.cross(N, tg);
      obox(B, 'ashlar', [x, ym, z], tg, rd[1] < 0 ? v3.mul(rd, -1) : rd, N, (a1 - a0) * (Rc + RING) + 0.02, RING, BR.w - 0.04, tone(ym, yS, 0.9 + 0.08 * (k % 2)));
    }
    // アーチの上の壁（両側の面）と、岸の台
    const extra = (t) => cy + Math.sqrt(Math.max(0, (Rc + RING) ** 2 - (t - BR.mid) ** 2));
    for (const side of [-1, 1]) {
      const l = side * BR.w / 2, nrm = v3.mul(N, side);
      for (let t = tA; t < tB - 1e-6; t += 0.5) {
        const ta = t, tb = Math.min(tB, t + 0.5), [xa, za] = at(ta, l), [xb, zb] = at(tb, l);
        const ya = extra(ta), yb = extra(tb);
        if (y - TH - Math.min(ya, yb) < 0.02) continue;
        B.quad('ashlar', [xa, ya, za], [xb, yb, zb], [xb, y - TH, zb], [xa, y - TH, za], nrm, tone(y - 1, yS, 0.84));
      }
    }
    for (const [ta, tb] of [[RAMP * 0.6, tA + 0.3], [tB - 0.3, BR.len - RAMP * 0.6]]) {
      if (tb - ta < 0.3) continue;
      const [x, z] = at((ta + tb) / 2), gl = Math.min(H(...at(ta)), H(...at(tb)), yS) - 0.5;
      obox(B, 'ashlar', [x, (gl + y - TH) / 2, z], D, U, N, tb - ta, y - TH - gl, BR.w + 0.3, tone(y - 1, gl, 0.82));
      // 岸の台の下を人が通り抜けないように（床の上にいる人には当てない）
      for (let t = Math.max(ta, RAMP); t <= Math.min(tb, BR.len - RAMP); t += 0.6) for (let l = -BR.w / 2 + 0.3; l <= BR.w / 2 - 0.3 + 1e-6; l += 0.7) {
        const [px, pz] = at(t, l);
        solid(px, pz, 0.4, { y0: -Infinity, y1: y - 0.6 });
      }
      if (sight) { sight.addBox([x, (gl + y - TH) / 2, z], D, U, N, tb - ta, y - TH - gl, BR.w + 0.3); stat.sight++; }
    }
    // 欄干（高さ 0.75 m）。南の側の真ん中の 2 つは崩れて無い（川へ落ちられる）
    const PH = 0.75, PT = 0.32, unit = 1.2;
    for (const side of [-1, 1]) {
      const l = side * (BR.w / 2 - PT / 2), n = Math.round((BR.len - 3) / unit);
      for (let i = 0; i < n; i++) {
        const ta = 1.5 + i * ((BR.len - 3) / n), tb = ta + (BR.len - 3) / n, tm = (ta + tb) / 2;
        if (side > 0 && Math.abs(tm - BR.mid) < unit) continue;   // 崩れた所
        const yb = (t) => (t < RAMP ? g0 + (y - g0) * (t / RAMP) : t > BR.len - RAMP ? g1 + (y - g1) * ((BR.len - t) / RAMP) : y);
        const ya = yb(ta), yc = yb(tb), [xa, za] = at(ta, l), [xc, zc] = at(tb, l);
        const A = v3.norm([xc - xa, yc - ya, zc - za]), Bu = v3.cross(N, A), up = Bu[1] < 0 ? v3.mul(Bu, -1) : Bu;
        const hgt = rnd() < 0.2 ? PH * 0.55 : PH;
        obox(B, 'ashlar', [(xa + xc) / 2 + up[0] * (hgt / 2), (ya + yc) / 2 + up[1] * (hgt / 2), (za + zc) / 2 + up[2] * (hgt / 2)], A, up, N, Math.hypot(xc - xa, yc - ya, zc - za) - 0.03, hgt, PT, tone(y + 2, y - 2, 0.9 + 0.1 * rnd()));
        for (const u of [0.2, 0.5, 0.8]) {
          const t = ta + (tb - ta) * u, [px, pz] = at(t, l), py = yb(t);
          solid(px, pz, 0.21, { y0: py - 0.7, y1: py + 0.7, air: true });
        }
      }
    }
    // 川に落ちた欄干の石
    for (let k = 0; k < 2; k++) {
      const [x, z] = at(BR.mid + (k ? 1.2 : -0.6), BR.w / 2 + 1.0 + k * 0.8), a = rnd() * 6.28, ax = [Math.cos(a), 0.2, Math.sin(a)];
      obox(B, 'ashlar', [x, BR.surface - 0.2, z], v3.norm(ax), [0, 1, 0], v3.norm(v3.cross(ax, [0, 1, 0])), 1.1, 0.7, 0.34, tone(BR.surface, BR.surface - 1, 0.7));
    }
  }
}
