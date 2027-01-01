// 武器・盾の模型（Tripo AI）をゲーム用に軽くし、持ち手の位置と向きをそろえる（開発用の道具。ゲームには含まれない）
//
//   cd tools && npm ci
//   node process_weapons.mjs ../source_models/weapons ../assets/weapons
//
// ゲームでの向き（js/render/weapons.js の仮の形と同じ決まり）：
//   剣・槍：持ち手が原点、刃先（穂先）が -Z、刃の幅（鍔の向き）が X
//   盾    ：中心が原点、縦が Y（上が +Y）、表（腕と反対の側）が +X、横幅が Z
// 向きは形から自動で見つける：
//   剣：長い軸の上で一番幅が広い所が鍔。鍔から短い側が柄、長い側が刃
//   槍：長い軸の両端のうち、太い方が穂先
//   鎚（鎚矛・戰鎚・長柄鎚）：槍と同じく太い方が頭。頭の一番広い向きを X にし、鎚の面（嘴より短く出ている側）を +X にする
//     （技の動きの「打つ側」が +X。鎚矛は頭が丸いので、どちらでもよい）
//   盾：一番薄い軸が厚み。横幅の広い側が上。真ん中の出っ張り（ボス）が出ている側が表
//   弓：握りが原点、弓の先が Z の向き、弦の側が +Y（js/render/weapons.js の仮の弓と同じ）。反りの軸（残りの 2 軸の広い方）で、
//     両端（弓の先）が握りより出ている側が弦の側。弦は模型に無いので、弓の先の点（tips）を書き出し、ゲームが張る
import fs from 'node:fs/promises';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize, weld, simplify, prune, dedup, transformMesh, quantize } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

// length：ゲームでの全長（盾は高さ）m、grip：持つ位置（剣は鍔から柄頭までの何割の所、槍は石突きから全長の何割の所）
const WEAPONS = {
  armingsword: { kind: 'sword', length: 0.95, grip: 0.4, tris: 2500, tex: 512 },
  longsword:   { kind: 'sword', length: 1.25, grip: 0.25, tris: 2500, tex: 512 },  // 両手持ち：右手は鍔のすぐ下
  spear:       { kind: 'spear', length: 2.5,  grip: 0.25, tris: 2000, tex: 512 },
  // 利用者が送った模型（2026-11-09）。元（source_models/weapons/）は tools/decimate_weapon.py で 4 万三角形に減らした物。
  // ここへ渡す前に、もう一度 decimate_weapon.py で 3000 三角形にした物を使う（この道具の減らし方は、Tripo の模型の継ぎ目で止まるため）
  mace:        { kind: 'hammer', length: 0.75, grip: 0.2, tris: 3000, tex: 512, error: 0.06 },   // 鎚矛：片手。持ち手は柄頭から 2 割
  warhammer:   { kind: 'hammer', length: 1.15, grip: 0.31, tris: 3000, tex: 512, error: 0.06 },  // 戰鎚：両手。右手（上の手）は柄頭から 31%（0.36 m）、左手はその 0.3 m 下（柄頭のすぐ上。2026-11-09 に持ち方を直した）
  lucerne:     { kind: 'hammer', length: 2.05, grip: 0.25, tris: 3000, tex: 512, error: 0.06, face: -1 },   // 長柄鎚：両手。柄の先（石突きの側）を持つ（利用者の指示 2026-11-09）：右手（前の手）は石突きから 25%（0.51 m）、左手はその 0.42 m 後ろ（石突きのすぐ上）。三つ又と嘴の長さがほぼ同じで見分けられないので、向きを決めて書く
  dagger:      { kind: 'sword', length: 0.40, grip: 0.45, tris: 2000, tex: 512, error: 0.06 },   // 短劍：片手
  kite_shield: { kind: 'shield', length: 0.9, tris: 3000, tex: 1024 },
  // 英雄専用の武器（2026-12-01。利用者が Tripo で作った模型。元は decimate_weapon.py で 4 万、ここへ渡す前に 3000 三角形にした物）
  soga:        { kind: 'sword', length: 0.95, grip: 0.4, tris: 3000, tex: 512, error: 0.06 },    // 蒼溟聖騎の片手劍「蒼牙」
  hekireki:    { kind: 'sword', length: 0.95, grip: 0.4, tris: 3000, tex: 512, error: 0.06 },    // 紫電劍聖の雙劍「霹靂」（同じ模型を両手に 1 本ずつ）
  sengaku:     { kind: 'spear', length: 2.5,  grip: 0.25, tris: 3000, tex: 512, error: 0.06 },   // 巖嶽槍王の斧槍「穿嶽」（持ち方は今の槍と同じ）
  meien:       { kind: 'shield', length: 0.9, tris: 3000, tex: 1024, aux: 512, error: 0.06, flipFront: true },   // 蒼溟聖騎の中楯「溟淵」（表裏を逆に。凹凸・金属感の画像は 512）
  // 残りの 3 人の英雄の武器（2026-12-02。同じ作り方。長さと持つ位置は、前の戰鎚・鎚矛・短劍と同じ）
  shakuten:    { kind: 'hammer', length: 1.15, grip: 0.31, tris: 3000, tex: 512, error: 0.06 },  // 紅焔鎚王の戰鎚「灼天」
  seisai:      { kind: 'hammer', length: 0.75, grip: 0.2, tris: 3000, tex: 512, error: 0.06 },   // 天啓聖者の鎚矛「聖裁」
  hayate:      { kind: 'sword', length: 0.40, grip: 0.45, tris: 3000, tex: 512, error: 0.06 },   // 天翔弓聖の短劍「疾風」
  tenkyu:      { kind: 'bow', length: 1.3, tris: 3000, tex: 512, error: 0.06 },                   // 天翔弓聖の長弓「天穹」（弦は無いので、ゲームが張る。弓の先の点を weapons.json の tips に書く）
  // クリーチャーの道具（2026-12-04。利用者が Tripo で作った模型。元は decimate_weapon.py で 4 万、ここへ渡す前に 3000 三角形にした物）
  book:        { kind: 'book', length: 0.46, tris: 2000, tex: 512, error: 0.06 },   // 誦屍の本：開いた本。手のひらに載せる（+Y が頁の側、X が背の向き、原点は下の面の真ん中）
  ball_chain:  { kind: 'asis', tris: 3000, tex: 512, error: 0.01, out: 'creatures' },   // 鎖童の鎖と鉄球：tools/make_ball_chain.py が骨を入れて向きをそろえた物。三角形と画像だけ減らす（出力は assets/creatures/）
  hoe:         { kind: 'hammer', length: 1.45, grip: 0.3, tris: 2500, tex: 512, error: 0.06, face: -1 },
  // 斧屍の手斧（2026-12-05。利用者が Tripo で作った模型。元は decimate_weapon.py で 4 万、ここへ渡す前に 3000 三角形にした物）：片手。持ち手は柄頭から 2 割。刃の側を +X（打つ向き）
  hand_axe:    { kind: 'hammer', length: 0.48, grip: 0.2, tris: 2500, tex: 512, error: 0.06, face: -1 },
  // 處刑人のチェーンソー（2026-12-11。利用者が Tripo で作った模型）：形から向きを見つけにくいので、写して確かめた向きを、元の模型の座標（glTF）で書く。
  //   blade：刃（ガイドバー）の向き・up：上の取っ手の側（切る刃の側は、その反対＝下の縁）・grip：右手で握る後ろの取っ手の真ん中・
  //   front：左手で握る上の取っ手（前のハンドル）の頂。ゲームでは、刃が -Z・切る縁（下）が +X（鎚の面と同じ決まり）。weapons.json の front に、左手の所を書く
  // 黑叉の四又鋤（2026-12-14。利用者が Tripo で作った模型。元は decimate_weapon.py で 4 万、ここへ渡す前に 3000 三角形にした物）：両手。
  //   右手（後ろの手）は柄尻（端から 6%）、左手（前の手）は柄の中ほど（tools/characters/fork_moves.py）。叉の 4 本の歯が並ぶ向きが X
  pitchfork:   { kind: 'spear', length: 1.5, grip: 0.06, tris: 3000, tex: 512, error: 0.06 },
  // 紅炬の鉈と松明（2026-12-14。利用者が Tripo で作った模型。元は decimate_weapon.py で 4 万、ここへ渡す前に 3000 三角形にした物）：
  //   どちらも片手。鍔の無い刃・頭の太い棒なので、形からは向きを見つけにくく、写して確かめた向きを元の模型の座標（glTF）で書く（チェーンソーと同じ書き方）。
  //   鉈：blade＝刃先の向き・up＝峰（まっすぐな背）の側（刃はその反対＝ふくらんだ側。ゲームでは +X＝打つ向き）・grip＝巻いた柄の真ん中
  //   松明：blade＝火の付く頭の向き・grip＝棒の下から 2 割の所（ゲームでは頭が -Z。頭の先の所は weapons.json の box の Z の端）
  machete:     { kind: 'blade', length: 0.62, tris: 2500, tex: 512, error: 0.06, blade: [0, 1, 0], up: [1, 0, 0], grip: [0.02, 0.14, -0.004] },
  torch:       { kind: 'torch', length: 0.62, tris: 2500, tex: 512, error: 0.06, blade: [0, 1, 0], up: [0, 0, 1], grip: [0.003, 0.2, 0.04] },
  // 黑霰の二連散弾銃・黑燧の拳銃（2027-01-01。利用者が Tripo で作った模型。FBX で届いたので Blender で GLB にし、decimate_weapon.py で元 4 万、ここへ渡す前に 3000 三角形にした物）。
  //   向きは書いた通り（鉈・チェーンソーと同じ書き方。元の模型の座標＝glTF）。muzzle：銃口（二連は 2 本の間）。weapons.json の muzzle に、持ち手が原点のゲームの向きで書く（銃口の火を出す所）
  //   散弾銃：blade＝銃身の向き（銃口が -Z）・up＝銃身の上（引き金の側がその反対＝+X）・grip＝右手で握る銃床の細い所（縄を巻いた所）の真ん中・front＝左手で支える先台（銃身の下の木）
  //   拳銃：握りが拳を通るので、剣の柄と同じく blade＝握りの向き（握りの底から撃鉄の方へ。銃口の向きから後ろへ 25° 傾いている）・up＝銃口の反対（銃口が +X＝鉈の刃と同じ打つ向き）・grip＝握りの真ん中
  shotgun:     { kind: 'gun', length: 1.1, tris: 3000, tex: 512, error: 0.06, blade: [0, 0, -1], up: [0, 1, 0], grip: [0, 0.02, 0.19], front: [0, 0.05, -0.04], muzzle: [0, 0.078, -0.489] },
  revolver:    { kind: 'gun', length: 0.3, tris: 3000, tex: 512, error: 0.06, blade: [0, 0.906, -0.423], up: [0, 0.423, 0.906], grip: [0, -0.12, 0.4], muzzle: [0, 0.18, -0.489] },
  chainsaw:    { kind: 'saw', length: 1.05, tris: 3000, tex: 512, error: 0.06, blade: [1, 0, 0], up: [0, 1, 0], grip: [-0.42, 0.12, 0], front: [-0.08, 0.275, 0] },   // 耕屍の鍬：両手。右手は柄頭から 3 割。刃は頭の片側だけに出ている（その側を +X＝打つ向き）
};

const [srcDir, outDir, ...only] = process.argv.slice(2);   // only：名前を渡すと、その武器だけ作り直す
if (!srcDir || !outDir) { console.error('使い方: node process_weapons.mjs <元の模型のフォルダ> <出力フォルダ> [武器の名前…]'); process.exit(1); }
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** 頂点を読み出す */
function readPositions(prim) {
  const a = prim.getAttribute('POSITION'), n = a.getCount(), out = new Float64Array(n * 3), p = [0, 0, 0];
  for (let i = 0; i < n; i++) { a.getElement(i, p); out.set(p, i * 3); }
  return out;
}
const extent = (P, axis) => {
  let lo = Infinity, hi = -Infinity;
  for (let i = axis; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); }
  return [lo, hi];
};
/** 長い軸に沿って輪切りにし、それぞれの幅（他の 2 軸の広がり）を測る */
function profile(P, axis, bins = 60) {
  const [lo, hi] = extent(P, axis);
  const o = [0, 1, 2].filter((k) => k !== axis);
  const w = Array.from({ length: bins }, () => ({ a: [Infinity, -Infinity], b: [Infinity, -Infinity] }));
  for (let i = 0; i < P.length; i += 3) {
    const k = Math.min(bins - 1, Math.floor(((P[i + axis] - lo) / (hi - lo)) * bins));
    const s = w[k];
    s.a[0] = Math.min(s.a[0], P[i + o[0]]); s.a[1] = Math.max(s.a[1], P[i + o[0]]);
    s.b[0] = Math.min(s.b[0], P[i + o[1]]); s.b[1] = Math.max(s.b[1], P[i + o[1]]);
  }
  return { lo, hi, o, slices: w.map((s) => ({ wa: s.a[1] - s.a[0], wb: s.b[1] - s.b[0] })) };
}

/**
 * 元の座標 → ゲームの座標 の変換（行列、列優先）を求める
 * 新しい軸 X, Y, Z が、元の座標でどの向きか（ex, ey, ez）と、原点にする元の点 o から作る
 */
function frame(ex, ey, ez, o, scale) {
  // 新しい座標 = scale * R^T (p - o)。R の列が ex, ey, ez
  const m = [
    ex[0], ey[0], ez[0], 0,
    ex[1], ey[1], ez[1], 0,
    ex[2], ey[2], ez[2], 0,
    0, 0, 0, 1,
  ];
  const t = [
    -(ex[0] * o[0] + ex[1] * o[1] + ex[2] * o[2]),
    -(ey[0] * o[0] + ey[1] * o[1] + ey[2] * o[2]),
    -(ez[0] * o[0] + ez[1] * o[1] + ez[2] * o[2]),
  ];
  for (let i = 0; i < 12; i++) m[i] *= scale;
  m[12] = t[0] * scale; m[13] = t[1] * scale; m[14] = t[2] * scale;
  return m;
}
const unit = (axis, sign = 1) => { const v = [0, 0, 0]; v[axis] = sign; return v; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function orient(id, opt, P) {
  const ext = [0, 1, 2].map((k) => extent(P, k));
  const size = ext.map(([lo, hi]) => hi - lo);
  const long = size.indexOf(Math.max(...size));
  const { lo, hi, o, slices } = profile(P, long);
  const L = hi - lo, bins = slices.length, at = (k) => lo + ((k + 0.5) / bins) * L;
  const mid = ext.map(([a, b]) => (a + b) / 2);

  if (opt.kind === 'sword') {
    const width = slices.map((s) => Math.max(s.wa, s.wb));
    const guard = width.indexOf(Math.max(...width));
    const toHilt = guard < bins / 2 ? -1 : 1;              // 柄の向き（元の長い軸の上で）
    const hiltEnd = toHilt < 0 ? lo : hi;
    const guardPos = at(guard);
    const gripPos = guardPos + (hiltEnd - guardPos) * opt.grip;
    const s = slices[guard];
    const wide = s.wa >= s.wb ? o[0] : o[1];               // 鍔が伸びる向き → X
    const ez = unit(long, toHilt);                          // 刃先は -Z、つまり +Z は柄の向き
    const ex = unit(wide, 1);
    const ey = cross(ez, ex);
    const origin = [...mid]; origin[long] = gripPos;
    return { m: frame(ex, ey, ez, origin, opt.length / L), note: `鍔 ${(guard / bins).toFixed(2)}` };
  }
  if (opt.kind === 'hammer') {
    const width = slices.map((s) => Math.max(s.wa, s.wb));
    const n = Math.round(bins * 0.2);
    const a = Math.max(...width.slice(0, n)), b = Math.max(...width.slice(bins - n));
    const toButt = a > b ? 1 : -1;                          // 太い方が頭。その反対が柄頭
    const buttEnd = toButt > 0 ? hi : lo;
    const gripPos = buttEnd - toButt * L * opt.grip;
    const hk = a > b ? width.indexOf(a) : bins - n + width.slice(bins - n).indexOf(b);   // 頭の一番広い輪切り
    const s = slices[hk];
    const wide = s.wa >= s.wb ? o[0] : o[1];
    // 柄の真ん中（長さの 3〜7 割の所の、広い向きの座標の平均）から、頭がどちら側へ長く出ているか：長い側が嘴、短い側が鎚の面
    const headLo = lo + (hk - 2) / bins * L, headHi = lo + (hk + 3) / bins * L;
    let shaft = 0, ns = 0, mn = Infinity, mx = -Infinity;
    for (let i = 0; i < P.length; i += 3) {
      const t = (P[i + long] - lo) / L;
      if (t > 0.3 && t < 0.7) { shaft += P[i + wide]; ns++; }
      if (P[i + long] >= headLo && P[i + long] <= headHi) { mn = Math.min(mn, P[i + wide]); mx = Math.max(mx, P[i + wide]); }
    }
    shaft /= Math.max(1, ns);
    let face = (mx - shaft) < (shaft - mn) ? 1 : -1;         // 短く出ている側を +X（鎚の面）
    if (opt.face) face *= opt.face;                           // 見分けられない物は、写して確かめて向きを書く
    const ez = unit(long, toButt), ex = unit(wide, face), ey = cross(ez, ex);
    const origin = [...mid]; origin[long] = gripPos; origin[wide] = shaft;
    return { m: frame(ex, ey, ez, origin, opt.length / L), note: `頭 ${a > b ? '始め' : '終わり'}側・鎚の面 ${face > 0 ? '+' : '-'}（+ ${(mx - shaft).toFixed(3)} / - ${(shaft - mn).toFixed(3)}）` };
  }
  if (opt.kind === 'spear') {
    const width = slices.map((s) => Math.max(s.wa, s.wb));
    const n = Math.round(bins * 0.2);
    const a = Math.max(...width.slice(0, n)), b = Math.max(...width.slice(bins - n));
    const toButt = a > b ? 1 : -1;                          // 太い方が穂先。その反対が石突き
    const buttEnd = toButt > 0 ? hi : lo;
    const gripPos = buttEnd - toButt * L * opt.grip;
    const s = slices[a > b ? width.indexOf(a) : bins - n + width.slice(bins - n).indexOf(b)];
    const wide = s.wa >= s.wb ? o[0] : o[1];
    const ez = unit(long, toButt), ex = unit(wide, 1), ey = cross(ez, ex);
    const origin = [...mid]; origin[long] = gripPos;
    return { m: frame(ex, ey, ez, origin, opt.length / L), note: `穂先 ${a > b ? '始め' : '終わり'}側` };
  }
  if (opt.kind === 'bow') {
    const others = [0, 1, 2].filter((k) => k !== long);
    const curve = size[others[0]] >= size[others[1]] ? others[0] : others[1];   // 反りの軸
    let tip = 0, nt = 0, grip = 0, ng = 0;
    for (let i = 0; i < P.length; i += 3) {
      const t = (P[i + long] - lo) / L;
      if (t < 0.06 || t > 0.94) { tip += P[i + curve]; nt++; } else if (t > 0.45 && t < 0.55) { grip += P[i + curve]; ng++; }
    }
    tip /= Math.max(1, nt); grip /= Math.max(1, ng);
    const str = tip > grip ? 1 : -1;                        // 弓の先が出ている側が弦
    const ez = unit(long, 1), ey = unit(curve, str), ex = cross(ey, ez);
    const origin = [...mid]; origin[long] = (lo + hi) / 2; origin[curve] = grip;
    return { m: frame(ex, ey, ez, origin, opt.length / L), note: `弦 ${str > 0 ? '+' : '-'}（先 ${tip.toFixed(3)} / 握り ${grip.toFixed(3)}）` };
  }
  if (opt.kind === 'saw' || opt.kind === 'blade' || opt.kind === 'torch' || opt.kind === 'gun') {   // 向きを書いた物（チェーンソー・鉈・松明・銃）
    const ez = opt.blade.map((v) => -v), ex = opt.up.map((v) => -v), ey = cross(ez, ex);
    return { m: frame(ex, ey, ez, opt.grip, opt.length / L), note: '向きは書いた通り', axes: { ex, ey, ez, scale: opt.length / L } };
  }
  if (opt.kind === 'book') {
    // 開いた本：一番薄い軸が厚み（+Y＝頁の側）、一番長い軸が両方の頁をまたぐ向き（Z）、残りが背の向き（X）。
    // 頁の側：開いた頁は真ん中（綴じ目）がくぼみ、両の頁が盛り上がる。表紙は平ら。厚みの軸で、頂点の多くが寄っている側を下（表紙）と見る
    const thin = size.indexOf(Math.min(...size));
    const spine = [0, 1, 2].find((k) => k !== thin && k !== long);
    const [tlo, thi] = ext[thin];
    let sum = 0;
    for (let i = thin; i < P.length; i += 3) sum += P[i];
    const meanT = sum / (P.length / 3);
    const up = ((thi - meanT) > (meanT - tlo) ? 1 : -1) * (opt.flipUp ? -1 : 1);
    const ey = unit(thin, up), ex = unit(spine, 1), ez = cross(ex, ey);
    const origin = [...mid]; origin[thin] = up > 0 ? tlo : thi;
    return { m: frame(ex, ey, ez, origin, opt.length / L), note: `頁 ${up > 0 ? '+' : '-'}（平均 ${meanT.toFixed(3)} / ${tlo.toFixed(3)}〜${thi.toFixed(3)}）` };
  }
  // 盾
  const thin = size.indexOf(Math.min(...size));
  const side = [0, 1, 2].find((k) => k !== thin && k !== long);
  const width = slices.map((s) => (o[0] === side ? s.wa : s.wb));
  const n = Math.round(bins * 0.25);
  const top = Math.max(...width.slice(0, n)) > Math.max(...width.slice(bins - n)) ? -1 : 1;  // 幅の広い側が上
  // 表：厚みの軸で、中心から遠くまで出ている側（ボスが出っ張る）
  const [tlo, thi] = ext[thin];
  let sum = 0;
  for (let i = thin; i < P.length; i += 3) sum += P[i];
  const meanT = sum / (P.length / 3);
  // flipFront：形から見つけた表裏が逆の楯（溟淵は裏の取っ手が大きく出っ張っていて、裏を表と見てしまった。2026-12-01）
  const front = ((thi - meanT) > (meanT - tlo) ? 1 : -1) * (opt.flipFront ? -1 : 1);
  const ey = unit(long, top), ex = unit(thin, front), ez = cross(ex, ey);
  return { m: frame(ex, ey, ez, mid, opt.length / L), note: `上 ${top > 0 ? '+' : '-'} 表 ${front > 0 ? '+' : '-'}` };
}

await fs.mkdir(outDir, { recursive: true });
const meta = {};
const prev = JSON.parse(await fs.readFile(path.join(outDir, 'weapons.json'), 'utf8').catch(() => '{}'));
Object.assign(meta, prev);
for (const [id, opt] of Object.entries(WEAPONS)) {
  if (only.length && !only.includes(id)) continue;
  const file = path.join(srcDir, `${id}.glb`);
  const doc = await io.read(file);
  const root = doc.getRoot();
  await doc.transform(dequantize());
  const prim = root.listMeshes()[0].listPrimitives()[0];
  let note = '';
  if (opt.kind !== 'asis') {   // asis：骨の入った模型（鎖と鉄球）。向きはそろえてあるので、骨を崩さないよう、焼き込まない
    // ノードの回転・拡大を頂点に焼き込み、1 つの形にする
    for (const node of root.listNodes()) {
      const mesh = node.getMesh();
      if (mesh) transformMesh(mesh, node.getWorldMatrix());
    }
    for (const node of root.listNodes()) node.setMatrix(IDENTITY);
    const P = readPositions(prim);
    const o = orient(id, opt, P);
    note = o.note;
    // チェーンソー・散弾銃の左手で握る所と、銃口を、ゲームの向き（持ち手が原点）で
    const toGame = (q) => { const d = q.map((v, k) => v - opt.grip[k]), dot = (a) => (a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) * o.axes.scale; return [dot(o.axes.ex), dot(o.axes.ey), dot(o.axes.ez)].map((v) => +v.toFixed(3)); };
    if (o.axes && opt.front) opt._front = toGame(opt.front);
    if (o.axes && opt.muzzle) opt._muzzle = toGame(opt.muzzle);
    transformMesh(root.listMeshes()[0], o.m);
  }

  const tris = () => prim.getIndices().getCount() / 3;
  const before = tris();
  if (tris() > opt.tris) await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: opt.tris / tris(), error: opt.error ?? 0.02, lockBorder: false }));
  // 質感の画像を小さくする（aux：色の画像の外＝凹凸・金属感の画像の大きさ。書かなければ tex と同じ）
  const baseTex = new Set(root.listMaterials().map((mt) => mt.getBaseColorTexture()).filter(Boolean));
  for (const tex of root.listTextures()) {
    const img = tex.getImage();
    if (!img) continue;
    const px = baseTex.has(tex) ? opt.tex : (opt.aux ?? opt.tex);
    const out = await sharp(Buffer.from(img)).resize(px, px, { fit: 'inside' }).jpeg({ quality: 85 }).toBuffer();
    tex.setImage(new Uint8Array(out)).setMimeType('image/jpeg');
  }
  await doc.transform(prune(), dedup(), quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/, quantizeNormal: 8, quantizeTexcoord: 12 }));
  for (const ext of root.listExtensionsUsed()) {
    if (ext.extensionName === 'EXT_meshopt_compression') ext.dispose();   // ゲーム側で展開しなくて済むように、圧縮せずに書く
  }
  const out = path.join(opt.out ? path.join(outDir, '..', opt.out) : outDir, `${id}.glb`);   // out：武器の外の出力先（assets/ の下の名前）
  await io.write(out, doc);
  const Q = readPositions(prim);
  const box = [0, 1, 2].map((k) => extent(Q, k).map((v) => +v.toFixed(3)));
  if (!opt.out) meta[id] = { kind: opt.kind, triangles: tris(), box };
  if (opt._front) meta[id].front = opt._front;
  if (opt._muzzle) meta[id].muzzle = opt._muzzle;
  if (opt.kind === 'bow') {
    // 弓の先（弦を掛ける所）：両端で一番外の点
    const ends = [[Infinity, null], [-Infinity, null]];
    for (let i = 0; i < Q.length; i += 3) {
      if (Q[i + 2] < ends[0][0]) ends[0] = [Q[i + 2], i];
      if (Q[i + 2] > ends[1][0]) ends[1] = [Q[i + 2], i];
    }
    meta[id].tips = ends.map(([, i]) => [Q[i], Q[i + 1], Q[i + 2]].map((v) => +v.toFixed(3)));
  }
  console.log(`${id}: ${before} → ${tris()} 三角形  ${note}  範囲 X${box[0]} Y${box[1]} Z${box[2]}  ${Math.round((await fs.stat(out)).size / 1024)}KB`);
}
await fs.writeFile(path.join(outDir, 'weapons.json'), JSON.stringify(meta, null, 2) + '\n');
