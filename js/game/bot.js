// bot の考え（計算だけ）。人間と同じ形の入力（前後・左右・走る・向き・上下の向き・攻撃・防御）を出す。
//   ・相手がいないとき：森を歩き回る
//   ・近接キャラ：一番近い相手に詰めて、間合いに入ったら攻撃。相手の振りかぶりが見えたら、ときどき防御
//   ・弓兵：近すぎると下がり、中距離で横に動きながら、引いて射る（矢が落ちる分だけ上を狙う）
//   ・隠れる：体力が少ないとき、近くの家のベッドやタンスへ逃げ込む（扉 →（階段）→ 隠れ場所の道順で歩く）。
//     隠れている間に相手がすぐそばを通って背中を見せれば、飛び出して背刺。しばらくしたら出る
//   ・探す：誰かが隠れるところを見たら、その場所へ行って探す。見つけたら致命の一撃
//   ・目と耳（game/senses.js）：前の 120 度で、体の半分以上が直接見える相手にだけ気づく。音が聞こえても気づく。
//     見失ったら（聞こえただけのときも）、最後に分かった所へ行って見回し、見つからなければ元の行動に戻る。
//     近づくときはしゃがんで忍び寄る（足音が小さい）。相手が見えたら立って戦う
//   ・壁裏隠れ（game/cover.js）：見えない相手の足音が近づいてくると、ときどき近くの家の壁に背を付けて待ち伏せし、
//     通り過ぎて背中を見せた相手を背刺する。しばらくしても来なければ、または見えている相手が離れていれば、壁から離れる
// 後で、逃走・アイテムの使用を足す
import { moveFighter } from './movement.js';
import { canRun, setStance } from './stance.js';
import { WEAPONS, COMBAT, SENSES, TECH, BODY_TURN, SHIELD_MOVES, BOT_RIVALRY, ULT_BURST, ULT_SPECS, HAWK_EYE, CONTROL, CREATURE_RULES } from './data.js';
import { canUlt } from './ultimate.js';
import { controlReady } from './controls.js';
import { KITS, specialOf } from './kits.js';
import { canMiracle, miracleReady } from './miracles.js';
import { techSetOf } from './techniques.js';
import { breathLevel, HEAR_REACH } from './hiding.js';

const DEG = Math.PI / 180;
const CHASE_EVERY = 2.5;   // 崖の上・下の相手を追う道順を作り直す間（秒。2026-12-19）
const EDGE = 1.6;          // 進む向きの 1 m 先がこれより深く下がっていれば進まない（崖の縁。2026-12-19）
/** 試合の計算が体の位置と向きを決める行動（その間、bot は体を動かさない・向きを変えない） */
const SCRIPTED_ACTS = new Set(['critical', 'critted', 'downed', 'getup', 'hideIn', 'hideOut', 'search', 'drag', 'dragged', 'ult', 'control']);
const wrap = (a) => ((a + 540) % 360) - 180;
const yawTo = (f, x, z) => Math.atan2(-(x - f.x), -(z - f.z)) / DEG;

export function createBot(fighter, rng, fighters) {
  const b = {
    goal: null,
    thinkTimer: 0,
    waitTimer: 0,
    stuckTimer: 0,
    lastX: fighter.x, lastZ: fighter.z,
    target: null,
    attackCooldown: 0,
    guardTimer: 0,
    strafeDir: 1,
    strafeTimer: 0,
    drawGoal: 0,         // 弓：どれだけ引いてから放つか（秒）
    dodgeCooldown: 0,
    route: null,         // 歩いている道順 { pts: [{x, z}], i, why: 'hide' | 'search' | 'leave' | 'cave', spot }
    hideTimer: 0,        // 隠れている残りの時間
    hideCooldown: 0,     // 次に隠れようとするまで
    knownSpot: null,     // 誰かが隠れるのを見た場所
    known: new Map(),    // 気づいた相手 → { x, y, z, age（分かってからの秒）, seen（今見えているか）, track（居場所が分かる残りの秒）, tracked }
    rivals: new Map(),   // ほかの bot → { fight（戦うか）, until（いつまでそう決めておくか） }。bot 同士の戦いを減らす（data.js の BOT_RIVALRY）
    clock: 0,
    look: null,          // 最後に分かった所へ探しに行っている { t（相手）, x, z, arrived, timer, base（見回しの中心の向き）, stuck }
    ambush: null,        // 待ち伏せする壁へ向かっている { spot, side, wait, stuck, lx, lz }
    coverTimer: 0,       // 壁に隠れている残りの時間
    ambushCooldown: 8,   // 次に待ち伏せしようとするまで
    lastThink: 0,
    // 技のある武器（game/techniques.js）：tap＝次のフレームに 1 回だけ短く押す、hold＝残りこの秒だけ押し続ける（溜め）、
    // wantC2＝溜攻撃 1 の後に溜攻撃 2 も出す、chained＝この攻撃の次の段をもう押した
    tap: false, hold: 0, wantC2: false, chained: false,
    critTap: false,      // 次のフレームに 1 回だけ攻擊ボタンを押す（隠れ場所・壁裏から背刺。game/critical.js）
    ultTap: false,       // 次のフレームに 1 回だけ必殺ボタンを押す
    miracleTap: null,    // 次のフレームに唱える奇跡の名前（祓魔僧）
    input: { forward: 0, strafe: 0, run: false, yaw: fighter.yaw, pitch: 0, attack: false, guard: false, left: false, dodge: false, dodgeX: 0, dodgeY: 0, search: false },
  };
  const f = fighter;
  const w = () => WEAPONS[f.weapon];

  function pickGoal(areaRadius, world = null) {
    for (let k = 0; k < 8; k++) {
      const r = Math.sqrt(rng.next()) * areaRadius * 0.85;
      const a = rng.next() * Math.PI * 2;
      b.goal = { x: Math.cos(a) * r, z: Math.sin(a) * r };
      // 崖の上の高い所（北の段・天祠の山）と崖の面は選ばない。中嶽の上は頂の村だけ（2026-12-19）
      if (!world?.route || world.heightAt(b.goal.x, b.goal.z) <= 6 || world.villageAt?.(b.goal.x, b.goal.z)) return;
    }
  }
  /**
   * 地上の道順（2026-12-19。game/land-route.js）：b.goal へまっすぐ行けなければ（崖をまたぐ）、道をたどる道順を作る。
   * @returns {boolean} 行けるか（行けなければ b.goal を消す）
   */
  function landRoute(world) {
    if (!world.route || !b.goal) return true;
    const pts = world.route.route(f.x, f.z, b.goal.x, b.goal.z);
    if (!pts) { b.goal = null; return false; }
    if (pts.length > 1) b.route = { pts, i: 0, why: 'land' };
    return true;
  }

  /**
   * 目と耳：見える相手・聞こえた相手を覚える（world.senses が無いときは、40m 以内の全員が分かる）
   * @param {number} dt 前に考えてからの時間
   */
  /** 火炎（利用者の指示 2026-11-18）：燃え上がったら、回避を続けて転がり、火を消す（押す・離すを繰り返す） */
  function rollOutFire() {
    if (!f.blaze || f.hidden) return;
    if (f._dodgeHeld) { b.input.dodge = false; return; }
    if (!f.action && f.stamina > 10) {
      b.input.dodge = true; b.input.attack = false; b.hold = 0;
      b.input.dodgeX = rng.next() < 0.5 ? -0.6 : 0.6; b.input.dodgeY = -1;
    }
  }

  function perceive(world, dt) {
    const S = world.senses;
    for (const [t, k] of b.known) { k.age += dt; k.track = (k.track || 0) - dt; if (!t.alive || k.age > SENSES.memory) b.known.delete(t); }
    const hawk = f.hawkEye > 0;   // 鷹の目（颶風一矢）：80 m 以内の敵が建物越しに分かる。隠れ場所の中の人は、その隠れ場所を探しに行く
    for (const t of fighters) {
      if (t === f || !t.alive) continue;
      // 天光柱で目がくらんでいる間は、何も見えず、見失った相手を追うこともできない（耳は聞こえる）
      const blind = f.blind > 0;
      const see = !blind && (S ? S.canSee(f, t) : !t.hidden && Math.hypot(t.x - f.x, t.z - f.z) <= 40);
      const k = b.known.get(t);
      if (blind && k) k.track = 0;
      if (hawk && !see && Math.hypot(t.x - f.x, t.z - f.z) <= HAWK_EYE.range) {
        if (t.hidden) { if (!f.hidden) b.knownSpot = t.hidden; }
        else { b.known.set(t, { x: t.x, y: t.y, z: t.z, age: 0, seen: false, track: Math.max(k?.track ?? 0, 0.5), tracked: true }); continue; }
      }
      // 見つけた相手は、見失っても SENSES.track 秒の間は居場所が分かる（利用者の指示 2026-11-10）。隠れ場所に入った相手は分からない
      if (see) b.known.set(t, { x: t.x, y: t.y, z: t.z, age: 0, seen: true, track: SENSES.track, tracked: false });
      else if (k) {
        k.seen = false;
        k.tracked = k.track > 0 && !t.hidden;
        if (k.tracked) { k.x = t.x; k.y = t.y; k.z = t.z; k.age = 0; }
      }
    }
    if (!S) return;
    for (const n of S.hear(f, fighters)) {
      const k = b.known.get(n.f);
      if (k?.seen || k?.tracked) continue;
      b.known.set(n.f, { x: n.x, y: n.y, z: n.z, age: 0, seen: false, track: k?.track ?? 0, tracked: false });
    }
  }

  /** ほかの bot と戦うか：攻撃し合った相手とは戦う。ほかは BOT_RIVALRY.fight の確率で決め、fightFor 秒はそのまま（プレイヤーとはいつも戦う） */
  function wantsFight(t) {
    if (t.human) return true;   // 人（自分・マルチのほかの人）とはいつも戦う
    // クリーチャー（game/creatures.js）：近い（CREATURE_RULES.botEngage m）・自分を追っている・攻め合った相手とだけ戦う（遠くの物は相手にしない）
    if (t.creature) return t.prey === f || t.lastHitBy === f || f.lastHitBy === t || Math.hypot(t.x - f.x, t.z - f.z) < CREATURE_RULES.botEngage;
    if (t.lastHitBy === f || f.lastHitBy === t) return true;
    let r = b.rivals.get(t);
    if (!r || r.until < b.clock) { r = { fight: rng.next() < BOT_RIVALRY.fight, until: b.clock + BOT_RIVALRY.fightFor }; b.rivals.set(t, r); }
    return r.fight;
  }
  /** 致命攻撃・背刺を入れられる相手（戦わないと決めた bot は狙わない。game/critical.js） */
  const critable = (world) => { const c = world.criticalTarget?.(f); return c && wantsFight(c.target) ? c : null; };

  /** 狙う相手：今見えている人のうち、近い人。体力の少ない相手は少し狙いやすい */
  function pickTarget() {
    let best = null, bestScore = Infinity;
    for (const [t, k] of b.known) {
      if (!(k.seen || k.tracked) || !t.alive || t.hidden) continue;   // 見えている人と、見つけてから居場所が分かっている人（隠れている人は分からない）
      if (b.unreach?.t === t && b.clock < b.unreach.until) continue;   // 道でも行けない所（崖の上）にいる相手は、しばらく狙わない
      if (!wantsFight(t)) continue;                      // 戦わないと決めた bot は狙わない
      const d = Math.hypot(t.x - f.x, t.z - f.z);
      const score = d * (0.7 + 0.3 * (t.stats.hp / t.stats.maxHp)) * (t.helpless > 0 ? 0.3 : 1) * (t.creature ? 1.3 : 1);   // 無防備な相手は真っ先に。同じくらいの近さなら英雄を先に
      if (score < bestScore) { bestScore = score; best = t; }
    }
    return best;
  }

  /** 洞窟（world/cave-plan.js）の中にいるか */
  const inCave = (world) => !!world.cave && world.cave.inside(f.x, f.z, f.y ?? null) > 0.5;
  /** 洞窟の中の道順を決める：広間のどれかへ行くか、どれかの口から外へ出る */
  function caveRoute(world, leave) {
    const C = world.cave;
    const pts = leave ? C.route(f.x, f.z, { mouth: rng.next() < 0.6 ? C.nearestMouth(f.x, f.z) : C.entrances[Math.floor(rng.next() * C.entrances.length)].id })
      : C.route(f.x, f.z, { room: true, pick: rng.next() });
    if (pts && pts.length > 1) b.route = { pts, i: 0, why: 'cave' };
    return !!b.route;
  }

  function wander(world) {
    // 洞窟の中：壁があるので、まっすぐは歩けない。通り道をたどって、広間へ行くか、口から外へ出る
    if (inCave(world) && !b.route) { if (caveRoute(world, rng.next() < 0.55)) { b.goal = null; return; } }
    if (!b.goal || Math.hypot(b.goal.x - f.x, b.goal.z - f.z) < 2) {
      // 洞窟の口に着いた：中へ入っていく
      if (b.goal?.cave && world.cave && caveRoute(world, false)) { b.goal = null; return; }
      if (b.goal && b.waitTimer <= 0) b.waitTimer = 1 + rng.next() * 3;
      pickGoal(world.areaRadius, world);
      // ときどき、近くの洞窟の口へ向かう（中を探しに行く）
      if (world.cave && rng.next() < 0.14) {
        const e = world.cave.entrances.filter((q) => Math.hypot(q.x, q.z) < world.areaRadius - 6).sort((p, q) => Math.hypot(p.x - f.x, p.z - f.z) - Math.hypot(q.x - f.x, q.z - f.z))[0];
        if (e && Math.hypot(e.x - f.x, e.z - f.z) < 110) b.goal = { x: e.x, z: e.z, cave: e.id };
      }
      if (!landRoute(world) || b.route) return;   // 行けない所は選び直す・崖をまたぐ所へは道をたどる（2026-12-19）
    }
    if (Math.hypot(f.x - b.lastX, f.z - b.lastZ) < 0.15 && b.input.forward > 0) b.stuckTimer += 0.3;
    else b.stuckTimer = 0;
    if (b.stuckTimer > 1.2) { pickGoal(world.areaRadius, world); b.stuckTimer = 0; if (!landRoute(world) || b.route) return; }
    b.input.yaw = yawTo(f, b.goal.x, b.goal.z);
    b.input.forward = b.waitTimer > 0 ? 0 : 1;
    b.input.strafe = 0;
    b.input.run = rng.next() < 0.15;
    b.input.attack = false;
    b.input.guard = false;
  }

  /** 道順を歩く。着いたら、隠れる・探す・家を出る */
  function followRoute(world) {
    const r = b.route;
    const p = r.pts[r.i];
    const d = Math.hypot(p.x - f.x, p.z - f.z);
    // 次の点へ近づけていなければ（家具や壁に引っかかっている）、横へよけてから、もう一度向かう。それでもだめなら諦める
    if (r.best === undefined || d < r.best - 0.15) { r.best = d; r.since = 0; } else r.since += 0.25;
    if (r.since > 4) { b.route = null; if (r.why === 'search') b.knownSpot = null; return; }
    if (r.since > 1 && !(r.sideT > 0)) { r.side = rng.next() < 0.5 ? -1 : 1; r.sideT = 0.6; }
    const last = r.i === r.pts.length - 1;
    if (d < (last ? 0.9 : 0.7)) {
      if (!last) { r.i++; r.best = undefined; return; }
      const H = world.hiding;
      if (r.why === 'hide' && H && !r.spot.occupant) {
        world.hideIn?.(f, r.spot);   // 隠れる動きをしてから隠れる（game/hide-acts.js）
        b.hideTimer = 10 + rng.next() * 15;
        b.route = null;
        return;
      }
      if (r.why === 'search' && H) {
        b.input.search = true;   // 開けて探す（game/combat.js の search）
        b.knownSpot = null;
        b.route = { pts: [...r.spot.route].reverse(), i: 0, why: 'leave' };
        return;
      }
      b.route = null;
      return;
    }
    b.input.yaw = yawTo(f, p.x, p.z);
    b.input.forward = 1;
    b.input.strafe = 0;
    if (r.sideT > 0) { r.sideT -= 0.25; b.input.forward = 0.3; b.input.strafe = r.side; }   // 横へよける
    b.input.run = r.why === 'hide' || r.why === 'chase' || d > 6;
    b.input.attack = false;
    b.input.guard = false;
  }
  /**
   * 崖の上・下の相手を追う（2026-12-19。game/land-route.js）：まっすぐ行けなければ、道をたどって回り込む道順を作る（CHASE_EVERY 秒ごとに作り直す）。
   * 道でも行けない相手（北の段の上など）は、しばらく狙わない（b.unreach）
   */
  function chaseRoute(world) {
    const t = b.target, R = world.route;
    if (b.route?.why === 'chase' && b.route.target !== t) b.route = null;   // 追っていた相手が替わった・倒れた
    if (!t || !R || (b.route && b.route.why !== 'land' && b.route.why !== 'chase')) return;
    const d = Math.hypot(t.x - f.x, t.z - f.z);
    if (d < 6 || R.straight(f.x, f.z, t.x, t.z)) { if (b.route?.why === 'chase' || b.route?.why === 'land') b.route = null; return; }
    if (b.route?.why === 'chase' && b.route.target === t && b.clock < b.route.until) return;
    const pts = R.route(f.x, f.z, t.x, t.z);
    if (!pts) { b.unreach = { t, until: b.clock + 10 }; b.route = null; b.target = null; return; }
    b.route = { pts, i: 0, why: 'chase', target: t, until: b.clock + CHASE_EVERY };
  }
  /** 隠れ場所への道順。すでに同じ階の近く（同じ家の中）にいれば、まっすぐ向かう */
  const routeTo = (spot, why) => {
    const pts = [...spot.route, { x: spot.outX, z: spot.outZ }];   // 最後は家具の前（家具の中へは歩けない）
    const inside = Math.abs((f.y ?? -99) - spot.y) < 0.25 && Math.hypot(f.x - spot.x, f.z - spot.z) < 8;
    return { pts, i: inside ? pts.length - 1 : 0, why, spot };
  };

  /**
   * 最後に分かった所へ探しに行く：着いたら見回し、見つからなければ忘れる。行けなければ（壁などで）諦める
   * @returns {boolean} 探しに行っているか
   */
  function investigate(world) {
    // 一番新しく分かった相手（見えていない人）
    if (!b.look || !b.known.has(b.look.t)) {
      let best = null;
      for (const [t, k] of b.known) if (!k.seen && (!best || k.age < best[1].age)) best = [t, k];
      if (!best) { b.look = null; return false; }
      b.look = { t: best[0], x: best[1].x, z: best[1].z, arrived: false, timer: 0, base: f.yaw, stuck: 0, lx: f.x, lz: f.z };
    }
    const L = b.look, k = b.known.get(L.t);
    if (k.age < 0.5) { L.x = k.x; L.z = k.z; L.arrived = false; }   // 新しく分かった（音がまた聞こえた）
    b.input.attack = false; b.input.guard = false; b.input.left = false;
    const d = Math.hypot(L.x - f.x, L.z - f.z);
    setStance(f, d < 12 || L.arrived ? 'crouch' : 'stand');   // 近くまで来たら、しゃがんで忍び寄る
    if (!L.arrived && d > 1.6) {
      // 歩いて近づく（遠ければ走る）。動けていなければ諦める
      if (Math.hypot(f.x - L.lx, f.z - L.lz) < 0.12) L.stuck += 0.25; else L.stuck = 0;
      L.lx = f.x; L.lz = f.z;
      if (L.stuck > 2.5) { b.known.delete(L.t); b.look = null; return false; }
      b.input.yaw = yawTo(f, L.x, L.z);
      b.input.forward = 1; b.input.strafe = 0; b.input.run = d > 12;
      return true;
    }
    // 着いた：その場で左右を見回す
    if (!L.arrived) { L.arrived = true; L.timer = 0; L.base = f.yaw; }
    L.timer += 0.25;
    b.input.forward = 0; b.input.strafe = 0; b.input.run = false;
    b.input.yaw = L.base + Math.sin(L.timer * 1.3) * 95;
    if (L.timer > SENSES.lookAround) { b.known.delete(L.t); b.look = null; }
    return true;
  }

  /**
   * 待ち伏せ：見えない相手（音で分かった）が近いとき、近くの壁へ行って背を付ける
   * @returns {boolean} 壁へ向かっている（または着いて隠れた）か
   */
  function ambush(world) {
    const C = world.cover;
    if (!C) return false;
    if (!b.ambush) {
      if (b.ambushCooldown > 0) return false;
      let foe = null;
      for (const [t, k] of b.known) if (!k.seen && k.age < 1 && Math.hypot(k.x - f.x, k.z - f.z) < 16) { foe = k; break; }
      if (!foe) return false;
      b.ambushCooldown = 12;
      if (rng.next() > 0.55) return false;
      const spot = C.nearest(f, 7);
      if (!spot) return false;
      const p = { x: spot.seg.ax + spot.seg.tx * spot.t, z: spot.seg.az + spot.seg.tz * spot.t };
      const y = (f.y ?? 0) + 0.5;
      if (world.sight?.blocked([f.x, y, f.z], [p.x, y, p.z])) return false;   // 壁の向こう側など、まっすぐ行けない所は選ばない
      // 覗く向き：相手が来る側（背を付けたときの右か左か）
      const rx = -spot.seg.nz, rz = spot.seg.nx;
      b.ambush = { spot, p, side: (foe.x - p.x) * rx + (foe.z - p.z) * rz > 0 ? 'r' : 'l', wait: 12 + rng.next() * 10, stuck: 0, lx: f.x, lz: f.z };
    }
    const A = b.ambush, d = Math.hypot(A.p.x - f.x, A.p.z - f.z);
    if (d < 0.45) {
      b.ambush = null;
      if (C.enter(f, A.spot, A.side)) { b.coverTimer = A.wait; b.ambushCooldown = 30; return true; }
      return false;
    }
    if (Math.hypot(f.x - A.lx, f.z - A.lz) < 0.1) A.stuck += 0.25; else A.stuck = 0;
    A.lx = f.x; A.lz = f.z;
    if (A.stuck > 2) { b.ambush = null; return false; }
    setStance(f, 'stand');
    b.input.yaw = yawTo(f, A.p.x, A.p.z);
    b.input.forward = Math.min(1, d / 1.5 + 0.3); b.input.strafe = 0; b.input.run = false;
    b.input.attack = false; b.input.guard = false; b.input.left = false;
    return true;
  }

  /** 考えて入力を決める（0.15〜0.3 秒ごと） */
  function think(world) {
    b.input.search = false;
    // 隠れている：相手がすぐ前を通って背中を見せれば、飛び出して背刺（攻擊ボタン）。時間が来たら出る
    if (f.hidden) {
      b.hideTimer -= 0.25;
      b.input.forward = 0; b.input.strafe = 0; b.input.left = false; b.input.dodge = false;
      const s = f.hidden;
      const near = fighters.some((t) => t !== f && t.alive && !t.hidden && Math.hypot(t.x - s.outX, t.z - s.outZ) < 2.6 && Math.abs((t.y ?? 0) - s.y) < 1.2);
      if (near && critable(world) && rng.next() < 0.7) b.critTap = true;   // 飛び出して背刺
      if (!near && b.hideTimer <= 0) { world.hideOut?.(f); b.route = { pts: [...s.route].reverse(), i: 0, why: 'leave' }; b.hideCooldown = 20; }
      return;
    }
    // 壁に隠れている：近くに来た相手が背中を見せれば背刺。時間が来たら、または見えている相手が離れていれば壁から離れる
    if (f.cover) {
      b.coverTimer -= 0.25;
      b.input.forward = 0; b.input.strafe = 0; b.input.left = false; b.input.dodge = false; b.input.guard = false;
      perceive(world, b.lastThink || 0.2);
      const near = fighters.some((t) => t !== f && t.alive && !t.hidden && Math.hypot(t.x - f.x, t.z - f.z) < 3.0 && Math.abs((t.y ?? 0) - (f.y ?? 0)) < 1.2);
      if (near && critable(world) && rng.next() < 0.75) b.critTap = true;   // 壁裏から背刺
      const seen = pickTarget();
      if (!near && (b.coverTimer <= 0 || (seen && Math.hypot(seen.x - f.x, seen.z - f.z) > 7 && rng.next() < 0.15))) world.cover?.exit(f);
      return;
    }
    perceive(world, b.lastThink || 0.2);
    b.target = pickTarget();
    if (b.target) b.look = null;
    chaseRoute(world);   // 崖の上・下の相手は、道をたどって回り込む（2026-12-19）
    // 必殺技（game/ultimate.js。1 つの試合で 1 回）：もしもの時にだけ使う（利用者の指示 2026-11-25）。
    //   体力が 3 割を切って、衝撃波の届く所に見えている敵がいる・体力 6 割未満で 2 人に迫られた・3 人に囲まれた
    //   弓兵（颶風一矢は遠くへ放つ大矢）：体力が 4 割5分を切って、70 m 以内に分かっている敵がいる（建物越しでも大矢は届く）
    if (canUlt(f) && b.target) {
      const hp = f.stats.hp / f.stats.maxHp;
      let chance = 0;
      if (f.char === 'archer') {
        const d = Math.hypot(b.target.x - f.x, b.target.z - f.z);
        chance = hp < 0.45 && d < 70 ? 0.4 : 0;
      } else {
        const reach = f.char === 'sword' ? ULT_SPECS.sword.bolt.range : f.char === 'shield' ? ULT_SPECS.shield.radius : ULT_SPECS[f.char]?.reach ?? ULT_BURST.radius;
        const R = reach * 0.8, fy = f.y ?? 0;
        const near = fighters.filter((t) => t !== f && t.alive && !t.hidden && b.known.get(t)?.seen
          && Math.hypot(t.x - f.x, t.z - f.z) < R && Math.abs((t.y ?? fy) - fy) < 3).length;
        chance = near && hp < 0.3 ? 0.6 : near >= 2 && hp < 0.6 ? 0.35 : near >= 3 ? 0.3 : 0;
      }
      if (chance && rng.next() < chance) b.ultTap = true;
    }
    // 奇跡（祓魔僧。game/miracles.js）：使いどころで唱える（唱える奇跡の名前を 1 フレームだけ渡す）
    //   治癒：体力が半分を切り、近くに敵がいないとき／蘇生：敵が近くにいるとき（先に加護を受けておく）／
    //   光壁：弓の相手が見えているとき・体力が少なくて離れた相手がいるとき（相手の方を向いて張る）／淨炎：相手に近づいたとき／
    //   神罰雷・聖火彈・天光柱：見えている相手が、それぞれ届く間合いにいるとき（相手の方を向き、神罰雷は胸の高さを狙う。どれにするかは乱数）
    // 英雄の技の表のある人は、今の特殊・特式にあって待ち時間の明けた奇跡だけ（2026-12-29。待ち時間は f.sp）
    const KM = KITS[f.char];
    const mReady = (id) => {
      if (!KM) return miracleReady(f, id);
      if (id === 'revive' && f.blessing > 0) return false;
      const i = (f.aura ? KM.ex : KM.sp).findIndex((e) => e.kind === 'miracle' && e.id === id);
      return i >= 0 && !(f.sp?.[i] > 0);
    };
    if (canMiracle(f) && !f.action && !f.hidden && !f.swimming && rng.next() < 0.3) {
      const t = b.target, d = t ? Math.hypot(t.x - f.x, t.z - f.z) : Infinity;
      const seen = !!t && !!b.known.get(t)?.seen, hpK = f.stats.hp / f.stats.maxHp;
      const ranged = !!t && WEAPONS[t.weapon]?.kind === 'bow';
      const strike = [];
      if (seen && !t.hidden) {
        if (mReady('thunder') && d > 6 && d < 35) strike.push('thunder');
        if (mReady('fireball') && d > 5 && d < 22) strike.push('fireball');
        if (mReady('pillar') && d > 5 && d < 17) strike.push('pillar');
      }
      let pick = null;
      if (mReady('heal') && hpK < 0.5 && d > 3.5) pick = 'heal';
      else if (mReady('revive') && t && d < 25) pick = 'revive';
      else if (mReady('wall') && seen && d > 5 && d < 30 && (ranged || hpK < 0.4)) { pick = 'wall'; f.yaw = yawTo(f, t.x, t.z); }
      else if (strike.length) {
        pick = strike[Math.floor(rng.next() * strike.length)];
        f.yaw = yawTo(f, t.x, t.z);
        f.pitch = (Math.atan2(((t.y ?? 0) + 1.1) - ((f.y ?? 0) + 1.45), Math.max(0.5, d)) * 180) / Math.PI;
      }
      else if (mReady('flame') && t && d < 12) pick = 'flame';
      if (pick) b.miracleTap = pick;
    }
    // 操（game/controls.js。刻の報酬で覚える）：見えている相手が、技の届く所にいる時（相手の方を向いて、操ボタンを 1 フレームだけ押す）
    //   水鞭：前 2〜5.5 m／雷步：相手が 2.5 m より近く、攻めてくる時か体力が 6 割より少ない時（後ろへ退く。2026-12-29）／岩壁：弓・奇跡の相手が 6〜30 m（間に壁を立てる）か、体力が少なく相手が近い（壁を立てて離れる）／
    //   爆炎：前 1.8〜4.5 m／旋風：近接の相手が 3.5 m 以内・弓の相手に狙われている
    if (controlReady(f) && b.target && !f.action && !f.hidden && !f.swimming && rng.next() < 0.35) {
      const t = b.target, d = Math.hypot(t.x - f.x, t.z - f.z), seen = !!b.known.get(t)?.seen && !t.hidden;
      const ranged = WEAPONS[t.weapon]?.kind === 'bow' || t.char === 'cleric', hpK = f.stats.hp / f.stats.maxHp;
      const S = CONTROL[f.char];
      let want = false;
      if (seen && Math.abs((t.y ?? 0) - (f.y ?? 0)) < 1.5) {
        if (f.char === 'shield') want = d > 2 && d < S.range - 0.5;
        else if (f.char === 'sword') want = d < 2.5 && (t.action?.kind === 'attack' || hpK < 0.6);
        else if (f.char === 'polearm') want = (ranged && d > 6 && d < 30) || (hpK < 0.4 && d < 6);
        else if (f.char === 'blunt') want = d > 1.8 && d < S.ahead + 1.5;
        else if (f.char === 'archer') want = (!ranged && d < S.radius + 0.3) || (ranged && d < 40 && t.action?.kind === 'draw');
      }
      if (want) { b.ctrlTap = true; if (f.char !== 'archer') f.yaw = yawTo(f, t.x, t.z); }
    }
    if (!b.look) setStance(f, 'stand');   // 探しに行っていなければ立つ（相手が見えたら立って戦う）
    // 近くに隠れている人の息遣いが聞こえたら、その場所を覚えて探す（息が荒いほど気づきやすい）
    if (!b.knownSpot) {
      for (const t of fighters) {
        if (t === f || !t.alive || !t.hidden) continue;
        const d = Math.hypot(t.x - f.x, t.z - f.z);
        if (d > HEAR_REACH || Math.abs((t.y ?? 0) - (f.y ?? 0)) > 1.5) continue;
        if (rng.next() < 0.05 * breathLevel(t) * (1 - d / HEAR_REACH * 0.5)) { b.knownSpot = t.hidden; break; }
      }
    }
    // 体力が少なく、相手が近い：近くのベッドやタンスへ逃げ込む
    b.hideCooldown -= 0.25;
    const H = world.hiding;
    if (H && !b.route && b.hideCooldown <= 0 && b.target && f.stats.hp < f.stats.maxHp * 0.4 && !(b.target.helpless > 0)) {
      const spot = H.freeNear(f.x, f.z, 30);
      b.hideCooldown = 8;
      if (spot) b.route = routeTo(spot, 'hide');
    }
    // 誰かが隠れるのを見た：探しに行く（相手が見えていて、無防備でなければ戦う方が先）
    if (H && !b.route && b.knownSpot && !b.target) b.route = routeTo(b.knownSpot, 'search');
    b.lastX = f.x; b.lastZ = f.z;
    // 道順を歩く。家を出る途中・洞窟の中を歩く途中で相手を見つけたら、道順をやめて戦う
    if (b.route) { followRoute(world); if ((b.route?.why !== 'leave' && b.route?.why !== 'cave') || !b.target) return; b.route = null; }
    b.ambushCooldown -= 0.25;
    if (!b.target) { b.hold = 0; if (!ambush(world) && !investigate(world)) wander(world); return; }
    b.ambush = null;
    const t = b.target, d = Math.hypot(t.x - f.x, t.z - f.z), weapon = w();
    const lowHp = f.stats.hp < f.stats.maxHp * 0.35;
    // 相手が必殺技を出している（無敵で、すぐ衝撃波が来る）：攻めずに離れる。届く所の中なら、ときどき後ろへ回避
    if (t.action?.kind === 'ult' && d < ULT_BURST.radius + 2) {
      b.input.attack = false; b.input.guard = false; b.input.left = false; b.hold = 0;
      b.input.forward = -1; b.input.strafe = 0; b.input.run = true; b.input.dodge = false;
      if (!f.action && b.dodgeCooldown <= 0 && f.stamina > 20 && d < ULT_BURST.radius && rng.next() < 0.5) {
        b.input.dodge = true; b.dodgeCooldown = 1.2; b.input.dodgeX = 0; b.input.dodgeY = -1;
      }
      return;
    }
    b.input.run = d > 9;
    b.input.left = false;
    // 弓兵：近づかれたらダガーに持ち替え、離れたら弓に戻す（押して離す 1 回で持ち替え）
    if (f.left === 'switch' && !f.action) {
      const wantMelee = d < 4.5, isMelee = f.weapon !== f.primary;
      if (wantMelee !== isMelee && (wantMelee || d > 9)) { b.input.left = true; b.input.attack = false; return; }
    }

    if (weapon.kind === 'bow') {
      // 弓：近すぎると下がる、中距離で横に動く、遠すぎると近づく
      if (d < 7) { b.input.forward = -1; b.input.strafe = b.strafeDir * 0.6; }
      else if (d > 26) { b.input.forward = 1; b.input.strafe = 0; }
      else { b.input.forward = 0; b.input.strafe = b.strafeDir * 0.7; }
      if (!f.action && !b.input.attack && b.attackCooldown <= 0 && f.stamina > 15) {
        b.input.attack = true;
        b.drawGoal = weapon.drawTime * (0.7 + rng.next() * 0.35);
      }
      b.input.guard = false;
      b.input.dodge = false;
      const close = t.action && ((t.action.kind === 'attack' && d < (WEAPONS[t.weapon]?.reach || 2) + 1.5) || (t.action.kind === 'claw' && !t.action.hit && d < t.action.move.reach + (t.action.move.lunge || 0) + 1));   // クリーチャーの振りかぶり
      if (close && b.dodgeCooldown <= 0 && f.stamina > 25 && rng.next() < 0.5) {
        b.input.dodge = true; b.input.attack = false;
        b.dodgeCooldown = 1 + rng.next();
        b.input.dodgeX = b.strafeDir * 0.5; b.input.dodgeY = -1;
      }
      return;
    }

    // 近接
    const reach = weapon.reach;
    const threat = t.action && ((((t.action.kind === 'attack' && !t.action.hit) || t.action.kind === 'charge') && d < (WEAPONS[t.weapon]?.reach || 2) + 1)
      || (t.action.kind === 'claw' && !t.action.hit && d < t.action.move.reach + (t.action.move.lunge || 0) + 1));   // クリーチャーの振りかぶりも楯で受ける
    if (f.shield && b.guardTimer <= 0 && threat && f.stamina > 20 && rng.next() < (lowHp ? 0.75 : 0.45)) b.guardTimer = 0.5 + rng.next() * 0.4;
    b.input.guard = b.guardTimer > 0;
    // 楯の技（data.js の SHIELD_MOVES）：相手が楯の届く所の正面にいるとき。構えている間に楯擊（攻擊ボタン）、
    // 相手が防禦を固めている・溜めているときは、左手を短く押して楯押（押し返して体勢を崩す）
    const sm = f.left === 'guard' && f.shield && SHIELD_MOVES[f.shield];
    if (sm && !f.action && b.attackCooldown <= 0 && d < 1.55 && f.stamina > 25 && Math.abs(wrap(yawTo(f, t.x, t.z) - f.yaw)) < 30) {
      if (b.input.guard && rng.next() < 0.3) {
        if (techSetOf(f.weapon)) b.tap = true; else b.input.attack = true;
        b.attackCooldown = 0.9 + rng.next() * 0.6;
        return;
      }
      if (!b.input.guard && (t.guarding || t.action?.kind === 'charge') && rng.next() < 0.45) {
        b.leftTap = true;   // 1 フレームだけ押す（combatInput）
        b.attackCooldown = 0.9 + rng.next() * 0.6;
        return;
      }
    }
    // 回避：相手の振りかぶりが見えたら、ときどき後ろか横へ避ける（盾があれば防御の方を多く使う）
    b.input.dodge = false;
    const dodgeChance = (f.shield ? 0.12 : 0.4) * (lowHp ? 1.4 : 1);
    if (threat && !b.input.guard && !f.action && b.dodgeCooldown <= 0 && f.stamina > 30 && rng.next() < dodgeChance) {
      b.input.dodge = true;
      b.dodgeCooldown = 1.2 + rng.next() * 1.5;
      const side = rng.next() < 0.5;
      b.input.dodgeX = side ? b.strafeDir : 0;
      b.input.dodgeY = side ? -0.3 : -1;
      return;
    }
    if (d > reach * 0.85) {
      b.input.forward = 1;
      b.input.strafe = 0;
      b.input.attack = false;
    } else {
      b.input.forward = d < reach * 0.5 ? -0.5 : 0;
      b.input.strafe = b.strafeDir * 0.4;
      const facing = Math.abs(wrap(yawTo(f, t.x, t.z) - f.yaw)) < 22;
      // 押して離す（1 回の攻撃）。押しっぱなしにしないよう、次の考えで離す
      const ready = facing && !f.action && !b.input.guard && b.attackCooldown <= 0;
      // 強攻撃（左手）：相手が防御している・ひるんでいるときに多く使う。スタミナが多く要る
      const heavyChance = t.guarding || t.stun > 0 ? 0.55 : 0.18;
      const set = techSetOf(f.weapon), a = f.action;
      if (f.left === 'heavy' && ready && !b.input.attack && b.hold <= 0 && f.stamina > weapon.stamina * 2 && rng.next() < heavyChance * (set ? 0.4 : 1)) {
        b.input.left = true;
        b.input.attack = false;
        b.attackCooldown = 0.5 + rng.next() * 0.8;
      } else if (set) {
        // 技：短く押す（振っている途中にもう一度押して次の段へ）・長押しで溜める（相手が防禦・ひるんでいると多く）・溜攻撃 1 の後にもう一度長押し
        b.input.attack = false;
        if (a?.kind === 'attack' && a.name === 'charge' && a.hit && b.wantC2 && b.hold <= 0) {
          b.hold = TECH.hold + 0.15 + rng.next() * 0.3; b.wantC2 = false;
        } else if (a?.kind === 'attack' && a.name === 'combo' && a.hit && !b.chained && rng.next() < 0.6) {
          b.tap = true; b.chained = true;
        } else if (ready && b.hold <= 0) {
          const chargeChance = t.guarding || t.stun > 0 ? 0.5 : 0.25;
          if (f.stamina >= set.charge.stamina * 0.5 && rng.next() < chargeChance) {
            b.hold = TECH.hold + 0.1 + rng.next() * 0.7;
            b.wantC2 = rng.next() < 0.5;   // 溜攻撃 2 を出すときにスタミナが足りなければ、出ない（game/techniques.js）
            b.attackCooldown = 0.6 + rng.next() * 0.6;
          } else if (f.stamina > set.combo[0].stamina) {
            b.tap = true; b.chained = false;
            b.attackCooldown = 0.25 + rng.next() * 0.7;
          }
        }
      } else {
        b.input.attack = !b.input.attack && ready && f.stamina > weapon.stamina;
        if (b.input.attack) b.attackCooldown = 0.25 + rng.next() * 0.7;
      }
    }
  }

  /**
   * 英雄の 3 つのボタン（2026-12-28 の 2 回目。game/hero-moves.js）へ、前の考えの押し方を写す（bot の作り直しは 8 回目）：
   * 防禦は全員が左手・楯押は副・強攻撃（長柄の左手）は強擊・弓兵の持ち替えは攻擊（短劍）か強擊（弓）・
   * 弓は強擊を長押しで引く・操はその技がある特殊の向き（2026-12-29 に並べ替えた）・奇跡はその奇跡がある特殊の向き
   */
  function kitInput({ attack, ult, miracle, control, leftTap, i }) {
    const K = KITS[f.char], bow = WEAPONS[f.weapon]?.kind === 'bow';
    const out = { attack: false, heavy: false, shield: false, left: !!i.guard, ult, control: false, specialSlot: 0,
      dodge: i.dodge, moveX: i.dodgeX, moveY: i.dodgeY, search: i.search, assist: b.target || null };
    if (f.char === 'archer') {
      if (i.left) { if (bow) out.attack = true; else out.heavy = true; }   // 持ち替え：弓 → 短劍の 1 段目／短劍 → 弓を引いてすぐ放つ
      else if (bow) out.heavy = !!attack;                                   // 弓：押している間引く
      else out.attack = !!attack;
    } else {
      out.attack = !!attack;
      if (f.left === 'heavy' && i.left) out.heavy = true;
      if (leftTap) out.shield = true;
    }
    // 特殊は待ち時間（f.sp）が明けていて、作ってある技の時だけ押す（押しても出ない時に押し続けない）
    const ready = (slot) => !(f.sp?.[slot] > 0) && specialOf(f, slot) && specialOf(f, slot).kind !== 'planned';
    const cs = K.sp.findIndex((e) => e.kind === 'ctrl');
    if (control && cs >= 0 && ready(cs)) { out.control = true; out.specialSlot = cs; }
    if (miracle) {
      const at = (list) => list.findIndex((e) => e.kind === 'miracle' && e.id === miracle);
      const slot = f.aura ? at(K.ex) : -1, s2 = slot >= 0 ? slot : at(K.sp);
      if (s2 >= 0 && ready(s2)) { out.control = true; out.specialSlot = s2; }
    }
    return out;
  }

  return {
    fighter,
    get target() { return b.target; },
    /** 確認用：歩いている道順と、覚えた隠れ場所 */
    get debug() { return { route: b.route && { why: b.route.why, i: b.route.i, pts: b.route.pts.map((q) => [+q.x.toFixed(1), +q.z.toFixed(1)]) }, known: b.knownSpot?.id ?? null, target: b.target?.name ?? null }; },
    /** 誰かが隠れるところを見た */
    knowSpot(spot) { if (!f.hidden) b.knownSpot = spot; },
    update(dt, world) {
      if (!f.alive) return 0;
      b.clock += dt;
      b.waitTimer -= dt;
      b.thinkTimer -= dt;
      b.attackCooldown -= dt;
      b.hold = Math.max(0, b.hold - dt);
      b.guardTimer -= dt;
      b.dodgeCooldown -= dt;
      b.strafeTimer -= dt;
      if (b.strafeTimer <= 0) { b.strafeTimer = 1 + rng.next() * 2; b.strafeDir = rng.next() < 0.5 ? -1 : 1; }
      if (b.thinkTimer <= 0) { b.lastThink = b.thinkTimer = 0.15 + rng.next() * 0.15; think(world); }
      rollOutFire();     // 火炎：回避を続けて転がり、火を消す

      // 隠れている・壁に隠れている・無防備なときは動かない
      if (f.hidden || f.cover || f.helpless > 0 || SCRIPTED_ACTS.has(f.action?.kind)) return 0;   // 致命攻撃・隠れる・出る・探す・引きずり出す間は、試合の計算が体を動かす
      // 相手がいれば、毎フレーム相手の方を向く（弓は矢が落ちる分だけ上を狙う）。道順を歩いている間は道の方
      const t = b.target;
      if (t && t.alive && !b.route) {
        b.input.yaw = yawTo(f, t.x, t.z);
        const weapon = w();
        if (weapon.kind === 'bow') {
          const d = Math.hypot(t.x - f.x, t.z - f.z);
          const v = weapon.speed * (0.45 + 0.55 * Math.min(1, (f.action?.t || weapon.drawTime) / weapon.drawTime));
          const s = Math.min(1, (COMBAT.gravity * d) / (v * v));
          b.input.pitch = (0.5 * Math.asin(s)) / DEG + (rng.next() - 0.5) * 2.5; // 少しぶれる
          // 引ききったら放つ
          if (f.action?.kind === 'draw' && f.action.t >= b.drawGoal) { b.input.attack = false; b.attackCooldown = 0.4 + rng.next() * 0.8; }
        }
      }
      f.pitch = b.input.pitch;

      // 向きはなめらかに変える（プレイヤーと同じく、鎧の重さで決まる速さまで。data.js の BODY_TURN）
      const dYaw = wrap(b.input.yaw - f.yaw);
      // 鎖童の騎頸で肩に乗られている間は向きを変えない（すぐ後ろの上にいる鎖童の方へ向き直ろうとして、回り続けないように。2026-12-06）
      const turnRate = (BODY_TURN.turn[f.weight] || BODY_TURN.turn.medium) * (f.riddenBy ? 0 : f.stun > 0 ? 0.3 : 1);
      const turned = { ...b.input, yaw: f.yaw + Math.sign(dYaw) * Math.min(Math.abs(dYaw), turnRate * dt) };
      // 崖の縁（2026-12-19）：進む向きの 1 m 先が EDGE m より深く下がっていれば、そちらへは進まない（中嶽の棚の道で戦っても落ちない。泳いでいる時は別）
      if ((turned.forward || turned.strafe) && world.groundAt && !f.swimming) {
        const a = turned.yaw * DEG, mx = -Math.sin(a) * turned.forward + Math.cos(a) * turned.strafe, mz = -Math.cos(a) * turned.forward - Math.sin(a) * turned.strafe, ml = Math.hypot(mx, mz);
        const y0 = f.y ?? world.heightAt(f.x, f.z);
        if (ml > 0.01 && y0 - world.groundAt(f.x + mx / ml, f.z + mz / ml, y0) > EDGE) { turned.forward = 0; turned.strafe = 0; b.stuckTimer += dt * 2; }
      }
      const mag = moveFighter(f, turned, dt, world);
      f.gait = mag > 0.05 ? (turned.run && canRun(f) ? 'run' : 'walk') : 'still';   // 足音の大きさ（game/senses.js）
      return mag;
    },
    /** 攻撃された：攻撃した人の居場所が分かる（見えていなくても。遠くから射られたときなど） */
    alert(attacker) {
      if (!attacker || attacker === f || !attacker.alive) return;
      const k = b.known.get(attacker);
      if (!k?.seen && !k?.tracked) b.known.set(attacker, { x: attacker.x, y: attacker.y, z: attacker.z, age: 0, seen: false, track: k?.track ?? 0, tracked: false });
    },
    /** 確認用：気づいたことを全部忘れる */
    forget() { b.known.clear(); b.look = null; b.target = null; },
    /** 確認用：気づいている相手 */
    get knows() { return [...b.known].map(([t, k]) => ({ name: t.name, seen: k.seen, tracked: !!k.tracked, age: +k.age.toFixed(1) })); },
    get looking() { return b.look && { name: b.look.t.name, arrived: b.look.arrived }; },
    /** 戦闘の入力（combat.control に渡す） */
    get combatInput() {
      const i = b.input;
      // 技のある武器は、短く押す（1 フレームだけ）と長押しを分ける（押したままだと溜めになるため）
      // 隠れ場所・壁裏からの背刺は、1 フレームだけ押す（critTap）
      const attack = b.critTap || (techSetOf(f.weapon) && !f.hidden && !f.cover ? (b.tap || b.hold > 0) : i.attack);
      b.tap = false;
      b.critTap = false;
      // 左手ボタン：盾持ちは防御（楯押は 1 フレームだけ押す）、ほかは強攻撃・持ち替え
      const leftTap = b.leftTap;
      b.leftTap = false;
      const ult = b.ultTap;
      b.ultTap = false;
      const miracle = b.miracleTap;
      b.miracleTap = null;
      const control = b.ctrlTap;
      b.ctrlTap = false;
      // assist：狙っている相手（寄せは、この相手を先に選ぶ。2026-12-28。弓の狙いは上の pitch で bot が決める）
      const K = KITS[f.char];
      if (K && !f.creature) return kitInput({ attack, ult, miracle, control, leftTap, i });
      return { attack, ult, miracle, control, left: f.left === 'guard' ? i.guard || leftTap : i.left, dodge: i.dodge, moveX: i.dodgeX, moveY: i.dodgeY, search: i.search, assist: b.target || null };
    },
  };
}
