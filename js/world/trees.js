// 木：Tripo AI で作った 3D モデル（tools/process_trees.mjs でゲーム用に軽くしたもの）を並べる。
//
// 1 種類につき「近く用（lod0）」と「遠く用（lod1）」の 2 つの形を持ち、
// プレイヤーとの距離で、どの木をどちらで描くかを少しずつ入れ替える（LOD）。
// どちらも「インスタンシング」で、種類ごとに 1 回の描画命令で全部の木を描く。
//
// 起動を速くするため、最初は遠く用と色の画像だけを読み込み、近く用は遊び始めてから裏で読み込む。
// 近く用が届くまでは、近くの木も遠く用で描く。
// ※ ファイル名を変えたら、index.html の <link rel="preload"> も直す
import * as pc from 'playcanvas';
import { createRandom } from '../core/random.js';
import { sceneBudget } from '../core/mesh-utils.js';
import { applyWind } from './wind.js';
import { applyLeafClear, createLeafClear } from '../render/leaf-clear.js';
import { WOOD } from '../game/data.js';
import { fogVisibility } from './height-fog.js';

// 木の模型：Blender（Sapling Tree Gen）で作ったもの。tools/trees_blender/ で作り直せる。
// 各模型は「樹皮（bark）」と「葉（leaves）」の 2 つの部分を持ち、それぞれ別の画像を貼る
// （前の Tripo AI の木は assets/trees/ に残してある）
const ROOT = './assets/trees_blender';
export const TREE_TYPES = ['fir', 'red_pine', 'broadleaf', 'birch', 'dead', 'sapling', 'bush'];
// 小さな木（若木・低い木）：踏み分けて通れ、太陽もさえぎらない。描く遠さも短い
const SMALL = { sapling: 60, bush: 60 };

/** 模型を読み込み、部分ごとの形（材質の名前 → 形）にする */
function loadContainer(app, url) {
  return new Promise((resolve, reject) => {
    const asset = new pc.Asset(url, 'container', { url });
    asset.once('load', () => {
      const e = asset.resource.instantiateRenderEntity();
      const parts = {};
      for (const r of e.findComponents('render')) for (const mi of r.meshInstances) parts[mi.material.name] = mi.mesh;
      e.destroy();
      resolve(parts);
    });
    asset.once('error', (err) => reject(new Error(`模型を読み込めません: ${url}（${err}）`)));
    app.assets.add(asset);
    app.assets.load(asset);
  });
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`画像を読み込めません: ${url}`));
    img.src = url;
  });
}

/**
 * 遠く用の形と色の画像を読み込む（近く用は startLoadingNear() で後から）。
 * 失敗したら null を返す（そのときは今までの仮の木で続ける）
 */
export async function loadTreeModels(app, quality) {
  try {
    const meta = await (await fetch(`${ROOT}/trees.json`)).json();
    // 画像：樹皮（繰り返して貼る）と葉の房（透明あり）。同じ画像は 1 回だけ読む
    const textures = {};
    const textureOf = (file, repeat) => (textures[file] ||= loadImage(`${ROOT}/${file}`).then((img) => {
      const tex = new pc.Texture(app.graphicsDevice, {
        name: file, width: img.width, height: img.height,
        format: pc.PIXELFORMAT_RGBA8, srgb: true, mipmaps: true,
        minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
        addressU: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
        addressV: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
        anisotropy: quality.anisotropy,
      });
      tex.setSource(img);
      return tex;
    }));
    const types = {};
    // 遠くの木の板（2026-12-20。tools/trees_blender/make_impostors.py → pack_impostors.py）。読めなくても木は描ける（遠くの木が無いだけ）
    const impostors = Promise.all([
      fetch(`${ROOT}/impostors.json`).then((r) => r.json()),
      textureOf('impostors.webp', false),
    ]).then(([layout, texture]) => ({ layout, texture })).catch((err) => { console.warn('遠くの木の板:', err); return null; });
    await Promise.all(TREE_TYPES.map(async (name) => {
      const m = meta[name];
      const [lod1, bark, leaves] = await Promise.all([
        loadContainer(app, `${ROOT}/${name}_lod1.glb`),
        textureOf(`bark_${m.bark}.webp`, true),
        m.leafAtlas ? textureOf(`leaves_${m.leafAtlas}.webp`, false) : null,
      ]);
      types[name] = { meta: m, lod1, lod0: null, textures: { bark, leaves } };
    }));
    return { types, impostors: await impostors };
  } catch (err) {
    console.warn(err);
    window.__showError?.(`木の模型を読み込めませんでした。仮の木で続けます。\n  ${err.message}`);
    return null;
  }
}

/** 近く用の形を裏で読み込み、届いた種類から順に onLoaded(name) を呼ぶ */
export function startLoadingNear(app, models, onLoaded) {
  for (const name of TREE_TYPES) {
    loadContainer(app, `${ROOT}/${name}_lod0.glb`)
      .then((parts) => { models.types[name].lod0 = parts; onLoaded(name); })
      .catch((err) => console.warn(err)); // 近く用が無くても遠く用で描けるので、知らせは出さない
  }
}

// 風での揺れ方：bend＝てっぺんの揺れ幅（高さに対する割合）、flutter＝葉のそよぎ（m）
const WIND = {
  fir:       { bend: 0.040, flutter: 0.10 },
  red_pine:  { bend: 0.038, flutter: 0.10 },
  broadleaf: { bend: 0.050, flutter: 0.15 },
  birch:     { bend: 0.060, flutter: 0.15 },
  dead:      { bend: 0.015, flutter: 0.01 },
  sapling:   { bend: 0.080, flutter: 0.06 },
  bush:      { bend: 0.06, flutter: 0.1 },
};

// 遠くの木の板（2026-12-20）：霧を通して見える割合がこれより少ない木は描かない／板の絵の明るさに掛ける値（近くの木の明るさに合わせる）
const BOARD_MIN = 0.015;
const BOARD_SHADE = 0.85;

// 葉の色に掛ける色（葉の房の画像は明るい黄緑なので、種類ごとに落ち着いた色にする）
const LEAF_TINT = {
  fir: [0.62, 0.78, 0.6], red_pine: [0.7, 0.82, 0.62], sapling: [0.66, 0.82, 0.62],
  broadleaf: [0.66, 0.78, 0.5], birch: [0.78, 0.9, 0.55], dead: [1, 1, 1], bush: [0.8, 0.88, 0.45],
};

/** 樹皮（不透明。画像を繰り返して貼る）と葉（透明な所を切り抜く。両面）の材質 */
function createTreeMaterials(t, name, antialias) {
  const wind = { height: t.meta.height, ...WIND[name] };
  const bark = new pc.StandardMaterial();
  bark.diffuseMap = t.textures.bark;
  bark.useMetalness = true;
  bark.metalness = 0;
  bark.gloss = 0.15;
  applyWind(bark, wind);
  let leaves = null;
  if (t.textures.leaves) {
    leaves = new pc.StandardMaterial();
    leaves.diffuseMap = t.textures.leaves;
    leaves.diffuse = new pc.Color(...LEAF_TINT[name]);
    leaves.opacityMap = t.textures.leaves;
    leaves.opacityMapChannel = 'a';
    leaves.alphaTest = 0.45;
    leaves.alphaToCoverage = !!antialias;   // 縁をなめらかに（画面のなめらか処理があるときだけ効く）
    leaves.useMetalness = true;
    leaves.metalness = 0;
    leaves.gloss = 0.25;
    leaves.cull = pc.CULLFACE_NONE;   // 葉は薄い板なので両面を描く
    leaves.twoSidedLighting = true;   // 裏面も正しい向きで光を受ける
    applyWind(leaves, wind);
    applyLeafClear(leaves);   // 致命攻撃のカメラの間だけ、カメラと 2 人の間の葉を描かない（render/leaf-clear.js。ふだんは何もしない）
  }
  return { bark, leaves };
}

/**
 * 木を置いて描く。毎フレーム update(カメラの位置) を呼ぶと、距離で近く用・遠く用を入れ替える
 */
export function createModelTrees(app, config, seed, terrain, obstacles, models, zones = null) {
  const w = config.world;
  const rnd = createRandom(seed + 1000);
  const device = app.graphicsDevice;
  const lodDistance = config.quality.treeLodDistance;
  createLeafClear(device);   // 葉を描かない所の値を、はじめに「なし」で入れておく（render/leaf-clear.js）

  // 根元の高さ：幹の中心と、根の張り出しの 8 方向の地面のうち、いちばん低い所に合わせる。
  // 坂では、下り側に張った根が宙に浮かないように、その分だけ木を沈める
  const groundUnderRoots = (x, z, rootR) => {
    let y = terrain.heightAt(x, z);
    const r = rootR * 0.6;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      y = Math.min(y, terrain.heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r));
    }
    return y - 0.08;
  };

  // 1. 置く場所を決める（大きい木 → 若木の順。木どうしは葉の広がりに応じて間をあける）
  const placements = {};
  const canopies = [];
  const trunks = [];
  const fellable = [];   // 切り倒せる木（2026-12-12。game/wood.js。若木・茂みは除く）：{ x, z, y（根元）, r（幹）, h（高さ）, p（置き場所）, canopy, trunk, obstacle }
  for (const name of TREE_TYPES) placements[name] = [];
  const order = Object.entries(w.trees); // [[種類, 本数], ...]
  // エリアごとの木の多さ（中央の森を 1 とした倍率。深い森は 3 倍以上、大草原はまばら、村と道には置かない）。
  // 本数は「森全体が中央の森と同じ多さ」のときの数なので、平均の多さを掛けて実際の本数にする
  // 茂み（bush）だけは、深い森でも増やしすぎない（下草として森全体にほどよく）
  // 歩ける範囲の外（縁から 1.5〜7m 先から）は、大きな木を少し密にする：周りの山の斜面にも森が続いて見える。
  // 山の高い所（岩場）は少なくする（2026-11-14：外周の柵を無くし、山が端になった）。茂みと若木は範囲の外には置かない
  const beltOf = (x, z) => {
    const t = Math.min(1, Math.max(0, (Math.hypot(x, z) - (w.playRadius + 1.5)) / 5.5));
    return t * t * (3 - 2 * t);
  };
  const densityOf = (name) => {
    if (!zones) return () => 1;
    if (name in SMALL) return (x, z) => (name === 'bush' ? bushDensity(x, z) : zones.treeDensity(x, z)) * (1 - beltOf(x, z));
    return (x, z) => { const d = zones.treeDensity(x, z), b = beltOf(x, z) * (1 - (zones.rocky?.(x, z) ?? 0)); return d + (1.8 - d) * b; };
  };
  const bushDensity = (x, z) => {
    const w = zones.weights(x, z);
    return (w.mixed * 1 + w.deep * 0.8 + w.prairie * 0.25) * (1 - zones.path(x, z)) * (1 - (zones.wet?.(x, z) ?? 0)) * (1 - 0.7 * (zones.rocky?.(x, z) ?? 0)) * (1 - (zones.cliff?.(x, z) ?? 0)) * (1 - (zones.caveArea?.(x, z) ?? 0)) * (1 - (zones.highArea?.(x, z) ?? 0));   // highArea：天渠・望樓の下とまわり（2026-12-19）
  };
  const avgOf = (fn) => {
    if (!zones) return 1;
    const probe = createRandom(seed + 4321);
    let avg = 0;
    for (let i = 0; i < 4000; i++) {
      const r = Math.sqrt(probe.next()) * w.forestRadius, a = probe.next() * Math.PI * 2;
      avg += fn(Math.cos(a) * r, Math.sin(a) * r);
    }
    return avg / 4000;
  };
  const MAX_D = 3.2;
  for (const [name, baseCount] of order) {
    const m = models.types[name].meta;
    const isSapling = name in SMALL;
    const densityAt = densityOf(name);
    const count = Math.round(baseCount * avgOf(densityAt));
    for (let tries = 0, n = 0; n < count && tries < count * 60; tries++) {
      const r = Math.sqrt(rnd.next()) * w.forestRadius;
      const a = rnd.range(0, Math.PI * 2);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (r < w.clearingRadius + (isSapling ? 0 : 2)) continue;
      const dens = densityAt(x, z);
      if (rnd.next() * MAX_D > dens) continue;          // 多い所ほど置かれやすい
      const s = rnd.range(0.8, 1.2);
      // 深い森は木と木の間を詰める（葉が重なって空を覆うように）
      const tight = 1 - 0.45 * Math.min(1, Math.max(0, dens - 1) / 2.2);
      const spacing = isSapling ? 1.2 : Math.max(1.6, m.crownRadius * 0.55 * s * tight);
      if (!obstacles.isFree(x, z, spacing)) continue;
      const yaw = rnd.range(0, 360);
      const sy = s * rnd.range(0.92, 1.08);
      const mat = new pc.Mat4().setTRS(
        // 根の付け根の 7 割を埋める（タコ足のように下へ伸びる根が、地面から浮いて見えないように）
        new pc.Vec3(x, groundUnderRoots(x, z, (m.rootRadius ?? 0.5) * s) - (m.rootJunction ?? 0) * 0.7 * sy, z),
        new pc.Quat().setFromEulerAngles(rnd.range(-1.5, 1.5), yaw, rnd.range(-1.5, 1.5)),
        new pc.Vec3(s, sy, s),
      );
      const place = { x, z, mat, s, sy, y: mat.data[13] };   // s・sy・y：遠くの板の大きさと根元の高さ（2026-12-20）
      placements[name].push(place);
      // 若木は踏み分けて通れるように当たり判定を小さく、それ以外は幹の太さで
      const ob = obstacles.add(x, z, isSapling ? 0.01 : Math.max(0.15, m.trunkRadius * s), !isSapling);
      // 葉の広がり（太陽のまぶしさを葉がさえぎるかの判定に使う、だいたいの球）
      if (!isSapling) {
        const base = mat.getTranslation(new pc.Vec3()).y;
        const canopy = { x, y: base + m.height * sy * 0.62, z, r: Math.max(1.5, m.crownRadius * s * 0.55) };
        const trunk = { x, z, r: Math.max(0.15, m.trunkRadius * s), top: base + m.height * sy * 0.8 };
        canopies.push(canopy);
        trunks.push(trunk);
        fellable.push({ x, z, y: terrain.heightAt(x, z), r: trunk.r, h: m.height * sy, crown: canopy.r, p: place, canopy, trunk, obstacle: ob });
      }
      n++;
    }
  }

  // 2. 種類ごとに、近く用・遠く用のインスタンシングを用意する（入れ物は全部の本数ぶん）
  const forestBox = new pc.BoundingBox(new pc.Vec3(0, 10, 0), new pc.Vec3(w.forestRadius + 8, 20, w.forestRadius + 8));
  const groups = [];
  for (const name of TREE_TYPES) {
    const list = placements[name];
    if (!list.length) continue;
    const t = models.types[name];
    const material = createTreeMaterials(t, name, config.quality.antialias);
    // 1 本分の形（樹皮と葉の 2 つ）を、同じ置き場所の入れ物（インスタンス）で描く
    const makeLayer = (parts, label) => {
      const data = new Float32Array(list.length * 16);
      const vb = new pc.VertexBuffer(device, pc.VertexFormat.getDefaultInstancingFormat(device), list.length, {
        data, usage: pc.BUFFER_DYNAMIC,
      });
      const mis = [];
      for (const part of ['bark', 'leaves']) {
        if (!parts[part] || !material[part]) continue;
        const mi = new pc.MeshInstance(parts[part], material[part]);
        mi.setInstancing(vb);
        mi.instancingCount = 0;
        mi.setCustomAabb(forestBox); // 森全体を囲む箱（影の計算から外されないように）
        mis.push(mi);
      }
      const entity = new pc.Entity(`${name}-${label}`);
      entity.addComponent('render', { meshInstances: mis, castShadows: true, receiveShadows: true });
      app.root.addChild(entity);
      // 本数を変えるときは、両方の部分に同じ数を入れる
      const mi = { set instancingCount(n) { for (const x of mis) x.instancingCount = n; } };
      return { entity, mi, vb, data };
    };
    groups.push({
      name, list, material, makeLayer,
      maxDist2: SMALL[name] ? SMALL[name] * SMALL[name] : Infinity,   // 小さな木は近くだけ描く
      far: makeLayer(t.lod1, 'far'),
      near: null,               // 近く用の形が届いたら作る
      tris: { lod0: t.meta.lod0Triangles, lod1: t.meta.lod1Triangles },
    });
  }

  // 2b. 遠くの木の板（インポスター。2026-12-20）：高さで変わる霧（world/height-fog.js）で、山の斜面・北の段・見下ろした盆地の木が
  //     描く遠さ（drawDistance）より先でも見えるようになった。その木を、カメラの方を向く 1 枚の板（2 三角形）で描く。
  //     板の絵は近く用の形を真横から撮った物（tools/trees_blender/make_impostors.py）。種類ごとに 1 回の描画命令。影は落とさない・受けない。
  //     霧で見える割合が BOARD_MIN より少ない木は描かない。枯れ木・若木・茂みは板にしない（細い・小さい）
  const imp = models.impostors;
  if (imp) {
    const L = imp.layout;
    const mat = new pc.StandardMaterial();
    mat.diffuseMap = imp.texture;
    mat.diffuse = new pc.Color(BOARD_SHADE, BOARD_SHADE, BOARD_SHADE);
    mat.opacityMap = imp.texture;
    mat.opacityMapChannel = 'a';
    mat.alphaTest = 0.35;
    mat.alphaToCoverage = !!config.quality.antialias;
    mat.useMetalness = true;
    mat.metalness = 0;
    mat.gloss = 0.1;
    mat.cull = pc.CULLFACE_NONE;   // 左右を反転した板も描く
    mat.update();
    // 板の向き：カメラの方（+Z）と上の間。太陽を背にした木は明るく、太陽の方の木は暗い
    const ny = 0.55, nz = Math.sqrt(1 - ny * ny);
    const worldBox = new pc.BoundingBox(new pc.Vec3(0, 40, 0), new pc.Vec3(w.terrainSize / 2, 90, w.terrainSize / 2));
    for (const g of groups) {
      const t = L.types[g.name];
      if (!t) continue;
      const u0 = t.col / L.cols, u1 = (t.col + 1) / L.cols;
      const mesh = new pc.Mesh(device);
      mesh.setPositions([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]);
      mesh.setNormals([0, ny, nz, 0, ny, nz, 0, ny, nz, 0, ny, nz]);
      mesh.setUvs(0, [u0, 1, u1, 1, u1, 0, u0, 0]);   // 画像の上の行が v = 0
      mesh.setIndices([0, 1, 2, 0, 2, 3]);
      mesh.update();
      const data = new Float32Array(g.list.length * 16);
      const vb = new pc.VertexBuffer(device, pc.VertexFormat.getDefaultInstancingFormat(device), g.list.length, { data, usage: pc.BUFFER_DYNAMIC });
      const mi = new pc.MeshInstance(mesh, mat);
      mi.setInstancing(vb);
      mi.instancingCount = 0;
      mi.setCustomAabb(worldBox);
      const e = new pc.Entity(`${g.name}-board`);
      e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
      app.root.addChild(e);
      g.board = { mi, vb, data, span: t.span, bottom: t.bottom, mid: models.types[g.name].meta.height * 0.6 };
    }
  }
  const board2 = Math.pow(config.atmosphere.farClip, 2);
  let boards = 0;   // 今描いている板の数（確認用）

  // 3. 距離で振り分ける
  let lastX = Infinity, lastY = Infinity, lastZ = Infinity, lastYaw = Infinity, timer = 0, forceUpdate = true;
  // 描かない木：見える遠さ（霧でほぼ見えなくなる所）より遠い木と、カメラの後ろの木（影が届く近さより遠いもの）
  let drawDist2 = Math.pow(config.world.drawDistance ?? config.atmosphere.farClip, 2);
  const keep2 = Math.pow(config.quality.shadowDistance + 8, 2);
  const cosView = Math.cos((72 * Math.PI) / 180);
  const MAX_NEAR = 30;   // 精細な形で描く木は、近い順に最大 30 本（深い森で増えすぎないように）
  let ddList = new Float32Array(256);
  function assign(cx, cz, fx, fz, cy = 0) {
    // 精細な形にする距離：lodDistance と、「近い順に 30 本目」の距離の、近い方
    let d2 = lodDistance * lodDistance, nd = 0;
    for (const g of groups) {
      if (!g.near) continue;
      for (const p of g.list) {
        const dx = p.x - cx, dz = p.z - cz, dd = dx * dx + dz * dz;
        if (dd < d2) {
          if (nd >= ddList.length) { const a = new Float32Array(ddList.length * 2); a.set(ddList); ddList = a; }
          ddList[nd++] = dd;
        }
      }
    }
    if (nd > MAX_NEAR) d2 = ddList.subarray(0, nd).sort()[MAX_NEAR - 1];
    let tris = 0;
    boards = 0;
    for (const g of groups) {
      let nNear = 0, nFar = 0, nBoard = 0;
      const B = g.board;
      for (const p of g.list) {
        if (p.gone) continue;   // 倒れて消えた木（切り株だけ残る）
        const dx = p.x - cx, dz = p.z - cz, dd = dx * dx + dz * dz;
        if (dd > drawDist2 || dd > g.maxDist2) {
          // 描く遠さより先：霧を通して見える木だけ、板で描く
          if (!B || dd > board2 || dd <= drawDist2) continue;
          const d = Math.sqrt(dd);
          if ((dx * fx + dz * fz) / d < cosView - 8 / d) continue;
          if (fogVisibility(d, cy, p.y + B.mid * p.sy) < BOARD_MIN) continue;
          const sn = -dx / d, c = -dz / d;   // 板の表（+Z）をカメラへ
          const a = B.span * p.s * ((Math.floor(p.x * 7.3 + p.z * 3.1) & 1) ? 1 : -1), b = B.span * p.sy;   // 半分の木は左右を反転
          const o = (nBoard++) * 16, m = B.data;
          m[o] = c * a; m[o + 1] = 0; m[o + 2] = -sn * a; m[o + 3] = 0;
          m[o + 4] = 0; m[o + 5] = b; m[o + 6] = 0; m[o + 7] = 0;
          m[o + 8] = sn; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
          m[o + 12] = p.x; m[o + 13] = p.y + B.bottom * p.sy; m[o + 14] = p.z; m[o + 15] = 1;
          continue;
        }
        if (dd > keep2 && (dx * fx + dz * fz) / Math.sqrt(dd) < cosView - 8 / Math.sqrt(dd)) continue;
        if (g.near && dd < d2) g.near.data.set(p.mat.data, (nNear++) * 16);
        else g.far.data.set(p.mat.data, (nFar++) * 16);
      }
      g.far.mi.instancingCount = nFar;
      if (nFar) g.far.vb.unlock(0, nFar * 64);
      if (g.near) {
        g.near.mi.instancingCount = nNear;
        if (nNear) g.near.vb.unlock(0, nNear * 64);
      }
      if (B) {
        B.mi.instancingCount = nBoard;
        if (nBoard) B.vb.unlock(0, nBoard * 64);
        boards += nBoard;
      }
      tris += nFar * g.tris.lod1 + nNear * g.tris.lod0 + nBoard * 2;
    }
    treeTriangles = tris;
  }

  // 画面隅の三角形の数に、木の分（そのときの近く用・遠く用の内訳）を足す
  let treeTriangles = 0, counted = 0;

  // 4. 切り倒す（2026-12-12。game/wood.js の mark から fell、削れた時は shake）：木は根元を軸に、打った人と反対へだんだん速く倒れ（WOOD.fall 秒）、
  //    少し跳ね返って寝たまま（lie 秒）、地面へ沈みながら縮んで消える（sink 秒）。倒れた木には当たらない（見た目だけ）。
  //    根元には切り株（1 つの描画命令。切り倒された木の数だけ）を置く
  const moving = [];   // 動いている木 { t, kind: 'fall' | 'shake', base（元の置き方）, pivot, axis, time }
  const tmpM = new pc.Mat4(), tmpR = new pc.Mat4(), tmpT = new pc.Mat4(), tmpQ = new pc.Quat(), tmpV = new pc.Vec3();
  let stumps = null;
  function stumpSet() {
    if (stumps) return stumps;
    // 切り株の形：8 角の筒（半径 1・高さ 1。置く時に幹の太さ・0.45 m に縮める）。横は濃い樹皮の色、上は明るい切り口
    const N = 8, pos = [], nor = [], col = [], idx = [];
    const side = [0.27, 0.2, 0.14], cut = [0.78, 0.64, 0.45], ring = [0.55, 0.42, 0.28];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), j = 0.9 + 0.12 * Math.sin(i * 2.3);
      pos.push(c * j * 1.08, -0.3, sn * j * 1.08, c * j, 1, sn * j);
      nor.push(c, 0, sn, c, 0, sn);
      col.push(...side, 1, ...side.map((v) => v * 1.15), 1);
    }
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const top = pos.length / 3;
    pos.push(0, 1.04, 0); nor.push(0, 1, 0); col.push(...cut, 1);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, j = 0.9 + 0.12 * Math.sin(i * 2.3);
      pos.push(Math.cos(a) * j, 1, Math.sin(a) * j); nor.push(0, 1, 0); col.push(...ring, 1);
    }
    for (let i = 0; i < N; i++) idx.push(top, top + 2 + i, top + 1 + i);
    const mesh = new pc.Mesh(device);
    mesh.setPositions(pos); mesh.setNormals(nor); mesh.setColors(col); mesh.setIndices(idx);
    mesh.update();
    const mat = new pc.StandardMaterial();
    mat.diffuseVertexColor = true; mat.vertexColorGamma = true;   // 頂点の色は sRGB で書いた（無いと白っぽい石に見える）
    mat.useMetalness = true; mat.metalness = 0; mat.gloss = 0.12;
    mat.update();
    const MAX = 48;
    const data = new Float32Array(MAX * 16);
    const vb = new pc.VertexBuffer(device, pc.VertexFormat.getDefaultInstancingFormat(device), MAX, { data, usage: pc.BUFFER_DYNAMIC });
    const mi = new pc.MeshInstance(mesh, mat);
    mi.setInstancing(vb);
    mi.instancingCount = 0;
    mi.setCustomAabb(forestBox);
    const e = new pc.Entity('tree-stumps');
    e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: true });
    app.root.addChild(e);
    stumps = { mi, vb, data, n: 0, MAX };
    return stumps;
  }
  function addStump(t) {
    const S = stumpSet();
    const k = S.n % S.MAX;   // 多すぎたら古い物から使い回す
    tmpQ.setFromEulerAngles(0, (t.x * 37 + t.z * 11) % 360, 0);
    tmpM.setTRS(tmpV.set(t.x, t.y - 0.05, t.z), tmpQ, new pc.Vec3(t.r * 0.95, 0.42, t.r * 0.95));
    S.data.set(tmpM.data, k * 16);
    S.n++;
    S.mi.instancingCount = Math.min(S.n, S.MAX);
    S.vb.setData(S.data);
  }
  /** 木 t を、(dx, dz) の向き（単位）へ傾けた置き方を p.mat に書く（angle 度・down m 沈める・k 倍に縮める） */
  function pose(mv, angle, down = 0, k = 1) {
    tmpQ.setFromAxisAngle(mv.axis, angle);
    tmpR.setTRS(pc.Vec3.ZERO, tmpQ, pc.Vec3.ONE);
    tmpT.setTranslate(mv.pivot.x, mv.pivot.y - down, mv.pivot.z);
    tmpM.copy(tmpT).mul(tmpR);
    if (k !== 1) tmpM.mul(tmpR.setTRS(pc.Vec3.ZERO, pc.Quat.IDENTITY, tmpV.set(k, k, k)));
    tmpM.mul(tmpR.setTranslate(-mv.pivot.x, -mv.pivot.y, -mv.pivot.z));
    mv.t.p.mat.copy(tmpM).mul(mv.base);
  }
  function startMove(t, kind, dx, dz) {
    const l = Math.hypot(dx, dz) || 1;
    let mv = moving.find((x) => x.t === t);
    if (mv && mv.kind === 'fall') return;   // 倒れている木は揺らさない
    if (mv) mv.t.p.mat.copy(mv.base);
    else { mv = { t, base: t.p.mat.clone() }; moving.push(mv); }
    Object.assign(mv, { kind, time: 0, pivot: new pc.Vec3(t.x, t.y, t.z), axis: new pc.Vec3(dz / l, 0, -dx / l) });
    forceUpdate = true;
  }
  function animate(dt) {
    if (!moving.length) return;
    for (let i = moving.length - 1; i >= 0; i--) {
      const mv = moving[i];
      mv.time += dt;
      const T = mv.time;
      if (mv.kind === 'shake') {
        // 削れた：打たれた向きへ小さく揺れて戻る（0.45 秒）
        if (T >= 0.45) { mv.t.p.mat.copy(mv.base); moving.splice(i, 1); continue; }
        pose(mv, 1.6 * Math.sin(T * 26) * (1 - T / 0.45));
        continue;
      }
      const F = WOOD.fall, L = WOOD.lie, K = WOOD.sink, END = 84;
      if (T < F) pose(mv, END * (T / F) * (T / F));
      else if (T < F + 0.5) { const u = (T - F) / 0.5; pose(mv, END - 5 * Math.sin(u * Math.PI) * (1 - u * 0.5)); }
      else if (T < F + 0.5 + L) pose(mv, END);
      else if (T < F + 0.5 + L + K) { const u = (T - F - 0.5 - L) / K; pose(mv, END, (mv.t.crown + 1.2) * u * u, 1 - 0.35 * u); }
      else { mv.t.p.gone = true; moving.splice(i, 1); }
    }
    forceUpdate = true;
  }

  return {
    /** 近く用の形が届いた種類の、近く用の描画を作る */
    enableNear(name) {
      const g = groups.find((x) => x.name === name);
      const parts = models.types[name].lod0;
      if (!g || !parts || g.near) return;
      g.near = g.makeLayer(parts, 'near');
      forceUpdate = true;
    },
    /** 木を描く遠さを変える（深い森の中は霧が濃く遠くが見えないので、近くだけ描く） */
    setDrawDistance(d) {
      const d2 = d * d;
      if (Math.abs(d2 - drawDist2) > 25) { drawDist2 = d2; forceUpdate = true; }
    },
    /** 毎フレーム呼ぶ。カメラが 2m 以上動いたか、向きが変わったか、0.5 秒たったら振り分け直す */
    update(dt, camPos, camFwd = null) {
      timer += dt;
      animate(dt);
      const moved = Math.hypot(camPos.x - lastX, camPos.z - lastZ) > 2 || Math.abs(camPos.y - lastY) > 2;   // 上下（塔・崖の棚）でも霧の見え方が変わる
      const yaw = camFwd ? Math.atan2(camFwd.x, camFwd.z) : 0;
      const turned = Math.abs(((yaw - lastYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) > 0.15;
      if (!forceUpdate && !moved && !turned && timer < 0.5) return;
      timer = 0;
      forceUpdate = false;
      lastX = camPos.x;
      lastY = camPos.y;
      lastZ = camPos.z;
      lastYaw = yaw;
      const fl = camFwd ? Math.hypot(camFwd.x, camFwd.z) || 1 : 1;
      assign(camPos.x, camPos.z, camFwd ? camFwd.x / fl : 0, camFwd ? camFwd.z / fl : 1, camPos.y);
      sceneBudget.triangles += treeTriangles - counted;
      counted = treeTriangles;
    },
    /** 切り倒す（game/wood.js の mark から）：(dx, dz) の向きへ倒れ、切り株を残す */
    fell(t, dx = 0, dz = 1) {
      if (t.fallen) return;
      t.fallen = true;
      startMove(t, 'fall', dx, dz);
      addStump(t);
    },
    /** 削れた木を、打たれた向きへ小さく揺らす */
    shake(t, dx = 0, dz = 1) { if (!t.fallen) startMove(t, 'shake', dx, dz); },
    fellable,   // 切り倒せる木（game/wood.js）
    /** 今描いている遠くの木の板の数（確認用） */
    get boards() { return boards; },
    counts: Object.fromEntries(groups.map((g) => [g.name, g.list.length])),
    placements, // 確認用（自動テストから木の位置を読むため）
    canopies,   // 葉の広がり（だいたいの球）。太陽のまぶしさを葉がさえぎるかの判定に使う
    trunks,     // 幹（円柱）。同じく太陽をさえぎるかの判定に使う
  };
}
