// 狂信の見た目（2026-12-06。利用者の指示「発狂して、狂信状態では目が発光し、体にもややオーラを纏います」）
//   ・目：両目が赤く光る（芯と、まわりのにじみ）。頭の骨（Head）に付けた印（data.js の CREATURES の look.eyes＝頭の骨から見た位置。m）から、
//     毎フレーム世界の位置を取り、カメラへ向けた板に描く。全部のクリーチャーの目を 1 つの形にまとめる（描画命令 1 つ）
//   ・闇の気：体のまわりから、暗い赤の粒がゆっくり立ちのぼる（少なめ。共通の粒＝render/ult-fx.js の spark）
//   一人称の自分は、目も気も出さない（頭は隠している・目の前をふさぐ）。遠いクリーチャー（AURA_FAR m より）には気を出さない
import * as pc from 'playcanvas';
import { glowTex, addMat, quads, billboard } from './hall-fire.js';
import { CREATURES } from '../game/data.js';

const MAX = 16;           // 目を光らせるクリーチャーの数（これより多い分は描かない）
const EYE_FAR = 45;       // 目を描く遠さ（m）
const AURA_FAR = 30;      // 気を出す遠さ（m）
const CORE = [1.0, 0.32, 0.12], HALO = [0.75, 0.08, 0.03];   // 目の芯・にじみの色
const AURA = [[0.55, 0.06, 0.04], [0.32, 0.03, 0.06]];       // 気の粒の色（暗い赤・赤紫）

/**
 * @param {pc.AppBase} app
 * @param {object} o
 * @param {object[]} o.bodies 英雄とクリーチャー（match.bodies）
 * @param {(f: object) => object|null} o.viewOf 体の見た目（render/character-view.js。mount を使う）
 * @param {pc.Entity} o.camera
 * @param {object} o.fx 共通の粒（render/ult-fx.js の spark）
 * @param {object} o.me この iPad の自分
 * @param {() => boolean} o.firstPerson 自分を一人称で見ているか
 */
export function createZealFx(app, { bodies, viewOf, camera, fx, me, firstPerson }) {
  const device = app.graphicsDevice;
  const q = quads(device, MAX * 4);    // 1 体に 4 枚（両目の芯とにじみ）
  const mi = new pc.MeshInstance(q.mesh, addMat(glowTex(device), [1, 1, 1], 2.0, true));
  mi.cull = false;
  const ent = new pc.Entity('zeal-eyes');
  ent.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
  ent.enabled = false;
  app.root.addChild(ent);
  const marks = new WeakMap();         // 見た目 → 両目の印（頭の骨に付けた空の入れ物）
  const right = new pc.Vec3(), up = new pc.Vec3();
  const cam = new pc.Vec3();
  let time = 0, used = 0;

  /** その見た目の両目の印（無ければ作る。頭の骨が無い・目の位置が無い模型は null） */
  function eyesOf(f, view) {
    let m = marks.get(view);
    if (m !== undefined) return m;
    const at = CREATURES[f.creature]?.look?.eyes;
    m = null;
    if (at && view.mount) {
      const pair = at.map(([x, y, z]) => { const e = new pc.Entity('eye'); e.setLocalPosition(x, y, z); return e; });
      const box = new pc.Entity('eyes');
      pair.forEach((e) => box.addChild(e));
      if (view.mount('Head', box)) m = pair;
    }
    marks.set(view, m);
    return m;
  }

  return {
    update(dt) {
      time += dt;
      right.copy(camera.right); up.copy(camera.up);
      cam.copy(camera.getPosition());
      const fp = firstPerson();
      let n = 0;
      for (const f of bodies) {
        if (!f.creature || !f.alive || f.hidden || !(f.zeal > 0)) continue;
        if (f === me && fp) continue;
        const view = viewOf(f);
        if (!view) continue;
        const d = Math.hypot(f.x - cam.x, f.z - cam.z);
        if (d > EYE_FAR) continue;
        // 狂信が切れる前の 1 秒で、光を弱めて消す
        const k = Math.min(1, f.zeal / 1.0);
        const pulse = 0.85 + 0.15 * Math.sin(time * 9 + f.id * 1.7);
        const eyes = eyesOf(f, view);
        if (eyes && eyes[0].enabled && n < MAX) {
          for (const e of eyes) {
            const p = e.getPosition();
            const a = k * pulse;
            billboard(q, n * 4 + (e === eyes[0] ? 0 : 2), p.x, p.y, p.z, 0.022, 0.022, right, up, CORE[0] * a, CORE[1] * a, CORE[2] * a, 1);
            billboard(q, n * 4 + (e === eyes[0] ? 1 : 3), p.x, p.y, p.z, 0.075, 0.075, right, up, HALO[0] * a * 0.55, HALO[1] * a * 0.55, HALO[2] * a * 0.55, 1);
          }
          n++;
        }
        // 闇の気：体のまわりから、暗い赤の粒が立ちのぼる（1 秒に 9 つほど。少なめ）
        if (fx && dt > 0 && d < AURA_FAR && Math.random() < dt * 9) {
          const sc = CREATURES[f.creature]?.size ?? 1, th = Math.random() * 6.28, r = (0.22 + Math.random() * 0.2) * sc;
          const h = (f.creature === 'thrall' && f.action?.kind !== 'frenzy' && f.action?.kind !== 'claw' ? 0.6 : 1.5) * sc;
          fx.spark(f.x + Math.cos(th) * r, (f.y ?? 0) + (f.lift || 0) + 0.1 + Math.random() * h, f.z + Math.sin(th) * r, 0, 0.5 + Math.random() * 0.6, 0,
            0.9 + Math.random() * 0.5, 0.07 + Math.random() * 0.05, AURA[Math.random() < 0.6 ? 0 : 1], { drag: 0.7 });
        }
      }
      // 使わなかった板は遠くへ
      for (let i = n * 4; i < used * 4; i++) billboard(q, i, 0, -9999, 0, 0, 0, right, up, 0, 0, 0, 0);
      used = n;
      ent.enabled = n > 0;
      if (n) { q.mesh.setPositions(q.pos); q.mesh.setColors(q.col); q.mesh.update(pc.PRIMITIVE_TRIANGLES); }
    },
    /** 試験用：今、目を描いているクリーチャーの数 */
    get lit() { return used; },
  };
}
