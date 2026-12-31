// 戦う人の見た目：Tripo AI で作ったキャラの模型（骨入り）と、手に持つ武器。
// 動き（待機・歩き・後ろ歩き・走り・斬り・防御・ひるみ・倒れる・弓を引く/放つ）は模型に入っている。
// 模型は tools/characters/build_character.py で作る（assets/characters/<名前>.glb と、動きの長さ・速さの .json）。
// 戦闘の計算（game/combat.js）の状態を見て、どの動きを流すかを決めるだけ
import * as pc from 'playcanvas';
import { WEAPONS, DODGE, STANCE_TIME, TECHNIQUES, CRITICAL, ULT_POSE, ULT_BURST, ULT_SPECS, HIDE_ACTS, SLOPE, MIRACLES, REVIVE_TIME, LADDER, CREATURE_RULES, CREATURES, REACT } from '../game/data.js';
import { attackStats } from '../game/combat.js';
import { techSetOf } from '../game/techniques.js';
import { stanceShape } from '../game/stance.js';
import { createWeaponModel, createShieldModel, createArrowModel, hasWeaponModel } from './weapons.js';
import { COVER_SPEED } from '../game/cover.js';
import { ATTACK_KINDS } from '../game/movement.js';
import { KITS, JUST } from '../game/kits.js';
import { BUILD } from '../version.js';
import { CHARACTERS } from '../game/data.js';
import { loadCape, createCape } from './cape.js';
import { createBallChain } from './ball-chain.js';

const cache = new Map();

/**
 * キャラの模型と動きの情報を読み込む（同じキャラは 1 回だけ）。
 * dir：模型のフォルダ（英雄は characters、クリーチャーは creatures。2026-12-04。作り方は tools/characters/build_creature.py）
 */
export function loadCharacterModel(app, id, dir = 'characters') {
  const key = `${dir}/${id}`;
  if (!cache.has(key)) {
    const glb = new Promise((resolve, reject) => {
      const asset = new pc.Asset(`${dir}-${id}`, 'container', { url: `assets/${dir}/${id}.glb?v=${BUILD}` });
      asset.once('load', () => resolve(asset));
      asset.once('error', (err) => reject(new Error(`キャラの模型 ${id}: ${err}`)));
      app.assets.add(asset);
      app.assets.load(asset);
    });
    const meta = fetch(`assets/${dir}/${id}.json?v=${BUILD}`).then((r) => {
      if (!r.ok) throw new Error(`キャラの情報 ${id}: ${r.status}`);
      return r.json();
    });
    // 英雄のマント（揺れもの。2026-12-01。render/cape.js）：CHARACTERS の cape が付いた人物だけ。読めなくても体は出す
    const cape = dir === 'characters' && CHARACTERS[id]?.cape ? loadCape(app, id) : Promise.resolve(null);
    cache.set(key, Promise.all([glb, meta, cape]).then(([asset, meta, cape]) => ({ asset, meta, cape })));
  }
  return cache.get(key);
}

// 一人称で弓が前をふさがないように（2026-12-02。applyFirstPerson）。down・out：引いていない間に左腕を下げる・外へ開く角度、
// cant：引いている間に弓を握りのまわりで右へ傾ける角度（度）
export const BOW_FP = { down: 30, out: 25, cant: 25 };
// 弓の形は「Z の向きに弓の先、+Y の側に弦」。持ち手の点は「+Y が上の弓の先、+X が弦の側」なので、(1,1,1) の軸で -120 度回して Z→Y、Y→X、X→Z に入れ替える
const BOW_HOLD = new pc.Quat().setFromAxisAngle(new pc.Vec3(1, 1, 1).normalize(), -120);
const fpAxis = new pc.Vec3();
const RUN_FROM = 1.6;   // これより速いと走りの動き（m/秒）
const BLEND = 0.15;     // 動きを切り替えるときに混ぜる時間（秒）

// 一人称の攻撃中に、目のすぐ前を通る武器の所を描かない（2026-12-06）：質感の色を決める所（エンジンの diffusePS）に、
//   目（uFpEye）から uFpNear m より近く、握り（uFpGrip）より後ろ（uFpAxis の向きの逆）の点を描かない処理を足す。
//   握りより前（刃）は消さない（消すと鍔だけが宙に浮いて見えるので、刃は武器ごと隠す＝guardEye）。uFpNear が 0 の間は何もしない（ほかの人の武器・三人称・大廳）
const NEAR_PS = /* glsl */ `
uniform vec3 material_diffuse;
uniform float uFpNear;
uniform vec3 uFpEye;
uniform vec3 uFpGrip;
uniform vec3 uFpAxis;
void getAlbedo() {
	if (uFpNear > 0.0 && distance(vPositionW, uFpEye) < uFpNear && dot(vPositionW - uFpGrip, uFpAxis) < 0.0) discard;
	dAlbedo = material_diffuse.rgb;
	#ifdef STD_DIFFUSE_TEXTURE
		dAlbedo *= {STD_DIFFUSE_TEXTURE_DECODE}(texture2DBias({STD_DIFFUSE_TEXTURE_NAME}, {STD_DIFFUSE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSE_TEXTURE_CHANNEL};
	#endif
	#ifdef STD_DIFFUSE_VERTEX
		dAlbedo *= saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL});
	#endif
}
`;
const nearClipped = new WeakSet();
function applyNearClip(material) {
  if (!material || nearClipped.has(material) || !material.getShaderChunks) return;
  nearClipped.add(material);
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('diffusePS', NEAR_PS);
  material.setParameter('uFpNear', 0);
  material.setParameter('uFpEye', new Float32Array(3));
  material.setParameter('uFpGrip', new Float32Array(3));
  material.setParameter('uFpAxis', new Float32Array([0, 0, 1]));
  material.update();
}

// 一人称では、自分の体は手から肘まで（前腕と手）だけを描く（2026-12-11。利用者の指示「一人称視点では、手から肘までしか映さないように」）。
//   体の皮の点ごとに、前腕・手（と指）の骨に付いている重みの合計を求め（uFpKeep＝骨ごとの 1／0）、0.5 より小さい所は描かない（uFpArms が 1 の間だけ）。
//   肘の所で、重みが半分ずつの線でちょうど切れる。影を作る時は全部描く（地面の影は体のまま）。骨の数は 128 まで（英雄・魔物は 77〜79）
const FP_BONES = 128;
const FP_DECL_VS = /* glsl */ `
uniform vec4 uFpKeep[${FP_BONES / 4}];
varying float vFpKeep;
float fpKeepOf(int i) { return uFpKeep[i / 4][i % 4]; }
`;
const FP_END_VS = /* glsl */ `
#ifdef SKIN
	{
		ivec4 fpBi = ivec4(vertex_boneIndices + 0.5);
		vFpKeep = dot(vertex_boneWeights, vec4(fpKeepOf(fpBi.x), fpKeepOf(fpBi.y), fpKeepOf(fpBi.z), fpKeepOf(fpBi.w)));
	}
#else
	vFpKeep = 1.0;
#endif
`;
const FP_DECL_PS = /* glsl */ `
uniform float uFpArms;
varying float vFpKeep;
`;
const FP_START_PS = /* glsl */ `
#ifndef SHADOW_PASS
	if (uFpArms > 0.5 && vFpKeep < 0.5) discard;
#endif
`;
function applyFpArms(material) {
  const chunks = material.getShaderChunks?.(pc.SHADERLANGUAGE_GLSL);
  if (!chunks) return false;
  chunks.set('litUserDeclarationVS', FP_DECL_VS);
  chunks.set('litUserMainEndVS', FP_END_VS);
  chunks.set('litUserDeclarationPS', FP_DECL_PS);
  chunks.set('litUserMainStartPS', FP_START_PS);
  material.setParameter('uFpArms', 0);
  material.setParameter('uFpKeep[0]', new Float32Array(FP_BONES));
  material.update();
  return true;
}
/** 前腕（ねじれの骨も）・手・指：骨の名前か、前腕の骨の下にあるか */
function forearmBone(node, top) {
  for (let n = node; n && n !== top; n = n.parent) if (/^[LR]_Forearm/.test(n.name)) return true;
  return false;
}

/**
 * @param {object} opt asset・meta・cape：模型（loadCharacterModel）。size：体の大きさの倍率（鎖童は小さい）。
 *   クリーチャー（2026-12-04）：tools＝手に持つ道具 [{ socket, model（render/weapons.js の createWeaponModel）, rot（度） }]（耕屍の鍬・誦屍の本）、
 *   chain＝足首の鎖と鉄球（render/ball-chain.js の loadBallChain の返り。鎖童）
 */
export function createCharacterView(app, fighter, terrain, { asset, meta, cape = null, size = 1, tools = [], chain = null }) {
  const root = new pc.Entity(`fighter-${fighter.id}`);
  if (size !== 1) root.setLocalScale(size, size, size);
  const body = asset.resource.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
  body.setLocalScale(meta.scale, meta.scale, meta.scale);
  body.setLocalEulerAngles(0, 180, 0);   // 模型は +Z を向いて作られているので、ゲームの前（-Z）へ回す
  root.addChild(body);
  app.root.addChild(root);

  // 攻撃を受けた直後に赤く光らせるため、材質は人ごとに分ける。
  // 発光の色は最初から持たせ、強さだけを変える（有無を切り替えるとシェーダーを作り直して一瞬止まる）
  const materials = [];
  for (const r of body.findComponents('render')) {
    for (const mi of r.meshInstances) {
      const m = mi.material.clone();
      m.emissive = new pc.Color(0.6, 0.06, 0.03);
      m.emissiveIntensity = 0;
      m.update();
      mi.material = m;
      materials.push(m);
    }
  }
  // 一人称で手から肘までだけを描く仕組み（上の FP_DECL_VS ほか）。自分（この iPad の人）の体にだけ、作る時に付けておく
  //   （一人称に切り替えた時に付けると、シェーダーを作り直して一瞬止まるため。ほかの人の体は今までのまま）
  const fpArmMis = [];
  let fpArmsShown = false;
  function prepareFpArms() {
    if (fpArmMis.length) return;
    for (const r of body.findComponents('render')) for (const mi of r.meshInstances) {
      const bones = mi.skinInstance?.bones;
      if (!bones || bones.length > FP_BONES || !applyFpArms(mi.material)) continue;
      const keep = new Float32Array(FP_BONES);
      bones.forEach((b, i) => { if (forearmBone(b, body)) keep[i] = 1; });
      mi.setParameter('uFpKeep[0]', keep);
      mi.setParameter('uFpArms', 0);
      fpArmMis.push(mi);
    }
  }
  function showFpArms(on) {
    if (on) prepareFpArms();
    if (on === fpArmsShown) return;
    fpArmsShown = on;
    for (const mi of fpArmMis) mi.setParameter('uFpArms', on ? 1 : 0);
  }
  if (fighter.isPlayer) prepareFpArms();
  // マント：体の模型の中に付け、背骨に付いて揺れる。攻撃を受けた時の赤い光・焦げるのも体と同じ
  const capeView = cape ? createCape(body, cape, meta.scale) : null;
  for (const m of capeView?.materials || []) { m.emissive = new pc.Color(0.6, 0.06, 0.03); m.emissiveIntensity = 0; m.update(); materials.push(m); }

  // 武器と盾：模型の手に付けた「持ち手の点」（socket）に付ける。
  // 点の向きは +Y が刃先（弓は上の先）。点は模型の縮尺の中にあるので、武器は縮尺を打ち消して付ける
  const attach = (socketName, model, rot, pos = [0, 0, 0], quat = null) => {
    const socket = body.findByName(socketName);
    if (!socket) return null;
    const holder = new pc.Entity();
    holder.setLocalScale(1 / meta.scale, 1 / meta.scale, 1 / meta.scale);
    if (quat) holder.setLocalRotation(quat); else holder.setLocalEulerAngles(...rot);
    model.setLocalPosition(...pos);
    holder.addChild(model);
    socket.addChild(holder);
    return holder;
  };
  // 手に持つ武器。持ち替え（弓兵の弓 ↔ ダガー）のときは付け直す
  let weaponHolder = null, leftHolder = null, shownWeapon = null, shownModel = null;
  function showWeapon(id) {
    weaponHolder?.destroy();
    leftHolder?.destroy();
    leftHolder = null;
    shownWeapon = id;
    if (!id) { weaponHolder = null; shownModel = null; return; }   // 武器の無い体（クリーチャー。道具は tools で付ける）
    const model = createWeaponModel(id);
    shownModel = model;
    if (WEAPONS[id].kind === 'bow') {
      weaponHolder = attach('socket_bow', model, null, [0, 0, 0], BOW_HOLD);
    } else {
      // 武器は -Z の向きへ伸びているので、+Y（刃先）へ起こす。仮の形の槍は後ろ寄りを持つ
      // 斧槍「穿嶽」の模型（2026-12-30。8 回目）：柄のまわりに 180° 回して持つ（利用者の指示「ハルバートの持っている向きが上下逆」。
      //   前は刃が上・鉤が下だった）。右手は模型の持ち手の点（石突きから 0.625 m）を握る＝新しい動き gk2_ はこの握りで作った（tools/characters/gangaku_moves.py の MOUNT）
      const halberd = id === 'spear' && hasWeaponModel(id);
      weaponHolder = attach('socket_R', model, [90, 0, 0], id === 'spear' && !halberd ? [0, 0, 0.55] : [0, 0, 0]);
      if (halberd) model.setLocalEulerAngles(0, 0, 180);
      // 二刀流（雙劍）：左手にもう 1 本（模型の socket_L2。右手の持ち手の点を映した所。tools/characters/build_character.py）
      if (WEAPONS[id].dual) leftHolder = attach('socket_L2', createWeaponModel(id), [90, 0, 0]);
    }
  }
  showWeapon(fighter.weapon);
  // クリーチャーの道具（武器ではない。持ち替えない）：手の点に付ける。向きは武器と同じ決まり（模型の -Z が点の +Y へ起きる rot [90, 0, 0]）
  const toolHolders = {};   // 道具の入れ物（socket の名前 → 入れ物。誦屍の本の頁と闇は render/curse-fx.js が付ける）
  for (const t of tools) toolHolders[t.socket] = attach(t.socket, t.model, t.rot || [0, 0, 0]);
  // 投げる道具（斧屍の手斧。2026-12-11）：投げている間（fighter.axeOut）は手に持たない
  const thrownTools = tools.filter((t) => t.thrown).map((t) => toolHolders[t.socket]).filter(Boolean);
  // 鎖童の鎖と鉄球：根（地面の所）に付け、骨を世界の所へ動かす（ball-chain.js）
  const chainView = chain ? createBallChain(root, body, chain, size, fighter) : null;
  if (fighter.shield) attach('socket_L', createShieldModel(), [0, 0, 0]);
  // 祓魔僧の護符（奇跡。2026-11-17）：左の拳（socket_L2）から鎖で下がる。毎フレーム、拳の所から垂らして揺らし（振り子）、
  // 表を体の前へ向ける。真ん中の琥珀の玉は、奇跡を唱える間に明るく光る（render/miracle-fx.js が talismanGlow を決める）
  const sockL2 = body.findByName('socket_L2');
  const talisman = fighter.left === 'miracle' && sockL2 ? createWeaponModel('talisman', { shadows: false }) : null;   // 小さいので影は落とさない（胸に大きな黒い影が映った）
  const gemMats = [], discMats = [];
  if (talisman) {
    // 人物の入れ物の子にする（位置と向きは毎フレーム世界の座標で決める）。大廳は人物を大廳の層と光へ移すので、護符も一緒に移る
    root.addChild(talisman);
    for (const r of talisman.findComponents('render')) {
      for (const mi of r.meshInstances) {
        if (/gem/i.test(mi.material.name)) {
          const m = mi.material.clone();
          m.emissive = new pc.Color(1, 0.48, 0.12);
          m.update();
          mi.material = m;
          gemMats.push(m);
        } else if (/disc/i.test(mi.material.name)) {
          // 聖印（2026-12-02）：琥珀の玉が無いので、唱える間は板の絵ごと金色に光らせる（唱えていない間は光らない）
          const m = mi.material.clone();
          m.emissiveMap = m.diffuseMap;
          m.emissive = new pc.Color(1, 0.82, 0.5);
          m.emissiveIntensity = 0;
          // 金属らしさは鎖と同じ 0.55 にとどめる（2026-12-04。Tripo の板は全部が金属で、空の映り込みが無い大廳では真っ黒に見えた。
          // 胸に下げて目立つようになったので直した。tools/make_talisman.py の GOLD と同じ考え）
          m.metalnessMap = null;
          m.metalness = 0.55;
          m.update();
          mi.material = m;
          discMats.push(m);
        }
      }
    }
  }
  const TAL_LEN = 0.15;   // 拳から護符の真ん中まで（m。tools/make_talisman.py の C）
  // 聖印の置き場（2026-12-04。利用者が「おすすめで」と選んだ案①）：ふだんは胸に下げ、奇跡を唱える間だけ左の拳へ移る。
  //   前は左の拳から下がっていたが、立っている間は腰の布に隠れて見えなかった（PR #108 の 5 枚目）。
  //   胸の置き場は背骨の上（Spine02）に付けた入れ物（作った時の姿＝T ポーズで、人物の前へ表を向けて置く）。骨と一緒に動くので、転がっても胸から離れない。
  //   up：鎖の上の端（首の付け根の前）の高さ、fwd：体の真ん中から前へ、tilt：板の上を体の側へ倒す角度（度。胸の板の傾きに合わせる）。
  //   移る時は TAKE 秒（胸 → 拳）・BACK 秒（拳 → 胸）で光りながら飛ぶ（fighter.talismanFlash。render/miracle-fx.js が光の玉を描く）
  const CHEST = { up: 1.48, fwd: 0.165, tilt: 14, TAKE: 0.18, BACK: 0.28 };
  const chestBone = talisman ? body.findByName('Spine02') : null;
  const chestHolder = chestBone ? new pc.Entity('talisman-chest') : null;
  if (chestHolder) {
    chestHolder.setLocalScale(1 / meta.scale, 1 / meta.scale, 1 / meta.scale);
    chestBone.addChild(chestHolder);
    // 人物の入れ物は今は原点で回っていない（位置と向きは update で決める）。T ポーズの背骨に対して、前（-Z）へ表を向けた所を覚える
    chestHolder.setPosition(0, CHEST.up, -CHEST.fwd);
    chestHolder.setRotation(new pc.Quat().setFromEulerAngles(-CHEST.tilt, 180, 0));
  }
  const MIRACLE_CLIPS = new Set(Object.values(MIRACLES).map((m) => m.clip));
  const DISC_AT = new pc.Vec3(0, -TAL_LEN, 0);
  const hand = new pc.Vec3(), bob = new pc.Vec3(), bobPrev = new pc.Vec3(), tv = new pc.Vec3(), tAxX = new pc.Vec3(), tAxY = new pc.Vec3(), tAxZ = new pc.Vec3();
  const tMat = new pc.Mat4(), tQuat = new pc.Quat(), cPos = new pc.Vec3(), cQuat = new pc.Quat();
  let bobReady = false, glowShown = -1;
  let held = 0, wasMiracle = false;   // held：0＝胸・1＝左の拳（間は飛んでいる途中）
  let tkLeft = 0;   // 新しい技（tk2_）が終わってからも、この秒の間は拳に持ったまま（連擊の段の間で胸へ戻らないように）
  function placeTalisman(dt) {
    if (!talisman) return;
    // 唱えている間（圖鑑で奇跡の動きを流している間も）は拳へ
    const miracle = directed ? MIRACLE_CLIPS.has(directed) : fighter.alive && fighter.action?.kind === 'miracle';
    // 天啓聖者の新しい技（tk2_。2026-12-31 の 14 回目）：左の拳に護符の鎖を握って振るう技なので、技の間も拳へ（光るのは奇跡だけ）
    const tk = directed ? directed.startsWith('tk2_') : fighter.alive && !!fighter.action && current.startsWith('tk2_');
    if (tk) tkLeft = 0.35;
    else if (dt > 0) tkLeft = Math.max(0, tkLeft - dt);
    const want = miracle || tk || tkLeft > 0 ? 1 : 0;
    if (miracle !== wasMiracle) {
      wasMiracle = miracle;
      if (!directed && !paused) fighter.talismanFlash = Math.max(fighter.talismanFlash || 0, 0.6);   // 光りながら移る
    }
    if (directed || !chestHolder) held = want;
    else if (dt > 0) held = Math.max(0, Math.min(1, held + (want > held ? dt / CHEST.TAKE : -dt / CHEST.BACK)));
    // 一人称の自分：胸にある間は出さない（首の下で目の前をふさがないように）
    const show = root.enabled && body.enabled && !(firstPerson && held <= 0 && chestHolder);
    talisman.enabled = show;
    if (!show) { bobReady = false; return; }
    if (held <= 0 && chestHolder) {
      // 胸：背骨の入れ物の子にする（骨と一緒に動く。振り子は止める）
      if (talisman.parent !== chestHolder) {
        talisman.reparent(chestHolder);
        talisman.setLocalPosition(0, 0, 0);
        talisman.setLocalRotation(pc.Quat.IDENTITY);
      }
      bobReady = false;
      glowTalisman();
      return;
    }
    if (talisman.parent !== root) talisman.reparent(root);
    hand.copy(sockL2.getPosition());
    if (!bobReady) { bob.set(hand.x, hand.y - TAL_LEN, hand.z); bobPrev.copy(bob); bobReady = true; }
    if (dt > 0) {
      // 振り子：前の動きを少し弱めて続け、重さで下へ。拳からの長さを保つ
      const k = Math.min(dt, 1 / 30);
      tv.sub2(bob, bobPrev).mulScalar(0.9);
      bobPrev.copy(bob);
      bob.add(tv);
      bob.y -= 9.8 * k * k;
    }
    tv.sub2(bob, hand);
    if (tv.lengthSq() < 1e-8) tv.set(0, -1, 0);
    tv.normalize();
    bob.copy(hand).add(tAxY.copy(tv).mulScalar(TAL_LEN));
    // 向き：-Y を拳から護符へ、表（+Z）を体の前へ
    tAxY.copy(tv).mulScalar(-1);
    const yaw = (fighter.yaw * Math.PI) / 180;
    tAxZ.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    tAxZ.sub(tv.copy(tAxY).mulScalar(tAxZ.dot(tAxY)));
    if (tAxZ.lengthSq() < 1e-6) tAxZ.set(0, 0, 1);
    tAxZ.normalize();
    tAxX.cross(tAxY, tAxZ);
    const d = tMat.data;
    d[0] = tAxX.x; d[1] = tAxX.y; d[2] = tAxX.z; d[3] = 0;
    d[4] = tAxY.x; d[5] = tAxY.y; d[6] = tAxY.z; d[7] = 0;
    d[8] = tAxZ.x; d[9] = tAxZ.y; d[10] = tAxZ.z; d[11] = 0;
    d[12] = 0; d[13] = 0; d[14] = 0; d[15] = 1;
    tQuat.setFromMat4(tMat);
    if (held < 1 && chestHolder) {
      // 胸と拳の間を飛んでいる途中：胸の置き場から拳の所へ、なめらかに寄せる
      const s = held * held * (3 - 2 * held);
      cPos.copy(chestHolder.getPosition());
      cQuat.copy(chestHolder.getRotation());
      hand.lerp(cPos, hand, s);
      tQuat.slerp(cQuat, tQuat, s);
    }
    talisman.setPosition(hand);
    talisman.setRotation(tQuat);
    glowTalisman();
  }
  // 唱える間の光（琥珀の玉・聖印の板）
  function glowTalisman() {
    const g = Math.round((0.6 + (fighter.talismanGlow || 0) * 7) * 20) / 20;
    if (g !== glowShown) {
      glowShown = g;
      for (const m of gemMats) { m.emissiveIntensity = g; m.update(); }
      for (const m of discMats) { m.emissiveIntensity = (g - 0.6) * 0.3; m.update(); }   // 玉の 0.6〜7.6 → 板の 0〜2.1
    }
  }
  // 弓を引いている間の矢：右手（弦を引く手）から弓の握りへ向けて番える（矢の模型は -Z が鏃）
  const sockR = body.findByName('socket_R'), sockBow = body.findByName('socket_bow');
  const nocked = WEAPONS[fighter.primary]?.kind === 'bow' && sockR && sockBow ? createArrowModel() : null;
  if (nocked) { nocked.enabled = false; app.root.addChild(nocked); }
  const arrowDir = new pc.Vec3(), arrowAt = new pc.Vec3();
  function placeArrow() {
    const drawing = fighter.alive && root.enabled && fighter.action?.kind === 'draw' && WEAPONS[fighter.weapon]?.kind === 'bow';
    nocked.enabled = drawing;
    shownModel?.bowString?.(drawing ? sockR.getPosition() : null);   // 弦（天穹）：引いている間は右手へ
    if (!drawing) return;
    const hand = sockR.getPosition(), grip = sockBow.getPosition();
    arrowDir.sub2(grip, hand).normalize();
    arrowAt.copy(arrowDir).mulScalar(0.36).add(hand);   // 矢の真ん中（矢筈を右手に）
    nocked.setPosition(arrowAt);
    arrowAt.add(arrowDir);
    nocked.lookAt(arrowAt);
  }

  // 動き
  const tracks = new Map(asset.resource.animations.map((a) => [a.resource.name, a.resource]));
  // 同じ模型を使う別の魔物（紅炬は黑叉の模型。2026-12-14）：look.clips に書いた名前（idle・walk…）を、その魔物の動き（kt_idle…）に差し替える。
  //   meta は同じ模型の人と共有なので、写しに書く
  const alias = fighter.creature ? CREATURES[fighter.creature]?.look?.clips : null;
  const clipMeta = alias ? { ...meta.clips } : meta.clips;
  if (alias) for (const [k, real] of Object.entries(alias)) if (tracks.has(real)) { tracks.set(k, tracks.get(real)); clipMeta[k] = meta.clips[real]; }
  body.addComponent('anim', { activate: true });
  for (const [name, c] of Object.entries(clipMeta)) {
    const track = tracks.get(name);
    if (track) body.anim.assignAnimation(name, track, undefined, 1, c.loop);
  }
  const clip = (name) => clipMeta[name];
  const has = (name) => tracks.has(name);
  // 上半身の層（利用者の指示 2026-11-14：楯を構えた歩き・弓を構えた歩きで、足が止まったまま浮いて動くのを直す）。
  //   背骨（Spine01）から上の骨だけを別の動きで上書きする。下半身（腰・脚）は、下の層の歩き・後ろ歩き・横歩きのまま。
  //   使う所：楯を構えて歩く（上＝防禦の構え）・弓を引いて歩く（上＝引く動き）・横歩き（上＝持っている武器の歩きの腕）
  let upper = null, upperName = '', upperW = 0, upperWant = 0;
  {
    let spinePath = null;
    for (const t of tracks.values()) {
      for (const c of t.curves || []) for (const pt of c.paths || []) { const ep = pt.entityPath; if (ep && ep[ep.length - 1] === 'Spine01') { spinePath = ep.join('/'); break; } }
      if (spinePath) break;
    }
    if (spinePath && body.anim.addLayer) {
      upper = body.anim.addLayer('upper', 0, { [spinePath]: { children: true } }, pc.ANIM_LAYER_OVERWRITE);
      for (const [name, c] of Object.entries(clipMeta)) {
        const D = KITS[fighter.char]?.draw;   // 天翔弓聖（2026-12-30 の 12 回目）：引絞の動き（ts2_h1_in・ts2_h1_hold）も歩きながら上半身に
        if (!(name === 'guard' || name === 'draw' || name === 'door' || name === KITS[fighter.char]?.guardClip || name === D?.in || name === D?.hold || /(^|_)(idle|walk|run)$/.test(name))) continue;   // guardClip：楯も guard の動きも無い英雄の構え
        const track = tracks.get(name);
        if (track) body.anim.assignAnimation(name, track, 'upper', 1, c.loop);
      }
    }
  }
  // 上半身に 1 回だけ重ねる動き（扉を開ける・閉める。歩きながらでも出せる）：{ name, t, dur }
  let upperOnce = null;
  /** 上半身に重ねる動きを決める（null で重ねない）。毎フレーム呼ぶ（呼ばないフレームは、重ねるのをやめていく） */
  const setUpper = (name, blend = 0.15) => {
    if (!upper || !name || !has(name)) return false;
    upperWant = 1;
    if (name !== upperName) { upper.transition(name, upperW > 0.01 ? blend : 0); upperName = name; }
    return true;
  };
  // 両手で持つ武器（戰鎚・長柄鎚。data.js の stance）は、待機・歩き・後ろ歩き・走りも両手で持つ動き（wh_idle など）にする
  const loco = (name) => { const st = WEAPONS[fighter.weapon]?.stance; return st && has(`${st}_${name}`) ? `${st}_${name}` : name; };
  // 弓を引く動き（天翔弓聖は 2026-12-30 の 12 回目から技の表の draw＝ts2_h1_in・ts2_h1_hold・ts2_h1_out。無い模型は前の draw・shoot）
  const drawClip = (part) => {
    const n = KITS[fighter.char]?.draw?.[part];
    if (n && has(n)) return n;
    return part === 'out' ? 'shoot' : part === 'in' ? 'draw' : null;
  };
  // 姿勢の動き（tools/characters/make_motions.py）：しゃがみ（その場）・しゃがみ歩き・伏せる・伏せ・這う・起き上がる
  const stanceClips = ['crouch', 'crouch_walk', 'prone_down', 'prone', 'crawl', 'prone_up'].every(has);
  let current = '', lastAction = null, lastPhase = '', swingIndex = 0, deathStarted = false, lastArtSeq = -1;
  let stopLeft = 0;                    // ヒットストップの残り（秒）
  let boltHidden = false;              // 稲妻の姿（雷霆一閃・雷の衣の回避と疾驅）：体と武器を隠している
  let bladeOutShown = 0;               // 投雷・霆投で手から離れている剣（fighter.bladeOut。1 右・2 左）：描かずにいる剣
  let boltCtl = null;                  // 雷步：稲妻の姿だった操の行動（解けたら、姿を現す動きを流す）
  let bowScale = 1;                    // 大弓（颶風一矢）：長弓を大きくして持つ
  let ultPose = null, ultPhase = '', ultAt = ULT_BURST.at, ultTime = ULT_BURST.time;   // 必殺技の動き（data.js の ULT_POSE）と、溜め（pre）・放つ（go）のどちらか、放つ時刻と長さ
  // 英雄ごとの必殺技の専用の動き（2 回目。tools/characters/*_moves.py）：その英雄の技の長さに合わせて作ってある（放つ時刻も同じ）
  // 英雄ごとの必殺技の専用の動き（tools/characters/ult_moves.py）。打擊騎士は持っている武器ごと
  const HERO_CLIP = { shield: 'sh_ult', archer: 'bw_ult', polearm: 'sp_ult', cleric: 'cl_gate', blunt: { mace: 'mc_ult', warhammer: 'wh_ult', lucerne: 'lc_ult' } };
  const heroClip = () => { const c = HERO_CLIP[fighter.char]; return typeof c === 'object' ? c[fighter.weapon] : c; };
  let charred = false, charK = 0, paraHeld = false;   // 火炎で焦げて倒れた（黒くなっていく割合）・雷痺で止めている
  const VICTIM = /^(as_back_v|as_slide_v|as_blunt_v|crit_v|drag_wd_v|drag_bed_v)$/;   // 致命攻撃・背刺をされる側の動き（倒れても最後の姿のまま）
  // 攻撃を受けた動き（game/reactions.js の fighter.react）：流している受けた動きの番号と残りの時間。
  // 押されて下がった分（knock）：動きの中で体が下がっているので、位置をその分だけ戻して描く（受けた動きが終わったら BLEND の間に 0 へ）
  let reactId = 0, reactLeft = 0, reactShift = 0;   // reactShift：受けた動きの中で体が下がる距離（m）
  // 泳ぐ（game/swim.js）：体の足もとは水面の 1.28 m 下（立ち泳ぎで肩まで水）。泳いで進む間は、這う動き（crawl）を水面まで持ち上げる
  const SWIM_LIFT = 1.06;
  let swimLift = 0, swimLiftWant = 0;
  const knock = { x: 0, z: 0, fade: 0, fx: 0, fz: 0 };
  const knockV = new pc.Vec3();
  // snap：動き終わりに体の位置と向きが移った（滑斬・引きずり出されて起き上がるなど。fighter.snapPose）。次の動きへは混ぜずにすぐ移る（移った所で姿が合っている）
  let snap = false;
  let rideDropped = null;   // 鎖童の騎頸で、肩から落ちた所から流し直した行動（combat.js の ride の drop）
  // 動きの速さ（2026-12-28 の 2 回目）：決めた速さ（baseSpeed）に、ジャスト回避された人のスロー（JUST.slow）と、
  // ジャストガードの後の強化版の速さ（action.rate）を掛ける（毎フレーム、変わったら掛け直す）
  let baseSpeed = 1, rateK = 1;
  const setSpeed = (v) => { baseSpeed = v; body.anim.speed = v * rateK; };
  const play = (name, speed = 1, blend = BLEND) => {
    if (!has(name)) return;
    setSpeed(speed);
    if (name !== current) {
      body.anim.baseLayer.transition(name, snap ? 0 : blend);
      current = name;
      snap = false;
    }
  };
  // 同じ動きを最初から流し直す（攻撃が続いたとき・ひるみが重なったとき）
  const restart = (name, speed = 1, from = 0) => {
    if (!has(name)) return;
    setSpeed(speed);
    body.anim.baseLayer.transition(name, snap ? 0 : 0.08, from);   // from：動きのこの秒から流す（致命攻撃の続きなど）
    current = name;
    snap = false;
  };
  /** 動きの at 秒の姿で止める（床に仰向けで無防備な間など） */
  const holdAt = (name, at, blend = 0.12) => {
    if (!has(name)) return;
    setSpeed(0);
    body.anim.baseLayer.transition(name, snap ? 0 : blend, at);
    current = name;
    snap = false;
  };

  // しゃがむ・伏せる：模型に専用の動き（crouch・prone など）が無いときだけ使う仮の姿勢。しゃがむは体を低く縮め少し前へ傾け、
  // 伏せるは体を前へ倒して寝かせる（足もとを軸に回し、体の真ん中が立っていた所に来るようにずらす）
  const qStand = new pc.Quat().setFromEulerAngles(0, 180, 0), qTilt = new pc.Quat(), qPose = new pc.Quat();
  let posed = false;
  //   背の高さは体の大きさ（size。鎖童は 0.66）で割って比べる（前は割らずに比べ、小さい鎖童がいつもしゃがんだ形＝縦に縮んで前へ傾いていた）
  const pose = (sh) => {
    const h = sh.height / size;
    const low = sh.prone < 0.01 && h > 1.7;
    if (low && !posed) return;
    posed = !low;
    const sq = sh.prone > 0 ? 1 : Math.min(1, h / 1.75);   // しゃがむ：縦に縮める割合
    qTilt.setFromEulerAngles(-90 * sh.prone - (1 - sq) * 55, 0, 0);
    qPose.mul2(qTilt, qStand);
    body.setLocalRotation(qPose);
    body.setLocalScale(meta.scale, meta.scale * (sh.prone > 0 ? 1 : 0.25 + 0.75 * sq), meta.scale);
    body.setLocalPosition(0, 0.22 * sh.prone, 0.95 * sh.prone);
  };

  let groundY = (fighter.y ?? terrain.heightAt(fighter.x, fighter.z)), flashOn = false;
  let px = fighter.x, pz = fighter.z, vel = 0, fwd = 0;
  // 脚の動きを、進む向き（体の向きから見た前後・左右の速さ）で選ぶ（利用者の指示 2026-11-14：横歩きが前歩きのまま横へ滑る）。
  //   横が主なら横歩き（strafe_r・strafe_l）、後ろなら後ろ歩き、ほかは歩き・走り。足の運びが地面と合うように、進む速さで動きの速さを変える。
  //   斜めの分は、腰から下を進む向きへひねって合わせる（legTwist。上半身は前を向いたまま）
  const hasStrafe = has('strafe_l') && has('strafe_r');
  // 走りの動き（利用者の指示 2026-11-16。全キャラ共通）：
  //   速さ 1.6〜3.7 m/秒（歩きの速さ 3.0）＝前からの小走り（run）、それより速い（走りの速さ 4.5）＝ゆっくり大きく足と腕を振る走り（jog）、
  //   全速力（疾驅。8 m/秒）＝前傾姿勢で全力で走る（sprint）。境目でばたばた入れ替わらないよう、入る速さと出る速さに幅を持たせる
  const hasJog = has('jog'), hasSprint = has('sprint');
  let gait = 'walk';
  let legTwist = 0, legTwistWant = 0, legsNow = '';
  const pelvisBone = body.findByName('Pelvis');
  const qTw = new pc.Quat(), qTwB = new pc.Quat();
  const DEG = 180 / Math.PI;
  // 速くても歩きの動きのまま（2026-12-06。利用者の指示「誦屍の歩きモーションをそのまま走りでも使ってください」。data.js の look.walkRun）
  const walkRun = () => !!(fighter.creature && CREATURES[fighter.creature]?.look?.walkRun);
  const legs = (sc, canRun = true) => {
    const ang = Math.atan2(side, fwd) * DEG;                    // 進む向き（前から右へ 度）
    const a = Math.abs(ang);
    // 横歩きに入る・出る角度に幅を持たせる（境目で動きがばたばた入れ替わらないように）
    const strafing = hasStrafe && (legsNow === 'strafe' ? a > 42 && a < 138 : a > 52 && a < 128);
    let name, twist, max = 2.5;
    if (strafing) { name = ang > 0 ? 'strafe_r' : 'strafe_l'; twist = ang > 0 ? ang - 90 : ang + 90; legsNow = 'strafe'; max = 3; }
    else if (a > 90) { name = loco('back'); twist = ang > 0 ? ang - 180 : ang + 180; legsNow = 'back'; }
    else {
      let upperOf = null;
      if (canRun && hasSprint && (fighter.sprinting || vel > (gait === 'sprint' ? 5.6 : 6.3))) { name = 'sprint'; gait = 'sprint'; upperOf = 'run'; }
      else if (canRun && hasJog && vel > (gait === 'jog' || gait === 'sprint' ? 3.4 : 3.8)) { name = 'jog'; gait = 'jog'; upperOf = 'run'; }
      else if (canRun && vel > RUN_FROM && has(loco('run')) && !walkRun()) { name = loco('run'); gait = 'run'; }   // 走りの無い模型（耕屍）は、歩きを速く流す
      else { name = loco('walk'); gait = 'walk'; if (walkRun()) max = 6; }   // 誦屍（look.walkRun）：速くても歩きの動きを速く流す（足が滑らないよう、流す速さの上限を上げる）
      twist = ang; legsNow = 'walk';
      // 両手で持つ武器（戰鎚・長柄鎚）：走り・全速力の脚に、その武器の走りの上半身（両手で持つ腕）を重ねる
      if (upperOf && loco(upperOf) !== upperOf) setUpper(loco(upperOf));
    }
    legTwistWant = Math.max(-48, Math.min(48, twist));
    const base = clip(name.replace(/^.*_(?=(walk|run|back)$)/, '')) || clip(name);
    const spd = (clip(name)?.speed || base?.speed || 0.5) * sc;
    return { name, rate: Math.min(max, Math.max(0.5, vel / spd)), strafing };
  };
  /** 腰から下を進む向きへひねる（骨を動きの後で回す。背骨は逆へ回して、上半身は前を向いたままにする） */
  function twistLegs(dt) {
    legTwist += (legTwistWant - legTwist) * Math.min(1, dt * 9);
    legTwistWant = 0;   // 次のフレームに脚の動きを選ばなければ、ひねりを戻していく
    if (Math.abs(legTwist) < 0.5 || !pelvisBone || !spine.length) return;
    qTw.setFromAxisAngle(pc.Vec3.UP, -legTwist);                // 右へ進むなら、腰を右へ（上から見て時計回り）
    pelvisBone.setRotation(qTwB.mul2(qTw, pelvisBone.getRotation()));
    qTw.setFromAxisAngle(pc.Vec3.UP, legTwist);
    spine[0].setRotation(qTwB.mul2(qTw, spine[0].getRotation()));
  }
  // 坂での体の傾き（見た目だけ）：上るときは進む向きへ少し前のめり、下るときは少し後ろへ（利用者の指示 2026-11-14：坂の上り下りが不自然）。
  // 傾きは、進む向きの勾配（高さの変わる速さ ÷ 進む速さ）から決める。止まっているとき・泳ぐ・伏せる・倒れた後は傾けない
  let pTarget = groundY, climb = 0, side = 0, leanF = 0, leanS = 0;
  const qYaw = new pc.Quat(), qLean = new pc.Quat(), qRoot = new pc.Quat();
  let pYaw = fighter.yaw, yawRate = 0;   // 体の向きが変わる速さ（度/秒。左回りが正）：その場で回る足踏みの動きに使う
  // 首の向き（fighter.headYaw。体の向きからの左右）：首と頭の骨に分けて回す（ほかの人から、どちらを見ているか分かる）
  const neckBone = body.findByName('NeckTwist01');
  const qNeck = new pc.Quat(), qNeckB = new pc.Quat();
  function turnHead() {
    const h = fighter.headYaw || 0;
    if (Math.abs(h) < 0.5 || !headBone) return;
    for (const [b, k] of [[neckBone, 0.4], [headBone, 0.6]]) {
      if (!b) continue;
      qNeck.setFromAxisAngle(pc.Vec3.UP, h * k);
      qNeckB.mul2(qNeck, b.getRotation());
      b.setRotation(qNeckB);
    }
  }

  // 一人称（自分の体を目から見る）：頭（兜）を隠し、上下の向きに合わせて上体を傾け（腕と武器が視線に付いてくる）、
  // 目の位置をカメラへ渡す。脚や胴は動きのまま（下を向けば見える）
  let firstPerson = false, eyeReady = false, eyeHold = false, headHidden = false, fpLeftHidden = false;
  let paused = false, pausedSpeed = 1;   // 時間が止まっている（刻が変わった直後）
  const headBone = body.findByName('Head');
  // 鷹の目の体温の形に使う骨（render/heat-vision.js）
  const heatBones = ['Head', 'Spine02', 'Pelvis', 'L_Upperarm', 'L_Forearm', 'L_Hand', 'R_Upperarm', 'R_Forearm', 'R_Hand',
    'L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot'].map((n) => [n, body.findByName(n)]).filter(([, b]) => b);
  const heatOut = {};
  const spine = ['Spine01', 'Spine02'].map((n) => body.findByName(n)).filter(Boolean);
  const eyeLocal = new pc.Vec3(), eyeTmp = new pc.Vec3(), invRoot = new pc.Mat4(), qAim = new pc.Quat(), qBone = new pc.Quat();
  const lArm = body.findByName('L_Upperarm');
  const lShoulder = lArm, rShoulder = body.findByName('R_Upperarm');
  const qArm = new pc.Quat();
  const AIM = { stand: 0.9, crouch: 0.8, prone: 0.25 };   // 上下の向きのうち、上体を傾ける割合（伏せていると少し）
  // 楯を持つ左腕：目の前に楯が来て前が見えなくならないよう、一人称のときだけ肩から下げて外へ開く（度。ほかの人から見える姿は変えない）
  const SHIELD_FP = { down: 24, out: 20 };
  let bowFp = 0;   // 一人称で弓を引いている割合（0〜1。なめらかに変える）
  let fireFp = 0;  // 一人称で火を吹いている割合（0〜1。紅炬の松明を口元から外す。CREATURES の look.fp.fire）
  const EYE_UP = -0.04, EYE_FWD = 0.1;                    // 頭の骨の付け根から目までの高さ・前（m。目の高さが今までの 1.65 m になるように）
  const EYE_SIDE = 0.2;                                   // 首を横へ 45 度より向けた時に、目を見ている向きへ出す m（肩の鎧の外へ）
  // 攻撃の間は、振る腕を肩から先まで描かない（2026-12-06。利用者が選んだ案 (1)。振りかぶった腕と肩の鎧の内側が、目の前を埋めたため）。
  //   腕の骨を潰すと、子の武器まで潰れる。そこで肘・手首は元の所へ、手の点（武器を付ける所）は元の所と大きさへ戻す
  //   （腕の皮だけが肩・肘・手首の所へ縮み、武器はふだんどおり振られて見える）
  const ARM_S = 0.002;
  const armChain = (side) => {
    const up = body.findByName(`${side}_Upperarm`), fore = body.findByName(`${side}_Forearm`), hand = body.findByName(`${side}_Hand`);
    if (!up || !fore || !hand) return null;
    const socks = (side === 'R' ? ['socket_R'] : ['socket_L', 'socket_L2', 'socket_bow']).map((n) => body.findByName(n))
      .filter((n) => n && n.parent === hand)
      .map((n) => ({ node: n, pos: n.getLocalPosition().clone(), scale: n.getLocalScale().clone() }));   // 手の点は動きが書かないので、元を覚えておく
    return { up, kids: [fore, hand], socks, wrote: new Map(), on: false };
  };
  const arms = { R: armChain('R'), L: armChain('L') };
  function hideArm(c, on) {
    if (!c || (!on && !c.on)) return;
    if (on) {
      c.up.setLocalScale(ARM_S, ARM_S, ARM_S);
      for (const k of c.kids) {
        const p = k.getLocalPosition(), w = c.wrote.get(k);
        if (w && p.equals(w)) continue;   // 動きがこのフレームに書き直していない（時間が止まっている間）：前に割ったままにする
        k.setLocalPosition(p.x / ARM_S, p.y / ARM_S, p.z / ARM_S);
        if (!w) c.wrote.set(k, new pc.Vec3());
        c.wrote.get(k).copy(k.getLocalPosition());
      }
      for (const sk of c.socks) {
        sk.node.setLocalPosition(sk.pos.x / ARM_S, sk.pos.y / ARM_S, sk.pos.z / ARM_S);
        sk.node.setLocalScale(sk.scale.x / ARM_S, sk.scale.y / ARM_S, sk.scale.z / ARM_S);
      }
      c.on = true;
      return;
    }
    c.on = false;
    c.up.setLocalScale(1, 1, 1);
    for (const k of c.kids) {
      const p = k.getLocalPosition(), w = c.wrote.get(k);
      if (w && p.equals(w)) k.setLocalPosition(p.x * ARM_S, p.y * ARM_S, p.z * ARM_S);   // 動きが書き直していなければ、割った分を戻す
    }
    c.wrote.clear();
    for (const sk of c.socks) { sk.node.setLocalPosition(sk.pos); sk.node.setLocalScale(sk.scale); }
  }
  // 振りかぶった刃が目のすぐ前を通る間も、刃を描かない（2026-12-06。撮り直して分かった：画面を埋めていたのは腕の鎧ではなく、
  //   蒼牙のような大きな刃が目の前を通る所だった）。2 つを組み合わせる：
  //   ① 握りから先の刃が画面を大きく覆う間は、武器ごと隠す（大きな刃は、目に近い所だけ消しても遠い所が画面を埋めるため）。
  //      覆う広さは、刃の芯（握り → 先）をカメラの画面へ写した長さ × 見かけの幅で測り、画面の BLADE_COVER より広いか、
  //      芯が目から BLADE_NEAR m より近ければ隠す（距離だけで決めると、構えた時に右下に見える刃（目から 0.41〜0.43 m）まで消えた。
  //      画面を埋めたのは、振りかぶった刃が画面の真ん中を 0.4 m ほどで横切る所）
  //   ② 握りより後ろは、目から CLIP_NEAR m より近い点だけ描かない（質感の色を決める所 NEAR_PS。巖嶽槍王の穿嶽の石突きのように、握りの後ろへ出て
  //      目の横を通る所。①に入れると、突きの間に穂先まで消えたため。刃の側まで点で消すと、鍔だけが宙に浮いて見えた）。
  //      質感は同じ武器の人どうしで共有なので、決まりは質感に付け（強さ 0＝何もしない）、強さと目・握りの位置は自分の武器の形（meshInstance）にだけ渡す
  // BLADE_HALF：刃の見かけの幅の半分（m）。隠すのは画面の BLADE_COVER より広い時、隠した後に戻すのは BLADE_KEEP より狭くなった時
  //（構えた刃は 0.14〜0.16 ほどを覆うので、1 つの値で分けると、隠す・出すが毎フレーム入れ替わってちらついた）
  const BLADE_NEAR = 0.3, BLADE_COVER = 0.2, BLADE_KEEP = 0.12, BLADE_HALF = 0.045, CLIP_NEAR = 0.45;
  const bladeLen = new Map();   // 武器の模型 → 握りから先の長さ（m。初めて要る時に測る）
  const segA = new pc.Vec3(), segD = new pc.Vec3(), eyeW = new pc.Vec3(), tmpV = new pc.Vec3(), eyeArr = new Float32Array(3);
  const gripOf = new Map();   // 武器の模型 → 握りの位置と向き（形に渡す入れ物。右手と左手で別々に持つ）
  function measureBlade(model) {
    let len = 0;
    const a = model.getPosition(), d = model.forward;
    for (const r of model.findComponents('render')) for (const mi of r.meshInstances) {
      const bb = mi.aabb, c = bb.center, h = bb.halfExtents;
      for (let i = 0; i < 8; i++) {
        tmpV.set(c.x + (i & 1 ? h.x : -h.x), c.y + (i & 2 ? h.y : -h.y), c.z + (i & 4 ? h.z : -h.z)).sub(a);
        len = Math.max(len, tmpV.dot(d));
      }
    }
    return Math.max(0.3, len);
  }
  const camInv = new pc.Mat4(), camP = new pc.Vec3();
  function bladeBlocks(model, hidden) {
    if (!bladeLen.has(model)) bladeLen.set(model, measureBlade(model));
    const len = bladeLen.get(model);
    segA.copy(model.getPosition()); segD.copy(model.forward);
    const t = Math.max(0, Math.min(len, tmpV.sub2(eyeW, segA).dot(segD)));
    tmpV.copy(segD).mulScalar(t).add(segA);
    if (tmpV.distance(eyeW) < BLADE_NEAR) { fighter._bladeCover = 1; return true; }
    // 画面を覆う広さ（画面の広さを 1 とする）。カメラの向きの座標で、芯を 12 に分けて写す
    const cam = app.systems.camera.cameras.find((c) => c.enabled && c.entity.enabled && !c.renderTarget);
    if (!cam) return false;
    camInv.copy(cam.entity.getWorldTransform()).invert();
    const dev = app.graphicsDevice, aspect = dev.width / Math.max(1, dev.height);
    const tf = Math.tan((cam.fov * Math.PI) / 360);
    const tv = cam.horizontalFov ? tf / aspect : tf, th = cam.horizontalFov ? tf : tf * aspect;
    let cover = 0, px = 0, py = 0, prev = false;
    for (let i = 0; i <= 12; i++) {
      tmpV.copy(segD).mulScalar((len * i) / 12).add(segA);
      camInv.transformPoint(tmpV, camP);
      if (camP.z > -0.05) { prev = false; continue; }   // カメラの後ろ
      const sx = camP.x / -camP.z, sy = camP.y / -camP.z;
      if (prev && Math.abs(sx) < th * 1.1 && Math.abs(sy) < tv * 1.1) cover += Math.hypot(sx - px, sy - py) * ((2 * BLADE_HALF) / -camP.z);
      px = sx; py = sy; prev = true;
    }
    cover /= 4 * th * tv;
    fighter._bladeCover = cover;   // 確認用（自動テストが読む。この iPad だけの覚え）
    return cover > (hidden ? BLADE_KEEP : BLADE_COVER);
  }
  const nearMis = new Map();   // 武器の模型 → その形（meshInstance）の並び
  function nearClipOf(model) {
    let list = nearMis.get(model);
    if (list) return list;
    list = [];
    for (const r of model.findComponents('render')) for (const mi of r.meshInstances) {
      applyNearClip(mi.material);
      mi.setParameter('uFpNear', 0);
      list.push(mi);
    }
    nearMis.set(model, list);
    return list;
  }
  const bladeHidden = new Set();
  let nearOn = false;
  /** look：一人称で攻撃している（目の位置 eyeW を求めてある） */
  function guardEye(holder, look) {
    const model = holder?.children[0];
    if (!model) return;
    let gp = gripOf.get(model);
    if (!gp) gripOf.set(model, gp = { grip: new Float32Array(3), axis: new Float32Array(3) });
    if (look) {
      const g = model.getPosition(), d = model.forward;
      gp.grip[0] = g.x; gp.grip[1] = g.y; gp.grip[2] = g.z; gp.axis[0] = d.x; gp.axis[1] = d.y; gp.axis[2] = d.z;
    }
    for (const mi of nearClipOf(model)) {
      mi.setParameter('uFpNear', look ? CLIP_NEAR : 0);
      if (look) { mi.setParameter('uFpEye', eyeArr); mi.setParameter('uFpGrip', gp.grip); mi.setParameter('uFpAxis', gp.axis); }
    }
    const hide = look && bladeBlocks(model, bladeHidden.has(model));
    if (!hide) { if (bladeHidden.delete(model)) model.enabled = true; }
    else if (!bladeHidden.has(model)) { bladeHidden.add(model); model.enabled = false; }
  }
  /**
   * 一人称の攻撃の間：刃が目の前を通る間だけ武器を隠す。
   * 腕は隠さない（2026-12-11。利用者の指示「一人称視点では、手から肘までしか映さないように」：前腕と手はいつも描き、肘から上は描かない＝showFpArms。
   * 前は振る腕を肩から先まで隠していた＝hideArm。使わなくなったが、仕組みは残してある）
   */
  function attackArms() {
    const on = firstPerson && fighter.alive && !fighter.creature && ATTACK_KINDS.has(fighter.action?.kind);
    const w = WEAPONS[fighter.weapon];
    hideArm(arms.R, false);
    hideArm(arms.L, false);
    // 刃：一人称の間は前もって質感に決まりを付けておく（初めて振った時に、質感の作り直しで止まらないように）
    const look = on && eyeReady && w?.kind !== 'bow';
    if (look) { eyeW.copy(eyeLocal); root.getWorldTransform().transformPoint(eyeW, eyeW); eyeArr[0] = eyeW.x; eyeArr[1] = eyeW.y; eyeArr[2] = eyeW.z; }
    if (look || nearOn || (firstPerson && !fighter.creature)) for (const h of [weaponHolder, leftHolder]) if (h) guardEye(h, look);
    nearOn = look;
  }
  function applyFirstPerson(dt) {
    if (!headBone) return;
    // 魔物（2026-12-06。利用者の指示「クリーチャーも一人称視点を」）：目の位置と上体の傾け方は CREATURES の look.fp
    //   （四つ足の鎖童は上体を傾けると前足が地面から浮くので、少しだけ）。無ければ英雄と同じ
    const fp = fighter.creature ? CREATURES[fighter.creature]?.look?.fp : null;
    // 上体を傾ける：背骨 2 本に分けて、体の右を軸に回す（上を向くと反り、下を向くとかがむ）。回避の間は傾けない
    const k = (fighter.action?.kind === 'dodge' ? 0 : AIM[fighter.stance] ?? AIM.stand) * (fp?.aim ?? 1);
    const aim = Math.max(-60, Math.min(60, fighter.pitch || 0)) * k;
    if (Math.abs(aim) > 0.1 && spine.length) {
      qAim.setFromAxisAngle(root.right, aim / spine.length);
      for (const b of spine) { qBone.mul2(qAim, b.getRotation()); b.setRotation(qBone); }
    }
    // 致命攻撃などの決まった動きの間は、左腕（と楯）を隠す：動きの途中や終わりの姿で、楯と左腕が目の前に来て前が見えなくなるため（2026-11-17）
    if (fpLeftHidden && lArm) lArm.setLocalScale(0.001, 0.001, 0.001);
    else if (fighter.shield && lArm) {
      qArm.setFromAxisAngle(root.right, -SHIELD_FP.down);
      qBone.mul2(qArm, lArm.getRotation());
      qArm.setFromAxisAngle(pc.Vec3.UP, SHIELD_FP.out);
      qBone.mul2(qArm, qBone);
      lArm.setRotation(qBone);
    } else if (fp?.fire && lArm) {
      // 紅炬の火吹・燎原（2026-12-14）：松明を口元に構えるので、一人称では松明が画面の真ん中に立って相手が見えなかった。
      //   一人称のときだけ、吹く技の間は左腕を下げて外へ開き、松明を左下へ出す（火は松明の頭から出るので、左下から前へ吹いて見える。ほかの人から見える姿は変えない）
      const firing = !!fighter.action?.move?.fire;
      fireFp += ((firing ? 1 : 0) - fireFp) * Math.min(1, dt * 10);
      if (fireFp > 0.01) {
        qArm.setFromAxisAngle(root.right, -fp.fire.down * fireFp);
        qBone.mul2(qArm, lArm.getRotation());
        qArm.setFromAxisAngle(pc.Vec3.UP, fp.fire.out * fireFp);
        qBone.mul2(qArm, qBone);
        lArm.setRotation(qBone);
      }
    } else if (WEAPONS[fighter.weapon]?.kind === 'bow' && lArm && weaponHolder) {
      // 弓（2026-12-02）：天穹は太くて飾りが大きく、目の近くで前をふさいだ。一人称のときだけ、
      // 引いていない間は左腕を下げて外へ開き（弓の上の先が目の横に来ないように）、引いている間は弓を握りのまわりで右へ傾ける（上の弓の先が狙いの右へ逃げる）
      const drawing = fighter.action?.kind === 'draw';
      bowFp += ((drawing ? 1 : 0) - bowFp) * Math.min(1, dt * 12);
      const rest = 1 - bowFp;
      if (rest > 0.01) {
        qArm.setFromAxisAngle(root.right, -BOW_FP.down * rest);
        qBone.mul2(qArm, lArm.getRotation());
        qArm.setFromAxisAngle(pc.Vec3.UP, BOW_FP.out * rest);
        qBone.mul2(qArm, qBone);
        lArm.setRotation(qBone);
      }
      weaponHolder.setLocalRotation(BOW_HOLD);
      if (bowFp > 0.01 && sockR) {
        // 矢の向き（右手 → 弓の握り）のまわりに回す。前から見て時計回り＝上の先が右へ
        fpAxis.sub2(weaponHolder.getPosition(), sockR.getPosition()).normalize();
        qArm.setFromAxisAngle(fpAxis, BOW_FP.cant * bowFp);
        qBone.mul2(qArm, weaponHolder.getRotation());
        weaponHolder.setRotation(qBone);
      }
    }
    // 頭（兜）を潰して隠す（目の前に兜の内側が映らないように）
    headBone.setLocalScale(0.001, 0.001, 0.001);
    // 目の位置：頭の付け根から上と前（体の向きの座標で。頭のうなずきには付いていかない）。少しなめらかにする
    if (eyeHold) { eyeHold = false; return; }
    invRoot.copy(root.getWorldTransform()).invert();
    invRoot.transformPoint(headBone.getPosition(), eyeTmp);
    eyeTmp.y += fp?.up ?? EYE_UP; eyeTmp.z -= fp?.fwd ?? EYE_FWD;
    // 首を横へ向けている（攻撃の間に見回した。2026-12-06）：目を見ている向きへ少し出す。首の付け根のままだと、
    //   横を見た時に目が肩の鎧の中に入り、鎧の内側が画面いっぱいに映った（本物のページで撮って見つけた）
    const hy = fighter.headYaw || 0;
    if (Math.abs(hy) > 1 && !fighter.cover && !fighter.hidden) {   // 壁裏隠れ・隠れ場所で覗く時は前のまま
      const push = EYE_SIDE * Math.min(1, Math.abs(hy) / 45), hr = (hy * Math.PI) / 180;
      eyeTmp.x -= Math.sin(hr) * push; eyeTmp.z -= Math.cos(hr) * push;
    }
    // 押されて下がった分は体を戻して描いているので、目はその分だけ体の位置（カメラの位置）から見て前にある
    knockV.set(knock.x, 0, knock.z);
    invRoot.transformVector(knockV, knockV);
    eyeTmp.sub(knockV);
    // 攻撃を受けた直後は頭が急に動く（重い被弾・よろめきで 0.1 秒に 40 cm 沈む）ので、目はゆっくり追う（画面の揺れで酔わないように）
    const rate = fighter.react && fighter.react.t < 0.6 ? 9 : 25;
    if (!eyeReady) { eyeLocal.copy(eyeTmp); eyeReady = true; } else eyeLocal.lerp(eyeLocal, eyeTmp, Math.min(1, dt * rate));
  }

  // 頭の向き（headYaw）の測り方：{ axis：前に使う軸（forward・right・up）, sign：向き, off：体の向きとのずれ（度） }
  let headCal = null;
  function calibrateHead() {
    const body = (fighter.yaw * Math.PI) / 180, bx = -Math.sin(body), bz = -Math.cos(body);
    let best = null;
    for (const axis of ['forward', 'up', 'right']) {
      const v = headBone[axis];
      const h = Math.hypot(v.x, v.z);
      if (h < 0.5) continue;
      for (const sign of [1, -1]) {
        const dot = (v.x * sign * bx + v.z * sign * bz) / h;
        if (!best || dot > best.dot) best = { axis, sign, dot };
      }
    }
    if (!best || best.dot < 0.6) return;
    const v = headBone[best.axis];
    const raw = (Math.atan2(-v.x * best.sign, -v.z * best.sign) * 180) / Math.PI;
    const off = ((fighter.yaw - raw + 540) % 360) - 180;
    if (!headCal || headCal.axis !== best.axis || headCal.sign !== best.sign) headCal = { axis: best.axis, sign: best.sign, off };
    else headCal.off += (((off - headCal.off + 540) % 360) - 180) * 0.1;
  }

  // 圖鑑で動きを流すとき（direct）：戦闘の状態を見ずに、選んだ動きだけを流す
  let directed = null;
  // その動きを使う武器（技の動き・両手で持つ待機や歩き）。無ければ null
  const weaponOfClip = (name) => {
    for (const [id, set] of Object.entries(TECHNIQUES)) {
      for (const t of [...set.combo, set.charge, set.charge2]) if (t.clip === name || t.in === name || t.hold === name) return id;
    }
    if (name.endsWith('_ult')) for (const [id, P] of Object.entries(ULT_POSE)) if (P.clip === name && WEAPONS[id]) return id;   // 長劍・雙劍の大技（前の奧義の動き）
    for (const [id, m] of Object.entries(CRITICAL.byWeapon)) {   // 致命攻撃・背刺の動き（片手劍の背刺・滑斬、鈍器・短劍の背後から）
      if (Object.values(m).some((k) => CRITICAL.moves[k].clip === name && !/^(a1|mc_c2|wh_cut3|dg_c2|lc_cut1)$/.test(name))) return id;
    }
    const st = name.split('_')[0];
    return Object.keys(WEAPONS).find((id) => WEAPONS[id].stance === st) || null;
  };
  // マント：一人称の自分は出さない（首の輪が目の前をふさぐ）。タンス・ベッドに隠れている間も出さない（家具の外へはみ出す）。
  // カメラから遠い（cape.js の SIM.far より先）マントは揺らさず、背骨に付いた形のまま（軽くするため）
  function updateCape(dt) {
    if (!capeView) return;
    // 潜潮・深淵潜で水に沈んでいる間（体が地面より下）は出さない（2026-12-29：マントだけが地面に平らに残っていた）
    const show = !firstPerson && !fighter.hidden && !(fighter.submerged || (fighter.lift || 0) < -0.6);
    capeView.setVisible(show);
    if (!show) return;
    const cam = app.systems.camera.cameras.find((c) => c.enabled && c.entity.enabled);
    capeView.update(dt, cam ? cam.entity.getPosition() : null);
  }
  return {
    root,
    /** 扉を開ける・閉める：左手を伸ばして押す動きを 1 回（利用者の指示 2026-11-16）。動きの無い模型では何もしない */
    doorPush() { if (upper && has('door')) upperOnce = { name: 'door', t: 0, dur: clip('door').duration }; },
    /** 確認用（自動テストから、今の動き・上半身に重ねている動き・腰のひねり・速さを読む） */
    get moveState() { return { clip: current, upper: upperName, upperW, legTwist, vel, fwd, side }; },
    /** ヒットストップ（必殺技が放たれた瞬間。自分の画面だけの見た目。render/ult-show.js）：sec 秒、動きを止める（試合の時間は止めない） */
    hitstop(sec) { stopLeft = Math.max(stopLeft, sec); },
    update(dt) {
      for (const h of thrownTools) h.enabled = !fighter.axeOut;   // 斧屍：投げた手斧を拾うまで、手は空
      placeTalisman(paused || directed ? 0 : dt);   // 祓魔僧の護符（時間が止まっている間・圖鑑では揺らさない）
      // 稲妻の姿（雷霆一閃の稲妻・雷の衣の回避と疾驅）：体と武器を隠す（動きは進める。見た目は render/ult-fx.js の稲妻）
      const bolt = !directed && (!!fighter.boltForm || (fighter.aura?.kind === 'thunder' && (fighter.action?.kind === 'dodge' || !!fighter.sprinting))
        // 潜潮・深淵潜で深く沈んでいる間も隠す（2026-12-29：頭の上に掲げた楯だけが地面から出て、落ちている物に見えた。水は render/ult-hero-fx.js）
        || (!!fighter.submerged && (fighter.lift || 0) < -0.9)
        // 影矢・影連矢（2026-12-30 の 12 回目）：風になって相手の背後へ移る間も隠す（風の筋は render/ult-hero-fx.js）
        || !!fighter.windForm);
      const boltChanged = bolt !== boltHidden;
      if (boltChanged) { boltHidden = bolt; for (const r of root.findComponents('render')) r.enabled = !bolt; }
      // 投雷・霆投（2026-12-29 の 6 回目）：雷にして投げた剣は手に描かない（飛ぶ剣は render/ult-hero-fx.js の雷の剣）
      const out = fighter.bladeOut || 0;
      if (boltChanged || out !== bladeOutShown) {
        bladeOutShown = out;
        if (!boltHidden) {
          for (const r of weaponHolder?.findComponents('render') || []) r.enabled = !(out & 1);
          for (const r of leftHolder?.findComponents('render') || []) r.enabled = !(out & 2);
        }
      }
      // 大弓（颶風一矢）：長弓を ULT_SPECS.archer.bow 倍へ大きくして持ち、収めると戻す
      const bowWant = fighter.greatBow ? ULT_SPECS.archer.bow : 1;
      if (weaponHolder && WEAPONS[shownWeapon]?.kind === 'bow' && Math.abs(bowScale - bowWant) > 1e-3) {
        bowScale += (bowWant - bowScale) * Math.min(1, dt * 7);
        if (Math.abs(bowScale - bowWant) < 0.01) bowScale = bowWant;
        const k = bowScale / meta.scale;
        weaponHolder.setLocalScale(k, k, k);
      }
      if (stopLeft > 0) stopLeft = Math.max(0, stopLeft - dt);
      const k = (fighter.slowed > 0 ? JUST.slow : 1) * (fighter.action?.rate || 1);
      if (k !== rateK && !paused && body.anim) { rateK = k; body.anim.speed = baseSpeed * k; }
      if (body.anim && body.anim.playing !== !(stopLeft > 0)) body.anim.playing = !(stopLeft > 0);
      if (paused) { updateCape(0); return; }   // 時間が止まっている（刻が変わった直後）：姿もそのまま（マントも止める。鎖も止める）
      if (directed) { updateCape(dt); return; }  // 圖鑑：選んだ動きをそのまま流す（時刻は圖鑑が動かす。マントはその動きに合わせて揺らす）
      upperWant = 0;
      updateAnim(dt);
      // 扉を開ける・閉める：左手を伸ばして押す動きを、上半身だけに重ねる（動きの時刻は、押してからの時間に合わせる）
      if (upperOnce) {
        upperOnce.t += dt;
        const busy = fighter.action && fighter.action.kind !== 'draw';
        if (upperOnce.t < upperOnce.dur && fighter.alive && !fighter.hidden && !busy && setUpper(upperOnce.name, 0.08)) upper.activeStateCurrentTime = upperOnce.t;
        else upperOnce = null;
      }
      // 上半身の層の重み：0.12 秒で入れ替える。使わなくなったら名前を忘れる（次に使うとき、混ぜずにその動きから始める）
      if (upper) {
        upperW += Math.max(-dt / 0.12, Math.min(dt / 0.12, upperWant - upperW));
        // 使い終わったら、動きの無い始めの状態へ戻す（重みが 0 の間も動きを計算し続けないように）
        if (upperW <= 0) { upperW = 0; if (upperName) { upperName = ''; upper.transition('START', 0); } }
        if (upper.weight !== upperW) upper.weight = upperW;
      }
      if (fighter.alive) twistLegs(dt);
      if (fighter.alive) turnHead();
      // 頭の向きの測り直し：何もしていない（立つ・歩く）間に、頭の骨の軸のうち、体の前と一番よく合う軸とずれを覚える
      if (headBone && fighter.alive && !fighter.action && !fighter.hidden && vel < 2 && Math.abs(fighter.headYaw || 0) < 3) calibrateHead();
      if (firstPerson && fighter.alive) applyFirstPerson(dt);
      else if (headHidden && headBone) headBone.setLocalScale(0.001, 0.001, 0.001);   // 三人称のカメラが頭のすぐ後ろまで寄った
      showFpArms(firstPerson && fighter.alive);   // 一人称は手から肘までだけ
      attackArms();   // 一人称の攻撃の間は、目の前を通る刃を隠す
      if (nocked) placeArrow();
      updateCape(dt);   // マントは、体の動き（腰のひねり・頭の向きも）を決めた後で揺らす
      chainView?.update(dt);   // 鎖童の鎖と鉄球も
    },
    /** 一人称で自分の体を映すか（頭を隠し、上体を視線に合わせる）。外すと頭を戻す */
    setFirstPerson(v) {
      if (v === firstPerson) return;
      firstPerson = v;
      eyeReady = false;
      showFpArms(v && fighter.alive);
      if (!v && weaponHolder && WEAPONS[shownWeapon]?.kind === 'bow') { weaponHolder.setLocalRotation(BOW_HOLD); bowFp = 0; }   // 一人称で傾けた弓を戻す
      if (!v && !headHidden) headBone?.setLocalScale(1, 1, 1);
    },
    /** 一人称で、左腕（と楯）を隠す（致命攻撃などの決まった動きの間）。外すと戻す */
    setFpLeftHidden(v) {
      if (v === fpLeftHidden) return;
      fpLeftHidden = v;
      if (!v) lArm?.setLocalScale(1, 1, 1);
    },
    /** 頭（兜）だけを隠す（三人称のカメラが壁に押されて頭のすぐ後ろまで寄ったとき。兜の内側で前が見えなくならないように） */
    setHeadHidden(v) {
      if (v === headHidden) return;
      headHidden = v;
      if (!v && !firstPerson) headBone?.setLocalScale(1, 1, 1);
    },
    /**
     * 頭の向いている向き（度。戦う人の向きの約束）。致命攻撃などの動きで頭が向いた先を、一人称の目に使う（2026-11-17）。
     * 頭の骨のどの軸が前かは模型によって違うので、何もしていない間に、体の向きと一番よく合う軸と、そのずれを測っておく（headCal）
     * 測れていなければ null
     */
    get headYaw() {
      if (!headBone || !headCal) return null;
      const v = headBone[headCal.axis];
      const raw = (Math.atan2(-v.x * headCal.sign, -v.z * headCal.sign) * 180) / Math.PI;
      return raw + headCal.off;
    },
    /** 肩の線から見た体の向き（度。戦う人の向きの約束）。致命攻撃などの動きで体が回った分を、一人称の目に足すのに使う */
    get shoulderYaw() {
      if (!lShoulder || !rShoulder) return fighter.yaw;
      const a = lShoulder.getPosition(), b = rShoulder.getPosition();
      return (Math.atan2(-(b.z - a.z), b.x - a.x) * 180) / Math.PI;   // 右（左肩→右肩）が (cos y, -sin y)
    },
    /** 一人称の目の位置（体の向きの座標。前は -Z）。まだ分からなければ null */
    get eyeOffset() { return firstPerson && eyeReady ? eyeLocal : null; },
    setVisible(v) { root.enabled = v; if (!v && nocked) nocked.enabled = false; },
    /**
     * 鷹の目の体温の形に使う、骨の世界の位置（頭・胸・腰・肩・肘・手・腿・膝・足）。名前 → {x, y, z}。
     * 模型が映っていない（隠れている）・骨が無いときは null（render/heat-vision.js が体の位置から形を作る）
     */
    heatJoints() {
      if (!root.enabled || !heatBones.length) return null;
      for (const [name, bone] of heatBones) { const p = bone.getPosition(); heatOut[name] = { x: p.x, y: p.y, z: p.z }; }
      return heatOut;
    },
    /** 火炎で焦げて倒れた：体を黒く焦がす（render/miracle-fx.js が知らせを受けて呼ぶ） */
    setCharred() { charred = true; },
    /** 片付ける（大廳の人物を替えるとき） */
    destroy() { talisman?.destroy(); root.destroy(); },
    /** 手に持つ道具の入れ物（socket の名前。中は m の単位で、道具の向き）。無ければ null（誦屍の本。render/curse-fx.js） */
    tool(socket) { return toolHolders[socket] || null; },
    /**
     * 骨・点（name）に物を付ける（模型の縮尺を打ち消す入れ物に入れて付ける。呪いで突き出る闇の輝石。render/curse-fx.js）。
     * 付けた入れ物を返す（その骨が無ければ null）。体を片付けると一緒に消える
     */
    mount(name, ent) {
      const n = body.findByName(name);
      if (!n) return null;
      const h = new pc.Entity();
      h.setLocalScale(1 / meta.scale, 1 / meta.scale, 1 / meta.scale);
      h.addChild(ent);
      n.addChild(h);
      return h;
    },
    /**
     * 祓魔僧の奇跡の見た目（render/miracle-fx.js）に使う世界の位置。模型が映っていないときは null
     *   talismanPos：護符の真ん中、weaponHead：右手の武器の頭（持ち手から reach m 先。鎚矛の頭は 0.5 m）
     */
    talismanPos(out) { return talisman && talisman.enabled ? talisman.getWorldTransform().transformPoint(DISC_AT, out) : null; },
    /** 弓の持ち手の所（颶風一矢の大弓に巻く風）。模型が映っていなければ null */
    bowPos(out) { return root.enabled && sockBow ? out.copy(sockBow.getPosition()) : null; },
    /** 右手の持ち手の所（投槍の岩の鎖の根もと。2026-12-30）。模型が映っていなければ null */
    handPos(out) { return root.enabled && sockR ? out.copy(sockR.getPosition()) : null; },
    /** 左の拳の所（天啓聖者の光の鎖の根もと。2026-12-31）。描いていなければ null */
    fistPos(out) { return root.enabled && sockL2 ? out.copy(sockL2.getPosition()) : null; },
    weaponHead(out, reach = 0.5) {
      if (!root.enabled || !sockR) return null;
      return out.copy(sockR.up).mulScalar(reach).add(sockR.getPosition());
    },
    /** 動きの情報（長さ・繰り返すか）。この模型が持つ動きの名前の一覧は clipNames */
    clipInfo: (name) => (has(name) ? clip(name) : null),
    get clipNames() { return Object.keys(clipMeta).filter(has); },
    /** 圖鑑：name の動きを最初から流す（null で戦闘の状態に戻す）。時刻と速さは anim で動かす */
    direct(name) {
      directed = name && has(name) ? name : null;
      // 技の動きは、その技の武器を持たせて流す（弓兵の短劍・打擊騎士の戰鎚など）。止めたら、持っている武器へ戻す
      const want = (directed && weaponOfClip(directed)) || fighter.weapon;
      if (want !== shownWeapon) showWeapon(want);
      if (!directed) { current = ''; return; }
      setSpeed(1);
      body.anim.baseLayer.transition(directed, 0.12, 0);
      current = directed;
    },
    /** その動きを使う武器（圖鑑。大廳が先に模型を読み込むのに使う） */
    weaponFor: (name) => weaponOfClip(name),
    /** 手の武器を付け直す（武器の模型を読み込んだ後に） */
    refreshWeapon() { if (shownWeapon) showWeapon(shownWeapon); },
    get anim() { return body.anim; },
    /** 時間を止める（刻が変わった直後）：動きを止め、今の姿のまま */
    setPaused(v) {
      if (v === paused) return;
      paused = v;
      if (v) { pausedSpeed = body.anim.speed; body.anim.speed = 0; } else body.anim.speed = pausedSpeed;
    },
    /** 確認用：今の動き */
    get debugState() { const l = body.anim.baseLayer; return `${current} ${l.activeState} ${l.activeStateCurrentTime?.toFixed(2)} speed${body.anim.speed.toFixed(2)}`; },
  };

  /** 動き：戦闘の計算の状態を見て、どの動きを流すかを決める */
  function updateAnim(dt) {
      // 動き終わりに体の位置と向きが移った（滑斬など）：速さ・回る速さ・目の位置を測り直す（移った分を歩いた・回ったと見ない）
      if (fighter.snapPose) {
        fighter.snapPose = false; snap = true;
        px = fighter.x; pz = fighter.z; vel = 0; fwd = 0; pYaw = fighter.yaw; yawRate = 0; eyeReady = false;
        eyeHold = true;   // 骨はまだ前の動きの最後の姿（体だけ移った）なので、目の位置は次の姿が出てから測る
      }
      // タンス・ベッドに隠れている間も、体はそこにいる（利用者の指示 2026-11-14：見つかった時に急に出てこないように）。
      // 隠れる動き（hide_*_in）は家具の前の「出る所」に家具の方を向いて立った所が元なので、その所と向きで、動きの最後の姿のまま描く
      const hid = fighter.hidden;
      const target = hid ? hid.y : (fighter.y ?? terrain.heightAt(fighter.x, fighter.z));
      groundY += (target - groundY) * Math.min(1, dt * 12);
      if (hid) groundY = target;
      // 壁裏隠れ：背中が壁に付くように、壁の側へ少し寄せて描く（位置の計算は壁から離れた所）
      const cv = fighter.cover?.seg;
      // 押されて下がった分：受けた動きの間は下がった分だけ戻し、終わったら動きの戻り（BLEND）と同じ間に 0 へ
      const rk = fighter.react;
      // 動きの中で下がる分より遠くへ押された（楯押）：動きの分だけ戻し、残りは体ごと滑って下がるように見せる
      // 耕屍の技を受けた（吹き飛ぶ・引き寄せられる。REACT の slide）：動きに体の運びが入っていないので、動かした分をそのまま見せる
      const kk = rk && REACT[rk.kind]?.slide ? 0 : rk && rk.push > 0 && reactShift > 0 ? Math.min(1, reactShift / rk.push) : 1;
      if (rk && rk.id === reactId && reactLeft > 0) { knock.x = rk.moved.x * kk; knock.z = rk.moved.z * kk; knock.fade = 0; }
      else if (knock.x || knock.z) {
        if (!knock.fade) { knock.fx = knock.x; knock.fz = knock.z; }
        knock.fade += dt;
        const k = Math.max(0, 1 - knock.fade / BLEND);
        knock.x = knock.fx * k; knock.z = knock.fz * k;
      }
      swimLift += ((fighter.swimming ? swimLiftWant : 0) - swimLift) * Math.min(1, dt * 5);
      if (hid) { root.setPosition(hid.outX, groundY, hid.outZ); root.setEulerAngles(0, hid.yaw, 0); }
      else {
        // lift：跳ぶ・浮く・打ち上げられる見た目の高さ（必殺技。当たり判定は地面のまま。game/ult-moves.js・combat.js）
        // クリーチャーの倒れた体：消える前の CREATURE_RULES.sink 秒で、地面へ沈む
        const sink = fighter.creature && !fighter.alive ? Math.max(0, (fighter.downT || 0) - (CREATURE_RULES.corpse - CREATURE_RULES.sink)) / CREATURE_RULES.sink * 0.9 : 0;
        root.setPosition(fighter.x - knock.x - (cv ? cv.nx * 0.14 : 0), groundY + swimLift + (fighter.lift || 0) - sink, fighter.z - knock.z - (cv ? cv.nz * 0.14 : 0));
        if (Math.abs(leanF) > 0.05 || Math.abs(leanS) > 0.05) {
          // 前のめり＝横の軸（X）まわりに負の向き、右へ傾く＝前後の軸（Z）まわりに負の向き
          root.setRotation(qRoot.mul2(qYaw.setFromEulerAngles(0, fighter.yaw, 0), qLean.setFromEulerAngles(-leanF, 0, -leanS)));
        } else root.setEulerAngles(0, fighter.yaw, 0);
      }

      // 質感の画像を消さない程度に、うっすら赤くする。倒れた後は光らせない
      const flash = fighter.alive && fighter.hitFlash > 0;
      if (flash !== flashOn && !charred) {
        flashOn = flash;
        for (const m of materials) { m.emissiveIntensity = flash ? 0.45 : 0; m.update(); }
      }
      // 火炎で焦げて倒れた（利用者の指示 2026-11-18：焦げるのは赤ではなく真っ黒）：体が、つやの無い真っ黒になっていく。
      // 赤い光は出さない。空の映り込みも消す（黒い体に空が映ると灰色に見えるため）。黒い煙は render/miracle-fx.js
      if (charred && charK < 1) {
        if (charK === 0) for (const m of materials) { m.useSkybox = false; m._gloss0 = m.gloss; m._metal0 = m.metalness; }
        charK = Math.min(1, charK + dt * 1.2);
        const k = 1 - 0.975 * charK;
        for (const m of materials) {
          m.diffuse.set(k, k, k);
          m.emissiveIntensity = 0;
          m.gloss = (m._gloss0 ?? 0.5) * (1 - 0.85 * charK);
          if (m.useMetalness) m.metalness = (m._metal0 ?? 0) * (1 - charK);
          m.update();
        }
      }

      // 速さと向き（前へ進んでいるか、後ろへ下がっているか）は、位置の変化から求める
      if (dt > 0) {
        const dx = (fighter.x - px) / dt, dz = (fighter.z - pz) / dt;
        const yaw = (fighter.yaw * Math.PI) / 180;
        const f = -(Math.sin(yaw) * dx + Math.cos(yaw) * dz);   // 前（-Z を回した向き）への速さ
        const k = Math.min(1, dt * 10);
        vel += (Math.hypot(dx, dz) - vel) * k;
        fwd += (f - fwd) * k;
        // 坂での傾き：地面（床）の高さの変わる速さから、上っているか下っているかを求める
        const r = Math.cos(yaw) * dx - Math.sin(yaw) * dz;      // 右への速さ
        side += (r - side) * k;
        const dyG = Math.max(-6, Math.min(6, (target - pTarget) / dt));
        climb += (dyG - climb) * Math.min(1, dt * 6);
        let wantF = 0, wantS = 0;
        if (fighter.alive && !fighter.hidden && !fighter.swimming && fighter.stance !== 'prone' && vel > 0.4 && fighter.action?.kind !== 'dodge') {
          const g = climb / Math.max(0.8, vel);                  // 進む向きの勾配
          const deg = Math.max(-9, Math.min(14, (Math.atan(g) * 180 / Math.PI) * SLOPE.lean * (g > 0 ? 1 : 0.6)));   // 上りは前へ最大 14 度、下りは後ろへ最大 9 度
          wantF = deg * (fwd / vel); wantS = deg * (side / vel);
        }
        leanF += (wantF - leanF) * Math.min(1, dt * 5);
        leanS += (wantS - leanS) * Math.min(1, dt * 5);
      }
      pTarget = target;
      px = fighter.x; pz = fighter.z;
      if (dt > 0) {
        const dy = ((fighter.yaw - pYaw + 540) % 360) - 180;
        yawRate += (dy / dt - yawRate) * Math.min(1, dt * 12);
      }
      pYaw = fighter.yaw;
      if (fighter.action?.kind !== 'dodge') {
        const sh = stanceShape(fighter);
        if (fighter.alive && !stanceClips && (sh.prone > 0 || sh.height / size < 1.7)) pose(sh);
        else { if (posed) { posed = false; body.setLocalScale(meta.scale, meta.scale, meta.scale); body.setLocalPosition(0, 0, 0); } body.setLocalEulerAngles(0, 180, 0); }   // 前転で変えた体の向きを戻す
      }
      if (fighter.weapon !== shownWeapon) showWeapon(fighter.weapon);

      if (!fighter.alive) {
        // 倒れた：倒れる動き。ただし、致命攻撃・背刺をされた・引きずり出された（される側の動きの途中）なら、その動きの最後の姿のまま
        if (!deathStarted) { deathStarted = true; if (!VICTIM.test(current)) restart('death', 1); }
        return;
      }
      // 雷痺（神罰雷などで雷が溜まりきった）：よろめいた姿で止まり、小刻みに震える（無防備。致命の一撃を受ける）
      if (fighter.paralyzed > 0 && has('stagger')) {
        const dur = clip('stagger').duration;
        if (current !== 'stagger#hold') {
          body.anim.baseLayer.transition('stagger', 0.12, dur * 0.42);
          current = 'stagger#hold';
        }
        setSpeed(0);
        body.anim.baseLayer.activeStateCurrentTime = dur * (0.42 + 0.025 * Math.sin(performance.now() * 0.045));
        lastAction = fighter.action;
        paraHeld = true;
        return;
      }
      if (paraHeld) { paraHeld = false; setSpeed(1); current = ''; }
      // 隠れている：隠れる動きの最後の姿（タンスの中に立つ・ベッドの下に伏せる）のまま。隠れる動きを見ていなかった（初めから
      // 隠れていた）ときは、その動きの最後へ飛ぶ
      if (hid) {
        const inClip = (HIDE_ACTS[hid.kind] || HIDE_ACTS.wardrobe).inClip;
        if (current !== inClip && has(inClip)) {
          setSpeed(1);
          body.anim.baseLayer.transition(inClip, 0, 0.999);
          current = inClip;
        }
        return;
      }

      // 泳いでいる（利用者の指示 2026-11-14：川は泳げる）：進んでいる間は這う動きを水面に浮かべて泳ぐ形に、止まっていれば待機の動きを
      // 肩まで水に沈めて立ち泳ぎ（泳ぐ専用の動きは、まだ無い）
      // 梯子（教会の隠し扉の縦穴。world/church.js）：上る・下りる・掴まって止まっている（専用の動き。2026-11-22）。
      // 上り下りの速さ（player/controller.js の CLIMB）に合わせて流す。動きが無い模型は待機の形
      // 梯子の間は、手に持つ武器をしまう（両手で横木を掴むので、武器が梯子や壁から突き出る）。降りたら出す
      { const hideW = !!fighter.ladder; if (weaponHolder && weaponHolder.enabled === hideW) { weaponHolder.enabled = !hideW; if (leftHolder) leftHolder.enabled = !hideW; } }
      if (fighter.ladder) {
        swimLiftWant = 0;
        const m = fighter.ladder.move || 0, name = m > 0 ? 'ladder_up' : m < 0 ? 'ladder_down' : 'ladder_idle';
        if (has(name)) play(name, m ? Math.min(2.5, Math.max(0.5, LADDER.speed / ((clip(name).speed || 0.6) * meta.scale))) : 1, 0.2);
        else play(loco('idle'), 0.5, 0.2);
        lastAction = null;
        return;
      }
      // 落ちている（天坑の縦穴。game/fall.js）：足を動かさず、待機の形のまま落ちる（落ちる専用の動きは、まだ無い）
      if (fighter.falling) {
        swimLiftWant = 0;
        play(loco('idle'), 0.5, 0.2);
        lastAction = null;
        return;
      }
      if (fighter.swimming) {
        const moving = vel > 0.25 && has('crawl');
        swimLiftWant = moving ? SWIM_LIFT : 0;
        if (moving) play('crawl', Math.min(2.5, Math.max(0.6, vel / ((clip('crawl').speed || 0.5) * meta.scale))), 0.3);
        else play(loco('idle'), 0.7, 0.3);
        lastAction = null;
        return;
      }
      // 攻撃を受けた：被弾（軽い・重い）・よろめきは攻撃された向きの動き、楯で受けたら受けの動き（game/reactions.js）。
      // 動きの間はほかの動きに替えない（新しい行動を始めたら、そちらへ移る）。向きの動きが無い模型は、今までの hit・stagger
      const r = fighter.react;
      if (r && r.id !== reactId) {
        reactId = r.id;
        const name = r.dir ? `${r.kind}_${r.dir}` : r.kind;
        // 崩し（guard_break。楯を大きく弾かれる）：その動きの無い模型は、後ろへのよろめき
        const alt = r.kind === 'stagger' ? 'stagger' : r.kind === 'guard_break' ? (has('stagger_b') ? 'stagger_b' : 'stagger') : r.kind.startsWith('guard') ? null : 'hit';
        const use = has(name) ? name : has(r.kind) ? r.kind : alt && has(alt) ? alt : null;
        if (use) {
          restart(use, 1);
          reactLeft = clip(use).duration * 0.95;
          reactShift = (clip(use).shift || 0) * meta.scale;
          lastAction = fighter.action;
        }
      }
      if (reactLeft > 0) {
        reactLeft -= dt;
        const a0 = fighter.action;
        if (!(a0 && a0 !== lastAction)) return;   // 新しい行動が始まるまで、受けた動きのまま
        reactLeft = 0;
      }
      if (fighter.stun > 0) return;

      const a = fighter.action;
      // 致命攻撃・背刺をする（game/critical.js。2026-12-05）：寄る間は走り、動きが始まったらその動き（from 秒から・speed の速さ）。
      // 決まった動きの無い武器は強い一撃（PLAIN。動きの長さを time に合わせる）
      if (a?.kind === 'critical') {
        if (a !== lastAction || a.phase !== lastPhase) {
          lastAction = a; lastPhase = a.phase;
          const M = a.move;
          if (a.phase === 'approach') play(has('run') ? 'run' : loco('walk'), 1.5, 0.08);
          else if (has(M.clip)) restart(M.clip, M.fit ? clip(M.clip).duration / M.time : (M.speed ?? 1), M.from ?? 0);
          else { const name = has('heavy') ? 'heavy' : 'a1'; if (has(name)) restart(name, clip(name).duration / 0.7); }
        }
        return;
      }
      // タンス・ベッドに隠れる・出る・覗く・引きずり出される（game/hide-acts.js）：その動きを最後まで
      if (a && (a.kind === 'hideIn' || a.kind === 'hideOut' || a.kind === 'search' || a.kind === 'dragged')) {
        if (a !== lastAction) { lastAction = a; if (has(a.clip)) restart(a.clip, 1); }
        return;
      }
      // 叢鬼が潜る・飛び出す（combat.js の burrowStep。2026-12-06）：その動きを行動の長さに合わせて最後まで。地中にいる間は、頭だけ出して待つ動き
      if (a?.kind === 'burrow' || a?.kind === 'emerge') {
        if (a !== lastAction) { lastAction = a; if (has(a.clip)) restart(a.clip, clip(a.clip).duration / a.time); }
        return;
      }
      if (fighter.under) {
        const U = CREATURES[fighter.creature]?.burrow?.under;
        play(U && has(U) ? U : loco('idle'), vel > 0.15 ? 1.6 : 1, 0.3);   // 這っている間は少し速く（体はほとんど地中で、頭だけ見える）
        lastAction = null;
        return;
      }
      // 引きずり出す：片手劍・雙劍はその動き（床に倒した所まで）。ほかの武器は、覗いた姿のまま
      if (a?.kind === 'drag') {
        if (a !== lastAction) { lastAction = a; if (a.move && has(a.move.clip)) restart(a.move.clip, 1); }
        return;
      }
      // 引きずり出されて床に仰向け（無防備）：引きずり出される動きの hold 秒の姿で止める（引きずり出される動きの続きなら、そこまで流してから止める）
      if (a?.kind === 'downed') {
        if (a !== lastAction) { lastAction = a; if (current !== a.clip) holdAt(a.clip, a.hold, 0); }
        if (current === a.clip && body.anim.speed > 0 && body.anim.baseLayer.activeStateCurrentTime >= a.hold) setSpeed(0);
        return;
      }
      // 致命攻撃・背刺をされる：攻める人が寄る間と、刺される時刻を合わせて待つ間（delay）は、今の姿（床に倒れていればその姿）のまま。
      // それから、される側の動きを from 秒から流す（前からの致命攻撃は crit_v。無い模型はよろめき）
      if (a?.kind === 'critted') {
        if (a !== lastAction || (lastPhase === 'wait' && !a.wait && a.t >= (a.delay || 0))) {
          lastAction = a;
          if (a.wait || a.t < (a.delay || 0)) {
            lastPhase = 'wait';
            if (a.down) { if (current !== a.down.clip) holdAt(a.down.clip, a.down.hold, 0); }
            // 崩し・よろめきの途中（無防備）なら、その姿のまま、ゆっくり流して待つ（構え直して見えないように）
            else if (/^(guard_break|stagger|hit_h)/.test(current || '')) setSpeed(0.3);
            else play(loco('idle'), 1, 0.15);
          } else {
            lastPhase = 'go';
            const name = has(a.clip) ? a.clip : has('stagger') ? 'stagger' : null;
            if (name) restart(name, 1, name === a.clip ? (a.from || 0) : 0);
          }
        }
        return;
      }
      // 溜め：溜めに入る動きの後は、溜めている動きを繰り返す
      if (a?.kind === 'charge' && a === lastAction && a.t >= (clip(a.tech.in)?.duration ?? 0)) play(a.tech.hold, 1, 0.1);
      // 必殺技：溜めの動き（pre）の後、放つ時刻（ULT_BURST.at）に技の当たる所（hit）が来るように、放つ動きを流す
      if (a?.kind === 'ult' && a === lastAction && ultPose && ultPhase === 'pre') {
        const P = ultPose;
        if (P.pre && a.t >= ultAt - P.hit) { ultPhase = 'go'; if (has(P.clip)) restart(P.clip, 1); }
        else if (!P.pre && a.t >= ultAt) {
          ultPhase = 'go';
          const L = clip(P.clip)?.duration ?? 1;
          setSpeed(Math.max(0.8, Math.min(1.6, (L - P.hit) / Math.max(0.2, ultTime - ultAt))));   // 放った後は、残りの時間に合わせる
        }
      }
      // 劍騎士「雷霆一閃」：体に戻って構えた所から、踏み込んで斬る動き（雙劍は前の奧義の交差滑斬、長劍は ls_flash）
      if (a?.kind === 'ult' && a === lastAction && ultPhase === 'sword' && a.t >= ULT_SPECS.sword.stance) {
        ultPhase = 'go';
        const name = fighter.weapon === 'dualsword' ? 'dw_ult' : has('ls_flash') ? 'ls_flash' : 'ls_ult';
        if (has(name)) restart(name, 1);
      }
      // 鎖童の騎頸：相手が倒れた・消えて肩から落ちた（combat.js の rideOff。a.drop）：跳び降りる所から流し直す
      if (a?.kind === 'ride' && a === lastAction && a.drop != null && rideDropped !== a) {
        rideDropped = a;
        if (has(a.clip)) restart(a.clip, 1, a.drop + Math.max(0, a.t - a.off));
      }
      // 雷步の終わり（2026-12-29 の 6 回目）：稲妻の姿が解けた所から、稲妻から姿を現す動き（sd2_flash）を少し速く流す（操の行動が終われば、歩き・待機へ混ざる）
      if (a?.kind === 'control' && fighter.char === 'sword' && has('sd2_flash')) {
        if (fighter.boltForm) boltCtl = a;
        else if (boltCtl === a) { boltCtl = null; restart('sd2_flash', 1.4); }
      }
      // 体を運ぶ・沈む・映す特殊と特式（game/hero-arts.js。2026-12-29）：段（phase）が替わるたびに、その段の動きを dur 秒に合わせて流す。
      // 保つ動き（天水鏡の sh2_sphere_hold）は繰り返す。動きの無い段（潜潮の水の下を泳ぐ間）は、前の動きの最後の姿のまま
      if (a?.kind === 'art') {
        if (a !== lastAction || a.seq !== lastArtSeq) {
          lastAction = a; lastArtSeq = a.seq;
          if (a.clip && has(a.clip)) {
            if (clip(a.clip)?.loop) play(a.clip, 1, 0.12);
            else if (a.from != null) restart(a.clip, 1, a.from);   // 動きの途中から作った速さで（影矢：刺す所から）
            else restart(a.clip, clip(a.clip).duration / Math.max(0.1, a.dur));
          }
        }
        return;
      }
      if (a && a !== lastAction) {
        lastAction = a;
        if (a.kind === 'claw') {
          // クリーチャーの攻撃（game/creature-ai.js）：振りかぶりと戻りの長さに合わせて流す。
          // 耕屍の技（time がある）は、作った速さのまま（当たる時刻 windup が、動きの中の当たる所と同じ）
          const M = a.move;
          if (has(M.clip)) restart(M.clip, M.time ? 1 : clip(M.clip).duration / (M.windup + M.recovery));
        } else if (a.kind === 'chant') {
          // 誦屍の讀經：読み終わるまでの長さに合わせて流す
          if (has(a.clip)) restart(a.clip, clip(a.clip).duration / a.time);
        } else if (a.kind === 'frenzy') {
          // 發狂（誦屍の讀經で狂信になった屍・読み終えた誦屍。2026-12-06）：動きの長さに合わせて流す
          if (has(a.clip)) restart(a.clip, clip(a.clip).duration / a.time);
        } else if (a.kind === 'ride') {
          // 鎖童の騎頸（2026-12-06）：飛びかかって相手の肩に乗った。体の置き場所が相手の肩へ移るので、混ぜずにすぐ移る
          snap = true;
          if (has(a.clip)) restart(a.clip, 1, a.drop != null ? a.drop : 0);
          if (a.drop != null) rideDropped = a;
        } else if (a.kind === 'attack' && a.tech) {
          // 技（片手劍・長劍・鎚矛・戰鎚・長柄鎚・短劍）：動きを作った速さのまま流す（data.js の TECHNIQUES の time が動きの長さ）
          const name = a.tech.clip;
          if (has(name)) restart(name, clip(name).duration / a.tech.time);
        } else if (a.kind === 'leap') {
          // 飛びかかる（2026-12-28 の 2 回目。game/hero-moves.js）：構えの動き（技の表の lead）を跳ぶ長さに合わせて流す。無ければ全速力の脚
          const name = a.clip && has(a.clip) ? a.clip : has('sprint') ? 'sprint' : null;
          if (name) restart(name, a.clip ? clip(name).duration / Math.max(0.2, a.time) : 1.4);
        } else if (a.kind === 'shield') {
          // 楯の技（楯擊・楯押）：動きを作った速さのまま
          const name = a.skill.clip;
          if (has(name)) restart(name, clip(name).duration / a.skill.time);
        } else if (a.kind === 'charge') {
          if (has(a.tech.in)) restart(a.tech.in, 1);
        } else if (a.kind === 'charge2') {
          // 溜攻撃 2 を待つ：その技の溜めの動き（charge2.hold。鎚矛は肩の高さで構えて震える など）があれば、それを繰り返す。
          // 無ければ溜攻撃 1 の振り終わりの姿のまま（動きは最後の姿で止まる）。振り終わってから長押ししたときは、振り終わりの姿へ戻す
          const set = techSetOf(fighter.weapon);
          const out = set?.charge.clip;
          if (set?.charge2.hold && has(set.charge2.hold)) play(set.charge2.hold, 1, 0.15);
          else if (out && current !== out && has(out)) {
            setSpeed(1);
            body.anim.baseLayer.transition(out, 0.15, clip(out).duration * 0.98);
            current = out;
          }
        } else if (a.kind === 'attack') {
          // 攻撃のたびに、3 種類の斬り（a1 → a2 → a3）を順に使う。長さは武器の振りの時間に合わせる
          // 強攻撃（左手）は heavy の動き。ふつうは 3 種類の斬りを順に（短劍の前の動き ma1〜ma3 は 2026-11-14 に消した。短劍は技を使う）
          const st = attackStats(fighter.weapon, a.heavy);
          const name = a.heavy && has('heavy') ? 'heavy' : ['a1', 'a2', 'a3'][swingIndex++ % 3];
          if (has(name)) restart(name, clip(name).duration / (st.windup + st.recovery));   // 動きの無い模型では何もしない
        } else if (a.kind === 'draw') {
          const din = drawClip('in');
          restart(din, clip(din).duration / WEAPONS[fighter.weapon].drawTime);
        } else if (a.kind === 'release') {
          restart(drawClip('out'), 1);
        } else if (a.kind === 'ult') {
          // 必殺技（2026-11-25 の 1 回目は仮の動き：今ある大きな技。data.js の ULT_POSE。2 回目で英雄ごとの動きに替える）。
          // 溜めの動き（pre）があれば溜めの間それを流し、無ければ放つ動きをゆっくり流して、放つ時刻に当たる所が来るようにする
          const S = a.hero ? ULT_SPECS[fighter.char] : null;
          ultAt = S ? (S.at ?? S.release ?? ULT_BURST.at) : ULT_BURST.at;
          ultTime = S ? S.time : ULT_BURST.time;
          if (fighter.char === 'sword' && S) {
            // 閃光の間は溜めの構え（稲妻の間は体を隠す）。構える時刻に、踏み込んで斬る動きへ
            ultPose = null; ultPhase = 'sword';
            const hold = fighter.weapon === 'dualsword' ? 'dw_c1_hold' : 'ls_c1_hold';
            if (has(hold)) play(hold, 1, 0.1);
          } else if (S && heroClip() && has(heroClip())) {
            // 英雄ごとの専用の動き：技の長さに合わせて流す
            const name = heroClip();
            ultPose = null; ultPhase = 'go';
            restart(name, clip(name).duration / S.time);
          } else {
            const P = ULT_POSE[fighter.char] || ULT_POSE[fighter.weapon] || { clip: has('heavy') ? 'heavy' : 'a1', hit: 0.5 };
            ultPose = P; ultPhase = 'pre';
            if (P.pre && has(P.pre)) play(P.pre, 1, 0.15);
            else if (has(P.clip)) restart(P.clip, P.hit / Math.max(0.2, ultAt));
          }
        } else if (a.kind === 'control') {
          // 操（game/controls.js。2026-11-28）：水鞭 sh_whip・岩壁 sp_wall・旋風 bw_gale・爆炎は今ある叩きつけ（mc_c2・wh_cut3・lc_cut1）。
          // どれも作った速さのまま流す（効く時刻が合う）。雷步は動きが無い（稲妻の姿で体を隠す）
          if (a.clip && has(a.clip)) restart(a.clip, 1);
        } else if (a.kind === 'miracle') {
          // 祓魔僧の奇跡を唱える：奇跡ごとの動き（data.js の MIRACLES の clip・time。tools/characters/cleric_moves.py）
          const M = MIRACLES[a.id];
          if (M && has(M.clip)) restart(M.clip, clip(M.clip).duration / M.time);
        } else if (a.kind === 'revive') {
          // 蘇生の加護で蘇る：崩れて膝をついた姿から、光を受けて立ち上がる
          if (has('cl_rise')) restart('cl_rise', clip('cl_rise').duration / REVIVE_TIME);
        } else if (a.kind === 'getup') {
          // 背刺で生き残った・重（地の状態異常）で転んだ：うつ伏せから起き上がる（prone_up）。
          // 前からの致命の一撃（crit_v）で生き残った・引きずり出されて床に仰向けだった：仰向けから起き上がる（supine_up。無い模型は prone_up）
          const name = a.rise === 'supine' && has('supine_up') ? 'supine_up' : 'prone_up';
          if (has(name)) restart(name, clip(name).duration / (a.time ?? CRITICAL.getup));
        } else if (a.kind === 'dodge') {
          const d = DODGE[fighter.weight] || DODGE.medium;
          restart(d.anim, clip(d.anim) ? clip(d.anim).duration / d.duration : 1);
          // 前転は、転がる向きへ体を向ける（回避ステップは向きを変えずに跳ぶ）
          if (d.anim === 'roll') {
            const rel = (Math.atan2(-a.dirX, -a.dirZ) * 180) / Math.PI - fighter.yaw;
            body.setLocalEulerAngles(0, 180 + rel, 0);
          }
        }
      }
      const sc = meta.scale * size;   // 動きの足の運び（模型の大きさ）を世界の m に（鎖童は体が小さい分、歩幅も小さい）
      // 弓を引いている間に歩く：脚は歩き・後ろ歩き・横歩き、上半身は引く動き（引いた時間に合わせた所。満ちたら引ききった姿のまま）。
      // 止まれば、全身の引く動きへ戻る
      const din = drawClip('in'), dhold = drawClip('hold');
      if (a?.kind === 'draw' && upper && has(din) && fighter.stance !== 'prone') {
        const drawTime = WEAPONS[fighter.weapon].drawTime;
        const dur = clip(din).duration, at = Math.min(dur - 0.02, (a.t * dur) / drawTime);
        if (vel > 0.25) {
          const L = legs(sc, false);
          play(L.name, L.rate, 0.15);
          if (setUpper(din, 0.1)) upper.activeStateCurrentTime = at;
        } else if (dhold && a.t >= drawTime) {
          // 引ききった：保つ動き（天翔弓聖の ts2_h1_hold。弓を構えたまま息づく）を繰り返す
          if (current !== dhold) play(dhold, 1, 0.12);
        } else if (current !== din) {
          setSpeed(dur / drawTime);
          body.anim.baseLayer.transition(din, 0.15, at);
          current = din;
        }
        return;
      }
      if (a) return;
      lastAction = null;

      // 防禦：止まっていれば全身の構え。歩いている間は、脚は歩き・後ろ歩き・横歩き、上半身は構え（足が止まったまま滑らない）
      // 楯の無い英雄も武器で構える（2026-12-28 の 2 回目）。guard の動きが無い天翔弓聖は、技の表の guardClip（短劍の溜めの構え）
      const gClip = has('guard') ? 'guard' : KITS[fighter.char]?.guardClip;
      if (fighter.guarding && gClip && has(gClip)) {
        if (vel > 0.25 && upper && fighter.stance === 'stand') {
          const L = legs(sc, false);
          play(L.name, L.rate, 0.15);
          setUpper(gClip);
        } else play(gClip, 1);
        return;
      }

      // 壁裏隠れ：壁に背を付けて、覗く向き（左・右）の動き。壁際を歩いている間は、その向きへ歩く動き（足の運びを進む速さに合わせる）
      if (fighter.cover && has('cover_l')) {
        const side = fighter.cover.side === 'r' ? 'r' : 'l', mv = fighter.cover.moving || 0, walk = `cover_walk_${side}`;
        if (mv > 0 && has(walk)) play(walk, Math.min(2.5, Math.max(0.5, (COVER_SPEED * mv) / (clip(walk).speed * sc))), 0.15);
        else play(side === 'r' ? 'cover_r' : 'cover_l', 1, 0.25);
        return;
      }
      // しゃがむ・伏せる：伏せる・起き上がる途中はその動きを 1 回。伏せていれば止まって肘をつくか這う、しゃがんでいればその場か歩く
      if (stanceClips) {
        if (fighter.stanceT > 0) {
          const down = fighter.stanceTo === 'prone';
          const name = down ? 'prone_down' : 'prone_up';
          if (current !== name) restart(name, clip(name).duration / (down ? STANCE_TIME.down : STANCE_TIME.up));
          return;
        }
        if (fighter.stance === 'prone') {
          if (vel < 0.08) play('prone', 1, 0.25);
          else play('crawl', Math.min(2.5, Math.max(0.5, vel / (clip('crawl').speed * sc))), 0.25);
          return;
        }
        if (fighter.stance === 'crouch') {
          if (vel < 0.15) play('crouch', 1, 0.25);
          else {
            play('crouch_walk', Math.min(2.5, Math.max(0.5, vel / (clip('crouch_walk').speed * sc))), 0.2);
            // しゃがみ歩きは前へ歩く動きだけなので、斜め・横・後ろへは、腰から下をその向きへひねる（後ろは前歩きを逆向きに見せられないので、ひねりだけ）
            const ang = Math.atan2(side, fwd) * DEG;
            legTwistWant = Math.max(-60, Math.min(60, Math.abs(ang) > 120 ? 0 : ang));
          }
          return;
        }
      }

      // 歩き・走り・後ろ歩き。足の運びが地面と合うように、進む速さで動きの速さを変える。
      // 止まっていて体の向きが変わっているときは、その場で足踏みしながら回る（回る速さで動きの速さを変える）
      if (vel < 0.15) {
        // 畑を耕している耕屍（game/creature-ai.js の tilling）：耕す動きを繰り返す
        const till = fighter.tilling && CREATURES[fighter.creature]?.till?.clip;
        if (till && has(till)) { play(till, 1, 0.35); return; }
        const tn = yawRate < 0 ? 'turn_r' : 'turn_l';
        if (Math.abs(yawRate) > 25 && has(tn)) play(tn, Math.min(2, Math.max(0.5, Math.abs(yawRate) / (clip(tn).turn || 150))), 0.15);
        else play(loco('idle'), 1);
      }
      else {
        // 進む向きで脚の動きを選ぶ。横歩きの間は、上半身に「持っている武器の歩きの腕」を重ねる（両手で持つ武器・弓・楯の持ち方が変わらない）
        const L = legs(sc);
        play(L.name, L.rate);
        if (L.strafing) setUpper(loco('walk'));
      }
  }
}
