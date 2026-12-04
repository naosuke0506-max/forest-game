// 鎖童の「鎖と鉄球」（揺れもの。2026-12-04）。利用者が Tripo で作った模型に、tools/make_ball_chain.py が骨（seg0〜seg6・ball）を入れた物
//（assets/creatures/ball_chain.glb と .json）。
//   鎖の根もと（seg0 の頭）は、鎖童の左の足首の点（模型の socket_chain）にくっつく。そこから先の 8 つの点（鎖の節 7 つの先と鉄球の真ん中）を、
//   重さ・地面・摩擦で動かす（Verlet。マントの render/cape.js と同じ作り）。鉄球は重い（つなぎで動きにくい）。地面に着いた点は横に滑りにくい（引きずる）。
//   鎖童の攻撃（th_lunge。腰を 1 回まわす）の間は、まわる向きへ鉄球を振り回す（腰がまわる間だけ、体のまわりの円の上へ引っぱる）。
//   大きさは世界の m のまま（鎖 約 0.9 m・鉄球の直径 約 0.29 m）。体の大きさ（size）では縮めない
//   重さ：描画命令 1（影を落とすともう 1）・約 3700 三角形・質感の画像 512
import * as pc from 'playcanvas';
import { BUILD } from '../version.js';

let loading = null;
/** 鎖と鉄球の模型と情報を読み込む（1 回だけ。読めなければ null） */
export function loadBallChain(app) {
  if (!loading) {
    const glb = new Promise((resolve) => {
      const asset = new pc.Asset('ball-chain', 'container', { url: `assets/creatures/ball_chain.glb?v=${BUILD}` });
      asset.once('load', () => resolve(asset));
      asset.once('error', (err) => { console.warn('鎖と鉄球の模型:', err); resolve(null); });
      app.assets.add(asset);
      app.assets.load(asset);
    });
    const meta = fetch(`assets/creatures/ball_chain.json?v=${BUILD}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    loading = Promise.all([glb, meta]).then(([asset, meta]) => (asset && meta ? { asset, meta } : null));
  }
  return loading;
}

// 揺れの数
const SIM = {
  gravity: 9.8,
  damping: 0.02,     // 1 歩ごとに揺れを弱める割合
  friction: 0.55,    // 地面に着いた点の、横の速さを 1 歩ごとに弱める割合（引きずる）
  ballMass: 4,       // 鉄球の重さ（鎖の節の何倍か。つなぎで動きにくい）
  linkR: 0.018,      // 鎖の節の太さの半分（地面からこれだけ上）
  iterations: 6,
  step: 1 / 60,
};
// 攻撃（th_lunge）で振り回す：動きの中の腰がまわる秒（tools/characters/creatures.json の spin と同じ）・遅れる角度・円の大きさ・持ち上がる高さ
const SPIN = { clip: 'th_lunge', from: 0.55, to: 1.05, lag: 40, reach: 0.85, lift: 0.35, pull: 0.45 };

const _v = new pc.Vec3(), _v2 = new pc.Vec3(), _q = new pc.Quat(), _q2 = new pc.Quat();

/**
 * @param {pc.Entity} root 鎖童の見た目の根（地面の所。大きさ size が付いている）
 * @param {pc.Entity} body 鎖童の模型（socket_chain・動きの層を読む）
 * @param {{asset, meta}} data loadBallChain の返り
 * @param {number} size 体の大きさの倍率（root の大きさ。鎖は縮めないので打ち消す）
 * @param {object} fighter 鎖童の記録（向き yaw：初めに鎖を後ろへ寝かせる）
 * @returns {{ update(dt), reset(), destroy() }}
 */
export function createBallChain(root, body, data, size, fighter) {
  const { asset, meta } = data;
  const socket = body.findByName('socket_chain');
  const ent = asset.resource.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
  ent.setLocalScale(1 / size, 1 / size, 1 / size);   // 世界で大きさ 1（骨の世界の行列で形が決まるので、縮めない）
  root.addChild(ent);
  let skin = null;
  for (const r of ent.findComponents('render')) for (const mi of r.meshInstances) if (mi.skinInstance) skin = mi.skinInstance.skin;
  const bones = meta.bones.map((n) => ent.findByName(n));
  if (!socket || !skin || bones.some((b) => !b)) {
    console.warn('鎖と鉄球：骨か足首の点が見つからない');
    ent.destroy();
    return { update() {}, reset() {}, destroy() {} };
  }
  // 休みの姿（模型の空間）：点（鎖の節の頭 8 つ＋鉄球の真ん中）・骨の休みの回転と向き
  const rest = [...meta.points.map((p) => new pc.Vec3(...p)), new pc.Vec3(0, -meta.ballAt, 0)];
  const N = rest.length;   // 9
  const lens = rest.slice(0, -1).map((p, i) => p.distance(rest[i + 1]));
  const rots = meta.bones.map((n) => {
    const i = skin.boneNames.indexOf(n);
    return new pc.Quat().setFromMat4(new pc.Mat4().copy(skin.inverseBindPose[i]).invert());
  });
  const dirs = rest.slice(0, -1).map((p, i) => new pc.Vec3().sub2(rest[i + 1], p).normalize());
  const inv = rest.map((_, i) => (i === 0 ? 0 : i === N - 1 ? 1 / SIM.ballMass : 1));   // つなぎで動く割合（根もとは動かない）
  const p = rest.map(() => new pc.Vec3()), prev = rest.map(() => new pc.Vec3());
  let ready = false, acc = 0;
  const anchor = new pc.Vec3(), hip = new pc.Vec3(), target = new pc.Vec3();
  const now = new pc.Vec3(), last = new pc.Vec3();   // 足首の今の所・前のフレームの所（1 フレームを何歩かに分けるとき、足首も歩ごとに進める）
  const hipBone = body.findByName('Hip');

  /** 地面に寝かせた形から始める（足首から後ろへまっすぐ） */
  function reset() {
    anchor.copy(socket.getPosition());   // 世界（getPosition は引数を取らない。返す値は使い回されるので写す）
    last.copy(anchor);
    const floor = root.getPosition().y;
    const a = (fighter.yaw || 0) * Math.PI / 180, bx = Math.sin(a), bz = Math.cos(a);   // 後ろの向き
    let d = 0;
    for (let i = 0; i < N; i++) {
      if (i > 0) d += lens[i - 1];
      const y = i === 0 ? anchor.y : floor + (i === N - 1 ? meta.ballR : SIM.linkR);
      p[i].set(anchor.x + bx * d, y, anchor.z + bz * d);
      prev[i].copy(p[i]);
    }
    ready = true;
  }
  /** 攻撃で振り回す強さ（0〜1）と、まわる所（0〜1）。まわっていなければ null */
  function spinNow() {
    const layer = body.anim?.baseLayer;
    if (!layer || layer.activeState !== SPIN.clip || !fighter.alive) return null;
    const u = (layer.activeStateCurrentTime - SPIN.from) / (SPIN.to - SPIN.from);
    return u > 0 && u < 1.15 ? Math.min(1, u) : null;
  }
  function step(h, floor, spin) {
    const g = SIM.gravity * h * h, k = 1 - SIM.damping;
    for (let i = 1; i < N; i++) {
      _v.sub2(p[i], prev[i]).mulScalar(k);
      prev[i].copy(p[i]);
      p[i].add(_v); p[i].y -= g;
    }
    // 振り回す：腰から足首の向きを、まわる向き（上から見て左まわり）と逆へ少し遅らせた向きの、円の上へ鉄球を引っぱる
    if (spin !== null && hipBone) {
      hip.copy(hipBone.getPosition());
      _v.set(anchor.x - hip.x, 0, anchor.z - hip.z);
      const r0 = _v.length();
      if (r0 > 1e-3) {
        _v.mulScalar(1 / r0);
        const lag = -SPIN.lag * Math.PI / 180, c = Math.cos(lag), s = Math.sin(lag);
        const dx = _v.x * c + _v.z * s, dz = -_v.x * s + _v.z * c;   // +Y まわりに lag 回す
        const R = r0 + SPIN.reach * (meta.length + lens[N - 2]);
        const w = Math.sin(Math.PI * Math.min(1, spin));
        target.set(hip.x + dx * R, floor + meta.ballR + SPIN.lift * w, hip.z + dz * R);
        p[N - 1].lerp(p[N - 1], target, SPIN.pull * w);
      }
    }
    for (let it = 0; it < SIM.iterations; it++) {
      p[0].copy(anchor);
      for (let i = 0; i < N - 1; i++) {
        const a = p[i], b = p[i + 1], wa = inv[i], wb = inv[i + 1];
        if (wa + wb === 0) continue;
        _v.sub2(b, a);
        const d = _v.length() || 1e-6;
        _v.mulScalar((d - lens[i]) / d / (wa + wb));
        a.add(_v2.copy(_v).mulScalar(wa));
        b.sub(_v.mulScalar(wb));
      }
      // 地面より上へ。着いた点は横に滑りにくい
      for (let i = 1; i < N; i++) {
        const fy = floor + (i === N - 1 ? meta.ballR : SIM.linkR);
        if (p[i].y < fy) {
          p[i].y = fy;
          if (it === 0) { prev[i].x += (p[i].x - prev[i].x) * SIM.friction; prev[i].z += (p[i].z - prev[i].z) * SIM.friction; }
        }
      }
    }
  }
  /** 骨を点に合わせる（骨 i は点 i から点 i+1 へ向く） */
  function apply() {
    for (let i = 0; i < bones.length; i++) {
      _v.sub2(p[i + 1], p[i]).normalize();
      _q.setFromDirections(dirs[i], _v);
      _q2.copy(_q).mul(rots[i]);
      bones[i].setPosition(p[i]);
      bones[i].setRotation(_q2);
    }
  }

  return {
    /** 毎フレーム（体の動きを進めた後に） */
    update(dt) {
      if (!root.enabled) return;
      now.copy(socket.getPosition());
      // 初めて・遠くへ飛んだ（出た・天坑に落ちた）：寝かせた形から
      if (!ready || now.distance(last) > 1.5) reset();
      const floor = root.getPosition().y;
      const spin = spinNow();
      acc += Math.min(dt, 0.1);
      const n = Math.min(6, Math.floor(acc / SIM.step));
      acc -= n * SIM.step;
      for (let i = 0; i < n; i++) { anchor.lerp(last, now, (i + 1) / n); step(SIM.step, floor, spin); }
      if (n > 0) last.copy(now);
      p[0].copy(last);
      apply();
    },
    reset,
    destroy() { ent.destroy(); },
  };
}
