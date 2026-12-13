// 圖鑑（大廳から開く）。2026-12-12 に本の形へ作り直し、同じ日に「本を写真のように」作り直した（利用者の指示：
//   画面一面・英雄の書とクリーチャーの書・英雄を忘れぬよう本に記す・本を捲る・代表の技を 1 つ・英雄の書は時代で、魔物の書は強さで本が変わる・
//   「本の実写化レベルのリアルさ」「ストーリーをもっとドラマチックに」「名場面の画像を貼る」「閉じたら圖鑑（書架）に戻る」）
//   本・机・書架は Blender で撮った写真（tools/codex/build_books.py → pack_books.py。assets/codex/books/、配置は codex-layout.js）。
//   写真を画面いっぱいに敷き（はみ出す分は切る）、その上の頁の所に字を重ねる（紙に刷ったように multiply）。
//   書架の本を押す → 本を手に取って机へ → 表紙が開く → 頁を捲る（‹ › ・左右に払う・← → ・L1 R1）。首領卷・魔王卷は封じられていて開かない
//   文は game/codex.js（HERO_RECORDS・BEAST_RECORDS・VOLUME_PREFACE）。頁に入りきらない文は、次の頁へ送る（文の切れ目「。」で分ける）
//   挿絵は assets/codex/<名前>.jpg、名場面の繪は assets/codex/scenes/<名前>.jpg（利用者が ChatGPT で作る。指示文は docs/codex-scenes.md）
import { ruby } from './ruby.js';
import { CHARACTERS, LOADOUTS, WEAPONS, CREATURES, ULTIMATES, ELEMENT_KINDS, HERO_ARMS, heroArm } from '../game/data.js';
import { crestSvg } from './crests.js';
import { HERO_VOLUMES, BEAST_VOLUMES, HERO_RECORDS, BEAST_RECORDS, CREATURE_KINDS, VOLUME_PREFACE, SCENES_READY } from '../game/codex.js';
import { BOOK_ART } from './codex-layout.js';
import { audio, noiseHit, toneHit, outlet } from '../audio/engine.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** 物語の文：「僞林《ぎりん》」の形で書いた読みを、ふりがなにする（漢字の続きに付く。「｜」があれば、そこから）。ほかは esc と同じ */
const tx = (s) => esc(s)
  .replace(/｜([^《｜]+)《([^》]+)》/g, '<ruby>$1<rt>$2</rt></ruby>')
  .replace(/(\p{Script=Han}+)《([^》]+)》/gu, '<ruby>$1<rt>$2</rt></ruby>');
/** 《》の読みを外した文（画像の alt など、ふりがなを付けられない所） */
const plain = (s) => String(s).replace(/《[^》]*》/g, '').replace(/｜/g, '');
const RES = BOOK_ART.res || [2400, 1600];
const TURN_MS = 760;   // 頁を捲る長さ（ミリ秒）
const OPEN_MS = 1100;  // 表紙を開く長さ
const ERA_OF = { medieval: 'medieval' };   // CHARACTERS の era → HERO_VOLUMES の era（era の無い英雄は中世）
const ERA_NAME = { modern: '現代', earlymodern: '近世', ancient: '古代', medieval: '中世' };

// ---- 写真の置き方：[左, 上, 右, 下]（写真を 1 とした割合）の所へ置く・切り抜く ----
const pct = (v) => `${(v * 100).toFixed(3)}%`;
function place(el, b) {
  el.style.left = pct(b[0]); el.style.top = pct(b[1]);
  el.style.width = pct(b[2] - b[0]); el.style.height = pct(b[3] - b[1]);
  return el;
}
/** el の背景に、写真 img の b の所だけを敷く（el は b と同じ形の箱） */
function crop(el, img, b) {
  const w = b[2] - b[0], h = b[3] - b[1];
  el.style.backgroundImage = `url(${img})`;
  el.style.backgroundSize = `${pct(1 / w)} ${pct(1 / h)}`;
  el.style.backgroundPosition = `${w < 1 ? pct(b[0] / (1 - w)) : '0'} ${h < 1 ? pct(b[1] / (1 - h)) : '0'}`;
  return el;
}
const div = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = i.onerror = () => res(i); i.src = src; });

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

/** 卷に載る者 */
function volumeEntries(book, vol) {
  if (book === 'hero') return Object.keys(CHARACTERS).filter((id) => (ERA_OF[CHARACTERS[id].era] || 'medieval') === vol.era);
  return vol.beasts.filter((id) => CREATURES[id]);
}
const nameOf = (book, id) => (book === 'hero' ? CHARACTERS[id].name : CREATURES[id].name);

// ---- 頁の中身（html の断片）----
const head = (name, sub) => `<h4 class="cx-h">${ruby(name)}${sub ? `<small class="sub">${esc(sub)}</small>` : ''}</h4>`;
const plate = (id, alt) => `<figure class="cx-plate"><img src="./assets/codex/${id}.jpg" alt="${esc(alt)}" draggable="false" onerror="this.closest('figure').classList.add('none')"></figure>`;
/** 名場面の頁 1 枚（魔物の 1 枚）。傳聞の後に、頁ごと置く */
const scenePage = (file, sc) => ({ page: `<div class="pg-scene">${head('名場面')}${sceneFig(file, sc)}</div>` });
/**
 * 傳記を段落ごとに流し込み、名場面の繪を、その場面の段落の後に挟む（2026-12-13。利用者の指示「名場面の画像は 3 つに」）。
 * 英雄の 3 枚は頁ごとではなく、字の間に入る挿絵（fig）にする：残りの所に入らなければ次の頁の頭へ送り、字はその間も流し続ける
 * （頁ごとにすると、短い段落の後に大きな空きができ、繪の頁が 2 枚続いた）。
 * scenes の after は段落の番号（0 から）。head は傳記・傳聞の見出し（最初の段落と同じ頁に置く）
 */
function taleParts(file, tale, scenes, headHtml) {
  const flowOf = (a, b) => ({ flow: tale.slice(a, b).map((t, i) => `<p class="rc-tale${a + i ? '' : ' lead'}">${tx(t)}</p>`), head: a ? '' : headHtml, split: true });
  if (scenes.length < 2) return [flowOf(0, tale.length), ...scenes.map((sc) => scenePage(file, sc))];
  const out = [];
  let from = 0;
  scenes.forEach((sc, k) => {
    const to = Math.min(sc.after ?? tale.length - 1, tale.length - 1) + 1;
    if (to > from) { out.push(flowOf(from, to)); from = to; }
    out.push({ fig: sceneFig(`${file}-${k + 1}`, sc, `${k + 1} / ${scenes.length}`) });
  });
  if (from < tale.length) out.push(flowOf(from, tale.length));
  return out;
}
/** 名場面の繪と題・説明。no（「1 / 3」など）を渡すと、字の間に入る挿絵の形（inline）になる */
function sceneFig(id, sc, no = '') {
  const img = SCENES_READY.has(id)
    ? `<img src="./assets/codex/scenes/${id}.jpg" alt="${esc(plain(sc.title))}" draggable="false" onerror="this.closest('figure').classList.add('none')">` : '';
  return `<figure class="cx-scene${no ? ' inline' : ''}${img ? '' : ' none'}">${no ? `<p class="sc-no">${ruby('名場面')}<span>${esc(no)}</span></p>` : ''}<div class="sc-frame">${img}<p class="sc-none">名場面の繪は、まだ貼られていない</p></div>
    <figcaption><b class="sc-title">${tx(sc.title)}</b><span class="sc-cap">${tx(sc.caption)}</span></figcaption></figure>`;
}
const crestOf = (id) => {
  const U = ULTIMATES[id], E = U ? ELEMENT_KINDS[U.element] : null;
  return E ? `<span class="cx-crest" style="--ec:${E.color};--ed:${E.deep}">${crestSvg(U.crest)}</span>` : '';
};

function titlePage(book, vol, theme) {
  const pre = book === 'hero' ? VOLUME_PREFACE.hero : (VOLUME_PREFACE[theme] || '');
  return `<div class="pg-title">
    <p class="tp-book">${ruby(book === 'hero' ? '英雄之書' : '魔物之書')}</p>
    <h3 class="tp-vol">${ruby(vol.name)}</h3>
    <p class="tp-sub">${esc(vol.tier ? `${vol.tier}・${vol.sub}` : vol.sub)}</p>
    <div class="tp-orn" aria-hidden="true"></div>
    <p class="tp-pre">${esc(pre)}</p></div>`;
}
function indexPage(book, ids, starts) {
  const epi = (id) => (book === 'hero' ? HERO_RECORDS[id]?.epithet : BEAST_RECORDS[id]?.epithet) || '';
  return `<div class="pg-index">${head('目次', '載っている者')}
    <ol class="ix-list">${ids.map((id, i) => `<li><button type="button" class="ix-go" data-goto="${Math.floor((starts[i] - 1) / 2)}"><b>${ruby(nameOf(book, id))}</b><span class="ix-epi">${esc(epi(id))}</span><span class="ix-no">${starts[i]}</span></button></li>`).join('')}</ol></div>`;
}
const emptyPage = (note) => `<div class="pg-empty"><p class="em-text">${esc(note || '')}</p><div class="tp-orn" aria-hidden="true"></div></div>`;
const blankPage = () => `<div class="pg-blank"><div class="tp-orn" aria-hidden="true"></div></div>`;

/** 英雄 1 人の頁の材料：page＝その 1 頁だけ使う物、flow＝頁に流し込む物（split：文の切れ目で次の頁へ分けてよい） */
function heroParts(id, n) {
  const c = CHARACTERS[id], R = HERO_RECORDS[id] || {}, U = ULTIMATES[id], E = U ? ELEMENT_KINDS[U.element] : null;
  const bond = (b) => `<li><b>${ruby(CHARACTERS[b[0]]?.name || b[0])}</b><span class="bd-rel">${ruby(b[1])}</span><span class="bd-txt">${tx(b[2])}</span></li>`;
  const foe = (f) => `<li><b>${tx(f[0])}</b><span class="bd-rel">${ruby(f[1])}</span><span class="bd-txt">${tx(f[2])}</span></li>`;
  const pair = (list) => `<ul class="rc-list">${(list || []).map((g) => `<li><b>${tx(g[0])}</b>${tx(g[1])}</li>`).join('')}</ul>`;
  return [
    { page: `<div class="pg-plate"><p class="pl-top"><span>其の ${n}</span>${crestOf(id)}</p>${plate(id, c.name)}
      <h3 class="pl-name">${ruby(c.name)}</h3><p class="pl-epi">${esc(R.epithet || '')}</p>
      ${R.quote ? `<blockquote class="pl-quote">「${esc(R.quote)}」</blockquote>` : ''}</div>` },
    ...taleParts(id, R.tale || [c.desc], R.scenes || (R.scene ? [R.scene] : []), head('傳記')),
    { flow: [
      `<section>${head('武具')}<p class="rc-line">${armsText(id)}<small>（${esc(c.armorName)}）</small></p></section>`,
      E ? `<section>${head('屬性')}<p class="rc-line rc-el">${crestOf(id)}<b style="color:${E.deep}">${esc(E.name)}</b>の英雄</p></section>` : '',
      `<section>${head('性能')}${gauges(id)}</section>`,
      U ? `<section>${head('祕技', '代表の技')}<div class="rc-art"><b>${ruby(U.name)}</b><p>${esc(R.art || U.desc)}</p></div></section>` : '',
      // 得手・不得手（戦いの話）を性能・祕技の後に、縁・魔縁（間柄の話）を最後にまとめる（2026-12-13。魔縁を足して 1 人 2 頁に収まらなくなったため）
      R.good ? `<section>${head('得手', '得意な相手')}${pair(R.good)}</section>` : '',
      R.bad ? `<section>${head('不得手', '苦手な相手')}${pair(R.bad)}</section>` : '',
      R.bonds ? `<section>${head('縁', 'ほかの英雄との間柄')}<ul class="rc-bonds">${R.bonds.map(bond).join('')}</ul></section>` : '',
      R.foes ? `<section>${head('魔縁', '魔物との因縁')}<ul class="rc-bonds">${R.foes.map(foe).join('')}</ul></section>` : '',
    ].filter(Boolean) },
  ];
}
function beastParts(id, n, vol) {
  const T = CREATURES[id], R = BEAST_RECORDS[id] || {}, kind = CREATURE_KINDS[T.kind];
  const art = R.art || (T.play?.moves?.[0] || ['', '']);
  const facts = [
    ['等級', esc(vol.tier)],
    ['分類', kind ? `${esc(kind.name)}<small>（${esc(kind.desc.split('。')[0])}）</small>` : '―'],
    ['裝束', `${esc(ERA_NAME[T.era] || T.era || '―')}の装い`],
    ['體力', esc(T.hp)],
    ['致命', T.noFatal ? '効かない' : '入る'],
    ['背刺', T.backstab ? '取れる' : '取れない'],
  ];
  return [
    { page: `<div class="pg-plate"><p class="pl-top"><span>其の ${n}</span><span class="pl-seal">${esc(vol.tier)}</span></p>${plate(id, T.name)}
      <h3 class="pl-name">${ruby(T.name)}</h3><p class="pl-epi">${esc(R.epithet || '')}</p>
      ${R.quote ? `<blockquote class="pl-quote">「${esc(R.quote[0])}」<cite>――${esc(R.quote[1])}</cite></blockquote>` : ''}</div>` },
    ...taleParts(id, R.tale || [T.play?.desc || ''], R.scene ? [R.scene] : [], head('傳聞', '出会った者の話')),
    { flow: [
      `<section>${head('兆', '見分け方')}<p class="rc-line">${esc(R.sign || '')}</p></section>`,
      `<section><dl class="rc-facts">${facts.map(([k, v]) => `<div><dt>${ruby(k)}</dt><dd>${v}</dd></div>`).join('')}</dl></section>`,
      `<section>${head('祕技', '代表の技')}<div class="rc-art"><b>${ruby(art[0])}</b><p>${esc(art[1])}</p></div></section>`,
      R.counter ? `<section>${head('對策', '戦い方')}<p class="rc-line">${esc(R.counter)}</p></section>` : '',
    ].filter(Boolean) },
  ];
}

// ---- 音 ----
function sfx(kind) {
  try {
    if (!audio.ctx || audio.ctx.state !== 'running') return;
    const o = outlet({ gain: 0.55 });
    if (kind === 'page') {   // 紙のこすれる音 2 つ
      noiseHit(o, { dur: 0.32, type: 'bandpass', freq: 3200, freqEnd: 1200, q: 0.7, attack: 0.06, gain: 0.16 });
      noiseHit(o, { t: 0.22, dur: 0.12, type: 'highpass', freq: 2600, q: 0.5, attack: 0.005, gain: 0.12 });
    } else if (kind === 'open') {   // 革の表紙がきしみ、机に倒れる
      noiseHit(o, { dur: 0.5, type: 'bandpass', freq: 900, freqEnd: 500, q: 2.2, attack: 0.12, gain: 0.12 });
      noiseHit(o, { t: 0.72, dur: 0.18, type: 'lowpass', freq: 380, q: 0.8, attack: 0.004, gain: 0.5 });
      toneHit(o, { t: 0.72, dur: 0.16, f0: 95, f1: 60, gain: 0.25 });
    } else if (kind === 'take') {   // 書架から本を抜く
      noiseHit(o, { dur: 0.28, type: 'bandpass', freq: 1500, freqEnd: 700, q: 1.2, attack: 0.03, gain: 0.14 });
    } else if (kind === 'chain') {   // 封じの鎖が鳴る
      for (let i = 0; i < 5; i++) noiseHit(o, { t: i * 0.07, dur: 0.09, type: 'bandpass', freq: 4200 + i * 300, q: 6, attack: 0.002, gain: 0.22 });
      toneHit(o, { t: 0.02, dur: 0.4, f0: 1850, type: 'triangle', gain: 0.05 });
    }
  } catch { /* 音が出せない時は黙って */ }
}

/**
 * @param {object} o
 * @param {() => object} o.hall 大廳の 3D（圖鑑の間は動きを流さない）
 * @param {() => void} o.onClose 圖鑑を閉じる（大廳へ戻る。書架から閉じた時だけ）
 */
export function createCodex({ hall, onClose }) {
  const room = document.getElementById('codex');
  const stage = document.getElementById('codex-stage');
  const headEl = document.getElementById('codex-head');
  const shelf = document.getElementById('codex-shelf');
  const desk = document.getElementById('codex-desk');
  const bookEl = document.getElementById('codex-book');
  const toastEl = document.getElementById('codex-toast');
  const prevBtn = room.querySelector('[data-pad="prev"]'), nextBtn = room.querySelector('[data-pad="next"]');
  let open = false, cur = null, busy = false;   // cur：開いている本 { book, vol, theme, art, spreads, at }

  // 写真を画面いっぱいに（はみ出す分は切る）。頁の字の大きさは頁の高さ（cqh）で決まる
  function fitStage() {
    const vw = room.clientWidth || innerWidth, vh = room.clientHeight || innerHeight;
    const s = Math.max(vw / RES[0], vh / RES[1]);
    const w = RES[0] * s, h = RES[1] * s;
    Object.assign(stage.style, { width: `${w}px`, height: `${h}px`, left: `${(vw - w) / 2}px`, top: `${(vh - h) / 2}px` });
  }

  // ---- 書架 ----
  const allVols = () => [...HERO_VOLUMES.map((v) => ['hero', v]), ...BEAST_VOLUMES.map((v) => ['beast', v])];
  const sealedOf = (v) => !BOOK_ART.themes[v.theme]?.open;
  function renderShelf() {
    const S = BOOK_ART.shelf;
    shelf.innerHTML = `<div class="cx-photo" style="background-image:url(${S.img})"></div>`;
    for (const [book, v] of allVols()) {
      const b = S.books[v.theme];
      if (!b) continue;
      const n = volumeEntries(book, v).length;
      const tip = sealedOf(v) ? '封' : n ? `${n} ${book === 'hero' ? '名' : '體'}` : '未記';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cx-vol';
      btn.dataset.book = book; btn.dataset.vol = v.id;
      btn.setAttribute('aria-label', `${v.name}（${tip}）`);
      btn.innerHTML = `<span class="cx-tip">${ruby(v.name)}<small>${esc(v.tier ? `${v.tier}・${v.sub}` : v.sub)}・${esc(tip)}</small></span>`;
      shelf.append(place(btn, b));
    }
  }
  /** 書架の写真から本の所だけを切り抜いた物（手に取る・揺らす動きに使う） */
  function liftOf(theme, gap) {
    const b = BOOK_ART.shelf.books[theme];
    if (gap) shelf.append(place(div('cx-gap'), b));   // 本を抜いた後の暗い隙間
    const el = crop(place(div('cx-lift'), b), BOOK_ART.shelf.img, b);
    shelf.append(el);
    return el;
  }
  function toast(text) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    toastEl.classList.remove('show'); void toastEl.offsetWidth; toastEl.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => { toastEl.hidden = true; }, 2600);
  }

  // ---- 本を開く ----
  async function openBook(book, volId) {
    if (busy) return;
    const vol = (book === 'hero' ? HERO_VOLUMES : BEAST_VOLUMES).find((v) => v.id === volId);
    if (!vol) return;
    const theme = vol.theme, art = BOOK_ART.themes[theme];
    if (sealedOf(vol)) {   // 封じられた本：鎖が鳴って、本が揺れるだけ
      const lift = liftOf(theme);
      sfx('chain');
      lift.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-1.2%) rotate(-.6deg)' }, { transform: 'translateX(1.2%) rotate(.6deg)' },
        { transform: 'translateX(-.8%)' }, { transform: 'translateX(.5%)' }, { transform: 'translateX(0)' }], { duration: 520, easing: 'ease-out' }).onfinish = () => lift.remove();
      toast(vol.note || '封じられている');
      return;
    }
    busy = true;
    toastEl.hidden = true; clearTimeout(toast.t);
    shelf.classList.add('taking');   // 札を出さない
    // 書架から本を手に取る：本が少し前へ出て、書架ごと本へ寄る
    const b = BOOK_ART.shelf.books[theme];
    const lift = liftOf(theme, true);
    sfx('take');
    const ready = Promise.all([loadImg(art.cover), loadImg(art.open)]);
    await lift.animate([{ transform: 'none', boxShadow: '0 0 0 rgba(0,0,0,0)' }, { transform: 'translateY(-1.5%) scale(1.07)', boxShadow: '0 1.2vmin 2.4vmin rgba(0,0,0,.75)' }],
      { duration: 280, easing: 'ease-out', fill: 'forwards' }).finished;
    const ox = pct((b[0] + b[2]) / 2), oy = pct((b[1] + b[3]) / 2);
    shelf.style.transformOrigin = `${ox} ${oy}`;
    await Promise.all([ready, shelf.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' }).finished]);
    lift.remove(); shelf.querySelectorAll('.cx-gap').forEach((g) => g.remove()); shelf.classList.remove('taking');

    cur = { book, vol, theme, art, spreads: [], at: -1 };
    bookEl.className = `cx-book cx-theme-${theme}`;
    bookEl.innerHTML = '';
    bookEl.append(
      div('cx-photo base'),
      place(div('cx-page l'), art.pages.L), place(div('cx-page r'), art.pages.R),
      div('cx-photo cover'),
    );
    bookEl.querySelector('.base').style.backgroundImage = `url(${art.open})`;
    bookEl.querySelector('.cover').style.backgroundImage = `url(${art.cover})`;
    shelf.hidden = true; desk.hidden = false;
    shelf.getAnimations().forEach((a) => a.cancel()); shelf.style.transformOrigin = '';
    headEl.innerHTML = ruby(`${book === 'hero' ? '英雄之書' : '魔物之書'}・${vol.name}`);
    paginate();
    updateNav();
    await desk.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' }).finished;
    await openCover();
    busy = false;
    updateNav();
  }

  /** 表紙を開く：閉じた本の写真の表紙の所を切り抜いた板を、背を軸に左へ倒す。裏は開いた本の写真の左側 */
  async function openCover() {
    const { art } = cur, cb = art.coverBox;
    const coverPhoto = bookEl.querySelector('.cx-photo.cover');
    const w = cb[2] - cb[0], back = [cb[0] - w, cb[1], cb[0], cb[3]];
    const flap = place(div('cx-flap'), cb);
    const front = crop(div('fl-face front'), art.cover, cb), rear = crop(div('fl-face rear'), art.open, back);
    front.append(div('fl-shade')); rear.append(div('fl-shade'));
    flap.append(front, rear);
    bookEl.append(flap);
    showSpread(0, false);
    bookEl.classList.add('opening');
    sfx('open');
    // 右の半分（閉じた本の所）は、表紙が持ち上がるとすぐ開いた本の写真になる。左の半分（机）は、表紙が倒れてくる後半で消す
    coverPhoto.style.clipPath = `inset(0 ${pct(1 - cb[0])} 0 0)`;
    const ease = 'cubic-bezier(.45,.05,.3,1)';
    const anims = [
      flap.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-90deg) translateZ(1px)', offset: 0.5 }, { transform: 'rotateY(-180deg)' }], { duration: OPEN_MS, easing: ease, fill: 'forwards' }),
      front.querySelector('.fl-shade').animate([{ opacity: 0 }, { opacity: 0.4 }], { duration: OPEN_MS / 2, easing: ease, fill: 'forwards' }),
      rear.querySelector('.fl-shade').animate([{ opacity: 0.18 }, { opacity: 0 }], { duration: OPEN_MS / 2, delay: OPEN_MS / 2, easing: ease, fill: 'both' }),
      coverPhoto.animate([{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: OPEN_MS, fill: 'forwards' }),
    ];
    await Promise.all(anims.map((a) => a.finished));
    flap.remove(); coverPhoto.remove();
    bookEl.classList.remove('opening');
    bookEl.querySelectorAll('.cx-page .pg').forEach((p) => p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }));
  }

  // ---- 頁を割り付ける：材料を、頁の大きさに合わせて頁へ流し込む ----
  function paginate() {
    const { book, vol, theme } = cur;
    const ids = volumeEntries(book, vol);
    const m = div('cx-page r measure');
    const mp = div('pg');
    m.append(mp); bookEl.append(m);
    const over = () => mp.scrollHeight > mp.clientHeight + 1;
    const pages = [];   // 頁の html
    const entryOf = [];   // その頁が載せている者の番号（目次の頁の番号を数えるため）
    let n = 0;
    // 次に埋める頁が左か右かで、測る頁も左右を替える（左右で頁の大きさや、字を避ける所＝血の跡などが違う。2026-12-12）
    const setSide = () => { const s = pages.length % 2 ? 'r' : 'l'; m.className = `cx-page ${s} measure`; place(m, cur.art.pages[s.toUpperCase()]); };
    const push = (html) => { pages.push(html); entryOf.push(n); setSide(); };
    const floats = [];   // 今の頁に入りきらず、次の頁の頭に置くのを待っている挿絵（名場面）
    // 今の頁を閉じる。待っている挿絵があれば、1 枚だけ次の頁の頭に置く（続きの字はその下へ）
    const flush = () => {
      if (mp.childNodes.length) { const html = mp.innerHTML; mp.innerHTML = ''; push(html); }
      if (floats.length) mp.append(node(floats.shift()));
    };
    const drain = () => { while (mp.childNodes.length || floats.length) flush(); };   // 待っている挿絵も全部頁にする
    // 挿絵：前に待っている物が無く、今の頁の残りに入るならそこへ。入らなければ待たせる（字は流し続ける）
    const placeFig = (html) => {
      if (!floats.length) { const el = node(html); mp.append(el); if (!over()) return; el.remove(); }
      floats.push(html);
    };
    const node = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
    function addFlow(part) {
      part.flow.forEach((html, idx) => {
        const hd = idx === 0 && part.head ? node(part.head) : null;   // 見出しは、最初の段落と同じ頁に置く
        const el = node(html);
        if (hd) mp.append(hd);
        mp.append(el);
        if (!over()) return;
        el.remove();
        if (!(part.split && el.tagName === 'P')) {   // 分けない物（記錄の節）：見出しごと次の頁へ（新しい頁にも入りきらない時は、はみ出す分が切れる）
          if (hd) hd.remove();
          flush();
          if (hd) mp.append(hd);
          mp.append(el);
          if (over() && mp.firstElementChild?.matches('.cx-scene')) {   // 頭に置いた挿絵の下に入らない：挿絵だけの頁にして、次の頁へ
            el.remove(); if (hd) hd.remove();
            flush();
            if (hd) mp.append(hd);
            mp.append(el);
          }
          return;
        }
        // 段落：文の切れ目「。」で、入るところまで入れ、残りを次の頁へ。
        // 文字ではなく html のまま分ける（ふりがな <ruby> を壊さない。「。」はふりがなの中に無いので、html の途中で切れることはない。2026-12-13）
        let headDone = !hd, used = false;
        let p = el.cloneNode(false); mp.append(p);
        let acc = '';
        for (const s of el.innerHTML.split(/(?<=。)/).filter(Boolean)) {
          p.innerHTML = acc + s;
          if (!over()) { acc += s; continue; }
          p.innerHTML = acc;
          if (acc) { used = true; headDone = true; } else { p.remove(); if (!headDone) hd.remove(); }
          flush();
          if (!headDone) { mp.append(hd); headDone = true; }
          p = el.cloneNode(false);
          if (used) p.classList.add('cont');
          p.innerHTML = acc = s; mp.append(p);
          used = true;
        }
      });
    }
    // 扉と目次（目次は後で番号を入れる）
    push(titlePage(book, vol, theme));
    push('');
    const starts = [];
    if (!ids.length) pages[1] = emptyPage(vol.note);
    ids.forEach((id, i) => {
      n = i + 1;
      starts.push(pages.length + 1);
      for (const part of (book === 'hero' ? heroParts(id, n) : beastParts(id, n, vol))) {
        if (part.fig) placeFig(part.fig);
        else if (part.page != null) { drain(); push(part.page); } else addFlow(part);
      }
      drain();
      if (pages.length % 2) push(blankPage());   // 次の者は、見開きの左の頁から
    });
    if (ids.length) pages[1] = indexPage(book, ids, starts);
    m.remove();
    cur.spreads = [];
    for (let i = 0; i < pages.length; i += 2) cur.spreads.push([wrap(pages[i], i + 1), wrap(pages[i + 1] ?? blankPage(), i + 2)]);
  }
  const wrap = (html, no) => `<div class="pg">${html}</div>${no > 2 ? `<span class="pg-folio">${no}</span>` : ''}`;

  const pageL = () => bookEl.querySelector('.cx-page.l'), pageR = () => bookEl.querySelector('.cx-page.r');
  function showSpread(i, fade = true) {
    const [L, R] = cur.spreads[i];
    pageL().innerHTML = L; pageR().innerHTML = R;
    cur.at = i;
    if (fade) bookEl.querySelectorAll('.cx-page .pg').forEach((p) => p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 }));
  }

  /** 見開き to へ捲る */
  function turn(to) {
    if (!cur || busy || to === cur.at || to < 0 || to >= cur.spreads.length) return;
    const fwd = to > cur.at, [L2, R2] = cur.spreads[to], art = cur.art;
    if (cur.theme === 'mirai') {   // 未來卷は硝子の板：頁は捲らず、光の字が入れ替わる
      busy = true;
      const ps = bookEl.querySelectorAll('.cx-page');
      Promise.all([...ps].map((p) => p.animate([{ opacity: 1, filter: 'none' }, { opacity: 0, filter: 'blur(2px) brightness(2)' }], { duration: 200, fill: 'forwards' }).finished)).then(() => {
        showSpread(to, false);
        ps.forEach((p) => { p.getAnimations().forEach((a) => a.cancel()); p.animate([{ opacity: 0, transform: `translateX(${fwd ? 2 : -2}%)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); });
        busy = false; updateNav();
      });
      sfx('page');
      return;
    }
    const L = pageL(), R = pageR();
    const from = fwd ? art.pages.R : art.pages.L, toBox = fwd ? art.pages.L : art.pages.R;
    const leaf = place(div(`cx-leaf ${fwd ? 'fwd' : 'bwd'}`), from);
    // 捲る紙：表は今の頁（前へなら右、後ろへなら左）、裏は捲った先の頁。紙は開いた本の写真の、その頁の所を切り抜いた物
    const front = crop(div(`cx-page ${fwd ? 'r' : 'l'} face`, (fwd ? R : L).innerHTML), art.open, from);
    const back = crop(div(`cx-page ${fwd ? 'l' : 'r'} face backface`, fwd ? L2 : R2), art.open, toBox);
    const shadeF = div('cx-shade'), shadeB = div('cx-shade');
    front.append(shadeF); back.append(shadeB);
    leaf.append(front, back);
    // 下の頁は、捲った先の物にしておく
    if (fwd) R.innerHTML = R2; else L.innerHTML = L2;
    bookEl.append(leaf);
    busy = true;
    sfx('page');
    const deg = fwd ? -180 : 180, ease = 'cubic-bezier(.42,.06,.32,1)';
    const a = leaf.animate([{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${deg * 0.5}deg) translateZ(2px)` }, { transform: `rotateY(${deg}deg)` }], { duration: TURN_MS, easing: ease });
    shadeF.animate([{ opacity: 0 }, { opacity: 0.5 }], { duration: TURN_MS / 2, fill: 'forwards' });
    shadeB.animate([{ opacity: 0.5 }, { opacity: 0 }], { duration: TURN_MS / 2, delay: TURN_MS / 2, fill: 'both' });
    a.onfinish = () => {
      if (fwd) L.innerHTML = L2; else R.innerHTML = R2;
      leaf.remove();
      cur.at = to; busy = false;
      updateNav();
    };
  }
  function updateNav() {
    const at = cur?.at ?? -1, n = cur?.spreads.length ?? 0;
    prevBtn.hidden = nextBtn.hidden = !cur;
    prevBtn.disabled = !cur || at <= 0;
    nextBtn.disabled = !cur || at < 0 || at >= n - 1;
  }

  function toShelf() {
    if (busy && cur) return;
    cur = null; busy = false;
    desk.hidden = true; shelf.hidden = false;
    shelf.getAnimations().forEach((a) => a.cancel());
    shelf.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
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
    if (t.closest('#codex-back') || t.closest('#codex-close')) { if (cur) toShelf(); else if (!busy) onClose(); }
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
    else if (e.key === 'Escape') { if (cur) toShelf(); else if (!busy) onClose(); e.preventDefault(); }
  });
  window.addEventListener('resize', () => {
    if (!open) return;
    fitStage();
    if (cur && !busy) { const at = cur.at; paginate(); showSpread(Math.min(Math.max(at, 0), cur.spreads.length - 1), false); updateNav(); }
  });

  renderShelf();
  return {
    /** 圖鑑を開く（書架から） */
    open() {
      open = true;
      hall()?.direct?.(null);
      room.hidden = false;
      fitStage();
      toShelf();
    },
    /** 閉じる */
    close() {
      open = false;
      room.hidden = true;
      cur = null; busy = false;
      desk.hidden = true; shelf.hidden = false;
    },
    get isOpen() { return open && !room.hidden; },
  };
}
