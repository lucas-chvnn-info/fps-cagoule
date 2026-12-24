// Le chemin d'un clic en 3D (WebGL2, sans bibliothèque) : une impulsion traverse souris, jeu, processeur, carte et écran, au ralenti.
// Chaque dalle est aussi longue que le temps perdu dessus, et l'impulsion y passe le temps qu'il faut.

import { cube, mul, perspective, programmeGl, regarder } from './math3d.js';
import { largeurs } from './chemin.js';

const LARGE = 25, MAX = 140, TRAJET_S = 3.2, REPOS_S = 1.5;
const BLEU = [0.2, 0.45, 1], ORANGE = [1, 0.62, 0.26], GRIS = [0.27, 0.29, 0.34], SOMBRE = [0.13, 0.14, 0.17];

/** Boîtes de chaque objet : [x, y, z, largeur, profondeur, hauteur, couleur, lueur au repos] */
const pattes = [-0.6, -0.2, 0.2, 0.6].flatMap((d) => [[d, -0.95, 0.1, 0.12, 0.3, 0.08, GRIS, 0], [d, 0.95, 0.1, 0.12, 0.3, 0.08, GRIS, 0], [-0.95, d, 0.1, 0.3, 0.12, 0.08, GRIS, 0], [0.95, d, 0.1, 0.3, 0.12, 0.08, GRIS, 0]]);
const PUCE = [...pattes, [0, 0, 0.14, 1.7, 1.7, 0.16, SOMBRE, 0], [0, 0, 0.3, 1, 1, 0.2, null, 0.35]];
const MODELES = {
  souris: [[0, 0.15, 0.28, 0.95, 1.5, 0.4, GRIS, 0], [0, 0.35, 0.55, 0.85, 1.05, 0.2, GRIS, 0], [-0.25, -0.42, 0.53, 0.42, 0.62, 0.12, SOMBRE, 0], [0.25, -0.42, 0.53, 0.42, 0.62, 0.12, SOMBRE, 0], [0, -0.45, 0.62, 0.09, 0.32, 0.16, null, 0.7]],
  jeu: [[-0.8, 0, 0.95, 0.1, 0.12, 1.4, GRIS, 0], [0.8, 0, 0.95, 0.1, 0.12, 1.4, GRIS, 0], [0, 0, 1.65, 1.7, 0.12, 0.1, GRIS, 0], [0, 0, 0.25, 1.7, 0.12, 0.1, GRIS, 0], [-0.36, 0, 0.95, 0.38, 0.1, 0.08, null, 0.6], [0.36, 0, 0.95, 0.38, 0.1, 0.08, null, 0.6], [0, 0, 1.31, 0.08, 0.1, 0.38, null, 0.6], [0, 0, 0.59, 0.08, 0.1, 0.38, null, 0.6]],
  processeur: PUCE,
  calcul: PUCE,
  carte: [[0, 0, 0.75, 2.1, 0.5, 1.05, GRIS, 0], [-0.5, -0.28, 0.77, 0.78, 0.08, 0.78, SOMBRE, 0], [0.5, -0.28, 0.77, 0.78, 0.08, 0.78, SOMBRE, 0], [-0.5, -0.34, 0.77, 0.24, 0.06, 0.24, null, 0.5], [0.5, -0.34, 0.77, 0.24, 0.06, 0.24, null, 0.5], [-1.1, 0, 0.8, 0.07, 0.6, 1.4, GRIS, 0], [0, 0, 0.16, 1.4, 0.12, 0.14, null, 0.3]],
  attente: [-0.75, -0.25, 0.25, 0.75].map((x, i) => [x, 0.3 - i * 0.2, 0.75, 0.1, 1.3, 1.1, null, 0.05 + i * 0.12]),
  ecran: [[0, 0.1, 1.15, 2.1, 0.12, 1.3, SOMBRE, 0], [0, 0.02, 1.15, 1.95, 0.06, 1.15, null, 0.04], [0, 0.15, 0.35, 0.16, 0.12, 0.5, GRIS, 0], [0, 0.1, 0.12, 0.9, 0.6, 0.08, GRIS, 0]],
};

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec3 pose; in vec3 dim; in vec4 teinte; uniform mat4 vp; out vec3 nn; out vec3 w; out vec3 lp; out vec4 t;
void main(){ w = p * dim + pose; nn = n; lp = p; t = teinte; gl_Position = vp * vec4(w, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 w; in vec3 lp; in vec4 t; uniform vec4 pouls; out vec4 o;
void main(){ vec3 n = normalize(nn), v = pouls.xyz - w; float d = .3 + .55 * max(dot(n, normalize(vec3(-.35, -.7, .75))), 0.), l = length(v);
 vec3 a = abs(lp) * 2.; float bord = smoothstep(.9, .99, max(min(a.x, a.y), max(min(a.y, a.z), min(a.x, a.z))));
 vec3 c = t.rgb * (d + t.a * 1.1) + t.rgb * bord * .25; c += vec3(.45, .68, 1.) * pouls.w * (.25 + .75 * max(dot(n, v / max(l, .01)), 0.)) / (1. + l * l * 1.6);
 o = vec4(c, 1.); }`;

export function creerChemin3d(zone, { surImage, surEchec } = {}) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const toile = zone.firstChild, gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) { zone.replaceChildren(); throw new Error('3D indisponible'); }
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 'pose', 'dim', 'teinte']), donnees = new Float32Array(MAX * 10), vao = gl.createVertexArray(), tampon = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, cube(), gl.STATIC_DRAW);
  for (const [a, o] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, o); }
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, donnees.byteLength, gl.DYNAMIC_DRAW);
  for (const [a, t, o] of [[2, 3, 0], [3, 3, 12], [4, 4, 24]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, t, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(a, 1); }
  gl.enable(gl.DEPTH_TEST);
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches, e = { dalles: [], total: 1, t: 0, avant: 0, demande: 0, visible: true, fini: false, vx: 0, sx: 0 };

  /** Où en est l'impulsion : position, étape, temps réel écoulé */
  function pouls() {
    const k = calme ? 1 : Math.min(1, e.t / TRAJET_S);
    let ms = k * e.total;
    for (const [i, d] of e.dalles.entries()) {
      if (ms <= d.ms || i === e.dalles.length - 1) { const f = Math.min(1, ms / d.ms); return { x: d.x - d.l / 2 + d.l * f, i, ms: k * e.total, fin: k >= 1 }; }
      ms -= d.ms;
    }
    return { x: 0, i: 0, ms: 0, fin: false };
  }
  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden || !e.dalles.length) return;
    if (ms - e.avant < 30) return demander();
    try { if (!prog.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.06, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.t = (e.t + dt) % (TRAJET_S + REPOS_S); e.sx += (e.vx - e.sx) * (1 - Math.exp(-dt * 4));
    const p = pouls(), eclat = calme ? 0 : p.fin ? Math.max(0, 1 - (e.t - TRAJET_S) / REPOS_S) : 0;
    let n = 0;
    const boite = (x, y, z, a, b, c, t, lueur) => { if (n < MAX) donnees.set([x, y, z, a, b, c, ...t, lueur], n++ * 10); };
    e.dalles.forEach((d, i) => {
      const passe = !p.fin && p.i === i, vive = Math.max(0, (d.vive || 0) - dt * 1.6); d.vive = passe ? 1 : vive;
      boite(d.x, 0, -0.08, d.l - 0.14, 2.6, 0.16, d.teinte.map((v) => v * 0.42), d.vive * 0.22);
      boite(d.x, -1.36, -0.02, d.l - 0.14, 0.09, 0.2, d.teinte, 0.4 + d.vive * 0.5);
      for (const [x, y, z, a, b, c, t, l] of MODELES[d.id]) boite(d.x + x, y + 0.2, z, a, b, c, t || d.teinte, t ? 0 : l + d.vive * 0.7 + (d.id === 'ecran' ? eclat * 1.3 : 0));
    });
    if (!p.fin) for (let i = 0; i < 9; i++) { const x = p.x - i * 0.16, k = 1 - i / 9; if (x > -LARGE / 2) boite(x, -0.95, 0.24, 0.2 * k, 0.24 * k, 0.24 * k, [0.62, 0.8, 1], 1.1 * k); }
    const aspect = L / H, loin = Math.max(11.5, 45 / aspect), vp = mul(perspective(0.55, aspect, 1, 120), regarder([e.sx * 3, -loin, loin * 0.5], [0, 0, 0.1]));
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.vp, false, vp); gl.uniform4f(prog.u.pouls, p.x, -0.95, 0.7, p.fin ? 0 : 1.5);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferSubData(gl.ARRAY_BUFFER, 0, donnees, 0, n * 10); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n);
    surImage?.(p.ms, e.dalles.map((d) => { const x = d.x, y = -1.6, w = vp[3] * x + vp[7] * y + vp[15]; return [((vp[0] * x + vp[4] * y + vp[12]) / w + 1) / 2 * toile.clientWidth, (1 - (vp[1] * x + vp[5] * y + vp[13]) / w) / 2 * toile.clientHeight]; }), p.fin ? -1 : p.i);
    // Au repos quand l'app n'est pas au premier plan
    if (!calme && document.hasFocus()) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  toile.addEventListener('pointermove', (x) => { e.vx = (x.offsetX / toile.clientWidth) * 2 - 1; demander(); });
  toile.addEventListener('pointerleave', () => { e.vx = 0; });
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  vu.observe(zone); cadre.observe(zone); document.addEventListener('visibilitychange', demander); addEventListener('focus', demander);
  function detruire() {
    if (e.fini) return;
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect(); document.removeEventListener('visibilitychange', demander); removeEventListener('focus', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.replaceChildren();
  }
  return {
    /** `c` : résultat de chemin() ; `lent` : l'étape à montrer en orange */
    montrer(c, lent) {
      const l = largeurs(c.etapes);
      let x = -LARGE / 2;
      e.dalles = c.etapes.map((s, i) => { const d = { id: s.id, ms: s.ms, l: l[i] * LARGE, x: x + (l[i] * LARGE) / 2, teinte: s.id === lent ? ORANGE : BLEU }; x += d.l; return d; });
      e.total = c.total; e.t = 0; demander();
    },
    detruire,
  };
}
