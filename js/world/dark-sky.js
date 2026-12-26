// ダークファンタジーの空と雲（2026-12-21。利用者の指示「さらにダークファンタジーの雰囲気に。雲の色、空の色をダークファンタジーっぽく。立体的な霧、雲を追加」）
//   ・空の色：写真の空（world/sky.js）の色を、時刻ごとに鮮やかさを落とし、色を寄せ、真上ほど暗くし、地平線に光の帯（夕暮れは血の色）を足す
//   ・雲：空の写真の前に、厚みのある雲の層を描く。地平線ほど遠くを通る線で、層の中を数か所たどって濃さを足し、
//     太陽（夜は月）の向きに少しずらした所の濃さで陰を付ける（下は暗く、日の当たる縁は明るい）。風で流れる
//   ・入れ方：エンジンの空の部品（skyboxPS）の色を作る所に、darkSky() を差し込む（高さの霧 world/height-fog.js と同じやり方）。
//     空の色は空が見える画素だけで計算するので、建物や地面に隠れた所は重くならない。
//     時刻が変わる時の空のドーム（time-of-day.js）にも、同じ計算を入れる（skyDomeChunk）
//   ・雲の形の元は、起動の時に作る 256 × 256 の模様（ファイルなし）。高さの霧のむら（height-fog.js）にも同じ模様を使う
import * as pc from 'playcanvas';

/** 雲の層の中をたどる数（画質ごと。多いほど立体的で重い） */
const STEPS = { low: 2, medium: 4, high: 6 };

// 空の部品に足す関数（fragment shader）
const darkSkyPS = (steps) => `
uniform sampler2D sky_noise;
uniform vec4 sky_mood;    // x：鮮やかさ、y：真上の明るさの倍率、z：雲の量（0〜1）、w：雲の濃さ
uniform vec3 sky_tint;    // 空の色に掛ける色
uniform vec3 sky_glow;    // 地平線に足す光の帯（写真の明るさの単位）
uniform vec3 sky_cdark;   // 雲の陰の色
uniform vec3 sky_clit;    // 雲の日の当たる所の色
uniform vec4 sky_sun;     // xyz：太陽（夜は月）の向き、w：雲の縁の光の強さ
uniform vec4 sky_flow;    // xy：風で流れた分（模様の uv）、z：雲の大きさ（uv の倍率）、w：使わない
uniform vec4 sky_fogin;   // 霧溜まりと山の雲の中（2026-12-22。render/fog-banks.js）：x カメラの上の霧溜まりの厚み（m）、y 霧溜まりの濃さ（1 m あたり）、z 山の雲の中（0〜1）
uniform vec3 sky_fogc;    // その色（空の写真の単位）
float skyCloudAt(vec2 p, float h, float cover) {
	vec4 n = texture2D(sky_noise, p);
	float shape = n.r * 0.62 + n.g * 0.38 + (n.b - 0.5) * 0.3 + (n.a - 0.5) * 0.3;
	float th = 1.0 - cover + 0.05 + h * h * 0.28;   // 上ほど濃い所だけが残る（雲の頭が丸くなる）
	return smoothstep(th, th + 0.17, shape);
}
vec3 darkSky(vec3 c, vec3 d) {
	float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
	c = mix(vec3(l), c, sky_mood.x) * sky_tint;
	c *= mix(1.0, sky_mood.y, smoothstep(0.02, 0.9, max(d.y, 0.0)));
	c += sky_glow * exp(-abs(d.y) * 7.0);
	float cover = sky_mood.z;
	if (cover > 0.001) {
		vec2 dir2 = d.xz / (max(d.y, 0.0) + 0.045);   // 雲の層までの横の遠さ（地平線で無限にならないように）
		float T = 1.0;
		vec3 acc = vec3(0.0);
		for (int i = 0; i < ${steps}; i++) {
			float f = (float(i) + 0.5) / float(${steps});
			vec2 p = dir2 * (1.0 + 0.55 * f) * sky_flow.z + sky_flow.xy;
			float den = skyCloudAt(p, f, cover);
			float ls = skyCloudAt(p + sky_sun.xz * 0.035, min(1.0, f + 0.3), cover);
			float lit = exp(-ls * 2.4) * (0.45 + 0.55 * f);
			float a = den * sky_mood.w;
			acc += T * a * mix(sky_cdark, sky_clit, lit);
			T *= 1.0 - a;
		}
		float sunA = pow(max(dot(d, sky_sun.xyz), 0.0), 6.0) * sky_sun.w;
		acc += (1.0 - T) * sunA * sky_clit * 0.6;
		c = mix(c, acc + T * c, smoothstep(-0.01, 0.16, d.y));   // 地平線の近くは靄に溶かす
	}
	// 霧溜まりの中・山の雲の中にいる時は、空も霧で隠す（真上ほど霧の層が薄いので少し見える）
	if (sky_fogin.x * sky_fogin.y + sky_fogin.z > 0.0) {
		float tb = sky_fogin.y * sky_fogin.x / max(d.y, 0.004);
		c = mix(sky_fogc, c, exp(-tb) * (1.0 - sky_fogin.z));
	}
	return c;
}
`;
const SKY_CALL = 'toneMap(processEnvironment(linear))';
const SKY_MAIN = 'void main(void) {';

// 模様（256 × 256・四方がつながる）。r：大きな雲の塊、g：別の大きな塊、b：細かい所、a：とても大きなむら（雲の量の揺れ）
const N = 256;
let noise = null;   // { tex, data: [r, g, b, a]（0〜1 の Float32Array） }
function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function fbm(P, octaves, seed) {
  const out = new Float32Array(N * N);
  let amp = 1;
  for (let o = 0; o < octaves; o++) {
    const p = P << o;
    for (let j = 0; j < N; j++) {
      const y = (j / N) * p, y0 = Math.floor(y), fy = y - y0, sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const ya = y0 % p, yb = (y0 + 1) % p;
      for (let i = 0; i < N; i++) {
        const x = (i / N) * p, x0 = Math.floor(x), fx = x - x0, sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
        const xa = x0 % p, xb = (x0 + 1) % p;
        const s = seed + o * 101;
        const a = hash(xa, ya, s), b = hash(xb, ya, s), c = hash(xa, yb, s), d = hash(xb, yb, s);
        out[j * N + i] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
    }
    amp *= 0.5;
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let k = 0; k < out.length; k++) out[k] = (out[k] - lo) / (hi - lo);
  return out;
}
/** 雲と霧のむらの模様（1 回だけ作る） */
export function skyNoise(device) {
  if (noise) return noise;
  const ch = [fbm(4, 5, 11), fbm(3, 4, 23), fbm(16, 4, 37), fbm(2, 3, 53)];
  const px = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) for (let c = 0; c < 4; c++) px[k * 4 + c] = Math.round(ch[c][k] * 255);
  const tex = new pc.Texture(device, {
    name: 'sky-noise', width: N, height: N, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT,
  });
  tex.lock().set(px);
  tex.unlock();
  noise = { tex, data: ch };
  return noise;
}
/** 模様を JS で引く（shader の texture2D と同じく、四方がつながる・線形に混ぜる） */
function sample(ch, u, v) {
  const x = (((u % 1) + 1) % 1) * N - 0.5, y = (((v % 1) + 1) % 1) * N - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (i, j) => ch[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

let uni = null;
let quality = 'medium';
const st = {
  mood: new Float32Array([1, 1, 0, 0]), tint: new Float32Array([1, 1, 1]), glow: new Float32Array(3),
  cdark: new Float32Array(3), clit: new Float32Array(3), sun: new Float32Array([0, 1, 0, 0]), flow: new Float32Array([0, 0, 0.35, 0]),
  wind: [0.0032, 0.0011], cover: 0, density: 0,
};

/**
 * エンジンの空の部品を差し替える。材質の shader が作られる前（起動の最初）に 1 回だけ呼ぶ
 * @returns {boolean} 差し替えられたか
 */
export function installDarkSky(device, q = 'medium') {
  quality = STEPS[q] ? q : 'medium';
  const chunks = pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_GLSL);
  const sky = chunks.get('skyboxPS');
  if (sky?.includes('darkSky(')) return true;
  if (!sky?.includes(SKY_CALL) || !sky.includes(SKY_MAIN)) { console.warn('空の色と雲：エンジンの部品が変わったので、前の空のまま'); return false; }
  chunks.set('skyboxPS', sky.replace(SKY_MAIN, darkSkyPS(STEPS[quality]) + SKY_MAIN).replace(SKY_CALL, 'toneMap(processEnvironment(darkSky(linear, normalize(vViewDir))))'));
  const sc = device.scope;
  uni = {
    noise: sc.resolve('sky_noise'), mood: sc.resolve('sky_mood'), tint: sc.resolve('sky_tint'), glow: sc.resolve('sky_glow'),
    cdark: sc.resolve('sky_cdark'), clit: sc.resolve('sky_clit'), sun: sc.resolve('sky_sun'), flow: sc.resolve('sky_flow'),
    fogin: sc.resolve('sky_fogin'), fogc: sc.resolve('sky_fogc'),
  };
  uni.noise.setValue(skyNoise(device).tex);
  push();
  return true;
}
function push() {
  if (!uni) return;
  uni.mood.setValue(st.mood); uni.tint.setValue(st.tint); uni.glow.setValue(st.glow);
  uni.cdark.setValue(st.cdark); uni.clit.setValue(st.clit); uni.sun.setValue(st.sun); uni.flow.setValue(st.flow);
  uni.fogin.setValue(skyFog.v); uni.fogc.setValue(skyFog.c);
}
const skyFog = { v: new Float32Array(4), c: new Float32Array(3) };

/**
 * 霧溜まりの中・山の雲の中で、空も隠す（2026-12-22。render/fog-banks.js が毎フレーム呼ぶ）
 * @param {number} thick カメラの上の霧溜まりの厚み（m）
 * @param {number} density 霧溜まりの濃さ（1 m あたり）
 * @param {number} cloud 山の雲の中（0〜1）
 * @param {number[]} color 霧の色（空の写真の単位）
 */
export function setSkyFog(thick, density, cloud, color) {
  skyFog.v[0] = thick; skyFog.v[1] = density; skyFog.v[2] = cloud;
  skyFog.c[0] = color[0]; skyFog.c[1] = color[1]; skyFog.c[2] = color[2];
  if (uni) { uni.fogin.setValue(skyFog.v); uni.fogc.setValue(skyFog.c); }
}

/**
 * 時刻ごとの空の調子を決める（time-of-day.js が時刻ごと・混ぜる途中に呼ぶ）
 * @param {object} m mood：sat（鮮やかさ）・tint・top（真上の明るさの倍率）・glow（地平線の光の帯。地平線の空の色に掛ける）・
 *   cover（雲の量）・density（雲の濃さ）・dark・lit（雲の陰と日の当たる所の色。地平線の空の色に掛ける）・rim（雲の縁の光）
 * @param {number[]} horizon 今の空の写真の、地平線の色（写真の単位。sky.meta.horizonLinear）
 * @param {number[]} sunDir 太陽（夜は月）の向き
 */
export function setSkyMood(m, horizon, sunDir) {
  if (!m) { st.mood[0] = 1; st.mood[1] = 1; st.mood[2] = 0; st.tint.fill(1); st.glow.fill(0); st.cover = 0; push(); return; }
  const h = horizon || [0.5, 0.6, 0.8];
  st.mood[0] = m.sat; st.mood[1] = m.top; st.mood[2] = m.cover; st.mood[3] = m.density;
  st.cover = m.cover; st.density = m.density;
  for (let i = 0; i < 3; i++) {
    st.tint[i] = m.tint[i];
    st.glow[i] = h[i] * m.glow[i];
    st.cdark[i] = h[i] * m.dark[i];
    st.clit[i] = h[i] * m.lit[i];
  }
  if (sunDir) { const L = Math.hypot(...sunDir) || 1; st.sun[0] = sunDir[0] / L; st.sun[1] = sunDir[1] / L; st.sun[2] = sunDir[2] / L; }
  st.sun[3] = m.rim;
  push();
}

/** 毎フレーム：雲を風で流す */
export function updateDarkSky(dt) {
  st.flow[0] = (st.flow[0] + st.wind[0] * dt) % 1;
  st.flow[1] = (st.flow[1] + st.wind[1] * dt) % 1;
  if (uni) uni.flow.setValue(st.flow);
}

/**
 * ある向きの雲の濃さ（0〜1。shader と同じ形を、層の真ん中 1 か所で見る）。太陽・月の円盤とまぶしさを雲で隠すのに使う
 * @param {number[]|pc.Vec3} d 向き（単位ベクトル）
 */
export function cloudAt(d) {
  if (!noise || st.cover <= 0.001) return 0;
  const dx = d.x ?? d[0], dy = d.y ?? d[1], dz = d.z ?? d[2];
  if (dy < -0.01) return 0;
  const k = (1 + 0.55 * 0.5) * st.flow[2] / (Math.max(dy, 0) + 0.045);
  const u = dx * k + st.flow[0], v = dz * k + st.flow[1];
  const [r, g, b, a] = noise.data;
  const shape = sample(r, u, v) * 0.62 + sample(g, u, v) * 0.38 + (sample(b, u, v) - 0.5) * 0.3 + (sample(a, u, v) - 0.5) * 0.3;
  const th = 1 - st.cover + 0.05 + 0.25 * 0.28;
  const t = Math.min(1, Math.max(0, (shape - th) / 0.17)), den = t * t * (3 - 2 * t);
  // 層をたどった時の濃さのおおよそ（たどる数だけ重なる）
  const n = STEPS[quality];
  return 1 - Math.pow(1 - den * st.density, n);
}

/**
 * 時刻が変わる時の空のドーム（time-of-day.js の StandardMaterial。光る色に写真を貼る）にも、同じ空の色と雲を入れる部品。
 * 写真の uv から向きを出す（world/sky.js の uvToDirection と同じ約束）
 */
export function skyDomeChunk() {
  return darkSkyPS(STEPS[quality]) + `
#ifndef MESH_COLOR
	uniform vec3 material_emissive;
#endif
uniform float material_emissiveIntensity;
void getEmission() {
	dEmission = material_emissive * material_emissiveIntensity;
	#ifdef STD_EMISSIVE_TEXTURE
	vec2 skyUv = {STD_EMISSIVE_TEXTURE_UV};
	float az = (skyUv.x - 0.5) * 6.2831853, el = (0.5 - skyUv.y) * 3.1415927;
	vec3 skyDir = vec3(-sin(az) * cos(el), sin(el), cos(az) * cos(el));
	dEmission = darkSky({STD_EMISSIVE_TEXTURE_DECODE}(texture2DBias({STD_EMISSIVE_TEXTURE_NAME}, skyUv, {STD_TEXTURE_BIAS})).{STD_EMISSIVE_TEXTURE_CHANNEL}, skyDir) * material_emissiveIntensity;
	#endif
}
`;
}
