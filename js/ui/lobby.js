// 題の画面と大廳、試合の前に選ぶ画面の流れ（画面の文字とボタンだけ。後ろの 3D の広間は render/hall.js）
//   題（蠱毒・読み込み）→「入」→ 大廳（教練・戰鬥・圖鑑・設定）→ 戰鬥（蠱毒）→ 戰場（森）→ 人物・武器 → 兵器・變異 →「開戰」
//   教練は、人物・武器 → 教練の札（その人物でできる教練だけ）。選ぶとすぐ始まる（2026-11-28。利用者の指示）
//   訓練場（2026-12-12）は、教練と同じ人物の画面で英雄か魔物を選び、「入場」で訓練場を作るように読み込み直す（core/resume.js の enterArena）
//   人物・武器を替えると、大廳に立つ人物も替わる（onShow）
import { hasName } from '../core/profile.js';
import { askName } from './namer.js';
import { L } from './labels.js';
import { ruby, rubyIn } from './ruby.js';
import { CHARACTERS, CREATURES, MODES, MAPS, ARMS, MUTATIONS, PHASES, HERO_ARMS, heroArm } from '../game/data.js';
import { resolveLoadout } from '../game/match.js';
import { createCodex } from './codex.js';
import { LESSONS, LESSON_ORDER } from '../game/tutorial.js';
import { ICONS } from './icons.js';
import { takeResume, arenaMark, enterArena } from '../core/resume.js';

// 武器の枠：右手（主の武器）・左手（楯）・持替（天翔弓聖の近接武器）・護符（天啓聖者）。2026-12-01 から英雄ごとに専用の 1 つ（選ばない）
const SLOTS = [['main', L.main], ['shield', L.shield], ['side', L.side]];
const eraOf = (char) => CHARACTERS[char].era ?? 'medieval';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 画面の順番と見出し（大廳は数えない）。戰鬥の 4 つと、教練の 2 つ
const STEPS = ['mode', 'map', 'char', 'arms'];
const TSTEPS = ['tchar', 'tutorial'];
const HEADS = { hall: L.hall, codex: L.codex, tchar: `教練・${L.person}`, arena: `訓練場・${L.person}`, tutorial: '教練', mode: L.battle, map: L.map, char: `${L.person}・${L.weapon}`, arms: `${L.arms}・${L.mutation}` };
const BACK = { codex: 'hall', tchar: 'hall', tutorial: 'tchar', mode: 'hall', map: 'mode', char: 'map', arms: 'char' };

/**
 * @param {object} o
 * @param {() => void} o.onEnter 題の画面から大廳へ入ったとき（音を出せるようにし、3D の広間を出す）
 * @param {(char: string, loadout: object) => void} o.onShow 大廳に立たせる人物（キャラと武器）が変わったとき
 * @param {() => void} o.onSettings 大廳の「設定」
 * @param {() => object} o.hall 大廳の 3D（圖鑑で人物の動きを流し、武器を見せる）
 */
export function createLobby({ onGate = () => {}, onEnter = () => {}, onHall = () => {}, onShow = () => {}, onSettings = () => {}, onResume = null, hall = () => null } = {}) {
  const title = document.getElementById('title');
  const gate = document.getElementById('gate'), fade = document.getElementById('fade');
  // 題の画面の設定ボタン（題曲の版・音の大きさ）
  const gear = document.getElementById('title-settings');
  gear.innerHTML = ICONS.gear;
  // index.html に書いた見出し・ボタン・設定の読みにくい漢字に、ふりがなを付ける（ui/ruby.js）
  rubyIn(document, '[data-ruby], [data-ruby-all] button');
  gear.addEventListener('click', () => onSettings());
  // 最初に触れる画面：触れたら音を出せるようにして題の曲を流し、題の画面を出す。
  // iPad の Safari は、指が触れた瞬間（pointerdown）ではなく、指を離したとき（click）しか音を許さないので click で受ける
  const openGate = (e) => {
    e?.preventDefault?.();
    gate.removeEventListener('click', openGate);
    onGate();
    gate.classList.add('gone');
    title.hidden = false;
    setTimeout(() => { gate.hidden = true; }, 900);
  };
  gate.addEventListener('click', openGate);
  // 試合・教練から戻ってきたとき（core/resume.js）：最初の画面と題の画面を飛ばして、読み込みが済んだら大廳から始める
  const resume = takeResume();
  if (resume) {
    gate.removeEventListener('click', openGate);
    gate.hidden = true;
    title.hidden = false;
    title.classList.add('resuming');   // 題の文字は出さず、「讀込中」だけを出す
  }
  const enterBtn = document.getElementById('start');
  const lobby = document.getElementById('lobby');
  const head = document.getElementById('lobby-title'), stepEl = document.getElementById('lobby-step');
  const backBtn = document.getElementById('lobby-back'), fightBtn = document.getElementById('fight');
  const panes = Object.fromEntries([...lobby.querySelectorAll('.pane')].map((p) => [p.dataset.pane, p]));

  // ---- 選んでいる物 ----
  // side・beast：教練で英雄か魔物か（2026-12-05。魔物は操作できる物＝CREATURES の play があるものだけ）
  const BEASTS = Object.keys(CREATURES).filter((id) => CREATURES[id].play);
  const pick = { mode: 'kodoku', map: 'forest', char: 'shield', arms: null, mutation: null, side: 'hero', beast: BEASTS[0] || null };
  const loadouts = Object.fromEntries(Object.keys(CHARACTERS).map((id) => [id, resolveLoadout(id)]));
  // 大廳に立たせる人物：教練の画面で魔物を選んでいる間は、その魔物
  const beastNow = () => (TSTEPS.includes(step) && pick.side === 'beast' && pick.beast ? pick.beast : null);
  const show = () => onShow(pick.char, { ...loadouts[pick.char], ...(beastNow() ? { creature: beastNow() } : {}) });

  // ---- 画面の切り替え ----
  const codex = createCodex({ hall, onClose: () => go('hall') });   // 圖鑑は画面一面の本（2026-12-12）。閉じると大廳へ
  let step = 'hall';
  // 人物の画面（tchar）を、教練の前と訓練場の前のどちらで出しているか（2026-12-12。同じ画面を使う。「次」が「入場」になる）
  let flow = 'tutorial';
  const tStart = panes.tchar?.querySelector('.start'), tStartLabel = tStart?.innerHTML || '';
  function go(to) {
    if (to === 'arena') { flow = 'arena'; to = 'tchar'; }
    else if (to === 'tchar' && step === 'hall') flow = 'tutorial';
    // 圖鑑を閉じたら、動きと武器を片付けて、選んでいる人物を立たせ直す
    if (step === 'codex' && to !== 'codex') { codex.close(); show(); }
    const was = beastNow();
    step = to;
    if (beastNow() !== was) show();   // 教練の画面に入った・出た：大廳の人物を魔物・英雄に替える
    for (const [k, p] of Object.entries(panes)) p.hidden = k !== to;
    const arenaFlow = to === 'tchar' && flow === 'arena';
    head.innerHTML = ruby(HEADS[arenaFlow ? 'arena' : to]);   // 読みにくい漢字にはふりがな（ui/ruby.js）
    const seq = TSTEPS.includes(to) ? TSTEPS : STEPS, i = seq.indexOf(to);
    stepEl.textContent = arenaFlow ? '' : i >= 0 ? `${i + 1} / ${seq.length}` : '';
    if (tStart) tStart.innerHTML = arenaFlow ? ruby('入場') : tStartLabel;
    backBtn.hidden = to === 'hall';
    if (to === 'hall') renderWho();
    if (to === 'arms') renderArms();
    if (to === 'tchar') renderSide();   // 戰鬥の人物の画面で英雄を替えた後でも、魔物を選んでいれば魔物の説明に
    if (to === 'tutorial') renderLessons();
    if (to === 'codex') codex.open();
  }
  backBtn.addEventListener('click', () => go(BACK[step] || 'hall'));
  lobby.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]');
    // 訓練場の「入場」：選んだ英雄（魔物）で、訓練場を作るように読み込み直す
    if (g && g.dataset.go === 'tutorial' && step === 'tchar' && flow === 'arena') {
      if (lobby.dataset.busy) return;
      lobby.dataset.busy = '1';
      g.textContent = `${L.loading}…`;
      enterArena({ char: pick.char, creature: pick.side === 'beast' ? pick.beast : null });
      return;
    }
    if (g) { go(g.dataset.go); return; }
    if (e.target.closest('[data-act="settings"]')) onSettings();
  });

  // ---- 大廳：今の人物と武器 ----
  const who = document.getElementById('hall-who');
  function renderWho() {
    const lo = loadouts[pick.char];
    // 英雄専用の武器の名前（「蒼牙」など）
    const gear = ['main', 'shield', 'side'].filter((slot) => lo[slot]).map((slot) => heroArm(pick.char, slot, lo[slot]).name);
    if (HERO_ARMS[pick.char]?.talisman) gear.push(HERO_ARMS[pick.char].talisman.name);
    who.innerHTML = `<b>${ruby(CHARACTERS[pick.char].name)}</b><span>${gear.map(ruby).join('・')}</span>`;
  }

  // ---- 教練（チュートリアル。game/tutorial.js）：人物・武器を選んでから（tchar）、札を選ぶとすぐ始まる ----
  //   札は、選んだ人物でできる教練だけ（みんなの教練と、その人物だけの教練。楯劍騎士の「防禦」・祓魔僧の「奇跡」など）
  let startFn = null;   // 試合を始める（ready で受け取る）
  const lessonEl = document.getElementById('lesson-list'), lessonNote = document.getElementById('lesson-note');
  function renderLessons() {
    // 魔物を選んでいれば、その魔物の教練だけ（LESSONS の creature）。英雄なら、魔物の教練は出さない
    const beast = beastNow();
    const name = beast ? CREATURES[beast].name : CHARACTERS[pick.char].name;
    lessonNote.innerHTML = `${ruby(name)}で行う。選ぶとすぐ始まる。手順は画面の左に出る`;
    const fits = (t) => (beast ? t.creature === beast : !t.creature && (!t.char || t.char === pick.char));
    lessonEl.innerHTML = LESSON_ORDER.filter((id) => fits(LESSONS[id])).map((id) => {
      const t = LESSONS[id];
      return `<button type="button" class="pick" data-lesson="${id}"><span class="pick-name">${ruby(t.name)}</span>
        ${t.char ? `<span class="pick-when">${ruby(name)}だけの教練</span>` : ''}<span class="pick-desc">${esc(t.desc)}</span></button>`;
    }).join('');
  }
  lessonEl.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-lesson]');
    if (!b || !startFn || lessonEl.dataset.busy) return;
    lessonEl.dataset.busy = '1';
    b.querySelector('.pick-desc').textContent = `${L.loading}…`;
    const id = b.dataset.lesson, char = LESSONS[id].char || pick.char, creature = LESSONS[id].creature || null;
    try { await startFn(char, { ...loadouts[char], tutorial: id, ...(creature ? { creature } : {}) }); } finally { lobby.hidden = true; }
  });

  // ---- 戰鬥・戰場：1 つだけの札（今は蠱毒と森だけ） ----
  function cards(el, table, key) {
    el.innerHTML = Object.entries(table).map(([id, m]) => `<button type="button" class="card${pick[key] === id ? ' sel' : ''}" data-id="${id}" aria-pressed="${pick[key] === id}">
      <b>${ruby(m.name)}</b><span>${esc(m.desc)}</span></button>`).join('');
    el.onclick = (e) => {
      const b = e.target.closest('.card');
      if (!b) return;
      pick[key] = b.dataset.id;
      cards(el, table, key);
    };
  }
  cards(document.getElementById('mode-list'), MODES, 'mode');
  cards(document.getElementById('map-list'), MAPS, 'map');

  // ---- 人物・武器（試合の途中では替えられない。模型と動きがまだ無い物は「未完」で選べない） ----
  //   戰鬥の「人物・武器」と、教練の「人物」の 2 か所に同じ物を出す（選んでいる人物は 1 つ。どちらで替えても大廳の人物が替わる）
  const charPanes = [['char-select', 'char-desc', 'loadout'], ['tchar-select', 'tchar-desc', 'tloadout']]
    .map(([l, d, o]) => ({ list: document.getElementById(l), desc: document.getElementById(d), lo: document.getElementById(o) }))
    .filter((c) => c.list && c.desc && c.lo);
  // 武器は英雄専用の 1 つ（2026-12-01。利用者の指示：選ぶのはやめる）：名前と種類を出すだけ（押せない）
  const loadoutHtml = () => {
    const cur = loadouts[pick.char];
    const rows = SLOTS.filter(([slot]) => cur[slot]).map(([slot, label]) => [label, heroArm(pick.char, slot, cur[slot])]);
    const t = HERO_ARMS[pick.char]?.talisman;
    if (t) rows.push([t.kind, { name: t.name, kind: t.kind }]);
    return rows.map(([label, a]) => `<div class="lo-row" role="group" aria-label="${label}">
      <span class="lo-label">${label}</span>
      <div class="lo-opts"><span class="lo-btn sel lo-fixed">${a.name}<small>${a.kind}</small></span></div>
    </div>`).join('');
  };
  const renderLoadout = () => {
    const html = loadoutHtml();
    for (const c of charPanes) { c.lo.innerHTML = html; rubyIn(c.lo, '.lo-btn'); }
  };
  const renderChar = () => {
    for (const c of charPanes) {
      for (const b of c.list.children) b.classList.toggle('sel', b.dataset.id === pick.char);
      c.desc.textContent = CHARACTERS[pick.char].desc;
    }
    renderLoadout();
  };
  for (const c of charPanes) {
    for (const [id, ch] of Object.entries(CHARACTERS)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'char-btn';
      b.dataset.id = id;
      b.innerHTML = ruby(ch.name);
      b.addEventListener('click', () => { pick.char = id; renderChar(); show(); });
      c.list.appendChild(b);
    }
  }
  renderChar();

  // ---- 教練の人物：英雄か魔物か（2026-12-05）。魔物は、操作できる魔物の札と、その説明と技 ----
  const sideEl = document.getElementById('tside'), beastList = document.getElementById('tbeast-select');
  const tList = document.getElementById('tchar-select'), tDesc = document.getElementById('tchar-desc'), tLo = document.getElementById('tloadout');
  const tNote = document.getElementById('tchar-note'), heroNote = tNote?.textContent || '';
  const renderSide = () => {
    const beast = pick.side === 'beast';
    if (tNote) tNote.textContent = flow === 'arena' ? `訓練場で${beast ? '操作する魔物' : '使う英雄'}を選ぶ。相手・相手の状態・自分の溜まりは、訓練場の中の板で選べる`
      : beast ? '教練で操作する魔物を選ぶ（魔物は今は教練・訓練場だけ。戰鬥では英雄のまま）' : heroNote;
    for (const b of sideEl?.children || []) { const on = b.dataset.side === pick.side; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }
    if (tList) tList.hidden = beast;
    if (beastList) beastList.hidden = !beast;
    if (!beast) { renderChar(); return; }
    for (const b of beastList.children) b.classList.toggle('sel', b.dataset.id === pick.beast);
    const T = CREATURES[pick.beast];
    tDesc.textContent = T.play.desc || '';
    tLo.innerHTML = (T.play.moves || []).map(([name, what]) => `<div class="lo-row" role="group" aria-label="${esc(name)}">
      <span class="lo-label">${ruby(name)}</span><div class="lo-opts"><span class="lo-btn sel lo-fixed">${esc(what)}</span></div></div>`).join('');
  };
  if (sideEl && beastList) {
    for (const id of BEASTS) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'char-btn'; b.dataset.id = id; b.innerHTML = ruby(CREATURES[id].name);
      b.addEventListener('click', () => { pick.beast = id; renderSide(); show(); });
      beastList.appendChild(b);
    }
    sideEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-side]');
      if (!b || b.dataset.side === pick.side) return;
      if (b.dataset.side === 'beast' && !BEASTS.length) return;
      pick.side = b.dataset.side;
      renderSide();
      show();
    });
    // 英雄の札を押したら、英雄の側へ戻す（戰鬥の人物の画面と同じ札）
    tList?.addEventListener('click', () => { if (pick.side !== 'hero') { pick.side = 'hero'; renderSide(); } });
  }

  // ---- 兵器・變異：キャラの時代のものから、それぞれ 1 つ（強いほど遅く届く） ----
  const armsEl = document.getElementById('arms-list'), mutEl = document.getElementById('mut-list');
  const when = (tier) => `${PHASES[tier - 1]?.name ?? ''}を越えると届く`;
  function picks(el, table, key, extra) {
    const era = eraOf(pick.char);
    const ids = Object.keys(table).filter((id) => table[id].era === era).sort((a, b) => table[a].tier - table[b].tier);
    if (!ids.includes(pick[key])) pick[key] = ids[0] ?? null;
    el.innerHTML = ids.map((id) => {
      const m = table[id], on = pick[key] === id;
      return `<button type="button" class="pick${on ? ' sel' : ''}" data-id="${id}" aria-pressed="${on}">
        <span class="pick-name">${ruby(m.name)}${m.planned ? `<small>${L.planned}</small>` : ''}</span>
        <span class="pick-when">${esc(when(m.tier))}</span>
        <span class="pick-desc">${esc(m.desc)}${extra ? esc(extra(m)) : ''}</span></button>`;
    }).join('');
    el.onclick = (e) => {
      const b = e.target.closest('.pick');
      if (!b) return;
      pick[key] = b.dataset.id;
      picks(el, table, key, extra);
    };
  }
  function renderArms() {
    picks(armsEl, ARMS, 'arms');
    picks(mutEl, MUTATIONS, 'mutation', (m) => `（クリーチャーは${m.creature ?? L.creatureTbd}）`);
  }

  return {
    /** 読み込みの進み具合 */
    progress(done, total) {
      enterBtn.textContent = `${L.loading}… ${Math.round((done / total) * 100)}%`;
    },
    /**
     * 読み込みが終わったら、題の画面の「入」を押せるようにする
     * @param {(char: string, loadout: object) => Promise<void>} onStart 「開戰」：試合を始める（loadout に兵器・變異・戰鬥・戰場も入れる）
     */
    ready(onStart) {
      startFn = onStart;   // 教練の札からも始める
      enterBtn.disabled = false;
      enterBtn.textContent = L.enter;
      const arena = arenaMark();
      if (arena) {
        // 訓練場へ入る（2026-12-12）：題の画面も大廳も飛ばして、すぐ始める（曲は流さない。音は次に画面に触れたときから）
        onHall();
        const char = CHARACTERS[arena.char] ? arena.char : pick.char;
        const creature = arena.creature && CREATURES[arena.creature]?.play ? arena.creature : null;
        pick.char = char;
        Promise.resolve(onStart(char, { ...loadouts[char], training: true, ...(creature ? { creature } : {}) }))
          .catch((err) => { console.error(err); window.__showError?.(`訓練場を始められませんでした: ${err.message}`); })
          .finally(() => {
            title.hidden = true;
            title.classList.remove('resuming');
            lobby.hidden = true;
            document.getElementById('returning')?.setAttribute('hidden', '');
          });
        return;
      }
      if (resume) {
        // 大廳へ戻ってきた：すぐ大廳を出す（曲は、次に画面に触れたときから流れる。iPad は触れるまで音を出せない）
        onResume?.();
        onHall();
        show();
        title.hidden = true;
        title.classList.remove('resuming');
        lobby.hidden = false;
        go('hall');
        document.getElementById('returning')?.setAttribute('hidden', '');
      }
      let entering = false;
      enterBtn.addEventListener('click', async () => {
        if (entering) return;
        if (!gate.hidden) openGate();
        // 名乘（2026-12-03。利用者の指示：入った時に名前を書かせる）：名前がまだ無ければ、先に決めてもらう（ui/namer.js）
        if (!hasName()) {
          entering = true;
          await askName({ required: true });
          entering = false;
        }
        if (entering) return;
        entering = true;
        // 「時が動き出す音」を鳴らし、題の文字が大きくなりながら消え、画面が暗くなったところで大廳に切り替えて明ける
        onEnter();
        title.classList.add('leaving');
        fade.classList.add('on');
        setTimeout(() => {
          onHall();
          show();
          title.hidden = true;
          title.classList.remove('leaving');
          lobby.hidden = false;
          go('hall');
          setTimeout(() => fade.classList.remove('on'), 120);
        }, 750);
      });
      const fightLabel = fightBtn.innerHTML;
      fightBtn.addEventListener('click', async () => {
        // 相手を探す画面（ui/matching.js）を経て、試合が始まる。そこで「歸」を押すと、この画面に戻る（onStart が false を返す）
        if (fightBtn.disabled) return;
        fightBtn.disabled = true;
        let started = false;
        try {
          started = (await onStart(pick.char, { ...loadouts[pick.char], arms: pick.arms, mutation: pick.mutation, mode: pick.mode, map: pick.map })) !== false;
        } finally {
          if (started) lobby.hidden = true;
          else { fightBtn.disabled = false; fightBtn.innerHTML = fightLabel; }
        }
      });
    },
    fail(message) {
      enterBtn.textContent = L.startFail;
      window.__showError?.(message);
    },
  };
}
