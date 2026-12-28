// 画面の文字のうち、ボタン・見出し・短い表示。
// このゲームの決まり：名前・ボタン・見出しは漢字だけ（旧字体）。知らせや説明の文は今の日本語のまま。数字は算用数字のまま。
// キャラ・武器・楯・場所・時間帯・刻（フェーズ）などの名前は、それぞれのデータ（game/data.js・world/zones.js・world/time-of-day.js）にある
export const L = {
  game: '時輪戰記',           // ゲームの名前（仮。時の輪に古今の英傑が集って戦う記）。題の画面に大きく出す
  title: '蠱毒',              // 戰鬥の形（モード）の名前（こどく：壺の中で毒虫を食い合わせ、最後に残った 1 匹が蠱になる昔の呪術）
  you: '汝',                 // あなた（自分の名前の表示）
  // 右下のボタン
  attack: '攻擊', shoot: '射', thrust: '突', fatal: '致命', backstab: '背刺',
  dodge: '迴避', search: '搜索', sprint: '疾驅', skill: '技能',
  heavy: '強擊', guard: '防禦', special: '特殊',   // 英雄の強擊ボタン・防禦ボタン・特殊ボタン（2026-12-28 の 2 回目。特殊ボタンにはスティックの向きの技の名前が出る）
  control: '操',   // 操ボタン（属性を操る技。2026-11-28。ボタンには技の名前が出る：水鞭・雷步・岩壁・爆炎・旋風）
  ult: '必殺',   // 必殺ボタン（必殺技。2026-11-25。延長戰＝第 6 刻からは L.overtime）
  miracle: '奇跡', swap: '替',   // 祓魔僧：左手の奇跡ボタン（選んでいる奇跡の名前が出る）・唱える奇跡を替えるボタン（2026-11-17）
  crouch: '屈身', stand: '起立', getUp: '起身',
  dive: '潛水', surface: '浮上',   // 泳いでいる間の姿勢ボタン：水の中へ潜る・水面へ浮く（game/swim.js）
  exit: '出', hide: '潛伏', wall: '壁潛', leave: '離壁',
  doorOpen: '開扉', doorClose: '閉扉',   // 家の扉を開ける・閉める
  ladder: '攀梯',   // 梯子をつかむ（教会の隠し扉の縦穴。上り下りはスティック。2026-11-22）
  lanternOn: '點燈', lanternOff: '消燈',   // 角燈（ランタン）を灯す・外す（腰に下げる。render/lantern.js）
  lockOn: '捕捉', lockOff: '解除',   // 捕捉（ロックオン。近くの直接見える敵を捕まえ、体が自動で向く）・解除（2026-11-24。game/lockon.js）
  // 題の画面
  loading: '讀込中', start: '出陣', startFail: '起動失敗', practice: '修練之陣　對傀儡 3 騎', enter: '入',
  // 大廳と、試合の前に選ぶ画面（戰鬥 → 戰場 → 人物・武器 → 兵器・變異 → 開戰）
  hall: '大廳', battle: '戰鬥', codex: '圖鑑', settings: '設定', map: '戰場', person: '人物', weapon: '武器',
  arms: '兵器', mutation: '變異', fight: '開戰', back: '歸', next: '次', creatureTbd: '未定', beast: '魔物', hook: '拘束', curse: '呪詛', summon: '召喚', bind: '縛鎖', ride: '騎頸', throwBall: '擲球', hug: '抱擁', burrow: '潛地', emerge: '躍出', crush: '押潰', leap: '跳躍', cleave: '叩斬', throwAxe: '投斧', fist: '素手', spin: '轟回', engine: '點火', kick: '蹴擊', charge: '突貫', push: '押出', breath: '火吹', sweep: '燎原', energy: '氣力', hero: '英雄', skill: '技能',
  // 試合の前に選ぶ武器
  main: '右手', side: '持替', shield: '左手', planned: '未完',
  // 試合
  again: '再戰', spectating: '觀戰中', nextView: '觀次', out: '脫落', overtime: '延長戰', victory: '勝利', survivor: '最終生存',
  cleared: '突破', rewardPick: '褒賞擇一', kills: '擊破', points: '點',
  // 地圖
  north: '北', road: '徑', house: '家屋', tree: '樹', span: '東西 350 米', meter: '米',
  caveMap: '地底圖', cavePath: '洞', caveMouth: '洞口',   // 地下の地図（洞窟の中で切り替わる）：題・通り道・口
  bunkerRoom: '室', ironGate: '鐵扉',   // 地下壕・造獸所の地図（2026-12-22。ui/bunker-map.js）：部屋・閉じた入口の鉄の戸
};
