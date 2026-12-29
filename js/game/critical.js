// 致命攻撃と背刺（計算だけ。PlayCanvas に依存しない。game/combat.js から使う）。2026-12-05 利用者の指示：暗殺は無くし、致命攻撃を足す
//   致命攻撃（fatal）：無防備な相手（helpless：楯を崩された・雷痺・引きずり出された）に、攻擊ボタンで。前からでも後ろからでも
//   背刺（back）：背刺を取れる相手（英雄・耕屍など）の背後に回って、攻擊ボタンで。相手がどんな状態でも取れる（無敵の間は除く）
//   傷：武器の強さ（WEAPONS の damage）× 倍率（致命攻撃 CRITICAL.fatal・背刺 CRITICAL.back。致命攻撃の方が強い）。楯・回避では防げない。
//       倒しきれなければ、される側は倒れた姿から起き上がる（getup）
//   動き：武器ごと（data.js の CRITICAL.byWeapon）。相手の背中側からは背中から刺す動き、前からは前の動き。される側にも動きを流す
//         （前の暗殺の動きを使い回す。CRITICAL.moves）。引きずり出されて床に仰向けの相手には、引きずり出す動きの続き（剣を突き下ろす）
//   流れ：寄る（approach。動き始めの所まで素早く寄る）→ 動き（strike。決まった時刻に刺す）→ 動き終わりの所へ体を移す
//   クリーチャー（耕屍。2026-12-05 利用者の指示）：致命攻撃は正面からだけ（相手の前の左右 90 度）。背刺はしない。
//     動きと傷の元は CREATURES の crit（傷は base × CRITICAL.fatal）。クリーチャー同士は入れない
// 数値は game/data.js の CRITICAL・HIDE_ACTS
import { CRITICAL, WEAPONS, HIDE_ACTS, CREATURES } from './data.js';
import { inRoom } from './hiding.js';

const DEG = Math.PI / 180;
const wrap = (a) => ((a + 540) % 360) - 180;
/** from から to への向き（度。戦う人の向きの約束：-Z が前） */
const yawToward = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z)) / DEG;
const fwdOf = (yaw) => [-Math.sin(yaw * DEG), -Math.cos(yaw * DEG)];
const rightOf = (yaw) => [Math.cos(yaw * DEG), -Math.sin(yaw * DEG)];
/** 動きが決まっていない武器：0.9 m まで寄って、強い一撃（される側は crit_v） */
const PLAIN = { clip: 'heavy', fit: true, victim: 'crit_v', gap: 0.9, hit: 0.35, vhit: 0.0, time: 0.9, end: { r: 0, f: 0, yaw: 0 } };   // fit：動きの長さを time に合わせて流す
/** される側が動けない行動（ほかの誰かに刺されている・引きずり出されている・隠れる・出る） */
const BUSY_VICTIM = new Set(['critted', 'dragged', 'hideIn', 'hideOut']);
/** 攻める側がこの行動の間は、始められない */
const BUSY_ATTACKER = new Set(['critical', 'critted', 'dragged', 'downed', 'hideIn', 'hideOut', 'search', 'drag', 'ult', 'control', 'getup']);

/** 背刺を取れる相手か：英雄はみな取れる。クリーチャーは CREATURES の backstab（耕屍・誦屍・斧屍・鎖童。2026-12-06 から鎖童も） */
export const backstabbable = (t) => (t.creature ? !!t.backstab : true);
/** 正面からの致命の一撃を入れられない相手（叢鬼。2026-12-06。利用者の指示「草人間に致命の一撃は不可能です」。CREATURES の noFatal） */
export const fatalProof = (t) => !!(t.creature && CREATURES[t.creature]?.noFatal);

/** 近接の武器（弓兵が弓を持っているときは、持ち替える短劍） */
export const meleeWeapon = (f) => (WEAPONS[f.weapon]?.kind === 'bow' ? f.sidearm || 'dagger' : f.weapon);

/**
 * @param {object} o
 * @param {object[]} o.fighters 英雄とクリーチャー（match.bodies）
 * @param {(f: object) => number} o.yOf 足の高さ
 * @param {(f: object, dx: number, dz: number) => void} o.move 動かす（木や壁を避ける）
 * @param {(t: object, f: object, type: string, amount: number) => void} o.wound 傷を与える（game/combat.js の criticalWound）
 * @param {(f: object) => void} [o.ready] 始める前の支度（隠れ場所・壁から出す・立つ・弓を短劍に持ち替える）
 * @param {object} [o.sight] 視線をさえぎる物（game/sight.js）。家の壁・家具越しには入れない
 * @param {(type: string, data: object) => void} o.emit
 */
export function createCritical({ fighters, yOf, move, wound, ready = null, sight = null, emit, kin = null }) {
  /**
   * f が t に致命攻撃・背刺を入れられるか。入れられれば 'fatal'・'back'・'down'（床に倒れた相手への致命攻撃）、入れられなければ null
   */
  function check(f, t) {
    if (!f.alive || !t.alive || t === f || t.hidden) return null;   // 隠れている人から飛び出して入れるのは良い（攻める側の ready が出す）
    if (t.invuln > 0 || t.action?.kind === 'ult') return null;   // 必殺技の最中・蘇ったばかり（無敵）
    if (BUSY_VICTIM.has(t.action?.kind) || BUSY_ATTACKER.has(f.action?.kind)) return null;
    if (t.swimming || t.falling || t.ladder || f.swimming || f.falling || f.ladder || (t.lift || 0) > 0.3) return null;
    if (t.action?.kind === 'dodge') return null;   // 転がっている相手は捕まえられない
    if (Math.abs(yOf(t) - yOf(f)) > 1.0) return null;
    if (kin ? kin(f, t) : f.creature && t.creature) return null;   // クリーチャー同士（訓練場では、魔物の自分と相手の魔物は入れられる）
    if (t.under || t.submerged) return null;   // 叢鬼が地中にいる（頭しか出ていない）・潜潮で水に沈んでいる
    if (t.action?.kind === 'art' && t.action.art === 'sphere') return null;   // 天水鏡で水の球に包まれている
    if (!reachable(f, t)) return null;
    const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
    const facing = Math.abs(wrap(yawToward(f, t) - f.yaw)) <= CRITICAL.face / 2;
    // クリーチャー（耕屍）：正面からだけ、無防備な相手へ（床に倒れた相手・背刺は無し）
    if (f.creature) {
      if (!CREATURES[f.creature]?.crit || !(t.helpless > 0) || t.action?.kind === 'downed' || d > CRITICAL.reach || !facing) return null;
      return Math.abs(wrap(yawToward(t, f) - t.yaw)) <= 90 ? 'fatal' : null;
    }
    // 床に仰向け（引きずり出された）：無防備の間、近くから
    if (t.action?.kind === 'downed') {
      const p = lieAt(t);
      return t.helpless > 0 && (Math.hypot(p.x - f.x, p.z - f.z) <= CRITICAL.reach || d <= CRITICAL.reach) ? 'down' : null;
    }
    // 無防備：前からでも後ろからでも
    if (t.helpless > 0 && d <= CRITICAL.reach && facing && !fatalProof(t)) return 'fatal';
    // 背刺：相手の背中側から（相手がどんな状態でも）
    if (!backstabbable(t) || d > CRITICAL.backReach || !facing) return null;
    const behind = Math.abs(wrap(yawToward(t, f) - (t.yaw + 180))) <= CRITICAL.backArc / 2;
    return behind ? 'back' : null;
  }

  /**
   * 壁越しには入れない（前の暗殺と同じ決まり。2026-11-14）：タンス・ベッドからは同じ部屋の中の相手だけ、
   * 壁裏隠れからは壁の前（外へ向く側）の相手だけ。ほかは、胸の高さで家の壁・家具にさえぎられない相手だけ
   */
  function reachable(f, t) {
    if (f.hidden) return inRoom(f.hidden.room, t.x, t.z, -0.3);
    if (f.cover && (t.x - f.x) * f.cover.seg.nx + (t.z - f.z) * f.cover.seg.nz < -0.15) return false;
    if (!sight) return true;
    const p = t.action?.kind === 'downed' ? lieAt(t) : t, fy = yOf(f) + 1.1, ty = yOf(t) + (t.action?.kind === 'downed' ? 0.6 : 1.1);
    return !sight.blocked([f.x, fy, f.z], [p.x, ty, p.z], { wallsOnly: true });
  }

  /** f の近くで致命攻撃・背刺を入れられる、一番よい相手 { target, type } か null（致命攻撃を背刺より先に。同じなら近い方） */
  function find(f, opts = null) {
    let best = null, bd = Infinity;
    for (const t of fighters) {
      const type = check(f, t);
      if (!type) continue;
      if (type === 'back' && opts?.back === false) continue;   // 攻擊ボタンでは背刺を入れない（英雄。2026-12-28 の 2 回目。背刺は特殊攻撃だけ）
      const d = Math.hypot(t.x - f.x, t.z - f.z) + (type === 'back' ? 10 : 0);
      if (d < bd) { bd = d; best = { target: t, type }; }
    }
    return best;
  }

  /** 動きを選ぶ：相手の背中側か前か、武器ごと。床に倒れた相手は、引きずり出す動きの続き（片手劍・雙劍）か前の動き */
  function pick(f, t, type) {
    if (f.creature) return { move: CREATURES[f.creature].crit, behind: false };   // 耕屍：正面から鍬を打ち下ろす
    const weapon = meleeWeapon(f);
    const set = CRITICAL.byWeapon[weapon];
    if (type === 'down') {
      const d = t.action, D = (HIDE_ACTS[d.spot?.kind] || HIDE_ACTS.wardrobe).drag;
      // される側は、床に仰向けの姿（hold）から、引きずり出される動きの続き（刺される時刻 kill）を流す。vhit は vfrom からの秒
      const victim = { victim: D.victim, vfrom: D.hold, vhit: D.kill - D.hold };
      // 引きずり出した本人が、引きずり出す動きを持つ武器で、引きずり出し終わった所に立ったままなら、その続き（剣を突き下ろす）
      const at = d.byAt;
      if ((weapon === 'armingsword' || weapon === 'dualsword') && d.by === f && at
        && Math.hypot(f.x - at.x, f.z - at.z) < 0.3 && Math.abs(wrap(f.yaw - at.yaw)) < 25) {
        return { move: { clip: D.clip, from: D.down, hit: D.kill - D.down, time: D.time - D.down, end: D.end, stay: true, ...victim }, behind: false, at };
      }
      // ほかは、床に倒れた体の横へ寄って、前からの致命攻撃の動き
      const M = (set?.front && CRITICAL.moves[set.front]) || PLAIN;
      return { move: { ...M, ...victim }, behind: false, lie: lieAt(t) };
    }
    const behind = Math.abs(wrap(yawToward(t, f) - (t.yaw + 180))) < 90;
    const key = set && (behind ? set.back : set.front);
    return { move: (key && CRITICAL.moves[key]) || PLAIN, behind };
  }

  /** 始める（攻擊ボタンで。隠れ場所・壁から出す・立つのは ready） */
  function start(f, t, type) {
    ready?.(f);
    const { move: mv, behind, at, lie } = pick(f, t, type);
    if (at) { f.x = at.x; f.z = at.z; f.yaw = at.yaw; }   // 引きずり出し終わった所と向き（動きの続きが合う）
    f.action = { kind: 'critical', t: 0, target: t, type, phase: mv.stay ? 'strike' : 'approach', move: mv, back: behind, lie, hit: false };
    f.guarding = false;
    f.sprinting = false;
    // される側：寄っている間から、何もできない（背刺は、していたことを取りやめる）。動きは寄り終わってから流す
    if (t.cover) t._uncover = true;
    t.guarding = false;
    t.action = { kind: 'critted', t: 0, by: f, clip: null, wait: true, down: type === 'down' ? t.action : null };
    if (mv.stay) begin(f, f.action);
    emit('critical', { attacker: f, target: t, type });
  }

  /** 床に仰向けの体の腰の所（引きずり出された所から。HIDE_ACTS の lie） */
  function lieAt(t) {
    const d = t.action, D = (HIDE_ACTS[d.spot?.kind] || HIDE_ACTS.wardrobe).drag, L = D.lie || { r: 0, f: 0 };
    const yaw = d.spot ? d.spot.yaw : t.yaw;
    const [fx, fz] = fwdOf(yaw), [rx, rz] = rightOf(yaw);
    return { x: t.x + rx * L.r + fx * L.f, z: t.z + rz * L.r + fz * L.f };
  }

  /** 寄る先（位置と向き）：背中側からは相手の真後ろ、前からは相手の前（今いる側）。床に倒れた相手は、体の腰の横 */
  function goal(f, a) {
    const t = a.lie || a.target, gap = a.move.gap ?? 1;
    if (a.back) {
      const [fx, fz] = fwdOf(t.yaw);
      return { x: t.x - fx * gap, z: t.z - fz * gap, yaw: t.yaw };
    }
    let dx = f.x - t.x, dz = f.z - t.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    const g = { x: t.x + dx * gap, z: t.z + dz * gap };
    g.yaw = yawToward(g, t);
    return g;
  }

  /** 動き始め：される側に動きを流す（刺す時刻 hit に、される側の刺される時刻 vhit が来るように） */
  function begin(f, a) {
    const t = a.target, mv = a.move;
    if (!a.back && !mv.stay && !a.lie) t.yaw = yawToward(t, f);   // 前からは、相手がこちらを向く（床に倒れた相手は向きを変えない）
    const vfrom = mv.vfrom ?? 0;
    const lead = (mv.vhit ?? 0) - mv.hit;   // 正：される側の動きを、その秒だけ先へ進めて流し始める。負：その秒だけ待ってから流す
    t.action = { kind: 'critted', t: 0, by: f, clip: mv.victim, from: vfrom + Math.max(0, lead), delay: Math.max(0, -lead), down: t.action?.down || null };
    a.phase = 'strike';
    a.t = 0;
  }

  /** 進める（毎フレーム。a.t はもう進めてある） */
  function update(f, a, dt) {
    const t = a.target;
    if (a.phase === 'approach') {
      if (!t.alive) { f.action = null; return; }
      const g = goal(f, a);
      const dx = g.x - f.x, dz = g.z - f.z, d = Math.hypot(dx, dz);
      const step = Math.min(d, CRITICAL.dash * dt);
      if (d > 1e-3) move(f, (dx / d) * step, (dz / d) * step);
      f.yaw = g.yaw;
      if (d - step > 0.06 && a.t < CRITICAL.approach) return;
      f.x = g.x; f.z = g.z; f.yaw = g.yaw;
      begin(f, a);
      return;
    }
    // 動き：決まった時刻に刺す
    if (!a.hit && a.t >= a.move.hit) {
      a.hit = true;
      if (t.alive && t.action?.kind === 'critted' && t.action.by === f) {
        const base = f.creature ? (CREATURES[f.creature]?.crit?.base ?? 20) : (WEAPONS[meleeWeapon(f)]?.damage || 20);
        const amount = base * (a.type === 'back' ? CRITICAL.back : CRITICAL.fatal);
        wound(t, f, a.type, amount);
      }
    }
    if (a.t >= a.move.time) {
      // 動き終わりの体の位置と向き（滑斬は相手を通り過ぎて振り向いている）。見た目は動きの最後の姿のまま切り替える
      const e = a.move.end;
      if (e && (e.r || e.f || e.yaw)) {
        const [fx, fz] = fwdOf(f.yaw), [rx, rz] = rightOf(f.yaw);
        if (e.r || e.f) move(f, rx * e.r + fx * e.f, rz * e.r + fz * e.f);
        f.yaw -= e.yaw;   // 右回りが正（向きの角度は左回りが正）
      }
      f.snapPose = true;
      f.action = null;
    }
  }

  /** 刺す前に、攻める人が倒れた・動けなくなった：される側を放す */
  function cancel(f) {
    const a = f.action;
    if (a?.kind !== 'critical' || a.hit) return;
    const t = a.target;
    if (t.action?.kind === 'critted' && t.action.by === f) t.action = t.action.down || null;
    f.action = null;
  }

  return { check, find, start, update, cancel };
}
