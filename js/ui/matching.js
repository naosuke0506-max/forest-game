// 開戰の前のマッチング画面（相手を探す画面）。利用者の指示（2026-11-14）：
//   「開戦がいきなりなので、マルチゲームのように、マッチング画面になり（本来であればマッチするまでその画面）
//    （戻れるようにもして）bot だったら bot と書いてください」
// 今は、本当の相手を探す仕組み（通信）がまだ無いので、相手は全員 bot。枠が 1 つずつ埋まり、揃ったら秒読みをして戦場へ移る。
// 「歸」を押すと、やめて前の画面（開戰のボタンの画面）へ戻る。
// マルチ（2026-12-03。net/lobby.js）：親は同じ合言葉の子が加わるのを待ち（runHost）、子は親の「出陣」を待つ（runGuest）
// 中継（2026-12-13。net/transport.js）：中継につながるまで・切れている間は、そのことを下の行に出す（つながれば、いつもの文に戻る）
import { CHARACTERS, MODES, MAPS } from '../game/data.js';
import { L } from './labels.js';
import { ruby } from './ruby.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** 中継の道の状態 → 下の行の文（つながっていれば空） */
function linkText(st, info = {}) {
  if (st === 'connecting') return '中継につないでいます…';
  if (st !== 'retry') return '';
  if (info.gone) return '同じ部屋に、ほかの画面からつなぎ直しました（この画面は止まります）';
  if (info.never) return `中継につながりません。通信を確かめています…（${info.tries ?? 1} 回目）`;
  return '中継との通信が切れました。つなぎ直しています…';
}

export function createMatching() {
  const el = document.getElementById('matching');
  const list = el.querySelector('.mt-slots'), state = el.querySelector('.mt-state'), where = el.querySelector('.mt-where');
  const back = document.getElementById('matching-back');
  // 出陣（マルチの親だけ：今いる人で始める。空いた枠は bot。2026-12-03）。無ければ作らずに済ませる
  const go = document.getElementById('matching-go') || document.createElement('button');
  let timers = [];
  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  const later = (ms, fn) => { timers.push(setTimeout(fn, ms)); };
  // マルチの名簿：変わった枠だけ書き直す（全部書き直すと、もういる人の枠まで出る動きをやり直して、ちらつく）
  const drawList = (people, n) => {
    if (list.children.length !== n) list.innerHTML = Array.from({ length: n }, (_, i) => `<li class="mt-slot wait"><span class="mt-no">${i + 1}</span><span class="mt-name">……</span></li>`).join('');
    for (let i = 0; i < n; i++) {
      const p = people[i], li = list.children[i];
      const key = p ? `${p.peer || ''}|${p.char}|${p.name}|${p.bot ? 1 : 0}|${p.me ? 1 : 0}` : '';
      if (li.dataset.key === key) continue;
      li.dataset.key = key;
      if (p) slot(i, p);
      else { li.className = 'mt-slot wait'; li.innerHTML = `<span class="mt-no">${i + 1}</span><span class="mt-name">……</span>`; }
    }
  };
  const slot = (i, p) => {
    const li = list.children[i];
    li.className = `mt-slot found${p.me ? ' me' : ''}`;
    li.innerHTML = `<span class="mt-no">${i + 1}</span><span class="mt-name">${esc(p.name)}</span>`
      + `<span class="mt-char">${ruby(CHARACTERS[p.char]?.name || '')}</span>`
      + (p.me ? '<span class="mt-tag you">自分</span>' : p.bot ? '<span class="mt-tag">bot</span>' : '<span class="mt-tag human">人</span>');
  };
  return {
    /**
     * 相手を探す。揃って秒読みが済んだら true、「歸」で戻ったら false
     * @param {{ char: string, name: string, bot?: boolean, me?: boolean }[]} people 自分（先頭）と相手
     * @param {{ mode?: string, map?: string, quick?: boolean }} [o] quick：待ち時間を短く（確かめ用）
     */
    run(people, { mode = 'kodoku', map = 'forest', quick = false } = {}) {
      clear();
      el.hidden = false;
      el.classList.remove('moving');
      back.hidden = false;
      go.hidden = true;
      where.innerHTML = `${ruby(MODES[mode]?.name || '')}　／　${ruby(MAPS[map]?.name || '')}`;
      list.innerHTML = people.map((_, i) => `<li class="mt-slot wait"><span class="mt-no">${i + 1}</span><span class="mt-name">……</span></li>`).join('');
      slot(0, people[0]);
      const k = quick ? 0.15 : 1;
      return new Promise((resolve) => {
        let found = 1;
        const show = () => { state.textContent = `相手を探しています…　${found} / ${people.length}`; };
        show();
        const finish = (ok) => { clear(); back.onclick = null; if (!ok) el.hidden = true; resolve(ok); };
        back.onclick = () => finish(false);
        // 相手が 1 人ずつ見つかる（0.8〜1.6 秒おき）
        let t = 0;
        for (let i = 1; i < people.length; i++) {
          t += (800 + Math.random() * 800) * k;
          later(t, () => { slot(i, people[i]); found++; show(); });
        }
        // 揃った：3 秒の秒読み（この間も戻れる）
        t += 700 * k;
        for (let n = 3; n >= 1; n--) {
          const left = n;
          later(t, () => { state.textContent = `相手が揃いました　出陣まで ${left}`; el.classList.add('ready'); });
          t += 1000 * k;
        }
        later(t, () => finish(true));
      });
    },
    /**
     * マルチ（2026-12-03）の親：同じ合言葉の子が加わるのを待つ。「出陣」で、空いた枠を bot で埋めて秒読みへ。「歸」でやめる
     * @param {ReturnType<import('../net/lobby.js').createHostLobby>} lobby
     * @param {{ room: string, fill: (people: object[]) => object[], mode?: string, map?: string, quick?: boolean }} o
     *   fill：加わった人の一覧 → 空いた枠の bot（{ char, name, bot: true }）
     * @returns {Promise<{ people: object[], bots: object[] } | null>}
     */
    runHost(lobby, { room, fill, mode = 'kodoku', map = 'forest', quick = false, link = null }) {
      clear();
      el.hidden = false;
      el.classList.remove('moving', 'ready');
      back.hidden = false;
      go.hidden = false;
      where.innerHTML = `${ruby(MODES[mode]?.name || '')}　／　${ruby(MAPS[map]?.name || '')}`;
      const N = 4;
      list.innerHTML = '';
      let text = '', linkMsg = '';
      const say = (t) => { if (t != null) text = t; state.textContent = linkMsg || text; };
      const draw = (people) => {
        drawList(people.map((p, i) => ({ ...p, me: i === 0, name: i === 0 ? L.you : p.name })), N);
        say(`合言葉「${room}」で相手を待っています　${people.length} / ${N}`);
      };
      const offLink = link?.onState?.((st, info) => { linkMsg = linkText(st, info); say(); }) || (() => {});
      lobby.open();
      draw(lobby.people);
      const offChange = lobby.onChange(draw);
      return new Promise((resolve) => {
        const finish = (v) => { clear(); offChange(); offLink(); back.onclick = null; go.onclick = null; go.hidden = true; if (!v) el.hidden = true; resolve(v); };
        back.onclick = () => { lobby.cancel(); finish(null); };
        go.onclick = () => {
          go.hidden = true;
          const people = lobby.close();
          offChange();
          offLink(); linkMsg = '';
          const shown = [{ me: true, name: L.you, char: lobby.people[0].char }, ...people];
          const bots = fill(people);
          draw(shown);
          const k = quick ? 0.15 : 1;
          let t = 0;
          bots.forEach((b, j) => { t += 450 * k; later(t, () => slot(shown.length + j, b)); });
          t += 500 * k;
          for (let n = 3; n >= 1; n--) {
            const left = n;
            later(t, () => { state.textContent = `顔ぶれが揃いました　出陣まで ${left}`; el.classList.add('ready'); });
            t += 1000 * k;
          }
          later(t, () => { clear(); back.onclick = null; go.onclick = null; resolve({ people, bots }); });
          // 秒読みの間に「歸」：子にはもうすぐ始まると伝えてあるので、やめられない（戻ると子が待ち続けるため）
          back.hidden = true;
        };
      });
    },
    /**
     * マルチの子：親を探して加わり、親の「出陣」を待つ（届いたら顔ぶれを出して秒読み）。「歸」でやめる
     * @param {(onLobby: Function) => { wait: Promise<object|null>, cancel(): void }} join net/lobby.js の joinLobby を呼ぶ関数
     * @returns {Promise<object|null>} 親から届いた start（顔ぶれと出る場所）か null
     */
    runGuest(join, { room, myChar, selfId, mode = 'kodoku', map = 'forest', link = null }) {
      clear();
      el.hidden = false;
      el.classList.remove('moving', 'ready');
      back.hidden = false;
      go.hidden = true;
      where.innerHTML = `${ruby(MODES[mode]?.name || '')}　／　${ruby(MAPS[map]?.name || '')}`;
      const N = 4;
      list.innerHTML = '';
      const draw = (people) => drawList(people, N);
      draw([{ me: true, name: L.you, char: myChar }]);
      let text = '', linkMsg = '';
      const say = (t) => { if (t != null) text = t; state.textContent = linkMsg || text; };
      say(`合言葉「${room}」の親を探しています…`);
      const offLink = link?.onState?.((st, info) => { linkMsg = linkText(st, info); say(); }) || (() => {});
      return new Promise((resolve) => {
        const j = join((people, msg) => {
          if (people === null) { say('その部屋は満員です（4 人まで）'); return; }
          if (!people.length) { say(msg?.closed ? '親が待つのをやめました。もう一度、親を探しています…' : `合言葉「${room}」の親を探しています…`); return; }
          // 自分は「汝」に
          draw(people.map((p) => (p.peer === selfId ? { ...p, me: true, name: L.you } : p)));
          say(`親の出陣を待っています　${people.length} / ${N}`);
        });
        back.onclick = () => { j.cancel(); };
        j.wait.then((start) => {
          offLink(); linkMsg = '';
          if (!start) { clear(); back.onclick = null; el.hidden = true; resolve(null); return; }
          // 親はもう戦場へ向かっている（秒読みは親の画面で済んだ）：顔ぶれを見せて、すぐ後に続く
          back.hidden = true;
          draw(start.fighters.map((f) => ({ name: f.peer === selfId ? L.you : f.name, char: f.char, bot: !!f.bot, me: f.peer === selfId })));
          state.textContent = '顔ぶれが揃いました　出陣';
          el.classList.add('ready');
          later(700, () => { clear(); back.onclick = null; resolve(start); });
        });
      });
    },
    /** 戦場へ移る間（模型を読み込む間）：もう戻れない */
    moving() {
      go.hidden = true;
      back.hidden = true;
      el.classList.add('moving');
      state.textContent = `戰場へ向かっています…（${L.loading}）`;
    },
    close() { clear(); el.hidden = true; go.hidden = true; el.classList.remove('ready', 'moving'); },
  };
}
