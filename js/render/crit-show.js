// 致命攻撃・背刺のカメラ演出（2026-12-05。利用者の指示「致命攻撃では共通でカメラ演出が入り、分かりやすい」。背刺にも付ける）。
//   自分が入れる・自分が受ける時だけ（自分の画面だけ）。カメラが 2 人を横から映す所へ回り、画面の上下に黒い帯、
//   真ん中の上に「致命」「背刺」の字。一撃が入る瞬間に閃光・揺れ・ヒットストップ（人の動きだけ一瞬止める。試合の時間は止めない）。
//   終わったら元のカメラへ戻る。一人称は、目が頭の中にあるので、滑らせずに一度に切り替える（ult-show.js と同じ）。
//   どの英雄・魔物でも同じ（武器ごとの動きは game/critical.js）。この間は、入れる人も受ける人も無敵（game/combat.js の critGuard）
import * as pc from 'playcanvas';
import { createLeafClear } from './leaf-clear.js';

const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const IN = 0.22, OUT = 0.35, CAP = 5;   // 寄る秒・戻る秒・長すぎる時の打ち切り（秒）

/**
 * @param {{ camera: pc.Entity, player: object, views: Map, me: object, heightAt: (x: number, z: number) => number, device?: pc.GraphicsDevice }} o
 *   player.cameraClear(x, y, z, from)：カメラを置ける所か（壁・家具・岩に当たらないか。main.js）
 *   player.leafy(x0, z0, x1, z1)：その線が茂み・若木の葉の中を通る長さ（m。通らなければ 0。main.js）
 *   player.grassAt(x, z)：背の高い草の穂先の高さ（m。まばらなら 0。world/ground-cover.js の tallGrassAt）
 */
export function createCritShow({ camera, player, views, me, heightAt, device = null }) {
  // 映している間は、カメラと 2 人の間の木の葉を描かない（茂みの中・すぐ横の人でも見えるように。render/leaf-clear.js）
  const leaves = device ? createLeafClear(device) : null;
  const root = document.createElement('div');
  root.id = 'critshow';
  root.className = 'critshow';
  root.hidden = true;
  root.innerHTML = '<i class="cs-bar top"></i><i class="cs-bar bot"></i><div class="cs-name"></div><div class="cs-sub"></div>';
  document.body.appendChild(root);
  const flash = document.createElement('div');
  flash.className = 'critflash';
  document.body.appendChild(flash);
  const $ = (s) => root.querySelector(s);

  let show = null;   // { A: 入れる人, T: 受ける人, t, out: 戻り始めた秒 | null, k, pose: {p, l} | null, posed: 構図を決めた時の phase }
  const shake = { a: 0, t: 0 };
  const vA = new pc.Vec3(), vB = new pc.Vec3(), vL = new pc.Vec3();
  const yOf = (f) => f.y ?? heightAt(f.x, f.z);

  /**
   * 構図：2 人の真ん中を、2 人を結ぶ線の横から見る（入れる人の右側を先に試す）。置けなければ近づける・斜めにする。
   * カメラのまわり（margin）にも空きが要り、カメラから 2 人の腰が見えること。
   * 茂み・若木の葉や背の高い草が手前をふさがない所を先に探し（player.leafy・player.grassAt。main.js）、どこも草がふさぐ時は葉だけを避け、それでも無い時は葉の中を通る長さがいちばん短い所を選ぶ（草は見ない）。
   * 地面の起伏や草が手前をふさぐ時は、カメラを上げて見下ろす（カメラの所の地面から 1.35 m → 2.0 m → 2.6 m → 3.2 m）。2 人のまわりの草は、どこから見てもかかるので見ない
   */
  function compose(A, T) {
    const ax = A.x, az = A.z, tx = T.x, tz = T.z;
    let ux = tx - ax, uz = tz - az;
    const sep = Math.hypot(ux, uz) || 1;
    ux /= sep; uz /= sep;
    // 入れる人から見た右（線の右）・左
    const rx = -uz, rz = ux;
    // 動きで体が運ばれる技（劍の滑斬は相手を通り過ぎて振り向く。game/critical.js の move.end）は、動き終わりの所までを 1 枚に入れる。
    //   真ん中は「入れる人の今の所・受ける人・動き終わりの所」の線の上の広がりの真ん中（前は 2 人の真ん中で、技が画面の端で終わった）
    const end = A.action?.kind === 'critical' ? A.action.move?.end : null;
    let ex = ax, ez = az;
    if (end && (end.r || end.f)) {
      const r = ((A.yaw || 0) * Math.PI) / 180, fx = -Math.sin(r), fz = -Math.cos(r), qx = Math.cos(r), qz = -Math.sin(r);
      ex = ax + qx * (end.r || 0) + fx * (end.f || 0);
      ez = az + qz * (end.r || 0) + fz * (end.f || 0);
    }
    const pe = (ex - ax) * ux + (ez - az) * uz, lo = Math.min(0, pe), hi = Math.max(sep, pe), c = (lo + hi) / 2;
    const se = (ex - ax) * rx + (ez - az) * rz;   // 動き終わりの横のずれ（滑斬は少し左）
    const mx = ax + ux * c + rx * se * 0.5, mz = az + uz * c + rz * se * 0.5;
    const y = Math.max(yOf(A), yOf(T));
    const under = y < heightAt(mx, mz) - 1.5;   // 洞窟の中（上の地面とは比べない）
    const clear = (px, py, pz, from) => !player.cameraClear || player.cameraClear(px, py, pz, from);
    const ok = (px, py, pz, from) => (under || py > heightAt(px, pz) + 0.35) && clear(px, py, pz, from);
    const D = Math.max(2.7, (hi - lo) * 1.2 + 1.7), mid = [mx, y + 1.1, mz];
    const spots = ex === ax && ez === az ? [[ax, az], [tx, tz], [mx, mz]] : [[ax, az], [tx, tz], [ex, ez], [mx, mz]];
    // 葉：カメラから 2 人（と動き終わりの所）の手前 0.45 m までの線（人の足もとの茂みまでは見ない）
    const leafTo = (px, pz, [fx, fz]) => {
      const d = Math.hypot(fx - px, fz - pz) || 1, u = Math.max(0, 1 - 0.45 / d);
      return player.leafy(px, pz, px + (fx - px) * u, pz + (fz - pz) * u);
    };
    const leafy = (px, pz) => player.leafy && spots.some((f) => leafTo(px, pz, f) > 0);
    // 葉の中を通る長さの合計（m）。0 段目で、いちばん少ない所を選ぶ
    const leafLen = (px, pz) => (player.leafy ? spots.reduce((n, f) => n + leafTo(px, pz, f), 0) : 0);
    // 地面と草：カメラから 2 人の胸（地面から 1.1 m）までの線が、カメラの側で（人の 1.2 m 手前まで）、地面の起伏や草の穂先より低い所を通るか
    //   （ふつうの草は 0.8 m まで、背の高い草はその穂先まで。cameraClear は地面と草を見ないので、ここで見る。2 人のまわりの草は、どこから見てもかかるので見ない）
    const grassy = (px, py, pz) => !under && [[ax, az], [tx, tz]].some(([fx, fz]) => {
      const fy = y + 1.1, d = Math.hypot(fx - px, fz - pz), n = Math.ceil((d - 1.2) / 0.4);
      for (let i = 0; i < n; i++) {
        const u = (i * 0.4) / d, x = px + (fx - px) * u, z = pz + (fz - pz) * u;
        if (py + (fy - py) * u < heightAt(x, z) + Math.max(0.8, (player.grassAt?.(x, z) || 0) + 0.1)) return true;
      }
      return false;
    });
    // 2 人が背の高い草の中にいる時は、はじめから高い所から見下ろす（倒れた人は草に埋もれるため）
    const inGrass = !under && player.grassAt && (player.grassAt(ax, az) > 0 || player.grassAt(tx, tz) > 0);
    const lifts = inGrass ? [2.6, 3.2] : [1.35, 2.0, 2.6, 3.2];
    // 3 段で探す：2＝葉と草を見る → 1＝葉だけ見る（どこから見ても草がかかる時。草より高い所から先に試す）→ 0＝葉のかかり方がいちばん少ない所
    //   （2026-12-14：まわりに背の高い草が多いと 2 がどこも通らず、前は葉も見ない所へ落ちて、手前の茂みで 2 人が隠れた。
    //    受ける人が茂みのすぐ横にいると、どの向きからも葉がかかって 1 も通らず、0 で茂みの側に置いていた。今は茂みの反対側を選ぶ）
    let best = null;
    for (const tier of [2, 1, 0]) {
      const strict = tier === 2;
      for (const k of [1, 0.8, 0.62]) {
        for (const turn of [0, 35, -35, 60, -60]) {   // 0：真横・±35・±60：入れる人の後ろ寄り・前寄りへ回す
          for (const s of [1, -1]) {
            const r = (turn * s * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r);
            const nx = (rx * c - ux * sn) * s, nz = (rz * c - uz * sn) * s;
            const px = mx + nx * D * k, pz = mz + nz * D * k;
            const leaf = tier > 0 ? leafy(px, pz) : leafLen(px, pz);
            if (tier > 0 && leaf) continue;
            if (tier === 0 && best && leaf >= best.leaf) continue;
            // 高さはカメラの所の地面から（2 人より高い土手の上では、2 人の足もとから測ると草の中に入った）
            const ground = under ? y : Math.max(y, heightAt(px, pz));
            for (const lift of strict ? lifts : tier === 1 ? [2.6, 2.0, 1.35] : [1.35, 2.0, 2.6]) {
              const py = ground + lift;
              if (strict && grassy(px, py, pz)) continue;
              if (!ok(px, py, pz, mid)) continue;
              const m = 0.35;
              if (![[nx * m, 0, nz * m], [rz * m, 0, -rx * m], [-rz * m, 0, rx * m], [0, m, 0]].every(([ox, oy, oz]) => ok(px + ox, py + oy, pz + oz, mid))) continue;
              if (player.cameraClear && !(player.cameraClear(ax, yOf(A) + 0.9, az, [px, py, pz]) && player.cameraClear(tx, yOf(T) + 0.9, tz, [px, py, pz]))) continue;
              const pose = { p: [px, py, pz], l: [mx, y + (lift > 1.5 ? 0.8 : 0.95), mz], drift: [ux * 0.22 * s, uz * 0.22 * s], tier };
              if (tier > 0) return pose;
              best = { leaf, pose };
              break;
            }
          }
        }
      }
    }
    if (best) return best.pose;
    return null;
  }

  function cancel() {
    show = null;
    leaves?.off();
    root.hidden = true;
    root.classList.remove('on', 'out', 'hit');
    document.body.classList.remove('crit-cine');
  }

  return {
    /** 致命攻撃・背刺が始まった（game/combat.js の 'critical'）。自分が入れる・受ける時だけ */
    play({ attacker, target, type }) {
      if (attacker !== me && target !== me) return;
      show = { A: attacker, T: target, t: 0, out: null, k: 0, pose: null, posed: '' };
      $('.cs-name').textContent = type === 'back' ? '背刺' : '致命';
      $('.cs-sub').textContent = attacker === me ? (type === 'back' ? '背後を取った' : '無防備を突いた') : (type === 'back' ? '背後を取られた' : '無防備を突かれた');
      root.hidden = false;
      root.classList.remove('on', 'out', 'hit');
      void root.offsetWidth;   // 動きを最初から
      root.classList.add('on');
      document.body.classList.add('crit-cine');
    },
    /** 一撃が入った（'hit' の致命・背刺の傷、または倒した）：閃光・揺れ・ヒットストップ */
    impact({ attacker, target }) {
      if (!show || attacker !== show.A || target !== show.T) return;
      shake.a = Math.max(shake.a, 0.12);
      for (const v of views.values()) v.hitstop?.(0.12);
      root.classList.add('hit');
      flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on');
    },
    /** やめる（自分が倒れた・試合が終わった） */
    cancel,
    /** 確認用：構図を決める（{ p, l, drift } か null）と、今の演出の様子 */
    compose,
    get state() { return show && { pose: show.pose, k: +show.k.toFixed(2), posed: show.posed, out: show.out }; },
    /** カメラの演出の最中か（その間は一人称でも自分の体を全部映す） */
    get active() { return !!show && show.k > 0.001; },
    /** 毎フレーム：カメラを動かす（プレイヤーの操作がカメラを置いた後に呼ぶ）。動かしたら true */
    update(dt) {
      let moved = false;
      if (show) {
        const S = show, { A, T } = S;
        S.t += dt;
        const aa = A.action, ta = T.action;
        const going = (aa?.kind === 'critical' && aa.target === T) || (ta?.kind === 'critted' && ta.by === A);
        if (S.out === null && (!going || S.t > CAP)) { S.out = S.t; root.classList.add('out'); }
        if (S.out !== null && S.t >= S.out + OUT) { cancel(); }
        else {
          // 構図：始めに決め、寄り終わって動きが始まった（strike）時に、その所で決め直す（寄る間に 2 人の所が変わるので）
          const phase = aa?.kind === 'critical' ? aa.phase : 'strike';
          if (S.posed !== phase) { S.posed = phase; S.pose = compose(A, T) || S.pose; }
          const fp = player.viewMode !== 'third';
          const kIn = fp ? 1 : ease(S.t / IN), kOut = S.out === null ? 1 : fp ? 0 : 1 - ease((S.t - S.out) / OUT);
          const k = S.pose ? kIn * kOut : 0;
          S.k = k;
          if (k > 0.001) {
            const C = S.pose, d = Math.min(1, S.t / 2.5);   // ゆっくり横へ流れる
            const cp = camera.getPosition(), fw = camera.forward;
            const lx0 = cp.x + fw.x * 6, ly0 = cp.y + fw.y * 6, lz0 = cp.z + fw.z * 6;
            const qx = C.p[0] + C.drift[0] * d, qy = C.p[1], qz = C.p[2] + C.drift[1] * d;
            vA.set(cp.x + (qx - cp.x) * k, cp.y + (qy - cp.y) * k, cp.z + (qz - cp.z) * k);
            vL.set(lx0 + (C.l[0] - lx0) * k, ly0 + (C.l[1] - ly0) * k, lz0 + (C.l[2] - lz0) * k);
            camera.setPosition(vA);
            camera.lookAt(vL);
            moved = true;
          }
        }
      }
      // 揺れ：少しずつ収まる
      if (shake.a > 0.002) {
        shake.t += dt;
        shake.a *= Math.exp(-dt * 5);
        const a = shake.a, T = shake.t * 38;
        const p = camera.getPosition();
        vB.set(p.x + Math.sin(T * 1.3) * a * 0.5, p.y + Math.sin(T * 1.7 + 1) * a * 0.4, p.z + Math.cos(T * 1.1) * a * 0.5);
        camera.setPosition(vB);
        camera.rotateLocal(0, 0, Math.sin(T * 0.9) * a * 7);
        moved = true;
      } else shake.a = 0;
      // 葉を描かない円すい：今のカメラの所から、2 人の胸と真ん中へ
      if (leaves) {
        if (show && show.k > 0.001) {
          const { A, T } = show, c = camera.getPosition();
          const ya = yOf(A), yt = yOf(T);
          leaves.set([c.x, c.y, c.z], [[A.x, ya + 0.9, A.z, 1.0], [T.x, yt + 0.8, T.z, 1.0], [(A.x + T.x) / 2, (ya + yt) / 2 + 0.8, (A.z + T.z) / 2, 0.8]]);
        } else leaves.off();
      }
      return moved;
    },
    destroy() { leaves?.off(); root.remove(); flash.remove(); document.body.classList.remove('crit-cine'); },
  };
}
