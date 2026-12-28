// 教練（チュートリアル）の手順の札：画面の左に、教練の名前と手順を並べ、できた手順に印を付ける。全部できたら「教練達成」と「歸」（大廳へ。数秒で自動でも戻る）
import { ruby, rubyIn } from './ruby.js';
import { returnToHall } from '../core/resume.js';
import { actionLabel, onPadMap } from '../input/pad-map.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// コントローラーで遊んでいる間（body.pad。input/gamepad.js）は、手順の「（PC は …）」を PS5 のボタンに書き換える（2026-12-03）
//   ボタンの印は設定の割り当てから（input/pad-map.js。替えた後もその割り当てで書く）
const padKeys = () => {
  const k = (a) => actionLabel(a, true);
  return {
    'W A S D': '左スティック', 'マウスで引いて': '右スティックで', Q: `${k('dodge')} 長押し`, J: k('attack'), 'スペース': k('dodge'), F: `${k('context')} 長押し`, E: k('context'), R: k('attack'),
    G: k('ult'), B: k('control'), U: k('cast'), I: k('heavy'),   // U：副・I：強擊（2026-12-28 の 2 回目）
    'J を長押し': `${k('attack')} 長押し（${k('heavy')} でもよい）`,   // 耕屍の強擊（2026-12-05）
    'Shift と W': '左スティックを端まで倒す',   // 鎖童の騎頸の走り（2026-12-06）
  };
};
function stepText(text, pad) {
  if (!pad) return text;
  const keys = padKeys();
  return text.replace(/（(防禦。)?PC は\s*([^）]*)）/g, (all, guard, key) => {
    const k = key === 'K' ? actionLabel('guard', true) : keys[key];   // K は防禦（2026-12-28 の 2 回目から英雄は全員）
    return k ? `（${guard || ''}コントローラーは ${k}）` : all;
  });
}

/** @param {object} lesson game/tutorial.js の LESSONS の 1 つ */
export function createTutorPanel(lesson, char = null) {
  const el = document.getElementById('tutor');
  el.hidden = false;
  el.querySelector('.tu-name').innerHTML = ruby(`教練・${lesson.name}`);
  const list = el.querySelector('.tu-steps');
  let step = 0;
  const render = () => {
    const pad = document.body.classList.contains('pad');
    list.innerHTML = lesson.steps.map((s) => `<li>${esc(stepText(typeof s.text === 'function' ? s.text(char) : s.text, pad))}</li>`).join('');   // 文は人物で替わる物もある（2026-12-28 の 2 回目）
    show(step);
  };
  const done = el.querySelector('.tu-done');
  done.hidden = true;
  rubyIn(el, '.tu-done p, .tu-done button');
  document.getElementById('tutor-back').onclick = () => returnToHall();   // 大廳へ戻る（達成すると、押さなくても数秒で自動で戻る）
  function show(n) {
    step = n;
    [...list.children].forEach((li, i) => { li.classList.toggle('done', i < step); li.classList.toggle('now', i === step); });
    done.hidden = step < lesson.steps.length;
  }
  render();
  window.addEventListener('padmode', render);   // コントローラーと画面の指を替えたら、書き直す（教練は大廳へ戻る時に読み込み直すので、外さなくてよい）
  onPadMap(render);   // 設定でボタンの割り当てを替えたら、書き直す
  return { show };
}
