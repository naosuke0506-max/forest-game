// 霧溜まりと山の雲（2026-12-22。利用者の指示「立体的な雲と霧を追加し、雲は山など高い場所にかかり、霧は低い場所にかかり、立体的な、霧が濃く、中が全く見えない」。
//   高さ・濃さ・数・時刻ごとの量は Claude の案。docs/DESIGN.md の「霧溜まりと山の雲」❓）
//   ・霧溜まり（2026-12-26 に作り直した。利用者の指示「霧は多すぎる」「霧の高さは下半身に浸かるぐらい」「立体的で、ちょこちょこあり、漂うように動く」）：
//     地面から腰の高さ（1 m ほど）までの濃い霧の塊が、所々にある。塊は真ん中ほど高い山の形で、2 つの模様を違う向き・速さで流すので、漂いながら形が変わる。
//     中身は world/height-fog.js の shader（見る線が塊の中を通る長さだけ隠す）。地面の高さは world/fog-ground.js の絵（水の上は水面に乗り、家の中には入らない）。
//     塊の量（地面の何割か）・高さ・濃さは時刻ごと（BANK）。水の上は少し出やすい
//   ・山の雲：中嶽・天祠の山・北の段・まわりの高地の斜面（高さ 44〜112 m）にかかる雲の塊。カメラを向く丸い板を塊ごとに重ね（下は大きく、上は小さく丸く）、
//     板を球に見立てて、太陽（夜は月）の向きで日の当たる所と陰を付ける（立体に見える）。地面に近い所は薄くする（斜面で板の切れた線が見えないように）。
//     カメラが塊の中に入ると板は消し、height-fog.js の「雲の中」で全部を隠す（中は何も見えない）
//   洞窟・地下壕の中（shut）と、縦穴の中は、どちらも出さない
//   重さ：描画命令は山の雲 1（見える時だけ）。三角形は板 1 枚 2 つ（板は CLOUD.max 枚まで）。霧溜まりは描画命令なし（霧の計算に足すだけ）
import * as pc from 'playcanvas';
import { quads } from './hall-fire.js';
import { skyNoise, setSkyFog } from '../world/dark-sky.js';
import { setFogBank, setFogGround, bankAbove } from '../world/height-fog.js';
import { createFogGround } from '../world/fog-ground.js';

// 霧溜まり：時刻ごとの塊の上の面の一番高い所（地面から m）・中の濃さ（1 m あたり）・塊が地面の何割にあるか（cover）
//   腰の高さ（人の体の 1.8 m のうち 1 m ほど）。濃さ 1.0 で、塊の向こう 3 m の 95% が隠れる（足もとは半分ほど見える）。
//   朝と夜は多く、夕暮れは少し、昼は水の上と所々だけ（2026-12-26。前は朝に盆地の床が全部霧に沈んでいた）
//   2026-12-27：量（cover）を前の 6 割に（利用者の指示「今が 100% なら 60% ほどに」。前は朝 0.2・昼 0.08・夕暮れ 0.14・夜 0.18）
const BANK = {
  morning: { top: 1.05, density: 1.1, cover: 0.12 },
  day: { top: 0.75, density: 0.75, cover: 0.048 },
  dusk: { top: 0.95, density: 0.95, cover: 0.084 },
  night: { top: 1.0, density: 1.0, cover: 0.108 },
};
const BANK_SOFT = 0.35, BANK_WET = 0.025;   // 上の面のぼかしの厚み（m）・水の上でしきいを下げる量
// 漂う速さ（m/秒）：大きい模様と小さい模様を、違う向き・速さで流す（形が変わりながら動く）。向きはゆっくり回る
//   2026-12-27（利用者の指示「もっと躍動感・動いてる感」）：前は大 0.38・小 0.62・ずれ 0.9（ほぼ同じ向き）。
//   小さい模様をほぼ逆向きに速く流し（ずれ 2.4 ラジアン）、塊の中がかき混ぜられるように見せる
const DRIFT = { big: 0.85, small: 1.5, turn: 0.004, skew: 2.4 };
// うねり（2026-12-27）：小さい模様を進む波で揺らす幅（m。塊の縁と上の面が転がるように動く）・塊ごとに膨らむ・縮む強さ（高さ ±22%・広さも少し）
const WOBBLE = { warp: 1.8, breath: 1 };
// 霧溜まりの色：霧の色に掛ける（少し暗く、青みの灰色に。霧の色のままだと、上から見て雪の野原のように見えた）
const BANK_TINT = [0.8, 0.85, 0.92];
// 山の雲：時刻ごとの量（0〜1）と、日の当たる所の明るさ（霧の色に掛ける）
const CLOUDS = { morning: 1, day: 0.75, dusk: 0.85, night: 0.9 };
//   （前は 1.5〜1.9 倍で、灰色の空の前で白い湯気の玉に見えた）
const LIT = { morning: 1.35, day: 1.3, dusk: 1.2, night: 1.2 };
// 置き方：高さの帯・塊の数・塊の間（m）・板の数の上限。塊は斜面の等高線に沿って横に長く（帯のように）
const CLOUD = { lo: 40, hi: 112, groups: 24, gap: 34, max: 240 };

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
uniform vec3 uSun;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uBack;
uniform vec2 uFlow;
uniform sampler2D uNoise;
uniform sampler2D uGround;
varying vec2 vUv;
varying vec4 vC;   // r：霧を通して見える割合、g：板ごとの種、b：塊の中の高さ（0 下〜1 上）、a：濃さ
varying vec3 vW;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  // 縁のむら（雲の模様。板ごとに場所をずらし、ゆっくり流す）
  vec4 n = texture2D(uNoise, vUv * 0.42 + vec2(vC.g * 7.0, vC.g * 3.0) + uFlow);
  float nb = texture2D(uNoise, vUv * 1.1 - vec2(vC.g * 5.0, 0.0) + uFlow * 1.6).b;
  float shape = (1.0 - r2) * (0.5 + 0.75 * n.r) + (nb - 0.5) * 0.35;
  float a = smoothstep(0.04, 0.72, shape);   // 縁はやわらかく（前は縁が硬く、綿の玉に見えた）
  // 地面に近い所は薄く（地面の高さの絵：-20〜130 m を 16 bit。world/fog-ground.js）
  vec4 gg = texture2D(uGround, (vW.xz + 240.0) / 480.0);
  float g = (gg.r * 65280.0 + gg.g * 255.0) * (150.0 / 65535.0) - 20.0;
  a *= smoothstep(0.5, 7.0, vW.y - g);
  // 板を球に見立てた面の向き（縁のむらで少し揺らす）。日の当たる側は明るく、下と奥は暗い
  float z = sqrt(max(1.0 - r2, 0.0));
  vec3 nn = normalize(uRight * (p.x + (n.g - 0.5) * 0.5) + uUp * (p.y + (nb - 0.5) * 0.4) + uBack * z);
  float lit = clamp(dot(nn, uSun) * 0.55 + 0.45, 0.0, 1.0);
  lit *= mix(0.62, 1.0, clamp(nn.y * 0.5 + 0.5, 0.0, 1.0)) * mix(0.8, 1.05, vC.b);
  vec3 col = mix(uShade, uLit, lit);
  col = mix(uFog, col, vC.r);
  gl_FragColor = vec4(gammaCorrectOutput(toneMap(col)), clamp(a * vC.a, 0.0, 0.9));
}`;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const toLin = (c) => Math.pow(c, 2.2);

/**
 * @param {pc.AppBase} app
 * @param {{ terrain: object, timeOfDay: object, floors?: object, seed?: number }} ctx
 */
export function createFogBanks(app, { terrain, timeOfDay, floors = null, seed = 20261222 }) {
  const device = app.graphicsDevice;
  let sd = seed % 2147483647 || 1;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  const H = (x, z) => { const h = terrain.heightAt(x, z); return Number.isFinite(h) ? h : 200; };

  // ---- 山の雲の塊を置く：斜面（高さ CLOUD.lo〜hi）の候補から、間を空けて選ぶ ----
  const cand = [];
  for (let x = -234; x <= 234; x += 6) for (let z = -234; z <= 234; z += 6) {
    if (Math.hypot(x, z) > 236) continue;
    const h = H(x, z);
    if (h < CLOUD.lo || h > CLOUD.hi) continue;
    const gx = (H(x + 3, z) - H(x - 3, z)) / 6, gz = (H(x, z + 3) - H(x, z - 3)) / 6;
    cand.push({ x, z, h, gx, gz, s: Math.hypot(gx, gz), k: rnd() });
  }
  cand.sort((a, b) => a.k - b.k);
  const groups = [];
  for (const c of cand) {
    if (groups.length >= CLOUD.groups) break;
    if (rnd() > 0.35 + c.s) continue;   // 急な斜面ほど選ばれやすい（平らな頂の上は、人が歩くので少なめ）
    if (groups.some((g) => Math.hypot(g.x - c.x, g.z - c.z) < CLOUD.gap)) continue;
    groups.push(c);
  }
  const puffs = [];
  for (const g of groups) {
    // 斜面を下る向き（平らなら山の外へ）と、それに直角の向き
    let nx = -g.gx, nz = -g.gz, L = Math.hypot(nx, nz);
    if (L < 0.05) { nx = g.x; nz = g.z; L = Math.hypot(nx, nz) || 1; }
    nx /= L; nz /= L;
    const tx = -nz, tz = nx, R = 10 + rnd() * 7, n = 7 + Math.floor(rnd() * 4), q = rnd();
    for (let i = 0; i < n && puffs.length < CLOUD.max; i++) {
      const top = i >= n - 2;   // 上の段（小さく丸い頭）
      const r = R * (top ? 0.45 + rnd() * 0.25 : 0.7 + rnd() * 0.3);
      const along = (rnd() - 0.5) * 3.2 * R, out = R * (0.1 + rnd() * 0.35);
      const x = g.x + tx * along + nx * out, z = g.z + tz * along + nz * out;
      const y = Math.max(H(x, z), g.h - out * 0.6) + r * (top ? 0.8 + rnd() * 0.3 : 0.15 + rnd() * 0.3);
      // 下の板は横に長く（等高線に沿う帯）、上の頭は丸く
      puffs.push({ x, y, z, r, sx: top ? 1 : 1.35 + rnd() * 0.3, sy: top ? 1 : 0.8 + rnd() * 0.1,
        seed: rnd(), ph: rnd() * 6.283, hi: top ? 0.85 : 0.25 + rnd() * 0.3, q, d: 0, a: 0 });
    }
  }

  // ---- 地面の高さの絵（霧溜まりの高さ・板が斜面に刺さる所を薄く。world/fog-ground.js。煙も使う） ----
  const ground = createFogGround(device, { terrain, floors });
  const groundTex = ground.tex;
  setFogGround(ground);
  // 霧になる模様のしきいを、塊が地面の cover 割になるように決める（模様の値の並びから。shader と同じ形 nb × 0.72 + nr × 0.28）
  const nz = skyNoise(device).data, samples = new Float32Array(20000);
  for (let k = 0; k < samples.length; k++) {
    const i = Math.floor(rnd() * 65536), j = Math.floor(rnd() * 65536);
    samples[k] = nz[2][i] * 0.72 + nz[0][j] * 0.28;
  }
  samples.sort();
  const thOf = new Map();
  const threshold = (cover) => {
    if (!thOf.has(cover)) {
      const th = samples[Math.min(samples.length - 1, Math.floor((1 - cover) * samples.length))] - 0.11;
      let mean = 0;
      for (const v of samples) mean += smooth(th, th + 0.22, v);
      thOf.set(cover, { th, mean: mean / samples.length });
    }
    return thOf.get(cover);
  };

  // ---- 板（カメラを向く。毎フレーム遠い順に並べ直す） ----
  const N = Math.max(1, puffs.length), Q = quads(device, N);
  const mat = new pc.ShaderMaterial({ uniqueName: 'fog-banks-cloud', vertexGLSL: VS, fragmentGLSL: FS,
    attributes: { aPosition: pc.SEMANTIC_POSITION, aUv0: pc.SEMANTIC_TEXCOORD0, aColor: pc.SEMANTIC_COLOR } });
  mat.blendType = pc.BLEND_NORMAL; mat.depthWrite = false; mat.cull = pc.CULLFACE_NONE;
  mat.setParameter('uNoise', skyNoise(device).tex);
  mat.setParameter('uGround', groundTex);
  mat.update();
  const mi = new pc.MeshInstance(Q.mesh, mat);
  mi.cull = false;
  mi.drawOrder = 2;
  const ent = new pc.Entity('mountain-clouds');
  ent.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
  ent.enabled = false;
  app.root.addChild(ent);

  const order = puffs.map((_, i) => i);
  const R = new pc.Vec3(), U = new pc.Vec3(), B = new pc.Vec3();
  const lit = [0, 0, 0], shade = [0, 0, 0], fogc = [0, 0, 0], bankc = [0, 0, 0], skyc = [0, 0, 0];
  const st = { top: BANK.day.top, density: 0, cover: BANK.day.cover, th: 1, mean: 0, amount: 0, cloud: 0, time: 0, inside: 0 };
  const flow = [0, 0, 0.37, 0.61];
  const bankArg = { top: 0, density: 0, soft: BANK_SOFT, th: 1, flow, camGround: 0, camOpen: 1, mean: 0, wet: BANK_WET, color: bankc, cloud: 0, time: 0, warp: WOBBLE.warp, breath: WOBBLE.breath };
  let flowX = 0, flowZ = 0, coverAt = -1;

  return {
    /** 山の雲の塊の数・板の数（確かめ用） */
    get counts() { return { groups: groups.length, puffs: puffs.length }; },
    /** 雲の板の場所と大きさ（確かめ用）：[[x, y, z, r], …] */
    get puffs() { return puffs.map((p) => [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), +p.r.toFixed(1)]); },
    /** 今の値（確かめ用）：霧溜まりの上の面・濃さ・量・しきい、山の雲の量、カメラが雲の中にいる割合 */
    get state() { return { ...st, flow: [...flow] }; },
    /** 地面（水の上は水面）の高さの絵（world/fog-ground.js。煙が使う） */
    ground,
    /**
     * 毎フレーム。camera：カメラの入れ物、shut：洞窟・地下壕・縦穴の中（0〜1。その間は出さない）、scale：紹介の映像の間などに薄くする倍率
     */
    update(dt, camera, shut = 0, scale = 1) {
      st.time += dt;
      const cur = timeOfDay.current, kk = Math.min(1, dt * 0.4), off = 1 - shut;
      const b = BANK[cur] || BANK.day;
      st.top += (b.top - st.top) * kk;
      st.cover += (b.cover - st.cover) * kk;
      st.density += (b.density * off * scale - st.density) * Math.min(1, dt * 2);
      // しきいは量を 0.01 ごとに丸めて引く（毎フレーム並びを数え直さない）
      const cv = Math.round(st.cover * 100) / 100;
      if (cv !== coverAt) { coverAt = cv; const t = threshold(cv); st.th = t.th; st.mean = t.mean; }
      // 漂う：2 つの模様を、ゆっくり向きの変わる風で流す（uv は m を模様の大きさで割った物）
      const ang = st.time * DRIFT.turn + Math.sin(st.time * 0.011) * 0.6;
      flow[0] = (flow[0] - Math.cos(ang) * DRIFT.big * dt / 150) % 1; flow[1] = (flow[1] - Math.sin(ang) * DRIFT.big * dt / 150) % 1;
      flow[2] = (flow[2] - Math.cos(ang + DRIFT.skew) * DRIFT.small * dt / 58) % 1; flow[3] = (flow[3] - Math.sin(ang + DRIFT.skew) * DRIFT.small * dt / 58) % 1;
      st.amount += ((CLOUDS[cur] ?? 0.8) * off * scale - st.amount) * Math.min(1, dt * 1.5);
      // 色：霧の色（直線）から、雲の日の当たる所・陰、霧溜まりの色を作る
      const fc = app.scene.fog.color;
      fogc[0] = toLin(fc.r); fogc[1] = toLin(fc.g); fogc[2] = toLin(fc.b);
      const L = LIT[cur] ?? 1.7;
      for (let i = 0; i < 3; i++) { lit[i] = fogc[i] * L; shade[i] = fogc[i] * 0.5; bankc[i] = fogc[i] * BANK_TINT[i]; }
      const cp = camera.getPosition();
      // ---- 山の雲：カメラとの遠さ・霧・中にいるか ----
      flowX += dt * 0.004; flowZ -= dt * 0.0017;
      let inside = 0;
      if (st.amount > 0.01) {
        const t = st.time;
        for (const p of puffs) {
          const sw = Math.sin(t * 0.05 + p.ph);
          p.cx = p.x + sw * 2.2; p.cy = p.y + Math.sin(t * 0.07 + p.ph * 1.7) * 0.7; p.cz = p.z + Math.cos(t * 0.043 + p.ph) * 1.6;
          p.cr = p.r * (1 + 0.06 * Math.sin(t * 0.09 + p.ph * 2.3));
          p.d = Math.hypot(p.cx - cp.x, p.cy - cp.y, p.cz - cp.z);
          const amt = smooth(p.q * 0.55, p.q * 0.55 + 0.25, st.amount);   // 量が少ない時は、塊ごとに消える
          inside = Math.max(inside, amt * smooth(1.1, 0.6, p.d / p.cr));
          p.a = amt * smooth(0.95, 1.7, p.d / p.cr) * 0.9;   // 近づくと板は消す（中は霧で隠す）
          p.fv = timeOfDay.fogVisibility ? timeOfDay.fogVisibility(p.d, cp.y, p.cy) : 1;
        }
      }
      st.inside += (inside - st.inside) * Math.min(1, dt * 3);
      st.cloud = st.inside;
      // ---- 霧溜まりと雲の中を、霧の計算と空へ ----
      bankArg.top = st.top; bankArg.density = st.density; bankArg.cloud = st.cloud; bankArg.th = st.th; bankArg.mean = st.mean;
      bankArg.time = st.time % 6283.1853;   // うねりの秒（2π × 1000 で一回り。波の速さ 0.9・0.7・0.45 は、ここで切れ目なくつながる）
      bankArg.camGround = ground.heightAt(cp.x, cp.z); bankArg.camOpen = ground.openAt(cp.x, cp.z);
      setFogBank(bankArg);
      const si = Math.max(app.scene.skyboxIntensity || 1, 1e-3);
      for (let i = 0; i < 3; i++) skyc[i] = bankc[i] / si;
      setSkyFog(bankAbove(cp.x, cp.y, cp.z), st.density, st.cloud, skyc);
      // ---- 板を並べる ----
      ent.enabled = st.amount > 0.01;
      if (!ent.enabled) return;
      R.copy(camera.right); U.copy(camera.up); B.copy(camera.forward).mulScalar(-1);
      order.sort((i, j) => puffs[j].d - puffs[i].d);
      for (let k = 0; k < N; k++) {
        const p = puffs[order[k]], o = k * 12;
        if (!p || p.a < 0.003) { Q.pos.fill(0, o, o + 12); for (let v = 0; v < 4; v++) Q.col[(k * 4 + v) * 4 + 3] = 0; continue; }
        const sx = p.cr * p.sx, sy = p.cr * p.sy, P = Q.pos;
        const rx = R.x * sx, ry = R.y * sx, rz = R.z * sx, ux = U.x * sy, uy = U.y * sy, uz = U.z * sy;
        P[o] = p.cx - rx - ux; P[o + 1] = p.cy - ry - uy; P[o + 2] = p.cz - rz - uz;
        P[o + 3] = p.cx + rx - ux; P[o + 4] = p.cy + ry - uy; P[o + 5] = p.cz + rz - uz;
        P[o + 6] = p.cx + rx + ux; P[o + 7] = p.cy + ry + uy; P[o + 8] = p.cz + rz + uz;
        P[o + 9] = p.cx - rx + ux; P[o + 10] = p.cy - ry + uy; P[o + 11] = p.cz - rz + uz;
        for (let v = 0; v < 4; v++) { const c = (k * 4 + v) * 4; Q.col[c] = p.fv; Q.col[c + 1] = p.seed; Q.col[c + 2] = p.hi; Q.col[c + 3] = p.a; }
      }
      Q.mesh.setPositions(Q.pos); Q.mesh.setColors(Q.col); Q.mesh.update(pc.PRIMITIVE_TRIANGLES);
      mat.setParameter('uLit', lit); mat.setParameter('uShade', shade); mat.setParameter('uFog', fogc);
      const sd2 = timeOfDay.skyDir, sy = Math.max(sd2.y, 0.15), sl = Math.hypot(sd2.x, sy, sd2.z) || 1;
      mat.setParameter('uSun', [sd2.x / sl, sy / sl, sd2.z / sl]);
      mat.setParameter('uRight', [R.x, R.y, R.z]); mat.setParameter('uUp', [U.x, U.y, U.z]); mat.setParameter('uBack', [B.x, B.y, B.z]);
      mat.setParameter('uFlow', [flowX % 1, flowZ % 1]);
    },
  };
}
