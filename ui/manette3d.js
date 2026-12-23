// La manette en 3D (WebGL2, sans bibliothèque), sculptée au chargement : sticks, gâchettes et boutons suivent la vraie.

import { mul, perspective, programmeGl, regarder } from './math3d.js';
import { adoucir, boite, boudin, creuser, cylindre, long3, sculpter } from './sculpture.js';

const VS = `#version 300 es
in vec3 p; in vec3 n; uniform mat4 vp, m; out vec3 k; out vec3 w; out vec3 l;
void main(){ vec4 q = m * vec4(p, 1.); w = q.xyz; l = p; k = mat3(m) * n; gl_Position = vp * q; }`;
const FS = `#version 300 es
precision highp float; in vec3 k; in vec3 w; in vec3 l; uniform vec3 oeil, teinte; uniform float lueur, anneau; out vec4 o;
void main(){ vec3 n = normalize(k), v = normalize(oeil - w), r = reflect(-v, n);
 float d = max(dot(n, normalize(vec3(-.45, .55, .8))), 0.), f = pow(1. - max(dot(n, v), 0.), 3.), s = pow(max(dot(r, normalize(vec3(-.3, .65, .7))), 0.), 26.);
 vec3 c = teinte * (.32 + .95 * d) + vec3(.16, .36, .85) * f * .75 + vec3(.55, .66, .9) * s * .28;
 // Anneau lumineux autour des sticks
 c += vec3(.2, .48, 1.) * anneau * smoothstep(.035, .0, abs(length(l.xy) - .235)) * step(.02, l.z) * (.35 + lueur);
 c = mix(c, vec3(.2, .48, 1.) * (.75 + .5 * d) + vec3(.4) * s, clamp(lueur, 0., 1.) * (1. - anneau * .8));
 o = vec4(c, 1.); }`;
const VS_SIGNE = `#version 300 es
in vec2 p; uniform mat4 vp, m; uniform vec4 zone; out vec2 t; void main(){ t = zone.xy + (vec2(p.x, -p.y) * .5 + .5) * zone.zw; gl_Position = vp * m * vec4(p, 0., 1.); }`;
const FS_SIGNE = `#version 300 es
precision mediump float; in vec2 t; uniform sampler2D image; uniform float lueur; out vec4 o; void main(){ float a = texture(image, t).a; o = vec4(mix(vec3(.62, .75, 1.), vec3(1.), lueur) * a, a); }`;

const STICKS = [[-1.0, 0.36], [0.52, -0.2]], CROIX = [-0.52, -0.2], ABXY = [1.02, 0.36], ECART = 0.225;
const FACE = 0.3;

/** Coque : corps, deux poignées, creux des sticks et de la croix */
export function coque(x, y, z) {
  const a = Math.abs(x);
  let d = boite(x, y - 0.14, z, [1.34, 0.64, 0.28], 0.26);
  d = adoucir(d, boudin(a, y, z, [1.14, 0.2, -0.06], [1.5, -0.86, -0.22], 0.47, 0.37), 0.42);
  // Le bas s'arrondit entre les poignées
  d = creuser(d, long3(x, (y + 1.32) * 1.15, z * 0.5) - 0.8, 0.3);
  for (const [cx, cy] of [...STICKS, CROIX]) d = creuser(d, long3(x - cx, y - cy, (z - FACE - 0.16) * 1.3) - 0.36, 0.07);
  return d;
}
/** Hauteur de la coque à cet endroit, vue de face */
const relief = (x, y) => { let z = 0.8; while (z > 0 && coque(x, y, z) > 0) z -= 0.004; return z; };
const stick = (x, y, z) => { const tete = creuser(cylindre(x, y, z - 0.03, 0.25, 0.055, 0.045), long3(x, y, z - 0.52) - 0.47, 0.03); return adoucir(tete, cylindre(x, y, z + 0.14, 0.12, 0.17, 0.02), 0.06); };
const touche = (x, y, z) => cylindre(x, y, z, 0.105, 0.07, 0.035);
const petite = (x, y, z) => cylindre(x, y, z, 0.065, 0.05, 0.03);
const branche = (x, y, z) => boite(x, y - 0.145, z, [0.075, 0.105, 0.06], 0.03);
const tranche = (x, y, z) => boite(x, y + x * x * 0.22, z, [0.4, 0.085, 0.13], 0.07);
const gachette = (x, y, z) => adoucir(boite(x, y, z, [0.29, 0.15, 0.17], 0.12), boite(x, y + 0.02, z + 0.12, [0.27, 0.09, 0.12], 0.08), 0.12);

const deplacer = (x, y, z, pente = 0, cote = 0, tour = 0, t = 1) => {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(pente), Math.sin(pente), Math.cos(cote), Math.sin(cote), Math.cos(tour), Math.sin(tour)];
  const X = new Float32Array([1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1]), Y = new Float32Array([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1]), Z = new Float32Array([cz * t, sz * t, 0, 0, -sz * t, cz * t, 0, 0, 0, 0, t, 0, 0, 0, 0, 1]);
  const m = mul(mul(X, Y), Z);
  m[12] = x; m[13] = y; m[14] = z;
  return m;
};

/** Lettres Xbox ou symboles PlayStation, côte à côte : A B X Y ou croix rond carré triangle */
function signes(playstation) {
  const c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = 512; c.height = 128;
  Object.assign(x, { font: '700 84px "Segoe UI", system-ui, sans-serif', textAlign: 'center', textBaseline: 'middle', lineWidth: 11, lineCap: 'round', lineJoin: 'round', fillStyle: '#fff', strokeStyle: '#fff' });
  for (let i = 0; i < 4; i++) {
    const a = 64 + i * 128, b = 64, r = 32;
    if (!playstation) { x.fillText('ABXY'[i], a, b + 5); continue; }
    x.beginPath();
    if (i === 0) { x.moveTo(a - r, b - r); x.lineTo(a + r, b + r); x.moveTo(a + r, b - r); x.lineTo(a - r, b + r); }
    else if (i === 1) x.arc(a, b, r + 3, 0, 7);
    else if (i === 2) x.rect(a - r, b - r, r * 2, r * 2);
    else { x.moveTo(a, b - r - 4); x.lineTo(a + r + 4, b + r - 4); x.lineTo(a - r - 4, b + r - 4); x.closePath(); }
    x.stroke();
  }
  return c;
}

export function creerManette3d(zone, { surEchec } = {}) {
  const toile = document.createElement('canvas');
  toile.setAttribute('aria-hidden', 'true');
  zone.prepend(toile);
  const gl = toile.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) { toile.remove(); throw new Error('3D indisponible'); }
  const progs = [programmeGl(gl, VS, FS, ['p', 'n']), programmeGl(gl, VS_SIGNE, FS_SIGNE, ['p'])];
  const forme = (f, min, max, h) => {
    const d = sculpter(f, min, max, h), v = gl.createVertexArray();
    gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    for (const [a, o] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, o); }
    return { v, n: d.length / 6 };
  };
  const F = {
    coque: forme(coque, [-2.15, -1.55, -0.75], [2.15, 0.95, 0.6], 0.05), stick: forme(stick, [-0.32, -0.32, -0.38], [0.32, 0.32, 0.16], 0.022),
    touche: forme(touche, [-0.16, -0.16, -0.12], [0.16, 0.16, 0.12], 0.014), petite: forme(petite, [-0.11, -0.11, -0.09], [0.11, 0.11, 0.09], 0.012),
    branche: forme(branche, [-0.12, -0.02, -0.1], [0.12, 0.3, 0.1], 0.013), tranche: forme(tranche, [-0.48, -0.2, -0.2], [0.48, 0.16, 0.2], 0.02), gachette: forme(gachette, [-0.36, -0.22, -0.25], [0.36, 0.22, 0.32], 0.024),
  };
  const carre = gl.createVertexArray();
  gl.bindVertexArray(carre); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const image = gl.createTexture();
  function ecrireSignes(playstation) {
    gl.bindTexture(gl.TEXTURE_2D, image); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, signes(playstation)); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  ecrireSignes(false);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { axes: [0, 0, 0, 0], boutons: new Array(17).fill(0), lueurs: new Float32Array(17), branchee: false, secousse: 0, avant: 0, demande: 0, visible: true, fini: false };
  const GRIS = [0.17, 0.18, 0.205], NOIR = [0.075, 0.08, 0.095], POSITIONS = [[0, -ECART], [ECART, 0], [-ECART, 0], [0, ECART]], HAUTEURS = POSITIONS.map(([dx, dy]) => relief(ABXY[0] + dx, ABXY[1] + dy)), MILIEU = relief(0.24, 0.36), HAUT = relief(0, 0.56);

  function dessiner(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    if (!e.branchee && ms - e.avant < 32) return demander();
    try { if (!progs.every((p) => p.pret())) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.05, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.boutons.forEach((b, i) => { e.lueurs[i] = b > e.lueurs[i] ? b : Math.max(b, e.lueurs[i] - dt * 5); });
    e.secousse = Math.max(0, e.secousse - dt);
    const t = calme ? 0 : ms / 1000, b = e.boutons, x = e.axes, tremble = e.secousse > 0 && !calme ? Math.sin(ms * 0.35) * 0.012 : 0;
    // Au repos elle se balance ; branchée, elle penche un peu avec les sticks
    const pente = 0.3 + (e.branchee ? x[1] * 0.06 + x[3] * 0.06 : Math.sin(t * 0.6) * 0.08), cote = e.branchee ? (x[0] + x[2]) * 0.08 : Math.sin(t * 0.45) * 0.45;
    const loin = Math.max(1, 1.75 / (L / H)), oeil = [0, 0, 6.4 * loin], vp = mul(perspective(0.6, L / H, 0.5, 40), regarderFace(oeil)), monde = deplacer(tremble, 0.16, 0, pente, cote);
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const P = progs[0]; gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.vp, false, vp); gl.uniform3fv(P.u.oeil, oeil);
    const poser = (f, m, teinte, lueur = 0, anneau = 0) => { gl.uniformMatrix4fv(P.u.m, false, mul(monde, m)); gl.uniform3fv(P.u.teinte, teinte); gl.uniform1f(P.u.lueur, lueur); gl.uniform1f(P.u.anneau, anneau); gl.bindVertexArray(f.v); gl.drawArrays(gl.TRIANGLES, 0, f.n); };
    const l = e.lueurs;
    poser(F.coque, deplacer(0, 0, 0), GRIS);
    STICKS.forEach(([sx, sy], i) => poser(F.stick, deplacer(sx + x[i * 2] * 0.06, sy - x[i * 2 + 1] * 0.06, FACE + 0.13 - b[10 + i] * 0.05, x[i * 2 + 1] * 0.36, x[i * 2] * 0.36), NOIR, Math.max(l[10 + i], Math.hypot(x[i * 2], x[i * 2 + 1]) * 0.8), 1));
    POSITIONS.forEach(([dx, dy], i) => poser(F.touche, deplacer(ABXY[0] + dx, ABXY[1] + dy, HAUTEURS[i] + 0.02 - b[i] * 0.05), NOIR, l[i]));
    [0, Math.PI, Math.PI / 2, -Math.PI / 2].forEach((a, i) => poser(F.branche, deplacer(CROIX[0], CROIX[1], FACE - 0.03 - b[12 + i] * 0.03, 0, 0, a), NOIR, l[12 + i]));
    [-0.24, 0.24].forEach((dx, i) => poser(F.petite, deplacer(dx, 0.36, MILIEU + 0.01 - b[8 + i] * 0.025), NOIR, l[8 + i]));
    poser(F.petite, deplacer(0, 0.56, HAUT - 0.01, 0, 0, 0, 1.45), GRIS, e.branchee ? 0.85 : 0.25);
    [-1, 1].forEach((s, i) => {
      poser(F.tranche, deplacer(s * 0.96, 0.77 - b[4 + i] * 0.03, 0.03, 0, 0, s * -0.16), NOIR, l[4 + i]);
      // La gâchette bascule vers l'arrière, autant qu'on appuie
      poser(F.gachette, deplacer(s * 1.0, 0.84 - b[6 + i] * 0.09, -0.3 - b[6 + i] * 0.05, b[6 + i] * -0.45, 0, s * -0.16), NOIR, l[6 + i]);
    });
    gl.enable(gl.BLEND); gl.depthMask(false);
    const S = progs[1]; gl.useProgram(S.p); gl.uniformMatrix4fv(S.u.vp, false, vp); gl.bindTexture(gl.TEXTURE_2D, image); gl.bindVertexArray(carre);
    POSITIONS.forEach(([dx, dy], i) => { gl.uniformMatrix4fv(S.u.m, false, mul(monde, deplacer(ABXY[0] + dx, ABXY[1] + dy, HAUTEURS[i] + 0.095 - b[i] * 0.05, 0, 0, 0, 0.085))); gl.uniform4f(S.u.zone, i / 4, 0, 0.25, 1); gl.uniform1f(S.u.lueur, l[i]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); });
    gl.depthMask(true);
    if (e.branchee ? e.secousse > 0 || l.some((v, i) => v > b[i]) : !calme && document.hasFocus()) demander();
  }
  const regarderFace = (oeil) => regarder([oeil[0], -oeil[2] * 0.02, oeil[2]], [0, 0, 0]);
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(dessiner); };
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
    brancher(oui, playstation = false) { e.branchee = oui; if (oui) ecrireSignes(playstation); else { e.axes = [0, 0, 0, 0]; e.boutons.fill(0); } demander(); },
    montrer(axes, boutons) { e.axes = axes; for (let i = 0; i < 17; i++) e.boutons[i] = boutons[i] || 0; demander(); },
    secouer(s) { e.secousse = s; demander(); },
    detruire,
  };
}
