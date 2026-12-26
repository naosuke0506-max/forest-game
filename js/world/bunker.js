// 地下壕（ちかごう）の見た目（2026-12-20。マップの完成の ④）。形と床・壁の計算は world/bunker-plan.js（land.bunker）。
//   buildBunker：村の入れ物（world/build-kit.js。質感ごとに 1 つの描画命令）に、コンクリートの入口・通路・部屋・家具・縦穴・螺旋の階段・
//     台地の上の縦坑舎を貯める。床（地面の下の層）・壁（場）・視線の箱・家具の当たり判定も登録する（world/castle.js が呼ぶ）
//   createBunker：入口の切り通しのまわりの細かい地面（地面と同じ質感）と、灯り（加算の光の板＋カメラに近い 4 つだけ本物の光）（main.js が呼ぶ）
// 人が消えた直後の基地：灯りは点いたまま（発電機が回っている）・椅子が倒れ・書類が散らばる。血や死体は無い（利用者が決めた「静か」の続き）
import * as pc from 'playcanvas';
import { box as kbox, obox, prism, v3 } from './build-kit.js';
import { createMesh, sceneBudget } from '../core/mesh-utils.js';
import { glowTexture } from './roadside.js';
import { buildLab } from './lab.js';
import { createRandom, fbm } from '../core/random.js';

const DEG = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// 色（鉄・布の頂点色。sRGB）
const OLIVE = [0.34, 0.37, 0.25], DGREEN = [0.2, 0.25, 0.19], GREY = [0.46, 0.47, 0.48], DARK = [0.16, 0.17, 0.18];
const KHAKI = [0.55, 0.5, 0.36], ARMY = [0.3, 0.33, 0.22], WHITE = [0.85, 0.85, 0.82], RUST = [0.42, 0.26, 0.16];
const YELLOW = [0.86, 0.66, 0.1], BLACK = [0.07, 0.07, 0.07], RED = [0.55, 0.08, 0.06], PAINT_LOW = [0.29, 0.34, 0.29];
// 灯りの色
const LAMP = { white: [1.0, 0.92, 0.78], cold: [0.78, 0.88, 1.0], red: [1.0, 0.16, 0.1], amber: [1.0, 0.55, 0.15], screen: [0.35, 0.85, 0.6], green: [0.4, 1.0, 0.45], teal: [0.3, 0.9, 0.9] };   // green・teal は造獸所（world/lab.js）

/**
 * 村の入れ物に地下壕の形を貯め、床・壁・視線・当たり判定を登録する
 * @returns {{ lamps: object[], footprints: object[], stat: object } | null}
 */
export function buildBunker(B, { land, terrain, obstacles, floors, sight = null, seed = 1 }) {
  const K = land?.bunker;
  if (!K) return null;
  const rand = createRandom(seed + 4401), rnd = () => rand.next();
  const Sh = K.shaft, Ho = K.house, N = K.notch, Hl = K.hall, Y0 = K.floor;
  // 床・壁の登録
  floors.setUnder((x, z, y) => K.layer(x, z, y));
  obstacles.addField({ resolve: K.wallResolve });

  // ---- 座標の道具：(s, t, y) → 世界 ----
  const P = (s, t, y) => { const [x, z] = K.toW(s, t); return [x, y, z]; };
  const D = (ds, dt) => [K.u[0] * ds + K.v[0] * dt, 0, K.u[1] * ds + K.v[1] * dt];
  const UP = [0, 1, 0], DOWN = [0, -1, 0];
  const lamps = [];   // { p, n, kind, size, flicker }
  const tri0 = Object.fromEntries(Object.entries(B.parts).map(([k, g]) => [k, g.indices.length / 3]));
  /** 縦の面（s0,t0 → s1,t1。下の高さ y0a・y0b、上の高さ y1a・y1b）。画像は横に沿わせ、u0 から続ける */
  function vq(surf, s0, t0, s1, t1, y0a, y1a, y0b, y1b, n, shade = 1, u0 = 0, vm = null) {
    const L = Math.hypot(s1 - s0, t1 - t0);
    const c = Array.isArray(shade) ? shade : [shade, shade, shade];
    const m = vm || [1, 1, 1, 1];
    B.tris(surf, [
      { p: P(s0, t0, y0a), n, uv: [u0, y0a], c: c.map((q) => q * m[0]) },
      { p: P(s1, t1, y0b), n, uv: [u0 + L, y0b], c: c.map((q) => q * m[1]) },
      { p: P(s1, t1, y1b), n, uv: [u0 + L, y1b], c: c.map((q) => q * m[2]) },
      { p: P(s0, t0, y1a), n, uv: [u0, y1a], c: c.map((q) => q * m[3]) },
    ], [0, 1, 2, 0, 2, 3]);
  }
  /** 横の面（4 隅の (s, t)、高さ y。n：UP か DOWN） */
  function hq(surf, pts, y, n, shade = 1) {
    const c = Array.isArray(shade) ? shade : [shade, shade, shade];
    B.tris(surf, pts.map(([s, t]) => { const p = P(s, t, Array.isArray(y) ? y.shift() : y); return { p, n, uv: [p[0], p[2]], c }; }), [0, 1, 2, 0, 2, 3]);
  }
  /** 局所の箱（真ん中 s, t、底 y0、長さ ls（s の向き）・lt（t の向き）・高さ h。rot：局所の中で回す（度）） */
  function lb(surf, s, t, y0, ls, lt, h, shade = 1, rot = 0, opts = {}) {
    const r = rot * DEG, a = D(Math.cos(r), Math.sin(r)), n = D(-Math.sin(r), Math.cos(r));
    obox(B, surf, P(s, t, y0 + h / 2), a, UP, n, ls, h, lt, shade, opts);
  }
  /** 局所の筒（真ん中 s, t、底 y0、半径 r、高さ h） */
  function cyl(surf, s, t, y0, r, h, shade = 1, sides = 10) { prism(B, surf, P(s, t, y0 + h / 2), UP, h, r, sides, shade); }
  /** 局所の横向きの筒（s0,t0,y0 → s1,t1,y1） */
  function pipe(surf, a, b, r, shade = 1, sides = 8) {
    const pa = P(...a), pb = P(...b), d = v3.sub(pb, pa), L = Math.hypot(...d);
    prism(B, surf, v3.mul(v3.add(pa, pb), 0.5), v3.norm(d), L, r, sides, shade, { caps: false });
  }
  const lamp = (s, t, y, kind = 'white', size = 0.5, n = DOWN, flicker = false) => lamps.push({ p: P(s, t, y), n, kind, size, flicker });
  const solid = (s, t, r, y0, y1) => { const [x, z] = K.toW(s, t); obstacles.add(x, z, r, true, { y0, y1, air: true }); };
  const sbox = (s, t, y0, ls, lt, h) => sight?.addBox(P(s, t, y0 + h / 2), D(1, 0), UP, D(0, 1), ls, h, lt);
  const H = (s, t) => { const [x, z] = K.toW(s, t); return terrain.analyticAt(x, z); };

  // =================================================================
  // 入口（盆地の側）：前庭・切り通しの壁・扉の面・扉
  // =================================================================
  const tIn = N.half - N.wall / 2, tOut = N.half + N.wall / 2;          // 切り通しの壁の中と外の面
  const sF0 = K.doorS - N.wall / 2, sF1 = K.doorS + N.wall / 2;          // 扉の面の外と中
  // 前庭（コンクリート。地面の網の上に少し浮かせる）
  hq('slab', [[N.s0, -tIn], [N.s0, tIn], [sF0, tIn], [sF0, -tIn]], K.cut + 0.03, UP, 0.92);
  // 前庭の黄色い線（車の止まる所）
  for (const sd of [-1, 1]) hq('paint', [[N.s0 + 0.5, sd * 2.4 - 0.06], [N.s0 + 0.5, sd * 2.4 + 0.06], [sF0 - 0.6, sd * 2.4 + 0.06], [sF0 - 0.6, sd * 2.4 - 0.06]], K.cut + 0.035, UP, YELLOW);
  // 前庭から外へ続く舗装（地面に沿わせる。前庭の口から盆地の方へ 9 m。横も 6 つに分けて地面の起伏に沿わせる）
  {
    const n = 18, m = 6, gh = (s, t) => { const [x, z] = K.toW(s, t); return terrain.heightAt(x, z) + 0.05; };
    const vv = [], ii = [];
    for (let i = 0; i <= n; i++) {
      const s = N.s0 - i * 0.5, w = 3.0 - i * 0.05;
      for (let j = 0; j <= m; j++) {
        const t = -w + (2 * w * j) / m, p = P(s, t, i === 0 ? K.cut + 0.03 : gh(s, t));
        vv.push({ p, n: UP, uv: [p[0], p[2]], c: 0.85 - Math.abs(j - m / 2) * 0.02 });
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; ii.push(a, b, b + 1, a, b + 1, a + 1); }
    B.tris('asphalt', vv, ii);
  }
  // 切り通しの左右の壁（0.5 m ごと。上は外の地面 + 0.35）
  for (const sd of [-1, 1]) {
    const sEnd = K.notchEnd[String(sd)];
    const top = (s) => K.wallTop(s, sd);
    const steps = Math.max(1, Math.round((sF0 - sEnd) / 0.5));
    let u0 = 0;
    for (let i = 0; i < steps; i++) {
      const sa = sEnd + ((sF0 - sEnd) * i) / steps, sb = sEnd + ((sF0 - sEnd) * (i + 1)) / steps;
      const ta = top(sa), tb = top(sb);
      // 中の面（切り通しの側）
      vq('concrete', sa, sd * tIn, sb, sd * tIn, K.cut, ta, K.cut, tb, D(0, -sd), 0.82, u0, [0.75, 0.75, 1, 1]);
      // 上の面（笠石）
      B.tris('concrete', [P(sa, sd * tIn, ta), P(sb, sd * tIn, tb), P(sb, sd * tOut, tb), P(sa, sd * tOut, ta)].map((p) => ({ p, n: UP, uv: [p[0], p[2]], c: 0.95 })), [0, 1, 2, 0, 2, 3]);
      // 外の面（外の地面より上に出た所）
      const ga = H(sa, sd * (tOut + 0.05)) - 0.4, gb = H(sb, sd * (tOut + 0.05)) - 0.4;
      vq('concrete', sa, sd * tOut, sb, sd * tOut, Math.min(ga, ta - 0.2), ta, Math.min(gb, tb - 0.2), tb, D(0, sd), 0.85, u0);
      u0 += sb - sa;
    }
    // 口の側の端の面
    const te = top(sEnd);
    vq('concrete', sEnd, sd * tIn, sEnd, sd * tOut, K.cut - 0.3, te, K.cut - 0.3, te, D(-1, 0), 0.85);
    // 壁の上の手すり（鉄の柵：高い所だけ）
    for (let s = sEnd + 1; s < sF0 - 0.5; s += 2.2) if (top(s) > 2.6) { lb('steel', s, sd * (tIn + 0.2), top(s), 0.06, 0.06, 1.0, GREY); }
    sbox((sEnd + sF0) / 2, sd * N.half, K.cut - 1, sF0 - sEnd, N.wall, Math.max(top(sEnd), top(sF0)) + 1);
  }
  // 扉の面（外の面・上の面・扉の開口の脇と上）
  {
    const tA = B_DOOR_HALF(K), top = (t) => K.faceTop(t);
    let u0 = 0;
    const strips = [];
    for (let t = -tOut; t < -tA - 1e-6; t += 0.5) strips.push([t, Math.min(-tA, t + 0.5), false]);
    for (let t = -tA; t < tA - 1e-6; t += 0.5) strips.push([t, Math.min(tA, t + 0.5), true]);
    for (let t = tA; t < tOut - 1e-6; t += 0.5) strips.push([t, Math.min(tOut, t + 0.5), false]);
    for (const [ta, tb, door] of strips) {
      const ya = top(ta), yb = top(tb), lo = door ? K.door.h : K.cut;
      vq('concrete', sF0, ta, sF0, tb, lo, ya, lo, yb, D(-1, 0), 0.86, u0, [0.8, 0.8, 1, 1]);
      B.tris('concrete', [P(sF0, ta, ya), P(sF0, tb, yb), P(sF1 + 0.3, tb, yb - 0.1), P(sF1 + 0.3, ta, ya - 0.1)].map((p) => ({ p, n: UP, uv: [p[0], p[2]], c: 0.95 })), [0, 1, 2, 0, 2, 3]);
      u0 += tb - ta;
    }
    // 開口の脇（戸の枠の厚み）と上
    for (const sd of [-1, 1]) vq('concrete', sF0, sd * tA, sF1, sd * tA, Y0, K.door.h, Y0, K.door.h, D(0, -sd), 0.7);
    hq('concrete', [[sF0, -tA], [sF0, tA], [sF1, tA], [sF1, -tA]], K.door.h, DOWN, 0.6);
    hq('concrete', [[sF0 - 0.02, -tA], [sF0 - 0.02, tA], [sF1, tA], [sF1, -tA]], Y0 + 0.01, UP, 0.8);   // 敷居
    // 開口のまわりの張り出した枠（柱 2 本と梁）・黄と黒の縞
    for (const sd of [-1, 1]) {
      lb('concrete', sF0 - 0.15, sd * (tA + 0.3), Y0, 0.3, 0.6, K.door.h + 0.5, 0.9);
      const n = 8;
      for (let i = 0; i < n; i++) {
        const y0 = Y0 + 0.2 + i * 0.34, col = i % 2 ? BLACK : YELLOW;
        vq('paint', sF0 - 0.305, sd * (tA + 0.05), sF0 - 0.305, sd * (tA + 0.55), y0, y0 + 0.34, y0 + 0.18, y0 + 0.52, D(-1, 0), col);
      }
    }
    lb('concrete', sF0 - 0.15, 0, K.door.h, 0.3, 2 * tA + 1.2, 0.5, 0.9);
    // 看板（鉄の板）と、扉の上の灯り（橙。ちらつく）
    lb('steel', sF0 - 0.33, 0, K.door.h + 0.62, 0.05, 1.5, 0.55, DGREEN);
    vq('paint', sF0 - 0.36, -0.6, sF0 - 0.36, 0.6, K.door.h + 0.72, K.door.h + 1.07, K.door.h + 0.72, K.door.h + 1.07, D(-1, 0), WHITE);
    vq('paint', sF0 - 0.365, -0.5, sF0 - 0.365, 0.5, K.door.h + 0.78, K.door.h + 1.01, K.door.h + 0.78, K.door.h + 1.01, D(-1, 0), DGREEN);
    lb('steel', sF0 - 0.45, tA + 0.9, K.door.h + 0.3, 0.3, 0.22, 0.3, DARK);
    lamp(sF0 - 0.62, tA + 0.9, K.door.h + 0.38, 'amber', 0.55, D(-1, 0), true);
    // 線と管（壁を這う電線の管）
    pipe('steel', [sF0 - 0.12, -tOut + 0.3, K.door.h + 0.9], [sF0 - 0.12, -tA - 0.7, K.door.h + 0.9], 0.04, GREY);
    pipe('steel', [sF0 - 0.12, -tA - 0.7, K.door.h + 0.9], [sF0 - 0.12, -tA - 0.7, 0.3], 0.04, GREY);
    // 視線：扉の脇の壁と上
    for (const sd of [-1, 1]) sbox(K.doorS, sd * (tA + tOut) / 2, K.cut - 1, N.wall, tOut - tA, 12);
    sbox(K.doorS, 0, K.door.h, N.wall, 2 * tA, 8);
  }
  // 扉の戸板（鉄。2026-12-22 から閉めてある。前は左が開ききって壁に沿い、右が 130 度）
  for (const q of K.leaves) {
    const [hs, ht] = q.hinge, ds = q.dir[0], dt = q.dir[1];
    const hs2 = hs - 0.3;   // 開口のまわりの枠（0.3 m 張り出す）の前に蝶番
    const cs = hs2 + (ds * q.w) / 2 - 0.11, ct = ht + (dt * q.w) / 2;
    const rot = Math.atan2(dt, ds) / DEG;
    // 戸板：長さの向きを dir に。下の端は前庭のコンクリートまで（2026-12-22：閉めると、戸の下に中の床がすき間で見えた）
    lb('steel', cs, ct, K.cut + 0.05, q.w, q.thick, q.h + Y0 - K.cut - 0.01, OLIVE, rot);
    // 補強の横木と丸いハンドル（輪を 8 つの短い棒で）
    for (const yy of [0.5, 1.6, 2.7]) lb('steel', cs, ct, Y0 + yy, q.w * 0.92, q.thick + 0.06, 0.12, DGREEN, rot);
    const nx = -dt, nt = ds;   // 戸板の面の向き（局所）
    const wc = [cs + nx * 0.2 + ds * 0.15 * q.side, ct + nt * 0.2 + dt * 0.15 * q.side];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, b = ((k + 1) / 8) * Math.PI * 2, R = 0.32;
      const pa = [wc[0] + ds * Math.cos(a) * R, wc[1] + dt * Math.cos(a) * R, 1.55 + Math.sin(a) * R];
      const pbb = [wc[0] + ds * Math.cos(b) * R, wc[1] + dt * Math.cos(b) * R, 1.55 + Math.sin(b) * R];
      pipe('steel', pa, pbb, 0.025, GREY, 6);
    }
    // 蝶番
    for (const yy of [0.4, 1.6, 2.8]) cyl('steel', hs2 - 0.12, ht, yy, 0.07, 0.35, DARK, 8);
  }
  // 閉じた鉄の戸の記録（2026-12-22。game/wood.js の種類 iron。match-session.js が壊せる物に足す）：
  //   視線をさえぎる箱（壊れたら off）・人を止める壁の線（world/bunker-plan.js の gateWall）・壊れた時に描かない箱（render/wood-fx.js の hideBox。
  //   戸板・横木・ハンドル・蝶番の鉄だけが入る大きさ。扉の枠のコンクリートは残る）
  const gate = (() => {
    const sF0g = K.doorS - N.wall / 2, sc = sF0g - 0.41, w = K.door.w;   // 右の戸の内側のハンドル（sF0g − 0.21）まで入る
    const [cx, cz] = K.toW(K.gateS, 0), [bx, bz] = K.toW(sc, 0), td = D(0, 1);
    const yaw = Math.atan2(-td[2], td[0]) / DEG;
    return {
      id: 'bunker', iron: true, name: '地下壕の鐵扉',
      cx, cz, y: Y0, w, yaw,
      closedSolids: [K.gateWall],
      closedSight: sbox(K.gateS, 0, Y0, 0.3, w + 0.1, K.door.h),
      box: { x: bx, z: bz, y: K.cut - 0.03, w: w + 0.2, d: 0.6, h: K.door.h - K.cut, yaw },
      broken: false,
      smash() { this.broken = true; },   // 見た目は render/wood-fx.js（hideBox と鉄の破片）
    };
  })();

  // =================================================================
  // 通路
  // =================================================================
  const hw = Hl.half, s0 = K.hallS0, sEndIn = -Math.sqrt(Sh.rOut * Sh.rOut - hw * hw);   // 縦穴の壁の中の面と通路の壁が出会う所
  const sides = [-1, 1];
  // 造獸所の前室の出入り口も、−t の側の壁に空ける（world/lab-plan.js。幅は部屋の出入り口と同じ 1.4 m）
  const doorsOn = (sd) => [...K.rooms.filter((r) => Math.sign(r.t0 + r.t1) === sd).map((r) => r.door), ...(sd < 0 && K.lab ? [K.lab.vest.door] : [])].sort((a, b) => a - b);
  const DW = K.roomDoor / 2, DH = 2.25;
  // 床・天井
  hq('concrete', [[s0, -hw], [s0, hw], [sEndIn, hw], [sEndIn, -hw]], Y0, UP, 0.62);
  hq('concrete', [[s0, -hw], [s0, hw], [sEndIn, hw], [sEndIn, -hw]], Hl.ceil, DOWN, 0.5);
  // 床の黄色い線（両端）
  for (const sd of sides) hq('paint', [[s0 + 0.3, sd * (hw - 0.35) - 0.05], [s0 + 0.3, sd * (hw - 0.35) + 0.05], [sEndIn - 0.3, sd * (hw - 0.35) + 0.05], [sEndIn - 0.3, sd * (hw - 0.35) - 0.05]], Y0 + 0.006, UP, YELLOW.map((c) => c * 0.8));
  // 左右の壁（出入り口を空ける）。下の 1.1 m は暗い緑に塗る
  for (const sd of sides) {
    const n = D(0, -sd), t = sd * hw, gaps = doorsOn(sd);
    let s = s0, u0 = 0;
    const run = (a, b) => {
      vq('concrete', a, t, b, t, Y0, Hl.ceil, Y0, Hl.ceil, n, 0.7, u0, [0.7, 0.7, 1, 1]);
      vq('paint', a, t - sd * 0.004, b, t - sd * 0.004, Y0, 1.1, Y0, 1.1, n, PAINT_LOW);
      vq('paint', a, t - sd * 0.005, b, t - sd * 0.005, 1.1, 1.16, 1.1, 1.16, n, YELLOW.map((c) => c * 0.7));
      u0 += b - a;
    };
    for (const g of gaps) {
      run(s, g - DW);
      // 出入り口の上と、壁の厚み（脇と上）
      vq('concrete', g - DW, t, g + DW, t, DH, Hl.ceil, DH, Hl.ceil, n, 0.7, u0);
      for (const e of [g - DW, g + DW]) vq('concrete', e, t, e, sd * (hw + Hl.wall), Y0, DH, Y0, DH, D(e < g ? 1 : -1, 0), 0.6);
      hq('concrete', [[g - DW, t], [g + DW, t], [g + DW, sd * (hw + Hl.wall)], [g - DW, sd * (hw + Hl.wall)]], DH, DOWN, 0.5);
      hq('concrete', [[g - DW, t], [g + DW, t], [g + DW, sd * (hw + Hl.wall)], [g - DW, sd * (hw + Hl.wall)]], Y0 + 0.004, UP, 0.6);
      u0 += 2 * DW;
      s = g + DW;
    }
    run(s, sEndIn);
    // 視線：通路と部屋の間の壁
    let a = s0;
    for (const g of gaps) { sbox((a + g - DW) / 2, sd * (hw + Hl.wall / 2), Y0, g - DW - a, Hl.wall, Hl.ceil); sbox(g, sd * (hw + Hl.wall / 2), DH, 2 * DW, Hl.wall, Hl.ceil - DH); a = g + DW; }
    sbox((a + sEndIn) / 2, sd * (hw + Hl.wall / 2), Y0, sEndIn - a, Hl.wall, Hl.ceil);
  }
  // 通路の入口側の端（扉の面の中の面）
  vq('concrete', s0, -hw, s0, -B_DOOR_HALF(K), Y0, Hl.ceil, Y0, Hl.ceil, D(1, 0), 0.6);
  vq('concrete', s0, B_DOOR_HALF(K), s0, hw, Y0, Hl.ceil, Y0, Hl.ceil, D(1, 0), 0.6);
  vq('concrete', s0, -B_DOOR_HALF(K), s0, B_DOOR_HALF(K), K.door.h, Hl.ceil, K.door.h, Hl.ceil, D(1, 0), 0.6);
  // 柱と梁（4.5 m ごと。出入り口の所は柱を立てない）、梁の下の灯り
  {
    const allDoors = K.rooms.map((r) => r.door);
    let i = 0;
    for (let s = s0 + 2.6; s < sEndIn - 1.5; s += 4.5, i++) {
      for (const sd of sides) {
        if (doorsOn(sd).some((g) => Math.abs(g - s) < DW + 0.4)) continue;
        lb('concrete', s, sd * (hw - 0.11), Y0, 0.36, 0.22, Hl.ceil, 0.78);
      }
      lb('concrete', s, 0, Hl.ceil - 0.26, 0.36, 2 * hw, 0.26, 0.7);
      // 灯り：鉄の笠と光の板。ところどころ消えている・ちらつく
      const dead = i === 3, flick = i === 5 || i === 1;
      lb('steel', s + 0.4, 0, Hl.ceil - 0.12, 0.3, 0.9, 0.12, DARK);
      if (!dead) lamp(s + 0.4, 0, Hl.ceil - 0.14, 'white', 0.7, DOWN, flick);
      if (allDoors.some((g) => Math.abs(g - s) < 3) && i % 2 === 0) lamp(s + 0.4, 1.3, Hl.ceil - 0.3, 'red', 0.25, DOWN, false);
    }
  }
  // 天井の管と線の受け（右の壁の上）・左の壁の配電の箱
  pipe('steel', [s0 + 0.2, hw - 0.18, Hl.ceil - 0.5], [sEndIn - 0.2, hw - 0.18, Hl.ceil - 0.5], 0.09, GREY);
  pipe('steel', [s0 + 0.2, hw - 0.36, Hl.ceil - 0.42], [sEndIn - 0.2, hw - 0.36, Hl.ceil - 0.42], 0.06, RUST);
  lb('steel', (s0 + sEndIn) / 2, -hw + 0.15, Hl.ceil - 0.55, sEndIn - s0 - 0.6, 0.25, 0.06, DARK);
  for (const s of [s0 + 6, -21, -7.5]) { lb('steel', s, -hw + 0.12, 1.3, 0.6, 0.2, 0.8, DGREEN); lamp(s, -hw + 0.24, 1.9, 'red', 0.12, D(0, 1), false); }
  // 通路の床に散らばった物：倒れた椅子・紙・木箱
  lb('wood', -33.5, -1.2, Y0, 1.0, 0.7, 0.6, 0.85, 8);
  lb('wood', -33.3, -1.25, Y0 + 0.6, 0.8, 0.6, 0.5, 0.8, -6);
  solid(-33.4, -1.2, 0.6, -1, 1.4);
  for (let k = 0; k < 9; k++) { const s = -30 + rnd() * 20, t = (rnd() - 0.5) * 2.6, a = rnd() * 180; lb('cloth', s, t, Y0 + 0.008, 0.21, 0.3, 0.003, WHITE, a, { skip: '-b' }); }

  // =================================================================
  // 部屋
  // =================================================================
  for (const r of K.rooms) {
    const sd = Math.sign(r.t0 + r.t1), tN = sd > 0 ? r.t0 : r.t1, tF = sd > 0 ? r.t1 : r.t0;   // 通路の側の面・奥の面
    const C = r.id === 'command' ? 0.68 : 0.62;
    hq('concrete', [[r.s0, r.t0], [r.s1, r.t0], [r.s1, r.t1], [r.s0, r.t1]], Y0, UP, C);
    hq('concrete', [[r.s0, r.t0], [r.s1, r.t0], [r.s1, r.t1], [r.s0, r.t1]], K.roomCeil, DOWN, 0.5);
    // 3 つの面（局所の向き [ds, dt] も持つ：塗りの帯は 5 mm 手前へ）
    const walls = [
      [r.s0, tN, r.s0, tF, 1, 0], [r.s1, tF, r.s1, tN, -1, 0], [r.s0, tF, r.s1, tF, 0, -sd],
    ];
    for (const [a, b, c, d, ns, nt] of walls) {
      vq('concrete', a, b, c, d, Y0, K.roomCeil, Y0, K.roomCeil, D(ns, nt), 0.66, 0, [0.7, 0.7, 1, 1]);
      const e = 0.005;
      vq('paint', a + ns * e, b + nt * e, c + ns * e, d + nt * e, Y0, 1.1, Y0, 1.1, D(ns, nt), PAINT_LOW);
    }
    // 通路の側（出入り口を空ける）
    const n = D(0, sd);
    vq('concrete', r.s0, tN, r.door - DW, tN, Y0, K.roomCeil, Y0, K.roomCeil, n, 0.66);
    vq('concrete', r.door + DW, tN, r.s1, tN, Y0, K.roomCeil, Y0, K.roomCeil, n, 0.66);
    vq('concrete', r.door - DW, tN, r.door + DW, tN, DH, K.roomCeil, DH, K.roomCeil, n, 0.66);
    vq('paint', r.s0, tN + sd * 0.004, r.door - DW, tN + sd * 0.004, Y0, 1.1, Y0, 1.1, n, PAINT_LOW);
    vq('paint', r.door + DW, tN + sd * 0.004, r.s1, tN + sd * 0.004, Y0, 1.1, Y0, 1.1, n, PAINT_LOW);
    // 灯り（天井の箱と光の板）
    const ls = (r.s0 + r.s1) / 2, lt = (r.t0 + r.t1) / 2;
    const nl = r.s1 - r.s0 > 8 ? 2 : 1;
    for (let k = 0; k < nl; k++) {
      const s = nl === 1 ? ls : lerp(r.s0, r.s1, (k + 0.5) / nl);
      lb('steel', s, lt, K.roomCeil - 0.1, 1.2, 0.35, 0.1, DARK);
      lamp(s, lt, K.roomCeil - 0.12, r.id === 'power' ? 'cold' : 'white', 0.8, DOWN, r.id === 'dorm' && k === 1);
    }
    furnish(r, sd, tN, tF);
  }

  /** 部屋の家具（部屋の向き：通路の側 tN・奥 tF） */
  function furnish(r, sd, tN, tF) {
    const sm = (r.s0 + r.s1) / 2, tm = (r.t0 + r.t1) / 2, inward = -sd;   // 奥から通路へ向かう t の向き
    const at = (f, g) => [lerp(r.s0, r.s1, f), lerp(tN, tF, g)];   // 部屋の中の割合の所
    if (r.id === 'guard') {
      // 衛所：机と椅子・画面・鍵の箱・銃の掛け台（空）
      const [ds, dt] = at(0.5, 0.75);
      desk(ds, dt, 0, 1.4, 0.7);
      monitor(ds - 0.3, dt, 0.76, sd);
      chair(ds, dt - sd * 0.75, 90 * sd, false);
      lb('steel', r.s0 + 0.15, lerp(tN, tF, 0.4), 1.3, 0.12, 0.7, 0.9, DGREEN);
      lb('steel', r.s1 - 0.1, lerp(tN, tF, 0.5), 0.9, 0.08, 1.4, 0.06, DARK);
      for (let k = 0; k < 5; k++) lb('steel', r.s1 - 0.14, lerp(tN, tF, 0.5) + (k - 2) * 0.28, 0.9, 0.08, 0.04, 0.7, DARK);
    } else if (r.id === 'dorm') {
      // 寝室：二段の寝台 4 つ（奥の壁ぎわ）・物入れの鉄の箱（入口から見て左の壁ぎわ）・机
      for (let k = 0; k < 4; k++) bunk(lerp(r.s0, r.s1, (k + 0.5) / 4), tF - sd * 1.1, sd, k === 2);
      for (let k = 0; k < 5; k++) locker(r.s0 + 0.35, tN + sd * (1.0 + k * 0.62), 0, k === 1);
      const dsk = r.s1 - 1.3, dtk = lerp(tN, tF, 0.3);
      desk(dsk, dtk, 0, 1.6, 0.7);
      chair(dsk - 0.3, dtk - sd * 0.6, 20, true);
      for (let k = 0; k < 6; k++) lb('cloth', sm + (rnd() - 0.5) * 3, lerp(tN, tF, 0.4) + (rnd() - 0.5) * 2, Y0 + 0.008, 0.21, 0.3, 0.003, WHITE, rnd() * 180, { skip: '-b' });
    } else if (r.id === 'command') {
      // 指揮所：真ん中に地図の台・壁ぎわに机と画面（点いたまま）・無線機・倒れた椅子・壁の地図
      const [ms, mt] = at(0.5, 0.5);
      lb('steel', ms, mt, Y0, 3.2, 1.9, 0.82, DGREEN);
      lb('cloth', ms, mt, Y0 + 0.825, 2.9, 1.6, 0.01, KHAKI);
      for (let k = 0; k < 6; k++) lb('paint', ms + (k - 2.5) * 0.45, mt + Math.sin(k * 1.7) * 0.4, Y0 + 0.84, 0.3, 0.03, 0.002, RED, 30 + k * 25, { skip: '-b' });
      solid(ms - 0.8, mt, 1.0, -1, 1.2); solid(ms + 0.8, mt, 1.0, -1, 1.2);
      for (let k = 0; k < 4; k++) {
        const s = lerp(r.s0, r.s1, (k + 0.5) / 4), t = tF + sd * -0.5;
        desk(s, t, 0, 1.8, 0.75);
        monitor(s - 0.4, t, 0.77, sd); monitor(s + 0.4, t, 0.77, sd);
        chair(s, t + sd * -0.75, k === 1 ? 70 : -90 * sd + (rnd() - 0.5) * 30, k === 1);
      }
      // 壁の地図と時計
      vq('cloth', r.s0 + 0.02, lerp(tN, tF, 0.25), r.s0 + 0.02, lerp(tN, tF, 0.75), 1.2, 2.4, 1.2, 2.4, D(1, 0), KHAKI);
      vq('paint', r.s0 + 0.03, lerp(tN, tF, 0.3), r.s0 + 0.03, lerp(tN, tF, 0.7), 1.25, 1.28, 1.25, 1.28, D(1, 0), RED);
      lb('steel', r.s1 - 0.4, lerp(tN, tF, 0.3), Y0, 0.7, 0.9, 1.4, DARK);   // 無線機の棚
      lamp(r.s1 - 0.76, lerp(tN, tF, 0.3), 1.2, 'red', 0.1, D(-1, 0), true);
      lamp(r.s1 - 0.76, lerp(tN, tF, 0.3) + 0.2, 1.0, 'screen', 0.12, D(-1, 0), false);
      solid(r.s1 - 0.4, lerp(tN, tF, 0.3), 0.6, -1, 1.5);
    } else if (r.id === 'armory') {
      // 武器庫：空の棚・木箱・鉄の檻の戸
      for (let k = 0; k < 3; k++) shelf(lerp(r.s0, r.s1, (k + 0.5) / 3), tF + sd * -0.35, sd);
      const crateS = [-2.4, -1.3, 1.3, 2.4];   // 真ん中は通れるように空ける
      for (let k = 0; k < 4; k++) {
        const s = sm + crateS[k], t = lerp(tN, tF, 0.45);
        lb('wood', s, t, Y0, 1.0, 0.6, 0.5, 0.8, (rnd() - 0.5) * 10);
        if (k % 2 === 0) lb('wood', s + 0.05, t, Y0 + 0.5, 0.9, 0.55, 0.45, 0.75, (rnd() - 0.5) * 14);
        solid(s, t, 0.55, -1, 1.2);
      }
    } else if (r.id === 'power') {
      // 発電室：発電機（回っている）・配電盤・燃料の缶・天井へ抜ける煙突
      const [gs, gt] = at(0.45, 0.6);
      // 台（鉄の枠）・機関の箱・上の燃料の筒・端の放熱の格子・制御の箱（点いた灯）・消音器と天井へ抜ける排気の管・床を這う太い線
      lb('steel', gs, gt, Y0, 3.1, 1.5, 0.16, DARK);
      lb('steel', gs - 0.15, gt, Y0 + 0.16, 2.4, 1.2, 1.25, DGREEN);
      lb('steel', gs - 0.15, gt, Y0 + 1.41, 2.0, 0.9, 0.12, OLIVE);
      pipe('steel', [gs - 1.1, gt + 0.25, Y0 + 1.72], [gs + 0.5, gt + 0.25, Y0 + 1.72], 0.2, OLIVE, 10);
      for (let k = 0; k < 4; k++) lb('steel', gs - 0.9 + k * 0.42, gt - 0.61, Y0 + 0.35, 0.3, 0.02, 0.8, DARK);   // 点検の蓋
      lb('steel', gs + 1.25, gt, Y0 + 0.16, 0.3, 1.3, 1.35, GREY);
      for (let k = 0; k < 9; k++) lb('steel', gs + 1.41, gt, Y0 + 0.28 + k * 0.13, 0.03, 1.2, 0.05, DARK);
      lb('steel', gs - 1.45, gt - 0.4, Y0 + 0.16, 0.25, 0.5, 1.3, GREY);
      lamp(gs - 1.58, gt - 0.5, Y0 + 1.2, 'screen', 0.09, D(-1, 0), false);
      lamp(gs - 1.58, gt - 0.3, Y0 + 1.2, 'red', 0.07, D(-1, 0), true);
      cyl('steel', gs + 0.6, gt - 0.2, Y0 + 1.53, 0.2, 0.55, RUST, 10);
      pipe('steel', [gs + 0.6, gt - 0.2, Y0 + 2.08], [gs + 0.6, gt - 0.2, K.roomCeil], 0.1, RUST);
      pipe('steel', [gs - 1.45, gt - 0.65, Y0 + 0.06], [r.s1 - 0.3, gt - 0.65, Y0 + 0.06], 0.05, BLACK, 6);
      solid(gs - 0.7, gt, 0.9, -1, 1.8); solid(gs + 0.7, gt, 0.9, -1, 1.8);
      lb('steel', r.s1 - 0.2, lerp(tN, tF, 0.5), 0.6, 0.3, 1.6, 1.6, GREY);   // 配電盤
      for (let k = 0; k < 3; k++) lamp(r.s1 - 0.37, lerp(tN, tF, 0.5) + (k - 1) * 0.4, 1.9, k === 1 ? 'red' : 'screen', 0.08, D(-1, 0), k === 1);
      for (let k = 0; k < 5; k++) { const s = r.s0 + 0.5 + (k % 3) * 0.65, t = tF + sd * -0.45 + (k > 2 ? sd * -0.6 : 0); drum(s, t, k === 4); }
    }
  }
  // ---- 家具の部品 ----
  function desk(s, t, rot, w, d) {
    lb('steel', s, t, Y0 + 0.72, w, d, 0.04, GREY, rot);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lb('steel', s + a * (w / 2 - 0.05), t + b * (d / 2 - 0.05), Y0, 0.05, 0.05, 0.72, DARK, rot);
    lb('steel', s + w / 2 - 0.25, t, Y0 + 0.1, 0.45, d - 0.1, 0.6, DGREEN, rot);
    solid(s, t, Math.max(w, d) / 2, -1, 1.2);
  }
  function monitor(s, t, y, face) {
    lb('steel', s, t, Y0 + y, 0.42, 0.12, 0.34, DARK);
    lamp(s, t - face * 0.07, Y0 + y + 0.17, 'screen', 0.17, D(0, -face), rnd() < 0.3);
  }
  function chair(s, t, rot, fallen) {
    if (fallen) {   // 倒れた椅子：背を床につけて
      lb('steel', s, t, Y0 + 0.02, 0.45, 0.45, 0.04, DARK, rot);
      lb('steel', s + 0.25, t, Y0, 0.04, 0.42, 0.42, DARK, rot);
      return;
    }
    lb('steel', s, t, Y0 + 0.44, 0.45, 0.45, 0.04, DARK, rot);
    const r = rot * DEG, bs = -Math.cos(r) * 0.21, bt = -Math.sin(r) * 0.21;
    lb('steel', s + bs, t + bt, Y0 + 0.48, 0.04, 0.42, 0.42, DARK, rot);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lb('steel', s + a * 0.19, t + b * 0.19, Y0, 0.03, 0.03, 0.44, DARK, rot);
  }
  function bunk(s, t, sd, messy) {
    const W = 0.95, L = 2.0;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lb('steel', s + a * (W / 2), t + b * (L / 2), Y0, 0.05, 0.05, 1.85, OLIVE);
    for (const y of [0.4, 1.45]) {
      lb('steel', s, t, Y0 + y, W, L, 0.05, OLIVE);
      lb('cloth', s, t, Y0 + y + 0.05, W - 0.08, L - 0.08, 0.14, ARMY);
      lb('cloth', s, t - sd * (L / 2 - 0.3), Y0 + y + 0.19, W - 0.3, 0.35, 0.1, WHITE.map((c) => c * 0.9));
    }
    if (messy) lb('cloth', s + 0.2, t + 0.3, Y0 + 0.62, W - 0.2, 0.9, 0.08, KHAKI, 18);
    solid(s, t - 0.55, 0.55, -1, 2.0); solid(s, t + 0.55, 0.55, -1, 2.0);
  }
  function locker(s, t, rot, open) {
    lb('steel', s, t, Y0, 0.5, 0.58, 1.85, OLIVE.map((c) => c * 0.9), rot);
    if (open) lb('steel', s + 0.45, t + 0.25, Y0 + 0.05, 0.02, 0.55, 1.75, OLIVE, rot + 60);
    solid(s, t, 0.35, -1, 2);
  }
  function shelf(s, t, sd) {
    for (const a of [-0.9, 0.9]) for (const b of [-0.25, 0.25]) lb('steel', s + a, t + b, Y0, 0.05, 0.05, 2.0, DARK);
    for (const y of [0.15, 0.85, 1.55]) lb('steel', s, t, Y0 + y, 1.85, 0.55, 0.04, GREY);
    lb('wood', s - 0.4, t, Y0 + 0.19, 0.6, 0.45, 0.35, 0.8);
    solid(s - 0.5, t, 0.55, -1, 2); solid(s + 0.5, t, 0.55, -1, 2);
  }
  function drum(s, t, tipped) {
    if (tipped) { pipe('steel', [s - 0.44, t, Y0 + 0.29], [s + 0.44, t, Y0 + 0.29], 0.29, RUST, 10); solid(s, t, 0.45, -1, 0.8); return; }
    cyl('steel', s, t, Y0, 0.29, 0.88, rnd() < 0.5 ? OLIVE : RUST, 10);
    solid(s, t, 0.33, -1, 1.0);
  }

  // =================================================================
  // 縦穴：壁・底・螺旋の階段・手すり・灯り
  // =================================================================
  const R0 = Sh.rIn, R1 = Sh.rOut, pitch = K.pitch, ph0 = Sh.start;
  const PL = (phi, R, y) => { const p = phi * DEG; return P(-Math.cos(p) * R, Math.sin(p) * R, y); };
  const NL = (phi, k = 1) => { const p = phi * DEG; return D(-Math.cos(p) * k, Math.sin(p) * k); };   // phi の外向き（k = -1 で内向き）
  // 壁（中の面）：48 の列 × 3 m ごとの段。いちばん下の段（通路の天井の高さまで）は、通路の出入り口の角度ちょうどで空ける
  {
    const NC = 48, rows = [Hl.ceil];
    for (let y = Hl.ceil + 3; y < Sh.y1 - 0.5; y += 3) rows.push(y);
    rows.push(Sh.y1);
    const v = [], idx = [];
    const shadeAt = (phi, y) => 0.55 + 0.25 * smooth(0, 20, y) + 0.12 * fbm(phi * 0.05, y * 0.2, seed + 4411);
    const strip = (phis, y0, y1) => {
      const b0 = v.length;
      for (const phi of phis) for (const y of [y0, y1]) v.push({ p: PL(phi, R1, y), n: NL(phi, -1), uv: [phi * DEG * R1, y], c: shadeAt(phi, y) * (y < 0.5 ? 0.85 : 1) });
      for (let i = 0; i < phis.length - 1; i++) { const q = b0 + i * 2; idx.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    };
    const low = [];
    for (let i = 0; i <= 46; i++) low.push(lerp(K.openHalf, 360 - K.openHalf, i / 46));
    strip(low, Y0, Hl.ceil);
    const full = [];
    for (let i = 0; i <= NC; i++) full.push((i / NC) * 360);
    for (let j = 0; j < rows.length - 1; j++) strip(full, rows[j], rows[j + 1]);
    B.tris('concrete', v, idx);
    // 出入り口の脇（壁の厚み）
    for (const sd of [-1, 1]) {
      const phi = sd > 0 ? K.openHalf : -K.openHalf;
      const a = PL(phi, R1, 0), b = PL(phi, R1 + Sh.wall, 0);
      B.tris('concrete', [{ p: a, n: NL(phi + sd * 90), uv: [0, 0], c: 0.55 }, { p: b, n: NL(phi + sd * 90), uv: [0.4, 0], c: 0.55 },
        { p: [b[0], Hl.ceil, b[2]], n: NL(phi + sd * 90), uv: [0.4, Hl.ceil], c: 0.55 }, { p: [a[0], Hl.ceil, a[2]], n: NL(phi + sd * 90), uv: [0, Hl.ceil], c: 0.55 }], [0, 1, 2, 0, 2, 3]);
    }
    // 底の床（円）と、真ん中の排水の格子
    const fv = [{ p: PL(0, 0, Y0), n: UP, uv: [0, 0], c: 0.5 }], fi = [];
    for (let i = 0; i <= NC; i++) { const p = PL((i / NC) * 360, R1, Y0); fv.push({ p, n: UP, uv: [p[0], p[2]], c: 0.55 }); }
    for (let i = 0; i < NC; i++) fi.push(0, i + 1, i + 2);
    // 床の画像は世界の座標で（真ん中の点も）
    fv[0].uv = [fv[0].p[0], fv[0].p[2]];
    B.tris('concrete', fv, fi);
    lb('steel', 0, 0, Y0 + 0.004, 1.0, 1.0, 0.01, DARK);
    for (let k = -3; k <= 3; k++) lb('steel', -0.0, k * 0.13, Y0 + 0.012, 0.95, 0.03, 0.01, GREY);
  }
  // 階段：1 周 60 段（段の高さ 0.2 m）。踏み面・蹴込み・内のふちの面・裏（なめらかなねじれ面）。1 周目の低い所は床まで埋まった塊
  {
    const per = 60, total = per * Sh.turns, rise = pitch / per, dphi = 360 / per, TH = 0.45;
    const stairY = (phi) => Y0 + (pitch * (phi - ph0)) / 360;   // 歩く面の高さ（ph0 からの向き）
    const tv = [], ti = [], uv = [], ui = [];
    const pushQ = (arr, idx, pts, n, c) => { const b = arr.length; for (const [p, uvq] of pts) arr.push({ p, n, uv: uvq, c }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    for (let i = 0; i < total; i++) {
      const pa = ph0 + i * dphi, pb = pa + dphi;
      const ytop = stairY(pa + dphi / 2);   // 歩く面（なめらかな坂）の真ん中：足は段の前で 0.1 m 沈み、奥で 0.1 m 浮く
      const ybot = ytop - rise;
      // 踏み面
      const q = [PL(pa, R0, ytop), PL(pa, R1, ytop), PL(pb, R1, ytop), PL(pb, R0, ytop)];
      pushQ(tv, ti, q.map((p) => [p, [p[0], p[2]]]), UP, 0.72);
      // 蹴込み（下の段から上がる面。向き pa の面は、下の段の側を向く）
      const nR = NL(pa - 90);
      const rq = [PL(pa, R0, ybot), PL(pa, R1, ybot), PL(pa, R1, ytop), PL(pa, R0, ytop)];
      pushQ(tv, ti, rq.map((p, k) => [p, [k === 1 || k === 2 ? R1 - R0 : 0, p[1]]]), nR, 0.6);
      // 段の鼻の黄色い線
      const ny = ytop + 0.004;
      B.tris('paint', [PL(pa, R0 + 0.1, ny), PL(pa, R1 - 0.1, ny), PL(pa + 1.6, R1 - 0.1, ny), PL(pa + 1.6, R0 + 0.1, ny)].map((p) => ({ p, n: UP, uv: [0, 0], c: YELLOW.map((c) => c * 0.75) })), [0, 1, 2, 0, 2, 3]);
      // 内のふちの面（井の側）と裏
      const ua = stairY(pa) - TH, ub = stairY(pb) - TH;
      const low = pa - ph0 < K.lowEnd - ph0;   // 1 周目の低い所：床まで埋める
      const ya0 = low ? Y0 : ua, yb0 = low ? Y0 : ub;
      const nIn = NL(pa + dphi / 2, -1).map((c) => -c);   // 井の側（内向きの逆＝井の真ん中へ）
      pushQ(tv, ti, [[PL(pa, R0, ya0), [pa * DEG * R0, ya0]], [PL(pb, R0, yb0), [pb * DEG * R0, yb0]], [PL(pb, R0, ytop), [pb * DEG * R0, ytop]], [PL(pa, R0, ytop), [pa * DEG * R0, ytop]]], NL(pa + dphi / 2, -1), 0.6);
      if (!low) pushQ(uv, ui, [[PL(pa, R0, ua), [pa * DEG * 3, 0]], [PL(pa, R1, ua), [pa * DEG * 3, R1 - R0]], [PL(pb, R1, ub), [pb * DEG * 3, R1 - R0]], [PL(pb, R0, ub), [pb * DEG * 3, 0]]], DOWN, 0.42);
    }
    // 低い所の終わりの縦の面
    {
      const pe = K.lowEnd, ye = stairY(pe) - TH, n = NL(pe + 90);
      pushQ(tv, ti, [[PL(pe, R0, Y0), [0, 0]], [PL(pe, R1, Y0), [R1 - R0, 0]], [PL(pe, R1, ye), [R1 - R0, ye]], [PL(pe, R0, ye), [0, ye]]], n, 0.55);
    }
    // 上の踊り場
    {
      const pa = ph0, pb = ph0 + Sh.landing, NS = 9;
      for (let k = 0; k < NS; k++) {
        const a = lerp(pa, pb, k / NS), b = lerp(pa, pb, (k + 1) / NS), y = Sh.y1;
        pushQ(tv, ti, [PL(a, R0, y), PL(a, R1, y), PL(b, R1, y), PL(b, R0, y)].map((p) => [p, [p[0], p[2]]]), UP, 0.72);
        pushQ(uv, ui, [PL(a, R0, y - TH), PL(a, R1, y - TH), PL(b, R1, y - TH), PL(b, R0, y - TH)].map((p) => [p, [p[0], p[2]]]), DOWN, 0.42);
        pushQ(tv, ti, [[PL(a, R0, y - TH), [a * DEG * R0, 0]], [PL(b, R0, y - TH), [b * DEG * R0, 0]], [PL(b, R0, y), [b * DEG * R0, TH]], [PL(a, R0, y), [a * DEG * R0, TH]]], NL((a + b) / 2, -1), 0.6);
      }
      const n = NL(pb + 90);
      pushQ(tv, ti, [[PL(pb, R0, Sh.y1 - TH), [0, 0]], [PL(pb, R1, Sh.y1 - TH), [R1 - R0, 0]], [PL(pb, R1, Sh.y1), [R1 - R0, TH]], [PL(pb, R0, Sh.y1), [0, TH]]], n, 0.55);
    }
    B.tris('concrete', tv, ti);
    B.tris('concrete', uv, ui);
    // 手すり（井のふち）：柱 12 度ごと・上の手すりと中の手すり（6 度ごとの短い棒）
    const RR = R0 + 0.06;
    const railY = (phi) => (phi - ph0 >= Sh.turns * 360 ? Sh.y1 : stairY(phi));
    const endPhi = ph0 + Sh.turns * 360 + Sh.landing;
    for (let phi = ph0 + 10; phi <= endPhi + 0.01; phi += 24) {
      const y = railY(phi);
      const p = PL(phi, RR, y + 0.52);
      obox(B, 'steel', p, UP, NL(phi), NL(phi + 90), 1.04, 0.05, 0.05, GREY);
    }
    for (let phi = ph0 + 10; phi < endPhi - 0.01; phi += 12) {
      const pb = Math.min(endPhi, phi + 12);
      for (const hh of [1.02, 0.52]) {
        const a = PL(phi, RR, railY(phi) + hh), b = PL(pb, RR, railY(pb) + hh), d = v3.sub(b, a), L = Math.hypot(...d);
        prism(B, 'steel', v3.mul(v3.add(a, b), 0.5), v3.norm(d), L + 0.02, hh > 1 ? 0.03 : 0.018, hh > 1 ? 5 : 4, hh > 1 ? YELLOW.map((c) => c * 0.8) : GREY, { caps: false });
      }
    }
    // 踊り場の終わりの手すり
    for (let k = 0; k <= 3; k++) { const R = lerp(R0 + 0.06, R1 - 0.05, k / 3); obox(B, 'steel', PL(endPhi, R, Sh.y1 + 0.52), UP, NL(endPhi), NL(endPhi + 90), 1.04, 0.05, 0.05, GREY); }
    for (const hh of [1.02, 0.52]) { const a = PL(endPhi, R0 + 0.06, Sh.y1 + hh), b = PL(endPhi, R1 - 0.05, Sh.y1 + hh), d = v3.sub(b, a); prism(B, 'steel', v3.mul(v3.add(a, b), 0.5), v3.norm(d), Math.hypot(...d), 0.03, 6, GREY, { caps: false }); }
    // 壁の灯り：4 分の 1 周ごと（階段の上 2.4 m）。番号の札（黄色い板）
    for (let phi = ph0 + 45; phi < ph0 + Sh.turns * 360; phi += 90) {
      const y = stairY(phi) + 2.4, i = Math.round((phi - ph0 - 45) / 90);
      const p = PL(phi, R1 - 0.12, y);
      obox(B, 'steel', p, UP, NL(phi), NL(phi + 90), 0.3, 0.2, 0.35, DARK);
      lamps.push({ p: PL(phi, R1 - 0.25, y - 0.05), n: NL(phi, -1), kind: i % 5 === 3 ? 'red' : 'white', size: 0.6, flicker: i === 6 });
      obox(B, 'paint', PL(phi + 4, R1 - 0.01, y - 0.7), UP, NL(phi), NL(phi + 90), 0.35, 0.01, 0.5, YELLOW.map((c) => c * 0.85));
    }
    // 底の灯り（通路の出入り口の脇と、反対の壁。赤い回転灯の台）
    for (const phi of [-32, 150, 230]) {
      const p = PL(phi, R1 - 0.12, 2.6);
      obox(B, 'steel', p, UP, NL(phi), NL(phi + 90), 0.3, 0.2, 0.35, DARK);
      lamps.push({ p: PL(phi, R1 - 0.25, 2.55), n: NL(phi, -1), kind: phi === 150 ? 'red' : 'white', size: 0.7, flicker: false });
    }
    // 壁を這う太い管（縦）
    for (const phi of [200, 205]) {
      const a = PL(phi, R1 - 0.18, Y0), b = PL(phi, R1 - 0.18, Sh.y1);
      prism(B, 'steel', v3.mul(v3.add(a, b), 0.5), UP, Sh.y1, phi === 200 ? 0.12 : 0.07, 8, phi === 200 ? GREY : RUST, { caps: false });
    }
  }

  // =================================================================
  // 縦坑舎（台地の上の丸い建物）
  // =================================================================
  {
    const yF = Sh.y1, yT = yF + Ho.h, Rin = Ho.r, Rout = Ho.r + Ho.wall, NC = 56;
    const dHalf = Math.asin(Ho.doorW / 2 / Rin) / DEG, DHh = 2.7;
    const inDoor = (phi) => { const d = ((phi - Ho.door) % 360 + 540) % 360 - 180; return Math.abs(d) < dHalf; };
    // 床（縦穴の壁の上から建物の壁まで）
    {
      const v = [], idx = [];
      for (let i = 0; i <= NC; i++) {
        const phi = (i / NC) * 360;
        for (const R of [R1, Rin]) { const p = PL(phi, R, yF); v.push({ p, n: UP, uv: [p[0], p[2]], c: 0.7 }); }
      }
      for (let i = 0; i < NC; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      B.tris('concrete', v, idx);
      // 床の黄色い線（縦穴のまわり）
      const pv = [], pi = [];
      for (let i = 0; i <= NC; i++) { const phi = (i / NC) * 360; for (const R of [Ho.parapet + 0.45, Ho.parapet + 0.55]) pv.push({ p: PL(phi, R, yF + 0.004), n: UP, uv: [0, 0], c: YELLOW.map((c) => c * 0.8) }); }
      for (let i = 0; i < NC; i++) { const a = i * 2; pi.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      B.tris('paint', pv, pi);
    }
    // 壁（外と中の面・扉の所は空ける・扉の上）
    {
      const outer = [], oi = [], inner = [], ii = [];
      const ring = (arr, idx, R, n, y0, y1, k) => {
        for (let i = 0; i < NC; i++) {
          const a = (i / NC) * 360, b = ((i + 1) / NC) * 360, mid = (a + b) / 2;
          const lo = inDoor(mid) ? yF + DHh : y0;
          const base = arr.length;
          for (const [phi, y] of [[a, lo], [b, lo], [b, y1], [a, y1]]) arr.push({ p: PL(phi, R, y), n: NL(phi, n), uv: [phi * DEG * R, y], c: k * (y < yF + 1 ? 0.85 : 1) });
          idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      };
      ring(outer, oi, Rout, 1, yF - 0.6, yT, 0.88);
      ring(inner, ii, Rin, -1, yF, yT, 0.72);
      B.tris('concrete', outer, oi); B.tris('concrete', inner, ii);
      // 扉の脇と上の厚み
      for (const sd of [-1, 1]) {
        const phi = Ho.door + sd * dHalf, n = NL(phi - sd * 90);
        B.tris('concrete', [PL(phi, Rin, yF), PL(phi, Rout, yF), PL(phi, Rout, yF + DHh), PL(phi, Rin, yF + DHh)].map((p, k) => ({ p, n, uv: [k === 1 || k === 2 ? 0.5 : 0, p[1]], c: 0.7 })), [0, 1, 2, 0, 2, 3]);
      }
      {
        const a = Ho.door - dHalf, b = Ho.door + dHalf;
        B.tris('concrete', [PL(a, Rin, yF + DHh), PL(b, Rin, yF + DHh), PL(b, Rout, yF + DHh), PL(a, Rout, yF + DHh)].map((p) => ({ p, n: DOWN, uv: [p[0], p[2]], c: 0.6 })), [0, 1, 2, 0, 2, 3]);
      }
      // 外の帯（上の縁）と細い窓（暗いガラス）
      for (let i = 0; i < 6; i++) {
        const phi = Ho.door + 60 * (i + 0.5);
        if (inDoor(phi)) continue;
        obox(B, 'steel', PL(phi, Rout + 0.005, yF + 2.6), UP, NL(phi), NL(phi + 90), 0.25, 0.02, 0.9, DARK);
      }
    }
    // 屋根（上の面・下の面・縁）
    {
      const RR = Rout + 0.35, v = [], idx = [], under = [], ui = [], edge = [], ei = [];
      v.push({ p: PL(0, 0, yT + 0.35), n: UP, uv: [0, 0], c: 0.8 });
      under.push({ p: PL(0, 0, yT), n: DOWN, uv: [0, 0], c: 0.5 });
      for (let i = 0; i <= NC; i++) {
        const phi = (i / NC) * 360;
        const p = PL(phi, RR, yT + 0.35); v.push({ p, n: UP, uv: [p[0], p[2]], c: 0.8 });
        const q = PL(phi, Rin, yT); under.push({ p: q, n: DOWN, uv: [q[0], q[2]], c: 0.5 });
        const e0 = PL(phi, RR, yT - 0.05), e1 = PL(phi, RR, yT + 0.35);
        edge.push({ p: e0, n: NL(phi), uv: [phi * DEG * RR, 0], c: 0.8 }, { p: e1, n: NL(phi), uv: [phi * DEG * RR, 0.4], c: 0.85 });
      }
      v[0].uv = [v[0].p[0], v[0].p[2]]; under[0].uv = [under[0].p[0], under[0].p[2]];
      for (let i = 0; i < NC; i++) { idx.push(0, i + 1, i + 2); ui.push(0, i + 2, i + 1); const a = i * 2; ei.push(a, a + 2, a + 3, a, a + 3, a + 1); }
      B.tris('concrete', v, idx); B.tris('concrete', under, ui); B.tris('concrete', edge, ei);
      // 屋根の下の縁の裏（壁の外から屋根の縁まで）
      const lip = [], li = [];
      for (let i = 0; i <= NC; i++) { const phi = (i / NC) * 360; for (const R of [Rout, RR]) lip.push({ p: PL(phi, R, yT - 0.05), n: DOWN, uv: [0, 0], c: 0.5 }); }
      for (let i = 0; i < NC; i++) { const a = i * 2; li.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      B.tris('concrete', lip, li);
      // 屋根の上：換気の箱・きのこ形の換気口・無線の柱
      lb('steel', 3.5, -3.0, yT + 0.35, 1.8, 1.2, 1.0, OLIVE);
      cyl('steel', -4, 2.5, yT + 0.35, 0.3, 1.4, GREY, 10);
      cyl('steel', -4, 2.5, yT + 1.75, 0.55, 0.15, GREY, 10);
      cyl('steel', 2, 4.5, yT + 0.35, 0.05, 5.5, GREY, 6);
      lamps.push({ p: PL(Math.atan2(4.5, -2) / DEG, Math.hypot(2, 4.5), yT + 5.9), n: UP, kind: 'red', size: 0.35, flicker: false, beacon: true });
    }
    // 縦穴のまわりの手すりの壁（踊り場の所だけ空ける）
    {
      const a0 = ph0 + 4, a1 = ph0 + Sh.landing - 3, R = Ho.parapet;
      const NCp = 64;
      const v = [], idx = [];
      for (let i = 0; i < NCp; i++) {
        const a = (i / NCp) * 360, b = ((i + 1) / NCp) * 360, mid = (a + b) / 2;
        const m = ((mid - a0) % 360 + 360) % 360;
        if (m < a1 - a0) continue;   // 空ける所
        for (const [RR, n] of [[R - 0.15, -1], [R + 0.15, 1]]) {
          const base = v.length;
          for (const [phi, y] of [[a, yF], [b, yF], [b, yF + 1.05], [a, yF + 1.05]]) v.push({ p: PL(phi, RR, y), n: NL(phi, n), uv: [phi * DEG * RR, y], c: 0.75 });
          idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
        const base = v.length;
        for (const [phi, RR] of [[a, R - 0.15], [b, R - 0.15], [b, R + 0.15], [a, R + 0.15]]) { const p = PL(phi, RR, yF + 1.05); v.push({ p, n: UP, uv: [p[0], p[2]], c: 0.85 }); }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      B.tris('concrete', v, idx);
      // 空いた所の両端の面
      for (const phi of [a0, a1]) B.tris('concrete', [PL(phi, R - 0.15, yF), PL(phi, R + 0.15, yF), PL(phi, R + 0.15, yF + 1.05), PL(phi, R - 0.15, yF + 1.05)].map((p) => ({ p, n: NL(phi + 90), uv: [0, p[1]], c: 0.7 })), [0, 1, 2, 0, 2, 3]);
    }
    // 中の灯り・配電の箱・木箱
    lamps.push({ p: PL(Ho.door + 180, 7.6, yT - 0.15), n: DOWN, kind: 'white', size: 0.9, flicker: false });
    lamps.push({ p: PL(Ho.door + 60, 7.6, yT - 0.15), n: DOWN, kind: 'white', size: 0.9, flicker: true });
    { const p = Ho.door + 120, R = Rin - 0.15; obox(B, 'steel', PL(p, R, yF + 1.4), UP, NL(p), NL(p + 90), 0.9, 0.3, 1.2, DGREEN); }
    for (const [p, R] of [[Ho.door + 200, 8.4], [Ho.door + 215, 8.5]]) {
      const [s, t] = (() => { const a = p * DEG; return [-Math.cos(a) * R, Math.sin(a) * R]; })();
      lb('wood', s, t, yF, 0.9, 0.7, 0.6, 0.8, p);
      solid(s, t, 0.55, yF - 1, yF + 1.2);
    }
    // 扉（鉄の戸 2 枚。開いて中の壁に沿う）
    for (const sd of [-1, 1]) {
      const phi = Ho.door + sd * (dHalf + 8.5);
      obox(B, 'steel', PL(phi, Rin - 0.12, yF + DHh / 2), UP, NL(phi), NL(phi + 90), DHh - 0.1, 0.08, Ho.doorW / 2, OLIVE);
    }
    // 扉の上の灯り（外）
    { const p = Ho.door; obox(B, 'steel', PL(p, Rout + 0.12, yF + DHh + 0.35), UP, NL(p), NL(p + 90), 0.25, 0.25, 0.4, DARK); lamps.push({ p: PL(p, Rout + 0.3, yF + DHh + 0.3), n: NL(p), kind: 'amber', size: 0.5, flicker: false }); }
    // 外のまわりのコンクリートの縁（地面の上）
    {
      const v = [], idx = [];
      for (let i = 0; i <= NC; i++) { const phi = (i / NC) * 360; for (const R of [Rout, Rout + 1.6]) { const p = PL(phi, R, yF - 0.02); v.push({ p, n: UP, uv: [p[0], p[2]], c: 0.78 }); } }
      for (let i = 0; i < NC; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      B.tris('slab', v, idx);
    }
    // 視線：壁（扉を空けて 20 の箱）と屋根
    if (sight) {
      for (let i = 0; i < 20; i++) {
        const phi = (i / 20) * 360 + 9;
        if (inDoor(phi)) continue;
        const c = PL(phi, Rin + Ho.wall / 2, yF + Ho.h / 2), L = 2 * Math.PI * (Rin + 0.25) / 20 + 0.1;
        sight.addBox(c, NL(phi + 90), UP, NL(phi), L, Ho.h + 0.6, Ho.wall);
      }
      sight.addBox(PL(0, 0, yT + 0.17), D(1, 0), UP, D(0, 1), 2 * Rout, 0.35, 2 * Rout);
    }
  }

  // 造獸所（地下 3 階。world/lab.js）
  const lab = K.lab ? buildLab(B, K, { obstacles, sight, lamps, seed }) : null;

  const stat = {};
  for (const [k, g] of Object.entries(B.parts)) { const n = g.indices.length / 3 - (tri0[k] || 0); if (n) stat[k] = n; }
  stat.lamps = lamps.length;
  const [hx, hz] = K.toW(0, 0);
  return { lamps, stat, lab, gate, footprints: [{ x: hx, z: hz, r: Ho.r + Ho.wall + 0.5 }] };
}
const B_DOOR_HALF = (K) => K.door.w / 2;

/**
 * 入口の切り通しのまわりの細かい地面（地面と同じ質感）と、灯り（光の板・本物の光）
 */
export function createBunker(app, land, { terrain, lamps = [] }) {
  const K = land?.bunker;
  if (!K) return null;
  const device = app.graphicsDevice;
  // ---- 細かい地面（地面の網の升を 5 つずつに分ける。0.5 m）。ふちの頂点は網と同じ高さ（すき間を作らない） ----
  const SIZE = 640, SEG = 256, half = SIZE / 2, cell = SIZE / SEG, NS = 5, step = cell / NS;
  const H = terrain.analyticAt;
  const cells = K.notchCells, set = new Set(cells.map(([i, j]) => i * 4096 + j));
  const g = { positions: [], uvs: [], colors: [], indices: [] };
  const tile = terrain.uvTile || 2;
  const vmap = new Map();
  const vtx = (gx, gz) => {   // 細かい頂点（世界の細かい升目の番号）
    const k = gx * 65536 + gz;
    if (vmap.has(k)) return vmap.get(k);
    const x = -half + gx * step, z = -half + gz * step;
    // 網の辺の上の頂点：網の升が抜かれていない側に接していれば、網と同じ（2 つの角を直線でつなぐ）
    const ci = Math.floor(gx / NS), cj = Math.floor(gz / NS), onX = gx % NS === 0, onZ = gz % NS === 0;
    let y = H(x, z);
    const near = [];
    if (onX && onZ) near.push([ci - 1, cj - 1], [ci, cj - 1], [ci - 1, cj], [ci, cj]);
    else if (onX) near.push([ci - 1, cj], [ci, cj]);
    else if (onZ) near.push([ci, cj - 1], [ci, cj]);
    if (near.some(([a, b]) => !set.has(a * 4096 + b))) {
      if (onX && !onZ) { const zA = -half + cj * cell, t = (z - zA) / cell; y = lerp(H(x, zA), H(x, zA + cell), t); }
      else if (onZ && !onX) { const xA = -half + ci * cell, t = (x - xA) / cell; y = lerp(H(xA, z), H(xA + cell, z), t); }
    }
    const c = terrain.colorAt(x, z);
    // 切り通しの中（削った所）は土と砂利の色
    const [s, t] = K.toL(x, z);
    const inCut = s >= K.notch.s0 - 0.3 && s <= K.notch.s1 && Math.abs(t) <= K.notch.half;
    const col = inCut ? [0.5, 0.47, 0.42, 0.5] : c;
    g.positions.push(x, y, z); g.uvs.push(x / tile, z / tile); g.colors.push(...col);
    const id = g.positions.length / 3 - 1;
    vmap.set(k, id);
    return id;
  };
  // 扉の面より奥で、扉の面の上の高さより下の三角形は描かない：切り通しの床（−0.15 m）から崖（7〜10 m）へ急に上がる面が、
  //   扉の厚みの中を横切って戸口をふさいでいた（2026-12-20 に撮って見つけた）。そこは扉の面のコンクリートが隠す
  const sF0 = K.doorS - K.notch.wall / 2, tOut = K.notch.half + K.notch.wall / 2 + 0.3;
  const hidden = (ids) => {
    let x = 0, y = 0, z = 0;
    for (const k of ids) { x += g.positions[k * 3]; y += g.positions[k * 3 + 1]; z += g.positions[k * 3 + 2]; }
    x /= 3; y /= 3; z /= 3;
    const [s, t] = K.toL(x, z);
    return s > sF0 - 0.02 && Math.abs(t) < tOut && y < K.faceTop(t) - 0.05;
  };
  let skipped = 0;
  for (const [i, j] of cells) {
    for (let b = 0; b < NS; b++) for (let a = 0; a < NS; a++) {
      const gx = i * NS + a, gz = j * NS + b;
      const p00 = vtx(gx, gz), p10 = vtx(gx + 1, gz), p01 = vtx(gx, gz + 1), p11 = vtx(gx + 1, gz + 1);
      for (const tri of [[p00, p01, p10], [p10, p01, p11]]) { if (hidden(tri)) skipped++; else g.indices.push(...tri); }
    }
  }
  let ground = null;
  if (g.indices.length) {
    const mesh = createMesh(device, g);
    ground = new pc.Entity('bunker-ground');
    ground.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, terrain.material)], castShadows: false, receiveShadows: true });
    app.root.addChild(ground);
    sceneBudget.triangles += g.indices.length / 3;
  }

  // ---- 灯り：光の板（加算。ちらつかない物・ちらつく物・点滅する物（電波塔の赤い灯）・夜だけ点く物（廢營の投光器）の 4 つの形）。カメラに近い 4 つだけ本物の光 ----
  //   廢營の灯り（world/base.js）もここで一緒に描く（main.js が lamps に足して渡す）
  const glow = glowTexture(device);
  const G = {};
  for (const k of ['steady', 'flick', 'blink', 'night']) G[k] = { positions: [], uvs: [], colors: [], indices: [] };
  const quad = (q, c, a, b, col) => {
    const base = q.positions.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      q.positions.push(c[0] + a[0] * u + b[0] * v, c[1] + a[1] * u + b[1] * v, c[2] + a[2] * u + b[2] * v);
      q.uvs.push((u + 1) / 2, (v + 1) / 2); q.colors.push(col[0], col[1], col[2], 1);
    }
    q.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (const L of lamps) {
    const q = L.blink ? G.blink : L.night ? G.night : L.flicker ? G.flick : G.steady, col = LAMP[L.kind] || LAMP.white, n = L.n;
    // 面の 2 つの軸（n に直角）
    const a0 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : v3.norm(v3.cross(n, [0, 1, 0])), b0 = v3.norm(v3.cross(n, a0));
    const k = L.kind === 'screen' ? 0.5 : 1;
    if (L.pool) { quad(q, L.p, [L.size, 0, 0], [0, 0, L.size], col.map((c) => c * 0.3)); continue; }   // 照らされた地面（廢營の投光器の下）
    // 明るい芯と、まわりのぼんやりした光
    quad(q, v3.add(L.p, v3.mul(n, 0.02)), v3.mul(a0, L.size * 0.35), v3.mul(b0, L.size * 0.35), col.map((c) => c * 1.6 * k));
    quad(q, v3.add(L.p, v3.mul(n, 0.04)), v3.mul(a0, L.size * 1.3), v3.mul(b0, L.size * 1.3), col.map((c) => c * 0.35 * k));
    // 遠くから見える灯（点滅・投光器）は、どの向きからも見えるよう、横向きの板を 2 枚足す
    if (L.blink || L.flood) for (const ax of [[1, 0, 0], [0, 0, 1]]) quad(q, L.p, v3.mul(ax, L.size * 1.1), [0, L.size * 1.1, 0], col.map((c) => c * 0.9 * k));
  }
  const parts = {};
  for (const [k, q] of Object.entries(G)) {
    if (!q.indices.length) continue;
    const m = new pc.StandardMaterial();
    m.useLighting = false; m.useSkybox = false; m.useFog = false;
    m.diffuse = new pc.Color(0, 0, 0);
    m.emissive = new pc.Color(1, 1, 1); m.emissiveVertexColor = true; m.emissiveMap = glow;
    m.emissiveIntensity = 1;
    m.blendType = pc.BLEND_ADDITIVE; m.depthWrite = false; m.cull = pc.CULLFACE_NONE;
    m.update();
    const e = new pc.Entity(`bunker-lamps-${k}`);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(createMesh(device, q), m)], castShadows: false, receiveShadows: false });
    app.root.addChild(e);
    parts[k] = { e, m, last: 1 };
    if (k === 'night') { e.enabled = false; parts[k].last = 0; }
    sceneBudget.triangles += q.indices.length / 3;
  }
  // 本物の光（影なし）：縦坑舎の上の赤い灯（遠くから見える）は光の板だけ
  const POOL = 4, REACH = 24;
  const sources = lamps.filter((L) => !L.beacon && !L.blink && !L.flood && !L.pool && L.kind !== 'screen' && L.size >= 0.25);
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const e = new pc.Entity(`bunker-light-${i}`);
    e.addComponent('light', { type: 'omni', color: new pc.Color(1, 1, 1), intensity: 0, range: 8, castShadows: false });
    e.enabled = false;
    app.root.addChild(e);
    pool.push({ e, src: null });
  }
  const [bx, bz] = K.toW(-20, 0);
  const [lx, lz] = K.lab ? K.toW(-2, -26) : [1e9, 1e9];   // 造獸所の真ん中あたり
  // 廢營の灯り（地上）のまわりでも本物の光を選ぶ
  const extra = lamps.filter((L) => L.base);
  const ex = extra.length ? extra.reduce((a, L) => a + L.p[0], 0) / extra.length : 0, ez = extra.length ? extra.reduce((a, L) => a + L.p[2], 0) / extra.length : 0;
  // 洞窟の中の灯り（2026-12-21。⑩ world/cave-works.js）：そのどれかの 30 m 以内でも、本物の光を選ぶ
  const caveLamps = lamps.filter((L) => L.cave);
  let pick = 0, t = 0, flickV = 1, night = 0;
  const setPart = (k, v) => { const P = parts[k]; if (!P || Math.abs(P.last - v) < 0.02) return; P.last = v; P.e.enabled = v > 0.01; P.m.emissiveIntensity = v; P.m.update(); };
  return {
    ground, counts: { lamps: lamps.length, groundTris: g.indices.length / 3 },
    /** night：夜の度合い（0〜1。main.js の lampK）。投光器は夜だけ点く */
    update(dt, cx, cy, cz, nightK = 0) {
      t += dt;
      night = nightK;
      // ちらつき：ときどき一瞬消える
      const n = Math.sin(t * 23.1) * 0.5 + Math.sin(t * 7.7) * 0.5;
      flickV = n > 0.82 ? 0.15 : 0.9 + 0.1 * Math.sin(t * 50);
      setPart('flick', flickV);
      // 電波塔の赤い灯：1.6 秒ごとに 0.5 秒だけ点く
      setPart('blink', (t % 1.6) < 0.5 ? 1 : 0.06);
      setPart('night', night > 0.05 ? night : 0);
      // 遠くにいる時は本物の光を出さない
      pick -= dt;
      if (pick <= 0) {
        pick = 0.3;
        const far = Math.hypot(cx - bx, cz - bz) > 90 && Math.hypot(cx - K.S.x, cz - K.S.z) > 40 && Math.hypot(cx - lx, cz - lz) > 45 && (!extra.length || Math.hypot(cx - ex, cz - ez) > 60)
          && !caveLamps.some((L) => Math.hypot(cx - L.p[0], cz - L.p[2]) < 30);
        const near = far ? [] : sources.map((s) => ({ s, d: Math.hypot(s.p[0] - cx, (s.p[1] - cy) * 3, s.p[2] - cz) })).filter((q) => q.d < REACH)   // 上下は 3 倍に数える（ほかの階の灯りを選ばない。造獸所）
       .sort((a, b) => a.d - b.d).slice(0, POOL);
        pool.forEach((q, i) => {
          const s = near[i]?.s || null;
          q.src = s;
          q.e.enabled = !!s;
          if (s) {
            q.e.setPosition(s.p[0] + s.n[0] * 0.3, s.p[1] + s.n[1] * 0.3, s.p[2] + s.n[2] * 0.3);
            const c = LAMP[s.kind] || LAMP.white;
            q.e.light.color = new pc.Color(c[0], c[1], c[2]);
            q.e.light.range = s.kind === 'red' || s.kind === 'amber' || s.kind === 'green' ? 4.5 : 8;
          }
        });
      }
      for (const q of pool) {
        if (!q.src) continue;
        const base = q.src.kind === 'red' || q.src.kind === 'green' ? 0.5 : q.src.kind === 'amber' ? 0.9 : q.src.kind === 'teal' ? 1.1 : 1.5;
        q.e.light.intensity = base * (q.src.flicker ? flickV : 1);
      }
    },
  };
}
