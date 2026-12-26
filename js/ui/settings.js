// 設定（2026-12-03 に作り直した：画面全部を使い、札「基本」「操縱器」で分ける）。
//   基本：名乘（名前。core/profile.js）・視點・音・性能表示。操縱器：コントローラーのボタンの割り当て（ui/pad-remap.js）。
//   試驗用の欄（進刻・斃傀儡・自斃・刻之長）は、2026-12-03 に利用者の指示で無くした（確かめる時は URL の ?debug=1・?phase=秒 を使う）。
//   進刻（次の刻へ進める）だけは、2026-12-22 に利用者の指示「フェーズを飛ばすことが出来る設定を復活」で戻した（試合の間だけ出る）。
//   設定はこの端末に保存する（保存できない環境でも動く）
import { returnToHall } from '../core/resume.js';
import { getName } from '../core/profile.js';
import { askName } from './namer.js';
import { createPadRemap } from './pad-remap.js';

const KEY = 'forest-game.settings';
const DEFAULTS = { stats: 'on', sound: 'mid', view: 'first' };   // view：視點（一人稱・三人稱）（題曲の版は 2026-11-21 に、刻之長は 2026-12-03 に無くした）

/** この端末に保存した設定（無ければ初めの値）。設定の画面を作る前に読むとき用 */
export function loadSettings() { return load(); }
function load() {
  let s;
  try { s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { s = { ...DEFAULTS }; }
  delete s.titleBgm; delete s.titleBgmV2;   // 前の題曲の版の設定（2026-11-21 に無くした）は捨てる
  delete s.phaseLen;                        // 前の試驗用の刻之長（2026-12-03 に無くした）は捨てる
  try { sessionStorage.removeItem(`${KEY}.phaseLen`); } catch { /* 消せなくてもよい */ }
  return s;
}
function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 保存できなくても続ける */ }
}

/**
 * @param {(settings: object) => void} onChange 設定が変わったとき（起動直後にも 1 回呼ぶ）
 */
export function createSettings(onChange) {
  const panel = document.getElementById('settings');
  const settings = load();
  const remap = createPadRemap();

  // 札（基本・操縱器）
  let tab = 'basic';
  const showTab = (t) => {
    tab = t;
    for (const b of panel.querySelectorAll('.set-tab')) b.setAttribute('aria-pressed', String(b.dataset.tab === t));
    for (const p of panel.querySelectorAll('.set-pane')) p.hidden = p.dataset.pane !== t;
    panel.querySelector('.set-body').scrollTop = 0;
  };
  const nameNow = document.getElementById('set-name-now');
  const drawName = () => { if (nameNow) nameNow.textContent = getName() || '—'; };
  window.addEventListener('namechange', drawName);

  function render() {
    for (const seg of panel.querySelectorAll('.seg')) {
      for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', settings[seg.dataset.key] === b.dataset.val);
    }
    drawName();
  }
  panel.addEventListener('click', (e) => {
    const t = e.target.closest('.set-tab');
    if (t) { showTab(t.dataset.tab); return; }
    const b = e.target.closest('.seg button');
    if (!b) return;
    settings[b.closest('.seg').dataset.key] = b.dataset.val;
    save(settings);
    render();
    onChange(settings);
  });
  // 改名：名乘の画面を開く（止で戻れる）
  document.getElementById('set-name-edit')?.addEventListener('click', () => { askName().then(drawName); });

  const open = () => { render(); showTab(tab); panel.hidden = false; };
  const close = () => { remap.close(); panel.hidden = true; };
  document.getElementById('settings-btn').addEventListener('click', open);
  // 大廳の「設定」からも開く（保存する設定には入れない）
  Object.defineProperty(settings, 'open', { value: open, enumerable: false });
  // 設定の画面の外（試合中の視點のボタン）で変えたときに保存する
  Object.defineProperty(settings, 'save', { value: () => { save(settings); render(); }, enumerable: false });
  document.getElementById('settings-close').addEventListener('click', close);
  // 退出：試合・教練の間だけ出る（main.js が setInMatch(true) で出す）。押すと大廳へ戻る（core/resume.js）
  const leave = document.getElementById('settings-leave');
  leave?.addEventListener('click', () => { close(); returnToHall(); });
  // 進刻：試合の間だけ出る（教練・訓練場・マルチの子では出さない。main.js が setInMatch(true, { skip }) で決める）。押すと次の刻へ（settings.onSkip）
  const skip = document.getElementById('settings-skip');
  skip?.addEventListener('click', () => { close(); settings.onSkip?.(); });
  Object.defineProperty(settings, 'onSkip', { value: null, writable: true, enumerable: false });
  Object.defineProperty(settings, 'setInMatch', { value: (v, o = {}) => { if (leave) leave.hidden = !v; if (skip) skip.hidden = !(v && o.skip); }, enumerable: false });

  render();
  onChange(settings);
  return settings;
}
