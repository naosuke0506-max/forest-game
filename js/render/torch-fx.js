// 紅炬の松明の火（2026-12-14。利用者の指示「松明を口元に構え、火を吹く」。見た目は Claude の案）
//   ・松明の火：左手の松明の頭（data.js の CREATURES の look.torch＝入れ物 socket_L2 から、松明の頭の向き -Z へ tip m）に、
//     揺らめく炎（芯・炎・にじみの 3 枚）と、ときどき上がる火の粉。倒れたら 3 秒で消える
//   ・火吹き・燎原：松明の頭から、吹く向き（game/combat.js の breathStep と同じ。燎原は左から右へ振る）へ炎の粒を流す。
//     粒は進むほど大きく、黄 → 橙 → 暗い赤へ。全部の炎の板を 1 つの形にまとめる（描画命令 1 つ）
//   ・強擊の二段目（torchSlam）：叩きつけた所から火の粉が散り、炎の輪が地面を広がる
//   ・本物の光：カメラにいちばん近い松明 1 本だけ（LIGHT_FAR m まで。影なし。吹いている間は強く）
import * as pc from 'playcanvas';
import { glowTex, addMat, quads, billboard } from './hall-fire.js';
import { CREATURES } from '../game/data.js';

const TORCHES = 8;        // 炎を描く松明の数（これより多い分は描かない）
const PUFFS = 220;        // 吹く炎の粒の数
const FAR = 45;           // 松明の炎を描く遠さ（m）
const LIGHT_FAR = 22;     // 本物の光を付ける遠さ（m）
const FADE = 3;           // 倒れてから火が消えるまで（秒）
const DEG = Math.PI / 180;
// 炎の色（芯・炎・にじみ）
const CORE = [1.0, 0.86, 0.55], BODY = [1.0, 0.46, 0.1], HALO = [0.6, 0.16, 0.03];
const PUFF_GAIN = 0.3;    // 吹く炎の粒 1 枚の明るさ（叩きつけの炎の輪は重ならないので 0.75）

/**
 * @param {pc.AppBase} app
 * @param {object} o
 * @param {object} o.combat 戦いの計算（torchSlam の知らせ）
 * @param {object[]} o.bodies 英雄とクリーチャー（match.bodies）
 * @param {(f: object) => object|null} o.viewOf 体の見た目（render/character-view.js。tool で松明の入れ物を取る）
 * @param {pc.Entity} o.camera
 * @param {object} [o.fx] 共通の粒（render/ult-fx.js の spark。火の粉）
 */
export function createTorchFx(app, { combat, bodies, viewOf, camera, fx = null }) {
  const device = app.graphicsDevice;
  const SLOTS = TORCHES * 3 + PUFFS;
  const q = quads(device, SLOTS);
  const mi = new pc.MeshInstance(q.mesh, addMat(glowTex(device), [1, 1, 1], 2.0, true));
  mi.cull = false;
  const ent = new pc.Entity('torch-fire');
  ent.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
  ent.enabled = false;
  app.root.addChild(ent);
  // 本物の光（1 つ）
  const lightE = new pc.Entity('torch-light');
  lightE.addComponent('light', { type: 'omni', color: new pc.Color(1, 0.55, 0.22), intensity: 0, range: 6, castShadows: false });
  lightE.enabled = false;
  app.root.addChild(lightE);

  const puffs = Array.from({ length: PUFFS }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0.1, s1: 0.5, seed: 0, gain: 1 }));
  let cursor = 0;
  function puff(x, y, z, vx, vy, vz, life, s0, s1, gain = PUFF_GAIN) {
    let p = null;
    for (let k = 0; k < PUFFS; k++) { const c = puffs[(cursor + k) % PUFFS]; if (c.life <= 0) { p = c; cursor = (cursor + k + 1) % PUFFS; break; } }
    if (!p) { p = puffs[cursor]; cursor = (cursor + 1) % PUFFS; }
    Object.assign(p, { x, y, z, vx, vy, vz, life, max: life, s0, s1, seed: Math.random() * 6.28, gain });
  }

  const tipLocal = new pc.Vec3(), tipW = new pc.Vec3(), cam = new pc.Vec3(), right = new pc.Vec3(), up = new pc.Vec3();
  const deadAt = new WeakMap();   // 倒れた時刻（火を消していく）
  let time = 0, used = 0;

  /** 松明の頭の世界の位置（out に入れる）。松明を持っていなければ false */
  function tipOf(f, view, out) {
    const L = CREATURES[f.creature]?.look?.torch;
    const h = L && view.tool?.(L.socket);
    if (!h || !h.enabled) return false;
    tipLocal.set(0, 0, -L.tip);
    h.getWorldTransform().transformPoint(tipLocal, out);
    return true;
  }
  /** 今吹いている技（火吹き・燎原）と、その時刻の吹く向き（度）。吹いていなければ null */
  function breathOf(f) {
    const a = f.action, M = a?.kind === 'claw' ? a.move : null;
    if (!M?.fire) return null;
    const [b0, b1] = M.fire;
    if (a.t < b0 - 0.04 || a.t > b1) return null;
    const u = Math.max(0, Math.min(1, (a.t - b0) / (b1 - b0)));
    const turn = M.turn ? M.turn[0] + (M.turn[1] - M.turn[0]) * u : 0;
    return { M, yaw: f.yaw - turn };
  }

  combat.on('torchSlam', ({ x, y, z, r }) => {
    // 火の粉：叩きつけた所から上と外へ
    if (fx) for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.28, s = 2 + Math.random() * 4;
      fx.spark(x, y + 0.15, z, Math.cos(a) * s, 3 + Math.random() * 5, Math.sin(a) * s, 0.6 + Math.random() * 0.7, 0.03 + Math.random() * 0.04,
        Math.random() < 0.6 ? [1, 0.55, 0.12] : [1, 0.8, 0.35], { grav: 9, drag: 0.5, flick: true });
    }
    // 炎の輪：地面を外へ広がる
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * 6.28 + Math.random() * 0.2, s = r * (1.6 + Math.random() * 0.8);
      puff(x + Math.cos(a) * 0.3, y + 0.2, z + Math.sin(a) * 0.3, Math.cos(a) * s, 0.6 + Math.random() * 0.8, Math.sin(a) * s, 0.45 + Math.random() * 0.25, 0.15, 0.6, 0.75);
    }
  });

  return {
    update(dt) {
      time += dt;
      right.copy(camera.right); up.copy(camera.up);
      cam.copy(camera.getPosition());
      let n = 0, best = null, bestD = LIGHT_FAR, bestBreath = false;
      const bx = { x: 0, y: 0, z: 0 };
      for (const f of bodies) {
        if (!f.creature || f.hidden || !CREATURES[f.creature]?.look?.torch) continue;
        const view = viewOf(f);
        if (!view) continue;
        const d = Math.hypot(f.x - cam.x, f.z - cam.z);
        if (d > FAR) continue;
        // 倒れたら、FADE 秒で消えていく
        let k = 1;
        if (!f.alive) {
          if (!deadAt.has(f)) deadAt.set(f, time);
          k = 1 - (time - deadAt.get(f)) / FADE;
          if (k <= 0) continue;
        } else deadAt.delete(f);
        if (!tipOf(f, view, tipW)) continue;
        const br = f.alive ? breathOf(f) : null;
        // 松明の炎：芯・炎・にじみ（ちらつく）。吹いている間は大きく明るい
        if (n < TORCHES) {
          const fl = 0.8 + 0.2 * Math.sin(time * 17 + f.id * 2.3) * Math.sin(time * 7.3 + f.id);
          const big = br ? 1.6 : 1, a = k * fl;
          const o = n * 3;
          billboard(q, o, tipW.x, tipW.y + 0.05 * big, tipW.z, 0.05 * big, 0.08 * big, right, up, CORE[0] * a, CORE[1] * a, CORE[2] * a, 1);
          billboard(q, o + 1, tipW.x, tipW.y + 0.1 * big, tipW.z, 0.11 * big, 0.17 * big, right, up, BODY[0] * a * 0.8, BODY[1] * a * 0.8, BODY[2] * a * 0.8, 1);
          billboard(q, o + 2, tipW.x, tipW.y + 0.06, tipW.z, 0.32 * big, 0.32 * big, right, up, HALO[0] * a * 0.45, HALO[1] * a * 0.45, HALO[2] * a * 0.45, 1);
          n++;
        }
        // 火の粉（1 秒に 4 つほど）
        if (fx && dt > 0 && f.alive && d < 25 && Math.random() < dt * 4) {
          fx.spark(tipW.x, tipW.y + 0.12, tipW.z, (Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.8, (Math.random() - 0.5) * 0.4,
            0.6 + Math.random() * 0.6, 0.015 + Math.random() * 0.015, [1, 0.6, 0.2], { drag: 0.6, flick: true });
        }
        // 吹く炎：1 秒に 90 粒ほど。吹く向きへ、左右 half 度の中に散らす
        if (br && dt > 0) {
          const M = br.M, life = 0.5, speed = M.range / life * 0.95;
          let cnt = dt * 90 + Math.random();
          for (; cnt >= 1; cnt--) {
            const yaw = (br.yaw + (Math.random() - 0.5) * 2 * M.half * 0.8) * DEG, sp = speed * (0.75 + Math.random() * 0.35);
            const dx = -Math.sin(yaw), dz = -Math.cos(yaw);
            puff(tipW.x + dx * 0.15, tipW.y, tipW.z + dz * 0.15, dx * sp, 0.2 + Math.random() * 0.9, dz * sp, life * (0.8 + Math.random() * 0.4), 0.07, 0.45 + M.half * 0.012);
          }
        }
        if (d < bestD) { best = f; bestD = d; bestBreath = !!br; bx.x = tipW.x; bx.y = tipW.y; bx.z = tipW.z; }
      }
      for (let i = n * 3; i < TORCHES * 3; i++) if (i < used * 3) billboard(q, i, 0, -9999, 0, 0, 0, right, up, 0, 0, 0, 0);
      used = n;
      // 吹く炎の粒を進める（だんだん遅く・少し上へ。大きく、色は黄 → 橙 → 暗い赤）
      let alive = 0;
      const base = TORCHES * 3;
      for (let i = 0; i < PUFFS; i++) {
        const p = puffs[i];
        if (p.life <= 0) { billboard(q, base + i, 0, -9999, 0, 0, 0, right, up, 0, 0, 0, 0); continue; }
        p.life -= dt;
        const dr = Math.pow(0.12, dt);
        p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr + 1.6 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const u = 1 - Math.max(0, p.life / p.max);   // 0 → 1
        const s = p.s0 + (p.s1 - p.s0) * Math.sqrt(u);
        // 粒は何十枚も重なる（後ろから見ると吹く向きに重なる）ので、1 枚は暗くして、重なった所だけ黄色く明るくなるようにする
        // （2026-12-14：1 枚 1 倍だと、昼でも白い光の玉になった）
        const a = Math.min(1, u * 8) * (1 - u) * (0.75 + 0.25 * Math.sin(time * 31 + p.seed)) * p.gain;
        const r = 1.0 * (1 - u * 0.4), g = 0.55 - u * 0.47, b = 0.16 - u * 0.15;
        billboard(q, base + i, p.x, p.y, p.z, s, s, right, up, r * a, Math.max(0.05, g) * a, Math.max(0.01, b) * a, 1);
        alive++;
      }
      ent.enabled = n > 0 || alive > 0;
      if (ent.enabled) { q.mesh.setPositions(q.pos); q.mesh.setColors(q.col); q.mesh.update(pc.PRIMITIVE_TRIANGLES); }
      // 本物の光：いちばん近い松明
      if (best) {
        const fl = 0.85 + 0.15 * Math.sin(time * 13.7) * Math.sin(time * 5.1);
        lightE.enabled = true;
        lightE.setPosition(bx.x, bx.y + 0.1, bx.z);
        lightE.light.intensity = (bestBreath ? 2.2 : 0.95) * fl * (best.alive ? 1 : Math.max(0, 1 - (time - (deadAt.get(best) ?? time)) / FADE));
        lightE.light.range = bestBreath ? 9 : 6;
      } else lightE.enabled = false;
    },
    /** 試験用：描いている松明の数・吹く炎の粒の数・光が点いているか */
    get stats() { return { torches: used, puffs: puffs.filter((p) => p.life > 0).length, light: lightE.enabled }; },
  };
}
