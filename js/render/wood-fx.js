// 木の物が壊れる見た目（2026-12-12。game/wood.js）：
//   ・壊れたタンス・ベッドは、村の布・鉄の質感（家具の形はこの 2 つに焼き込んである）の色を決める所で、その家具の箱の中の点を描かない
//     （嵐の大矢の壁の穴 world/arrow-holes.js と同じやり方。数は MAX_BOX まで。それより多いと古い物から元に戻る）
//   ・板の破片と木くず：1 つの描画命令（インスタンシング。村の扉の木の質感 gate）。飛び散って床・地面に落ち、板はその試合の間そのまま残る
//     （MAX_PIECES まで。多すぎたら古い物から使い回す）。木くずは少しして沈んで消える
//   扉は world/doors.js の smash、タンスの扉・ベッドの掛け布は render/furniture-motion.js の smash、木は world/trees.js の fell が受け持つ
//   ・地下壕の入口の鉄の戸（2026-12-22。world/bunker.js の gate・iron）：戸の鉄を hideBox で描かず、戸板 2 枚が中へ倒れ、鉄の破片が散る。
//     鉄の破片は、壊れた物の箱で描かなくする処理の無い、別の鉄の質感（初めて鉄が壊れた時に作る＝描画命令が 1 つ増えるのはそれから）
import * as pc from 'playcanvas';
import { createMesh } from '../core/mesh-utils.js';
import { builder, box } from '../world/build-kit.js';

const MAX_BOX = 24;
const MAX_PIECES = 160;
const G = 9.8;

// 布・鉄の質感の色を決める所（エンジンの diffusePS）に、壊れた家具の箱の中の点を描かない処理を足す
const BREAK_PS = /* glsl */ `
uniform vec3 material_diffuse;
uniform vec4 uBreakA[${MAX_BOX}];
uniform vec4 uBreakB[${MAX_BOX}];
uniform float uBreakN;
void breakClip() {
	for (int i = 0; i < ${MAX_BOX}; i++) {
		if (float(i) >= uBreakN) break;
		vec4 a = uBreakA[i];
		vec4 b = uBreakB[i];
		vec3 d = vPositionW - a.xyz;
		float u = d.x * a.w - d.z * b.w;
		float v = d.x * b.w + d.z * a.w;
		if (abs(u) < b.x && abs(v) < b.z && abs(d.y) < b.y) discard;
	}
}
void getAlbedo() {
	breakClip();
	dAlbedo = material_diffuse.rgb;
	#ifdef STD_DIFFUSE_TEXTURE
		dAlbedo *= {STD_DIFFUSE_TEXTURE_DECODE}(texture2DBias({STD_DIFFUSE_TEXTURE_NAME}, {STD_DIFFUSE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSE_TEXTURE_CHANNEL};
	#endif
	#ifdef STD_DIFFUSE_VERTEX
		dAlbedo *= saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL});
	#endif
}
`;

/** 村の質感に、壊れた家具を描かない処理を付ける（村ができた時に 1 度。壊れた物が無い間は何もしない） */
export function applyBreakClip(material) {
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('diffusePS', BREAK_PS);
  material.setParameter('uBreakN', 0);
  material.setParameter('uBreakA[0]', new Float32Array(MAX_BOX * 4));
  material.setParameter('uBreakB[0]', new Float32Array(MAX_BOX * 4));
  material.update();
}

/**
 * @param {pc.Application} app
 * @param {object} o
 * @param {Record<string, pc.StandardMaterial>} [o.materials] 村の質感（cloth・steel に描かない処理を付けておく。gate は破片の質感）
 * @param {(x: number, z: number, y?: number) => number} o.groundAt 床・地面の高さ
 */
export function createWoodFx(app, { materials = null, groundAt }) {
  const device = app.graphicsDevice;
  // ---- 壊れた家具の箱 ----
  const A = new Float32Array(MAX_BOX * 4), B = new Float32Array(MAX_BOX * 4);
  let nBox = 0;
  const clipMats = materials ? ['cloth', 'steel'].map((k) => materials[k]).filter(Boolean) : [];
  function hideBox(b) {
    const k = nBox % MAX_BOX, a = (b.yaw * Math.PI) / 180;
    const y0 = b.y + 0.025, h = b.h + 0.03;   // 床（と敷物）は残す
    A.set([b.x, y0 + h / 2, b.z, Math.cos(a)], k * 4);
    B.set([b.w / 2, h / 2, b.d / 2, Math.sin(a)], k * 4);
    nBox++;
    for (const m of clipMats) {
      m.setParameter('uBreakN', Math.min(nBox, MAX_BOX));
      m.setParameter('uBreakA[0]', A);
      m.setParameter('uBreakB[0]', B);
    }
  }

  // ---- 破片（板と木くず・鉄の破片） ----
  const makeSet = (material, name) => {
    const Bk = builder();
    box(Bk, 'gate', 0, -0.5, 0, 1, 1, 1, 0, { shade: 0.9, bottom: true });
    const mesh = createMesh(device, Bk.parts.gate);
    const data = new Float32Array(MAX_PIECES * 16);
    const vb = new pc.VertexBuffer(device, pc.VertexFormat.getDefaultInstancingFormat(device), MAX_PIECES, { data, usage: pc.BUFFER_DYNAMIC });
    const mi = new pc.MeshInstance(mesh, material);
    mi.setInstancing(vb);
    mi.instancingCount = 0;
    mi.cull = false;   // 位置は毎回変わるので、画面外の判定はしない
    const e = new pc.Entity(name);
    e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: true });
    app.root.addChild(e);
    return { mi, vb, data };
  };
  const mat = materials?.gate || null;
  const sets = { wood: mat ? makeSet(mat, 'wood-debris') : null, metal: null };
  /** 鉄の破片の入れ物（初めて要る時に作る。暗い緑がかった鉄。村の鉄の質感は壊れた物の箱の中を描かないので、使わない） */
  const metalSet = () => {
    if (!sets.metal && mat) {
      const m = new pc.StandardMaterial();
      m.diffuse = new pc.Color(0.2, 0.23, 0.17);
      m.useMetalness = true; m.metalness = 0.55; m.gloss = 0.32;
      m.update();
      sets.metal = makeSet(m, 'metal-debris');
    }
    return sets.metal;
  };
  const pieces = [];   // { x, y, z, vx, vy, vz, sx, sy, sz, q（向き）, ax, spin, floor, rest, life, chip, metal }
  let next = 0, dirty = false;
  const q = new pc.Quat(), dq = new pc.Quat(), pos = new pc.Vec3(), scl = new pc.Vec3(), m4 = new pc.Mat4(), axis = new pc.Vec3();
  const rand = (a, b) => a + Math.random() * (b - a);

  function spawn(p) {
    if (!(p.metal ? metalSet() : sets.wood)) return;
    if (pieces.length < MAX_PIECES) pieces.push(p);
    else { pieces[next] = p; next = (next + 1) % MAX_PIECES; }
    dirty = true;
  }
  /**
   * 飛び散らせる：中心 (x, y, z)・広がり（横 w・高さ h）・飛ぶ向き (dx, dz)・板 planks 枚・木くず chips 個・板の長さ len
   */
  function scatter({ x, y, z, w = 0.6, h = 1.2, dx = 0, dz = 1, planks = 6, chips = 10, len = [0.5, 1.1], floor = null, room = null, metal = false }) {
    const fl = floor ?? groundAt(x, z, y + 0.5);
    for (let i = 0; i < planks + chips; i++) {
      const chip = i >= planks;
      const sp = chip ? rand(2.5, 5.5) : rand(1.4, 3.6);
      const a = Math.atan2(dx, dz) + rand(-1.1, 1.1);
      const L = chip ? rand(0.05, 0.14) : rand(len[0], len[1]);
      const p = {
        x: x + rand(-w / 2, w / 2), y: y + rand(0.15, h), z: z + rand(-w / 2, w / 2),
        vx: Math.sin(a) * sp, vy: rand(1.2, chip ? 4.5 : 3.2), vz: Math.cos(a) * sp,
        sx: chip ? L * 0.5 : rand(0.08, 0.16), sy: chip ? L * 0.35 : rand(0.025, 0.04), sz: L,
        q: new pc.Quat().setFromEulerAngles(rand(0, 360), rand(0, 360), rand(0, 360)),
        ax: new pc.Vec3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), spin: rand(180, chip ? 900 : 520),
        floor: fl, rest: false, life: chip ? rand(5, 8) : 90, chip, bounced: false, room, metal,
      };
      if (room) keepIn(p);
      spawn(p);
    }
  }

  /**
   * 部屋の中に留める（タンス・ベッドの破片が壁を抜けて家の外へ落ちないように）。
   * 部屋（game/hiding.js の inRoom と同じ形：中心 x・z・向き yaw・横の半分 hw・奥行き z0〜z1）の外へ出たら、壁で跳ね返す
   */
  function keepIn(p) {
    const r = p.room, a = (r.yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const ox = p.x - r.x, oz = p.z - r.z;
    let lx = ox * c - oz * s, lz = ox * s + oz * c;
    let vx = p.vx * c - p.vz * s, vz = p.vx * s + p.vz * c;
    const m = Math.max(p.sx, p.sz) / 2 + 0.05, hit = { v: false };
    const clamp = (v, lo, hi, vel) => {
      if (v < lo) { hit.v = true; return [lo, Math.abs(vel) * 0.35]; }
      if (v > hi) { hit.v = true; return [hi, -Math.abs(vel) * 0.35]; }
      return [v, vel];
    };
    [lx, vx] = clamp(lx, -r.hw + m, r.hw - m, vx);
    [lz, vz] = clamp(lz, r.z0 + m, r.z1 - m, vz);
    if (!hit.v) return;
    p.x = r.x + lx * c + lz * s; p.z = r.z - lx * s + lz * c;
    p.vx = vx * c + vz * s; p.vz = -vx * s + vz * c;
  }

  function write() {
    for (const kind of ['wood', 'metal']) {
      const set = sets[kind];
      if (!set) continue;
      const metal = kind === 'metal';
      let n = 0;
      for (const p of pieces) {
        if (!!p.metal !== metal) continue;
        pos.set(p.x, p.y, p.z);
        const k = p.life < 1 ? Math.max(0, p.life) : 1;   // 消える前に縮む
        scl.set(p.sx * k, p.sy * k, p.sz * k);
        m4.setTRS(pos, p.q, scl);
        set.data.set(m4.data, (n++) * 16);
      }
      set.mi.instancingCount = n;
      if (n) set.vb.setData(set.data);
    }
  }
  /**
   * 地下壕の鉄の戸が壊れた（2026-12-22）：戸板 2 枚が中へ倒れ（床に寝たまま残る）、鉄の破片が散る。
   *   g：world/bunker.js の gate（cx・cz・y・w・yaw）。dx・dz：打った向き（外から中へ）
   */
  function ironBurst(g, dx, dz) {
    const a = (g.yaw * Math.PI) / 180, tx = Math.cos(a), tz = -Math.sin(a);   // 戸の幅の向き（世界）
    // 倒れる向き：幅の向きを軸に回すと、上は (-tz, tx) の向きへ傾く。打った向きに合わせる
    const sign = -tz * dx + tx * dz >= 0 ? 1 : -1;
    const qa = new pc.Quat().setFromAxisAngle(pc.Vec3.UP, g.yaw), qb = new pc.Quat().setFromAxisAngle(pc.Vec3.RIGHT, -90);
    const lw = g.w / 2, L = 3.2;
    for (const side of [-1, 1]) {
      const c = side * lw / 2;
      spawn({
        x: g.cx + tx * c, y: g.y + 1.65, z: g.cz + tz * c,
        vx: dx * rand(1.2, 2.0) + tx * side * 0.4, vy: rand(0.6, 1.2), vz: dz * rand(1.2, 2.0) + tz * side * 0.4,
        sx: lw * 0.98, sy: 0.22, sz: L,
        q: new pc.Quat().mul2(qa, qb),
        ax: new pc.Vec3(tx, 0, tz), spin: sign * rand(150, 190),
        floor: g.y, rest: false, life: 1e6, chip: false, bounced: false, room: null, metal: true,
      });
    }
    scatter({ x: g.cx, y: g.y, z: g.cz, w: g.w * 0.8, h: 2.8, dx, dz, planks: 8, chips: 16, len: [0.3, 0.8], floor: g.y, metal: true });
  }

  return {
    applyClip: (m) => applyBreakClip(m),
    /**
     * 壊れた：kind 'door' | 'spot' | 'tree'。item：game/wood.js の記録（x・z・y・hw・hd・yaw・r・ref）。e：出来事（dx・dz＝打った向き）
     */
    burst(item, e = {}) {
      const dx = e.dx ?? 0, dz = e.dz ?? 1;
      if (item.kind === 'spot') {
        if (item.ref.box) hideBox(item.ref.box);
        const b = item.ref.box || { h: 1 };
        const bed = item.type === 'bed';
        scatter({ x: item.x, y: item.y, z: item.z, w: Math.min(1, item.hw * 2), h: bed ? 0.5 : b.h * 0.8, dx, dz, planks: bed ? 7 : 9, chips: 12, len: bed ? [0.5, 1.0] : [0.6, 1.3], floor: item.y, room: item.room });
      } else if (item.kind === 'door' && item.ref.iron) {
        if (item.ref.box) hideBox(item.ref.box);
        ironBurst(item.ref, dx, dz);
      } else if (item.kind === 'door') {
        scatter({ x: item.x, y: item.y, z: item.z, w: item.hw * 1.6, h: 1.8, dx, dz, planks: 7, chips: 12, len: [0.6, 1.4] });
      } else {
        scatter({ x: item.x - dx * item.r, y: item.y + 0.5, z: item.z - dz * item.r, w: 0.3, h: 0.6, dx: -dx, dz: -dz, planks: 0, chips: 16 });
      }
    },
    /** 削れた（壊れていない）：打った所に木くずを少し */
    chip(item, e = {}) {
      const dx = e.dx ?? 0, dz = e.dz ?? 1;
      const r = item.r ?? Math.min(item.hw ?? 0.3, item.hd ?? 0.3);
      const metal = !!item.ref?.iron;   // 鉄の戸：鉄の欠片が少し（2026-12-22）
      scatter({ x: item.x - dx * r, y: item.y + (item.kind === 'tree' ? 0.7 : metal ? 1.0 : 0.4), z: item.z - dz * r, w: 0.2, h: 0.5, dx: -dx, dz: -dz, planks: 0, chips: e.saw ? 3 : 5, floor: item.kind === 'tree' ? null : item.y, room: item.room, metal });
    },
    update(dt) {
      if (!pieces.length) return;
      let moved = dirty;
      for (let i = pieces.length - 1; i >= 0; i--) {
        const p = pieces[i];
        p.life -= dt;
        if (p.life <= 0) { pieces.splice(i, 1); if (next > i) next--; moved = true; continue; }
        if (p.chip && p.life < 1) { p.y -= dt * 0.05; moved = true; }
        if (p.rest) continue;
        moved = true;
        p.vy -= G * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.room) keepIn(p);
        dq.setFromAxisAngle(p.ax, p.spin * dt);
        p.q.mul2(dq, p.q);
        const fl = p.room ? p.floor : groundAt(p.x, p.z, p.y + 0.4);
        if (Number.isFinite(fl) && fl > p.floor - 1.5) p.floor = fl;   // 段差を落ちる（家の外の地面など）。上の段へは上がらない
        if (p.y - p.sy / 2 <= p.floor) {
          if (!p.bounced && p.vy < -2.2) {   // 一度だけ跳ねる
            p.bounced = true;
            p.vy *= -0.3; p.vx *= 0.45; p.vz *= 0.45; p.spin *= 0.4;
            p.y = p.floor + p.sy / 2;
          } else {
            // 寝かせる：平らに（向きは横だけ残す）
            p.rest = true;
            const yaw = Math.atan2(2 * (p.q.w * p.q.y + p.q.x * p.q.z), 1 - 2 * (p.q.y * p.q.y + p.q.x * p.q.x)) * (180 / Math.PI);
            p.q.setFromEulerAngles(0, yaw, 0);
            p.y = p.floor + p.sy / 2;
          }
        }
      }
      if (moved) { write(); dirty = false; }
    },
    get count() { return pieces.length; },
  };
}
