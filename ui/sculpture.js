// Du volume au maillage : une forme décrite par sa distance signée devient des triangles lisses (« surface nets »).

/** Math.hypot est dix fois plus lent, et la distance est calculée des centaines de milliers de fois */
const long2 = (a, b) => Math.sqrt(a * a + b * b);
export const long3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);

export const adoucir = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const creuser = (a, b, k) => -adoucir(-a, b, k);
/** Boîte aux angles arrondis ; `d` : demi-tailles, arrondi compris */
export const boite = (x, y, z, [a, b, c], r) => { const u = Math.abs(x) - a + r, v = Math.abs(y) - b + r, w = Math.abs(z) - c + r; return long3(Math.max(u, 0), Math.max(v, 0), Math.max(w, 0)) + Math.min(Math.max(u, v, w), 0) - r; };
/** Cylindre debout (axe z) aux bords arrondis */
export const cylindre = (x, y, z, rayon, h, r) => { const u = long2(x, y) - rayon + r, v = Math.abs(z) - h + r; return long2(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - r; };
/** Boudin de A à B dont le rayon passe de ra à rb */
export function boudin(x, y, z, A, B, ra, rb) {
  const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], q = [x - A[0], y - A[1], z - A[2]];
  const t = Math.max(0, Math.min(1, (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
  return long3(q[0] - d[0] * t, q[1] - d[1] * t, q[2] - d[2] * t) - ra - (rb - ra) * t;
}

const COINS = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const ARETES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/** Triangles de la surface `f(x, y, z) = 0` dans la boîte [min, max], pas `h` : position puis normale, 6 nombres par sommet */
export function sculpter(f, min, max, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / h) + 1), [X, Y, Z] = n, V = new Float32Array(X * Y * Z), id = (i, j, k) => i + X * (j + Y * k);
  for (let k = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) V[id(i, j, k)] = f(min[0] + i * h, min[1] + j * h, min[2] + k * h);
  const sommets = new Map(), o = [];
  function sommet(i, j, k) {
    const cle = id(i, j, k);
    let s = sommets.get(cle);
    if (s) return s;
    const v = COINS.map(([a, b, c]) => V[id(i + a, j + b, k + c)]), m = [0, 0, 0];
    let c = 0;
    for (const [a, b] of ARETES) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]);
      for (let q = 0; q < 3; q++) m[q] += COINS[a][q] + (COINS[b][q] - COINS[a][q]) * t;
      c++;
    }
    const p = [i, j, k].map((x, q) => min[q] + (x + m[q] / c) * h), e = h * 0.5;
    const g = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)], l = Math.hypot(...g) || 1;
    s = [...p, g[0] / l, g[1] / l, g[2] / l];
    sommets.set(cle, s);
    return s;
  }
  // Une face par arête de la grille traversée par la surface, entre les quatre cubes qui la touchent
  const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const a = V[id(i, j, k)] < 0;
    AXES.forEach((d, q) => {
      if (a === V[id(i + d[0], j + d[1], k + d[2])] < 0) return;
      const u = AXES[(q + 1) % 3], w = AXES[(q + 2) % 3], c = (x, y) => sommet(i - u[0] * x - w[0] * y, j - u[1] * x - w[1] * y, k - u[2] * x - w[2] * y);
      const [A, B, C, D] = [c(0, 0), c(1, 0), c(1, 1), c(0, 1)];
      for (const s of a ? [A, B, C, A, C, D] : [A, C, B, A, D, C]) for (const x of s) o.push(x);
    });
  }
  return new Float32Array(o);
}
