// 通信の道（2026-12-03。マルチプレイの土台。2026-12-13 に中継の道を足した）。どれも同じ形（send・on・close）にして、試合の側は道の違いを知らない。
//   ・mqtt：無料の公開の中継（MQTT の試験用の公開サーバー）。別々の iPad どうしがつながる（ふだんはこちら。2026-12-13。利用者が選んだ：
//     Cloudflare の鍵を作るのが難しかったので、手間の要らない公開の中継に替えた）。誰でも使える場所なので、止まることがあり、
//     合言葉を知る人には中身（名乘・動き）が見える。主が止まっていれば、次の公開サーバーへ移る（みんな同じ順に試すので、同じ所で会える）
//   ・relay：Cloudflare の中継（server/relay/）。RELAY_URL を書けばこちらになる（鍵ができたら置く。手順は README.md の「マルチの中継を置く」）
//   ・local：同じブラウザーの別のタブとだけつながる（BroadcastChannel）。?relay=local の試験
//   送る中身は JSON の文字にする（どの道でも、同じ形・同じ大きさで確かめられるように）

/** Cloudflare の中継の場所（server/relay/ を置いた所）。空なら、公開の中継（PUBLIC_BROKERS）を使う */
export const RELAY_URL = '';

/** 公開の中継（MQTT の WebSocket）。上から順に試す。どれも試験用に誰でも使える公開サーバー */
// 主は Eclipse 財団の公開サーバー（中身は mosquitto）。ふつうの https と同じ 443 番なので、学校・会社の Wi-Fi でも通りやすい（2026-12-13。利用者の話「学校で繋がらないのは困る」）。
// 次の 2 つは 8084・8884 番（443 番を通す公開サーバーが無い時の予備。学校など、443 番だけを通す所では使えない）
export const PUBLIC_BROKERS = ['wss://mqtt.eclipseprojects.io/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const TRIES_EACH = 3;   // 1 つの中継を続けて何回試したら次へ移るか（すぐ移ると、一時の途切れで人によって違う中継へ分かれてしまう）

/** 道の状態：connecting（つないでいる）・open（つながった）・retry（切れた。つなぎ直している） */
export const LINK = { connecting: 'connecting', open: 'open', retry: 'retry' };

const newId = () => Math.random().toString(36).slice(2, 10);   // この iPad（タブ）の番号

// URL で替えられるのは、手元の中継（試験用）だけ（知らない中継へつながせる URL を作られないように）
const OWN = /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[\w-]*)?$/;

/**
 * @param {{ room: string, relay?: string }} o room：部屋の合言葉（同じ合言葉どうしだけがつながる）。
 *   relay：試験用に替える道（'local'＝タブどうし・ws://127.0.0.1:8787＝手元の Cloudflare の中継・ws://127.0.0.1:9001/mqtt＝手元の MQTT。MQTT はカンマで並べられる）
 * @returns {{ id: string, kind: string, send(msg: object, to?: string|null): void, on(fn: (msg: object) => void): () => void,
 *   onState(fn: (state: string, info?: object) => void): () => void, state: string, close(): void, stats: object }}
 */
export function createTransport({ room, relay = RELAY_URL }) {
  if (relay === 'local') return localTransport(room);
  const list = String(relay || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (list.length && list.every((u) => OWN.test(u))) {
    return /\/mqtt$/.test(list[0]) ? mqttTransport(room, list) : relayTransport(room, list[0]);
  }
  return RELAY_URL ? relayTransport(room, RELAY_URL) : mqttTransport(room, PUBLIC_BROKERS);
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

// WebSocket の道の数（Cloudflare の中継と公開の中継で同じ）
const PING_EVERY = 20000;     // つながりを保つ合図（ミリ秒）
const SILENT_MAX = 45000;     // これだけ何も届かなければ、切れたと見てつなぎ直す（電波が消えても WebSocket は気づかないことがある）
const HELLO_MAX = 8000;       // つないでから、中継が「よし」と言うまで待つ長さ
const BACKOFF = [500, 1000, 2000, 4000, 6000];   // つなぎ直すまでの間（ミリ秒。だんだん延ばす）
const QUEUE_MAX = 32;         // つながる前・切れている間に溜めておく数
const BUSY_BYTES = 256 * 1024;   // 送り待ちがこれより多い（通信が遅い）間は、様子（snap）と操作（in）を間引く
// 次が届けば要らなくなる物（つながっていない間は溜めない）
const FRESH = new Set(['snap', 'in']);

/**
 * WebSocket の道の共通の形：つなぎ直し・溜める・間引く・合図・iPad が裏から戻った時。中継ごとの話し方は proto に書く：
 *   url(n)：n 回続けて失敗した後につなぐ場所・protocols・hello(ws, ctl)：開いた時に言うこと・data(ws, d, ctl)：届いた物（ctl.ready()・ctl.deliver(文字, 送り主)・ctl.fail(訳)）・
 *   frame(文字, to)：送る形・ping(ws)・bye(ws)：閉じる前に言うこと・gone(e)：もうつなぎ直さない閉じ方か
 * 切れたら（iPad が裏へ回った・電波が途切れた）同じ番号でつなぎ直す。親と子の仕組みは、そのまま続きから受け取れる
 */
function socketTransport(kind, id, proto, stats) {
  const handlers = new Set(), watchers = new Set();
  let ws = null, ready = false, state = LINK.connecting, closed = false, tries = 0, retryTimer = null, pingTimer = null, helloTimer = null;
  let everOpen = false, heard = 0;
  const queue = [];

  const setState = (s, info) => {
    if (s === state && !info) return;
    state = s;
    for (const fn of watchers) fn(s, info);
  };
  function connect() {
    if (closed) return;
    const url = proto.url(tries);
    stats.at = url.replace(/^wss?:\/\//, '').replace(/\/.*$/, '');   // 確認用：今つないでいる中継の名前と番号
    let sock;
    try { sock = ws = new WebSocket(url, proto.protocols); } catch (err) { ws = null; retry(String(err?.message || err)); return; }
    sock.binaryType = 'arraybuffer';
    ready = false;
    const ctl = {
      ready() {
        if (ws !== sock || ready) return;
        ready = true;
        clearTimeout(helloTimer);
        tries = 0;
        if (everOpen) stats.reconnects++;
        everOpen = true;
        setState(LINK.open);
        while (queue.length && sock.readyState === 1) sock.send(queue.shift());
      },
      deliver(text, from) { receive(id, text, handlers, stats, from); },
      // つながっているのに話が通じない（「よし」が来ない・黙った）：閉じ終わりを待たずに切れたことにする（固まった相手は、閉じ終わりの知らせも返さない）
      fail(why) { if (ws === sock) { stats.why = why; lost({ type: 'fail' }); } },
    };
    sock.onopen = () => {
      heard = performance.now();
      helloTimer = setTimeout(() => ctl.fail('hello'), HELLO_MAX);
      proto.hello(sock, ctl);
      clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (ws !== sock) return;
        if (performance.now() - heard > SILENT_MAX) { ctl.fail('silent'); return; }
        if (sock.readyState === 1) proto.ping(sock);
      }, PING_EVERY);
    };
    sock.onmessage = (e) => { heard = performance.now(); proto.data(sock, e.data, ctl); };
    // 切れた（閉じた・つながらなかった）。ブラウザーは error の後に close も来るが、来ない所もあるので、どちらでも 1 回だけ
    const lost = (e) => {
      if (ws !== sock) return;
      clearInterval(pingTimer); clearTimeout(helloTimer);
      ws = null; ready = false;
      try { sock.close(); } catch { /* もう閉じている */ }
      if (closed) return;
      if (e.type === 'close' && proto.gone?.(e)) { setState(LINK.retry, { gone: true }); return; }
      retry(e.type !== 'close' || e.code === 1006 ? '' : String(e.reason || e.code));
    };
    sock.onclose = lost;
    sock.onerror = lost;
  }
  function retry(why) {
    clearTimeout(retryTimer);
    setState(LINK.retry, { tries: tries + 1, why, never: !everOpen });
    retryTimer = setTimeout(connect, BACKOFF[Math.min(tries++, BACKOFF.length - 1)]);
  }
  // iPad が裏から戻った・電波が戻った：待たずにつなぎ直す
  const wake = () => { if (!closed && !ws && document.visibilityState !== 'hidden') { clearTimeout(retryTimer); connect(); } };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  connect();

  return {
    id,
    kind,
    stats,
    get state() { return state; },
    /** 送る（to：その相手だけ。無ければ部屋の全員） */
    send(msg, to = null) {
      const s = JSON.stringify({ ...msg, from: id, to });
      const frame = proto.frame(s, to);
      const fresh = FRESH.has(msg.type);
      if (ready && ws?.readyState === 1) {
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
      if (ready && ws?.readyState === 1) { while (queue.length) ws.send(queue.shift()); proto.bye(ws); }
      closed = true;
      clearTimeout(retryTimer); clearInterval(pingTimer); clearTimeout(helloTimer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      handlers.clear(); watchers.clear();
      try { ws?.close(1000, 'bye'); } catch { /* もう閉じている */ }
      ws = null;
    },
  };
}

/** Cloudflare の中継（server/relay/）。送る形は「宛先\n中身」、届く形は「送り主\n中身」（中継が送り主を付ける） */
function relayTransport(room, base) {
  const id = newId();
  const stats = { kind: 'relay', sent: 0, sentBytes: 0, got: 0, gotBytes: 0, dropped: 0, reconnects: 0 };   // dropped：間引いた数・reconnects：つなぎ直した回数
  const href = `${base.replace(/^http/, 'ws').replace(/\/+$/, '')}/room/${encodeURIComponent(room)}?peer=${id}`;
  return socketTransport('relay', id, {
    url: () => href,
    protocols: undefined,
    hello: (ws, ctl) => ctl.ready(),   // 中継は、つながった時からすぐ配る
    data(ws, s, ctl) {
      if (typeof s !== 'string' || s === 'pong') return;
      const nl = s.indexOf('\n');
      if (nl <= 0) return;
      ctl.deliver(s.slice(nl + 1), s.slice(0, nl));
    },
    frame: (s, to) => `${to || ''}\n${s}`,
    ping: (ws) => ws.send('ping'),   // 中継は Durable Object を起こさずに pong を返す
    bye: () => {},
    // 4000：同じ番号でほかの所からつなぎ直した（同じ iPad の古いつながり）。つなぎ直さない
    gone: (e) => e.code === 4000,
  }, stats);
}

// ---- 公開の中継（MQTT 3.1.1。WebSocket の上で、送る物は QoS 0＝届かなくても送り直さない） ----
// 部屋の話題（topic）：jirin-senki/v1/<合言葉の印>/all（部屋の全員）と …/to/<番号>（その人だけ）。合言葉はそのまま書かず、印（16 桁の数）にする
const TOPIC_ROOT = 'jirin-senki/v1';
const KEEP_ALIVE = 60;   // 秒。中継は、この 1.5 倍のあいだ何も来なければ切る（合図は 20 秒ごとに送る）
const utf8 = new TextEncoder(), unutf8 = new TextDecoder();

/** 合言葉の印（FNV-1a を 2 本。秘密にする物ではなく、話題に使えない文字を避けるため） */
export function roomKey(room) {
  let a = 0x811c9dc5, b = 0x050c5d1f;
  for (const c of utf8.encode(String(room))) {
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** MQTT の包み：頭の 1 字・残りの長さ・中身 */
function mqttPacket(head, ...parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const len = [];
  let r = n;
  do { let d = r % 128; r = Math.floor(r / 128); if (r > 0) d |= 128; len.push(d); } while (r > 0);
  const out = new Uint8Array(1 + len.length + n);
  out[0] = head; out.set(len, 1);
  let at = 1 + len.length;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
/** MQTT の文字（長さ 2 字＋UTF-8） */
function mqttStr(s) {
  const b = utf8.encode(s);
  const out = new Uint8Array(2 + b.length);
  out[0] = b.length >> 8; out[1] = b.length & 255; out.set(b, 2);
  return out;
}
const PINGREQ = new Uint8Array([0xc0, 0]), DISCONNECT = new Uint8Array([0xe0, 0]);

function mqttTransport(room, brokers) {
  const id = newId();
  const stats = { kind: 'mqtt', sent: 0, sentBytes: 0, got: 0, gotBytes: 0, dropped: 0, reconnects: 0, at: '' };   // at：今つないでいる中継
  const base = `${TOPIC_ROOT}/${roomKey(room)}`;
  const all = `${base}/all`, mine = `${base}/to/${id}`;
  const clientId = `jirin-${id}`;   // 同じ番号でつなぎ直すと、中継は古いつながりを切る
  let buf = null;   // 届いた途中の包み（WebSocket の 1 回に包みが割れて・重なって届くことがある）

  function handle(type, flags, body, ws, ctl) {
    if (type === 2) {   // CONNACK：つないでよい → 部屋の話題を聞く
      if (body[1] !== 0) { ctl.fail(`connack ${body[1]}`); return; }
      const sub = mqttPacket(0x82, new Uint8Array([0, 1]), mqttStr(all), new Uint8Array([0]), mqttStr(mine), new Uint8Array([0]));
      ws.send(sub);
    } else if (type === 9) {   // SUBACK：聞き始めた → 送ってよい
      if (body[2] === 0x80 || body[3] === 0x80) { ctl.fail('suback'); return; }
      ctl.ready();
    } else if (type === 3) {   // PUBLISH：届いた
      const tl = (body[0] << 8) | body[1];
      let at = 2 + tl;
      if ((flags >> 1) & 3) at += 2;   // QoS 1・2 なら番号が付く（聞くのは QoS 0 なので、ふつうは無い）
      ctl.deliver(unutf8.decode(body.subarray(at)));
    }
    // PINGRESP（13）など：届いたことだけで十分（socketTransport が「何か届いた」と数える）
  }

  return socketTransport('mqtt', id, {
    // 3 回続けて失敗したら次の中継へ（みんな同じ順に回るので、主が止まっていれば次で会える。つながった後に切れたら、また主から）
    url: (n) => brokers[Math.floor(n / TRIES_EACH) % brokers.length],
    protocols: ['mqtt'],
    hello(ws) {
      buf = null;
      const head = new Uint8Array([4, 0x02, KEEP_ALIVE >> 8, KEEP_ALIVE & 255]);   // 版 4（3.1.1）・前の続きは要らない
      ws.send(mqttPacket(0x10, mqttStr('MQTT'), head, mqttStr(clientId)));
    },
    data(ws, d, ctl) {
      if (!(d instanceof ArrayBuffer)) return;
      let b = new Uint8Array(d);
      if (buf?.length) { const j = new Uint8Array(buf.length + b.length); j.set(buf); j.set(b, buf.length); b = j; }
      let p = 0;
      for (;;) {
        if (b.length - p < 2) break;
        let len = 0, mul = 1, i = p + 1, c;
        do {
          if (i >= b.length) { c = -1; break; }
          c = b[i++]; len += (c & 127) * mul; mul *= 128;
          if (i - p > 5) { ctl.fail('bad length'); return; }
        } while (c & 128);
        if (c === -1 || b.length < i + len) break;
        handle(b[p] >> 4, b[p] & 15, b.subarray(i, i + len), ws, ctl);
        p = i + len;
      }
      buf = p < b.length ? b.slice(p) : null;
    },
    frame: (s, to) => mqttPacket(0x30, mqttStr(to ? `${base}/to/${to}` : all), utf8.encode(s)),
    ping: (ws) => ws.send(PINGREQ),
    bye: (ws) => ws.send(DISCONNECT),
  }, stats);
}
