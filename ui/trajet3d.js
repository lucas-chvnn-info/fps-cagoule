// Le trajet du ping en 3D (WebGL2, sans bibliothèque) : un portail par routeur. Le chemin monte quand du temps se perd,
// et le signal avance à la vraie vitesse, 25 fois ralentie.

import { mul, perspective, programmeGl, regarder } from './math3d.js';

const LARGE = 30, HAUT = 6.5, TRANCHES = 16, COTES = 10, RALENTI = 25;
const TEINTES = [[0.44, 0.62, 1], [0.42, 0.85, 1], [0.6, 0.5, 1], [1, 0.69, 0.28]];

/** Place de chaque étape : de gauche à droite, et d'autant plus haut que le temps passé est long */
export function places(l) {
  const total = Math.max(l.at(-1)?.cumul || 0, 1), n = l.length;
  return l.map((e, i) => [n < 2 ? 0 : (i / (n - 1) - 0.5) * LARGE, 0, 1.2 + (HAUT * e.cumul) / total]);
}
/** Étapes où se perd beaucoup de temps d'un coup */
export const lentes = (l) => l.map((e, i) => { const d = e.cumul - (l[i - 1]?.cumul ?? 0), total = l.at(-1).cumul; return d >= 10 && d > total * 0.35; });

/** Sommets [position 3, normale 3, teinte, avancée 0-1] et indices */
export function maillage(l) {
  const s = [], ix = [], p = places(l), lent = lentes(l), n = l.length, total = Math.max(l.at(-1).cumul, 1);
  // L'avancée suit surtout le temps, un peu la place : le signal traverse vite ce qui est rapide
  const avance = (i, k) => { const a = l[i].cumul / total, b = l[Math.min(n - 1, i + 1)].cumul / total; return 0.8 * (a + (b - a) * k) + (0.2 * (i + k)) / Math.max(1, n - 1); };
  const tube = (centres, rayon, teinte, av, ferme) => {
    const base = s.length / 8;
    centres.forEach((c, i) => {
      const a = centres[ferme ? (i - 1 + centres.length) % centres.length : Math.max(0, i - 1)], b = centres[ferme ? (i + 1) % centres.length : Math.min(centres.length - 1, i + 1)];
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], m = Math.hypot(...d) || 1, t = d.map((x) => x / m);
      // Les chemins restent dans x-z, les portails dans y-z : la normale de leur plan sert de repère
      const u = ferme ? [1, 0, 0] : [0, 1, 0], w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
      for (let k = 0; k < COTES; k++) { const g = (k / COTES) * Math.PI * 2, r = [0, 1, 2].map((q) => u[q] * Math.cos(g) + w[q] * Math.sin(g)); s.push(...[0, 1, 2].map((q) => c[q] + r[q] * rayon), ...r, teinte, av(i)); }
    });
    for (let i = 0; i < centres.length - (ferme ? 0 : 1); i++) for (let k = 0; k < COTES; k++) {
      const a = base + i * COTES + k, b = base + i * COTES + ((k + 1) % COTES), c = base + ((i + 1) % centres.length) * COTES + k, d = base + ((i + 1) % centres.length) * COTES + ((k + 1) % COTES);
      ix.push(a, b, c, b, d, c);
    }
  };
  for (let i = 0; i < n - 1; i++) {
    const c = Array.from({ length: TRANCHES + 1 }, (_, k) => { const t = k / TRANCHES, f = t * t * (3 - 2 * t); return [p[i][0] + (p[i + 1][0] - p[i][0]) * t, 0, p[i][2] + (p[i + 1][2] - p[i][2]) * f]; });
    tube(c, 0.09, lent[i + 1] ? 3 : l[i + 1].zone, (k) => avance(i, k / TRANCHES), false);
  }
  p.forEach((c, i) => {
    const bout = i === 0 || i === n - 1, muet = l[i].ms == null, r = bout ? 1.05 : muet ? 0.4 : 0.7;
    const rond = (x) => Array.from({ length: 28 }, (_, k) => { const g = (k / 28) * Math.PI * 2; return [c[0], Math.cos(g) * x, c[2] + Math.sin(g) * x]; });
    tube(rond(r), bout ? 0.13 : 0.09, l[i].zone, () => avance(i, 0), true);
    if (bout) tube(rond(0.62), 0.06, l[i].zone, () => avance(i, 0), true);
    // Pied jusqu'au sol : la hauteur se lit d'un coup d'œil
    tube([[c[0], 0, 0], [c[0], 0, c[2] - r]], 0.025, l[i].zone, () => -9, false);
  });
  return { sommets: new Float32Array(s), indices: new Uint16Array(ix) };
}

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec2 c; uniform mat4 vp; out vec3 nn; out vec3 w; out float t; flat out int k;
void main(){ nn = n; w = p; t = c.y; k = int(c.x); gl_Position = vp * vec4(p, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 w; in float t; flat in int k; uniform vec3 oeil; uniform float signal; uniform float place; uniform float vise; uniform vec3 teintes[4]; out vec4 o;
void main(){ vec3 n = normalize(nn), v = normalize(oeil - w), b = teintes[k]; float d = max(dot(n, normalize(vec3(-.4, -.7, .9))), 0.), r = pow(1. - max(dot(n, v), 0.), 2.);
 float s = exp(-pow((t - signal) * 26., 2.)), pied = step(t, -1.), moi = 1. - smoothstep(.0, .9, abs(w.x - vise));
 vec3 c = b * (.2 + .5 * d + .35 * r) + (b * .7 + .55) * s * 1.15 + b * moi * .5; o = vec4(mix(c, b * .28, pied) * smoothstep(place, place - 2.5, w.x), 1.); if (w.x > place) discard; }`;
const VS_SOL = `#version 300 es
in vec2 p; uniform mat4 vp; out vec2 w; void main(){ w = p; gl_Position = vp * vec4(p, 0., 1.); }`;
const FS_SOL = `#version 300 es
precision highp float; in vec2 w; uniform float sx; out vec4 o;
void main(){ vec2 g = abs(fract(w / 2. - .5) - .5) / fwidth(w / 2.); float l = 1. - min(min(g.x, g.y), 1.), f = smoothstep(24., 6., length(w * vec2(1., 1.9))), h = exp(-pow((w.x - sx) * .45, 2.) - w.y * w.y * .5); o = vec4(mix(vec3(.2, .34, .7), vec3(.5, .75, 1.), h), l * f * .42 + h * .3); }`;

/** `montrer(etapes)`, `choisir(i)`, `detruire()`. `surPlace(points)` : où est chaque étape à l'écran, `surSurvol(i)` */
export function creerTrajet3d(zone, { surPlace, surSurvol, surEchec } = {}) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const toile = zone.firstChild, gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) { zone.replaceChildren(); return null; }
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 'c']), sol = programmeGl(gl, VS_SOL, FS_SOL, ['p']);
  const v = gl.createVertexArray(), b = gl.createBuffer(), bi = gl.createBuffer(), vs = gl.createVertexArray(), bs = gl.createBuffer();
  gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bi);
  [[3, 0], [3, 12], [2, 24]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o); });
  gl.bindVertexArray(vs); gl.bindBuffer(gl.ARRAY_BUFFER, bs); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-26, -14, 26, -14, -26, 14, 26, 14]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { l: [], p: [], n: 0, temps: 0, ouvert: 0, avant: 0, demande: 0, visible: true, fini: false, choisi: -1, sx: 0, sy: 0, vx: 0, vy: 0, ecran: [], sale: true };
  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    if (ms - e.avant < 30 && !e.sale) return demander();
    try { if (!prog.pret() || !sol.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.1, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms; e.sale = false;
    if (!L || !H || !e.n) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.temps += dt; e.ouvert = calme ? 1 : Math.min(1, e.ouvert + dt / 1.6);
    const k = 1 - Math.exp(-dt * 4); e.sx += (e.vx - e.sx) * k; e.sy += (e.vy - e.sy) * k;
    const total = Math.max(e.l.at(-1).cumul, 1), aller = Math.max(1.1, (total * RALENTI) / 2000), tour = (e.temps % (aller * 2 + 0.5)) / aller, signal = calme ? -9 : tour < 1 ? tour : tour < 2 ? 2 - tour : -9;
    // Assez loin pour tout voir, même dans une carte étroite
    const aspect = L / H, loin = Math.max(14, 40 / aspect), oeil = [e.sx * 5, -loin, 6 + loin * 0.16 - e.sy * 3], vp = mul(perspective(0.78, aspect, 1, 120), regarder(oeil, [0, 0, 4.1]));
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const i = Math.max(0, e.av.findIndex((x) => x >= signal)), sx = signal < 0 ? -99 : i ? e.p[i - 1][0] + ((e.p[i][0] - e.p[i - 1][0]) * (signal - e.av[i - 1])) / (e.av[i] - e.av[i - 1] || 1) : e.p[0][0];
    gl.depthMask(false); gl.useProgram(sol.p); gl.uniformMatrix4fv(sol.u.vp, false, vp); gl.uniform1f(sol.u.sx, sx); gl.bindVertexArray(vs); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true);
    gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.vp, false, vp); gl.uniform3fv(prog.u.oeil, oeil); gl.uniform1f(prog.u.signal, signal); gl.uniform3fv(prog.u['teintes[0]'], TEINTES.flat());
    gl.uniform1f(prog.u.place, -LARGE / 2 - 1 + (LARGE + 6) * (1 - (1 - e.ouvert) ** 2)); gl.uniform1f(prog.u.vise, e.choisi >= 0 ? e.p[e.choisi][0] : -99);
    gl.bindVertexArray(v); gl.drawElements(gl.TRIANGLES, e.n, gl.UNSIGNED_SHORT, 0);
    e.ecran = e.p.map(([x, y, z]) => { const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return { x: ((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w + 1) / 2 * toile.clientWidth, y: (1 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w) / 2 * toile.clientHeight }; });
    surPlace?.(e.ecran, e.ouvert);
    if ((document.hasFocus() && !calme) || e.ouvert < 1) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  toile.addEventListener('pointermove', (x) => {
    e.vx = (x.offsetX / toile.clientWidth) * 2 - 1; e.vy = (x.offsetY / toile.clientHeight) * 2 - 1;
    const d = e.ecran.map((p) => Math.hypot(p.x - x.offsetX, p.y - x.offsetY)), i = d.indexOf(Math.min(...d)), n = d[i] < 34 ? i : -1;
    if (n !== e.choisi) { e.choisi = n; surSurvol?.(n); }
    demander();
  });
  toile.addEventListener('pointerleave', () => { e.vx = e.vy = 0; if (e.choisi >= 0) { e.choisi = -1; surSurvol?.(-1); } demander(); });
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; e.sale = true; demander(); }), cadre = new ResizeObserver(() => { e.sale = true; demander(); });
  vu.observe(zone); cadre.observe(zone); addEventListener('focus', demander); document.addEventListener('visibilitychange', demander);
  function detruire() {
    if (e.fini) return;
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect(); removeEventListener('focus', demander); document.removeEventListener('visibilitychange', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.replaceChildren();
  }
  return {
    montrer(l) {
      const m = maillage(l), total = Math.max(l.at(-1).cumul, 1);
      Object.assign(e, { l, p: places(l), av: l.map((x, i) => 0.8 * (x.cumul / total) + (0.2 * i) / Math.max(1, l.length - 1)), n: m.indices.length, ouvert: 0, temps: 0, choisi: -1, sale: true });
      gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, m.sommets, gl.STATIC_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
      demander();
    },
    detruire,
  };
}
