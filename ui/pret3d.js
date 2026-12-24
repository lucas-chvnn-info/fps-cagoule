// « Prêt à jouer ? » en 3D (WebGL2, sans bibliothèque) : un vaisseau sur son pas de tir.
// Chaque segment du cercle est un point vérifié ; tout au vert, les moteurs s'allument.

import { mul, perspective, programmeGl, regarder } from './math3d.js';
import { vaisseau } from './vaisseaux3d.js';

const MAX = 12;
const TEINTES = { attente: [0.16, 0.2, 0.3], ok: [0.32, 0.58, 1], moyen: [1, 0.62, 0.2], mauvais: [1, 0.27, 0.32] };

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec3 t; uniform mat4 vp; uniform mat4 m; out vec3 k; out vec3 c; out vec3 w;
void main(){ vec4 q = m * vec4(p, 1.); w = q.xyz; k = mat3(m) * n; c = t; gl_Position = vp * q; }`;
const FS = `#version 300 es
precision highp float; in vec3 k; in vec3 c; in vec3 w; uniform vec3 oeil, lueur; uniform float feu; out vec4 o;
void main(){ vec3 n = normalize(k), v = normalize(oeil - w); if (dot(n, v) < 0.) n = -n;
 float d = max(dot(n, normalize(vec3(-.3, -.6, .8))), 0.), f = pow(1. - max(dot(n, v), 0.), 3.), bas = max(-n.z, 0.);
 if (c.b > 1.2) { o = vec4(mix(vec3(.1, .13, .2), c * 1.1, feu), 1.); return; }
 o = vec4(c * (.34 + .85 * d) + vec3(.25, .45, .9) * f * .5 + lueur * bas * .55, 1.); }`;
// genre 0 : sol, 1 : voile de lumière au-dessus du cercle, 2 : flamme d'un moteur
const VS_L = `#version 300 es
in vec2 p; uniform mat4 vp; uniform mat4 m; uniform int genre; out vec2 q;
void main(){ q = p; vec3 w;
 if (genre == 0) w = vec3(p * 3.4, -.95);
 else if (genre == 1) { float a = p.x * 3.14159265; w = vec3(cos(a) * 2.02, sin(a) * 2.02, -.95 + (p.y * .5 + .5) * 1.15); }
 else w = vec3(-1.02 - (p.x * .5 + .5) * 1.5, p.y * .24, 0.);
 gl_Position = vp * (genre == 2 ? m * vec4(w, 1.) : vec4(w, 1.)); }`;
const FS_L = `#version 300 es
precision highp float; precision highp int; in vec2 q; uniform int genre; uniform float n, temps, balai, feu; uniform vec3 teinte[${MAX}]; out vec4 o;
// Lumière seule : opaque là où elle brille, pour se poser sur le fond de la fenêtre
vec4 pose(vec3 c){ return vec4(c, clamp(max(c.r, max(c.g, c.b)), 0., 1.)); }
vec4 part(float a){ float t = fract(a / 6.2831853) * n, f = fract(t); int i = int(min(t, n - 1.)); return vec4(teinte[i], smoothstep(.02, .045, f) * smoothstep(.98, .955, f)); }
void main(){
 if (genre == 2) { float x = q.x * .5 + .5, l = 1. - x, b = .82 + .18 * sin(temps * 38. + x * 9.); float c = 1.35 * exp(-abs(q.y) * (2.8 + x * 6.)) * pow(l, 1.6) * b * feu; o = pose(mix(vec3(.2, .45, 1.), vec3(.85, .95, 1.), l * exp(-abs(q.y) * 7.)) * c); return; }
 if (genre == 1) { vec4 s = part(q.x * 3.14159265); float h = q.y * .5 + .5, r = balai < 0. ? 0. : exp(-fract((balai - (q.x * .5)) ) * 5.) * .9;
  o = pose((s.rgb * s.a + vec3(.3, .55, 1.) * r) * pow(1. - h, 2.4) * .3); return; }
 float d = length(q) * 3.4, a = atan(q.y, q.x); vec4 s = part(a);
 float bande = smoothstep(1.78, 1.82, d) * smoothstep(2.06, 2.02, d), fil = smoothstep(.03, 0., abs(d - 1.55)) * .5 + smoothstep(.025, 0., abs(d - 2.3)) * .35;
 float crans = smoothstep(.1, 0., abs(d - 2.42)) * step(.82, fract(a * 72. / 6.2831853)) * .5, halo = exp(-abs(d - 1.92) * 3.4) * .3;
 float r = balai < 0. ? 0. : exp(-fract(balai - a / 6.2831853) * 5.) * smoothstep(1.5, 1.6, d) * smoothstep(2.4, 2.2, d);
 vec2 g = abs(fract(q * 3.4 * 2.2) - .5); float grille = smoothstep(.47, .5, max(g.x, g.y)) * .13 * smoothstep(3.4, 1., d);
 o = pose((s.rgb * (bande * s.a * .72 + halo) + vec3(.3, .52, 1.) * (fil + crans + grille + r * .5 + feu * exp(-d * 1.5) * .45)) * smoothstep(3.4, 2.6, d)); }`;

export function creerPret3d(zone, { surEchec } = {}) {
  const toile = document.createElement('canvas');
  toile.setAttribute('aria-hidden', 'true');
  zone.replaceChildren(toile);
  const gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) throw new Error('3D indisponible');
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pNef = programmeGl(gl, VS, FS, ['p', 'n', 't']), pLum = programmeGl(gl, VS_L, FS_L, ['p']), forme = vaisseau();
  const tampon = (donnees, tailles) => {
    const v = gl.createVertexArray(), pas = tailles.reduce((a, b) => a + b, 0);
    let o = 0;
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, donnees, gl.STATIC_DRAW);
    tailles.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, pas * 4, o * 4); o += n; });
    return { v, n: donnees.length / pas };
  };
  const bande = [];
  for (let i = 0; i <= 72; i++) bande.push(i / 36 - 1, -1, i / 36 - 1, 1);
  const nef = tampon(forme, [3, 3, 3]), voile = tampon(new Float32Array(bande), [2]), carre = tampon(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), [2]);
  const e = { etats: Array(6).fill('attente'), teintes: Array.from({ length: MAX }, () => [...TEINTES.attente]), attend: true, pret: false, feu: 0, temps: 0, avant: 0, demande: 0, fini: false, depuis: 0 };

  function image(ms) {
    e.demande = 0;
    if (e.fini || document.hidden) return;
    if (ms - e.avant < 30) return demander();
    try { if (!pNef.pret() || !pLum.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.06, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    if (!calme) e.temps += dt;
    e.depuis += dt;
    const vers = (a, b, vite) => a + (b - a) * (calme ? 1 : 1 - Math.exp(-dt * vite));
    // Les segments s'allument l'un après l'autre, au même rythme que la liste
    e.etats.forEach((x, i) => { const but = e.depuis > i * 0.09 || calme ? TEINTES[x] : TEINTES.attente; e.teintes[i] = e.teintes[i].map((v, k) => vers(v, but[k], 9)); });
    e.feu = vers(e.feu, e.attend ? 0.12 : e.pret ? 1 : 0.22, 2.2);
    const n = e.etats.length, t = e.temps, lacet = 0.55 + Math.sin(t * 0.35) * 0.28, haut = 0.05 + Math.sin(t * 1.3) * 0.045 + e.feu * 0.16, pique = 0.05 + e.feu * 0.16, roule = Math.sin(t * 0.8) * 0.06;
    const [ca, sa, cp, sp, cr, sr] = [Math.cos(lacet), Math.sin(lacet), Math.cos(pique), Math.sin(pique), Math.cos(roule), Math.sin(roule)], T = 1.62;
    const m = mul(new Float32Array([ca * T, sa * T, 0, 0, -sa * T, ca * T, 0, 0, 0, 0, T, 0, 0, 0, haut, 1]), mul(new Float32Array([cp, 0, sp, 0, 0, 1, 0, 0, -sp, 0, cp, 0, 0, 0, 0, 1]), new Float32Array([1, 0, 0, 0, 0, cr, sr, 0, 0, -sr, cr, 0, 0, 0, 0, 1])));
    const oeil = [0, -6.6, 3], vp = mul(perspective(0.47, L / H, 0.5, 40), regarder(oeil, [0, 0, -0.62]));
    const pire = e.attend ? TEINTES.attente : e.etats.includes('mauvais') ? TEINTES.mauvais : e.etats.includes('moyen') ? TEINTES.moyen : TEINTES.ok;
    gl.viewport(0, 0, L, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const lumiere = (genre, forme2, mat = m) => { gl.uniform1i(pLum.u.genre, genre); gl.uniformMatrix4fv(pLum.u.m, false, mat); gl.bindVertexArray(forme2.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, forme2.n); };
    // Lumière ajoutée, opaque seulement là où elle éclaire
    const additif = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.useProgram(pLum.p); };
    gl.enable(gl.DEPTH_TEST);
    additif();
    gl.uniformMatrix4fv(pLum.u.vp, false, vp);
    gl.uniform1f(pLum.u.n, n);
    gl.uniform1f(pLum.u.temps, t);
    gl.uniform1f(pLum.u.feu, e.feu);
    gl.uniform1f(pLum.u.balai, e.attend && !calme ? (t * 0.55) % 1 : -1);
    gl.uniform3fv(pLum.u['teinte[0]'], e.teintes.flat());
    lumiere(0, carre);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(pNef.p);
    gl.uniformMatrix4fv(pNef.u.vp, false, vp);
    gl.uniformMatrix4fv(pNef.u.m, false, m);
    gl.uniform3fv(pNef.u.oeil, oeil);
    gl.uniform3fv(pNef.u.lueur, pire);
    gl.uniform1f(pNef.u.feu, e.feu);
    gl.bindVertexArray(nef.v);
    gl.drawArrays(gl.TRIANGLES, 0, nef.n);
    additif();
    lumiere(1, voile);
    for (const y of [-0.22, 0.22]) lumiere(2, carre, mul(m, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, y, 0.01, 1])));
    gl.depthMask(true);
    if (!calme && document.hasFocus()) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  const cadre = new ResizeObserver(demander);
  cadre.observe(zone);
  document.addEventListener('visibilitychange', demander);
  addEventListener('focus', demander);
  function detruire() {
    if (e.fini) return;
    e.fini = true;
    cancelAnimationFrame(e.demande);
    cadre.disconnect();
    document.removeEventListener('visibilitychange', demander);
    removeEventListener('focus', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    zone.replaceChildren();
  }
  return {
    attendre(n) { Object.assign(e, { etats: Array(Math.min(MAX, n)).fill('attente'), attend: true, pret: false }); demander(); },
    /** `etats` : 'ok', 'moyen' ou 'mauvais' pour chaque point, dans l'ordre de la liste */
    poser(etats) { Object.assign(e, { etats: etats.slice(0, MAX), attend: false, pret: etats.every((x) => x === 'ok'), depuis: 0 }); demander(); },
    detruire,
  };
}
