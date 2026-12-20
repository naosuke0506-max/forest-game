// 調整用の数値をここに集める。URL の ?q=low / ?q=high で画質を切り替えられる
// （既定は medium。iPad Pro M2 を基準にした目安で、実機の FPS を見て詰める）

const QUALITY = {
  low: {
    maxPixelRatio: 1.0,
    antialias: false,
    shadowResolution: 1024,
    anisotropy: 2,
    shadowDistance: 30,
    grassClumps: 1500,
    treeLodDistance: 25,   // これより近い木は精細な形（近く用）で描く（m）
  },
  medium: {
    maxPixelRatio: 1.5,
    antialias: true,
    shadowResolution: 2048,
    anisotropy: 4,
    shadowDistance: 40,
    grassClumps: 3000,
    treeLodDistance: 35,
  },
  high: {
    maxPixelRatio: 2.0,
    antialias: true,
    shadowResolution: 2048,
    anisotropy: 8,
    shadowDistance: 55,
    grassClumps: 5000,
    treeLodDistance: 50,
  },
};

const params = new URLSearchParams(location.search);
const qualityName = QUALITY[params.get('q')] ? params.get('q') : 'medium';

export const CONFIG = {
  qualityName,
  quality: QUALITY[qualityName],
  showStats: params.get('stats') !== '0',
  debug: params.get('debug') === '1',                          // 確認用のボタンを出す
  view: params.get('view') === 'third' ? 'third' : 'first',      // 視点（遊ぶときは一人称だけ。三人称は確認用）
  phaseDuration: Number(params.get('phase')) || null,           // フェーズの長さ（秒）を短くして確かめる
  // 開戰の後の流れ（相手を探す画面 → マップの紹介 → 棺桶から出る）。?intro=0 で全部飛ばしてすぐ始める、?intro=quick で相手を探す待ち時間だけ短く（確かめ用）
  intro: params.get('intro') === '0' ? 'off' : params.get('intro') === 'quick' ? 'quick' : 'on',
  // マルチ（2026-12-03。net/）：ふだんは大廳の戰鬥の「相手」で選ぶ（2026-12-13。ui/lobby.js）。URL で決めるのは試験用：
  // ?net=host で親（開戰で、同じ合言葉の子を待つ）、?net=join で子（開戰で、同じ合言葉の親を探して加わる）。?room= が合言葉（無ければ 1）
  net: params.get('net') === 'host' ? 'host' : params.get('net') === 'join' ? 'guest' : null,
  room: (params.get('room') || '1').slice(0, 24),
  // 中継（2026-12-13。net/transport.js）：?relay=local で同じブラウザーのタブどうしだけ、?relay=ws://127.0.0.1:8787 で手元の Cloudflare の中継、
  // ?relay=ws://127.0.0.1:9001/mqtt で手元の MQTT（カンマで 2 つ並べると、1 つ目が止まった時に 2 つ目へ）。どれも試験用
  relay: params.get('relay') || undefined,
  // クリーチャー（2026-12-04。game/creatures.js）：?creatures=0 で出さない（確かめ用。重さを比べる・英雄だけで試す）
  creatures: params.get('creatures') !== '0',

  // 同じ種からは必ず同じ森ができる（将来のマルチプレイで全員が同じ地形を共有するため）
  seed: Number(params.get('seed')) || 20261031,

  world: {
    terrainSize: 640,       // 地面の一辺（m）。周りの山まで（2026-11-14：440 → 520。2026-12-19：地形の作り直しで 640）
    terrainSegments: 256,   // 地面の分割数（多いほど滑らかで重い。2.5m ごと。川の谷を描けるように 160 → 200。2026-12-19：640 m に広げて 256）
    playRadius: 240,        // 歩ける範囲の半径（m）。端から端まで 480m（2026-12-19：175 → 240。利用者が選んだ）。game/data.js の AREA_RADIUS と同じ値にする
    forestRadius: 262,      // 木を置く範囲の半径（m）。歩ける範囲の外まで木を置き、森の外縁がむき出しに見えないように（2026-12-19：200 → 262）
    clearingRadius: 7,      // 開始地点の周りの空き地（m）
    drawDistance: 125,      // 木や岩を描く遠さ（m）。霧で 9 割見えなくなる辺り。広い森でも描く数が増えすぎないように
    // 木の本数（Tripo AI の模型を使うとき）。置く順番もこの順（大きい木から）
    // 本数は半径 86m のときの 5.4 倍（広さの比）。2026-12-19：木を置く範囲を 200 → 262 m に広げたので、広さの比（1.7 倍）を掛けた（同じ密さ）
    trees: { fir: 826, red_pine: 294, broadleaf: 349, birch: 294, dead: 129, sapling: 643, bush: 1870 },
    conifers: 600,          // 模型が読み込めなかったときの仮の木の本数
    broadleaves: 240,
    rocks: 240,
    grassRadius: 175,       // 草を置く範囲の半径（m。模型が読み込めなかったときの仮の草）
  },

  atmosphere: {
    fogColor: [0.62, 0.68, 0.66], // 空の写真が無いときの霧の色
    fogDensity: 0.013,
    ambient: [0.34, 0.37, 0.38], // 空の写真が無いときの環境光
    sunColor: [1.0, 0.92, 0.80],  // 空の写真が無いときの太陽の色（あるときは写真から求める）
    sunIntensity: 2.0,      // 空の写真が無いときの太陽の強さ
    sunEuler: [48, 35, 0],  // 太陽の向き（度）。空の写真があるときは写真の太陽に合わせるので使わない
    exposure: 1.0,
    skyBrightness: 1.0,     // 空の写真の明るさの倍率（背景と、空から回り込む光の両方）
    sunScale: 1.0,          // 写真から求めた太陽光の強さに対する倍率
    fogTint: 1.0,           // 霧の色の明るさ（地平線の空の色に対する倍率）
    farClip: 560,           // カメラが描く遠さ（m）。2026-12-20：高さで変わる霧で、高い山・神殿・北の段が遠くから見えるので 160 → 560（端から反対の端の山まで）
    sightReach: 160,        // 太陽・月が建物や物にさえぎられるかを調べる遠さ（m。地面の起伏は sun-glare.js が別に遠くまで調べる）
  },

  // 風（見た目だけ。ゲームの計算には使わない）
  wind: {
    direction: 35,          // 風の吹いていく向き（度）
    strength: params.has('wind') ? Number(params.get('wind')) || 0 : 1.5, // 全体の強さ（0 で無風）。iPad で見て 1.5 に決めた。URL の ?wind=0.5 などで試せる
    gust: 0.6,              // 突風の強さ
  },

  player: {
    eyeHeight: 1.65,
    radius: 0.35,
    walkSpeed: 3.0,         // m/s（スティックを半分ほど倒したとき）
    runSpeed: 4.5,          // m/s（スティックを端まで倒したとき）。歩きの 1.5 倍（利用者の指示 2026-11-16：走る速度が速い。前は 5.2）
    fov: 70,
    pitchLimit: 85,
  },

  input: {
    stickRadiusRatio: 0.065, // 画面の短い辺に対するスティックの半径
    stickDeadZone: 0.12,
    touchLookSpeed: 0.16,    // 度 / ピクセル
    mouseLookSpeed: 0.18,
  },
};
