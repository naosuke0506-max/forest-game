// 英雄の技を出す・進める（2026-12-28 の 2 回目。docs/DESIGN.md の「英雄の戰い方の作り直し」）。計算だけ（PlayCanvas に依存しない。game/combat.js から使う）
//   攻擊（通常）・強擊（強）・副の 3 つのボタンで連擊（段の数え方は game/chains.js）、特殊ボタン＋スティックの向きで特殊 4 つ（必殺技の後の衣の間は特式）。
//   連擊の 1 段目などは、近い敵へ飛びかかる（leap の行動）。ジャストガードの後の技は強化版（傷・溜まり・速さ・特殊は待ち時間なし）
//   技の表は game/kits.js
import { WEAPONS, TECH } from './data.js';
import { kitOf, LEAP, JUST, SPECIAL, FATAL_SPECIAL, specialOf } from './kits.js';
import { nextStep, noteStep, chainUntil, comboDone, resetChain } from './chains.js';
import { curveAt } from './hero-arts.js';

const DEG = Math.PI / 180;
const nth = (v, i) => (Array.isArray(v) ? v[Math.min(i, v.length - 1)] : v);
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const wrapR = (r) => Math.atan2(Math.sin(r), Math.cos(r));
/** 次の段の押しを覚えておく秒（動きの途中で先に押した物） */
const QUEUE = 1.0;
/** 飛びかからずに、その場の踏み込みで届く遠さ（m）。これより遠ければ跳ぶ */
const NEAR = 1.2;

/** 行動から、次の行動へ引き継ぐ所だけ（種類・段・技・強化版・コンボの締め） */
const baseOf = (a) => ({ kit: a.kit, step: a.step, just: a.just, finish: a.finish });
/** 技の行動か（技の表から始めた行動） */
export const kitAction = (a) => !!a?.kit;
/**
 * 技の中の防禦（潮楯・光壁など、技の fx.guard の秒の間）：前からの攻撃を防禦の判定で受ける
 */
export function moveGuard(t) {
  const a = t.action, g = a?.kit && a.kind === 'attack' ? a.tech.fx?.guard : null;
  return !!g && a.t >= g[0] && a.t <= g[1];
}

/**
 * @param {object} c 試合の計算の部品（combat.js が渡す）
 *   now() 試合の時計・emit・spend(f, n)・scale（攻撃のスタミナの倍率）・strike(f, stats)（近接の当たり＝meleeHit）・shove(f, dx, dz)・fighters・
 *   pick(f, reach)（寄せる相手を選ぶ）・hitRadius・critical・critGuard・ctrl（操の部品）・afflict・guardBreak・slamDown・launch・
 *   fire(f, w, power, opts)（矢）・stopTech(f)・arts（体を運ぶ・沈む・映す特殊と特式。game/hero-arts.js）
 */
export function createHeroMoves(c) {
  const { emit, now } = c;

  /** 天翔弓聖：押したボタンに合わせて持ち替える（通常・副は短劍、強は弓） */
  function switchTo(f, weapon) {
    if (!weapon || f.weapon === weapon) return;
    f.weapon = weapon;
    emit('switch', { fighter: f, weapon });
  }
  /** 近接の武器（天翔弓聖は短劍） */
  const meleeOf = (f) => (WEAPONS[f.weapon]?.kind === 'bow' ? f.sidearm || 'dagger' : f.weapon);

  /**
   * 飛びかかる相手：狙い続けている相手（f._focus。倒れる・隠れる・遠くへ離れるまで。スティックを別の向きへはっきり倒したら替える）か、
   * 寄せの選び方（捕捉している相手・スティックの向き・近さ）で選んだ相手
   */
  function foeFor(f, reach) {
    const F = f._focus;
    if (F && F.alive && !F.hidden && F !== f) {
      const dx = F.x - f.x, dz = F.z - f.z, d = Math.hypot(dx, dz);
      const turned = f._aimStick && f._aimYaw != null && Math.abs(wrap(Math.atan2(-dx, -dz) / DEG - f._aimYaw)) > LEAP.switch;
      if (d - c.hitRadius(F) <= reach + LEAP.keep && !turned && !(f._lock && f._lock !== F)) return F;
    }
    const t = c.pick(f, reach);
    f._focus = t || null;
    return t;
  }

  /** 次の段を始める（押した時。動きの途中なら、次の段へ移れる時刻まで覚えておく） */
  function press(f, k, held) {
    const a = f.action;
    if (!a || (a.kind === 'release' && a.t >= 0.12)) return begin(f, k, held);
    if (a.kit || a.kind === 'release') { f._queue = { k, at: now(), held }; return true; }
    return false;
  }

  /** k（'n' 通常・'h' 強・'s' 副）の次の段を始める */
  function begin(f, k, held = false) {
    const K = kitOf(f);
    if (!K) return false;
    const t0 = now();
    const i = nextStep(f, k, t0, K[k].length);
    const T = K[k][i];
    f._queue = null;
    if (f.stamina < (T.stamina || 0) * c.scale * 0.5) return false;   // 疲れている：出ない
    c.spend(f, (T.stamina || 0) * c.scale);
    const just = (f._justUntil ?? -1) > t0;   // ジャストガードの後：強化版
    if (just) { f._justUntil = -1; emit('justMove', { fighter: f, kind: k, step: i }); }
    const seq = noteStep(f, k, i, t0, t0 + 60);   // つなげる時刻は、当たる動きを始めた時に決め直す（strike）
    const finish = comboDone(seq, K.combos);
    const base = { kit: k, step: i, tech: T, just, finish };
    if (f.char === 'archer') switchTo(f, k === 'h' ? f.primary : f.sidearm);
    f.guarding = false;
    f.sprinting = false;
    // 弓を引く（天翔弓聖の強 1）：離すと放つ。すぐ離しても、引ける分だけ引いてから放つ
    if (T.bow === 'draw') {
      f.action = { ...base, kind: 'draw', t: 0, loose: !held };
      emit('kitMove', { fighter: f, kind: k, step: i, name: T.name });
      return true;
    }
    // 溜める（強 1）：押している間は溜め、離すと放つ
    if (T.charge && held) {
      f.action = { ...base, kind: 'charge', t: 0, tech: T.charge, move: T };
      emit('charge', { fighter: f, second: false });
      emit('kitMove', { fighter: f, kind: k, step: i, name: T.name });
      return true;
    }
    go(f, T, base, 0);
    emit('kitMove', { fighter: f, kind: k, step: i, name: T.name });
    return true;
  }

  /** 相手へ飛びかかるか、その場の踏み込みで振る */
  function go(f, T, base, charge) {
    const reach = nth(T.reach, 0) || 2;
    const leap = T.leap || 0;
    // 動きの中で跳ぶ技（水玉・楯落。2026-12-29）：構えの飛びかかりはせず、動きの踏み切りから相手へ跳ぶ（jumpStep）
    if (T.jump) { strike(f, T, base, charge, foeFor(f, Math.max(leap, 1) + reach + LEAP.pick)); return; }
    const t = leap > 0 ? foeFor(f, Math.max(leap, 1) + reach + LEAP.pick) : foeFor(f, reach + 1.5);
    if (t && leap > 0) {
      const d = Math.hypot(t.x - f.x, t.z - f.z), stop = c.hitRadius(t) + Math.max(0.8, reach * 0.7);
      const travel = Math.min(leap, Math.max(0, d - stop));
      if (travel > NEAR) {
        const time = Math.min(LEAP.lead, Math.max(0.14, travel / LEAP.speed));
        const K = kitOf(f);
        f.action = { ...baseOf(base), kind: 'leap', t: 0, time, target: t, stop, travel, done: 0, mode: 'kit', clip: K.lead, charge,
          lift: travel > LEAP.far ? Math.min(LEAP.maxRise, travel * LEAP.rise) : 0, tech: T };
        emit('leap', { fighter: f, target: t, dist: travel });
        return;
      }
    }
    strike(f, T, base, charge, t);
  }

  /** 当たる動きを始める（寄せ：相手へ向き、近ければ少し踏み込む） */
  function strike(f, T, base, charge, t) {
    const reach = nth(T.reach, 0) || 2;
    let assist = null;
    if (t && t.alive && !t.hidden) {
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
      const stop = c.hitRadius(t) + Math.max(0.8, reach * 0.7);
      const first = T.hits?.[0] ?? T.fx?.shots?.[0] ?? 0.3, snap = Math.min(0.14, first * 0.6);
      const turn = d > 0.25 ? Math.abs(wrap(Math.atan2(-dx, -dz) / DEG - f.yaw)) : 0;
      const L = (T.leap || 0) < 0 || T.jump ? 0 : Math.max(0, Math.min(Math.min(T.leap || 0, NEAR) + 0.3, d - stop));
      assist = { t, stop, moved: 0, L, moveEnd: first * 0.9, snap, rate: Math.max(360, turn / Math.max(0.05, snap)), track: LEAP.track, until: T.hits?.at(-1) ?? first };
    }
    const t0 = now();
    // 跳ぶ技：相手がいれば相手の手前まで（leap m まで）、いなければ前へ go m
    // （跳ぶ技は相手のすぐ前＝体の太さ + near m に降りる。寄せの止まる所より近い）
    let jump = null;
    if (T.jump) {
      const J = T.jump;
      // 溜めるほど遠く（雷溜。charge.far＝[溜めない時, 溜めきった時] m）
      const far = T.charge?.far ? lerp(T.charge.far[0], T.charge.far[1], charge || 0) : null;
      jump = { t: assist ? t : null, stop: assist ? c.hitRadius(t) + (J.near ?? 1.0) : 0, max: assist ? Math.max(0, Math.min(T.leap || 0, far ?? Infinity)) : far ?? (J.go || 0), moved: 0, done: 0 };   // 岩突：相手へも溜めた分の遠さまで
      if (J.back && !(T.leap > 0)) jump.max = 0;   // 後ろへ跳ぶだけの技（蹴射・天翔射）：相手へは寄らない
      if (J.pass && assist) {
        // 突き抜ける（雷溜。2026-12-29 の 6 回目）：相手の手前で止まらず、始めの向きのまま相手の体の pass m 先までまっすぐ
        const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz) || 1;
        jump.t = null;
        jump.dir = [dx / d, dz / d];
        jump.max = Math.min(far ?? (T.leap || 0), d + c.hitRadius(t) + J.pass);
      }
    }
    f.action = { ...baseOf(base), kind: 'attack', t: 0, hit: false, heavy: base.kit === 'h', name: T.name, n: 0, s: 0, charge, assist, jump,
      rate: base.just ? JUST.boost.rate : 1, tech: T };
    // つなげる時刻を決め直す（溜め・飛びかかりの後なので、ここから）
    if (f._chain) f._chain.until = chainUntil(t0, T);
    emit('swing', { fighter: f, heavy: nth(T.power, 0) === 'h', tech: T });
  }

  /** 技の当たり（n 番目） */
  function hitNow(f, a, n) {
    const T = a.tech, fx = T.fx || {}, w = WEAPONS[meleeOf(f)];
    let mul = nth(T.dmg ?? 1, n);
    if (T.charge && a.charge != null) mul = lerp(T.charge.dmg[0], T.charge.dmg[1], a.charge);
    const last = n === (T.hits?.length || 1) - 1;
    const fin = last ? a.finish?.fin : null;
    if (a.just) mul *= JUST.boost.dmg;
    if (fin === 'double') mul *= 2;
    if (!(T.reach > 0) && !Array.isArray(T.reach)) { castFx(f, a, fx); return; }   // 当たりの無い技（光壁）
    const staggered = new Set();
    if (fx.topple) for (const o of c.fighters) if (o !== f && o.alive && (o.stun > 0 || o.helpless > 0)) staggered.add(o);
    const el = fx.el || f.enchant;
    let landed = 0;
    const stats = {
      damage: w.damage * mul, reach: nth(T.reach, n) * (fin === 'wide' ? 1.5 : 1), arc: fin === 'wide' ? 360 : nth(T.arc, n),
      guardPierce: w.guardPierce || 0, power: a.just ? 'h' : nth(T.power, n) || 'l', drain: fx.drain, push: fx.push, pushStun: 0.35, pushTime: 0.5,
      face: fin === 'wide' ? 0 : nth(T.face ?? 0, n),   // 当たる向き（石突の後ろ突きは 180）
      onHit(t, res) {
        if (!res || res.broke || res.just) return;
        landed++;
        if (!a.hitT) a.hitT = t;   // 当てた相手（疾風の蹴射の矢は、この相手へ必ず向く）
        if (fx.el && fx.buildup) c.afflict(t, fx.el, fx.buildup * (a.just ? JUST.boost.buildup : 1) * (res.guarded ? 0.5 : 1), f);
        if (res.steady) return;
        if (fx.launch && !res.guarded) c.launch(t, fx.launch);
        if (fx.pull) {
          const dx = f.x - t.x, dz = f.z - t.z, d = Math.hypot(dx, dz), k = Math.min(fx.pull, d - 1.2);
          if (k > 0) c.shove(t, (dx / d) * k, (dz / d) * k);
        }
        if (fx.topple && staggered.has(t)) c.guardBreak(t, f, f.x, f.z);
        if (fin === 'break') c.guardBreak(t, f, f.x, f.z);
        else if (fin === 'fill' && el) c.afflict(t, el, 100, f);
        else if (fin === 'down') { c.slamDown(f, t); t.helpless = Math.max(t.helpless || 0, 2.2); }
      },
    };
    c.strike(f, stats);
    // 岩の槍（地穿・千岩。2026-12-30）：当たりと同じ所に見た目を出す（arc 360 はまわりに、ほかは前へ走る）
    if (fx.spikes) emit('earthArt', { fighter: f, art: 'spikes', phase: 'rise', x: f.x, y: f.y ?? 0, z: f.z, dir: f.yaw, reach: stats.reach, arc: stats.arc, wide: fin === 'wide' });
    // 炎（紅焔鎚王の跳碎・天墜・灼溜・炎渦・噴火。2026-12-30）：当たりと同じ所に見た目を出す（溜めた灼溜は大きく）
    if (fx.flames) emit('fireArt', { fighter: f, art: 'flames', phase: fx.flames, x: f.x, z: f.z, dir: f.yaw, reach: stats.reach, arc: stats.arc, n, wide: fin === 'wide', charge: a.charge ?? 0 });
    // 風（天翔弓聖の風穿・旋斬。2026-12-30 の 12 回目）：突いた所の風の渦・回る体のまわりの風の輪
    if (fx.gust) emit('windArt', { fighter: f, art: 'gust', phase: fx.gust, x: f.x, z: f.z, dir: f.yaw, reach: stats.reach, n, lift: f.lift || 0 });
    // 聖の光（天啓聖者の光躍・天槌・聖溜・光輪・聖柱・光掌・背光。2026-12-31 の 14 回目）：叩いた所・体のまわり・拳の先の光
    if (fx.light) emit('holyArt', { fighter: f, art: 'light', phase: fx.light, x: f.x, z: f.z, dir: f.yaw, reach: stats.reach, n, wide: fin === 'wide', charge: a.charge ?? 0, lift: f.lift || 0 });
    if (fx.cast) castFx(f, a, fx);
    if (a.finish && last) emit('comboFinish', { fighter: f, combo: a.finish.name, fin: a.finish.fin, landed });
  }
  /** 当たり以外の効き目（光壁を張る） */
  function castFx(f, a, fx) {
    if (fx.cast) c.cast(f, fx.cast);
    if (a.finish) emit('comboFinish', { fighter: f, combo: a.finish.name, fin: a.finish.fin, landed: 0 });
  }
  /**
   * 矢を放つ（天翔弓聖の三連・天翔射・蹴射）。宙から射る技（fx.down）は前の下へ向けて放つ（捕捉していればその相手へ）。矢の出る所は浮いた高さの分だけ上。
   * コンボの締め（最後の 1 本）：疾風＝傷 2 倍で、蹴った相手へ必ず向く・天翔＝風の矢がまわりへ散る（7 本）・颶風＝当たると崩が満ちる
   */
  function shoot(f, a) {
    const T = a.tech, fx = T.fx || {}, last = a.s === (fx.shots?.length || 1) - 1, fin = last ? a.finish?.fin : null;
    const wide = fin === 'wide', n = wide ? 7 : fx.count || 1, spread = wide ? 140 : fx.spread || 0;
    const bow = WEAPONS[f.primary] || WEAPONS.longbow;
    const mul = (a.just ? JUST.boost.dmg : 1) * (fin === 'double' ? 2 : 1);
    const kicked = a.hitT && a.hitT.alive && !a.hitT.hidden ? a.hitT : null;
    // 疾風の締めは蹴った相手へ。bot は狙っている相手へ（人は捕捉した相手＝combat.js の fire が見る。いなければ前の下へまっすぐ）
    const at = fin === 'double' && kicked ? kicked : !f.human ? kicked || (a.assist?.t?.alive ? a.assist.t : null) : null;
    const el = fx.el || (wide ? 'wind' : null), buildup = fin === 'fill' ? 100 : fx.buildup || (wide ? 20 : 0);
    for (let i = 0; i < n; i++) {
      c.fire(f, bow, 1, { yaw: n > 1 ? (i / (n - 1) - 0.5) * spread : 0, mul, at, el, buildup, lift: f.lift || 0, pitch: fx.down != null ? -fx.down : null, wind: wide || !!fx.down });
    }
  }

  /**
   * 動きの中で跳ぶ（技の jump。2026-12-29。水玉・楯落）：踏み切りから着地まで、体を相手の手前へ運び（相手が動けば追う。leap m まで）、
   * 見た目の高さ f.lift を「速く上がる → 頂で少し止まる → 速く落ちる」形で上げ下げする（当たり判定は地面のまま）
   */
  function jumpStep(f, a) {
    const J = a.tech.jump, S = a.jump, t0 = J.at[0], t1 = J.at[1];
    if (!S || a.t < t0) return;
    const u = Math.min(1, (a.t - t0) / Math.max(0.05, t1 - t0)), ap = J.apex ?? 0.5;
    if (J.lift) f.lift = u < 1 ? Math.max(0, curveAt(J.lift, a.t)) : 0;   // 高さの折れ線（踏跳：頭を踏む高さから、もう一度高く跳ぶ）
    else {
      const y = u < ap ? 1 - (1 - u / ap) ** 2 : 1 - ((u - ap) / (1 - ap)) ** 2;
      f.lift = u < 1 ? J.h * Math.max(0, y) : 0;
    }
    f._jumpLift = u < 1;
    a.moving = u < 1;   // 体を試合の計算が動かしている（自分の画面・マルチの子は、この間は計算の位置に合わせる）
    // 後ろへ跳ぶ（蹴射・天翔射・踏跳。2026-12-30 の 12 回目）：back m を、始めは速く、だんだん遅く
    if (J.back) {
      const [b0, b1, bm] = Array.isArray(J.back) ? J.back : [t0, t1, J.back];
      if (a.t >= b0) {
        const ub = Math.min(1, (a.t - b0) / Math.max(0.05, b1 - b0)), e = 1 - (1 - ub) * (1 - ub), kb = bm * (e - (S.backDone || 0));
        S.backDone = e;
        if (kb > 0) { const r = f.yaw * DEG; c.shove(f, Math.sin(r) * kb, Math.cos(r) * kb); }
      }
    }
    // 相手へ寄るのは move 秒まで（踏跳。無ければ着地まで）
    const um = J.move != null ? Math.min(1, (a.t - t0) / Math.max(0.05, J.move - t0)) : u;
    const t = S.t, room = S.max - S.moved;
    let k = 0, dx = 0, dz = 0;
    if (t && t.alive && !t.hidden) {
      dx = t.x - f.x; dz = t.z - f.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) { k = Math.max(0, d - S.stop) * (S.done >= 1 ? 0 : Math.min(1, (um - S.done) / (1 - S.done))); dx /= d; dz /= d; }
    } else {
      if (S.dir) { dx = S.dir[0]; dz = S.dir[1]; }   // 突き抜ける：始めの向きのまま
      else { const r = f.yaw * DEG; dx = -Math.sin(r); dz = -Math.cos(r); }
      k = S.max * (um - S.done);
    }
    S.done = um;
    k = Math.min(k, room);
    if (k > 0) { c.shove(f, dx * k, dz * k); S.moved += k; }
  }

  /** 体を動かす（相手の手前・後ろへ。壁は越えない） */
  function moveTo(f, x, z) { const dx = x - f.x, dz = z - f.z; if (Math.abs(dx) + Math.abs(dz) > 1e-4) c.shove(f, dx, dz); }

  /** 飛びかかっている途中（毎フレーム） */
  function updateLeap(f, a) {
    const t = a.target;
    const u = Math.min(1, a.t / a.time), e = 1 - (1 - u) * (1 - u);
    const alive = t && t.alive && !t.hidden;
    if (a.mode === 'back' && alive) {
      // 背中へ回り込む（相手のまわりを弧を描いて）
      if (a.th0 == null) { a.th0 = Math.atan2(f.x - t.x, f.z - t.z); a.r0 = Math.hypot(f.x - t.x, f.z - t.z); }
      const thb = (t.yaw * DEG);
      const th = a.th0 + wrapR(thb - a.th0) * e, r = a.r0 + (FATAL_SPECIAL.behind - a.r0) * e;
      moveTo(f, t.x + Math.sin(th) * r, t.z + Math.cos(th) * r);
      f.yaw = Math.atan2(-(t.x - f.x), -(t.z - f.z)) / DEG;
    } else if (alive) {
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
      if (d > 0.05) {
        f.yaw = Math.atan2(-dx, -dz) / DEG;
        const rem = Math.max(0, d - a.stop), k = a.done >= 1 ? 0 : rem * Math.min(1, (e - a.done) / (1 - a.done));
        if (k > 0) c.shove(f, (dx / d) * k, (dz / d) * k);
      }
    }
    a.done = e;
    f.lift = a.lift > 0 ? 4 * a.lift * u * (1 - u) : 0;
    f._leapLift = a.lift > 0;
    if (u < 1) return;
    f.lift = 0;
    f._leapLift = false;
    if (a.mode === 'kit') { strike(f, a.tech, baseOf(a), a.charge, alive ? t : null); return; }
    // 背刺・致命の特殊：着いた時に入れられれば入れる。入れられなければ重い一撃
    const type = alive ? c.critical.check(f, t) : null;
    if (type) { f.action = null; c.critical.start(f, t, type); c.critGuard(f); c.critGuard(t); return; }
    strike(f, a.tech, baseOf(a), 0, alive ? t : null);
  }

  /** 体を後ろへ跳ばす（天翔弓聖の蹴射の後・天翔射の前） */
  function hopBack(f, a, dist, t0, t1) {
    if (a.t < t0) return;
    const u = Math.min(1, (a.t - t0) / Math.max(0.05, t1 - t0)), e = 1 - (1 - u) * (1 - u);
    const k = dist * (e - (a.hopDone || 0));
    a.hopDone = e;
    a.moving = u < 1;
    if (k > 0) { const r = f.yaw * DEG; c.shove(f, Math.sin(r) * k, Math.cos(r) * k); }
  }

  return {
    /**
     * 入力（combat.control から。英雄だけ）。io：n（攻擊を押した）・h／hHeld／hUp（強擊を押した・押している・離した）・s（副を押した）・
     *   sp（特殊を押した）・slot（その時の向き 0〜3）。何かした（ほかの入力を見なくてよい）なら true
     */
    control(f, io) {
      const a = f.action;
      // 体を運ぶ・沈む・映す技の間（game/hero-arts.js）：ボタンはその技が受ける（天水鏡はボタンで弾けさせる）
      if (a?.kind === 'art') {
        c.arts.steer?.(f, a, io);   // 凌雲：宙をスティックの向きへ飛ぶ
        if (io.n || io.h || io.s || io.sp) c.arts.input(f, a, io);
        return true;
      }
      if (io.sp && special(f, io.slot, io.side)) return true;
      // 溜め：離したら放つ（押している間は溜める。溜めきった後も離すまで構える）
      if (a?.kind === 'charge' && a.kit) {
        if (!io.hHeld) { const T = a.move, ch = a.t < TECH.hold ? 0 : Math.min(1, a.t / T.charge.full); go(f, T, baseOf(a), ch); }
        return true;
      }
      if (a?.kind === 'draw' && a.kit && !io.hHeld) a.loose = true;
      if (io.n) return press(f, 'n', false);
      if (io.h) return press(f, 'h', io.hHeld);
      if (io.s) return press(f, 's', false);
      return false;
    },
    /** 技の行動を進める（毎フレーム。a.t はもう進めてある）。弓を引く間・飛びかかる間も */
    update(f, a, dt) {
      if (a.kind === 'leap') { updateLeap(f, a); return; }
      if (a.kind === 'art') { c.arts.update(f, a, dt); return; }
      if (a.kind === 'draw') {
        const bow = WEAPONS[f.weapon];
        if (a.loose && bow?.kind === 'bow' && a.t >= bow.minDraw) {
          c.fire(f, bow, Math.min(1, a.t / bow.drawTime), { mul: a.just ? JUST.boost.dmg : 1 });
          f.action = { kind: 'release', t: 0, kit: 'h', step: a.step };
          if (f._chain) f._chain.until = chainUntil(now(), { chain: 0.3, time: 0.4 });
        }
        return;
      }
      if (a.kind === 'release') {
        if (f._queue && a.t >= 0.12) { const q = f._queue; f._queue = null; if (now() - q.at <= QUEUE && begin(f, q.k, q.held)) return; }
        if (a.t >= 0.3) f.action = null;
        return;
      }
      if (a.kind !== 'attack') return;
      const T = a.tech, fx = T.fx || {};
      const hits = T.hits || [];
      if (T.jump) jumpStep(f, a);
      // 技の途中で持ち替える（天翔弓聖の蹴射：蹴った後、宙で弓へ）
      if (T.swap && !a.swapped && a.t >= T.swap[0]) { a.swapped = true; switchTo(f, T.swap[1] === 'primary' ? f.primary : f.sidearm); }
      while (a.n < hits.length && a.t >= hits[a.n]) { hitNow(f, a, a.n); a.n++; a.hit = true; }
      if (fx.shots) while (a.s < fx.shots.length && a.t >= fx.shots[a.s]) { shoot(f, a); a.s++; a.hit = true; }
      if (!hits.length && fx.cast && !a.hit && a.t >= 0.4) { a.hit = true; castFx(f, a, fx); }
      if (fx.hop && a.hit) hopBack(f, a, fx.hop, hits[0] ?? 0, (hits[0] ?? 0) + 0.25);
      if ((T.leap || 0) < 0) hopBack(f, a, -T.leap, 0, fx.shots?.[0] ?? 0.3);
      // 先に押しておいた次の段へ
      const q = f._queue;
      if (q && now() - q.at > QUEUE) f._queue = null;
      else if (q && (a.hit || !hits.length) && a.t >= T.chain) { f._queue = null; if (begin(f, q.k, q.held)) return; }
      if (a.t >= T.time) {
        f.action = null;
        if (f._queue) { const q2 = f._queue; f._queue = null; begin(f, q2.k, q2.held); }
      }
    },
    /** 特殊の待ち時間を減らす（毎フレーム） */
    tick(f, dt) {
      if (f.sp) for (let i = 0; i < 4; i++) if (f.sp[i] > 0) f.sp[i] = Math.max(0, f.sp[i] - dt);
      if (f._leapLift && f.action?.kind !== 'leap') { f._leapLift = false; f.lift = 0; }
      if (f._jumpLift && !(f.action?.kind === 'attack' && f.action.jump)) { f._jumpLift = false; f.lift = 0; }   // 跳ぶ技が途切れた（ひるんだ・倒れた）
      if (f._hopLift && f.action?.kind !== 'miracle') { f._hopLift = false; f.lift = 0; }   // 跳びながら唱える奇跡（聖火彈）が途切れた
      c.arts.tick(f, dt);   // 沈む・波に乗る技が途切れた：体を戻す。雷獄の籠を進める
    },
    /** 隠れている・壁裏から、特殊ボタンで背刺（致命の特殊の向きでなくても） */
    hiddenStab(f) {
      const cc = c.critical.find(f);
      if (!cc) return false;
      c.critical.start(f, cc.target, cc.type);
      c.critGuard(f); c.critGuard(cc.target);
      return true;
    },
    begin,
  };

  /** 特殊（特式）を出す。出せなければ知らせる（何かを知らせたら true） */
  function special(f, slot, side = 0) {
    const sp = specialOf(f, slot);
    if (!sp) return false;
    const a = f.action, t0 = now();
    // 何もしていない時・弓を引いている時・技の当たりが出た後（つなぎ）だけ
    const free = !a || a.kind === 'draw' || a.kind === 'release' || (a.kind === 'attack' && a.kit && a.hit && a.n >= (a.tech.hits?.length || 0));
    if (!free) return false;
    f.sp ||= [0, 0, 0, 0];
    const just = (f._justUntil ?? -1) > t0;
    if (sp.kind === 'planned') { emit('specialDenied', { fighter: f, slot, name: sp.name, planned: true }); return true; }
    if (f.sp[slot] > 0 && !just) { emit('specialDenied', { fighter: f, slot, name: sp.name, cool: f.sp[slot] }); return true; }
    if (a) { f.action = null; c.stopTech(f); }
    let ok = true;
    if (sp.kind === 'ctrl') {
      if (!f.ctrl) f.ctrl = { cool: 0 };
      f.ctrl.cool = 0;
      c.ctrl.start(f);
    } else if (sp.art) {
      // 体を運ぶ・沈む・映す技（潜潮・水鏡・奔流・特式。game/hero-arts.js）。隠れている間の背刺は、combat.control が hiddenStab を先に見る
      ok = !f.hidden && !f.cover && c.arts.start(f, sp, { side });
    } else if (sp.kind === 'fatal') {
      ok = fatalSpecial(f, sp);
    } else if (sp.kind === 'miracle') {
      f.action = { kind: 'miracle', t: 0, id: sp.id, done: false };
      emit('miracleCast', { fighter: f, id: sp.id });
    } else if (sp.kind === 'hawk') {
      f.hawkEye = Math.max(f.hawkEye || 0, sp.time || 8);
    }
    if (!ok) { emit('specialDenied', { fighter: f, slot, name: sp.name, none: true }); return true; }
    resetChain(f);
    f._queue = null;
    if (just) f._justUntil = -1;
    f.sp[slot] = just ? 0 : f.spFree ? SPECIAL.free : (sp.cd ?? 15);
    f.guarding = false;
    f.sprinting = false;
    emit('special', { fighter: f, slot, name: sp.name, ex: sp.ex, kind: sp.kind, just });
    return true;
  }

  /**
   * 致命の特殊（潜潮・迅雷背・越背・焦背・影矢・斷罪）：遠くの相手の背中へ回り込んで背刺。相手がこちらを向いていれば、ただの重い一撃。
   * 無防備な相手には前から致命攻撃
   */
  function fatalSpecial(f, sp) {
    if (f.hidden || f.cover) return true;   // 隠れている間は combat.control が hiddenStab を先に見る
    const t = c.pick(f, sp.reach ?? FATAL_SPECIAL.reach);
    if (!t) return false;
    f._focus = t;
    const K = kitOf(f);
    const dx = f.x - t.x, dz = f.z - t.z;
    const aware = !(t.helpless > 0) && Math.abs(wrap(Math.atan2(-dx, -dz) / DEG - t.yaw)) <= FATAL_SPECIAL.aware;
    const hit = { ...K.n[0], name: sp.name, dmg: FATAL_SPECIAL.dmg, power: 'h', leap: 0, fx: null };
    const d = Math.hypot(dx, dz);
    if (f.char === 'archer') switchTo(f, f.sidearm);
    const helpless = t.helpless > 0;
    f.action = { kind: 'leap', t: 0, time: FATAL_SPECIAL.time + Math.min(0.25, d / LEAP.speed), target: t, mode: aware || helpless ? 'front' : 'back',
      stop: c.hitRadius(t) + 0.9, travel: d, done: 0, clip: K.lead, lift: d > 3 ? 0.6 : 0, kit: 'sp', step: sp.slot, tech: hit, just: false, finish: null };
    emit('leap', { fighter: f, target: t, dist: d, fatal: true });
    return true;
  }
}
