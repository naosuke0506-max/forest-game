// 木の物を壊す（2026-12-12。計算だけ。PlayCanvas に依存しない）。
//   利用者の指示：叩斬「木で作られたもの、ドアやタンス、ベット、木の盾とか、木そのものとか。それらに特効を持つ攻撃で、一撃で破壊します」・
//   「ドア、タンス、ベットは壊せるクリーチャーにしか壊せません。木は英雄でも頑張れば壊せます」（利用者が選んだ「大きい魔物も」）。
//   ・壊れる物：家の扉（world/doors.js）・タンスとベッド（world/furniture.js の隠れ場所）・木（world/trees.js の fellable。若木と茂みは除く）
//   ・扉・タンス・ベッドは、技の breaks（data.js の CREATURES の moves）か、回っているチェーンソーの一削り（傷 × WOOD.saw）でだけ削れる。
//     木は近接の一撃の傷でも削れる（英雄の武器の強さ）
//   ・当たり：振った人の前（技の間合い reach・角度 arc）。タンス・ベッドは同じ部屋の中から（家の外から壁越しには壊せない）。同じ階だけ
//   ・壊れたら記録に broken を付け、当たり判定・視線をさえぎる物を外す（mark。親でも子でも同じに呼ぶ）。見た目は render/wood-fx.js と、
//     hooks（扉・家具・木の見た目の部品）が受け持つ
import { WOOD } from './data.js';
import { inRoom } from './hiding.js';

const DEG = Math.PI / 180;
const CELL = 4;   // 探す升目（m）

/** 振った人の向き（yaw 度。前は -Z を回した向き）から見た、(dx, dz) の向きの角度（度。0〜180） */
function angleTo(yaw, dx, dz) {
  const a = Math.atan2(-dx, -dz) / DEG;
  let d = Math.abs(((a - yaw) % 360 + 540) % 360 - 180);
  return d;
}

/**
 * @param {object} o
 * @param {object[]} [o.doors] 家の扉（world/doors.js の doors。cx・cz＝扉口の真ん中・y＝床・w・yaw・closedSolids・openSolids・closedSight・openSight）
 * @param {object[]} [o.spots] 隠れ場所（world/furniture.js。bed・wardrobe だけ使う。box＝{ x, z, y, w, d, h, yaw }・parts＝外す当たり判定と視線の箱）
 * @param {object[]} [o.trees] 木（world/trees.js の fellable。{ x, z, y（根元）, r（幹）, obstacle, trunk, canopy, sight }）
 * @param {object} [o.hooks] 見た目：door(d)・spot(s, e)・tree(t, e)（壊れた時に呼ぶ）
 */
export function createWood({ doors = [], spots = [], trees = [], hooks = {} } = {}) {
  const items = [];
  const byKind = { door: [], spot: [], tree: [] };
  const grid = new Map();
  const key = (gx, gz) => `${gx},${gz}`;
  const add = (it) => {
    it.hp = WOOD.hp[it.type];
    it.broken = false;
    items.push(it);
    byKind[it.kind][it.id] = it;
    const R = it.reachR, x0 = Math.floor((it.x - R) / CELL), x1 = Math.floor((it.x + R) / CELL), z0 = Math.floor((it.z - R) / CELL), z1 = Math.floor((it.z + R) / CELL);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
      const k = key(gx, gz);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(it);
    }
  };
  // 扉：扉口の真ん中の、壁に沿った薄い板（幅 w・厚さ 0.3）。iron：地下壕の入口の鉄の戸（2026-12-22。world/bunker.js の gate。丈夫さは WOOD.hp.iron）
  doors.forEach((d, i) => add({ kind: 'door', type: d.iron ? 'iron' : 'door', id: d.id ?? i, ref: d, x: d.cx, z: d.cz, y: d.y, hw: d.w / 2, hd: 0.15, yaw: d.yaw, room: null, reachR: d.w / 2 + 0.3 }));
  // タンス・ベッド：家具の箱（隠れ場所の box）
  for (const s of spots) {
    if (!s.box || (s.kind !== 'bed' && s.kind !== 'wardrobe')) continue;
    const b = s.box;
    add({ kind: 'spot', type: s.kind, id: s.id, ref: s, x: b.x, z: b.z, y: s.y, hw: b.w / 2, hd: b.d / 2, yaw: b.yaw, room: s.room || null, reachR: Math.hypot(b.w, b.d) / 2 + 0.2 });
  }
  // 木：幹の円
  trees.forEach((t, i) => add({ kind: 'tree', type: 'tree', id: i, ref: t, x: t.x, z: t.z, y: t.y ?? 0, r: t.r, room: null, reachR: t.r + 0.3 }));

  /** (px, pz) から見た、物のいちばん近い所 → { d（距離）, cx, cz（その点） } */
  function nearestPoint(it, px, pz) {
    if (it.kind === 'tree') {
      const dx = px - it.x, dz = pz - it.z, l = Math.hypot(dx, dz) || 1e-6, d = Math.max(0, l - it.r);
      return { d, cx: it.x + (dx / l) * it.r, cz: it.z + (dz / l) * it.r };
    }
    // 回った箱：箱の中の座標（u＝横・v＝奥行き。build-kit の box と同じ向き：横 (cos, -sin)・奥 (sin, cos)）
    const a = it.yaw * DEG, c = Math.cos(a), s = Math.sin(a);
    const dx = px - it.x, dz = pz - it.z;
    const u = dx * c - dz * s, v = dx * s + dz * c;
    const cu = Math.max(-it.hw, Math.min(it.hw, u)), cv = Math.max(-it.hd, Math.min(it.hd, v));
    const cx = it.x + cu * c + cv * s, cz = it.z - cu * s + cv * c;
    return { d: Math.hypot(px - cx, pz - cz), cx, cz };
  }

  const m = {
    items,
    byKind,
    /** 近い物（壊れていない物）を集める（試験・AI 用） */
    near(x, z, r) {
      const out = new Set();
      const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) for (const it of grid.get(key(gx, gz)) || []) if (!it.broken) out.add(it);
      return [...out];
    },
    /**
     * 振った一撃を、前の木の物に当てる（親だけ）。返り値：当たった物 [{ item, broken, dmg }]
     * @param {object} f 振った人（x・z・yaw）
     * @param {number} fy 振った人の足の高さ
     * @param {{ reach: number, arc: number }} w 技（間合い・角度）
     * @param {number} heavy 扉・タンス・ベッドを削る強さ（breaks・回っているチェーンソー。無ければ 0）
     * @param {number} chip 木を削る強さ（近接の傷。heavy より小さければ heavy）
     */
    strike(f, fy, w, heavy, chip) {
      const out = [];
      const R = (w.reach || 1.5) + 0.1, arc = w.arc || 90;
      for (const it of m.near(f.x, f.z, R + 1.5)) {
        const isTree = it.kind === 'tree';
        const dmg = isTree ? Math.max(heavy, chip) : heavy;
        if (!(dmg > 0)) continue;
        if (isTree ? (fy < it.y - 2.5 || fy > it.y + 2.5) : Math.abs(fy - it.y) > 1.3) continue;   // 同じ階（木は地下・二階から当てない）
        if (it.room && !inRoom(it.room, f.x, f.z)) continue;   // タンス・ベッドは同じ部屋の中から
        const p = nearestPoint(it, f.x, f.z);
        if (p.d > R) continue;
        const ax = p.cx - f.x, az = p.cz - f.z;
        if (Math.hypot(ax, az) > 0.5 && angleTo(f.yaw, ax, az) > arc / 2 + 8) continue;
        it.hp -= dmg;
        const broken = it.hp <= 0;
        if (broken) it.broken = true;
        out.push({ item: it, broken, dmg });
      }
      return out;
    },
    /**
     * 壊れた物を、壊れた形にする（当たり判定・視線を外す・見た目）。親でも子でも呼ぶ。2 度目は何もしない
     * @param {string} kind 'door' | 'spot' | 'tree'
     * @param {number} id
     * @param {object} [e] 出来事の中身（dx・dz＝倒れる向き・by）
     */
    mark(kind, id, e = {}) {
      const it = byKind[kind]?.[id];
      if (!it || it.shown) return it || null;
      it.broken = true; it.hp = 0; it.shown = true;
      const off = (o) => { if (o) o.off = true; };
      if (kind === 'door') {
        const d = it.ref;
        d.broken = true;
        for (const o of d.closedSolids || []) off(o);
        for (const o of d.openSolids || []) off(o);
        off(d.closedSight); off(d.openSight);
        hooks.door?.(d, e);
        if (d.pair && byKind.door[d.pair.id] && !byKind.door[d.pair.id].shown) m.mark('door', d.pair.id, e);   // 両開きの扉（教会）：もう片方も
      } else if (kind === 'spot') {
        const s = it.ref;
        s.broken = true;
        for (const o of s.parts || []) off(o);
        hooks.spot?.(s, e);
      } else {
        const t = it.ref;
        t.felled = true;
        off(t.canopy); off(t.trunk);
        // 幹の視線の円柱は、切り株の高さまで低くする（当たり判定 obstacle は切り株に残す）
        const cyl = t.sight || t.trunk?.sight;
        if (cyl) cyl.y1 = (t.y ?? cyl.y0 + 0.3) + 0.45;
        hooks.tree?.(t, e);
      }
      return it;
    },
  };
  return m;
}
