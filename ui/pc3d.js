// Le PC en 3D (page Analyse) : les composants trouvés par l'analyse, avec leurs mesures en direct. WebGL sans bibliothèque.
// 30 images par seconde au plus, et seulement quand la scène est visible et l'app au premier plan.
import { courants, FS_AIR, grains, PALETTE_GLSL, part, VS_AIR } from './air3d.js';
import { programmeGl, mul, perspective, regarder, norme } from './math3d.js';

/* ---------- Matrices ---------- */
const ident = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const deplacer = (x, y, z) => { const m = ident(); m[12] = x; m[13] = y; m[14] = z; return m; };
const agrandir = (k) => { const m = ident(); m[0] = m[5] = m[10] = k; return m; };
const tournerX = (a) => { const m = ident(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; };
const tournerY = (a) => { const m = ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; };
const tournerZ = (a) => { const m = ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; };
const appliquer = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

/* ---------- Formes : x y z, normale, couleur, lumière (0 éteint, 1 allumé, 2 + hauteur = jauge) ---------- */
const NOIR = [0.075, 0.08, 0.092], GRIS = [0.17, 0.178, 0.198], METAL = [0.42, 0.44, 0.48], CLAIR = [0.62, 0.64, 0.68], PCB = [0.085, 0.1, 0.13], LUM = [0.2, 0.24, 0.32];
function boite(o, [x0, x1, y0, y1, z0, z1], c, e = 0) {
  const face = (a, b, d, f, n) => { for (const p of [a, b, d, a, d, f]) o.push(...p, ...n, ...c, e === 'jauge' ? 2 + (p[2] - z0) / (z1 - z0) : e); };
  face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  face([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
  face([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0]);
  face([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]);
  face([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
  face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
}
/** Anneau d'axe z, entre deux rayons et deux hauteurs */
function anneau(o, r0, r1, z0, z1, c, e = 0, N = 40) {
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * Math.PI, b = ((i + 1) / N) * 2 * Math.PI, P = (t, r, z) => [Math.cos(t) * r, Math.sin(t) * r, z];
    const quad = (p, q, r, s, n) => { for (const [v, m] of [[p, n[0]], [q, n[1]], [r, n[1]], [p, n[0]], [r, n[1]], [s, n[0]]]) o.push(...v, ...m, ...c, e); };
    const na = [Math.cos(a), Math.sin(a), 0], nb = [Math.cos(b), Math.sin(b), 0], inv = (n) => n.map((x) => -x);
    quad(P(a, r1, z0), P(b, r1, z0), P(b, r1, z1), P(a, r1, z1), [na, nb]);
    if (r0 > 0) quad(P(a, r0, z0), P(b, r0, z0), P(b, r0, z1), P(a, r0, z1), [inv(na), inv(nb)]);
    quad(P(a, r0, z1), P(b, r0, z1), P(b, r1, z1), P(a, r1, z1), [[0, 0, 1], [0, 0, 1]]);
    quad(P(a, r0, z0), P(b, r0, z0), P(b, r1, z0), P(a, r1, z0), [[0, 0, -1], [0, 0, -1]]);
  }
}
/** Pales d'un ventilateur de rayon 1, d'axe z */
function pales(n = 9) {
  const o = [], pas = 7;
  for (let k = 0; k < n; k++) for (let i = 0; i < pas; i++) {
    const r = (j) => 0.26 + (0.92 - 0.26) * (j / pas), a = (j) => (k / n) * 2 * Math.PI + 0.55 * (j / pas), l = (j) => 0.42 + 0.1 * (j / pas);
    const P = (j, s) => { const t = a(j) + s * l(j); return [Math.cos(t) * r(j), Math.sin(t) * r(j), 0.1 - s * 0.2]; };
    const v = [P(i, 0), P(i + 1, 0), P(i + 1, 1), P(i, 1)], m = (a(i) + l(i) / 2), n3 = norme([-Math.sin(m) * 0.42, Math.cos(m) * 0.42, 0.9]);
    for (const q of [0, 1, 2, 0, 2, 3]) o.push(...v[q], ...n3, 0.2, 0.21, 0.235, 0);
  }
  anneau(o, 0, 0.27, -0.12, 0.14, GRIS, 0, 24);
  return new Float32Array(o);
}
/** Cadre carré d'un ventilateur de rayon 1, avec son anneau lumineux */
function cadre(NOIR) {
  const o = [];
  anneau(o, 0.95, 1.02, -0.18, 0.18, NOIR);
  anneau(o, 0.93, 0.965, 0.1, 0.2, LUM, 1);
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) boite(o, [x * 1.03 - 0.13, x * 1.03 + 0.13, y * 1.03 - 0.13, y * 1.03 + 0.13, -0.18, 0.18].map((v) => v), NOIR);
  for (const s of [-1, 1]) { boite(o, [-1, 1, s * 1.09 - 0.07, s * 1.09 + 0.07, -0.18, 0.18], NOIR); boite(o, [s * 1.09 - 0.07, s * 1.09 + 0.07, -1, 1, -0.18, 0.18], NOIR); }
  return new Float32Array(o);
}

/** Tuyau rond le long d'une courbe de Bézier */
function tuyau(o, a, b, c, d, r, coul, N = 18, C = 8) {
  const P = (t) => { const u = 1 - t; return [0, 1, 2].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]); };
  const anneaux = [];
  for (let i = 0; i <= N; i++) {
    const p = P(i / N), q = P(Math.min(1, i / N + 0.01)), z = P(Math.max(0, i / N - 0.01)), t = norme([q[0] - z[0], q[1] - z[1], q[2] - z[2]]);
    const g = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], x = norme([t[1] * g[2] - t[2] * g[1], t[2] * g[0] - t[0] * g[2], t[0] * g[1] - t[1] * g[0]]), y = [t[1] * x[2] - t[2] * x[1], t[2] * x[0] - t[0] * x[2], t[0] * x[1] - t[1] * x[0]];
    anneaux.push(Array.from({ length: C + 1 }, (_, k) => { const w = (k / C) * 2 * Math.PI, n = [0, 1, 2].map((m) => x[m] * Math.cos(w) + y[m] * Math.sin(w)); return [p.map((v, m) => v + n[m] * r), n]; }));
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < C; k++) for (const [u, v] of [[i, k], [i + 1, k], [i + 1, k + 1], [i, k], [i + 1, k + 1], [i, k + 1]]) o.push(...anneaux[u][v][0], ...anneaux[u][v][1], ...coul, 0);
}
/* Guirlande des fêtes : quatre boucles devant la vitre, deux sur la façade, et ses ampoules */
const BOUCLES = [...[-22, -11, 0, 11].map((x) => [[x, -11.5, 46.4], [x + 11, -11.5, 46.4]]), [[22, -11.5, 46.4], [23.3, 0, 46.4]], [[23.3, 0, 46.4], [23.3, 10.4, 46.4]]];
const AMPOULES = [[1, 0.2, 0.18], [0.25, 0.9, 0.35], [1, 0.72, 0.2], [0.35, 0.62, 1]];
function guirlande() {
  const fil = [], ampoules = [];
  for (const [a, d] of BOUCLES) {
    const bas = (p) => [p[0], p[1], p[2] - 4.4], b = bas(a.map((v, i) => v + (d[i] - v) * 0.3)), c = bas(a.map((v, i) => v + (d[i] - v) * 0.7));
    tuyau(fil, a, b, c, d, 0.09, [0.05, 0.13, 0.07], 12, 5);
    for (const t of [0, 0.2, 0.4, 0.6, 0.8]) { const u = 1 - t; ampoules.push([0, 1, 2].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k] - (k === 2 ? 0.35 : 0))); }
  }
  // Cadeaux au pied du boîtier : boîte, couvercle, ruban et nœud
  const OR = [0.66, 0.47, 0.16], BLANC = [0.55, 0.6, 0.7];
  for (const [x, y, l, h, tour, coul, ruban] of [[-30, -3, 4, 7.4, 0.35, [0.36, 0.05, 0.07], OR], [-26.5, -11.5, 2.8, 4.2, -0.5, [0.07, 0.16, 0.46], BLANC], [30, 5, 3.8, 5, 0.25, [0.05, 0.23, 0.13], OR]]) {
    const c = [];
    boite(c, [-l, l, -l, l, 0, h], coul); boite(c, [-l - 0.3, l + 0.3, -l - 0.3, l + 0.3, h - 1.2, h + 0.2], coul.map((v) => v * 1.25));
    boite(c, [-0.55, 0.55, -l - 0.36, l + 0.36, 0, h + 0.3], ruban); boite(c, [-l - 0.36, l + 0.36, -0.55, 0.55, 0, h + 0.3], ruban);
    for (const s of [-1, 1]) { const n = []; anneau(n, 0.75, 1.35, -0.35, 0.35, ruban); poser(c, mul(deplacer(s * 1.25, 0, h + 1.3), tournerX(Math.PI / 2)), n); }
    poser(fil, mul(deplacer(x, y, 0), tournerZ(tour)), c);
  }
  return { fil: new Float32Array(fil), ampoules };
}
/** Déplace des sommets déjà construits (position et normale) */
function poser(o, m, src) {
  for (let i = 0; i < src.length; i += 10) {
    const p = appliquer(m, [src[i], src[i + 1], src[i + 2]]), z = appliquer(m, [0, 0, 0]), n = appliquer(m, [src[i + 3], src[i + 4], src[i + 5]]);
    o.push(...p, n[0] - z[0], n[1] - z[1], n[2] - z[2], ...src.slice(i + 6, i + 10));
  }
}

/* ---------- Composants (cm : x arrière → façade, y vitre → fond, z bas → haut) ---------- */
export function pieces({ barrettes, nvme, sata, gpu, config }) {
  const g = {}, c3 = { froid: 'air', radiateur: 240, place: 'dessus', forme: 'classique', avant: 3, cote: 0, dessus: 0, dessous: 0, arriere: 1, boitier: 'noir', ...config };
  const COQUE = c3.boitier === 'blanc' ? [0.33, 0.337, 0.355] : NOIR, COQUE2 = c3.boitier === 'blanc' ? [0.28, 0.287, 0.305] : GRIS, CAPOT = c3.boitier === 'blanc' ? [0.3, 0.307, 0.325] : [0.1, 0.106, 0.12];
  const aio = c3.froid === 'aio', devant = aio && c3.place === 'avant', aquarium = c3.forme === 'aquarium', droite = aio && c3.place === 'cote';
  const groupe = (id, ecart, ancre, faire, options = {}) => { const o = []; faire(o); g[id] = { id, ecart, ancre, mesh: new Float32Array(o), ventilos: [], ...options }; return g[id]; };

  groupe('boitier', [0, 0, 0], null, (o) => {
    for (const x of [-23, 22.4]) for (const y of [-11, 10.4]) if (!aquarium || x < 0 || y > 0) boite(o, [x, x + 0.6, y, y + 0.6, 0.6, 47], COQUE);
    for (const z of [0.6, 46.6]) { for (const y of [-11, 10.4]) boite(o, [-23, 23, y, y + 0.6, z, z + 0.6], COQUE); for (const x of [-23, 22.4]) boite(o, [x, x + 0.6, -11, 11, z, z + 0.6], COQUE); }
    boite(o, [-22.6, 22.6, 10.5, 10.9, 1, 46.8], COQUE);
    boite(o, [-22.6, 22.6, -10.6, 10.6, 0.8, 1.1], COQUE);
    boite(o, [-22.9, -22.6, -10.6, 10.6, 26, 46.8], COQUE);
    // Deux vitres sans montant dans l'angle, et un trait de lumière à leur pied
    if (aquarium) { boite(o, [-22, 22.4, -11.05, -11, 0.75, 1], LUM, 1); boite(o, [23, 23.05, -11, 10, 0.75, 1], LUM, 1); }
    for (const x of [-19, 16]) for (const y of [-9, 6]) boite(o, [x, x + 3, y, y + 3, 0, 0.6], COQUE2);
    for (let i = 0; i < 7; i++) boite(o, [-22.9, -22.6, -9, 5, 12 + i * 2, 13.2 + i * 2], COQUE2);
  });
  // Ventilateurs : façade ou côté droit, dessus, dessous et arrière, autant que tu en as
  const facade = { 0: [], 1: [26.5], 2: [20, 33], 3: [13.5, 26.5, 39.5] }, haut = { 0: [], 1: [-12], 2: [-13, 0], 3: [-14.2, -2.2, 9.8] };
  groupe('ventilateurs', [9, 0, 0], null, () => {}).ventilos.push(
    ...(aquarium ? [] : facade[c3.avant]).map((z) => ({ m: mul(deplacer(20.4, 0, z), mul(tournerY(Math.PI / 2), agrandir(5.55))), v: 1 })),
    ...haut[c3.dessus].map((x) => ({ m: mul(deplacer(x, -4.4, 45.1), agrandir(5.15)), v: 1, ecart: [0, 0, 9] })),
    // Aquarium : sur le fond, à droite de la carte mère, face à la vitre ; et couchés en bas
    ...(aquarium ? { 0: [], 1: [23.8], 2: [17.8, 29.8], 3: [11.6, 23.8, 36] }[c3.cote] : []).map((z) => ({ m: mul(deplacer(13.6, 9.1, z), mul(tournerX(Math.PI / 2), agrandir(5.15))), v: 1, ecart: [9, 0, 0] })),
    ...(aquarium ? { 0: [], 1: [0], 2: [-6.1, 6.1], 3: [-12.2, 0, 12.2] }[c3.dessous] : []).map((x) => ({ m: mul(deplacer(x, -4.2, 2.5), agrandir(5.15)), v: 1, ecart: [0, 0, -9] })),
    // Contre la grille arrière et devant la carte mère, sans y entrer
    ...(c3.arriere ? [{ m: mul(deplacer(-21.3, -4.5, 37), mul(tournerY(Math.PI / 2), agrandir(5.15))), v: 0.8, ecart: [-9, 0, 0] }] : [])
  );
  // Un aquarium cache son alimentation derrière la carte mère
  if (!aquarium) groupe('alim', [-3, -6, -9], null, (o) => {
    boite(o, [-21.5, -5.5, -8, 7, 1.6, 10], NOIR);
    boite(o, [-21.6, -21.4, -5, 4, 3, 8.6], GRIS);
    for (let i = 0; i < 9; i++) boite(o, [-5.5, -5.1, -6 + i * 1.3, -5.2 + i * 1.3, 3, 8], GRIS);
  });
  if (!aquarium) groupe('capot', [0, 0, -9], null, (o) => { const x1 = devant ? 15.6 : 19; boite(o, [-22.4, x1, -10.4, -10.1, 1.1, 11], CAPOT); boite(o, [-22.4, x1, -10.4, 10.4, 11, 11.3], CAPOT); boite(o, [-12, 12, -10.46, -10.4, 5.8, 6.1], LUM, 1); });
  groupe('carte-mere', [0, 9, 0], [-19, 5, 44.5], (o) => {
    boite(o, [-21, 4.6, 6, 6.35, 13, 44.4], PCB);
    boite(o, [-21, -17, 2.2, 6, 29, 43.6], GRIS); boite(o, [-19.35, -18.65, 2.1, 2.2, 30, 42.6], LUM, 1);
    boite(o, [-16.4, -14.2, 3.7, 6, 29.5, 42], GRIS); boite(o, [-14, -4, 3.6, 6, 41.6, 43.6], GRIS);
    for (let i = 0; i < 6; i++) boite(o, [-14 + i * 1.7, -13 + i * 1.7, 3.3, 3.6, 41.8, 43.4], METAL);
    boite(o, [-4.6, 3, 4.9, 6, 13.8, 18], GRIS); boite(o, [-4, 2.4, 4.8, 4.9, 14.4, 14.7], LUM, 1);
    for (const z of [22, 18.6]) boite(o, [-16, -6.4, 5.1, 6, z, z + 0.7], CLAIR);
    boite(o, [-13.4, -5.4, 5.6, 6, 31, 39], METAL);
    for (let i = 0; i < 4; i++) boite(o, [-1.2 + i * 1.15, -0.7 + i * 1.15, 5.2, 6, 27, 41], NOIR);
    boite(o, [3.4, 4.4, 4.9, 6, 28, 33.6], NOIR);
    for (let i = 0; i < 5; i++) boite(o, [-15 + i * 3, -13.2 + i * 3, 5.7, 6, 24.4, 25.2], NOIR);
  });
  // Refroidissement du processeur
  const tour = (o, x0, x1) => {
    for (let i = 0; i < 19; i++) boite(o, [x0, x1, -8 + i * 0.62, -7.72 + i * 0.62, 28.8, 41.2], CLAIR);
    boite(o, [x0 - 0.2, x1 + 0.2, -8.5, -8, 28.6, 41.4], NOIR); boite(o, [x0 + 1.4, x1 - 1.4, -8.56, -8.5, 34.7, 35.2], LUM, 1);
  };
  const cpu = groupe('cpu', [-3, -9, 5], aio ? [-9.4, -1.2, 38] : [-9.4, c3.froid === 'origine' ? 0 : -8, c3.froid === 'origine' ? 39.4 : 41.6], (o) => {
    boite(o, [-12.2, -6.6, 4.4, 5.6, 32, 38], METAL);
    if (c3.froid === 'origine') { for (let i = 0; i < 16; i++) { const p = []; boite(p, [1.6, 4.3, -0.1, 0.1, 0, 2.6], CLAIR); poser(o, mul(deplacer(-9.4, 4.4, 35), mul(tournerX(Math.PI / 2), tournerZ((i / 16) * 2 * Math.PI))), p); } return; }
    if (aio) {
      // Pompe : cylindre tourné vers la vitre, anneau lumineux et écran
      const p = [];
      anneau(p, 0, 3.7, 0, 1.4, GRIS); anneau(p, 0, 3.4, 1.4, 4.6, NOIR); anneau(p, 2.75, 3.15, 4.6, 4.8, LUM, 1); anneau(p, 0, 2.7, 4.6, 4.7, [0.05, 0.055, 0.07]); anneau(p, 0.9, 1.15, 4.7, 4.78, LUM, 1);
      return poser(o, mul(deplacer(-9.4, 4.4, 35), tournerX(Math.PI / 2)), p);
    }
    if (c3.froid === 'double') { tour(o, -16.2, -12.4); tour(o, -8.8, -5); } else tour(o, -12.4, -7.2);
    for (const x of c3.froid === 'double' ? [-14.3, -6.9] : [-11.4, -9.8, -8.2]) for (const z of [31.4, 38.6]) boite(o, [x - 0.28, x + 0.28, -8.2, 5, z - 0.28, z + 0.28], METAL);
  });
  if (c3.froid === 'air') cpu.ventilos.push({ m: mul(deplacer(-5.7, -2.4, 35), mul(tournerY(Math.PI / 2), agrandir(5.6))), v: 1 });
  else if (c3.froid === 'double') cpu.ventilos.push({ m: mul(deplacer(-10.6, -2.4, 35), mul(tournerY(Math.PI / 2), agrandir(5.6))), v: 1 });
  else if (c3.froid === 'origine') cpu.ventilos.push({ m: mul(deplacer(-9.4, 1.1, 35), mul(tournerX(Math.PI / 2), agrandir(4.2))), v: 1 });
  if (aio) {
    // Radiateur, ses ventilateurs et les deux tuyaux ; il suit le processeur (couleur et vitesse)
    // Le réservoir dépasse des ventilateurs : les tuyaux y entrent sans les traverser
    const n = c3.radiateur / 120, g0 = -n * 6 - 3, g1 = n * 6 + 0.6, cx = { 1: -9, 2: -0.6, 3: 0.5 }[n], cz = 41.4 - n * 6;
    const r = groupe('radiateur', c3.place === 'dessus' ? [0, 0, 9] : devant || droite ? [9, 0, 0] : [-9, 0, 0], null, (o) => {
      const p = [], T = [0.06, 0.064, 0.074], deux = (...l) => l.forEach((q) => tuyau(o, ...q, 0.62, T));
      boite(p, [g0 + 3, g1, -6, 6, 0, 0.35], NOIR); boite(p, [g0 + 3, g1, -6, 6, 2.2, 2.55], NOIR); boite(p, [g0, g0 + 3, -6, 6, 0, 2.55], NOIR); boite(p, [g1 - 0.6, g1, -6, 6, 0, 2.55], NOIR);
      for (let i = 0; i < 12; i++) boite(p, [g0 + 3, g1 - 0.6, -5.8 + i, -5.45 + i, 0.3, 2.25], GRIS);
      if (c3.place === 'dessus') {
        const x = cx + g0 + 1.5;
        poser(o, deplacer(cx, -4.4, 43.9), p);
        deux([[-12.4, 0.8, 36.2], [-16, 0.6, 36.4], [x, -2, 38], [x, -2, 44]], [[-12.4, 0.8, 33.8], [-16.4, 0.4, 33.4], [x, -6, 35], [x, -6, 44]]);
      } else if (devant) {
        poser(o, mul(deplacer(16.2, -1, cz), tournerY(Math.PI / 2)), p);
        deux([[-6.4, 0.6, 36.2], [-3.6, 0, 36.6], [-1, -6, 42.7], [16.3, 0, 42.7]], [[-6.4, 0.6, 33.8], [-3.6, 0, 33.8], [-1, -10, 41], [16.3, -4, 42.7]]);
      } else if (droite) {
        poser(o, mul(deplacer(13.6, 7.8, cz), mul(tournerZ(Math.PI / 2), tournerY(Math.PI / 2))), p);
        deux([[-6.4, 0.6, 36.2], [-2, -5, 37], [12, -5, 42.9], [12, 8.2, 42.9]], [[-6.4, 0.6, 33.8], [-2, -8, 33], [15.4, -8, 42.9], [15.4, 8.2, 42.9]]);
      } else {
        poser(o, mul(deplacer(-22.4, -4.4, 37.4), tournerY(-Math.PI / 2)), p.map((v, i) => (i % 10 === 2 || i % 10 === 5 ? -v : v)));
        deux([[-12.4, 0.8, 36.2], [-16, 0.8, 34], [-16, -3, 29.8], [-20, -3, 29.8]], [[-12.4, 0.8, 33.8], [-14.6, 0.6, 32], [-14, -7, 29.8], [-20, -7, 29.8]]);
      }
    });
    for (let i = 0; i < n; i++) {
      const d = (i - (n - 1) / 2) * 12;
      r.ventilos.push({ v: 1, m: c3.place === 'dessus' ? mul(deplacer(cx + d, -4.4, 42.8), agrandir(5.15)) : devant ? mul(deplacer(20, -1, cz + d), mul(tournerY(Math.PI / 2), agrandir(5.15))) : droite ? mul(deplacer(13.6, 6.7, cz + d), mul(tournerX(Math.PI / 2), agrandir(5.15))) : mul(deplacer(-18.7, -4.4, 37.4), mul(tournerY(Math.PI / 2), agrandir(5.15))) });
    }
  }
  const ouverts = barrettes >= 4 ? [0, 1, 2, 3] : barrettes === 3 ? [1, 2, 3] : barrettes === 2 ? [1, 3] : [1];
  groupe('ram', [6, -8, 7], [0.9, 0, 42.6], (o) => ouverts.forEach((i) => {
    const x = -1.22 + i * 1.15;
    boite(o, [x, x + 0.54, 1.2, 5.6, 27.3, 40.7], NOIR); boite(o, [x - 0.04, x + 0.58, 1.5, 4.6, 28.2, 39.8], GRIS); boite(o, [x + 0.02, x + 0.52, 0.8, 1.2, 27.3, 40.7], LUM, 'jauge');
  }));
  if (gpu) {
    const l = gpu.ventilos >= 3 ? 31 : 24, x1 = -20.6 + l;
    const c = groupe('gpu', [3, -13, -3], [x1 - 5, -8.2, 25], (o) => {
      boite(o, [-20.6, x1, -6.8, 5.2, 23.2, 23.6], NOIR); boite(o, [-20.6, x1 + 0.4, -7.2, 5, 19.6, 23.2], GRIS);
      boite(o, [-18, x1 - 2, -7.32, -7.2, 21.9, 22.2], LUM, 1);
      boite(o, [-21.6, -21.3, -7.4, 6, 18.8, 24], METAL); boite(o, [x1 - 9, x1 - 6.6, -7.7, -6.8, 21.4, 23.2], NOIR);
      for (let i = 0; i < 10; i++) boite(o, [x1 - 11 + i, x1 - 10.6 + i, -5, 3, 23.6, 23.7], METAL);
    }, { bascule: true, pivot: [(-20.6 + x1) / 2, -1, 21.4] });
    const n = gpu.ventilos, p = (l - 1) / n, r = Math.min(4.6, p / 2.32);
    for (let i = 0; i < n; i++) c.ventilos.push({ m: mul(deplacer(-20.1 + p * (i + 0.5), -1.1, 19.4), mul(tournerX(Math.PI), agrandir(r))), v: i % 2 ? -1 : 1, nu: true });
  }
  if (nvme + sata) groupe('disques', [10, -10, -4], sata ? (aquarium ? [-17.6, 8, 11] : [15.5, -7, 14 + 2.6 * Math.min(4, sata)]) : [-3, 5, 26.4], (o) => {
    for (let i = 0; i < Math.min(3, nvme); i++) { const [x, z] = [[-12, 26], [-12, 15.4], [-3, 23.2]][i]; boite(o, [x, x + 8, 5, 5.6, z, z + 2.2], NOIR); boite(o, [x + 0.4, x + 7.6, 4.75, 5, z + 0.3, z + 1.9], METAL); boite(o, [x + 0.4, x + 2, 4.7, 4.75, z + 0.9, z + 1.2], LUM, 1); }
    // Aquarium : vissés à plat sous la carte mère
    if (aquarium) for (let i = 0; i < Math.min(4, sata); i++) { const x = -20.6 + i * 6.5; boite(o, [x, x + 6, 9.4, 10.2, 2, 11], GRIS); boite(o, [x + 0.6, x + 5.4, 9.3, 9.4, 9.6, 9.9], LUM, 1); }
    else for (let i = 0; i < Math.min(4, sata); i++) { const z = devant ? 11.4 + i * 1.9 : 11.8 + i * 2.6, x = devant ? 5.5 : 10.5, h = devant ? 1.35 : 1.8; boite(o, [x, x + 7.5, -6, 4, z, z + h], GRIS); boite(o, [x + 0.5, x + 7, -6.08, -6, z + 0.5, z + 0.8], LUM, 1); }
  });
  return g;
}

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec3 c; in float e; uniform mat4 vp; uniform mat4 m; out vec3 nn; out vec3 w; out vec3 k; out float l;
void main(){ vec4 q = m * vec4(p, 1.); w = q.xyz; nn = mat3(m) * n; k = c; l = e; gl_Position = vp * q; }`;
const FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 w; in vec3 k; in float l; uniform vec3 oeil; uniform vec3 lum; uniform float niveau; uniform float choix; uniform float fond; uniform float scan; uniform float eclat; uniform float therm; uniform vec4 source[5]; out vec4 o;
${PALETTE_GLSL}
void main(){ vec3 n = normalize(nn), v = normalize(oeil - w); if (dot(n, v) < 0.) n = -n;
 vec3 a = normalize(vec3(.35, -.75, .7)), b = normalize(vec3(-.8, -.3, .25));
 float d = max(dot(n, a), 0.), d2 = max(dot(n, b), 0.), s = pow(max(dot(n, normalize(a + v)), 0.), 40.), r = pow(1. - max(dot(n, v), 0.), 3.);
 vec3 c = k * (.62 + 1.35 * d) + k * vec3(.45, .65, 1.2) * d2 * .9 + vec3(.55, .65, .85) * s * .34 + vec3(.3, .42, .7) * r * (.16 + choix * .55);
 c += choix * vec3(.05, .09, .2);
 if (l > 1.5) c = l - 2. < niveau ? lum * (1.05 + .25 * r) : k * .55; else if (l > .5) c = lum * (1. + .3 * r);
 if (scan > -50.) { float h = w.z - scan, b = exp(-h * h * .9), t = h < 0. ? exp(h * .16) * .28 : 0.; vec2 q = abs(fract(vec2(w.x + w.y, w.z) * .55) - .5); c += vec3(.3, .6, 1.) * (b * 1.5 + t * (.35 + step(.44, max(q.x, q.y)) * 1.6)); }
 c += vec3(.25, .5, 1.) * eclat * (.35 + r);
 if (therm > 0.) { float ch = .07; for (int i = 0; i < 5; i++) { vec3 q = w - source[i].xyz; ch = max(ch, source[i].w * exp(-dot(q, q) / 260.)); }
  c = mix(c, infra(ch) * (.5 + .75 * d + .2 * d2) + infra(ch + .12) * r * .3 + choix * vec3(.05, .09, .2), therm); }
 o = vec4(mix(c, vec3(.1, .105, .12), fond), 1.); }`;
const VS_V = `#version 300 es
in vec3 p; uniform mat4 vp; uniform vec4 zone; uniform vec3 dx; uniform vec3 dy; uniform vec3 centre; uniform float sol; out vec3 q; void main(){ q = p; if (sol > 1.5) { gl_Position = vp * vec4(centre + (dx * p.x + dy * p.y) * zone.x, 1.); return; } vec3 w = sol > .5 ? vec3(p.xy * zone.xy, zone.z) : sol > .1 ? vec3(22.7, mix(-10.9, 10.4, p.x), mix(zone.z, 46.6, p.y)) : vec3(mix(-22.6, 22.6, p.x), zone.x, mix(zone.z, 46.6, p.y)); gl_Position = vp * vec4(w, 1.); }`;
const FS_V = `#version 300 es
precision highp float; in vec3 q; uniform float sol; uniform float a; uniform float temps; uniform vec3 lum; out vec4 o;
void main(){ if (sol > 1.5) { float d = 1. - min(length(q.xy), 1.); o = vec4(lum, d * d * d * a); return; }
 if (sol > .5) { float d = length(q.xy); vec2 g = q.xy * 14., f = fwidth(g), l = 1. - smoothstep(vec2(0.), f * 1.4, abs(fract(g - .5) - .5));
  float onde = fract(temps * .16), cercle = smoothstep(.05, 0., abs(d - onde * 1.1)) * (1. - onde), bord = 1. - smoothstep(.45, 1., d);
  float ombre = (1. - smoothstep(.12, .5, d)) * .55, trait = max(l.x, l.y) * (.2 + cercle * .8) * bord + cercle * .12;
  o = vec4(lum * trait / max(trait + ombre, .001), clamp(trait + ombre, 0., 1.)); }
 else { float r = smoothstep(.0, .05, abs(fract((q.x + q.y * .8) * .8) - .5) - .4); o = vec4(.6, .75, 1., (.025 + .04 * r) * a); } }`;

const BLEU = [0.32, 0.55, 1], ORANGE = [1, 0.62, 0.2], ROUGE = [1, 0.27, 0.32];
const melange = (a, b, k) => a.map((x, i) => x + (b[i] - x) * Math.min(1, Math.max(0, k)));
/** Bleu jusqu'à 62 °C, orange vers 78, rouge à partir de 88 */
export const couleurChaleur = (t, froid = BLEU) => (t == null ? froid : t < 78 ? melange(froid, ORANGE, (t - 62) / 16) : melange(ORANGE, ROUGE, (t - 78) / 10));

// Côté de chaque étiquette (-1 gauche, 1 droite), du haut vers le bas
const COTES = { cpu: -1, 'carte-mere': -1, gpu: -1, ram: 1, disques: 1 }, RANGS = ['cpu', 'carte-mere', 'gpu', 'ram', 'disques'];

/** Ce que l'analyse dit du matériel → la scène à construire */
export function materiel3d(a) {
  const disques = [].concat(a?.disques || []), gpus = [].concat(a?.gpus || []);
  const integre = (n) => /\b(uhd|iris|hd graphics)\b|radeon(\(tm\))?\s+(\d{3}m?\s+)?graphics|vega \d+ graphics|basic display|virtual|parsec|meta /i.test(n || '');
  const dediee = gpus.find((g) => g.nom && !integre(g.nom));
  const nvme = disques.filter((d) => /nvme/i.test(d.bus || '')).length, usb = disques.filter((d) => /usb|sd\b/i.test(d.bus || '')).length;
  return {
    barrettes: Math.min(4, Math.max(1, [].concat(a?.ram || []).length)),
    nvme, sata: disques.length - nvme - usb,
    gpu: dediee ? { nom: dediee.nom, ventilos: /\b(rtx|gtx|rx)\s*(\d{2,3}[7-9]0|\d{2,3}[89]\d0|[79]\d00)/i.test(dediee.nom) ? 3 : 2 } : null,
    portable: !!a?.portable || /laptop|mobile|max-q/i.test(gpus.map((g) => g.nom).join(' ')),
  };
}

export function creerPc3d(zone, { materiel, surChoix, arrivee = false, simple = false, seul = null, surEchec = null, vitrine = false }) {
  zone.innerHTML = '<canvas class="p3-canvas" aria-hidden="true"></canvas><svg class="p3-traits" aria-hidden="true"></svg><div class="p3-etiquettes"></div>';
  const toile = zone.querySelector('canvas'), etiquettes = zone.querySelector('.p3-etiquettes'), traits = zone.querySelector('.p3-traits');
  const gl = toile.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('3D indisponible');
  const pObj = programmeGl(gl, VS, FS, ['p', 'n', 'c', 'e']), pVerre = programmeGl(gl, VS_V, FS_V, ['p']);
  // La vue thermique n'est préparée que si on l'ouvre
  let pAir = null, air = null;
  const tampon = (d, champs) => {
    const v = gl.createVertexArray(), b = gl.createBuffer(), pas = champs.reduce((s, c) => s + c[1], 0) * 4;
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    let o = 0;
    for (const [l, n] of champs) { if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, pas, o); } o += n * 4; }
    return { v, n: (d.length * 4) / pas };
  };
  const champs = [[0, 3], [1, 3], [2, 3], [3, 1]];
  // `seul` : une seule pièce en gros plan, face à nous (la carte graphique sur la page Overclocking)
  const TEINTE_ = () => materiel.config?.couleur || BLEU;
  const groupes = Object.values(pieces(materiel)).filter((g) => !seul || g.id === seul);
  for (const g of groupes) {
    g.forme = g.mesh.length ? tampon(g.mesh, champs) : null;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < g.mesh.length; i += 10) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], g.mesh[i + k]); hi[k] = Math.max(hi[k], g.mesh[i + k]); }
    g.lo = lo; g.hi = hi; g.mesh = null; g.lum = TEINTE_(g); g.niveau = 1; g.tour = 0; g.choix = 0;
  }
  const fPales = tampon(pales(), champs), fCadre = tampon(cadre(materiel.config?.boitier === 'blanc' ? [0.3, 0.307, 0.325] : NOIR), champs);
  const carre = tampon(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), [[0, 3]]);
  const sol = tampon(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), [[0, 3]]);

  let fete = null;
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { tour: seul ? -1.32 : -1.12, pente: seul ? 0.16 : 0.24, balance: 0, ecart: seul ? 0.2 : arrivee ? 1.25 : 0, voulu: seul ? 1 : 0, lent: arrivee, scan: null, eclat: 0, therm: 0, thermVoulu: 0, temp: { cpu: null, gpu: null }, choisi: null, survol: null, visible: true, main: false, temps: 1.5, demande: 0, dernier: 0, detruit: false, allure: { cpu: 0.4, gpu: 0.4, autres: 0.4 } };
  // Vitrine : le deuxième écran n'a jamais le focus, la scène y tourne quand même, plus lentement
  const anime = () => !calme && e.visible && !document.hidden && (vitrine || document.hasFocus());

  /* ---------- Souris ---------- */
  let prise = null;
  toile.addEventListener('pointerdown', (x) => { prise = { x: x.clientX, y: x.clientY, bouge: false }; toile.setPointerCapture(x.pointerId); });
  toile.addEventListener('pointermove', (x) => {
    if (prise) {
      const dx = x.clientX - prise.x, dy = x.clientY - prise.y;
      if (prise.bouge || Math.hypot(dx, dy) > 4) { prise = { x: x.clientX, y: x.clientY, bouge: true }; e.main = true; e.tour -= dx * 0.007; e.pente = Math.min(1.4, Math.max(-0.25, e.pente + dy * 0.006)); }
    } else {
      const s = viser(x);
      if (s !== e.survol) { e.survol = s; toile.style.cursor = s ? 'pointer' : 'grab'; }
    }
    dessiner();
  });
  toile.addEventListener('pointerup', (x) => { if (prise && !prise.bouge) choisir(viser(x)); prise = null; });
  toile.addEventListener('pointercancel', () => (prise = null));
  toile.addEventListener('pointerleave', () => { e.survol = null; dessiner(); });
  toile.addEventListener('dblclick', () => { e.main = false; e.tour = seul ? -1.32 : -1.12; e.pente = seul ? 0.16 : 0.24; dessiner(); });

  let camera = null;
  /** Pièce sous la souris : rayon contre les boîtes englobantes */
  function viser(x) {
    if (!camera) return null;
    const r = toile.getBoundingClientRect(), { oeil, base, f, aspect } = camera;
    const a = (((x.clientX - r.left) / r.width) * 2 - 1) * f * aspect, b = (1 - ((x.clientY - r.top) / r.height) * 2) * f;
    const d = norme([0, 1, 2].map((i) => base[0][i] * a + base[1][i] * b - base[2][i]));
    let mieux = null, proche = Infinity;
    for (const g of groupes) {
      if (!g.ancre) continue;
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < 8; i++) { const p = appliquer(g.m, [i & 1 ? g.hi[0] : g.lo[0], i & 2 ? g.hi[1] : g.lo[1], i & 4 ? g.hi[2] : g.lo[2]]); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }
      let t0 = 0, t1 = Infinity;
      for (let k = 0; k < 3; k++) { const u = (lo[k] - oeil[k]) / d[k], v = (hi[k] - oeil[k]) / d[k]; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
      if (t0 <= t1 && t0 < proche) { proche = t0; mieux = g.id; }
    }
    return mieux;
  }
  function choisir(id) { if (!id) return; if (!simple) e.choisi = id; for (const b of etiquettes.children) b.classList.toggle('actif', b.dataset.piece === id);
    for (const g of groupes) g.fil?.classList.toggle('actif', g.id === id); surChoix?.(id); dessiner(); }

  const boutons = new Map();
  for (const g of groupes) if (g.ancre) {
    const b = document.createElement('button');
    b.className = 'p3-etiquette';
    b.dataset.piece = g.id;
    b.hidden = true;
    b.addEventListener('click', () => choisir(g.id));
    etiquettes.append(b);
    boutons.set(g.id, b);
    g.trait = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    g.bout = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    g.bout.setAttribute('r', 3);
    g.fil = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.fil.style.display = 'none';
    g.fil.append(g.trait, g.bout);
    traits.append(g.fil);
  }

  function dessiner() { if (!e.demande && !e.detruit && !e.fige) e.demande = requestAnimationFrame(image); }
  function image(t) {
    e.demande = 0;
    if (e.detruit || !toile.clientWidth) return;
    try {
      if (!pObj.pret() || !pVerre.pret()) return dessiner();
    } catch (x) {
      e.detruit = true;
      return surEchec?.(x);
    }
    // 30 images par seconde suffisent ici, 20 en vitrine
    if (!e.photo && t - e.dernier < (vitrine ? 48 : 30)) return dessiner();
    const dt = Math.min(0.1, (t - (e.dernier || t)) / 1000), bouge = anime();
    e.dernier = t;
    let encore = bouge;
    if (Math.abs(e.voulu - e.ecart) > 0.002) { e.ecart += (e.voulu - e.ecart) * (calme ? 1 : 1 - Math.exp(-dt * (e.lent ? 2.2 : 5))); encore = true; } else { e.ecart = e.voulu; e.lent = false; }
    // Balayage pendant l'analyse, éclat quand elle finit
    if (e.scan != null) { e.scan += dt; encore = true; }
    if (e.eclat > 0.01) { e.eclat *= Math.exp(-dt * 2.2); encore = true; } else e.eclat = 0;
    if (Math.abs(e.thermVoulu - e.therm) > 0.004) { e.therm += (e.thermVoulu - e.therm) * (calme ? 1 : 1 - Math.exp(-dt * 5)); encore = true; } else e.therm = e.thermVoulu;
    if (bouge && !e.main) e.balance += dt * 0.3;
    if (bouge) e.temps += dt;

    const px = e.photo ? 1 : Math.min(2, devicePixelRatio || 1), L = e.photo?.[0] || toile.clientWidth, H = e.photo?.[1] || toile.clientHeight;
    if (toile.width !== Math.round(L * px) || toile.height !== Math.round(H * px)) { toile.width = Math.round(L * px); toile.height = Math.round(H * px); }
    gl.viewport(0, 0, toile.width, toile.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const fov = 0.6, f = Math.tan(fov / 2), aspect = L / H, cible = seul ? groupes[0].pivot.map((x, i) => x + groupes[0].ecart[i] * e.ecart) : [1 * e.ecart, -3 * e.ecart, 23.5 - e.ecart];
    const dist = seul ? 13 / f / Math.min(1, aspect / 1.6) : (34 / f / Math.min(1, aspect / 1.15)) * (1 + e.ecart * 0.2), tour = e.tour + Math.sin(e.balance * (vitrine ? 0.5 : 1)) * (vitrine ? 0.5 : 0.22), cp = Math.cos(e.pente);
    const oeil = [cible[0] + Math.cos(tour) * cp * dist, cible[1] + Math.sin(tour) * cp * dist, cible[2] + Math.sin(e.pente) * dist];
    const vue = regarder(oeil, cible), vp = mul(perspective(fov, aspect, 5, 600), vue);
    camera = { oeil, f, aspect, base: [0, 1, 2].map((i) => [vue[i], vue[4 + i], vue[8 + i]]) };

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(pVerre.p);
    gl.uniformMatrix4fv(pVerre.u.vp, false, vp);
    gl.uniform1f(pVerre.u.sol, 1);
    gl.uniform4f(pVerre.u.zone, 92, 92, seul ? cible[2] - 10 : -0.2, 0);
    gl.uniform1f(pVerre.u.temps, e.temps);
    gl.uniform3fv(pVerre.u.lum, BLEU);
    gl.bindVertexArray(sol.v);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);

    gl.useProgram(pObj.p);
    gl.uniformMatrix4fv(pObj.u.vp, false, vp);
    gl.uniform3fv(pObj.u.oeil, oeil);
    gl.uniform1f(pObj.u.scan, e.scan == null ? -99 : 24 - Math.cos(e.scan * 1.9) * 26);
    gl.uniform1f(pObj.u.eclat, e.eclat);
    gl.uniform1f(pObj.u.therm, e.photo ? 0 : e.therm);
    if (e.therm) {
      // Chaque source suit sa pièce dans la vue éclatée ; le radiateur chauffe un peu moins que le processeur
      const chaleur = { cpu: part(e.temp.cpu), radiateur: e.temp.cpu == null ? null : part(e.temp.cpu - 12), gpu: part(e.temp.gpu), ram: part(e.temp.ram), disques: part(e.temp.disques) }, s = [];
      for (const id of ['cpu', 'gpu', 'radiateur', 'ram', 'disques']) { const g = groupes.find((x) => x.id === id && x.forme); s.push(...(g ? appliquer(deplacer(...g.ecart.map((x) => x * e.ecart)), id === 'cpu' ? [-9.4, 1, 35] : [0, 1, 2].map((k) => (g.lo[k] + g.hi[k]) / 2)) : [0, 0, 0]), (g && chaleur[id]) || 0); }
      gl.uniform4fv(pObj.u['source[0]'], s);
    }
    const tracer = (forme, m) => { gl.uniformMatrix4fv(pObj.u.m, false, m); gl.bindVertexArray(forme.v); gl.drawArrays(gl.TRIANGLES, 0, forme.n); };
    const halos = [];
    for (const g of groupes) {
      const vise = e.choisi === g.id ? 1 : e.survol === g.id ? 0.6 : 0;
      if (Math.abs(vise - g.choix) > 0.01) { g.choix += (vise - g.choix) * (1 - Math.exp(-dt * 10)); encore = true; } else g.choix = vise;
      g.m = deplacer(...g.ecart.map((x) => x * e.ecart));
      // Vue éclatée : la carte graphique se tourne pour montrer ses ventilateurs
      if (g.bascule) { const [x, y, z] = g.pivot; g.m = mul(g.m, mul(deplacer(x, y, z), mul(tournerX(-e.ecart * 1.45), deplacer(-x, -y, -z)))); }
      gl.uniform3fv(pObj.u.lum, g.lum);
      gl.uniform1f(pObj.u.niveau, g.niveau);
      gl.uniform1f(pObj.u.choix, e.photo ? 0 : g.choix);
      gl.uniform1f(pObj.u.fond, 0);
      if (g.forme) tracer(g.forme, g.m);
      if (bouge) g.tour += dt * (3 + 15 * (e.allure[g.id] ?? e.allure.autres));
      for (const v of g.ventilos) {
        const base = mul(v.ecart ? deplacer(...v.ecart.map((x) => x * e.ecart)) : g.m, v.m);
        tracer(fPales, mul(base, tournerZ(g.tour * v.v)));
        tracer(fCadre, base);
        halos.push([appliquer(base, [0, 0, 0]), Math.hypot(base[0], base[1], base[2]) * 1.9, g.lum]);
      }
    }
    // Ambiance de Noël : l'interrupteur des réglages agit tout de suite
    const noel = !seul && e.ecart < 0.5 && !(e.therm > 0.02) && document.documentElement.classList.contains('fetes');
    if (noel) {
      fete ??= (() => { const g = guirlande(); return { fil: tampon(g.fil, champs), ampoules: g.ampoules }; })();
      gl.uniform1f(pObj.u.choix, 0);
      tracer(fete.fil, deplacer(0, 0, 0));
    }
    // Halo de lumière autour des ventilateurs
    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(pVerre.p);
    gl.uniform1f(pVerre.u.sol, 2);
    gl.uniform1f(pVerre.u.a, 0.3);
    gl.uniform3fv(pVerre.u.dx, camera.base[0]);
    gl.uniform3fv(pVerre.u.dy, camera.base[1]);
    gl.bindVertexArray(sol.v);
    for (const [c, r, lum] of halos) {
      gl.uniform3fv(pVerre.u.centre, c);
      gl.uniform4f(pVerre.u.zone, r, 0, 0, 0);
      gl.uniform3fv(pVerre.u.lum, lum);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (noel) fete.ampoules.forEach((c, i) => {
      const vive = calme ? 0.8 : 0.62 + 0.38 * Math.sin(e.temps * 1.7 + i * 2.4);
      gl.uniform3fv(pVerre.u.centre, c);
      gl.uniform3fv(pVerre.u.lum, AMPOULES[i % 4]);
      // Le halo, puis l'ampoule
      for (const [r, a] of [[2.6, 0.5 * vive], [0.95, 0.7 + vive]]) { gl.uniform4f(pVerre.u.zone, r, 0, 0, 0); gl.uniform1f(pVerre.u.a, a * (1 - e.ecart * 2)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    });
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    // L'air : il entre par la façade, chauffe sur les pièces et ressort
    if (e.therm > 0.02 && e.ecart < 0.9 && !e.photo && !calme) {
      try {
        pAir ??= programmeGl(gl, VS_AIR, FS_AIR, ['a', 'b', 'c', 'd', 'r']);
        air ??= tampon(grains(courants(materiel.config, { gpu: !!materiel.gpu })), [[0, 3], [1, 3], [2, 3], [3, 3], [4, 4]]);
        if (pAir.pret()) {
          gl.depthMask(false);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
          gl.useProgram(pAir.p);
          gl.uniformMatrix4fv(pAir.u.vp, false, vp);
          e.souffle = (e.souffle || 0) + dt * (0.6 + 1.6 * e.allure.autres);
          gl.uniform1f(pAir.u.temps, e.souffle);
          gl.uniform1f(pAir.u.px, H * px * 1.9);
          gl.uniform2f(pAir.u.chaud, part(e.temp.cpu) ?? 0.2, part(e.temp.gpu) ?? 0.2);
          gl.uniform1f(pAir.u.force, e.therm * (1 - e.ecart) * 0.85);
          gl.bindVertexArray(air.v);
          gl.drawArrays(gl.POINTS, 0, air.n);
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(true);
        }
      } catch { e.thermVoulu = 0; }
    }
    // Vitre du boîtier, qui s'efface dans la vue éclatée
    if (!seul && e.ecart < 0.98) {
      gl.depthMask(false);
      gl.useProgram(pVerre.p);
      gl.uniform1f(pVerre.u.sol, 0);
      gl.uniform1f(pVerre.u.a, 1 - e.ecart);
      const aquarium = materiel.config?.forme === 'aquarium';
      gl.uniform4f(pVerre.u.zone, -10.9, 0, aquarium ? 1.4 : 11.4, 0);
      gl.bindVertexArray(carre.v);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (aquarium) { gl.uniform1f(pVerre.u.sol, 0.3); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      gl.depthMask(true);
    }

    if (e.photo) return;
    // Étiquettes rangées de chaque côté, reliées à leur pièce par un trait
    const places = [];
    for (const g of groupes) {
      const b = boutons.get(g.id);
      if (!b || b.hidden) continue;
      const [x, y, z] = appliquer(g.m, g.ancre), w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      places.push({ g, b, x: ((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w + 1) * 0.5 * L, y: (1 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w) * 0.5 * H });
    }
    const etroit = L < 620, bord = Math.max(14, L / 2 - 430);
    for (const cote of [-1, 1]) {
      const l = places.filter((p) => COTES[p.g.id] === cote).sort((a, b) => RANGS.indexOf(a.g.id) - RANGS.indexOf(b.g.id));
      l.forEach((p, i) => {
        const h = p.b.offsetHeight, X = cote < 0 ? bord : L - bord - p.b.offsetWidth, Y = H * (l.length > 1 ? 0.16 + (0.6 * i) / (l.length - 1) : 0.4);
        p.b.style.transform = `translate(${X.toFixed(1)}px, ${(Y - h / 2).toFixed(1)}px)`;
        const x0 = cote < 0 ? X + p.b.offsetWidth : X, xm = x0 - cote * 26;
        p.g.trait.setAttribute('d', etroit ? '' : `M${x0.toFixed(1)},${Y.toFixed(1)}H${xm.toFixed(1)}L${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        p.g.bout.setAttribute('cx', p.x.toFixed(1));
        p.g.bout.setAttribute('cy', p.y.toFixed(1));
      });
    }
    if (encore) dessiner();
  }

  const taille = new ResizeObserver(dessiner), vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; dessiner(); });
  taille.observe(zone);
  vu.observe(zone);
  const reprise = () => dessiner();
  addEventListener('focus', reprise);
  document.addEventListener('visibilitychange', reprise);
  dessiner();

  return {
    choisir,
    scanner(oui) { if (oui) e.scan ??= 0; else if (e.scan != null) { e.scan = null; e.eclat = 1; } dessiner(); },
    /** Image arrêtée : pendant le benchmark, la 3D ne prend rien au processeur ni à la carte graphique */
    figer(oui) { e.fige = oui; if (oui) { cancelAnimationFrame(e.demande); e.demande = 0; } else dessiner(); },
    thermique(oui) { e.thermVoulu = oui ? 1 : 0; dessiner(); },
    eclater(oui) { e.lent = false; e.voulu = oui ? 1 : 0; dessiner(); },
    /** Le PC seul, sans étiquettes, sur fond transparent ; null si la scène n'est pas prête */
    photo(L, H) {
      if (e.detruit || !toile.clientWidth || !pObj.pret() || !pVerre.pret()) return null;
      const avant = [e.tour, e.balance, e.pente], sortie = Object.assign(document.createElement('canvas'), { width: L, height: H });
      cancelAnimationFrame(e.demande);
      Object.assign(e, { photo: [L, H], balance: 0 });
      image(e.dernier);
      sortie.getContext('2d').drawImage(toile, 0, 0);
      [e.tour, e.balance, e.pente] = avant;
      e.photo = null;
      e.demande = 0;
      dessiner();
      return sortie;
    },
    get visible() { return e.visible && !document.hidden && toile.clientWidth > 0; },
    /** { id: { titre, valeur, alerte } } */
    etiqueter(liste) {
      for (const [id, b] of boutons) {
        const p = liste[id], g = groupes.find((x) => x.id === id);
        b.hidden = !p || simple;
        g.fil.style.display = p && !simple ? '' : 'none';
        if (!p) continue;
        b.classList.toggle('alerte', !!p.alerte);
        b.replaceChildren(Object.assign(document.createElement('span'), { textContent: p.titre }), Object.assign(document.createElement('strong'), { textContent: p.valeur || '' }));
        if (p.alerte && id !== 'gpu') g.lum = ORANGE;
      }
      dessiner();
    },
    /** Mesures en direct : la carte graphique se colore avec la chaleur, la mémoire se remplit, les ventilateurs suivent la charge */
    /** `tours` : { cpu, boitier } en tours par minute, si HWiNFO les donne */
    mesures({ tempCpu, tempGpu, tempRam, tempDisques, chargeGpu, chargeCpu, memoire, tours }) {
      const g = (id) => groupes.find((x) => x.id === id);
      e.temp = { cpu: tempCpu ?? null, gpu: tempGpu ?? null, ram: tempRam ?? null, disques: tempDisques ?? null };
      if (g('gpu')) g('gpu').lum = couleurChaleur(tempGpu, TEINTE_());
      for (const id of ['cpu', 'radiateur']) if (g(id) && tempCpu != null) g(id).lum = couleurChaleur(tempCpu, TEINTE_());
      if (g('ram') && memoire != null) g('ram').niveau = memoire;
      if (chargeCpu != null) e.allure.cpu = e.allure.radiateur = chargeCpu / 100;
      e.allure.gpu = chargeGpu != null ? chargeGpu / 100 : tempGpu != null ? Math.max(0, (tempGpu - 40) / 45) : 0.4;
      e.allure.autres = Math.max(e.allure.cpu, e.allure.gpu) * 0.7;
      // Les vraies vitesses quand on les a : à 2200 tr/min, un ventilateur de boîtier est à fond
      const allure = (t) => Math.min(1, t / 2200);
      if (tours?.cpu > 0) e.allure.cpu = e.allure.radiateur = allure(tours.cpu);
      if (tours?.boitier > 0) e.allure.autres = allure(tours.boitier);
      dessiner();
    },
    detruire() {
      e.detruit = true;
      taille.disconnect();
      vu.disconnect();
      removeEventListener('focus', reprise);
      document.removeEventListener('visibilitychange', reprise);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      zone.innerHTML = '';
    },
  };
}
