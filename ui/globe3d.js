// Globe en points (WebGL2, sans bibliothèque) : les continents, et un arc vers chaque région de serveurs où file un signal.
// Continents : Natural Earth (domaine public), réduits à une grille de 240 × 120.

import { programmeGl } from './math3d.js';

const TERRES = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB/+AAf/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf////////gAAL/AAcAAAAfAAAAAAAAAAAAAAAAGO3/8f////+AAAf4AAAAAAAB8AAAAAAAAAAAAAAHmAcfw//////AAAHIAAAAAAAAOAAAAAAAAAAAAAAE/3v/AAP///+AAAAAAAAPwAA//8AAfgAAAAAAAAAfMBvZgAD///+AAAAAAAA4AAH//4AAGAAAAAAAAAA//z+/8AB///8AAAAAAADwDg/////wHAAAAgAGAAAd/58//gB///4AAAACgADwP////////+IABAB//4/8/++P/4B///4AAAA/8AADv/////////+18wH//////8/vN8Af//AAAAD//5j///////////////D/////////B/g//gAQAAH//9///////////////+P////////+P/Af8AP4AAP7+f///////////////Bj////////Ph+Af4AHgAA//////////////////+AH///////8CvMAHwAAAAH/P////////////////8AH///////4APwAHwAAAAH/P//////////////w/gAB/QH////4APzAAAAAAAH/H//////////////jgAAAPAA////+AP/gAAAAAOAeH////////////4APgAAA4AAP////wP/wAAAAAOB+P////////////wAfgAADAAAP////+f/8AAAAA/A//////////////gAfAAAAAAAT/////f/+AAAAB3n///////////////AOAAAAAAAB///////+AAAAAnv///////////////AMAAAAAAAD///////2AAAAAO///////////////9AAAAAAAAAA//////+HgAAAAH////////////////AAAAAAAAAAf/////+DgAAAAD///////////////7AAAAAAAAAAf//////wAAAAAB///3fw/////////yAAAAAAAAAAf//////AAAAAAB/7/yfj/////////jgAAAAAAAAAf/////gAAAAAA/w9/gHx/////////HgAAAAAAAAAf/////gAAAAAA/wvf/v4////////4EAAAAAAAAAAf////+AAAAAAA/Bjd//5///////3wGAAAAAAAAAAP////8AAAAAAA/AOM//4///////hwEAAAAAAAAAAP////8AAAAAAA+f0M//8///////8wcAAAAAAAAAAH////8AAAAAAAP/gCG/////////wz8AAAAAAAAAAB////wAAAAAAA//gAB/////////4PgAAAAAAAAAAA////AAAAAAAA//8cB/////////4MAAAAAAAAAAAA////AAAAAAAB//////////////4AAAAAAAAAAAAAX/5jAAAAAAAB//////////////8AAAAAAAAAAAAAf/wBgAAAAAAH//////7///////4AAAAAAAAAAAAAN/gBoAAAAAAP////+/8///////wAAAAAAAAAAAAAG/gAAAAAAAAP/////f+wP/////oAAAAAAAAAAAAACfgDgAAAAAAf/////P/8H/////IAAAAAAAAIAAAAAfgQ4AAAAAA//////v/8D//f/4AAAAAAAAACAAAAAfxwOAAAAAAf/////v/4A/8P+QAAAAAAAAACAAAAAP7wL0AAAAAf/////n/4A/4P+wIAAAAAAAAAAAAAAD/gAAAAAAAf/////z/gAfgH/AMAAAAAAAAAAAAAAAX8AAAAAAAf/////z+AAfAF/gMAAAAAAAAAAAAAAAB+AAAAAAA///////4AAfAB/gMAAAAAAAAAAAAAAAAeAAAAAAAf//////gAAPAB/gJAAAAAAAAAAAAAAAAMD4AAAAAf/////+cAAOABngHAAAAAAAAAAAAAAAAG3/wAAAAP//////8AAHAAiAXAAAAAAAAAAAAAAAAD//wAAAAH//////8AAFgBgAHAAAAAAAAAAAAAAAAAP/8AAAAD//////4AABgAwAHgAAAAAAAAAAAAAAAAP//gAAAB/H////4AAAAGYDgAAAAAAAAAAAAAAAAAP//wAAAAAA////wAAAADYHgAAAAAAAAAAAAAAAAAf//4AAAAAA////gAAAAB8fgQAAAAAAAAAAAAAAAA///4AAAAAA///+AAAAAA4/uQAAAAAAAAAAAAAAAA///+AAAAAA///8AAAAAA4fcGAAAAAAAAAAAAAAAA////wAAAAA///8AAAAAAefcDcAAAAAAAAAAAAAAA////8AAAAAf//4AAAAAAODcj/hAAAAAAAAAAAAAA/////gAAAAP//wAAAAAAGAcAf3AAAAAAAAAAAAAA/////gAAAAP//wAAAAAAD4AAP4YAAAAAAAAAAAAAf////gAAAAP//wAAAAAAAe9gPYAAAAAAAAAAAAAAf////AAAAAP//4AAAAAAAAbAAMDAAAAAAAAAAAAAP///+AAAAAH//4AAAAAAAAACBAAAAAAAAAAAAAAAP///+AAAAAP//4IAAAAAAAAHjAAAAAAAAAAAAAAAH///8AAAAAP//4MAAAAAAAA/jgAAAAAAAAAAAAAAD///8AAAAAP//48AAAAAAAD/zgAEAAAAAAAAAAAAA///8AAAAAP//x4AAAAAAAH//wAADAAAAAAAAAAAAf//8AAAAAP//B4AAAAAAAH//wAAAAAAAAAAAAAAAf//4AAAAAP//B4AAAAAAA///4AAAAAAAAAAAAAAAf//4AAAAAH//BwAAAAAAD///8AIAAAAAAAAAAAAAf//gAAAAAH//BwAAAAAAD///+AAAAAAAAAAAAAAAf/+AAAAAAH/+BwAAAAAAD////AAAAAAAAAAAAAAAf/8AAAAAAD/8AAAAAAAAH////AAAAAAAAAAAAAAAf/8AAAAAAD/8AAAAAAAAD////gAAAAAAAAAAAAAA//4AAAAAAB/4AAAAAAAAD////gAAAAAAAAAAAAAA//wAAAAAAA/4AAAAAAAAB////AAAAAAAAAAAAAAA//gAAAAAAA/gAAAAAAAAB/j//AAAAAAAAAAAAAAA//gAAAAAAA/AAAAAAAAAB+A/+AAAAAAAAAAAAAAB/8AAAAAAAAAAAAAAAAAAAgAf+AAQAAAAAAAAAAAB/8AAAAAAAAAAAAAAAAAAAAAH8AAIAAAAAAAAAAAB/8AAAAAAAAAAAAAAAAAAAAAD4AAOAAAAAAAAAAAB/gAAAAAAAAAAAAAAAAAAAAAAAAAMAAAAAAAAAAAD/AAAAAAAAAAAAAAAAAAAAAAA4AA8AAAAAAAAAAAD/AAAAAAAAAAAAAAAAAAAAAAAYAAwAAAAAAAAAAAD+AAAAAAAAAAAAAAAAAAAAAAAAADgAAAAAAAAAAAD8AAAAAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAD8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH8AAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAD4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAH4AADA//n//gAAAAAAAAAAAAAAAGAAAAAAAAAAAD//8D///////8AAAAAAAAAAAAAAA/AAAAAAABJgP///+f////////+AAAAAAAAAAAAAD/gAAAABf///////8///////////AAAAAAAAAHggB/wAAAAP////////////////////AAAAAB//8H////gAAAAf///////////////////8AAAAD////////+AAAAH////////////////////wAAAP////////+AAAAH/////////////////////wAABz////////4AAHg//////////////////////4AAAAH////////Dw/gD////////////////////+AAAAD//////////QP///////////////////////AAAAB///////////////////////////////////+A/+AD////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////';
const L = 240, H = 120, RAD = Math.PI / 180, PAS_ARC = 130;

/** Latitude et longitude (degrés) → point de la sphère de rayon 1 */
export const surGlobe = (lat, lon) => { const a = lat * RAD, o = lon * RAD; return [Math.cos(a) * Math.sin(o), Math.sin(a), Math.cos(a) * Math.cos(o)]; };

/** Points des continents, répartis régulièrement sur la sphère */
export function pointsTerre(n = 9000) {
  const o = Uint8Array.from(atob(TERRES), (c) => c.charCodeAt(0)), l = [], or = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * or, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const col = Math.min(L - 1, Math.floor(((Math.atan2(x, z) / RAD + 180) / 360) * L)), lig = Math.min(H - 1, Math.floor(((90 - Math.asin(y) / RAD) / 180) * H)), k = lig * L + col;
    if (o[k >> 3] & (128 >> (k & 7))) l.push([x, y, z]);
  }
  return l;
}

/** Arc de `a` à `b` au-dessus du sol, d'autant plus haut qu'il va loin */
export function arc(a, b, n = PAS_ARC) {
  const w = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))), s = Math.sin(w), haut = 0.05 + w * 0.16;
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1), p = s < 1e-4 ? 1 - t : Math.sin((1 - t) * w) / s, q = s < 1e-4 ? t : Math.sin(t * w) / s, h = 1 + Math.sin(t * Math.PI) * haut;
    return a.map((v, k) => (v * p + b[k] * q) * h);
  });
}

const VS = `#version 300 es
in vec3 q; in vec4 e; uniform mat3 m; uniform vec2 cadre; uniform float temps, taille, choisi; uniform vec3 teintes[5]; out vec4 c;
void main(){ vec3 p = m * q; float cache = p.z < 0. && length(p.xy) < 1. ? 1. : 0., sol = step(e.x, -.5); gl_Position = vec4(p.xy * cadre, -p.z * .3, 1.);
  float jour = .16 + .84 * smoothstep(-.1, .9, p.z), moi = 1. - step(.5, abs(e.y - choisi)), autre = choisi < 0. ? .7 : mix(.14, 1., moi);
  float tour = fract(temps / e.w), place = tour < .5 ? tour * 2. : 2. - tour * 2., eclat = exp(-pow((e.x - place) * 16., 2.));
  vec3 t = teintes[int(e.z)];
  c = sol > .5 ? vec4(mix(vec3(.3, .42, .72), vec3(.62, .76, 1.), smoothstep(.2, 1., p.z)), jour * .95) : vec4(mix(t, vec3(1.), eclat * .7), (.72 + eclat) * autre);
  if (e.x > 1.5) { c = vec4(t, choisi < 0. ? .95 : mix(.35, 1., moi)); }
  c.a *= 1. - cache; gl_PointSize = taille * (sol > .5 ? 1.7 + p.z * .7 : e.x > 1.5 ? 4.6 + moi * 2.4 : 1.6 + eclat * 2.6 + moi * .6); }`;
const FS = `#version 300 es
precision highp float; in vec4 c; out vec4 o;
void main(){ float r = length(gl_PointCoord - .5) * 2.; o = vec4(c.rgb, c.a * (1. - smoothstep(.65, 1., r))); if (o.a < .01) discard; }`;
// Bleu, bleu clair, ambre, orange, gris
const TEINTES = new Float32Array([0.36, 0.63, 1, 0.55, 0.8, 1, 0.94, 0.75, 0.38, 0.93, 0.5, 0.32, 0.45, 0.47, 0.52]);

/** Scène : `montrer(depart, regions)` (regions : { lat, lon, ms, teinte }), `choisir(i)`, `detruire()` */
export function creerGlobe3d(zone, { surPlace, surEchec } = {}) {
  zone.innerHTML = '<canvas class="p3-canvas" aria-hidden="true"></canvas>';
  const toile = zone.querySelector('canvas'), gl = toile.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: false, powerPreference: 'low-power' });
  if (!gl) { surEchec?.(); return null; }
  const prog = programmeGl(gl, VS, FS, ['q', 'e']), terre = pointsTerre();
  const v = gl.createVertexArray(), tampon = gl.createBuffer();
  gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { n: 0, lat: 30, lon: 10, vLat: 30, vLon: 10, choisi: -1, temps: 0, avant: 0, demande: 0, visible: true, fini: false, depart: null, regions: [], repos: 0 };
  const charger = () => {
    const d = [], ajouter = (p, ...x) => d.push(...p, ...x);
    terre.forEach((p) => ajouter(p, -1, -1, 0, 1));
    if (e.depart) {
      const a = surGlobe(e.depart.lat, e.depart.lon);
      e.regions.forEach((r, i) => {
        const b = surGlobe(r.lat, r.lon);
        // Le signal fait l'aller-retour 20 fois plus lentement que le vrai
        if (r.ms != null) arc(a, b).forEach((p, k) => ajouter(p, k / (PAS_ARC - 1), i, r.teinte, Math.max(0.7, (r.ms * 20) / 1000)));
        ajouter(b, 2, i, r.teinte, 1);
      });
      ajouter(a, 2, -1, 1, 1);
    }
    e.n = d.length / 7;
    gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
  };
  const matrice = () => { const a = e.lat * RAD, o = -e.lon * RAD, [ca, sa, co, so] = [Math.cos(a), Math.sin(a), Math.cos(o), Math.sin(o)]; return new Float32Array([co, so * sa, -so * ca, 0, ca, sa, so, -co * sa, co * ca]); };
  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    if (ms - e.avant < 30) return demander();
    try { if (!prog.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.1, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), l = Math.round(toile.clientWidth * r), h = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!l || !h) return;
    if (toile.width !== l || toile.height !== h) { toile.width = l; toile.height = h; }
    e.temps += dt;
    const k = calme ? 1 : 1 - Math.exp(-dt * 3.2), balance = calme || prise || e.choisi >= 0 || ms < e.repos ? 0 : Math.sin(e.temps * 0.25) * 14;
    e.lat += (e.vLat - e.lat) * k; e.lon += ((((e.vLon + balance - e.lon) % 360) + 540) % 360 - 180) * k;
    const cote = Math.min(l, h) * 0.8, cadre = [cote / l, cote / h], m = matrice();
    gl.viewport(0, 0, l, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog.p); gl.bindVertexArray(v);
    const U = prog.u;
    gl.uniformMatrix3fv(U.m, false, m); gl.uniform2fv(U.cadre, cadre); gl.uniform1f(U.temps, calme ? 0 : e.temps); gl.uniform1f(U.taille, (cote / 300) * 1.45); gl.uniform1f(U.choisi, e.choisi); gl.uniform3fv(U['teintes[0]'], TEINTES);
    gl.drawArrays(gl.POINTS, 0, e.n);
    if (surPlace) {
      const poser = (p) => { const [x, y, z] = [0, 1, 2].map((i) => m[i] * p[0] + m[3 + i] * p[1] + m[6 + i] * p[2]); return { x: ((x * cadre[0] + 1) / 2) * toile.clientWidth, y: ((1 - y * cadre[1]) / 2) * toile.clientHeight, vu: z > 0 }; };
      const c = e.regions[e.choisi];
      surPlace(e.depart && poser(surGlobe(e.depart.lat, e.depart.lon)), c && poser(surGlobe(c.lat, c.lon)));
    }
    // Au repos quand l'app n'est pas au premier plan
    if (document.hasFocus() && !calme || Math.abs(e.vLat - e.lat) > 0.2) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  let prise = null;
  toile.addEventListener('pointerdown', (x) => { prise = [x.clientX, x.clientY]; toile.setPointerCapture(x.pointerId); });
  toile.addEventListener('pointermove', (x) => {
    if (!prise) return;
    e.vLon -= (x.clientX - prise[0]) * 0.45; e.vLat = Math.max(-75, Math.min(75, e.vLat + (x.clientY - prise[1]) * 0.35));
    prise = [x.clientX, x.clientY]; e.repos = performance.now() + 6000; demander();
  });
  for (const n of ['pointerup', 'pointercancel']) toile.addEventListener(n, () => { prise = null; });
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  vu.observe(zone); cadre.observe(zone); addEventListener('focus', demander); document.addEventListener('visibilitychange', demander);
  function detruire() {
    if (e.fini) return;
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect(); removeEventListener('focus', demander); document.removeEventListener('visibilitychange', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.replaceChildren();
  }
  charger();
  return {
    montrer(depart, regions) { Object.assign(e, { depart, regions, vLat: depart.lat - 12, vLon: depart.lon }); charger(); demander(); },
    /** Tourne le globe pour voir le trajet en entier ; -1 : revient au départ */
    choisir(i) {
      e.choisi = i;
      const c = e.regions[i];
      if (e.depart) {
        const a = surGlobe(e.depart.lat, e.depart.lon), b = c ? surGlobe(c.lat, c.lon) : a, m = a.map((x, k) => x + b[k]), n = Math.hypot(...m) || 1;
        e.vLat = Math.max(-60, Math.min(60, Math.asin(m[1] / n) / RAD - (c ? 0 : 12))); e.vLon = Math.atan2(m[0], m[2]) / RAD;
      }
      demander();
    },
    detruire,
  };
}
