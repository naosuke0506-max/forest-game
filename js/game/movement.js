// 戦う人の移動（計算だけ）：入力（前後・左右・向き）を受けて動き、障害物を避け、歩ける範囲の外へ出ない。
// bot はこれを使う。人間のプレイヤーも、いずれこれに寄せる（オンライン化のとき、同じ計算で動かすため）
// しゃがむ・伏せると遅くなり、走れない（game/stance.js）。伏せる・起き上がる途中は動けない
import { stanceSpeed, canRun } from './stance.js';
import { applyWater, swimSpeed, wadeScale } from './swim.js';
import { slopeMove } from './slope.js';
import { fallStep } from './fall.js';
import { FALL, CREATURES, COMBAT } from './data.js';

export const WALK_SPEED = 3.0; // m/s
export const RUN_SPEED = 4.5;   // 歩きの 1.5 倍（利用者の指示 2026-11-16：走る速度が速い。前は 5.2）
export const BODY_RADIUS = 0.35;
/** 動く時の体の太さ（m）。大きいクリーチャー（籠屍。2026-12-07）は CREATURES の radius */
export const radiusOf = (f) => (f.creature && CREATURES[f.creature]?.radius) || BODY_RADIUS;
/** 攻撃が当たる体の太さ（m）。大きいクリーチャー（籠屍）は CREATURES の hitR。ほかは COMBAT.bodyRadius */
export const hitRadius = (f) => (f.creature && CREATURES[f.creature]?.hitR) || COMBAT.bodyRadius;

/**
 * 攻撃の間（2026-12-06。利用者の指示「全キャラ共通：攻撃中、画面スクロールしても体の向きは変わらず、入力した時の体の向きで攻撃をします」）：
 *   体の向きを変えない。英雄の通常攻撃・溜め・技の戻り（recover）・楯の技・クリーチャーの技（claw）。弓を引く・奇跡・操・讀經は前のまま（狙える）。
 *   プレイヤーは player/controller.js の holdYaw（カメラだけが回る）、bot とクリーチャーは moveFighter（向きの入力を使わない）
 */
export const ATTACK_KINDS = new Set(['attack', 'charge', 'charge2', 'recover', 'shield', 'claw', 'leap', 'art']);   // leap：英雄の飛びかかり（2026-12-28 の 2 回目）・art：体を運ぶ・沈む・映す特殊と特式（2026-12-29。game/hero-arts.js）
export const holdsFacing = (f) => !!f.alive && ATTACK_KINDS.has(f.action?.kind);

/**
 * @param {object} f 戦う人（createFighter の記録）
 * @param {{forward: number, strafe: number, run: boolean, yaw: number}} input
 * @param {{obstacles: object, areaRadius: number, groundAt?: Function, heightAt?: Function}} world  heightAt：地面の高さ（坂の速さに使う）
 */
export function moveFighter(f, input, dt, world) {
  if (!holdsFacing(f)) f.yaw = input.yaw;   // 攻撃の間は向きを変えない
  const mag = Math.min(1, Math.hypot(input.forward, input.strafe));
  if (mag > 0) {
    // 防御中・攻撃中は遅い。川の中は遅く、深い所は泳ぐ（game/swim.js）
    // 落ちている間（天坑の縦穴。game/fall.js）は、横へ少しだけ
    const speed = f.falling ? WALK_SPEED * FALL.air
      : f.swimming ? swimSpeed(f) * (f.moveScale ?? 1)
      : (input.run && canRun(f) ? RUN_SPEED : WALK_SPEED) * f.stats.speed * (f.moveScale ?? 1) * stanceSpeed(f) * wadeScale(f.waterDepth);
    const rad = (f.yaw * Math.PI) / 180;
    const fx = -Math.sin(rad), fz = -Math.cos(rad);  // 前（-Z を向きで回したもの）
    const rx = Math.cos(rad), rz = -Math.sin(rad);   // 右
    let k = (speed * dt) / Math.max(1, Math.hypot(input.forward, input.strafe));
    let mx = fx * input.forward + rx * input.strafe, mz = fz * input.forward + rz * input.strafe;
    // 坂（game/slope.js）：上りは遅く、急な下りも遅い。泳いでいる間は関係ない
    // 洞窟の口のまわり（口の後ろは岩山の崖。地面の高さで見ると「上れない坂」に見えてしまう）と洞窟の中では使わない
    if (world.heightAt && !f.swimming && !f.falling && !(world.cave && world.cave.patchAt(f.x, f.z))) {
      const ml = Math.hypot(mx, mz) || 1;
      const sm = slopeMove(world.heightAt, f.x, f.z, f.y, mx / ml, mz / ml);   // 崖では上る分を取り除く（崖に沿って横へ）
      mx = sm.dx * ml; mz = sm.dz * ml; k *= sm.k;
    }
    f.x += mx * k;
    f.z += mz * k;
  }
  world.obstacles.resolve(f, radiusOf(f));
  keepInside(f, world.areaRadius);
  if (world.groundAt) {
    const g = world.groundAt(f.x, f.z, f.y);   // 家の床・階段の高さ
    // 落ちる（天坑の穴へ入った）：床か水面に着くまでは、重さで落ちる（game/fall.js）
    const w = world.water && f.y !== undefined && f.y !== null ? world.water(f.x, f.z) : null;
    const air = fallStep(f, g, dt, w && w.surface < f.y ? w.surface : null);
    if (air !== null) { f.y = air; f.swimming = false; f.waterDepth = 0; f.waterSurface = null; return mag; }
    f.y = g;
  }
  if (world.water) applyWater(f, world.water);               // 川の中を歩く・泳ぐ（泳いでいれば水面に浮く）
  return mag;
}

/** 歩ける範囲（円）の外へ出ない */
export function keepInside(p, radius) {
  const r = Math.hypot(p.x, p.z);
  if (r > radius) { p.x *= radius / r; p.z *= radius / r; }
}
