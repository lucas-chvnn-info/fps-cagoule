// Les parties d'un jeu en relief (WebGL2, sans bibliothèque) : une crête par partie, la plus récente devant.
// Hauteur = FPS depuis zéro, de gauche à droite = du début à la fin de la partie. Orange : gros creux.

import { mul, perspective, programmeGl, regarder } from './math3d.js';

export const POINTS = 120, MAX_CRETES = 16;
const LARGE = 26, HAUT = 6.2, PAS = 1.5;

/** Les parties à montrer pour ce jeu, de la plus récente à la plus ancienne. `sessions` : même ordre. Trop peu : liste vide */
export function choisirParties(sessions, jeu, min = 3) {
  const l = sessions.filter((s) => s.jeu === jeu && s.courbe?.length >= 10 && s.moyenne > 0).slice(0, MAX_CRETES);
  return l.length >= min ? l : [];
}

/** Courbe ramenée à `n` points : moyenne de chaque tranche, sauf un gros creux, qui reste visible */
export function resumer(courbe, n = POINTS) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * courbe.length, b = ((i + 1) / n) * courbe.length, l = courbe.slice(Math.floor(a), Math.max(Math.floor(a) + 1, Math.ceil(b)));
    const m = l.reduce((t, v) => t + v, 0) / l.length, bas = Math.min(...l);
    return bas < m * 0.7 ? bas : m;
  });
}

/** Crête sous le pointeur : `cretes` de l'avant vers l'arrière, chacune en points écran [x, yHaut, yBas] triés par x */
export function viser(cretes, x, y, marge = 5) {
  for (let c = 0; c < cretes.length; c++) {
    const l = cretes[c], i = l.findIndex((p) => p[0] >= x);
    if (i < 1) continue;
    const [a, b] = [l[i - 1], l[i]], k = (x - a[0]) / (b[0] - a[0] || 1);
    if (y >= a[1] + (b[1] - a[1]) * k - marge && y <= a[2] + (b[2] - a[2]) * k) return c;
  }
  return -1;
}

const VS = `#version 300 es
in vec3 q; uniform mat4 vp; uniform vec2 pose; out float d; out float x; out float h; out float z;
void main(){ x = q.x; h = q.y; z = q.y * q.z * pose.y; d = q.y * pose.y - z; gl_Position = vp * vec4((q.x - .5) * ${LARGE.toFixed(1)}, pose.x, z, 1.); }`;
const FS = `#version 300 es
precision highp float; in float d; in float x; in float h; in float z; uniform vec4 etat; uniform float moy; out vec4 o;
void main(){ float px = max(length(vec2(dFdx(d), dFdy(d))), 1e-5), trait = 1. - smoothstep(1., 2.1, d / px / etat.w);
 float vif = etat.x, loin = etat.y, balai = exp(-pow((x - etat.z) * 14., 2.));
 vec3 bleu = mix(vec3(.25, .38, .68), vec3(.44, .62, 1.), vif), creux = vec3(1., .69, .28);
 vec3 ligne = mix(bleu, creux, smoothstep(.76, .66, h / moy)) * mix(1., .68, loin * (1. - vif)) + vec3(.4, .5, .6) * balai;
 vec3 fond = mix(vec3(.075, .08, .095), vec3(.10, .17, .36), (vif * .8 + .12) * smoothstep(0., ${HAUT.toFixed(1)}, z)) + vec3(.06, .12, .28) * balai;
 o = vec4(mix(fond, ligne, trait), 1.); }`;

export function creerRelief3d(zone, { surChoix, surSurvol, surImage, surEchec } = {}) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const toile = zone.firstChild, gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) throw new Error('3D indisponible');
  const prog = programmeGl(gl, VS, FS, ['q']), vao = gl.createVertexArray(), tampon = gl.createBuffer(), SOMMETS = POINTS * 2;
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.enable(gl.DEPTH_TEST);

  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches, borner = (v, a, b) => Math.min(b, Math.max(a, v));
  const e = { cretes: [], choisie: -1, survolee: -1, temps: 0, avant: 0, demande: 0, visible: true, fini: false, tour: 0.3, pente: 0.4, prise: null, ecran: [], repere: false };

  function vue(L, H) {
    const f = (e.cretes.length - 1) * PAS, c = [0, f / 2, HAUT * 0.36], r = 44, p = Math.cos(e.pente);
    const vp = mul(perspective(0.5, L / H, 1, 200), regarder([c[0] + Math.sin(e.tour) * p * r, c[1] - Math.cos(e.tour) * p * r, c[2] + Math.sin(e.pente) * r], c));
    // Cadrage : tout le relief tient dans la zone, quels que soient l'angle et le nombre de crêtes
    const coins = [];
    for (const x of [-LARGE / 2, LARGE / 2]) for (const y of [0, f]) for (const z of [0, HAUT]) { const [a, b] = projeter(vp, x, y, z); coins.push([a, b]); }
    const [gx, gy] = [0, 1].map((k) => { const v = coins.map((q) => q[k]); return [Math.min(...v), Math.max(...v)]; });
    // Marge à droite pour les étiquettes
    const libre = 2 - 2 * (110 / L) - 0.08, zx = libre / (gx[1] - gx[0]), zy = 1.8 / (gy[1] - gy[0]), zoom = Math.min(zx, zy), etirer = Math.min(zx, zoom * 1.5);
    const dx = -0.96 + (libre - (gx[1] - gx[0]) * etirer) / 2 - gx[0] * etirer, dy = (-(gy[0] + gy[1]) / 2) * zoom;
    for (let k = 0; k < 4; k++) { const w = vp[k * 4 + 3]; vp[k * 4] = vp[k * 4] * etirer + dx * w; vp[k * 4 + 1] = vp[k * 4 + 1] * zoom + dy * w; }
    return vp;
  }
  const projeter = (vp, x, y, z) => { const v = [0, 1, 3].map((l) => vp[l] * x + vp[4 + l] * y + vp[8 + l] * z + vp[12 + l]); return [v[0] / v[2], v[1] / v[2]]; };

  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden || !e.cretes.length) return;
    try { if (!prog.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.05, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.temps += dt;
    const n = e.cretes.length, vp = vue(L / r, H / r), pointE = (x, y, z) => { const [a, b] = projeter(vp, x, y, z); return [((a + 1) / 2) * (L / r), ((1 - b) / 2) * (H / r)]; };
    let bouge = false;
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.vp, false, vp); gl.bindVertexArray(vao);
    // Du fond vers l'avant : les crêtes se lèvent, puis un reflet les traverse une fois
    const duree = calme ? 0 : 0.9 + n * 0.05 + 1.3;
    e.cretes.forEach((c, i) => {
      const but = i === e.choisie ? 1 : i === e.survolee ? 0.6 : 0;
      if (Math.abs(but - c.vif) > 0.01) bouge = true;
      c.vif = calme ? but : c.vif + (but - c.vif) * (1 - Math.exp(-dt * 10));
      const t = calme ? 1 : borner((e.temps - (n - 1 - i) * 0.05) / 0.9, 0, 1), leve = Math.max(0.001, 1 - (1 - t) ** 3);
      gl.uniform2f(prog.u.pose, i * PAS, leve);
      gl.uniform4f(prog.u.etat, c.vif, n > 1 ? i / (n - 1) : 0, calme ? -9 : (e.temps - 0.9 - (n - 1 - i) * 0.05) * 1.1 - 0.15, r * (1 + c.vif * 0.5));
      gl.uniform1f(prog.u.moy, c.moy);
      gl.drawArrays(gl.TRIANGLE_STRIP, i * SOMMETS, SOMMETS);
    });
    e.ecran = e.cretes.map((c, i) => c.h.map((h, k) => { const x = (k / (POINTS - 1) - 0.5) * LARGE, a = pointE(x, i * PAS, h), b = pointE(x, i * PAS, 0); return [a[0], a[1], b[1]]; }));
    // Étiquettes au bout de chaque crête, à droite
    surImage?.(e.ecran.map((l) => l.at(-1)), e.temps >= duree * 0.5);
    if (bouge || e.temps < duree) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  const place = (ev) => { const b = toile.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; };
  const survoler = (i, x, y) => { if (i !== e.survolee) { e.survolee = i; toile.style.cursor = i >= 0 ? 'pointer' : 'grab'; demander(); } surSurvol?.(i, x, y); };
  toile.addEventListener('pointerdown', (ev) => { if (ev.button) return; e.prise = { x: ev.clientX, y: ev.clientY, tour: e.tour, pente: e.pente, glisse: false }; toile.setPointerCapture(ev.pointerId); });
  toile.addEventListener('pointermove', (ev) => {
    const p = e.prise;
    if (!p) { const [x, y] = place(ev); return survoler(viser(e.ecran, x, y), x, y); }
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    if (!p.glisse && Math.hypot(dx, dy) < 5) return;
    if (!p.glisse) { p.glisse = true; survoler(-1); toile.style.cursor = 'grabbing'; }
    e.tour = borner(p.tour - dx * 0.004, -0.75, 0.75); e.pente = borner(p.pente + dy * 0.004, 0.16, 1.1);
    demander();
  });
  toile.addEventListener('pointerup', (ev) => { const p = e.prise; e.prise = null; toile.style.cursor = 'grab'; if (p && !p.glisse) { const i = viser(e.ecran, ...place(ev)); if (i >= 0) surChoix?.(i); } });
  toile.addEventListener('pointercancel', () => { e.prise = null; });
  toile.addEventListener('pointerleave', () => { if (!e.prise) survoler(-1); });
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  vu.observe(zone); cadre.observe(zone); document.addEventListener('visibilitychange', demander);
  function detruire() {
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect(); document.removeEventListener('visibilitychange', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.innerHTML = '';
  }

  return {
    /** Pose les parties (la plus récente d'abord), avec le lever de rideau */
    montrer(parties) {
      const courbes = parties.map((s) => resumer(s.courbe)), max = Math.max(1, ...courbes.flat()), d = new Float32Array(parties.length * SOMMETS * 3);
      e.cretes = courbes.map((l, i) => ({ h: l.map((v) => (v / max) * HAUT), moy: (parties[i].moyenne / max) * HAUT, vif: 0 }));
      e.cretes.forEach((c, i) => c.h.forEach((h, k) => d.set([k / (POINTS - 1), h, 1, k / (POINTS - 1), h, 0], (i * SOMMETS + k * 2) * 3)));
      gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
      Object.assign(e, { temps: 0, survolee: -1, choisie: -1, ecran: [] });
      demander();
    },
    choisir(i) { e.choisie = i; demander(); },
    detruire,
  };
}
