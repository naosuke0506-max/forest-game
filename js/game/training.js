// 訓練場（2026-12-12。利用者の指示「チェインカウンターや、難しい条件もすぐに可能とする」。docs/DESIGN.md の「訓練場」）：
//   計算だけ（PlayCanvas に依存しない）。相手を選ぶ・相手の動き・相手を崩す・自分の溜まりを満タンにする・連鎖（続けて当てた数）を数える。
//   画面の板は ui/training-panel.js、相手を入れ替える・置くのは match-session.js の「訓練場」
import { TRAINING, CHARACTERS, CREATURES, ELEMENT_KINDS, ULTIMATES, AILMENTS } from './data.js';

/** 相手に選べる英雄（6 人）と魔物（操作できる 7 体） */
export const TRAIN_HEROES = Object.keys(CHARACTERS);
export const TRAIN_BEASTS = Object.keys(CREATURES).filter((k) => CREATURES[k].play);

/**
 * 相手の動き。hero：英雄の時に使えるか、beast：魔物の時に使えるか
 *   still：立つだけ（向きも変えない）・guard：こちらを向いて楯・武器で受ける・attack：こちらへ来て攻める（英雄は弱い一撃を時々）・fight：本気で戦う（bot・魔物の考え）
 */
export const TRAIN_ROLES = [
  { id: 'still', name: '不動', sub: '立つだけ', hero: true, beast: true },
  { id: 'guard', name: '防禦', sub: '受けて防ぐ', hero: true, beast: false },
  { id: 'attack', name: '攻擊', sub: '時々打つ', hero: true, beast: false },
  { id: 'fight', name: '實戰', sub: '本気で戦う', hero: true, beast: true },
];

// 状態異常の短い添え書き（今の言葉）
const STATE_SUB = { water: '濡れて遅い', earth: '重くて転ぶ', wind: 'よろめく', holy: '目がくらむ', fire: '燃える', thunder: 'しびれて無防備', bleed: '血が噴く', curse: '英雄だけ' };
/**
 * 相手の状態（崩す）。break：崩し（2 秒無防備＝致命を入れられる）・back：背を向けさせる（背刺。動きは「不動」になる）・
 * ほかは状態異常を 100% にする（game/combat.js の trainState）。curse は英雄だけ
 */
export const TRAIN_STATES = [
  { id: 'break', name: '無防備', sub: '致命が入る' },
  { id: 'back', name: '背向', sub: '背を向ける' },
  ...['water', 'earth', 'wind', 'holy', 'fire', 'thunder', 'bleed', 'curse'].map((id) => ({ id, name: AILMENTS[id], sub: STATE_SUB[id] })),
];

/** 自分の属性（纏・操に使う。魔物は null） */
export const elementOfChar = (char) => ULTIMATES[char]?.element || null;
export const elementName = (char) => ELEMENT_KINDS[elementOfChar(char)]?.name || '';

/**
 * 自分の溜まりを満タンにする：体力・スタミナ・必殺技（1 回）・操の待ち時間・奇跡の待ち時間・氣力（魔物）
 * @param {object} f 自分
 */
export function refill(f) {
  if (!f?.alive) return;
  f.stats.hp = f.stats.maxHp;
  f.stamina = f.stats.maxStamina;
  f.staminaDelay = 0;
  if (!f.creature) f.ultLeft = Math.max(1, f.ultLeft ?? 0);
  if (f.ctrl) f.ctrl.cool = 0;
  if (f.miracle?.cool) for (const k in f.miracle.cool) f.miracle.cool[k] = 0;
  const E = f.creature ? CREATURES[f.creature]?.energy : null;
  if (E) f.energy = E.max;
}

/**
 * 連鎖（続けて当てた数。利用者が選んだ「連続で当てた数を数える」）：自分（と自分が呼んだ屍）の一撃が、前の一撃から TRAINING.chain 秒の内に
 * 当たると 1 つ増える。受けられた（楯・武器で防がれた）・自分が打たれた・間が空いた所で切れる。燃える・血が噴く間の少しずつの傷は数えない
 * @param {object} me 自分
 * @param {{ on: Function }} combat 出来事（hit・spared）
 */
export function createChain(me, combat) {
  const S = { count: 0, damage: 0, best: 0, idle: Infinity, shown: 0, lastCount: 0, lastDamage: 0, broke: '' };
  const listeners = [];
  const emit = (type) => listeners.forEach((fn) => fn(type, S));
  const mine = (a) => !!a && (a === me || (a.master != null && a.master === me.id));
  // 数えない傷：少しずつ減る傷（燃える・地面の火）・血が噴く・一撃に添えて出る属性の傷（纏・淨炎）。傷の合計にだけ足す
  const SLIP = new Set(['burn', 'grass', 'bleed', 'flame', 'enchant']);
  function end(why) {
    if (S.count <= 0) return;
    S.lastCount = S.count; S.lastDamage = S.damage; S.broke = why;
    S.count = 0; S.damage = 0;
    S.shown = TRAINING.chainShow;
    emit('end');
  }
  function add(amount) {
    if (S.idle > TRAINING.chain) { S.count = 0; S.damage = 0; }
    S.count++;
    S.damage += amount || 0;
    S.idle = 0;
    S.shown = 0;
    if (S.count > S.best) S.best = S.count;
    emit('hit');
  }
  combat.on('hit', ({ attacker, target, amount, guarded, kind }) => {
    if (target === me) { if (!guarded && amount > 0) end('hurt'); return; }
    if (!mine(attacker) || !target || target === attacker) return;
    if (SLIP.has(kind)) { S.damage += S.count > 0 ? amount || 0 : 0; return; }
    if (guarded) { end('guard'); return; }
    add(amount);
  });
  // 倒れない相手（deathless）への、倒れるはずだった一撃
  //   （ふつうの傷で体力が尽きた時は hit で数え終えている＝counted）
  combat.on('spared', ({ attacker, target, amount, counted }) => { if (!counted && target !== me && mine(attacker)) add(amount); });
  return {
    get state() { return S; },
    on(fn) { listeners.push(fn); },
    update(dt) {
      if (S.count > 0) { S.idle += dt; if (S.idle > TRAINING.chain) end('time'); }
      else if (S.shown > 0) S.shown = Math.max(0, S.shown - dt);
    },
    /** 最高を 0 に戻す */
    reset() { S.best = 0; S.count = 0; S.damage = 0; S.shown = 0; S.lastCount = 0; emit('reset'); },
  };
}
