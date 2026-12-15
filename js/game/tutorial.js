// 教練（チュートリアル。利用者の指示 2026-11-13）：大廳の「教練」から選ぶ。試合と同じ森と村で、決まった相手（動きの決まった傀儡）を置き、
// 手順を 1 つずつこなす。手順は画面の左に出て、できた物に印が付く（ui/tutor-panel.js）。全部できたら達成。
//   共通：基本（動く・見回す・疾驅・攻擊・迴避）、致命（楯を崩して致命の一撃）、背刺（見回りの敵の背後から）、
//         搜索・簞笥（タンスに隠れた敵を引きずり出して致命の一撃）、搜索・寢臺（ベッドの下から）、
//         背刺・潛伏（タンスかベッドに隠れて待ち、部屋に入ってきた敵が背中を見せたら飛び出して背刺）、背刺・壁潛（壁に背を付けて待ち、通り過ぎた敵を背刺）。
//         2026-12-05 利用者の指示で暗殺を無くし、暗殺の教練（暗殺・簞笥・寢臺・潛伏・壁潛・迴避）を、致命攻撃と背刺の教練に作り替えた
//   必殺（大廳で選んでいる人物の必殺技。2026-11-25）。人物ごと：楯劍騎士（防禦）・祓魔僧（奇跡・奇跡・攻）。
//   前の專用技能の教練（反擊・奧義・強靱・剛力・鷹目・神怒）は、技能を無くしたので消した（利用者の指示 2026-11-25「今ある技は残しません」）
// 教練では時間で刻が進まず、自分は倒れない（体力が 3 割を切ると戻る）。計算だけ（PlayCanvas に依存しない）
import { moveFighter } from './movement.js';
import { BODY_TURN } from './data.js';
import { learnMiracle, selectMiracle } from './miracles.js';

const DEG = Math.PI / 180;
const wrap = (a) => ((a + 540) % 360) - 180;
const yawTo = (f, x, z) => Math.atan2(-(x - f.x), -(z - f.z)) / DEG;
const fwd = (yaw) => [-Math.sin(yaw * DEG), -Math.cos(yaw * DEG)];

/**
 * 教練の一覧。char：使う人物（null は大廳で選んでいる人物）、bots：相手（char・role・loadout）、
 * setup(ctx)：自分と相手を置く、steps：手順（text：画面に出す文、done(S)：できたか。S は試合の出来事から数えた記録）
 *   role：dummy（立っているだけ。倒れない）・guard（楯を構えて立つ。倒れない）・attacker（近づいて攻撃してくる。弱い）・
 *         patrol（f.patrol の点を順に行き来する。こちらに気づかない。f.patrolGate があれば、それが true になるまで待つ。
 *         f.patrolWait 秒、端で立ち止まる）・hidden（タンス・ベッドに隠れている）・
 *   retry(ctx)：自分が「やられた」とき（教練では倒れない）に、置き直してやり直す（無ければ、やり直さずそのまま続く）
 */
/** 一階建ての家の、一階のタンスとベッドの隠れ場所（家ごと）。道順（外 → 扉の内 → 部屋の奥）が 3 点ある家 */
function groundRooms(hides) {
  const byRoute = new Map();
  for (const s of hides) {
    if (!(s.route?.length >= 3)) continue;
    if (!byRoute.has(s.route)) byRoute.set(s.route, {});
    byRoute.get(s.route)[s.kind] = s;
  }
  return [...byRoute.values()];
}
/** 隠れている敵を探す教練（タンス・ベッド）の置き方：その家の扉の外に、家の方を向いて立つ */
function setupSearch(kind) {
  return ({ bots, hides, hiding, spawn }) => {
    const room = groundRooms(hides).find((r) => r[kind]);
    const spot = room?.[kind] || hides.find((s) => s.kind === kind);
    if (!spot) return;
    hiding.hide(bots[0], spot);
    const [a, b] = spot.route;
    spawn(a.x, a.z, yawTo(a, b.x, b.z));
  };
}
export const LESSONS = {
  basic: {
    name: '基本', char: null, desc: '動く・見回す・疾驅・攻擊・迴避を覚える。案山子が 1 人立っている',
    bots: [{ char: 'polearm', role: 'dummy' }],
    setup({ me, bots }) { place(bots[0], me, 8, 0); },   // 8 m 前（まっすぐ 5 m 歩いてもぶつからない）
    steps: [
      { text: '移動スティック（PC は W A S D）で 5 m 歩く', done: (S) => S.moved >= 5 },
      { text: '画面の右側をなぞって（PC はマウスで引いて）、向きを 90 度変える', done: (S) => S.turned >= 90 },
      { text: '疾驅ボタン（PC は Q）を押してから歩き出し、全速力で走る', done: (S) => S.sprinted },
      { text: '案山子に攻擊ボタン（PC は J）で 3 回当てる', done: (S) => S.hits >= 3 },
      { text: '迴避ボタン（PC はスペース）で避ける', done: (S) => S.dodges >= 1 },
    ],
  },
  // 致命攻撃（2026-12-05。利用者の指示）：楯を構えた案山子を攻め続け、スタミナが尽きて楯が崩れたら（ガードブレイク）、無防備な間に致命の一撃
  fatal: {
    name: '致命', char: null, desc: '楯を構えた敵を攻め続けて楯を崩し（スタミナが尽きると崩れる）、無防備な間に致命の一撃を入れる',
    bots: [{ char: 'shield', role: 'guard' }],
    setup({ me, bots }) { place(bots[0], me, 2.2, 0); },
    steps: [
      { text: '楯を構えた案山子に攻擊ボタン（PC は J）で攻め続け、楯を崩す（受けるたびに案山子のスタミナが減り、尽きると楯が弾かれる）', done: (S) => S.guardBreaks >= 1 },
      { text: '崩れて無防備な間に、攻擊ボタン（「致命」に変わる）で致命の一撃を入れる', done: (S) => S.fatals >= 1 },
    ],
  },
  // 背刺（2026-12-05。利用者の指示）：見回りの敵の背後に回って、攻擊ボタンで背刺（相手がどんな状態でも取れる。致命の一撃より弱い）
  backstab: {
    name: '背刺', char: null, desc: '見回りの敵の背後に回り、背刺を入れる（相手がどんな状態でも取れる。致命の一撃よりは弱い）',
    bots: [{ char: 'blunt', role: 'patrol' }],
    setup({ me, bots, isFree, spawn }) {
      // 開けた所で、敵はこちらに背を向けて、まっすぐ遠ざかっては戻る（向き直る端では立ち止まる）
      const f = bots[0];
      const clear = (ax, az, bx, bz) => {
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
        for (let i = 0; i <= n; i++) if (isFree && !isFree(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, 0.7)) return false;
        return true;
      };
      for (let k = 0; k < 12; k++) {
        const yaw = me.yaw + k * 30, [fx, fz] = fwd(yaw);
        const a = { x: me.x + fx * 4, z: me.z + fz * 4 }, b = { x: me.x + fx * 16, z: me.z + fz * 16 };
        if (!clear(me.x, me.z, b.x, b.z) && k < 11) continue;
        spawn?.(me.x, me.z, yaw);
        f.x = a.x; f.z = a.z; f.yaw = yaw;   // こちらに背を向ける
        f.patrol = [a, b];
        f.patrolWait = 2;
        break;
      }
    },
    steps: [
      { text: '見回りの敵の背後に、そっと近づく（後ろから近づくと、攻擊ボタンが「背刺」に変わる）', done: (S) => S.backReady },
      { text: '攻擊ボタン（PC は J）で背刺を入れる', done: (S) => S.backstabs >= 1 },
    ],
  },
  search: {
    name: '搜索・簞笥', char: null, desc: 'タンスに隠れている敵を見つけ出して引きずり出し、致命の一撃を入れる',
    bots: [{ char: 'archer', role: 'hidden' }],
    setup: setupSearch('wardrobe'),
    steps: [
      { text: '目の前の家に入る。どこかのタンスに敵が隠れている（家の外からは探せない）', done: (S) => S.inside },
      { text: 'タンスの前で搜索ボタン（PC は F）を押して、中を探す。見つけると引きずり出して、床に倒す', done: (S) => S.searched >= 1 },
      { text: '床に倒れて無防備な敵に、攻擊ボタン（「致命」に変わる）で致命の一撃', done: (S) => S.fatals >= 1 },
    ],
  },
  searchBed: {
    name: '搜索・寢臺', char: null, desc: 'ベッドの下に隠れている敵を見つけ出して引きずり出し、致命の一撃を入れる',
    bots: [{ char: 'polearm', role: 'hidden' }],
    setup: setupSearch('bed'),
    steps: [
      { text: '目の前の家に入る。ベッドの下に敵が隠れている（よく見ると、掛け布の陰に体が見える）', done: (S) => S.inside },
      { text: 'ベッドの前で搜索ボタン（PC は F）を押して、下を探す。見つけると引きずり出して、床に倒す', done: (S) => S.searched >= 1 },
      { text: '床に倒れて無防備な敵に、攻擊ボタン（「致命」に変わる）で致命の一撃', done: (S) => S.fatals >= 1 },
    ],
  },
  ambush: {
    name: '背刺・潛伏', char: null, desc: 'タンスかベッドに隠れて待ち、部屋に入ってきた敵が背中を見せたら、飛び出して背刺',
    bots: [{ char: 'blunt', role: 'patrol' }],
    setup({ me, bots, hides, isFree, spawn }) {
      // タンスとベッドが一階にある一階建ての家。扉の外に立ち、敵は扉の前の通りで待つ。自分が隠れたら、敵が部屋の奥まで入ってきて戻る
      const room = groundRooms(hides).find((r) => r.wardrobe && r.bed) || groundRooms(hides)[0];
      const spot = room?.wardrobe || room?.bed;
      if (!spot) return;
      const [a, b, c] = spot.route;
      spawn(a.x, a.z, yawTo(a, b.x, b.z));
      const ox = a.x - b.x, oz = a.z - b.z, ol = Math.hypot(ox, oz) || 1;
      let wait = { x: a.x + (ox / ol) * 2, z: a.z + (oz / ol) * 2 };
      for (const k of [6, 5, 4, 3]) {
        const p = { x: a.x + (ox / ol) * k, z: a.z + (oz / ol) * k };
        if (!isFree || isFree(p.x, p.z, 0.6)) { wait = p; break; }
      }
      const f = bots[0];
      f.x = wait.x; f.z = wait.z; f.yaw = yawTo(f, a.x, a.z);
      f.patrol = [wait, a, b, c];
      f.patrolWait = 2.5;
      f.patrolGate = () => !!me.hidden;
    },
    steps: [
      { text: '目の前の家に入る', done: (S) => S.inside },
      { text: 'タンスかベッドの前で潛伏ボタン（PC は E）を押して隠れる。隠れると、外の敵が家に入ってくる', done: (S) => S.hid },
      { text: '敵がすぐ前で背中を見せたら（攻擊ボタンが「背刺」に変わる）、攻擊ボタン（PC は J）で飛び出して背刺', done: (S) => S.backstabs >= 1 },
    ],
  },
  cover: {
    name: '背刺・壁潛', char: null, desc: '壁に背を付けて待ち、通り過ぎた敵を背刺する',
    bots: [{ char: 'blunt', role: 'patrol' }],
    setup({ me, bots, coverSegs, isFree, spawn }) {
      // 壁を選ぶ：家の外の壁のうち、見回りの道（壁から 1.4 m 外を、壁に沿って 2L m）に木・ほかの家の壁・樽などが無い、なるべく長い壁。
      // （前は 2 m 外。背刺は 1.9 m までしか届かないので、通り過ぎた敵に届くように近くを通らせる。2026-12-05）
      // 家と家の間の狭い路地の壁を選ぶと、見回りの敵が向かいの家にぶつかって通れない（2026-11-13 の確かめで分かった）
      const plan = (s) => {
        const len = Math.hypot(s.bx - s.ax, s.bz - s.az), tx = (s.bx - s.ax) / len, tz = (s.bz - s.az) / len;
        const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2, L = Math.min(6, len / 2 + 2);
        const a = { x: mx - tx * L + s.nx * 1.4, z: mz - tz * L + s.nz * 1.4 }, b = { x: mx + tx * L + s.nx * 1.4, z: mz + tz * L + s.nz * 1.4 };
        let ok = true;
        const n = Math.ceil((2 * L) / 0.5);
        for (let i = 0; i <= n && ok && isFree; i++) ok = isFree(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, 0.55);
        return { s, len, mx, mz, a, b, ok };
      };
      const pl = coverSegs.filter((s) => !s.inside).map(plan).sort((p, q) => (q.ok - p.ok) || (q.len - p.len))[0];
      if (!pl) return;
      // 壁の前に、壁の方を向いて立つ（壁潛ボタンが出る 0.9 m（game/cover.js の COVER_REACH）より内側）
      spawn(pl.mx + pl.s.nx * 0.55, pl.mz + pl.s.nz * 0.55, Math.atan2(pl.s.nx, pl.s.nz) / DEG);
      bots[0].patrol = [pl.a, pl.b];
      bots[0].x = pl.a.x; bots[0].z = pl.a.z;
    },
    steps: [
      { text: '壁の近くで壁潛ボタン（PC は E）を押して、壁に背を付ける', done: (S) => S.covered },
      { text: '敵が前を通り過ぎて背中を見せたら（攻擊ボタンが「背刺」に変わる）、攻擊ボタン（PC は J）で飛び出して背刺', done: (S) => S.backstabs >= 1 },
    ],
  },
  // 必殺技（利用者の指示 2026-11-25）：試合では 1 回だけだが、教練では何度でも使える（me.ultFree）。1 回目は、どの英雄も仮の属性の衝撃波
  ult: {
    name: '必殺', char: null, desc: '必殺ボタンで、英雄の必殺技を放つ（1 つの試合で 1 回だけ。延長戰でもう 1 回。必殺技の間は無敵）',
    bots: [{ char: 'shield', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'archer', role: 'dummy' }],
    setup({ me, bots }) {
      me.ultFree = true;
      place(bots[0], me, 3.5, 0); place(bots[1], me, 4, 120); place(bots[2], me, 4.5, -120);
    },
    steps: [
      { text: '必殺ボタン（PC は G）で必殺技を放つ', done: (S) => S.ult },
      { text: '必殺技を、2 人以上に当てる', done: (S) => S.ultHits >= 2 },   // 前は「衝撃波で吹き飛ばす」（1 回目の仮の技）。英雄ごとの技は吹き飛ばさない物もある
    ],
  },
  // 操（③-2。2026-11-28）：試合では刻の報酬で「操」を選ぶと使える（纏の次）。教練では初めから使え、待ち時間が短い（4 秒）
  control: {
    name: '操', char: null, desc: '操ボタンで、英雄の属性を操る技を出す（試合では、刻の報酬で纏の次に「操」を選ぶと使える）',
    bots: [{ char: 'sword', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'archer', role: 'dummy' }],
    setup({ me, bots }) {
      me.ctrl = { cool: 0 }; me.ctrlFree = true;
      place(bots[0], me, 3, 0); place(bots[1], me, 4.5, 25); place(bots[2], me, 5, -25);
    },
    steps: [
      { text: '操ボタン（PC は B）で技を出す（天啓聖者は、神罰雷などの攻める奇跡を当てる）', done: (S) => S.controls >= 1 || S.holyMarks >= 1 },
      { text: '待ち時間が明けたら、もう一度出す', done: (S) => S.controls >= 2 || S.holyMarks >= 2 },
    ],
  },
  shield: {
    name: '防禦', char: 'shield', desc: '楯で攻撃を受け止め、楯擊で返す（蒼溟聖騎）',
    bots: [{ char: 'sword', role: 'attacker' }],   // 紫電劍聖（雙劍）。前は長劍を持たせた（2026-12-01 から武器は英雄ごとに 1 つ）
    setup({ me, bots }) { place(bots[0], me, 8, 0); },   // 8 m 前（まっすぐ 5 m 歩いてもぶつからない）
    steps: [
      { text: '左手ボタン（防禦。PC は K）を押したまま、敵の攻撃を楯で 3 回受ける', done: (S) => S.guarded >= 3 },
      { text: '楯擊ボタン（PC は U）で、敵に楯擊を当てる', done: (S) => S.shieldHits >= 1 },
    ],
  },
  // 奇跡（2026-11-17。利用者の指示：祓魔僧の奇跡）：試合では刻の褒美で覚えるが、教練では初めから 4 つ覚えている
  miracle: {
    name: '奇跡', char: 'cleric', desc: '左手の護符で奇跡を唱える。替ボタンで唱える奇跡を替える（天啓聖者）',
    bots: [{ char: 'polearm', role: 'dummy' }],
    setup({ me, bots }) {
      me.miracle = { owned: [], sel: 0, cool: {} };   // 試合では初めから全部の奇跡を使えるが、教練では 4 つ（替える順番を手順に合わせる）
      for (const id of ['flame', 'heal', 'wall', 'revive']) learnMiracle(me, id);
      selectMiracle(me, 'flame');
      place(bots[0], me, 3, 0);
    },
    steps: [
      { text: '奇跡ボタン（PC は K）で「淨炎」を唱え、鎚矛に清めの炎をまとわせる', done: (S) => S.miracles.flame },
      { text: '炎をまとった鎚矛で案山子を打ち、燃やす', done: (S) => S.ignited >= 1 },
      { text: '替ボタン（PC は H）で「治癒」に替えて唱える', done: (S) => S.miracles.heal },
      { text: '「光壁」に替えて唱え、前に光の壁を張る', done: (S) => S.miracles.wall },
    ],
  },
  // 奇跡・攻（2026-11-17。奇跡の 2 回目）：天光柱・聖火彈・神罰雷で、離れた案山子を攻める
  miracleStrike: {
    name: '奇跡・攻', char: 'cleric', desc: '天光柱・聖火彈・神罰雷で、離れた敵を攻める（天啓聖者）',
    bots: [{ char: 'polearm', role: 'dummy' }, { char: 'shield', role: 'dummy' }, { char: 'blunt', role: 'dummy' }],
    setup({ me, bots, isFree, insideHouse, heightAt, spawn }) {
      me.miracle = { owned: [], sel: 0, cool: {} };   // 教練では攻める奇跡の 3 つだけ
      for (const id of ['pillar', 'fireball', 'thunder']) learnMiracle(me, id);
      selectMiracle(me, 'pillar');
      // 開けた所を探す：前 18 m・左右 3 m に、木・岩・家が無く、地面の高さがほぼ同じ所（火の玉と雷の槍が、途中の物に当たらないように）
      const open = (x, z, h0) => (!isFree || isFree(x, z, 0.9)) && !(insideHouse && insideHouse(x, z)) && (!heightAt || Math.abs(heightAt(x, z) - h0) < 1.0);
      const lane = (x, z, yaw) => {
        const h0 = heightAt ? heightAt(x, z) : 0, [fx, fz] = fwd(yaw), rx = Math.cos(yaw * DEG), rz = -Math.sin(yaw * DEG);
        for (let d = 1; d <= 18; d++) for (const s of [-3, 0, 3]) if (!open(x + fx * d + rx * s * (d / 18), z + fz * d + rz * s * (d / 18), h0)) return false;
        return true;
      };
      search: for (let r = 0; r <= 80; r += 8) {
        for (let k = 0; k < (r ? 12 : 1); k++) {
          const a = k * 30 * DEG, x = me.x + Math.cos(a) * r, z = me.z + Math.sin(a) * r;
          if (!open(x, z, heightAt ? heightAt(x, z) : 0)) continue;
          for (let yaw = 0; yaw < 360; yaw += 30) if (lane(x, z, yaw)) { spawn?.(x, z, yaw); break search; }
        }
      }
      place(bots[0], me, 10, 0); place(bots[1], me, 13, 12); place(bots[2], me, 15, -10);
    },
    steps: [
      { text: '奇跡ボタン（PC は K）で「天光柱」を唱え、降ってくる光の柱を案山子に当てる', done: (S) => S.strikeHits.pillar >= 1 },
      { text: '替ボタン（PC は H）で「聖火彈」に替えて唱え、火の玉を案山子に当てる', done: (S) => S.strikeHits.fireball >= 1 },
      { text: '「神罰雷」に替えて、案山子を狙って雷の槍を投げ、当てる', done: (S) => S.strikeHits.thunder >= 1 },
    ],
  },
  // 耕屍を操作する（2026-12-05。利用者の指示「チュートリアルで、キャラかクリーチャーかを選び、操作できる」）：大廳の教練で「魔物」を選ぶと出る。
  //   creature：操作する魔物（game/creatures.js の becomeCreature）。案山子は 3 人：前（ふつう）・左（重い鎧。一撃目ではひるまない）・右（楯を構える）
  farmer: {
    name: '耕屍', creature: 'farmer', desc: '耕屍を操作する。鍬の連擊・強擊・拘束・致命攻撃と、出血を覚える（耕屍は走れない）',
    bots: [{ char: 'sword', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'shield', role: 'guard' }],
    setup({ me, bots }) {
      place(bots[0], me, 2.3, 0);
      place(bots[1], me, 3.6, -60);   // 左
      bots[1].toughness = 'heavy';     // 重い鎧（ヘビーアーマー）：ふつうの攻撃ではひるまない
      place(bots[2], me, 4.4, 60);    // 右
    },
    steps: [
      { text: '移動スティック（PC は W A S D）で 3 m 歩く（耕屍は走れない）', done: (S) => S.moved >= 3 },
      { text: '前の案山子に、攻擊ボタンを短く押して一撃目、続けてもう一度押して二撃目（PC は J）。二撃目が当たると吹き飛ぶ', done: (S) => S.blown >= 1 },
      { text: '左の重い鎧の案山子に、攻擊ボタンを長押しして強擊（PC は J を長押し）。一撃目ではひるまない相手も、地面に叩きつけて突っ伏させる', done: (S) => S.slammed >= 1 },
      { text: '画面の下の氣力が満ちたら、右の楯を構えた案山子の方を向いて拘束ボタン（PC は G）。楯の上から引き倒して無防備にする', done: (S) => S.hooked >= 1 },
      { text: '無防備な間に、正面から攻擊ボタン（「致命」に変わる）で致命攻撃', done: (S) => S.fatals >= 1 },
      { text: '鍬を当て続けて、相手の出血を 100% にする（体力の上限の 4 分の 1 を奪い、血の跡が残る）', done: (S) => S.bleeds >= 1 },
    ],
  },
  // 誦屍を操作する（2026-12-05。利用者の指示）：大廳の教練で「魔物」→ 誦屍。案山子は 3 人：すぐ前（連擊）・少し先の左右（呪詛の衝撃波）。
  //   教練では氣力が 5 倍の速さで溜まる（energyFast。呪詛を何度も試せるように。試合では 1 つに 15 秒）
  preacher: {
    name: '誦屍', creature: 'preacher', desc: '誦屍を操作する。本の連擊・讀經・屍の召喚・闇の呪詛（連鎖・呪いで即死）を覚える（誦屍は遅く、走れない）',
    bots: [{ char: 'sword', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'shield', role: 'dummy' }],
    setup({ me, bots }) {
      me.energyFast = 0.2;
      place(bots[0], me, 2.1, 0);
      place(bots[1], me, 6.5, -14);   // 左の先
      place(bots[2], me, 7.0, 16);    // 右の先
    },
    steps: [
      { text: '移動スティック（PC は W A S D）で 3 m 歩く（走れない）', done: (S) => S.moved >= 3 },
      { text: '前の案山子に、攻擊ボタンを続けて 3 回押す（PC は J）。3 回目で押し返す', done: (S) => S.pushes >= 1 },
      { text: '攻擊ボタンを長押しして讀經（PC は J を長押し）。自分とまわりの屍が狂信になる', done: (S) => S.zealous },
      { text: '召喚ボタン（PC は B）で屍を呼ぶ（氣力 1 つ）。ずっと付いてくる', done: (S) => S.summons >= 1 },
      { text: '氣力が 2 つ満ちたら、先の案山子を向いて呪詛ボタン（PC は G）。闇の衝撃波で呪いを溜める', done: (S) => S.curseHits >= 1 },
      { text: '付いてくる屍を衝撃波に入れると、屍からも衝撃波が出る（連鎖）', done: (S) => S.chains >= 1 },
      { text: '呪いを 100% にする（体から闇の輝石が突き出て、即死する）', done: (S) => S.cursedKills >= 1 },
    ],
  },
  // 鎖童を操作する（2026-12-05。利用者の指示「鎖童：基本的に四足歩行だが攻撃時などは二足歩行に一時的になることもある」）：大廳の教練で「魔物」→ 鎖童。
  //   2026-12-06：技を作り直した（連擊 4 段・擲球・騎頸）。案山子は 4 人：すぐ前（連擊）・左の先（擲球）・右の先の楯を構えた案山子（縛鎖 → 致命）・
  //   後ろの遠く（走って騎頸）。教練では氣力が 5 倍の速さで溜まる
  thrall: {
    name: '鎖童', creature: 'thrall', desc: '鎖童を操作する。四つ足で這い回り、立ち上がって鉄球を振るう連擊・擲球・騎頸・縛鎖・致命攻撃を覚える',
    bots: [{ char: 'sword', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'shield', role: 'guard' }, { char: 'polearm', role: 'dummy' }],
    setup({ me, bots }) {
      me.energyFast = 0.2;
      place(bots[0], me, 1.9, 0);
      place(bots[1], me, 3.8, -40);   // 左の先
      place(bots[2], me, 4.2, 42);    // 右の先（楯を構える）
      place(bots[3], me, 9, 180);     // 後ろの遠く（走って騎頸）
    },
    steps: [
      { text: '移動スティック（PC は W A S D）で 3 m 這う。スティックを端まで倒すと四つ足で走る', done: (S) => S.moved >= 3 },
      { text: '前の案山子に、攻擊ボタンを続けて 4 回押す（PC は J）。上から振りかぶり・上から叩きつけ・下から振り上げ、4 回目はまわって吹き飛ばす', done: (S) => S.spins >= 1 },
      { text: '左の先の案山子を向いて、攻擊ボタンを長押し（PC は J を長押し）。深く溜めて大きく跳び、鉄球を投げつけて吹き飛ばす', done: (S) => S.leaps >= 1 },
      { text: '氣力が満ちたら、後ろの遠くの案山子へスティックを端まで倒して走り（PC は Shift と W）、走りながら攻擊ボタン（「騎頸」に変わる）。飛びかかって肩に乗り、頭を叩く', done: (S) => S.rides >= 1 },
      { text: '氣力が満ちたら、楯を構えた案山子を向いて縛鎖ボタン（PC は G）。駆け寄って鎖で足を縛り、引き倒す（楯では防げない）', done: (S) => S.hooked >= 1 },
      { text: '無防備な間に、正面から攻擊ボタン（「致命」に変わる）で、鉄球を頭の上から叩きつける', done: (S) => S.fatals >= 1 },
    ],
  },
  // 叢鬼を操作する（2026-12-06。利用者の指示「大体地中に潜伏しており、姿を現しているのは頭部のみ。敵が近くを通ったら、地上に飛び出ます」）：
  //   大廳の教練で「魔物」→ 叢鬼。案山子は 3 人：前の少し先（潜って近づき、飛び出して連擊）・左の先（強擊のツル）・右（抱擁）。教練では氣力が 5 倍の速さで溜まる
  thicket: {
    name: '叢鬼', creature: 'thicket', desc: '叢鬼を操作する。地中に潜み、近づいて飛び出す。腕とツルの連擊・ツルの強擊・抱擁を覚える（致命攻撃は受けない）',
    bots: [{ char: 'sword', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'shield', role: 'guard' }],
    setup({ me, bots }) {
      me.energyFast = 0.2;
      place(bots[0], me, 4.6, 0);     // 前の少し先
      place(bots[1], me, 5.2, -55);   // 左の先
      place(bots[2], me, 3.6, 60);    // 右（楯を構える）
    },
    steps: [
      { text: '移動スティック（PC は W A S D）で 3 m 歩く', done: (S) => S.moved >= 3 },
      { text: '潛地ボタン（PC は B）で地中に潜る。頭だけが地面から出る（土の上だけ。道・広場・家の中・水の中は潜れない）', done: (S) => S.burrows >= 1 },
      { text: '地中のまま、前の案山子の方へ 1.5 m 這う（地中はゆっくり。遠くからは見えない）', done: (S) => S.crawled >= 1.5 },
      { text: '案山子のそばで攻擊ボタン（PC は J）を押して、地上へ飛び出す。地中ではボタンが「躍出」に変わる。飛び出す瞬間は受ける傷が半分', done: (S) => S.emerges >= 1 },
      { text: '前の案山子に、攻擊ボタンを続けて 2 回押す。1 回目は右腕で殴り、2 回目は腕からツルが伸びて叩く', done: (S) => S.vines >= 1 },
      { text: '左の先の案山子を向いて、攻擊ボタンを長押し（PC は J を長押し）。深くかがんで震え、ツルを伸ばして遠くまで叩きつける', done: (S) => S.lashes >= 1 },
      { text: '氣力が満ちたら、右の楯を構えた案山子のそばで抱擁ボタン（PC は G）。両腕を広げて抱きしめ、全身の草で刺す（楯では防げない）', done: (S) => S.hugs >= 1 },
    ],
  },
  // 籠屍を操作する（2026-12-07。利用者の指示「籠蜘蛛」）：大廳の教練で「魔物」→ 籠屍。案山子は 4 人：すぐ前（連擊）・左の先（体当たりと転がり）・
  //   右の楯を構えた案山子（押潰）・後ろの遠く（跳躍）。教練では氣力が 5 倍の速さで溜まる
  cage: {
    name: '籠屍', creature: 'cage', desc: '籠屍を操作する。人の脚 8 本で歩く大きな籠。脚で薙ぎ払い・叩きつけ・踏み鳴らす連擊、体当たりと転がり、押潰、跳躍を覚える（致命攻撃は受けない）',
    bots: [{ char: 'sword', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'shield', role: 'guard' }, { char: 'polearm', role: 'dummy' }],
    setup({ me, bots }) {
      me.energyFast = 0.2;
      place(bots[0], me, 2.4, 0);     // すぐ前
      place(bots[1], me, 4.4, -50);   // 左の先
      place(bots[2], me, 2.6, 62);    // 右（楯を構える）
      place(bots[3], me, 7.0, 180);   // 後ろの遠く
    },
    steps: [
      { text: '移動スティック（PC は W A S D）で 3 m 歩く（籠屍は遅く、走れない。大きいので家には入れない）', done: (S) => S.moved >= 3 },
      { text: '前の案山子に、攻擊ボタンを続けて 3 回押す（PC は J）。脚で薙ぎ払い・叩きつけ、3 回目は籠を揺らして脚をばらばらに叩きつける', done: (S) => S.stomps >= 1 },
      { text: '左の先の案山子を向いて、攻擊ボタンを長押し（PC は J を長押し）。深く溜めて籠ごと体当たりし、そのまま前へ倒れる（倒れる籠にも当たる）', done: (S) => S.tackles >= 1 },
      { text: '倒れている間に、もう一度攻擊ボタンを長押し。籠を転がして前の相手を轢き、起き上がる（押さなければ、そのまま起き上がる）', done: (S) => S.rolls >= 1 },
      { text: '氣力が満ちたら、右の楯を構えた案山子のそばで押潰ボタン（PC は B）。脚で捕まえ、籠を振り上げて 2 回押し潰す（楯では防げない）', done: (S) => S.crushes >= 1 },
      { text: '氣力が 2 つ満ちたら、後ろの遠くの案山子を向いて跳躍ボタン（PC は G）。低く溜めて高く跳び、落ちた所のまわりを吹き飛ばす（真下は突っ伏す）', done: (S) => S.leapHits >= 1 },
    ],
  },
  hatchet: {
    // 斧屍（2026-12-11。利用者の指示「斧屍も実装してください」。技は Claude の案）。手斧を投げた後は拾うまで素手。
    //   教練では氣力が 5 倍の速さで溜まり、右の楯の案山子は疲れている（スタミナが少なく、手斧の連擊でも数回で崩れる）
    name: '斧屍', creature: 'hatchet', desc: '斧屍を操作する。手斧の素早い連擊・投斧（投げた手斧は拾うまで素手）・叩斬（木の物を一撃で壊す）・致命攻撃を覚える（斧屍は走れない）',
    bots: [{ char: 'sword', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'polearm', role: 'dummy' }, { char: 'shield', role: 'guard' }],
    setup({ me, bots }) {
      me.energyFast = 0.2;
      place(bots[0], me, 2.2, 0);      // すぐ前
      place(bots[1], me, 10.0, -35);   // 左の遠く（投斧の的）
      place(bots[2], me, 4.2, 40);     // 右の先（叩斬の的）
      place(bots[3], me, 3.0, 100);    // 右（疲れた楯の案山子）
      bots[3].stats.maxStamina = bots[3].stamina = 24;
    },
    steps: [
      { text: '移動スティック（PC は W A S D）で 3 m 歩く（斧屍は走れない）', done: (S) => S.moved >= 3 },
      { text: '前の案山子に、攻擊ボタンを短く押して一撃目、続けてもう一度押して二撃目（PC は J）。斜めに叩き下ろし、横に払う', done: (S) => S.axeCombos >= 1 },
      { text: '左の遠くの案山子を向いて、攻擊ボタンを長押し（PC は J を長押し）。手斧を投げる（見ている上下の向きで、遠くへも山なりに届く）', done: (S) => S.axeHits >= 1 },
      { text: '投げた後は素手になる（攻擊ボタンが「素手」）。手斧が落ちた所まで歩いて拾う（拾わなくても 20 秒で手元に戻る）', done: (S) => S.axePicks >= 1 },
      { text: '画面の下の氣力が満ちたら、右の先の案山子へ寄って叩斬ボタン（PC は G）。両手で右から全身で薙ぎ払う（扉・タンス・ベッド・木は一撃で壊れる）', done: (S) => S.cleaves >= 1 },
      { text: '右の楯を構えた案山子に攻擊ボタンで攻め続け、楯を崩す（この案山子は疲れていて、すぐ崩れる）', done: (S) => S.guardBreaks >= 1 },
      { text: '無防備な間に、正面から攻擊ボタン（「致命」に変わる）で、頭上へ振りかぶって叩き込む', done: (S) => S.fatals >= 1 },
    ],
  },
  forkman: {
    // 黑叉（2026-12-14。利用者の指示「5体ほどで徘徊する洗練された農家たち」と叉の型の技。残りの技は Claude の案）。
    //   教練では氣力が 5 倍の速さで溜まり、右の楯の案山子は疲れている（スタミナが少なく、すぐ崩れる）
    name: '黑叉', creature: 'forkman', desc: '黑叉を操作する。三段の連擊・三歩踏み込む強擊と二段目・柄で押し出す押出・走り込む突貫・致命攻撃を覚える（黑叉は走れる）',
    bots: [{ char: 'sword', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'polearm', role: 'dummy' }, { char: 'shield', role: 'guard' }],
    setup({ me, bots }) {
      me.energyFast = 0.2;
      place(bots[0], me, 2.4, 0);      // すぐ前（連擊）
      place(bots[1], me, 4.4, -35);    // 左の先（強擊：三歩踏み込んで叩きつける）
      place(bots[2], me, 6.4, 40);     // 右の遠く（突貫）
      place(bots[3], me, 2.0, 100);    // 右（疲れた楯の案山子。押出・崩す）
      bots[3].stats.maxStamina = bots[3].stamina = 30;
    },
    steps: [
      { text: '移動スティック（PC は W A S D）で 3 m 歩く（黑叉は走れる）', done: (S) => S.moved >= 3 },
      { text: '前の案山子に、攻擊ボタンを続けて 3 回押す（PC は J）。一歩踏み込んですくい突き → 胸への突き → 右から左へ薙ぎ払う（三撃目は吹き飛ばす）', done: (S) => S.forkCombos >= 1 },
      { text: '左の先の案山子を向いて、攻擊ボタンを長押し（PC は J を長押し）。叉を振りかぶって溜めながら三歩進み、地面へ叩きつける', done: (S) => S.slammed >= 1 },
      { text: 'もう一度強擊を出し、叩きつけた後に攻擊ボタンをもう一度押す。叉を引き抜きざまにすくい上げて跳ね飛ばす', done: (S) => S.forkHeaves >= 1 },
      { text: '右の楯を構えた案山子のそばで押出ボタン（PC は B。氣力 1 つ）。柄の中ほどで押し出す（楯の上からも押す）', done: (S) => S.shoves >= 1 },
      { text: '氣力が 2 つ満ちたら、右の遠くの案山子を向いて突貫ボタン（PC は G）。叉を腰で構えて走り込み、突き上げる', done: (S) => S.charges >= 1 },
      { text: '右の楯を構えた案山子に攻擊ボタンで攻め続け、楯を崩す（この案山子は疲れていて、すぐ崩れる）', done: (S) => S.guardBreaks >= 1 },
      { text: '無防備な間に、正面から攻擊ボタン（「致命」に変わる）で、胸へ突き立てて押し倒し、突き下ろす', done: (S) => S.fatals >= 1 },
    ],
  },
  torchman: {
    // 紅炬（2026-12-14。利用者の指示「鉈と松明型」・特殊攻撃「松明を口元に構え、火を吹く」。残りの技は Claude の案）。
    //   教練では氣力が 5 倍の速さで溜まり、右の楯の案山子は疲れている（スタミナが少なく、すぐ崩れる）。楯の案山子は炎の届かない真横に置く
    name: '紅炬', creature: 'torchman', desc: '紅炬を操作する。鉈と松明の三段の連擊・叩き割る強擊と松明の叩きつけ・火を吹く火吹・焼き払う燎原・致命攻撃を覚える（紅炬は走れる）',
    bots: [{ char: 'sword', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'polearm', role: 'dummy' }, { char: 'shield', role: 'guard' }],
    setup({ me, bots }) {
      me.energyFast = 0.2;
      place(bots[0], me, 2.2, 0);      // すぐ前（連擊）
      place(bots[1], me, 2.8, -40);    // 左の前（強擊と叩きつけ）
      place(bots[2], me, 4.2, 35);     // 右の先（火吹・燎原）
      place(bots[3], me, 2.0, 105);    // 右の真横（疲れた楯の案山子。崩す）
      bots[3].stats.maxStamina = bots[3].stamina = 30;
    },
    steps: [
      { text: '移動スティック（PC は W A S D）で 3 m 歩く（紅炬は走れる）', done: (S) => S.moved >= 3 },
      { text: '前の案山子に、攻擊ボタンを続けて 3 回押す（PC は J）。踏み込んで袈裟に斬る → 斬り上げる → 燃える松明で殴りつける（三撃目は燃やして吹き飛ばす）', done: (S) => S.torchCombos >= 1 },
      { text: '左の前の案山子を向いて、攻擊ボタンを長押し（PC は J を長押し）。鉈を振りかぶって踏み込み、真上から叩き割る', done: (S) => S.slammed >= 1 },
      { text: 'もう一度強擊を出し、叩き割った後に攻擊ボタンをもう一度押す。松明を地面へ叩きつけて、火の粉を散らす', done: (S) => S.flares >= 1 },
      { text: '右の先の案山子を向いて、火吹ボタン（PC は B。氣力 1 つ）。松明を口元に構えて、前へ火を吹く（草・木に火が移る）', done: (S) => S.breaths >= 1 },
      { text: '氣力が 2 つ満ちたら、燎原ボタン（PC は G）。火を吹きながら左から右へ振り、前を広く焼き払う（吹いている間はひるまない）', done: (S) => S.sweeps >= 1 },
      { text: '右の真横の楯を構えた案山子に攻擊ボタンで攻め続け、楯を崩す（この案山子は疲れていて、すぐ崩れる）', done: (S) => S.guardBreaks >= 1 },
      { text: '無防備な間に、正面から攻擊ボタン（「致命」に変わる）で、鉈で斬り倒して松明を押し付ける', done: (S) => S.fatals >= 1 },
    ],
  },
  headsman: {
    // 處刑人（2026-12-11。利用者の指示「チェーンソー男も実装してください」。技は Claude の案）。チェーンソーは当てている間ずっと削る。
    //   2026-12-12（利用者の指示）：點火（エンジンをかける）・蹴擊（尻もち）・轟回（振り回しながら突進）に替えた。咆哮・突進は無くした。
    //   教練では氣力が 5 倍の速さで溜まり、右の楯の案山子は疲れている（スタミナが少なく、削り続けるとすぐ崩れる）
    name: '處刑人', creature: 'headsman', desc: '處刑人を操作する。エンジンをかける點火・削り続ける連擊・尻もちをつかせる蹴擊・突っ込む轟回・致命攻撃を覚える（處刑人は走れない）',
    bots: [{ char: 'sword', role: 'dummy' }, { char: 'blunt', role: 'dummy' }, { char: 'polearm', role: 'dummy' }, { char: 'shield', role: 'guard' }],
    setup({ me, bots }) {
      me.energyFast = 0.2;
      place(bots[0], me, 2.4, 0);      // すぐ前
      place(bots[1], me, 5.4, -40);    // 左の先（轟回の的）
      place(bots[2], me, 2.0, 35);     // 右の前（蹴擊の的）
      place(bots[3], me, 2.6, 70);     // 右（疲れた楯の案山子）
      bots[3].stats.maxStamina = bots[3].stamina = 30;
    },
    steps: [
      { text: '移動スティック（PC は W A S D）で 3 m 歩く（處刑人は走れない。エンジンの音が遠くまで聞こえる）', done: (S) => S.moved >= 3 },
      { text: '點火ボタン（PC は B。氣力 1 つ）で紐を引いて、エンジンをかける（20 秒で勝手に切れる。切れている間のチェーンソーは削らず、弱く当たるだけ）', done: (S) => S.ignites >= 1 },
      { text: '前の案山子に、攻擊ボタンを短く押して一撃目、続けてもう一度押して二撃目（PC は J）。踏み込んで横に薙ぎ、低くかがむまで刻み下ろす（当てている間ずっと削る。エンジンが切れたら、もう一度點火）', done: (S) => S.sawCombos >= 1 },
      { text: '右の前の案山子を向いて、攻擊ボタンを長押し（PC は J を長押し）。右足で胸を蹴り、尻もちをつかせる', done: (S) => S.kicks >= 1 },
      { text: '氣力が 2 つ満ちたら、左の先の案山子を向いて轟回ボタン（PC は G）。ひるまず、チェーンソーを振り回しながら突っ込む', done: (S) => S.spins >= 1 },
      { text: '右の楯を構えた案山子にチェーンソーを当て続け、楯を崩す（この案山子は疲れていて、すぐ崩れる）', done: (S) => S.guardBreaks >= 1 },
      { text: '無防備な間に、正面から攻擊ボタン（「致命」に変わる）で、蹴り倒して振り下ろす', done: (S) => S.fatals >= 1 },
    ],
  },
};
/** 大廳に並べる順（creature の教練は、大廳で「魔物」を選んだ時だけ出る） */
export const LESSON_ORDER = ['basic', 'fatal', 'backstab', 'search', 'searchBed', 'ambush', 'cover', 'ult', 'control', 'shield', 'miracle', 'miracleStrike', 'farmer', 'preacher', 'thrall', 'thicket', 'cage', 'hatchet', 'headsman', 'forkman', 'torchman'];

/** 相手を、自分の向きから右へ ang 度の向きに d m、さらに右へ side m ずらして置き、こちらを向かせる */
function place(f, me, d, ang = 0, side = 0) {
  const yaw = me.yaw - ang;   // 向きの角度は左回りが正
  const [fx, fz] = fwd(yaw), rx = Math.cos(yaw * DEG), rz = -Math.sin(yaw * DEG);
  f.x = me.x + fx * d + rx * side; f.z = me.z + fz * d + rz * side;
  f.yaw = yawTo(f, me.x, me.z);
}

/**
 * 教練の相手（動きの決まった傀儡）：bot（game/bot.js）と同じ形（update・combatInput）で動く
 * @param {object} f 戦う人
 * @param {string} role dummy・guard・attacker・patrol・hidden
 * @param {object} me 自分（向く相手・攻める相手）
 */
export function createTutorBot(f, role, me, { real = false } = {}) {
  const input = { forward: 0, strafe: 0, run: false, yaw: f.yaw, pitch: 0 };
  let tap = false, cd = 1.2, leg = 1, dir = 1, wait = 0, stuck = 0, started = false;
  // 倒れない案山子（dummy・guard）。攻めてくる相手は弱くする（教練で自分が倒れないように）。
  // real：訓練場（2026-12-12）。体力・攻撃はその英雄のまま（倒れないのは deathless）。still：向きも変えずに立つだけ
  if (!real && (role === 'dummy' || role === 'guard')) { f.stats.maxHp = f.stats.hp = 5000; }
  if (!real && role === 'attacker') f.stats.attack *= 0.35;
  return {
    fighter: f,
    alert() {}, knowSpot() {}, forget() {},
    update(dt, world) {
      // riddenBy：鎖童の騎頸で肩に乗られている間は動かない（上の鎖童の方へ向き直ろうとして回り続けないように。2026-12-06）
      if (!f.alive || f.hidden || f.helpless > 0 || f.riddenBy || (f.action && ['critical', 'critted', 'downed', 'getup', 'dragged', 'hideIn', 'hideOut'].includes(f.action.kind))) return 0;
      cd -= dt;
      input.forward = 0; input.strafe = 0; input.run = false;
      let want = f.yaw;
      if (role === 'patrol' && f.patrol) {
        // 点を順に行き来する（端で立ち止まって引き返す）。待つ条件（patrolGate）があれば、それまでその場に立つ
        if (!started) started = !f.patrolGate || f.patrolGate();
        if (started && (wait -= dt) <= 0) {
          const g = f.patrol[leg];
          if (Math.hypot(g.x - f.x, g.z - f.z) < 0.5) {
            if (leg + dir < 0 || leg + dir >= f.patrol.length) { dir = -dir; wait = f.patrolWait || 0; }
            leg += dir;
          }
          want = yawTo(f, f.patrol[leg].x, f.patrol[leg].z);
          if (wait <= 0) input.forward = 0.55;   // ゆっくり歩く（こちらには気づかない）
        }
      } else if (me.alive && role !== 'still') {
        want = yawTo(f, me.x, me.z);
        if (role === 'attacker') {
          const d = Math.hypot(me.x - f.x, me.z - f.z);
          if (d > 1.9) input.forward = 0.8;
          else if (cd <= 0 && !f.action) { tap = true; cd = 1.3 + Math.random() * 0.6; }
        }
      }
      // 向きは鎧の重さの速さで変える（bot と同じ）
      const turn = (BODY_TURN.turn[f.weight] || BODY_TURN.turn.medium) * dt, dy = wrap(want - f.yaw);
      input.yaw = f.yaw + Math.sign(dy) * Math.min(Math.abs(dy), turn);
      const px = f.x, pz = f.z;
      const mag = moveFighter(f, input, dt, world);
      // 見回り：何かにつかえて 1 秒進めなければ、引き返す
      if (role === 'patrol') {
        stuck = input.forward > 0 && Math.hypot(f.x - px, f.z - pz) < 0.2 * dt ? stuck + dt : 0;   // 歩こうとしているのに進まない
        if (stuck > 1) { dir = -dir; leg = Math.max(0, Math.min(f.patrol.length - 1, leg + dir)); stuck = 0; }
      }
      f.gait = mag > 0.05 ? 'walk' : 'still';
      return mag;
    },
    get combatInput() {
      const attack = tap;
      tap = false;
      return { attack, left: role === 'guard', dodge: false, moveX: 0, moveY: 0 };
    },
  };
}

/**
 * 教練の記録：試合の出来事を数え、手順ができたか見る
 * @param {object} lesson LESSONS の 1 つ
 * @param {{ me, combat, cover, match, hiding }} o
 */
export function createTutorState(lesson, { me, combat, cover, match }) {
  const S = { moved: 0, turned: 0, sprinted: false, hits: 0, dodges: 0, inside: false, searched: 0, kills: 0, covered: false, hid: false,
    fatals: 0, backstabs: 0, guardBreaks: 0, backReady: false, guarded: 0, ult: false, ultHits: 0, shieldHits: 0, controls: 0, holyMarks: 0,
    miracles: {}, ignited: 0, strikeHits: { pillar: 0, fireball: 0, thunder: 0 },
    blown: 0, slammed: 0, hooked: 0, bleeds: 0,     // 耕屍の教練：吹き飛ばした・叩きつけた・引き倒した・出血させた
    pushes: 0, zealous: false, summons: 0, curseHits: 0, chains: 0, cursedKills: 0,   // 誦屍の教練：押し返した・狂信になった・呼んだ・呪詛が当たった・連鎖させた・呪い殺した
    leaps: 0, spins: 0, rides: 0,   // 鎖童の教練：擲球が当たった・連擊の 4 段目が当たった・騎頸で肩に乗った（引き倒しは耕屍と同じ数え方）
    burrows: 0, crawled: 0, emerges: 0, vines: 0, lashes: 0, hugs: 0,   // 叢鬼の教練：潜った・地中で這った m・飛び出した・ツルの二撃目・強擊・抱擁が当たった
    stomps: 0, tackles: 0, rolls: 0, crushes: 0, leapHits: 0,   // 籠屍の教練：踏みつけ・体当たり（倒れる籠）・轢いた・押し潰した・跳躍の着地が当たった
    axeCombos: 0, axeHits: 0, axePicks: 0, cleaves: 0,   // 斧屍の教練：二撃目が当たった・投げた手斧が当たった・拾った・叩斬が当たった
    sawCombos: 0, kicks: 0, ignites: 0, spins: 0,        // 處刑人の教練：二撃目・蹴擊（尻もち）・點火・轟回
    forkCombos: 0, forkHeaves: 0, shoves: 0, charges: 0,   // 黑叉の教練：三撃目・強擊の二段目・押出・突貫が当たった
    torchCombos: 0, flares: 0, breaths: 0, sweeps: 0 };   // 紅炬の教練：三撃目・松明の叩きつけ・火吹・燎原が当たった
  const ultHit = new Set();
  let lastX = me.x, lastZ = me.z, lastYaw = me.yaw;
  combat.on('hit', ({ attacker, target, amount, guarded, kind }) => {
    if (attacker === me && target !== me) {
      S.hits++;
      if (kind === 'ult') { ultHit.add(target); S.ultHits = ultHit.size; }   // 必殺技の衝撃波が当たった人（何人か）
      if (kind in S.strikeHits) S.strikeHits[kind]++;   // 天光柱・聖火彈・神罰雷が当たった
    }
    if (target === me && guarded) S.guarded++;
  });
  combat.on('ult', ({ fighter }) => { if (fighter === me) S.ult = true; });
  combat.on('ctrlFx', ({ fighter, phase }) => { if (fighter === me && phase !== 'end') S.controls++; });   // 操の技が効いた
  combat.on('buildup', ({ el, by }) => { if (by === me && el === 'holy' && me.ctrl && me.char === 'cleric') S.holyMarks++; });   // 祓魔僧の聖化：眩を溜めた
  combat.on('shieldStrike', ({ fighter, hits }) => { if (fighter === me && hits) S.shieldHits++; });   // 楯擊・楯押が当たった
  combat.on('miracle', ({ fighter, id }) => { if (fighter === me) S.miracles[id] = true; });   // 奇跡を唱えた（効き目が出た）
  combat.on('ignite', ({ by }) => { if (by === me) S.ignited++; });                            // 淨炎で相手を燃やした
  combat.on('dodge', ({ fighter }) => { if (fighter === me) S.dodges++; });
  combat.on('searchStart', ({ fighter }) => { if (fighter === me) S.searched++; });
  combat.on('guardBreak', ({ by }) => { if (by === me) S.guardBreaks++; });   // 相手の楯を崩した（ガードブレイク）
  combat.on('blown', ({ by }) => { if (by === me) S.blown++; });              // 耕屍の二撃目で吹き飛ばした
  combat.on('slammed', ({ by }) => { if (by === me) S.slammed++; });          // 強擊で地面に叩きつけた
  combat.on('hookedDown', ({ by }) => { if (by === me) S.hooked++; });        // 拘束攻撃で引き倒した
  combat.on('bleed', ({ by }) => { if (by === me) S.bleeds++; });             // 出血させた
  combat.on('hit', ({ attacker, target }) => { if (attacker === me && target !== me && me.action?.kind === 'claw' && me.action.key === 'c3') S.pushes++; });   // 誦屍の三撃目
  combat.on('hit', ({ attacker, target }) => { if (attacker === me && target !== me && me.creature === 'thrall' && me.action?.kind === 'claw' && me.action.key === 'heavy') S.leaps++; });   // 鎖童の擲球
  combat.on('hit', ({ attacker, target }) => { if (attacker === me && target !== me && me.creature === 'thrall' && me.action?.kind === 'claw' && me.action.key === 'c4') S.spins++; });   // 鎖童の連擊の 4 段目
  combat.on('rideOn', ({ fighter }) => { if (fighter === me) S.rides++; });   // 鎖童の騎頸
  // 叢鬼（2026-12-06）
  combat.on('burrowed', ({ fighter }) => { if (fighter === me) S.burrows++; });
  combat.on('emerge', ({ fighter }) => { if (fighter === me) S.emerges++; });
  combat.on('hit', ({ attacker, target }) => {
    if (attacker !== me || target === me || me.creature !== 'thicket' || me.action?.kind !== 'claw') return;
    if (me.action.key === 'c2') S.vines++;
    if (me.action.key === 'heavy') S.lashes++;
  });
  combat.on('hug', ({ fighter }) => { if (fighter === me) S.hugs++; });
  // 籠屍（2026-12-07）：当たった技で数える（轢くは回しただけでも数える。倒れた相手を轢けないこともあるので）
  combat.on('hit', ({ attacker, target }) => {
    if (attacker !== me || target === me || me.creature !== 'cage' || me.action?.kind !== 'claw') return;
    const k = me.action.key;
    if (k === 'c3') S.stomps++;
    if (k === 'heavy') S.tackles++;
    if (k === 'leap') S.leapHits++;
  });
  combat.on('hit', ({ attacker, target, kind }) => {   // 斧屍
    if (attacker !== me || target === me || me.creature !== 'hatchet') return;
    if (kind === 'axe') S.axeHits++;
    else if (me.action?.kind === 'claw' && me.action.key === 'c2') S.axeCombos++;
    else if (me.action?.kind === 'claw' && me.action.key === 'cleave') S.cleaves++;
  });
  combat.on('axePick', ({ fighter }) => { if (fighter === me) S.axePicks++; });
  combat.on('hit', ({ attacker, target }) => {   // 處刑人（2026-12-11）：当たった技で数える
    if (attacker !== me || target === me || me.creature !== 'headsman' || me.action?.kind !== 'claw') return;
    const k = me.action.key;
    if (k === 'c2' && (me.engine > 0)) S.sawCombos++;   // 二撃目はエンジンをかけて削った時だけ
    else if (k === 'spin') S.spins++;
  });
  combat.on('hit', ({ attacker, target }) => {   // 黑叉（2026-12-14）：当たった技で数える
    if (attacker !== me || target === me || me.creature !== 'forkman' || me.action?.kind !== 'claw') return;
    const k = me.action.key;
    if (k === 'c3') S.forkCombos++;
    else if (k === 'heavy2') S.forkHeaves++;
    else if (k === 'push') S.shoves++;
    else if (k === 'charge') S.charges++;
  });
  combat.on('hit', ({ attacker, target }) => {   // 紅炬（2026-12-14）：当たった技で数える（火吹・燎原は炎に入った時の一撃）
    if (attacker !== me || target === me || me.creature !== 'torchman' || me.action?.kind !== 'claw') return;
    const k = me.action.key;
    if (k === 'c3') S.torchCombos++;
    else if (k === 'heavy2') S.flares++;
    else if (k === 'breath') S.breaths++;
    else if (k === 'sweep') S.sweeps++;
  });
  combat.on('engineOn', ({ fighter }) => { if (fighter === me) S.ignites++; });   // 處刑人の點火（2026-12-12）
  combat.on('sitDown', ({ by }) => { if (by === me) S.kicks++; });               // 蹴擊で尻もちをつかせた
  combat.on('clawMove', ({ fighter, key }) => { if (fighter === me && me.creature === 'cage' && key === 'heavy2') S.rolls++; });
  combat.on('hugPrick', ({ fighter, n }) => { if (fighter === me && me.creature === 'cage' && n >= 2) S.crushes++; });
  combat.on('summoned', ({ by }) => { if (by === me) S.summons++; });            // 屍を呼んだ
  combat.on('curseHit', ({ by }) => { if (by === me) S.curseHits++; });          // 呪詛が当たった
  combat.on('curseWave', ({ fighter, chain }) => { if (fighter === me && chain) S.chains++; });   // 付いてくる屍から連鎖した
  combat.on('cursed', ({ by }) => { if (by === me) S.cursedKills++; });          // 呪い殺した
  cover.on('enter', ({ fighter }) => { if (fighter === me) S.covered = true; });
  match.on('eliminated', ({ victim, killer }) => { if (killer === me && victim !== me) S.kills++; });
  // 致命の一撃・背刺を決めた（倒しきったときは 'lethal' だけが来る）
  const crit = (kind) => { if (kind === 'fatal') S.fatals++; else if (kind === 'backstab') S.backstabs++; };
  combat.on('hit', ({ attacker, kind, wound }) => { if (attacker === me && wound) crit(kind); });
  combat.on('lethal', ({ attacker, how }) => { if (attacker === me) crit(how); });
  let step = 0;
  return {
    S,
    /** 今の手順の番号（全部できたら steps.length） */
    get step() { return step; },
    /** 毎フレーム：歩いた距離・向きを変えた角度などを数え、手順を進める。返り値：手順が進んだか */
    update(dt, { insideHouse = null } = {}) {
      S.moved += Math.hypot(me.x - lastX, me.z - lastZ);
      if (me.under) S.crawled += Math.hypot(me.x - lastX, me.z - lastZ);   // 叢鬼が地中を這った
      S.turned += Math.abs(wrap(me.yaw - lastYaw));
      lastX = me.x; lastZ = me.z; lastYaw = me.yaw;
      if (me.sprinting) S.sprinted = true;
      if (insideHouse && insideHouse(me.x, me.z)) S.inside = true;
      if (me.hidden) S.hid = true;
      if (me.zeal > 0) S.zealous = true;   // 讀經で狂信になった（誦屍）
      if (!S.backReady && combat.criticalTarget?.(me)?.type === 'back') S.backReady = true;   // 背後を取った（攻擊ボタンが「背刺」）
      // 教練では自分は倒れない：体力が 3 割を切ったら戻す
      if (me.alive && me.stats.hp < me.stats.maxHp * 0.3) me.stats.hp = me.stats.maxHp;
      let moved = false;
      while (step < lesson.steps.length && lesson.steps[step].done(S)) { step++; moved = true; }
      return moved;
    },
  };
}
