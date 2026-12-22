// Petites matrices et vecteurs pour les vues WebGL de l'app (colonnes d'abord, comme WebGL).

export const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let l = 0; l < 4; l++) o[c * 4 + l] = a[l] * b[c * 4] + a[4 + l] * b[c * 4 + 1] + a[8 + l] * b[c * 4 + 2] + a[12 + l] * b[c * 4 + 3];
  return o;
};
export const perspective = (fov, aspect, pres, loin) => {
  const f = 1 / Math.tan(fov / 2), d = 1 / (pres - loin);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (loin + pres) * d, -1, 0, 0, 2 * loin * pres * d, 0]);
};
export const norme = (v) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };
export const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const point = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const regarder = (oeil, cible) => {
  const z = norme([oeil[0] - cible[0], oeil[1] - cible[1], oeil[2] - cible[2]]);
  const x = norme(croix([0, 0, 1], z)), y = croix(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -point(x, oeil), -point(y, oeil), -point(z, oeil), 1]);
};

