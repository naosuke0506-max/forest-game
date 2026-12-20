// 地面の質感を 3 枚混ぜる：土（今までの forrest_ground_01）・草地（aerial_grass_rock）・落ち葉と苔（forest_leaves_02）。
// 混ぜる割合は、地面の頂点色のアルファ（a）に入れておく：
//   a = 0.5 → 土だけ、a = 1 → 草地だけ、a = 0 → 落ち葉と苔だけ（草地と落ち葉は同じ所では混ぜない）
// エンジンの「色を決める部分」（diffusePS の getAlbedo）を差し替える。頂点色の RGB は今までどおり色味の調整（掛け算）
// 草地と落ち葉の画像は起動の後に裏で読む。届くまでは土の画像で代わりにする（見た目は今までと同じ）
// 急な斜面（崖）は、岩（mossy_rock）を横から貼る（2026-12-19。上から貼った土の画像が、崖では縦に伸びて平らな壁に見えたため）。
//   面の向き（dVertexNormalW）で、東西を向く面は zy、南北を向く面は xy に貼って混ぜる。傾きが 0.75 くらいから混ざり始め、1.3 で岩だけ。
//   遠く（50〜140 m 先から）は 5 倍の大きさの岩も混ぜて、繰り返しの横縞を消す（2026-12-20）
import * as pc from 'playcanvas';

const GROUND_DIFFUSE_PS = /* glsl */ `
uniform vec3 material_diffuse;
uniform sampler2D texture_grassMap;
uniform sampler2D texture_litterMap;
uniform vec2 uGroundScale;   // 土の UV に掛ける倍率（x：草地、y：落ち葉）
uniform sampler2D texture_rockMap;
uniform vec4 uRock;          // x：1 / 岩の画像 1 枚の大きさ（m）、y：岩を使うか（0 か 1）、zw：使わない
void getAlbedo() {
	dAlbedo = material_diffuse.rgb;
	#ifdef STD_DIFFUSE_TEXTURE
		vec2 uv = {STD_DIFFUSE_TEXTURE_UV};
		vec3 soil = {STD_DIFFUSE_TEXTURE_DECODE}(texture2DBias({STD_DIFFUSE_TEXTURE_NAME}, uv, {STD_TEXTURE_BIAS})).rgb;
		vec3 grass = texture2DBias(texture_grassMap, uv * uGroundScale.x, {STD_TEXTURE_BIAS}).rgb;
		vec3 litter = texture2DBias(texture_litterMap, uv * uGroundScale.y, {STD_TEXTURE_BIAS}).rgb;
		float w = vVertexColor.a * 2.0 - 1.0;
		vec3 albedo = mix(soil, grass, clamp(w, 0.0, 1.0));
		albedo = mix(albedo, litter, clamp(-w, 0.0, 1.0));
		// 崖：横から岩を貼る（面の上向きの成分 ny が 0.8 → 0.6 で混ざる。smoothstep の 2 つの端は小さい方を先に書く＝逆だと 0 になる GPU がある）
		float ny = abs(dVertexNormalW.y);
		float rk = (1.0 - smoothstep(0.6, 0.8, ny)) * uRock.y;
		if (rk > 0.0) {
			vec2 side = abs(dVertexNormalW.xz);
			side /= side.x + side.y + 1e-4;
			vec3 rx = texture2DBias(texture_rockMap, vPositionW.zy * uRock.x, {STD_TEXTURE_BIAS}).rgb;
			vec3 rz = texture2DBias(texture_rockMap, vPositionW.xy * uRock.x, {STD_TEXTURE_BIAS}).rgb;
			vec3 rock = rx * side.x + rz * side.y;
			// 遠くの崖（2026-12-20。霧が薄くなって外の崖が遠くから見えるようになった）：同じ模様の繰り返しが横縞に見えるので、
			// 50〜140 m 先から、5 倍の大きさで貼った岩を混ぜる
			float rFar = smoothstep(50.0, 140.0, length(vPositionW - view_position));
			if (rFar > 0.0) {
				vec3 qx = texture2DBias(texture_rockMap, vPositionW.zy * uRock.x * 0.21 + 0.37, {STD_TEXTURE_BIAS}).rgb;
				vec3 qz = texture2DBias(texture_rockMap, vPositionW.xy * uRock.x * 0.21 + 0.61, {STD_TEXTURE_BIAS}).rgb;
				rock = mix(rock, qx * side.x + qz * side.y, rFar * 0.65);
			}
			albedo = mix(albedo, rock * 1.15, rk);
		}
		dAlbedo *= albedo;
	#endif
	#ifdef STD_DIFFUSE_VERTEX
		dAlbedo *= saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL});
	#endif
}
`;

/**
 * @param {pc.StandardMaterial} material 地面のマテリアル（diffuseMap に土の画像、diffuseVertexColor が有効）
 * @param {number} soilTile 土の画像 1 枚の大きさ（m）
 * @returns {{ setTextures(grass: pc.Texture|null, litter: pc.Texture|null): void }}
 */
export function applyGroundBlend(material, soilTile, { grassTile = 10, litterTile = 3 } = {}) {
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('diffusePS', GROUND_DIFFUSE_PS);
  material.setParameter('uGroundScale', [soilTile / grassTile, soilTile / litterTile]);
  // 届くまでは土の画像で代わりにする
  material.setParameter('texture_grassMap', material.diffuseMap);
  material.setParameter('texture_litterMap', material.diffuseMap);
  material.setParameter('texture_rockMap', material.diffuseMap);
  material.setParameter('uRock', [1, 0, 0, 0]);
  material.update();
  return {
    setTextures(grass, litter) {
      if (grass) material.setParameter('texture_grassMap', grass);
      if (litter) material.setParameter('texture_litterMap', litter);
    },
    /** 崖に貼る岩の画像（rockTile：画像 1 枚の大きさ m） */
    setRock(rock, rockTile) {
      if (!rock) return;
      material.setParameter('texture_rockMap', rock);
      material.setParameter('uRock', [1 / rockTile, 1, 0, 0]);
    },
  };
}
