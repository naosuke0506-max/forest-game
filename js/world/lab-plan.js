// 造獸所（ぞうじゅうじょ）の計算（2026-12-21。ダークファンタジーの仕上げ ⑨「廢營の地下 3 階」。計算だけ。PlayCanvas に依存しない）。
// 利用者の指示：「軍事基地の螺旋階段から…さらに地下への螺旋階段も増やして、その基地だけで3階ほどフロアを作ったら面白い」
//   「違法のDNAクリーチャー製造研究所とか。（巨大なクリーチャーを飼う巨大水槽（ゲートを開くことで湖に解き放たれる）や、飼育管理室」
// 形・場所・名前・数は Claude の案（docs/DESIGN.md の「マップ⑨：造獸所」❓）。
//
// 地下壕（world/bunker-plan.js）の通路の奥（縦穴の手前）の左の壁に扉 → 前室 → 降坑（こうこう。2 本目の螺旋の階段）で、
// 地下一階（培養室・解剖室・標本庫・隔離房）・地下二階（飼育管理室・餌庫）・地下三階（觀察廊・揚水室）へ下りる。
// 地下二階と三階の奥は巨槽（巨大水槽）：飼育管理室の窓から水面を、觀察廊の窓から水の中を見る。巨槽の奥の壁に水門（開けると放水路へ）。
// 巨槽の中には入れない（ガラスの向こう）。
//
// 座標は地下壕と同じ (s, t)（縦穴の真ん中から、s：山の方へ正・t：横）。高さ y は世界の高さ（地下壕の床が 0）。
// 降坑の向き phi も地下壕と同じ決め方（0 が -s の向き、t が正の向きへ増える。降坑の真ん中から見た向き）
const DEG = Math.PI / 180;
const mod = (a, n) => ((a % n) + n) % n;

/** 形の数（Claude の案） */
export const LAB = {
  ready: true,   // 作りかけの間は切っておく（計算の試験は globalThis.__FG_LAB = true でも入れる）
  name: '造獸所',
  c: [-7, -14.5],                          // 降坑の真ん中 (s, t)
  well: { rIn: 1.5, rOut: 4.4, wall: 0.4, top: 3.3 },   // 井（真ん中の吹き抜け）の半径・壁の中の面の半径・壁の厚さ・天井の高さ
  floors: [-8, -16, -24],                  // 地下一階・二階・三階の床
  ceil: 3.4,                               // 部屋の天井（床から）
  // 前室（地下壕の通路の左の壁の扉 → 降坑の上の踊り場）：s の範囲・扉の真ん中の s と幅・天井
  vest: { s0: -8.2, s1: -5.8, door: -7, doorW: 1.4, ceil: 3.0 },
  // 降坑の階段：入る向き（前室）・出る向き（各階の廊）・踊り場の幅（度）・扉の幅と高さ
  //   上の踊り場（y 0）→ 490° 下りて地下一階 → 310° ずつ下りて地下二階・三階（どの階も 270° の踊り場から廊へ出る）
  stairs: { entry: 90, exit: 270, landing: 50, doorW: 2.0, doorH: 2.4, thick: 0.45 },
  // 部屋（s0〜s1・t0〜t1 は壁の中の面。floor：階の番号 0〜2。name：入った時の知らせ（無ければ造獸所））
  rooms: [
    { id: 'b1hall', floor: 0, s0: -26, s1: 12, t0: -22.3, t1: -19.3, hall: true },
    { id: 'culture', floor: 0, name: '培養室', s0: -24, s1: -6, t0: -34, t1: -22.7 },
    { id: 'dissect', floor: 0, name: '解剖室', s0: -5.6, s1: 8, t0: -30, t1: -22.7 },
    { id: 'specimen', floor: 0, name: '標本庫', s0: -1.6, s1: 10, t0: -18.9, t1: -12.5 },
    { id: 'cells', floor: 0, name: '隔離房', s0: -26, s1: -12.4, t0: -18.9, t1: -12.5 },
    { id: 'b2hall', floor: 1, s0: -16, s1: 12, t0: -22.3, t1: -19.3, hall: true },
    { id: 'control', floor: 1, name: '飼育管理室', s0: -11, s1: 11, t0: -33, t1: -22.7 },
    { id: 'feed', floor: 1, name: '餌庫', s0: -1.6, s1: 10, t0: -18.9, t1: -12.5 },
    { id: 'b3hall', floor: 2, s0: -16, s1: 12, t0: -22.3, t1: -19.3, hall: true },
    { id: 'gallery', floor: 2, name: '觀察廊', s0: -13, s1: 13, t0: -33, t1: -22.7 },
    { id: 'pump', floor: 2, name: '揚水室', s0: -1.6, s1: 10, t0: -18.9, t1: -12.5 },
  ],
  // 部屋どうしの扉：[部屋 a, 部屋 b, 扉の真ん中（壁に沿った所）, 幅]
  doors: [
    ['b1hall', 'culture', -15, 2.0], ['b1hall', 'dissect', 1, 1.6], ['b1hall', 'specimen', 4, 1.4], ['b1hall', 'cells', -20, 1.4],
    ['b2hall', 'control', 0, 2.0], ['b2hall', 'feed', 4, 1.4],
    ['b3hall', 'gallery', -7, 1.8], ['b3hall', 'gallery', 7, 1.8], ['b3hall', 'pump', 4, 1.4],
  ],
  doorH: 2.3,
  // 巨槽：中の面の範囲・底と天井・水面・手前の壁（部屋の奥の面 t1 から巨槽の中の面 t1 まで）。水門（奥の壁の真ん中）と放水路（その先。見た目だけ）
  // water：水面。飼育管理室（床 −16）の窓からは水面を見下ろし、觀察廊（床 −24）の窓からは水の中を見る（2026-12-21：前の −14.6 は目の高さのすぐ下で、水面が床に見えた）
  tank: { s0: -13, s1: 13, t0: -48, t1: -34.4, y0: -28, y1: -10.6, water: -16.8, gate: { w: 7, y0: -28, y1: -21 }, sluice: 28 },
  // 窓（巨槽に面した部屋の奥の壁。y は床から）
  windows: { control: { s0: -9, s1: 9, y0: 0.45, y1: 3.0 }, gallery: { s0: -11, s1: 11, y0: 0.35, y1: 3.1 } },
  // 水門を開ける台（飼育管理室の窓の右の端）
  lever: { s: 9.6, t: -31.6 },
};

/**
 * @param {{ toW: Function }} K 地下壕の座標（world/bunker-plan.js）
 */
export function createLabPlan(K) {
  const L = LAB, W = L.well, St = L.stairs, F = L.floors, [cs, ct] = L.c;
  const F3 = F[F.length - 1];
  const half = St.landing / 2;
  // ---- 階段の並び（向きは巻き戻さずに足していく：上の踊り場 → 坂 → 地下一階の踊り場 → …） ----
  const segs = [];
  {
    let a = St.entry - half;
    segs.push({ a, b: St.entry + half, y0: 0, y1: 0, landing: true, floor: -1 });
    a = St.entry + half;
    let ex = St.exit + 360 - half;   // 地下一階の踊り場の始まり
    let y = 0;
    for (let i = 0; i < F.length; i++) {
      segs.push({ a, b: ex, y0: y, y1: F[i], landing: false });
      y = F[i];
      if (i < F.length - 1) segs.push({ a: ex, b: ex + St.landing, y0: y, y1: y, landing: true, floor: i });
      a = ex + St.landing;
      ex = a + 360 - St.landing;
    }
  }
  const segY = (g, u) => g.y0 + ((g.y1 - g.y0) * (u - g.a)) / (g.b - g.a);
  const last = segs[segs.length - 1];
  const lowStart = last.b - ((2.3 / (last.y0 - last.y1)) * (last.b - last.a));   // いちばん下の坂の低い所（床まで埋めた塊）の始まり
  /** 降坑の真ん中から見た向き（度） */
  const phiAt = (s, t) => mod(Math.atan2(t - ct, -(s - cs)) / DEG, 360);
  /** 階段の歩く面の高さ（向き phi の所の全部の周） */
  const stairHeights = (phi) => {
    const out = [];
    for (const g of segs) for (let k = 0; k < 6; k++) { const u = phi + 360 * k; if (u >= g.a - 1e-6 && u <= g.b + 1e-6) out.push(segY(g, u)); }
    return out;
  };

  // ---- 中の空いた所の箱（部屋・扉の厚み・前室） ----
  const rooms = L.rooms.map((r) => ({ ...r, y: F[r.floor], ceil: F[r.floor] + L.ceil }));
  const byId = Object.fromEntries(rooms.map((r) => [r.id, r]));
  const boxes = rooms.map((r) => ({ s0: r.s0, s1: r.s1, t0: r.t0, t1: r.t1, floor: r.y, ceil: r.ceil, room: r }));
  // 扉（部屋どうし）：どちらの辺で接しているかを探す。gaps：その辺の空ける所（部屋ごと・辺ごと）
  const gaps = new Map();   // key `${id}:${edge}` → [[a, b, h]]
  const addGap = (id, edge, a, b, h) => { const k = `${id}:${edge}`; if (!gaps.has(k)) gaps.set(k, []); gaps.get(k).push([a, b, h]); };
  const doorList = [];
  for (const [ia, ib, at, w] of L.doors) {
    const a = byId[ia], b = byId[ib];
    let d = null;
    if (Math.abs(a.t0 - b.t1) < 0.7) d = { axis: 's', lo: b.t1, hi: a.t0, ea: 't0', eb: 't1' };        // b が a の -t の側
    else if (Math.abs(b.t0 - a.t1) < 0.7) d = { axis: 's', lo: a.t1, hi: b.t0, ea: 't1', eb: 't0' };   // b が a の +t の側
    else if (Math.abs(a.s0 - b.s1) < 0.7) d = { axis: 't', lo: b.s1, hi: a.s0, ea: 's0', eb: 's1' };
    else if (Math.abs(b.s0 - a.s1) < 0.7) d = { axis: 't', lo: a.s1, hi: b.s0, ea: 's1', eb: 's0' };
    if (!d) throw new Error(`造獸所の扉 ${ia}-${ib}：部屋が接していない`);
    addGap(ia, d.ea, at - w / 2, at + w / 2, L.doorH);
    addGap(ib, d.eb, at - w / 2, at + w / 2, L.doorH);
    const y = a.y;
    if (d.axis === 's') boxes.push({ s0: at - w / 2, s1: at + w / 2, t0: d.lo - 0.02, t1: d.hi + 0.02, floor: y, ceil: y + L.doorH, door: true });
    else boxes.push({ s0: d.lo - 0.02, s1: d.hi + 0.02, t0: at - w / 2, t1: at + w / 2, floor: y, ceil: y + L.doorH, door: true });
    doorList.push({ a: ia, b: ib, at, w, axis: d.axis, lo: d.lo, hi: d.hi, y });
  }
  // 廊 → 降坑（どの階も 270° の扉。廊の +t の辺を空ける）
  const exitHalf = Math.asin(St.doorW / 2 / W.rOut) / DEG;
  for (const r of rooms) if (r.hall) {
    addGap(r.id, 't1', cs - St.doorW / 2, cs + St.doorW / 2, St.doorH);
    boxes.push({ s0: cs - St.doorW / 2, s1: cs + St.doorW / 2, t0: r.t1 - 0.02, t1: ct - Math.sqrt(W.rOut ** 2 - (St.doorW / 2) ** 2) + 0.05, floor: r.y, ceil: r.y + St.doorH, door: true, shaft: true });
  }
  // 前室（地下壕の通路の扉 → 降坑の 90° の扉）
  const V = L.vest;
  const vest = { s0: V.s0, s1: V.s1, t0: ct + Math.sqrt(W.rOut ** 2 - ((V.s1 - V.s0) / 2) ** 2) - 0.05, t1: -2.4, floor: 0, ceil: V.ceil, vest: true, door: V.door, doorW: V.doorW };   // door・doorW：地下壕の通路の壁の出入り口（返す vest は、この箱）
  boxes.push(vest);
  boxes.push({ s0: V.door - V.doorW / 2, s1: V.door + V.doorW / 2, t0: -2.42, t1: -1.98, floor: 0, ceil: 2.25, door: true });   // 地下壕の通路の壁の厚み

  // ---- 立つ床：{ best }（地下壕の layer が使う） ----
  function layer(s, t, y) {
    let best = -Infinity;
    for (const b of boxes) {
      if (s < b.s0 || s > b.s1 || t < b.t0 || t > b.t1) continue;
      if (y >= b.ceil || y < b.floor - 1.5 || b.floor > y + 0.65) continue;
      if (b.floor > best) best = b.floor;
    }
    const d = Math.hypot(s - cs, t - ct);
    if (d < W.rOut + 0.05 && y > F3 - 1.5 && y < W.top) {
      if (F3 <= y + 0.65 && F3 > best) best = F3;   // 底
      if (d >= W.rIn - 0.08) for (const h of stairHeights(phiAt(s, t))) if (h <= y + 0.65 && h >= y - 3 && h > best) best = h;
    }
    return best;
  }
  /** 中の空いた所か（視線・カメラ） */
  function voidAt(s, t, y, margin = 0) {
    for (const b of boxes) {
      if (s < b.s0 + margin || s > b.s1 - margin || t < b.t0 + margin || t > b.t1 - margin) continue;
      if (y > b.floor - 0.2 + margin && y < b.ceil - margin) return true;
    }
    const d = Math.hypot(s - cs, t - ct);
    return d < W.rOut - margin && y > F3 - 0.2 + margin && y < W.top - margin;
  }
  /** 中にいるか（0 か 1。暗さ・音のこもり） */
  function inside(s, t, y) {
    for (const b of boxes) {
      if (s < b.s0 - 0.3 || s > b.s1 + 0.3 || t < b.t0 - 0.3 || t > b.t1 + 0.3) continue;
      if (y > b.floor - 1 && y < b.ceil + 0.5) return b.vest ? 0.85 : 1;
    }
    const d = Math.hypot(s - cs, t - ct);
    return d < W.rOut + 0.3 && y > F3 - 1 && y < W.top ? 1 : 0;
  }
  /** 今いる所の名前（無ければ null） */
  function nameAt(s, t, y) {
    for (const r of rooms) if (s >= r.s0 && s <= r.s1 && t >= r.t0 && t <= r.t1 && y > r.y - 1 && y < r.ceil) return r.name || L.name;
    if (s >= vest.s0 && s <= vest.s1 && t >= vest.t0 && t <= vest.t1 && y > -1 && y < vest.ceil) return L.name;
    if (Math.hypot(s - cs, t - ct) < W.rOut + 0.3 && y > F3 - 1 && y < W.top) return L.name;
    return null;
  }

  // ---- 壁（厚みのある線分。{ s0, t0, s1, t1, h：厚さの半分, y0, y1, kind }。地下壕の wseg に渡す） ----
  const walls = [];
  const wl = (s0, t0, s1, t1, h, y0, y1, kind) => walls.push({ s0, t0, s1, t1, h, y0, y1, kind });
  const WT = 0.2;   // 部屋の壁の厚さの半分（中の面から 0.2 m 外に線の真ん中）
  /** 辺の空ける所を除いて線を引く */
  const edgeRun = (r, edge) => {
    const along = edge[0] === 't' ? 's' : 't', lo = along === 's' ? r.s0 : r.t0, hi = along === 's' ? r.s1 : r.t1;
    const g = (gaps.get(`${r.id}:${edge}`) || []).slice().sort((p, q) => p[0] - q[0]);
    const runs = [];
    let a = lo - 0.4;
    for (const [g0, g1] of g) { if (g0 > a) runs.push([a, g0]); a = Math.max(a, g1); }
    if (hi + 0.4 > a) runs.push([a, hi + 0.4]);
    return { along, runs, gaps: g };
  };
  for (const r of rooms) {
    for (const edge of ['s0', 's1', 't0', 't1']) {
      const sign = edge[1] === '0' ? -1 : 1, v = r[edge] + sign * WT;
      const { along, runs } = edgeRun(r, edge);
      for (const [a, b] of runs) {
        if (along === 's') wl(a, v, b, v, WT, r.y - 1, r.ceil + 0.2, 'lab');
        else wl(v, a, v, b, WT, r.y - 1, r.ceil + 0.2, 'lab');
      }
    }
  }
  // 前室の両側（降坑の壁の外から地下壕の通路の壁まで）と、地下壕の通路の扉の脇は地下壕の側で引く
  for (const s of [V.s0 - WT, V.s1 + WT]) wl(s, vest.t0 + 0.2, s, -2.2, WT, -1, V.ceil + 0.2, 'lab');
  // 降坑の壁（扉を空ける）：36 の辺 × 高さの帯
  const ringY = (phi) => {
    // その向きで壁の要る高さ（扉の所は除く）：[[y0, y1], ...]
    const cut = [];
    const dIn = (c) => Math.abs(((phi - c) % 360 + 540) % 360 - 180) < exitHalf;
    if (dIn(St.entry)) cut.push([0, St.doorH]);
    if (dIn(St.exit)) for (const y of F) cut.push([y, y + St.doorH]);
    cut.sort((p, q) => p[0] - q[0]);
    const out = [];
    let y = F3 - 1;
    // 扉の下の帯は、扉の床より 0.1 m 下で止める（2026-12-22：床の高さちょうどで止めていたので、床に立つ人が帯に当たり、
    //   どの階も廊から降坑へ出入りできなかった＝利用者の「研究所が入れない入り口が多数ある」）
    for (const [a, b] of cut) { if (a - 0.1 > y) out.push([y, a - 0.1]); y = Math.max(y, b); }
    if (W.top + 0.2 > y) out.push([y, W.top + 0.2]);
    return out;
  };
  const ringSeg = (R, h, from, to, n, yfn, kind) => {
    const span = mod(to - from, 360) || 360, k = Math.max(1, Math.round((span / 360) * n));
    for (let i = 0; i < k; i++) {
      const p0 = from + (span * i) / k, p1 = from + (span * (i + 1)) / k, pm = (p0 + p1) / 2;
      const P = (p) => [cs - Math.cos(p * DEG) * R, ct + Math.sin(p * DEG) * R];
      const [s0, t0] = P(p0), [s1, t1] = P(p1);
      for (const [y0, y1] of yfn(pm)) wl(s0, t0, s1, t1, h, y0, y1, kind);
    }
  };
  // 扉の所は細かく（扉の角度ちょうどで切る）
  ringSeg(W.rOut + W.wall / 2, W.wall / 2, St.entry + exitHalf, St.exit - exitHalf, 18, ringY, 'well');
  ringSeg(W.rOut + W.wall / 2, W.wall / 2, St.exit + exitHalf, St.entry - exitHalf, 18, ringY, 'well');
  ringSeg(W.rOut + W.wall / 2, W.wall / 2, St.entry - exitHalf, St.entry + exitHalf, 3, ringY, 'well');
  ringSeg(W.rOut + W.wall / 2, W.wall / 2, St.exit - exitHalf, St.exit + exitHalf, 3, ringY, 'well');
  // 井の手すり（階段の上の人だけ。底の人は井の中を歩ける）
  ringSeg(W.rIn - 0.04, 0.04, 0, 360, 40, () => [[F3 + 0.7, W.top]], 'rail');
  // 上の踊り場の端（坂へ続かない方）：落ちないように
  {
    const p = segs[0].a, P = (R) => [cs - Math.cos(p * DEG) * R, ct + Math.sin(p * DEG) * R];
    const [s0, t0] = P(W.rIn), [s1, t1] = P(W.rOut + 0.1);
    wl(s0, t0, s1, t1, 0.08, -0.6, 1.5, 'landing');
  }
  // いちばん下の坂の低い所（床まで埋めた塊）：井の側と、低い所の始まりの縦の面（底にいる人だけ）
  ringSeg(W.rIn - 0.04, 0.04, mod(lowStart, 360), mod(last.b, 360) - 4, 12, () => [[F3 - 1, F3 + 0.6]], 'wedge');
  {
    const p = lowStart, P = (R) => [cs - Math.cos(p * DEG) * R, ct + Math.sin(p * DEG) * R];
    const [s0, t0] = P(W.rIn), [s1, t1] = P(W.rOut);
    wl(s0, t0, s1, t1, 0.15, F3 - 1, F3 + 0.6, 'wedge');
  }

  // ---- 水門（飼育管理室の台で開ける。world/lab.js が描き、match-session.js がボタンにつなぐ） ----
  const T = L.tank;
  return {
    ...L, rooms, byId, boxes, doorList, gaps, segs, segY, lowStart, stairHeights, phiAt, exitHalf, vest, walls, edgeRun,
    layer, voidAt, inside, nameAt,
    /** 部屋の中か（s, t の範囲だけ。y は見ない） */
    roomAt: (s, t, floor) => rooms.find((r) => r.floor === floor && s >= r.s0 && s <= r.s1 && t >= r.t0 && t <= r.t1) || null,
    /** 巨槽の中か（水の中。見た目の確かめ用） */
    inTank: (s, t, y) => s > T.s0 && s < T.s1 && t > T.t0 && t < T.t1 && y > T.y0 && y < T.water,
    /** 降坑の階段の、道のり（0〜1）の所：{ s, t, y }（半径は井と壁の真ん中） */
    stairAt(f, R = (W.rIn + W.rOut) / 2) {
      const u = segs[0].a + f * (last.b - segs[0].a);
      let y = 0;
      for (const g of segs) if (u >= g.a && u <= g.b) { y = segY(g, u); break; }
      return { s: cs - Math.cos(u * DEG) * R, t: ct + Math.sin(u * DEG) * R, y, phi: mod(u, 360) };
    },
  };
}
