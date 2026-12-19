// 地上の道案内（計算だけ。PlayCanvas に依存しない）。2026-12-19：地形を作り直して、真ん中の山（中嶽）・北の段・天祠の山の崖ができた。
//   bot は、まっすぐ歩けない所（崖を上る・崖から落ちる）では、道（world/villages.js の roads。中嶽の螺旋の道ほか）をたどる。
//   ・まっすぐ行けるか（straight）：STEP m ごとに地面の高さを測り、上りが崖の傾き（game/slope.js の SLOPE.wall の手前）より急な所、
//     下りで DROP m より深い段がある所があれば行けない（bot は飛び降りない）。川と湖は泳いで渡れるので、行ける
//   ・道の網：道の点（GAP m ごと）を節にし、同じ道の続きの点と、ほかの道の JOIN m 以内の点をつなぐ
//   ・道順（route）：始めから「まっすぐ行ける」近くの節へ → 網の上の一番短い道（ダイクストラ）→ 終わりへ「まっすぐ行ける」節から
//   洞窟の中は別（world/cave-plan.js の route）。天渠・望樓の上（床）は道に入れない（bot は塔を上らない ❓）

const STEP = 2;        // まっすぐ行けるかを測る間（m）
const UP = 1.0;        // 上りの傾き（高さ / 進み）がこれより急なら行けない（崖は 1.25 から上れなくなる）
const DROP = 1.4;      // 下りの段（m）がこれより深ければ行けない（STEP の間で）
const GAP = 4;         // 道の節の間（m）
const JOIN = 4;        // ほかの道の節をつなぐ近さ（m）
const ENTRY = 14;      // 道へ入る節を探す数（近い順）
const REACH = 160;     // 道へ入る節を探す遠さ（m）

/**
 * @param {object} o
 * @param {(x: number, z: number) => number} o.heightAt 地面の高さ（村・道を平らにした後）
 * @param {Array<{pts: number[][]}>} o.roads 道（world/villages.js）
 */
export function createLandRoute({ heightAt, roads }) {
  // ---- 道の網 ----
  const nodes = [];   // { x, z, y, link: [[番号, 長さ], ...] }
  const link = (a, b) => {
    if (a === b) return;
    const A = nodes[a], B = nodes[b], l = Math.hypot(B.x - A.x, B.z - A.z);
    if (A.link.some(([k]) => k === b)) return;
    A.link.push([b, l]); B.link.push([a, l]);
  };
  const roadOf = [];
  for (const [ri, r] of (roads || []).entries()) {
    const pts = r.pts || [];
    if (pts.length < 2) continue;
    let prev = -1, left = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) left += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (i > 0 && i < pts.length - 1 && left < GAP) continue;
      left = 0;
      const k = nodes.length;
      nodes.push({ x: pts[i][0], z: pts[i][1], y: heightAt(pts[i][0], pts[i][1]), link: [] });
      roadOf.push(ri);
      if (prev >= 0) link(prev, k);
      prev = k;
    }
  }
  // ほかの道の近い節をつなぐ（分かれ道。升目で探す）
  const CELL = 8, grid = new Map(), key = (gx, gz) => gx * 4096 + gz;
  nodes.forEach((n, i) => {
    const k = key(Math.floor(n.x / CELL), Math.floor(n.z / CELL));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  });
  const near = (x, z, r, fn) => {
    const g0 = Math.floor((x - r) / CELL), g1 = Math.floor((x + r) / CELL), h0 = Math.floor((z - r) / CELL), h1 = Math.floor((z + r) / CELL);
    for (let gx = g0; gx <= g1; gx++) for (let gz = h0; gz <= h1; gz++) for (const i of grid.get(key(gx, gz)) || []) fn(i);
  };
  nodes.forEach((n, i) => near(n.x, n.z, JOIN, (j) => {
    if (roadOf[j] !== roadOf[i] && Math.hypot(nodes[j].x - n.x, nodes[j].z - n.z) <= JOIN && Math.abs(nodes[j].y - n.y) < 1.5) link(i, j);
  }));

  /** a から b へ、まっすぐ歩いて行けるか（崖を上らず、崖から落ちず） */
  function straight(ax, az, bx, bz) {
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.5) return true;
    const n = Math.max(1, Math.ceil(L / STEP)), dx = (bx - ax) / n, dz = (bz - az) / n, st = L / n;
    let h = heightAt(ax, az);
    for (let i = 1; i <= n; i++) {
      const y = heightAt(ax + dx * i, az + dz * i);
      if (y - h > UP * st || h - y > Math.max(DROP, UP * st)) return false;
      h = y;
    }
    return true;
  }

  /** (x, z) の近くの節のうち、まっすぐ行き来できる物（近い順に ENTRY 個まで調べる）。toNode：x,z → 節（false なら 節 → x,z） */
  function entries(x, z, toNode) {
    const list = [];
    for (let r = 16; r <= REACH && list.length < ENTRY; r *= 2) {
      list.length = 0;
      near(x, z, r, (i) => { const d = Math.hypot(nodes[i].x - x, nodes[i].z - z); if (d <= r) list.push([i, d]); });
    }
    list.sort((p, q) => p[1] - q[1]);
    const out = [];
    for (const [i, d] of list.slice(0, ENTRY)) {
      const N = nodes[i];
      if (toNode ? straight(x, z, N.x, N.z) : straight(N.x, N.z, x, z)) out.push([i, d]);
      if (out.length >= 4) break;
    }
    return out;
  }

  /**
   * a から b への道順：[{x, z}, ...]（最後が b）。まっすぐ行ければ [b]。行けなければ null
   */
  function route(ax, az, bx, bz) {
    if (straight(ax, az, bx, bz)) return [{ x: bx, z: bz }];
    if (!nodes.length) return null;
    const from = entries(ax, az, true), to = entries(bx, bz, false);
    if (!from.length || !to.length) return null;
    // ダイクストラ（節は数百なので、並べて一番小さい物を探すだけで足りる）
    const g = new Float64Array(nodes.length).fill(Infinity), prev = new Int32Array(nodes.length).fill(-1), done = new Uint8Array(nodes.length);
    for (const [i, d] of from) g[i] = Math.min(g[i], d);
    const goal = new Map(to);
    let best = -1, bestCost = Infinity;
    for (;;) {
      let u = -1, gu = Infinity;
      for (let i = 0; i < nodes.length; i++) if (!done[i] && g[i] < gu) { gu = g[i]; u = i; }
      if (u < 0 || gu >= bestCost) break;
      done[u] = 1;
      if (goal.has(u) && gu + goal.get(u) < bestCost) { bestCost = gu + goal.get(u); best = u; }
      for (const [v, l] of nodes[u].link) if (!done[v] && gu + l < g[v]) { g[v] = gu + l; prev[v] = u; }
    }
    if (best < 0) return null;
    const path = [];
    for (let u = best; u >= 0; u = prev[u]) path.push({ x: nodes[u].x, z: nodes[u].z });
    path.reverse();
    path.push({ x: bx, z: bz });
    return path;
  }

  return { straight, route, nodes, get size() { return nodes.length; } };
}
