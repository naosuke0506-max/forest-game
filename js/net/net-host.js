// マルチの親（試合を計算する iPad）の通信（2026-12-03。マルチプレイの土台）。利用者が選んだ形：親の iPad が試合を計算し、
// ほかの人（子）は操作を送って、結果を受け取る。
//   ・子の歩く・走る・泳ぐ・落ちるは、子の iPad が自分で計算して位置を送ってくる（手元ですぐ動けるように）。親はその位置を写す。
//     回避・必殺技・押されて下がる・致命攻撃をされる間など、試合の計算が体を動かす間は、親の計算の位置を使う（子がそれに合わせる）
//   ・攻擊・防禦・回避・必殺・操・奇跡・姿勢・扉は、子のボタンを親が受けて、自分の人と同じ計算（game/combat.js の control）に通す
//   ・親は 1 秒に 20 回、試合の様子（時計・戦う人の記録の変わった所・矢や火など・出来事）を子へ送る（net/wire.js の形）
import { createEncoder, fighterDelta } from './wire.js';
import { humanName } from './lobby.js';
import { getName } from '../core/profile.js';

export const SNAP_RATE = 20;      // 親が様子を送る回数（1 秒に）
export const FULL_EVERY = 10;     // 全部を送り直す間（秒。途中で何か抜けても、ここで揃う）
export const QUIET = 5;           // これだけ何も届かない子は「通信が切れた」（秒）
/** 子のボタン（送る順。net/net-guest.js と同じ並び） */
export const BTN = ['attack', 'left', 'dodge', 'search', 'shield', 'ult', 'swap', 'control', 'heavy', 'padGuard', 'padCast', 'padSwitch', 'swapBack', 'door', 'context'];
/** 送らない記録（試合の間に変わらない物と、それぞれの iPad で見え方が違う物） */
export const NO_SYNC = new Set(['id', 'name', 'char', 'color', 'isPlayer', 'human', 'remote', 'peer', 'bot']);
/** 子の箱の中身（位置の並び）：x, y, z, yaw, pitch, headYaw, moving, flags, waterDepth, waterSurface */
export const POSE_FLAGS = { sprinting: 1, swimming: 2, falling: 4, lamp: 8, run: 16, walk: 32 };
const ARRAYS = ['projectiles', 'walls', 'spells', 'fires', 'strikes'];

/**
 * @param {object} o
 *   transport：通信の道（net/transport.js）、fighters：戦う人（子は remote: true・peer）、match・combat・hiding・cover：試合の計算
 *   spots：隠れ場所、onNote：知らせ（自分の画面の左に出す）
 */
export function createNetHost({ transport, fighters, match, combat, hiding = null, cover = null, spots = [], onNote = null }) {
  let lanterns = null;   // 角燈（render/lantern.js。模型を読み込んだ後にできるので、後から attach で渡す）
  const enc = createEncoder({ fighters, spots });
  const remotes = fighters.filter((f) => f.remote).map((f) => ({
    f, peer: f.peer, frames: [], pose: null, held: {}, last: null, lastSeen: performance.now(), quiet: false, ready: false,
  }));
  const byPeer = new Map(remotes.map((r) => [r.peer, r]));
  const lastF = new Map(fighters.map((f) => [f, new Map()]));
  const lastArr = {};
  let lastLamps = '', events = [], seq = 0, sendT = 0, fullT = 0, clock = 0, snapMs = 0, fullBytes = 0, snapBytes = 0;
  let startTimer = null;

  // 出来事：起きた時の中身で送る形にしておき、次に様子を送る時にまとめて送る
  const tapOf = (ch) => (type, data) => { events.push([ch, type, enc.encode(data)]); };
  combat.tap(tapOf('c'));
  match.tap(tapOf('m'));
  hiding?.tap?.(tapOf('h'));
  cover?.tap?.(tapOf('v'));

  const off = transport.on((m) => {
    const r = byPeer.get(m.from);
    if (!r) return;
    r.lastSeen = performance.now();
    if (r.quiet) { r.quiet = false; onNote?.(`${r.f.name}がつながり直した`); }
    if (m.type === 'in' || m.type === 'ready') r.started = true;   // 試合の始まりが届いた（送り直さなくてよい）
    if (m.type === 'in') {
      if (m.p) r.pose = m.p;
      if (m.fr) for (const fr of m.fr) r.frames.push(fr);
      if (r.frames.length > 90) r.frames.splice(0, r.frames.length - 90);   // 溜まりすぎ（親が止まっていた間など）は古い物を捨てる
    } else if (m.type === 'reward') match.chooseReward(r.f, m.i | 0);
    else if (m.type === 'ready') r.ready = true;
  });

  /** 1 つの押した記録 → game/combat.js の control に渡す形 */
  function inputOf(fr) {
    const mask = fr[0] | 0, inp = { moveX: fr[1] || 0, moveY: fr[2] || 0, viewYaw: fr[3] ?? null, stance: fr[4] === 2 ? 'hold' : fr[4] === 1 ? 'tap' : null, miracle: null,
      lockOn: fr[5] ? (match.bodies || fighters).find((t) => t.id === fr[5] - 1) || null : null };   // 子が捕捉している相手（2026-12-28）
    for (let i = 0; i < BTN.length; i++) inp[BTN[i]] = !!(mask & (1 << i));
    return inp;
  }

  function snapshot(full, hold) {
    const msg = { type: 'snap', seq: ++seq, t: Math.round(clock * 1000) / 1000, full: full || undefined,
      m: { state: match.state, phase: match.phase, timeLeft: Math.round(match.timeLeft * 100) / 100, freeze: Math.round(match.freeze * 100) / 100,
        areaRadius: Math.round(match.areaRadius * 100) / 100, targetRadius: match.targetRadius, overtime: match.overtime, elapsed: Math.round(match.elapsed * 10) / 10,
        winner: match.winner ? { $f: match.winner.id } : null, wait: hold ? 1 : undefined } };
    const fd = {};
    let anyF = false;
    for (const f of fighters) {
      const d = fighterDelta(enc, f, lastF.get(f), full, NO_SYNC);
      if (d) { fd[f.id] = d; anyF = true; }
    }
    if (anyF) msg.f = fd;
    for (const k of ARRAYS) {
      const e = enc.encode(combat[k]), s = JSON.stringify(e);
      if (!full && s === lastArr[k]) continue;
      lastArr[k] = s;
      (msg.c ||= {})[k] = e;
    }
    if (lanterns) {
      const lamps = fighters.filter((f) => lanterns.isOn(f)).map((f) => f.id).join(',');
      if (full || lamps !== lastLamps) { lastLamps = lamps; msg.lamps = lamps; }
    }
    if (events.length) { msg.ev = events; events = []; }
    transport.send(msg);
  }

  return {
    remotes,
    /** 後からできる部品を渡す（角燈） */
    attach(o) { if (o.lanterns) lanterns = o.lanterns; },
    /**
     * 試合の顔ぶれと出る場所を子へ送る（親の試合を作って、出る場所を決めた所で呼ぶ）
     * @param {{ phaseDuration: number|null, mode?: string, map?: string, me: object }} o
     */
    sendStart({ phaseDuration = null, mode = 'kodoku', map = 'forest', me }) {
      const msg = {
        type: 'start', phaseDuration, mode, map,
        fighters: fighters.filter((f) => !f.creature).map((f) => ({   // クリーチャーの入れ物は子も同じ物を作る（game/creatures.js の addCreaturePool）ので送らない
          id: f.id, peer: f.remote ? f.peer : f === me ? transport.id : null,
          name: f === me ? (getName() || humanName(1)) : f.name,   // 親の名前は名乘で決めた名前（自分の画面では「汝」）
          char: f.char, bot: !!f.bot, human: !!f.human,   // 2026-12-04：前の版でこの行が上の注釈の中に入り、子が英雄を作れず試合に入れなかった
          loadout: { main: f.primary, side: f.sidearm, shield: f.shield },
          x: f.x, z: f.z, yaw: f.yaw,
        })),
      };
      transport.send(msg);
      // 公開の中継（2026-12-13）は、つなぎ直している間の物が届かない：子から操作か「出た」が届くまで、1 秒ごとにその子へ送り直す（30 秒まで。子は 2 回目からは聞かない）
      let n = 0;
      clearInterval(startTimer);
      startTimer = setInterval(() => {
        const left = remotes.filter((r) => !r.started);
        if (!left.length || ++n > 30) { clearInterval(startTimer); return; }
        for (const r of left) transport.send(msg, r.peer);
      }, 1000);
    },
    /** その子の、このフレームに通す押した記録（届いていなければ、前の記録をそのまま＝押しっぱなしのボタンは押したまま） */
    take(r) {
      if (r.frames.length) { const out = r.frames.map(inputOf); r.last = out[out.length - 1]; r.frames.length = 0; return out; }
      // しばらく届いていない：ボタンは全部離したことにする（防禦したまま・走ったままにならないように）
      if (r.quiet) return [inputOf([0, 0, 0, r.last?.viewYaw ?? null, 0])];
      return r.last ? [{ ...r.last, stance: null }] : [];
    },
    /** 子の位置と姿（driven：試合の計算が体を動かしている間は、位置と向きは写さない） */
    applyPose(r, driven, holdYaw = false) {
      const p = r.pose, f = r.f;
      if (!p) return;
      // holdYaw：攻撃の間は、体の向きは親の計算の向き（攻撃を入れた時の向き）のまま（2026-12-06。game/movement.js の holdsFacing）
      if (!driven) { f.x = p[0]; f.y = p[1]; f.z = p[2]; if (!holdYaw) f.yaw = p[3]; }
      f.pitch = p[4]; f.headYaw = p[5]; f.moving = p[6];
      const fl = p[7] | 0;
      f.sprinting = !!(fl & POSE_FLAGS.sprinting);
      f.swimming = !!(fl & POSE_FLAGS.swimming);
      f.falling = !!(fl & POSE_FLAGS.falling);
      f.gait = fl & POSE_FLAGS.run ? 'run' : fl & POSE_FLAGS.walk ? 'walk' : 'still';
      f.waterDepth = p[8] || 0; f.waterSurface = p[9] ?? null;
      if (lanterns && f.alive && lanterns.isOn(f) !== !!(fl & POSE_FLAGS.lamp)) lanterns.set(f, !!(fl & POSE_FLAGS.lamp));
    },
    /** 子が棺桶から出たか（全員出るまで、親は時間を進めない） */
    get allReady() { return remotes.every((r) => r.ready || r.quiet); },
    /** 扉など、試合の計算の外の出来事（ch：'d' 扉） */
    event(ch, type, data) { events.push([ch, type, enc.encode(data)]); },
    /** 毎フレーム（試合の計算の後）：1 秒に 20 回、様子を送る。通信が切れた子を見つける。hold：子が棺桶から出るのを待っている */
    update(dt, hold = false) {
      clock += dt;
      const now = performance.now();
      for (const r of remotes) {
        if (!r.quiet && now - r.lastSeen > QUIET * 1000) { r.quiet = true; onNote?.(`${r.f.name}との通信が切れた`); }
      }
      fullT -= dt;
      if ((sendT -= dt) > 0) return;
      sendT = 1 / SNAP_RATE;
      const full = fullT <= 0;
      if (full) fullT = FULL_EVERY;
      const t0 = performance.now(), b0 = transport.stats.sentBytes;
      snapshot(full, hold);
      const nb = transport.stats.sentBytes - b0;   // 送った大きさ（確認用。全部送り直した時と、ふだんの時）
      if (full) fullBytes = nb; else snapBytes += (nb - snapBytes) * 0.1;
      snapMs += (performance.now() - t0 - snapMs) * 0.1;   // 様子を作るのにかかる時間（ならした値。確認用）
    },
    close() { off(); clearInterval(startTimer); },
    /** 確認用：送った量 */
    get stats() { return { ...transport.stats, seq, snapMs: Math.round(snapMs * 100) / 100, fullBytes, snapBytes: Math.round(snapBytes) }; },
  };
}
