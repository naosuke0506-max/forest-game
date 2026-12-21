// 造獸所（ぞうじゅうじょ）の見た目（2026-12-21。ダークファンタジーの仕上げ ⑨「廢營の地下 3 階」）。形と床・壁の計算は world/lab-plan.js（land.bunker.lab）。
//   buildLab：村の入れ物（world/build-kit.js。質感ごとに 1 つの描画命令）に、前室・降坑の壁と螺旋の階段・地下 3 階の部屋・家具・
//     巨槽の中の壁と放水路を貯める。灯りは地下壕の灯り（world/bunker.js の createBunker）の並びに足す。家具の当たり判定と視線の箱も登録する
//   createLab：透ける物と動く物（窓のガラス・培養槽の液・巨槽の水面と濁り・水門・巨槽の影）と、水門を開ける台（main.js が呼ぶ）
// 人が消えた直後の研究所：灯りは点いたまま・培養槽のいくつかは割れて空・檻の 1 つは内から破られている。血や死体は無い（利用者が決めた「静か」の続き）。
// 巨槽の中の生き物の模型は、利用者が作る（ChatGPT の絵 → Tripo）。届くまでは、暗い影と光る目だけ（❓）
import * as pc from 'playcanvas';
import { obox, prism, v3 } from './build-kit.js';
import { createMesh, sceneBudget } from '../core/mesh-utils.js';
import { glowTexture } from './roadside.js';
import { createRandom } from '../core/random.js';

const DEG = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// 色（sRGB の頂点色）
const GREY = [0.46, 0.47, 0.48], DARK = [0.16, 0.17, 0.18], STEEL = [0.55, 0.57, 0.58], RUST = [0.42, 0.26, 0.16];
const YELLOW = [0.86, 0.66, 0.1], BLACK = [0.07, 0.07, 0.07], RED = [0.55, 0.08, 0.06], WHITE = [0.85, 0.85, 0.82];
const TILE = [0.62, 0.68, 0.66], LOWBAND = [0.24, 0.31, 0.3], TEAL = [0.12, 0.24, 0.24], OLIVE = [0.34, 0.37, 0.25];
const FLESH = [0.08, 0.06, 0.06];   // 培養槽の中の影（暗い。液の光で形だけ見える）

/**
 * 村の入れ物に造獸所の形を貯め、当たり判定・視線の箱を登録する
 * @param {object} B 村の入れ物（build-kit の builder）
 * @param {object} K 地下壕の計算（land.bunker）。K.lab が造獸所
 * @param {object[]} lamps 地下壕の灯りの並び（足していく）
 */
export function buildLab(B, K, { obstacles, sight = null, lamps, seed = 1 }) {
  const L = K.lab;
  if (!L) return null;
  const rand = createRandom(seed + 9091), rnd = () => rand.next();
  const W = L.well, St = L.stairs, FL = L.floors, F3 = FL[FL.length - 1], T = L.tank;
  const [cs, ct] = L.c;
  const tri0 = Object.fromEntries(Object.entries(B.parts).map(([k, g]) => [k, g.indices.length / 3]));
  // ---- 座標の道具 ----
  const P = (s, t, y) => { const [x, z] = K.toW(s, t); return [x, y, z]; };
  const D = (ds, dt) => [K.u[0] * ds + K.v[0] * dt, 0, K.u[1] * ds + K.v[1] * dt];
  const UP = [0, 1, 0], DOWN = [0, -1, 0];
  const PL = (phi, R, y) => { const p = phi * DEG; return P(cs - Math.cos(p) * R, ct + Math.sin(p) * R, y); };
  const NL = (phi, k = 1) => { const p = phi * DEG; return D(-Math.cos(p) * k, Math.sin(p) * k); };   // phi の外向き（k = -1 で内向き）
  function vq(surf, s0, t0, s1, t1, y0a, y1a, y0b, y1b, n, shade = 1, u0 = 0) {
    const Lg = Math.hypot(s1 - s0, t1 - t0), c = Array.isArray(shade) ? shade : [shade, shade, shade];
    B.tris(surf, [
      { p: P(s0, t0, y0a), n, uv: [u0, y0a], c }, { p: P(s1, t1, y0b), n, uv: [u0 + Lg, y0b], c },
      { p: P(s1, t1, y1b), n, uv: [u0 + Lg, y1b], c }, { p: P(s0, t0, y1a), n, uv: [u0, y1a], c },
    ], [0, 1, 2, 0, 2, 3]);
  }
  function hq(surf, pts, y, n, shade = 1) {
    const c = Array.isArray(shade) ? shade : [shade, shade, shade];
    B.tris(surf, pts.map(([s, t]) => { const p = P(s, t, y); return { p, n, uv: [p[0], p[2]], c }; }), [0, 1, 2, 0, 2, 3]);
  }
  function lb(surf, s, t, y0, ls, lt, h, shade = 1, rot = 0, opts = {}) {
    const r = rot * DEG, a = D(Math.cos(r), Math.sin(r)), n = D(-Math.sin(r), Math.cos(r));
    obox(B, surf, P(s, t, y0 + h / 2), a, UP, n, ls, h, lt, shade, opts);
  }
  function cyl(surf, s, t, y0, r, h, shade = 1, sides = 10, caps = true) { prism(B, surf, P(s, t, y0 + h / 2), UP, h, r, sides, shade, { caps }); }
  function pipe(surf, a, b, r, shade = 1, sides = 8) {
    const pa = P(...a), pb = P(...b), d = v3.sub(pb, pa), Lg = Math.hypot(...d);
    prism(B, surf, v3.mul(v3.add(pa, pb), 0.5), v3.norm(d), Lg, r, sides, shade, { caps: false });
  }
  const lamp = (s, t, y, kind = 'white', size = 0.5, n = DOWN, flicker = false) => lamps.push({ p: P(s, t, y), n, kind, size, flicker });
  const solid = (s, t, r, y0, y1) => { const [x, z] = K.toW(s, t); obstacles.add(x, z, r, true, { y0, y1, air: true }); };
  const sbox = (s, t, y0, ls, lt, h) => sight?.addBox(P(s, t, y0 + h / 2), D(1, 0), UP, D(0, 1), ls, h, lt);

  // =================================================================
  // 前室（地下壕の通路 → 降坑）
  // =================================================================
  const V = L.vest, vt0 = ct + Math.sqrt((W.rOut + W.wall) ** 2 - ((V.s1 - V.s0) / 2) ** 2);   // 降坑の壁の外の面（前室の奥）
  {
    hq('concrete', [[V.s0, vt0], [V.s1, vt0], [V.s1, -2.4], [V.s0, -2.4]], 0, UP, 0.58);
    hq('concrete', [[V.s0, vt0], [V.s1, vt0], [V.s1, -2.4], [V.s0, -2.4]], V.ceil, DOWN, 0.45);
    for (const [s, sd] of [[V.s0, 1], [V.s1, -1]]) {
      vq('plaster', s, vt0, s, -2.4, 0, V.ceil, 0, V.ceil, D(sd, 0), 0.5);
      vq('paint', s + sd * 0.005, vt0, s + sd * 0.005, -2.4, 0, 1.1, 0, 1.1, D(sd, 0), LOWBAND);
    }
    // 地下壕の通路の壁の裏（扉の脇と上）
    const d0 = V.door - V.doorW / 2, d1 = V.door + V.doorW / 2;
    vq('plaster', V.s0, -2.4, d0, -2.4, 0, V.ceil, 0, V.ceil, D(0, -1), 0.5);
    vq('plaster', d1, -2.4, V.s1, -2.4, 0, V.ceil, 0, V.ceil, D(0, -1), 0.5);
    vq('plaster', d0, -2.4, d1, -2.4, 2.25, V.ceil, 2.25, V.ceil, D(0, -1), 0.5);
    // 奥（降坑の壁の外の面。扉の脇と上）
    const e0 = cs - St.doorW / 2, e1 = cs + St.doorW / 2;
    vq('concrete', V.s0, vt0, e0, vt0, 0, V.ceil, 0, V.ceil, D(0, 1), 0.55);
    vq('concrete', e1, vt0, V.s1, vt0, 0, V.ceil, 0, V.ceil, D(0, 1), 0.55);
    vq('concrete', e0, vt0, e1, vt0, St.doorH, V.ceil, St.doorH, V.ceil, D(0, 1), 0.55);
    // 扉の上の黄と黒の縞・赤い灯・天井の灯（ちらつく）・床の黄色い線
    for (let i = 0; i < 8; i++) {
      const a = lerp(d0 - 0.1, d1 + 0.1, i / 8), b = lerp(d0 - 0.1, d1 + 0.1, (i + 1) / 8);
      vq('paint', a, -2.405, b, -2.405, 2.3, 2.5, 2.3, 2.5, D(0, -1), i % 2 ? BLACK : YELLOW);
    }
    lb('steel', cs, -2.55, 2.62, 0.3, 0.2, 0.22, DARK);
    lamp(cs, -2.68, 2.72, 'red', 0.3, D(0, -1), true);
    lb('steel', cs, (vt0 - 2.4) / 2, V.ceil - 0.1, 0.35, 1.2, 0.1, DARK);
    lamp(cs, (vt0 - 2.4) / 2, V.ceil - 0.12, 'cold', 0.7, DOWN, true);
    for (const sd of [-1, 1]) hq('paint', [[cs + sd * 1.0 - 0.05, vt0], [cs + sd * 1.0 + 0.05, vt0], [cs + sd * 1.0 + 0.05, -2.45], [cs + sd * 1.0 - 0.05, -2.45]], 0.006, UP, YELLOW.map((c) => c * 0.8));
    // 消毒の台（研究所の入口らしく）
    lb('steel', V.s0 + 0.25, -5.0, 0, 0.4, 0.9, 1.0, STEEL);
    lb('steel', V.s0 + 0.25, -5.0, 1.0, 0.42, 0.95, 0.05, GREY);
    solid(V.s0 + 0.3, -5.0, 0.45, -1, 1.2);
    for (const sd of [-1, 1]) sbox(sd < 0 ? V.s0 - 0.2 : V.s1 + 0.2, (vt0 - 2.4) / 2, 0, 0.4, -2.4 - vt0, V.ceil);
  }

  // =================================================================
  // 降坑：壁・天井・底・螺旋の階段・手すり・灯り
  // =================================================================
  const R0 = W.rIn, R1 = W.rOut, eh = L.exitHalf;
  const inDoor = (phi, c) => Math.abs(((phi - c) % 360 + 540) % 360 - 180) < eh - 1e-6;
  {
    // 壁の列：48 等分 ＋ 扉の縁
    const cols = new Set();
    for (let i = 0; i <= 48; i++) cols.add(+((i / 48) * 360).toFixed(4));
    for (const c of [St.entry, St.exit]) { cols.add(+(c - eh).toFixed(4)); cols.add(+(c + eh).toFixed(4)); }
    const list = [...cols].sort((a, b) => a - b);
    const v = [], idx = [];
    const shadeAt = (y) => 0.38 + 0.2 * smooth(F3, 0, y);
    const quad = (pa, pb, y0, y1) => {
      const b0 = v.length;
      for (const [phi, y] of [[pa, y0], [pb, y0], [pb, y1], [pa, y1]]) v.push({ p: PL(phi, R1, y), n: NL(phi, -1), uv: [phi * DEG * R1, y], c: shadeAt(y) });
      idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    };
    for (let i = 0; i < list.length - 1; i++) {
      const pa = list[i], pb = list[i + 1], pm = (pa + pb) / 2;
      const cut = [];
      if (inDoor(pm, St.entry)) cut.push([0, St.doorH]);
      if (inDoor(pm, St.exit)) for (const y of FL) cut.push([y, y + St.doorH]);
      cut.sort((p, q) => p[0] - q[0]);
      let y = F3;
      for (const [a, b] of cut) { if (a > y + 1e-6) for (let yy = y; yy < a - 1e-6; yy += 4) quad(pa, pb, yy, Math.min(a, yy + 4)); y = Math.max(y, b); }
      for (let yy = y; yy < W.top - 1e-6; yy += 4) quad(pa, pb, yy, Math.min(W.top, yy + 4));
    }
    B.tris('concrete', v, idx);
    // 天井と底（円）
    const disc = (y, n, c) => {
      const dv = [{ p: PL(0, 0, y), n, uv: [0, 0], c }], di = [];
      for (let i = 0; i <= 40; i++) { const p = PL((i / 40) * 360, R1, y); dv.push({ p, n, uv: [p[0], p[2]], c }); }
      dv[0].uv = [dv[0].p[0], dv[0].p[2]];
      for (let i = 0; i < 40; i++) di.push(0, i + 1, i + 2);
      B.tris('concrete', dv, di);
    };
    disc(W.top, DOWN, 0.4);
    disc(F3, UP, 0.45);
    // 底の真ん中の排水の格子
    { const [s, t] = [cs, ct]; lb('steel', s, t, F3 + 0.004, 1.0, 1.0, 0.01, DARK); for (let k = -3; k <= 3; k++) lb('steel', s, t + k * 0.13, F3 + 0.012, 0.95, 0.03, 0.01, GREY); }
    // 前室の扉（90°）の壁の厚み（脇と上）
    for (const sd of [-1, 1]) {
      const phi = St.entry + sd * eh, n = NL(phi - sd * 90);
      B.tris('concrete', [PL(phi, R1, 0), PL(phi, R1 + W.wall, 0), PL(phi, R1 + W.wall, St.doorH), PL(phi, R1, St.doorH)].map((p, k) => ({ p, n, uv: [k === 1 || k === 2 ? 0.4 : 0, p[1]], c: 0.5 })), [0, 1, 2, 0, 2, 3]);
    }
    { const a = St.entry - eh, b = St.entry + eh; B.tris('concrete', [PL(a, R1, St.doorH), PL(b, R1, St.doorH), PL(b, R1 + W.wall, St.doorH), PL(a, R1 + W.wall, St.doorH)].map((p) => ({ p, n: DOWN, uv: [p[0], p[2]], c: 0.45 })), [0, 1, 2, 0, 2, 3]); }
    // 階の印：出口の右の壁に黄色い帯（地下一階は 1 本・二階は 2 本・三階は 3 本）と赤い灯
    FL.forEach((y, i) => {
      for (let k = 0; k <= i; k++) {
        const phi = St.exit + eh + 4 + k * 3.2;
        obox(B, 'paint', PL(phi, R1 - 0.01, y + 1.6), UP, NL(phi), NL(phi + 90), 1.1, 0.01, 0.35, YELLOW.map((c) => c * 0.85));
      }
      lb('steel', ...(() => { const p = (St.exit - eh - 6) * DEG; return [cs - Math.cos(p) * (R1 - 0.12), ct + Math.sin(p) * (R1 - 0.12)]; })(), y + 2.5, 0.25, 0.25, 0.3, DARK);
      lamps.push({ p: PL(St.exit - eh - 6, R1 - 0.26, y + 2.6), n: NL(St.exit - eh - 6, -1), kind: 'red', size: 0.32, flicker: i === 1 });
    });
  }
  // 階段：踏み面・蹴込み・井の側の面・裏。踊り場は平ら。いちばん下の坂の低い所は床まで埋める
  {
    const TH = St.thick, tv = [], ti = [], uv = [], ui = [];
    const pushQ = (arr, idx, pts, n, c) => { const b = arr.length; for (const [p, q] of pts) arr.push({ p, n, uv: q, c }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const last = L.segs[L.segs.length - 1];
    let prevTop = null;
    for (const g of L.segs) {
      const n = Math.max(1, Math.round((g.b - g.a) / 6)), dphi = (g.b - g.a) / n;
      for (let i = 0; i < n; i++) {
        const pa = g.a + i * dphi, pb = pa + dphi;
        const ytop = g.landing ? g.y0 : L.segY(g, (pa + pb) / 2);
        // 踏み面
        pushQ(tv, ti, [PL(pa, R0, ytop), PL(pa, R1, ytop), PL(pb, R1, ytop), PL(pb, R0, ytop)].map((p) => [p, [p[0], p[2]]]), UP, 0.62);
        // 蹴込み（前の段が高い所）：向き pa の面。下りる向き（phi が増える向き）を向く
        if (prevTop !== null && prevTop > ytop + 0.01) {
          const nR = NL(pa + 90);
          pushQ(tv, ti, [PL(pa, R0, ytop), PL(pa, R1, ytop), PL(pa, R1, prevTop), PL(pa, R0, prevTop)].map((p, k) => [p, [k === 1 || k === 2 ? R1 - R0 : 0, p[1]]]), nR, 0.52);
          B.tris('paint', [PL(pa, R0 + 0.1, prevTop + 0.004), PL(pa, R1 - 0.1, prevTop + 0.004), PL(pa - 1.4, R1 - 0.1, prevTop + 0.004), PL(pa - 1.4, R0 + 0.1, prevTop + 0.004)].map((p) => ({ p, n: UP, uv: [0, 0], c: YELLOW.map((c) => c * 0.7) })), [0, 1, 2, 0, 2, 3]);
        }
        prevTop = ytop;
        // 井の側の面と裏
        const ua = (g.landing ? g.y0 : L.segY(g, pa)) - TH, ub = (g.landing ? g.y0 : L.segY(g, pb)) - TH;
        const low = g === last && pa >= L.lowStart - 1e-6;
        const ya0 = low ? F3 : ua, yb0 = low ? F3 : ub;
        pushQ(tv, ti, [[PL(pa, R0, ya0), [pa * DEG * R0, ya0]], [PL(pb, R0, yb0), [pb * DEG * R0, yb0]], [PL(pb, R0, ytop), [pb * DEG * R0, ytop]], [PL(pa, R0, ytop), [pa * DEG * R0, ytop]]], NL((pa + pb) / 2, -1), 0.5);
        if (!low) pushQ(uv, ui, [[PL(pa, R0, ua), [pa * DEG * 3, 0]], [PL(pa, R1, ua), [pa * DEG * 3, R1 - R0]], [PL(pb, R1, ub), [pb * DEG * 3, R1 - R0]], [PL(pb, R0, ub), [pb * DEG * 3, 0]]], DOWN, 0.36);
      }
    }
    // 上の踊り場の端（坂へ続かない方）の縦の面と、いちばん下の低い所の始まりの縦の面
    { const p = L.segs[0].a, n = NL(p - 90); pushQ(tv, ti, [[PL(p, R0, -TH), [0, 0]], [PL(p, R1, -TH), [R1 - R0, 0]], [PL(p, R1, 0), [R1 - R0, TH]], [PL(p, R0, 0), [0, TH]]], n, 0.5); }
    { const p = L.lowStart, ye = L.segY(last, p) - TH, n = NL(p - 90); pushQ(tv, ti, [[PL(p, R0, F3), [0, 0]], [PL(p, R1, F3), [R1 - R0, 0]], [PL(p, R1, ye), [R1 - R0, ye]], [PL(p, R0, ye), [0, ye]]], n, 0.5); }
    B.tris('concrete', tv, ti);
    B.tris('concrete', uv, ui);
    // 手すり（井のふち）：柱 24 度ごと・上の手すりと中の手すり
    const RR = R0 + 0.06, a0 = L.segs[0].a, a1 = last.b;
    const walkY = (u) => { for (const g of L.segs) if (u >= g.a - 1e-6 && u <= g.b + 1e-6) return L.segY(g, u); return F3; };
    for (let u = a0 + 2; u <= a1 - 30; u += 24) obox(B, 'steel', PL(u, RR, walkY(u) + 0.52), UP, NL(u), NL(u + 90), 1.04, 0.05, 0.05, GREY);
    for (let u = a0 + 2; u < a1 - 30; u += 12) {
      const ub = Math.min(a1 - 30, u + 12);
      for (const hh of [1.02, 0.52]) {
        const a = PL(u, RR, walkY(u) + hh), b = PL(ub, RR, walkY(ub) + hh), d = v3.sub(b, a), Lg = Math.hypot(...d);
        prism(B, 'steel', v3.mul(v3.add(a, b), 0.5), v3.norm(d), Lg + 0.02, hh > 1 ? 0.03 : 0.018, hh > 1 ? 5 : 4, hh > 1 ? YELLOW.map((c) => c * 0.8) : GREY, { caps: false });
      }
    }
    // 上の踊り場の端の手すり（横切る）
    for (let k = 0; k <= 3; k++) { const R = lerp(R0 + 0.06, R1 - 0.05, k / 3); obox(B, 'steel', PL(a0 + 1, R, 0.52), UP, NL(a0), NL(a0 + 90), 1.04, 0.05, 0.05, GREY); }
    for (const hh of [1.02, 0.52]) { const a = PL(a0 + 1, R0 + 0.06, hh), b = PL(a0 + 1, R1 - 0.05, hh), d = v3.sub(b, a); prism(B, 'steel', v3.mul(v3.add(a, b), 0.5), v3.norm(d), Math.hypot(...d), 0.03, 6, GREY, { caps: false }); }
    // 壁の灯り：4 分の 1 周ごと（歩く面の上 2.4 m）。ところどころ消え・ちらつく
    let i = 0;
    for (let u = a0 + 45; u < a1 - 20; u += 90, i++) {
      if (inDoor(u, St.exit) || inDoor(u, St.entry)) continue;
      const y = walkY(u) + 2.4;
      obox(B, 'steel', PL(u, R1 - 0.12, y), UP, NL(u), NL(u + 90), 0.3, 0.2, 0.35, DARK);
      if (i % 7 !== 4) lamps.push({ p: PL(u, R1 - 0.25, y - 0.05), n: NL(u, -1), kind: i % 4 === 2 ? 'teal' : 'cold', size: 0.55, flicker: i % 5 === 1 });
    }
    // 壁を這う太い管（縦）
    for (const [phi, r, c] of [[150, 0.12, GREY], [155, 0.07, RUST], [205, 0.09, DARK]]) {
      const a = PL(phi, R1 - 0.16, F3), b = PL(phi, R1 - 0.16, W.top);
      prism(B, 'steel', v3.mul(v3.add(a, b), 0.5), UP, W.top - F3, r, 8, c, { caps: false });
    }
  }

  // =================================================================
  // 部屋の殻：床・天井・4 つの面（扉と窓を空ける）・腰の帯
  // =================================================================
  const IN = { s0: [1, 0], s1: [-1, 0], t0: [0, 1], t1: [0, -1] };
  const LOOK = {
    hall: { floor: 'concrete', fc: 0.5, wall: 'plaster', wc: 0.46 },
    lab: { floor: 'flags', fc: 0.46, wall: 'plaster', wc: 0.52 },
    tank: { floor: 'concrete', fc: 0.5, wall: 'concrete', wc: 0.5 },
  };
  const lookOf = (r) => (r.hall ? LOOK.hall : r.id === 'control' || r.id === 'gallery' || r.id === 'pump' || r.id === 'feed' ? LOOK.tank : LOOK.lab);
  for (const r of L.rooms) {
    const lk = lookOf(r), y0 = r.y, y1 = r.ceil;
    hq(lk.floor, [[r.s0, r.t0], [r.s1, r.t0], [r.s1, r.t1], [r.s0, r.t1]], y0, UP, lk.fc);
    hq('concrete', [[r.s0, r.t0], [r.s1, r.t0], [r.s1, r.t1], [r.s0, r.t1]], y1, DOWN, 0.38);
    for (const edge of ['s0', 's1', 't0', 't1']) {
      const along = edge[0] === 't' ? 's' : 't', lo = along === 's' ? r.s0 : r.t0, hi = along === 's' ? r.s1 : r.t1, v = r[edge];
      const n = D(...IN[edge]), e = 0.005, vi = v + IN[edge][along === 's' ? 1 : 0] * e;
      const holes = (L.gaps.get(`${r.id}:${edge}`) || []).map(([a, b, h]) => ({ a, b, lo: 0, hi: h }));
      const win = edge === 't0' ? L.windows[r.id] : null;
      if (win) holes.push({ a: win.s0, b: win.s1, lo: win.y0, hi: win.y1 });
      holes.sort((p, q) => p.a - q.a);
      const pt = (a, w = v) => (along === 's' ? [a, w] : [w, a]);
      const wall = (a, b, ya, yb) => { if (b - a < 1e-3 || yb - ya < 1e-3) return; const [s0, t0] = pt(a), [s1, t1] = pt(b); vq(lk.wall, s0, t0, s1, t1, y0 + ya, y0 + yb, y0 + ya, y0 + yb, n, lk.wc, a - lo); };
      const band = (a, b, top) => { if (b - a < 1e-3) return; const [s0, t0] = pt(a, vi), [s1, t1] = pt(b, vi); vq('paint', s0, t0, s1, t1, y0, y0 + top, y0, y0 + top, n, r.hall ? LOWBAND : LOWBAND.map((c) => c * 1.2)); };
      let cur = lo;
      for (const h of holes) {
        wall(cur, h.a, 0, L.ceil); band(cur, h.a, 1.1);
        if (h.lo > 0) { wall(h.a, h.b, 0, h.lo); band(h.a, h.b, Math.min(1.1, h.lo)); }
        wall(h.a, h.b, h.hi, L.ceil);
        cur = h.b;
      }
      wall(cur, hi, 0, L.ceil); band(cur, hi, 1.1);
    }
  }
  // 扉の厚み（部屋どうし）：脇・上・敷居
  for (const d of L.doorList) {
    const a = d.at - d.w / 2, b = d.at + d.w / 2, y = d.y, h = L.doorH;
    if (d.axis === 's') {
      vq('concrete', a, d.lo, a, d.hi, y, y + h, y, y + h, D(1, 0), 0.45);
      vq('concrete', b, d.lo, b, d.hi, y, y + h, y, y + h, D(-1, 0), 0.45);
      hq('concrete', [[a, d.lo], [b, d.lo], [b, d.hi], [a, d.hi]], y + h, DOWN, 0.4);
      hq('concrete', [[a, d.lo], [b, d.lo], [b, d.hi], [a, d.hi]], y + 0.003, UP, 0.5);
    } else {
      vq('concrete', d.lo, a, d.hi, a, y, y + h, y, y + h, D(0, 1), 0.45);
      vq('concrete', d.lo, b, d.hi, b, y, y + h, y, y + h, D(0, -1), 0.45);
      hq('concrete', [[d.lo, a], [d.hi, a], [d.hi, b], [d.lo, b]], y + h, DOWN, 0.4);
      hq('concrete', [[d.lo, a], [d.hi, a], [d.hi, b], [d.lo, b]], y + 0.003, UP, 0.5);
    }
  }
  // 廊 → 降坑の扉の厚み（廊の壁から降坑の壁の中の面まで）
  for (const r of L.rooms) if (r.hall) {
    const a = cs - St.doorW / 2, b = cs + St.doorW / 2, tin = ct - Math.sqrt(R1 * R1 - (St.doorW / 2) ** 2), y = r.y, h = St.doorH;
    vq('concrete', a, r.t1, a, tin, y, y + h, y, y + h, D(1, 0), 0.45);
    vq('concrete', b, r.t1, b, tin, y, y + h, y, y + h, D(-1, 0), 0.45);
    hq('concrete', [[a, r.t1], [b, r.t1], [b, tin], [a, tin]], y + h, DOWN, 0.4);
    hq('concrete', [[a, r.t1], [b, r.t1], [b, tin + 0.05], [a, tin + 0.05]], y + 0.003, UP, 0.5);
    // 扉の上の縞と、階の名の札（黄色い板に黒い帯の数＝階）
    for (let i = 0; i < 8; i++) { const p = lerp(a - 0.2, b + 0.2, i / 8), q = lerp(a - 0.2, b + 0.2, (i + 1) / 8); vq('paint', p, r.t1 - 0.005, q, r.t1 - 0.005, y + h + 0.1, y + h + 0.3, y + h + 0.1, y + h + 0.3, D(0, -1), i % 2 ? BLACK : YELLOW); }
  }
  // 視線：部屋の壁（部屋ごとに 4 つの辺。扉の所は空ける）
  if (sight) for (const r of L.rooms) {
    for (const edge of ['s0', 's1', 't0', 't1']) {
      const { along, runs } = L.edgeRun(r, edge);
      const sign = edge[1] === '0' ? -1 : 1, v = r[edge] + sign * 0.2;
      for (const [a, b] of runs) {
        if (along === 's') sbox((a + b) / 2, v, r.y, b - a, 0.4, L.ceil);
        else sbox(v, (a + b) / 2, r.y, 0.4, b - a, L.ceil);
      }
    }
  }

  // =================================================================
  // 窓（飼育管理室・觀察廊の奥の壁 → 巨槽）：窓の厚み（下・上・脇）と鉄の枠
  // =================================================================
  const glassT = T.t1 + 0.12;   // ガラスの面（巨槽の側）
  for (const id of ['control', 'gallery']) {
    const r = L.byId[id], w = L.windows[id], y0 = r.y + w.y0, y1 = r.y + w.y1;
    hq('concrete', [[w.s0, T.t1], [w.s1, T.t1], [w.s1, r.t0], [w.s0, r.t0]], y0, UP, 0.5);
    hq('concrete', [[w.s0, T.t1], [w.s1, T.t1], [w.s1, r.t0], [w.s0, r.t0]], y1, DOWN, 0.4);
    vq('concrete', w.s0, T.t1, w.s0, r.t0, y0, y1, y0, y1, D(1, 0), 0.45);
    vq('concrete', w.s1, T.t1, w.s1, r.t0, y0, y1, y0, y1, D(-1, 0), 0.45);
    // 枠：3 m ごとの縦の鉄・上と下の横の鉄（ガラスの手前）
    const n = Math.round((w.s1 - w.s0) / 3);
    for (let k = 0; k <= n; k++) lb('steel', lerp(w.s0, w.s1, k / n), glassT + 0.08, y0, 0.14, 0.16, y1 - y0, DARK);
    for (const yy of [y0, y1 - 0.12]) lb('steel', (w.s0 + w.s1) / 2, glassT + 0.08, yy, w.s1 - w.s0, 0.16, 0.12, DARK);
    // 窓の下の手すりと、注意の黄色い線
    lb('steel', (w.s0 + w.s1) / 2, r.t0 + 0.35, r.y + 0.95, w.s1 - w.s0 - 0.4, 0.06, 0.06, YELLOW.map((c) => c * 0.75));
    for (let k = 0; k <= 6; k++) lb('steel', lerp(w.s0 + 0.2, w.s1 - 0.2, k / 6), r.t0 + 0.35, r.y, 0.05, 0.05, 0.95, GREY);
    hq('paint', [[w.s0, r.t0 + 0.8], [w.s1, r.t0 + 0.8], [w.s1, r.t0 + 0.9], [w.s0, r.t0 + 0.9]], r.y + 0.006, UP, YELLOW.map((c) => c * 0.8));
  }

  // =================================================================
  // 巨槽の中（窓から見える）：底・奥の壁（水門の口）・脇の壁・天井・放水路。水の中は暗い青緑
  // =================================================================
  {
    const yw = T.water, under = (k) => TEAL.map((c) => c * k), over = (k) => [0.36 * k, 0.37 * k, 0.36 * k];
    const g = T.gate, gs0 = -g.w / 2, gs1 = g.w / 2;
    // 縦の面を水面で 2 つに分けて塗る
    const wall2 = (s0, t0, s1, t1, ya, yb, n) => {
      if (ya < yw) vq('concrete', s0, t0, s1, t1, ya, Math.min(yb, yw), ya, Math.min(yb, yw), n, under(0.9));
      if (yb > yw) vq('concrete', s0, t0, s1, t1, Math.max(ya, yw), yb, Math.max(ya, yw), yb, n, over(0.8));
    };
    // 底
    hq('concrete', [[T.s0, T.t0], [T.s1, T.t0], [T.s1, T.t1], [T.s0, T.t1]], T.y0, UP, under(0.75));
    // 天井
    hq('concrete', [[T.s0, T.t0], [T.s1, T.t0], [T.s1, T.t1], [T.s0, T.t1]], T.y1, DOWN, 0.3);
    // 脇
    wall2(T.s0, T.t1, T.s0, T.t0, T.y0, T.y1, D(1, 0));
    wall2(T.s1, T.t1, T.s1, T.t0, T.y0, T.y1, D(-1, 0));
    // 奥（水門の口を空ける）
    wall2(T.s0, T.t0, gs0, T.t0, T.y0, T.y1, D(0, 1));
    wall2(gs1, T.t0, T.s1, T.t0, T.y0, T.y1, D(0, 1));
    wall2(gs0, T.t0, gs1, T.t0, g.y1, T.y1, D(0, 1));
    // 手前（窓のある壁の巨槽の側。窓の所は空ける。斜めに見下ろすと水面の上に見える）
    {
      const wc = L.windows.control, wg = L.windows.gallery, yc0 = L.byId.control.y + wc.y0, yc1 = L.byId.control.y + wc.y1, yg0 = L.byId.gallery.y + wg.y0, yg1 = L.byId.gallery.y + wg.y1;
      const n = D(0, -1), t = T.t1;
      // 縦の帯（窓の外の左右）
      wall2(T.s0, t, Math.min(wc.s0, wg.s0), t, T.y0, T.y1, n);
      wall2(Math.max(wc.s1, wg.s1), t, T.s1, t, T.y0, T.y1, n);
      // 觀察廊の窓の幅の所（下・二つの窓の間・上）
      wall2(wg.s0, t, wg.s1, t, T.y0, yg0, n);
      wall2(wg.s0, t, wc.s0, t, yg1, T.y1, n);
      wall2(wc.s1, t, wg.s1, t, yg1, T.y1, n);
      wall2(wc.s0, t, wc.s1, t, yg1, yc0, n);
      wall2(wc.s0, t, wc.s1, t, yc1, T.y1, n);
    }
    // 水門の口の厚みと、その先の放水路（奥ほど暗い。見た目だけ）
    const tEnd = T.t0 - T.sluice;
    const tun = (k) => TEAL.map((c) => c * k);
    for (const [s, sd] of [[gs0, 1], [gs1, -1]]) {
      for (let i = 0; i < 4; i++) { const ta = lerp(T.t0, tEnd, i / 4), tb = lerp(T.t0, tEnd, (i + 1) / 4); vq('concrete', s, ta, s, tb, g.y0, g.y1, g.y0, g.y1, D(sd, 0), tun(0.7 * (1 - i * 0.22))); }
    }
    for (let i = 0; i < 4; i++) {
      const ta = lerp(T.t0, tEnd, i / 4), tb = lerp(T.t0, tEnd, (i + 1) / 4), k = 0.7 * (1 - i * 0.22);
      hq('concrete', [[gs0, ta], [gs1, ta], [gs1, tb], [gs0, tb]], g.y0, UP, tun(k));
      hq('concrete', [[gs0, ta], [gs1, ta], [gs1, tb], [gs0, tb]], g.y1, DOWN, tun(k * 0.6));
    }
    vq('cloth', gs0, tEnd, gs1, tEnd, g.y0, g.y1, g.y0, g.y1, D(0, 1), BLACK);
    // 水門の溝（両脇の鉄の溝。上の壁の中へ続く）と、水門の上の機械の箱
    for (const sd of [-1, 1]) lb('steel', sd * (g.w / 2 + 0.25), T.t0 + 0.3, T.y0, 0.5, 0.6, T.y1 - T.y0 - 0.5, DARK);
    lb('steel', 0, T.t0 + 0.6, g.y1 + 6.5, g.w + 1.6, 1.2, 1.6, RUST);
    // 水面の上：天井から下がる鎖と鉤（餌を下ろした）・細い歩み板（崩れて半分）・水面の汚れの帯
    for (const [s, t, L2] of [[-6, -38, 5.2], [-5.4, -38.4, 4.6], [5, -42, 6.4], [9, -37, 3.8]]) {
      for (let k = 0; k < Math.floor(L2 / 0.32); k++) { const y = T.y1 - 0.2 - k * 0.32; lb('steel', s, t, y - 0.25, 0.06, 0.16, 0.26, GREY, k % 2 ? 90 : 0); }
      lb('steel', s, t, T.y1 - 0.25 - L2, 0.08, 0.08, 0.35, RUST);
    }
    lb('steel', -6, -41, T.y1 - 1.6, 14, 1.0, 0.08, DARK);
    for (const s of [-12, -6, 0]) lb('steel', s, -41, T.y1 - 1.6, 0.08, 0.08, 1.6, DARK);
    // 水面の高さの汚れの帯（壁の水の跡）
    for (const [s0, t0, s1, t1, n] of [[T.s0 + 0.01, T.t1, T.s0 + 0.01, T.t0, D(1, 0)], [T.s1 - 0.01, T.t1, T.s1 - 0.01, T.t0, D(-1, 0)], [T.s0, T.t0 + 0.01, T.s1, T.t0 + 0.01, D(0, 1)]]) {
      vq('paint', s0, t0, s1, t1, yw - 0.05, yw + 0.35, yw - 0.05, yw + 0.35, n, [0.12, 0.14, 0.1]);
    }
    // 巨槽の中の灯り：水の中の青緑 4 つと、水面の上の白 2 つ
    for (const [s, t, y, sd] of [[T.s0 + 0.15, -38, -22, 1], [T.s0 + 0.15, -45, -24, 1], [T.s1 - 0.15, -39, -20, -1], [T.s1 - 0.15, -46, -25, -1]]) {
      lb('steel', s - sd * 0.05, t, y - 0.2, 0.15, 0.5, 0.4, DARK);
      lamp(s + sd * 0.05, t, y, 'teal', 0.9, D(sd, 0), false);
    }
    lamp(-4, -41, T.y1 - 0.15, 'cold', 0.8, DOWN, false);
    lamp(7, -39, T.y1 - 0.15, 'cold', 0.8, DOWN, true);
    // 視線：巨槽の手前の壁（窓も含めて。ガラスの向こうは見えない＝bot はガラス越しに見ない）
    sbox(0, (T.t1 + L.byId.control.t0) / 2, T.y0, T.s1 - T.s0 + 1, L.byId.control.t0 - T.t1, T.y1 - T.y0);
  }

  // =================================================================
  // 家具
  // =================================================================
  const tubes = [], jars = [], screens = [];
  // 光る画面の板（createLab が加算の板で描く）。face：画面の向き（D の向き）。kind：'teal'・'green'・'red'・'amber'
  const panel = (s, t, y, n, w, h, kind = 'teal') => screens.push({ c: P(s, t, y), n, w, h, kind, seed: Math.floor(rnd() * 1e6) });
  const desk = (s, t, y, w, d, rot = 0) => {
    lb('steel', s, t, y + 0.74, w, d, 0.04, GREY, rot);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const r = rot * DEG, ls = a * (w / 2 - 0.05), lt = b * (d / 2 - 0.05);
      lb('steel', s + ls * Math.cos(r) - lt * Math.sin(r), t + ls * Math.sin(r) + lt * Math.cos(r), y, 0.05, 0.05, 0.74, DARK, rot);
    }
    solid(s, t, Math.max(w, d) / 2, y - 1, y + 1.2);
  };
  const screen = (s, t, y, face, kind = 'teal') => { lb('steel', s, t, y, 0.48, 0.1, 0.34, DARK); panel(s, t + face * 0.052, y + 0.17, D(0, face), 0.42, 0.28, kind); };
  const chair = (s, t, y, rot, fallen) => {
    if (fallen) { lb('steel', s, t, y + 0.02, 0.45, 0.45, 0.04, DARK, rot); lb('steel', s + 0.25, t, y, 0.04, 0.42, 0.42, DARK, rot); return; }
    lb('steel', s, t, y + 0.44, 0.45, 0.45, 0.04, DARK, rot);
    const r = rot * DEG; lb('steel', s - Math.cos(r) * 0.21, t - Math.sin(r) * 0.21, y + 0.48, 0.04, 0.42, 0.42, DARK, rot);
    cyl('steel', s, t, y, 0.03, 0.44, DARK, 6);
  };
  const papers = (s0, s1, t0, t1, y, n) => { for (let k = 0; k < n; k++) lb('cloth', lerp(s0, s1, rnd()), lerp(t0, t1, rnd()), y + 0.008, 0.21, 0.3, 0.003, WHITE, rnd() * 180, { skip: '-b' }); };
  // 廊：天井の管・灯り・床の線・案内の色の帯（階ごとに色を替える）
  const FLOORCOL = [[0.2, 0.42, 0.3], [0.45, 0.36, 0.12], [0.5, 0.14, 0.1]];
  for (const r of L.rooms) if (r.hall) {
    const y = r.y, tm = (r.t0 + r.t1) / 2, col = FLOORCOL[r.floor];
    pipe('steel', [r.s0 + 0.2, r.t0 + 0.2, y + L.ceil - 0.35], [r.s1 - 0.2, r.t0 + 0.2, y + L.ceil - 0.35], 0.1, GREY);
    pipe('steel', [r.s0 + 0.2, r.t0 + 0.42, y + L.ceil - 0.3], [r.s1 - 0.2, r.t0 + 0.42, y + L.ceil - 0.3], 0.06, RUST);
    hq('paint', [[r.s0 + 0.3, tm - 0.12], [r.s1 - 0.3, tm - 0.12], [r.s1 - 0.3, tm + 0.12], [r.s0 + 0.3, tm + 0.12]], y + 0.006, UP, col);
    let i = 0;
    for (let s = r.s0 + 3; s < r.s1 - 1; s += 5, i++) {
      lb('steel', s, tm, y + L.ceil - 0.1, 0.3, 0.9, 0.1, DARK);
      if (i % 4 !== 2) lamp(s, tm, y + L.ceil - 0.12, 'cold', 0.6, DOWN, i % 3 === 1);
    }
    papers(r.s0 + 1, r.s1 - 1, r.t0 + 0.3, r.t1 - 0.3, y, 5);
  }
  // ---- 地下一階：培養室（培養槽 3 列 × 5）・解剖室・標本庫・隔離房 ----
  {
    const r = L.byId.culture, y = r.y;
    const rows = [r.t0 + 2.4, (r.t0 + r.t1) / 2, r.t1 - 2.4];
    let k = 0;
    for (const t of rows) for (let i = 0; i < 5; i++, k++) {
      const s = lerp(r.s0 + 2.2, r.s1 - 2.2, i / 4);
      if (i === 2 && t !== rows[0]) continue;   // 扉の前の列と真ん中の列の真ん中は空ける（扉から入る道・机）
      const state = k === 3 || k === 11 ? 'broken' : k === 7 ? 'empty' : 'full';
      // 台・蓋・管
      cyl('steel', s, t, y, 0.62, 0.42, DARK, 12);
      cyl('steel', s, t, y + 0.42, 0.55, 0.06, STEEL, 12);
      cyl('steel', s, t, y + 2.62, 0.55, 0.22, STEEL, 12);
      pipe('steel', [s, t, y + 2.84], [s, t, y + L.ceil], 0.08, GREY);
      lb('steel', s + 0.6, t, y + 0.42, 0.2, 0.3, 0.5, DARK);
      lamp(s + 0.71, t, y + 0.75, state === 'full' ? 'green' : 'red', 0.06, D(1, 0), state !== 'full');
      tubes.push({ s, t, y: y + 0.48, h: 2.14, r: 0.5, state });
      if (state === 'full') {   // 中の影（まるまった体）
        const a = rnd() * 360, ar = a * DEG;
        const body = P(s, t, y + 1.55 + rnd() * 0.2);
        prism(B, 'cloth', body, v3.norm([Math.cos(ar) * 0.4, 1, Math.sin(ar) * 0.4]), 0.7, 0.2, 7, FLESH);
        prism(B, 'cloth', v3.add(body, [Math.cos(ar) * 0.18, 0.42, Math.sin(ar) * 0.18]), UP, 0.28, 0.16, 7, FLESH);
        prism(B, 'cloth', v3.add(body, [-Math.cos(ar) * 0.15, -0.45, -Math.sin(ar) * 0.15]), v3.norm([-Math.cos(ar), -0.4, -Math.sin(ar)]), 0.5, 0.06, 5, FLESH);
        pipe('cloth', [s, t, y + L.ceil - 0.6], [s + (rnd() - 0.5) * 0.2, t + (rnd() - 0.5) * 0.2, y + 1.9], 0.015, FLESH, 4);   // へその緒のような管
      } else if (state === 'broken') {   // 割れた槽：床にこぼれた液の跡と、ガラスの欠片
        hq('paint', [[s - 1.2, t - 0.9], [s + 1.4, t - 1.0], [s + 1.3, t + 1.1], [s - 1.0, t + 0.8]], y + 0.007, UP, [0.12, 0.2, 0.12]);
        for (let q = 0; q < 6; q++) lb('cloth', s + (rnd() - 0.5) * 2, t + (rnd() - 0.5) * 2, y + 0.01, 0.12 + rnd() * 0.1, 0.06, 0.006, [0.5, 0.6, 0.58], rnd() * 180, { skip: '-b' });
      }
      solid(s, t, 0.66, y - 1, y + 3);
    }
    // 真ん中の机（画面 3 つ）と、床を這う太い線
    const cs2 = (r.s0 + r.s1) / 2, ct2 = rows[1];
    desk(cs2, ct2, y, 2.0, 0.9);
    for (const ds of [-0.55, 0, 0.55]) screen(cs2 + ds, ct2 + 0.2, y + 0.78, -1);
    chair(cs2, ct2 - 0.9, y, 90, true);
    for (const t of rows) pipe('steel', [r.s0 + 0.5, t - 0.75, y + 0.06], [r.s1 - 0.5, t - 0.75, y + 0.06], 0.05, BLACK, 6);
    // 天井の灯り（青白い）・壁の配電盤
    for (const [s, t] of [[lerp(r.s0, r.s1, 0.25), (r.t0 + r.t1) / 2], [lerp(r.s0, r.s1, 0.75), (r.t0 + r.t1) / 2]]) { lb('steel', s, t, y + L.ceil - 0.1, 1.4, 0.35, 0.1, DARK); lamp(s, t, y + L.ceil - 0.12, 'cold', 0.75, DOWN, s > (r.s0 + r.s1) / 2); }
    lb('steel', r.s0 + 0.2, r.t0 + 2, y + 0.8, 0.3, 1.4, 1.5, OLIVE);
    for (let q = 0; q < 3; q++) lamp(r.s0 + 0.37, r.t0 + 1.6 + q * 0.4, y + 1.9, q === 1 ? 'red' : 'screen', 0.07, D(1, 0), q === 1);
    papers(r.s0 + 1, r.s1 - 1, r.t0 + 1, r.t1 - 1, y, 8);
  }
  {
    // 解剖室：手術台 2 つ（縛る帯）・丸い無影灯・器具の台・壁の棚・床の排水口
    const r = L.byId.dissect, y = r.y, tm = (r.t0 + r.t1) / 2;
    for (const s of [lerp(r.s0, r.s1, 0.3), lerp(r.s0, r.s1, 0.72)]) {
      lb('steel', s, tm, y + 0.85, 2.1, 0.8, 0.08, STEEL);
      cyl('steel', s, tm, y, 0.18, 0.85, DARK, 8);
      for (const ds of [-0.6, 0.1, 0.7]) lb('cloth', s + ds, tm, y + 0.93, 0.08, 0.84, 0.015, [0.2, 0.16, 0.12]);
      cyl('steel', s, tm, y + L.ceil - 0.9, 0.42, 0.12, GREY, 14);
      pipe('steel', [s, tm, y + L.ceil - 0.78], [s, tm, y + L.ceil], 0.04, DARK);
      lamp(s, tm, y + L.ceil - 0.92, 'white', 0.55, DOWN, false);
      lb('steel', s + 0.2, tm - 1.05, y + 0.9, 0.6, 0.4, 0.03, STEEL);
      cyl('steel', s + 0.2, tm - 1.05, y, 0.03, 0.9, DARK, 6);
      solid(s, tm, 1.1, y - 1, y + 1.1);
      hq('steel', [[s - 0.15, tm + 0.55], [s + 0.15, tm + 0.55], [s + 0.15, tm + 0.85], [s - 0.15, tm + 0.85]], y + 0.006, UP, BLACK);
    }
    for (let k = 0; k < 4; k++) {   // 器具の戸棚（鉄。両開きの戸と取っ手）
      const s = lerp(r.s0 + 1, r.s1 - 1, (k + 0.5) / 4), tf = r.t0 + 0.3 + 0.226;
      lb('steel', s, r.t0 + 0.3, y, 1.6, 0.45, 1.9, [0.3, 0.32, 0.33]);
      vq('paint', s - 0.012, tf, s + 0.012, tf, y + 0.05, y + 1.85, y + 0.05, y + 1.85, D(0, 1), BLACK);
      vq('paint', s - 0.78, tf, s + 0.78, tf, y + 0.95, y + 0.97, y + 0.95, y + 0.97, D(0, 1), BLACK);
      for (const ds of [-0.09, 0.09]) lb('steel', s + ds, tf + 0.02, y + 1.05, 0.03, 0.04, 0.22, GREY);
      solid(s, r.t0 + 0.3, 0.8, y - 1, y + 2);
    }
    for (let k = 0; k < 10; k++) { const s = lerp(r.s0 + 0.5, r.s1 - 0.5, rnd()); jars.push({ s, t: r.t0 + 0.4, y: y + 1.92, r: 0.09, h: 0.24, glow: 0.3 }); }
    papers(r.s0 + 1, r.s1 - 1, r.t0 + 1, r.t1 - 1, y, 4);
  }
  {
    // 標本庫：棚 3 列に瓶（小さい瓶は薄く光る液）・奥に大きい瓶 2 つ
    const r = L.byId.specimen, y = r.y;
    for (let row = 0; row < 3; row++) {
      const t = lerp(r.t0 + 1.2, r.t1 - 0.5, row / 2);
      const s0 = r.s0 + 0.8, s1 = r.s1 - (row === 0 ? 3.2 : 0.8);
      for (const yy of [0.1, 0.8, 1.5]) lb('steel', (s0 + s1) / 2, t, y + yy, s1 - s0, 0.5, 0.04, GREY);
      for (const s of [s0, s1]) for (const dt of [-0.23, 0.23]) lb('steel', s, t + dt, y, 0.05, 0.05, 2.0, DARK);
      for (const yy of [0.14, 0.84, 1.54]) for (let s = s0 + 0.25; s < s1 - 0.2; s += 0.34 + rnd() * 0.18) if (rnd() < 0.82) jars.push({ s, t: t + (rnd() - 0.5) * 0.2, y: y + yy, r: 0.08 + rnd() * 0.06, h: 0.2 + rnd() * 0.2, glow: rnd() });
      solid((s0 + s1) / 2, t, 0.4, y - 1, y + 2); solid(s0 + 1, t, 0.4, y - 1, y + 2); solid(s1 - 1, t, 0.4, y - 1, y + 2);
    }
    for (const s of [r.s1 - 1.0, r.s1 - 2.2]) {
      cyl('steel', s, r.t0 + 0.8, y, 0.45, 0.25, DARK, 12);
      jars.push({ s, t: r.t0 + 0.8, y: y + 0.25, r: 0.4, h: 1.3, glow: 0.8, big: true });
      prism(B, 'cloth', P(s, r.t0 + 0.8, y + 0.9), v3.norm([0.3, 1, 0.2]), 0.6, 0.18, 7, FLESH);
      solid(s, r.t0 + 0.8, 0.5, y - 1, y + 1.6);
    }
    lb('steel', (r.s0 + r.s1) / 2, (r.t0 + r.t1) / 2, y + L.ceil - 0.1, 1.2, 0.35, 0.1, DARK);
    lamp((r.s0 + r.s1) / 2, (r.t0 + r.t1) / 2, y + L.ceil - 0.12, 'cold', 0.6, DOWN, true);
  }
  {
    // 隔離房：鉄格子の檻 4 つ（1 つは内から破られて、格子が外へ曲がる）・壁の爪の跡
    const r = L.byId.cells, y = r.y, tf = r.t1 - 0.05, tb = r.t0 + 2.4;   // 檻は奥（+t）の側
    const n = 4, wC = (r.s1 - r.s0) / n;
    for (let k = 0; k < n; k++) {
      const s0 = r.s0 + k * wC, s1 = s0 + wC;
      if (k > 0) vq('concrete', s0, tb, s0, tf, y, y + L.ceil, y, y + L.ceil, D(1, 0), 0.5);
      const broken = k === 2;
      for (let s = s0 + 0.2; s < s1 - 0.1; s += 0.22) {
        const mid = (s0 + s1) / 2;
        if (broken && Math.abs(s - mid) < 0.6) {   // 外へ曲がった格子
          const bend = 1 - Math.abs(s - mid) / 0.6;
          pipe('steel', [s, tb, y], [s + (s - mid) * 0.6, tb - 0.9 * bend, y + 1.3], 0.025, RUST, 5);
          pipe('steel', [s + (s - mid) * 0.6, tb - 0.9 * bend, y + 1.3], [s, tb, y + 2.6], 0.025, RUST, 5);
        } else pipe('steel', [s, tb, y], [s, tb, y + 2.6], 0.025, RUST, 5);
      }
      lb('steel', (s0 + s1) / 2, tb, y + 2.6, wC, 0.1, 0.1, DARK);
      lb('steel', (s0 + s1) / 2, tb, y, wC, 0.1, 0.06, DARK);
      // 当たり判定：格子（破られた檻は入れる）と、檻の間の壁
      if (!broken) for (let s = s0 + 0.35; s < s1 - 0.1; s += 0.6) solid(s, tb, 0.36, y - 1, y + 2.8);
      if (k > 0) for (let t = tb; t < tf; t += 0.34) solid(s0, t, 0.2, y - 1, y + 2.8);
      // 中の鎖と寝台（鉄の板）
      lb('steel', (s0 + s1) / 2, tf - 0.4, y + 0.45, wC - 0.6, 0.7, 0.06, DARK);
      pipe('steel', [s0 + 0.4, tf - 0.05, y + 1.6], [s0 + 0.6, tf - 0.6, y + 0.05], 0.03, GREY, 5);
      lamp((s0 + s1) / 2, (tb + tf) / 2, y + L.ceil - 0.12, k === 2 ? 'red' : 'cold', 0.4, DOWN, k === 1);
      if (broken) for (let q = 0; q < 5; q++) { const s = lerp(s0 + 0.5, s1 - 0.5, q / 4); vq('paint', s, tf - 0.004, s + 0.35, tf - 0.004, y + 0.9 + q * 0.05, y + 1.8, y + 0.85, y + 1.75, D(0, -1), [0.1, 0.1, 0.1]); }
    }
    papers(r.s0 + 1, r.s1 - 1, r.t0 + 0.3, tb - 0.4, y, 4);
  }
  // ---- 地下二階：飼育管理室（窓の前の操作卓・水門の台・壁の画面）・餌庫 ----
  let lever = null;
  {
    const r = L.byId.control, y = r.y, w = L.windows.control;
    // 窓の前の操作卓（長い机に画面と釦）
    for (let k = 0; k < 4; k++) {
      const s = lerp(w.s0 + 2, w.s1 - 2, k / 3), t = r.t0 + 1.4;
      lb('steel', s, t, y, 3.4, 0.9, 0.9, DARK);
      obox(B, 'steel', P(s, t + 0.05, y + 1.0), D(1, 0), v3.norm([0, 1, 0]), D(0, 1), 3.4, 0.2, 0.9, GREY);
      for (const ds of [-1.1, 0, 1.1]) screen(s + ds, t + 0.3, y + 1.15, 1, k === 2 && ds === 0 ? 'red' : ds === 0 ? 'green' : 'teal');
      for (let q = 0; q < 6; q++) lamp(s - 1.3 + q * 0.5, t - 0.3, y + 0.93, q % 3 === 0 ? 'red' : 'green', 0.035, UP, q === 4);
      chair(s + (rnd() - 0.5), t + 1.0, y, -90 + (rnd() - 0.5) * 40, k === 1);
      solid(s - 0.9, t, 0.6, y - 1, y + 1.3); solid(s + 0.9, t, 0.6, y - 1, y + 1.3);
    }
    // 水門の台（窓の右の端。黄と黒の縞・大きい把手は createLab が動かす）
    const { s: ls, t: lt } = L.lever;
    lb('steel', ls, lt, y, 1.0, 0.8, 1.0, OLIVE);
    for (let i = 0; i < 6; i++) vq('paint', ls - 0.5 + i * (1 / 6), lt + 0.405, ls - 0.5 + (i + 1) * (1 / 6), lt + 0.405, y + 0.05, y + 0.25, y + 0.05, y + 0.25, D(0, 1), i % 2 ? BLACK : YELLOW);
    lb('steel', ls, lt - 0.15, y + 1.0, 0.7, 0.3, 0.12, DARK);
    panel(ls, lt + 0.405, y + 0.62, D(0, 1), 0.7, 0.26, 'amber');   // 「水門」の札（光る板）
    lamp(ls + 0.35, lt + 0.42, y + 0.9, 'red', 0.12, D(0, 1), true);
    solid(ls, lt, 0.6, y - 1, y + 1.4);
    lever = { s: ls, t: lt - 0.15, y: y + 1.12 };
    // 奥の壁の大きい画面（巨槽の中の様子）と、天井の回転灯（赤）
    const tm = (r.t0 + r.t1) / 2;
    lb('steel', r.s1 - 0.08, tm, y + 1.2, 0.1, 3.2, 1.8, DARK);
    panel(r.s1 - 0.14, tm, y + 2.1, D(-1, 0), 3.0, 1.6, 'teal');
    lamp(r.s1 - 0.3, tm, y + 2.1, 'teal', 0.3, D(-1, 0), true);   // 画面の光（本物の光のもと）
    lb('steel', r.s0 + 0.08, tm, y + 1.2, 0.1, 2.4, 1.8, DARK);
    panel(r.s0 + 0.14, tm, y + 2.1, D(1, 0), 2.2, 1.6, 'green');
    // 天井の灯り（部屋の真ん中に 4 つ）と、窓の側の青緑の灯り（巨槽の光）
    [-8, -2.7, 2.7, 8].forEach((s, i) => { lb('steel', s, tm, y + L.ceil - 0.1, 1.4, 0.35, 0.1, DARK); lamp(s, tm, y + L.ceil - 0.12, 'cold', 0.7, DOWN, i === 2); });
    for (const s of [-6, 0, 6]) lamp(s, r.t0 + 0.35, y + L.ceil - 0.15, 'teal', 0.45, DOWN, false);
    cyl('steel', 0, r.t1 - 1, y + L.ceil - 0.25, 0.14, 0.25, DARK, 8);
    lamp(0, r.t1 - 1, y + L.ceil - 0.3, 'red', 0.3, DOWN, true);
    papers(r.s0 + 1, r.s1 - 1, r.t0 + 2.5, r.t1 - 1, y, 10);
  }
  {
    // 餌庫：天井の軌条から下がる鉤（肉は無い）・大きい冷凍の箱・台車・排水の溝
    const r = L.byId.feed, y = r.y, tm = (r.t0 + r.t1) / 2;
    for (const t of [tm - 1.2, tm + 1.2]) {
      lb('steel', (r.s0 + r.s1) / 2, t, y + L.ceil - 0.25, r.s1 - r.s0 - 1, 0.08, 0.1, DARK);
      for (let s = r.s0 + 1; s < r.s1 - 0.8; s += 0.9) {
        const L2 = 0.6 + rnd() * 0.9;
        pipe('steel', [s, t, y + L.ceil - 0.25], [s, t, y + L.ceil - 0.25 - L2], 0.012, GREY, 4);
        pipe('steel', [s, t, y + L.ceil - 0.25 - L2], [s + 0.12, t, y + L.ceil - 0.4 - L2], 0.015, RUST, 4);
      }
    }
    lb('steel', r.s0 + 1.4, r.t0 + 0.6, y, 2.4, 1.0, 1.3, WHITE.map((c) => c * 0.7));
    lb('steel', r.s0 + 4.0, r.t0 + 0.6, y, 2.4, 1.0, 1.3, WHITE.map((c) => c * 0.65));
    solid(r.s0 + 1.4, r.t0 + 0.6, 1.1, y - 1, y + 1.4); solid(r.s0 + 4.0, r.t0 + 0.6, 1.1, y - 1, y + 1.4);
    lb('steel', r.s1 - 1.5, tm, y + 0.6, 1.2, 0.7, 0.05, STEEL, 15);
    for (const [a, b] of [[-0.5, -0.3], [0.5, -0.3], [-0.5, 0.3], [0.5, 0.3]]) cyl('steel', r.s1 - 1.5 + a, tm + b, y, 0.08, 0.6, DARK, 6);
    solid(r.s1 - 1.5, tm, 0.7, y - 1, y + 1);
    hq('steel', [[r.s0 + 0.5, tm - 0.1], [r.s1 - 0.5, tm - 0.1], [r.s1 - 0.5, tm + 0.1], [r.s0 + 0.5, tm + 0.1]], y + 0.006, UP, BLACK);
    lb('steel', (r.s0 + r.s1) / 2, tm, y + L.ceil - 0.1, 1.2, 0.35, 0.1, DARK);
    lamp((r.s0 + r.s1) / 2, tm, y + L.ceil - 0.12, 'white', 0.55, DOWN, true);
  }
  // ---- 地下三階：觀察廊（窓に向いた長椅子・説明の板）・揚水室（喞筒と巨槽へ抜ける太い管） ----
  {
    const r = L.byId.gallery, y = r.y;
    for (let k = 0; k < 4; k++) {
      const s = lerp(r.s0 + 4, r.s1 - 4, k / 3), t = r.t0 + 3.6;
      lb('steel', s, t, y + 0.42, 2.4, 0.5, 0.06, DARK);
      for (const ds of [-1.0, 1.0]) lb('steel', s + ds, t, y, 0.08, 0.4, 0.42, DARK);
      solid(s - 0.7, t, 0.5, y - 1, y + 0.6); solid(s + 0.7, t, 0.5, y - 1, y + 0.6);
    }
    for (const s of [r.s0 + 0.08, r.s1 - 0.08]) { lb('steel', s, (r.t0 + r.t1) / 2, y + 1.0, 0.06, 1.6, 1.1, DARK); panel(s + (s < 0 ? 0.05 : -0.05), (r.t0 + r.t1) / 2, y + 1.55, D(s < 0 ? 1 : -1, 0), 1.45, 0.95, 'teal'); }
    for (const s of [lerp(r.s0, r.s1, 0.2), lerp(r.s0, r.s1, 0.8)]) {
      lb('steel', s, r.t1 - 1.5, y + L.ceil - 0.1, 1.0, 0.3, 0.1, DARK);
      lamp(s, r.t1 - 1.5, y + L.ceil - 0.12, 'red', 0.4, DOWN, s > 0);
    }
    // 窓の下の青緑の灯り（巨槽の光が部屋へこぼれる）
    const wg = L.windows.gallery;
    for (let k = 0; k < 5; k++) lamp(lerp(wg.s0 + 2, wg.s1 - 2, k / 4), r.t0 + 0.06, y + 0.22, 'teal', 0.35, D(0, 1), false);
    papers(r.s0 + 1, r.s1 - 1, r.t0 + 4.5, r.t1 - 1, y, 6);
  }
  {
    const r = L.byId.pump, y = r.y, tm = (r.t0 + r.t1) / 2;
    for (const s of [r.s0 + 2.0, r.s1 - 2.0]) {   // 扉（s 4）の前は空ける
      lb('steel', s, tm, y, 2.2, 1.6, 0.2, DARK);
      pipe('steel', [s - 0.8, tm, y + 0.9], [s + 0.8, tm, y + 0.9], 0.6, OLIVE, 12);
      cyl('steel', s + 1.0, tm, y + 0.2, 0.32, 1.2, GREY, 10);
      pipe('steel', [s + 1.0, tm, y + 1.4], [s + 1.0, tm, y + L.ceil], 0.22, RUST, 10);
      lamp(s - 0.9, tm - 0.62, y + 1.1, 'red', 0.06, D(0, -1), true);
      solid(s, tm, 1.2, y - 1, y + 1.6);
    }
    pipe('steel', [r.s0 + 0.3, r.t0 + 0.4, y + 2.6], [r.s1 - 0.3, r.t0 + 0.4, y + 2.6], 0.25, RUST, 10);
    for (let k = 0; k < 3; k++) cyl('steel', lerp(r.s0 + 1, r.s1 - 1, k / 2), r.t0 + 0.4, y + 2.35, 0.32, 0.08, RED, 10);
    lb('steel', r.s1 - 0.3, tm, y + 0.6, 0.4, 1.6, 1.6, GREY);
    for (let q = 0; q < 3; q++) lamp(r.s1 - 0.52, tm - 0.4 + q * 0.4, y + 1.9, q === 0 ? 'red' : 'screen', 0.08, D(-1, 0), q === 0);
    lb('steel', (r.s0 + r.s1) / 2, tm + 2, y + L.ceil - 0.1, 1.2, 0.35, 0.1, DARK);
    lamp((r.s0 + r.s1) / 2, tm + 2, y + L.ceil - 0.12, 'cold', 0.55, DOWN, false);
  }

  const stat = {};
  for (const [k, g] of Object.entries(B.parts)) { const n = g.indices.length / 3 - (tri0[k] || 0); if (n) stat[k] = n; }
  return { tubes, jars, screens, lever, stat };
}

// =================================================================
// 透ける物と動く物
// =================================================================
/**
 * @param {object} o terrain・water（world/water.js の pondMaterial のさざ波を使う）・made（buildLab の返り値）
 */
export function createLab(app, land, { water = null, made = null } = {}) {
  const K = land?.bunker, L = K?.lab;
  if (!L || !made) return null;
  const device = app.graphicsDevice, T = L.tank;
  const P = (s, t, y) => { const [x, z] = K.toW(s, t); return [x, y, z]; };
  const D = (ds, dt) => [K.u[0] * ds + K.v[0] * dt, 0, K.u[1] * ds + K.v[1] * dt];
  const root = new pc.Entity('lab-fx');
  app.root.addChild(root);
  const geo = () => ({ positions: [], normals: [], uvs: [], colors: [], indices: [] });
  const quad = (g, a, b, c, d, n, col) => {
    const base = g.positions.length / 3;
    for (const p of [a, b, c, d]) { g.positions.push(...p); g.normals.push(...n); g.uvs.push(p[0] / 3, p[2] / 3); g.colors.push(...col); }
    g.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  let tris = 0;
  const add = (name, g, mat, parent = root, order = null) => {
    if (!g.indices.length) return null;
    const e = new pc.Entity(name);
    const mi = new pc.MeshInstance(createMesh(device, g), mat);
    if (order !== null) mi.drawOrder = order;
    e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    parent.addChild(e);
    tris += g.indices.length / 3;
    return { e, mi };
  };
  // ---- 質感 ----
  const glassMat = new pc.StandardMaterial();
  glassMat.diffuse = new pc.Color(0.5, 0.62, 0.6); glassMat.useMetalness = true; glassMat.metalness = 0; glassMat.gloss = 0.92;
  glassMat.opacity = 0.14; glassMat.blendType = pc.BLEND_NORMAL; glassMat.depthWrite = false; glassMat.cull = pc.CULLFACE_NONE; glassMat.useSkybox = false;
  glassMat.update();
  const glow = glowTexture(device);
  const addMat = (tex = null) => {
    const m = new pc.StandardMaterial();
    m.useLighting = false; m.useSkybox = false; m.useFog = false;
    m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(1, 1, 1); m.emissiveVertexColor = true;
    if (tex) m.emissiveMap = tex;
    m.blendType = pc.BLEND_ADDITIVE; m.depthWrite = false; m.cull = pc.CULLFACE_NONE;
    m.update();
    return m;
  };
  const liquidMat = addMat();
  const murkMat = new pc.StandardMaterial();
  murkMat.useLighting = false; murkMat.useSkybox = false; murkMat.useFog = false;
  murkMat.diffuse = new pc.Color(0, 0, 0); murkMat.emissive = new pc.Color(1, 1, 1); murkMat.emissiveVertexColor = true;
  murkMat.opacityVertexColor = true; murkMat.opacityVertexColorChannel = 'a'; murkMat.opacity = 1;
  murkMat.blendType = pc.BLEND_NORMAL; murkMat.depthWrite = false; murkMat.cull = pc.CULLFACE_NONE;
  murkMat.update();

  // ---- 窓のガラス（2 枚。巨槽の側） ----
  {
    const g = geo(), t = T.t1 + 0.12;
    for (const id of ['control', 'gallery']) {
      const r = L.byId[id], w = L.windows[id], y0 = r.y + w.y0, y1 = r.y + w.y1;
      quad(g, P(w.s0, t, y0), P(w.s1, t, y0), P(w.s1, t, y1), P(w.s0, t, y1), D(0, 1), [1, 1, 1, 1]);
    }
    add('lab-glass', g, glassMat, root, null);
  }
  // ---- 培養槽と瓶：ガラスの筒と、光る液（加算） ----
  {
    const gG = geo(), gL = geo();
    const ring = (g, s, t, y0, y1, r, col, sides = 14) => {
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2;
        const pa = (y) => P(s + Math.cos(a) * r, t + Math.sin(a) * r, y), pb = (y) => P(s + Math.cos(b) * r, t + Math.sin(b) * r, y);
        const n = D(Math.cos((a + b) / 2), Math.sin((a + b) / 2));
        quad(g, pa(y0), pb(y0), pb(y1), pa(y1), n, col);
      }
    };
    const gJ = geo();   // 瓶の液（濁った琥珀色。光らない）
    for (const q of made.tubes) {
      if (q.state === 'broken') { ring(gG, q.s, q.t, q.y, q.y + 0.5, q.r, [1, 1, 1, 1]); continue; }   // 割れた槽：下の欠けたガラスだけ
      ring(gG, q.s, q.t, q.y, q.y + q.h, q.r, [1, 1, 1, 1]);
      if (q.state === 'full') {
        const top = q.y + q.h * 0.88;
        ring(gL, q.s, q.t, q.y, top, q.r * 0.96, [0.035, 0.15, 0.065, 1], 12);
        // 液の上の面
        quad(gL, P(q.s - q.r * 0.7, q.t - q.r * 0.7, top), P(q.s + q.r * 0.7, q.t - q.r * 0.7, top), P(q.s + q.r * 0.7, q.t + q.r * 0.7, top), P(q.s - q.r * 0.7, q.t + q.r * 0.7, top), [0, 1, 0], [0.03, 0.11, 0.05, 1]);
      }
    }
    for (const j of made.jars) {
      ring(gG, j.s, j.t, j.y, j.y + j.h, j.r, [1, 1, 1, 1], j.big ? 14 : 6);
      if (j.glow > 0.88 && !j.big) ring(gL, j.s, j.t, j.y, j.y + j.h * 0.85, j.r * 0.94, [0.03, 0.09, 0.03, 1], 5);   // ごく一部だけ、薄く光る液
      else { const k = 0.6 + 0.4 * j.glow; ring(gJ, j.s, j.t, j.y, j.y + j.h * 0.85, j.r * 0.94, [0.2 * k, 0.17 * k, 0.07 * k, j.big ? 0.55 : 0.75], j.big ? 12 : 5); }
    }
    add('lab-tube-glass', gG, glassMat);
    add('lab-tube-liquid', gL, liquidMat);
    add('lab-jar-liquid', gJ, murkMat);
  }
  // ---- 画面（光る板。加算）：画面ごとに、ぼんやりした地の色と、横の線（文字や図の代わり） ----
  {
    const g = geo();
    const COL = { teal: [0.03, 0.12, 0.11], green: [0.035, 0.13, 0.05], red: [0.16, 0.02, 0.015], amber: [0.15, 0.08, 0.02] };
    for (const sc of made.screens || []) {
      const r = createRandom(sc.seed), big = sc.w * sc.h > 1 ? 0.5 : 1, c = (COL[sc.kind] || COL.teal).map((v) => v * big), n = sc.n;   // 大きい画面は暗めに
      const a = v3.norm(v3.cross([0, 1, 0], n)), up = [0, 1, 0];
      const at = (u, v, d = 0.002) => v3.add(v3.add(sc.c, v3.mul(n, d)), v3.add(v3.mul(a, u * sc.w / 2), v3.mul(up, v * sc.h / 2)));
      quad(g, at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), n, [...c, 1]);
      const lines = 3 + Math.floor(r.next() * 4);
      for (let i = 0; i < lines; i++) {
        const v = 0.7 - (i / lines) * 1.4, len = 0.3 + r.next() * 0.6, h = 0.05 + r.next() * 0.05, k = 1.2 + r.next();
        quad(g, at(-0.85, v - h, 0.004), at(-0.85 + len * 1.7, v - h, 0.004), at(-0.85 + len * 1.7, v + h, 0.004), at(-0.85, v + h, 0.004), n, [c[0] * k, c[1] * k, c[2] * k, 1]);
      }
    }
    add('lab-screens', g, addMat());
  }
  // ---- 巨槽の水面（さざ波。暗い）と、水の中の濁り（窓に並べた暗い板 5 枚） ----
  let surf = null;
  {
    const g = geo();
    quad(g, P(T.s0, T.t1, T.water), P(T.s1, T.t1, T.water), P(T.s1, T.t0, T.water), P(T.s0, T.t0, T.water), [0, 1, 0], [1, 1, 1, 1]);
    let m;
    if (water?.pondMaterial) {
      m = water.pondMaterial.clone();
      m.opacity = 0.82; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.cull = pc.CULLFACE_NONE;
      m.diffuse = new pc.Color(0.06, 0.12, 0.12); m.emissive = new pc.Color(0.03, 0.08, 0.08);
      m.update();
    } else {
      m = new pc.StandardMaterial(); m.diffuse = new pc.Color(0.06, 0.12, 0.12); m.opacity = 0.82; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.cull = pc.CULLFACE_NONE; m.update();
    }
    surf = add('lab-water', g, m);
  }
  {
    const g = geo();
    // 上ほど明るく（上の灯りの光）、下ほど暗い。奥の板ほど濃い。
    // 色は暗めに（2026-12-21：初めの 2.5 倍の明るさでは、觀察廊から見ると水族館のような明るい青緑だった）
    const n = 5, quadC = (a, b, c2, d, nn, cs) => { const base = g.positions.length / 3; [a, b, c2, d].forEach((p, k) => { g.positions.push(...p); g.normals.push(...nn); g.uvs.push(0, 0); g.colors.push(...cs[k]); }); g.indices.push(base, base + 1, base + 2, base, base + 2, base + 3); };
    for (let i = 0; i < n; i++) {
      const t = lerp(T.t1 - 1.6, T.t0 + 0.8, i / (n - 1)), a = 0.2 + 0.05 * i;
      const lo = [0.0032, 0.012, 0.014, a + 0.12], hi = [0.02, 0.064, 0.06, a];
      quadC(P(T.s0, t, T.y0), P(T.s1, t, T.y0), P(T.s1, t, T.water - 0.05), P(T.s0, t, T.water - 0.05), D(0, 1), [lo, lo, hi, hi]);
    }
    // 放水路の中の濁り（水門の先）
    for (let i = 1; i <= 3; i++) {
      const t = T.t0 - i * 6, gw = T.gate.w / 2;
      quad(g, P(-gw, t, T.gate.y0), P(gw, t, T.gate.y0), P(gw, t, T.gate.y1), P(-gw, t, T.gate.y1), D(0, 1), [0.004, 0.016, 0.016, 0.45]);
    }
    add('lab-murk', g, murkMat);
  }
  // ---- 光の筋（水面の上の灯りから、水の中へ。加算。真ん中が明るく、縁と下で消える） ----
  {
    const g = geo(), quadC = (pts, nn, cs) => { const base = g.positions.length / 3; pts.forEach((p, k) => { g.positions.push(...p); g.normals.push(...nn); g.uvs.push(0, 0); g.colors.push(...cs[k]); }); g.indices.push(base, base + 1, base + 2, base, base + 2, base + 3); };
    const c = [0.03, 0.075, 0.07, 1], z = [0, 0, 0, 1];   // 3 枚が重なる真ん中で強くなりすぎないよう、弱く
    for (const [s, t] of [[-4, -41], [7, -39]]) for (const ang of [0, 60, 120]) {
      const r = ang * DEG, ax = D(Math.cos(r), Math.sin(r)), yT = T.water - 0.1, yB = T.y0 + 2;
      const at = (u, y, w) => v3.add(P(s, t, y), v3.mul(ax, u * w));
      // 左の半分と右の半分（真ん中の線が明るい）
      quadC([at(-1, yB, 2.4), at(0, yB, 2.4), at(0, yT, 1.2), at(-1, yT, 1.2)], [0, 0, 1], [z, z, c, z]);
      quadC([at(0, yB, 2.4), at(1, yB, 2.4), at(1, yT, 1.2), at(0, yT, 1.2)], [0, 0, 1], [z, z, z, c]);
    }
    add('lab-shafts', g, addMat());
  }
  // ---- 水門（鉄の扉。開けると上へ上がる）と、水門の台の大きい把手 ----
  let leverE = null;
  const gateE = new pc.Entity('lab-gate');
  root.addChild(gateE);
  {
    const steel = new pc.StandardMaterial();
    steel.diffuse = new pc.Color(1, 1, 1); steel.diffuseVertexColor = true; steel.useMetalness = true; steel.metalness = 0.6; steel.gloss = 0.45;
    steel.update();
    const g = geo(), gw = T.gate.w / 2 + 0.2, h = T.gate.y1 - T.gate.y0 + 0.4, t0 = T.t0 + 0.12, t1 = T.t0 + 0.55;
    const boxQ = (s0, s1, ya, yb, ta, tb, col) => {
      const c = [...col, 1];
      quad(g, P(s0, tb, ya), P(s1, tb, ya), P(s1, tb, yb), P(s0, tb, yb), D(0, 1), c);
      quad(g, P(s0, ta, ya), P(s1, ta, ya), P(s1, ta, yb), P(s0, ta, yb), D(0, -1), c);
      quad(g, P(s0, ta, yb), P(s1, ta, yb), P(s1, tb, yb), P(s0, tb, yb), [0, 1, 0], c);
      quad(g, P(s0, ta, ya), P(s0, tb, ya), P(s0, tb, yb), P(s0, ta, yb), D(-1, 0), c);
      quad(g, P(s1, ta, ya), P(s1, tb, ya), P(s1, tb, yb), P(s1, ta, yb), D(1, 0), c);
    };
    // 扉の板（水の中で暗い）と、補強の横木・縦木
    boxQ(-gw, gw, 0, h, t0, t1, [0.1, 0.16, 0.16]);
    for (let k = 0; k < 6; k++) { const y = 0.4 + k * (h - 0.8) / 5; boxQ(-gw, gw, y - 0.12, y + 0.12, t1, t1 + 0.15, [0.14, 0.2, 0.2]); }
    for (const s of [-gw + 0.3, 0, gw - 0.3]) boxQ(s - 0.1, s + 0.1, 0, h, t1, t1 + 0.12, [0.12, 0.18, 0.18]);
    // 黄と黒の縞（扉の下の縁）
    for (let k = 0; k < 10; k++) { const s0 = -gw + (2 * gw * k) / 10, s1 = s0 + (2 * gw) / 10; quad(g, P(s0, t1 + 0.16, 0.05), P(s1, t1 + 0.16, 0.05), P(s1, t1 + 0.16, 0.45), P(s0, t1 + 0.16, 0.45), D(0, 1), k % 2 ? [0.05, 0.05, 0.05, 1] : [0.35, 0.27, 0.05, 1]); }
    const e = new pc.Entity('lab-gate-plate');
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(createMesh(device, g), steel)], castShadows: false, receiveShadows: false });
    gateE.addChild(e);
    tris += g.indices.length / 3;
    gateE.setPosition(0, T.gate.y0 - 0.2, 0);   // 形は y を 0 からで作った
    // 把手（水門の台の上）：閉じている時は手前へ倒れ、開けると奥へ倒れる
    const lg = geo(), lv = made.lever;
    const c = [0.5, 0.08, 0.05, 1];
    quad(lg, [-0.04, 0, -0.04], [0.04, 0, -0.04], [0.04, 0.75, -0.04], [-0.04, 0.75, -0.04], [0, 0, -1], c);
    quad(lg, [-0.04, 0, 0.04], [0.04, 0, 0.04], [0.04, 0.75, 0.04], [-0.04, 0.75, 0.04], [0, 0, 1], c);
    quad(lg, [-0.04, 0, -0.04], [-0.04, 0, 0.04], [-0.04, 0.75, 0.04], [-0.04, 0.75, -0.04], [-1, 0, 0], c);
    quad(lg, [0.04, 0, -0.04], [0.04, 0, 0.04], [0.04, 0.75, 0.04], [0.04, 0.75, -0.04], [1, 0, 0], c);
    quad(lg, [-0.08, 0.72, -0.08], [0.08, 0.72, -0.08], [0.08, 0.72, 0.08], [-0.08, 0.72, 0.08], [0, 1, 0], [0.1, 0.1, 0.1, 1]);
    const lp = new pc.Entity('lab-lever-base');   // 向き：子の +z が部屋の奥（+t）
    root.addChild(lp);
    lp.setPosition(...P(lv.s, lv.t, lv.y));
    lp.setEulerAngles(0, (Math.atan2(K.v[0], K.v[1]) * 180) / Math.PI, 0);
    const le = new pc.Entity('lab-lever');
    le.addComponent('render', { meshInstances: [new pc.MeshInstance(createMesh(device, lg), steel)], castShadows: false, receiveShadows: false });
    lp.addChild(le);
    tris += lg.indices.length / 3;
    leverE = le;
  }
  // ---- 巨槽の影（模型が届くまで）：長い体を CPU で曲げる（近くにいる時だけ）。目は弱く光る ----
  const SEG = 22, SIDES = 8, LEN = 13;   // 節の数・輪の角の数・体の長さ（m）
  const FIN = [[5, 1.6], [12, 1.1]];      // 鰭：[節, 大きさ m]。左右 1 枚ずつ
  const nBody = (SEG + 1) * SIDES, nV = nBody + FIN.length * 2 * 3;
  const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), idx = [];
  for (let i = 0; i < SEG; i++) for (let k = 0; k < SIDES; k++) {
    const a = i * SIDES + k, b = i * SIDES + ((k + 1) % SIDES), c2 = (i + 1) * SIDES + k, d = (i + 1) * SIDES + ((k + 1) % SIDES);
    idx.push(a, c2, b, b, c2, d);
  }
  for (let f = 0, b = nBody; f < FIN.length * 2; f++, b += 3) idx.push(b, b + 1, b + 2);
  const bodyMesh = new pc.Mesh(device);
  bodyMesh.setPositions(pos); bodyMesh.setNormals(nor); bodyMesh.setIndices(idx);
  bodyMesh.update(pc.PRIMITIVE_TRIANGLES);
  const beastMat = new pc.StandardMaterial();
  beastMat.diffuse = new pc.Color(0.025, 0.035, 0.035); beastMat.useMetalness = true; beastMat.metalness = 0; beastMat.gloss = 0.55;
  beastMat.emissive = new pc.Color(0.004, 0.01, 0.01); beastMat.cull = pc.CULLFACE_NONE;
  beastMat.update();
  const beastE = new pc.Entity('lab-beast');
  beastE.addComponent('render', { meshInstances: [new pc.MeshInstance(bodyMesh, beastMat)], castShadows: false, receiveShadows: false });
  root.addChild(beastE);
  tris += idx.length / 3;
  // 目（2 つ。加算の光る点）
  const eyePos = new Float32Array(8 * 3), eyeUv = [], eyeCol = [], eyeIdx = [];
  for (let e = 0; e < 2; e++) { for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { eyeUv.push(u, v); eyeCol.push(0.9, 0.35, 0.08, 1); } eyeIdx.push(e * 4, e * 4 + 1, e * 4 + 2, e * 4, e * 4 + 2, e * 4 + 3); }
  const eyeMesh = new pc.Mesh(device);
  eyeMesh.setPositions(eyePos); eyeMesh.setNormals(new Float32Array(8 * 3).fill(0)); eyeMesh.setUvs(0, eyeUv); eyeMesh.setColors(eyeCol, 4); eyeMesh.setIndices(eyeIdx);
  eyeMesh.update(pc.PRIMITIVE_TRIANGLES);
  const eyeE = new pc.Entity('lab-beast-eyes');
  eyeE.addComponent('render', { meshInstances: [new pc.MeshInstance(eyeMesh, addMat(glow))], castShadows: false, receiveShadows: false });
  root.addChild(eyeE);
  // 見える範囲の箱（巨槽と放水路。形は毎フレーム変わるので、決まった箱を渡す）
  {
    const c = [P(T.s0, T.t1, 0), P(T.s1, T.t1, 0), P(T.s0, T.t0 - T.sluice - LEN, 0), P(T.s1, T.t0 - T.sluice - LEN, 0)];
    const box = new pc.BoundingBox();
    box.setMinMax(new pc.Vec3(Math.min(...c.map((p) => p[0])) - 3, T.y0 - 2, Math.min(...c.map((p) => p[2])) - 3), new pc.Vec3(Math.max(...c.map((p) => p[0])) + 3, T.water + 2, Math.max(...c.map((p) => p[2])) + 3));
    beastE.render.customAabb = box; eyeE.render.customAabb = box;
  }
  // 体の太さ（頭 0 → 尾 1）
  const RAD = (f) => (f < 0.12 ? 0.55 + f * 6 : f < 0.4 ? 1.27 - (f - 0.12) * 0.5 : 1.13 * (1 - (f - 0.4) / 0.6) + 0.06);
  // 泳ぐ道（巨槽の中の 8 の字。s・t・y）
  const ctr = [(T.s0 + T.s1) / 2, (T.t0 + T.t1) / 2];
  const pathAt = (u) => [ctr[0] + Math.sin(u) * 8.2, ctr[1] + Math.sin(u * 2) * 3.4, -21 + Math.sin(u * 0.7) * 2.2];
  const trail = [];   // 頭の通った所（0.15 m ごと。新しい物が後ろ）
  const pushTrail = (p) => { const q = trail[trail.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 0.15) trail.push(p); if (trail.length > 260) trail.splice(0, trail.length - 260); };
  let u = 0, escape = 0, released = false, clock = 0;
  for (let k = 300; k >= 0; k--) pushTrail(pathAt(u - k * 0.01));
  // 頭から道を戻って、d m の所
  const back = (d) => {
    let acc = 0;
    for (let j = trail.length - 1; j > 0; j--) {
      const a = trail[j], b = trail[j - 1], l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (acc + l >= d) { const f = (d - acc) / (l || 1); return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)]; }
      acc += l;
    }
    const a = trail[0]; return [a[0], a[1] + (d - acc), a[2]];
  };
  const ring = Array.from({ length: SEG + 1 }, () => [0, 0, 0]);
  function shapeBeast(head) {
    pushTrail(head);
    for (let i = 0; i <= SEG; i++) { const q = back((i / SEG) * LEN); ring[i][0] = q[0]; ring[i][1] = q[1]; ring[i][2] = q[2]; }
    const W3 = (p) => P(p[0], p[1], p[2]);
    const frame = (i) => {
      const a = W3(ring[Math.max(0, i - 1)]), b = W3(ring[Math.min(SEG, i + 1)]);
      const fwd = v3.norm(v3.sub(a, b)), side = v3.norm(v3.cross(fwd, [0, 1, 0])), up = v3.cross(side, fwd);
      return { c: W3(ring[i]), fwd, side, up };
    };
    for (let i = 0; i <= SEG; i++) {
      const { c, fwd, side, up } = frame(i), f = i / SEG, r = RAD(f), sway = Math.sin(clock * 1.5 - i * 0.5) * 0.15 * f;
      for (let k = 0; k < SIDES; k++) {
        const ang = (k / SIDES) * Math.PI * 2, n = v3.add(v3.mul(side, Math.cos(ang)), v3.mul(up, Math.sin(ang) * 0.75)), o = (i * SIDES + k) * 3;
        pos[o] = c[0] + n[0] * r + side[0] * sway; pos[o + 1] = c[1] + n[1] * r; pos[o + 2] = c[2] + n[2] * r + side[2] * sway;
        nor[o] = n[0]; nor[o + 1] = n[1]; nor[o + 2] = n[2];
      }
      if (i === 1) for (let e = 0; e < 2; e++) {   // 目：頭の少し前、左右
        const ep = v3.add(c, v3.add(v3.mul(side, (e ? 1 : -1) * 0.45), v3.add(v3.mul(up, 0.3), v3.mul(fwd, 0.6))));
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], q) => { const p = v3.add(ep, v3.add(v3.mul(side, a * 0.2), [0, b * 0.2, 0])), o = (e * 4 + q) * 3; eyePos[o] = p[0]; eyePos[o + 1] = p[1]; eyePos[o + 2] = p[2]; });
      }
    }
    let o = nBody * 3;
    for (const [i, size] of FIN) for (const sd of [-1, 1]) {
      const { c, fwd, side } = frame(i), base = v3.add(c, v3.mul(side, sd * RAD(i / SEG) * 0.9)), flap = Math.sin(clock * 2 + i) * 0.4;
      const tip = v3.add(v3.add(base, v3.mul(side, sd * size)), v3.add(v3.mul(fwd, -size * 0.8), [0, flap, 0])), tail = v3.add(base, v3.mul(fwd, -size));
      for (const p of [base, tip, tail]) { pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2]; nor[o] = 0; nor[o + 1] = 1; nor[o + 2] = 0; o += 3; }
    }
    bodyMesh.setPositions(pos); bodyMesh.setNormals(nor); bodyMesh.update(pc.PRIMITIVE_TRIANGLES);
    eyeMesh.setPositions(eyePos); eyeMesh.update(pc.PRIMITIVE_TRIANGLES);
  }

  // ---- 水門の開け閉め（飼育管理室の台。扉のボタン）。開けると警報が鳴って水門が上がり、影は放水路へ出て行く ----
  const lv = made.lever, [lx, lz] = K.toW(lv.s, lv.t + 1.15);   // 台の前に立つ所
  const gate = {
    custom: true, lab: true, open: false, k: 0, cx: lx, cz: lz, y: L.byId.control.y,
    /** 開け閉め（扉のボタン）。by：動かした人 */
    toggle(by = null) {
      this.open = !this.open;
      for (const fn of gate.listeners) fn({ gate: this, open: this.open, by });
      return true;
    },
    /** マルチの子：親から届いた開け閉め */
    set(open) { if (this.open !== !!open) this.toggle(null); },
    listeners: [],
  };
  // 水門の上の警告灯（閉じている間は暗い琥珀色・開けると赤く点滅・警報の後は赤）
  const warnMat = addMat(glow);
  {
    // 光の板は丸い光の絵を板いっぱいに貼る（quad の uv は世界の座標なので、光の絵には使えない）
    const quad = (g, a, b, c, d, n, col) => {
      const base = g.positions.length / 3;
      [a, b, c, d].forEach((p, k) => { g.positions.push(...p); g.normals.push(...n); g.uvs.push(k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0); g.colors.push(...col); });
      g.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const g = geo();
    for (const sd of [-1, 1]) {
      const c = P(sd * (T.gate.w / 2 + 1.2), T.t0 + 0.1, T.gate.y1 + 1.0), a = v3.mul(D(1, 0), 0.85), up = [0, 0.85, 0];
      quad(g, v3.sub(v3.sub(c, a), up), v3.sub(v3.add(c, a), up), v3.add(v3.add(c, a), up), v3.add(v3.sub(c, a), up), D(0, 1), [1, 1, 1, 1]);
    }
    add('lab-gate-warn', g, warnMat);
    // 水門の下の縁の灯りの列（水門と一緒に上がる。暗い水の中でも、開いたのが見て分かる）
    const ge = geo(), gw = T.gate.w / 2;
    for (let k = 0; k < 7; k++) {
      const c = P(lerp(-gw + 0.5, gw - 0.5, k / 6), T.t0 + 0.75, 0.25), a = v3.mul(D(1, 0), 0.32), up = [0, 0.32, 0];
      quad(ge, v3.sub(v3.sub(c, a), up), v3.sub(v3.add(c, a), up), v3.add(v3.add(c, a), up), v3.add(v3.sub(c, a), up), D(0, 1), [1, 1, 1, 1]);
    }
    add('lab-gate-edge', ge, warnMat, gateE);
  }
  let warnLast = '';
  const setWarn = (key, r, g, b) => { if (key === warnLast) return; warnLast = key; warnMat.emissive.set(r, g, b); warnMat.update(); };
  let gateY = 0, alarm = 0, near = false, check = 0, shapeT = 0;
  const gateTop = T.gate.y1 - T.gate.y0 + 0.6;
  return {
    gate, root,
    get triangles() { return tris; },
    get released() { return released; },
    /** 警報の残り秒（0 なら鳴っていない） */
    get alarm() { return alarm; },
    update(dt, cx, cy, cz) {
      // 遠くでは描かない・形を作らない（造獸所の中か、その近くの地下）
      if ((check -= dt) <= 0) {
        check = 0.5;
        const [s, t] = K.toL(cx, cz);
        near = cy < 4 && s > -45 && s < 35 && t > -95 && t < 6;
        root.enabled = near;
      }
      clock += dt;
      // 水門：開けて 1.5 秒後に上がり始め、8 秒で上まで。警報は開けてから 10 秒
      if (gate.open) { gate.k += dt; alarm = Math.max(0, 10 - gate.k); } else { gate.k = 0; alarm = 0; }
      const goal = gate.open && gate.k > 1.5 ? gateTop : 0;
      gateY += Math.max(-dt * gateTop / 8, Math.min(dt * gateTop / 8, goal - gateY));
      // 影の頭（遠くでも進める。見ていない間に出て行っても、話が合う）
      let head = null;
      if (!released) {
        if (escape > 0 || (gate.open && gateY > gateTop * 0.6)) {   // 一度出始めたら、水門を閉めても戻らない
          escape += dt;   // 水門へ向かい（3 秒）、放水路の奥へ
          const last = trail[trail.length - 1], gs = 0, gt = escape < 3 ? T.t0 + 2 : T.t0 - T.sluice - LEN, gy = T.gate.y0 + 3;
          const ds = gs - last[0], dtt = gt - last[1], dy = gy - last[2], dl = Math.hypot(ds, dtt, dy) || 1, sp = Math.min(dl, dt * 4.5);
          head = [last[0] + (ds / dl) * sp, last[1] + (dtt / dl) * sp, last[2] + (dy / dl) * sp];
          if (head[1] < T.t0 - T.sluice - LEN * 0.9) { released = true; head = null; for (const fn of gate.listeners) fn({ gate, released: true }); }
        } else { u += dt * 0.13; head = pathAt(u); }
      }
      if (!near) { if (head) pushTrail(head); return; }
      gateE.setLocalPosition(0, T.gate.y0 - 0.2 + gateY, 0);
      leverE.setLocalEulerAngles(gate.open ? -35 : 35, 0, 0);
      if (!gate.open) setWarn('c', 0.9, 0.5, 0.09);
      else if (alarm > 0 && (clock * 2) % 1 < 0.5) setWarn('off', 0.08, 0.01, 0.01);
      else setWarn('r', 1.8, 0.18, 0.1);
      beastE.enabled = eyeE.enabled = !released;
      // 形は 1 秒に 30 回まで作り直す（iPad の重さ）
      if (head && (shapeT -= dt) <= 0) { shapeT = 1 / 30; shapeBeast(head); } else if (head) pushTrail(head);
      void surf;
    },
  };
}
