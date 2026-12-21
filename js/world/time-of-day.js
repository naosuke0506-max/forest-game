// 時間帯：朝・昼・夕暮れ・深夜。フェーズが進むと切り替わる（数秒かけてなめらかに）。
// 時間帯ごとに、実際にその時刻に撮った空の写真（Poly Haven, CC0。出典は assets/sky/CREDITS.md）を使う。
// 写真ごとに明るさがばらばらなので、「昼の何割の明るさにするか（level）」でそろえる
import * as pc from 'playcanvas';
import { loadSky, prepareSky, toSrgbColor } from './sky.js';
import { setHeightFog, setSceneGrade, fogVisibility } from './height-fog.js';
import { setSkyMood, skyDomeChunk } from './dark-sky.js';

/**
 * sky：空の写真の名前（assets/sky/<名前>_*）
 * level：空と、空から回り込む光の明るさ（昼の写真の明るさを 1 とした割合）
 * sun：太陽（深夜は月）の光の強さ（昼の写真の太陽を 1 とした割合）
 * sunWhite：太陽の色を白に寄せる割合（朝焼け・夕焼けの写真の太陽は赤すぎるため）、sunColor：太陽の色を直接決める（昼）
 * glare・glareColor：太陽（夜は月）を見たときのまぶしさの強さと色（render/sun-glare.js）
 * minElevation：太陽の高さの下限（度）。地平線すれすれだと地面がほぼ照らされないため
 * fogDensity：霧の濃さ、fogMax：霧の色の明るさの上限（朝焼け・夕焼けの地平線は明るすぎて、霧が白く飛ぶため）、fogTint：霧の色合い（赤・緑・青の倍率）
 * fogH：高さで変わる霧（world/height-fog.js。2026-12-20）。base：霧の底（m。これより下は前と同じ濃さ）、H：濃さが e 分の 1（約 37%）になる高さ（m）、
 *   amp・vary：霧のむら（霧の底が場所で上下する幅 m・濃さの揺れの割合。2026-12-21）、haze：どんなに高くても残る靄の割合。朝は谷に低く溜まる朝霧（H が小さい）、昼は高くまで薄く、夜は低い所に濃く（山と塔が霧の上に浮かぶ）
 * exposure：画面全体の明るさ
 * mood：ダークファンタジーの空の調子（world/dark-sky.js。2026-12-21）。sat：空の鮮やかさ、tint：空に掛ける色、top：真上の明るさの倍率、
 *   glow：地平線の光の帯（地平線の空の色に掛ける）、cover：雲の量、density：雲の濃さ、dark・lit：雲の陰と日の当たる所の色（地平線の空の色に掛ける）、rim：太陽（月）のまわりの雲の縁の光
 * grade：森の色の調子 [鮮やかさ, 赤, 緑, 青]（world/height-fog.js。2026-12-21。霧を混ぜた後の色に掛ける）
 * fx：雰囲気の飾りの強さ（0〜1。render/sky-lights.js と render/air-particles.js が使う）
 *   sun：太陽の円盤、moon：月の円盤、shafts：木漏れ日の光の筋、dust：光に舞う塵、leaves：舞い落ちる葉、fireflies：蛍
 *   birds：鳥のさえずり（朝だけ）、insects：夜の虫の声（夜だけ）、crows：カラス（昼・夕暮れ・夜）（audio/ambience.js）
 */
export const TIMES = {
  morning: { name: '黎明',   sky: 'qwantani_sunrise', level: 0.55, sun: 0.6,  sunWhite: 0.7, minElevation: 12, fogDensity: 0.014, fogMax: 0.24, exposure: 1.0,
             fogH: { base: 3, H: 8, haze: 0.1, amp: 3.5, vary: 0.4 }, fogTint: [0.75, 0.95, 1.2],   // 朝の霧は冷たい灰色に（2026-12-21。前は桃色がかった白）
             glare: 0.6,  glareColor: [1.0, 0.86, 0.7],
             // 朝焼けの写真は地平線が昼の 5 倍明るいので、雲の色の倍率（dark・lit）をうんと小さくして灰色の重い雲に
             mood: { sat: 0.25, tint: [0.4, 0.42, 0.47], top: 0.5, glow: [0.05, 0.03, 0.025], cover: 0.8, density: 0.5, dark: [0.028, 0.038, 0.055], lit: [0.065, 0.088, 0.12], rim: 0.8 },
             grade: [0.72, 0.95, 0.97, 1.02],
             fx: { sun: 1, moon: 0, shafts: 1, dust: 1, leaves: 0.8, fireflies: 0, birds: 1, insects: 0, crows: 0 } },
  day:     { name: '白晝',   sky: 'kloofendal_48d',   level: 1.05, sun: 1.3,  sunColor: [1.0, 0.96, 0.88], minElevation: 0, fogDensity: 0.012, fogMax: 0.3, exposure: 1.0,
             fogH: { base: 3, H: 18, haze: 0.08, amp: 2, vary: 0.25 }, fogTint: [1.15, 1.08, 0.9],   // 昼の霧は青白い壁ではなく、暗い灰色に（2026-12-21）
             glare: 1.0,  glareColor: [1.0, 0.98, 0.92],
             mood: { sat: 0.22, tint: [0.7, 0.75, 0.8], top: 0.5, glow: [0, 0, 0], cover: 0.8, density: 0.55, dark: [0.25, 0.21, 0.15], lit: [0.55, 0.45, 0.3], rim: 0.35 },
             grade: [0.78, 0.97, 1.0, 1.0],
             fx: { sun: 1, moon: 0, shafts: 0.6, dust: 0.7, leaves: 1, fireflies: 0, birds: 0, insects: 0, crows: 0.8 } },
  dusk:    { name: '黃昏',   sky: 'kloppenheim_06',   level: 0.09, sun: 0.8,  sunWhite: 0.1,  minElevation: 7,  fogDensity: 0.015, fogMax: 0.14, exposure: 1.1,
             fogH: { base: 3, H: 13, haze: 0.1, amp: 3, vary: 0.35 }, fogTint: [1.0, 0.72, 0.8],   // 夕暮れの霧は暗い紅の靄に（2026-12-21。前は 2026-12-20 の少し赤い靄）
             glare: 0.8,  glareColor: [1.0, 0.58, 0.28],
             mood: { sat: 0.75, tint: [1.0, 0.72, 0.74], top: 0.35, glow: [0.9, 0.08, 0.04], cover: 0.66, density: 0.6, dark: [0.06, 0.03, 0.05], lit: [1.1, 0.32, 0.22], rim: 1.6 },
             grade: [0.78, 1.0, 0.9, 0.95],
             fx: { sun: 1, moon: 0, shafts: 1, dust: 0.9, leaves: 0.8, fireflies: 0.35, birds: 0, insects: 0, crows: 1 } },
  night:   { name: '丑三',   sky: 'kloppenheim_02',   level: 0.06, sun: 0.22, sunWhite: 0,    minElevation: 25, fogDensity: 0.02,  fogMax: 0.08, exposure: 1.5,
             fogH: { base: 3, H: 9, haze: 0.12, amp: 4, vary: 0.45 }, fogTint: [0.85, 0.95, 0.8],   // 夜の霧は暗い青灰に（2026-12-21。前は明るい青の壁に見えた）
             glare: 0,    glareColor: [0.7, 0.8, 1.0],   // 月はまぶしくしない
             mood: { sat: 0.35, tint: [0.7, 0.86, 0.92], top: 0.45, glow: [0, 0.02, 0.03], cover: 0.62, density: 0.55, dark: [0.12, 0.15, 0.17], lit: [0.55, 0.66, 0.74], rim: 1.2 },
             grade: [0.55, 0.9, 1.0, 0.98],
             fx: { sun: 0, moon: 1, shafts: 0, dust: 0, leaves: 0.3, fireflies: 1, birds: 0, insects: 1, crows: 0.6 } },
};

const lerp = (a, b, t) => a + (b - a) * t;
/** 空の調子を混ぜる（数は混ぜ、色の並びは 1 つずつ混ぜる） */
const mixMood = (a, b, t) => Object.fromEntries(Object.keys(a).map((k) => [k, Array.isArray(a[k]) ? a[k].map((v, i) => lerp(v, b[k][i], t)) : lerp(a[k], b[k], t)]));

/**
 * @param {object} base createEnvironment() の結果（昼の値。空の写真が読めなかったときは daySky が null）
 * @param {object} config CONFIG（空の明るさの倍率など）
 * @param {pc.Entity} camera カメラ（空のドームをカメラに付いて行かせる）
 */
export function createTimeOfDay(app, base, config, camera = null) {
  const scene = app.scene;
  const atm = config.atmosphere;
  const skies = {};                      // 名前 → prepareSky() の結果
  if (base.daySky) skies[base.daySky.name] = base.daySky;
  const dayIrr = base.daySky?.irradiance ?? 1;

  // 昼以外の空は、起動の後に裏で読み込む（読めなければ昼の空の明るさを変えて代わりにする）
  const pending = {};
  function ensureSky(name) {
    if (skies[name] || pending[name] || !base.daySky) return;
    pending[name] = loadSky(name).then((sky) => { if (sky) skies[name] = prepareSky(app, sky); });
  }
  for (const t of Object.values(TIMES)) ensureSky(t.sky);

  /** 時間帯を、混ぜられる数値の組にする */
  function toState(key) {
    const t = TIMES[key];
    const sky = skies[t.sky] || base.daySky;
    const n = sky ? (t.level * dayIrr) / sky.irradiance : t.level;   // この写真にかける明るさの倍率
    const sunCol = sky ? sky.meta.sunColor : [base.sunColor.r, base.sunColor.g, base.sunColor.b];
    const dir = (sky ? sky.sunDirection : base.sunDirection).clone();
    const photoDir = [dir.x, dir.y, dir.z];   // 写真の中の太陽（月）の向き（円盤はここに描く。光の向きは低すぎれば持ち上げる）
    const minE = Math.sin(t.minElevation * pc.math.DEG_TO_RAD);
    if (dir.y < minE) {   // 低すぎる太陽を少し持ち上げる（向きはそのまま）
      const h = Math.sqrt(1 - minE * minE);
      const len = Math.hypot(dir.x, dir.z) || 1;
      dir.set((dir.x / len) * h, minE, (dir.z / len) * h);
    }
    let fogLin = sky ? sky.meta.horizonLinear.map((c, i) => c * n * atm.fogTint * (t.fogTint?.[i] ?? 1)) : null;   // fogTint：時刻ごとの霧の色合い（2026-12-20）
    if (fogLin) {
      const m = Math.max(...fogLin);
      if (m > t.fogMax) fogLin = fogLin.map((c) => (c * t.fogMax) / m);   // 色合いはそのまま、明るさだけ抑える
    }
    const fog = fogLin ? toSrgbColor(fogLin) : base.fogColor;
    return {
      sky, level: t.level, n,
      sun: t.sun * base.sunIntensity,
      sunColor: t.sunColor ? [...t.sunColor] : sunCol.map((c) => lerp(c, 1, t.sunWhite ?? 0)),
      glare: t.glare, glareColor: [...t.glareColor],
      dir: [dir.x, dir.y, dir.z],
      photoDir,
      fog: [fog.r, fog.g, fog.b],
      fogDensity: t.fogDensity,
      fogH: { ...t.fogH },
      mood: { ...t.mood },
      grade: [...t.grade],
      horizon: sky ? [...sky.meta.horizonLinear] : null,
      exposure: t.exposure,
      fx: { ...t.fx },
    };
  }

  let current = 'day', from = null, to = null, k = 1, duration = 1, lastState = null;
  const local = { fog: 1, light: 1, sun: 1, fx: 1 };   // 場所による補正（深い森：霧が濃く、空からの光が弱い。洞窟の中：太陽の光も飾りも弱い）
  let bgSky = base.daySky;      // 背景（skybox）に出している空
  let lightSky = base.daySky;   // 空から回り込む光（envAtlas）に使っている空
  const glare = { strength: TIMES.day.glare, color: [...TIMES.day.glareColor] };
  const fx = { ...TIMES.day.fx };   // 雰囲気の飾りの強さ（時間帯が変わるときは混ぜる）
  const skyDir = base.sunDirection.clone();   // 写真の中の太陽（月）の向き
  const dir = new pc.Vec3(), color = new pc.Color(), fog = new pc.Color();
  const intensityOf = (sky, level) => sky.meta.skyScale * atm.skyBrightness * (level * dayIrr) / sky.irradiance;

  // 空のドーム：時間帯が変わるとき、次の空を大きな球の内側に描き、だんだん濃くして今の空に重ねる。
  // 背景の空（skybox）は 1 枚しか出せないので、重ねきってから入れ替える（急にガラッと変わらないように）
  const domeMat = new pc.StandardMaterial();
  domeMat.useLighting = false;
  domeMat.useFog = false;
  domeMat.useSkybox = false;
  domeMat.diffuse = new pc.Color(0, 0, 0);
  domeMat.emissive = new pc.Color(1, 1, 1);
  domeMat.blendType = pc.BLEND_NORMAL;
  domeMat.depthWrite = false;
  domeMat.cull = pc.CULLFACE_FRONT;     // 球の内側から見る
  domeMat.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('emissivePS', skyDomeChunk());   // 重ねる空にも、同じ空の色と雲（world/dark-sky.js）
  domeMat.update();
  const dome = new pc.Entity('sky-dome');
  dome.addComponent('render', {
    meshInstances: [new pc.MeshInstance(pc.Mesh.fromGeometry(app.graphicsDevice, new pc.SphereGeometry({ radius: 1, latitudeBands: 32, longitudeBands: 64 })), domeMat)],
    castShadows: false, receiveShadows: false,
  });
  const domeR = (config.atmosphere.farClip || 160) * 0.9;
  dome.setLocalScale(-domeR, domeR, domeR);   // 左右を反転して、背景の空と同じ向きにそろえる（画面で確かめた）
  dome.enabled = false;
  app.root.addChild(dome);
  let domeSky = null, domeTex = null;
  function startDome(sky) {
    domeTex?.destroy();
    domeTex = new pc.Texture(app.graphicsDevice, {
      name: 'sky-dome', width: sky.image.width, height: sky.image.height,
      format: pc.PIXELFORMAT_RGBA8, srgb: true, mipmaps: true,
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
      addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    });
    domeTex.setSource(sky.image);
    domeMat.emissiveMap = domeTex;
    domeMat.update();
    domeSky = sky;
    dome.enabled = true;
  }
  function endDome() {
    dome.enabled = false;
    domeSky = null;
    domeMat.emissiveMap = null;
    domeTex?.destroy();
    domeTex = null;
  }

  function apply(s, fade = 0) {
    // 背景の空と、空から回り込む光：写真ごとの倍率をかける
    if (bgSky) {
      if (scene.skybox !== bgSky.skybox) scene.skybox = bgSky.skybox;
      if (scene.envAtlas !== lightSky.envAtlas) scene.envAtlas = lightSky.envAtlas;
      scene.skyboxIntensity = intensityOf(bgSky, s.level) * local.light;
      if (domeSky) {
        domeMat.emissiveIntensity = intensityOf(domeSky, s.level);
        domeMat.opacity = fade;
        domeMat.update();
        if (camera) dome.setPosition(camera.getPosition());
      }
    } else {
      scene.ambientLight = new pc.Color(...base.ambient.map((c) => c * (0.3 + 0.7 * Math.min(1, s.level))));
    }
    base.pointSunFrom(dir.set(s.dir[0], s.dir[1], s.dir[2]).normalize());
    base.sun.light.intensity = s.sun * local.sun;
    base.sun.light.color = color.set(s.sunColor[0], s.sunColor[1], s.sunColor[2]);
    scene.fog.color = fog.set(s.fog[0], s.fog[1], s.fog[2]);
    scene.fog.density = s.fogDensity * local.fog;
    setHeightFog(s.fogH, scene.fog.density);
    setSkyMood(s.mood, s.horizon, s.photoDir);   // 空の色と雲（world/dark-sky.js）
    setSceneGrade(s.grade);   // 森の色の調子（world/height-fog.js）
    scene.exposure = s.exposure;
    lastState = s;
    glare.strength = s.glare * local.fx;
    glare.color = s.glareColor;
    Object.assign(fx, s.fx);
    if (local.fx < 1) for (const k of Object.keys(fx)) if (typeof fx[k] === 'number') fx[k] *= local.fx;   // 洞窟の中：塵・蛍・落ち葉・光の筋を出さない
    skyDir.set(s.photoDir[0], s.photoDir[1], s.photoDir[2]).normalize();
    base.onFogColor?.(scene.fog.color);
  }
  const mix = (a, b, t) => ({
    level: lerp(a.level, b.level, t),
    sun: lerp(a.sun, b.sun, t),
    sunColor: a.sunColor.map((v, i) => lerp(v, b.sunColor[i], t)),
    dir: a.dir.map((v, i) => lerp(v, b.dir[i], t)),
    photoDir: a.photoDir.map((v, i) => lerp(v, b.photoDir[i], t)),
    fog: a.fog.map((v, i) => lerp(v, b.fog[i], t)),
    fogDensity: lerp(a.fogDensity, b.fogDensity, t),
    fogH: { base: lerp(a.fogH.base, b.fogH.base, t), H: lerp(a.fogH.H, b.fogH.H, t), haze: lerp(a.fogH.haze, b.fogH.haze, t), amp: lerp(a.fogH.amp ?? 0, b.fogH.amp ?? 0, t), vary: lerp(a.fogH.vary ?? 0, b.fogH.vary ?? 0, t) },
    mood: mixMood(a.mood, b.mood, t),
    grade: a.grade.map((v, i) => lerp(v, b.grade[i], t)),
    horizon: a.horizon && b.horizon ? a.horizon.map((v, i) => lerp(v, b.horizon[i], t)) : (b.horizon || a.horizon),
    exposure: lerp(a.exposure, b.exposure, t),
    glare: lerp(a.glare, b.glare, t),
    glareColor: a.glareColor.map((v, i) => lerp(v, b.glareColor[i], t)),
    fx: Object.fromEntries(Object.keys(a.fx).map((k) => [k, lerp(a.fx[k], b.fx[k], t)])),
  });

  return {
    get current() { return current; },
    get name() { return TIMES[current].name; },
    /** 今出している空の写真の名前（確認用） */
    get skyName() { return bgSky?.name ?? null; },
    get loadedSkies() { return Object.keys(skies); },
    /** 太陽（夜は月）を見たときのまぶしさ { strength, color } */
    glare,
    /** 雰囲気の飾りの強さ { sun, moon, shafts, dust, leaves, fireflies }（0〜1） */
    fx,
    /** 写真の中の太陽（深夜は月）の向き（単位ベクトル）。太陽・月の円盤を描く向き */
    skyDir,
    /**
     * 高さ y0 のカメラから dist m 先・高さ y1 の所が、霧を通して何割見えるか（0〜1。今の霧の濃さと高さで。world/height-fog.js）
     */
    fogVisibility,
    /** 時間帯を変える。seconds：変わるのにかける時間（0 ならすぐ） */
    set(key, seconds = 6) {
      if (!TIMES[key]) return;
      // 変わっている途中なら、今の見た目から始める（途中の空は重ねきった扱いにする）
      if (to && k < 1) { from = mix(from, to, k * k * (3 - 2 * k)); if (domeSky) { bgSky = lightSky = domeSky; } endDome(); }
      else from = to || toState(current);
      current = key;
      to = toState(key);
      k = 0;
      duration = Math.max(0.001, seconds);
      if (to.sky && to.sky !== bgSky && to.sky.image && seconds > 0) startDome(to.sky);
      if (seconds <= 0) { k = 1; bgSky = lightSky = to.sky || bgSky; endDome(); apply(to); }
    },
    /**
     * 場所による補正（毎フレーム呼んでよい）。fog：霧の濃さの倍率、light：空と空から回り込む光の倍率、
     * sun：太陽（月）の光の倍率、fx：雰囲気の飾り（塵・蛍・落ち葉・光の筋・太陽のまぶしさ）の倍率（洞窟の中で 0 に近づける）
     */
    setLocal({ fog = 1, light = 1, sun = 1, fx: fxK = 1 }) {
      if (Math.abs(fog - local.fog) < 0.002 && Math.abs(light - local.light) < 0.002 && Math.abs(sun - local.sun) < 0.002 && Math.abs(fxK - local.fx) < 0.01) return;
      local.fog = fog; local.light = light; local.sun = sun; local.fx = fxK;
      if (lastState && (!to || k >= 1)) apply(lastState);
    },
    /** 移り変わりの途中の、ある割合の所へ飛ぶ（確認用） */
    seek(p) { if (to) { k = Math.min(0.999999, Math.max(0, p)); this.update(0); } },
    update(dt) {
      if (!to || k >= 1) return;
      k = Math.min(1, k + dt / duration);
      const t = k * k * (3 - 2 * k);
      // 空から回り込む光は途中で入れ替える。背景の空は、ドームで重ねきってから入れ替える
      if (k >= 0.5 && to.sky) lightSky = to.sky;
      if (k >= 1) { if (to.sky) bgSky = to.sky; endDome(); }
      apply(mix(from, to, t), t);
    },
  };
}
