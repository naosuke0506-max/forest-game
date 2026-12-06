// まばたき（2026-12-05。利用者の指示「全キャラ共通でまばたきを追加し、一瞬画面が真っ暗になるように」「自動で相手の目にも、疲れると多い」）。
//   計算だけ（PlayCanvas に依存しない）。数は data.js の BLINK。
//   人が動かす体（自分・マルチのほかの人）は、その人の画面が一瞬真っ暗になる（ui/blink.js がこの stepBlink で決める）。
//   bot・クリーチャーは試合の計算（game/combat.js）で同じくまばたきし、閉じている間は目で気づけない（game/senses.js の canSee）
import { BLINK, COMBAT } from './data.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, u) => a + (b - a) * u;

/** 疲れ（0＝ふだん 〜 1＝疲れきり）：スタミナの割合から */
export function tiredOf(stamina, max = COMBAT.maxStamina) {
  const r = max > 0 ? stamina / max : 1;
  return clamp01((BLINK.fresh - r) / (BLINK.fresh - BLINK.spent));
}

/** 次のまばたきまでの秒（疲れているほど短い） */
function gapOf(tired, rand) {
  const lo = lerp(BLINK.every[0], BLINK.tired[0], tired), hi = lerp(BLINK.every[1], BLINK.tired[1], tired);
  return lo + (hi - lo) * rand();
}

/**
 * まばたきを進める。s = { t：閉じている残り秒, next：次までの秒, dur：今の閉じる長さ }（中身はここが決める）
 * @returns {boolean} 今、目を閉じているか
 */
export function stepBlink(s, dt, tired = 0, rand = Math.random) {
  if (s.t > 0) {
    s.t -= dt;
    if (s.t > 0) return true;
    s.t = 0;
    s.next = gapOf(tired, rand);
    return false;
  }
  // 初めは間のどこかから（みんなが同じ時にまばたきしないように）
  if (s.next == null) s.next = gapOf(tired, rand) * rand();
  // 急に疲れた：残りが疲れた時の間より長ければ、縮める
  const cap = lerp(BLINK.every[1], BLINK.tired[1], tired);
  if (s.next > cap) s.next = cap * rand();
  s.next -= dt;
  if (s.next > 0) return false;
  s.dur = s.t = lerp(BLINK.time, BLINK.tiredTime, tired);
  return true;
}

/** 試合の体のまばたき（bot・クリーチャー。f._blink はこの iPad だけの覚え＝マルチで送らない） */
export function blinkFighter(f, dt, rand = Math.random) {
  const s = f._blink || (f._blink = { t: 0, next: null, dur: 0 });
  return stepBlink(s, dt, tiredOf(f.stamina ?? COMBAT.maxStamina, f.stats?.maxStamina ?? COMBAT.maxStamina), rand);
}

/** 今、目を閉じているか */
export const blinking = (f) => (f._blink?.t || 0) > 0;
