// Petites matrices et vecteurs pour les vues WebGL de l'app (colonnes d'abord, comme WebGL).

/**
 * Programme WebGL préparé en arrière-plan par la carte graphique : l'interface n'attend pas.
 * `attributs` : noms dans l'ordre de leurs emplacements. `pret()` → vrai une fois utilisable ; lève une erreur s'il est refusé.
 */
export function programmeGl(gl, sommets, pixels, attributs) {
  const p = gl.createProgram(), arriere = gl.getExtension('KHR_parallel_shader_compile'), o = { p, u: null };
  const morceaux = [[gl.VERTEX_SHADER, sommets], [gl.FRAGMENT_SHADER, pixels]].map(([type, source]) => {
    const x = gl.createShader(type);
    gl.shaderSource(x, source);
    gl.compileShader(x);
    gl.attachShader(p, x);
    return x;
  });
  attributs.forEach((nom, i) => gl.bindAttribLocation(p, i, nom));
  gl.linkProgram(p);
  o.pret = () => {
    if (o.u) return true;
    if (arriere && !gl.isContextLost() && !gl.getProgramParameter(p, arriere.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || morceaux.map((x) => gl.getShaderInfoLog(x)).join(' ') || '3D indisponible');
    o.u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; o.u[n] = gl.getUniformLocation(p, n); }
    return true;
  };
  return o;
}

/** Cube de côté 1 centré : 36 sommets, position puis direction de la face. `pied` : posé sur le sol au lieu d'être centré */
export function cube(pied = 0) {
  const o = [];
  for (let f = 0; f < 6; f++) {
    const s = f % 2 ? 1 : -1, x = f >> 1, u = (x + 1) % 3, v = (x + 2) % 3, n = [0, 0, 0];
    n[x] = s;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const q = [0, 0, 0]; q[x] = s / 2; q[u] = a / 2; q[v] = b / 2; q[2] += pied; o.push(...q, ...n); }
  }
  return new Float32Array(o);
}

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

