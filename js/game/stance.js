// 姿勢（計算だけ）：立つ・しゃがむ・伏せる。人間も bot も同じ決まりで動く
//   押す（tap）：立っている → しゃがむ、しゃがんでいる → 立つ、伏せている → 起き上がる
//   長押し（hold）：伏せる（少し時間がかかり、その間は動けない）。起き上がるのも同じ
//   しゃがんでいて攻撃・左手・回避を押すと、すぐ立って、そのまま動く。伏せているときは、まず起き上がる（その押下では何もしない）
//   隠れる・見つかる・倒れるなどで、立った姿勢に戻る
import { STANCES, STANCE_TIME, SWIM, CREATURES } from './data.js';

/** 戦う人に姿勢の記録を付ける */
export function initStance(f) {
  f.stance = 'stand';     // 今の姿勢
  f.stanceTo = null;      // 移っている途中の姿勢（伏せる・起き上がる）
  f.stanceT = 0;          // 移り終わるまでの残り時間
}

/** 姿勢を変える */
export function setStance(f, want) {
  if (!f.alive || f.hidden || f.helpless > 0) return;
  if (want !== 'stand' && f.waterDepth > 0.35) return;   // 水の中ではしゃがめない・伏せられない
  const now = f.stanceTo || f.stance;
  if (want === now) return;
  // 伏せる・伏せから起き上がるのは時間がかかる。しゃがむ・立つはすぐ
  if (want === 'prone' || now === 'prone' || f.stance === 'prone') {
    f.stanceTo = want;
    f.stanceT = want === 'prone' ? STANCE_TIME.down : STANCE_TIME.up;
    return;
  }
  f.stance = want; f.stanceTo = null; f.stanceT = 0;
}

/** ボタン：押した（tap）・長押しした（hold） */
export function stanceButton(f, kind) {
  const now = f.stanceTo || f.stance;
  if (kind === 'hold') setStance(f, 'prone');
  else setStance(f, now === 'stand' ? 'crouch' : 'stand');
}

/** すぐ立った姿勢に戻す（隠れた・見つかった・倒れた・出現） */
export function resetStance(f) { f.stance = 'stand'; f.stanceTo = null; f.stanceT = 0; }

/** 毎フレーム：移っている途中の姿勢を進める */
export function updateStance(f, dt) {
  if (f.stanceT > 0) {
    f.stanceT -= dt;
    if (f.stanceT <= 0) { f.stance = f.stanceTo; f.stanceTo = null; f.stanceT = 0; }
  }
}

/** 今、動けるか（伏せる・起き上がる途中は動けない） */
export const canMove = (f) => !(f.stanceT > 0);
/** 歩く速さの倍率（走れない姿勢は、歩きの速さまで） */
export const stanceSpeed = (f) => (f.stanceT > 0 ? 0 : STANCES[f.stance || 'stand'].speed);
/** 走れるか（立っていて、息が切れていない。川の深めの所では走れない。息切れは game/combat.js のスタミナ） */
// 重（地の状態異常）の間は走れない。クリーチャーを操作している間（教練の耕屍・③ の 1 號藥）も走れない（2026-12-05。利用者の指示：耕屍は走れない）
// 魔物（2026-12-05）：走れるのは run が 1 より大きいもの（鎖童＝四つ足で這い走る）だけ。耕屍・誦屍・斧屍は走れない（利用者の指示）
export const canRun = (f) => (f.stance || 'stand') === 'stand' && !(f.stanceT > 0) && !f.winded && !(f.waterDepth > SWIM.noRun) && !(f.heavy > 0)
  && !(f.creature && !(CREATURES[f.creature]?.run > 1));

/**
 * 目と体の高さ（伏せる・起き上がる途中は、間を取る）
 * @returns {{ eye: number, height: number, prone: number }} prone：伏せている割合（0〜1。体が横になっている度合い）
 */
export function stanceShape(f) {
  const a = STANCES[f.stance || 'stand'];
  // 形の決まった体（籠屍。2026-12-07。CREATURES の shape）：目と体の高さはいつも同じ
  const S = f.creature && CREATURES[f.creature]?.shape;
  if (S) return { eye: S.eye, height: S.height, prone: 0 };
  // 小さい体（クリーチャーの鎖童など。f.size）：目の高さと体の高さを縮める（姿勢は変えない）
  if (f.size && f.size !== 1) return { eye: a.eye * f.size, height: a.height * f.size, prone: 0 };
  if (!(f.stanceT > 0)) return { eye: a.eye, height: a.height, prone: f.stance === 'prone' ? 1 : 0 };
  const b = STANCES[f.stanceTo];
  const total = f.stanceTo === 'prone' ? STANCE_TIME.down : STANCE_TIME.up;
  const k = 1 - f.stanceT / total;
  const lerp = (x, y) => x + (y - x) * k;
  const pa = f.stance === 'prone' ? 1 : 0, pb = f.stanceTo === 'prone' ? 1 : 0;
  return { eye: lerp(a.eye, b.eye), height: lerp(a.height, b.height), prone: lerp(pa, pb) };
}
