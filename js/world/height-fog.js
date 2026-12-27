// 高さで濃さが変わる霧（2026-12-20。利用者の指示「霧を先に作り直してください」）
//   前の霧（エンジンの FOG_EXP2）は、カメラからの遠さだけで濃くなった。盆地から 130 m 先の中嶽の頂も、同じ遠さの地面と同じく 9 割白かった。
//   ここでは霧を「低い所ほど濃い空気の層」と考え、カメラから見る所までの線の上で霧の濃さを平均し、遠さに掛ける。
//   ・霧の濃さ：霧の底（base m）より下は 1。上は exp(-(高さ - base) / H)。どんなに高くても haze の割合は残る（遠くの山は少しかすむ）
//   ・見える割合：exp(-(density × 遠さ × 平均の濃さ)²)（前の EXP2 と同じ形。地面の高さどうし＝底より下どうしなら、前とまったく同じ）
//   高い所どうし（天渠の上から塔を見る・頂から北の段を見る）は薄い霧だけを通るので遠くまで見え、
//   地面から高い所を見上げる線は、下の濃い層を通る分だけかすむ（山が霧の上に浮かんで見える）。
//   大廳の霧（FOG_LINEAR）と、霧の無い題の画面は、前のまま（EXP2 の時だけ変わる）
//
//   入れ方：エンジンの「色に霧を混ぜる所」（endPS の addFog）を、画素の世界の位置（vPositionW）とカメラの位置（view_position）を
//   渡す addFogAt に差し替える。エンジンの部品の中身が変わって差し替えられない時は、前の霧のまま動く（console に知らせる）
import * as pc from 'playcanvas';
import { skyNoise } from './dark-sky.js';

// 霧の部品（fogPS）の後ろに足す。fragment shader だけ
const HEIGHT_FOG_PS = `
#ifndef VERTEXSHADER
	#if (FOG == EXP2)
		uniform vec4 fog_height;   // x：霧の底の高さ（m）、y：1 / H、z：高くても残る靄の割合、w：使うか（0 か 1）
		uniform vec4 fog_flow;     // 霧のむら（2026-12-21）：xy 風で流れた分（模様の uv）、z 霧の底の高さの揺れ（m）、w 濃さの揺れ（割合）
		uniform sampler2D fog_noise;   // 雲と同じ模様（world/dark-sky.js）
		uniform vec4 fog_grade;    // 色の調子：x 鮮やかさ、yzw 掛ける色
		// 霧溜まりと山の雲の中（2026-12-22。利用者の指示「霧は低い場所にかかり、霧が濃く、中が全く見えない」。render/fog-banks.js が決める）
		// 2026-12-26（利用者の指示「霧は多すぎる」「霧の高さは下半身に浸かるぐらい」「立体的で、ちょこちょこあり、漂うように動く」）：
		//   霧溜まりは、地面から腰の高さまでの霧の塊が、所々にある形にした（前は決まった高さより下が全部霧で、低い所が霧の海になっていた）。
		//   塊の形は 2 つの模様で決め、それぞれ違う向き・速さで風に流す（漂いながら形が変わる）。塊の真ん中ほど高く、縁は低い（立体の山の形）
		uniform vec4 fog_bank;     // x 塊の上の面の一番高い所（地面から m）、y 濃さ（1 m あたり。0 で無し）、z 上の面のぼかしの厚み（m）、w 霧になる模様のしきい
		uniform vec4 fog_bank2;    // xy 大きい模様の流れ（uv）、zw 小さい模様の流れ（uv）
		uniform vec4 fog_bank3;    // x カメラの下の地面の高さ（m）、y カメラの所に霧が入れるか、z 遠くで平均した霧の量、w 水の上でしきいを下げる量
		uniform vec4 fog_bank4;    // 霧の塊のうねり（2026-12-27）：x 秒（6283.19 で一回り）、y 小さい模様を波で揺らす幅（m）、z 塊ごとに膨らむ・縮む強さ（0〜1）
		uniform vec4 fog_bankc;    // xyz 霧溜まり・雲の中の色（直線の色）、w 山の雲の中（0〜1。カメラが雲の塊の中にいる割合）
		uniform sampler2D fog_ground;  // 地面（水の上は水面）の高さの絵（world/fog-ground.js。r・g：16 bit の高さ、b：霧が入れるか、a：水の上か）
		uniform vec4 fog_gnd;      // x 高さの底（m）、y 高さの幅（m）、z 1 / 絵の一辺（m）
		vec4 fogGround(vec2 xz) {
			vec4 g = texture2D(fog_ground, xz * fog_gnd.z + 0.5);
			return vec4((g.r * 65280.0 + g.g * 255.0) * (1.0 / 65535.0) * fog_gnd.y + fog_gnd.x, g.b, g.a, 0.0);
		}
		// 所々の霧の塊の上の面の高さ（地面から m）と明るさ。len：区切りの長さ（長い区切りは模様をぼかし、平均の量へ寄せる＝遠くでちらつかない）
		//   塊の上の面は細かい模様ででこぼこにし、高く盛り上がった所ほど明るい（日の当たる頭と、陰の谷。立体に見える）
		vec2 fogPatchTop(vec2 xz, float len, float wet) {
			float lod = clamp(log2(len * 0.85 + 0.001), 0.0, 4.0);
			float nb = texture2DLod(fog_noise, xz * (1.0 / 150.0) + fog_bank2.xy, lod).b;
			// 小さい模様は、進む波で揺らして引く（塊の縁と上の面が、うねりながら転がるように動く）
			float tt = fog_bank4.x;
			vec2 xw = xz + fog_bank4.y * vec2(sin(xz.y * 0.21 + tt * 0.9), sin(xz.x * 0.19 - tt * 0.7));
			vec3 ns = texture2DLod(fog_noise, xw * (1.0 / 58.0) + fog_bank2.zw, lod).rgb;
			float f = clamp((len - 5.0) / 30.0, 0.0, 1.0);
			// 塊ごとに（大きい模様の値で時をずらして）膨らむ・縮む
			float br = sin(tt * 0.45 + nb * 25.0) * fog_bank4.z * (1.0 - f);
			float th = fog_bank.w - fog_bank3.w * wet - 0.045 * br;
			float hb = smoothstep(0.32, 0.68, ns.b);   // 細かい盛り上がり（0〜1）
			float m = mix(smoothstep(th, th + 0.22, nb * 0.72 + ns.r * 0.28 + (hb - 0.5) * 0.06), fog_bank3.z, f);
			return vec2(fog_bank.x * m * (1.0 + 0.22 * br) * mix(0.62 + 0.38 * hb, 0.81, f), mix(0.74 + 0.14 * m + 0.26 * hb, 0.94, f));
		}
		// 上の面から d m 下までの濃さを足した物（上の面から s m は薄い）
		float fogDP(float d, float s) { return d <= 0.0 ? 0.0 : (d < s ? d * d / (2.0 * s) : d - 0.5 * s); }
		// 端 p0 から dir へ t0〜t1 の区切り（地面からの高さは a0 + k t）が、霧の中を通る長さ（濃さを掛けた m）と、それに明るさを掛けた物。
		//   塊の縁（低い所）は薄い（縁がくっきりした板に見えないように）
		vec2 fogPiece(vec3 p0, vec3 dir, float a0, float k, float t0, float t1, float wet) {
			vec2 pt = fogPatchTop((p0 + dir * (0.5 * (t0 + t1))).xz, t1 - t0, wet);
			float s = fog_bank.z, dA = pt.x - (a0 + k * t0), dB = pt.x - (a0 + k * t1);
			float v = abs(dB - dA) < 0.01 ? (t1 - t0) * clamp(dA / s, 0.0, 1.0) : (t1 - t0) * (fogDP(dB, s) - fogDP(dA, s)) / (dB - dA);
			v *= 0.3 + 0.7 * clamp(pt.x / max(fog_bank.x, 0.01), 0.0, 1.0);
			return vec2(v, v * pt.y);
		}
		// 端 p0（地面からの高さ a0）から dir へ、霧の層（地面から fog_bank.x まで）の中を通る長さ。ext：層の中の線の長さ（返す）
		//   端のそば 6 m の地面で、線が地面から離れていく速さ k を測り、層を出る所までを 3 つに区切って、区切りごとに塊の高さを見る
		vec2 fogEnd(vec3 p0, float a0, vec3 dir, float far, float wet, out float ext) {
			float T = min(far, 6.0);
			vec3 pT = p0 + dir * T;
			float k = (pT.y - fogGround(pT.xz).x - a0) / max(T, 0.01);
			float e = min(min(k > 0.002 ? (fog_bank.x - a0) / k : far, far), 60.0);
			ext = e;
			return fogPiece(p0, dir, a0, k, 0.0, e * 0.25, wet) + fogPiece(p0, dir, a0, k, e * 0.25, e * 0.55, wet) + fogPiece(p0, dir, a0, k, e * 0.55, e, wet);
		}
		// カメラ（y0）から見る所（y1）までの線の上の、霧の濃さの平均（0〜1）。base：霧の底の高さ
		float heightFogK(float y0, float y1, float base) {
			float lo = max(min(y0, y1) - base, 0.0);
			float hi = max(max(y0, y1) - base, 0.0);
			float x = (hi - lo) * fog_height.y;
			float e0 = exp(-lo * fog_height.y);
			float k = x < 0.001 ? e0 : (e0 - exp(-hi * fog_height.y)) / x;
			return mix(1.0, fog_height.z + (1.0 - fog_height.z) * k, fog_height.w);
		}
	#endif
	vec3 addFogAt(vec3 color, vec3 posW, vec3 camW) {
		#if (FOG == EXP2)
			float depth = gl_FragCoord.z / gl_FragCoord.w;
			// 霧のむら：見る所の地面の上で霧の底が上下し（霧の塊が横たわる）、カメラとの間の濃さも揺れる。どちらも風で流れる
			float base = fog_height.x, dens = 1.0;
			if (fog_flow.z + fog_flow.w > 0.0) {
				float np = texture2D(fog_noise, posW.xz * (1.0 / 140.0) + fog_flow.xy).g;
				float nm = texture2D(fog_noise, mix(camW.xz, posW.xz, 0.5) * (1.0 / 90.0) + fog_flow.xy * 1.7).r;
				base += fog_flow.z * (np * 2.0 - 1.0);
				dens += fog_flow.w * (nm * 2.0 - 1.0);
			}
			float t = depth * fog_density * dens * heightFogK(camW.y, posW.y, base);
			vec3 c = mix(fog_color * dBlendModeFogFactor, color, clamp(exp(-t * t), 0.0, 1.0));
			// 霧溜まり（低い所に溜まる濃い霧）と山の雲の中：見る所までの線が霧の中を通る長さだけ、濃く隠す（指数。中は数 m 先も見えない）
			if (fog_bank.y + fog_bankc.w > 0.0) {
				float dist = length(posW - camW), tau = fog_bankc.w * 0.42 * dist, bright = 1.0;
				if (fog_bank.y > 0.0 && dist > 0.02) {
					// 見る所の端と、カメラの端（カメラが霧の中か、すぐ上にいる時だけ）。家の中（b が 0）は霧が無い。地面より深い所（洞窟の中を口から見る）は数えない
					vec3 dir = (camW - posW) / dist;
					vec4 g1 = fogGround(posW.xz);
					// 水の中の所（湖の底を水面越しに見る）は、水面の高さにある物として数える（前は深い所だけ霧が切れ、浅い所との境がくっきり見えた）
					float a1 = posW.y - g1.x, a0 = camW.y - fog_bank3.x, eT = 0.0, e0 = 0.0;
					if (g1.z > 0.5) a1 = max(a1, 0.0);
					vec2 L = vec2(0.0);
					if (a1 < fog_bank.x && a1 > -1.5 && g1.y > 0.01) L += fogEnd(posW, a1, dir, dist, g1.z, eT) * g1.y;
					if (a0 < fog_bank.x && fog_bank3.y > 0.01 && dist - eT > 0.02) L += fogEnd(camW, a0, -dir, dist - eT, 0.0, e0) * fog_bank3.y;
					float tb = fog_bank.y * L.x;
					tau += tb;
					bright = mix(1.0, L.x > 1e-4 ? L.y / L.x : 1.0, tb / max(tau, 1e-4));
				}
				c = mix(fog_bankc.xyz * bright * dBlendModeFogFactor, c, exp(-tau));
			}
			// 色の調子（2026-12-21。ダークファンタジー）：時刻ごとに鮮やかさを落とし、色を寄せる（森の中だけ。大廳と題の画面は霧の形が違うので変わらない）
			float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
			return mix(vec3(lum), c, fog_grade.x) * fog_grade.yzw;
		#else
			return addFog(color);
		#endif
	}
#endif
`;
const CALL = 'addFog(gl_FragColor.rgb)';

let uniform = null, flowU = null, gradeU = null, bankU = null, bankCU = null, bank2U = null, bank3U = null, bank4U = null, groundU = null, gndU = null;
const bank = new Float32Array(4), bankC = new Float32Array(4), bank2 = new Float32Array(4), bank3 = new Float32Array(4), bank4 = new Float32Array(4), gnd = new Float32Array([0, 1, 1 / 480, 0]);
let ground = null, noiseData = null;   // 地面の高さの絵（world/fog-ground.js）と、模様の JS の値（bot の目の計算）
const value = new Float32Array(4), flow = new Float32Array(4), grade = new Float32Array([1, 1, 1, 1]);
const params = { base: 0, invH: 0, haze: 1, on: 0, density: 0, amp: 0, vary: 0 };
const WIND = [0.0016, -0.0007];   // 霧のむらが流れる速さ（模様の uv / 秒。雲とは違う向き）

/**
 * エンジンの霧の部品を差し替える。材質の shader が作られる前（起動の最初）に 1 回だけ呼ぶ
 * @returns {boolean} 差し替えられたか
 */
export function installHeightFog(device) {
  const chunks = pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_GLSL);
  const end = chunks.get('endPS'), fog = chunks.get('fogPS');
  if (fog?.includes('addFogAt')) return true;   // もう差し替えてある
  if (!end?.includes(CALL) || !fog) { console.warn('高さの霧：エンジンの部品が変わったので、前の霧のまま'); return false; }
  chunks.set('fogPS', fog + HEIGHT_FOG_PS);
  chunks.set('endPS', end.replace(CALL, 'addFogAt(gl_FragColor.rgb, vPositionW, view_position)'));
  uniform = device.scope.resolve('fog_height');
  flowU = device.scope.resolve('fog_flow');
  gradeU = device.scope.resolve('fog_grade');
  gradeU.setValue(grade);
  bankU = device.scope.resolve('fog_bank'); bankCU = device.scope.resolve('fog_bankc');
  bank2U = device.scope.resolve('fog_bank2'); bank3U = device.scope.resolve('fog_bank3'); bank4U = device.scope.resolve('fog_bank4');
  bankU.setValue(bank); bankCU.setValue(bankC); bank2U.setValue(bank2); bank3U.setValue(bank3); bank4U.setValue(bank4);
  const sn = skyNoise(device);
  device.scope.resolve('fog_noise').setValue(sn.tex);
  noiseData = sn.data;
  // 地面の高さの絵は、森ができてから（render/fog-banks.js の setFogGround）。それまでは 1 点の仮の絵（霧溜まりの濃さも 0）
  groundU = device.scope.resolve('fog_ground'); gndU = device.scope.resolve('fog_gnd');
  const blank = new pc.Texture(device, { name: 'fog-ground-blank', width: 1, height: 1, format: pc.PIXELFORMAT_RGBA8, mipmaps: false });
  blank.lock().set(new Uint8Array([0, 0, 0, 0])); blank.unlock();
  groundU.setValue(blank); gndU.setValue(gnd);
  setHeightFog(null);
  return true;
}

/**
 * 霧の高さを決める（time-of-day.js が時刻ごとに呼ぶ）。null なら高さで変えない（前の霧）
 * @param {{ base: number, H: number, haze: number, amp?: number, vary?: number } | null} h base：霧の底（m）、H：濃さが e 分の 1 になる高さ（m）、haze：高くても残る靄（0〜1）、
 *   amp：霧の底が場所で上下する幅（m）、vary：濃さが場所で揺れる割合（霧のむら。2026-12-21）
 * @param {number} density 霧の濃さ（scene.fog.density と同じ値。fogVisibility が使う）
 */
export function setHeightFog(h, density = params.density) {
  params.density = density;
  if (h) { params.base = h.base; params.invH = 1 / Math.max(0.5, h.H); params.haze = h.haze; params.on = 1; params.amp = h.amp ?? 0; params.vary = h.vary ?? 0; }
  else { params.on = 0; params.amp = 0; params.vary = 0; }
  value[0] = params.base; value[1] = params.invH; value[2] = params.haze; value[3] = params.on;
  uniform?.setValue(value);
  flow[2] = params.amp; flow[3] = params.vary;
  flowU?.setValue(flow);
}

/**
 * 森の色の調子（2026-12-21）：sat 鮮やかさ（1 でそのまま）、tint 掛ける色。time-of-day.js が時刻ごとに呼ぶ。null で元のまま
 * @param {number[] | null} g [鮮やかさ, 赤, 緑, 青]
 */
export function setSceneGrade(g) {
  if (g) grade.set(g); else grade.set([1, 1, 1, 1]);
  gradeU?.setValue(grade);
}

/** 霧溜まりの地面の高さの絵（world/fog-ground.js の createFogGround）を使う */
export function setFogGround(g) {
  ground = g;
  gnd[0] = g.min; gnd[1] = g.range; gnd[2] = 1 / (2 * g.half);
  groundU?.setValue(g.tex); gndU?.setValue(gnd);
}

/**
 * 霧溜まり（腰の高さの所々の霧）と山の雲の中（render/fog-banks.js が毎フレーム呼ぶ）
 * @param {{ top: number, density: number, soft: number, th: number, flow: number[], camGround: number, camOpen: number, mean: number, wet: number,
 *   color: number[], cloud: number }} b top：塊の上の面の一番高い所（地面から m）、density：中の濃さ（1 m あたり。0 で無し）、soft：上の面のぼかし（m）、
 *   th：霧になる模様のしきい、flow：2 つの模様の流れ [大 u, 大 v, 小 u, 小 v]、camGround・camOpen：カメラの下の地面の高さと、霧が入れるか、
 *   mean：遠くで平均した量（0〜1）、wet：水の上でしきいを下げる量、color：色（直線の色）、cloud：山の雲の中（0〜1）
 */
export function setFogBank(b) {
  bank[0] = b.top; bank[1] = ground ? b.density : 0; bank[2] = Math.max(0.05, b.soft); bank[3] = b.th;
  bank2[0] = b.flow[0]; bank2[1] = b.flow[1]; bank2[2] = b.flow[2]; bank2[3] = b.flow[3];
  bank3[0] = b.camGround; bank3[1] = b.camOpen; bank3[2] = b.mean; bank3[3] = b.wet;
  bank4[0] = b.time || 0; bank4[1] = b.warp || 0; bank4[2] = b.breath || 0;
  bankC[0] = b.color[0]; bankC[1] = b.color[1]; bankC[2] = b.color[2]; bankC[3] = b.cloud;
  bankU?.setValue(bank); bank2U?.setValue(bank2); bank3U?.setValue(bank3); bank4U?.setValue(bank4); bankCU?.setValue(bankC);
}

// ---- shader と同じ計算（JS）：bot の目（game/senses.js）と、カメラが霧の中か（空の色）に使う ----
const NN = 256;
/** 模様を引く（shader の texture2D と同じく、四方がつながる・線形に混ぜる。ぼかしは無し） */
function noiseAt(ch, u, v) {
  const x = (((u % 1) + 1) % 1) * NN - 0.5, y = (((v % 1) + 1) % 1) * NN - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (i, j) => ch[(((j % NN) + NN) % NN) * NN + (((i % NN) + NN) % NN)];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 所々の霧の塊の上の面の高さ（地面から m）。shader の fogPatchTop と同じ */
export function bankPatchTop(x, z, len = 0, wet = 0) {
  if (!noiseData) return 0;
  const nb = noiseAt(noiseData[2], x / 150 + bank2[0], z / 150 + bank2[1]);
  const tt = bank4[0], xw = x + bank4[1] * Math.sin(z * 0.21 + tt * 0.9), zw = z + bank4[1] * Math.sin(x * 0.19 - tt * 0.7);
  const u = xw / 58 + bank2[2], v = zw / 58 + bank2[3], nr = noiseAt(noiseData[0], u, v), hb = sstep(0.32, 0.68, noiseAt(noiseData[2], u, v));
  const f = Math.min(1, Math.max(0, (len - 5) / 30)), br = Math.sin(tt * 0.45 + nb * 25) * bank4[2] * (1 - f);
  const th = bank[3] - bank3[3] * wet - 0.045 * br;
  const m0 = sstep(th, th + 0.22, nb * 0.72 + nr * 0.28 + (hb - 0.5) * 0.06), m = m0 + (bank3[2] - m0) * f;
  return bank[0] * m * (1 + 0.22 * br) * ((0.62 + 0.38 * hb) * (1 - f) + 0.81 * f);
}
const fogDP = (d, s) => (d <= 0 ? 0 : d < s ? (d * d) / (2 * s) : d - 0.5 * s);
function fogPiece(px, py, pz, dx, dy, dz, a0, k, t0, t1, wet) {
  const tm = 0.5 * (t0 + t1), top = bankPatchTop(px + dx * tm, pz + dz * tm, t1 - t0, wet), s = bank[2];
  const dA = top - (a0 + k * t0), dB = top - (a0 + k * t1);
  const v = Math.abs(dB - dA) < 0.01 ? (t1 - t0) * Math.min(1, Math.max(0, dA / s)) : ((t1 - t0) * (fogDP(dB, s) - fogDP(dA, s))) / (dB - dA);
  return v * (0.3 + 0.7 * Math.min(1, Math.max(0, top / Math.max(bank[0], 0.01))));
}
function fogEnd(px, py, pz, a0, dx, dy, dz, far, wet, out) {
  const T = Math.min(far, 6), k = (py + dy * T - ground.heightAt(px + dx * T, pz + dz * T) - a0) / Math.max(T, 0.01);
  const e = Math.min(Math.min(k > 0.002 ? (bank[0] - a0) / k : far, far), 60);
  out.e = e;
  return fogPiece(px, py, pz, dx, dy, dz, a0, k, 0, e * 0.25, wet) + fogPiece(px, py, pz, dx, dy, dz, a0, k, e * 0.25, e * 0.55, wet)
    + fogPiece(px, py, pz, dx, dy, dz, a0, k, e * 0.55, e, wet);
}
const _o = { e: 0 };

/**
 * 霧溜まりを通して、2 つの所の間が何割見えるか（0〜1。shader と同じ計算）。bot の目に使う（目 → 体の点）。
 * 山の雲の中（bankC[3]）は、この iPad のカメラのまわりのことなので入れない（ほかの所の bot まで見えなくなるため）
 */
export function bankVisibility(x0, y0, z0, x1, y1, z1) {
  if (bank[1] <= 0 || !ground) return 1;
  const dist = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  if (dist < 0.02) return 1;
  const dx = (x0 - x1) / dist, dy = (y0 - y1) / dist, dz = (z0 - z1) / dist;
  let L = 0, eT = 0;
  // 見る所（体の点）の端
  const g1 = ground.heightAt(x1, z1), open1 = ground.openAt(x1, z1), wet1 = ground.wetAt(x1, z1), a1 = wet1 > 0.5 ? Math.max(0, y1 - g1) : y1 - g1;
  if (a1 < bank[0] && a1 > -1.5 && open1 > 0.01) { L += fogEnd(x1, y1, z1, a1, dx, dy, dz, dist, wet1, _o) * open1; eT = _o.e; }
  // 目の端（目が霧の中か、すぐ上にある時）
  const a0 = y0 - ground.heightAt(x0, z0), open0 = ground.openAt(x0, z0);
  if (a0 < bank[0] && open0 > 0.01 && dist - eT > 0.02) L += fogEnd(x0, y0, z0, a0, -dx, -dy, -dz, dist - eT, 0, _o) * open0;
  return Math.exp(-bank[1] * L);
}

/** カメラ（x, y, z）の上にある霧溜まりの厚み（m。空の色に使う。カメラが霧の塊の中にいる時だけ 0 より大きい） */
export function bankAbove(x, y, z) {
  if (bank[1] <= 0 || !ground) return 0;
  const g = ground.heightAt(x, z), top = bankPatchTop(x, z, 0, ground.wetAt(x, z)) * ground.openAt(x, z);
  return Math.max(0, g + top - y);
}

/** 毎フレーム：霧のむらを風で流す */
export function updateHeightFog(dt) {
  flow[0] = (flow[0] + WIND[0] * dt) % 1;
  flow[1] = (flow[1] + WIND[1] * dt) % 1;
  flowU?.setValue(flow);
}

/** shader と同じ計算：高さ y0 と y1 の間の、霧の濃さの平均（0〜1） */
export function heightFogK(y0, y1, base = params.base) {
  if (!params.on) return 1;
  const lo = Math.max(Math.min(y0, y1) - base, 0), hi = Math.max(Math.max(y0, y1) - base, 0);
  const x = (hi - lo) * params.invH, e0 = Math.exp(-lo * params.invH);
  const k = x < 0.001 ? e0 : (e0 - Math.exp(-hi * params.invH)) / x;
  return params.haze + (1 - params.haze) * k;
}

/**
 * 高さ y0 のカメラから、dist m 先・高さ y1 の所が、霧を通して何割見えるか（0〜1。shader と同じ計算）。
 * 遠くの木を描くかどうかを決めるのに使う（world/trees.js）
 */
export function fogVisibility(dist, y0, y1) {
  // 霧のむらで一番薄い所（底が下がり、濃さが減った所）で見る（遠くの木を描かずに、薄い霧の所で穴があかないように）
  const t = dist * params.density * (1 - params.vary) * heightFogK(y0, y1, params.base - params.amp);
  return Math.exp(-t * t);
}
