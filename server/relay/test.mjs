// 使い方：npm install → npm run dev（別の窓）→ node test.mjs（置いた中継を試すなら RELAY=wss://… ORIGIN=https://naosuke0506-max.github.io node test.mjs）
// 中継の試験（計算だけ）：3 つの iPad のつもりでつなぎ、全員へ・1 人へ・なりすまし・ping・満員・ほかのサイト・つなぎ直し を確かめる
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const BASE = process.env.RELAY || 'ws://127.0.0.1:8787';
const ORIGIN = process.env.ORIGIN || 'http://localhost:8000';
let ok = 0, ng = 0;
const check = (name, v) => { if (v) ok++; else ng++; console.log(`${v ? 'OK ' : 'NG '} ${name}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function open(room, peer, origin = ORIGIN) {
  return new Promise((res) => {
    const ws = new WebSocket(`${BASE}/room/${encodeURIComponent(room)}?peer=${peer}`, { headers: { Origin: origin } });
    const got = [];
    ws.on('message', (d) => got.push(String(d)));
    ws.on('open', () => res({ ws, got, ok: true }));
    ws.on('unexpected-response', (_q, r) => res({ ws, got, ok: false, status: r.statusCode }));
    ws.on('error', () => res({ ws, got, ok: false }));
  });
}
const room = 'テスト' + Math.floor(Math.random() * 1e6);
const a = await open(room, 'aaaa1111'), b = await open(room, 'bbbb2222'), c = await open(room, 'cccc3333');
check('3 つつながる', a.ok && b.ok && c.ok);
a.ws.send('\n{"type":"snap","x":1}');
await wait(300);
check('全員へ：b に届く・送り元が付く', b.got.includes('aaaa1111\n{"type":"snap","x":1}'));
check('全員へ：c に届く', c.got.includes('aaaa1111\n{"type":"snap","x":1}'));
check('全員へ：自分には戻らない', a.got.length === 0);
b.ws.send('aaaa1111\n{"type":"in"}');
await wait(300);
check('1 人へ：a に届く', a.got.includes('bbbb2222\n{"type":"in"}'));
check('1 人へ：c には届かない', !c.got.some((s) => s.includes('"in"')));
const d = await open('別の部屋', 'dddd4444');
a.ws.send('\n{"type":"other"}');
await wait(300);
check('別の部屋には届かない', !d.got.length);
a.ws.send('ping');
await wait(300);
check('ping に pong', a.got.includes('pong'));
const bad = await open(room, 'eeee5555', 'https://evil.example');
check('ほかのサイトからは断る', !bad.ok && bad.status === 403);
const badPeer = await open(room, 'X!');
check('おかしな番号は断る', !badPeer.ok);
// つなぎ直し：同じ番号で入り直すと、前のつながりは閉じ、新しい方に届く
const closed = new Promise((r) => b.ws.on('close', (code) => r(code)));
const b2 = await open(room, 'bbbb2222');
const code = await Promise.race([closed, wait(2000).then(() => 'timeout')]);
check('つなぎ直し：前のつながりが閉じる', code === 4000);
a.ws.send('\n{"type":"again"}');
await wait(300);
check('つなぎ直し：新しい方に届く', b2.got.includes('aaaa1111\n{"type":"again"}'));
// 満員（8 つまで）
const more = [];
for (let i = 0; i < 6; i++) more.push(await open(room, `ffff000${i}`));
check('8 つ目まで入れる', more.slice(0, 5).every((m) => m.ok));
check('9 つ目は断る', !more[5].ok && more[5].status === 429);
// 送りすぎ：1 秒に 120 まで
for (let i = 0; i < 200; i++) a.ws.send(`cccc3333\n{"n":${i}}`);
await wait(800);
const n = c.got.filter((s) => s.includes('"n"')).length;
check(`送りすぎは捨てる（届いた ${n}）`, n >= 100 && n <= 120);
for (const s of [a, b2, c, d, ...more]) try { s.ws.close(); } catch {}
console.log(`\n${ok} OK / ${ng} NG`);
process.exit(ng ? 1 : 0);
