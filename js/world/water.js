// 川の水面と滝（見た目だけ。形は world/landform.js）。利用者の指示（2026-11-14）：マップを自然に（川・谷・山）
//   水面：川の線に沿った 1 つの形。幅は川の幅より少し広く（岸の土の下へ入れて、水際の継ぎ目を隠す）。水面の高さは下流ほど低い。
//         さざ波の絵（作った法線の絵）を流れの向きへ流す。空を映し、少し透ける。描画命令 1 つ
//   湖（鏡湖。2026-12-19）：岸の形に合わせた 1 枚の水面。ほとんど流れない。描画命令 1 つ
//   滝（2026-12-19 から 3 つ：天瀑・中瀑・落瀑）：落ち口から滝壺へ垂れる白い幕（筋の絵を下へ流す。3 つで描画命令 1 つ）と、滝壺の泡の輪（滝ごとに 1 つ）
import * as pc from 'playcanvas';
import { sceneBudget } from '../core/mesh-utils.js';

/** 繰り返しても継ぎ目の出ない、さざ波の法線の絵（周期の合う波を重ねて作る） */
function rippleNormals(device, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const waves = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 14; k++) {
    const fx = Math.round((rnd() - 0.5) * 10), fz = Math.round(1 + rnd() * 8);   // 整数の回数で並べると、絵の端がつながる
    waves.push({ fx, fz, a: 1 / Math.hypot(fx, fz), p: rnd() * Math.PI * 2 });
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0, dy = 0;
    for (const w of waves) {
      const t = 2 * Math.PI * (w.fx * x / size + w.fz * y / size) + w.p;
      const c0 = Math.cos(t) * w.a;
      dx += c0 * w.fx; dy += c0 * w.fz;
    }
    const nx = -dx * 0.12, ny = -dy * 0.12, l = Math.hypot(nx, ny, 1);
    const o = (y * size + x) * 4;
    img.data[o] = (nx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new pc.Texture(device, { name: 'water-ripple', width: size, height: size, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT });
  t.setSource(c);
  return t;
}

/** 滝の幕の絵：縦の白い筋（上下につながる）。白の濃さは透け具合 */
function streakTexture(device) {
  const W = 64, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.32)';   // 下地：薄い白（筋の間も水の幕に見えるように）
  g.fillRect(0, 0, W, H);
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * W, w = 0.6 + rnd() * 2.2, y = rnd() * H, len = 20 + rnd() * 60, a = 0.25 + rnd() * 0.55;
    for (const oy of [0, -H, H]) {   // 上下につながるように、はみ出た分を反対側にも描く
      const grad = g.createLinearGradient(0, y + oy, 0, y + oy + len);
      grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.3, `rgba(255,255,255,${a})`); grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(x, y + oy, w, len);
    }
  }
  const t = new pc.Texture(device, { name: 'water-streak', width: W, height: H, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT });
  t.setSource(c);
  return t;
}

/** 滝壺の泡の絵：まだらな白い輪 */
function foamTexture(device) {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 420; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.48 * S, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    const fade = 1 - r / (0.48 * S);
    g.fillStyle = `rgba(255,255,255,${(0.08 + rnd() * 0.25) * fade})`;
    g.beginPath(); g.arc(x, y, 1.5 + rnd() * 5 * (0.4 + fade), 0, Math.PI * 2); g.fill();
  }
  const t = new pc.Texture(device, { name: 'water-foam', width: S, height: S, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR });
  t.setSource(c);
  return t;
}

const meshOf = (device, positions, normals, uvs, indices) => {
  const m = new pc.Mesh(device);
  m.setPositions(positions); m.setNormals(normals); m.setUvs(0, uvs); m.setIndices(indices);
  m.update(pc.PRIMITIVE_TRIANGLES);
  return m;
};

/**
 * @param {object} land world/landform.js
 */
export function createWater(app, land) {
  const device = app.graphicsDevice;
  const R = land.river;
  const P = R.points, S = R.s;
  let tris = 0;

  // ---- 水面 ----
  const ACROSS = [-1, -0.55, 0, 0.55, 1];
  const pos = [], nor = [], uv = [], idx = [];
  const stride = 2;   // 川の線の区切り 2 つごと（約 3 m）に、横に並べた 5 点
  // 中瀑の落ち口から淵までの間（滝の間）は水面を描かない：そこは滝の幕が覆う（2026-12-19。前は 8 m 落ちる所の 3 m だけ）
  const gap = (s) => s > R.sLip - 0.4 && s < R.sPool + 0.2;
  let rows = 0;
  const keep = [];
  for (let i = 0; i < P.length; i += stride) {
    if (gap(S[i])) continue;
    const j0 = Math.max(0, i - 1), j1 = Math.min(P.length - 1, i + 1);
    let tx = P[j1][0] - P[j0][0], tz = P[j1][1] - P[j0][1];
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;                          // 流れに直角（左）
    const s = S[i], hw = R.widthAt(s) / 2 + 2.2, y = R.levelAt(s);
    for (const a of ACROSS) {
      pos.push(P[i][0] + nx * hw * a, y, P[i][1] + nz * hw * a);
      nor.push(0, 1, 0);
      uv.push(a * hw / 3, s / 3);                     // 絵 1 枚が 3 m 四方（大きいと、まだらな模様に見える）
    }
    keep.push(i);
    rows++;
  }
  const W = ACROSS.length;
  for (let r = 0; r < rows - 1; r++) for (let k = 0; k < W - 1; k++) {
    if (keep[r + 1] - keep[r] > stride) continue;   // 滝の所はつながない
    const a = r * W + k, b = a + 1, c = a + W, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  tris += idx.length / 3;
  const ripple = rippleNormals(device);
  const mat = new pc.StandardMaterial();
  // 色：緑がかった青。斜めから見ると空を映す（2026-11-14：最初は黒っぽく、波が荒く見えたので明るく・穏やかに）。
  // 同じ日の利用者の指示「川の中が見えやすいので、見えづらく」：透け具合を 0.7 → 0.92 にして、川床や泳ぐ人がほとんど見えないようにした
  // （濁りのある川。透けない分、色そのものが見えるので少し明るい色にした）
  mat.diffuse = new pc.Color(0.15, 0.25, 0.24);
  mat.useMetalness = true; mat.metalness = 0; mat.gloss = 0.93;
  mat.normalMap = ripple; mat.bumpiness = 0.22;
  mat.normalDetailMap = ripple; mat.normalDetailMapTiling = new pc.Vec2(2.7, 2.3); mat.normalDetailMapBumpiness = 0.18;
  mat.opacity = 0.92;
  mat.blendType = pc.BLEND_NORMAL;
  mat.depthWrite = false;
  mat.cull = pc.CULLFACE_NONE;
  mat.update();
  // 天坑の下の池（地下。world/cave.js）：同じさざ波で、暗く・空を映さない（洞窟の中で空の明るさを映すと、明るい水色の板に見えたため。2026-11-22）。
  // 日の光（太陽の向きの光）のてかりだけが残る
  const pondMat = mat.clone();
  pondMat.diffuse = new pc.Color(0.09, 0.14, 0.15);
  pondMat.emissive = new pc.Color(0.02, 0.034, 0.04);   // 真っ黒な穴に見えないよう、ごく弱く
  pondMat.useSkybox = false;
  pondMat.opacity = 0.95;
  pondMat.update();
  const surf = new pc.Entity('river');
  surf.addComponent('render', { meshInstances: [new pc.MeshInstance(meshOf(device, pos, nor, uv, idx), mat)], castShadows: false, receiveShadows: true });
  app.root.addChild(surf);

  // ---- 湖（鏡湖。2026-12-19）：向きごとに岸（水の外になる所）まで伸ばした扇の形。水の色は川と同じで、さざ波はゆっくり漂う ----
  const lakeMat = mat.clone();
  lakeMat.update();
  const K = land.lake;
  if (K) {
    const lp = [], ln = [], lu = [], li = [], SEG = 72, RINGS = [0.45, 0.8, 1];
    lp.push(K.x, K.surface, K.z); ln.push(0, 1, 0); lu.push(K.x / 3, K.z / 3);
    for (let k = 0; k < SEG; k++) {
      const a = (k / SEG) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      let u = 0.6;
      while (u < 1.6 && K.d(K.x + K.ax * u * ca, K.z + K.az * u * sa) < 1.12) u += 0.01;   // 岸の少し外（土の下）まで
      for (const f of RINGS) {
        const x = K.x + K.ax * u * f * ca, z = K.z + K.az * u * f * sa;
        lp.push(x, K.surface, z); ln.push(0, 1, 0); lu.push(x / 3, z / 3);
      }
    }
    const NR = RINGS.length, at = (k, r) => 1 + (k % SEG) * NR + r;
    for (let k = 0; k < SEG; k++) {
      li.push(0, at(k + 1, 0), at(k, 0));
      for (let r = 0; r < NR - 1; r++) { const a = at(k, r), b = at(k + 1, r), c = at(k, r + 1), d = at(k + 1, r + 1); li.push(a, b, c, b, d, c); }
    }
    tris += li.length / 3;
    const e = new pc.Entity('lake');
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(meshOf(device, lp, ln, lu, li), lakeMat)], castShadows: false, receiveShadows: true });
    app.root.addChild(e);
  }

  // ---- 滝の幕（2026-12-19 から 3 つを 1 つの形に）：落ち口の少し手前から、滝壺の水面まで。崖に沿って前へ出ながら垂れる ----
  //   崖の上から下りる滝（天瀑・中瀑）は、崖の傾きの分（run）だけ前へ進む。天坑へ落ちる滝（落瀑）は縦穴の壁に沿って真下へ
  const FALLS = R.falls || [R.fall];
  const F = FALLS[0];
  const fallMat = new pc.StandardMaterial();
  fallMat.diffuse = new pc.Color(0.85, 0.89, 0.92);
  fallMat.emissive = new pc.Color(0.45, 0.48, 0.52);
  const streak = streakTexture(device);
  fallMat.opacityMap = streak; fallMat.opacityMapChannel = 'a';
  fallMat.diffuseMap = streak;
  fallMat.blendType = pc.BLEND_NORMAL;
  fallMat.depthWrite = false;
  fallMat.cull = pc.CULLFACE_NONE;
  fallMat.update();
  /** 滝の幕の、上から t（0〜1）の所の前への出（m） */
  const outAt = (f, t) => -0.3 + (f.toCave ? 0 : f.run) * t + 2.6 * Math.sin(t * Math.PI * 0.5) ** 0.7;
  {
    const fp = [], fn = [], fu = [], fi = [];
    for (const f of FALLS) {
      const nx = -f.dz, nz = f.dx, hw = f.width / 2 + 0.6, drop = f.top - f.bottom;
      const ROWS = Math.max(10, Math.ceil(drop / 3)), base = fp.length / 3;
      for (let r = 0; r <= ROWS; r++) {
        const t = r / ROWS;
        const out = outAt(f, t);
        const y = f.top + 0.05 + (f.bottom - f.top - 0.05) * t;
        for (const a of [-1, -0.5, 0, 0.5, 1]) {
          fp.push(f.x + f.dx * out + nx * hw * a * (1 + t * 0.25), y, f.z + f.dz * out + nz * hw * a * (1 + t * 0.25));
          fn.push(f.dx, 0, f.dz);
          fu.push(a * 1.3, (t * drop) / 3.6);          // 筋の絵 1 枚が縦 3.6 m（高い滝ほど筋が多い）
        }
      }
      for (let r = 0; r < ROWS; r++) for (let k = 0; k < 4; k++) { const a = base + r * 5 + k; fi.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); }
    }
    tris += fi.length / 3;
    const e = new pc.Entity('waterfall');
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(meshOf(device, fp, fn, fu, fi), fallMat)], castShadows: false, receiveShadows: false });
    app.root.addChild(e);
  }

  // ---- 滝壺の泡：滝ごとに、滝の下の水面にゆっくり回る白い輪 ----
  const foamMat = new pc.StandardMaterial();
  const foamTex = foamTexture(device);
  foamMat.diffuse = new pc.Color(0.9, 0.93, 0.95);
  foamMat.emissive = new pc.Color(0.25, 0.27, 0.3);
  foamMat.opacityMap = foamTex; foamMat.opacityMapChannel = 'a';
  foamMat.blendType = pc.BLEND_NORMAL;
  foamMat.depthWrite = false;
  foamMat.update();
  const foams = [];
  {
    const fp = [], fn = [], fu = [], fi = [], SEG = 20;
    fp.push(0, 0, 0); fn.push(0, 1, 0); fu.push(0.5, 0.5);
    for (let k = 0; k <= SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      fp.push(Math.cos(a), 0, Math.sin(a)); fn.push(0, 1, 0); fu.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
      if (k) fi.push(0, k + 1, k);
    }
    const mesh = meshOf(device, fp, fn, fu, fi);
    for (const f of FALLS) {
      tris += fi.length / 3;
      const foam = new pc.Entity('waterfall-foam');
      foam.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, foamMat)], castShadows: false, receiveShadows: false });
      const out = outAt(f, 1) + 0.6;
      foam.setPosition(f.x + f.dx * out, f.bottom + 0.04, f.z + f.dz * out);
      foam.setLocalScale(f.width * 0.95, 1, f.width * 0.95);
      app.root.addChild(foam);
      foams.push(foam);
    }
  }
  sceneBudget.triangles += tris;

  let t = 0, foamYaw = 0;
  return {
    /** 滝の位置（音の出どころ。audio/ambience.js）：いちばん大きい中瀑。falls は 3 つとも */
    fall: { x: F.x, y: (F.top + F.bottom) / 2, z: F.z },
    falls: FALLS.map((f) => ({ id: f.id, x: f.x + f.dx * outAt(f, 0.5), y: (f.top + f.bottom) / 2, z: f.z + f.dz * outAt(f, 0.5) })),
    /** 毎フレーム：さざ波と滝の筋を流す */
    update(dt) {
      t += dt;
      mat.normalMapOffset.set(0, -t * 0.16);
      mat.normalDetailMapOffset.set(t * 0.02, -t * 0.26);
      mat.update();
      lakeMat.normalMapOffset.set(t * 0.025, -t * 0.018);   // 湖もほとんど流れない（風で漂う）
      lakeMat.normalDetailMapOffset.set(-t * 0.015, t * 0.03);
      lakeMat.update();
      pondMat.normalMapOffset.set(t * 0.03, t * 0.02);   // 池はほとんど流れない
      pondMat.normalDetailMapOffset.set(-t * 0.02, t * 0.03);
      pondMat.update();
      fallMat.diffuseMapOffset.set(0, -t * 1.1);
      fallMat.opacityMapOffset.set(0, -t * 1.1);
      fallMat.update();
      foamYaw += dt * 9;
      foams.forEach((e, i) => e.setLocalEulerAngles(0, foamYaw * (i % 2 ? -1 : 1), 0));
    },
    triangles: tris,
    /** 天坑の下の池の水面の材質（world/cave.js） */
    pondMaterial: pondMat,
  };
}
