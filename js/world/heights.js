// 三階の形（2026-12-19）：天渠（てんきょ。森の上を渡る古い石の水道橋）・望樓（ぼうろう。中に螺旋階段のある塔）3 つ・
//   崩れた所の懸橋（けんきょう。吊り橋）と、川に落ちた石。配置は world/heights-plan.js。形・数は Claude の案（docs/DESIGN.md の「三階：天渠と望樓」）
//   ・村と同じ入れ物（B）に貯める＝描画命令は増えない（石・石畳・木・布の質感。質感の画像も村と同じ物）
//   ・歩ける面は world/floors.js（天渠の上・塔の階段と踊り場・塔の上の間・吊り橋）
//   ・当たり判定は world/obstacles.js（柱と塔の壁。天渠の上の欄干・吊り橋の綱は air＝地面の場所を取らない・下を飛ぶ矢を止めない）
//   ・視線は game/sight.js（bot の目・三人称のカメラ・太陽のさえぎり）
// 天渠の立面（下から）：下の段（大きいアーチと太い柱。幅 4.8 m）→ 段の間の帯（張り出し）→ 上の段（小さいアーチ。幅 4.2 m）→ 上の帯 → 歩く面（石畳）と欄干
import { box, obox, prism, v3 } from './build-kit.js';
import { createRandom } from '../core/random.js';

const STONE = [0.8, 0.8, 0.77];    // 古い石（少し冷たい灰）
const MOSS = [0.6, 0.68, 0.52];    // 足もとの苔
const SLIT = [0.05, 0.05, 0.06];   // 矢狭間の奥
const ROPE = [0.4, 0.31, 0.2];     // 吊り橋の綱
const mod = (a, n) => ((a % n) + n) % n;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/**
 * @param {object} B 村の入れ物（build-kit.js の builder）
 * @param {{ hp: object, terrain: object, obstacles: object, floors: object, sight?: object, seed: number }} ctx hp：world/heights-plan.js の planHeights の結果
 */
export function buildHeights(B, { hp, terrain, obstacles, floors, sight = null, seed = 1 }) {
  const T = hp.T, H = terrain.heightAt, rnd = createRandom(seed + 919);
  const Y = T.deckY, YAW = hp.yaw;
  const U = [hp.u[0], 0, hp.u[1]], R = [hp.r[0], 0, hp.r[1]], UP = [0, 1, 0];
  /** 天渠に沿った距離 s・横 lat・高さ y の点 */
  const P = (s, lat, y) => { const [x, z] = hp.at(s, lat); return [x, y, z]; };
  const footprints = [];
  const stat = { circles: 0, floors: 0, sight: 0 };
  const solid = (x, z, r, range) => { stat.circles++; return obstacles.add(x, z, r, true, range); };
  const addFloor = (o) => { stat.floors++; floors.addFloor(o); };
  const addRamp = (o) => { stat.floors++; floors.addRamp(o); };
  const sbox = (...a) => { if (sight) { stat.sight++; sight.addYawBox(...a); } };
  /** 色：足もと（地面 g から 5 m）は苔の色、上へ行くほど石の色 */
  const tint = (y, g) => { const t = clamp01((y - g) / 5); return [MOSS[0] + (STONE[0] - MOSS[0]) * t, MOSS[1] + (STONE[1] - MOSS[1]) * t, MOSS[2] + (STONE[2] - MOSS[2]) * t]; };
  /** 明るさ：地面の近くと、低い所ほど暗い（谷の底の湿った石） */
  const dk = (y, g) => (0.6 + 0.4 * clamp01((y - g) / 7)) * (0.82 + 0.18 * clamp01((y + 6) / 30));
  /** 天渠の幅 W の地面の一番低い所（s の所） */
  const gAt = (s, W = T.tier2) => Math.min(H(...hp.at(s, 0)), H(...hp.at(s, W / 2)), H(...hp.at(s, -W / 2)));
  /** 天渠の向きの箱：s0〜s1、横の幅 w、高さ y0〜y1 */
  const runBox = (s0, s1, w, y0, y1, opt = {}) => {
    const [cx, cz] = hp.at((s0 + s1) / 2, opt.lat || 0);
    const g = opt.g ?? Math.min(gAt(s0), gAt(s1));
    box(B, opt.surf || 'stone', cx, y0, cz, w, s1 - s0, y1 - y0, YAW, { top: opt.top ?? true, bottom: opt.bottom ?? false, shade: tint((y0 + y1) / 2, g), grad: [dk(y0, g), dk(y1, g)], skip: opt.skip || '' });
    if (opt.see !== false) sbox(cx, y0, cz, w, s1 - s0, y1 - y0, YAW);
  };

  // ================= 1. 天渠のアーチ =================
  /**
   * アーチ 1 つ分の壁（a〜b の間の半円のアーチの上から、top まで）。表と裏の面と、アーチの内側（下を向いた面）。
   * sa〜sb：描く所（崩れた所は一部だけ）。closeA・closeB：崩れた口の断面を閉じる。D：幅
   */
  function archBay({ a, b, crown, top, D, sa = a, sb = b, N = 12, closeA = false, closeB = false }) {
    const cx = (a + b) / 2, r = (b - a) / 2, ys = crown - r;
    const arcY = (s) => ys + Math.sqrt(Math.max(0, r * r - (s - cx) * (s - cx)));
    const cuts = [sa];
    for (let i = 1; i < N; i++) { const s = cx - r * Math.cos((Math.PI * i) / N); if (s > sa + 0.05 && s < sb - 0.05) cuts.push(s); }
    cuts.push(sb);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const s0 = cuts[i], s1 = cuts[i + 1], y0 = arcY(s0), y1 = arcY(s1);
      const g0 = gAt(s0, D), g1 = gAt(s1, D);
      if (g0 > top + 0.3 && g1 > top + 0.3) continue;   // 地面に埋まっている所は描かない
      const g = Math.min(g0, g1), sh = tint((y0 + top) / 2, g);
      const vm = [dk(y0, g), dk(y1, g), dk(top, g), dk(top, g)];
      B.quad('stone', P(s0, D / 2, y0), P(s1, D / 2, y1), P(s1, D / 2, top), P(s0, D / 2, top), R, sh, vm);
      B.quad('stone', P(s1, -D / 2, y1), P(s0, -D / 2, y0), P(s0, -D / 2, top), P(s1, -D / 2, top), v3.mul(R, -1), sh, [vm[1], vm[0], vm[3], vm[2]]);
      const sm = (s0 + s1) / 2, ym = (y0 + y1) / 2;
      const n = v3.norm(v3.add(v3.mul(U, cx - sm), v3.mul(UP, ys - ym)));
      B.quad('stone', P(s0, -D / 2, y0), P(s1, -D / 2, y1), P(s1, D / 2, y1), P(s0, D / 2, y0), n, tint(ym, g), [vm[0] * 0.8, vm[1] * 0.8, vm[1] * 0.8, vm[0] * 0.8]);
    }
    const close = (s, sg) => { const y = arcY(s), g = gAt(s, D); B.quad('stone', P(s, -D / 2, y), P(s, D / 2, y), P(s, D / 2, top), P(s, -D / 2, top), v3.mul(U, sg), tint((y + top) / 2, g), [dk(y, g), dk(y, g), dk(top, g), dk(top, g)]); };
    if (closeA) close(sa, -1);
    if (closeB) close(sb, 1);
    // 視線：アーチの頂から上の帯までと、両肩（アーチの外側の 4 分の 1 ずつ）
    if (sight) {
      const yc = ys + r, q = r * 0.5;
      if (top > yc && sb - sa > 0.4) { const s0 = Math.max(sa, a), s1 = Math.min(sb, b), [x, z] = hp.at((s0 + s1) / 2); sbox(x, yc, z, D, s1 - s0, top - yc, YAW); }
      for (const [p0, p1] of [[a, a + q], [b - q, b]]) {
        const s0 = Math.max(p0, sa), s1 = Math.min(p1, sb);
        if (s1 - s0 > 0.2) { const y = arcY(p0 === a ? a + q : b - q); if (top > y) { const [x, z] = hp.at((s0 + s1) / 2); sbox(x, y, z, D, s1 - s0, top - y, YAW); } }
      }
    }
    return { arcY, ys, r };
  }
  const PW = T.pierW, P1 = T.pier1W;
  const [bandY, bandW] = T.band, [t1Y, t1W] = T.tier1, [cY, cW] = T.course, t2W = T.tier2;
  const crown2 = cY - 0.5, crown1 = bandY - 0.4;
  const [gapA, gapB] = T.gap;
  const els = hp.els;
  // 天渠の上を歩ける所（塔の壁〜塔の壁、塔の壁〜崩れた口）
  const decks = [];
  // 柱の足もとの当たり判定のための、立面の記録（s ごとに、下の段と上の段のアーチの内側の高さ）
  const openings = [];   // { a, b, top, arcY, tier }
  const pierSpans = [];  // [s0, s1]（柱。人が通れない）

  /** 立てた柱（下の段）：s、太さ w、上の高さ top */
  function pier(s, w, top, jag = null) {
    const g = Math.min(gAt(s - w / 2), gAt(s + w / 2), gAt(s)) - 0.6;
    const [x, z] = hp.at(s);
    box(B, 'stone', x, g, z, t2W, w, top - g, YAW, { top: !!jag, shade: tint((g + top) / 2, g + 0.6), grad: [dk(g, g + 0.6), dk(top, g + 0.6)] });
    sbox(x, g, z, t2W, w, top - g, YAW);
    pierSpans.push([s - w / 2, s + w / 2]);
    if (jag) {   // 折れた柱の上：高さの違う石の塊
      for (const [ds, dl, dh, sz] of jag) {
        const [jx, jz] = hp.at(s + ds, dl);
        box(B, 'stone', jx, top - 0.2, jz, sz[0], sz[1], dh + 0.2, YAW + (rnd.next() - 0.5) * 14, { shade: tint(top, g), grad: [dk(top, g), dk(top + dh, g)] });
      }
    }
    return g;
  }

  // 柱と塔の壁の間のアーチを、端から順に作る
  for (let k = 0; k + 1 < els.length; k++) {
    const e = els[k], f = els[k + 1];
    if (e.kind === 'face' && f.kind === 'face') continue;   // 中望樓の中
    const a = e.kind === 'face' || e.kind === 'abut' ? e.s : e.s + PW / 2;   // abut：天渠の端（地面に着く所）
    const b = f.kind === 'face' || f.kind === 'abut' ? f.s : f.s - PW / 2;
    const broken = e.kind === 'stump' || f.kind === 'stump';
    if (!broken) {
      // 下の段：大きいアーチ
      const A2 = archBay({ a, b, crown: crown2, top: cY, D: t2W, N: 14 });
      openings.push({ a, b, arcY: A2.arcY, tier: 2 });
      // 上の段：小さいアーチ 2 つと、間の細い柱
      const m = (a + b) / 2;
      const A1 = archBay({ a, b: m - P1 / 2, crown: crown1, top: bandY, D: t1W, N: 8 });
      const A1b = archBay({ a: m + P1 / 2, b, crown: crown1, top: bandY, D: t1W, N: 8 });
      openings.push({ a, b: m - P1 / 2, arcY: A1.arcY, tier: 1 }, { a: m + P1 / 2, b, arcY: A1b.arcY, tier: 1 });
      runBox(m - P1 / 2, m + P1 / 2, t1W, t1Y, bandY, { top: false });
    } else if (f.kind === 'stump') {
      // 西の崩れた口：柱から少しだけアーチが残る
      const A2 = archBay({ a, b, crown: crown2, top: cY, D: t2W, N: 14, sb: a + 2.1, closeB: true });
      openings.push({ a, b: a + 2.1, arcY: A2.arcY, tier: 2 });
      const m = (a + b) / 2;
      archBay({ a, b: m - P1 / 2, crown: crown1, top: bandY, D: t1W, N: 8, sb: gapA, closeB: true });
    } else {
      // 東の崩れた口
      const A2 = archBay({ a, b, crown: crown2, top: cY, D: t2W, N: 14, sa: b - 1.7, closeA: true });
      openings.push({ a: b - 1.7, b, arcY: A2.arcY, tier: 2 });
      const m = (a + b) / 2;
      if (gapB < b - 0.05) archBay({ a: m + P1 / 2, b, crown: crown1, top: bandY, D: t1W, N: 8, sa: gapB, closeA: true });   // 塔の壁まで崩れていれば、上の段は残らない
    }
  }
  // 柱（下の段は太く、上の段は細く）。折れた柱は低く、上が崩れている
  for (const e of els) {
    if (e.kind === 'pier') {
      pier(e.s, PW, cY);
      runBox(e.s - PW / 2, e.s + PW / 2, t1W, t1Y, bandY, { top: false });
    } else if (e.kind === 'stump') {
      const top = gAt(e.s) + 12.5;
      { const [x, z] = hp.at(e.s); footprints.push({ type: 'circle', x, z, r: 1.6 }); }
      pier(e.s, PW, top, [[-0.5, -1.2, 1.4, [1.6, 1.2]], [0.4, 0.9, 2.3, [1.3, 1.4]], [0.1, 0.0, 0.7, [2.0, 1.8]]]);
    }
  }

  // 段の間の帯・上の帯・歩く面・欄干（歩ける所ごと）
  const segs = hp.decks;   // 歩ける区切り { s0, s1, a, b }（a・b は端の形：tower 塔の壁・broken 崩れた口・abut 地面に着く端）
  const [walkHalf, [parW, parH]] = [T.walkHalf, T.parapet];
  for (const g of segs) {
    // 崩れた口の帯は、少し短く・ぎざぎざに
    const cs0 = g.a === 'broken' ? g.s0 + 0.5 : g.s0, cs1 = g.b === 'broken' ? g.s1 - 1.0 : g.s1;
    runBox(cs0, cs1, cW, cY, t1Y, { bottom: true });
    const bs0 = g.a === 'broken' ? g.s0 + 0.1 : g.s0, bs1 = g.b === 'broken' ? g.s1 - 0.1 : g.s1;
    runBox(bs0, bs1, bandW, bandY, Y, { bottom: true, top: false });
    // 歩く面（石畳）・欄干・欄干の外の縁
    const ext = 0.75;   // 塔の戸口の厚さの分、床を塔の中へ延ばす（地面に着く端は、地面へ 0.6 m 延ばす）
    const w0 = g.s0 - (g.a === 'tower' ? ext : g.a === 'abut' ? 0.6 : 0), w1 = g.s1 + (g.b === 'tower' ? ext : g.b === 'abut' ? 0.6 : 0);
    B.quad('cobble', P(bs0, -walkHalf, Y), P(bs1, -walkHalf, Y), P(bs1, walkHalf, Y), P(bs0, walkHalf, Y), UP, 0.82);
    for (const sg of [1, -1]) {
      const l0 = sg * walkHalf, l1 = sg * (walkHalf + parW), l2 = sg * bandW / 2;
      // 欄干：崩れた口の手前で、片方は折れて短い
      const p0 = g.a === 'broken' ? bs0 + (sg > 0 ? 0.3 : 1.4) : bs0, p1 = g.b === 'broken' ? bs1 - (sg > 0 ? 1.6 : 0.4) : bs1;
      runBox(p0, p1, parW, Y, Y + parH, { lat: (l0 + l1) / 2, g: Y - 6 });
      B.quad('stone', P(bs0, l1, Y), P(bs1, l1, Y), P(bs1, l2, Y), P(bs0, l2, Y), UP, tint(Y, Y - 6));
      for (let s = p0 + 0.2; s <= p1 - 0.2 + 1e-6; s += 0.45) { const [x, z] = hp.at(s, sg * (walkHalf + 0.28)); solid(x, z, 0.3, { y0: Y - 1, y1: Y + 3, air: true }); }
    }
    // 床：10 m ほどずつ（floors.js の升目に収まるように）
    const n = Math.max(1, Math.ceil((w1 - w0) / 10));
    for (let i = 0; i < n; i++) {
      const a = w0 + ((w1 - w0) * i) / n, b = w0 + ((w1 - w0) * (i + 1)) / n, [x, z] = hp.at((a + b) / 2);
      addFloor({ cx: x, cz: z, yaw: YAW, hw: walkHalf, hd: (b - a) / 2 + 0.02, y: Y });
    }
    decks.push({ s0: w0, s1: w1 });
    footprints.push({ type: 'stone', pts: [hp.at(cs0), hp.at(cs1)], w: cW });
  }

  // 崩れた口：歩く面の端に残った石の塊（吊り橋の脇。落ちないように当たり判定）と、吊り橋の柱
  const brokenEnd = (s, sg) => {   // sg：崩れた方の向き（+1 は東へ崩れている）
    for (const side of [1, -1]) {
      for (let k = 0; k < 2; k++) {
        const sz = 0.55 + rnd.next() * 0.35, ls = side * (T.bridge.half + 0.35 + k * 0.42 + rnd.next() * 0.1), ss = s - sg * (0.3 + rnd.next() * 0.9);
        const [x, z] = hp.at(ss, ls);
        const a = v3.norm([rnd.next() - 0.5, 0.25, rnd.next() - 0.5]), b0 = v3.norm(v3.cross(a, [0, 1, 0.2])), n = v3.cross(a, b0);
        obox(B, 'stone', [x, Y + sz * 0.35, z], a, b0, n, sz * 1.3, sz, sz * 0.9, tint(Y, Y - 6));
        solid(x, z, 0.38, { y0: Y - 1, y1: Y + 3, air: true });
      }
      // 吊り橋の脇から落ちないように：歩く面の端に、吊り橋の綱から欄干まで当たり判定を並べる
      for (let l = T.bridge.half + 0.2; l <= walkHalf + 0.3; l += 0.25) { const [bx, bz] = hp.at(s - sg * 0.12, side * l); solid(bx, bz, 0.24, { y0: Y - 1, y1: Y + 3, air: true }); }
      const [px, pz] = hp.at(s - sg * 0.25, side * (T.bridge.half + 0.12));
      box(B, 'wood', px, Y - 0.1, pz, 0.22, 0.22, 1.55, YAW + 3 * side, { shade: 0.7 });
      solid(px, pz, 0.16, { y0: Y - 1, y1: Y + 3, air: true });
    }
    // 断面の下の、ぶら下がった石
    for (let k = 0; k < 4; k++) {
      const [x, z] = hp.at(s + sg * (0.1 + rnd.next() * 0.4), (rnd.next() - 0.5) * bandW * 0.9);
      const sz = 0.5 + rnd.next() * 0.6;
      box(B, 'stone', x, bandY - sz * (0.5 + rnd.next()), z, sz, sz * 0.8, sz * 1.3, YAW + (rnd.next() - 0.5) * 30, { shade: tint(bandY, Y - 8), bottom: true });
    }
  };
  brokenEnd(gapA, 1);
  const bridgeToTower = els.some((e) => e.kind === 'face' && Math.abs(e.s - gapB) < 0.05);   // 吊り橋が塔の戸口へ渡る（2026-12-19 の置き直しから）
  if (!bridgeToTower) brokenEnd(gapB, -1);
  else { const [x, z] = hp.at(gapB + T.tower.wall / 2); addFloor({ cx: x, cz: z, yaw: YAW, hw: T.bridge.half + 0.2, hd: T.tower.wall / 2 + 0.05, y: Y }); }   // 塔の壁の厚さの分の床

  // ================= 2. 懸橋（吊り橋） =================
  {
    const { half: bh, sag } = T.bridge, Lb = gapB - gapA;
    const yAt = (t) => Y - sag * 4 * t * (1 - t);
    const N = 12;
    for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N, [x, z] = hp.at(gapA + (Lb * (t0 + t1)) / 2);
      addRamp({ cx: x, cz: z, yaw: YAW, hw: bh, hd: Lb / N / 2 + 0.03, y0: yAt(t0), y1: yAt(t1) });
    }
    // 板（たるみに沿って傾ける）
    for (let s = 0.15; s < Lb - 0.1; s += 0.31) {
      const t = s / Lb, y = yAt(t), dy = -sag * 4 * (1 - 2 * t) / Lb;
      const tan = v3.norm(v3.add(U, v3.mul(UP, dy))), n = v3.norm(v3.cross(R, tan));
      const [x, z] = hp.at(gapA + s, (rnd.next() - 0.5) * 0.06);
      obox(B, 'wood', [x, y - 0.035, z], R, tan, n, bh * 2 + 0.12, 0.25, 0.06, 0.55 + rnd.next() * 0.35);
    }
    // 綱：手すりの綱と、板の下の綱（両側）。縦の細い綱でつなぐ
    const rope = (pts, rad) => { for (let i = 0; i + 1 < pts.length; i++) { const d = v3.sub(pts[i + 1], pts[i]), l = Math.hypot(...d); prism(B, 'cloth', v3.mul(v3.add(pts[i], pts[i + 1]), 0.5), v3.mul(d, 1 / l), l + 0.02, rad, 4, ROPE, { caps: false }); } };
    for (const side of [1, -1]) {
      const lat = side * (bh + 0.1), hand = [], foot = [];
      for (let i = 0; i <= 16; i++) { const t = i / 16; hand.push(P(gapA - 0.25 + (Lb + 0.5) * t, lat, yAt(t) + 1.05 + 0.15 * Math.sin(Math.PI * t))); foot.push(P(gapA + Lb * t, lat, yAt(t) - 0.05)); }
      rope(hand, 0.03); rope(foot, 0.035);
      for (let s = 0.9; s < Lb - 0.5; s += 0.95) { const t = s / Lb; rope([P(gapA + s, lat, yAt(t) - 0.05), P(gapA + s, lat, yAt(t) + 1.05 + 0.15 * Math.sin(Math.PI * t))], 0.014); }
      // 落ちないように：綱の所に当たり判定（その所の高さだけ）
      for (let s = 0.1; s <= Lb - 0.1; s += 0.35) { const t = s / Lb, [x, z] = hp.at(gapA + s, side * (bh + 0.22)); solid(x, z, 0.2, { y0: yAt(t) - 1, y1: yAt(t) + 3, air: true }); }
    }
    const [mx, mz] = hp.at((gapA + gapB) / 2);
    footprints.push({ type: 'bridge', x: mx, z: mz, w: bh * 2 + 0.2, d: Lb, yaw: YAW });
  }

  // ================= 3. 川に落ちた石（崩れた天渠のかけら） =================
  {
    const stumpS = els.find((e) => e.kind === 'stump')?.s ?? (gapA + gapB) / 2;
    for (let k = 0; k < 20; k++) {
      const s = gapA - 2 + rnd.next() * (gapB - gapA + 4), lat = (rnd.next() - 0.5) * 18;
      if (Math.abs(s - stumpS) < 2.2 && Math.abs(lat) < 3.5) continue;
      const big = k < 4, sz = big ? 2.4 + rnd.next() * 1.2 : 0.8 + rnd.next() * 1.5;
      const [x, z] = hp.at(s, lat), g = H(x, z);
      const a = v3.norm([rnd.next() - 0.5, (rnd.next() - 0.5) * 0.6, rnd.next() - 0.5]), b0 = v3.norm(v3.cross(a, v3.norm([rnd.next() - 0.5, 1, rnd.next() - 0.5]))), n = v3.cross(a, b0);
      const dims = big ? [sz * 1.5, sz * 0.7, sz * 0.6] : [sz, sz * 0.8, sz * 0.7];
      obox(B, 'stone', [x, g + dims[2] * 0.2, z], a, b0, n, dims[0], dims[1], dims[2], tint(g + 0.5, g + 1.5));
      if (sz > 1.0) solid(x, z, Math.min(dims[0], dims[1]) * 0.45, { y0: g - 2.5, y1: g + dims[2] + 1 });   // 上の吊り橋の人には当てない
      if (sz > 1.4) sight?.addCyl(x, z, Math.min(dims[0], dims[1]) * 0.4, g - 0.5, g + dims[2] * 0.6);
    }
  }

  // ================= 4. 天渠の下の当たり判定 =================
  //   柱と、アーチの内側が低すぎる所（西望樓の近くは地面が高く、アーチが半分埋まっている）は通れない。
  //   人が下をくぐれるのは、アーチの内側が足もとより 2.1 m 以上高い所だけ
  {
    const inPier = (s) => pierSpans.some(([a, b]) => s > a - 0.05 && s < b + 0.05);
    const soffit = (s, tier) => { for (const o of openings) if (o.tier === tier && s >= o.a && s <= o.b) return o.arcY(s); return null; };
    const [s0, s1] = [els[0].s, els[els.length - 1].s];
    // 崩れた所（折れた柱の両隣の柱の間）：上に残ったアーチは高いので、下は通れる（折れた柱だけ通れない）
    const si = els.findIndex((e) => e.kind === 'stump');
    const fallA = si > 0 ? els[si - 1].s + PW / 2 : Infinity, fallB = si > 0 ? els[si + 1].s - PW / 2 : -Infinity;
    const stumpTop = si > 0 ? gAt(els[si].s) + 12.5 + 2.5 : 0;
    // 塔の中（同じ塔の壁 2 つの間）
    const spans = [];
    for (const e of els) if (e.kind === 'face') { const q = spans.find((o) => o.t === e.tower); if (q) q.b = e.s; else spans.push({ t: e.tower, a: e.s, b: e.s }); }
    const insideTower = (s) => spans.some((o) => s > o.a && s < o.b);
    for (let s = s0 + 0.2; s < s1; s += 0.8) {
      if (insideTower(s)) continue;
      if (s > fallA && s < fallB && !inPier(s)) continue;
      const g = gAt(s);
      let open = false;
      if (!inPier(s)) {
        const a2 = soffit(s, 2), a1 = soffit(s, 1);
        if (a2 !== null && g + 2.1 < a2) open = true;
        else if (g > cY + 0.2 && a1 !== null && g + 2.1 < a1) open = true;   // 下の段が埋まっていて、上の段のアーチの下に立つ所
      }
      if (open) continue;
      const y1 = s > fallA && s < fallB ? stumpTop : Y - 2;   // 折れた柱は低い（上の吊り橋の人には当てない）
      for (const lat of [-1.8, -0.6, 0.6, 1.8]) { const [x, z] = hp.at(s, lat); solid(x, z, 0.75, { y0: g - 2.5, y1 }); }
    }
  }

  // ================= 5. 望樓（塔）=================
  const Tt = T.tower, Ho = Tt.half, Tw = Tt.wall, Hi = Ho - Tw, Hc = Tt.core, cw = Hi - Hc, hc = (Hi + Hc) / 2;
  const K = [[hc, hc], [-hc, hc], [-hc, -hc], [hc, -hc]];          // 踊り場（塔の四隅）。塔の中の座標（lx＝右（北）, lz＝前（東））
  const SIDE_FACE = ['pz', 'nx', 'nz', 'px'];                       // 踊り場 i と i+1 の間の辺の、外の壁
  const FACE = {
    pz: { n: [0, 1], t: [1, 0], c: [0, Ho - Tw / 2], span: Ho }, nz: { n: [0, -1], t: [1, 0], c: [0, -(Ho - Tw / 2)], span: Ho },
    px: { n: [1, 0], t: [0, 1], c: [Ho - Tw / 2, 0], span: Hi }, nx: { n: [-1, 0], t: [0, 1], c: [-(Ho - Tw / 2), 0], span: Hi },
  };
  const stairs = [];
  for (const tw of hp.towers) {
    const TY = tw.top ?? Y;   // 上の間の床の高さ（中望樓は天渠の高さ。見張りの塔は地面から 24 m）
    const L = (lx, y, lz) => [tw.x + R[0] * lx + U[0] * lz, y, tw.z + R[2] * lx + U[2] * lz];
    const LD = (lx, lz) => v3.norm([R[0] * lx + U[0] * lz, 0, R[2] * lx + U[2] * lz]);
    const yawOf = (lx, lz) => { const d = LD(lx, lz); return (Math.atan2(d[0], d[2]) * 180) / Math.PI; };
    // 床の高さ：塔の中の地面の一番高い所の少し上。壁の下：まわりの地面の一番低い所より下
    let gMax = -Infinity, gMin = Infinity;
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
      const lx = (i / 5) * (Ho + 0.6), lz = (j / 5) * (Ho + 0.6), p = L(lx, 0, lz), g = H(p[0], p[2]);
      gMin = Math.min(gMin, g);
      if (Math.abs(lx) <= Hi && Math.abs(lz) <= Hi) gMax = Math.max(gMax, g);
    }
    const y0 = gMax + 0.12, yb = gMin - 0.8, yTop = TY + Tt.top, gRef = gMin + 0.8;
    // ---- 螺旋階段の段取り：上の間（天渠の高さ）に着く最後の段は北か南の辺（東西の壁には天渠への戸口がある）。
    //   地面の戸口は、外の地面が床に近い面（坂の上の側）を選ぶ。同じくらいなら好み（tw.prefer）
    const gOutOf = (fn) => { const F = FACE[fn], q = L(F.n[0] * (Ho + 1.5), 0, F.n[1] * (Ho + 1.5)); return H(q[0], q[2]); };
    const Rise = TY - y0, n0 = Math.ceil(Rise / 2.25);
    let best = null;
    for (const n of [n0, n0 + 1]) {
      const rise = Rise / n;
      if (rise < 1.3 || rise > 2.36) continue;
      for (const [d, last] of [[1, 3], [1, 1], [-1, 3], [-1, 1]]) {
        const cK = d > 0 ? (last + 1) % 4 : last;
        const c0 = mod(cK - n * d, 4), doorSide = d > 0 ? mod(c0 - 1, 4) : c0, face = SIDE_FACE[doorSide];
        const rank = tw.prefer.indexOf(face);
        if (rank < 0) continue;
        const drop = y0 - gOutOf(face);
        const score = rank + 2 * Math.max(0, drop - 0.3) + (drop < -0.3 ? 100 : 0) + (n === n0 ? 0 : 0.3);
        if (!best || score < best.score) best = { score, n, rise, d, c0, face };
      }
    }
    const { n, rise, d, c0, face: doorFace } = best;
    const corner = (j) => mod(c0 + j * d, 4);
    const sideOf = (j) => (d > 0 ? corner(j) : corner(j + 1));   // j 番目の段の辺
    // 道順（塔の外の戸口の前 → 螺旋階段 → 上の間 → 天渠への戸口の外）：試験と、いつか bot が登る時に使う
    const sideCenter0 = (i) => [(K[i][0] + K[(i + 1) % 4][0]) / 2, (K[i][1] + K[(i + 1) % 4][1]) / 2];
    const WP = (lx, lz) => { const p = L(lx, 0, lz); return [p[0], p[2]]; };
    const Fd = FACE[doorFace], route = [WP(Fd.n[0] * (Ho + 2.2), Fd.n[1] * (Ho + 2.2)), WP(Fd.n[0] * (Ho - Tw / 2), Fd.n[1] * (Ho - Tw / 2)), WP(...sideCenter0(SIDE_FACE.indexOf(doorFace))), WP(...K[corner(0)])];
    for (let j = 0; j < n; j++) route.push(WP(...sideCenter0(sideOf(j))), WP(...K[corner(j + 1)]));
    const exits = Object.fromEntries(tw.deck.map((f) => [f, [WP(FACE[f].n[0] * (Hi - 0.6), FACE[f].n[1] * (Hi - 0.6)), WP(FACE[f].n[0] * (Ho + 1.5), FACE[f].n[1] * (Ho + 1.5))]]));
    stairs.push({ name: tw.name, n, rise: +rise.toFixed(2), door: doorFace, y0: +y0.toFixed(2), route, exits });

    // ---- 外の壁（戸口・天渠への戸口の穴を開ける）
    const holes = { pz: [], nz: [], px: [], nx: [] };
    holes[doorFace].push({ t0: -0.9, t1: 0.9, y0, y1: y0 + 2.7, kind: 'door' });
    for (const f of tw.deck) holes[f].push({ t0: -1.1, t1: 1.1, y0: TY, y1: TY + 3.0, kind: 'deck' });
    // 見張りの塔：上の間の四方に窓（人は通れない。矢・奇跡は通る）
    if (tw.windows) for (const fn of Object.keys(FACE)) holes[fn].push({ t0: -1.1, t1: 1.1, y0: TY + 0.9, y1: TY + 2.6, kind: 'window' });
    if (sight) sight.beginGroup([tw.x, (yb + TY + Tt.top + Tt.spire) / 2, tw.z], R, UP, U, Ho * 2 + 1, TY + Tt.top + Tt.spire - yb + 1, Ho * 2 + 1);
    for (const [fn, F] of Object.entries(FACE)) {
      // 穴で区切った縦の帯ごとに、穴の無い高さの所を箱にする
      const ts = [-F.span, F.span];
      for (const h of holes[fn]) ts.push(h.t0, h.t1);
      ts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < ts.length; i++) {
        const ta = ts[i], tb = ts[i + 1];
        if (tb - ta < 1e-3) continue;
        const cover = holes[fn].filter((h) => h.t0 <= ta + 1e-6 && h.t1 >= tb - 1e-6).sort((p, q) => p.y0 - q.y0);
        let ya = yb;
        const parts = [];
        for (const h of cover) { if (h.y0 > ya) parts.push([ya, h.y0]); ya = Math.max(ya, h.y1); }
        if (yTop > ya) parts.push([ya, yTop]);
        for (const [pa, pb] of parts) {
          const tm = (ta + tb) / 2, lx = F.c[0] + F.t[0] * tm, lz = F.c[1] + F.t[1] * tm;
          const w = F.t[0] ? tb - ta : Tw, dd = F.t[0] ? Tw : tb - ta;
          const p = L(lx, 0, lz);
          box(B, 'stone', p[0], pa, p[2], w, dd, pb - pa, YAW, { bottom: pa > yb + 0.01, shade: tint((pa + pb) / 2, gRef), grad: [dk(pa, gRef), dk(pb, gRef)] });
          sbox(p[0], pa, p[2], w, dd, pb - pa, YAW);
        }
      }
      // 当たり判定：壁の真ん中の線に円を並べる。戸口の所は、通れる高さを空ける
      for (let t = -F.span; t <= F.span + 1e-6; t += 0.6) {
        const lx = F.c[0] + F.t[0] * t, lz = F.c[1] + F.t[1] * t, p = L(lx, 0, lz);
        const near = holes[fn].filter((q) => t > q.t0 - 0.15 && t < q.t1 + 0.15);
        const hs = near.filter((q) => q.kind !== 'window'), win = near.find((q) => q.kind === 'window');
        if (!hs.length) {
          if (win) { solid(p[0], p[2], 0.42, { y0: yb - 2.5, y1: win.y0 }); solid(p[0], p[2], 0.42, { y0: win.y0, y1: Infinity, air: true }); }
          else solid(p[0], p[2], 0.42);
          continue;
        }
        // 通れる足の高さ（戸口の下の端の 1 m 下から、地面の戸口は 1.1 m 上・天渠への戸口は 1.4 m 上まで）の外を、高さの範囲付きの円でふさぐ
        const pass = hs.map((q) => [q.y0 - 1.0, q.y0 + (q.kind === 'door' ? 1.1 : 1.4)]).sort((a, b) => a[0] - b[0]);
        let from = yb - 2.5;
        for (const [lo, hi] of pass) { if (lo > from) solid(p[0], p[2], 0.42, { y0: from, y1: lo, air: from > y0 + 2 }); from = Math.max(from, hi); }
        solid(p[0], p[2], 0.42, { y0: from, y1: Infinity, air: true });
      }
    }
    // 矢狭間（北と南の壁に、細く暗い窓。飾り）
    for (const fn of ['px', 'nx']) {
      const F = FACE[fn];
      for (let y = y0 + 4; y < TY - 1.5; y += 5) for (const tt of [-2.3, 2.3]) {
        const lx = F.c[0] + F.n[0] * (Tw / 2 + 0.015) + F.t[0] * tt, lz = F.c[1] + F.n[1] * (Tw / 2 + 0.015) + F.t[1] * tt;
        const tv = [R[0] * F.t[0] + U[0] * F.t[1], 0, R[2] * F.t[0] + U[2] * F.t[1]], nv = [R[0] * F.n[0] + U[0] * F.n[1], 0, R[2] * F.n[0] + U[2] * F.n[1]];
        const c = L(lx, y, lz);
        B.quad('cloth', v3.sub(c, v3.mul(tv, 0.1)), v3.add(c, v3.mul(tv, 0.1)), v3.add(v3.add(c, v3.mul(tv, 0.1)), [0, 1.25, 0]), v3.add(v3.sub(c, v3.mul(tv, 0.1)), [0, 1.25, 0]), nv, SLIT);
      }
    }
    // 屋根：張り出した蛇腹と、尖った石の屋根
    {
      const p = L(0, 0, 0);
      box(B, 'stone', p[0], yTop, p[2], (Ho + 0.25) * 2, (Ho + 0.25) * 2, 0.5, YAW, { bottom: true, shade: tint(yTop, gRef), grad: [0.85, 0.95] });
      const yS = yTop + 0.5, hs = Ho + 0.1, apex = L(0, yS + Tt.spire, 0);
      const cs = [L(hs, yS, hs), L(-hs, yS, hs), L(-hs, yS, -hs), L(hs, yS, -hs)];
      for (let i = 0; i < 4; i++) {
        const a = cs[i], b = cs[(i + 1) % 4];
        const nrm = v3.norm(v3.cross(v3.sub(b, a), v3.sub(apex, a)));
        B.tri('stone', a, b, apex, v3.dot(nrm, [p[0] - a[0], 0, p[2] - a[2]]) > 0 ? v3.mul(nrm, -1) : nrm, [0.5, 0.52, 0.56]);
      }
      sbox(p[0], yS, p[2], Ho * 1.2, Ho * 1.2, Tt.spire * 0.5, YAW);
      // 上の間の天井（下から見える）
      box(B, 'stone', p[0], TY + Tt.room, p[2], Hi * 2, Hi * 2, Tt.top - Tt.room, YAW, { top: false, bottom: true, skip: 'front back left right', shade: 0.6 });
      sbox(p[0], TY + Tt.room, p[2], Hi * 2, Hi * 2, Tt.top - Tt.room, YAW);
    }
    // 一階の床
    { const p = L(0, 0, 0); box(B, 'stone', p[0], y0 - 0.3, p[2], Hi * 2, Hi * 2, 0.3, YAW, { skip: 'front back left right', shade: 0.62 }); addFloor({ cx: p[0], cz: p[2], yaw: YAW, hw: Hi, hd: Hi, y: y0 }); }
    // 真ん中の柱（芯）：階段がこのまわりを回る
    {
      const p = L(0, 0, 0);
      box(B, 'stone', p[0], y0, p[2], Hc * 2, Hc * 2, TY - y0, YAW, { top: false, shade: tint(y0 + 6, gRef), grad: [0.55, 0.85] });
      sbox(p[0], y0, p[2], Hc * 2, Hc * 2, TY - y0 - 0.05, YAW);
      for (const [a, b] of [[0.8, 0.8], [-0.8, 0.8], [-0.8, -0.8], [0.8, -0.8]]) { const q = L(a, 0, b); solid(q[0], q[2], 1.1, { y0: y0 - 2.5, y1: TY - 1 }); }
    }
    // ---- 螺旋階段：段（辺）と踊り場（隅）。一周目の 2 つ目の踊り場と段は床まで詰まった石（下へ潜り込めない）
    const sideCenter = (i) => [(K[i][0] + K[(i + 1) % 4][0]) / 2, (K[i][1] + K[(i + 1) % 4][1]) / 2];
    for (let j = 0; j < n; j++) {
      const ca = corner(j), cb = corner(j + 1), side = sideOf(j), ya = y0 + j * rise, yb2 = ya + rise;
      const sc = sideCenter(side), dir = [K[cb][0] - K[ca][0], K[cb][1] - K[ca][1]], dl = Math.hypot(...dir), dv = [dir[0] / dl, dir[1] / dl];
      const sp = L(sc[0], 0, sc[1]), yawT = yawOf(dv[0], dv[1]);
      addRamp({ cx: sp[0], cz: sp[2], yaw: yawT, hw: cw / 2, hd: Hc, y0: ya, y1: yb2 });
      const solidUnder = j === 1;
      const ns = Math.max(7, Math.round(rise / 0.19)), tread = (2 * Hc) / ns, sh = rise / ns;
      for (let k = 0; k < ns; k++) {
        const along = -Hc + (k + 0.5) * tread, q = L(sc[0] + dv[0] * along, 0, sc[1] + dv[1] * along), top = ya + (k + 1) * sh;
        const bot = solidUnder ? y0 : top - sh - 0.28;
        box(B, 'stone', q[0], bot, q[2], cw, tread, top - bot, yawT, { bottom: !solidUnder, skip: 'left right', shade: tint(top, gRef), grad: [0.7, 0.88] });
      }
      // 視線：段の斜めの板
      if (sight) {
        const t3 = v3.norm(v3.add(v3.mul(LD(dv[0], dv[1]), 2 * Hc), [0, rise, 0])), wv = LD(-dv[1], dv[0]), n3 = v3.norm(v3.cross(wv, t3));
        const nn = n3[1] < 0 ? v3.mul(n3, -1) : n3;
        const c = v3.sub([sp[0], (ya + yb2) / 2, sp[2]], v3.mul(nn, 0.2));
        sight.addBox(c, t3, wv, nn, Math.hypot(2 * Hc, rise), cw, 0.4); stat.sight++;
      }
      if (solidUnder) for (const al of [-0.8, 0.8]) { const q = L(sc[0] + dv[0] * al, 0, sc[1] + dv[1] * al); solid(q[0], q[2], 1.25, { y0: y0 - 1, y1: y0 + 0.6 * rise }); }
      // 踊り場（着いた所。一番上は上の間の床）
      if (j + 1 < n) {
        const yl = yb2, kq = L(K[cb][0], 0, K[cb][1]), su = j + 1 === 1;
        box(B, 'stone', kq[0], su ? y0 : yl - 0.3, kq[2], cw, cw, su ? yl - y0 : 0.3, YAW, { bottom: !su, shade: tint(yl, gRef), grad: [0.72, 0.9] });
        sbox(kq[0], yl - 0.3, kq[2], cw, cw, 0.3, YAW);
        addFloor({ cx: kq[0], cz: kq[2], yaw: YAW, hw: cw / 2, hd: cw / 2, y: yl });
        if (su) solid(kq[0], kq[2], 1.3, { y0: y0 - 1, y1: y0 + 0.6 * rise });
      }
    }
    // ---- 上の間（天渠の高さ）の床：最後の段（北か南の辺）と、その手前の踊り場の上は吹き抜け（手すりで囲む）。
    //   東西の辺（天渠への戸口の前）は床。手前の段の上の床は薄くする（段を上りきる所で頭がつかえないように）
    {
      const cLast = corner(n - 1), sLast = sideOf(n - 1), sPrev = sideOf(n - 2);
      const band = [[-Hi, -Hc], [-Hc, Hc], [Hc, Hi]];
      const cellOf = (lx, lz) => [lx < -Hc ? 0 : lx > Hc ? 2 : 1, lz < -Hc ? 0 : lz > Hc ? 2 : 1];
      const cornerCell = (i) => cellOf(K[i][0], K[i][1]), sideCell = (i) => { const c = sideCenter(i); return cellOf(c[0], c[1]); };
      const same = (a, b) => a[0] === b[0] && a[1] === b[1];
      for (let ix = 0; ix < 3; ix++) for (let iz = 0; iz < 3; iz++) {
        const cell = [ix, iz];
        if (same(cell, cornerCell(cLast)) || same(cell, sideCell(sLast))) continue;
        const [x0, x1] = band[ix], [z0, z1] = band[iz], th = same(cell, sideCell(sPrev)) ? 0.12 : 0.3;
        const c = L((x0 + x1) / 2, 0, (z0 + z1) / 2);
        box(B, 'stone', c[0], TY - th, c[2], x1 - x0, z1 - z0, th, YAW, { bottom: true, shade: tint(TY, gRef), grad: [0.7, 0.95] });
        sbox(c[0], TY - th, c[2], x1 - x0, z1 - z0, th, YAW);
        addFloor({ cx: c[0], cz: c[2], yaw: YAW, hw: (x1 - x0) / 2 + 0.01, hd: (z1 - z0) / 2 + 0.01, y: TY });
      }
      // 手すり：芯の縁（最後の段の辺）と、吹き抜けの踊り場と手前の段の辺の境
      const rail = (a, b) => {
        const pa = L(a[0], TY, a[1]), pb = L(b[0], TY, b[1]), len = Math.hypot(pb[0] - pa[0], pb[2] - pa[2]);
        const yawR = (Math.atan2(pb[0] - pa[0], pb[2] - pa[2]) * 180) / Math.PI;
        box(B, 'stone', (pa[0] + pb[0]) / 2, TY, (pa[2] + pb[2]) / 2, 0.26, len + 0.26, 0.95, yawR, { shade: tint(TY, gRef), grad: [0.8, 0.95] });
        sbox((pa[0] + pb[0]) / 2, TY, (pa[2] + pb[2]) / 2, 0.26, len + 0.26, 0.95, yawR);
        for (let q = 0; q <= len + 1e-6; q += 0.3) { const t = len ? q / len : 0; solid(pa[0] + (pb[0] - pa[0]) * t, pa[2] + (pb[2] - pa[2]) * t, 0.18, { y0: TY - 0.5, y1: TY + 3, air: true }); }
      };
      const sgn = (v) => (Math.abs(v) < 1e-6 ? 0 : Math.sign(v));
      { const c = sideCenter(sLast), nIn = [-sgn(c[0]), -sgn(c[1])], m = [c[0] + nIn[0] * cw / 2, c[1] + nIn[1] * cw / 2], t = [Math.abs(nIn[1]), Math.abs(nIn[0])]; rail([m[0] - t[0] * Hc, m[1] - t[1] * Hc], [m[0] + t[0] * Hc, m[1] + t[1] * Hc]); }
      {
        // 吹き抜けの踊り場（cLast）と、手前の段の辺（sPrev）の境：辺の向きに Hc の所を、芯の縁から壁まで横切る
        const c = sideCenter(sPrev), toward = [sgn(K[cLast][0] - c[0]), sgn(K[cLast][1] - c[1])], e = [c[0] + toward[0] * Hc, c[1] + toward[1] * Hc];
        const nOut = [sgn(c[0]), sgn(c[1])];
        rail([e[0] - nOut[0] * cw / 2, e[1] - nOut[1] * cw / 2], [e[0] + nOut[0] * (cw / 2 - 0.1), e[1] + nOut[1] * (cw / 2 - 0.1)]);
      }
    }
    // ---- 地面の戸口の外：地面が低ければ石段
    {
      const F = FACE[doorFace], gEnd = (l) => { const q = L(F.n[0] * (Ho + l), 0, F.n[1] * (Ho + l)); return H(q[0], q[2]); };
      let gOut = gEnd(1.2), len = 1.2;
      for (let it = 0; it < 5; it++) { len = Math.max(1.2, Math.min(8, (y0 - gOut) / 0.42)); gOut = gEnd(len); }   // 石段の端が地面に着く長さ
      if (y0 - gOut > 0.3) {
        const ns = Math.max(2, Math.ceil((y0 - gOut) / 0.19));
        let gLow = gOut; for (let l = 0; l <= len; l += 0.5) gLow = Math.min(gLow, gEnd(l));
        const mid = L(F.n[0] * (Ho + len / 2), 0, F.n[1] * (Ho + len / 2)), yawIn = yawOf(-F.n[0], -F.n[1]);
        addRamp({ cx: mid[0], cz: mid[2], yaw: yawIn, hw: 1.2, hd: len / 2, y0: gOut, y1: y0 });
        for (let k = 0; k < ns; k++) {
          const d0 = Ho + len - ((k + 1) * len) / ns, top = gOut + ((k + 1) * (y0 - gOut)) / ns, c = L(F.n[0] * (d0 + len / ns / 2), 0, F.n[1] * (d0 + len / ns / 2));
          box(B, 'stone', c[0], gLow - 0.6, c[2], 2.4, len / ns, top - gLow + 0.6, yawIn, { shade: tint(top, gLow), grad: [0.6, 0.85] });
        }
        route.unshift(WP(Fd.n[0] * (Ho + len + 1.5), Fd.n[1] * (Ho + len + 1.5)));   // 道順は石段の下から
      } else if (gOut - y0 > 0.3) console.warn(`${tw.name}の戸口の外の地面が床より ${(gOut - y0).toFixed(1)} m 高い`);
    }
    if (sight) sight.endGroup();
    footprints.push({ type: 'tower', x: tw.x, z: tw.z, w: Ho * 2, d: Ho * 2, yaw: YAW });
  }

  return { footprints, stairs, decks, stat };
}
