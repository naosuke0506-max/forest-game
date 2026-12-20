// クリーチャーの考え（2026-12-04。計算だけ。PlayCanvas に依存しない）
//   うろつく（住みかのまわり）→ 気づく（目＝game/senses.js の canSee・耳＝hear。見える距離と耳の良さは data.js の CREATURES）→
//   追う → 届けば攻める（game/combat.js の creatureAttack・creatureChant）→ 見失うと最後に分かった所へ → 諦めて住みかへ帰る
//   狙うのは英雄だけ（クリーチャー同士は争わない）。攻められたら、攻めた英雄に気づく（alert）
//   3 種の違い（利用者の指示「見た目だけが違うことは無しにする」。動きは Claude の案）：
//     耕屍：ふだんは畑を耕している（畑に出た耕屍。立ち止まると耕す動き）。見つけるとノロノロ（走れない）寄って、
//       一撃目 → 二撃目、楯を構えた相手には強攻撃（楯で受けるとスタミナを大きく削られる）。エネルギーが溜まっていれば、
//       少し離れた所から拘束攻撃で踏み込む。無防備な相手が正面にいれば、致命攻撃（2026-12-05。利用者の指示「共通」の 2 回目）
//     誦屍：近寄らず、相手から keep の間合いを保って讀經（まわりの仲間が狂信になる）。近づかれると本で 3 回打って押し返し、下がる。
//       氣力で屍を呼び（召喚）、氣力が満ちて相手が前の間合いにいれば呪詛（2026-12-05。利用者の指示で誦屍に氣力 2 つ）
//     呼ばれた屍（耕屍・斧屍。c.master＝主の誦屍の番号）：主のまわりを付いて歩き（遅れると速く歩く）、主から leash m の内の英雄を狙う
//     叢鬼（2026-12-06）：地中に潜んで待ち、英雄が近くを通ると飛び出す。拳 → ツル、離れていればツルを叩きつけ、氣力があれば抱擁。しばらく誰も追わなければ、また潜る
//     鎖童：小さく静かに寄り（ただし鎖の音は遠くまで聞こえる）、from の間合いから跳びかかって、鎖の重りを振り回す（まわり全部に当たる）
//     黑叉（2026-12-14）：群れ（c.pack）で歩き回る。先頭が村のまわりを歩き、ほかは後ろに V の字に並んで付いていく。1 体が見つける・斬られると
//       群れ全部が同じ相手を追い、攻めるのは一度に pack.attackers 体まで（攻める番）。番を待つ者は相手を囲んで待ち、背を向けた相手には割り込む。
//       届けば三段の連擊か強擊（二段目へ続けることもある）、近くで楯を構えた相手には押出、少し離れていれば突貫（下の「群れ」）
//   考えるのは 1 秒に CREATURE_RULES.mindHz 回。英雄の誰からも doze m より遠いと、考えるのを間引き、立ち止まる
import { CREATURES, CREATURE_RULES as R, COMBAT } from './data.js';
import { moveFighter } from './movement.js';
import { fromRect } from './creatures.js';

const DEG = Math.PI / 180;
const wrap = (a) => ((a + 540) % 360) - 180;
const yawTo = (f, x, z) => Math.atan2(-(x - f.x), -(z - f.z)) / DEG;
const TURN = 200;          // 向きを変える速さ（度/秒）
const TRACK = 1.5;         // 見失ってからも、この秒の間は居場所が分かる
const LOOK = 3;            // 最後に分かった所に着いてから、見回す秒
const SCRIPTED = new Set(['critted', 'dragged', 'downed', 'getup', 'ride']);   // 試合の計算が体を動かしている間は、動かさない（ride：鎖童が肩に乗っている）
/** 技が当たるまでに踏み込む m（耕屍の連擊の steps のうち、当たる時刻より前の分。前に人がいれば手前で止まるので 8 割） */
/** 連擊を全部の段までつないだ長さ（秒。段は move.next でつながる。最後の段は time、ほかは link で次へ移る） */
function comboTime(M) {
  let t = 0, k = 'c1', n = 0;
  while (k && M[k] && n++ < 8) { t += M[k].next ? (M[k].link ?? M[k].time) : M[k].time; k = M[k].next; }
  return t;
}
const stepIn = (M) => (M.steps || []).reduce((sum, [t0, , dist]) => sum + (t0 < M.windup ? dist * 0.8 : 0), 0);

/**
 * @param {object} o
 * @param {object} o.match 試合（fighters＝狙う英雄・creatures）
 * @param {object} o.combat 戦いの計算（creatureAttack・creatureChant）
 * @param {object} [o.senses] 目と耳（game/senses.js）
 * @param {object} o.world 動く所（game/movement.js の world と同じ：obstacles・groundAt・heightAt・water・areaRadius・cave）
 * @param {{next: () => number}} o.rng
 * @param {object} [o.doors] 家の扉（world/doors.js）。追っている間に扉の前で詰まったら開ける
 */
export function createCreatureMinds({ match, combat, senses = null, world, rng, doors = null }) {
  const between = (a, b) => a + rng.next() * (b - a);
  let now = 0;               // この考えの時計（秒）
  const packs = new Map();   // 群れの番号 → 群れの覚え（packState）

  function mindOf(c) {
    // _ で始まる物は、この iPad だけの覚え（マルチの子へ送らない）。出直すと消える（game/creatures.js の wake）
    return (c._mind ||= {
      think: rng.next() / R.mindHz, target: null, seen: false, trackT: 0, last: null, give: 0, lookT: 0,
      goal: null, pause: between(0.5, 3), cool: between(0.4, 1.2), chantCool: between(1.5, 4),
      stuckT: 0, sx: c.x, sz: c.z, side: 0, sideT: 0, far: false, input: { forward: 0, strafe: 0, run: false, yaw: c.yaw },
    });
  }

  /** 呼ばれた屍の主（誦屍）。主がいなければ null */
  function masterOf(c) {
    if (c.master == null) return null;
    for (const b of match.bodies) if (b.id === c.master) return b.alive ? b : null;
    return null;
  }

  // ---- 群れ（黑叉。2026-12-14。Claude の案。数は data.js の CREATURES の pack） ----
  //   先頭（群れの中で packRank がいちばん小さい、生きている者）が歩き回り、ほかは先頭の後ろに V の字に並んで付いて歩く。
  //   1 体が英雄を見つける・斬られると、call m の内の仲間も同じ相手を追う（packCall）。攻めるのは相手 1 人につき attackers 体まで（攻める番。referee）。
  //   番を待つ者は相手のまわり ring m に散って囲み、相手の方を向いて待つ（packWait）。背を向けた相手には、背中側の者が番を待たずに割り込む（flank）
  /**
   * 群れの覚え：turns＝攻める番の終わる時刻（体 → 秒）・rest＝攻め終えた者が、また番をもらえる時刻・slots＝待つ者の囲む向き（度）・
   * trail＝先頭の足跡（歩き回る先頭が 1.5 m 進むごとに 1 つ。新しい 40 個まで。遅れた仲間がたどる＝trailStep）
   * since＝番を待ち始めた時刻（長く待った者ほど、先に番をもらう）
   */
  function packState(c) {
    let P = packs.get(c.pack);
    if (!P) packs.set(c.pack, P = { turns: new Map(), rest: new Map(), slots: new Map(), since: new Map(), trail: [], seen: now });
    return P;
  }
  /**
   * 遅れた仲間の行き先：先頭の足跡のうち、自分にいちばん近い足跡（離れていればそこへ・そばならその 1 つ先）。
   * 先頭が通れた道なので、家や柵の向こうで詰まった者も回り込める。いちばん新しい足跡のそばなら null（隊列の所へまっすぐ）
   */
  function trailStep(c, trail) {
    let bi = -1, bd = Infinity;
    for (let i = 0; i < trail.length; i++) { const d = Math.hypot(trail[i].x - c.x, trail[i].z - c.z); if (d < bd) { bd = d; bi = i; } }
    if (bi < 0 || (bi === trail.length - 1 && bd < 3)) return null;
    return bd > 3 ? trail[bi] : trail[bi + 1];
  }
  /** 生きている群れの仲間（自分も入れる。順 packRank の小さい順） */
  const matesOf = (c) => match.creatures.filter((x) => x.alive && x.pack === c.pack).sort((a, b) => a.packRank - b.packRank);
  /** 群れの全員に、同じ相手を追わせる（call m の内で、まだ誰も追っていない者だけ） */
  function packCall(c, t) {
    const K = CREATURES[c.creature]?.pack;
    if (!K || !t || !t.alive || !prey(c, t)) return;
    for (const x of matesOf(c)) {
      if (x === c || (x.mood === 'chase' && mindOf(x).target?.alive)) continue;
      if (Math.hypot(x.x - c.x, x.z - c.z) <= K.call) alertOne(x, t);
    }
  }
  /**
   * 群れごと・毎フレーム：攻める番を配る。番を持つ者が技を出し終えた（struck で、もう技の動きをしていない）・turn 秒たった・追うのをやめたら番を返す。
   * 空いた番は、待つ者のうち、相手の背中側にいて近い者から渡す。待つ者の囲む向きも決める（今いる向きの順のまま、相手のまわりに均して散らす）
   */
  function referee(P, mates, K) {
    for (const [x, until] of P.turns) {
      const xm = mindOf(x);
      const done = xm.struck && !x.action;
      if (!x.alive || x.mood !== 'chase' || (until <= now && !x.action) || done) {   // 時間切れでも、出している技は終えてから返す
        P.turns.delete(x);
        if (done || until <= now) P.rest.set(x, now + K.rest);
        xm.struck = false;
      }
    }
    P.slots.clear();
    const byTarget = new Map();
    for (const x of mates) if (x.mood === 'chase' && x.prey) (byTarget.get(x.prey) || byTarget.set(x.prey, []).get(x.prey)).push(x); else P.since.delete(x);
    for (const [t, L] of byTarget) {
      const holding = L.filter((x) => P.turns.has(x));
      const behind = (x) => {   // 相手の背中側にいるほど 1（正面は 0）
        const a = Math.abs(wrap(yawTo(t, x.x, x.z) - t.yaw));
        return a / 180;
      };
      let free = K.attackers - holding.length;
      const waiting = L.filter((x) => !P.turns.has(x));
      for (const x of holding) P.since.delete(x);
      for (const x of waiting) if (!P.since.has(x)) P.since.set(x, now);
      if (free > 0) {
        // 背中側・近い者ほど先に。長く待った者も先に（1 秒で 0.6。相手の正面で待つ者が、いつまでも番をもらえないことの無いように。2026-12-14）
        const pick = waiting.filter((x) => (P.rest.get(x) ?? -1) <= now)
          .map((x) => ({ x, score: behind(x) * 3 - Math.hypot(x.x - t.x, x.z - t.z) / 4 + (now - P.since.get(x)) * 0.6 }))
          .sort((a, b) => b.score - a.score);
        for (const { x } of pick) {
          if (free <= 0) break;
          P.turns.set(x, now + K.turn);
          free--;
        }
      }
      // 囲む向き：待つ者を、相手から見た今の向きの順に並べ、真ん中の向きのまわりに均して散らす（隣とは spread 度）
      const W = L.filter((x) => !P.turns.has(x)).map((x) => ({ x, a: yawTo(t, x.x, x.z) })).sort((p, q) => wrap(p.a - q.a));
      if (!W.length) continue;
      let sx = 0, sz = 0;
      for (const w of W) { sx += Math.sin(w.a * DEG); sz += Math.cos(w.a * DEG); }
      const mid = Math.atan2(sx, sz) / DEG, spread = Math.min(60, 300 / W.length);
      W.sort((p, q) => wrap(p.a - mid) - wrap(q.a - mid));
      W.forEach((w, i) => P.slots.set(w.x, mid + (i - (W.length - 1) / 2) * spread));
    }
  }
  /**
   * 攻めてよいか：番を持っている・相手が無防備（致命攻撃の好機）・相手がすぐそばでこちらを向いている（身を守る）・
   * 相手が背を向けていて、背中側の flank 度の中の近くにいる（割り込む）。
   * 番の外の 3 つは、同じ相手を攻めている仲間が attackers + 1 体より少ない時だけで、番をもらう（数に入る）。
   * 2026-12-14：本物の森で、押されて寄った待つ者がみな「身を守る」で攻め、4 体が一度に技を出していた
   */
  function packTurn(c, t, d, K) {
    const P = packState(c);
    if (P.turns.has(c)) return true;
    let busy = 0;
    for (const x of P.turns.keys()) if (x !== c && x.prey === t) busy++;
    if (busy >= K.attackers + 1) return false;   // もう満ちている：囲んで待つ（すぐそばなら輪まで下がる）
    if ((P.rest.get(c) ?? -1) > now) return false;   // 攻め終えて休む間（rest 秒）は、番の外からも攻めない（輪まで下がって、ほかの者に譲る）
    const toMe = Math.abs(wrap(yawTo(t, c.x, c.z) - t.yaw));   // 相手の正面から、自分の向きまで（度）
    const grab = (t.helpless > 0 && d < 2.8) || (d < 2.2 && toMe < 50) || (toMe > 180 - K.flank && d < K.ring + 1.5);
    if (grab) P.turns.set(c, now + K.turn * 0.6);
    return grab;
  }
  /**
   * 番を待つ：相手のまわり ring m の、自分の囲む向き（referee の slots）へ、相手の方を向いたまま歩いて待つ。
   * 遠ければ、ふつうに追って寄る（null）。返り値：false（入力は入れた）か null
   */
  function packWait(c, m, T, t, d, K) {
    if (d > K.ring + 4) return null;
    const P = packState(c);
    const a = (P.slots.get(c) ?? yawTo(t, c.x, c.z)) * DEG;
    const gx = t.x - Math.sin(a) * K.ring, gz = t.z - Math.cos(a) * K.ring;   // 相手から見て向き a の、ring m 先（yawTo と同じ向きの決め方）
    const dx = gx - c.x, dz = gz - c.z, dg = Math.hypot(dx, dz);
    m.input.yaw = yawTo(c, t.x, t.z);
    if (dg < 0.5) { m.waitPace = 0; return false; }
    // 相手の方を向いたまま、前・横・後ろへ歩いて所へ着く（体の向きは m.input.yaw へ回るので、その向きで分ける）
    const r = m.input.yaw * DEG, fx = -Math.sin(r), fz = -Math.cos(r), rx = Math.cos(r), rz = -Math.sin(r);
    m.input.forward = (dx * fx + dz * fz) / dg;
    m.input.strafe = (dx * rx + dz * rz) / dg;
    m.waitPace = dg > 3 ? T.run : 0.9;
    return false;
  }
  /**
   * 群れで歩き回る（追っていない間）。先頭：出た所から roam m の内の、今いる所から 12 m より遠い所へゆっくり歩き、着いたら少し立ち止まる
   * （隊列から 5 m より遅れた仲間がいれば、さらにゆっくり）。ほか：先頭の後ろに V の字に並ぶ（何番目かで左右と列が決まる）。返り値：歩く速さの倍率
   */
  function packWander(c, m, T, dt) {
    const K = T.pack, mates = matesOf(c), lead = mates[0];
    const slotOf = (x, i) => {
      if (i === 0) return null;
      const side = i % 2 ? 1 : -1, row = Math.ceil(i / 2), a = lead.yaw * DEG;
      const back = K.gap * row, right = side * K.gap * row * 0.9;
      return { x: lead.x + Math.sin(a) * back + Math.cos(a) * right, z: lead.z + Math.cos(a) * back - Math.sin(a) * right };
    };
    if (c === lead) {
      const P = packState(c), tail = P.trail[P.trail.length - 1];   // 足跡を残す
      if (!tail || Math.hypot(tail.x - c.x, tail.z - c.z) > 1.5) { P.trail.push({ x: c.x, z: c.z }); if (P.trail.length > 40) P.trail.shift(); }
      const lag = mates.some((x, i) => { const g = slotOf(x, i); return g && Math.hypot(g.x - x.x, g.z - x.z) > 5; });
      if (m.pause > 0) { m.pause -= dt; return 0; }
      if (!m.goal) {
        const H = c.home || { x: c.x, z: c.z };
        for (let k = 0; k < 8 && !m.goal; k++) {
          const a = rng.next() * Math.PI * 2, r = between(12, K.roam);
          const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
          if (Math.hypot(x - H.x, z - H.z) > K.roam || Math.hypot(x, z) > (world.areaRadius ?? Infinity) - 6) continue;
          if (world.water) { const w = world.water(x, z); if (w && w.depth > 0.3) continue; }
          m.goal = { x, z };
        }
        if (!m.goal) m.goal = { x: H.x, z: H.z };
      }
      if (Math.hypot(m.goal.x - c.x, m.goal.z - c.z) < 1.2) { m.goal = null; m.pause = between(3, 8); return 0; }
      steer(c, m, m.goal.x, m.goal.z);
      return lag ? 0.3 : 0.5;
    }
    const g = slotOf(c, mates.indexOf(c));
    const dg = Math.hypot(g.x - c.x, g.z - c.z);
    if (dg < 0.6) { m.input.yaw = lead.yaw; return 0; }   // 着いた：先頭と同じ向きで
    const way = dg > 6 ? trailStep(c, packState(c).trail) : null;   // ずっと遅れた（家などの向こうで詰まった）：先頭の足跡をたどる
    steer(c, m, way ? way.x : g.x, way ? way.z : g.z);
    return dg > 8 ? T.run : Math.min(1, Math.max(0.45, dg / 3));   // 遅れるほど速く（ずっと遅れたら走る）
  }

  /**
   * 狙う相手か：英雄（クリーチャーになった英雄は仲間）。訓練場（2026-12-12。match.training）では、魔物を操作している自分も狙う（自分が呼んだ屍は除く）
   */
  const prey = (c, h) => !h.creature || (!!match.training && h.isPlayer && c.master !== h.id);

  /** 目と耳 */
  function perceive(c, m, T, master = null) {
    let best = null, bd = Infinity, near = Infinity;
    const leash = master ? CREATURES[master.creature].summon.leash : Infinity;
    for (const h of match.fighters) {
      if (!h.alive || !prey(c, h)) continue;   // クリーチャーになった英雄（教練の耕屍・③ の 1 號藥）は、仲間として狙わない
      const d = Math.hypot(h.x - c.x, h.z - c.z);
      near = Math.min(near, d);
      if (h.hidden || d > T.sight || d >= bd) continue;
      if (master && Math.hypot(h.x - master.x, h.z - master.z) > leash) continue;   // 呼ばれた屍：主から遠い英雄は狙わない
      if (senses ? senses.canSee(c, h) : true) { bd = d; best = h; }
    }
    m.far = near > R.doze;
    // 追っている相手が見えているうちは、ほかの英雄の方がずっと近くない限り、乗り換えない
    if (best && m.target && m.target !== best && m.seen && m.target.alive && !m.target.hidden
      && Math.hypot(m.target.x - c.x, m.target.z - c.z) < bd + 3 && senses?.canSee(c, m.target)) best = m.target;
    if (best) {
      m.target = best; m.seen = true; m.trackT = TRACK; m.give = T.give;
      m.last = { x: best.x, z: best.z };
      c.mood = 'chase';
      return;
    }
    m.seen = false;
    if (!senses || master) return;   // 呼ばれた屍は、音の方へは行かない（主に付いていく）
    for (const n of senses.hear(c, match.fighters)) {
      if (n.f.creature || !n.f.alive) continue;
      // 聞こえた：その所へ行く（追っている相手を見失った後なら、新しい音の方へ）
      if (c.mood === 'chase' && m.trackT > 0) break;
      m.last = { x: n.x, z: n.z };
      m.give = Math.max(m.give, T.give * 0.6);
      m.lookT = 0;
      if (c.mood !== 'chase') c.mood = 'search';
      break;
    }
  }

  /** 考える（1 秒に mindHz 回） */
  function decide(c, m, T, dt) {
    const master = masterOf(c);
    perceive(c, m, T, master);
    if (master) m.far = false;   // 呼ばれた屍は、いつも考える（主のそばにいる）
    const t = m.target;
    if (t && (!t.alive || t.hidden)) { m.target = null; m.seen = false; m.trackT = 0; }   // 倒れた・隠れた：最後に分かった所を探して諦める
    if (c.mood === 'chase' && !m.seen) {
      if (m.target && m.trackT > 0) m.last = { x: m.target.x, z: m.target.z };   // 見失ってすぐは、まだ居場所が分かる
      else { c.mood = 'search'; m.lookT = 0; }
    }
    if (c.mood === 'search') {
      m.give -= dt;
      if (m.give <= 0 || !m.last) { c.mood = 'return'; m.target = null; }
    }
    if (c.mood === 'return' && c.home && Math.hypot(c.home.x - c.x, c.home.z - c.z) < 2) { c.mood = 'idle'; m.goal = null; m.pause = between(1, 4); }
    // 呼ばれた屍：諦めたら主のところへ。追っている相手が主から離れすぎたら諦める
    if (master) {
      const S = CREATURES[master.creature].summon;
      if (c.mood === 'chase' && m.target && Math.hypot(m.target.x - master.x, m.target.z - master.z) > S.leash + 4) { m.target = null; m.seen = false; c.mood = 'follow'; }
      if (c.mood === 'return' || c.mood === 'idle') c.mood = 'follow';
    }
    // 群れ（黑叉）：見つけた相手を仲間にも知らせる。聞こえた音は先頭へ渡し（先頭が探しに行き、ほかは付いていく）、ほかの者は帰らずに先頭に付く
    if (c.pack != null) {
      if (c.mood === 'chase' && m.target && m.seen) packCall(c, m.target);
      const lead = matesOf(c)[0];
      if (lead && lead !== c && (c.mood === 'search' || c.mood === 'return')) {
        if (c.mood === 'search' && m.last && (lead.mood === 'idle' || lead.mood === 'return')) {
          const lm = mindOf(lead);
          lm.last = { ...m.last }; lm.give = Math.max(lm.give, m.give); lm.lookT = 0; lead.mood = 'search';
        }
        c.mood = 'idle'; m.target = null;
      }
    }
    c.prey = c.mood === 'chase' ? m.target : null;
  }

  /** 行きたい所へ向いて進む入力（詰まったら横へ） */
  function steer(c, m, x, z, forward = 1) {
    let want = yawTo(c, x, z);
    if (m.sideT > 0) want += m.side * 70;   // 詰まった：斜め横へ逃げる
    m.input.yaw = want;
    m.input.forward = forward;
    m.input.strafe = 0;
  }

  /**
   * 斧屍の投斧の狙い（2026-12-11）：相手の胸へ届く上下の向き（低い方の弧）を c.pitch に入れる（game/combat.js の throwAxe が up 度を足して投げる）。
   * 届かなければ false
   */
  function aimThrow(c, t, d) {
    const A = T_AXE(c);
    if (!A) return false;
    const v = A.speed, g = COMBAT.gravity, dy = ((t.y ?? 0) + 1.2) - ((c.y ?? 0) + 1.6), h = Math.max(0.5, d - 0.6);
    const disc = v ** 4 - g * (g * h * h + 2 * dy * v * v);
    if (disc < 0) return false;
    c.pitch = Math.atan((v * v - Math.sqrt(disc)) / (g * h)) / DEG - A.up;
    return true;
  }
  const T_AXE = (c) => CREATURES[c.creature]?.axe || null;

  /** 攻める・讀經する（種類ごと）。返り値：その場に止まるか */
  function fight(c, m, T, t, d, facing) {
    const A = T.attack;
    if (c.creature === 'preacher') {
      const AI = T.ai, M = T.moves, en = c.energy || 0;
      if (m.cool <= 0 && facing < 30 && t.helpless > 0 && d < 2.6 && combat.tryCritical(c)) { m.cool = AI.cool; return true; }
      // 呪詛：氣力が満ちていて、相手が前の間合いにいる
      const [c0, c1] = AI.curseFrom;
      if (m.cool <= 0 && m.seen && en >= M.curse.energy - 1e-6 && d >= c0 && d <= c1 && facing < 15) {
        if (combat.creatureMove(c, 'curse')) { m.cool = AI.cool + M.curse.time; return true; }
      }
      if (d < M.c1.reach + 0.3) {   // 近づかれた：本で 3 回打って押し返す（もうすぐ打てるなら、下がらずに構える）
        if (m.cool <= 0 && facing < 40) { if (combat.creatureMove(c, 'c1')) { m.combo = true; m.cool = AI.cool + M.c1.time + M.c2.time + M.c3.time; } return true; }
        if (m.cool < 0.8) return true;
      }
      // 召喚（近づかれていない時）：付いてくる屍がいない（氣力 1 つ）か、氣力が満ちていて相手が遠い
      const followers = match.creatures.filter((x) => x.alive && x.master === c.id).length;
      if (m.cool <= 0 && m.seen && d >= M.c1.reach + 0.3 && d < AI.summonAt && followers < T.summon.max && en >= M.summon.energy - 1e-6 && (followers === 0 || (en >= M.curse.energy - 1e-6 && d > c1))) {
        if (combat.creatureMove(c, 'summon')) { m.cool = AI.cool + M.summon.time; return true; }
      }
      if (d < T.keep[0]) { m.input.yaw = yawTo(c, t.x, t.z); m.input.forward = -0.8; return false; }   // 下がる（相手の方を向いたまま、後ろへ）
      if (d > T.keep[1] || !m.seen) return null;   // 遠い・見えない：寄る
      if (m.chantCool <= 0 && combat.creatureChant(c, T.chant)) m.chantCool = T.chant.cool + T.chant.time;   // 間合いにいる：讀經
      return true;
    }
    // 籠屍（2026-12-07。Claude の案）：氣力が 2 本あり、少し離れていれば跳躍（相手の上へ落ちる）。近くで氣力があれば押し潰し。
    //   中ほどの間合いでは体当たり（rollOdds の割合で、転んだ後に轢く）。届けば連擊（3 段）
    if (c.creature === 'cage') {
      const AI = T.ai, M = T.moves, en = c.energy || 0;
      if (m.cool <= 0 && m.seen && facing < 15 && !(t.helpless > 0)) {
        const [l0, l1] = AI.leapFrom, [k0, k1] = AI.crushFrom, [h0, h1] = AI.tackleFrom;
        if (en >= M.leap.energy - 1e-6 && d >= l0 && d <= l1) {
          if (combat.creatureMove(c, 'leap', d)) { m.cool = AI.cool + M.leap.time; return true; }
        }
        if (en >= M.crush.energy - 1e-6 && d >= k0 && d <= k1 && !t.huggedBy && !t.riddenBy && rng.next() < AI.crushOdds) {
          if (combat.creatureMove(c, 'crush', Math.max(0, d - M.crush.pull))) { m.cool = AI.cool + M.crush.time; return true; }
        }
        if (d >= h0 && d <= h1 && rng.next() < (t.guarding ? AI.guardOdds : AI.heavyOdds)) {
          if (combat.creatureMove(c, 'heavy', Math.max(0, d - M.heavy.pull))) {
            const roll = rng.next() < AI.rollOdds;
            m.combo = roll;   // 轢くなら、体当たりが当たった後に次の段（heavy2）を押す（step の連擊のつなぎ）
            m.cool = AI.cool + M.heavy.time + (roll ? M.heavy2.time - (M.heavy.time - M.heavy.link) : M.rise.time);
            return true;
          }
        }
      }
      if (d <= M.c1.reach * 0.9) {
        if (m.cool <= 0 && facing < 25 && combat.creatureMove(c, 'c1')) { m.combo = true; m.cool = AI.cool + comboTime(M); }
        return true;
      }
      return null;
    }
    // 斧屍（2026-12-11。Claude の案）：手斧を持っていれば、離れて見えている相手（throwFrom）へ throwOdds の割合で投げる。
    //   氣力があり cleaveFrom の間合いで前にいれば叩斬（2026-12-12 に跳斬から替えた。近い間合いで薙ぎ払う）。手斧を投げた後は拾いに行く（近い相手は素手で殴る）。届けば連擊
    if (c.creature === 'hatchet') {
      const AI = T.ai, M = T.moves;
      if (m.cool <= 0 && facing < 30 && t.helpless > 0 && combat.tryCritical(c)) { m.cool = AI.cool; return true; }
      if (c.axeOut) {
        const axe = combat.projectiles.find((p) => p.owner === c && p.kind === 'axe' && p.stuck);
        if (axe && d > M.c1.reach + 0.4) { steer(c, m, axe.x, axe.z); return false; }   // 拾いに行く（相手がすぐそばなら、先に殴る）
      } else if (m.cool <= 0 && m.seen) {
        const [c0, c1] = AI.cleaveFrom, [t0, t1] = AI.throwFrom;
        if ((c.energy || 0) >= M.cleave.energy - 1e-6 && d >= c0 && d <= c1 && facing < 15 && !(t.helpless > 0)) {
          if (combat.creatureMove(c, 'cleave')) { m.cool = AI.cool + M.cleave.time; return true; }
        }
        if (d >= t0 && d <= t1 && facing < 10 && m.throwRoll !== false) {
          if (m.throwRoll == null) m.throwRoll = rng.next() < AI.throwOdds;   // 投げるかは、間合いに入るたびに 1 度決める
          if (m.throwRoll && aimThrow(c, t, d) && combat.creatureMove(c, 'heavy')) { m.cool = AI.cool + M.heavy.time; m.throwRoll = null; return true; }
        } else if (d < t0 || d > t1) m.throwRoll = null;
      }
    }
    // 黑叉（2026-12-14。Claude の案）：無防備な相手には致命攻撃。氣力が 2 本あり、chargeFrom の間合いで前にいれば突貫。
    //   （突貫は間合いに入るたびに chargeOdds で決める）。強擊（三歩踏み込む）の届く所に入るたびに、強擊にするかを 1 度決める（楯を構えていれば guardOdds、いなければ heavyOdds。当たれば heavy2Odds で二段目へ）。
    //   連擊の届く所では、氣力があり pushFrom の近さなら押出（楯を構えた相手には多め）、ほかは三段の連擊
    if (c.creature === 'forkman') {
      const AI = T.ai, M = T.moves, en = c.energy || 0;
      if (m.cool <= 0 && facing < 30 && t.helpless > 0 && combat.tryCritical(c)) { m.cool = AI.cool; m.struck = true; return true; }
      // 突貫は、間合いに入るたびに chargeOdds の割合で 1 度だけ決める（群れの全員が続けて走り込まないように）
      const [a0, a1] = AI.chargeFrom;
      if (d < a0 || d > a1) m.chargeRoll = null;
      else if (m.chargeRoll == null) m.chargeRoll = rng.next() < AI.chargeOdds;
      if (m.chargeRoll && m.cool <= 0 && m.seen && facing < 12 && !(t.helpless > 0) && en >= M.charge.energy - 1e-6) {
        if (combat.creatureMove(c, 'charge')) { m.cool = AI.cool + M.charge.time; m.struck = true; m.chargeRoll = false; return true; }
      }
      const near = M.c1.reach * 0.9 + stepIn(M.c1), far = M.heavy.reach * 0.9 + stepIn(M.heavy);
      if (d > far) { m.heavyRoll = null; return null; }
      if (m.heavyRoll == null) m.heavyRoll = rng.next() < (t.guarding ? AI.guardOdds : AI.heavyOdds);
      const [p0, p1] = AI.pushFrom;
      const push = en >= M.push.energy - 1e-6 && d >= p0 && d <= p1;
      if (m.cool <= 0 && facing < 25 && (d <= near || m.heavyRoll)) {
        const key = push && rng.next() < (t.guarding ? 0.7 : AI.pushOdds) ? 'push' : m.heavyRoll ? 'heavy' : 'c1';
        if (combat.creatureMove(c, key)) {
          m.combo = key === 'c1' || (key === 'heavy' && rng.next() < AI.heavy2Odds);
          m.cool = AI.cool + (key === 'c1' ? comboTime(M) : key === 'push' ? M.push.time : m.combo ? M.heavy.link + M.heavy2.time : M.heavy.time);
          m.struck = true;
          m.heavyRoll = null;
          return true;
        }
      }
      return d <= near ? true : null;   // 連擊の届く所では、向き合って待つ
    }
    // 紅炬（2026-12-14。Claude の案）：無防備な相手には致命攻撃。氣力が 2 本あり、sweepFrom の間合いで前にいれば燎原、
    //   氣力があり breathFrom の間合いで前にいれば火吹き（どちらも、間合いに入るたびに sweepOdds・breathOdds で 1 度決める）。
    //   届く所では、強擊（heavyOdds／guardOdds。当たれば heavy2Odds で松明を叩きつける）か三段の連擊
    if (c.creature === 'torchman') {
      const AI = T.ai, M = T.moves, en = c.energy || 0;
      if (m.cool <= 0 && facing < 30 && t.helpless > 0 && combat.tryCritical(c)) { m.cool = AI.cool; m.struck = true; return true; }
      const roll = (key, [r0, r1], odds) => {   // 間合いの外へ出たら、次に入った時にまた決める
        if (d < r0 || d > r1) { m[key] = null; return false; }
        if (m[key] == null) m[key] = rng.next() < odds;
        return m[key];
      };
      const fire = (key) => {
        if (!combat.creatureMove(c, key)) return false;
        m.cool = AI.cool + M[key].time; m.struck = true; m.sweepRoll = false; m.breathRoll = false;
        return true;
      };
      if (m.cool <= 0 && m.seen && facing < 14 && !(t.helpless > 0)) {
        if (en >= M.sweep.energy - 1e-6 && roll('sweepRoll', AI.sweepFrom, AI.sweepOdds) && fire('sweep')) return true;
        if (en >= M.breath.energy - 1e-6 && roll('breathRoll', AI.breathFrom, AI.breathOdds) && fire('breath')) return true;
      }
      const near = M.c1.reach * 0.9 + stepIn(M.c1), far = M.heavy.reach * 0.9 + stepIn(M.heavy);
      if (d > far) { m.heavyRoll = null; return null; }
      if (m.heavyRoll == null) m.heavyRoll = rng.next() < (t.guarding ? AI.guardOdds : AI.heavyOdds);
      if (m.cool <= 0 && facing < 25 && (d <= near || m.heavyRoll)) {
        const key = m.heavyRoll ? 'heavy' : 'c1';
        if (combat.creatureMove(c, key)) {
          m.combo = key === 'c1' || rng.next() < AI.heavy2Odds;
          m.cool = AI.cool + (key === 'c1' ? comboTime(M) : m.combo ? M.heavy.link + M.heavy2.time : M.heavy.time);
          m.struck = true;
          m.heavyRoll = null;
          return true;
        }
      }
      return d <= near ? true : null;
    }
    // 處刑人（2026-12-11。Claude の案。2026-12-12 に作り直した）：獲物を見つけて igniteFrom m より近ければ、エンジンをかける（氣力 1）。
    //   エンジンがかかっていて氣力が 2 本あり、spinFrom の間合いで前にいれば轟回（振り回しながら突っ込む）。
    //   蹴りの届く所では、相手が楯を構えていれば guardKick、構えていなければ kickOdds の割合で蹴擊。あとは下の決まり（届けば連擊）
    if (c.creature === 'headsman') {
      const AI = T.ai, M = T.moves, en = c.energy || 0;
      if (m.cool <= 0 && facing < 30 && t.helpless > 0 && combat.tryCritical(c)) { m.cool = AI.cool; return true; }
      if (m.cool <= 0 && m.seen && !(c.engine > 0) && en >= M.engine.energy - 1e-6 && d <= AI.igniteFrom) {
        if (combat.creatureMove(c, 'engine')) { m.cool = M.engine.time; return true; }
      }
      const [s0, s1] = AI.spinFrom;
      if (m.cool <= 0 && m.seen && c.engine > 0 && en >= M.spin.energy - 1e-6 && d >= s0 && d <= s1 && facing < 15 && !(t.helpless > 0)) {
        if (combat.creatureMove(c, 'spin')) { m.cool = AI.cool + M.spin.time; return true; }
      }
      // 蹴るかは、技を出せる時ごとに 1 度決める（蹴らなければ、下の決まりで連擊）
      if (d <= M.heavy.reach + 0.2 && m.cool <= 0 && facing < 20 && !(t.lying > 0) && rng.next() < (t.guarding ? AI.guardKick : AI.kickOdds)) {
        if (combat.creatureMove(c, 'heavy')) { m.cool = AI.cool + M.heavy.time; return true; }
      }
    }
    // 技（moves）を持つもの（耕屍・斧屍・鎖童）：寄って、届けば一撃目（二撃目は step が続ける）か強攻撃。エネルギーがあれば拘束攻撃（耕屍）・縛鎖（鎖童）。
    //   鎖童は少し離れた所から跳躍で跳びかかる（leapFrom）。無防備な相手には致命攻撃。強攻撃・拘束攻撃は、持っているものだけ（斧屍は持たない）
    if (T.moves) {
      const AI = T.ai, M = T.moves;
      if (m.cool <= 0 && facing < 30 && t.helpless > 0 && combat.tryCritical(c)) { m.cool = AI.cool; return true; }
      const gk = M.hook ? 'hook' : M.bind ? 'bind' : M.hug ? 'hug' : null, G = gk && M[gk];   // hug：叢鬼の抱擁（2026-12-06）
      // 氣力を使う技が 2 つある（鎖童の騎頸と縛鎖）：氣力が満ちるたびに、どちらを使うかを決める（rideOdds の割合で騎頸）
      const full = (c.energy || 0) >= 1 - 1e-6;
      if (!full) m.pick = null;
      else if (!m.pick) m.pick = M.ride && G ? (rng.next() < (AI.rideOdds ?? 0.5) ? 'ride' : gk) : M.ride ? 'ride' : gk;
      // 騎頸（鎖童）：追って走っている間に、rideFrom の間合いで前にいれば飛びかかって肩に乗る（ほかの鎖童が乗っている相手には乗らない）
      if (M.ride && AI.rideFrom && m.pick === 'ride') {
        const [r0, r1] = AI.rideFrom, RD = M.ride;
        if (m.cool <= 0 && m.seen && (c.energy || 0) >= RD.energy - 1e-6 && d >= r0 && d <= r1 && facing < 15 && !(t.helpless > 0) && !t.riddenBy) {
          if (combat.creatureMove(c, 'ride', Math.max(0, d - RD.pull))) { m.cool = AI.cool + RD.time; m.pick = null; return true; }
        }
      }
      const gFrom = AI.hookFrom || AI.hugFrom;
      if (G && gFrom && m.pick !== 'ride') {
        const [h0, h1] = gFrom;
        if (m.cool <= 0 && m.seen && (c.energy || 0) >= G.energy && d >= h0 && d <= h1 && facing < 15 && !(t.helpless > 0) && !t.huggedBy) {
          // 待ち時間は、縛った相手が無防備な間に終わるように（無防備の半ばまで）。終われば上の致命攻撃に移れる。無防備にしない技（抱擁）は動きの終わりまで
          if (combat.creatureMove(c, gk, Math.max(0, d - G.pull))) { m.cool = G.helpless ? Math.min(AI.cool + G.time, G.windup + G.helpless * 0.5) : AI.cool + G.time; m.pick = null; return true; }
        }
      }
      // 離れた所から叩きつける（叢鬼のツル。heavyFrom の間合いで前にいれば）
      if (M.heavy && AI.heavyFrom && m.seen) {
        const [f0, f1] = AI.heavyFrom;
        if (m.cool <= 0 && d >= f0 && d <= f1 && facing < 12 && combat.creatureMove(c, 'heavy')) { m.cool = AI.cool + M.heavy.time; return true; }
      }
      if (M.heavy?.lunge && AI.leapFrom) {
        const [l0, l1] = AI.leapFrom;
        if (m.seen && d >= l0 && d <= l1) {
          if (m.cool <= 0 && facing < 15) {   // 跳ぶ（届く分だけ。相手の手前 pull m で止まる。鎖童の擲球は、そこから鉄球を投げつける）
            if (combat.creatureMove(c, 'heavy', Math.max(0, d - (M.heavy.pull ?? 1.25)))) { m.cool = AI.cool + M.heavy.time; return true; }
          }
          if (m.cool <= (AI.crouch || 0)) return true;   // もうすぐ跳べる：その間合いで身構えて待つ（寄りすぎない）
        }
      }
      if (d <= M.c1.reach * 0.9 + stepIn(M.c1)) {   // 一撃目は踏み込んでから当たるので、その分遠くから振り始める
        if (m.cool <= 0 && facing < 25) {
          const heavy = !!M.heavy && !M.heavy.throw && rng.next() < (t.guarding ? AI.guardOdds : AI.heavyOdds);   // 投斧は近くで投げない
          if (combat.creatureMove(c, heavy ? 'heavy' : 'c1')) { m.combo = !heavy; m.cool = AI.cool + (heavy ? M.heavy.time : comboTime(M)); }
        }
        return true;
      }
      return null;
    }
    if (d <= A.reach * 0.85) {
      if (m.cool <= 0 && facing < 25 && combat.creatureAttack(c, A)) m.cool = A.cool + A.windup + A.recovery;
      return true;
    }
    return null;
  }

  /**
   * 呼ばれた屍が主に付いていく：主の後ろ（何体目かで左右へずらす）の follow m あたりへ歩く。遠いと catchUp 倍まで速く歩き、
   * warp m より離れた（梯子・天坑などで置いていかれた）ら、主の後ろへ移る。着いたら主と同じ向きで待つ。返り値：歩く速さの倍率
   */
  function follow(c, m, master, dt) {
    const S = CREATURES[master.creature].summon;
    const mine = match.creatures.filter((x) => x.alive && x.master === master.id).sort((a, b) => a.bornAt - b.bornAt);
    const i = Math.max(0, mine.indexOf(c)), side = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
    const back = (S.follow[0] + S.follow[1]) / 2, a = (master.yaw + 180 + side * 40) * DEG;
    const gx = master.x - Math.sin(a) * back, gz = master.z - Math.cos(a) * back;
    const dm = Math.hypot(master.x - c.x, master.z - c.z);
    if (dm > S.warp) {   // 置いていかれた：主の後ろへ移る
      c.x = gx; c.z = gz; c.y = master.y; c.yaw = master.yaw;
      if (world.obstacles) world.obstacles.resolve?.(c, 0.4);
      return 0;
    }
    const dg = Math.hypot(gx - c.x, gz - c.z);
    if (dg < 0.7 && dm >= S.follow[0] * 0.8) { m.input.yaw = master.yaw; return 0; }   // 着いた：主と同じ向きで待つ
    if (dm < S.follow[0] * 0.8 && dg < 1.5) { m.input.yaw = yawTo(c, master.x, master.z); return 0; }   // 主に近すぎる：止まる
    steer(c, m, gx, gz);
    return Math.min(S.catchUp, Math.max(0.7, dg / 2.5));   // 遠いほど速く歩く
  }

  /** 1 体分、毎フレーム */
  function step(c, dt) {
    // 訓練場の「不動」（2026-12-12）：考えず、その場に立ったまま（向きも変えない。技も出さない）
    if (c.still) { c.gait = 'still'; c.moving = 0; c.tilling = false; return 0; }
    const T = CREATURES[c.creature], m = mindOf(c);
    m.cool -= dt; m.chantCool -= dt; m.trackT -= dt; m.sideT -= dt;
    if ((m.think -= dt) <= 0) {
      const every = (1 / R.mindHz) * (m.far ? 4 : 1);
      decide(c, m, T, every);
      m.think = every;
    }
    const busy = !!c.action || c.stun > 0 || c.pinned > 0 || c.helpless > 0 || c.paralyzed > 0 || c.lying > 0;
    c.tilling = false;
    if (SCRIPTED.has(c.action?.kind)) return 0;
    // 叢鬼（2026-12-06。利用者の指示「大体地中に潜伏しており…敵が近くを通ったら、地上に飛び出ます」）：地中で待ち、英雄が near m に来たら
    //   その英雄の方を向いて飛び出す。地上で追っていない間が hide 秒続いたら、また潜る（潜れない所なら、1 秒ごとに試す）
    const B = T.burrow;
    if (B) {
      if (c.under) {
        c.gait = 'still'; c.moving = 0;
        const h = busy ? null : heroNear(c, B.near);
        if (h) { c.yaw = yawTo(c, h.x, h.z); if (combat.creatureEmerge(c)) alert(c, h); }
        return 0;
      }
      m.calm = c.mood === 'chase' || c.action ? 0 : (m.calm || 0) + dt;
      if (!busy && m.calm >= B.hide) {
        if (combat.creatureBurrow(c)) { m.calm = 0; c.mood = 'idle'; m.goal = null; m.target = null; return 0; }
        m.calm = B.hide - 1;
      }
    }
    // 連擊の段が当たる時刻を過ぎた：まだ相手が近ければ、次の段を続ける（当たって相手がひるんでいれば、つながる。耕屍・斧屍は 2 段、誦屍は 3 段）
    const ca = c.action;
    if (m.combo && ca?.kind === 'claw' && ca.hit && ca !== m.comboOn) {
      m.comboOn = ca;
      const nk = ca.move.next, N = nk && T.moves?.[nk], t = m.target;
      if (N && t && t.alive && Math.hypot(t.x - c.x, t.z - c.z) < (N.reach ?? N.range ?? 2) + 0.6 + stepIn(N)) combat.creatureMove(c, nk);
      else m.combo = false;
    }
    if (m.combo && !ca) m.combo = false;
    m.input.forward = 0; m.input.strafe = 0;
    m.input.yaw = c.yaw;
    let pace = 0.55;   // 歩く速さの倍率（うろつく）
    const master = c.master != null ? masterOf(c) : null;
    if (!busy && master && c.mood !== 'chase') pace = follow(c, m, master, dt);   // 呼ばれた屍：主に付いていく
    else if (!busy && !(m.far && c.mood === 'idle')) {
      const t = m.target;
      if (c.mood === 'chase' && t) {
        const d = Math.hypot(t.x - c.x, t.z - c.z);
        const facing = Math.abs(wrap(yawTo(c, t.x, t.z) - c.yaw));
        // 群れ（黑叉）：攻める番が無ければ、相手を囲んで待つ（遠ければ、ふつうに寄る）
        const K = c.pack != null ? T.pack : null;
        const r = K && !packTurn(c, t, d, K) ? packWait(c, m, T, t, d, K) : fight(c, m, T, t, d, facing);
        if (r === null) steer(c, m, m.last?.x ?? t.x, m.last?.z ?? t.z);
        else if (r === true) m.input.yaw = yawTo(c, t.x, t.z);
        pace = T.run;
        if (m.waitPace != null) { pace = m.waitPace; m.waitPace = null; }
      } else if (c.pack != null && T.pack && (c.mood === 'idle' || c.mood === 'search' && matesOf(c)[0] !== c)) {
        pace = packWander(c, m, T, dt);   // 群れで歩き回る（先頭が探しに行く間も、ほかは付いていく）
      } else if (c.mood === 'search' && m.last) {
        if (Math.hypot(m.last.x - c.x, m.last.z - c.z) > 1.5) { steer(c, m, m.last.x, m.last.z); pace = 0.9; }
        else {   // 着いた：見回す
          m.lookT += dt;
          m.input.yaw = c.yaw + 60 * Math.sin(m.lookT * 1.7);
          if (m.lookT > LOOK) { c.mood = 'return'; m.target = null; }
        }
      } else if (c.mood === 'return' && c.home) {
        steer(c, m, c.home.x, c.home.z); pace = 0.75;
      } else if (c.home) {
        // うろつく：住みかのまわりの所へゆっくり歩き、着いたら少し立ち止まる。
        // 畑に出た耕屍（till）は畑の中を歩き、立ち止まっている間（till.stay 秒）は耕す
        const F = c.home.field, till = F && T.till;
        if (m.pause > 0) { m.pause -= dt; c.tilling = !!till; }
        else {
          if (!m.goal) {
            if (till) m.goal = fromRect(F, between(-F.w / 2 + 1.2, F.w / 2 - 1.2), between(-F.d / 2 + 1.2, F.d / 2 - 1.2));
            else { const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * c.home.r; m.goal = { x: c.home.x + Math.cos(a) * r, z: c.home.z + Math.sin(a) * r }; }
          }
          if (Math.hypot(m.goal.x - c.x, m.goal.z - c.z) < 0.8) { m.goal = null; m.pause = till ? between(...T.till.stay) : between(2, 6); }
          else steer(c, m, m.goal.x, m.goal.z);
        }
      }
    }
    if (c.mood !== 'chase' && !master) pace *= T.amble ?? 1;   // 鎖童は、追っていない間の歩きが遅い（模型の足の運び）
    c.stats.speed = T.speed * pace * (c.zeal > 0 ? R.zealSpeed : 1);
    // 水：深い所へは入らない（岸で止まる）
    if (m.input.forward && world.water) {
      const a = m.input.yaw * DEG, ax = c.x - Math.sin(a) * 1.2 * Math.sign(m.input.forward), az = c.z - Math.cos(a) * 1.2 * Math.sign(m.input.forward);
      const w = world.water(ax, az);
      if (w && w.depth > 0.45 && (c.y ?? -Infinity) <= w.surface + 0.05) { m.input.forward = 0; if (c.mood === 'idle') { m.goal = null; m.pause = between(1, 3); } }
    }
    // 崖の縁（2026-12-19）：進む向きの 1 m 先が 1.6 m より深く下がっていれば、そちらへは進まない（頂の村の屍・棚の道で戦う屍が崖から落ちない）
    if ((m.input.forward || m.input.strafe) && world.groundAt) {
      const a = m.input.yaw * DEG, mx = -Math.sin(a) * m.input.forward + Math.cos(a) * m.input.strafe, mz = -Math.cos(a) * m.input.forward - Math.sin(a) * m.input.strafe, ml = Math.hypot(mx, mz);
      const y0 = c.y ?? world.heightAt(c.x, c.z);
      if (ml > 0.01 && y0 - world.groundAt(c.x + mx / ml, c.z + mz / ml, y0) > 1.6) { m.input.forward = 0; m.input.strafe = 0; if (c.mood === 'idle') { m.goal = null; m.pause = between(1, 3); } }
    }
    // 向きはなめらかに
    const dy = wrap(m.input.yaw - c.yaw);
    const turned = { forward: m.input.forward, strafe: m.input.strafe, run: false, yaw: c.yaw + Math.sign(dy) * Math.min(Math.abs(dy), TURN * (c.zeal > 0 ? 1.4 : 1) * dt) };
    const x0 = c.x, z0 = c.z;
    const mag = moveFighter(c, turned, dt, world);
    c.gait = mag > 0.05 ? 'walk' : 'still';   // 足音（鎖童の鎖は game/senses.js の rattle）
    // 詰まった：1 秒進もうとして 0.3 m も動けない時は、斜め横へ逃げる。扉の前なら開ける（追っている・探している間）
    if (mag > 0.05 && !busy) {
      m.stuckT += dt;
      if (m.stuckT >= 1) {
        if (Math.hypot(c.x - m.sx, c.z - m.sz) < 0.3) {
          m.side = rng.next() < 0.5 ? -1 : 1; m.sideT = 0.9;
          if (doors && c.mood !== 'idle') { const dr = doors.nearest(c.x, c.z, c.y ?? null, 2.2); if (dr && !dr.open) doors.toggle(dr, c, match.bodies); }
          if (c.mood === 'idle') { m.goal = null; m.pause = between(1, 3); }
        }
        m.stuckT = 0; m.sx = c.x; m.sz = c.z;
      }
    } else { m.stuckT = 0; m.sx = c.x; m.sz = c.z; }
    c.moving = Math.hypot(c.x - x0, c.z - z0) > 1e-4 ? mag : 0;
    return c.moving;
  }

  /** within m の内にいる、一番近い英雄（叢鬼が飛び出す相手。隠れている人・高さの違う人は数えない） */
  function heroNear(c, within) {
    let best = null, bd = within;
    for (const h of match.fighters) {
      if (!h.alive || !prey(c, h) || h.hidden) continue;
      const d = Math.hypot(h.x - c.x, h.z - c.z);
      if (d <= bd && Math.abs((h.y ?? 0) - (c.y ?? 0)) < 2) { bd = d; best = h; }
    }
    return best;
  }

  /** 攻められた：攻めた英雄に気づいて追う。群れ（黑叉）は仲間も追う */
  function alert(c, by) {
    if (!alertOne(c, by)) return;
    if (c.pack != null) packCall(c, by);
  }
  function alertOne(c, by) {
    if (!c.alive || !by || !prey(c, by) || !by.alive) return false;
    const m = mindOf(c);
    m.target = by; m.trackT = TRACK; m.give = CREATURES[c.creature].give;
    m.last = { x: by.x, z: by.z };
    c.mood = 'chase'; c.prey = by;
    return true;
  }
  // 呼ばれた屍は主を守る：主（誦屍）が打った相手・主を打った相手を狙う（主から leash m の内だけ）
  combat?.on?.('hit', ({ attacker, target }) => {
    if (!attacker || !target) return;
    for (const c of match.creatures) {
      if (!c.alive || c.master == null) continue;
      const foe = c.master === target.id ? attacker : c.master === attacker.id ? target : null;
      if (!foe || foe.creature) continue;
      const S = CREATURES[masterOf(c)?.creature]?.summon;
      if (S && Math.hypot(foe.x - c.x, foe.z - c.z) <= S.leash) alert(c, foe);
    }
  });

  return {
    /** 毎フレーム（親か、一人の試合）：出ているクリーチャー全部。返り値なし（脚の動きは c.moving） */
    update(dt) {
      now += dt;
      // 群れ（黑叉）：攻める番と囲む向きを、群れごとに先に決める。誰もいなくなった群れの覚えは消す
      const groups = new Map();
      for (const c of match.creatures) if (c.alive && c.pack != null) (groups.get(c.pack) || groups.set(c.pack, []).get(c.pack)).push(c);
      for (const L of groups.values()) referee(packState(L[0]), L, CREATURES[L[0].creature].pack);
      for (const id of packs.keys()) if (!groups.has(id)) packs.delete(id);
      for (const c of match.creatures) { if (c.alive) step(c, dt); else c.moving = 0; }
    },
    alert,
    /** 計算の試験用 */
    mindOf,
    packState: (c) => (c.pack != null ? packState(c) : null),
  };
}
