// 冷気の煙（2026-12-26。利用者の指示「新たに霧ではなく、煙を追加します」「煙は濃く白に近い灰色」「イメージ冷気のような漂い方」）
//   ドライアイスの煙のように、湧き出た所から地面を這って低い方へ流れ、広がりながら薄れて消える。
//   湧く所（Claude の案。docs/DESIGN.md の「冷気の煙」❓）：洞窟の口（地下の冷たい空気が外へ流れ出る）・垂冰窟の縁（縦穴へ流れ落ちる）・
//   地下壕の閉じた鐵扉の下・古蹟の祠と石碑・天祠・盆地のくぼみ（冷たい空気の溜まり）。どれも所々に出る
//   ・粒はカメラを向く平たい板（横に長い）。地面の高さの絵（world/fog-ground.js）で地面の坂を見て、下る向きへ押す。
//     崖の縁を越えると、地面に沿って流れ落ちる（落ちる速さに上限）。水の上は平らなので、そこで広がって溜まる
//   ・湧く所はカメラから ACTIVE m の中だけ動かす（初めて入った時は、前から湧いていたように先に進めておく）
//   ・色は白に近い灰色。時刻の明るさを掛け、遠い粒は霧の色へ寄せる。地面に刺さる所は、地面の高さの絵で薄くする（地面との境が線に見えないように）
//   洞窟・地下壕の中（shut）と訓練場には出さない
//   重さ：描画命令 1（粒が見える時だけ）。三角形は粒 1 つに 2（SMOKE.max 粒まで）
import * as pc from 'playcanvas';
import { quads } from './hall-fire.js';
import { skyNoise } from '../world/dark-sky.js';

// 粒の数・命の秒・湧く速さ（1 秒に何粒。湧く所の強さ k を掛ける）・大きさ（m。生まれた時 → 消える時）・平たさ（縦 / 横）・濃さ
//   2026-12-27（利用者の指示「もっと増やして」）：粒 400 → 800・1 秒に 3.6 → 6 粒・命 13〜20 → 15〜24 秒（長く流れる）。湧く所も増やした（下）
const SMOKE = { max: 800, life: [15, 24], rate: 6, size0: [0.8, 1.3], size1: [2.8, 4.2], flat: 0.38, alpha: 0.42 };
const ACTIVE = 110;            // 湧く所を動かす遠さ（m）。粒は 90 m から薄くして消す
const FLOW = { slope: 3.4, drag: 0.4, max: 1.4, fall: 2.0, lift: 0.2, swirl: 0.18 };   // 坂を下る強さ・止まる強さ・速さの上限・落ちる速さ・地面から浮く高さ・渦
// 時刻ごとの明るさ（白に近い灰色に掛ける）と、湧く量
const LIGHT = { morning: 0.88, day: 1.0, dusk: 0.5, night: 0.08 };
const AMOUNT = { morning: 1, day: 0.6, dusk: 0.85, night: 1 };
const BASE = [0.84, 0.85, 0.87];   // 白に近い灰色（画面の色）

const VS = /* glsl */ `
attribute vec3 aPosition;
attribute vec2 aUv0;
attribute vec4 aColor;
uniform mat4 matrix_viewProjection;
varying vec2 vUv;
varying vec4 vC;
varying vec3 vW;
void main() {
  vUv = aUv0; vC = aColor; vW = aPosition;
  gl_Position = matrix_viewProjection * vec4(aPosition, 1.0);
}`;
const FS = /* glsl */ `
#include "gammaPS"
#include "tonemappingPS"
uniform vec3 uLit;
uniform vec3 uShade;
uniform vec3 uFog;
uniform vec2 uFlow;
uniform sampler2D uNoise;
uniform sampler2D uGround;
varying vec2 vUv;
varying vec4 vC;   // r：霧を通して見える割合、g：粒ごとの種、b：回る角（0〜1）、a：濃さ
varying vec3 vW;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  // 模様をゆっくり回し、流す（煙が巻きながら動いて見える）
  float an = vC.b * 6.2832, cs = cos(an), sn = sin(an);
  vec2 q = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y);
  vec4 n = texture2D(uNoise, q * 0.33 + vec2(vC.g * 7.0, vC.g * 3.0) + uFlow);
  float nb = texture2D(uNoise, q * 0.85 + vec2(vC.g * 5.0, vC.g * 2.0) - uFlow * 1.7).b;
  // 濃い芯と、ちぎれた薄い縁（巻いた筋）。板の丸い縁は必ず消す
  float shape = (1.0 - r2) * (0.35 + 1.0 * n.r) + (nb - 0.5) * 0.7 + (n.a - 0.5) * 0.3;
  float a = smoothstep(0.12, 0.8, shape) * smoothstep(1.0, 0.55, r2);
  // 地面に刺さる所は薄く（地面の高さの絵。world/fog-ground.js）
  vec4 gg = texture2D(uGround, (vW.xz + 240.0) / 480.0);
  float g = (gg.r * 65280.0 + gg.g * 255.0) * (150.0 / 65535.0) - 20.0;
  a *= smoothstep(-0.15, 0.4, vW.y - g);
  // 上は明るく、下と奥は少し暗い（uv の y は下が 1）
  float up = clamp(1.0 - vUv.y + (nb - 0.5) * 0.35, 0.0, 1.0);
  vec3 col = mix(uShade, uLit, clamp(up * 0.55 + shape * 0.45 + (n.g - 0.5) * 0.3, 0.0, 1.0));
  col = mix(uFog, col, vC.r);
  gl_FragColor = vec4(gammaCorrectOutput(toneMap(col)), clamp(a * vC.a, 0.0, 0.94));
}`;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const toLin = (c) => Math.pow(c, 2.2);

/**
 * @param {pc.AppBase} app
 * @param {{ ground: object, timeOfDay: object, land?: object, plan?: object, seed?: number }} ctx ground：world/fog-ground.js（render/fog-banks.js の ground）
 */
export function createColdSmoke(app, { ground, timeOfDay, land = null, plan = null, seed = 20261226 }) {
  const device = app.graphicsDevice;
  let sd = seed % 2147483647 || 1;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  const G = ground.heightAt;
  const grad = (x, z) => [(G(x + 1, z) - G(x - 1, z)) / 2, (G(x, z + 1) - G(x, z - 1)) / 2];

  // ---- 湧く所 ----
  const emit = [];
  // 洞窟の口：口の外の端の少し内から、外へ向けて
  for (const m of land?.cave?.mouthFaces || []) {
    if (Math.hypot(m.x, m.z) > 236) continue;
    emit.push({ kind: 'cave', x: m.x - m.out[0] * 1.2, z: m.z - m.out[1] * 1.2, out: m.out, r: Math.max(1.2, (m.hw || 1.7) * 0.8), k: 1, push: 0.9 });
  }
  // 垂冰窟の縁：縁から 2.5 m 外の所を 6 つ（縦穴へ流れ落ちる。2026-12-27：4 → 6）
  const sp = land?.spire;
  if (sp?.sd && sp.bbox) {
    const B = sp.bbox, ring = [];
    for (let x = B.x0 - 6; x <= B.x1 + 6; x += 2) for (let z = B.z0 - 6; z <= B.z1 + 6; z += 2) {
      const d = sp.sd(x, z);
      if (d > 1.8 && d < 3.2) ring.push({ x, z, k: rnd() });
    }
    ring.sort((a, b) => a.k - b.k);
    for (const c of ring) {
      if (emit.filter((e) => e.kind === 'spire').length >= 6) break;
      if (emit.some((e) => e.kind === 'spire' && Math.hypot(e.x - c.x, e.z - c.z) < 11)) continue;
      const [gx, gz] = grad(c.x, c.z), L = Math.hypot(gx, gz) || 1;
      emit.push({ kind: 'spire', x: c.x, z: c.z, out: [-gx / L, -gz / L], r: 2.2, k: 0.8, push: 0.25 });
    }
  }
  // 地下壕の閉じた鐵扉の下（戸の外の側：地面の低い方）
  const bk = land?.bunker;
  if (bk?.toW && Number.isFinite(bk.gateS)) {
    const a = bk.toW(bk.gateS - 1.4, 0), b = bk.toW(bk.gateS + 1.4, 0);
    const [o, i] = G(a[0], a[1]) < G(b[0], b[1]) ? [a, b] : [b, a];
    const L = Math.hypot(o[0] - i[0], o[1] - i[1]) || 1;
    emit.push({ kind: 'gate', x: o[0], z: o[1], out: [(o[0] - i[0]) / L, (o[1] - i[1]) / L], r: 0.9, k: 0.7, push: 0.4 });
  }
  // 家の中・床の上（霧が入れない所）なら、まわり 3〜13 m の開けた所へずらす
  const place = (x, z) => {
    if (ground.openAt(x, z) > 0.99) return [x, z];
    for (const r of [3, 5, 7, 10, 13]) for (let a = 0; a < 12; a++) {
      const t = (a / 12) * Math.PI * 2, px = x + Math.cos(t) * r, pz = z + Math.sin(t) * r;
      if (ground.openAt(px, pz) > 0.99 && ground.wetAt(px, pz) < 0.1) return [px, pz];
    }
    return null;
  };
  const addAt = (kind, x, z, k, r = 2) => {
    const q = place(x, z);
    if (q && !emit.some((e) => Math.hypot(e.x - q[0], e.z - q[1]) < 10)) emit.push({ kind, x: q[0], z: q[1], out: [0, 0], r, k, push: 0 });
  };
  // 古蹟の祠と大きい石碑・天祠（古い石の所から、冷たい空気が這い出る）
  const ru = plan?.ruins;
  if (ru?.shrine) addAt('ruin', ru.shrine.x, ru.shrine.z, 0.7, 2.5);
  for (const st of (ru?.stelae || []).slice(0, 6)) addAt('ruin', st.x, st.z, 0.5, 1.5);
  const tp = plan?.summit?.temple;
  if (tp) addAt('temple', tp.x, tp.z, 0.7, 2.5);
  // 盆地のくぼみ：まわり 10 m より 0.25 m 以上低く、水の上でも家の中でもない所。深い順に 22 m あけて 10 まで（2026-12-27：30 m あけて 5 → 22 m あけて 10）
  const holes = [];
  for (let x = -200; x <= 200; x += 6) for (let z = -200; z <= 200; z += 6) {
    if (Math.hypot(x, z) > 215 || ground.wetAt(x, z) > 0.05 || ground.openAt(x, z) < 0.99) continue;
    const h = G(x, z);
    let low = Infinity;
    for (let a = 0; a < 8; a++) { const t = (a / 8) * Math.PI * 2; low = Math.min(low, G(x + Math.cos(t) * 10, z + Math.sin(t) * 10)); }
    if (low - h > 0.25 && h < 25) holes.push({ x, z, d: low - h });
  }
  holes.sort((a, b) => b.d - a.d);
  for (const c of holes) {
    if (emit.filter((e) => e.kind === 'hollow').length >= 10) break;
    if (emit.some((e) => Math.hypot(e.x - c.x, e.z - c.z) < 22)) continue;
    emit.push({ kind: 'hollow', x: c.x, z: c.z, out: [0, 0], r: 3, k: 0.6, push: 0 });
  }
  for (const e of emit) { e.on = false; e.acc = 0; }

  // ---- 粒 ----
  const N = SMOKE.max;
  const P = {
    x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N), vx: new Float32Array(N), vz: new Float32Array(N),
    age: new Float32Array(N), life: new Float32Array(N), s0: new Float32Array(N), s1: new Float32Array(N), seed: new Float32Array(N),
    rot: new Float32Array(N), rotV: new Float32Array(N), alive: new Uint8Array(N), d: new Float32Array(N), a: new Float32Array(N), fv: new Float32Array(N),
  };
  let free = [];
  for (let i = N - 1; i >= 0; i--) free.push(i);
  let time = 0;

  function spawn(e, age = 0) {
    if (!free.length) return -1;
    const i = free.pop(), t = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * e.r;
    P.x[i] = e.x + Math.cos(t) * r; P.z[i] = e.z + Math.sin(t) * r;
    const v0 = e.push * (0.6 + rnd() * 0.6);
    P.vx[i] = e.out[0] * v0 + (rnd() - 0.5) * 0.2; P.vz[i] = e.out[1] * v0 + (rnd() - 0.5) * 0.2;
    P.age[i] = 0; P.life[i] = SMOKE.life[0] + rnd() * (SMOKE.life[1] - SMOKE.life[0]);
    P.s0[i] = SMOKE.size0[0] + rnd() * (SMOKE.size0[1] - SMOKE.size0[0]);
    P.s1[i] = SMOKE.size1[0] + rnd() * (SMOKE.size1[1] - SMOKE.size1[0]);
    P.seed[i] = rnd(); P.rot[i] = rnd(); P.rotV[i] = (rnd() - 0.5) * 0.03;
    P.y[i] = G(P.x[i], P.z[i]) + FLOW.lift + P.s0[i] * SMOKE.flat * 0.5;
    P.alive[i] = 1;
    // 前から湧いていたように、生まれてから age 秒だけ先に進める
    for (let t2 = 0; t2 < age; t2 += 0.3) step(i, Math.min(0.3, age - t2));
    return i;
  }
  function kill(i) { P.alive[i] = 0; free.push(i); }
  function step(i, dt) {
    const x = P.x[i], z = P.z[i], [gx, gz] = grad(x, z);
    // 坂を下る・ゆっくり渦を巻く・止まる
    const sw = FLOW.swirl, ph = P.seed[i] * 6.283;
    let ax = -gx * FLOW.slope + Math.sin(z * 0.19 + time * 0.31 + ph) * sw;
    let az = -gz * FLOW.slope + Math.cos(x * 0.17 - time * 0.27 + ph) * sw;
    let vx = P.vx[i] + ax * dt, vz = P.vz[i] + az * dt;
    const dr = Math.exp(-FLOW.drag * dt);
    vx *= dr; vz *= dr;
    const sp = Math.hypot(vx, vz);
    if (sp > FLOW.max) { vx *= FLOW.max / sp; vz *= FLOW.max / sp; }
    P.vx[i] = vx; P.vz[i] = vz;
    P.x[i] = x + vx * dt; P.z[i] = z + vz * dt;
    P.age[i] += dt;
    const u = Math.min(1, P.age[i] / P.life[i]), size = P.s0[i] + (P.s1[i] - P.s0[i]) * (1 - (1 - u) * (1 - u));
    const target = G(P.x[i], P.z[i]) + FLOW.lift + size * SMOKE.flat * 0.5;
    P.y[i] = target < P.y[i] ? Math.max(target, P.y[i] - FLOW.fall * dt) : target;   // 崖を越えたら流れ落ちる
    P.rot[i] = (P.rot[i] + P.rotV[i] * dt + 1) % 1;
    // 家の中へは入らない（入りかけたら早く消す）・森の外へ出たら消す
    if (ground.openAt(P.x[i], P.z[i]) < 0.5) P.age[i] = Math.max(P.age[i], P.life[i] - 0.8);
    if (Math.abs(P.x[i]) > 238 || Math.abs(P.z[i]) > 238) P.age[i] = P.life[i];
  }

  // ---- 描く ----
  const Q = quads(device, N);
  const mat = new pc.ShaderMaterial({ uniqueName: 'cold-smoke', vertexGLSL: VS, fragmentGLSL: FS,
    attributes: { aPosition: pc.SEMANTIC_POSITION, aUv0: pc.SEMANTIC_TEXCOORD0, aColor: pc.SEMANTIC_COLOR } });
  mat.blendType = pc.BLEND_NORMAL; mat.depthWrite = false; mat.cull = pc.CULLFACE_NONE;
  mat.setParameter('uNoise', skyNoise(device).tex);
  mat.setParameter('uGround', ground.tex);
  mat.update();
  const mi = new pc.MeshInstance(Q.mesh, mat);
  mi.cull = false;
  mi.calculateSortDistance = () => 0.5;   // 湖・滝より後に描く（煙は水の上に乗る）
  const ent = new pc.Entity('cold-smoke');
  ent.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
  ent.enabled = false;
  app.root.addChild(ent);

  const R = new pc.Vec3(), U = new pc.Vec3();
  const lit = [0, 0, 0], shade = [0, 0, 0], fogc = [0, 0, 0];
  const order = [];
  let shown = 0, flowX = 0, flowZ = 0;

  function simulate(dt, cp, amount) {
    time += dt;
    // 湧く所：カメラから ACTIVE m の中だけ。初めて入った時は、前から湧いていたように粒を先に進めておく
    for (const e of emit) {
      const d = Math.hypot(e.x - cp.x, e.z - cp.z);
      const on = d < ACTIVE && amount > 0.01;
      if (on && !e.on) {
        const n = Math.round(SMOKE.rate * e.k * amount * (SMOKE.life[0] + SMOKE.life[1]) * 0.5);
        for (let k = 0; k < n; k++) spawn(e, rnd() * SMOKE.life[0]);
      }
      e.on = on;
      if (!on) continue;
      e.acc += SMOKE.rate * e.k * amount * dt;
      while (e.acc >= 1) { e.acc -= 1; spawn(e); }
    }
    for (let i = 0; i < N; i++) {
      if (!P.alive[i]) continue;
      step(i, dt);
      if (P.age[i] >= P.life[i]) kill(i);
    }
  }

  return {
    /** 湧く所の一覧（確かめ用）：[{ kind, x, z }] */
    get emitters() { return emit.map((e) => ({ kind: e.kind, x: +e.x.toFixed(1), z: +e.z.toFixed(1), on: e.on })); },
    /** 今の粒の数（確かめ用） */
    get count() { return N - free.length; },
    /** 見えている粒の数（確かめ用） */
    get shown() { return shown; },
    /** 撮る時：カメラのまわりの煙を sec 秒ぶん先に進める */
    warm(camera, sec = 20) {
      const cp = camera.getPosition(), a = AMOUNT[timeOfDay.current] ?? 1;
      for (let t = 0; t < sec; t += 0.25) simulate(0.25, cp, a);
    },
    /**
     * 毎フレーム。camera：カメラの入れ物、shut：洞窟・地下壕・縦穴の中（0〜1。その間は出さない）
     */
    update(dt, camera, shut = 0) {
      dt = Math.min(dt, 0.1);
      const cur = timeOfDay.current, cp = camera.getPosition();
      const amount = (AMOUNT[cur] ?? 1) * (shut > 0.5 ? 0 : 1);
      simulate(dt, cp, amount);
      // 色：白に近い灰色に時刻の明るさを掛け、少し霧の色を混ぜる。下は少し暗い
      const fc = app.scene.fog.color, L = LIGHT[cur] ?? 0.8;
      fogc[0] = toLin(fc.r); fogc[1] = toLin(fc.g); fogc[2] = toLin(fc.b);
      for (let k = 0; k < 3; k++) {
        const w = toLin(BASE[k]) * L;
        lit[k] = w * 0.85 + fogc[k] * 0.15 * 1.4; shade[k] = lit[k] * 0.68;
      }
      // 並べる（遠い順）
      order.length = 0;
      for (let i = 0; i < N; i++) {
        if (!P.alive[i]) continue;
        const d = Math.hypot(P.x[i] - cp.x, P.y[i] - cp.y, P.z[i] - cp.z);
        const u = P.age[i] / P.life[i];
        const a = SMOKE.alpha * smooth(0, 0.12, u) * (1 - smooth(0.5, 1, u)) * smooth(0.8, 2.6, d) * (1 - smooth(ACTIVE - 25, ACTIVE - 5, d));
        if (a < 0.004 || shut > 0.5) continue;
        P.d[i] = d; P.a[i] = a;
        P.fv[i] = timeOfDay.fogVisibility ? timeOfDay.fogVisibility(d, cp.y, P.y[i]) : 1;
        order.push(i);
      }
      shown = order.length;
      ent.enabled = shown > 0;
      if (!shown) return;
      order.sort((i, j) => P.d[j] - P.d[i]);
      R.copy(camera.right); U.copy(camera.up);
      const pos = Q.pos, col = Q.col;
      for (let k = 0; k < N; k++) {
        const o = k * 12;
        if (k >= shown) { pos.fill(0, o, o + 12); for (let v = 0; v < 4; v++) col[(k * 4 + v) * 4 + 3] = 0; continue; }
        const i = order[k], u = Math.min(1, P.age[i] / P.life[i]);
        const sx = P.s0[i] + (P.s1[i] - P.s0[i]) * (1 - (1 - u) * (1 - u)), sy = sx * SMOKE.flat;
        const x = P.x[i], y = P.y[i], z = P.z[i];
        const rx = R.x * sx, ry = R.y * sx, rz = R.z * sx, ux = U.x * sy, uy = U.y * sy, uz = U.z * sy;
        pos[o] = x - rx - ux; pos[o + 1] = y - ry - uy; pos[o + 2] = z - rz - uz;
        pos[o + 3] = x + rx - ux; pos[o + 4] = y + ry - uy; pos[o + 5] = z + rz - uz;
        pos[o + 6] = x + rx + ux; pos[o + 7] = y + ry + uy; pos[o + 8] = z + rz + uz;
        pos[o + 9] = x - rx + ux; pos[o + 10] = y - ry + uy; pos[o + 11] = z - rz + uz;
        for (let v = 0; v < 4; v++) { const c = (k * 4 + v) * 4; col[c] = P.fv[i]; col[c + 1] = P.seed[i]; col[c + 2] = P.rot[i]; col[c + 3] = P.a[i]; }
      }
      Q.mesh.setPositions(pos); Q.mesh.setColors(col); Q.mesh.update(pc.PRIMITIVE_TRIANGLES);
      flowX += dt * 0.006; flowZ -= dt * 0.0035;
      mat.setParameter('uLit', lit); mat.setParameter('uShade', shade); mat.setParameter('uFog', fogc);
      mat.setParameter('uFlow', [flowX % 1, flowZ % 1]);
    },
  };
}
