// 垂冰窟（すいひょうくつ）の見た目（2026-12-20。マップの完成の ③）：縦穴と裂け目の岩の壁・ふちと底の細かい地面・底の池・凍った岩の針。
//   形（縦穴・裂け目・池・石段の線）は world/spire-plan.js、石段と古蹟の石の形は world/ruins.js（村の入れ物）。
//   利用者の指示（2026-12-19）：「氷柱のようにとんがっている洞窟の遺跡」「地上からは、それが見える」。
//   針の姿は Claude の案 A「凍った岩の針」（docs/DESIGN.md の ❓。B 鍾乳石・C 光る結晶に替えられる）
//   描画命令：岩の壁・針・地面・池の 4 つ。当たり判定：壁（obstacles の場）と、地面から立つ針（円）
import * as pc from 'playcanvas';
import { createMesh, sceneBudget } from '../core/mesh-utils.js';
import { fbm, createRandom } from '../core/random.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;
const ROCK = [0.56, 0.6, 0.68];     // 冷えた岩（青い灰。質感の画像の黄みを消す）
const DEEP = [0.3, 0.33, 0.4];      // 底の近くの暗い岩
const FROST = [0.86, 0.92, 1.0];    // 霜と氷
const ICE = [0.74, 0.86, 0.98];     // 針の先の氷

/**
 * @param {pc.Application} app
 * @param {object} land world/landform.js（land.spire）
 * @param {{ obstacles: object, terrain: object, sight?: object, rockTex?: object, waterMat?: pc.Material, seed?: number }} o
 */
export function createSpire(app, land, { obstacles, terrain, sight = null, rockTex = null, waterMat = null, seed = 1 }) {
  const SP = land?.spire;
  if (!SP) return null;
  const device = app.graphicsDevice;
  const rand = createRandom(seed + 1301), rnd = () => rand.next();
  const H = terrain.analyticAt;
  // 壁：縦穴と裂け目の中にいる人を、壁の外（岩の中）へ出さない
  obstacles.addField({ resolve: SP.wallResolve });

  // ---- 細かい升目（地面の網の升を 5 つずつに分ける。0.5 m） ----
  const G = SP.grid, N = 5, step = G.cell / N;
  const cells = SP.holedCells();
  const cellKey = (i, j) => i * 4096 + j;
  const holed = new Set(cells.map(([i, j]) => cellKey(i, j)));
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
  for (const [i, j] of cells) { i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
  const NX = (i1 - i0 + 1) * N + 1, NZ = (j1 - j0 + 1) * N + 1;
  const wx = (gx) => -G.half + (i0 * N + gx) * step, wz = (gz) => -G.half + (j0 * N + gz) * step;
  const vid = (gx, gz) => gz * NX + gx;
  const inCell = (gx, gz) => holed.has(cellKey(i0 + Math.floor(gx / N), j0 + Math.floor(gz / N)));   // 細かい升 (gx, gz) の親の升が抜かれているか
  // 細かい頂点の距離の場（升の外の頂点は使わない）
  const SD = new Float32Array(NX * NZ).fill(NaN);
  const used = (gx, gz) => {
    for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const cx = gx + a, cz = gz + b;
      if (cx >= 0 && cz >= 0 && cx < NX - 1 && cz < NZ - 1 && inCell(cx, cz)) return true;
    }
    return false;
  };
  for (let gz = 0; gz < NZ; gz++) for (let gx = 0; gx < NX; gx++) if (used(gx, gz)) SD[vid(gx, gz)] = SP.sd(wx(gx), wz(gz));
  // 抜いた所のふちの頂点：となりの升が抜かれていない（地面の網が描かれる）。高さは網と同じ（升の辺の上で 2 つの角の高さを直線でつなぐ）
  const boundary = (gx, gz) => {
    const ax = gx % N === 0, az = gz % N === 0;
    if (!ax && !az) return false;
    const ci = Math.floor(gx / N), cj = Math.floor(gz / N);
    const near = [];
    if (ax && az) near.push([ci - 1, cj - 1], [ci, cj - 1], [ci - 1, cj], [ci, cj]);
    else if (ax) near.push([ci - 1, cj], [ci, cj]);
    else near.push([ci, cj - 1], [ci, cj]);
    return near.some(([a, b]) => !holed.has(cellKey(i0 + a, j0 + b)));
  };
  const meshHeight = (gx, gz) => {
    const ax = gx % N === 0, az = gz % N === 0, x = wx(gx), z = wz(gz);
    if (ax && az) return H(x, z);
    if (ax) { const zA = wz(Math.floor(gz / N) * N), zB = zA + G.cell, t = (z - zA) / G.cell; return lerp(H(x, zA), H(x, zB), t); }
    const xA = wx(Math.floor(gx / N) * N), xB = xA + G.cell, t = (x - xA) / G.cell;
    return lerp(H(xA, z), H(xB, z), t);
  };
  const grad = (x, z) => {
    const e = 0.05, gx = (SP.sd(x + e, z) - SP.sd(x - e, z)) / (2 * e), gz = (SP.sd(x, z + e) - SP.sd(x, z - e)) / (2 * e), l = Math.hypot(gx, gz) || 1;
    return [gx / l, gz / l];
  };
  /** 距離の場が target になる所まで動かす（ふちへ寄せる） */
  const project = (x, z, target) => {
    for (let k = 0; k < 6; k++) {
      const s = SP.sd(x, z) - target;
      if (Math.abs(s) < 0.004) break;
      const [gx, gz] = grad(x, z);
      x -= gx * s; z -= gz * s;
    }
    return [x, z];
  };

  // ---- 細かい地面：ふち（縦穴の外）と底（中）。地面と同じ質感 ----
  const grd = { positions: [], uvs: [], colors: [], indices: [] };
  const tile = terrain.uvTile || 2;
  const vRim = new Int32Array(NX * NZ).fill(-1), vFloor = new Int32Array(NX * NZ).fill(-1);
  const rockFloor = (x, z, y) => {   // 底の色：霜の降りた砂利と岩（地面の色の a は草の混ぜ方。0.5 で草も落ち葉も出さない）
    const n = fbm(x * 0.4, z * 0.4, seed + 1311), k = 0.62 + 0.3 * n;
    const fr = 0.35 * smooth(0.45, 0.75, n);
    const c = [lerp(ROCK[0] * k, FROST[0], fr), lerp(ROCK[1] * k, FROST[1], fr), lerp(ROCK[2] * k, FROST[2], fr)];
    const wet = y < (SP.pool?.surface ?? 0) + 0.5 ? 0.75 : 1;
    return [c[0] * wet, c[1] * wet, c[2] * wet, 0.5];
  };
  const pushV = (x, y, z, c) => { grd.positions.push(x, y, z); grd.uvs.push(x / tile, z / tile); grd.colors.push(...c); return grd.positions.length / 3 - 1; };
  const rimV = (gx, gz) => {
    const k = vid(gx, gz);
    if (vRim[k] >= 0) return vRim[k];
    let x = wx(gx), z = wz(gz), y;
    const s = SD[k];
    if (s >= 0) y = boundary(gx, gz) ? meshHeight(gx, gz) : H(x, z);
    else { [x, z] = project(x, z, 0); const [nx, nz] = grad(x, z); y = H(x + nx * 0.08, z + nz * 0.08); }
    // ふちの近く（1.6 m）は岩と霜の色にする
    const c = terrain.colorAt(x, z), e = 1 - smooth(0.3, 1.8, Math.max(0, s));
    const r = rockFloor(x, z, y);
    vRim[k] = pushV(x, y + 0.02, z, [lerp(c[0], r[0] * 1.15, e), lerp(c[1], r[1] * 1.15, e), lerp(c[2], r[2] * 1.15, e), lerp(c[3], 0.5, e)]);
    return vRim[k];
  };
  const floorV = (gx, gz) => {
    const k = vid(gx, gz);
    if (vFloor[k] >= 0) return vFloor[k];
    let x = wx(gx), z = wz(gz), y;
    if (SD[k] < 0) y = H(x, z);
    else { [x, z] = project(x, z, 0); const [nx, nz] = grad(x, z); y = H(x - nx * 0.08, z - nz * 0.08); }
    vFloor[k] = pushV(x, y, z, rockFloor(x, z, y));
    return vFloor[k];
  };
  for (let gz = 0; gz < NZ - 1; gz++) for (let gx = 0; gx < NX - 1; gx++) {
    if (!inCell(gx, gz)) continue;
    const q = [[gx, gz], [gx + 1, gz], [gx, gz + 1], [gx + 1, gz + 1]], s = q.map(([a, b]) => SD[vid(a, b)]);
    if (s.some((v) => v >= 0)) { const [a, b, c, d] = q.map(([u, v]) => rimV(u, v)); grd.indices.push(a, c, b, b, c, d); }
    if (s.some((v) => v < 0)) { const [a, b, c, d] = q.map(([u, v]) => floorV(u, v)); grd.indices.push(a, c, b, b, c, d); }
  }

  // ---- 壁：距離の場が 0 の線（細かい升目の上で線を拾い、つないで輪にする） ----
  const EKEY = (kind, gx, gz) => (kind * NZ + gz) * NX + gx;   // kind 0：横の辺 (gx,gz)-(gx+1,gz)、1：縦の辺 (gx,gz)-(gx,gz+1)
  const cross = new Map();   // 辺 → 点
  const adj = new Map();     // 辺 → つながる辺
  const edgePt = (kind, gx, gz) => {
    const key = EKEY(kind, gx, gz);
    if (!cross.has(key)) {
      const a = SD[vid(gx, gz)], b = kind === 0 ? SD[vid(gx + 1, gz)] : SD[vid(gx, gz + 1)], t = a / (a - b);
      const x = wx(gx) + (kind === 0 ? t * step : 0), z = wz(gz) + (kind === 1 ? t * step : 0);
      cross.set(key, project(x, z, 0));
    }
    return key;
  };
  const link = (p, q) => { if (!adj.has(p)) adj.set(p, []); if (!adj.has(q)) adj.set(q, []); adj.get(p).push(q); adj.get(q).push(p); };
  for (let gz = 0; gz < NZ - 1; gz++) for (let gx = 0; gx < NX - 1; gx++) {
    if (!inCell(gx, gz)) continue;
    const c0 = SD[vid(gx, gz)] < 0, c1 = SD[vid(gx + 1, gz)] < 0, c2 = SD[vid(gx + 1, gz + 1)] < 0, c3 = SD[vid(gx, gz + 1)] < 0;
    const id = (c0 ? 1 : 0) | (c1 ? 2 : 0) | (c2 ? 4 : 0) | (c3 ? 8 : 0);
    if (id === 0 || id === 15) continue;
    const E = [() => edgePt(0, gx, gz), () => edgePt(1, gx + 1, gz), () => edgePt(0, gx, gz + 1), () => edgePt(1, gx, gz)];
    const pairs = {
      1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]],
      8: [[2, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[3, 0]],
    }[id];
    for (const [a, b] of pairs) link(E[a](), E[b]());
  }
  const loops = [];
  const seen = new Set();
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let prev = -1, cur = start;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur); loop.push(cross.get(cur));
      const nx = (adj.get(cur) || []).find((k) => k !== prev && !seen.has(k));
      prev = cur; cur = nx;
    }
    if (loop.length > 8) loops.push(loop);
  }

  // 壁の形：輪に沿って 0.7 m ごとの柱。下（底の 0.6 m 下）から上（ふちの地面）まで。岩の中へだけへこませる（人の歩く所へ出さない）
  const wall = { positions: [], uvs: [], colors: [], indices: [] };
  const ROWS = 26, COL = 0.7;
  const columns = [];   // 針を付けるのに使う：{ x, z, nx, nz, top, bot, u }
  for (const loop of loops) {
    const L = [0];
    for (let i = 1; i <= loop.length; i++) L.push(L[i - 1] + Math.hypot(loop[i % loop.length][0] - loop[i - 1][0], loop[i % loop.length][1] - loop[i - 1][1]));
    const total = L[L.length - 1], n = Math.max(8, Math.round(total / COL));
    const base = wall.positions.length / 3;
    let j = 0;
    for (let c = 0; c < n; c++) {
      const u = (c / n) * total;
      while (j < loop.length - 1 && L[j + 1] < u) j++;
      const a = loop[j], b = loop[(j + 1) % loop.length], t = (u - L[j]) / ((L[j + 1] - L[j]) || 1);
      const x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t), [nx, nz] = grad(x, z);
      const top = H(x + nx * 0.08, z + nz * 0.08) + 0.04, floorY = H(x - nx * 0.08, z - nz * 0.08), bot = floorY - 0.6;
      columns.push({ x, z, nx, nz, top, bot: floorY, u });
      for (let r = 0; r <= ROWS; r++) {
        const f = r / ROWS, y = lerp(bot, top, f);
        // へこみ：縦の溝（凍って垂れた筋）・横の層・細かいでこぼこ。上と下の端は 0（ふちと底の地面にそろえる）
        const env = smooth(0, 1.2, y - floorY) * smooth(0, 0.9, top - y);
        const ph = fbm(u * 0.05 + 3, y * 0.025, seed + 1321) * 6;
        const groove = Math.pow(Math.abs(Math.sin(u * 0.85 + ph)), 0.6);
        const strata = 0.5 + 0.5 * Math.sin((y / 3.3 + fbm(u * 0.08, y * 0.05, seed + 1323)) * Math.PI * 2);
        const fine = fbm(u * 0.35, y * 0.35, seed + 1327);
        const d = env * (0.55 * groove + 0.28 * strata * strata + 0.5 * fine);
        wall.positions.push(x + nx * d, y, z + nz * d);
        wall.uvs.push(u / 3, y / 3);
        // 色：底ほど暗い。出っ張った所（溝の間）と上の方は霜で白い。縦に垂れた氷の筋
        const ao = 0.45 + 0.55 * smooth(0, 26, y - floorY);
        const rid = (1 - groove) * env, drip = smooth(0.62, 0.8, fbm(u * 0.6, y * 0.04, seed + 1329));
        const fr = Math.min(1, 0.55 * rid + 0.35 * smooth(top - 9, top, y) + 0.45 * drip);
        const cc = [lerp(lerp(DEEP[0], ROCK[0], ao), FROST[0], fr), lerp(lerp(DEEP[1], ROCK[1], ao), FROST[1], fr), lerp(lerp(DEEP[2], ROCK[2], ao), FROST[2], fr)];
        const k = (0.85 + 0.25 * fine) * (0.6 + 0.4 * ao);
        wall.colors.push(cc[0] * k, cc[1] * k, cc[2] * k, 1);
      }
    }
    // 輪の継ぎ目：最初の柱と同じ形・色で、画像の位置だけ続きにした柱を最後に足す
    // （2026-12-20：前は最後の柱から最初の柱へ画像の位置が端から端へ飛び、0.7 m に画像が押し縮められて、横に流れた筋の帯に見えた）
    for (let r = 0; r <= ROWS; r++) {
      const q = (base + r) * 3, k4 = (base + r) * 4;
      wall.positions.push(wall.positions[q], wall.positions[q + 1], wall.positions[q + 2]);
      wall.uvs.push(total / 3, wall.uvs[(base + r) * 2 + 1]);
      wall.colors.push(wall.colors[k4], wall.colors[k4 + 1], wall.colors[k4 + 2], 1);
    }
    // 面の表が縦穴の中を向くように（輪の向きは拾い方しだいなので、最初の柱で確かめる。法線は形から計算する）
    const Pw = wall.positions, q0 = base * 3, q1 = (base + ROWS + 1) * 3;
    const ax = Pw[q1] - Pw[q0], az = Pw[q1 + 2] - Pw[q0 + 2];   // 輪に沿う向き。× 上 = (−az, 0, ax)
    const inward = -az * -columns[columns.length - n].nx + ax * -columns[columns.length - n].nz > 0;
    for (let c = 0; c < n; c++) {
      const A = base + c * (ROWS + 1), Bc = base + (c + 1) * (ROWS + 1);   // c + 1 = n は継ぎ目の柱
      for (let r = 0; r < ROWS; r++) {
        if (inward) wall.indices.push(A + r, Bc + r, A + r + 1, Bc + r, Bc + r + 1, A + r + 1);
        else wall.indices.push(A + r, A + r + 1, Bc + r, Bc + r, A + r + 1, Bc + r + 1);
      }
    }
  }

  // ---- 凍った岩の針 ----
  const ndl = { positions: [], uvs: [], colors: [], indices: [] };   // 岩の画像を貼る（壁と同じ画像。霜と氷は頂点の色で）
  const v3n = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  /**
   * 針：根元 b、向き d（長さ 1）、長さ L、根元の半径 r。bend：曲がり（横へ m）。iceFrom：根元からどこで氷に変わるか（0〜1）。broken：先が折れている。
   * 面ごとに頂点を分ける（角ばった岩の面で光る）。輪ごとに角の出っぱりを変えて、ねじれた岩のようにする。根元は少し裾を広げる。
   * 2026-12-20：前はなめらかで真っ白な円錐で、作り物の白い棘に見えた → 岩の画像を貼り、根元は岩・上ほど霜と氷・先だけ白くした
   */
  function needle(b, d, L, r, { bend = 0, sides = 6, iceFrom = 0.4, dark = 1, broken = false, ice = 1 } = {}) {
    d = v3n(d);
    const t0 = v3n(Math.abs(d[1]) < 0.9 ? [d[2], 0, -d[0]] : [1, 0, 0]);
    const t1 = [d[1] * t0[2] - d[2] * t0[1], d[2] * t0[0] - d[0] * t0[2], d[0] * t0[1] - d[1] * t0[0]];
    const tw = rnd() * 6.28, small = L < 2.5;
    const rings = small ? [0, 0.3, 0.62, 0.86] : [0, 0.1, 0.28, 0.48, 0.68, 0.86];
    const end = broken ? 0.78 + rnd() * 0.1 : 1;
    let jit = Array.from({ length: sides }, () => 0.72 + 0.5 * rnd());
    const facet = Array.from({ length: sides }, () => 0.7 + 0.3 * rnd());
    const streak = Array.from({ length: sides }, () => (rnd() < 0.3 ? 1 : 0));   // 霜の筋が縦に走る面
    const R = rings.map((f0) => {
      const f = f0 * end;
      const flare = f < 0.12 ? 1 + 0.3 * (1 - f / 0.12) : 1;
      const rr = r * Math.pow(1 - f, 0.95) * flare, bo = bend * f * f, a0 = tw + f * 1.4;
      const c = [b[0] + d[0] * L * f + t0[0] * bo, b[1] + d[1] * L * f + t0[1] * bo, b[2] + d[2] * L * f + t0[2] * bo];
      jit = jit.map((j) => 0.55 * j + 0.45 * (0.7 + 0.55 * rnd()));   // 輪ごとに出っぱりを少しずつ変える
      return Array.from({ length: sides }, (_, i) => {
        const a = a0 + (i / sides) * Math.PI * 2, k = rr * jit[i];
        return [c[0] + (t0[0] * Math.cos(a) + t1[0] * Math.sin(a)) * k, c[1] + (t0[1] * Math.cos(a) + t1[1] * Math.sin(a)) * k, c[2] + (t0[2] * Math.cos(a) + t1[2] * Math.sin(a)) * k];
      });
    });
    // 先：尖る（折れた針は、低い所で斜めに欠けた先）
    const fe = broken ? end + 0.05 : 1;
    const tip = [b[0] + d[0] * L * fe + t0[0] * bend * fe, b[1] + d[1] * L * fe + t0[1] * bend * fe, b[2] + d[2] * L * fe + t0[2] * bend * fe];
    if (broken) { const k = r * 0.35; tip[0] += t0[0] * k; tip[1] += t0[1] * k; tip[2] += t0[2] * k; }
    const col = (f, i) => {   // 根元は暗い岩、上ほど霜と氷、先だけ白い。面ごとに明るさを変える
      const ic = ice * Math.max(smooth(iceFrom - 0.2, iceFrom + 0.3, f), streak[i] * 0.55 * smooth(0.05, 0.4, f));
      const white = ice * smooth(0.82, 1, f) * (broken ? 0.4 : 1), sh = facet[i] * dark;
      const g = lerp(0.62, 1, f);   // 根元は陰る
      // 氷と霜の所は明るく（岩の画像は暗いので、頂点の色を 1 より大きくして打ち消す。2026-12-20：前は台地から見ると黒い岩の柱に見えた）
      const bf = sh * lerp(1, 1.6, Math.max(ic, white));
      return [lerp(lerp(ROCK[0] * g, ICE[0], ic), FROST[0], white) * bf, lerp(lerp(ROCK[1] * g, ICE[1], ic), FROST[1], white) * bf, lerp(lerp(ROCK[2] * g, ICE[2], ic), FROST[2], white) * bf, 1];
    };
    const C = 2 * Math.PI * r, U = (i) => (i / sides) * C / 2.6;   // 画像：1 枚 2.6 m（壁と同じくらいの粒）
    const put = (p, c, u, v) => { ndl.positions.push(p[0], p[1], p[2]); ndl.colors.push(...c); ndl.uvs.push(u, v); return ndl.positions.length / 3 - 1; };
    const V = (f) => (f * L) / 2.6;
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, fa = rings[k] * end, fb = rings[k + 1] * end;
      const A = put(R[k][i], col(fa, i), U(i), V(fa)), Bv = put(R[k][j], col(fa, i), U(i + 1), V(fa)),
        Cc = put(R[k + 1][j], col(fb, i), U(i + 1), V(fb)), E = put(R[k + 1][i], col(fb, i), U(i), V(fb));
      ndl.indices.push(A, Bv, E, Bv, Cc, E);   // 表が外を向く
    }
    const k = rings.length - 1, fk = rings[k] * end;
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      ndl.indices.push(put(R[k][i], col(fk, i), U(i), V(fk)), put(R[k][j], col(fk, i), U(i + 1), V(fk)), put(tip, col(1, i), U(i + 0.5), V(fe)));
    }
  }
  const ST = SP.stairs, thExit = ST.pathAt(ST.length - ST.top / 2).th;
  const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const P0 = (th, r) => [SP.x + Math.cos(th * DEG) * r, SP.z + Math.sin(th * DEG) * r];
  // 石段の高さ（向き θ で、近くを通る段のいちばん高い所。下がる針がこれより 3.4 m 上で止まるように）
  const stairTopAt = (th) => {
    let y = -Infinity;
    for (let k = -1; k <= 2; k++) { const t = th + 360 * k; if (t >= ST.th0 - 4 && t <= ST.th1 + 4) y = Math.max(y, ST.path[Math.max(0, Math.min(ST.path.length - 1, Math.round(t - ST.th0)))].y); }
    return y;
  };
  const stairLowAt = (th) => {   // 向き θ を通る段のいちばん低い所（通らなければ大きな数）
    let y = Infinity;
    for (let k = -1; k <= 2; k++) { const t = th + 360 * k; if (t >= ST.th0 - 4 && t <= ST.th1 + 4) y = Math.min(y, ST.path[Math.max(0, Math.min(ST.path.length - 1, Math.round(t - ST.th0)))].y); }
    return y;
  };
  let nNeedle = 0;
  // (1) ふちの冠：縦穴のまわりの台地から、群れになって外へ開くように立つ大きな針（盆地からも見える）。裂け目と、石段の出口の門のまわりは空ける
  const crown = [];
  const spike = (x, z, L, R0, lean, out, opt = {}) => {
    const y = H(x, z) - 0.6;
    needle([x, y, z], [out[0] * lean, 1, out[1] * lean], L, R0, { bend: (rnd() - 0.5) * L * 0.12, iceFrom: 0.35 + rnd() * 0.25, ...opt });
    obstacles.add(x, z, R0 * 0.72, true); nNeedle++;
    if (sight && L > 3) sight.addCyl(x, z, R0 * 0.6, y, y + L * 0.75);
  };
  const NC = 12;
  for (let k = 0; k < NC; k++) {
    const th = SP.thG + 26 + ((k + 0.5) / NC) * 308 + (rnd() - 0.5) * 12;
    if (angDiff(th, thExit) < 19) continue;
    const toBasin = 1 - angDiff(th, SP.thG) / 180;             // 盆地の側ほど高い
    const main = 6 + rnd() * 5 + 9 * toBasin * toBasin;
    const r0 = SP.Rw(th) + 1.8 + rnd() * 1.8;
    for (let m = 0, M = 4 + Math.floor(rnd() * 4); m < M; m++) {
      const a = th + (m === 0 ? 0 : (rnd() - 0.5) * 18), rr = r0 + (m === 0 ? 0 : (rnd() - 0.3) * 3);
      const [x, z] = P0(a, rr);
      const L = m === 0 ? main : main * (0.22 + 0.45 * rnd()), R0 = 0.45 + L * 0.1;   // 太い根元（前は細い鉛筆のようだった）
      if (SP.sd(x, z) < R0 + 0.3 || !obstacles.isFree(x, z, R0 * 0.8, true)) continue;   // 木・岩・門の柱と重ねない
      const out = [Math.cos(a * DEG), Math.sin(a * DEG)], lean = 0.08 + rnd() * 0.4 + (m === 0 ? 0 : 0.2);
      spike(x, z, L, R0, lean, out, { broken: m > 0 && rnd() < 0.3 });
      if (m === 0) crown.push({ x, z, r: R0, L });
    }
  }
  // 冠の間に散らばる小さい針
  for (let k = 0; k < 16; k++) {
    const th = SP.thG + 24 + rnd() * 312;
    if (angDiff(th, thExit) < 16) continue;
    const [x, z] = P0(th, SP.Rw(th) + 1.2 + rnd() * 4);
    if (SP.sd(x, z) < 0.7 || !obstacles.isFree(x, z, 0.5, true)) continue;
    const L = 0.8 + rnd() * 2.4;
    spike(x, z, L, 0.25 + L * 0.13, 0.2 + rnd() * 0.5, [Math.cos(th * DEG), Math.sin(th * DEG)], { sides: 5, broken: rnd() < 0.3 });
  }
  // (2) ふちから垂れ下がる氷柱（壁に沿って。下を歩く人の頭より上で止める）と、(3) 壁から斜め下へ突き出す針
  for (let c = 0; c < columns.length; c += 3 + Math.floor(rnd() * 5)) {
    const q = columns[c], h = q.top - q.bot;
    if (h < 6) continue;
    const th = Math.atan2(q.z - SP.z, q.x - SP.x) / DEG, inPit = SP.sdPit(q.x, q.z) < 0.3;
    const clear = inPit ? Math.max(q.bot, stairTopAt(th)) : q.bot;
    const room = q.top - clear - 3.4;
    if (room > 1.5) {
      // 長さはまちまち（短い物が多く、ときどき長い物）。半分は横に短い氷柱を添える
      const L = Math.min(room, (rnd() < 0.6 ? 1 + rnd() * 3 : 3 + rnd() * 7) * (0.5 + 0.5 * smooth(4, 20, h)));
      const R0 = 0.2 + L * 0.07;
      needle([q.x + q.nx * 0.25, q.top + 0.3, q.z + q.nz * 0.25], [-q.nx * 0.12, -1, -q.nz * 0.12], L, R0, { sides: 5, bend: (rnd() - 0.5) * 0.6, iceFrom: 0.05, dark: 0.95 });
      nNeedle++;
      if (rnd() < 0.5) {
        const tx = -q.nz, tz = q.nx, o = (rnd() < 0.5 ? -1 : 1) * (0.45 + rnd() * 0.4), L2 = Math.min(room, L * (0.3 + 0.4 * rnd()));
        needle([q.x + q.nx * 0.2 + tx * o, q.top + 0.3, q.z + q.nz * 0.2 + tz * o], [-q.nx * 0.1, -1, -q.nz * 0.1], L2, 0.16 + L2 * 0.07, { sides: 5, iceFrom: 0.05, dark: 0.9 });
        nNeedle++;
      }
    }
    if (rnd() < 0.45 && h > 12) {
      const y = lerp(Math.max(clear + 4, q.bot + 5), q.top - 3, rnd());
      if (y > clear + 4 && y < q.top - 2) {
        const L = 1.5 + rnd() * 3.5;
        needle([q.x + q.nx * 0.4, y, q.z + q.nz * 0.4], [-q.nx, -0.55 - rnd() * 0.4, -q.nz], L, 0.25 + L * 0.1, { sides: 5, iceFrom: 0.3, dark: 0.85, broken: rnd() < 0.3 });
        nNeedle++;
      }
    }
  }
  // (4) 池から立ち上がる大きな針の群れ（縦穴の真ん中の少し奥。石段の下と、落ちる所の真ん中は空ける）
  {
    // 太く低めに（前は 9〜23 m の細い棘で、縦穴の半分の高さまで届く白い棒に見えた）。まわりに小さい針を添える
    const back = SP.thG + 180, M = 6;
    for (let k = 0; k < M; k++) {
      const th = back + (k - (M - 1) / 2) * 30 + (rnd() - 0.5) * 12, r = 2.5 + rnd() * 3.5, [x, z] = P0(th, r);
      const y = H(x, z) - 0.4, L = 5 + rnd() * 8, R0 = 0.7 + L * 0.1;
      needle([x, y, z], [(rnd() - 0.5) * 0.3, 1, (rnd() - 0.5) * 0.3], L, R0, { bend: (rnd() - 0.5) * 1.2, iceFrom: 0.3, broken: rnd() < 0.25 });
      obstacles.add(x, z, R0 * 0.7, true); nNeedle++;
      if (sight) sight.addCyl(x, z, R0 * 0.6, y, y + L * 0.8);
      for (let m = 0; m < 2; m++) {
        const a = rnd() * 6.28, dd = R0 + 0.5 + rnd() * 0.8, sx = x + Math.cos(a) * dd, sz = z + Math.sin(a) * dd, l = 1.5 + rnd() * 2.5;
        needle([sx, H(sx, sz) - 0.3, sz], [Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35], l, 0.3 + l * 0.12, { sides: 5, iceFrom: 0.35, broken: rnd() < 0.3 });
        nNeedle++;
      }
    }
  }
  // (5) 棚と裂け目の底の小さい針（壁ぎわ。真ん中の歩く所は空ける）
  for (let k = 0; k < 40; k++) {
    const q = columns[Math.floor(rnd() * columns.length)];
    if (!q || q.top - q.bot < 2.5) continue;
    const din = 0.35 + rnd() * 0.6, x = q.x - q.nx * din, z = q.z - q.nz * din;
    if (SP.water(x, z)) continue;
    const th = Math.atan2(z - SP.z, x - SP.x) / DEG;
    if (SP.sdPit(x, z) < 0.3 && stairLowAt(th) < q.bot + 4) continue;   // 低い石段の下（針が段を突き抜ける）
    const L = 0.6 + rnd() * 2.2, R0 = 0.2 + L * 0.12, y = H(x, z) - 0.15;
    needle([x, y, z], [-q.nx * 0.25, 1, -q.nz * 0.25], L, R0, { sides: 5, iceFrom: 0.45, broken: rnd() < 0.3 });
    obstacles.add(x, z, R0 * 0.7, true, { y0: y - 1.5, y1: y + L }); nNeedle++;
  }

  // ---- 池の水面（湖と同じ材質：岸の浅い所は透け、深い所は暗い） ----
  const pool = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
  if (waterMat && SP.pool) {
    const SEG = 72, RINGS = [0.35, 0.7, 0.88, 1], S0 = SP.pool.surface;
    const col = (x, z) => { const d = S0 - H(x, z), k = smooth(0.2, 2.5, d); pool.colors.push(lerp(1, 0.42, k), lerp(1, 0.56, k), lerp(0.96, 0.68, k), 0.55 + 0.42 * smooth(0, 0.6, d)); };
    pool.positions.push(SP.x, S0, SP.z); pool.normals.push(0, 1, 0); pool.uvs.push(SP.x / 3, SP.z / 3); col(SP.x, SP.z);
    for (let k = 0; k < SEG; k++) {
      const th = (k / SEG) * 360, R = SP.poolR(th) + 0.45;
      for (const f of RINGS) {
        const [x, z] = P0(th, R * f);
        pool.positions.push(x, S0, z); pool.normals.push(0, 1, 0); pool.uvs.push(x / 3, z / 3); col(x, z);
      }
    }
    const NR = RINGS.length, at = (k, r) => 1 + (k % SEG) * NR + r;
    for (let k = 0; k < SEG; k++) {
      pool.indices.push(0, at(k + 1, 0), at(k, 0));
      for (let r = 0; r < NR - 1; r++) { const a = at(k, r), b = at(k + 1, r), c = at(k, r + 1), d = at(k + 1, r + 1); pool.indices.push(a, b, c, b, d, c); }
    }
  }

  // ---- 質感と形 ----
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(1, 1, 1);
  mat.diffuseVertexColor = true;
  mat.vertexColorGamma = true;
  mat.useMetalness = true; mat.metalness = 0; mat.gloss = 0.34;
  if (rockTex) { mat.diffuseMap = rockTex.diffuse; if (rockTex.normal) mat.normalMap = rockTex.normal; }
  mat.cull = pc.CULLFACE_NONE;
  mat.update();
  // 針：壁と同じ岩の画像（メモリは増えない）に、頂点の色で霜と氷を塗る。壁より少しつやを出し、夜もかすかに青く見えるように
  const iceMat = new pc.StandardMaterial();
  iceMat.diffuse = new pc.Color(1, 1, 1);
  iceMat.diffuseVertexColor = true;
  iceMat.vertexColorGamma = true;
  iceMat.useMetalness = true; iceMat.metalness = 0; iceMat.gloss = 0.55;
  if (rockTex) { iceMat.diffuseMap = rockTex.diffuse; if (rockTex.normal) { iceMat.normalMap = rockTex.normal; iceMat.bumpiness = 0.7; } }
  iceMat.emissive = new pc.Color(0.01, 0.016, 0.024);
  iceMat.cull = pc.CULLFACE_NONE;
  iceMat.update();
  const ents = [];
  const add = (name, geo, m, cast) => {
    if (!geo.indices.length) return 0;
    const e = new pc.Entity(name);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(createMesh(device, geo), m)], castShadows: cast, receiveShadows: true });
    app.root.addChild(e);
    ents.push(e);
    return geo.indices.length / 3;
  };
  const tri = {
    wall: add('spire-wall', wall, mat, false),
    needles: add('spire-needles', ndl, iceMat, true),
    ground: add('spire-ground', grd, terrain.material, false),
    pool: add('spire-pool', pool, waterMat, false),
  };
  const triangles = tri.wall + tri.needles + tri.ground + tri.pool;
  sceneBudget.triangles += triangles;
  return { triangles, tri, needles: nNeedle, loops: loops.length, columns: columns.length, crown, entities: ents };
}
