// 親と子の間で送る中身の作り方（2026-12-03。マルチプレイの土台。計算だけで、PlayCanvas に依存しない）
//   ・戦う人は番号だけ（{ $f: 番号 }）。隠れ場所も番号（{ $s: 番号 }）
//   ・ほかの物（矢・光壁・火・動き・纏う物…）は親の側で番号を付けて送り（{ $o: 番号, …中身 }）、子の側では同じ番号の物を
//     同じ物として持ち続ける（見た目の部品が「同じ矢」「同じ動き」を追い続けられるように）
//   ・同じ送りの中で 2 度目に出てきた物は番号だけ（{ $r: 番号 }）。関数と、ふつうの {} と [] でない物（模型・地図など）は送らない
//   ・小数は 1/1000 に丸める（送る量を減らす）。無限（教練の必殺の回数など）は { $n: 'inf' }

const ROUND = 1000;
const MAX_DEPTH = 7;

/**
 * 親の側：送る形に直す
 * @param {{ fighters: object[], spots?: object[] }} o
 */
export function createEncoder({ fighters, spots = [] }) {
  const fset = new Set(fighters), sset = new Set(spots);
  const ids = new WeakMap();
  let next = 1;
  const idOf = (obj) => { let id = ids.get(obj); if (!id) { id = next++; ids.set(obj, id); } return id; };

  function enc(v, depth, seen) {
    if (v === null || v === undefined) return v;
    const t = typeof v;
    if (t === 'number') {
      if (Number.isFinite(v)) return Math.round(v * ROUND) / ROUND;
      return Number.isNaN(v) ? null : { $n: v > 0 ? 'inf' : '-inf' };
    }
    if (t === 'string' || t === 'boolean') return v;
    if (t !== 'object') return undefined;   // 関数など
    if (fset.has(v)) return { $f: v.id };
    if (sset.has(v)) return { $s: v.id };
    if (depth > MAX_DEPTH) return undefined;
    if (Array.isArray(v)) {
      const out = new Array(v.length);
      for (let i = 0; i < v.length; i++) { const e = enc(v[i], depth + 1, seen); out[i] = e === undefined ? null : e; }
      return out;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return undefined;   // 模型・Map・Set など
    const id = idOf(v);
    if (seen.has(v)) return { $r: id };
    seen.add(v);
    const out = { $o: id };
    for (const k in v) {
      if (k.charCodeAt(0) === 95) continue;   // _ で始まる物は、その iPad だけの覚え（ボタンの押しっぱなしなど）
      const e = enc(v[k], depth + 1, seen);
      if (e !== undefined) out[k] = e;
    }
    return out;
  }
  return {
    /** 1 つの値を送る形に（同じ物の 2 度目は番号だけ） */
    encode(v) { return enc(v, 0, new Set()); },
  };
}

const HOST_KEYS = Symbol('hostKeys');

/**
 * 子の側：届いた形を元に戻す（同じ番号の物は、前に作った物を書き換えて使う）
 * @param {{ fighterById: (id: number) => object, spots?: object[] }} o
 */
export function createDecoder({ fighterById, spots = [] }) {
  const reg = new Map();   // 番号 → { obj, seen（最後に届いた時刻） }
  let now = 0;
  // keep：もう持っている物は書き換えない（出来事の中身は、起きた時の古い値なので、先に写した新しい様子を戻さないように）
  function dec(v, keep = false) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map((x) => dec(x, keep));
    if (v.$f !== undefined) return fighterById(v.$f) || null;
    if (v.$s !== undefined) return spots[v.$s] || null;
    if (v.$n !== undefined) return v.$n === 'inf' ? Infinity : -Infinity;
    if (v.$r !== undefined) {
      const e = reg.get(v.$r);
      if (e) return e.obj;
      const obj = {};
      reg.set(v.$r, { obj, seen: now });
      return obj;
    }
    const id = v.$o;
    let e = id !== undefined ? reg.get(id) : null;
    if (e && keep && e.obj[HOST_KEYS]) { e.seen = now; return e.obj; }
    if (!e) { e = { obj: {}, seen: now }; if (id !== undefined) reg.set(id, e); }
    e.seen = now;
    const obj = e.obj;
    // 前に親から届いた項目のうち、今回無い物は消す（子の側で見た目の部品が足した覚えは残す）
    const keys = new Set();
    for (const k in v) { if (k === '$o') continue; keys.add(k); obj[k] = dec(v[k], keep); }
    const old = obj[HOST_KEYS];
    if (old) for (const k of old) if (!keys.has(k)) delete obj[k];
    Object.defineProperty(obj, HOST_KEYS, { value: keys, configurable: true, enumerable: false, writable: true });
    return obj;
  }
  return {
    /** keep：もう持っている物（同じ番号）は書き換えずにそのまま使う（出来事の中身に使う） */
    decode(v, keep = false) { return dec(v, keep); },
    /** 時刻を進め、しばらく届いていない物を忘れる（覚えが増え続けないように） */
    tick(t) {
      now = t;
      if (reg.size < 2000) return;
      for (const [id, e] of reg) if (now - e.seen > 30) reg.delete(id);
    },
    get size() { return reg.size; },
  };
}

/**
 * 戦う人の記録の差分（前に送った物から変わった項目だけ）。full：全部送る。skip：送らない項目の名前
 * @returns {object|null} 変わった項目 { 名前: 送る形 }（無ければ null）
 */
export function fighterDelta(encoder, f, last, full = false, skip = null) {
  let out = null;
  const seen = new Set();
  for (const k in f) {
    if (k.charCodeAt(0) === 95 || skip?.has(k)) continue;
    const e = encoder.encode(f[k]);
    const s = e === undefined ? '~' : JSON.stringify(e);
    seen.add(k);
    if (!full && last.get(k) === s) continue;
    last.set(k, s);
    (out ||= {})[k] = e === undefined ? { $u: 1 } : e;
  }
  // 無くなった項目
  for (const k of last.keys()) if (!seen.has(k)) { last.delete(k); (out ||= {})[k] = { $u: 1 }; }
  return out;
}
