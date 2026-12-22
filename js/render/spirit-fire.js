// 天祠の青白い火と鬼火（2026-12-20。マップの完成の ⑤。形・色は Claude の案。docs/DESIGN.md の「マップ⑤：天祠と嶺道」❓）
//   ・天祠の火：祭壇・神殿の前の火の鉢・石燈 2 つに、消えない青白い火（world/summit.js の lamps）。昼は淡く、夜は明るい。
//     火の鉢のまわりはぼんやり光り（光の玉）、盆地からも小さな青い光に見える。火の粉が昇る。カメラに近い火 1 つだけ本物の光
//   ・鬼火：夜だけ、北西の深い森（幽邃林）・古蹟の参道・天祠の台のまわりに、青緑の小さな光がゆらゆら漂い、ふっと消えてはまた灯る
//   描画命令：炎の舌 1（render/miracle-fx.js の地面の火と同じ形。色だけ青白い）＋光の玉と火の粉と鬼火 1
import * as pc from 'playcanvas';
import { glowTex, addMat, quads, billboard } from './hall-fire.js';
import { FIRE_VS, FIRE_FS } from './miracle-fx.js';
import { createRandom } from '../core/random.js';

// 炎の色：芯は淡い水色、外へ青、根もとと先は深い藍（舌が重なっても白く飛ばないよう、芯も白にしない）
const BLUE_FS = FIRE_FS
  .replace('uniform float uTime;', 'uniform float uTime;\nuniform float uGlobal;')
  .replace('vec3(0.38, 0.04, 0.0), vec3(0.95, 0.28, 0.03)', 'vec3(0.02, 0.05, 0.3), vec3(0.08, 0.32, 0.95)')
  .replace('vec3(1.0, 0.58, 0.14)', 'vec3(0.22, 0.52, 1.0)')
  .replace('vec3(1.0, 0.86, 0.55)', 'vec3(0.55, 0.82, 1.0)')
  .replace('vec3 c = col * a * vIntensity', 'vec3 c = col * a * vIntensity * uGlobal');
const TONGUES = 72;   // 2026-12-21：中嶽の門の石燈と角樓の火の鉢、洞窟の中の冥祠・嶽窟の火（⑩）の分を足した
const SPARKS = 14;
// 鬼火の群れ：どこに何個（深い森・古蹟・天祠）。色は少しずつ違う
const WISP_SETS = { deep: 14, ruins: 8, temple: 6 };
const WISP_COLOR = { deep: [0.18, 0.9, 0.68], ruins: [0.28, 0.66, 1.0], temple: [0.45, 0.62, 1.0] };

/**
 * @param {pc.AppBase} app
 * @param {{ lamps: object[], terrain: object, zones?: object, plan?: object, seed?: number }} ctx
 */
export function createSpiritFire(app, { lamps = [], terrain, zones = null, plan = null, seed = 1 }) {
  const device = app.graphicsDevice;
  const rand = createRandom(seed + 913), rnd = () => rand.next();
  const H = (x, z) => terrain.heightAt(x, z);
  const fires = lamps.filter((l) => l.kind === 'altar' || l.kind === 'brazier' || l.kind === 'lantern');

  // ---- 炎の舌（動かない。時刻と明るさは uniform） ----
  const mesh = new pc.Mesh(device);
  const pos = new Float32Array(TONGUES * 12), cen = new Float32Array(TONGUES * 16), par = new Float32Array(TONGUES * 16), idx = [];
  for (let i = 0; i < TONGUES; i++) {
    pos.set([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], i * 12);
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  let n = 0;
  // 地下の火（deep。⑩ 洞窟の中の冥祠・嶽窟）：昼も夜の明るさ。舌の明るさ（aParam.z）を、全体の明るさ uGlobal で割って足す（描画命令を増やさない）
  const deepTongues = [];
  const addTongue = (x, y, z, w, h, k, deep = false) => {
    if (n >= TONGUES) return;
    const i = n++, s = rnd() * 100;
    for (let v = 0; v < 4; v++) { cen.set([x, y, z, s], (i * 4 + v) * 4); par.set([w, h, k, 0], (i * 4 + v) * 4); }
    if (deep) deepTongues.push({ i, k });
  };
  for (const f of fires) {
    const tongue = (x, y, z, w, h, k) => addTongue(x, y, z, w, h, k, !!f.deep);
    const [x, y, z] = f.p, S = f.size;
    if (f.kind === 'brazier') {
      tongue(x, y - 0.05, z, 0.8 * S, 1.15 * S, 0.8);
      for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.4; tongue(x + Math.cos(a) * 0.28 * S, y - 0.08, z + Math.sin(a) * 0.28 * S, 0.5 * S, (0.75 + 0.25 * rnd()) * S, 0.8); }
    } else if (f.kind === 'altar') {
      tongue(x, y - 0.02, z, 0.8 * S, 1.1 * S, 0.9);
      for (const d of [-0.45, 0.45]) tongue(x + d * S, y - 0.03, z, 0.45 * S, 0.65 * S, 0.7);
    } else tongue(x, y - 0.12, z, 0.7 * S, 1.0 * S, f.k ?? 0.8);   // k：舌の明るさ（地下の石燈だけ明るくする。cave-works.js）
  }
  let deepK = -1;
  const setDeep = (g) => {   // g：今の uGlobal。地下の舌は いつも 夜の明るさ（0.8）になるように
    if (!deepTongues.length || Math.abs(g - deepK) < 0.01) return;
    deepK = g;
    for (const { i, k } of deepTongues) for (let v = 0; v < 4; v++) par[(i * 4 + v) * 4 + 2] = k * (0.8 / Math.max(0.05, g));
    mesh.setVertexStream(pc.SEMANTIC_ATTR11, par, 4); mesh.update(pc.PRIMITIVE_TRIANGLES);
  };
  mesh.setPositions(pos); mesh.setVertexStream(pc.SEMANTIC_ATTR10, cen, 4); mesh.setVertexStream(pc.SEMANTIC_ATTR11, par, 4);
  mesh.setIndices(idx); mesh.update(pc.PRIMITIVE_TRIANGLES);
  const mat = new pc.ShaderMaterial({ uniqueName: 'spirit-fire', vertexGLSL: FIRE_VS, fragmentGLSL: BLUE_FS,
    attributes: { aPosition: pc.SEMANTIC_POSITION, aCenter: pc.SEMANTIC_ATTR10, aParam: pc.SEMANTIC_ATTR11 } });
  mat.blendType = pc.BLEND_ADDITIVE; mat.depthWrite = false; mat.cull = pc.CULLFACE_NONE;
  mat.setParameter('uTime', 0); mat.setParameter('uGlobal', 1); mat.update();
  const mi = new pc.MeshInstance(mesh, mat);
  mi.cull = false;
  const fireE = new pc.Entity('spirit-fire');
  fireE.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
  fireE.enabled = n > 0;
  app.root.addChild(fireE);

  // ---- 鬼火の居場所 ----
  const wisps = [];
  const addWisp = (set, x, z, lift = 1.2) => {
    const y = H(x, z);
    if (!Number.isFinite(y)) return;
    wisps.push({ set, x, z, y: y + lift + rnd() * 0.8, ph: rnd() * 6.28, ph2: rnd() * 6.28, R: 1.5 + rnd() * 2.5, sp: 0.5 + rnd() * 0.6, size: 0.1 + rnd() * 0.08, c: WISP_COLOR[set] });
  };
  if (zones) {
    for (let k = 0, tries = 0; k < WISP_SETS.deep && tries < 600; tries++) {
      const x = -150 + (rnd() - 0.5) * 130, z = -70 + (rnd() - 0.5) * 130;
      if (zones.weights(x, z).deep < 0.7 || zones.wet?.(x, z) > 0.1) continue;
      addWisp('deep', x, z); k++;
    }
  }
  const pts = plan?.ruins?.pts;
  if (pts?.length) for (let k = 0; k < WISP_SETS.ruins; k++) {
    const [x, z] = pts[Math.floor((k + 0.5) / WISP_SETS.ruins * pts.length)];
    addWisp('ruins', x + (rnd() - 0.5) * 8, z + (rnd() - 0.5) * 8, 1.0);
  }
  const TP = plan?.summit?.temple;
  if (TP) for (let k = 0; k < WISP_SETS.temple; k++) {
    const a = (k / WISP_SETS.temple) * 6.28 + rnd(), r = 11 + rnd() * 3;
    addWisp('temple', TP.x + Math.sin(a) * r, TP.z + Math.cos(a) * r, 1.4);
  }

  // ---- 光の玉（火のまわり）・火の粉・鬼火：カメラを向く板をまとめて 1 つ ----
  const NQ = fires.length * 2 + SPARKS + wisps.length * 2;
  const q = quads(device, Math.max(1, NQ));
  const gmat = addMat(glowTex(device), [1, 1, 1], 1, true);
  const gmi = new pc.MeshInstance(q.mesh, gmat);
  gmi.cull = false;
  const glowE = new pc.Entity('spirit-glow');
  glowE.addComponent('render', { meshInstances: [gmi], castShadows: false, receiveShadows: false });
  app.root.addChild(glowE);
  const brazier = fires.find((f) => f.kind === 'brazier');
  const sparks = Array.from({ length: SPARKS }, () => ({ t: rnd() * 2.2, life: 1.6 + rnd() * 0.8, ox: 0, oz: 0, vx: 0, vz: 0 }));

  // ---- 本物の光（カメラに近い火 1 つ） ----
  const lightE = new pc.Entity('spirit-light');
  lightE.addComponent('light', { type: 'omni', color: new pc.Color(0.38, 0.56, 1), intensity: 0, range: 9, castShadows: false });
  lightE.enabled = false;
  app.root.addChild(lightE);

  let time = 0;
  const R = new pc.Vec3(), U = new pc.Vec3();
  return {
    fires, wisps,
    /** night：夜の度合い（0〜1。main.js の lampK）・camera：カメラの入れ物 */
    update(dt, night, camera) {
      time += dt;
      const cp = camera.getPosition();
      const k = 0.16 + 0.64 * night;   // 昼は淡く（明るい石の前で白く飛ばない）、夜は明るく
      mat.setParameter('uTime', time); mat.setParameter('uGlobal', k);
      setDeep(k);
      R.copy(camera.right); U.copy(camera.up);
      let i = 0;
      // 火のまわりの光の玉（遠いほど小さく見えるが、夜は盆地からも見える）
      for (const f of fires) {
        const [x, y, z] = f.p, d = Math.hypot(x - cp.x, y - cp.y, z - cp.z);
        const fl = 0.85 + 0.15 * Math.sin(time * 9 + f.p[0]) * Math.sin(time * 5.3 + f.p[2]);
        const far = Math.max(0, 1 - d / 420), big = f.kind === 'brazier' ? 1 : f.kind === 'altar' ? 0.7 : 0.35, nt = f.deep ? 1 : night;   // 地下の火はいつも夜の明るさ
        const a = (0.03 + 0.62 * nt) * far * fl;
        billboard(q, i++, x, y + 0.35 * f.size, z, 1.6 * f.size, 1.6 * f.size, R, U, 0.3 * a, 0.55 * a, 1.0 * a);
        // 遠くからの目印（夜だけ。離れるほど大きく＝画面の上で小さくなりすぎない）
        const s2 = big * (2 + d * 0.012), a2 = f.deep ? 0 : night * far * big * 0.55 * fl;   // 地下の火は遠くからの目印を出さない
        billboard(q, i++, x, y + 0.4 * f.size, z, s2, s2, R, U, 0.25 * a2, 0.45 * a2, 0.9 * a2);
      }
      // 火の粉（火の鉢から昇る）
      for (const s of sparks) {
        s.t += dt;
        if (s.t > s.life || !brazier) { s.t = 0; s.ox = (rnd() - 0.5) * 0.6; s.oz = (rnd() - 0.5) * 0.6; s.vx = (rnd() - 0.5) * 0.5; s.vz = (rnd() - 0.5) * 0.5; }
        if (!brazier) { billboard(q, i++, 0, -1e4, 0, 0, 0, R, U, 0, 0, 0); continue; }
        const u = s.t / s.life, [x, y, z] = brazier.p;
        const a = (1 - u) * (0.25 + 0.75 * (brazier.deep ? 1 : night)) * Math.min(1, s.t * 6);
        billboard(q, i++, x + s.ox + s.vx * s.t + Math.sin(time * 3 + s.life * 9) * 0.1, y + 0.2 + s.t * 1.6, z + s.oz + s.vz * s.t, 0.05, 0.05, R, U, 0.5 * a, 0.8 * a, 1.0 * a);
      }
      // 鬼火（夜だけ。近すぎる所と 110 m より遠い所は消す）
      const wn = Math.max(0, night - 0.35) / 0.65;
      for (const w of wisps) {
        const t = time * w.sp;
        const x = w.x + Math.sin(t * 0.23 + w.ph) * w.R, z = w.z + Math.cos(t * 0.19 + w.ph) * w.R, y = w.y + 0.5 * Math.sin(t * 0.9 + w.ph2);
        const d = Math.hypot(x - cp.x, y - cp.y, z - cp.z);
        const blink = Math.max(0, Math.sin(t * 0.45 + w.ph2)) ** 1.5;
        const a = wn * blink * Math.min(1, Math.max(0, (110 - d) / 30)) * Math.min(1, Math.max(0, (d - 1.5) / 2));
        const [r, g, b] = w.c;
        // 芯は小さく色を残し（白く飛ばない）、まわりのぼんやりした光を大きく
        billboard(q, i++, x, y, z, w.size, w.size, R, U, 0.75 * r * a, 0.75 * g * a, 0.75 * b * a);
        billboard(q, i++, x, y, z, w.size * 7, w.size * 7, R, U, 0.55 * r * a, 0.55 * g * a, 0.55 * b * a);
      }
      q.mesh.setPositions(q.pos); q.mesh.setColors(q.col); q.mesh.update(pc.PRIMITIVE_TRIANGLES);
      glowE.enabled = i > 0;
      // 本物の光：カメラにいちばん近い火（45 m まで）
      let best = null, bd = 45;
      for (const f of fires) { if (f.kind === 'lantern') continue; const d = Math.hypot(f.p[0] - cp.x, f.p[1] - cp.y, f.p[2] - cp.z); if (d < bd) { bd = d; best = f; } }
      lightE.enabled = !!best;
      if (best) {
        lightE.setPosition(best.p[0], best.p[1] + 0.5, best.p[2]);
        lightE.light.intensity = (0.3 + 1.2 * (best.deep ? 1 : night)) * (best.kind === 'brazier' ? 1 : 0.6) * (0.85 + 0.15 * Math.sin(time * 11) * Math.sin(time * 6.7)) * Math.min(1, (45 - bd) / 10);
        lightE.light.range = best.kind === 'brazier' ? 10 : 6;
      }
    },
  };
}
