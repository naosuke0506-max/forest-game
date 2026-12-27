// 霧と煙の「地面の高さの絵」（2026-12-26。利用者の指示「霧の高さは下半身に浸かるぐらい」「冷気のような煙」）
//   霧（world/height-fog.js）は地面から 1 m ほどの所に溜まるので、画素ごとに「その所の地面の高さ」が要る。
//   森の一辺 480 m を 1.25 m ごとの絵（384 × 384）に焼き、shader と JS（bot の目・煙の流れ）が同じ値を引く。
//   ・r・g：地面の高さ（16 bit。-20〜130 m。r が上の桁、g が下の桁。線形に混ぜても、そのまま高さが線形に混ざる）。
//     川・湖の上は水面の高さ（霧が水の上に乗る）
//   ・b：霧が入れるか（0〜1）。家・教会・兵舎などの床の上は 0（家の中に霧が入らない）
//   ・a：水の上か（0〜1。水の上は霧が出やすい）
//   重さ：絵 1 枚（384 × 384 × 4 = 576 KB）と、JS の高さの並び（576 KB）
import * as pc from 'playcanvas';

export const FOG_GROUND = { N: 384, half: 240, min: -20, range: 150 };

/**
 * @param {pc.GraphicsDevice} device
 * @param {{ terrain: object, floors?: object }} ctx
 */
export function createFogGround(device, { terrain, floors = null }) {
  const { N, half, min, range } = FOG_GROUND, cell = (2 * half) / N;
  const hgt = new Float32Array(N * N), open = new Uint8Array(N * N).fill(255), wet = new Uint8Array(N * N);
  const cx = (i) => -half + (i + 0.5) * cell;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = cx(i), z = cx(j);
    let h = terrain.heightAt(x, z);
    if (!Number.isFinite(h)) h = 200;
    const w = terrain.riverAt ? terrain.riverAt(x, z) : null;
    if (w && w.surface > h) { h = w.surface; wet[j * N + i] = 255; }
    hgt[j * N + i] = h;
  }
  // 床（家・教会・兵舎・橋など。地面から 2.2 m までの所にある床）の上は、霧が入れない。壁の分、1 つ外まで広げる
  if (floors?.list) {
    const shut = new Uint8Array(N * N);
    for (const s of floors.list) {
      if (s.under) continue;
      const R = Math.hypot(s.hw, s.hd);
      const i0 = Math.max(0, Math.floor((s.cx - R + half) / cell)), i1 = Math.min(N - 1, Math.ceil((s.cx + R + half) / cell));
      const j0 = Math.max(0, Math.floor((s.cz - R + half) / cell)), j1 = Math.min(N - 1, Math.ceil((s.cz + R + half) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = cx(i), z = cx(j), dx = x - s.cx, dz = z - s.cz;
        const lx = dx * s.r[0] + dz * s.r[1], lz = dx * s.f[0] + dz * s.f[1];
        if (Math.abs(lx) > s.hw || Math.abs(lz) > s.hd) continue;
        const y = s.at ? s.at(x, z) : s.y !== undefined ? s.y : s.y0 + (s.y1 - s.y0) * ((lz + s.hd) / (2 * s.hd));
        if (y == null) continue;
        const g = hgt[j * N + i];
        if (y > g - 0.6 && y < g + 2.2) shut[j * N + i] = 1;
      }
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let any = 0;
      for (let b = -1; b <= 1 && !any; b++) for (let a = -1; a <= 1; a++) {
        const ii = i + a, jj = j + b;
        if (ii >= 0 && jj >= 0 && ii < N && jj < N && shut[jj * N + ii]) { any = 1; break; }
      }
      if (any) open[j * N + i] = 0;
    }
  }
  // 水の上か：岸のあたりは少しぼかす（霧が岸で急に変わらないように）
  const wetB = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let s = 0, n = 0;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
      const ii = i + a, jj = j + b;
      if (ii >= 0 && jj >= 0 && ii < N && jj < N) { s += wet[jj * N + ii]; n++; }
    }
    wetB[j * N + i] = Math.round(s / n);
  }
  const px = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    const q = Math.round(Math.min(1, Math.max(0, (hgt[k] - min) / range)) * 65535);
    px[k * 4] = q >> 8; px[k * 4 + 1] = q & 255; px[k * 4 + 2] = open[k]; px[k * 4 + 3] = wetB[k];
    hgt[k] = (q / 65535) * range + min;   // JS の値も、絵と同じ細かさにそろえる
  }
  const tex = new pc.Texture(device, {
    name: 'fog-ground', width: N, height: N, format: pc.PIXELFORMAT_RGBA8, mipmaps: false,
    minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
  });
  tex.lock().set(px);
  tex.unlock();

  // shader の texture2D と同じく、升の真ん中の値を線形に混ぜる（端は端の値）
  function lerp(arr, x, z, scale = 1) {
    const fx = Math.min(N - 1, Math.max(0, (x + half) / cell - 0.5)), fz = Math.min(N - 1, Math.max(0, (z + half) / cell - 0.5));
    const i = Math.min(N - 2, Math.floor(fx)), j = Math.min(N - 2, Math.floor(fz)), u = fx - i, v = fz - j, k = j * N + i;
    return ((arr[k] * (1 - u) + arr[k + 1] * u) * (1 - v) + (arr[k + N] * (1 - u) + arr[k + N + 1] * u) * v) * scale;
  }
  return {
    tex, N, half, cell, min, range,
    /** 地面（水の上は水面）の高さ（m） */
    heightAt: (x, z) => lerp(hgt, x, z),
    /** 霧が入れるか（0〜1。家の中は 0） */
    openAt: (x, z) => lerp(open, x, z, 1 / 255),
    /** 水の上か（0〜1） */
    wetAt: (x, z) => lerp(wetB, x, z, 1 / 255),
  };
}
