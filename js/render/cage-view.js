// 籠屍（籠蜘蛛。2026-12-07）の見た目：中に亡者が詰まった鳥籠と、人の脚 8 本。
// 模型（assets/creatures/cage.glb。tools/characters/build_cage.py）には動き（クリップ）が無い。
// 毎フレーム、戦闘の計算（game/combat.js の籠屍の技。数は data.js の CREATURES.cage）を見て、
//   ① 籠の姿（真ん中の位置と傾き）を決め、② 脚を 2 本の骨の IK で、地面に置いた足（歩き）か、技で決めた所へ伸ばす。
// 歩き方：足は地面に置いたまま（世界の所）。体が動いて、足が「いるべき所」から離れたら、組ごとに持ち上げて前へ運ぶ
//   （A 組・B 組が交互に。昆虫と同じ）。character-view.js と同じ使い方ができる入れ物（root・update・setVisible など）を返す
import * as pc from 'playcanvas';
import { CREATURES, CREATURE_RULES } from '../game/data.js';

const DEG = Math.PI / 180;
// 歩き方の数（m・秒）
const GAIT = {
  footR: 1.5,     // 足を置く所：籠の軸から外へ
  stride: 0.34,   // 足がいるべき所からこれだけ離れたら、その組を運ぶ
  settle: 0.1,    // 止まっている時：これより離れた足は、少し待ってから置き直す
  lift: 0.32,     // 運ぶ足の高さ
  lead: 0.9,      // 運ぶ先：体の速さ × 運ぶ秒 × lead だけ先へ（着いた時に、いるべき所の少し前に来る）
};
const STAND_DROP = 0.05;   // 立っている時の籠の高さ：模型の姿（底 0.85 m）より少し下
const LIE_H = 0.78;        // 横に倒れた籠の真ん中の高さ（籠の太さの半分）

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (x) => x * x * (3 - 2 * x);
const easeIn = (x) => x * x;
const lerp = (a, b, u) => a + (b - a) * u;
const wrap = (d) => ((d + 540) % 360) - 180;

/**
 * 籠屍の見た目を作る
 * @param {pc.Application} app
 * @param {object} fighter 籠屍の記録（game/creatures.js）
 * @param {object|null} terrain 地面（足を置く高さ。大廳では null）
 * @param {{ asset: pc.Asset, meta: object }} model loadCharacterModel(app, 'cage', 'creatures') の結果
 */
export function createCageView(app, fighter, terrain, { asset, meta }) {
  const T = CREATURES[fighter.creature] || CREATURES.cage;
  const RIG = meta.rig;
  const root = new pc.Entity(`fighter-${fighter.id}`);
  const body = asset.resource.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
  body.setLocalEulerAngles(0, 180, 0);   // 模型は +Z を向いて作られているので、ゲームの前（-Z）へ回す
  root.addChild(body);
  app.root.addChild(root);

  // 攻撃を受けた直後に赤く光らせる（character-view.js と同じ。材質は 1 体ごとに分ける）
  const materials = [];
  for (const r of body.findComponents('render')) {
    for (const mi of r.meshInstances) {
      const m = mi.material.clone();
      m.emissive = new pc.Color(0.6, 0.06, 0.03);
      m.emissiveIntensity = 0;
      m.update();
      mi.material = m;
      materials.push(m);
    }
  }

  // ---- 作った時の姿（根が原点・向き 0 の時の、骨の世界の位置と向き）を覚える ----
  const UP = new pc.Vec3(0, 1, 0);
  const bodyBone = body.findByName(RIG.body);
  const PB0 = bodyBone.getPosition().clone(), QB0 = bodyBone.getRotation().clone();
  const C0 = new pc.Vec3(0, PB0.y + RIG.cageH / 2, 0);   // 籠の真ん中（作った時の姿）
  const STAND = C0.y - STAND_DROP;                        // 立っている時の真ん中の高さ
  const fA = new pc.Quat(), fB = new pc.Quat(), tv = new pc.Vec3(), tv2 = new pc.Vec3();
  const legs = RIG.legs.map((L, i) => {
    const A = body.findByName(L.a), B = body.findByName(L.b), Tt = body.findByName(L.t);
    const H0 = A.getPosition().clone(), K0 = B.getPosition().clone(), F0 = Tt.getPosition().clone();
    const l1 = H0.distance(K0), l2 = K0.distance(F0);
    // 骨の向きと「脚の向き（腿・脛の軸と膝頭＝上）」の差。新しい脚の向き × これ＝骨の向き
    frameQuat(fA, tv.sub2(K0, H0).normalize(), UP);
    frameQuat(fB, tv.sub2(F0, K0).normalize(), UP);
    const offA = new pc.Quat().copy(fA).invert().mul(A.getRotation());
    const offB = new pc.Quat().copy(fB).invert().mul(B.getRotation());
    const out = new pc.Vec3(H0.x, 0, H0.z).normalize();   // 外の向き（根の座標。右＝+X・前＝-Z）
    return {
      i, A, B, l1, l2, H0, out, offA, offB,
      right: H0.x > 0, front: H0.z,   // 右の脚か・前後（小さいほど前）
      rank: 0, group: 0,
      F: new pc.Vec3(), foot: new pc.Vec3(), fromF: new pc.Vec3(), toF: new pc.Vec3(),   // 置いた足・描く足（世界）・運ぶ元と先
      stepping: false, u: 0, dur: 0.3, err: 0,
      w: 0, wWant: 0, free: new pc.Vec3(), freeWant: new pc.Vec3(), freeReady: false,   // 技で決めた所（根の座標）とその重み
      phase: i * 1.37,
    };
  });
  // 前から順に 0・1・2・3（右と左で別に）。組：右の 0・2 と左の 1・3 が A、残りが B（対角の脚が一緒に動く）
  for (const right of [true, false]) {
    const side = legs.filter((l) => l.right === right).sort((a, b) => a.front - b.front);
    side.forEach((l, r) => { l.rank = r; l.group = (r + (right ? 0 : 1)) % 2; });
  }
  const byRank = (right, rank) => legs.find((l) => l.right === right && l.rank === rank);

  // ---- 毎フレームの入れ物 ----
  const cur = { cx: 0, cy: 0, cz: 0, pitch: 0, roll: 0, twist: 0 };   // 今の籠の姿（立った姿からのずれ。pitch＝前へ倒れる度・roll＝右へ傾く度・twist＝左へひねる度）
  const P = { cx: 0, cy: 0, cz: 0, pitch: 0, roll: 0, twist: 0, rate: 14, hold: false, legRate: 12 };
  const C = new pc.Vec3(), Rb = new pc.Quat(), qT = new pc.Quat(), qP = new pc.Quat(), qR = new pc.Quat();
  const rootW = new pc.Mat4(), rootQ = new pc.Quat(), qW = new pc.Quat(), qF = new pc.Quat();
  const H = new pc.Vec3(), K = new pc.Vec3(), Fw = new pc.Vec3(), dir = new pc.Vec3(), pole = new pc.Vec3(), v3 = new pc.Vec3();
  const vel = new pc.Vec3(), prevPos = new pc.Vec3();
  let groundY = fighter.y ?? terrain?.heightAt(fighter.x, fighter.z) ?? 0;
  let ready = false, idle = 0, lastGroup = 1, sinceUpdate = 0;
  let flashOn = false, charred = false, charK = 0;
  let paused = false, stopLeft = 0, firstPerson = false, eyeReady = false;
  const eyeLocal = new pc.Vec3(), eyeTmp = new pc.Vec3();
  let actRef = null, snap = null;   // 行動が替わった時の姿（起き上がる・倒れるの始め）
  let reactId = -1, jolt = 0, joltX = 0, joltZ = 0, joltK = 0, lieT = 0;
  let deadT = -1, deadSnap = null;

  /** 足を置く高さ：その所の地面。洞窟の床・橋の上など、地面の高さが体の高さと大きく違う所は、体の高さ */
  function groundAt(x, z) {
    const h = terrain?.heightAt ? terrain.heightAt(x, z) : null;
    return h == null || !Number.isFinite(h) || Math.abs(h - groundY) > 0.8 ? groundY : h;
  }
  /** 根の座標の点 → 世界 */
  const toWorld = (p, out) => rootW.transformPoint(p, out);
  /** 体に付いた点（作った時の姿の根の座標）→ 今の姿の根の座標 */
  function bodyPoint(p, out) {
    out.sub2(p, C0);
    Rb.transformVector(out, out);
    return out.add(C);
  }
  /** 足がいるべき所（世界）：体の真ん中から外へ footR m（体が向いている向きで回る） */
  function homeOf(l, out, r = GAIT.footR) {
    out.set(l.out.x * r, 0, l.out.z * r);
    toWorld(out, out);
    out.y = groundAt(out.x, out.z);
    return out;
  }
  /** 全部の足を、いるべき所へ置き直す（初め・長く描いていなかった後） */
  function plantAll() {
    for (const l of legs) { homeOf(l, l.F); l.foot.copy(l.F); l.stepping = false; l.w = 0; l.freeReady = false; }
  }

  // ---- 技ごとの姿 ----
  /** 脚 l を、根の座標の (x, y, z) へ、重み w で伸ばす */
  function reach(l, x, y, z, w = 1) { l.freeWant.set(x, y, z); l.wWant = w; }
  /** ばたつく脚（体に付いた所で。倒れた・転がる・落ちる）：amp＝振れ幅、speed＝速さ */
  function flail(l, time, amp = 1, speed = 1) {
    const s = time * speed;
    v3.copy(l.H0).add(tv.copy(l.out).mulScalar(0.8 + 0.25 * amp * Math.sin(s * 9 + l.phase)));
    v3.y += -0.3 + 0.38 * amp * Math.sin(s * 11.3 + l.phase * 1.9);
    // 横（脚の外の向きと直角）へも振る
    v3.x += -l.out.z * 0.28 * amp * Math.sin(s * 7.1 + l.phase * 0.7);
    v3.z += l.out.x * 0.28 * amp * Math.sin(s * 7.1 + l.phase * 0.7);
    bodyPoint(v3, tv2);
    reach(l, tv2.x, tv2.y, tv2.z, 1);
  }
  /** 地面の所（根の座標。真ん中 (cx, cz) から外へ r m） */
  function groundSpot(l, r, cx = 0, cz = 0) {
    reach(l, cx + l.out.x * r, 0, cz + l.out.z * r, 1);
  }
  /** 前の脚（前から 0・1 番目。左右で 4 本）か */
  const isFront = (l) => l.rank <= 1;
  const sideX = (l) => (l.right ? 1 : -1);

  // 連擊 1：手足で薙ぎ払う（右へ構えてから、前の 4 本を右から左へ払う）
  function poseSweep(t, M) {
    const wind = ease(seg(t, 0, M.windup - 0.13)), swing = ease(seg(t, M.windup - 0.13, M.windup + 0.13)), back = ease(seg(t, M.windup + 0.2, M.time));
    const k = 1 - back;
    P.twist = (-26 * wind + 56 * swing) * k;
    P.cy = -0.12 * wind * k;
    P.pitch = (4 * wind + 6 * swing) * k;
    const up = seg(t, 0.03, 0.25) * (1 - seg(t, M.windup + 0.3, M.time - 0.05));
    const th = -75 * wind + 145 * swing;
    for (const l of legs) {
      if (!isFront(l)) continue;
      const spread = (l.rank === 0 ? 12 : 36) * sideX(l) * -1;   // 右の脚は右寄り（角度は左が +）
      const a = Math.max(-105, Math.min(105, th + spread)) * DEG, r = l.rank === 0 ? 2.25 : 2.0;
      reach(l, -Math.sin(a) * r, 0.95 - 0.45 * swing + 0.1 * l.rank, -Math.cos(a) * r, up);
    }
  }
  // 連擊 2：手足で叩きつける（後ろへ反って前の脚を高く上げ、前の地面へ叩きつける）
  function poseSmash(t, M) {
    const w = M.windup, rear = ease(seg(t, 0, w - 0.14)), slam = easeIn(seg(t, w - 0.14, w)), back = ease(seg(t, w + 0.25, M.time));
    const k = 1 - back;
    P.pitch = (-22 * rear + 36 * slam) * k;
    P.cy = (0.28 * rear - 0.45 * slam) * k;
    P.cz = (0.18 * rear - 0.45 * slam) * k;
    P.rate = 22;
    const up = seg(t, 0.02, 0.2) * (1 - seg(t, w + 0.3, M.time - 0.05));
    for (const l of legs) {
      if (!isFront(l)) continue;
      const x = sideX(l) * (l.rank === 0 ? 0.45 : 1.05);
      reach(l, x * (1 - 0.2 * slam), lerp(2.5 - 0.3 * l.rank, 0, slam), lerp(-1.0, -2.05 + 0.15 * l.rank, slam), up);
    }
  }
  // 連擊 3：籠を揺らしながら、手足をまばらに叩きつける（M.strikes の秒と所へ、近い脚で）
  const strikeLegs = new Map();
  function poseRattle(t, M) {
    const shake = seg(t, 0.12, 0.3) * (1 - seg(t, M.time - 0.45, M.time - 0.1));
    P.roll = 9 * Math.sin(t * 31) * shake;
    P.pitch = (6 + 4 * Math.sin(t * 23)) * shake;
    P.twist = 6 * Math.sin(t * 13) * shake;
    P.cy = (-0.1 - 0.06 * Math.abs(Math.sin(t * 31))) * shake;
    P.rate = 24;
    if (!strikeLegs.has(M)) {
      // 右の踏みつけは右の前の脚へ交互に、左は左へ（同じ脚が続けて叩かない）
      const used = { true: 0, false: 0 };
      strikeLegs.set(M, M.strikes.map(([, sx]) => { const r = sx > 0; return byRank(r, used[r]++ % 2); }));
    }
    const ls = strikeLegs.get(M);
    for (let k = 0; k < M.strikes.length; k++) {
      const [tk, sx, fz] = M.strikes[k], l = ls[k];
      if (t < tk - 0.34 || t > tk + 0.36) continue;
      const raise = ease(seg(t, tk - 0.24, tk - 0.08)), hit = easeIn(seg(t, tk - 0.08, tk));
      const w = seg(t, tk - 0.34, tk - 0.2) * (1 - seg(t, tk + 0.12, tk + 0.34));
      const x = lerp(sx * 0.75, sx, hit), z = lerp(-fz * 0.7, -fz, hit), y = lerp(1.15 * raise, 0, hit);
      if (w >= l.wWant) reach(l, x, y, z, w);
    }
  }
  // 強擊 1：深く溜めて、籠ごと傾けて体当たり → 前へ倒れる（倒れた籠の真ん中は前へ 0.95 m・高さ LIE_H）
  function poseTackle(t, M) {
    const [l0, l1] = M.lungeAt, fallAt = M.fall.at;
    if (t < l0) {
      const c = ease(seg(t, 0, l0 - 0.06));
      P.pitch = -12 * c; P.cy = -0.45 * c; P.cz = 0.2 * c; P.roll = 1.5 * Math.sin(t * 40) * c;
      P.hold = true;
    } else if (t < l1) {
      const u = ease(seg(t, l0, l1));
      P.pitch = lerp(-12, 45, u); P.cy = lerp(-0.45, 0, u); P.cz = lerp(0.2, -0.35, u);
      P.rate = 26; P.hold = true;
      for (const l of legs) if (isFront(l)) reach(l, sideX(l) * (l.rank === 0 ? 0.6 : 1.1), 0.9, -2.1, u);
    } else if (t < fallAt) {
      const u = easeIn(seg(t, l1, fallAt)), p = 45 + 45 * u;
      P.pitch = p; P.cy = lerp(STAND, support(p), u) - STAND; P.cz = lerp(-0.35, -0.95, u);
      P.rate = 30; P.hold = true;
      for (const l of legs) flail(l, t, 0.8, 1.3);
    } else lying(t, 1, t - fallAt);
  }
  /** 前へ倒れて寝ている籠（pitch dir×90）：着いた時に少し弾み、脚をばたつかせる。since＝倒れてからの秒 */
  function lying(t, dir, since) {
    const b = seg(since, 0, 0.25);
    P.pitch = dir * (90 + 7 * Math.sin(Math.PI * b) * (1 - b));
    P.cy = LIE_H - STAND + 0.06 * Math.sin(Math.PI * b);
    P.cz = -0.95 * dir;
    P.roll = 3 * Math.sin(t * 7);
    P.rate = 30; P.hold = true;
    for (const l of legs) flail(l, t, 1, 1);
  }
  /** 倒れた籠が地面に着いている時の、真ん中の高さ（高さ 2 m・太さ 2 × LIE_H の筒が p 度傾いた時） */
  function support(p) { const r = p * DEG; return Math.abs(Math.cos(r)) * (RIG.cageH / 2) + Math.abs(Math.sin(r)) * LIE_H; }
  // 強擊 2：手足をばたつかせながら、籠を前へ転がして轢く（倒れた姿 90° → 360°＝立った姿）→ 着いて立ち上がる
  function poseRoll(t, M) {
    const [r0, r1] = M.lungeAt;
    P.rate = 30; P.hold = true;
    if (t < r0) {
      P.pitch = 90 - 6 * Math.sin(Math.PI * t / r0); P.cy = LIE_H - STAND; P.cz = -0.95;
      for (const l of legs) flail(l, t, 1, 1.4);
    } else if (t < r1) {
      const u = (t - r0) / (r1 - r0), p = 90 + 270 * u;
      P.pitch = p; P.cy = support(p) - STAND; P.cz = -0.95 * (1 - u); P.roll = 4 * Math.sin(t * 9);
      for (const l of legs) flail(l, t, 1.2, 2.2);
    } else {
      const b = seg(t, r1, r1 + 0.3), up = ease(seg(t, r1 + 0.15, M.time - 0.2));
      P.pitch = 360 + 8 * Math.sin(Math.PI * b) * (1 - b);
      P.cy = lerp(RIG.cageH / 2 - STAND, 0, up) + 0.08 * Math.sin(Math.PI * b);
      P.roll = 6 * Math.sin(t * 11) * (1 - up);
      const w = 1 - seg(t, r1 + 0.05, r1 + 0.5);
      for (const l of legs) groundSpot(l, 1.55);
      for (const l of legs) l.wWant = w;
      P.hold = t < M.time - 0.3;
    }
  }
  // 立ち上がる（体当たりで倒れた後・倒された後）：脚を地面へ着き、籠を起こす
  function poseRise(t, time, S) {
    const u = ease(seg(t, 0.25, time - 0.1));
    P.pitch = S.pitch * (1 - u); P.roll = S.roll * (1 - u); P.twist = S.twist * (1 - u);
    P.cy = S.cy * (1 - u); P.cz = S.cz * (1 - u); P.cx = S.cx * (1 - u);
    P.rate = 20; P.hold = t < time * 0.9;
    const w = 1 - seg(t, time * 0.55, time * 0.95);
    for (const l of legs) { groundSpot(l, 1.5, S.cx * (1 - u * 0.5), S.cz * (1 - u * 0.5)); l.wWant = w; }
  }
  // 押潰（氣力 1）：前の脚で抱えて、籠を振り上げて 2 回押し潰す（CREATURES.cage.hug の hits の秒）
  function poseCrush(t, M, a) {
    const Hg = T.hug, [h1, h2] = Hg.hits, off = Hg.off;
    const missed = a.cut != null && !a.hugged;
    P.hold = true; P.rate = 22;
    if (missed) {   // 空振り：前へ出した脚を戻す
      const k = 1 - ease(seg(t, M.windup, a.cut));
      P.pitch = 14 * k; P.cy = -0.1 * k; P.cz = -0.15 * k;
      for (const l of legs) if (isFront(l)) reach(l, sideX(l) * (0.5 + 0.4 * l.rank), 1.0, -1.9, k);
      return;
    }
    const reachU = ease(seg(t, 0, M.windup - 0.1)), grab = ease(seg(t, M.windup - 0.1, M.windup + 0.1));
    let pitch, cy, cz;
    const S1 = [40, -0.25, -0.55], S2 = [48, -0.38, -0.62];
    if (t < M.windup + 0.1) { pitch = 18 * reachU - 8 * grab; cy = -0.1 * reachU; cz = -0.15 * reachU; }
    else if (t < h1) {
      const a1 = ease(seg(t, M.windup + 0.1, h1 - 0.15)), s = easeIn(seg(t, h1 - 0.15, h1));
      pitch = lerp(lerp(10, -28, a1), S1[0], s); cy = lerp(lerp(-0.1, 0.5, a1), S1[1], s); cz = lerp(lerp(-0.15, 0.25, a1), S1[2], s);
    } else if (t < h2) {
      const a2 = ease(seg(t, h1 + 0.1, h2 - 0.2)), s = easeIn(seg(t, h2 - 0.2, h2));
      pitch = lerp(lerp(S1[0], -24, a2), S2[0], s); cy = lerp(lerp(S1[1], 0.45, a2), S2[1], s); cz = lerp(lerp(S1[2], 0.2, a2), S2[2], s);
    } else {
      const r = ease(seg(t, off, M.time - 0.05));
      pitch = S2[0] * (1 - r); cy = S2[1] * (1 - r); cz = S2[2] * (1 - r);
    }
    // 押し潰した瞬間の揺れ
    const j = Math.max(Math.exp(-Math.max(0, t - h1) * 14) * (t >= h1 ? 1 : 0), Math.exp(-Math.max(0, t - h2) * 12) * (t >= h2 ? 1 : 0));
    P.pitch = pitch; P.cy = cy; P.cz = cz; P.roll = 5 * Math.sin(t * 47) * j;
    const rel = 1 - ease(seg(t, off, M.time - 0.1));
    const gap = Hg.gap;
    for (const l of legs) {
      if (!isFront(l)) continue;
      // 伸ばす → 相手（前 gap m に立つ人）を抱える。押し潰す時は相手と一緒に押し下げる
      const press = (t >= h1 - 0.15 ? 1 : 0) * Math.max(seg(t, h1 - 0.15, h1) * (1 - seg(t, h1 + 0.1, h1 + 0.4)), seg(t, h2 - 0.2, h2));
      const hx = sideX(l) * (0.32 + 0.18 * l.rank), hy = lerp(1.15 - 0.35 * l.rank, 0.25, press), hz = -gap - 0.05 + 0.15 * l.rank;
      const x = lerp(sideX(l) * (0.6 + 0.4 * l.rank), hx, grab), y = lerp(1.0, hy, grab), z = lerp(-2.0, hz, grab);
      reach(l, x, y, z, seg(t, 0, 0.12) * rel);
    }
  }
  // 跳躍（氣力 2）：低く溜めて、足で高く跳び、落ちて地面を叩く（高さは f.lift。根が持ち上がる）
  function poseLeap(t, M) {
    const [h0, h1] = M.hop;
    if (t < h0 - 0.15) {
      const c = ease(seg(t, 0, h0 - 0.15));
      P.cy = -0.62 * c; P.pitch = -8 * c; P.roll = 2 * Math.sin(t * 45) * c; P.hold = true;
    } else if (t < h0) {
      const s = ease(seg(t, h0 - 0.15, h0));
      P.cy = lerp(-0.62, 0.35, s); P.pitch = lerp(-8, -4, s); P.hold = true; P.rate = 30;
    } else if (t < h1) {
      const u = (t - h0) / (h1 - h0);
      P.cy = lerp(0.35, 0.1, seg(u, 0, 0.3)); P.pitch = -4 + 14 * u - 10 * seg(u, 0.75, 1); P.hold = true; P.rate = 20;
      const lift = fighter.lift || 0, ext = ease(seg(u, 0.5, 0.88));
      for (const l of legs) {
        // 縮める（体に付いた所）→ 下へ伸ばす（地面へ。足が地面に届く高さまで）
        v3.copy(l.H0).add(tv.copy(l.out).mulScalar(0.45));
        v3.y -= 0.4;
        bodyPoint(v3, tv2);
        const hipY = bodyPoint(l.H0, v3).y;
        const gy = Math.max(-lift, hipY - 1.5);
        reach(l, lerp(tv2.x, l.out.x * 1.75, ext), lerp(tv2.y, gy, ext), lerp(tv2.z, l.out.z * 1.75, ext), seg(u, 0, 0.06));
      }
    } else {
      const l = seg(t, h1, h1 + 0.08);
      P.cy = -0.55 * Math.sin(l * Math.PI / 2) * (1 - ease(seg(t, h1 + 0.1, M.time - 0.15)));
      P.pitch = 6 * (1 - ease(seg(t, h1, h1 + 0.45)));
      P.roll = 4 * Math.sin(t * 50) * (1 - seg(t, h1, h1 + 0.35));
      P.rate = 40; P.hold = t < M.time - 0.25;
      const w = 1 - seg(t, h1, h1 + 0.06);
      for (const l2 of legs) { groundSpot(l2, 1.75); l2.wWant = w; }
    }
  }
  // 發狂（誦屍の讀經）：籠を激しく揺すり、脚でばらばらに地面を踏み鳴らす
  function poseFrenzy(t, time) {
    const k = seg(t, 0, 0.15) * (1 - seg(t, time - 0.25, time));
    P.roll = 10 * Math.sin(t * 31) * k; P.pitch = 6 * Math.sin(t * 23) * k; P.twist = 8 * Math.sin(t * 17) * k;
    P.cy = (-0.1 + 0.08 * Math.sin(t * 40)) * k; P.rate = 30; P.hold = true;
    for (const l of legs) {
      const s = Math.sin(t * 9 + l.phase * 1.7);
      if (s > 0.5) { v3.set(l.out.x * GAIT.footR, 0.55 * (s - 0.5) * 2, l.out.z * GAIT.footR); reach(l, v3.x, v3.y, v3.z, k); }
    }
  }

  /** 今の行動から、籠の姿（P）と脚の行き先を決める */
  function decide(time) {
    P.cx = P.cy = P.cz = P.pitch = P.roll = P.twist = 0; P.rate = 14; P.hold = false; P.legRate = 12;
    for (const l of legs) l.wWant = 0;
    const a = fighter.action;
    if (a !== actRef) {   // 行動が替わった：その時の姿を覚える（起き上がる・倒れるの始め）
      actRef = a;
      snap = { ...cur, pitch: wrap(cur.pitch) };
    }
    if (!fighter.alive) {
      if (deadT < 0) { deadT = 0; deadSnap = { ...cur, pitch: wrap(cur.pitch) }; }
      const S = deadSnap, u = ease(seg(deadT, 0, 0.7)), lay = Math.abs(S.pitch) > 45;
      P.pitch = lay ? S.pitch : S.pitch * (1 - u); P.roll = lay ? S.roll : lerp(S.roll, 12, u);
      P.cy = lay ? S.cy : lerp(S.cy, RIG.cageH / 2 - STAND, u); P.cz = S.cz; P.cx = S.cx; P.twist = S.twist;
      P.rate = 10; P.hold = true; P.legRate = 5;
      for (const l of legs) groundSpot(l, 1.95, S.cx, S.cz);
      return;
    }
    deadT = -1;
    if (fighter.falling || fighter.swimming) {   // 落ちている・泳いでいる：脚をばたつかせる
      if (fighter.swimming) P.cy = -0.9;
      P.hold = true;
      for (const l of legs) flail(l, time, 1, 1.5);
      return;
    }
    if (a?.kind === 'claw') {
      const M = a.move;
      switch (M.pose) {
        case 'sweep': poseSweep(a.t, M); return;
        case 'smash': poseSmash(a.t, M); return;
        case 'rattle': poseRattle(a.t, M); return;
        case 'tackle': poseTackle(a.t, M); return;
        case 'roll': poseRoll(a.t, M); return;
        case 'rise': poseRise(a.t, M.time, snap); return;
        case 'crush': poseCrush(a.t, M, a); return;
        case 'leap': poseLeap(a.t, M); return;
        default: return;
      }
    }
    if (a?.kind === 'frenzy') { poseFrenzy(a.t, a.time); return; }
    if (a?.kind === 'getup') { poseRise(a.t, a.time ?? 1.2, snap); return; }
    if (fighter.lying > 0) {   // 倒された（吹き飛ばされた＝仰向け＝後ろへ・叩きつけられた＝前へ）
      lying(time, fighter.lieRise === 'prone' ? 1 : -1, lieT);
      return;
    }
    // 歩く・立つ：速さの分だけ前へ傾き、曲がる時は外へ少し傾く。止まっている時はゆっくり息をする
    const sp = Math.hypot(vel.x, vel.z);
    const r = (fighter.yaw * Math.PI) / 180, fwd = -(Math.sin(r) * vel.x + Math.cos(r) * vel.z);
    P.pitch = Math.max(-4, Math.min(6, fwd * 3.5));
    P.roll = Math.max(-6, Math.min(6, -yawRate * 0.03));
    P.cy = 0.02 * Math.sin(time * 1.6) * (sp < 0.2 ? 1 : 0);
    if (fighter.zeal > 0) { P.roll += 3 * Math.sin(time * 29); P.pitch += 2 * Math.sin(time * 21); }   // 狂信：小刻みに震える
    if (fighter.stun > 0 || fighter.paralyzed > 0 || fighter.helpless > 0) { P.roll += 2.5 * Math.sin(time * 37); P.hold = true; }
  }
  let yawRate = 0, pYaw = fighter.yaw || 0;

  /** 籠の姿（cur）から、籠の骨の世界の位置と向きを置く */
  function placeBody() {
    qT.setFromAxisAngle(UP, cur.twist);
    qP.setFromAxisAngle(pc.Vec3.RIGHT, -cur.pitch);
    qR.setFromAxisAngle(pc.Vec3.BACK, -cur.roll);   // BACK＝+Z（前は -Z）。右へ傾く＝上が +X へ
    // 当たった向きから離れる向きへ、少しのけぞる（ひるみ）
    Rb.mul2(qT, qP).mul(qR);
    if (joltK > 0.001) {
      const ax = tv.set(joltZ, 0, -joltX);   // 押された向き（根の座標の (joltX, joltZ)）へ上が倒れる軸
      if (ax.lengthSq() > 1e-6) { ax.normalize(); qW.setFromAxisAngle(ax, 9 * joltK); Rb.mul2(qW, Rb); }
    }
    C.set(cur.cx, STAND + cur.cy, cur.cz);
    // 骨の所＝真ん中 + 回した (PB0 - C0)
    bodyPoint(PB0, v3);
    toWorld(v3, v3);
    bodyBone.setPosition(v3);
    qW.mul2(rootQ, Rb).mul(QB0);
    bodyBone.setRotation(qW);
  }
  /** 脚 l を、世界の足の所 foot へ伸ばす（2 本の骨の IK。膝は「籠の上＋外」の向きへ曲がる） */
  function placeLeg(l) {
    H.copy(l.A.getPosition());
    pole.copy(l.out).mulScalar(0.45).add(UP);
    Rb.transformVector(pole, pole);
    rootQ.transformVector(pole, pole);
    dir.sub2(l.foot, H);
    let d = dir.length();
    if (d < 1e-4) { dir.set(0, -1, 0); d = 1e-4; } else dir.mulScalar(1 / d);
    d = Math.max(Math.abs(l.l1 - l.l2) + 0.02, Math.min(l.l1 + l.l2 - 0.002, d));
    // 膝の向き：pole の、脚の軸と直角な分
    pole.sub(tv.copy(dir).mulScalar(pole.dot(dir)));
    if (pole.lengthSq() < 1e-6) pole.copy(UP); else pole.normalize();
    const a = (l.l1 * l.l1 - l.l2 * l.l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l.l1 * l.l1 - a * a));
    K.copy(H).add(tv.copy(dir).mulScalar(a)).add(tv2.copy(pole).mulScalar(h));
    Fw.copy(H).add(tv.copy(dir).mulScalar(d));
    // 腿
    frameQuat(qF, tv.sub2(K, H).normalize(), pole);
    qW.mul2(qF, l.offA);
    l.A.setRotation(qW);
    // 脛
    frameQuat(qF, tv.sub2(Fw, K).normalize(), pole);
    qW.mul2(qF, l.offB);
    l.B.setRotation(qW);
  }

  /** 歩き：置いた足（l.F）を、いるべき所から離れた組ごとに運ぶ */
  function gait(dt) {
    const sp = Math.hypot(vel.x, vel.z);
    const dur = Math.max(0.2, Math.min(0.34, 0.36 - sp * 0.08));
    let stepping = false;
    for (const l of legs) {
      if (!l.stepping) continue;
      stepping = true;
      l.u += dt / l.dur;
      // 運ぶ先は、体が動き続けるので毎フレーム決め直す
      homeOf(l, l.toF).add(v3.set(vel.x * l.dur * GAIT.lead, 0, vel.z * l.dur * GAIT.lead));
      l.toF.y = groundAt(l.toF.x, l.toF.z);
      if (l.u >= 1) { l.stepping = false; l.F.copy(l.toF); continue; }
      const e = ease(l.u), len = Math.hypot(l.toF.x - l.fromF.x, l.toF.z - l.fromF.z);
      l.F.lerp(l.fromF, l.toF, e);
      l.F.y += GAIT.lift * Math.min(1, 0.4 + len / 0.5) * Math.sin(Math.PI * l.u);
    }
    if (stepping || P.hold) { idle = 0; return; }
    // どの組を運ぶか：いるべき所から一番離れた足のある組（同じなら、前に運ばなかった組）
    const err = [0, 0];
    for (const l of legs) {
      if (l.w > 0.5) continue;
      homeOf(l, tv).add(v3.set(vel.x * dur * GAIT.lead, 0, vel.z * dur * GAIT.lead));
      l.err = Math.hypot(tv.x - l.F.x, tv.z - l.F.z);
      err[l.group] = Math.max(err[l.group], l.err);
    }
    const moving = sp > 0.15 || Math.abs(yawRate) > 15;
    idle = moving ? 0 : idle + dt;
    let g = -1;
    // 止まっている時：技の後で足が遠く（0.4 m より）に残っていれば、すぐに置き直す。少しのずれは少し待ってから
    const far = Math.max(err[0], err[1]) > 0.4;
    const need = moving ? GAIT.stride : idle > (far ? 0.08 : 0.35) ? GAIT.settle : Infinity;
    if (Math.max(err[0], err[1]) >= need) g = err[1 - lastGroup] >= need * 0.6 ? 1 - lastGroup : (err[0] >= err[1] ? 0 : 1);
    if (g < 0) return;
    lastGroup = g;
    for (const l of legs) {
      if (l.group !== g || l.w > 0.5 || l.err < 0.06) continue;
      l.stepping = true; l.u = 0; l.dur = dur;
      l.fromF.copy(l.F);
    }
  }

  function update(dt) {
    if (stopLeft > 0) stopLeft = Math.max(0, stopLeft - dt);
    const tdt = paused || stopLeft > 0 ? 0 : dt;
    // 根の所：地面（高さはなめらかに）＋跳ぶ高さ − 倒れた体が沈む分
    const target = fighter.y ?? terrain?.heightAt(fighter.x, fighter.z) ?? groundY;
    groundY += (target - groundY) * Math.min(1, tdt * 12);
    if (!ready) groundY = target;
    const sink = !fighter.alive ? Math.max(0, (fighter.downT || 0) - (CREATURE_RULES.corpse - CREATURE_RULES.sink)) / CREATURE_RULES.sink * 0.9 : 0;
    root.setPosition(fighter.x, groundY + (fighter.lift || 0) - sink, fighter.z);
    root.setEulerAngles(0, fighter.yaw || 0, 0);
    rootW.copy(root.getWorldTransform());
    rootQ.copy(root.getRotation());
    // 体の速さ（世界）・回る速さ
    const pos = root.getPosition();
    if (!ready || sinceUpdate > 0.5) {
      vel.set(0, 0, 0); yawRate = 0; prevPos.copy(pos); pYaw = fighter.yaw || 0;
      cur.cx = cur.cy = cur.cz = cur.pitch = cur.roll = cur.twist = 0;
      placeBody(); plantAll(); ready = true;
    }
    sinceUpdate = 0;
    if (tdt > 0) {
      const k = Math.min(1, tdt * 8);
      vel.x += ((pos.x - prevPos.x) / tdt - vel.x) * k; vel.z += ((pos.z - prevPos.z) / tdt - vel.z) * k;
      yawRate += (wrap((fighter.yaw || 0) - pYaw) / tdt - yawRate) * Math.min(1, tdt * 10);
      // 根が大きく飛んだ（体を移した・跳躍で地面から離れた）：速さは測らない
      if (Math.hypot(pos.x - prevPos.x, pos.z - prevPos.z) > 3) { vel.set(0, 0, 0); plantAll(); }
    }
    prevPos.copy(pos); pYaw = fighter.yaw || 0;
    if (!fighter.alive && deadT >= 0) deadT += tdt;
    // ひるみ：受けた動きが新しく始まった（防禦の受けは除く）
    const rk = fighter.react;
    if (rk && rk.id !== reactId) {
      reactId = rk.id;
      if (!rk.kind.startsWith('guard')) {
        // 押される向き（世界）を根の座標へ
        const r = ((fighter.yaw || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
        jolt = rk.kind === 'hit_l' ? 0.6 : 1; joltX = rk.px * c - rk.pz * s; joltZ = rk.px * s + rk.pz * c;
      }
    }
    if (jolt > 0) jolt = Math.max(0, jolt - tdt * 2.8);
    joltK += (jolt - joltK) * Math.min(1, tdt * 25);
    lieT = fighter.lying > 0 ? lieT + tdt : 0;
    // 籠の姿
    if (tdt > 0 || !ready) {
      time += tdt;
      decide(time);
      const k = Math.min(1, tdt * P.rate);
      cur.cx += (P.cx - cur.cx) * k; cur.cy += (P.cy - cur.cy) * k; cur.cz += (P.cz - cur.cz) * k;
      cur.pitch += wrap(P.pitch - cur.pitch) * k; cur.roll += wrap(P.roll - cur.roll) * k; cur.twist += wrap(P.twist - cur.twist) * k;
      if (Math.abs(cur.pitch) > 400) cur.pitch = wrap(cur.pitch);
    }
    placeBody();
    // 脚：技で決めた所（重み w）と、置いた足（歩き）を混ぜる
    const lk = Math.min(1, tdt * P.legRate);
    for (const l of legs) {
      if (!l.freeReady && l.wWant > 0) { l.free.copy(l.freeWant); l.freeReady = true; }
      if (l.wWant > 0) l.free.lerp(l.free, l.freeWant, Math.min(1, tdt * 22));
      l.w += (l.wWant - l.w) * lk;
      if (l.w < 0.002 && l.wWant === 0) { l.w = 0; l.freeReady = false; }
      if (l.w > 0) {
        // 技で動かしている足：置いた足は、今の足の真下の地面（技が終わると、そこへ下りる）
        l.stepping = false;
        l.F.set(l.foot.x, 0, l.foot.z);
        l.F.y = groundAt(l.F.x, l.F.z);
      }
    }
    if (tdt > 0) gait(tdt);
    for (const l of legs) {
      if (l.w > 0) { toWorld(l.free, tv); l.foot.lerp(l.F, tv, l.w); } else l.foot.copy(l.F);
      placeLeg(l);
    }
    // 一人称の目（CREATURES の look.fp.eye：作った時の姿の根の座標）：籠と一緒に動く
    const fe = T.look?.fp?.eye;
    if (fe) {
      bodyPoint(v3.set(fe[0], fe[1], fe[2]), eyeTmp);
      if (!eyeReady) { eyeLocal.copy(eyeTmp); eyeReady = true; } else eyeLocal.lerp(eyeLocal, eyeTmp, Math.min(1, tdt * 14));
    }
    // 赤い光（倒れた後は光らせない）・焦げる
    const flash = fighter.alive && fighter.hitFlash > 0;
    if (flash !== flashOn && !charred) {
      flashOn = flash;
      for (const m of materials) { m.emissiveIntensity = flash ? 0.45 : 0; m.update(); }
    }
    if (charred && charK < 1) {
      if (charK === 0) for (const m of materials) { m.useSkybox = false; m._gloss0 = m.gloss; m._metal0 = m.metalness; }
      charK = Math.min(1, charK + tdt * 1.2);
      const k = 1 - 0.975 * charK;
      for (const m of materials) {
        m.diffuse.set(k, k, k); m.emissiveIntensity = 0;
        m.gloss = (m._gloss0 ?? 0.5) * (1 - 0.85 * charK);
        if (m.useMetalness) m.metalness = (m._metal0 ?? 0) * (1 - charK);
        m.update();
      }
    }
  }
  let time = 0;
  // 根を置いてから、作った時の姿の足を地面に着ける
  update(0);

  return {
    root,
    doorPush() {},
    get moveState() { return { clip: fighter.action?.move?.pose || (legs.some((l) => l.stepping) ? 'walk' : 'idle'), pitch: cur.pitch, cy: cur.cy, stepping: legs.filter((l) => l.stepping).length }; },
    hitstop(sec) { stopLeft = Math.max(stopLeft, sec); },
    update(dt) { if (root.enabled) update(dt); else sinceUpdate += dt; },
    setFirstPerson(v) { if (v !== firstPerson) { firstPerson = v; eyeReady = false; } },
    setFpLeftHidden() {},
    setHeadHidden() {},
    get headYaw() { return null; },
    get shoulderYaw() { return (fighter.yaw || 0) + cur.twist; },
    get eyeOffset() { return firstPerson && eyeReady ? eyeLocal : null; },
    setVisible(v) { if (v && !root.enabled) sinceUpdate = Math.max(sinceUpdate, 1); root.enabled = v; },
    heatJoints() { return null; },
    setCharred() { charred = true; },
    destroy() { root.destroy(); },
    tool() { return null; },
    /** 籠の骨に物を付ける（name は無視して籠へ）。付けた入れ物を返す */
    mount(name, ent) { const h = new pc.Entity(); h.addChild(ent); bodyBone.addChild(h); return h; },
    talismanPos() { return null; },
    bowPos() { return null; },
    weaponHead() { return null; },
    clipInfo: () => null,
    get clipNames() { return []; },
    direct() {},
    weaponFor: () => null,
    refreshWeapon() {},
    get anim() { return null; },
    setPaused(v) { paused = !!v; },
    get debugState() { return `cage ${fighter.action?.move?.pose || fighter.action?.kind || '-'} p${cur.pitch.toFixed(0)} cy${cur.cy.toFixed(2)}`; },
    /** 試験用：足の世界の所と、その所の地面の高さ（足が地面に着いているか） */
    debugFeet() { return legs.map((l) => ({ i: l.i, right: l.right, rank: l.rank, group: l.group, x: l.foot.x, y: l.foot.y, z: l.foot.z, ground: groundAt(l.foot.x, l.foot.z), w: l.w, stepping: l.stepping })); },
  };
}

/** y（向き・長さ 1）と p（膝頭の向きの目安）から、y を Y 軸・p の直角な分を Z 軸にした向きを作る */
const fx = new pc.Vec3(), fz = new pc.Vec3(), fm = new pc.Mat4();
function frameQuat(out, y, p) {
  fx.cross(y, p);
  if (fx.lengthSq() < 1e-8) fx.cross(y, Math.abs(y.x) < 0.9 ? pc.Vec3.RIGHT : pc.Vec3.BACK);
  fx.normalize();
  fz.cross(fx, y);
  const d = fm.data;
  d[0] = fx.x; d[1] = fx.y; d[2] = fx.z; d[3] = 0;
  d[4] = y.x; d[5] = y.y; d[6] = y.z; d[7] = 0;
  d[8] = fz.x; d[9] = fz.y; d[10] = fz.z; d[11] = 0;
  d[12] = 0; d[13] = 0; d[14] = 0; d[15] = 1;
  return out.setFromMat4(fm);
}
