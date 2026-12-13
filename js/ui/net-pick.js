// 大廳の戰鬥の「相手」（2026-12-13。利用者の話：同じ機器ではマルチができるが、別々の機器ではできない）：
//   獨戰（ひとり。相手はみな bot）・開座（親：部屋を開いて友達を待つ）・赴座（子：友達の部屋に入る）と、合言葉。
//   開座は合言葉（4 桁の数）を作って見せ、親が友達に教える。赴座は、教わった合言葉を入れる。
//   別々の iPad は中継でつながる（net/transport.js。今は無料の公開の中継。Cloudflare の中継 server/relay/ を置けばそちら）。?relay=local の試験では同じブラウザーのタブどうしだけ
//   選んだ物と合言葉は、この端末に覚えておく（次に開いた時も同じ）
const KEY = 'jirin-net-pick';
const MAX = 24;   // 合言葉の長さ（js/config.js・server/relay/ と同じ）
const fourDigits = () => String(1000 + Math.floor(Math.random() * 9000));
/** 合言葉を整える（全角の数字・文字を半角に、前後の空白を取る、長さ） */
export const cleanRoom = (s) => [...String(s || '').normalize('NFKC').trim()].slice(0, MAX).join('');

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch { return {}; }
}
function save(v) {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 覚えられなくても遊べる */ }
}

/**
 * @param {{ relay?: string }} [o] relay：試験用に替えた道（無ければ URL の ?relay=。'local' ならタブどうしだけ）
 * @returns {{ value(): { role: 'host'|'guest', room: string } | null, check(): boolean, refresh(): void }}
 */
export function createNetPick({ relay = new URLSearchParams(location.search).get('relay') } = {}) {
  const box = document.getElementById('net-pick'), roomBox = document.getElementById('net-room');
  const input = document.getElementById('room-code'), renew = document.getElementById('room-new');
  const how = document.getElementById('net-how'), note = document.getElementById('net-note');
  if (!box || !roomBox || !input) return { value: () => null, check: () => true, refresh() {} };
  const saved = load();
  const pick = { mode: ['solo', 'host', 'join'].includes(saved.mode) ? saved.mode : 'solo', host: cleanRoom(saved.host) || fourDigits(), join: cleanRoom(saved.join) };
  const store = () => save({ mode: pick.mode, host: pick.host, join: pick.join });
  const local = relay === 'local';

  function render() {
    for (const b of box.querySelectorAll('[data-net]')) {
      const on = b.dataset.net === pick.mode;
      b.classList.toggle('sel', on);
      b.setAttribute('aria-pressed', on);
    }
    roomBox.hidden = pick.mode === 'solo';
    roomBox.dataset.mode = pick.mode;
    if (pick.mode === 'solo') return;
    const host = pick.mode === 'host';
    input.value = host ? pick.host : pick.join;
    input.placeholder = host ? '' : '親から聞いた合言葉';
    input.readOnly = false;
    renew.hidden = !host;
    roomBox.classList.remove('bad');
    if (how) how.textContent = host ? 'この合言葉を友達に教える。同じ合言葉の人がこの部屋に入る' : '部屋を開いた友達（親）から聞いた合言葉を入れる';
    note.textContent = local
      ? '試験用（?relay=local）なので、同じ iPad の別のタブどうしだけでつながる'
      : host ? '開戰を押すと、友達が入るのを待つ（4 人まで。空いた所は bot）。この iPad が試合を計算する' : '開戰を押すと、同じ合言葉の部屋を探して入る。親が「出陣」を押すと始まる';
  }

  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-net]');
    if (!b || b.dataset.net === pick.mode) return;
    pick.mode = b.dataset.net;
    store();
    render();
  });
  input.addEventListener('input', () => {
    const v = cleanRoom(input.value);
    if (pick.mode === 'host') pick.host = v; else pick.join = v;
    roomBox.classList.remove('bad');
    store();
  });
  // 入れ終わった（iPad のキーボードの「完了」）：キーボードを閉じる
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  renew?.addEventListener('click', () => {
    let v = fourDigits();
    while (v === pick.host) v = fourDigits();
    pick.host = v;
    store();
    render();
  });
  render();

  return {
    /** 開戰に渡す物：獨戰なら null、開座・赴座なら { role, room } */
    value() {
      if (pick.mode === 'solo') return null;
      const room = pick.mode === 'host' ? pick.host : pick.join;
      return room ? { role: pick.mode === 'host' ? 'host' : 'guest', room } : null;
    },
    /** 次へ進めるか（赴座で合言葉が空なら、入れるところを光らせて止める） */
    check() {
      if (pick.mode !== 'join' || pick.join) return true;
      roomBox.classList.add('bad');
      note.textContent = '合言葉を入れてください（部屋を開いた友達から聞く）';
      input.focus();
      return false;
    },
    refresh: render,
  };
}
