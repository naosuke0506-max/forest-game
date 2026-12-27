// 起動の順番だけを書く。中身は機能ごとのファイルにある
import { CONFIG } from './config.js';
import { createApp } from './core/app.js';
import { createTerrain } from './world/terrain.js';
import { createEnvironment } from './world/environment.js';
import { createTimeOfDay } from './world/time-of-day.js';
import { installHeightFog, updateHeightFog } from './world/height-fog.js';
import { installDarkSky, updateDarkSky } from './world/dark-sky.js';
import { createLandform } from './world/landform.js';
import { planVillages } from './world/villages.js';
import { planHeights } from './world/heights-plan.js';
import { planRuins } from './world/ruins-plan.js';
import { createCave } from './world/cave.js';
import { createSpire } from './world/spire.js';
import { createBunker } from './world/bunker.js';
import { createLab } from './world/lab.js';
import { planBase } from './world/base-plan.js';
import { planSummit } from './world/summit-plan.js';
import { planPeak } from './world/peak-plan.js';
import { createPeakRock } from './world/peak-works.js';
import { createSpiritFire } from './render/spirit-fire.js';
import { createFogSea } from './render/fog-sea.js';
import { createFogBanks } from './render/fog-banks.js';
import { createColdSmoke } from './render/cold-smoke.js';
import { createBaseFx } from './world/base.js';
import { createWater } from './world/water.js';
import { createVillage } from './world/castle.js';
import { createFloors } from './world/floors.js';
import { createZones } from './world/zones.js';
import { loadGroundCover, createGroundCover, tallGrassAt } from './world/ground-cover.js';
import { createSunGlare, createSkyOcclusion } from './render/sun-glare.js';
import { createSkyLights } from './render/sky-lights.js';
import { createAirParticles } from './render/air-particles.js';
import { audio, loadSounds } from './audio/engine.js';
import { createAmbience } from './audio/ambience.js';
import { AREA_RADIUS } from './game/data.js';
import { createObstacles } from './world/obstacles.js';
import { createSight } from './game/sight.js';
import { createTrees, createGrass } from './world/vegetation.js';
import { createRocks } from './world/rocks.js';
import { createWind } from './world/wind.js';
import { loadTextureSets, loadDiffuse } from './world/materials.js';
import { loadSky } from './world/sky.js';
import { loadTreeModels, startLoadingNear, createModelTrees } from './world/trees.js';
import { loadProps, createProps } from './world/props.js';
import { createPlayer } from './player/controller.js';
import { createInput } from './input/input.js';
import { createStats } from './ui/screens.js';
import { createLobby } from './ui/lobby.js';
import { createHall } from './render/hall.js';
import { createTitleScene } from './render/title-scene.js';
import { createTitleShow } from './render/title-show.js';
import { createEraBackdrop } from './render/era-backdrop.js';
import { createMusic } from './audio/music.js';
import { playTimeStart, TIME_START_PEAK } from './audio/ui-sounds.js';
import { createSettings } from './ui/settings.js';
import { setupNamer } from './ui/namer.js';
import { getName } from './core/profile.js';
import { ICONS } from './ui/icons.js';
import { startPracticeMatch, planRoster } from './match-session.js';
import { createMatching } from './ui/matching.js';
import { createTransport } from './net/transport.js';
import { createHostLobby, joinLobby } from './net/lobby.js';
import { L } from './ui/labels.js';
import { createIntro } from './render/intro.js';
import { createCoffins } from './render/coffin.js';
import { BUILD } from './version.js';
import { refreshIfStale } from './core/freshness.js';
import { arenaMark } from './core/resume.js';
import { createArenaWorld } from './world/arena.js';

// <head> の仕組みが拾ったエラーのうち、画面ができる前のものをここで表示する
(window.__pendingErrors || []).forEach((m) => window.__showError(m));

// 題の画面と大廳（大廳の 3D の広間は、森を組み立てた後に作る。それまでは押されない）
//   最初に画面に触れたら音を出せるようにして題の曲を流し、「入」で「時が動き出す音」を鳴らして大廳へ（大廳の曲に替える）
let hall = null, titleScene = null, applyWorld = null, eraBackdrop = null;
const music = createMusic(BUILD);
window.__music = music;   // 確認用（自動テストから題の曲の拍を読むため）
// 設定（名乘・視點・音の大きさ・性能表示・コントローラーの割り当て）：題の画面からも開けるよう、森を読み込む前に作る。
// 森に関わる分（視点）は、森ができてから applyWorld で反映する
setupNamer();   // 名乘（名前を決める画面。初めて「入」を押した時と、設定の「改名」から開く）
const settings = createSettings((st) => {
  document.getElementById('stats').hidden = st.stats === 'off';
  audio.setVolume({ high: 1, mid: 0.7, low: 0.4, off: 0 }[st.sound] ?? 0.7);
  applyWorld?.(st);
});
const titleScreen = createLobby({
  onGate: () => { music.unlock(); music.play('title', { fade: 3 }); },
  onEnter: () => {
    music.unlock();
    // 「時が動き出す音」を聞かせるため、題の曲はすぐ下げ、大廳の曲は弾けた後から上げる
    playTimeStart();
    music.play('hall', { fade: 2.4, out: 0.45, delay: TIME_START_PEAK + 0.25 });
  },
  onHall: () => {   // 「入」の後、画面が暗くなったところで大廳に切り替える
    titleScene?.setActive(false);
    eraBackdrop?.release();
    hall?.setActive(true, window.__forest?.player.camera);
  },
  onShow: (char, loadout) => { hall?.show(char, loadout).catch((err) => console.warn('大廳の人物:', err)); },
  onSettings: () => settings.open(),
  // 試合・教練から大廳へ戻ってきた（core/resume.js）：大廳の曲を流す（iPad は触れるまで音を出せないので、次に画面に触れたときから鳴る）
  onResume: () => { music.play('hall', { fade: 2 }); },
  hall: () => hall,
});

async function boot() {
  const canvas = document.getElementById('app');
  const { app } = await createApp(canvas, CONFIG.quality);
  installHeightFog(app.graphicsDevice);   // 高さで濃さが変わる霧（2026-12-20）：材質の shader が作られる前に、エンジンの霧の部品を差し替える
  installDarkSky(app.graphicsDevice, CONFIG.qualityName);   // ダークファンタジーの空の色と雲（2026-12-21）：空の部品を差し替える
  // 題の画面の背景（時の輪）：森を読み込む間も動かして見せる（先に描き始める）
  titleScene = createTitleScene(app, CONFIG);
  titleScene.setActive(true);
  // 題の曲「歷代」（2026-11-20）：曲の時刻表に合わせて、時の輪の刻みと歯車が速くなり、合図で時代の背景（原始〜未来）に替わる。
  //   時代が終わるたびに時の輪へ戻り、また速くなってから次の時代へ
  const show = createTitleShow();
  eraBackdrop = createEraBackdrop({ quality: CONFIG.qualityName });
  let showState = null, eraFade = 0, lastEraState = null;
  titleScene.setBeatSource(() => (showState ? showState.hand : null));   // 時の輪の針を、題の曲の時計の刻みに合わせる（曲が流れる前は、自分で 1 秒に 2 歩）
  titleScene.setSpinSource(() => showState?.spin ?? 1);
  window.__titleShow = () => showState;   // 確認用
  document.body.classList.add('in-hall');
  app.on('update', (dt) => {
    const ct = titleScene.active ? music.titleClock : null;
    showState = ct == null ? null : show.state(ct % show.duration);
    // 時代の背景：曲が止まった・題の画面を離れたときは、すぐ消さずに薄めていく
    if (showState?.era) eraFade = showState.alpha;
    else eraFade = Math.max(0, eraFade - dt * 2.5);
    if (showState && !showState.era) eraBackdrop.prepare(show.nextEra(showState.t));   // 次の時代の絵を先に作っておく
    titleScene.rest(eraFade >= 0.999);
    titleScene.update(dt);
    if (eraFade > 0 && titleScene.active) eraBackdrop.update({ ...(showState?.era ? showState : lastEraState || {}), alpha: eraFade, dt });
    else eraBackdrop.update(null);
    if (showState?.era) lastEraState = showState;
  });
  app.start();

  // 訓練場（2026-12-12。core/resume.js の印）：森の代わりに、ただの訓練場を作る（world/arena.js）。木・小物・草は読まない
  const arena = arenaMark();
  // 実写の質感画像（地面・樹皮・岩）と空を、並行して読み込む
  const [tex, sky, treeModels, propTypes, grassTex] = await Promise.all([
    loadTextureSets(app.graphicsDevice, CONFIG.quality, (done, total) => titleScreen.progress(done, total)),
    loadSky(),
    arena ? null : loadTreeModels(app, CONFIG.quality),
    arena ? null : loadProps(app, CONFIG.quality),
    arena ? null : loadGroundCover(app, CONFIG.quality),
  ]);

  // 世界を組み立てる（置く順番が大事：木 → 岩 → 草。草は木や岩を避けて生える）。訓練場では、平らな場と壁だけ（world/arena.js）
  let land, plan = null, zones = null, terrain, water, trees = null, props = null, village, cave, spire = null, peakRock = null, bunker = null, lab = null, baseFx = null, spiritFire = null, fogSea = null, fogBanks = null, coldSmoke = null, groundCover = null, obstacles, floors, sight, arenaWorld = null;
  const env = createEnvironment(app, CONFIG, sky);
  const wind = createWind(app, CONFIG);
  if (arena) {
    arenaWorld = createArenaWorld(app, CONFIG, tex);
    ({ land, terrain, water, village, cave } = arenaWorld);
    obstacles = createObstacles(terrain.heightAt);
    floors = createFloors(terrain.heightAt);
    sight = createSight(terrain.heightAt, {});
    arenaWorld.register({ sight });
  } else {
    // 地形の形（周りの山・川と谷・盆地の丘。world/landform.js）と、エリア分け（森・北西の深い森・東の大草原・南西の村・道）
    land = createLandform(CONFIG.seed, { playRadius: CONFIG.world.playRadius, size: CONFIG.world.terrainSize, seg: CONFIG.world.terrainSegments });
    // 村 3 つ・道・橋の配置（world/villages.js）。家の下を平らにするので、地面より先に決める
    plan = planVillages(CONFIG.seed, land, { size: CONFIG.world.terrainSize, playRadius: CONFIG.world.playRadius });
    // 三階（天渠・望樓・懸橋。world/heights-plan.js）：木・小物・草・電柱が避けるので、エリア分けより先に決める（2026-12-19）
    plan.heights = planHeights(CONFIG.seed, land, plan);
    // 古蹟（北の段の参道・石柱・古祠・石橋。world/ruins-plan.js）：木・小物・草が避けるので、エリア分けより先に決める（2026-12-20）
    plan.ruins = planRuins(CONFIG.seed, land);
    // 廢營（北東の台地の軍の基地。world/base-plan.js）：木・小物・草が避けるので、エリア分けより先に決める（2026-12-20）
    plan.base = planBase(land);
    // 天祠・天梯・鐵梯・嶺道（北の山の頂と尾根。world/summit-plan.js。2026-12-20）：段と橋の下の地面を削るので、地面を作る前に決めて渡す
    plan.summit = planSummit(land);
    // 中嶽の山道の城（門・胸壁・角樓・垂冰の庇。world/peak-plan.js。2026-12-21）：庇の下の崖を削るので、地面を作る前に決めて渡す
    plan.peak = planPeak(land);
    {
      const cs = plan.summit?.carve, cp = plan.peak?.carve;
      if (cs || cp) land.setCarve((x, z, h) => { if (cs) h = cs(x, z, h); if (cp) h = cp(x, z, h); return h; });
    }
    zones = createZones(CONFIG.seed, CONFIG.world.playRadius, land, plan);
    terrain = createTerrain(app, CONFIG, CONFIG.seed, tex.ground, zones, land, plan);
    terrain.setCliffRock(tex.rock?.diffuse);   // 崖は岩を横から貼る（2026-12-19）
    // 川の水面と滝（world/water.js）
    water = createWater(app, land, terrain);
    obstacles = createObstacles(terrain.heightAt);   // 地面の高さ：地下の洞窟の中にいる人には、地上の木や家を当てない
    // 外周の柵は無くした（2026-11-14。利用者の指示：周りの山が端になる。通れない仕組みは今までどおりの見えない円）
    // 木：Tripo AI の模型。読み込めなかったときは仮の木
    trees = treeModels
      ? createModelTrees(app, CONFIG, CONFIG.seed, terrain, obstacles, treeModels, zones)
      : (createTrees(app, CONFIG, CONFIG.seed, terrain, obstacles, tex.bark), null);
    // 森の小物（岩・切り株・落ち枝・シダ・草）：Poly Haven の模型。読み込めなかったときは仮の岩と草
    if (propTypes) {
      props = createProps(app, CONFIG, CONFIG.seed, terrain, obstacles, propTypes, zones, { fixed: [...land.cave.mouthRocks(), ...land.cave.skyRocks(), ...(land.spring?.rocks() || []), ...(plan.summit?.rocks() || []), ...(plan.peak?.rocks() || [])] });   // 中嶽の崖の大岩（2026-12-21）   // 洞窟の口と天坑のふちの岩（world/cave-plan.js）・湧泉の岩（world/landform.js）
    } else {
      createRocks(app, CONFIG, CONFIG.seed, terrain, obstacles, tex.rock);
      createGrass(app, CONFIG, CONFIG.seed, terrain, obstacles);
    }
    // 城と村（南西のエリア）。建物の当たり判定も登録するので、地面の草より先に作る
    // 歩ける床（地面のほかに、家の一階・二階の床と階段）
    floors = createFloors(terrain.heightAt);
    // 視線をさえぎる物（bot の目。game/sight.js）：家・柵・木の幹・岩など。大草原の背の高い草も、低い所の視線をさえぎる
    const grassAt = zones ? (x, z) => { const p = zones.weights(x, z).prairie; return p > 0.35 ? 1.25 * Math.min(1, p) : 0; } : null;
    sight = createSight(terrain.heightAt, {
      grassAt,
      openAt: (x, y, z) => land.cave.voidAt(x, y, z) || !!land.bunker?.voidAt(x, y, z),   // 地面の下でも、洞窟と地下壕の空いた所は見通せる（中どうしは見える。岩はさえぎる）
    });
    for (const t of trees?.trunks || []) t.sight = sight.addCyl(t.x, t.z, t.r, terrain.heightAt(t.x, t.z) - 0.3, t.top);   // t.sight：切り倒した時に切り株の高さへ（game/wood.js）
    for (const b of props?.blockers || []) sight.addCyl(b.x, b.z, b.r, b.y0, b.y1);
    village = createVillage(app, CONFIG, terrain, obstacles, zones, floors, sight, plan, land);
    // 洞窟（world/cave.js。配置は world/cave-plan.js）：北西の岩山（風穴）の口から、マップの地下へ広がる。
    // 床・壁・天井の殻と、口の岩の面・口のまわりの細かい地面を作り、中の床と壁の当たり判定を登録する
    cave = createCave(app, land, { obstacles, floors, rockTex: tex.rock, seed: CONFIG.seed, terrain, waterMat: water.pondMaterial, riverMat: water.caveRiverMaterial });   // waterMat：天坑の下の池の水面
    // 垂冰窟（2026-12-20。world/spire.js。形は world/spire-plan.js）：北の段の縦穴と裂け目の岩の壁・細かい地面・底の池・凍った岩の針。
    //   石段と古蹟の石は村の入れ物（world/ruins.js。createVillage が作る）
    spire = createSpire(app, land, { obstacles, terrain, sight, rockTex: tex.rock, waterMat: water.lakeMaterial, seed: CONFIG.seed });
    // 垂冰の庇（2026-12-21。world/peak-works.js）：中嶽の道の外の縁から張り出す岩の板と、下に垂れる氷柱の棘。門・胸壁・角樓は村の入れ物
    peakRock = createPeakRock(app, { peak: plan.peak, terrain, floors, sight, rockTex: tex.rock, seed: CONFIG.seed });
    // 地下壕（2026-12-20。world/bunker.js）：入口の切り通しの細かい地面と、点いたままの灯り（光の板・カメラに近い 4 つだけ本物の光）。
    //   コンクリートの形は村の入れ物（createVillage が作る）
    bunker = createBunker(app, land, { terrain, lamps: [...(village.bunker?.lamps || []), ...(village.base?.lamps || []), ...(village.caveWorks?.lamps || [])] });   // 廢營の灯りも一緒に描く
    // 造獸所（2026-12-21。world/lab.js。地下壕の下の 3 階）：窓のガラス・培養槽の液・巨槽の水と濁り・水門・巨槽の影。壁と家具は村の入れ物
    lab = village.bunker?.lab ? createLab(app, land, { water, made: village.bunker.lab }) : null;
    // 廢營（2026-12-20。world/base.js）：金網と鉄条網（透ける板）と、見張り塔の探照灯の光の筋（夜だけ）。柱・塔・兵舎は村の入れ物
    baseFx = createBaseFx(app, village.base);
    // 天祠の青白い火（祭壇・火の鉢・石燈）と、夜の鬼火（深い森・古蹟・天祠の台。render/spirit-fire.js。2026-12-20）
    spiritFire = createSpiritFire(app, { lamps: [...(village.summit?.lamps || []), ...(village.peak?.lamps || []), ...(village.caveWorks?.fires || [])], terrain, zones, plan, seed: CONFIG.seed });   // 中嶽の門の石燈と角樓の火の鉢（2026-12-21）も
    // 地面を覆う草（自分の周りだけ。短い草・穂・白い花・大草原の背の高い草）
    groundCover = grassTex ? createGroundCover(app, CONFIG, CONFIG.seed, terrain, obstacles, grassTex, zones) : null;
  }
  const player = createPlayer(app, CONFIG, terrain, obstacles, env.fogColor);
  player.setGround(floors.groundAt);
  player.water = terrain.waterAt;   // 川の中を歩く・泳ぐ（game/swim.js）
  // 三人称のカメラは、家の壁・床・屋根の向こうや、洞窟の壁や天井の外へ出ない（出ると、壁の中や岩の裏、外の地面が見えてしまう）。
  //   家：頭からカメラまでの線が、壁・床・屋根（bot の目をさえぎる物と同じ。game/sight.js）に当たらない所まで近づける
  //   洞窟：中にいる間だけ確かめる。壁・天井から 0.3 m より中の、空いた所だけに置ける
  player.noSlope = (x, z) => !!land.cave.patchAt(x, z);   // 洞窟の口のまわりでは、坂の速さの決まりを使わない（口の後ろは岩山の崖）
  player.cameraClear = (x, y, z, from = null) => {
    const cp = player.position;
    const fy = cp.y ?? terrain.heightAt(cp.x, cp.z);
    const p0 = from || [cp.x, fy + 1.6, cp.z];
    // 頭（from）からカメラまでの線と、カメラのまわりの余白（後ろへ 0.3 m・左右へ 0.22 m・上へ 0.2 m）まで、何にも当たらないか
    // （壁・床・屋根・家具・木の幹・岩・杭。地面と草は見ない：地面は player/controller.js が別に確かめる）
    const dx = x - p0[0], dz = z - p0[2], dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl;
    const pts = [[x, y, z], [x + ux * 0.3, y, z + uz * 0.3], [x - uz * 0.22, y, z + ux * 0.22], [x + uz * 0.22, y, z - ux * 0.22], [x, y + 0.2, z]];
    for (const q of pts) if (sight.blocked(p0, q, { solidsOnly: true })) return false;
    // 天坑の縦穴を落ちている間：カメラは縦穴の中だけ（壁の外へ出ると、岩の裏や地面の下が見える）
    if (player.falling && land.cave.inShaft(cp.x, cp.y, cp.z)) return land.cave.inShaft(x, y, z, 0.4);
    // 教会の隠し扉の梯子に掴まっている間：カメラは縦穴の中か、教会の床より上（縦穴の壁の外の岩や地面の下が見えないように）
    if (player.ladder) { const K = land.cave.crypt; return K.top === null || y > K.top - 0.3 || land.cave.inCryptShaft(x, z, y, 0.15); }
    // 地下壕の中（2026-12-20）：通路・部屋・縦穴の空いた所だけ（壁・天井から 0.25 m より中）。縦坑舎の中はふつうの家と同じ（壁は視線の箱）
    if (land.bunker && land.bunker.inside(cp.x, cp.z, cp.y) > 0.3) return land.bunker.camOk(x, y, z);
    if (land.cave.inside(cp.x, cp.z, cp.y) < 0.3) return true;
    const q = land.cave.at(x, z);
    return !!q && q.d < -0.3 && y > q.floor + 0.25 && y < q.ceil - 0.3;
  };
  // 茂み・若木の葉（目の高さをふさぐ）：頭から見て線が葉を通るか（2026-12-05。致命攻撃のカメラが手前の茂みに隠れたため。render/crit-show.js）。
  //   cameraClear は葉を見ない（ふだんのカメラは、茂みに入っても止めずに透かして見る）。4 m の升目に分けて、線の近くだけ調べる
  const leafCells = new Map(), LEAF = 4, leafKey = (i, j) => i * 4096 + j;
  for (const name of ['bush', 'sapling']) {
    const crown = treeModels?.types?.[name]?.meta?.crownRadius ?? 1;   // 葉の広がりの半径（大きさ 1 の時。assets/trees_blender/trees.json）
    for (const p of trees?.placements?.[name] || []) {
      const d = p.mat.data, s = Math.hypot(d[0], d[1], d[2]);   // 置いた大きさ（0.8〜1.2）
      const k = leafKey(Math.floor(p.x / LEAF), Math.floor(p.z / LEAF));
      if (!leafCells.has(k)) leafCells.set(k, []);
      leafCells.get(k).push({ x: p.x, z: p.z, r: crown * s * 0.9 });
    }
  }
  player.grassAt = tallGrassAt(zones);   // 背の高い草の穂先の高さ（m。まばらなら 0。world/ground-cover.js）。致命攻撃のカメラが草に埋もれないように
  // 線が茂み・若木の葉の中を通る長さ（m。通らなければ 0）。致命攻撃のカメラが、どこからも葉がかかる時に、いちばん葉の少ない向きを選べるように長さで返す
  player.leafy = (x0, z0, x1, z1) => {
    const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1, L = Math.sqrt(L2);
    let len = 0;
    for (let i = Math.floor((Math.min(x0, x1) - 1.2) / LEAF); i <= Math.floor((Math.max(x0, x1) + 1.2) / LEAF); i++) {   // 葉の半径は 1.2 m まで
      for (let j = Math.floor((Math.min(z0, z1) - 1.2) / LEAF); j <= Math.floor((Math.max(z0, z1) + 1.2) / LEAF); j++) {
        for (const b of leafCells.get(leafKey(i, j)) || []) {
          // 線（0〜1）が円に入る所と出る所
          const u = ((b.x - x0) * dx + (b.z - z0) * dz) / L2;
          const ex = x0 + dx * u - b.x, ez = z0 + dz * u - b.z, h2 = b.r * b.r - (ex * ex + ez * ez);
          if (h2 <= 0) continue;
          const w = Math.sqrt(h2) / L, a = Math.max(0, u - w), c = Math.min(1, u + w);
          if (c > a) len += (c - a) * L;
        }
      }
    }
    return len;
  };
  // 時間帯（朝・昼・夕暮れ・深夜）。霧の色が変わったら、空の無い所の背景色も合わせる
  env.onFogColor = (c) => { player.camera.camera.clearColor = c; };
  const timeOfDay = createTimeOfDay(app, env, CONFIG, player.camera);
  if (!arenaWorld) fogSea = createFogSea(app, { terrain, timeOfDay });   // 霧の海と流れる霧（訓練場には無い）
  if (!arenaWorld) fogBanks = createFogBanks(app, { terrain, timeOfDay, floors });   // 所々の腰の高さの霧溜まりと、山にかかる雲（2026-12-22・12-26。訓練場には無い）
  if (fogBanks) coldSmoke = createColdSmoke(app, { ground: fogBanks.ground, timeOfDay, land, plan, zones, windDeg: CONFIG.wind.direction });   // 冷気の煙（2026-12-26。洞窟の口・垂冰窟の縁・鐵扉の下・古蹟・天祠・くぼみから地面を這う。2026-12-27：村と森にも・湧いたり止んだり・風に乗る）
  // 太陽（月）が直接見えるか：地面の起伏・建物と物（bot の目と同じ形。家・教会・岩・車・木の幹など）・木の葉で調べる（2026-11-22）
  const skyOcclusion = createSkyOcclusion({
    canopies: trees?.canopies || [], trunks: trees?.trunks || [], heightAt: terrain.heightAt, sight, reach: CONFIG.atmosphere.sightReach,
  });
  const sunGlare = createSunGlare(player.camera, env.sun, timeOfDay, { occlusion: skyOcclusion });
  // 太陽と月の円盤・木漏れ日の光の筋、空気の中の塵・舞い落ちる葉・蛍
  const skyLights = createSkyLights(app, player.camera, env.sun, timeOfDay, {
    canopies: trees?.canopies || [], heightAt: terrain.heightAt, zones, farClip: CONFIG.atmosphere.farClip, occlusion: skyOcclusion,
  });
  const air = createAirParticles(app, player.camera, timeOfDay, { heightAt: terrain.heightAt, zones, sun: env.sun });
  // 環境音（風・葉・鳥・虫・カラス）。音は試合を始めるボタンを押したときから出る（iPad の決まり）。
  // 録音の音のファイルは、今のうちに裏で取りに行く
  loadSounds();
  const ambience = createAmbience({ timeOfDay, wind, zones, land, falls: water.falls || [] });   // 滝の音は 4 つとも（2026-12-20）
  let indoorK = 0;
  const touchLayer = document.getElementById('touch-layer');
  const input = createInput(touchLayer, document.getElementById('stick'), CONFIG);
  const stats = createStats(app, CONFIG.showStats, CONFIG.qualityName);
  // 大廳（試合の前）：松明の灯る石の広間。題の画面の後ろから出し、試合が始まると片付けて森のカメラに戻す
  hall = createHall(app, CONFIG);
  window.__hall = hall;   // 確認用（自動テストから、大廳の人物に動きを流して姿を撮るため）
  hall.setActive(false);
  player.camera.enabled = false;   // 題の画面・大廳の間は、森のカメラで描かない

  // 開戰の前後の流れ（利用者の指示 2026-11-14）：相手を探す画面（ui/matching.js）→ マップの紹介（render/intro.js）→
  // 棺桶の中から始まり、蓋を開けて出ると操作できる（render/coffin.js）
  const matching = createMatching();
  const intro = arena ? null : createIntro({ camera: player.camera, land, plan, terrain, zones });   // 訓練場はマップの紹介をしない
  const coffins = createCoffins(app, { material: village?.materials?.wood || null, groundAt: (x, z) => floors.groundAt(x, z), camera: player.camera });
  const IDLE = { attack: false, left: false, dodge: false, use: false, moveX: 0, moveY: 0 };

  // 今どこか：lobby（題の画面・大廳）→ intro（マップの紹介）→ coffin（棺桶の中）→ play（試合）。教練と ?intro=0 は lobby から play へ
  let stage = 'lobby', session = null, deepK = 0, caveK = 0, spireK = 0, bunkerK = 0, lampK = 0;
  app.on('update', (dt) => {
    // 題の画面・大廳にいる間は、その 3D だけを動かす（森は描かず、動かさない。森の音も止める）
    const lobbyOn = hall.active || titleScene.active || stage === 'lobby';
    ambience.setMuted?.(lobbyOn);
    if (lobbyOn) { hall.update(dt); stats.update(dt); return; }
    // マップの紹介・棺桶の中：カメラだけを動かす（プレイヤーの操作と試合の計算は、棺桶から出るまで止めておく）
    if (stage === 'intro') intro.update(dt);
    else if (stage === 'coffin') coffins.update(dt);
    else {
      const frame = input.read();
      player.update(dt, frame);
      session?.update(dt, frame || IDLE);
    }
    trees?.update(dt, player.camera.getPosition(), player.camera.forward);
    groundCover?.update(dt, player.camera.getPosition(), player.camera.forward);
    props?.update(dt, player.camera.getPosition(), player.camera.forward);
    wind.update(dt);
    // 街灯（world/roadside.js）：夕方に点き始め、夜は明るく。朝と昼は消す
    const lampWant = timeOfDay.current === 'night' ? 1 : timeOfDay.current === 'dusk' ? 0.6 : 0;
    lampK += (lampWant - lampK) * Math.min(1, dt * 0.8);
    village.roadside?.update(dt, lampK);
    village.landmarks?.update(dt, lampK);   // ガソリンスタンドの屋根の灯（world/landmarks.js）
    { const cp = player.camera.getPosition(); village.interior?.update(dt, lampK, cp.x, cp.y, cp.z); }   // 家の中の点いたままの灯り・テレビ（world/house-life.js）
    { const cp = player.camera.getPosition(); village.items?.update(dt, cp.x, cp.z); }   // 村の小物：近くの物だけ描く（world/village-items.js）
    // 深い森の中は霧が濃く暗い（遠くは見えないので、木も近くだけ描く）
    const cp = player.camera.getPosition();
    const deep = zones ? zones.weights(cp.x, cp.z).deep : 0;   // 訓練場には森が無い
    deepK += (deep - deepK) * Math.min(1, dt * 1.5);
    // 洞窟の中は暗い（奥ほど暗いのは洞窟の頂点の色。ここは空と太陽の光を弱くする。岩山の上にいるときは外）
    const inCave = land.cave.inside(cp.x, cp.z, cp.y);
    // 天坑の下は、天井の穴から空の光が入るので、暗さを弱める（穴の真下で半分ほど。world/cave-plan.js の skyLight）
    const caveDark = inCave * (1 - 0.5 * land.cave.skyLight(cp.x, cp.z));
    caveK += (caveDark - caveK) * Math.min(1, dt * 2);
    cave.update(dt, cp, Math.max(inCave, caveK), 1 - lampK);   // 近くの洞窟の殻だけ描く。天坑の光の筋は昼ほど濃い
    // 洞窟の中は霧も薄くする（霧の色は明るいので、奥が明るく光って見えてしまう）。塵・落ち葉・光の筋・太陽のまぶしさは出さない
    // マップの紹介の間は、遠くまで見えるように霧を薄くする（render/intro.js の fog）
    // 垂冰窟の縦穴の中は、深いほど空と太陽の光が弱い（上は空へ開いているので、洞窟より明るい。world/spire-plan.js の dark）。霧は少しだけ薄く
    spireK += ((land.spire?.dark(cp.x, cp.y, cp.z) ?? 0) - spireK) * Math.min(1, dt * 2);
    const darkK = Math.max(caveK, spireK);
    // 地下壕の中（world/bunker-plan.js の dark）：岩とコンクリートの下なので、空と太陽の光はほとんど届かない（中は点いたままの灯りで照らす）。霧も薄く
    bunkerK += ((land.bunker?.dark(cp.x, cp.y, cp.z) ?? 0) - bunkerK) * Math.min(1, dt * 2);
    bunker?.update(dt, cp.x, cp.y, cp.z, lampK);
    lab?.update(dt, cp.x, cp.y, cp.z);
    baseFx?.update(dt, lampK, cp);
    spiritFire?.update(dt, lampK, player.camera);
    const shutK = Math.max(caveK, bunkerK);
    updateDarkSky(dt);   // 雲を風で流す（world/dark-sky.js）
    updateHeightFog(dt);   // 霧のむらを風で流す（world/height-fog.js）
    fogSea?.update(dt, player.camera, shutK);   // 霧の海（高い所から見下ろす時）と、夜の足もとを流れる霧（render/fog-sea.js）
    // 霧溜まりと山の雲（render/fog-banks.js）：洞窟・地下壕・縦穴の中では出さない。紹介の映像の間は薄く
    fogBanks?.update(dt, player.camera, Math.max(shutK, Math.min(1, spireK * 3)), stage === 'intro' ? 0.35 : 1);
    coldSmoke?.update(dt, player.camera, Math.max(shutK, Math.min(1, spireK * 3)));
    timeOfDay.setLocal({ fog: (1 + 1.3 * deepK) * (1 - 0.85 * shutK) * (1 - 0.4 * spireK) * (stage === 'intro' ? intro.fog : 1), light: (1 - 0.35 * deepK) * (1 - Math.max(0.5 * darkK, 0.6 * bunkerK)), sun: 1 - Math.max(0.7 * darkK, 0.92 * bunkerK), fx: 1 - shutK });
    trees?.setDrawDistance?.(CONFIG.world.drawDistance * (1 - 0.45 * deepK));
    timeOfDay.update(dt);
    sunGlare.update(dt);
    skyLights.update(dt);
    water.update(dt, player.camera);   // 川のさざ波・滝の筋を流し、滝壺のしぶきをカメラへ向ける
    air.update(dt);
    // 音：聞く人の位置と向き。家の中では外の音がこもる
    const inside = Math.max(village?.insideHouse?.(cp.x, cp.z) && player.position.y > terrain.heightAt(cp.x, cp.z) + 0.25 ? 1 : 0, caveK, bunkerK);   // 家の中・洞窟・地下壕の中は外の音がこもる
    indoorK += (Math.max(inside, session?.underwater ? 1 : 0) - indoorK) * Math.min(1, dt * 3);   // 水の中でも外の音がこもる
    audio.setListener(cp.x, cp.y, cp.z, player.yaw, indoorK);
    ambience.update(dt);
    stats.update(dt);
  });

  // （描き始めは、題の画面の背景を作った直後。上の boot の始め）

  // 木の近く用（精細な形）は、起動後に裏で読み込む
  if (trees) startLoadingNear(app, treeModels, (name) => trees.enableNear(name));
  // 地面に混ぜる草地と落ち葉の画像も、起動後に裏で読み込む（届くまでは土の画像だけ）
  if (!arena) {
    Promise.all([loadDiffuse(app.graphicsDevice, 'aerial_grass_rock', CONFIG.quality), loadDiffuse(app.graphicsDevice, 'forest_leaves_02', CONFIG.quality)])
      .then(([grass, litter]) => terrain.setGroundTextures(grass, litter));
  }

  // 確認用（自動テストから状態を読むため）
  window.__forest = { app, player, obstacles, terrain, trees, props, wind, timeOfDay, zones, groundCover, village, skyLights, skyOcclusion, air, floors, sight, land, water, plan, cave, spire, peakRock, bunker, lab, baseFx, spiritFire, fogSea, fogBanks, coldSmoke, intro, coffins, arena: arenaWorld,
    get stage() { return stage; } };

  // 設定のうち森に関わる分（視点）。変わるたびに反映する
  applyWorld = (st = settings) => {
    // 視點：一人称か三人称（利用者の指示 2026-11-13。設定・左上の目のボタン・PC の V で切り替える。?view=third でも三人称）
    // 魔物を操作している間も、英雄と同じく切り替えられる（2026-12-06。前は三人称だけ）
    const view = CONFIG.view === 'third' || st.view === 'third' ? 'third' : 'first';
    player.setThirdScale(session?.cameraScale ?? 1);   // 小さい魔物（鎖童）は、カメラも低く近く
    player.setViewMode(view);
    session?.showMyBody(view === 'third');
  };
  // 左上の目のボタン・V キー：一人称 ↔ 三人称
  const toggleView = () => { settings.view = settings.view === 'third' ? 'first' : 'third'; settings.save?.(); applyWorld(settings); };
  const viewBtn = document.getElementById('view-btn');
  viewBtn.innerHTML = ICONS.eye;
  viewBtn.addEventListener('click', toggleView);
  window.addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && session) toggleView(); });
  applyWorld(settings);

  // 音：iPad は指で触ったときにしか音を出し始められない。試合を始めるボタンで出し、
  // 裏から戻ったなどで止まっていたら、次に画面に触れたときに再び出す
  // （iPad の Safari は指を離したとき＝click でしか許さないので click で受ける。曲が断られていたら、ここで流し直す）
  document.addEventListener('click', () => { if (!audio.ready) audio.unlock(); music.unlock(); }, true);
  titleScreen.ready(async (myChar, loadout) => {
    audio.unlock();
    input.reset();
    // 相手を探す画面：相手の顔ぶれを先に決めて、枠が埋まっていくのを見せる（「歸」で、開戰の前の画面へ戻る）。教練には無い
    const lesson = loadout?.tutorial || null;
    const training = !!(arena && loadout?.training);   // 訓練場（2026-12-12）：相手は訓練場の中で選ぶ（match-session.js の training）
    const staged = !lesson && !training && CONFIG.intro !== 'off';
    let roster = lesson || training ? null : planRoster(myChar);
    // マルチ（2026-12-03）：親は同じ合言葉の子を待ち、空いた枠を bot で埋める。子は親を探して加わり、親の顔ぶれで始める。
    //   親か子かと合言葉は、大廳の戰鬥の「相手」で選ぶ（2026-12-13。loadout.net）。URL の ?net=・?room= があればそちら（試験用）
    let net = null;
    const netPick = CONFIG.net ? { role: CONFIG.net, room: CONFIG.room } : loadout?.net || null;
    if (netPick && !lesson && !training) {
      const transport = createTransport({ room: netPick.room, relay: CONFIG.relay });   // 別々の iPad は中継を通す（net/transport.js。今は無料の公開の中継）
      const lo = { main: loadout?.main, side: loadout?.side, shield: loadout?.shield };
      const where = { room: netPick.room, mode: loadout?.mode, map: loadout?.map, link: transport };
      if (netPick.role === 'host') {
        const lobby = createHostLobby(transport, { char: myChar, loadout: lo, name: getName() });
        const got = await matching.runHost(lobby, { ...where, quick: CONFIG.intro !== 'on',
          fill: (people) => planRoster(myChar, 3 - people.length, people.map((p) => p.char)) });
        if (!got) { transport.close(); return false; }
        roster = [...got.people.map((p) => ({ char: p.char, name: p.name, peer: p.peer, loadout: p.loadout })), ...got.bots];
        net = { role: 'host', transport };
      } else {
        const start = await matching.runGuest((onLobby) => joinLobby(transport, { char: myChar, loadout: lo, name: getName() }, { onLobby }), { ...where, myChar, selfId: transport.id });
        if (!start) { transport.close(); return false; }
        net = { role: 'guest', transport, start };
      }
      matching.moving();
    } else if (staged) {
      const ok = await matching.run([{ me: true, name: L.you, char: myChar }, ...roster], { mode: loadout?.mode, map: loadout?.map, quick: CONFIG.intro === 'quick' });
      if (!ok) return false;
      matching.moving();   // ここからは戻れない（人物の模型を読み込んで、戦場へ移る）
    }
    session = await startPracticeMatch({
      roster, staged, net,
      app, config: CONFIG, terrain, obstacles, player, myChar, loadout, timeOfDay, zones, buildings: [...(village?.footprints || []), ...(cave?.footprints || [])],
      trees: trees?.canopies || [],
      trunks: trees?.trunks || [],   // 木の幹（火炎の人が触れると火が移る。game/combat.js）
      groundAt: floors.groundAt, insideHouse: village?.insideHouse, hides: village?.hides || [], covers: village?.covers || [], furniture: village?.furniture || null, sight,
      houses: village?.houses || [],   // 家の一覧（貫く矢・嵐の大矢で壁に穴を開ける。world/arrow-holes.js）
      villageMaterials: village?.materials || null,   // 村の質感（嵐の大矢の大きな穴を描かない。world/arrow-holes.js）
      doors: village?.doors || null,   // 家の扉（開け閉めできる。world/doors.js）
      forest: trees || null,   // 切り倒せる木（world/trees.js の fellable・fell・shake。game/wood.js）
      church: village?.landmarks?.church || null,   // 教会の隠し扉の石板と梯子（world/church.js）
      labGate: lab?.gate || null,   // 造獸所の水門の台（world/lab.js）
      gates: village?.bunker?.gate ? [village.bunker.gate] : [],   // 地下壕の入口の鉄の戸（閉じている。壊せる。world/bunker.js。2026-12-22）
      plan,   // 村の配置（クリーチャーの出る所：畑・家・教会・広場。world/villages.js）
      creatures: CONFIG.creatures,
      debug: CONFIG.debug,
      tutorial: loadout?.tutorial || null,   // 教練（大廳の「教練」から。game/tutorial.js）
      training: training && { keep: loadout?.trainKeep || null },   // 訓練場（大廳の「訓練場」から。game/training.js）。keep：人物を替えて読み込み直す前に選んでいた物
      // フェーズの長さ：URL の ?phase= があればそれ、無ければ設定画面の「テスト用」。教練では時間で刻が進まない
      phaseDuration: loadout?.tutorial || training ? 1e6 : CONFIG.phaseDuration ?? null,   // 刻の長さ（短くして確かめる時は URL の ?phase=秒）
    });
    // 大廳を片付けて、森のカメラに戻す
    hall.setActive(false, player.camera);
    hall.clear();
    music.stopAll({ fade: 2.5 });
    document.body.classList.remove('in-hall');
    window.__forest.session = session;
    applyWorld(settings);
    // 設定に「退出」（大廳へ戻る）を出す。教練の間も出る。進刻（次の刻へ）は試合の間だけ（マルチの子は試合を計算しないので出さない）
    settings.onSkip = () => session?.debugAction?.('skip');
    settings.setInMatch?.(true, { skip: !loadout?.tutorial && !training && net?.role !== 'guest' });
    const enter = () => {
      touchLayer.hidden = false;
      document.getElementById('hud').hidden = false;
      input.reset();
      stage = 'play';
    };
    if (!staged) { matching.close(); enter(); return true; }   // マルチの ?intro=0 は索敵の画面を出しているので閉じる
    // マップの紹介 → 棺桶の中 → 蓋を開けて出る → 操作できる（この間、試合の時間は進まない。相手も棺桶の中で待つ）
    coffins.place(session.fighters.map((f) => ({ x: f.x, z: f.z, yaw: f.yaw, isPlayer: f.isPlayer })));
    groundCover?.setClear(session.fighters.map((f) => ({ x: f.x, z: f.z, r: 1.5 })));   // 棺桶の中と、開いた蓋の下には草を生やさない
    document.getElementById('lobby').hidden = true;
    stage = 'intro';
    const introShow = intro.play();
    matching.close();
    (async () => {
      await introShow;
      stage = 'coffin';
      const cam = player.camera;
      await coffins.play({
        // 立ち上がった後の目の位置と向き：プレイヤーのカメラを 1 回動かして読む（一人称・三人称のどちらでも、そこへつながる）
        endPose: () => { input.reset(); player.update(1 / 60, input.read()); return { pos: cam.getPosition().clone(), rot: cam.getRotation().clone() }; },
        onOpen: () => session.sfx.coffin?.(session.me),
      });
      session.begin();
      enter();
    })().catch((err) => { console.error(err); session.begin(); enter(); });   // 途中で何か起きても、試合は始められるように
    return true;
  });
}

// 古いファイルが混ざっていたら、取り直して読み込み直す（そのときは起動しない）
if (!(await refreshIfStale(BUILD))) boot().catch((err) => {
  console.error(err);
  titleScreen.fail(`起動エラー: ${err && err.message ? err.message : err}`);
});
