// コントローラーで遊ぶ間の画面（2026-12-03。input/gamepad.js）：画面のボタンは隠し（css/style.css の body.pad）、
// 右下に小さな札だけを出す。札は「その時できること」（○・R1 の致命・背刺）と「待ち時間のある技」（必殺・操・奇跡・疾驅）。
// 中身は隠したボタンから写す（名前・数・待ち時間 --cd・出ているか）ので、試合の仕組みは変えない。
// 試合中の右下のボタンと同じく、ふりがなは付けない（利用者の返事 2026-11-14）

import { actionLabel, actionClass, onPadMap } from '../input/pad-map.js';

// 上から順に並べる。act：その札のボタンの操作（印は設定の割り当てから。input/pad-map.js）、hold：長押しの方、
// when：出す時（無ければ、元のボタンが出ている時）
const ITEMS = [
  { id: 'btn-attack', act: 'attack', when: (el) => !!el.dataset.mode },   // 致命攻撃・背刺を入れられる時（data-mode が fatal・back）
  { id: 'btn-use', act: 'context', when: (el) => el.classList.contains('pad-ctx') },
  { id: 'btn-door', act: 'context', when: (el) => el.classList.contains('pad-ctx') },
  { id: 'btn-search', act: 'context', hold: true },
  { id: 'btn-ult', act: 'ult' },
  { id: 'btn-ctrl', act: 'control' },
  { id: 'btn-left', act: 'cast', when: (el) => el.classList.contains('miracle') },
  { id: 'btn-shield', act: 'cast', when: () => !!document.getElementById('btn-heavy') && !document.getElementById('btn-heavy').hidden },   // 英雄の副（名前が英雄ごとに違うので札に出す。2026-12-28 の 2 回目）
  { id: 'btn-sprint', act: 'dodge', hold: true },
  { id: 'train-btn', key: 'クリエイト' },   // 訓練場の道具の板（2026-12-12。割り当ては替えない）
];

export function createPadHud() {
  const bar = document.getElementById('padbar');
  if (!bar) return { update() {} };
  const rows = ITEMS.map((it) => {
    const src = document.getElementById(it.id);
    const row = document.createElement('div');
    row.className = 'pad-chip';
    row.innerHTML = '<span class="pc-key"></span><span class="pc-label"></span><span class="pc-num"></span><i class="pc-cd"></i>';
    row.hidden = true;
    bar.appendChild(row);
    return { it, src, row, key: row.querySelector('.pc-key'), label: row.querySelector('.pc-label'), num: row.querySelector('.pc-num'), cd: row.querySelector('.pc-cd'), shownLabel: null };
  });
  // ボタンの印：設定で割り当てを替えたら書き直す
  const drawKeys = () => {
    for (const r of rows) {
      r.key.className = `pc-key ${r.it.key ? '' : actionClass(r.it.act)}`;
      r.key.innerHTML = `${r.it.key ?? actionLabel(r.it.act)}${r.it.hold ? '<small>長</small>' : ''}`;
    }
  };
  drawKeys();
  onPadMap(drawKeys);
  let t = 0;
  function update(dt) {
    const on = document.body.classList.contains('pad');
    bar.hidden = !on;
    if (!on || (t -= dt) > 0) return;
    t = 0.1;   // 1 秒に 10 回
    for (const r of rows) {
      const el = r.src;
      const show = !!el && !el.hidden && (!r.it.when || r.it.when(el));
      r.row.hidden = !show;
      if (!show) continue;
      const lab = el.querySelector('.ab-label')?.innerHTML ?? el.textContent;
      if (lab !== r.shownLabel) { r.shownLabel = lab; r.label.innerHTML = lab; }
      r.num.textContent = el.querySelector('.ab-num')?.textContent ?? '';
      const cd = parseFloat(el.style.getPropertyValue('--cd')) || 0;
      r.cd.style.width = `${Math.round(cd * 100)}%`;
      r.row.classList.toggle('cool', cd > 0.001 || el.classList.contains('cool'));
      r.row.classList.toggle('on', el.classList.contains('on') || el.classList.contains('armed'));
    }
  }
  return { update };
}
