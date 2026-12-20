// 古蹟（こせき）の配置（計算だけ。PlayCanvas に依存しない）。2026-12-20。マップの完成の ③（垂冰窟と古蹟）。
// 北の段（43 m の台地）の、垂冰窟の石段の出口の門から西の川まで：参道（石畳）・参道の両側の石柱の列・崖の縁の古祠（祠の台と柱）・
// 川を渡る古い石橋・石碑。今の時代まで残った昔の遺跡（マップは全部「現代」。Claude の案＝docs/DESIGN.md の ❓）。
// 形・数・名前は Claude の案。形を作るのは world/ruins.js（村の入れ物）。木・小物・草が避ける所（clear・paved）もここで決める
// （main.js が村の配置と三階の後、エリア分けの前に作る）
import { createRandom } from '../core/random.js';

const DEG = Math.PI / 180;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 数（Claude の案） */
export const RUINS = {
  way: { w: 4.2, tile: 1.05 },                       // 参道の幅・石畳の石の大きさ（m）
  // 参道の曲がり角（門の外から西へ。門の外の点は計算で足す）。最後は川の石橋を渡って西の岸
  bends: [[8, -176.5], [-9, -171.2], [-13.5, -170.4]],
  bridge: { from: [-13.5, -170.4], to: [-32, -169.6], w: 4.0, deck: 0.75, span: 8.5, rise: 1.45 },   // 石橋：東の端・西の端・幅・地面からの床の高さ・アーチの幅・アーチの高さ
  westEnd: [-40, -168.4],
  shrine: { x: 3, z: -164.8, w: 12.4, d: 8.2, yawOff: 0, cols: [5, 3], colR: 0.42, colH: 6.2 },   // 古祠：真ん中・横（参道に沿う）・奥行き・柱の数（長い辺・短い辺）
  colonnade: { gap: 5.2, side: 3.3, r: 0.44, h: 5.6 },  // 参道の石柱：間・道の真ん中から横へ・半径・高さ
};

/**
 * @param {number} seed
 * @param {object} land world/landform.js（land.spire が要る）
 */
export function planRuins(seed, land) {
  const SP = land?.spire;
  if (!SP) return null;
  const R = RUINS, rand = createRandom(seed + 991), rnd = () => rand.next();
  const H = (x, z) => land.heightAt(x, z);
  // ---- 門（垂冰窟の石段の出口）：world/ruins.js の門と同じ所 ----
  const ST = SP.stairs, thM = ST.pathAt(ST.length - ST.top / 2).th;
  const out = [Math.cos(thM * DEG), Math.sin(thM * DEG)];
  const gate = { x: SP.x + out[0] * (SP.Rw(thM) + 1.0), z: SP.z + out[1] * (SP.Rw(thM) + 1.0), out, th: thM };
  // ---- 参道の線 ----
  const pts = [[gate.x + out[0] * 1.2, gate.z + out[1] * 1.2], [gate.x + out[0] * 5, gate.z + out[1] * 5], ...R.bends];
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = s[s.length - 1];
  const wayAt = (t) => {   // 道のり t の点と向き
    let i = 1;
    while (i < pts.length - 1 && s[i] < t) i++;
    const a = pts[i - 1], b = pts[i], u = Math.min(1, Math.max(0, (t - s[i - 1]) / ((s[i] - s[i - 1]) || 1)));
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return { x: a[0] + dx * u, z: a[1] + dz * u, dx: dx / l, dz: dz / l };
  };
  // 石橋の西の端から先の道（石畳）。道のり t は持たない（石柱を並べない）
  const west = [R.bridge.to, R.westEnd];
  /** 参道の線に一番近い所：{ d, t }（石橋の西の道も見る。そこの t は -1） */
  const wayNear = (x, z) => {
    let bd = Infinity, bt = 0;
    const seg = (a, b, t0) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
      const u = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
      const d = Math.hypot(a[0] + dx * u - x, a[1] + dz * u - z);
      if (d < bd) { bd = d; bt = t0 < 0 ? -1 : t0 + u * Math.sqrt(L2); }
    };
    for (let i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i], s[i - 1]);
    seg(west[0], west[1], -1);
    return { d: bd, t: bt };
  };

  // ---- 古祠：参道の南、崖の縁（盆地から見上げると、空を背に柱が並んで見える） ----
  const SH = { ...R.shrine };
  { const w = wayAt(wayNear(SH.x, SH.z).t); SH.yaw = Math.atan2(w.dx, w.dz) / DEG; }   // 長い辺を参道に沿わせる
  const shF = [Math.sin(SH.yaw * DEG), Math.cos(SH.yaw * DEG)], shR = [Math.cos(SH.yaw * DEG), -Math.sin(SH.yaw * DEG)];
  const shLocal = (x, z) => { const dx = x - SH.x, dz = z - SH.z; return [dx * shR[0] + dz * shR[1], dx * shF[0] + dz * shF[1]]; };   // [横（奥行き）, 長い辺の向き]
  // 祠の床の高さ：足もとの一番高い地面
  let g0 = -Infinity, g1 = Infinity;
  for (let a = -SH.d / 2 - 0.6; a <= SH.d / 2 + 0.6; a += 0.8) for (let b = -SH.w / 2 - 0.6; b <= SH.w / 2 + 0.6; b += 0.8) {
    const x = SH.x + shR[0] * a + shF[0] * b, z = SH.z + shR[1] * a + shF[1] * b, h = H(x, z);
    g0 = Math.max(g0, h); g1 = Math.min(g1, h);
  }
  SH.ground = g0; SH.low = g1;
  // 柱：まわりに長い辺 5 本・短い辺 3 本（角は共通）。立っている・折れた・根元だけ・倒れた。南西の角の 3 本は梁を載せて立つ
  SH.columns = [];
  {
    const [nl, ns] = SH.cols, hw = SH.d / 2 - 0.75, hl = SH.w / 2 - 0.75;
    const seen = new Set();
    const put = (a, b) => { const k = `${a.toFixed(2)},${b.toFixed(2)}`; if (!seen.has(k)) { seen.add(k); SH.columns.push({ a, b }); } };
    for (let i = 0; i < nl; i++) { const b = -hl + (2 * hl * i) / (nl - 1); put(-hw, b); put(hw, b); }
    for (let i = 1; i < ns - 1; i++) { const a = -hw + (2 * hw * i) / (ns - 1); put(a, -hl); put(a, hl); }
    for (const c of SH.columns) {
      const keep = c.a > 0 && c.b < -hl * 0.4;   // 崖の側（南）・西の端の角：梁を載せて立つ
      const roll = rnd();
      c.state = keep ? 'whole' : roll < 0.3 ? 'whole' : roll < 0.65 ? 'broken' : roll < 0.85 ? 'stump' : 'fallen';
      c.h = c.state === 'whole' ? SH.colH : c.state === 'broken' ? SH.colH * (0.25 + 0.45 * rnd()) : 0.7;
      c.fall = rnd() * 360;
      c.x = SH.x + shR[0] * c.a + shF[0] * c.b; c.z = SH.z + shR[1] * c.a + shF[1] * c.b;
    }
  }
  // ---- 参道の石柱：両側に、間をあけて。崩れ方はいろいろ ----
  const C = R.colonnade, cols = [];
  for (let t = 9; t < L - 9; t += C.gap) {
    const w = wayAt(t);
    if (Math.hypot(w.x - SH.x, w.z - SH.z) < SH.w / 2 + 3) continue;   // 祠の前は空ける
    for (const side of [-1, 1]) {
      const x = w.x + w.dz * C.side * side, z = w.z - w.dx * C.side * side;
      const roll = rnd(), state = roll < 0.28 ? 'whole' : roll < 0.62 ? 'broken' : roll < 0.8 ? 'stump' : 'fallen';
      cols.push({ x, z, state, h: state === 'whole' ? C.h : state === 'broken' ? C.h * (0.3 + 0.45 * rnd()) : 0.7, fall: Math.atan2(w.dx, w.dz) / DEG + (side > 0 ? 90 : -90) + (rnd() - 0.5) * 50, yaw: Math.atan2(w.dx, w.dz) / DEG });
    }
  }
  // ---- 石碑：参道の脇と、門の前の大きな碑 ----
  const stelae = [];
  {
    const big = wayAt(7.2);
    stelae.push({ x: big.x - big.dz * 4.6, z: big.z + big.dx * 4.6, yaw: Math.atan2(big.dx, big.dz) / DEG + 90, w: 1.9, h: 3.4, t: 0.5, lean: 4 });
    for (const [t, side] of [[18, -1], [30, 1], [41, -1]]) {
      if (t > L - 4) continue;
      const w = wayAt(t), x = w.x + w.dz * 5.3 * side, z = w.z - w.dx * 5.3 * side;
      stelae.push({ x, z, yaw: Math.atan2(w.dx, w.dz) / DEG + 90 + (rnd() - 0.5) * 20, w: 1.0 + rnd() * 0.4, h: 1.5 + rnd() * 0.9, t: 0.32, lean: (rnd() - 0.5) * 14 });
    }
  }
  // ---- 石橋（川の上）：東の端 → 西の端。床は地面から deck の高さ。両端は坂 ----
  const BR = R.bridge;
  {
    const [ax, az] = BR.from, [bx, bz] = BR.to, l = Math.hypot(bx - ax, bz - az);
    BR.len = l; BR.dir = [(bx - ax) / l, (bz - az) / l]; BR.yaw = Math.atan2(BR.dir[0], BR.dir[1]) / DEG;
    BR.y = Math.max(H(ax, az), H(bx, bz)) + BR.deck;
    // 川の真ん中（アーチの真ん中）：線の上で水面がある所の真ん中
    let w0 = null, w1 = null;
    for (let t = 0; t <= l; t += 0.25) { const x = ax + BR.dir[0] * t, z = az + BR.dir[1] * t; if (land.waterLevel(x, z) && H(x, z) < land.waterLevel(x, z).surface) { w0 = w0 ?? t; w1 = t; } }
    BR.mid = w0 === null ? l / 2 : (w0 + w1) / 2;
    BR.water = w0 === null ? null : [w0, w1];
    BR.surface = w0 === null ? H(ax, az) - 1.5 : land.waterLevel(ax + BR.dir[0] * BR.mid, az + BR.dir[1] * BR.mid).surface;
  }

  // ---- 木・小物・草を避ける所 ----
  const halfW = R.way.w / 2;
  const inShrine = (x, z, m = 0) => { const [a, b] = shLocal(x, z); return Math.abs(a) < SH.d / 2 + 0.6 + m && Math.abs(b) < SH.w / 2 + 0.6 + m; };
  const brLocal = (x, z) => { const dx = x - BR.from[0], dz = z - BR.from[1]; return [dx * BR.dir[0] + dz * BR.dir[1], -dx * BR.dir[1] + dz * BR.dir[0]]; };
  return {
    gate, pts, west, s, length: L, wayAt, wayNear, shrine: SH, shLocal, columns: cols, stelae, bridge: BR, brLocal, westEnd: R.westEnd, way: R.way,
    /** 木・森の小物を置かない所（0〜1）：参道の両側 7 m・祠のまわり 4 m・石碑と石橋のまわり */
    clear(x, z) {
      if (x < -50 || x > 40 || z > -150 || z < -200) return 0;
      let v = 1 - smooth(7, 9.5, wayNear(x, z).d);
      if (inShrine(x, z, 4)) v = 1;
      const [bt, bl] = brLocal(x, z);
      if (bt > -3 && bt < BR.len + 3 && Math.abs(bl) < BR.w / 2 + 4) v = 1;
      for (const st of stelae) v = Math.max(v, 1 - smooth(2.5, 4, Math.hypot(x - st.x, z - st.z)));
      return v;
    },
    /** 石畳・祠の床の上か（草を生やさない） */
    paved(x, z) {
      if (x < -50 || x > 40 || z > -150 || z < -200) return false;
      return wayNear(x, z).d < halfW + 0.15 || inShrine(x, z, 0.3);
    },
  };
}
