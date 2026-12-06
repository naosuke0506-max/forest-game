// 自分のまばたき（2026-12-05。利用者の指示「全キャラ共通でまばたきを追加し、一瞬画面が真っ暗になるように」「疲れると多い」）。
//   上下のまぶたが一瞬で閉じて真っ暗になり、すぐ開く。いつ・どれだけ閉じるかは game/blink.js（bot・クリーチャーと同じ決まり）。
//   まぶたは CSS の動き（.blink.on）で動かす（フレームが遅い時も、閉じて開くのが抜けないように）。
//   画面の部品（#hud）より下に置く＝ボタン・地図・体力の板は見えたまま（3D の世界だけが暗くなる）。?blink=0 で出さない（撮る試験用）
import { stepBlink, tiredOf } from '../game/blink.js';

export function createBlinkScreen() {
  const off = new URLSearchParams(location.search).get('blink') === '0';
  const el = document.createElement('div');
  el.className = 'blink';
  el.innerHTML = '<i class="bl-lid top"></i><i class="bl-lid bot"></i>';
  document.body.appendChild(el);
  const s = { t: 0, next: null, dur: 0 };
  let was = false;
  return {
    /**
     * @param {number} dt
     * @param {boolean} awake まばたきしてよい時（試合が動いていて、生きていて、必殺技・致命攻撃の演出の外）
     * @param {{ stamina: number, stats?: { maxStamina: number } }} me
     */
    update(dt, awake, me) {
      if (off || !awake) { s.t = 0; was = false; return; }
      const shut = stepBlink(s, dt, tiredOf(me.stamina, me.stats?.maxStamina));
      if (shut && !was) {
        el.classList.remove('on');
        void el.offsetWidth;   // 動きを始めから流し直す
        el.style.setProperty('--bl', `${s.dur.toFixed(3)}s`);
        el.classList.add('on');
      }
      was = shut;
    },
    /** 今、閉じているか（試験用） */
    get shut() { return s.t > 0; },
    dispose() { el.remove(); },
  };
}
