// 時輪戰記のマルチの中継（2026-12-13。利用者が選んだ：Cloudflare の無料の枠で、別々の iPad をつなぐ）
//
// 仕組み：合言葉（部屋）ごとに 1 つの Durable Object（Room）が、その部屋の iPad の WebSocket を持ち、届いた物を送り先へ配る。
//   試合の計算はしない（親の iPad が計算する。js/net/net-host.js）。中身も見ない（送り先だけを読む）
//
// つなぎ方：wss://<この中継>/room/<合言葉>?peer=<この iPad の番号>
// 送る形（文字の 1 つの塊）：
//   iPad → 中継  「送り先\n中身」   送り先が空なら、部屋のほかの全員へ
//   中継 → iPad  「送り元\n中身」   送り元は中継が付ける（なりすませない）
//   "ping" には中継の外側が "pong" と返す（Durable Object を起こさない＝数えられない）
//
// 無料の枠（2026-12 の Cloudflare の決まり）：1 日に 10 万の「要求」。届く WebSocket の塊は 20 個で 1 要求、送り出す塊は数えない。
//   親 1 秒 20 回＋子 1 人 1 秒 30 回なので、4 人で 30 分の試合は 1 万要求ほど（1 日に 10 試合ほど）

const MAX_PEERS = 8;          // 1 つの部屋に入れる数（4 人＋つなぎ直しの余り）
const MAX_ROOM = 24;          // 合言葉の長さ（js/config.js と同じ）
const PEER_RE = /^[a-z0-9]{4,16}$/;
const MAX_PER_SEC = 120;      // 1 つの iPad が 1 秒に送れる数（越えた分は捨てる）
const MAX_BYTES = 256 * 1024; // 1 つの塊の大きさ

/** つないでよいページ（ほかのサイトから使われないように）。手元の試験（localhost）も通す */
function originOk(origin, env) {
  if (!origin) return false;
  const allow = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (allow.includes(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response('jirin-relay ok\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    const m = url.pathname.match(/^\/room\/([^/]+)$/);
    if (!m) return new Response('not found', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    if (!originOk(req.headers.get('Origin'), env)) return new Response('forbidden', { status: 403 });
    let room;
    try { room = decodeURIComponent(m[1]).normalize('NFKC').trim(); } catch { return new Response('bad room', { status: 400 }); }
    const peer = url.searchParams.get('peer') || '';
    if (!room || [...room].length > MAX_ROOM || !PEER_RE.test(peer)) return new Response('bad room or peer', { status: 400 });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(`room:${room}`));
    return stub.fetch(req);
  },
};

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.rate = new Map();   // iPad の番号 → { t: 秒の区切り, n: その秒に送った数 }（眠ると消えるが、それでよい）
    // "ping" には、この Room を起こさずに "pong" と返す（つながりを保つだけの塊は数えられない）
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(req) {
    const peer = new URL(req.url).searchParams.get('peer');
    // 同じ番号の古いつながり（iPad が裏へ回って切れた・つなぎ直した）は閉じる
    for (const ws of this.ctx.getWebSockets(peer)) { try { ws.close(4000, 'replaced'); } catch { /* もう閉じている */ } }
    if (this.ctx.getWebSockets().length >= MAX_PEERS) return new Response('room full', { status: 429 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    // 眠れるつなぎ方（Hibernation）：何も届かない間は、この Room は眠って、時間の料金がかからない
    this.ctx.acceptWebSocket(server, [peer]);
    server.serializeAttachment({ peer });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > MAX_BYTES) return;
    const { peer } = ws.deserializeAttachment() || {};
    if (!peer) return;
    // 送りすぎ（壊れたページなど）は捨てる
    const sec = Math.floor(Date.now() / 1000);
    let r = this.rate.get(peer);
    if (!r || r.t !== sec) { r = { t: sec, n: 0 }; this.rate.set(peer, r); }
    if (++r.n > MAX_PER_SEC) return;
    const nl = data.indexOf('\n');
    if (nl < 0 || nl > 16) return;
    const to = data.slice(0, nl);
    const out = `${peer}\n${data.slice(nl + 1)}`;
    const targets = to ? this.ctx.getWebSockets(to) : this.ctx.getWebSockets();
    for (const t of targets) {
      if (t === ws) continue;
      try { t.send(out); } catch { /* 閉じかけ */ }
    }
  }

  async webSocketClose(ws) {
    const { peer } = ws.deserializeAttachment() || {};
    if (peer) this.rate.delete(peer);
    try { ws.close(1000, 'bye'); } catch { /* もう閉じている */ }
  }

  async webSocketError(ws) {
    try { ws.close(1011, 'error'); } catch { /* もう閉じている */ }
  }
}
