// マップの紹介：相手が揃って戦場へ移ったら、操作できるようになる前に、その戦場の特徴のある所を順に映す。
// 利用者の指示（2026-11-14）：「マッチングしたら、マップになり、いきなり操作できるのではなく、そのマップの紹介のような、
//   そのマップの特徴的ないろんな部分を映した、スクリーンが流れてから、出現します」
//   ・映す所は、地形の記録（world/landform.js・villages.js・cave-plan.js・heights-plan.js）から決める：盆地の全景・中嶽の道・頂の村・中瀑・垂冰窟・天渠・鏡湖・風穴の口
//     （2026-12-19 に地形を作り直して並べ替えた。前は瀧・川邑・長い橋・大曠野）
//   ・1 つの所を SHOT 秒、ゆっくり動くカメラで映し、名前（漢字。ふりがな付き）と短い説明を出す。暗転でつなぐ
//   ・右上の「略」で飛ばせる（PC は Enter・スペース・Esc）
// カメラは森のカメラ（player.camera）をそのまま動かす（この間、プレイヤーの操作と試合の計算は止まっている。main.js）
import * as pc from 'playcanvas';
import { ruby } from '../ui/ruby.js';
import { MAPS } from '../game/data.js';

const SHOT = 3.3;      // 1 つの所を映す長さ（秒）
const FADE = 0.3;      // 暗転の長さ（秒。前後に 1 回ずつ）

/**
 * @param {object} o
 * @param {pc.Entity} o.camera 森のカメラ
 * @param {object} o.land world/landform.js
 * @param {object} o.plan world/villages.js
 * @param {object} o.terrain heightAt
 * @param {object} [o.zones]
 */
export function createIntro({ camera, land, plan, terrain, zones = null }) {
  const el = document.getElementById('intro');
  const cap = el.querySelector('.in-cap'), nameEl = el.querySelector('.in-name'), noteEl = el.querySelector('.in-note');
  const fade = el.querySelector('.in-fade'), skipBtn = document.getElementById('intro-skip');
  const H = (x, z) => terrain.heightAt(x, z);
  /** a から b への線の上で、地面からの高さが lift 以上になる高さ（山や丘にめり込まない） */
  const clearY = (a, b, lift) => {
    let y = -Infinity;
    for (let i = 0; i <= 12; i++) { const t = i / 12; y = Math.max(y, H(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)); }
    return y + lift;
  };
  /** 映す所を決める。from・to：カメラの位置（x, z。高さは道のりの地面の一番高い所 + lift）、look：見る点（x, z。高さは地面 + lookLift） */
  function plans() {
    const shots = [];
    const add = (name, note, from, to, lift, look, lookLift = 1.5, lookTo = null, fog = 0.6) => {
      const y = clearY(from, to, lift);
      shots.push({ name, note, fog, a: new pc.Vec3(from[0], y, from[1]), b: new pc.Vec3(to[0], y + (to[2] || 0), to[1]),
        la: new pc.Vec3(look[0], (look[2] ?? H(look[0], look[1])) + lookLift, look[1]),   // look[2]：見る点の地面の高さを決めておくとき（洞窟の口は、上の岩山ではなく口の床）
        lb: lookTo ? new pc.Vec3(lookTo[0], H(lookTo[0], lookTo[1]) + lookLift, lookTo[1]) : null });
    };
    // 1. 盆地の全景：南東の空から、真ん中の山（中嶽）を見上げながら回り込む（2026-12-19。地形を作り直した）
    //    （周りの山より低く飛ぶ。山より高いと、地面の端の向こうに空の下半分が見えてしまう。遠くまで見えるように、霧を薄くする）
    const pk = land.peak || { x: 0, z: 0, H: 0 };
    add(`${MAPS.forest.name}・盆地`, '山に囲まれた盆地。真ん中に山がそびえ、北には段と崖。端から端まで 480 m',
      [pk.x + 150, pk.z + 150], [pk.x + 112, pk.z + 172], 26, [pk.x, pk.z, pk.H * 0.55], 0, null, 0.28);
    // 2. 中嶽の道：山肌を螺旋に巡る崖の棚の道を、外の空から
    const road = land.spiralRoad?.(4);
    if (road?.length > 8) {
      const p = road[Math.floor(road.length * 0.32)], q = road[Math.floor(road.length * 0.32) + 2];
      const ol = Math.hypot(p[0] - pk.x, p[1] - pk.z) || 1, ox = (p[0] - pk.x) / ol, oz = (p[1] - pk.z) / ol;   // 山から外への向き
      const tl = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, tx = (q[0] - p[0]) / tl, tz = (q[1] - p[1]) / tl;     // 道の上る向き
      shots.push({ name: '中嶽', note: '山肌を螺旋に巡る道を登ると、頂に村がある。崖は登れない', fog: 0.5,
        a: new pc.Vec3(p[0] + ox * 40 - tx * 16, p[2] + 9, p[1] + oz * 40 - tz * 16), b: new pc.Vec3(p[0] + ox * 32 + tx * 10, p[2] + 13, p[1] + oz * 32 + tz * 10),
        la: new pc.Vec3(p[0], p[2] + 3, p[1]), lb: new pc.Vec3(q[0] + tx * 14, p[2] + 7, q[1] + tz * 14) });
    }
    // 3. 頂の村：家並みの上を、村の真ん中を見下ろしながら回り込む
    const v = (plan?.villages || []).find((q) => q.id === 'summit') || plan?.villages?.[0];
    if (v) {
      add(v.name, '家には扉があり、中のタンスとベッドの下に隠れられる。村は 3 つ',
        [v.x - v.r * 0.9, v.z + v.r * 0.35], [v.x - v.r * 0.45, v.z + v.r * 0.85], 21, [v.x, v.z], 1);
    }
    // 4. 中瀑：北の段の縁から盆地へ落ちる滝を、下流の川の上から見上げる
    const fall = (land.river?.falls || []).find((f) => f.id === 'mid') || land.river?.fall;
    if (fall && land.river.levelAt) {
      const R = land.river, at = (s) => { let k = 0; while (k < R.s.length - 1 && R.s[k] < s) k++; return R.points[k]; };
      const c0 = at(R.sPool + 46), c1 = at(R.sPool + 30), y0 = R.levelAt(R.sPool + 46);
      const mid = [fall.x + fall.dx * fall.run * 0.45, fall.z + fall.dz * fall.run * 0.45];
      shots.push({ name: fall.name || '瀧', note: '北の段から川が落ちる。川と湖は泳いで渡れ、深い所は潜れる', fog: 0.6,
        a: new pc.Vec3(c0[0], y0 + 5, c0[1]), b: new pc.Vec3(c1[0], y0 + 7, c1[1]),
        la: new pc.Vec3(mid[0], (fall.top + fall.bottom) / 2, mid[1]), lb: null });
    }
    // 4b. 垂冰窟：北の崖の中の凍った縦穴を、盆地の側の空から覗き込む（2026-12-20。world/spire-plan.js）
    const SP = land.spire;
    if (SP) {
      const l = Math.hypot(SP.x, SP.z) || 1, ox = -SP.x / l, oz = -SP.z / l;   // 縦穴から盆地の真ん中への向き
      shots.push({ name: '垂冰窟', note: '北の崖の裂け目から入る凍った縦穴。壁に沿った石段で、台地の古蹟へ上れる', fog: 0.45,
        a: new pc.Vec3(SP.x + ox * 46 - oz * 10, 58, SP.z + oz * 46 + ox * 10), b: new pc.Vec3(SP.x + ox * 28 + oz * 6, 54, SP.z + oz * 28 - ox * 6),
        la: new pc.Vec3(SP.x, 12, SP.z), lb: new pc.Vec3(SP.x - ox * 4, 8, SP.z - oz * 4) });
    }
    // 4c. 廢營：北東の台地の上の軍の基地を、盆地の空から近づいて見る（2026-12-20。world/base-plan.js）。崖の縁の金網と見張り塔が空を背に並ぶ
    const BP = plan?.base;
    if (BP) {
      const [ax, az] = BP.P(131, 112), [bx, bz] = BP.P(135.5, 132), [lx, lz] = BP.P(138, 170), [mx, mz] = BP.P(139.5, 178);
      shots.push({ name: BP.name || '廢營', note: '台地の上の、人が消えた軍の基地。地下壕へは縦穴の螺旋の階段で下りる。崖のふもとの鉄の扉は閉ざされている', fog: 0.5,
        a: new pc.Vec3(ax, 56, az), b: new pc.Vec3(bx, 59, bz), la: new pc.Vec3(lx, 50, lz), lb: new pc.Vec3(mx, 52, mz) });
    }
    // 4d. 天祠：北の山の頂の神殿を、盆地の側の空から上りながら見る（2026-12-20。world/summit-plan.js）。両脇の天梯が空に架かる
    const SU = plan?.summit;
    if (SU) {
      const T = SU.temple;
      shots.push({ name: SU.name || '天祠', note: '北の山の頂の古い神殿。消えない青白い火が灯る。古蹟の石段か廢營の鉄の塔で尾根へ上り、尾根の道から石段で行ける', fog: 0.4,
        a: new pc.Vec3(T.x + 34, 86, T.z + 66), b: new pc.Vec3(T.x + 20, 100, T.z + 44),
        la: new pc.Vec3(T.x, T.y + 3, T.z), lb: new pc.Vec3(T.x, T.y + 5, T.z - 2) });
    }
    // 4e. 嶽道：中嶽の螺旋の道の城（2026-12-21。world/peak-plan.js）。中門へ、道の外の空から近づく。下の崖には垂冰の庇の牙
    const PK = plan?.peak;
    if (PK) {
      const g = PK.PEAK.gates[1], A = PK.at(g.s - 34), B2 = PK.at(g.s - 15), G0 = PK.at(g.s);
      shots.push({ name: '嶽道', note: '中嶽の螺旋の道。古い城の門と胸壁が残り、道の下の岩から氷柱の牙が垂れる。胸壁の崩れた所からは飛び降りられる', fog: 0.5,
        a: new pc.Vec3(A.x + A.ux * 18, A.y + 10, A.z + A.uz * 18), b: new pc.Vec3(B2.x + B2.ux * 8, B2.y + 5, B2.z + B2.uz * 8),
        la: new pc.Vec3(G0.x, G0.y + 5, G0.z), lb: null });
    }
    // 5. 天渠：北の段と中嶽の棚をつなぐ古い水道橋を、下の森の上から見上げる
    const hp = plan?.heights;
    if (hp) {
      const sm = hp.L * 0.62, [mx, mz] = hp.at(sm), side = 34;
      const [ax, az] = hp.at(sm - 18, side), [bx, bz] = hp.at(sm + 6, side - 8);
      shots.push({ name: '天渠', note: '森の上 40 m を渡る古い石の水道橋。塔の螺旋の段で上り下りできる', fog: 0.5,
        a: new pc.Vec3(ax, H(ax, az) + 16, az), b: new pc.Vec3(bx, H(bx, bz) + 20, bz),
        la: new pc.Vec3(mx, hp.T.deckY, mz), lb: null });
    }
    // 6. 鏡湖：南東の大きな湖を、水面の低い所から、北の湖邑の方へ渡る
    const K = land.lake;
    if (K) {
      add(K.name || '湖', '南東の大きな湖。岸に村がある。深い所は潜って身を隠せる',
        [K.x - K.ax * 0.15, K.z + K.az * 0.75], [K.x + K.ax * 0.1, K.z + K.az * 0.25], 4, [K.x + 4, K.z - K.az * 1.6], 4, null, 0.5);
    }
    // 7. 風穴：北西の岩山の口へ、道から近づく
    const m = land.cave?.mouths?.find((q) => q.id === 'A') || land.cave?.mouths?.[0];
    if (m) {
      // 口へ続く道の上を、歩く人の目より少し高い所で近づく（道の上には木が無い。横から寄ると、梢の中に入って何も見えない）
      const [dx, dz] = m.in;   // 口から奥への向き
      let road = null;
      for (const r of plan?.roads || []) for (const end of [0, r.pts.length - 1]) {
        const d = Math.hypot(r.pts[end][0] - m.from[0], r.pts[end][1] - m.from[1]);
        if (d < 6 && (!road || d < road.d)) road = { d, pts: end === 0 ? r.pts : [...r.pts].reverse() };   // pts[0] が口の側
      }
      const back = (dist) => {   // 道の上を、口の側の端から dist m 戻った点
        if (!road) return [m.from[0] - dx * dist, m.from[1] - dz * dist];
        let left = dist;
        for (let k = 1; k < road.pts.length; k++) {
          const a = road.pts[k - 1], b = road.pts[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (left <= l) return [a[0] + ((b[0] - a[0]) * left) / l, a[1] + ((b[1] - a[1]) * left) / l];
          left -= l;
        }
        return road.pts.at(-1);
      };
      add('風穴', '北西の岩山の口から、地下の洞窟へ。口は 5 つあり、奥に大空洞がある',
        back(27), back(9), 2.4, [m.x, m.z, H(m.from[0], m.from[1])], 1.7);
    }
    return shots;
  }

  let shots = null, i = -1, t = 0, active = false, done = null, faded = false, held = null;
  // 紹介の間だけ、遠くまで描く（ふだんは 160 m まで。そのままだと、高い所から見たとき遠くの地面が切れて、空の下半分が見えてしまう）
  const FAR = 560;
  let farWas = null;
  const tmp = new pc.Vec3(), look = new pc.Vec3();
  const ease = (k) => k * k * (3 - 2 * k);
  function showShot(n) {
    i = n; t = 0; faded = false;
    const s = shots[i];
    nameEl.innerHTML = ruby(s.name);
    noteEl.textContent = s.note;
    cap.classList.remove('on');
    fade.classList.remove('on');
    setTimeout(() => { if (active && i === n) cap.classList.add('on'); }, 350);
  }
  function finish() {
    if (!active) return;
    active = false;
    held = null;
    window.removeEventListener('keydown', onKey);
    skipBtn.onclick = null;
    cap.classList.remove('on');
    fade.classList.add('on');
    // 暗くなってから片付ける（次の棺桶の中は暗い所から始まる）
    setTimeout(() => {
      if (farWas !== null) { camera.camera.farClip = farWas; farWas = null; }
      el.hidden = true; fade.classList.remove('on');
      const r = done; done = null; r?.();
    }, FADE * 1000 + 40);
  }
  function onKey(e) { if (['Enter', 'Space', 'Escape'].includes(e.code)) { e.preventDefault(); finish(); } }

  return {
    get active() { return active; },
    /** 今映している所の霧の薄さ（0〜1。main.js が霧の濃さに掛ける）。高い所から遠くを映す所は薄くする */
    get fog() { return active && shots?.[held ? held.n : i] ? shots[held ? held.n : i].fog : 1; },
    /** 始める。全部映し終わるか、飛ばされたら終わる */
    play() {
      shots = shots || plans();
      el.hidden = false;
      active = true;
      farWas = camera.camera.farClip;
      camera.camera.farClip = FAR;
      showShot(0);
      skipBtn.onclick = finish;
      window.addEventListener('keydown', onKey);
      return new Promise((resolve) => { done = resolve; });
    },
    skip: finish,
    /** 毎フレーム：カメラを動かす */
    update(dt) {
      if (!active) return;
      if (held) { this.pose(held.n, held.k); return; }   // 確かめ用：止めている間は進めない
      t += Math.min(dt, 0.1);
      const s = shots[i];
      if (!faded && t > SHOT - FADE) { faded = true; fade.classList.add('on'); cap.classList.remove('on'); }
      if (t >= SHOT) {
        if (i + 1 >= shots.length) { finish(); return; }
        showShot(i + 1);
        return this.update(0);
      }
      const k = ease(Math.min(1, t / SHOT) * 0.86 + 0.07);   // 始めと終わりを少しだけゆるめる（止まっては見えない）
      tmp.lerp(s.a, s.b, k);
      camera.setPosition(tmp);
      if (s.lb) look.lerp(s.la, s.lb, k); else look.copy(s.la);
      camera.lookAt(look);
    },
    /** 確かめ用：映す所の一覧 */
    get shots() { return shots || (shots = plans()); },
    /** 確かめ用：n 番目の所の、途中（0〜1）の姿にカメラを置く */
    pose(n, k = 0.5) {
      const s = this.shots[n];
      tmp.lerp(s.a, s.b, k);
      camera.setPosition(tmp);
      if (s.lb) look.lerp(s.la, s.lb, k); else look.copy(s.la);
      camera.lookAt(look);
      return s;
    },
    /** 確かめ用：n 番目の所の途中の姿で止める（名前と説明も出す）。null で止めるのをやめる */
    hold(n, k = 0.5) {
      held = n === null ? null : { n, k };
      if (!held) return;
      const s = this.shots[n];
      nameEl.innerHTML = ruby(s.name); noteEl.textContent = s.note;
      cap.classList.add('on'); fade.classList.remove('on');
    },
  };
}
