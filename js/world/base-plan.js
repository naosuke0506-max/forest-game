// 廢營（はいえい）の配置（2026-12-20。マップの完成の ④。形・数・名前は Claude の案 ❓）：北東の台地（高さ 48 m。角度 126°〜152°・半径 157〜202 m）の上の、
//   人が消えた軍の基地。崖の縁の金網（ところどころ破れている）・見張り塔 2 つ（探照灯）・かまぼこ形の兵舎 2 つ・電波塔・ヘリの発着場・西の門（遮断機と詰所）・
//   土嚢・車止め・軍の車。地下壕の縦坑舎（world/bunker-plan.js）は真ん中（角度 136°・半径 181 m）。
//   角度 a は北（+z）から東（+x）へ回る度、半径 r は真ん中からの m：世界の位置は (r sin a, r cos a)。向き（yaw）は build-kit の frame と同じ（a で外向き）
//   形を作るのは world/base.js（村の入れ物）。木・小物が避ける所（clear）と草を生やさない所（paved）もここで決める
const DEG = Math.PI / 180;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;

/** 数（Claude の案） */
export const BASE = {
  name: '廢營',
  a0: 125.8, a1: 152.4,                 // 東の端の金網・西の門の線（角度）
  rOut: 202,                            // 奥の崖のふもと（半径）
  fence: { back: 2.0, step: 0.95, h: 2.4, tears: [[133.1, 134.9], [144.7, 145.6]], bent: [139.5, 140.5] },   // 崖の縁から下がる・柱の間（度）・高さ・破れて無い所・倒れかけの所
  gate: { a: 152.4, r0: 183.0, r1: 188.6 },                                     // 門の開いた所（半径）
  towers: [{ a: 129.4, off: 5.6 }, { a: 147.6, off: 5.6 }],                     // 見張り塔：崖の縁からの半径
  tower: { floor: 6.0, cab: 3.2, foot: 4.2, run: 7.2, roof: 2.35 },             // 床の高さ・小屋の幅・脚の広がり・階段の長さ・屋根の高さ
  huts: [{ a: 131.6, r: 193.6 }, { a: 143.0, r: 193.6 }],                       // かまぼこ形の兵舎（長い向きは円に沿う）
  hut: { len: 13, r: 3.3, knee: 1.1 },                                          // 長さ・丸い屋根の半径・下の壁の高さ
  mast: { a: 126.9, r: 197.6, h: 24 },                                          // 電波塔
  shed: { a: 128.5, r: 190.4 },                                                 // 電波塔の機械の小屋
  pad: { a: 128.9, r: 179.6, half: 6.5 },                                       // ヘリの発着場（四角の半分の幅）
  booth: { a: 151.2, r: 190.8 },                                                // 門の詰所
  // 道（門から縦坑舎の前まで。角度・半径）。幅 5 m
  road: [[156.4, 186.2], [152.9, 185.9], [148.8, 185.9], [145.6, 184.6], [143.2, 179.0], [141.8, 168.2], [139.5, 166.8], [131.5, 166.8]],
  roadW: 2.5,
  lights: [[131.2, 186.4], [140.3, 188.6], [148.4, 190.4]],                     // 投光器の柱
  // 土嚢の壁：角度・半径・向き（外向きからの度）・長さ・段
  bags: [
    { a: 137.6, r: 161.2, rot: 0, len: 3.4, rows: 5, wings: 1.2 },     // 崖の方を向いた撃つ所（袖は後ろへ）
    { a: 141.7, r: 161.0, rot: 0, len: 3.0, rows: 5, wings: 1.2 },
    { a: 150.8, r: 181.0, rot: 90, len: 3.2, rows: 5, wings: -1.4 },  // 門の方（西）を向いた U の字
    { a: 131.8, r: 186.0, rot: 90, len: 2.4, rows: 4, wings: 0 },
  ],
  // 車止め（コンクリート）：門の外。角度・半径・向き（外向きからの度）
  jersey: [[153.9, 184.9, 72], [155.1, 187.6, 108], [153.7, 190.6, 95], [146.2, 182.0, 20]],
  // 軍の車：種類・角度・半径・向き（外向きからの度）
  vehicles: [['mil_truck', 147.6, 176.0, -70], ['mil_jeep', 140.4, 175.2, 24], ['mil_truck', 146.3, 189.0, 96]],
  // 樽・木箱・パレット：角度・半径
  clutter: [[134.4, 196.5], [141.0, 199.2], [127.9, 193.8], [149.6, 192.6], [139.6, 192.5]],
};

/**
 * @param {object} land world/landform.js（heightAt と bunker）
 */
export function planBase(land) {
  if (!land?.bunker) return null;
  const B = BASE, H = (x, z) => land.heightAt(x, z);
  const P = (a, r) => [r * Math.sin(a * DEG), r * Math.cos(a * DEG)];
  const polar = (x, z) => [mod(Math.atan2(x, z) / DEG, 360), Math.hypot(x, z)];
  // 崖の縁（台地の内側）：角度ごとに、半径 181 m から内へ進んで高さが 46.5 m を切る所（0.5 度ごとに計って、間は直線でつなぐ）
  const edges = new Map();
  const edgeAt0 = (a) => { for (let r = 181; r > 140; r -= 0.25) if (H(...P(a, r)) < 46.5) return r; return 157; };
  for (let a = Math.floor(B.a0) - 1; a <= Math.ceil(B.a1) + 4; a += 0.5) edges.set(a.toFixed(1), edgeAt0(a));
  const edge = (a) => {
    const a0 = Math.floor(a * 2) / 2, a1 = a0 + 0.5, e0 = edges.get(a0.toFixed(1)) ?? edgeAt0(a0), e1 = edges.get(a1.toFixed(1)) ?? edgeAt0(a1);
    return e0 + (e1 - e0) * (a - a0) * 2;
  };
  // ---- 置く物（世界の位置） ----
  const at = (a, r, rot = 0) => { const [x, z] = P(a, r); return { x, z, y: H(x, z), yaw: a + rot, a, r }; };
  const towers = B.towers.map((t) => at(t.a, edge(t.a) + t.off, 180));   // 前（小屋の窓）は崖の方
  const huts = B.huts.map((h) => at(h.a, h.r, 90));                       // 前は西（角度が増える向き）
  // 金網の柱（崖の縁に沿う）。破れて無い所は柱だけ残す
  const fencePosts = [];
  for (let a = B.a0 + 0.6; a <= B.a1 - 0.2; a += B.fence.step) fencePosts.push(at(a, edge(a) + B.fence.back));
  // ---- 道（線と幅） ----
  const road = B.road.map(([a, r]) => P(a, r));
  const roadDist = (x, z) => {
    let best = Infinity;
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1], ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez;
      const k = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2));
      best = Math.min(best, Math.hypot(x - ax - ex * k, z - az - ez * k));
    }
    return best;
  };
  // ---- 置く物の床の広がり（草を生やさない所） ----
  const padC = at(B.pad.a, B.pad.r);
  const inPad = (x, z, m = 0) => {
    const dx = x - padC.x, dz = z - padC.z, ya = padC.yaw * DEG;
    const lx = dx * Math.cos(ya) - dz * Math.sin(ya), lz = dx * Math.sin(ya) + dz * Math.cos(ya);
    return Math.abs(lx) <= B.pad.half + m && Math.abs(lz) <= B.pad.half + m;
  };
  const inHut = (x, z, m = 0) => huts.some((h) => {
    const dx = x - h.x, dz = z - h.z, ya = h.yaw * DEG;
    const lx = dx * Math.cos(ya) - dz * Math.sin(ya), lz = dx * Math.sin(ya) + dz * Math.cos(ya);
    return Math.abs(lx) <= B.hut.r + 0.3 + m && Math.abs(lz) <= B.hut.len / 2 + 0.3 + m;
  });
  // 縦坑舎（地下壕の上の丸い建物。world/bunker-plan.js）のまわりのコンクリート
  const K = land.bunker, houseR = K.house.r + K.house.wall + 1.3;
  /** 草を生やさない所（道・発着場・兵舎の下・塔の下・縦坑舎のまわり） */
  const paved = (x, z) => {
    const [a, r] = polar(x, z);
    if (a < B.a0 - 1 || a > B.a1 + 5 || r < 150 || r > 205) return false;
    if (roadDist(x, z) < B.roadW + 0.2 || inPad(x, z, 0.3) || inHut(x, z)) return true;
    if (Math.hypot(x - K.S.x, z - K.S.z) < houseR) return true;
    return towers.some((t) => Math.hypot(x - t.x, z - t.z) < 2.8);
  };
  /** 木・森の小物を置かない度合い（0〜1）：基地の中と、門の外の車止めのまわり */
  const clear = (x, z) => {
    const [a, r] = polar(x, z);
    if (a < B.a0 - 6 || a > B.a1 + 10 || r < 140 || r > 215) return 0;
    const e = edge(Math.min(B.a1 + 4, Math.max(B.a0 - 1, a)));
    // 角度の外れ（m に直す）と、半径の外れ
    const da = Math.max(B.a0 - 0.4 - a, a - (B.a1 + 1.2), 0) * DEG * r, dr = Math.max(e - 0.5 - r, r - B.rOut, 0);
    let k = 1 - smooth(0, 3, Math.hypot(da, dr));
    // 門の外の道と車止め
    k = Math.max(k, 1 - smooth(B.roadW, B.roadW + 3, roadDist(x, z)));
    return k;
  };
  /** 基地の中か（地図の名前など） */
  const inside = (x, z) => clear(x, z) > 0.5;
  /** 踏み固めた土と砂利の度合い（0〜1。zones.path に足す＝地面の色が土・草がまばら・足音が土）：基地の中はまだらに、道・建物のまわりは濃く */
  const yard = (x, z) => {
    const [a, r] = polar(x, z);
    if (a < B.a0 - 2 || a > B.a1 + 6 || r < 150 || r > 206) return 0;
    const e = edge(Math.min(B.a1 + 4, Math.max(B.a0 - 1, a)));
    const da = Math.max(B.a0 + 0.3 - a, a - (B.a1 - 0.3), 0) * DEG * r, dr = Math.max(e + 3.5 - r, r - (B.rOut - 2), 0);
    const k = 1 - smooth(0, 4, Math.hypot(da, dr));
    if (k <= 0) return Math.max(0, 1 - smooth(B.roadW + 0.5, B.roadW + 3, roadDist(x, z))) * 0.8;
    // まだら：2 つの波を重ねた模様（0〜1）。草の島が残る
    const n = 0.5 + 0.25 * Math.sin(x * 0.19 + Math.sin(z * 0.13) * 2.1) + 0.25 * Math.cos(z * 0.23 + Math.sin(x * 0.11) * 1.7);
    let y = k * (0.25 + 0.6 * smooth(0.35, 0.75, n));
    // 道・発着場・兵舎・縦坑舎・塔のまわりは濃く
    const near = Math.min(roadDist(x, z) - B.roadW, Math.hypot(x - K.S.x, z - K.S.z) - houseR, Math.hypot(x - padC.x, z - padC.z) - B.pad.half * 1.2,
      ...huts.map((h) => Math.hypot(x - h.x, z - h.z) - B.hut.len / 2), ...towers.map((t) => Math.hypot(x - t.x, z - t.z) - 3));
    y = Math.max(y, k * (1 - smooth(0.5, 4.5, near)) * 0.9);
    return Math.min(1, y);
  };
  return {
    ...B, P, polar, edge, at, towers, huts, fencePosts, road, roadDist, paved, clear, inside, yard, inPad, padC,
    mastAt: at(B.mast.a, B.mast.r), shedAt: at(B.shed.a, B.shed.r, 180), boothAt: at(B.booth.a, B.booth.r, -90),
  };
}
