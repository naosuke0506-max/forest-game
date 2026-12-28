// マルチの子（ほかの人の iPad）の通信（2026-12-03。マルチプレイの土台）。
//   ・試合の計算はしない。親から 1 秒に 20 回届く様子（net/net-host.js）を写して描く。出来事は、親で起きた順にこの iPad の仕組みへ流し直す
//     （音・光・知らせ・画面は、今までの「出来事を聞いて動く」部品がそのまま動く）
//   ・自分の歩く・走る・泳ぐ・落ちるは、この iPad で計算する（手元ですぐ動く）。位置とボタンを 1 秒に 30 回、親へ送る
//   ・回避・必殺技・押されて下がる・致命攻撃をされる間など、親の計算が体を動かす間は、親から届いた位置に合わせる（match-session.js）
//   ・ほかの人の体は、届いた位置へなめらかに寄せる。動きの時刻・飛んでいる矢は、次が届くまで手元で進める
import { createDecoder } from './wire.js';
import { BTN, POSE_FLAGS, QUIET } from './net-host.js';
import { COMBAT } from '../game/data.js';

export const SEND_RATE = 30;   // 子が位置とボタンを送る回数（1 秒に）
/** 自分の記録のうち、この iPad が決める物（親から届いても上書きしない） */
const OWN = new Set(['pitch', 'headYaw', 'gait', 'sprinting', 'swimming', 'waterDepth', 'waterSurface', 'falling', 'ladder', 'moving']);
/** 位置と向き（ほかの人はなめらかに寄せる。自分は親の計算が体を動かす間だけ使う） */
const POSE = new Set(['x', 'y', 'z', 'yaw']);
const ARRAYS = ['projectiles', 'walls', 'spells', 'fires', 'strikes'];
const wrap = (a) => ((a % 360) + 540) % 360 - 180;

/**
 * @param {object} o transport・fighters・me（この iPad の自分）・match・combat・hiding・cover・doors（world/doors.js）・lanterns・spots・onNote
 */
export function createNetGuest({ transport, fighters, me, match, combat, hiding = null, cover = null, doors = null, spots = [], onNote = null }) {
  let lanterns = null;   // 角燈（render/lantern.js。模型を読み込んだ後にできるので、後から attach で渡す）
  const byId = new Map(fighters.map((f) => [f.id, f]));
  const dec = createDecoder({ fighterById: (id) => byId.get(id), spots });
  const queue = [];
  const targets = new Map(fighters.map((f) => [f, { x: f.x, y: f.y, z: f.z, yaw: f.yaw, got: false }]));
  let frames = [], sendT = 0, clock = 0, lastSnap = 0, quiet = false, snaps = 0, wait = true;
  const off = transport.on((m) => { if (m.type === 'snap') queue.push(m); });
  const chans = { c: combat, m: match, h: hiding, v: cover };

  function applySnap(s) {
    snaps++;
    // 試合の時計と歩ける範囲
    const M = s.m;
    if (M) {
      match.state = M.state; match.phase = M.phase; match.timeLeft = M.timeLeft; match.freeze = M.freeze;
      match.areaRadius = M.areaRadius; match.targetRadius = M.targetRadius; match.overtime = M.overtime; match.elapsed = M.elapsed;
      match.winner = M.winner ? byId.get(M.winner.$f) || null : null;
      wait = !!M.wait;   // 親が、ほかの子が棺桶から出るのを待っている
    }
    // 戦う人の記録（変わった所だけ届く）
    for (const id in s.f || {}) {
      const f = byId.get(Number(id));
      if (!f) continue;
      const d = s.f[id], T = targets.get(f);
      for (const k in d) {
        const v = d[k], val = v && v.$u ? undefined : dec.decode(v);
        if (POSE.has(k)) { T[k] = val; T.got = true; continue; }
        if (f === me && OWN.has(k)) continue;
        f[k] = val;
      }
    }
    // 矢・光壁・飛ばす奇跡・地面の火・天光柱（同じ物は同じ物のまま入れ替える）
    for (const k of ARRAYS) {
      if (!s.c || !(k in s.c)) continue;
      const arr = combat[k], next = dec.decode(s.c[k]) || [];
      arr.length = 0;
      for (const e of next) if (e) arr.push(e);
    }
    // 角燈（自分の角燈は、この iPad で灯す・外す）
    if (lanterns && s.lamps !== undefined) {
      const on = new Set(String(s.lamps).split(',').filter(Boolean).map(Number));
      for (const f of fighters) if (f !== me && lanterns.isOn(f) !== on.has(f.id)) lanterns.set(f, on.has(f.id));
    }
    // 出来事（親で起きた順に流す。状態を写した後なので、知らせを聞いた部品は新しい状態を読む）
    for (const [ch, type, payload] of s.ev || []) {
      const data = dec.decode(payload, true);   // 様子は先に写した（新しい）ので、出来事の中の同じ物は書き換えない
      if (ch === 'd') {
        // 扉：開け閉めした人の動きと音（この iPad の扉の仕組みに通す。扉口をふさいでいるかは親が確かめ済み）
        const dr = doors?.doors?.[data?.id];
        if (dr && dr.open !== !!data.open) doors.toggle(dr, data.by || null);
        continue;
      }
      chans[ch]?.replay?.(type, data);
    }
  }

  return {
    /** 後からできる部品を渡す（角燈） */
    attach(o) { if (o.lanterns) lanterns = o.lanterns; },
    /** 親から届いた様子を写す（毎フレーム、試合の画面を動かす前に） */
    receive(dt) {
      clock += dt;
      dec.tick(clock);
      if (queue.length) {
        lastSnap = performance.now();
        if (quiet) { quiet = false; onNote?.('親とつながり直した'); }
        const list = queue.splice(0);
        for (const s of list) applySnap(s);
      } else if (snaps && !quiet && performance.now() - lastSnap > QUIET * 1000) { quiet = true; onNote?.('親との通信が切れた（親の画面が止まっているかもしれません）'); }
    },
    /**
     * 次の様子が届くまで、手元で進める：ほかの人の体を届いた位置へ寄せる・動きの時刻・矢と飛ばす奇跡
     * @param {boolean} frozen 時間が止まっている（刻の変わり目）
     */
    advance(dt, frozen) {
      for (const f of fighters) {
        const T = targets.get(f);
        if (f !== me && T.got) {
          const far = Math.hypot(T.x - f.x, T.z - f.z) > 6 || f.x === undefined;
          const k = far ? 1 : Math.min(1, dt * 14);
          f.x += (T.x - f.x) * k; f.z += (T.z - f.z) * k;
          if (T.y !== undefined && T.y !== null) f.y = f.y === undefined || f.y === null || far ? T.y : f.y + (T.y - f.y) * k;
          else f.y = T.y;
          f.yaw = (f.yaw ?? T.yaw) + wrap(T.yaw - (f.yaw ?? T.yaw)) * k;
        }
        if (frozen) continue;
        if (f.action && typeof f.action.t === 'number') f.action.t += dt;
        if (f.react && typeof f.react.t === 'number') f.react.t += dt;
      }
      if (frozen) return;
      for (const p of combat.projectiles) {
        if (p.stuck) continue;
        p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt; p.z += (p.vz || 0) * dt;
        if (!p.straight) p.vy = (p.vy || 0) - COMBAT.gravity * dt;
      }
      for (const sp of combat.spells) { sp.x += (sp.vx || 0) * dt; sp.y += (sp.vy || 0) * dt; sp.z += (sp.vz || 0) * dt; }
    },
    /** 親の計算の位置と向き（自分の体を親の計算が動かしている間に使う） */
    target(f) { const T = targets.get(f); return T?.got ? T : null; },
    /** このフレームのボタン（input/input.js の read() の形）を覚える（まとめて親へ送る） */
    pushFrame(input, viewYaw, lockOn = null) {
      let mask = 0;
      for (let i = 0; i < BTN.length; i++) if (input[BTN[i]]) mask |= 1 << i;
      const st = input.stance === 'hold' ? 2 : input.stance === 'tap' ? 1 : 0;
      // 6 つ目は捕捉している相手の番号 + 1（寄せ・狙う遠距離。2026-12-28。0＝捕捉していない。自分＝親の番号は 0 なので 1 を足す）
      frames.push([mask, Math.round((input.moveX || 0) * 100) / 100, Math.round((input.moveY || 0) * 100) / 100, Math.round(viewYaw * 10) / 10, st, lockOn ? lockOn.id + 1 : 0]);
    },
    /**
     * 1 秒に 30 回、位置とボタンを親へ送る
     * @param {{ x, y, z, yaw, pitch, headYaw, moving, sprinting, swimming, falling, lamp, gait, waterDepth, waterSurface }} p
     */
    send(dt, p) {
      if ((sendT -= dt) > 0 && frames.length < 8) return;
      sendT = 1 / SEND_RATE;
      const r = (v, n = 1000) => (v === null || v === undefined ? null : Math.round(v * n) / n);
      const fl = (p.sprinting ? POSE_FLAGS.sprinting : 0) | (p.swimming ? POSE_FLAGS.swimming : 0) | (p.falling ? POSE_FLAGS.falling : 0)
        | (p.lamp ? POSE_FLAGS.lamp : 0) | (p.gait === 'run' ? POSE_FLAGS.run : p.gait === 'walk' ? POSE_FLAGS.walk : 0);
      transport.send({ type: 'in', p: [r(p.x), r(p.y), r(p.z), r(p.yaw, 10), r(p.pitch, 10), r(p.headYaw, 10), r(p.moving, 100), fl, r(p.waterDepth, 100), r(p.waterSurface, 100)], fr: frames });
      frames = [];
    },
    /** 刻の報酬を選んだ（親が決める） */
    chooseReward(i) { transport.send({ type: 'reward', i }); },
    /** 棺桶から出た（親は全員が出るまで時間を進めない） */
    ready() { transport.send({ type: 'ready' }); },
    get quiet() { return quiet; },
    /** 親の様子がまだ届いていない・親がほかの子を待っている（その間は動けない） */
    get waiting() { return wait; },
    close() { off(); },
    /** 確認用 */
    get stats() { return { ...transport.stats, snaps, objects: dec.size }; },
  };
}
