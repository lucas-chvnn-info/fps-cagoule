// La mémoire vive en 3D (WebGL2, sans bibliothèque) : les barrettes du PC, dont chaque case s'allume selon le programme qui l'occupe.

import { cube, mul, perspective, programmeGl, regarder } from './math3d.js';

export const COLONNES = 64, LIGNES = 5, CASES = COLONNES * LIGNES;
const PAS = 0.2, ECART = 0.9, MAX = 460;
const BLEUS = [[0.32, 0.56, 1], [0.12, 0.3, 0.85], [0.42, 0.72, 1], [0.2, 0.42, 0.95], [0.3, 0.44, 0.78], [0.14, 0.36, 0.7]];
const AUTRES = [0.2, 0.24, 0.34], LIBRE = [0.12, 0.13, 0.165], PCB = [0.1, 0.11, 0.14], METAL = [0.42, 0.37, 0.24];

/** Occupant de chaque case : rang du programme, -1 pour le reste (Windows, petits programmes), -2 si elle est libre */
export function repartir(m, cases = CASES) {
  const pris = Math.max(0, m.totale_mo - m.libre_mo), somme = m.programmes.reduce((s, p) => s + p.mo, 0);
  // Des programmes se partagent de la mémoire : leur somme peut dépasser ce qui est vraiment pris
  const k = somme > pris && somme ? pris / somme : 1, parCase = m.totale_mo / cases, l = [];
  let cumul = 0;
  m.programmes.forEach((p, i) => { cumul += p.mo * k; while (l.length < cases && (l.length + 0.5) * parCase < cumul) l.push(i); });
  while (l.length < cases && (l.length + 0.5) * parCase < pris) l.push(-1);
  while (l.length < cases) l.push(-2);
  return l;
}

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec3 pose; in vec3 dim; in vec4 teinte; uniform mat4 vp; out vec3 nn; out vec4 t; out vec3 w;
void main(){ w = p * dim + pose; nn = n; t = teinte; gl_Position = vp * vec4(w, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 nn; in vec4 t; in vec3 w; uniform float balai; out vec4 o;
void main(){ float d = .35 + .6 * max(dot(normalize(nn), normalize(vec3(-.3, -.75, .6))), 0.);
 float passe = exp(-pow((w.x - balai) * 1.6, 2.)) * t.a;
 o = vec4(t.rgb * (d + t.a * .75 + passe * .8), 1.); }`;

export function creerMemoire3d(zone, { surCase, surEchec } = {}) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const toile = zone.firstChild, gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) { zone.replaceChildren(); throw new Error('3D indisponible'); }
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 'pose', 'dim', 'teinte']), donnees = new Float32Array(MAX * 10), vao = gl.createVertexArray(), tampon = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, cube(), gl.STATIC_DRAW);
  for (const [a, o] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, o); }
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, donnees.byteLength, gl.DYNAMIC_DRAW);
  for (const [a, t, o] of [[2, 3, 0], [3, 3, 12], [4, 4, 24]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, t, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(a, 1); }
  gl.enable(gl.DEPTH_TEST);
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { cases: null, barrettes: 2, vif: null, t: 0, plein: 0, avant: 0, demande: 0, visible: true, fini: false, vx: 0, sx: 0, vp: null, couleurs: new Float32Array(CASES * 4) };
  const parBarrette = () => COLONNES / e.barrettes;
  const abscisse = (c) => (c - (COLONNES - 1) / 2) * PAS + (Math.floor(c / parBarrette()) - (e.barrettes - 1) / 2) * ECART;
  const hauteur = (l) => 0.62 + l * 0.27;

  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden || !e.cases) return;
    if (ms - e.avant < 30) return demander();
    try { if (!prog.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.06, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.t += dt; e.sx += (e.vx - e.sx) * (1 - Math.exp(-dt * 4)); e.plein = calme ? 1 : Math.min(1, e.plein + dt / 1.1);
    let n = 0;
    const boite = (x, y, z, a, b, c, t, lueur) => { if (n < MAX) donnees.set([x, y, z, a, b, c, t[0], t[1], t[2], lueur], n++ * 10); };
    const long = parBarrette() * PAS + 0.24;
    for (let b = 0; b < e.barrettes; b++) {
      const x = (abscisse(b * parBarrette()) + abscisse((b + 1) * parBarrette() - 1)) / 2;
      boite(x, 0.1, 1.12, long, 0.1, 1.75, PCB, 0); boite(x, 0.1, 2.08, long, 0.2, 0.14, BLEUS[0], 0.75);
      boite(x, 0.1, 0.2, long - 0.3, 0.06, 0.2, METAL, 0.1); boite(x, 0.1, 0.05, long + 0.5, 0.42, 0.14, LIBRE, 0);
      for (const s of [-1, 1]) boite(x + s * (long / 2 + 0.14), 0.1, 0.35, 0.16, 0.3, 0.6, PCB, 0);
    }
    const front = e.plein * (COLONNES + 6), k = calme ? 1 : 1 - Math.exp(-dt * 9);
    for (let i = 0; i < CASES; i++) {
      const c = Math.floor(i / LIGNES), q = e.cases[i], allume = c < front && q !== -2, choisi = e.vif != null && q === e.vif;
      const base = !allume ? LIBRE : q === -1 ? AUTRES : BLEUS[q % BLEUS.length], att = e.vif == null || choisi || !allume ? 1 : 0.32;
      const lueur = !allume ? 0 : choisi ? 1 : (q === -1 ? 0.15 : 0.5) * att;
      for (let j = 0; j < 4; j++) { const but = j === 3 ? lueur : base[j] * att; e.couleurs[i * 4 + j] += (but - e.couleurs[i * 4 + j]) * k; }
      const o = i * 4;
      boite(abscisse(c), 0.02, hauteur(i % LIGNES), PAS * 0.8, 0.12, 0.215, [e.couleurs[o], e.couleurs[o + 1], e.couleurs[o + 2]], e.couleurs[o + 3]);
    }
    const large = COLONNES * PAS + e.barrettes * ECART, aspect = L / H, loin = Math.max(5.6, (large + 0.8) / aspect / 0.5), vp = mul(perspective(0.5, aspect, 0.5, 90), regarder([e.sx * loin * 0.05 - loin * 0.07, -loin * 0.97, 1.1 + loin * 0.2], [0, 0, 1.05]));
    e.vp = vp;
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.vp, false, vp);
    gl.uniform1f(prog.u.balai, calme ? 99 : ((e.t * 3.2) % (large * 1.9)) - large * 0.7);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferSubData(gl.ARRAY_BUFFER, 0, donnees, 0, n * 10); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n);
    // Au repos quand l'app n'est pas au premier plan
    if ((!calme && document.hasFocus()) || e.plein < 1) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  /** Occupant de la case la plus proche du pointeur, à l'écran */
  function sous(x, y) {
    if (!e.vp || !e.cases) return null;
    let mieux = null, d = 16 ** 2;
    const [l, h, v] = [toile.clientWidth, toile.clientHeight, e.vp];
    for (let i = 0; i < CASES; i++) {
      const a = abscisse(Math.floor(i / LIGNES)), z = hauteur(i % LIGNES), w = v[3] * a + v[11] * z + v[15];
      const dx = ((v[0] * a + v[8] * z + v[12]) / w + 1) / 2 * l - x, dy = (1 - (v[1] * a + v[9] * z + v[13]) / w) / 2 * h - y;
      if (dx * dx + dy * dy < d) { d = dx * dx + dy * dy; mieux = e.cases[i]; }
    }
    return mieux;
  }
  toile.addEventListener('pointermove', (x) => { e.vx = (x.offsetX / toile.clientWidth) * 2 - 1; const q = sous(x.offsetX, x.offsetY); if (q !== e.vif) { e.vif = q; surCase?.(q); } demander(); });
  toile.addEventListener('pointerleave', () => { e.vx = 0; e.vif = null; surCase?.(null); demander(); });
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  vu.observe(zone); cadre.observe(zone); document.addEventListener('visibilitychange', demander); addEventListener('focus', demander);
  function detruire() {
    if (e.fini) return;
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect(); document.removeEventListener('visibilitychange', demander); removeEventListener('focus', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.replaceChildren();
  }
  return {
    montrer(m, barrettes) { e.cases = repartir(m); e.barrettes = [1, 2, 4].includes(barrettes) ? barrettes : 2; demander(); },
    /** Rang d'un programme à mettre en lumière, ou null */
    choisir(q) { e.vif = q; demander(); },
    detruire,
  };
}
