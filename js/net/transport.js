// 通信の道（2026-12-03。マルチプレイの土台）。今は「同じブラウザの別のタブ」とだけつながる（BroadcastChannel）。
// 次の回で、Cloudflare の中継（WebSocket）につなぐ道を足す。どちらも同じ形（send・on・close）にして、試合の側は道の違いを知らない。
//   送る中身は JSON の文字にする（中継を通すときと同じ形・同じ大きさで確かめられるように）

/**
 * @param {{ room: string }} o room：部屋の合言葉（同じ合言葉のタブどうしだけがつながる）
 * @returns {{ id: string, kind: string, send(msg: object, to?: string|null): void, on(fn: (msg: object) => void): () => void, close(): void, stats: object }}
 */
export function createTransport({ room }) {
  const id = Math.random().toString(36).slice(2, 10);   // この iPad（タブ）の番号
  const ch = new BroadcastChannel(`jirin-net-${room}`);
  const handlers = new Set();
  const stats = { sent: 0, sentBytes: 0, got: 0, gotBytes: 0 };   // 確認用：送った・受けた数と大きさ
  ch.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (!m || m.from === id || (m.to && m.to !== id)) return;
    stats.got++; stats.gotBytes += e.data.length;
    for (const h of handlers) h(m);
  };
  return {
    id,
    kind: 'local',
    stats,
    /** 送る（to：その相手だけ。無ければ部屋の全員） */
    send(msg, to = null) {
      const s = JSON.stringify({ ...msg, from: id, to });
      stats.sent++; stats.sentBytes += s.length;
      ch.postMessage(s);
    },
    on(fn) { handlers.add(fn); return () => handlers.delete(fn); },
    close() { handlers.clear(); ch.close(); },
  };
}
