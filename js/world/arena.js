// 訓練場（2026-12-12。利用者の指示「訓練場は通常のマップではなくただの訓練場です」）：森の代わりに作る、平らな丸い場。
//   土の床（内側は踏み固めた明るい土）・石の壁の輪・床の距離の輪（3・6・10・15 m。間合を測る目安）だけ。
//   森の部品（地形・川・村・洞窟）を使うほかの仕組みのために、同じ形の「何も無い」物を返す（川は無い・洞窟は無い・家は無い）。
//   描画命令：床 1・距離の輪 1・壁 1・壁の笠石 1（4 つ）
import * as pc from 'playcanvas';
import { createMesh, createVertexColorMaterial, sceneBudget } from '../core/mesh-utils.js';
import { loadTextureSet } from './materials.js';
import { TRAINING } from '../game/data.js';

const TAU = Math.PI * 2;

/** 洞窟の無い場の、洞窟の問い合わせ（world/cave-plan.js と同じ名前。どれも「無い」と答える） */
const NO_CAVE = {
  inside: () => 0, skyLight: () => 0, patchAt: () => null, voidAt: () => false, at: () => null, inShaft: () => false,
  inCryptShaft: () => false, crypt: { top: null }, mouthRocks: () => [], skyRocks: () => [], area: () => 0, holeAt: () => false,
  nameAt: () => null, skyArea: () => 0, entrances: [], names: [], sky: null,
};

/** 床：中心から外へ広がる円（内側の明るい土 → 壁の外の暗い土 → 遠くは霧に沈む）。頂点色で明るさを変える */
function floorGeo(R) {
  const rings = [0, 2, 5, 9, 13, 17, R.wall - 0.4, R.wall + 1, R.wall + 4, 32, 50, 80, 130];
  const seg = 96, positions = [], uvs = [], colors = [], indices = [];
  for (const r of rings) {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r;
      positions.push(x, 0, z);
      uvs.push(x / 2.4, z / 2.4);
      // 内側は踏み固めた明るい土、壁の外は暗く（草の混じる土）
      const inner = r <= R.wall - 0.3;
      const k = inner ? 1.12 - r * 0.004 : r <= R.wall + 1.5 ? 0.62 : 0.78;
      const t = inner ? [1.0, 0.93, 0.8] : [0.78, 0.8, 0.66];
      colors.push(t[0] * k, t[1] * k, t[2] * k, 1);
    }
  }
  const row = seg + 1;
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      indices.push(a, b, c, b, d, c);   // 上から見て左回り（表が上）
    }
  }
  return { positions, uvs, colors, indices, normals: positions.map((_, i) => (i % 3 === 1 ? 1 : 0)) };
}

/** 床の距離の輪（細い白い線）と、真ん中の十字 */
function ringsGeo(list, w = 0.07) {
  const positions = [], colors = [], indices = [];
  const quad = (p0, p1, p2, p3, c) => {
    const base = positions.length / 3;
    for (const p of [p0, p1, p2, p3]) { positions.push(p[0], 0.012, p[1]); colors.push(c, c, c * 0.95, 1); }
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  };
  for (const r of list) {
    const seg = Math.max(48, Math.round(r * 10));
    const c = r === list[list.length - 1] ? 0.86 : 0.8;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * TAU, a1 = ((i + 1) / seg) * TAU;
      quad([Math.cos(a0) * (r - w), Math.sin(a0) * (r - w)], [Math.cos(a0) * (r + w), Math.sin(a0) * (r + w)],
        [Math.cos(a1) * (r - w), Math.sin(a1) * (r - w)], [Math.cos(a1) * (r + w), Math.sin(a1) * (r + w)], c);
    }
  }
  for (const [dx, dz] of [[1, 0], [0, 1]]) {   // 真ん中の十字（1 m）
    const nx = -dz * w, nz = dx * w;
    quad([-dx * 0.5 + nx, -dz * 0.5 + nz], [-dx * 0.5 - nx, -dz * 0.5 - nz], [dx * 0.5 + nx, dz * 0.5 + nz], [dx * 0.5 - nx, dz * 0.5 - nz], 0.86);
  }
  return { positions, colors, indices, normals: positions.map((_, i) => (i % 3 === 1 ? 1 : 0)) };
}

/** 壁の輪：内側と外側の面・上の面（笠石は別）。石の質感を、高さ・長さで貼る */
function wallGeo(r0, r1, h, seg, y0 = 0) {
  const positions = [], uvs = [], colors = [], indices = [];
  const face = (pts, uv, shade) => {
    const base = positions.length / 3;
    pts.forEach((p, i) => { positions.push(...p); uvs.push(...uv[i]); colors.push(shade, shade, shade, 1); });
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);   // 表が外（内側の面は中心、外側の面は外、上の面は上）
  };
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * TAU, a1 = ((i + 1) / seg) * TAU;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const L = (r0 * TAU) / seg / 2.0, Lo = (r1 * TAU) / seg / 2.0, u0 = i * L, uo = i * Lo;
    const shade = 0.86 + 0.14 * Math.sin(i * 2.7) * Math.sin(i * 1.3);   // 石の積み方の明るさのむら
    // 内側（中心を向く面）
    face([[c0 * r0, y0, s0 * r0], [c0 * r0, y0 + h, s0 * r0], [c1 * r0, y0 + h, s1 * r0], [c1 * r0, y0, s1 * r0]],
      [[u0, 0], [u0, h / 2], [u0 + L, h / 2], [u0 + L, 0]], shade);
    // 外側
    face([[c1 * r1, y0, s1 * r1], [c1 * r1, y0 + h, s1 * r1], [c0 * r1, y0 + h, s0 * r1], [c0 * r1, y0, s0 * r1]],
      [[uo + Lo, 0], [uo + Lo, h / 2], [uo, h / 2], [uo, 0]], shade * 0.92);
    // 上
    face([[c0 * r0, y0 + h, s0 * r0], [c0 * r1, y0 + h, s0 * r1], [c1 * r1, y0 + h, s1 * r1], [c1 * r0, y0 + h, s1 * r0]],
      [[u0, 0], [u0, (r1 - r0) / 2], [u0 + L, (r1 - r0) / 2], [u0 + L, 0]], shade * 0.8);
  }
  return { positions, uvs, colors, indices };
}

/**
 * @param {pc.Application} app
 * @param {object} config js/config.js
 * @param {object} tex 地面・岩の質感（world/materials.js の loadTextureSets）
 * @returns 森の部品と同じ名前の物（main.js が使う）と、壁を当たり判定・視線に足す register
 */
export function createArenaWorld(app, config, tex) {
  const device = app.graphicsDevice;
  const R = { inner: TRAINING.radius, wall: TRAINING.wall };
  const root = new pc.Entity('arena');
  app.root.addChild(root);
  const add = (name, geo, mat, { cast = true, receive = true } = {}) => {
    const e = new pc.Entity(name);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(createMesh(device, geo), mat)], castShadows: cast, receiveShadows: receive });
    root.addChild(e);
    sceneBudget.triangles += geo.indices.length / 3;
    return e;
  };
  // 床（地面の質感。森と同じ土）
  const floorMat = createVertexColorMaterial({ roughness: 0.95, textures: tex.ground || null, normalStrength: 0.6 });
  add('arena-floor', floorGeo(R), floorMat, { cast: false });
  // 距離の輪（石灰で引いた線）
  const lineMat = createVertexColorMaterial({ roughness: 1 });
  lineMat.depthBias = -1; lineMat.slopeDepthBias = -1; lineMat.update();
  add('arena-rings', ringsGeo(TRAINING.rings), lineMat, { cast: false });
  // 石の壁（高さ 1.6 m・厚さ 0.8 m）と、上に少し張り出した笠石。石の質感は裏で読み、届くまでは色だけ
  const wallMat = createVertexColorMaterial({ roughness: 0.9 });
  const capMat = createVertexColorMaterial({ roughness: 0.85 });
  const H = 1.6, T = 0.8;
  add('arena-wall', wallGeo(R.wall, R.wall + T, H, 96), wallMat);
  add('arena-cap', wallGeo(R.wall - 0.08, R.wall + T + 0.08, 0.16, 96, H), capMat);
  for (const m of [wallMat, capMat]) { m.diffuse = new pc.Color(0.72, 0.68, 0.62); m.update(); }
  loadTextureSet(device, 'medieval_blocks_03', config.quality).then((t) => {
    if (!t) return;
    for (const m of [wallMat, capMat]) {
      m.diffuseMap = t.diffuse; m.normalMap = t.normal; m.aoMap = t.arm; m.aoMapChannel = 'r';
      m.glossMap = t.arm; m.glossMapChannel = 'g'; m.glossInvert = true; m.gloss = 1; m.diffuse = new pc.Color(1, 1, 1);
      m.update();
    }
  });

  const flat = () => 0;
  return {
    root,
    /** 地形（world/landform.js の代わり）：平ら・川も洞窟も無い */
    land: { heightAt: flat, cave: NO_CAVE, wet: flat, waterLevel: -100, river: { widthAt: flat }, nearest: () => null, rocky: flat },
    /** 地面（world/terrain.js の代わり） */
    terrain: {
      entity: root, heightAt: flat, normalAt: () => [0, 1, 0], waterAt: () => null, riverAt: () => null, land: null,
      material: floorMat, colorAt: () => [0.9, 0.84, 0.72], uvTile: 2.4, analyticAt: flat, setGroundTextures() {},
    },
    water: { update() {}, pondMaterial: null, fall: null, falls: [] },
    village: { footprints: [], insideHouse: () => false, hides: [], covers: [], furniture: null, houses: [], materials: null, doors: null,
      landmarks: null, roadside: null, interior: null, items: null },
    cave: { update() {}, footprints: [] },
    /** 壁を視線をさえぎる物に足す（三人称のカメラが壁の外へ出ない・太陽が壁に隠れる）。動ける円は試合の areaRadius（TRAINING.radius） */
    register({ sight }) {
      const n = 48;
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * TAU, r = R.wall + T / 2;
        sight.addYawBox(Math.cos(a) * r, 0, Math.sin(a) * r, ((R.wall + T) * TAU) / n + 0.1, T, H + 0.16, (-a * 180) / Math.PI + 90);
      }
    },
  };
}
