// 圖鑑（大廳から開く。2026-12-12 に本の形へ作り直した。利用者の指示：画面一面・英雄の書とクリーチャーの書に分かれる・
//   英雄の存在を忘れぬよう本に記しているように・本を捲る・代表的な技を 1 つだけ・英雄の書は時代で本が変わる（古臭い本から近未来の本まで）・
//   クリーチャーの書は強さで本が変わる（首領・魔王は禍々しく、特別な個体は專用の本）・動作と技の一覧は要らない）
//   書架（本棚）で卷を選ぶ → 本が開く → 左の頁に挿絵と名前、右の頁に傳記・武具・性能・祕技。‹ › ・左右に払う・← → ・L1 R1 で頁を捲る
//   卷・載せる者・文は game/codex.js（HERO_VOLUMES・BEAST_VOLUMES・HERO_RECORDS・BEAST_RECORDS）、本の見た目は css の .cx-theme-*。
//   挿絵は assets/codex/<名前>.jpg（大廳の 3D を白い背景で撮った物。紙の色に「刷った」ように重ねる＝mix-blend-mode: multiply）
import { ruby, rubyIn } from './ruby.js';
import { CHARACTERS, LOADOUTS, WEAPONS, CREATURES, ULTIMATES, ELEMENT_KINDS, HERO_ARMS, heroArm } from '../game/data.js';
import { crestSvg } from './crests.js';
import { HERO_VOLUMES, BEAST_VOLUMES, HERO_RECORDS, BEAST_RECORDS, CREATURE_KINDS } from '../game/codex.js';
import { audio, noiseHit, outlet } from '../audio/engine.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TURN_MS = 720;   // 頁を捲る長さ（ミリ秒）
const ERA_OF = { medieval: 'medieval' };   // CHARACTERS の era → HERO_VOLUMES の era（era の無い英雄は中世）

/** 英雄の性能（殺傷力・生命力・敏捷・防禦力）：全英雄の中での強さを 10 の目盛りで（一番弱い人で 3、一番強い人で 10） */
function powerOf(id) {
  const lo = LOADOUTS[id], c = CHARACTERS[id];
  const ws = [...(lo.main || []), ...(lo.side || [])].filter((w) => WEAPONS[w]);
  const dmg = ws.length ? ws.reduce((n, w) => n + WEAPONS[w].damage, 0) / ws.length : 0;
  return { kill: dmg, life: c.maxHp, quick: c.speed, guard: 1 - c.armor };
}
const POWER = [['kill', '殺傷力'], ['life', '生命力'], ['quick', '敏捷'], ['guard', '防禦力']];
function gauges(id) {
  const all = Object.keys(CHARACTERS).map(powerOf), me = powerOf(id);
  return `<div class="cx-gauges">${POWER.map(([k, name]) => {
    const vs = all.map((p) => p[k]), lo = Math.min(...vs), hi = Math.max(...vs);
    const n = hi > lo ? Math.round(3 + (7 * (me[k] - lo)) / (hi - lo)) : 7;
    return `<div class="cx-gauge"><span class="cg-name">${ruby(name)}</span><span class="cg-bar">${Array.from({ length: 10 }, (_, i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}</span></div>`;
  }).join('')}</div>`;
}

/** 英雄の武具の文：片手劍「蒼牙」・中楯「溟淵」 */
function armsText(id) {
  const lo = LOADOUTS[id], out = [];
  for (const slot of ['main', 'shield', 'side']) for (const w of lo[slot] || []) { const a = heroArm(id, slot, w); out.push(`${esc(a.kind)}「${ruby(a.name)}」`); }
  const t = HERO_ARMS[id]?.talisman;
  if (t) out.push(`${esc(t.kind)}「${ruby(t.name)}」`);
  return out.join('・');
}

/** 卷の中身：頁の組（見開き）の並び。[0] は扉と目次、その後は 1 人（1 体）ずつ */
function volumeEntries(book, vol) {
  if (book === 'hero') return Object.keys(CHARACTERS).filter((id) => (ERA_OF[CHARACTERS[id].era] || 'medieval') === vol.era);
  return vol.beasts.filter((id) => CREATURES[id]);
}

// ---- 頁を作る ----
const plate = (id, alt) => `<figure class="cx-plate"><img src="./assets/codex/${id}.jpg" alt="${esc(alt)}" draggable="false" onerror="this.closest('figure').classList.add('none')"></figure>`;
const folio = (n) => (n ? `<span class="pg-folio">${n}</span>` : '');
const head = (name, sub) => `<h4 class="cx-h">${ruby(name)}${sub ? `<small class="sub">${esc(sub)}</small>` : ''}</h4>`;

function titlePage(book, vol) {
  const pre = book === 'hero' ? '此の書は、時の輪に名を刻んだ英雄たちを、忘れぬよう記したものである。'
    : vol.special ? '此の書は、ただ一体の魔物のためだけに綴られた。読む者は、その音を忘れるな。'
      : '此の書は、森に棲む魔物について、出会った者たちの話を書き留めたものである。生きて帰った者の話だけが、ここに残る。';
  return `<div class="pg pg-title">
    <p class="tp-book">${ruby(book === 'hero' ? '英雄之書' : '魔物之書')}</p>
    <h3 class="tp-vol">${ruby(vol.name)}</h3>
    <p class="tp-sub">${esc(vol.tier ? `${vol.tier}・${vol.sub}` : vol.sub)}</p>
    <div class="tp-orn" aria-hidden="true"></div>
    <p class="tp-pre">${esc(pre)}</p>
  </div>`;
}
function indexPage(book, vol, ids) {
  if (!ids.length) return `<div class="pg pg-empty"><p class="em-text">${esc(vol.note || '')}</p><div class="tp-orn" aria-hidden="true"></div></div>`;
  const name = (id) => (book === 'hero' ? CHARACTERS[id].name : CREATURES[id].name);
  const epi = (id) => (book === 'hero' ? HERO_RECORDS[id]?.epithet : BEAST_RECORDS[id]?.epithet) || '';
  return `<div class="pg pg-index">${head('目次', '載っている者')}
    <ol class="ix-list">${ids.map((id, i) => `<li><button type="button" class="ix-go" data-goto="${i + 1}"><b>${ruby(name(id))}</b><span class="ix-epi">${esc(epi(id))}</span><span class="ix-no">${i * 2 + 3}</span></button></li>`).join('')}</ol>
    ${folio(2)}</div>`;
}
function heroPages(id, n) {
  const c = CHARACTERS[id], R = HERO_RECORDS[id] || {}, U = ULTIMATES[id], E = U ? ELEMENT_KINDS[U.element] : null;
  const crest = U ? `<span class="cx-crest" style="--ec:${E.color};--ed:${E.deep}">${crestSvg(U.crest)}</span>` : '';
  const left = `<div class="pg pg-plate">
    <p class="pl-top"><span>其の ${n}</span>${crest}</p>
    ${plate(id, c.name)}
    <h3 class="pl-name">${ruby(c.name)}</h3>
    <p class="pl-epi">${esc(R.epithet || '')}</p>
    ${folio(n * 2 + 1)}</div>`;
  const right = `<div class="pg pg-record">
    ${head('傳記')}<p class="rc-tale">${esc(R.tale || c.desc)}</p>
    ${head('武具')}<p class="rc-line">${armsText(id)}<small>（${esc(c.armorName)}）</small></p>
    ${E ? `${head('屬性')}<p class="rc-line rc-el">${crest}<b style="color:var(--el-ink, ${E.deep})">${esc(E.name)}</b>の英雄</p>` : ''}
    ${head('性能')}${gauges(id)}
    ${U ? `${head('祕技', '代表の技')}<div class="rc-art"><b>${ruby(U.name)}</b><p>${esc(R.art || U.desc)}</p></div>` : ''}
    ${folio(n * 2 + 2)}</div>`;
  return [left, right];
}
function beastPages(id, n, vol) {
  const T = CREATURES[id], R = BEAST_RECORDS[id] || {}, kind = CREATURE_KINDS[T.kind];
  const art = R.art || (T.play?.moves?.[0] || ['', '']);
  const facts = [
    ['等級', esc(vol.tier)],
    ['分類', kind ? `${esc(kind.name)}<small>（${esc(kind.desc.split('。')[0])}）</small>` : '―'],
    ['裝束', `${esc(T.era || '―')}の装い`],
    ['體力', esc(T.hp)],
    ['致命', T.noFatal ? '効かない' : '入る'],
    ['背刺', T.backstab ? '取れる' : '取れない'],
  ];
  const left = `<div class="pg pg-plate">
    <p class="pl-top"><span>其の ${n}</span><span class="pl-seal">${esc(vol.tier)}</span></p>
    ${plate(id, T.name)}
    <h3 class="pl-name">${ruby(T.name)}</h3>
    <p class="pl-epi">${esc(R.epithet || '')}</p>
    ${folio(n * 2 + 1)}</div>`;
  const right = `<div class="pg pg-record">
    ${head('傳聞', '出会った者の話')}<p class="rc-tale">${esc(R.tale || T.play?.desc || '')}</p>
    ${head('兆', '見分け方')}<p class="rc-line">${esc(R.sign || '')}</p>
    <dl class="rc-facts">${facts.map(([k, v]) => `<div><dt>${ruby(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${head('祕技', '代表の技')}<div class="rc-art"><b>${ruby(art[0])}</b><p>${esc(art[1])}</p></div>
    ${folio(n * 2 + 2)}</div>`;
  return [left, right];
}
/** 表紙（書架と、開く前の本） */
function coverHtml(book, vol, count) {
  const mark = count ? `${count} ${book === 'hero' ? '名' : '體'}` : (vol.theme === 'shuryo' || vol.theme === 'maou' ? '封' : '未記');
  return `<div class="cv-face"><span class="cv-book">${ruby(book === 'hero' ? '英雄之書' : '魔物之書')}</span>
    <span class="cv-title">${ruby(vol.name)}</span><span class="cv-sub">${esc(vol.tier ? `${vol.tier}・${vol.sub}` : vol.sub)}</span>
    <span class="cv-mark">${esc(mark)}</span></div>`;
}

/** 頁を捲る音（紙のこすれる音 2 つ。大廳では音の仕組みが動いている） */
function pageSound() {
  try {
    if (!audio.ctx || audio.ctx.state !== 'running') return;
    const o = outlet({ gain: 0.55 });
    noiseHit(o, { dur: 0.32, type: 'bandpass', freq: 3200, freqEnd: 1200, q: 0.7, attack: 0.06, gain: 0.16 });
    noiseHit(o, { t: 0.22, dur: 0.12, type: 'highpass', freq: 2600, q: 0.5, attack: 0.005, gain: 0.12 });
  } catch { /* 音が出せない時は黙って捲る */ }
}

/**
 * @param {object} o
 * @param {() => object} o.hall 大廳の 3D（圖鑑の間は動きを流さない）
 * @param {() => void} o.onClose 圖鑑を閉じる（大廳へ戻る。書架から閉じた時だけ）
 */
export function createCodex({ hall, onClose }) {
  const room = document.getElementById('codex');
  const headEl = document.getElementById('codex-head');
  const shelf = document.getElementById('codex-shelf');
  const desk = document.getElementById('codex-desk');
  const bookEl = document.getElementById('codex-book');
  const prevBtn = desk.querySelector('[data-pad="prev"]'), nextBtn = desk.querySelector('[data-pad="next"]');
  let open = false, cur = null;   // cur：開いている本 { book, vol, spreads, at, busy }

  // ---- 書架 ----
  function renderShelf() {
    const row = (book, vols, title, sub) => `<section class="cx-row"><h3 class="cx-row-head">${ruby(title)}<small class="sub">${esc(sub)}</small></h3>
      <div class="cx-vols">${vols.map((v) => {
        const n = volumeEntries(book, v).length;
        return `<button type="button" class="cx-vol cx-theme-${v.theme}${n ? '' : ' empty'}" data-book="${book}" data-vol="${v.id}" aria-label="${esc(v.name)}">${coverHtml(book, v, n)}</button>`;
      }).join('')}</div></section>`;
    shelf.innerHTML = row('hero', HERO_VOLUMES, '英雄之書', '時代ごとの英雄の記録') + row('beast', BEAST_VOLUMES, '魔物之書', '強さごとのクリーチャーの記録');
    rubyIn(shelf, '.cx-row-head');
  }

  // ---- 本 ----
  function openBook(book, volId) {
    const vol = (book === 'hero' ? HERO_VOLUMES : BEAST_VOLUMES).find((v) => v.id === volId);
    if (!vol) return;
    const ids = volumeEntries(book, vol);
    const spreads = [[titlePage(book, vol), indexPage(book, vol, ids)]];
    ids.forEach((id, i) => spreads.push(book === 'hero' ? heroPages(id, i + 1) : beastPages(id, i + 1, vol)));
    cur = { book, vol, spreads, at: -1, busy: false };
    bookEl.className = `cx-book cx-theme-${vol.theme} closed`;
    bookEl.innerHTML = `<div class="cx-board" aria-hidden="true"></div>
      <div class="cx-page l"></div><div class="cx-page r cover">${coverHtml(book, vol, ids.length)}</div>`;
    shelf.hidden = true; desk.hidden = false;
    headEl.innerHTML = ruby(`${book === 'hero' ? '英雄之書' : '魔物之書'}・${vol.name}`);
    updateNav();
    setTimeout(() => turn(0), 260);   // 表紙を開く
  }
  const pageL = () => bookEl.querySelector('.cx-page.l'), pageR = () => bookEl.querySelector('.cx-page.r');

  /** 見開き to へ捲る（前へ・後ろへ。表紙からは表紙を開く） */
  function turn(to) {
    if (!cur || cur.busy || to === cur.at || to < 0 || to >= cur.spreads.length) return;
    const fwd = to > cur.at, [L2, R2] = cur.spreads[to];
    const L = pageL(), R = pageR();
    const leaf = document.createElement('div');
    leaf.className = `cx-leaf ${fwd ? 'fwd' : 'bwd'}`;
    // 捲る紙：表は今の頁（前へなら右、後ろへなら左）、裏は捲った先の頁（前へなら左、後ろへなら右）
    const front = (fwd ? R : L).cloneNode(true), back = document.createElement('div');
    front.classList.add('face');
    back.className = `cx-page ${fwd ? 'l' : 'r'} face backface`;
    back.innerHTML = fwd ? L2 : R2;
    leaf.append(front, back);
    const shadeF = document.createElement('i'), shadeB = document.createElement('i');
    shadeF.className = 'cx-shade'; shadeB.className = 'cx-shade';
    front.append(shadeF); back.append(shadeB);
    // 下の頁は、捲った先の物にしておく
    if (fwd) { R.className = 'cx-page r'; R.innerHTML = R2; } else { L.className = 'cx-page l'; L.innerHTML = L2; }
    bookEl.append(leaf);
    cur.busy = true;
    pageSound();
    const deg = fwd ? -180 : 180, ease = 'cubic-bezier(.42,.06,.32,1)';
    const a = leaf.animate([{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${deg * 0.5}deg) translateZ(2px)` }, { transform: `rotateY(${deg}deg)` }], { duration: TURN_MS, easing: ease });
    shadeF.animate([{ opacity: 0 }, { opacity: 0.45 }], { duration: TURN_MS / 2, fill: 'forwards' });
    shadeB.animate([{ opacity: 0.45 }, { opacity: 0 }], { duration: TURN_MS / 2, delay: TURN_MS / 2, fill: 'both' });
    a.onfinish = () => {
      if (fwd) { L.className = 'cx-page l'; L.innerHTML = L2; } else { R.className = 'cx-page r'; R.innerHTML = R2; }
      leaf.remove();
      bookEl.classList.remove('closed');
      cur.at = to; cur.busy = false;
      rubyIn(bookEl, '.cx-h');
      updateNav();
    };
  }
  function updateNav() {
    const at = cur?.at ?? -1, n = cur?.spreads.length ?? 0;
    prevBtn.disabled = !cur || at <= 0;
    nextBtn.disabled = !cur || at < 0 || at >= n - 1;
  }

  function toShelf() {
    cur = null;
    desk.hidden = true; shelf.hidden = false;
    headEl.innerHTML = ruby('書架');
    updateNav();
  }

  // ---- 操作：押す・払う・鍵 ----
  room.addEventListener('click', (e) => {
    const t = e.target;
    const v = t.closest('[data-vol]');
    if (v) { openBook(v.dataset.book, v.dataset.vol); return; }
    const g = t.closest('[data-goto]');
    if (g) { turn(Number(g.dataset.goto)); return; }
    if (t.closest('[data-pad="prev"]')) { turn((cur?.at ?? 0) - 1); return; }
    if (t.closest('[data-pad="next"]')) { turn((cur?.at ?? 0) + 1); return; }
    // 歸・閉：本を開いている間は本を閉じて書架へ（大廳へは戻らない。利用者の指示 2026-12-12「閉じたら圖鑑に戻るように」）。書架からは大廳へ
    if (t.closest('#codex-back') || t.closest('#codex-close')) { if (cur) toShelf(); else onClose(); }
  });
  let sx = null, sy = null;
  bookEl.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
  bookEl.addEventListener('pointerup', (e) => {
    if (sx == null || !cur) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) turn(cur.at + (dx < 0 ? 1 : -1));
  });
  window.addEventListener('keydown', (e) => {
    if (!open || room.hidden) return;
    if (e.key === 'ArrowRight') { turn((cur?.at ?? 0) + 1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { turn((cur?.at ?? 0) - 1); e.preventDefault(); }
    else if (e.key === 'Escape') { if (cur) toShelf(); else onClose(); e.preventDefault(); }
  });

  renderShelf();
  return {
    /** 圖鑑を開く（書架から） */
    open() {
      open = true;
      hall()?.direct?.(null);
      room.hidden = false;
      toShelf();
    },
    /** 閉じる */
    close() {
      open = false;
      room.hidden = true;
      toShelf();
    },
    get isOpen() { return open && !room.hidden; },
  };
}
