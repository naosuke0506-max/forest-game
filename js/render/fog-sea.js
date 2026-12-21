// 霧の海と流れる霧（2026-12-20。マップの完成の ⑤。濃さ・時刻は Claude の案。docs/DESIGN.md の「マップ⑤：天祠と嶺道」❓）
//   ・霧の海：盆地の上に溜まる雲海。高い所（中嶽の頂・北の段・尾根・天祠）から見下ろした時だけ見える
//     （カメラが霧の面より 18 m 低い間は描かない。下からは天井に見えてしまうため）。朝に濃く、夜は中くらい、夕暮れは薄い、昼は無し。
//     3 枚の面を少しずつ高さをずらして重ね、まだらな模様をゆっくり流す。地面が霧の面に近い所ほど薄くする
//     （地面の高さの小さな絵 128×128＝3.75 m ごと。山の崖のふもとで、霧が一本の線で切れて見えないように）
//   ・流れる霧：夜と朝、カメラのまわり（4〜30 m）を、地面の近くの霧の塊がゆっくり流れる
//   描画命令：霧の海 1・流れる霧 1（見える時だけ）
import * as pc from 'playcanvas';
import { quads } from './hall-fire.js';

const NOISE = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 1.7; a *= 0.5; } return v; }
`;

const SEA_VS = /* glsl */ `
attribute vec3 aPosition;
uniform mat4 matrix_viewProjection;
uniform float uBase;
varying vec3 vW;
void main() {
  vec3 p = aPosition + vec3(0.0, uBase, 0.0);
  vW = p;
  gl_Position = matrix_viewProjection * vec4(p, 1.0);
}`;
const SEA_FS = /* glsl */ `
#include "gammaPS"
#include "tonemappingPS"
uniform vec3 view_position;
uniform vec3 uColor;
uniform float uAlpha;
uniform float uTime;
uniform float uBase;
uniform sampler2D uGround;
varying vec3 vW;
${NOISE}
void main() {
  // 地面の高さ（-10〜41 m を 0〜1 に）。地面が面の 5 m 下より近い所ほど薄く
  float g = texture2D(uGround, (vW.xz + 240.0) / 480.0).r * 51.0 - 10.0;
  float soft = smoothstep(0.0, 5.0, vW.y - g);
  float lay = floor((vW.y - uBase) / 2.6 + 0.5);
  float r = length(vW.xz);
  float edge = 1.0 - smoothstep(175.0, 238.0, r);
  vec2 q = vW.xz + vec2(lay * 37.0, lay * -21.0);
  float n = fbm(q * 0.011 + vec2(uTime * 0.0045, uTime * 0.0028));
  float n2 = fbm(q * 0.034 - vec2(uTime * 0.007, uTime * 0.002));
  float dens = smoothstep(0.32, 0.78, n * 0.72 + n2 * 0.42);
  float d = distance(view_position, vW);
  float near = smoothstep(12.0, 55.0, d);
  float k = lay < 0.5 ? 0.6 : lay < 1.5 ? 0.42 : 0.26;
  float a = uAlpha * dens * edge * near * k * soft;
  vec3 c = uColor * (0.92 + 0.3 * n2);
  gl_FragColor = vec4(gammaCorrectOutput(toneMap(c)), clamp(a, 0.0, 0.85));
}`;

const MIST_VS = /* glsl */ `
attribute vec3 aPosition;
attribute vec2 aUv0;
attribute vec4 aColor;
uniform mat4 matrix_viewProjection;
varying vec2 vUv;
varying float vA;
void main() {
  vUv = aUv0;
  vA = aColor.a;
  gl_Position = matrix_viewProjection * vec4(aPosition, 1.0);
}`;
const MIST_FS = /* glsl */ `
#include "gammaPS"
#include "tonemappingPS"
uniform vec3 uColor;
uniform float uTime;
varying vec2 vUv;
varying float vA;
${NOISE}
void main() {
  vec2 p = vUv - 0.5;
  float r = length(p * vec2(1.0, 1.6));
  float blob = 1.0 - smoothstep(0.15, 0.5, r);
  float n = fbm(vUv * 3.0 + vec2(uTime * 0.03, vA * 7.0));
  float a = vA * blob * smoothstep(0.25, 0.75, n);
  gl_FragColor = vec4(gammaCorrectOutput(toneMap(uColor)), clamp(a, 0.0, 0.6));
}`;

// 時刻ごとの濃さ（霧の海・流れる霧）と、霧の海の高さ（m）
const SEA = { morning: 0.95, day: 0.3, dusk: 0.35, night: 0.6 };   // 昼も薄い雲海（2026-12-21。前は 0）
const SEA_Y = { morning: 13, day: 13, dusk: 9, night: 10 };
// 2026-12-21（ダークファンタジー）：昼と夕暮れにも薄く流れる霧を出し、数を 14 → 20 に
const MIST = { morning: 0.7, day: 0.3, dusk: 0.5, night: 1 };
const MISTS = 20;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * @param {pc.AppBase} app
 * @param {{ terrain: object, timeOfDay: object }} ctx
 */
export function createFogSea(app, { terrain, timeOfDay }) {
  const device = app.graphicsDevice;
  // ---- 地面の高さの絵（霧の海の縁を地面に溶かす。1 回だけ作る） ----
  const GN = 128, gdata = new Uint8Array(GN * GN * 4);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    const x = -240 + (i + 0.5) * (480 / GN), z = -240 + (j + 0.5) * (480 / GN);
    const h = terrain.heightAt(x, z);
    const v = Math.round(Math.min(1, Math.max(0, ((Number.isFinite(h) ? h : 41) + 10) / 51)) * 255);
    gdata.set([v, v, v, 255], (j * GN + i) * 4);
  }
  const groundTex = new pc.Texture(device, { name: 'fog-sea-ground', width: GN, height: GN, format: pc.PIXELFORMAT_RGBA8, mipmaps: false,
    minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
  groundTex.lock().set(gdata); groundTex.unlock();
  // ---- 霧の海：3 枚の面（480 m 四方。高さは uBase からの差） ----
  const pos = [], idx = [];
  for (let l = 0; l < 3; l++) {
    const y = l * 2.6, o = l * 4;
    pos.push(-240, y, -240, 240, y, -240, 240, y, 240, -240, y, 240);
    idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
  const mesh = new pc.Mesh(device);
  mesh.setPositions(pos); mesh.setIndices(idx); mesh.update(pc.PRIMITIVE_TRIANGLES);
  const seaMat = new pc.ShaderMaterial({ uniqueName: 'fog-sea', vertexGLSL: SEA_VS, fragmentGLSL: SEA_FS, attributes: { aPosition: pc.SEMANTIC_POSITION } });
  seaMat.blendType = pc.BLEND_NORMAL; seaMat.depthWrite = false; seaMat.cull = pc.CULLFACE_NONE;
  seaMat.setParameter('uBase', 10); seaMat.setParameter('uAlpha', 0); seaMat.setParameter('uTime', 0); seaMat.setParameter('uColor', [0.5, 0.5, 0.5]);
  seaMat.setParameter('uGround', groundTex);
  seaMat.update();
  const seaMi = new pc.MeshInstance(mesh, seaMat);
  seaMi.cull = false;
  seaMi.drawOrder = 1;
  const seaE = new pc.Entity('fog-sea');
  seaE.addComponent('render', { meshInstances: [seaMi], castShadows: false, receiveShadows: false });
  seaE.enabled = false;
  app.root.addChild(seaE);

  // ---- 流れる霧：カメラを向く板 ----
  const q = quads(device, MISTS);
  const mistMat = new pc.ShaderMaterial({ uniqueName: 'fog-mist', vertexGLSL: MIST_VS, fragmentGLSL: MIST_FS,
    attributes: { aPosition: pc.SEMANTIC_POSITION, aUv0: pc.SEMANTIC_TEXCOORD0, aColor: pc.SEMANTIC_COLOR } });
  mistMat.blendType = pc.BLEND_NORMAL; mistMat.depthWrite = false; mistMat.cull = pc.CULLFACE_NONE;
  mistMat.setParameter('uTime', 0); mistMat.setParameter('uColor', [0.5, 0.5, 0.5]); mistMat.update();
  const mistMi = new pc.MeshInstance(q.mesh, mistMat);
  mistMi.cull = false;
  const mistE = new pc.Entity('fog-mist');
  mistE.addComponent('render', { meshInstances: [mistMi], castShadows: false, receiveShadows: false });
  mistE.enabled = false;
  app.root.addChild(mistE);
  let sd = 4242;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  const CELL = 64;
  const mists = Array.from({ length: MISTS }, () => ({ x: rnd() * CELL, z: rnd() * CELL, h: 0.4 + rnd() * 2.2, s: 5 + rnd() * 5, seed: rnd() }));

  let time = 0, sea = 0, seaY = 10, mist = 0;
  const col = [0.5, 0.5, 0.5];
  const R = new pc.Vec3(), U = new pc.Vec3();
  return {
    /** camera：カメラの入れ物・shut：洞窟・地下壕の中（0〜1。その間は出さない） */
    update(dt, camera, shut = 0) {
      time += dt;
      const cur = timeOfDay.current, kk = Math.min(1, dt * 0.5);
      sea += ((SEA[cur] ?? 0) * (1 - shut) - sea) * kk;
      seaY += ((SEA_Y[cur] ?? 10) - seaY) * kk;
      mist += ((MIST[cur] ?? 0) * (1 - shut) - mist) * kk;
      const fc = app.scene.fog.color;
      col[0] = Math.pow(fc.r, 2.2) * 1.1; col[1] = Math.pow(fc.g, 2.2) * 1.1; col[2] = Math.pow(fc.b, 2.2) * 1.1;
      const cp = camera.getPosition();
      // 霧の海：カメラが霧の面より 18〜40 m 上にいる時だけ（下からは見せない）
      const up = smooth(seaY + 18, seaY + 40, cp.y);
      const a = sea * up;
      seaE.enabled = a > 0.01;
      if (seaE.enabled) {
        seaMat.setParameter('uAlpha', a); seaMat.setParameter('uBase', seaY); seaMat.setParameter('uTime', time); seaMat.setParameter('uColor', col);
      }
      // 流れる霧：地面の近くにいる時だけ（高い所では霧の海が代わり）
      const g = terrain.heightAt(cp.x, cp.z), low = 1 - smooth(6, 14, cp.y - g);
      const m = mist * low;
      mistE.enabled = m > 0.01;
      if (!mistE.enabled) return;
      R.copy(camera.right); U.copy(camera.up);
      const wx = time * 0.6, wz = time * 0.25;
      for (let i = 0; i < MISTS; i++) {
        const o = mists[i];
        // カメラのまわりの 64 m 四方の升に巻き戻す（風で流れても、いつもカメラのまわりにある）
        let x = o.x + wx - cp.x, z = o.z + wz - cp.z;
        x = ((x % CELL) + CELL) % CELL - CELL / 2; z = ((z % CELL) + CELL) % CELL - CELL / 2;
        x += cp.x; z += cp.z;
        const y = terrain.heightAt(x, z) + o.h;
        const d = Math.hypot(x - cp.x, z - cp.z);
        const fade = smooth(3, 9, d) * (1 - smooth(22, 31, d)) * (0.6 + 0.4 * Math.sin(time * 0.2 + o.seed * 9));
        const k = 0.16 * m * fade;
        const o4 = i * 12, s = o.s, sy = o.s * 0.45;
        const p = q.pos;
        const rx = R.x * s, ry = R.y * s, rz = R.z * s, ux = U.x * sy, uy = U.y * sy, uz = U.z * sy;
        p[o4] = x - rx - ux; p[o4 + 1] = y - ry - uy; p[o4 + 2] = z - rz - uz;
        p[o4 + 3] = x + rx - ux; p[o4 + 4] = y + ry - uy; p[o4 + 5] = z + rz - uz;
        p[o4 + 6] = x + rx + ux; p[o4 + 7] = y + ry + uy; p[o4 + 8] = z + rz + uz;
        p[o4 + 9] = x - rx + ux; p[o4 + 10] = y - ry + uy; p[o4 + 11] = z - rz + uz;
        for (let v = 0; v < 4; v++) { const c = (i * 4 + v) * 4; q.col[c] = 1; q.col[c + 1] = 1; q.col[c + 2] = 1; q.col[c + 3] = k; }
      }
      q.mesh.setPositions(q.pos); q.mesh.setColors(q.col); q.mesh.update(pc.PRIMITIVE_TRIANGLES);
      mistMat.setParameter('uTime', time); mistMat.setParameter('uColor', col);
    },
  };
}
