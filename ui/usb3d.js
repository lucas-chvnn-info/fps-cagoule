// Tes prises USB en 3D (WebGL2, sans bibliothèque) : chaque appareil relié à son contrôleur par un câble où passent ses données,
// d'autant plus vite que la prise est rapide. Orange : l'appareil roule au ralenti.

import { cube, mul, perspective, programmeGl, regarder } from './math3d.js';

const PAS = 2.5, MAX = 900, MAILLONS = 34;
const BLEU = [0.2, 0.45, 1], ORANGE = [1, 0.62, 0.26], GRIS = [0.27, 0.29, 0.34], SOMBRE = [0.13, 0.14, 0.17];
/** Impulsions par seconde selon la vitesse */
const RYTHME = [0.18, 0.26, 0.42, 0.75, 1];

/** Boîtes de chaque objet : [x, y, z, largeur, profondeur, hauteur, couleur (null : celle de l'appareil), lueur] */
const MODELES = {
  souris: [[0, 0, 0.17, 0.78, 1.3, 0.2, GRIS, 0], [0, 0.2, 0.32, 0.68, 0.8, 0.12, GRIS, 0], [-0.18, -0.4, 0.3, 0.3, 0.44, 0.07, SOMBRE, 0], [0.18, -0.4, 0.3, 0.3, 0.44, 0.07, SOMBRE, 0], [0, -0.42, 0.36, 0.07, 0.24, 0.1, null, 0.7], [0, 0.3, 0.39, 0.22, 0.22, 0.03, null, 0.5]],
  clavier: [[0, 0, 0.16, 1.95, 0.85, 0.18, SOMBRE, 0], ...[-0.27, 0, 0.27].flatMap((y, r) => [-0.78, -0.47, -0.16, 0.15, 0.46, 0.77].map((x, i) => [x, y, 0.3, 0.25, 0.2, 0.12, (r === 1 && i < 3) || (r === 2 && i === 1) ? null : GRIS, (r === 1 && i < 3) || (r === 2 && i === 1) ? 0.45 : 0]))],
  manette: [[0, 0, 0.34, 1.3, 0.62, 0.32, GRIS, 0], [-0.68, -0.22, 0.28, 0.4, 0.85, 0.36, GRIS, 0], [0.68, -0.22, 0.28, 0.4, 0.85, 0.36, GRIS, 0], [-0.4, -0.05, 0.56, 0.22, 0.22, 0.16, SOMBRE, 0], [0.4, 0.05, 0.54, 0.2, 0.2, 0.1, null, 0.5], [0, 0.12, 0.52, 0.16, 0.16, 0.08, null, 0.8]],
  son: [[-0.62, 0, 0.55, 0.26, 0.6, 0.75, GRIS, 0], [0.62, 0, 0.55, 0.26, 0.6, 0.75, GRIS, 0], [-0.78, 0, 0.55, 0.06, 0.36, 0.42, null, 0.5], [0.78, 0, 0.55, 0.06, 0.36, 0.42, null, 0.5], [-0.6, 0, 1.15, 0.14, 0.2, 0.5, SOMBRE, 0], [0.6, 0, 1.15, 0.14, 0.2, 0.5, SOMBRE, 0], [0, 0, 1.45, 1.3, 0.24, 0.14, SOMBRE, 0]],
  camera: [[0, 0, 0.2, 0.7, 0.5, 0.12, GRIS, 0], [0, 0, 0.42, 0.14, 0.14, 0.4, GRIS, 0], [0, 0, 0.86, 1.15, 0.45, 0.5, SOMBRE, 0], [0, -0.26, 0.86, 0.34, 0.1, 0.34, null, 0.5], [0.42, -0.24, 0.98, 0.08, 0.06, 0.08, null, 1]],
  disque: [[0, 0, 0.26, 1.15, 1.4, 0.32, GRIS, 0], [0, 0, 0.44, 0.95, 1.2, 0.05, SOMBRE, 0], [-0.3, -0.5, 0.47, 0.3, 0.06, 0.05, null, 1]],
  reseau: [[0, 0, 0.26, 1.1, 0.8, 0.3, GRIS, 0], [-0.42, 0.3, 0.85, 0.08, 0.08, 1, SOMBRE, 0], [0.42, 0.3, 0.85, 0.08, 0.08, 1, SOMBRE, 0], [0, -0.41, 0.28, 0.6, 0.04, 0.06, null, 0.9]],
  autre: [[0, 0, 0.3, 0.85, 1.05, 0.36, GRIS, 0], [0, -0.1, 0.5, 0.4, 0.4, 0.06, null, 0.5]],
};
MODELES.bluetooth = [[0, 0, 0.28, 0.5, 1, 0.28, GRIS, 0], [0, -0.62, 0.28, 0.36, 0.26, 0.18, SOMBRE, 0], [0, 0.2, 0.44, 0.16, 0.3, 0.06, null, 0.9]];

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec3 pose; in vec3 dim; in vec4 teinte; uniform mat4 vp; out vec3 nn; out vec3 lp; out vec4 t; out float loin;
void main(){ vec3 w = p * dim + pose; nn = n; lp = p; t = teinte; gl_Position = vp * vec4(w, 1.); loin = w.y; }`;
const FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 lp; in vec4 t; in float loin; out vec4 o;
void main(){ float d = .32 + .55 * max(dot(normalize(nn), normalize(vec3(-.35, -.7, .75))), 0.);
 vec3 a = abs(lp) * 2.; float bord = smoothstep(.9, .99, max(min(a.x, a.y), max(min(a.y, a.z), min(a.x, a.z))));
 o = vec4((t.rgb * (d + t.a * 1.1) + t.rgb * bord * .25) * (1. - .06 * max(loin, 0.)), 1.); }`;

/** Courbe d'un câble, du contrôleur (k = 0) à l'appareil (k = 1), posée au sol */
export function cable(depart, arrivee, k) {
  const s = k * k * (3 - 2 * k);
  return [depart[0] + (arrivee[0] - depart[0]) * s, depart[1] + (arrivee[1] - depart[1]) * k, depart[2] + (arrivee[2] - depart[2]) * k - Math.sin(k * Math.PI) * 0.22];
}

export function creerUsb3d(zone, { surImage, surEchec } = {}) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const toile = zone.firstChild, gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) { zone.replaceChildren(); throw new Error('3D indisponible'); }
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 'pose', 'dim', 'teinte']), donnees = new Float32Array(MAX * 10), vao = gl.createVertexArray(), tampon = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, cube(), gl.STATIC_DRAW);
  for (const [a, o] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, o); }
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, donnees.byteLength, gl.DYNAMIC_DRAW);
  for (const [a, t, o] of [[2, 3, 0], [3, 3, 12], [4, 4, 24]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, t, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(a, 1); }
  gl.enable(gl.DEPTH_TEST);
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches, e = { objets: [], blocs: [], t: 0, avant: 0, demande: 0, visible: true, fini: false, vx: 0, sx: 0 };

  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden || !e.objets.length) return;
    if (ms - e.avant < 30) return demander();
    try { if (!prog.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.06, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.t += dt; e.sx += (e.vx - e.sx) * (1 - Math.exp(-dt * 4));
    let n = 0;
    const boite = (x, y, z, a, b, c, t, lueur) => { if (n < MAX) donnees.set([x, y, z, a, b, c, ...t, lueur], n++ * 10); };
    for (const b of e.blocs) {
      boite(b.x, 3.4, 0.35, b.l, 0.9, 0.7, SOMBRE, 0); boite(b.x, 2.94, 0.62, b.l - 0.2, 0.06, 0.06, BLEU, 0.9);
      for (const x of b.prises) { boite(x, 2.93, 0.3, 0.46, 0.06, 0.24, GRIS, 0); boite(x, 2.9, 0.33, 0.32, 0.06, 0.07, BLEU, 0.5); }
    }
    for (const o of e.objets) {
      for (const [x, y, z, a, b, c, t, l] of MODELES[o.genre] || MODELES.autre) boite(o.x + x, y - 1, z, a, b, c, t || o.teinte, t ? 0 : l);
      boite(o.x, -1, 0.02, 2.05, 1.75, 0.05, o.teinte.map((v) => v * 0.3), 0.1);
      const phase = calme ? 0.5 : (e.t * RYTHME[o.vitesse ?? 2] + o.decalage) % 1;
      for (let i = 0; i < MAILLONS; i++) {
        const k = (i + 0.5) / MAILLONS, [x, y, z] = cable([o.prise, 2.88, 0.3], [o.x, -0.3, 0.2], k), d = (phase - k + 1) % 1, vif = d < 0.22 ? 1 - d / 0.22 : 0;
        boite(x, y, z, 0.09 + vif * 0.07, 0.115, 0.07 + vif * 0.07, vif ? o.teinte.map((v) => Math.min(1, v + vif * 0.25)) : [0.34, 0.37, 0.44], vif);
      }
      if (o.hub) { const [x, y] = cable([o.prise, 2.88, 0.3], [o.x, -0.3, 0.2], 0.5); boite(x, y, 0.2, 0.75, 0.5, 0.26, GRIS, 0); boite(x, y - 0.26, 0.24, 0.5, 0.04, 0.05, o.teinte, 0.8); }
    }
    const large = e.objets.length * PAS, aspect = L / H, loin = Math.max(9.5, (large + 1) / aspect / 0.54), vp = mul(perspective(0.55, aspect, 1, 120), regarder([e.sx * 2.5, -loin * 0.84, loin * 0.62], [0, 0.75, 0]));
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.vp, false, vp);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferSubData(gl.ARRAY_BUFFER, 0, donnees, 0, n * 10); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n);
    const ou = (x, y) => { const w = vp[3] * x + vp[7] * y + vp[15]; return [((vp[0] * x + vp[4] * y + vp[12]) / w + 1) / 2 * toile.clientWidth, (1 - (vp[1] * x + vp[5] * y + vp[13]) / w) / 2 * toile.clientHeight]; };
    surImage?.(e.objets.map((o) => ou(o.x, -2.05)), e.objets.length > 1 ? ou(PAS, -2.05)[0] - ou(0, -2.05)[0] : 260);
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
    /** `r` : résultat de ranger() */
    montrer(r) {
      const n = r.appareils.length;
      e.objets = r.appareils.map((a, i) => ({ genre: a.genre, vitesse: a.vitesse, hub: !!a.hub, x: (i - (n - 1) / 2) * PAS, prise: 0, teinte: a.bride ? ORANGE : BLEU, decalage: (i * 0.37) % 1 }));
      e.blocs = Array.from({ length: r.controleurs }, (_, c) => {
        const l = e.objets.filter((_, i) => r.appareils[i].controleur === c), milieu = (l[0].x + l.at(-1).x) / 2, large = Math.max(1.5, l.length * 1.15);
        l.forEach((o, i) => { o.prise = milieu + (i - (l.length - 1) / 2) * 1.05; });
        return { x: milieu, l: large, prises: l.map((o) => o.prise) };
      });
      demander();
    },
    detruire,
  };
}
