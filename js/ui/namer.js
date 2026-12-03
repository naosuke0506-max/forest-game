// 名乘（名前を決める画面。2026-12-03。利用者の指示：ゲームに入った瞬間に名前を書かせ、設定でいつでも変えられるように）
//   初めて「入」を押した時（名前がまだ無い時）に出す（ui/lobby.js）。設定の「改名」からも開く（ui/settings.js）。
//   入れた名前は core/profile.js がこの端末に保存する。コントローラーだけでも決められるよう「隨意」（くじ）を置く
import { getName, setName, cleanName, randomName } from '../core/profile.js';
import { rubyIn } from './ruby.js';

let current = null;   // 開いている間の { resolve, required }

/**
 * 名前を決める画面を開く
 * @param {{ required?: boolean }} [o] required：止（変えずに戻る）を出さない（初めて入る時）
 * @returns {Promise<string|null>} 決めた名前（止を押したら null）
 */
export function askName({ required = false } = {}) {
  const box = document.getElementById('namer');
  const input = document.getElementById('namer-input');
  const err = document.getElementById('namer-err');
  if (!box || !input) return Promise.resolve(getName() || null);
  if (current) current.resolve(null);
  rubyIn(box, '[data-ruby]');
  input.value = getName();
  err.hidden = true;
  document.getElementById('namer-cancel').hidden = required;
  box.hidden = false;
  // 触って遊ぶ時は、すぐ書けるように（コントローラーの間は、画面のキーボードを勝手に出さない）
  if (!document.body.classList.contains('pad')) setTimeout(() => { try { input.focus({ preventScroll: true }); } catch { /* 出せなくてもよい */ } }, 60);
  return new Promise((resolve) => { current = { resolve, required }; });
}

function finish(v) {
  const c = current;
  current = null;
  document.getElementById('namer').hidden = true;
  document.getElementById('namer-input')?.blur();
  c?.resolve(v);
}

/** 画面のボタンを繋ぐ（起動の時に 1 回） */
export function setupNamer() {
  const input = document.getElementById('namer-input');
  const err = document.getElementById('namer-err');
  if (!input) return;
  const ok = () => {
    const n = cleanName(input.value);
    if (!n) { err.textContent = '名前を入れてください（「隨意」でくじでも決められます）'; err.hidden = false; return; }
    setName(n);
    finish(n);
  };
  document.getElementById('namer-ok').addEventListener('click', ok);
  document.getElementById('namer-dice').addEventListener('click', () => { input.value = randomName(); err.hidden = true; });
  document.getElementById('namer-cancel').addEventListener('click', () => { if (current && !current.required) finish(null); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); }   // 日本語の変換を決める Enter では閉じない
    e.stopPropagation();   // 書いている間は、試合のキー（W A S D など）にしない
  });
  input.addEventListener('keyup', (e) => e.stopPropagation());
  input.addEventListener('input', () => { err.hidden = true; });
}
