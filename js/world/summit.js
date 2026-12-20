// 天祠・天梯・鐵梯・嶺道の形（2026-12-20。マップの完成の ⑤）。形・数・名前は Claude の案（docs/DESIGN.md の「マップ⑤：天祠と嶺道」❓）
//   ・天梯：空に架かる古い石段（段・踊り場・両側の欄干・下のアーチと柱）。線と高さは world/summit-plan.js の stairs
//   ・鐵梯：廢營の奥の崖に立てた鉄の階段塔（四隅の柱・梁・筋交い・折り返しの階段・手すり）と、尾根へ渡る鉄の橋・尾根の上の觀測所
//   ・天祠：神殿の台の上の古い石の神殿（3 段の基壇・柱の列（折れた柱・倒れた柱）・梁の残り・屋根の落ちた堂・祭壇と火の鉢）
//   ・嶺道の道標（古い石の柱）
//   村と同じ入れ物（B）に貯める（描画命令は増えない。切り石 ashlar・敷石 flags・鉄 steel・コンクリート concrete）。
//   歩ける面は world/floors.js、当たり判定は world/obstacles.js（欄干・手すりは air＝下を飛ぶ矢を止めない）、視線は game/sight.js
import { box, obox, prism, v3 } from './build-kit.js';
import { createRandom } from '../core/random.js';

const DEG = Math.PI / 180;
const STONE = [0.84, 0.85, 0.88];    // 高い所の古い石（風に晒されて少し暗い）
const PALE = [0.95, 0.95, 0.97];     // 神殿の石（白っぽい）
const MOSS = [0.6, 0.66, 0.54];      // 足もとの苔
const RUST = [0.46, 0.3, 0.22];      // 錆
const OLIVE = [0.34, 0.37, 0.27];    // 軍の塗装
const DECK = [0.2, 0.19, 0.17];      // 鉄の床板（錆びて暗い。明るいと空を映して白く光った）
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/**
 * @param {object} B 村の入れ物（build-kit.js の builder）
 * @param {{ summit: object, terrain: object, obstacles: object, floors: object, sight?: object, seed: number }} ctx
 */
export function buildSummit(B, { summit: SP, terrain, obstacles, floors, sight = null, seed = 1 }) {
  if (!SP) return null;
  const rand = createRandom(seed + 1301), rnd = () => rand.next();
  const H = (x, z) => terrain.heightAt(x, z);
  const stat = { steps: 0, floors: 0, circles: 0, sight: 0, piers: 0, columns: 0 };
  const footprints = [];
  const lamps = [];
  const circle = (x, z, r, o) => { obstacles.add(x, z, r, true, o); stat.circles++; };
  /** 向きを外から決める四角（p0〜p3 の並びが n から見て反時計回りでなければ逆にする） */
  const face = (surf, p, n, shade, vm = null) => {
    const c = v3.cross(v3.sub(p[1], p[0]), v3.sub(p[2], p[0]));
    if (v3.dot(c, n) < 0) { p = [p[3], p[2], p[1], p[0]]; if (vm) vm = [vm[3], vm[2], vm[1], vm[0]]; }
    B.quad(surf, p[0], p[1], p[2], p[3], n, shade, vm);
  };
  const sface = (surf, p, n, shade) => {   // 斜めの面（画像を面に沿わせる）
    const c = v3.cross(v3.sub(p[1], p[0]), v3.sub(p[3], p[0]));
    if (v3.dot(c, n) < 0) p = [p[1], p[0], p[3], p[2]];
    B.slope(surf, p[0], p[1], p[2], p[3], n, shade);
  };

  for (const st of SP.stairs) buildStair(st);
  for (const p of SP.paths) footprints.push({ type: 'line', x: p.pts[0][0], z: p.pts[0][1], pts: p.pts });   // 嶺道（地図の点線）
  buildTower(SP.tower);
  buildTemple(SP.temple);
  buildMarkers();

  // ======================= 天梯（石段） =======================
  function buildStair(st) {
    const W = st.w, WL = SP.stair.wall, WH = SP.stair.wallH, RISE = SP.stair.rise, D = 1.05, half = W / 2 + WL;
    const [dx, dz] = st.dir, side = [-dz, 0, dx], down = [dx, 0, dz];
    const Pt = (l, lat, y) => { const [x, z] = st.at(l, lat); return [x, y, z]; };
    const G = (l, lat = 0) => { const [x, z] = st.at(l, lat); return H(x, z); };
    const yA = st.yAt;
    // 石の色：段ごとに少しずつ違う。地面に近い所は苔
    const tone = (l, k = 1) => mul(mix(MOSS, STONE, clamp01((yA(l) - G(l) - 0.3) / 2.5)), k);
    // ---- 下の柱とアーチ：段の線と地面の間が広い所（高い所） ----
    const clearAt = (l) => yA(l) - Math.max(G(l, -half), G(l, 0), G(l, half));
    const span = 6.2, archRise = 2.2;
    const high = (l) => clearAt(l) > D + archRise + 1.2;
    const piers = [];
    {
      let inH = false, last = -99;
      for (let l = 1.5; l <= st.L - 1.5; l += 0.25) {
        const h = high(l);
        if (h && !inH) { piers.push(l); last = l; }
        else if (h && l - last >= span) { piers.push(l); last = l; }
        else if (!h && inH && l - last > 1.2) { piers.push(l - 0.25); last = l; }
        inH = h;
      }
    }
    const pierW = 1.3;
    /** 下の面（アーチの内側か、地面の下） */
    const bottom = (l) => {
      for (let i = 0; i + 1 < piers.length; i++) {
        const a = piers[i] + pierW / 2, b = piers[i + 1] - pierW / 2;
        if (l >= a && l <= b && high((a + b) / 2)) return yA(l) - D - archRise * (1 - Math.sin(Math.PI * (l - a) / (b - a)) ** 0.7);
      }
      return Math.min(...[-half, 0, half].map((q) => G(l, q))) - 0.5;
    };
    // ---- 段（踏み面・蹴上げ） ----
    for (const [l0, l1, kind] of st.pieces) {
      if (kind === 'flat') {
        const y = yA(l0) + 0.02;
        face('flags', [Pt(l0, -W / 2, y), Pt(l0, W / 2, y), Pt(l1, W / 2, y), Pt(l1, -W / 2, y)], [0, 1, 0], tone((l0 + l1) / 2, 0.98));
        continue;
      }
      const n = Math.max(1, Math.round((yA(l0) - yA(l1)) / RISE)), dl = (l1 - l0) / n, h = (yA(l0) - yA(l1)) / n;
      for (let k = 0; k < n; k++) {
        const la = l0 + k * dl, lb = la + dl, y = yA(l0) - (k + 0.5) * h + 0.02, k2 = 0.9 + 0.16 * rnd();
        face('flags', [Pt(la, -W / 2, y), Pt(la, W / 2, y), Pt(lb, W / 2, y), Pt(lb, -W / 2, y)], [0, 1, 0], tone(la, k2));
        const yPrev = k === 0 ? yA(l0) + 0.02 : y + h;
        face('ashlar', [Pt(la, -W / 2, y), Pt(la, W / 2, y), Pt(la, W / 2, yPrev), Pt(la, -W / 2, yPrev)], down, tone(la, 0.8 * k2));
        stat.steps++;
      }
      // 最後の段の下（次の踊り場・地面との間）
      const yEnd = yA(l1) - h / 2 + 0.02;
      face('ashlar', [Pt(l1, -W / 2, yEnd - 0.3), Pt(l1, W / 2, yEnd - 0.3), Pt(l1, W / 2, yEnd), Pt(l1, -W / 2, yEnd)], down, tone(l1, 0.8));
    }
    // ---- 欄干（両側）と下の腹・アーチ（0.6 m ごとに切る） ----
    const cuts = [];
    for (let l = 0; l < st.L; l += 0.6) cuts.push(l);
    cuts.push(st.L);
    for (const sg of [-1, 1]) {
      const n = v3.mul(side, sg), inn = sg * W / 2, out = sg * half;
      for (let i = 0; i + 1 < cuts.length; i++) {
        const a = cuts[i], b = cuts[i + 1];
        const ta = yA(a) + WH, tb = yA(b) + WH, ba = bottom(a), bb = bottom(b);
        // 外の面（アーチの下の端から欄干の上まで）
        face('ashlar', [Pt(a, out, ba), Pt(b, out, bb), Pt(b, out, tb), Pt(a, out, ta)], n, tone((a + b) / 2, 0.92), [0.72, 0.72, 1, 1]);
        // 内の面（段の線の少し下から欄干の上まで）
        face('ashlar', [Pt(a, inn, yA(a) - 0.3), Pt(b, inn, yA(b) - 0.3), Pt(b, inn, tb), Pt(a, inn, ta)], v3.mul(n, -1), tone((a + b) / 2, 0.8));
        // 欄干の上（笠石）
        sface('flags', [Pt(a, inn, ta), Pt(a, out, ta), Pt(b, out, tb), Pt(b, inn, tb)], [0, 1, 0], tone((a + b) / 2, 0.96));
      }
    }
    // 下の面（アーチの内側。下を向く）
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1], ba = bottom(a), bb = bottom(b);
      if (ba < Math.min(G(a), G(b)) + 0.2 && bb < Math.min(G(a), G(b)) + 0.2) continue;   // 地面の下
      face('ashlar', [Pt(a, -half, ba), Pt(a, half, ba), Pt(b, half, bb), Pt(b, -half, bb)], v3.norm([(bb - ba) * dx, -(b - a), (bb - ba) * dz]), tone((a + b) / 2, 0.55));
    }
    // 両端の切り口（上の端は台・尾根の地面に、下の端は地面に着く）
    for (const [l, sg] of [[0, -1], [st.L, 1]]) {
      const y = yA(l), b = bottom(l);
      face('ashlar', [Pt(l, -half, b), Pt(l, half, b), Pt(l, half, y + WH), Pt(l, -half, y + WH)], v3.mul(down, sg), tone(l, 0.85));
    }
    // ---- 柱（アーチの間） ----
    for (const l of piers) {
      if (!high(l) && !high(l + 0.6) && !high(l - 0.6)) continue;
      const g = Math.min(G(l - pierW / 2, -half), G(l + pierW / 2, half), G(l, 0)) - 0.6;
      const top = yA(l) - D - 0.2;
      const [x, z] = st.at(l);
      box(B, 'ashlar', x, g, z, half * 2 + 0.36, pierW, top - g, st.yaw, { top: false, shade: tone(l, 0.9), grad: [0.62, 0.95] });
      // 柱の頭の張り出し（アーチの始まり）
      box(B, 'ashlar', x, top - 0.45, z, half * 2 + 0.5, pierW + 0.3, 0.45, st.yaw, { shade: tone(l, 0.85) });
      circle(x, z, pierW * 0.55, { y0: g - 1, y1: top });
      circle(...st.at(l, -half + 0.4), pierW * 0.5, { y0: g - 1, y1: top });
      circle(...st.at(l, half - 0.4), pierW * 0.5, { y0: g - 1, y1: top });
      if (sight) { sight.addYawBox(x, g, z, half * 2 + 0.36, pierW, top - g, st.yaw); stat.sight++; }
      stat.piers++;
    }
    // ---- 歩ける面（坂・踊り場） ----
    for (const [l0, l1, kind] of st.pieces) {
      const [cx, cz] = st.at((l0 + l1) / 2), hd = (l1 - l0) / 2 + 0.02;
      if (kind === 'flat') floors.addFloor({ cx, cz, yaw: st.yaw, hw: W / 2, hd, y: yA(l0) });
      else floors.addRamp({ cx, cz, yaw: st.yaw, hw: W / 2, hd, y0: yA(l1), y1: yA(l0) });
      stat.floors++;
    }
    // ---- 当たり判定：欄干（air）と、下をくぐれない所の段の腹 ----
    //   欄干の円は、足の高さが段より 1.45 m 下まで止める（横の地面から段の腹へ入らない）。
    //   段の腹の円（下の空きが 2.1 m より低い所）は、坂を下った先の段の上の人に当たらないよう、1.4 m 下の段より 0.3 m 低い所まで
    for (let l = 0.2; l <= st.L - 0.1; l += 0.55) {
      const y = yA(l);
      for (const sg of [-1, 1]) circle(...st.at(l, sg * (W / 2 + WL / 2)), WL / 2 + 0.06, { y0: y - 1.45, y1: y + WH + 0.4, air: true });
      const g = G(l), under = bottom(l) - g, y1 = yA(Math.min(st.L, l + 1.4)) - 0.3;
      if (under < 2.1 && y1 > g + 0.1) for (const q of [-W / 2 + 0.3, 0, W / 2 - 0.3]) circle(...st.at(l, q), 0.75, { y0: g - 1, y1 });
    }
    // ---- 視線：段の塊（坂に沿った箱を 3 m ごと） ----
    if (sight) {
      const up = v3.norm([-dx, 0, -dz]);
      for (let a = 0; a < st.L - 0.1; a += 3) {
        const b = Math.min(st.L, a + 3), ya = yA(a), yb = yA(b), m = (a + b) / 2, bot = Math.max(bottom(a), bottom(b), yA(m) - D - archRise);
        const along = v3.norm([dx * (b - a), yb - ya, dz * (b - a)]), len = Math.hypot(b - a, yb - ya);
        const nrm = v3.cross(along, side);
        const top = yA(m) + WH, h = top - bot;
        const [x, z] = st.at(m);
        sight.addBox([x, (top + bot) / 2, z], along, nrm[1] < 0 ? v3.mul(nrm, -1) : nrm, side, len, h, half * 2);
        stat.sight++;
      }
    }
    // 地図（ui/minimap.js）：石の帯
    const [mx, mz] = st.at(st.L / 2);
    footprints.push({ type: 'stone', x: mx, z: mz, w: half * 2, pts: [st.at(0), st.at(st.L)] });
  }

  // ======================= 鐵梯（鉄の階段塔と橋） =======================
  function buildTower(T) {
    if (!T) return;
    const a = T.yaw * DEG, f = [Math.sin(a), 0, Math.cos(a)], r = [Math.cos(a), 0, -Math.sin(a)];
    // 塔の座標：u（外向き＝崖の方。幅 w）・v（円に沿う。長さ d）・y
    const Q = (u, v, y) => [T.x + f[0] * u + r[0] * v, y, T.z + f[2] * u + r[2] * v];
    const W = T.w, Dd = T.d, n = T.flights, fh = T.fh, LD = T.land, y0 = T.y0, yTop = T.yTop, bw0 = T.bridgeW;
    const paint = (k = 1) => mul(mix(OLIVE, RUST, 0.25 + 0.3 * rnd()), k);
    const beam = (p, q, s, shade) => {   // 2 点の間の角材（太さ s）
      const ax = v3.norm(v3.sub(q, p)), len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      const t0 = v3.norm(Math.abs(ax[1]) < 0.9 ? v3.cross(ax, [0, 1, 0]) : v3.cross(ax, [1, 0, 0])), t1 = v3.cross(ax, t0);
      obox(B, 'steel', v3.mul(v3.add(p, q), 0.5), ax, t0, t1, len, s, s, shade);
    };
    // 四隅の柱（地面の少し下から、橋の手すりの高さまで）
    const top = yTop + 1.1;
    const corners = [[-W / 2, -Dd / 2], [W / 2, -Dd / 2], [W / 2, Dd / 2], [-W / 2, Dd / 2]];
    for (const [u, v] of corners) {
      const g = H(...[Q(u, v, 0)[0], Q(u, v, 0)[2]]) - 0.4;
      beam(Q(u, v, g), Q(u, v, top), 0.22, paint(0.9));
      circle(Q(u, v, 0)[0], Q(u, v, 0)[2], 0.2, { y0: g - 1, y1: top });
    }
    // 足もとのコンクリートの台
    box(B, 'concrete', T.x, y0 - 0.5, T.z, Dd + 0.8, W + 0.8, 0.52, T.yaw + 90, { shade: 0.85 });
    // 階ごとの梁と、長い 2 面の筋交い
    for (let i = 0; i <= n; i++) {
      const y = y0 + i * fh;
      for (let k = 0; k < 4; k++) { const [u0, v0] = corners[k], [u1, v1] = corners[(k + 1) % 4]; beam(Q(u0, v0, y), Q(u1, v1, y), 0.13, paint(0.85)); }
      if (i < n) for (const u of [-W / 2, W / 2]) {
        beam(Q(u, -Dd / 2, y), Q(u, Dd / 2, y + fh), 0.07, paint(0.75));
        beam(Q(u, Dd / 2, y), Q(u, -Dd / 2, y + fh), 0.07, paint(0.75));
      }
    }
    // 折り返しの階段：外側の半分（u > 0）と内側の半分（u < 0）を交互に上る。踊り場は v の両端
    const half = W / 2 - 0.08, runV = Dd / 2 - LD;   // 段のある所は v = -runV〜runV
    for (let i = 0; i < n; i++) {
      const ya = y0 + i * fh, yb = ya + fh, sg = i % 2 ? 1 : -1;   // 上る向き（v の正へ／負へ）
      const uIn = i % 2 ? 0.05 : -half, uOut = i % 2 ? half : -0.05;
      const va = -sg * runV, vb = sg * runV;
      // 段（細い板）
      const steps = Math.max(6, Math.round(fh / 0.19));
      for (let k = 0; k < steps; k++) {
        const t0 = k / steps, t1 = (k + 1) / steps, v0 = va + (vb - va) * t0, v1 = va + (vb - va) * t1, y = ya + fh * (k + 1) / steps;
        const c = Q((uIn + uOut) / 2, (v0 + v1) / 2, y - 0.025);
        obox(B, 'steel', c, r, f, [0, 1, 0], Math.abs(v1 - v0) + 0.02, uOut - uIn, 0.05, mul(DECK, 0.9 + 0.2 * rnd()));
      }
      // 桁（両側）と手すり（外側）
      for (const u of [uIn, uOut]) beam(Q(u, va, ya - 0.12), Q(u, vb, yb - 0.12), 0.1, paint(0.8));
      const uR = i % 2 ? uOut : uIn;
      beam(Q(uR, va, ya + 0.95), Q(uR, vb, yb + 0.95), 0.05, paint(1));
      // 歩ける面
      const [cx, , cz] = Q((uIn + uOut) / 2, 0, 0);
      floors.addRamp({ cx, cz, yaw: T.yaw + (sg > 0 ? 90 : -90), hw: (uOut - uIn) / 2, hd: runV + 0.02, y0: ya, y1: yb });
      stat.floors++;
      // 踊り場（上る先の端）
      const vL = sg * (runV + LD / 2), yL = yb;
      const [lx, , lz] = Q(0, vL, 0);
      obox(B, 'steel', Q(0, vL, yL - 0.03), f, r, [0, 1, 0], W - 0.1, LD, 0.06, DECK);
      floors.addFloor({ cx: lx, cz: lz, yaw: T.yaw, hw: LD / 2 + 0.02, hd: W / 2 - 0.05, y: yL });
      stat.floors++;
      // 手すりと、上り下りの間の仕切り（人が落ちない・隣の段へ飛び移らない）
      for (let k = 0; k <= 8; k++) {
        const v = va + (vb - va) * k / 8, y = ya + fh * k / 8;
        const [px, , pz] = Q(uR, v, 0);
        circle(px, pz, 0.14, { y0: y - 0.6, y1: y + 1.3, air: true });
        const [qx, , qz] = Q(0, v, 0);
        circle(qx, qz, 0.1, { y0: y - 0.6, y1: y + 1.3, air: true });
      }
    }
    // 塔の外へ落ちない手すり：踊り場の端（v の両端）と横（u の両側）。いちばん上は、橋の口を除いて外の横も
    const railAt = (u, v, y) => { const [px, , pz] = Q(u, v, 0); circle(px, pz, 0.12, { y0: y - 0.6, y1: y + 1.3, air: true }); };
    for (let i = 1; i <= n; i++) {
      const y = y0 + i * fh;
      for (const sv of [-1, 1]) {
        const vE = sv * Dd / 2;
        for (let k = 0; k <= 5; k++) railAt(-W / 2 + (W * k) / 5, vE, y);
        beam(Q(-W / 2, vE, y + 1.0), Q(W / 2, vE, y + 1.0), 0.05, paint(1));
        for (const su of [-1, 1]) for (let k = 0; k <= 2; k++) railAt(su * W / 2, sv * (runV + (LD * k) / 2), y);
      }
    }
    // いちばん上の広い床（最後の段の無い側の半分。橋はここから出る）と手すり
    {
      const uA = 0.05, uB = W / 2;
      const [cx, , cz] = Q((uA + uB) / 2, 0, 0);
      obox(B, 'steel', Q((uA + uB) / 2, 0, yTop - 0.03), f, r, [0, 1, 0], uB - uA, 2 * runV + 0.05, 0.06, DECK);
      floors.addFloor({ cx, cz, yaw: T.yaw, hw: runV + 0.03, hd: (uB - uA) / 2, y: yTop });
      stat.floors++;
      for (let v = -runV; v <= runV + 0.01; v += 0.5) if (Math.abs(v) > bw0 / 2 + 0.15) railAt(W / 2, v, yTop);
      beam(Q(W / 2, -runV, yTop + 1.0), Q(W / 2, -bw0 / 2 - 0.1, yTop + 1.0), 0.05, paint(1));
      beam(Q(W / 2, bw0 / 2 + 0.1, yTop + 1.0), Q(W / 2, runV, yTop + 1.0), 0.05, paint(1));
    }
    // 視線
    if (sight) { sight.addYawBox(T.x, y0, T.z, Dd, W, yTop - y0, T.yaw + 90); stat.sight++; }
    // ---- 橋（塔の上から尾根へ）：床・桁・手すり ----
    const bw = T.bridgeW, L = T.rEnd - T.r - W / 2, u0 = W / 2;
    const deckC = Q(u0 + L / 2, 0, yTop - 0.04);
    obox(B, 'steel', deckC, f, r, [0, 1, 0], L, bw, 0.08, DECK);
    for (const sv of [-1, 1]) {
      beam(Q(u0, sv * bw / 2, yTop - 0.35), Q(u0 + L, sv * bw / 2, yTop - 0.35), 0.24, paint(0.8));
      beam(Q(u0, sv * bw / 2, yTop + 1.05), Q(u0 + L, sv * bw / 2, yTop + 1.05), 0.06, paint(1));
      beam(Q(u0, sv * bw / 2, yTop + 0.5), Q(u0 + L, sv * bw / 2, yTop + 0.5), 0.04, paint(0.9));
      for (let s = 0; s <= L; s += 1.8) { beam(Q(u0 + s, sv * bw / 2, yTop - 0.3), Q(u0 + s, sv * bw / 2, yTop + 1.05), 0.05, paint(0.9)); }
      for (let s = 0.3; s <= L - 0.2; s += 0.5) { const [px, , pz] = Q(u0 + s, sv * (bw / 2 + 0.05), 0); circle(px, pz, 0.12, { y0: yTop - 0.6, y1: yTop + 1.3, air: true }); }
    }
    // 下の斜めの支え（塔の柱から橋の下へ）
    for (const sv of [-1, 1]) beam(Q(W / 2, sv * bw / 2, yTop - 4.5), Q(W / 2 + 4.2, sv * bw / 2, yTop - 0.4), 0.12, paint(0.75));
    const [bx, , bz] = Q(u0 + L / 2, 0, 0);
    floors.addFloor({ cx: bx, cz: bz, yaw: T.yaw, hw: bw / 2, hd: L / 2 + 0.3, y: yTop });
    stat.floors++;
    if (sight) { sight.addYawBox(bx, yTop - 0.5, bz, bw, L, 0.6, T.yaw); stat.sight++; }
    footprints.push({ type: 'tower', x: T.x, z: T.z, w: Dd, d: W, yaw: T.yaw + 90 });
    footprints.push({ type: 'bridge', x: bx, z: bz, w: bw, d: L, yaw: T.yaw });
    // ---- 觀測所（尾根の上の小さなコンクリートの小屋・土嚢・錆びた無線の柱） ----
    const Po = T.post;
    if (Po) {
      const py = Po.y - 0.15, pw = 3.4, pd = 3.0, ph = 2.5;
      const Fa = Po.yaw * DEG, ff = [Math.sin(Fa), 0, Math.cos(Fa)], rr = [Math.cos(Fa), 0, -Math.sin(Fa)];
      const O = (x, y, z) => [Po.x + rr[0] * x + ff[0] * z, py + y, Po.z + rr[2] * x + ff[2] * z];
      // 壁（前の面に横長の覗き窓）・屋根
      for (const [cx, cz, w, d] of [[0, -pd / 2, pw, 0.3], [-pw / 2, 0, 0.3, pd], [pw / 2, 0, 0.3, pd]]) {
        const c = O(cx, 0, cz);
        box(B, 'concrete', c[0], py, c[2], w, d, ph, Po.yaw, { shade: 0.78 });
      }
      // 前の壁：戸口（右）と覗き窓（上）
      { const c = O(-0.55, 0, pd / 2); box(B, 'concrete', c[0], py, c[2], pw - 1.1, 0.3, 1.25, Po.yaw, { shade: 0.78 }); }
      { const c = O(-0.55, 0, pd / 2); box(B, 'concrete', c[0], py + 1.65, c[2], pw - 1.1, 0.3, ph - 1.65, Po.yaw, { shade: 0.78 }); }
      { const c = O(pw / 2 - 0.55, 0, pd / 2); box(B, 'concrete', c[0], py + 2.05, c[2], 1.1, 0.3, ph - 2.05, Po.yaw, { shade: 0.78 }); }
      { const c = O(0, 0, 0); box(B, 'concrete', c[0], py + ph, c[2], pw + 0.5, pd + 0.5, 0.28, Po.yaw, { shade: 0.72 }); }
      for (const [x, z, rr2] of [[0, -pd / 2, pw / 2], [-pw / 2, 0, pd / 2], [pw / 2, 0, pd / 2]]) {
        const c = O(x, 0, z); circle(c[0], c[2], 0.35, { y0: py - 1, y1: py + ph });
        if (rr2) for (let k = -1; k <= 1; k += 2) { const q = x === 0 ? O(k * rr2 * 0.6, 0, z) : O(x, 0, k * rr2 * 0.6); circle(q[0], q[2], 0.35, { y0: py - 1, y1: py + ph }); }
      }
      { const q = O(-pw / 2 + 0.5, 0, pd / 2); circle(q[0], q[2], 0.35, { y0: py - 1, y1: py + ph }); const q2 = O(-0.3, 0, pd / 2); circle(q2[0], q2[2], 0.35, { y0: py - 1, y1: py + ph }); }
      if (sight) { const c = O(0, 0, 0); sight.addYawBox(c[0], py, c[2], pw, pd, ph + 0.28, Po.yaw); stat.sight++; }
      // 無線の柱（錆びた鉄の管）
      { const c = O(-pw / 2 - 0.8, 0, -pd / 2 + 0.4); prism(B, 'steel', [c[0], py + 4, c[2]], [0, 1, 0], 8, 0.07, 6, mul(RUST, 1.1)); circle(c[0], c[2], 0.12, { y0: py - 1, y1: py + 8 }); }
      // 土嚢（前の左右）
      for (const sx of [-1, 1]) {
        for (let row = 0; row < 3; row++) for (let k = 0; k < 4; k++) {
          const c = O(sx * (pw / 2 + 0.9), row * 0.24, pd / 2 + 0.6 - k * 0.55 + (row % 2) * 0.27);
          obox(B, 'cloth', [c[0], c[1] + 0.12, c[2]], ff, rr, [0, 1, 0], 0.56, 0.36, 0.24, [0.5, 0.47, 0.36]);
        }
        const c = O(sx * (pw / 2 + 0.9), 0, pd / 2 - 0.2); circle(c[0], c[2], 0.9, { y0: py - 1, y1: py + 0.75 });
      }
    }
  }

  // ======================= 天祠（神殿） =======================
  function buildTemple(TP) {
    if (!TP) return;
    const yaw = TP.yaw, a = yaw * DEG, f = [Math.sin(a), 0, Math.cos(a)], r = [Math.cos(a), 0, -Math.sin(a)];
    const g0 = TP.y - 0.15;   // 台の地面（少し埋める）
    const Q = (x, y, z) => [TP.x + r[0] * x + f[0] * z, y, TP.z + r[2] * x + f[2] * z];
    const tone = (k = 1) => mul(mix(PALE, STONE, 0.3 * rnd()), k);
    // ---- 基壇（3 段）：段ごとの箱と、上の面は敷石 ----
    let w = TP.w, d = TP.d, y = g0;
    for (let i = 0; i < TP.steps; i++) {
      const c = Q(0, 0, 0);
      box(B, 'ashlar', c[0], y - 0.4, c[2], w, d, TP.stepH + 0.4 + 0.02, yaw, { top: false, shade: tone(0.92), grad: [0.72, 1] });
      // 上の面（敷石）
      const yy = y + TP.stepH + 0.02;
      face('flags', [Q(-w / 2, yy, -d / 2), Q(w / 2, yy, -d / 2), Q(w / 2, yy, d / 2), Q(-w / 2, yy, d / 2)], [0, 1, 0], tone(0.96));
      floors.addFloor({ cx: c[0], cz: c[2], yaw, hw: w / 2, hd: d / 2, y: y + TP.stepH });
      stat.floors++;
      y += TP.stepH; w -= TP.stepD * 2; d -= TP.stepD * 2;
    }
    const yP = y;   // 基壇の上の高さ
    const PW = w, PD = d;   // 基壇の上の広さ
    if (sight) { const c = Q(0, 0, 0); sight.addYawBox(c[0], g0 - 0.4, c[2], TP.w, TP.d, yP - g0 + 0.4, yaw); stat.sight++; }
    // ---- 柱の列（まわり全部）：前と後ろ cols[0] 本、横 cols[1] 本（角は共通） ----
    const [nF, nS] = TP.cols, mx = PW / 2 - 0.9, mz = PD / 2 - 0.9;
    const cols = [];
    for (let i = 0; i < nF; i++) { const x = -mx + (2 * mx * i) / (nF - 1); cols.push([x, mz, 'front', i], [x, -mz, 'back', i]); }
    for (let i = 1; i < nS - 1; i++) { const z = -mz + (2 * mz * i) / (nS - 1); cols.push([-mx, z, 'west', i], [mx, z, 'east', i]); }
    // 折れた柱・倒れた柱（決まった所：絵になるように前の右から 2 本目と、東の後ろ寄り。後ろの左の角は倒れて基壇の外へ）
    const broken = new Map([['front:4', 0.42], ['east:3', 0.3], ['back:1', 0.55], ['west:2', 0.7]]);
    const fallen = 'back:0';
    const CR = TP.colR, CH = TP.colH;
    const keep = [];   // 梁を載せる柱（折れていない柱）
    for (const [x, z, side, i] of cols) {
      const id = `${side}:${i}`;
      if (id === fallen) continue;
      const hk = broken.get(id) ?? 1;
      const h = CH * hk, c = Q(x, 0, z);
      // 柱の礎（四角）・柱（12 角）・柱の頭（四角い板）
      box(B, 'ashlar', c[0], yP, c[2], CR * 2.6, CR * 2.6, 0.35, yaw, { shade: tone(0.9) });
      prism(B, 'ashlar', [c[0], yP + 0.35 + (h - 0.35) / 2, c[2]], [0, 1, 0], h - 0.35, CR, 12, tone(0.95), { caps: hk < 1 });
      if (hk >= 1) box(B, 'ashlar', c[0], yP + h, c[2], CR * 2.7, CR * 2.7, 0.42, yaw, { shade: tone(0.9) });
      else for (let k = 0; k < 3; k++) {   // 折れた口のぎざぎざ
        const ang = rnd() * 6.28, rr = CR * 0.45;
        box(B, 'ashlar', c[0] + Math.cos(ang) * rr * 0.5, yP + h - 0.05, c[2] + Math.sin(ang) * rr * 0.5, CR * (0.7 + rnd() * 0.5), CR * (0.6 + rnd() * 0.5), 0.2 + rnd() * 0.45, yaw + rnd() * 90, { shade: tone(0.88) });
      }
      circle(c[0], c[2], CR + 0.08, { y0: yP - 1, y1: yP + h });
      if (sight) { sight.addCyl(c[0], c[2], CR, yP, yP + h); stat.sight++; }
      if (hk >= 1) keep.push({ x, z, side, i });
      stat.columns++;
    }
    // 倒れた柱：基壇の後ろの左の角から外へ倒れ、太鼓石（柱の輪切り）が台の上に転がる
    {
      const [x, z] = [-mx, -mz], base = Q(x, 0, z), dir = v3.norm([-0.6 * r[0] - 0.8 * f[0], 0, -0.6 * r[2] - 0.8 * f[2]]);
      box(B, 'ashlar', base[0], yP, base[2], CR * 2.6, CR * 2.6, 0.35, yaw, { shade: tone(0.9) });
      let p = v3.add(base, v3.mul(dir, 0.8));
      for (let k = 0; k < 5; k++) {
        const L = 1.15 + rnd() * 0.25, c = v3.add(p, v3.mul(dir, L / 2 + k * 0.08));
        const gy = Math.max(H(c[0], c[2]), k < 2 ? yP : -1e9) + CR * 0.92;
        const ax = v3.norm([dir[0] + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.15, dir[2] + (rnd() - 0.5) * 0.3]);
        prism(B, 'ashlar', [c[0], gy, c[2]], ax, L, CR, 12, tone(0.85));
        circle(c[0], c[2], CR + 0.1, { y0: gy - 2, y1: gy + CR });
        p = v3.add(p, v3.mul(dir, L + 0.15));
      }
    }
    // ---- 梁（柱の頭の上。前と東は残り、後ろと西は所々落ちた） ----
    const archY = yP + CH + 0.42, EH = 0.85;
    const runs = [
      { side: 'front', from: [-mx, mz], to: [mx, mz], gaps: [[0.62, 0.84]] },
      { side: 'east', from: [mx, mz], to: [mx, -mz], gaps: [[0.45, 1.01]] },
      { side: 'west', from: [-mx, mz], to: [-mx, -mz], gaps: [[0.28, 0.66]] },
      { side: 'back', from: [mx, -mz], to: [-mx, -mz], gaps: [[0.0, 0.48]] },
    ];
    for (const R of runs) {
      const [x0, z0] = R.from, [x1, z1] = R.to;
      let t = 0;
      const segs = [];
      for (const [g0r, g1r] of R.gaps) { if (g0r > t) segs.push([t, g0r]); t = g1r; }
      if (t < 1) segs.push([t, 1]);
      for (const [ta, tb] of segs) {
        const ext = 0.9;   // 柱の外まで
        const pa = [x0 + (x1 - x0) * ta, z0 + (z1 - z0) * ta], pb = [x0 + (x1 - x0) * tb, z0 + (z1 - z0) * tb];
        const L = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) + (ta === 0 ? ext : 0.1) + (tb === 1 ? ext : 0.1);
        const ux = (x1 - x0) / Math.hypot(x1 - x0, z1 - z0), uz = (z1 - z0) / Math.hypot(x1 - x0, z1 - z0);
        const cm = [(pa[0] + pb[0]) / 2 + ux * ((tb === 1 ? ext : 0.1) - (ta === 0 ? ext : 0.1)) / 2, (pa[1] + pb[1]) / 2 + uz * ((tb === 1 ? ext : 0.1) - (ta === 0 ? ext : 0.1)) / 2];
        const c = Q(cm[0], archY + EH / 2, cm[1]);
        const ax = v3.norm([r[0] * ux + f[0] * uz, 0, r[2] * ux + f[2] * uz]), bn = v3.cross([0, 1, 0], ax);
        obox(B, 'ashlar', c, ax, [0, 1, 0], bn, L, EH, 1.1, tone(0.9));
        // 上の軒（少し張り出した薄い石）
        obox(B, 'ashlar', [c[0], archY + EH + 0.12, c[2]], ax, [0, 1, 0], bn, L + 0.2, 0.24, 1.45, tone(0.82));
        if (sight) { sight.addBox(c, ax, [0, 1, 0], bn, L, EH, 1.1); stat.sight++; }
      }
      // 落ちた梁の石（基壇の上と、台の上に転がる）
      for (const [ga, gb] of R.gaps) {
        const tm = (ga + Math.min(1, gb)) / 2, pm = [x0 + (x1 - x0) * tm, z0 + (z1 - z0) * tm];
        const out = R.side === 'front' ? [0, 1.6] : R.side === 'back' ? [0, -1.6] : R.side === 'east' ? [1.6, 0] : [-1.6, 0];
        for (let k = 0; k < 2; k++) {
          const px = pm[0] + out[0] * (k + 0.3) + (rnd() - 0.5) * 1.2, pz = pm[1] + out[1] * (k + 0.3) + (rnd() - 0.5) * 1.2;
          const c = Q(px, 0, pz), gy = Math.abs(px) < PW / 2 && Math.abs(pz) < PD / 2 ? yP : H(c[0], c[2]);
          const L = 1.6 + rnd() * 0.8, ya = yaw + rnd() * 70 - 35;
          box(B, 'ashlar', c[0], gy - 0.1, c[2], L, 0.9, 0.8, ya + (R.side === 'east' || R.side === 'west' ? 90 : 0), { shade: tone(0.85) });
          circle(c[0], c[2], 0.75, { y0: gy - 1, y1: gy + 0.7 });
        }
      }
    }
    // ---- 堂（柱の内側。屋根は落ちて、後ろの一部の天井の石だけ残る） ----
    const C = TP.cella, cw = C.w, cd = C.d, t = C.wall, ch = C.h, oz = C.z;
    const wall = (x0, z0, x1, z1, y0b, y1b) => {
      z0 += oz; z1 += oz;
      const L = Math.hypot(x1 - x0, z1 - z0), cm = Q((x0 + x1) / 2, 0, (z0 + z1) / 2);
      const ang = Math.atan2(r[0] * (x1 - x0) + f[0] * (z1 - z0), r[2] * (x1 - x0) + f[2] * (z1 - z0)) / DEG;
      box(B, 'ashlar', cm[0], y0b, cm[2], t, L, y1b - y0b, ang, { shade: tone(0.88), grad: [0.7, 1] });
      for (let s = -L / 2 + 0.35; s <= L / 2 - 0.3; s += 0.6) {
        const k = s / L + 0.5, px = x0 + (x1 - x0) * k, pz = z0 + (z1 - z0) * k, q = Q(px, 0, pz);
        circle(q[0], q[2], t / 2 + 0.1, { y0: y0b - 1, y1: y1b });
      }
      if (sight) { sight.addYawBox(cm[0], y0b, cm[2], t, L, y1b - y0b, ang); stat.sight++; }
    };
    const hx = cw / 2, hz = cd / 2, dw = C.door / 2;
    // 後ろの壁（高い）・横の壁（後ろが高く、前は崩れて低い）
    wall(-hx, -hz, hx, -hz, yP, yP + ch);
    wall(-hx, -hz + t / 2, -hx, 0, yP, yP + ch);
    wall(-hx, 0, -hx, hz - t / 2, yP, yP + ch * 0.55);
    wall(hx, -hz + t / 2, hx, -0.6, yP, yP + ch * 0.86);
    wall(hx, -0.6, hx, hz - t / 2, yP, yP + ch * 0.38);
    // 前の壁：戸口の両側と上（戸口の上の石の梁）
    wall(-hx, hz, -dw, hz, yP, yP + ch * 0.8);
    wall(dw, hz, hx, hz, yP, yP + ch * 0.62);
    { const c = Q(0, 0, hz + oz); box(B, 'ashlar', c[0], yP + C.doorH, c[2], C.door + 0.9, t + 0.1, 0.7, yaw, { shade: tone(0.86) }); }
    // 残った天井の石（後ろの壁から張り出す 2 枚）
    for (const [x, w2] of [[-1.6, 3.2], [1.9, 2.4]]) { const c = Q(x, 0, -hz + 1.3 + oz); box(B, 'ashlar', c[0], yP + ch, c[2], w2, 2.6, 0.45, yaw + (x > 0 ? 4 : -3), { shade: tone(0.78) }); }
    // 堂の床（敷石。基壇の上より少し高い）
    { const yy = yP + 0.05; face('flags', [Q(-hx, yy, -hz + oz), Q(hx, yy, -hz + oz), Q(hx, yy, hz + oz), Q(-hx, yy, hz + oz)], [0, 1, 0], tone(0.9)); }
    // ---- 祭壇（堂の奥）と火の鉢（台の上・基壇の前の地面）：青白い火は js/render/spirit-fire.js ----
    {
      const c = Q(0, 0, -hz + 1.35 + oz);
      box(B, 'ashlar', c[0], yP, c[2], 2.4, 1.3, 1.05, yaw, { shade: tone(0.82) });
      box(B, 'ashlar', c[0], yP + 1.05, c[2], 2.7, 1.55, 0.16, yaw, { shade: tone(0.9) });
      circle(c[0], c[2], 1.0, { y0: yP - 1, y1: yP + 1.2 });
      lamps.push({ kind: 'altar', p: [c[0], yP + 1.25, c[2]], size: 0.9 });
    }
    {
      // 神殿の前（台の上・基壇の外）：盆地から見える所
      const c = Q(0, 0, TP.d / 2 + 2.6), gy = H(c[0], c[2]) - 0.05;
      // 鉢の台（四角）と、鉢（多角柱を 2 段。上ほど広い）
      box(B, 'ashlar', c[0], gy, c[2], 1.2, 1.2, 0.95, yaw, { shade: tone(0.85) });
      prism(B, 'ashlar', [c[0], gy + 1.1, c[2]], [0, 1, 0], 0.3, 0.6, 14, mul(STONE, 0.5));
      prism(B, 'ashlar', [c[0], gy + 1.36, c[2]], [0, 1, 0], 0.24, 0.82, 14, mul(STONE, 0.42));
      prism(B, 'ashlar', [c[0], gy + 1.5, c[2]], [0, 1, 0], 0.05, 0.86, 14, mul(STONE, 0.55));
      circle(c[0], c[2], 0.9, { y0: gy - 1, y1: gy + 1.5 });
      lamps.push({ kind: 'brazier', p: [c[0], gy + 1.5, c[2]], size: 1.4 });
      if (sight) { sight.addCyl(c[0], c[2], 0.6, gy, gy + 1.5); stat.sight++; }
    }
    // ---- 石燈（神殿の前の左右。台の上） ----
    for (const sx of [-1, 1]) {
      const c = Q(sx * (TP.w / 2 - 1.2), 0, TP.d / 2 + 1.6), gy = H(c[0], c[2]) - 0.1;
      box(B, 'ashlar', c[0], gy, c[2], 0.9, 0.9, 0.35, yaw, { shade: tone(0.85) });
      prism(B, 'ashlar', [c[0], gy + 1.05, c[2]], [0, 1, 0], 1.4, 0.18, 8, tone(0.9));
      // 火袋（四隅の細い柱だけ。中の青白い火が見える）と、その床
      box(B, 'ashlar', c[0], gy + 1.72, c[2], 0.8, 0.8, 0.1, yaw, { shade: tone(0.82) });
      for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const ox = r[0] * px * 0.31 + f[0] * pz * 0.31, oz = r[2] * px * 0.31 + f[2] * pz * 0.31; box(B, 'ashlar', c[0] + ox, gy + 1.82, c[2] + oz, 0.13, 0.13, 0.48, yaw, { shade: tone(0.8) }); }
      box(B, 'ashlar', c[0], gy + 2.3, c[2], 1.05, 1.05, 0.18, yaw + 45, { shade: tone(0.86) });
      circle(c[0], c[2], 0.5, { y0: gy - 1, y1: gy + 2.4 });
      lamps.push({ kind: 'lantern', p: [c[0], gy + 1.9, c[2]], size: 0.35 });
    }
    footprints.push({ type: 'temple', x: TP.x, z: TP.z, w: TP.w, d: TP.d, yaw });
    // 基壇の上の高さ（神殿の中の床・火の高さ）
    SP.temple.top = yP;
  }

  // ======================= 嶺道の道標 =======================
  function buildMarkers() {
    for (const m of SP.markers) {
      const h = 1.3 + 0.3 * ((m.k * 7) % 3) / 2, tilt = (((m.k * 53) % 17) - 8) * 0.9;
      const lean = v3.norm([Math.sin(tilt * DEG) * 0.5, 1, Math.sin(tilt * DEG) * 0.4]);
      const c = [m.x, m.y + h / 2 - 0.25, m.z];
      const a = m.yaw * DEG, ff = [Math.sin(a), 0, Math.cos(a)];
      obox(B, 'ashlar', c, lean, ff, v3.norm(v3.cross(lean, ff)), h + 0.5, 0.42, 0.32, mul(mix(MOSS, STONE, 0.55), 0.9));
      // 足もとの石積み
      for (let k = 0; k < 3; k++) {
        const ang = k * 2.1 + m.k, rr = 0.45;
        box(B, 'ashlar', m.x + Math.cos(ang) * rr, m.y - 0.15, m.z + Math.sin(ang) * rr, 0.42, 0.36, 0.32, m.yaw + k * 40, { shade: mul(MOSS, 1.05) });
      }
      circle(m.x, m.z, 0.42, { y0: m.y - 1, y1: m.y + h });
    }
  }

  return { footprints, lamps, stat };
}
