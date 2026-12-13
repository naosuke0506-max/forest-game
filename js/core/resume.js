// 試合・教練から待機画面（大廳）へ戻る。訓練場へ入る（2026-12-12）。
//   試合の後片付け（人物の模型・音・画面の部品など）を 1 つずつ戻す仕組みはまだ無いので、ページを読み込み直して、
//   題の画面を飛ばして大廳から始める（読み込み直す前に「大廳へ戻る」と印を付けておく。印はこのタブの中だけ）。
//   利用者の指示（2026-11-14）：教練をクリアしたら自動的に待機画面に戻る／教練中でも設定から退出できる
//   訓練場（利用者の指示 2026-12-12「訓練場は通常のマップではなくただの訓練場です」）：森の代わりに訓練場（world/arena.js）を作るので、
//   「訓練場へ」と、使う人物（英雄か魔物）を印にして読み込み直す。読み込み直した後は、題の画面も大廳も飛ばして、すぐ訓練場から始める
//   訓練場の中で自分の人物を替える時（2026-12-12。利用者の指示「訓練場ではなんのキャラか選ばずに入れるようにして、入ってから具でいつでも変えれるように」）も、
//   同じく読み込み直す。その時は、相手・相手の動き・常滿などの選んでいた物（keep）も印に入れて、読み込み直した後に戻す
const KEY = 'forest-game.resume';
const SELF_KEY = 'forest-game.arena-self';   // 訓練場で最後に使った人物（この端末に残す。次に入る時は、選ばずにこの人物で入る）

let mark;   // 読み込んだ時の印（1 回だけ読んで消す）：null・{ to: 'hall' }・{ to: 'arena', char, creature, keep }
function readMark() {
  if (mark !== undefined) return mark;
  mark = null;
  try {
    const v = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (v === 'hall') mark = { to: 'hall' };
    else if (v) {
      const m = JSON.parse(v);
      if (m?.to === 'arena' && typeof m.char === 'string') mark = { to: 'arena', char: m.char, creature: typeof m.creature === 'string' ? m.creature : null, keep: cleanKeep(m.keep) };
    }
  } catch { mark = null; }
  return mark;
}

function reload(value, text = '') {
  try { sessionStorage.setItem(KEY, value); } catch { /* 印を付けられなくても、読み込み直せば題の画面から始まる */ }
  const el = document.getElementById('returning');
  if (el) { if (text) el.querySelector('p').textContent = text; el.hidden = false; }
  setTimeout(() => location.reload(), 350);   // 暗くなってから読み込み直す
}

/** 大廳へ戻る：画面を暗くして、読み込み直す */
export function returnToHall() { reload('hall'); }

/** 訓練場の選んでいた物（読み込み直しても残す）：形の合う物だけ通す */
function cleanKeep(k) {
  if (!k || typeof k !== 'object') return null;
  return {
    foe: typeof k.foe === 'string' && /^(hero|beast):[a-z]+$/.test(k.foe) ? k.foe : null,
    role: typeof k.role === 'string' && /^[a-z]+$/.test(k.role) ? k.role : null,
    full: !!k.full, enchant: !!k.enchant, control: !!k.control,
    best: Number.isFinite(k.best) ? Math.max(0, Math.min(999, Math.floor(k.best))) : 0,
  };
}

/**
 * 訓練場へ入る：画面を暗くして、訓練場を作るように読み込み直す。使った人物は、この端末に覚えておく（次は選ばずに入る）
 * @param {{ char: string, creature?: string|null, keep?: object }} who 使う英雄（魔物を操作する時は、その魔物も）・訓練場の中で選んでいた物
 */
export function enterArena(who) {
  try { localStorage.setItem(SELF_KEY, JSON.stringify({ char: who.char, creature: who.creature || null })); } catch { /* 覚えられなくても入れる */ }
  reload(JSON.stringify({ to: 'arena', char: who.char, creature: who.creature || null, keep: who.keep || null }), '訓練場へ…');
}

/** 訓練場で最後に使った人物（無ければ null）：{ char, creature } */
export function lastArenaSelf() {
  try {
    const m = JSON.parse(localStorage.getItem(SELF_KEY) || 'null');
    if (m && typeof m.char === 'string') return { char: m.char, creature: typeof m.creature === 'string' ? m.creature : null };
  } catch { /* 読めない時は覚えていない扱い */ }
  return null;
}

/** 読み込み直した後：題の画面を飛ばすか（大廳へ戻った・訓練場へ入った） */
export function takeResume() { return !!readMark(); }

/** 読み込み直した後：訓練場から始めるなら { char, creature, keep }、そうでなければ null */
export function arenaMark() { const m = readMark(); return m?.to === 'arena' ? m : null; }
