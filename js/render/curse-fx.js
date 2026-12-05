// 誦屍の呪詛・召喚の見た目（2026-12-05。利用者の指示「本が闇のオーラで包まれ、ページが勝手に恐ろしく早く捲れ、本から闇属性の呪いの衝撃波を飛ばし、吹き飛ばす」
// 「追従している屍に当たった時、屍本体からも呪いの衝撃波を連鎖させて発生させる」「100%に達したら、体から闇の輝石が突き出てきて即死する」）。
//   ・溜め（呪詛の動き pr_curse の放つまで）：本のまわりに黒い闇と紫の火の粉。本の頁が、勝手にものすごい速さで捲れる（頁は本の入れ物に付けた形。
//     render/character-view.js の tool）。本に紫の光
//   ・衝撃波（game/combat.js の 'curseWave'）：前へ扇の形に広がる闇の波（地面の帯と、立ち上る壁）。付いてくる屍から出る連鎖の波は輪
//   ・呪い（'curseHit'・溜まっている人）：体から黒い靄が立ちのぼる（溜まるほど多く）
//   ・呪死（'cursed'）：体（背骨 Spine02）から闇の輝石が何本も突き出る。紫の閃光と破片。しばらく残って、ゆっくり縮んで消える
//   ・召喚（'summoned'）：地面が割れて紫に光り、土くれと闇が噴き出す。崩れる（'crumble'）：灰色の塵
// 粒は 2 つの形（黒い靄・土＝ふつうの重ね方、紫の光＝足し合わせ）にまとめ、毎フレーム並べ直す（描画命令 2 つ。粒が無い間は描かない）。
// 本物の光は 1 つだけ（溜め・呪死・召喚の光を、カメラに近い物で使い回す）
import * as pc from 'playcanvas';
import { canvasTexture } from './hall-fire.js';
import { CREATURES } from '../game/data.js';

const VIOLET = [0.62, 0.36, 1.0];   // 闇の光の色
const N_DARK = 180, N_GLOW = 140;    // 粒の数（黒い靄・土／紫の光）
const WAVES = 6;                     // 同時に出せる衝撃波
const CRYSTAL_LIFE = 18;             // 闇の輝石が残る秒（最後の 1.5 秒で縮む）

/** 丸くぼやけた粒の絵（白。色は頂点の色） */
const dotTex = (device) => canvasTexture(device, 64, (g, S) => {
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.clearRect(0, 0, S, S); g.fillStyle = gr; g.fillRect(0, 0, S, S);
});

/** 頁の絵：古い紙に、紫に光る呪いの文字の行（光るのは文字だけ。emissive に使う） */
const pageTex = (device) => canvasTexture(device, 128, (g, S) => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#3a2c1c'; g.fillRect(0, 0, S, S);   // 暗い紙（光らせないと見えない程度に暗く）
  for (let y = 10; y < S - 8; y += 9) {
    let x = 8 + rnd() * 6;
    while (x < S - 10) {
      const w = 3 + rnd() * 9;
      g.fillStyle = `rgba(${170 + rnd() * 60},${90 + rnd() * 40},255,${0.7 + rnd() * 0.3})`;
      g.fillRect(x, y + rnd() * 2, w, 2 + rnd() * 2);
      x += w + 2 + rnd() * 4;
    }
  }
  g.strokeStyle = 'rgba(200,140,255,.8)'; g.lineWidth = 2;   // 頁の真ん中の紋（円と線）
  g.beginPath(); g.arc(S / 2, S / 2, S * 0.18, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(S * 0.32, S / 2); g.lineTo(S * 0.68, S / 2); g.moveTo(S / 2, S * 0.32); g.lineTo(S / 2, S * 0.68); g.stroke();
});

/** 割れた地面の絵（召喚）：黒い丸に、紫に光る割れ目 */
const crackTex = (device) => canvasTexture(device, 128, (g, S) => {
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.clearRect(0, 0, S, S);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(10,4,14,.95)'); gr.addColorStop(0.5, 'rgba(14,8,10,.7)'); gr.addColorStop(1, 'rgba(14,8,10,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(190,120,255,1)'; g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    let a = (i / 9) * Math.PI * 2 + rnd() * 0.4, r = S * 0.04, x = S / 2, y = S / 2;
    g.lineWidth = 2.6 - i * 0.12;
    g.beginPath(); g.moveTo(x, y);
    while (r < S * 0.46) { r += S * (0.05 + rnd() * 0.06); a += (rnd() - 0.5) * 0.7; x = S / 2 + Math.cos(a) * r; y = S / 2 + Math.sin(a) * r; g.lineTo(x, y); }
    g.stroke();
  }
});

/** 扇（half 度。180 で輪）の地面の帯：半径 1 の形（u＝内から外 0〜1）。entity の縮尺で広げる */
function waveMeshes(device, half) {
  const segs = half >= 180 ? 56 : 22, a0 = -half * Math.PI / 180, a1 = half * Math.PI / 180;
  const RAD = [0.5, 0.78, 0.9, 0.96, 1.0];
  const ALPHA = [0, 0.32, 0.55, 0.95, 0];      // 帯の濃さ（外の縁が明るい）
  const GLOW = [0.05, 0.12, 0.35, 1.0, 0.6];   // 光る強さ
  const fp = [], fc = [], fi = [], wp = [], wc = [], wi = [];
  for (let s = 0; s <= segs; s++) {
    const a = a0 + (a1 - a0) * (s / segs), sx = -Math.sin(a), sz = -Math.cos(a);   // 前（-Z）を真ん中に
    const edge = half >= 180 ? 1 : Math.min(1, Math.min(s, segs - s) / 3);        // 扇の両端は薄く
    RAD.forEach((r, k) => {
      fp.push(sx * r, 0, sz * r);
      const gl = GLOW[k];
      fc.push(0.05 + VIOLET[0] * gl, 0.02 + VIOLET[1] * gl, 0.08 + VIOLET[2] * gl, ALPHA[k] * edge);
    });
    // 立ち上る壁：下が明るく、上へ消える（3 段）
    [[0, 0.9], [0.45, 0.5], [1, 0]].forEach(([h, al]) => {
      wp.push(sx, h, sz);
      wc.push(0.08 + VIOLET[0] * 0.8 * al, 0.03 + VIOLET[1] * 0.8 * al, 0.12 + VIOLET[2] * 0.8 * al, al * edge * 0.85);
    });
  }
  const R = RAD.length;
  for (let s = 0; s < segs; s++) {
    for (let k = 0; k < R - 1; k++) { const a = s * R + k, b = a + R; fi.push(a, b, a + 1, a + 1, b, b + 1); }
    for (let k = 0; k < 2; k++) { const a = s * 3 + k, b = a + 3; wi.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const make = (p, c, i) => {
    const m = new pc.Mesh(device);
    m.setPositions(p); m.setColors(c); m.setNormals(new Array(p.length).fill(0).map((_, j) => (j % 3 === 1 ? 1 : 0))); m.setIndices(i);
    m.update();
    return m;
  };
  return { floor: make(fp, fc, fi), wall: make(wp, wc, wi) };
}

/** 闇の輝石の束：count 本の尖った六角の柱（向きはばらばら・少し外向き）。面ごとに法線を分けて角を立てる */
function crystalMesh(device, seed) {
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pos = [], nor = [], idx = [];
  const tri = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const o = pos.length / 3;
    pos.push(...a, ...b, ...c); nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz); idx.push(o, o + 1, o + 2);
  };
  const shard = (dir, len, rad, off) => {
    // dir の向きの柱：根元（体の中）→ 胴 → 尖った先
    const [dx, dy, dz] = dir, up = Math.abs(dy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let ax = up[1] * dz - up[2] * dy, ay = up[2] * dx - up[0] * dz, az = up[0] * dy - up[1] * dx;
    const al = Math.hypot(ax, ay, az); ax /= al; ay /= al; az /= al;
    const bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax;
    const ring = (t, r, tw) => Array.from({ length: 6 }, (_, k) => {
      const a = (k / 6) * Math.PI * 2 + tw, c = Math.cos(a) * r, s = Math.sin(a) * r;
      return [off[0] + dx * t + ax * c + bx * s, off[1] + dy * t + ay * c + by * s, off[2] + dz * t + az * c + bz * s];
    });
    const tw = rnd() * 6;
    const r0 = ring(-0.05, rad * 0.6, tw), r1 = ring(len * 0.72, rad, tw);
    const tip = [off[0] + dx * len, off[1] + dy * len, off[2] + dz * len];
    for (let k = 0; k < 6; k++) {
      const k2 = (k + 1) % 6;
      tri(r0[k], r0[k2], r1[k2]); tri(r0[k], r1[k2], r1[k]);
      tri(r1[k], r1[k2], tip);
    }
  };
  // 胸と背から外へ。長い物 3 本（横と斜め上）、中くらい 7 本、小さい物 6 本
  const dirs = [];
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2, e = (rnd() * 1.1 - 0.25);
    dirs.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]);
  }
  dirs.forEach((d, i) => {
    const big = i < 3, mid = i < 10;
    const len = big ? 0.85 + rnd() * 0.35 : mid ? 0.42 + rnd() * 0.3 : 0.18 + rnd() * 0.14;
    const rad = big ? 0.075 + rnd() * 0.02 : mid ? 0.045 + rnd() * 0.02 : 0.028;
    shard(d, len, rad, [d[0] * 0.08, d[1] * 0.08 + (rnd() - 0.5) * 0.3, d[2] * 0.08]);
  });
  const m = new pc.Mesh(device);
  m.setPositions(pos); m.setNormals(nor); m.setIndices(idx);
  m.update();
  return { mesh: m, tris: idx.length / 3 };
}

/**
 * @param {pc.AppBase} app
 * @param {{ combat: object, camera: pc.Entity, bodies: object[], viewOf: (f: object) => object|null, groundAt?: (x: number, z: number, y?: number) => number }} o
 */
export function createCurseFx(app, { combat, camera, bodies, viewOf, groundAt = null }) {
  const device = app.graphicsDevice;
  const DEG = Math.PI / 180;

  // ---- 粒（2 つの形）----
  function particles(name, n, additive) {
    const uvs = [], idx = [];
    for (let i = 0; i < n; i++) { uvs.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
    const pos = new Float32Array(n * 12), col = new Float32Array(n * 16), nor = new Float32Array(n * 12);
    for (let i = 0; i < n * 4; i++) nor[i * 3 + 1] = 1;
    const mesh = new pc.Mesh(device);
    mesh.setPositions(pos); mesh.setNormals(nor); mesh.setUvs(0, uvs); mesh.setColors(col); mesh.setIndices(idx);
    mesh.update();
    const mat = new pc.StandardMaterial();
    mat.useLighting = false; mat.useSkybox = false; mat.useFog = true;
    mat.diffuse = new pc.Color(0, 0, 0); mat.emissive = new pc.Color(1, 1, 1); mat.emissiveVertexColor = true;
    mat.opacityMap = dotTex(device); mat.opacityMapChannel = 'a';
    mat.opacityVertexColor = true; mat.opacityVertexColorChannel = 'a';
    mat.blendType = additive ? pc.BLEND_ADDITIVEALPHA : pc.BLEND_NORMAL;
    mat.depthWrite = false; mat.cull = pc.CULLFACE_NONE;
    mat.update();
    const mi = new pc.MeshInstance(mesh, mat);
    mi.cull = false;
    const ent = new pc.Entity(name);
    ent.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    ent.enabled = false;
    app.root.addChild(ent);
    const P = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.2, grow: 1, r: 1, g: 1, b: 1, a: 1, grav: 0, drag: 1 }));
    let at = 0;
    return {
      add(o) {
        // 空いた粒を探す（無ければ古い物を使う）
        let p = null;
        for (let k = 0; k < n; k++) { const q = P[(at + k) % n]; if (q.life <= 0) { p = q; at = (at + k + 1) % n; break; } }
        if (!p) { p = P[at]; at = (at + 1) % n; }
        Object.assign(p, { vx: 0, vy: 0, vz: 0, grow: 1, grav: 0, drag: 1, a: 1 }, o);
        p.max = p.life;
        ent.enabled = true;
      },
      update(dt, right, up, eye) {
        if (!ent.enabled) return;
        let alive = 0;
        for (let i = 0; i < n; i++) {
          const p = P[i];
          let a = 0, s = 0;
          if (p.life > 0) {
            p.life -= dt;
            const k = Math.exp(-p.drag * dt);
            p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt;
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
            const u = 1 - Math.max(0, p.life) / p.max;
            s = p.size * (1 + (p.grow - 1) * u);
            const near = Math.min(1, Math.max(0, (Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) - 0.4) / 1.6));   // 目の前は薄く
            a = Math.min(1, u * 6) * (1 - u) * p.a * near;
            if (p.life > 0) alive++;
          }
          for (let c = 0; c < 4; c++) {
            const sx = c === 0 || c === 3 ? -s : s, sy = c < 2 ? -s : s, o = (i * 4 + c) * 3;
            pos[o] = p.x + right.x * sx + up.x * sy; pos[o + 1] = p.y + right.y * sx + up.y * sy; pos[o + 2] = p.z + right.z * sx + up.z * sy;
            const q = (i * 4 + c) * 4;
            col[q] = p.r; col[q + 1] = p.g; col[q + 2] = p.b; col[q + 3] = a;
          }
        }
        mesh.setPositions(pos); mesh.setColors(col);
        mesh.update();
        if (!alive) ent.enabled = false;
      },
    };
  }
  const dark = particles('curse-dark', N_DARK, false);
  const glow = particles('curse-glow', N_GLOW, true);
  const smoke = (x, y, z, o = {}) => dark.add({ x, y, z, life: 1.2 + Math.random() * 0.8, size: 0.16 + Math.random() * 0.12, grow: 2.4, r: 0.05, g: 0.02, b: 0.08, a: 0.75, drag: 1.4, ...o });
  const spark = (x, y, z, o = {}) => glow.add({ x, y, z, life: 0.5 + Math.random() * 0.5, size: 0.05 + Math.random() * 0.05, grow: 0.4, r: VIOLET[0], g: VIOLET[1], b: VIOLET[2], a: 0.9, drag: 1.0, ...o });

  // ---- 本物の光（1 つ。強い物を使い回す）----
  const lightEnt = new pc.Entity('curse-light');
  lightEnt.addComponent('light', { type: 'omni', color: new pc.Color(...VIOLET), intensity: 0, range: 7, castShadows: false });
  lightEnt.enabled = false;
  app.root.addChild(lightEnt);
  let lightWant = 0, lightAt = null, lightRange = 7;
  const wantLight = (x, y, z, k, range = 7) => { if (k > lightWant) { lightWant = k; lightAt = [x, y, z]; lightRange = range; } };

  // ---- 本の頁（溜めの間、本の入れ物に付ける。頁 6 枚を 1 つの形に）----
  const PAGES = 6, PU = 4, PV = 2;   // 頁ごとに 4 × 2 の網（先が遅れて丸まる）
  const pageMat = new pc.StandardMaterial();
  pageMat.useLighting = false; pageMat.useSkybox = false;
  const ptex = pageTex(device);
  pageMat.diffuse = new pc.Color(0, 0, 0); pageMat.emissiveMap = ptex; pageMat.emissive = new pc.Color(1, 1, 1); pageMat.emissiveIntensity = 1.6;
  pageMat.cull = pc.CULLFACE_NONE;
  pageMat.update();
  const books = new Map();   // fighter → { ent, mesh, pos, t }
  function bookOf(f) {
    let b = books.get(f);
    const holder = viewOf(f)?.tool?.('socket_book');
    if (b && b.holder === holder && b.ent.parent) return b;
    if (b) { b.ent.destroy(); books.delete(f); }
    if (!holder) return null;
    const nv = PAGES * (PU + 1) * (PV + 1), pos = new Float32Array(nv * 3), uv = [], idx = [], nor = new Float32Array(nv * 3);
    for (let p = 0; p < PAGES; p++) {
      const base = p * (PU + 1) * (PV + 1);
      for (let j = 0; j <= PV; j++) for (let i = 0; i <= PU; i++) { uv.push(i / PU, j / PV); nor[(base + j * (PU + 1) + i) * 3 + 1] = -1; }
      for (let j = 0; j < PV; j++) for (let i = 0; i < PU; i++) { const a = base + j * (PU + 1) + i; idx.push(a, a + PU + 1, a + 1, a + 1, a + PU + 1, a + PU + 2); }
    }
    const mesh = new pc.Mesh(device);
    mesh.setPositions(pos); mesh.setNormals(nor); mesh.setUvs(0, uv); mesh.setIndices(idx);
    mesh.update();
    const mi = new pc.MeshInstance(mesh, pageMat);
    mi.cull = false;
    const ent = new pc.Entity('curse-pages');
    ent.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    holder.addChild(ent);
    b = { ent, mesh, pos, holder, t: 0 };
    books.set(f, b);
    return b;
  }
  // 本の形（assets/weapons/book.glb を測った）：背は X（幅 ±0.15 m）、頁は -Y の側、開いた頁は背から ±Z へ 0.2 m
  const PW = 0.15, PL = 0.2, PY = -0.012;
  /** 頁を並べる：t 秒。速さ rate 枚/秒で、+Z の側から -Z の側へ捲れる（先が遅れて丸まる） */
  function layPages(b, t, rate) {
    const pos = b.pos;
    for (let p = 0; p < PAGES; p++) {
      const ph = ((t * rate) / PAGES + p / PAGES) % 1;   // 0〜1：この頁の捲れ具合
      const th = Math.PI * (ph < 0.85 ? ph / 0.85 : 1);   // 最後は向こう側に伏せて、次の頁と入れ替わる
      for (let j = 0; j <= PV; j++) for (let i = 0; i <= PU; i++) {
        const s = (i / PU) * PL, x = (j / PV - 0.5) * 2 * PW * 0.96;
        const ts = th - 0.9 * Math.sin(th) * (i / PU);   // 先は遅れる（めくれて丸まる）
        const o = (p * (PU + 1) * (PV + 1) + j * (PU + 1) + i) * 3;
        pos[o] = x; pos[o + 1] = PY - Math.sin(ts) * s - p * 0.002; pos[o + 2] = Math.cos(ts) * s;
      }
    }
    b.mesh.setPositions(pos);
    b.mesh.update();
  }

  // ---- 衝撃波 ----
  const coneMesh = waveMeshes(device, 34), ringMesh = waveMeshes(device, 180);
  const waveMat = new pc.StandardMaterial();
  waveMat.useLighting = false; waveMat.useSkybox = false;
  waveMat.diffuse = new pc.Color(0, 0, 0); waveMat.emissive = new pc.Color(1, 1, 1); waveMat.emissiveVertexColor = true;
  waveMat.opacityVertexColor = true; waveMat.opacityVertexColorChannel = 'a';
  waveMat.blendType = pc.BLEND_NORMAL; waveMat.depthWrite = false; waveMat.cull = pc.CULLFACE_NONE;
  waveMat.update();
  const waves = Array.from({ length: WAVES }, (_, i) => {
    const ent = new pc.Entity(`curse-wave-${i}`);
    const wall = new pc.Entity('wall');
    ent.addChild(wall);
    ent.enabled = false;
    app.root.addChild(ent);
    return { ent, wall, kind: null, r: 0, range: 1, speed: 1, fade: 0, active: false, cx: 0, cy: 0, cz: 0, yaw: 0, half: 34 };
  });
  function setWaveKind(w, ring) {
    const kind = ring ? 'ring' : 'cone';
    if (w.kind === kind) return;
    w.kind = kind;
    const M = ring ? ringMesh : coneMesh;
    for (const [e, m] of [[w.ent, M.floor], [w.wall, M.wall]]) {
      if (e.render) e.removeComponent('render');
      const mi = new pc.MeshInstance(m, waveMat);
      mi.cull = false;
      e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    }
  }
  combat.on('curseWave', ({ x, y, z, yaw, half, range, speed, chain }) => {
    const w = waves.find((q) => !q.active) || waves.reduce((a, b) => (a.r / a.range > b.r / b.range ? a : b));
    setWaveKind(w, half >= 180);
    Object.assign(w, { active: true, r: 0.2, range, speed, fade: 0, cx: x, cy: y, cz: z, yaw, half });
    w.ent.setPosition(x, y + 0.08, z);
    w.ent.setEulerAngles(0, yaw, 0);
    w.ent.enabled = true;
    // 出た所：紫の閃光と黒い煙
    wantLight(x, y + 1.2, z, chain ? 2.2 : 4.5, chain ? 6 : 9);
    for (let i = 0; i < (chain ? 10 : 18); i++) {
      const a = (half >= 180 ? Math.random() * 360 : yaw + (Math.random() - 0.5) * half * 2) * DEG, sp = 3 + Math.random() * 4;
      smoke(x, y + 0.4 + Math.random() * 1.2, z, { vx: -Math.sin(a) * sp, vz: -Math.cos(a) * sp, vy: 0.4 + Math.random() * 0.8, life: 0.9 + Math.random() * 0.6, size: 0.25, grow: 3 });
      spark(x, y + 0.6 + Math.random() * 1.0, z, { vx: -Math.sin(a) * sp * 1.4, vz: -Math.cos(a) * sp * 1.4, vy: Math.random() * 2, life: 0.6 + Math.random() * 0.4 });
    }
  });

  // ---- 呪死：闇の輝石 ----
  const crystalMat = new pc.StandardMaterial();
  crystalMat.diffuse = new pc.Color(0.06, 0.02, 0.09);
  crystalMat.useMetalness = true; crystalMat.metalness = 0.25; crystalMat.gloss = 0.9;
  crystalMat.emissive = new pc.Color(0.42, 0.18, 0.78); crystalMat.emissiveIntensity = 1.2;
  crystalMat.update();
  const crystalShapes = [crystalMesh(device, 17), crystalMesh(device, 4242), crystalMesh(device, 977)];
  const clusters = [];
  combat.on('cursed', ({ fighter, x, y, z }) => {
    const shape = crystalShapes[clusters.length % crystalShapes.length];
    const ent = new pc.Entity('curse-crystals');
    ent.addComponent('render', { meshInstances: [new pc.MeshInstance(shape.mesh, crystalMat)], castShadows: true, receiveShadows: true });
    ent.setLocalScale(0.05, 0.05, 0.05);
    // 背骨（胸）に付ける：倒れる体と一緒に動く。付けられなければ、その所の胸の高さに置く
    const holder = viewOf(fighter)?.mount?.('Spine02', ent) || null;
    if (!holder) { ent.setPosition(x, y + 1.15, z); app.root.addChild(ent); }
    clusters.push({ ent, holder, t: 0 });
    wantLight(x, y + 1.2, z, 7, 10);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2 - 0.2, sp = 2 + Math.random() * 4;
      glow.add({ x, y: y + 1.1, z, vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp + 1, vz: Math.sin(a) * Math.cos(e) * sp, life: 0.6 + Math.random() * 0.6,
        size: 0.04 + Math.random() * 0.05, grow: 0.3, r: VIOLET[0], g: VIOLET[1], b: VIOLET[2], a: 1, grav: 6, drag: 0.6 });
      if (i < 14) smoke(x, y + 0.8 + Math.random() * 0.8, z, { vx: Math.cos(a) * 1.2, vz: Math.sin(a) * 1.2, vy: 0.8, life: 1.6 + Math.random(), size: 0.3, grow: 3 });
    }
  });

  // ---- 召喚：割れる地面 ----
  const crackMat = new pc.StandardMaterial();
  crackMat.useLighting = false; crackMat.useSkybox = false;
  const ctex = crackTex(device);
  crackMat.diffuse = new pc.Color(0, 0, 0); crackMat.emissiveMap = ctex; crackMat.emissive = new pc.Color(1, 1, 1);
  crackMat.opacityMap = ctex; crackMat.opacityMapChannel = 'a';
  crackMat.blendType = pc.BLEND_NORMAL; crackMat.depthWrite = false;
  crackMat.update();
  const cracks = [];
  combat.on('summoned', ({ creature, x, y, z }) => {
    x ??= creature.x; z ??= creature.z;
    y ??= groundAt ? groundAt(x, z, creature.y) : creature.y || 0;
    const ent = new pc.Entity('summon-crack');
    ent.addComponent('render', { type: 'plane', material: crackMat, castShadows: false, receiveShadows: false });
    ent.setPosition(x, y + 0.04, z);
    ent.setEulerAngles(0, Math.random() * 360, 0);
    ent.setLocalScale(0.3, 1, 0.3);
    app.root.addChild(ent);
    cracks.push({ ent, t: 0 });
    wantLight(x, y + 0.6, z, 3.5, 6);
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 1.8;
      // 土くれ（茶色。落ちる）と闇
      dark.add({ x: x + Math.cos(a) * 0.3, y: y + 0.1, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 2.5 + Math.random() * 2.5,
        life: 0.8 + Math.random() * 0.5, size: 0.05 + Math.random() * 0.05, grow: 1, r: 0.2, g: 0.14, b: 0.08, a: 1, grav: 9, drag: 0.3 });
      if (i < 12) smoke(x + Math.cos(a) * 0.5, y + 0.2, z + Math.sin(a) * 0.5, { vy: 0.6 + Math.random() * 0.6, life: 1.6 + Math.random() * 0.8, size: 0.3, grow: 3 });
      if (i < 10) spark(x + Math.cos(a) * 0.6, y + 0.1, z + Math.sin(a) * 0.6, { vy: 1.5 + Math.random() * 1.5, life: 0.9 });
    }
  });
  // 崩れる：灰色の塵（沈んでいく体のまわり）
  combat.on('crumble', ({ creature }) => {
    const x = creature.x, z = creature.z, y = creature.y || 0;
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      dark.add({ x: x + Math.cos(a) * 0.4, y: y + 0.2 + Math.random() * 1.2, z: z + Math.sin(a) * 0.4, vx: Math.cos(a) * 0.5, vz: Math.sin(a) * 0.5, vy: 0.3 + Math.random() * 0.4,
        life: 1.4 + Math.random() * 0.8, size: 0.18, grow: 2.6, r: 0.22, g: 0.2, b: 0.2, a: 0.7, drag: 1.2 });
    }
  });

  const right = new pc.Vec3(), up = new pc.Vec3(), eye = new pc.Vec3(), tmp = new pc.Vec3(), bookAt = new pc.Vec3();
  const BOOK_MID = new pc.Vec3(0, -0.05, 0);   // 本の真ん中（入れ物の中。頁の側）
  let wispT = 0;

  return {
    /** 毎フレーム（時間が止まっている間は dt = 0） */
    update(dt) {
      const cm = camera.getWorldTransform();
      cm.getX(right); cm.getY(up); cm.getTranslation(eye);
      lightWant = Math.max(0, lightWant - dt * 9);

      // 溜め：呪詛の動きの放つまで。本のまわりに闇と紫の粒、頁が捲れる
      for (const f of bodies) {
        const a = f.action, on = f.alive && a?.kind === 'claw' && a.key === 'curse';
        let b = books.get(f);
        if (!on) { if (b) b.ent.enabled = false; continue; }
        b = bookOf(f);
        if (!b) continue;
        const W = a.move.windup, charging = a.t < W;
        b.ent.enabled = a.t < W + 0.5;
        if (!b.ent.enabled) continue;
        const k = Math.min(1, a.t / W);
        layPages(b, a.t, 10 + 26 * k);   // だんだん速く（最後は 1 秒に 36 枚）
        b.holder.getWorldTransform().transformPoint(BOOK_MID, bookAt);
        if (Math.hypot(bookAt.x - eye.x, bookAt.z - eye.z) > 45) continue;
        if (charging && dt > 0) {
          wantLight(bookAt.x, bookAt.y, bookAt.z, 1.5 + 3.5 * k, 5);
          const n = Math.random() < dt * (16 + 30 * k) ? 1 + (Math.random() < k ? 1 : 0) : 0;
          for (let i = 0; i < n; i++) {
            const ang = Math.random() * Math.PI * 2, r = 0.15 + Math.random() * 0.2;
            smoke(bookAt.x + Math.cos(ang) * r, bookAt.y + (Math.random() - 0.5) * 0.2, bookAt.z + Math.sin(ang) * r,
              { vx: -Math.cos(ang) * 0.3, vz: -Math.sin(ang) * 0.3, vy: 0.4 + Math.random() * 0.4, life: 0.7 + Math.random() * 0.4, size: 0.1 + 0.08 * k, grow: 2.6 });
            spark(bookAt.x + Math.cos(ang) * r * 1.6, bookAt.y + (Math.random() - 0.5) * 0.3, bookAt.z + Math.sin(ang) * r * 1.6,
              { vx: -Math.cos(ang) * r * 3, vz: -Math.sin(ang) * r * 3, vy: 0.3 + Math.random() * 0.6, life: 0.4 + Math.random() * 0.3 });   // 本へ吸い込まれる
          }
        }
      }

      // 衝撃波：広がる・広がりきったら薄れて消える
      for (const w of waves) {
        if (!w.active) continue;
        if (w.r < w.range) w.r = Math.min(w.range, w.r + w.speed * dt);
        else w.fade += dt * 4;
        if (w.fade >= 1) { w.active = false; w.ent.enabled = false; continue; }
        const s = w.r, h = 1.0 + 0.8 * (1 - w.r / w.range);
        w.ent.setLocalScale(s, 1, s);
        w.wall.setLocalScale(1, h * (1 - w.fade), 1);
        w.wall.setLocalPosition(0, -0.05, 0);
        // 薄れるのは、形の縮尺（濡れたように消えるより、沈む方が闇らしい）
        if (w.fade > 0) w.ent.setLocalScale(s * (1 + w.fade * 0.08), 1, s * (1 + w.fade * 0.08));
        // 波の縁から黒い靄
        if (dt > 0 && w.fade === 0 && Math.random() < dt * 30) {
          const a = (w.yaw + (w.half >= 180 ? Math.random() * 360 : (Math.random() - 0.5) * w.half * 2)) * DEG;
          smoke(w.cx - Math.sin(a) * w.r, w.cy + 0.2 + Math.random() * 0.6, w.cz - Math.cos(a) * w.r, { vy: 0.6, life: 0.9, size: 0.22, grow: 2.4, a: 0.6 });
        }
      }

      // 呪いが溜まっている人：体から黒い靄が立ちのぼる（溜まるほど多く）
      wispT += dt;
      if (wispT > 0.05) {
        const step = wispT; wispT = 0;
        for (const f of bodies) {
          const c = f.ail?.curse || 0;
          if (c < 1 || !f.alive || f.creature || f.hidden) continue;
          if (Math.hypot(f.x - eye.x, f.z - eye.z) > 40) continue;
          if (Math.random() < step * (2 + 14 * c / 100)) {
            const a = Math.random() * Math.PI * 2, y = (f.y || 0) + 0.3 + Math.random() * 1.3;
            smoke(f.x + Math.cos(a) * 0.28, y, f.z + Math.sin(a) * 0.28, { vy: 0.5 + Math.random() * 0.4, life: 1.0 + Math.random() * 0.6, size: 0.08, grow: 3, a: 0.55 });
            if (c > 60 && Math.random() < 0.4) spark(f.x + Math.cos(a) * 0.3, y, f.z + Math.sin(a) * 0.3, { vy: 0.6, life: 0.7 });
          }
        }
      }

      // 闇の輝石：素早く突き出て（少し行き過ぎて戻る）、しばらく残り、ゆっくり縮んで消える
      for (let i = clusters.length - 1; i >= 0; i--) {
        const c = clusters[i];
        c.t += dt;
        if (!c.ent.parent && c.holder) { clusters.splice(i, 1); continue; }   // 体が片付けられた
        const t = c.t;
        let s = t < 0.16 ? 0.05 + (t / 0.16) * 1.1 : t < 0.3 ? 1.15 - ((t - 0.16) / 0.14) * 0.15 : 1;
        if (t > CRYSTAL_LIFE - 1.5) s *= Math.max(0, (CRYSTAL_LIFE - t) / 1.5);
        c.ent.setLocalScale(s, s, s);
        crystalMat.emissiveIntensity = 1.0 + 0.4 * Math.sin(t * 3);
        if (t >= CRYSTAL_LIFE) { (c.holder || c.ent).destroy(); clusters.splice(i, 1); }
      }
      if (clusters.length) crystalMat.update();

      // 割れた地面：広がって、光が消え、薄れる
      for (let i = cracks.length - 1; i >= 0; i--) {
        const c = cracks[i];
        c.t += dt;
        const s = Math.min(1, c.t / 0.25) * 2.4;
        c.ent.setLocalScale(Math.max(0.3, s), 1, Math.max(0.3, s));
        if (c.t > 6) { c.ent.destroy(); cracks.splice(i, 1); }
        else if (c.t > 4) { c.ent.render.meshInstances[0].setParameter('material_opacity', 1 - (c.t - 4) / 2); }
      }

      // 光
      if (lightWant > 0.05 && lightAt) {
        lightEnt.enabled = true;
        lightEnt.setPosition(lightAt[0], lightAt[1], lightAt[2]);
        lightEnt.light.intensity = lightWant;
        lightEnt.light.range = lightRange;
      } else lightEnt.enabled = false;

      dark.update(dt, right, up, eye);
      glow.update(dt, right, up, eye);
    },
    /** 確かめ用：今の数 */
    stats() { return { waves: waves.filter((w) => w.active).length, crystals: clusters.length, cracks: cracks.length, crystalTris: crystalShapes.map((s) => s.tris) }; },
  };
}
