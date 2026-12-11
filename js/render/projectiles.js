// 飛んでいる矢の見た目：計算（game/combat.js の projectiles）に合わせて、矢の模型を置く
import * as pc from 'playcanvas';
import { createArrowModel, createWeaponModel } from './weapons.js';

export function createProjectileViews(app, combat) {
  const views = new Map(); // projectile → entity
  const pool = [];
  const dir = new pc.Vec3();
  // 貫く矢（前は鷹目。2 回目で弓兵の必殺技）：後ろに金色の光の筋を引く（その矢が飛んでいる間だけ。描画命令 1 つ）
  let streakMat = null;
  function streakOf(e) {
    if (e._streak) return e._streak;
    if (!streakMat) {
      streakMat = new pc.StandardMaterial();
      streakMat.diffuse = new pc.Color(0, 0, 0);
      streakMat.emissive = new pc.Color(1, 0.72, 0.3);
      streakMat.useLighting = false;
      streakMat.blendType = pc.BLEND_ADDITIVE;
      streakMat.opacity = 0.75;
      streakMat.depthWrite = false;
      streakMat.update();
    }
    const st = new pc.Entity('pierce-streak');
    st.addComponent('render', { type: 'box', material: streakMat, castShadows: false, receiveShadows: false });
    st.setLocalScale(0.035, 0.035, 2.4);
    st.setLocalPosition(0, 0, 1.2);   // 矢の模型は -Z が前なので、光の筋は +Z（後ろ）へ
    e.addChild(st);
    e._streak = st;
    return st;
  }

  // 斧屍の投げた手斧（2026-12-11。game/combat.js の throwAxe）：手斧の模型が回りながら飛び、刺さる・落ちる。
  //   模型は柄の付け根が原点・頭が -Z（手に持つ時と同じ）。回る芯は柄の真ん中より頭の側（SPIN_AT m）
  const axePool = [];
  const SPIN = 1100, SPIN_AT = 0.16;   // 回る速さ（度/秒）
  function axeView() {
    const e = axePool.pop() || (() => {
      const root = new pc.Entity('thrown-axe');
      const m = createWeaponModel('hand_axe');
      m.setLocalPosition(0, 0, SPIN_AT);
      root.addChild(m);
      return root;
    })();
    if (!e.parent) app.root.addChild(e);
    e.enabled = true;
    return e;
  }
  function placeAxe(p, e) {
    e.setPosition(p.x, p.y, p.z);
    const yaw = (Math.atan2(-(p.vx || 0), -(p.vz || 1)) * 180) / Math.PI;
    if (p.dropped) { e.setEulerAngles(0, yaw, 0); e.rotateLocal(0, 0, 90); return; }   // 足もとへ落ちた：地面に寝かせる
    if (p.stuck) return;   // 地面・木・壁に刺さった：刺さった時の向きのまま
    e.setEulerAngles(0, yaw, 0);
    e.rotateLocal(-((4 - (p.life ?? 4)) * SPIN) % 360, 0, 0);   // 前へ回る（頭が上 → 前 → 下）
  }

  return {
    update() {
      const live = new Set(combat.projectiles);
      for (const [p, e] of views) {
        if (!live.has(p)) { e.enabled = false; (e._axe ? axePool : pool).push(e); views.delete(p); }
      }
      for (const p of combat.projectiles) {
        if (p.storm) continue;   // 嵐の大矢（颶風一矢）は render/ult-hero-fx.js が描く
        if (p.kind === 'axe') {
          let e = views.get(p);
          if (!e) { e = axeView(); e._axe = true; views.set(p, e); }
          placeAxe(p, e);
          continue;
        }
        let e = views.get(p);
        if (!e) {
          e = pool.pop() || createArrowModel();
          if (!e.parent) app.root.addChild(e);
          e.enabled = true;
          views.set(p, e);
          if (p.pierce) streakOf(e).enabled = true;
          else if (e._streak) e._streak.enabled = false;
        }
        if (e._streak?.enabled && p.stuck) e._streak.enabled = false;
        e.setPosition(p.x, p.y, p.z);
        if (!p.stuck) {
          // 飛ぶ向きへ矢を向ける（矢の模型は -Z が前）
          dir.set(p.x + p.vx, p.y + p.vy, p.z + p.vz);
          e.lookAt(dir);
        }
      }
    },
  };
}
