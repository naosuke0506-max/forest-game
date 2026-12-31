// 練習モードの試合：あなた＋bot 3 体。試合の計算（game/）と、見た目・画面（render/・ui/）をつなぐ
import { cleanName } from './core/profile.js';
import * as pc from 'playcanvas';
import { bankVisibility } from './world/height-fog.js';
import { CHARACTERS, BOT_NAMES, WEAPONS, AREA_RADIUS, ARMS, MUTATIONS, SHIELD_SKILLS, SHIELD_MOVES, SPRINT, DASH, MIRACLES, ELEMENTS, CONTROL } from './game/data.js';
import { selectedMiracle, miraclesOf, miracleCool } from './game/miracles.js';
import { createMinimap } from './ui/minimap.js';
import { ZONE_NAMES } from './world/zones.js';
import { TIMES } from './world/time-of-day.js';
import { createFighter, createMatch, randomLoadout } from './game/match.js';
import { createBot } from './game/bot.js';
import { createLandRoute } from './game/land-route.js';
import { createCombat } from './game/combat.js';
import { createWood } from './game/wood.js';
import { createWoodFx } from './render/wood-fx.js';
import { createRandom } from './core/random.js';
import { createFighterView } from './render/fighter-view.js';
import { loadCharacterModel, createCharacterView } from './render/character-view.js';
import { createCageView } from './render/cage-view.js';
import { loadWeaponModels, createWeaponModel } from './render/weapons.js';
import { loadBallChain } from './render/ball-chain.js';
import { createViewModel } from './render/viewmodel.js';
import { createProjectileViews } from './render/projectiles.js';
import { createHud } from './ui/hud.js';
import { createHiding } from './game/hiding.js';
import { createCover } from './game/cover.js';
import { L } from './ui/labels.js';
import { createSfx, wireSounds } from './audio/sfx.js';
import { ICONS, weaponIconOf } from './ui/icons.js';
import { createSenses } from './game/senses.js';
import { stanceButton, stanceSpeed, canRun, stanceShape, resetStance } from './game/stance.js';
import { swimSpeed, toggleDive } from './game/swim.js';
import { holdsFacing } from './game/movement.js';
import { KITS, JUST, specialOf, specialSlot, SPECIAL } from './game/kits.js';
import { CHAIN_LEN } from './game/chains.js';
import { STANCES, BODY_TURN } from './game/data.js';
import { ultOf, elementOf, ultLeft } from './game/ultimate.js';
import { hasControl, controlCool, controlCd } from './game/controls.js';
import { createHeatVision } from './render/heat-vision.js';
import { createUltDust } from './render/ult-dust.js';
import { createUltFx } from './render/ult-fx.js';
import { createUltShow, mixColor } from './render/ult-show.js';
import { createCritShow } from './render/crit-show.js';
import { createBlinkScreen } from './ui/blink.js';
import { createUltHeroFx } from './render/ult-hero-fx.js';
import { crestSvg } from './ui/crests.js';
import { createMiracleFx } from './render/miracle-fx.js';
import { createBloodMarks } from './render/blood.js';
import { createCurseFx } from './render/curse-fx.js';
import { createZealFx } from './render/zeal-fx.js';
import { createTorchFx } from './render/torch-fx.js';
import { createVineFx } from './render/vine-fx.js';
import { createArrowHoles } from './world/arrow-holes.js';
import { LESSONS, createTutorBot, createTutorState } from './game/tutorial.js';
import { createTutorPanel } from './ui/tutor-panel.js';
import { returnToHall, enterArena } from './core/resume.js';
import { createLanterns } from './render/lantern.js';
import { createTimeGate } from './ui/time-gate.js';
import { createLockOn } from './game/lockon.js';
import { createPadHud } from './ui/pad-hud.js';
import { createNetHost } from './net/net-host.js';
import { createNetGuest } from './net/net-guest.js';
import { addCreaturePool, createCreatureDirector, becomeCreature } from './game/creatures.js';
import { createCreatureMinds } from './game/creature-ai.js';
import { CREATURES, CREATURE_RULES, TRAINING } from './game/data.js';
import { createChain, refill as trainRefill, elementOfChar, TRAIN_BEASTS } from './game/training.js';
import { createTrainingPanel } from './ui/training-panel.js';

const PLAYER_COLOR = '#ffd75e';
const BOT_COLORS = ['#e0574a', '#5aa6e0', '#7cc070'];

/**
 * 相手の顔ぶれを決める（開戰の前のマッチング画面 ui/matching.js に出すので、試合を作る前に決める）。
 * 自分と違う人物から選ぶ（毎回入れ替わる）。マルチでは、空いた枠の分だけ（net/lobby.js）
 * @returns {{ char: string, name: string, bot: boolean }[]}
 */
export function planRoster(myChar, count = 3, exclude = []) {
  // マルチ（2026-12-03）：人が選んだ英雄は、bot に使わない（exclude）
  const others = Object.keys(CHARACTERS).filter((c) => c !== myChar && !exclude.includes(c));
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  const names = [...BOT_NAMES];
  return Array.from({ length: count }, (_, i) => ({
    char: others[i % others.length], bot: true,
    name: names.splice(Math.floor(Math.random() * names.length), 1)[0],
  }));
}

/**
 * @param {object} ctx { app, config, terrain, obstacles, player, myChar, loadout, debug, phaseDuration }
 *   roster：相手の顔ぶれ（planRoster。無ければここで決める）
 *   staged：試合を作っても、すぐには始めない（マップ紹介 → 棺桶から出る、の後で begin() を呼ぶ。それまで update は呼ばれない）
 *   loadout：試合の前に選んだ武器 { main, side, shield }（game/data.js の LOADOUTS から。無ければキャラの最初の物）
 *   net：マルチ（2026-12-03。net/）。{ role: 'host', transport } ＝親（試合を計算する。roster の peer のある人は、ほかの人の iPad が動かす）・
 *        { role: 'guest', transport, start } ＝子（試合の計算はせず、親から届く様子を写す。start：親が決めた顔ぶれと出る場所）
 */
export async function startPracticeMatch({ app, config, terrain, obstacles, player, myChar, loadout = null, timeOfDay = null, zones = null, buildings = [], trees = [], groundAt = null, insideHouse = null, hides = [], covers = [], furniture = null, sight = null, debug = false, phaseDuration = null, houses = [], tutorial = null, doors = null, gates = [], church = null, labGate = null, roster = null, staged = false, trunks = [], villageMaterials = null, forest = null, net = null, plan = null, creatures: creaturesOn = true, training = false }) {
  const rng = createRandom(config.seed + 9000);

  // マルチ（2026-12-03）：親（host）は試合を計算し、ほかの人の体を、その人の iPad から届く操作で動かす。子（guest）は計算せず、親の様子を写す
  const isHost = net?.role === 'host', isGuest = net?.role === 'guest';
  const lesson = tutorial ? LESSONS[tutorial] : null;
  let fighters, me;
  if (isGuest) {
    // 子：親が決めた顔ぶれ（番号・名前・英雄・武器・出る場所）をそのまま使う。自分は「汝」
    const S = net.start;
    if (S.phaseDuration !== undefined) phaseDuration = S.phaseDuration;
    let ci = 0;
    fighters = S.fighters.map((e) => {
      const mine = e.peer === net.transport.id;
      const f = createFighter({ id: e.id, name: mine ? L.you : cleanName(e.name) || '旅人', char: e.char, isPlayer: mine, color: mine ? PLAYER_COLOR : BOT_COLORS[ci++ % BOT_COLORS.length], loadout: e.loadout });
      f.human = !!e.human;
      if (e.bot) f.bot = true;
      f.x = e.x; f.z = e.z; f.yaw = e.yaw;
      return f;
    });
    me = fighters.find((f) => f.isPlayer);
  } else {
    // 戦う人：あなた（0 番）と bot 3 体。bot は、あなたと違うキャラから選ぶ（毎回入れ替わる。planRoster）。bot の武器は、選べる物から乱数で選ぶ
    // マルチの親：roster の peer のある人は、ほかの人（その人の iPad が動かす。remote）
    const names = [...BOT_NAMES];
    fighters = [createFighter({ id: 0, name: L.you, char: myChar, isPlayer: true, color: PLAYER_COLOR, loadout })];
    // 教練（game/tutorial.js）：相手はその教練で決まった人物と動き。ほかは bot 3 体。
    // 訓練場（2026-12-12）：相手は英雄 1 人（道具の板で、ほかの英雄・魔物に替えられる）
    //   人物を替えて読み込み直した時（training.keep）は、前の相手の英雄で始める（魔物だった時は、始めてから呼ぶ）
    const keptHero = /^hero:/.test(training?.keep?.foe || '') && CHARACTERS[training.keep.foe.slice(5)] ? training.keep.foe.slice(5) : null;
    const firstFoe = keptHero || (myChar === 'polearm' ? 'shield' : 'polearm');
    const foes = lesson ? lesson.bots : training ? [{ char: firstFoe, name: CHARACTERS[firstFoe].name }] : (roster || planRoster(myChar));
    foes.forEach((b, i) => {
      const name = b.name || names.splice(Math.floor(rng.next() * names.length), 1)[0];
      fighters.push(createFighter({ id: i + 1, name, char: b.char, isPlayer: false, color: BOT_COLORS[i % BOT_COLORS.length], loadout: b.loadout || randomLoadout(b.char, () => rng.next()) }));
      const f = fighters.at(-1);
      if (isHost && b.peer) { f.remote = true; f.peer = b.peer; f.human = true; }
      else f.bot = true;   // bot（マッチング画面・順位に「bot」と書く。利用者の指示 2026-11-14）
    });
    me = fighters[0];
    // 魔物を操作する（2026-12-05。教練で耕屍を選んだ。③ で 1 號藥を飲んだ時も）：英雄の記録を、そのクリーチャーの体・技・体力にする（game/creatures.js）
    if (loadout?.creature && CREATURES[loadout.creature]?.play) becomeCreature(me, loadout.creature);
  }
  const match = createMatch({ fighters, rng, phaseDuration });
  // 訓練場（2026-12-12）：歩ける範囲は丸い場の中だけ（world/arena.js の石の壁の内側）
  if (training) { match.training = true; match.areaRadius = match.targetRadius = TRAINING.radius; }
  // クリーチャー（2026-12-04。game/creatures.js）：教練には出さない。入れ物は親と子で同じ物を作る（子は親の様子を写すだけ）。
  // 誦屍を操作している人がいれば、その人が呼ぶ屍の入れ物も作る（教練でも。2026-12-05）
  const summoners = fighters.filter((f) => f.creature && CREATURES[f.creature].summon).length;
  const waves = creaturesOn && !lesson && !training;
  // 訓練場：相手の魔物の入れ物を 1 つと、相手の誦屍が呼ぶ屍の入れ物
  if (waves || summoners || training) addCreaturePool(match, { waves, summoners: summoners + (training ? 1 : 0), train: !!training, crowd: training ? TRAINING.crowd : 0 });

  // 出現する場所：最初の範囲の中で、互いに 80m 以上離れ、木や岩から離れた所（子は、親が決めた場所）
  const spots = [];
  for (const f of isGuest || training ? [] : fighters) {
    let best = null;
    for (let k = 0; k < 200; k++) {
      const r = 6 + Math.sqrt(rng.next()) * (match.areaRadius - 30);   // 周りの山の斜面には出さない
      const a = rng.next() * Math.PI * 2;
      const p = { x: Math.cos(a) * r, z: Math.sin(a) * r };
      if (!obstacles.isFree(p.x, p.z, 3.5, true)) continue; // 木の幹や岩から 3.5m 以上（低い枝の中に出ないように）
      if (zones?.wet && zones.wet(p.x, p.z) > 0.05) continue;   // 川と岸には出さない
      if (zones?.caveArea && zones.caveArea(p.x, p.z) > 0) continue;   // 洞窟の中と切り通しには出さない
      if (terrain.heightAt(p.x, p.z) > 6 || (zones?.cliff && zones.cliff(p.x, p.z) > 0.05)) continue;   // 中嶽・北の段・天祠の山の上と崖には出さない（盆地の底だけ。2026-12-19）
      best = p;
      if (spots.every((s) => Math.hypot(s.x - p.x, s.z - p.z) > 80)) break;   // 広い森なので、最初は互いに遠く離す
    }
    spots.push(best || { x: 0, z: 0 });
    f.x = spots.at(-1).x; f.z = spots.at(-1).z;
    f.yaw = (Math.atan2(f.x, f.z) * 180) / Math.PI; // 森の中心を向く
  }
  // 訓練場：相手は場の真ん中（距離の輪の中心）で、こちらを向く。自分はその前 TRAINING.foeDist m
  if (training) {
    const foe = fighters[1];
    foe.x = 0; foe.z = 0; foe.yaw = 180;
    me.x = 0; me.z = TRAINING.foeDist; me.yaw = 0;
  }
  player.spawn(me.x, me.z, me.yaw);

  // 隠れ場所（村の家のベッドの下・タンスの中）
  const hiding = createHiding(hides);
  furniture?.reset();   // 前の試合で開けたままの扉を閉める
  // 家の扉（world/doors.js）：試合の始めは全部閉じている。教練では全部開けておく（教練の手順は、扉が開いている前提で作ってある）
  // 戦闘と bot
  // 壁裏隠れ（村の家の外の壁と中の壁に背を付ける）
  const cover = createCover(covers, { isFree: obstacles.isFree, groundAt: groundAt || ((x, z) => terrain.heightAt(x, z)) });
  // bot の目と耳（game/senses.js）：見える相手・聞こえた音で気づく。音を鳴らす出来事をつなぐ
  const senses = createSenses({ sight, heightAt: terrain.heightAt, fog: bankVisibility });   // 濃い霧の向こうは bot にも見えない（2026-12-22）
  // 燃える物（利用者の指示 2026-11-18：火炎の人が草・木に触れると火が移る）：木の幹（4 m の升目で探す）と、大草原の草（1.2 m の升目に寄せる）。家の中は燃えない
  const trunkGrid = new Map();
  for (const t of trunks) { const k = `${Math.floor(t.x / 4)},${Math.floor(t.z / 4)}`; if (!trunkGrid.has(k)) trunkGrid.set(k, []); trunkGrid.get(k).push(t); }
  const flammable = (x, z) => {
    if (insideHouse && insideHouse(x, z)) return null;
    const gx = Math.floor(x / 4), gz = Math.floor(z / 4);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const t of trunkGrid.get(`${gx + i},${gz + j}`) || []) if (!t.off && Math.hypot(t.x - x, t.z - z) < t.r + 0.8) return { kind: 'tree', x: t.x, z: t.z, top: t.top };   // off：切り倒された木
    }
    if (zones && zones.weights(x, z).prairie > 0.35) return { kind: 'grass', x: Math.round(x / 1.2) * 1.2, z: Math.round(z / 1.2) * 1.2 };
    return null;
  };
  // 土の上か（叢鬼が潜れる所。2026-12-06）：川・池の中・家の中・舗装と広場・橋や床の上（地面より高い）・洞窟の中（地面より低い）は潜れない。
  //   y：足の高さ（分からなければ null＝地面の上として調べる）
  const soilAt = (x, z, y = null) => {
    if (terrain.waterAt?.(x, z)) return false;
    if (insideHouse && insideHouse(x, z)) return false;
    if (plan?.pavedAt && plan.pavedAt(x, z) > 0.3) return false;
    if (plan?.ruins?.paved(x, z)) return false;   // 古蹟の石畳（2026-12-20）
    const h = terrain.heightAt(x, z);
    if (y != null && Math.abs(y - h) > 0.5) return false;
    if (y == null && groundAt && Math.abs(groundAt(x, z) - h) > 0.5) return false;   // 橋・床の上
    return true;
  };
  // 木の物を壊す（2026-12-12。game/wood.js）：扉・タンス・ベッド・木。壊れた形にする見た目は、扉・家具・木の部品と render/wood-fx.js（破片・家具を描かない）
  //   地下壕の入口の鉄の戸（2026-12-22。world/bunker.js の gate）も扉と同じに壊せる（種類 iron。破片と描かない所は wood-fx.js）
  const wood = createWood({
    doors: [...(doors?.doors || []), ...gates], spots: hides, trees: forest?.fellable || [],
    hooks: {
      door: (d) => (d.iron ? d.smash() : doors?.smash(d)),
      spot: (s) => furniture?.smash?.(s),
      tree: (t, e) => forest?.fell(t, e.dx ?? 0, e.dz ?? 1),
    },
  });
  const woodFx = createWoodFx(app, { materials: villageMaterials, groundAt: (x, z, y) => (groundAt ? groundAt(x, z, y ?? null) : terrain.heightAt(x, z)) });
  const combat = createCombat({ match, heightAt: terrain.heightAt, obstacles, groundAt, hiding, cover, senses, flammable, sight, soilAt, wood, waterAt: terrain.waterAt });   // waterAt：水に落ちたら傷を受けない（落ちた時の傷）
  // 親は combat の中で壊れた形にしてから知らせる（ここでは見た目だけ）。子は届いた知らせで壊れた形にする
  combat.on('woodBreak', (e) => { const it = wood.mark(e.kind, e.id, e); if (it) woodFx.burst(it, e); });
  combat.on('woodHit', (e) => {
    const it = wood.byKind[e.kind]?.[e.id];
    if (!it) return;
    woodFx.chip(it, e);
    if (e.kind === 'tree') forest?.shake(it.ref, e.dx ?? 0, e.dz ?? 1);
  });
  // 教練では、決まった所に置き（自分の近く・家の中・壁の前など）、動きの決まった相手にする（game/tutorial.js）
  const lessonCtx = () => ({
    me, bots: fighters.filter((f) => !f.isPlayer), hides, hiding, coverSegs: covers, houses, isFree: (x, z, r) => obstacles.isFree(x, z, r, true),
    insideHouse: insideHouse || null, heightAt: (x, z) => terrain.heightAt(x, z),   // 家の中か・地面の高さ（教練「奇跡・攻」が開けた所を探す）
    spawn: (x, z, yaw) => { player.spawn(x, z, yaw); me.x = x; me.z = z; me.yaw = yaw; me.y = player.position.y; },
  });
  if (lesson) {
    me.deathless = true;   // 教練では自分は倒れない（致命の一撃を受けても体力が戻り、やり直せる。game/combat.js の lethal）
    const foeFighters = fighters.filter((f) => !f.isPlayer);
    lesson.setup(lessonCtx());
    for (const f of foeFighters) if (!f.hidden) f.y = (groundAt || ((x, z) => terrain.heightAt(x, z)))(f.x, f.z, f.y ?? null);
  }
  if (training) for (const f of fighters) f.deathless = true;   // 訓練場：自分も相手も倒れない（体力が尽きると戻る）
  const bots = (isGuest ? [] : fighters.filter((f) => !f.isPlayer && !f.remote)).map((f, i) => (lesson ? createTutorBot(f, lesson.bots[i].role, me)
    : training ? createTutorBot(f, 'still', me, { real: true })
    : createBot(f, createRandom(config.seed + 100 + i), match.bodies)));   // bot の目と耳はクリーチャーも数える（近いものとだけ戦う。game/bot.js の wantsFight）
  const botOf = new Map(bots.map((b) => [b.fighter, b]));
  combat.on('swing', ({ fighter }) => senses.noise(fighter, 'swing'));
  let creatureMinds = null;   // クリーチャーの考え（下で作る）
  combat.on('hit', ({ attacker, target }) => { senses.noise(attacker, 'hit', target); botOf.get(target)?.alert(attacker); if (target.creature) creatureMinds?.alert(target, attacker); });
  combat.on('dodge', ({ fighter }) => senses.noise(fighter, 'dodge'));
  // 楯押：傷は無いが、押された人は押した人に気づく
  combat.on('shieldPushed', ({ attacker, target }) => { senses.noise(attacker, 'hit', target); botOf.get(target)?.alert(attacker); });
  combat.on('fire', ({ fighter }) => senses.noise(fighter, 'bow'));
  combat.on('searchStart', ({ fighter }) => senses.noise(fighter, 'search'));
  hiding.on('hide', ({ fighter }) => senses.noise(fighter, 'hide'));
  // マルチ（2026-12-03。net/）：親は子へ顔ぶれと出る場所をすぐ送る（子が模型の読み込みを、親と同じ頃に始められるように）。
  // 子は、親が選ばせる刻の報酬を親へ送る（選ぶのは親の計算）
  const netNote = (t) => hud?.addFeed(t);
  // クリーチャーも送る・受ける（match.bodies。出ていない入れ物は alive: false・dormant: true のまま送る）
  const netHost = isHost ? createNetHost({ transport: net.transport, fighters: match.bodies, match, combat, hiding, cover, spots: hides, onNote: netNote }) : null;
  const netGuest = isGuest ? createNetGuest({ transport: net.transport, fighters: match.bodies, me, match, combat, hiding, cover, doors, spots: hides, onNote: netNote }) : null;
  netHost?.sendStart({ phaseDuration, mode: loadout?.mode, map: loadout?.map, me });
  if (isGuest) match.chooseReward = (f, i) => { if (f === me) netGuest.chooseReward(i); };

  // 見た目
  // キャラの模型を読み込む。読み込めなかったキャラは、仮の人形で続ける（画面下に知らせを出す）
  const models = new Map();
  // 武器の模型：みんなの武器（持替の武器も）と楯
  const weaponsLoaded = loadWeaponModels(app, fighters.filter((f) => !f.creature).flatMap((f) => [f.primary, ...(f.sidearm ? [f.sidearm] : []), ...(f.shield ? ['shield'] : []), ...(f.left === 'miracle' ? ['talisman'] : [])]));
  const charIds = [...new Set(fighters.filter((f) => !f.creature).map((f) => CHARACTERS[f.char].model))];   // 魔物を操作している人は、英雄の模型を読まない
  // クリーチャーの模型（2026-12-04。assets/creatures/。data.js の CREATURES の look）・手に持つ道具・鎖童の鎖と鉄球。
  // 試合に出るかもしれない種類だけ読む（出る数は刻ごとに変わるので、入れ物のある種類は全部）
  // 誦屍が出るなら、呼ぶ屍（耕屍・斧屍）も読む（召喚の入れ物は、呼ぶ時に種類が決まる）
  //   訓練場の相手の魔物（と、その誦屍が呼ぶ屍）は、選んだ時に読む（訓練場の loadBeast）
  const creatureTypes = [...new Set([...(training ? [] : match.creatures), ...fighters.filter((f) => f.creature)].flatMap((c) => [c.creature, ...(CREATURES[c.creature].summon?.kinds || [])]))];
  const creatureModels = new Map();
  const creatureTools = creatureTypes.flatMap((t) => (CREATURES[t].look?.tools || []).map((x) => x.id));
  const chainLoaded = creatureTypes.some((t) => CREATURES[t].look?.chain) ? loadBallChain(app) : Promise.resolve(null);
  await Promise.all([weaponsLoaded, loadWeaponModels(app, creatureTools), ...charIds.map((id) =>
    loadCharacterModel(app, id).then((m) => models.set(id, m)).catch((err) => {
      console.warn(err);
      window.__showError?.(`キャラの模型を読み込めませんでした（仮の人形で続けます）: ${err.message}`);
    })), ...creatureTypes.map((t) =>
    loadCharacterModel(app, CREATURES[t].look.model, 'creatures').then((m) => creatureModels.set(t, m)).catch((err) => {
      console.warn(err);
      window.__showError?.(`クリーチャーの模型を読み込めませんでした（仮の人形で続けます）: ${err.message}`);
    }))]);
  let ballChain = await chainLoaded;   // 訓練場で鎖童を選んだ時に読むこともある
  const views = new Map(fighters.map((f) => {
    if (f.creature) return [f, creatureView(f)];   // 魔物を操作している人（教練の耕屍）
    const m = models.get(CHARACTERS[f.char].model);
    return [f, m ? createCharacterView(app, f, terrain, m) : createFighterView(app, f, terrain)];
  }));
  // 訓練場は「訓練場」と相手の名前（相手を替えると書き換える）
  const hudLabel = lesson ? ['教練', lesson.name] : training ? ['訓練場', `相手・${fighters[1].name}`] : null;
  const hud = createHud(match, me, { label: hudLabel, trial: !lesson && !training && phaseDuration && phaseDuration < 1e5 ? phaseDuration : null });   // 教練では残り時間の代わりに教練の名前
  document.getElementById('hud')?.classList.toggle('training', !!training);   // 訓練場：知らせは出す・順位は出さない（css の #hud.training）
  const padHud = createPadHud();   // コントローラーで遊ぶ間の右下の札（ui/pad-hud.js）
  // 試合の前に選んだ兵器・變異：その刻を越えたときに届く（中身はまだ無いので、今は知らせだけ）
  const arms = ARMS[loadout?.arms], mutation = MUTATIONS[loadout?.mutation];
  me.arms = null; me.potion = null;
  match.on('phaseStart', ({ phase }) => {
    if (!me.alive) return;
    if (arms && phase === arms.tier) { me.arms = loadout.arms; hud.addFeed(`兵器「${arms.name}」が届いた${arms.planned ? '（使う仕組みはこれから）' : ''}`); }
    if (mutation && phase === mutation.tier) { me.potion = loadout.mutation; hud.addFeed(`變異の藥「${mutation.name}」が届いた${mutation.planned ? '（飲む仕組みはこれから）' : ''}`); }
  });
  const minimap = createMinimap(document.getElementById('minimap'), { areaRadius: AREA_RADIUS, zones, buildings, heightAt: terrain.heightAt, trees, waterAt: terrain.riverAt || terrain.waterAt,
    bunker: terrain.land?.bunker || null, gate: gates[0] || null });   // 地下壕・造獸所の中は、その階の間取り（ui/bunker-map.js。2026-12-22）   // 地上の地図は川だけ（天坑の池は地下）
  // 別のエリアに入ったら、左の知らせに出す
  let zoneNow = zones ? zones.zoneAt(me.x, me.z) : null, zoneTimer = 0;
  // ボタン：絵と文字。右手・左手の文字をキャラに合わせる（左手：盾持ちは防御、ほかは強攻撃・持ち替え など）
  // ボタンの中身：絵・名前の札・（あれば）真ん中の秒。見た目は css/style.css の .act-btn（金の輪・色の面・札）
  const setBtn = (el, icon, label, num = '') => { el.innerHTML = `<span class="ab-icon">${icon}</span><span class="ab-label">${label}</span>${num !== '' ? `<span class="ab-num">${num}</span>` : ''}`; };
  // 待ち時間の影（時計回りに減る。--cd：残りの割合 0〜1）。1/50 刻みで、変わったときだけ書く
  const setCd = (el, k) => { const v = Math.round(Math.max(0, Math.min(1, k)) * 50) / 50; if (el._cd !== v) { el._cd = v; el.style.setProperty('--cd', v); } };
  const myKit = !me.creature ? KITS[me.char] : null;   // 英雄の技の表（game/kits.js。2026-12-28 の 2 回目）
  const leftBtn = document.getElementById('btn-left');
  if (myKit) {
    // 英雄は全員が防禦（楯の無い英雄は武器で受ける。3 割通る）
    leftBtn.hidden = false;
    setBtn(leftBtn, ICONS.shield, L.guard);
    leftBtn.classList.add('guard');
  } else {
    // 左手ボタンの無いキャラ（劍騎士）は、ボタンを出さない
    leftBtn.hidden = !me.left;
    if (me.left) setBtn(leftBtn, me.left === 'guard' ? ICONS.shield : me.left === 'switch' ? ICONS.switch : ICONS.heavy, CHARACTERS[me.char].leftLabel);
    leftBtn.classList.toggle('guard', me.left === 'guard');
  }
  // 強擊（英雄だけ）：押す＝強の連擊・長押し＝溜め（天翔弓聖は弓を引く＝射）
  const heavyBtn = document.getElementById('btn-heavy') || document.createElement('button');
  heavyBtn.hidden = !myKit;
  if (myKit) setBtn(heavyBtn, me.char === 'archer' ? ICONS.bow : ICONS.heavy, me.char === 'archer' ? L.shoot : L.heavy);
  setBtn(document.getElementById('btn-dodge'), ICONS.dodge, L.dodge);
  // 全速力（疾驅ボタン。data.js の SPRINT）：ready（使える）→ 押す → armed（動き出すのを待つ）→ 動き出す → on（time 秒の間、
  // スティックを倒すと全速力）→ cool（待ち時間）→ ready。もう一度押すか、疾驅攻撃をすると早く終わる。しゃがむ・伏せると使えない
  const sprintBtn = document.getElementById('btn-sprint');
  const sprint = { state: 'ready', left: 0 };
  let sprintShown = '';
  const showSprint = () => {
    const sec = sprint.state === 'on' || sprint.state === 'cool' ? Math.ceil(sprint.left) : 0;
    setCd(sprintBtn, sprint.state === 'cool' ? sprint.left / SPRINT.cooldown : 0);
    const key = `${sprint.state}${sec}`;
    if (key === sprintShown) return;
    sprintShown = key;
    setBtn(sprintBtn, ICONS.sprint, L.sprint, sec || '');
    for (const c of ['armed', 'on', 'cool']) sprintBtn.classList.toggle(c, sprint.state === c);
  };
  const endSprint = () => { if (sprint.state === 'on' || sprint.state === 'armed') { sprint.state = 'cool'; sprint.left = SPRINT.cooldown; } };
  combat.on('dashAttack', ({ fighter }) => { if (fighter === me) endSprint(); });
  showSprint();
  // 必殺ボタン（利用者の指示 2026-11-25。game/ultimate.js。PC は G）：英雄の紋と属性の色。使える間は英雄の色に脈打ち、右上に残りの回数。
  // 使い切ると暗くなる（延長戰＝第 6 刻から、もう 1 回使える）。必殺技の間は明るく光る
  const ultBtn = document.getElementById('btn-ult') || document.createElement('button');
  const myUlt = ultOf(me), myEl = elementOf(me);
  if (myEl) {
    ultBtn.style.setProperty('--c1', myEl.color); ultBtn.style.setProperty('--c2', mixColor(myEl.color, myEl.deep, 0.55));
    ultBtn.style.setProperty('--c3', myEl.deep); ultBtn.style.setProperty('--uc', myEl.color);
  }
  let ultShown = '';
  // 魔物を操作している（2026-12-05。教練の耕屍・誦屍・鎖童。③ で 1 號藥）：必殺ボタンの所は氣力を使う技（耕屍＝拘束・誦屍＝呪詛・鎖童＝縛鎖）、
  //   誦屍は操ボタンの所に「召喚」（氣力 1 つ）。どれも CREATURES の play.ult・play.ctrl。画面の下に氣力の棒
  const beast = me.creature ? CREATURES[me.creature] : null;
  const beastUlt = beast?.play?.ult && beast.moves?.[beast.play.ult] ? beast.play.ult : null;
  const beastCtrl = beast?.play?.ctrl && (beast.moves?.[beast.play.ctrl] || beast.play.ctrl === 'burrow') ? beast.play.ctrl : null;   // burrow：叢鬼の潛地（技ではない）
  // ボタンの色（技ごと）：拘束＝血の赤・呪詛＝闇の紫・召喚＝土と骨・縛鎖＝鉄の鎖・抱擁＝棘の草・潛地＝湿った土（2026-12-06。叢鬼）
  const BEAST_COLORS = { hook: ['#c0405a', '#7a1830', '#2c0610', '#ff6a86'], curse: ['#8a4ad0', '#45187a', '#160626', '#c890ff'],
    summon: ['#8a7a5a', '#4a3e26', '#1a140a', '#d8c08a'], bind: ['#7d8794', '#3c434c', '#111519', '#cfdbe8'],
    hug: ['#5f9a3a', '#2f5a1a', '#0e1e06', '#a8e070'], burrow: ['#7a6a48', '#3e3220', '#140f08', '#b8d08a'],
    crush: ['#8a6a4a', '#4a3420', '#1a0f06', '#e0b080'], leap: ['#a0582a', '#5a2a10', '#200a02', '#ff9a50'],   // 籠屍（2026-12-07）：押潰＝錆びた鉄・跳躍＝熱い錆
    cleave: ['#9a3a2a', '#561a10', '#1e0604', '#ff7a5a'],    // 斧屍（2026-12-11）：叩斬（2026-12-12 に跳斬から替えた）＝血の色の錆
    spin: ['#b08a2a', '#6a4a10', '#241604', '#ffd060'], engine: ['#c06a2a', '#6a3410', '#221004', '#ffb070'],   // 處刑人（2026-12-11）：轟回＝黄色い機械・點火＝燃える燃料（2026-12-12）
    charge: ['#a8823a', '#5e4418', '#1e1406', '#f4cc78'], push: ['#6e7c58', '#3a4428', '#12160c', '#cadca0'],   // 黑叉（2026-12-14）：突貫＝麦わらの金・押出＝畑の緑
    breath: ['#d0601e', '#7a2a08', '#2a0c02', '#ffb060'], sweep: ['#c8361a', '#701606', '#260602', '#ff8a4a'] };   // 紅炬（2026-12-14）：火吹＝松明の橙・燎原＝燃え広がる赤
  const paintBeast = (btn, key) => {
    const c = BEAST_COLORS[key] || BEAST_COLORS.hook;
    btn.classList.add('beast');
    btn.style.setProperty('--c1', c[0]); btn.style.setProperty('--c2', c[1]);
    btn.style.setProperty('--c3', c[2]); btn.style.setProperty('--uc', c[3]);
  };
  if (beastUlt) paintBeast(ultBtn, beastUlt);
  const beastShown = new Map();
  /** 氣力を使う技のボタン：足りるまで影（時計回りに減る）。技の間は明るく光る */
  const showBeastBtn = (btn, key) => {
    if (key === 'burrow') {   // 叢鬼の潛地：氣力は使わない。地中にいる間は「躍出」（押すと飛び出す）
      const under = !!me.under, on = me.action?.kind === 'burrow' || me.action?.kind === 'emerge';
      setCd(btn, 0);
      const k = `b|${under}|${on}`;
      if (k === beastShown.get(btn)) return;
      beastShown.set(btn, k);
      setBtn(btn, ICONS[under ? 'emerge' : 'burrow'] || ICONS.skill, L[under ? 'emerge' : 'burrow']);
      btn.classList.toggle('ready', !on);
      btn.classList.remove('spent');
      btn.classList.toggle('on', on);
      return;
    }
    const M = beast.moves[key], need = M.energy || 1, e = me.energy || 0, ready = e >= need - 1e-6;
    // 處刑人の點火（2026-12-12）：エンジンがかかっている間は光り、切れるまでの秒を出す（影は残りが減るほど広がる）
    const run = M.ignite && me.engine > 0, left = run ? Math.ceil(me.engine) : '';
    const on = (me.action?.kind === 'claw' && me.action.key === key) || run;
    setCd(btn, run ? 1 - me.engine / (beast.engine?.time || 20) : ready ? 0 : 1 - e / need);
    const k = `${ready}|${on}|${left}`;
    if (k === beastShown.get(btn)) return;
    beastShown.set(btn, k);
    setBtn(btn, ICONS[key] || ICONS.skill, L[key] || key, left);
    btn.classList.toggle('ready', ready && !on);
    btn.classList.toggle('spent', !ready && !on);
    btn.classList.toggle('on', on);
  };
  // 氣力の棒（利用者の指示「画面下側に、エネルギーバー」）：最大の数だけ区切り、1 つずつ時間で溜まる。満ちた区切りは明るく脈打つ
  const energyEl = document.getElementById('energy'), segsEl = document.getElementById('en-segs'), enNote = document.getElementById('en-note');
  const enMax = beast?.energy?.max || 0, enSegs = [];
  if (energyEl && enMax) {
    segsEl.innerHTML = Array.from({ length: enMax }, () => '<span class="en-seg"><i></i></span>').join('');
    enSegs.push(...segsEl.children);
  }
  let enShown = '';
  const showEnergy = (canShow) => {
    if (!energyEl) return;
    energyEl.hidden = !canShow || !enMax;
    if (energyEl.hidden) return;
    const e = Math.max(0, Math.min(enMax, me.energy || 0));
    const key = Math.round(e * 50);
    if (key === enShown) return;
    enShown = key;
    enSegs.forEach((el, i) => {
      const k = Math.max(0, Math.min(1, e - i));
      el.firstChild.style.width = `${Math.round(k * 100)}%`;
      el.classList.toggle('full', k >= 1 - 1e-6);
    });
    enNote.textContent = `${Math.floor(e + 1e-6)}/${enMax}`;
  };
  const showUlt = () => {
    if (beast) { if (beastUlt) showBeastBtn(ultBtn, beastUlt); return; }
    if (!myUlt) return;
    const n = ultLeft(me), on = me.action?.kind === 'ult';
    const key = `${n}|${on}`;
    if (key === ultShown) return;
    ultShown = key;
    setBtn(ultBtn, crestSvg(myUlt.crest, { ring: false }), L.ult);
    if (n !== Infinity) ultBtn.insertAdjacentHTML('beforeend', `<span class="ab-count">${n}</span>`);   // 教練では回数を出さない（何度でも使える）
    ultBtn.classList.toggle('ready', n > 0 && !on);
    ultBtn.classList.toggle('spent', !(n > 0) && !on);
    ultBtn.classList.toggle('on', on);
  };
  showUlt();
  // 操ボタン（属性強化の 2 段目。2026-11-28。game/controls.js。PC は B）：刻の報酬で「操」を選ぶと出る。技の絵と名前・属性の色。
  // 待ち時間の間は影と残りの秒。祓魔僧はボタンが無い（奇跡が強くなる＝聖化）
  const ctrlBtn = document.getElementById('btn-ctrl') || document.createElement('button');
  const myCtrl = CONTROL[me.char];
  if (myEl) {
    ctrlBtn.style.setProperty('--c1', myEl.color); ctrlBtn.style.setProperty('--c2', mixColor(myEl.color, myEl.deep, 0.6));
    ctrlBtn.style.setProperty('--c3', myEl.deep); ctrlBtn.style.setProperty('--uc', myEl.color);
  }
  let ctrlShown = '';
  if (beastCtrl) paintBeast(ctrlBtn, beastCtrl);
  // 特殊（英雄。2026-12-28 の 2 回目）：スティックの向き（真ん中・前・後ろ・横）の技の名前と待ち時間。衣の間は特式
  const myStick = { x: 0, y: 0 };
  const DIR = ['中', '前', '後', '横'];
  const showSpecial = (canShow) => {
    ctrlBtn.hidden = !canShow;
    if (!canShow) return;
    if (me.hidden || me.cover) {   // 隠れている・壁に背を付けている：飛び出して背刺（game/hero-moves.js の hiddenStab）
      if (ctrlShown === 'hide') return;
      ctrlShown = 'hide';
      setCd(ctrlBtn, 0);
      setBtn(ctrlBtn, ICONS.dagger, L.backstab);
      ctrlBtn.classList.remove('planned', 'ex', 'cool', 'on');
      ctrlBtn.classList.add('ready');
      return;
    }
    const slot = specialSlot(myStick.x, myStick.y), sp = specialOf(me, slot);
    if (!sp) return;
    const cool = me.sp?.[slot] || 0, cd = me.spFree ? SPECIAL.free : (sp.cd ?? 15), sec = cool > 0 ? Math.ceil(cool) : 0;
    const on = me.action?.kind === 'control' || me.action?.kind === 'miracle' || me.action?.kind === 'art' || (me.action?.kind === 'leap' && me.action.mode !== 'kit');
    setCd(ctrlBtn, cool > 0 ? cool / cd : 0);
    const key = `${slot}|${sp.name}|${sec}|${on}`;
    if (key === ctrlShown) return;
    ctrlShown = key;
    const icon = sp.kind === 'ctrl' ? ICONS[`c_${me.char}`] : sp.kind === 'fatal' ? ICONS.dagger : sp.kind === 'miracle' ? ICONS[`m_${sp.id}`] : sp.kind === 'hawk' ? ICONS.eye : ICONS.skill;
    setBtn(ctrlBtn, icon || ICONS.skill, sp.name, sec || '');
    ctrlBtn.insertAdjacentHTML('beforeend', `<span class="ab-dir">${DIR[slot]}</span>`);
    ctrlBtn.classList.toggle('planned', sp.kind === 'planned');
    ctrlBtn.classList.toggle('ex', !!sp.ex);
    ctrlBtn.classList.toggle('cool', cool > 0);
    ctrlBtn.classList.toggle('ready', !(cool > 0) && !on && sp.kind !== 'planned');
    ctrlBtn.classList.toggle('on', on);
  };
  combat.on('specialDenied', ({ fighter, name, planned, cool, none }) => {
    if (fighter !== me) return;
    hud.addFeed(planned ? `${name}は、まだ無い（英雄ごとの回で作る）` : cool > 0 ? `${name}は、あと ${Math.ceil(cool)} 秒で使える` : none ? `${name}：届く所に相手がいない` : `今は${name}を出せない`);
  });
  const showCtrl = (canShow) => {
    if (beast) { ctrlBtn.hidden = !canShow || !beastCtrl; if (!ctrlBtn.hidden) showBeastBtn(ctrlBtn, beastCtrl); return; }   // 誦屍の召喚
    if (myKit) { showSpecial(canShow); return; }
    ctrlBtn.hidden = !canShow || !hasControl(me);
    if (ctrlBtn.hidden || !myCtrl) return;
    const cool = controlCool(me), on = me.action?.kind === 'control';
    const sec = cool > 0 ? Math.ceil(cool) : 0;
    setCd(ctrlBtn, cool > 0 ? cool / controlCd(me) : 0);
    const key = `${sec}|${on}`;
    if (key === ctrlShown) return;
    ctrlShown = key;
    setBtn(ctrlBtn, ICONS[`c_${me.char}`] || ICONS.skill, myCtrl.name, sec || '');
    ctrlBtn.classList.toggle('cool', cool > 0);
    ctrlBtn.classList.toggle('ready', !(cool > 0) && !on);
    ctrlBtn.classList.toggle('on', on);
  };
  combat.on('controlDenied', ({ fighter }) => {
    if (fighter !== me) return;
    const cool = controlCool(me);
    hud.addFeed(cool > 0 ? `${myCtrl?.name || '操'}は、あと ${Math.ceil(cool)} 秒で使える` : `今は${myCtrl?.name || '操'}を出せない`);
  });
  combat.on('controlBroken', ({ fighter }) => { if (fighter === me) hud.addFeed(`${myCtrl?.name || '操'}が途切れた`); });
  match.on('rewardChosen', ({ fighter, option }) => {
    if (fighter !== me || option?.reward?.step !== 'control') return;
    hud.addFeed(hasControl(me) ? `操「${myCtrl.name}」を覚えた（操ボタン・PC は B）` : `操「${myCtrl?.name || '聖化'}」を覚えた（奇跡の待ち時間が短くなり、攻める奇跡で目がくらむ）`);
  });
  combat.on('ultDenied', ({ fighter }) => {
    if (fighter !== me) return;
    if (!(ultLeft(me) > 0)) hud.addFeed(match.overtime ? '必殺技は使い切った' : '必殺技は使い切った（延長戰で、もう一度だけ使える）');
    else hud.addFeed('今は必殺技を出せない');
  });
  combat.on('ult', ({ fighter, ult }) => {
    if (fighter === me || !ult) return;
    const d = Math.hypot(fighter.x - me.x, fighter.z - me.z);
    if (d < 120) hud.addFeed(`${fighter.name}の必殺技「${ult.name}」！`);
  });
  combat.on('auraStart', ({ fighter, aura }) => {
    if (fighter !== me) return;
    const T = Math.round(aura.time);
    hud.addFeed({
      water: `水の衣を纏った（${T} 秒。傷が半分・ひるまない・矢を弾く）`,
      thunder: `雷の衣を纏った（${T} 秒。回避と疾驅で稲妻になる）`,
      rock: `岩の鎧を纏った（${T} 秒。傷が半分・ひるまない・吹き飛ばされない・槍を楯で受けた相手がよろめく）`,
      fire: `紅蓮の衣を纏った（${T} 秒。一撃ごとに炎が爆ぜる・楯の上からでも傷が通る）`,
      holy: `光輪を纏った（${T} 秒。少しずつ癒える・受けた傷の一部を光で返す）`,
      wind: `風の衣を纏った（${T} 秒。鷹の目で建物越しに敵が見える）`,
    }[aura.kind] || `鷹の目が続く（${T} 秒。建物越しに敵が見える）`);
    if (KITS[me.char]) hud.addFeed(`衣の間は、特殊が特式に替わる（${T} 秒）`);
  });
  const AURA_GONE = { water: '水の衣が消えた', thunder: '雷の衣が消えた', rock: '岩の鎧が崩れた', fire: '紅蓮の衣が消えた', holy: '光輪が消えた', wind: '風の衣が消えた' };
  combat.on('auraEnd', ({ fighter, aura }) => { if (fighter === me && AURA_GONE[aura.kind]) hud.addFeed(AURA_GONE[aura.kind]); });
  combat.on('pinned', ({ fighter, by }) => {
    if (fighter === me) hud.addFeed('岩の槍に閉じ込められた');
    else if (by === me) hud.addFeed(`${fighter.name}を閉じ込めた`);
  });
  // 延長戰（第 6 刻から）：必殺技がもう 1 回使える。刻の門が開いてから知らせる
  let overtimeNote = false;
  match.on('overtime', () => { overtimeNote = true; showUlt(); });
  match.on('thaw', () => {
    if (!overtimeNote) return;
    overtimeNote = false;
    if (me.alive && !lesson) { hud.centerMsg(L.overtime, '必殺技を、もう一度だけ使える', 3.4); hud.addFeed('延長戰：必殺技がもう一度使える'); }
  });
  // 奇跡（祓魔僧。game/miracles.js）：左手の奇跡ボタンで、選んでいる奇跡を唱える。替ボタン（楯擊の所。PC は H）で次の奇跡へ。
  // 1 つも覚えていない間は出さない。待ち時間の間は暗い影と残りの秒、唱えている間と蘇生の加護の間は金に脈打つ。替ボタンの上に次の奇跡の名前
  const isCleric = me.left === 'miracle' && !myKit;   // 英雄の天啓聖者の奇跡は特殊ボタン（2026-12-28 の 2 回目）
  const swapBtn = document.getElementById('btn-swap') || document.createElement('button');
  leftBtn.classList.toggle('miracle', isCleric);
  let miracleShown = '';
  const showMiracle = (canShow) => {
    if (!isCleric) return;
    const id = selectedMiracle(me), owned = miraclesOf(me);
    leftBtn.hidden = !canShow || !id;
    swapBtn.hidden = !canShow || owned.length < 2;
    if (!id) return;
    const M = MIRACLES[id], cool = miracleCool(me, id), blessed = id === 'revive' && me.blessing > 0;
    const casting = me.action?.kind === 'miracle' && me.action.id === id;
    const sec = blessed ? Math.ceil(me.blessing) : cool > 0 ? Math.ceil(cool) : 0;
    setCd(leftBtn, cool > 0 ? cool / M.cd : 0);
    const next = owned.length > 1 ? owned[(owned.indexOf(id) + 1) % owned.length] : null;
    const key = `${id}|${sec}|${casting}|${blessed}|${next}`;
    if (key === miracleShown) return;
    miracleShown = key;
    setBtn(leftBtn, ICONS[`m_${id}`] || ICONS.skill, M.name, sec || '');
    leftBtn.classList.toggle('cool', cool > 0);
    leftBtn.classList.toggle('on', casting || blessed);
    setBtn(swapBtn, ICONS.switch, L.swap);
    if (next) swapBtn.insertAdjacentHTML('beforeend', `<span class="ab-next">${MIRACLES[next].name}</span>`);
  };
  // 効き目の残り（体力の板の上）：加護・淨炎・光壁・燃えている
  const buffsEl = document.getElementById('buffs');
  let buffsShown = '';
  const showBuffs = () => {
    if (!buffsEl) return;
    const list = [];
    if (me.alive) {
      if (me.blessing > 0) list.push(['', ICONS.m_revive, '加護', me.blessing]);
      if (me.flame > 0) list.push(['', ICONS.m_flame, '淨炎', me.flame]);
      const w = combat.walls.find((x) => x.owner === me && x.kind !== 'rock');
      if (w) list.push(['', ICONS.m_wall, '光壁', w.left]);
      // 操（2026-11-28）：岩壁の残り・旋風の残り
      const rw = combat.walls.find((x) => x.owner === me && x.kind === 'rock');
      if (rw) list.push(['', ICONS.c_polearm, '岩壁', rw.left]);
      if (me.gale) list.push(['', ICONS.c_archer, '旋風', me.gale.left]);
      // 状態異常（利用者の指示 2026-11-18）：火炎（回避を続けた数）・雷痺。発動していない間は、溜まり（％）を小さな棒で
      if (me.blaze) list.push(['blaze', ICONS.m_flame, `火炎 ${me.blaze.dodges}/${ELEMENTS.fire.dodges}`, me.blaze.left]);
      else if (me.burn) list.push(['burn', ICONS.m_flame, '燃', me.burn.left]);
      if (me.paralyzed > 0) list.push(['para', ICONS.m_thunder, '雷痺', me.paralyzed]);
      else if (me.shock > 0) list.push(['shock', ICONS.m_thunder, '痺', me.shock]);
      if (me.blind > 0) list.push(['dazzle', ICONS.m_pillar, '眩', me.blind]);
      // 新しい状態異常（③-1。2026-11-27）：濡・重・崩
      if (me.wet > 0) list.push(['wet', crestSvg('wave', { ring: false }), '濡', me.wet]);
      if (me.heavy > 0) list.push(['heavy', crestSvg('mountain', { ring: false }), '重', me.heavy]);
      if (me.broken > 0) list.push(['broken', crestSvg('wing', { ring: false }), '崩', me.broken]);
      // 必殺技の後に纏う物（2026-11-25）：水の衣・雷の衣・鷹の目
      if (me.aura?.kind === 'water') list.push(['', crestSvg('wave', { ring: false }), '水衣', me.aura.left]);
      if (me.aura?.kind === 'thunder') list.push(['', ICONS.m_thunder, '雷衣', me.aura.left]);
      if (me.aura?.kind === 'rock') list.push(['', crestSvg('mountain', { ring: false }), '岩鎧', me.aura.left]);
      if (me.aura?.kind === 'fire') list.push(['', ICONS.m_flame, '紅蓮', me.aura.left]);
      if (me.aura?.kind === 'holy') list.push(['', crestSvg('halo', { ring: false }), '光輪', me.aura.left]);
      if (me.hawkEye > 0) list.push(['', ICONS.eye, '鷹目', me.hawkEye]);
      const ail = me.ail;
      if (ail && ail.fire >= 1 && !me.blaze) list.push(['gauge fire', ICONS.m_flame, '炎', ail.fire, true]);
      if (ail && ail.thunder >= 1 && !(me.paralyzed > 0)) list.push(['gauge thunder', ICONS.m_thunder, '雷', ail.thunder, true]);
      if (ail && ail.water >= 1 && !(me.wet > 0)) list.push(['gauge water', crestSvg('wave', { ring: false }), '水', ail.water, true]);
      if (ail && ail.earth >= 1 && !(me.heavy > 0)) list.push(['gauge earth', crestSvg('mountain', { ring: false }), '地', ail.earth, true]);
      if (ail && ail.wind >= 1 && !(me.broken > 0)) list.push(['gauge wind', crestSvg('wing', { ring: false }), '風', ail.wind, true]);
      if (ail && ail.holy >= 1 && !(me.blind > 0)) list.push(['gauge holy', crestSvg('halo', { ring: false }), '聖', ail.holy, true]);
      if (ail && ail.bleed >= 1) list.push(['gauge bleed', ICONS.blood, '血', ail.bleed, true]);   // 出血（耕屍の鍬。2026-12-05）：100% で体力の上限の 4 分の 1
      if (ail && ail.curse >= 1) list.push(['gauge curse', ICONS.curse, '呪', ail.curse, true]);   // 呪い（誦屍の呪詛。2026-12-05）：100% で即死
    }
    const key = list.map((b) => `${b[2]}${b[4] ? Math.round(b[3] / 5) : Math.ceil(b[3])}`).join('|');
    if (key === buffsShown) return;
    buffsShown = key;
    buffsEl.hidden = !list.length;
    buffsEl.innerHTML = list.map(([c, icon, name, v, gauge]) => gauge
      ? `<span class="bf ${c}"><i style="width:${Math.round(v)}%"></i>${icon}${name}<b>${Math.round(v)}%</b></span>`
      : `<span class="bf ${c}">${icon}${name}<b>${Math.ceil(v)}</b></span>`).join('');
  };
  // 耕屍の技の知らせ（2026-12-05）：出血・拘束・氣力が足りない
  combat.on('bleed', ({ fighter, by }) => {
    if (fighter === me) hud.centerMsg('出血', '体力の上限の 4 分の 1 を失った', 2);
    else if (by === me) hud.addFeed(`${fighter.name}が出血した`);
  });
  combat.on('hookedDown', ({ fighter, by }) => {
    const chain = by?.creature === 'thrall';   // 鎖童の縛鎖（2026-12-05）：鎖で足を縛られて引き倒される
    if (fighter === me) {
      hud.centerMsg(chain ? '縛鎖' : '拘束', chain ? '鎖で足を縛られ、引き倒された（しばらく動けない）' : '鍬で引き倒された（しばらく動けない）', 2);
      // 耕屍の方を向いて膝をつく（体の向きは試合の計算が決めた。操作の向きで上書きしないよう、操作の向きも合わせる）
      if (!isGuest && by) player.follow(player.position.x, player.position.y, player.position.z, Math.atan2(-(by.x - me.x), -(by.z - me.z)) * 180 / Math.PI);
    }
    else if (by === me) hud.addFeed(`${fighter.name}${chain ? 'の足を鎖で縛って' : 'を'}引き倒した（正面から攻擊ボタンで致命攻撃）`);
  });
  combat.on('energyShort', ({ fighter }) => { if (fighter === me) hud.addFeed('氣力が足りない（時間で溜まる）'); });
  // 鎖童の騎頸（2026-12-06）：肩に乗られた・乗った
  // 一人称で自分が肩に乗った時は、乗っている間（跳び降りて着くまで）だけ三人称のカメラで映す（致命攻撃・必殺技のカメラと同じ考え。refreshMyView の rideThird）。
  //  一人称のままだと、相手の頭が目のすぐ下（0.3 m ほど）にあり、前を見れば景色だけ、下を向けば兜が目の前をふさいで、叩いている所が見えなかった
  let rideThird = false;
  combat.on('rideOn', ({ fighter, target }) => {
    if (target === me) hud.centerMsg('騎頸', '鎖童に肩へ乗られた（頭を叩かれている間は動けない）', 2);
    else if (fighter === me) {
      hud.addFeed(`${target.name}の肩に乗った`);
      if (player.viewMode !== 'third') { rideThird = true; player.setViewMode('third'); }
    }
  });
  // 叢鬼の知らせ（2026-12-06）：抱擁された・抱えた・潜れない所
  combat.on('hug', ({ fighter, target }) => {
    const cage = fighter.creature === 'cage';   // 籠屍の押潰（2026-12-07）：脚で捕まえて、籠で押し潰す
    if (target === me) hud.centerMsg(cage ? '押潰' : '抱擁', cage ? '籠屍の脚に捕まり、籠で押し潰されている（動けない）' : '叢鬼に抱きしめられ、全身の草で刺されている（動けない）', 2);
    else if (fighter === me) hud.addFeed(`${target.name}を${cage ? '捕まえた' : '抱えた'}`);
  });
  combat.on('burrowNo', ({ fighter }) => { if (fighter === me) hud.addFeed('ここには潜れない（土の上だけ。道・広場・家の中・水の中・橋の上は潜れない）'); });
  // 誦屍の技の知らせ（2026-12-05）：召喚・崩れる・呪詛・呪い
  combat.on('summoned', ({ creature, by }) => { if (by === me) hud.addFeed(`${CREATURES[creature.creature].name}が地面から這い出た（付いてくる）`); });
  combat.on('summonFail', ({ fighter }) => { if (fighter === me) hud.addFeed('呼べる屍がいない（氣力は戻った）'); });
  combat.on('crumble', ({ creature, why }) => {
    if (match.bodies.find((b) => b.id === creature.master) !== me) return;
    hud.addFeed(why === 'many' ? `古い${CREATURES[creature.creature].name}が崩れた（付いてくるのは ${CREATURES[me.creature]?.summon?.max ?? 3} 体まで）` : `${CREATURES[creature.creature].name}が崩れた`);
  });
  combat.on('curseHit', ({ fighter, by, amount }) => {
    if (fighter === me) { if ((me.ail?.curse || 0) >= 60) hud.addFeed('呪いが溜まっている（100% で死ぬ。治癒か光の纏で消える）'); }
    else if (by === me) hud.addFeed(`${fighter.name}に呪いが溜まった（${Math.round(fighter.ail?.curse || 0)}%）`);
  });
  combat.on('cursed', ({ fighter, by }) => {
    if (fighter === me) hud.centerMsg('呪死', '呪いが満ちて、体から闇の輝石が突き出た', 3);
    else if (by === me) hud.addFeed(`${fighter.name}を呪い殺した`);
  });
  combat.on('curseCleansed', ({ fighter, how }) => { if (fighter === me) hud.addFeed(how === 'heal' ? '治癒で呪いが消えた' : '光の纏で呪いが消えた'); });
  // 属性と状態異常の知らせ（利用者の指示 2026-11-18）
  combat.on('blaze', ({ fighter, by }) => {
    if (fighter === me) hud.centerMsg('火炎', `回避を続けて ${ELEMENTS.fire.dodges} 回転がるか、水に入ると消える（消せないと焦げて倒れる）`, 3);
    else if (by === me) hud.addFeed(`${fighter.name}が火炎に包まれた`);
  });
  combat.on('blazeDodge', ({ fighter, count, need }) => { if (fighter === me) hud.addFeed(`火を消す：あと ${need - count} 回`); });
  combat.on('blazeEnd', ({ fighter, how }) => { if (fighter === me && how !== 'burnt' && how !== 'gone') hud.addFeed(how === 'water' ? '水で火が消えた' : how === 'heal' ? '治癒で火が消えた' : '転がって火を消した'); });
  combat.on('paralyzed', ({ fighter, by }) => {
    if (fighter === me) hud.centerMsg('雷痺', 'しびれて動けない（無防備）', 2.2);
    else if (by === me || Math.hypot(fighter.x - me.x, fighter.z - me.z) < 20) hud.addFeed(`${fighter.name}が雷痺した（近づいて致命の一撃を）`);
  });
  // 新しい状態異常と組み合わせの知らせ（③-1。2026-11-27）
  const AIL_MSG = {
    water: ['濡', '濡れた：動きとスタミナの戻りが鈍い。火は消えるが、雷がよく通る'],
    earth: ['重', '重くなって転んだ：しばらく走れず、回避が短い'],
    wind: ['崩', '吹き飛ばされて崩れた：しばらく防禦できない'],
    holy: ['眩', '目がくらんだ'],
  };
  combat.on('ailment', ({ fighter, by, el }) => {
    const M = AIL_MSG[el];
    if (!M) return;
    if (fighter === me) { if (el !== 'holy') hud.centerMsg(M[0], M[1], 1.8); }
    else if (by === me) hud.addFeed(`${fighter.name}に${M[0]}`);
  });
  const COMBO_MSG = { shock: '感電：濡れた相手に雷がよく通った', fan: '煽火：風で炎が燃え広がった', blind: '盲撃：目がくらんだ相手を、前から深く斬った' };
  combat.on('combo', ({ fighter, by, combo }) => { if ((by === me || fighter === me) && COMBO_MSG[combo]) hud.addFeed(COMBO_MSG[combo]); });
  combat.on('fireSpread', ({ fire }) => { if (fire.kind === 'tree' && Math.hypot(fire.x - me.x, fire.z - me.z) < 25) hud.addFeed('木に火が移った'); });
  // 致命攻撃・背刺・崩し・引きずり出し（2026-12-05。game/critical.js）
  const CRIT_NAME = { fatal: '致命の一撃', down: '致命の一撃', back: '背刺' };
  combat.on('hit', ({ attacker, target, kind, amount, wound }) => {
    if (!wound || (kind !== 'fatal' && kind !== 'backstab')) return;
    const name = kind === 'backstab' ? '背刺' : '致命の一撃';
    if (attacker === me) hud.addFeed(`${name}：${target.name}の体力を ${Math.round(amount)} 削った`);
    else if (target === me) hud.addFeed(`${attacker.name}の${name}を受けた`);
  });
  combat.on('critical', ({ attacker, target, type }) => {
    if (target === me) hud.centerMsg(CRIT_NAME[type] || '致命の一撃', type === 'back' ? '背後を取られた' : '無防備なところを突かれた', 1.4);
  });
  combat.on('guardBreak', ({ fighter, by }) => {
    if (fighter === me) hud.centerMsg('崩', '楯を弾かれた：しばらく無防備', 1.6);
    else if (by === me) hud.addFeed(`${fighter.name}の楯を崩した。攻擊で致命の一撃`);
  });
  combat.on('downed', ({ fighter, by }) => {
    if (by === me) hud.addFeed(`${fighter.name}を引きずり出した。攻擊で致命の一撃`);
  });
  combat.on('miracle', ({ fighter, id, amount }) => {
    if (fighter !== me) return;
    const M = MIRACLES[id];
    hud.addFeed(id === 'heal' ? `治癒を唱えた（体力 +${Math.round(amount)}）` : id === 'revive' ? `蘇生の加護を受けた（${M.life} 秒）`
      : id === 'wall' ? `光壁を張った（${M.life} 秒）` : id === 'flame' ? `淨炎をまとった（${M.life} 秒）`
      : id === 'pillar' ? '天光柱を唱えた' : id === 'fireball' ? '聖火彈を放った' : '神罰雷を投げた');
  });
  combat.on('miracleBroken', ({ fighter, id }) => { if (fighter === me) hud.addFeed(`${MIRACLES[id].name}が途切れた`); });
  combat.on('revived', ({ fighter }) => {
    if (fighter === me) hud.centerMsg(MIRACLES.revive.name, '光の中から蘇った', 2.6);
    else hud.addFeed(`${fighter.name}が光の中から蘇った`);
  });
  combat.on('wallEnd', ({ wall, broke }) => { if (wall.owner === me && broke) hud.addFeed(wall.kind === 'rock' ? '岩壁が崩れた' : '光壁が砕けた'); });
  combat.on('blinded', ({ fighter, by }) => {
    if (fighter === me) hud.addFeed('光で目がくらんだ');
    else if (by === me) hud.addFeed(`${fighter.name}の目がくらんだ`);
  });
  combat.on('shocked', ({ fighter, by }) => {
    if (fighter === me) hud.addFeed('雷でしびれて動けない');
    else if (by === me) hud.addFeed(`${fighter.name}がしびれた`);
  });
  // 目くらまし（天光柱）：白い光が画面を覆い、最後の 1 秒で薄れていく
  const blindEl = document.getElementById('blind');
  let blindShown = -1;
  const showBlind = () => {
    if (!blindEl) return;
    const k = me.alive && !spectating ? Math.min(1, (me.blind || 0) / 1.0) * 0.94 : 0;
    const v = Math.round(k * 50) / 50;
    if (v === blindShown) return;
    blindShown = v;
    blindEl.hidden = v <= 0;
    blindEl.style.opacity = String(v);
  };
  combat.on('ignite', ({ fighter, by }) => {
    if (fighter === me) hud.addFeed('燃えている！（水に入ると消える）');
    else if (by === me) hud.addFeed(`${fighter.name}が燃えた`);
  });
  // 楯攻撃ボタン：楯の技があるキャラ（楯劍騎士）だけ。名前は楯の技（鳶形楯は楯擊）
  // （ボタンが画面に無いときは、楯擊ボタンを出さないだけにする。無いまま進めると試合が始まらない：2026-11-10 に一度起きた）
  const shieldBtn = document.getElementById('btn-shield') || document.createElement('button');
  const shieldMoves = !myKit && me.left === 'guard' && me.shield ? SHIELD_MOVES[me.shield] : null;
  shieldBtn.hidden = !shieldMoves && !myKit;
  if (myKit) {
    // 副（英雄の 3 つ目の連擊。2026-12-28 の 2 回目）：名前は英雄ごと（楯擊・蹴擊・柄擊・體擊・光擊）
    const SUB_ICON = { shield: 'shield', sword: 'fist', polearm: 'push', blunt: 'push', archer: 'fist', cleric: 'm_wall' };
    setBtn(shieldBtn, ICONS[SUB_ICON[me.char]] || ICONS.fist, myKit.sub);
    shieldBtn.classList.toggle('steel', me.char !== 'shield');
  } else if (shieldMoves) setBtn(shieldBtn, ICONS.shield, SHIELD_SKILLS[shieldMoves.guardAttack].name);
  document.getElementById('settings-btn').innerHTML = ICONS.gear;
  const attackBtn = document.getElementById('btn-attack');
  const attackLabel = () => (WEAPONS[me.weapon].kind === 'bow' ? L.shoot : me.weapon === 'spear' ? L.thrust : L.attack);
  let attackMode = '';   // 攻撃ボタンの今の表示（ふつう / 致命 / 背刺。2026-12-05 から。前は暗殺・とどめ）
  const refreshAttack = (mode = attackMode) => {
    attackMode = mode;
    attackBtn.dataset.mode = mode;   // コントローラーの札（ui/pad-hud.js）が「致命」「背刺」を出すのに読む
    attackBtn.classList.toggle('crit', mode === 'fatal' || mode === 'back');   // 致命攻撃・背刺を入れられる：赤く脈打つ（css/style.css）
    if (mode === 'fatal' && myKit) setBtn(attackBtn, weaponIconOf(me.weapon), attackLabel());   // 英雄は字を替えず、赤く脈打つだけ（2026-12-28 の 2 回目。利用者の指示「致命の字は出さない」）
    else if (mode === 'fatal') setBtn(attackBtn, ICONS.skull, L.fatal);
    else if (mode === 'back') setBtn(attackBtn, ICONS.dagger, L.backstab);
    else if (mode === 'ride') setBtn(attackBtn, ICONS[beast?.play?.icon] || ICONS.skull, L.ride);   // 鎖童：走っていて氣力がある（押すと騎頸）
    else if (mode === 'emerge') setBtn(attackBtn, ICONS.emerge || ICONS.skull, L.emerge);   // 叢鬼：地中にいる（押すと飛び出す）
    else if (mode === 'fist') setBtn(attackBtn, ICONS.fist || ICONS.hand, L.fist);   // 斧屍：手斧を投げた後（拾うまで素手。2026-12-11）
    else if (beast) setBtn(attackBtn, ICONS[beast.play?.icon] || ICONS.skull, L.attack);   // 魔物（耕屍）：鍬の絵
    else setBtn(attackBtn, weaponIconOf(me.weapon), attackLabel());
  };
  refreshAttack();
  combat.on('switch', ({ fighter }) => { if (fighter === me) refreshAttack(); });

  // 右のボタン（出る・隠れる・壁に背を付ける・壁から離れる）
  const useBtn = document.getElementById('btn-use');
  let nearSpot = null, nearWall = null, useTimer = 0;
  const held = { use: false, sprint: false, door: false, lantern: false, lock: false, context: false };   // 前のフレームにボタンを押していたか
  // コントローラーの ○（その場でできること。2026-12-03）：隠れている・壁に背を付けている・梯子の前なら「出る・離れる・掴む」、
  // 扉と隠れ場所が両方近ければ近い方、扉だけなら扉、ほかは隠れる・壁に背を付ける（壁は扉の横にもあるので、扉を先にする）
  const ctxChoice = () => {
    if (me.hidden || me.cover || ladderNear) return 'use';
    if (!nearDoor) return 'use';
    if (nearSpot && Math.hypot(nearSpot.x - me.x, nearSpot.z - me.z) < Math.hypot(nearDoor.cx - me.x, nearDoor.cz - me.z)) return 'use';
    return 'door';
  };
  // 捕捉（ロックオン。2026-11-24。利用者の指示。game/lockon.js・数は data.js の LOCK）：「捕捉」ボタン（PC は Tab）で、
  // 近くの直接見える敵を捕まえる。捕まえている間は体が自動でその敵へ向き（player/controller.js の lockAim）、胸に照準の印が出る。
  // もう一度押す（「解除」）か、相手が倒れる・隠れる・遠ざかる・見えなくなる、自分が倒れる・隠れる・壁に背を付ける・梯子を掴むと外れる
  const lockon = createLockOn({ senses, sight, heightAt: terrain.heightAt });
  const lockBtn = document.getElementById('btn-lock') || document.createElement('button');
  const lockMark = document.getElementById('lockmark');
  let lock = null, lockShown = null, lockCheck = 0, lockFind = 0, lockReady = false;
  const lockScreen = new pc.Vec3(), lockFwd = new pc.Vec3();
  const LOCK_WHY = { dead: (n) => `${n}が倒れた`, hidden: (n) => `${n}が隠れた`, far: (n) => `${n}が遠ざかった`, lost: (n) => `${n}を見失った` };
  let lockWhy = null;   // 確認用：最後に外れた訳
  const releaseLock = (why = null) => {
    if (!lock) return;
    lockWhy = why || 'other';
    if (why && LOCK_WHY[why]) hud.addFeed(`捕捉が外れた（${LOCK_WHY[why](lock.target.name)}）`);
    else if (why === 'manual') sfx.lock?.(false);
    lock = null; player.lockAim = null;
  };
  const showLock = () => {
    const want = lock ? 'on' : lockReady ? 'ready' : 'idle';
    if (want === lockShown) return;
    lockShown = want;
    setBtn(lockBtn, ICONS.lock, lock ? L.lockOff : L.lockOn);
    lockBtn.classList.toggle('on', !!lock);
    lockBtn.classList.toggle('idle', want === 'idle');
  };
  showLock();
  // 角燈（ランタン）のボタン：いつでも、腰の角燈を灯す・外す（PC は N。render/lantern.js）。相手（bot）は洞窟の中で灯す
  const lanternBtn = document.getElementById('btn-lantern') || document.createElement('button');
  const lanterns = createLanterns(app, fighters, views, { cave: terrain.land?.cave || null });
  netHost?.attach({ lanterns }); netGuest?.attach({ lanterns });
  let lanternShown = null, botLanternTimer = 0;
  const showLantern = () => {
    const on = lanterns.isOn(me);
    if (on === lanternShown) return;
    lanternShown = on;
    setBtn(lanternBtn, ICONS.lantern, on ? L.lanternOff : L.lanternOn);
    lanternBtn.classList.toggle('on', on);
  };
  showLantern();
  // 扉のボタン（家の扉の近くにいる間だけ出る。開いていれば「閉」、閉じていれば「開」。PC は T）
  const doorBtn = document.getElementById('btn-door');
  let nearDoor = null, botDoorTimer = 0;
  doors?.setAll(!!lesson);
  doors?.on(({ door, open, by }) => {
    netHost?.event('d', 'toggle', { id: door.id, open, by });   // マルチ：子の扉も開け閉めする（net/net-guest.js）
    const who = by || { x: door.cx, z: door.cz, y: door.y };
    sfx.door(who, open);
    if (by) senses.noise(by, 'search');   // 扉の音は、探す音と同じくらい遠くまで聞こえる
    if (by) views.get(by)?.doorPush?.();  // 左手を伸ばして扉を押す・引く動き（上半身だけ。render/character-view.js）
  });
  // 教会の隠し扉の石板（world/church.js。扉のボタンで開け閉め。石の擦れる音は、扉と同じく bot に聞こえる）と梯子
  const slab = church?.slab || null, ladderDef = church?.ladder || null;
  if (slab) slab.listeners = [({ open, by }) => { sfx.slab?.(by || { x: slab.cx, z: slab.cz, y: slab.y }, open); if (by) { senses.noise(by, 'search'); views.get(by)?.doorPush?.(); } }];
  /** 扉のボタンで開け閉めできる石板（近くにいて、同じ高さ・梯子に掴まっていない） */
  const nearSlab = () => (slab && !player.ladder && Math.abs((me.y ?? slab.y) - slab.y) < 1.3 && Math.hypot(me.x - slab.cx, me.z - slab.cz) < 1.7 ? slab : null);
  // 造獸所の水門の台（world/lab.js。2026-12-21）：扉のボタンで水門を開け閉め。親が動かし、子へは知らせ labGate で届く
  if (labGate) {
    labGate.listeners = [({ open, by, released }) => {
      if (released) { if (terrain.land?.bunker?.nameAt?.(me.x, me.z, me.y ?? 0)) hud.addFeed('巨きな影が放水路の奥へ消えた'); return; }
      sfx.labGate?.(by || { x: labGate.cx, z: labGate.cz, y: labGate.y }, open);
      if (by) { senses.noise(by, 'search'); views.get(by)?.doorPush?.(); }
      if (terrain.land?.bunker?.nameAt?.(me.x, me.z, me.y ?? 0)) hud.addFeed(open ? '水門が開いた。警報が鳴っている' : '水門を閉めた');
      if (!isGuest) combat.notify('labGate', { open, by: by || null });
    }];
    combat.on('labGate', ({ open }) => { if (isGuest) labGate.set(open); });
  }
  const nearLabGate = () => (labGate && Math.abs((me.y ?? labGate.y) - labGate.y) < 1.3 && Math.hypot(me.x - labGate.cx, me.z - labGate.cz) < 1.4 ? labGate : null);
  /** 掴める梯子の端（'top'：上の床から下りる・'bottom'：下の間から上る）。上は石板が開いているときだけ */
  const ladderEnd = () => {
    const L = ladderDef;
    if (!L || player.ladder || me.swimming || me.falling) return null;
    if (L.open && Math.abs((me.y ?? 0) - L.top) < 0.5 && Math.hypot(me.x - L.topStand.x, me.z - L.topStand.z) < 0.9) return 'top';
    if (Math.abs((me.y ?? 0) - L.bottom) < 0.8 && Math.hypot(me.x - L.x, me.z - L.z) < 1.1) return 'bottom';
    return null;
  };
  let ladderNear = null;
  player.onLadderOff = (end) => { if (end === 'offTop') hud.addFeed('教会の後陣へ上がった'); };
  let coverStick = null;   // 壁際を歩く向きの見方（スティックを倒し始めたときのカメラの右と前）
  const searchBtn = document.getElementById('btn-search');
  // 試合の計算が体を動かす行動（致命攻撃・背刺をする・される・引きずり出す・される・起き上がる）：その間はプレイヤーの操作の位置と向きを、戦う人の記録に合わせる
  const SCRIPTED = new Set(['critical', 'critted', 'hideIn', 'hideOut', 'search', 'drag', 'dragged', 'downed', 'getup', 'ride']);   // ride：鎖童の騎頸で相手の肩に乗っている
  /**
   * 試合の計算が体を動かしている間か（回避・必殺技・操・致命攻撃などの行動・押されて下がる・疾驅攻撃の踏み込み）。
   * マルチ（2026-12-03）：この間は、子の iPad が送る位置ではなく、親の計算の位置を使う（子は親から届いた位置に合わせる）
   */
  const combatDriven = (f) => {
    const a = f.action, k = a?.kind;
    if (SCRIPTED.has(k) || k === 'dodge' || k === 'ult' || k === 'control' || k === 'art' || f.huggedBy) return true;
    if (k === 'miracle' && a.moving) return true;   // 跳びながら唱える奇跡（聖火彈。2026-12-31）   // art：英雄の特殊・特式（潜る・滑る・波に乗る。game/hero-arts.js）   // huggedBy：叢鬼に抱えられている（2026-12-06）
    if (f.react && f.react.push > 0 && f.react.t <= f.react.time) return true;
    return (k === 'attack' && ((a.tech?.dash && a.t <= DASH.lungeTime + 0.05) || !!a.tech?.slide)) || clawLunge(f) || assistLunge(f);
  };
  /** 寄せの踏み込み（2026-12-28。game/combat.js の assistStep）：近い敵の手前まで、試合の計算が体を前へ動かす */
  function assistLunge(f) {
    const a = f.action, S = a?.kind === 'attack' && a.assist;
    if (a?.kind === 'leap' || (a?.kit && a.moving)) return true;   // 英雄の飛びかかり・跳び退き（2026-12-28 の 2 回目。game/hero-moves.js）
    return !!S && S.L > 0 && a.t <= S.moveEnd + 0.05;
  }
  /** 魔物の踏み込み（耕屍の拘束攻撃は lungeAt の間・連擊は steps の間。combat.js の claw）：試合の計算が体を前へ動かす */
  function clawLunge(f) {
    const a = f.action;
    if (a?.kind !== 'claw') return false;
    const S = a.move?.steps;
    if (S) for (let i = 0; i < S.length; i++) if (a.t >= S[i][0] && a.t <= S[i][1] + 0.05) return true;
    const L = a.lunge ?? a.move?.lunge ?? 0;
    return L > 0 && a.t <= (a.move?.lungeAt?.[1] ?? a.move?.windup ?? 0) + 0.05;
  }
  let wasScripted = false, twistBase = null;
  setBtn(searchBtn, ICONS.eye, L.search);
  // 姿勢ボタン：押したときにすること（立っていれば「しゃがむ」、しゃがむ・伏せていれば「立つ」）。長押しで伏せる
  const stanceBtn = document.getElementById('btn-stance');
  let stanceShown = '';
  const refreshStance = () => {
    // 泳いでいる間は、姿勢ボタンが「潛水」（潜る）・「浮上」（浮く）になる（利用者の指示 2026-11-16。game/swim.js）
    const now = me.swimming ? (me.diving ? 'surface' : 'dive') : (me.stanceTo || me.stance);
    if (now === stanceShown) return;
    stanceShown = now;
    if (now === 'dive') setBtn(stanceBtn, ICONS.dive, L.dive);
    else if (now === 'surface') setBtn(stanceBtn, ICONS.surface, L.surface);
    else if (now === 'stand') setBtn(stanceBtn, ICONS.crouch, L.crouch);
    else setBtn(stanceBtn, ICONS.stand, now === 'prone' ? L.getUp : L.stand);
    stanceBtn.classList.toggle('low', now !== 'stand' && now !== 'dive');
  };
  // 水の中の見え方（目が水面の下にあるとき、画面を青緑に染める）
  const underEl = document.getElementById('underwater');
  let underShown = false;
  combat.on('gasp', ({ fighter }) => { if (fighter === me) { hud.addFeed('息が続かない。水面へ浮いた'); sfx.splash?.(me); } });
  // 天坑から落ちて、下の池（か床）に着いた（game/fall.js）：大きな水音（遠くの bot にも聞こえる）。自分なら知らせる
  const landed = (f, speed, water) => {
    sfx.plunge?.(f, speed, water);
    if (water) senses.noise(f, 'plunge');
    if (f === me && water) hud.addFeed('高い所から水に飛び込んだ');   // 陸に落ちて傷を受けた時は、下の fallHurt で知らせる
  };
  // 落ちた時の傷（2026-12-19。game/combat.js の fallHurt。数は data.js の FALL.hurt）
  combat.on('fallHurt', ({ fighter, height }) => { if (fighter === me) hud.addFeed(`${Math.round(height)} m の高さから落ちて傷を負った`); });
  player.onLand = (speed, water) => { me.y = player.position.y; landed(me, speed, water); };
  refreshStance();
  const hideView = document.getElementById('hideview');

  // 効果音（足音・戦闘・隠れる・鐘など）
  const sfx = createSfx({ terrain, zones, insideHouse, plazas: zones?.plazas || [] });
  wireSounds(sfx, { combat, match, hiding, me });
  // 刻の門（時間が止まっている間に画面をふさぐ鉄の門。ガシャンと閉まり、ガシャン、ガシャンと開く。js/ui/time-gate.js）
  const timeGate = createTimeGate({ sfx });

  // 隠れる・探す：自分が隠れたら隙間から覗く見た目に。近くの bot に見られていたら、その bot は場所を覚えて探しに来る
  // 隠れるところを見たか：隠れる直前に立っていた所が、bot の目（前の 120 度・見える距離・体の半分以上が見える）に入っていたか
  const sees = (b, f, from) => senses.canSee(b, { ...f, ...from, hidden: null });
  hiding.on('hide', ({ fighter, spot, from }) => {
    for (const b of bots) if (b.fighter !== fighter && b.fighter.alive && sees(b.fighter, fighter, from)) b.knowSpot(spot);
    if (fighter !== me) return;
    player.setHide(spot);
    viewModel.setVisible(false);   // 隠れている間は、手元の武器は出さない
    // 一人称：家具の中から隙間を覗く見た目（タンスは扉の縦の隙間、ベッドの下は上が板でふさがる）を重ねる。三人称は「潛伏中」の札だけ
    hideView.className = `hideview ${thirdPerson ? 'third' : spot.kind}`;
    hideView.hidden = false;
    hud.addFeed(spot.kind === 'bed' ? 'ベッドの下に隠れた' : 'タンスの中に隠れた');
  });
  const leaveHideView = () => {
    player.leaveHide(me.x, me.z, me.y, me.yaw);
    viewModel.setVisible(!thirdPerson);
    hideView.hidden = true;
  };
  hiding.on('exit', ({ fighter }) => { if (fighter === me) leaveHideView(); });
  hiding.on('found', ({ searcher, victim, spot }) => {
    if (victim === me) { leaveHideView(); hud.centerMsg('見つかった', '動けない……', 2.5); }
    if (searcher === me) hud.addFeed(`${victim.name}を見つけた！ 引きずり出す`);
    else if (victim !== me && Math.hypot(spot.x - me.x, spot.z - me.z) < 25) hud.addFeed(`${searcher.name} が ${victim.name} を見つけた`);
  });
  hiding.on('empty', ({ searcher, spot }) => { if (searcher === me) hud.addFeed(spot.kind === 'bed' ? 'ベッドの下には誰もいない' : 'タンスの中には誰もいない'); });
  combat.on('lethal', ({ attacker, target, how }) => {
    if (attacker === me) hud.addFeed(how === 'backstab' ? `背刺：${target.name}を倒した` : `致命の一撃：${target.name}を倒した`);
  });
  // ぴったり回避（無敵の間に攻撃をかわした）：画面が一瞬白く光る（音は audio/sfx.js）
  const perfectEl = document.getElementById('perfect');
  const flash = (kind, el = null) => {
    perfectEl.classList.remove('on', 'slow', 'jg', 'fin'); void perfectEl.offsetWidth;
    if (kind) perfectEl.classList.add(kind);
    perfectEl.style.setProperty('--el', el || '');
    perfectEl.classList.add('on');
  };
  combat.on('dodged', ({ target }) => { if (target === me) flash(null); });
  // ジャスト回避・ジャストガード・コンボの締め（2026-12-28 の 2 回目。game/hero-moves.js）：光だけ（字は出さない。音は audio/sfx.js）
  let slowTimer = 0;
  combat.on('justDodge', ({ fighter }) => {
    if (fighter !== me) return;
    flash('slow');
    document.body.classList.add('just-slow');
    clearTimeout(slowTimer);
    slowTimer = setTimeout(() => document.body.classList.remove('just-slow'), JUST.slowTime * 1000);
  });
  combat.on('justGuard', ({ fighter }) => { if (fighter === me) flash('jg'); });
  // 連擊の段の点（攻擊ボタンの上。2026-12-28 の 2 回目）：英雄の技（kitMove）が出るたびに、その種類の段の数だけ点を並べ、済んだ段を塗る。
  //   次の段は輪が光る。技が終わって 1.2 秒で消える（マルチの子も、送られてきた出来事で同じに出る）
  const chainEl = document.getElementById('steps');
  let chainLast = null, chainShown = '';
  combat.on('kitMove', ({ fighter, kind, step }) => { if (fighter === me && CHAIN_LEN[kind]) chainLast = { kind, step, at: performance.now() }; });
  combat.on('special', ({ fighter }) => { if (fighter === me) chainLast = null; });
  const showChain = () => {
    if (!chainEl) return;
    const busy = !!me.action?.kit;
    if (chainLast && busy) chainLast.at = performance.now();
    const on = !!chainLast && me.alive && performance.now() - chainLast.at < 1200;
    const key = on ? `${chainLast.kind}${chainLast.step}` : '';
    if (key === chainShown) return;
    chainShown = key;
    if (!on) { chainEl.classList.add('fade'); return; }
    const { kind, step } = chainLast, len = CHAIN_LEN[kind];
    chainEl.hidden = false;
    chainEl.className = `steps ${kind}`;
    chainEl.innerHTML = Array.from({ length: len }, (_, i) => `<i class="${i <= step ? 'done' : ''}${i === step + 1 ? ' next' : ''}"></i>`).join('');
  };
  const FIN_COLOR = { water: 'rgba(90, 170, 255, .55)', thunder: 'rgba(190, 130, 255, .55)', earth: 'rgba(210, 160, 90, .55)', fire: 'rgba(255, 110, 50, .55)',
    wind: 'rgba(150, 240, 200, .5)', holy: 'rgba(255, 236, 160, .6)' };
  combat.on('comboFinish', ({ fighter }) => { if (fighter === me) flash('fin', FIN_COLOR[me.enchant || elementOfChar(me.char)]); });
  // 教練で自分が「やられた」（倒れない）：動きが終わったら、置き直してやり直す（その教練に retry があるとき）
  let retryWait = false;
  combat.on('spared', ({ target }) => {
    if (target !== me) return;
    hud.hurt(1);
    hud.centerMsg('やられた', lesson?.retry ? (lesson.retryMsg || 'もう一度') : training ? '訓練場では倒れない' : '教練では倒れない', 2.6);
    retryWait = !!lesson?.retry;
  });
  // 手元の武器（模型が読めなかった時の一人称）。魔物を操作している間は三人称だけなので要らない
  const viewModel = me.creature ? { setVisible() {}, update() {}, paused: false } : createViewModel(player.camera, me);
  // 鷹の目の見え方（白黒にして、敵の体温を壁越しに描く）：前は弓兵の鷹目。2 回目で弓兵の必殺技「颶風一矢」に使う（me.hawkEye：残りの秒）
  const heat = createHeatVision(player.camera);
  const dust = createUltDust(app, player.camera);  // 砂煙（必殺技の地の属性）
  combat.on('dust', (e) => dust.burst(e));
  // 叢鬼が潜る・飛び出す時は、同じ砂煙で土を舞わせる（2026-12-06。飛び出す時は体と一緒にすぐ舞い上がる）。遠い所は立てない。
  //   必殺技の砂煙の色・広さのままだと、明るい昼に白い霧のように見えたので、濃い茶色で狭く・少なく
  const SOIL = [0.34, 0.25, 0.15];
  const soilPuff = (f, lift) => {
    const c = player.camera.getPosition();
    if (Math.hypot(f.x - c.x, f.z - c.z) > 45) return;
    dust.burst({ x: f.x, y: f.y ?? terrain.heightAt(f.x, f.z), z: f.z, lift, tint: SOIL, spread: 0.45, count: 20 });
  };
  combat.on('burrow', ({ fighter }) => soilPuff(fighter, 0.35));
  combat.on('emerge', ({ fighter }) => soilPuff(fighter, 0.12));
  // 貫く矢は壁に小さな穴、嵐の大矢（颶風一矢）は人が通れる大きな穴を開ける（world/arrow-holes.js）。破片は render/ult-hero-fx.js
  let heroFx = null;
  const holes = createArrowHoles(app, houses, { materials: villageMaterials, obstacles, sight, onBreak: (e) => { heroFx?.wallBreak(e); sfx.ultHero?.('wallBreak', null, e); } });
  // 必殺技（2026-11-25）：光・衝撃波・粒（みんなの画面。render/ult-fx.js）と、自分の画面だけの演出（render/ult-show.js）
  const ultFx = createUltFx(app, { combat, fighters, camera: player.camera, dust });
  const ultShow = createUltShow({ camera: player.camera, player, views, me, heightAt: terrain.heightAt });
  // 致命攻撃・背刺のカメラ演出（2026-12-05。自分が入れる・受ける時。render/crit-show.js）：2 人を横から映し、一撃で閃光・揺れ・ヒットストップ
  const critShow = createCritShow({ camera: player.camera, player, views, me, heightAt: terrain.heightAt, device: app.graphicsDevice });
  combat.on('critical', (e) => { if (!ultShow.active) critShow.play(e); });
  const blinkScreen = createBlinkScreen();   // 自分のまばたき：一瞬画面が真っ暗（ui/blink.js。bot・クリーチャーは game/combat.js で）
  combat.on('hit', (e) => { if (e.kind === 'fatal' || e.kind === 'backstab') critShow.impact(e); });     // 傷が入った・倒した
  combat.on('spared', (e) => { if (e.how === 'fatal' || e.how === 'backstab') critShow.impact(e); });   // 教練の自分（倒れない）
  // 英雄ごとの必殺技の見た目（水の竜巻と波・稲妻・嵐の大矢など。render/ult-hero-fx.js）
  heroFx = createUltHeroFx(app, { combat, fighters, views, camera: player.camera, fx: ultFx, me, dust, flare: (...a) => miracleFx.flare(...a), firstPerson: () => !thirdPerson && !ultShow.active && !critShow.active && !spectating });
  combat.on('ult', ({ fighter, ult, time, at }) => { if (fighter === me && ult) ultShow.play(me, ult, { time, at }); });
  combat.on('ultBurst', (e) => ultShow.burst(e));
  combat.on('ultPierce', ({ fighter, slash }) => { if (fighter === me) ultShow.kick(slash ? 0.09 : 0.04, slash ? 0.14 : 0.06); });   // 自分の稲妻・斬撃の手ごたえ
  combat.on('ultWind', ({ fighter, phase }) => { if (phase === 'release' && Math.hypot(fighter.x - me.x, fighter.z - me.z) < 30) ultShow.kick(fighter === me ? 0.08 : 0, fighter === me ? 0.2 : 0.08); });
  combat.on('auraStrike', ({ x, z }) => { const d = Math.hypot(x - me.x, z - me.z); if (d < 18) ultShow.kick(0, 0.08 * (1 - d / 18)); });
  match.on('eliminated', ({ victim }) => { if (victim === me) { ultShow.cancel(); critShow.cancel(); } });
  const arrows = createProjectileViews(app, combat);
  let thirdPerson = false;
  // 祓魔僧の奇跡の見た目（護符に集まる光・光の柱・加護の輪・光壁・清めの炎・燃える人。render/miracle-fx.js）
  const miracleFx = createMiracleFx(app, { combat, fighters, views, camera: player.camera, firstPerson: () => !thirdPerson && !spectating, me });
  // 血の跡（耕屍の鍬で出血が 100% になった所。2026-12-05。render/blood.js）
  const blood = createBloodMarks(app, { combat, groundAt: groundAt || ((x, z) => terrain.heightAt(x, z)) });
  // 誦屍の呪詛・召喚の見た目（2026-12-05。render/curse-fx.js）：溜めの闇と捲れる頁・衝撃波・呪いの靄・闇の輝石・割れる地面
  const curseFx = createCurseFx(app, { combat, camera: player.camera, bodies: match.bodies, viewOf: (f) => views.get(f) || null, groundAt: groundAt || ((x, z) => terrain.heightAt(x, z)) });
  // 狂信の見た目（2026-12-06。render/zeal-fx.js）：光る目と、体から立ちのぼる暗い赤の気
  const zealFx = createZealFx(app, { bodies: match.bodies, viewOf: (f) => views.get(f) || null, camera: player.camera, fx: ultFx, me,
    firstPerson: () => !thirdPerson && !ultShow.active && !critShow.active && !spectating });
  // 紅炬の松明の火・吹く炎・叩きつけの火の粉（2026-12-14。render/torch-fx.js）
  const torchFx = createTorchFx(app, { combat, bodies: match.bodies, viewOf: (f) => views.get(f) || null, camera: player.camera, fx: ultFx });
  // 叢鬼のツルと抱擁の棘（2026-12-06。render/vine-fx.js）
  const vineFx = createVineFx(app, { combat, bodies: match.bodies, viewOf: (f) => views.get(f) || null, camera: player.camera,
    groundAt: groundAt || ((x, z) => terrain.heightAt(x, z)), fx: ultFx });
  // 一人称でも自分の体（模型）を映す：手・腕・盾・脚が見える（頭は隠す。render/character-view.js）。
  // 模型が読めなかったとき（仮の人形）だけ、画面の手前に武器だけを出す（render/viewmodel.js）
  const fpBody = !!views.get(me).setFirstPerson;
  /** 自分の見え方を、今の状態（一人称・三人称・壁裏・隠れている・観戦）に合わせる（毎フレーム） */
  function refreshMyView() {
    const v = views.get(me);
    // 騎頸で肩に乗っていた間だけの三人称：降りて着いたら一人称へ戻す（乗っている間に視點を三人称へ切り替えた時は、そのまま）
    if (rideThird && me.action?.kind !== 'ride') { rideThird = false; if (!thirdPerson && !spectating && player.viewMode === 'third') player.setViewMode('first'); }
    const third = thirdPerson || rideThird || ultShow.active || critShow.active;   // 三人称（確認用）。壁裏隠れも一人称。必殺技・致命攻撃・騎頸のカメラの間は体を全部映す
    // 隠れている・観戦している・一人称で泳いでいる（体が水平になり、目の前をふさぐ）：自分の体は出さない
    const gone = !!me.hidden || !!spectating || (!!me.swimming && !third);
    const body = !gone && (third || (fpBody && me.alive));   // 倒れた後は（観戦に移るまで）一人称で自分の体を出さない
    v.setVisible(body);
    v.setFirstPerson?.(body && !third);
    v.setHeadHidden?.(body && third && player.thirdDistance < 0.7);   // 三人称のカメラが壁に押されて頭のすぐ後ろまで寄った：兜を隠す
    v.setFpLeftHidden?.(body && !third && SCRIPTED.has(me.action?.kind));   // 一人称の致命攻撃などの間：左腕と楯で前が見えなくならないように
    viewModel.setVisible(!gone && !third && !fpBody && me.alive);
    player.setEyeOffset(body && !third ? clearEye(v.eyeOffset) : null);
  }
  /**
   * 一人称の致命攻撃・背刺の間（する側・される側）：目が相手の体（鎧・マント）の中に入らないよう、相手の体の軸から
   * CRIT_EYE_CLEAR m より近ければ、目を体の後ろの向きへ下げる（2026-12-05。背刺は 0.64 m まで寄るので、大きな鎧の背中に目が埋まっていた）
   */
  const CRIT_EYE_CLEAR = 0.62, CRIT_EYE_BACK = 0.5, eyeKept = { x: 0, y: 0, z: 0 };
  function clearEye(off) {
    const a = me.action, t = a?.kind === 'critical' ? a.target : a?.kind === 'critted' ? a.by : null;
    if (!off || !t?.alive) return off;
    // 体の向きの座標（前は -Z）→ 世界
    const r = (me.yaw * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    const dx = me.x + c * off.x + s * off.z - t.x, dz = me.z - s * off.x + c * off.z - t.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= CRIT_EYE_CLEAR * CRIT_EYE_CLEAR) return off;
    // 後ろの向き (s, c) へ k m 下げると、相手の軸からちょうど CRIT_EYE_CLEAR m（下げすぎないよう CRIT_EYE_BACK m まで）
    const b = dx * s + dz * c;
    const k = Math.min(CRIT_EYE_BACK, -b + Math.sqrt(Math.max(0, b * b - d2 + CRIT_EYE_CLEAR * CRIT_EYE_CLEAR)));
    eyeKept.x = off.x; eyeKept.y = off.y; eyeKept.z = off.z + k;
    return eyeKept;
  }

  // 戦闘の知らせ：自分が与えたダメージの数字、自分が受けたときの赤い縁
  combat.on('hit', ({ attacker, target, amount, guarded }) => {
    if (attacker === me) hud.showDamage(player.camera, target.x, (target.y ?? terrain.heightAt(target.x, target.z)) + 1.6, target.z, amount, guarded);
    if (target === me) hud.hurt(amount / 25);
  });
  // 頭上の体力の棒：自分が傷を与えた相手は 6 秒出す（楯で受けられて傷が 0 の時は出さない）
  const tagTimers = new Map(), tagShown = new Map(), TAG_PLAIN = { locked: false }, TAG_LOCKED = { locked: true };
  combat.on('hit', ({ attacker, target, amount }) => { if (attacker === me && target !== me && amount > 0) tagTimers.set(target, 6); });
  // 手応え（2026-12-28。game/combat.js の meleeHit）：英雄の近接が当たった一瞬、当てた人と受けた人の動きを止める
  //   止めるのは前からあるヒットストップ（character-view.js・cage-view.js の hitstop。致命攻撃・必殺技の見せ場と同じ）
  combat.on('hitStop', ({ fighter, targets, time }) => { views.get(fighter)?.hitstop?.(time); for (const t of targets || []) views.get(t)?.hitstop?.(time); });
  combat.on('shieldPushed', ({ attacker, target }) => {
    if (target === me) { hud.hurt(0.25); hud.addFeed('楯で押し返された'); }
    else if (attacker === me) hud.addFeed(`${target.name}を楯で押し返した`);
  });

  // 脱落したら、生き残りを肩越しに観戦する
  let spectating = null;
  const spectateEl = document.getElementById('spectate');
  const nextSpectate = () => {
    const alive = fighters.filter((f) => f.alive && f !== me);
    if (!alive.length) return;
    const i = alive.indexOf(spectating);
    spectating = alive[(i + 1) % alive.length];
    document.getElementById('spectate-name').textContent = `${L.spectating}：${spectating.name}`;
  };
  document.getElementById('spectate-next').addEventListener('click', nextSpectate);
  match.on('eliminated', ({ victim }) => {
    if (victim === me) {
      setTimeout(() => {
        if (match.state !== 'running') return;
        document.querySelector('.vitals').hidden = true;
        document.getElementById('btn-attack').hidden = true;
        document.getElementById('btn-left').hidden = true;
        document.getElementById('btn-dodge').hidden = true;
        stanceBtn.hidden = true; shieldBtn.hidden = true; swapBtn.hidden = true; heavyBtn.hidden = true;
        useBtn.hidden = true;
        searchBtn.hidden = true;
        if (doorBtn) doorBtn.hidden = true;
        lanternBtn.hidden = true;
        hideView.hidden = true;
        spectateEl.hidden = false;
        nextSpectate();
      }, 2500);
    } else if (victim === spectating) {
      setTimeout(nextSpectate, 1500);
    }
  });
  match.on('end', () => { spectateEl.hidden = true; });

  const world = { obstacles, groundAt, heightAt: terrain.heightAt, hiding, cover, sight, senses, water: terrain.waterAt || null, get areaRadius() { return match.areaRadius; },
    /** 洞窟（world/cave-plan.js）：bot が中を道なりに歩く・口から出入りするのに使う */
    cave: terrain.land?.cave || null,
    /** 地上の道案内（2026-12-19。game/land-route.js）：崖をまたぐ所へは、道（中嶽の螺旋の道ほか）をたどる。訓練場には無い */
    route: !training && plan?.roads?.length ? createLandRoute({ heightAt: terrain.heightAt, roads: plan.roads }) : null,
    /** 村の中か（bot が行く所を選ぶ：中嶽の上は頂の村だけ） */
    villageAt: zones?.villageAt || null,
    /** f が今、致命攻撃・背刺を入れられる相手 { target, type } か null（bot が攻擊ボタンを押すか決める。game/critical.js） */
    criticalTarget: (f) => combat.criticalTarget(f),
    /** 隠れる・出る（動きをしてから。game/hide-acts.js） */
    hideIn: (f, spot) => combat.hideIn(f, spot), hideOut: (f) => combat.hideOut(f) };

  // クリーチャー（2026-12-04。game/creatures.js・game/creature-ai.js）：出す・消す・考えるのは親か一人の試合だけ（子は親の様子を写す）
  const creatureDirector = match.creatures.length && !isGuest ? createCreatureDirector({ match, rng: createRandom(config.seed + 7000), plan, obstacles, zones,
    insideHouse, heightAt: terrain.heightAt, groundAt, sight, combat, soilAt }) : null;
  if (creatureDirector) creatureMinds = createCreatureMinds({ match, combat, senses, world, rng: createRandom(config.seed + 7100), doors });
  // 見た目：出ている間（倒れた体が消えるまで）だけ作り、消えたら片付ける。カメラから CREATURE_RULES.cull m より遠いものは描かない（iPad の重さ）
  function creatureView(c) {
    const T = CREATURES[c.creature], m = creatureModels.get(c.creature);
    if (!m) return createFighterView(app, c, terrain);
    if (T.look.rig) return createCageView(app, c, terrain, m);   // 籠屍：脚を計算で動かす（render/cage-view.js）
    const tools = (T.look.tools || []).map((t) => ({ socket: t.socket, rot: t.rot, model: createWeaponModel(t.id), thrown: !!t.thrown }));
    return createCharacterView(app, c, terrain, { ...m, cape: null, size: T.size, tools, chain: T.look.chain ? ballChain : null });
  }
  const camPos = new pc.Vec3();
  function syncCreatures(dt) {
    if (!match.creatures.length) return;
    camPos.copy(player.camera.getPosition());
    for (const c of match.creatures) {
      let v = views.get(c);
      const want = begun && !c.dormant;
      if (v && want && v._type !== c.creature) { v.destroy?.(); views.delete(c); v = null; }   // 召喚の入れ物：前と違う種類の屍が入った
      if (want && !v) {
        v = creatureView(c);
        v._type = c.creature;
        views.set(c, v);
      } else if (!want && v) { v.destroy?.(); views.delete(c); continue; }
      if (!v) continue;
      const near = Math.hypot(c.x - camPos.x, c.z - camPos.z) < CREATURE_RULES.cull;
      v.setVisible(near);
      if (near) v.update(dt, c.moving || 0);
    }
  }
  match.on('eliminated', ({ victim }) => { hiding.drop(victim); cover.drop(victim); });
  hiding.on('hide', ({ fighter }) => cover.drop(fighter));
  // 壁裏隠れ：一人称のまま（体の見え方は refreshMyView が毎フレーム合わせる）
  cover.on('enter', ({ fighter }) => {
    if (fighter !== me) return;
    hud.addFeed('壁に背を付けた（スティックで壁際を歩く。離れるときは「離壁」）');
  });
  cover.on('exit', ({ fighter }) => {
    if (fighter !== me) return;
    player.setCover(null);
    me.x = player.position.x; me.z = player.position.z; me.yaw = player.yaw;
  });
  match.on('eliminated', ({ victim }) => { if (victim === me) player.setFrozen(true); });
  match.on('end', (res) => { if (!lesson && !training) setTimeout(() => hud.showResult(res), 1200); });   // 教練では試合の結果を出さない（手順の札に「教練達成」）
  match.on('rewardChosen', ({ fighter }) => { if (fighter === me) player.speedScale = me.stats.speed; });

  // 刻を越えると体力が上限の 5 割戻る（2026-12-05。利用者の指示。game/match.js の endPhase）
  match.on('phaseHeal', ({ fighter, amount }) => { if (fighter === me) hud.addFeed(`刻を越えた：体力が ${Math.round(amount)} 戻った`); });
  // bot はフェーズ報酬を少し考えてから選ぶ（手順 3 で、キャラに合った選び方にする）
  match.on('phaseEnd', () => {
    for (const b of bots) {
      if (!b.fighter.alive) continue;
      setTimeout(() => match.chooseReward(b.fighter, Math.floor(rng.next() * 3)), 1000 + rng.next() * 3000);   // 時間が止まっている 5 秒のうちに
    }
  });

  // 教練：手順の札を出し、出来事を数えて手順を進める（game/tutorial.js・ui/tutor-panel.js）
  const tutor = lesson ? createTutorState(lesson, { me, combat, cover, match, bots: fighters.filter((f) => f !== me) }) : null;
  const tutorPanel = lesson ? createTutorPanel(lesson, me.char) : null;
  // 始まりの知らせ。棺桶から出てから始まる試合（staged）では、出た時（begin）に出す
  let begun = !staged;
  const NET_HOLD = 25;   // マルチの親が、子が棺桶から出るのを待つ長さ（秒）
  let holdT = isHost ? 0 : NET_HOLD, holdShown = false;
  const opening = () => {
    if (lesson) hud.centerMsg(`教練・${lesson.name}`, lesson.desc);
    else if (training) hud.centerMsg('訓練場', '右上の「具」（P・クリエイト）で、自分の人物・相手・状態を選ぶ', 4);
    else hud.centerMsg(`${match.phaseInfo.name}・${TIMES[match.phaseInfo.time].name}`, match.phaseInfo.note);
  };
  if (begun) opening();
  else { for (const v of views.values()) v.setVisible(false); viewModel.setVisible(false); }   // 棺桶から出るまで、誰の体も（手元の武器も）出さない
  // 時間帯：フェーズが進むと変わる（朝 → 昼 → 夕暮れ → 深夜）
  timeOfDay?.set(training ? 'day' : match.phaseInfo.time, 2);   // 訓練場はいつも白晝
  match.on('phaseStart', ({ info }) => timeOfDay?.set(info.time, 20));   // 20 秒かけてゆっくり移り変わる

  // テスト用の操作：設定画面のボタンと、?debug=1 のときの画面上のボタンから使う
  function debugAction(act) {
    if (match.state !== 'running' || isGuest) return;   // マルチの子は試合を計算しないので、確かめ用の操作もできない
    if (act === 'kill-bot') {
      const target = fighters.find((f) => !f.isPlayer && f.alive);
      if (target) match.eliminate(target, me.alive ? me : null);
    } else if (act === 'die') {
      if (me.alive) match.eliminate(me, fighters.find((f) => !f.isPlayer && f.alive) || null);
    } else if (act === 'skip') {
      match.timeLeft = 0.01;
    }
  }
  if (debug) {
    const panel = document.getElementById('debug');
    panel.hidden = false;
    panel.addEventListener('click', (e) => { if (e.target.dataset.act) debugAction(e.target.dataset.act); });
  }
  document.getElementById('again').onclick = () => returnToHall();   // 試合の後は大廳へ戻る（core/resume.js）
  let tutorDone = false;

  // ---- 訓練場（2026-12-12。利用者の指示「チェインカウンターや、難しい条件もすぐに可能とする」。game/training.js・ui/training-panel.js・world/arena.js）----
  //   相手は 1 人：英雄の記録（heroFoe。替える時は同じ記録の中身を入れ替える）か、魔物の入れ物（slot 'train'）。
  //   道具の板で、相手・動き・状態（崩す）・自分の溜まりを選ぶ。連鎖（続けて当てた数）を数えて大きく出す
  const trainer = training && !isGuest ? (() => {
    const heroFoe = fighters[1];
    const slot = match.creatures.find((c) => c.slot === 'train');
    // 纏は英雄なら初めから付いている（2026-12-28 の 2 回目。刻の報酬を無くした）。control は「特殊の待ち時間を短く」（前は操を覚える）
    const S = { foe: `hero:${heroFoe.char}`, role: 'still', beast: false, full: false, enchant: !!me.enchant, control: false, quiet: 0, busy: false, crowd: 0 };
    const crowdSlots = match.creatures.filter((c) => c.slot === 'crowd');   // 群（2026-12-28）：まわりに置く耕屍
    const chain = createChain(me, combat);
    const foeNow = () => (S.beast ? slot : heroFoe);
    const ROLE_OK = { still: [true, true], guard: [true, false], attack: [true, false], fight: [true, true] };   // [英雄, 魔物]
    // 自分の前 TRAINING.foeDist m（場の壁より内側）。相手はこちらを向く
    function spotAhead() {
      const a = me.yaw * Math.PI / 180;
      let x = me.x - Math.sin(a) * TRAINING.foeDist, z = me.z - Math.cos(a) * TRAINING.foeDist;
      const r = Math.hypot(x, z), lim = TRAINING.radius - 2;
      if (r > lim) { x *= lim / r; z *= lim / r; }
      return { x, z, yaw: Math.atan2(-(me.x - x), -(me.z - z)) * 180 / Math.PI };
    }
    const placeAt = (f, p) => { f.x = p.x; f.z = p.z; f.yaw = p.yaw; f.y = (groundAt || ((x, z) => terrain.heightAt(x, z)))(p.x, p.z, null); };
    /**
     * 群（2026-12-28。英雄の動きの完成の①。囲まれた時の寄せを試す）：自分のまわり（左右・後ろ）に耕屍を n 体置く。0 で消す。
     * 動きは相手と同じ（實戰なら襲ってくる。ほかは立つだけ）
     */
    async function setCrowd(n) {
      if (S.busy) return;
      n = Math.max(0, Math.min(crowdSlots.length, n | 0));
      S.busy = true;
      try {
        if (n > 0) await loadBeast('farmer');
        const at = TRAINING.crowdAt[n] || [];
        crowdSlots.forEach((c, i) => {
          if (i >= n) { if (!c.dormant) { c.alive = false; c.dormant = true; c.action = null; c.still = false; } return; }
          const a = (me.yaw + at[i]) * Math.PI / 180;
          let x = me.x - Math.sin(a) * TRAINING.crowdDist, z = me.z - Math.cos(a) * TRAINING.crowdDist;
          const r = Math.hypot(x, z), lim = TRAINING.radius - 1.5;
          if (r > lim) { x *= lim / r; z *= lim / r; }
          creatureDirector.spawnNow(c, { x, z, yaw: Math.atan2(-(me.x - x), -(me.z - z)) * 180 / Math.PI, type: 'farmer' });
          c.deathless = true;
        });
        S.crowd = n;
        applyCrowdRole();
        hud.addFeed(n ? `まわりに耕屍を ${n} 體置いた` : '群を消した');
        panel.setFoe(S);
      } finally { S.busy = false; }
    }
    const applyCrowdRole = () => { for (const c of crowdSlots) if (c.alive) c.still = S.role !== 'fight'; };
    /** 英雄の相手の動き（bot を作り直す）・魔物の相手の動き（still の印） */
    function applyRole() {
      applyCrowdRole();
      if (S.beast) {
        if (!slot.alive) return;
        slot.still = S.role === 'still';
        if (slot.still && slot.under) { slot.under = false; slot.lift = 0; }   // 叢鬼：地中から出して立たせる
        return;
      }
      const b = S.role === 'fight' ? createBot(heroFoe, createRandom(config.seed + 300 + Math.floor(rng.next() * 1000)), match.bodies)
        : createTutorBot(heroFoe, S.role === 'attack' ? 'attacker' : S.role, me, { real: true });
      const i = bots.findIndex((x) => x.fighter === heroFoe);
      if (i >= 0) bots[i] = b; else bots.push(b);
      botOf.set(heroFoe, b);
    }
    /** 英雄を相手にする：模型・武器を読み、記録の中身を、その英雄の新しい記録に入れ替える（同じ記録なので、試合・戦いの並びはそのまま） */
    async function setHero(char, at) {
      const nf = createFighter({ id: heroFoe.id, name: CHARACTERS[char].name, char, isPlayer: false, color: heroFoe.color, loadout: randomLoadout(char, () => rng.next()) });
      const mid = CHARACTERS[char].model;
      await Promise.all([
        loadWeaponModels(app, [nf.primary, ...(nf.sidearm ? [nf.sidearm] : []), ...(nf.shield ? ['shield'] : []), ...(nf.left === 'miracle' ? ['talisman'] : [])]),
        models.has(mid) ? null : loadCharacterModel(app, mid).then((m) => models.set(mid, m)).catch((err) => console.warn(err)),
      ]);
      views.get(heroFoe)?.destroy?.();
      hiding.drop(heroFoe); cover.drop(heroFoe);
      for (const k of Object.keys(heroFoe)) if (!(k in nf)) delete heroFoe[k];
      Object.assign(heroFoe, nf);
      heroFoe.bot = true; heroFoe.deathless = true;
      placeAt(heroFoe, at);
      const m = models.get(mid);
      const v = m ? createCharacterView(app, heroFoe, terrain, m) : createFighterView(app, heroFoe, terrain);
      v.setVisible(begun);
      views.set(heroFoe, v);
    }
    /** 英雄の相手を場から外す（魔物を相手にする間。倒れた扱いにはしない＝試合は終わらない） */
    function parkHero() {
      if (!heroFoe.alive) return;
      heroFoe.alive = false; heroFoe.action = null; heroFoe.guarding = false;
      heroFoe.x = 0; heroFoe.z = -(TRAINING.wall + 30);   // 壁の外の遠い所
      views.get(heroFoe)?.setVisible(false);
    }
    /** 魔物の模型（と、その誦屍が呼ぶ屍・持つ道具・鎖と鉄球）を読む */
    async function loadBeast(type) {
      const kinds = [type, ...(CREATURES[type].summon?.kinds || [])];
      const tools = kinds.flatMap((k) => (CREATURES[k].look?.tools || []).map((x) => x.id));
      await Promise.all([
        loadWeaponModels(app, tools),
        ...kinds.filter((k) => !creatureModels.has(k)).map((k) => loadCharacterModel(app, CREATURES[k].look.model, 'creatures').then((m) => creatureModels.set(k, m)).catch((err) => console.warn(err))),
        !ballChain && kinds.some((k) => CREATURES[k].look?.chain) ? loadBallChain(app).then((b) => { ballChain = b; }) : null,
      ]);
    }
    /** 魔物の相手を消す（呼んでいた屍は、主がいなくなって崩れる） */
    function clearBeast() {
      if (slot.dormant) return;
      slot.alive = false; slot.dormant = true; slot.action = null; slot.still = false;
    }
    async function chooseFoe(key) {
      if (S.busy || key === S.foe) return;
      S.busy = true;
      const [kind, id] = key.split(':');
      try {
        const at = spotAhead();
        if (kind === 'hero') {
          await setHero(id, at);
          clearBeast();
          S.beast = false;
        } else {
          await loadBeast(id);
          parkHero();
          creatureDirector.spawnNow(slot, { x: at.x, z: at.z, yaw: at.yaw, type: id });
          slot.deathless = true;
          S.beast = true;
        }
        if (!ROLE_OK[S.role][S.beast ? 1 : 0]) S.role = 'still';
        S.foe = key; S.quiet = 0;
        applyRole();
        hudLabel[1] = `相手・${foeNow().name}`;
        hud.addFeed(`相手：${foeNow().name}`);
        panel.setFoe(S);
      } finally { S.busy = false; }
    }
    function setRole(role) {
      if (!ROLE_OK[role]?.[S.beast ? 1 : 0]) return;
      S.role = role;
      applyRole();
      panel.setFoe(S);
    }
    function setState(id) {
      const t = foeNow();
      if (!t.alive) return;
      if (id === 'back') {
        // 背を向けさせる：動きは「不動」にする（こちらを向き直らないように）
        if (S.role !== 'still') setRole('still');
        if (t.under) { t.under = false; t.lift = 0; }
        t.yaw = Math.atan2(-(t.x - me.x), -(t.z - me.z)) * 180 / Math.PI;
        hud.addFeed(`${t.name}が背を向けた`);
        return;
      }
      if (combat.trainState(t, id, me)) hud.addFeed(`${t.name}：${id === 'break' ? '無防備' : panelName(id)}`);
      else hud.addFeed('その状態にはできない');
    }
    const panelName = (id) => document.querySelector(`#train [data-state="${id}"] .tr-name`)?.textContent || id;
    /**
     * 自分の人物を替える（2026-12-12。利用者の指示「入ってから具でいつでも変えれるように」）：人物の模型・ボタン・操作の作りが人物ごとに違うので、
     *   訓練場を読み込み直す（core/resume.js の enterArena）。相手・動き・常滿・纏・操・連鎖の最高は、読み込み直した後に戻す（下の keep）
     */
    function switchSelf(key) {
      const [kind, id] = key.split(':');
      const creature = kind === 'beast' && CREATURES[id]?.play ? id : null;
      const char = kind === 'hero' && CHARACTERS[id] ? id : me.char;   // 魔物にする時も、下に敷く英雄の記録は今のまま
      if (kind === 'hero' && !CHARACTERS[id]) return;
      if (kind === 'beast' && !creature) return;
      if ((me.creature || null) === creature && (creature || char === me.char)) return;   // 今と同じ
      hud.addFeed(`${creature ? CREATURES[creature].name : CHARACTERS[char].name}に替える…`);
      panel.setSwitching(key);
      enterArena({ char, creature, keep: { foe: S.foe, role: S.role, full: S.full, enchant: S.enchant, control: S.control, best: chain.state.best, crowd: S.crowd } });
    }
    function setSelf(id) {
      if (id === 'fill') { trainRefill(me); hud.addFeed('満タンにした'); return; }
      if (id === 'full') { S.full = !S.full; me.ultFree = S.full; if (S.full) trainRefill(me); }
      else if (id === 'enchant' && !me.creature) { S.enchant = !S.enchant; me.enchant = S.enchant ? elementOfChar(me.char) : null; }
      else if (id === 'control' && !me.creature) {   // 特殊の待ち時間を短く（game/kits.js の SPECIAL.free 秒。天啓聖者の操の聖化も）
        S.control = !S.control; me.spFree = S.control; me.ctrlFree = S.control; me.ctrl ||= { cool: 0 };
        if (S.control && me.sp) me.sp = me.sp.map((v) => Math.min(v, SPECIAL.free));
      }
      panel.setFoe(S);
    }
    const panel = createTrainingPanel({
      me,
      onAction(act, v) {
        if (act === 'foe') chooseFoe(v);
        else if (act === 'me') switchSelf(v);
        else if (act === 'role') setRole(v);
        else if (act === 'state') setState(v);
        else if (act === 'self') setSelf(v);
        else if (act === 'crowd') setCrowd(Number(v));
        else if (act === 'reset') { chain.reset(); hud.addFeed('連鎖の最高を 0 に戻した'); }
        else if (act === 'leave') returnToHall();
      },
    });
    panel.setFoe(S);
    // 人物を替えて読み込み直した：前に選んでいた物を戻す（相手が魔物なら呼び直してから、動きを戻す）
    const keep = training?.keep;
    if (keep) {
      if (keep.full) setSelf('full');
      if (!me.creature && 'enchant' in keep && !!keep.enchant !== S.enchant) setSelf('enchant');
      if (keep.control && !me.creature) setSelf('control');
      chain.state.best = keep.best || 0;
      const role = () => { if (keep.role && keep.role !== S.role) setRole(keep.role); if (keep.crowd) setCrowd(keep.crowd).catch((err) => console.warn(err)); };
      if (/^beast:/.test(keep.foe || '') && TRAIN_BEASTS.includes(keep.foe.slice(6))) chooseFoe(keep.foe).then(role).catch((err) => console.warn(err));
      else role();
    }
    // 相手が打たれていない間が TRAINING.heal 秒続いたら、体力を戻す
    combat.on('hit', ({ target }) => { if (target === foeNow()) S.quiet = 0; if (target.slot === 'crowd') target._quiet = 0; });
    combat.on('spared', ({ target }) => { if (target === foeNow()) hud.addFeed(`${target.name}を倒した（體力を戻した）`); });
    return {
      get state() { return S; },
      chain,
      panel,
      get foe() { return foeNow(); },
      chooseFoe, setRole, setState, setSelf, switchSelf, setCrowd,
      update(dt) {
        chain.update(dt);
        panel.setChain(chain.state);
        const t = foeNow();
        if (t.alive && t.stats.hp < t.stats.maxHp && (S.quiet += dt) >= TRAINING.heal) t.stats.hp = t.stats.maxHp;
        if (S.full) trainRefill(me);
        if (t.alive && me.alive) tagShown.set(t, lock?.target === t ? TAG_LOCKED : TAG_PLAIN);   // 相手の体力の棒はいつも出す
        for (const c of crowdSlots) if (c.alive && c.stats.hp < c.stats.maxHp && (c._quiet = (c._quiet || 0) + dt) >= TRAINING.heal) { c.stats.hp = c.stats.maxHp; c._quiet = 0; }   // 群も、打たれない間が続いたら戻す
      },
    };
  })() : null;

  if (begun) netGuest?.ready();   // すぐ始める時（?intro=0）は、できた所で親へ知らせる
  return {
    match,
    fighters,
    combat,
    bots,
    /** クリーチャー（確かめ用。game/creatures.js の入れ物・出す仕組み） */
    creatures: match.creatures,
    creatureDirector,
    /** 血の跡（確かめ用。render/blood.js） */
    blood,
    /** 呪詛・召喚の見た目（確かめ用。render/curse-fx.js） */
    curseFx,
    /** 狂信の目と闇の気（確かめ用。render/zeal-fx.js） */
    zealFx,
    torchFx,
    vineFx,
    /** 木の物を壊す（確かめ用。game/wood.js・render/wood-fx.js） */
    wood,
    woodFx,
    /** クリーチャーの出し入れ（確かめ用。誦屍の召喚。game/creatures.js） */
    get creatureDirector() { return creatureDirector; },
    /** 訓練場（確かめ用。相手を替える・状態・連鎖。訓練場でなければ null） */
    trainer,
    me,
    /** 棺桶から出た：試合を始める（staged のとき。相手の体を出し、始まりの知らせを出す） */
    begin() {
      if (begun) return;
      begun = true;
      for (const f of fighters) if (f !== me && f.alive) views.get(f).setVisible(true);
      opening();
      netGuest?.ready();   // マルチの子：棺桶から出たと親へ知らせる（親は全員が出るまで時間を進めない）
    },
    get begun() { return begun; },
    /** 三人称のときは自分の体を見せ、手元の武器を隠す */
    /** 三人称のカメラの大きさ：小さい魔物（鎖童 0.66 倍）を操作する時は、その大きさ（0.65 より小さくはしない）。英雄は 1 */
    // look.cam：体の大きさと違うカメラの大きさ（籠屍は高さ 2.8 m なので、カメラを高く遠くする。2026-12-07）
    get cameraScale() { const L = me.creature ? CREATURES[me.creature]?.look : null; if (L?.cam) return L.cam; const s = me.creature ? CREATURES[me.creature]?.size ?? 1 : 1; return Math.max(0.65, Math.min(1, s)); },
    showMyBody(v) {
      thirdPerson = v;   // 魔物も一人称にできる（2026-12-06。利用者の指示「クリーチャーも一人称視点を」）
      if (me.hidden) hideView.className = `hideview ${v ? 'third' : me.hidden.kind}`;   // 隠れている間に視點を替えた：覗く見た目も替える
      if (!begun) return;
      views.get(me).setVisible(v); viewModel.setVisible(!v);
    },   // 棺桶から出るまでは、体も手元の武器も出さない
    /** @param {{attack: boolean, left: boolean, dodge: boolean, moveX: number, moveY: number}} input プレイヤーの右手・左手・回避と移動スティック */
    update(dt, input) {
      // 1 回の計算で進める時間は最大 0.1 秒（裏から戻った直後などに、一気に動いたり判定を飛ばしたりしないように）
      dt = Math.min(dt, 0.1);
      // マルチ（2026-12-03）：親は、子が全員棺桶から出るまで（長くて NET_HOLD 秒）時間を進めない。子は親から届いた様子を写す（試合の計算はしない）
      if (isHost && begun && !netHost.allReady && holdT < NET_HOLD) holdT += dt; else if (isHost) holdT = NET_HOLD;
      if (isGuest) netGuest.receive(dt);
      const hold = isHost ? holdT < NET_HOLD : isGuest ? netGuest.waiting : false;
      if (hold && !holdShown && hud) { holdShown = true; hud.centerMsg('待機', 'ほかの人が棺桶から出るのを待っています', 2.5); }
      if (!isGuest && !hold) match.update(dt);
      // 刻が変わった直後は時間が止まる（match.freeze 秒）：誰も動けず、攻撃も当たらない（戦い・bot・矢を進めない）。報酬だけ選べる
      const frozenTime = match.state === 'running' && match.freeze > 0;
      const running = match.state === 'running' && !frozenTime && !hold;
      player.setFrozen(frozenTime || hold || !me.alive);
      document.body.classList.toggle('timestop', frozenTime);
      timeGate.update(dt, frozenTime ? match.freeze : 0, me.alive && !spectating);   // 倒れて観戦している間は、門を出さない
      for (const v of views.values()) v.setPaused?.(frozenTime);
      player.setAreaRadius(match.areaRadius);
      // 姿勢：ボタン（押す＝しゃがむ／立つ、長押し＝伏せる）。しゃがむ・伏せると遅く、走れず、目が低い
      if (!isGuest && input.stance && running && me.alive && !me.hidden && !me.cover) {   // マルチの子は、姿勢のボタンを親へ送る（親が決めて返す）
        if (me.swimming) {
          // 泳いでいる間：潜る・浮く
          const r = toggleDive(me);
          if (r === 'dive') { hud.addFeed('水の中へ潜った（息が続く間だけ）'); sfx.splash?.(me); }
          else if (r === 'surface') sfx.splash?.(me);
          else if (r === 'nobreath') hud.addFeed('息が整うまで潜れない');
        } else if (!beast) stanceButton(me, input.stance);   // 魔物はしゃがめない（動きが無い）
      }
      player.diveK = me.diveK || 0;
      player.speedScale = me.stats.speed * (me.moveScale ?? 1) * stanceSpeed(me) * (me.zeal > 0 ? CREATURE_RULES.zealSpeed : 1)   // 狂信（讀經）の間は速い
        * (me.under ? beast?.burrow?.crawl ?? 1 : 1);   // 叢鬼が地中を這う（2026-12-06）
      // その場で回る速さ：鎧の重さで決まる（data.js の BODY_TURN）。ひるんでいる間は遅く、伏せていればとても遅い
      player.turnSpeed = BODY_TURN.turn[me.weight] || BODY_TURN.turn.medium;
      player.turnScale = !me.alive ? 0 : (me.stun > 0 ? 0.3 : 1) * (me.stance === 'prone' ? 0.35 : me.stance === 'crouch' ? 0.75 : 1);
      player.noRun = !canRun(me);
      // ボタンは押した瞬間だけ働かせる（押している間ずっと働くと、指を離すまでの数フレームで入って出てしまう：壁裏隠れ・疾驅）
      const ctxPressed = input.context && !held.context, ctx = ctxPressed ? ctxChoice() : '';
      const usePressed = (input.use && !held.use) || ctx === 'use', sprintPressed = input.sprint && !held.sprint, doorPressed = (input.door && !held.door) || ctx === 'door';
      const lanternPressed = input.lantern && !held.lantern, lockPressed = input.lock && !held.lock;
      held.use = !!input.use; held.sprint = !!input.sprint; held.door = !!input.door; held.lantern = !!input.lantern; held.lock = !!input.lock; held.context = !!input.context;
      // 捕捉（ロックオン）：押すと、近くの直接見える敵を捕まえる。捕まえていれば外す
      const lockFree = running && me.alive && !me.hidden && !me.cover && !player.ladder && !spectating;
      if (lockPressed && lockFree) {
        if (lock) releaseLock('manual');
        else {
          const t = lockon.pick(me, match.bodies, player.viewYaw);   // クリーチャーも捕まえられる
          if (t) { lock = { target: t, lostFor: 0, seen: true }; lockCheck = 0; sfx.lock?.(true); hud.addFeed(`${t.name}を捕捉した`); }
          else hud.addFeed('捕捉できる敵がいない（近くに、直接見える敵がいない）');
        }
      }
      if (lock && !lockFree && match.state !== 'running') releaseLock();
      else if (lock && (!me.alive || me.hidden || me.cover || player.ladder || spectating)) releaseLock();
      if (lock && (lockCheck -= dt) <= 0) {   // 続けられるか（1 秒に 10 回）
        const why = lockon.keep(me, lock, 0.1 - lockCheck);
        lockCheck = 0.1;
        if (why) releaseLock(why);
      }
      player.lockAim = lock ? lockon.aimAt(lock.target) : null;
      // ボタン：捕まえられる相手がいない間は暗く（1 秒に 4 回調べる）
      if (!lock && lockFree && (lockFind -= dt) <= 0) { lockFind = 0.25; lockReady = !!lockon.pick(me, match.bodies, player.viewYaw); }
      lockBtn.hidden = !lockFree;
      showLock();
      // 角燈：灯す・外す（いつでも。隠れている間は灯せない）
      if (lanternPressed && running && me.alive && !me.hidden && !beast) {   // 魔物は角燈を持たない
        const on = lanterns.toggle(me);
        sfx.lantern?.(me, on);
        hud.addFeed(on ? '角燈を灯した' : '角燈を外した');
      }
      // 相手（bot）：洞窟の中にいる間は灯し、出たら外す
      if (!isGuest && (botLanternTimer -= dt) <= 0) {   // マルチの子：ほかの人の角燈は親から届く
        botLanternTimer = 0.6;
        const cv = terrain.land?.cave;
        for (const f of fighters) if (!f.human && f.alive) lanterns.set(f, !!cv && cv.inside(f.x, f.z, f.y ?? 0) > 0.6);
      }
      lanternBtn.hidden = !running || !me.alive || !!me.hidden || !!beast;   // 魔物は角燈を持たない
      showLantern();
      // 家の扉：近くの扉を開ける・閉める（扉口に人がいる間は閉められない）
      if (!isGuest && doorPressed && nearDoor && running && me.alive && !me.hidden && !(me.helpless > 0)) {   // マルチの子は、扉のボタンを親へ送る（開け閉めは親から届く）
        if (nearDoor.custom) { if (!nearDoor.toggle(me, fighters)) hud.addFeed('石板の上に人がいて閉められない'); }   // 教会の隠し扉の石板
        else if (!doors.toggle(nearDoor, me, fighters)) hud.addFeed('扉口に人がいて閉められない');
        useTimer = 0;
      }
      // bot は、閉じた扉へ向かって歩いているときに、自分で開ける
      if (doors && !isGuest && (botDoorTimer -= dt) <= 0) {
        botDoorTimer = 0.25;
        for (const f of fighters) {
          if (f.human || !f.alive || f.hidden || f.helpless > 0) continue;
          const d = doors.nearest(f.x, f.z, f.y ?? null, 1.35);
          if (!d || d.open) continue;
          const a = (f.yaw * Math.PI) / 180, dx = d.cx - f.x, dz = d.cz - f.z, dl = Math.hypot(dx, dz) || 1;
          if ((-Math.sin(a) * dx - Math.cos(a) * dz) / dl > 0.25) doors.toggle(d, f, fighters);   // 扉の方を向いている
        }
      }
      doors?.update(dt);
      // 全速力：押したら動き出すのを待ち、動き出したら SPRINT.time 秒。しゃがむ・伏せる・隠れる・倒れると終わる
      if (sprintPressed && running && me.alive) {
        if (sprint.state === 'ready' && canRun(me) && !me.hidden && !me.cover) sprint.state = 'armed';
        else if (sprint.state === 'armed' || sprint.state === 'on') endSprint();
      }
      if ((sprint.state === 'armed' || sprint.state === 'on') && (!me.alive || !canRun(me) || me.hidden || me.cover)) endSprint();
      if (sprint.state === 'armed' && player.moving > 0.12) { sprint.state = 'on'; sprint.left = SPRINT.time; }
      if (running && (sprint.state === 'on' || sprint.state === 'cool')) {
        sprint.left -= dt;
        if (sprint.left <= 0) { if (sprint.state === 'on') { sprint.state = 'cool'; sprint.left = SPRINT.cooldown; } else sprint.state = 'ready'; }
      }
      const sprintOn = sprint.state === 'on';
      player.sprint = sprintOn && !me.action && !me.guarding;
      player.sprintSpeed = SPRINT.speed * me.stats.speed;
      me.sprinting = sprintOn && player.moving > 0.12;   // 全速力で走っている（攻擊ボタンが疾驅攻撃になる。game/combat.js）
      sprintBtn.hidden = !running || !me.alive || !!me.hidden || !!me.cover || !!beast;   // 魔物（耕屍）は走れない
      showSprint();
      ultBtn.hidden = !(myUlt || beastUlt) || !running || !me.alive || !!me.hidden;
      showUlt();
      showEnergy(running && me.alive && !spectating);
      showCtrl(running && me.alive && (!me.hidden || !!myKit) && !spectating);   // 英雄は隠れている間も（特殊＝飛び出して背刺）
      showMiracle(running && me.alive && !me.hidden && !spectating);
      showBuffs();
      showBlind();
      player.setEyeHeight((config.player.eyeHeight * stanceShape(me).eye) / STANCES.stand.eye);
      player.setLift(me.alive ? me.lift || 0 : 0);   // 体が浮いている見た目の高さ（鎖童の騎頸で肩に乗っている・跳んでいる・打ち上げられた）：目とカメラも上げる
      me.gait = (player.moving > 0.75 || me.sprinting) && canRun(me) ? 'run' : player.moving > 0.05 ? 'walk' : 'still';   // 足音の大きさ（bot の耳）
      refreshStance();
      // あなたの位置を、試合の記録へ写す（いずれ人間も試合の計算で動かす）
      // 隠れている間は、隠れ場所が自分の位置（体は動かない）。致命攻撃の動きなど、試合の計算が体を動かす間は写さない（あとで逆に合わせる）
      const scripted = SCRIPTED.has(me.action?.kind);
      // マルチの子：回避・必殺技・押されて下がる間などは、親の計算の位置に合わせる（下で、その位置をプレイヤーの操作へ戻す）
      const netDriven = isGuest && me.alive && combatDriven(me) && netGuest.target(me);
      if (netDriven) { const T = netDriven; me.x = T.x; me.y = T.y; me.z = T.z; me.yaw = T.yaw; me.pitch = player.pitch; me.headYaw = player.headYaw; }
      else if (me.alive && !me.hidden && !me.cover && !scripted) {
        me.x = player.position.x; me.z = player.position.z; me.y = player.position.y; me.pitch = player.pitch; me.headYaw = player.headYaw;
        if (!holdsFacing(me)) me.yaw = player.yaw;   // 攻撃の間は、体の向きは試合の計算の向き（攻撃を入れた時の向き）のまま（2026-12-06。下の holdYaw）
        // 大きい体（籠屍）の中へは入れない：外へ押し出し、操作の位置も合わせる（2026-12-07。game/combat.js の bodyBlock）
        if (combat.bodyBlock(me)) { player.position.x = me.x; player.position.z = me.z; }
      }
      // 川（game/swim.js）：足もとの水の深さ・泳いでいるか。泳ぐ速さはキャラの速さとスタミナで決まる
      if (!me.alive && player.ladder) { player.leaveLadder(); me.ladder = null; }   // 梯子に掴まったまま倒れたら、手を離す
      // 下から梯子を上って、閉じた石板に頭が届いた：押し開ける（重い石の音）
      if (!isGuest && player.ladder && slab && !slab.open && ladderDef && player.position.y > ladderDef.top - 1.45) { slab.toggle(me); hud.addFeed('石板を押し上げて開けた'); }
      if (me.alive && !me.hidden) {
        me.waterDepth = player.waterDepth; me.waterSurface = player.waterSurface; me.swimming = player.swimming;
        me.falling = player.falling;   // 天坑の縦穴を落ちている（game/fall.js。その間は何もできない）
        me.ladder = player.ladder;     // 梯子に掴まっている（その間は何もできない。動きは render/character-view.js）
        if (!isGuest && me.waterDepth > 0.35 && me.stance && me.stance !== 'stand') resetStance(me);   // 水の中ではしゃがめない・伏せられない
      }
      player.swimSpeed = swimSpeed(me);
      // 壁裏隠れ：離れるのは「離壁」か背刺のときだけ。移動スティックを倒すと、壁に背を付けたまま壁際を歩く
      // （スティックの向きを画面の向きで地面の向きにし、壁に沿った分だけ進む）。カメラは三人称で覗く向きを見る
      // 歩く向きの見方（カメラの右と前）は、スティックを倒し始めたときのものを、離すまで使う
      // （壁際を逆へ歩くと覗く向きが変わってカメラが振り向くため、その度に向きが入れ替わらないように）
      const stickOn = Math.hypot(input.moveX, input.moveY) > 0.15;
      if (!me.cover || !stickOn) coverStick = null;
      if (me.cover && running) {
        if (stickOn && !coverStick) {
          const cr = player.camera.right, cf = player.camera.forward, fl = Math.hypot(cf.x, cf.z) || 1;
          coverStick = { rx: cr.x, rz: cr.z, fx: cf.x / fl, fz: cf.z / fl };
        }
        const k = coverStick || { rx: 0, rz: 0, fx: 0, fz: 0 };
        const mx = k.rx * input.moveX + k.fx * input.moveY, mz = k.rz * input.moveX + k.fz * input.moveY;
        const sg = me.cover.seg;
        const along = mx * -sg.nz + mz * sg.nx;   // 壁から外を向いた体の右へ進む量
        const mv = cover.slide(me, Math.max(-1, Math.min(1, along)), dt);
        me.gait = mv > 0 ? 'walk' : 'still';
        const pd = cover.peekDir(me);
        player.setCover({ x: me.x, y: me.y, z: me.z, nx: sg.nx, nz: sg.nz, px: pd.x, pz: pd.z });
      }
      if (me.hidden) { me.yaw = player.yaw; me.pitch = player.pitch; }
      // 回避の向きは、見ている向きから（スティックの向き）。マルチの子は、ボタンを親へ送る（扉は、押した瞬間を 1 フレームだけ送る）
      if (isGuest) netGuest.pushFrame({ ...input, door: doorPressed, context: false }, player.viewYaw, lock?.target || null);
      else if (running) combat.control(me, { ...input, viewYaw: player.viewYaw, lockOn: lock?.target || null });
      myStick.x = input.moveX || 0; myStick.y = input.moveY || 0;   // 特殊ボタンの名前（スティックの向きの技）   // lockOn：寄せ・狙う遠距離は、捕捉した相手を先に（2026-12-28）
      // 攻撃ボタン：溜めている間は縁が光り、溜めるほど強く光る（溜攻撃 2 を待つ間は満タンの光）
      {
        const a = me.action, k = a?.kind === 'charge' ? Math.min(1, a.t / (a.kit ? a.move.charge.full : a.tech.full)) : a?.kind === 'charge2' ? 1 : -1;
        const btn = a?.kit ? heavyBtn : attackBtn;   // 英雄の溜めは強擊ボタン（2026-12-28 の 2 回目）
        attackBtn.classList.toggle('charging', k >= 0 && btn === attackBtn);
        heavyBtn.classList.toggle('charging', k >= 0 && btn === heavyBtn);
        if (k >= 0) btn.style.setProperty('--charge', k.toFixed(2));
        heavyBtn.classList.toggle('on', a?.kind === 'draw' && !!a.kit);
        showChain();
      }
      // 右のボタン：隠れている間は「出る」。近くにベッドやタンスがあれば「隠れる」と「探す」、家の壁があれば「壁に背を付ける」
      if ((useTimer -= dt) <= 0) {
        useTimer = 0.12;
        const free = running && me.alive && !(me.helpless > 0) && !me.action && !player.ladder;   // 梯子に掴まっている間は、ほかのボタンは出ない
        // マルチの子は、まだ隠れる・壁裏・梯子ができない（土台の回では、親の計算に通していない）
        // 魔物（教練の耕屍）は、隠れる・探す・壁に背を付ける・梯子ができない（動きが無い）。扉は開けられる
        nearSpot = free && !isGuest && !beast && !me.hidden && !me.cover ? hiding.nearest(me) : null;
        nearWall = free && !isGuest && !beast && !me.hidden && !me.cover && !nearSpot ? cover.nearest(me) : null;
        ladderNear = free && !isGuest && !beast && !me.hidden && !me.cover && !nearSpot ? ladderEnd() : null;   // 教会の隠し扉の梯子
        const mode = me.hidden ? 'exit' : me.cover ? 'leave' : nearSpot ? 'hide' : ladderNear ? 'ladder' : nearWall ? 'wall' : '';
        useBtn.hidden = !mode;
        stanceBtn.hidden = !running || !me.alive || !!me.hidden || !!me.cover;
        shieldBtn.hidden = (!shieldMoves && !myKit) || stanceBtn.hidden;   // 英雄は副（楯擊・蹴擊など）をいつも出す（2026-12-28 の 2 回目）
        if (mode && useBtn.dataset.label !== mode) {
          useBtn.dataset.label = mode;
          if (mode === 'exit') setBtn(useBtn, ICONS.exit, L.exit);
          else if (mode === 'hide') setBtn(useBtn, ICONS.hood, L.hide);
          else if (mode === 'wall') setBtn(useBtn, ICONS.wall, L.wall);
          else if (mode === 'leave') setBtn(useBtn, ICONS.exit, L.leave);
          else if (mode === 'ladder') setBtn(useBtn, ICONS.ladder, L.ladder);
        }
        searchBtn.hidden = !nearSpot;
        // 扉のボタン
        nearDoor = free && !me.hidden && !me.cover ? (doors?.nearest(me.x, me.z, me.y ?? null) || (isGuest ? null : nearSlab() || nearLabGate())) : null;
        if (doorBtn) {
          doorBtn.hidden = !nearDoor;
          const dm = nearDoor ? (nearDoor.open ? 'close' : 'open') : '';
          if (dm && doorBtn.dataset.label !== dm) { doorBtn.dataset.label = dm; setBtn(doorBtn, ICONS.door, dm === 'open' ? L.doorOpen : L.doorClose); }
        }
        // コントローラーの ○ が今どちらを押すか（ui/pad-hud.js が ○ の札にする）
        { const c = ctxChoice(); useBtn.classList.toggle('pad-ctx', c === 'use'); doorBtn?.classList.toggle('pad-ctx', c === 'door'); }
        // 攻撃ボタン：致命攻撃（無防備な相手）・背刺（背後を取った）を入れられれば「致命」「背刺」（game/critical.js。押すと入れる）
        const crit = running && me.alive ? combat.criticalTarget(me) : null;
        // 鎖童（2026-12-06）：走っていて氣力があれば「騎頸」（押すと飛びかかって肩に乗る。game/combat.js の creatureControl）
        const RD = beast?.moves?.ride, rideOk = RD && running && me.alive && me.gait === 'run' && !me.action && (me.energy || 0) >= RD.energy - 1e-6;
        const want = crit ? (crit.type === 'back' ? 'back' : 'fatal') : rideOk ? 'ride' : me.under ? 'emerge' : me.axeOut ? 'fist' : '';   // fist：斧屍が手斧を投げた後（拾うまで素手）
        if (want !== attackMode) refreshAttack(want);
        // 魔物を操作している間は、英雄のボタン（左手・替・迴避・疾驅・操・楯の技・姿勢・角燈）を出さない（誦屍の召喚は操ボタンの所に出す）
        if (beast) for (const b of [leftBtn, swapBtn, document.getElementById('btn-dodge'), sprintBtn, beastCtrl ? null : ctrlBtn, shieldBtn, stanceBtn, lanternBtn, heavyBtn]) if (b) b.hidden = true;
      }
      if (usePressed && running && me.alive && !isGuest) {
        if (me.hidden) combat.hideOut(me);                // 出る動きをしてから出る（game/hide-acts.js）
        else if (me.cover) cover.exit(me);
        else if (nearSpot) combat.hideIn(me, nearSpot);   // 隠れる動きをしてから隠れる。誰かがいれば、覗いて見つけて引きずり出す
        else if (ladderNear && !player.ladder) { player.grabLadder(ladderDef, ladderNear === 'top'); ladderNear = null; useBtn.hidden = true; }   // 梯子を掴む
        else if (nearWall) {
          // 覗く向き：今見ている向きが、壁に背を付けたときの右か左か
          const sg = nearWall.seg, a = (player.yaw * Math.PI) / 180;
          const right = (-Math.sin(a)) * -sg.nz + (-Math.cos(a)) * sg.nx;
          if (cover.enter(me, nearWall, right > 0 ? 'r' : 'l')) {
            const pd = cover.peekDir(me);
            player.setCover({ x: me.x, y: me.y, z: me.z, nx: sg.nx, nz: sg.nz, px: pd.x, pz: pd.z });
          }
        }
        nearSpot = nearWall = null; useTimer = 0;
      }
      // マルチの親：子の体（子の iPad が送った位置と姿・ボタン。net/net-host.js）。押した記録は 1 つずつ、自分の人と同じ計算に通す
      for (const r of netHost?.remotes || []) {
        const f = r.f;
        netHost.applyPose(r, combatDriven(f) || !f.alive || !!f.hidden || !!f.cover, holdsFacing(f));
        if (f.waterDepth > 0.35 && f.stance && f.stance !== 'stand') resetStance(f);
        for (const fr of netHost.take(r)) {
          const doorP = fr.door && !r.held.door;
          r.held.door = fr.door;
          if (!running || !f.alive) continue;
          if (fr.stance && !f.hidden && !f.cover) { if (f.swimming) toggleDive(f); else stanceButton(f, fr.stance); }
          if (doorP && doors && !f.hidden && !(f.helpless > 0)) {
            const d = doors.nearest(f.x, f.z, f.y ?? null);
            if (d) doors.toggle(d, f, fighters);
          }
          combat.control(f, fr);
        }
        views.get(f).update(dt, f.moving || 0);
      }
      // クリーチャー：出す・消す・考えて動く（時間が止まっている間・子が棺桶から出るのを待つ間は止まる）。見た目は子でも作る
      if (creatureDirector && running) { creatureDirector.update(dt); creatureMinds.update(dt); }
      syncCreatures(dt);
      for (const b of bots) {
        const moving = running ? b.update(dt, world) : 0;
        b.fighter.moving = moving;   // マルチの子へ送る（子の画面で脚を動かす）
        if (b.fighter.landed) { landed(b.fighter, b.fighter.landed, b.fighter.landedWater); b.fighter.landed = 0; }   // 天坑から落ちて着いた
        if (running) combat.control(b.fighter, b.combatInput);
        views.get(b.fighter).update(dt, moving);
        // 隠れている人も、タンスの中・ベッドの下にいる（render/character-view.js。扉や掛け布の隙間から見えることがある）
      }
      // 試合が終わった後も（最後の 1 人を致命の一撃で倒した時など）、していた動きは最後まで進める。
      // 前は、試合が終わった瞬間に暗殺（今の致命攻撃）の動きが途中で止まり、体の回りに付いて回る目（一人称）が横や後ろを向いたまま動けなくなっていた
      // （2026-11-17。利用者の指摘：タンスやベッドから暗殺すると視点がおかしくなる。教練は 1 人倒すと試合が終わるので、必ず起きていた）
      // マルチの子：ほかの人の体を、親から届いた位置へ寄せて描く（戦いの計算はしない。動きの時刻と矢は、次が届くまで手元で進める）
      if (isGuest) {
        netGuest.advance(dt, frozenTime);
        for (const f of fighters) if (f !== me) views.get(f).update(dt, f.moving || 0);
      }
      if (!frozenTime && !isGuest && !hold) combat.update(dt);
      // 攻撃の間（2026-12-06。利用者の指示「全キャラ共通」）：次のフレームのプレイヤーの操作で、体の向きを試合の計算の向きに留める（なぞるとカメラだけが回る。player/controller.js）。
      //   攻撃を入れたフレームの向き（クリーチャーの踏み込みは、前の相手へ向けた向き）を、その攻撃が終わるまで使う
      player.holdYaw = holdsFacing(me) && !me.hidden && !spectating ? me.yaw : null;
      if (!frozenTime && !isGuest && !hold) senses.update(dt);
      if (!frozenTime) sfx.update(dt, match.bodies);   // 時間が止まっている間は、見聞きも息遣いも止まる（クリーチャーの足音・鎖・讀經も）
      viewModel.paused = frozenTime;
      furniture?.update(dt, fighters, frozenTime);   // タンスの扉・ベッドの掛け布（隠れる・探す動きに合わせて）
      if (!frozenTime) woodFx.update(dt);   // 木の物の破片（game/wood.js）
      // 回避・致命攻撃の寄り・押されて下がる（重い被弾・よろめき）は試合の計算が体を動かすので、その位置をプレイヤーの操作へ戻す
      const pushed = me.react && me.react.push > 0 && me.react.t <= me.react.time;
      const lunging = me.action?.kind === 'attack' && ((me.action.tech?.dash && me.action.t <= DASH.lungeTime + 0.05) || me.action.tech?.slide);   // 疾驅攻撃の踏み込み・奧義の滑り
      // 必殺技（雷霆一閃の稲妻・踏み込み）も、試合の計算が体を動かす。前は写さなかったので、毎フレーム操作の位置へ戻され、踏み込んでも進まなかった（2026-11-25）
      // 操（雷步の稲妻）も同じ
      // 魔物（耕屍）の拘束攻撃の踏み込みも同じ（2026-12-05。写さないと、本物のページでは踏み込まずに空振りした）
      // 寄せの踏み込みも同じ（2026-12-28）
      // 聖火彈の後ろへの跳びも同じ（2026-12-31。写さないと、本物のページでは跳ぶだけで下がらなかった）
      const hopping = me.action?.kind === 'miracle' && me.action.moving;
      if (me.alive && (me.action?.kind === 'dodge' || me.action?.kind === 'ult' || me.action?.kind === 'control' || me.action?.kind === 'art' || hopping || pushed || lunging || clawLunge(me) || assistLunge(me))) { player.position.x = me.x; player.position.z = me.z; player.position.y = me.y; }
      // 致命攻撃の動きなど：体の位置と向きを、プレイヤーの操作へ合わせる（動きが終わった時の、体の移った所と向きも）
      const scriptedNow = SCRIPTED.has(me.action?.kind);
      const viewBefore = player.viewYaw;
      // 隠れている間は合わせない（隠れた時の外を見る向き player.setHide を、家具の方を向いた体の向きで上書きしないように）
      if (me.alive && !me.hidden && (scriptedNow || wasScripted)) player.follow(me.x, me.y, me.z, me.yaw);
      wasScripted = scriptedNow;
      me.moving = player.moving;   // マルチ：子へ送る（親の自分の脚）
      views.get(me).update(dt, player.moving);
      viewModel.update(dt, player.moving);
      arrows.update();
      // 観戦：見ている人の肩越しにカメラを置く
      if (spectating) {
        if (!spectating.alive) nextSpectate();
        player.setPose(spectating.x, spectating.z, spectating.yaw, spectating.y);
      }
      refreshMyView();
      lanterns.update(dt, player.camera.getPosition());   // 角燈を腰に付け、光を置く（体の姿が決まった後）
      heat.update(dt, me.hawkEye > 0 && me.alive && !spectating, fighters, me, views);   // 鷹の目：白黒にして、敵の体温を壁越しに描く
      if (!frozenTime) { dust.update(dt); holes.update(combat.projectiles); }
      ultShow.update(frozenTime ? 0 : dt); // 必殺技の寄るカメラ・揺れ（プレイヤーの操作がカメラを置いた後。時間が止まっている間は、技と一緒に止まる）
      critShow.update(frozenTime ? 0 : dt);   // 致命攻撃・背刺のカメラ・揺れ
      blinkScreen.update(dt, running && me.alive && !spectating && !ultShow.active && !critShow.active, me);   // まばたき（演出の間・観戦・時間が止まっている間はしない）
      ultFx.update(frozenTime ? 0 : dt);   // 必殺技の光・衝撃波・粒（板は、動かした後のカメラへ向ける）
      heroFx.update(frozenTime ? 0 : dt);  // 英雄ごとの必殺技の見た目
      miracleFx.update(frozenTime ? 0 : dt);   // 時間が止まっている間は、光も炎も止まる
      blood.update(frozenTime ? 0 : dt);
      curseFx.update(frozenTime ? 0 : dt);
      zealFx.update(frozenTime ? 0 : dt);
      torchFx.update(frozenTime ? 0 : dt);
      vineFx.update();
      if (tutor && tutor.update(dt, { insideHouse })) {
        tutorPanel.show(tutor.step);
        // 全部できた：少し見せてから、自動で大廳へ戻る（利用者の指示 2026-11-14）
        if (tutor.step >= lesson.steps.length && !tutorDone) {
          tutorDone = true;
          hud.centerMsg('教練達成', `${lesson.name}　大廳へ戻ります`, 3.6);
          setTimeout(returnToHall, 3800);
        }
      }
      // 教練でやられた後：致命攻撃の動きが終わったら、置き直してやり直す
      if (retryWait && !tutorDone && !me.action && !fighters.some((f) => f.action?.kind === 'critical')) {
        retryWait = false;
        for (const f of fighters) { if (f !== me && f.alive) { f.stun = 0; f.action = null; if (f.hidden) hiding.exit(f); } }
        lesson.retry(lessonCtx());
        player.follow(me.x, me.y, me.z, me.yaw);
      }
      // 致命攻撃などの動きの間は、一人称の目が体（肩の線）の回った分に付いて回る（動きの始めの肩の向きから。動きの終わりに体の向きが移ると 0 に戻る）
      const ma = me.action, twisting = (ma?.kind === 'critical' && ma.phase === 'strike') || (SCRIPTED.has(ma?.kind) && ma?.kind !== 'critical' && ma?.kind !== 'getup');
      if (twisting) {
        // 一人称の目は、頭の向いている向きに合わせる（肩の線に合わせると、前かがみや振り向きの途中で、目が自分の体の方を向くことがあった。
        // 2026-11-17）。頭の向きを測れていない模型（仮の人形）は、今までどおり肩の線
        const vw = views.get(me), sy = vw.headYaw ?? vw.shoulderYaw;
        // 始めの肩の向きの分は引く（構えの姿の少しのねじれ）。ただし、動きの始めから体が大きく回っている
        // （タンスの中で外を向いている・出る動き）ときは引かない（目は体の向く外を見る）
        if (twistBase === null) { const d0 = (((sy - me.yaw) + 540) % 360) - 180; twistBase = Math.abs(d0) < 30 ? d0 : 0; }
        player.setTwist((((sy - me.yaw - twistBase) + 540) % 360) - 180);
      } else {
        // 動きが終わった：体の向きが移っても、見ている向きはそのまま（首の向きへ引き継ぐ）
        // ただし隠れた時は引き継がない（タンスに後ろ向きに入る 180 度の回りが首の向きに残り、隠れている間の目が横の壁を向いていた。2026-11-14 に直した）
        if (twistBase !== null) { player.setTwist(0); if (!me.hidden) player.keepView(viewBefore); }
        twistBase = null; player.setTwist(0);
      }
      // 水の中：目（カメラ）が水面の下にあるとき、画面を青緑に染める
      {
        const cp = player.camera.getPosition(), wq = terrain.waterAt?.(cp.x, cp.z);
        const under = !!wq && cp.y < wq.surface - 0.03 && cp.y > wq.surface - wq.depth - 0.8;
        if (under !== underShown) { underShown = under; if (underEl) underEl.hidden = !under; }
      }
      // 捕捉の照準：相手の胸の画面の位置に置く（カメラの後ろなら隠す。見えていない間は薄く）
      if (lockMark) {
        let on = false;
        if (lock) {
          const a = lockon.aimAt(lock.target), cam = player.camera;
          lockFwd.set(a.x, a.y, a.z).sub(cam.getPosition());
          if (lockFwd.dot(cam.forward) > 0.2) {
            cam.camera.worldToScreen(lockFwd.set(a.x, a.y, a.z), lockScreen);
            lockMark.style.transform = `translate(${lockScreen.x.toFixed(1)}px, ${lockScreen.y.toFixed(1)}px)`;
            lockMark.classList.toggle('dim', !lock.seen);
            on = true;
          }
        }
        if (lockMark.hidden === on) lockMark.hidden = !on;
      }
      hud.update(dt);
      padHud.update(dt);
      hud.updateVitals(me);
      minimap.update(dt, spectating || me);
      if (zones && me.alive && (zoneTimer -= dt) <= 0) {
        zoneTimer = 0.5;
        const z = zones.zoneAt(me.x, me.z);
        // 村は 3 つあるので、村の中なら村の名前（山邑・川邑・野邑）
        const bk = terrain.land?.bunker?.nameAt?.(me.x, me.z, me.y ?? 0);   // 地下壕・造獸所（と、その部屋の名前）
        const name = bk || (zones.caveAt?.(me.x, me.z, me.y) > 0.5 ? (zones.caveName?.(me.x, me.z) || '風穴')   // 洞窟の中（風穴・地底洞・大空洞）
          : z === 'castle' ? (zones.villageAt?.(me.x, me.z)?.name || ZONE_NAMES.castle) : ZONE_NAMES[z]);
        if (name !== zoneNow) { zoneNow = name; hud.addFeed(`${name}に入った`); }
      }
      // 敵の頭上の体力の棒（2026-12-05。利用者の指示）：捕捉している相手と、自分が傷を与えた相手（6 秒）だけに出す
      tagShown.clear();
      if (me.alive && !spectating) {
        for (const [f, left] of tagTimers) {
          const t = left - dt;
          if (t <= 0 || !f.alive) tagTimers.delete(f); else { tagTimers.set(f, t); tagShown.set(f, TAG_PLAIN); }
        }
        if (lock?.target?.alive) tagShown.set(lock.target, TAG_LOCKED);
      }
      trainer?.update(dt);   // 訓練場：連鎖・相手の体力を戻す・常滿・相手の体力の棒
      hud.updateTags(player.camera, tagShown, terrain.heightAt);
      // マルチ：親は様子を子へ、子は位置とボタンを親へ
      netHost?.update(dt, hold);
      netGuest?.send(dt, { x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: player.pitch, headYaw: player.headYaw, moving: player.moving,
        sprinting: me.sprinting, swimming: player.swimming, falling: player.falling, lamp: lanterns.isOn(me), gait: me.gait,
        waterDepth: player.waterDepth, waterSurface: player.waterSurface });
    },
    /** 確認用：マルチの通信の量（親か子でなければ null） */
    get net() { return netHost ? { role: 'host', ...netHost.stats, remotes: netHost.remotes.map((r) => ({ name: r.f.name, ready: r.ready, quiet: r.quiet })) } : netGuest ? { role: 'guest', ...netGuest.stats } : null; },
    get spectating() { return spectating; },
    /** 目が水面の下にあるか（水の中では外の音がこもる。main.js） */
    get underwater() { return underShown; },
    debugAction,
    views,   // 確認用（自動テストから見た目の状態を読むため）
    combat,  // 確認用（自動テストから戦闘の出来事を数えるため）
    miracleFx,  // 確認用（奇跡の見た目の数）
    hiding,
    sfx,
    senses,
    cover,
    holes,   // 確認用（矢の穴）
    ultFx,   // 確認用（必殺技の見た目の数）
    ultShow, // 確認用（必殺技の寄るカメラ）
    critShow, // 確認用（致命攻撃・背刺のカメラ）
    blinkScreen, // 確認用（自分のまばたき）
    get heroFx() { return heroFx; },   // 確認用（英雄ごとの必殺技の見た目）
    lanterns,   // 確認用（角燈）
    /** 確認用：捕捉している相手（無ければ null）と、捕まえられる相手がいるか */
    get lock() { return lock ? { name: lock.target.name, seen: lock.seen, lostFor: lock.lostFor } : null; },
    get lockReady() { return lockReady; },
    get lockWhy() { return lockWhy; },
  };
}
