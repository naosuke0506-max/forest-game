// 入力をまとめる：タッチとキーボード・マウスを、
// 「どちらへ動くか（move）」「どれだけ向きを変えるか（look）」「攻撃・防御を押しているか」の形にそろえる。
// ゲーム側はこの形だけを見るので、将来オンライン化するときもこの形をそのまま送ればよい
import { createTouchInput } from './touch.js';
import { createDesktopInput } from './desktop.js';
import { createGamepadInput } from './gamepad.js';

export function createInput(layer, stickEl, config) {
  const touch = createTouchInput(layer, stickEl, config);
  const desktop = createDesktopInput(layer, config);
  const sources = [touch, desktop];

  // Safari の拡大・ダブルタップ拡大・長押しメニューを止める
  for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'contextmenu']) {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  }
  layer.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  // 裏に回った・戻ったときは、押しっぱなしの状態を残さない
  document.addEventListener('visibilitychange', () => sources.forEach((s) => s.reset()));

  // 右手（攻撃）・左手（防御・強攻撃・持ち替え）・回避・拾う：画面右側のボタン（押している間 true）と、
  // PC の J（右手）・K（左手）・L かスペース（回避）・E（拾う・開ける）
  const held = { attack: false, left: false, dodge: false, use: false, search: false, assassinate: false, shield: false, sprint: false, ult: false, door: false, lantern: false, swap: false, lock: false, control: false };
  const keys = { attack: false, left: false, dodge: false, use: false, search: false, assassinate: false, shield: false, sprint: false, ult: false, door: false, lantern: false, swap: false, lock: false, control: false };
  // 押した瞬間を覚えておく：フレームの間隔より短い押下（素早いタップ）でも、必ず 1 回は攻撃として伝える
  const latched = { attack: false, left: false, dodge: false, use: false, search: false, assassinate: false, shield: false, sprint: false, ult: false, door: false, lantern: false, swap: false, lock: false, control: false };
  for (const [id, key] of [['btn-attack', 'attack'], ['btn-left', 'left'], ['btn-dodge', 'dodge'], ['btn-use', 'use'], ['btn-search', 'search'], ['btn-assassinate', 'assassinate'], ['btn-shield', 'shield'], ['btn-sprint', 'sprint'], ['btn-ult', 'ult'], ['btn-door', 'door'], ['btn-lantern', 'lantern'], ['btn-swap', 'swap'], ['btn-lock', 'lock'], ['btn-ctrl', 'control']]) {
    const el = document.getElementById(id);
    if (!el) continue;
    const down = (e) => { e.preventDefault(); held[key] = true; latched[key] = true; el.classList.add('down'); try { el.setPointerCapture?.(e.pointerId); } catch { /* 指がもう離れていたら何もしない */ } };
    const up = () => { held[key] = false; el.classList.remove('down'); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }
  // しゃがむボタン（と PC の X）：押して離す＝しゃがむ／立つ、長押し＝伏せる。押した・長押しした瞬間を 1 回だけ伝える
  const HOLD = 0.45;   // 長押しと見なす時間（秒。game/data.js の STANCE_TIME.hold と同じ）
  const stance = { held: false, fired: false, tap: false, hold: false, downAt: 0 };
  // 長押しは時計で決める（押したまま 0.45 秒で伏せる。離さなくてよい）。毎フレームの読み取りでも時間を見る
  // （画面がとても忙しいと時計が遅れるため）。どちらより先に離したら「押した」
  let holdTimer = 0;
  const stanceDown = () => {
    if (stance.held) return;
    stance.held = true; stance.fired = false; stance.downAt = performance.now();
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { if (stance.held && !stance.fired) { stance.fired = true; stance.hold = true; } }, HOLD * 1000);
  };
  const stanceUp = () => {
    if (!stance.held) return;
    stance.held = false; clearTimeout(holdTimer);
    if (!stance.fired) stance.tap = true;
  };
  {
    const el = document.getElementById('btn-stance');
    if (el) {
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('down'); try { el.setPointerCapture?.(e.pointerId); } catch { /* 指がもう離れていたら何もしない */ } stanceDown(); });
      const up = () => { el.classList.remove('down'); stanceUp(); };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
    }
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyX' && !e.repeat) stanceDown(); });
    window.addEventListener('keyup', (e) => { if (e.code === 'KeyX') stanceUp(); });
  }
  // コントローラー（2026-12-03。input/gamepad.js）：移動と見回しは sources に足し、ボタンは read() で合わせる。□ の屈身は上と同じ仕組み
  const pad = createGamepadInput({ stanceDown, stanceUp });
  sources.push(pad);
  // Tab：捕捉（ロックオン）・解除（2026-11-24。ブラウザの「次の部品へ移る」は止める）
  const keyOf = { KeyJ: 'attack', KeyK: 'left', KeyL: 'dodge', Space: 'dodge', KeyE: 'use', KeyF: 'search', KeyR: 'assassinate', KeyU: 'shield', KeyQ: 'sprint', KeyG: 'ult', KeyT: 'door', KeyN: 'lantern', KeyH: 'swap', Tab: 'lock', KeyB: 'control' };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Tab' && !e.target?.closest?.('input, textarea, select')) e.preventDefault();
    if (keyOf[e.code] && !e.repeat) { keys[keyOf[e.code]] = true; latched[keyOf[e.code]] = true; }
  });
  window.addEventListener('keyup', (e) => { if (keyOf[e.code]) keys[keyOf[e.code]] = false; });
  const resetButtons = () => { for (const o of [held, keys]) o.attack = o.left = o.dodge = o.use = o.search = o.assassinate = o.shield = o.sprint = o.ult = o.door = o.lantern = o.swap = o.lock = o.control = false; stance.held = false; stance.tap = stance.hold = false; };
  document.addEventListener('visibilitychange', resetButtons);

  const frame = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, turnX: 0, turnY: 0, attack: false, left: false, dodge: false, use: false, search: false, assassinate: false, shield: false, sprint: false, ult: false, door: false, lantern: false, swap: false, lock: false, control: false, stance: null,
    // コントローラーだけのボタン（game/combat.js・match-session.js が読む。ボタンは初めの割り当て。設定の操縱器で替えられる＝input/pad-map.js）：heavy＝R2 強攻擊・padGuard＝L1 防禦・padCast＝L2 奇跡・padSwitch＝十字キー左右 持ち替え・
    // swapBack＝十字キー上（前の奇跡へ）・context＝○ その場でできること
    heavy: false, padGuard: false, padCast: false, padSwitch: false, swapBack: false, context: false };

  /** 1 フレーム分の入力を取り出す（向きの変化量はここで 0 に戻す） */
  function read() {
    let mx = 0, my = 0, lx = 0, ly = 0;
    for (const { state } of sources) {
      mx += state.moveX; my += state.moveY;
      lx += state.lookX; ly += state.lookY;
      state.lookX = 0; state.lookY = 0;
    }
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    frame.moveX = mx; frame.moveY = my; frame.lookX = lx; frame.lookY = ly;
    // 向きを変える（PC の Z・C：turnX。体が 90 度回る。iPad は移動した向きへ体が回る。player/controller.js）
    let tx = 0, ty = 0;
    for (const { state } of sources) { tx += state.turnX || 0; ty += state.turnY || 0; }
    const tl = Math.hypot(tx, ty);
    frame.turnX = tl > 1 ? tx / tl : tx; frame.turnY = tl > 1 ? ty / tl : ty;
    frame.attack = held.attack || keys.attack || latched.attack;
    frame.left = held.left || keys.left || latched.left;
    frame.dodge = held.dodge || keys.dodge || latched.dodge;
    frame.use = held.use || keys.use || latched.use;
    frame.search = held.search || keys.search || latched.search;
    frame.assassinate = held.assassinate || keys.assassinate || latched.assassinate;
    frame.shield = held.shield || keys.shield || latched.shield;   // 楯攻撃ボタン（楯を持つキャラだけ。PC は U）
    frame.sprint = held.sprint || keys.sprint || latched.sprint;   // 全速力ボタン（疾驅。PC は Q。Shift は今までどおり走る）
    frame.ult = held.ult || keys.ult || latched.ult;             // 必殺ボタン（必殺技。PC は G。game/ultimate.js）
    frame.door = held.door || keys.door || latched.door;           // 扉のボタン（家の扉を開ける・閉める。PC は T）
    frame.lantern = held.lantern || keys.lantern || latched.lantern;   // 角燈のボタン（腰の角燈を灯す・外す。PC は N）
    frame.swap = held.swap || keys.swap || latched.swap;           // 替ボタン（祓魔僧の奇跡を替える。PC は H）
    frame.lock = held.lock || keys.lock || latched.lock;           // 捕捉ボタン（ロックオン・解除。PC は Tab）
    frame.control = held.control || keys.control || latched.control;   // 操ボタン（属性を操る技。PC は B。game/controls.js）
    // コントローラー：R1 は攻擊と暗殺（暗殺できる相手がいれば暗殺。game/combat.js は暗殺を先に見る）
    const P = pad.take();
    if (P.attack) { frame.attack = true; frame.assassinate = true; }
    if (P.dodge) frame.dodge = true;
    if (P.sprint) frame.sprint = true;
    if (P.search) frame.search = true;
    if (P.swap) frame.swap = true;
    if (P.lock) frame.lock = true;
    if (P.lantern) frame.lantern = true;
    if (P.ult) frame.ult = true;
    if (P.control) frame.control = true;
    frame.heavy = P.heavy; frame.padGuard = P.guard; frame.padCast = P.cast; frame.padSwitch = P.switchW; frame.swapBack = P.swapBack; frame.context = P.context;
    latched.attack = latched.left = latched.dodge = latched.use = latched.search = latched.assassinate = latched.shield = latched.sprint = latched.ult = latched.door = latched.lantern = latched.swap = latched.lock = latched.control = false;
    // しゃがむボタン：'tap'（押して離した）・'hold'（長押しになった）・null
    if (stance.held && !stance.fired && performance.now() - stance.downAt >= HOLD * 1000) { stance.fired = true; stance.hold = true; }
    frame.stance = stance.hold ? 'hold' : stance.tap ? 'tap' : null;
    stance.tap = stance.hold = false;
    return frame;
  }

  return { read, reset: () => { sources.forEach((s) => s.reset()); resetButtons(); } };
}
