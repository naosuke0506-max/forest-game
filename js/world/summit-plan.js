// 天祠（てんし）と嶺道（れいどう）の配置（計算だけ。PlayCanvas に依存しない）。2026-12-20。マップの完成の ⑤。
//   形・数・名前は Claude の案（docs/DESIGN.md の「マップ⑤：天祠と嶺道」❓）。
//   ・天祠：北の天祠の山の頂（104 m の台）の古い石の神殿（基壇・柱の列・崩れた堂・祭壇）。前（南）は盆地を向く
//   ・天梯（てんてい）：空に架かる古い石段。古蹟（43 m）から西の尾根へ 1 本、東と西の尾根（約 79 m）から神殿の台へ 1 本ずつ
//   ・鐵梯（てってい）：廢營の奥の崖に立てた軍の鉄の階段塔と、塔の上から東の尾根へ渡る鉄の橋（尾根の上に觀測所）
//   ・嶺道：尾根の上の踏み跡の道（東の鐵梯の上 → 東の天梯の足もと、西の天梯の上 → 西の天梯の足もと）と古い道標
//   段・塔の線は地形（world/landform.js）から決める。形を作るのは world/summit.js（村の入れ物）。
//   木・小物・草が避ける所（clear・paved）と道（pathAt）もここで決める（main.js が古蹟・廢營の後に作る）
const DEG = Math.PI / 180;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;

/** 数（Claude の案） */
export const SUMMIT = {
  name: '天祠',
  // 天梯：段の幅（欄干の内側）・坂（高さ ÷ 横）・欄干の厚みと高さ・途中の踊り場の長さ・段の高さ
  stair: { w: 3.2, slope: 0.7, wall: 0.42, wallH: 0.95, land: 3.6, rise: 0.2 },
  // 古蹟から西の尾根へ：向き（角度）。尾根の縁から盆地の方へ下る
  ascent: { a: 203.5 },
  // 尾根から天祠の台へ：台の真ん中から見た向き（度。atan2(x, z)。90 が東）
  approach: [{ id: 'east', th: 96 }, { id: 'west', th: 276 }],
  // 鐵梯：台地の上の足もと（角度・半径）・幅（半径の向き）・長さ（円に沿う向き）・1 段の高さの目安・橋の幅
  tower: { a: 136.6, r: 198.2, w: 3.0, d: 6.8, flight: 2.6, land: 1.3, bridgeW: 1.5 },
  path: { w: 2.4 },    // 嶺道の踏み跡の幅
  // 神殿：基壇（外の大きさ・段の数・1 段の高さ・段の奥行き）・柱（前と後ろの数・横の数・太さ・高さ）・堂（内の大きさ・壁の厚み・高さ）
  temple: { w: 19.2, d: 16.2, steps: 3, stepH: 0.4, stepD: 0.8, cols: [6, 5], colR: 0.5, colH: 7.2, cella: { w: 9.0, d: 6.0, z: -0.4, wall: 0.7, h: 5.6, door: 2.4, doorH: 4.0 } },
};

/**
 * @param {object} land world/landform.js（heightAt・temple・north）
 */
export function planSummit(land) {
  if (!land?.temple) return null;
  const S = SUMMIT, ST = S.stair, T = land.temple, H = (x, z) => land.heightAt(x, z);
  const P = (a, r) => [r * Math.sin(a * DEG), r * Math.cos(a * DEG)];
  const polar = (x, z) => [mod(Math.atan2(x, z) / DEG, 360), Math.hypot(x, z)];
  const stairs = [];

  /**
   * まっすぐな石段：上の端（x, z, y）から、下りる向き（dx, dz。長さ 1）へ坂 slope で下り、地面に着く所を探す。
   * 段の線は地面より上（地面が上に出る所は summit の carve が削る）。高さが 20 m を越える段は、真ん中に踊り場を入れる
   */
  function makeStair(id, top, dir, { slope = ST.slope, w = ST.w, kind = 'stone', minLen = 4 } = {}) {
    const [tx, tz, ty] = top, [dx, dz] = dir;
    // 下りながら、段の線（踊り場なし）が地面に着く所
    let L = minLen;
    for (; L < 160; L += 0.25) {
      const x = tx + dx * L, z = tz + dz * L;
      if (H(x, z) >= ty - slope * L - 0.02) break;
    }
    const rise = ty - (ty - slope * L);
    const land = rise > 20 ? ST.land : 0;
    // 踊り場を入れた分だけ、下の端を外へ出す（坂の長さは同じ）：もう一度探す
    if (land) {
      const yAt = (l) => { const run = Math.max(0, l - land); const half = rise / 2 / slope; return l <= half ? ty - slope * l : l <= half + land ? ty - rise / 2 : ty - rise / 2 - slope * (l - half - land); };
      for (L = minLen; L < 170; L += 0.25) { const x = tx + dx * L, z = tz + dz * L; if (H(x, z) >= yAt(L) - 0.02) break; }
    }
    const yTop = ty, yBot = H(tx + dx * L, tz + dz * L);
    const run = L - land, sl = (yTop - yBot) / run;   // 坂（踊り場を除く横の長さで）
    const half = (yTop - yBot) / 2 / sl;              // 上の坂の横の長さ
    /** 上の端から l（m）の所の床の高さ */
    const yAt = (l) => {
      if (l <= 0) return yTop;
      if (!land) return yTop - sl * Math.min(l, L);
      if (l <= half) return yTop - sl * l;
      if (l <= half + land) return yTop - sl * half;
      return yTop - sl * half - sl * Math.min(l - half - land, half);
    };
    const at = (l, lat = 0) => [tx + dx * l - dz * lat, tz + dz * l + dx * lat];   // lat：右（下りる向きから見て）
    // 区切り：[l0, l1, 坂か平らか]
    const pieces = land ? [[0, half, 'ramp'], [half, half + land, 'flat'], [half + land, L, 'ramp']] : [[0, L, 'ramp']];
    // 地面との間（下の空き）：段の線から地面まで（0.5 m ごと）
    let clear = Infinity, poke = 0;
    for (let l = 0.5; l < L - 0.5; l += 0.5) {
      const [x, z] = at(l), g = H(x, z), y = yAt(l);
      clear = Math.min(clear, y - g);
      for (const lat of [-w / 2 - ST.wall, 0, w / 2 + ST.wall]) { const [qx, qz] = at(l, lat); poke = Math.max(poke, H(qx, qz) - (y - 0.3)); }
    }
    const yaw = Math.atan2(-dx, -dz) / DEG;   // 上る向き（build-kit の frame の前）
    const st = { id, kind, top: [tx, tz, yTop], dir: [dx, dz], L, land, half, slope: sl, yTop, yBot, w, yaw, yAt, at, pieces, clear, poke };
    stairs.push(st);
    return st;
  }
  /** 線（l の範囲）に沿った足もとの近さ：段の真ん中の線からの横の距離と l */
  const stairNear = (st, x, z) => {
    const ex = x - st.top[0], ez = z - st.top[1];
    const l = ex * st.dir[0] + ez * st.dir[1], lat = -ex * st.dir[1] + ez * st.dir[0];
    return { l, lat };
  };

  // ---- 天祠への石段（東・西）：台の縁の少し内側から、尾根へ下りる ----
  const tops = {};
  for (const ap of S.approach) {
    const ux = Math.sin(ap.th * DEG), uz = Math.cos(ap.th * DEG);
    let d = 6;
    while (d < 40 && H(T.x + ux * d, T.z + uz * d) > T.y - 0.25) d += 0.25;   // 台の縁
    const top = [T.x + ux * (d - 0.9), T.z + uz * (d - 0.9), T.y];
    tops[ap.id] = makeStair(ap.id, top, [ux, uz]);
  }

  // ---- 古蹟から西の尾根へ（天梯）：尾根の縁を探し、その少し奥から盆地の方へ下りる ----
  let ascent = null;
  {
    const a = S.ascent.a, [ix, iz] = [-Math.sin(a * DEG), -Math.cos(a * DEG)];   // 内向き（盆地の方）
    let r = 234, prev = H(...P(a, r));
    for (r = 233.5; r > 200; r -= 0.5) { const h = H(...P(a, r)); if (prev - h > 0.5) break; prev = h; }   // 尾根の上（平ら）から斜面へ変わる所
    const re = r + 0.5 + 1.6, [x, z] = P(a, re);
    ascent = makeStair('ascent', [x, z, H(x, z)], [ix, iz]);
  }

  // ---- 鐵梯（廢營の奥の階段塔）と、塔の上から東の尾根への鉄の橋 ----
  let tower = null;
  {
    const W = S.tower, a = W.a;
    const [x, z] = P(a, W.r), y0 = H(x, z);
    // 橋の高さ：塔の外（尾根の方）へ進んで、尾根の上の平らな所の高さ
    let r = W.r + W.w / 2, yB = null, rEnd = null;
    for (let q = W.r + 6; q < 236; q += 0.5) {
      const h0 = H(...P(a, q)), h1 = H(...P(a, q + 2));
      if (Math.abs(h1 - h0) < 0.4 && h0 > y0 + 20) { yB = h0; rEnd = q; break; }
    }
    // 橋の下の空き：橋の高さより地面が上に出ない所まで、橋を伸ばす（最後の 1.5 m は尾根の上）
    rEnd += 1.5;
    let n = Math.max(5, Math.round((yB - y0) / W.flight));
    if (n % 2 === 0) n += 1;   // 段の数は奇数（最後の段が内側の半分を上り、外側の半分がいちばん上の床と橋の口になる）
    const fh = (yB - y0) / n;
    const yaw = a;   // 前（+z）は外向き（尾根の方）。右は円に沿って角度が減る向き
    tower = { x, z, y0, yTop: yB, flights: n, fh, yaw, a, r: W.r, w: W.w, d: W.d, land: W.land, rEnd, bridgeW: W.bridgeW,
      bridge: { from: P(a, W.r + W.w / 2), to: P(a, rEnd), y: yB, len: rEnd - W.r - W.w / 2 } };
    // 觀測所（尾根の上。橋の着いた所の奥）
    const [ox, oz] = P(a + 2.2, rEnd + 4.5);
    tower.post = { x: ox, z: oz, y: H(ox, oz), yaw: a + 180 };
  }

  // ---- 嶺道：尾根の上の踏み跡。半径をゆっくり揺らしながら、角度に沿って ----
  const paths = [];
  /** 尾根の縁（その角度で、外から内へ進んで斜面に変わる所の半径） */
  const edgeR = (a) => {
    let prev = H(...P(a, 236));
    for (let r = 235.5; r > 200; r -= 0.5) { const h = H(...P(a, r)); if (prev - h > 0.45) return r + 0.5; prev = h; }
    return 220;
  };
  /** 尾根の上の線：始めと終わりの半径から、縁より 5.5 m 以上奥・外の山の手前（235 m）に収め、前後をならす */
  const ridgeLine = (a0, a1, r0, r1, step = 1.5) => {
    const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * DEG * (r0 + r1) / 2) / step));
    const A = [], R = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = a0 + (a1 - a0) * t;
      A.push(a);
      R.push(Math.min(235, Math.max(edgeR(a) + 5.5, r0 + (r1 - r0) * t + 1.6 * Math.sin(a * DEG * 19 + 0.6) * Math.sin(Math.PI * t))));
    }
    const pts = [];
    for (let i = 0; i <= n; i++) {
      let sum = 0, c = 0;
      for (let k = -4; k <= 4; k++) { const j = Math.min(n, Math.max(0, i + k)); sum += Math.max(R[j], R[i] - 0.01); c++; }
      const r = i === 0 ? r0 : i === n ? r1 : Math.max(R[i], sum / c);
      pts.push(P(A[i], r));
    }
    return pts;
  };
  {
    const [ta, tr] = polar(...tower.bridge.to), e = tops.east, [ea, er] = polar(e.top[0] + e.dir[0] * (e.L + 2.5), e.top[1] + e.dir[1] * (e.L + 2.5));
    paths.push({ id: 'east', pts: [tower.bridge.to, ...ridgeLine(ta + 0.6, ea, tr + 3, er).slice(1)] });
    const w = tops.west, [wa, wr] = polar(w.top[0] + w.dir[0] * (w.L + 2.5), w.top[1] + w.dir[1] * (w.L + 2.5));
    const [aa, ar] = polar(ascent.top[0], ascent.top[1]);
    paths.push({ id: 'west', pts: ridgeLine(aa, wa, ar + 1.5, wr) });
  }
  const segDist = (pts, x, z) => {
    let best = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1;
      const k = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2));
      best = Math.min(best, Math.hypot(x - ax - ex * k, z - az - ez * k));
    }
    return best;
  };
  // 道標（古い石の柱）：道に沿って 22 m ごと、道の横 1.9 m
  const markers = [];
  for (const p of paths) {
    let acc = 8;
    for (let i = 0; i < p.pts.length - 1; i++) {
      const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1], l = Math.hypot(bx - ax, bz - az);
      acc += l;
      if (acc < 22) continue;
      acc = 0;
      const nx = -(bz - az) / l, nz = (bx - ax) / l, sd = markers.length % 2 ? 1 : -1;
      const x = ax + nx * 1.9 * sd, z = az + nz * 1.9 * sd;
      markers.push({ x, z, y: H(x, z), yaw: Math.atan2(bx - ax, bz - az) / DEG, k: markers.length });
    }
  }

  // ---- 神殿の置き場所 ----
  const TP = S.temple;
  const temple = { x: T.x, z: T.z, y: T.y, yaw: 0, ...TP };
  const inTemple = (x, z, m = 0) => Math.abs(x - T.x) < TP.w / 2 + m && Math.abs(z - T.z) < TP.d / 2 + m;

  // ---- 段と橋の下を削る（地面が段の線より上に出る所）。world/landform.js の heightAt が使う（main.js が land.setCarve で渡す） ----
  //   段の両脇は地面の網の 1 升（2.6 m）まで急な壁で削る（網の三角形が段の中へ出ないように）。切り通しに見える
  const CARVE_M = 3.6;
  const bridge = tower.bridge, bu = [Math.sin(tower.a * DEG), Math.cos(tower.a * DEG)];
  function carve(x, z, h) {
    if (x > 175 || x < -110 || z > -140) return h;
    for (const st of stairs) {
      const q = stairNear(st, x, z), hw = st.w / 2 + ST.wall;
      if (q.l < -0.5 || q.l > st.L + 0.5 || Math.abs(q.lat) > hw + CARVE_M) continue;
      const l = Math.min(st.L, Math.max(0, q.l));
      let lim = st.yAt(l) - (0.04 + 0.36 * smooth(0, 2.5, l) * smooth(0, 2.5, st.L - l));
      const out = Math.abs(q.lat) - hw;
      if (out > 0) lim += out * 2.4;
      if (h > lim) h = lim;
    }
    // 鐵梯の橋：橋の下（尾根に着く所の 1 m 手前まで）
    const ex = x - tower.x, ez = z - tower.z, lf = ex * bu[0] + ez * bu[1], lr = -ex * bu[1] + ez * bu[0];
    const bEnd = tower.rEnd - tower.r;
    if (lf > 0 && lf < bEnd && Math.abs(lr) < tower.bridgeW / 2 + 0.3 + CARVE_M) {
      let lim = bridge.y - 0.04 - 0.36 * smooth(0, 1.5, bEnd - 1 - lf);
      const out = Math.abs(lr) - tower.bridgeW / 2 - 0.3;
      if (out > 0) lim += out * 2.4;
      if (h > lim) h = lim;
    }
    return h;
  }

  /** 段の中か（足もとの円の当たり判定・木・草）：{ st, l, lat, y } */
  function stairAt(x, z, m = 0) {
    for (const st of stairs) {
      const q = stairNear(st, x, z);
      if (q.l < -m || q.l > st.L + m || Math.abs(q.lat) > st.w / 2 + ST.wall + m) continue;
      return { st, l: q.l, lat: q.lat, y: st.yAt(q.l) };
    }
    return null;
  }
  const inTower = (x, z, m = 0) => {
    const W = tower, f = [Math.sin(W.yaw * DEG), Math.cos(W.yaw * DEG)], rgt = [Math.cos(W.yaw * DEG), -Math.sin(W.yaw * DEG)];
    const ex = x - W.x, ez = z - W.z, lf = ex * f[0] + ez * f[1], lr = ex * rgt[0] + ez * rgt[1];
    if (Math.abs(lr) < W.d / 2 + m && lf > -W.w / 2 - m && lf < W.w / 2 + m) return true;
    // 橋
    return lf > W.w / 2 - m && lf < W.rEnd - W.r + m && Math.abs(lr) < W.bridgeW / 2 + 0.3 + m;
  };
  /** 木・小物を置かない度合い（0〜1） */
  const clear = (x, z) => {
    if (x > 175 || x < -110 || z > -130) return 0;
    let c = 0;
    const dT = Math.hypot(x - T.x, z - T.z);
    c = Math.max(c, 1 - smooth(T.r - 3, T.r + 1, dT));   // 神殿の台の上（縁の木は残す）
    if (stairAt(x, z, 3)) c = 1;
    if (inTower(x, z, 2.5)) c = 1;
    if (Math.hypot(x - tower.post.x, z - tower.post.z) < 6) c = 1;
    for (const p of paths) c = Math.max(c, 1 - smooth(S.path.w / 2 + 0.6, S.path.w / 2 + 2.6, segDist(p.pts, x, z)));
    return c;
  };
  /** 草を生やさない所（神殿の基壇・段の真下の低い所・塔と觀測所） */
  const paved = (x, z) => {
    if (x > 175 || x < -110 || z > -130) return false;
    if (inTemple(x, z, 0.3)) return true;
    const q = stairAt(x, z, 0.4);
    if (q && q.y - H(x, z) < 1.2) return true;
    if (inTower(x, z, 0.4)) return true;
    return Math.hypot(x - tower.post.x, z - tower.post.z) < 2.6;
  };
  /** 嶺道の踏み跡（0〜1）。zones.js の path に足す */
  const pathAt = (x, z) => {
    if (x > 175 || x < -110 || z > -140) return 0;
    let p = 0;
    for (const q of paths) p = Math.max(p, 1 - smooth(S.path.w / 2 - 0.3, S.path.w / 2 + 0.9, segDist(q.pts, x, z)));
    return p;
  };
  /**
   * 天祠の山の岩（world/props.js が置く。形は cave-plan.js の mouthRocks と同じ）：急な斜面に半分埋めた大岩と、台の縁の岩。
   * 山が草の丸い山に見えないように。前（滝の落ちる南）と石段のまわりは空ける
   */
  function rocks() {
    const out = [];
    let sd = 7121;
    const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
    const front = Math.atan2(-16 - T.x, -183 - T.z);   // 天瀑の落ち口の向き（landform.js の RIVER_TOP の始め）
    const put = (id, x, z, scale, o = {}) => out.push({ id, x, z, scale, yaw: r() * 360, pitch: o.pitch ?? (r() - 0.5) * 50, roll: (r() - 0.5) * 40, sink: o.sink ?? 0.35, r: o.r ?? 0, vi: Math.floor(r() * 8) });
    for (let k = 0, tries = 0; k < 30 && tries < 400; tries++) {
      const th = r() * Math.PI * 2, dth = Math.abs(mod(th - front + Math.PI, Math.PI * 2) - Math.PI);
      if (dth < 0.55) continue;
      const big = k < 20, d = big ? T.r + 3 + r() * 20 : T.r - 0.5 + r() * 1.5;
      const x = T.x + Math.sin(th) * d, z = T.z + Math.cos(th) * d;
      if (stairAt(x, z, big ? 4.5 : 3) || inTemple(x, z, 2)) continue;
      if (big && H(x, z) < 62) continue;
      put(big ? 'rock_large' : 'rock_medium', x, z, big ? 3.6 + r() * 3.2 : 1.3 + r() * 0.9, big ? { pitch: (r() - 0.5) * 70, sink: 0.3 } : { r: 0.9, sink: 0.4 });
      k++;
    }
    return out;
  }
  // 撮る試験・紹介の映像で使う所
  const marks = {
    temple: [T.x, T.z + 8, T.y],
    east: tops.east.at(tops.east.L + 4), west: tops.west.at(tops.west.L + 4),
    ascentFoot: ascent.at(ascent.L + 5), ascentTop: ascent.at(-3),
    towerFoot: [tower.x - Math.sin(tower.yaw * DEG) * 4, tower.z - Math.cos(tower.yaw * DEG) * 4], towerTop: tower.bridge.to,
  };
  return { ...S, T, stairs, tops, ascent, tower, paths, markers, temple, stairAt, inTower, inTemple, clear, paved, pathAt, carve, rocks, marks };
}
