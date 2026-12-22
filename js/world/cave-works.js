// 洞窟の中の建造物（2026-12-21。⑩ 地下のつながり。利用者の指示「洞窟内に建造物（遺跡や軍事基地、研究所なども追加）」）。
//   形・名前・数は Claude の案（docs/DESIGN.md の「⑩ 地下のつながり」❓）。部屋の場所は world/cave-plan.js の NODES（RT・MC・WF・KD）と口 BM
//   冥祠（古蹟の下の広間 RT）：敷石の参道・柱 6 本（2 本は折れて、胴が床に転がる）・二段の壇・祭壇と青白い火・火の鉢 2 つ・石燈 2 つ・石碑・奥の封じた石の扉
//   兵窟（廢營の下の広間 MC）：木箱・弾薬箱・ドラム缶・発電機・寝台・机と椅子と無線機・地図の板・土嚢・吊った電球
//     營穴への通り道：鉄の肋（坑道の枠）と天井の板・壁の電球。營穴の口：コンクリートの門・開いた鉄の柵・黄色の警告灯（点滅）・縞の札
//   冥瀑の間（WF）：調べに来た人の跡（折りたたみの机・試料の瓶・鉄の箱・三脚の灯・滝壺へ下ろしたポンプの管・水位の竿）
//   嶽窟の奥（KD）：小さな石燈と供え石
//   → 村と同じ入れ物（B）に貯める（描画命令は増えない）。灯りは world/bunker.js（作業灯）と render/spirit-fire.js（青白い火）が描く。
//     壇の床は、地面の下の層（洞窟の床）の上に足す面（world/floors.js の under）
import { box, obox, prism, v3 } from './build-kit.js';
import { createRandom } from '../core/random.js';

const DEG = Math.PI / 180;
const STONE = [0.84, 0.87, 0.93];   // 冷えた古い石（少し青い）
const DARK = [0.5, 0.52, 0.58];     // 煤けた石
const MOSS = [0.52, 0.58, 0.48];
const OLIVE = [0.3, 0.33, 0.22];    // 軍の緑（鉄）
const KHAKI = [0.5, 0.45, 0.33];    // 土嚢（布）
const RUST = [0.32, 0.22, 0.16];
const IRON = [0.17, 0.17, 0.18];
const YELLOW = [0.82, 0.64, 0.1];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/**
 * @param {object} B 村の入れ物（build-kit.js の builder）
 * @param {{ land: object, terrain: object, obstacles: object, floors: object, sight?: object, seed?: number }} ctx
 * @returns {{ footprints: object[], lamps: object[], fires: object[], stat: object } | null}
 */
export function buildCaveWorks(B, { land, terrain, obstacles, floors, sight = null, seed = 1 }) {
  const C = land?.cave;
  if (!C?.baked || !C.node) return null;
  const rand = createRandom(seed + 4421), rnd = () => rand.next();
  const stat = { circles: 0, floors: 0, sight: 0, pillars: 0, ribs: 0, items: 0 };
  const footprints = [], lamps = [], fires = [];
  const q = (x, z) => C.at(x, z);
  const fl = (x, z) => q(x, z)?.floor ?? null;
  /** 洞窟の空いた所で、壁から m より離れているか */
  const open = (x, z, m = 0.5) => { const a = q(x, z); return !!a && a.d < -m; };
  const head = (x, z) => { const a = q(x, z); return a ? a.ceil - a.floor : 0; };
  const circle = (x, z, r, y0, y1) => { obstacles.add(x, z, r, true, { y0, y1 }); stat.circles++; };
  const yawOf = (fx, fz) => Math.atan2(fx, fz) / DEG;
  /** 地点 (x, z) から向き (dx, dz) へ進んで、壁（壁から m の所）に着くまでの距離（max まで） */
  const reach = (x, z, dx, dz, m = 0.25, max = 14) => {
    let s = 0;
    for (; s < max; s += 0.2) if (!open(x + dx * s, z + dz * s, m)) break;
    return s;
  };
  /** 地面に寝かせた（立てた）石の箱：中心 c（底の高さ）、向き f、大きさ */
  const stoneBox = (x, y0, z, w, d, h, yaw, shade = STONE, surf = 'ashlar') => box(B, surf, x, y0, z, w, d, h, yaw, { shade, grad: [0.62, 1] });

  buildShrine();
  buildCamp();
  buildGunTunnel();
  buildPortal();
  buildFallPost();
  buildGakuShrine();
  return { footprints, lamps, fires, stat };

  // ======================= 冥祠（古蹟の下の広間） =======================
  function buildShrine() {
    const R = C.node('RT'), tp = C.passages.find((p) => p.id === 'temple');
    if (!R || !tp || fl(R.x, R.z) == null) return;
    // 参道の向き：通り道が広間に入る所から、広間の真ん中へ
    let e = tp.samples[tp.samples.length - 1];
    for (const s of tp.samples) if (Math.hypot(s.x - R.x, s.z - R.z) < R.r + 1) { e = s; break; }
    let fx = R.x - e.x, fz = R.z - e.z;
    { const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L; }
    const rx = fz, rz = -fx, yaw = yawOf(fx, fz);
    const P = (s, l) => [R.x + fx * s + rx * l, R.z + fz * s + rz * l];
    const y0 = fl(R.x, R.z);
    const sIn = -Math.min(10, Math.hypot(e.x - R.x, e.z - R.z) - 0.5);

    // 壇：奥の壁から 0.6 m 手前まで（壁の形に合わせて奥行きを決める）
    const back = Math.min(...[-3.6, 0, 3.6].map((l) => { const [x, z] = P(4, l); return 4 + reach(x, z, fx, fz, 0.3, 9); })) - 0.6;
    const sF = Math.min(3.9, back - 3.2), dep1 = back - sF, dep2 = Math.max(1.8, dep1 - 1.4);
    const [c1x, c1z] = P(sF + dep1 / 2, 0), [c2x, c2z] = P(back - dep2 / 2, 0);
    const top1 = y0 + 0.3, top2 = y0 + 0.6;
    stoneBox(c1x, y0 - 0.2, c1z, 7.6, dep1, 0.5, yaw, mul(STONE, 0.9), 'ashlar');
    box(B, 'flags', c1x, top1 - 0.02, c1z, 7.5, dep1 - 0.1, 0.02, yaw, { shade: STONE });
    stoneBox(c2x, y0 - 0.2, c2z, 5.8, dep2, 0.8, yaw, mul(STONE, 0.95), 'ashlar');
    box(B, 'flags', c2x, top2 - 0.02, c2z, 5.7, dep2 - 0.1, 0.02, yaw, { shade: STONE });
    floors.addFloor({ cx: c1x, cz: c1z, yaw, hw: 3.8, hd: dep1 / 2, y: top1, under: true });
    floors.addFloor({ cx: c2x, cz: c2z, yaw, hw: 2.9, hd: dep2 / 2, y: top2, under: true });
    stat.floors += 2;
    if (sight) { sight.addYawBox(c1x, y0, c1z, 7.6, dep1, 0.3, yaw); sight.addYawBox(c2x, y0, c2z, 5.8, dep2, 0.6, yaw); stat.sight += 2; }

    // 祭壇と青白い火
    const sA = back - dep2 / 2 + 0.1, [ax, az] = P(sA, 0);
    stoneBox(ax, top2, az, 2.0, 0.95, 0.92, yaw, mul(STONE, 0.82));
    stoneBox(ax, top2 + 0.92, az, 2.3, 1.2, 0.14, yaw, STONE);
    { const [px, pz] = P(sA - 0.49, 0); stoneBox(px, top2 + 0.18, pz, 1.4, 0.06, 0.56, yaw, mul(DARK, 0.9)); }   // 前の面の彫り（暗く窪んだ板）
    fires.push({ kind: 'altar', p: [ax, top2 + 1.08, az], size: 0.95, deep: true });
    circle(ax, az, 1.15, y0 - 1, top2 + 1.3);
    if (sight) { sight.addYawBox(ax, top2, az, 2.3, 1.2, 1.06, yaw); stat.sight++; }

    // 奥の封じた石の扉：枠の柱・まぐさ・扉の板（横の帯と、真ん中の丸い封印）
    {
      const sD = back + 0.15, H0 = top2, room = head(...P(sD, 0)) - 0.6 - 0.35;
      const Hd = Math.max(2.6, Math.min(4.4, room));
      for (const sd of [-1, 1]) { const [x, z] = P(sD, sd * 2.05); stoneBox(x, H0 - 0.1, z, 0.6, 0.75, Hd + 0.1, yaw, mul(STONE, 0.88)); circle(x, z, 0.45, y0 - 1, H0 + Hd); }
      { const [x, z] = P(sD, 0); stoneBox(x, H0 + Hd, z, 4.8, 0.8, 0.55, yaw, mul(STONE, 0.92)); }
      { const [x, z] = P(sD + 0.12, 0); stoneBox(x, H0, z, 3.5, 0.42, Hd, yaw, mul(DARK, 0.85)); }
      for (const k of [0.22, 0.5, 0.78]) { const [x, z] = P(sD - 0.12, 0); stoneBox(x, H0 + Hd * k - 0.06, z, 3.45, 0.06, 0.12, yaw, mul(DARK, 0.65)); }
      const [sx, sz] = P(sD - 0.12, 0), dn = [-fx, 0, -fz];
      prism(B, 'ashlar', [sx, H0 + Hd * 0.5, sz], dn, 0.18, 0.62, 12, mul(STONE, 0.7), { capShade: mul(STONE, 0.95) });
      prism(B, 'ashlar', [sx - fx * 0.1, H0 + Hd * 0.5, sz - fz * 0.1], dn, 0.12, 0.3, 10, mul(DARK, 0.6));
      if (sight) { const [x, z] = P(sD + 0.1, 0); sight.addYawBox(x, H0, z, 4.8, 0.6, Hd + 0.5, yaw); stat.sight++; }
      circle(sx, sz, 1.4, y0 - 1, H0 + Hd);
    }

    // 火の鉢 2 つ（壇の前の角）
    for (const sd of [-1, 1]) {
      const [x, z] = P(sF - 0.7, sd * 3.0), gy = fl(x, z) ?? y0;
      prism(B, 'ashlar', [x, gy + 0.08, z], [0, 1, 0], 0.16, 0.42, 10, mul(STONE, 0.8));
      prism(B, 'ashlar', [x, gy + 0.6, z], [0, 1, 0], 0.88, 0.14, 8, mul(STONE, 0.85));
      prism(B, 'ashlar', [x, gy + 1.13, z], [0, 1, 0], 0.22, 0.5, 12, mul(DARK, 0.9), { capShade: mul(IRON, 1.4) });
      fires.push({ kind: 'brazier', p: [x, gy + 1.3, z], size: 0.75, deep: true });
      circle(x, z, 0.55, gy - 1, gy + 1.5);
    }

    // 参道の敷石（ところどころ欠ける・少しずつ高さが違う）
    for (let s = sIn + 0.5; s < sF - 0.3; s += 0.92) for (const l of [-0.6, 0.6]) {
      if (rnd() < 0.08) continue;
      const [x, z] = P(s + (rnd() - 0.5) * 0.06, l + (rnd() - 0.5) * 0.06), gy = fl(x, z);
      if (gy == null || !open(x, z, 0.4)) continue;
      box(B, 'flags', x, gy - 0.1, z, 1.12, 0.86, 0.13 + (rnd() - 0.5) * 0.03, yaw + (rnd() - 0.5) * 3, { shade: mul(STONE, 0.82 + rnd() * 0.15) });
    }
    // 石燈 2 つ（参道の入口）
    for (const sd of [-1, 1]) {
      const [x, z] = P(sIn + 1.2, sd * 1.9);
      if (!open(x, z, 0.5)) continue;
      lantern(x, z, yaw, 1);
    }

    // 柱 6 本（2 本は折れている）
    const COLS = [[-6.4, -3.6], [-6.4, 3.6], [-2.9, -3.6], [-2.9, 3.6], [0.6, -3.6], [0.6, 3.6]];
    const broken = [3, 4];
    COLS.forEach(([s, l], i) => {
      const [x, z] = P(s, l);
      if (!open(x, z, 0.7)) return;
      const gy = fl(x, z), hd = head(x, z), full = Math.min(5.8, hd + 0.4);   // 天井が低い所は、天井の岩に埋める
      const br = broken.includes(i), hh = br ? (i === 3 ? 1.9 : 3.1) : full;
      const sh = 0.86 + rnd() * 0.12;
      stoneBox(x, gy - 0.15, z, 1.15, 1.15, 0.5, yaw + 45 * (i % 2), mul(STONE, sh * 0.9));
      prism(B, 'ashlar', [x, gy + 0.44, z], [0, 1, 0], 0.18, 0.52, 12, mul(STONE, sh));
      const shaftTop = br ? gy + hh : gy + hh - 0.55;
      prism(B, 'ashlar', [x, (gy + 0.53 + shaftTop) / 2, z], [0, 1, 0], shaftTop - gy - 0.53, 0.4, 12, mix(mul(STONE, sh), MOSS, 0.12),
        { caps: br, bulge: 0.03, capShade: mul(STONE, 1.05) });
      if (!br) {
        prism(B, 'ashlar', [x, shaftTop + 0.08, z], [0, 1, 0], 0.16, 0.5, 12, mul(STONE, sh));
        stoneBox(x, shaftTop + 0.16, z, 1.05, 1.05, 0.39, yaw, mul(STONE, sh * 0.95));
      } else {
        // 落ちた胴と柱頭：倒れた向きへ並べて転がす
        const a = (i === 3 ? 35 : -120) * DEG + yaw * DEG, ux = Math.sin(a), uz = Math.cos(a);
        for (let k = 0; k < 2; k++) {
          const cx = x + ux * (1.3 + k * 1.05), cz = z + uz * (1.3 + k * 1.05), gg = fl(cx, cz);
          if (gg == null || !open(cx, cz, 0.45)) continue;
          const tw = (rnd() - 0.5) * 0.5, ax2 = v3.norm([ux * Math.cos(tw) - uz * Math.sin(tw), 0, uz * Math.cos(tw) + ux * Math.sin(tw)]);
          prism(B, 'ashlar', [cx, gg + 0.38, cz], ax2, 0.95, 0.4, 12, mul(STONE, 0.8 + rnd() * 0.1), { capShade: mul(STONE, 1.0) });
          circle(cx, cz, 0.55, gg - 1, gg + 0.8);
        }
        const kx = x + ux * 3.4, kz = z + uz * 3.4, kg = fl(kx, kz);
        if (kg != null && open(kx, kz, 0.6)) {
          const t = 0.35, A = v3.norm([ux, 0, uz]), Nn = v3.norm([-uz * Math.sin(t), Math.cos(t), ux * Math.sin(t)]), Bv = v3.norm(v3.cross(Nn, A));
          obox(B, 'ashlar', [kx, kg + 0.3, kz], A, Bv, Nn, 1.05, 1.05, 0.39, mul(STONE, 0.82));
          circle(kx, kz, 0.6, kg - 1, kg + 0.8);
        }
      }
      circle(x, z, 0.62, gy - 1, gy + hh + 0.5);
      if (sight) { sight.addCyl(x, z, 0.45, gy, gy + hh); stat.sight++; }
      stat.pillars++;
    });

    // 石碑：左右の壁ぎわに 2 つずつ（1 つは倒れている）
    let n = 0;
    for (const s of [-4.6, 1.8]) for (const sd of [-1, 1]) {
      const [bx, bz] = P(s, 0), w = reach(bx, bz, rx * sd, rz * sd, 0.3, 11) - 0.9;
      if (w < 4.6) continue;
      const [x, z] = P(s, sd * w), gy = fl(x, z);
      if (gy == null) continue;
      const lean = n === 2 ? 1.25 : (rnd() - 0.5) * 0.12;   // 1 つは倒れている
      const up = v3.norm([-rx * sd * Math.sin(lean), Math.cos(lean), -rz * sd * Math.sin(lean)]), along = [fx, 0, fz], thick = v3.norm(v3.cross(along, up));
      const hgt = 2.1, c = v3.add([x, gy - 0.1, z], v3.mul(up, hgt / 2));
      obox(B, 'ashlar', c, up, along, thick, hgt, 0.95, 0.26, mul(STONE, 0.78 + rnd() * 0.12));
      // 刻んだ字の行（部屋の内へ向く面）
      const fs = Math.sign(v3.dot(thick, [-rx * sd, 0, -rz * sd])) || 1;
      if (n !== 2) for (let k = 0; k < 4; k++) obox(B, 'ashlar', v3.add(c, v3.add(v3.mul(up, 0.55 - k * 0.3), v3.mul(thick, 0.135 * fs))), up, along, thick, 0.05, 0.7, 0.02, mul(DARK, 0.6));
      circle(x, z, 0.6, gy - 1, gy + 2.2);
      n++;
    }
    // 瓦礫：壁ぎわに崩れた切り石
    for (let k = 0; k < 12; k++) {
      const a = rnd() * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), w = reach(R.x, R.z, dx, dz, 0.3, 12) - 0.6 - rnd() * 1.2;
      const x = R.x + dx * w, z = R.z + dz * w, gy = fl(x, z);
      if (gy == null || w < 6 || !open(x, z, 0.3)) continue;
      const s = 0.35 + rnd() * 0.45;
      stoneBox(x, gy - 0.05, z, s * 1.4, s, s * 0.8, rnd() * 360, mul(STONE, 0.7 + rnd() * 0.2));
    }
  }

  /** 石燈（嶽窟・冥祠の参道）：台・竿・火袋・笠。火は青白い（render/spirit-fire.js の lantern） */
  function lantern(x, z, yaw, k = 1) {
    const gy = fl(x, z);
    if (gy == null) return;
    stoneBox(x, gy - 0.1, z, 0.62 * k, 0.62 * k, 0.32 * k, yaw, mul(STONE, 0.85));
    prism(B, 'ashlar', [x, gy + (0.22 + 0.42) * k, z], [0, 1, 0], 0.84 * k, 0.12 * k, 8, mul(STONE, 0.9));
    stoneBox(x, gy + 0.64 * k, z, 0.5 * k, 0.5 * k, 0.1 * k, yaw, mul(STONE, 0.88));
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {   // 火袋の 4 本の柱（間から火が見える）
      const a = yaw * DEG, ox = (u * Math.cos(a) + v * Math.sin(a)) * 0.19 * k, oz = (-u * Math.sin(a) + v * Math.cos(a)) * 0.19 * k;
      stoneBox(x + ox, gy + 0.74 * k, z + oz, 0.08 * k, 0.08 * k, 0.34 * k, yaw, mul(STONE, 0.85));
    }
    stoneBox(x, gy + 1.08 * k, z, 0.72 * k, 0.72 * k, 0.1 * k, yaw, mul(STONE, 0.9));
    stoneBox(x, gy + 1.18 * k, z, 0.46 * k, 0.46 * k, 0.12 * k, yaw, mul(STONE, 0.86));
    fires.push({ kind: 'lantern', p: [x, gy + 0.75 * k + 0.12, z], size: 0.38 * k, k: 1.25, deep: true });   // 火袋の中：舌の根元を火袋の床（0.74k）に置き、明るく（前は高すぎて笠に隠れ、撮ってもほとんど見えなかった）
    circle(x, z, 0.42 * k, gy - 1, gy + 1.4 * k);
  }

  // ======================= 兵窟（廢營の下の広間） =======================
  function buildCamp() {
    const M = C.node('MC');
    if (!M || fl(M.x, M.z) == null) return;
    const y0 = fl(M.x, M.z);
    // 壁ぎわの置き場所：真ん中から 64 の向きへ進み、壁の 1.1 m 手前（通り道の口は、壁が遠いので使わない）
    const spots = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), w = reach(M.x, M.z, dx, dz, 0.25, 16);
      spots.push({ a, dx, dz, w, ok: w < M.r + 2.5 });
    }
    for (let i = 0; i < 64; i++) {   // 口のそば（両隣 4 つの向きのどれかが口）も使わない
      for (let k = -4; k <= 4; k++) if (!spots[(i + k + 64) % 64].ok) spots[i].bad = true;
    }
    const free = spots.filter((s) => s.ok && !s.bad);
    const used = [];
    const take = (minGap = 2.4) => {
      for (let t = 0; t < free.length; t++) {
        const s = free[Math.floor(rnd() * free.length)];
        const x = M.x + s.dx * (s.w - 1.1), z = M.z + s.dz * (s.w - 1.1);
        if (used.some((u) => Math.hypot(u[0] - x, u[1] - z) < minGap)) continue;
        if (!open(x, z, 0.6)) continue;
        used.push([x, z]);
        return { x, z, ix: -s.dx, iz: -s.dz };   // ix, iz：部屋の内へ向く
      }
      return null;
    };
    const place = (fn) => { const s = take(); if (s) { fn(s); stat.items++; } };
    for (let k = 0; k < 2; k++) place(crates);
    for (let k = 0; k < 2; k++) place(cot);
    place(drums);
    place(generator);
    place(ammo);
    place(mapBoard);
    place(crates);

    // 真ん中：机と椅子と無線機（入口と營穴への口を結ぶ道から離れた所）
    const tbl = farFromRoute(M, 2.6, 3.2);
    if (tbl) {
      const { x, z } = tbl, gy = fl(x, z) ?? y0, yw = 20;
      table(x, z, gy, yw, 1.5, 0.8);
      box(B, 'steel', x - 0.35, gy + 0.78, z, 0.42, 0.28, 0.24, yw, { shade: mul(OLIVE, 0.8) });   // 無線機
      box(B, 'steel', x - 0.35, gy + 1.02, z + 0.1, 0.02, 0.02, 0.5, yw, { shade: IRON });          // 竿
      lamps.push({ kind: 'green', p: [x - 0.35 + 0.1, gy + 0.93, z - 0.15], n: [0, 0, -1], size: 0.05, cave: true });
      box(B, 'cloth', x + 0.3, gy + 0.78, z + 0.05, 0.42, 0.3, 0.01, yw + 8, { shade: [0.75, 0.72, 0.62] });   // 地図
      for (const [ox, oz, ry] of [[0.2, -0.75, 200], [-0.5, 0.75, 10]]) chair(x + ox, z + oz, fl(x + ox, z + oz) ?? gy, yw + ry);
      circle(x, z, 0.95, gy - 1, gy + 1.0);
      if (sight) { sight.addYawBox(x, gy, z, 1.5, 0.8, 0.8, yw); stat.sight++; }
    }
    // 吊った電球 3 つ（1 つはちらつく）と、天井の電線
    const bulbs = [[M.x, M.z], [M.x - 3.2, M.z + 1.4], [M.x + 3.0, M.z - 2.2]].filter(([x, z]) => open(x, z, 0.8));
    bulbs.forEach(([x, z], i) => {
      const a = q(x, z), yb = Math.min(a.ceil - 0.9, a.floor + 3.0);
      box(B, 'steel', x, yb + 0.12, z, 0.02, 0.02, a.ceil - yb - 0.05, 0, { shade: IRON });
      prism(B, 'steel', [x, yb + 0.08, z], [0, 1, 0], 0.12, 0.09, 8, IRON);
      lamps.push({ kind: 'white', p: [x, yb, z], n: [0, -1, 0], size: 0.32, flicker: i === 2, cave: true });
      if (i) { const [px, pz] = bulbs[0], b0 = q(px, pz), dx = x - px, dz = z - pz, L = Math.hypot(dx, dz);
        const yc = Math.min(a.ceil, b0.ceil) - 0.15, A = [dx / L, 0, dz / L];
        obox(B, 'steel', [(x + px) / 2, yc, (z + pz) / 2], A, [-A[2], 0, A[0]], [0, 1, 0], L, 0.02, 0.02, IRON); }
    });
    // 土嚢：營穴へ向かう口（南東）の前に、弧に積む
    {
      // 通り道 gun の点は分かれ目 FJ1 → 兵窟 → 營穴 の順。兵窟の真ん中に近い点より後ろ（營穴の側）から探す
      const gun = C.passages.find((p) => p.id === 'gun'), sp = gun?.samples || [];
      let mi = 0; sp.forEach((s, i) => { if (Math.hypot(s.x - M.x, s.z - M.z) < Math.hypot(sp[mi].x - M.x, sp[mi].z - M.z)) mi = i; });
      const ex = sp.slice(mi).find((s) => Math.hypot(s.x - M.x, s.z - M.z) > M.r + 1.5);
      if (ex) {
        // 口の片側に寄せる（もう片側は通れる）
        let dx = ex.x - M.x, dz = ex.z - M.z; const L = Math.hypot(dx, dz); dx /= L; dz /= L;
        for (const sd of [1, -1]) {
          const cx = M.x + dx * (M.r - 2.4) - dz * sd * 2.3, cz = M.z + dz * (M.r - 2.4) + dx * sd * 2.3;
          if (!open(cx, cz, 0.7) || segDist(cx, cz, M, ex) < 2.0) continue;
          sandbags(cx, cz, dx, dz, 2.0, 3);
          break;
        }
      }
    }
  }

  // ---- 兵窟の小物 ----
  function crates({ x, z, ix, iz }) {
    const gy = fl(x, z), yw = yawOf(ix, iz) + (rnd() - 0.5) * 20;
    const n = 2 + Math.floor(rnd() * 2);
    for (let k = 0; k < n; k++) {
      const s = k < 2 ? 1.0 : 0.8, ox = k === 1 ? 1.05 : 0, oy = k === 2 ? 0.82 : 0;
      const a = yw * DEG, px = x + Math.cos(a) * ox, pz = z - Math.sin(a) * ox, sh = mul([0.62, 0.52, 0.38], 0.8 + rnd() * 0.25);
      const yb = (fl(px, pz) ?? gy) + oy;
      box(B, 'wood', px, yb, pz, s, s * 0.85, s * 0.82, yw + (rnd() - 0.5) * 8, { shade: sh });
      box(B, 'wood', px, yb + s * 0.36, pz, s + 0.02, s * 0.85 + 0.02, 0.08, yw, { shade: mul(sh, 0.7), top: false });   // 帯
      circle(px, pz, s * 0.62, yb - 1, yb + s * 0.82);
    }
  }
  function cot({ x, z, ix, iz }) {
    const gy = fl(x, z), yw = yawOf(-iz, ix);   // 壁に沿って長く置く
    for (const [u, v] of [[-0.95, -0.36], [0.95, -0.36], [0.95, 0.36], [-0.95, 0.36]]) {
      const a = yw * DEG, px = x + Math.cos(a) * v + Math.sin(a) * u, pz = z - Math.sin(a) * v + Math.cos(a) * u;
      box(B, 'steel', px, gy, pz, 0.04, 0.04, 0.42, yw, { shade: OLIVE });
    }
    box(B, 'steel', x, gy + 0.38, z, 0.78, 2.0, 0.05, yw, { shade: mul(OLIVE, 0.9) });
    box(B, 'cloth', x, gy + 0.43, z, 0.74, 1.94, 0.08, yw, { shade: mul(OLIVE, 1.15) });
    box(B, 'cloth', x, gy + 0.5, z + 0, 0.7, 1.1, 0.06, yw + 4, { shade: [0.36, 0.34, 0.26] });   // 毛布
    circle(x, z, 0.95, gy - 1, gy + 0.6);
  }
  function drums({ x, z }) {
    const gy = fl(x, z);
    const spots = [[0, 0], [0.62, 0.1], [0.3, 0.58], [-0.2, -0.65]];
    spots.forEach(([ox, oz], k) => {
      const px = x + ox, pz = z + oz, yb = fl(px, pz) ?? gy, col = k === 2 ? mul(RUST, 1.4) : k === 1 ? [0.22, 0.28, 0.4] : OLIVE;
      if (k === 3) {   // 1 つは倒れている
        const a = rnd() * 6.28;
        prism(B, 'steel', [px, yb + 0.29, pz], [Math.cos(a), 0, Math.sin(a)], 0.88, 0.29, 12, col, { capShade: mul(col, 0.7) });
      } else {
        prism(B, 'steel', [px, yb + 0.44, pz], [0, 1, 0], 0.88, 0.29, 12, col, { capShade: mul(col, 0.75) });
        for (const hy of [0.3, 0.6]) prism(B, 'steel', [px, yb + hy, pz], [0, 1, 0], 0.03, 0.3, 12, mul(col, 0.7), { caps: false });
      }
      circle(px, pz, 0.36, yb - 1, yb + 0.9);
    });
  }
  function generator({ x, z, ix, iz }) {
    const gy = fl(x, z), yw = yawOf(-iz, ix);
    box(B, 'steel', x, gy, z, 1.4, 0.8, 0.1, yw, { shade: IRON });
    box(B, 'steel', x, gy + 0.1, z, 1.3, 0.72, 0.75, yw, { shade: OLIVE });
    box(B, 'steel', x + ix * 0.37, gy + 0.35, z + iz * 0.37, 0.6, 0.02, 0.3, yw, { shade: mul(IRON, 1.5) });   // 計器の板
    prism(B, 'steel', [x - ix * 0.2, gy + 1.0, z - iz * 0.2], [0, 1, 0], 0.5, 0.06, 8, mul(RUST, 1.2));          // 排気管
    lamps.push({ kind: 'red', p: [x + ix * 0.39, gy + 0.6, z + iz * 0.39], n: [ix, 0, iz], size: 0.04, cave: true });
    circle(x, z, 0.85, gy - 1, gy + 1.0);
    if (sight) { sight.addYawBox(x, gy, z, 1.3, 0.72, 0.85, yw); stat.sight++; }
  }
  function ammo({ x, z, ix, iz }) {
    const gy = fl(x, z), yw = yawOf(-iz, ix);
    for (let k = 0; k < 6; k++) {
      const row = k % 3, lay = Math.floor(k / 3), a = yw * DEG, o = (row - 1) * 0.74;
      const px = x + Math.cos(a) * o, pz = z - Math.sin(a) * o;
      box(B, 'steel', px, gy + lay * 0.3, pz, 0.7, 0.36, 0.29, yw + (rnd() - 0.5) * 6, { shade: mul(OLIVE, 0.85 + rnd() * 0.2) });
    }
    circle(x, z, 1.15, gy - 1, gy + 0.7);
  }
  function mapBoard({ x, z, ix, iz }) {
    const gy = fl(x, z), yw = yawOf(ix, iz), bx = x - ix * 0.55, bz = z - iz * 0.55;
    for (const sd of [-1, 1]) { const a = yw * DEG; box(B, 'wood', bx + Math.cos(a) * sd * 0.62, gy, bz - Math.sin(a) * sd * 0.62, 0.06, 0.06, 1.9, yw, { shade: [0.5, 0.42, 0.32] }); }
    box(B, 'wood', bx, gy + 0.9, bz, 1.4, 0.04, 0.95, yw, { shade: [0.45, 0.38, 0.3] });
    box(B, 'cloth', bx + ix * 0.03, gy + 0.96, bz + iz * 0.03, 1.25, 0.01, 0.82, yw, { shade: [0.72, 0.7, 0.6] });
    for (let k = 0; k < 4; k++) box(B, 'cloth', bx + ix * 0.04 + (rnd() - 0.5) * 0.8, gy + 1.05 + rnd() * 0.6, bz + iz * 0.04 + (rnd() - 0.5) * 0.3, 0.05, 0.01, 0.05, yw, { shade: [0.8, 0.12, 0.08] });   // 赤い印
    circle(bx, bz, 0.75, gy - 1, gy + 1.9);
  }
  function table(x, z, gy, yw, w, d) {
    const a = yw * DEG;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = x + Math.cos(a) * u * (w / 2 - 0.06) + Math.sin(a) * v * (d / 2 - 0.06), pz = z - Math.sin(a) * u * (w / 2 - 0.06) + Math.cos(a) * v * (d / 2 - 0.06);
      box(B, 'steel', px, gy, pz, 0.04, 0.04, 0.74, yw, { shade: IRON });
    }
    box(B, 'wood', x, gy + 0.74, z, w, d, 0.04, yw, { shade: [0.55, 0.46, 0.34] });
  }
  function chair(x, z, gy, yw) {
    box(B, 'steel', x, gy, z, 0.42, 0.42, 0.44, yw, { shade: mul(OLIVE, 0.9), top: true });
    const a = yw * DEG, bx = x - Math.sin(a) * 0.19, bz = z - Math.cos(a) * 0.19;
    box(B, 'steel', bx, gy + 0.44, bz, 0.42, 0.04, 0.44, yw, { shade: mul(OLIVE, 0.85) });
    circle(x, z, 0.32, gy - 1, gy + 0.9);
  }
  /** 土嚢の弧：真ん中 (cx, cz)、前 (dx, dz)、長さ L、段の数 rows */
  function sandbags(cx, cz, dx, dz, L, rows) {
    const rx = -dz, rz = dx, yw = yawOf(dx, dz);
    for (let r = 0; r < rows; r++) {
      const n = Math.floor(L / 0.58) - r;
      for (let k = 0; k < n; k++) {
        const t = (k - (n - 1) / 2) * 0.58 + (r % 2) * 0.29, bend = -0.08 * t * t;
        const x = cx + rx * t + dx * bend, z = cz + rz * t + dz * bend, gy = fl(x, z);
        if (gy == null) continue;
        box(B, 'cloth', x, gy + r * 0.2, z, 0.6, 0.34, 0.21, yw + Math.atan(0.16 * t) / DEG + (rnd() - 0.5) * 10, { shade: mul(KHAKI, 0.85 + rnd() * 0.2) });
      }
    }
    for (let t = -L / 2; t <= L / 2 + 0.01; t += 0.6) {
      const x = cx + rx * t, z = cz + rz * t, gy = fl(x, z);
      if (gy != null) circle(x, z, 0.38, gy - 1, gy + rows * 0.2 + 0.2);
    }
    if (sight) { const gy = fl(cx, cz) ?? 0; sight.addYawBox(cx, gy, cz, L, 0.4, rows * 0.2, yw); stat.sight++; }
  }

  // ======================= 營穴への通り道：鉄の肋と天井の板・壁の電球 =======================
  function buildGunTunnel() {
    const gun = C.passages.find((p) => p.id === 'gun'), M = C.node('MC'), mouth = C.mouths.find((m) => m.id === 'BM');
    if (!gun || !M || !mouth) return;
    const S = gun.samples;
    let acc = 0, prev = null, k = 0;
    for (let i = 1; i < S.length - 1; i++) {
      const s = S[i];
      acc += Math.hypot(s.x - S[i - 1].x, s.z - S[i - 1].z);
      if (Math.hypot(s.x - M.x, s.z - M.z) < M.r + 1.5) { acc = 0; continue; }      // 兵窟の中は付けない
      if (Math.hypot(s.x - mouth.x, s.z - mouth.z) < 3.5) break;                   // 口は門（buildPortal）
      if (acc < 3.2) continue;
      acc = 0;
      let tx = S[i + 1].x - S[i - 1].x, tz = S[i + 1].z - S[i - 1].z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const nx = -tz, nz = tx, a = q(s.x, s.z);
      if (!a || a.d > -0.6) continue;
      const wl = reach(s.x, s.z, nx, nz, 0.12, 4), wr = reach(s.x, s.z, -nx, -nz, 0.12, 4);
      if (wl < 0.6 || wr < 0.6) continue;
      const half = (wl + wr) / 2, cx = s.x + nx * (wl - wr) / 2, cz = s.z + nz * (wl - wr) / 2, c = q(cx, cz);
      if (!c) continue;
      const gy = c.floor, crown = c.ceil - 0.18;
      const sideL = q(cx + nx * (half - 0.25), cz + nz * (half - 0.25)), sideR = q(cx - nx * (half - 0.25), cz - nz * (half - 0.25));
      const knee = Math.max(gy + 1.3, Math.min(gy + 2.2, Math.min(sideL?.ceil ?? crown, sideR?.ceil ?? crown) - 0.2, crown - 0.5));
      if (crown - gy < 2.0) continue;
      const Pn = (l, y) => [cx + nx * l, y, cz + nz * l], T = [tx, 0, tz];
      const pts = [Pn(half - 0.1, gy - 0.1), Pn(half - 0.12, knee), Pn(half * 0.42, crown), Pn(-half * 0.42, crown), Pn(-half + 0.12, knee), Pn(-half + 0.1, gy - 0.1)];
      const col = mul(RUST, 0.9 + rnd() * 0.3);
      for (let j = 0; j + 1 < pts.length; j++) {
        const A = pts[j], Bp = pts[j + 1], d = v3.sub(Bp, A), L = Math.hypot(...d), ax = v3.mul(d, 1 / L), nn = v3.norm(v3.cross(ax, T));
        obox(B, 'steel', v3.mul(v3.add(A, Bp), 0.5), ax, T, nn, L + 0.08, 0.16, 0.14, col);
      }
      // 前の肋との間の、天井の板（坑道の天井を押さえる）
      if (prev && Math.hypot(prev.cx - cx, prev.cz - cz) < 4.5) {
        for (const l of [-0.6, 0, 0.6]) {
          const A = [prev.cx + prev.nx * l * prev.half * 0.7, prev.crown + 0.1, prev.cz + prev.nz * l * prev.half * 0.7], Bp = [cx + nx * l * half * 0.7, crown + 0.1, cz + nz * l * half * 0.7];
          const d = v3.sub(Bp, A), L = Math.hypot(...d), ax = v3.mul(d, 1 / L), side = v3.norm(v3.cross([0, 1, 0], ax)), up = v3.cross(ax, side);
          obox(B, 'wood', v3.mul(v3.add(A, Bp), 0.5), ax, side, up, L, 0.24, 0.05, mul([0.48, 0.4, 0.3], 0.8 + rnd() * 0.25));
        }
      }
      // 1 つおきに壁の電球（金網の籠）
      if (k % 2 === 0) {
        const p = Pn(half - 0.3, knee - 0.25);
        box(B, 'steel', p[0], p[1] - 0.06, p[2], 0.14, 0.14, 0.16, yawOf(tx, tz), { shade: IRON });
        lamps.push({ kind: 'white', p: [p[0] - nx * 0.06, p[1], p[2] - nz * 0.06], n: [-nx, 0, -nz], size: 0.22, flicker: k % 6 === 4, cave: true });
      }
      prev = { cx, cz, nx, nz, half, crown };
      k++; stat.ribs++;
    }
  }

  // ======================= 營穴の口：コンクリートの門・開いた鉄の柵・警告灯 =======================
  function buildPortal() {
    const m = C.mouths.find((mm) => mm.id === 'BM');
    if (!m) return;
    const [ix, iz] = m.in, nx = -iz, nz = ix;
    const cx0 = m.x + ix * 1.3, cz0 = m.z + iz * 1.3, a = q(cx0, cz0);
    if (!a || a.d > -0.5) return;
    const wl = reach(cx0, cz0, nx, nz, 0.1, 4), wr = reach(cx0, cz0, -nx, -nz, 0.1, 4);
    const half = Math.max(1.2, (wl + wr) / 2), cx = cx0 + nx * (wl - wr) / 2, cz = cz0 + nz * (wl - wr) / 2;
    const gy = fl(cx, cz), hd = head(cx, cz), Hp = Math.max(2.3, Math.min(3.1, hd - 0.15));
    const yw = yawOf(ix, iz);
    const post = (sd) => [cx + nx * sd * (half - 0.25), cz + nz * sd * (half - 0.25)];
    for (const sd of [-1, 1]) {
      const [x, z] = post(sd);
      box(B, 'concrete', x, gy - 0.3, z, 0.5, 0.7, Hp + 0.3, yw, { shade: 0.62, grad: [0.55, 1] });
      circle(x, z, 0.42, gy - 1, gy + Hp);
    }
    box(B, 'concrete', cx, gy + Hp, cz, half * 2 + 0.1, 0.75, 0.45, yw, { shade: 0.6 });
    if (sight) { sight.addYawBox(cx, gy + Hp, cz, half * 2, 0.75, 0.45, yw); stat.sight++; }
    // 黄と黒の縞の札（左の柱の外の面）・警告灯（まぐさの外の面。点滅）
    {
      const [x, z] = post(1), ox = x - ix * 0.37, oz = z - iz * 0.37;
      box(B, 'steel', ox, gy + 1.2, oz, 0.42, 0.02, 0.5, yw, { shade: YELLOW });
      for (let k = 0; k < 3; k++) {
        const t = (k - 1) * 0.14, A = v3.norm([nx * 0.7, 0.7, nz * 0.7]), Nn = [-ix, 0, -iz];
        obox(B, 'steel', [ox + nx * t - ix * 0.012, gy + 1.45, oz + nz * t - iz * 0.012], A, v3.cross(Nn, A), Nn, 0.5, 0.05, 0.005, IRON);
      }
    }
    {
      const px = cx - ix * 0.4, pz = cz - iz * 0.4;
      prism(B, 'steel', [px, gy + Hp + 0.2, pz], [-ix, 0, -iz], 0.12, 0.09, 10, IRON);
      lamps.push({ kind: 'amber', p: [px - ix * 0.07, gy + Hp + 0.2, pz - iz * 0.07], n: [-ix, 0, -iz], size: 0.3, blink: true, cave: true });
    }
    // 開いた鉄の柵（右の柱から内へ 70° 開いている）
    {
      const [hx, hz] = post(-1), open70 = 70 * DEG;
      const gx = nx * Math.cos(open70) + ix * Math.sin(open70), gz = nz * Math.cos(open70) + iz * Math.sin(open70);
      const W = half - 0.35, Hg = Hp - 0.25, N = [-gz, 0, gx];
      const bar = (u0, y0, u1, y1, t = 0.05) => {
        const A = [hx + gx * u0, gy + y0, hz + gz * u0], Bp = [hx + gx * u1, gy + y1, hz + gz * u1], d = v3.sub(Bp, A), L = Math.hypot(...d), ax = v3.mul(d, 1 / L);
        obox(B, 'steel', v3.mul(v3.add(A, Bp), 0.5), ax, N, v3.cross(ax, N), L, t, t, mul(RUST, 1.1));
      };
      bar(0.28, 0.05, 0.28, Hg); bar(0.28 + W, 0.05, 0.28 + W, Hg);
      for (const y of [0.15, Hg / 2, Hg - 0.05]) bar(0.28, y, 0.28 + W, y);
      for (let k = 1; k < 6; k++) bar(0.28 + (W * k) / 6, 0.15, 0.28 + (W * k) / 6, Hg - 0.05, 0.025);
      bar(0.28, 0.15, 0.28 + W, Hg - 0.05, 0.035);
      for (let t = 0.4; t < W; t += 0.5) circle(hx + gx * (0.28 + t), hz + gz * (0.28 + t), 0.18, gy - 1, gy + Hg);
    }
    // 中の土嚢（門の内、左の壁ぎわ。通り道が広い時だけ）
    if (half > 2.3) {
      const sx = cx + ix * 2.4 + nx * (half - 0.9), sz = cz + iz * 2.4 + nz * (half - 0.9);
      if (open(sx, sz, 0.4)) sandbags(sx, sz, -nx, -nz, 1.6, 2);
    }
  }

  // ======================= 冥瀑の間：調べに来た人の跡 =======================
  function buildFallPost() {
    const W = C.node('WF'), FL = C.fall;
    if (!W || !FL || FL.surface == null) return;
    // 置き場所：滝壺の北の、乾いた広い所（湖の滝の通り道と、湖穴への通り道の間を空ける）
    // 部屋への 2 つの入口（湖の滝の通り道・湖穴への通り道が部屋に入る所）。入口と真ん中を結ぶ線から離す（bot の道）
    const ent = (id) => { const p = C.passages.find((pp) => pp.id === id); return p?.samples.find((s) => Math.hypot(s.x - W.x, s.z - W.z) < W.r + 1) || W; };
    const ea = ent('lakefall'), eb = ent('lakeout');
    let best = null;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, x = FL.x + Math.cos(a) * 7.2, z = FL.z + Math.sin(a) * 7.2;
      if (!open(x, z, 1.6) || C.pondAt(x, z)) continue;
      const lineD = Math.min(segDist(x, z, ea, W), segDist(x, z, W, eb));
      const score = Math.min(lineD, 5) * 1.5 + Math.min(-q(x, z).d, 3);
      if (!best || score > best.score) best = { x, z, score };
    }
    if (!best) return;
    const { x: ox, z: oz } = best;
    let fx = FL.x - ox, fz = FL.z - oz; { const L = Math.hypot(fx, fz); fx /= L; fz /= L; }
    const rx = fz, rz = -fx, yw = yawOf(fx, fz), gy = fl(ox, oz);
    // 折りたたみの机と試料の瓶・帳面
    table(ox, oz, gy, yw + 90, 1.3, 0.65);
    for (let k = 0; k < 6; k++) {
      const t = (k - 2.5) * 0.17, col = k % 3 === 0 ? [0.35, 0.7, 0.55] : k % 3 === 1 ? [0.75, 0.6, 0.3] : [0.5, 0.62, 0.66];
      prism(B, 'cloth', [ox + rx * t - fx * 0.12, gy + 0.78 + 0.09, oz + rz * t - fz * 0.12], [0, 1, 0], 0.18, 0.05, 8, col);
    }
    box(B, 'cloth', ox + fx * 0.1 + rx * 0.35, gy + 0.78, oz + fz * 0.1 + rz * 0.35, 0.3, 0.22, 0.02, yw + 12, { shade: [0.85, 0.83, 0.76] });
    circle(ox, oz, 0.8, gy - 1, gy + 0.9);
    // 鉄の箱（蓋が開いている）
    {
      const x = ox - rx * 1.2 - fx * 0.3, z = oz - rz * 1.2 - fz * 0.3, g = fl(x, z) ?? gy;
      box(B, 'steel', x, g, z, 0.8, 0.5, 0.34, yw, { shade: [0.34, 0.36, 0.38] });
      box(B, 'cloth', x, g + 0.3, z, 0.74, 0.44, 0.03, yw, { shade: [0.15, 0.15, 0.16] });
      const t = 1.1, A = [rx, 0, rz], Nn = v3.norm([-fx * Math.sin(t), Math.cos(t), -fz * Math.sin(t)]);
      obox(B, 'steel', [x - fx * 0.25, g + 0.34 + 0.24, z - fz * 0.25], A, v3.norm(v3.cross(Nn, A)), Nn, 0.8, 0.48, 0.04, [0.3, 0.32, 0.34]);
      box(B, 'steel', x + fx * 0.251, g + 0.12, z + fz * 0.251, 0.5, 0.005, 0.06, yw, { shade: [0.1, 0.55, 0.52] });   // 造獸所の青緑の帯
      circle(x, z, 0.5, g - 1, g + 0.5);
    }
    // 三脚の灯：滝へ向ける
    {
      const x = ox + rx * 1.7 + fx * 0.6, z = oz + rz * 1.7 + fz * 0.6, g = fl(x, z) ?? gy, top = [x, g + 1.75, z];
      for (let k = 0; k < 3; k++) {
        const a = k * 2.09 + 0.3, foot = [x + Math.cos(a) * 0.55, g, z + Math.sin(a) * 0.55], d = v3.sub(top, foot), L = Math.hypot(...d), ax = v3.mul(d, 1 / L);
        const side = v3.norm(v3.cross(ax, [0, 1, 0]));
        obox(B, 'steel', v3.mul(v3.add(top, foot), 0.5), ax, side, v3.cross(ax, side), L, 0.03, 0.03, IRON);
      }
      const aim = v3.norm([FL.x - x, (FL.surface + 1.5) - top[1], FL.z - z]);
      const hz = v3.norm([aim[0], 0, aim[2]]), sd = [-hz[2], 0, hz[0]], up = v3.norm(v3.cross(sd, aim));
      obox(B, 'steel', v3.add(top, [0, 0.15, 0]), aim, sd, up, 0.26, 0.36, 0.26, [0.75, 0.6, 0.15]);
      const p = v3.add(v3.add(top, [0, 0.15, 0]), v3.mul(aim, 0.14));
      lamps.push({ kind: 'cold', p, n: aim, size: 0.3, cave: true });
      circle(x, z, 0.5, g - 1, g + 2);
    }
    // ポンプと、滝壺へ下ろした管・水位の竿
    {
      let px = ox, pz = oz;
      for (let t = 0; t < 7; t += 0.25) { const x = ox + fx * t, z = oz + fz * t; if (C.pondAt(x, z) || !open(x, z, 0.4)) break; px = x; pz = z; }
      const g = fl(px, pz) ?? gy;
      box(B, 'steel', px, g, pz, 0.7, 0.5, 0.48, yw + 90, { shade: [0.6, 0.28, 0.1] });
      prism(B, 'steel', [px, g + 0.62, pz], [rx, 0, rz], 0.5, 0.12, 10, IRON);
      circle(px, pz, 0.48, g - 1, g + 0.7);
      let A = [px + fx * 0.3, g + 0.25, pz + fz * 0.3];
      for (let k = 1; k <= 4; k++) {
        const t = k * 0.7, Bp = [px + fx * (0.3 + t) + rx * Math.sin(k) * 0.15, Math.max(FL.surface - 0.6 * (k - 2), (fl(px + fx * (0.3 + t), pz + fz * (0.3 + t)) ?? g) + 0.05), pz + fz * (0.3 + t) + rz * Math.sin(k) * 0.15];
        if (k >= 3) Bp[1] = FL.surface - 0.25 * (k - 2);
        const d = v3.sub(Bp, A), L = Math.hypot(...d), ax = v3.mul(d, 1 / L), side = v3.norm(v3.cross(ax, [0, 1, 0]));
        obox(B, 'cloth', v3.mul(v3.add(A, Bp), 0.5), ax, side, v3.cross(ax, side), L + 0.05, 0.07, 0.07, [0.1, 0.1, 0.1]);
        A = Bp;
      }
      const sx = px + fx * 1.6 - rx * 0.8, sz = pz + fz * 1.6 - rz * 0.8, sg = fl(sx, sz);
      if (sg != null) for (let k = 0; k < 8; k++) box(B, 'steel', sx, sg - 0.3 + k * 0.3, sz, 0.06, 0.06, 0.3, yw, { shade: k % 2 ? [0.85, 0.85, 0.82] : [0.7, 0.12, 0.08] });
    }
  }
  /** 部屋 N の中で、通り道の点（部屋へ入る所）と真ん中を結ぶ線から gap 以上離れた、真ん中から r ほどの所 */
  function farFromRoute(N, gap, r) {
    const ends = C.passages.flatMap((p) => p.samples.filter((s) => { const d = Math.hypot(s.x - N.x, s.z - N.z); return d > N.r - 1 && d < N.r + 1.5; }));
    let best = null;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2, x = N.x + Math.cos(a) * r, z = N.z + Math.sin(a) * r;
      if (!open(x, z, 1.4)) continue;
      const g = Math.min(...ends.map((e) => segDist(x, z, e, N)));
      if (g < gap) continue;
      if (!best || g > best.g) best = { x, z, g };
    }
    return best;
  }
  function segDist(x, z, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
    return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
  }

  // ======================= 嶽窟の奥：小さな石燈と供え石 =======================
  function buildGakuShrine() {
    const D = C.node('KD'), K = C.node('KC');
    if (!D || !K || fl(D.x, D.z) == null) return;
    let dx = D.x - K.x, dz = D.z - K.z; { const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; }
    const w = reach(D.x, D.z, dx, dz, 0.3, 4);
    const x = D.x + dx * Math.max(0, w - 0.7), z = D.z + dz * Math.max(0, w - 0.7);
    if (!open(x, z, 0.35)) return;
    const yw = yawOf(-dx, -dz);
    lantern(x, z, yw, 0.85);
    const gy = fl(x, z), ox = x - dx * 0.75, oz = z - dz * 0.75;
    stoneBox(ox, gy - 0.05, oz, 0.7, 0.4, 0.16, yw, mul(STONE, 0.8));
    for (let k = 0; k < 4; k++) {
      const a = rnd() * 6.28, r = 0.35 + rnd() * 0.3, px = ox + Math.cos(a) * r, pz = oz + Math.sin(a) * r, g = fl(px, pz);
      if (g != null) prism(B, 'ashlar', [px, g + 0.07, pz], [0, 1, 0], 0.14 + rnd() * 0.08, 0.06 + rnd() * 0.05, 7, mul(STONE, 0.75 + rnd() * 0.2));
    }
  }
}
