// 設定の「操縱器」：コントローラーのボタンの割り当てを替える欄（2026-12-03。利用者の指示：ボタンの配置を変えられて、保存できるように）
//   操作の行を押す →「押したボタンにする」の画面 → コントローラーのボタンを押す（または絵を触る）→ 割り当てが替わり、この端末に保存される。
//   前にそのボタンを使っていた操作とは入れ替わる（input/pad-map.js の assign）。拾っている間は gamepad.js はボタンを使わない（padCapture.on）
import { ACTIONS, ACTION, BUTTONS, CHORD, BTN, keysOf, keyLabel, keyClass, actionLabel, assign, resetPadMap, isDefaultMap, onPadMap, padCapture, keyParts } from '../input/pad-map.js';
import { ruby } from './ruby.js';

const CHORD_WAIT = 250;   // 必殺の行で L3 か R3 を押した後、もう片方を待つ間（ミリ秒）。両方なら同時押し

export function createPadRemap() {
  const list = document.getElementById('padmap');
  const pick = document.getElementById('padpick');
  const reset = document.getElementById('padmap-reset');
  if (!list || !pick) return { close() {} };
  const head = pick.querySelector('.pp-head');
  const grid = pick.querySelector('.pp-grid');

  // 操作の行（押すと選ぶ画面）
  list.innerHTML = ACTIONS.map((a) => `<button type="button" class="pm-row" data-act="${a.id}">
    <span class="pm-name">${ruby(a.name)}<small class="sub">${a.sub}</small></span><span class="pm-keys"></span></button>`).join('');
  const draw = () => {
    for (const row of list.querySelectorAll('.pm-row')) {
      const id = row.dataset.act, ks = keysOf(id);
      row.classList.toggle('none', !ks.length);
      row.querySelector('.pm-keys').innerHTML = ks.length
        ? ks.map((k) => `<span class="pc-key ${keyClass(k)}">${keyLabel(k)}</span>`).join('<i>/</i>')
        : '<span class="pm-none">未定</span>';
    }
    if (reset) reset.disabled = isDefaultMap();
  };
  draw();
  onPadMap(draw);

  let action = null, raf = 0, prev = [], wait = null, flashAt = 0, releasing = false;
  const pads = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter((p) => p && p.connected);
  const pressed = (p, i) => {
    const b = p.buttons[i];
    if (!b) return false;
    return i === BTN.l2 || i === BTN.r2 ? (b.value ?? (b.pressed ? 1 : 0)) > 0.35 : b.pressed || b.value > 0.5;
  };

  function open(id) {
    action = id;
    const a = ACTION[id];
    head.innerHTML = `${ruby(a.name)}<small class="sub">${a.sub}</small><span class="pp-now">今：${actionLabel(id)}</span>`;
    const cells = BUTTONS.map((k) => {
      const who = ACTIONS.find((x) => keysOf(x.id).includes(k));
      return `<button type="button" class="pp-btn${keysOf(id).includes(k) ? ' cur' : ''}" data-key="${k}"><span class="pc-key ${keyClass(k)}">${keyLabel(k)}</span><small>${who ? who.name : '空'}</small></button>`;
    });
    if (a.chord) {
      const who = keysOf(id).includes(CHORD);
      cells.push(`<button type="button" class="pp-btn wide${who ? ' cur' : ''}" data-key="${CHORD}"><span class="pc-key">${keyLabel(CHORD)}</span><small>同時押し</small></button>`);
    }
    grid.innerHTML = cells.join('');
    pick.hidden = false;
    // 開いた時に押していたボタン（○ で開いた時など）は、離してから押した物だけを拾う
    prev = []; for (const p of pads()) for (let i = 0; i < 16; i++) if (pressed(p, i)) prev[i] = true;
    wait = null; releasing = false;
    padCapture.on = true;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(poll);
  }
  // 閉じる：押しているボタンを離すまでは、gamepad.js に渡さない（決めた ○ がそのまま行を押して、また開かないように）
  function close() {
    action = null;
    pick.hidden = true;
    wait = null;
    releasing = true;
  }
  function choose(key) {
    const id = action;
    close();
    if (id != null) assign(id, key);
    // 替えた行を少し光らせる
    const row = list.querySelector(`[data-act="${id}"]`);
    if (row) { row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); flashAt = performance.now(); }
  }
  // 選ぶ画面の間：コントローラーの押したボタンを拾う（gamepad.js は padCapture の間ボタンを使わない）
  function poll() {
    raf = requestAnimationFrame(poll);
    const now = performance.now();
    const cur = [];
    for (const p of pads()) for (let i = 0; i < 17; i++) if (pressed(p, i)) cur[i] = true;
    const downs = [];
    for (let i = 0; i < 17; i++) if (cur[i] && !prev[i]) downs.push(i);
    prev = cur;
    if (releasing) {
      if (!cur.some(Boolean)) { releasing = false; padCapture.on = false; cancelAnimationFrame(raf); }
      return;
    }
    if (downs.includes(BTN.options)) { close(); return; }   // オプション：取りやめ
    const a = ACTION[action];
    // 必殺：L3・R3 は少し待って、両方なら同時押し
    if (wait) {
      const [p0, p1] = keyParts(CHORD);
      if (cur[p0] && cur[p1]) { choose(CHORD); return; }
      if (now - wait.at >= CHORD_WAIT || !cur[wait.key]) { const k = wait.key; wait = null; choose(k); return; }
      return;
    }
    const k = downs.find((i) => BUTTONS.includes(i));
    if (k == null) return;
    if (a?.chord && keyParts(CHORD).includes(k)) { wait = { key: k, at: now }; return; }
    choose(k);
  }

  list.addEventListener('click', (e) => {
    const row = e.target.closest('.pm-row');
    if (row) open(row.dataset.act);
  });
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.pp-btn');
    if (!b) return;
    const k = b.dataset.key;
    choose(k === CHORD ? CHORD : Number(k));
  });
  document.getElementById('padpick-cancel')?.addEventListener('click', close);
  reset?.addEventListener('click', () => { resetPadMap(); });

  return { close, get picking() { return action != null; }, get lastFlash() { return flashAt; } };
}
