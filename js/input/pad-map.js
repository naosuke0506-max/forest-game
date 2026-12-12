// コントローラーの割り当て（2026-12-03。利用者の指示：設定でボタンの配置を替えられて、保存できるように）
//   どの操作をどのボタンに置くかを、この端末に保存する（localStorage。保存できない環境でも、初めの割り当てで動く）。
//   読むのは input/gamepad.js（試合の操作）・ui/pad-hud.js（右下の札のボタンの印）・ui/tutor-panel.js（教練の文）・ui/pad-remap.js（設定の欄）。
//   替えられないもの：オプション（設定・長押しで視點。替えると設定を開けなくなる）と、選ぶ画面の十字キー・○（押す）・×（戻る）。
//   クリエイトと PS ボタンは iPad が使う（画面の写真・ホーム）ので使わない。

/** ボタンの番号（Gamepad API の standard の並び） */
export const BTN = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, create: 8, options: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };
/** 割り当てに使えるボタン（設定の「押したボタンにする」の画面の並び） */
export const BUTTONS = [0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15];
const SHORT = { 0: '×', 1: '○', 2: '□', 3: '△', 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2', 9: 'オプション', 10: 'L3', 11: 'R3', 12: '↑', 13: '↓', 14: '←', 15: '→' };
const LONG = { 12: '十字キー↑', 13: '十字キー↓', 14: '十字キー←', 15: '十字キー→' };
const CLS = { 0: 'cross', 1: 'circle', 2: 'square', 3: 'triangle' };
/** 同時押し（必殺の L3＋R3）は「10+11」と書く */
export const CHORD = '10+11';
const parts = (k) => (typeof k === 'string' ? k.split('+').map(Number) : [k]);

/**
 * 替えられる操作（設定の欄の並び）。kind：held＝押している間・press＝押した時・taphold＝短く押す／長く押すで別の事・stance＝屈身
 * name は漢字（ボタンの名前と同じ）、sub は今の言葉の添え書き
 */
export const ACTIONS = [
  { id: 'attack', name: '攻擊', sub: '攻撃・致命・背刺', kind: 'held' },
  { id: 'guard', name: '防禦', sub: '押している間、楯で守る', kind: 'held' },
  { id: 'heavy', name: '薙拂', sub: '巖嶽槍王の強い攻撃・耕屍の強擊', kind: 'held' },
  { id: 'cast', name: '奇跡', sub: '天啓聖者の奇跡を唱える', kind: 'held' },
  { id: 'dodge', name: '迴避・疾驅', sub: '短く押す＝避ける・長く押す＝全速力', kind: 'taphold' },
  { id: 'context', name: '動作・搜索', sub: '短く押す＝隠れる・扉・梯子など・長く押す＝探す', kind: 'taphold' },
  { id: 'stance', name: '屈身', sub: '押す＝しゃがむ・長く押す＝伏せる', kind: 'stance' },
  { id: 'control', name: '操', sub: '属性を操る技・誦屍の召喚', kind: 'held' },
  { id: 'ult', name: '必殺', sub: '必殺技を出す・耕屍の拘束・誦屍の呪詛・鎖童の縛鎖（同時押しにもできる）', kind: 'press', chord: true },
  { id: 'lock', name: '捕捉', sub: '近くの敵に狙いを合わせる', kind: 'press' },
  { id: 'lantern', name: '點燈', sub: '腰の角灯を灯す・消す', kind: 'press' },
  { id: 'switchW', name: '持替', sub: '天翔弓聖の弓と短劍を持ち替える', kind: 'press' },
  { id: 'swap', name: '替', sub: '奇跡を次へ替える', kind: 'press' },
  { id: 'swapBack', name: '前替', sub: '奇跡を前へ戻す', kind: 'press' },
];
export const ACTION = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

/** 初めの割り当て（2026-12-03 に利用者が決めた分と、Claude の案を 2026-12-04 に利用者が了承した分。gamepad.js の頭の注釈） */
export const DEFAULT_MAP = {
  attack: [5], guard: [4], heavy: [7], cast: [6], dodge: [0], context: [1], stance: [2], control: [3],
  ult: [CHORD], lock: [11], lantern: [10], switchW: [14, 15], swap: [13], swapBack: [12],
};

const KEY = 'forest-game.padmap';
const listeners = new Set();
let map = load();

function clone(m) { return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, [...v]])); }
/** 保存した割り当てを読む（壊れていたら・足りない操作があれば初めの割り当てで埋める） */
function load() {
  const m = clone(DEFAULT_MAP);
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* 読めなければ初めの割り当て */ }
  if (saved && typeof saved === 'object') {
    const okKey = (k) => (k === CHORD) || BUTTONS.includes(k);
    for (const a of ACTIONS) {
      const v = saved[a.id];
      if (Array.isArray(v) && v.every(okKey)) m[a.id] = v.filter((k, i) => v.indexOf(k) === i);
    }
    // 同じボタンが 2 つの操作に入っていたら（手で書き換えた時など）、初めの割り当てに戻す
    const seen = new Set();
    for (const a of ACTIONS) for (const k of m[a.id]) { if (seen.has(k)) return clone(DEFAULT_MAP); seen.add(k); }
  }
  return m;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(map)); } catch { /* 保存できなくても続ける */ }
  for (const fn of listeners) fn(map);
}

/** 今の割り当て（操作 → ボタンの並び。空の並び＝まだ無い） */
export const padMap = () => map;
export const keysOf = (action) => map[action] || [];
/** 割り当てが変わった時（設定で替えた・初期に戻した） */
export function onPadMap(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** ボタン 1 つ（または同時押し）の短い印：×・R1・↓・L3＋R3 */
export function keyLabel(k, long = false) {
  if (typeof k === 'string') return parts(k).map((i) => SHORT[i]).join('＋');
  return (long && LONG[k]) || SHORT[k] || '?';
}
/** 印の色（PS の形の色。css の .pc-key.circle など） */
export const keyClass = (k) => (typeof k === 'number' ? CLS[k] || '' : '');
/** 操作の印（ボタンが 2 つある時は「← / →」、無い時は「—」） */
export function actionLabel(action, long = false) {
  const ks = keysOf(action);
  return ks.length ? ks.map((k) => keyLabel(k, long)).join(' / ') : '—';
}
export const actionClass = (action) => keyClass(keysOf(action)[0]);

/**
 * 操作をボタン（または CHORD）に置く。そのボタンを使っていた操作は、置いた操作が前に使っていたボタンへ移る（入れ替え）。
 * 前のボタンが同時押しで、移る操作が同時押しにできない時は、移る操作は「まだ無い」になる（設定の欄に赤く出る）
 */
export function assign(action, key) {
  const def = ACTION[action];
  if (!def || (key === CHORD && !def.chord) || (key !== CHORD && !BUTTONS.includes(key))) return false;
  const old = [...keysOf(action)];
  if (old.length === 1 && old[0] === key) return false;
  for (const a of ACTIONS) {
    if (a.id === action || !map[a.id].includes(key)) continue;
    map[a.id] = map[a.id].filter((k) => k !== key);
    if (map[a.id].length) continue;   // ほかのボタンが残っている（持替の ← / → の片方を取られた）
    const give = old.find((k) => k !== key && (k !== CHORD || a.chord));
    if (give !== undefined) map[a.id] = [give];
  }
  map[action] = [key];
  // 前に使っていたボタンのうち、ほかの操作へ渡さなかった物は空く
  save();
  return true;
}
/** 初めの割り当てに戻す */
export function resetPadMap() { map = clone(DEFAULT_MAP); save(); }
/** 初めの割り当てのままか */
export function isDefaultMap() {
  return ACTIONS.every((a) => JSON.stringify(map[a.id]) === JSON.stringify(DEFAULT_MAP[a.id]));
}
/** そのボタンに置いてある操作（無ければ null。同時押しの片方のボタンは数えない） */
export function actionOn(key) {
  return ACTIONS.find((a) => keysOf(a.id).includes(key))?.id ?? null;
}
/** 同時押しに使っているボタン（gamepad.js が、そのボタンの押した事を少し待つ） */
export function chordButtons() {
  const s = new Set();
  for (const a of ACTIONS) for (const k of keysOf(a.id)) if (typeof k === 'string') for (const i of parts(k)) s.add(i);
  return s;
}
export { parts as keyParts };

/** 押したボタンを拾っている間（設定の「押したボタンにする」の画面）。gamepad.js はこの間、ボタンを使わない */
export const padCapture = { on: false };
