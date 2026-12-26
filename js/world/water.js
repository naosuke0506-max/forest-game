// 川の水面と滝（見た目だけ。形は world/landform.js）。利用者の指示（2026-11-14）：マップを自然に（川・谷・山）
//   水面：川の線に沿った 1 つの形。幅は川の幅より少し広く（岸の土の下へ入れて、水際の継ぎ目を隠す）。水面の高さは下流ほど低い。
//         さざ波の絵（作った法線の絵）を流れの向きへ流す。空を映し、少し透ける。描画命令 1 つ
//         2026-12-20：岸の浅い所ほど透ける（頂点ごとに水の深さを測る）。湧泉の泉の池と小川も同じ形に入れた（描画命令は増えない）
//   湖（鏡湖。2026-12-19）：岸の形に合わせた 1 枚の水面。ほとんど流れない。描画命令 1 つ
//         2026-12-20：深さで色と透け方を変える（岸の浅い所は底が透けて明るく、深い所は暗い青緑）
//   滝（2026-12-19 から 3 つ、2026-12-20 から湧泉を足して 4 つ）：2026-12-20 に作り直した（マップ②。前は灰色の 1 枚の板に見えた）
//     幕：奥（青みのある灰色の水の体）と手前（白い筋）の 2 枚。筋の絵の縦の並びを「落ち始めてからの秒」にしたので、下ほど速く長く流れる。
//         川から落ちる滝は、落ち口でつやのある水の色から白へ変わる。横の端と下の端は薄く。4 つの滝・2 枚で描画命令 1 つ
//     しぶき：滝壺から湧いて昇りながら広がる霧の玉（カメラを向く板。毎フレーム並べ直す。描画命令 1 つ）
//     滝壺の泡：渦を巻きながら外へ流れる泡（丸い形に巻いた絵をずらす。描画命令 1 つ）
//     前は光って見えるように自分で光らせていたので、夜や洞窟の中で白く光る板に見えた。今は光を受けて明るくなる（ごく弱く自分で光る）
//   2026-12-22 にもう一度作り直した（利用者の指示「滝の立体感が無く、のっぺりしている。横や斜めから見ても、滝だけを見ても滝と分かるように」）：
//     形：地上の滝は落ち口から前へ飛び出して弧を描く（前への出 ∝ t^0.6）。前は崖の坂に沿って這う板で、横から見ると坂に貼った帯だった。
//         幕は奥（水の体）と手前（白い筋）の間に厚み（下ほど厚い）を持たせ、横の端が少し広がる。落ち口の幅は川に合わせる
//     水の束：幕の上に、カメラを向く細い帯（落ちる水の束）を滝ごとに 7〜24 本。束ごとに太さ・明るさ・落ち始め・流れる速さがばらばら。
//         毎フレーム、カメラの向きに合わせて並べ直す（カメラが動かない間はしない）。描画命令 1 つ
//     しぶき：3 つの種類（滝壺の水面で湧いて昇る霧・落ちる水のまわりの薄い霧・跳ね返る水しぶきの粒）。1 枚の絵の左右に霧と粒を描いた
//     泡：縁をでこぼこにして下流へ長く。洞窟の中の滝の泡は頂点の色で暗く薄く
import * as pc from 'playcanvas';
import { sceneBudget } from '../core/mesh-utils.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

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

/** 絵を描く道具：はみ出た分を反対側にも描く（上下・左右につながる絵になる） */
function wrapDraw(W, H, x, y, w, h, draw) {
  for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) {
    if (x + ox < W && x + ox + w > 0 && y + oy < H && y + oy + h > 0) draw(x + ox, y + oy);
  }
}
function canvasTexture(device, name, c, repeat = true) {
  const t = new pc.Texture(device, { name, width: c.width, height: c.height, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
    addressU: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE, addressV: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE });
  t.setSource(c);
  return t;
}
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
/** 縦長のぼけた楕円（白。a は濃さ） */
function blob(g, cx, cy, rw, rh, a) {
  g.save(); g.translate(cx, cy); g.scale(1, rh / rw);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rw);
  gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rw, 0, Math.PI * 2); g.fill(); g.restore();
}

/**
 * 滝の幕の絵（2026-12-20 に作り直した）：白の濃さが透け具合（色は頂点の色）。上下・左右につながる。
 * 下地（横にゆっくり濃さが変わる）＋水の塊（縦長のまだら）＋筋（細い縦の線。長さ・濃さがまちまち）
 */
function curtainTexture(device) {
  const W = 128, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const rnd = seeded(3);
  const p1 = rnd() * 6.28, p2 = rnd() * 6.28;
  for (let x = 0; x < W; x++) {
    const v = 0.5 + 0.3 * Math.sin((x / W) * Math.PI * 2 * 3 + p1) + 0.2 * Math.sin((x / W) * Math.PI * 2 * 7 + p2);
    g.fillStyle = `rgba(255,255,255,${(0.4 + 0.3 * v).toFixed(3)})`;
    g.fillRect(x, 0, 1, H);
  }
  for (let i = 0; i < 80; i++) {
    const x = rnd() * W, y = rnd() * H, rw = 2 + rnd() * 7, rh = 10 + rnd() * 34, a = (0.1 + rnd() * 0.25).toFixed(3);
    wrapDraw(W, H, x - rw, y - rh, rw * 2, rh * 2, (px, py) => blob(g, px + rw, py + rh, rw, rh, a));
  }
  // 短い水の塊（2026-12-22 の 2 回目。利用者の指示「滝が停止しているように見える」）：長い筋だけだと、流しても止まった線に見えた。
  //   短く濃い塊が下へ流れていくのが、動いている目印になる
  for (let i = 0; i < 90; i++) {
    const x = rnd() * W, y = rnd() * H, rw = 2 + rnd() * 6, rh = 3 + rnd() * 9, a = (0.18 + rnd() * 0.32).toFixed(3);
    wrapDraw(W, H, x - rw, y - rh, rw * 2, rh * 2, (px, py) => blob(g, px + rw, py + rh, rw, rh, a));
  }
  for (let i = 0; i < 170; i++) {
    const x = rnd() * W, w = 0.5 + rnd() * 2, y = rnd() * H, len = 18 + rnd() * 90, a = 0.2 + rnd() * 0.6;
    wrapDraw(W, H, x, y, w, len, (px, py) => {
      const gr = g.createLinearGradient(0, py, 0, py + len);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.25, `rgba(255,255,255,${a.toFixed(3)})`);
      gr.addColorStop(0.7, `rgba(255,255,255,${(a * 0.7).toFixed(3)})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(px, py, w, len);
    });
  }
  return canvasTexture(device, 'water-curtain', c);
}

/**
 * 水の束の絵（2026-12-22）：細い帯 1 本分。横は真ん中ほど濃く端は 0、縦は上下につながる。
 * うすい下地＋水の塊（縦長のまだら）＋細い筋（長さ・濃さがまちまち）
 */
function strandTexture(device) {
  const W = 64, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const rnd = seeded(29);
  g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 30; i++) {
    const x = W * 0.15 + rnd() * W * 0.7, y = rnd() * H, rw = 3 + rnd() * 8, rh = 14 + rnd() * 40, a = (0.12 + rnd() * 0.25).toFixed(3);
    wrapDraw(W, H, x - rw, y - rh, rw * 2, rh * 2, (px, py) => blob(g, px + rw, py + rh, rw, rh, a));
  }
  // 短い水の塊（2026-12-22 の 2 回目）：束が下へ流れて見える目印
  for (let i = 0; i < 34; i++) {
    const x = W * 0.2 + rnd() * W * 0.6, y = rnd() * H, rw = 4 + rnd() * 9, rh = 4 + rnd() * 10, a = (0.3 + rnd() * 0.4).toFixed(3);
    wrapDraw(W, H, x - rw, y - rh, rw * 2, rh * 2, (px, py) => blob(g, px + rw, py + rh, rw, rh, a));
  }
  for (let i = 0; i < 52; i++) {
    const x = W * 0.1 + rnd() * W * 0.8, w = 0.8 + rnd() * 3, y = rnd() * H, len = 16 + rnd() * 80, a = 0.25 + rnd() * 0.65;
    wrapDraw(W, H, x, y, w, len, (px, py) => {
      const gr = g.createLinearGradient(0, py, 0, py + len);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.2, `rgba(255,255,255,${a.toFixed(3)})`);
      gr.addColorStop(0.75, `rgba(255,255,255,${(a * 0.75).toFixed(3)})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(px, py, w, len);
    });
  }
  // 縦のむら（水の塊と塊の間の薄い所。上下につながるよう sin で）
  g.globalCompositeOperation = 'destination-out';
  for (let y = 0; y < H; y++) {
    const m = 0.5 + 0.5 * Math.sin((y / H) * Math.PI * 2 * 3 + 0.7) * Math.sin((y / H) * Math.PI * 2 * 5 + 2.1);
    g.fillStyle = `rgba(0,0,0,${(0.55 * m).toFixed(3)})`;
    g.fillRect(0, y, W, 1);
  }
  // 横の端をぼかす（帯の縁が見えないように）
  g.globalCompositeOperation = 'destination-in';
  const gr = g.createLinearGradient(0, 0, W, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.22, 'rgba(255,255,255,1)');
  gr.addColorStop(0.78, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  return canvasTexture(device, 'water-strand', c);
}

/**
 * しぶきの絵（2026-12-22 に作り直した）：横に 2 つ並べた絵。
 *   左：霧（小さなぼけた塊をたくさん、でこぼこに散らす。前は 1 つの丸い玉で、光る玉に見えた）
 *   右：水しぶき（下の真ん中から上と外へ飛ぶ細い筋と粒）
 */
function puffTexture(device) {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = S * 2; c.height = S;
  const g = c.getContext('2d');
  const rnd = seeded(5);
  for (let i = 0; i < 34; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * S * 0.22, rr = S * (0.06 + rnd() * 0.12);
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r * 0.85;
    blob(g, x, y, rr, rr * (0.7 + rnd() * 0.5), (0.1 + rnd() * 0.16).toFixed(3));
  }
  // 霧の縁がまっすぐ切れないよう、外へ行くほど消す
  g.save(); g.globalCompositeOperation = 'destination-in';
  const fall = g.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S * 0.5);
  fall.addColorStop(0, 'rgba(255,255,255,1)'); fall.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fall; g.fillRect(0, 0, S, S); g.restore();
  // 右：水しぶき
  for (let i = 0; i < 70; i++) {
    const ang = -Math.PI / 2 + (rnd() - 0.5) * 2.2, d = S * (0.12 + rnd() * 0.36), x = S * 1.5 + Math.cos(ang) * d, y = S * 0.92 + Math.sin(ang) * d;
    const len = 2 + rnd() * 7, a = 0.35 + rnd() * 0.55;
    g.strokeStyle = `rgba(255,255,255,${a.toFixed(3)})`; g.lineWidth = 0.7 + rnd() * 1.3; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const ang = -Math.PI / 2 + (rnd() - 0.5) * 2.4, d = S * (0.05 + rnd() * 0.3);
    blob(g, S * 1.5 + Math.cos(ang) * d, S * 0.9 + Math.sin(ang) * d, 2 + rnd() * 5, 2 + rnd() * 6, (0.1 + rnd() * 0.15).toFixed(3));
  }
  return canvasTexture(device, 'water-mist', c, false);
}

/** 滝壺の泡の絵：まだらな泡（上下・左右につながる。丸い形に巻いて使う＝縦が外へ、横が回る向き） */
function foamTexture(device) {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rnd = seeded(11);
  for (let i = 0; i < 520; i++) {
    const x = rnd() * S, y = rnd() * S, rw = 1 + rnd() * 3.5, rh = rw * (1 + rnd() * 2.2), a = (0.12 + rnd() * 0.4).toFixed(3);
    wrapDraw(S, S, x - rw, y - rh, rw * 2, rh * 2, (px, py) => blob(g, px + rw, py + rh, rw, rh, a));
  }
  return canvasTexture(device, 'water-foam', c);
}

const meshOf = (device, positions, normals, uvs, indices, colors = null) => {
  const m = new pc.Mesh(device);
  m.setPositions(positions); m.setNormals(normals); m.setUvs(0, uvs); if (colors) m.setColors(colors); m.setIndices(indices);
  m.update(pc.PRIMITIVE_TRIANGLES);
  return m;
};

/** 線（[x, z] の並びと、線に沿った長さ s の並び）の、長さ s の所の点と向き */
function along(pts, sArr) {
  const n = pts.length;
  return (s) => {
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sArr[m] <= s) lo = m; else hi = m; }
    const t = Math.min(1, Math.max(0, (s - sArr[lo]) / ((sArr[hi] - sArr[lo]) || 1)));
    const tx = pts[hi][0] - pts[lo][0], tz = pts[hi][1] - pts[lo][1], tl = Math.hypot(tx, tz) || 1;
    return { x: lerp(pts[lo][0], pts[hi][0], t), z: lerp(pts[lo][1], pts[hi][1], t), tx: tx / tl, tz: tz / tl };
  };
}

/**
 * @param {object} land world/landform.js
 * @param {object} [terrain] world/terrain.js（描かれる地面の高さで水の深さを測る。無ければ計算の高さ）
 */
export function createWater(app, land, terrain = null) {
  const device = app.graphicsDevice;
  const R = land.river;
  const groundAt = terrain?.heightAt ?? land.heightAt;
  let tris = 0;
  const FALLS = R.falls || [R.fall];
  /**
   * 滝の線の、上から t（0〜1。高さの割合）の所の前への出（m）。滝壺の場所（t = 1）は前と同じ
   *   地上の滝：落ち口から前へ飛び出し、弧を描いて落ちる（前への出 ∝ t^0.6。2026-12-22 に作り直した。前は崖の坂に沿って這う板で、
   *   横から見ると坂に貼った白い帯だった。中瀑・天瀑の線が地面から 3.2 m 以上離れることを計算で確かめた。√t だと落ち口の先が平らに張り出して板に見えた）
   *   洞窟の中へ落ちる滝（toCave）：真下へ落ち、落ちながら少し崖から離れる（bulge。前と同じ）
   */
  const outAt = (f, t) => (f.toCave
    ? -0.3 + (f.bulge ?? 2.6) * Math.sin(t * Math.PI * 0.5) ** 0.7
    : -0.3 + (f.run + (f.bulge ?? 2.6)) * Math.max(0, t) ** 0.6);

  // ---- 水面（川・泉の池・小川）：1 つの形。頂点の色の濃さ（a）で透け具合を決める ----
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const ACROSS = [-1, -0.8, -0.55, 0, 0.55, 0.8, 1];   // 岸の近くを細かく（水際の透け方がなめらかになる）
  /**
   * 水際のごく近くだけ透ける：水の深さ（m）→ 濃さ。深さ 0.9 m より深い所は前と同じ 0.92（利用者の「川の中を見えづらく」）
   * （2026-12-20 の 2 回目：前は水際でも 0.92 で、水面の端の線が硬く見えた。深さ 1.3 m まで薄くすると、岸の浅瀬が乾いた地面に見えた）
   */
  const shallowA = (depth) => 0.4 + 0.52 * smooth(0, 0.9, depth);
  /** 線に沿った帯の水面を足す（samples：並べる長さの所。skip で描かない所は切る。fade：頂点ごとの濃さの掛け算） */
  function strip(at, samples, halfAt, levelAt, skip = () => false, fade = null, alphaOf = shallowA) {
    let prev = -1;
    for (const s of samples) {
      const p = at(s);
      if (skip(s, p)) { prev = -1; continue; }
      const nx = -p.tz, nz = p.tx, hw = halfAt(s), y = levelAt(s), base = pos.length / 3;
      for (const a of ACROSS) {
        const x = p.x + nx * hw * a, z = p.z + nz * hw * a;
        pos.push(x, y, z); nor.push(0, 1, 0); uv.push(a * hw / 3, s / 3);   // 絵 1 枚が 3 m 四方（大きいと、まだらな模様に見える）
        col.push(1, 1, 1, alphaOf(y - groundAt(x, z)) * (fade ? fade(x, z) : 1));
      }
      if (prev >= 0) for (let k = 0; k < ACROSS.length - 1; k++) { const a = prev + k, b = a + 1, c = base + k, d = c + 1; idx.push(a, c, b, b, c, d); }
      prev = base;
    }
  }
  // 川：約 3 m ごと。上の帯（北の段）は中瀑の落ち口の 0.25 m 手前まで（そこから幕が垂れる）。
  // 落ち口に近いほど幅の余り（岸の土の下へ入れる分）を減らし、幕の幅に合わせる
  // （2026-12-20：前は余りの分の水面が崖の外へはみ出し、滝の上に青緑の三角が見えた）。天坑のふち（川の終わり）も同じ。
  // 下の帯（淵から下）は、落ち口のすぐ先から淵の高さで始める：崖の下の淵の水が崖の根元まで届く（崖の中の分は地面に隠れる）。
  // 2026-12-20 の 2 回目：前は淵の水面が滝の幕の落ちる所でまっすぐ切れていて、幕の奥に水の無い暗い穴が見えた
  {
    const at = along(R.points, R.s), L = R.length - 0.25, lipS = R.sLip - 0.25, poolLv = R.levelAt(R.sPool + 0.5);
    const extra = (d) => 0.6 + 1.6 * smooth(0, 6, d);
    const up = [], low = [];
    for (let s = 0; s < lipS; s += 3) up.push(s);
    up.push(lipS);
    for (let s = R.sLip + 0.5; s < L; s += 3) low.push(s);
    low.push(R.sPool - 0.5, R.sPool + 0.5, L);
    low.sort((a, b) => a - b);
    // 落ち口の脇で、岸が崖の縁で下がっている所（水面の下の地面が 1 m より深く、真ん中から 1.2 m より外）は水面を消す
    // （2026-12-22：滝が前へ飛び出すようになって、落ち口の脇に崖の外へはみ出した水面が青緑の板に見えた）
    const lipFade = (x, z) => {
      let k = 1;
      for (const f of FALLS) {
        if (f.toCave || f.spring || Math.hypot(x - f.x, z - f.z) > 8) continue;
        const l = Math.abs((x - f.x) * -f.dz + (z - f.z) * f.dx);
        k = Math.min(k, 1 - smooth(1.0, 1.8, f.top + 0.2 - groundAt(x, z)) * smooth(1.2, 2.2, l));
      }
      return k;
    };
    strip(at, up, (s) => R.widthAt(s) / 2 + extra(lipS - s), R.levelAt, () => false, lipFade);
    strip(at, low, (s) => R.widthAt(s) / 2 + extra(L - s), (s) => (s < R.sPool + 0.5 ? poolLv : R.levelAt(s)));
  }
  // 湧泉の泉の池（丸）と小川。湖に近づくと薄くなって湖の水面に入れ替わる（重なる所で二重に濃くならない）。
  // 小川は浅い（真ん中で 0.55 m）ので、川の濃さの決め方だと底の泥ばかりが見えて水に見えない。浅くても水面が見える濃さにする
  const SP = land.spring;
  if (SP) {
    const at = along(SP.points, SP.s), samples = [];
    for (let s = SP.poolR - 0.8; s < SP.length; s += 2) samples.push(s);
    const brookA = (depth) => 0.3 + 0.5 * smooth(0, 0.45, depth);
    strip(at, samples, () => SP.width / 2 + 0.9, SP.levelAt, (s, p) => land.lake.d(p.x, p.z) < 0.98, (x, z) => smooth(1.02, 1.16, land.lake.d(x, z)), brookA);
    const SEG = 20, RR = SP.poolR + 0.9, c0 = pos.length / 3;
    pos.push(SP.pool[0], SP.surface, SP.pool[1]); nor.push(0, 1, 0); uv.push(SP.pool[0] / 3, SP.pool[1] / 3); col.push(1, 1, 1, shallowA(SP.poolDepth));
    for (let k = 0; k < SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      for (const f of [0.55, 1]) {
        const x = SP.pool[0] + Math.cos(a) * RR * f, z = SP.pool[1] + Math.sin(a) * RR * f;
        pos.push(x, SP.surface, z); nor.push(0, 1, 0); uv.push(x / 3, z / 3); col.push(1, 1, 1, shallowA(SP.surface - groundAt(x, z)));
      }
    }
    const at2 = (k, r) => c0 + 1 + (k % SEG) * 2 + r;
    for (let k = 0; k < SEG; k++) {
      idx.push(c0, at2(k + 1, 0), at2(k, 0));
      idx.push(at2(k, 0), at2(k + 1, 0), at2(k, 1), at2(k + 1, 0), at2(k + 1, 1), at2(k, 1));
    }
  }
  tris += idx.length / 3;
  const ripple = rippleNormals(device);
  const mat = new pc.StandardMaterial();
  // 色：緑がかった青。斜めから見ると空を映す（2026-11-14：最初は黒っぽく、波が荒く見えたので明るく・穏やかに）。
  // 同じ日の利用者の指示「川の中が見えやすいので、見えづらく」：透け具合を 0.7 → 0.92 にして、川床や泳ぐ人がほとんど見えないようにした
  // （濁りのある川。透けない分、色そのものが見えるので少し明るい色にした）。2026-12-20 から、深い所は 0.92 のまま、岸の浅い所だけ透ける（頂点の色の a）
  mat.diffuse = new pc.Color(0.15, 0.25, 0.24);
  mat.useMetalness = true; mat.metalness = 0; mat.gloss = 0.93;
  mat.normalMap = ripple; mat.bumpiness = 0.22;
  mat.normalDetailMap = ripple; mat.normalDetailMapTiling = new pc.Vec2(2.7, 2.3); mat.normalDetailMapBumpiness = 0.18;
  mat.opacity = 1;
  mat.opacityVertexColor = true; mat.opacityVertexColorChannel = 'a';
  mat.blendType = pc.BLEND_NORMAL;
  mat.depthWrite = false;
  mat.cull = pc.CULLFACE_NONE;
  mat.update();
  // 天坑の下の池（地下。world/cave.js）：同じさざ波で、暗く・空を映さない（洞窟の中で空の明るさを映すと、明るい水色の板に見えたため。2026-11-22）。
  // 日の光（太陽の向きの光）のてかりだけが残る。池の形には頂点の色が無いので、頂点の色は使わない
  // 2026-12-20 の 2 回目：透けない水面にした（前は 0.95 だけ透け、描く順番で滝壺の泡の上に重なって泡が見えなかった）
  const pondMat = mat.clone();
  pondMat.opacityVertexColor = false;
  pondMat.diffuse = new pc.Color(0.11, 0.17, 0.18);
  pondMat.emissive = new pc.Color(0.04, 0.066, 0.072);   // 真っ黒な穴に見えないよう、ごく弱く（2026-12-21：湖が広くなり、光の届かない所が黒い穴に見えたので少し上げた）
  pondMat.useSkybox = false;
  pondMat.opacity = 1;
  pondMat.blendType = pc.BLEND_NONE;
  pondMat.depthWrite = true;
  // 光の届かない洞窟の中でも水と分かるよう、さざ波の模様をごく弱く光らせる（2026-12-21。ゆっくり漂う）
  pondMat.emissiveMap = ripple; pondMat.emissiveMapTiling = new pc.Vec2(1.3, 1.3);
  pondMat.update();
  // 地下の川（冥川。2026-12-21。world/cave.js）：池と同じ暗い水で、さざ波は川と同じ速さで下へ流れる。
  // 縁は透けて消える（頂点の色の a。川床の岸に水の縁の直線が見えないように）
  const caveRiverMat = pondMat.clone();
  caveRiverMat.opacityVertexColor = true; caveRiverMat.opacityVertexColorChannel = 'a';
  caveRiverMat.blendType = pc.BLEND_NORMAL;
  caveRiverMat.depthWrite = false;
  caveRiverMat.emissive = new pc.Color(0.05, 0.085, 0.095);
  caveRiverMat.emissiveMapTiling = new pc.Vec2(1, 1);
  caveRiverMat.update();
  const surf = new pc.Entity('river');
  surf.addComponent('render', { meshInstances: [new pc.MeshInstance(meshOf(device, pos, nor, uv, idx, col), mat)], castShadows: false, receiveShadows: true });
  app.root.addChild(surf);

  // ---- 湖（鏡湖。2026-12-19）：向きごとに岸（水の外になる所）まで伸ばした扇の形。さざ波はゆっくり漂う ----
  // 2026-12-20：頂点ごとに水の深さを測り、岸の浅い所は明るく透け（底の砂や泥が見える）、深い所は暗い青緑で透けない。岸の近くは輪を細かく
  const lakeMat = mat.clone();
  lakeMat.diffuse = new pc.Color(0.19, 0.29, 0.27);
  lakeMat.diffuseVertexColor = true; lakeMat.diffuseVertexColorChannel = 'rgb';
  lakeMat.update();
  const K = land.lake;
  if (K) {
    const lp = [], ln = [], lu = [], lc = [], li = [], SEG = 96, RINGS = [0.3, 0.55, 0.74, 0.86, 0.93, 0.97, 1];
    const lakeCol = (x, z) => {
      const d = K.surface - groundAt(x, z), k = smooth(0.2, 3.5, d);
      // 透けるのは水際のごく近くだけ（湖のまわりは幅 5〜8 m の深さ 0〜0.35 m の浅瀬で、ここが透けると乾いた地面に見えた）
      lc.push(lerp(1, 0.52, k), lerp(1, 0.66, k), lerp(0.94, 0.74, k), 0.55 + 0.41 * smooth(0, 0.6, d));
    };
    // 向きごとに、地面が水面より上に出る所（本当の水際）の少し外まで伸ばす。小川の中（湖の口から 12 m より上流）には入らない。
    // 2026-12-20 の 2 回目：前は湖の形の数（1.12）で止めていて、岸の浅瀬（水面より 0.2〜0.35 m 低い地面）の上に水面の端が浮いて見えた
    const shore = (x, z) => {
      if (groundAt(x, z) > K.surface + 0.03 || K.d(x, z) > 1.45) return true;
      const q = SP?.near(x, z);
      return !!q && q.d < SP.width / 2 + 1.5 && q.s < SP.length - 12;
    };
    lp.push(K.x, K.surface, K.z); ln.push(0, 1, 0); lu.push(K.x / 3, K.z / 3); lakeCol(K.x, K.z);
    for (let k = 0; k < SEG; k++) {
      const a = (k / SEG) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      let u = 0.6;
      while (u < 1.8 && !shore(K.x + K.ax * u * ca, K.z + K.az * u * sa)) u += 0.01;
      u += 0.01;   // 岸の少し外（土の下）まで
      for (const f of RINGS) {
        const x = K.x + K.ax * u * f * ca, z = K.z + K.az * u * f * sa;
        lp.push(x, K.surface, z); ln.push(0, 1, 0); lu.push(x / 3, z / 3); lakeCol(x, z);
      }
    }
    const NR = RINGS.length, at = (k, r) => 1 + (k % SEG) * NR + r;
    for (let k = 0; k < SEG; k++) {
      li.push(0, at(k + 1, 0), at(k, 0));
      for (let r = 0; r < NR - 1; r++) { const a = at(k, r), b = at(k + 1, r), c = at(k, r + 1), d = at(k + 1, r + 1); li.push(a, b, c, b, d, c); }
    }
    tris += li.length / 3;
    const e = new pc.Entity('lake');
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(meshOf(device, lp, ln, lu, li, lc), lakeMat)], castShadows: false, receiveShadows: true });
    app.root.addChild(e);
  }

  // ---- 滝の幕（2026-12-20 に作り直し、2026-12-22 に厚みを足した）：奥と手前の 2 枚。5 つの滝で 1 つの形 ----
  // 筋の絵の縦の並び（v）は「落ち口から落ち始めてからの秒 × k」。絵を一定の速さで流すと、下ほど速く・筋が長く伸びて見える（本物の滝の水は落ちるほど速い）。
  // 奥の幕は流す速さと k が同じ（本当の速さ）、手前の幕は k が小さいので 1.7 倍速く流れる。
  // 2026-12-22：2 枚を水の柱の厚みの分だけ離した（前は同じ所に重なっていて、横から見ると 1 本の線だった）。柱の中は「水の束」が埋める（下）
  const G = 9.8, V0 = 1.6;   // 重さの加速（m/秒²）・落ち口での水の速さ（m/秒）
  const fallTime = (d) => (Math.sqrt(V0 * V0 + 2 * G * Math.max(0, d)) - V0) / G;
  // 2026-12-22 の 2 回目（利用者の指示「滝が停止しているように見える」）：0.5 → 1.1。絵が縦に引き伸ばされて、流しても止まった筋に見えていた
  //   （42 m の滝で絵が 1.4 回しか繰り返さなかった）。今は 3 回ほど繰り返し、短い塊が下へ流れていくのが見える
  const SCROLL = 1.1;
  const LAYERS = [
    { side: 1, k: SCROLL, u: 1, us: 0, rgb: [0.4, 0.49, 0.53], a: 0.85, wide: 0.96 },     // 奥（崖の側）：水の体（暗めの青みのある灰色。手前の白い筋と束が浮いて見える）
    { side: -1, k: 0.72, u: 1.6, us: 0.37, rgb: [0.95, 0.97, 0.98], a: 0.6, wide: 1.06 },         // 手前：白い筋（1.5 倍速く流れる）
  ];
  const GLASS = [0.3, 0.42, 0.42];   // 落ち口のつやのある水の色（川の水の色に近い）
  const COLS = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
  /** 水の柱の厚み（m。前後）：落ちるほど空気を含んで太る */
  const depthAt = (f, t) => (f.small ? 0.25 + 0.8 * t : (0.5 + 2.6 * t) * Math.min(1.15, f.width / 6.5) * (f.dim ? 0.8 : 1));
  /** 水の柱の幅の半分（m）：落ちるほど広がる */
  const halfAt = (f, t) => (f.width / 2 + 0.6 * smooth(0, 0.12, t)) * (1 + t * 0.3);   // 落ち口では川の幅に合わせる
  /**
   * 滝の線の t の所：真ん中の前への出 o・高さ y と、進む向き（前 to・上 ty）、裏の向き（bo・by：落ち口では下、下では崖の方）
   */
  function jetAt(f, t) {
    const span = f.top - f.bottom + 0.05;
    const o = outAt(f, t), y = f.top - 0.05 - span * t;
    const e = 0.004, t1 = Math.min(1, Math.max(e * 2, t + e)), t0 = t1 - e * 2;
    const dO = outAt(f, t1) - outAt(f, t0), dY = -span * (t1 - t0), L = Math.hypot(dO, dY) || 1;
    const to = dO / L, ty = dY / L;
    return { o, y, to, ty, bo: ty, by: -to };
  }
  /** 滝の t の所の点：横 l（m。右が正）・裏へ k（m）だけずらした所 [x, y, z] */
  function jetPoint(f, J, l, k) {
    const o = J.o + J.bo * k;
    return [f.x + f.dx * o - f.dz * l, J.y + J.by * k, f.z + f.dz * o + f.dx * l];
  }
  /** 洞窟の中・天坑の穴の中の暗さ（1 が日なた） */
  const darkAt = (f, y) => (f.toCave ? lerp(1, 0.5, smooth(0, 6, f.top - y)) : 1) * (f.dim ?? 1);
  const fallMat = new pc.StandardMaterial();
  fallMat.diffuse = new pc.Color(1, 1, 1);
  fallMat.diffuseVertexColor = true; fallMat.diffuseVertexColorChannel = 'rgb';
  fallMat.emissive = new pc.Color(0.05, 0.055, 0.06);   // 影の中・洞窟の中で真っ黒にならない分だけ（前は 0.45 で、夜に光る板に見えた）
  fallMat.useMetalness = true; fallMat.metalness = 0; fallMat.gloss = 0.45;
  const curtain = curtainTexture(device);
  fallMat.opacityMap = curtain; fallMat.opacityMapChannel = 'a';
  fallMat.opacityVertexColor = true; fallMat.opacityVertexColorChannel = 'a';
  fallMat.blendType = pc.BLEND_NORMAL;
  fallMat.depthWrite = false;
  fallMat.cull = pc.CULLFACE_NONE;
  fallMat.update();
  /**
   * 幕の下の端の高さ：落ちる所の水面（川の水面が淵から下流へ下がっていて、天瀑は形の数の高さより 0.8 m 低い水面に落ちる。
   * 2026-12-20 の 2 回目：前は幕の下の端が水面の上で止まり、泡が水面より上に浮いていた）
   */
  const landY = (f) => {
    if (f.toCave) return f.bottom;
    const o = outAt(f, 1), w = land.waterLevel?.(f.x + f.dx * o, f.z + f.dz * o);
    return w ? Math.min(f.bottom, w.surface) : f.bottom;
  };
  const FALLS2 = FALLS.map((f0) => ({ ...f0, bottom: landY(f0) }));   // 下の端を水面に合わせた滝
  let fallMI = null;
  {
    const fp = [], fn = [], fu = [], fc = [], fi = [];
    for (const f of FALLS2) {
      const drop = f.top - f.bottom;
      const ROWS = Math.max(14, Math.ceil(drop / 1.6));
      const lip = !f.spring;   // 川から落ちる滝：落ち口はつやのある水。湧き出る滝：上の端をぼかす
      for (const L of LAYERS) {
        const base = fp.length / 3;
        for (let r = 0; r <= ROWS; r++) {
          const t = (r / ROWS) ** 2;   // 上ほど細かく（落ち口の丸い曲がり）
          const J = jetAt(f, t), D = depthAt(f, t), hw = halfAt(f, t) * L.wide;
          const glass = lip ? 1 - smooth(0.002, 0.03, t) : 0;                     // 落ち口のつやのある水（縁を越えてすぐ白くなる）
          const fade = (f.spring ? smooth(0, 0.1, t) : 1)                          // 湧き出る所
            * (1 - 0.25 * smooth(0.9, 1, t))                                       // 下の端（水面へ入るまで見せる。しぶきと泡が覆う）
            * (L.side < 0 ? smooth(0.004, 0.05, t) : 1);                           // 手前の白い筋は、縁を越えてから出る
          // 天坑へ落ちる滝：ふちより下は穴の中で暗い。dim：洞窟の中の滝（冥瀑。⑩）は全体を暗く
          const dark = darkAt(f, J.y);
          const rgb = L.rgb.map((c, j) => lerp(c, GLASS[j], glass) * dark);
          const v = fallTime(f.top - J.y) * L.k;
          for (const a of COLS) {
            // 奥の幕は崖の側、手前の幕は外の側。手前は真ん中ほど少し前へ（水の柱の丸み）
            const k = L.side * D * 0.5 - (L.side < 0 ? (1 - a * a) * D * 0.25 : 0);
            const P = jetPoint(f, J, hw * a, k);
            fp.push(P[0], P[1], P[2]);
            fn.push(f.dx, 0, f.dz);
            fu.push((a * hw / 4) * L.u + L.us, v);                                   // 絵 1 枚が横 4 m
            fc.push(rgb[0], rgb[1], rgb[2], L.a * fade * (1 - smooth(0.55, 1, Math.abs(a))));   // 横の端は薄く
          }
        }
        const n = ROWS + 1, C = COLS.length;
        for (let r = 0; r < n - 1; r++) for (let k = 0; k < C - 1; k++) { const a = base + r * C + k; fi.push(a, a + C, a + 1, a + 1, a + C, a + C + 1); }
      }
    }
    tris += fi.length / 3;
    fallMI = new pc.MeshInstance(meshOf(device, fp, fn, fu, fi, fc), fallMat);
    const e = new pc.Entity('waterfall');
    // 影を受ける（2026-12-20 の 2 回目：前は崖に落ちる天渠の影の中でも幕だけが日なたの白さだった）
    e.addComponent('render', { meshInstances: [fallMI], castShadows: false, receiveShadows: true });
    app.root.addChild(e);
  }

  // 滝壺（幕の下の端の前）：しぶき・泡・音の出どころ
  const pools = FALLS2.map((f) => {
    const o = outAt(f, 1) + 0.5;
    return { f, x: f.x + f.dx * o, y: landY(f), z: f.z + f.dz * o };
  });
  /** カメラからいちばん近い滝壺までの距離（透ける物を描く順番。幕 → 泡 → しぶきの順に、手前へ重ねる） */
  const nearPool = (cam) => {
    let best = Infinity;
    for (const p of pools) best = Math.min(best, Math.hypot(cam.x - p.x, cam.y - p.y, cam.z - p.z));
    return best;
  };
  fallMI.calculateSortDistance = (mi, cam) => nearPool(cam) + 1.5;

  // ---- 水の束（2026-12-22）：水の柱の中に散らした細い帯。それぞれ落ちる線を軸にして、カメラの方へ向きを変える（毎フレーム並べ直す）。
  //   どの向きから見ても柱の太さと白い筋が見える（前は 2 枚の板だけで、横や斜めから見ると細い線か、のっぺりした板だった）。
  //   端の束は少し下から始まり細い（水が崖の縁でちぎれる）。束ごとに流れる速さと明るさを変える。5 つの滝で描画命令 1 つ ----
  const STRAND_SCROLL = 1.3;   // 束の絵を流す速さ（update）
  const strandMat = new pc.StandardMaterial();
  strandMat.diffuse = new pc.Color(1, 1, 1);
  strandMat.diffuseVertexColor = true; strandMat.diffuseVertexColorChannel = 'rgb';
  strandMat.emissive = new pc.Color(0.05, 0.055, 0.06);
  strandMat.useMetalness = true; strandMat.metalness = 0; strandMat.gloss = 0.3;
  strandMat.opacityMap = strandTexture(device); strandMat.opacityMapChannel = 'a';
  strandMat.opacityVertexColor = true; strandMat.opacityVertexColorChannel = 'a';
  strandMat.blendType = pc.BLEND_NORMAL;
  strandMat.depthWrite = false;
  strandMat.cull = pc.CULLFACE_NONE;
  strandMat.update();
  const rows = [];   // 束の節：{ x, y, z, tx, ty, tz（落ちる向き）, w（幅の半分）}。頂点は節ごとに 2 つ
  const sp = [], sn = [], su = [], sc = [], si = [];
  {
    const rs = seeded(23);
    for (const f of FALLS2) {
      const drop = f.top - f.bottom;
      const n = f.small ? 7 : f.dim ? 12 : f.toCave ? 16 : 24;
      const R = f.small ? 8 : Math.max(12, Math.min(22, Math.ceil(drop / 2)));
      const wScale = f.small ? 0.45 : Math.min(1.1, f.width / 6.5) * (f.dim ? 0.75 : 1);
      const lip = !f.spring;
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.15 + rs() * 0.7) / n) * 2 - 1;     // 横の場所（-1〜1。並びにむらを付ける）
        const b = (rs() * 2 - 1) * 0.9;                        // 前後の場所（-1 が外側、1 が崖の側）
        const t0 = (f.spring ? 0.05 : 0.004) + 0.2 * Math.abs(a) ** 2.5 + rs() * 0.05;   // 端ほど下から始まる
        const w0 = (0.35 + rs() * 0.45) * wScale * (1 - 0.35 * Math.abs(a) ** 2);
        // k：絵の縦の繰り返し（秒あたり）。束の絵は STRAND_SCROLL で流すので、落ちる速さの 0.8〜1.3 倍で流れる（2026-12-22 の 2 回目：前は流していなかった）
        const k = STRAND_SCROLL / (0.8 + rs() * 0.5), ph = rs() * 3, bright = 0.62 + rs() * 0.34, A = (0.45 + rs() * 0.35) * (f.small ? 0.8 : 1);   // 明るさ・濃さをまちまちに（白一色に見えないように）
        const base = rows.length;
        for (let r = 0; r <= R; r++) {
          const t = t0 + (1 - t0) * (r / R) ** 1.6;
          const J = jetAt(f, t), D = depthAt(f, t), hw = halfAt(f, t);
          const P = jetPoint(f, J, a * hw * 0.92, b * D * 0.5);
          rows.push({ x: P[0], y: P[1], z: P[2], tx: f.dx * J.to, ty: J.ty, tz: f.dz * J.to, w: w0 * (1 + 1.4 * t) });
          const glass = lip ? 1 - smooth(0.002, 0.035, t) : 0;
          const dark = darkAt(f, J.y), c = lerp(bright, 1, smooth(0.65, 1, t)) * dark;   // 下ほど空気を含んで白い
          const al = A * smooth(t0, t0 + 0.07, t) * (1 - 0.3 * smooth(0.92, 1, t)) * (1 - 0.3 * Math.abs(a) ** 3);
          const v = fallTime(f.top - J.y) * k + ph;
          for (const u of [0, 1]) {
            sp.push(P[0], P[1], P[2]); sn.push(0, 1, 0); su.push(u, v);
            sc.push(lerp(c, GLASS[0] * dark, glass), lerp(c, GLASS[1] * dark, glass), lerp(c, GLASS[2] * dark, glass), al);
          }
        }
        for (let r = 0; r < R; r++) { const q = (base + r) * 2; si.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
    }
  }
  const strandPos = new Float32Array(sp);
  const strandMesh = new pc.Mesh(device);
  strandMesh.setPositions(strandPos); strandMesh.setNormals(sn); strandMesh.setUvs(0, su); strandMesh.setColors(sc); strandMesh.setIndices(si);
  strandMesh.update(pc.PRIMITIVE_TRIANGLES);
  const strandMI = new pc.MeshInstance(strandMesh, strandMat);
  strandMI.calculateSortDistance = (m, cam) => nearPool(cam) + 1.2;   // 幕の奥の板より手前、泡より奥
  const strandEnt = new pc.Entity('waterfall-strands');
  strandEnt.addComponent('render', { meshInstances: [strandMI], castShadows: false, receiveShadows: true });
  app.root.addChild(strandEnt);
  {
    // 見える範囲の箱（毎フレーム形を動かすので、描画の部品に渡す。2026-12-20 のしぶきと同じ）
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const q of rows) { const p = [q.x, q.y, q.z]; for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], p[j] - 4); hi[j] = Math.max(hi[j], p[j] + 4); } }
    strandEnt.render.customAabb = new pc.BoundingBox(new pc.Vec3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), new pc.Vec3((hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2));
  }
  tris += si.length / 3;
  let lastCam = null;
  /** 束をカメラへ向ける（カメラがほとんど動いていなければ、前のまま） */
  function updateStrands(cp) {
    if (lastCam && Math.abs(cp.x - lastCam[0]) + Math.abs(cp.y - lastCam[1]) + Math.abs(cp.z - lastCam[2]) < 0.02) return;
    lastCam = [cp.x, cp.y, cp.z];
    for (let i = 0; i < rows.length; i++) {
      const q = rows[i];
      const vx = q.x - cp.x, vy = q.y - cp.y, vz = q.z - cp.z;
      // 横の向き＝落ちる向き × 見る向き（落ちる線を軸にしてカメラへ向く）
      let rx = q.ty * vz - q.tz * vy, ry = q.tz * vx - q.tx * vz, rz = q.tx * vy - q.ty * vx;
      const rl = Math.hypot(rx, ry, rz);
      if (rl < 1e-6) { rx = 1; ry = 0; rz = 0; } else { rx /= rl; ry /= rl; rz /= rl; }
      const o = i * 6, w = q.w;
      strandPos[o] = q.x - rx * w; strandPos[o + 1] = q.y - ry * w; strandPos[o + 2] = q.z - rz * w;
      strandPos[o + 3] = q.x + rx * w; strandPos[o + 4] = q.y + ry * w; strandPos[o + 5] = q.z + rz * w;
    }
    strandMesh.setPositions(strandPos);
    strandMesh.update(pc.PRIMITIVE_TRIANGLES, false);
  }

  // ---- 滝壺の泡（2026-12-20 に作り直した）：丸い形に巻いた泡の絵を、回る向き（横）と外へ（縦）ずらす。4 つの滝で 1 つの形 ----
  const foamMat = new pc.StandardMaterial();
  foamMat.diffuse = new pc.Color(0.9, 0.93, 0.95);
  foamMat.emissive = new pc.Color(0.07, 0.075, 0.08);   // 崖の影の中でも、暗い水より白く見える分だけ（2026-12-22）
  foamMat.opacityMap = foamTexture(device); foamMat.opacityMapChannel = 'a';
  foamMat.opacityVertexColor = true; foamMat.opacityVertexColorChannel = 'a';
  foamMat.diffuseVertexColor = true; foamMat.emissiveVertexColor = true;   // 頂点の色で、洞窟の滝の泡を暗くする
  foamMat.blendType = pc.BLEND_NORMAL;
  foamMat.depthWrite = false;
  foamMat.update();
  {
    const fp = [], fn = [], fu = [], fc = [], fi = [], SEG = 24, RINGS = [0, 0.18, 0.42, 0.7, 1], ALPHA = [0.95, 0.9, 0.72, 0.35, 0];
    for (const p of pools) {
      const f = p.f, Rf = f.small ? 2 : f.toCave ? f.width * 0.8 : f.width * 1.05, base = fp.length / 3;
      // 向きごとの半径のでこぼこ（2026-12-22：丸くそろった泡は、床に当たった光の輪に見えた）。下流の向きへ長く流れる
      const wob = (ang) => 1 + 0.22 * Math.sin(ang * 3 + p.x) + 0.12 * Math.sin(ang * 7 + p.z) + 0.35 * Math.max(0, Math.cos(ang - Math.atan2(f.dz, f.dx)));
      for (let j = 0; j < RINGS.length; j++) for (let k = 0; k <= SEG; k++) {
        const a = (k / SEG) * Math.PI * 2, r = Rf * RINGS[j] * (j ? wob(a) : 1);
        fp.push(p.x + Math.cos(a) * r, p.y + 0.04, p.z + Math.sin(a) * r);
        // 洞窟の中の滝は、泡を暗く薄く（2026-12-22：明るさが決まった光る板になり、床に落ちた光の楕円に見えた）
        const d = f.toCave ? 0.5 * (f.dim ?? 1) : f.dim ?? 1, al = ALPHA[j] * (f.toCave ? 0.7 : 1);
        fn.push(0, 1, 0); fu.push((k / SEG) * 3, (RINGS[j] * Rf) / 2.2); fc.push(d, d, d, al);
      }
      for (let j = 0; j < RINGS.length - 1; j++) for (let k = 0; k < SEG; k++) {
        const a = base + j * (SEG + 1) + k, b = a + 1, c = a + SEG + 1, d = c + 1;
        fi.push(a, c, b, b, c, d);
      }
    }
    tris += fi.length / 3;
    const mi = new pc.MeshInstance(meshOf(device, fp, fn, fu, fi, fc), foamMat);
    mi.calculateSortDistance = (m, cam) => nearPool(cam) + 0.8;
    const e = new pc.Entity('waterfall-foam');
    e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: true });
    app.root.addChild(e);
  }

  // ---- しぶき（2026-12-20）：滝壺から湧いて、昇りながら広がって消える霧の玉。カメラを向く板を毎フレーム並べ直す ----
  const mistMat = new pc.StandardMaterial();
  mistMat.diffuse = new pc.Color(0.92, 0.95, 0.97);
  mistMat.diffuseVertexColor = true; mistMat.diffuseVertexColorChannel = 'rgb';   // 頂点の色で暗くする（天坑の穴の中）
  mistMat.emissive = new pc.Color(0.04, 0.045, 0.05);
  mistMat.opacityMap = puffTexture(device); mistMat.opacityMapChannel = 'a';
  mistMat.opacityVertexColor = true; mistMat.opacityVertexColorChannel = 'a';
  mistMat.blendType = pc.BLEND_NORMAL;
  mistMat.depthWrite = false;
  mistMat.cull = pc.CULLFACE_NONE;
  mistMat.update();
  // しぶきの粒（2026-12-22 に作り直した。前は滝壺に大きな玉が少しだけで、光る玉に見えた）：
  //   cloud：滝壺から湧いて昇りながら広がる霧（小さめ・薄め・数を多く。幅いっぱいと下流へ）
  //   veil ：落ちる水の下の 4 割のまわりに巻く霧（横や斜めから見ても、柱のまわりに霧がまとわる）
  //   drop ：落ちた所から上と外へ跳ねて落ちる水しぶき（絵の右半分）
  const puffs = [];
  {
    const rp = seeded(17);
    for (const p of pools) {
      const f = p.f, drop = f.top - f.bottom;
      // 大きさ S と昇る高さ Hr は、落ちる高さに合わせる（2026-12-22 の 2 回目。利用者の指示「水しぶきも小さいので高さを考慮して調整」。
      //   前は 42 m の滝でも S 1・昇るのは 2〜5 m で、高い滝の下の霧には小さすぎた。今は中瀑で S 1.85・昇るのは 7〜13 m）
      const S = f.small ? 0.35 : Math.min(2.4, Math.max(0.6, 0.45 + drop / 30)) * Math.min(1.1, Math.max(0.6, f.width / 6.5));
      const Hr = f.small ? 1.6 : Math.min(16, Math.max(2.5, drop * 0.32));
      const lum = (f.toCave ? 0.55 : 1) * (f.dim ?? 1) ** 1.5;   // 天坑の穴の中は暗い。洞窟の中の滝（dim）はもっと暗い
      const amax = f.small ? 0.32 : f.dim ? 0.45 : S > 1.5 ? 0.52 : 0.62;   // 大きい霧は少し薄く（重なって白い塊にならないように）
      const hw = halfAt(f, 1);
      const big = !f.small && !f.toCave && drop > 25;
      const nC = f.small ? 6 : f.toCave ? 16 : big ? 40 : 24, nV = f.small ? 0 : f.toCave ? 8 : big ? 18 : 12, nD = f.small ? 4 : f.toCave ? 10 : big ? 24 : 14;
      const vk = Math.min(1.6, Math.max(0.8, Math.sqrt(drop / 20)));   // 水しぶきの跳ねる速さ（高い滝ほど強く跳ねる）
      for (let i = 0; i < nC; i++) puffs.push({ kind: 'cloud', p, S, Hr, amax, lum, ph: i / nC + rp() * 0.2, life: 3.5 + rp() * 3, lat: (rp() - 0.5) * 2, fwd: rp(), rise: 0.5 + rp() * 0.5, hw });
      for (let i = 0; i < nV; i++) puffs.push({ kind: 'veil', p, S, amax: amax * 0.7, lum, ph: i / nV + rp() * 0.15, life: 2.6 + rp() * 1.8, lat: (rp() - 0.5) * 2, t0: 0.55 + rp() * 0.35, side: rp() < 0.5 ? -1 : 1 });
      for (let i = 0; i < nD; i++) {
        const ang = rp() * Math.PI * 2;
        puffs.push({ kind: 'drop', p, S, amax: f.small ? 0.4 : f.dim ? 0.5 : 0.7, lum, ph: i / nD + rp() * 0.1, life: 0.9 + rp() * 0.7, lat: (rp() - 0.5) * 2 * hw * 0.8,
          vx: Math.cos(ang) * (1 + rp() * 2.2) * vk, vz: Math.abs(Math.sin(ang)) * (1 + rp() * 2.5) * vk, vy: ((f.small ? 2 : 4) + rp() * (f.small ? 1.5 : 3.5)) * vk });
      }
    }
  }
  const NP = puffs.length;
  const mp = new Float32Array(NP * 12), mc = new Float32Array(NP * 16), mn = [], mu = [], mIdx = [];
  for (let i = 0; i < NP; i++) {
    mn.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);   // 上向き：空と日の光で明るさが決まる（夜は暗い）
    const u0 = puffs[i].kind === 'drop' ? 0.5 : 0, u1 = u0 + 0.5;   // 絵の左半分が霧、右半分が水しぶき
    mu.push(u0, 0, u1, 0, u1, 1, u0, 1);
    const b = i * 4;
    mIdx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const mistMesh = new pc.Mesh(device);
  mistMesh.setPositions(mp); mistMesh.setNormals(mn); mistMesh.setUvs(0, mu); mistMesh.setColors(mc); mistMesh.setIndices(mIdx);
  mistMesh.update(pc.PRIMITIVE_TRIANGLES);
  const mistMI = new pc.MeshInstance(mistMesh, mistMat);
  mistMI.calculateSortDistance = (m, cam) => nearPool(cam);
  const mistEnt = new pc.Entity('waterfall-mist');
  // 影を受ける（2026-12-20 の 2 回目：森の陰・洞窟の中で、日なたの白さのしぶきが光る玉に見えた）
  mistEnt.addComponent('render', { meshInstances: [mistMI], castShadows: false, receiveShadows: true });
  app.root.addChild(mistEnt);
  // 見える範囲の箱：滝壺のまわりと、落ちる水の下の半分。描画の部品（render）に渡す（形に直接渡すと、部品が付ける時に消える。
  // 2026-12-20 の 2 回目：消えていて、箱が世界の原点の点のままになり、しぶきが画面の外と見なされて描かれなかった）
  {
    const box = new pc.BoundingBox();
    pools.forEach((p, i) => {
      const f = p.f, J = jetAt(f, 0.5), mid = jetPoint(f, J, 0, 0);
      const b = new pc.BoundingBox(new pc.Vec3((p.x + mid[0]) / 2, (p.y + mid[1]) / 2 + 3, (p.z + mid[2]) / 2),
        new pc.Vec3(Math.abs(p.x - mid[0]) / 2 + 26, Math.abs(p.y - mid[1]) / 2 + 16, Math.abs(p.z - mid[2]) / 2 + 26));   // 2026-12-22 の 2 回目：しぶきを大きくした分だけ広げた
      if (i) box.add(b); else box.copy(b);
    });
    mistEnt.render.customAabb = box;
  }
  tris += NP * 2;
  const MIST_FAR = 320;   // これより遠い滝壺のしぶきは動かさない（見えても小さい）
  function updateMist(time, cam) {
    const cp = cam.getPosition();
    updateStrands(cp);
    if (nearPool(cp) > MIST_FAR) { mistEnt.enabled = false; return; }
    mistEnt.enabled = true;
    const Rv = cam.right, Uv = cam.up;
    for (let i = 0; i < NP; i++) {
      const q = puffs[i], p = q.p, f = p.f;
      const age = (time / q.life + q.ph) % 1;
      let x, y, z, sz, a;
      if (q.kind === 'cloud') {
        const fwd = -0.6 + q.fwd * 2.2 * q.S + age * 3.6 * q.S;
        const lat = q.lat * q.hw * (0.85 + age * (0.6 + 0.3 * q.S));
        x = p.x + f.dx * fwd - f.dz * lat; z = p.z + f.dz * fwd + f.dx * lat;
        y = p.y + 0.15 * q.S + age ** 0.8 * q.rise * q.Hr;   // 湧いてすぐは速く昇り、だんだんゆっくり
        sz = q.S * (1.0 + age * 2.8);
        a = q.amax * (1 - age) ** 1.1 * smooth(0, 0.12, age);   // 水面で湧いた所がいちばん濃い（2026-12-22）
      } else if (q.kind === 'veil') {
        // 落ちる水のまわり：柱の外側へ離れながら、少しずつ下りて広がる
        const t = Math.min(1, q.t0 + age * 0.25), J = jetAt(f, t), D = depthAt(f, t);
        const P = jetPoint(f, J, q.lat * halfAt(f, t) * 0.9, q.side * (D * 0.5 + 0.4 + age * 1.6 * q.S));
        x = P[0]; y = P[1]; z = P[2];
        sz = q.S * (1.0 + age * 2.0);
        a = q.amax * Math.sin(Math.PI * age) ** 1.5;
      } else {
        // 水しぶき：落ちた所から放物線で跳ねる
        const s = age * q.life;
        x = p.x + f.dx * (q.vz * s - 0.5) - f.dz * (q.lat + q.vx * s * 0.6); z = p.z + f.dz * (q.vz * s - 0.5) + f.dx * (q.lat + q.vx * s * 0.6);
        y = p.y + 0.2 + q.vy * s - 4.9 * s * s;
        if (y < p.y) y = p.y;
        sz = q.S * (0.9 + age * 1.1);
        a = q.amax * (1 - age) ** 1.4 * smooth(0, 0.08, age);
      }
      const o = i * 12;
      const rx = Rv.x * sz, ry = Rv.y * sz, rz = Rv.z * sz, ux = Uv.x * sz, uy = Uv.y * sz, uz = Uv.z * sz;
      mp[o] = x - rx - ux; mp[o + 1] = y - ry - uy; mp[o + 2] = z - rz - uz;
      mp[o + 3] = x + rx - ux; mp[o + 4] = y + ry - uy; mp[o + 5] = z + rz - uz;
      mp[o + 6] = x + rx + ux; mp[o + 7] = y + ry + uy; mp[o + 8] = z + rz + uz;
      mp[o + 9] = x - rx + ux; mp[o + 10] = y - ry + uy; mp[o + 11] = z - rz + uz;
      for (let k = 0; k < 4; k++) { const c = i * 16 + k * 4; mc[c] = q.lum; mc[c + 1] = q.lum; mc[c + 2] = q.lum; mc[c + 3] = a; }
    }
    mistMesh.setPositions(mp); mistMesh.setColors(mc);
    mistMesh.update(pc.PRIMITIVE_TRIANGLES, false);
  }
  sceneBudget.triangles += tris;

  // 滝の音の出どころ（audio/ambience.js）：滝壺の少し上。loud：大きさ・reach：届く遠さ（m）
  const SOUND = { mid: [1, 140], sky: [1, 170], sink: [0.8, 90], spring: [0.3, 40], deep: [0.75, 50] };   // deep：冥瀑（洞窟の中。⑩）
  let t = 0;
  return {
    /** 滝の位置（いちばん大きい中瀑。前の版の音の出どころ） */
    fall: { x: pools[0].x, y: (FALLS[0].top + FALLS[0].bottom) / 2, z: pools[0].z },
    /** 滝の音の出どころ { id, x, y, z, loud, reach, below } */
    falls: pools.map((p) => ({ id: p.f.id, x: p.x, y: p.y + Math.min(8, (p.f.top - p.f.bottom) * 0.25), z: p.z, loud: (SOUND[p.f.id] || [0.5, 60])[0], reach: (SOUND[p.f.id] || [0.5, 60])[1],
      below: p.f.id === 'deep' ? p.f.top : null })),   // below：地下だけの滝（冥瀑）。この高さより上（地上）では聞こえない
    /** 毎フレーム：さざ波と滝の筋を流し、しぶきを動かす。camera：カメラの物（しぶきの板をカメラへ向ける。無ければ動かさない） */
    update(dt, camera = null) {
      t += dt;
      mat.normalMapOffset.set(0, -t * 0.16);
      mat.normalDetailMapOffset.set(t * 0.02, -t * 0.26);
      mat.update();
      lakeMat.normalMapOffset.set(t * 0.025, -t * 0.018);   // 湖もほとんど流れない（風で漂う）
      lakeMat.normalDetailMapOffset.set(-t * 0.015, t * 0.03);
      lakeMat.update();
      pondMat.normalMapOffset.set(t * 0.03, t * 0.02);   // 池はほとんど流れない
      pondMat.normalDetailMapOffset.set(-t * 0.02, t * 0.03);
      pondMat.emissiveMapOffset.set(t * 0.012, -t * 0.009);
      pondMat.update();
      caveRiverMat.normalMapOffset.set(0, -t * 0.16);
      caveRiverMat.normalDetailMapOffset.set(t * 0.02, -t * 0.26);
      caveRiverMat.emissiveMapOffset.set(0, -t * 0.2);
      caveRiverMat.update();
      fallMat.opacityMapOffset.set(0, -t * SCROLL);
      fallMat.update();
      strandMat.opacityMapOffset.set(0, -t * STRAND_SCROLL);   // 水の束も流す（2026-12-22 の 2 回目：前は止まっていて、滝が止まって見えた）
      strandMat.update();
      foamMat.opacityMapOffset.set(t * 0.02, -t * 0.22);   // 回りながら外へ
      foamMat.update();
      if (camera) updateMist(t, camera);
    },
    triangles: tris,
    /** 天坑の下の池の水面の材質（world/cave.js） */
    pondMaterial: pondMat,
    /** 地下の川の水面の材質（world/cave.js。uv の縦が流れの向き） */
    caveRiverMaterial: caveRiverMat,
    /** 湖の水面の材質（頂点の色で、岸の浅い所が透ける。垂冰窟の底の池も使う＝world/spire.js） */
    lakeMaterial: lakeMat,
  };
}
