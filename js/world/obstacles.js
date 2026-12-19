// 当たり判定：木の幹や岩を「円」として持ち、格子で引けるようにする
// （物理エンジンは使わない。円の押し出しだけなら軽く、iPad でも負担が小さい）

const CELL = 8; // m

// 地上の物（高さの範囲を書かずに足した木・岩・家の壁など）は、地面よりこれだけ下にいる人（地下の洞窟の中）には当てない（m）
// 2026-11-21：洞窟の中に「謎の当たり判定」（真上の地上の木の幹などが、見えない柱として残っていた）。利用者の指摘で直した
const UNDER = 2.5;

/**
 * @param {(x: number, z: number) => number} [groundAt] 地面の高さ（地下にいる人に地上の物を当てないために使う）
 */
export function createObstacles(groundAt = null) {
  const grid = new Map();
  const all = [];
  const fields = [];   // 円では書けない壁（洞窟の壁）：{ resolve(p, radius) }。円の後に呼ぶ
  const key = (gx, gz) => gx * 73856093 ^ gz * 19349663;

  /**
   * @param {boolean} solid ぶつかる物か。false は「置き場所が重ならないように場所を取るだけ」（草・若木など）
   * @param {{y0?: number, y1?: number, air?: boolean}} range この高さ（足の高さ）の間にいる人だけがぶつかる（家の家具・二階の手すり・階段の横）。無ければ全部の高さ。
   *   air：空中の物（天渠の上の欄干・吊り橋の綱など。2026-12-19）。地面の場所を取らない（isFree は見ない。下に草や木を置ける）
   */
  function add(x, z, r, solid = true, { y0 = -Infinity, y1 = Infinity, air = false } = {}) {
    const o = { x, z, r, solid, y0, y1 };
    if (air) o.air = true;
    all.push(o);
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++) {
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) {
        const k = key(gx, gz);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(o);
      }
    }
    return o;   // o.off = true にすると、無い物として扱う（開け閉めする扉。world/doors.js）
  }

  /** 近くにある円の一覧 */
  function near(x, z) {
    return grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [];
  }

  /** 位置 p（{x, z}、あれば足の高さ y）を、半径 radius の円として障害物から押し出す */
  function resolve(p, radius) {
    for (const o of near(p.x, p.z)) {
      if (!o.solid || o.off) continue;
      if (p.y !== undefined && (p.y < o.y0 || p.y > o.y1)) continue;   // 別の階の物にはぶつからない
      // 地上の物（高さの範囲なし）は、地下（洞窟の中）にいる人には当てない。物の足もとの高さは初めて要るときに測って覚えておく
      if (p.y !== undefined && groundAt && o.y0 === -Infinity && o.y1 === Infinity) {
        if (o.gy === undefined) o.gy = groundAt(o.x, o.z);
        if (p.y < o.gy - UNDER) continue;
      }
      const dx = p.x - o.x, dz = p.z - o.z;
      const min = o.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-8) {
        const d = Math.sqrt(d2);
        p.x = o.x + (dx / d) * min;
        p.z = o.z + (dz / d) * min;
      }
    }
    for (const f of fields) f.resolve(p, radius);
  }

  /**
   * その場所に、ほかの物と重ならずに置けるか
   * @param {boolean} solidOnly ぶつかる物（木の幹・岩など）だけを見るか（草などの場所取りは無視する）
   *   空中の物（air）は見ない（地面の場所を取らない）
   */
  function isFree(x, z, r, solidOnly = false) {
    for (let gx = Math.floor((x - r) / CELL) - 1; gx <= Math.floor((x + r) / CELL) + 1; gx++) {
      for (let gz = Math.floor((z - r) / CELL) - 1; gz <= Math.floor((z + r) / CELL) + 1; gz++) {
        for (const o of grid.get(key(gx, gz)) || []) {
          if (o.off || o.air || (solidOnly && !o.solid)) continue;
          if (Math.hypot(x - o.x, z - o.z) < o.r + r) return false;
        }
      }
    }
    return true;
  }

  /**
   * 矢・魔法の弾（高さ y）が、ここで物に当たるか（2026-12-19。天渠の上の欄干が、下を飛ぶ矢を止めていたので分けた）。
   *   高さの範囲を持つ物（家具・二階の手すり・天渠の柱と欄干・塔の戸口のまわり）は、その範囲（足の高さの 0.5 m 下から 2.5 m 上）を飛ぶ弾だけ止める。
   *   範囲の無い物（木の幹・岩・壁）は、前と同じく、その足もとの地面の 2.5 m 下から 8 m 上まで（地下の洞窟の中を飛ぶ弾は止めない）
   */
  function blocksShot(x, z, r, y) {
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++) {
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) {
        for (const o of grid.get(key(gx, gz)) || []) {
          if (o.off || !o.solid || Math.hypot(x - o.x, z - o.z) >= o.r + r) continue;
          if (o.y0 === -Infinity && o.y1 === Infinity) {
            if (o.gy === undefined) o.gy = groundAt ? groundAt(o.x, o.z) : 0;
            if (y < o.gy + 8 && y > o.gy - 2.5) return true;
          } else if (y >= o.y0 - 0.5 && y <= o.y1 + 2.5) return true;
        }
      }
    }
    return false;
  }

  /** 円では書けない壁を足す（洞窟の壁。world/cave-plan.js）：{ resolve(p, radius) } */
  function addField(f) { fields.push(f); }

  /** 点 (x, z) の近く（r m 以内）の円の一覧（嵐の大矢が家の壁に穴を開けるとき、壁の円を外す。world/arrow-holes.js） */
  function circlesNear(x, z, r) {
    const out = new Set();
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++) {
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) {
        for (const o of grid.get(key(gx, gz)) || []) if (Math.hypot(o.x - x, o.z - z) <= r + o.r) out.add(o);
      }
    }
    return [...out];
  }
  return { add, addField, resolve, isFree, blocksShot, all, circlesNear };
}
