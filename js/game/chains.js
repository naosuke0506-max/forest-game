// 連擊の段の数え方（2026-12-28 の 2 回目。利用者が決めた「ちがう種類を 1 回挟むと 1 段飛ばす」。docs/DESIGN.md の「英雄の戰い方の作り直し」）。
//   計算だけ（PlayCanvas に依存しない）。種類は n（通常）・h（強）・s（副）。
//   種類ごとに「最後に出した段」と「その後にほかの種類を何回出したか（gap）」を覚える：
//     gap 0（同じ種類を続けた）→ 次の段 / gap 1（ちがう種類を 1 回だけ挟んだ）→ 1 段飛ばし（前の段 ＋ 2）/ gap 2 以上 → 1 段目
//     段の数を越えたら 1 段目。つなぐ時間を過ぎる・回避・防禦・特殊攻撃・ひるむと、全部忘れて 1 段目から（reset）
//   例：通常・強・通常 → 通常 1・強 1・通常 3 ／ 通常・強・強・通常 → 通常 1・強 1・強 2・通常 1 ／ 通常・副・通常・副・通常 → 1・1・3・3・5
//   コンボ（決まった順）：その連擊で出した段の並びの終わりが、コンボを 1 段目から押した時の段の並びと同じなら、締めの効き目を付ける
import { CHAIN } from './kits.js';

const LEN = { n: 5, h: 3, s: 3 };

/** 新しい連擊の覚え（f._chain） */
export function newChain() { return { last: {}, gap: {}, seq: [], until: -1 }; }

/** 覚えを消す（1 段目から） */
export function resetChain(f) { if (f._chain) { f._chain.last = {}; f._chain.gap = {}; f._chain.seq = []; f._chain.until = -1; } }

/** 次に kind を押した時に出る段（0 から数える）。now：試合の時計（覚えがつなぐ時間を過ぎていれば 1 段目） */
export function nextStep(f, kind, now, len = LEN[kind]) {
  const C = f._chain;
  if (!C || now > C.until || C.last[kind] == null) return 0;
  const g = C.gap[kind] ?? 0;
  if (g >= 2) return 0;
  const s = C.last[kind] + 1 + g;   // gap 0 → 次の段、gap 1 → 1 段飛ばし
  return s >= len ? 0 : s;
}

/**
 * kind の i 段目を出した（技を始めた時）。覚えを進め、出した段の並びを返す
 * @param {number} until つなげる時計の時刻（技を始めた時刻 ＋ 動きの長さなど。次に押すのがこれより遅ければ 1 段目から）
 */
export function noteStep(f, kind, i, now, until) {
  const C = (f._chain ||= newChain());
  if (now > C.until) { C.last = {}; C.gap = {}; C.seq = []; }
  for (const k of Object.keys(C.last)) if (k !== kind) C.gap[k] = (C.gap[k] ?? 0) + 1;
  C.last[kind] = i;
  C.gap[kind] = 0;
  C.seq.push(kind + i);
  if (C.seq.length > 8) C.seq.shift();
  C.until = until;
  return C.seq;
}

/** つなげる時刻：技の chain（次の段へ移れる時刻）から CHAIN.window 秒。動きの終わりからも CHAIN.after 秒は続けられる */
export const chainUntil = (start, T) => start + Math.max((T.chain ?? T.time ?? 0.5) + CHAIN.window, (T.time ?? 0.5) + CHAIN.after);

/** コンボの押す順（'nsnsn'）を、1 段目から押した時に出る段の並びにする（['n0', 's0', 'n2', 's2', 'n4']） */
export function comboSteps(seq) {
  const f = {};
  let t = 0;
  const out = [];
  for (const k of seq) {
    const i = nextStep(f, k, t);
    out.push(k + i);
    noteStep(f, k, i, t, t + 10);
    t += 1;
  }
  return out;
}

/** 出した段の並び（noteStep の返り値）の終わりで、締めになるコンボ（無ければ null） */
export function comboDone(seq, combos) {
  if (!combos) return null;
  for (const c of combos) {
    const want = (c._steps ||= comboSteps(c.seq));
    if (seq.length < want.length) continue;
    let ok = true;
    for (let i = 0; i < want.length && ok; i++) ok = seq[seq.length - want.length + i] === want[i];
    if (ok) return c;
  }
  return null;
}

/** 今の段の点の出し方（画面。match-session.js）：最後に出した種類と段・つないでいられるか */
export function chainShow(f, now) {
  const C = f?._chain;
  if (!C || now > C.until || !C.seq.length) return null;
  const last = C.seq[C.seq.length - 1];
  const kind = last[0];
  return { kind, step: +last.slice(1), len: LEN[kind], next: { n: nextStep(f, 'n', now), h: nextStep(f, 'h', now), s: nextStep(f, 's', now) } };
}
export { LEN as CHAIN_LEN };
