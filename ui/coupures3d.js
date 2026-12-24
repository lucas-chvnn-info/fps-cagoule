// Les blocages du processeur en 3D, en direct (WebGL2, sans bibliothèque) : une rangée par famille de pilotes, une barre par dixième de seconde.
// Une barre qui traverse la nappe dure plus d'une milliseconde : c'est une saccade.

import { mul, perspective, programmeGl, regarder } from './math3d.js';

export const COLONNES = 64, RANGS = 6;
/** Colonnes d'avance : elles attendent à droite que le défilement les amène */
const AVANCE = 12;
const PAS = 0.5, ECART = 1.5, LARGE = COLONNES * PAS, HAUT = 5.2;

/** Hauteur d'un blocage (µs) : la racine laisse voir les petits sans écraser les gros. 1 ms → 0,6 de la hauteur */
export const hauteur = (us) => HAUT * Math.min(1, Math.sqrt(Math.max(0, us) / 2800));
/** 0 : bleu, 1 : orange (une demi-milliseconde), 2 : rouge (une milliseconde) */
export const alerte = (us) => Math.min(2, Math.max(0, us < 400 ? 0 : us < 1000 ? (us - 400) / 600 : 1 + Math.min(1, (us - 1000) / 200)));

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec4 pose; in float al; uniform mat4 vp; out vec3 nn; out float a; out float z; out float bord; out float recent;
void main(){ vec3 q = vec3(p.xy * vec2(.4, .8) + pose.xy, p.z * max(pose.z, .04)); nn = n; a = al; z = q.z; bord = p.z; recent = pose.w; gl_Position = vp * vec4(q, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 nn; in float a; in float z; in float bord; in float recent; out vec4 o;
void main(){ vec3 b = a < 1. ? mix(vec3(.2, .44, .98), vec3(1., .66, .26), smoothstep(0., .3, a)) : mix(vec3(1., .66, .26), vec3(1., .27, .24), a - 1.);
 float d = .36 + .5 * max(dot(normalize(nn), normalize(vec3(-.3, -.75, .7))), 0.); vec3 c = b * d * (.5 + .5 * smoothstep(0., 3.5, z)) + b * smoothstep(.93, 1., bord) * .7 + b * recent * .8;
 o = vec4(c * min(1., .25 + z * 3.), 1.); }`;
const VS_N = `#version 300 es
in vec2 p; uniform mat4 vp; uniform float h; out vec2 w; void main(){ w = p; gl_Position = vp * vec4(p, h, 1.); }`;
const FS_N = `#version 300 es
precision highp float; in vec2 w; uniform vec4 teinte; uniform vec2 taille; out vec4 o;
void main(){ vec2 g = abs(fract(w / vec2(2., ${ECART.toFixed(1)}) + vec2(0., .5)) - .5) / fwidth(w / vec2(2., ${ECART.toFixed(1)})); float l = 1. - min(min(g.x, g.y), 1.), b = smoothstep(taille.x, taille.x - 4., abs(w.x)) * smoothstep(taille.y, taille.y - .8, abs(w.y)); o = vec4(teinte.rgb, (teinte.a * .35 + l * teinte.a) * b); }`;

export function creerCoupures3d(zone, { surPlace, surEchec } = {}) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const toile = zone.firstChild, gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) { zone.replaceChildren(); return null; }
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 'pose', 'al']), nappe = programmeGl(gl, VS_N, FS_N, ['p']), MAX = (COLONNES + AVANCE) * RANGS, donnees = new Float32Array(MAX * 5);
  const forme = [];
  for (let f = 0; f < 6; f++) {
    const s = f % 2 ? 1 : -1, x = f >> 1, u = (x + 1) % 3, v = (x + 2) % 3, n = [0, 0, 0]; n[x] = s;
    const coin = (a, b) => { const q = [0, 0, 0]; q[x] = s / 2; q[u] = a / 2; q[v] = b / 2; q[2] += 0.5; return q; };
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) forme.push(...coin(a, b), ...n);
  }
  const vao = gl.createVertexArray(), tampon = gl.createBuffer(), vn = gl.createVertexArray();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(forme), gl.STATIC_DRAW);
  for (const [a, o] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, o); }
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, donnees.byteLength, gl.DYNAMIC_DRAW);
  for (const [a, t, o] of [[2, 4, 0], [3, 1, 16]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, t, gl.FLOAT, false, 20, o); gl.vertexAttribDivisor(a, 1); }
  const X = LARGE / 2 + 1.5, Y = (RANGS * ECART) / 2 + 0.4;
  gl.bindVertexArray(vn); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-X, -Y, X, -Y, -X, Y, X, Y]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Une colonne : la durée de chaque famille, sa hauteur affichée, son âge
  const e = { cols: [], glisse: 0, avant: 0, demande: 0, visible: true, fini: false, vx: 0, sx: 0 };
  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    if (ms - e.avant < 30) return demander();
    try { if (!prog.pret() || !nappe.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.1, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    // Les tranches arrivent par paquets : le défilement les étale
    e.glisse = calme ? 0 : Math.max(0, e.glisse - dt * (10 + e.glisse * 1.5)); e.sx += (e.vx - e.sx) * (1 - Math.exp(-dt * 4));
    let n = 0, bouge = e.glisse > 0 || Math.abs(e.vx - e.sx) > 0.01;
    e.cols.forEach((c, i) => {
      const x = (i - e.cols.length + 0.5 + e.glisse) * PAS + LARGE / 2;
      if (Math.abs(x) > LARGE / 2) return;
      c.age += dt; if (c.age < 1) bouge = true;
      const k = calme ? 1 : 1 - (1 - Math.min(1, c.age / 0.35)) ** 3;
      c.us.forEach((us, f) => donnees.set([x, (f - (RANGS - 1) / 2) * -ECART, hauteur(us) * k, us >= 400 ? Math.max(0, 1 - c.age) : 0, alerte(us)], n++ * 5));
    });
    const aspect = L / H, loin = Math.max(16, 55 / aspect), oeil = [-1.5 + e.sx * 4, -loin * 0.9, loin * 0.62], vp = mul(perspective(0.72, aspect, 1, 120), regarder(oeil, [-1.6, 0.2, 1.4]));
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const plan = (h, t) => { gl.useProgram(nappe.p); gl.uniformMatrix4fv(nappe.u.vp, false, vp); gl.uniform1f(nappe.u.h, h); gl.uniform4fv(nappe.u.teinte, t); gl.uniform2f(nappe.u.taille, X, Y); gl.bindVertexArray(vn); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    gl.depthMask(false); plan(0, [0.26, 0.4, 0.75, 0.3]); gl.depthMask(true);
    if (n) {
      gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.vp, false, vp); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferSubData(gl.ARRAY_BUFFER, 0, donnees, 0, n * 5);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n);
    }
    gl.depthMask(false); plan(hauteur(1000), [1, 0.36, 0.3, 0.2]); gl.depthMask(true);
    const ecran = (x, y, z) => { const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return { x: ((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w + 1) / 2 * toile.clientWidth, y: (1 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w) / 2 * toile.clientHeight }; };
    surPlace?.(Array.from({ length: RANGS }, (_, f) => ecran(-X, (f - (RANGS - 1) / 2) * -ECART, 0)), ecran(X, -Y, hauteur(1000)));
    if (bouge) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  toile.addEventListener('pointermove', (x) => { e.vx = (x.offsetX / toile.clientWidth) * 2 - 1; demander(); });
  toile.addEventListener('pointerleave', () => { e.vx = 0; demander(); });
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  vu.observe(zone); cadre.observe(zone); document.addEventListener('visibilitychange', demander);
  function detruire() {
    if (e.fini) return;
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect(); document.removeEventListener('visibilitychange', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.replaceChildren();
  }
  demander();
  return {
    vider() { e.cols = []; e.glisse = 0; demander(); },
    /** `us` : la plus longue coupure de chaque famille pendant cette tranche */
    ajouter(us) { e.cols.push({ us, age: 0 }); if (e.cols.length > COLONNES + AVANCE) e.cols.shift(); e.glisse += 1; demander(); },
    detruire,
  };
}
