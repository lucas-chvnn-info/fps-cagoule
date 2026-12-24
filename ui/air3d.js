// Vue thermique du PC en 3D : couleurs de caméra infrarouge, et l'air qui entre, chauffe sur les pièces puis ressort.

/** Part de la palette : 25 °C → 0, 90 °C → 1 */
export const part = (t) => (t == null ? null : Math.min(1, Math.max(0, (t - 25) / 65)));

/** Même palette que celle du dessin, pour la légende : du bleu nuit au blanc */
export const PALETTE = [[0.03, 0.03, 0.14], [0.27, 0.05, 0.5], [0.72, 0.1, 0.42], [0.96, 0.38, 0.12], [1, 0.76, 0.2], [1, 0.98, 0.86]];
export const PALETTE_GLSL = `vec3 infra(float t){ vec3 k[6] = vec3[6](${PALETTE.map((c) => `vec3(${c.map((x) => x.toFixed(3)).join(',')})`).join(',')}); float x = clamp(t, 0., 1.) * 4.999; int i = int(x); return mix(k[i], k[i + 1], fract(x)); }`;

const TRAINE = 9;
/** Trajets de l'air selon les ventilateurs : [départ, virage, pièce chaude, sortie, phase, vitesse, pièce (0 processeur, 1 carte graphique)] */
export function courants(config = {}, { gpu = true, n = 90 } = {}) {
  const c = { forme: 'classique', avant: 3, cote: 0, dessus: 0, dessous: 0, arriere: 1, froid: 'air', place: 'dessus', radiateur: 240, ...config };
  // Suite toujours pareille : pas de saut d'air quand la scène est refaite
  let g = 7;
  const h = () => ((g = (g * 16807) % 2147483647) / 2147483647), autour = (r) => (h() * 2 - 1) * r;
  const entrees = { 0: [[20, 5]], 1: [[26.5, 5]], 2: [[20, 5], [33, 5]], 3: [[13.5, 5], [26.5, 5], [39.5, 5]] }[c.avant];
  // Aquarium : l'air vient du fond à droite et d'en bas. Sans ventilateur là, il passe par la grille du bas.
  const aquarium = c.forme === 'aquarium', cote = c.froid === 'aio' && c.place === 'cote' ? c.radiateur / 120 : c.cote;
  const autres = !aquarium ? [] : [
    ...{ 0: [], 1: [23.8], 2: [17.8, 29.8], 3: [11.6, 23.8, 36] }[cote].map((z) => (x, y) => [[13.6 + x, 15, z + y], [11 + x * 0.6, -3, z + y]]),
    ...{ 0: cote ? [] : [0], 1: [0], 2: [-6.1, 6.1], 3: [-12.2, 0, 12.2] }[c.dessous].map((cx) => (x, y) => [[cx + x, -4.2 + y, -4], [cx + x * 0.6, -4.4, 10]]),
  ];
  const sorties = [];
  if (c.arriere) sorties.push(() => [-28, -4.5 + autour(3.5), 37 + autour(3.5)]);
  const haut = c.froid === 'aio' && c.place === 'dessus' ? c.radiateur / 120 : c.dessus;
  for (let i = 0; i < haut; i++) sorties.push(() => [-13 + i * 11 + autour(4), -4.4 + autour(3.5), 53]);
  // Sans ventilateur qui souffle dehors, l'air sort par la grille arrière
  if (!sorties.length) sorties.push(() => [-27, -2 + autour(5), 18 + autour(5)]);
  return Array.from({ length: n }, (_, i) => {
    const autre = aquarium ? autres[i % autres.length] : null, [z, r] = autre ? [20, 5] : entrees[i % entrees.length], a = h() * Math.PI * 2, d = Math.sqrt(h()) * r;
    const [depart, milieu] = autre ? autre(Math.cos(a) * d, Math.sin(a) * d) : ((q) => [q, [10, q[1] * 0.8 - 2, q[2]]])([27, Math.cos(a) * d, z + Math.sin(a) * d]), vers = gpu && (autre ? depart[2] : z) < 30 && i % 3 ? 1 : 0;
    return [depart, milieu, vers ? [-4 + autour(9), -5 + autour(3), 20 + autour(4)] : [-6 + autour(4), -5 + autour(3), 35 + autour(5)], sorties[Math.floor(h() * sorties.length)](), h(), 0.13 + h() * 0.08, vers];
  });
}

export const VS_AIR = `#version 300 es
in vec3 a; in vec3 b; in vec3 c; in vec3 d; in vec4 r; uniform mat4 vp; uniform float temps; uniform float px; uniform vec2 chaud; out float alpha; out float ch;
void main(){ float t = fract(temps * r.y + r.x) - r.z * .055, u = 1. - t; ch = mix(.1, max(.1, r.w > .5 ? chaud.y : chaud.x) * .92, smoothstep(.4, .72, t));
 vec3 q = u * u * u * a + 3. * u * u * t * b + 3. * u * t * t * c + t * t * t * d; gl_Position = vp * vec4(q, 1.);
 alpha = t <= 0. ? 0. : smoothstep(0., .12, t) * (1. - smoothstep(.86, 1., t)) * (1. - r.z * .85); gl_PointSize = alpha > 0. ? px * (1. - r.z * .55) / gl_Position.w : 0.; }`;
export const FS_AIR = `#version 300 es
precision highp float; in float alpha; in float ch; uniform float force; out vec4 o; ${PALETTE_GLSL}
void main(){ float d = max(0., 1. - length(gl_PointCoord * 2. - 1.)); vec3 froid = vec3(.35, .65, 1.); o = vec4(mix(froid, infra(ch), smoothstep(.15, .4, ch)), d * alpha * force); }`;

/** Tampon pour la carte graphique : chaque grain laisse une traîne */
export function grains(l) {
  const o = [];
  for (const [a, b, c, d, phase, vitesse, vers] of l) for (let i = 0; i < TRAINE; i++) o.push(...a, ...b, ...c, ...d, phase, vitesse, i / (TRAINE - 1), vers);
  return new Float32Array(o);
}
