// クリーチャー（2026-12-04。利用者の指示：初めは「消えた村人の成れの果て」3 種。仕組みを先に作り、模型は後で差し替える）
//   ・記録は英雄（game/match.js の createFighter）と同じ形にして、戦いの計算（game/combat.js）をそのまま通す。
//     英雄とは別の並び match.creatures に入れ（順位・最後の生き残り・刻の報酬には入れない）、match.bodies（英雄＋クリーチャー）にも入れる
//   ・数の決まった入れ物（番号 CREATURE_ID0 から）を使い回す：倒れた体は CREATURE_RULES.corpse 秒残って消え（dormant）、
//     respawn 秒の後に、また別の所に出る。入れ物は同じ物のまま中身を入れ替える（見た目・bot の覚え・マルチの番号が同じ物を指し続けるように）
//   ・出る所（村の配置 world/villages.js）：耕屍＝畑と家のまわり（2〜3 体の群れ）・誦屍＝教会と井戸の広場のまわり・鎖童＝家の壁際。
//     英雄の誰からも遠いか、見通しがさえぎられた所（目の前に急に湧かないように）
//   ・刻ごとの数は data.js の CREATURE_WAVES。誦屍の讀經（狂信）もここで配る
//   計算だけで、PlayCanvas に依存しない。マルチの子は動かさない（親の様子を写す）
import { CREATURES, CREATURE_TYPES, CREATURE_WAVES, CREATURE_RULES as R, COMBAT } from './data.js';
import { initStance } from './stance.js';

/** クリーチャーの番号の始め（英雄は 0〜） */
export const CREATURE_ID0 = 100;

/** クリーチャー 1 体の記録（眠っている＝出ていない状態） */
export function createCreature(id, type) {
  const T = CREATURES[type];
  const c = {
    id, creature: type, backstab: !!T.backstab,   // 背刺を取れるか（耕屍・誦屍。game/critical.js。2026-12-05 まで入れ忘れていた）
    name: T.name, char: null, isPlayer: false, human: false, color: '#8a8070',
    x: 0, z: 0, y: null, yaw: 0, pitch: 0,
    alive: false,
    dormant: true,           // 出ていない（倒れた体も消えた）。見た目を作らない・計算しない
    downT: 0,                // 倒れてからの秒（体が残る間）
    readyAt: 0,              // この時刻（director の時計）から、また出られる
    points: 0, kills: 0, log: [], state: 'normal',
    stats: { maxHp: T.hp, hp: T.hp, attack: 1, defense: 1, speed: T.speed, maxStamina: COMBAT.maxStamina },
    weapon: null, primary: null, sidearm: null, left: null, shield: null,
    weight: T.weight, armor: T.armor, size: T.size,
    stamina: COMBAT.maxStamina, staminaDelay: 0, action: null, guarding: false, stun: 0,
    lastHitBy: null, hitFlash: 0, pendingReward: null, rewards: [], ultLeft: 0, ultUsed: 0,
    home: null,              // 住みか { x, z, r }（出た所。ふだんはこのまわりをうろつく）
    prey: null,              // 追っている英雄（bot が「自分を狙っている」と分かるように）
    mood: 'idle',            // idle（うろつく）/ chase（追う）/ search（最後に分かった所へ）/ return（住みかへ帰る）
    zeal: 0,                 // 狂信（誦屍の讀經）の残りの秒。速く・強く・ひるまない
    energy: T.energy?.max ?? 0,   // エネルギー（耕屍の拘束攻撃。時間で溜まる。2026-12-05）
    lying: 0,                // 吹き飛ばされて倒れている残りの秒（耕屍の二撃目を受けた。game/combat.js）
    tilling: false,          // 畑を耕している（見た目は耕す動き。game/creature-ai.js）
  };
  initStance(c);
  return c;
}

/**
 * 入れ物を作り、試合に入れる（親と子で同じ番号・同じ並びになる）
 * @returns {object[]} 入れ物（match.creatures）
 */
export function addCreaturePool(match) {
  let id = CREATURE_ID0;
  for (const type of CREATURE_TYPES) {
    const most = Math.max(...CREATURE_WAVES.map((w) => w[type] || 0));
    for (let i = 0; i < most; i++) {
      const c = createCreature(id++, type);
      match.creatures.push(c);
      match.bodies.push(c);
    }
  }
  return match.creatures;
}

/** 入れ物を空けて、新しい 1 体として出す（前の命の覚え・状態異常などを全部消す。入れ物そのものは同じ） */
function wake(c, p) {
  const fresh = createCreature(c.id, c.creature);
  for (const k of Object.keys(c)) if (!(k in fresh)) delete c[k];
  Object.assign(c, fresh);
  c.alive = true; c.dormant = false;
  c.x = p.x; c.z = p.z; c.y = p.y; c.yaw = p.yaw;
  // field：畑に出た耕屍の畑（その中を歩いて耕す。マルチの子へも送るので、四角の形だけを写す）
  const F = p.field;
  c.home = { x: p.x, z: p.z, r: CREATURES[c.creature].home, field: F ? { x: F.x, z: F.z, w: F.w, d: F.d, yaw: F.yaw } : null };
}

/**
 * 英雄の記録を、プレイヤーが操作するクリーチャーにする（2026-12-05。教練で耕屍を選んだ。③ で 1 號藥を飲んだ時も使う）。
 * 英雄の並び（match.fighters）のまま、体・技・体力をクリーチャーのもの（CREATURES の play）に替える。武器・楯・左手・必殺技は無くなる
 */
export function becomeCreature(f, type) {
  const T = CREATURES[type];
  const hp = T.play?.hp ?? T.hp;
  Object.assign(f, {
    creature: type, backstab: !!T.backstab, mutated: true,
    weapon: null, primary: null, sidearm: null, shield: null, left: null, leftLabel: null,
    weight: T.weight, armor: T.armor, size: T.size,
    energy: T.energy?.max ?? 0, lying: 0, tilling: false, ultLeft: 0,
  });
  f.stats.maxHp = hp; f.stats.hp = hp; f.stats.speed = T.speed;
  return f;
}

// 向き付きの四角（家・畑・教会。world/villages.js の rectDist と同じ回し方）の、中の点 (u, v) を外の座標へ
export function fromRect(h, u, v) {
  const a = (h.yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: h.x + u * c + v * s, z: h.z - u * s + v * c };
}

/**
 * 出す・消す・狂信を配る
 * @param {object} o
 * @param {object} o.match 試合（game/match.js。creatures に入れ物が入っていること）
 * @param {{next: () => number}} o.rng
 * @param {object} [o.plan] 村の配置（world/villages.js の planVillages）：houses・fields・specials・wells
 * @param {{ isFree: Function }} o.obstacles
 * @param {object} [o.zones] wet（川と岸）・caveArea（洞窟の中）
 * @param {Function} [o.insideHouse] 家の中か
 * @param {Function} o.heightAt 地面の高さ
 * @param {Function} [o.groundAt] 床の高さ（無ければ地面）
 * @param {object} [o.sight] 視線をさえぎる物（game/sight.js）
 */
export function createCreatureDirector({ match, rng, plan = null, obstacles, zones = null, insideHouse = null, heightAt, groundAt = null, sight = null }) {
  const pool = match.creatures;
  const listeners = {};
  const emit = (type, data) => (listeners[type] || []).forEach((fn) => fn(data));
  const houses = plan?.houses || [], fields = plan?.fields || [];
  const churches = (plan?.specials || []).filter((o) => o.kind === 'church');
  const plazas = (plan?.wells || []).map((w) => w.plaza).filter(Boolean);
  const floor = (x, z) => (groundAt ? groundAt(x, z, null) : heightAt(x, z));
  let clock = 0;
  let gapT = 3;   // 試合が始まって少ししてから出し始める
  const pick = (arr) => arr[Math.floor(rng.next() * arr.length)];
  const between = (a, b) => a + rng.next() * (b - a);

  /** 出してよい所か：出せるなら床の高さ、だめなら null */
  function okSpot(x, z) {
    if (Math.hypot(x, z) > match.areaRadius - 4) return null;
    if (!obstacles.isFree(x, z, 0.8, true)) return null;
    if (zones?.wet && zones.wet(x, z) > 0.05) return null;
    if (zones?.caveArea && zones.caveArea(x, z) > 0) return null;
    if (insideHouse && insideHouse(x, z)) return null;
    const y = floor(x, z);
    for (const h of match.fighters) {
      if (!h.alive) continue;
      const d = Math.hypot(h.x - x, h.z - z);
      if (d < R.unseen) return null;
      if (d < R.far) {
        if (!sight) return null;
        const hy = h.y ?? heightAt(h.x, h.z);
        if (!sight.blocked([h.x, hy + 1.6, h.z], [x, y + 1.2, z])) return null;   // 見えてしまう所には出さない
      }
    }
    return y;
  }

  /** 種類ごとの、出る所の候補を 1 つ */
  function candidate(type) {
    const nearHouse = (lo, hi) => {
      const h = pick(houses);
      const side = Math.floor(rng.next() * 4), off = between(lo, hi);
      const u = side < 2 ? (side ? 1 : -1) * (h.w / 2 + off) : between(-h.w / 2, h.w / 2);
      const v = side < 2 ? between(-h.d / 2, h.d / 2) : (side === 2 ? 1 : -1) * (h.d / 2 + off);
      return fromRect(h, u, v);
    };
    if (type === 'farmer') {
      if (fields.length && rng.next() < 0.6) { const f = pick(fields); return { ...fromRect(f, between(-f.w / 2 + 1.5, f.w / 2 - 1.5), between(-f.d / 2 + 1.5, f.d / 2 - 1.5)), field: f }; }
      if (houses.length) return nearHouse(2, 6);
    } else if (type === 'preacher') {
      if (churches.length && (rng.next() < 0.5 || !plazas.length)) {
        const o = pick(churches), a = rng.next() * Math.PI * 2, r = Math.max(o.w, o.d) / 2 + between(2, 7);
        return { x: o.x + Math.cos(a) * r, z: o.z + Math.sin(a) * r };
      }
      if (plazas.length) { const p = pick(plazas), a = rng.next() * Math.PI * 2, r = p.r * between(0.3, 0.95); return { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }; }
      if (houses.length) return nearHouse(2, 5);
    } else if (houses.length) return nearHouse(0.9, 2.5);
    // 村の無い所（計算の試験など）：森のどこか
    const a = rng.next() * Math.PI * 2, r = 10 + Math.sqrt(rng.next()) * (match.areaRadius - 20);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  }

  function findSpot(type) {
    for (let k = 0; k < 30; k++) {
      const p = candidate(type);
      const y = okSpot(p.x, p.z);
      if (y !== null) return { x: p.x, z: p.z, y, yaw: rng.next() * 360 - 180, field: p.field || null };
    }
    return null;
  }

  function spawn(c, p) {
    wake(c, p);
    emit('spawn', { creature: c });
  }

  return {
    pool,
    on(type, fn) { (listeners[type] ||= []).push(fn); },
    get clock() { return clock; },
    /** 毎フレーム（親か、一人の試合）。時間が止まっている間は呼ばない */
    update(dt) {
      clock += dt;
      // 倒れた体：corpse 秒で消える（入れ物は眠り、respawn 秒の後にまた出せる）
      for (const c of pool) {
        if (c.alive || c.dormant) continue;
        c.downT += dt;
        if (c.downT >= R.corpse) { c.dormant = true; c.readyAt = clock + R.respawn; emit('gone', { creature: c }); }
      }
      // 狂信（誦屍の讀經）：読んでいる間（at 秒から）、まわりの仲間に配る。残りは少しずつ減る
      for (const c of pool) if (c.alive && c.zeal > 0) c.zeal = Math.max(0, c.zeal - dt);
      for (const p of pool) {
        const a = p.action;
        if (!p.alive || a?.kind !== 'chant' || a.t < a.at) continue;
        const C = CREATURES[p.creature].chant;
        for (const c of pool) {
          if (c === p || !c.alive || Math.hypot(c.x - p.x, c.z - p.z) > C.radius) continue;
          if (!(c.zeal > 0)) emit('zeal', { creature: c, by: p });
          c.zeal = Math.max(c.zeal, C.zeal);
        }
      }
      for (const c of pool) if (c.alive) c.stats.attack = c.zeal > 0 ? R.zealAttack : 1;
      // 出す：刻ごとの数に足りない種類を、gap 秒に 1 組ずつ
      if (match.state !== 'running') return;
      if ((gapT -= dt) > 0) return;
      gapT = R.gap;
      const wave = CREATURE_WAVES[Math.min(match.phase, CREATURE_WAVES.length - 1)];
      for (const type of CREATURE_TYPES) {
        const mine = pool.filter((c) => c.creature === type);
        const need = (wave[type] || 0) - mine.filter((c) => !c.dormant).length;
        if (need <= 0) continue;
        const ready = mine.filter((c) => c.dormant && c.readyAt <= clock);
        if (!ready.length) continue;
        const G = CREATURES[type].group;
        const n = Math.min(need, ready.length, G ? G[0] + Math.floor(rng.next() * (G[1] - G[0] + 1)) : 1);
        const lead = findSpot(type);
        if (!lead) continue;
        spawn(ready[0], lead);
        // 群れ（耕屍）：近くに並べる
        for (let i = 1; i < n; i++) {
          for (let k = 0; k < 8; k++) {
            const a = rng.next() * Math.PI * 2, r = between(1.6, 3.4);
            const x = lead.x + Math.cos(a) * r, z = lead.z + Math.sin(a) * r;
            const y = okSpot(x, z);
            if (y !== null) { spawn(ready[i], { x, z, y, yaw: lead.yaw + between(-40, 40), field: lead.field }); break; }
          }
        }
        break;   // 1 回に 1 組だけ
      }
    },
    /** 計算の試験用：すぐ出す */
    spawnNow(c, p) { spawn(c, { y: floor(p.x, p.z), yaw: 0, ...p }); },
  };
}
