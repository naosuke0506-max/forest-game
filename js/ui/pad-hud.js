// コントローラーで遊ぶ間の画面（2026-12-03。input/gamepad.js）：画面のボタンは隠し（css/style.css の body.pad）、
// 右下に小さな札だけを出す。札は「その時できること」（○・R1 の暗殺・とどめ）と「待ち時間のある技」（必殺・操・奇跡・疾驅）。
// 中身は隠したボタンから写す（名前・数・待ち時間 --cd・出ているか）ので、試合の仕組みは変えない。
// 試合中の右下のボタンと同じく、ふりがなは付けない（利用者の返事 2026-11-14）

// 上から順に並べる。key：コントローラーのボタン、cls：ボタンの印の色（PS の形の色）、when：出す時（無ければ、元のボタンが出ている時）
const ITEMS = [
  { id: 'btn-assassinate', key: 'R1' },
  { id: 'btn-attack', key: 'R1', when: (el) => el.dataset.mode === 'finisher' },
  { id: 'btn-use', key: '○', cls: 'circle', when: (el) => el.classList.contains('pad-ctx') },
  { id: 'btn-door', key: '○', cls: 'circle', when: (el) => el.classList.contains('pad-ctx') },
  { id: 'btn-search', key: '○', hold: true, cls: 'circle' },
  { id: 'btn-ult', key: 'L3+R3' },
  { id: 'btn-ctrl', key: '△', cls: 'triangle' },
  { id: 'btn-left', key: 'L2', when: (el) => el.classList.contains('miracle') },
  { id: 'btn-swap', key: '↓', when: (el) => !el.closest('[hidden]') && el.textContent.trim() !== '' },
  { id: 'btn-sprint', key: '×', hold: true, cls: 'cross' },
];

export function createPadHud() {
  const bar = document.getElementById('padbar');
  if (!bar) return { update() {} };
  const rows = ITEMS.map((it) => {
    const src = document.getElementById(it.id);
    const row = document.createElement('div');
    row.className = 'pad-chip';
    row.innerHTML = `<span class="pc-key ${it.cls || ''}">${it.key}${it.hold ? '<small>長</small>' : ''}</span><span class="pc-label"></span><span class="pc-num"></span><i class="pc-cd"></i>`;
    row.hidden = true;
    bar.appendChild(row);
    return { it, src, row, label: row.querySelector('.pc-label'), num: row.querySelector('.pc-num'), cd: row.querySelector('.pc-cd'), shownLabel: null };
  });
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
