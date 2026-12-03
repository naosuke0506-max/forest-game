// 自分の名前（2026-12-03。利用者の指示：ゲームに入った時に名前を書かせ、設定でいつでも変えられるように）
//   この端末に保存する（localStorage。保存できない環境では、このタブの間だけ覚える）。
//   使う所：マルチの名簿と試合の顔ぶれ（net/lobby.js・net/net-host.js。ほかの人の画面に出る名前）。自分の画面では今までどおり「汝」

const KEY = 'forest-game.name';
export const NAME_MAX = 12;
let memo = null;   // 保存できない時の、このタブの間の名前

/**
 * 名前として使える形にする（前後の空白を取る・続いた空白を 1 つに・画面を壊す記号と見えない文字を外す・12 文字まで）。
 * ほかの人から届いた名前にも使う（届いた文字をそのまま画面に書かない）
 */
export function cleanName(s) {
  if (typeof s !== 'string') return '';
  const t = s.normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>&"'`\\]/g, '')
    .replace(/\s+/g, ' ').trim();
  return [...t].slice(0, NAME_MAX).join('');
}

/** 保存した名前（無ければ ''） */
export function getName() {
  let v = memo;
  try { v = localStorage.getItem(KEY) ?? memo; } catch { /* 読めなければ、このタブの間の名前 */ }
  return cleanName(v || '');
}
export const hasName = () => getName() !== '';
/** 名前を保存する（使えない名前なら false） */
export function setName(s) {
  const n = cleanName(s);
  if (!n) return false;
  memo = n;
  try { localStorage.setItem(KEY, n); } catch { /* 保存できなくても、このタブの間は使う */ }
  window.dispatchEvent(new CustomEvent('namechange', { detail: n }));
  return true;
}

// くじで決める名前（「隨意」）：上と下を組み合わせる（武器や英雄の名前と重ならない字を選んだ）
const HEAD = ['朔', '霧', '颯', '雪', '楓', '柊', '暁', '宵', '茜', '鴉', '翠', '凪', '樫', '蓮', '鶫', '椿'];
const TAIL = ['丸', '之介', '太', '丞', '彦', '乃', '音', '葉', '也', '斗', '兵衛', '左'];
export function randomName() {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  return pick(HEAD) + pick(TAIL);
}
