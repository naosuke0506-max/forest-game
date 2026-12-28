// コントローラー（2026-12-03。利用者の指示：画面のボタンを押して遊ぶと、せっかくの風景が隠れるので、コントローラーで遊べるように。PS5 の DualSense）
//   Safari の Gamepad API を毎フレーム読む（standard の並び：0 ×・1 ○・2 □・3 △・4 L1・5 R1・6 L2・7 R2・8 クリエイト・9 オプション・
//   10 L3・11 R3・12〜15 十字キーの上・下・左・右・16 PS）。
//   試合の中は、操作を input.js の read() の形にして渡す。題の画面・大廳・設定・刻の報酬の札などは、十字キー（左スティック）で選び ○ で押す（× で戻る）。
//   割り当て（利用者が決めた）：R1 攻擊（致命攻撃・背刺を入れられる時はそれ）・R2 強攻擊・L1 防禦・L2 奇跡・十字キー左右 持ち替え・上下 奇跡を替える・
//     × 迴避（長押しで疾驅）・□ 屈身（長押しで伏せる）・○ その場でできること（隠れる・出る・扉・梯子・壁。長押しで搜索）
//   Claude の案を利用者が了承した分（2026-12-04）：○ 長押し 搜索・R3 捕捉・△ 操・L3 點燈・L3＋R3 必殺・オプション 設定（長押しで視點）
//   2026-12-28 の 2 回目（英雄の戰い方の作り直し）：R2 は強擊・L2 は副・△ は特殊（スティックの向きで 4 つ）。十字キーの持ち替え・奇跡を替えるは無くした
//   クリエイトと PS ボタンは iPad が使う（画面の写真・ホーム）ので使わない。
//   上は初めの割り当て。設定の「操縱器」で操作ごとにボタンを替えられ、この端末に保存する（2026-12-03。input/pad-map.js・ui/pad-remap.js）。
//   オプションと、選ぶ画面の十字キー・○・× は替えない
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
import { BTN as B, ACTIONS, padMap, onPadMap, keyParts, padCapture } from './pad-map.js';
const COUNT = 16;

// 選ぶ画面（上にあるものから）。ここに無い時に試合の画面（#hud）が出ていれば、試合の操作
const LAYERS = ['namer', 'settings', 'reward', 'train', 'result', 'matching', 'intro', 'coffin', 'title', 'codex', 'lobby'];   // codex：圖鑑の本（大廳の上に画面一面。2026-12-12）   // namer：名乘（設定の上にも出る）
// 開いた時に光らせる部品（無ければ、十字キーを押すまで光らせない）
const PREFER = {
  namer: ['#namer-ok'],
  settings: ['.set-tab[aria-pressed="true"]', '#settings-close'],
  reward: ['.reward-card:not([disabled])'],
  train: ['.tr-opt[aria-pressed="true"]', '.tr-opt'],   // 訓練場の道具の板（2026-12-12）
  result: ['#again'],
  coffin: ['#coffin-open'],
  matching: ['#matching-go'],   // マルチの親の「出陣」（2026-12-03）
  title: ['#start'],
  codex: ['[data-pad="next"]:not([disabled])', '.cx-vol', '#codex-back'],   // 本を開いたら「次の頁」・書架では卷
  lobby: ['.sel', '[aria-pressed="true"]', '.menu [data-go]', '.start'],
};
// × で戻る
const BACK = { namer: '#namer-cancel', settings: '#settings-close', train: '#train-close', matching: '#matching-back', intro: '#intro-skip', codex: '#codex-back', lobby: '#lobby-back' };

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
  let optAt = null;
  const tapAt = { dodge: null, context: null };   // 短く押す／長く押す：押し始めた時刻
  let squareDown = false;
  // 割り当て（input/pad-map.js）を、ボタンごとに引ける形にしておく（設定で替えたら作り直す）
  let plan = null;
  const rebuild = () => {
    const m = padMap();
    const solo = [];     // [操作, ボタン]
    const chords = [];   // [操作, [ボタン, ボタン]]
    const comp = new Set();   // 同時押しに使っているボタン
    for (const a of ACTIONS) for (const k of m[a.id] || []) {
      if (typeof k === 'string') { const ps = keyParts(k); chords.push([a.id, ps]); ps.forEach((i) => comp.add(i)); } else solo.push([a.id, k]);
    }
    plan = { solo, chords, comp };
  };
  rebuild();
  onPadMap(() => { rebuild(); clearPlay(); });
  // 同時押しに使うボタン：押した事を少し待つ（その間にもう片方が押されたら同時押し、押されなければ普通に押した事にする）
  const eff = new Array(COUNT).fill(false), effPrev = new Array(COUNT).fill(false);
  const pend = new Array(COUNT).fill(null), used = new Array(COUNT).fill(false), pulse = new Array(COUNT).fill(false);
  const chordOn = new Map(), chordEdge = new Map();   // 同時押しの操作 → 押している間 true・このフレームに押した（down）／離した（up）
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
    optAt = null; tapAt.dodge = tapAt.context = null;
    eff.fill(false); effPrev.fill(false); pend.fill(null); used.fill(false); pulse.fill(false); chordOn.clear(); chordEdge.clear();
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

  /**
   * 操作 1 つを、そのボタンの押した・離した・押している、で動かす
   * @param {string} id 操作（input/pad-map.js の ACTIONS）
   */
  let nowMs = 0;
  function fire(id, isDown, isUp, isHeld = false) {
    const now = nowMs;
    switch (id) {
      case 'attack': case 'heavy': case 'guard': case 'cast': case 'control':
        if (isHeld || isDown) held[id] = true;
        break;
      case 'dodge':
        // 短く押して離す＝迴避、長押し＝疾驅
        if (isDown) tapAt.dodge = now;
        if (isHeld && tapAt.dodge != null && now - tapAt.dodge >= PAD.tap * 1000) { latched.sprint = true; tapAt.dodge = null; }
        // 離した時も、押していた長さで決める（フレームが遅れて、長押しの間に読めなかった時のため）
        if (isUp && tapAt.dodge != null) { if (now - tapAt.dodge >= PAD.tap * 1000) latched.sprint = true; else latched.dodge = true; tapAt.dodge = null; }
        break;
      case 'context':
        // 短く押して離す＝その場でできること、長押し＝搜索。倒れて見ている間は「觀次」、教練を終えたら「歸」
        if (isDown) tapAt.context = now;
        if ((isHeld || isUp) && tapAt.context != null && now - tapAt.context >= PAD.ctxHold * 1000) { latched.search = true; tapAt.context = null; }
        if (isUp && tapAt.context != null) {
          tapAt.context = null;
          const done = document.querySelector('#tutor .tu-done'), spec = document.getElementById('spectate');
          if (shown(done)) document.getElementById('tutor-back')?.click();
          else if (shown(spec)) document.getElementById('spectate-next')?.click();
          else latched.context = true;
        }
        break;
      case 'stance':
        // 屈身（押して離す＝しゃがむ・立つ、長押し＝伏せる）
        if (isDown) { squareDown = true; cb.stanceDown(); }
        if (isUp && squareDown) { squareDown = false; cb.stanceUp(); }
        break;
      default:
        // 押した時：持ち替え・奇跡を替える（次・前）・捕捉・點燈・必殺
        if (isDown && id in latched) latched[id] = true;
    }
  }

  function poll(now) {
    requestAnimationFrame(poll);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now; nowMs = now;
    const gp = anyPad();
    if (!gp) { if (mode === 'play') clearPlay(); return; }
    // 設定で「押したボタン」を拾っている間（ui/pad-remap.js）：ボタンは使わず、離すまで押した事にしない
    if (padCapture.on) {
      for (let i = 0; i < COUNT; i++) if (gp.buttons[i]?.pressed) mute.add(i);
      prev.fill(false);
      return;
    }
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
      // L1・R1：前・次（圖鑑の本の頁を捲る。2026-12-12。その画面に data-pad="prev"・"next" の部品があれば押す）
      for (const [i, sel] of [[B.l1, '[data-pad="prev"]'], [B.r1, '[data-pad="next"]']]) {
        if (down(i)) { const b = layer.querySelector(sel); if (usable(b)) b.click(); }
      }
      if (down(B.options)) toggleSettings();
      if (down(B.create) && layer.id === 'train') document.getElementById('train-close')?.click();   // クリエイト：訓練場の道具の板を閉じる
    } else if (mode === 'play') {
      state.moveX = lx; state.moveY = -ly;
      // 見回す：小さく倒すとゆっくり（細かく狙える）
      const curve = (v) => Math.sign(v) * v * v;
      state.lookX += curve(rx) * PAD.lookYaw * dt;
      state.lookY += curve(ry) * PAD.lookPitch * dt;
      // ボタン → 試合の操作（割り当ては input/pad-map.js。設定で替えられる）
      // 同時押しに使うボタンは、決める間（PAD.chord 秒）だけ押した事を待つ。eff：待った後の「押している」
      for (let i = 0; i < COUNT; i++) {
        effPrev[i] = eff[i];
        if (!plan.comp.has(i)) { eff[i] = cur[i]; continue; }
        if (pulse[i]) { pulse[i] = false; eff[i] = false; continue; }   // 短く押して離した：1 フレームだけ押した事にした後
        if (down(i)) { pend[i] = now; used[i] = false; }
        if (cur[i]) { if (!used[i] && pend[i] != null && now - pend[i] >= PAD.chord * 1000) { pend[i] = null; eff[i] = true; } }
        else {
          if (pend[i] != null && !used[i]) { eff[i] = true; pulse[i] = true; }   // 決める間に離した：今だけ押した事に
          else eff[i] = false;
          pend[i] = null;
        }
      }
      // 同時押し：決める間に両方を押した（その 2 つのボタンは、離すまで普通には使わない）
      chordEdge.clear();
      for (const [id, ps] of plan.chords) {
        const all = ps.every((i) => cur[i]), was = chordOn.get(id) || false;
        if (!was && all && ps.every((i) => pend[i] != null)) {
          for (const i of ps) { used[i] = true; pend[i] = null; eff[i] = false; }
          chordOn.set(id, true); chordEdge.set(id, 'down');
        } else if (was && !all) { chordOn.set(id, false); chordEdge.set(id, 'up'); }
      }
      const eDown = (i) => eff[i] && !effPrev[i], eUp = (i) => !eff[i] && effPrev[i];
      for (const k in held) held[k] = false;
      for (const [id, i] of plan.solo) fire(id, eDown(i), eUp(i), eff[i]);
      for (const [id] of plan.chords) fire(id, chordEdge.get(id) === 'down', chordEdge.get(id) === 'up', !!chordOn.get(id));
      // クリエイト：訓練場の道具の板を開く（2026-12-12。「具」はコントローラーの間は隠しているので、隠した場面の中に無いかで見る）
      if (down(B.create)) { const t = document.getElementById('train-btn'); if (t && !t.closest('[hidden]')) t.click(); }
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
