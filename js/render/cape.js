// 英雄のマント（揺れもの。2026-12-01。利用者が Tripo で作ったマントを、tools/characters/build_cape.py で体に合わせて骨の鎖を入れた物）。
//   マントの首の輪と肩は、キャラの背骨の骨（Spine02）にくっついて動く。下は骨の鎖を、重さと揺れで動かす（Verlet）。
//   腰に巻く布（2026-12-02。天翔弓聖の燕尾・天啓聖者の前垂れと後ろ垂れ）は、帯が腰の骨（Hip）にくっつく（どの骨かは json の anchor）。
//   wrap（体をぐるりと囲む布）は、一番後ろの向きの鎖と一番前の向きの鎖の間もつなぐ
//   鎖の点は、体の筒（腰〜胸・胸〜首・太もも・すね・足・上腕。太さは build_cape.py が体の形から測った）の外へ押し出すので、体にめり込みにくい。
//   点と点の間（鎖の区間・となりの鎖の間の横の線と四角）も押し出す（2026-12-02。走って蹴り上げた足が布の間から出たため）。
//   動いている体の「休みの形」（背骨に付いたままの形）へも少し引き戻して、形が崩れすぎないようにする。
//   遠く（SIM.far m より先）のマントは揺らさず、休みの形のまま背骨に付ける（軽くするため）。
//   重さ：マント 1 枚＝描画命令 1（影を落とすともう 1）・約 4000 三角形・質感の画像 1024
import * as pc from 'playcanvas';
import { BUILD } from '../version.js';

const cache = new Map();
/** マントの模型と情報を読み込む（無いキャラは null） */
export function loadCape(app, id) {
  if (!cache.has(id)) {
    const glb = new Promise((resolve) => {
      const asset = new pc.Asset(`cape-${id}`, 'container', { url: `assets/capes/${id}.glb?v=${BUILD}` });
      asset.once('load', () => resolve(asset));
      asset.once('error', (err) => { console.warn(`マントの模型 ${id}:`, err); resolve(null); });
      app.assets.add(asset);
      app.assets.load(asset);
    });
    const meta = fetch(`assets/capes/${id}.json?v=${BUILD}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    cache.set(id, Promise.all([glb, meta]).then(([asset, meta]) => (asset && meta ? { asset, meta } : null)));
  }
  return cache.get(id);
}

// 揺れの数（マントの json の sim で上書きできる）
const SIM = {
  gravity: 9.8,     // 重さ（m/秒²）
  damping: 0.10,    // 1 歩ごとに、体に対する揺れを弱める割合（体と一緒に進む分は弱めない）
  air: 0.032,       // 1 歩ごとに、空気に押されて遅れる割合（走る 4.5 m/秒で、真下から 45° ほど後ろへなびく。
                    //   前は揺れと一緒に弱めていて、走ると肩の高さまで吹き上がった。2026-12-27：0.02（30°）→ 0.032。利用者の指示「ひらりと躍動感」）
  stiff: 0.06,      // 休みの形へ引き戻す強さ（1 歩ごと）
  iterations: 3,    // つなぎと押し出しを繰り返す回数
  margin: 0.045,    // 体の筒の外へ、さらに空ける（m。2026-12-27：0.035 → 0.045）
  follow: 0.8,      // 体が回った分のうち、マントも一緒に回す割合（2026-12-22。0 だと向きを変えるたびに横へ大きく振れた）
  swing: 55,        // 休みの形の向きから、これより開かない（度）
  side: 32,         // 横へは、これより振れない（度。走りながら向きを変えると、翼のように横へ突き出た）
  bend: 0.9,        // 鎖の 1 つおきの点の間が、休みのこの割合より縮まない（鋭く折れない。2026-12-27：0.85 → 0.9）
  // はためき（2026-12-27。利用者の指示「ひらりと躍動感が欲しい。ザ・マントって感じ」）：上から裾へ進む波で、布を体の外向きに押す（m/秒²）。
  //   走る速さ（4.5 m/秒で run を全部）で強くなり、裾ほど大きい。freq は波の速さ（ラジアン/秒）、wave は 1 つ下の点への遅れ（ラジアン）
  flutter: { idle: 1.2, run: 5.5, freq: 7.5, wave: 1.5 },
  // 布をひとまとまりに（2026-12-27）：1 回ごとに、休みの形からのずれを、となりの鎖のずれの平均へこの割合だけ寄せる
  //   （となり同士がばらばらに動くと、間の布が伸び縮みしてよじれ、紙くずのように見えた）
  sheet: 0.4,
  // 横・前へ回り込む鎖（首のまわりの向き sideFrom〜sideTo 度で 0 → 1）は、肩の布なので体に沿わせる：休みの形へ強く戻し、開く角を小さく、はためきを弱く
  //   （2026-12-27：巖嶽槍王の ±110° の鎖が腕と胸の前で暴れて、腕が布を突き抜け、紙くずのように見えた）
  sideFrom: 60, sideTo: 100, sideStiff: 0.22, sideSwing: 22, sideSide: 10,
  far: 40,          // これより遠いマントは揺らさない（m）
  step: 1 / 60,     // 1 歩の長さ（秒）
};

const _m = new pc.Mat4(), _m2 = new pc.Mat4(), _q = new pc.Quat(), _q2 = new pc.Quat(), _v = new pc.Vec3(), _v2 = new pc.Vec3(), _v3 = new pc.Vec3();
const _a = new pc.Vec3(), _b = new pc.Vec3(), _s1 = new pc.Vec3(), _s2 = new pc.Vec3(), _s3 = new pc.Vec3(), _nk = new pc.Vec3();

/**
 * @param {pc.Entity} body キャラの模型（instantiateRenderEntity した物。大きさ・向きを付けた所）
 * @param {{asset, meta}} cape loadCape の返り
 * @param {number} scale キャラの模型の縮尺（character の meta.scale）
 * @returns {{ entity, update(dt, camPos), reset(), setVisible(v), materials }}
 */
export function createCape(body, cape, scale) {
  const { asset, meta } = cape;
  const S = { ...SIM, ...(meta.sim || {}) };
  const ent = asset.resource.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
  body.addChild(ent);
  const materials = [];
  let capeMi = null;
  for (const r of ent.findComponents('render')) {
    for (const mi of r.meshInstances) {
      const m = mi.material.clone();
      m.cull = pc.CULLFACE_NONE;   // 布の裏も見える
      m.update();
      mi.material = m;
      materials.push(m);
      if (mi.skinInstance) capeMi = mi;
    }
  }
  const skinOf = (root) => {
    for (const r of root.findComponents('render')) for (const mi of r.meshInstances) if (mi.skinInstance) return mi.skinInstance.skin;
    return null;
  };
  const capeSkin = capeMi?.skinInstance?.skin, bodySkin = skinOf(body);
  const anchorBone = ent.findByName('cape_anchor'), spine = body.findByName(meta.anchor || 'Spine02');
  if (!capeSkin || !bodySkin || !anchorBone || !spine) {
    console.warn('マント：骨が見つからない');
    return { entity: ent, update() {}, reset() {}, setVisible(v) { ent.enabled = v; }, materials };
  }
  // 休みの姿勢（模型の空間）：骨の行列 ＝ 逆の結び付けの行列の逆
  const bind = (skin, name) => {
    const i = skin.boneNames.indexOf(name);
    return i < 0 ? null : new pc.Mat4().copy(skin.inverseBindPose[i]).invert();
  };
  const bSpine = bind(bodySkin, spine.name), bAnchor = bind(capeSkin, 'cape_anchor');
  // 背骨 → マントの首の根もと（背骨の空間で）
  const offset = new pc.Mat4().copy(bSpine).invert().mul(bAnchor);
  const anchorInv = new pc.Mat4().copy(bAnchor).invert();
  // 鎖：骨と、首の根もとの空間での点・骨の休みの回転
  const chains = meta.chains.map((names, ci) => {
    const bones = names.map((n) => ent.findByName(n));
    const pts = meta.points[ci].map((p) => anchorInv.transformPoint(new pc.Vec3(...p), new pc.Vec3()));
    const rots = names.map((n) => { const m = new pc.Mat4().copy(anchorInv).mul(bind(capeSkin, n)); return new pc.Quat().setFromMat4(m); });
    const dirs = pts.slice(0, -1).map((p, j) => new pc.Vec3().sub2(pts[j + 1], p).normalize());
    const lens = pts.slice(0, -1).map((p, j) => p.distance(pts[j + 1]) * scale);
    const bends = pts.map((p, j) => (j > 0 && j + 1 < pts.length ? pts[j - 1].distance(pts[j + 1]) * scale : 0));
    return { bones, pts, rots, dirs, lens, bends, p: pts.map(() => new pc.Vec3()), prev: pts.map(() => new pc.Vec3()), rest: pts.map(() => new pc.Vec3()), sh: pts.map(() => new pc.Vec3()) };
  });
  // 鎖ごとの硬さ・開く角（横・前へ回り込む鎖ほど体に沿わせる）
  const deg = Math.PI / 180;
  chains.forEach((c, ci) => {
    const t = Math.abs(meta.thetas[ci] ?? 0), w = Math.min(1, Math.max(0, (t - S.sideFrom) / Math.max(1, S.sideTo - S.sideFrom)));
    const sw = (S.swing + (S.sideSwing - S.swing) * w) * deg, sd = (S.side + (S.sideSide - S.side) * w) * deg;
    c.side = w; c.stiff = S.stiff + (S.sideStiff - S.stiff) * w;
    c.cosSwing = Math.cos(sw); c.sinSwing = Math.sin(sw); c.sinSide = Math.sin(sd);
    c.flut = 1 - 0.75 * w; c.phase = ci * 0.9;
  });
  // 鎖のとなり同士（向きの順）：同じ段の点の、休みの間の長さ
  const order = meta.thetas.map((t, i) => [t, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  // 布の横の向き（骨の向きを布の面に沿わせる。2026-12-27）：となりの鎖（向きの順で左右）。端の鎖は自分を使う
  order.forEach((ci, k) => {
    const c = chains[ci];
    c.nL = chains[order[k - 1] ?? (meta.wrap ? order[order.length - 1] : ci)];
    c.nR = chains[order[k + 1] ?? (meta.wrap ? order[0] : ci)];
    if (c.nL === c && c.nR === c) c.nL = c.nR = null;
    // 休みの形での、骨 j の横の向き（首の根もとの空間）
    c.lat0 = c.dirs.map((_, j) => (c.nL ? latOf(c, j, 'pts', new pc.Vec3()) : null));
  });
  /** 鎖 c の骨 j（点 j → j+1）の所の、布の横の向き（左のとなり → 右のとなり。key は 'pts'＝休み・'p'＝今） */
  function latOf(c, j, key, out) {
    const at = (ch, i, o) => o.copy(ch[key][Math.min(i, ch[key].length - 1)]);
    at(c.nR, j, _s1).add(at(c.nR, j + 1, _s2)); at(c.nL, j, _s2); _s1.sub(_s2); at(c.nL, j + 1, _s2); _s1.sub(_s2);
    return out.copy(_s1);
  }
  const pairs = [];
  for (let k = 0; k + 1 < order.length; k++) {
    const A = chains[order[k]], B = chains[order[k + 1]];
    for (let j = 1; j < Math.min(A.pts.length, B.pts.length); j++) pairs.push({ A, B, j, len: A.pts[j].distance(B.pts[j]) * scale });
  }
  if (meta.wrap && order.length > 2) {   // ぐるりと囲む布：最後と最初の鎖もつなぐ
    const A = chains[order[order.length - 1]], B = chains[order[0]];
    for (let j = 1; j < Math.min(A.pts.length, B.pts.length); j++) pairs.push({ A, B, j, len: A.pts[j].distance(B.pts[j]) * scale });
  }
  // 横の向き（首の根もとの空間）：左（−90° に一番近い鎖）の根もと → 右（+90° に一番近い鎖）の根もと
  const nearest = (t) => meta.thetas.reduce((bi, v, i) => (Math.abs(v - t) < Math.abs(meta.thetas[bi] - t) ? i : bi), 0);
  const latL = new pc.Vec3().sub2(chains[nearest(90)].pts[0], chains[nearest(-90)].pts[0]);
  if (latL.length() < 1e-6) latL.set(1, 0, 0);
  latL.normalize();
  const latW = new pc.Vec3();
  // 体の筒（キャラの骨）
  const caps = (meta.capsules || []).map((c) => ({ a: body.findByName(c.a), b: body.findByName(c.b), r: c.r * scale })).filter((c) => c.a && c.b);
  // 足（足首 → つま先）の筒も足す（2026-12-02。腰の布の裾は足首の高さなので、走って後ろへ蹴り上げた足が布から出た）。太さはすねと同じ
  for (const side of ['L', 'R']) {
    const calf = caps.find((c) => c.a.name === `${side}_Calf`), foot = body.findByName(`${side}_Foot`), toe = body.findByName(`${side}_ToeBase`);
    if (calf && foot && toe) caps.push({ a: foot, b: toe, r: calf.r });
    // 前腕（肘 → 手首）の筒も足す（2026-12-27。腕を後ろへ振ると、前腕が横の布を突き抜けた）。太さは上腕の 8 割
    const up = caps.find((c) => c.a.name === `${side}_Upperarm`), fore = body.findByName(`${side}_Forearm`), hand = body.findByName(`${side}_Hand`);
    if (up && fore && hand) caps.push({ a: fore, b: hand, r: up.r * 0.8 });
  }
  for (const cp of caps) cp.torso = /^(Hip|Spine|Neck)/.test(cp.a.name);   // 胴の筒（マントの付け根と一緒に動く）
  for (const cp of caps) cp.arm = /_(Upperarm|Forearm)$/.test(cp.a.name);   // 腕の筒（肩の点は休みの形より内へ押さない）
  const NC = caps.length, SHOULDER = 1;   // SHOULDER：腕の筒でも休みの形より内へ押さない、鎖の上からの点の番号（肩の布）
  for (const c of chains) c.rd = new Float32Array(c.pts.length * NC);   // 休みの点の、胴の筒の軸からの離れ

  const anchorW = new pc.Mat4(), anchorQ = new pc.Quat();
  let ready = false, acc = 0, lastYaw = null, clock = 0, speed = 0;   // clock：はためきの秒・speed：体の進む速さ（m/秒。なめらかにした物）
  const lastAnchor = new pc.Vec3();
  const frameMove = new pc.Vec3(), bodyStep = new pc.Vec3(), shift = new pc.Vec3();   // このフレームで首の根もとが進んだ分・1 歩で進む分・まだ進んでいない分

  function computeAnchor() {
    anchorW.copy(spine.getWorldTransform()).mul(offset);
    anchorQ.setFromMat4(anchorW);
  }
  /** 休みの形（世界）。back：首の根もとをこれだけ戻した所で（1 フレームを何歩かに分けて揺らすとき、体の進みも歩ごとに分ける） */
  function restWorld(back = null) {
    for (const c of chains) for (let j = 0; j < c.pts.length; j++) {
      anchorW.transformPoint(c.pts[j], c.rest[j]);
      if (back) c.rest[j].sub(back);
    }
  }
  function reset() {
    computeAnchor(); restWorld();
    for (const c of chains) for (let j = 0; j < c.pts.length; j++) { c.p[j].copy(c.rest[j]); c.prev[j].copy(c.rest[j]); }
    anchorW.getTranslation(lastAnchor);
    lastYaw = yawNow();
    ready = true;
  }
  /** 体の横の向き（水平）の角度（ラジアン）。横の向きが立っている（寝転んだ）時は null */
  function yawNow() {
    anchorQ.transformVector(latL, _v3);
    return Math.hypot(_v3.x, _v3.z) > 0.3 ? Math.atan2(_v3.x, _v3.z) : null;
  }
  /**
   * 体が左右に回った分（このフレーム）の S.follow の割合だけ、鎖の点も首の根もとを通る縦の軸のまわりに回す（2026-12-22）。
   * 体に対する揺れの速さは、回しても同じ（前の位置も一緒に回す）。前かがみ・反り（縦の回り）は回さない（回すと、マントの裾が脚の中へ入った）
   */
  function followTurn() {
    const y = yawNow();
    if (y == null || lastYaw == null || S.follow <= 0) { lastYaw = y; return; }
    let d = y - lastYaw;
    lastYaw = y;
    d = Math.atan2(Math.sin(d), Math.cos(d)) * S.follow;
    if (Math.abs(d) < 1e-5) return;
    const cs = Math.cos(d), sn = Math.sin(d);
    for (const c of chains) for (let j = 1; j < c.p.length; j++) {
      for (const q of [c.p[j], c.prev[j]]) {
        const x = q.x - lastAnchor.x, z = q.z - lastAnchor.z;
        q.x = lastAnchor.x + x * cs + z * sn; q.z = lastAnchor.z - x * sn + z * cs;
      }
    }
  }
  /**
   * 鎖が、休みの形の向きから開きすぎない・横へ振れすぎない（2026-12-22。利用者の指示「マントがグニャグニャになる」）。
   * 根もと（点 0）から見た鎖の向き（点の平均）で、横の向きの差を sin(side) まで、休みの向きとの角を swing までにする。
   * 2026-12-27：前は点ごとに向きを直していて、点ごとに違う向きへ曲がり、布が紙くずのように折れた。今は鎖ごと（形を変えずに）根もとのまわりに回す
   */
  function limitSwing() {
    for (const c of chains) {
      const p0 = c.p[0], r0 = c.rest[0];
      _a.set(0, 0, 0); _b.set(0, 0, 0);
      for (let j = 1; j < c.p.length; j++) { _a.add(c.p[j]).sub(p0); _b.add(c.rest[j]).sub(r0); }
      const L = _a.length(), Lr = _b.length();
      if (L < 1e-6 || Lr < 1e-6) continue;
      _a.mulScalar(1 / L); _b.mulScalar(1 / Lr);
      _s3.copy(_a);   // 直す前の向き
      const ex = _a.dot(latW) - _b.dot(latW);
      if (Math.abs(ex) > c.sinSide) { _a.sub(_v.copy(latW).mulScalar(ex - Math.sign(ex) * c.sinSide)); _a.normalize(); }
      const cs = _a.dot(_b);
      if (cs < c.cosSwing) {
        _a.sub(_v.copy(_b).mulScalar(cs));
        const pl = _a.length();
        if (pl > 1e-6) _a.mulScalar(c.sinSwing / pl).add(_v.copy(_b).mulScalar(c.cosSwing)); else _a.copy(_b);
      }
      if (_a.dot(_s3) > 0.99999) continue;
      _q.setFromDirections(_s3, _a);
      for (let j = 1; j < c.p.length; j++) { _v.sub2(c.p[j], p0); _q.transformVector(_v, _v); c.p[j].copy(p0).add(_v); }
    }
  }
  /** 休みの形からのずれを、となりの鎖（同じ段）のずれの平均へ S.sheet だけ寄せる（みな一度に計算してから動かす） */
  function sheetSmooth() {
    const k = S.sheet;
    if (!(k > 0)) return;
    for (const c of chains) {
      if (!c.nL) continue;
      const L = c.nL, R = c.nR;
      for (let j = 1; j < c.p.length; j++) {
        const jl = Math.min(j, L.p.length - 1), jr = Math.min(j, R.p.length - 1);
        _a.sub2(L.p[jl], L.rest[jl]); _b.sub2(R.p[jr], R.rest[jr]); _a.add(_b).mulScalar(0.5);
        _v.sub2(c.p[j], c.rest[j]);
        c.sh[j].copy(_v).add(_a.sub(_v).mulScalar(k * (1 - 0.8 * c.side)));   // 横・前の鎖は、後ろの鎖に引かれすぎない（腕の向こうへ回らない）
      }
    }
    for (const c of chains) {
      if (!c.nL) continue;
      for (let j = 1; j < c.p.length; j++) c.p[j].copy(c.rest[j]).add(c.sh[j]);
    }
  }
  /** 点 p を、筒（a → b、太さ r）の外へ押し出す */
  function pushOut(p, a, b, r) {
    _v.sub2(b, a);
    const l2 = _v.lengthSq() || 1e-6;
    const t = Math.max(0, Math.min(1, _v2.sub2(p, a).dot(_v) / l2));
    _v3.copy(a).add(_v.mulScalar(t));
    _v2.sub2(p, _v3);
    const d = _v2.length();
    if (d < r && d > 1e-6) p.copy(_v3).add(_v2.mulScalar(r / d));
  }
  /** 点と筒の軸の距離 */
  function axisDist(p, a, b) {
    _v.sub2(b, a);
    const t = Math.max(0, Math.min(1, _v2.sub2(p, a).dot(_v) / (_v.lengthSq() || 1e-6)));
    return _v3.copy(a).add(_v.mulScalar(t)).distance(p);
  }
  /**
   * 鎖の 1 区間（点 p0 → p1）が筒を横切っていたら、区間ごと外へ押す（2026-12-02）。点だけを外へ出すと、点と点の間の布を、すねが突き抜けた。
   * 両端とも筒の外にある時だけ（首の輪・腰の帯の根もとは筒の中にあることがあり、その区間を押すとマントが体から浮く）。
   * fixed0：p0 が根もと（動かせない）
   */
  function pushSeg(p0, p1, a, b, r, fixed0) {
    _s1.sub2(p1, p0); _s2.sub2(b, a); _s3.sub2(p0, a);
    const A = _s1.lengthSq(), E = _s2.lengthSq();
    if (A < 1e-8 || E < 1e-8) return;
    const Bd = _s1.dot(_s2), C = _s1.dot(_s3), F = _s2.dot(_s3), den = A * E - Bd * Bd;
    const cl = (x) => Math.max(0, Math.min(1, x));
    let s = den > 1e-9 ? cl((Bd * F - C * E) / den) : 0;
    let t = (Bd * s + F) / E;
    if (t < 0) { t = 0; s = cl(-C / A); } else if (t > 1) { t = 1; s = cl((Bd - C) / A); }
    if (s < 0.05 || s > 0.95) return;   // 端に近い所は、点の押し出しに任せる
    _s1.mulScalar(s).add(p0);           // 区間の一番近い所
    _s2.mulScalar(t).add(a);            // 軸の一番近い所
    _s3.sub2(_s1, _s2);
    const d = _s3.length();
    if (d >= r || d < 1e-6) return;
    if (axisDist(p0, a, b) < r || axisDist(p1, a, b) < r) return;
    _s3.mulScalar((r - d) / d);         // 区間の一番近い所を、これだけ外へ動かしたい
    if (fixed0) { p1.add(_s3.mulScalar(Math.min(1 / s, 2))); return; }
    const w = 1 / ((1 - s) * (1 - s) + s * s);
    p0.add(_v.copy(_s3).mulScalar((1 - s) * w)); p1.add(_s3.mulScalar(s * w));
  }
  /**
   * となりの鎖の間の布（4 つの点で囲んだ四角）の真ん中が筒の中なら、四角ごと外へ押す（2026-12-02）。
   * 鎖と鎖の間は 30° 空いているので、走って後ろへ蹴り上げた足が、鎖の間の布から出た。
   * fixedTop：上の 2 点が根もと（動かせない。その時は下の 2 点を 2 倍動かす＝真ん中が同じだけ動く）
   */
  function pushQuad(a0, b0, a1, b1, a, b, r, fixedTop) {
    _s1.copy(a0).add(b0).add(a1).add(b1).mulScalar(0.25);
    const d = axisDist(_s1, a, b);   // _v3 に軸の一番近い所
    if (d >= r || d < 1e-6) return;
    if (axisDist(a1, a, b) < r || axisDist(b1, a, b) < r) return;   // 下の 2 点は、点の押し出しの後なら外にある
    if (!fixedTop && (axisDist(a0, a, b) < r || axisDist(b0, a, b) < r)) return;
    axisDist(_s1, a, b);
    _s2.sub2(_s1, _v3).mulScalar((r - d) / d);
    if (fixedTop) { _s2.mulScalar(2); a1.add(_s2); b1.add(_s2); return; }
    a0.add(_s2); b0.add(_s2); a1.add(_s2); b1.add(_s2);
  }
  /** 1 歩。back：首の根もとの、このフレームでまだ進んでいない分 */
  function step(h, floorY, back) {
    restWorld(back);
    // 休みの形の点が、筒の軸からどれだけ離れているか（押し出しの下限に使う。腕・脚の筒は肩の点だけ）
    for (let ci = 0; ci < caps.length; ci++) {
      const cp = caps[ci], last = cp.torso ? Infinity : cp.arm ? SHOULDER : -1;
      _a.copy(cp.a.getPosition()).sub(back); _b.copy(cp.b.getPosition()).sub(back);
      for (const c of chains) for (let j = 0; j < c.p.length && j <= last; j++) c.rd[j * NC + ci] = axisDist(c.rest[j], _a, _b);
    }
    clock = (clock + h) % 6283.1853;
    const g = S.gravity * h * h, k = 1 - S.damping, ka = 1 - S.air, F = S.flutter;
    // はためきの強さ（m/秒²）：止まっていても少し、走るほど強く
    const fl = (F.idle + F.run * Math.min(1, speed / 4.5)) * h * h;
    anchorW.getTranslation(_nk).sub(back);   // 首の根もと（この歩の所）
    for (const c of chains) {
      c.p[0].copy(c.rest[0]); c.prev[0].copy(c.rest[0]);
      const n = c.p.length - 1;
      for (let j = 1; j < c.p.length; j++) {
        const p = c.p[j], q = c.prev[j];
        // 1 歩の動き：体に対する揺れは damping で弱め、体と一緒に進む分は弱めない。全体を空気で少し遅らせる
        _v.sub2(p, q).sub(bodyStep).mulScalar(k).add(bodyStep).mulScalar(ka);
        q.copy(p);
        p.add(_v); p.y -= g;
        // はためき：上から裾へ進む波で、体の外向き（首の根もとから見た、休みの点の水平の向き）へ押す。裾ほど大きい
        //   （鎖の根もとから見た向きだと、真下へ下がる鎖では横を向き、布が横へはね出した）
        if (fl > 0) {
          _v.sub2(c.rest[j], _nk); _v.y = 0;
          const hl = _v.length();
          if (hl > 1e-4) {
            const ph = clock * F.freq - j * F.wave + c.phase, u = Math.pow(j / n, 1.3);
            const wv = Math.sin(ph) + 0.45 * Math.sin(1.7 * ph + c.phase * 2.3);
            p.add(_v.mulScalar((fl * u * c.flut * wv) / hl));
          }
        }
        // 休みの形へ少し引き戻す（横・前へ回り込む鎖は強く）
        _v.sub2(c.rest[j], p).mulScalar(c.stiff);
        p.add(_v);
      }
    }
    for (let it = 0; it < S.iterations; it++) {
      for (const c of chains) {
        for (let j = 1; j < c.p.length; j++) {
          // 上の点からの長さを保つ（上の点は動かさない）
          _v.sub2(c.p[j], c.p[j - 1]);
          const d = _v.length() || 1e-6;
          c.p[j].copy(c.p[j - 1]).add(_v.mulScalar(c.lens[j - 1] / d));
        }
      }
      // 鋭く折れない：1 つおきの点の間を、休みの S.bend より縮めない（下の点を動かす）
      for (const c of chains) for (let j = 1; j + 1 < c.p.length; j++) {
        _v.sub2(c.p[j + 1], c.p[j - 1]);
        const d = _v.length(), want = c.bends[j] * S.bend;
        if (d < want && d > 1e-6) c.p[j + 1].add(_v.mulScalar((want - d) / d));
      }
      // となりの鎖と、離れすぎ・近づきすぎない（2026-12-22：0.6〜1.25 倍 → 0.75〜1.15 倍。広がって翼のようになった）
      for (const { A, B, j, len } of pairs) {
        _v.sub2(B.p[j], A.p[j]);
        const d = _v.length() || 1e-6;
        const want = Math.max(len * 0.75, Math.min(len * 1.15, d));
        if (want === d) continue;
        _v.mulScalar((d - want) / d * 0.5);
        A.p[j].add(_v); B.p[j].sub(_v);
      }
      sheetSmooth();
      limitSwing();
      // 体の筒の外へ・地面より上へ
      for (let ci = 0; ci < caps.length; ci++) {
        const cp = caps[ci];
        _a.copy(cp.a.getPosition()).sub(back); _b.copy(cp.b.getPosition()).sub(back);   // 筒も、まだ進んでいない分だけ戻す
        const r = cp.r + S.margin;
        // 胴の筒は、休みの形の点より内へは押さない（2026-12-27：マントの付け根が胸の筒の中にあり、1 つ目の点が上・後ろへはね上がった）。
        //   腕の筒も、肩の点（根もとと 1 つ目）は同じ（2026-12-27 の 2 回目：巖嶽槍王のマントを大きくすると、横の鎖の根もとが肩の上＝腕の筒の中に来て、
        //   1 つ目の点がいつも肩の上へはね上がり、肩が盛り上がって見えた）
        const R = (c, j) => (cp.torso || (cp.arm && j <= SHOULDER) ? Math.min(r, c.rd[j * NC + ci]) : r);
        for (const c of chains) for (let j = 1; j < c.p.length; j++) pushOut(c.p[j], _a, _b, R(c, j));
        for (const c of chains) for (let j = 1; j < c.p.length; j++) pushSeg(c.p[j - 1], c.p[j], _a, _b, Math.min(R(c, j - 1), R(c, j)), j === 1);
        for (const { A, B, j } of pairs) {   // となりの鎖の間の布（横の線と、四角の真ん中）
          pushSeg(A.p[j], B.p[j], _a, _b, Math.min(R(A, j), R(B, j)), false);
          pushQuad(A.p[j - 1], B.p[j - 1], A.p[j], B.p[j], _a, _b, Math.min(R(A, j - 1), R(B, j - 1), R(A, j), R(B, j)), j === 1);
        }
      }
      const fy = floorY + 0.03 - back.y;
      for (const c of chains) for (let j = 1; j < c.p.length; j++) if (c.p[j].y < fy) c.p[j].y = fy;
    }
  }
  /**
   * 確かめ用（作業用の試験が globalThis.__capeProbe に入れ物を置いた時だけ。ふだんは何もしない）：
   *   in＝鎖の点が体の筒に入った数・through＝胴の向こう側（休みの形と逆の側）へ抜けた点の数・dev＝休みの形からの振れが 75° を越えた点の数・
   *   fold＝鎖が 100° より大きく折れた所の数・devMax＝振れの最大（度）・pts＝数えた点の数
   */
  const torso = caps.filter((c) => c.torso);
  function probe(P) {
    P.frames = (P.frames || 0) + 1;
    chains.forEach((c, ci) => { for (let j = 1; j < c.p.length; j++) {
      const p = c.p[j];
      P.pts = (P.pts || 0) + 1;
      for (const cp of caps) {
        const A = cp.a.getPosition(), B = cp.b.getPosition();
        const lim = cp.torso || (cp.arm && j <= SHOULDER) ? Math.min(cp.r, axisDist(c.rest[j], A, B)) : cp.r;   // 胴の筒と肩の点は、休みの形の点の所まで（押し出しと同じ）
        if (axisDist(p, A, B) < lim * 0.9) { P.in = (P.in || 0) + 1; break; }
      }
      for (const cp of torso) {
        const A = cp.a.getPosition(), B = cp.b.getPosition();
        axisDist(p, A, B); _s1.sub2(p, _v3);
        axisDist(c.rest[j], A, B); _s2.sub2(c.rest[j], _v3);
        if (_s1.y > -0.5 && _s1.dot(_s2) < 0 && _s1.length() < 0.6) { P.through = (P.through || 0) + 1; break; }
      }
      _s1.sub2(p, c.p[0]).normalize(); _s2.sub2(c.rest[j], c.rest[0]).normalize();
      const dev = Math.acos(Math.max(-1, Math.min(1, _s1.dot(_s2)))) * 180 / Math.PI;
      P.devMax = Math.max(P.devMax || 0, dev);
      if (dev > 75) {
        P.dev = (P.dev || 0) + 1;
        const key = `${meta.thetas[ci] ?? ci}:${j}`;   // どの鎖（首のまわりの向き）の何番目の点か
        (P.devBy || (P.devBy = {}))[key] = (P.devBy[key] || 0) + 1;
      }
      if (j + 1 < c.p.length) {
        _s1.sub2(p, c.p[j - 1]).normalize(); _s2.sub2(c.p[j + 1], p).normalize();
        if (_s1.dot(_s2) < Math.cos(100 * Math.PI / 180)) P.fold = (P.fold || 0) + 1;
      }
    } });
  }
  /** 骨を、鎖の点に合わせる（上から順に。首の根もとは背骨のまま） */
  function apply() {
    anchorW.getTranslation(_v); anchorBone.setPosition(_v); anchorBone.setRotation(anchorQ);
    for (const c of chains) {
      for (let j = 0; j < c.bones.length; j++) {
        const bone = c.bones[j];
        if (!bone) continue;
        // 休みの向き（世界）→ 今の向き（点 j → j+1）への回転を、休みの回転にかける
        _v.copy(c.dirs[j]); anchorQ.transformVector(_v, _v);
        _v2.sub2(c.p[j + 1], c.p[j]).normalize();
        if (!(c.lat0?.[j] && surfaceTurn(c, j, _v, _v2, _q))) _q.setFromDirections(_v, _v2);
        _q2.copy(anchorQ).mul(c.rots[j]);
        _q.mul(_q2);
        bone.setPosition(c.p[j]);
        bone.setRotation(_q);
      }
    }
  }
  /**
   * 骨の回転を、縦の向き（d0 → d1）だけでなく布の横の向き（となりの鎖への向き）にも合わせる（2026-12-27）。
   * 縦の向きだけで回すと、ねじれ（布の面の傾き）が骨ごとにばらばらになり、となりの骨との間の布がよじれて紙くずのように見えた。
   * できたら true（横の向きが縦と重なる時は false＝縦の向きだけで回す）
   */
  const _l0 = new pc.Vec3(), _l1 = new pc.Vec3(), _n0 = new pc.Vec3(), _n1 = new pc.Vec3(), _R = new pc.Mat4(), A = new Float32Array(9), B = new Float32Array(9);
  function surfaceTurn(c, j, d0, d1, out) {
    anchorQ.transformVector(c.lat0[j], _l0);
    latOf(c, j, 'p', _l1);
    _n0.cross(d0, _l0); _n1.cross(d1, _l1);
    const a0 = _n0.length(), a1 = _n1.length();
    if (a0 < 1e-5 || a1 < 1e-5) return false;
    _n0.mulScalar(1 / a0); _n1.mulScalar(1 / a1);
    _l0.cross(_n0, d0); _l1.cross(_n1, d1);   // 縦と直交する横
    // R = l1 l0ᵀ + d1 d0ᵀ + n1 n0ᵀ（PlayCanvas の行列は列ごとに並ぶ：m[列 * 4 + 行]）
    const m = _R.data;
    A[0] = _l1.x; A[1] = _l1.y; A[2] = _l1.z; A[3] = d1.x; A[4] = d1.y; A[5] = d1.z; A[6] = _n1.x; A[7] = _n1.y; A[8] = _n1.z;
    B[0] = _l0.x; B[1] = _l0.y; B[2] = _l0.z; B[3] = d0.x; B[4] = d0.y; B[5] = d0.z; B[6] = _n0.x; B[7] = _n0.y; B[8] = _n0.z;
    for (let col = 0; col < 3; col++) {
      for (let row = 0; row < 3; row++) m[col * 4 + row] = A[row] * B[col] + A[3 + row] * B[3 + col] + A[6 + row] * B[6 + col];
      m[col * 4 + 3] = 0;
    }
    m[12] = m[13] = m[14] = 0; m[15] = 1;
    out.setFromMat4(_R);
    return true;
  }

  return {
    entity: ent,
    materials,
    /** 毎フレーム（体の動きを進めた後に）。camPos：カメラの位置（遠ければ揺らさない） */
    update(dt, camPos = null) {
      if (!ent.enabled || !body.enabled) return;
      computeAnchor();
      anchorW.getTranslation(_v);
      // 初めて・遠くへ飛んだ（復活・梯子・天坑）：休みの形から
      if (!ready || _v.distance(lastAnchor) > 1.5) reset();
      else followTurn();   // 体が回った分、マントも一緒に回す
      anchorQ.transformVector(latL, latW).normalize();
      frameMove.sub2(_v, lastAnchor);
      lastAnchor.copy(_v);
      if (dt > 0) speed += (Math.hypot(frameMove.x, frameMove.z) / dt - speed) * Math.min(1, dt * 4);   // はためきの強さに使う
      const far = camPos && _v.distance(camPos) > S.far;
      if (far || dt <= 0) {
        if (far) { restWorld(); for (const c of chains) for (let j = 0; j < c.p.length; j++) { c.p[j].copy(c.rest[j]); c.prev[j].copy(c.rest[j]); } }
        apply();
        return;
      }
      const floorY = body.parent ? body.parent.getPosition().y : body.getPosition().y;
      // 1 歩 S.step 秒で、このフレームの分を何歩か進める（多くて 6 歩）。体の進みは歩ごとに分けて、少しずつ動かす
      // （フレームが重い時に、首の根もとが一度に大きく飛んで、鎖が跳ね上がらないように）
      acc += Math.min(dt, 0.1);
      const n = Math.min(6, Math.floor(acc / S.step));
      acc -= n * S.step;
      if (n > 0) {
        bodyStep.copy(frameMove).mulScalar(1 / n);
        for (let i = 0; i < n; i++) {
          shift.copy(frameMove).mulScalar(1 - (i + 1) / n);
          step(S.step, floorY, shift);
        }
        restWorld();
      }
      apply();
      if (globalThis.__capeProbe) probe(globalThis.__capeProbe);
    },
    reset,
    setVisible(v) { ent.enabled = v; },
  };
}
