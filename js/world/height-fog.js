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

// 霧の部品（fogPS）の後ろに足す。fragment shader だけ
const HEIGHT_FOG_PS = `
#ifndef VERTEXSHADER
	#if (FOG == EXP2)
		uniform vec4 fog_height;   // x：霧の底の高さ（m）、y：1 / H、z：高くても残る靄の割合、w：使うか（0 か 1）
		// カメラ（y0）から見る所（y1）までの線の上の、霧の濃さの平均（0〜1）
		float heightFogK(float y0, float y1) {
			float lo = max(min(y0, y1) - fog_height.x, 0.0);
			float hi = max(max(y0, y1) - fog_height.x, 0.0);
			float x = (hi - lo) * fog_height.y;
			float e0 = exp(-lo * fog_height.y);
			float k = x < 0.001 ? e0 : (e0 - exp(-hi * fog_height.y)) / x;
			return mix(1.0, fog_height.z + (1.0 - fog_height.z) * k, fog_height.w);
		}
	#endif
	vec3 addFogAt(vec3 color, vec3 posW, vec3 camW) {
		#if (FOG == EXP2)
			float depth = gl_FragCoord.z / gl_FragCoord.w;
			float t = depth * fog_density * heightFogK(camW.y, posW.y);
			return mix(fog_color * dBlendModeFogFactor, color, clamp(exp(-t * t), 0.0, 1.0));
		#else
			return addFog(color);
		#endif
	}
#endif
`;
const CALL = 'addFog(gl_FragColor.rgb)';

let uniform = null;
const value = new Float32Array(4);
const params = { base: 0, invH: 0, haze: 1, on: 0, density: 0 };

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
  setHeightFog(null);
  return true;
}

/**
 * 霧の高さを決める（time-of-day.js が時刻ごとに呼ぶ）。null なら高さで変えない（前の霧）
 * @param {{ base: number, H: number, haze: number } | null} h base：霧の底（m）、H：濃さが e 分の 1 になる高さ（m）、haze：高くても残る靄（0〜1）
 * @param {number} density 霧の濃さ（scene.fog.density と同じ値。fogVisibility が使う）
 */
export function setHeightFog(h, density = params.density) {
  params.density = density;
  if (h) { params.base = h.base; params.invH = 1 / Math.max(0.5, h.H); params.haze = h.haze; params.on = 1; }
  else params.on = 0;
  value[0] = params.base; value[1] = params.invH; value[2] = params.haze; value[3] = params.on;
  uniform?.setValue(value);
}

/** shader と同じ計算：高さ y0 と y1 の間の、霧の濃さの平均（0〜1） */
export function heightFogK(y0, y1) {
  if (!params.on) return 1;
  const lo = Math.max(Math.min(y0, y1) - params.base, 0), hi = Math.max(Math.max(y0, y1) - params.base, 0);
  const x = (hi - lo) * params.invH, e0 = Math.exp(-lo * params.invH);
  const k = x < 0.001 ? e0 : (e0 - Math.exp(-hi * params.invH)) / x;
  return params.haze + (1 - params.haze) * k;
}

/**
 * 高さ y0 のカメラから、dist m 先・高さ y1 の所が、霧を通して何割見えるか（0〜1。shader と同じ計算）。
 * 遠くの木を描くかどうかを決めるのに使う（world/trees.js）
 */
export function fogVisibility(dist, y0, y1) {
  const t = dist * params.density * heightFogK(y0, y1);
  return Math.exp(-t * t);
}
