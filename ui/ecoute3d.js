// Scène du test de casque (WebGL2, sans bibliothèque) : la mascotte et son casque au centre d'un radar.

import { mul, norme, perspective, programmeGl, regarder } from './math3d.js';

const RAYON = 5.2;
const VS = `#version 300 es
in vec3 p; in vec3 n; in float mat; uniform mat4 vp; uniform vec3 oeil; out vec3 k; out vec3 w; out float m; out vec3 v;
void main(){ k = n; w = p; m = mat; v = oeil - p; gl_Position = vp * vec4(p, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 k; in vec3 w; in float m; in vec3 v; uniform vec3 vrai; out vec4 o;
void main(){ vec3 n = normalize(k), r = normalize(v); float d = max(dot(n, normalize(vec3(-.4, -.3, .9))), 0.), f = pow(1. - max(dot(n, r), 0.), 3.);
 vec3 c = m < .5 ? vec3(.15, .16, .185) : m < 1.5 ? vec3(.085, .09, .11) : vec3(.12, .3, .75);
 c = c * (.35 + .85 * d) + vec3(.16, .36, .85) * f * (m < 1.5 ? .7 : .3);
 // Les pas éclairent la mascotte du côté d'où ils viennent
 c += vec3(.15, .4, 1.) * vrai.z * max(dot(n, vec3(vrai.xy, .1)), 0.) * .7;
 if (m < .5) { vec3 q = normalize(w - vec3(0., 0., 1.1)); float dev = step(0., q.y);
  float trou = dev * smoothstep(1.03, .97, length(vec2(q.x / .62, (q.z - .14) / .23)));
  c = mix(c, vec3(.03, .032, .042), trou);
  float oeilG = length(vec2((abs(q.x) - .27) / .15, (q.z - .14) / .075)); c += trou * vec3(.36, .62, 1.) * (smoothstep(1.05, .8, oeilG) + .35 * exp(-oeilG * 1.3)); }
 if (m > 1.5) c += vec3(.22, .5, 1.) * .8;
 o = vec4(c, 1.); }`;
const VS_SOL = `#version 300 es
in vec3 p; uniform mat4 vp; out vec2 q; void main(){ q = p.xy; gl_Position = vp * vec4(p, 1.); }`;
const FS_SOL = `#version 300 es
precision highp float; in vec2 q; uniform vec3 vrai, dit, survol; uniform float temps, onde; out vec4 o;
float trait(float d, float l){ return 1. - smoothstep(0., 1., abs(d) / (fwidth(d) * l + 1e-4)); }
float part(vec2 d, float larg){ float a = acos(clamp(dot(normalize(q), d), -1., 1.)); return smoothstep(larg, larg - .06, a); }
void main(){ float r = length(q), b = smoothstep(5., 4.2, r), a = atan(q.x, q.y), s = abs(fract(a / .7853982 + .5) - .5) * .7853982 * r;
 float g = trait(r - 1.75, 1.4) * .5 + trait(r - 3.1, 1.2) * .35 + trait(r - 4.45, 1.6) * .8 + trait(s, 1.) * .22 * step(1.75, r) * step(r, 4.45);
 float graduation = trait(abs(fract(a / .1308997 + .5) - .5) * .1308997 * r, 1.) * step(4.45, r) * step(r, 4.68);
 float anneau = step(1.75, r) * step(r, 4.45), pulse = exp(-abs(fract(temps * .22) * 5.4 - r) * 3.5) * .16;
 vec3 c = vec3(.2, .42, .95) * (g + graduation * .7 + pulse * b) + vec3(.05, .12, .3) * exp(-r * .5);
 c += vec3(.3, .5, 1.) * part(survol.xy, .39) * anneau * survol.z * .32;
 c += vec3(1., .68, .25) * part(dit.xy, .10) * anneau * dit.z * .75;
 c += vec3(.25, .55, 1.) * part(vrai.xy, .39) * anneau * vrai.z * .6;
 // L'onde part de l'endroit des pas et traverse le radar
 c += vec3(.3, .6, 1.) * vrai.z * exp(-pow(distance(q, vrai.xy * 3.6) - onde * 4.5, 2.) * 7.) * exp(-onde * 1.4) * b;
 float ombre = exp(-r * r * .55) * .55, t = clamp(max(max(c.r, c.g), c.b), 0., 1.); o = vec4(c, max(t, ombre * (1. - t))); }`;

/** Buste, tête et casque. [position, normale, matière] : 0 tissu, 1 casque, 2 lumière */
function mascotte() {
  const o = [];
  const surface = (f, l, h, mat) => {
    const sommet = (i, j) => { const [p, n] = f((i / l) * 2 * Math.PI, j / h); return [...p, ...norme(n), mat]; };
    for (let j = 0; j < h; j++) for (let i = 0; i < l; i++) { const [a, b, c, d] = [sommet(i, j), sommet(i + 1, j), sommet(i + 1, j + 1), sommet(i, j + 1)]; o.push(...a, ...b, ...c, ...a, ...c, ...d); }
  };
  const ellipse = ([cx, cy, cz], [rx, ry, rz], mat, haut = 1) => surface((a, t) => {
    const b = t * Math.PI * haut, u = [Math.cos(a) * Math.sin(b), Math.sin(a) * Math.sin(b), Math.cos(b)];
    return [[cx + u[0] * rx, cy + u[1] * ry, cz + u[2] * rz], [u[0] / rx, u[1] / ry, u[2] / rz]];
  }, 40, 24, mat);
  ellipse([0, 0, 1.1], [0.74, 0.84, 0.98], 0);
  ellipse([0, -0.05, 0], [1.3, 0.72, 0.42], 0, 0.5);
  // Arceau, d'une oreille à l'autre
  surface((a, t) => {
    const b = -0.12 + t * (Math.PI + 0.24), [x, z] = [Math.cos(b), Math.sin(b)], n = [x * Math.cos(a), Math.sin(a), z * Math.cos(a)];
    return [[x * 0.9 + n[0] * 0.07, n[1] * 0.15, 1.12 + z * 1.08 + n[2] * 0.07], n];
  }, 14, 36, 1);
  for (const s of [-1, 1]) {
    // Coque de l'oreillette : profil tourné autour de l'axe des oreilles
    const profil = [[0.68, 0.3], [0.7, 0.4], [0.86, 0.42], [0.98, 0.36], [1.02, 0.25], [1.02, 0]];
    surface((a, t) => {
      const i = Math.min(profil.length - 2, Math.floor(t * (profil.length - 1))), u = t * (profil.length - 1) - i, [A, B] = [profil[i], profil[i + 1]];
      const x = A[0] + (B[0] - A[0]) * u, r = A[1] + (B[1] - A[1]) * u, [nx, nr] = [A[1] - B[1], B[0] - A[0]];
      return [[s * x, Math.cos(a) * r, 1.08 + Math.sin(a) * r], [s * nx, Math.cos(a) * nr, Math.sin(a) * nr]];
    }, 28, 15, 1);
    surface((a, t) => { const b = t * 2 * Math.PI, r = 0.27 + Math.cos(b) * 0.025; return [[s * (1.02 + Math.sin(b) * 0.025), Math.cos(a) * r, 1.08 + Math.sin(a) * r], [s * Math.sin(b), Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b)]]; }, 32, 8, 2);
  }
  return new Float32Array(o);
}

/** `surChoix(angle)` : direction cliquée sur le radar, en degrés (0 devant, 90 à droite) */
export function creerEcoute3d(zone, { surChoix, surEchec } = {}) {
  const toile = document.createElement('canvas');
  toile.setAttribute('aria-hidden', 'true');
  zone.prepend(toile);
  const gl = toile.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) { toile.remove(); throw new Error('3D indisponible'); }
  const progs = [programmeGl(gl, VS_SOL, FS_SOL, ['p']), programmeGl(gl, VS, FS, ['p', 'n', 'mat'])];
  const corps = mascotte(), sol = new Float32Array([-RAYON, -RAYON, 0, RAYON, -RAYON, 0, -RAYON, RAYON, 0, RAYON, RAYON, 0]);
  const vaos = [sol, corps].map((d, i) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    for (const [a, n, de] of i ? [[0, 3, 0], [1, 3, 12], [2, 1, 24]] : [[0, 3, 0]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, n, gl.FLOAT, false, i ? 28 : 12, de); }
    return vao;
  });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { jeu: false, tour: calme ? 0 : 2.5, survol: null, vrai: null, dit: null, forces: [0, 0, 0], ages: 0, avant: 0, demande: 0, visible: true, fini: false, camera: null };
  const versDir = (angle) => [Math.sin((angle * Math.PI) / 180), Math.cos((angle * Math.PI) / 180)];
  const memoire = { survol: [0, 1], vrai: [0, 1], dit: [0, 1] };

  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    if (!e.jeu && ms - e.avant < 32) return demander();
    try { if (!progs.every((p) => p.pret())) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.05, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    // Au repos la caméra tourne ; pendant le test elle se place derrière la tête : la gauche est à gauche
    if (e.jeu) e.tour += (Math.round(e.tour / (2 * Math.PI)) * 2 * Math.PI - e.tour) * (calme ? 1 : 1 - Math.exp(-dt * 5));
    else if (!calme) e.tour += dt * 0.22;
    e.ages += dt;
    ['survol', 'vrai', 'dit'].forEach((nom, i) => {
      if (e[nom] !== null) memoire[nom] = versDir(e[nom]);
      e.forces[i] += ((e[nom] === null ? 0 : 1) - e.forces[i]) * (calme ? 1 : 1 - Math.exp(-dt * 12));
    });
    const loin = Math.max(1, 1.9 / (L / H)), oeil = [Math.sin(e.tour) * 8.7 * loin, -Math.cos(e.tour) * 8.7 * loin, 7.2 * loin], but = [Math.sin(e.tour) * 0.75, -Math.cos(e.tour) * 0.75, 0];
    const vp = mul(perspective(0.72, L / H, 0.5, 60), regarder(oeil, but));
    e.camera = { oeil, but, fov: 0.72 };
    const [survol, vrai, dit] = ['survol', 'vrai', 'dit'].map((nom, i) => [...memoire[nom], e.forces[i]]);
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(progs[0].p); gl.uniformMatrix4fv(progs[0].u.vp, false, vp);
    gl.uniform3fv(progs[0].u.vrai, vrai); gl.uniform3fv(progs[0].u.dit, dit); gl.uniform3fv(progs[0].u.survol, survol);
    gl.uniform1f(progs[0].u.temps, calme ? 0 : ms / 1000 % 1000); gl.uniform1f(progs[0].u.onde, calme ? 9 : e.ages);
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(vaos[0]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(progs[1].p); gl.uniformMatrix4fv(progs[1].u.vp, false, vp); gl.uniform3fv(progs[1].u.oeil, oeil); gl.uniform3fv(progs[1].u.vrai, vrai);
    gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(vaos[1]); gl.drawArrays(gl.TRIANGLES, 0, corps.length / 7);
    if (e.jeu || (!calme && document.hasFocus())) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };

  /** Direction du radar sous la souris, ou null (trop près du centre, ou au-dessus de l'horizon) */
  function viser(ev) {
    if (!e.jeu || !e.camera) return null;
    const c = toile.getBoundingClientRect(), { oeil, but, fov } = e.camera, t = Math.tan(fov / 2);
    const z = norme(but.map((x, i) => x - oeil[i])), x = norme([z[1], -z[0], 0]), y = [x[1] * z[2] - x[2] * z[1], x[2] * z[0] - x[0] * z[2], x[0] * z[1] - x[1] * z[0]];
    const [u, v] = [((ev.clientX - c.left) / c.width * 2 - 1) * t * (c.width / c.height), (1 - (ev.clientY - c.top) / c.height * 2) * t], d = z.map((q, i) => q + x[i] * u + y[i] * v);
    if (d[2] > -1e-3) return null;
    const k = -oeil[2] / d[2], [px, py] = [oeil[0] + d[0] * k, oeil[1] + d[1] * k];
    return Math.hypot(px, py) < 0.9 ? null : (Math.atan2(px, py) * 180 / Math.PI + 360) % 360;
  }
  const bouger = (ev) => { e.survol = viser(ev); toile.style.cursor = e.survol === null ? '' : 'pointer'; demander(); };
  toile.addEventListener('pointermove', bouger);
  toile.addEventListener('pointerleave', () => { e.survol = null; });
  toile.addEventListener('click', (ev) => { const a = viser(ev); if (a !== null) surChoix?.(a); });

  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  vu.observe(zone); cadre.observe(zone); addEventListener('focus', demander); document.addEventListener('visibilitychange', demander);
  function detruire() {
    if (e.fini) return;
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect();
    removeEventListener('focus', demander); document.removeEventListener('visibilitychange', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); toile.remove();
  }
  demander();

  return {
    jouer(oui) { e.jeu = oui; e.survol = null; demander(); },
    /** Direction choisie au clavier */
    designer(angle) { e.survol = angle; demander(); },
    /** Montre la vraie direction et la réponse ; sans argument, les efface */
    reveler(vrai = null, dit = null) { e.vrai = vrai; e.dit = dit; e.ages = 0; if (vrai !== null) e.survol = null; demander(); },
    detruire,
  };
}
