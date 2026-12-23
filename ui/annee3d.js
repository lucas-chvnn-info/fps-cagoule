// L'année de jeu en ville (WebGL2, sans bibliothèque) : une tour par jour joué, fenêtres allumées, caméra qui vole.

import { mul, perspective, programmeGl, regarder } from './math3d.js';

const PAS = 1.25, MAX = 400;

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec4 pose; in vec2 info; uniform mat4 vp; uniform float temps; out vec3 m; out vec3 nn; out vec3 l; out vec2 i; out float haut;
void main(){ float k = clamp(temps * 1.1 - pose.w, 0., 1.); k = 1. - pow(1. - k, 3.); haut = pose.z * k; l = vec3(p.xy, p.z * haut);
 m = vec3(pose.xy + p.xy * .92, p.z * haut); nn = n; i = info; gl_Position = vp * vec4(m, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 m; in vec3 nn; in vec3 l; in vec2 i; in float haut; uniform vec3 oeil; uniform float vedette; out vec4 o;
float h(vec3 v){ return fract(sin(dot(v, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main(){ vec3 n = normalize(nn); float toit = step(.5, n.z), d = .32 + .5 * max(dot(n, normalize(vec3(-.5, -.7, .6))), 0.);
 vec3 c = mix(vec3(.10, .13, .20), vec3(.13, .20, .38), clamp(l.z / 5., 0., 1.)) * d;
 float u = abs(n.x) > .5 ? l.y : l.x; vec2 g = vec2((u + .5) * 5., l.z * 4.5), f = fract(g), ici = floor(g);
 float cadre = step(.22, f.x) * step(f.x, .78) * step(.25, f.y) * step(f.y, .72), allume = step(.42, h(vec3(ici, i.x + n.x * 3. + n.y * 7.)));
 float dist = length(m - oeil), net = clamp(1.4 - dist * .022, .25, 1.);
 c += mix(vec3(.30, .52, 1.), vec3(.75, .87, 1.), h(vec3(ici.yx, i.x))) * cadre * allume * (1. - toit) * .85 * net;
 vec2 b = abs(l.xy); float bord = smoothstep(.43, .49, max(b.x, b.y)); c += toit * (vec3(.05, .10, .22) + vec3(.25, .50, 1.) * bord * 1.1);
 c += i.y * vedette * (vec3(.16, .30, .62) + toit * vec3(.4, .6, 1.));
 float brume = exp(-max(dist - 12., 0.) * .018); o = vec4(mix(vec3(.040, .046, .066), c, brume), 1.); }`;
const VS_SOL = `#version 300 es
in vec3 p; uniform mat4 vp; uniform vec2 taille; out vec2 m; void main(){ m = p.xy * 2. * (taille + 60.); gl_Position = vp * vec4(m, 0., 1.); }`;
const FS_SOL = `#version 300 es
precision highp float; in vec2 m; uniform vec3 oeil; uniform vec2 taille; out vec4 o;
void main(){ vec2 q = m / ${PAS.toFixed(2)}, g = abs(fract(q) - .5) / max(fwidth(q), 1e-4); float r = 1. - min(min(g.x, g.y) / 1.2, 1.);
 vec2 dehors = max(abs(m) - taille * .5, 0.); float pres = exp(-length(dehors) * .16), dist = length(vec3(m, 0.) - oeil);
 vec3 c = vec3(.040, .046, .066) + (vec3(.02, .035, .08) + vec3(.10, .24, .56) * r) * pres * exp(-max(dist - 12., 0.) * .018); o = vec4(c, 1.); }`;

/** Cube posé au sol : x et y de -0,5 à 0,5, z de 0 à 1 */
function cube() {
  const o = [];
  for (let f = 0; f < 6; f++) {
    const s = f % 2 ? 1 : -1, x = f >> 1, u = (x + 1) % 3, v = (x + 2) % 3, n = [0, 0, 0];
    n[x] = s;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const q = [0, 0, 0]; q[x] = s / 2; q[u] = a / 2; q[v] = b / 2; q[2] += 0.5; o.push(...q, ...n); }
  }
  return new Float32Array(o);
}

/** Places de la caméra : { oeil, cible } pour une ville de `large` mètres */
export function places(large, gros) {
  const W = Math.max(large, 14);
  return {
    large: { oeil: [-W * 0.42, -W * 0.56 - 6, W * 0.3 + 5.5], cible: [0, 0, 1.4] },
    rase: { oeil: [-large / 2 - 5, -7.5, 2.6], cible: [large * 0.1, 0.5, 1.8] },
    cote: { oeil: [large / 2 + 7, -13, 7.5], cible: [large * 0.02, -2.6, 1.4] },
    gros: { oeil: [gros.x - 5.5, gros.y - 8.5, gros.z + 2.2], cible: [gros.x, gros.y, gros.z * 0.62] },
    ciel: { oeil: [large * 0.06, -7, W * 0.42 + 10], cible: [0, 0, 0] },
  };
}

export function creerVille(zone, { semaines, tours }) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const toile = zone.firstChild, gl = toile.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('3D indisponible');
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 'pose', 'info']), sol = programmeGl(gl, VS_SOL, FS_SOL, ['p']);
  const large = semaines * PAS, n = Math.min(MAX, tours.length), donnees = new Float32Array(n * 6), forme = cube();
  let gros = { x: 0, y: 0, z: 5 };
  tours.slice(0, n).forEach((t, i) => {
    const x = (t.colonne - (semaines - 1) / 2) * PAS, y = (3 - t.rang) * PAS;
    // Les tours poussent de la plus ancienne à la plus récente
    donnees.set([x, y, t.haut, (t.colonne / semaines) * 1.6 + t.rang * 0.03, i, t.gros ? 1 : 0], i * 6);
    if (t.gros) gros = { x, y, z: t.haut };
  });
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, forme, gl.STATIC_DRAW);
  for (const [a, o] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, o); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, donnees, gl.STATIC_DRAW);
  for (const [a, t, o] of [[2, 4, 0], [3, 2, 16]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, t, gl.FLOAT, false, 24, o); gl.vertexAttribDivisor(a, 1); }
  const vaoSol = gl.createVertexArray();
  gl.bindVertexArray(vaoSol);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  gl.enable(gl.DEPTH_TEST);

  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches, vues = places(large, gros);
  const e = { temps: calme ? 9 : 0, avant: 0, demande: 0, fini: false, vedette: 0, vue: 'large', oeil: [...vues.large.oeil], cible: [...vues.large.cible] };

  function dessiner(L, H, decale) {
    gl.viewport(0, 0, L, H); gl.clearColor(0.04, 0.046, 0.066, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const vp = mul(perspective(0.8, L / H, 0.1, 400), regarder(e.oeil, e.cible));
    // La ville laisse la gauche au texte
    for (let c = 0; c < 4; c++) vp[c * 4] += vp[c * 4 + 3] * decale;
    gl.useProgram(sol.p);
    gl.uniformMatrix4fv(sol.u.vp, false, vp); gl.uniform3fv(sol.u.oeil, e.oeil); gl.uniform2f(sol.u.taille, large, 7 * PAS);
    gl.bindVertexArray(vaoSol); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(prog.u.vp, false, vp); gl.uniform3fv(prog.u.oeil, e.oeil); gl.uniform1f(prog.u.temps, e.temps); gl.uniform1f(prog.u.vedette, e.vedette);
    gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n);
  }
  function image(ms) {
    e.demande = 0;
    if (e.fini || document.hidden) return;
    demander();
    if (ms - e.avant < 15 || !prog.pret() || !sol.pret()) return;
    const dt = Math.min(0.06, (ms - e.avant) / 1000), r = Math.min(1.5, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.temps += dt;
    const but = vues[e.vue], k = calme ? 1 : 1 - Math.exp(-dt * 1.7), tour = calme ? 0 : Math.sin(e.temps * 0.16) * 0.12;
    // Lente dérive autour de la cible
    const [x, y] = [but.oeil[0] - but.cible[0], but.oeil[1] - but.cible[1]], [c, s] = [Math.cos(tour), Math.sin(tour)];
    const oeil = [but.cible[0] + x * c - y * s, but.cible[1] + x * s + y * c, but.oeil[2]];
    for (let i = 0; i < 3; i++) { e.oeil[i] += (oeil[i] - e.oeil[i]) * k; e.cible[i] += (but.cible[i] - e.cible[i]) * k; }
    e.vedette += ((e.vue === 'gros' ? 1 : 0.25) - e.vedette) * k;
    dessiner(L, H, L > H ? 0.3 : 0);
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  document.addEventListener('visibilitychange', demander);
  demander();

  return {
    aller(vue) { e.vue = vues[vue] ? vue : 'large'; },
    /** Image fixe de la ville vue de loin, pour la carte à partager */
    photo(l, h) {
      if (!prog.pret() || !sol.pret()) return null;
      const garde = { oeil: e.oeil, cible: e.cible, temps: e.temps, vedette: e.vedette }, avant = [toile.width, toile.height];
      Object.assign(e, { oeil: vues.large.oeil.map((x) => x * 0.8), cible: vues.large.cible, temps: 9, vedette: 0.6 });
      [toile.width, toile.height] = [l, h];
      dessiner(l, h, 0);
      const copie = document.createElement('canvas');
      [copie.width, copie.height] = [l, h];
      copie.getContext('2d').drawImage(toile, 0, 0);
      Object.assign(e, garde);
      [toile.width, toile.height] = avant;
      return copie;
    },
    detruire() {
      e.fini = true; cancelAnimationFrame(e.demande); document.removeEventListener('visibilitychange', demander);
      gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.innerHTML = '';
    },
  };
}
