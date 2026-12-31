// 英雄ごとの必殺技の見た目（2 回目。2026-11-25。みんなの画面に出る。game/ult-moves.js の知らせで出す）。共通の光・輪・粒は render/ult-fx.js（fx）を使う
//   楯劍騎士「大海嘯」：足もとから渦を巻いて昇る水の竜巻（2 枚の筒が逆に回る）→ あふれ出す水の壁（外へ広がる波の輪）としぶき → 水の衣（体に巻く細い渦）。
//     弾いた矢・奇跡はしぶき
//   劍騎士「雷霆一閃」：閃光 → 稲妻の姿（体の形に走る稲妻と光の芯）・走った跡の稲妻・道の残像 → 貫いた所の火花 → 踏み込みの斬撃の光の筋 → 空からの落雷。
//     雷の衣：体のまわりでぱちぱち。回避・疾驅の間は稲妻の姿。自分への落雷
//   弓兵「颶風一矢」：大弓に巻く風（体のまわりの螺旋の筋と、弓へ吸い込まれる風の粒）→ 放つ閃光 → 嵐の大矢（光の芯・3 本の螺旋の風・後ろへ散る風の粒）→
//     家の壁を破る所の木と漆喰の破片（world/arrow-holes.js の 'wallHole'）
//   長柄騎士「千岩槍獄」（2026-11-26）：突き立てた所から地が割れる（琥珀に光る割れ目）→ 岩の槍（五角の錐）が輪になって次々に突き上がる・岩の破片と砂煙 →
//     閉じ込めた敵のまわりに岩の檻 → 最後に大きな岩の槍。岩の鎧：足もとから琥珀の粒が昇る
//   打擊騎士「紅蓮崩天」：足もとから炎の柱（2 枚の筒が逆に回る）が昇り、跳び上がる体を包む・火の粉の尾 → 叩きつけると、まわりへ走る溶けた割れ目と
//     噴き上がる炎（地面の火は game/combat.js の地面の火）。紅蓮の衣：体から火の粉。一撃ごとに炎が爆ぜる
//   祓魔僧「天門開闢」：昇る光の粒 → 頭上の光の門（金の二重の輪と回る光の筋）→ 門から降る光の槍（落ちた所に光の輪）→ 門から太い光の柱。
//     光輪：頭の上の金の輪・時々光の粒。返した光は、攻めた人へ走る光の筋
//   状態異常（③-1。2026-11-27）：濡＝しずくが落ちる・重＝足もとの砂ぼこり・崩＝体のまわりの風の筋・眩＝頭の光。発動した時はその色の弾け。
//   纏（属性強化）：武器に沿って属性の粒（水のしぶき・火花・礫・火の粉・風・光）。当てると相手のところで弾ける。組み合わせ（感電・煽火・盲撃）にも弾け
//   操（③-2。2026-11-28。game/controls.js の 'ctrlFx'）：水鞭＝剣の先から伸びてなぎ払う水の鞭としずく・雷步＝稲妻の姿（必殺技と同じ）と道の残像・
//     岩壁＝並んで突き上がる岩の槍の壁（崩れる・時間で沈む）・爆炎＝溶けた割れ目と噴き上がる炎・旋風＝体のまわりの風の筒と渦の筋と木の葉。そらした矢は風の弾け
//   描画命令：線（稲妻・筋・割れ目・門）1・破片 1・岩の槍 1（どれも出ている間だけ）、水の筒・波・炎の筒・風の筒は 1 つずつ（出ている間だけ）。粒と光の玉は render/ult-fx.js
import * as pc from 'playcanvas';
import { canvasTexture, addMat, quads, billboard } from './hall-fire.js';
import { ELEMENT_KINDS, ULT_SPECS, WEAPONS, ULTIMATES } from '../game/data.js';
import { ARTS } from '../game/kits.js';
import { createWeaponModel } from './weapons.js';

const LINES = 640, DEBRIS = 160, SPIKES = 240;   // 岩の槍は岩壁（操）の分も足した。線は紫電劍聖の雷籠・雷獄の柵の分も足した（2026-12-29）。岩城・大地割の分で 96 → 240（2026-12-30）
const rnd = Math.random;
const ULTIMATE_EL = Object.fromEntries(Object.entries(ULTIMATES).map(([k, u]) => [k, u.element]));   // 英雄 → 属性
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** 線の板の絵（横に柔らかく、真ん中が明るい。加算） */
const lineTex = (device) => canvasTexture(device, 64, (g, S) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  const gr = g.createLinearGradient(0, 0, S, 0);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.3, 'rgba(120,120,120,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)');
  gr.addColorStop(0.7, 'rgba(120,120,120,1)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
});
/** 水の筋（透き通った所は透明。白と水色の細い流れ） */
const waterTex = (device) => canvasTexture(device, 128, (g, S) => {
  g.clearRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * S, w = 2 + Math.random() * 6, y = Math.random() * S, h = S * (0.3 + Math.random() * 0.6), k = 0.25 + Math.random() * 0.6;
    const gr = g.createLinearGradient(0, y, 0, y + h);
    const c = Math.random() < 0.5 ? '255,255,255' : '170,225,255';
    gr.addColorStop(0, `rgba(${c},0)`); gr.addColorStop(0.5, `rgba(${c},${k})`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr;
    for (const dy of [0, -S]) for (const dx of [0, -S]) g.fillRect(x + dx, y + dy, w, h);
  }
});
/** 破片の粒（丸い、縁が柔らかい。ふつうの重ね方） */
const chipTex = (device) => canvasTexture(device, 32, (g, S) => {
  g.clearRect(0, 0, S, S);
  const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.6, 'rgba(255,255,255,0.9)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, S, S);
});

/** 筒（高さ 1。半径は高さで変わる rOf(v)）。筋は斜めに貼る（渦）。上下の端は透ける（頂点の a） */
function twisterMesh(device, rOf, N = 36, NY = 10, twist = 1.2) {
  const pos = [], uv = [], col = [], idx = [];
  for (let j = 0; j <= NY; j++) {
    const v = j / NY, r = rOf(v), a = Math.min(1, v / 0.12) * Math.min(1, (1 - v) / 0.3);
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2;
      pos.push(Math.cos(t) * r, v, Math.sin(t) * r); uv.push(i / N * 3 + v * twist, v * 1.5); col.push(1, 1, 1, a);
    }
  }
  for (let j = 0; j < NY; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + N + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const m = new pc.Mesh(device);
  m.setPositions(pos); m.setUvs(0, uv); m.setColors(col); m.setIndices(idx);
  m.update(pc.PRIMITIVE_TRIANGLES);
  return m;
}
/** 波の壁（半径 1 の輪。内の縁から高く盛り上がって外へ崩れる。高さ 1） */
function waveMesh(device) {
  const N = 72, R = [0.6, 0.7, 0.8, 0.88, 0.94, 1.0], H = [0.0, 0.45, 0.85, 1.0, 0.75, 0.0], A = [0, 0.55, 0.85, 0.95, 0.7, 0];
  const pos = [], uv = [], col = [], idx = [];
  for (let j = 0; j < R.length; j++) {
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2, wob = 1 + Math.sin(t * 7) * 0.02;
      pos.push(Math.cos(t) * R[j] * wob, H[j], Math.sin(t) * R[j] * wob); uv.push(i / N * 8, j / (R.length - 1)); col.push(1, 1, 1, A[j]);
    }
  }
  for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + N + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const m = new pc.Mesh(device);
  m.setPositions(pos); m.setUvs(0, uv); m.setColors(col); m.setIndices(idx);
  m.update(pc.PRIMITIVE_TRIANGLES);
  return m;
}

/**
 * 円盤（半径 1。蒼溟聖騎の特殊・特式。2026-12-29）。vertical：縦（XY の面。水鏡）、ちがえば横（XZ の面。水たまり）。
 * 縁が少し濃く、外の端は透ける（頂点の a）。筋の絵は外へ流れる向き（v が半径）
 */
function discMesh(device, vertical) {
  const N = 40, R = [0, 0.4, 0.72, 0.9, 1.0], A = [0.5, 0.55, 0.72, 0.95, 0];
  const pos = [], uv = [], col = [], idx = [];
  for (let j = 0; j < R.length; j++) {
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2, c = Math.cos(t) * R[j], s = Math.sin(t) * R[j];
      if (vertical) pos.push(c, s, 0); else pos.push(c, 0, s);
      uv.push(i / N * 4, R[j] * 1.5); col.push(1, 1, 1, A[j]);
    }
  }
  for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + N + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const m = new pc.Mesh(device);
  m.setPositions(pos); m.setUvs(0, uv); m.setColors(col); m.setIndices(idx);
  m.update(pc.PRIMITIVE_TRIANGLES);
  return m;
}
/** 球（半径 1。天水鏡）。筋は斜めに貼る */
function sphereMesh(device) {
  const NU = 28, NV = 14, pos = [], uv = [], col = [], idx = [];
  for (let j = 0; j <= NV; j++) {
    const v = j / NV, th = v * Math.PI, y = Math.cos(th), r = Math.sin(th);
    for (let i = 0; i <= NU; i++) {
      const t = (i / NU) * Math.PI * 2;
      pos.push(Math.cos(t) * r, y, Math.sin(t) * r); uv.push(i / NU * 4 + v * 1.2, v * 2); col.push(1, 1, 1, 0.75 + 0.25 * r);
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * (NU + 1) + i, b = a + NU + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const m = new pc.Mesh(device);
  m.setPositions(pos); m.setUvs(0, uv); m.setColors(col); m.setIndices(idx);
  m.update(pc.PRIMITIVE_TRIANGLES);
  return m;
}
/**
 * 波頭（大海流）：横 x −1〜1・高さ 1・前は −z。後ろはゆるく上り、頂から前へ巻いて落ちる（前の面は少しえぐれる）。両端は低く透ける
 */
function crestMesh(device) {
  const N = 24, P = [[1.0, 0, 0], [0.6, 0.35, 0.55], [0.2, 0.75, 0.85], [-0.15, 1.0, 0.95], [-0.38, 0.96, 0.9], [-0.55, 0.72, 0.75], [-0.6, 0.38, 0.55], [-0.52, 0, 0]];
  const pos = [], uv = [], col = [], idx = [];
  for (let j = 0; j < P.length; j++) {
    const [z, y, a] = P[j];
    for (let i = 0; i <= N; i++) {
      const x = -1 + (2 * i) / N, e = 1 - Math.pow(Math.abs(x), 4);
      pos.push(x, y * (0.45 + 0.55 * e), z); uv.push(i / N * 3, j / (P.length - 1) * 1.5); col.push(1, 1, 1, a * Math.min(1, e * 1.6));
    }
  }
  for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + N + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const m = new pc.Mesh(device);
  m.setPositions(pos); m.setUvs(0, uv); m.setColors(col); m.setIndices(idx);
  m.update(pc.PRIMITIVE_TRIANGLES);
  return m;
}

/**
 * @param {pc.AppBase} app
 * @param {{ combat, fighters, views: Map, camera: pc.Entity, fx: object, me?: object, firstPerson?: () => boolean }} o fx：render/ult-fx.js
 */
export function createUltHeroFx(app, { combat, fighters, views, camera, fx, me = null, firstPerson = () => false, dust = null, flare = null }) {
  const device = app.graphicsDevice;
  const yOf = (f) => f.y ?? 0;
  const right = new pc.Vec3(), up = new pc.Vec3(), tmp = new pc.Vec3();
  let time = 0;

  // ---- 線（稲妻・斬撃の筋・嵐の矢の芯と螺旋。全部で 1 つの形） ----
  const lq = quads(device, LINES);
  const lineMi = new pc.MeshInstance(lq.mesh, addMat(lineTex(device), [1, 1, 1], 2.0, true));
  lineMi.cull = false;
  const lineE = new pc.Entity('ult-lines');
  lineE.addComponent('render', { meshInstances: [lineMi], castShadows: false, receiveShadows: false });
  lineE.enabled = false;
  app.root.addChild(lineE);
  let lineUsed = 0;
  /** カメラの方を向いた線の板（p → q。幅 w） */
  function segment(px, py, pz, qx, qy, qz, w, r, g, b) {
    if (lineUsed >= LINES) return;
    const i = lineUsed++, o = i * 12, P = lq.pos;
    const cp = camera.getPosition();
    const dx = qx - px, dy = qy - py, dz = qz - pz;
    const mx = (px + qx) / 2 - cp.x, my = (py + qy) / 2 - cp.y, mz = (pz + qz) / 2 - cp.z;
    let sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx;
    const sl = Math.hypot(sx, sy, sz) || 1, h = w / 2;
    sx = (sx / sl) * h; sy = (sy / sl) * h; sz = (sz / sl) * h;
    P[o] = px - sx; P[o + 1] = py - sy; P[o + 2] = pz - sz;
    P[o + 3] = px + sx; P[o + 4] = py + sy; P[o + 5] = pz + sz;
    P[o + 6] = qx + sx; P[o + 7] = qy + sy; P[o + 8] = qz + sz;
    P[o + 9] = qx - sx; P[o + 10] = qy - sy; P[o + 11] = qz - sz;
    for (let v = 0; v < 4; v++) { const c = (i * 4 + v) * 4; lq.col[c] = r; lq.col[c + 1] = g; lq.col[c + 2] = b; lq.col[c + 3] = 1; }
  }
  /** 稲妻：p → q を n に折った線。jag：横へずれる大きさ */
  function bolt(px, py, pz, qx, qy, qz, n, jag, w, r, g, b) {
    let ax = px, ay = py, az = pz;
    for (let k = 1; k <= n; k++) {
      const u = k / n, e = k === n ? 0 : jag * (1 - Math.abs(u - 0.5));
      const bx = px + (qx - px) * u + (rnd() - 0.5) * 2 * e, by = py + (qy - py) * u + (rnd() - 0.5) * 2 * e, bz = pz + (qz - pz) * u + (rnd() - 0.5) * 2 * e;
      segment(ax, ay, az, bx, by, bz, w, r, g, b);
      ax = bx; ay = by; az = bz;
    }
  }

  // ---- 破片（家の壁を破った所。木と漆喰。ふつうの重ね方で 1 つの形） ----
  const dq = quads(device, DEBRIS);
  const chipMat = new pc.StandardMaterial();
  chipMat.useLighting = false; chipMat.diffuse = new pc.Color(0, 0, 0); chipMat.emissive = new pc.Color(1, 1, 1); chipMat.emissiveVertexColor = true;
  chipMat.opacityMap = chipTex(device); chipMat.opacityMapChannel = 'a'; chipMat.blendType = pc.BLEND_NORMAL; chipMat.depthWrite = false; chipMat.cull = pc.CULLFACE_NONE;
  chipMat.update();
  const chipMi = new pc.MeshInstance(dq.mesh, chipMat);
  chipMi.cull = false;
  const chipE = new pc.Entity('ult-debris');
  chipE.addComponent('render', { meshInstances: [chipMi], castShadows: false, receiveShadows: false });
  chipE.enabled = false;
  app.root.addChild(chipE);
  const chips = Array.from({ length: DEBRIS }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0.05, c: [1, 1, 1], floor: 0 }));
  let chipCursor = 0;
  function chip(x, y, z, vx, vy, vz, life, s, c, floor) {
    const it = chips[chipCursor]; chipCursor = (chipCursor + 1) % DEBRIS;
    Object.assign(it, { x, y, z, vx, vy, vz, life, max: life, s, c, floor });
  }

  // ---- 水（大海嘯） ----
  const wTex = waterTex(device);
  wTex.addressU = pc.ADDRESS_REPEAT; wTex.addressV = pc.ADDRESS_REPEAT;
  const waterMat = (color, opacity) => {
    const m = new pc.StandardMaterial();
    m.useLighting = false; m.useSkybox = false; m.useFog = false;
    m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(...color); m.emissiveMap = wTex; m.emissiveIntensity = 1.2;
    m.opacityMap = wTex; m.opacityMapChannel = 'a'; m.opacityVertexColor = true; m.opacityVertexColorChannel = 'a'; m.opacity = opacity;
    m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.cull = pc.CULLFACE_NONE;
    m.update();
    return m;
  };
  const tornadoMesh = twisterMesh(device, (v) => 0.5 + 1.0 * Math.pow(v, 1.4), 40, 12, 1.4);
  const veilMesh = twisterMesh(device, (v) => 0.62 + 0.12 * Math.sin(v * Math.PI), 32, 6, 2.0);
  const wMesh = waveMesh(device);
  const makeEnt = (mesh, mat, name) => {
    const e = new pc.Entity(name);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, mat)], castShadows: false, receiveShadows: false });
    e.enabled = false;
    app.root.addChild(e);
    return { e, mat, busy: false };
  };
  const tornados = Array.from({ length: 2 }, () => ({ a: makeEnt(tornadoMesh, waterMat([0.6, 0.88, 1.0], 0.9), 'ult-tornado-a'),
    b: makeEnt(tornadoMesh, waterMat([0.85, 0.96, 1.0], 0.75), 'ult-tornado-b'), busy: false }));
  const waves = Array.from({ length: 2 }, () => makeEnt(wMesh, waterMat([0.62, 0.88, 1.0], 0.95), 'ult-wave'));
  const veils = Array.from({ length: 3 }, () => makeEnt(veilMesh, waterMat([0.7, 0.92, 1.0], 0.5), 'ult-veil'));
  const active = [];   // { kind: 'tornado'|'wave', ... }
  const veilOf = new Map();

  // ---- 岩の槍（千岩槍獄）：地面から突き上がる五角の錐。全部で 1 つの形（光を受ける） ----
  const SV = SPIKES * 15;
  const spikePos = new Float32Array(SV * 3), spikeNor = new Float32Array(SV * 3), spikeCol = new Float32Array(SV * 4);
  const spikeMesh = new pc.Mesh(device);
  spikeMesh.setPositions(spikePos); spikeMesh.setNormals(spikeNor); spikeMesh.setColors(spikeCol);
  spikeMesh.setIndices(Array.from({ length: SV }, (_, i) => i));
  spikeMesh.update(pc.PRIMITIVE_TRIANGLES);
  const rockMat = new pc.StandardMaterial();
  // 岩の色は材質で決める（頂点の色だけでは効かず、昼の光で白く氷のように見えた）。頂点の色は明るさの揺らぎだけ
  // 0.36・0.31・0.26 では日の当たらない側が黒く見えた（2026-12-30。面の光の向きも上へ寄せた）
  rockMat.diffuse = new pc.Color(0.38, 0.32, 0.26); rockMat.diffuseVertexColor = true; rockMat.useMetalness = true; rockMat.metalness = 0; rockMat.gloss = 0.12;
  rockMat.update();
  const spikeMi = new pc.MeshInstance(spikeMesh, rockMat);
  spikeMi.cull = false;
  const spikeE = new pc.Entity('ult-rock-spikes');
  spikeE.addComponent('render', { meshInstances: [spikeMi], castShadows: false, receiveShadows: true });
  spikeE.enabled = false;
  app.root.addChild(spikeE);
  const spikes = [];   // { x, y, z, r, h, tx, tz, b: [5], a0, t, life, rise, sink, shade }
  /** 岩の槍を 1 本出す（delay 秒後に突き上がる。tilt：傾き（外向き＋）、dir：傾ける向き（ラジアン）） */
  function spike(x, y, z, r, h, tilt, dir, life, delay = 0) {
    if (spikes.length >= SPIKES) spikes.shift();
    const K = { x, y, z, r, h, tx: Math.cos(dir) * tilt, tz: Math.sin(dir) * tilt, b: Array.from({ length: 5 }, () => 0.78 + rnd() * 0.4),
      a0: rnd() * Math.PI, t: -delay, life, rise: 0.11, sink: 0.45, shade: 0.75 + rnd() * 0.3 };
    spikes.push(K);
    return K;
  }
  const cracks = [];    // { pts, t, life, c }：地の割れ目・溶けた割れ目（光る線）
  /** 地の割れ目：中心からまわりへ n 本、len m ほど（折れながら） */
  function crack(x, y, z, n, len, c, life, to = null) {
    for (let k = 0; k < n; k++) {
      const th = to ? to[k].th : (k / n) * Math.PI * 2 + rnd() * 0.5, L = to ? Math.hypot(to[k].x - x, to[k].z - z) + 0.6 : len * (0.7 + rnd() * 0.4);
      const pts = [];
      for (let j = 0; j <= 6; j++) {
        const u = j / 6, side = j === 0 ? 0 : (rnd() - 0.5) * 0.7;
        pts.push({ x: x + Math.cos(th) * L * u - Math.sin(th) * side, y: y + 0.06, z: z + Math.sin(th) * L * u + Math.cos(th) * side });
      }
      cracks.push({ pts, t: 0, life, c, grow: 0.25 });
    }
  }
  const EARTH = ELEMENT_KINDS.earth.rgb, FIRE = ELEMENT_KINDS.fire.rgb, HOLY = ELEMENT_KINDS.holy.rgb;

  // ---- 炎の柱（紅蓮崩天）：水の竜巻と同じ筒を、炎の色で（加算） ----
  const fireMat = (color, opacity) => {
    const m = new pc.StandardMaterial();
    m.useLighting = false; m.useSkybox = false; m.useFog = false;
    m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(...color); m.emissiveMap = wTex; m.emissiveIntensity = 1.6;
    m.opacityMap = wTex; m.opacityMapChannel = 'a'; m.opacityVertexColor = true; m.opacityVertexColorChannel = 'a'; m.opacity = opacity;
    m.blendType = pc.BLEND_ADDITIVEALPHA; m.depthWrite = false; m.cull = pc.CULLFACE_NONE;
    m.update();
    return m;
  };
  const pillarMesh = twisterMesh(device, (v) => 0.75 + 0.55 * v, 36, 10, 1.8);
  // 赤橙の外と、橙の内（前は黄が強く、金色の光に見えた）
  const firePillars = Array.from({ length: 2 }, () => ({ a: makeEnt(pillarMesh, fireMat([1.0, 0.26, 0.04], 0.95), 'ult-fire-a'),
    b: makeEnt(pillarMesh, fireMat([1.0, 0.55, 0.12], 0.7), 'ult-fire-b'), busy: false }));
  const fireActs = [];   // { p, f, t, life, landed }

  // ---- 光の門（天門開闢） ----
  const gates = [];      // { x, y, z, t, life }
  const spears = [];     // { x, y, z, from, t, fall }
  const beams = [];      // { a, b, t, life }：光輪が返した光

  // ---- 雷（雷霆一閃） ----
  const trails = new Map();   // fighter → [{x, y, z, t}]
  const paths = [];           // { pts, t, life }
  const slashes = [];         // { from, to, t, life }
  const skyBolts = [];        // { x, y, z, t, life, big }
  const TH = ELEMENT_KINDS.thunder.rgb, WIND = ELEMENT_KINDS.wind.rgb;

  combat.on('ultWater', ({ fighter }) => {
    const tw = tornados.find((x) => !x.busy);
    if (!tw) return;
    tw.busy = true; tw.a.e.enabled = true; tw.b.e.enabled = true;
    active.push({ kind: 'tornado', tw, f: fighter, t: 0, x: fighter.x, z: fighter.z, y: yOf(fighter) });
  });
  combat.on('ultBurst', ({ fighter, x, y, z, radius, strike }) => {
    if (fighter.char === 'shield' && ULT_SPECS.shield) {
      const w = waves.find((it) => !it.busy);
      if (w) { w.busy = true; w.e.enabled = true; active.push({ kind: 'wave', it: w, x, y, z, R: radius, t: 0, life: 0.85 }); }
    }
    if (strike) skyBolts.push({ x, y, z, t: 0, life: 0.45, big: true });
  });
  combat.on('ultThunder', ({ fighter, phase, path, from, to }) => {
    const y = yOf(fighter);
    if (phase === 'flashed') fx.glow(fighter.x, y + 1.3, fighter.z, 14, 0.3, [1, 1, 1]);
    if (phase === 'bolt' && path) paths.push({ pts: path, t: 0, life: ULT_SPECS.sword.stance - ULT_SPECS.sword.bolt.from + 0.6 });
    if (phase === 'stance') { fx.glow(fighter.x, y + 1.0, fighter.z, 3.5, 0.3, TH); for (let i = 0; i < 30; i++) burstSpark(fighter.x, y + 1, fighter.z, TH, 5); }
    if (phase === 'dashed' && from && to) slashes.push({ from, to, t: 0, life: 0.55 });
  });
  combat.on('ultPierce', ({ x, y, z, slash }) => {
    fx.glow(x, y, z, slash ? 2.6 : 1.8, 0.25, [1, 1, 1]);
    for (let i = 0; i < (slash ? 26 : 16); i++) burstSpark(x, y, z, i % 2 ? TH : [1, 1, 1], slash ? 9 : 6);
  });
  combat.on('auraStrike', ({ x, y, z }) => skyBolts.push({ x, y, z, t: 0, life: 0.28, big: false }));
  combat.on('ultWind', ({ fighter, phase }) => {
    if (phase !== 'release') return;
    const p = views.get(fighter)?.bowPos?.(tmp) || { x: fighter.x, y: yOf(fighter) + 1.4, z: fighter.z };
    fx.glow(p.x, p.y, p.z, 7, 0.35, [0.85, 1, 0.9]);
    fx.ring(fighter.x, yOf(fighter), fighter.z, 6, 0.55, WIND, 2.2);
    for (let i = 0; i < 40; i++) burstSpark(p.x, p.y, p.z, i % 2 ? WIND : [1, 1, 1], 8);
  });
  // ---- 千岩槍獄 ----
  combat.on('ultEarth', ({ fighter, phase, x, y, z, r0, r1, i, target }) => {
    const S = ULT_SPECS.polearm;
    if (phase === 'slam') {
      crack(x, y, z, 9, S.rings[S.rings.length - 1].r1 + 0.8, EARTH, S.time - S.at + 0.8);
      fx.glow(x, y + 0.3, z, 3.2, 0.35, EARTH.map((c) => c * 0.9));
      for (let n = 0; n < 26; n++) chip(x, y + 0.1, z, (rnd() - 0.5) * 6, 2 + rnd() * 5, (rnd() - 0.5) * 6, 1 + rnd() * 0.8, 0.05 + rnd() * 0.08, rockCol(), y);
    }
    if (phase === 'ring') {
      const rm = (r0 + r1) / 2, n = Math.max(6, Math.round((2 * Math.PI * rm) / 1.7)), life = S.time - S.rings[i].at + 1.0;
      for (let k = 0; k < n; k++) {
        const th = (k / n) * Math.PI * 2 + (i % 2) * 0.3 + (rnd() - 0.5) * 0.25, rr = rm + (rnd() - 0.5) * (r1 - r0) * 0.6;
        const px = x + Math.cos(th) * rr, pz = z + Math.sin(th) * rr;
        spike(px, y, pz, 0.40 + rnd() * 0.2, 1.3 + i * 0.25 + rnd() * 0.6, 0.12 + rnd() * 0.18, th, life, rnd() * 0.08);
        if (rnd() < 0.5) for (let c = 0; c < 3; c++) chip(px, y + 0.2, pz, Math.cos(th) * (1 + rnd() * 2), 2 + rnd() * 4, Math.sin(th) * (1 + rnd() * 2), 0.8 + rnd() * 0.6, 0.04 + rnd() * 0.06, rockCol(), y);
      }
      dust?.burst({ x, y, z, lift: 0.3 });
    }
    if (phase === 'hit' && target) {
      // 岩の檻：閉じ込めた敵のまわりに、内へ傾いた 3 本
      for (let k = 0; k < 3; k++) {
        const th = (k / 3) * Math.PI * 2 + rnd() * 0.5;
        spike(x + Math.cos(th) * 0.62, y, z + Math.sin(th) * 0.62, 0.2, 1.7 + rnd() * 0.3, -0.32, th, Math.max(0.6, target.pinned || 1.5) + 0.2, 0.05);
      }
      fx.glow(x, y + 1, z, 1.4, 0.2, EARTH);
    }
    if (phase === 'big') {
      spike(x, y, z, 1.05, 6.2, 0.04, rnd() * 6.28, 1.5);
      for (let k = 0; k < 5; k++) { const th = rnd() * 6.28; spike(x + Math.cos(th) * 1.3, y, z + Math.sin(th) * 1.3, 0.35, 2 + rnd(), 0.35, th, 1.4, 0.04); }
      crack(x, y, z, 6, 3.5, EARTH, 1.4);
      fx.glow(x, y + 1, z, 4, 0.3, EARTH);
      fx.ring(x, y, z, 4.5, 0.5, EARTH, 2.2);
      for (let n = 0; n < 40; n++) chip(x, y + 0.5, z, (rnd() - 0.5) * 8, 3 + rnd() * 8, (rnd() - 0.5) * 8, 1.2 + rnd(), 0.06 + rnd() * 0.1, rockCol(), y);
      dust?.burst({ x, y, z, lift: 0.2 });
    }
  });
  const rockCol = () => { const k = 0.32 + rnd() * 0.25; return [k * 1.05, k * 0.95, k * 0.82]; };

  // ---- 紅蓮崩天 ----
  combat.on('ultFire', ({ fighter, phase, x, y, z, fissures }) => {
    if (phase === 'pillar') {
      const p = firePillars.find((it) => !it.busy);
      if (p) { p.busy = true; p.a.e.enabled = true; p.b.e.enabled = true; fireActs.push({ p, f: fighter, t: 0, x, y, z }); }
    }
    if (phase === 'jump') { fx.ring(x, y, z, 3.5, 0.45, FIRE, 2.2); fx.glow(x, y + 0.5, z, 3, 0.3, FIRE); }
    if (phase === 'slam') {
      crack(x, y, z, fissures?.length || 7, 5, [1, 0.45, 0.1], 2.4, fissures?.length ? fissures : null);
      crack(x, y, z, 6, 3, [1, 0.7, 0.25], 1.6);
      for (const q of fissures || []) for (let n = 0; n < 14; n++) {
        fx.spark(q.x + (rnd() - 0.5) * 0.6, q.y + 0.1, q.z + (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 1.5, 5 + rnd() * 7, (rnd() - 0.5) * 1.5, 0.6 + rnd() * 0.5, 0.08 + rnd() * 0.08,
          rnd() < 0.5 ? [1, 0.45, 0.08] : [1, 0.8, 0.3], { grav: 6, drag: 0.4 });
      }
      for (let n = 0; n < 30; n++) chip(x, y + 0.2, z, (rnd() - 0.5) * 9, 3 + rnd() * 6, (rnd() - 0.5) * 9, 1 + rnd() * 0.8, 0.05 + rnd() * 0.08, rnd() < 0.5 ? [0.25, 0.12, 0.08] : [1, 0.45, 0.1], y);
      fx.glow(x, y + 0.5, z, 5, 0.4, FIRE);
    }
  });
  combat.on('auraBurst', ({ x, y, z, radius }) => {
    fx.glow(x, y, z, 2.6, 0.25, [1, 0.55, 0.15]);
    fx.ring(x, y - 0.9, z, radius, 0.35, FIRE, 2.4);
    for (let n = 0; n < 22; n++) burstSpark(x, y, z, rnd() < 0.5 ? [1, 0.5, 0.1] : [1, 0.85, 0.35], 6);
  });

  // ---- 天門開闢 ----
  combat.on('ultHoly', ({ fighter, phase, x, y, z, from, fall }) => {
    if (phase === 'gate') { gates.push({ x, y, z, t: 0, life: ULT_SPECS.cleric.time - ULT_SPECS.cleric.at + 0.4 }); fx.glow(x, y, z, 9, 0.5, HOLY); }
    if (phase === 'spear' && from) spears.push({ x, y, z, from, t: 0, fall: fall || 0.18 });
    if (phase === 'impact') {
      fx.glow(x, y + 0.4, z, 2.2, 0.25, [1, 0.92, 0.6]);
      fx.ring(x, y, z, 1.8, 0.35, HOLY, 2.4);
      for (let n = 0; n < 12; n++) burstSpark(x, y + 0.2, z, rnd() < 0.5 ? HOLY : [1, 1, 0.9], 5);
    }
    if (phase === 'pillar') {
      const g = gates[gates.length - 1];
      if (g) { g.pillar = 0; g.px = x; g.pz = z; g.py = y; }
    }
  });
  combat.on('auraReflect', ({ fighter, target }) => {
    beams.push({ a: { x: fighter.x, y: yOf(fighter) + 1.3, z: fighter.z }, b: { x: target.x, y: yOf(target) + 1.2, z: target.z }, t: 0, life: 0.3 });
    fx.glow(target.x, yOf(target) + 1.2, target.z, 1.6, 0.2, HOLY);
  });

  // ---- 状態異常・纏・組み合わせ（③-1） ----
  const ELC = (el) => ELEMENT_KINDS[el]?.rgb || [1, 1, 1];
  // 武器の長さ（持ち手から先まで。纏の粒を武器に沿って出す）
  const BLADE = { armingsword: 0.75, falchion: 0.7, longsword: 1.0, greatsword: 1.2, dualsword: 0.75, mace: 0.5, warhammer: 0.64, lucerne: 1.24, spear: 1.3, dagger: 0.3 };
  combat.on('ailment', ({ fighter: f, el }) => {
    const y = yOf(f) + (f.lift || 0), c = ELC(el);
    if (el === 'water') {
      fx.ring(f.x, y, f.z, 2.2, 0.4, c, 2.4);
      for (let n = 0; n < 26; n++) { const a = rnd() * 6.28, sp = 2 + rnd() * 3; fx.spark(f.x, y + 1 + rnd() * 0.6, f.z, Math.cos(a) * sp, 1.5 + rnd() * 3, Math.sin(a) * sp, 0.6 + rnd() * 0.3, 0.04 + rnd() * 0.03, [0.65, 0.88, 1], { grav: 9, drag: 0.5 }); }
    } else if (el === 'earth') {
      fx.ring(f.x, y, f.z, 2.5, 0.45, c, 2.2);
      for (let n = 0; n < 16; n++) chip(f.x + (rnd() - 0.5) * 0.8, y + 0.1, f.z + (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 3, 1 + rnd() * 2.5, (rnd() - 0.5) * 3, 0.8 + rnd() * 0.5, 0.04 + rnd() * 0.05, rockCol(), y);
      dust?.burst({ x: f.x, y, z: f.z, lift: 0.2 });
    } else if (el === 'wind') {
      fx.ring(f.x, y, f.z, 3, 0.4, c, 2.2);
      for (let n = 0; n < 24; n++) { const a = rnd() * 6.28; fx.spark(f.x + Math.cos(a) * 0.5, y + 0.3 + rnd() * 1.4, f.z + Math.sin(a) * 0.5, -Math.sin(a) * 5, 1 + rnd() * 2, Math.cos(a) * 5, 0.5, 0.035, rnd() < 0.5 ? c : [0.9, 1, 0.95], { drag: 0.4 }); }
    } else if (el === 'holy') {
      fx.glow(f.x, y + 1.6, f.z, 2.6, 0.35, c);
    }
  });
  combat.on('enchantHit', ({ target: t, el }) => {
    const y = yOf(t) + (t.lift || 0) + 1.1, c = ELC(el);
    fx.glow(t.x, y, t.z, 1.2, 0.15, c.map((v) => v * 0.8));
    for (let n = 0; n < 12; n++) burstSpark(t.x, y, t.z, rnd() < 0.6 ? c : [1, 1, 1], 5);
  });
  // 處刑人のチェーンソー（2026-12-11）：削るたびに、当たった所から火花（血は出さない）。楯の上は多く、明るく
  combat.on('hit', ({ attacker: a, target: t, guarded, kind }) => {
    if (a?.creature !== 'headsman' || kind !== 'melee' || !t) return;
    // 2026-12-12：火花はチェーンソーが回っていて削った時だけ（蹴擊・エンジンの切れた一撃は出さない）
    const A = a.action, saw = (a.engine > 0 || (A?.kind === 'claw' && A.move?.revs)) && (A?.kind === 'critical' || (A?.kind === 'claw' && A.move?.grind));
    if (!saw) return;
    const dx = a.x - t.x, dz = a.z - t.z, L = Math.hypot(dx, dz) || 1;
    const x = t.x + (dx / L) * 0.45, z = t.z + (dz / L) * 0.45, y = yOf(t) + (t.lift || 0) + 1.05;
    for (let n = guarded ? 8 : 4; n > 0; n--) burstSpark(x, y, z, rnd() < 0.5 ? [1, 0.75, 0.3] : [1, 0.95, 0.7], guarded ? 6 : 4);
  });
  combat.on('combo', ({ fighter: t, combo }) => {
    const y = yOf(t) + (t.lift || 0);
    if (combo === 'shock') { for (let n = 0; n < 2; n++) skyBolts.push({ x: t.x + (rnd() - 0.5) * 0.6, y, z: t.z + (rnd() - 0.5) * 0.6, t: 0, life: 0.22, big: false }); fx.glow(t.x, y + 1, t.z, 2, 0.2, [0.7, 0.85, 1]); }
    if (combo === 'fan') { fx.ring(t.x, y, t.z, 3.2, 0.45, FIRE, 2.4); for (let n = 0; n < 24; n++) burstSpark(t.x, y + 0.8, t.z, rnd() < 0.5 ? [1, 0.5, 0.1] : [1, 0.85, 0.3], 7); }
    if (combo === 'blind') fx.glow(t.x, y + 1.4, t.z, 2.2, 0.3, HOLY);
  });

  combat.on('deflect', ({ x, y, z }) => {
    fx.glow(x, y, z, 1.6, 0.25, [0.6, 0.85, 1]);
    for (let i = 0; i < 22; i++) { const a = rnd() * Math.PI * 2, sp = 2 + rnd() * 3; fx.spark(x, y, z, Math.cos(a) * sp, 1 + rnd() * 3, Math.sin(a) * sp, 0.5 + rnd() * 0.4, 0.05 + rnd() * 0.04, [0.6, 0.85, 1], { grav: 9, drag: 0.6 }); }
  });
  // ===================== 操（③-2。2026-11-28） =====================
  const WATER = ELEMENT_KINDS.water.rgb;
  const DEGR = Math.PI / 180;
  const whips = [];    // { f, t, yaw, range, arc }：水鞭
  const blasts = [];   // { x, y, z, r, t, life }：爆炎の噴き上がる炎
  const wallRocks = new Map();   // 岩壁 → その岩の槍
  // 旋風の筒（風の色。水の筒と同じ作り）：2 人分
  const galeMesh = twisterMesh(device, (v) => 0.78 + 0.3 * v, 36, 8, 2.4);
  const galeTubes = Array.from({ length: 2 }, () => ({ a: makeEnt(galeMesh, waterMat([0.82, 1.0, 0.86], 0.32), 'ctrl-gale-a'),
    b: makeEnt(galeMesh, waterMat([0.95, 1.0, 0.95], 0.22), 'ctrl-gale-b'), busy: false, f: null }));
  const leafCol = () => (rnd() < 0.5 ? [0.42, 0.5, 0.2] : rnd() < 0.5 ? [0.55, 0.42, 0.2] : [0.3, 0.38, 0.16]);
  /** 岩壁：壁に沿って岩の槍を並べて突き上げる（真ん中から外へ）。根もとは低く太い岩でつなぐ */
  function raiseRockWall(w) {
    const rx = Math.cos(w.yaw * DEGR), rz = -Math.sin(w.yaw * DEGR), fx0 = -Math.sin(w.yaw * DEGR), fz0 = -Math.cos(w.yaw * DEGR);
    // 1 枚の壁に見えるよう、すき間なく 2 列に並べ（前の列が高い）、根もとを太く低い岩でつなぐ（前は 1 列で、すき間から向こうが見えた）
    const list = [], life = w.life + 0.6;
    const row = (n, back, rMin, rAdd, hMin, hAdd, tilt) => {
      for (let i = 0; i < n; i++) {
        const v = -w.half + ((i + 0.5) / n) * w.half * 2 + (rnd() - 0.5) * 0.1, d = back + (rnd() - 0.5) * 0.15;
        list.push(spike(w.x + rx * v - fx0 * d, w.y, w.z + rz * v - fz0 * d, rMin + rnd() * rAdd, w.height * (hMin + rnd() * hAdd), tilt * rnd(),
          rnd() * Math.PI * 2, life, Math.abs(v) * 0.06));
      }
    };
    row(12, -0.12, 0.5, 0.16, 0.9, 0.24, 0.06);    // 前の列（高い）
    row(9, 0.32, 0.55, 0.15, 0.62, 0.22, 0.05);    // 後ろの列（すき間を埋める）
    row(6, 0.08, 0.82, 0.16, 0.42, 0.16, 0.02);    // 根もとの太く低い岩
    wallRocks.set(w, list);
    const ends = [{ th: Math.atan2(rz, rx), x: w.x + rx * w.half, z: w.z + rz * w.half }, { th: Math.atan2(-rz, -rx), x: w.x - rx * w.half, z: w.z - rz * w.half }];
    crack(w.x, w.y, w.z, 2, w.half, EARTH, 1.0, ends);
    fx.glow(w.x, w.y + 0.6, w.z, 3.4, 0.3, EARTH.map((c) => c * 0.9));
    for (let k = 0; k < 30; k++) {
      const v = (rnd() - 0.5) * w.half * 2;
      chip(w.x + rx * v, w.y + 0.2, w.z + rz * v, (rnd() - 0.5) * 3 + fx0 * 2, 2 + rnd() * 5, (rnd() - 0.5) * 3 + fz0 * 2, 0.9 + rnd() * 0.6, 0.05 + rnd() * 0.08, rockCol(), w.y);
    }
    dust?.burst({ x: w.x, y: w.y, z: w.z, lift: 0.25 });
  }
  combat.on('ctrlFx', (e) => {
    const f = e.fighter;
    if (e.kind === 'whip') {
      whips.push({ f, t: 0, yaw: e.yaw, range: e.range, arc: e.arc });
    } else if (e.kind === 'bolt') {
      // 雷步：稲妻の姿は f.boltForm（必殺技と同じ）。始めと終わりに閃光と火花、終わったら道の残像
      fx.glow(e.x, e.y + 1.1, e.z, e.phase === 'start' ? 2.8 : 3.4, 0.22, TH);
      for (let i = 0; i < 18; i++) burstSpark(e.x, e.y + 1, e.z, i % 2 ? TH : [1, 1, 1], e.phase === 'start' ? 5 : 7);
      if (e.phase === 'end') paths.push({ pts: [{ x: e.x0, y: e.y0, z: e.z0 }, { x: e.x, y: e.y, z: e.z }], t: 0, life: 0.5 });
    } else if (e.kind === 'wall') {
      raiseRockWall(e.wall);
    } else if (e.kind === 'blast') {
      // 爆炎：溶けた割れ目・炎の輪・火の粉と礫・砂煙。噴き上がる炎は blasts（少しの間）
      crack(e.x, e.y, e.z, 7, e.radius, [1, 0.45, 0.1], 1.6);
      crack(e.x, e.y, e.z, 5, e.radius * 0.55, [1, 0.72, 0.28], 1.1);
      fx.glow(e.x, e.y + 0.7, e.z, 4.8, 0.35, FIRE);
      fx.ring(e.x, e.y, e.z, e.radius + 0.4, 0.4, FIRE, 2.2);
      for (let n = 0; n < 36; n++) {
        fx.spark(e.x + (rnd() - 0.5) * 1.2, e.y + 0.15, e.z + (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 5, 4 + rnd() * 8, (rnd() - 0.5) * 5, 0.5 + rnd() * 0.5, 0.07 + rnd() * 0.09,
          rnd() < 0.5 ? [1, 0.45, 0.08] : [1, 0.8, 0.3], { grav: 5, drag: 0.5 });
      }
      for (let n = 0; n < 22; n++) chip(e.x, e.y + 0.2, e.z, (rnd() - 0.5) * 8, 3 + rnd() * 5, (rnd() - 0.5) * 8, 0.9 + rnd() * 0.7, 0.05 + rnd() * 0.07, rnd() < 0.5 ? [0.25, 0.12, 0.08] : [1, 0.45, 0.1], e.y);
      blasts.push({ x: e.x, y: e.y, z: e.z, r: e.radius, t: 0, life: 0.55 });
      dust?.burst({ x: e.x, y: e.y, z: e.z, lift: 0.2 });
    } else if (e.kind === 'gale' && e.phase === 'start') {
      // 旋風：足もとから外へ走る風の輪・木の葉と砂ぼこりが外へ飛ぶ
      fx.ring(e.x, e.y + 0.1, e.z, e.radius + 0.8, 0.45, WIND, 2.4);
      fx.ring(e.x, e.y + 1.0, e.z, e.radius * 0.8, 0.35, [0.9, 1, 0.92], 2.0);
      fx.glow(e.x, e.y + 1.1, e.z, 3, 0.25, [0.85, 1, 0.9]);
      for (let n = 0; n < 26; n++) {
        const th = rnd() * Math.PI * 2, sp = 5 + rnd() * 5;
        chip(e.x + Math.cos(th) * 0.6, e.y + 0.3 + rnd() * 1.2, e.z + Math.sin(th) * 0.6, Math.cos(th) * sp - Math.sin(th) * 3, 1.5 + rnd() * 3, Math.sin(th) * sp + Math.cos(th) * 3,
          1.0 + rnd() * 0.6, 0.05 + rnd() * 0.05, leafCol(), e.y);
      }
      dust?.burst({ x: e.x, y: e.y, z: e.z, lift: 0.15 });
      const g = galeTubes.find((it) => !it.busy) || galeTubes[0];
      g.busy = true; g.f = f; g.a.e.enabled = true; g.b.e.enabled = true;
    }
  });
  // 操の当たり：当てた所で、その属性の弾け
  combat.on('hit', ({ target: t, kind, attacker }) => {
    if (kind !== 'control' || !t?.alive || !attacker) return;
    const c = ELC(ULTIMATE_EL[attacker.char]), y = yOf(t) + 1.1;
    for (let i = 0; i < 14; i++) burstSpark(t.x, y, t.z, i % 3 ? c : [1, 1, 1], 5);
    if (attacker.char === 'shield') for (let i = 0; i < 16; i++) { const a = rnd() * 6.28; fx.spark(t.x, y, t.z, Math.cos(a) * 3, 1 + rnd() * 3, Math.sin(a) * 3, 0.5 + rnd() * 0.3, 0.05, [0.7, 0.9, 1], { grav: 9, drag: 0.6 }); }
  });
  // 岩壁：当たった所から礫、崩れる（時間で沈む）
  combat.on('wallHit', ({ wall: w, x, y, z }) => {
    if (w.kind !== 'rock') return;
    for (let k = 0; k < 8; k++) chip(x, y, z, (rnd() - 0.5) * 4, 1 + rnd() * 3, (rnd() - 0.5) * 4, 0.7 + rnd() * 0.4, 0.04 + rnd() * 0.05, rockCol(), w.y);
  });
  combat.on('wallEnd', ({ wall: w, broke }) => {
    if (w.kind !== 'rock') return;
    for (const K of wallRocks.get(w) || []) if (spikes.includes(K)) { K.sink = broke ? 0.3 : 0.7; K.life = Math.min(K.life, Math.max(0, K.t) + K.sink); }
    wallRocks.delete(w);
    if (broke) {
      const rx = Math.cos(w.yaw * DEGR), rz = -Math.sin(w.yaw * DEGR);
      for (let k = 0; k < 40; k++) {
        const v = (rnd() - 0.5) * w.half * 2;
        chip(w.x + rx * v, w.y + 0.3 + rnd() * w.height, w.z + rz * v, (rnd() - 0.5) * 6, 1 + rnd() * 4, (rnd() - 0.5) * 6, 1 + rnd() * 0.6, 0.06 + rnd() * 0.1, rockCol(), w.y);
      }
      dust?.burst({ x: w.x, y: w.y, z: w.z, lift: 0.3 });
    }
  });
  // 旋風にそらされた矢・奇跡：風の弾け
  combat.on('galeDeflect', ({ x, y, z }) => {
    fx.glow(x, y, z, 1.2, 0.18, [0.85, 1, 0.9]);
    for (let i = 0; i < 12; i++) burstSpark(x, y, z, i % 2 ? WIND : [1, 1, 1], 5);
  });

  // ===================== 蒼溟聖騎の特殊・特式（4 回目。2026-12-29。game/hero-arts.js の行動 art と知らせ 'waterArt'） =====================
  //   潜潮・深淵潜＝沈む所と出る所の水たまりと水柱・泳ぐ間の水の背びれと引き波／水鏡＝体の前の縦の水の円盤と縁の光・はね返すと閃光／
  //   奔流＝足もとの水と後ろへ残る水の筋・横へ散るしぶき／水龍鞭＝剣から伸びる太い水の龍（螺旋の筋・頭の光）／天水鏡＝体を包む水の球 → 弾けて広がる／
  //   大海流＝乗る波（前へ巻く波頭）と後ろの水の筋 → 叩きつけた所の波の輪。
  //   描画命令：水たまり・円盤・球・波頭は出ている間だけ 1 つずつ（同じ時に出るのは数個）。筋は線、しぶきは render/ult-fx.js の粒
  const SEA = [0.32, 0.6, 0.86], FOAM = [0.78, 0.93, 1];
  const artPools = Array.from({ length: 6 }, () => makeEnt(discMesh(device, false), waterMat([0.34, 0.62, 0.9], 0.85), 'art-pool'));
  const artMirrors = Array.from({ length: 2 }, () => makeEnt(discMesh(device, true), waterMat([0.55, 0.85, 1.0], 0.7), 'art-mirror'));
  const sphereM = sphereMesh(device);
  const artSpheres = Array.from({ length: 3 }, () => makeEnt(sphereM, waterMat([0.5, 0.82, 1.0], 0.55), 'art-sphere'));
  const crestM = crestMesh(device);
  const artCrests = Array.from({ length: 2 }, () => makeEnt(crestM, waterMat([0.6, 0.88, 1.0], 0.95), 'art-crest'));
  // 波の体（筋の絵だけでは、筋のすき間が透けて波の形が見えなかった。2026-12-29）：頂点の a だけで透ける、深い青の面。筋の波頭の下に重ねる
  const solidWater = (color, opacity) => {
    const m = new pc.StandardMaterial();
    m.useLighting = false; m.useSkybox = false; m.useFog = false;
    m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(...color);
    m.opacityVertexColor = true; m.opacityVertexColorChannel = 'a'; m.opacity = opacity;
    m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.cull = pc.CULLFACE_NONE;
    m.update();
    return m;
  };
  const artCrestBodies = Array.from({ length: 2 }, () => makeEnt(crestM, solidWater([0.1, 0.32, 0.55], 0.7), 'art-crest-body'));
  const take = (list) => { const it = list.find((x) => !x.busy); if (it) { it.busy = true; it.e.enabled = true; } return it; };
  const give = (it) => { if (it) { it.busy = false; it.e.enabled = false; } };
  const puddles = [];              // { it, x, y, z, R, t, life }：沈む所・出る所の水たまり
  const pinned = new Map();        // 人 → { pool, mirror, sphere, crest }：技の間だけ体に付いて動く物
  const wakes = new Map();        // 人 → { pts: [{ x, y, z, t }], w, n }：奔流・大海流の後ろに残る水の筋
  const dragons = [];              // { f, t, dir, reach, n }：水龍鞭のひと振り
  const flashes = new Map();       // 人 → 秒：水鏡・天水鏡ではね返した光
  const spheresOut = [];           // { it, x, y, z, R0, R1, t, life }：弾けて広がる水の球
  const pin = (f) => { let p = pinned.get(f); if (!p) { p = {}; pinned.set(f, p); } return p; };
  function unpin(f) {
    const p = pinned.get(f);
    if (!p) return;
    for (const k of ['pool', 'mirror', 'sphere', 'crest', 'crestB']) give(p[k]);
    pinned.delete(f);
  }
  function puddle(x, y, z, R, life) {
    const it = take(artPools);
    if (it) puddles.push({ it, x, y, z, R, t: 0, life });
  }
  function splashUp(x, y, z, n, sp, h = 1) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = rnd() * 0.5, v = sp * (0.3 + rnd() * 0.7);
      fx.spark(x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, Math.cos(a) * v * 0.45, (3 + rnd() * 5) * h, Math.sin(a) * v * 0.45, 0.5 + rnd() * 0.5,
        0.05 + rnd() * 0.07, rnd() < 0.5 ? FOAM : SEA, { grav: 10, drag: 0.4 });
    }
  }
  function splashAt(x, y, z, n, sp) {
    fx.glow(x, y, z, 1.2, 0.2, [0.55, 0.85, 1]);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, e = rnd() * 0.9, v = sp * (0.4 + rnd() * 0.6);
      fx.spark(x, y, z, Math.cos(a) * v, 1 + e * v, Math.sin(a) * v, 0.45 + rnd() * 0.35, 0.04 + rnd() * 0.05, rnd() < 0.5 ? FOAM : SEA, { grav: 9, drag: 0.5 });
    }
  }
  /** 水鏡・天水鏡の水の面の、はね返した所（攻めた人の方。わからなければ前） */
  const facePoint = (f, by, R, h) => {
    let ax = -Math.sin(f.yaw * DEGR), az = -Math.cos(f.yaw * DEGR);
    if (by) { const dx = by.x - f.x, dz = by.z - f.z, l = Math.hypot(dx, dz); if (l > 0.1) { ax = dx / l; az = dz / l; } }
    return [f.x + ax * R, yOf(f) + h, f.z + az * R, ax, az];
  };
  combat.on('waterArt', (e) => {
    const f = e.fighter, y = e.y ?? yOf(f);
    if (e.art === 'dive') {
      if (e.phase === 'in') { puddle(e.x, y, e.z, 1.3, 1.1); splashUp(e.x, y, e.z, 26, 4, 0.8); fx.ring(e.x, y, e.z, 1.8, 0.4, WATER, 1.6); }
      else if (e.phase === 'out') {
        puddle(e.x, y, e.z, 1.5, 1.2); splashUp(e.x, y, e.z, 46, 6, 1.4);
        fx.glow(e.x, y + 1.2, e.z, 2.6, 0.25, [0.55, 0.85, 1]); fx.ring(e.x, y, e.z, 2.2, 0.45, WATER, 1.8);
      } else if (e.phase === 'stab' || e.phase === 'thrust') { const t = e.target; if (t) splashAt(t.x, yOf(t) + 1.1, t.z, 26, 5); }
    } else if (e.art === 'mirror' || e.art === 'sphere') {
      if (e.phase === 'open') fx.glow(e.x - Math.sin(f.yaw * DEGR) * 0.8, y + 1.15, e.z - Math.cos(f.yaw * DEGR) * 0.8, 1.6, 0.25, [0.6, 0.9, 1]);
      else if (e.phase === 'in') { fx.ring(e.x, y, e.z, 2.2, 0.5, WATER, 1.4); splashUp(e.x, y, e.z, 20, 3, 0.6); }
      else if (e.phase === 'parry') {
        flashes.set(f, 0.3);
        const [px, py, pz, ax, az] = facePoint(f, e.by, e.art === 'mirror' ? 0.85 : 1.75, e.art === 'mirror' ? 1.15 : 1.0);
        fx.glow(px, py, pz, 2.4, 0.22, [0.75, 0.95, 1]);
        for (let i = 0; i < 26; i++) {
          const s = 3 + rnd() * 5;
          fx.spark(px, py, pz, ax * s + (rnd() - 0.5) * 3, (rnd() - 0.3) * 4, az * s + (rnd() - 0.5) * 3, 0.4 + rnd() * 0.3, 0.04 + rnd() * 0.04, rnd() < 0.5 ? FOAM : [1, 1, 1], { grav: 7, drag: 0.5 });
        }
      } else if (e.phase === 'burst') {
        const p = pinned.get(f);
        if (p?.sphere) { spheresOut.push({ it: p.sphere, x: f.x, y: y + 0.95, z: f.z, R0: 1.75, R1: (e.radius || 4.5) + 0.3, t: 0, life: 0.4 }); p.sphere = null; }
        const w = waves.find((it) => !it.busy);
        if (w) { w.busy = true; w.e.enabled = true; active.push({ kind: 'wave', it: w, x: e.x, y, z: e.z, R: e.radius || 4.5, t: 0, life: 0.6 }); }
        fx.ring(e.x, y, e.z, (e.radius || 4.5) + 0.4, 0.45, WATER, 2.2);
        fx.glow(e.x, y + 1, e.z, 4.5, 0.3, [0.55, 0.85, 1]);
        for (let i = 0; i < 60; i++) {
          const a = rnd() * Math.PI * 2, s = 5 + rnd() * 7, h = rnd() * 1.6;
          fx.spark(e.x + Math.cos(a) * 1.6, y + 0.3 + h, e.z + Math.sin(a) * 1.6, Math.cos(a) * s, 1 + rnd() * 4, Math.sin(a) * s, 0.5 + rnd() * 0.4, 0.05 + rnd() * 0.06, rnd() < 0.5 ? FOAM : SEA, { grav: 9, drag: 0.5 });
        }
      }
    } else if (e.art === 'surf') {
      if (e.phase === 'start') { fx.ring(e.x, y, e.z, 1.6, 0.35, WATER, 1.4); splashUp(e.x, y, e.z, 16, 3, 0.6); }
      else if (e.phase === 'hit' && e.target) splashAt(e.x, y + 1, e.z, 24, 5);
    } else if (e.art === 'dragon') {
      if (e.phase === 'lash') dragons.push({ f, t: 0, dir: e.dir ?? f.yaw, reach: e.reach || 10, n: e.n || 0 });
      else if (e.phase === 'hit' && e.target) splashAt(e.x, y + 1.1, e.z, 30, 6);
    } else if (e.art === 'tide') {
      if (e.phase === 'call') { fx.ring(e.x, y, e.z, 2.4, 0.5, WATER, 1.6); splashUp(e.x, y, e.z, 30, 4, 0.9); }
      else if (e.phase === 'swallow' && e.target) splashAt(e.x, y + 1.2, e.z, 30, 6);
      else if (e.phase === 'slam') {
        const R = e.radius || 3.5;
        const w = waves.find((it) => !it.busy);
        if (w) { w.busy = true; w.e.enabled = true; active.push({ kind: 'wave', it: w, x: e.x, y, z: e.z, R: R + 1, t: 0, life: 0.75 }); }
        puddle(e.x, y, e.z, R, 1.4);
        fx.ring(e.x, y, e.z, R + 0.6, 0.5, WATER, 2.4);
        fx.glow(e.x, y + 1, e.z, 5, 0.3, [0.55, 0.85, 1]);
        splashUp(e.x, y, e.z, 70, 9, 1.5);
      }
    }
  });
  combat.on('shotReturned', ({ x, y, z }) => splashAt(x, y, z, 14, 4));

  // ---- 紫電劍聖の特殊・特式（2026-12-29 の 6 回目。game/hero-arts.js の thunderArt）----
  //   雷籠・雷獄＝まわりに立つ雷の柵（雷獄は中に雷が落ち続ける）・投雷・霆投＝雷をまとって飛ぶ剣と、刺さった剣のぱちぱち・
  //   稲妻で跳ぶ道（千雷步・迅雷背）＝前からある稲妻の道の残像と斬撃の筋。体を稲妻にするのは前からある boltFigure（f.boltForm）
  //   見た目は出来事で動かす（親と子で同じに見える）
  // 色：昼の光の中でも紫に見えるよう、太い光は濃い紫（TH のままだと、重ねた光が白く飛ぶ）。芯だけ白
  const VIO = [0.42, 0.18, 1.0], VIO2 = [0.7, 0.5, 1.0];
  const cages = [];       // { f, x, y, z, R, H, life, t, prison }
  const thrown = [];      // { f, side, x, y, z, target, state: 'fly'|'stuck', t, tr, dx, dy, dz, ox, oy, oz }
  const bladeOf = (f, side, state) => thrown.find((B) => B.f === f && B.side === side && (!state || B.state === state));
  const dropBlade = (B) => { const i = thrown.indexOf(B); if (i >= 0) thrown.splice(i, 1); };
  /** 相手の体を横切る斬撃の光（斬った人のいる向きと直角に） */
  const crossSlash = (f, t, life = 0.35) => {
    const ty = yOf(t), dx = t.x - f.x, dz = t.z - f.z, l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l, tilt = (rnd() - 0.5) * 0.8;
    slashes.push({ from: { x: t.x - sx * 0.9, y: ty - tilt, z: t.z - sz * 0.9 }, to: { x: t.x + sx * 0.9, y: ty + tilt, z: t.z + sz * 0.9 }, t: 0, life });
  };
  combat.on('thunderArt', (e) => {
    const f = e.fighter, y = e.y ?? yOf(f), ph = e.phase;
    if (ph === 'start') {
      fx.glow(e.x, y + 1.2, e.z, 2.2, 0.25, VIO);
      for (let i = 0; i < 14; i++) burstSpark(e.x, y + 1.1, e.z, i % 2 ? VIO2 : [1, 1, 1], 4);
    } else if (ph === 'cage') {
      const R = e.radius || 3, prison = e.art === 'prison';
      cages.push({ f, x: e.x, y, z: e.z, R, H: prison ? 3.4 : 2.6, life: e.life || 1.5, t: 0, prison });
      fx.ring(e.x, y, e.z, R + 0.4, 0.45, VIO, 1.4, prison);
      fx.glow(e.x, y + 1, e.z, R * 1.1, 0.3, VIO2);
      skyBolts.push({ x: e.x, y, z: e.z, t: 0, life: 0.3, big: prison });
      for (let i = 0; i < 40; i++) { const a = rnd() * Math.PI * 2; burstSpark(e.x + Math.cos(a) * R * 0.3, y + 0.2, e.z + Math.sin(a) * R * 0.3, i % 2 ? VIO2 : [1, 1, 1], 9); }
    } else if (ph === 'strike') {
      for (const p of e.pts || []) skyBolts.push({ x: p.x, y: p.y ?? y, z: p.z, t: 0, life: 0.25, big: false });
    } else if (ph === 'end') {
      for (const C of cages) if (C.f === f && C.prison) C.life = Math.min(C.life, C.t + 0.3);
    } else if (ph === 'throw') {
      thrown.push({ f, side: e.side, x: e.x, y: e.y, z: e.z, target: e.target, state: 'fly', t: 0, tr: [], dx: 0, dy: 0, dz: -1 });
      fx.glow(e.x, e.y, e.z, 1.2, 0.2, VIO2);
    } else if (ph === 'stick') {
      const B = bladeOf(f, e.side, 'fly') || bladeOf(f, e.side);
      const t = e.target;
      if (B && t) {
        B.state = 'stuck'; B.target = t;
        const dx = t.x - f.x, dz = t.z - f.z, l = Math.hypot(dx, dz) || 1;
        B.dx = dx / l; B.dy = 0; B.dz = dz / l;
        B.ox = e.x - t.x; B.oy = e.y - yOf(t); B.oz = e.z - t.z;
      }
      fx.glow(e.x, e.y, e.z, 1.8, 0.25, VIO2);
      for (let i = 0; i < 22; i++) burstSpark(e.x, e.y, e.z, i % 2 ? VIO2 : [1, 1, 1], 7);
    } else if (ph === 'lost') {
      const B = bladeOf(f, e.side);
      if (B) dropBlade(B);
      fx.glow(e.x, e.y, e.z, 1.0, 0.2, VIO);
      for (let i = 0; i < 8; i++) burstSpark(e.x, e.y, e.z, VIO2, 4);
    } else if (ph === 'arrive') {
      paths.push({ pts: [{ x: e.x0, y: e.y0, z: e.z0 }, { x: e.x, y, z: e.z }], t: 0, life: 0.5, c: VIO, w: 0.16 });
      fx.glow(e.x, y + 1.1, e.z, 2.2, 0.22, VIO2);
      for (let i = 0; i < 16; i++) burstSpark(e.x, y + 1, e.z, i % 2 ? VIO2 : [1, 1, 1], 6);
      if (e.side) { const B = bladeOf(f, e.side); if (B) dropBlade(B); }   // 刺さった剣を抜いて手に戻す
    } else if (ph === 'cut' || ph === 'thrust' || ph === 'hit') {
      const t = e.target;
      if (t) {
        crossSlash(f, t);
        fx.glow(t.x, yOf(t) + 1.1, t.z, 1.8, 0.2, VIO2);
        for (let i = 0; i < 18; i++) burstSpark(t.x, yOf(t) + 1.1, t.z, i % 2 ? VIO2 : [1, 1, 1], 7);
      }
    } else if (ph === 'stab') {
      const t = e.target;
      if (t) for (let i = 0; i < 12; i++) burstSpark(t.x, yOf(t) + 1.1, t.z, i % 2 ? VIO2 : [1, 1, 1], 6);
    } else if (ph === 'leg') {
      const from = { x: e.x0, y: e.y0, z: e.z0 }, to = { x: e.x, y, z: e.z };
      paths.push({ pts: [from, to], t: 0, life: 0.6, c: VIO, w: 0.18 });
      slashes.push({ from, to, t: 0, life: 0.4 });
    } else if (ph === 'appear') {
      fx.glow(e.x, y + 1.1, e.z, 2.8, 0.3, VIO2);
      fx.ring(e.x, y, e.z, 2.4, 0.35, VIO, 1.4);
      skyBolts.push({ x: e.x, y, z: e.z, t: 0, life: 0.22, big: false });
      for (let i = 0; i < 30; i++) burstSpark(e.x, y + 1, e.z, i % 2 ? VIO2 : [1, 1, 1], 8);
    }
  });
  /** 毎フレーム：雷の柵と、飛ぶ剣・刺さった剣 */
  function updateThunderArts(dt) {
    for (let i = cages.length - 1; i >= 0; i--) {
      const C = cages[i];
      C.t += dt;
      if (C.t >= C.life) { cages.splice(i, 1); continue; }
      const grow = Math.min(1, C.t / 0.15), fade = Math.min(1, (C.life - C.t) / 0.3), H = C.H * (0.2 + 0.8 * grow);
      const n = Math.max(8, Math.round(C.R * 2.6)), flick = Math.floor(time * 24);
      const tops = [];
      for (let j = 0; j < n; j++) {
        const th = (j / n) * Math.PI * 2 + time * 0.6, x = C.x + Math.cos(th) * C.R, z = C.z + Math.sin(th) * C.R;
        const k = fade * (0.55 + 0.45 * Math.abs(Math.sin(time * 41 + j * 1.7))), h = H * (0.85 + 0.15 * Math.sin(time * 13 + j * 2.3));
        // 柵の柱（太い濃い紫の稲妻。3 本に 1 本は白い芯も）
        bolt(x, C.y + 0.05, z, x, C.y + h, z, 6, 0.34, 0.2 * k, VIO[0] * k, VIO[1] * k, VIO[2] * k);
        if ((j + flick) % 3 === 0) bolt(x, C.y + 0.05, z, x, C.y + h, z, 4, 0.2, 0.04 * k, k, k, k);
        tops.push([x, C.y + h, z]);
        // 地の輪（濃い紫の帯）
        const th2 = ((j + 1) / n) * Math.PI * 2 + time * 0.6;
        segment(x, C.y + 0.06, z, C.x + Math.cos(th2) * C.R, C.y + 0.06, C.z + Math.sin(th2) * C.R, 0.16 * k, VIO[0] * k * 0.8, VIO[1] * k * 0.8, VIO[2] * k * 0.8);
      }
      // 柱の頭どうしを、ちらちらと稲妻が渡る（半分ずつ入れ替わる＝線の籠に見えないように）
      for (let j = 0; j < n; j++) {
        if ((j + flick) % 2) continue;
        const a = tops[j], b = tops[(j + 1) % n];
        bolt(a[0], a[1], a[2], b[0], b[1] - 0.3, b[2], 3, 0.35, 0.09 * fade, VIO2[0] * fade, VIO2[1] * fade, VIO2[2] * fade);
      }
      // 柱と柱の間を時々走る稲妻
      if (rnd() < 0.5) {
        const a1 = rnd() * Math.PI * 2, a2 = a1 + (rnd() < 0.5 ? 1 : -1) * (Math.PI * 2 / n), h1 = rnd() * H, h2 = rnd() * H;
        bolt(C.x + Math.cos(a1) * C.R, C.y + h1, C.z + Math.sin(a1) * C.R, C.x + Math.cos(a2) * C.R, C.y + h2, C.z + Math.sin(a2) * C.R, 3, 0.2, 0.05 * fade, fade, fade, fade);
      }
      if (rnd() < dt * 20) { const a = rnd() * Math.PI * 2; burstSpark(C.x + Math.cos(a) * C.R, C.y + rnd() * H, C.z + Math.sin(a) * C.R, rnd() < 0.5 ? VIO2 : [1, 1, 1], 3); }
    }
    for (let i = thrown.length - 1; i >= 0; i--) {
      const B = thrown[i], f = B.f, a = f.action;
      // 技が終わった（途切れた）ら消す
      if (!f.alive || a?.kind !== 'art' || (a.art !== 'throw' && a.art !== 'throw2')) { thrown.splice(i, 1); continue; }
      B.t += dt;
      const t = B.target;
      if (B.state === 'fly') {
        if (!t || B.t > 1.3) { thrown.splice(i, 1); continue; }
        const gx = t.x, gy = yOf(t) + 1.15, gz = t.z;
        const dx = gx - B.x, dy = gy - B.y, dz = gz - B.z, d = Math.hypot(dx, dy, dz) || 1, step = Math.min(d, (ARTS.throw?.speed ?? 34) * dt);
        B.dx = dx / d; B.dy = dy / d; B.dz = dz / d;
        B.x += B.dx * step; B.y += B.dy * step; B.z += B.dz * step;
        B.tr.push({ x: B.x, y: B.y, z: B.z, t: time });
        while (B.tr.length && time - B.tr[0].t > 0.22) B.tr.shift();
        // 剣の形：切っ先へ細くなる刃（濃い紫の光 → 薄紫 → 白い芯）と、柄の鍔
        const hx = B.x - B.dx * 0.55, hy = B.y - B.dy * 0.55, hz = B.z - B.dz * 0.55, tx = B.x + B.dx * 0.65, ty = B.y + B.dy * 0.65, tz = B.z + B.dz * 0.65;
        const mx = B.x + B.dx * 0.15, my = B.y + B.dy * 0.15, mz = B.z + B.dz * 0.15;
        segment(hx, hy, hz, mx, my, mz, 0.34, VIO[0], VIO[1], VIO[2]);
        segment(mx, my, mz, tx, ty, tz, 0.2, VIO[0], VIO[1], VIO[2]);
        segment(hx, hy, hz, tx, ty, tz, 0.11, VIO2[0], VIO2[1], VIO2[2]);
        segment(hx, hy, hz, tx, ty, tz, 0.035, 1, 1, 1);
        // 鍔（進む向きと直角に）
        const kx = B.x - B.dx * 0.32, ky = B.y - B.dy * 0.32, kz = B.z - B.dz * 0.32, sl = Math.hypot(B.dz, B.dx) || 1, sx = -B.dz / sl * 0.16, sz = B.dx / sl * 0.16;
        segment(kx - sx, ky, kz - sz, kx + sx, ky, kz + sz, 0.07, VIO2[0], VIO2[1], VIO2[2]);
        // 後ろに引く稲妻の尾
        for (let j = 1; j < B.tr.length; j++) {
          const p = B.tr[j - 1], q = B.tr[j], k = 1 - (time - q.t) / 0.22;
          bolt(p.x, p.y, p.z, q.x, q.y, q.z, 2, 0.18, 0.16 * k, VIO[0] * k, VIO[1] * k, VIO[2] * k);
          bolt(p.x, p.y, p.z, q.x, q.y, q.z, 2, 0.14, 0.035 * k, k, k, k);
        }
        fx.glow(B.x, B.y, B.z, 0.7, 1e-3, VIO);
        if (rnd() < 0.6) burstSpark(B.x, B.y, B.z, rnd() < 0.5 ? VIO2 : [1, 1, 1], 3);
      } else if (B.state === 'stuck' && t) {
        // 刺さった剣：相手の体から柄が出て、まわりがぱちぱち
        const x = t.x + B.ox, y = yOf(t) + B.oy, z = t.z + B.oz;
        const hx = x - B.dx * 0.5, hz = z - B.dz * 0.5;
        segment(hx, y + 0.08, hz, x + B.dx * 0.15, y, z + B.dz * 0.15, 0.2, VIO[0], VIO[1], VIO[2]);
        segment(hx, y + 0.08, hz, x + B.dx * 0.15, y, z + B.dz * 0.15, 0.05, 1, 1, 1);
        if (rnd() < 0.7) {
          const a1 = rnd() * Math.PI * 2, r = 0.35 + rnd() * 0.3;
          bolt(x, y, z, t.x + Math.cos(a1) * r, yOf(t) + 0.3 + rnd() * 1.4, t.z + Math.sin(a1) * r, 3, 0.12, 0.07, VIO2[0], VIO2[1], VIO2[2]);
        }
        fx.glow(x, y, z, 0.6, 1e-3, VIO);
      }
    }
  }

  // ---- 巖嶽槍王の特殊・特式（2026-12-30 の 8 回目。game/hero-arts.js の earthArt）----
  //   地走・大地割＝琥珀に光って走る地割れと、その上に突き上がる岩の槍・越背＝穂先を突いた所の礫と、降りた所の砂煙・
  //   投槍＝飛ぶ斧槍（本物の模型）と、手もとへ伸びる岩の鎖・岩城＝輪に並ぶ岩の壁（岩壁と同じ岩の槍を少なめに）・
  //   岩槍雨＝空へ回りながら上がる斧槍と、降ってくる岩の槍の筋・地に刺さる岩の槍。地穿・千岩の岩の槍（技の表の spikes）もここ
  //   見た目は出来事で動かす（親と子で同じに見える）
  const AMB = EARTH, AMB2 = [1.0, 0.78, 0.42];
  // 地割れの線は足し合わせで光るので、明るい地面の上では白っぽくなる。少し濃い琥珀にする（2026-12-30）
  const CRACK = [0.85, 0.42, 0.08], CRACK2 = [0.95, 0.6, 0.2];
  const flyers = [];   // 飛ぶ斧槍 { f, ent, mode: 'throw'|'stuck'|'back'|'sky', x, y, z, dx, dy, dz, target, t, from, at, life }
  const spearEnts = [];
  const takeSpear = () => {
    let e = spearEnts.find((x) => !x.enabled);
    if (!e) {
      e = new pc.Entity('earth-spear');
      const m = createWeaponModel('spear');
      m.setLocalEulerAngles(0, 0, 180);   // 手に持つ時と同じ向き（刃が下）
      e.addChild(m);
      app.root.addChild(e);
      spearEnts.push(e);
    }
    e.enabled = true;
    return e;
  };
  const handOf = (f, out) => views.get(f)?.handPos?.(out) || out.set(f.x, yOf(f) + 1.3, f.z);
  const flyerOf = (f) => flyers.find((F) => F.f === f);
  const dropFlyer = (F) => { const i = flyers.indexOf(F); if (i >= 0) { F.ent.enabled = false; flyers.splice(i, 1); } };
  const falls = [];    // 降ってくる岩の槍 { x, y, z, t, fall, top }
    /** 前へ走る岩の槍（地穿）・まわりに立つ岩の槍（千岩・千槍・岩獄）。delay は先へ行くほど遅く */
  function spikeLine(x, y, z, yaw, len, life) {
    const fx0 = -Math.sin(yaw * DEGR), fz0 = -Math.cos(yaw * DEGR), n = Math.max(4, Math.round(len / 0.9));
    for (let i = 0; i < n; i++) {
      const d = 0.9 + (i / n) * len, side = (rnd() - 0.5) * 0.7;
      spike(x + fx0 * d - fz0 * side, y, z + fz0 * d + fx0 * side, 0.26 + rnd() * 0.12 + (i / n) * 0.12, 0.9 + rnd() * 0.5 + (i / n) * 0.9, 0.2 + rnd() * 0.15, Math.atan2(fz0, fx0), 1.0, d / 26);
    }
    const pts = [];
    for (let j = 0; j <= 6; j++) { const u = j / 6, side = j === 0 ? 0 : (rnd() - 0.5) * 0.5; pts.push({ x: x + fx0 * (0.6 + len * u) - fz0 * side, y: y + 0.06, z: z + fz0 * (0.6 + len * u) + fx0 * side }); }
    cracks.push({ pts, t: 0, life: 1.1, c: CRACK, grow: len / 26 });
  }
  function spikeRing(x, y, z, R, life) {
    const n = Math.max(8, Math.round((2 * Math.PI * R * 0.7) / 1.4));
    for (let k = 0; k < n; k++) {
      const th = (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.3, r = R * (0.55 + rnd() * 0.4);
      spike(x + Math.cos(th) * r, y, z + Math.sin(th) * r, 0.3 + rnd() * 0.15, 1.1 + rnd() * 0.8, 0.15 + rnd() * 0.2, th, life, r / 22);
    }
    crack(x, y, z, 7, R, CRACK, life);
  }
  /** 地から岩のかけらと砂煙 */
  function rubble(x, y, z, n, sp, up = 4) {
    for (let k = 0; k < n; k++) chip(x, y + 0.15, z, (rnd() - 0.5) * sp, 1.5 + rnd() * up, (rnd() - 0.5) * sp, 0.8 + rnd() * 0.6, 0.04 + rnd() * 0.07, rockCol(), y);
  }
  combat.on('earthArt', (e) => {
    const f = e.fighter, y = e.y ?? yOf(f), ph = e.phase;
    if (e.art === 'spikes') {
      // 地穿（前へ）・千岩（まわり）。コンボの締め（wide）はまわり全部・遠くまで
      if (e.arc >= 300) spikeRing(e.x, y, e.z, e.reach, 1.1);
      else spikeLine(e.x, y, e.z, e.dir, e.reach, 1.0);
      fx.glow(e.x, y + 0.4, e.z, 2.4, 0.25, AMB);
      rubble(e.x, y, e.z, 14, 4);
      dust?.burst({ x: e.x, y, z: e.z, lift: 0.2 });
      return;
    }
    if (ph === 'start') {
      fx.glow(e.x, y + 1.0, e.z, 1.8, 0.25, AMB);
      for (let i = 0; i < 10; i++) burstSpark(e.x, y + 0.9, e.z, i % 2 ? AMB2 : AMB, 3);
      if (e.art === 'vault') return;
    }
    if (e.art === 'crack' && ph === 'crack') {
      // 地割れ：琥珀に光る割れ目が走り、その上に低い岩の槍が次々に立つ
      if (e.pts?.length) {
        cracks.push({ pts: e.pts.map((p) => ({ x: p.x, y: p.y + 0.06, z: p.z })), t: 0, life: 1.6, c: CRACK, grow: e.len / e.speed });
        cracks.push({ pts: e.pts.map((p, j) => ({ x: p.x + (j ? (rnd() - 0.5) * 0.5 : 0), y: p.y + 0.06, z: p.z + (j ? (rnd() - 0.5) * 0.5 : 0) })), t: 0, life: 1.3, c: CRACK2, grow: e.len / e.speed });
        for (let j = 1; j < e.pts.length; j++) {
          const p = e.pts[j], d = (j / (e.pts.length - 1)) * e.len;
          spike(p.x + (rnd() - 0.5) * 0.6, p.y, p.z + (rnd() - 0.5) * 0.6, 0.22 + rnd() * 0.1, 0.55 + rnd() * 0.45, 0.25, rnd() * 6.28, 0.9, d / e.speed);
        }
      }
      fx.glow(e.x, y + 0.3, e.z, 2.4, 0.25, AMB);
      rubble(e.x, y, e.z, 12, 3);
      dust?.burst({ x: e.x, y, z: e.z, lift: 0.15 });
    } else if (e.art === 'crack' && ph === 'hit') {
      const t = e.target;
      if (t) {
        // 足が止まった敵：足もとを岩が掴む（内へ傾いた低い岩 3 本）
        if (e.pinned) for (let k = 0; k < 3; k++) { const th = (k / 3) * Math.PI * 2 + rnd(); spike(t.x + Math.cos(th) * 0.45, yOf(t), t.z + Math.sin(th) * 0.45, 0.16, 0.7, -0.35, th, 1.2, 0); }
        rubble(t.x, yOf(t), t.z, 10, 3, 5);
        fx.glow(t.x, yOf(t) + 0.6, t.z, 1.4, 0.2, AMB);
      }
    } else if (e.art === 'vault') {
      if (ph === 'plant') {
        rubble(e.x, y, e.z, 8, 2, 2);
        dust?.burst({ x: e.x, y, z: e.z, lift: 0.1 });
      } else if (ph === 'land') {
        rubble(e.x, y, e.z, 12, 3, 2.5);
        fx.ring(e.x, y + 0.05, e.z, 2.4, 0.3, AMB, 1.6);
        dust?.burst({ x: e.x, y, z: e.z, lift: 0.15 });
      } else if ((ph === 'thrust' || ph === 'stab') && e.target) {
        const t = e.target;
        fx.glow(t.x, yOf(t) + 1.1, t.z, 1.6, 0.2, AMB2);
        for (let i = 0; i < 14; i++) burstSpark(t.x, yOf(t) + 1.1, t.z, i % 2 ? AMB2 : AMB, 5);
      }
    } else if (e.art === 'spear') {
      if (ph === 'throw') {
        const old = flyerOf(f);
        if (old) dropFlyer(old);
        const t = e.target, r = (e.dir ?? f.yaw) * DEGR;
        flyers.push({ f, ent: takeSpear(), mode: 'throw', x: e.x, y: e.y, z: e.z, dx: -Math.sin(r), dy: 0, dz: -Math.cos(r), target: t, t: 0, speed: e.speed || 30, went: 0 });
        fx.glow(e.x, e.y, e.z, 1.2, 0.2, AMB2);
      } else if (ph === 'stick') {
        const F = flyerOf(f), t = e.target;
        if (F && t) { F.mode = 'stuck'; F.target = t; F.ox = e.x - t.x; F.oy = e.y - yOf(t); F.oz = e.z - t.z; }
        fx.glow(e.x, e.y, e.z, 1.8, 0.25, AMB2);
        for (let i = 0; i < 16; i++) burstSpark(e.x, e.y, e.z, i % 2 ? AMB2 : AMB, 6);
        rubble(e.x, e.y - 1, e.z, 6, 3, 2);
      } else if (ph === 'miss') {
        const F = flyerOf(f);
        if (F) { F.mode = 'hang'; F.x = e.x; F.y = e.y; F.z = e.z; }
      } else if (ph === 'pull') {
        const F = flyerOf(f);
        if (F) { F.mode = 'back'; F.t = 0; F.at = e.catchAt || 0.4; F.from = { x: F.x, y: F.y, z: F.z }; F.hooked = e.target || null; }
        fx.glow(f.x, yOf(f) + 1.3, f.z, 1.4, 0.2, AMB);
      } else if (ph === 'catch') {
        const F = flyerOf(f);
        if (F) dropFlyer(F);
        for (let i = 0; i < 8; i++) burstSpark(e.x, y + 1.3, e.z, AMB2, 3);
      }
    } else if (e.art === 'quake' && ph === 'slam') {
      // 大地割：まわりへ走る地割れ（9 本）と、その上に突き上がる岩の槍・大きな輪・砂煙
      for (const pts of e.rays || []) {
        cracks.push({ pts: pts.map((p) => ({ x: p.x, y: p.y + 0.06, z: p.z })), t: 0, life: 2.0, c: CRACK, grow: e.radius / e.speed });
        for (let j = 1; j < pts.length; j++) {
          const p = pts[j], d = (j / (pts.length - 1)) * e.radius;
          if (rnd() < 0.7) spike(p.x + (rnd() - 0.5) * 0.5, p.y, p.z + (rnd() - 0.5) * 0.5, 0.25 + rnd() * 0.15, 0.8 + rnd() * 0.9, 0.3, rnd() * 6.28, 1.3, d / e.speed);
        }
      }
      crack(e.x, y, e.z, 6, 2.2, CRACK2, 1.4);
      fx.glow(e.x, y + 0.5, e.z, 5, 0.35, AMB);
      fx.ring(e.x, y + 0.05, e.z, e.radius + 0.5, 0.5, CRACK, 1.2);
      fx.ring(e.x, y + 0.1, e.z, e.radius * 0.6, 0.35, CRACK2, 1.4);
      rubble(e.x, y, e.z, 40, 9, 8);
      dust?.burst({ x: e.x, y, z: e.z, lift: 0.3 });
    } else if (e.art === 'fort' && ph === 'raise') {
      // 岩城：輪に並ぶ岩の壁（壁ごとに、岩壁より少ない岩の槍）
      for (const w of e.walls || []) raiseFortWall(w);
      crack(e.x, y, e.z, 12, e.radius, CRACK, 1.6);
      fx.glow(e.x, y + 0.8, e.z, 4, 0.35, AMB);
      fx.ring(e.x, y + 0.05, e.z, e.radius, 0.45, CRACK, 1.2);
      dust?.burst({ x: e.x, y, z: e.z, lift: 0.35 });
    } else if (e.art === 'sky') {
      if (ph === 'throw') {
        const old = flyerOf(f);
        if (old) dropFlyer(old);
        flyers.push({ f, ent: takeSpear(), mode: 'sky', x: e.x, y: e.y, z: e.z, t: 0, life: Math.max(0.3, (e.catchAt || 1.05) - 0.38), from: { x: e.x, y: e.y, z: e.z } });
        fx.glow(e.x, e.y + 1, e.z, 2, 0.25, AMB2);
        // 降らせる所の地面に、琥珀の輪（もうすぐ降る）
        fx.ring(e.cx, e.cy + 0.05, e.cz, e.radius, 0.5, AMB, 1.2, true);
      } else if (ph === 'drop') {
        falls.push({ x: e.x, y, z: e.z, t: 0, fall: e.fall || 0.3, top: 10 + rnd() * 3, ox: (rnd() - 0.5) * 2.4, oz: (rnd() - 0.5) * 2.4 });
      } else if (ph === 'catch') {
        const F = flyerOf(f);
        if (F) dropFlyer(F);
        for (let i = 0; i < 10; i++) burstSpark(e.x, y + 1.6, e.z, AMB2, 3);
      }
    }
  });
  /** 岩城の壁 1 枚：岩壁と同じ岩の槍を、少なめに（2 列と根もと） */
  function raiseFortWall(w) {
    const rx = Math.cos(w.yaw * DEGR), rz = -Math.sin(w.yaw * DEGR), fx0 = -Math.sin(w.yaw * DEGR), fz0 = -Math.cos(w.yaw * DEGR);
    const list = [], life = w.life + 0.6;
    const row = (n, back, rMin, rAdd, hMin, hAdd) => {
      for (let i = 0; i < n; i++) {
        const v = -w.half + ((i + 0.5) / n) * w.half * 2 + (rnd() - 0.5) * 0.12, d = back + (rnd() - 0.5) * 0.15;
        list.push(spike(w.x + rx * v - fx0 * d, w.y, w.z + rz * v - fz0 * d, rMin + rnd() * rAdd, w.height * (hMin + rnd() * hAdd), 0.06 * rnd(), rnd() * Math.PI * 2, life, rnd() * 0.12));
      }
    };
    row(4, -0.1, 0.55, 0.15, 0.88, 0.25);
    row(3, 0.3, 0.6, 0.15, 0.6, 0.2);
    row(2, 0.08, 0.85, 0.15, 0.4, 0.15);
    wallRocks.set(w, list);
    rubble(w.x, w.y, w.z, 4, 3, 4);
  }
  /** 毎フレーム：飛ぶ斧槍・岩の鎖・降ってくる岩の槍 */
  function updateEarthArts(dt) {
    for (let i = flyers.length - 1; i >= 0; i--) {
      const F = flyers[i], f = F.f, a = f.action;
      // 技が終わった（途切れた）ら消す
      if (!f.alive || a?.kind !== 'art' || (a.art !== 'spear' && a.art !== 'sky')) { dropFlyer(F); continue; }
      F.t += dt;
      const hand = handOf(f, tmp), hx = hand.x, hy = hand.y, hz = hand.z;
      if (F.mode === 'throw') {
        const t = F.target;
        const gx = t ? t.x : F.x + F.dx, gy = t ? yOf(t) + 1.15 : F.y, gz = t ? t.z : F.z + F.dz;
        const dx = gx - F.x, dy = gy - F.y, dz = gz - F.z, d = Math.hypot(dx, dy, dz) || 1, step = Math.min(d, F.speed * dt);
        if (t) { F.dx = dx / d; F.dy = dy / d; F.dz = dz / d; }
        F.x += F.dx * step; F.y += F.dy * step; F.z += F.dz * step;
      } else if (F.mode === 'stuck' && F.target) {
        const t = F.target;
        F.x = t.x + F.ox; F.y = yOf(t) + F.oy; F.z = t.z + F.oz;
      } else if (F.mode === 'back') {
        // 戻る：引かれる敵に刺さったまま、または宙から手もとへ
        const t = F.hooked;
        const u = Math.min(1, F.t / Math.max(0.1, F.at)), e = u * u;
        if (t && t.alive) { F.x = t.x + (F.ox || 0); F.y = yOf(t) + (F.oy ?? 1.15); F.z = t.z + (F.oz || 0); if (u > 0.55) { const k = (u - 0.55) / 0.45; F.x += (hx - F.x) * k; F.y += (hy - F.y) * k; F.z += (hz - F.z) * k; } }
        else { F.x = F.from.x + (hx - F.from.x) * e; F.y = F.from.y + (hy - F.from.y) * e; F.z = F.from.z + (hz - F.from.z) * e; }
        const dx = F.x - hx, dy = F.y - hy, dz = F.z - hz, d = Math.hypot(dx, dy, dz) || 1;
        F.dx = dx / d; F.dy = dy / d; F.dz = dz / d;
      }
      if (F.mode === 'sky') {
        // 空へ回りながら上がり、落ちてきて手に戻る
        const u = Math.min(1, F.t / F.life), top = 11;
        F.x = F.from.x + (hx - F.from.x) * u; F.z = F.from.z + (hz - F.from.z) * u;
        F.y = F.from.y + (hy - F.from.y) * u + top * 4 * u * (1 - u);
        const spin = F.t * 14;
        F.ent.setPosition(F.x, F.y, F.z);
        F.ent.setEulerAngles(spin / DEGR, f.yaw, 0);
      } else {
        F.ent.setPosition(F.x, F.y, F.z);
        // 斧槍の穂先（模型の -Z）を進む向きへ（戻る時は、手もとと逆の向き＝石突きが手の方）
        tmp.set(F.x + F.dx, F.y + F.dy, F.z + F.dz);
        F.ent.lookAt(tmp);
      }
      // 岩の鎖：手もとから斧槍まで（投げてから戻るまで。琥珀に光る輪のつながり）
      if (F.mode !== 'sky') {
        const ex = F.mode === 'back' || F.mode === 'stuck' || F.mode === 'hang' || F.mode === 'throw';
        if (ex) {
          const dx = F.x - hx, dy = F.y - hy, dz = F.z - hz, L = Math.hypot(dx, dy, dz);
          const n = Math.max(2, Math.round(L / 0.32)), sag = Math.min(0.6, L * 0.05) * (F.mode === 'back' ? 0.3 : 1);
          let px = hx, py = hy, pz = hz;
          for (let j = 1; j <= n; j++) {
            const u = j / n, x = hx + dx * u, yv = hy + dy * u - sag * 4 * u * (1 - u), z = hz + dz * u;
            const k = 0.8 + 0.2 * Math.sin(time * 12 + j);
            segment(px, py, pz, x, yv, z, j % 2 ? 0.09 : 0.06, AMB[0] * k * 0.8, AMB[1] * k * 0.8, AMB[2] * k * 0.8);
            px = x; py = yv; pz = z;
          }
          if (rnd() < dt * 12) chip(hx + dx * rnd(), hy + dy * rnd(), hz + dz * rnd(), (rnd() - 0.5), 0.5, (rnd() - 0.5), 0.5, 0.03, rockCol(), yOf(f) - 2);
        }
      }
    }
    // 降ってくる岩の槍：空から地へ、琥珀の筋を引いて落ち、地に刺さると岩の槍が立つ
    for (let i = falls.length - 1; i >= 0; i--) {
      const D = falls[i];
      D.t += dt;
      const u = Math.min(1, D.t / D.fall);
      const x = D.x + D.ox * (1 - u), z = D.z + D.oz * (1 - u), yy = D.y + D.top * (1 - u);
      if (u < 1) {
        segment(x, yy + 1.6, z, x, yy, z, 0.3, 0.4, 0.33, 0.25);
        segment(x, yy + 3.2, z, x, yy + 0.4, z, 0.1, AMB[0] * 0.8, AMB[1] * 0.8, AMB[2] * 0.8);
        continue;
      }
      falls.splice(i, 1);
      spike(D.x, D.y, D.z, 0.2 + rnd() * 0.08, 1.4 + rnd() * 0.6, (rnd() - 0.5) * 0.4, rnd() * 6.28, 1.6, 0);
      rubble(D.x, D.y, D.z, 6, 3, 3);
      fx.glow(D.x, D.y + 0.4, D.z, 1.4, 0.18, AMB);
      crack(D.x, D.y, D.z, 3, 1.0, AMB, 0.8);
    }
  }

  // ---- 紅焔鎚王の特殊・特式（2026-12-30 の 10 回目。game/hero-arts.js と hero-moves.js の fireArt）----
  //   技の炎（技の表の flames）：跳碎・灼溜＝叩いた所が爆ぜる・天墜＝まわりへ炎の輪・炎渦＝体のまわりを回る炎・噴火＝前へ並んで噴き上がる炎
  //   焦背・灼背＝鎚を突いた所と降りた所の溶けた割れ目・咆焔＝体から吹き上がる炎と押し返す輪（炎の中の矢は燃え落ちる）・
  //   炎走・焔獄走＝足もとから引く炎の尾とかち上げの火柱・大爆炎＝だんだん大きく爆ぜる 3 つ・天焔＝天まで昇る炎の柱と広がる炎の輪。
  //   焔獄走の炎の壁は miracle-fx.js（地面の火と同じ炎の舌）。見た目は出来事で動かす（親と子で同じに見える）
  // 溶けた割れ目は足し合わせで光るので、明るい地面の上では白っぽく見えた（撮って見た）。濃い橙にする
  const LAVA = [0.9, 0.32, 0.05], LAVA2 = [0.95, 0.5, 0.12], EMB = [1, 0.38, 0.06], EMB2 = [1, 0.62, 0.2];
  /** 一瞬の炎（miracle-fx.js の炎の舌を借りる。火の粉だけでは金の粒に見えた） */
  const fl = (x, y, z, w, h, life, delay = 0) => flare?.(x, y, z, w, h, life, delay);
  /** まわり r0〜r1 m に n 枚の一瞬の炎（遠いほど遅れて立つ＝speed m/秒で広がる） */
  const flareRing = (x, y, z, n, r0, r1, h, life, speed = 0) => {
    for (let i = 0; i < n; i++) {
      const th = (i / n) * 6.28 + rnd() * 0.5, r = r0 + (r1 - r0) * rnd();
      fl(x + Math.cos(th) * r, y, z + Math.sin(th) * r, 0.85 + rnd() * 0.3, h * (0.75 + rnd() * 0.5), life * (0.8 + rnd() * 0.4), speed ? r / speed : rnd() * 0.05);
    }
  };
  const ember = (x, y, z, vx, vy, vz, life, s, grav = -1) => fx.spark(x, y, z, vx, vy, vz, life, s, rnd() < 0.5 ? EMB : EMB2, { grav, drag: 0.7 });
  /** 焦げた礫と、溶けた欠片 */
  const scorch = (x, y, z, n, sp, up = 5) => { for (let k = 0; k < n; k++) chip(x, y + 0.2, z, (rnd() - 0.5) * sp, 2 + rnd() * up, (rnd() - 0.5) * sp, 0.8 + rnd() * 0.6, 0.04 + rnd() * 0.06, rnd() < 0.5 ? [0.25, 0.12, 0.08] : LAVA, y); };
  /** 地から噴き上がる炎（爆炎と同じ blasts。delay 秒後に・n は 1 フレームの粒の数） */
  const geyser = (x, y, z, r, life, delay = 0, n = 4) => blasts.push({ x, y, z, r, t: -delay, life, n });
  /** 溶けた割れ目の線（p から前へ len m。grow 秒で伸びる） */
  function lavaLine(x, y, z, yaw, len, life, grow) {
    const fx0 = -Math.sin(yaw * DEGR), fz0 = -Math.cos(yaw * DEGR), pts = [];
    for (let j = 0; j <= 7; j++) { const u = j / 7, side = j === 0 ? 0 : (rnd() - 0.5) * 0.5; pts.push({ x: x + fx0 * (0.5 + len * u) - fz0 * side, y: y + 0.06, z: z + fz0 * (0.5 + len * u) + fx0 * side }); }
    cracks.push({ pts, t: 0, life, c: LAVA, grow });
  }
  // 天焔の炎の柱（紅蓮崩天と同じ筒。2 本まで。出ている間だけ描画命令が 2 つ増える）
  const artPillars = Array.from({ length: 2 }, () => ({ a: makeEnt(pillarMesh, fireMat([1.0, 0.26, 0.04], 0.95), 'art-fire-a'),
    b: makeEnt(pillarMesh, fireMat([1.0, 0.55, 0.12], 0.7), 'art-fire-b'), busy: false }));
  const pillarActs = [];   // { p, x, y, z, t, life, R }
  combat.on('fireArt', (e) => {
    const f = e.fighter, y = e.y ?? yOf(f), ph = e.phase, yaw = e.dir ?? f.yaw;
    const fx0 = -Math.sin(yaw * DEGR), fz0 = -Math.cos(yaw * DEGR);
    if (e.art === 'flames') {
      const R = e.reach || 2;
      if (ph === 'burst') {
        // 跳碎・灼溜：鎚の頭が落ちた所（1.4 m ほど前）が爆ぜる。溜めるほど大きい
        const k = 1 + (e.charge || 0) * 0.8, d = Math.min(R, 1.4), x = e.x + fx0 * d, z = e.z + fz0 * d;
        crack(x, y, z, 5, 1.5 * k, LAVA, 1.3);
        fx.glow(x, y + 0.5, z, 2.2 * k, 0.25, FIRE);
        fx.ring(x, y + 0.05, z, 1.8 * k, 0.3, FIRE, 1.8);
        for (let n = 0; n < 16 * k; n++) ember(x + (rnd() - 0.5) * 0.6, y + 0.15, z + (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 4, 3 + rnd() * 5, (rnd() - 0.5) * 4, 0.4 + rnd() * 0.4, 0.06 + rnd() * 0.07, 4);
        scorch(x, y, z, 10, 5);
        geyser(x, y, z, 1.1 * k, 0.4);
        flareRing(x, y, z, Math.round(4 * k), 0, 0.6 * k, 1.9 * k, 0.5);
        dust?.burst({ x, y, z, lift: 0.15 });
      } else if (ph === 'ring') {
        // 天墜：落ちた所からまわりへ炎の輪
        crack(e.x, y, e.z, 8, R, LAVA, 1.5);
        fx.glow(e.x, y + 0.6, e.z, 3.2, 0.3, FIRE);
        fx.ring(e.x, y + 0.05, e.z, R + 0.4, 0.4, FIRE, 2.2);
        fx.ring(e.x, y + 0.3, e.z, R * 0.6, 0.3, LAVA2, 1.8);
        for (let n = 0; n < 28; n++) { const th = rnd() * 6.28, r = R * (0.4 + rnd() * 0.6); ember(e.x + Math.cos(th) * r, y + 0.1, e.z + Math.sin(th) * r, Math.cos(th) * 2, 2 + rnd() * 4, Math.sin(th) * 2, 0.4 + rnd() * 0.4, 0.06 + rnd() * 0.07, 3); }
        scorch(e.x, y, e.z, 14, 7);
        flareRing(e.x, y, e.z, 12, R * 0.5, R * 0.95, 1.6, 0.6, 14);
        dust?.burst({ x: e.x, y, z: e.z, lift: 0.2 });
      } else if (ph === 'swirl') {
        // 炎渦：体のまわりを回る炎（2 振り目は逆回り）
        const s = e.n ? -1 : 1;
        for (let n = 0; n < 34; n++) {
          const th = (n / 34) * 6.28, r = R * (0.55 + rnd() * 0.3), hy = 0.4 + rnd() * 1.1;
          ember(e.x + Math.cos(th) * r, y + hy, e.z + Math.sin(th) * r, -Math.sin(th) * 6 * s, 0.6 + rnd() * 1.4, Math.cos(th) * 6 * s, 0.3 + rnd() * 0.25, 0.07 + rnd() * 0.06);
        }
        fx.ring(e.x, y + 0.9, e.z, R, 0.3, FIRE, 2.0);
        fx.glow(e.x, y + 1, e.z, 2.6, 0.22, FIRE);
        // 鎚の頭が通った順に、まわりの地面から炎が立つ（回る向きに追いかける）
        const th0 = Math.atan2(fz0, fx0);
        for (let n = 0; n < 10; n++) { const th = th0 + s * (n / 10) * 6.28, r = R * (0.6 + rnd() * 0.25); fl(e.x + Math.cos(th) * r, y, e.z + Math.sin(th) * r, 0.9, 1.2 + rnd() * 0.5, 0.35, (n / 10) * 0.2); }
      } else if (ph === 'pillars') {
        // 噴火：前へ走る溶けた割れ目と、その上に次々に噴き上がる炎
        lavaLine(e.x, y, e.z, yaw, R, 1.4, R / 20);
        for (let i = 0; i < 5; i++) {
          const d = 1.2 + (i / 4) * (R - 1.2), side = (rnd() - 0.5) * 0.5, x = e.x + fx0 * d - fz0 * side, z = e.z + fz0 * d + fx0 * side;
          geyser(x, y, z, 0.8 + i * 0.1, 0.55, d / 20, 4);
          fl(x, y, z, 1.0, 2.4 + i * 0.2, 0.6, d / 20);
          fl(x + (rnd() - 0.5) * 0.6, y, z + (rnd() - 0.5) * 0.6, 0.8, 1.5, 0.5, d / 20 + 0.04);
          if (i === 4) fx.glow(x, y + 1, z, 2.4, 0.4, FIRE);
        }
        scorch(e.x + fx0 * 1.5, y, e.z + fz0 * 1.5, 8, 4);
      }
      return;
    }
    if (ph === 'start') {
      // どの技も、始めに体から火の粉が散る
      fx.glow(e.x, y + 1.0, e.z, 1.8, 0.25, FIRE);
      for (let i = 0; i < 12; i++) burstSpark(e.x, y + 0.9, e.z, i % 2 ? EMB2 : EMB, 3);
      if (e.art === 'rush' || e.art === 'hell') { scorch(e.x, y, e.z, 6, 3, 2); dust?.burst({ x: e.x, y, z: e.z, lift: 0.1 }); }
      return;
    }
    if (e.art === 'crush') {
      // 焦背・灼背：鎚を地に突いて跳び越え、背中へ叩き潰す
      if (ph === 'plant') {
        crack(e.x, y, e.z, 4, 1.0, LAVA, 1.0);
        scorch(e.x, y, e.z, 8, 2, 2);
        geyser(e.x, y, e.z, 0.6, 0.3);
        flareRing(e.x, y, e.z, 2, 0, 0.3, 1.3, 0.4);
      } else if (ph === 'land') {
        crack(e.x, y, e.z, 6, 2.2, LAVA, 1.3);
        fx.ring(e.x, y + 0.05, e.z, 2.4, 0.3, FIRE, 1.6);
        flareRing(e.x, y, e.z, 5, 0.5, 1.4, 1.5, 0.5, 10);
        scorch(e.x, y, e.z, 10, 3, 2.5);
        dust?.burst({ x: e.x, y, z: e.z, lift: 0.15 });
      } else if ((ph === 'thrust' || ph === 'stab') && e.target) {
        const t = e.target;
        fx.glow(t.x, yOf(t) + 1.1, t.z, 2.0, 0.25, FIRE);
        for (let i = 0; i < 18; i++) burstSpark(t.x, yOf(t) + 1.1, t.z, i % 2 ? EMB2 : EMB, 6);
        geyser(t.x, yOf(t), t.z, 0.7, 0.35);
        flareRing(t.x, yOf(t), t.z, 3, 0.2, 0.6, 2.0, 0.5);
      }
    } else if (e.art === 'roar') {
      if (ph === 'burst') {
        // 咆焔：体から炎が吹き上がり、まわりへ押し返す炎の輪
        fx.glow(e.x, y + 1.2, e.z, 5, 0.4, FIRE);
        fx.ring(e.x, y + 0.1, e.z, e.radius + 0.6, 0.45, FIRE, 2.6);
        fx.ring(e.x, y + 1.2, e.z, e.radius * 0.75, 0.4, LAVA2, 2.2);
        for (let n = 0; n < 40; n++) {
          const th = rnd() * 6.28, sp = 5 + rnd() * 6;
          ember(e.x + Math.cos(th) * 0.5, y + 0.3 + rnd() * 1.6, e.z + Math.sin(th) * 0.5, Math.cos(th) * sp, 1 + rnd() * 3, Math.sin(th) * sp, 0.45 + rnd() * 0.35, 0.07 + rnd() * 0.08, 0);
        }
        geyser(e.x, y, e.z, 1.4, 0.9, 0, 6);
        crack(e.x, y, e.z, 7, e.radius * 0.7, LAVA, 1.2);
        flareRing(e.x, y, e.z, 16, 0.8, e.radius * 0.95, 2.3, 0.8, 12);
        dust?.burst({ x: e.x, y, z: e.z, lift: 0.25 });
      } else if (ph === 'burnShot') {
        // 炎の中で燃え落ちた矢・飛ぶ奇跡
        fx.glow(e.x, e.y, e.z, 1.0, 0.2, FIRE);
        for (let i = 0; i < 10; i++) ember(e.x, e.y, e.z, (rnd() - 0.5) * 2, rnd() * 2, (rnd() - 0.5) * 2, 0.3 + rnd() * 0.3, 0.04 + rnd() * 0.03, 2);
        chip(e.x, e.y, e.z, (rnd() - 0.5) * 1.5, 1, (rnd() - 0.5) * 1.5, 0.8, 0.05, [0.12, 0.09, 0.07], e.y - 2);
      }
    } else if (e.art === 'rush' || e.art === 'hell') {
      if (ph === 'pass' && e.target) {
        const t = e.target;
        fx.glow(t.x, yOf(t) + 1.0, t.z, 1.6, 0.2, FIRE);
        for (let i = 0; i < 12; i++) burstSpark(t.x, yOf(t) + 1.0, t.z, i % 2 ? EMB2 : EMB, 5);
      } else if (ph === 'upper') {
        // かち上げ：前に噴き上がる火柱
        const d = Math.min(1.4, e.reach || 2), x = e.x + fx0 * d, z = e.z + fz0 * d;
        geyser(x, y, z, 1.0, 0.6, 0, 7);
        fx.glow(x, y + 1.2, z, 3, 0.3, FIRE);
        for (let n = 0; n < 24; n++) ember(x + (rnd() - 0.5) * 0.8, y + 0.2, z + (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 2, 7 + rnd() * 6, (rnd() - 0.5) * 2, 0.5 + rnd() * 0.4, 0.07 + rnd() * 0.07, 2);
        crack(x, y, z, 5, 1.6, LAVA, 1.2);
        scorch(x, y, z, 8, 3, 6);
        fl(x, y, z, 1.1, 3.4, 0.55);
        flareRing(x, y, z, 4, 0.3, 0.9, 2.0, 0.5);
      }
    } else if (e.art === 'wall' && ph === 'burn' && e.target) {
      const t = e.target;
      for (let i = 0; i < 8; i++) burstSpark(t.x, yOf(t) + 0.9, t.z, i % 2 ? EMB2 : EMB, 4);
    } else if (e.art === 'blast3' && ph === 'boom') {
      // 大爆炎：だんだん大きく爆ぜる（3 打目がいちばん大きい）
      const R = e.radius, big = e.n === 2;
      crack(e.x, y, e.z, big ? 9 : 6, R, LAVA, big ? 1.8 : 1.3);
      crack(e.x, y, e.z, 5, R * 0.55, LAVA2, 1.0);
      fx.glow(e.x, y + 0.7, e.z, R * 1.6, 0.35, FIRE);
      fx.ring(e.x, y, e.z, R + 0.4, 0.4, FIRE, 2.2);
      if (big) fx.ring(e.x, y + 0.4, e.z, R * 0.7, 0.35, LAVA2, 2.0);
      for (let n = 0; n < (big ? 40 : 24); n++) ember(e.x + (rnd() - 0.5) * 1.2, y + 0.15, e.z + (rnd() - 0.5) * 1.2, (rnd() - 0.5) * R * 2, 4 + rnd() * 7, (rnd() - 0.5) * R * 2, 0.5 + rnd() * 0.5, 0.07 + rnd() * 0.09, 5);
      scorch(e.x, y, e.z, big ? 26 : 14, R * 2.4);
      geyser(e.x, y, e.z, R, big ? 0.7 : 0.5, 0, big ? 8 : 5);
      flareRing(e.x, y, e.z, big ? 12 : 7, R * 0.25, R * 0.85, big ? 2.6 : 1.7, big ? 0.7 : 0.5, 15);
      dust?.burst({ x: e.x, y, z: e.z, lift: big ? 0.3 : 0.2 });
    } else if (e.art === 'pillar' && ph === 'rise') {
      // 天焔：天まで昇る炎の柱と、まわりへ広がる炎の輪・溶けた割れ目
      const p = artPillars.find((it) => !it.busy);
      if (p) { p.busy = true; p.a.e.enabled = true; p.b.e.enabled = true; pillarActs.push({ p, x: e.x, y, z: e.z, t: 0, life: e.life || 3 }); }
      crack(e.x, y, e.z, 12, e.radius, LAVA, 2.4);
      crack(e.x, y, e.z, 6, e.radius * 0.5, LAVA2, 1.6);
      fx.glow(e.x, y + 2, e.z, 9, 0.5, FIRE);
      fx.ring(e.x, y + 0.05, e.z, e.radius + 0.5, Math.max(0.3, e.radius / (e.speed || 18)), FIRE, 2.6, true);
      fx.ring(e.x, y + 0.8, e.z, e.radius * 0.7, 0.5, LAVA2, 2.2);
      for (let n = 0; n < 50; n++) { const th = rnd() * 6.28, sp = 4 + rnd() * 8; ember(e.x + Math.cos(th) * 1.2, y + 0.2, e.z + Math.sin(th) * 1.2, Math.cos(th) * sp, 2 + rnd() * 5, Math.sin(th) * sp, 0.6 + rnd() * 0.5, 0.08 + rnd() * 0.09, 3); }
      scorch(e.x, y, e.z, 30, 10, 8);
      flareRing(e.x, y, e.z, 18, 1.5, e.radius, 2.0, 0.7, e.speed || 18);
      dust?.burst({ x: e.x, y, z: e.z, lift: 0.35 });
    }
  });
  /** 毎フレーム：天焔の炎の柱・咆焔の炎・炎走と焔獄走の炎の尾 */
  function updateFireArts(dt) {
    for (let i = pillarActs.length - 1; i >= 0; i--) {
      const P = pillarActs[i];
      P.t += dt;
      const up = Math.min(1, P.t / 0.35), end = Math.max(0, (P.t - (P.life - 0.6)) / 0.6);
      const H = lerp(1.5, 16, ease(up)) * (1 + end * 0.3), sc = lerp(0.8, 1.6, ease(up)) * (1 + end * 0.8), fade = 1 - ease(Math.min(1, end));
      for (const [it, dir, sp] of [[P.p.a, 1, 420], [P.p.b, -1, 300]]) {
        it.e.setPosition(P.x, P.y - 0.05, P.z);
        it.e.setLocalScale(sc * (dir > 0 ? 1 : 0.75), H * (dir > 0 ? 1 : 0.9), sc * (dir > 0 ? 1 : 0.75));
        it.e.setEulerAngles(0, time * sp * dir, 0);
        it.mat.emissiveMapOffset.set(0, -time * 3); it.mat.opacityMapOffset.set(0, -time * 3);
        it.mat.opacity = (dir > 0 ? 0.95 : 0.7) * fade * Math.min(1, P.t / 0.12);
        it.mat.update();
      }
      if (fade > 0.05) {
        for (let n = 0; n < 3; n++) { const th = rnd() * 6.28, r = sc * (0.5 + rnd() * 0.6); ember(P.x + Math.cos(th) * r, P.y + rnd() * H * 0.6, P.z + Math.sin(th) * r, (rnd() - 0.5) * 1.5, 3 + rnd() * 4, (rnd() - 0.5) * 1.5, 0.5 + rnd() * 0.4, 0.06 + rnd() * 0.06); }
        fx.glow(P.x, P.y + 3, P.z, 4 * fade + 1, 1e-3, FIRE.map((c) => c * 0.6 * fade));
      }
      if (P.t >= P.life) { P.p.a.e.enabled = false; P.p.b.e.enabled = false; P.p.busy = false; pillarActs.splice(i, 1); }
    }
    for (const f of fighters) {
      const a = f.action;
      if (!f.alive || f.hidden || a?.kind !== 'art') continue;
      const y = yOf(f), fp = f === me && firstPerson();
      if (a.art === 'roar') {
        // 咆焔：炎を吹き上げている間（矢が燃え落ちる間）、体のまわりから炎が昇る
        const B = ARTS.roar.burn;
        if (a.t >= B[0] && a.t <= B[1] && dt > 0) {
          const k = 1 - (a.t - B[0]) / (B[1] - B[0]);
          for (let n = 0; n < 5; n++) { const th = rnd() * 6.28, r = (fp ? 1.2 : 0.4) + rnd() * 2.2; ember(f.x + Math.cos(th) * r, y + 0.1, f.z + Math.sin(th) * r, Math.cos(th) * 1.2, 3 + rnd() * 3 * k, Math.sin(th) * 1.2, 0.4 + rnd() * 0.3, 0.1 + rnd() * 0.1 * k); }
          if (rnd() < dt * 22) { const th = rnd() * 6.28, r = (fp ? 1.6 : 1.0) + rnd() * 2.6; fl(f.x + Math.cos(th) * r, y, f.z + Math.sin(th) * r, 0.9, (1.4 + rnd() * 0.8) * (0.5 + 0.5 * k), 0.35); }
          fx.glow(f.x, y + 1.2, f.z, 3 * k + 1, 1e-3, FIRE.map((c) => c * 0.6 * k));
        }
      } else if (a.art === 'rush' || a.art === 'hell') {
        // 炎走・焔獄走：突っ走る間、足もとから炎の尾
        const A = ARTS[a.art];
        if (a.t >= A.go[0] && a.t <= A.go[1] && dt > 0) {
          const bx = Math.sin((a.dir ?? f.yaw) * DEGR), bz = Math.cos((a.dir ?? f.yaw) * DEGR);
          for (let n = 0; n < (a.art === 'hell' ? 4 : 3); n++) {
            const back = rnd() * 0.8;
            ember(f.x + bx * back + (rnd() - 0.5) * 0.5, y + 0.1 + rnd() * 0.6, f.z + bz * back + (rnd() - 0.5) * 0.5, bx * 2 + (rnd() - 0.5), 1.5 + rnd() * 2.5, bz * 2 + (rnd() - 0.5), 0.35 + rnd() * 0.3, 0.08 + rnd() * 0.08);
          }
          if (!fp) fx.glow(f.x, y + 0.8, f.z, 2.2, 1e-3, FIRE.map((c) => c * 0.5));
          if (rnd() < dt * 16) fl(f.x + bx * (0.6 + rnd() * 0.6) + (rnd() - 0.5) * 0.5, y, f.z + bz * (0.6 + rnd() * 0.6) + (rnd() - 0.5) * 0.5, 0.8, 1.0 + rnd() * 0.6, 0.35);
        }
      }
    }
  }

  // ---- 天翔弓聖の特殊・特式（2026-12-30 の 12 回目。game/hero-arts.js と hero-moves.js の windArt）----
  //   技の風（技の表の gust）：風穿＝突いた先へ伸びる風の錐・旋斬＝回る体のまわりの風の輪／鷹眼・天眼＝目の光と、まわりへ広がる見る風の輪・舞う羽根／
  //   影矢・影連矢＝風をまとって飛ぶ矢（追う間の筋）・刺さった所の弾け・風になって移る間の渦（体は隠れる）と通った跡の筋／
  //   風翔・凌雲＝足もとから吹き上げる風・宙を飛ぶ間に後ろへ残る 2 本の筋・舞い落ちる木の葉／龍卷＝渦を巻く大きな竜巻の筒（2 枚）と、昇る渦の筋・巻き上がる木の葉と砂ぼこり。
  //   描画命令：竜巻の筒は立っている間だけ 2 つ（1 つの竜巻に 2 枚。同じ時に 2 つまで）。筋は線、粒は render/ult-fx.js の粒
  const W2 = [0.9, 1, 0.94], FEATHER = [0.96, 0.98, 0.94];
  const twistMesh = twisterMesh(device, (v) => 0.3 + 0.7 * Math.pow(v, 1.2), 40, 14, 2.4);
  // 外の筒は砂ぼこりの濃い灰緑（明るい空の前でも見える）、内の筒は明るい風の色（暗い所で見える）。
  //   （前は両方とも明るい緑で薄く、昼の空の前ではほとんど見えなかった）
  const artTwisters = Array.from({ length: 2 }, () => ({ a: makeEnt(twistMesh, waterMat([0.4, 0.47, 0.41], 0.85), 'art-twister-a'),
    b: makeEnt(twistMesh, waterMat([0.86, 0.97, 0.88], 0.6), 'art-twister-b'), busy: false }));
  const twistActs = [];   // { p, id, x, y, z, R, t, life, end }
  const streaks = [];     // { pts, t, life, w, c }：通った跡の風の筋
  const arrowLast = new WeakMap();   // 影矢の飛ぶ矢 → 前のフレームの所
  const unwound = new WeakSet();     // 刺さって風にほどけた矢（1 度だけ粒を出す）
  const airTrail = new Map();        // 宙を飛ぶ人 → [{x, y, z, yaw, t}]
  const leaf = (x, y, z, vx, vy, vz, life) => fx.spark(x, y, z, vx, vy, vz, life, 0.05 + rnd() * 0.04, rnd() < 0.6 ? leafCol() : W2, { grav: 1.5, drag: 0.5 });
  /** 広がる細い輪（線の輪。r1 m まで life 秒で広がって消える。w は線の太さ） */
  const waveRing = (x, y, z, r1, life, w, c) => streaks.push({ ring: true, x, y, z, r0: 0.4, r1, t: 0, life, w, c });
  const feather = (x, y, z) => fx.spark(x, y, z, (rnd() - 0.5) * 1.2, 0.4 + rnd() * 0.8, (rnd() - 0.5) * 1.2, 1.2 + rnd() * 0.8, 0.06 + rnd() * 0.03, FEATHER, { grav: 0.6, drag: 1.2 });
  /** まわりへ吹き出す風（輪と木の葉） */
  function windPuff(x, y, z, R, n = 14) {
    fx.ring(x, y + 0.1, z, R, 0.35, WIND, 2.0);
    fx.glow(x, y + 0.9, z, 1.6, 0.2, W2);
    for (let i = 0; i < n; i++) { const th = rnd() * 6.28, sp = 3 + rnd() * 4; leaf(x + Math.cos(th) * 0.4, y + 0.3 + rnd() * 1.2, z + Math.sin(th) * 0.4, Math.cos(th) * sp - Math.sin(th) * 2, 1 + rnd() * 2, Math.sin(th) * sp + Math.cos(th) * 2, 0.7 + rnd() * 0.5); }
  }
  combat.on('windArt', (e) => {
    const f = e.fighter, y = e.y ?? yOf(f), ph = e.phase, yaw = e.dir ?? f.yaw;
    const fx0 = -Math.sin(yaw * DEGR), fz0 = -Math.cos(yaw * DEGR);
    if (e.art === 'gust') {
      const R = e.reach || 1.8, hy = y + (e.lift || 0);
      if (ph === 'pierce') {
        // 風穿：短劍の先から前へ伸びる風の錐（3 本の筋が先で 1 つに）
        const ex = e.x + fx0 * (R + 1.6), ez = e.z + fz0 * (R + 1.6);
        for (let j = 0; j < 3; j++) {
          const pts = [];
          for (let n = 0; n <= 8; n++) {
            const u = n / 8, th = j * 2.094 + u * 5, r = 0.35 * (1 - u);
            pts.push({ x: e.x + fx0 * (0.4 + (R + 1.2) * u) - fz0 * Math.cos(th) * r, y: hy + 1.15 + Math.sin(th) * r, z: e.z + fz0 * (0.4 + (R + 1.2) * u) + fx0 * Math.cos(th) * r });
          }
          streaks.push({ pts, t: 0, life: 0.42, w: j ? 0.12 : 0.17, c: j ? WIND : W2 });
        }
        // 先で弾ける空気の輪（突いた向きに立つ輪。明るい地面の上でも見えるよう太く）
        for (const [d, r, w] of [[R + 0.5, 0.55, 0.14], [R + 1.3, 0.9, 0.09]]) {
          const pts = [], cx = e.x + fx0 * d, cz = e.z + fz0 * d;
          for (let n = 0; n <= 16; n++) { const th = (n / 16) * 6.283; pts.push({ x: cx - fz0 * Math.cos(th) * r, y: hy + 1.15 + Math.sin(th) * r, z: cz + fx0 * Math.cos(th) * r }); }
          streaks.push({ pts, t: 0, life: 0.38, w, c: WIND });
        }
        fx.glow(ex, hy + 1.15, ez, 1.2, 0.15, W2);
        for (let i = 0; i < 10; i++) fx.spark(e.x + fx0 * 0.8, hy + 1.15, e.z + fz0 * 0.8, fx0 * (6 + rnd() * 6) + (rnd() - 0.5) * 2, (rnd() - 0.5) * 2, fz0 * (6 + rnd() * 6) + (rnd() - 0.5) * 2, 0.25 + rnd() * 0.2, 0.04, rnd() < 0.5 ? WIND : W2, { drag: 1.5 });
      } else if (ph === 'spin') {
        // 旋斬：宙で回る体のまわりの風の輪（回る向きへ流れる木の葉）
        const s = e.n ? -1 : 1;
        fx.ring(e.x, hy + 1.0, e.z, R, 0.25, WIND, 1.8);
        for (let n = 0; n < 18; n++) {
          const th = (n / 18) * 6.28, r = R * (0.6 + rnd() * 0.3);
          leaf(e.x + Math.cos(th) * r, hy + 0.7 + rnd() * 0.8, e.z + Math.sin(th) * r, -Math.sin(th) * 6 * s, 0.5 + rnd(), Math.cos(th) * 6 * s, 0.35 + rnd() * 0.25);
        }
      }
      return;
    }
    if (e.art === 'hawk' && ph === 'open') {
      // 鷹眼・天眼：目が光り、見る風の輪がまわりへ広がる（天眼は 2 重で、羽根が多い）
      const big = !!e.keen;
      fx.glow(e.x, y + 1.65, e.z, big ? 2.2 : 1.5, 0.35, W2);
      // 広がる見る風の輪（細い輪を 2 つ。太い輪は明るい地面の上で白い帯に見えた）
      waveRing(e.x, y + 0.1, e.z, big ? 14 : 9, big ? 0.9 : 0.7, 0.16, WIND);
      waveRing(e.x, y + 0.1, e.z, big ? 9 : 6, big ? 0.7 : 0.55, 0.1, W2);
      if (big) waveRing(e.x, y + 1.6, e.z, 6, 0.7, 0.08, W2);
      for (let i = 0; i < (big ? 22 : 12); i++) { const th = rnd() * 6.28, r = 0.6 + rnd() * 1.6; feather(e.x + Math.cos(th) * r, y + 1.2 + rnd() * 1.4, e.z + Math.sin(th) * r); }
      return;
    }
    if (e.art === 'shadow' || e.art === 'shadow2') {
      if (ph === 'shot') {
        fx.glow(e.x, e.y, e.z, 1.1, 0.15, W2);
        for (let i = 0; i < 8; i++) burstSpark(e.x, e.y, e.z, i % 2 ? WIND : W2, 3);
      } else if (ph === 'stick' && e.target) {
        // 刺さった：風の弾けと、相手に絡む風の輪（ここへ移る印）
        fx.glow(e.x, e.y, e.z, 1.4, 0.25, W2);
        for (let i = 0; i < 16; i++) burstSpark(e.x, e.y, e.z, i % 2 ? WIND : W2, 5);
        fx.ring(e.target.x, yOf(e.target) + 1.0, e.target.z, 0.9, 0.35, WIND, 1.4);
      } else if (ph === 'lost') {
        for (let i = 0; i < 8; i++) leaf(e.x, e.y, e.z, (rnd() - 0.5) * 3, rnd() * 2, (rnd() - 0.5) * 3, 0.5);
      } else if (ph === 'dash') {
        // 風になる：立っていた所から渦が立ち、木の葉が舞う
        windPuff(e.x, y, e.z, 1.4, 16);
        dust?.burst({ x: e.x, y, z: e.z, lift: 0.1 });
      } else if (ph === 'arrive') {
        // 背後に現れる：通った跡の 2 本の筋と、現れた所の風の輪
        for (let j = 0; j < 2; j++) {
          const pts = [], dx = e.x - e.x0, dz = e.z - e.z0, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
          for (let n = 0; n <= 10; n++) { const u = n / 10, s = Math.sin(u * Math.PI) * 0.5 * (j ? -1 : 1); pts.push({ x: e.x0 + dx * u + nx * s, y: lerp(e.y0, e.y, u) + 1.0 + Math.sin(u * 9 + j) * 0.15, z: e.z0 + dz * u + nz * s }); }
          streaks.push({ pts, t: 0, life: 0.45, w: j ? 0.1 : 0.16, c: j ? W2 : WIND });
        }
        windPuff(e.x, y, e.z, 1.6, 12);
      } else if ((ph === 'thrust' || ph === 'stab') && e.target) {
        const t = e.target;
        fx.glow(t.x, yOf(t) + 1.1, t.z, 1.6, 0.22, W2);
        for (let i = 0; i < 16; i++) burstSpark(t.x, yOf(t) + 1.1, t.z, i % 2 ? WIND : W2, 6);
      }
      return;
    }
    if (e.art === 'soar' || e.art === 'glide') {
      if (ph === 'start') {
        // 足もとから吹き上げる風
        windPuff(e.x, y, e.z, e.art === 'glide' ? 3.2 : 2.4, e.art === 'glide' ? 26 : 18);
        for (let i = 0; i < 16; i++) { const th = rnd() * 6.28, r = rnd() * 1.2; leaf(e.x + Math.cos(th) * r, y + 0.1, e.z + Math.sin(th) * r, Math.cos(th) * 1.5, 6 + rnd() * 6, Math.sin(th) * 1.5, 0.8 + rnd() * 0.5); }
        dust?.burst({ x: e.x, y, z: e.z, lift: 0.2 });
      } else if (ph === 'shot') {
        fx.glow(e.x, e.y, e.z, 1.4, 0.15, W2);
        for (let i = 0; i < 10; i++) burstSpark(e.x, e.y, e.z, i % 2 ? WIND : W2, 4);
      }
      return;
    }
    if (e.art === 'tornado') {
      if (ph === 'start') {
        windPuff(e.x, y, e.z, 2.0, 12);
      } else if (ph === 'rise') {
        const p = artTwisters.find((it) => !it.busy);
        if (p) { p.busy = true; p.a.e.enabled = true; p.b.e.enabled = true; }
        twistActs.push({ p, id: e.id, x: e.x, y, z: e.z, R: e.radius || 5, t: 0, life: e.life || 4.5, end: -1 });
        waveRing(e.x, y + 0.1, e.z, (e.radius || 5) + 1.5, 0.5, 0.2, WIND);
        waveRing(e.x, y + 0.1, e.z, (e.radius || 5) * 0.7, 0.4, 0.12, W2);
        fx.glow(e.x, y + 2, e.z, 4, 0.35, W2);
        for (let i = 0; i < 40; i++) { const th = rnd() * 6.28, r = rnd() * (e.radius || 5); leaf(e.x + Math.cos(th) * r, y + 0.2, e.z + Math.sin(th) * r, -Math.sin(th) * 7, 3 + rnd() * 6, Math.cos(th) * 7, 1 + rnd() * 0.8); }
        dust?.burst({ x: e.x, y, z: e.z, lift: 0.35 });
      } else if (ph === 'hit' && e.target) {
        const t = e.target;
        for (let i = 0; i < 6; i++) burstSpark(t.x, yOf(t) + 1.0 + (t.lift || 0), t.z, i % 2 ? WIND : W2, 4);
      } else if (ph === 'end') {
        const T = twistActs.find((it) => it.id === e.id);
        if (T && T.end < 0) T.end = T.t;
      }
    }
  });
  /** 毎フレーム：竜巻・影矢の飛ぶ矢・風になった体・宙を飛ぶ間の風・通った跡の筋 */
  function updateWindArts(dt) {
    const cp = camera.getPosition();
    for (let i = twistActs.length - 1; i >= 0; i--) {
      const T = twistActs[i];
      T.t += dt;
      // 立つ（0.4 秒で高く）→ 保つ → 消える（知らせが来てから 0.6 秒。来なければ life 秒の後）
      const up = ease(Math.min(1, T.t / 0.4)), endT = T.end >= 0 ? T.end : T.life, out = Math.max(0, (T.t - endT) / 0.6), fade = 1 - ease(Math.min(1, out));
      const H = lerp(2, 13, up), R = T.R * lerp(0.4, 1.1, up);
      // カメラが筒の中に入る時は薄く（中から見ると画面がかすむ）
      const inside = Math.hypot(cp.x - T.x, cp.z - T.z) < R * 0.9 && cp.y < T.y + H;
      if (T.p) {
        for (const [it, dir, sp, sc, op] of [[T.p.a, 1, 640, 1, 0.85], [T.p.b, -1, 460, 0.68, 0.6]]) {
          it.e.setPosition(T.x, T.y - 0.05, T.z);
          it.e.setLocalScale(R * sc, H * (sc > 0.9 ? 1 : 1.12), R * sc);
          it.e.setEulerAngles(0, time * sp * dir, 0);
          it.mat.emissiveMapOffset.set(0, -time * 2.6); it.mat.opacityMapOffset.set(0, -time * 2.6);
          it.mat.opacity = op * fade * Math.min(1, T.t / 0.15) * (inside ? 0.3 : 1); it.mat.update();
        }
      }
      if (fade > 0.05 && dt > 0) {
        // 昇る渦の筋（下は細く、上は広い）。細く・淡く・数を多く（前は 9 本の白い太い線で、切れた白い破線に見えた）
        for (let n = 0; n < 14; n++) {
          const v0 = ((time * 0.7 + n * 0.0714) % 1), a0 = time * 7 + n * 1.3;
          let px = 0, py = 0, pz = 0;
          for (let j = 0; j <= 7; j++) {
            const v = Math.min(1, v0 + j * 0.022), r = R * (0.3 + 0.7 * Math.pow(v, 1.2)) * 0.96, a = a0 + j * 0.22;
            const x = T.x + Math.cos(a) * r, yy = T.y + v * H, z = T.z + Math.sin(a) * r;
            if (j) { const c = 0.42 * fade * Math.sin((j / 7) * Math.PI); segment(px, py, pz, x, yy, z, 0.04 + 0.04 * v, WIND[0] * c + 0.06 * c, WIND[1] * c + 0.06 * c, WIND[2] * c + 0.06 * c); }
            px = x; py = yy; pz = z;
          }
        }
        // 巻き上がる木の葉と砂ぼこり
        for (let n = 0; n < 4; n++) {
          const th = rnd() * 6.28, v = rnd(), r = R * (0.3 + 0.7 * v) * (0.6 + rnd() * 0.4);
          leaf(T.x + Math.cos(th) * r, T.y + 0.2 + v * H * 0.8, T.z + Math.sin(th) * r, -Math.sin(th) * 9, 3 + rnd() * 4, Math.cos(th) * 9, 0.45 + rnd() * 0.3);
        }
        if (rnd() < dt * 3) dust?.burst({ x: T.x + (rnd() - 0.5) * R, y: T.y, z: T.z + (rnd() - 0.5) * R, lift: 0.15 });
        fx.glow(T.x, T.y + 2, T.z, 3 * fade + 1, 1e-3, W2.map((c) => c * 0.35 * fade));
      }
      if (out >= 1 || T.t > T.life + 2) { if (T.p) { T.p.a.e.enabled = false; T.p.b.e.enabled = false; T.p.busy = false; } twistActs.splice(i, 1); }
    }
    for (const f of fighters) {
      const a = f.action, y = yOf(f), fp = f === me && firstPerson();
      // 影矢の飛ぶ矢：風をまとう光の筋（相手を追う）
      if (a?.kind === 'art' && (a.art === 'shadow' || a.art === 'shadow2') && a.arrows) {
        for (const b of a.arrows) {
          if (b.state !== 'fly') continue;
          const L = arrowLast.get(b) || { x: f.x, y: y + 1.5, z: f.z };
          const dx = b.x - L.x, dy = b.y - L.y, dz = b.z - L.z, d = Math.hypot(dx, dy, dz) || 1;
          // 後ろほど細く薄い尾（4 つに分けて細める）と、まわりを巻く細い風の筋
          const ux = dx / d, uy = dy / d, uz = dz / d;
          let qx = -uz, qz = ux; const qn = Math.hypot(qx, qz) || 1; qx /= qn; qz /= qn;   // 横の向き
          for (let n = 0; n < 4; n++) {
            const a0 = 0.4 * n, a1 = 0.4 * (n + 1), k = 1 - n / 4;
            segment(b.x - ux * a1, b.y - uy * a1, b.z - uz * a1, b.x - ux * a0, b.y - uy * a0, b.z - uz * a0, 0.04 + 0.1 * k, WIND[0] * 0.55 * k, WIND[1] * 0.55 * k, WIND[2] * 0.55 * k);
          }
          for (let j = 0; j < 2; j++) {
            let px = 0, py = 0, pz = 0;
            for (let n = 0; n <= 8; n++) {
              const u = n * 0.22, th = time * 30 + u * 7 + j * Math.PI, r = 0.12 + u * 0.06;
              const x = b.x - ux * u + qx * Math.cos(th) * r, yy = b.y - uy * u + Math.sin(th) * r, z = b.z - uz * u + qz * Math.cos(th) * r;
              if (n) { const k = 1 - n / 9; segment(px, py, pz, x, yy, z, 0.03, WIND[0] * k * 0.8, WIND[1] * k * 0.8, WIND[2] * k * 0.8); }
              px = x; py = yy; pz = z;
            }
          }
          segment(b.x - ux * 0.7, b.y - uy * 0.7, b.z - uz * 0.7, b.x, b.y, b.z, 0.05, 1, 1, 1);
          fx.glow(b.x, b.y, b.z, 0.9, 1e-3, W2.map((c) => c * 0.6));
          if (dt > 0) fx.spark(b.x, b.y, b.z, (rnd() - 0.5) * 1.5, (rnd() - 0.5) * 1.5, (rnd() - 0.5) * 1.5, 0.25, 0.035, rnd() < 0.5 ? WIND : W2, { drag: 1 });
          arrowLast.set(b, { x: b.x, y: b.y, z: b.z });
        }
      }
      // 風になって移る間：体の形の渦（体は character-view.js が隠す）
      if (f.windForm && f.alive && !fp) {
        for (let j = 0; j < 3; j++) {
          let px = 0, py = 0, pz = 0;
          for (let n = 0; n <= 10; n++) {
            const v = n / 10, th = time * 14 + v * 6 + j * 2.094, r = 0.35 + Math.sin(v * Math.PI) * 0.25;
            const x = f.x + Math.cos(th) * r, yy = y + 0.1 + v * 1.7, z = f.z + Math.sin(th) * r;
            if (n) { const k = Math.sin(v * Math.PI); segment(px, py, pz, x, yy, z, 0.07, WIND[0] * k + 0.15 * k, WIND[1] * k + 0.15 * k, WIND[2] * k + 0.15 * k); }
            px = x; py = yy; pz = z;
          }
        }
        if (dt > 0) for (let n = 0; n < 2; n++) leaf(f.x + (rnd() - 0.5) * 0.6, y + 0.3 + rnd() * 1.4, f.z + (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 2, rnd() * 2, (rnd() - 0.5) * 2, 0.4);
        fx.glow(f.x, y + 1, f.z, 1.4, 1e-3, W2.map((c) => c * 0.5));
      }
      // 風翔・凌雲：足もとから吹き上げる風・宙を飛ぶ間に後ろへ残る 2 本の筋
      const air = a?.kind === 'art' && (a.art === 'soar' || a.art === 'glide') && (f.lift || 0) > 0.3 && f.alive;
      let tr = airTrail.get(f);
      if (air) {
        const hy = y + (f.lift || 0);
        if (!tr) { tr = []; airTrail.set(f, tr); }
        const last = tr[tr.length - 1];
        if (!last || time - last.t > 0.04) tr.push({ x: f.x, y: hy, z: f.z, yaw: f.yaw, t: time });
        if (!fp) {
          // 吹き上げる風：地面から体の下へ駆け上がる短い風の筋 8 本（下は広く、上は細く）。
          //   （前は地面から体まで続く 3 本のらせんで、稲妻 → 縄のように見えた。短い筋が昇っていくと、風が吹き上がって見える）
          const H = Math.max(0.2, (f.lift || 0) - 0.1);
          for (let j = 0; j < 8; j++) {
            const v0 = ((time * 1.6 + j * 0.125) % 1) * 0.85, a0 = j * 2.39 + time * 3;
            let px = 0, py = 0, pz = 0;
            for (let n = 0; n <= 6; n++) {
              const v = v0 + n * 0.025, th = a0 + n * 0.22, r = 1.3 - 0.95 * v;
              const x = f.x + Math.cos(th) * r, yy = y + 0.1 + v * H, z = f.z + Math.sin(th) * r;
              if (n) { const k = 0.38 * Math.sin((n / 6) * Math.PI) * Math.max(0.2, Math.sin((v0 / 0.85) * Math.PI)); segment(px, py, pz, x, yy, z, 0.04 + 0.03 * (1 - v), WIND[0] * k, WIND[1] * k, WIND[2] * k); }
              px = x; py = yy; pz = z;
            }
          }
        }
        if (dt > 0 && rnd() < dt * 14) leaf(f.x + (rnd() - 0.5) * 1.4, hy + 0.5 + rnd(), f.z + (rnd() - 0.5) * 1.4, (rnd() - 0.5) * 1.5, -1 - rnd(), (rnd() - 0.5) * 1.5, 1.2);
      }
      if (tr) {
        while (tr.length && time - tr[0].t > 0.5) tr.shift();
        if (!tr.length && !air) { airTrail.delete(f); continue; }
        // 肩の左右から後ろへ流れる 2 本（三人称・相手の画面。自分の一人称では見えない所）
        if (!fp) for (const side of [-1, 1]) {
          // 古い所ほど早く細く薄く（k の 2 乗）。真下へ降りる時に白い 2 本の柱に見えたので、明るさも抑えた
          for (let n = 1; n < tr.length; n++) {
            const p = tr[n - 1], q = tr[n], k0 = Math.max(0, 1 - (time - q.t) / 0.5), k = k0 * k0;
            const rp = p.yaw * DEGR, rq = q.yaw * DEGR;
            segment(p.x + Math.cos(rp) * 0.45 * side, p.y + 1.35, p.z - Math.sin(rp) * 0.45 * side, q.x + Math.cos(rq) * 0.45 * side, q.y + 1.35, q.z - Math.sin(rq) * 0.45 * side,
              0.025 + 0.05 * k, WIND[0] * k * 0.5, WIND[1] * k * 0.5, WIND[2] * k * 0.5);
          }
        }
      }
    }
    // 風の矢（三連・天翔射・宙からの矢）：細い風の筋が後ろへ
    for (const p of combat.projectiles) {
      // 刺さった風の矢は 1.2 秒で消える（combat.js）。消える少し前に小さな風になってほどける
      if (p.el === 'wind' && p.stuck > 1.05 && !unwound.has(p)) {
        unwound.add(p);
        fx.glow(p.x, p.y + 0.1, p.z, 0.6, 0.2, W2);
        for (let i = 0; i < 6; i++) fx.spark(p.x, p.y + 0.1, p.z, (rnd() - 0.5) * 2, 0.6 + rnd() * 1.2, (rnd() - 0.5) * 2, 0.35 + rnd() * 0.2, 0.035, i % 2 ? WIND : W2, { drag: 2 });
      }
      if (!p.wind || p.stuck || p.storm) continue;
      const sp = Math.hypot(p.vx, p.vy, p.vz) || 1, dx = p.vx / sp, dy = p.vy / sp, dz = p.vz / sp;
      const back = Math.min(2.2, Math.hypot(p.x - p.x0, p.y - p.y0, p.z - p.z0));
      segment(p.x - dx * back, p.y - dy * back, p.z - dz * back, p.x, p.y, p.z, 0.12, WIND[0] * 0.5, WIND[1] * 0.5, WIND[2] * 0.5);
    }
    // 通った跡の筋（ring：広がる細い輪＝線の輪。共通の輪の帯は半径の 3 割の幅で、大きい輪だと白い帯に見えた）
    for (let i = streaks.length - 1; i >= 0; i--) {
      const S = streaks[i];
      S.t += dt;
      const k = Math.max(0, 1 - S.t / S.life);
      if (S.ring) {
        const u = Math.min(1, S.t / S.life), r = S.r0 + (S.r1 - S.r0) * (1 - (1 - u) * (1 - u) * (1 - u)), c = k * k, M = 40;
        for (let j = 0; j < M; j++) {
          const a0 = (j / M) * 6.283, a1 = ((j + 1) / M) * 6.283;
          segment(S.x + Math.cos(a0) * r, S.y, S.z + Math.sin(a0) * r, S.x + Math.cos(a1) * r, S.y, S.z + Math.sin(a1) * r, S.w * (0.5 + 0.5 * k), S.c[0] * c, S.c[1] * c, S.c[2] * c);
        }
        if (S.t >= S.life) streaks.splice(i, 1);
        continue;
      }
      for (let j = 1; j < S.pts.length; j++) {
        const a = S.pts[j - 1], b = S.pts[j], c = k * (0.5 + 0.5 * (j / S.pts.length));
        segment(a.x, a.y, a.z, b.x, b.y, b.z, S.w * (0.4 + 0.6 * k), S.c[0] * c + 0.15 * c, S.c[1] * c + 0.15 * c, S.c[2] * c + 0.15 * c);
      }
      if (S.t >= S.life) streaks.splice(i, 1);
    }
  }

  /** 毎フレーム：技の間の体に付いた物・残る筋・水龍・水たまり */
  // ---- 天啓聖者の技・特殊・特式（2026-12-31 の 14 回目。game/hero-arts.js と hero-moves.js の holyArt）----
  //   技の光（技の表の light）：slam＝光躍・聖溜の叩いた所の光の割れ目と輪・smite＝天槌のまわりへ広がる光の輪と短い光の柱・ring＝光輪の胸の高さの光の輪・
  //   pillar＝聖柱の前に立つ光の柱・palm＝光掌の拳の先の光の弾け・back＝背光の後ろへの光の弾け／
  //   斷罪・大斷罪＝左の拳から伸びる光の鎖（飛ぶ間・捕らえた間）と、捕らえた相手を巻く光の輪・駆け込む間の光の筋・打った所の光の弾けと天からの光の線。
  //   描画命令：光の柱は立っている間だけ 2 つ（同じ時に 2 本まで）。鎖・筋・輪は線、粒は render/ult-fx.js の粒。見た目は出来事で動かす（親と子で同じに見える）
  const HOLY2 = [1, 0.97, 0.84];
  // 色は金。白に近い色だと、昼の空の前で白く飛び、氷の柱のように見えた（2026-12-31。訓練場で撮って直した）
  const holyPillars = Array.from({ length: 2 }, () => ({ a: makeEnt(pillarMesh, fireMat([1.0, 0.66, 0.2], 0.65), 'art-holy-a'),
    b: makeEnt(pillarMesh, fireMat([1.0, 0.86, 0.5], 0.4), 'art-holy-b'), busy: false }));
  const holyCols = [];   // { p, x, y, z, t, life, R, H }
  const chains = [];     // { f, target, n, t, speed, bound, bt }：光の鎖
  const dashTrails = new Map();   // 駆け込む人 → { pts, t, done }
  const fistTmp = new pc.Vec3();
  /** 光の柱（R m の太さ・H m の高さ・life 秒） */
  function holyColumn(x, y, z, R, H, life) {
    const p = holyPillars.find((it) => !it.busy);
    if (!p) return;
    p.busy = true; p.a.e.enabled = true; p.b.e.enabled = true;
    holyCols.push({ p, x, y, z, t: 0, life, R, H });
  }
  /** 光の弾け（光と粒） */
  function holyBurst(x, y, z, n, sp, R = 1.4) {
    fx.glow(x, y, z, R, 0.22, HOLY);
    for (let i = 0; i < n; i++) burstSpark(x, y, z, i % 2 ? HOLY : HOLY2, sp);
  }
  /** 向きに立つ光の輪（拳の先で押し出す輪。fx0・fz0 は前） */
  function holyHoop(cx, cy, cz, fx0, fz0, r, life, w) {
    const pts = [];
    for (let n = 0; n <= 16; n++) { const th = (n / 16) * 6.283; pts.push({ x: cx - fz0 * Math.cos(th) * r, y: cy + Math.sin(th) * r, z: cz + fx0 * Math.cos(th) * r }); }
    streaks.push({ pts, t: 0, life, w, c: HOLY });
  }
  combat.on('holyArt', (e) => {
    const f = e.fighter, y = e.y ?? yOf(f), ph = e.phase, yaw = e.dir ?? f.yaw;
    const fx0 = -Math.sin(yaw * DEGR), fz0 = -Math.cos(yaw * DEGR);
    if (e.art === 'light') {
      const R = e.reach || 2, hy = y + (e.lift || 0);
      if (ph === 'slam') {
        // 光躍・聖溜：鎚矛が落ちた所（1.3 m ほど前）に光の割れ目と輪。溜めるほど大きい。短い光が立ち昇る
        //   （立ち昇る光を 1 本の線で描いたら白い棒に見えたので、昇る光の粒にした。地面の輪は細い線の輪＝共通の輪は太い帯に見えた）
        const k = 1 + (e.charge || 0) * 0.7, d = Math.min(R, 1.3), x = e.x + fx0 * d, z = e.z + fz0 * d;
        crack(x, y, z, 5, 1.2 * k, HOLY, 0.9);
        waveRing(x, y + 0.08, z, 2.0 * k, 0.4, 0.14, HOLY);
        holyBurst(x, y + 0.3, z, 14, 4, 1.8 * k);
        for (let i = 0; i < 12 * k; i++) fx.spark(x + (rnd() - 0.5) * 0.8, y + 0.1 + rnd() * 0.4, z + (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.6, 3 + rnd() * 4 * k, (rnd() - 0.5) * 0.6, 0.45 + rnd() * 0.3, 0.05 + rnd() * 0.04, rnd() < 0.5 ? HOLY : HOLY2, { drag: 1.2 });
        dust?.burst({ x, y, z, lift: 0.15 });
      } else if (ph === 'smite') {
        // 天槌：宙返りから叩きつけた所から、まわりへ光の輪が広がり、短い光の柱が立つ
        const x = e.x + fx0 * 0.9, z = e.z + fz0 * 0.9, RR = R;   // 聖裁の広がった分は reach に入っている
        waveRing(e.x, y + 0.08, e.z, RR + 1, 0.5, 0.22, HOLY);
        waveRing(e.x, y + 0.08, e.z, RR * 0.7, 0.4, 0.14, HOLY2);
        holyColumn(x, y, z, 0.6, 5, 0.6);
        crack(x, y, z, 7, RR * 0.55, HOLY, 1.0);   // 割れ目が届く遠さいっぱいだと、太く白い線が長く伸びて見えた
        holyBurst(x, y + 0.4, z, 20, 6, 2.6);
        dust?.burst({ x, y, z, lift: 0.3 });
      } else if (ph === 'ring') {
        // 光輪：回り終わりに両腕から胸の高さの光の輪が広がる
        waveRing(e.x, hy + 1.0, e.z, R + 0.5, 0.45, 0.26, HOLY);
        waveRing(e.x, hy + 1.0, e.z, R * 0.75, 0.35, 0.14, HOLY2);
        waveRing(e.x, y + 0.08, e.z, R, 0.35, 0.12, HOLY);
        fx.glow(e.x, hy + 1.1, e.z, 2.4, 0.25, HOLY);
        for (let n = 0; n < 24; n++) {
          const th = (n / 24) * 6.28, c = Math.cos(th), sn = Math.sin(th);
          fx.spark(e.x + c * 0.6, hy + 1.0, e.z + sn * 0.6, c * 8, rnd() * 1.5, sn * 8, 0.35 + rnd() * 0.2, 0.05, n % 2 ? HOLY : HOLY2, { drag: 1.5 });
        }
      } else if (ph === 'pillar') {
        // 聖柱：鎚矛を突き立てた前に、光の柱が立つ
        const d = Math.min(R, 1.6), x = e.x + fx0 * d, z = e.z + fz0 * d;
        holyColumn(x, y, z, 0.85, 8, 1.1);
        waveRing(x, y + 0.08, z, 2.6, 0.45, 0.16, HOLY);
        crack(x, y, z, 6, 1.6, HOLY, 1.2);
        holyBurst(x, y + 0.5, z, 18, 5, 2.4);
      } else if (ph === 'palm') {
        // 光掌：突き出した拳の先で光が弾け、押し出す輪が立つ
        const x = e.x + fx0 * 1.0, z = e.z + fz0 * 1.0;
        holyBurst(x, hy + 1.3, z, 12, 3, 1.3);
        holyHoop(x + fx0 * 0.3, hy + 1.3, z + fz0 * 0.3, fx0, fz0, 0.45, 0.3, 0.12);
        holyHoop(x + fx0 * 0.9, hy + 1.3, z + fz0 * 0.9, fx0, fz0, 0.75, 0.35, 0.08);
        for (let i = 0; i < 10; i++) fx.spark(x, hy + 1.3, z, fx0 * (5 + rnd() * 5) + (rnd() - 0.5) * 2, (rnd() - 0.5) * 2, fz0 * (5 + rnd() * 5) + (rnd() - 0.5) * 2, 0.25 + rnd() * 0.15, 0.04, HOLY2, { drag: 2 });
      } else if (ph === 'back') {
        // 背光：後ろへ突き出した拳の先で光が弾け、足もとに光の輪
        const x = e.x - fx0 * 0.9, z = e.z - fz0 * 0.9;
        holyBurst(x, hy + 1.2, z, 16, 5, 1.6);
        holyHoop(x - fx0 * 0.3, hy + 1.2, z - fz0 * 0.3, fx0, fz0, 0.6, 0.3, 0.12);
        holyHoop(x - fx0 * 0.8, hy + 1.2, z - fz0 * 0.8, fx0, fz0, 0.9, 0.35, 0.08);
        waveRing(e.x, y + 0.08, e.z, R + 0.4, 0.35, 0.12, HOLY);
      }
      return;
    }
    if (e.art !== 'judge' && e.art !== 'judge2') return;
    if (ph === 'start') {
      fx.glow(e.x, y + 1.2, e.z, 1.2, 0.2, HOLY);
    } else if (ph === 'throw') {
      // 光の鎖を投げる：拳が光り、鎖が相手へ伸びる（毎フレーム。updateHolyArts）
      for (let i = chains.length - 1; i >= 0; i--) if (chains[i].f === f) chains.splice(i, 1);
      chains.push({ f, target: e.target, n: e.n, t: 0, speed: e.speed || 60, bound: false, bt: 0 });
      fx.glow(e.x, e.y, e.z, 0.9, 0.15, HOLY);
    } else if (ph === 'bind') {
      // 捕らえた：鎖が張り、相手のまわりに光の輪が巻く
      const C = chains.find((it) => it.f === f);
      if (C) { C.bound = true; C.bt = 0; }
      holyBurst(e.x, e.y, e.z, 12, 4, 1.2);
    } else if (ph === 'lost') {
      for (let i = chains.length - 1; i >= 0; i--) if (chains[i].f === f) chains.splice(i, 1);
      for (let i = 0; i < 10; i++) fx.spark(e.x, e.y, e.z, (rnd() - 0.5) * 3, rnd() * 2, (rnd() - 0.5) * 3, 0.4 + rnd() * 0.3, 0.04, HOLY2, { drag: 1 });
    } else if (ph === 'dash') {
      // 鎖に引かれて駆ける：足もとに光の輪、通った所に光の筋
      dashTrails.set(f, { pts: [{ x: f.x, y: yOf(f), z: f.z }], t: 0, done: false });
      waveRing(e.x, y + 0.08, e.z, 1.4, 0.3, 0.12, HOLY);
      dust?.burst({ x: e.x, y, z: e.z, lift: 0.1 });
    } else if (ph === 'arrive') {
      for (let i = chains.length - 1; i >= 0; i--) if (chains[i].f === f) chains.splice(i, 1);
      const T = dashTrails.get(f);
      if (T) T.done = true;
      fx.glow(e.x, y + 1, e.z, 1.2, 0.18, HOLY);
    } else if (ph === 'smite' && e.target) {
      // 後頭部へ打った：光が弾け、短い光の柱が立つ（天から落ちる 1 本の線は白い棒に見えた）
      const t = e.target, hx = t.x, hy = yOf(t) + 1.5, hz = t.z;
      holyBurst(hx, hy, hz, 22, 6, 2.0);
      holyColumn(hx, yOf(t), hz, 0.5, 4, 0.5);
      waveRing(hx, yOf(t) + 0.08, hz, 2.2, 0.35, 0.14, HOLY);
    } else if (ph === 'stab' && e.target) {
      const t = e.target;
      fx.glow(t.x, yOf(t) + 1.4, t.z, 1.4, 0.2, HOLY);
      waveRing(t.x, yOf(t) + 0.08, t.z, 1.6, 0.3, 0.12, HOLY);
    }
  });
  /** 毎フレーム：光の柱・光の鎖・駆け込む間の光の筋 */
  function updateHolyArts(dt) {
    for (let i = holyCols.length - 1; i >= 0; i--) {
      const P = holyCols[i];
      P.t += dt;
      // 一気に立つ（0.18 秒）→ 半ばから細く薄くなって消える
      const up = ease(Math.min(1, P.t / 0.18)), out = Math.max(0, (P.t - P.life * 0.5) / (P.life * 0.5)), fade = 1 - ease(Math.min(1, out));
      const H = lerp(1, P.H, up), sc = P.R * lerp(0.5, 1, up) * (1 - 0.5 * out);
      for (const [it, dir, sp, k] of [[P.p.a, 1, 300, 1], [P.p.b, -1, 200, 0.55]]) {
        it.e.setPosition(P.x, P.y - 0.05, P.z);
        it.e.setLocalScale(sc * k, H * (dir > 0 ? 1 : 1.1), sc * k);
        it.e.setEulerAngles(0, time * sp * dir, 0);
        it.mat.emissiveMapOffset.set(0, -time * 2); it.mat.opacityMapOffset.set(0, -time * 2);
        it.mat.opacity = (dir > 0 ? 0.65 : 0.4) * fade * Math.min(1, P.t / 0.06);
        it.mat.update();
      }
      if (fade > 0.05 && dt > 0 && rnd() < 0.6) fx.spark(P.x + (rnd() - 0.5) * sc, P.y + rnd() * H * 0.5, P.z + (rnd() - 0.5) * sc, 0, 2 + rnd() * 3, 0, 0.6, 0.05, rnd() < 0.5 ? HOLY : HOLY2, { drag: 0.4 });
      if (P.t >= P.life) { P.p.a.e.enabled = false; P.p.b.e.enabled = false; P.p.busy = false; holyCols.splice(i, 1); }
    }
    // 光の鎖：左の拳から相手の胸へ。飛ぶ間は先が伸び、捕らえた後はゆるみが取れて張る。輪の形に太い所と細い所を交互に
    for (let i = chains.length - 1; i >= 0; i--) {
      const C = chains[i], f = C.f, t = C.target;
      C.t += dt;
      if (!f.alive || !t || C.t > 1.6) { chains.splice(i, 1); continue; }
      if (C.bound) C.bt += dt;
      const from = views.get(f)?.fistPos?.(fistTmp) || fistTmp.set(f.x, yOf(f) + 1.3, f.z);
      const ax = from.x, ay = from.y, az = from.z;
      const gx = t.x, gy = yOf(t) + 1.2 + (t.lift || 0), gz = t.z;
      const L = Math.hypot(gx - ax, gy - ay, gz - az) || 1;
      const reach = C.bound ? 1 : Math.min(1, (C.t * C.speed) / L);
      const hx = ax + (gx - ax) * reach, hy = ay + (gy - ay) * reach, hz = az + (gz - az) * reach;
      const n = Math.max(4, Math.min(30, Math.round((L * reach) / 0.3)));
      const slack = C.bound ? Math.max(0, 0.3 - C.bt * 1.6) : 0.18;
      let px = ax, py = ay, pz = az;
      for (let k = 1; k <= n; k++) {
        const u = k / n, sag = Math.sin(u * Math.PI) * slack + Math.sin(u * 14 - time * 30) * 0.03 * (1 - u * 0.5);
        const x = ax + (hx - ax) * u, yy = ay + (hy - ay) * u - sag, z = az + (hz - az) * u;
        // 輪の形に太い所と細い所を交互に（金の輪と白い芯。細い白だけだと、ただの線に見えた）
        segment(px, py, pz, x, yy, z, k % 2 ? 0.16 : 0.08, 1.0 * 0.8, 0.7 * 0.8, 0.28 * 0.8);
        segment(px, py, pz, x, yy, z, 0.035, 1, 0.95, 0.8);
        px = x; py = yy; pz = z;
      }
      if (!C.bound) fx.glow(hx, hy, hz, 0.5, 1e-3, HOLY);
      else {
        // 捕らえた相手を巻く光の輪（2 つ。逆へ回る）
        for (const [h, r, s] of [[0.85, 0.55, 1], [1.35, 0.48, -1]]) {
          const th0 = time * 5 * s, yy = yOf(t) + h + (t.lift || 0);
          for (let k = 0; k < 10; k++) {
            const a0 = th0 + (k / 10) * 6.283, a1 = th0 + ((k + 0.7) / 10) * 6.283;
            segment(t.x + Math.cos(a0) * r, yy, t.z + Math.sin(a0) * r, t.x + Math.cos(a1) * r, yy, t.z + Math.sin(a1) * r, 0.07, HOLY[0] * 0.9, HOLY[1] * 0.9, HOLY[2] * 0.9);
          }
        }
      }
    }
    // 駆け込む間の光の筋：通った所を覚えて線にする（着いたら筋に残して消す）
    for (const [f, T] of dashTrails) {
      T.t += dt;
      if (!T.done && f.alive && T.t < 1.0) {
        const last = T.pts[T.pts.length - 1];
        if (Math.hypot(f.x - last.x, f.z - last.z) > 0.25) T.pts.push({ x: f.x, y: yOf(f), z: f.z });
        if (dt > 0 && rnd() < 0.7) fx.spark(f.x + (rnd() - 0.5) * 0.4, yOf(f) + 0.1, f.z + (rnd() - 0.5) * 0.4, 0, 1 + rnd(), 0, 0.4, 0.04, HOLY2, { drag: 1 });
      }
      for (let k = 1; k < T.pts.length; k++) {
        const p = T.pts[k - 1], q = T.pts[k], c = 0.3 + 0.7 * (k / T.pts.length);
        segment(p.x, p.y + 1.0, p.z, q.x, q.y + 1.0, q.z, 0.1, HOLY[0] * c, HOLY[1] * c, HOLY[2] * c);
      }
      if (T.done || !f.alive || T.t >= 1.0) {
        if (T.pts.length > 1) streaks.push({ pts: T.pts.map((p) => ({ x: p.x, y: p.y + 1.0, z: p.z })), t: 0, life: 0.4, w: 0.1, c: HOLY });
        dashTrails.delete(f);
      }
    }
  }

  function updateArts(dt) {
    for (const f of fighters) {
      const a = f.action;
      if (!f.alive || f.hidden || a?.kind !== 'art') { if (pinned.has(f)) unpin(f); continue; }
      const p = pin(f), y = yOf(f), fp = f === me && firstPerson();
      const yaw = a.dir ?? f.yaw, fx0 = -Math.sin(yaw * DEGR), fz0 = -Math.cos(yaw * DEGR), rx = Math.cos(yaw * DEGR), rz = -Math.sin(yaw * DEGR);
      // ---- 潜潮・深淵潜：泳ぐ間は体の上に水たまりと背びれ・引き波 ----
      if (a.art === 'dive' && a.phase === 'swim') {
        if (!p.pool) p.pool = take(artPools);
        if (p.pool) {
          p.pool.e.setPosition(f.x, y + 0.04, f.z); p.pool.e.setLocalScale(1.0, 1, 1.35); p.pool.e.setEulerAngles(0, yaw, 0);
          p.pool.mat.emissiveMapOffset.set(0, -time * 1.6); p.pool.mat.opacityMapOffset.set(0, -time * 1.6); p.pool.mat.opacity = 0.8; p.pool.mat.update();
        }
        // 背びれ（前後に弧を描く白い水）
        let qx = f.x - fx0 * 0.7, qz = f.z - fz0 * 0.7, qy = y + 0.05;
        for (let k = 1; k <= 6; k++) {
          const s = -0.7 + (1.4 * k) / 6, h = 0.45 * (1 - (s * s) / 0.49);
          const nx = f.x + fx0 * s, nz = f.z + fz0 * s, ny = y + 0.05 + h;
          segment(qx, qy, qz, nx, ny, nz, 0.2, 0.12, 0.3, 0.45); segment(qx, qy, qz, nx, ny, nz, 0.06, 0.45, 0.55, 0.6);
          qx = nx; qy = ny; qz = nz;
        }
        // 引き波（後ろへ V の字）
        for (const sd of [-1, 1]) {
          let ax = f.x - fx0 * 0.4, az = f.z - fz0 * 0.4;
          for (let k = 1; k <= 4; k++) {
            const bx = f.x - fx0 * (0.4 + k * 0.45) + rx * sd * k * 0.4, bz = f.z - fz0 * (0.4 + k * 0.45) + rz * sd * k * 0.4, c = 0.5 * (1 - k / 5);
            segment(ax, y + 0.06, az, bx, y + 0.06, bz, 0.14 + k * 0.04, c * 0.25, c * 0.55, c * 0.8); ax = bx; az = bz;
          }
        }
        if (rnd() < 0.8) fx.spark(f.x + fx0 * 0.6, y + 0.15, f.z + fz0 * 0.6, fx0 * 2 + (rnd() - 0.5) * 2, 1.5 + rnd() * 2, fz0 * 2 + (rnd() - 0.5) * 2, 0.4, 0.04 + rnd() * 0.04, FOAM, { grav: 9, drag: 0.5 });
      } else if (p.pool && a.art === 'dive') { give(p.pool); p.pool = null; }
      // 沈む・出る間のしぶき（体のまわりの輪）
      if (a.art === 'dive' && (a.phase === 'in' || (a.phase === 'out' && a.t < 0.3)) && rnd() < 0.7) {
        const th = rnd() * Math.PI * 2;
        fx.spark(f.x + Math.cos(th) * 0.6, y + 0.1, f.z + Math.sin(th) * 0.6, Math.cos(th) * 1.5, 2 + rnd() * 3, Math.sin(th) * 1.5, 0.45, 0.05, FOAM, { grav: 9, drag: 0.5 });
      }
      // ---- 水鏡：体の前の縦の水の円盤 ----
      if (a.art === 'mirror') {
        const k = Math.min(1, Math.max(0, (a.t - 0.05) / 0.12)) * Math.min(1, Math.max(0, (1.2 - a.t) / 0.15));
        if (!p.mirror && k > 0) p.mirror = take(artMirrors);
        if (p.mirror) {
          const R = 1.1 * Math.sqrt(k), cx = f.x - Math.sin(f.yaw * DEGR) * 0.8, cz = f.z - Math.cos(f.yaw * DEGR) * 0.8, cy = y + 1.15;
          p.mirror.e.setPosition(cx, cy, cz); p.mirror.e.setLocalScale(R || 0.01, R || 0.01, 1); p.mirror.e.setEulerAngles(0, f.yaw, 0);
          p.mirror.mat.emissiveMapOffset.set(time * 0.3, -time * 0.9); p.mirror.mat.opacityMapOffset.set(time * 0.3, -time * 0.9);
          const fl = flashes.get(f) || 0;
          p.mirror.mat.opacity = (fp ? 0.22 : 0.7) * k + fl; p.mirror.mat.emissiveIntensity = 1.2 + fl * 4; p.mirror.mat.update();
          // 縁の光（回る）
          const fr = Math.cos(f.yaw * DEGR), fz1 = -Math.sin(f.yaw * DEGR);
          const W = (fp ? 0.04 : 0.09) * (1 + fl * 3), c = 0.6 * k + fl;
          for (let i = 0; i < 24; i++) {
            const t0 = (i / 24) * Math.PI * 2 + time * 2, t1 = ((i + 1) / 24) * Math.PI * 2 + time * 2;
            segment(cx + fr * Math.cos(t0) * R, cy + Math.sin(t0) * R, cz + fz1 * Math.cos(t0) * R, cx + fr * Math.cos(t1) * R, cy + Math.sin(t1) * R, cz + fz1 * Math.cos(t1) * R,
              W, c * 0.6, c * 0.9, c);
          }
          if (k > 0.5 && rnd() < 0.5) { const th = rnd() * Math.PI * 2; fx.spark(cx + fr * Math.cos(th) * R, cy + Math.sin(th) * R, cz + fz1 * Math.cos(th) * R, 0, -1, 0, 0.5, 0.035, FOAM, { grav: 6 }); }
          if (k <= 0) { give(p.mirror); p.mirror = null; }
        }
      }
      // ---- 奔流：足もとの水・後ろの筋・横へ散るしぶき ----
      if (a.art === 'surf' && a.t >= 0.05 && a.t <= 0.92) {
        if (!p.pool) p.pool = take(artPools);
        if (p.pool) {
          p.pool.e.setPosition(f.x + fx0 * 0.2, y + 0.04, f.z + fz0 * 0.2); p.pool.e.setLocalScale(1.0, 1, 1.7); p.pool.e.setEulerAngles(0, yaw, 0);
          p.pool.mat.emissiveMapOffset.set(0, time * 2.4); p.pool.mat.opacityMapOffset.set(0, time * 2.4); p.pool.mat.opacity = 0.85; p.pool.mat.update();
        }
        wake(f, y, 1.0, 3);
        for (const sd of [-1, 1]) for (let n = 0; n < 2; n++) {
          fx.spark(f.x + rx * sd * 0.5, y + 0.15, f.z + rz * sd * 0.5, rx * sd * (2 + rnd() * 3) + fx0 * 2, 2 + rnd() * 3, rz * sd * (2 + rnd() * 3) + fz0 * 2, 0.45 + rnd() * 0.3,
            0.05 + rnd() * 0.05, rnd() < 0.5 ? FOAM : SEA, { grav: 10, drag: 0.4 });
        }
        // 前の波頭（膝の高さの弧）
        let ax = f.x + fx0 * 0.7 - rx * 0.8, az = f.z + fz0 * 0.7 - rz * 0.8, ay = y + 0.1;
        for (let k = 1; k <= 6; k++) {
          const s = -0.8 + (1.6 * k) / 6, h = 0.1 + 0.45 * (1 - (s * s) / 0.64);
          const bx = f.x + fx0 * (0.7 + 0.25 * (1 - (s * s) / 0.64)) + rx * s, bz = f.z + fz0 * (0.7 + 0.25 * (1 - (s * s) / 0.64)) + rz * s, by = y + h;
          segment(ax, ay, az, bx, by, bz, 0.26, 0.1, 0.25, 0.4); segment(ax, ay, az, bx, by, bz, 0.07, 0.4, 0.5, 0.55);
          ax = bx; ay = by; az = bz;
        }
      } else if (a.art === 'surf' && p.pool) { give(p.pool); p.pool = null; }
      // ---- 水龍鞭：振る前に剣へ水が集まる ----
      if (a.art === 'dragon' && a.t < 0.44) {
        const v = views.get(f), head = v?.weaponHead?.(tmp, (BLADE[f.weapon] || 0.75) * 0.9);
        if (head) for (let n = 0; n < 2; n++) {
          const th = rnd() * Math.PI * 2, r = 1.2 + rnd() * 0.8, sx = head.x + Math.cos(th) * r, sz = head.z + Math.sin(th) * r, sy = head.y + (rnd() - 0.5) * 1.2;
          fx.spark(sx, sy, sz, (head.x - sx) * 3, (head.y - sy) * 3, (head.z - sz) * 3, 0.3, 0.05, rnd() < 0.5 ? FOAM : SEA, { drag: 0.1 });
        }
      }
      // ---- 天水鏡：体を包む水の球 ----
      if (a.art === 'sphere' && (a.phase === 'in' || a.phase === 'hold' || (a.phase === 'out' && a.t < 0.12))) {
        if (!p.sphere) p.sphere = take(artSpheres);
        if (p.sphere) {
          const R = a.phase === 'in' ? lerp(0.3, 1.75, ease(a.t / (a.dur || 0.47))) : a.phase === 'hold' ? 1.75 + Math.sin(time * 6) * 0.05 : 1.75 * (1 - 0.15 * a.t / 0.12);
          const fl = flashes.get(f) || 0;
          p.sphere.e.setPosition(f.x, y + 0.95, f.z); p.sphere.e.setLocalScale(R, R * 0.92, R); p.sphere.e.setEulerAngles(8, time * 50, 0);
          p.sphere.mat.emissiveMapOffset.set(time * 0.4, -time * 0.7); p.sphere.mat.opacityMapOffset.set(time * 0.4, -time * 0.7);
          p.sphere.mat.opacity = (fp ? 0.2 : 0.55) + fl * 1.5; p.sphere.mat.emissiveIntensity = 1.2 + fl * 4; p.sphere.mat.update();
          // 球の面を回る水の筋
          if (!fp) for (let n = 0; n < 6; n++) {
            const lat = -0.6 + ((n * 37) % 10) / 10 * 1.2, rr = R * Math.cos(lat), yy = y + 0.95 + R * 0.92 * Math.sin(lat), a0 = time * (2.2 + n * 0.3) + n * 1.1;
            let ax = f.x + Math.cos(a0) * rr, az = f.z + Math.sin(a0) * rr;
            for (let j = 1; j <= 3; j++) {
              const a1 = a0 + j * 0.25, bx = f.x + Math.cos(a1) * rr, bz = f.z + Math.sin(a1) * rr, c = 0.35 + 0.15 * j;
              segment(ax, yy, az, bx, yy, bz, 0.07, c * 0.6, c * 0.9, c); ax = bx; az = bz;
            }
          }
          if (rnd() < 0.5) { const th = rnd() * Math.PI * 2; fx.spark(f.x + Math.cos(th) * R * 0.9, y + 0.1, f.z + Math.sin(th) * R * 0.9, 0, 1.5 + rnd(), 0, 0.5, 0.04, FOAM, { grav: 6 }); }
        }
      } else if (a.art === 'sphere' && p.sphere) { give(p.sphere); p.sphere = null; }
      // ---- 大海流：乗る波の形・前へ散る波しぶき・後ろの筋 ----
      if (a.art === 'tide') {
        const t = a.t, rise = Math.min(1, t / 0.34), fall = t > 1.46 ? Math.max(0, 1 - (t - 1.46) / 0.25) : 1;
        const H = (t < 0.34 ? 1.1 * ease(rise) : (f.lift || 0) + 0.95) * fall;
        if (!p.crest && fall > 0) { p.crest = take(artCrests); p.crestB = take(artCrestBodies); }
        if (p.crest) {
          const L = 2.6, Wd = 2.3;
          // 波頭の頂（形の z = −0.15）が乗る人の足もとに来るよう、形の元を後ろへ
          p.crest.e.setPosition(f.x - fx0 * 0.15 * L, y - 0.02, f.z - fz0 * 0.15 * L);
          p.crest.e.setLocalScale(Wd * 1.02, Math.max(0.01, H * 1.03), L * 1.02); p.crest.e.setEulerAngles(0, yaw, 0);
          p.crest.mat.emissiveMapOffset.set(time * 0.2, time * 1.6); p.crest.mat.opacityMapOffset.set(time * 0.2, time * 1.6);
          p.crest.mat.opacity = 0.95 * Math.min(1, fall * 1.5); p.crest.mat.update();
          if (p.crestB) {
            p.crestB.e.setPosition(f.x - fx0 * 0.15 * L, y - 0.03, f.z - fz0 * 0.15 * L);
            p.crestB.e.setLocalScale(Wd, Math.max(0.01, H), L); p.crestB.e.setEulerAngles(0, yaw, 0);
            p.crestB.mat.opacity = 0.7 * Math.min(1, fall * 1.5); p.crestB.mat.update();
          }
          if (fall <= 0) { give(p.crest); give(p.crestB); p.crest = null; p.crestB = null; }
          // 波頭の白いしぶき（頂の線から前へ）
          if (H > 0.3) for (let n = 0; n < 4; n++) {
            const s = (rnd() * 2 - 1) * Wd * 0.85, px = f.x + rx * s + fx0 * 0.3, pz = f.z + rz * s + fz0 * 0.3;
            fx.spark(px, y + H * 0.95, pz, fx0 * (3 + rnd() * 3), 1 + rnd() * 2.5, fz0 * (3 + rnd() * 3), 0.45 + rnd() * 0.3, 0.06 + rnd() * 0.06,
              rnd() < 0.6 ? FOAM : SEA, { grav: 9, drag: 0.4 });
          }
        }
        if (t > 0.2 && t < 1.46) wake(f, y, 3.6, 5);
      }
    }
    for (const f of pinned.keys()) if (!f.alive || f.action?.kind !== 'art') unpin(f);
    // ---- 残る水の筋 ----
    for (const [f, T] of wakes) {
      const pts = T.pts;
      while (pts.length && time - pts[0].t > 0.5) pts.shift();
      if (pts.length < 2) { if (!pts.length) wakes.delete(f); continue; }
      for (let i = 1; i < pts.length; i++) {
        const P = pts[i - 1], Q = pts[i], age = time - Q.t, ageP = time - P.t, c = Math.max(0, 1 - age / 0.5);
        const dx = Q.x - P.x, dz = Q.z - P.z, l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l;
        for (let j = 0; j < T.n; j++) {
          // 筋は広がりながら波打つ（まっすぐな白い線は、雪の上の板の跡に見えた）
          const u = T.n === 1 ? 0 : j / (T.n - 1) - 0.5;
          const oP = u * T.w * (1 + ageP * 1.2) + Math.sin(i * 1.3 + j * 2.1 + time * 9) * 0.12;
          const oQ = u * T.w * (1 + age * 1.2) + Math.sin((i + 1) * 1.3 + j * 2.1 + time * 9) * 0.12;
          const cc = c * (Math.abs(u) < 0.1 ? 0.3 : 0.22);   // 明るい地面の上で加算すると白くなるので、うすく
          segment(P.x + sx * oP, P.y + 0.05, P.z + sz * oP, Q.x + sx * oQ, Q.y + 0.05, Q.z + sz * oQ, 0.22 + age * 0.5, cc * 0.22, cc * 0.5, cc * 0.8);
        }
        // 筋のところどころの白い泡
        if (rnd() < 0.25 * c) fx.spark(Q.x + sx * (rnd() - 0.5) * T.w, Q.y + 0.1, Q.z + sz * (rnd() - 0.5) * T.w, 0, 0.6 + rnd(), 0, 0.35, 0.05 + rnd() * 0.04, FOAM, { grav: 4 });
      }
    }
    // ---- 水龍鞭：剣の先から伸びて、50° を払う太い水の龍 ----
    for (let i = dragons.length - 1; i >= 0; i--) {
      const D = dragons[i], f = D.f;
      D.t += dt;
      const SW = 0.18, LIFE = 0.55;
      if (D.t >= LIFE || !f.alive) { dragons.splice(i, 1); continue; }
      const u = Math.min(1, D.t / SW), fade = D.t < SW ? 1 : 1 - (D.t - SW) / (LIFE - SW);
      const v = views.get(f), head = v?.weaponHead?.(tmp, (BLADE[f.weapon] || 0.75) * 0.95);
      const bx = head ? head.x : f.x, by = head ? head.y : yOf(f) + 1.2, bz = head ? head.z : f.z;
      const sd = D.n % 2 ? -1 : 1, ARC = 70;
      const base = D.dir - sd * ARC / 2 + sd * ARC * ease(u);
      const reach = D.reach * (D.t < SW ? 0.55 + 0.45 * u : 1 - 0.4 * (1 - fade));
      const N = 18;
      let px = bx, py = by, pz = bz;
      for (let k = 1; k <= N; k++) {
        const sN = k / N, ang = (base - sd * 22 * sN * (D.t < SW ? 1 : 0.35)) * DEGR;
        const d = 0.4 + sN * reach, sag = Math.sin(sN * Math.PI) * 0.35 + Math.sin(time * 24 + k * 0.8) * 0.08;
        const qx = f.x - Math.sin(ang) * d, qz = f.z - Math.cos(ang) * d, qy = lerp(by, yOf(f) + 1.1, sN) - sag;
        const w = lerp(0.8, 0.3, sN) * (0.55 + 0.45 * fade);
        segment(px, py, pz, qx, qy, qz, w * 1.8, 0.1 * fade, 0.26 * fade, 0.42 * fade);
        segment(px, py, pz, qx, qy, qz, w, WATER[0] * 1.15 * fade, WATER[1] * 1.15 * fade, WATER[2] * 1.25 * fade);
        segment(px, py, pz, qx, qy, qz, w * 0.35, fade, fade, fade);
        // 体に巻く螺旋の筋（2 本）
        for (const ph of [0, Math.PI]) {
          const s0 = (k - 1) / N, a0 = s0 * 14 + time * 18 + ph, a1 = sN * 14 + time * 18 + ph, r0 = w * 0.75, r1 = w * 0.75;
          const ox0 = Math.cos(a0) * r0, oy0 = Math.sin(a0) * r0, ox1 = Math.cos(a1) * r1, oy1 = Math.sin(a1) * r1;
          const sx = Math.cos(ang), sz = -Math.sin(ang);
          segment(px + sx * ox0, py + oy0, pz + sz * ox0, qx + sx * ox1, qy + oy1, qz + sz * ox1, 0.07, 0.75 * fade, 0.92 * fade, fade);
        }
        if (rnd() < 0.45 * fade) fx.spark(qx, qy, qz, (rnd() - 0.5) * 2, 0.5 + rnd() * 2, (rnd() - 0.5) * 2, 0.45 + rnd() * 0.3, 0.05 + rnd() * 0.04, FOAM, { grav: 9, drag: 0.6 });
        px = qx; py = qy; pz = qz;
      }
      // 龍の頭（光と、開いた顎の 2 本の筋）
      fx.glow(px, py, pz, 1.8 * fade, 1e-3, [0.45, 0.8, 1]);
      const ha = (base - sd * 22) * DEGR, hx = -Math.sin(ha), hz = -Math.cos(ha);
      for (const s of [-1, 1]) segment(px, py, pz, px + hx * 0.7 + Math.cos(ha) * s * 0.25, py + s * 0.3, pz + hz * 0.7 - Math.sin(ha) * s * 0.25, 0.12, 0.7 * fade, 0.9 * fade, fade);
    }
    // ---- 弾けて広がる水の球 ----
    for (let i = spheresOut.length - 1; i >= 0; i--) {
      const S = spheresOut[i];
      S.t += dt;
      const u = Math.min(1, S.t / S.life), R = lerp(S.R0, S.R1, 1 - (1 - u) * (1 - u));
      S.it.e.setPosition(S.x, S.y, S.z); S.it.e.setLocalScale(R, R * 0.7, R);
      S.it.mat.opacity = 0.6 * (1 - u); S.it.mat.emissiveIntensity = 1.6; S.it.mat.update();
      if (u >= 1) { give(S.it); spheresOut.splice(i, 1); }
    }
    // ---- 水たまり（広がって、薄れる） ----
    for (let i = puddles.length - 1; i >= 0; i--) {
      const P = puddles[i];
      P.t += dt;
      const u = P.t / P.life, R = P.R * (0.4 + 0.6 * ease(Math.min(1, P.t / 0.25))) * (1 + u * 0.2);
      P.it.e.setPosition(P.x, P.y + 0.03, P.z); P.it.e.setLocalScale(R, 1, R); P.it.e.setEulerAngles(0, 0, 0);
      P.it.mat.emissiveMapOffset.set(0, -time * 0.8); P.it.mat.opacityMapOffset.set(0, -time * 0.8);
      P.it.mat.opacity = 0.85 * (1 - Math.pow(Math.min(1, u), 2)); P.it.mat.update();
      if (u >= 1) { give(P.it); puddles.splice(i, 1); }
    }
    for (const [f, s] of flashes) { const n = s - dt; if (n <= 0) flashes.delete(f); else flashes.set(f, n); }
  }
  /** 奔流・大海流の後ろに残す筋の点（0.06 秒ごと） */
  function wake(f, y, w, n) {
    let T = wakes.get(f);
    if (!T) { T = { pts: [], w, n }; wakes.set(f, T); }
    T.w = w; T.n = n;
    const last = T.pts[T.pts.length - 1];
    if (!last || time - last.t > 0.06) T.pts.push({ x: f.x, y, z: f.z, t: time });
  }

  function burstSpark(x, y, z, c, sp) {
    const a = rnd() * Math.PI * 2, e = (rnd() - 0.3) * 1.2, v = sp * (0.4 + rnd() * 0.6);
    fx.spark(x, y, z, Math.cos(a) * v, e * v * 0.6, Math.sin(a) * v, 0.18 + rnd() * 0.25, 0.04 + rnd() * 0.04, c, { drag: 0.05, flick: true });
  }

  /** 体の形に走る稲妻（稲妻の姿） */
  const BODY = [[0, 1.72], [0, 1.4], [0.32, 1.35], [-0.32, 1.35], [0.45, 0.95], [-0.45, 0.95], [0, 0.95], [0.15, 0.05], [-0.15, 0.05]];
  function boltFigure(f, k = 1) {
    const y = yOf(f), a = (f.yaw * Math.PI) / 180, ca = Math.cos(a), sa = -Math.sin(a);
    const P = (i) => { const [r, h] = BODY[i]; return [f.x + ca * r + (rnd() - 0.5) * 0.15, y + h + (rnd() - 0.5) * 0.1, f.z + sa * r + (rnd() - 0.5) * 0.15]; };
    for (let n = 0; n < 6; n++) {
      const p = P(Math.floor(rnd() * BODY.length)), q = P(Math.floor(rnd() * BODY.length));
      const c = rnd() < 0.5 ? [1, 1, 1] : TH;
      bolt(p[0], p[1], p[2], q[0], q[1], q[2], 4, 0.18, (0.04 + rnd() * 0.05) * k, c[0] * k, c[1] * k, c[2] * k);
    }
    fx.glow(f.x, y + 1.1, f.z, 1.6 * k, 1e-3, TH.map((c) => c * 0.8));
  }

  return {
    update(dt) {
      if (dt <= 0) { lineE.enabled = lineUsed > 0; return; }
      time += dt;
      lineUsed = 0;
      right.copy(camera.right); up.copy(camera.up);

      // ---- 水 ----
      for (let i = active.length - 1; i >= 0; i--) {
        const A = active[i];
        A.t += dt;
        if (A.kind === 'tornado') {
          const S = ULT_SPECS.shield, f = A.f, rise = Math.min(1, A.t / S.at), out = Math.max(0, (A.t - S.at) / 0.7);
          const H = lerp(0.6, 5.8, ease(rise)) * (1 + out * 0.3), s = lerp(0.7, 1.3, rise) * (1 + out * 1.4);
          const fade = 1 - ease(out);
          for (const [it, dir, sp] of [[A.tw.a, 1, 520], [A.tw.b, -1, 380]]) {
            it.e.setPosition(f.x, yOf(f) - 0.05, f.z);
            it.e.setLocalScale(s * (dir > 0 ? 1 : 0.82), H * (dir > 0 ? 1 : 0.9), s * (dir > 0 ? 1 : 0.82));
            it.e.setEulerAngles(0, time * sp * dir, 0);
            it.mat.emissiveMapOffset.set(0, -time * 1.8); it.mat.opacityMapOffset.set(0, -time * 1.8);
            it.mat.opacity = (dir > 0 ? 0.9 : 0.7) * fade * Math.min(1, A.t / 0.15);
            it.mat.update();
          }
          // 昇るしぶき
          if (fade > 0.05 && rnd() < 0.6) for (let n = 0; n < 2; n++) {
            const th = rnd() * Math.PI * 2, r = s * (0.6 + rnd() * 0.5), hy = rnd() * H * 0.8;
            fx.spark(f.x + Math.cos(th) * r, yOf(f) + hy, f.z + Math.sin(th) * r, -Math.sin(th) * 4, 2 + rnd() * 2, Math.cos(th) * 4, 0.4 + rnd() * 0.3, 0.03 + rnd() * 0.03, [0.7, 0.9, 1], { grav: 8, drag: 0.6 });
          }
          if (out >= 1) { A.tw.a.e.enabled = false; A.tw.b.e.enabled = false; A.tw.busy = false; active.splice(i, 1); }
        } else if (A.kind === 'wave') {
          const u = Math.min(1, A.t / A.life), R = lerp(1.2, A.R * 1.05, 1 - (1 - u) * (1 - u)), H = lerp(2.6, 0.25, u);
          A.it.e.setPosition(A.x, A.y - 0.05, A.z);
          A.it.e.setLocalScale(R, H, R);
          A.it.mat.emissiveMapOffset.set(time * 0.6, -time * 1.2); A.it.mat.opacityMapOffset.set(time * 0.6, -time * 1.2);
          A.it.mat.opacity = 0.95 * (1 - Math.pow(u, 2.2));
          A.it.mat.update();
          // 波頭から上がるしぶき
          for (let n = 0; n < 7; n++) {
            const th = rnd() * Math.PI * 2, r = R * (0.88 + rnd() * 0.08);
            fx.spark(A.x + Math.cos(th) * r, A.y + H * 0.9, A.z + Math.sin(th) * r, Math.cos(th) * 3, 2 + rnd() * 4, Math.sin(th) * 3, 0.45 + rnd() * 0.35, 0.04 + rnd() * 0.05, [0.75, 0.92, 1], { grav: 9, drag: 0.6 });
          }
          if (u >= 1) { A.it.e.enabled = false; A.it.busy = false; active.splice(i, 1); }
        }
      }
      // 水の衣：体に巻く細い渦。時々しずく
      for (const f of fighters) {
        const has = f.alive && f.aura?.kind === 'water' && !f.hidden;
        let v = veilOf.get(f);
        if (has && !v) { v = veils.find((x) => !x.busy); if (v) { v.busy = true; v.e.enabled = true; veilOf.set(f, v); } }
        if (!has && v) { v.busy = false; v.e.enabled = false; veilOf.delete(f); continue; }
        if (!v) continue;
        const fp = f === me && firstPerson();
        v.e.enabled = !fp;   // 一人称では自分の渦を出さない（目の前をふさぐ）
        const k = Math.min(1, (f.aura.time - f.aura.left) / 0.4) * Math.min(1, f.aura.left / 0.8);
        v.e.setPosition(f.x, yOf(f) + 0.05, f.z); v.e.setLocalScale(1, 2.1, 1); v.e.setEulerAngles(0, time * 300, 0);
        v.mat.emissiveMapOffset.set(0, -time * 1.4); v.mat.opacityMapOffset.set(0, -time * 1.4);
        v.mat.opacity = 0.55 * k; v.mat.update();
        if (rnd() < dt * 12) { const th = rnd() * Math.PI * 2; fx.spark(f.x + Math.cos(th) * 0.7, yOf(f) + 0.4 + rnd() * 1.6, f.z + Math.sin(th) * 0.7, 0, -0.5, 0, 0.5, 0.04, [0.65, 0.88, 1], { grav: 6 }); }
      }

      // ---- 雷 ----
      for (const f of fighters) {
        if (!f.alive) { trails.delete(f); continue; }
        const dodging = f.action?.kind === 'dodge' || !!f.sprinting;
        const form = !!f.boltForm || (f.aura?.kind === 'thunder' && dodging);
        if (form) {
          if (!(f === me && firstPerson() && !f.boltForm)) boltFigure(f);
          const tr = trails.get(f) || []; tr.push({ x: f.x, y: yOf(f) + 1.0, z: f.z, t: time }); trails.set(f, tr);
        } else if (f.aura?.kind === 'thunder' && rnd() < 0.6 && !(f === me && firstPerson())) {
          // 雷の衣：体のまわりでぱちぱち
          const y = yOf(f), a1 = rnd() * Math.PI * 2, a2 = a1 + (rnd() - 0.5) * 2, h1 = 0.2 + rnd() * 1.5;
          bolt(f.x + Math.cos(a1) * 0.4, y + h1, f.z + Math.sin(a1) * 0.4, f.x + Math.cos(a2) * 0.4, y + h1 + (rnd() - 0.5) * 0.8, f.z + Math.sin(a2) * 0.4, 3, 0.1, 0.04, TH[0], TH[1], TH[2]);
        }
        const tr = trails.get(f);
        if (tr) {
          while (tr.length && time - tr[0].t > 0.3) tr.shift();
          for (let i = 1; i < tr.length; i++) {
            const k = 1 - (time - tr[i].t) / 0.3, a = tr[i - 1], b = tr[i];
            if (Math.hypot(b.x - a.x, b.z - a.z) < 0.02) continue;
            bolt(a.x, a.y, a.z, b.x, b.y, b.z, 3, 0.25, 0.22 * k, TH[0] * k, TH[1] * k, TH[2] * k);
            bolt(a.x, a.y, a.z, b.x, b.y, b.z, 2, 0.1, 0.07 * k, k, k, k);
          }
          if (!tr.length) trails.delete(f);
        }
      }
      // 稲妻の道の残像（ちらつく）
      for (let i = paths.length - 1; i >= 0; i--) {
        const P = paths[i];
        P.t += dt;
        const k = Math.max(0, 1 - P.t / P.life) * (0.5 + 0.5 * Math.abs(Math.sin(time * 37)));
        const pc0 = P.c || TH, pw = P.w || 0.09;
        for (let j = 1; j < P.pts.length; j++) {
          const a = P.pts[j - 1], b = P.pts[j];
          bolt(a.x, a.y + 1.0, a.z, b.x, b.y + 1.0, b.z, 4, 0.3, pw * k, pc0[0] * k * 0.8, pc0[1] * k * 0.8, pc0[2] * k * 0.8);
          if (P.c) bolt(a.x, a.y + 1.0, a.z, b.x, b.y + 1.0, b.z, 4, 0.25, 0.03 * k, k, k, k);   // 白い芯
        }
        if (P.t >= P.life) paths.splice(i, 1);
      }
      // 踏み込みの斬撃の光の筋
      for (let i = slashes.length - 1; i >= 0; i--) {
        const S = slashes[i];
        S.t += dt;
        const k = Math.max(0, 1 - S.t / S.life);
        const a = S.from, b = S.to;
        segment(a.x, a.y + 1.1, a.z, b.x, b.y + 1.1, b.z, 0.5 * k, TH[0] * k, TH[1] * k, TH[2] * k);
        segment(a.x, a.y + 1.1, a.z, b.x, b.y + 1.1, b.z, 0.14 * k, k, k, k);
        bolt(a.x, a.y + 1.1, a.z, b.x, b.y + 1.1, b.z, 8, 0.35, 0.08 * k, k, k, k);
        if (S.t >= S.life) slashes.splice(i, 1);
      }
      // 空からの落雷
      for (let i = skyBolts.length - 1; i >= 0; i--) {
        const B = skyBolts[i];
        B.t += dt;
        const k = Math.max(0, 1 - B.t / B.life) * (0.6 + 0.4 * Math.abs(Math.sin(time * 53)));
        const top = B.big ? 30 : 16, w = B.big ? 0.5 : 0.22;
        for (let n = 0; n < (B.big ? 3 : 2); n++) {
          const ox = (rnd() - 0.5) * 3, oz = (rnd() - 0.5) * 3;
          bolt(B.x + ox, B.y + top, B.z + oz, B.x, B.y, B.z, B.big ? 14 : 9, B.big ? 1.6 : 0.9, w * k, TH[0] * k, TH[1] * k, TH[2] * k);
          bolt(B.x + ox, B.y + top, B.z + oz, B.x, B.y, B.z, B.big ? 14 : 9, B.big ? 1.4 : 0.8, w * 0.35 * k, k, k, k);
        }
        if (B.t < 0.05) fx.glow(B.x, B.y + 1, B.z, B.big ? 6 : 3.5, 0.2, [0.85, 0.75, 1]);   // 大きく白い光は画面が白く飛んだ（写して小さく・紫寄りに）
        if (B.t >= B.life) skyBolts.splice(i, 1);
      }
      updateThunderArts(dt);   // 紫電劍聖の特殊・特式の雷
      updateEarthArts(dt);     // 巖嶽槍王の特殊・特式（飛ぶ斧槍・岩の鎖・降る岩の槍）
      updateFireArts(dt);      // 紅焔鎚王の特殊・特式（天焔の炎の柱・咆焔の炎・炎の尾）
      updateWindArts(dt);      // 天翔弓聖の特殊・特式（龍卷の竜巻・影矢の飛ぶ矢・風になった体・宙の風）
      updateHolyArts(dt);      // 天啓聖者の技・特殊・特式（光の柱・光の鎖・駆け込む光の筋）

      // ---- 風（颶風一矢） ----
      for (const f of fighters) {
        if (!f.alive || !f.greatBow || f.hidden) continue;
        const y = yOf(f), bp = views.get(f)?.bowPos?.(tmp);
        // 体のまわりを昇る 2 本の螺旋の風
        if (!(f === me && firstPerson())) {
          for (let j = 0; j < 2; j++) {
            let px = 0, py = 0, pz = 0;
            for (let n = 0; n <= 20; n++) {
              const v = n / 20, th = time * 9 + v * 8 + j * Math.PI, r = 0.8 + v * 0.5;
              const x = f.x + Math.cos(th) * r, yy = y + v * 2.6, z = f.z + Math.sin(th) * r;
              if (n) { const k = Math.sin(v * Math.PI) * 0.9; segment(px, py, pz, x, yy, z, 0.07, WIND[0] * k, WIND[1] * k, WIND[2] * k); }
              px = x; py = yy; pz = z;
            }
          }
        }
        // 弓へ吸い込まれる風の粒
        if (bp) for (let n = 0; n < 4; n++) {
          const th = rnd() * Math.PI * 2, R = 1.5 + rnd() * 1.2, sx = bp.x + Math.cos(th) * R, sy = bp.y + (rnd() - 0.5) * 1.6, sz = bp.z + Math.sin(th) * R, life = 0.3;
          fx.spark(sx, sy, sz, (bp.x - sx) / life, (bp.y - sy) / life, (bp.z - sz) / life, life, 0.035, rnd() < 0.5 ? WIND : [0.9, 1, 0.95], { drag: 1 });
        }
      }
      // 嵐の大矢：光の芯・3 本の螺旋の風・後ろへ散る風の粒
      for (const p of combat.projectiles) {
        if (!p.storm || p.stuck) continue;
        const sp = Math.hypot(p.vx, p.vy, p.vz) || 1, dx = p.vx / sp, dy = p.vy / sp, dz = p.vz / sp;
        // 進む向きに直角な 2 つの向き
        let ux = -dz, uy = 0, uz = dx; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
        const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
        const back = Math.min(12, Math.hypot(p.x - p.x0, p.y - p.y0, p.z - p.z0));
        segment(p.x - dx * back * 0.6, p.y - dy * back * 0.6, p.z - dz * back * 0.6, p.x, p.y, p.z, 0.7, WIND[0] * 0.6, WIND[1] * 0.6, WIND[2] * 0.6);
        segment(p.x - dx * 3, p.y - dy * 3, p.z - dz * 3, p.x + dx * 0.6, p.y + dy * 0.6, p.z + dz * 0.6, 0.22, 1, 1, 1);
        fx.glow(p.x, p.y, p.z, 1.6, 1e-3, [0.8, 1, 0.85]);
        for (let j = 0; j < 3; j++) {
          let qx = 0, qy = 0, qz = 0;
          for (let n = 0; n <= 28; n++) {   // 細かく刻む（前は 16 で、写すとカクカクの線に見えた）
            const s = (n / 28) * back, th = time * 30 + s * 1.0 + j * 2.094, r = 0.3 + s * 0.06;
            const c = Math.cos(th) * r, d = Math.sin(th) * r;
            const x = p.x - dx * s + ux * c + vx * d, y = p.y - dy * s + uy * c + vy * d, z = p.z - dz * s + uz * c + vz * d;
            if (n) { const k = (1 - n / 28) * 0.9; segment(qx, qy, qz, x, y, z, 0.09, WIND[0] * k + 0.2 * k, WIND[1] * k + 0.1 * k, WIND[2] * k + 0.2 * k); }
            qx = x; qy = y; qz = z;
          }
        }
        for (let n = 0; n < 6; n++) {
          const th = rnd() * Math.PI * 2, c = Math.cos(th), d = Math.sin(th), v = 3 + rnd() * 4;
          fx.spark(p.x - dx * rnd() * 2, p.y - dy * rnd() * 2, p.z - dz * rnd() * 2, (ux * c + vx * d) * v - dx * 6, (uy * c + vy * d) * v, (uz * c + vz * d) * v - dz * 6,
            0.35 + rnd() * 0.3, 0.04 + rnd() * 0.04, rnd() < 0.5 ? WIND : [0.95, 1, 0.95], { drag: 0.3 });
        }
      }

      // ---- 岩の槍（千岩槍獄）：突き上がる（少し行き過ぎて戻る）→ 立つ → 沈む ----
      let sv = 0;
      for (let i = spikes.length - 1; i >= 0; i--) {
        const K = spikes[i];
        K.t += dt;
        if (K.t >= K.life) { spikes.splice(i, 1); continue; }
      }
      for (const K of spikes) {
        if (K.t < 0) continue;
        const u = Math.min(1, K.t / K.rise), over = u < 1 ? u * (1 + 0.25 * Math.sin(u * Math.PI)) : 1;
        const sink = K.t > K.life - K.sink ? (K.life - K.t) / K.sink : 1;
        const k = Math.max(0, Math.min(over, 1.1) * sink), yo = -(1 - k) * K.h * 1.05;
        const ax = K.x + K.tx * K.h, ay = K.y + K.h + yo, az = K.z + K.tz * K.h;
        for (let j = 0; j < 5; j++) {
          const t0 = K.a0 + (j / 5) * Math.PI * 2, t1 = K.a0 + ((j + 1) / 5) * Math.PI * 2;
          const bx0 = K.x + Math.cos(t0) * K.r * K.b[j], bz0 = K.z + Math.sin(t0) * K.r * K.b[j];
          const bx1 = K.x + Math.cos(t1) * K.r * K.b[(j + 1) % 5], bz1 = K.z + Math.sin(t1) * K.r * K.b[(j + 1) % 5];
          const by = K.y + yo - 0.25;
          // 面の向き（外向き）
          const ex = bx1 - bx0, ey = 0, ez = bz1 - bz0, fx2 = ax - bx0, fy2 = ay - by, fz2 = az - bz0;
          let nx = ey * fz2 - ez * fy2, ny = ez * fx2 - ex * fz2, nz = ex * fy2 - ey * fx2;
          const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          if (nx * (bx0 + bx1 - 2 * K.x) + nz * (bz0 + bz1 - 2 * K.z) < 0) { nx = -nx; ny = -ny; nz = -nz; }
          // 光の向きは上へ寄せる（面はほぼ縦なので、日の当たらない側は空の光もほとんど受けず真っ黒に見えた。2026-12-30）
          ny += 0.5; { const l2 = Math.hypot(nx, ny, nz) || 1; nx /= l2; ny /= l2; nz /= l2; }
          const sh = K.shade * (0.72 + 0.28 * ((j * 7) % 3) / 2);   // 面ごとに明るさを変えて岩の角を見せる
          for (const [px, py, pz, top] of [[bx0, by, bz0, 0], [bx1, by, bz1, 0], [ax, ay, az, 1]]) {
            if (sv >= SV) break;
            spikePos[sv * 3] = px; spikePos[sv * 3 + 1] = py; spikePos[sv * 3 + 2] = pz;
            spikeNor[sv * 3] = nx; spikeNor[sv * 3 + 1] = ny; spikeNor[sv * 3 + 2] = nz;
            const c = top ? 1.0 * sh : 0.7 * sh;   // 根もとは暗く、先は明るい（岩の色は材質）
            spikeCol[sv * 4] = c; spikeCol[sv * 4 + 1] = c * 0.97; spikeCol[sv * 4 + 2] = c * 0.92; spikeCol[sv * 4 + 3] = 1;
            sv++;
          }
        }
      }
      for (let v = sv; v < SV; v++) { spikePos[v * 3 + 1] = -9999; }
      spikeE.enabled = sv > 0;
      if (sv) { spikeMesh.setPositions(spikePos); spikeMesh.setNormals(spikeNor); spikeMesh.setColors(spikeCol); spikeMesh.update(pc.PRIMITIVE_TRIANGLES); }
      // 割れ目（地の割れ目は琥珀、溶けた割れ目は橙）：中から外へ走り、光りながら消える
      for (let i = cracks.length - 1; i >= 0; i--) {
        const C = cracks[i];
        C.t += dt;
        if (C.t >= C.life) { cracks.splice(i, 1); continue; }
        const grow = Math.min(1, C.t / C.grow), k = Math.min(1, (C.life - C.t) / 0.6) * (0.75 + 0.25 * Math.sin(time * 9 + i));
        const n = C.pts.length - 1, upto = grow * n;
        for (let j = 1; j <= n; j++) {
          if (j - 1 > upto) break;
          const a = C.pts[j - 1], b0 = C.pts[j], m = Math.min(1, upto - (j - 1));
          const bx = a.x + (b0.x - a.x) * m, bz = a.z + (b0.z - a.z) * m;
          const w = 0.22 * (1 - (j / n) * 0.6);
          segment(a.x, a.y, a.z, bx, b0.y, bz, w, C.c[0] * k, C.c[1] * k, C.c[2] * k);
        }
      }
      // 岩の鎧：足もとから琥珀の粒が昇る
      for (const f of fighters) {
        if (!f.alive || f.hidden || f.aura?.kind !== 'rock' || (f === me && firstPerson())) continue;
        if (rnd() < dt * 14) { const th = rnd() * 6.28; fx.spark(f.x + Math.cos(th) * 0.5, yOf(f) + 0.1, f.z + Math.sin(th) * 0.5, 0, 0.8 + rnd(), 0, 0.8, 0.04, EARTH, { drag: 0.5 }); }
        if (rnd() < dt * 3) chip(f.x + (rnd() - 0.5) * 0.6, yOf(f) + 0.3 + rnd() * 1.2, f.z + (rnd() - 0.5) * 0.6, 0, 0.5, 0, 0.6, 0.04, rockCol(), yOf(f));
      }

      // ---- 炎の柱（紅蓮崩天）：跳ぶ体を包んで昇り、叩きつけた後に消える ----
      for (let i = fireActs.length - 1; i >= 0; i--) {
        const A = fireActs[i], f = A.f, S = ULT_SPECS.blunt;
        A.t += dt;
        const up = Math.min(1, A.t / S.jump.from), after = Math.max(0, (A.t - S.at) / 0.5);
        const lift = f.lift || 0, H = lerp(1.0, 6.5, ease(up)) + lift * 1.1, sc = lerp(0.6, 1.0, up) * (1 + after * 1.6 + lift * 0.12);
        const fade = 1 - ease(after);
        for (const [it, dir, sp] of [[A.p.a, 1, 460], [A.p.b, -1, 340]]) {
          it.e.setPosition(f.x, yOf(f) - 0.05, f.z);
          it.e.setLocalScale(sc * (dir > 0 ? 1 : 0.78), H * (dir > 0 ? 1 : 0.92), sc * (dir > 0 ? 1 : 0.78));
          it.e.setEulerAngles(0, time * sp * dir, 0);
          it.mat.emissiveMapOffset.set(0, -time * 2.4); it.mat.opacityMapOffset.set(0, -time * 2.4);
          it.mat.opacity = (dir > 0 ? 0.95 : 0.7 * (1 - Math.min(0.6, lift * 0.2))) * fade * Math.min(1, A.t / 0.15);   // 宙にいる間は内を薄く（体が隠れない）
          it.mat.update();
        }
        // 火の粉（跳んでいる間は体から尾を引く）
        if (fade > 0.05) for (let n = 0; n < 3; n++) {
          const th = rnd() * 6.28, r = sc * (0.5 + rnd() * 0.6);
          fx.spark(f.x + Math.cos(th) * r, yOf(f) + lift + rnd() * 1.6, f.z + Math.sin(th) * r, (rnd() - 0.5) * 1.5, 2 + rnd() * 3, (rnd() - 0.5) * 1.5, 0.5 + rnd() * 0.4, 0.05 + rnd() * 0.05,
            rnd() < 0.5 ? [1, 0.45, 0.08] : [1, 0.82, 0.35], { grav: -1, drag: 0.6 });
        }
        if (after >= 1 || !f.alive) { A.p.a.e.enabled = false; A.p.b.e.enabled = false; A.p.busy = false; fireActs.splice(i, 1); }
      }
      // 紅蓮の衣：体から火の粉と小さな炎
      for (const f of fighters) {
        if (!f.alive || f.hidden || f.aura?.kind !== 'fire' || (f === me && firstPerson())) continue;
        if (rnd() < dt * 22) {
          const th = rnd() * 6.28, r = 0.25 + rnd() * 0.25;
          fx.spark(f.x + Math.cos(th) * r, yOf(f) + 0.3 + rnd() * 1.4, f.z + Math.sin(th) * r, 0, 1.2 + rnd() * 1.5, 0, 0.45 + rnd() * 0.3, 0.05 + rnd() * 0.04,
            rnd() < 0.6 ? [1, 0.42, 0.08] : [1, 0.75, 0.3], { grav: -1, drag: 0.8 });
        }
      }

      // ---- 光の門（天門開闢）：金の二重の輪・回る光の筋・最後に太い光の柱 ----
      for (let i = gates.length - 1; i >= 0; i--) {
        const G = gates[i];
        G.t += dt;
        if (G.t >= G.life) { gates.splice(i, 1); continue; }
        const open = ease(G.t / 0.45), k = open * Math.min(1, (G.life - G.t) / 0.4) * (0.85 + 0.15 * Math.sin(time * 6));
        const R1 = 5.2 * open, R2 = 3.4 * open, N = 28;
        for (const [R, w, c, spin] of [[R1, 0.32, HOLY, 0.25], [R2, 0.2, [1, 0.95, 0.75], -0.4]]) {
          for (let j = 0; j < N; j++) {
            const a0 = (j / N) * Math.PI * 2 + time * spin, a1 = ((j + 1) / N) * Math.PI * 2 + time * spin;
            segment(G.x + Math.cos(a0) * R, G.y, G.z + Math.sin(a0) * R, G.x + Math.cos(a1) * R, G.y, G.z + Math.sin(a1) * R, w, c[0] * k, c[1] * k, c[2] * k);
          }
        }
        for (let j = 0; j < 12; j++) {   // 回る光の筋（門の中）
          const a = (j / 12) * Math.PI * 2 - time * 0.6;
          segment(G.x + Math.cos(a) * R2 * 0.2, G.y, G.z + Math.sin(a) * R2 * 0.2, G.x + Math.cos(a) * R1 * 0.95, G.y, G.z + Math.sin(a) * R1 * 0.95, 0.16, HOLY[0] * k * 0.7, HOLY[1] * k * 0.7, HOLY[2] * k * 0.7);
        }
        if (rnd() < 0.5) fx.glow(G.x, G.y, G.z, 4.5 * open, 0.12, HOLY.map((c) => c * 0.38 * k));   // 門の真ん中の光（強すぎると白く飛ぶ）
        // 光の柱：門から地面へ（太い筋を重ねる）
        if (G.pillar !== undefined) {
          G.pillar += dt;
          const pk = Math.max(0, 1 - G.pillar / 0.8) * Math.min(1, G.pillar / 0.06);
          if (pk > 0) {
            // 前は幅 3.6 m と白い芯 1.4 m で、画面が白く飛んだ（共通の光の柱も重なる）。細く、金色に
            segment(G.px, G.py, G.pz, G.x, G.y, G.z, 2.2 * pk, HOLY[0] * pk * 0.6, HOLY[1] * pk * 0.55, HOLY[2] * pk * 0.4);
            segment(G.px, G.py, G.pz, G.x, G.y, G.z, 0.7 * pk, pk * 0.8, pk * 0.75, pk * 0.55);
          }
        }
      }
      // 光の槍：門から落ちる（光の芯と、金の尾）
      for (let i = spears.length - 1; i >= 0; i--) {
        const P = spears[i];
        P.t += dt;
        const u = Math.min(1, P.t / P.fall);
        const hx = lerp(P.from.x, P.x, u), hy = lerp(P.from.y, P.y, u), hz = lerp(P.from.z, P.z, u);
        const dx = P.x - P.from.x, dy = P.y - P.from.y, dz = P.z - P.from.z, dl = Math.hypot(dx, dy, dz) || 1, L = Math.min(4, dl * u);
        segment(hx - (dx / dl) * L, hy - (dy / dl) * L, hz - (dz / dl) * L, hx, hy, hz, 0.34, HOLY[0], HOLY[1], HOLY[2]);
        segment(hx - (dx / dl) * L * 0.6, hy - (dy / dl) * L * 0.6, hz - (dz / dl) * L * 0.6, hx, hy, hz, 0.1, 1, 1, 0.95);
        if (P.t >= P.fall + 0.05) spears.splice(i, 1);
      }
      // 光輪：頭の上の金の輪（宙に浮いている間も）・時々光の粒
      for (const f of fighters) {
        if (!f.alive || f.hidden || f.aura?.kind !== 'holy' || (f === me && firstPerson())) continue;
        const k = Math.min(1, (f.aura.time - f.aura.left) / 0.4) * Math.min(1, f.aura.left / 0.6);
        const hy = yOf(f) + (f.lift || 0) + 2.0, N = 14, R = 0.3;
        for (let j = 0; j < N; j++) {
          const a0 = (j / N) * Math.PI * 2, a1 = ((j + 1) / N) * Math.PI * 2;
          segment(f.x + Math.cos(a0) * R, hy, f.z + Math.sin(a0) * R, f.x + Math.cos(a1) * R, hy, f.z + Math.sin(a1) * R, 0.07, HOLY[0] * k, HOLY[1] * k, HOLY[2] * k);
        }
        if (rnd() < dt * 8) { const th = rnd() * 6.28; fx.spark(f.x + Math.cos(th) * 0.5, yOf(f) + 0.3 + rnd() * 1.4, f.z + Math.sin(th) * 0.5, 0, 0.6, 0, 0.7, 0.035, HOLY, { drag: 0.5 }); }
      }
      // 祓魔僧が浮いて昇る間：まわりを昇る光の粒
      for (const f of fighters) {
        if (!f.alive || f.char !== 'cleric' || f.action?.kind !== 'ult' || !(f.lift > 0.05)) continue;
        for (let n = 0; n < 2; n++) {
          const th = time * 4 + n * Math.PI + rnd() * 0.4, r = 0.9;
          fx.spark(f.x + Math.cos(th) * r, yOf(f) + rnd() * (f.lift + 1.8), f.z + Math.sin(th) * r, -Math.sin(th) * 1.5, 2 + rnd() * 2, Math.cos(th) * 1.5, 0.6, 0.045, rnd() < 0.5 ? HOLY : [1, 1, 0.9], { drag: 0.6 });
        }
      }
      // 返した光：光輪の人から、攻めた人へ走る
      for (let i = beams.length - 1; i >= 0; i--) {
        const B = beams[i];
        B.t += dt;
        const k = Math.max(0, 1 - B.t / B.life);
        segment(B.a.x, B.a.y, B.a.z, B.b.x, B.b.y, B.b.z, 0.22 * k, HOLY[0] * k, HOLY[1] * k, HOLY[2] * k);
        segment(B.a.x, B.a.y, B.a.z, B.b.x, B.b.y, B.b.z, 0.07 * k, k, k, k);
        if (B.t >= B.life) beams.splice(i, 1);
      }

      // ---- 状態異常の続き（濡・重・崩）と纏 ----
      for (const f of fighters) {
        if (!f.alive || f.hidden) continue;
        const fp = f === me && firstPerson(), y = yOf(f) + (f.lift || 0);
        if (f.wet > 0 && !fp && rnd() < dt * 30) {   // 濡：体からしずくが落ちる（写すと小さくて見えなかったので、大きく多く）
          const a = rnd() * 6.28, r = 0.18 + rnd() * 0.2;
          fx.spark(f.x + Math.cos(a) * r, y + 0.5 + rnd() * 1.3, f.z + Math.sin(a) * r, 0, -0.5, 0, 0.6, 0.045 + rnd() * 0.02, [0.55, 0.82, 1], { grav: 9 });
        }
        if (f.heavy > 0 && rnd() < dt * 12) {   // 重：足もとの砂ぼこりと、落ちる小石
          const a = rnd() * 6.28, r = 0.3 + rnd() * 0.3;
          fx.spark(f.x + Math.cos(a) * r, y + 0.05, f.z + Math.sin(a) * r, Math.cos(a) * 0.4, 0.3 + rnd() * 0.4, Math.sin(a) * 0.4, 0.7, 0.07, [0.62, 0.5, 0.34], { drag: 0.8 });
          if (rnd() < 0.3) chip(f.x + (rnd() - 0.5) * 0.5, y + 0.8 + rnd() * 0.8, f.z + (rnd() - 0.5) * 0.5, 0, 0, 0, 0.5, 0.03, rockCol(), y);
        }
        if (f.broken > 0 && !fp) {   // 崩：体のまわりを風の筋が回る
          const W = ELC('wind'), k = Math.min(1, f.broken / 0.5);
          for (let j = 0; j < 2; j++) {
            let px = 0, py = 0, pz = 0;
            for (let n = 0; n <= 8; n++) {
              const v = n / 8, th = time * 10 + v * 3 + j * Math.PI, r = 0.55;
              const x = f.x + Math.cos(th) * r, yy = y + 0.3 + v * 1.4, z = f.z + Math.sin(th) * r;
              if (n) segment(px, py, pz, x, yy, z, 0.05, W[0] * k * 0.8, W[1] * k * 0.8, W[2] * k * 0.8);
              px = x; py = yy; pz = z;
            }
          }
        }
        if (f.enchant) {   // 纏：武器に沿って属性の粒と、武器の頭に小さな光（写すと粒が小さくて見えなかったので、大きく多く）
          const v = views.get(f), c = ELC(f.enchant), isBow = WEAPONS[f.weapon]?.kind === 'bow', L = BLADE[f.weapon] || 0.6;
          const head = isBow ? v?.bowPos?.(tmp) : v?.weaponHead?.(tmp, L * 0.85);
          if (head) fx.glow(head.x, head.y, head.z, 0.45, 1e-3, c.map((k) => k * 0.55));
          const n = rnd() < dt * 40 ? 1 : 0;
          const p = n && (isBow ? v?.bowPos?.(tmp) : v?.weaponHead?.(tmp, L * (0.25 + rnd() * 0.75)));
          if (p) {
            const fire = f.enchant === 'fire', water = f.enchant === 'water', earth = f.enchant === 'earth';
            fx.spark(p.x + (rnd() - 0.5) * 0.08, p.y + (rnd() - 0.5) * 0.08, p.z + (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.5, fire ? 0.9 : water || earth ? -0.3 : 0.3, (rnd() - 0.5) * 0.5,
              0.4 + rnd() * 0.25, 0.04 + rnd() * 0.03, rnd() < 0.7 ? c : [1, 1, 1], { grav: water || earth ? 5 : fire ? -1 : 0, drag: 0.6, flick: f.enchant === 'thunder' });
          }
        }
      }

      // ---- 操：水鞭（剣の先から伸びて、右から左へなぎ払う水の鞭） ----
      for (let i = whips.length - 1; i >= 0; i--) {
        const W = whips[i], f = W.f;
        W.t += dt;
        const SW = 0.2, LIFE = 0.62;
        if (W.t >= LIFE || !f.alive) { whips.splice(i, 1); continue; }
        const u = Math.min(1, W.t / SW), fade = W.t < SW ? 1 : 1 - (W.t - SW) / (LIFE - SW);
        const v = views.get(f), head = v?.weaponHead?.(tmp, (BLADE[f.weapon] || 0.75) * 0.95);
        const bx = head ? head.x : f.x, by = head ? head.y : yOf(f) + 1.2, bz = head ? head.z : f.z;
        const base = W.yaw - W.arc / 2 + W.arc * ease(u);              // 右（向き − arc/2）から左へ
        const reach = W.range * (W.t < SW ? 0.6 + 0.4 * u : 1 - 0.55 * (1 - fade));
        const N = 14;
        let px = bx, py = by, pz = bz;
        for (let k = 1; k <= N; k++) {
          const sN = k / N, ang = (base - 26 * sN * (W.t < SW ? 1 : 0.35)) * DEGR;   // 先は少し遅れてしなる
          const d = 0.4 + sN * reach, sag = Math.sin(sN * Math.PI) * 0.22 + Math.sin(time * 30 + k) * 0.03;
          const qx = f.x - Math.sin(ang) * d, qz = f.z - Math.cos(ang) * d, qy = lerp(by, yOf(f) + 1.05, sN) - sag;
          // 明るい昼の空でも見えるよう、太い水の帯・青い芯・白い芯の 3 重（加算なので、色は濃いめに）
          const w = lerp(0.42, 0.14, sN) * (0.55 + 0.45 * fade);
          segment(px, py, pz, qx, qy, qz, w * 1.8, 0.12 * fade, 0.3 * fade, 0.45 * fade);
          segment(px, py, pz, qx, qy, qz, w, WATER[0] * 1.1 * fade, WATER[1] * 1.1 * fade, WATER[2] * 1.2 * fade);
          segment(px, py, pz, qx, qy, qz, w * 0.4, fade, fade, fade);
          if (rnd() < 0.35 * fade) fx.spark(qx, qy, qz, (rnd() - 0.5) * 1.5, 0.5 + rnd() * 1.5, (rnd() - 0.5) * 1.5, 0.4 + rnd() * 0.3, 0.04 + rnd() * 0.03, [0.72, 0.9, 1], { grav: 9, drag: 0.6 });
          px = qx; py = qy; pz = qz;
        }
        fx.glow(px, py, pz, 0.9 * fade, 1e-3, [0.45, 0.75, 1]);   // 鞭の先の光
      }
      // ---- 操：爆炎（叩いた所から噴き上がる炎） ----
      for (let i = blasts.length - 1; i >= 0; i--) {
        const B = blasts[i];
        B.t += dt;
        if (B.t < 0) continue;   // まだ噴き上がらない（噴火は前へ順に）
        if (B.t >= B.life) { blasts.splice(i, 1); continue; }
        const k = 1 - B.t / B.life;
        for (let n = 0; n < (B.n ?? 6); n++) {
          const th = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * B.r * 0.7;
          fx.spark(B.x + Math.cos(th) * r, B.y + 0.1, B.z + Math.sin(th) * r, (rnd() - 0.5) * 0.8, 3 + rnd() * 4 * k, (rnd() - 0.5) * 0.8, 0.35 + rnd() * 0.3,
            0.16 + rnd() * 0.16 * k, rnd() < 0.6 ? [1, 0.38, 0.06] : [1, 0.7, 0.2], { grav: -1, drag: 0.8 });
        }
        fx.glow(B.x, B.y + 0.8, B.z, 2.4 * k + 0.6, 1e-3, FIRE.map((c) => c * 0.7 * k));
      }
      // ---- 操：旋風（体のまわりの風の筒・渦を巻く筋・回る木の葉） ----
      for (const g of galeTubes) {
        if (!g.busy) continue;
        const f = g.f, G = f?.gale;
        if (!G || !f.alive) { g.busy = false; g.f = null; g.a.e.enabled = false; g.b.e.enabled = false; continue; }
        const k = Math.min(1, (G.time - G.left) / 0.25) * Math.min(1, G.left / 0.5), y = yOf(f), R = G.r;
        const fp = f === me && firstPerson();
        // 自分の旋風は、三人称のカメラが筒の中に入るので薄く（撮ると、下半分が白くかすんで体が見えにくかった）
        const thin = f === me ? 0.45 : 1;
        for (const [it, dir, sp, sc, op] of [[g.a, 1, 520, 1, 0.26 * thin], [g.b, -1, 380, 0.72, 0.18 * thin]]) {
          it.e.enabled = !fp;
          it.e.setPosition(f.x, y - 0.05, f.z);
          it.e.setLocalScale(R * sc, 2.6 * (sc > 0.9 ? 1 : 1.25), R * sc);
          it.e.setEulerAngles(0, time * sp * dir, 0);
          it.mat.emissiveMapOffset.set(0, -time * 2.2); it.mat.opacityMapOffset.set(0, -time * 2.2);
          it.mat.opacity = op * k; it.mat.update();
        }
        // 渦の筋（円の一部を、昇りながら回る）
        for (let n = 0; n < 7; n++) {
          const ph = time * 7 + n * 0.9, a0 = ph % (Math.PI * 2), rr = R * (0.55 + 0.42 * ((n * 37) % 10) / 10), h = 0.2 + ((time * 1.6 + n * 0.37) % 1) * 2.4;
          let ax = f.x + Math.cos(a0) * rr, az = f.z + Math.sin(a0) * rr, ay = y + h;
          for (let j = 1; j <= 3; j++) {
            const a1 = a0 + j * 0.28, bx2 = f.x + Math.cos(a1) * rr, bz2 = f.z + Math.sin(a1) * rr, by2 = ay + 0.06;
            const c = (0.45 + 0.25 * j / 3) * k;
            segment(ax, ay, az, bx2, by2, bz2, 0.05 + 0.03 * j / 3, WIND[0] * c + 0.25 * c, WIND[1] * c + 0.25 * c, WIND[2] * c + 0.25 * c);
            ax = bx2; ay = by2; az = bz2;
          }
        }
        if (rnd() < dt * 30 * k) {
          const th = rnd() * Math.PI * 2, rr = R * (0.5 + rnd() * 0.5);
          fx.spark(f.x + Math.cos(th) * rr, y + 0.2 + rnd() * 2, f.z + Math.sin(th) * rr, -Math.sin(th) * 6, 1 + rnd() * 1.5, Math.cos(th) * 6, 0.35 + rnd() * 0.25, 0.05 + rnd() * 0.04,
            rnd() < 0.6 ? leafCol() : [0.92, 1, 0.94], { drag: 0.2 });
        }
      }

      // ---- 蒼溟聖騎の特殊・特式 ----
      updateArts(dt);

      // ---- 線を描く ----
      for (let i = lineUsed; i < LINES; i++) { const o = i * 12; for (let k = 0; k < 12; k++) lq.pos[o + k] = k % 3 === 1 ? -9999 : 0; }
      lineE.enabled = lineUsed > 0;
      if (lineUsed) { lq.mesh.setPositions(lq.pos); lq.mesh.setColors(lq.col); lq.mesh.update(pc.PRIMITIVE_TRIANGLES); }
      // ---- 破片 ----
      let alive = 0;
      for (let i = 0; i < DEBRIS; i++) {
        const c = chips[i];
        if (c.life <= 0) { billboard(dq, i, 0, -9999, 0, 0, 0, right, up, 0, 0, 0, 0); continue; }
        c.life -= dt;
        c.vy -= 9.8 * dt; c.vx *= Math.pow(0.5, dt); c.vz *= Math.pow(0.5, dt);
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        if (c.y < c.floor) { c.y = c.floor; c.vy = 0; c.vx *= 0.5; c.vz *= 0.5; }
        const a = Math.min(1, c.life / 0.4);
        billboard(dq, i, c.x, c.y, c.z, c.s, c.s, right, up, c.c[0], c.c[1], c.c[2], a);
        alive++;
      }
      chipE.enabled = alive > 0;
      if (alive) { dq.mesh.setPositions(dq.pos); dq.mesh.setColors(dq.col); dq.mesh.update(pc.PRIMITIVE_TRIANGLES); }
    },
    /** 家の壁が破れた（world/arrow-holes.js）：木と漆喰の破片が矢の向きへ飛び散る */
    wallBreak({ x, y, z, nx, nz, dir, floor, surf }) {
      const cols = surf === 'stone' ? [[0.55, 0.52, 0.48], [0.4, 0.38, 0.35]] : surf === 'plaster' ? [[0.92, 0.88, 0.8], [0.45, 0.32, 0.2]] : [[0.5, 0.36, 0.22], [0.36, 0.25, 0.15]];
      for (let i = 0; i < 60; i++) {
        const c = cols[i % 2], s = 0.04 + rnd() * 0.1, sp = 3 + rnd() * 7;
        chip(x + (rnd() - 0.5) * 1.4, y + (rnd() - 0.2) * 1.6, z + (rnd() - 0.5) * 1.4,
          dir[0] * sp + (rnd() - 0.5) * 4, 1 + rnd() * 4, dir[2] * sp + (rnd() - 0.5) * 4, 1.2 + rnd() * 1.2, s, c, floor);
      }
      fx.glow(x, y, z, 2.5, 0.3, [0.85, 1, 0.9]);
    },
    get stats() { return { lines: lineUsed, cages: cages.length, thrown: thrown.length, flyers: flyers.length, falls: falls.length, chips: chips.filter((c) => c.life > 0).length, active: active.length, veils: veilOf.size, spikes: spikes.length, fire: fireActs.length, firePillars: pillarActs.length, gates: gates.length,
      whips: whips.length, blasts: blasts.length, gales: galeTubes.filter((g) => g.busy).length, twisters: twistActs.length, streaks: streaks.length, holyCols: holyCols.length, chains: chains.length, dashTrails: dashTrails.size,
      arts: { pools: artPools.filter((x) => x.busy).length, mirrors: artMirrors.filter((x) => x.busy).length, spheres: artSpheres.filter((x) => x.busy).length,
        crests: artCrests.filter((x) => x.busy).length + artCrestBodies.filter((x) => x.busy).length, dragons: dragons.length, wakes: wakes.size } }; },
  };
}
