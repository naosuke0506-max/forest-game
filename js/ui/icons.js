// 画面で使う絵（SVG）。画像ファイルを読み込まずに描けるよう、文字列で持つ。
//   ボタンの絵は白一色（currentColor）
const svg = (body, view = '0 0 24 24') => `<svg viewBox="${view}" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  // ===== ボタン・飾り（白一色） =====
  sword: svg(`<path fill="currentColor" d="M19.8 2.5 21.5 4.2 11 14.7l-1.7-1.7zM8.6 13.2l2.2 2.2-1.1 1.1 1.4 1.4-1.4 1.4-1.4-1.4-3 3L3.2 19.8l3-3-1.4-1.4 1.4-1.4 1.4 1.4z"/>`),
  bow: svg(`<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M6 2.5c8.5 2.5 13 7 15.5 15.5"/><path stroke="currentColor" stroke-width="1" d="M6 2.5 21.5 18"/><path fill="currentColor" d="M3 21l9.6-9.6 1 1L4 22zM14.2 9.6l2.2-.6-.6 2.2z"/>`),
  mace: svg(`<path fill="currentColor" d="M3 19.6 12.6 10l1.4 1.4L4.4 21z"/><circle cx="16" cy="8" r="4" fill="currentColor"/><path fill="currentColor" d="M16 1.5l1 2.6h-2zM22.5 8l-2.6 1V7zM16 14.5l-1-2.6h2zM9.5 8l2.6-1v2zM20.6 3.4l-.8 2.6-1.8-1.8zM20.6 12.6 18 11.8l1.8-1.8zM11.4 3.4 14 4.2 12.2 6z"/>`),
  spear: svg(`<path fill="currentColor" d="M2.5 20.1 15.8 6.8l1.4 1.4L3.9 21.5z"/><path fill="currentColor" d="M21.8 2.2c-.6 3.4-2.5 6.1-4.4 7.4l-3-3c1.3-1.9 4-3.8 7.4-4.4z"/><path stroke="currentColor" stroke-width="1.6" d="M13.3 7.5l3.2 3.2"/>`),
  dagger: svg(`<path fill="currentColor" d="M20.5 3.5l-1.2 4.8-6.7 6.7-1.4-1.4 6.7-6.7zM10.2 12.2l1.6 1.6-.9.9 1.2 1.2-1.4 1.4-1.2-1.2-3.6 3.6-1.6-1.6 3.6-3.6-1.2-1.2 1.4-1.4 1.2 1.2z"/>`),
  shield: svg(`<path fill="currentColor" d="M12 2 20 5v6.5c0 5-3.4 8.6-8 10.5-4.6-1.9-8-5.5-8-10.5V5zm0 2.2L6 6.4v5.1c0 3.8 2.4 6.7 6 8.3z"/>`),
  heavy: svg(`<path fill="currentColor" d="M14.5 2.5h3v3l-8.9 8.9-3-3zM5 12.1l2.1 2.1L5.4 16l2.6 2.6 1.8-1.7 2.1 2.1-1.4 1.4-1.4-1.4-2.8 2.8-3.6-3.6 2.8-2.8-1.4-1.4z"/><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M20.5 9.5c.6 3.8-1.4 7.6-5 9.3"/>`),
  switch: svg(`<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M5 9h12l-3-3M19 15H7l3 3"/>`),
  // 祓魔僧の奇跡（2026-11-17）：治癒（光の輪の中の十字）・蘇生（光輪の下から昇る矢）・光壁（菱の目の光の壁）・淨炎（炎）
  m_heal: svg(`<circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path fill="currentColor" d="M10.4 5.5h3.2v4.9h4.9v3.2h-4.9v4.9h-3.2v-4.9H5.5v-3.2h4.9z"/>`),
  m_revive: svg(`<ellipse cx="12" cy="4" rx="5.2" ry="1.9" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="currentColor" d="M12 7.6l5.6 5.6h-3.4V22h-4.4v-8.8H6.4z"/>`),
  m_wall: svg(`<rect x="4" y="2.5" width="16" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="1.3" d="M4 9.5l8-5.5 8 5.5M4 15.5l8-5.5 8 5.5M4 21.5l8-5.5 8 5.5"/>`),
  m_pillar: svg(`<path fill="currentColor" d="M9.6 1.5h4.8l-.9 15.5h-3z"/><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M4 20.5c2.4-2.2 13.6-2.2 16 0M7.5 14.5l-2-1.6M16.5 14.5l2-1.6M6 9.5l-2.2-.6M18 9.5l2.2-.6"/>`),
  m_fireball: svg(`<circle cx="15" cy="9" r="5.2" fill="currentColor"/><path fill="currentColor" opacity=".75" d="M11 11.6 3 20.8l1.2-4.4L2 17l5.8-6.6zM13.4 13.6l-5 8 .6-3.2-2.2.8 3.7-6.4z"/>`),
  m_thunder: svg(`<path fill="currentColor" d="M13.8 1.5 5.5 13.4h5.2l-2 9.1 9.8-13.6h-5.4l2.3-7.4z"/>`),
  m_flame: svg(`<path fill="currentColor" d="M12 1.8c1.2 4.2 6.6 6.4 6.6 12.4a6.6 6.6 0 0 1-13.2 0c0-3.4 1.7-5.6 3.4-6.8 0 2.3 1 3.9 2.6 4.6-.6-3.6-.4-6.6.6-10.2z"/><path fill="#000" opacity=".35" d="M12 13c.8 1.6 2.6 2.4 2.6 4.4a2.6 2.6 0 0 1-5.2 0c0-1.6.9-2.6 1.8-3.2-.1 1 .3 1.6.8 1.8z"/>`),
  // 視點の切り替え：目
  eye: svg(`<path fill="none" stroke="currentColor" stroke-width="2" d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3.2" fill="currentColor"/>`),
  // 星（奇跡の絵が無いときの代わり。前は技能ボタン）：八方へ光を放つ星
  skill: svg(`<path fill="currentColor" d="M12 1.5l2.1 6.2 6.4-2.2-3.9 5.5 5.9 3.1-6.6.6.9 6.6L12 16.6l-4.8 4.7.9-6.6-6.6-.6 5.9-3.1-3.9-5.5 6.4 2.2z"/>`),
  sprint: svg(`<circle cx="15.5" cy="4" r="2" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 21l3-6 3 2.5V22M8.5 10.5l3.5-3 3.5 3 3 1M12 7.5l-.8 5.5M2.5 9h4M1.5 13h4M3 17h3"/>`),
  dodge: svg(`<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4.5 16.5a7.5 7.5 0 0 1 13.4-6.6M18.5 4.8l-.6 5.1-5-.9"/><circle cx="7" cy="19" r="1.4" fill="currentColor"/>`),
  hand: svg(`<path fill="currentColor" d="M8 11V5.2a1.4 1.4 0 0 1 2.8 0V10h.4V3.7a1.4 1.4 0 0 1 2.8 0V10h.4V4.9a1.4 1.4 0 0 1 2.8 0V11h.3V7.4a1.4 1.4 0 0 1 2.8 0v6.8c0 4.4-3 7.8-7.4 7.8-3 0-4.9-1.4-6.5-4L4.2 13a1.5 1.5 0 0 1 2.5-1.6z"/>`),
  gear: svg(`<path fill="currentColor" d="M10.3 2h3.4l.5 2.6 1.9.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.9 2.6.5v3.4l-2.6.5-.8 1.9 1.5 2.2-2.4 2.4-2.2-1.5-1.9.8-.5 2.6h-3.4l-.5-2.6-1.9-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.9L2 13.7v-3.4l2.6-.5.8-1.9-1.5-2.2 2.4-2.4 2.2 1.5 1.9-.8zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/>`),
  sun: svg(`<circle cx="12" cy="12" r="4.2" fill="currentColor"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></g>`),
  dusk: svg(`<path fill="currentColor" d="M6.5 16a5.5 5.5 0 0 1 11 0z"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2.5 19.5h19M12 6.5V9M4.6 9.6l1.7 1.7M19.4 9.6l-1.7 1.7"/></g>`),
  moon: svg(`<path fill="currentColor" d="M14.5 2.5a9.5 9.5 0 1 0 7 15.6A8 8 0 0 1 14.5 2.5z"/>`),
  // 探す（目）・隠れる（頭巾）・出る（扉から出る矢印）・致命の一撃（髑髏）
  // 壁裏隠れ：壁（左の縦の帯）に背を付けて立つ人
  wall: svg(`<path fill="currentColor" d="M3 2h4v20H3z" opacity=".85"/><circle cx="11" cy="5" r="2.2" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M10.4 8v7l-1 6M10.4 15l2.4 6M10.4 9.6l4.2 2.4M17 12h4m-1.6-1.8L21 12l-1.6 1.8"/>`),
  // 姿勢ボタン：立つ・しゃがむ・伏せる（今の姿勢を描く）
  stand: svg(`<circle cx="12" cy="4" r="2.2" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 7v7.5l-2.6 6.5M12 14.5l2.6 6.5M8.6 12.2 12 8.6l3.4 3.6"/>`),
  crouch: svg(`<circle cx="14" cy="5.5" r="2.2" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M13 8.5 9.5 13.5l5 1.8-1.8 5M9.5 13.5l-2.2 4.2 2.4 2.3M12.4 9.6l3.6 2.4"/><path stroke="currentColor" stroke-width="1.2" d="M3 21.5h18"/>`),
  prone: svg(`<circle cx="19" cy="12.5" r="2.2" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M16.5 14.2 6 16.4l-3.5.4M14.5 14.6l1.6 3.8M9 15.8l-1.2 2.4"/><path stroke="currentColor" stroke-width="1.2" d="M2 20h20"/>`),
  eye: svg(`<path fill="currentColor" d="M12 5c5 0 8.6 3.6 10 7-1.4 3.4-5 7-10 7S3.4 15.4 2 12c1.4-3.4 5-7 10-7zm0 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm0 2.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z"/>`),
  hood: svg(`<path fill="currentColor" d="M12 2c4.4 0 7.5 3.6 7.5 8.4V22h-3.2l-1-4.3a5.8 5.8 0 0 1-6.6 0L7.7 22H4.5V10.4C4.5 5.6 7.6 2 12 2zm0 5.2c-2.3 0-3.9 1.8-3.9 4.1 0 1.6 1.7 3.2 3.9 3.2s3.9-1.6 3.9-3.2c0-2.3-1.6-4.1-3.9-4.1z"/>`),
  // 扉：枠の中の板戸（少し開いている）と引き手
  // 潛水（水面の波の下へ、下向きの矢印）・浮上（水面の波へ、上向きの矢印）
  dive: svg(`<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M2.5 6.5c1.6-1.6 3.2-1.6 4.8 0s3.2 1.6 4.8 0 3.2-1.6 4.8 0 3.2 1.6 4.6 0"/><path fill="currentColor" d="M11 10h2v6.2h3.2L12 21.5 7.8 16.2H11z"/>`),
  surface: svg(`<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M2.5 6.5c1.6-1.6 3.2-1.6 4.8 0s3.2 1.6 4.8 0 3.2-1.6 4.8 0 3.2 1.6 4.6 0"/><path fill="currentColor" d="M11 21.5h2v-6.2h3.2L12 10l-4.2 5.3H11z"/>`),
  // 角燈（ランタン）：吊り輪・蓋・ガラスの中の火・底
  lantern: svg(`<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M9.5 5.2a2.5 2.5 0 0 1 5 0"/><path fill="currentColor" d="M8 5.6h8l1.2 2.4H6.8z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M7.6 8.4h8.8v10H7.6z"/><path fill="currentColor" d="M12 10.4c1.6 1.7 2.2 2.9 2.2 4.1a2.2 2.2 0 0 1-4.4 0c0-.9.4-1.6 1-2.2.2.7.6 1 .9 1 .1-1 .1-1.9.3-2.9z"/><path fill="currentColor" d="M6.6 18.6h10.8v2H6.6z"/>`),
  // 捕捉（ロックオン）：照準（丸と四方の刻み、真ん中の点）
  lock: svg(`<circle cx="12" cy="12" r="6.6" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M12 1.8v4.4M12 17.8v4.4M1.8 12h4.4M17.8 12h4.4"/><circle cx="12" cy="12" r="2" fill="currentColor"/>`),
  ladder: svg(`<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M7 2v20M17 2v20"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M7 6h10M7 10.5h10M7 15h10M7 19.5h10"/>`),   // 梯子（教会の隠し扉。2026-11-22）
  door: svg(`<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M5 21V3h14v18"/><path fill="currentColor" d="M8 5.2l8 1.6v14.4l-8-1.6z" opacity=".9"/><circle cx="13.6" cy="13" r="1.1" fill="#1a1208"/>`),
  exit: svg(`<path fill="currentColor" d="M4 3h9v4h-2V5H6v14h5v-2h2v4H4z"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M10 12h10m-3.5-3.5L20 12l-3.5 3.5"/>`),
  // 耕屍（2026-12-05。魔物を操作する）：鍬（攻擊）・鍬で引き寄せる（拘束）・血の滴（出血）
  hoe: svg(`<path fill="currentColor" d="M2.2 20.4 14.6 8l1.4 1.4L3.6 21.8z"/><path fill="currentColor" d="M15.9 6.1 22.4 11.2 19.2 14.4 14.1 7.9z"/>`),
  hook: svg(`<circle fill="currentColor" cx="17.4" cy="9.4" r="2.7"/><path fill="currentColor" d="M11 22c0-4.4 2.9-7.6 6.4-7.6s6.4 3.2 6.4 7.6z"/><path fill="currentColor" d="M1.4 4.6 3 3l9.6 9.6-1.6 1.6z"/><path fill="currentColor" d="M9.6 10.8 14.2 9.2 14.6 18 12.2 17.2z"/>`),   // 拘束：鍬を相手の肩へ打ち下ろす
  book: svg(`<path fill="currentColor" d="M2 5.2c3.4-.9 6.6-.4 9.2 1.6V20c-2.6-1.8-5.8-2.3-9.2-1.4z"/><path fill="currentColor" d="M22 5.2c-3.4-.9-6.6-.4-9.2 1.6V20c2.6-1.8 5.8-2.3 9.2-1.4z"/>`),   // 誦屍の本（攻擊ボタン。2026-12-05）
  curse: svg(`<path fill="currentColor" d="M3 15.6c2.6-1.4 5.4-1.6 8.2.2v4.6c-2.6-1.4-5.4-1.4-8.2-.2z"/><path fill="currentColor" d="M21 15.6c-2.6-1.4-5.4-1.6-8.2.2v4.6c2.6-1.4 5.4-1.4 8.2-.2z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M6.6 11.2a7.4 7.4 0 0 1 10.8 0M4.2 8.2a10.8 10.8 0 0 1 15.6 0M8.9 13.8a4 4 0 0 1 6.2 0"/>`),   // 呪詛：本から闇の衝撃波
  summon: svg(`<path fill="currentColor" d="M2 19.6h20V22H2z"/><path fill="currentColor" d="M8.6 19.6 9.4 12 7.6 9.6l1-.8 1.8 2.1.3-4.6 1.2.1-.1 4.2.9-5 1.2.2-.6 5 1.4-4.2 1.1.4-1.3 4.4 1.9-2.6 1 .7-2.8 4-.2 5.9z"/>`),   // 召喚：地面から這い出る手
  // 鎖童（2026-12-05）：鎖の付いた鉄球（攻擊ボタン）・鎖で両足を縛る（縛鎖）
  ball: svg(`<circle fill="currentColor" cx="15.2" cy="15.2" r="6.4"/><path fill="none" stroke="currentColor" stroke-width="1.7" d="M2.6 3.6a1.9 1.4 45 1 0 2.7 2.7 1.9 1.4 45 1 0-2.7-2.7zM5.6 6.6l1.4 1.4M7.4 8.2a1.4 1.9 45 1 0 2.7 2.7 1.4 1.9 45 1 0-2.7-2.7z"/>`),
  bind: svg(`<path fill="currentColor" d="M7.4 2h3.2l-.4 20H7.6zM13.4 2h3.2l-.2 20h-2.6z"/><path fill="none" stroke="currentColor" stroke-width="1.6" d="M4.4 13.2c2.4-1.6 12.8-1.6 15.2 0M4.4 16.6c2.4-1.6 12.8-1.6 15.2 0"/><circle fill="currentColor" cx="21" cy="20.4" r="2.6"/><path fill="none" stroke="currentColor" stroke-width="1.4" d="M19.6 16.4l.8 1.6"/>`),
  // 叢鬼（2026-12-06）：ツル（攻擊ボタン）・両腕で抱く（抱擁）・土へ沈む（潛地）・土から跳ね出る（躍出）
  vine: svg(`<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M3 21c3-2 4.4-5.2 4.6-8.6.2-3.6 2.4-6.6 6.4-7.6 2.6-.6 4.8-.2 7 1"/><path fill="currentColor" d="M8.4 12.2c-2.6.1-4.4-1.2-5.2-3.4 2.4-.4 4.4.4 5.2 3.4zM12.6 6.6c-.6-2.4.2-4.2 2.2-5.2.6 2.2-.2 4-2.2 5.2zM17.8 5.4c1.6-1.6 3.6-1.8 5-.8-1.4 1.6-3.2 1.8-5 .8zM7.2 16.8c-2.2.8-4.2.2-5.2-1.4 2-.8 4-.4 5.2 1.4z"/>`),
  hug: svg(`<circle fill="currentColor" cx="12" cy="5.6" r="3"/><path fill="currentColor" d="M8.4 10h7.2l.8 12H7.6z"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M2.6 9.6c1.6 5.2 4.6 7 9.4 7s7.8-1.8 9.4-7"/><path fill="currentColor" d="M3.4 14.2 1.4 13.2l.8 2.2zM20.6 14.2l2-1 .8 2.2zM12 18.6l-.8 2.6h1.6z"/>`),
  burrow: svg(`<path fill="currentColor" d="M1.6 15.4h20.8V22H1.6z" opacity=".55"/><path fill="currentColor" d="M8.6 15.4c0-2.2 1.5-3.8 3.4-3.8s3.4 1.6 3.4 3.8z"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 2.4v6.4M8.8 5.8 12 9l3.2-3.2"/>`),
  emerge: svg(`<path fill="currentColor" d="M1.6 17.4h20.8V22H1.6z" opacity=".55"/><circle fill="currentColor" cx="12" cy="5.4" r="3"/><path fill="currentColor" d="M8.6 9.6h6.8l.6 7.8H8z"/><path fill="currentColor" d="M3.2 13.6l2.4.6-1.4 1.6zM20.8 13.6l-2.4.6 1.4 1.6zM5.2 9.2l2 1.4-2 .6zM18.8 9.2l-2 1.4 2 .6z"/>`),
  // 籠屍（2026-12-07）：鳥籠（攻擊ボタン）・籠で押し潰す（押潰）・籠が跳んで落ちる（跳躍）
  cage: svg(`<path fill="none" stroke="currentColor" stroke-width="1.8" d="M12 1.6v2.2"/><circle cx="12" cy="3" r="1.3" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="1.7" d="M5.2 18.2V10a6.8 6 0 0 1 13.6 0v8.2M8.6 18.2V6.4M12 18.2V4.2M15.4 18.2V6.4"/><path fill="currentColor" d="M3.8 18h16.4v2.2H3.8z"/><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M5.6 20.2 3 23M9 20.2 8 23M15 20.2l1 2.8M18.4 20.2 21 23"/>`),
  crush: svg(`<path fill="none" stroke="currentColor" stroke-width="1.6" d="M6.2 11V6.2a5.8 4.6 0 0 1 11.6 0V11M9.2 11V3.4M12 11V2.4M14.8 11V3.4"/><path fill="currentColor" d="M4.8 10.6h14.4v2H4.8z"/><circle cx="12" cy="15.4" r="1.8" fill="currentColor"/><path fill="currentColor" d="M7 20.4c.6-2.2 2.6-3.4 5-3.4s4.4 1.2 5 3.4z"/><path fill="currentColor" d="M1.6 20.4h20.8V22H1.6z"/><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M2.4 14.2l2.2 1.2M21.6 14.2l-2.2 1.2"/>`),
  leap: svg(`<path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-dasharray="2.2 2.2" d="M3 20.6C4.6 9 10 4.6 15.4 6"/><path fill="none" stroke="currentColor" stroke-width="1.5" d="M14.6 13.4V8.8a3.9 3.4 0 0 1 7.8 0v4.6M17.2 13.4V5.6M19.8 13.4V5.6"/><path fill="currentColor" d="M13.8 13.2h9.4v1.6h-9.4z"/><path fill="currentColor" d="M12.4 21.8h11.2v1.4H12.4z"/><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M18.5 15.6v4.6M15.4 18.4l-1.2 1.6M21.6 18.4l1.2 1.6"/>`),
  // 斧屍（2026-12-11）：手斧・素手の拳・叩斬（2026-12-12。右から横へ薙ぐ弧と手斧、割れて飛ぶ板）
  axe: svg(`<path fill="currentColor" d="M4.2 21.2 15.4 7.6l1.6 1.3L5.8 22.5z"/><path fill="currentColor" d="M13.2 4.6c2.4-2.3 6-2.6 8.2-.6l-1.4 1.2c1.2 1.6 1.2 4-.1 5.9l-1.4 1.3-6.4-5.3z"/>`),
  fist: svg(`<path fill="currentColor" d="M6.2 9.6c0-1.5 2.4-1.5 2.4 0V8.2c0-1.5 2.4-1.5 2.4 0v-.6c0-1.5 2.4-1.5 2.4 0v.6c0-1.5 2.4-1.5 2.4 0v1.2c.2-1.3 2.3-1.2 2.3.2v4.6c0 3.6-2.4 6.6-6.2 6.6h-.6c-2.9 0-5.1-2.2-5.1-5.1z"/><path fill="none" stroke="#000" stroke-opacity=".35" stroke-width=".9" d="M8.6 9.6v2.2M11 8.2v3.4M13.4 7.6v3.8M15.8 8.2v3.6M6.4 13.2c1.6-.6 3.6-.4 4.8.8"/>`),
  cleave: svg(`<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M21.4 9.2C17.6 5.6 9.8 5.4 4.2 9.6"/><path fill="currentColor" d="M2.6 8.2l3.6-.6-1 3.4z"/><path fill="currentColor" d="M13.8 22.2 18.2 11l1.6.6-4.4 11.2z"/><path fill="currentColor" d="M16.2 9.4c2.2-.8 4.6.2 5.2 2.2l-1.3.4c.1 1.5-.8 3-2.3 3.6l-1.4.4-1.6-5.1z"/><path fill="currentColor" d="M2.4 15.6l5.6-1.4.4 1.5-5.6 1.4zM3.6 19.6l4.4-2.6.8 1.3-4.4 2.6zM9 21.4l1.4-3.6 1.4.5-1.4 3.6z"/>`),
  // 處刑人（2026-12-11）：チェーンソー・轟回（チェーンソーを突き出してまわる）
  saw: svg(`<path fill="currentColor" d="M2.6 13.6h5.2l1.4-3.6h4.2l.8 2.2h1.6v4.4H9.6l-.8 2.2H4.2l-1.6-2z"/><path fill="none" stroke="currentColor" stroke-width="1.5" d="M6 10V7.4h4.6"/><path fill="currentColor" d="M15.8 11.6h4.6a2.4 2.4 0 0 1 0 4.8h-4.6z"/><path fill="currentColor" d="M16.6 10.4l.8-1.2.8 1.2zM18.6 10.4l.8-1.2.8 1.2zM16.6 17.6l.8 1.2.8-1.2zM18.6 17.6l.8 1.2.8-1.2zM21.8 12.4l1.2.8-1.2.8z"/>`),
  // 黑叉（2026-12-14）：四又鋤（攻擊ボタン）・突貫（叉を構えて走り込む）・押出（両手で柄を持って押し出す）
  fork: svg(`<g transform="rotate(45 12 12)"><path fill="currentColor" d="M11.1 9.4h1.8V23h-1.8z"/><path fill="currentColor" d="M6.4 7.6h11.2v1.9H6.4z"/><path fill="currentColor" d="M6.4 8V2.6l.7-1.4.7 1.4V8zM9.5 8V2.2l.7-1.4.7 1.4V8zM13.1 8V2.2l.7-1.4.7 1.4V8zM16.2 8V2.6l.7-1.4.7 1.4V8z"/></g>`),
  charge: svg(`<path fill="currentColor" d="M4.6 11.1h10.2v1.8H4.6z"/><path fill="currentColor" d="M14.4 6.6h1.8v10.8h-1.8z"/><path fill="currentColor" d="M16 6.6h5.6l1.2.6-1.2.6H16zM16 10h5.6l1.2.6-1.2.6H16zM16 12.8h5.6l1.2.6-1.2.6H16zM16 16.2h5.6l1.2.6-1.2.6H16z"/><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M1.4 6.8h5.2M.8 17.2h5.2M2.6 3.8h3.4M2.6 20.2h3.4"/>`),
  push: svg(`<path fill="currentColor" d="M3 11.1h13.4v1.8H3z"/><circle cx="5.4" cy="12" r="2.3" fill="currentColor"/><circle cx="13.6" cy="12" r="2.3" fill="currentColor"/><path fill="currentColor" d="M17.6 6.2 23 12l-5.4 5.8v-3.4h-1V9.6h1z"/>`),
  spin: svg(`<path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" d="M4.4 9.6A8.4 8.4 0 0 1 19 6.8M19.6 14.4A8.4 8.4 0 0 1 5 17.2"/><path fill="currentColor" d="M19.8 3.6l.6 4.6-4.6-.4zM4.2 20.4l-.6-4.6 4.6.4z"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><path fill="currentColor" d="M13.6 11.2h6.2v1.6h-6.2zM4.2 11.2h6.2v1.6H4.2z"/>`),
  // 點火（2026-12-12。前の咆哮の絵と替えた）：エンジンの箱から引き出した紐と握り、かかった火花
  engine: svg(`<path fill="currentColor" d="M2.6 9.4h8.6l1.6 2v6.2H2.6z"/><path fill="#000" fill-opacity=".45" d="M4.2 11.4h5.4v1.4H4.2zM4.2 14h5.4v1.4H4.2z"/><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M12.8 13.2c2.6-.2 4.2-1.6 5.4-3.8"/><path fill="currentColor" d="M16.4 7.6l3.8 2.2-.9 1.5-3.8-2.2z"/><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M5 6.8 3.8 4.6M7.4 6.4V3.8M9.8 6.8 11 4.6M20.4 14.2l2 .8M19.6 16.4l1.4 1.6"/>`),
  blood: svg(`<path fill="currentColor" d="M12 2.5c3.6 5 6.5 8.6 6.5 12.2a6.5 6.5 0 0 1-13 0C5.5 11.1 8.4 7.5 12 2.5z"/>`),
  skull: svg(`<path fill="currentColor" d="M12 2.5c4.7 0 8 3.2 8 7.6 0 2.6-1.2 4.4-2.8 5.4V19c0 .8-.7 1.5-1.5 1.5h-1.2v-2h-1.3v2h-2.4v-2H9.5v2H8.3c-.8 0-1.5-.7-1.5-1.5v-3.5C5.2 14.5 4 12.7 4 10.1c0-4.4 3.3-7.6 8-7.6zM8.6 9.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6.8 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 13.6l-1.1 2h2.2z"/>`),
  close: svg(`<path stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/>`),
  // ===== 操（属性を操る技。2026-11-28。game/controls.js） =====
  // 水鞭：しなる水の鞭と、しずく
  c_shield: svg(`<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M3.5 20.5c3-5.5 6.5-7 10-6.5 3.2.5 5.2-1.6 5.6-4.4.3-2.3-1-4.4-3.2-5"/><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M7 20.8c2.4-3.6 5-4.8 7.6-4.4"/><path fill="currentColor" d="M18.6 13.4c1.2 1.4 1.8 2.4 1.8 3.3a1.8 1.8 0 0 1-3.6 0c0-.9.6-1.9 1.8-3.3z"/>`),
  // 雷步：前へ走る稲妻と、後ろに残る筋
  c_sword: svg(`<path fill="currentColor" d="M14.6 2.5 7.8 12.6h4.4l-2.6 8.9 7.6-11.2h-4.6l3.4-7.8z"/><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M2.5 9h4M1.5 13h4.2M2.5 17h4.4"/>`),
  // 岩壁：積んだ岩の壁
  c_polearm: svg(`<path fill="currentColor" d="M3 21.5v-5.2l2.4-1.4 3 .8v5.8zM9.2 21.5v-5.6l3.3-1.2 2.7 1v5.8zM16 21.5v-5.4l2.6-.9 2.4 1.5v4.8z"/><path fill="currentColor" d="M4.2 14.2l.4-5.2 3-1.6 2.8 1.4.3 4.4-3.1 1.6zM11.4 13.6l.2-5.4 3.4-1.4 2.6 1.6.2 4.6-3 1.6zM6.4 6.6l1.4-3.8 3.4-.6 2 2.2-.8 2.4-3-.2z"/>`),
  // 爆炎：地面から噴き上がる炎と、飛び散る火
  c_blunt: svg(`<path fill="currentColor" d="M12 2.6c1.4 3 4.6 4.6 4.6 8.8a4.6 4.6 0 0 1-9.2 0c0-2 1-3.4 2.2-4.4 0 1.6.6 2.6 1.6 3 .4-2.6.1-4.8.8-7.4z"/><path fill="currentColor" d="M2.5 21.5 6 17l2.4 1.6L12 15.8l3.6 2.8L18 17l3.5 4.5z"/><circle cx="4.6" cy="11" r="1.2" fill="currentColor"/><circle cx="19.6" cy="9.6" r="1.1" fill="currentColor"/>`),
  // 旋風：渦を巻く風
  c_archer: svg(`<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 7.5c4-3.4 12-3.6 15.4.2M5.6 12c3.2-2.4 9-2.4 11.6.4M8 16.4c2-1.4 5.4-1.4 7 .2M10.4 20.4h3.4"/><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M19.4 7.7c1 1.4.2 3-1.2 3.4"/>`),
};

/** 時間帯の絵（朝・昼は太陽、夕暮れは沈む日、深夜は月） */
/** 武器の絵 */
export const weaponIconOf = (id) => ({ longbow: ICONS.bow, mace: ICONS.mace, warhammer: ICONS.mace, lucerne: ICONS.mace, spear: ICONS.spear, dagger: ICONS.dagger }[id] || ICONS.sword);

export const timeIcon = (time) => (time === 'night' ? ICONS.moon : time === 'dusk' ? ICONS.dusk : ICONS.sun);
