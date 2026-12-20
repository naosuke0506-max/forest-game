// 廢營（はいえい）の見た目（2026-12-20。マップの完成の ④。形・数・名前は Claude の案 ❓）。置き場所は world/base-plan.js（plan.base）。
//   buildBase：村の入れ物（world/build-kit.js。質感ごとに 1 つの描画命令）に、金網の柱・見張り塔・兵舎・電波塔・発着場・門・土嚢・車止め・道を貯め、
//     床（塔の階段と小屋）・当たり判定・視線を登録する。軍の車は村の小物（world/village-items.js の vehicle。模型は assets/village/military.glb）
//   createBaseFx：金網と鉄条網（透ける絵の板。描画命令 1 つ）と、見張り塔の探照灯の光の筋（夜だけ。塔ごとに 1 つ）（main.js が呼ぶ）
// 人が消えた直後の基地：灯りは点いたまま（地下壕の発電機）・金網はところどころ破れ・車は止めたまま。血や死体は無い
import * as pc from 'playcanvas';
import { obox, prism, v3 } from './build-kit.js';
import { createMesh, sceneBudget } from '../core/mesh-utils.js';
import { createRandom } from '../core/random.js';

const DEG = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const OLIVE = [0.34, 0.37, 0.25], DGREEN = [0.2, 0.25, 0.19], GREY = [0.5, 0.51, 0.52], DARK = [0.16, 0.17, 0.18];
const KHAKI = [0.56, 0.5, 0.36], WHITE = [0.85, 0.85, 0.82], RUST = [0.42, 0.26, 0.16], YELLOW = [0.86, 0.66, 0.1], RED = [0.62, 0.1, 0.08];
const SAND = [0.62, 0.55, 0.4], GALV = [0.62, 0.63, 0.64];
const UP = [0, 1, 0];

/**
 * @returns {{ lamps: object[], links: object, lights: object[], footprints: object[], stat: object } | null}
 */
export function buildBase(B, { base: BP, terrain, obstacles, floors, sight = null, items = null, seed = 1 }) {
  if (!BP) return null;
  const rand = createRandom(seed + 5507), rnd = () => rand.next();
  const H = (x, z) => terrain.heightAt(x, z);
  const lamps = [], footprints = [], beams = [];
  const tri0 = Object.fromEntries(Object.entries(B.parts).map(([k, g]) => [k, g.indices.length / 3]));
  // 金網（mesh）と鉄条網（wire）の板（透ける絵。createBaseFx が 2 つの描画命令で描く）。uv は m（絵 1 枚＝金網 2 m・鉄条網 横 2.4 m）
  const links = { mesh: { positions: [], normals: [], uvs: [], indices: [] }, wire: { positions: [], normals: [], uvs: [], indices: [] } };
  const linkQuad = (kind, p0, p1, p2, p3, n, u0, u1, v0, v1) => {
    const g = links[kind], b = g.positions.length / 3;
    for (const [p, uv] of [[p0, [u0, v0]], [p1, [u1, v0]], [p2, [u1, v1]], [p3, [u0, v1]]]) { g.positions.push(...p); g.normals.push(...n); g.uvs.push(...uv); }
    g.indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };

  // ---- 局所の座標（中心 c、向き yaw：前 f・右 r） ----
  const frameOf = (c, yaw) => {
    const a = yaw * DEG, f = [Math.sin(a), 0, Math.cos(a)], r = [Math.cos(a), 0, -Math.sin(a)];
    return { c, f, r, at: (x, y, z) => [c.x + r[0] * x + f[0] * z, c.y + y, c.z + r[2] * x + f[2] * z], dir: (x, z) => [r[0] * x + f[0] * z, 0, r[2] * x + f[2] * z] };
  };
  /** 局所の箱（真ん中 x, z、底 y0、横 w・高さ h・奥行き d、局所の中で回す rot 度） */
  const lbox = (F, surf, x, y0, z, w, h, d, shade = 1, rot = 0, opts = {}) => {
    const q = rot * DEG, a = F.dir(Math.cos(q), -Math.sin(q)), n = F.dir(Math.sin(q), Math.cos(q));
    obox(B, surf, F.at(x, y0 + h / 2, z), a, UP, n, w, h, d, shade, opts);
  };
  /** 2 つの点の間の棒（多角柱） */
  const rod = (surf, a, b, r, shade = 1, sides = 6) => { const d = v3.sub(b, a), L = Math.hypot(...d); if (L < 1e-4) return; prism(B, surf, v3.mul(v3.add(a, b), 0.5), v3.norm(d), L, r, sides, shade, { caps: false }); };
  const circleLine = (ax, az, bx, bz, r, y0, y1, air = false, gap = 0.4) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / gap));
    for (let i = 0; i <= n; i++) obstacles.add(lerp(ax, bx, i / n), lerp(az, bz, i / n), r, true, { y0, y1, air });
  };
  const yawBox = (x, y0, z, w, d, h, yaw) => sight?.addYawBox(x, y0, z, w, d, h, yaw);

  // =================================================================
  // 金網（崖の縁・西の門の線・東の端）
  // =================================================================
  const F_ = BP.fence, FH = F_.h;
  const inRange = (a, list) => list.some(([a0, a1]) => a >= a0 && a <= a1);
  /** 金網を 1 本の線（点の並び）に張る。点ごとに柱、間に網の板と鉄条網。gaps：張らない間の番号 */
  function fenceLine(pts, { torn = () => false, bent = () => false, gateGap = () => false } = {}) {
    let u = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      // 柱（亜鉛めっきの管）と、上の外へ傾いた腕（鉄条網を載せる）
      const base = [p.x, p.y - 0.2, p.z], top = [p.x, p.y + FH, p.z];
      rod('steel', base, top, 0.045, GALV, 6);
      const nx = p.nx ?? 0, nz = p.nz ?? 0;   // 外向き（崖の方）
      rod('steel', top, [p.x + nx * 0.35, p.y + FH + 0.38, p.z + nz * 0.35], 0.025, GALV, 4);
      obstacles.add(p.x, p.z, 0.12, true, { y0: p.y - 1, y1: p.y + FH + 0.4, air: true });
      if (i === pts.length - 1) break;
      const q = pts[i + 1], L = Math.hypot(q.x - p.x, q.z - p.z);
      const n = v3.norm([q.z - p.z, 0, -(q.x - p.x)]);
      if (gateGap(i)) { u += L; continue; }
      if (torn(i)) {
        // 破れて無い：網は地面に倒れて丸まっている（低い板）。通れる
        const m = [(p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2], d = [(q.x - p.x) / L, 0, (q.z - p.z) / L];
        const a0 = v3.add(m, v3.mul(d, -L * 0.42)), a1 = v3.add(m, v3.mul(d, L * 0.42));
        const out = [nx * 1.6, 0, nz * 1.6];
        linkQuad('mesh', [a0[0], a0[1] + 0.05, a0[2]], [a1[0], a1[1] + 0.05, a1[2]], v3.add([a1[0], a1[1] + 0.35, a1[2]], out), v3.add([a0[0], a0[1] + 0.45, a0[2]], out), UP, u, u + L * 0.84, 0, 0.45);
        u += L;
        continue;
      }
      // 上と下の横の管
      rod('steel', [p.x, p.y + FH - 0.05, p.z], [q.x, q.y + FH - 0.05, q.z], 0.025, GALV, 4);
      const lean = bent(i) ? 0.9 : 0;   // 倒れかけ：上が外（崖の方）へ傾く
      const tp = [p.x + nx * lean, p.y + FH - 0.1, p.z + nz * lean], tq = [q.x + nx * lean, q.y + FH - 0.1, q.z + nz * lean];
      linkQuad('mesh', [p.x, p.y + 0.02, p.z], [q.x, q.y + 0.02, q.z], tq, tp, n, u, u + L, 0, FH - 0.12);
      // 鉄条網（2 枚を X に交差。絵の下の半分）
      const yb = FH + 0.2, hb = 0.32;
      for (const s of [-1, 1]) {
        const o = [nx * (0.16 + s * 0.14), 0, nz * (0.16 + s * 0.14)];
        const pa = v3.add([p.x, p.y + yb - hb, p.z], o), pb = v3.add([q.x, q.y + yb - hb, q.z], o);
        const pc2 = v3.add([q.x, q.y + yb + hb, q.z], v3.mul(o, -1)), pd = v3.add([p.x, p.y + yb + hb, p.z], v3.mul(o, -1));
        linkQuad('wire', pa, pb, pc2, pd, n, u, u + L, 0, 1);
      }
      if (!bent(i)) circleLine(p.x, p.z, q.x, q.z, 0.12, p.y - 1, p.y + FH + 0.4, true, 0.35);
      u += L;
    }
  }
  // 崖の縁に沿う線
  const edgePts = BP.fencePosts.map((p) => {
    const a = p.a * DEG;
    return { x: p.x, z: p.z, y: H(p.x, p.z), a: p.a, nx: -Math.sin(a), nz: -Math.cos(a) };
  });
  fenceLine(edgePts, {
    torn: (i) => inRange((edgePts[i].a + edgePts[i + 1].a) / 2, F_.tears),
    bent: (i) => inRange((edgePts[i].a + edgePts[i + 1].a) / 2, [F_.bent]),
  });
  // 西の門の線と東の端の線（崖の縁から奥の崖まで。半径の向き）
  const radial = (a, r0, r1, step = 2.8) => {
    const n = Math.max(1, Math.round((r1 - r0) / step)), out = [];
    const t = [Math.cos(a * DEG), -Math.sin(a * DEG)];   // 角度が増える向き（西）
    const sgn = a > 140 ? 1 : -1;   // 外（基地の外）の向き
    for (let i = 0; i <= n; i++) { const [x, z] = BP.P(a, lerp(r0, r1, i / n)); out.push({ x, z, y: H(x, z), nx: t[0] * sgn, nz: t[1] * sgn, r: lerp(r0, r1, i / n) }); }
    return out;
  };
  const G = BP.gate;
  // 西の線：ふつうの柱（門の柱から 1 m より近い物は除く）と、門の柱 2 本。門の柱の間は網を張らない
  const westPts = radial(BP.a1, BP.edge(BP.a1) + F_.back, BP.rOut - 0.8).filter((p) => Math.abs(p.r - G.r0) > 1.0 && Math.abs(p.r - G.r1) > 1.0 && !(p.r > G.r0 && p.r < G.r1));
  for (const [r, gate] of [[G.r0, 0], [G.r1, 1]]) { const [x, z] = BP.P(BP.a1, r); westPts.push({ x, z, y: H(x, z), nx: westPts[0].nx, nz: westPts[0].nz, r, gate }); }
  westPts.sort((a, b) => a.r - b.r);
  fenceLine(westPts, { gateGap: (i) => westPts[i].gate === 0 && westPts[i + 1]?.gate === 1 });
  const eastPts = radial(BP.a0, BP.edge(BP.a0) + F_.back, BP.rOut - 1.5);
  fenceLine(eastPts, { torn: (i) => i === 4 });

  // =================================================================
  // 門（太い柱 2 本・遮断機は上がったまま・詰所）
  // =================================================================
  {
    for (const r of [G.r0, G.r1]) {
      const [x, z] = BP.P(BP.a1, r), y = H(x, z);
      const F = frameOf({ x, y, z }, BP.a1);
      lbox(F, 'steel', 0, -0.3, 0, 0.32, 3.4, 0.32, OLIVE);
      lbox(F, 'steel', 0, 3.1, 0, 0.4, 0.1, 0.4, DARK);
      obstacles.add(x, z, 0.3, true, { y0: y - 1, y1: y + 3.2 });
      sight?.addCyl(x, z, 0.2, y - 0.3, y + 3.1);
    }
    // 遮断機：門の柱の内（基地の側）に台。腕は 75 度上がったまま（赤と白の縞）
    const [bx, bz] = BP.P(BP.a1 - 0.45, G.r0 - 0.6), by = H(bx, bz);
    const F = frameOf({ x: bx, y: by, z: bz }, BP.a1 + 90);
    lbox(F, 'steel', 0, 0, 0, 0.45, 1.05, 0.45, WHITE);
    lbox(F, 'steel', 0, 1.05, 0, 0.3, 0.06, 0.3, DARK);
    obstacles.add(bx, bz, 0.35, true, { y0: by - 1, y1: by + 1.1 });
    const piv = F.at(0, 1.0, 0.0), ang = 75 * DEG, dir = v3.norm(v3.add(v3.mul(F.dir(0, 1), Math.cos(ang)), [0, Math.sin(ang), 0]));
    for (let k = 0; k < 8; k++) {
      const a = v3.add(piv, v3.mul(dir, 0.15 + k * 0.68)), b = v3.add(piv, v3.mul(dir, 0.15 + (k + 1) * 0.68));
      rod('paint', a, b, 0.055, k % 2 ? WHITE : RED, 6);
    }
    rod('steel', v3.add(piv, v3.mul(dir, -0.6)), piv, 0.09, DARK, 8);   // 釣り合いの重り
    // 詰所（板の小屋。窓の帯・平らな屋根・扉は開いたまま）
    const Bo = BP.boothAt, FB = frameOf(Bo, Bo.yaw);
    const W = 2.2, D = 2.0, Ht = 2.5;
    lbox(FB, 'concrete', 0, -0.25, 0, W + 0.3, 0.32, D + 0.3, 0.85);
    // 壁：下の 1 m は板、上は窓の帯（暗いガラス）と柱
    lbox(FB, 'steel', 0, 0.07, -D / 2 + 0.04, W, 1.0, 0.08, WHITE);
    lbox(FB, 'steel', 0, 0.07, D / 2 - 0.04, W, 1.0, 0.08, WHITE);
    lbox(FB, 'steel', -W / 2 + 0.04, 0.07, 0, 0.08, 1.0, D, WHITE);
    lbox(FB, 'steel', W / 2 - 0.04, 0.07, -0.45, 0.08, 1.0, D - 0.9, WHITE);   // 扉の所（右の前）を空ける
    for (const [x, z, w, d] of [[0, -D / 2 + 0.04, W, 0.05], [0, D / 2 - 0.04, W, 0.05], [-W / 2 + 0.04, 0, 0.05, D]]) lbox(FB, 'steel', x, 1.07, z, w, 1.05, d, [0.08, 0.1, 0.12]);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lbox(FB, 'steel', x * (W / 2 - 0.05), 0.07, z * (D / 2 - 0.05), 0.1, Ht - 0.07, 0.1, WHITE);
    lbox(FB, 'steel', 0, 2.12, 0, W, 0.45, D, WHITE, 0, { skip: '-n' });
    lbox(FB, 'steel', 0, Ht, 0, W + 0.6, 0.14, D + 0.6, DARK);
    lbox(FB, 'steel', W / 2 + 0.3, 0.07, D / 2 - 0.1, 0.06, 2.0, 0.85, WHITE, 70);   // 開いた扉
    lamps.push({ p: FB.at(W / 2 + 0.05, Ht - 0.15, D / 2 + 0.15), n: [0, -1, 0], kind: 'amber', size: 0.4, flicker: true });
    obstacles.add(Bo.x, Bo.z, Math.hypot(W, D) / 2, true, { y0: Bo.y - 1, y1: Bo.y + Ht });
    yawBox(Bo.x, Bo.y, Bo.z, W, D, Ht, Bo.yaw);
    footprints.push({ x: Bo.x, z: Bo.z, r: 1.8 });
  }

  // =================================================================
  // 見張り塔（4 本の脚・筋交い・小屋・外の鉄の階段・探照灯）
  // =================================================================
  const T = BP.tower;
  for (const t of BP.towers) {
    const F = frameOf(t, t.yaw), FL = T.floor, hc = T.cab / 2, hf = T.foot / 2;
    // 脚と筋交い
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const leg = (cx, cz, y) => { const k = y / FL; return F.at(cx * lerp(hf, hc - 0.1, k), y, cz * lerp(hf, hc - 0.1, k)); };
    for (const [cx, cz] of corners) {
      rod('steel', leg(cx, cz, -0.3), leg(cx, cz, FL), 0.09, DGREEN, 6);
      lbox(F, 'concrete', cx * hf, -0.4, cz * hf, 0.6, 0.55, 0.6, 0.85);   // 足の台
      const p = leg(cx, cz, 0);
      obstacles.add(p[0], p[2], 0.15, true, { y0: t.y - 1, y1: t.y + FL - 0.2 });
      sight?.addCyl(p[0], p[2], 0.1, t.y - 0.3, t.y + FL);
    }
    for (let e = 0; e < 4; e++) {
      const [ax, az] = corners[e], [bx, bz] = corners[(e + 1) % 4];
      for (const [y0, y1] of [[0.2, FL / 2], [FL / 2, FL - 0.2]]) {
        rod('steel', leg(ax, az, y0), leg(bx, bz, y1), 0.04, DGREEN, 4);
        rod('steel', leg(bx, bz, y0), leg(ax, az, y1), 0.04, DGREEN, 4);
      }
      rod('steel', leg(ax, az, FL / 2), leg(bx, bz, FL / 2), 0.05, DGREEN, 4);
    }
    // 小屋：床・低い壁（板）・柱・屋根。後ろ（階段の側）の右に戸口
    lbox(F, 'wood', 0, FL - 0.16, 0, T.cab + 0.3, 0.16, T.cab + 0.3, 0.85);
    const wallH = 1.05, door = [0.25, 1.55];   // 後ろの壁の戸口（x の範囲）
    lbox(F, 'wood', 0, FL, hc, T.cab, wallH, 0.08, 0.8);                      // 前（崖の方）
    lbox(F, 'wood', -hc, FL, 0, 0.08, wallH, T.cab, 0.8);
    lbox(F, 'wood', hc, FL, 0, 0.08, wallH, T.cab, 0.8);
    lbox(F, 'wood', (-hc + door[0]) / 2, FL, -hc, door[0] + hc, wallH, 0.08, 0.8);
    lbox(F, 'wood', (door[1] + hc) / 2, FL, -hc, hc - door[1], wallH, 0.08, 0.8);
    for (const [cx, cz] of corners) lbox(F, 'steel', cx * (hc - 0.05), FL, cz * (hc - 0.05), 0.1, T.roof, 0.1, DGREEN);
    lbox(F, 'steel', 0, FL + T.roof, 0, T.cab + 0.8, 0.12, T.cab + 0.8, DARK);
    lbox(F, 'steel', 0, FL + T.roof + 0.12, 0, T.cab + 0.4, 0.18, T.cab + 0.4, OLIVE);
    // 小屋の中の電球と、探照灯（前の左の角の台）
    lamps.push({ p: F.at(0, FL + T.roof - 0.1, 0), n: [0, -1, 0], kind: 'amber', size: 0.35, flicker: false });
    {
      // 前の左の角の柱の上（目の高さより上に置き、小屋の中から外を見るのをふさがない）
      const sp = F.at(-hc + 0.2, FL + wallH, hc - 0.2);
      prism(B, 'steel', [sp[0], sp[1] + 0.45, sp[2]], UP, 0.9, 0.05, 6, DARK);
      const head = F.at(-hc + 0.2, FL + wallH + 1.05, hc - 0.2), fwd = F.dir(0, 1);
      prism(B, 'steel', v3.add(head, v3.mul(fwd, -0.08)), fwd, 0.42, 0.19, 14, DARK);
      prism(B, 'steel', v3.add(head, v3.mul(fwd, 0.15)), fwd, 0.05, 0.22, 14, GREY, { capShade: [1.0, 0.98, 0.9] });   // 前の縁とガラス
      rod('steel', F.at(-hc + 0.2 - 0.2, FL + wallH + 0.9, hc - 0.2), F.at(-hc + 0.2 + 0.2, FL + wallH + 0.9, hc - 0.2), 0.03, DARK, 4);   // 支えの腕
      beams.push({ p: v3.add(head, v3.mul(fwd, 0.3)), yaw: t.yaw, sweep: 32, phase: t.a * 0.37 });
    }
    // 床（小屋）と当たり判定（低い壁・戸口を空ける）
    floors.addFloor({ cx: t.x, cz: t.z, yaw: t.yaw, hw: hc, hd: hc, y: t.y + FL });
    const wallRing = (pts) => { for (let i = 0; i < pts.length - 1; i++) { const a = F.at(pts[i][0], 0, pts[i][1]), b = F.at(pts[i + 1][0], 0, pts[i + 1][1]); circleLine(a[0], a[2], b[0], b[2], 0.08, t.y + FL - 0.4, t.y + FL + 1.6, false, 0.25); } };
    wallRing([[door[0], -hc], [-hc, -hc], [-hc, hc], [hc, hc], [hc, -hc], [door[1], -hc]]);
    for (const [x, z, w, d] of [[0, hc, T.cab, 0.1], [-hc, 0, 0.1, T.cab], [hc, 0, 0.1, T.cab]]) {
      const c = F.at(x, 0, z);
      yawBox(c[0], t.y + FL, c[2], w, d, wallH, t.yaw);
    }
    { const c = F.at(0, 0, 0); yawBox(c[0], t.y + FL + T.roof, c[2], T.cab + 0.8, T.cab + 0.8, 0.3, t.yaw); yawBox(c[0], t.y + FL - 0.16, c[2], T.cab + 0.3, T.cab + 0.3, 0.16, t.yaw); }
    // 鉄の階段：後ろの戸口から外（崖の反対）へ下りる。踏み板・両側の桁・手すり
    const sx = (door[0] + door[1]) / 2, sw = door[1] - door[0], z1 = -hc - 0.02, z0 = z1 - T.run;
    const nSteps = Math.round(FL / 0.25);
    for (const s of [-1, 1]) {
      const x = sx + s * (sw / 2 + 0.04);
      rod('steel', F.at(x, -0.05, z0), F.at(x, FL - 0.05, z1), 0.06, DGREEN, 4);
      rod('steel', F.at(x, 0.95, z0 + 0.1), F.at(x, FL + 0.95, z1), 0.025, YELLOW.map((c) => c * 0.8), 5);
      for (let k = 0; k <= 4; k++) { const z = lerp(z0 + 0.1, z1, k / 4), y = lerp(0, FL, k / 4); rod('steel', F.at(x, y, z), F.at(x, y + 0.95, z), 0.022, GALV, 4); }
    }
    for (let k = 1; k <= nSteps; k++) {
      const y = (FL * k) / nSteps, z = lerp(z0, z1, k / nSteps);
      lbox(F, 'steel', sx, y - 0.04, z - 0.12, sw, 0.04, 0.26, GALV);
    }
    { const c = F.at(sx, 0, (z0 + z1) / 2); floors.addRamp({ cx: c[0], cz: c[2], yaw: t.yaw, hw: sw / 2, hd: T.run / 2, y0: t.y, y1: t.y + FL }); }
    // 階段の手すりの当たり判定（階段の上にいる人だけ：高さごとに区切る）
    for (let k = 0; k < 6; k++) {
      const za = lerp(z0, z1, k / 6), zb = lerp(z0, z1, (k + 1) / 6), ya = lerp(0, FL, k / 6), yb = lerp(0, FL, (k + 1) / 6);
      for (const s of [-1, 1]) {
        const x = sx + s * (sw / 2 + 0.12), a = F.at(x, 0, za), b = F.at(x, 0, zb);
        circleLine(a[0], a[2], b[0], b[2], 0.1, t.y + Math.max(ya, 0.5), t.y + yb + 1.2, true, 0.3);
      }
    }
    // 塔の足もとの土嚢（前に L の字）
    sandbagWall(frameOf(t, t.yaw), 0, hf + 0.5, 3.6, 4, 0, -1.2);
    footprints.push({ x: t.x, z: t.z, r: hf + 1 });
  }

  // =================================================================
  // 兵舎（かまぼこ形。下に低い壁・波板の丸い屋根・両端に壁。前の扉は開いて入れる）
  // =================================================================
  const HU = BP.hut;
  for (const [hi, h] of BP.huts.entries()) {
    const F = frameOf(h, h.yaw), R = HU.r, KN = HU.knee, L = HU.len, hl = L / 2;
    const prof = [];   // 横の切り口（x, y）：右の下 → 右の壁の上 → 弧 → 左の壁の上 → 左の下
    prof.push([R, 0], [R, KN]);
    const NA = 64;   // 波板の筋（1 本 16 cm ほど）
    for (let i = 1; i < NA; i++) { const a = (Math.PI * i) / NA; prof.push([R * Math.cos(a), KN + R * Math.sin(a)]); }
    prof.push([-R, KN], [-R, 0]);
    // 外の面と中の面（波板：辺ごとに明るさを交互に）。長さの向きは 4 つに分けて、錆の斑
    const NZ = 4;
    for (const side of [1, -1]) {
      const v = [], idx = [];
      for (let j = 0; j < prof.length - 1; j++) {
        const [x0, y0] = prof[j], [x1, y1] = prof[j + 1];
        const nx = y1 - y0, ny = -(x1 - x0), nl = Math.hypot(nx, ny);
        const nLoc = [(nx / nl) * side, (ny / nl) * side];
        const n = v3.add(v3.mul(F.dir(1, 0), nLoc[0]), [0, nLoc[1], 0]);
        for (let k = 0; k < NZ; k++) {
          const za = -hl + (L * k) / NZ, zb = za + L / NZ;
          const rust = side > 0 ? 0.86 + 0.14 * Math.sin(j * 0.19 + k * 2.3 + hi * 1.7) : 0.6;   // 錆の斑は大きく（筋ごとに変えると縞に見えた）
          const c = (j % 2 ? 0.74 : 1.0) * rust;
          const col = side > 0 ? [OLIVE[0] * c * 0.85, OLIVE[1] * c * 0.85, OLIVE[2] * c * 0.85] : [0.45 * c, 0.44 * c, 0.4 * c];
          const b0 = v.length;
          for (const [x, y, z] of [[x0, y0, za], [x1, y1, za], [x1, y1, zb], [x0, y0, zb]]) v.push({ p: F.at(x, y, z), n, uv: [j * 0.3, z], c: col });
          idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
        }
      }
      // 外の面は 0.05 外へ（中の面と重ならない）
      if (side > 0) for (const q of v) { q.p = v3.add(q.p, v3.mul(q.n, 0.05)); }
      B.tris('steel', v, idx);
    }
    // 両端の壁（木の板）：前は扉の口と窓 2 つ、後ろは閉じた扉と窓
    const halfW = (y) => (y <= KN ? R : Math.sqrt(Math.max(0, R * R - (y - KN) ** 2)));
    const endWall = (z, front) => {
      const holes = front ? [[-0.8, 0.8, 0, 2.2]] : [];
      holes.push([-2.3, -1.4, 1.4, 2.25], [1.4, 2.3, 1.4, 2.25]);
      const ys = [0, 1.4, 2.2, 2.25];
      for (let i = 1; i <= 8; i++) ys.push(Math.min(KN + R, 2.25 + ((KN + R - 2.25) * i) / 8));
      const nn = F.dir(0, Math.sign(z));
      for (let i = 0; i < ys.length - 1; i++) {
        const yb = ys[i], yt = ys[i + 1];
        if (yt - yb < 1e-3) continue;
        const wb = halfW(yb), wt = halfW(yt), ym = (yb + yt) / 2;
        let cuts = holes.filter((q) => ym > q[2] && ym < q[3]).map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0]);
        let x = -Infinity;
        const runs = [];
        for (const [c0, c1] of cuts) { runs.push([x, c0]); x = c1; }
        runs.push([x, Infinity]);
        for (const [x0, x1] of runs) {
          const L0b = x0 === -Infinity ? -wb : x0, L0t = x0 === -Infinity ? -wt : x0, L1b = x1 === Infinity ? wb : x1, L1t = x1 === Infinity ? wt : x1;
          B.slope('wood', F.at(L0b, yb, z), F.at(L1b, yb, z), F.at(L1t, yt, z), F.at(L0t, yt, z), nn, 0.62, [L0b + 5, yb]);
        }
      }
      // 窓のガラス（暗い）・枠
      for (const [x0, x1, y0, y1] of holes.slice(front ? 1 : 0)) {
        lbox(F, 'steel', (x0 + x1) / 2, y0, z, x1 - x0, y1 - y0, 0.04, [0.06, 0.08, 0.1]);
        lbox(F, 'wood', (x0 + x1) / 2, y0 - 0.06, z + Math.sign(z) * 0.06, x1 - x0 + 0.15, 0.06, 0.14, 0.7);
      }
      if (front) {
        lbox(F, 'wood', 0.8 + 0.42, 0, z + 0.62, 0.05, 2.15, 0.85, 0.55, 80);   // 開いた扉
        lamps.push({ p: F.at(0, 2.5, z + 0.12), n: F.dir(0, 1), kind: 'amber', size: 0.35, flicker: hi === 1 });
        lbox(F, 'steel', 0, 2.42, z + 0.08, 0.24, 0.16, 0.16, DARK);
      } else lbox(F, 'wood', 0, 0, z - 0.04, 1.5, 2.1, 0.06, 0.5);
    };
    endWall(hl, true);
    endWall(-hl, false);
    // 床（コンクリートの台。少し高い）と、入口の段
    lbox(F, 'slab', 0, -0.3, 0, 2 * R + 0.5, 0.45, L + 0.5, 0.85);
    lbox(F, 'concrete', 0, -0.3, hl + 0.55, 2.0, 0.3, 0.6, 0.8);
    floors.addFloor({ cx: h.x, cz: h.z, yaw: h.yaw, hw: R + 0.2, hd: hl + 0.25, y: h.y + 0.15 });
    // 中：二段の寝台（左右に 3 つずつ）・真ん中の机と長椅子・薪の暖炉と屋根へ抜ける煙突
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const z = -hl + 2.2 + k * 3.2, x = s * (R - 0.75);
      for (const [cx, cz] of [[-0.42, -0.95], [0.42, -0.95], [-0.42, 0.95], [0.42, 0.95]]) lbox(F, 'steel', x + cx, 0.15, z + cz, 0.05, 1.75, 0.05, OLIVE);
      for (const y of [0.55, 1.45]) {
        lbox(F, 'steel', x, 0.15 + y, z, 0.9, 0.05, 1.95, OLIVE);
        lbox(F, 'cloth', x, 0.2 + y, z, 0.84, 0.12, 1.85, [0.5, 0.48, 0.42]);                           // 敷布団
        lbox(F, 'cloth', x, 0.32 + y, z - 0.72, 0.6, 0.1, 0.32, [0.78, 0.77, 0.72]);                  // 枕
        if (rnd() < 0.75) lbox(F, 'cloth', x + (rnd() - 0.5) * 0.08, 0.32 + y, z + 0.25, 0.86, 0.05, 1.2, [0.24, 0.27, 0.18], (rnd() - 0.5) * 12);   // 毛布（めくれたまま）
      }
      const c = F.at(x, 0, z);
      obstacles.add(c[0], c[2], 0.6, true, { y0: h.y - 1, y1: h.y + 2 });
    }
    lbox(F, 'wood', 0, 0.15 + 0.72, 1.0, 0.9, 0.05, 2.6, 0.8);
    for (const [cx, cz] of [[-0.4, -0.2], [0.4, -0.2], [-0.4, 2.2], [0.4, 2.2]]) lbox(F, 'wood', cx, 0.15, cz, 0.06, 0.72, 0.06, 0.7);
    for (const s of [-1, 1]) lbox(F, 'wood', s * 0.75, 0.15 + 0.42, 1.0, 0.3, 0.05, 2.4, 0.7);
    { const c = F.at(0, 0, 1.0); obstacles.add(c[0], c[2], 0.7, true, { y0: h.y - 1, y1: h.y + 1 }); }
    {
      const c = F.at(0, 0.15, -2.2);
      prism(B, 'steel', [c[0], c[1] + 0.4, c[2]], UP, 0.8, 0.32, 10, DARK);
      rod('steel', [c[0], c[1] + 0.8, c[2]], [c[0], c[1] + KN + R + 0.6, c[2]], 0.08, DARK, 8);
      obstacles.add(c[0], c[2], 0.45, true, { y0: h.y - 1, y1: h.y + 1.2 });
    }
    lamps.push({ p: F.at(0, KN + R - 0.25, 3.2), n: [0, -1, 0], kind: 'white', size: 0.5, flicker: false });
    lamps.push({ p: F.at(0, KN + R - 0.25, -3.2), n: [0, -1, 0], kind: 'white', size: 0.5, flicker: hi === 0 });
    // 当たり判定：長い壁 2 本（下の壁の所）と両端（前は扉を空ける）
    for (const s of [-1, 1]) { const a = F.at(s * (R - 0.1), 0, -hl), b = F.at(s * (R - 0.1), 0, hl); circleLine(a[0], a[2], b[0], b[2], 0.25, h.y - 1, h.y + KN + R, false, 0.4); }
    for (const [z, front] of [[hl, true], [-hl, false]]) {
      const segs = front ? [[-R, -0.85], [0.85, R]] : [[-R, R]];
      for (const [x0, x1] of segs) { const a = F.at(x0, 0, z), b = F.at(x1, 0, z); circleLine(a[0], a[2], b[0], b[2], 0.2, h.y - 1, h.y + KN + R, false, 0.35); }
    }
    // 視線：横の壁・屋根（4 枚の斜めの箱）・両端
    if (sight) {
      for (let k = 0; k < 6; k++) {
        const a0 = (Math.PI * k) / 6, a1 = (Math.PI * (k + 1)) / 6, am = (a0 + a1) / 2;
        const cx = R * Math.cos(am), cy = KN + R * Math.sin(am);
        const w = 2 * R * Math.sin(Math.PI / 12) + 0.1;
        const tan = [-Math.sin(am), Math.cos(am)];
        const c = F.at(cx, cy, 0), a = v3.add(v3.mul(F.dir(1, 0), tan[0]), [0, tan[1], 0]);
        const nrm = v3.add(v3.mul(F.dir(1, 0), Math.cos(am)), [0, Math.sin(am), 0]);
        sight.addBox(c, a, nrm, F.dir(0, 1), w, 0.12, L);
      }
      for (const s of [-1, 1]) { const c = F.at(s * R, 0, 0); yawBox(c[0], h.y, c[2], 0.15, L, KN, h.yaw); }
      for (const z of [-hl, hl]) {
        if (z > 0) { for (const s of [-1, 1]) { const c = F.at(s * (R + 0.85) / 2, 0, z); yawBox(c[0], h.y, c[2], R - 0.85, 0.1, KN + R * 0.8, h.yaw); } const c = F.at(0, 0, z); yawBox(c[0], h.y + 2.2, c[2], 1.7, 0.1, KN + R - 2.2, h.yaw); }
        else { const c = F.at(0, 0, z); yawBox(c[0], h.y, c[2], 2 * R, 0.1, KN + R * 0.8, h.yaw); }
      }
    }
    footprints.push({ x: h.x, z: h.z, r: hl + 1 });
  }

  // =================================================================
  // 電波塔（三角の格子・赤い灯・支線）と機械の小屋
  // =================================================================
  {
    const M = BP.mastAt, MH = BP.mast.h, r0 = 0.85, r1 = 0.32;
    const legAt = (i, y) => { const a = (i / 3) * Math.PI * 2 + M.a * DEG, r = lerp(r0, r1, y / MH); return [M.x + Math.cos(a) * r, M.y + y, M.z + Math.sin(a) * r]; };
    for (let i = 0; i < 3; i++) rod('steel', legAt(i, -0.2), legAt(i, MH), 0.05, [0.75, 0.75, 0.76], 4);
    const lev = 1.5;
    for (let y = 0; y < MH - 0.1; y += lev) for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      rod('steel', legAt(i, y), legAt(j, Math.min(MH, y + lev)), 0.02, [0.7, 0.7, 0.72], 3);
      rod('steel', legAt(i, y), legAt(j, y), 0.02, [0.7, 0.7, 0.72], 3);
    }
    // 赤白の帯（上と真ん中）
    for (const yy of [MH * 0.5, MH - 2]) for (let i = 0; i < 3; i++) rod('paint', legAt(i, yy), legAt(i, yy + 1.4), 0.06, RED, 4);
    // 受け皿 2 つと、上の棒
    for (const [yy, a] of [[MH - 5, 40], [MH - 8, 200]]) {
      const p = [M.x, M.y + yy, M.z], d = [Math.cos(a * DEG), 0, Math.sin(a * DEG)];
      prism(B, 'steel', v3.add(p, v3.mul(d, 0.7)), d, 0.25, 0.55, 12, WHITE);
    }
    rod('steel', [M.x, M.y + MH, M.z], [M.x, M.y + MH + 3, M.z], 0.04, GREY, 4);
    lamps.push({ p: [M.x, M.y + MH + 3.1, M.z], n: UP, kind: 'red', size: 0.55, flicker: false, blink: true });
    lamps.push({ p: [M.x + 0.4, M.y + MH * 0.5 + 0.7, M.z], n: UP, kind: 'red', size: 0.4, flicker: false, blink: true });
    obstacles.add(M.x, M.z, 1.0, true, { y0: M.y - 1, y1: M.y + MH });
    sight?.addCyl(M.x, M.z, 0.3, M.y, M.y + MH);
    lbox(frameOf(M, 0), 'concrete', 0, -0.3, 0, 2.4, 0.5, 2.4, 0.85);
    // 機械の小屋（コンクリートの箱・鉄の扉・屋根の上の冷やす機械）
    const S = BP.shedAt, FS = frameOf(S, S.yaw);
    lbox(FS, 'concrete', 0, -0.3, 0, 3.4, 3.0, 2.6, 0.82);
    lbox(FS, 'steel', 0.6, 0, 1.31, 1.0, 2.1, 0.06, OLIVE);
    lbox(FS, 'steel', -0.9, 2.7, 0, 1.0, 0.6, 0.8, GREY);
    lbox(FS, 'steel', 0.6, 2.25, 1.38, 0.22, 0.15, 0.15, DARK);
    lamps.push({ p: FS.at(0.6, 2.2, 1.48), n: FS.dir(0, 1), kind: 'white', size: 0.35, flicker: false });
    rod('steel', FS.at(-1.6, 2.3, 0), [M.x, M.y + 2.3, M.z], 0.05, DARK, 4);   // 線の管
    obstacles.add(S.x, S.z, 1.9, true, { y0: S.y - 1, y1: S.y + 2.7 });
    yawBox(S.x, S.y - 0.3, S.z, 3.4, 2.6, 3.0, S.yaw);
    footprints.push({ x: S.x, z: S.z, r: 2.2 }, { x: M.x, z: M.z, r: 1.5 });
  }

  // =================================================================
  // ヘリの発着場（四角いコンクリート・白い輪と H・四隅の黄色）
  // =================================================================
  {
    const C = BP.padC, F = frameOf(C, C.yaw), hp = BP.pad.half, y = 0.04;
    const v = [], idx = [], N = 6;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = lerp(-hp, hp, i / N), z = lerp(-hp, hp, j / N), p = F.at(x, 0, z);
      p[1] = H(p[0], p[2]) + y;
      v.push({ p, n: UP, uv: [p[0], p[2]], c: 0.9 - 0.06 * ((i + j) % 2) });
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.push(a, a + N + 1, a + N + 2, a, a + N + 2, a + 1); }
    B.tris('slab', v, idx);
    const yy = (x, z) => { const p = F.at(x, 0, z); return H(p[0], p[2]) + y + 0.012; };
    const ring = [], ri = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      for (const r of [4.6, 5.0]) { const x = Math.cos(a) * r, z = Math.sin(a) * r, p = F.at(x, 0, z); p[1] = yy(x, z); ring.push({ p, n: UP, uv: [0, 0], c: WHITE }); }
    }
    for (let i = 0; i < 40; i++) { const a = i * 2; ri.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    B.tris('paint', ring, ri);
    const flat = (x0, z0, x1, z1, col) => { const ps = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => { const p = F.at(x, 0, z); p[1] = yy(x, z); return { p, n: UP, uv: [0, 0], c: col }; }); B.tris('paint', ps, [0, 1, 2, 0, 2, 3]); };
    flat(-1.5, -2.2, -0.95, 2.2, WHITE); flat(0.95, -2.2, 1.5, 2.2, WHITE); flat(-0.95, -0.28, 0.95, 0.28, WHITE);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { flat(sx * hp - (sx > 0 ? 1.2 : 0), sz * hp - (sz > 0 ? 0.25 : 0), sx * hp + (sx < 0 ? 1.2 : 0), sz * hp + (sz < 0 ? 0.25 : 0), YELLOW); }
  }

  // =================================================================
  // 道（門から縦坑舎の前まで。コンクリートの舗装・地面に沿わせる）
  // =================================================================
  {
    const R = BP.road, W = BP.roadW, v = [], idx = [];
    let u = 0, prev = null;
    const pts = [];
    for (let i = 0; i < R.length - 1; i++) {
      const [ax, az] = R[i], [bx, bz] = R[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 1.5));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) pts.push([lerp(ax, bx, k / n), lerp(az, bz, k / n)]);
    }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l;
      if (prev) u += Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]);
      prev = pts[i];
      for (let j = 0; j <= 4; j++) {
        const s = lerp(-W, W, j / 4), x = pts[i][0] + nx * s, z = pts[i][1] + nz * s;
        v.push({ p: [x, H(x, z) + 0.05, z], n: UP, uv: [s, u], c: 0.78 + 0.08 * Math.sin(u * 0.7 + j) });
      }
    }
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j; idx.push(a, a + 5, a + 6, a, a + 6, a + 1); }
    B.tris('slab', v, idx);
  }

  // =================================================================
  // 土嚢・車止め・投光器・樽と木箱・軍の車
  // =================================================================
  /** 土嚢の壁：F の局所で、真ん中 (x, z)・長さ len（横）・段 rows・両端の袖 wings（前へ）・回す rot */
  function sandbagWall(F, x, z, len, rows, rot = 0, wings = 0) {
    const bagL = 0.56, bagH = 0.17, bagD = 0.34;
    const put = (lx, lz, ry) => {
      const q = rot * DEG, px = x + lx * Math.cos(q) + lz * Math.sin(q), pz = z - lx * Math.sin(q) + lz * Math.cos(q);
      const p = F.at(px, 0, pz), y0 = H(p[0], p[2]) - F.c.y - 0.04;
      lbox(F, 'cloth', px, y0 + ry * bagH, pz, bagL - 0.03, bagH, bagD, SAND.map((c) => c * (0.85 + 0.2 * rnd())), rot + (rnd() - 0.5) * 8);
    };
    const run = (x0, z0, x1, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / bagL));
      for (let r = 0; r < rows; r++) for (let i = 0; i < n - (r % 2); i++) { const k = (i + 0.5 + (r % 2) * 0.5) / n; put(lerp(x0, x1, k), lerp(z0, z1, k), r); }
      const q = rot * DEG;
      const A = F.at(x + x0 * Math.cos(q) + z0 * Math.sin(q), 0, z - x0 * Math.sin(q) + z0 * Math.cos(q)), Bq = F.at(x + x1 * Math.cos(q) + z1 * Math.sin(q), 0, z - x1 * Math.sin(q) + z1 * Math.cos(q));
      const y = H(A[0], A[2]);
      circleLine(A[0], A[2], Bq[0], Bq[2], 0.25, y - 1, y + rows * bagH, false, 0.35);
      if (sight) { const m = [(A[0] + Bq[0]) / 2, (A[2] + Bq[2]) / 2], yawL = Math.atan2(Bq[0] - A[0], Bq[2] - A[2]) / DEG; yawBox(m[0], y - 0.05, m[1], bagD, L, rows * bagH, yawL); }
    };
    run(-len / 2, 0, len / 2, 0);
    if (wings) { const s = Math.sign(wings) * 0.15; run(-len / 2, s, -len / 2 - 0.3, wings); run(len / 2, s, len / 2 + 0.3, wings); }
  }
  for (const s of BP.bags) { const c = BP.at(s.a, s.r, s.rot); sandbagWall(frameOf(c, c.yaw), 0, 0, s.len, s.rows, 0, s.wings); }
  // 車止め（コンクリートの台形）
  for (const [a, r, rot] of BP.jersey) {
    const c = BP.at(a, r, rot), F = frameOf(c, c.yaw), L = 3.0;
    const prof = [[-0.3, 0], [0.3, 0], [0.12, 0.3], [0.08, 0.81], [-0.08, 0.81], [-0.12, 0.3]];
    const y0 = -0.06;
    for (let i = 0; i < prof.length; i++) {
      const [x0, ya] = prof[i], [x1, yb] = prof[(i + 1) % prof.length];
      const nn = v3.norm(v3.add(v3.mul(F.dir(1, 0), yb - ya), [0, -(x1 - x0), 0]));
      B.slope('concrete', F.at(x0, y0 + ya, -L / 2), F.at(x1, y0 + yb, -L / 2), F.at(x1, y0 + yb, L / 2), F.at(x0, y0 + ya, L / 2), nn, 0.85);
    }
    for (const z of [-L / 2, L / 2]) B.tris('concrete', prof.map(([x, y]) => ({ p: F.at(x, y0 + y, z), n: F.dir(0, Math.sign(z)), uv: [x, y], c: 0.75 })), [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
    lbox(F, 'paint', 0, y0 + 0.55, 0, 0.27, 0.1, 0.9, [0.9, 0.6, 0.1], 0, { skip: '-b' });
    const a0 = F.at(0, 0, -L / 2 + 0.3), a1 = F.at(0, 0, L / 2 - 0.3);
    circleLine(a0[0], a0[2], a1[0], a1[2], 0.33, c.y - 1, c.y + 0.85, false, 0.5);
    yawBox(c.x, c.y - 0.06, c.z, 0.5, L, 0.82, c.yaw);
  }
  // 投光器の柱（夜は灯る）
  for (const [a, r] of BP.lights) {
    const c = BP.at(a, r), y = c.y;
    rod('steel', [c.x, y - 0.3, c.z], [c.x, y + 7.6, c.z], 0.09, GALV, 6);
    const F = frameOf(c, a + 180);   // 灯の向き：内（崖の方）
    rod('steel', F.at(-0.7, 7.5, 0), F.at(0.7, 7.5, 0), 0.04, GALV, 4);
    for (const s of [-1, 1]) {
      lbox(F, 'steel', s * 0.6, 7.25, 0.1, 0.5, 0.3, 0.2, DARK, 0);
      lamps.push({ p: F.at(s * 0.6, 7.35, 0.25), n: v3.norm(v3.add(F.dir(0, 1), [0, -0.6, 0])), kind: 'cold', size: 0.7, flicker: false, night: true, flood: true });
    }
    // 照らされた地面（光の板を地面に寝かせる。本物の光は使わない）
    { const g = F.at(0, 0, 5.5); lamps.push({ p: [g[0], H(g[0], g[2]) + 0.12, g[2]], n: UP, kind: 'cold', size: 8.5, night: true, pool: true }); }
    obstacles.add(c.x, c.z, 0.2, true, { y0: y - 1, y1: y + 7.6 });
    sight?.addCyl(c.x, c.z, 0.1, y, y + 7.6);
  }
  // 樽・木箱・パレット
  for (const [a, r] of BP.clutter) {
    const c = BP.at(a, r, rnd() * 360), F = frameOf(c, c.yaw);
    for (let k = 0; k < 4; k++) {
      const x = (k % 2) * 0.68 - 0.34, z = Math.floor(k / 2) * 0.68 - 0.34;
      if (k === 3 && rnd() < 0.5) continue;
      const p = F.at(x, 0, z);
      prism(B, 'steel', [p[0], p[1] + 0.44, p[2]], UP, 0.88, 0.29, 10, rnd() < 0.5 ? OLIVE : RUST);
    }
    lbox(F, 'wood', 1.4, 0, 0.2, 1.2, 0.14, 1.0, 0.75);
    lbox(F, 'wood', 1.4, 0.14, 0.2, 1.0, 0.6, 0.8, 0.85, 10);
    if (rnd() < 0.6) lbox(F, 'wood', 1.45, 0.74, 0.25, 0.8, 0.5, 0.6, 0.8, -14);
    obstacles.add(c.x, c.z, 0.85, true, { y0: c.y - 1, y1: c.y + 1.0 });
    { const p = F.at(1.4, 0, 0.2); obstacles.add(p[0], p[2], 0.7, true, { y0: c.y - 1, y1: c.y + 1.2 }); }
    yawBox(c.x, c.y, c.z, 1.3, 1.3, 0.88, c.yaw);
  }
  // 軍の車（村の小物の模型。assets/village/military.glb）：止めたまま。当たり判定と視線
  if (items) for (const [id, a, r, rot] of BP.vehicles) {
    const c = BP.at(a, r, rot), len = id === 'mil_truck' ? 7.2 : 4.6, w = id === 'mil_truck' ? 2.4 : 1.9, hgt = id === 'mil_truck' ? 3.1 : 2.0;
    items.vehicle(id, c.x, c.y + 0.02, c.z, c.yaw, [0.25, 0.28, 0.18], 'base');
    const F = frameOf(c, c.yaw);
    const a0 = F.at(0, 0, -len / 2 + w / 2), a1 = F.at(0, 0, len / 2 - w / 2);
    circleLine(a0[0], a0[2], a1[0], a1[2], w / 2, c.y - 1, c.y + hgt, false, 0.6);
    yawBox(c.x, c.y + 0.3, c.z, w, len, hgt - 0.3, c.yaw);
    footprints.push({ x: c.x, z: c.z, r: len / 2 });
  }

  const stat = {};
  for (const [k, g] of Object.entries(B.parts)) { const n = g.indices.length / 3 - (tri0[k] || 0); if (n) stat[k] = n; }
  stat.links = (links.mesh.indices.length + links.wire.indices.length) / 3;
  stat.lamps = lamps.length;
  for (const L of lamps) L.base = true;
  return { lamps, links, beams, footprints, stat };
}

/** 金網の絵（菱形の網。1 枚＝横 2 m・縦 2 m）と鉄条網の絵（重なった輪。1 枚＝横 2.4 m・縦は板の高さ）。白い線を透けた地に描く（色は材質で掛ける） */
function linkTextures(device) {
  const make = (w, h, draw, name, clampV) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineCap = 'round';
    draw(g, w, h);
    const t = new pc.Texture(device, { width: w, height: h, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, name });
    t.setSource(c);
    t.addressU = pc.ADDRESS_REPEAT; t.addressV = clampV ? pc.ADDRESS_CLAMP_TO_EDGE : pc.ADDRESS_REPEAT;
    t.anisotropy = 4;
    return t;
  };
  const mesh = make(256, 256, (g, S) => {
    // 網：1 m に 7 つほどの菱形
    g.lineWidth = 1.6;
    const n = 14, d = S / n;
    for (let i = -n; i <= 2 * n; i++) {
      g.beginPath(); g.moveTo(i * d, 0); g.lineTo(i * d + S, S); g.stroke();
      g.beginPath(); g.moveTo(i * d, S); g.lineTo(i * d + S, 0); g.stroke();
    }
  }, 'chain-link');
  const wire = make(256, 128, (g, W, Hh) => {
    // 鉄条網：重なった輪（1 枚に 9 つ）と、小さな棘
    g.lineWidth = 1.8;
    for (let k = -1; k < 10; k++) { g.beginPath(); g.ellipse(W * (0.055 + k * 0.111), Hh * 0.5, W * 0.075, Hh * 0.42, 0.3, 0, Math.PI * 2); g.stroke(); }
    g.lineWidth = 1.2;
    for (let k = 0; k < 36; k++) { const x = (k / 36) * W, y = Hh * (0.5 + Math.sin(k * 2.1) * 0.38); g.beginPath(); g.moveTo(x - 3, y - 3); g.lineTo(x + 3, y + 3); g.moveTo(x - 3, y + 3); g.lineTo(x + 3, y - 3); g.stroke(); }
  }, 'razor-wire', true);
  return { mesh, wire };
}

/**
 * 金網（透ける板）と探照灯の光の筋
 * @param {object} built buildBase の返り値
 */
export function createBaseFx(app, built) {
  if (!built) return null;
  const device = app.graphicsDevice;
  const ents = [];
  let tris = 0;
  // ---- 金網と鉄条網（2 つの描画命令）：透けた所は描かない（アルファテスト） ----
  const tex = linkTextures(device);
  for (const [kind, us, vs] of [['mesh', 0.5, 0.5], ['wire', 1 / 2.4, 1]]) {
    const g = built.links[kind];
    if (!g.indices.length) continue;
    const uvs = g.uvs.map((x, i) => x * (i % 2 ? vs : us));
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(0.46, 0.47, 0.47);
    m.diffuseMap = tex[kind];
    m.opacityMap = tex[kind]; m.opacityMapChannel = 'a';
    m.alphaTest = 0.35;
    m.useMetalness = true; m.metalness = 0.35; m.gloss = 0.4;
    m.cull = pc.CULLFACE_NONE;
    m.update();
    const e = new pc.Entity(`base-${kind}`);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(createMesh(device, { positions: g.positions, normals: g.normals, uvs, indices: g.indices }), m)], castShadows: false, receiveShadows: true });
    app.root.addChild(e);
    ents.push(e);
    tris += g.indices.length / 3;
  }
  // ---- 探照灯の光の筋（夜だけ）：円錐（開いた筒）。根元が明るく先へ薄れる。塔ごとに左右へ首を振る ----
  const beams = [];
  {
    const SIDES = 16, LEN = 70, R0 = 0.24, R1 = 7.5;
    const pos = [], col = [], uv = [], idx = [];
    for (let j = 0; j <= 6; j++) {
      const k = j / 6, z = LEN * k * k, r = lerp(R0, R1, k * k), a = Math.pow(1 - k, 1.6) * 0.4;
      for (let i = 0; i <= SIDES; i++) {
        const t = (i / SIDES) * Math.PI * 2;
        pos.push(Math.cos(t) * r, Math.sin(t) * r, z);
        col.push(0.22 * a, 0.21 * a, 0.19 * a, 1);   // 薄く（加算で重なるので、明るいと白い棒に見えた。2026-12-20）
        uv.push(0.5, 0.5);
      }
    }
    for (let j = 0; j < 6; j++) for (let i = 0; i < SIDES; i++) { const a = j * (SIDES + 1) + i, b = a + SIDES + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    // 灯の面（明るい円板）
    const c0 = pos.length / 3;
    pos.push(0, 0, 0.02); col.push(1.4, 1.35, 1.2, 1); uv.push(0.5, 0.5);
    for (let i = 0; i <= SIDES; i++) { const t = (i / SIDES) * Math.PI * 2; pos.push(Math.cos(t) * 0.24, Math.sin(t) * 0.24, 0.02); col.push(1.2, 1.15, 1.0, 1); uv.push(0.5, 0.5); }
    for (let i = 0; i < SIDES; i++) idx.push(c0, c0 + 1 + i, c0 + 2 + i);
    const mesh = createMesh(device, { positions: pos, colors: col, uvs: uv, indices: idx });
    const m = new pc.StandardMaterial();
    m.useLighting = false; m.useSkybox = false; m.useFog = false;
    m.diffuse = new pc.Color(0, 0, 0);
    m.emissive = new pc.Color(1, 1, 1); m.emissiveVertexColor = true; m.emissiveIntensity = 0;
    m.blendType = pc.BLEND_ADDITIVE; m.depthWrite = false; m.cull = pc.CULLFACE_NONE;
    m.update();
    for (const b of built.beams) {
      const e = new pc.Entity('base-beam');
      e.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, m)], castShadows: false, receiveShadows: false });
      e.setPosition(b.p[0], b.p[1], b.p[2]);
      e.enabled = false;
      app.root.addChild(e);
      beams.push({ e, b });
      ents.push(e);
    }
    var beamMat = m, beamTris = idx.length / 3;
  }
  sceneBudget.triangles += tris;
  let t = 0, k = 0;
  return {
    entities: ents, triangles: tris + beamTris * built.beams.length,
    /** night：夜の度合い（0〜1。main.js の lampK）・cp：カメラの位置（灯のすぐそばでは光の筋を薄くする＝筒の中を見通すと白く重なる） */
    update(dt, night, cp = null) {
      t += dt;
      let near = 1;
      if (cp) for (const q of beams) near = Math.min(near, Math.min(1, Math.max(0, (Math.hypot(q.b.p[0] - cp.x, q.b.p[1] - cp.y, q.b.p[2] - cp.z) - 2) / 10)));
      const v = night * (0.1 + 0.9 * near);
      const want = v > 0.05;
      if (Math.abs(k - v) > 0.01) { k = v; beamMat.emissiveIntensity = v; beamMat.update(); }
      for (const q of beams) {
        q.e.enabled = want;
        if (!want) continue;
        // 首振り：外（崖の方）を中心に左右へ。下へ 12 度
        const yaw = q.b.yaw + Math.sin(t * 0.21 + q.b.phase) * q.b.sweep;
        q.e.setEulerAngles(12 + 5 * Math.sin(t * 0.13 + q.b.phase), yaw, 0);
      }
    },
  };
}
