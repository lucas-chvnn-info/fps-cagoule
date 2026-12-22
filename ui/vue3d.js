// La manche en 3D : maquette de la map (cartes/*.json), joueurs, gadgets, tirs et morts, en WebGL sans bibliothèque.
// Ne dessine que quand quelque chose bouge ; tout est libéré à la fermeture.

import { creerCarte } from './carte3d.js';

const escV = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const slug = (m) => (m || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* ---------- Matrices (colonnes d'abord, comme WebGL) ---------- */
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

/* ---------- Maquette ---------- */
/** Plages (nombre de 0, nombre de 1, ...) en varints → une case par octet */
export function decoder(texte, taille) {
  const o = atob(texte), m = new Uint8Array(taille);
  let i = 0, p = 0, plein = 0;
  while (i < o.length) {
    let n = 0, d = 0, c;
    do { c = o.charCodeAt(i++); n += (c & 127) * 2 ** d; d += 7; } while (c & 128);
    if (plein) m.fill(1, p, p + n);
    p += n;
    plein ^= 1;
  }
  return m;
}

/** Flou léger : donne des bords nets et lisses une fois seuillé à 0,5 (sol et murs suivent le même contour) */
function adoucir(m, l, h) {
  const a = new Float32Array(l * h), b = new Float32Array(l * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) { const i = y * l + x; a[i] = (2 * m[i] + (x ? m[i - 1] : 0) + (x < l - 1 ? m[i + 1] : 0)) / 4; }
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) { const i = y * l + x; b[i] = (2 * a[i] + (y ? a[i - l] : 0) + (y < h - 1 ? a[i + l] : 0)) / 4; }
  return b;
}

/** Contour à 0,5 (marching squares) : segments [x1, y1, x2, y2] en cases */
function contour(f, l, h) {
  const s = [];
  const e = (a, b) => (0.5 - a) / (b - a);
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < l - 1; x++) {
      const a = f[y * l + x], b = f[y * l + x + 1], c = f[(y + 1) * l + x + 1], d = f[(y + 1) * l + x];
      const k = (a > 0.5) | ((b > 0.5) << 1) | ((c > 0.5) << 2) | ((d > 0.5) << 3);
      if (!k || k === 15) continue;
      const B = () => [x + e(a, b), y], D = () => [x + 1, y + e(b, c)], H = () => [x + e(d, c), y + 1], G = () => [x, y + e(a, d)];
      const t = { 1: [G, B], 2: [B, D], 3: [G, D], 4: [D, H], 5: [G, B, D, H], 6: [B, H], 7: [G, H], 8: [H, G], 9: [H, B], 10: [B, D, H, G], 11: [H, D], 12: [D, G], 13: [D, B], 14: [B, G] }[k];
      for (let i = 0; i < t.length; i += 2) s.push(...t[i](), ...t[i + 1]());
    }
  return s;
}

/** Map sans maquette : une ébauche tirée des trajets de la manche */
export function planDepuis(vue) {
  const pas = 2.5, pts = [];
  for (const j of vue.joueurs) for (let i = 5; i < j.p.length; i += 5) {
    const [t0, x0, y0, z0] = j.p.slice(i - 5, i), [t, x, y, z] = j.p.slice(i, i + 4);
    const d = Math.hypot(x - x0, y - y0);
    if (t - t0 > 16 || d > 30 || (!x && !y)) continue;
    for (let k = 0; k <= d; k += 1) pts.push([x0 + ((x - x0) * k) / (d || 1), y0 + ((y - y0) * k) / (d || 1), z0 + ((z - z0) * k) / (d || 1)]);
  }
  if (!pts.length) return null;
  // Niveaux : altitudes les plus fréquentes, espacées d'au moins 2 m
  const histo = new Map();
  for (const p of pts) { const k = Math.round(p[2] / 5) * 5; histo.set(k, (histo.get(k) || 0) + 1); }
  const niveaux = [];
  for (const [k, n] of [...histo].sort((a, b) => b[1] - a[1])) if (n > pts.length * 0.03 && niveaux.every((z) => Math.abs(z - k) >= 20)) niveaux.push(k);
  const min = (i) => pts.reduce((m, p) => Math.min(m, p[i]), 1e9), max = (i) => pts.reduce((m, p) => Math.max(m, p[i]), -1e9);
  const x0 = Math.floor(min(0) / pas) - 4, y0 = Math.floor(min(1) / pas) - 4, l = Math.ceil(max(0) / pas) - x0 + 5, h = Math.ceil(max(1) / pas) - y0 + 5;
  const couches = niveaux.sort((a, b) => a - b).map((z) => ({ z, type: 'sol', m: new Uint8Array(l * h) }));
  for (const p of pts) {
    const c = couches.reduce((m, k) => (Math.abs(k.z - p[2]) < Math.abs(m.z - p[2]) ? k : m), couches[0]);
    const x = Math.floor(p[0] / pas) - x0, y = Math.floor(p[1] / pas) - y0;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (a * a + b * b < 6) c.m[(y + b) * l + x + a] = 1;
  }
  return { pas, x0, y0, l, h, couches, ebauche: true };
}

const plans = new Map();
export async function chargerPlan(map, vue) {
  const nom = slug(map);
  if (nom && !plans.has(nom)) {
    const r = await fetch(`cartes/${nom}.json`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r?.couches) r.couches.forEach((c) => (c.m = decoder(c.d, r.l * r.h)));
    plans.set(nom, r);
  }
  return plans.get(nom) || (vue ? planDepuis(vue) : null);
}

/* ---------- Trajets ---------- */
/** Où est un joueur à `t` (dixièmes) : position lissée, regard, et depuis combien de temps on ne l'a plus vu */
export function etatJoueur(p, t) {
  const n = p.length / 5;
  if (!n || t < p[0]) return null;
  let a = 0, b = n - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (p[m * 5] <= t) a = m; else b = m - 1; }
  const i = a * 5, j = i + 5;
  if (j >= p.length) return { x: p[i + 1], y: p[i + 2], z: p[i + 3], r: p[i + 4], age: t - p[i] };
  const dt = p[j] - p[i], saut = Math.hypot(p[j + 1] - p[i + 1], p[j + 2] - p[i + 2]) > 12 + dt * 9;
  if (dt > 20 || saut) return { x: p[i + 1], y: p[i + 2], z: p[i + 3], r: p[i + 4], age: dt > 20 ? t - p[i] : 0 };
  const k = (t - p[i]) / dt, mix = (o) => p[i + o] + (p[j + o] - p[i + o]) * k;
  const r0 = p[i + 4], r1 = p[j + 4];
  return { x: mix(1), y: mix(2), z: mix(3), r: r0 < 0 ? r1 : r1 < 0 ? r0 : r0 + (((r1 - r0 + 540) % 360) - 180) * k, age: 0 };
}

/** Chrono affiché en jeu à `t` secondes : préparation, action, désamorceur */
export function chronoA(sauts, t) {
  let i = 0;
  while (i + 1 < sauts.length && sauts[i + 1][0] <= t) i++;
  if (!sauts.length) return { texte: '', phase: '' };
  const s = Math.max(0, Math.ceil(sauts[i][1] - (t - sauts[i][0])));
  return { texte: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, phase: i === 0 ? 'Préparation' : i === 1 ? 'Action' : 'Désamorceur posé' };
}

/* ---------- Formes ---------- */
// Pion : disque, corps qui s'affine, tête ronde. Sommets : x, y, z, nx, ny, nz (mètres)
function pion() {
  const profil = [[0, 0.42], [0.08, 0.42], [0.1, 0.3], [0.75, 0.2], [1.12, 0.27], [1.25, 0.12]];
  for (let i = 0; i <= 7; i++) { const a = -1.2 + (i / 7) * 2.77; profil.push([1.5 + 0.22 * Math.sin(a), Math.max(0, 0.22 * Math.cos(a))]); }
  const o = [], N = 20;
  for (let i = 0; i < profil.length - 1; i++) {
    const [z0, r0] = profil[i], [z1, r1] = profil[i + 1], nz = r0 - r1, nr = z1 - z0, n = Math.hypot(nz, nr) || 1;
    for (let k = 0; k < N; k++) {
      const s = (a, z, r) => [Math.cos(a) * r, Math.sin(a) * r, z, (Math.cos(a) * nr) / n, (Math.sin(a) * nr) / n, nz / n];
      const a = (k / N) * 2 * Math.PI, b = ((k + 1) / N) * 2 * Math.PI;
      o.push(...s(a, z0, r0), ...s(b, z0, r0), ...s(b, z1, r1), ...s(a, z0, r0), ...s(b, z1, r1), ...s(a, z1, r1));
    }
  }
  return new Float32Array(o);
}
function losange() {
  const o = [], h = 0.34, r = 0.24, c = [[r, 0], [0, r], [-r, 0], [0, -r]];
  for (let i = 0; i < 4; i++) for (const s of [1, -1]) {
    const a = [...c[i], 0], b = [...c[(i + 1) % 4], 0], n = norme([a[0] + b[0], a[1] + b[1], s * r]);
    o.push(...a, ...n, ...b, ...n, 0, 0, s * h, ...n);
  }
  return new Float32Array(o);
}

const VS_SOL = `#version 300 es
in vec2 p; uniform mat4 vp; uniform vec4 zone; uniform float z; out vec2 uv; out vec2 m;
void main(){ uv = p; m = zone.xy + p * zone.zw; gl_Position = vp * vec4(m, z, 1.); }`;
const FS_SOL = `#version 300 es
precision highp float; in vec2 uv; in vec2 m; uniform sampler2D t; uniform vec3 c; uniform vec3 bord; uniform float a; out vec4 o;
void main(){ float v = texture(t, uv).r, w = max(fwidth(v), .012), k = smoothstep(.5 - w, .5 + w, v); if (k < .01) discard;
 vec2 g = abs(fract(m / 2. - .5) - .5) / max(fwidth(m / 2.), vec2(1e-4)); float q = 1. - min(min(g.x, g.y), 1.);
 float l = 1. - smoothstep(.5, .5 + max(w * 2.5, .12), v);
 o = vec4(mix(c * (1. + q * .22), bord, l * .75), a * k); }`;
const VS_MUR = `#version 300 es
in vec4 p; uniform mat4 vp; uniform float z; uniform float h; out float k;
void main(){ k = p.z; gl_Position = vp * vec4(p.xy, z + p.z * h, 1.); }`;
const FS_MUR = `#version 300 es
precision highp float; in float k; uniform vec3 c; uniform float a; out vec4 o;
void main(){ o = vec4(c, a * (.75 - .68 * k + .5 * smoothstep(.95, 1., k))); }`;
const VS_OBJ = `#version 300 es
in vec3 p; in vec3 n; uniform mat4 vp; uniform vec4 pos; uniform float t; out vec3 nn; out float hz;
void main(){ float c = cos(pos.w), s = sin(pos.w); mat2 r = mat2(c, s, -s, c); nn = vec3(r * n.xy, n.z); hz = p.z; gl_Position = vp * vec4(pos.xy + r * p.xy * t, pos.z + p.z * t, 1.); }`;
const FS_OBJ = `#version 300 es
precision highp float; in vec3 nn; in float hz; uniform vec4 c; out vec4 o;
void main(){ vec3 n = normalize(nn); float l = .55 + .45 * max(dot(n, normalize(vec3(.35, -.5, .8))), 0.); float r = pow(1. - abs(n.z), 3.) * .18; o = vec4(c.rgb * l + r, c.a); }`;
const VS_LIBRE = `#version 300 es
in vec3 p; in vec4 c; uniform mat4 vp; out vec4 k; void main(){ k = c; gl_Position = vp * vec4(p, 1.); }`;
const FS_LIBRE = `#version 300 es
precision mediump float; in vec4 k; out vec4 o; void main(){ o = k; }`;

const COULEURS = { moi: [1, 1, 1], allie: [0.36, 0.6, 1], ennemi: [1, 0.36, 0.42] };
const adoucie = (t) => t * t * (3 - 2 * t);

/**
 * Ouvre la vue 3D dans `boite`. options : { vue, plan, icone(op), surTemps(t), debutA }
 * `cadre` : points [x, y, z] (décimètres) à montrer au départ ; `peindre(outils)` : dessin en plus, à chaque image ;
 * `molette` faux : zoom à la molette seulement après un clic dans la scène (la page garde son défilement).
 * Renvoie { aller(t), lire(bool), detruire(), ... } ; t en secondes de jeu écoulées.
 */
export function creerVue3d(boite, { vue, plan, icone, surTemps, surLecture, debutA = 0, cadre = null, peindre = null, molette = true, principal = null }) {
  boite.innerHTML = '<canvas class="v3-canvas"></canvas><div class="v3-etiquettes" aria-hidden="true"></div>';
  const toile = boite.querySelector('canvas'), etiquettes = boite.querySelector('.v3-etiquettes');
  const gl = toile.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('La 3D n\'est pas disponible sur ce PC.');
  const programme = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const x = gl.createShader(t);
      gl.shaderSource(x, s);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
      gl.attachShader(p, x);
    }
    gl.linkProgram(p);
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u, a: (n) => gl.getAttribLocation(p, n) };
  };
  const pSol = programme(VS_SOL, FS_SOL), pMur = programme(VS_MUR, FS_MUR), pObj = programme(VS_OBJ, FS_OBJ), pLibre = programme(VS_LIBRE, FS_LIBRE);
  const tableau = (donnees, champs) => {
    const v = gl.createVertexArray(), b = gl.createBuffer();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    if (donnees) gl.bufferData(gl.ARRAY_BUFFER, donnees, gl.STATIC_DRAW);
    const pas = champs.reduce((s, c) => s + c[1], 0) * 4;
    let o = 0;
    for (const [loc, n] of champs) { if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, pas, o); } o += n * 4; }
    return { v, b, n: donnees ? (donnees.length * 4) / pas : 0 };
  };
  const carre = tableau(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), [[pSol.a('p'), 2]]);
  const gPion = tableau(pion(), [[pObj.a('p'), 3], [pObj.a('n'), 3]]);
  const gLosange = tableau(losange(), [[pObj.a('p'), 3], [pObj.a('n'), 3]]);
  const libre = tableau(null, [[pLibre.a('p'), 3], [pLibre.a('c'), 4]]);

  // Couches de la map : une texture par sol, des murs translucides le long des contours
  const vraie = plan?.v === 3 ? creerCarte(gl, plan, { programme, tableau, decoder, redessiner: () => dessiner() }) : null;
  const pas = plan?.pas ? plan.pas / 10 : 0.25;
  const zone = plan?.couches ? [plan.x0 * pas, plan.y0 * pas, plan.l * pas, plan.h * pas] : [0, 0, 1, 1];
  const couches = (plan?.couches || []).map((c) => {
    const f = adoucir(c.m, plan.l, plan.h), t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, plan.l, plan.h, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from(f, (x) => Math.round(x * 255)));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    let murs = null;
    if (c.type === 'sol') {
      const s = contour(f, plan.l, plan.h), o = new Float32Array((s.length / 4) * 24), X = (x) => zone[0] + (x + 0.5) * pas, Y = (y) => zone[1] + (y + 0.5) * pas;
      for (let i = 0, k = 0; i < s.length; i += 4) for (const [q, h] of [[0, 0], [2, 0], [2, 1], [0, 0], [2, 1], [0, 1]]) { o[k++] = X(s[i + q]); o[k++] = Y(s[i + q + 1]); o[k++] = h; o[k++] = 0; }
      murs = tableau(o, [[pMur.a('p'), 4]]);
    }
    return { z: c.z / 10, type: c.type, t, murs };
  });
  // Étages : niveaux de sol regroupés (moins de 2,2 m d'écart = même étage)
  const surface = new Map();
  (plan?.couches || []).forEach((c) => c.type === 'sol' && surface.set(c.z / 10, c.m.reduce((s, x) => s + x, 0)));
  const etages = [];
  for (const [z, n] of [...surface].sort((a, b) => b[1] - a[1])) if (n > 1200 && etages.every((e) => Math.abs(e - z) >= 2.2)) etages.push(z);
  if (vraie) etages.push(...vraie.niveaux);
  etages.sort((a, b) => a - b);
  const etageDe = (z) => etages.reduce((m, e, i) => (z >= e - 1.2 ? i : m), 0);

  const camp = (pseudo) => { const m = vue.joueurs.find((j) => j.pseudo === vue.moi), j = vue.joueurs.find((x) => x.pseudo === pseudo); return !j ? 'ennemi' : j === m ? 'moi' : m && j.equipe === m.equipe ? 'allie' : 'ennemi'; };
  const joueurs = vue.joueurs.map((j) => {
    const mort = vue.morts.find((m) => m.victime === j.pseudo), c = camp(j.pseudo), e = document.createElement('button');
    e.className = `v3-joueur ${c}`;
    e.tabIndex = -1;
    e.innerHTML = `${icone(j.operateur || '')}<span>${escV(c === 'moi' ? 'Toi' : j.pseudo)}</span>`;
    e.addEventListener('click', () => suivre(j.pseudo));
    etiquettes.append(e);
    return { ...j, camp: c, mort: mort?.t ?? Infinity, e };
  });
  const gadgets = vue.gadgets.filter((g) => g.fin[0] || g.fin[1]).map((g) => {
    const e = document.createElement('span'), c = camp(g.joueur);
    e.className = `v3-gadget ${c}`;
    e.textContent = g.nom;
    etiquettes.append(e);
    return { ...g, camp: c, e };
  });

  const e = {
    t: debutA, joue: false, vitesse: 1, dernier: 0, demande: 0, etage: -1, suivi: null, ecart: 0, ecartVoulu: 0, noms: true,
    vus: null, auto: null, autre: 0, cible: [0, 0, 0], dist: 60, tour: -0.6, pente: 0.95, vCible: null, vDist: null, survol: null, detruit: false,
  };
  // Cadre de départ : l'endroit où se passe l'action (positions des 10 joueurs pendant la phase d'action)
  function recentrer(doux = true) {
    const xs = [], ys = [], zs = [], depuis = (vue.chrono[1]?.[0] ?? 0) * 10;
    for (const j of vue.joueurs) for (let i = 0; i < j.p.length; i += 5) if (j.p[i] >= depuis && (j.p[i + 1] || j.p[i + 2])) { xs.push(j.p[i + 1]); ys.push(j.p[i + 2]); zs.push(j.p[i + 3]); }
    for (const c of cadre || []) { xs.push(c[0]); ys.push(c[1]); zs.push(c[2]); }
    if (!xs.length) return;
    const q = (l, k) => l.sort((a, b) => a - b)[Math.floor((l.length - 1) * k)] / 10;
    const [xa, xb, ya, yb] = [q(xs, 0.06), q(xs, 0.94), q(ys, 0.06), q(ys, 0.94)];
    e.vCible = [(xa + xb) / 2, (ya + yb) / 2, q(zs, 0.5)];
    e.vDist = Math.min(120, Math.max(26, Math.max(xb - xa, yb - ya) * 1.25));
    if (!doux) { e.cible = [...e.vCible]; e.dist = e.vDist; e.vCible = e.vDist = null; }
    e.suivi = null;
    dessiner();
  }
  function suivre(pseudo) {
    e.suivi = e.suivi === pseudo ? null : pseudo;
    if (e.suivi) e.vDist = Math.min(e.dist, 24);
    boite.dispatchEvent(new CustomEvent('suivi', { detail: e.suivi }));
    dessiner();
  }

  /* ---------- Souris : tourner, déplacer (clic droit ou Maj), zoomer ---------- */
  const doigts = new Map();
  let ecartDoigts = 0;
  toile.addEventListener('contextmenu', (x) => x.preventDefault());
  toile.addEventListener('pointerdown', (x) => { toile.setPointerCapture(x.pointerId); doigts.set(x.pointerId, [x.clientX, x.clientY]); ecartDoigts = 0; });
  const lever = (x) => { doigts.delete(x.pointerId); ecartDoigts = 0; };
  toile.addEventListener('pointerup', lever);
  toile.addEventListener('pointercancel', lever);
  toile.addEventListener('pointermove', (x) => {
    const avant = doigts.get(x.pointerId);
    if (!avant) return survoler(x);
    const dx = x.clientX - avant[0], dy = x.clientY - avant[1];
    doigts.set(x.pointerId, [x.clientX, x.clientY]);
    if (doigts.size === 2) {
      const [a, b] = [...doigts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (ecartDoigts) e.dist = Math.min(160, Math.max(6, (e.dist * ecartDoigts) / d));
      ecartDoigts = d;
    } else if (x.buttons & 2 || x.shiftKey) {
      const k = e.dist / toile.clientHeight, c = Math.cos(e.tour), s = Math.sin(e.tour);
      e.cible[0] += (-dx * -s - dy * -c * -1) * k;
      e.cible[1] += (-dx * c - dy * -s * -1) * k;
      e.vCible = null;
      if (e.suivi) suivre(e.suivi);
    } else {
      e.tour -= dx * 0.006;
      e.pente = Math.min(1.55, Math.max(0.12, e.pente + dy * 0.006));
    }
    dessiner();
  });
  let molettePrise = molette;
  if (!molette) {
    toile.addEventListener('pointerdown', () => (molettePrise = true));
    boite.addEventListener('pointerleave', () => (molettePrise = false));
  }
  toile.addEventListener('wheel', (x) => { if (!molettePrise) return; x.preventDefault(); e.vDist = Math.min(160, Math.max(6, (e.vDist ?? e.dist) * Math.exp(x.deltaY * 0.0011))); dessiner(); }, { passive: false });
  function survoler(x) {
    const r = toile.getBoundingClientRect(), mx = x.clientX - r.left, my = x.clientY - r.top;
    let m = null, d = 18;
    for (const g of gadgets) if (g.ecran) { const k = Math.hypot(g.ecran[0] - mx, g.ecran[1] - my); if (k < d) { d = k; m = g; } }
    if (m !== e.survol) { e.survol = m; dessiner(); }
  }

  const taille = new ResizeObserver(() => dessiner());
  taille.observe(boite);
  function dessiner() { if (!e.demande && !e.detruit) e.demande = requestAnimationFrame(image); }

  // Un étage est écarté des autres d'autant plus que la vue « étages écartés » est ouverte
  const leve = (z) => z + (etages.length > 1 ? etageDe(z) * e.ecart * 9 : 0);

  function image(maintenant) {
    e.demande = 0;
    if (e.detruit || !toile.clientWidth) return;
    const dt = Math.min(0.1, (maintenant - (e.dernier || maintenant)) / 1000);
    e.dernier = maintenant;
    let encore = false;
    if (e.joue) {
      e.t = Math.min(vue.duree, e.t + dt * e.vitesse);
      if (e.t >= vue.duree) lire(false);
      surTemps?.(e.t);
      encore = e.joue;
    }
    // Mouvements doux de la caméra et des étages
    const doux = 1 - Math.exp(-dt * 7);
    if (Math.abs(e.ecartVoulu - e.ecart) > 0.002) { e.ecart += (e.ecartVoulu - e.ecart) * doux; encore = true; } else e.ecart = e.ecartVoulu;
    const etats = joueurs.map((j) => (e.t >= j.mort ? { ...etatJoueur(j.p, j.mort * 10), mort: true } : etatJoueur(j.p, e.t * 10)));
    if (e.suivi) { const s = etats[joueurs.findIndex((j) => j.pseudo === e.suivi)]; if (s && s.x != null) e.vCible = [s.x / 10, s.y / 10, leve(s.z / 10) + 0.8]; }
    if (e.vCible) { let r = 0; for (let i = 0; i < 3; i++) { const d = e.vCible[i] - e.cible[i]; e.cible[i] += d * doux; r += Math.abs(d); } if (r < 0.02) { if (!e.suivi) e.vCible = null; } else encore = true; }
    if (e.vDist != null) { e.dist += (e.vDist - e.dist) * doux; if (Math.abs(e.vDist - e.dist) < 0.05) e.vDist = null; else encore = true; }

    const px = Math.min(2, devicePixelRatio || 1), L = toile.clientWidth, H = toile.clientHeight;
    if (toile.width !== Math.round(L * px) || toile.height !== Math.round(H * px)) { toile.width = Math.round(L * px); toile.height = Math.round(H * px); }
    gl.viewport(0, 0, toile.width, toile.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const cp = Math.cos(e.pente), oeil = [e.cible[0] + Math.cos(e.tour) * cp * e.dist, e.cible[1] + Math.sin(e.tour) * cp * e.dist, e.cible[2] + Math.sin(e.pente) * e.dist];
    const vp = mul(perspective(0.75, L / H, 0.5, 600), regarder(oeil, e.cible));
    const ecran = (x, y, z) => { const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return w < 0.1 ? null : [((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w + 1) * 0.5 * L, (1 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w) * 0.5 * H, w]; };

    // Étage visé : choisi, ou celui du joueur suivi ; ceux du dessus s'effacent
    // Décor réel : les étages sont opaques, on montre donc d'office celui où ça se passe (toi, sinon le plus de vivants)
    let action = null;
    if (vraie && e.etage < 0 && !e.suivi && e.ecart < 0.05 && e.ecartVoulu === 0 && joueurs.length) {
      const la = (i) => etats[i] && etats[i].x != null && !etats[i].mort, moi = joueurs.findIndex((j) => j.camp === 'moi');
      if (moi >= 0 && la(moi)) action = etageDe(etats[moi].z / 10);
      else { const n = etages.map(() => 0); joueurs.forEach((_, i) => la(i) && n[etageDe(etats[i].z / 10)]++); action = n.indexOf(Math.max(...n)); }
      // Dans un escalier, on ne change d'étage qu'une fois arrivé
      if (e.auto == null || action === e.auto) { e.auto = action; e.autre = 0; } else { e.autre += dt; if (e.autre > 0.5 || !e.joue) { e.auto = action; e.autre = 0; } }
      action = e.auto;
    }
    const vise = e.etage >= 0 ? e.etage : action != null ? action : e.suivi && e.ecart < 0.05 ? etageDe((etats[joueurs.findIndex((j) => j.pseudo === e.suivi)]?.z ?? 0) / 10) : etages.length;
    const voir = (z) => { const k = etageDe(z); return k > vise ? 0.07 : k < vise && vise < etages.length ? 0.55 : 1; };

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    if (vraie) {
      // Le sous-sol ne se montre que si on le regarde (ou étages écartés) : sinon il percerait le terrain
      const coupe = vise === etages.length && principal != null && e.ecartVoulu === 0 ? etageDe(principal) : vise;
      const buts = etages.map((_, k) => (k > coupe || (k < vraie.rdc && coupe >= vraie.rdc && e.ecartVoulu === 0) ? 0 : 1));
      if (!e.vus) e.vus = buts;
      e.vus = e.vus.map((v, k) => { const q = v + (buts[k] - v) * doux; if (Math.abs(buts[k] - q) < 0.01) return buts[k]; encore = true; return q; });
      vraie.dessiner(vp, leve, e.vus);
    }
    // Sols puis murs, du bas vers le haut
    for (const c of couches) {
      const z = leve(c.z), v = voir(c.z), n = etages.length > 1 ? etageDe(c.z) / (etages.length - 1) : 0.5, rare = c.type === 'rare';
      gl.depthMask(v > 0.5);
      gl.useProgram(pSol.p);
      gl.uniformMatrix4fv(pSol.u.vp, false, vp);
      gl.uniform4fv(pSol.u.zone, zone);
      gl.uniform1f(pSol.u.z, z - (rare ? 0.02 : 0));
      gl.uniform3f(pSol.u.c, 0.1 + n * 0.085, 0.12 + n * 0.105, 0.17 + n * 0.155);
      if (c.type === 'marche') gl.uniform3f(pSol.u.bord, 0.55, 0.62, 0.8); else gl.uniform3f(pSol.u.bord, 0.24, 0.42, 0.85);
      gl.uniform1f(pSol.u.a, v * (rare ? 0.4 : 0.9));
      gl.bindTexture(gl.TEXTURE_2D, c.t);
      gl.bindVertexArray(carre.v);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (c.murs) {
        gl.depthMask(false);
        gl.useProgram(pMur.p);
        gl.uniformMatrix4fv(pMur.u.vp, false, vp);
        gl.uniform1f(pMur.u.z, z);
        gl.uniform1f(pMur.u.h, 1.1);
        gl.uniform3f(pMur.u.c, 0.34, 0.54, 1);
        gl.uniform1f(pMur.u.a, v * 0.34);
        gl.bindVertexArray(c.murs.v);
        gl.drawArrays(gl.TRIANGLES, 0, c.murs.n);
      }
    }

    // Traînées, champs de vision, tirs, croix des morts : triangles calculés à chaque image
    const tri = [];
    const quad = (a, b, c, d, k, ka = k) => { for (const [p, q] of [[a, k], [b, ka], [c, ka], [a, k], [c, ka], [d, k]]) tri.push(...p, ...q); };
    const ruban = (a, b, l, k, ka) => { const u = norme([b[1] - a[1], a[0] - b[0], 0]).map((x) => x * l); quad([a[0] - u[0], a[1] - u[1], a[2]], [b[0] - u[0], b[1] - u[1], b[2]], [b[0] + u[0], b[1] + u[1], b[2]], [a[0] + u[0], a[1] + u[1], a[2]], k, ka); };
    joueurs.forEach((j, i) => {
      const s = etats[i], c = COULEURS[j.camp];
      if (!s || s.x == null) return;
      const v = voir(s.z / 10);
      if (!s.mort) {
        // Traînée des 6 dernières secondes
        let avant = null;
        for (let k = 0; k <= 24; k++) {
          const q = etatJoueur(j.p, e.t * 10 - 60 + k * 2.5);
          const pt = q && !q.age ? [q.x / 10, q.y / 10, leve(q.z / 10) + 0.06] : null;
          if (pt && avant && Math.hypot(pt[0] - avant[0], pt[1] - avant[1]) < 4) ruban(avant, pt, 0.07, [...c, (k / 24) * 0.5 * v], [...c, ((k + 1) / 24) * 0.5 * v]);
          avant = pt;
        }
        if (s.r >= 0 && !s.age) {
          const z = leve(s.z / 10) + 0.05, o = [s.x / 10, s.y / 10, z], R = 5.5;
          for (let k = 0; k < 8; k++) {
            const a = ((s.r - 32 + k * 8) * Math.PI) / 180, b = ((s.r - 24 + k * 8) * Math.PI) / 180;
            tri.push(...o, ...c, 0.3 * v, o[0] + Math.cos(a) * R, o[1] + Math.sin(a) * R, z, ...c, 0, o[0] + Math.cos(b) * R, o[1] + Math.sin(b) * R, z, ...c, 0);
          }
        }
      } else {
        const [x, y, z] = [s.x / 10, s.y / 10, leve(s.z / 10) + 0.07], k = [...c, 0.85 * v], r = 0.42;
        ruban([x - r, y - r, z], [x + r, y + r, z], 0.08, k, k);
        ruban([x - r, y + r, z], [x + r, y - r, z], 0.08, k, k);
      }
    });
    for (const c of vue.coups || []) {
      const age = e.t - c.t;
      if (age < 0 || age > 0.7) continue;
      const a = joueurs.findIndex((j) => j.pseudo === c.tireur), b = joueurs.findIndex((j) => j.pseudo === c.victime);
      const s = etats[a], q = etats[b];
      if (!s || !q || s.x == null || q.x == null) continue;
      const k = 1 - age / 0.7, co = COULEURS[joueurs[a].camp];
      ruban([s.x / 10, s.y / 10, leve(s.z / 10) + 1.35], [q.x / 10, q.y / 10, leve(q.z / 10) + 1.2], 0.05, [...co, k], [...co, k]);
      const R = 0.4 + age * 1.8, z = leve(q.z / 10) + 0.09;
      for (let n = 0; n < 20; n++) { const u = (n / 20) * 6.2832, w = ((n + 1) / 20) * 6.2832, X = q.x / 10, Y = q.y / 10; quad([X + Math.cos(u) * R, Y + Math.sin(u) * R, z], [X + Math.cos(w) * R, Y + Math.sin(w) * R, z], [X + Math.cos(w) * (R + 0.12), Y + Math.sin(w) * (R + 0.12), z], [X + Math.cos(u) * (R + 0.12), Y + Math.sin(u) * (R + 0.12), z], [...co, k]); }
    }
    // Dessin ajouté (carte de chaleur) : lumière qui s'additionne, là où les points se superposent
    if (peindre) {
      const lumiere = [];
      const reste = peindre({ tri: lumiere, ruban: (a, b, l, k, ka) => { const garde = tri.length; ruban(a, b, l, k, ka); lumiere.push(...tri.splice(garde)); }, leve, voir, ecran, dt, etageDe, taille: [L, H] });
      if (reste) encore = true;
      if (lumiere.length) {
        gl.depthMask(false);
        if (vraie) gl.disable(gl.DEPTH_TEST);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE);
        gl.useProgram(pLibre.p);
        gl.uniformMatrix4fv(pLibre.u.vp, false, vp);
        gl.bindVertexArray(libre.v);
        gl.bindBuffer(gl.ARRAY_BUFFER, libre.b);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lumiere), gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, lumiere.length / 7);
        gl.enable(gl.DEPTH_TEST);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
    }
    if (tri.length) {
      gl.depthMask(false);
      gl.useProgram(pLibre.p);
      gl.uniformMatrix4fv(pLibre.u.vp, false, vp);
      gl.bindVertexArray(libre.v);
      gl.bindBuffer(gl.ARRAY_BUFFER, libre.b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tri), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, tri.length / 7);
    }

    // Pions et gadgets
    gl.useProgram(pObj.p);
    gl.uniformMatrix4fv(pObj.u.vp, false, vp);
    gl.depthMask(true);
    gl.bindVertexArray(gLosange.v);
    for (const g of gadgets) {
      const age = e.t - g.t;
      g.ecran = null;
      g.e.hidden = true;
      if (age < 0) continue;
      const v = voir(g.fin[2] / 10), z = leve(g.fin[2] / 10) + 0.3, choisi = e.survol === g;
      gl.uniform4f(pObj.u.pos, g.fin[0] / 10, g.fin[1] / 10, z, g.t);
      gl.uniform1f(pObj.u.t, (choisi ? 1.7 : 1) * (0.7 + 0.8 * Math.max(0, 1 - age / 0.6)));
      gl.uniform4f(pObj.u.c, ...COULEURS[g.camp], v < 0.5 ? 0.1 : 0.9);
      gl.drawArrays(gl.TRIANGLES, 0, gLosange.n);
      if (v > 0.5) g.ecran = ecran(g.fin[0] / 10, g.fin[1] / 10, z);
      if (g.ecran && (choisi || (age < 2.2 && e.joue))) { g.e.hidden = false; g.e.style.transform = `translate(${g.ecran[0]}px, ${g.ecran[1] - 14}px) translate(-50%, -100%)`; }
    }
    gl.bindVertexArray(gPion.v);
    joueurs.forEach((j, i) => {
      const s = etats[i];
      j.e.hidden = true;
      if (!s || s.x == null) return;
      const v = voir(s.z / 10), perdu = s.age > 20, z = leve(s.z / 10), suivi = e.suivi === j.pseudo;
      if (!s.mort) {
        gl.uniform4f(pObj.u.pos, s.x / 10, s.y / 10, z, ((s.r < 0 ? 0 : s.r) * Math.PI) / 180);
        // De loin, les pions grossissent pour rester lisibles
        gl.uniform1f(pObj.u.t, (suivi ? 1.15 : 1) * Math.max(1, e.dist / 42));
        // Derrière un étage ou un mur : visible en transparence
        gl.depthFunc(gl.GREATER);
        gl.depthMask(false);
        gl.uniform4f(pObj.u.c, ...COULEURS[j.camp], v < 0.5 ? 0.08 : 0.3);
        gl.drawArrays(gl.TRIANGLES, 0, gPion.n);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.uniform4f(pObj.u.c, ...COULEURS[j.camp], v < 0.5 ? 0.14 : perdu ? 0.35 : 1);
        gl.drawArrays(gl.TRIANGLES, 0, gPion.n);
      }
      const p = e.noms || suivi ? ecran(s.x / 10, s.y / 10, z + (s.mort ? 0.3 : 2.05 * Math.max(1, e.dist / 42))) : null;
      if (!p || p[0] < -40 || p[0] > L + 40 || p[1] < -20 || p[1] > H + 40) return;
      j.e.hidden = false;
      j.e.className = `v3-joueur ${j.camp}${s.mort ? ' mort' : ''}${perdu ? ' perdu' : ''}${suivi ? ' suivi' : ''}${p[2] > 55 ? ' loin' : ''}`;
      j.e.style.opacity = v < 0.5 ? 0.25 : '';
      j.e.style.zIndex = s.mort ? 0 : Math.round(1000 - p[2]);
      j.e.style.transform = `translate(${p[0]}px, ${p[1]}px) translate(-50%, -100%)`;
    });
    if (encore) dessiner(); else e.dernier = 0;
  }

  function lire(oui) {
    if (oui && e.t >= vue.duree - 0.1) e.t = vue.chrono[1]?.[0] ?? 0;
    e.joue = oui;
    e.dernier = 0;
    surLecture?.(oui);
    dessiner();
  }
  const perte = (x) => x.preventDefault();
  toile.addEventListener('webglcontextlost', perte);
  recentrer(false);
  return {
    etages,
    recentrer: () => recentrer(true),
    redessiner: dessiner,
    /** Amène doucement la caméra sur un point (mètres) */
    viser(p, dist) { e.vCible = [...p]; if (dist) e.vDist = dist; dessiner(); },
    aller(t) { e.t = Math.min(vue.duree, Math.max(0, t)); surTemps?.(e.t); dessiner(); },
    caler(t) { e.t = Math.min(vue.duree, Math.max(0, t)); dessiner(); },
    lire,
    suivre,
    etage(i) { e.etage = i; dessiner(); },
    ecarter(oui) { e.ecartVoulu = oui ? 1 : 0; dessiner(); },
    camera(tour, pente, dist) { if (tour != null) e.tour = tour; if (pente != null) e.pente = pente; if (dist != null) e.dist = dist; dessiner(); },
    vitesse(v) { e.vitesse = v; },
    noms(oui) { e.noms = oui; dessiner(); },
    get t() { return e.t; },
    get joue() { return e.joue; },
    get suivi() { return e.suivi; },
    detruire() {
      e.detruit = true;
      vraie?.detruire();
      cancelAnimationFrame(e.demande);
      taille.disconnect();
      toile.removeEventListener('webglcontextlost', perte);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      boite.innerHTML = '';
    },
  };
}
