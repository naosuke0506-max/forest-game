// 叢鬼のツル（2026-12-06。利用者の指示「振り払った右腕の側面から、草が伸びて敵をツルで叩きます」「ツルを伸ばして叩きつけます」）
//   ・連擊 2 段目・強擊（data.js の CREATURES.thicket.moves の vine＝[伸び始め, 戻り終わり] 秒）の間、右手からツルが伸びて、腕と一緒に振られる。
//     向きは肘 → 手の向きと、体の前を混ぜた向き。地面より下へは行かない（叩きつけたツルは地面に這う）。先ほど細い
//   ・抱擁で刺すたび（combat の hugPrick）、刺された人から緑の棘の粒が散る（共通の粒＝render/ult-fx.js の spark）
//   全部のツルを 1 つの形にまとめる（描画命令 1 つ。1 本 80 三角形）
import * as pc from 'playcanvas';
import { CREATURES } from '../game/data.js';

const MAX = 6;            // 同時に描くツルの数
const SEG = 10, SIDES = 4;
const FAR = 40;           // 描く遠さ（m）
const R0 = 0.07, R1 = 0.024;   // 根元と先の太さ（m。2026-12-06：細いと草に紛れて見えなかったので太く）
const GREEN = [0.24, 0.42, 0.10];   // 草より少し明るい黄緑（暗い緑は草むらに溶けた）

/**
 * @param {pc.AppBase} app
 * @param {object} o
 * @param {object} o.combat 試合の戦い（on で hugPrick を聞く）
 * @param {object[]} o.bodies 英雄とクリーチャー（match.bodies）
 * @param {(f: object) => object|null} o.viewOf 体の見た目（mount を使う）
 * @param {pc.Entity} o.camera
 * @param {(x: number, z: number) => number} o.groundAt 地面の高さ
 * @param {object} [o.fx] 共通の粒（render/ult-fx.js の spark）
 */
export function createVineFx(app, { combat, bodies, viewOf, camera, groundAt, fx = null }) {
  const device = app.graphicsDevice;
  const per = (SEG + 1) * SIDES, nv = MAX * per;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = [];
  for (let v = 0; v < MAX; v++) for (let i = 0; i < SEG; i++) for (let k = 0; k < SIDES; k++) {
    const a = v * per + i * SIDES + k, b = v * per + i * SIDES + ((k + 1) % SIDES);
    idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
  }
  const mesh = new pc.Mesh(device);
  mesh.setPositions(pos); mesh.setNormals(nor); mesh.setIndices(idx);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(...GREEN);
  mat.gloss = 0.25; mat.metalness = 0; mat.useMetalness = true;
  mat.update();
  const mi = new pc.MeshInstance(mesh, mat);
  mi.cull = false;
  const ent = new pc.Entity('vines');
  ent.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: true });
  ent.enabled = false;
  app.root.addChild(ent);

  const marks = new WeakMap();   // 見た目 → { hand, elbow }（右手・右の前腕に付けた空の入れ物）
  const pts = Array.from({ length: SEG + 1 }, () => new pc.Vec3());
  const H = new pc.Vec3(), E = new pc.Vec3(), D = new pc.Vec3(), S = new pc.Vec3(), T = new pc.Vec3(), N1 = new pc.Vec3(), N2 = new pc.Vec3();
  let used = 0;

  function marksOf(view) {
    let m = marks.get(view);
    if (m !== undefined) return m;
    m = null;
    if (view.mount) {
      const hand = new pc.Entity('vine-hand'), elbow = new pc.Entity('vine-elbow');
      if (view.mount('R_Hand', hand) && view.mount('R_Forearm', elbow)) m = { hand, elbow };
    }
    marks.set(view, m);
    return m;
  }

  /** v 本目のツルの形を pts から作る */
  function tube(v) {
    for (let i = 0; i <= SEG; i++) {
      const p = pts[i], q = pts[Math.min(SEG, i + 1)], o = pts[Math.max(0, i - 1)];
      T.sub2(q, o).normalize();
      N1.cross(T, pc.Vec3.UP);
      if (N1.lengthSq() < 1e-6) N1.set(1, 0, 0);
      N1.normalize(); N2.cross(N1, T).normalize();
      const r = R0 + (R1 - R0) * (i / SEG);
      for (let k = 0; k < SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), o3 = (v * per + i * SIDES + k) * 3;
        const nx = N1.x * c + N2.x * s, ny = N1.y * c + N2.y * s, nz = N1.z * c + N2.z * s;
        pos[o3] = p.x + nx * r; pos[o3 + 1] = p.y + ny * r; pos[o3 + 2] = p.z + nz * r;
        nor[o3] = nx; nor[o3 + 1] = ny; nor[o3 + 2] = nz;
      }
    }
  }

  // 抱擁で刺すたび：刺された人の胸のあたりから、緑の棘の粒が散る
  combat.on?.('hugPrick', ({ target }) => {
    if (!fx || !target) return;
    const y = (target.y ?? groundAt(target.x, target.z)) + 1.1;
    for (let i = 0; i < 7; i++) {
      const th = Math.random() * 6.28, sp = 1.2 + Math.random() * 1.6;
      fx.spark(target.x, y + (Math.random() - 0.5) * 0.6, target.z, Math.cos(th) * sp, 0.4 + Math.random() * 1.2, Math.sin(th) * sp,
        0.35 + Math.random() * 0.25, 0.03 + Math.random() * 0.03, Math.random() < 0.5 ? [0.35, 0.55, 0.12] : [0.55, 0.08, 0.05], { grav: 6, drag: 0.6 });
    }
  });

  return {
    update() {
      const cam = camera.getPosition();
      let n = 0;
      for (const f of bodies) {
        if (n >= MAX) break;
        const a = f.action;
        if (!f.alive || !f.creature || a?.kind !== 'claw' || !a.move?.vine) continue;
        const [v0, v1] = a.move.vine;
        if (a.t < v0 || a.t > v1) continue;
        if (Math.hypot(f.x - cam.x, f.z - cam.z) > FAR) continue;
        const view = viewOf(f), m = view && marksOf(view);
        if (!m) continue;
        H.copy(m.hand.getPosition()); E.copy(m.elbow.getPosition());
        // 伸びる長さ：始めの 4 割で伸び、終わりの 2 割 5 分で戻る
        const u = (a.t - v0) / (v1 - v0), grow = Math.min(1, u / 0.4) * Math.min(1, (1 - u) / 0.25);
        const len = Math.max(0, (a.move.reach - 0.5) * (CREATURES[f.creature]?.size ?? 1)) * grow;
        const rad = (f.yaw * Math.PI) / 180;
        D.sub2(H, E).normalize().mulScalar(0.55).add(S.set(-Math.sin(rad) * 0.45, 0, -Math.cos(rad) * 0.45)).normalize();
        S.set(Math.cos(rad), 0, -Math.sin(rad));   // 体の右
        for (let i = 0; i <= SEG; i++) {
          const s = i / SEG, p = pts[i];
          // しなり：伸びる途中は先が遅れて横へ曲がり、少し垂れる
          const lag = Math.sin(s * Math.PI) * 0.35 * (1 - grow) * len, sag = s * s * 0.25 * len / 4;
          p.copy(D).mulScalar(len * s).add(H);
          p.x += S.x * lag; p.z += S.z * lag; p.y -= sag;
          const g = groundAt(p.x, p.z) + 0.04;
          if (p.y < g) p.y = g;   // 地面に当たったら這う
        }
        tube(n++);
      }
      // 使わなかった分は 1 点に潰す
      for (let v = n; v < used; v++) pos.fill(0, v * per * 3, (v + 1) * per * 3);
      ent.enabled = n > 0;
      if (n || used) { mesh.setPositions(pos); mesh.setNormals(nor); mesh.update(pc.PRIMITIVE_TRIANGLES); }
      used = n;
    },
    /** 試験用：今描いているツルの数 */
    get drawn() { return used; },
  };
}
