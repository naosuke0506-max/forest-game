// 試合・教練から待機画面（大廳）へ戻る。訓練場へ入る（2026-12-12）。
//   試合の後片付け（人物の模型・音・画面の部品など）を 1 つずつ戻す仕組みはまだ無いので、ページを読み込み直して、
//   題の画面を飛ばして大廳から始める（読み込み直す前に「大廳へ戻る」と印を付けておく。印はこのタブの中だけ）。
//   利用者の指示（2026-11-14）：教練をクリアしたら自動的に待機画面に戻る／教練中でも設定から退出できる
//   訓練場（利用者の指示 2026-12-12「訓練場は通常のマップではなくただの訓練場です」）：森の代わりに訓練場（world/arena.js）を作るので、
//   「訓練場へ」と、使う人物（英雄か魔物）を印にして読み込み直す。読み込み直した後は、題の画面も大廳も飛ばして、すぐ訓練場から始める
const KEY = 'forest-game.resume';

let mark;   // 読み込んだ時の印（1 回だけ読んで消す）：null・{ to: 'hall' }・{ to: 'arena', char, creature }
function readMark() {
  if (mark !== undefined) return mark;
  mark = null;
  try {
    const v = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (v === 'hall') mark = { to: 'hall' };
    else if (v) { const m = JSON.parse(v); if (m?.to === 'arena' && typeof m.char === 'string') mark = { to: 'arena', char: m.char, creature: typeof m.creature === 'string' ? m.creature : null }; }
  } catch { mark = null; }
  return mark;
}

function reload(value) {
  try { sessionStorage.setItem(KEY, value); } catch { /* 印を付けられなくても、読み込み直せば題の画面から始まる */ }
  const el = document.getElementById('returning');
  if (el) el.hidden = false;
  setTimeout(() => location.reload(), 350);   // 暗くなってから読み込み直す
}

/** 大廳へ戻る：画面を暗くして、読み込み直す */
export function returnToHall() { reload('hall'); }

/**
 * 訓練場へ入る：画面を暗くして、訓練場を作るように読み込み直す
 * @param {{ char: string, creature?: string|null }} who 使う英雄（魔物を操作する時は、その魔物も）
 */
export function enterArena(who) { reload(JSON.stringify({ to: 'arena', char: who.char, creature: who.creature || null })); }

/** 読み込み直した後：題の画面を飛ばすか（大廳へ戻った・訓練場へ入った） */
export function takeResume() { return !!readMark(); }

/** 読み込み直した後：訓練場から始めるなら { char, creature }、そうでなければ null */
export function arenaMark() { const m = readMark(); return m?.to === 'arena' ? m : null; }
