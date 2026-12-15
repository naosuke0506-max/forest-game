// 致命攻撃・背刺のカメラの間だけ、カメラと 2 人の間の木の葉を描かない（2026-12-15）。
//   受ける人が茂みの中・すぐ横にいると、どの向きから映しても葉で 2 人が隠れた（教練「紅炬」の楯の案山子）。
//   木の葉の質感の色を決める所（エンジンの diffusePS）で、カメラから 2 人（と真ん中）の胸へ向かう細い円すい
//   （カメラの所で半径 0.6 m、人の所で 1.0 m）の中の点を描かない。人より向こうの葉は残す。縁は少しばらつかせてなじませる。
//   影は変えない（影を描く時はこの処理を通らない）。値は全部の葉で共通（風と同じく、描画装置の scope に入れる）。
//   嵐の大矢の壁の穴（world/arrow-holes.js）・壊れた家具（render/wood-fx.js）と同じやり方
import * as pc from 'playcanvas';

const MAX_TO = 3;

const LEAF_CLEAR_PS = /* glsl */ `
uniform vec3 material_diffuse;
uniform vec4 uSeeCam;
uniform vec4 uSeeTo[${MAX_TO}];
float seeHash(vec3 p) {
	return fract(sin(dot(floor(p * 14.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}
void seeClip() {
	if (uSeeCam.w < 0.5) return;
	vec3 c = uSeeCam.xyz;
	float n = 0.8 + 0.2 * seeHash(vPositionW);
	for (int i = 0; i < ${MAX_TO}; i++) {
		vec4 t = uSeeTo[i];
		if (t.w <= 0.0) continue;
		vec3 d = t.xyz - c;
		float u = dot(vPositionW - c, d) / max(dot(d, d), 0.0001);
		if (u < 0.0 || u > 1.0) continue;
		float r = mix(0.6, t.w, u);
		if (distance(vPositionW, c + d * u) < r * n) discard;
	}
}
void getAlbedo() {
	seeClip();
	dAlbedo = material_diffuse.rgb;
	#ifdef STD_DIFFUSE_TEXTURE
		dAlbedo *= {STD_DIFFUSE_TEXTURE_DECODE}(texture2DBias({STD_DIFFUSE_TEXTURE_NAME}, {STD_DIFFUSE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSE_TEXTURE_CHANNEL};
	#endif
	#ifdef STD_DIFFUSE_VERTEX
		dAlbedo *= saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL});
	#endif
}
`;

/** 木の葉の質感に、描かない処理を付ける（world/trees.js が質感を作る時に 1 度） */
export function applyLeafClear(material) {
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('diffusePS', LEAF_CLEAR_PS);
  material.update();
}

/**
 * 値を入れる口。はじめは「描かない所なし」にしておく（値が無いまま描かないように）
 * @param {pc.GraphicsDevice} device
 */
export function createLeafClear(device) {
  const uCam = device.scope.resolve('uSeeCam');
  const uTo = device.scope.resolve('uSeeTo[0]');
  const cam = new Float32Array(4), to = new Float32Array(MAX_TO * 4);
  uCam.setValue(cam); uTo.setValue(to);
  let on = false;
  return {
    /**
     * 描かない所を決める（毎フレーム）。p：カメラの所 [x, y, z]、points：[[x, y, z, 人の所の半径], ...]（MAX_TO まで）
     */
    set(p, points) {
      cam.set([p[0], p[1], p[2], 1]);
      to.fill(0);
      points.slice(0, MAX_TO).forEach((q, i) => to.set(q, i * 4));
      uCam.setValue(cam); uTo.setValue(to);
      on = true;
    },
    off() {
      if (!on) return;
      cam[3] = 0;
      uCam.setValue(cam);
      on = false;
    },
  };
}
