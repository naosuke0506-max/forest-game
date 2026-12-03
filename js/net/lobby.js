// 相手を集める（2026-12-03。マルチプレイの土台）。利用者が選んだ形：友達どうしで合言葉（部屋）に集まり、足りない分は bot で埋める。
// 親（試合を計算する iPad）が開戰を押すと、子（ほかの人）を待つ。子は開戰を押すと、同じ合言葉の親を探して加わる。
// 親が「出陣」を押すと、顔ぶれ（人・bot・武器）と出る場所を子へ送る（net/net-host.js の sendStart）
//
// 送る中身：
//   子 → 親  hello { char, loadout, name }（1 秒ごと。親に名簿へ入れてもらうまで）・bye（やめた）
//   親 → 子  lobby { people: [{ peer, name, char }] }（名簿が変わった時と 1 秒ごと）・full（もう入れない）
//   親 → 子  start（試合の顔ぶれと出る場所。net/net-host.js）

import { cleanName } from '../core/profile.js';

export const MAX_PEOPLE = 4;
/** 名前が無い人の名前（名乘で名前を決めていない・届いた名前が使えない時。親が 1、加わった順に 2・3・4） */
export const humanName = (n) => `旅人${n}`;
/**
 * 名簿に入れる名前：決めた名前（2026-12-03。core/profile.js の名乘）。届いた文字はそのまま使わず、cleanName で整える。
 * ほかの人と同じ名前なら、後ろに番号を付ける
 */
function uniqueName(want, taken, n) {
  const base = cleanName(want || '') || humanName(n);
  if (!taken.includes(base)) return base;
  for (let k = 2; ; k++) { const v = `${base}${k}`; if (!taken.includes(v)) return v; }
}

/**
 * 親：子を待つ
 * @param {ReturnType<import('./transport.js').createTransport>} tr
 * @param {{ char: string, loadout: object, name?: string }} me name：名乘で決めた名前（core/profile.js）
 */
export function createHostLobby(tr, me) {
  const people = [];   // 加わった子 { peer, name, char, loadout, seen }
  const listeners = new Set();
  let open = false, closed = false, timer = null;
  const hostName = cleanName(me.name || '') || humanName(1);
  const list = () => [{ peer: tr.id, name: hostName, char: me.char, host: true }, ...people.map((p) => ({ peer: p.peer, name: p.name, char: p.char }))];
  const announce = () => tr.send({ type: 'lobby', people: list() });
  const changed = () => { announce(); for (const fn of listeners) fn(list()); };
  const off = tr.on((m) => {
    if (closed) return;
    if (m.type === 'hello') {
      if (!open) return;
      let p = people.find((q) => q.peer === m.from);
      if (!p) {
        if (people.length + 1 >= MAX_PEOPLE) { tr.send({ type: 'full' }, m.from); return; }
        // 名前：子が決めた名前。無ければ旅人（番号は、空いている一番小さい物＝抜けた人の番号を使い回す）
        let n = 2;
        while (people.some((q) => q.name === humanName(n))) n++;
        p = { peer: m.from, name: uniqueName(m.name, [hostName, ...people.map((q) => q.name)], n), char: m.char, loadout: m.loadout || null, seen: performance.now() };
        people.push(p);
        changed();
      } else {
        p.seen = performance.now();
        if (p.char !== m.char) { p.char = m.char; p.loadout = m.loadout || null; changed(); }
      }
    } else if (m.type === 'bye') {
      const i = people.findIndex((q) => q.peer === m.from);
      if (i >= 0) { people.splice(i, 1); changed(); }
    }
  });
  return {
    /** 待ち始める（開戰を押した） */
    open() {
      open = true;
      announce();
      clearInterval(timer);
      timer = setInterval(() => {
        // 5 秒何も届かない子は、抜けたことにする（タブを閉じた・通信が切れた）
        const now = performance.now();
        const gone = people.filter((p) => now - p.seen > 5000);
        for (const g of gone) people.splice(people.indexOf(g), 1);
        if (gone.length) changed(); else announce();
      }, 1000);
    },
    /** 待つのをやめる（歸。子には名簿が空になったと知らせる） */
    cancel() { open = false; clearInterval(timer); people.length = 0; tr.send({ type: 'lobby', people: [], closed: true }); },
    /** 出陣：もう誰も入れない。加わった子の一覧を返す */
    close() { open = false; closed = true; clearInterval(timer); off(); return people.map((p) => ({ ...p })); },
    get people() { return list(); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/**
 * 子：親を探して加わり、出陣（start）を待つ
 * @param {ReturnType<import('./transport.js').createTransport>} tr
 * @param {{ char: string, loadout: object, name?: string }} me name：名乘で決めた名前（親へ送る）
 * @param {{ onLobby?: (people: object[]) => void }} [o] 親の名簿が届いた時（画面に出す）
 * @returns {{ wait: Promise<object|null>, cancel(): void }} wait：start が届いたらその中身、やめたら null
 */
export function joinLobby(tr, me, { onLobby = null } = {}) {
  let done = false, timer = null, off = null;
  let resolve;
  const wait = new Promise((r) => { resolve = r; });
  const finish = (v) => { if (done) return; done = true; clearInterval(timer); off?.(); resolve(v); };
  const hello = () => tr.send({ type: 'hello', char: me.char, loadout: me.loadout || null, name: cleanName(me.name || '') });
  off = tr.on((m) => {
    if (m.type === 'lobby') onLobby?.(m.closed ? [] : m.people, m);
    else if (m.type === 'full') onLobby?.(null, m);
    else if (m.type === 'start' && (m.fighters || []).some((f) => f.peer === tr.id)) finish(m);
  });
  hello();
  timer = setInterval(hello, 1000);
  return {
    wait,
    cancel() { if (done) return; tr.send({ type: 'bye' }); finish(null); },
  };
}
