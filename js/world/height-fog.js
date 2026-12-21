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

let uniform = null, flowU = null, gradeU = null;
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
  device.scope.resolve('fog_noise').setValue(skyNoise(device).tex);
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
