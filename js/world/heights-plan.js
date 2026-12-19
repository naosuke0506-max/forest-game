// 三階（地上の森より高い所）の配置：天渠（てんきょ。森の上を渡る古い石の水道橋）と、中に螺旋階段のある望樓（ぼうろう。塔）3 つ。
//   川の上は天渠が崩れていて、懸橋（けんきょう。吊り橋）で渡る。
//   2026-12-19。利用者の指示「3階の層である建造物を橋などで地上の森以外の高いものを作りましょう」。形・名前・場所・数は Claude の案
//   （docs/DESIGN.md の「三階：天渠と望樓」）。マップは全部「現代」なので、天渠は「昔から残っている遺跡」として置く。
// 計算だけ（PlayCanvas に依存しない）。形を作るのは world/heights.js。
//   ・場所は今の種（config.js の seed 20261031）の地形と村に合わせて決めた（道・川・家・洞窟の口を避ける。作業用の場所の l3/survey.mjs で測った）。
//     ほかの種では地形が違うので、作らない（null を返す）
//   ・木・森の小物を置かない所（clear）・草を生やさない所（inTower）・電柱を立てない所（footAt）も返す（main.js が村の配置の直後に作る）

export const TENKYO = {
  seed: 20261031,
  W: [-126, -81],        // 西望樓の真ん中（風穴の岩山の東の台地。高さ 17〜19 m）
  E: [40, -58],          // 東望樓の真ん中（山邑の南西の野）
  C: 54.5,               // 中望樓：西望樓から天渠に沿って 54.5 m（川の西の野。道の西 12 m）
  deckY: 25,             // 天渠の上の歩く面の高さ（海抜 m。谷の底から 26 m。いちばん高い木 24 m より上）
  walkHalf: 1.6,         // 歩ける幅の半分（欄干の内側まで）
  parapet: [0.5, 1.1],   // 欄干の厚さ・高さ
  band: [23.4, 4.6],     // 上の帯（歩く面の下）：下の高さ・幅
  tier1: [17.2, 4.2],    // 上の段（小さいアーチが並ぶ）：下の高さ・幅
  course: [16.4, 5.2],   // 段の間の帯（張り出した蛇腹）：下の高さ・幅
  tier2: 4.8,            // 下の段（大きいアーチ）の幅
  pierW: 2.4,            // 下の段の柱の太さ（天渠に沿った向き）
  pier1W: 1.2,           // 上の段の、間の柱の太さ
  tower: { half: 5.0, wall: 0.7, core: 1.6, room: 4.2, top: 4.6, spire: 8.4 },
  // 崩れた所（川の上）：西の折れ口から東の折れ口まで。間に、折れた柱が 1 本だけ川の中に残る
  gap: [77.5, 96.3],
  bridge: { half: 0.9, sag: 1.6 },   // 懸橋：歩ける幅の半分・真ん中のたるみ（m）
};

/** 天渠に沿った柱の並び（西望樓からの距離 m）。face は塔の壁（アーチの端）、stump は折れた柱 */
function layout(L, sC) {
  const T = TENKYO, Ho = T.tower.half, PW = T.pierW;
  // a〜b（塔の壁か柱の端）を n 個のアーチに等しく分ける柱
  const even = (a, b, n) => { const w = (b - a - (n - 1) * PW) / n; const out = []; for (let k = 1; k < n; k++) out.push(a + k * w + (k - 0.5) * PW); return out; };
  const els = [];
  els.push({ s: Ho, kind: 'face', tower: 0 });
  for (const s of even(Ho, sC - Ho, 4)) els.push({ s, kind: 'pier' });
  els.push({ s: sC - Ho, kind: 'face', tower: 1 });
  els.push({ s: sC + Ho, kind: 'face', tower: 1 });
  // 中望樓の東の 1 つ目のアーチは道をまたぐ（幅 13 m）
  const p1 = sC + Ho + 13 + PW / 2;
  els.push({ s: p1, kind: 'pier' });
  els.push({ s: 86.6, kind: 'stump' });   // 川の西の端に残った折れた柱
  const p2 = 99.5;
  els.push({ s: p2, kind: 'pier' });
  for (const s of even(p2 + PW / 2, L - Ho, 5)) els.push({ s, kind: 'pier' });
  els.push({ s: L - Ho, kind: 'face', tower: 2 });
  return els;
}

/**
 * @param {number} seed
 * @param {object} land world/landform.js（高さ・川・洞窟の口）
 * @param {object} plan world/villages.js（道・家。場所を確かめる）
 * @returns {object|null}
 */
export function planHeights(seed, land, plan) {
  const T = TENKYO;
  if (seed !== T.seed || !land || !plan) return null;
  const [wx, wz] = T.W, [ex, ez] = T.E;
  const L = Math.hypot(ex - wx, ez - wz);
  const u = [(ex - wx) / L, (ez - wz) / L];          // 西から東への向き
  const r = [u[1], -u[0]];                            // 右（北）。build-kit.js の frame と同じ決め方
  const yaw = (Math.atan2(u[0], u[1]) * 180) / Math.PI;
  /** 天渠に沿った距離 s・横 lat の地点 */
  const at = (s, lat = 0) => [wx + u[0] * s + r[0] * lat, wz + u[1] * s + r[1] * lat];
  /** 地点 → [s, lat] */
  const local = (x, z) => { const dx = x - wx, dz = z - wz; return [dx * u[0] + dz * u[1], dx * r[0] + dz * r[1]]; };
  const towerS = [0, T.C, L];
  const names = ['西望樓', '中望樓', '東望樓'];
  // 地面の階段の口の向きの好み（塔の面：pz＝東・nz＝西・px＝北・nx＝南）
  const prefer = [['nz', 'px', 'nx'], ['pz', 'px', 'nx'], ['pz', 'px', 'nx']];
  const towers = towerS.map((s, i) => { const [x, z] = at(s); return { i, name: names[i], s, x, z, yaw, prefer: prefer[i], deck: i === 0 ? ['pz'] : i === 2 ? ['nz'] : ['nz', 'pz'] }; });
  const els = layout(L, T.C);

  // ---- 場所を確かめる（道・家・洞窟の口・川）。合わなければ知らせる（作らないことはしない：種が同じなら地形も同じ） ----
  const warn = [];
  const segD = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)); return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t); };
  const roadD = (x, z) => { let d = Infinity; for (const R of plan.roads || []) for (let k = 1; k < R.pts.length; k++) d = Math.min(d, segD(x, z, R.pts[k - 1], R.pts[k])); return d; };
  for (const t of towers) {
    if (roadD(t.x, t.z) < T.tower.half * 1.42 + 3) warn.push(`${t.name}が道に近い`);
    for (const h of plan.houses || []) if (Math.hypot(h.x - t.x, h.z - t.z) < 12 + Math.hypot(h.w, h.d) / 2) warn.push(`${t.name}が家に近い`);
  }
  for (const e of els) {
    if (e.kind === 'face') continue;
    const [x, z] = at(e.s);
    if (roadD(x, z) < 4.5) warn.push(`柱（${e.s.toFixed(1)}）が道の上`);
    const q = land.nearest(x, z);
    const wet = !!q && q.d < land.river.widthAt(q.s) / 2 + 0.5;
    if (wet !== (e.kind === 'stump')) warn.push(`柱（${e.s.toFixed(1)}）の水の具合が違う`);
  }
  for (const m of land.cave.mouths || []) if (segD(m.x, m.z, at(-6), at(L + 6)) < 14) warn.push(`洞窟の口 ${m.id} に近い`);
  if (warn.length) console.warn('天渠の場所：', warn.join('・'));

  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const Ho = T.tower.half;
  /** 塔の中の座標（塔の真ん中から。lx＝右（北）・lz＝前（東）） */
  const towerLocal = (t, x, z) => { const dx = x - t.x, dz = z - t.z; return [dx * r[0] + dz * r[1], dx * u[0] + dz * u[1]]; };
  return {
    T, L, u, r, yaw, at, local, towers, els, warn,
    /** 木・森の小物を置かない所（0〜1）：天渠の下と両側 7 m、塔のまわり 9 m（そこから 3 m で元へ戻す） */
    clear(x, z) {
      const [s, lat] = local(x, z);
      let a = 0;
      if (s > -Ho - 4 && s < L + Ho + 4) a = 1 - smooth(7, 10, Math.abs(lat));
      for (const t of towers) a = Math.max(a, 1 - smooth(9, 12, Math.hypot(x - t.x, z - t.z)));
      return a;
    },
    /** 塔の中（とまわり m）か：草を生やさない */
    inTower(x, z, m = 0.4) {
      for (const t of towers) { const [lx, lz] = towerLocal(t, x, z); if (Math.abs(lx) < Ho + m && Math.abs(lz) < Ho + m) return true; }
      return false;
    },
    /** 塔か柱の足もと（まわり m）か：電柱などを立てない */
    footAt(x, z, m = 1) {
      if (this.inTower(x, z, m)) return true;
      const [s, lat] = local(x, z);
      if (Math.abs(lat) > T.course[1] / 2 + m) return false;
      return els.some((e) => e.kind !== 'face' && Math.abs(s - e.s) < T.pierW / 2 + m);
    },
    towerLocal,
  };
}
