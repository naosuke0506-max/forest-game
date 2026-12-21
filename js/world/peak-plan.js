// 中嶽の山道の城（2026-12-21。利用者の指示「中心にある山がシンプルすぎて、のっぺりしているので、登る道に建造物を作ったり、城壁など、
//   氷柱のようなトゲが生えている洞窟の天井のような感じで、登る道の下に生やす（少しその下に空間を開けて洞窟感を出す）」）。
//   形・名前・数は Claude の案（docs/DESIGN.md の「中嶽の山道の城」❓）。計算だけ（PlayCanvas に依存しない）。形は world/peak-works.js
//   ・門 3 つ：ふもとの「嶽門」・中ほどの「中門」・頂の村の前の「上門」（両側に塔・上をアーチでつなぐ・上がったままの鉄の格子）
//   ・城壁：棚の道の外の縁に沿う胸壁（崩れた所は通れて、崖から飛び降りられる）。天渠のつなぎ目は空ける
//   ・垂冰の庇（すいひょうのひさし）3 つ：棚の外の縁から岩の板が 5 m ほど張り出し、その下に氷柱のような岩の棘が垂れる。
//     板の下の崖は、縁のすぐ下を深く削って空間を開ける（下の道や盆地から見上げると、洞窟の天井のように見える）
//   ・角樓（かくろう）2 つ：外の縁から張り出した半円の塔（上は棚と同じ高さで歩ける・胸壁）
//   ・石垣：棚の内の崖のふもとに積んだ石（見た目だけ）
//   ・石燈：門のそばの石の灯籠と、角樓の火の鉢（夜は青白い火。render/spirit-fire.js。置くのは peak-works.js）
//   道の位置は world/landform.js の spiralRoad（道のり s m）。s は螺旋の道のふもと（高さ 0）から測る

/** 置き場所（道のり s m）と大きさ。Claude の案 */
export const PEAK = {
  step: 2,   // 道を測る間隔（m）
  tower: { w: 3.0, d: 3.4 },   // 門の塔の幅（道の横の向き）・奥行き（道の向き）
  gates: [
    { id: 'base', name: '嶽門', s: 14, tall: 10, w: 9.4 },   // tall：塔の高さ、w：塔の間の道幅（両側の塔の内の面の間）
    { id: 'mid', name: '中門', s: 300, tall: 8, w: 9 },
    { id: 'top', name: '上門', s: 594, tall: 8.5, w: 8.6 },
  ],
  // 城壁を置く道のりの範囲（外の縁）。門・角樓・庇の所も壁でつなぐ。breach：崩れて通れる所 [s0, s1]
  walls: [[22, 292], [308, 586]],
  breaches: [[66, 74], [126, 132], [214, 222], [276, 284], [392, 400], [458, 466], [560, 566]],
  wall: { h: 1.15, merlon: 0.6, t: 0.7, pitch: 2.2 },   // 胸壁の高さ（棚から）・上の凸の高さ・厚さ・凸の間隔
  overhangs: [
    { id: 1, s0: 150, s1: 178, out: 5.5, notch: 6 },     // out：縁から張り出す長さ、notch：板の下の崖を縁のすぐ下で深く削る m
    { id: 2, s0: 332, s1: 366, out: 6.5, notch: 8 },
    { id: 3, s0: 518, s1: 550, out: 6, notch: 8 },
  ],
  bastions: [{ s: 244, r: 3.6 }, { s: 424, r: 4 }],   // r：半円の半径（上は棚と同じ高さの床・まわりに胸壁）
  retain: [[28, 118], [186, 236], [372, 452], [500, 540]],   // 内の崖のふもとの石垣
  aqueductGap: 12,   // 天渠のつなぎ目の前後は壁を置かない（m）
};

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/**
 * @param {object} land world/landform.js（spiralRoad・spiralAt・peak・heightAt。heightAt はまだ削る前）
 */
export function planPeak(land) {
  if (!land?.spiralRoad || !land.peak) return null;
  const P = land.peak;
  const road = land.spiralRoad(PEAK.step);
  const H0 = (x, z) => land.heightAt(x, z);   // 削る前の地面（この関数の中で carve を使う前に測る）
  // ---- 道の枠：道のり s ごとに 真ん中・外向き u・進む向き t・外と内の縁（真ん中からの横の距離） ----
  const S = road.map(([x, z, y], k) => {
    const D = Math.hypot(x - P.x, z - P.z) || 1, ux = (x - P.x) / D, uz = (z - P.z) / D;
    const nx = road[Math.min(k + 1, road.length - 1)], px = road[Math.max(k - 1, 0)];
    let tx = nx[0] - px[0], tz = nx[1] - px[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    let eo = 6, ei = 10;
    for (let d = 2; d < 20; d += 0.25) if (H0(x + ux * d, z + uz * d) < y - 0.8) { eo = d; break; }
    for (let d = 2; d < 24; d += 0.25) if (H0(x - ux * d, z - uz * d) > y + 0.8) { ei = d; break; }
    return { s: k * PEAK.step, x, z, y, ux, uz, tx, tz, eo, ei };
  });
  const length = (S.length - 1) * PEAK.step;
  // 縁の揺れをならす（地面の網の細かさでがたがたするため）
  const smoothEdge = (key) => { const v = S.map((q) => q[key]); for (let k = 0; k < S.length; k++) { let a = 0, n = 0; for (let j = -3; j <= 3; j++) { const q = v[k + j]; if (q != null) { a += q; n++; } } S[k][key] = a / n; } };
  smoothEdge('eo'); smoothEdge('ei');
  /** 道のり s の枠（間は混ぜる） */
  function at(s) {
    const f = Math.max(0, Math.min(S.length - 1.0001, s / PEAK.step)), k = Math.floor(f), w = f - k, a = S[k], b = S[k + 1];
    const m = (p) => a[p] + (b[p] - a[p]) * w;
    const ux = m('ux'), uz = m('uz'), ul = Math.hypot(ux, uz) || 1, tx = m('tx'), tz = m('tz'), tl = Math.hypot(tx, tz) || 1;
    return { s, x: m('x'), z: m('z'), y: m('y'), ux: ux / ul, uz: uz / ul, tx: tx / tl, tz: tz / tl, eo: m('eo'), ei: m('ei') };
  }
  /** 地図の点 → 近い道の点 { s, lat（外が +）, q }（near m より遠ければ null） */
  const bins = new Map(), BIN = 8, bk = (i, j) => i * 7919 + j;
  S.forEach((q, k) => { const kk = bk(Math.floor(q.x / BIN), Math.floor(q.z / BIN)); if (!bins.has(kk)) bins.set(kk, []); bins.get(kk).push(k); });
  function nearest(x, z, near = 24) {
    const i0 = Math.floor(x / BIN), j0 = Math.floor(z / BIN), R = Math.ceil(near / BIN);
    let best = null, bd = near * near;
    for (let i = i0 - R; i <= i0 + R; i++) for (let j = j0 - R; j <= j0 + R; j++) for (const k of bins.get(bk(i, j)) || []) {
      const q = S[k], d = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    if (best == null) return null;
    // 線分の上で細かく
    let k = best, q = S[k];
    const nb = S[Math.min(k + 1, S.length - 1)], pb = S[Math.max(k - 1, 0)];
    const proj = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1; return clamp01(((x - a.x) * dx + (z - a.z) * dz) / L2); };
    const ta = proj(q, nb), tb = proj(pb, q);
    const da = (q.x + (nb.x - q.x) * ta - x) ** 2 + (q.z + (nb.z - q.z) * ta - z) ** 2, db = (pb.x + (q.x - pb.x) * tb - x) ** 2 + (pb.z + (q.z - pb.z) * tb - z) ** 2;
    const s = da <= db ? (k + ta) * PEAK.step : (k - 1 + tb) * PEAK.step;
    const f = at(s);
    // 同じ所の上と下の道（螺旋の 1 周違い）を取り違えないよう、高さも返す
    return { s, lat: (x - f.x) * f.ux + (z - f.z) * f.uz, along: (x - f.x) * f.tx + (z - f.z) * f.tz, q: f };
  }

  // ---- 天渠のつなぎ目（壁を空ける） ----
  let sAq = -1e9;
  if (land.spiralAt) { const E = land.spiralAt(43); const n = nearest(E.x, E.z, 30); if (n) sAq = n.s; }

  // ---- 城壁の並び（崩れた所・門・天渠を除く） ----
  const gateHalf = 5;   // 門の前後は門の壁でふさぐ
  const inGate = (s) => PEAK.gates.some((g) => Math.abs(s - g.s) < gateHalf);
  const inBreach = (s) => PEAK.breaches.some(([a, b]) => s > a && s < b);
  const nearAq = (s) => Math.abs(s - sAq) < PEAK.aqueductGap;
  const inBastion = (s) => PEAK.bastions.some((b) => Math.abs(s - b.s) < b.r - 0.35);   // 角樓の口（壁を置かない）
  const inOver = (s) => PEAK.overhangs.some((o) => s > o.s0 + 1 && s < o.s1 - 1);     // 庇は自然の岩（胸壁を置かない）
  const wallRuns = [];
  for (const [a, b] of PEAK.walls) {
    let cur = null;
    for (let s = a; s <= b + 1e-6; s += 1) {
      const ok = !inBreach(s) && !nearAq(s) && !inGate(s) && !inBastion(s) && !inOver(s);
      if (ok && !cur) cur = { s0: s, s1: s };
      else if (ok) cur.s1 = s;
      else if (cur) { if (cur.s1 - cur.s0 > 2) wallRuns.push(cur); cur = null; }
    }
    if (cur && cur.s1 - cur.s0 > 2) wallRuns.push(cur);
  }
  const overAt = (s) => PEAK.overhangs.find((o) => s >= o.s0 - 0.01 && s <= o.s1 + 0.01) || null;
  /** 道のり s での、外の縁の線（庇の所は板の先まで張り出す。角樓の所は塔の外の輪） */
  function rimLat(s) {
    const f = at(s), o = overAt(s);
    if (!o) return f.eo;
    const k = Math.sin(Math.PI * clamp01((s - o.s0) / (o.s1 - o.s0)));   // 両端は縁に戻る（弧の形）
    return f.eo + o.out * Math.pow(k, 0.6);
  }

  // ---- 垂冰の庇の下を削る（縁のすぐ下を深く。world/landform.js の heightAt が main.js の setCarve 経由で使う） ----
  function carve(x, z, h) {
    for (const o of PEAK.overhangs) {
      const a = at(o.s0), b = at(o.s1);
      // 大まかな箱で外す
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      if ((x - mx) ** 2 + (z - mz) ** 2 > (Math.hypot(a.x - b.x, a.z - b.z) / 2 + o.out + 14) ** 2) continue;
      const n = nearest(x, z, 30);
      if (!n || n.s < o.s0 - 2 || n.s > o.s1 + 2) continue;
      if (h > n.q.y - 0.3) continue;   // 棚の上（道）は削らない
      const eo = n.q.eo, rim = rimLat(Math.min(o.s1, Math.max(o.s0, n.s)));
      const along = smooth(o.s0 - 2, o.s0 + 4, n.s) * (1 - smooth(o.s1 - 4, o.s1 + 2, n.s));
      // 縁から板の先まで：縁のすぐ下から notch m 深く。板の先の外は前の崖に戻る
      const into = smooth(eo - 0.4, eo + 0.8, n.lat) * (1 - smooth(rim - 0.5, rim + 3.5, n.lat));
      const d = o.notch * along * into;
      if (d > 0.01) return Math.min(h, n.q.y - 0.3 - d * smooth(eo - 0.4, eo + 1.6, n.lat) - (n.lat - eo) * 0.6);
    }
    return h;
  }

  // ---- 木・小物・草を置かない所 ----
  const items = [];   // { s0, s1, lat0, lat1 }：道の枠の中の帯
  for (const g of PEAK.gates) items.push({ s0: g.s - 10, s1: g.s + 10, lat0: -18, lat1: 12 });   // 木の枝が塔に刺さらないよう広めに
  for (const r of wallRuns) items.push({ s0: r.s0 - 1, s1: r.s1 + 1, lat0: 3.5, lat1: 13 });
  for (const b of PEAK.bastions) items.push({ s0: b.s - b.r - 2, s1: b.s + b.r + 2, lat0: 3, lat1: 14 });
  for (const o of PEAK.overhangs) items.push({ s0: o.s0 - 2, s1: o.s1 + 2, lat0: 3, lat1: 20 });
  for (const [a, b] of PEAK.retain) items.push({ s0: a, s1: b, lat0: -16, lat1: -7 });
  const bb = { x0: P.x - P.R0 - 30, x1: P.x + P.R0 + 30, z0: P.z - P.R0 - 30, z1: P.z + P.R0 + 30 };
  function clear(x, z) {
    if (x < bb.x0 || x > bb.x1 || z < bb.z0 || z > bb.z1) return 0;
    const n = nearest(x, z, 22);
    if (!n) return 0;
    for (const it of items) if (n.s >= it.s0 && n.s <= it.s1 && n.lat >= it.lat0 && n.lat <= it.lat1) return 1;
    return 0;
  }

  // ---- 電柱などを立てない所（門の塔・胸壁・角樓。world/roadside.js） ----
  function blockAt(x, z, pad = 1) {
    const n = nearest(x, z, 22);
    if (!n) return false;
    const T = PEAK.tower;
    for (const g of PEAK.gates) if (Math.abs(n.s - g.s) < T.d / 2 + pad && Math.abs(n.lat) > g.w / 2 - pad) return true;
    const eo = n.q.eo;
    if (n.lat > eo - PEAK.wall.t - 0.6 - pad && wallRuns.some((r) => n.s >= r.s0 - pad && n.s <= r.s1 + pad)) return true;
    if (PEAK.bastions.some((b) => Math.abs(n.s - b.s) < b.r + pad) && n.lat > eo - 1.5 - pad) return true;
    return false;
  }

  // ---- 崖の大岩（棚と棚の間の崖に。のっぺりした斜面に岩の肌を出す。props.js の fixed＝前からある岩の模型を使い回す） ----
  function rocks() {
    const out = [];
    let sd = 9157;
    const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
    for (let s = 40; s < length - 30; s += 6 + r() * 6) {
      if (PEAK.overhangs.some((o) => s > o.s0 - 6 && s < o.s1 + 6) || PEAK.bastions.some((b) => Math.abs(s - b.s) < b.r + 6) || inGate(s) || Math.abs(s - sAq) < 14) continue;
      const f = at(s), lat = f.eo + 3 + r() * 9, x = f.x + f.ux * lat, z = f.z + f.uz * lat, g = H0(x, z);
      if (f.y - g < 5) continue;   // 崖が低い所（ふもと）は置かない
      const n = nearest(x, z, 40);
      if (n && Math.abs(n.s - s) > 40 && Math.abs(n.lat) < 13) continue;   // 下の棚の道の近く
      out.push({ id: 'rock_large', x, z, scale: 2.6 + r() * 3.4, yaw: r() * 360, pitch: (r() - 0.5) * 70, roll: (r() - 0.5) * 40, sink: 0.35, r: 0, vi: Math.floor(r() * 8) });
    }
    // 角樓の根元の岩（塔が崖に据わって見えるように。岩が無いと、崖に吊るした籠に見えた）
    for (const b of PEAK.bastions) {
      const f = at(b.s), cl = f.eo - 0.6;
      for (const th of [-0.8, -0.05, 0.7]) {
        const rr = b.r + 1.6 + r() * 1.2, dx = f.ux * Math.cos(th) + f.tx * Math.sin(th), dz = f.uz * Math.cos(th) + f.tz * Math.sin(th);
        const x = f.x + f.ux * cl + dx * rr, z = f.z + f.uz * cl + dz * rr, g = H0(x, z);
        if (f.y - g < 4) continue;
        const n = nearest(x, z, 40);
        if (n && Math.abs(n.s - b.s) > 40 && Math.abs(n.lat) < 13) continue;
        out.push({ id: 'rock_large', x, z, scale: 3.2 + r() * 2.2, yaw: r() * 360, pitch: (r() - 0.5) * 50, roll: (r() - 0.5) * 30, sink: 0.45, r: 0, vi: Math.floor(r() * 8) });
      }
    }
    // 崖に下りる門の塔の根元の岩
    for (const g of PEAK.gates) for (const ds of [-1.8, 1.8]) {
      const f = at(g.s + ds), lat = g.w / 2 + PEAK.tower.w + 1.8 + r() * 1.2, x = f.x + f.ux * lat, z = f.z + f.uz * lat, h = H0(x, z);
      if (f.y - h < 5) continue;
      out.push({ id: 'rock_large', x, z, scale: 3 + r() * 2, yaw: r() * 360, pitch: (r() - 0.5) * 50, roll: (r() - 0.5) * 30, sink: 0.45, r: 0, vi: Math.floor(r() * 8) });
    }
    return out;
  }

  return { PEAK, S, length, at, nearest, rimLat, overAt, wallRuns, sAq, carve, clear, blockAt, inGate, inBreach, rocks };
}
