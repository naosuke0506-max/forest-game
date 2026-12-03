// 教練（チュートリアル）の手順の札：画面の左に、教練の名前と手順を並べ、できた手順に印を付ける。全部できたら「教練達成」と「歸」（大廳へ。数秒で自動でも戻る）
import { ruby, rubyIn } from './ruby.js';
import { returnToHall } from '../core/resume.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// コントローラーで遊んでいる間（body.pad。input/gamepad.js）は、手順の「（PC は …）」を PS5 のボタンに書き換える（2026-12-03）
const PAD_KEYS = {
  'W A S D': '左スティック', 'マウスで引いて': '右スティックで', Q: '× 長押し', J: 'R1', 'スペース': '×', F: '○ 長押し', E: '○', R: 'R1',
  G: 'L3＋R3', B: '△', U: 'L1 を押したまま R1', H: '十字キー↓',
};
function stepText(text, pad) {
  if (!pad) return text;
  return text.replace(/（(防禦。)?PC は\s*([^）]*)）/g, (all, guard, key) => {
    const k = key === 'K' ? (guard ? 'L1' : 'L2') : PAD_KEYS[key];   // K は、楯の防禦なら L1、奇跡なら L2
    return k ? `（${guard || ''}コントローラーは ${k}）` : all;
  });
}

/** @param {object} lesson game/tutorial.js の LESSONS の 1 つ */
export function createTutorPanel(lesson) {
  const el = document.getElementById('tutor');
  el.hidden = false;
  el.querySelector('.tu-name').innerHTML = ruby(`教練・${lesson.name}`);
  const list = el.querySelector('.tu-steps');
  let step = 0;
  const render = () => {
    const pad = document.body.classList.contains('pad');
    list.innerHTML = lesson.steps.map((s) => `<li>${esc(stepText(s.text, pad))}</li>`).join('');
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
  return { show };
}
