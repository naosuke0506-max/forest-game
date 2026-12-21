// 中嶽の山道の城の形（2026-12-21。マップ⑦。利用者の指示「中心にある山がシンプルすぎて、のっぺりしているので、登る道に建造物を作ったり、城壁など、
//   氷柱のようなトゲが生えている洞窟の天井のような感じで、登る道の下に生やす（少しその下に空間を開けて洞窟感を出す）」）。
//   形・数・名前は Claude の案（docs/DESIGN.md の「マップ⑦：中嶽の山道の城」❓）。置き場所（道のり s と横の距離）は world/peak-plan.js
//   buildPeakWorks：門 3 つ（両側の塔・上のアーチ・上がったままの鉄の格子）・胸壁（崩れた所と瓦礫）・角樓 2 つ・内の崖の石垣・石燈と火の鉢
//     → 村と同じ入れ物（B）に貯める（描画命令は増えない。切り石 ashlar・敷石 flags・鉄 steel）
//   createPeakRock：垂冰の庇（道の外の縁から張り出す岩の板と、その下に垂れる氷柱の棘・下の空洞から伸びる棘）
//     → 岩の画像（垂冰窟の壁と同じ。メモリは増えない）で描画命令 1 つ。板の上は歩ける（world/floors.js の addSurface）
import * as pc from 'playcanvas';
import { box, obox, prism, v3 } from './build-kit.js';
import { createRandom } from '../core/random.js';
import { createMesh, sceneBudget } from '../core/mesh-utils.js';

const DEG = Math.PI / 180;
const STONE = [0.78, 0.79, 0.83];    // 古い城の石（風に晒されて暗い）
const MOSS = [0.56, 0.62, 0.5];      // 足もとの苔
const IRON = [0.2, 0.18, 0.17];      // 錆びた鉄の格子
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * @param {object} B 村の入れ物（build-kit.js の builder）
 * @param {{ peak: object, terrain: object, obstacles: object, floors: object, sight?: object, seed: number }} ctx
 */
export function buildPeakWorks(B, { peak: PK, terrain, obstacles, floors, sight = null, seed = 1 }) {
  if (!PK) return null;
  const PE = PK.PEAK;
  const rand = createRandom(seed + 1777), rnd = () => rand.next();
  const H = (x, z) => terrain.heightAt(x, z);
  const stat = { walls: 0, merlons: 0, rubble: 0, circles: 0, sight: 0, gates: 0, bastions: 0, retain: 0 };
  const footprints = [], lamps = [];
  const circle = (x, z, r, o) => { obstacles.add(x, z, r, true, o); stat.circles++; };
  const Pt = (f, lat, y) => [f.x + f.ux * lat, y, f.z + f.uz * lat];
  const G = (f, lat) => H(f.x + f.ux * lat, f.z + f.uz * lat);
  const yawOf = (f) => Math.atan2(f.tx, f.tz) / DEG;
  const hash = (k) => { const x = Math.sin(k * 127.1 + seed * 0.0131) * 43758.5453; return x - Math.floor(x); };
  /** 向きを外から決める四角（p0〜p3 の並びが n から見て反時計回りでなければ逆にする） */
  const face = (surf, p, n, shade, vm = null) => {
    const c = v3.cross(v3.sub(p[1], p[0]), v3.sub(p[2], p[0]));
    if (v3.dot(c, n) < 0) { p = [p[3], p[2], p[1], p[0]]; if (vm) vm = [vm[3], vm[2], vm[1], vm[0]]; }
    B.quad(surf, p[0], p[1], p[2], p[3], n, shade, vm);
  };
  const sface = (surf, p, n, shade) => {   // 斜めの面（画像を面に沿わせる）
    const c = v3.cross(v3.sub(p[1], p[0]), v3.sub(p[3], p[0]));
    if (v3.dot(c, n) < 0) p = [p[1], p[0], p[3], p[2]];
    B.slope(surf, p[0], p[1], p[2], p[3], n, shade);
  };
  /** 石の色：地面に近い所は苔、上ほど明るい石。k で明るさ */
  const tone = (k = 1, moss = 0) => mul(mix(STONE, MOSS, moss), k);

  buildWalls();
  buildRubble();
  for (const g of PE.gates) buildGate(g);
  for (const b of PE.bastions) buildBastion(b);
  for (const r of PE.retain) buildRetain(r);

  // ======================= 胸壁（外の縁） =======================
  /** 崩れた所・庇の端の近くは低く欠ける（0〜1） */
  function ruinK(s) {
    let k = 1;
    const ends = [...PE.breaches, ...PE.overhangs.map((o) => [o.s0 + 1, o.s1 - 1])];
    for (const [a, b] of ends) {
      const d = s < a ? a - s : s > b ? s - b : 0;
      if (d < 3.5) k = Math.min(k, 0.12 + 0.88 * Math.pow(d / 3.5, 0.8) * (0.7 + 0.3 * hash(Math.floor(s * 2))));
    }
    return k * (0.9 + 0.1 * hash(Math.floor(s / 3) + 99));
  }
  function buildWalls() {
    const W = PE.wall, T = W.t;
    const lo = (f) => f.eo - 0.3, li = (f) => f.eo - 0.3 - T;   // 外の面・内の面（道の真ん中からの横の距離）
    const gw = (f) => G(f, li(f) - 0.3);   // 胸壁の内の足もと
    // 外の面の下の端：崖の地面より深く下ろす（地面の網は粗いので、浅いと壁の下の端がぎざぎざに見えた）
    const go = (f) => Math.min(G(f, lo(f) + 0.9), G(f, lo(f) + 2.2)) - 1.6;
    for (const run of PK.wallRuns) {
      const cuts = [];
      for (let s = run.s0; s < run.s1; s += 1) cuts.push(s);
      cuts.push(run.s1);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const a = cuts[i], b = cuts[i + 1], fa = PK.at(a), fb = PK.at(b);
        const ka = ruinK(a), kb = ruinK(b);
        const ta = gw(fa) + W.h * ka, tb = gw(fb) + W.h * kb;
        const oa = go(fa), ob = go(fb);   // 外の面は崖の地面の下まで下ろす
        const ia = gw(fa) - 0.25, ib = gw(fb) - 0.25;
        const n = v3.norm([fa.ux + fb.ux, 0, fa.uz + fb.uz]), sh = 0.86 + 0.12 * hash(a + 7);
        face('ashlar', [Pt(fa, lo(fa), oa), Pt(fb, lo(fb), ob), Pt(fb, lo(fb), tb), Pt(fa, lo(fa), ta)], n, tone(sh), [0.55, 0.55, 1, 1]);
        face('ashlar', [Pt(fa, li(fa), ia), Pt(fb, li(fb), ib), Pt(fb, li(fb), tb), Pt(fa, li(fa), ta)], v3.mul(n, -1), tone(sh * 0.9, 0.25), [0.6, 0.6, 1, 1]);
        sface('ashlar', [Pt(fa, li(fa), ta), Pt(fa, lo(fa), ta), Pt(fb, lo(fb), tb), Pt(fb, li(fb), tb)], [0, 1, 0], tone(sh * 0.95));
        stat.walls++;
      }
      // 両端の切り口
      for (const [s, sg] of [[run.s0, -1], [run.s1, 1]]) {
        const f = PK.at(s), k = ruinK(s), top = gw(f) + W.h * k;
        face('ashlar', [Pt(f, li(f), gw(f) - 0.25), Pt(f, lo(f), go(f)), Pt(f, lo(f), top), Pt(f, li(f), top)], [f.tx * sg, 0, f.tz * sg], tone(0.8));
      }
      // 上の凸（ところどころ欠ける）
      for (let s = run.s0 + W.pitch / 2; s < run.s1 - 0.5; s += W.pitch) {
        const k = ruinK(s);
        if (k < 0.62 || hash(s * 3.1) < 0.14) continue;
        const f = PK.at(s), top = gw(f) + W.h * k, m = W.merlon * (0.75 + 0.25 * hash(s));
        obox(B, 'ashlar', Pt(f, (li(f) + lo(f)) / 2, top + m / 2 - 0.02), [f.tx, 0, f.tz], [f.ux, 0, f.uz], [0, 1, 0], 1.05, T + 0.04, m, tone(0.9 + 0.1 * hash(s + 3)));
        stat.merlons++;
      }
      // 当たり判定（低く崩れた所は越えられる）。人は止め、矢と奇跡は通す（air）
      for (let s = run.s0; s <= run.s1 + 1e-6; s += 0.5) {
        const f = PK.at(s), hh = W.h * ruinK(s);
        if (hh < 0.45) continue;
        const [x, , z] = Pt(f, (li(f) + lo(f)) / 2, 0);
        circle(x, z, T / 2 + 0.08, { y0: gw(f) - 1.45, y1: gw(f) + hh + 0.5, air: true });
      }
    }
  }
  // ---- 崩れた所の瓦礫（越えられる。大きい石だけ当たる） ----
  function buildRubble() {
    for (const [a, b] of PE.breaches) {
      const n = 5 + Math.floor(rnd() * 5);
      for (let i = 0; i < n; i++) {
        const s = a - 1 + rnd() * (b - a + 2), f = PK.at(s), lat = f.eo - 1.8 + rnd() * 2.6;
        const la = 0.45 + rnd() * 0.5, lb = 0.35 + rnd() * 0.3, ln = 0.28 + rnd() * 0.22;
        const yaw = rnd() * Math.PI * 2, tilt = (rnd() - 0.5) * 0.7;
        const A = v3.norm([Math.cos(yaw), tilt, Math.sin(yaw)]), N = v3.norm(v3.cross(A, [-Math.sin(yaw), 0, Math.cos(yaw)])), Bv = v3.cross(N, A);
        const [x, , z] = Pt(f, lat, 0), y = H(x, z) + ln / 2 - 0.12;
        obox(B, 'ashlar', [x, y, z], A, Bv, N[1] < 0 ? v3.mul(N, -1) : N, la, lb, ln, tone(0.8 + 0.15 * rnd(), 0.35));
        if (la > 0.8) circle(x, z, 0.35, { y0: y - 1, y1: y + ln / 2 });
        stat.rubble++;
      }
    }
  }

  // ======================= 門（嶽門・中門・上門） =======================
  function buildGate(g) {
    const f = PK.at(g.s), yaw = yawOf(f), T = PE.tower;
    const t = [f.tx, 0, f.tz], u = [f.ux, 0, f.uz];
    const yR = f.y, side = g.w / 2 + T.w / 2;
    const add = (p, du, dt) => [p[0] + u[0] * du + t[0] * dt, p[1], p[2] + u[2] * du + t[2] * dt];
    // ---- 両側の塔 ----
    for (const sg of [-1, 1]) {
      const c = Pt(f, sg * side, 0);
      let gmin = Infinity;
      for (const du of [-T.w / 2, T.w / 2]) for (const dt of [-T.d / 2, T.d / 2]) { const q = add(c, du, dt); gmin = Math.min(gmin, H(q[0], q[2])); }
      const y0 = gmin - 1.2, top = yR + g.tall;
      box(B, 'ashlar', c[0], y0, c[2], T.w, T.d, top - y0, yaw, { shade: tone(0.9), grad: [0.5, 0.95] });
      // 崖に下りる塔は、根元に一回り太い台（塔が崖に据わって見えるように。細い柱のままだと、宙に吊るしたように見えた）
      if (yR - y0 > 5) {
        let pmin = Infinity;
        for (const du of [-T.w / 2 - 0.7, T.w / 2 + 0.7]) for (const dt of [-T.d / 2 - 0.7, T.d / 2 + 0.7]) { const q = add(c, du, dt); pmin = Math.min(pmin, H(q[0], q[2])); }
        const p0 = pmin - 1.4, p1 = yR - 1.4;
        box(B, 'ashlar', c[0], p0, c[2], T.w + 1.2, T.d + 1.2, p1 - p0, yaw, { shade: tone(0.78), grad: [0.45, 0.85] });
        box(B, 'ashlar', c[0], p1 - 0.05, c[2], T.w + 1.4, T.d + 1.4, 0.35, yaw, { bottom: true, shade: tone(0.86) });
      }
      // 上の張り出し（持ち送り）と凸
      box(B, 'ashlar', c[0], top - 0.05, c[2], T.w + 0.5, T.d + 0.5, 0.5, yaw, { bottom: true, shade: tone(0.82) });
      const hw = (T.w + 0.5) / 2 - 0.3, hd = (T.d + 0.5) / 2 - 0.3;
      for (const [mx, mz] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const p = add(c, mx * hw, mz * hd);
        box(B, 'ashlar', p[0], top + 0.45, p[2], 0.62, 0.62, 0.68, yaw, { shade: tone(0.88) });
      }
      // 矢狭間（細い暗い窓。道の上と下の向き）
      for (const dt of [-1, 1]) for (const yy of [top - 2.2, top - 4.6]) {
        if (yy < yR + 1.5) continue;
        const p = add(c, 0, dt * (T.d / 2 + 0.01));
        face('cloth', [[p[0] - u[0] * 0.12, yy, p[2] - u[2] * 0.12], [p[0] + u[0] * 0.12, yy, p[2] + u[2] * 0.12], [p[0] + u[0] * 0.12, yy + 1.1, p[2] + u[2] * 0.12], [p[0] - u[0] * 0.12, yy + 1.1, p[2] - u[2] * 0.12]], v3.mul(t, dt), [0.03, 0.03, 0.035]);
      }
      circle(c[0], c[2], Math.max(T.w, T.d) * 0.5, { y0: y0 - 1, y1: top + 1.2 });
      for (const du of [-1, 1]) for (const dt of [-1, 1]) { const q = add(c, du * (T.w / 2 - 0.35), dt * (T.d / 2 - 0.35)); circle(q[0], q[2], 0.5, { y0: y0 - 1, y1: top + 1.2 }); }
      if (sight) { sight.addYawBox(c[0], y0, c[2], T.w, T.d, top + 1.1 - y0, yaw); stat.sight++; }
      footprints.push({ type: 'tower', x: c[0], z: c[2], w: T.w, d: T.d, yaw });
    }
    // ---- アーチ（塔の間。下は半円） ----
    const AD = T.d * 0.8, half = g.w / 2;
    const ySpring = yR + g.tall * 0.48, yTop = yR + g.tall * 0.8, rise = Math.min(half, yTop - 0.9 - ySpring);
    const yU = (lat) => ySpring + rise * Math.sqrt(Math.max(0, 1 - (lat / half) ** 2));
    const NA = 14, lats = Array.from({ length: NA + 1 }, (_, i) => -half + (2 * half * i) / NA);
    const Q = (lat, dt, y) => { const p = Pt(f, lat, y); return [p[0] + t[0] * dt, y, p[2] + t[2] * dt]; };
    for (let i = 0; i < NA; i++) {
      const a = lats[i], b = lats[i + 1], ya = yU(a), yb = yU(b);
      for (const dt of [-1, 1]) face('ashlar', [Q(a, dt * AD / 2, ya), Q(b, dt * AD / 2, yb), Q(b, dt * AD / 2, yTop), Q(a, dt * AD / 2, yTop)], v3.mul(t, dt), tone(0.86));
      // 下の面（開口の方を向く）
      const dy = (yb - ya) / (b - a);
      const nrm = v3.norm([dy * u[0], -1, dy * u[2]]);
      face('ashlar', [Q(a, -AD / 2, ya), Q(b, -AD / 2, yb), Q(b, AD / 2, yb), Q(a, AD / 2, ya)], nrm, tone(0.6));
    }
    face('ashlar', [Q(-half, -AD / 2, yTop), Q(half, -AD / 2, yTop), Q(half, AD / 2, yTop), Q(-half, AD / 2, yTop)], [0, 1, 0], tone(0.9));
    // アーチの上の凸（前と後ろの縁）
    for (const dt of [-1, 1]) for (let lat = -half + 0.6; lat <= half - 0.5; lat += 1.25) {
      const c = Q(lat, dt * (AD / 2 - 0.3), 0);
      box(B, 'ashlar', c[0], yTop - 0.02, c[2], 0.62, 0.55, 0.6, yaw, { shade: tone(0.88) });
    }
    // 上がったままの鉄の格子（下の端の歯がアーチの下にのぞく）
    {
      const dt = AD / 2 - 0.35, crown = yU(0), yBar = crown - 0.38;
      for (let lat = -half + 0.45; lat <= half - 0.44; lat += 0.5) {
        const yu = yU(lat);
        if (yu < yBar + 0.25) continue;
        const c = Q(lat, dt, 0);
        obox(B, 'steel', [c[0], (yBar - 0.12 + yTop - 0.3) / 2, c[2]], [0, 1, 0], u, t, yTop - 0.3 - (yBar - 0.12), 0.07, 0.07, IRON);
      }
      let l0 = 0, l1 = 0;
      for (let lat = 0; lat < half; lat += 0.05) if (yU(lat) > yBar + 0.05) l1 = lat;
      l0 = -l1;
      const c = Q(0, dt, 0);
      obox(B, 'steel', [c[0], yBar, c[2]], u, [0, 1, 0], t, l1 - l0, 0.09, 0.09, IRON);
    }
    if (sight) {
      const c = Pt(f, 0, 0);
      sight.addYawBox(c[0], ySpring + rise * 0.7, c[2], g.w, AD, yTop + 0.6 - (ySpring + rise * 0.7), yaw);
      stat.sight++;
    }
    // ---- 内の塔から内の崖までの壁（門を避けて回り込めないように） ----
    const inEnd = side + T.w / 2, cliff = f.ei + 1.2;
    if (cliff > inEnd + 0.5) {
      const L = cliff - inEnd, mid = -(inEnd + L / 2), c = Pt(f, mid, 0);
      let gmin = Infinity;
      for (let k = 0; k <= 4; k++) gmin = Math.min(gmin, G(f, -(inEnd + (L * k) / 4)));
      const hh = yR + g.tall * 0.5 - gmin;
      box(B, 'ashlar', c[0], gmin - 0.6, c[2], L + 0.4, 1.4, hh + 0.6, yaw, { shade: tone(0.86), grad: [0.55, 0.95] });
      for (let k = 0; k <= Math.ceil(L / 0.6); k++) { const p = Pt(f, -(inEnd + Math.min(L, k * 0.6)), 0); circle(p[0], p[2], 0.75, { y0: gmin - 1.5, y1: yR + g.tall * 0.5 + 0.5 }); }
      if (sight) { sight.addYawBox(c[0], gmin, c[2], L, 1.4, hh, yaw); stat.sight++; }
    }
    // ---- 石燈（門の下の側の左右） ----
    for (const sg of [-1, 1]) {
      const fl = PK.at(g.s - T.d / 2 - 1.8), lat = sg * (half - 0.7);
      if (sg > 0 && lat > fl.eo - 0.9) continue;
      lantern(Pt(fl, lat, 0), yawOf(fl));
    }
    stat.gates++;
  }

  /** 石燈（四隅の細い柱だけの火袋。中の青白い火が見える） */
  function lantern(c, yaw) {
    const gy = H(c[0], c[2]) - 0.1, a = yaw * DEG, r = [Math.cos(a), 0, -Math.sin(a)], f = [Math.sin(a), 0, Math.cos(a)];
    box(B, 'ashlar', c[0], gy, c[2], 0.9, 0.9, 0.35, yaw, { shade: tone(0.85, 0.3) });
    prism(B, 'ashlar', [c[0], gy + 1.05, c[2]], [0, 1, 0], 1.4, 0.18, 8, tone(0.9));
    box(B, 'ashlar', c[0], gy + 1.72, c[2], 0.8, 0.8, 0.1, yaw, { shade: tone(0.82) });
    for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const ox = r[0] * px * 0.31 + f[0] * pz * 0.31, oz = r[2] * px * 0.31 + f[2] * pz * 0.31; box(B, 'ashlar', c[0] + ox, gy + 1.82, c[2] + oz, 0.13, 0.13, 0.48, yaw, { shade: tone(0.8) }); }
    box(B, 'ashlar', c[0], gy + 2.3, c[2], 1.05, 1.05, 0.18, yaw + 45, { shade: tone(0.86) });
    circle(c[0], c[2], 0.5, { y0: gy - 1, y1: gy + 2.4 });
    lamps.push({ kind: 'lantern', p: [c[0], gy + 1.9, c[2]], size: 0.35 });
  }

  // ======================= 角樓（外の縁から張り出す半円の塔） =======================
  function buildBastion(bs) {
    const f = PK.at(bs.s), R = bs.r, T = 0.75, W = PE.wall;
    const t = [f.tx, 0, f.tz], u = [f.ux, 0, f.uz];
    const c0 = Pt(f, f.eo - 0.6, 0);
    const yF = Math.min(f.y, G(f, f.eo - 1.6)) + 0.04;   // 床（棚の縁の高さ。道から一段で上がれる）
    const at = (th, rr, y) => [c0[0] + (u[0] * Math.cos(th) + t[0] * Math.sin(th)) * rr, y, c0[2] + (u[2] * Math.cos(th) + t[2] * Math.sin(th)) * rr];
    const NS = 16, ths = Array.from({ length: NS + 1 }, (_, i) => -Math.PI / 2 + (Math.PI * i) / NS);
    // 外の壁：崖の下まで（盆地から見える丸い塔）
    const bottom = (th) => { const p = at(th, R + 1.5, 0); return H(p[0], p[2]) - 1.2; };
    const top = yF + W.h;
    for (let i = 0; i < NS; i++) {
      const a = ths[i], b = ths[i + 1], m = (a + b) / 2, n = v3.norm([u[0] * Math.cos(m) + t[0] * Math.sin(m), 0, u[2] * Math.cos(m) + t[2] * Math.sin(m)]);
      // 下ほど広がる（崖に据えた塔の根。まっすぐだと崖に吊るした籠に見えた）
      const rb = (th) => R + 0.4 + 0.07 * (yF - bottom(th));
      face('ashlar', [at(a, rb(a), bottom(a)), at(b, rb(b), bottom(b)), at(b, R, yF - 1.1), at(a, R, yF - 1.1)], n, tone(0.82), [0.45, 0.45, 0.9, 0.9]);
      face('ashlar', [at(a, R, yF - 1.1), at(b, R, yF - 1.1), at(b, R, top), at(a, R, top)], n, tone(0.88), [0.9, 0.9, 1, 1]);
      face('ashlar', [at(a, R - T, yF - 0.1), at(b, R - T, yF - 0.1), at(b, R - T, top), at(a, R - T, top)], v3.mul(n, -1), tone(0.8, 0.2));
      face('ashlar', [at(a, R - T, top), at(b, R - T, top), at(b, R, top), at(a, R, top)], [0, 1, 0], tone(0.92));
      // 床（敷石）
      face('flags', [at(a, 0, yF), at(b, 0, yF), at(b, R - T, yF), at(a, R - T, yF)], [0, 1, 0], tone(0.86, 0.15));
      // 胸壁の当たり判定
      const p = at(m, R - T / 2, 0);
      circle(p[0], p[2], T / 2 + 0.12, { y0: yF - 1.45, y1: top + 0.5, air: true });
    }
    // 床の内の端（棚へつなぐ）：棚の縁から角樓の床まで
    { const a = at(-Math.PI / 2, R, 0), b = at(Math.PI / 2, R, 0), ia = Pt(PK.at(bs.s - R), f.eo - 1.8, 0), ib = Pt(PK.at(bs.s + R), f.eo - 1.8, 0);
      face('flags', [[ia[0], yF, ia[2]], [ib[0], yF, ib[2]], [b[0], yF, b[2]], [a[0], yF, a[2]]], [0, 1, 0], tone(0.84, 0.2)); }
    // 凸
    for (let i = 0; i < NS; i += 2) {
      const m = (ths[i] + ths[i + 1]) / 2, p = at(m, R - T / 2, 0);
      box(B, 'ashlar', p[0], top - 0.02, p[2], 0.95, T + 0.04, 0.6, yawOf(f) + m / DEG, { shade: tone(0.9) });
    }
    // 下の帯（張り出しの下の持ち送り）：崖の上の少し下に、太い石の帯
    for (let i = 0; i < NS; i++) {
      const a = ths[i], b = ths[i + 1], m = (a + b) / 2, n = v3.norm([u[0] * Math.cos(m) + t[0] * Math.sin(m), 0, u[2] * Math.cos(m) + t[2] * Math.sin(m)]);
      const y1 = yF - 0.6, y0 = yF - 1.1;
      face('ashlar', [at(a, R + 0.25, y0), at(b, R + 0.25, y0), at(b, R + 0.25, y1), at(a, R + 0.25, y1)], n, tone(0.8));
      face('ashlar', [at(a, R, y0), at(b, R, y0), at(b, R + 0.25, y0), at(a, R + 0.25, y0)], [0, -1, 0], tone(0.55));
      face('ashlar', [at(a, R, y1), at(b, R, y1), at(b, R + 0.25, y1), at(a, R + 0.25, y1)], [0, 1, 0], tone(0.85));
    }
    // 歩ける床（半円の中と、棚との間）
    const cx = c0[0] + u[0] * (R / 2 - 0.6), cz = c0[2] + u[2] * (R / 2 - 0.6);
    floors.addSurface({ cx, cz, yaw: yawOf(f), hw: R + 1.2, hd: R + 1.2, at: (x, z) => {
      const dx = x - c0[0], dz = z - c0[2], du = dx * u[0] + dz * u[2], dt = dx * t[0] + dz * t[2];
      if (du < -1.4 || Math.hypot(Math.max(0, du), dt) > R - T + 0.05 || Math.abs(dt) > R) return null;
      return yF;
    } });
    // 火の鉢（青白い火）
    {
      const p = at(0, R * 0.42, 0);
      box(B, 'ashlar', p[0], yF, p[2], 1.0, 1.0, 0.85, yawOf(f), { shade: tone(0.85) });
      prism(B, 'ashlar', [p[0], yF + 1.0, p[2]], [0, 1, 0], 0.3, 0.52, 14, mul(STONE, 0.5));
      prism(B, 'ashlar', [p[0], yF + 1.24, p[2]], [0, 1, 0], 0.2, 0.72, 14, mul(STONE, 0.42));
      circle(p[0], p[2], 0.8, { y0: yF - 1, y1: yF + 1.4 });
      lamps.push({ kind: 'brazier', p: [p[0], yF + 1.36, p[2]], size: 1.15 });
    }
    if (sight) { sight.addCyl(c0[0] + u[0] * R * 0.4, c0[2] + u[2] * R * 0.4, R * 0.75, bottom(0), yF - 0.3); stat.sight++; }
    footprints.push({ type: 'circle', x: c0[0] + u[0] * R * 0.45, z: c0[2] + u[2] * R * 0.45, r: R * 0.8 });
    stat.bastions++;
  }

  // ======================= 石垣（内の崖のふもと） =======================
  function buildRetain([s0, s1]) {
    const step = 1.5;
    let prev = null;
    for (let s = s0; s <= s1 + 1e-6; s += step) {
      const f = PK.at(s);
      const real = G(f, -f.ei - 1.5) > f.y + 1.5;   // 本当に崖がある所だけ
      const lb = -f.ei + 1.0, lt = -f.ei - 0.3;
      const yb = G(f, lb) - 0.3, yt = yb + 2.6 + 0.9 * hash(Math.floor(s / 4.5) + 17);
      const cur = real ? { f, lb, lt, yb, yt } : null;
      if (prev && cur) {
        const a = prev, b = cur, n = v3.norm([a.f.ux + b.f.ux, 0.35, a.f.uz + b.f.uz]);
        face('ashlar', [Pt(a.f, a.lb, a.yb), Pt(b.f, b.lb, b.yb), Pt(b.f, b.lt, b.yt), Pt(a.f, a.lt, a.yt)], n, tone(0.82, 0.3), [0.55, 0.55, 0.95, 0.95]);
        sface('ashlar', [Pt(a.f, a.lt, a.yt), Pt(a.f, a.lt - 0.7, a.yt + 0.1), Pt(b.f, b.lt - 0.7, b.yt + 0.1), Pt(b.f, b.lt, b.yt)], [0, 1, 0], tone(0.78, 0.5));
        stat.retain++;
      }
      if (cur) { const p = Pt(f, lb - 0.35, 0); circle(p[0], p[2], 0.55, { y0: yb - 1, y1: yt }); }
      // 端の切り口
      if (prev && !cur) face('ashlar', [Pt(prev.f, prev.lb, prev.yb), Pt(prev.f, prev.lt, prev.yb), Pt(prev.f, prev.lt, prev.yt), Pt(prev.f, prev.lb, prev.yb + 0.2)], [prev.f.tx, 0, prev.f.tz], tone(0.75));
      prev = cur;
    }
  }

  return { footprints, lamps, stat };
}

// ============================================================================================
// 垂冰の庇：道の外の縁から張り出す岩の板と、下に垂れる氷柱の棘（岩の画像・頂点の色で霜と氷。描画命令 1 つ）
// ============================================================================================
const ROCK = [0.5, 0.53, 0.6];     // 冷えた岩（垂冰窟と同じ青い灰）
const ROCKD = [0.3, 0.32, 0.38];   // 板の下（陰る）
const TOPC = [0.42, 0.44, 0.4];    // 板の上（苔と土）
const FROST = [0.86, 0.92, 1.0];
const ICE = [0.74, 0.86, 0.98];

/**
 * @param {pc.Application} app
 * @param {{ peak: object, terrain: object, floors: object, sight?: object, rockTex?: object, seed?: number }} o
 */
export function createPeakRock(app, { peak: PK, terrain, floors, sight = null, rockTex = null, seed = 1 }) {
  if (!PK) return null;
  const device = app.graphicsDevice;
  const rand = createRandom(seed + 2203), rnd = () => rand.next();
  const H = (x, z) => terrain.heightAt(x, z);
  const geo = { positions: [], uvs: [], colors: [], indices: [] };
  const put = (p, c, u, v) => { geo.positions.push(p[0], p[1], p[2]); geo.colors.push(c[0], c[1], c[2], 1); geo.uvs.push(u, v); return geo.positions.length / 3 - 1; };
  const Pt = (f, lat, y) => [f.x + f.ux * lat, y, f.z + f.uz * lat];
  const G = (f, lat) => H(f.x + f.ux * lat, f.z + f.uz * lat);
  const hash = (k) => { const x = Math.sin(k * 91.7 + seed * 0.017) * 23421.631; return x - Math.floor(x); };
  const bump = (s, l) => 0.18 * Math.sin(s * 1.7 + l * 2.3) + 0.12 * Math.sin(s * 0.63 - l * 3.1 + 1.3);
  let spikes = 0;

  /** 棘（根元は岩・先ほど霜と氷）。b：根元、d：向き（単位）、L：長さ、r：太さ */
  function spike(b, d, L, r, { sides = 5, ice = 1 } = {}) {
    const t0 = v3.norm(Math.abs(d[1]) < 0.9 ? [d[2], 0, -d[0]] : [1, 0, 0]);
    const t1 = v3.cross(d, t0);
    const rings = L < 1.6 ? [0, 0.45] : [0, 0.3, 0.62];
    const tw = rnd() * 6.28, bend = (rnd() - 0.5) * L * 0.1;
    const jit = Array.from({ length: sides }, () => 0.72 + 0.5 * rnd());
    const R = rings.map((f) => {
      const rr = r * Math.pow(1 - f, 0.9) * (f < 0.1 ? 1.25 : 1), bo = bend * f * f;
      const c = [b[0] + d[0] * L * f + t0[0] * bo, b[1] + d[1] * L * f + t0[1] * bo, b[2] + d[2] * L * f + t0[2] * bo];
      return Array.from({ length: sides }, (_, i) => { const a = tw + (i / sides) * Math.PI * 2, k = rr * jit[i]; return [c[0] + (t0[0] * Math.cos(a) + t1[0] * Math.sin(a)) * k, c[1] + (t0[1] * Math.cos(a) + t1[1] * Math.sin(a)) * k, c[2] + (t0[2] * Math.cos(a) + t1[2] * Math.sin(a)) * k]; });
    });
    const tip = [b[0] + d[0] * L + t0[0] * bend, b[1] + d[1] * L + t0[1] * bend, b[2] + d[2] * L + t0[2] * bend];
    const col = (f, i) => {
      const ic = ice * smooth(0.2, 0.75, f), white = ice * smooth(0.85, 1, f), sh = (0.75 + 0.25 * jit[i] / 1.22);
      const g = lerp(0.6, 1, f), bf = sh * lerp(1, 1.6, Math.max(ic, white));
      return [lerp(lerp(ROCK[0] * g, ICE[0], ic), FROST[0], white) * bf, lerp(lerp(ROCK[1] * g, ICE[1], ic), FROST[1], white) * bf, lerp(lerp(ROCK[2] * g, ICE[2], ic), FROST[2], white) * bf];
    };
    const C = 2 * Math.PI * r, U = (i) => (i / sides) * C / 2.6, V = (f) => (f * L) / 2.6;
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, fa = rings[k], fb = rings[k + 1];
      const A = put(R[k][i], col(fa, i), U(i), V(fa)), Bv = put(R[k][j], col(fa, i), U(i + 1), V(fa)), Cc = put(R[k + 1][j], col(fb, i), U(i + 1), V(fb)), E = put(R[k + 1][i], col(fb, i), U(i), V(fb));
      geo.indices.push(A, Bv, E, Bv, Cc, E);
    }
    const k = rings.length - 1;
    for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; geo.indices.push(put(R[k][i], col(rings[k], i), U(i), V(rings[k])), put(R[k][j], col(rings[k], i), U(i + 1), V(rings[k])), put(tip, col(1, i), U(i + 0.5), V(1))); }
    spikes++;
  }

  for (const o of PK.PEAK.overhangs) {
    const ds = 1, NL = 7;
    const ss = [];
    for (let s = o.s0; s < o.s1; s += ds) ss.push(s);
    ss.push(o.s1);
    const L0 = (f) => f.eo - 1.4;
    // 板の上の高さ（棚の縁の地面から、外へ少し下がる）。板の内の端は地面に少し埋まる
    const topY = (s, f, l) => G(f, L0(f)) - 0.04 - 0.07 * Math.max(0, l - f.eo) + 0.03 * bump(s, l) * smooth(f.eo, f.eo + 1.5, l);   // 内の端は地面と同じ高さ（段にならない）
    const thick = (s, f, l, rim) => {   // 板の厚さ：内の端は地面の中まで、縁の外は 1〜1.6 m
      const w = smooth(L0(f), f.eo + 0.6, l);
      return lerp(3.2, 1.1 + 0.5 * hash(Math.floor(s * 1.3) + Math.floor(l * 2)), w) + 0.25 * Math.max(0, bump(s * 1.4, l * 1.7));
    };
    const rows = ss.map((s) => {
      const f = PK.at(s), rim = PK.rimLat(s);
      const ls = Array.from({ length: NL + 1 }, (_, k) => lerp(L0(f), rim, k / NL));
      return { s, f, rim, ls, top: ls.map((l) => topY(s, f, l)), bot: ls.map((l) => topY(s, f, l) - thick(s, f, l, rim)) };
    });
    // 上の面・下の面（頂点を分け合って滑らかに）
    const grid = (key, color, flip) => {
      const ids = rows.map((r) => r.ls.map((l, k) => put(Pt(r.f, l, r[key][k]), color(r, k), r.s / 2.6, l / 2.6)));
      for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < NL; k++) {
        const a = ids[i][k], b = ids[i + 1][k], c = ids[i + 1][k + 1], d = ids[i][k + 1];
        if (flip) geo.indices.push(a, b, c, a, c, d); else geo.indices.push(a, c, b, a, d, c);
      }
    };
    // 面の向きは、上の面が上（法線は calculateNormals が並びから決める）。並び：s が増える向き × 横（外）向き
    const upSign = (() => { const r0 = rows[0], r1 = rows[1]; const a = Pt(r0.f, r0.ls[0], 0), b = Pt(r1.f, r1.ls[0], 0), d = Pt(r0.f, r0.ls[1], 0);
      const cy = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]); return cy > 0; })();
    grid('top', (r, k) => mul(TOPC, 0.85 + 0.2 * hash(r.s * 3 + k)), upSign);
    grid('bot', (r, k) => mul(ROCKD, 0.8 + 0.3 * hash(r.s * 5 + k * 3)), !upSign);
    // 縁の外の面（張り出した先）と両端の面
    for (let i = 0; i + 1 < rows.length; i++) {
      const a = rows[i], b = rows[i + 1], k = NL;
      const p = [Pt(a.f, a.ls[k], a.bot[k]), Pt(b.f, b.ls[k], b.bot[k]), Pt(b.f, b.ls[k], b.top[k]), Pt(a.f, a.ls[k], a.top[k])];
      const n = [a.f.ux, 0, a.f.uz], cr = v3.cross(v3.sub(p[1], p[0]), v3.sub(p[2], p[0])), q = v3.dot(cr, n) < 0 ? [p[3], p[2], p[1], p[0]] : p;
      const ids = q.map((pp, m) => put(pp, mul(ROCK, m < 2 ? 0.7 : 0.9), (a.s + (m === 1 || m === 2 ? 1 : 0)) / 2.6, pp[1] / 2.6));
      geo.indices.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    }
    for (const [r, sg] of [[rows[0], -1], [rows[rows.length - 1], 1]]) {
      const n = [r.f.tx * sg, 0, r.f.tz * sg];
      for (let k = 0; k < NL; k++) {
        const p = [Pt(r.f, r.ls[k], r.bot[k]), Pt(r.f, r.ls[k + 1], r.bot[k + 1]), Pt(r.f, r.ls[k + 1], r.top[k + 1]), Pt(r.f, r.ls[k], r.top[k])];
        const cr = v3.cross(v3.sub(p[1], p[0]), v3.sub(p[2], p[0])), q = v3.dot(cr, n) < 0 ? [p[3], p[2], p[1], p[0]] : p;
        const ids = q.map((pp) => put(pp, mul(ROCK, 0.75), r.ls[k] / 2.6, pp[1] / 2.6));
        geo.indices.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
      }
    }
    // ---- 板の下に垂れる棘（外ほど長い）と、縁に並ぶ大きな牙 ----
    const botAt = (s, l) => { const f = PK.at(s); return topY(s, f, l) - thick(s, f, l, PK.rimLat(s)); };
    for (let s = o.s0 + 1.2; s < o.s1 - 1; s += 1.25) {
      const f = PK.at(s), rim = PK.rimLat(s);
      for (let l = f.eo + 0.4 + rnd() * 0.5; l < rim - 0.4; l += 1.1 + rnd() * 0.6) {
        const ss = s + (rnd() - 0.5) * 0.9, w = (l - f.eo) / Math.max(0.5, rim - f.eo);
        const L = (0.6 + 2.4 * w) * (0.55 + 0.8 * rnd()), r = 0.1 + 0.06 * L;
        const ff = PK.at(ss), b = Pt(ff, l, botAt(ss, l) + 0.25);
        spike(b, v3.norm([(rnd() - 0.5) * 0.15, -1, (rnd() - 0.5) * 0.15]), L, r);
      }
    }
    for (let s = o.s0 + 0.8; s < o.s1 - 0.6; s += 0.75 + rnd() * 0.4) {
      const rim = PK.rimLat(s), f = PK.at(s);
      if (rim - f.eo < 0.8) continue;
      const L = (1.6 + 3.6 * rnd()) * smooth(0.8, 3, rim - f.eo), r = 0.18 + 0.07 * L;
      if (L < 0.6) continue;
      const b = Pt(f, rim - 0.3, botAt(s, rim - 0.3) + 0.3);
      spike(b, v3.norm([f.ux * 0.12 + (rnd() - 0.5) * 0.1, -1, f.uz * 0.12 + (rnd() - 0.5) * 0.1]), L, r, { sides: 6 });
    }
    // 下の空洞の床から伸びる棘（少し）
    for (let s = o.s0 + 2; s < o.s1 - 2; s += 2.6 + rnd() * 1.5) {
      const f = PK.at(s), rim = PK.rimLat(s), l = f.eo + 0.8 + rnd() * Math.max(0.2, rim - f.eo - 1.2);
      const [x, , z] = Pt(f, l, 0), y = H(x, z) - 0.3, room = botAt(s, l) - y;
      if (room < 2.5) continue;
      spike([x, y, z], v3.norm([(rnd() - 0.5) * 0.25, 1, (rnd() - 0.5) * 0.25]), Math.min(room * 0.55, 1.2 + 2 * rnd()), 0.22 + 0.1 * rnd(), { ice: 0.7 });
    }
    // ---- 歩ける床（板の上）と視線 ----
    const fm = PK.at((o.s0 + o.s1) / 2), a = PK.at(o.s0), b = PK.at(o.s1);
    const chord = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z) / DEG;
    const midLat = (fm.eo + PK.rimLat((o.s0 + o.s1) / 2)) / 2;
    floors.addSurface({ cx: fm.x + fm.ux * midLat, cz: fm.z + fm.uz * midLat, yaw, hw: o.out + 8, hd: chord / 2 + 6, at: (x, z) => {
      const n = PK.nearest(x, z, 26);
      if (!n || n.s < o.s0 || n.s > o.s1) return null;
      const f = n.q, rim = PK.rimLat(n.s);
      if (n.lat < f.eo - 0.3 || n.lat > rim - 0.05) return null;
      return topY(n.s, f, n.lat);
    } });
    if (sight) for (let s = o.s0; s < o.s1 - 0.5; s += 4) {
      const s1 = Math.min(o.s1, s + 4), m = (s + s1) / 2, f = PK.at(m), rim = PK.rimLat(m);
      if (rim - f.eo < 0.6) continue;
      const lm = (f.eo + rim) / 2, c = Pt(f, lm, 0), y = topY(m, f, lm);
      sight.addYawBox(c[0], y - 1.3, c[2], rim - f.eo, s1 - s, 1.3, Math.atan2(f.tx, f.tz) / DEG);
    }
  }

  // ---- 岩の帯（胸壁の下の崖の縁に沿って、岩の肌が段になって突き出す。2026-12-21：遠くから見ると、棚と棚の間の斜面がまだのっぺりしていた） ----
  //   横の並び：縁（地面と同じ高さ）→ 少し外の岩の肩 → 急な岩の面（2.5〜5 m）→ 斜面に埋まる。胸壁のある所だけ（崩れ目・門・角樓・庇には無い）
  let band = 0;
  for (const run of PK.wallRuns) {
    const rows = [];
    for (let s = run.s0 + 0.4; s <= run.s1 - 0.4 + 1e-6; s += 1) {
      const f = PK.at(s);
      if (f.y - G(f, f.eo + 4) < 2.2) { rows.push(null); continue; }   // 崖の低い所（ふもと）は無し
      const n1 = hash(Math.floor(s * 0.37) + 501), n2 = hash(Math.floor(s * 0.9) + 77), sw = 0.5 + 0.5 * Math.sin(s * 0.21 + n1 * 3);
      const a = 0.9 + 0.8 * sw, drop = 2.2 + 2.8 * n1 * (0.6 + 0.4 * sw), y0 = G(f, f.eo);
      const y1 = y0 - 0.25 - 0.35 * n2;
      const l3 = f.eo + a + 0.9, l4 = f.eo + a + 2.6 + 1.2 * n2;
      const y3 = Math.max(y1 - drop, G(f, l3) - 0.3);
      const p = [[f.eo - 0.15, y0 - 0.2], [f.eo + a, y1], [f.eo + a + 0.35, lerp(y1, y3, 0.45) + 0.15 * (n2 - 0.5)], [l3, y3], [l4, G(f, l4) - 0.5]];
      // 下の道にかかる所は無し
      const [qx, , qz] = Pt(f, l4, 0), nr = PK.nearest(qx, qz, 20);
      if (nr && Math.abs(nr.s - s) > 40 && Math.abs(nr.lat) < 4) { rows.push(null); continue; }
      rows.push({ s, f, p });
    }
    const up = (() => { const f = PK.at(run.s0 + 1), g = PK.at(run.s0 + 2);
      const cy = (g.z - f.z) * f.ux - (g.x - f.x) * f.uz; return cy > 0; })();
    for (let i = 0; i + 1 < rows.length; i++) {
      const A = rows[i], Bw = rows[i + 1];
      if (!A || !Bw) continue;
      const vs = (r) => { let d = 0; return r.p.map((q, k) => { if (k) d += Math.hypot(q[0] - r.p[k - 1][0], q[1] - r.p[k - 1][1]); return d / 2.6; }); };
      const va = vs(A), vb = vs(Bw);
      const col = (r, k) => mul(k === 0 || k === 4 ? TOPC : k === 1 ? ROCK : ROCKD, 0.78 + 0.25 * hash(Math.floor(r.s) * 3 + k));
      const ia = A.p.map((q, k) => put(Pt(A.f, q[0], q[1]), col(A, k), A.s / 2.6, va[k]));
      const ib = Bw.p.map((q, k) => put(Pt(Bw.f, q[0], q[1]), col(Bw, k), Bw.s / 2.6, vb[k]));
      for (let k = 0; k < 4; k++) {
        const a = ia[k], b = ib[k], c = ib[k + 1], d = ia[k + 1];
        if (up) geo.indices.push(a, b, c, a, c, d); else geo.indices.push(a, c, b, a, d, c);
      }
      band++;
    }
  }

  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(1, 1, 1);
  mat.diffuseVertexColor = true;
  mat.vertexColorGamma = true;
  mat.useMetalness = true; mat.metalness = 0; mat.gloss = 0.45;
  if (rockTex) { mat.diffuseMap = rockTex.diffuse; if (rockTex.normal) { mat.normalMap = rockTex.normal; mat.bumpiness = 0.8; } }
  mat.emissive = new pc.Color(0.008, 0.012, 0.02);   // 夜もかすかに青く
  mat.cull = pc.CULLFACE_NONE;
  mat.update();
  if (!geo.indices.length) return null;
  const e = new pc.Entity('peak-rock');
  e.addComponent('render', { meshInstances: [new pc.MeshInstance(createMesh(device, geo), mat)], castShadows: true, receiveShadows: true });
  app.root.addChild(e);
  const triangles = geo.indices.length / 3;
  sceneBudget.triangles += triangles;
  return { triangles, spikes, band, entity: e };
}
