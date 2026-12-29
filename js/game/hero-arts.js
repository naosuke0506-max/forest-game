// 英雄の特殊・特式のうち、体を運ぶ・沈む・映す技（2026-12-29。4 回目：蒼溟聖騎。docs/DESIGN.md の「4 回目：蒼溟聖騎の特殊・特式をゲームへ」）。
//   計算だけ（PlayCanvas に依存しない。game/hero-moves.js から使う）。行動は { kind: 'art', art, phase, clip, dur, t } で、見た目（render/character-view.js）は
//   clip を dur 秒に合わせて流す（phase が替わるたびに流し直す）。数は game/kits.js の ARTS
//   潜潮・深淵潜（dive）：水に沈み（f.submerged＝傷を受けない・狙われない）、水の下を相手の背後へ泳ぎ、飛び出して突く。背後から入れられれば背刺。
//     深淵潜は 3 人まで続ける（最後の 1 人だけ背刺。前の人には深い突き）
//   水鏡（mirror）：楯の前に水の鏡。開いている間に前から来た近接ははね返し（攻めた人がよろめき、こちらは次の技が強化版）、矢と飛ぶ奇跡は撃った人へ返す
//   奔流（surf）：スティックを倒した横へ、水に乗って 10 m 滑る。通り道の敵を押し流して濡らし、もう濡れていた敵は倒す
//   水龍鞭（mirror の特式ではなく、水鞭の特式）：前 10 m へ水の龍を 2 度振るう。当たると濡が満ちる
//   天水鏡（sphere）：体を水の球で包み、3 秒の間どの向きからの攻撃もはね返す。最後に球を弾けさせて、まわりを押し流す
//   大海流（tide）：大波を呼んで乗り、前へ 14 m。通り道の敵を呑み込んで運び、最後に跳んで波ごと叩きつける（濡が満ちて倒れる）
import { WEAPONS } from './data.js';
import { ARTS } from './kits.js';

const DEG = Math.PI / 180;
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
/** 折れ線 [[秒, 値], …] の値（端は端の値のまま） */
export function curveAt(pts, t) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [t1, v1] = pts[i];
    if (t <= t1) { const [t0, v0] = pts[i - 1]; const u = (t - t0) / Math.max(1e-6, t1 - t0); return v0 + (v1 - v0) * u * u * (3 - 2 * u); }
  }
  return pts[pts.length - 1][1];
}
/** 向き（度）の前（x, z） */
const fwd = (yaw) => [-Math.sin(yaw * DEG), -Math.cos(yaw * DEG)];
const yawTo = (dx, dz) => Math.atan2(-dx, -dz) / DEG;

/**
 * @param {object} c 試合の計算の部品（combat.js が hero-moves 経由で渡す）
 *   now・emit・shove(f, dx, dz)・fighters・hitRadius・pick(f, reach)・critical・critGuard・afflict・knock(t, fromX, fromZ, push, stun, time)・slamDown(f, t)・
 *   hurt(t, raw, f, opts)（傷を与えて、その結果 { amount, guarded, steady, just } か null）・clear(f, t)（間に家の壁が無い）・yOf・kin(f, t)
 */
export function createHeroArts(c) {
  const { emit } = c;
  const weaponDmg = (f) => WEAPONS[f.weapon]?.damage || 20;
  /** 当てられる相手か（自分・仲間・倒れた・隠れた・沈んだ人は除く） */
  const foe = (f, t) => t !== f && t.alive && !t.hidden && !t.submerged && !(c.kin && c.kin(f, t));

  /** 行動を始める（phase ごとに動きを流し直す） */
  function setPhase(f, a, phase, clip, dur) {
    a.phase = phase; a.clip = clip; a.dur = dur; a.t = 0; a.seq = (a.seq || 0) + 1;
  }
  /** 前へ go[2] m を go[0]〜go[1] 秒の間に進む（始めは速く、だんだん遅く）。dir は向き（度） */
  function goStep(f, a, go, dir) {
    const [t0, t1, m] = go;
    if (a.t < t0) return;
    const u = Math.min(1, (a.t - t0) / Math.max(0.05, t1 - t0)), e = 1 - (1 - u) * (1 - u);
    const k = m * (e - (a.went || 0));
    a.went = e;
    a.moving = u < 1;
    if (k > 0) { const [fx, fz] = fwd(dir); c.shove(f, fx * k, fz * k); }
  }

  // ---------------- 始める ----------------
  /** 特殊ボタンで始める（sp は技の表の 1 つ。io.side：スティックの横 −1 左／+1 右）。出せなければ false */
  function start(f, sp, io = {}) {
    const A = ARTS[sp.art];
    if (!A) return false;
    const base = { kind: 'art', art: sp.art, kit: 'sp', step: sp.slot, name: sp.name, ex: !!sp.ex, t: 0, hits: 0, struck: [] };
    if (sp.art === 'dive') {
      const reach = sp.reach ?? A.reach;
      const t = c.pick(f, reach);
      if (!t) return false;
      f._focus = t;
      f.action = { ...base, target: t, left: (sp.chain ?? 1) - 1, reach, done: [] };
      setPhase(f, f.action, 'in', A.clipIn, A.inTime);
      emit('waterArt', { fighter: f, art: 'dive', phase: 'in', x: f.x, y: c.yOf(f), z: f.z });
      return true;
    }
    if (sp.art === 'mirror') {
      f.action = { ...base, parried: 0 };
      setPhase(f, f.action, 'go', A.clip, A.time);
      emit('waterArt', { fighter: f, art: 'mirror', phase: 'open', x: f.x, y: c.yOf(f), z: f.z });
      return true;
    }
    if (sp.art === 'surf') {
      // 滑る向き：スティックの横（倒していなければ右）。その向きの近くに敵がいれば、その敵へ（横＝遠くの敵へ／動き回る）
      const side = io.side < 0 ? -1 : 1;
      let dir = f.yaw - side * 90;
      let best = null, bd = Infinity;
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
        if (d < 2 || d > A.aimReach || Math.abs(wrap(yawTo(dx, dz) - dir)) > A.aim || !c.clear(f, t)) continue;
        if (d < bd) { bd = d; best = t; }
      }
      if (best) dir = yawTo(best.x - f.x, best.z - f.z);
      f.yaw = dir;
      f.action = { ...base, dir, side };
      setPhase(f, f.action, 'go', A.clip, A.time);
      emit('waterArt', { fighter: f, art: 'surf', phase: 'start', x: f.x, y: c.yOf(f), z: f.z, dir });
      return true;
    }
    if (sp.art === 'dragon') {
      const t = c.pick(f, A.reach);
      if (t) f.yaw = yawTo(t.x - f.x, t.z - f.z);
      f.action = { ...base, dir: f.yaw };
      setPhase(f, f.action, 'go', A.clip, A.time);
      emit('waterArt', { fighter: f, art: 'dragon', phase: 'start', x: f.x, y: c.yOf(f), z: f.z, dir: f.yaw });
      return true;
    }
    if (sp.art === 'sphere') {
      f.action = { ...base, parried: 0, held: 0 };
      setPhase(f, f.action, 'in', A.clipIn, A.inTime);
      emit('waterArt', { fighter: f, art: 'sphere', phase: 'in', x: f.x, y: c.yOf(f), z: f.z });
      return true;
    }
    if (sp.art === 'tide') {
      const t = c.pick(f, A.aimReach);
      if (t) f.yaw = yawTo(t.x - f.x, t.z - f.z);
      f.action = { ...base, dir: f.yaw, slammed: false, called: false };
      setPhase(f, f.action, 'go', A.clip, A.time);
      emit('waterArt', { fighter: f, art: 'tide', phase: 'call', x: f.x, y: c.yOf(f), z: f.z, dir: f.yaw });
      return true;
    }
    return false;
  }

  // ---------------- 毎フレーム ----------------
  function update(f, a, dt) {
    const A = ARTS[a.art];
    if (a.art === 'dive') return dive(f, a, A, dt);
    if (a.art === 'mirror') {
      if (a.t >= a.dur) end(f);
      return;
    }
    if (a.art === 'surf') return surf(f, a, A);
    if (a.art === 'dragon') return dragon(f, a, A);
    if (a.art === 'sphere') return sphere(f, a, A);
    if (a.art === 'tide') return tide(f, a, A);
  }
  function end(f) {
    f.action = null;
    f.lift = 0;
    f.submerged = false;
  }

  /** 潜潮・深淵潜 */
  function dive(f, a, A, dt) {
    const t = a.target;
    const ok = t && t.alive && !t.hidden;
    f._artLift = true;
    if (a.phase === 'in') {
      f.lift = curveAt(A.liftIn, a.t);
      f.submerged = a.t >= A.hide[0];
      if (a.t >= a.dur) {
        if (!ok) { surface(f, a, A); return; }
        setPhase(f, a, 'swim', null, A.swimMax);   // 動きは沈む動きの最後の姿のまま
        a.swim = 0;
      }
      return;
    }
    if (a.phase === 'swim') {
      f.lift = A.depth;
      f.submerged = true;
      a.swim += dt;
      if (!ok) { surface(f, a, A); return; }
      // 相手の背中の後ろ（behind m）へ、水の下を進む
      const [bx, bz] = fwd(t.yaw);
      const gx = t.x - bx * (c.hitRadius(t) + A.behind), gz = t.z - bz * (c.hitRadius(t) + A.behind);
      const dx = gx - f.x, dz = gz - f.z, d = Math.hypot(dx, dz);
      const step = Math.min(d, A.speed * dt);
      if (d > 1e-3) { c.shove(f, (dx / d) * step, (dz / d) * step); f.yaw = yawTo(dx, dz); }
      a.moving = true;
      if (d - step < 0.08 || a.swim >= A.swimMax) {
        f.yaw = yawTo(t.x - f.x, t.z - f.z);
        setPhase(f, a, 'out', A.clipOut, A.outTime);
        a.thrust = false;
        emit('waterArt', { fighter: f, art: 'dive', phase: 'out', x: f.x, y: c.yOf(f), z: f.z });
      }
      return;
    }
    // 飛び出す
    f.lift = curveAt(A.liftOut, a.t);
    f.submerged = a.t < A.hide[1];
    a.moving = false;
    if (ok && a.t < A.thrust) f.yaw = yawTo(t.x - f.x, t.z - f.z);
    if (!a.thrust && a.t >= A.thrust) {
      a.thrust = true;
      a.done.push(t);
      // 最後の 1 人：背後から入れられれば背刺（致命の特殊）
      if (ok && a.left <= 0) {
        const type = c.critical.check(f, t);
        if (type) {
          f.lift = 0; f.submerged = false; f.action = null;
          c.critical.start(f, t, type);
          c.critGuard(f); c.critGuard(t);
          emit('waterArt', { fighter: f, art: 'dive', phase: 'stab', x: f.x, y: c.yOf(f), z: f.z, target: t });
          return;
        }
      }
      if (ok) {
        // 深い突き：背中側からは深く（楯では受けられない向き）。濡を溜める
        const behind = Math.abs(wrap(yawTo(f.x - t.x, f.z - t.z) - t.yaw)) > 90;
        const d = Math.hypot(t.x - f.x, t.z - f.z);
        if (d <= c.hitRadius(t) + A.thrustReach) {
          const res = c.hurt(t, weaponDmg(f) * (behind ? A.back : A.dmg), f, { fromX: f.x, fromZ: f.z, power: 'h' });
          if (res && !res.just && t.alive) {
            c.afflict(t, 'water', A.buildup * (res.guarded ? 0.5 : 1), f);
            if (!res.steady && !res.guarded) c.knock(t, f.x, f.z, A.push, A.stun, 0.4);
          }
          emit('waterArt', { fighter: f, art: 'dive', phase: 'thrust', x: f.x, y: c.yOf(f), z: f.z, target: t, hit: !!res });
        }
      }
    }
    // 深淵潜：次の相手へ潜り直す
    if (a.thrust && a.left > 0 && a.t >= A.next) {
      const next = nextFoe(f, a.reach, a.done);
      if (next) {
        a.left--;
        a.target = next;
        f._focus = next;
        setPhase(f, a, 'in', A.clipIn, A.inTime);
        emit('waterArt', { fighter: f, art: 'dive', phase: 'in', x: f.x, y: c.yOf(f), z: f.z });
        return;
      }
      a.left = 0;
    }
    if (a.t >= a.dur) end(f);
  }
  /** 潜ったが相手がいなくなった：その場で浮かび上がる（突きは出さない） */
  function surface(f, a, A) {
    setPhase(f, a, 'out', A.clipOut, A.outTime);
    a.thrust = true; a.left = 0;
    emit('waterArt', { fighter: f, art: 'dive', phase: 'out', x: f.x, y: c.yOf(f), z: f.z });
  }
  /** 深淵潜の次の相手（まだ突いていない、近い敵） */
  function nextFoe(f, reach, done) {
    let best = null, bd = Infinity;
    for (const t of c.fighters) {
      if (!foe(f, t) || done.includes(t)) continue;
      const d = Math.hypot(t.x - f.x, t.z - f.z);
      if (d > reach || Math.abs(c.yOf(t) - c.yOf(f)) > 2.5 || !c.clear(f, t)) continue;
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  /** 奔流：横へ滑り、通り道の敵を押し流す */
  function surf(f, a, A) {
    goStep(f, a, A.go, a.dir);
    f.yaw = a.dir;
    if (a.t >= A.go[0] && a.t <= A.go[1] + 0.05) {
      const [fx, fz] = fwd(a.dir);
      for (const t of c.fighters) {
        if (!foe(f, t) || a.struck.includes(t)) continue;
        const dx = t.x - f.x, dz = t.z - f.z;
        if (Math.hypot(dx, dz) > A.width + c.hitRadius(t) || Math.abs(c.yOf(t) - c.yOf(f)) > 1.8) continue;
        a.struck.push(t);
        const wet = t.wet > 0;
        const res = c.hurt(t, weaponDmg(f) * A.dmg, f, { fromX: f.x, fromZ: f.z, power: 'h' });
        if (!res || res.just) continue;
        a.hits++;
        if (t.alive) c.afflict(t, 'water', A.buildup * (res.guarded ? 0.5 : 1), f);
        if (!t.alive || res.steady) continue;
        if (wet && !res.guarded) c.slamDown(f, t);   // もう濡れていた：足をすくわれて倒れる
        else {
          // 通り道の横へ押し流す（滑る向きの左右、相手のいる側へ）
          const sx = dx * fz - dz * fx >= 0 ? 1 : -1;   // 右なら +
          const px = -fz * sx, pz = fx * sx;
          c.knock(t, t.x - px - fx * 0.5, t.z - pz - fz * 0.5, A.push, A.stun, 0.5);
        }
        emit('waterArt', { fighter: f, art: 'surf', phase: 'hit', x: t.x, y: c.yOf(t), z: t.z, target: t });
      }
    }
    if (a.t >= a.dur) end(f);
  }

  /** 水龍鞭：前 10 m へ 2 度 */
  function dragon(f, a, A) {
    goStep(f, a, A.go, a.dir);
    f.yaw = a.dir;
    while (a.hits < A.hits.length && a.t >= A.hits[a.hits]) {
      const n = a.hits++;
      emit('waterArt', { fighter: f, art: 'dragon', phase: 'lash', n, x: f.x, y: c.yOf(f), z: f.z, dir: a.dir, reach: A.reach });
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
        if (d > A.reach + c.hitRadius(t) || Math.abs(c.yOf(t) - c.yOf(f)) > 2.2) continue;
        if (d > 0.8 && Math.abs(wrap(yawTo(dx, dz) - a.dir)) > A.arc / 2) continue;
        if (!c.clear(f, t)) continue;
        const res = c.hurt(t, weaponDmg(f) * A.dmg, f, { fromX: f.x, fromZ: f.z, power: 'h', physical: false });
        if (!res || res.just || !t.alive) continue;
        c.afflict(t, 'water', res.guarded ? 50 : 100, f);   // 濡が満ちる（楯で受けたら半分）
        if (!res.steady && !res.guarded) c.knock(t, f.x, f.z, A.push, 0.6, 0.45);
        emit('waterArt', { fighter: f, art: 'dragon', phase: 'hit', x: t.x, y: c.yOf(t), z: t.z, target: t });
      }
    }
    if (a.t >= a.dur) end(f);
  }

  /** 天水鏡：包む → 保つ → 弾ける */
  function sphere(f, a, A) {
    if (a.phase === 'in') {
      if (a.t >= a.dur) { setPhase(f, a, 'hold', A.clipHold, 1.0); a.held = 0; }
      return;
    }
    if (a.phase === 'hold') {
      a.held += Math.min(0.1, a.t - (a._lt ?? 0));
      a._lt = a.t;
      if (a.held >= A.hold || (a.release && a.held >= A.minHold)) {
        setPhase(f, a, 'out', A.clipOut, A.outTime);
        a._lt = 0;
        a.burst = false;
      }
      return;
    }
    if (!a.burst && a.t >= A.burst) {
      a.burst = true;
      emit('waterArt', { fighter: f, art: 'sphere', phase: 'burst', x: f.x, y: c.yOf(f), z: f.z, radius: A.radius });
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        const d = Math.hypot(t.x - f.x, t.z - f.z);
        if (d > A.radius + c.hitRadius(t) || Math.abs(c.yOf(t) - c.yOf(f)) > 2.5) continue;
        const res = c.hurt(t, weaponDmg(f) * A.dmg, f, { fromX: f.x, fromZ: f.z, power: 'h', physical: false });
        if (!res || res.just || !t.alive) continue;
        c.afflict(t, 'water', A.buildup * (res.guarded ? 0.5 : 1), f);
        if (!res.steady) c.knock(t, f.x, f.z, A.push, A.stun, 0.5);
      }
    }
    if (a.t >= a.dur) end(f);
  }

  /** 大海流：波に乗って進み、呑み込み、叩きつける */
  function tide(f, a, A) {
    goStep(f, a, A.go, a.dir);
    f.yaw = a.dir;
    f.lift = curveAt(A.lift, a.t);
    f._artLift = true;
    if (!a.called && a.t >= A.ride[0]) { a.called = true; emit('waterArt', { fighter: f, art: 'tide', phase: 'ride', x: f.x, y: c.yOf(f), z: f.z, dir: a.dir }); }
    // 呑み込む：波の前と下にいる敵を、少し前へ運ぶ
    if (a.t >= A.ride[0] && a.t <= A.ride[1]) {
      const [fx, fz] = fwd(a.dir);
      for (const t of c.fighters) {
        if (!foe(f, t) || a.struck.includes(t)) continue;
        const dx = t.x - f.x, dz = t.z - f.z;
        const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (ahead < -1 || ahead > A.width + 1.2 || side > A.width + c.hitRadius(t) || Math.abs(c.yOf(t) - c.yOf(f)) > 2.5) continue;
        a.struck.push(t);
        const res = c.hurt(t, weaponDmg(f) * A.dmg, f, { fromX: f.x, fromZ: f.z, power: 'h', physical: false });
        if (!res || res.just || !t.alive) continue;
        c.afflict(t, 'water', A.buildup * (res.guarded ? 0.5 : 1), f);
        if (!res.steady) c.knock(t, t.x - fx, t.z - fz, A.carry, 1.0, 0.7);   // 波の進む向きへ運ばれる
        emit('waterArt', { fighter: f, art: 'tide', phase: 'swallow', x: t.x, y: c.yOf(t), z: t.z, target: t });
      }
    }
    if (!a.slammed && a.t >= A.slam) {
      a.slammed = true;
      emit('waterArt', { fighter: f, art: 'tide', phase: 'slam', x: f.x, y: c.yOf(f), z: f.z, radius: A.slamR, dir: a.dir });
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        const d = Math.hypot(t.x - f.x, t.z - f.z);
        if (d > A.slamR + c.hitRadius(t) || Math.abs(c.yOf(t) - c.yOf(f)) > 2.5) continue;
        const res = c.hurt(t, weaponDmg(f) * A.slamDmg, f, { fromX: f.x, fromZ: f.z, power: 'h', physical: false });
        if (!res || res.just || !t.alive) continue;
        c.afflict(t, 'water', res.guarded ? 50 : 100, f);   // 濡が満ちる
        if (!res.steady && !res.guarded) c.slamDown(f, t);
      }
    }
    if (a.t >= a.dur) { end(f); f._artLift = false; }
  }

  // ---------------- はね返す ----------------
  /**
   * t が今、(fromX, fromZ) から来た攻撃をはね返すか：'mirror'（水鏡。前から）・'sphere'（天水鏡。どの向きも）・null
   */
  function reflects(t, fromX, fromZ) {
    const a = t.action;
    if (a?.kind !== 'art' || !t.alive) return null;
    if (a.art === 'sphere') {
      const A = ARTS.sphere;
      return (a.phase === 'in' && a.t >= A.guardFrom) || a.phase === 'hold' || (a.phase === 'out' && a.t < A.burst) ? 'sphere' : null;
    }
    if (a.art === 'mirror') {
      const A = ARTS.mirror;
      if (a.t < A.open[0] || a.t > A.open[1]) return null;
      const dx = fromX - t.x, dz = fromZ - t.z;
      if (Math.hypot(dx, dz) < 0.05) return 'mirror';
      return Math.abs(wrap(yawTo(dx, dz) - t.yaw)) <= A.arc / 2 ? 'mirror' : null;
    }
    return null;
  }
  /**
   * 近接をはね返した（combat.js の damage から）：攻めた人はよろめき（スーパーアーマーでなければ）、少し濡れる。
   * はね返した人は、次の技が強化版（ジャストガードと同じ）
   */
  function parry(t, by, how, steady) {
    const a = t.action, A = how === 'sphere' ? ARTS.sphere : ARTS.mirror;
    a.parried = (a.parried || 0) + 1;
    t._justUntil = c.now() + (A.just ?? 1.2);
    if (by && by.alive && by !== t) {
      if (!steady && Math.hypot(by.x - t.x, by.z - t.z) < 5) c.knock(by, t.x, t.z, A.recoil, A.stun, 0.45);
      c.afflict(by, 'water', A.wet, t);
    }
    emit('waterArt', { fighter: t, art: how, phase: 'parry', x: t.x, y: c.yOf(t), z: t.z, by });
  }

  return {
    start, update, reflects, parry,
    /** ボタンを押した（技の間。天水鏡を保っている間に押すと、弾けさせる）。押しを受けたら true */
    input(f, a, io) {
      if (a.art === 'sphere' && a.phase === 'hold' && (io.n || io.h || io.s || io.sp)) { a.release = true; return true; }
      return true;   // 技の間は、ほかのボタンを受けない
    },
    /** 毎フレーム：技が途切れた（ひるんだ・倒れた）ら、沈んだ体・浮いた体を戻す */
    tick(f) {
      if (f.action?.kind === 'art') return;
      if (f.submerged) { f.submerged = false; f.lift = 0; }
      if (f._artLift) { f._artLift = false; f.lift = 0; }
    },
  };
}
