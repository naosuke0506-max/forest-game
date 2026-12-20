// 垂冰窟の石段と古蹟（2026-12-20。マップの完成の ③）。形・数・名前は Claude の案（docs/DESIGN.md の「マップ③：垂冰窟と古蹟」）
//   ・垂冰窟の石段：縦穴の壁に沿って 1 周と 4 分の 1 まわって上る、古い石の段（壁から張り出した段・内側の欄干・裂け目の上の石橋・上の門）。
//     道の線・高さ・坂は world/spire-plan.js の stairs（このファイルは形と、床・当たり判定・視線の登録）
//   ・村と同じ入れ物（B）に貯める＝描画命令は増えない（石の質感。画像も村と同じ物）
//   ・歩ける面は world/floors.js（石段の坂）。欄干は world/obstacles.js の高さの範囲つきの円（air＝下に物を置ける・下を飛ぶ矢を止めない）。
//     視線は game/sight.js（bot の目・三人称のカメラ・太陽のさえぎり）
import { box, obox, v3 } from './build-kit.js';
import { createRandom } from '../core/random.js';

const STONE = [0.8, 0.82, 0.85];   // 冷えた古い石（少し青い灰）
const RIME = [0.93, 0.96, 1.0];    // 霜（段の壁ぎわと欄干の上）
const MOSS = [0.58, 0.64, 0.52];   // 底の近くの苔
const DEG = Math.PI / 180;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * @param {object} B 村の入れ物（build-kit.js の builder）
 * @param {{ land: object, terrain: object, obstacles: object, floors: object, sight?: object, seed: number }} ctx
 */
export function buildRuins(B, { land, terrain, obstacles, floors, sight = null, seed = 1 }) {
  const SP = land?.spire;
  if (!SP) return null;
  const rand = createRandom(seed + 977), rnd = () => rand.next();
  const stat = { circles: 0, floors: 0, sight: 0, steps: 0 };
  const footprints = [];
  buildStairs(B, SP, { obstacles, floors, sight, rnd, stat, terrain });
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
      B.quad('stone', P(a, rIn(a), y), P(a, ro(a), y), P(b, ro(b), y), P(b, rIn(b), y), [0, 1, 0], tone(y, shadeK), [1, 1.06, 1.06, 1]);
      // 内側の面（段の上から腹まで）と、下の腹
      const da = ya - depthAt(a), db = yb - depthAt(b), m = rad((a + b) / 2);
      B.quad('stone', P(a, rIn(a), da), P(b, rIn(b), db), P(b, rIn(b), y), P(a, rIn(a), y), v3.mul(m, -1), tone(y, 0.86 * shadeK));
      B.quad('stone', P(a, rIn(a), da), P(a, ro(a), da), P(b, ro(b), db), P(b, rIn(b), db), [0, -1, 0], tone(y, 0.6));
      // 石橋の外側の面（裂け目の側。壁が無い）
      if (onB) B.quad('stone', P(b, ro(b), db), P(a, ro(a), da), P(a, ro(a), y), P(b, ro(b), y), m, tone(y, 0.8 * shadeK));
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
      B.quad('stone', P(th, ro, yPrev), P(th, rIn(th), yPrev), P(th, rIn(th), y), P(th, ro, y), v3.mul(tan(th), -1), tone(y, 0.78 * shadeK));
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
      obox(B, 'stone', ctr, A, up, N, L, hgt + 0.2, PT, tone(ym + 10, 0.92 + 0.1 * rnd()));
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
      box(B, 'stone', px, py, pz, PW, PW, PHt + 0.4 + (gy - py - 0.4), yaw, { shade: tone(yTop, 0.9), grad: [0.8, 1] });
      box(B, 'stone', px, gy + PHt, pz, PW + 0.25, PW + 0.25, 0.32, yaw, { shade: tone(yTop, 1), bottom: true });
      obstacles.add(px, pz, PW * 0.62, true); stat.circles++;
      if (sight) { sight.addYawBox(px, py, pz, PW, PW, PHt + (gy - py), yaw); stat.sight++; }
    }
    // 横木（少し傾いた、割れた石）
    const ctr = [gx, gy + PHt + 0.32 + 0.38, gz], L = half * 2 + 1.6;
    const A = v3.norm([t[0], 0.03, t[2]]), N = out, U = v3.norm(v3.cross(N, A));
    obox(B, 'stone', ctr, A, U[1] < 0 ? v3.mul(U, -1) : U, N, L, 0.76, 0.95, tone(yTop, 0.95));
    if (sight) { sight.addYawBox(gx, gy + PHt, gz, L, 0.95, 1.1, yaw); stat.sight++; }
  }
  if (sight) sight.endGroup();
}
