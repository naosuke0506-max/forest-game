// 訓練場の道具の板（2026-12-12。利用者の指示「チェインカウンターや、難しい条件もすぐに可能とする」）：
//   右の引き出し。自分の人物（己。替えると読み込み直す）・相手（英雄 6 人・魔物 7 体）・相手の動き・相手の状態（崩す）・自分の溜まり・連鎖の最高・退場。
//   開く・閉じるのは右上の「具」ボタン・PC の P・コントローラーのクリエイトボタン（input/gamepad.js）。
//   連鎖（続けて当てた数）の大きな数字（#chain）もここで描く。計算は game/training.js
import { CHARACTERS, CREATURES } from '../game/data.js';
import { TRAIN_HEROES, TRAIN_BEASTS, TRAIN_ROLES, TRAIN_STATES, elementName } from '../game/training.js';
import { ruby } from './ruby.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const opt = (attrs, name, sub = '') => `<button type="button" class="tr-opt" ${attrs}><span class="tr-name">${ruby(name)}</span>${sub ? `<small class="sub">${esc(sub)}</small>` : ''}</button>`;

/**
 * @param {object} o
 * @param {object} o.me 自分（魔物を操作している時は me.creature）
 * @param {(act: string, value?: string) => void} o.onAction 押した：me（自分の人物。'hero:shield'・'beast:farmer'）・foe（同じ形）・role・state・self（fill・full・enchant・control）・crowd（群の数）・reset・leave
 */
export function createTrainingPanel({ me, onAction }) {
  const btn = document.getElementById('train-btn');
  const panel = document.getElementById('train');
  const chainEl = document.getElementById('chain');
  if (!btn || !panel) return { update() {}, setFoe() {}, setChain() {}, setSwitching() {}, get open() { return false; } };
  const beastMe = !!me.creature;
  const el = elementName(me.char);
  const meKey = beastMe ? `beast:${me.creature}` : `hero:${me.char}`;
  panel.innerHTML = `
    <header class="tr-head">
      <h3>${ruby('訓練')}<small class="sub">自分・相手・状態を選ぶ（P・クリエイトで開閉）</small></h3>
      <button type="button" id="train-close" class="tr-close">${ruby('閉')}</button>
    </header>
    <div class="tr-body">
      <section class="tr-sec tr-me"><h4>${ruby('己')}<small class="sub">自分の人物（替えると少し読み込む）</small></h4>
        <div class="tr-grid g3">${TRAIN_HEROES.map((c) => opt(`data-me="hero:${c}" aria-pressed="${meKey === `hero:${c}`}"`, CHARACTERS[c].name)).join('')}</div>
        <div class="tr-grid g4">${TRAIN_BEASTS.map((c) => opt(`data-me="beast:${c}" aria-pressed="${meKey === `beast:${c}`}"`, CREATURES[c].name)).join('')}</div></section>
      <section class="tr-sec"><h4>${ruby('英雄')}<small class="sub">相手にする</small></h4>
        <div class="tr-grid g3">${TRAIN_HEROES.map((c) => opt(`data-foe="hero:${c}"`, CHARACTERS[c].name)).join('')}</div></section>
      <section class="tr-sec"><h4>${ruby('魔物')}<small class="sub">相手にする</small></h4>
        <div class="tr-grid g4">${TRAIN_BEASTS.map((c) => opt(`data-foe="beast:${c}"`, CREATURES[c].name)).join('')}</div></section>
      <section class="tr-sec"><h4>${ruby('動作')}<small class="sub">相手のふるまい</small></h4>
        <div class="tr-grid g4">${TRAIN_ROLES.map((r) => opt(`data-role="${r.id}"`, r.name, r.sub)).join('')}</div></section>
      <section class="tr-sec"><h4>${ruby('群')}<small class="sub">まわりに耕屍を置く（囲まれた時を試す）</small></h4>
        <div class="tr-grid g3">${opt('data-crowd="0" aria-pressed="true"', '單', '相手だけ')}${opt('data-crowd="2" aria-pressed="false"', '二', '左右に 2 體')}${opt('data-crowd="4" aria-pressed="false"', '四', '囲む 4 體')}</div></section>
      <section class="tr-sec"><h4>${ruby('狀態')}<small class="sub">相手を崩す（押すとすぐ）</small></h4>
        <div class="tr-grid g5">${TRAIN_STATES.map((s) => opt(`data-state="${s.id}"`, s.name, s.sub)).join('')}</div></section>
      <section class="tr-sec"><h4>${ruby('自身')}<small class="sub">自分の溜まり</small></h4>
        <div class="tr-grid g4">
          ${opt('data-self="fill"', '滿', '今すぐ満タン')}
          ${opt('data-self="full" aria-pressed="false"', '常滿', 'いつも満タン')}
          ${beastMe ? '' : opt('data-self="enchant" aria-pressed="false"', '纏', `${el}を纏う`)}
          ${beastMe || me.char === 'cleric' ? '' : opt('data-self="control" aria-pressed="false"', '操', '操の技')}
          ${!beastMe && me.char === 'cleric' ? opt('data-self="control" aria-pressed="false"', '操', '奇跡が強まる') : ''}
        </div></section>
      <section class="tr-sec"><h4>${ruby('連鎖')}<small class="sub">続けて当てた数</small></h4>
        <div class="tr-best"><span>最高 <b id="train-best">0</b> 連</span>${opt('data-act="reset"', '消', '最高を 0 に')}</div></section>
      <footer class="tr-foot">${opt('data-act="leave"', '退場', '大廳へ戻る')}</footer>
    </div>`;
  const bestEl = panel.querySelector('#train-best');
  btn.hidden = false;

  let open = false;
  const setOpen = (v) => {
    open = v;
    panel.hidden = !v;
    btn.classList.toggle('on', v);
    document.getElementById('hud')?.classList.toggle('train-open', v);
  };
  setOpen(false);
  btn.addEventListener('click', () => setOpen(!open));
  panel.querySelector('#train-close').addEventListener('click', () => setOpen(false));
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyP' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
    if (btn.closest('[hidden]')) return;
    setOpen(!open);
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('.tr-opt');
    if (!b || b.disabled) return;
    if (b.dataset.me) onAction('me', b.dataset.me);
    else if (b.dataset.foe) onAction('foe', b.dataset.foe);
    else if (b.dataset.role) onAction('role', b.dataset.role);
    else if (b.dataset.state) onAction('state', b.dataset.state);
    else if (b.dataset.self) onAction('self', b.dataset.self);
    else if (b.dataset.crowd) onAction('crowd', b.dataset.crowd);
    else if (b.dataset.act) onAction(b.dataset.act);
  });

  /** 今の相手・動き・自分の切り替えを、押されている見た目にする */
  function setFoe({ foe, role, beast, full, enchant, control, crowd = 0 }) {
    for (const b of panel.querySelectorAll('[data-crowd]')) b.setAttribute('aria-pressed', String(Number(b.dataset.crowd) === crowd));
    for (const b of panel.querySelectorAll('[data-foe]')) b.setAttribute('aria-pressed', String(b.dataset.foe === foe));
    for (const b of panel.querySelectorAll('[data-role]')) {
      const R = TRAIN_ROLES.find((r) => r.id === b.dataset.role);
      b.disabled = beast ? !R.beast : !R.hero;
      b.setAttribute('aria-pressed', String(b.dataset.role === role));
    }
    for (const b of panel.querySelectorAll('[data-state="curse"]')) b.disabled = !!beast;   // 呪いは英雄だけに溜まる
    // 背向：魔物の自分は背刺を取れない（game/critical.js。正面からの致命だけ）ので、押せなくする
    for (const b of panel.querySelectorAll('[data-state="back"]')) b.disabled = !!me.creature;
    const tog = { full, enchant, control };
    for (const b of panel.querySelectorAll('[data-self]')) if (b.dataset.self in tog) b.setAttribute('aria-pressed', String(!!tog[b.dataset.self]));
  }

  // 連鎖の大きな数字：続いている間は数と傷、切れたら少しの間だけ残して消す
  let shownKey = '';
  function setChain(S) {
    if (!chainEl) return;
    const live = S.count > 0, keep = !live && S.shown > 0;
    const n = live ? S.count : S.lastCount, dmg = live ? S.damage : S.lastDamage;
    const key = `${live}|${keep}|${n}|${Math.round(dmg)}|${S.best}`;
    if (key === shownKey) return;
    shownKey = key;
    bestEl.textContent = S.best;
    chainEl.hidden = !(live || keep) || n < 2;   // 1 つだけは連鎖と呼ばない
    if (chainEl.hidden) return;
    chainEl.classList.toggle('done', keep);
    chainEl.querySelector('.ch-n').textContent = n;
    chainEl.querySelector('.ch-dmg').textContent = `傷 ${Math.round(dmg)}`;
    if (live) { chainEl.classList.remove('pop'); void chainEl.offsetWidth; chainEl.classList.add('pop'); }
  }

  /** 自分の人物を替えている間（読み込み直すまで）：押した札を光らせ、ほかの札を押せなくする */
  function setSwitching(key) {
    for (const b of panel.querySelectorAll('[data-me]')) {
      b.setAttribute('aria-pressed', String(b.dataset.me === key));
      b.disabled = true;
    }
    panel.querySelector('.tr-me')?.classList.add('busy');
  }

  return {
    setFoe,
    setChain,
    setSwitching,
    get open() { return open; },
    setOpen,
    update() {},
  };
}
