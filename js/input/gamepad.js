// コントローラー（2026-12-03。利用者の指示：画面のボタンを押して遊ぶと、せっかくの風景が隠れるので、コントローラーで遊べるように。PS5 の DualSense）
//   Safari の Gamepad API を毎フレーム読む（standard の並び：0 ×・1 ○・2 □・3 △・4 L1・5 R1・6 L2・7 R2・8 クリエイト・9 オプション・
//   10 L3・11 R3・12〜15 十字キーの上・下・左・右・16 PS）。
//   試合の中は、操作を input.js の read() の形にして渡す。題の画面・大廳・設定・刻の報酬の札などは、十字キー（左スティック）で選び ○ で押す（× で戻る）。
//   割り当て（利用者が決めた）：R1 攻擊（暗殺できる時は暗殺）・R2 強攻擊・L1 防禦・L2 奇跡・十字キー左右 持ち替え・上下 奇跡を替える・
//     × 迴避（長押しで疾驅）・□ 屈身（長押しで伏せる）・○ その場でできること（隠れる・出る・扉・梯子・壁。長押しで搜索）
//   Claude の案（まだ決まっていない分）：R3 捕捉・△ 操・L3 點燈・L3＋R3 必殺・オプション 設定（長押しで視點）
//   クリエイトと PS ボタンは iPad が使う（画面の写真・ホーム）ので使わない。
//   使い始めると body に .pad が付き、画面のボタンが隠れる（css/style.css・ui/pad-hud.js）。画面に触れると戻る

export const PAD = {
  dead: 0.16,            // スティックの遊び（これより小さい傾きは 0）
  lookYaw: 200,          // 右スティックをいっぱいに倒した時に、横へ見回す速さ（度/秒）
  lookPitch: 120,        // 縦へ見回す速さ（度/秒）
  trigger: 0.35,         // L2・R2 をこれより深く引くと「押した」
  tap: 0.3,              // × をこれより短く押して離す＝迴避、これより長く押す＝疾驅（秒）
  ctxHold: 0.45,         // ○ の長押し＝搜索（秒）
  optHold: 0.6,          // オプションの長押し＝視點を替える（秒）
  chord: 0.2,            // L3 と R3 をこの間に両方押す＝必殺（秒）
  repeat: [0.38, 0.13],  // 選ぶ画面で、十字キーを押し続けた時に次へ進む間（初め・続き。秒）
  menuStick: 0.55,       // 選ぶ画面で、左スティックをこれより倒すと十字キーと同じ
};
const B = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, options: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };
const COUNT = 16;

// 選ぶ画面（上にあるものから）。ここに無い時に試合の画面（#hud）が出ていれば、試合の操作
const LAYERS = ['settings', 'reward', 'result', 'matching', 'intro', 'coffin', 'title', 'lobby'];
// 開いた時に光らせる部品（無ければ、十字キーを押すまで光らせない）
const PREFER = {
  settings: ['#settings-close'],
  reward: ['.reward-card:not([disabled])'],
  result: ['#again'],
  coffin: ['#coffin-open'],
  matching: ['#matching-go'],   // マルチの親の「出陣」（2026-12-03）
  title: ['#start'],
  lobby: ['.sel', '[aria-pressed="true"]', '.menu [data-go]', '.start'],
};
// × で戻る
const BACK = { settings: '#settings-close', matching: '#matching-back', intro: '#intro-skip', lobby: '#lobby-back' };

/** 見えていて押せるか */
function usable(el) {
  if (!el || el.disabled || el.closest('[hidden]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  if (el.checkVisibility) return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none';
}
const shown = (el) => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

/**
 * @param {{ stanceDown: () => void, stanceUp: () => void }} cb 屈身（□）：押した・離した（長押しで伏せるのは input.js と同じ仕組み）
 */
export function createGamepadInput(cb) {
  // 移動と見回し（input.js の read() が、タッチ・キーボードと足し合わせる）
  const state = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, turnX: 0, turnY: 0 };
  // 押している間 true（試合の操作）
  const held = { attack: false, heavy: false, guard: false, cast: false, control: false };
  // 押した瞬間を 1 回だけ伝える（read() が読んだら消す）
  const latched = { dodge: false, sprint: false, context: false, search: false, swap: false, swapBack: false, switchW: false, lock: false, lantern: false, ult: false };
  const prev = new Array(COUNT).fill(false);
  const mute = new Set();   // 場面が替わった時に押していたボタン（離すまで使わない）
  let mode = 'none', last = 0, padOn = false;
  let crossAt = null, circleAt = null, optAt = null;
  const s3 = { l: null, r: null, chord: false };
  let squareDown = false;
  // 選ぶ画面
  let focus = null, focusLayer = null, navDir = null, navNext = 0, refocusAt = 0;

  const anyPad = () => {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    let best = null;
    for (const p of list) if (p && p.connected && (!best || (p.mapping === 'standard' && best.mapping !== 'standard'))) best = p;
    return best;
  };

  /** コントローラーで遊んでいる（画面のボタンを隠す）・画面に触れた（出す） */
  function setPad(on) {
    if (on === padOn) return;
    padOn = on;
    document.body.classList.toggle('pad', on);
    if (!on) setFocus(null);
    window.dispatchEvent(new CustomEvent('padmode', { detail: on }));
  }
  for (const t of ['pointerdown', 'touchstart']) {
    window.addEventListener(t, (e) => { if (e.pointerType !== 'mouse' || t === 'touchstart') setPad(false); }, { capture: true, passive: true });
  }

  function clearPlay() {
    state.moveX = state.moveY = 0; state.lookX = state.lookY = 0;
    for (const k in held) held[k] = false;
    for (const k in latched) latched[k] = false;
    crossAt = circleAt = optAt = null;
    s3.l = s3.r = null; s3.chord = false;
    if (squareDown) { squareDown = false; cb.stanceUp(); }
  }

  function menuLayer() {
    for (const id of LAYERS) { const el = document.getElementById(id); if (shown(el)) return el; }
    return null;
  }
  const hudShown = () => shown(document.getElementById('hud'));

  function setFocus(el) {
    if (focus === el) return;
    focus?.classList.remove('pad-focus');
    focus = el;
    if (el) {
      el.classList.add('pad-focus');
      el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }
  const candidates = (layer) => [...layer.querySelectorAll('button, [data-go], a[href]')].filter(usable);
  function preferred(layer) {
    for (const sel of PREFER[layer.id] || []) {
      const el = [...layer.querySelectorAll(sel)].find(usable);
      if (el) return el;
    }
    return null;
  }
  /** 十字キーの向きで、いちばん近い部品へ移る */
  function move(layer, dir) {
    const list = candidates(layer);
    if (!focus || !list.includes(focus)) { setFocus(preferred(layer) || list[0] || null); return; }
    const a = focus.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    const [ux, uy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
    let best = null, bs = Infinity;
    for (const el of list) {
      if (el === focus) continue;
      const r = el.getBoundingClientRect(), dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay;
      const along = dx * ux + dy * uy, across = Math.abs(dx * uy - dy * ux);
      if (along < 4) continue;   // その向きに無い
      const s = along + across * 2.5;
      if (s < bs) { bs = s; best = el; }
    }
    if (best) setFocus(best);
  }

  /** 設定を開く・閉じる（オプション） */
  function toggleSettings() {
    const panel = document.getElementById('settings');
    if (shown(panel)) { document.getElementById('settings-close')?.click(); return; }
    // 試合の ⚙ はコントローラーの間は隠している（css の body.pad）ので、見えるかではなく、隠した場面の中に無いかで選ぶ
    for (const sel of ['#settings-btn', '#title-settings', '#lobby [data-act="settings"]']) {
      const el = [...document.querySelectorAll(sel)].find((e) => !e.disabled && !e.closest('[hidden]'));
      if (el) { el.click(); return; }
    }
  }

  function poll(now) {
    requestAnimationFrame(poll);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const gp = anyPad();
    if (!gp) { if (mode === 'play') clearPlay(); return; }
    // ボタン（L2・R2 は引いた深さで）
    const cur = new Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const b = gp.buttons[i];
      const v = b ? (i === B.l2 || i === B.r2 ? (b.value ?? (b.pressed ? 1 : 0)) > PAD.trigger : b.pressed || b.value > 0.5) : false;
      if (mute.has(i)) { if (!v) mute.delete(i); cur[i] = false; } else cur[i] = v;
    }
    const ax = (i) => gp.axes[i] || 0;
    // スティック：遊びを除いて 0〜1 に伸ばす（丸く）
    const stick = (x, y) => {
      const l = Math.hypot(x, y);
      if (l < PAD.dead) return [0, 0];
      const k = Math.min(1, (l - PAD.dead) / (1 - PAD.dead)) / l;
      return [x * k, y * k];
    };
    const [lx, ly] = stick(ax(0), ax(1)), [rx, ry] = stick(ax(2), ax(3));
    const waking = !padOn;   // 画面に触れていた後、初めて触ったボタン（選ぶ画面では、光らせるだけで押さない）
    if (cur.some(Boolean) || lx || ly || rx || ry) setPad(true);

    // 今の場面：選ぶ画面か、試合か
    const layer = menuLayer();
    const m = layer ? 'menu' : hudShown() ? 'play' : 'none';
    if (m !== mode || (layer && layer !== focusLayer)) {
      if (mode === 'play') clearPlay();
      mode = m;
      document.body.dataset.padMode = m;   // 確認用（今の場面：menu・play・none）
      focusLayer = layer;
      for (let i = 0; i < COUNT; i++) if (cur[i]) { mute.add(i); cur[i] = false; }   // 押したまま持ち越さない
      prev.fill(false);
      navDir = null;
      setFocus(null);
    }
    const down = (i) => cur[i] && !prev[i], up = (i) => !cur[i] && prev[i];

    if (mode === 'menu' && waking && padOn) {
      setFocus(preferred(layer));
      for (let i = 0; i < COUNT; i++) if (cur[i]) mute.add(i);   // 離すまで、押した事にしない
      navDir = null;
    } else if (mode === 'menu') {
      // 光っている部品が消えた（次の画面へ進んだ）：その画面の決まった部品へ
      if (padOn && (!focus || !layer.contains(focus) || !usable(focus)) && now >= refocusAt) { refocusAt = now + 200; setFocus(preferred(layer)); }
      const dir = cur[B.up] || ly < -PAD.menuStick ? 'up' : cur[B.down] || ly > PAD.menuStick ? 'down'
        : cur[B.left] || lx < -PAD.menuStick ? 'left' : cur[B.right] || lx > PAD.menuStick ? 'right' : null;
      if (dir !== navDir) { navDir = dir; navNext = now + PAD.repeat[0] * 1000; if (dir) move(layer, dir); }
      else if (dir && now >= navNext) { navNext = now + PAD.repeat[1] * 1000; move(layer, dir); }
      if (down(B.circle) && focus && usable(focus)) focus.click();
      if (down(B.cross)) { const b = BACK[layer.id] && document.querySelector(BACK[layer.id]); if (usable(b)) b.click(); }
      if (down(B.options)) toggleSettings();
    } else if (mode === 'play') {
      state.moveX = lx; state.moveY = -ly;
      // 見回す：小さく倒すとゆっくり（細かく狙える）
      const curve = (v) => Math.sign(v) * v * v;
      state.lookX += curve(rx) * PAD.lookYaw * dt;
      state.lookY += curve(ry) * PAD.lookPitch * dt;
      held.attack = cur[B.r1];
      held.heavy = cur[B.r2];
      held.guard = cur[B.l1];
      held.cast = cur[B.l2];
      held.control = cur[B.triangle];
      // ×：短く押して離す＝迴避、長押し＝疾驅
      if (down(B.cross)) crossAt = now;
      if (cur[B.cross] && crossAt != null && now - crossAt >= PAD.tap * 1000) { latched.sprint = true; crossAt = null; }
      // 離した時も、押していた長さで決める（フレームが遅れて、長押しの間に読めなかった時のため）
      if (up(B.cross) && crossAt != null) { if (now - crossAt >= PAD.tap * 1000) latched.sprint = true; else latched.dodge = true; crossAt = null; }
      // ○：短く押して離す＝その場でできること、長押し＝搜索。倒れて見ている間は「觀次」、教練を終えたら「歸」
      if (down(B.circle)) circleAt = now;
      if (cur[B.circle] && circleAt != null && now - circleAt >= PAD.ctxHold * 1000) { latched.search = true; circleAt = null; }
      if (up(B.circle) && circleAt != null && now - circleAt >= PAD.ctxHold * 1000) { latched.search = true; circleAt = null; }
      if (up(B.circle) && circleAt != null) {
        circleAt = null;
        const done = document.querySelector('#tutor .tu-done'), spec = document.getElementById('spectate');
        if (shown(done)) document.getElementById('tutor-back')?.click();
        else if (shown(spec)) document.getElementById('spectate-next')?.click();
        else latched.context = true;
      }
      // □：屈身（押して離す＝しゃがむ・立つ、長押し＝伏せる）
      if (down(B.square)) { squareDown = true; cb.stanceDown(); }
      if (up(B.square) && squareDown) { squareDown = false; cb.stanceUp(); }
      // 十字キー：左右＝持ち替え、上下＝奇跡を替える（下＝次・上＝前）
      if (down(B.left) || down(B.right)) latched.switchW = true;
      if (down(B.down)) latched.swap = true;
      if (down(B.up)) latched.swapBack = true;
      // L3＝點燈・R3＝捕捉（離した時）。両方をほぼ同時に押す＝必殺
      if (down(B.l3)) s3.l = now;
      if (down(B.r3)) s3.r = now;
      if (s3.l != null && s3.r != null && !s3.chord && Math.abs(s3.l - s3.r) <= PAD.chord * 1000) { latched.ult = true; s3.chord = true; }
      if (up(B.l3)) { if (!s3.chord && s3.l != null) latched.lantern = true; s3.l = null; if (s3.r == null) s3.chord = false; }
      if (up(B.r3)) { if (!s3.chord && s3.r != null) latched.lock = true; s3.r = null; if (s3.l == null) s3.chord = false; }
      // オプション：押して離す＝設定、長押し＝視點（一人稱・三人稱）
      if (down(B.options)) optAt = now;
      if (cur[B.options] && optAt != null && now - optAt >= PAD.optHold * 1000) { optAt = null; document.getElementById('view-btn')?.click(); }
      if (up(B.options) && optAt != null) { const long = now - optAt >= PAD.optHold * 1000; optAt = null; if (long) document.getElementById('view-btn')?.click(); else toggleSettings(); }
    }
    for (let i = 0; i < COUNT; i++) prev[i] = cur[i];
  }
  requestAnimationFrame(poll);

  /** 1 フレーム分のボタン（押した瞬間の分は、読んだら消す） */
  const out = { ...held, ...latched };
  function take() {
    Object.assign(out, held, latched);
    for (const k in latched) latched[k] = false;
    return out;
  }

  return {
    state,
    take,
    reset: clearPlay,
    get active() { return padOn; },
  };
}
