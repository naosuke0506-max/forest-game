// 地下壕・造獸所の地図（2026-12-22。利用者の指示「軍事基地内の地図を新たに追加」）。
//   地下壕（廢營の地下。world/bunker-plan.js）と造獸所の地下 1〜3 層（world/lab-plan.js）の間取りを、階ごとに 1 枚ずつ描く（初めてその階に入った時に 1 回だけ）。
//   ui/minimap.js が、地下壕・造獸所の中にいる間（bunker.nameAt が名前を返す間）だけ、地上・洞窟の地図の代わりに使う。
//   描き方：床（コンクリートの色）を、壁の厚みの分だけ太い墨の線で縁取ってから塗る（隣り合う部屋・通路・扉の所は線が消え、外の縁だけが壁に残る）。
//   縦穴と降坑は丸、巨槽は水の色、入口の鐵扉は閉じている間だけ赤い線（毎回の上描き。壊れたら消える）
const PX = 8;   // 1 m あたりの画素
const INK = '#2a1e12';
const WALL = '#7a6650';   // 壁（床と暗い岩の間の帯。2026-12-22：墨の色だと暗い岩にまぎれて見えなかった）
const FLOOR = '#b9b2a2';
const HALL = '#a8a191';
const ROCK = '#1f1c19';

/**
 * @param {object} K 地下壕の計算（world/bunker-plan.js の land.bunker）
 * @param {object} [gate] 入口の鐵扉（world/bunker.js の gate。broken を見る）
 */
export function createBunkerMap(K, gate = null) {
  if (!K) return null;
  const lab = K.lab || null;
  const Sh = K.shaft, LB = lab;
  // ---- 階ごとの形（局所の s, t で） ----
  const rect = (s0, s1, t0, t1, fill = FLOOR) => ({ kind: 'rect', s0, s1, t0, t1, fill });
  const disk = (s, t, r, fill = FLOOR) => ({ kind: 'disk', s, t, r, fill });
  const levels = [];
  // 0：地下壕（通路・部屋 5 つ・縦穴の底・造獸所の前室と降坑の上の踊り場）
  {
    const sh = [];
    for (const b of K.boxes) sh.push(rect(b.s0, b.s1, b.t0, b.t1, b.kind === 'hall' ? HALL : FLOOR));
    sh.push(disk(0, 0, Sh.rOut));
    if (lab) {
      for (const b of lab.boxes || []) if (b.floor === 0 && (b.vest || b.door)) sh.push(rect(b.s0, b.s1, b.t0, b.t1));
      sh.push(disk(lab.c[0], lab.c[1], lab.well.rOut));
    }
    const names = K.rooms.map((r) => ({ name: r.name, s: (r.s0 + r.s1) / 2, t: (r.t0 + r.t1) / 2 }));
    names.push({ name: '縱穴', s: 0, t: 0, small: true });
    names.push({ name: '入口', s: K.doorS - 6.5, t: 0, small: true });   // 鐵扉の赤い線に掛からないよう、外へ離す
    if (lab) names.push({ name: '降坑', s: lab.c[0], t: lab.c[1], small: true });
    levels.push({ title: K.name || '地下壕', short: K.name || '地下壕', shapes: sh, names, rings: [{ s: 0, t: 0, r: (Sh.rIn + Sh.rOut) / 2 }, ...(lab ? [{ s: lab.c[0], t: lab.c[1], r: (lab.well.rIn + lab.well.rOut) / 2 }] : [])] });
  }
  // 1〜3：造獸所の地下 1〜3 層
  if (lab) {
    const [cs, ct] = lab.c, W = lab.well, St = lab.stairs;
    for (let i = 0; i < lab.floors.length; i++) {
      const sh = [], names = [];
      for (const r of lab.rooms) if (r.floor === i) {
        sh.push(rect(r.s0, r.s1, r.t0, r.t1, r.hall ? HALL : FLOOR));
        if (r.name) names.push({ name: r.name, s: (r.s0 + r.s1) / 2, t: (r.t0 + r.t1) / 2 });
      }
      // 部屋どうしの扉（壁の厚みの所の床）
      for (const d of lab.doorList) {
        if (lab.byId[d.a]?.floor !== i) continue;
        if (d.axis === 's') sh.push(rect(d.at - d.w / 2, d.at + d.w / 2, d.lo - 0.05, d.hi + 0.05));
        else sh.push(rect(d.lo - 0.05, d.hi + 0.05, d.at - d.w / 2, d.at + d.w / 2));
      }
      // 降坑（井）と、廊への扉（向き 270＝−t の向き）
      sh.push(disk(cs, ct, W.rOut));
      sh.push(rect(cs - St.doorW / 2, cs + St.doorW / 2, ct - W.rOut - W.wall - 0.1, ct - W.rOut + 0.5));
      names.push({ name: '降坑', s: cs, t: ct, small: true });
      // 巨槽（地下 2・3 層の奥。窓の向こうの水）
      const tank = i >= 1 ? lab.tank : null;
      levels.push({ title: `${LB.name || '造獸所'} 地下 ${i + 1} 層`, short: `地下 ${i + 1} 層`, shapes: sh, names, tank, rings: [{ s: cs, t: ct, r: (W.rIn + W.rOut) / 2 }] });
    }
  }

  // ---- 描く範囲（世界の四角）：全部の階の形の角から ----
  //   階ごとの範囲（大きな地図はその階の間取りに合わせて映す）も覚える
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const L of levels) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    const grow = (s, t) => { const [x, z] = K.toW(s, t); a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, z); b1 = Math.max(b1, z); };
    for (const p of L.shapes) {
      if (p.kind === 'rect') { grow(p.s0, p.t0); grow(p.s0, p.t1); grow(p.s1, p.t0); grow(p.s1, p.t1); } else { grow(p.s - p.r, p.t - p.r); grow(p.s + p.r, p.t + p.r); grow(p.s - p.r, p.t + p.r); grow(p.s + p.r, p.t - p.r); }
    }
    if (L.tank) { const T = L.tank; grow(T.s0, T.t0); grow(T.s1, T.t1); grow(T.s0, T.t1); grow(T.s1, T.t0); }
    L.view = { cx: (a0 + a1) / 2, cz: (b0 + b1) / 2, half: Math.max(a1 - a0, b1 - b0) / 2 + 5 };
    x0 = Math.min(x0, a0); x1 = Math.max(x1, a1); z0 = Math.min(z0, b0); z1 = Math.max(z1, b1);
  }
  const pad = 30;   // 外の岩（小さな地図で縁まで寄っても岩が映る）
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, half = Math.max(x1 - x0, z1 - z0) / 2 + pad;
  const ox = cx - half, oz = cz - half, SIZE = Math.ceil(half * 2 * PX);
  const toC = (x, z) => [(x - ox) * PX, (z - oz) * PX];
  const lp = (s, t) => toC(...K.toW(s, t));

  const cache = new Map();
  function path(g, p, grow = 0) {
    g.beginPath();
    if (p.kind === 'rect') {
      const a = lp(p.s0 - grow, p.t0 - grow), b = lp(p.s1 + grow, p.t0 - grow), c = lp(p.s1 + grow, p.t1 + grow), d = lp(p.s0 - grow, p.t1 + grow);
      g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.lineTo(...d); g.closePath();
    } else {
      const [x, y] = lp(p.s, p.t);
      g.arc(x, y, (p.r + grow) * PX, 0, Math.PI * 2);
    }
  }
  function draw(level) {
    const L = levels[level];
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const g = c.getContext('2d');
    // 岩
    g.fillStyle = ROCK; g.fillRect(0, 0, SIZE, SIZE);
    // 巨槽（壁の外。水の色）
    if (L.tank) {
      const T = L.tank, p = rect(T.s0, T.s1, T.t0, T.t1);
      g.fillStyle = INK; path(g, p, 0.6); g.fill();
      g.fillStyle = '#3d6a78'; path(g, p); g.fill();
      g.strokeStyle = 'rgba(180, 220, 230, .35)'; g.lineWidth = 1;
      for (let s = T.s0 + 2; s < T.s1; s += 2.5) { g.beginPath(); g.moveTo(...lp(s, T.t0 + 0.5)); g.lineTo(...lp(s - 1.5, T.t1 - 0.5)); g.stroke(); }   // 水の筋
    }
    // 壁（床を壁の厚みだけ広げて塗る。外の縁は墨で締める）→ 床
    g.fillStyle = INK;
    for (const p of L.shapes) { path(g, p, 0.7); g.fill(); }
    g.fillStyle = WALL;
    for (const p of L.shapes) { path(g, p, 0.45); g.fill(); }
    for (const p of L.shapes) { g.fillStyle = p.fill; path(g, p); g.fill(); }
    // 床のむら（升目の目地）
    g.strokeStyle = 'rgba(60, 50, 40, .12)'; g.lineWidth = 1;
    for (let x = 0; x < SIZE; x += PX * 2) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, SIZE); g.stroke(); }
    for (let y = 0; y < SIZE; y += PX * 2) { g.beginPath(); g.moveTo(0, y); g.lineTo(SIZE, y); g.stroke(); }
    // 縦穴・降坑の螺旋の階段（点線の輪と、真ん中の井）
    for (const r of L.rings) {
      const [x, y] = lp(r.s, r.t);
      g.save(); g.setLineDash([5, 4]); g.strokeStyle = 'rgba(60, 46, 30, .8)'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, r.r * PX, 0, Math.PI * 2); g.stroke(); g.restore();
    }
    return c;
  }
  const image = (level) => { if (!cache.has(level)) cache.set(level, draw(level)); return cache.get(level); };

  /** 名前（世界の x, z と、小さい字か） */
  const labels = (level) => (levels[level]?.names || []).map((n) => { const [x, z] = K.toW(n.s, n.t); return { name: n.name, x, z, small: n.small }; });

  return {
    levels: levels.length,
    /** 足の高さ y → 階（0：地下壕・1〜3：造獸所の地下 1〜3 層） */
    levelAt(y) {
      if (!lab || y > -4) return 0;
      let best = 1, bd = Infinity;
      lab.floors.forEach((f, i) => { const d = Math.abs(y - (f + 1.2)); if (d < bd) { bd = d; best = i + 1; } });
      return best;
    },
    title: (level) => levels[level]?.title || '',
    /** 小さな地図の下に書く短い名前（造獸所の廊・降坑は「地下 1 層」など） */
    short: (level) => levels[level]?.short || '',
    /** 大きな地図で映す所（その階の間取りの真ん中と半径 m） */
    view: (level) => levels[level]?.view || { cx, cz, half },
    labels,
    /** 地図の絵（世界の四角 ox・oz から 1 m = PX 画素） */
    image, ox, oz, px: PX, size: SIZE, cx, cz, half,
    /**
     * 世界の四角（左上 wx・wz、一辺 wsz m）を、dctx の (dx, dy) から一辺 dsz の正方形へ写す。入口の鐵扉が閉じていれば赤い線を重ねる
     */
    blit(dctx, level, wx, wz, wsz, dx, dy, dsz) {
      const img = image(level);
      dctx.drawImage(img, (wx - ox) * PX, (wz - oz) * PX, wsz * PX, wsz * PX, dx, dy, dsz, dsz);
      if (level === 0 && gate && !gate.broken) {
        const k = dsz / wsz;
        const a = K.toW(K.gateS, -K.door.w / 2 - 0.2), b = K.toW(K.gateS, K.door.w / 2 + 0.2);
        dctx.save();
        dctx.strokeStyle = '#a3321f'; dctx.lineWidth = Math.max(2, 0.5 * k); dctx.lineCap = 'butt';
        dctx.beginPath(); dctx.moveTo(dx + (a[0] - wx) * k, dy + (a[1] - wz) * k); dctx.lineTo(dx + (b[0] - wx) * k, dy + (b[1] - wz) * k); dctx.stroke();
        dctx.restore();
      }
    },
  };
}
