// 通信の道（2026-12-03。マルチプレイの土台。2026-12-13 に中継の道を足した）。どちらも同じ形（send・on・close）にして、試合の側は道の違いを知らない。
//   ・relay：Cloudflare の中継（server/relay/）を通す WebSocket。別々の iPad どうしがつながる（ふだんはこちら）
//   ・local：同じブラウザーの別のタブとだけつながる（BroadcastChannel）。中継が無い時・?relay=local の試験
//   送る中身は JSON の文字にする（どちらの道でも、同じ形・同じ大きさで確かめられるように）

/** 中継の場所（server/relay/ を Cloudflare に置いた所）。空なら、同じブラウザーのタブどうしだけ */
export const RELAY_URL = '';

/** 道の状態：connecting（つないでいる）・open（つながった）・retry（切れた。つなぎ直している） */
export const LINK = { connecting: 'connecting', open: 'open', retry: 'retry' };

const newId = () => Math.random().toString(36).slice(2, 10);   // この iPad（タブ）の番号

/**
 * @param {{ room: string, relay?: string }} o room：部屋の合言葉（同じ合言葉どうしだけがつながる）。relay：中継の場所（無ければ RELAY_URL。'local' でタブどうし）
 * @returns {{ id: string, kind: string, send(msg: object, to?: string|null): void, on(fn: (msg: object) => void): () => void,
 *   onState(fn: (state: string, info?: object) => void): () => void, state: string, close(): void, stats: object }}
 */
export function createTransport({ room, relay = RELAY_URL }) {
  // URL で替えられるのは、手元の中継（試験用）だけ（知らない中継へつながせる URL を作られないように）
  if (relay !== RELAY_URL && relay !== 'local' && !/^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(relay || '')) relay = RELAY_URL;
  const url = relay && relay !== 'local' ? relay : '';
  return url ? relayTransport(room, url) : localTransport(room);
}

/** 届いた文字 → 中身（送り主が自分・宛先がほかの人なら捨てる） */
function receive(id, text, handlers, stats, from = null) {
  let m;
  try { m = JSON.parse(text); } catch { return; }
  if (!m || typeof m !== 'object') return;
  if (from) m.from = from;   // 中継が付けた送り主（なりすませない）
  if (m.from === id || (m.to && m.to !== id)) return;
  stats.got++; stats.gotBytes += text.length;
  for (const h of handlers) h(m);
}

/** 同じブラウザーのタブどうし（BroadcastChannel） */
function localTransport(room) {
  const id = newId();
  const ch = new BroadcastChannel(`jirin-net-${room}`);
  const handlers = new Set();
  const stats = { kind: 'local', sent: 0, sentBytes: 0, got: 0, gotBytes: 0 };   // 確認用：道の種類・送った・受けた数と大きさ
  ch.onmessage = (e) => receive(id, e.data, handlers, stats);
  return {
    id,
    kind: 'local',
    stats,
    state: LINK.open,
    /** 送る（to：その相手だけ。無ければ部屋の全員） */
    send(msg, to = null) {
      const s = JSON.stringify({ ...msg, from: id, to });
      stats.sent++; stats.sentBytes += s.length;
      ch.postMessage(s);
    },
    on(fn) { handlers.add(fn); return () => handlers.delete(fn); },
    onState(fn) { fn(LINK.open); return () => {}; },
    close() { handlers.clear(); ch.close(); },
  };
}

// 中継の道の数
const PING_EVERY = 20000;     // つながりを保つ ping（ミリ秒。中継は Durable Object を起こさずに pong を返す）
const BACKOFF = [500, 1000, 2000, 4000, 6000];   // つなぎ直すまでの間（ミリ秒。だんだん延ばす）
const QUEUE_MAX = 32;         // つながる前・切れている間に溜めておく数
const BUSY_BYTES = 256 * 1024;   // 送り待ちがこれより多い（通信が遅い）間は、様子（snap）と操作（in）を間引く
// 次が届けば要らなくなる物（つながっていない間は溜めない）
const FRESH = new Set(['snap', 'in']);

/**
 * Cloudflare の中継（server/relay/）。送る形は「宛先\n中身」、届く形は「送り主\n中身」（中継が送り主を付ける）
 * 切れたら（iPad が裏へ回った・電波が途切れた）同じ番号でつなぎ直す。親と子の仕組みは、そのまま続きから受け取れる
 */
function relayTransport(room, base) {
  const id = newId();
  const handlers = new Set(), watchers = new Set();
  const stats = { kind: 'relay', sent: 0, sentBytes: 0, got: 0, gotBytes: 0, dropped: 0, reconnects: 0 };   // dropped：間引いた数・reconnects：つなぎ直した回数
  const href = `${base.replace(/^http/, 'ws').replace(/\/+$/, '')}/room/${encodeURIComponent(room)}?peer=${id}`;
  let ws = null, state = LINK.connecting, closed = false, tries = 0, retryTimer = null, pingTimer = null, everOpen = false;
  const queue = [];

  const setState = (s, info) => {
    if (s === state && !info) return;
    state = s;
    for (const fn of watchers) fn(s, info);
  };
  function connect() {
    if (closed) return;
    try { ws = new WebSocket(href); } catch (err) { retry(String(err?.message || err)); return; }
    ws.onopen = () => {
      tries = 0;
      if (everOpen) stats.reconnects++;
      everOpen = true;
      setState(LINK.open);
      while (queue.length && ws.readyState === 1) ws.send(queue.shift());
      clearInterval(pingTimer);
      pingTimer = setInterval(() => { if (ws?.readyState === 1) ws.send('ping'); }, PING_EVERY);
    };
    ws.onmessage = (e) => {
      const s = e.data;
      if (typeof s !== 'string' || s === 'pong') return;
      const nl = s.indexOf('\n');
      if (nl <= 0) return;
      receive(id, s.slice(nl + 1), handlers, stats, s.slice(0, nl));
    };
    ws.onclose = (e) => {
      clearInterval(pingTimer);
      ws = null;
      if (closed) return;
      // 4000：同じ番号でほかの所からつなぎ直した（同じ iPad の古いつながり）。つなぎ直さない
      if (e.code === 4000) { setState(LINK.retry, { gone: true }); return; }
      retry(e.code === 1006 ? '' : String(e.reason || e.code));
    };
    ws.onerror = () => {};   // 閉じる時に onclose が来る
  }
  function retry(why) {
    clearTimeout(retryTimer);
    setState(LINK.retry, { tries: tries + 1, why, never: !everOpen });
    retryTimer = setTimeout(connect, BACKOFF[Math.min(tries++, BACKOFF.length - 1)]);
  }
  // iPad が裏から戻った・電波が戻った：待たずにつなぎ直す
  const wake = () => { if (!closed && !ws && document.visibilityState !== 'hidden') { clearTimeout(retryTimer); tries = 0; connect(); } };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  connect();

  return {
    id,
    kind: 'relay',
    stats,
    get state() { return state; },
    /** 送る（to：その相手だけ。無ければ部屋の全員） */
    send(msg, to = null) {
      const s = JSON.stringify({ ...msg, from: id, to });
      const frame = `${to || ''}\n${s}`;
      const fresh = FRESH.has(msg.type);
      if (ws?.readyState === 1) {
        if (fresh && ws.bufferedAmount > BUSY_BYTES) { stats.dropped++; return; }
        stats.sent++; stats.sentBytes += s.length;
        ws.send(frame);
        return;
      }
      if (fresh) { stats.dropped++; return; }
      queue.push(frame);
      if (queue.length > QUEUE_MAX) queue.shift();
    },
    on(fn) { handlers.add(fn); return () => handlers.delete(fn); },
    /** 道の状態が変わった時（すぐ今の状態でも 1 回呼ぶ） */
    onState(fn) { watchers.add(fn); fn(state); return () => watchers.delete(fn); },
    close() {
      if (closed) return;
      // 溜めていた「やめた」などを送ってから閉じる
      if (ws?.readyState === 1) while (queue.length) ws.send(queue.shift());
      closed = true;
      clearTimeout(retryTimer); clearInterval(pingTimer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      handlers.clear(); watchers.clear();
      try { ws?.close(1000, 'bye'); } catch { /* もう閉じている */ }
      ws = null;
    },
  };
}
