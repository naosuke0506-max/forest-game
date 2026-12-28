// クリーチャー（2026-12-04。利用者の指示：初めは「消えた村人の成れの果て」3 種。仕組みを先に作り、模型は後で差し替える）
//   ・記録は英雄（game/match.js の createFighter）と同じ形にして、戦いの計算（game/combat.js）をそのまま通す。
//     英雄とは別の並び match.creatures に入れ（順位・最後の生き残り・刻の報酬には入れない）、match.bodies（英雄＋クリーチャー）にも入れる
//   ・数の決まった入れ物（番号 CREATURE_ID0 から）を使い回す：倒れた体は CREATURE_RULES.corpse 秒残って消え（dormant）、
//     respawn 秒の後に、また別の所に出る。入れ物は同じ物のまま中身を入れ替える（見た目・bot の覚え・マルチの番号が同じ物を指し続けるように）
//   ・出る所（村の配置 world/villages.js）：耕屍＝畑と家のまわり（2〜3 体の群れ）・誦屍＝教会と井戸の広場のまわり・鎖童＝家の壁際・
//     黑叉＝畑の縁と家から少し離れた所（4〜5 体の群れ。c.pack が同じ者は一緒に歩き回る＝game/creature-ai.js の「群れ」。2026-12-14）。
//     英雄の誰からも遠いか、見通しがさえぎられた所（目の前に急に湧かないように）
//   ・刻ごとの数は data.js の CREATURE_WAVES。誦屍の讀經（狂信）もここで配る
//   計算だけで、PlayCanvas に依存しない。マルチの子は動かさない（親の様子を写す）
import { CREATURES, CREATURE_TYPES, CREATURE_WAVES, CREATURE_RULES as R, COMBAT } from './data.js';
import { initStance } from './stance.js';

/** クリーチャーの番号の始め（英雄は 0〜） */
export const CREATURE_ID0 = 100;

/** クリーチャー 1 体の記録（眠っている＝出ていない状態）。slot：'summon' は誦屍が呼ぶ屍の入れ物（森には出さない） */
export function createCreature(id, type, slot = null) {
  const T = CREATURES[type];
  const c = {
    id, creature: type, slot, backstab: !!T.backstab,   // 背刺を取れるか（耕屍・誦屍。game/critical.js。2026-12-05 まで入れ忘れていた）
    name: T.name, char: null, isPlayer: false, human: false, color: '#8a8070',
    x: 0, z: 0, y: null, yaw: 0, pitch: 0,
    alive: false,
    dormant: true,           // 出ていない（倒れた体も消えた）。見た目を作らない・計算しない
    downT: 0,                // 倒れてからの秒（体が残る間）
    readyAt: 0,              // この時刻（director の時計）から、また出られる
    points: 0, kills: 0, log: [], state: 'normal',
    stats: { maxHp: T.hp, hp: T.hp, attack: 1, defense: 1, speed: T.speed, maxStamina: COMBAT.maxStamina },
    weapon: null, primary: null, sidearm: null, left: null, shield: null,
    weight: T.weight, armor: T.armor, size: T.size, toughness: T.toughness || null,   // toughness：籠屍はヘビーアーマー（2026-12-07）
    stamina: COMBAT.maxStamina, staminaDelay: 0, action: null, guarding: false, stun: 0,
    lastHitBy: null, hitFlash: 0, pendingReward: null, rewards: [], ultLeft: 0, ultUsed: 0,
    home: null,              // 住みか { x, z, r }（出た所。ふだんはこのまわりをうろつく）
    prey: null,              // 追っている英雄（bot が「自分を狙っている」と分かるように）
    mood: 'idle',            // idle（うろつく）/ chase（追う）/ search（最後に分かった所へ）/ return（住みかへ帰る）
    zeal: 0,                 // 狂信（誦屍の讀經）の残りの秒。速く・強く・ひるまない
    energy: T.energy?.max ?? 0,   // エネルギー（耕屍の拘束攻撃。時間で溜まる。2026-12-05）
    lying: 0,                // 吹き飛ばされて倒れている残りの秒（耕屍の二撃目を受けた。game/combat.js）
    tilling: false,          // 畑を耕している（見た目は耕す動き。game/creature-ai.js）
    master: null,            // 付いていく誦屍の番号（呼ばれた屍。2026-12-05）
    bornAt: 0,               // 呼ばれた時刻（多すぎると古いものから崩れる）
    under: false,            // 地中に潜っている（叢鬼。2026-12-06。頭だけが地面の上。game/combat.js の burrow）
    engine: 0,               // エンジンが切れるまでの残りの秒（處刑人のチェーンソー。2026-12-12。game/combat.js の igniteSaw）
    pack: null,              // 群れの番号（黑叉。2026-12-14。同じ番号の者が一緒に歩き回る。game/creature-ai.js の「群れ」）
    packRank: 0,             // 群れの中の順（いちばん小さい、生きている者が先頭）
  };
  initStance(c);
  return c;
}

/**
 * 入れ物を作り、試合に入れる（親と子で同じ番号・同じ並びになる）
 * @param {object} match
 * @param {object} [o]
 * @param {boolean} [o.waves] 森に出るクリーチャーの入れ物を作るか（教練では作らない）
 * @param {boolean} [o.train] 訓練場の相手の魔物の入れ物を作るか
 * @param {number} [o.crowd] 訓練場の「群」（まわりに置く耕屍）の入れ物の数（2026-12-28）
 * @param {number} [o.summoners] 誦屍を操作する人の数（教練・③ の 1 號藥）。呼ぶ屍の入れ物を、その分も作る
 * @returns {object[]} 入れ物（match.creatures）
 */
export function addCreaturePool(match, { waves = true, summoners = 0, train = false, crowd = 0 } = {}) {
  let id = CREATURE_ID0;
  // 訓練場の相手の魔物の入れ物（2026-12-12）：1 つ。種類は選んだ時に決める（slot があるので、刻ごとの数では出ない）
  if (train) {
    const c = createCreature(id++, 'farmer', 'train');
    match.creatures.push(c);
    match.bodies.push(c);
  }
  // 訓練場の「群」（2026-12-28）：まわりに置く耕屍。slot があるので、刻ごとの数では出ない
  for (let i = 0; i < crowd; i++) {
    const c = createCreature(id++, 'farmer', 'crowd');
    match.creatures.push(c);
    match.bodies.push(c);
  }
  if (waves) {
    for (const type of CREATURE_TYPES) {
      const most = Math.max(...CREATURE_WAVES.map((w) => w[type] || 0));
      for (let i = 0; i < most; i++) {
        const c = createCreature(id++, type);
        match.creatures.push(c);
        match.bodies.push(c);
      }
    }
  }
  // 呼ぶ屍の入れ物（2026-12-05。誦屍の召喚）：呼べる誦屍 1 体につき、付いてくる数＋SUMMON_SPARE（崩れた体が消えるまでの分）。種類は呼ぶ時に決める
  const S = CREATURES.preacher.summon;
  const n = ((waves ? Math.max(...CREATURE_WAVES.map((w) => w.preacher || 0)) : 0) + summoners) * (S.max + SUMMON_SPARE);
  for (let i = 0; i < n; i++) {
    const c = createCreature(id++, S.kinds[0], 'summon');
    match.creatures.push(c);
    match.bodies.push(c);
  }
  return match.creatures;
}
/** 呼ぶ屍の入れ物の、付いてくる数より多めに作る分 */
const SUMMON_SPARE = 2;
/** 呼ばれた屍が地面から這い出る秒（伏せから起き上がる動き prone_up） */
export const SUMMON_RISE = 1.6;

/** 入れ物を空けて、新しい 1 体として出す（前の命の覚え・状態異常などを全部消す。入れ物そのものは同じ） */
function wake(c, p) {
  const fresh = createCreature(c.id, p.type || c.creature, c.slot);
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
    weight: T.weight, armor: T.armor, size: T.size, toughness: T.toughness || null,
    energy: T.energy?.max ?? 0, lying: 0, tilling: false, ultLeft: 0, under: false, lift: 0, axeOut: null, engine: 0,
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
 * @param {object} [o.combat] 戦いの計算（誦屍の召喚の知らせ 'summonCall' を聞いて屍を呼ぶ）
 */
export function createCreatureDirector({ match, rng, plan = null, obstacles, zones = null, insideHouse = null, heightAt, groundAt = null, sight = null, combat = null, soilAt = null }) {
  const pool = match.creatures;
  const listeners = {};
  const emit = (type, data) => (listeners[type] || []).forEach((fn) => fn(data));
  const houses = plan?.houses || [], fields = plan?.fields || [];
  const churches = (plan?.specials || []).filter((o) => o.kind === 'church');
  const plazas = (plan?.wells || []).map((w) => w.plaza).filter(Boolean);
  const floor = (x, z) => (groundAt ? groundAt(x, z, null) : heightAt(x, z));
  let clock = 0;
  let gapT = 3;   // 試合が始まって少ししてから出し始める
  let packSeq = 0;   // 群れの番号（出すたびに新しい番号。入れ物の番号とは別）
  const pick = (arr) => arr[Math.floor(rng.next() * arr.length)];
  const between = (a, b) => a + rng.next() * (b - a);

  /** 出してよい所か：出せるなら床の高さ、だめなら null。soil：土の上だけ（地中に潜んで出る叢鬼） */
  function okSpot(x, z, soil = false, room = 0.8) {
    if (Math.hypot(x, z) > match.areaRadius - 4) return null;
    if (soil && soilAt && !soilAt(x, z, null)) return null;
    if (!obstacles.isFree(x, z, room, true)) return null;   // room：まわりに空いている広さ（m。大きい籠屍は広い所だけ）
    if (zones?.wet && zones.wet(x, z) > 0.05) return null;
    if (zones?.caveArea && zones.caveArea(x, z) > 0) return null;
    if (insideHouse && insideHouse(x, z)) return null;
    if (zones?.cliff && zones.cliff(x, z) > 0.05) return null;   // 崖の面（2026-12-19）
    const y = floor(x, z);
    if (y > 6 && !zones?.villageAt?.(x, z)) return null;   // 盆地の底より高い所（中嶽の棚・北の段・天祠の山）は村の中だけ（2026-12-19）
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
    } else if (type === 'thicket') {
      // 叢鬼（2026-12-06）：畑の縁の草むらか、村の外の草地（家から 14 m より遠い所）。地中に潜んで待つ
      if (fields.length && rng.next() < 0.4) {
        const f = pick(fields), side = rng.next() < 0.5, s = rng.next() < 0.5 ? 1 : -1, off = between(1.2, 3.5);
        return side ? fromRect(f, s * (f.w / 2 + off), between(-f.d / 2, f.d / 2)) : fromRect(f, between(-f.w / 2, f.w / 2), s * (f.d / 2 + off));
      }
      for (let k = 0; k < 8; k++) {
        const a = rng.next() * Math.PI * 2, r = 10 + Math.sqrt(rng.next()) * (match.areaRadius - 20);
        const p = { x: Math.cos(a) * r, z: Math.sin(a) * r };
        if (!houses.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < 14)) return p;
      }
    } else if (type === 'cage') {
      // 籠屍（2026-12-07）：村の広場か、村の外の開けた所（家から 12 m より遠い所）。大きいので、まわりが広く空いている所だけ（findSpot の room）
      if (plazas.length && rng.next() < 0.4) { const p = pick(plazas), a = rng.next() * Math.PI * 2, r = p.r * between(0.2, 0.7); return { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }; }
      for (let k = 0; k < 8; k++) {
        const a = rng.next() * Math.PI * 2, r = 10 + Math.sqrt(rng.next()) * (match.areaRadius - 20);
        const p = { x: Math.cos(a) * r, z: Math.sin(a) * r };
        if (!houses.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < 12)) return p;
      }
    } else if (type === 'headsman') {
      // 處刑人（2026-12-11。Claude の案）：村の広場（さらし者にする所）か、家のそば
      if (plazas.length && rng.next() < 0.6) { const p = pick(plazas), a = rng.next() * Math.PI * 2, r = p.r * between(0.2, 0.8); return { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }; }
      if (houses.length) return nearHouse(2, 6);
    } else if (type === 'forkman') {
      // 黑叉（2026-12-14。Claude の案）：畑の縁か、家から少し離れた開けた所（群れで並ぶので、まわりが空いている所だけ＝findSpot の room）
      if (fields.length && rng.next() < 0.5) {
        const f = pick(fields), s = rng.next() < 0.5 ? 1 : -1, off = between(2, 5);
        return rng.next() < 0.5 ? fromRect(f, s * (f.w / 2 + off), between(-f.d / 2, f.d / 2)) : fromRect(f, between(-f.w / 2, f.w / 2), s * (f.d / 2 + off));
      }
      if (houses.length) return nearHouse(4, 9);
    } else if (houses.length) return nearHouse(0.9, 2.5);
    // 村の無い所（計算の試験など）：森のどこか
    const a = rng.next() * Math.PI * 2, r = 10 + Math.sqrt(rng.next()) * (match.areaRadius - 20);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  }

  function findSpot(type) {
    for (let k = 0; k < 30; k++) {
      const p = candidate(type);
      const T = CREATURES[type], y = okSpot(p.x, p.z, !!T.burrow, T.radius ? T.radius + 1.2 : T.pack ? 2.0 : 0.8);   // 群れ（黑叉）の先頭は、仲間を並べる広さ
      if (y !== null) return { x: p.x, z: p.z, y, yaw: rng.next() * 360 - 180, field: p.field || null };
    }
    return null;
  }

  function spawn(c, p) {
    wake(c, p);
    // 叢鬼（2026-12-06）：地中に潜んだ姿で出る（頭だけが出ている）
    const B = CREATURES[c.creature].burrow;
    if (B) { c.under = true; c.lift = B.depth; }
    emit('spawn', { creature: c });
  }

  /** 崩れる（呼ばれた屍が多すぎる・主が倒れた）：倒れて、すぐに地面へ沈んで消える */
  function crumble(c, why) {
    if (!c.alive) return;
    c.alive = false;
    c.stats.hp = 0;
    c.action = null;
    c.downT = Math.max(0, R.corpse - R.sink);   // 倒れた体はすぐに沈む
    emit('crumble', { creature: c, why });
    combat?.notify?.('crumble', { creature: c, why });   // 見た目・音（子へも届く）
  }

  /**
   * 誦屍の召喚（2026-12-05。利用者の指示「1ゲージを消費してランダムに農民を召喚する（永遠に追従する）」「耕屍以外にも斧屍も召喚できる」）：
   * 耕屍か斧屍を 1 体、誦屍の前の地面から這い出させる。付いてくるのは summon.max 体まで（多いと古いものから崩れる）。呼んだ屍を返す（呼べなければ null）
   */
  function summon(f) {
    const S = CREATURES[f.creature]?.summon;
    if (!S || !f.alive) return null;
    const mine = pool.filter((c) => c.alive && c.master === f.id).sort((a, b) => a.bornAt - b.bornAt);
    while (mine.length >= S.max) crumble(mine.shift(), 'many');
    const slot = pool.find((c) => c.slot === 'summon' && c.dormant);
    if (!slot) return null;
    const type = pick(S.kinds);
    // 前（見ている向き）の S.dist m。ふさがっていれば少しずつ横へずらす。どこもだめなら足もと
    const fy = f.yaw * Math.PI / 180;
    let spot = null;
    for (const da of [0, 35, -35, 70, -70, 110, -110, 180]) {
      const a = fy + da * Math.PI / 180, x = f.x - Math.sin(a) * S.dist, z = f.z - Math.cos(a) * S.dist;
      if (Math.hypot(x, z) > match.areaRadius - 2 || !obstacles.isFree(x, z, 0.6, true)) continue;
      if (zones?.wet && zones.wet(x, z) > 0.05) continue;
      spot = { x, z };
      break;
    }
    spot ||= { x: f.x, z: f.z };
    const y = groundAt ? groundAt(spot.x, spot.z, f.y ?? null) : heightAt(spot.x, spot.z);
    wake(slot, { ...spot, y, yaw: f.yaw, type });
    slot.home = null;
    slot.master = f.id;
    slot.bornAt = clock;
    slot.mood = 'follow';
    slot.action = { kind: 'getup', t: 0, rise: 'prone', time: SUMMON_RISE, summoned: true };   // 地面から這い出る（伏せから起き上がる動き）
    slot.snapPose = true;
    emit('spawn', { creature: slot });
    emit('summoned', { creature: slot, by: f });
    combat?.notify?.('summoned', { creature: slot, by: f, x: slot.x, y: slot.y, z: slot.z });   // 地面が割れる見た目・音（子へも届く）
    return slot;
  }

  // 誦屍の召喚の動きが呼ぶ時刻に来た（game/combat.js）：呼ぶ。入れ物が空いていなければ、使った氣力を返す
  combat?.on('summonCall', ({ fighter }) => {
    if (summon(fighter)) return;
    const M = CREATURES[fighter.creature]?.moves?.summon, E = CREATURES[fighter.creature]?.energy;
    if (M && E) fighter.energy = Math.min(E.max, (fighter.energy || 0) + M.energy);
    emit('summonFail', { fighter });
    combat?.notify?.('summonFail', { fighter });
  });

  return {
    pool,
    on(type, fn) { (listeners[type] ||= []).push(fn); },
    get clock() { return clock; },
    summon,
    /** 毎フレーム（親か、一人の試合）。時間が止まっている間は呼ばない */
    update(dt) {
      clock += dt;
      // 倒れた体：corpse 秒で消える（入れ物は眠り、respawn 秒の後にまた出せる）
      for (const c of pool) {
        if (c.alive || c.dormant) continue;
        c.downT += dt;
        if (c.downT >= R.corpse) { c.dormant = true; c.readyAt = clock + R.respawn; emit('gone', { creature: c }); }
      }
      // 呼ばれた屍：主（誦屍）が倒れた・消えたら崩れる
      for (const c of pool) {
        if (!c.alive || c.master == null) continue;
        const m = match.bodies.find((b) => b.id === c.master);
        if (!m || !m.alive) crumble(c, 'master');
      }
      // 狂信（誦屍の讀經）：読んでいる間（at 秒から）、まわりの仲間と読んでいる本人に配る。残りは少しずつ減る。
      //   誦屍を操作している人（教練。③ の 1 號藥）も読める（match.bodies の中のクリーチャー全部）
      const kin = match.bodies.filter((b) => b.creature && b.alive);
      for (const c of kin) if (c.zeal > 0) c.zeal = Math.max(0, c.zeal - dt);
      for (const p of kin) {
        const a = p.action;
        if (a?.kind !== 'chant' || a.t < a.at) continue;
        const C = CREATURES[p.creature].chant;
        for (const c of kin) {
          if (Math.hypot(c.x - p.x, c.z - p.z) > C.radius) continue;
          if (!(c.zeal > 0)) {
            emit('zeal', { creature: c, by: p });
            // 發狂（2026-12-06。利用者の指示）：狂信になった屍は、していることをやめて發狂の動きをする（読んでいる本人は読み終えた時。game/combat.js）
            if (c !== p && c.action?.kind !== 'chant') combat?.creatureFrenzy(c);
          }
          c.zeal = Math.max(c.zeal || 0, C.zeal);
        }
      }
      for (const c of kin) {
        if (c.slot !== undefined) c.stats.attack = c.zeal > 0 ? R.zealAttack : 1;   // 入れ物のクリーチャー
        else c.stats.attack = (c._attack0 ??= c.stats.attack) * (c.zeal > 0 ? R.zealAttack : 1);   // 魔物を操作している人（英雄の記録。もとの強さに掛ける）
      }
      // 出す：刻ごとの数に足りない種類を、gap 秒に 1 組ずつ
      if (match.state !== 'running') return;
      if ((gapT -= dt) > 0) return;
      gapT = R.gap;
      const wave = CREATURE_WAVES[Math.min(match.phase, CREATURE_WAVES.length - 1)];
      const spare = (type) => {   // その種類の、足りない数と出せる入れ物
        const mine = pool.filter((c) => c.creature === type && !c.slot);   // 呼ぶ屍の入れ物は数えない
        return { need: (wave[type] || 0) - mine.filter((c) => !c.dormant).length, ready: mine.filter((c) => c.dormant && c.readyAt <= clock) };
      };
      for (const type of CREATURE_TYPES) {
        const T = CREATURES[type], K = T.pack, G = T.group || K?.size;
        if (T.packWith) continue;   // 紅炬（2026-12-14）：ひとりでは出ない。黑叉の群れに混ざって出る（下の mix）
        const { need, ready } = spare(type);
        if (need <= 0 || !ready.length) continue;
        // 群れに混ぜる魔物（黑叉の群れの紅炬。pack.mix）：足りない数と出せる入れ物
        const mixes = K?.mix ? Object.entries(K.mix).map(([mt, range]) => ({ range, ...spare(mt) })) : [];
        const mixAvail = mixes.reduce((sum, x) => sum + Math.max(0, Math.min(x.need, x.ready.length)), 0);
        // 群れで歩く種類（黑叉。2026-12-14）：倒されて減っても、足りない数と出せる数が群れの小さい方の数（size[0]）に届くまでは足さない
        //   （1 体だけでうろつかないように。混ぜる紅炬も数に入れる）
        if (K && Math.min(need, ready.length) + mixAvail < K.size[0]) continue;
        const size = G ? G[0] + Math.floor(rng.next() * (G[1] - G[0] + 1)) : 1;
        // 群れの顔ぶれ：先頭はこの種類。混ぜる魔物を range の数（足りなければ出せるだけ）、残りをこの種類で埋める
        const extra = [];
        for (const x of mixes) {
          const want = x.range[0] + Math.floor(rng.next() * (x.range[1] - x.range[0] + 1));
          extra.push(...x.ready.slice(0, Math.max(0, Math.min(x.need, x.ready.length, want))));
        }
        const own = Math.max(1, Math.min(need, ready.length, size - extra.length));
        const rest = [...ready.slice(1, own), ...extra];
        for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }   // 隊列の並びは混ぜる
        const members = [ready[0], ...rest];
        const lead = findSpot(type);
        if (!lead) continue;
        const pack = K ? ++packSeq : null;
        spawn(members[0], lead);
        if (K) { members[0].pack = pack; members[0].packRank = 0; }
        // 群れ（耕屍・黑叉と紅炬）：近くに並べる
        for (let i = 1, rank = 1; i < members.length; i++) {
          for (let k = 0; k < 8; k++) {
            const a = rng.next() * Math.PI * 2, r = between(1.6, 3.4);
            const x = lead.x + Math.cos(a) * r, z = lead.z + Math.sin(a) * r;
            const y = okSpot(x, z);
            if (y !== null) {
              spawn(members[i], { x, z, y, yaw: lead.yaw + between(-40, 40), field: lead.field });
              // 群れの住みかは先頭と同じ（歩き回る広さの真ん中）
              if (K) { members[i].pack = pack; members[i].packRank = rank++; members[i].home = { ...members[0].home }; }
              break;
            }
          }
        }
        break;   // 1 回に 1 組だけ
      }
    },
    /** 計算の試験用：すぐ出す（p.pack・p.packRank で群れに入れる） */
    spawnNow(c, p) {
      spawn(c, { y: floor(p.x, p.z), yaw: 0, ...p });
      if (p.pack != null) { c.pack = p.pack; c.packRank = p.packRank ?? 0; }
    },
  };
}
