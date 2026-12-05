// 血の跡（2026-12-05。利用者の指示「出血は 100% に達すると、一定量の最大 HP 割合ダメージを与える。その後、痕跡として血が地面につく」）：
// 出血の知らせ（game/combat.js の 'bleed'）が来たら、その人の足もとに血だまりを残す。地面の起伏に沿わせる（5×5 の点の網を地面の高さに置く）。
// 全部の跡を 1 つの形にまとめて 1 回で描く（iPad の重さ。描画命令 1 つ・三角形は最大 12 × 32。跡が無い間は描かない）。古い跡から入れ替え、LIFE 秒でゆっくり消える
import * as pc from 'playcanvas';
import { canvasTexture } from './hall-fire.js';

const SLOTS = 12;   // 一度に残る跡の数
const G = 5;        // 1 つの跡の網の点（G × G）
const LIFE = 90;    // 残る秒（最後の FADE 秒で薄くなる）
const FADE = 8;

/** 血だまりの絵：色つき（中は黒ずんだ赤、縁は少し明るい赤）。形は大きさの違う丸を片寄せて重ねた不揃いな形と、一方へ飛び散った粒 */
const bloodTex = (device) => canvasTexture(device, 128, (g, S) => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.clearRect(0, 0, S, S);
  const blob = (x, y, r, a, dark = 0) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const c0 = `${46 - dark * 14},${2},${4}`, c1 = `${62 - dark * 14},${4},${6}`, c2 = '92,12,10';
    gr.addColorStop(0, `rgba(${c0},${a})`); gr.addColorStop(0.72, `rgba(${c1},${a * 0.96})`); gr.addColorStop(0.9, `rgba(${c2},${a * 0.7})`); gr.addColorStop(1, `rgba(${c2},0)`);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  };
  // 真ん中のたまり：大きさの違う丸を、少し片寄せて重ねる（まん丸にしない）
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * S * 0.2;
    blob(S / 2 + Math.cos(a) * d, S / 2 + 4 + Math.sin(a) * d * 0.7, S * (0.06 + rnd() * 0.13), 0.97, rnd());
  }
  // 飛び散った粒（一方へ寄せる：倒れた向き）。大きめの粒と、細かい粒
  for (let i = 0; i < 22; i++) {
    const a = -Math.PI / 2 + (rnd() - 0.5) * 2.0, d = S * (0.24 + rnd() * 0.22);
    blob(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, S * (0.014 + rnd() * (i < 8 ? 0.04 : 0.018)), 0.95, 0.5);
  }
});

/**
 * @param {pc.AppBase} app
 * @param {{ combat: object, groundAt: (x: number, z: number, y?: number) => number }} o
 *   groundAt：その所の床・地面の高さ（家の中の床も。y は今いる高さの手がかり）
 */
export function createBloodMarks(app, { combat, groundAt }) {
  const device = app.graphicsDevice;
  const nV = SLOTS * G * G;
  const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), uv = new Float32Array(nV * 2), col = new Float32Array(nV * 4);
  const idx = [];
  for (let s = 0; s < SLOTS; s++) {
    const b = s * G * G;
    for (let j = 0; j < G - 1; j++) for (let i = 0; i < G - 1; i++) {
      const a = b + j * G + i;
      idx.push(a, a + G, a + 1, a + 1, a + G, a + G + 1);
    }
  }
  for (let v = 0; v < nV; v++) nor[v * 3 + 1] = 1;
  const mesh = new pc.Mesh(device);
  mesh.setPositions(pos); mesh.setNormals(nor); mesh.setUvs(0, uv); mesh.setColors(col); mesh.setIndices(idx);
  mesh.update();
  const tex = bloodTex(device);
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(1, 1, 1); mat.diffuseMap = tex;
  mat.opacityMap = tex; mat.opacityMapChannel = 'a'; mat.opacityVertexColor = true; mat.opacityVertexColorChannel = 'a';
  mat.useMetalness = true; mat.metalness = 0; mat.gloss = 0.5;   // 濡れて少し光る（光りすぎると桃色に見える）
  mat.blendType = pc.BLEND_NORMAL; mat.depthWrite = false;
  mat.update();
  const mi = new pc.MeshInstance(mesh, mat);
  mi.setCustomAabb(new pc.BoundingBox(new pc.Vec3(0, 0, 0), new pc.Vec3(2000, 600, 2000)));   // 跡は森のどこにでも残る（形の箱で外されないように）
  const e = new pc.Entity('blood-marks');
  e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: true });
  app.root.addChild(e);
  e.enabled = false;   // 跡が 1 つも無い間は描かない（描画命令を使わない）

  const marks = Array.from({ length: SLOTS }, () => ({ t: -1, a: 0 }));
  let next = 0, dirty = false, fadeT = 0;

  /** x, z を真ん中に、r m の跡を置く（yaw：飛び散った粒の向き） */
  function place(x, y, z, yaw, r) {
    const s = next;
    next = (next + 1) % SLOTS;
    marks[s].t = 0; marks[s].a = 1;
    e.enabled = true;
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const v = s * G * G + j * G + i;
      const u = i / (G - 1), w = j / (G - 1);
      const lx = (u - 0.5) * 2 * r, lz = (w - 0.5) * 2 * r;
      const px = x + lx * c + lz * sn, pz = z - lx * sn + lz * c;
      const py = groundAt(px, pz, y);
      // 地面の高さが大きく違う所（段・壁の向こう）は真ん中の高さに（宙に浮いたり、床に潜ったりしないように）
      pos[v * 3] = px; pos[v * 3 + 1] = (Math.abs(py - y) < 0.6 ? py : y) + 0.025; pos[v * 3 + 2] = pz;
      uv[v * 2] = u; uv[v * 2 + 1] = w;
    }
    dirty = true;
  }
  function writeAlpha() {
    for (let s = 0; s < SLOTS; s++) {
      const a = marks[s].t < 0 ? 0 : marks[s].a;
      for (let k = 0; k < G * G; k++) { const v = (s * G * G + k) * 4; col[v] = 1; col[v + 1] = 1; col[v + 2] = 1; col[v + 3] = a; }
    }
  }

  combat.on('bleed', ({ fighter, x, z, y, yaw }) => {
    const fx = x ?? fighter.x, fz = z ?? fighter.z, fy = y ?? fighter.y ?? groundAt(fx, fz);
    const ground = groundAt(fx, fz, fy);
    const yy = Math.abs(ground - fy) < 1.2 ? ground : fy;
    place(fx, yy, fz, ((yaw ?? fighter.yaw ?? 0) * Math.PI) / 180, 0.72 + Math.random() * 0.2);
  });

  return {
    update(dt) {
      // 薄くする計算は 1 秒に 4 回（跡が無ければ何もしない）
      let any = false;
      for (const m of marks) if (m.t >= 0) { m.t += dt; any = true; }
      if (!any && !dirty) return;
      if ((fadeT -= dt) > 0 && !dirty) return;
      fadeT = 0.25;
      for (const m of marks) {
        if (m.t < 0) continue;
        if (m.t > LIFE) { m.t = -1; m.a = 0; dirty = true; continue; }
        const a = m.t > LIFE - FADE ? (LIFE - m.t) / FADE : 1;
        if (Math.abs(a - m.a) > 0.02) { m.a = a; dirty = true; }
      }
      if (!dirty) return;
      dirty = false;
      e.enabled = marks.some((m) => m.t >= 0);
      if (!e.enabled) return;
      writeAlpha();
      mesh.setPositions(pos); mesh.setUvs(0, uv); mesh.setColors(col);
      mesh.update(pc.PRIMITIVE_TRIANGLES, false);
    },
    /** 確かめ用：今残っている跡の数 */
    get count() { return marks.filter((m) => m.t >= 0).length; },
    destroy() { e.destroy(); mesh.destroy(); tex.destroy(); },
  };
}
