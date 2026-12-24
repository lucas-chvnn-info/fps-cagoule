// Le réacteur des optimisations (WebGL2, sans bibliothèque) : une cellule par optimisation, sur trois anneaux qui tournent
// autour d'un cœur d'énergie. Plus il y en a d'actives, plus le cœur brille ; une cellule qu'on active lui envoie son énergie.

import { mul, perspective, programmeGl, regarder } from './math3d.js';

export const ANNEAUX = [{ R: 1.62, axe: 0.35, pente: 0.3, sens: 1 }, { R: 2.12, axe: 2.5, pente: 0.22, sens: -0.7 }, { R: 2.62, axe: 4.4, pente: 0.12, sens: 0.45 }];
const PAR_CELLULE = 9, MAX = 160;

/** Range les cellules : les catégories restent groupées, les anneaux sont remplis selon leur tour */
export function ranger(cellules) {
  const n = cellules.length, tour = ANNEAUX.reduce((t, a) => t + a.R, 0), o = [];
  let i = 0;
  ANNEAUX.forEach((a, k) => {
    const m = k === ANNEAUX.length - 1 ? n - i : Math.round((n * a.R) / tour);
    for (let j = 0; j < m && i < n; j++, i++) o.push({ ...cellules[i], anneau: k, angle: (j / m) * Math.PI * 2, demi: Math.min(0.17, ((Math.PI * a.R) / m) * 0.72) });
  });
  return o;
}
/** Inclinaison d'un anneau : rotation de `pente` autour d'un axe horizontal (colonnes d'abord) */
export function incliner({ axe, pente }) {
  const x = Math.cos(axe), y = Math.sin(axe), c = Math.cos(pente), s = Math.sin(pente), t = 1 - c;
  return [t * x * x + c, t * x * y, -s * y, t * x * y, t * y * y + c, s * x, s * y, -s * x, c];
}
const MATS = ANNEAUX.map(incliner), RAYONS = ANNEAUX.map((a) => a.R);
export function placer(anneau, angle) {
  const R = RAYONS[anneau], m = MATS[anneau], x = Math.cos(angle) * R, y = Math.sin(angle) * R;
  return [m[0] * x + m[3] * y, m[1] * x + m[4] * y, m[2] * x + m[5] * y];
}

const COMMUN = 'uniform mat4 vp; uniform mat3 inclinaison[3];';
const CELLULE = [`#version 300 es
in vec3 p; in vec3 n; in vec4 a; in vec4 b; ${COMMUN} out vec3 nn; out vec3 lp; out vec4 vb; out vec3 monde;
void main(){ float c = cos(a.y), s = sin(a.y); mat3 r = mat3(c, s, 0., -s, c, 0., 0., 0., 1.); int k = int(a.x);
 vec3 t = vec3(.2, a.w * 2., .46) * b.w; vec3 q = inclinaison[k] * (r * (p * t + vec3(a.z, 0., 0.))); nn = inclinaison[k] * (r * n); lp = p; vb = b; monde = q; gl_Position = vp * vec4(q, 1.); }`, `#version 300 es
precision highp float; in vec3 nn; in vec3 lp; in vec4 vb; in vec3 monde; out vec4 o;
void main(){ vec3 n = normalize(nn); float d = .3 + .55 * max(dot(n, normalize(vec3(-.4, -.6, .8))), 0.);
 // La lumière du cœur éclaire la face tournée vers lui
 float coeur = max(dot(n, -normalize(monde)), 0.);
 vec3 a = abs(lp) * 2.; float bord = smoothstep(.78, .96, max(min(a.x, a.y), max(min(a.y, a.z), min(a.x, a.z))));
 vec3 vive = mix(vec3(.22, .48, 1.), vec3(1., .62, .18), vb.y), c = mix(vec3(.17, .18, .21), vive, min(vb.x, 1.)) * d * mix(1., .62, min(vb.x, 1.));
 c += vive * min(vb.x, 1.) * (.1 + .75 * bord) + vec3(.12) * bord * (1. - min(vb.x, 1.)) + vec3(.3, .5, 1.) * coeur * .28;
 c += vec3(.75, .85, 1.) * (vb.z * .55 + max(vb.x - 1., 0.) * .8); o = vec4(c, 1.); }`];
const TUBE = [`#version 300 es
in vec2 p; ${COMMUN} uniform float R; uniform int k; out float v;
void main(){ float e = .018; v = p.y; vec3 q = vec3((R + e * cos(p.y)) * cos(p.x), (R + e * cos(p.y)) * sin(p.x), e * sin(p.y) - .3); gl_Position = vp * vec4(inclinaison[k] * q, 1.); }`, `#version 300 es
precision highp float; in float v; out vec4 o; void main(){ o = vec4(vec3(.2, .32, .62) * (.7 + .3 * sin(v)), 1.); }`];
const COEUR = [`#version 300 es
in vec3 p; uniform mat4 vp; uniform vec3 oeil; uniform float taille; out vec3 n; out vec3 vue;
void main(){ n = p; vec3 q = p * taille; vue = normalize(oeil - q); gl_Position = vp * vec4(q, 1.); }`, `#version 300 es
precision highp float; in vec3 n; in vec3 vue; uniform float temps; uniform float force; out vec4 o;
float h(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bruit(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
 return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main(){ vec3 q = n * 2.6 + vec3(0., 0., temps * .35); float b = bruit(q + 1.6 * bruit(q * 1.7 - temps * .2));
 float veine = pow(1. - abs(b * 2. - 1.), 5.), bord = pow(1. - max(dot(normalize(n), vue), 0.), 2.2);
 // Le milieu reste sombre : le nombre s'y lit
 vec3 c = vec3(.03, .06, .15) + vec3(.16, .38, 1.) * (veine * (.2 + .55 * force) * (.35 + bord) + bord * (.35 + 1.1 * force)); o = vec4(c, 1.); }`];
const HALO = [`#version 300 es
in vec2 p; uniform float aspect; uniform float rayon; out vec2 v; void main(){ v = p; gl_Position = vec4(p.x * rayon / aspect, p.y * rayon, .999, 1.); }`, `#version 300 es
precision highp float; in vec2 v; uniform float force; out vec4 o; void main(){ float d = max(0., 1. - length(v)); o = vec4(vec3(.12, .3, .9) * d * d * (.12 + .5 * force), 0.); }`];
const GRAIN = [`#version 300 es
in vec4 a; in vec4 b; ${COMMUN} uniform float temps; uniform float px; out float v; out float teinte;
void main(){ float t = fract(temps * .22 + float(gl_VertexID) * .381966), R = mix(a.z, .7, t * t), g = a.y + t * 1.1; teinte = b.y;
 v = b.x > .5 ? sin(t * 3.1416) : 0.; gl_Position = vp * vec4(inclinaison[int(a.x)] * vec3(cos(g) * R, sin(g) * R, 0.), 1.); gl_PointSize = v > 0. ? px * (1.6 + 1.6 * (1. - t)) : 0.; }`, `#version 300 es
precision highp float; in float v; in float teinte; out vec4 o; void main(){ float d = max(0., 1. - length(gl_PointCoord * 2. - 1.)); o = vec4(mix(vec3(.4, .65, 1.), vec3(1., .7, .3), teinte) * d * v, 0.); }`];

function boite() {
  const o = [];
  for (let f = 0; f < 6; f++) {
    const s = f % 2 ? 1 : -1, x = f >> 1, u = (x + 1) % 3, w = (x + 2) % 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const q = [0, 0, 0], n = [0, 0, 0]; q[x] = s / 2; q[u] = a / 2; q[w] = b / 2; n[x] = s; o.push(...q, ...n); }
  }
  return new Float32Array(o);
}
const grille = (nu, nv, f) => {
  const o = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) o.push(...f((i + a) / nu, (j + b) / nv));
  return new Float32Array(o);
};

export const OEIL = [0, -7.6, 4.4];
export const camera = (aspect) => mul(perspective(0.545 * Math.max(1, 1.42 / aspect), aspect, 1, 40), regarder(OEIL, [0, 0, 0]));

/** `surChoix(id)` au clic, `surSurvol(cellule, x, y)` ou `surSurvol(null)` */
export function creerReacteur3d(zone, { surEchec, surChoix, surSurvol } = {}) {
  const toile = zone.querySelector('canvas'), gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) throw new Error('3D indisponible');
  const P = { cellule: programmeGl(gl, ...CELLULE, ['p', 'n', 'a', 'b']), tube: programmeGl(gl, ...TUBE, ['p']), coeur: programmeGl(gl, ...COEUR, ['p']), halo: programmeGl(gl, ...HALO, ['p']), grain: programmeGl(gl, ...GRAIN, ['a', 'b']) };
  const forme = (donnees, dims) => {
    const vao = gl.createVertexArray(), pas = dims.reduce((x, y) => x + y, 0);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, donnees, gl.STATIC_DRAW);
    let o = 0;
    dims.forEach((d, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, d, gl.FLOAT, false, pas * 4, o * 4); o += d; });
    return { vao, n: donnees.length / pas };
  };
  const donnees = new Float32Array(MAX * 8), tampon = gl.createBuffer();
  const F = {
    cellule: forme(boite(), [3, 3]), halo: forme(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), [2]),
    tube: forme(grille(96, 6, (u, v) => [u * Math.PI * 2, v * Math.PI * 2]), [2]),
    coeur: forme(grille(36, 18, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI; return [Math.cos(a) * Math.sin(b), Math.sin(a) * Math.sin(b), Math.cos(b)]; }), [3]),
  };
  gl.bindVertexArray(F.cellule.vao); gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, donnees.byteLength, gl.DYNAMIC_DRAW);
  for (const [i, o] of [[2, 0], [3, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(i, 1); }
  // Les grains : plusieurs par cellule, lus dans le même tampon
  const grains = gl.createVertexArray(), dGrains = new Float32Array(MAX * PAR_CELLULE * 8), tGrains = gl.createBuffer();
  gl.bindVertexArray(grains); gl.bindBuffer(gl.ARRAY_BUFFER, tGrains); gl.bufferData(gl.ARRAY_BUFFER, dGrains.byteLength, gl.DYNAMIC_DRAW);
  for (const [i, o] of [[0, 0], [1, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, o); }
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches, incl = new Float32Array(MATS.flat());
  const e = { cellules: [], force: 0, tour: 0, temps: 0, avant: 0, demande: 0, visible: true, fini: false, souris: null, sur: null, elan: 0 };
  const angleDe = (c) => c.angle + e.tour * ANNEAUX[c.anneau].sens;

  function viser(vp, l, h) {
    if (!e.souris) return null;
    let mieux = null, dMin = 17;
    for (const c of e.cellules) {
      const q = placer(c.anneau, angleDe(c)), k = [0, 1, 3].map((i) => vp[i] * q[0] + vp[4 + i] * q[1] + vp[8 + i] * q[2] + vp[12 + i]);
      // À distance égale, celle de devant ; derrière le cœur, on ne la voit pas
      const d = Math.hypot(((k[0] / k[2] + 1) / 2) * l - e.souris[0], ((1 - k[1] / k[2]) / 2) * h - e.souris[1]) + (k[2] - 6) * 1.5;
      if (d < dMin) { dMin = d; mieux = c; }
    }
    return mieux;
  }
  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    if (ms - e.avant < 32) return demander();
    try { if (!Object.values(P).map((p) => p.pret()).every(Boolean)) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.06, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), l = toile.clientWidth, h = toile.clientHeight, L = Math.round(l * r), H = Math.round(h * r), k = 1 - Math.exp(-dt * 7);
    e.avant = ms;
    if (!L || !H || !e.cellules.length) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    const vp = camera(L / H), sur = viser(vp, l, h);
    if (sur !== e.sur) { e.sur = sur; toile.style.cursor = sur ? 'pointer' : ''; }
    surSurvol?.(sur, ...(e.souris || []));
    e.temps += dt; e.elan *= Math.exp(-dt * 1.6);
    // Les anneaux s'arrêtent sous la souris : on clique sans viser une cible qui bouge
    if (!calme && !e.souris) e.tour += dt * (0.07 + e.elan);
    let bouge = false, somme = 0;
    e.cellules.forEach((c, i) => {
      // Plusieurs activées d'un coup : elles s'allument à la chaîne
      if (c.attend > 0) { c.attend -= dt; bouge = true; }
      const but = c.attend > 0 ? c.but : c.etat ? 1 : 0;
      c.ne = Math.max(0, c.ne - dt);
      if (c.ne) bouge = true; else {
        if (Math.abs(but - c.lum) > 0.01 || c.choc > 0.01) bouge = true;
        if (but > c.but) { c.choc = 1.4; e.elan = Math.min(1.6, e.elan + 0.2); }
        c.but = but; c.lum = calme ? but : c.lum + (but - c.lum) * k; c.choc *= Math.exp(-dt * 2.4);
      }
      somme += c.lum;
      donnees.set([c.anneau, angleDe(c), RAYONS[c.anneau], c.demi, c.lum + (calme ? 0 : c.choc), c.etat === 'attente' ? 1 : 0, c === sur ? 1 : 0, 1], i * 8);
      for (let g = 0; g < PAR_CELLULE; g++) dGrains.set(donnees.subarray(i * 8, i * 8 + 8), (i * PAR_CELLULE + g) * 8);
    });
    const n = e.cellules.length;
    e.force += (somme / n + e.elan * 0.25 - e.force) * k;
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const dessiner = (nom, u = {}) => {
      const p = P[nom];
      gl.useProgram(p.p);
      if (p.u.vp) gl.uniformMatrix4fv(p.u.vp, false, vp);
      if (p.u['inclinaison[0]']) gl.uniformMatrix3fv(p.u['inclinaison[0]'], false, incl);
      for (const [cle, v] of Object.entries(u)) if (Array.isArray(v)) gl.uniform3fv(p.u[cle], v); else gl.uniform1f(p.u[cle], v);
      gl.bindVertexArray(F[nom]?.vao || grains);
      return p;
    };
    gl.depthMask(false);
    dessiner('halo', { aspect: L / H, rayon: 1.05, force: e.force }); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.depthMask(true);
    for (let i = 0; i < 3; i++) { const p = dessiner('tube', { R: RAYONS[i] }); gl.uniform1i(p.u.k, i); gl.drawArrays(gl.TRIANGLES, 0, F.tube.n); }
    dessiner('cellule'); gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferSubData(gl.ARRAY_BUFFER, 0, donnees, 0, n * 8); gl.drawArraysInstanced(gl.TRIANGLES, 0, F.cellule.n, n);
    dessiner('coeur', { oeil: OEIL, taille: 0.98 + (calme ? 0 : Math.sin(e.temps * 1.7) * 0.012 + e.elan * 0.05), temps: e.temps, force: e.force }); gl.drawArrays(gl.TRIANGLES, 0, F.coeur.n);
    if (!calme) {
      gl.depthMask(false);
      dessiner('grain', { temps: e.temps, px: r * h / 150 }); gl.bindBuffer(gl.ARRAY_BUFFER, tGrains); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dGrains, 0, n * PAR_CELLULE * 8); gl.drawArrays(gl.POINTS, 0, n * PAR_CELLULE);
      gl.depthMask(true);
    }
    if (bouge || (!calme && document.hasFocus())) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  const bouger = (ev) => { const b = toile.getBoundingClientRect(); e.souris = [ev.clientX - b.left, ev.clientY - b.top]; demander(); }, partir = () => { e.souris = null; surSurvol?.(null); demander(); }, choisir = () => e.sur && surChoix?.(e.sur.id);
  vu.observe(zone); cadre.observe(zone); addEventListener('focus', demander); document.addEventListener('visibilitychange', demander);
  toile.addEventListener('pointermove', bouger); toile.addEventListener('pointerleave', partir); toile.addEventListener('click', choisir);
  function detruire() {
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect();
    removeEventListener('focus', demander); document.removeEventListener('visibilitychange', demander);
    toile.removeEventListener('pointermove', bouger); toile.removeEventListener('pointerleave', partir); toile.removeEventListener('click', choisir);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return {
    /** `l` : [{ id, titre, etat: '' | 'actif' | 'attente' }] */
    montrer(l) {
      const avant = new Map(e.cellules.map((c) => [c.id, c])), premier = !e.cellules.length;
      let k = 0;
      const pas = Math.min(0.09, 2.6 / Math.max(1, l.filter((c) => !!c.etat !== !!avant.get(c.id)?.etat).length));
      e.cellules = ranger(l.slice(0, MAX)).map((c, i) => { const a = avant.get(c.id); const change = a && !!a.etat !== !!c.etat; return { ...c, attend: calme ? 0 : change ? k++ * pas : a?.attend ?? 0, lum: a?.lum ?? 0, but: a?.but ?? (premier ? 1 : 0), choc: a?.choc ?? 0, ne: a?.ne ?? (calme ? 0 : 0.25 + i * 0.014) }; });
      demander();
    },
    detruire,
  };
}
