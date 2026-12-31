// 戦闘（計算だけ）：攻撃・防御・弓と矢・ダメージ・ひるみ・スタミナ。
// 人間も bot も、同じ形の入力 { attack: 押している, guard: 押している } で動かす。
// PlayCanvas に依存しない（後でオンライン化するとき、サーバーにそのまま移せるように）
import { updateDive } from './swim.js';
import { WEAPONS, COMBAT, DODGE, HEAVY, TECH, SHIELD_SKILLS, SHIELD_MOVES, SHIELDS, DASH_ATTACKS, DASH, SWIM, MIRACLES, REVIVE_TIME, ELEMENTS, CRITICAL, HIDE_ACTS, GUARD_BREAK, ARMOR, STAMINA_USE, ULT_BURST, ULTIMATE, PIERCE_ARROW, ULT_SPECS, ENCHANT, CREATURES, CREATURE_RULES, REACT, WOOD, FALL, ASSIST } from './data.js';
import { selectedMiracle, selectMiracle, cycleMiracle, miracleReady, startCool, updateMiracles } from './miracles.js';
import { canUlt, spendUlt, ultOf } from './ultimate.js';
import { createUltMoves } from './ult-moves.js';
import { createControls, hasControl, controlReady, holyMark } from './controls.js';
import { keepInside, BODY_RADIUS, radiusOf, hitRadius } from './movement.js';
import { setStance, updateStance, stanceShape, resetStance } from './stance.js';
import { techSetOf, controlTech, updateTech, interruptTech } from './techniques.js';
import { createHeroMoves, moveGuard } from './hero-moves.js';
import { createHeroArts } from './hero-arts.js';
import { kitOf, specialSlot, JUST, ARTS } from './kits.js';
import { reactKind, startReact, updateReact } from './reactions.js';
import { createCritical, meleeWeapon } from './critical.js';
import { createHideActs } from './hide-acts.js';
import { blinkFighter } from './blink.js';

const DEG = Math.PI / 180;
const wrap = (a) => ((a + 540) % 360) - 180;
/** 向き yaw（度）の正面と、(dx, dz) の方向のなす角（度） */
function angleTo(yaw, dx, dz) {
  const to = Math.atan2(-dx, -dz) / DEG;
  return Math.abs(wrap(to - yaw));
}

/**
 * 1 回の近接攻撃の数値（ふつうの攻撃か、左手ボタンの強攻撃か）。見た目（動きの長さ）もこれに合わせる
 */
export function attackStats(weaponId, heavy = false) {
  const w = WEAPONS[weaponId];
  if (!heavy) return w;
  const extra = HEAVY.byWeapon[weaponId] || {};
  return {
    ...w,
    power: 'h',   // 強攻撃は重い一撃（受けた側は重い被弾・強い受け）
    damage: w.damage * HEAVY.damage,
    windup: w.windup * HEAVY.windup,
    recovery: w.recovery * HEAVY.recovery,
    stamina: w.stamina * HEAVY.stamina,
    arc: extra.arc ?? w.arc,
    reach: w.reach * (extra.reach ?? 1),
    guardPierce: Math.min(1, (w.guardPierce || 0) + (extra.guardPierce || 0)),
  };
}

/**
 * @param {object} opt
 * @param {object} opt.match 試合（脱落と加点に使う）
 * @param {(x: number, z: number) => number} opt.heightAt 地面の高さ
 * @param {(x: number, z: number, y?: number) => number} [opt.groundAt] 立てる高さ（家の床・階段。無ければ地面）
 * @param {object} [opt.hiding] 隠れ場所（game/hiding.js）。隠れている人には攻撃が当たらない
 * @param {object} [opt.cover] 壁裏隠れ（game/cover.js）。壁に背を付けた所から背刺を入れられる
 * @param {object} opt.obstacles 木の幹や岩（矢が刺さる）
 * @param {object} [opt.senses] 目（game/senses.js）
 * @param {(x: number, z: number) => ({ kind: 'grass'|'tree', x: number, z: number }|null)} [opt.flammable] 燃える物（草・木）。火炎の人が触れると火が移る
 */
export function createCombat({ match, heightAt, obstacles, groundAt = null, hiding = null, cover = null, senses = null, flammable = null, sight = null, soilAt = null, wood = null, waterAt = null }) {
  const floorAt = groundAt || ((x, z) => heightAt(x, z));
  const yOf = (f) => f.y ?? heightAt(f.x, f.z);   // 足の高さ（家の二階にいれば高い）
  /** 飛ぶ物（矢・奇跡）が (x, y, z) で物に当たるか（world/obstacles.js の blocksShot。無い入れ物＝計算の試験では、前と同じく地面から 8 m より下の物に当たる） */
  const shotBlocked = (x, z, r, y) => obstacles.blocksShot ? obstacles.blocksShot(x, z, r, y)
    : (obstacles.isFree?.(x, z, r) === false && y < heightAt(x, z) + 8 && y > heightAt(x, z) - 2.5);
  const projectiles = [];
  // 光壁（祓魔僧の奇跡。game/miracles.js）：{ owner, x, y, z, yaw, half, height, left（残り秒）, guard（受け止められる残りの傷）}
  const walls = [];
  // 飛ばす奇跡（聖火彈・神罰雷）：{ kind: 'fireball'|'thunder', owner, x, y, z, vx, vy, vz, life, target }。矢（projectiles）とは別に持つ
  const spells = [];
  // 天光柱の 1 本ずつ：{ owner, plan, at（唱えてから降り始めるまでの秒）, t, warned, x, y, z }
  const strikes = [];
  // 地面の火（火炎の人が草・木に触れて火が移った所）：{ kind: 'grass'|'tree', x, y, z, r, left, life, owner（燃やした本人。火が効かない）, id }
  const fires = [];
  const listeners = {};
  const taps = [];
  const emit = (type, data) => { for (const t of taps) t(type, data); (listeners[type] || []).forEach((fn) => fn(data)); };
  // 当たる相手：英雄とクリーチャーを合わせた並び（match.bodies。2026-12-04 からクリーチャーも入る。順位などは match.fighters＝英雄だけ）
  const fighters = match.bodies || match.fighters;
  let clock = 0;   // 試合の時計（秒）。技の長押し・つながる時間を数える
  // クリーチャー同士は争わない（当たらない）。ただし訓練場（2026-12-12。match.training）では、魔物を操作している自分と相手の魔物は当たる
  //   （自分が呼んだ屍は仲間のまま）
  const kin = (f, t) => {
    if (!(f?.creature && t?.creature)) return false;
    if (!match.training || !(f.isPlayer || t.isPlayer)) return true;
    return t.master === f.id || f.master === t.id;
  };

  const SA = STAMINA_USE.attack;   // 攻撃のスタミナの倍率（2026-12-05 から軽く。data.js の STAMINA_USE）
  function spendStamina(f, n) {
    f.stamina = Math.max(0, f.stamina - n);
    f.staminaDelay = COMBAT.staminaRegenDelay;
  }

  /** ダメージを与える。from：攻撃した人（向きの判定に使う） */
  // 最後の damage の結果（{ amount, guarded, steady } か、崩した { broke }。避けられた・効かなかったら null）。耕屍の技の後の効き目に使う
  let lastHit = null;
  function damage(target, raw, attacker, { pierce = 0, through = false, fromX, fromZ, kind = 'melee', power = 'l', physical = true, impact: impactIn, grab = false, breaks = 0 } = {}) {
    lastHit = null;
    if (!target.alive || match.state !== 'running') return;
    // 回避中の、攻撃が当たらない時間
    const a = target.action;
    if (a?.kind === 'dodge') {
      const d = DODGE[target.weight];
      // 雷の衣（雷霆一閃の後）：稲妻の姿で回避している間は、ずっと当たらない
      if ((a.t >= d.invuln[0] && a.t <= d.invuln[1]) || target.aura?.kind === 'thunder') {
        // ジャスト回避（2026-12-28 の 2 回目。利用者の指示）：回避を始めてすぐ（JUST.dodge 秒まで）に攻撃が来た英雄は、攻めた相手を JUST.slowTime 秒スローにする（1 回の回避で 1 度）
        if (!target.creature && attacker && attacker !== target && attacker.alive && a.t <= JUST.dodge && !a.just) {
          a.just = true;
          attacker.slowed = JUST.slowTime;
          emit('justDodge', { fighter: target, by: attacker });
        }
        emit('dodged', { attacker, target });
        return;
      }
    }
    if (target.invuln > 0) return;   // 蘇ったばかり（蘇生の奇跡）・必殺技の間：傷を受けない
    if (target.submerged) return;    // 潜潮・深淵潜で水に沈んでいる（game/hero-arts.js）：当たらない
    if (target.windForm) return;     // 影矢・影連矢で風になって移っている（game/hero-arts.js）：当たらない
    if (target.aloft && kind === 'melee' && attacker !== target) return;   // 風翔・凌雲で高く舞っている：近接は届かない（矢・奇跡は当たる）
    // 水鏡・天水鏡（2026-12-29。game/hero-arts.js）：開いている間に来た攻撃は、はね返す（近接は攻めた人がよろめく）。燃えている傷は通る
    if (kind !== 'burn' && attacker !== target) {
      const how = heroArts.reflects(target, fromX ?? attacker?.x ?? target.x, fromZ ?? attacker?.z ?? target.z);
      if (how) {
        heroArts.parry(target, kind === 'melee' ? attacker : null, how, !!attacker && armorOf(attacker) === 'super');
        lastHit = { amount: 0, guarded: true, just: true, mirror: how };
        return;
      }
    }
    let amount = (raw * (attacker ? attacker.stats.attack : 1) * target.armor) / target.stats.defense;
    if (attacker?.keenEye > 0 && attacker !== target) amount *= attacker.keenMul || 1.2;   // 天眼（天翔弓聖の特式）：見えた敵の弱い所を突く
    if (firm(target)) amount *= 1 - target.aura.cut;   // 水の衣（大海嘯の後）・岩の鎧（千岩槍獄の後）：受ける傷が半分
    // 叢鬼（2026-12-06）：地中にいる間と、飛び出す瞬間（emerge.cutTime 秒まで）は傷が減る（利用者の指示「その瞬間 50% カット」）
    const BU = target.creature ? CREATURES[target.creature]?.burrow : null;
    if (BU && (target.under || (a?.kind === 'emerge' && a.t <= BU.emerge.cutTime))) amount *= 1 - BU.emerge.cut;
    // 淨炎（奇跡）：鎚矛が炎をまとっている間の近接の当たりは、炎の傷を足す（あとで elementHit。楯でも半分通る）
    const flaming = physical && kind === 'melee' && attacker?.flame > 0;
    // 光壁（奇跡）：攻めた所と受ける人の間に光の壁があれば、壁が受け止める（壁を張った人の攻撃は通る。必殺技の衝撃波は通る）
    if (kind !== 'ult' && kind !== 'pillar' && attacker && attacker !== target) {   // 必殺技の衝撃波と天光柱（空から）は壁を越える
      const w = wallBetween(fromX, fromZ, target.x, target.z, yOf(target) + 1.1, attacker);
      if (w) { hitWall(w, amount, attacker, fromX, fromZ, target); return; }
    }
    let guarded = false;
    // 楯を通る割合：pierce は武器の「防禦の上から響く」分、skillPierce は楯の上からでも通ると決めた物の分（貫く矢 through）
    const skillPierce = through || (physical && kind === 'melee' && attacker?.aura?.kind === 'fire') ? 1 : 0;   // 紅蓮の衣（紅蓮崩天の後）の近接も、楯の上から通る
    const crush = physical && kind === 'melee' && attacker?.aura?.kind === 'rock';   // 楯の上からでも重い一撃でよろめかせる（岩の鎧＝千岩槍獄の後の槍）
    // ひるむか（2026-12-05。利用者の指示）：スーパーアーマー（必殺技の間・水の衣・岩の鎧・クリーチャーの狂信・致命攻撃をしている・されている間）は
    // どんな衝撃でもひるまない。ヘビーアーマーは衝撃が ARMOR.heavy より弱ければひるまない（data.js の ARMOR）
    const impact0 = impactOf(raw, power, impactIn);
    const steady = armorOf(target) === 'super' || (armorOf(target) === 'heavy' && impact0 < ARMOR.heavy);
    // 防御：前から来た物理の攻撃だけ。楯ごとに減らせる割合が違う（data.js の SHIELDS の cut：鳶形楯・大楯 100%・小楯 70%）。
    // 減らした分だけスタミナを使う。防禦の上から響く武器（pierce）は、その割合だけ通る。
    // ただし鳶形楯・大楯（100%）は、物理の攻撃を全部止める（鈍器の響く分も止める。利用者の指示 2026-11-13）。
    // 通るのは、楯の上から通ると決めた物だけ（貫く矢）
    const dx = fromX - target.x, dz = fromZ - target.z;
    const impact = amount;   // 受けた一撃の強さ（防禦の受けの動きを、強さで使い分ける）
    // 構えている：防禦の構えと、技の中の防禦（潮楯・光壁の間。game/hero-moves.js の moveGuard）
    const guardUp = (target.guarding || moveGuard(target)) && target.stamina > 0 && angleTo(target.yaw, dx, dz) <= COMBAT.guardArc / 2;
    // ジャストガード（2026-12-28 の 2 回目。利用者の指示）：防禦を構えてすぐ（JUST.guard 秒まで）に受けた一撃は、傷もスタミナも無し。
    // 近くで斬ってきた相手はよろめき、JUST.window 秒の間に出す次の技は強化版（game/hero-moves.js）
    if (guardUp && target.guarding && !grab && kind !== 'burn' && attacker && attacker !== target && clock - (target._guardAt ?? -9) <= JUST.guard && (physical || target.shield)) {
      target._justUntil = clock + JUST.window;
      if (kind === 'melee' && attacker.alive && Math.hypot(attacker.x - target.x, attacker.z - target.z) < 4 && armorOf(attacker) !== 'super') knock(attacker, target.x, target.z, 0.5, 0.5, 0.4);
      emit('justGuard', { fighter: target, by: attacker });
      emit('hit', { attacker, target, amount: 0, guarded: true, kind, power, just: true });
      lastHit = { amount: 0, guarded: true, just: true };
      return;
    }
    if (!physical && kind !== 'burn' && guardUp && !!target.shield) {
      // 物理でない攻撃（炎・雷・聖）：楯で前から受けても半分（ELEMENTS.guardPass）は通る（鳶形楯・大楯でも。利用者の指示 2026-11-18）
      const blocked = amount * (1 - ELEMENTS.guardPass);
      spendStamina(target, blocked * COMBAT.guardStaminaPerDamage);
      amount -= blocked;
      guarded = true;
    } else if (physical && !grab && guardUp) {
      // grab：楯では受けられない（耕屍の拘束攻撃。回避はできる）
      // 楯の無い英雄は武器で受ける（2026-12-28 の 2 回目。利用者が選んだ「全員が武器で防禦」）：3 割は通り、スタミナを多く使う（JUST.weaponCut・weaponStamina）
      const cut = target.shield ? (SHIELDS[target.shield]?.cut ?? COMBAT.guardReduceShield) : target.creature ? COMBAT.guardReduce : JUST.weaponCut;
      const full = !!target.shield && cut >= 1;
      const reduce = cut * (1 - (full ? skillPierce : pierce));
      const blocked = amount * reduce;
      const need = blocked * COMBAT.guardStaminaPerDamage * (target.shield || target.creature ? 1 : JUST.weaponStamina);
      guarded = true;
      // 木の楯（SHIELDS の wood。2026-12-12。今は木の楯が無いので仕組みだけ）：木の物を壊す技（breaks。叩斬など）を受けると、楯が割れて崩れる
      const splits = breaks > 0 && !!target.shield && !!SHIELDS[target.shield]?.wood;
      if ((need > target.stamina || splits) && !steady) {
        // 崩し（ガードブレイク。2026-12-05。利用者の指示）：受けきるスタミナが足りない。傷は受けず、楯を大きく弾かれて無防備になる（致命攻撃を受ける）
        spendStamina(target, target.stamina);
        guardBreak(target, attacker, fromX, fromZ);
        lastHit = { broke: true };
        return;
      }
      spendStamina(target, need);
      amount -= blocked;
    }
    target.stats.hp -= amount;
    target.hitFlash = 0.25;
    if (target.cover) cover?.exit(target);   // 攻撃を受けたら壁から離れる
    target.lastHitBy = attacker;
    // 受けた動き：被弾（軽い・重い）・よろめき・防禦の受け（game/reactions.js）。ひるむ時間もここで決まる。
    // 吹き飛ばされて倒れている間（lying）は、倒れたまま（起き上がってから、ふつうに受ける）
    if (!steady && !(target.lying > 0)) startReact(target, reactKind(target, { guarded, power, pierce, impact, crush }), fromX, fromZ);
    if (crush && guarded && !steady) { target.guarding = false; if (target.action?.kind === 'shield') target.action = null; }   // 岩の鎧の槍：楯ごとよろめく
    if (!guarded && !steady) {                   // まともに受けるとひるむ（振りかぶり・溜めも止まる）
      const ta = target.action;
      if (ta?.kind === 'drag' && !ta.hit) { if (ta.victim.action?.kind === 'dragged') ta.victim.action = null; target.action = null; }
      if (ta && ['hideIn', 'hideOut', 'search'].includes(ta.kind)) target.action = null;   // 隠れる・出る・探すのを取りやめる
      if (ta && ((ta.kind === 'attack' && !ta.hit) || (ta.kind === 'shield' && !ta.hit) || ta.kind === 'charge' || ta.kind === 'charge2' || ta.kind === 'leap' || (ta.kind === 'draw' && ta.kit))) target.action = null;
      // クリーチャーの攻撃（振りかぶりの間）と讀經（誦屍）：斬られると途切れる
      if (ta && ((ta.kind === 'claw' && !ta.hit) || ta.kind === 'chant')) { target.action = null; if (ta.kind === 'chant') emit('chantBroken', { fighter: target }); }
      if (ta?.kind === 'control' && !ta.fired) { target.action = null; emit('controlBroken', { fighter: target }); }
      if (ta?.kind === 'art') target.action = null;   // 英雄の特殊・特式（game/hero-arts.js）：鎧の無い技は斬られると途切れる（沈んだ体・浮いた体は tick が戻す）   // 操が効く前に斬られた：途切れる（待ち時間は始まらない）
      // 奇跡を唱えている途中（効き目が出る前）：途切れる（待ち時間は始まらない）
      if (ta?.kind === 'miracle' && !ta.done) { target.action = null; emit('miracleBroken', { fighter: target, id: ta.id }); }
      interruptTech(target);
    }
    emit('hit', { attacker, target, amount, guarded, kind, power });
    lastHit = { amount, guarded, steady };
    if (target.stats.hp <= 0) {
      // 倒れない人（教練の自分・訓練場の自分と相手）：体力を戻して「やられた」だけ知らせる（傷はもう hit で知らせた＝counted）
      if (target.deathless) { target.stats.hp = target.stats.maxHp; emit('spared', { attacker, target, how: kind, amount: 0, counted: true }); return; }
      if (revive(target, attacker)) return;
      target.stats.hp = 0;
      target.action = null;
      target.guarding = false;
      match.eliminate(target, attacker);
      return;
    }
    if (target.under) burrowOut(target, true);   // 叢鬼：地中で斬られた。驚いて飛び出す（飛び出す瞬間も傷が減る）
    // 光輪（天門開闢の後）：受けた傷の一部を、攻めた人へ光で返す（返した光は、また返さない）
    if (target.aura?.kind === 'holy' && attacker && attacker !== target && attacker.alive && kind !== 'reflect' && amount > 0) {
      const back = amount * ULT_SPECS.cleric.aura.reflect;
      burnHurt(attacker, back, target);
      emit('auraReflect', { fighter: target, target: attacker, amount: back });
    }
    // 紅蓮の衣（紅蓮崩天の後）：近接の一撃ごとに、当てた相手のまわりで炎が爆ぜる
    if (physical && kind === 'melee' && attacker?.aura?.kind === 'fire') fireBurst(attacker, target);
    // 淨炎：物理の当たりのあとに、炎の傷（武器の MIRACLES.flame.fire 倍）・少し燃やす・火炎を溜める（物理を楯で全部止めても、炎は半分通る）
    if (flaming) elementHit(target, attacker, 'fire', raw * MIRACLES.flame.fire, MIRACLES.flame.buildup, { fromX, fromZ, kind: 'flame' });
  }

  /**
   * 纏（属性強化の 1 段目。2026-11-27）：武器（近接・矢）が当たるたびに、纏った属性の傷（武器の ENCHANT.damage 倍。物理ではない＝楯でも半分）と、
   * その属性の状態異常の溜まり ENCHANT.buildup。by.enchant が属性の名前
   */
  function enchantHit(t, by, base, fromX, fromZ) {
    const el = by?.enchant;
    if (!el || !t.alive || t === by) return;
    if (elementHit(t, by, el, base * ENCHANT.damage, ENCHANT.buildup, { fromX, fromZ, kind: 'enchant' })) emit('enchantHit', { fighter: by, target: t, el });
  }
  /** 水の衣・岩の鎧（必殺技の後）：受ける傷が減り、ひるまず、吹き飛ばされない */
  function firm(t) { const k = t.aura?.kind; return k === 'water' || k === 'rock'; }
  /**
   * 鎧の強さ（2026-12-05。利用者の指示。data.js の ARMOR）：'super'（どんな衝撃でもひるまない）・'heavy'（弱い衝撃ではひるまない）・null（ふつう）。
   * スーパーアーマー：必殺技の間・水の衣・岩の鎧・クリーチャーの狂信（前の「ひるまない」）と、致命攻撃をしている・されている間・
   *   クリーチャーの技に armor 'super' が書いてある間（處刑人の轟回。2026-12-12）。
   * ヘビーアーマー：その人の toughness が 'heavy'（英雄・クリーチャーの数で決める。今はまだ誰もいない）か、f.heavyArmor 秒の間
   */
  function armorOf(t) {
    const k = t.action?.kind;
    if (k === 'ult' || k === 'critical' || k === 'critted' || k === 'ride' || firm(t) || t.zeal > 0 || t.toughness === 'super') return 'super';   // ride：鎖童が肩に乗っている間
    if (k === 'claw' && t.action.move?.armor === 'super') return 'super';
    if (k === 'art' && ARTS[t.action.art]?.armor) return ARTS[t.action.art].armor;   // 英雄の特殊・特式（game/kits.js の ARTS）
    if (k === 'charge' && t.action.kit) return 'heavy';   // 英雄の強の溜め（2026-12-28 の 2 回目）：溜めている間は、弱い一撃ではひるまない
    if (t.toughness === 'heavy' || t.heavyArmor > 0) return 'heavy';
    return null;
  }
  /** 一撃の衝撃：書いてあればその数。無ければ傷の元の大きさ（重い攻撃は ARMOR.hImpact 倍） */
  const impactOf = (raw, power, given) => given ?? raw * (power === 'h' ? ARMOR.hImpact : 1);
  /**
   * 崩し（ガードブレイク）：楯を大きく弾かれ（guard_break の動き）、GUARD_BREAK.time 秒の間、無防備（helpless）になる。
   * その間に攻擊ボタンを押した相手は致命攻撃を入れられる（game/critical.js）
   */
  function guardBreak(t, by, fromX, fromZ) {
    t.guarding = false;
    if (t.action && !LOCKED.has(t.action.kind)) t.action = null;
    interruptTech(t);
    startReact(t, 'guard_break', fromX ?? t.x, fromZ ?? t.z);
    t.helpless = Math.max(t.helpless || 0, GUARD_BREAK.time);
    t.stun = Math.max(t.stun, GUARD_BREAK.time);
    t.guardBroken = GUARD_BREAK.time;
    t.lastHitBy = by;
    emit('guardBreak', { fighter: t, by });
  }
  /** 紅蓮の衣：当てた相手のまわりで炎が爆ぜる（炎の傷・火炎を溜める。本人には効かない） */
  function fireBurst(f, at) {
    const A = ULT_SPECS.blunt.aura, ay = yOf(at);
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden || t.invuln > 0) continue;
      if (Math.hypot(t.x - at.x, t.z - at.z) > A.radius || Math.abs(yOf(t) - ay) > 2) continue;
      elementHit(t, f, 'fire', A.damage, A.buildup, { fromX: f.x, fromZ: f.z, kind: 'flame' });
    }
    emit('auraBurst', { fighter: f, x: at.x, y: ay + 1, z: at.z, radius: A.radius });
  }
  /** 打ち上げる（見た目だけ。体の高さ f.lift を time 秒の間、山なりに h m まで上げる。当たり判定は地面のまま） */
  function launch(t, h, time = 0.8) {
    if (!t.alive || t.invuln > 0) return;
    if (t.launch && t.launch.h >= h && t.launch.t < t.launch.time * 0.5) return;   // もっと高く上がっている途中
    t.launch = { t: 0, time, h };
  }
  /** 閉じ込める（千岩槍獄の岩の槍）：secs 秒動けず、何もできない（していたことも止まる） */
  function pin(t, by, secs) {
    if (!t.alive || t.invuln > 0) return;
    const ta = t.action;
    if (ta && !LOCKED.has(ta.kind)) { if (ta.kind === 'miracle' && !ta.done) emit('miracleBroken', { fighter: t, id: ta.id }); t.action = null; }
    if (t.cover) cover?.exit(t);
    t.guarding = false;
    interruptTech(t);
    t.stun = Math.max(t.stun, secs);
    t.pinned = Math.max(t.pinned || 0, secs);
    emit('pinned', { fighter: t, by, time: secs });
  }

  // ---- 属性（炎・雷）と状態異常（火炎・雷痺）。利用者の指示 2026-11-18（data.js の ELEMENTS） ----
  const EF = ELEMENTS.fire, ET = ELEMENTS.thunder, EW = ELEMENTS.water, EE = ELEMENTS.earth, EWi = ELEMENTS.wind, EH = ELEMENTS.holy;
  const AIL_KEYS = ['fire', 'thunder', 'water', 'earth', 'wind', 'holy', 'bleed', 'curse'];   // bleed：出血（耕屍の鍬）・curse：呪い（誦屍の呪詛）。どちらも属性ではない
  /** t が楯を前（fromX, fromZ の方）へ構えているか */
  const guardsFront = (t, fromX, fromZ) => t.guarding && !!t.shield && t.stamina > 0 && angleTo(t.yaw, fromX - t.x, fromZ - t.z) <= COMBAT.guardArc / 2;
  /**
   * 属性の攻撃を当てる：傷（物理でない。楯では半分）・炎は少し燃やす／雷は少ししびれる・状態異常を溜める（楯で受けたら溜まりも半分）。当たったら true
   */
  function elementHit(t, by, el, raw, buildup, { fromX, fromZ, kind, power = 'l' }) {
    if (!t.alive) return false;
    const guarded = guardsFront(t, fromX, fromZ), before = t.stats.hp;
    // 感電（組み合わせ）：濡れている相手には、雷の傷と溜まりが EW.shock 倍
    const k = el === 'thunder' && t.wet > 0 ? EW.shock : 1;
    if (k > 1) emit('combo', { fighter: t, by, combo: 'shock' });
    damage(t, raw * k, by, { fromX, fromZ, kind, power, physical: false });
    if (!t.alive || t.stats.hp >= before) return false;   // 光壁に止められた・避けられた・傷を受けない・蘇った
    if (el === 'fire') slip(t, by);
    else if (el === 'thunder') jolt(t, by, guarded);
    else if (el === 'wind') fan(t, by);   // 煽火（組み合わせ）：燃えている相手に風が当たると、まわりへ燃え広がる
    afflict(t, el, buildup * k * (guarded ? ELEMENTS.guardPass : 1), by);
    return true;
  }
  /** 煽火（組み合わせ）：燃えている・火炎の相手に風が当たると、まわり EWi.fan.radius m の敵にも炎が溜まって燃える（風を当てた人には効かない） */
  function fan(t, by) {
    if (!t.burn && !t.blaze) return;
    const F = EWi.fan, ty = yOf(t);
    let n = 0;
    for (const o of fighters) {
      if (o === t || o === by || !o.alive || o.hidden || o.invuln > 0) continue;
      if (Math.hypot(o.x - t.x, o.z - t.z) > F.radius || Math.abs(yOf(o) - ty) > 2) continue;
      slip(o, by);
      afflict(o, 'fire', F.buildup, by);
      n++;
    }
    emit('combo', { fighter: t, by, combo: 'fan', spread: n });
  }
  /** 炎：少し燃える（燃えている間にまた当たると、燃える時間が戻る。火炎の間は火炎のほうが強いので足さない） */
  function slip(t, by) {
    if (t.blaze || t.waterDepth > 0.1 || t.wet > 0) return;   // 濡れている間は燃え始めない（消火）
    const lit = !t.burn;
    t.burn = { left: Math.max(t.burn?.left || 0, EF.slip), dps: EF.slipDps, by };
    if (lit) emit('ignite', { fighter: t, by });
  }
  /** 雷：少ししびれる（動けない。振り・唱えるのも止まる。楯で受けたらしびれない）。secs：しびれる秒（雷籠などは長い。2026-12-29 の 6 回目） */
  function jolt(t, by, guarded, secs = ET.jolt) {
    if (!t.alive || guarded || t.paralyzed > 0 || firm(t)) return;   // 水の衣・岩の鎧はひるまない
    const ta = t.action;
    if (ta && !LOCKED.has(ta.kind) && ta.kind !== 'dodge') { if (ta.kind === 'miracle' && !ta.done) emit('miracleBroken', { fighter: t, id: ta.id }); t.action = null; }
    t.guarding = false;
    interruptTech(t);
    t.stun = Math.max(t.stun, secs);
    t.shock = Math.max(t.shock || 0, secs);
    emit('shocked', { fighter: t, time: secs, by });
  }
  /** 状態異常を溜める（0〜100%）。100% で発動する */
  function afflict(t, el, amount, by) {
    if (!t.alive || !(amount > 0) || t.invuln > 0 || !ELEMENTS[el]) return;   // 必殺技の間・蘇ったばかりは溜まらない
    if (el === 'curse' && (t.creature || t.enchant === 'holy')) return;   // 呪い：英雄だけに溜まる。光の纏の間は溜まらない（updateAilments が消す）
    const st = ailOf(t);
    // 発動している間は溜めない
    if ((el === 'fire' && t.blaze) || (el === 'thunder' && t.paralyzed > 0) || (el === 'water' && t.wet > 0) || (el === 'earth' && t.heavy > 0)
      || (el === 'wind' && t.broken > 0) || (el === 'holy' && t.blind > 0)) return;
    if (el === 'wind' && t.heavy > 0) return;            // 不動（組み合わせ）：重い間は崩れない
    if (el === 'fire' && t.wet > 0) amount *= EW.fireCut;   // 消火：濡れている間は炎が溜まりにくい
    if (el === 'earth' && t.wet > 0) amount *= EW.mud;      // 泥濘：濡れている相手には地がよく溜まる
    st[el] = Math.min(100, st[el] + amount);
    st[`${el}T`] = 0;
    emit('buildup', { fighter: t, el, value: st[el], by });
    if (st[el] < 100) return;
    st[el] = 0;
    if (el === 'fire') startBlaze(t, by);
    else if (el === 'thunder') startParalysis(t, by);
    else if (el === 'water') startWet(t, by);
    else if (el === 'earth') startHeavy(t, by);
    else if (el === 'wind') startBroken(t, by);
    else if (el === 'holy') startDazzle(t, by);
    else if (el === 'bleed') bleedBurst(t, by);
    else if (el === 'curse') curseDeath(t, by);
  }
  /**
   * 呪い（誦屍の呪詛。2026-12-05。利用者の指示「呪いは100%に達すると即死する状態異常」「100%に達したら、体から闇の輝石が突き出てきて即死するように」）：
   * 体から闇の輝石が突き出て（'cursed' の知らせ。render/curse-fx.js）、即死する（蘇生の加護があれば蘇る。教練の自分は倒れない）
   */
  function curseDeath(t, by) {
    emit('cursed', { fighter: t, by, x: t.x, y: yOf(t), z: t.z, yaw: t.yaw });
    lethal(t, by && by !== t ? by : null, 'curse');
  }
  /** 呪いを消す（治癒の奇跡・光の纏）。消したら true */
  function cleanseCurse(t, how) {
    if (!(t.ail?.curse > 0)) return false;
    t.ail.curse = 0;
    emit('curseCleansed', { fighter: t, how });
    return true;
  }
  /**
   * 出血（耕屍の鍬。2026-12-05。利用者の指示）：100% で体力の上限の ELEMENTS.bleed.burst の割合の傷（楯・鎧・防禦力では減らない）。
   * 地面に血の跡が残る（'bleed' の知らせ。render/blood.js）。倒しきれば倒れる（教練の自分は倒れない）
   */
  function bleedBurst(t, by) {
    const n = t.stats.maxHp * ELEMENTS.bleed.burst;
    emit('bleed', { fighter: t, by, x: t.x, y: yOf(t), z: t.z, yaw: t.yaw });
    if (t.stats.hp <= n + 0.01) { lethal(t, by && by !== t ? by : null, 'bleed'); return; }
    t.stats.hp -= n;
    t.hitFlash = 0.25;
    t.lastHitBy = by;
    emit('hit', { attacker: by, target: t, amount: n, guarded: false, kind: 'bleed' });
  }
  /** 溜まりの入れ物（6 属性。fireT などは、最後に溜まってからの秒） */
  function ailOf(t) {
    const st = (t.ail ||= {});
    for (const k of AIL_KEYS) { st[k] ??= 0; st[`${k}T`] ??= 0; }
    return st;
  }
  /** 濡：wet 秒、遅くなりスタミナの戻りが鈍る。燃えている・火炎は消え、溜まった炎も消える（消火） */
  function startWet(t, by) {
    t.wet = EW.wet;
    if (t.burn) { t.burn = null; emit('extinguish', { fighter: t }); }
    if (t.blaze) endBlaze(t, 'water');
    if (t.ail) t.ail.fire = 0;
    emit('ailment', { fighter: t, by, el: 'water', time: EW.wet });
  }
  /** 重：転ぶ（倒れて起き上がる）。heavy 秒、回避が短く・走れない */
  function startHeavy(t, by) {
    t.heavy = EE.heavy;
    const ta = t.action;
    if (!ta || !LOCKED.has(ta.kind)) {
      if (ta?.kind === 'miracle' && !ta.done) emit('miracleBroken', { fighter: t, id: ta.id });
      if (t.cover) cover?.exit(t);
      t.guarding = false;
      interruptTech(t);
      t.action = { kind: 'getup', t: 0, time: EE.fall, fell: true };   // 倒れた姿から起き上がる（致命攻撃・背刺で生き残った時と同じ動き）
      t.stun = Math.max(t.stun, EE.fall);
    }
    emit('ailment', { fighter: t, by, el: 'earth', time: EE.heavy });
  }
  /** 崩：吹き飛ばされ、stagger 秒よろめく（その間は防禦できない） */
  function startBroken(t, by) {
    t.broken = EWi.stagger;
    const fx = by ? by.x : t.x - Math.sin((t.yaw * Math.PI) / 180), fz = by ? by.z : t.z - Math.cos((t.yaw * Math.PI) / 180);
    // 同じ瞬間にもう吹き飛ばされている（嵐の大矢は矢の道から横へ）なら、その向きのまま。よろめく長さだけ延ばす
    if (t.react && t.react.push > 0 && t.react.t < 0.05) t.stun = Math.max(t.stun, EWi.stagger);
    else knock(t, fx, fz, EWi.push, EWi.stagger, 0.8);
    t.guarding = false;
    emit('ailment', { fighter: t, by, el: 'wind', time: EWi.stagger });
  }
  /** 眩：blind 秒、目がくらむ（天光柱の目くらましと同じ） */
  function startDazzle(t, by) {
    t.blind = Math.max(t.blind || 0, EH.blind);
    emit('blinded', { fighter: t, time: EH.blind, by });
    emit('ailment', { fighter: t, by, el: 'holy', time: EH.blind });
  }
  /** 火炎：強く燃え上がる。消せないまま時間が来ると焦げて倒れる */
  function startBlaze(t, by) {
    t.burn = null;
    t.blaze = { left: EF.blaze, by, dodges: 0, lastDodge: -99, spread: 0 };
    emit('blaze', { fighter: t, by });
  }
  function endBlaze(t, how) {
    if (!t.blaze) return;
    const by = t.blaze.by;
    t.blaze = null;
    emit('blazeEnd', { fighter: t, how, by });   // how：dodge（回避で消した）・water（水）・heal（治癒）・burnt（焦げて倒れた）・gone（倒れた）
  }
  /** 雷痺：しびれ続けて無防備（致命の一撃を受ける）。secs：しびれる秒（雷霆一閃は技が終わるまで続ける） */
  function startParalysis(t, by, secs = ET.paralysis) {
    const ta = t.action;
    if (ta && !LOCKED.has(ta.kind)) { if (ta.kind === 'miracle' && !ta.done) emit('miracleBroken', { fighter: t, id: ta.id }); t.action = null; }
    if (t.cover) cover?.exit(t);
    t.guarding = false;
    interruptTech(t);
    const fresh = !(t.paralyzed > 0);
    t.paralyzed = Math.max(t.paralyzed || 0, secs);
    t.helpless = Math.max(t.helpless || 0, secs);
    t.stun = Math.max(t.stun, secs);
    t.shock = Math.max(t.shock || 0, secs);
    if (fresh) emit('paralyzed', { fighter: t, by, time: secs });
  }
  /** 地面の火を起こす（火炎の人が草・木に触れた）。近くに同じ火があれば起こさない */
  function kindle(spot, y, owner) {
    for (const fi of fires) if (Math.hypot(fi.x - spot.x, fi.z - spot.z) < (spot.kind === 'tree' ? 0.6 : 0.9)) return;   // もう燃えている
    if (fires.length >= EF.ground.max) { const old = fires.shift(); emit('fireOut', { fire: old }); }
    const life = EF.ground.life[spot.kind];
    const fi = { kind: spot.kind, x: spot.x, z: spot.z, y, r: EF.ground.radius[spot.kind], left: life, life, owner, id: Math.random() };
    fires.push(fi);
    emit('fireSpread', { fire: fi });
  }
  /** 毎フレーム：溜まりが減る・燃える・火炎・雷痺・地面の火 */
  function updateAilments(f, dt) {
    const st = f.ail;
    if (st && st.curse > 0 && f.enchant === 'holy') cleanseCurse(f, 'holy');   // 光の纏：呪いが消える
    if (st) {
      for (const el of AIL_KEYS) {
        const E = ELEMENTS[el];
        st[`${el}T`] = (st[`${el}T`] || 0) + dt;
        if (st[el] > 0 && st[`${el}T`] > E.decayDelay) st[el] = Math.max(0, st[el] - E.decay * dt);
      }
    }
    // 濡・重・崩の残り（眩は f.blind。game/miracles.js が減らす）
    for (const [key, el] of [['wet', 'water'], ['heavy', 'earth'], ['broken', 'wind']]) {
      if (!(f[key] > 0)) continue;
      f[key] = Math.max(0, f[key] - dt);
      if (f[key] <= 0) emit('ailmentEnd', { fighter: f, el });
    }
    // 水に触れると、燃えているのも火炎も消える
    if (f.waterDepth > 0.1) {
      if (f.burn) { f.burn = null; emit('extinguish', { fighter: f }); }
      if (f.blaze) endBlaze(f, 'water');
      if (st) st.fire = 0;
    }
    if (f.paralyzed > 0) {
      f.paralyzed = Math.max(0, f.paralyzed - dt);
      if (f.paralyzed <= 0) emit('paralysisEnd', { fighter: f });
    }
    const B = f.blaze;
    if (!B) return;
    B.left -= dt;
    burnHurt(f, EF.blazeDps * dt, B.by);
    if (!f.alive) return;
    // 草・木に触れると火が移る（燃やした本人には、その火は効かない）
    B.spread -= dt;
    if (B.spread <= 0 && flammable) {
      B.spread = EF.ground.every;
      const spot = flammable(f.x, f.z);
      if (spot) kindle(spot, yOf(f), B.by);
    }
    if (B.left <= 0) {
      // 消せなかった：焦げて倒れる（教練の自分は倒れない）
      const by = B.by;
      endBlaze(f, 'burnt');
      lethal(f, by && by !== f ? by : null, 'charred');
    }
  }
  /** 地面の火：触れた人を燃やし、火炎を溜める（燃やした本人には効かない）。時間が来たら消える */
  function updateFires(dt) {
    for (let i = fires.length - 1; i >= 0; i--) {
      const fi = fires[i];
      fi.left -= dt;
      if (fi.left <= 0) { fires.splice(i, 1); emit('fireOut', { fire: fi }); }
    }
    if (!fires.length) return;
    // 火に触れている人：重なった火に触れていても、1 つ分だけ燃える
    for (const t of fighters) {
      if (!t.alive || t.hidden || t.blaze) continue;
      // 紅炬（2026-12-14）が点けた火は、仲間のクリーチャーを燃やさない（kin）
      const fi = fires.find((q) => q.owner !== t && !kin(q.owner, t) && Math.hypot(t.x - q.x, t.z - q.z) <= q.r + hitRadius(t) && Math.abs(yOf(t) - q.y) <= 2.5);
      if (!fi) continue;
      burnHurt(t, EF.ground.dps * dt, fi.owner);
      if (!t.alive) continue;
      slip(t, fi.owner);
      afflict(t, 'fire', EF.ground.buildup * dt, fi.owner);
    }
  }

  /**
   * 必殺技を始める（利用者の指示 2026-11-25。game/ultimate.js）：していたこと（攻撃・溜め・弓など）は取りやめ、必殺技の動きに入る。
   * 必殺技の間は無敵（f.invuln。終わった後も ULTIMATE.guardAfter 秒）。見た目と音は 'ult' の知らせで出す（自分なら寄るカメラと名前）
   */
  function startUlt(f) {
    const U = ultOf(f), B = ULT_BURST, hero = moves.has(f), S = ULT_SPECS[f.char];
    spendUlt(f);
    if (f.cover) cover?.exit(f);
    f.guarding = false;
    interruptTech(f);
    f.ultInfo = U;
    const time = hero ? moves.time(f) : B.time;
    f.action = { kind: 'ult', t: 0, fired: false, hero };
    f.invuln = Math.max(f.invuln || 0, time + ULTIMATE.guardAfter);
    f._press = { at: clock, follow: false, used: true };   // この押下で通常攻撃を出さない
    f._queued = false;
    if (hero) moves.start(f, f.action);
    // at：力が放たれる時刻（溜めの音・寄るカメラの切り替え）。英雄ごとの技は ULT_SPECS
    const at = hero ? (S.at ?? S.release ?? S.flash?.at ?? B.at) : B.at;
    emit('ult', { fighter: f, ult: U, time, at, hero, spec: hero ? S : null });
  }

  /**
   * 仮の必殺技（1 回目。どの英雄も同じ）：属性の衝撃波。周りの人に傷（物理ではない：楯で受けても半分は通る）を与え、
   * 外へ吹き飛ばす（近いほど強く遠く）。光・衝撃波・粒と音は 'ultBurst' の知らせで出す。2 回目で英雄ごとの技に替える
   */
  function ultBurst(f) {
    const fy = yOf(f), B = ULT_BURST, U = ultOf(f);
    let hits = 0;
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden) continue;
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
      if (d > B.radius || Math.abs(yOf(t) - fy) > 4) continue;
      if (t.invuln > 0) continue;   // 相手も必殺技の最中（無敵）・蘇ったばかり
      const k = 1 - d / B.radius;
      if (t.cover) cover?.exit(t);
      damage(t, B.damage * (B.minK + (1 - B.minK) * k), f, { fromX: f.x, fromZ: f.z, kind: 'ult', power: 'h', physical: false });
      if (!t.alive) continue;
      hits++;
      knock(t, f.x, f.z, B.pushMin + (B.push - B.pushMin) * k, B.stun * (0.6 + 0.4 * k), 0.9 + 0.4 * k);   // 吹き飛ぶ
    }
    emit('ultBurst', { fighter: f, ult: U, x: f.x, y: fy, z: f.z, radius: B.radius, hits });
  }

  /**
   * 楯の技が当たる（楯擊・楯押）：前の、間合いと角度に入っている相手に。
   *   楯擊は少し傷を与えて重い被弾でひるませる（防禦されれば強い受け）。楯押は傷は無く、防禦の上からでも押し返してよろめかせる
   */
  function shieldStrike(f, S) {
    const fy = yOf(f);
    let hits = 0;
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden || LOCKED.has(t.action?.kind)) continue;
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
      if (d > S.reach + hitRadius(t) || Math.abs(yOf(t) - fy) > 1.6) continue;
      if (d > 0.6 && angleTo(f.yaw, dx, dz) > S.arc / 2) continue;
      hits++;
      if (S.push) shieldPush(t, f, S);
      else damage(t, S.damage, f, { fromX: f.x, fromZ: f.z, power: S.power || 'l', kind: 'shield' });
    }
    emit('shieldStrike', { fighter: f, skill: S, hits });
  }
  /** 楯押：押し返して体勢を崩す（よろめく）。していたことは取りやめになる。回避の、攻撃が当たらない間だけは押されない */
  function shieldPush(t, f, S) {
    if (match.state !== 'running') return;
    const a = t.action;
    if (a?.kind === 'dodge') {
      const d = DODGE[t.weight];
      if (a.t >= d.invuln[0] && a.t <= d.invuln[1]) { emit('dodged', { attacker: f, target: t }); return; }
    }
    if (t.invuln > 0) return;   // 必殺技の間・蘇ったばかり：押されない
    if (armorOf(t) === 'super') { t.lastHitBy = f; emit('shieldPushed', { attacker: f, target: t }); return; }   // スーパーアーマー（水の衣・岩の鎧・致命攻撃の間など）：崩れない
    if (t.cover) cover?.exit(t);
    t.guarding = false;
    if (a && ['attack', 'charge', 'charge2', 'shield', 'draw', 'release', 'hideIn', 'hideOut', 'search'].includes(a.kind)) t.action = null;
    interruptTech(t);
    startReact(t, 'stagger', f.x, f.z);
    t.react.push = S.push;          // よろめきの動きより遠くへ押し返す（見た目は render/character-view.js が合わせる）
    t.react.time = S.pushTime;
    t.lastHitBy = f;
    emit('shieldPushed', { attacker: f, target: t });
  }

  /** 倒す（致命の一撃・背刺で倒しきった・火炎で焦げた など） */
  function lethal(target, attacker, how) {
    if (!target.alive || match.state !== 'running') return;
    // 教練の自分（deathless）：倒れない。体力を戻し、「やられた」ことだけ知らせる（教練でやり直せるように）
    if (target.deathless) {
      const amount = target.stats.hp;   // 倒れるはずだった一撃の傷（訓練場の連鎖が数える）
      target.stats.hp = target.stats.maxHp;
      target.hitFlash = 0.25;
      emit('spared', { attacker, target, how, amount });
      return;
    }
    if (target.invuln > 0 && !(target.action?.kind === 'critted' && target.action.by === attacker)) return;   // 致命攻撃の間の無敵は、入れている本人の一撃だけ通る
    const amount = target.stats.hp;
    if (revive(target, attacker, how)) return;   // 蘇生の加護があれば、一度だけ蘇る
    if (target.blaze) endBlaze(target, 'gone');
    target.stats.hp = 0;
    target.hitFlash = 0.25;
    target.action = null; target.helpless = 0;
    emit('hit', { attacker, target, amount, guarded: false, kind: how });
    emit('lethal', { attacker, target, how });
    match.eliminate(target, attacker);
  }
  /**
   * 蘇生の加護（奇跡）があれば、倒れずに光の中から蘇る（体力 MIRACLES.revive.hp の割合。蘇る動きの間とその後しばらく、傷を受けない）。
   * 蘇ったら true。教練の自分（deathless）は使わない（教練では倒れない）
   */
  function revive(t, by, how = 'hit') {
    if (!(t.blessing > 0) || t.deathless) return false;
    const R = MIRACLES.revive;
    t.blessing = 0;
    if (t.miracle) t.miracle.cool.revive = R.cd;
    t.stats.hp = Math.max(1, Math.round(t.stats.maxHp * R.hp));
    t.burn = null;
    if (t.blaze) endBlaze(t, 'heal');
    t.paralyzed = 0;
    if (t.ail) for (const k of AIL_KEYS) t.ail[k] = 0;
    t.wet = 0; t.heavy = 0; t.broken = 0;
    t.invuln = REVIVE_TIME + R.invuln;
    t.helpless = 0; t.stun = 0; t.guarding = false;
    if (t.react) t.react.time = 0;
    if (t.hidden) hiding?.exit(t);
    if (t.cover) cover?.exit(t);
    resetStance(t);
    t.action = { kind: 'revive', t: 0 };
    interruptTech(t);
    emit('revived', { fighter: t, by, how });
    return true;
  }

  /** 燃えている傷（淨炎）。体力が尽きれば倒れる（蘇生の加護があれば蘇る） */
  function burnHurt(t, n, byWho = undefined) {
    if (!t.alive || t.invuln > 0 || match.state !== 'running') return;
    t.stats.hp -= n;
    if (t.stats.hp > 0) return;
    const by = byWho !== undefined ? byWho : t.burn?.by || null;
    if (t.deathless) { t.stats.hp = t.stats.maxHp; emit('spared', { attacker: by, target: t, how: 'burn', amount: 0, counted: true }); return; }
    if (t.blaze) endBlaze(t, 'gone');
    if (revive(t, by, 'burn')) return;
    t.stats.hp = 0;
    t.action = null; t.guarding = false;
    emit('hit', { attacker: by, target: t, amount: n, guarded: false, kind: 'burn' });
    match.eliminate(t, by && by !== t ? by : null);
  }

  /**
   * 落ちた時の傷（2026-12-19。利用者の指示。数は data.js の FALL.hurt）。毎フレーム、試合の計算をする iPad で人ごとに呼ぶ。
   *   落ちている間（f.falling。プレイヤー・bot は game/fall.js、マルチの子は送られてくる印）は、いちばん高い足の高さを覚え、
   *   着いたら落ちた高さで傷を受ける。深い水に落ちたら受けない（天坑の池）。倒れたら、誰にも倒されていない（自滅）
   */
  function fallHurt(f) {
    if (f.falling) { const y = yOf(f); f._fallTop = f._fallTop == null ? y : Math.max(f._fallTop, y); return; }
    if (f._fallTop == null) return;
    const H = FALL.hurt, y = yOf(f), drop = f._fallTop - y;
    f._fallTop = null;
    if (!(drop > H.safe)) return;
    let k = Math.min(1, (drop - H.safe) / (H.deadly - H.safe));
    const w = waterAt?.(f.x, f.z);
    if (w && w.depth > 0 && w.surface > y - 0.4) k *= Math.max(0, 1 - w.depth / H.water);   // 水に落ちた：深いほど傷が減る
    if (k <= 0 || !f.alive || f.invuln > 0) return;
    const amount = f.stats.maxHp * k;
    emit('fallHurt', { fighter: f, amount, height: drop });
    f.hitFlash = 0.25;
    burnHurt(f, amount, null);
    if (!f.alive || f.lying > 0 || armorOf(f) === 'super') return;
    if (k > H.reel) {   // 強く打った：少し動けない（前から押されたように、少しだけ後ろへ）
      const fx = f.x - Math.sin(f.yaw * DEG), fz = f.z - Math.cos(f.yaw * DEG);
      startReact(f, k > H.stagger ? 'stagger' : 'hit_h', fx, fz);
    }
  }

  // ---- 光壁（奇跡）----
  /** (ax, az) → (bx, bz) の線が、光壁を横切るか（高さ y で）。横切る壁を返す（owner の壁は通す） */
  function wallBetween(ax, az, bx, bz, y, owner) {
    for (const w of walls) {
      if ((w.owner === owner && !w.solid) || w.left <= 0) continue;   // 光壁は張った人の攻撃を通す。岩壁（操）は誰の攻撃も止める
      if (y < w.y - 0.3 || y > w.y + w.height) continue;
      // 壁の線：真ん中 (w.x, w.z) から、壁の向き（右へ）に ±half
      const rx = Math.cos(w.yaw * DEG), rz = -Math.sin(w.yaw * DEG);
      const sx = bx - ax, sz = bz - az;
      const den = sx * rz - sz * rx;
      if (Math.abs(den) < 1e-6) continue;
      const qx = w.x - ax, qz = w.z - az;
      const u = (qx * rz - qz * rx) / den;            // 攻めの線の上の割合（0〜1）
      const v = (qx * sz - qz * sx) / den;            // 壁の上の位置（真ん中から m。右が正）
      if (u > 0 && u < 1 && Math.abs(v) <= w.half) return w;
    }
    return null;
  }
  /** 光壁が受け止める。受け止められる傷を超えたら砕ける */
  function hitWall(w, amount, attacker, fromX, fromZ, target = null) {
    w.guard -= amount;
    // 当たった所（壁の線の上で、攻めた所にいちばん近い点）
    const rx = Math.cos(w.yaw * DEG), rz = -Math.sin(w.yaw * DEG);
    const v = Math.max(-w.half, Math.min(w.half, (fromX - w.x) * rx + (fromZ - w.z) * rz));
    emit('wallHit', { wall: w, attacker, target, amount, x: w.x + rx * v, z: w.z + rz * v, y: w.y + 1.2 });
    if (w.guard <= 0) breakWall(w, true);
  }
  function breakWall(w, broke) {
    const i = walls.indexOf(w);
    if (i < 0) return;
    walls.splice(i, 1);
    w.left = 0;
    // 岩壁（操）：人を止める円と、目・カメラをさえぎる箱を外す
    if (w.obs) for (const o of w.obs) o.off = true;
    if (w.box) w.box.off = true;
    emit('wallEnd', { wall: w, broke });
  }

  /** 奇跡の効き目（唱える動きの at 秒に出る） */
  /**
   * 奇跡を唱えながら跳ぶ（MIRACLES の hop。聖火彈は後ろへ跳びながら放つ）：at の秒の間に見た目の高さ f.lift を h m まで上げ下げし
   * （頂は apex）、後ろへ back m 下がる（始めは速く、だんだん遅く）。途切れたら game/hero-moves.js の tick が高さを戻す
   */
  function miracleHop(f, a, H) {
    const [t0, t1] = H.at;
    if (a.t < t0) return;
    const u = Math.min(1, (a.t - t0) / Math.max(0.05, t1 - t0)), ap = H.apex ?? 0.5;
    const y = u < ap ? 1 - (1 - u / ap) ** 2 : 1 - ((u - ap) / (1 - ap)) ** 2;
    f.lift = u < 1 ? H.h * Math.max(0, y) : 0;
    f._hopLift = u < 1;
    a.moving = u < 1;
    const e = 1 - (1 - u) * (1 - u), k = (H.back || 0) * (e - (a.hopDone || 0));
    a.hopDone = e;
    if (k > 0) { const r = f.yaw * DEG; shove(f, Math.sin(r) * k, Math.cos(r) * k); }
  }

  function castMiracle(f, id) {
    const M = MIRACLES[id];
    startCool(f, id);
    if (id === 'heal') {
      const before = f.stats.hp;
      f.stats.hp = Math.min(f.stats.maxHp, f.stats.hp + f.stats.maxHp * M.amount);
      f.burn = null;
      if (f.blaze) endBlaze(f, 'heal');   // 治癒は火炎も消す（溜まった炎も消える）
      if (f.ail) f.ail.fire = 0;
      cleanseCurse(f, 'heal');   // 治癒は呪いも消す（2026-12-05）
      emit('miracle', { fighter: f, id, amount: f.stats.hp - before });
    } else if (id === 'revive') {
      f.blessing = M.life;
      emit('miracle', { fighter: f, id });
    } else if (id === 'flame') {
      f.flame = M.life;
      emit('miracle', { fighter: f, id });
    } else if (id === 'wall') {
      // 前の壁は消える（1 人 1 枚）
      for (const w of [...walls]) if (w.owner === f) breakWall(w, false);
      const rad = f.yaw * DEG, x = f.x - Math.sin(rad) * M.ahead, z = f.z - Math.cos(rad) * M.ahead;
      const w = { owner: f, x, z, y: floorAt(x, z, yOf(f)), yaw: f.yaw, half: M.width / 2, height: M.height, left: M.life, life: M.life,
        guard: M.guard, id: Math.random() };
      walls.push(w);
      emit('miracle', { fighter: f, id, wall: w });
      emit('wallUp', { wall: w });
    } else if (id === 'pillar') {
      // 天光柱：捕捉した敵のまわり（いなければ前の決まった所）に、光の柱を何本もばらばらに降らせる。1 本目は狙った敵の所
      // 人は捕捉した相手の所（2026-12-28。前は前 35° の一番近い敵）。bot は前と同じ
      const t = f.human ? lockShot(f, M.range) : aimTarget(f, M.range, 35), rad = f.yaw * DEG;
      const plan = { owner: f, target: t, cx: t ? t.x : f.x - Math.sin(rad) * M.center, cz: t ? t.z : f.z - Math.cos(rad) * M.center };
      for (let i = 0; i < M.count; i++) strikes.push({ owner: f, plan, at: (i / M.count) * M.dur + Math.random() * 0.12, t: 0, warned: false, first: i === 0, x: 0, y: 0, z: 0 });
      emit('miracle', { fighter: f, id, x: plan.cx, z: plan.cz, target: t });
    } else if (id === 'fireball' || id === 'thunder') {
      // 聖火彈・神罰雷：左手（護符）の前から放つ。神罰雷は見ている上下の向きも使う。聖火彈は前の敵を追う
      const rad = f.yaw * DEG, fx = -Math.sin(rad), fz = -Math.cos(rad), rx = Math.cos(rad), rz = -Math.sin(rad);
      const x = f.x + fx * 0.7 - rx * 0.25, y = yOf(f) + 1.45, z = f.z + fz * 0.7 - rz * 0.25;
      const pitch = Math.max(-25, Math.min(25, f.pitch || 0)) * DEG * (id === 'fireball' ? 0.4 : 1);
      let dx = fx * Math.cos(pitch), dy = Math.sin(pitch), dz = fz * Math.cos(pitch);
      // 捕捉している時（2026-12-28）：神罰雷は相手の胸（少し先）へまっすぐ。聖火彈はその相手を追う。捕捉していなければ見ている向きへまっすぐ
      const lockT = f.human ? lockShot(f, id === 'fireball' ? M.seek * 1.5 : M.range) : null;
      if (lockT && id === 'thunder') {
        const q = shotPoint(lockT, Math.hypot(lockT.x - x, lockT.z - z) / M.speed), ax = q.x - x, ay = q.y - y, az = q.z - z, al = Math.hypot(ax, ay, az) || 1;
        dx = ax / al; dy = ay / al; dz = az / al;
      }
      const sp = { kind: id, owner: f, x, y, z, vx: dx * M.speed, vy: dy * M.speed, vz: dz * M.speed, id: Math.random(),
        life: id === 'fireball' ? M.life : M.range / M.speed, target: id === 'fireball' ? (f.human ? lockT : aimTarget(f, M.seek, 50)) : null };   // bot の聖火彈は前と同じく前 50° の敵を追う
      spells.push(sp);
      emit('miracle', { fighter: f, id, spell: sp });
    }
  }

  // ---- 寄せ（2026-12-28。利用者の指示「ロックオンしていなくても、攻撃ボタンを押すだけで自動で近い敵に攻撃をするように」。数は data.js の ASSIST）----
  /**
   * 寄せる相手を選ぶ：捕捉している相手（f._lock）が届く所にいればその相手。いなければ、選ぶ遠さの中の見えている敵のうち、
   * スティックの向き（倒していなければ見ている向き）に近く、近い敵。後ろの敵は ASSIST.back m より近い時だけ。
   * スティックを倒している時は向きを重く見る（stickBias。近い敵でも、倒した向きから 30° ほどより外れていれば、倒した向きの敵を選ぶ）
   */
  function assistPick(f, A) {
    const fy = yOf(f), L = f._assist;
    if (L && L !== f && L.alive && !L.hidden && !L.submerged && Math.abs(yOf(L) - fy) < 1.6 && Math.hypot(L.x - f.x, L.z - f.z) - hitRadius(L) <= A.reach * ASSIST.lock) return L;
    const pref = f._aimYaw ?? f.yaw;
    let best = null, bs = Infinity;
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden || t.submerged || kin(f, t)) continue;   // submerged：潜潮で水に沈んでいる
      if (Math.abs(yOf(t) - fy) > 1.6) continue;
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz), edge = d - hitRadius(t);
      if (edge > A.reach || (t.under && d > 3)) continue;   // 地中の叢鬼は近くだけ
      const ang = d > 0.3 ? angleTo(pref, dx, dz) : 0;
      if (ang > ASSIST.side && edge > ASSIST.back) continue;
      if (sight && sight.blocked([f.x, fy + 1.4, f.z], [t.x, yOf(t) + 1.1, t.z], { solidsOnly: true })) continue;   // 壁・家具・木の幹・岩の向こうは選ばない
      const sc = d + (f._aimStick ? ASSIST.stickBias : ASSIST.bias) * (1 - Math.cos(ang * DEG));   // スティックを倒していれば、向きを重く見る
      if (sc < bs) { bs = sc; best = t; }
    }
    return best;
  }
  /** 寄せを始める（英雄の近接の攻撃の始め。連擊の段ごと）：相手・踏み込む長さ・向きを合わせる速さ・追う間を決める。相手がいなければ null */
  function assistBegin(f, a) {
    const A = !f.creature && ASSIST[f.char], w = WEAPONS[f.weapon];
    if (!A || w?.kind !== 'melee') return null;
    const T = a.tech, st = T ? null : attackStats(f.weapon, a.heavy);
    const hits = T ? T.hits : [st.windup], reach = T ? (Array.isArray(T.reach) ? T.reach[0] : T.reach) : st.reach;
    const t = assistPick(f, A);
    if (!t) return null;
    const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
    const stop = hitRadius(t) + Math.max(0.8, reach * ASSIST.gap);   // ここまで寄れば当たる（武器の間合いの 7 割）
    const first = hits[0], snap = Math.min(ASSIST.snap, first * 0.6);
    const turn = d > 0.25 ? Math.abs(wrap(Math.atan2(-dx, -dz) / DEG - f.yaw)) : 0;
    return {
      t, stop, moved: 0,
      L: T?.dash ? 0 : Math.max(0, Math.min(A.step, d - stop)),   // 疾驅攻撃は前へ滑るので、踏み込まない（向きだけ合わせる）
      moveEnd: first * 0.9, snap, rate: Math.max(360, turn / Math.max(0.05, snap)), track: A.track, until: hits[hits.length - 1],
    };
  }
  /** 寄せを進める（毎フレーム）：最初の snap 秒で相手へ向き、当たる瞬間までは track 度/秒で追う。踏み込みは最初の当たりの少し前まで（始めに速く） */
  function assistStep(f, a, dt) {
    if (a.assist === undefined) a.assist = assistBegin(f, a);
    const S = a.assist;
    if (!S || a.t > S.until + dt) return;
    const t = S.t;
    if (!t.alive || t.hidden) { S.L = S.moved; return; }
    const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
    if (d > 0.25) {
      const rem = wrap(Math.atan2(-dx, -dz) / DEG - f.yaw), rate = a.t <= S.snap + dt ? S.rate : S.track;
      f.yaw += Math.sign(rem) * Math.min(Math.abs(rem), rate * dt);
    }
    if (S.L > S.moved && a.t <= S.moveEnd + dt) {
      const u = Math.min(1, a.t / S.moveEnd), goal = S.L * (1 - (1 - u) * (1 - u));
      const k = Math.min(goal - S.moved, Math.max(0, d - S.stop));   // 相手の手前で止まる（行き過ぎない）
      S.moved = goal;
      if (k > 0 && d > 0.01) shove(f, (dx / d) * k, (dz / d) * k);
    }
  }

  /**
   * 狙う遠距離（弓・聖火彈・神罰雷・天光柱）の相手（2026-12-28。利用者が選んだ「捕捉していない時は、見ている向きへまっすぐ飛ぶだけ」）：
   * 捕捉している相手（f._lock）が range m 以内・体の前（左右 90° の中）にいればその相手。いなければ null（狙わない）
   */
  function lockShot(f, range) {
    const t = f._lock;
    if (!t || t === f || !t.alive || t.hidden) return null;
    const dx = t.x - f.x, dz = t.z - f.z;
    if (Math.hypot(dx, dz) > range || angleTo(f.yaw, dx, dz) > 90) return null;
    return t;
  }
  /** 狙う所：相手の胸（捕捉の照準と同じ高さ）。lead 秒先に居る所（走っている相手の少し先。速さは毎フレームの動いた分＝f._vx・_vz） */
  function shotPoint(t, lead = 0) {
    return { x: t.x + (t._vx || 0) * lead, y: yOf(t) + stanceShape(t).height * 0.6, z: t.z + (t._vz || 0) * lead };
  }

  /**
   * f が狙う相手：range m 以内・前から half 度の中の、一番近い人（隠れている人は狙わない）。いなければ null。
   * 2026-12-28 から bot だけが使う（人の聖火彈・天光柱は捕捉した相手＝lockShot）
   */
  function aimTarget(f, range, half) {
    let best = null, bd = range;
    const fy = yOf(f);
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden) continue;
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
      if (d < bd && Math.abs(yOf(t) - fy) < 5 && angleTo(f.yaw, dx, dz) <= half) { bd = d; best = t; }
    }
    return best;
  }

  /** 吹き飛ばす（聖火彈の爆発）：していたことを取りやめ、よろめいて外へ下がる。必殺技の間・蘇ったばかりの人は動かない */
  function blowAway(t, fromX, fromZ, push, stun) { knock(t, fromX, fromZ, push, stun, 0.9); }
  /** 吹き飛ばす（必殺技・聖火彈）：push m 外へ、time 秒かけて下がり、stun 秒ひるむ。水の衣・岩の鎧はひるまない（吹き飛ばない） */
  function knock(t, fromX, fromZ, push, stun, time = 0.9) {
    if (!t.alive || t.invuln > 0 || firm(t) || t.heavy > 0 || t.action?.kind === 'critted' || t.action?.kind === 'critical') return;   // 不動（組み合わせ）：重い間は吹き飛ばされない。致命攻撃の間も動かさない
    if (t.cover) cover?.exit(t);
    const ta = t.action;
    if (ta && !LOCKED.has(ta.kind)) t.action = null;
    t.guarding = false;
    interruptTech(t);
    startReact(t, 'stagger', fromX, fromZ);
    t.react.push = push;
    t.react.time = time;
    t.stun = Math.max(t.stun, stun);
  }

  /** 聖火彈の爆発：周りの人に傷（近いほど大きい。楯では防げない）、外へ吹き飛ばし、燃やす */
  function fireballBoom(sp) {
    const M = MIRACLES.fireball, owner = sp.owner;
    let hits = 0;
    for (const t of fighters) {
      if (t === owner || !t.alive || t.hidden) continue;
      const d = Math.hypot(t.x - sp.x, (yOf(t) + 1) - sp.y, t.z - sp.z);
      if (d > M.radius) continue;
      const k = 1 - d / M.radius;
      const guarded = guardsFront(t, sp.x, sp.z);
      if (!elementHit(t, owner, 'fire', M.damage * (M.minK + (1 - M.minK) * k), M.buildup * k, { fromX: sp.x, fromZ: sp.z, kind: 'fireball', power: 'h' })) continue;
      hits++;
      afflict(t, 'holy', holyMark(owner), owner);   // 聖化（祓魔僧の操）：攻める奇跡が当たると眩が溜まる
      if (!guarded && !(t.paralyzed > 0)) blowAway(t, sp.x, sp.z, M.pushMin + (M.push - M.pushMin) * k, 0.8 + 0.5 * k);   // 楯で受けたら吹き飛ばない
    }
    emit('fireballBoom', { x: sp.x, y: sp.y, z: sp.z, gy: floorAt(sp.x, sp.z, sp.y), owner, hits });
  }

  /** 飛ばす奇跡を 1 歩進める。続くなら true */
  function stepSpell(sp, dt) {
    const M = MIRACLES[sp.kind], owner = sp.owner;
    sp.life -= dt;
    if (sp.life <= 0) { if (sp.kind === 'fireball') fireballBoom(sp); else emit('thunderHit', { x: sp.x, y: sp.y, z: sp.z, spell: sp }); return false; }
    // 聖火彈：狙った相手の胸へ向けて、1 秒に turn 度まで曲がる
    const t = sp.target;
    if (sp.kind === 'fireball' && t?.alive && !t.hidden) {
      const tx = t.x - sp.x, ty = yOf(t) + 1.1 - sp.y, tz = t.z - sp.z, tl = Math.hypot(tx, ty, tz) || 1;
      const sl = Math.hypot(sp.vx, sp.vy, sp.vz) || 1;
      const ux = sp.vx / sl, uy = sp.vy / sl, uz = sp.vz / sl, wx = tx / tl, wy = ty / tl, wz = tz / tl;
      const ang = Math.acos(Math.max(-1, Math.min(1, ux * wx + uy * wy + uz * wz)));
      const k = ang > 1e-4 ? Math.min(1, (M.turn * DEG * dt) / ang) : 1;
      let nx = ux + (wx - ux) * k, ny = uy + (wy - uy) * k, nz = uz + (wz - uz) * k;
      const nl = Math.hypot(nx, ny, nz) || 1;
      sp.vx = (nx / nl) * M.speed; sp.vy = (ny / nl) * M.speed; sp.vz = (nz / nl) * M.speed;
    }
    const ox = sp.x, oy = sp.y, oz = sp.z;
    sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.z += sp.vz * dt;
    // 光壁に当たる：壁が受け止める（聖火彈はその場で爆発する）
    const w = walls.length ? wallBetween(ox, oz, sp.x, sp.z, sp.y, owner) : null;
    if (w) {
      hitWall(w, M.damage * (owner ? owner.stats.attack : 1), owner, ox, oz);
      sp.x = ox; sp.y = oy; sp.z = oz;
      if (sp.kind === 'fireball') fireballBoom(sp); else emit('thunderHit', { x: ox, y: oy, z: oz, spell: sp, wall: true });
      return false;
    }
    // 旋風（弓兵の操）・龍卷の竜巻（天翔弓聖の特式）：飛ぶ奇跡をそらす（横へ曲がり、もう追わない。旋風の人には当たらない）
    const tw = !sp.galeBy && heroArts.twisterAt(sp.x, sp.y, sp.z, owner);
    const gv = !sp.galeBy && (ctrl.galeAt(sp.x, sp.y, sp.z, owner) || tw?.owner);
    if (gv) {
      sp.galeBy = gv;
      sp.target = null;
      turnAside(sp, tw || gv);
      emit('galeDeflect', { fighter: gv, x: sp.x, y: sp.y, z: sp.z, spell: sp });
    }
    // 人に当たる：線分（前の位置 → 今の位置）と、体の円柱（聖火彈は少し太い）
    const R0 = sp.kind === 'fireball' ? 0.25 : 0.05;
    for (const v of fighters) {
      if (v === owner || v === sp.galeBy || !v.alive || v.hidden) continue;
      const g = yOf(v);
      if (sp.y < g - 0.2 || sp.y > g + stanceShape(v).height + 0.2) continue;
      const sx = sp.x - ox, sz = sp.z - oz, len2 = sx * sx + sz * sz || 1e-6;
      const kk = Math.max(0, Math.min(1, ((v.x - ox) * sx + (v.z - oz) * sz) / len2));
      if (Math.hypot(ox + sx * kk - v.x, oz + sz * kk - v.z) > hitRadius(v) + R0) continue;
      // 水鏡・天水鏡（2026-12-29）：飛ぶ奇跡は唱えた人へ返す
      const rf = heroArts.reflects(v, ox, oz);
      if (rf) { returnShot(sp, v, rf); return true; }
      // 水の衣（大海嘯の後）：飛ぶ奇跡（聖火彈・神罰雷）も弾く（水に呑まれて消える）
      if (v.aura?.kind === 'water') { emit('deflect', { target: v, x: sp.x, y: sp.y, z: sp.z, spell: sp }); return false; }
      if (sp.kind === 'fireball') { fireballBoom(sp); return false; }
      // 神罰雷：雷の傷・少ししびれる・雷痺を溜める（楯で前から受けると、傷も溜まりも半分で、しびれない）
      if (elementHit(v, owner, 'thunder', M.damage, M.buildup, { fromX: ox, fromZ: oz, kind: 'thunder', power: 'h' })) afflict(v, 'holy', holyMark(owner), owner);
      emit('thunderHit', { x: sp.x, y: sp.y, z: sp.z, spell: sp, target: v });
      return false;
    }
    // 木・岩・壁・地面に当たる
    const ground = floorAt(sp.x, sp.z, sp.y);
    // 地上の木・岩には、地上を飛ぶ物だけが当たる（地下の洞窟の中では、真上の木の幹に当たらない。2026-11-21）。
    //   高さの範囲を持つ物（家具・天渠の柱と欄干など）は、その高さを飛ぶ物だけ（world/obstacles.js の blocksShot。2026-12-19）
    const blocked = sp.y <= ground + (sp.kind === 'fireball' ? 0.3 : 0.05) || shotBlocked(sp.x, sp.z, 0.12, sp.y)
      || Math.hypot(sp.x, sp.z) > match.areaRadius + 0.5;
    if (blocked) {
      if (sp.kind === 'fireball') { sp.y = Math.max(sp.y, ground + 0.3); fireballBoom(sp); }
      else emit('thunderHit', { x: sp.x, y: Math.max(sp.y, ground), z: sp.z, spell: sp });
      return false;
    }
    return true;
  }

  /** 天光柱を進める：降る少し前に地面に光の輪（知らせ）、時刻が来たら光の柱が降って、半径の中の人に傷と目くらまし */
  function stepStrike(s, dt) {
    const M = MIRACLES.pillar, P = s.plan, owner = s.owner;
    s.t += dt;
    if (!s.warned && s.t >= s.at) {
      // 降る所を決める：狙った敵を追って真ん中を寄せる。1 本目はその敵の所。ほかは真ん中のまわりにばらばら
      const tgt = P.target?.alive && !P.target.hidden ? P.target : null;
      if (tgt) { P.cx += (tgt.x - P.cx) * 0.5; P.cz += (tgt.z - P.cz) * 0.5; }
      const a = Math.random() * Math.PI * 2, r = s.first ? 0 : Math.sqrt(Math.random()) * M.spread;
      s.x = (s.first && tgt ? tgt.x : P.cx) + Math.cos(a) * r;
      s.z = (s.first && tgt ? tgt.z : P.cz) + Math.sin(a) * r;
      s.y = floorAt(s.x, s.z, tgt ? yOf(tgt) + 0.5 : yOf(owner) + 0.5);
      s.warned = true;
      emit('pillarWarn', { x: s.x, y: s.y, z: s.z, time: M.warn, owner, radius: M.radius });
    }
    if (!s.warned || s.t < s.at + M.warn) return true;
    let hits = 0;
    for (const t of fighters) {
      if (t === owner || !t.alive || t.hidden) continue;
      if (Math.hypot(t.x - s.x, t.z - s.z) > M.radius + hitRadius(t) || Math.abs(yOf(t) - s.y) > 3) continue;
      const before = t.stats.hp;
      damage(t, M.damage, owner, { fromX: s.x, fromZ: s.z, kind: 'pillar', power: 'l', physical: false });
      if (!t.alive || t.stats.hp >= before) continue;
      hits++;
      afflict(t, 'holy', holyMark(owner), owner);   // 聖化：目がくらむ前に眩を溜める
      t.blind = Math.max(t.blind || 0, M.blind);
      emit('blinded', { fighter: t, time: M.blind, by: owner });
    }
    emit('pillarStrike', { x: s.x, y: s.y, z: s.z, owner, hits, radius: M.radius });
    return false;
  }

  /**
   * 致命攻撃・背刺の傷（2026-12-05。利用者が選んだ「武器の強さで」）：base は武器の強さ × 倍率（game/critical.js）。
   * 攻める人の攻擊力を掛け、守る人の防禦力と鎧で減らす。楯・回避では防げない。倒しきれなければ、される動きの後で起き上がる。
   * 教練の自分（deathless）は倒れない（体力を戻して「やられた」）
   */
  function criticalWound(t, f, type, base) {
    // 致命攻撃の間は無敵（CRIT_GUARD）だが、入れている本人の一撃は通る
    if (!t.alive || (t.invuln > 0 && !(t.action?.kind === 'critted' && t.action.by === f))) return;
    let amount = (base * (f?.stats.attack ?? 1) * t.armor) / t.stats.defense;
    if (firm(t)) amount *= 1 - t.aura.cut;   // 水の衣・岩の鎧：傷が減る
    const blindHit = type !== 'back' && t.blind > 0;   // 致命の一撃（床に倒れた相手へも）
    if (blindHit) { amount *= 1.25; emit('combo', { fighter: t, by: f, combo: 'blind' }); }   // 盲撃：目がくらんでいる相手には、少し深く入る
    if (t.stats.hp <= amount + 0.01) { lethal(t, f, type === 'back' ? 'backstab' : 'fatal'); return; }
    t.stats.hp -= amount;
    t.hitFlash = 0.25;
    t.lastHitBy = f;
    if (t.action?.kind === 'critted') t.action.struck = true;   // 倒れる動きまで見せてから、起き上がる
    emit('hit', { attacker: f, target: t, amount, guarded: false, kind: type === 'back' ? 'backstab' : 'fatal', wound: true });
  }

  // 致命攻撃と背刺（game/critical.js。2026-12-05。暗殺の代わり）：攻擊ボタンで、無防備な相手・背中を見せた相手へ
  const critical = createCritical({
    fighters, yOf, move: (f, dx, dz) => shove(f, dx, dz), wound: criticalWound, sight, emit, kin,
    ready(f) {
      if (f.hidden) hiding?.exit(f);
      if (f.cover) cover?.exit(f);
      resetStance(f);   // 動きは立ってから
      // 弓兵：弓を持っていれば、短劍に持ち替える
      const m = meleeWeapon(f);
      if (m !== f.weapon) { f.weapon = m; emit('switch', { fighter: f, weapon: f.weapon }); }
    },
  });
  /** 攻撃の当たりがもう全部出た（戻りの途中）。ここからなら、攻擊ボタンで致命攻撃・背刺へ移れる */
  const struck = (a) => a.kind === 'attack' && a.hit && (!a.tech || a.n >= a.tech.hits.length);
  /**
   * 入れられる相手がいれば、致命攻撃・背刺を始める（攻擊ボタンを押した時・離した時・先に押しておいた次の段へ移る時）。
   * 始めたら true（その押下で通常攻撃は出さない）
   */
  function tryCritical(f) {
    const c = critical.find(f, { back: false });   // 背刺は特殊攻撃だけ（2026-12-28 の 2 回目。利用者の指示）
    if (!c) return false;
    interruptTech(f);
    f._press = { at: clock, follow: false, used: true };
    critical.start(f, c.target, c.type);
    critGuard(f); critGuard(c.target);
    return true;
  }
  /**
   * 致命攻撃・背刺の間は、入れる人も受ける人も無敵（2026-12-05。利用者の指示「致命攻撃中は全てのキャラ無敵」）：
   * 毎フレーム、無敵の残りを CRIT_GUARD 秒に保つ（終わった後も、その秒だけ残る）。入れている本人の一撃だけは通る（criticalWound）
   */
  const CRIT_GUARD = 0.15;
  function critGuard(f) { f.invuln = Math.max(f.invuln || 0, CRIT_GUARD); }
  /**
   * 倒れた姿から起き上がる（getup）。rise：'prone'（うつ伏せ。prone_up）・'supine'（仰向け。supine_up）。
   * 引きずり出されて床に仰向けだった（spot がある）ときは、体の位置と向きを、床に倒れている体の所（HIDE_ACTS の lie）へ移す
   * （それまでは家具の前の出る所にいて、引きずり出される動きの中で体が床に倒れている。見た目は動きを替える時に混ぜずに移る＝snapPose）
   */
  function getUp(f, rise, spot = null, fwd = 0) {
    f.action = { kind: 'getup', t: 0, rise, time: rise === 'supine' ? CRITICAL.getupSupine : CRITICAL.getup };
    // 起き上がる動きの始めの腰が、倒れた体の腰に重なるように、体の位置を移す（見た目は切り替えで飛ばない。f.snapPose）
    //   fwd：される動きで腰が前へ動いた分（m）。仰向けから起きる動き（supine_up）の腰は、立つ所の supineHip m 後ろ
    let mx = 0, mz = 0;
    if (rise === 'supine' && spot) {
      const L = (HIDE_ACTS[spot.kind] || HIDE_ACTS.wardrobe).drag.lie;
      if (L) {
        const r = spot.yaw * DEG, fx = -Math.sin(r), fz = -Math.cos(r), rx = Math.cos(r), rz = -Math.sin(r);
        f.x = spot.outX; f.z = spot.outZ;
        mx = rx * L.r + fx * L.f; mz = rz * L.r + fz * L.f;
        f.yaw = spot.yaw - L.yaw;
      }
    }
    // 小さい体（鎖童。size）は、腰の動いた分も小さい（2026-12-06。鎖童も背刺を受けるようになった）
    const k = (fwd + (rise === 'supine' ? CRITICAL.supineHip : 0)) * (f.size || 1), yr = f.yaw * DEG;
    mx += -Math.sin(yr) * k; mz += -Math.cos(yr) * k;
    if (mx || mz) shove(f, mx, mz);
    f.snapPose = true;
  }
  // タンス・ベッドに隠れる・出る・探す動きと、見つけたら引きずり出して無防備に（game/hide-acts.js）
  const acts = hiding ? createHideActs({ hiding, emit }) : null;
  const LOCKED = new Set(['critical', 'critted', 'downed', 'hideIn', 'hideOut', 'search', 'drag', 'dragged', 'ult', 'revive', 'getup', 'ride']);   // している間はほかのことができない（必殺技の間も）
  /** 押されて動く（木や岩・壁を避け、歩ける範囲の中・床の高さへ）。実際に動いた分を返す */
  const shove = (f, dx, dz) => {
    const ox = f.x, oz = f.z;
    // 大きく動くとき（必殺技で吹き飛ぶ）は、壁を通り抜けないように 0.25 m ずつ動かして、そのたびに押し戻す
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
    for (let i = 0; i < n; i++) {
      f.x += dx / n; f.z += dz / n;
      obstacles.resolve(f, radiusOf(f));
    }
    keepInside(f, match.areaRadius);
    if (!f.falling) f.y = floorAt(f.x, f.z, f.y);   // 落ちている間（天坑）は、床へ飛ばさない
    return [f.x - ox, f.z - oz];
  };

  /**
   * 必殺技の後に纏う物（f.aura：{ kind, left, time }）を進める。雷の衣は、回避・疾驅の間に every 秒ごとに自分へ落雷（周りの敵に傷）。
   * 鷹の目（f.hawkEye：残りの秒）もここで減らす
   */
  function updateAura(f, dt) {
    if (f.hawkEye > 0) f.hawkEye = Math.max(0, f.hawkEye - dt);
    if (f.keenEye > 0) f.keenEye = Math.max(0, f.keenEye - dt);
    const A = f.aura;
    if (!A) return;
    A.left -= dt;
    if (A.left <= 0) { f.aura = null; emit('auraEnd', { fighter: f, aura: A }); return; }
    if (A.kind === 'holy') f.stats.hp = Math.min(f.stats.maxHp, f.stats.hp + f.stats.maxHp * ULT_SPECS.cleric.aura.heal * dt);   // 光輪：少しずつ癒える
    if (A.kind === 'thunder' && (f.action?.kind === 'dodge' || f.sprinting)) {
      A.tick -= dt;
      if (A.tick <= 0) { A.tick = ULT_SPECS.sword.aura.every; auraStrike(f); }
    }
  }
  /** 雷の衣：自分へ落雷。周りの敵に雷の傷と、雷痺を少し溜める（自分には効かない） */
  function auraStrike(f) {
    const R = ULT_SPECS.sword.aura, fy = yOf(f);
    let hits = 0;
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden || t.invuln > 0) continue;
      if (Math.hypot(t.x - f.x, t.z - f.z) > R.radius || Math.abs(yOf(t) - fy) > 2.5) continue;
      if (elementHit(t, f, 'thunder', R.damage, 25, { fromX: f.x, fromZ: f.z, kind: 'ult', power: 'l' })) hits++;
    }
    emit('auraStrike', { fighter: f, x: f.x, y: fy, z: f.z, radius: R.radius, hits });
  }

  // 英雄ごとの必殺技（game/ult-moves.js。2 回目。まだ無い英雄は仮の ultBurst）
  const moves = createUltMoves({
    fighters, match, yOf, floorAt, obstacles, sight, keepInside, shove,
    damage, afflict, knock, emit, launch, pin, elementHit,
    paralyze: (t, by, secs) => startParalysis(t, by, secs),
    kindle: (spot, y, owner) => kindle(spot, y, owner),
    addProjectile: (p) => projectiles.push(p),
  });
  // 操（属性強化の 2 段目。game/controls.js。2026-11-28）
  const ctrl = createControls({
    fighters, yOf, floorAt, obstacles, sight, shove, walls, breakWall,
    elementHit, afflict, knock, fan, guardsFront, emit,
    kindle: (spot, y, owner) => kindle(spot, y, owner),
  });
  // 英雄の技（2026-12-28 の 2 回目。game/hero-moves.js・kits.js・chains.js）：3 つのボタンの連擊・飛びかかり・特殊・特式・ジャストの強化版
  // 体を運ぶ・沈む・映す特殊と特式（2026-12-29。game/hero-arts.js。蒼溟聖騎の潜潮・水鏡・奔流・水龍鞭・深淵潜・天水鏡・大海流）
  const heroArts = createHeroArts({
    now: () => clock, emit, shove, fighters, hitRadius, yOf, kin,
    pick: (f, reach) => assistPick(f, { reach }), critical, critGuard, afflict, knock, slamDown: (f, t) => slamDown(f, t),
    hurt: (t, raw, f, opts) => { damage(t, raw, f, opts); return lastHit; },
    numb: (t, by, secs, guarded) => jolt(t, by, guarded, secs),
    pin, floorAt, fortRing: ctrl.fortRing,   // 巖嶽槍王（2026-12-30）：地走で足を止める・割れ目を床に沿わせる・岩城の壁の輪
    fire: (f, w, power, opts) => fire(f, w, power, opts),   // 天翔弓聖（2026-12-30 の 12 回目）：風翔・凌雲の宙からの矢
    kindle: (spot, y, owner) => kindle(spot, y, owner), launch: (t, h) => launch(t, h),   // 紅焔鎚王（2026-12-30）：通った道・叩いた所の地面の火・かち上げ
    clear: (f, t) => !sight || !sight.blocked([f.x, yOf(f) + 1.1, f.z], [t.x, yOf(t) + 1.1, t.z], { wallsOnly: true }),
  });
  const heroMoves = createHeroMoves({
    arts: heroArts,
    now: () => clock, emit, spend: spendStamina, scale: SA, strike: (f, w) => meleeHit(f, w), shove, fighters, hitRadius,
    pick: (f, reach) => assistPick(f, { reach }), critical, critGuard, ctrl, afflict, guardBreak, slamDown, launch,
    fire: (f, w, power, opts) => fire(f, w, power, opts), cast: (f, id) => castMiracle(f, id), stopTech: interruptTech,
  });

  // ---- 耕屍の技（2026-12-05。利用者の指示「共通」の 2 回目。数は data.js の CREATURES.farmer.moves） ----
  const RIDE_GRACE = 0.2;   // 鎖童の騎頸：走りをやめてから、この秒の間に押しても「走りながら」と見る
  const CLAW_COMBO = 0.35;   // 一撃目が終わってから、この秒の間に押せば二撃目
  /**
   * 技が当たった後の効き目（r は damage の結果）：出血を溜める（楯で受けたら半分）。まともに当たれば（楯・スーパーアーマーでなく）、
   * 一撃目はひるみが長く二撃目がつながる（chain）・二撃目は吹き飛ばされて仰向けに倒れる（blow）・強攻撃は地面に叩きつけられて
   * 突っ伏す（slam。ヘビーアーマーでも＝impact。2026-12-05 に利用者の指示で、強いよろめきから替えた）・拘束攻撃は引き寄せて両膝をつかせ、無防備に（grab）
   */
  function clawEffects(f, t, M, r) {
    if (!r || r.broke) return;
    if (M.bleed && r.amount > 0 && t.alive) afflict(t, 'bleed', M.bleed * (r.guarded ? 0.5 : 1), f);
    // 紅炬の松明（2026-12-14）：当たると少し燃え、火炎が溜まる（楯で受けたら溜まりも半分）
    if (M.burn && r.amount > 0 && t.alive) { slip(t, f); afflict(t, 'fire', M.burn * (r.guarded ? ELEMENTS.guardPass : 1), f); }
    if (!t.alive || r.guarded || r.steady || t.lying > 0) return;
    if (M.ride) rideOn(f, t);   // 鎖童の騎頸：肩に乗る
    else if (M.hug) hugOn(f, t);   // 叢鬼の抱擁：抱きしめて刺す
    else if (M.grab) hookDown(f, t, M);
    else if (M.blow) blowDown(f, t, M);
    else if (M.slam) slamDown(f, t);
    else if (M.sit) sitDown(f, t, M);   // 處刑人の蹴擊：尻もち（2026-12-12）
    else if (M.chain) { startReact(t, 'hit_h', f.x, f.z); t.stun = Math.max(t.stun, M.chain); }
  }
  /** 受けた人のしていたことを止める（ひるみ・倒れる前に） */
  function stopFor(t) {
    if (t.cover) cover?.exit(t);
    const ta = t.action;
    if (ta && !LOCKED.has(ta.kind)) {
      if (ta.kind === 'miracle' && !ta.done) emit('miracleBroken', { fighter: t, id: ta.id });
      if (ta.kind === 'chant') emit('chantBroken', { fighter: t });
      t.action = null;
    }
    t.guarding = false;
    t.sprinting = false;
    interruptTech(t);
  }
  /** 二撃目：後ろへ M.blow m 吹き飛ばされ、仰向けに倒れる（blown の動き）。倒れきったら起き上がる（update の lying） */
  function blowDown(f, t, M) { blowFrom(t, f.x, f.z, M.blow, f); }
  /** (fromX, fromZ) から離れる向きへ dist m 吹き飛ばされ、仰向けに倒れる（耕屍の二撃目・誦屍の呪詛の衝撃波） */
  function blowFrom(t, fromX, fromZ, dist, by) {
    if (firm(t) || t.heavy > 0) return;   // 水の衣・岩の鎧・不動（重い間）は吹き飛ばされない
    stopFor(t);
    startReact(t, 'blown', fromX, fromZ);
    t.react.push = dist;
    t.lying = REACT.blown.lie;
    t.lieRise = 'supine';
    t.stun = Math.max(t.stun, REACT.blown.stun);
    emit('blown', { fighter: t, by });
  }
  /**
   * 強擊：地面に叩きつけられ、うつ伏せに突っ伏す（slam_v の動き。2026-12-05。利用者の指示「叩きつけ状態」）。
   * REACT.slam_v.lie 秒そのまま倒れていて、伏せから起き上がる（prone_up。腰は立っていた所のまま）。無防備ではない（致命攻撃は受けない）
   */
  function slamDown(f, t) {
    if (firm(t) || t.heavy > 0) return;   // 水の衣・岩の鎧・不動（重い間）は倒れない
    stopFor(t);
    startReact(t, 'slam_v', f.x, f.z);
    t.lying = REACT.slam_v.lie;
    t.lieRise = 'prone';
    t.stun = Math.max(t.stun, REACT.slam_v.stun);
    emit('slammed', { fighter: t, by: f });
  }
  /**
   * 處刑人の蹴擊（2026-12-12。利用者の指示「右足でヤンキーキックをして尻もちを付かせます」）：後ろへ M.sit m 押され、尻もちをつく（sit_v の動き。
   * 座って、自分で立ち上がるまでが 1 本の動き）。REACT.sit_v.lie 秒は座っている（その間に受けた傷ではひるみ直さない）。無防備ではない。
   * 尻もちの動きの無いクリーチャーは、強くよろめく
   */
  function sitDown(f, t, M) {
    if (firm(t) || t.heavy > 0) return;   // 水の衣・岩の鎧・不動（重い間）は倒れない
    stopFor(t);
    if (t.creature) { startReact(t, 'stagger', f.x, f.z); return; }
    startReact(t, 'sit_v', f.x, f.z);
    t.react.push = M.sit;
    t.lying = REACT.sit_v.lie;
    t.lieRise = 'sit';   // 起き上がりは sit_v の中にある（getUp しない）
    t.stun = Math.max(t.stun, REACT.sit_v.stun);
    emit('sitDown', { fighter: t, by: f });
  }
  /** 拘束攻撃：耕屍の前 M.pull m の所まで引き寄せ、耕屍の方を向いて両膝をつかせる（hooked_v の動き）。M.helpless 秒無防備 */
  function hookDown(f, t, M) {
    if (firm(t) || t.heavy > 0) return;
    stopFor(t);
    const d = Math.hypot(t.x - f.x, t.z - f.z);
    startReact(t, 'hooked_v', f.x, f.z);
    t.react.px = -t.react.px; t.react.pz = -t.react.pz;   // 押すのではなく、耕屍の方へ引き寄せる
    t.react.push = Math.max(0, d - M.pull);
    t.yaw = Math.atan2(-(f.x - t.x), -(f.z - t.z)) / DEG;
    t.helpless = Math.max(t.helpless || 0, M.helpless);
    t.stun = Math.max(t.stun, REACT.hooked_v.stun);
    emit('hookedDown', { fighter: t, by: f, time: M.helpless });
  }
  /**
   * 騎頸（鎖童。2026-12-06。利用者の指示「ダッシュしている状態からのみ派生可能で、敵に向かって飛びかかり、肩に乗っかり、頭を鉄球で何度も叩きつける」）：
   * 飛びかかり（moves.ride）が当たったら、相手の肩に乗る（CREATURES の ride）。乗っている間、相手は動けない（叩かれるたびにひるむ）。
   * 水の衣・岩の鎧・重い間の相手と、泳いでいる・梯子に掴まっている・落ちている相手には乗れない（飛びかかりの傷だけ）。
   * 乗っている鎖童の行動は { kind: 'ride', target（乗った相手）, hits（叩いた数）, off（跳び降り始めた秒。まだなら -1） }
   */
  function rideOn(f, t) {
    const R = CREATURES[f.creature]?.ride, a = f.action;
    if (!R || a?.kind !== 'claw' || !a.move.ride || firm(t) || t.heavy > 0 || t.riddenBy || t.swimming || t.ladder || t.falling) return;
    stopFor(t);
    t.riddenBy = f;
    t.stun = Math.max(t.stun, R.off[0] + 0.2);
    f.action = { kind: 'ride', t: 0, clip: R.clip, time: R.time, target: t, hits: 0, off: -1, backed: 0, liftFrom: R.lift };
    seatOn(f, t, R);
    emit('rideOn', { fighter: f, target: t });
  }
  /** 相手の肩の上（相手と同じ向き・首の R.back m 後ろ・R.lift m の高さ）へ体を置く */
  function seatOn(f, t, R) {
    const rad = t.yaw * DEG;
    f.x = t.x + Math.sin(rad) * R.back; f.z = t.z + Math.cos(rad) * R.back;
    if (t.y !== undefined) f.y = t.y;
    f.yaw = t.yaw;
    f.lift = R.lift;
  }
  /** 乗っている間：相手に付いていき、決まった秒に頭を叩く。off[0] 秒（か、相手が倒れた・消えた）で跳び降りる。動きが終わったら true */
  function rideStep(f, a) {
    const R = CREATURES[f.creature].ride, t = a.target;
    if (a.off < 0) {
      if (!t.alive || t.hidden || t.riddenBy !== f || firm(t) || t.swimming) rideOff(f, a, false);
      else {
        seatOn(f, t, R);
        t.stun = Math.max(t.stun, R.off[0] - a.t + 0.2);
        while (a.hits < R.hits.length && a.t >= R.hits[a.hits] && t.alive) rideBash(f, t, a.hits++, R);
        if (!t.alive) rideOff(f, a, false);
        else if (a.t >= R.off[0]) rideOff(f, a, true);
      }
    }
    if (a.off >= 0) {
      // 跳び降りる：後ろ（相手の背中の側）へ offBack m、高さは落ちるように 0 へ
      const u = Math.min(1, (a.t - a.off) / (R.off[1] - R.off[0]));
      f.lift = a.liftFrom * (1 - u * u);
      const goal = R.offBack * (1 - (1 - u) * (1 - u)), step = goal - a.backed;
      a.backed = goal;
      const rad = f.yaw * DEG;
      if (step > 0) shove(f, Math.sin(rad) * step, Math.cos(rad) * step);
    }
    if (a.t >= a.time) { f.lift = 0; return true; }
    return false;
  }
  /** 頭を鉄球で叩く（楯では防げない。最後の 1 回は重い） */
  function rideBash(f, t, i, R) {
    const last = i === R.hits.length - 1;
    damage(t, R.damage[i], f, { fromX: f.x, fromZ: f.z, power: last ? 'h' : 'l', grab: true });
    emit('rideBash', { fighter: f, target: t, last, hit: !!lastHit && !lastHit.broke });
  }
  /** 跳び降りる。kick：肩を蹴って（相手は前へよろめく）。そうでなければ、相手が倒れた・消えた（その場で落ちる） */
  function rideOff(f, a, kick) {
    const R = CREATURES[f.creature].ride, t = a.target;
    if (t.riddenBy === f) t.riddenBy = null;
    if (t.alive) {
      t.stun = Math.min(t.stun, 0.2);
      if (kick && !(t.lying > 0) && !firm(t)) startReact(t, 'stagger', f.x, f.z);   // 後ろから蹴られて、前へよろめく
    }
    a.off = a.t; a.liftFrom = f.lift; a.backed = 0;
    // 途中で落ちた：残りは跳び降りる所からの動き（render/character-view.js が、動きを drop 秒から流し直す）
    if (!kick) { a.time = a.t + (R.time - R.off[0]); a.drop = R.off[0]; }
    emit('rideOff', { fighter: f, target: t, kick });
  }
  /**
   * 抱擁（叢鬼。2026-12-06。利用者の指示「大きく両腕を広げて、敵を抱擁し、チクチクと全身の草で突き刺す」）：
   * 腕を閉じた時に当たった相手（1 人だけ）を、叢鬼の前 hug.gap m に抱えて、叢鬼の方を向かせる。抱えている間、相手は動けない。
   * hits の秒に刺し（傷と出血。楯では防げない）、off 秒に突き放す。水の衣・岩の鎧・重い間・泳いでいる・梯子・落ちている・肩に乗られている相手は抱えられない（腕を閉じた時の傷だけ）
   */
  function hugOn(f, t) {
    const H = CREATURES[f.creature]?.hug, a = f.action;
    if (!H || a?.kind !== 'claw' || !a.move.hug || a.hugged || firm(t) || t.heavy > 0 || t.huggedBy || t.riddenBy || t.swimming || t.ladder || t.falling) return;
    stopFor(t);
    t.huggedBy = f;
    a.hugged = t; a.pricks = 0;
    t.yaw = Math.atan2(-(f.x - t.x), -(f.z - t.z)) / DEG;   // 叢鬼の方を向く
    holdHug(f, t, H);
    t.stun = Math.max(t.stun, H.off - a.t + 0.2);
    emit('hug', { fighter: f, target: t });
  }
  /** 抱えた相手を叢鬼の前へ置く */
  function holdHug(f, t, H) {
    const rad = f.yaw * DEG;
    shove(t, f.x - Math.sin(rad) * H.gap - t.x, f.z - Math.cos(rad) * H.gap - t.z);
  }
  /** 抱えている間（毎フレーム）：決まった秒に刺す。off 秒か、叢鬼が強くひるんだ・どちらかが倒れたら放す */
  function hugStep(f, a) {
    const H = CREATURES[f.creature].hug, t = a.hugged;
    const done = a.t >= H.off;
    if (!t.alive || !f.alive || t.huggedBy !== f || f.stun > H.break || done) { hugOff(f, a, done && t.alive && t.huggedBy === f); return; }
    if (!a.slammed) {
      holdHug(f, t, H);
      t.stun = Math.max(t.stun, H.off - a.t + 0.2);
    }
    while (a.pricks < H.hits.length && a.t >= H.hits[a.pricks] && t.alive) {
      // damage：数か、一回ごとの並び（籠屍の押し潰し。2026-12-07）。slamLast：最後の一回で突っ伏させる
      const dmg = Array.isArray(H.damage) ? H.damage[a.pricks] : H.damage;
      a.pricks++;
      damage(t, dmg, f, { fromX: f.x, fromZ: f.z, power: H.power || 'l', grab: true });
      if (t.alive && H.bleed && lastHit && lastHit.amount > 0) afflict(t, 'bleed', H.bleed, f);
      emit('hugPrick', { fighter: f, target: t, n: a.pricks });
      if (H.slamLast && a.pricks === H.hits.length && t.alive && lastHit && !lastHit.broke) {
        slamDown(f, t); a.slammed = true;
        const B = CREATURES[f.creature]?.hull;
        if (B) cageClear(t, cageRound(B, f.x, f.z));   // 籠屍の押し潰し：起き上がる籠の下に頭が入らないよう、少し離す
      }
    }
  }
  /** 放す。push：突き放す（相手はよろめいて hug.push m 下がる） */
  function hugOff(f, a, push) {
    const H = CREATURES[f.creature].hug, t = a.hugged;
    a.hugged = null;
    if (t.huggedBy === f) t.huggedBy = null;
    if (t.alive && !a.slammed) {   // slammed：籠屍に押し潰されて突っ伏した（倒れたまま。起きるのは update の lying）
      t.stun = Math.min(t.stun, 0.2);
      if (push && H.push && !firm(t)) { startReact(t, 'stagger', f.x, f.z); t.react.push = H.push; }
    }
    emit('hugOff', { fighter: f, target: t, push });
  }

  // ---- 叢鬼の潜る・飛び出す（2026-12-06。利用者の指示「大体地中に潜伏しており、姿を現しているのは頭部のみ」。数は data.js の CREATURES.thicket.burrow） ----
  //   潜る（action 'burrow'）→ 地中（f.under。見た目の高さ f.lift＝burrow.depth。頭だけが地面の上）→ 飛び出す（action 'emerge'）。
  //   当たり判定は地面のまま（地中の叢鬼も斬れる。斬られると驚いて飛び出す）
  /** 潜れる所か（土の上。床・橋・水の中・洞窟・家の中・舗装の上は潜れない。soilAt が無ければ、どこでも＝計算の試験） */
  const canBurrow = (f) => !soilAt || soilAt(f.x, f.z, f.y ?? null);
  /** 潜り始める。潜れない所なら 'burrowNo' を知らせる。始めたら true */
  function burrowIn(f) {
    const B = CREATURES[f.creature]?.burrow;
    if (!B || !f.alive || f.under || f.action || f.stun > 0 || f.helpless > 0 || f.pinned > 0 || f.paralyzed > 0 || f.lying > 0) return false;
    if (f.swimming || f.falling || f.ladder || f.huggedBy || f.riddenBy) return false;
    if (!canBurrow(f)) { emit('burrowNo', { fighter: f }); return false; }
    f.action = { kind: 'burrow', t: 0, time: B.time, clip: B.clip };
    f.guarding = false;
    f.sprinting = false;
    emit('burrow', { fighter: f });
    return true;
  }
  /** 飛び出す（地中から・潜る途中から）。startled：斬られて驚いた。飛び出したら true */
  function burrowOut(f, startled = false) {
    const B = CREATURES[f.creature]?.burrow;
    if (!B || !f.alive || (!f.under && f.action?.kind !== 'burrow')) return false;
    const from = f.lift || 0;   // 潜る途中なら、今の深さから
    f.under = false;
    f.stun = 0; f.react = null;
    f.action = { kind: 'emerge', t: 0, time: B.emerge.time, clip: B.emerge.clip, from };
    emit('emerge', { fighter: f, startled });
    return true;
  }
  /** 潜る・飛び出す動きの間（毎フレーム）：見た目の高さを動かす。終わったら true */
  function burrowStep(f, a) {
    const B = CREATURES[f.creature].burrow;
    if (a.kind === 'burrow') {
      const [s0, s1] = B.sink, u = Math.min(1, Math.max(0, (a.t - s0) / (s1 - s0)));
      f.lift = B.depth * u * u;   // だんだん速く沈む
      if (a.t < a.time) return false;
      f.under = true; f.lift = B.depth;
      emit('burrowed', { fighter: f });
      return true;
    }
    const [r0, r1] = B.emerge.rise, u = Math.min(1, Math.max(0, (a.t - r0) / (r1 - r0)));
    f.lift = (a.from ?? B.depth) * (1 - u) * (1 - u);   // 始めに速く上がる
    if (a.t < a.time) return false;
    f.lift = 0;
    return true;
  }

  /**
   * 耕屍の技を始める。拘束攻撃はエネルギーを使い（足りなければ 'energyShort'）、前（左右 35 度）にいる一番近い相手の方を向いて、
   * その手前まで踏み込む（行き過ぎない。lunge を渡せばその m）
   */
  function startClaw(f, key, lunge = null) {
    const M = CREATURES[f.creature]?.moves?.[key];
    if (!M) return false;
    if ((M.throw || M.needAxe) && f.axeOut) { emit('noAxe', { fighter: f }); return false; }   // 斧屍：手斧を投げた後（拾うまで）は投斧・叩斬を出せない
    if (M.energy) {
      if ((f.energy || 0) < M.energy - 1e-6) { emit('energyShort', { fighter: f }); return false; }
      f.energy -= M.energy;
    }
    let L = M.lunge || 0;
    if (L && lunge !== null) L = Math.max(0, Math.min(L, lunge));
    else if (L && M.aim !== false) {   // aim false：相手の手前で止まらず、いつも lunge m（籠屍の轢く。2026-12-07）
      let best = null, bd = L + (M.reach ?? 1);   // 籠屍の跳躍・轢くは reach が無い
      for (const t of fighters) {
        if (t === f || !t.alive || t.hidden || kin(f, t) || (t.creature && !f.creature)) continue;
        const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
        if (d < bd && angleTo(f.yaw, dx, dz) <= 35 && Math.abs(yOf(t) - yOf(f)) < 1.6) { bd = d; best = t; }
      }
      if (best) {
        f.yaw = Math.atan2(-(best.x - f.x), -(best.z - f.z)) / DEG;
        L = Math.max(0, Math.min(L, bd - (M.pull ?? 1.25)));   // 引き寄せる間合い（拘束攻撃は 1.5 m）の手前で止まる
      }
    }
    f.action = { kind: 'claw', key, t: 0, hit: false, move: M, moved: 0, lunge: L, next: null };
    f._clawCombo = -1;
    f.guarding = false;
    f.sprinting = false;
    if (!M.quiet) emit('swing', { fighter: f, heavy: M.power === 'h', tech: { hits: [M.windup], power: M.power } });   // 音は当たる時刻に（audio/sfx.js の swing）
    emit('clawMove', { fighter: f, key });
    return true;
  }
  /**
   * 耕屍の連擊の踏み込み（2026-12-05。利用者の指示「振り上げるのと同時に右足を踏み込み…左足を前に踏み込ませ」）：
   * steps＝[[始め, 終わり, m], …] の間、動きの足の運びに合わせて体を前へ運ぶ（終わりにゆっくり）。踏み出す時に、前（体の幅）に人がいれば、
   * その手前 STEP_GAP m で止まる（相手にめり込まない）
   */
  const STEP_GAP = 1.1;
  function clawSteps(f, a, steps) {
    const st = a.stepped || (a.stepped = steps.map(() => ({ room: -1, moved: 0 })));
    const rad = f.yaw * DEG, fx = -Math.sin(rad), fz = -Math.cos(rad);
    for (let i = 0; i < steps.length; i++) {
      const [t0, t1, dist] = steps[i], s = st[i];
      if (a.t <= t0 || (s.room >= 0 && s.moved >= s.room)) continue;
      if (s.room < 0) {
        s.room = dist;
        for (const t of fighters) {
          if (t === f || !t.alive || t.hidden) continue;
          const dx = t.x - f.x, dz = t.z - f.z, ahead = dx * fx + dz * fz;
          if (ahead <= 0 || Math.abs(dx * fz - dz * fx) > 0.8 || Math.abs(yOf(t) - yOf(f)) > 1.6) continue;
          s.room = Math.min(s.room, Math.max(0, ahead - STEP_GAP));
        }
      }
      const u = Math.min(1, (a.t - t0) / (t1 - t0)), goal = s.room * (1 - (1 - u) * (1 - u)), step = goal - s.moved;
      s.moved = goal;
      if (step > 0) shove(f, fx * step, fz * step);
    }
  }
  // ---- 斧屍の投斧（2026-12-11。利用者の指示「斧屍も実装してください」。数は data.js の CREATURES.hatchet.axe） ----
  /**
   * 手斧を投げる：体の向きと、見ている上下の向き（f.pitch）＋ up 度へ、speed m/秒で。投げた後は拾うまで素手（f.axeOut）。
   * AI は投げる前に、相手へ届く上下の向きを f.pitch に入れる（game/creature-ai.js）
   */
  function throwAxe(f) {
    const A = CREATURES[f.creature]?.axe;
    if (!A || f.axeOut) return;
    const yaw = f.yaw * DEG, pitch = Math.max(-30, Math.min(50, (f.pitch || 0) + A.up)) * DEG;
    const dir = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const x = f.x + dir[0] * 0.6, y = yOf(f) + 1.6, z = f.z + dir[2] * 0.6;
    const p = { owner: f, kind: 'axe', x, y, z, vx: dir[0] * A.speed, vy: dir[1] * A.speed, vz: dir[2] * A.speed,
      damage: A.damage, power: 'h', life: 4, stuck: 0, x0: x, y0: y, z0: z, id: Math.random() };
    projectiles.push(p);
    f.axeOut = { at: clock };
    emit('axeThrow', { fighter: f, projectile: p });
  }
  /** 素手の連擊（手斧を投げた後）：傷が fist 倍・出血なし・届く所が短い（技ごとに 1 度作って使い回す） */
  const fists = new Map();
  function fistOf(f, M) {
    const A = CREATURES[f.creature]?.axe;
    if (!A) return M;
    let w = fists.get(M);
    if (!w) { w = { ...M, damage: M.damage * A.fist, bleed: 0, reach: M.reach - A.fistReach, fist: true }; fists.set(M, w); }
    return w;
  }
  /**
   * 落ちている手斧（刺さった・相手の足もとへ落ちた）：投げた斧屍が pick m 以内へ来たら拾う。back 秒拾わなければ（川に落ちた・届かない所）、
   * 腰の予備を出す。投げた斧屍が倒れていれば、ふつうの矢と同じく 6 秒で消える。残すなら true
   */
  function axeOnGround(p) {
    const f = p.owner, A = f && CREATURES[f.creature]?.axe;
    if (!A || !f.alive || !f.axeOut) return p.stuck < 6;
    if (Math.hypot(f.x - p.x, f.z - p.z) <= A.pick && Math.abs(yOf(f) + 0.5 - p.y) < 1.8 && !f.hidden) {
      f.axeOut = null;
      emit('axePick', { fighter: f, x: p.x, y: p.y, z: p.z });
      return false;
    }
    return true;   // back 秒たっても拾わなければ、update が腰の予備を出す（この手斧は消える）
  }
  /** 投げた手斧が人に当たった：重い一撃と出血（楯で止まる）。その後は相手の足もとへ落ちる */
  function axeHit(p, t, ox, oz) {
    const f = p.owner, A = CREATURES[f?.creature]?.axe;
    damage(t, p.damage, f, { fromX: ox, fromZ: oz, kind: 'axe', power: p.power });
    const r = lastHit;
    if (A && r && !r.broke && r.amount > 0 && t.alive) afflict(t, 'bleed', A.bleed * (r.guarded ? 0.5 : 1), f);
    emit('projectileHit', { projectile: p, target: t, guarded: !!r?.guarded });
    // 足もとへ落ちる（相手の手前 0.5 m。地面の上）
    const d = Math.hypot(t.x - ox, t.z - oz) || 1;
    p.x = t.x - ((t.x - ox) / d) * 0.5; p.z = t.z - ((t.z - oz) / d) * 0.5;
    p.y = floorAt(p.x, p.z, yOf(t) + 0.5) + 0.05;
    p.vx = (t.x - ox) / d; p.vz = (t.z - oz) / d; p.vy = 0;   // 落ちた向き（見た目が刃を下にして寝かせる）
    p.stuck = 1e-4; p.dropped = true;
  }
  // ---- 籠屍の技（2026-12-07。利用者の指示「籠蜘蛛」。数は data.js の CREATURES.cage.moves） ----
  /**
   * 大きい体（籠屍。2026-12-07）：ほかの人が籠の中へ入り込まないよう、外へ押し出す。押し出したら true。
   * 跳んでいる籠の下・地中の体・押し潰されている相手（籠の前に押さえられる）は押さない
   */
  const BIG_BODY = 0.5;
  function bodyBlock(f) {
    if (!f.alive || f.hidden || f.ladder || f.falling || f.dormant) return false;
    if (f.react?.clear && f.react.t <= f.react.time) return false;   // 籠の下から滑り出している間（cageClear）は、その滑りに任せる
    let moved = false;
    for (const b of fighters) {
      if (b === f || !b.alive || b.dormant || f.huggedBy === b) continue;
      const R = b.creature && CREATURES[b.creature]?.radius;
      if (!R || R < BIG_BODY || b.under || (b.lift || 0) > 1.2 || Math.abs(yOf(f) - yOf(b)) > 1.5) continue;
      // 倒れている籠（体当たりの後・転がる間・起き上がる間）：前へ伸びた箱の外へ、近い方の辺から出す
      const L = cageLying(b);
      if (L) {
        const q = localOf(b, f.x, f.z), rf = radiusOf(f);
        const ox = L.r + rf - Math.abs(q.sx), oz = L.half + rf - Math.abs(q.fz - L.c);
        if (ox <= 0 || oz <= 0) continue;
        let sx = q.sx, fz = q.fz;
        if (ox < oz) sx = (q.sx < 0 ? -1 : 1) * (L.r + rf);
        else fz = L.c + (q.fz < L.c ? -1 : 1) * (L.half + rf);
        const p = aheadOf(b, sx, fz);
        shove(f, p.x - f.x, p.z - f.z);
        moved = true;
        continue;
      }
      const dx = f.x - b.x, dz = f.z - b.z, d = Math.hypot(dx, dz), need = R + radiusOf(f);
      if (d >= need) continue;
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
      shove(f, nx * (need - d), nz * (need - d));
      moved = true;
    }
    return moved;
  }
  /** 籠屍の体から見た所（右 sx m・前 fz m）を、世界の座標へ */
  function aheadOf(f, sx, fz) {
    const rad = f.yaw * DEG, c = Math.cos(rad), s = Math.sin(rad);
    return { x: f.x + c * sx - s * fz, z: f.z - s * sx - c * fz };
  }
  /** 世界の所 (x, z) を、f の体から見た所（右 sx m・前 fz m）へ（aheadOf の逆） */
  function localOf(f, x, z) {
    const rad = f.yaw * DEG, c = Math.cos(rad), s = Math.sin(rad), dx = x - f.x, dz = z - f.z;
    return { sx: c * dx - s * dz, fz: -s * dx - c * dz };
  }
  /**
   * 籠屍の籠が倒れている間、地面のどこを占めるか（2026-12-07。CREATURES の hull。見た目は render/cage-view.js の
   * poseTackle・lying・poseRoll・poseRise と同じ秒・同じ形）。体の向きの座標で、前 c m を真ん中に前後 half m・左右 r m の箱。
   * 立っている間は null（体の円 radius で押す）
   */
  function cageLying(b) {
    const H = CREATURES[b.creature]?.hull;
    if (!H) return null;
    const a = b.action, M = a?.kind === 'claw' ? a.move : null, P = M?.pose;
    let c, p;   // c：籠の真ん中が前へ何 m・p：籠の傾き（度。90＝横に寝ている・180＝逆さに立つ）
    if (b.lying > 0) { b._lieDir = b.lieRise === 'prone' ? 1 : -1; c = H.lieFwd * b._lieDir; p = 90; }
    else if (P === 'tackle' && M.fall && a.t >= M.fall.at - 0.15) { b._lieDir = 1; c = H.lieFwd; p = 90; }
    else if (P === 'roll') {
      const [r0, r1] = M.lungeAt;
      if (a.t >= r1) return null;
      const u = a.t < r0 ? 0 : (a.t - r0) / (r1 - r0);
      c = H.lieFwd * (1 - u); p = 90 + 270 * u;
    } else if (P === 'rise' || a?.kind === 'getup') {
      const time = M?.time ?? a.time ?? 1.25, x = Math.min(1, Math.max(0, (a.t - 0.25) / Math.max(0.1, time - 0.35)));
      const u = x * x * (3 - 2 * x);
      if (u > 0.9) return null;
      c = H.lieFwd * (b._lieDir || 1) * (1 - u); p = 90 * (1 - u);
    } else return null;
    const r = p * DEG;
    return { c, half: Math.max(H.r, Math.abs(Math.sin(r)) * H.len + Math.abs(Math.cos(r)) * H.r), r: H.r };
  }
  /**
   * 籠に叩きつけられて突っ伏した人を、籠の外へ滑らせる（2026-12-07。前は籠の下・中で倒れたままになり、一人称の目が籠の中に入った）。
   * 倒れた体（腰から前へ頭・後ろへ足。LIE_BODY m）が、籠の占める所（inside。体の幅 LIE_W m の分を広げて調べる）から出る、
   * いちばん近い向きと長さを探し、叩きつけの動き（REACT.slam_v）の間にその分を滑らせる（押されて下がるのと同じ仕組み。壁などは越えない）
   */
  const LIE_BODY = [-0.95, 0.85], LIE_W = 0.22;
  function cageClear(t, inside) {
    const r = t.react;
    if (!r || r.kind !== 'slam_v' || r.t > 0.05 || !t.alive) return;   // 今叩きつけられたばかりの人だけ
    const rad = t.yaw * DEG, fx = -Math.sin(rad), fz = -Math.cos(rad);
    const blocked = (ox, oz) => {
      for (let i = 0; i <= 8; i++) {
        const k = LIE_BODY[0] + (LIE_BODY[1] - LIE_BODY[0]) * i / 8;
        if (inside(t.x + ox + fx * k, t.z + oz + fz * k)) return true;
      }
      return false;
    };
    if (!blocked(0, 0)) return;
    let best = null;
    for (let i = 0; i < 16; i++) {
      const ang = i * Math.PI / 8, dx = Math.cos(ang), dz = Math.sin(ang);
      for (let s = 0.1; s <= 2.8 && (!best || s < best.s); s += 0.1) {
        if (!blocked(dx * s, dz * s)) { best = { s, dx, dz }; break; }
      }
    }
    if (!best) return;
    r.px = best.dx; r.pz = best.dz; r.push = best.s; r.done = 0; r.clear = true;
  }
  /** 籠の占める所の調べ方：立っている籠（真ん中 (x, z) の円）・体の向きの箱（前 f0〜f1 m・左右 hull.r m） */
  function cageRound(H, x, z) {
    const R = H.r + LIE_W;
    return (px, pz) => Math.hypot(px - x, pz - z) < R;
  }
  function cageBox(b, H, f0, f1) {
    return (px, pz) => {
      const q = localOf(b, px, pz);
      return Math.abs(q.sx) < H.r + LIE_W && q.fz > f0 - LIE_W && q.fz < f1 + LIE_W;
    };
  }
  /** 円（中心 (x, z)・半径 r m）に体が掛かる相手（英雄。クリーチャー同士は当たらない） */
  function inCircle(f, x, z, r, dy = 1.8) {
    const fy = yOf(f), out = [];
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden || kin(f, t) || (t.creature && !f.creature)) continue;
      if (Math.hypot(t.x - x, t.z - z) > r + hitRadius(t) || Math.abs(yOf(t) - fy) > dy) continue;
      out.push(t);
    }
    return out;
  }
  /**
   * まばらな踏みつけ（連擊 3 段目の strikes）と、倒れる籠（体当たりの fall）：決まった秒に、決まった所の円に当たる。
   * strikes の 1 つ＝[秒, 右 m, 前 m, 半径 m, 傷, 強さ]（M.chain の秒ひるむ）。fall＝{ at, fwd, r, damage }（突っ伏す）
   */
  function cageStrikes(f, a, M) {
    const list = M.strikes || [];
    a.struck ??= 0;
    while (a.struck < list.length && a.t >= list[a.struck][0]) {
      const [, sx, fz, r, dmg, power] = list[a.struck++];
      const p = aheadOf(f, sx, fz);
      for (const t of inCircle(f, p.x, p.z, r)) {
        damage(t, dmg, f, { fromX: f.x, fromZ: f.z, power });
        clawEffects(f, t, { chain: M.chain }, lastHit);
      }
      emit('cageStomp', { fighter: f, x: p.x, z: p.z, n: a.struck, heavy: power === 'h' });
    }
    const F = M.fall;
    if (F && !a.fell && a.t >= F.at) {
      a.fell = true;
      const p = aheadOf(f, 0, F.fwd);
      const H = CREATURES[f.creature]?.hull;
      for (const t of inCircle(f, p.x, p.z, F.r)) {
        damage(t, F.damage, f, { fromX: f.x, fromZ: f.z, power: 'h', impact: 60 });
        clawEffects(f, t, { slam: true }, lastHit);
        if (H) cageClear(t, cageBox(f, H, H.lieFwd - H.len, H.lieFwd + H.len));   // 倒れた籠の下から出す
      }
      emit('cageFall', { fighter: f, x: p.x, z: p.z });
    }
  }
  /** 籠を回して轢く（強擊 2 段目）：from〜to 秒の間、籠（体の前 0.4 m・半径 r m）に触れた相手を 1 度ずつ轢く（突っ伏す） */
  function cageRoll(f, a, R) {
    if (a.t < R.from || a.t > R.to) return;
    const hit = a._rolled || (a._rolled = new Set());
    const p = aheadOf(f, 0, 0.4);
    for (const t of inCircle(f, p.x, p.z, R.r)) {
      if (hit.has(t)) continue;
      hit.add(t);
      damage(t, R.damage, f, { fromX: f.x, fromZ: f.z, power: 'h', impact: 60, grab: true });
      clawEffects(f, t, { slam: true }, lastHit);
      // これから転がって行く道（残りの踏み込みの分）の外へ出す
      const H = CREATURES[f.creature]?.hull, M = a.move;
      if (H && M.lungeAt) {
        const [l0, l1] = M.lungeAt, left = (M.lunge || 0) * (1 - Math.min(1, Math.max(0, (a.t - l0) / (l1 - l0))));
        cageClear(t, cageBox(f, H, -H.len, left + H.len));
      }
      emit('cageRollHit', { fighter: f, target: t });
    }
  }
  /**
   * 跳躍の着地（2026-12-07。利用者の指示「直撃した敵は突っ伏し状態になります。当たった敵は吹き飛ばされます」）：
   * 着いた所から inner m の内（直撃）は damage の傷で突っ伏し、outer m の内は outerDamage の傷で吹き飛ぶ（blow m）。楯では防げない（回避で避ける）
   */
  function cageQuake(f, M) {
    const Q = M.quake;
    for (const t of inCircle(f, f.x, f.z, Q.outer, 2.5)) {
      const direct = Math.hypot(t.x - f.x, t.z - f.z) <= Q.inner + hitRadius(t);
      damage(t, direct ? Q.damage : Q.outerDamage, f, { fromX: f.x, fromZ: f.z, power: 'h', impact: 80, grab: true });
      const r = lastHit;
      if (!r || r.broke || !t.alive) continue;
      if (direct) {
        clawEffects(f, t, { slam: true }, r);
        const H = CREATURES[f.creature]?.hull;
        if (H) cageClear(t, cageRound(H, f.x, f.z));   // 落ちてきた籠の下から出す
      } else if (!r.steady && !(t.lying > 0)) blowFrom(t, f.x, f.z, Q.blow, f);
    }
    emit('cageLand', { fighter: f, x: f.x, z: f.z, inner: Q.inner, outer: Q.outer });
  }

  /**
   * クリーチャーの技（key：c1・c2・c3・heavy・hook・summon・curse。CREATURES の moves）。今の段の次（move.next）は、途中なら次の段として覚え、
   * 当たった後の link 秒で移る。始めた・覚えたら true
   */
  function creatureMove(f, key, lunge = null) {
    if (!f.alive || f.stun > 0 || f.helpless > 0 || f.pinned > 0 || f.paralyzed > 0 || f.lying > 0) return false;
    const a = f.action;
    if (a?.kind === 'claw' && a.move.next && key === a.move.next) {
      if (a.hit && a.t >= (a.move.link ?? 0)) return startClaw(f, key);
      a.next = key;
      return true;
    }
    if (a) return false;
    if (key === 'c1' && (f._clawCombo ?? -1) >= clock && f._clawNext) key = f._clawNext;   // 前の段が終わってすぐに押した：次の段
    return startClaw(f, key, lunge);
  }
  /**
   * クリーチャーを操作している（教練で耕屍を選んだ。③ で 1 號藥）：攻擊ボタンを短く押す＝一撃目（一撃目の途中・すぐ後なら二撃目）、
   * 長押し（コントローラーは R2）＝強攻撃、必殺ボタン＝拘束攻撃（エネルギー）。無防備な相手が正面にいれば、攻擊ボタンで致命攻撃。
   * 走る・回避・防禦・必殺技・操・隠れることはできない
   */
  function creatureControl(f, input, k) {
    f.guarding = false;
    f.sprinting = false;
    const T = CREATURES[f.creature], P = T.play || {};
    const padHeavy = !!input.heavy && !f._padHeavy;
    f._padHeavy = !!input.heavy;
    // 長押し：強攻撃（耕屍）か讀經（誦屍）。籠屍の体当たりの途中なら、2 段目（轢く。2026-12-07）。黑叉の強擊の途中なら二段目（2026-12-14）
    const chainHeavy = (a) => a?.kind === 'claw' && a.move.next && (a.move.after || a.key === 'heavy');
    const holdOk = () => !f.action || f.action.move?.after || chainHeavy(f.action);
    const hold = () => {
      const a = f.action;
      if (chainHeavy(a)) return creatureMove(f, a.move.next);
      return T.moves?.heavy ? creatureMove(f, 'heavy') : T.chant ? creatureChantStart(f, T.chant) : false;
    };
    // 叢鬼（2026-12-06）：操ボタンで潜る。地中にいる間は、攻擊ボタンか操ボタンで飛び出す（ほかのことはできない）
    if (T.burrow && f.under) {
      if (k.pressed || k.ctrlPressed || k.ultPressed || padHeavy) burrowOut(f);
      f._press = null;
      return;
    }
    if (k.ctrlPressed && P.ctrl === 'burrow') { burrowIn(f); return; }
    if (k.ultPressed && P.ult) { creatureMove(f, P.ult); return; }     // 必殺ボタン：拘束攻撃（耕屍）・呪詛（誦屍）
    if (k.ctrlPressed && P.ctrl) { creatureMove(f, P.ctrl); return; }  // 操ボタン：召喚（誦屍）
    if (k.pressed && (!f.action || (f.action.kind === 'claw' && f.action.hit)) && tryCritical(f)) return;
    if (padHeavy && holdOk()) { hold(); return; }
    // run：走りながら押した（鎖童の騎頸）。走りをやめたのと同じ時に押しても騎頸になるよう、走っていた時刻から RIDE_GRACE 秒まで見る
    if (f.gait === 'run') f._ranAt = clock;
    if (k.pressed) f._press = { at: clock, used: false, run: !f.action && clock - (f._ranAt ?? -9) <= RIDE_GRACE };
    const p = f._press;
    if (k.held && p && !p.used && clock - p.at >= TECH.hold && holdOk()) { p.used = true; hold(); }
    if (k.released) {
      if (p && !p.used) {
        const a = f.action, R = T.moves?.ride;
        // 走りながら短く押した：騎頸（氣力が足りなければ、ふつうの連擊）
        if (p.run && R && !a && (f.energy || 0) >= R.energy - 1e-6) creatureMove(f, 'ride');
        else creatureMove(f, a?.kind === 'claw' && a.move.next ? a.move.next : 'c1');
      }
      f._press = null;
    }
  }
  /** 誦屍の讀經を始める（AI と操作の両方）。始めたら true */
  function creatureChantStart(f, chant) {
    if (!f.alive || f.action || f.stun > 0 || f.helpless > 0 || f.pinned > 0 || f.paralyzed > 0 || f.lying > 0) return false;
    f.action = { kind: 'chant', t: 0, time: chant.time, at: chant.at, clip: chant.clip };
    f.guarding = false;
    emit('chant', { fighter: f });
    return true;
  }
  /**
   * 發狂（2026-12-06。利用者の指示「讀經をしたら、範囲内の屍は強制的に狂信モーションを行う。誦屍自身も発狂モーションをします」）：
   * していることをやめて、CREATURES の look.frenzy の動きを CREATURE_RULES.frenzy 秒する（狂信なので、ひるまない）。
   * 狂信になった屍は game/creatures.js が、読んだ誦屍は読み終えた時にここから呼ぶ。
   * ひるんでいる・倒れている・無防備・致命攻撃をしている／されている・隠れている・讀經している間はしない（狂信にはなる）。始めたら true
   */
  function creatureFrenzy(f) {
    const clip = CREATURES[f.creature]?.look?.frenzy, k = f.action?.kind;
    if (!clip || !f.alive || f.hidden || f.stun > 0 || f.lying > 0 || f.helpless > 0 || f.pinned > 0 || f.paralyzed > 0) return false;
    if (k && k !== 'claw') return false;
    if (k === 'claw' && (f.action.move?.crit || f.action.move?.grab && f.action.hit)) return false;
    f.action = { kind: 'frenzy', t: 0, time: CREATURE_RULES.frenzy, clip };
    f.guarding = false;
    emit('frenzy', { fighter: f });
    return true;
  }

  // ---- 誦屍の呪詛（2026-12-05。利用者の指示）：前へ闇の衝撃波。付いてくる屍に当たると、その屍からも衝撃波（連鎖） ----
  //   waves：{ cast（1 回の呪詛。owner・hit＝当たった人・chained＝衝撃波を出した屍）, x, y, z, yaw, half（度。180 はまわり全部）, range, speed, r（今の半径）, from（出した体） }
  const waves = [];
  function curseWave(f) {
    const C = CREATURES[f.creature]?.curse;
    if (!C) return;
    addWave({ owner: f, hit: new Set(), chained: new Set() }, f.x, yOf(f), f.z, f.yaw, C.half, C.range, C.speed, f);
  }
  function addWave(cast, x, y, z, yaw, half, range, speed, from) {
    waves.push({ cast, x, y, z, yaw, half, range, speed, r: 0, from });
    emit('curseWave', { fighter: cast.owner, from, x, y, z, yaw, half, range, speed, chain: from !== cast.owner });
  }
  /** 衝撃波を広げ、前のふちが届いた人に当てる。広がりきったら true */
  function stepWave(w, dt) {
    w.r = Math.min(w.range, w.r + w.speed * dt);
    const owner = w.cast.owner, C = CREATURES[owner.creature]?.curse;
    for (const t of fighters) {
      if (!t.alive || t === owner || t === w.from || t.hidden || t.dormant) continue;
      const dx = t.x - w.x, dz = t.z - w.z, d = Math.hypot(dx, dz);
      if (d > w.r + hitRadius(t)) continue;
      if (w.half < 180 && d > 0.6 && angleTo(w.yaw, dx, dz) > w.half) continue;
      if (Math.abs(yOf(t) - w.y) > 2) continue;
      if (t.creature && (kin(owner, t) || t.master === owner.id)) {
        // 付いてくる屍（主がこの誦屍）：その屍からも衝撃波が出る（1 回の呪詛で 1 体 1 度）。ほかのクリーチャーには効かない（クリーチャー同士は争わない）
        if (t.master === owner.id && C?.chain && !w.cast.chained.has(t)) {
          w.cast.chained.add(t);
          addWave(w.cast, t.x, yOf(t), t.z, t.yaw, 180, C.chain.range, C.chain.speed, t);
        }
        continue;
      }
      if (w.cast.hit.has(t)) continue;
      if (sight?.blocked && sight.blocked([w.x, w.y + 1.0, w.z], [t.x, yOf(t) + 1.0, t.z])) continue;   // 家の壁などの向こうへは届かない
      w.cast.hit.add(t);
      curseHit(t, w, C);
    }
    return w.r >= w.range;
  }
  /** 衝撃波が人に当たった：闇の傷（楯でも半分通る）・吹き飛ばす・呪いを溜める（楯で受けたら半分。回避で避ける） */
  function curseHit(t, w, C) {
    const owner = w.cast.owner;
    damage(t, C.damage, owner, { fromX: w.x, fromZ: w.z, kind: 'curse', power: 'h', physical: false });
    const r = lastHit;
    if (!r || r.broke) return;   // 避けた（回避・無敵）
    if (t.alive && !r.guarded && !r.steady && !(t.lying > 0)) blowFrom(t, w.x, w.z, C.push, owner);
    if (t.alive) afflict(t, 'curse', ELEMENTS.curse.wave * (r.guarded ? 0.5 : 1), owner);
    emit('curseHit', { fighter: t, by: owner, guarded: r.guarded });
  }

  /** 近接の当たり判定：間合いと角度に入っている、ほかの全員に当たる */
  function meleeHit(f, w, quiet = false) {
    const fy = yOf(f);
    let hits = 0, landed = null;
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden || t.submerged) continue;   // submerged：潜潮で水に沈んでいる
      if (kin(f, t)) continue;   // クリーチャー同士は当たらない（鎖童の重りを振り回しても、仲間には当たらない）
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
      if (d > w.reach + hitRadius(t)) continue;
      if (Math.abs(yOf(t) - fy) > 1.6) continue;
      if (d > 0.6 && angleTo(f.yaw + (w.face || 0), dx, dz) > w.arc / 2) continue;   // face：当たる向き（巖嶽槍王の石突は真後ろ）
      // 耕屍の鍬（クリーチャー。data.js の CREATURES の drain）：楯・防禦で受けた相手は、鍬で引っ掛けられてスタミナを大きく削られる（尽きると崩れる）
      if (w.drain && t.guarding && angleTo(t.yaw, f.x - t.x, f.z - t.z) <= COMBAT.guardArc / 2) { spendStamina(t, w.drain); emit('hooked', { fighter: f, target: t }); }
      // impact：ひるませる強さ（耕屍の強攻撃はヘビーアーマーでもひるむ）・grab：楯では受けられない（耕屍の拘束攻撃）
      damage(t, w.damage, f, { pierce: w.guardPierce, fromX: f.x, fromZ: f.z, power: w.power || 'l', impact: w.impact, grab: !!w.grab, breaks: w.breaks || 0 });
      const res = lastHit;
      if (res && (res.amount > 0 || res.guarded)) (landed ||= []).push(t);   // 当たった・受けられた（避けられたのは入れない）
      if (f.creature && w.windup !== undefined && (w.bleed || w.chain || w.blow || w.slam || w.grab || w.sit || w.burn)) clawEffects(f, t, w, res);   // 耕屍の技の効き目（sit：處刑人の蹴擊・burn：紅炬の松明）
      // 誦屍の本・黑叉の押出（2026-12-14）：push m 押し返す（よろめく。pushStun 秒動けない・pushTime 秒で押されきる。楯の上からも押す）
      if (w.push && t.alive && res && !res.just && !res.steady) knock(t, f.x, f.z, w.push, w.pushStun ?? 0.35, w.pushTime ?? 0.5);
      if (!res?.just) enchantHit(t, f, w.damage, f.x, f.z);   // 纏（属性強化）：武器に纏った属性の傷と溜まり（ジャストガードされたら無し）
      if (w.onHit && t.alive) w.onHit(t, res);   // 英雄の技の効き目（game/hero-moves.js：溜まり・浮かせる・引き寄せる・崩す・コンボの締め）
      hits++;
    }
    // 木の物（扉・タンス・ベッド・木。game/wood.js）：前にあれば削る・壊す
    const woodHits = wood ? woodStrike(f, w) : 0;
    // 振り終わり：誰にも当たらなければ、前に木の幹や壁があるか（当たった音を変える）
    let blocked = woodHits > 0;
    if (!hits && !blocked) {
      const yaw = f.yaw * DEG, r = w.reach * 0.75;
      const bx = f.x - Math.sin(yaw) * r, bz = f.z - Math.cos(yaw) * r;
      blocked = (f.y === undefined || f.y > heightAt(bx, bz) - 2.5) && !obstacles.isFree(bx, bz, 0.15, true);   // 地下では地上の物に当てない
    }
    if (!quiet) emit('strike', { fighter: f, weapon: f.weapon, hits, blocked });   // quiet：チェーンソーの 2 回目からの一削り（振り終わりの音は鳴らさない）
    // 手応えとつなぎ（2026-12-28。英雄の近接）：当てた一瞬、当てた人の動きを止め（_stop。見た目は hitStop を聞いた所で止める）、
    // 当てた攻撃は戻りを回避・防禦で切れるようにする（landed）
    if (landed && !f.creature) {
      if (f.action?.kind === 'attack') f.action.landed = true;
      f._stop = ASSIST.stop;
      emit('hitStop', { fighter: f, targets: landed, time: ASSIST.stop });
    }
  }
  /** つなぎ（2026-12-28）：当てた攻撃の戻り（最後の当たりから ASSIST.cancel 秒たった後）か。そうなら回避・防禦で切れる */
  function cancelable(f) {
    const a = f.action;
    if (a?.kind !== 'attack' || !a.landed || f.creature) return false;
    const last = a.tech ? (a.n >= a.tech.hits.length ? a.tech.hits[a.tech.hits.length - 1] : Infinity) : attackStats(f.weapon, a.heavy).windup;
    return a.t >= last + ASSIST.cancel;
  }

  /**
   * 木の物を削る・壊す（2026-12-12。game/wood.js）：扉・タンス・ベッドは breaks の技か、回っているチェーンソー（傷 × WOOD.saw）でだけ。
   * 木はどの近接の一撃でも、その傷だけ削れる。壊れたら woodBreak（親でも子でも、聞いた所が wood.mark で壊れた形にする）、削れただけなら woodHit。
   * 返り値：当たった物の数
   */
  function woodStrike(f, w) {
    const heavy = w.breaks || (w.saw ? (w.damage || 0) * WOOD.saw : 0);
    const res = wood.strike(f, yOf(f), w, heavy, w.damage || 0);
    for (const r of res) {
      const it = r.item;
      const dx = it.x - f.x, dz = it.z - f.z, l = Math.hypot(dx, dz) || 1;
      const e = { kind: it.kind, id: it.id, type: it.type, by: f, dx: dx / l, dz: dz / l, x: it.x, z: it.z, y: it.y, saw: !!w.saw };
      if (r.broken) {
        if (it.kind === 'spot') ejectFrom(it.ref, f);
        wood.mark(it.kind, it.id, e);
        emit('woodBreak', e);
      } else emit('woodHit', e);
    }
    return res.length;
  }
  /** 壊されたタンス・ベッド：隠れていた人を放り出し（尻もち）、WOOD.eject 秒無防備に。そこへ入ろうとしていた・探していた人の動きは止める */
  function ejectFrom(spot, by) {
    for (const t of fighters) {
      const a = t.action;
      if (a?.spot === spot && (a.kind === 'hideIn' || a.kind === 'hideOut' || a.kind === 'search' || a.kind === 'drag')) t.action = null;
    }
    const v = spot.occupant;
    if (!v) return;
    hiding?.drop(v);
    spot.occupant = null;
    v.action = null; v.guarding = false;
    resetStance(v);
    sitDown(by, v, { sit: 0.4 });
    v.helpless = Math.max(v.helpless || 0, WOOD.eject);
    emit('woodEject', { fighter: v, by, spot });
  }

  /**
   * 處刑人のチェーンソー（2026-12-11。Claude の案）：grind＝[始め, 終わり, 間の秒]。その間、間の秒ごとに 1 回ずつ削る（当たった人は毎回ひるみ直す＝
   * 刃から逃げにくい。楯で受けると毎回スタミナが減る）。最後の一削りだけ blow（吹き飛ばし。今は使っていない）。振る音（strike）は最初の一削りだけ。
   * 2026-12-12：エンジンが切れたら、そこで削るのをやめる（sawRuns）
   */
  function grindStep(f, a, M) {
    const [g0, g1, gap] = M.grind;
    const n = Math.max(1, Math.round((g1 - g0) / gap) + 1);   // 削る回数
    a.ground = a.ground || 0;
    while (a.ground < n && a.t >= g0 + a.ground * gap) {
      if (a.ground > 0 && !sawRuns(f, M)) { a.ground = n; return; }   // 削っている途中でエンジンが切れた
      const last = a.ground === n - 1;
      if (!M._tick) {   // 一削りの技（使い回す。blow は最後の一削りだけ）。saw：回っているチェーンソー（木の物を削る。game/wood.js）
        M._tick = { ...M, blow: 0, grind: null, saw: true };
        M._last = { ...M, grind: null, saw: true };
      }
      meleeHit(f, last ? M._last : M._tick, a.ground > 0);
      a.ground++;
      if (f.action !== a || !f.alive) return;
    }
  }

  // ---- 紅炬の火（2026-12-14。利用者の指示「松明を口元に構え、火を吹く」。燎原・叩きつけの火の粉は Claude の案） ----
  /** f の口から t までの間に、壁・家・木の幹が無いか（炎は物を抜けない。地下では地上の物を見ない） */
  function fireClear(f, t) {
    const n = Math.max(1, Math.ceil(Math.hypot(t.x - f.x, t.z - f.z) / 0.6));
    for (let i = 1; i < n; i++) {
      const u = i / n, x = f.x + (t.x - f.x) * u, z = f.z + (t.z - f.z) * u;
      if ((f.y === undefined || f.y > heightAt(x, z) - 2.5) && obstacles.isFree(x, z, 0.05, true) === false) return false;
    }
    return !wallBetween(f.x, f.z, t.x, t.z, yOf(t) + 1.1, f);   // 光壁・岩壁も止める
  }
  /**
   * 火吹き・燎原：fire＝[吹き始め, 吹き終わり, 間の秒]。間の秒ごとに、口の前の扇（range m・左右 half 度）を炎が通る。
   * 燎原は turn＝[始め, 終わり] 度だけ、吹きながら体ごと左から右へ振る（動きの胸の向きと同じ。ゲームの向きは f.yaw − 振った角度）。
   * 炎に入った相手は、その技の中で初めての一回だけ elementHit（ひるむ・楯で半分）。後は燃える傷だけ（ひるまないので、逃げられる）。
   * 回避の当たらない時間・無敵の間は燃えない。間の 2 回に 1 回、扇の中の草・木に火が移る
   */
  function breathStep(f, a, M) {
    const [b0, b1, gap] = M.fire;
    if (a.t < b0) return;
    const n = Math.floor((Math.min(a.t, b1) - b0) / gap + 1e-6) + 1;   // 今までに吹いた数
    a.puffs = a.puffs || 0;
    while (a.puffs < n) {
      const u = (a.puffs * gap) / Math.max(1e-6, b1 - b0);
      const turn = M.turn ? M.turn[0] + (M.turn[1] - M.turn[0]) * Math.min(1, u) : 0;
      breathPuff(f, a, M, f.yaw - turn, a.puffs);
      a.puffs++;
      if (f.action !== a || !f.alive) return;
    }
  }
  function breathPuff(f, a, M, yaw, i) {
    const fy = yOf(f), seen = a.burned || (a.burned = new Set());
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden || kin(f, t)) continue;
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
      if (d > M.range + hitRadius(t) || Math.abs(yOf(t) - fy) > 2) continue;
      if (d > 0.5 && angleTo(yaw, dx, dz) > M.half) continue;
      if (!fireClear(f, t)) continue;
      if (!seen.has(t)) {   // 初めて炎に入った：ひるむ一撃
        seen.add(t);
        elementHit(t, f, 'fire', M.damage, M.burn, { fromX: f.x, fromZ: f.z, kind: 'flame' });
        continue;
      }
      // 続けて炎の中：燃える傷だけ（ひるまない）。回避で抜けている間・無敵の間は燃えない。楯で前から受けると半分
      const ta = t.action;
      if (t.invuln > 0 || t.aura?.kind === 'thunder') continue;
      if (ta?.kind === 'dodge') { const dd = DODGE[t.weight]; if (ta.t >= dd.invuln[0] && ta.t <= dd.invuln[1]) continue; }
      const k = guardsFront(t, f.x, f.z) ? ELEMENTS.guardPass : 1;
      burnHurt(t, (M.damage * (f.stats?.attack || 1) * t.armor * k) / t.stats.defense, f);
      if (!t.alive) continue;
      t.hitFlash = 0.15;
      slip(t, f);
      afflict(t, 'fire', M.burn * k, f);
    }
    // 草・木に火が移る（扇の真ん中の線の上、口から 1.5 m 先から先まで）
    if (flammable && i % 2 === 0) {
      const r = 1.5 + ((i >> 1) % 3) * ((M.range - 1.5) / 2), rad = yaw * DEG;
      const spot = flammable(f.x - Math.sin(rad) * r, f.z - Math.cos(rad) * r);
      if (spot) kindle(spot, fy, f);
    }
  }
  /**
   * 強擊の二段目（紅炬）：松明を前の地面へ叩きつける。落ちた所（前 fwd m）のまわり r m に火の粉が散って、炎の傷（楯で半分）・
   * 少し燃える・火炎が溜まる・push m よろめいて下がる。まわりの草・木に火が移る
   */
  function torchFlare(f, F) {
    const rad = f.yaw * DEG, fy = yOf(f);
    const cx = f.x - Math.sin(rad) * F.fwd, cz = f.z - Math.cos(rad) * F.fwd;
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden || kin(f, t)) continue;
      if (Math.hypot(t.x - cx, t.z - cz) > F.r + hitRadius(t) || Math.abs(yOf(t) - fy) > 1.6) continue;
      if (elementHit(t, f, 'fire', F.damage, F.burn, { fromX: cx, fromZ: cz, kind: 'flame', power: 'h' }) && t.alive && F.push) knock(t, cx, cz, F.push, 0.5, 0.45);
    }
    if (flammable) {
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2, spot = flammable(cx + Math.cos(ang) * F.r * 0.7, cz + Math.sin(ang) * F.r * 0.7);
        if (spot) kindle(spot, fy, f);
      }
    }
    emit('torchSlam', { fighter: f, x: cx, y: fy, z: cz, r: F.r });
  }

  // ---- 處刑人のエンジン（2026-12-12。利用者の指示「エンジンをかけるボタンを用意してください。エンジンをかけるのにエネルギーを1必要とします。
  //   エンジンは時間制限があって越えると勝手に切れてしまいます」。前の咆哮は利用者の了承で無くした） ----
  //   f.engine：エンジンが切れるまでの残りの秒（0 なら切れている）。數は data.js の CREATURES.headsman.engine
  /** チェーンソーが回っているか：エンジンがかかっている・その技の間だけ回る（revs。轟回） */
  function sawRuns(f, M) { return !!M?.revs || f.engine > 0; }
  /** エンジンをかける（點火の技の windup 秒）。かかっている間なら、残りが time 秒に戻る */
  function igniteSaw(f) {
    const E = CREATURES[f.creature]?.engine;
    if (!E?.time) return;
    const again = f.engine > 0;
    f.engine = E.time;
    emit('engineOn', { fighter: f, again });
  }
  /** エンジンが切れている間のチェーンソーの一撃（削らない。傷と楯のスタミナは engine.off）。技ごとに 1 つ作って使い回す */
  function dullCut(f, M) {
    const O = CREATURES[f.creature]?.engine?.off || {};
    return M._off || (M._off = { ...M, grind: null, blow: 0, damage: O.damage ?? M.damage, drain: O.drain ?? M.drain });
  }
  /** 轟回などで前へ進む間：前（体の幅）の gap m 以内に人がいれば true（そこで止まって削る。押し込まない） */
  function blockedAhead(f, gap) {
    const rad = f.yaw * DEG, fx = -Math.sin(rad), fz = -Math.cos(rad), fy = yOf(f);
    for (const t of fighters) {
      if (t === f || !t.alive || t.hidden) continue;
      const dx = t.x - f.x, dz = t.z - f.z, ahead = dx * fx + dz * fz;
      if (ahead > 0 && ahead < gap + hitRadius(t) && Math.abs(dx * fz - dz * fx) < 0.8 && Math.abs(yOf(t) - fy) < 1.6) return true;
    }
    return false;
  }

  /**
   * 矢を放つ。power：引いた割合（0〜1）。opts：yaw 横へ回す度・mul 傷の倍率・
   *   天翔弓聖の技（2026-12-30 の 12 回目）：at この相手へ向ける（疾風の締め・bot の宙からの矢）・pitch 見る向きの代わりの上下の度（宙から前の下へ）・
   *   lift 矢の出る所を上げる m（浮いた体の高さ）・el と buildup 当たると属性を溜める・wind 風の矢（見た目）
   */
  const WIND_ARROW_STAY = 1.2;   // 風の矢が刺さってから消えるまでの秒
  function fire(f, w, power, opts = null) {
    const yaw = f.yaw * DEG, pitch = (opts?.pitch != null ? opts.pitch : f.pitch || 0) * DEG, up = opts?.lift || 0;
    // 貫く矢（f.pierceArrow が付いているときの 1 本）：人も木も壁も貫く（傷 2 倍・防禦できない。速く飛ぶ）。
    // 前は鷹目で使った。2 回目で弓兵の必殺技「颶風一矢」の大きな矢に使う
    const piercing = !!f.pierceArrow;
    f.pierceArrow = false;
    const H = PIERCE_ARROW;
    const speed = w.speed * (0.45 + 0.55 * power) * (piercing ? H.speed : 1);
    let dir = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    // 捕捉している時（2026-12-28。利用者が選んだ）：相手の胸へ。走っている相手には着く頃に居る所、落ちる分は上へ足す。
    // 捕捉していなければ、今までどおり見ている向きへまっすぐ
    const lockT = opts?.at && opts.at.alive && !opts.at.hidden ? opts.at : lockShot(f, ASSIST.bowRange);
    if (lockT) {
      const sx = f.x + dir[0] * 0.5, sy = yOf(f) + 1.5 + up, sz = f.z + dir[2] * 0.5;
      let q = shotPoint(lockT, 0), T = 0;
      for (let i = 0; i < 2; i++) { T = Math.hypot(q.x - sx, q.z - sz) / speed; q = shotPoint(lockT, T); }
      const ax = q.x - sx, az = q.z - sz, ay = q.y - sy + (piercing ? 0 : 0.5 * COMBAT.gravity * T * T), al = Math.hypot(ax, ay, az) || 1;
      dir = [ax / al, ay / al, az / al];
    }
    // 広げて放つ（天翔弓聖の天翔射。opts.yaw 度だけ横へ回す）
    if (opts?.yaw) {
      const r = opts.yaw * DEG, cs = Math.cos(r), sn = Math.sin(r);
      dir = [dir[0] * cs + dir[2] * sn, dir[1], -dir[0] * sn + dir[2] * cs];
    }
    const p = {
      owner: f,
      x: f.x + dir[0] * 0.5, y: yOf(f) + 1.5 + up, z: f.z + dir[2] * 0.5,
      vx: dir[0] * speed, vy: dir[1] * speed, vz: dir[2] * speed,
      el: opts?.el || null, buildup: opts?.buildup || 0, wind: !!opts?.wind,
      damage: w.damage * (0.35 + 0.65 * power) * (piercing ? H.damage : 1) * (opts?.mul ?? 1),
      power: piercing || power >= 0.9 ? 'h' : 'l',   // 引き切った矢は重い一撃
      life: piercing ? H.life : 5,
      pierce: piercing, struck: piercing ? new Set() : null,   // 貫く矢：当たった人（同じ人には 1 度だけ）
      x0: f.x + dir[0] * 0.5, y0: yOf(f) + 1.5 + up, z0: f.z + dir[2] * 0.5,   // 放った所（貫く矢が最初の一歩で通り抜けた壁にも穴を開ける）
      stuck: 0,               // 刺さってからの時間（見た目用。刺さった矢は少し残す）
      id: Math.random(),
    };
    projectiles.push(p);
    emit('fire', { fighter: f, projectile: p });
  }

  /**
   * 水鏡・天水鏡で返す（2026-12-29。game/hero-arts.js）：飛ぶ物 o（矢・飛ぶ奇跡）を、撃った人の胸へ向け直す。返した物は、返した人の物になる
   * （撃った人に当たる。返した人には当たらない）。撃った人がいなければ、来た向きへ戻す
   */
  function returnShot(o, by, how) {
    const from = o.owner, sp = Math.hypot(o.vx, o.vy, o.vz) || 20;
    let dx = -o.vx, dy = -o.vy, dz = -o.vz;
    if (from && from.alive && from !== by) { dx = from.x - o.x; dy = yOf(from) + 1.2 - o.y; dz = from.z - o.z; }
    const l = Math.hypot(dx, dy, dz) || 1;
    o.vx = (dx / l) * sp; o.vy = (dy / l) * sp + (o.straight || o.kind === 'fireball' || o.kind === 'thunder' ? 0 : COMBAT.gravity * (l / sp) * 0.5); o.vz = (dz / l) * sp;
    o.owner = by;
    if (o.target !== undefined) o.target = from && from.alive ? from : null;   // 聖火彈：返した先を追う
    if (o.struck) o.struck.clear();
    if (typeof o.life === 'number') o.life = Math.max(o.life, l / sp + 0.6);
    o.galeBy = null;
    o.reflected = true;
    heroArts.parry(by, null, how, false);
    emit('shotReturned', { fighter: by, by: from, x: o.x, y: o.y, z: o.z, projectile: o.kind === 'fireball' || o.kind === 'thunder' ? undefined : o, spell: o.kind === 'fireball' || o.kind === 'thunder' ? o : undefined });
  }
  /** 旋風でそらす：飛ぶ物 o の向きを、旋風の人 g から外れる横向きへ曲げる（少し遅くなる） */
  function turnAside(o, g) {
    const sp = Math.hypot(o.vx, o.vz) || 1;
    const ax = o.x - g.x, az = o.z - g.z, al = Math.hypot(ax, az) || 1;
    // 渦の向き（反時計回り）に流しながら、外へ
    const tx = -az / al, tz = ax / al;
    const side = tx * o.vx + tz * o.vz >= 0 ? 1 : -1;
    const nx = tx * side * 0.8 + (ax / al) * 0.6, nz = tz * side * 0.8 + (az / al) * 0.6, nl = Math.hypot(nx, nz) || 1;
    o.vx = (nx / nl) * sp * 0.6; o.vz = (nz / nl) * sp * 0.6;
  }

  function stepProjectile(p, dt) {
    // 斧屍の手斧は、拾うまで残る。天翔弓聖の風の矢（el 'wind'）は刺さって 1.2 秒で風にほどけて消える
    //   （矢は 1 本で描画命令が 3〜4 つ。凌雲・天翔射は矢が多く、6 秒残すと描画命令が 30 ほど増えた）
    if (p.stuck) { p.stuck += dt; return p.kind === 'axe' ? axeOnGround(p) : p.stuck < (p.el === 'wind' ? WIND_ARROW_STAY : 6); }
    p.life -= dt;
    if (p.life <= 0) return false;
    const ox = p.x, oz = p.z;
    if (!p.straight) p.vy -= COMBAT.gravity * dt;   // 嵐の大矢（颶風一矢）はまっすぐ飛ぶ
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    // 光壁（奇跡）に当たると、壁が受け止める（貫く矢は通り抜ける）
    if (!p.pierce && walls.length) {
      const w = wallBetween(ox, oz, p.x, p.z, p.y, p.owner);
      if (w) {
        hitWall(w, p.damage * (p.owner ? p.owner.stats.attack : 1), p.owner, ox, oz);
        emit('projectileBlocked', { projectile: p, wall: w });
        if (p.kind === 'axe') { p.x = ox; p.z = oz; p.y = floorAt(ox, oz, p.y) + 0.05; p.vy = 0; p.stuck = 1e-4; p.dropped = true; return true; }   // 手斧は壁の前に落ちる（拾える）
        return false;
      }
    }
    // 旋風（弓兵の操）：ふつうの矢はそらされて、誰にも当たらない（貫く矢・嵐の大矢はそらせない）
    if (!p.pierce && !p.deflected) {
      const tw = heroArts.twisterAt(p.x, p.y, p.z, p.owner);   // 龍卷の竜巻の中を通る矢も
      const g = ctrl.galeAt(p.x, p.y, p.z, p.owner) || tw?.owner;
      if (g) {
        p.deflected = true;
        turnAside(p, tw || g);
        p.vy = Math.abs(p.vy) * 0.3 + 2;
        emit('galeDeflect', { fighter: g, x: p.x, y: p.y, z: p.z, projectile: p });
        return true;
      }
    }
    // 咆焔（紅焔鎚王の特殊。2026-12-30）：雄叫びの炎の中へ飛んで来た矢は燃え落ちる（嵐の大矢・手斧は燃えない）
    if (!p.storm && !p.deflected && p.kind !== 'axe') {
      const g = heroArts.burns(p.x, p.y, p.z, p.owner);
      if (g) { emit('fireArt', { fighter: g, art: 'roar', phase: 'burnShot', x: p.x, y: p.y, z: p.z }); return false; }
    }
    // 人に当たる：線分（前の位置 → 今の位置）と、体の円柱
    for (const t of fighters) {
      if (p.deflected) break;   // 水の衣に弾かれた矢は、もう誰にも当たらない
      if (t === p.owner || !t.alive || (t.hidden && !p.pierce) || t.submerged) continue;   // submerged：潜潮で水に沈んでいる（矢は上を通る）   // 隠れている人には当たらない（貫く矢は、隠れ場所ごと貫く）
      if (p.kind === 'axe' && kin(p.owner, t)) continue;   // 斧屍の手斧は、ほかのクリーチャーに当たらない（クリーチャー同士は争わない）
      const g = yOf(t), wide = p.width || 0;
      if (p.y < g - wide * 0.5 || p.y > g + stanceShape(t).height + wide * 0.5) continue;   // しゃがむ・伏せると体が低い（嵐の大矢は太い）
      const sx = p.x - ox, sz = p.z - oz, len2 = sx * sx + sz * sz || 1e-6;
      const k = Math.max(0, Math.min(1, ((t.x - ox) * sx + (t.z - oz) * sz) / len2));
      const lx = ox + sx * k - t.x, lz = oz + sz * k - t.z;
      if (Math.hypot(lx, lz) <= hitRadius(t) + wide) {
        // 水鏡・天水鏡（2026-12-29）：矢は撃った人へ返す（嵐の大矢は返せない）。手斧は足もとへ落とす
        const rf = !p.storm ? heroArts.reflects(t, ox, oz) : null;
        if (rf) {
          if (p.kind === 'axe') { p.x = t.x; p.z = t.z; p.y = floorAt(t.x, t.z, p.y) + 0.05; p.vx = p.vz = p.vy = 0; p.stuck = 1e-4; p.dropped = true; heroArts.parry(t, null, rf, false); return true; }
          returnShot(p, t, rf);
          return true;
        }
        // 水の衣（大海嘯の後）：ふつうの矢は弾く（跳ね返って落ちる。誰にも当たらない）。貫く矢・嵐の大矢は弾けない（傷は半分）
        if (!p.pierce && t.aura?.kind === 'water') {
          p.deflected = true;
          p.vx = -p.vx * 0.25 + (Math.random() - 0.5) * 6; p.vz = -p.vz * 0.25 + (Math.random() - 0.5) * 6; p.vy = 3 + Math.random() * 2;
          emit('deflect', { target: t, x: p.x, y: p.y, z: p.z, projectile: p });
          return true;
        }
        if (p.pierce) {   // 貫く矢：当たっても止まらず、次の人へ
          if (p.struck.has(t)) continue;
          p.struck.add(t);
          damage(t, p.damage, p.owner, { fromX: ox, fromZ: oz, kind: p.storm ? 'ult' : 'arrow', power: p.power, pierce: 1, through: true, physical: !p.storm });
          // 嵐の大矢：矢の道から横へ吹き飛ばす
          if (p.storm && t.alive && p.push) { const ll = Math.hypot(lx, lz) || 1; knock(t, t.x + (lx / ll) * 2, t.z + (lz / ll) * 2, p.push, 1.0, 0.8); }
          if (p.storm && t.alive) afflict(t, 'wind', ULT_SPECS.archer.arrow.buildup ?? 100, p.owner);   // 嵐の大矢：崩を溜める（③-1）
          else enchantHit(t, p.owner, p.damage, ox, oz);
          emit('projectileHit', { projectile: p, target: t, through: true });
          continue;
        }
        if (p.kind === 'axe') { axeHit(p, t, ox, oz); return true; }   // 斧屍の手斧：当たった後は足もとへ落ちて、拾われるのを待つ
        damage(t, p.damage, p.owner, { fromX: ox, fromZ: oz, kind: 'arrow', power: p.power });
        // 天翔弓聖の三連・天翔射（2026-12-30 の 12 回目）：当たると属性（風＝崩）を溜める（楯で受けたら半分）
        if (p.el && p.buildup && t.alive && lastHit && !lastHit.just) afflict(t, p.el, p.buildup * (lastHit.guarded ? 0.5 : 1), p.owner);
        enchantHit(t, p.owner, p.damage, ox, oz);   // 纏（属性強化）：矢にも属性
        emit('projectileHit', { projectile: p, target: t });
        return false;
      }
    }
    // 貫く矢：木・壁・床は通り抜ける（建物に穴が開くのは、建物を壊す仕組みを作るとき）。地面と外周では消える
    // （地下の洞窟の中では、地面ではなく洞窟の床で消える。前は地面の高さで見ていたので、洞窟の中ではすぐ消えていた）
    if (p.pierce) return p.y > floorAt(p.x, p.z, p.y) && Math.hypot(p.x, p.z) <= match.areaRadius + 0.5;
    // 外周の柵（と、その上の見えない壁）：柵の高さまでなら柵に刺さり、それより上は落ちて消える
    if (Math.hypot(p.x, p.z) > match.areaRadius + 0.5) {
      if (p.y < heightAt(p.x, p.z) + 10) { p.stuck = 1e-6; emit('projectileStuck', { projectile: p }); return true; }
      return false;
    }
    // 地面や木の幹に刺さる
    // （地上の木の幹には、地上を飛ぶ矢だけが刺さる。地下の洞窟の中では刺さらない）
    if (p.y <= floorAt(p.x, p.z, p.y) || shotBlocked(p.x, p.z, 0.05, p.y)) {
      p.stuck = 0.0001;
      emit('projectileStuck', { projectile: p });
    }
    return true;
  }

  return {
    projectiles,
    walls,
    spells,    // 飛ばす奇跡（見た目は render/miracle-fx.js）
    fires,     // 地面の火（火炎の人が草・木に触れて火が移った所）
    strikes,   // 天光柱の 1 本ずつ
    on(type, fn) { (listeners[type] ||= []).push(fn); },
    /** マルチ（2026-12-03）：全部の知らせを受ける（親が子へ送る。net/net-host.js）。replay：子の側で、親から届いた知らせを流す（net/net-guest.js） */
    tap(fn) { taps.push(fn); },
    replay(type, data) { (listeners[type] || []).forEach((fn) => fn(data)); },
    /** ほかの部品の知らせを、戦いの知らせとして出す（子へも届く。game/creatures.js の召喚・崩れる。2026-12-05） */
    notify: emit,
    /** 大きい体（籠屍）から押し出す（この iPad の自分は、操作の位置を写した後に match-session.js から呼ぶ。人が動かさない体は update が押す） */
    bodyBlock,
    // 属性の当たり・状態異常を溜める・吹き飛ばす（計算の試験と、③-2 の操の技から使う）
    afflict, elementHit, knock, criticalWound, guardBreak, armorOf,

    /**
     * 1 人分の入力を受ける（毎フレーム、移動の後に呼ぶ）
     * @param {{attack: boolean, left?: boolean, guard?: boolean, dodge?: boolean, shield?: boolean, moveX?: number, moveY?: number}} input
     *   attack（右手）・left（左手。古い名前の guard でもよい）・dodge は押している間 true。moveX（右）・moveY（前）は回避の向き（移動スティック）
     */
    control(f, input) {
      if (!f.alive) { f.guarding = false; return; }
      let w = WEAPONS[f.weapon];
      // コントローラー（2026-12-03。input/gamepad.js）：左手の役目ごとに別のボタン（L1＝防禦・L2＝奇跡・十字キー左右＝持ち替え・R2＝強攻擊）。
      // R2 の強攻擊は、長柄（左手が薙拂）ならその技、技のある武器なら長押しを待たずにすぐ溜める（離すと放つ）。弓では何もしない
      // 英雄（2026-12-28 の 2 回目。game/kits.js）：攻擊＝通常・強擊（R2）＝強・副（楯擊ボタン・L2）・特殊（操ボタン・△）・防禦（左手ボタン・L1）は全員
      const K = kitOf(f);
      const padLeft = K ? input.padGuard : (f.left === 'guard' && input.padGuard) || (f.left === 'miracle' && input.padCast) || (f.left === 'switch' && input.padSwitch) || (f.left === 'heavy' && input.heavy);
      const heavyCharge = !K && !!input.heavy && f.left !== 'heavy' && !!techSetOf(f.weapon);
      const attackIn = !!input.attack || heavyCharge;
      const pressed = attackIn && !f._attackHeld;
      const released = !attackIn && f._attackHeld;
      const instant = pressed && heavyCharge && !input.attack;   // R2 だけで押した：すぐ溜める
      f._attackHeld = attackIn;
      // 左手ボタン：盾持ちは防御（押している間）、ほかは強攻撃、弓兵は近接武器との持ち替え
      const leftHeld = !!(input.left ?? input.guard) || !!padLeft;
      const leftPressed = leftHeld && !f._leftHeld;
      const leftReleased = !leftHeld && f._leftHeld;
      if (leftPressed) f._leftDownAt = clock;
      f._leftHeld = leftHeld;
      const dodgePressed = input.dodge && !f._dodgeHeld;
      f._dodgeHeld = !!input.dodge;
      const searchPressed = input.search && !f._searchHeld;
      f._searchHeld = !!input.search;
      const shieldPressed = input.shield && !f._shieldHeld;   // 楯攻撃ボタン（楯の技 guardAttack をすぐ出す）
      f._shieldHeld = !!input.shield;
      const ultPressed = input.ult && !f._ultHeld;            // 必殺ボタン（game/ultimate.js。PC は G）
      f._ultHeld = !!input.ult;
      const ctrlPressed = input.control && !f._ctrlHeld;      // 操ボタン（game/controls.js。PC は B）。英雄は特殊ボタン
      f._ctrlHeld = !!input.control;
      // 英雄の強擊・副（2026-12-28 の 2 回目）
      const heavyHeld = !!K && !!input.heavy;
      const heavyPressed = heavyHeld && !f._heavyHeld;
      f._heavyHeld = heavyHeld;
      const subIn = !!K && (!!input.shield || !!input.padCast);
      const subPressed = subIn && !f._subHeld;
      f._subHeld = subIn;
      // 奇跡（祓魔僧。左手ボタンで唱える）：替ボタンで次の奇跡へ（いつでも替えられる）。bot は唱える奇跡の名前（input.miracle）を渡す
      const swapPressed = input.swap && !f._swapHeld;
      f._swapHeld = !!input.swap;
      const swapBackPressed = input.swapBack && !f._swapBackHeld;   // 前の奇跡へ（コントローラーの十字キー上）
      f._swapBackHeld = !!input.swapBack;
      if (!K && f.left === 'miracle' && (swapPressed || swapBackPressed) && cycleMiracle(f, swapPressed ? 1 : -1)) emit('miracleSelect', { fighter: f, id: selectedMiracle(f) });
      const castWant = !K && f.left === 'miracle' && (leftPressed || !!input.miracle);
      if (input.viewYaw != null) f._viewYaw = input.viewYaw;   // 見ている向き（雷霆一閃は、体に戻った時のカメラの向きへ踏み込む）
      // 寄せ（2026-12-28）：捕捉している相手（自分は match-session.js・子は送られた番号）と、選ぶ時に先に見る向き
      // （スティックを倒していればその向き、倒していなければ見ている向き。bot は体の向き）。
      // bot は狙っている相手を寄せだけに使う（input.assist）。弓の狙いは前と同じく bot が自分で決める（少しぶれる。game/bot.js）
      f._lock = input.lockOn || null;
      f._assist = input.lockOn || input.assist || null;
      if (input.viewYaw != null) {
        const mx = input.moveX || 0, my = input.moveY || 0;
        f._aimStick = Math.hypot(mx, my) >= ASSIST.stick;
        f._aimYaw = f._aimStick ? input.viewYaw - Math.atan2(mx, my) / DEG : input.viewYaw;
      } else { f._aimYaw = null; f._aimStick = false; }
      // 致命攻撃をしている・されている・隠れる・出る・探す・引きずり出す間は、ほかのことはできない
      if (LOCKED.has(f.action?.kind)) { f.guarding = false; return; }
      // 無防備（崩し・雷痺など）：何もできない
      if (f.helpless > 0) { f.guarding = false; return; }
      // 泳いでいる間は、攻撃・防禦・回避・技能はできない（利用者の指示 2026-11-14：川は泳げる。game/swim.js）。していたことも止まる
      if (f.swimming) { f.guarding = false; if (f.action && f.action.kind !== 'dodge') f.action = null; return; }
      // 落ちている間（天坑の縦穴。game/fall.js）と、梯子に掴まっている間（教会の隠し扉。world/church.js）も、何もできない
      if (f.falling || f.ladder) { f.guarding = false; if (f.action && f.action.kind !== 'dodge') f.action = null; return; }   // 梯子に掴まっている間も
      if (f.stun > 0) { f.guarding = false; if (f.action?.kind === 'draw') f.action = null; return; }
      if (f.lying > 0) { f.guarding = false; return; }   // 吹き飛ばされて倒れている（耕屍の二撃目）
      // クリーチャーを操作している（2026-12-05。教練。③ で 1 號藥）：鍬の技だけ（creatureControl）
      if (f.creature) { creatureControl(f, input, { pressed, released, held: attackIn, ultPressed, ctrlPressed }); return; }
      // 必殺技（利用者の指示 2026-11-25）：1 つの試合で 1 回（延長戰でもう 1 回）。攻撃・溜め・弓を引いている途中からでも出せる。
      // 隠れている間・ひるんでいる間・回避の間・致命攻撃などの間は出せない（game/ultimate.js の canUlt）。出せなければ 'ultDenied' を知らせる
      if (ultPressed) {
        if (canUlt(f)) { startUlt(f); return; }
        emit('ultDenied', { fighter: f });
      }

      // 隠れている：ほかのことはできない（出るのは「出る」ボタン。game/hiding.js）。ただし背中を見せた相手がすぐ前にいれば、攻擊で飛び出して背刺
      // 英雄は、背刺を特殊ボタンで（2026-12-28 の 2 回目。利用者の指示「背刺は特殊攻撃だけ」）。攻擊ボタンは無防備な相手への致命攻撃だけ
      if (f.hidden) {
        f.guarding = false;
        if (K && ctrlPressed) { heroMoves.hiddenStab(f); return; }
        if (pressed) { const c = critical.find(f, K ? { back: false } : null); if (c) { critical.start(f, c.target, c.type); critGuard(f); critGuard(c.target); } }
        return;
      }
      // 壁裏隠れ：壁から離れるのは、「離壁」で離れたとき（攻撃を受けたとき・倒れたときも）と、背刺を取れる相手がいて攻擊を押したとき。
      // ほかの攻撃・左手・回避は、壁に隠れている間は何もしない
      if (f.cover) {
        f.guarding = false;
        if (K && ctrlPressed) { heroMoves.hiddenStab(f); return; }
        if (pressed) { const c = critical.find(f, K ? { back: false } : null); if (c) { critical.start(f, c.target, c.type); critGuard(f); critGuard(c.target); return; } }
        return;
      }
      // 姿勢：伏せる・起き上がる途中は何もできない。伏せているときは、攻撃・左手・回避を押すと起き上がる（その押下では何もしない）。
      // しゃがんでいれば、すぐ立って、そのまま攻撃・防御・回避する（game/stance.js）
      if (f.stanceT > 0) { f.guarding = false; return; }
      if (f.stance === 'prone') {
        if (pressed || leftPressed || dodgePressed || shieldPressed || ctrlPressed || heavyPressed || subPressed) setStance(f, 'stand');
        f.guarding = false;
        return;
      }
      if (f.stance === 'crouch' && (pressed || leftPressed || dodgePressed || shieldPressed || ctrlPressed || heavyPressed || subPressed || (leftHeld && (K || f.left === 'guard')))) setStance(f, 'stand');
      // 探す：近くのベッドやタンスを開ける
      if (searchPressed && !f.action && acts) {
        const spot = hiding.nearest(f);
        if (spot && acts.startSearch(f, spot)) return;   // 開けて覗く動きの後で中が見える（game/hide-acts.js）
      }
      // 致命攻撃・背刺（game/critical.js。2026-12-05）：無防備な相手（崩し・雷痺・引きずり出された）か、背中を見せた相手が近くにいれば、攻擊ボタンで。
      // 崩しは自分の攻撃が当たって起きるので、攻撃の当たった後（戻りの途中）に押しても、戻りを取りやめて入れる
      if (pressed && (!f.action || f.action.kind === 'draw' || struck(f.action)) && tryCritical(f)) return;

      // 奇跡を唱える（祓魔僧）：何もしていないときだけ。唱える動きの間は動けず、効き目が出る前に攻撃を受けてひるむと途切れる
      if (castWant) {
        if (input.miracle) selectMiracle(f, input.miracle);
        const id = selectedMiracle(f);
        if (id && !f.action && miracleReady(f, id)) {
          f.action = { kind: 'miracle', t: 0, id, done: false };
          f.guarding = false;
          f.sprinting = false;
          emit('miracleCast', { fighter: f, id });
          return;
        }
        if (id && leftPressed && !f.action && !miracleReady(f, id)) emit('miracleNotReady', { fighter: f, id });   // 待ち時間の間に押した（音で知らせる）
      }

      // 回避：移動スティックの向きへ（倒していなければ後ろへ）。行動中（弓を引いている途中は除く）はできない
      if (f.action?.kind === 'dodge') { f.guarding = false; return; }
      // 操（属性強化の 2 段目）：何もしていない時か、弓を引いている途中から。待ち時間の間は 'controlDenied'
      if (!K && ctrlPressed && hasControl(f)) {
        if (controlReady(f) && (!f.action || f.action.kind === 'draw')) {
          if (f.cover) cover?.exit(f);
          f.guarding = false;
          f.sprinting = false;
          interruptTech(f);
          ctrl.start(f);
          return;
        }
        emit('controlDenied', { fighter: f });
      }
      // 持ち替え（弓兵）：弓を引いている途中でも、すぐに持ち替える
      if (!K && f.left === 'switch' && leftPressed && f.sidearm && (!f.action || f.action.kind === 'draw')) {
        f.action = null;
        f.weapon = f.weapon === f.primary ? f.sidearm : f.primary;
        w = WEAPONS[f.weapon];
        emit('switch', { fighter: f, weapon: f.weapon });
      }
      const d = DODGE[f.weight] || DODGE.medium;
      const dodgeCost = d.stamina * STAMINA_USE.dodge;   // 回避のスタミナ（2026-12-05 から軽く。data.js の STAMINA_USE）
      // つなぎ（2026-12-28）：当てた攻撃の戻りは、回避で切れる
      if (dodgePressed && f.stamina >= dodgeCost * 0.5 && cancelable(f)) { interruptTech(f); f.action = null; f._stop = 0; }
      if (dodgePressed && K && (f.action?.kind === 'charge' || f.action?.kind === 'release') && f.stamina >= dodgeCost * 0.5) f.action = null;
      if (dodgePressed && (!f.action || f.action.kind === 'draw') && f.stamina >= dodgeCost * 0.5) {
        if (K) interruptTech(f);   // 回避で連擊の段は 1 段目へ戻る
        let mx = input.moveX || 0, my = input.moveY || 0;
        if (Math.hypot(mx, my) < 0.2) { mx = 0; my = -1; }
        const len = Math.hypot(mx, my);
        const rad = ((input.viewYaw ?? f.yaw) * Math.PI) / 180;   // プレイヤーは見ている向きから（スティックの向き）。bot は体の向きから
        const fx = -Math.sin(rad), fz = -Math.cos(rad), rx = Math.cos(rad), rz = -Math.sin(rad);
        // 雷の衣（雷霆一閃の後）：稲妻の姿で、遠くまで回避する
        const far = (f.aura?.kind === 'thunder' ? ULT_SPECS.sword.aura.dodge : 1) * (f.heavy > 0 ? EE.dodge : 1);   // 重い間は回避が短い
        f.action = { kind: 'dodge', t: 0, dirX: (fx * my + rx * mx) / len, dirZ: (fz * my + rz * mx) / len, moved: 0, dist: d.distance * far, bolt: far > 1 && f.aura?.kind === 'thunder' };
        f.guarding = false;
        spendStamina(f, dodgeCost);
        emit('dodge', { fighter: f });
        // 火炎：回避を続けて（間が EF.gap 秒以内で EF.dodges 回）転がると、火が消える
        if (f.blaze) {
          const B = f.blaze;
          B.dodges = clock - B.lastDodge <= EF.gap ? B.dodges + 1 : 1;
          B.lastDodge = clock;
          if (B.dodges >= EF.dodges) endBlaze(f, 'dodge');
          else emit('blazeDodge', { fighter: f, count: B.dodges, need: EF.dodges });
        }
        return;
      }

      // 楯の技（楯持ち。data.js の SHIELD_SKILLS・SHIELD_MOVES）：防禦の構えの間に攻擊ボタン＝楯擊、
      // 左手ボタンを短く（TECH.hold 秒より短く）押して離す＝楯押。押している間はいつもどおり防禦する（受けが遅れないように）
      const moves = !K && f.left === 'guard' && f.shield ? SHIELD_MOVES[f.shield] : null;
      if (moves && !f.action) {
        const tapped = leftReleased && clock - (f._leftDownAt ?? -9) < TECH.hold;
        const want = shieldPressed || (pressed && leftHeld) ? moves.guardAttack : tapped ? moves.tap : null;
        const S = want && SHIELD_SKILLS[want];
        if (S && f.stamina >= S.stamina * SA * 0.5) {
          spendStamina(f, S.stamina * SA);
          f.action = { kind: 'shield', t: 0, skill: S, name: want, hit: false };
          f.guarding = false;
          if (pressed) f._press = { at: clock, follow: false, used: true };   // この押下で通常攻撃・溜めを出さない（game/techniques.js）
          emit('shieldSkill', { fighter: f, skill: want });
          return;
        }
      }

      // 疾驅攻撃：全速力で走っている間の攻擊ボタン（data.js の DASH_ATTACKS・DASH）。威力が大きい反面、隙も大きい。
      // 振り始めに前へ滑り、動きの後は DASH.recover 秒動けない。全速力はここで終わる
      const dashTech = !K && w.kind === 'melee' && f.sprinting && DASH_ATTACKS[f.weapon];
      if (pressed && dashTech && !f.action && f.stamina >= DASH.stamina * SA * 0.5) {
        const T = { ...dashTech, dash: true, single: true, power: DASH.power, recover: DASH.recover, chain: dashTech.time, stamina: DASH.stamina };
        spendStamina(f, DASH.stamina * SA);
        f.action = { kind: 'attack', t: 0, hit: false, heavy: true, tech: T, name: 'dash', step: 0, charge: 0, n: 0, moved: 0 };
        f._press = { at: clock, follow: false, used: true };   // この押下で通常攻撃・溜めを出さない（game/techniques.js）
        f.guarding = false;
        f.sprinting = false;
        emit('swing', { fighter: f, heavy: true, tech: T });
        emit('dashAttack', { fighter: f });
        return;
      }
      if (K) {
        // 英雄の技（game/hero-moves.js）：特殊（押した時のスティックの向きで 4 つ）・通常・強・副
        const slot = input.specialSlot ?? specialSlot(input.moveX || 0, input.moveY || 0);
        heroMoves.control(f, { n: pressed, h: heavyPressed, hHeld: heavyHeld, s: subPressed, sp: ctrlPressed, slot, side: Math.sign(input.moveX || 0),
          mx: input.moveX || 0, my: input.moveY || 0, view: input.viewYaw ?? null });
        // つなぎ：当てた攻撃の戻りは、防禦（押した時）で切れる
        if (leftPressed && cancelable(f)) { interruptTech(f); f.action = null; f._stop = 0; }
        const was = f.guarding;
        f.guarding = leftHeld && !f.action && f.stamina > 0 && !(f.broken > 0);   // 全員が防禦できる（楯が無ければ武器で受ける）
        if (f.guarding && !was) {
          f._guardAt = clock;   // ジャストガードの時計
          interruptTech(f);     // 防禦で連擊の段は 1 段目へ
          if (f.char === 'archer' && f.sidearm && f.weapon !== f.sidearm) { f.weapon = f.sidearm; emit('switch', { fighter: f, weapon: f.weapon }); }
        }
        return;
      }
      if (w.kind === 'melee') {
        // 強攻撃（左手）を先に見る：両方押したときは重い方
        const heavy = f.left === 'heavy' && leftPressed;
        const a = attackStats(f.weapon, heavy);
        const cost = a.stamina * SA;
        // 技のある武器（片手劍・長劍）：短く押す＝通常攻撃、長押し＝溜め（game/techniques.js）。左手の強攻撃は今までどおり
        const set = techSetOf(f.weapon);
        if (set && !(heavy && !f.action)) {
          controlTech(f, set, input, clock, { pressed, released, held: attackIn, instant, spend: spendStamina, scale: SA, emit, crit: tryCritical });
        } else if ((pressed || heavy) && !f.action && f.stamina >= cost * 0.5) {
          f.action = { kind: 'attack', t: 0, hit: false, heavy };
          spendStamina(f, cost);
          emit('swing', { fighter: f, heavy });
        }
      } else {
        // 弓：押して引き、離して放つ
        if (pressed && !f.action && f.stamina >= w.stamina * SA * 0.5) f.action = { kind: 'draw', t: 0 };
        if (released && f.action?.kind === 'draw') {
          if (f.action.t >= w.minDraw) {
            fire(f, w, Math.min(1, f.action.t / w.drawTime));
            spendStamina(f, w.stamina * SA);
            f.action = { kind: 'release', t: 0 };
          } else {
            f.action = null;
          }
        }
      }
      // つなぎ（2026-12-28）：当てた攻撃の戻りは、防禦（押した時）で切れる
      if (leftPressed && f.left === 'guard' && f.shield && cancelable(f)) { interruptTech(f); f.action = null; f._stop = 0; }
      f.guarding = leftHeld && f.left === 'guard' && f.shield && !f.action && f.stamina > 0 && !(f.broken > 0);   // 防御できるのは盾だけ（武器では受けられない）。崩れている間はできない
    },

    update(dt) {
      clock += dt;
      for (const f of fighters) {
        // 動く速さ（狙う遠距離が、走っている相手の少し先を狙うのに使う。2026-12-28）：前のフレームからの動いた分をならす
        if (f._px != null && dt > 0) {
          const k = Math.min(1, dt * 8), vx = (f.x - f._px) / dt, vz = (f.z - f._pz) / dt, ok = Math.hypot(vx, vz) < 12;   // 置き直し（瞬間の移動）は使わない
          f._vx = (f._vx || 0) + ((ok ? vx : 0) - (f._vx || 0)) * k; f._vz = (f._vz || 0) + ((ok ? vz : 0) - (f._vz || 0)) * k;
        }
        f._px = f.x; f._pz = f.z;
        if (!f.alive) { if (f.boltForm || f.greatBow || f.lift) moves.cancel(f); f.aura = null; f.launch = null; f.pinned = 0; f.under = false; f.huggedBy = null; if (f.gale) ctrl.tick(f, dt); continue; }   // 倒れた：稲妻の姿・大弓・浮いた体（叢鬼の地中も）・纏う物を外す
        updateAura(f, dt);
        ctrl.tick(f, dt);   // 操の待ち時間・旋風の残り
        if (f.boltForm && f.action?.kind !== 'control' && f.action?.kind !== 'ult' && f.action?.kind !== 'art') f.boltForm = false;   // 雷步が途切れた（art：紫電劍聖の稲妻の特殊。途切れたら hero-arts.js の tick が戻す）   // 必殺技の後に纏う物（水の衣・雷の衣・岩の鎧・紅蓮の衣・光輪）と鷹の目
        if (f.pinned > 0) f.pinned = Math.max(0, f.pinned - dt);
        // 抱擁で抱えられている：抱えている叢鬼が技をやめた（致命攻撃を受けた・倒れた）なら放される
        if (f.huggedBy && (f.huggedBy.action?.hugged !== f || !f.huggedBy.alive)) { f.huggedBy = null; f.stun = Math.min(f.stun, 0.2); }
        if (f.under) f.lift = CREATURES[f.creature]?.burrow?.depth ?? 0;   // 叢鬼が地中にいる：頭だけを出したまま
        if (f.launch) {   // 打ち上げられた（見た目の高さ）
          const L = f.launch;
          L.t += dt;
          const u = Math.min(1, L.t / L.time);
          f.lift = L.h * 4 * u * (1 - u);
          if (u >= 1) { f.launch = null; f.lift = 0; }
        }
        updateStance(f, dt);
        updateReact(f, dt, shove);   // 重い被弾・よろめきで押されて下がる
        // 肩に乗っていた鎖童が倒れた・降りた：動けるようにする
        const rb = f.riddenBy;
        if (rb && (!rb.alive || rb.action?.kind !== 'ride' || rb.action.target !== f || rb.action.off >= 0)) { f.riddenBy = null; f.stun = Math.min(f.stun, 0.2); }
        f.stun = Math.max(0, f.stun - dt);
        f.hitFlash = Math.max(0, f.hitFlash - dt);
        if (f.helpless > 0) f.helpless = Math.max(0, f.helpless - dt);
        updateMiracles(f, dt);   // 奇跡の待ち時間と、加護・炎の残り（game/miracles.js）
        updateAilments(f, dt);   // 属性の溜まり・火炎・雷痺（利用者の指示 2026-11-18）
        fallHurt(f);             // 落ちた時の傷（2026-12-19）
        if (!f.alive) continue;
        if (!f.human) blinkFighter(f, dt);   // まばたき（bot・クリーチャー。閉じている間は目で気づけない。人は自分の画面が暗くなる。game/blink.js）
        // 耕屍の技で倒れた：倒れきったら起き上がる。吹き飛ばされた（二撃目）は仰向けから（blown の終わりの腰は supine_up の始めと同じ所）、
        // 叩きつけられた（強擊）はうつ伏せから（slam_v の終わりは prone_up の始めと同じ姿・同じ所）
        if (f.lying > 0) {
          f.lying -= dt;
          if (f.lying <= 0) {
            f.lying = 0;
            // 尻もち（處刑人の蹴擊。2026-12-12）は、立ち上がるまでが sit_v の 1 本の動き（getUp しない）
            const rise = f.lieRise === 'prone' ? 'prone' : f.lieRise === 'sit' ? null : 'supine';
            if (rise && !LOCKED.has(f.action?.kind) && !f.swimming && !f.falling) { f.action = null; getUp(f, rise, null, rise === 'supine' ? -CRITICAL.supineHip : 0); }
          }
        }
        // エネルギー（クリーチャーの必殺技のゲージ。2026-12-05）：時間で溜まる（data.js の CREATURES の energy）
        const EN = f.creature && CREATURES[f.creature]?.energy;
        if (EN && !(f.energy >= EN.max)) f.energy = Math.min(EN.max, (f.energy || 0) + dt / (EN.refill * (f.energyFast || 1)));   // energyFast：教練では早く溜まる
        // 處刑人のエンジン（2026-12-12）：time 秒で勝手に切れる
        if (f.engine > 0 && (f.engine -= dt) <= 0) { f.engine = 0; emit('engineOff', { fighter: f }); }
        // 斧屍の手斧（2026-12-11）：投げてから back 秒拾わなければ（川に落ちた・光壁に止められた・届かない所に刺さった）、腰の予備を出す
        if (f.axeOut && clock - f.axeOut.at >= (CREATURES[f.creature]?.axe?.back ?? 20)) {
          f.axeOut = null;
          for (let i = projectiles.length - 1; i >= 0; i--) if (projectiles[i].owner === f && projectiles[i].kind === 'axe') projectiles.splice(i, 1);
          emit('axeSpare', { fighter: f });
        }
        // 燃えている（淨炎）：少しずつ傷が増える。水に入ると消える
        if (f.burn) {
          if (f.swimming) { f.burn = null; emit('extinguish', { fighter: f }); }
          else {
            f.burn.left -= dt;
            burnHurt(f, f.burn.dps * dt);
            if (f.burn && f.burn.left <= 0) { f.burn = null; emit('extinguish', { fighter: f }); }
            if (!f.alive) continue;
          }
        }
        // スタミナ：走っている間（全速力はもっと）と、防禦を構えている間は減り続け、その間は戻らない（利用者の指示 2026-11-14）。
        // 防禦で受けた分も、今までどおり減る（damage）。走って使い切ると息が切れ、COMBAT.windedRecover まで戻るまで走れない（game/stance.js の canRun）
        const running = f.gait === 'run' && !f.action && !f.guarding;   // 防禦の構えで歩いているのは走りではない
        // 潜る（game/swim.js）：息と、潜っている深さを進める。息が尽きたら、ひとりでに浮く
        if (updateDive(f, dt) === 'gasp') emit('gasp', { fighter: f });
        const drain = (running ? (f.sprinting ? COMBAT.sprintStamina : COMBAT.runStamina) : 0) + (f.guarding ? COMBAT.guardHoldStamina : 0)
          + (f.swimming ? SWIM.stamina : 0);   // 泳いでいる間も減る（尽きると泳ぐのが遅くなる。game/swim.js）
        if (drain > 0) {
          spendStamina(f, drain * dt);
          if (running && f.stamina <= 0) f.winded = true;
        }
        f.staminaDelay -= dt;
        if (f.staminaDelay <= 0) f.stamina = Math.min(f.stats.maxStamina, f.stamina + COMBAT.staminaRegen * (f.wet > 0 ? EW.regen : 1) * dt);   // 濡れている間は戻りが鈍い
        if (f.winded && f.stamina >= COMBAT.windedRecover) f.winded = false;
        // 行動を進める
        const a = f.action;
        const w = WEAPONS[f.weapon];
        // 手応え（2026-12-28）：当てた一瞬は、攻撃の時計を止める（見た目の動きも止まるので、次の当たりの時刻がずれない）
        const held = f._stop > 0 && a?.kind === 'attack';
        if (f._stop > 0) f._stop -= dt;
        // ジャスト回避された人（2026-12-28 の 2 回目）：JUST.slowTime 秒の間、動きも歩きも遅い（JUST.slow 倍）
        const slowK = f.slowed > 0 ? JUST.slow : 1;
        if (f.slowed > 0) f.slowed = Math.max(0, f.slowed - dt);
        heroMoves.tick(f, dt);   // 特殊の待ち時間・飛びかかりの高さ
        if (a) {
          if (!held) a.t += dt * (a.rate || 1) * slowK;   // a.rate：ジャストガードの後の強化版は少し速い
          if (a.kind === 'attack') assistStep(f, a, dt);   // 寄せ：近い敵へ向いて踏み込む（2026-12-28）
          if (a.kit) {
            heroMoves.update(f, a, dt);   // 英雄の技（game/hero-moves.js）：飛びかかる・当たる・矢・次の段
          } else if (a.kind === 'attack' && a.tech) {
            // 疾驅攻撃：振り始めに前へ滑る（始めに速く、だんだん遅く）
            if (a.tech.dash && a.t <= DASH.lungeTime + dt) {
              const u = Math.min(1, a.t / DASH.lungeTime);
              const goal = DASH.lunge * (1 - (1 - u) * (1 - u));
              const step = goal - a.moved;
              a.moved = goal;
              const rad = (f.yaw * Math.PI) / 180;
              shove(f, -Math.sin(rad) * step, -Math.cos(rad) * step);
            }
            updateTech(f, a, clock, { strike: meleeHit, spend: spendStamina, emit, crit: tryCritical });
          } else if (a.kind === 'attack') {
            const st = attackStats(f.weapon, a.heavy);
            if (!a.hit && a.t >= st.windup) { a.hit = true; meleeHit(f, st); }
            if (a.t >= st.windup + st.recovery) f.action = null;
          } else if (a.kind === 'claw') {
            // クリーチャーの攻撃（game/creature-ai.js が始める。耕屍の技は creatureMove）：踏み込む分（鎖童の跳びかかり・耕屍の拘束攻撃。
            // lungeAt の間。無ければ振りかぶりの間）だけ前へ進み、windup 秒に当たる。動きの長さは time（無ければ windup + recovery）。
            // 耕屍の一撃目の途中で二撃目を押してあれば（next）、当たった後の link 秒で移る
            const M = a.move, T = a.cut ?? M.time ?? (M.windup + M.recovery), L = a.lunge ?? M.lunge ?? 0;   // cut：叢鬼の抱擁が空振りした（早く終える）
            if (M.steps) clawSteps(f, a, M.steps);
            // 跳ぶ（鎖童の擲球・騎頸。hop＝[始め, 終わり, 高さ m]）：見た目の高さ f.lift（当たり判定は地面のまま）
            if (M.hop) {
              const [h0, h1, H] = M.hop, u = (a.t - h0) / (h1 - h0);
              f.lift = u > 0 && u < 1 ? 4 * H * u * (1 - u) : 0;
              f._hop = true;
            }
            if (L > 0 && a.moved < L) {
              const [l0, l1] = M.lungeAt || [0, M.windup];
              if (a.t > l0) {
                // 始めに速く終わりにゆっくり。lungeEase 'in' はだんだん速く（耕屍の拘束：構えてから加速して降りかかる。2026-12-06）
                // 'lin' は同じ速さ（籠屍の跳躍・轢く。2026-12-07）
                const u = Math.min(1, (a.t - l0) / (l1 - l0)), goal = L * (M.lungeEase === 'in' ? u * u : M.lungeEase === 'lin' ? u : 1 - (1 - u) * (1 - u)), step = goal - (a.moved || 0);
                a.moved = goal;
                const rad = (f.yaw * Math.PI) / 180;
                // halt：前に人がいれば、そこで止まる（處刑人の轟回。2026-12-12）。進めなかった分は取り戻さない
                if (!(M.halt && blockedAhead(f, M.halt))) shove(f, -Math.sin(rad) * step, -Math.cos(rad) * step);
              }
            }
            if (!a.hit && a.t >= M.windup) {
              a.hit = true;
              if (M.summon) emit('summonCall', { fighter: f });   // 誦屍の召喚：屍を呼ぶのは game/creatures.js（director.summon）
              else if (M.curse) curseWave(f);                       // 誦屍の呪詛：闇の衝撃波
              else if (M.quake) cageQuake(f, M);                    // 籠屍の跳躍：落ちた所のまわり
              else if (M.throw) throwAxe(f);                        // 斧屍の投斧：手斧を投げる（2026-12-11）
              else if (M.ignite) igniteSaw(f);                      // 處刑人の點火：エンジンをかける（2026-12-12）
              else if (M.flare) torchFlare(f, M.flare);             // 紅炬の強擊の二段目：松明を地面へ叩きつけて火の粉を散らす（2026-12-14）
              else if (M.fire) emit('torchBreath', { fighter: f, time: M.fire[1] - M.fire[0], wide: !!M.turn });   // 紅炬の火吹き・燎原：吹き続けるのは下の breathStep
              else if (M.grind) {   // 處刑人のチェーンソー：回っていれば下の grindStep が削り続ける。エンジンが切れていれば、弱い一撃だけ（2026-12-12）
                if (!sawRuns(f, M)) { a.dull = true; meleeHit(f, dullCut(f, M)); }
              }
              else if (M.reach) meleeHit(f, f.axeOut ? fistOf(f, M) : M);   // 籠屍の踏みつけ・轢く・立ち上がりは、下の strikes・roll（reach が無い）。斧屍は手斧を投げた後なら素手
            }
            if (M.grind && !a.dull) grindStep(f, a, M);
            if (M.fire) breathStep(f, a, M);   // 紅炬の火吹き・燎原（2026-12-14）
            if (M.strikes || M.fall) cageStrikes(f, a, M);   // 籠屍（2026-12-07）：まばらな踏みつけ・倒れる籠
            if (M.roll) cageRoll(f, a, M.roll);
            if (a.hugged) hugStep(f, a);   // 叢鬼の抱擁：抱えて刺す
            else if (M.hug && a.hit && a.cut == null && a.t >= M.windup + 0.05) a.cut = M.windup + (CREATURES[f.creature].hug.miss ?? 0.6);   // 抱擁の空振り：腕を閉じた後、すぐ戻る
            if (f.action !== a) { /* 当たって別の行動に替わった（騎頸で肩に乗った） */ }
            else if (a.next && a.hit && a.t >= (M.link ?? T)) startClaw(f, a.next);
            else if (a.t >= T) {
              if (M.next && !M.after) { f._clawCombo = clock + CLAW_COMBO; f._clawNext = M.next; }
              f.action = null;
              if (M.after) startClaw(f, M.after);   // 籠屍の体当たりの後、轢かなければ立ち上がる（rise）
            }
          } else if (a.kind === 'chant') {
            // 誦屍の讀經：at 秒から読み終わるまで、まわりの仲間を狂信にする（game/creatures.js が毎フレーム見る）。time 秒で終わる
            if (a.t >= a.time) { f.action = null; emit('chantEnd', { fighter: f }); creatureFrenzy(f); }   // 読み終えたら、自分も發狂する
          } else if (a.kind === 'frenzy') {
            if (a.t >= a.time) f.action = null;
          } else if (a.kind === 'burrow' || a.kind === 'emerge') {
            if (burrowStep(f, a)) f.action = null;   // 叢鬼が潜る・飛び出す
          } else if (a.kind === 'ride') {
            if (rideStep(f, a)) f.action = null;   // 鎖童の騎頸：肩に乗って頭を叩き、跳び降りる
          } else if (a.kind === 'release' && a.t >= 0.25) {
            f.action = null;
          } else if (a.kind === 'ult') {
            // 必殺技：英雄ごとの技（game/ult-moves.js）か、まだ無い英雄は仮の属性の衝撃波（at 秒に放つ）。動きの間は無敵で、何もできない
            if (a.hero) { if (moves.update(f, a, dt)) { f.action = null; moves.end(f); } }
            else {
              if (!a.fired && a.t >= ULT_BURST.at) { a.fired = true; ultBurst(f); }
              if (a.t >= ULT_BURST.time) f.action = null;
            }
          } else if (a.kind === 'control') {
            // 操（game/controls.js）：動きの at 秒に効く
            if (ctrl.update(f, a, dt)) { f.action = null; ctrl.end(f, a); }
          } else if (a.kind === 'miracle') {
            // 奇跡を唱える：動きの at 秒に効き目が出る（data.js の MIRACLES）
            const M = MIRACLES[a.id];
            if (M.hop) miracleHop(f, a, M.hop);   // 聖火彈：後ろへ跳びながら放つ（2026-12-31 の 14 回目）
            if (!a.done && a.t >= M.at) { a.done = true; castMiracle(f, a.id); }
            if (a.t >= M.time) { f.action = null; if (f._hopLift) { f._hopLift = false; f.lift = 0; } }
          } else if (a.kind === 'revive') {
            if (a.t >= REVIVE_TIME) f.action = null;   // 蘇る動き（cl_rise）の間は何もできない
          } else if (a.kind === 'getup') {
            if (a.t >= (a.time ?? CRITICAL.getup)) f.action = null;   // 致命攻撃・背刺で生き残った・重で転んだ・引きずり出された：倒れた姿から起き上がる（prone_up・supine_up）
          } else if (a.kind === 'recover') {
            if (a.t >= a.time) f.action = null;   // 疾驅攻撃の後の隙：動けない・何もできない
          } else if (a.kind === 'shield') {
            // 楯の技：決まった時刻に当たる
            if (!a.hit && a.t >= a.skill.hit) { a.hit = true; shieldStrike(f, a.skill); }
            if (a.t >= a.skill.time) f.action = null;
          } else if (acts && ['hideIn', 'hideOut', 'search', 'drag', 'dragged'].includes(a.kind)) {
            acts.update(f, a);   // 隠れる・出る・探す・引きずり出して止め（game/hide-acts.js）
          } else if (a.kind === 'critical') {
            critGuard(f);
            critical.update(f, a, dt);   // 寄って、動きの決まった時刻に刺す（game/critical.js）
          } else if (a.kind === 'critted') {
            critGuard(f);
            // 致命攻撃・背刺をされている：刺される（刺す人が倒れた・やめたら放される）。傷を受けて生き残ったら、倒れた姿から起き上がる
            // 生き残った人は、される動きで倒れきってから起き上がる（CRITICAL.victims の lie 秒。刺す人の動きが先に終わっても待つ）
            const by = a.by, ba = by.action;
            if (!by.alive || ba?.kind !== 'critical' || ba.target !== f) {
              const V = CRITICAL.victims[a.clip];
              const played = (a.from || 0) + Math.max(0, a.t - (a.delay || 0));
              if (a.struck && f.alive && V && played < V.lie) { /* まだ倒れている途中 */ }
              else if (a.struck && f.alive) {
                if (a.down) getUp(f, 'supine', a.down.spot);   // 引きずり出されて床に仰向けだった
                else getUp(f, V?.rise || 'prone', null, V?.fwd || 0);
                f.helpless = 0; f.stun = 0;
              } else f.action = a.down && f.helpless > 0 ? a.down : null;
            }
          } else if (a.kind === 'downed') {
            // 引きずり出されて床に仰向け（無防備）：時間が来たら起き上がる
            if (!(f.helpless > 0)) getUp(f, 'supine', a.spot);
          } else if (a.kind === 'dodge') {
            // 始めに速く、終わりにゆっくり進む
            const d = DODGE[f.weight] || DODGE.medium;
            const u = Math.min(1, a.t / d.duration);
            const goal = (a.dist ?? d.distance) * (1 - (1 - u) * (1 - u));
            const step = goal - a.moved;
            a.moved = goal;
            f.x += a.dirX * step; f.z += a.dirZ * step;
            obstacles.resolve(f, radiusOf(f));
            keepInside(f, match.areaRadius);
            f.y = floorAt(f.x, f.z, f.y);
            if (a.t >= d.duration) f.action = null;
          }
        }
        // 跳んでいた技（hop）が終わった・途切れた：高さを地面へ戻す（肩に乗った時は ride が決める）
        if (f._hop && !(f.action?.kind === 'claw' && f.action.move.hop)) { f._hop = false; if (f.action?.kind !== 'ride') f.lift = 0; }
        // 動きの速さ：攻撃・溜め・弓を引く・回避・楯の技・技能の動き・ひるみなど、何かの動きをしている間は、移動スティックを倒していても
        // 止まる（利用者の指示 2026-11-14：動きながら滑って動くのはおかしい。回避はスティックの向きへ、動きそのものが体を運ぶ）。
        // 防禦の構えの間と、弓を引いている間（利用者の指示 2026-11-16）だけは、ゆっくり歩ける
        const drawing = f.action?.kind === 'draw' && !f.hidden && !(f.helpless > 0) && !(f.stun > 0);
        const busy = f.hidden || f.helpless > 0 || f.stun > 0 || !!f.action;
        f.moveScale = (drawing ? COMBAT.drawMoveScale : busy ? COMBAT.attackMoveScale : f.guarding ? COMBAT.guardMoveScale : 1) * (f.wet > 0 ? EW.slow : 1) * slowK;   // 濡れている間は遅い
      }
      for (const f of fighters) if (!f.human) bodyBlock(f);   // 大きい体（籠屍）の中へ入り込まない（人が動かす体は、その iPad が押す）
      for (let i = projectiles.length - 1; i >= 0; i--) {
        if (!stepProjectile(projectiles[i], dt)) projectiles.splice(i, 1);
      }
      // 飛ばす奇跡（聖火彈・神罰雷）と天光柱
      for (let i = spells.length - 1; i >= 0; i--) if (!stepSpell(spells[i], dt)) spells.splice(i, 1);
      for (let i = strikes.length - 1; i >= 0; i--) if (!stepStrike(strikes[i], dt)) strikes.splice(i, 1);
      updateFires(dt);   // 地面の火（草・木）
      heroArts.step(dt);   // 英雄の特式が残す物（紅焔鎚王の焔獄走の炎の壁）
      for (let i = waves.length - 1; i >= 0; i--) if (stepWave(waves[i], dt)) waves.splice(i, 1);   // 誦屍の呪詛の衝撃波
      // 光壁：時間が来たら消える（張った人が倒れても消える）
      for (const w of [...walls]) {
        w.left -= dt;
        if (w.left <= 0 || (!w.owner.alive && !w.solid)) breakWall(w, false);   // 岩壁は張った人が倒れても残る
      }
    },

    /**
     * クリーチャーの攻撃を始める（game/creatures.js。2026-12-04）：move は data.js の CREATURES の attack。
     * 何かの動き・ひるみ・無防備の間は始めない。始めたら true
     */
    creatureAttack(f, move) {
      if (!f.alive || f.action || f.stun > 0 || f.helpless > 0 || f.pinned > 0 || f.paralyzed > 0) return false;
      f.action = { kind: 'claw', t: 0, hit: false, move, moved: 0, lunge: move.lunge || 0 };
      emit('swing', { fighter: f, heavy: move.power === 'h', tech: { hits: [move.windup], power: move.power } });   // 音は振りかぶりの終わりに（audio/sfx.js の swing）
      return true;
    },
    /** 耕屍の技を始める（key：c1・c2・heavy・hook。data.js の CREATURES.farmer.moves。拘束攻撃はエネルギーを使う）。始めた・次の段として覚えたら true */
    creatureMove: (f, key, lunge = null) => creatureMove(f, key, lunge),
    /** 入れられる相手がいれば、致命攻撃・背刺を始める（クリーチャーの考えが使う）。始めたら true */
    tryCritical: (f) => tryCritical(f),
    /** 誦屍の讀經を始める（chant は data.js の CREATURES.preacher.chant）。始めたら true */
    creatureChant: (f, chant) => creatureChantStart(f, chant),
    /** 發狂の動きを始める（誦屍の讀經で狂信になった屍。game/creatures.js）。始めたら true */
    creatureFrenzy: (f) => creatureFrenzy(f),
    /** 叢鬼が潜る・飛び出す（2026-12-06。AI の叢鬼。game/creature-ai.js）。始めたら true */
    creatureBurrow: (f) => burrowIn(f),
    creatureEmerge: (f, startled = false) => burrowOut(f, startled),
    /** 叢鬼が今いる所に潜れるか */
    canBurrow: (f) => canBurrow(f),
    /** 誦屍の呪詛の衝撃波（広がっている間。見た目・試験用） */
    waves,
    /** 武器の情報（見た目や bot が使う） */
    weaponOf: (f) => WEAPONS[f.weapon],
    /** 隠れる（家具の前で隠れる動きをしてから。誰かが入っていれば、覗いて見つけて引きずり出す）。始めたら true */
    hideIn: (f, spot) => acts?.startHide(f, spot) ?? false,
    /** 隠れ場所から出る（出る動きをしてから、家具に背を向けて立つ）。始めたら true */
    hideOut: (f) => acts?.startExit(f) ?? false,
    /** f が今、攻擊ボタンで致命攻撃・背刺を入れられる相手 { target, type（fatal・back・down）} か null（攻擊ボタンの表示・bot が使う） */
    criticalTarget: (f) => critical.find(f, kitOf(f) ? { back: false } : undefined),   // 英雄の背刺は特殊攻撃だけ（2026-12-28 の 2 回目）
    /**
     * 訓練場（2026-12-12。利用者の指示「相手を崩れた状態に」。game/training.js）：t をすぐその状態にする。
     *   kind：break（崩し＝楯を弾かれて無防備。致命の一撃が入る）・属性の名前（fire 火炎・thunder 雷痺・water 濡・earth 重・wind 崩・holy 眩・bleed 出血・curse 呪）。
     *   属性は、溜まりを 100% にした時と同じ（呪は英雄だけ。100% で闇の輝石が突き出る）。できたら true
     */
    trainState(t, kind, by = null) {
      if (!t?.alive || t.hidden) return false;
      if (kind === 'break') { guardBreak(t, by, by?.x, by?.z); return true; }
      if (!ELEMENTS[kind]) return false;
      if (kind === 'curse' && t.creature) return false;
      const st = ailOf(t);
      st[kind] = 0;
      afflict(t, kind, 100, by);
      return true;
    },
  };
}
