// 鎖童の「鎖と鉄球」（揺れもの。2026-12-04）。利用者が Tripo で作った模型に、tools/make_ball_chain.py が骨（seg0〜seg6・ball）を入れた物
//（assets/creatures/ball_chain.glb と .json）。
//   鎖の根もと（seg0 の頭）は、鎖童の左の足首の点（模型の socket_chain）にくっつく。そこから先の 8 つの点（鎖の節 7 つの先と鉄球の真ん中）を、
//   重さ・地面・摩擦で動かす（Verlet。マントの render/cape.js と同じ作り）。鉄球は重い（つなぎで動きにくい）。地面に着いた点は横に滑りにくい（引きずる）。
//   鎖童の技の間は、技ごとの動かし方（DRIVES）で鉄球を引っぱる（2026-12-05）：
//     spin＝腰が 1 回まわる間、体のまわりの円の上へ（まわる向きの少し後ろ。向きは足首の動きから測る。連擊 th_c1・th_c2・跳躍 th_leap・前の th_lunge）、
//     path＝鎖童の前・上の決まった道すじの上へ（縛鎖 th_bind＝蹴り上げて前の地面＝相手の足もとへ投げ、引き戻すまで留める・致命 th_crit＝後ろから頭の上を通して前へ叩きつける）
//     hold＝両手の真ん中へ（2026-12-06。鉄球を両手で持つ技：連擊 th_c1〜th_c3・4 段目 th_c4 の初め・擲球 th_throw の投げるまで・騎頸 th_ride の叩く間）。
//       1 つの技に hold と spin・path を並べて書ける（hold の秒の間は hold を先に見る）
//   跳ぶ技（擲球・騎頸）は体が浮く（fighter.lift）。地面と道すじの高さは、浮いた分を引いた地面から測る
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
// 振り回す（spin）：遅れる角度・円の大きさ（鎖の長さの割合）・持ち上がる高さ・1 歩ごとに引く割合
const SPIN = { lag: 40, reach: 0.85, lift: 0.35, pull: 0.45 };
// 道すじ（path）：1 歩ごとに引く割合
const PATH = { pull: 0.5 };
// 両手で持つ（hold）：1 歩ごとに引く割合（強く引く＝手から離れない）
const HOLD = { pull: 0.6 };
// 技ごとの動かし方（動きの名前 → 秒）。spin：腰がまわる秒（tools/characters/thrall_moves.py の spin_keys・creatures.json の th_lunge の spin と同じ）。
//   path：[秒, 前 m, 上 m] の並び（鎖童の地面の所から。鎖の付いた左へ少しずらす）。その間を、なめらかにつないで引く
//   hold：[始め, 終わり]（両手で持つ秒。tools/characters/thrall_moves.py の動きと同じ）
const DRIVES = {
  th_lunge: { spin: [0.55, 1.05] },
  th_spin: { spin: [0.26, 0.66] },
  th_spin_l: { spin: [0.26, 0.66] },
  th_leap: { spin: [1.04, 1.44] },
  th_bind: { path: [[0.74, -0.55, 0.30], [0.84, 0.35, 0.80], [0.92, 1.12, 0.12], [1.22, 1.12, 0.12], [1.40, 0.45, 0.10]] },
  th_crit: { path: [[0.60, -0.70, 0.35], [0.72, -0.45, 1.0], [0.82, 0.30, 1.35], [0.95, 0.95, 0.15], [1.30, 0.95, 0.15]] },
  // 2026-12-06：連擊 4 段（両手で持って振る。4 段目は頭の上から離して振り回す）・擲球（宙で投げつけ、鎖の伸びる所まで飛ばして前の地面へ）・騎頸（座って叩く）
  th_c1: { hold: [0.10, 0.74] },
  th_c2: { hold: [0.0, 0.70] },
  th_c3: { hold: [0.0, 0.66] },
  th_c4: { hold: [0.0, 0.14], spin: [0.26, 0.66] },
  th_throw: { hold: [0.10, 1.08], path: [[1.08, 0.2, 1.6], [1.16, 1.15, 1.0], [1.32, 1.15, 0.2], [1.60, 0.8, 0.1]] },
  th_ride: { hold: [0.20, 2.0] },
};
const SIDE = -0.1;   // 道すじを左（鎖の付いた足の側）へずらす m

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
  /** 今の技の動かし方：{ spin（0〜1。まわる所）} か { path（引っぱる先。世界）} か null */
  let turnSign = 1, prevAng = null;
  const pathAt = new pc.Vec3();
  // 手のひらの真ん中＝手首（手の骨）と中指の付け根の間
  const palms = ['R', 'L'].map((s) => [body.findByName(`${s}_Hand`), body.findByName(`${s}_Mid1`) || body.findByName(`${s}_Hand`)]);
  const hasHands = palms.every(([a, b]) => a && b);
  function driveNow() {
    const layer = body.anim?.baseLayer;
    const D = layer && fighter.alive ? DRIVES[layer.activeState] : null;
    if (!D) return null;
    const t = layer.activeStateCurrentTime;
    if (D.hold && hasHands && t >= D.hold[0] && t <= D.hold[1]) {
      // 両手の手のひらの真ん中
      pathAt.set(0, 0, 0);
      for (const [a, b] of palms) pathAt.add(a.getPosition()).add(b.getPosition());
      pathAt.mulScalar(0.25);
      return { hold: pathAt };
    }
    if (D.spin) {
      const u = (t - D.spin[0]) / (D.spin[1] - D.spin[0]);
      return u > 0 && u < 1.15 ? { spin: Math.min(1, u) } : null;
    }
    const P = D.path;
    if (!P || t < P[0][0] || t > P[P.length - 1][0]) return null;
    let i = 0;
    while (i < P.length - 2 && t > P[i + 1][0]) i++;
    const a = P[i], b = P[i + 1], k = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))), e = k * k * (3 - 2 * k);
    const f = a[1] + (b[1] - a[1]) * e, u = a[2] + (b[2] - a[2]) * e;
    // 鎖童の前と右（向きの角度は左回りが正・前は -z）
    const r = (fighter.yaw || 0) * Math.PI / 180, fx = -Math.sin(r), fz = -Math.cos(r), rx = Math.cos(r), rz = -Math.sin(r);
    const o = root.getPosition(), ground = o.y - (fighter.lift || 0);
    pathAt.set(o.x + fx * f + rx * SIDE, ground + meta.ballR + u, o.z + fz * f + rz * SIDE);
    return { path: pathAt };
  }
  /** 足首が腰のまわりをまわる向き（上から見て。1 か -1）を測る：振り回す鉄球を、その少し後ろへ遅らせる */
  function measureTurn() {
    if (!hipBone) return;
    hip.copy(hipBone.getPosition());
    const ang = Math.atan2(now.x - hip.x, now.z - hip.z);
    if (prevAng !== null) {
      let d = ang - prevAng;
      if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
      if (Math.abs(d) > 0.01) turnSign = d > 0 ? 1 : -1;
    }
    prevAng = ang;
  }
  function step(h, floor, drive) {
    const spin = drive && drive.spin !== undefined ? drive.spin : null;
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
        const lag = -turnSign * SPIN.lag * Math.PI / 180, c = Math.cos(lag), s = Math.sin(lag);
        const dx = _v.x * c + _v.z * s, dz = -_v.x * s + _v.z * c;   // まわる向きと逆へ lag だけ回す（遅れて付いてくる）
        const R = r0 + SPIN.reach * (meta.length + lens[N - 2]);
        const w = Math.sin(Math.PI * Math.min(1, spin));
        target.set(hip.x + dx * R, floor + meta.ballR + SPIN.lift * w, hip.z + dz * R);
        p[N - 1].lerp(p[N - 1], target, SPIN.pull * w);
      }
    }
    if (drive?.path) p[N - 1].lerp(p[N - 1], drive.path, PATH.pull);   // 決まった道すじ（縛鎖・致命）
    if (drive?.hold) { p[N - 1].lerp(p[N - 1], drive.hold, HOLD.pull); prev[N - 1].lerp(prev[N - 1], p[N - 1], HOLD.pull); }   // 両手で持つ（手と一緒に動く。揺れを残さない）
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
      const floor = root.getPosition().y - (fighter.lift || 0);   // 跳んで浮いている間も、地面は足もとの地面
      const drive = driveNow();
      if (drive?.spin !== undefined) measureTurn(); else prevAng = null;
      acc += Math.min(dt, 0.1);
      const n = Math.min(6, Math.floor(acc / SIM.step));
      acc -= n * SIM.step;
      for (let i = 0; i < n; i++) { anchor.lerp(last, now, (i + 1) / n); step(SIM.step, floor, drive); }
      if (n > 0) last.copy(now);
      p[0].copy(last);
      apply();
    },
    reset,
    destroy() { ent.destroy(); },
  };
}
