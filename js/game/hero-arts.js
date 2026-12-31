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
//   紫電劍聖（2026-12-29 の 6 回目。docs/DESIGN.md の「6 回目：紫電劍聖をゲームへ」）：
//   雷籠（cage）：2 本を地に突き立て、まわり 3 m に雷の籠。中の敵がしびれる
//   雷獄（prison）：雷籠が 6 m に広がって 3 秒残り、中の敵に雷が落ち続ける（f._prison。技が終わっても残る＝tick で進める）
//   投雷（throw）・霆投（throw2）：剣を雷にして投げ（f.bladeOut＝手から離れている剣。1 右・2 左。見た目は手に描かない）、刺さった敵へ稲妻で跳んで斬る
//   千雷步（thousand）：稲妻になって（f.boltForm＝体を隠す・傷を受けない）、近くの敵 3 体の間を次々に抜けて斬り、離れた所で姿を現す
//   迅雷背・紫電背（boltback）：稲妻で敵の背中へ回り、背刺。紫電背は刺したら稲妻のまま次の敵へ（最後の 1 人だけ背刺。前の人には深い突き）
//   巖嶽槍王（2026-12-30 の 8 回目。docs/DESIGN.md の「8 回目：巖嶽槍王をゲームへ」）：
//   地走（crack）：石突きで地を突き、前へ地割れを走らせる。割れ目の上の敵は足が止まる（pin）・重が溜まる
//   越背・越嶽背（vault）：斧槍を支えに相手を跳び越え（宙で 180° 回る）、着地と同時に背中を突く。越嶽背は 2 人まで（最後の 1 人だけ背刺）
//   投槍（spear）：斧槍を投げ（f.bladeOut＝手から離れている斧槍）、刺さった敵を岩の鎖で手もとへ引き寄せ、戻った斧槍を受け止める
//   大地割（quake）：跳んで斧の刃を叩きつけ、まわりへ地割れ（重が満ちる）
//   岩城（fort）：まわりを岩の壁の輪で囲む（game/controls.js の fortRing。人も矢も通さない）
//   岩槍雨（sky）：斧槍を空へ投げると、狙った所へ岩の槍が雨のように降り、落ちてきた斧槍を受け止める
//   紅焔鎚王（2026-12-30 の 10 回目）は咆焔・炎走・焔獄走・大爆炎・天焔（game/kits.js の ARTS の説明）
//   天翔弓聖（2026-12-30 の 12 回目。docs/DESIGN.md の「12 回目：天翔弓聖をゲームへ」）：
//   鷹眼・天眼（hawk）：こめかみに指を当てて見渡す（at 秒に鷹の目。天眼は見えた敵の弱い所を突く＝f.keenEye の間は傷 keen 倍）
//   影矢・影連矢（shadow・shadow2）：弓で射て、刺さった相手の背後へ風になって移り（f.windForm＝体を隠す・傷を受けない）、短劍で刺す。最後の 1 人は背刺
//   風翔（soar）：風で真上へ舞い上がり（f.aloft＝近接は届かない）、宙で引き絞って下へ射る
//   龍卷（tornado）：その場に大きな竜巻を置く（技が終わっても life 秒残る＝step で進める）。中の敵を吸い込んで離さず、飛んで来た矢・奇跡はそらす
//   凌雲（glide）：風に乗って 10 m まで舞い上がり、4 秒の間、宙をスティックの向きへ飛びながら下へ射続ける
//   天啓聖者（2026-12-31 の 14 回目。docs/DESIGN.md の「14 回目：天啓聖者をゲームへ」）：
//   斷罪・大斷罪（judge・judge2）：左の拳から光の鎖を投げて相手を捕らえ（足が止まる）、鎖に引かれるように相手のまわりを回って背後へ駆け込み、
//     後頭部へ鎚矛を振り下ろす（背刺を取れれば背刺）。大斷罪は 1 人目を打った後、2 本目の鎖で 2 人目へ（最後の 1 人だけ背刺）
import { WEAPONS } from './data.js';
import { ARTS } from './kits.js';

const DEG = Math.PI / 180;
/** 稲妻の一っ跳び（投雷・千雷步・迅雷背）の長さの上限（秒） */
const DASH_MAX = 0.6;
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
/** 点 (px, pz) と線分 (ax, az)→(bx, bz) の近さ（m） */
function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, L = vx * vx + vz * vz;
  const u = L > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / L)) : 0;
  return Math.hypot(px - (ax + vx * u), pz - (az + vz * u));
}
/** 向き（度）の前（x, z） */
const fwd = (yaw) => [-Math.sin(yaw * DEG), -Math.cos(yaw * DEG)];
const yawTo = (dx, dz) => Math.atan2(-dx, -dz) / DEG;

/**
 * @param {object} c 試合の計算の部品（combat.js が hero-moves 経由で渡す）
 *   now・emit・shove(f, dx, dz)・fighters・hitRadius・pick(f, reach)・critical・critGuard・afflict・knock(t, fromX, fromZ, push, stun, time)・slamDown(f, t)・
 *   hurt(t, raw, f, opts)（傷を与えて、その結果 { amount, guarded, steady, just } か null）・clear(f, t)（間に家の壁が無い）・yOf・kin(f, t)・
 *   numb(t, by, secs, guarded)（雷でしびれる。楯で受けた・スーパーアーマーはしびれない）・pin(t, by, secs)（足が止まる＝その秒動けない）・
 *   floorAt(x, z, y)（その所の床の高さ）・fortRing(f, x, z, R, n, height, life, hp)（岩城の壁の輪を立てる＝game/controls.js）・
 *   fire(f, w, power, opts)（矢を放つ。天翔弓聖）・launch(t, h, time)・kindle
 */
export function createHeroArts(c) {
  const { emit } = c;
  const weaponDmg = (f) => WEAPONS[f.weapon]?.damage || 20;
  /** 当てられる相手か（自分・仲間・倒れた・隠れた・沈んだ人は除く） */
  const foe = (f, t) => t !== f && t.alive && !t.hidden && !t.submerged && !(c.kin && c.kin(f, t));

  /** 行動を始める（phase ごとに動きを流し直す） */
  function setPhase(f, a, phase, clip, dur, from = null) {
    a.phase = phase; a.clip = clip; a.dur = dur; a.t = 0; a.seq = (a.seq || 0) + 1;
    a.from = from;   // 動きのこの秒から流す（影矢：刺す所から。見た目は作った速さのまま）
  }
  /** 天翔弓聖：持ち替える（技の途中。hero-moves.js の switchTo と同じ知らせ） */
  function arm(f, weapon) {
    if (!weapon || f.weapon === weapon) return;
    f.weapon = weapon;
    emit('switch', { fighter: f, weapon });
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
    // ---- 紫電劍聖（6 回目） ----
    if (sp.art === 'cage' || sp.art === 'prison') {
      f.action = { ...base, dir: f.yaw };
      setPhase(f, f.action, 'go', A.clip, A.time);
      emit('thunderArt', { fighter: f, art: sp.art, phase: 'start', x: f.x, y: c.yOf(f), z: f.z });
      return true;
    }
    if (sp.art === 'throw' || sp.art === 'throw2') {
      const t1 = c.pick(f, A.reach);
      if (!t1) return false;
      const targets = [t1];
      if (A.release.length > 1) targets.push(nextFoe(f, A.reach, [t1]) || t1);   // 霆投：2 体目（いなければ同じ敵へ 2 本）
      f._focus = t1;
      f.yaw = yawTo(t1.x - f.x, t1.z - f.z);
      f.action = { ...base, targets, blades: [], thrown: 0, cut: 0, cur: null };
      setPhase(f, f.action, 'throw', A.clip, A.time);
      return true;
    }
    if (sp.art === 'thousand') {
      // 後ろへ倒して出す技なので、スティックの向きではなく、近い敵から（寄せの選び方はスティックの向きの敵を選ぶ）
      const t1 = f._lock && foe(f, f._lock) && Math.hypot(f._lock.x - f.x, f._lock.z - f.z) <= A.reach ? f._lock : nextFoe(f, A.reach, []);
      if (!t1) return false;
      f.action = { ...base, done: [], left: A.count, leg: null, away: false };
      setPhase(f, f.action, 'bolt', null, 99);
      boltOn(f);
      emit('thunderArt', { fighter: f, art: 'thousand', phase: 'start', x: f.x, y: c.yOf(f), z: f.z });
      legTo(f, f.action, A, t1);
      return true;
    }
    if (sp.art === 'boltback') {
      const reach = sp.reach ?? A.reach;
      const t = c.pick(f, reach);
      if (!t) return false;
      f._focus = t;
      f.action = { ...base, target: t, left: (sp.chain ?? 1) - 1, reach, done: [], x0: null };
      setPhase(f, f.action, 'dash', null, 99);
      boltOn(f);
      emit('thunderArt', { fighter: f, art: 'boltback', phase: 'start', x: f.x, y: c.yOf(f), z: f.z });
      return true;
    }
    // ---- 巖嶽槍王（8 回目） ----
    if (sp.art === 'crack' || sp.art === 'quake' || sp.art === 'fort') {
      const t = c.pick(f, sp.art === 'crack' ? A.len : 6);
      if (t && sp.art !== 'fort') f.yaw = yawTo(t.x - f.x, t.z - f.z);
      f.action = { ...base, dir: f.yaw };
      setPhase(f, f.action, 'go', A.clip, A.time);
      emit('earthArt', { fighter: f, art: sp.art, phase: 'start', x: f.x, y: c.yOf(f), z: f.z, dir: f.yaw });
      return true;
    }
    if (sp.art === 'vault' || sp.art === 'crush') {
      const t = c.pick(f, sp.reach ?? A.reach);
      if (!t) return false;
      f._focus = t;
      f.action = { ...base, target: t, left: (sp.chain ?? 1) - 1, done: [] };
      vaultTo(f, f.action, A, t);
      return true;
    }
    if (sp.art === 'spear' || sp.art === 'sky') {
      const t = c.pick(f, A.reach);
      if (t) { f._focus = t; f.yaw = yawTo(t.x - f.x, t.z - f.z); }
      f.action = { ...base, target: t, dir: f.yaw, fly: null, hooked: null };
      setPhase(f, f.action, 'throw', A.clip, A.time);
      emit('earthArt', { fighter: f, art: sp.art, phase: 'start', x: f.x, y: c.yOf(f), z: f.z, dir: f.yaw, target: t });
      return true;
    }
    // ---- 紅焔鎚王（10 回目） ----
    if (sp.art === 'roar' || sp.art === 'blast3' || sp.art === 'pillar') {
      const t = c.pick(f, sp.art === 'blast3' ? 6 : A.radius);
      if (t && sp.art === 'blast3') f.yaw = yawTo(t.x - f.x, t.z - f.z);
      f.action = { ...base, dir: f.yaw, n: 0 };
      setPhase(f, f.action, 'go', A.clip, A.time);
      emit('fireArt', { fighter: f, art: sp.art, phase: 'start', x: f.x, y: c.yOf(f), z: f.z, dir: f.yaw });
      return true;
    }
    if (sp.art === 'rush' || sp.art === 'hell') {
      // 突っ走る向き：スティックの横（倒していなければ右）。その向きの近くに敵がいれば、その敵へ（横＝遠くの敵へ／動き回る）
      const side = io.side < 0 ? -1 : 1;
      let dir = f.yaw - side * 90;
      let best = null, bd = Infinity;
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
        if (d < 1.5 || d > A.aimReach || Math.abs(wrap(yawTo(dx, dz) - dir)) > A.aim || !c.clear(f, t)) continue;
        if (d < bd) { bd = d; best = t; }
      }
      if (best) dir = yawTo(best.x - f.x, best.z - f.z);
      // 炎走は相手の手前で止まってかち上げる。焔獄走は止まらずに突き抜ける
      const go = best && !A.pass ? Math.max(0, Math.min(A.go[2], bd - c.hitRadius(best) - A.near)) : A.go[2];
      f.yaw = dir;
      f.action = { ...base, dir, side, target: best, go, x0: f.x, z0: f.z, kindled: 0, line: null, upper: false };
      setPhase(f, f.action, 'go', A.clip, A.time);
      emit('fireArt', { fighter: f, art: sp.art, phase: 'start', x: f.x, y: c.yOf(f), z: f.z, dir, go });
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
    // ---- 天翔弓聖（12 回目） ----
    if (sp.art === 'hawk') {
      f.action = { ...base, time: sp.time || 8, keen: sp.keen || 0, seen: false };
      setPhase(f, f.action, 'go', A.clip, A.time);
      return true;
    }
    if (sp.art === 'shadow' || sp.art === 'shadow2') {
      const reach = sp.reach ?? A.reach;
      const t1 = c.pick(f, reach);
      if (!t1) return false;
      const targets = [t1];
      if (A.release.length > 1) targets.push(nextFoe(f, reach, [t1]) || t1);   // 影連矢：2 体目（いなければ同じ敵へ 2 本）
      f._focus = t1;
      f.yaw = yawTo(t1.x - f.x, t1.z - f.z);
      arm(f, f.primary);
      f.action = { ...base, targets, arrows: [], shot: 0, stab: 0, cur: null, swapped: false, x0: null };
      setPhase(f, f.action, 'shoot', A.clip, A.time);
      emit('windArt', { fighter: f, art: sp.art, phase: 'start', x: f.x, y: c.yOf(f), z: f.z });
      return true;
    }
    if (sp.art === 'soar' || sp.art === 'glide') {
      // 横へ倒して出す技：倒した横へ流れる（風翔は go m・凌雲は舞い上がる間に go m。そのあとはスティックで動ける）
      const side = io.side < 0 ? -1 : 1;
      arm(f, f.primary);
      f.action = { ...base, dir: f.yaw - side * 90, side, shot: 0, mx: 0, my: 0, view: null };
      if (sp.art === 'soar') setPhase(f, f.action, 'go', A.clip, A.time);
      else setPhase(f, f.action, 'in', A.clipIn, A.inTime);
      emit('windArt', { fighter: f, art: sp.art, phase: 'start', x: f.x, y: c.yOf(f), z: f.z, dir: f.action.dir });
      return true;
    }
    // ---- 天啓聖者（14 回目） ----
    if (sp.art === 'judge' || sp.art === 'judge2') {
      const reach = sp.reach ?? A.reach;
      const t1 = c.pick(f, reach);
      if (!t1) return false;
      f._focus = t1;
      f.yaw = yawTo(t1.x - f.x, t1.z - f.z);
      f.action = { ...base, reach, stage: 0, sub: 'aim', cur: t1, done: [], chain: null };
      setPhase(f, f.action, 'go', A.clip, A.time);
      emit('holyArt', { fighter: f, art: sp.art, phase: 'start', x: f.x, y: c.yOf(f), z: f.z, target: t1 });
      return true;
    }
    if (sp.art === 'tornado') {
      arm(f, f.primary);
      f.action = { ...base, dir: f.yaw, placed: false };
      setPhase(f, f.action, 'go', A.clip, A.time);
      emit('windArt', { fighter: f, art: 'tornado', phase: 'start', x: f.x, y: c.yOf(f), z: f.z });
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
    if (a.art === 'cage' || a.art === 'prison') return cage(f, a, A);
    if (a.art === 'throw' || a.art === 'throw2') return throwArt(f, a, A, dt);
    if (a.art === 'thousand') return thousand(f, a, A, dt);
    if (a.art === 'boltback') return boltback(f, a, A, dt);
    if (a.art === 'crack') return crack(f, a, A, dt);
    if (a.art === 'vault' || a.art === 'crush') return vault(f, a, A);
    if (a.art === 'spear') return spear(f, a, A, dt);
    if (a.art === 'quake') return quake(f, a, A, dt);
    if (a.art === 'fort') return fort(f, a, A);
    if (a.art === 'sky') return sky(f, a, A, dt);
    if (a.art === 'roar') return roar(f, a, A);
    if (a.art === 'rush' || a.art === 'hell') return dash(f, a, A, dt);
    if (a.art === 'blast3') return blast3(f, a, A);
    if (a.art === 'pillar') return pillar(f, a, A, dt);
    if (a.art === 'hawk') return hawk(f, a, A);
    if (a.art === 'shadow' || a.art === 'shadow2') return shadow(f, a, A, dt);
    if (a.art === 'soar') return soar(f, a, A);
    if (a.art === 'glide') return glide(f, a, A, dt);
    if (a.art === 'tornado') return tornado(f, a, A);
    if (a.art === 'judge' || a.art === 'judge2') return judge(f, a, A, dt);
  }
  function end(f) {
    f.action = null;
    f.lift = 0;
    f.submerged = false;
    if (f._artBolt) { f._artBolt = false; f.boltForm = false; }
    f.bladeOut = 0;
    f.windForm = false;
    f.aloft = false;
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
          // 通り道の横へ押し流す（滑る向きの左右、相手のいる側へ）。(px, pz) は相手と反対の横を向くので、押す元をそちらに置く
          // （2026-12-30：前は押す元が相手のいる側にあり、通り道の向こうへ押し流していた）
          const sx = dx * fz - dz * fx >= 0 ? 1 : -1;   // 左なら +
          const px = -fz * sx, pz = fx * sx;
          c.knock(t, t.x + px - fx * 0.5, t.z + pz - fz * 0.5, A.push, A.stun, 0.5);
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

  // ---------------- 紫電劍聖（2026-12-29 の 6 回目） ----------------
  /** 稲妻になる（体を隠す。技が途切れたら tick が戻す） */
  function boltOn(f) { f.boltForm = true; f._artBolt = true; }
  /** 雷で当てる（物理でない傷・雷を溜める・numb 秒しびれる）。当たったら damage の結果（null は当たらなかった） */
  function zap(f, t, mul, buildup, numb, fromX, fromZ, power = 'l', guardStops = true) {
    const res = c.hurt(t, weaponDmg(f) * mul, f, { fromX, fromZ, power, physical: false });
    if (!res || res.just || !t.alive) return res;
    c.afflict(t, 'thunder', buildup * (res.guarded ? 0.5 : 1), f);
    if (numb > 0 && !res.steady) c.numb(t, f, numb, guardStops && res.guarded);
    return res;
  }
  /**
   * 稲妻で (gx, gz) へ進む（speed m/秒。進んでいる間は傷を受けない）。着いたら true。壁・木にぶつかって進めない時も、少し待って true。
   * 相手が逃げ続けても、1 回の稲妻は DASH_MAX 秒まで（そこで着いたことにする）
   */
  function dashTo(f, a, gx, gz, speed, dt) {
    const dx = gx - f.x, dz = gz - f.z, d = Math.hypot(dx, dz), step = speed * dt;
    f.invuln = Math.max(f.invuln || 0, 0.12);
    a.moving = true;
    a.dashT = (a.dashT || 0) + dt;
    if (d <= Math.max(0.02, step) || a.dashT > DASH_MAX) { if (d > 1e-4) c.shove(f, dx * Math.min(1, step / d), dz * Math.min(1, step / d)); a.blocked = 0; a.dashT = 0; return true; }
    f.yaw = yawTo(dx, dz);
    const [mx, mz] = c.shove(f, (dx / d) * step, (dz / d) * step);
    if (Math.hypot(mx, mz) < step * 0.3) { a.blocked = (a.blocked || 0) + dt; if (a.blocked > 0.12) { a.blocked = 0; a.dashT = 0; return true; } }
    else a.blocked = 0;
    return false;
  }

  /** 雷籠・雷獄：2 本を地へ突き立てた所で、まわりに雷の籠 */
  function cage(f, a, A) {
    f.yaw = a.dir;
    if (!a.planted && a.t >= A.at) {
      a.planted = true;
      const x = f.x, z = f.z, y = c.yOf(f);
      emit('thunderArt', { fighter: f, art: a.art, phase: 'cage', x, y, z, radius: A.radius, life: A.life });
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        if (Math.hypot(t.x - x, t.z - z) > A.radius + c.hitRadius(t) || Math.abs(c.yOf(t) - y) > 2.5 || !c.clear(f, t)) continue;
        // 籠はまわりを囲むので、楯で受けても（傷は半分）しびれる
        if (zap(f, t, A.dmg, A.buildup, A.numb, x, z, 'l', false)) a.hits++;
      }
      if (a.art === 'prison') f._prison = { x, y, z, R: A.radius, left: A.life, next: A.every, n: 0 };
    }
    if (a.t >= a.dur) end(f);
  }
  /** 雷獄の籠：技が終わっても life 秒残り、every 秒ごとに中の敵へ雷が落ちる（tick から） */
  function prisonTick(f, dt) {
    const P = f._prison, A = ARTS.prison;
    P.left -= dt; P.next -= dt;
    if (!f.alive || P.left <= 0) {
      f._prison = null;
      emit('thunderArt', { fighter: f, art: 'prison', phase: 'end', x: P.x, y: P.y, z: P.z });
      return;
    }
    if (P.next > 0) return;
    P.next += A.every; P.n++;
    const pts = [];
    for (const t of c.fighters) {
      if (!foe(f, t) || Math.hypot(t.x - P.x, t.z - P.z) > P.R + c.hitRadius(t) || Math.abs(c.yOf(t) - P.y) > 3) continue;
      if (zap(f, t, A.boltDmg, A.boltBuildup, 0, P.x, P.z, 'l')) pts.push({ x: t.x, y: c.yOf(t), z: t.z, hit: true });
    }
    // 当たらない雷も籠の中に落ちる（見た目。場所は決まった並び＝親と子で同じ）
    const th = P.n * 2.39996, r = P.R * (0.3 + 0.6 * ((P.n * 0.618034) % 1));
    pts.push({ x: P.x + Math.cos(th) * r, y: P.y, z: P.z + Math.sin(th) * r, hit: false });
    emit('thunderArt', { fighter: f, art: 'prison', phase: 'strike', x: P.x, y: P.y, z: P.z, pts });
  }

  /** 投雷・霆投：投げる → 飛ぶ剣 → 刺さった敵へ稲妻で跳ぶ → 剣を抜いて斬る（霆投は 2 体目へも） */
  function throwArt(f, a, A, dt) {
    if (a.phase === 'throw') {
      const next = a.targets[Math.min(a.thrown, a.targets.length - 1)];
      if (next && next.alive && a.thrown < A.release.length) f.yaw = yawTo(next.x - f.x, next.z - f.z);
      while (a.thrown < A.release.length && a.t >= A.release[a.thrown]) {
        const i = a.thrown++, t = a.targets[i] || a.targets[0], side = i === 0 ? 1 : 2;
        const r = f.yaw * DEG, [fx, fz] = fwd(f.yaw), k = side === 1 ? 0.3 : -0.3;
        const b = { x: f.x + fx * 0.5 + Math.cos(r) * k, y: c.yOf(f) + 1.6, z: f.z + fz * 0.5 - Math.sin(r) * k, target: t, side, state: 'fly', t: 0 };
        a.blades.push(b);
        f.bladeOut = (f.bladeOut || 0) | side;
        emit('thunderArt', { fighter: f, art: a.art, phase: 'throw', n: i, side, x: b.x, y: b.y, z: b.z, target: t });
      }
      flyBlades(f, a, A, dt);
      if (a.t >= a.dur && a.thrown >= A.release.length && a.blades.every((b) => b.state !== 'fly')) nextCut(f, a, A);
      return;
    }
    const b = a.cur, t = b?.target, ok = t && t.alive && !t.hidden && !t.submerged;
    if (a.phase === 'dash') {
      if (!ok) { b.state = 'lost'; f.bladeOut &= ~b.side; a.cut++; boltOff(f); nextCut(f, a, A); return; }
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz) || 1, stop = c.hitRadius(t) + A.stop;
      if (!dashTo(f, a, t.x - (dx / d) * stop, t.z - (dz / d) * stop, A.dash, dt)) return;
      boltOff(f);
      f.yaw = yawTo(t.x - f.x, t.z - f.z);
      f.bladeOut &= ~b.side;   // 刺さった剣を抜いて持つ
      emit('thunderArt', { fighter: f, art: a.art, phase: 'arrive', x0: a.x0, y0: a.y0, z0: a.z0, x: f.x, y: c.yOf(f), z: f.z, target: t, side: b.side });
      const [clip, dur, at] = A.cuts[Math.min(a.cut, A.cuts.length - 1)];
      setPhase(f, a, 'cut', clip, dur);
      a.cutAt = at; a.cutDone = false;
      return;
    }
    if (a.phase === 'cut') {
      if (ok && a.t < a.cutAt) f.yaw = yawTo(t.x - f.x, t.z - f.z);
      if (!a.cutDone && a.t >= a.cutAt) {
        a.cutDone = true;
        if (ok && Math.hypot(t.x - f.x, t.z - f.z) <= c.hitRadius(t) + A.cutReach && Math.abs(c.yOf(t) - c.yOf(f)) <= 2) {
          const res = c.hurt(t, weaponDmg(f) * A.cutDmg, f, { fromX: f.x, fromZ: f.z, power: 'h' });
          if (res && !res.just && t.alive) {
            a.hits++;
            c.afflict(t, 'thunder', A.cutBuildup * (res.guarded ? 0.5 : 1), f);
            if (!res.steady && !res.guarded) c.knock(t, f.x, f.z, 0.8, 0.45, 0.35);
          }
          emit('thunderArt', { fighter: f, art: a.art, phase: 'cut', x: t.x, y: c.yOf(t), z: t.z, target: t, hit: !!res });
        }
      }
      if (a.t >= a.dur) { a.cut++; nextCut(f, a, A); }
    }
  }
  /** 飛んでいる剣を進める（相手を追う。当たると刺さる。相手が消えた・1.2 秒たった剣は手へ戻る） */
  function flyBlades(f, a, A, dt) {
    for (const b of a.blades) {
      if (b.state !== 'fly') continue;
      b.t += dt;
      const t = b.target, ok = t && t.alive && !t.hidden && !t.submerged;
      if (!ok || b.t > 1.2) { lose(f, a, b); continue; }
      const gx = t.x, gy = c.yOf(t) + 1.15, gz = t.z;
      const dx = gx - b.x, dy = gy - b.y, dz = gz - b.z, d = Math.hypot(dx, dy, dz), step = A.speed * dt;
      if (d > step + c.hitRadius(t) * 0.6) { b.x += (dx / d) * step; b.y += (dy / d) * step; b.z += (dz / d) * step; continue; }
      b.x = gx - (dx / d) * c.hitRadius(t) * 0.6; b.y = gy; b.z = gz - (dz / d) * c.hitRadius(t) * 0.6;
      const res = zap(f, t, A.dmg, A.buildup, A.numb, f.x, f.z, 'l');
      if (!res || res.just) { lose(f, a, b); continue; }   // 避けられた・ジャストガードで弾かれた
      b.state = 'stuck';
      emit('thunderArt', { fighter: f, art: a.art, phase: 'stick', side: b.side, x: b.x, y: b.y, z: b.z, target: t, guarded: !!res.guarded });
    }
  }
  /** 剣が戻る（雷になって手へ） */
  function lose(f, a, b) {
    b.state = 'lost';
    f.bladeOut &= ~b.side;
    emit('thunderArt', { fighter: f, art: a.art, phase: 'lost', side: b.side, x: b.x, y: b.y, z: b.z });
  }
  /** 次に跳ぶ剣（刺さっている順）。もう無ければ終わり */
  function nextCut(f, a, A) {
    while (a.cut < a.blades.length) {
      const b = a.blades[a.cut];
      if (b.state === 'stuck' && b.target?.alive && !b.target.hidden) {
        a.cur = b;
        a.x0 = f.x; a.y0 = c.yOf(f); a.z0 = f.z;
        setPhase(f, a, 'dash', null, 99);
        boltOn(f);
        f._focus = b.target;
        emit('thunderArt', { fighter: f, art: a.art, phase: 'dash', x: f.x, y: a.y0, z: f.z, target: b.target });
        return;
      }
      if (b.state !== 'lost') lose(f, a, b);
      a.cut++;
    }
    end(f);
  }
  /** 稲妻から戻る（体を見せる） */
  function boltOff(f) { if (f._artBolt) { f._artBolt = false; f.boltForm = false; } }

  /** 千雷步：次の相手を抜けて pass m 先までの道 */
  function legTo(f, a, A, t) {
    const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz) || 1, k = d + c.hitRadius(t) + A.pass;
    a.leg = { x0: f.x, y0: c.yOf(f), z0: f.z, gx: f.x + (dx / d) * k, gz: f.z + (dz / d) * k, struck: a.leg?.struck || [] };
    a.done.push(t);
    a.left--;
    f._focus = t;
  }
  /** 千雷步：稲妻で敵の間を抜ける → 離れた所で姿を現す */
  function thousand(f, a, A, dt) {
    if (a.phase !== 'bolt') { if (a.t >= a.dur) end(f); return; }
    const L = a.leg, ox = f.x, oz = f.z;
    const arrived = dashTo(f, a, L.gx, L.gz, A.speed, dt);
    // 通り道の敵（1 人に 1 度）
    for (const t of c.fighters) {
      if (!foe(f, t) || L.struck.includes(t)) continue;
      if (segDist(t.x, t.z, ox, oz, f.x, f.z) > A.width / 2 + c.hitRadius(t) || Math.abs(c.yOf(t) - c.yOf(f)) > 2) continue;
      L.struck.push(t);
      const res = zap(f, t, A.dmg, A.buildup, A.numb, ox, oz, 'h');
      if (res && !res.just) { a.hits++; emit('thunderArt', { fighter: f, art: 'thousand', phase: 'hit', x: t.x, y: c.yOf(t), z: t.z, target: t }); }
    }
    if (!arrived) return;
    emit('thunderArt', { fighter: f, art: 'thousand', phase: 'leg', x0: L.x0, y0: L.y0, z0: L.z0, x: f.x, y: c.yOf(f), z: f.z });
    const next = a.left > 0 && !a.away ? nextFoe(f, A.hop ?? A.reach, a.done) : null;
    if (next) { legTo(f, a, A, next); return; }
    if (!a.away) {
      // 離れた所へ：最後の向きのまま away m
      a.away = true;
      const dx = L.gx - L.x0, dz = L.gz - L.z0, d = Math.hypot(dx, dz) || 1;
      a.leg = { x0: f.x, y0: c.yOf(f), z0: f.z, gx: f.x + (dx / d) * A.away, gz: f.z + (dz / d) * A.away, struck: L.struck };
      return;
    }
    // 姿を現す（抜けてきた敵の方へ振り向く）
    boltOff(f);
    const last = a.done[a.done.length - 1];
    if (last?.alive) f.yaw = yawTo(last.x - f.x, last.z - f.z);
    setPhase(f, a, 'out', A.clipOut, A.outTime);
    emit('thunderArt', { fighter: f, art: 'thousand', phase: 'appear', x: f.x, y: c.yOf(f), z: f.z, hits: a.hits });
  }

  /** 迅雷背・紫電背：稲妻で背中へ → 背刺（紫電背の前の人には深い突き → 次の敵へ） */
  function boltback(f, a, A, dt) {
    const t = a.target, ok = t && t.alive && !t.hidden && !t.submerged;
    if (a.phase === 'dash') {
      if (!ok) { appear(f, a, A); return; }
      // 背中の向きは稲妻を始めた時の向き（相手がこちらへ振り向き続けても、回り込む所が逃げていかない）
      if (a.x0 == null) { a.x0 = f.x; a.y0 = c.yOf(f); a.z0 = f.z; a.backYaw = t.yaw; }
      const [bx, bz] = fwd(a.backYaw), back = c.hitRadius(t) + A.behind;
      if (!dashTo(f, a, t.x - bx * back, t.z - bz * back, A.dash, dt)) return;
      boltOff(f);
      f.yaw = yawTo(t.x - f.x, t.z - f.z);
      emit('thunderArt', { fighter: f, art: 'boltback', phase: 'arrive', x0: a.x0, y0: a.y0, z0: a.z0, x: f.x, y: c.yOf(f), z: f.z, target: t });
      a.x0 = null;
      a.done.push(t);
      // 最後の 1 人：背後から入れられれば背刺（致命の特殊）
      if (a.left <= 0) {
        const type = c.critical.check(f, t);
        if (type) {
          f.action = null; f.lift = 0; f.bladeOut = 0;
          c.critical.start(f, t, type);
          c.critGuard(f); c.critGuard(t);
          emit('thunderArt', { fighter: f, art: 'boltback', phase: 'stab', x: f.x, y: c.yOf(f), z: f.z, target: t });
          return;
        }
      }
      const [clip, dur] = A.stab;
      setPhase(f, a, 'stab', clip, dur);
      a.stabbed = false;
      return;
    }
    if (a.phase === 'stab') {
      const at = A.stab[2];
      if (ok && a.t < at) f.yaw = yawTo(t.x - f.x, t.z - f.z);
      if (!a.stabbed && a.t >= at) {
        a.stabbed = true;
        if (ok && Math.hypot(t.x - f.x, t.z - f.z) <= c.hitRadius(t) + 2.2 && Math.abs(c.yOf(t) - c.yOf(f)) <= 2) {
          // 深い突き：背中側からは深く（楯では受けられない向き）。雷を溜める
          const behind = Math.abs(wrap(yawTo(f.x - t.x, f.z - t.z) - t.yaw)) > 90;
          const res = c.hurt(t, weaponDmg(f) * (behind ? A.back : A.dmg), f, { fromX: f.x, fromZ: f.z, power: 'h' });
          if (res && !res.just && t.alive) {
            a.hits++;
            c.afflict(t, 'thunder', A.buildup * (res.guarded ? 0.5 : 1), f);
            if (!res.steady && !res.guarded) c.knock(t, f.x, f.z, A.push, A.stun, 0.4);
          }
          emit('thunderArt', { fighter: f, art: 'boltback', phase: 'thrust', x: t.x, y: c.yOf(t), z: t.z, target: t, hit: !!res });
        }
      }
      // 紫電背：稲妻のまま次の敵へ
      if (a.stabbed && a.left > 0 && a.t >= A.next) {
        const next = nextFoe(f, a.reach, a.done);
        if (next) {
          a.left--;
          a.target = next;
          f._focus = next;
          setPhase(f, a, 'dash', null, 99);
          boltOn(f);
          emit('thunderArt', { fighter: f, art: 'boltback', phase: 'start', x: f.x, y: c.yOf(f), z: f.z });
          return;
        }
        a.left = 0;
      }
      if (a.t >= a.dur) end(f);
      return;
    }
    if (a.t >= a.dur) end(f);   // 姿を現す動き
  }
  /** 相手がいなくなった：その場で稲妻から姿を現す */
  function appear(f, a, A) {
    boltOff(f);
    setPhase(f, a, 'out', A.clipOut, A.outTime);
    emit('thunderArt', { fighter: f, art: a.art, phase: 'appear', x: f.x, y: c.yOf(f), z: f.z });
  }

  // ---------------- 巖嶽槍王（2026-12-30 の 8 回目） ----------------
  /** 地の力で当てる（属性の傷・重を溜める）。当たったら damage の結果（null は当たらなかった） */
  function quakeHit(f, t, mul, buildup, fromX, fromZ, power = 'h') {
    const res = c.hurt(t, weaponDmg(f) * mul, f, { fromX, fromZ, power, physical: false });
    if (!res || res.just || !t.alive) return res;
    c.afflict(t, 'earth', buildup * (res.guarded ? 0.5 : 1), f);
    return res;
  }
  /** 地の割れ目の点（床に沿わせる。見た目に渡す） */
  function groundLine(x0, y0, z0, dx, dz, len, n = 10) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const x = x0 + dx * (len * i) / n, z = z0 + dz * (len * i) / n;
      pts.push({ x, y: c.floorAt ? c.floorAt(x, z, y0) : y0, z });
    }
    return pts;
  }
  /** 地走：at 秒に地を突くと、前へ地割れが走る（割れ目の先が通った敵に当たる） */
  function crack(f, a, A, dt) {
    f.yaw = a.dir;
    if (!a.cracked && a.t >= A.at) {
      a.cracked = true;
      const [fx, fz] = fwd(a.dir), y = c.yOf(f);
      a.x0 = f.x + fx * A.ahead; a.z0 = f.z + fz * A.ahead; a.y0 = y; a.dx = fx; a.dz = fz; a.front = 0;
      emit('earthArt', { fighter: f, art: 'crack', phase: 'crack', x: a.x0, y, z: a.z0, dir: a.dir, len: A.len, speed: A.speed, pts: groundLine(a.x0, y, a.z0, fx, fz, A.len) });
    }
    if (a.cracked && a.front < A.len) {
      a.front = Math.min(A.len, a.front + A.speed * dt);
      for (const t of c.fighters) {
        if (!foe(f, t) || a.struck.includes(t)) continue;
        const px = t.x - a.x0, pz = t.z - a.z0, u = px * a.dx + pz * a.dz, side = Math.abs(px * a.dz - pz * a.dx);
        if (u < -0.5 || u > a.front || side > A.width / 2 + c.hitRadius(t) || Math.abs(c.yOf(t) - a.y0) > 2 || !c.clear(f, t)) continue;
        a.struck.push(t);
        const res = quakeHit(f, t, A.dmg, A.buildup, a.x0 + a.dx * u, a.z0 + a.dz * u);
        if (!res || res.just) continue;
        a.hits++;
        if (!res.guarded && !res.steady && t.alive) c.pin?.(t, f, A.pin);   // 足が止まる（楯で受けた・スーパーアーマーは止まらない）
        emit('earthArt', { fighter: f, art: 'crack', phase: 'hit', x: t.x, y: c.yOf(t), z: t.z, target: t, pinned: !res.guarded && !res.steady });
      }
    }
    if (a.t >= a.dur && (!a.cracked || a.front >= A.len)) end(f);
  }

  /** 越背：相手へ向かう（遠ければ構えで跳び寄る → 跳び越える） */
  function vaultTo(f, a, A, t) {
    a.target = t;
    f._focus = t;
    const d = Math.hypot(t.x - f.x, t.z - f.z), stop = c.hitRadius(t) + A.near;
    a.sx = null;
    if (d > stop + 0.4) {
      setPhase(f, a, 'run', A.run, Math.min(A.runMax, Math.max(0.14, (d - stop) / A.runSpeed)));
      a.went = 0; a.runFar = d - stop;
    } else setPhase(f, a, 'vault', A.clip, A.time);
    emit(A.ev || 'earthArt', { fighter: f, art: a.art, phase: 'start', x: f.x, y: c.yOf(f), z: f.z, target: t });
  }
  /**
   * 越背・越嶽背：穂先を突いて跳び越え、宙で 180° 回って背中へ降り、突く（最後の 1 人は背刺）。
   * 焦背・灼背（紅焔鎚王。2026-12-30）も同じ流れ：跳んで宙で振り向き、背中の後ろへ降りながら戰鎚で押し潰す（A.el の属性・知らせは A.ev）
   */
  function vault(f, a, A) {
    const t = a.target, ok = t && t.alive && !t.hidden && !t.submerged;
    const ev = A.ev || 'earthArt', el = A.el || 'earth';
    if (a.phase === 'run') {
      // 構えで跳び寄る（相手の near m 手前まで。始めは速く、だんだん遅く）
      if (!ok) { end(f); return; }
      const u = Math.min(1, a.t / a.dur), e = 1 - (1 - u) * (1 - u);
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz) || 1, stop = c.hitRadius(t) + A.near;
      const k = Math.min(Math.max(0, d - stop), a.runFar * (e - a.went));
      a.went = e; a.moving = true;
      f.yaw = yawTo(dx, dz);
      if (k > 0) c.shove(f, (dx / d) * k, (dz / d) * k);
      f.lift = a.runFar > 2.5 ? Math.min(0.8, a.runFar * 0.12) * 4 * u * (1 - u) : 0;
      f._artLift = true;
      if (u >= 1) { f.lift = 0; setPhase(f, a, 'vault', A.clip, A.time); }
      return;
    }
    if (a.phase === 'vault') {
      if (!ok && !a.landed) { f.lift = 0; end(f); return; }
      if (a.t < A.plant) { f.yaw = yawTo(t.x - f.x, t.z - f.z); a.moving = true; }
      if (a.t >= A.plant && !a.landed) {
        if (a.sx == null) {
          // 跳び越える所：踏み切った時の相手の背中の向き（宙にいる間に相手が振り向いても、降りる所は逃げない）
          a.sx = f.x; a.sz = f.z; a.backYaw = t.yaw; a.yaw0 = yawTo(t.x - f.x, t.z - f.z); a.went = 0;
          emit(ev, { fighter: f, art: a.art, phase: 'plant', x: f.x, y: c.yOf(f), z: f.z, target: t });
        }
        const u = Math.min(1, (a.t - A.plant) / Math.max(0.05, A.land - A.plant)), e = u * u * (3 - 2 * u);
        const [bx, bz] = fwd(a.backYaw), back = c.hitRadius(t) + 0.7;
        const gx = t.x - bx * back, gz = t.z - bz * back;
        const px = a.sx + (gx - a.sx) * e, pz = a.sz + (gz - a.sz) * e;
        c.shove(f, px - f.x, pz - f.z);
        a.moving = true;
        const ap = A.apex, y = u < ap ? 1 - (1 - u / ap) ** 2 : 1 - ((u - ap) / (1 - ap)) ** 2;
        f.lift = u < 1 ? A.h * Math.max(0, y) : 0;
        f._artLift = true;
        // 宙で 180° 回る（turn の秒の間）
        const tu = Math.max(0, Math.min(1, (a.t - A.turn[0]) / (A.turn[1] - A.turn[0]))), ts = tu * tu * (3 - 2 * tu);
        f.yaw = tu < 1 ? a.yaw0 + 180 * ts : yawTo(t.x - f.x, t.z - f.z);
        if (u < 1) return;
        a.landed = true;
        f.lift = 0;
        f.yaw = yawTo(t.x - f.x, t.z - f.z);
        a.done.push(t);
        emit(ev, { fighter: f, art: a.art, phase: 'land', x: f.x, y: c.yOf(f), z: f.z, target: t });
        // 最後の 1 人：背後から入れられれば背刺（致命の特殊）
        if (a.left <= 0 && ok) {
          const type = c.critical.check(f, t);
          if (type) {
            f.action = null; f.lift = 0;
            c.critical.start(f, t, type);
            c.critGuard(f); c.critGuard(t);
            emit(ev, { fighter: f, art: a.art, phase: 'stab', x: f.x, y: c.yOf(f), z: f.z, target: t });
            return;
          }
        }
        // 深い突き：背中側からは深く。重を溜める
        if (ok && Math.hypot(t.x - f.x, t.z - f.z) <= c.hitRadius(t) + 2.6 && Math.abs(c.yOf(t) - c.yOf(f)) <= 2) {
          const behind = Math.abs(wrap(yawTo(f.x - t.x, f.z - t.z) - t.yaw)) > 90;
          const res = c.hurt(t, weaponDmg(f) * (behind ? A.back : A.dmg), f, { fromX: f.x, fromZ: f.z, power: 'h' });
          if (res && !res.just && t.alive) {
            a.hits++;
            c.afflict(t, el, A.buildup * (res.guarded ? 0.5 : 1), f);
            if (!res.steady && !res.guarded) c.knock(t, f.x, f.z, A.push, A.stun, 0.4);
          }
          emit(ev, { fighter: f, art: a.art, phase: 'thrust', x: t.x, y: c.yOf(t), z: t.z, target: t, hit: !!res });
        }
        return;
      }
      // 越嶽背：次の敵へ跳び越え直す
      if (a.landed && a.left > 0 && a.t >= A.next) {
        const next = nextFoe(f, A.reach, a.done);
        if (next) { a.left--; a.landed = false; vaultTo(f, a, A, next); return; }
        a.left = 0;
      }
      if (a.t >= a.dur) end(f);
    }
  }

  /** 飛ぶ斧槍を進める（相手を追う。当たると刺さる。reach m 先まで行って当たらなければ戻る）。止まったら true */
  function flySpear(f, a, A, dt) {
    const S = a.fly;
    if (!S || S.state !== 'fly') return true;
    const t = a.target, ok = t && t.alive && !t.hidden && !t.submerged;
    const step = A.speed * dt;
    if (ok) {
      const gx = t.x, gy = c.yOf(t) + 1.15, gz = t.z, dx = gx - S.x, dy = gy - S.y, dz = gz - S.z, d = Math.hypot(dx, dy, dz) || 1;
      if (d > step + c.hitRadius(t) * 0.6) { S.x += (dx / d) * step; S.y += (dy / d) * step; S.z += (dz / d) * step; S.went += step; }
      else {
        S.x = gx - (dx / d) * c.hitRadius(t) * 0.6; S.y = gy; S.z = gz - (dz / d) * c.hitRadius(t) * 0.6;
        const res = c.hurt(t, weaponDmg(f) * A.dmg, f, { fromX: f.x, fromZ: f.z, power: 'h' });
        if (res && !res.just && t.alive) {
          a.hits++;
          c.afflict(t, 'earth', A.buildup * (res.guarded ? 0.5 : 1), f);
          if (!res.steady) a.hooked = t;   // 岩の鎖で引き寄せる（楯で受けても、鎖は楯に掛かる）
          S.state = 'stuck';
          emit('earthArt', { fighter: f, art: 'spear', phase: 'stick', x: S.x, y: S.y, z: S.z, target: t, guarded: !!res.guarded, hooked: !!a.hooked });
          return true;
        }
        S.state = 'miss';   // 避けられた・弾かれた
        emit('earthArt', { fighter: f, art: 'spear', phase: 'miss', x: S.x, y: S.y, z: S.z });
        return true;
      }
    } else {
      const [fx, fz] = fwd(a.dir);
      S.x += fx * step; S.z += fz * step; S.went += step;
    }
    if (S.went >= A.reach) { S.state = 'miss'; emit('earthArt', { fighter: f, art: 'spear', phase: 'miss', x: S.x, y: S.y, z: S.z }); return true; }
    return false;
  }
  /** 投槍：投げる → 刺さった敵を岩の鎖で引き寄せる → 戻った斧槍を受け止める */
  function spear(f, a, A, dt) {
    const t = a.target;
    if (a.phase === 'throw') {
      if (!a.fly && t && t.alive) f.yaw = yawTo(t.x - f.x, t.z - f.z);
      if (!a.fly && a.t >= A.release) {
        const [fx, fz] = fwd(f.yaw);
        a.fly = { x: f.x + fx * 0.6, y: c.yOf(f) + 1.6, z: f.z + fz * 0.6, state: 'fly', went: 0 };
        f.bladeOut = 1;
        emit('earthArt', { fighter: f, art: 'spear', phase: 'throw', x: a.fly.x, y: a.fly.y, z: a.fly.z, dir: f.yaw, target: t, speed: A.speed });
      }
      const done = a.fly ? flySpear(f, a, A, dt) : false;
      if (done && a.t >= a.dur) {
        setPhase(f, a, 'pull', A.clipPull, A.pullTime);
        const h = a.hooked;
        a.from = { x: a.fly.x, y: a.fly.y, z: a.fly.z };
        if (h && h.alive) {
          a.dragFar = Math.max(0, Math.hypot(h.x - f.x, h.z - f.z) - c.hitRadius(h) - A.stop);
          a.dragWent = 0;
          c.pin?.(h, f, A.drag[1] + 0.25);   // 引かれている間は動けない
        }
        emit('earthArt', { fighter: f, art: 'spear', phase: 'pull', x: a.from.x, y: a.from.y, z: a.from.z, target: h || null, catchAt: A.catchAt });
      }
      return;
    }
    // 引く：刺さった敵を岩の鎖で手もとへ（drag の秒の間）
    const h = a.hooked;
    if (h && h.alive && a.dragFar > 0 && a.t >= A.drag[0]) {
      const u = Math.min(1, (a.t - A.drag[0]) / (A.drag[1] - A.drag[0])), e = 1 - (1 - u) * (1 - u);
      const k = a.dragFar * (e - a.dragWent);
      a.dragWent = e;
      if (k > 0) {
        const dx = f.x - h.x, dz = f.z - h.z, d = Math.hypot(dx, dz) || 1;
        c.shove(h, (dx / d) * k, (dz / d) * k);
      }
    }
    // 引く勢いで少し下がる
    if (A.back && a.t >= A.back[0]) {
      const [t0, t1, m] = A.back, u = Math.min(1, (a.t - t0) / (t1 - t0)), e = 1 - (1 - u) * (1 - u), k = m * (e - (a.backDone || 0));
      a.backDone = e; a.moving = u < 1;
      if (k > 0) { const [fx, fz] = fwd(f.yaw); c.shove(f, -fx * k, -fz * k); }
    }
    if (f.bladeOut && a.t >= A.catchAt) {
      f.bladeOut = 0;
      emit('earthArt', { fighter: f, art: 'spear', phase: 'catch', x: f.x, y: c.yOf(f), z: f.z });
    }
    if (a.t >= a.dur) end(f);
  }

  /** 大地割：跳んで叩きつけ、まわりへ地割れが広がる（重が満ちる） */
  function quake(f, a, A, dt) {
    f.yaw = a.dir;
    const [j0, j1] = A.jump;
    if (!a.slammed) {
      goStep(f, a, [j0, j1, A.go], a.dir);
      if (a.t >= j0) {
        const u = Math.min(1, (a.t - j0) / (j1 - j0)), ap = A.apex, y = u < ap ? 1 - (1 - u / ap) ** 2 : 1 - ((u - ap) / (1 - ap)) ** 2;
        f.lift = u < 1 ? A.h * Math.max(0, y) : 0;
        f._artLift = true;
      }
    }
    if (!a.slammed && a.t >= A.at) {
      a.slammed = true;
      f.lift = 0;
      a.x0 = f.x; a.z0 = f.z; a.y0 = c.yOf(f); a.front = 0;
      // 割れ目：まわりへ 9 本（床に沿わせる）
      const rays = [];
      for (let k = 0; k < 9; k++) {
        const th = a.dir * DEG + (k / 9) * Math.PI * 2, dx = -Math.sin(th), dz = -Math.cos(th);
        rays.push(groundLine(a.x0, a.y0, a.z0, dx, dz, A.radius * (0.85 + 0.15 * ((k * 7) % 3) / 2), 8));
      }
      emit('earthArt', { fighter: f, art: 'quake', phase: 'slam', x: a.x0, y: a.y0, z: a.z0, radius: A.radius, speed: A.speed, rays });
    }
    if (a.slammed && a.front < A.radius) {
      a.front = Math.min(A.radius, a.front + A.speed * dt);
      for (const t of c.fighters) {
        if (!foe(f, t) || a.struck.includes(t)) continue;
        const d = Math.hypot(t.x - a.x0, t.z - a.z0);
        if (d > a.front + c.hitRadius(t) || Math.abs(c.yOf(t) - a.y0) > 2.5 || !c.clear(f, t)) continue;
        a.struck.push(t);
        const res = quakeHit(f, t, A.dmg, A.buildup, a.x0, a.z0);
        if (!res || res.just) continue;
        a.hits++;
        if (!res.guarded && !res.steady && t.alive) c.knock(t, a.x0, a.z0, A.push, A.stun, 0.5);
        emit('earthArt', { fighter: f, art: 'quake', phase: 'hit', x: t.x, y: c.yOf(t), z: t.z, target: t });
      }
    }
    if (a.t >= a.dur && (!a.slammed || a.front >= A.radius)) end(f);
  }

  /** 岩城：石突きを突き立てると、まわりを岩の壁の輪で囲む。輪の上にいた敵は岩の槍に打たれて内へ押される */
  function fort(f, a, A) {
    if (!a.raised && a.t >= A.at) {
      a.raised = true;
      const x = f.x, z = f.z, y = c.yOf(f);
      const walls = c.fortRing ? c.fortRing(f, x, z, A.radius, A.segs, A.height, A.life, A.hp) : [];
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        const d = Math.hypot(t.x - x, t.z - z);
        if (Math.abs(d - A.radius) > 0.6 + c.hitRadius(t) || Math.abs(c.yOf(t) - y) > 2.5) continue;
        const res = quakeHit(f, t, A.dmg, 20, x, z, 'l');
        if (!res || res.just) continue;
        a.hits++;
        // 内へ押す（外から押されたように＝押す元を輪の外に置く）
        const k = (A.radius + 3) / Math.max(0.1, d);
        if (!res.steady && t.alive) c.knock(t, x + (t.x - x) * k, z + (t.z - z) * k, 1.4, 0.4, 0.35);
      }
      emit('earthArt', { fighter: f, art: 'fort', phase: 'raise', x, y, z, radius: A.radius, life: A.life, walls });
    }
    if (a.t >= a.dur) end(f);
  }

  /** 岩槍雨：空へ投げ、狙った所へ岩の槍が降る → 落ちてきた斧槍を受け止める */
  function sky(f, a, A, dt) {
    const t = a.target;
    if (!a.thrown && t && t.alive) f.yaw = yawTo(t.x - f.x, t.z - f.z);
    if (!a.thrown && a.t >= A.release) {
      a.thrown = true;
      f.bladeOut = 1;
      // 降らせる所：狙った敵の所（いなければ前 ahead m）
      const [fx, fz] = fwd(f.yaw), ok = t && t.alive && !t.hidden;
      a.cx = ok ? t.x : f.x + fx * A.ahead; a.cz = ok ? t.z : f.z + fz * A.ahead;
      a.cy = c.floorAt ? c.floorAt(a.cx, a.cz, c.yOf(f)) : c.yOf(f);
      a.drops = []; a.made = 0;
      emit('earthArt', { fighter: f, art: 'sky', phase: 'throw', x: f.x, y: c.yOf(f) + 1.8, z: f.z, cx: a.cx, cy: a.cy, cz: a.cz, radius: A.radius, catchAt: A.catchAt });
    }
    if (a.thrown) {
      // 降り始める岩の槍：rain の間に drops 本（狙った敵が動いたら、雨の真ん中も少し追う）
      const ok = t && t.alive && !t.hidden;
      if (ok && Math.hypot(t.x - a.cx, t.z - a.cz) < A.radius * 1.5) { a.cx += (t.x - a.cx) * Math.min(1, dt * 2); a.cz += (t.z - a.cz) * Math.min(1, dt * 2); }
      const [r0, r1] = A.rain;
      while (a.made < A.drops && a.t >= r0 + ((r1 - r0) * a.made) / A.drops) {
        const i = a.made++;
        // 初めと真ん中の 1 本は敵の所へ、ほかは輪の中へ散らす（黄金角で偏らないように）
        let x, z;
        if ((i === 0 || i === Math.floor(A.drops / 2)) && ok) { x = t.x; z = t.z; }
        else { const th = i * 2.39996, r = A.radius * Math.sqrt((i + 0.5) / A.drops); x = a.cx + Math.cos(th) * r; z = a.cz + Math.sin(th) * r; }
        const y = c.floorAt ? c.floorAt(x, z, a.cy) : a.cy;
        a.drops.push({ x, y, z, at: a.t + A.fall, hit: false });
        emit('earthArt', { fighter: f, art: 'sky', phase: 'drop', x, y, z, fall: A.fall });
      }
      for (const D of a.drops) {
        if (D.hit || a.t < D.at) continue;
        D.hit = true;
        for (const o of c.fighters) {
          if (!foe(f, o) || Math.hypot(o.x - D.x, o.z - D.z) > A.hitR + c.hitRadius(o) || Math.abs(c.yOf(o) - D.y) > 2.2) continue;
          const res = quakeHit(f, o, A.dmg, A.buildup, D.x, D.z, 'l');
          if (res && !res.just) a.hits++;
        }
      }
    }
    if (f.bladeOut && a.t >= A.catchAt) {
      f.bladeOut = 0;
      emit('earthArt', { fighter: f, art: 'sky', phase: 'catch', x: f.x, y: c.yOf(f), z: f.z });
    }
    if (a.t >= a.dur) end(f);
  }

  // ---------------- 紅焔鎚王（2026-12-30 の 10 回目） ----------------
  /** 炎で当てる（物理でない傷・火炎を溜める）。当たったら damage の結果（null は当たらなかった） */
  function fireHit(f, t, mul, buildup, fromX, fromZ, power = 'h') {
    const res = c.hurt(t, weaponDmg(f) * mul, f, { fromX, fromZ, power, physical: false });
    if (!res || res.just || !t.alive) return res;
    c.afflict(t, 'fire', buildup * (res.guarded ? 0.5 : 1), f);
    return res;
  }
  /** 地面の火を (x, z) のまわり r0〜r1 m に n か所（並びは決まった形＝親と子で同じ。実際の火は親だけ。知らせで子にも出る） */
  function kindleRing(f, x, z, y, n, r0, r1, turn = 0) {
    if (!c.kindle) return;
    for (let i = 0; i < n; i++) {
      const th = turn + (i / n) * Math.PI * 2 + 0.4 * ((i * 0.618034) % 1), r = r0 + (r1 - r0) * ((i * 0.381966 + 0.5) % 1);
      const px = x + Math.cos(th) * r, pz = z + Math.sin(th) * r;
      c.kindle({ kind: 'grass', x: px, z: pz }, c.floorAt ? c.floorAt(px, pz, y) : y, f);
    }
  }

  /** 咆焔：雄叫びで体から炎を吹き上げ、まわりを押し返す（矢が燃え落ちるのは burns） */
  function roar(f, a, A) {
    f.yaw = a.dir;
    if (!a.roared && a.t >= A.at) {
      a.roared = true;
      const y = c.yOf(f);
      emit('fireArt', { fighter: f, art: 'roar', phase: 'burst', x: f.x, y, z: f.z, radius: A.radius });
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        const d = Math.hypot(t.x - f.x, t.z - f.z);
        if (d > A.radius + c.hitRadius(t) || Math.abs(c.yOf(t) - y) > 2.5 || !c.clear(f, t)) continue;
        const res = fireHit(f, t, A.dmg, A.buildup, f.x, f.z, 'h');
        if (!res || res.just) continue;
        a.hits++;
        // 押し返す（楯で受けても押される・ひるみは短い。スーパーアーマーは押されない）
        if (!res.steady && t.alive) c.knock(t, f.x, f.z, res.guarded ? A.push * 0.6 : A.push, res.guarded ? 0.2 : A.stun, 0.5);
      }
    }
    if (a.t >= a.dur) end(f);
  }
  /** 咆焔の炎の中か：(x, y, z) に飛んで来た物（owner が撃った矢）を燃やす人。いなければ null（combat.js の stepProjectile から） */
  function burns(x, y, z, owner) {
    for (const g of c.fighters) {
      const a = g.action;
      if (a?.kind !== 'art' || a.art !== 'roar' || !g.alive || g === owner || (owner && c.kin && c.kin(g, owner))) continue;
      const A = ARTS.roar;
      if (a.t < A.burn[0] || a.t > A.burn[1]) continue;
      if (Math.hypot(x - g.x, z - g.z) <= A.radius && Math.abs(y - c.yOf(g) - 1) <= 3) return g;
    }
    return null;
  }

  /** 炎走・焔獄走：横へ突っ走り（通り道の敵を横へ押しのける）、最後にかち上げる。炎走は通った道に地面の火、焔獄走は炎の壁 */
  function dash(f, a, A, dt) {
    goStep(f, a, [A.go[0], A.go[1], a.go], a.dir);
    f.yaw = a.dir;
    const y = c.yOf(f), running = a.t >= A.go[0] && a.t <= A.go[1] + 0.05;
    const went = Math.hypot(f.x - a.x0, f.z - a.z0);
    if (running) {
      const [fx, fz] = fwd(a.dir);
      for (const t of c.fighters) {
        if (!foe(f, t) || a.struck.includes(t) || (t === a.target && !A.pass)) continue;
        const dx = t.x - f.x, dz = t.z - f.z;
        if (Math.hypot(dx, dz) > A.width / 2 + c.hitRadius(t) + 0.3 || Math.abs(c.yOf(t) - y) > 1.8) continue;
        a.struck.push(t);
        const res = fireHit(f, t, A.passDmg, A.passBuildup, f.x, f.z, 'h');
        if (!res || res.just) continue;
        a.hits++;
        if (!t.alive || res.steady) continue;
        // 通り道の横へ押しのける（相手のいる側へ。焔獄走は敵を左右に分ける）。(px, pz) は相手と反対の横を向くので、押す元をそちらに置く
        const sx = dx * fz - dz * fx >= 0 ? 1 : -1, px = -fz * sx, pz = fx * sx;
        c.knock(t, t.x + px - fx * 0.3, t.z + pz - fz * 0.3, A.passPush, 0.5, 0.5);
        emit('fireArt', { fighter: f, art: a.art, phase: 'pass', x: t.x, y: c.yOf(t), z: t.z, target: t });
      }
      // 炎走：通った道に地面の火（trail m ごと）
      if (A.trail && c.kindle) {
        while ((a.kindled + 1) * A.trail <= went + 1e-6) {
          a.kindled++;
          const u = (a.kindled * A.trail) / Math.max(1e-3, went), px = a.x0 + (f.x - a.x0) * u, pz = a.z0 + (f.z - a.z0) * u;
          c.kindle({ kind: 'grass', x: px, z: pz }, c.floorAt ? c.floorAt(px, pz, y) : y, f);
        }
      }
      // 焔獄走：通った後に炎の壁（走っている間は伸びる）
      if (A.wall) {
        if (!a.line) a.line = addLine(f, a.x0, a.z0, y, A.wall);
        const L = a.line;
        if (Math.hypot(f.x - L.x1, f.z - L.z1) >= 1.2 || a.t >= A.go[1]) {
          L.x1 = f.x; L.z1 = f.z;
          emit('fireArt', { fighter: f, art: 'wall', phase: 'grow', id: L.id, x0: L.x0, z0: L.z0, x1: L.x1, z1: L.z1, y: L.y, y1: y, height: A.wall.height, life: L.left });   // y1：伸びた所の地面（見た目が坂に沿う）
        }
      }
    }
    // かち上げ：前 hitReach m・arc 度
    if (!a.upper && a.t >= A.hit) {
      a.upper = true;
      if (a.line) { a.line.x1 = f.x; a.line.z1 = f.z; }
      emit('fireArt', { fighter: f, art: a.art, phase: 'upper', x: f.x, y, z: f.z, dir: a.dir, reach: A.hitReach });
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
        if (d > A.hitReach + c.hitRadius(t) || Math.abs(c.yOf(t) - y) > 2 || (d > 0.8 && Math.abs(wrap(yawTo(dx, dz) - a.dir)) > A.arc / 2) || !c.clear(f, t)) continue;
        const res = fireHit(f, t, A.dmg, A.buildup, f.x, f.z, 'h');
        if (!res || res.just) continue;
        a.hits++;
        if (!res.steady && !res.guarded && t.alive) c.launch?.(t, A.launch);
      }
    }
    if (a.t >= a.dur) end(f);
  }

  // 炎の壁（焔獄走）：線 (x0, z0)〜(x1, z1) に沿って life 秒立つ。触れた敵は燃え（every 秒ごと）、来た側へ押し返される（block＝越えられない）
  const lines = [];
  let lineSeq = 0;
  function addLine(f, x, z, y, W) {
    const L = { owner: f, x0: x, z0: z, x1: x, z1: z, y, half: W.width / 2, left: W.life, W, id: `${f.id ?? 'f'}:${++lineSeq}`, next: new Map(), side: new Map() };
    lines.push(L);
    return L;
  }
  /** 毎フレーム（combat.js の update から 1 回）：炎の壁・竜巻（龍卷） */
  function step(dt) {
    if (twisters.length) twistStep(dt);
    for (let i = lines.length - 1; i >= 0; i--) {
      const L = lines[i], f = L.owner, W = L.W;
      L.left -= dt;
      if (L.left <= 0 || !f.alive) {
        lines.splice(i, 1);
        emit('fireArt', { fighter: f, art: 'wall', phase: 'end', id: L.id });
        continue;
      }
      const ex = L.x1 - L.x0, ez = L.z1 - L.z0, len2 = ex * ex + ez * ez;
      if (len2 < 0.25) continue;
      const len = Math.sqrt(len2), nx = -ez / len, nz = ex / len;   // 線の左の向き
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        const u = Math.max(0, Math.min(1, ((t.x - L.x0) * ex + (t.z - L.z0) * ez) / len2));
        const qx = L.x0 + ex * u, qz = L.z0 + ez * u, d = Math.hypot(t.x - qx, t.z - qz), reach = L.half + c.hitRadius(t);
        const cross = (t.x - L.x0) * nx + (t.z - L.z0) * nz;
        if (d > reach + 1.5) { L.side.delete(t); continue; }
        if (!L.side.has(t)) L.side.set(t, cross >= 0 ? 1 : -1);   // 近づいた側（その側へ押し返す）
        if (d > reach || Math.abs(c.yOf(t) - L.y) > 2.5) continue;
        if (t.react && t.react.push > 0 && t.react.t <= t.react.time) continue;   // 押しのけられている途中（焔獄走の通り道）は、その押しに任せる
        const now = c.now();
        if (now < (L.next.get(t) ?? -1)) continue;
        L.next.set(t, now + W.every);
        const res = fireHit(f, t, W.dmg, W.buildup, qx, qz, 'l');
        if (!t.alive || !W.block) continue;
        // 来た側へ押し返す（押す元は壁の向こう側）
        const sd = L.side.get(t), bx = u > 0 && u < 1 ? nx * sd : (t.x - qx) / (d || 1), bz = u > 0 && u < 1 ? nz * sd : (t.z - qz) / (d || 1);
        if (!res?.steady) c.knock(t, qx - bx, qz - bz, Math.max(0.6, reach - d + 0.4), 0.2, 0.3);
        emit('fireArt', { fighter: f, art: 'wall', phase: 'burn', id: L.id, x: t.x, y: c.yOf(t), z: t.z, target: t });
      }
    }
  }

  /** 大爆炎：前を 3 回叩き、だんだん広く爆ぜる（3 打目は跳んで叩く） */
  function blast3(f, a, A) {
    f.yaw = a.dir;
    const [j0, j1] = A.jump;
    if (a.n < 3 && a.t >= j0) {
      goStep(f, a, [j0, j1, A.go], a.dir);
      const u = Math.min(1, (a.t - j0) / (j1 - j0)), ap = A.apex, yy = u < ap ? 1 - (1 - u / ap) ** 2 : 1 - ((u - ap) / (1 - ap)) ** 2;
      f.lift = u < 1 ? A.h * Math.max(0, yy) : 0;
      f._artLift = true;
    }
    while (a.n < A.hits.length && a.t >= A.hits[a.n]) {
      const i = a.n++;
      if (i === A.hits.length - 1) f.lift = 0;
      const [fx, fz] = fwd(a.dir), fy = c.yOf(f);
      const cx = f.x + fx * A.ahead[i], cz = f.z + fz * A.ahead[i], cy = c.floorAt ? c.floorAt(cx, cz, fy) : fy, R = A.radius[i];
      emit('fireArt', { fighter: f, art: 'blast3', phase: 'boom', n: i, x: cx, y: cy, z: cz, radius: R });
      for (const t of c.fighters) {
        if (!foe(f, t)) continue;
        const r = Math.hypot(t.x - cx, t.z - cz);
        if (r > R + c.hitRadius(t) || Math.abs(c.yOf(t) - cy) > 2.2 || !c.clear(f, t)) continue;
        const k = Math.max(0, 1 - r / R);
        const res = fireHit(f, t, A.dmg[i] * (0.6 + 0.4 * k), A.buildup[i] * (0.6 + 0.4 * k), cx, cz, 'h');
        if (!res || res.just) continue;
        a.hits++;
        if (!res.steady && !res.guarded && t.alive) c.knock(t, cx, cz, A.push[i] * (0.5 + 0.5 * k), 0.5, 0.5);
      }
      if (i === A.hits.length - 1) kindleRing(f, cx, cz, cy, A.fires, 0.8, R * 0.6, a.dir * DEG);
    }
    if (a.t >= a.dur) end(f);
  }

  /** 天焔：天まで届く炎の柱。まわりへ炎が広がり、当たった敵の火炎が満ちる */
  function pillar(f, a, A, dt) {
    f.yaw = a.dir;
    if (!a.burst && a.t >= A.at) {
      a.burst = true;
      a.x0 = f.x; a.z0 = f.z; a.y0 = c.yOf(f); a.front = 0;
      emit('fireArt', { fighter: f, art: 'pillar', phase: 'rise', x: a.x0, y: a.y0, z: a.z0, radius: A.radius, speed: A.speed, life: A.life });
      kindleRing(f, a.x0, a.z0, a.y0, A.fires, 2, A.radius * 0.8, a.dir * DEG);
    }
    if (a.burst && a.front < A.radius) {
      a.front = Math.min(A.radius, a.front + A.speed * dt);
      for (const t of c.fighters) {
        if (!foe(f, t) || a.struck.includes(t)) continue;
        const d = Math.hypot(t.x - a.x0, t.z - a.z0);
        if (d > a.front + c.hitRadius(t) || Math.abs(c.yOf(t) - a.y0) > 3 || !c.clear(f, t)) continue;
        a.struck.push(t);
        const res = fireHit(f, t, A.dmg, A.buildup, a.x0, a.z0, 'h');
        if (!res || res.just) continue;
        a.hits++;
        if (!res.steady && !res.guarded && t.alive) c.knock(t, a.x0, a.z0, A.push, A.stun, 0.5);
      }
    }
    if (a.t >= a.dur && (!a.burst || a.front >= A.radius)) end(f);
  }

  // ---------------- 天翔弓聖（2026-12-30 の 12 回目） ----------------
  const bowDmg = (f) => WEAPONS[f.primary]?.damage || WEAPONS.longbow.damage;
  /** 風で当てる（物理の傷・崩＝風を溜める） */
  function windHit(f, t, raw, buildup, fromX, fromZ, power = 'l', kind = 'melee') {
    const res = c.hurt(t, raw, f, { fromX, fromZ, power, kind });
    if (!res || res.just || !t.alive) return res;
    if (buildup) c.afflict(t, 'wind', buildup * (res.guarded ? 0.5 : 1), f);
    return res;
  }
  /** 宙から矢を放つ（捕捉していれば、その相手へ。bot は狙っている相手へ。いなければ前の下へ down 度） */
  function airShot(f, a, A, down) {
    const lock = f._lock && foe(f, f._lock) && Math.hypot(f._lock.x - f.x, f._lock.z - f.z) <= A.reach ? f._lock : null;
    const at = lock || (!f.human ? c.pick(f, A.reach) : null);
    if (at) f.yaw = yawTo(at.x - f.x, at.z - f.z);
    c.fire(f, WEAPONS[f.primary] || WEAPONS.longbow, 1, { mul: A.dmg, at: f.human ? null : at, el: 'wind', buildup: A.buildup, lift: f.lift || 0, pitch: -down, wind: true });
    a.shot++;
    emit('windArt', { fighter: f, art: a.art, phase: 'shot', x: f.x, y: c.yOf(f) + (f.lift || 0) + 1.5, z: f.z, dir: f.yaw });
  }

  /** 鷹眼・天眼：こめかみに指を当てて見渡す。at 秒に鷹の目が開く */
  function hawk(f, a, A) {
    if (!a.seen && a.t >= A.at) {
      a.seen = true;
      f.hawkEye = Math.max(f.hawkEye || 0, a.time);
      if (a.keen) { f.keenEye = Math.max(f.keenEye || 0, a.time); f.keenMul = a.keen; }
      emit('windArt', { fighter: f, art: 'hawk', phase: 'open', x: f.x, y: c.yOf(f), z: f.z, time: a.time, keen: a.keen });
    }
    if (a.t >= a.dur) end(f);
  }

  /** 風になる（体を隠す・傷を受けない。dashTo が傷を受けない秒を足す）・戻る */
  function windOn(f) { f.windForm = true; }
  function windOff(f) { f.windForm = false; }

  /** 影矢・影連矢：射る → 飛ぶ矢 → 刺さった敵の背後へ風になって移る → 短劍で刺す（最後の 1 人は背刺） */
  function shadow(f, a, A, dt) {
    if (a.phase === 'shoot') {
      const next = a.targets[Math.min(a.shot, a.targets.length - 1)];
      if (next && next.alive && a.shot < A.release.length) f.yaw = yawTo(next.x - f.x, next.z - f.z);
      while (a.shot < A.release.length && a.t >= A.release[a.shot]) {
        const i = a.shot++, t = a.targets[i] || a.targets[0];
        const [fx, fz] = fwd(f.yaw);
        const b = { x: f.x + fx * 0.6, y: c.yOf(f) + 1.5, z: f.z + fz * 0.6, target: t, state: 'fly', t: 0, n: i };
        a.arrows.push(b);
        emit('windArt', { fighter: f, art: a.art, phase: 'shot', n: i, x: b.x, y: b.y, z: b.z, target: t });
      }
      if (!a.swapped && a.t >= A.swap) { a.swapped = true; arm(f, f.sidearm); }
      flyArrows(f, a, A, dt);
      if (a.swapped && a.shot >= A.release.length && a.arrows.every((b) => b.state !== 'fly')) nextStab(f, a, A);
      return;
    }
    const b = a.cur, t = b?.target, ok = t && foe(f, t);
    if (a.phase === 'dash') {
      if (!ok) { windOff(f); a.stab++; nextStab(f, a, A); return; }
      // 背中の向きは風になった時の向き（相手が振り向き続けても、回り込む所が逃げていかない）
      if (a.x0 == null) { a.x0 = f.x; a.y0 = c.yOf(f); a.z0 = f.z; a.backYaw = t.yaw; }
      const [bx, bz] = fwd(a.backYaw), back = c.hitRadius(t) + A.behind;
      if (!dashTo(f, a, t.x - bx * back, t.z - bz * back, A.dash, dt)) return;
      windOff(f);
      f.yaw = yawTo(t.x - f.x, t.z - f.z);
      emit('windArt', { fighter: f, art: a.art, phase: 'arrive', x0: a.x0, y0: a.y0, z0: a.z0, x: f.x, y: c.yOf(f), z: f.z, target: t, n: b.n });
      a.x0 = null;
      // 最後の 1 本：背後から入れられれば背刺（致命の特殊）
      const last = !a.arrows.slice(a.stab + 1).some((o) => o.state === 'stuck' && foe(f, o.target));
      if (last) {
        const type = c.critical.check(f, t);
        if (type) {
          f.action = null; f.lift = 0;
          c.critical.start(f, t, type);
          c.critGuard(f); c.critGuard(t);
          emit('windArt', { fighter: f, art: a.art, phase: 'stab', x: f.x, y: c.yOf(f), z: f.z, target: t });
          return;
        }
      }
      const [from, dur, at] = A.stabs[Math.min(a.stab, A.stabs.length - 1)];
      setPhase(f, a, 'stab', A.clip, dur, from);
      a.stabAt = at; a.stabbed = false;
      return;
    }
    if (a.phase === 'stab') {
      if (ok && a.t < a.stabAt) f.yaw = yawTo(t.x - f.x, t.z - f.z);
      if (!a.stabbed && a.t >= a.stabAt) {
        a.stabbed = true;
        if (ok && Math.hypot(t.x - f.x, t.z - f.z) <= c.hitRadius(t) + A.stabReach && Math.abs(c.yOf(t) - c.yOf(f)) <= 2) {
          // 深い突き：背中側からは深く（楯では受けられない向き）。崩を溜める
          const behind = Math.abs(wrap(yawTo(f.x - t.x, f.z - t.z) - t.yaw)) > 90;
          const res = windHit(f, t, weaponDmg(f) * (behind ? A.back : A.stabDmg), A.buildup, f.x, f.z, 'h');
          if (res && !res.just && t.alive) { a.hits++; if (!res.steady && !res.guarded) c.knock(t, f.x, f.z, A.push, A.stun, 0.4); }
          emit('windArt', { fighter: f, art: a.art, phase: 'thrust', x: t.x, y: c.yOf(t), z: t.z, target: t, hit: !!res });
        }
      }
      if (a.t >= a.dur) { a.stab++; nextStab(f, a, A); }
    }
  }
  /** 飛んでいる矢を進める（相手を追う。当たると刺さる。相手が消えた・1.2 秒たった矢は風に散る） */
  function flyArrows(f, a, A, dt) {
    for (const b of a.arrows) {
      if (b.state !== 'fly') continue;
      b.t += dt;
      const t = b.target, ok = t && foe(f, t);
      if (!ok || b.t > 1.2) { loseArrow(f, a, b); continue; }
      const gx = t.x, gy = c.yOf(t) + 1.2, gz = t.z;
      const dx = gx - b.x, dy = gy - b.y, dz = gz - b.z, d = Math.hypot(dx, dy, dz), step = A.speed * dt;
      if (d > step + c.hitRadius(t) * 0.6) { b.x += (dx / d) * step; b.y += (dy / d) * step; b.z += (dz / d) * step; continue; }
      b.x = gx - (dx / d) * c.hitRadius(t) * 0.6; b.y = gy; b.z = gz - (dz / d) * c.hitRadius(t) * 0.6;
      const res = windHit(f, t, bowDmg(f) * A.dmg, A.buildup, f.x, f.z, 'l', 'arrow');
      if (!res || res.just) { loseArrow(f, a, b); continue; }   // 避けられた・ジャストガードで弾かれた
      b.state = 'stuck';
      emit('windArt', { fighter: f, art: a.art, phase: 'stick', n: b.n, x: b.x, y: b.y, z: b.z, target: t, guarded: !!res.guarded });
    }
  }
  function loseArrow(f, a, b) {
    b.state = 'lost';
    emit('windArt', { fighter: f, art: a.art, phase: 'lost', n: b.n, x: b.x, y: b.y, z: b.z });
  }
  /** 次に移る矢（刺さっている順）。もう無ければ終わり */
  function nextStab(f, a, A) {
    while (a.stab < a.arrows.length) {
      const b = a.arrows[a.stab];
      if (b.state === 'stuck' && foe(f, b.target)) {
        a.cur = b;
        a.x0 = null;
        setPhase(f, a, 'dash', null, 99);
        windOn(f);
        f._focus = b.target;
        emit('windArt', { fighter: f, art: a.art, phase: 'dash', x: f.x, y: c.yOf(f), z: f.z, target: b.target });
        return;
      }
      a.stab++;
    }
    end(f);
  }

  /** 風翔：真上へ舞い上がり（倒した横へ go m 流れる）、頂で下へ射る */
  function soar(f, a, A) {
    goStep(f, a, A.go, a.dir);
    f.lift = curveAt(A.lift, a.t);
    f._artLift = true;
    f.aloft = f.lift > A.aloftAt;
    if (!a.shot && a.t >= A.at) airShot(f, a, A, A.down);
    if (a.t >= a.dur) end(f);
  }

  /** 凌雲：舞い上がる → hold 秒の間、宙をスティックの向きへ飛びながら射続ける → 降りる */
  function glide(f, a, A, dt) {
    f._artLift = true;
    if (a.phase === 'in') {
      f.lift = curveAt(A.liftIn, a.t);
      f.aloft = f.lift > A.aloftAt;
      goStep(f, a, A.go, a.dir);
      if (a.t >= a.dur) setPhase(f, a, 'hold', A.clipHold, A.hold);
      return;
    }
    if (a.phase === 'hold') {
      f.lift = curveAt(A.liftHold, a.t);
      f.aloft = true;
      // スティックで宙を動く（向きは見ている向きから。倒していなければ、その場で浮く）
      const m = Math.hypot(a.mx, a.my);
      if (m > 0.2) {
        const r = ((a.view ?? f.yaw) * Math.PI) / 180, k = (Math.min(1, m) * A.speed * dt) / m;
        const fx = -Math.sin(r), fz = -Math.cos(r), rx = Math.cos(r), rz = -Math.sin(r);
        c.shove(f, (fx * a.my + rx * a.mx) * k, (fz * a.my + rz * a.mx) * k);
        a.moving = true;
      } else a.moving = false;
      // 0.25・0.75・1.25 … 秒に射る（宙の動きの 1 秒に 2 回）
      while (a.shot < Math.floor((a.t + 0.25) / 0.5) && a.t < A.hold) airShot(f, a, A, A.down);
      if (a.t >= A.hold) { setPhase(f, a, 'out', A.clipOut, A.outTime); a.moving = false; }
      return;
    }
    f.lift = curveAt(A.liftOut, a.t);
    f.aloft = f.lift > A.aloftAt;
    if (a.t >= a.dur) end(f);
  }

  // 竜巻（龍卷）：その場に life 秒立つ。中の敵を芯へ吸い込み、芯の敵は離さない（every 秒ごとに傷・崩。浮かせて止める）
  const twisters = [];
  let twistSeq = 0;
  /** 龍卷：右へ一気に回って天へ手を突き上げると（at 秒）、その場に竜巻が立つ */
  function tornado(f, a, A) {
    f.yaw = a.dir;
    if (!a.placed && a.t >= A.at) {
      a.placed = true;
      const T = { owner: f, x: f.x, z: f.z, y: c.yOf(f), R: A.radius, left: A.life, next: 0.15, id: `${f.id ?? 'f'}:${++twistSeq}` };
      twisters.push(T);
      emit('windArt', { fighter: f, art: 'tornado', phase: 'rise', id: T.id, x: T.x, y: T.y, z: T.z, radius: T.R, life: T.left });
    }
    if (a.t >= a.dur) end(f);
  }
  function twistStep(dt) {
    const A = ARTS.tornado;
    for (let i = twisters.length - 1; i >= 0; i--) {
      const T = twisters[i], f = T.owner;
      T.left -= dt;
      if (T.left <= 0 || !f.alive) {
        twisters.splice(i, 1);
        emit('windArt', { fighter: f, art: 'tornado', phase: 'end', id: T.id, x: T.x, y: T.y, z: T.z });
        continue;
      }
      T.next -= dt;
      const tick = T.next <= 0;
      if (tick) T.next += A.every;
      for (const t of c.fighters) {
        if (!foe(f, t) || t.invuln > 0) continue;
        const dx = t.x - T.x, dz = t.z - T.z, d = Math.hypot(dx, dz);
        if (d > T.R + c.hitRadius(t) || Math.abs(c.yOf(t) - T.y) > 4) continue;
        // 芯へ吸い込む（外ほど速く）
        if (d > 0.35) { const k = Math.min(d - 0.3, A.pull * dt * (0.5 + (0.5 * d) / T.R)); c.shove(t, (-dx / d) * k, (-dz / d) * k); }
        if (!tick) continue;
        const res = windHit(f, t, weaponDmg(f) * A.dmg, A.buildup, T.x, T.z, 'l', 'gale');
        if (res && !res.just && t.alive && !res.steady && d <= A.core + c.hitRadius(t)) {
          c.pin(t, f, A.every + 0.15);          // 離さない（芯の中にいる間）
          c.launch(t, A.lift, A.every + 0.1);    // 浮かせて回す（見た目）
        }
        if (res) emit('windArt', { fighter: f, art: 'tornado', phase: 'hit', id: T.id, x: t.x, y: c.yOf(t), z: t.z, target: t });
      }
    }
  }
  /** (x, y, z) が owner 以外の人の竜巻の中か。中なら、その竜巻（飛んで来た矢・奇跡をそらす。combat.js） */
  function twisterAt(x, y, z, owner) {
    for (const T of twisters) {
      if (T.owner === owner || !T.owner.alive) continue;
      if (y < T.y - 0.5 || y > T.y + 9) continue;
      if (Math.hypot(x - T.x, z - T.z) <= T.R) return T;
    }
    return null;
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

  // ---------------- 天啓聖者（14 回目） ----------------
  /** 聖の傷（崩ではなく眩を溜める） */
  function holyHit(f, t, raw, buildup, fromX, fromZ, power = 'h') {
    const res = c.hurt(t, raw, f, { fromX, fromZ, power, kind: 'melee' });
    if (!res || res.just || !t.alive) return res;
    if (buildup) c.afflict(t, 'holy', buildup * (res.guarded ? 0.5 : 1), f);
    return res;
  }
  /** 左の拳の辺り（光の鎖が出る所） */
  function fistAt(f) {
    const [fx, fz] = fwd(f.yaw), rx = -fz, rz = fx;   // 右（向きの前を右へ 90°）
    return { x: f.x + fx * 0.5 - rx * 0.25, y: c.yOf(f) + 1.35, z: f.z + fz * 0.5 - rz * 0.25 };
  }
  /**
   * 斷罪・大斷罪：投げる（aim）→ 鎖が飛ぶ（fly）→ 捕らえて引き絞る（bound）→ 鎖に引かれて背後へ（dash）→ 打つ（strike）。
   * 大斷罪は 1 人目を打った後、次の段（stage）で 2 人目へ。最後の段で背刺を取れれば背刺（致命の特殊）
   */
  function judge(f, a, A, dt) {
    const i = a.stage, n = A.casts.length;
    if (i >= n) { if (a.t >= a.dur) end(f); return; }
    const last = i === n - 1;
    let t = a.cur;
    if (a.sub === 'aim') {
      // 2 人目：まだ打っていない近くの敵。いなければ同じ敵へもう一度。誰もいなければ、ここで終わる
      if (!t || !foe(f, t)) {
        t = a.cur = nextFoe(f, a.reach, a.done) || a.done.find((o) => foe(f, o) && Math.hypot(o.x - f.x, o.z - f.z) <= a.reach) || null;
        if (!t) { end(f); return; }
        f._focus = t;
      }
      f.yaw = yawTo(t.x - f.x, t.z - f.z);
      if (a.t < A.casts[i]) return;
      const p = fistAt(f);
      a.chain = { ...p, t: 0 };
      a.sub = 'fly';
      emit('holyArt', { fighter: f, art: a.art, phase: 'throw', n: i, x: p.x, y: p.y, z: p.z, target: t, speed: A.speed });
      return;
    }
    if (!t || !foe(f, t)) {
      // 相手が倒れた・消えた：次の段へ（最後なら終わる）
      if (a.chain) emit('holyArt', { fighter: f, art: a.art, phase: 'lost', n: i, x: a.chain.x, y: a.chain.y, z: a.chain.z });
      a.chain = null;
      if (last) { end(f); return; }
      a.stage++; a.sub = 'aim'; a.cur = null;
      return;
    }
    if (a.sub === 'fly') {
      const b = a.chain;
      b.t += dt;
      const gx = t.x, gy = c.yOf(t) + 1.2, gz = t.z;
      const dx = gx - b.x, dy = gy - b.y, dz = gz - b.z, d = Math.hypot(dx, dy, dz), stepL = A.speed * dt, R = c.hitRadius(t) * 0.6;
      if (d > stepL + R && b.t < 0.5) { b.x += (dx / d) * stepL; b.y += (dy / d) * stepL; b.z += (dz / d) * stepL; return; }
      const res = d <= stepL + R ? holyHit(f, t, weaponDmg(f) * (A.chainDmg ?? 0.15), A.chainBuildup, f.x, f.z, 'l') : null;
      if (!res || res.just) {
        // 避けられた・ジャストガードで弾かれた：鎖は光になって散り、技も終わる
        emit('holyArt', { fighter: f, art: a.art, phase: 'lost', n: i, x: b.x, y: b.y, z: b.z });
        end(f);
        return;
      }
      // 捕らえた：打つまで足が止まる。背中の向きは捕らえた時の向き（回り込む所が逃げていかない）
      c.pin(t, f, Math.max(0.3, A.smites[i] - a.t + 0.25));
      a.backYaw = t.yaw;
      a.sub = 'bound';
      emit('holyArt', { fighter: f, art: a.art, phase: 'bind', n: i, x: gx, y: gy, z: gz, target: t, guarded: !!res.guarded });
      return;
    }
    const [d0, d1] = A.dashes[i];
    if (a.sub === 'bound') {
      f.yaw = yawTo(t.x - f.x, t.z - f.z);
      if (a.t < d0) return;
      a.sub = 'dash';
      a.th0 = Math.atan2(f.z - t.z, f.x - t.x);
      a.r0 = Math.hypot(f.x - t.x, f.z - t.z);
      emit('holyArt', { fighter: f, art: a.art, phase: 'dash', n: i, x: f.x, y: c.yOf(f), z: f.z, target: t });
    }
    if (a.sub === 'dash') {
      // 鎖に引かれるように、まず相手へまっすぐ寄り（道のりの 55% で近くまで）、寄りながら相手のまわりを回って背中の behind m 後ろへ（回る間は swing m 外へふくらむ）。
      // 前は寄るのと回るのを同じ割合で進めたので、10 m 先の相手だと半径 5 m ほどの大きな弧になり、横へ大きく回っていた（2026-12-31。訓練場で撮って直した）
      a.moving = true;
      const u = Math.min(1, (a.t - d0) / Math.max(0.05, d1 - d0)), sm = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v));
      const er = sm(u / 0.55), et = sm((u - 0.25) / 0.75);
      const [bx, bz] = fwd(a.backYaw), r1 = c.hitRadius(t) + A.behind;
      const th1 = Math.atan2(-bz, -bx);   // 相手から見た背中の向き
      let dth = th1 - a.th0;
      dth = Math.atan2(Math.sin(dth), Math.cos(dth));   // 近い回り方
      const th = a.th0 + dth * et, r = a.r0 + (r1 - a.r0) * er + (A.swing ?? 0) * Math.sin(Math.PI * et);
      const px = t.x + Math.cos(th) * r, pz = t.z + Math.sin(th) * r;
      const mx = px - f.x, mz = pz - f.z;
      if (Math.hypot(mx, mz) > 0.01) { f.yaw = yawTo(mx, mz); c.shove(f, mx, mz); }
      if (u < 1) return;
      a.moving = false;
      f.yaw = yawTo(t.x - f.x, t.z - f.z);
      a.sub = 'strike';
      a.chain = null;
      emit('holyArt', { fighter: f, art: a.art, phase: 'arrive', n: i, x: f.x, y: c.yOf(f), z: f.z, target: t });
      // 最後の 1 人：背後から入れられれば背刺（致命の特殊）
      if (last) {
        const type = c.critical.check(f, t);
        if (type) {
          f.action = null; f.lift = 0;
          c.critical.start(f, t, type);
          c.critGuard(f); c.critGuard(t);
          emit('holyArt', { fighter: f, art: a.art, phase: 'stab', x: f.x, y: c.yOf(f), z: f.z, target: t });
          return;
        }
      }
      return;
    }
    if (a.sub === 'strike') {
      const at = A.smites[i];
      if (a.t < at) { f.yaw = yawTo(t.x - f.x, t.z - f.z); return; }
      // 後頭部へ振り下ろす：背中側からは深く（楯では受けられない向き）
      if (Math.hypot(t.x - f.x, t.z - f.z) <= c.hitRadius(t) + A.smiteReach && Math.abs(c.yOf(t) - c.yOf(f)) <= 2) {
        const behind = Math.abs(wrap(yawTo(f.x - t.x, f.z - t.z) - t.yaw)) > 90;
        const res = holyHit(f, t, weaponDmg(f) * (behind ? A.back : A.dmg), A.buildup, f.x, f.z, 'h');
        if (res && !res.just && t.alive) { a.hits++; if (!res.steady && !res.guarded) c.knock(t, f.x, f.z, A.push, A.stun, 0.4); }
        emit('holyArt', { fighter: f, art: a.art, phase: 'smite', n: i, x: t.x, y: c.yOf(t), z: t.z, target: t, hit: !!res, behind });
      } else emit('holyArt', { fighter: f, art: a.art, phase: 'smite', n: i, x: f.x, y: c.yOf(f), z: f.z, hit: false });
      a.done.push(t);
      a.stage++;
      a.sub = 'aim';
      a.cur = null;
    }
  }

  return {
    start, update, reflects, parry, burns, step, twisterAt,
    /** 今立っている炎の壁・竜巻（試験・見た目の確かめ用） */
    lines: () => lines,
    twisters: () => twisters,
    /** ボタンを押した（技の間。天水鏡を保っている間に押すと、弾けさせる）。押しを受けたら true */
    input(f, a, io) {
      if (a.art === 'sphere' && a.phase === 'hold' && (io.n || io.h || io.s || io.sp)) { a.release = true; return true; }
      return true;   // 技の間は、ほかのボタンを受けない
    },
    /** 技の間の移動スティック（毎フレーム。凌雲は宙をスティックの向きへ飛ぶ）。view：見ている向き（度） */
    steer(f, a, io) {
      if (a.art !== 'glide') return;
      a.mx = io.mx || 0; a.my = io.my || 0; a.view = io.view ?? null;
    },
    /** 毎フレーム：雷獄の籠を進める。技が途切れた（ひるんだ・倒れた）ら、沈んだ体・浮いた体・稲妻の姿・投げた剣を戻す */
    tick(f, dt = 0) {
      if (f._prison) prisonTick(f, dt);
      if (f.action?.kind === 'art') return;
      if (f.submerged) { f.submerged = false; f.lift = 0; }
      if (f._artLift) { f._artLift = false; f.lift = 0; }
      if (f._artBolt) { f._artBolt = false; f.boltForm = false; }
      if (f.bladeOut) f.bladeOut = 0;
      if (f.windForm) f.windForm = false;
      if (f.aloft) f.aloft = false;
    },
  };
}
