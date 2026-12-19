// 三階（地上の森より高い所）の配置：天渠（てんきょ。森の上を渡る古い石の水道橋）と、中に螺旋階段のある望樓（ぼうろう。塔）3 つ。
//   川の上は天渠が崩れていて、懸橋（けんきょう。吊り橋）で渡る。
//   2026-12-19。利用者の指示「3階の層である建造物を橋などで地上の森以外の高いものを作りましょう」。形・名前・場所・数は Claude の案
//   （docs/DESIGN.md の「三階：天渠と望樓」）。マップは全部「現代」なので、天渠は「昔から残っている遺跡」として置く。
// 2026-12-19 の 2 回目：地形を作り直した（world/landform.js。真ん中に中嶽・北に段）ので、置き直した（利用者が選んだ「作り直す」）：
//   天渠は、北の段（古蹟。43 m）の縁から、中嶽の螺旋の道の 43 m の所へ渡る（山の道の近道）。両端は地面に着く（塔は無い）。
//   中望樓は川の東の岸に立ち、盆地から天渠の高さ（43 m）まで螺旋の段で上る。川の上は崩れていて、吊り橋が中望樓の西の戸口へ渡る。
//   西望樓・東望樓は天渠から離れた、ひとりで立つ見張りの塔（高さ 24 m。上の間の四方に窓）
// 計算だけ（PlayCanvas に依存しない）。形を作るのは world/heights.js。
//   ・場所は今の種（config.js の seed 20261031）の地形と村に合わせて決めた（道・川・家・洞窟の口を避ける。作業用の場所の m6/aq.mjs・look.mjs で測った）。
//     ほかの種では地形が違うので、作らない（null を返す）
//   ・木・森の小物を置かない所（clear）・草を生やさない所（inTower）・電柱を立てない所（footAt）も返す（main.js が村の配置の直後に作る）

export const TENKYO = {
  seed: 20261031,
  deckY: 43,             // 天渠の上の歩く面の高さ（北の段＝古蹟と、中嶽の道の 43 m の所と同じ）
  startA: 200,           // 西の端の向き（度。atan2(x, z)：北の段の縁の上）
  startIn: 8,            // 西の端：北の段の縁から段の上へ（m）
  endBack: 2.6,          // 東の端：中嶽の道の真ん中から手前（道の外の縁。m）
  towerFromRiver: 15,    // 中望樓：川の真ん中から天渠に沿って東へ（川の東の岸）
  gapFromRiver: 11,      // 崩れた所の西の柱：川の真ん中から西へ（川の西の岸）。東は中望樓の西の壁まで崩れている。川の中に折れた柱が 1 本残る
  bay: 12,               // アーチの幅の目安（柱の真ん中の間）
  roadClear: 4.2,        // 道（の真ん中）から柱の面まで空ける長さ
  walkHalf: 1.6,         // 歩ける幅の半分（欄干の内側まで）
  parapet: [0.5, 1.1],   // 欄干の厚さ・高さ
  // 立面（歩く面から下への深さ・幅）：上の帯・上の段（小さいアーチが並ぶ）・段の間の帯（張り出した蛇腹）。下の段（大きいアーチ）は地面から段の間の帯まで
  band: [-1.6, 4.6],
  tier1: [-7.8, 4.2],
  course: [-8.6, 5.2],
  tier2: 4.8,            // 下の段（大きいアーチ）の幅
  pierW: 2.4,            // 下の段の柱の太さ（天渠に沿った向き）
  pier1W: 1.2,           // 上の段の、間の柱の太さ
  tower: { half: 5.0, wall: 0.7, core: 1.6, room: 4.2, top: 4.6, spire: 8.4 },
  bridge: { half: 0.9, sag: 1.6 },   // 懸橋：歩ける幅の半分・真ん中のたるみ（m）
  // ひとりで立つ見張りの塔：真ん中と、地面から上の間の床までの高さ
  lookouts: [{ name: '西望樓', x: -185, z: -30, h: 24 }, { name: '東望樓', x: 190, z: -10, h: 24 }],
};

/**
 * 天渠に沿った柱の並び（西の端からの距離 m）。abut は地面に着く端、face は塔の壁（アーチの端）、stump は折れた柱。
 * sR：川を渡る所、roads：道がくぐる所（s の並び）。道の上には柱を立てない（道の両側 5.5 m を空ける）
 */
function layout(L, sR, roads) {
  const T = TENKYO, Ho = T.tower.half, PW = T.pierW;
  const sC = sR + T.towerFromRiver, gapPier = sR - T.gapFromRiver;
  // a〜b（端か柱の端）を n 個のアーチに等しく分ける柱
  const even = (a, b, n) => { const w = (b - a - (n - 1) * PW) / n; const out = []; for (let k = 1; k < n; k++) out.push(a + k * w + (k - 0.5) * PW); return out; };
  const els = [];
  els.push({ s: 0, kind: 'abut' });
  for (const s of even(0, gapPier - PW / 2, Math.max(1, Math.round(gapPier / T.bay)))) els.push({ s, kind: 'pier' });   // 北の段の崖の上
  els.push({ s: gapPier, kind: 'pier' });
  els.push({ s: sR, kind: 'stump' });
  els.push({ s: sC - Ho, kind: 'face', tower: 0 });
  els.push({ s: sC + Ho, kind: 'face', tower: 0 });
  // 中望樓の東：アーチの幅 bay を目安に、道の上を避けて柱を立てる。最後は東の端まで等しく分ける
  const clearOf = (s) => roads.every((q) => Math.abs(s - q) > T.roadClear + PW / 2);
  let a = sC + Ho;
  while (L - a > T.bay * 1.6) {
    let s = a + T.bay + PW / 2;
    while (!clearOf(s) && s < a + T.bay * 1.6) s += 0.5;
    if (!clearOf(s)) s = a + T.bay + PW / 2;
    els.push({ s, kind: 'pier' });
    a = s + PW / 2;
  }
  if (L - a > T.bay * 0.8) for (const s of even(a, L, 2)) if (clearOf(s)) els.push({ s, kind: 'pier' });
  els.push({ s: L, kind: 'abut' });
  return { els, sC, gapPier };
}

/**
 * @param {number} seed
 * @param {object} land world/landform.js（高さ・川・洞窟の口・北の段・螺旋の道）
 * @param {object} plan world/villages.js（道・家。場所を確かめる）
 * @returns {object|null}
 */
export function planHeights(seed, land, plan) {
  const T0 = TENKYO;
  if (seed !== T0.seed || !land || !plan || !land.tierAt || !land.spiralAt) return null;
  const Y = T0.deckY;
  // 西の端：北の段の縁から段の上へ。東の端：中嶽の道の 43 m の所の、道の外の縁
  const a = (T0.startA * Math.PI) / 180, tier = land.tierAt(Math.sin(a) * 170, Math.cos(a) * 170);
  const rs = tier.edge + T0.startIn, wx = Math.sin(a) * rs, wz = Math.cos(a) * rs;
  const E = land.spiralAt(Y), L0 = Math.hypot(E.x - wx, E.z - wz);
  const u = [(E.x - wx) / L0, (E.z - wz) / L0];       // 西（北の段）から東（中嶽）への向き
  const L = L0 - T0.endBack;
  // 立面の高さ（海抜 m）。world/heights.js は前と同じく、この T を読む
  const T = { ...T0, band: [Y + T0.band[0], T0.band[1]], tier1: [Y + T0.tier1[0], T0.tier1[1]], course: [Y + T0.course[0], T0.course[1]], gap: [0, 0] };
  const r = [u[1], -u[0]];                            // 右。build-kit.js の frame と同じ決め方
  const yaw = (Math.atan2(u[0], u[1]) * 180) / Math.PI;
  /** 天渠に沿った距離 s・横 lat の地点 */
  const at = (s, lat = 0) => [wx + u[0] * s + r[0] * lat, wz + u[1] * s + r[1] * lat];
  /** 地点 → [s, lat] */
  const local = (x, z) => { const dx = x - wx, dz = z - wz; return [dx * u[0] + dz * u[1], dx * r[0] + dz * r[1]]; };
  // 川を渡る所と、道がくぐる所（天渠の線の上を測る）
  let sR = 0, best = Infinity;
  for (let s = 0; s <= L; s += 0.5) { const q = land.nearest(...at(s)); if (q && !land.river.inGap?.(q.s) && q.d < best) { best = q.d; sR = s; } }
  const crossings = [];
  for (const R of plan.roads || []) {
    if (R.lane) continue;
    for (let k = 1; k < R.pts.length; k++) {
      const [s0, l0] = local(...R.pts[k - 1]), [s1, l1] = local(...R.pts[k]);
      if (l0 * l1 > 0 || l0 === l1) continue;
      const sc = s0 + ((s1 - s0) * l0) / (l0 - l1);
      if (sc > 0 && sc < L) crossings.push(sc);
    }
  }
  const { els, sC, gapPier } = layout(L, sR, crossings);
  T.C = sC; T.gapPier = gapPier; T.stump = sR; T.crossings = crossings;
  const Ho = T.tower.half, PW = T.pierW;
  // 崩れた所：西の柱の東の口から、中望樓の西の壁まで（吊り橋が中望樓の戸口へ渡る）
  T.gap = [gapPier + PW / 2 + 1.3, sC - Ho];
  // 塔：中望樓（天渠の上。戸口は天渠の西と東）と、見張りの塔 2 つ（天渠から離れて立つ。上の間の四方に窓）
  const [cx, cz] = at(T.C);
  const towers = [{ i: 0, name: '中望樓', s: T.C, x: cx, z: cz, yaw, prefer: ['px', 'nx', 'pz'], deck: ['nz', 'pz'], top: Y, onLine: true }];
  for (const o of T.lookouts) {
    let g = -Infinity;
    for (let i = -5; i <= 5; i += 2.5) for (let j = -5; j <= 5; j += 2.5) g = Math.max(g, land.heightAt(o.x + i, o.z + j));
    towers.push({ i: towers.length, name: o.name, s: null, x: o.x, z: o.z, yaw, prefer: ['pz', 'nz', 'px', 'nx'], deck: [], top: g + 0.12 + o.h, windows: true });
  }
  // 歩ける天渠の区切り：西の端 → 崩れた口、中望樓の東の壁 → 東の端
  const decks = [{ s0: 0, s1: T.gap[0], a: 'abut', b: 'broken' }, { s0: T.C + Ho, s1: L, a: 'tower', b: 'abut' }];

  // ---- 場所を確かめる（道・家・洞窟の口・川）。合わなければ知らせる（作らないことはしない：種が同じなら地形も同じ） ----
  const warn = [];
  const segD = (px, pz, p, q) => { const dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((px - p[0]) * dx + (pz - p[1]) * dz) / l2)); return Math.hypot(px - p[0] - dx * t, pz - p[1] - dz * t); };
  const roadD = (x, z) => { let d = Infinity; for (const R of plan.roads || []) for (let k = 1; k < R.pts.length; k++) d = Math.min(d, segD(x, z, R.pts[k - 1], R.pts[k])); return d; };
  for (const t of towers) {
    if (roadD(t.x, t.z) < T.tower.half * 1.42 + 3) warn.push(`${t.name}が道に近い`);
    for (const h of plan.houses || []) if (Math.hypot(h.x - t.x, h.z - t.z) < 12 + Math.hypot(h.w, h.d) / 2) warn.push(`${t.name}が家に近い`);
  }
  for (const e of els) {
    if (e.kind === 'face' || e.kind === 'abut') continue;
    const [x, z] = at(e.s);
    if (roadD(x, z) < 4.5) warn.push(`柱（${e.s.toFixed(1)}）が道の上`);
    const q = land.nearest(x, z);
    const wet = !!q && !land.river.inGap?.(q.s) && q.d < land.river.widthAt(q.s) / 2 + 0.5;
    if (wet !== (e.kind === 'stump')) warn.push(`柱（${e.s.toFixed(1)}）の水の具合が違う`);
  }
  for (const m of land.cave.mouths || []) if (segD(m.x, m.z, at(-6), at(L + 6)) < 14) warn.push(`洞窟の口 ${m.id} に近い`);
  if (warn.length) console.warn('天渠の場所：', warn.join('・'));

  const smooth = (a0, b0, x) => { const t = Math.max(0, Math.min(1, (x - a0) / (b0 - a0))); return t * t * (3 - 2 * t); };
  /** 塔の中の座標（塔の真ん中から。lx＝右・lz＝前（天渠の向き）） */
  const towerLocal = (t, x, z) => { const dx = x - t.x, dz = z - t.z; return [dx * r[0] + dz * r[1], dx * u[0] + dz * u[1]]; };
  return {
    T, L, u, r, yaw, at, local, towers, els, decks, warn,
    /** 木・森の小物を置かない所（0〜1）：天渠の下と両側 7 m、塔のまわり 9 m（そこから 3 m で元へ戻す） */
    clear(x, z) {
      const [s, lat] = local(x, z);
      let v = 0;
      if (s > -4 && s < L + 4) v = 1 - smooth(7, 10, Math.abs(lat));
      for (const t of towers) v = Math.max(v, 1 - smooth(9, 12, Math.hypot(x - t.x, z - t.z)));
      return v;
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
      return els.some((e) => (e.kind === 'pier' || e.kind === 'stump') && Math.abs(s - e.s) < T.pierW / 2 + m);
    },
    towerLocal,
  };
}
