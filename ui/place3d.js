// Blocs 3D d'un dossier (WebGL2, sans bibliothèque). L'image n'est recalculée que si quelque chose bouge.

import { croix, mul, norme, perspective, point, programmeGl, regarder } from './math3d.js';

export const LARGE = 12, PROFOND = 8;

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec4 pose; in vec3 info; uniform mat4 vp; uniform float temps; out vec3 nn; out vec3 l; out vec3 dim; out vec2 i;
void main(){ float k = clamp(temps * 1.7 - info.y, 0., 1.); k = 1. - pow(1. - k, 3.); float h = max(info.x * k, .001); dim = vec3(pose.zw - .07, h); l = p * dim;
 nn = n; i = vec2(info.z, h); gl_Position = vp * vec4(pose.xy + l.xy, l.z, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 l; in vec3 dim; in vec2 i; uniform float choisi; uniform float numero; out vec4 o;
void main(){ vec3 n = normalize(nn); float toit = step(.5, n.z), d = .42 + .58 * max(dot(n, normalize(vec3(-.45, -.7, .75))), 0.);
 vec3 c = mix(vec3(.13, .16, .23), vec3(.16, .34, .78), i.x) * d;
 vec2 b = dim.xy * .5 - abs(l.xy); float bord = toit * (1. - smoothstep(.02, .06, min(b.x, b.y)));
 // Étages lumineux sur les côtés, de plus en plus discrets vers le sol
 float etage = (1. - toit) * smoothstep(.86, .94, fract(l.z * 3.)) * (l.z / max(dim.z, .01));
 c += vec3(.30, .52, 1.) * (bord * (.35 + .5 * i.x) + etage * .35); c += vec3(.16, .26, .5) * choisi; o = vec4(c, 1.); }`;
const VS_SOL = `#version 300 es
in vec3 p; uniform mat4 vp; out vec2 m; void main(){ m = p.xy * 60.; gl_Position = vp * vec4(m, -.02, 1.); }`;
const FS_SOL = `#version 300 es
precision highp float; in vec2 m; out vec4 o; void main(){ vec2 g = abs(fract(m) - .5) / max(fwidth(m), 1e-4); float r = 1. - min(min(g.x, g.y) / 1.2, 1.);
 float pres = exp(-length(max(abs(m) - vec2(${LARGE / 2}., ${PROFOND / 2}.), 0.)) * .28); o = vec4(vec3(.040, .046, .066) + (vec3(.02, .035, .08) + vec3(.10, .24, .56) * r) * pres, 1.); }`;

function cube() {
  const o = [];
  for (let f = 0; f < 6; f++) {
    const s = f % 2 ? 1 : -1, x = f >> 1, u = (x + 1) % 3, v = (x + 2) % 3, n = [0, 0, 0];
    n[x] = s;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const q = [0, 0, 0]; q[x] = s / 2; q[u] = a / 2; q[v] = b / 2; q[2] += 0.5; o.push(...q, ...n); }
  }
  return new Float32Array(o);
}

/** Premier bloc touché par un rayon ; -1 si aucun. `blocs` : [{ x, y, l, p, h }] */
export function viser(oeil, sens, blocs) {
  let mieux = Infinity, id = -1;
  blocs.forEach((b, i) => {
    let a = 0, z = Infinity;
    for (const [o, d, bas, haut] of [[oeil[0], sens[0], b.x - b.l / 2, b.x + b.l / 2], [oeil[1], sens[1], b.y - b.p / 2, b.y + b.p / 2], [oeil[2], sens[2], 0, b.h]]) {
      const t1 = (bas - o) / (d || 1e-9), t2 = (haut - o) / (d || 1e-9);
      a = Math.max(a, Math.min(t1, t2)); z = Math.min(z, Math.max(t1, t2));
    }
    if (a <= z && a < mieux) { mieux = a; id = i; }
  });
  return id;
}

/** `surChoix(i)`, `surSurvol(i ou -1)`. Renvoie { montrer(blocs), designer(i), detruire() } ; un bloc : { x, y, l, p, h, ton (0 à 1), titre, taille } */
export function creerBlocs(zone, { surChoix, surSurvol }) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas><div class="pl-noms" aria-hidden="true"></div>';
  const [toile, noms] = zone.children, gl = toile.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) throw new Error('3D indisponible');
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 'pose', 'info']), sol = programmeGl(gl, VS_SOL, FS_SOL, ['p']), calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vao = gl.createVertexArray(), tampon = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, cube(), gl.STATIC_DRAW);
  for (const [a, o] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, o); }
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
  for (const [a, t, o] of [[2, 4, 0], [3, 3, 16]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, t, gl.FLOAT, false, 28, o); gl.vertexAttribDivisor(a, 1); }
  const vaoSol = gl.createVertexArray();
  gl.bindVertexArray(vaoSol);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  gl.enable(gl.DEPTH_TEST);

  const e = { blocs: [], temps: 9, avant: 0, demande: 0, fini: false, survol: -1, lueurs: [], tour: 0.42, vise: 0.42, haut: 0.92, viseHaut: 0.92, prise: null, vue: null };
  const demander = () => { if (!e.demande && !e.fini) { e.avant = performance.now(); e.demande = requestAnimationFrame(image); } };

  function image(ms) {
    e.demande = 0;
    if (e.fini || document.hidden) return;
    if (!prog.pret() || !sol.pret()) return demander();
    const dt = Math.min(0.05, (ms - e.avant) / 1000), r = Math.min(1.5, devicePixelRatio || 1), L = Math.round(zone.clientWidth * r), H = Math.round(zone.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.temps += dt;
    const k = 1 - Math.exp(-dt * 9);
    let bouge = e.temps < 2;
    for (const [a, b] of [['tour', 'vise'], ['haut', 'viseHaut']]) { e[a] += (e[b] - e[a]) * k; bouge ||= Math.abs(e[b] - e[a]) > 0.002; }
    e.lueurs = e.blocs.map((_, i) => { const but = i === e.survol ? 1 : 0, v = e.lueurs[i] || 0, s = calme ? but : v + (but - v) * k; bouge ||= Math.abs(but - s) > 0.01; return s; });
    // Assez loin pour tout voir, quelle que soit la forme de la zone
    const dist = 14.4 * Math.max(1, 1.55 / (L / H)), oeil = [Math.sin(e.tour) * Math.cos(e.haut) * dist, -Math.cos(e.tour) * Math.cos(e.haut) * dist, Math.sin(e.haut) * dist], cible = [0, 0, 0.3];
    const vp = mul(perspective(0.8, L / H, 0.1, 120), regarder(oeil, cible));
    e.vue = { oeil, cible, vp, aspect: L / H };
    gl.viewport(0, 0, L, H); gl.clearColor(0.04, 0.046, 0.066, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(sol.p); gl.uniformMatrix4fv(sol.u.vp, false, vp); gl.bindVertexArray(vaoSol); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.vp, false, vp); gl.uniform1f(prog.u.temps, e.temps);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
    // Un dessin par bloc : la lueur du survol change sans toucher aux données
    e.blocs.forEach((_, i) => {
      for (const [a, t, o] of [[2, 4, 0], [3, 3, 16]]) gl.vertexAttribPointer(a, t, gl.FLOAT, false, 28, i * 28 + o);
      gl.uniform1f(prog.u.choisi, e.lueurs[i]);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, 1);
    });
    placerNoms(vp);
    if (bouge) { e.demande = requestAnimationFrame(image); }
  }
  /** Nom posé sur le toit des blocs assez grands */
  function placerNoms(vp) {
    const l = zone.clientWidth, h = zone.clientHeight, ecran = (x, y, z) => { const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return [((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w + 1) * l / 2, (1 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w) * h / 2]; };
    e.blocs.forEach((b, i) => {
      const s = noms.children[i], [x, y] = ecran(b.x, b.y, b.h), a = ecran(b.x - b.l / 2, b.y, b.h), c = ecran(b.x + b.l / 2, b.y, b.h), place = Math.hypot(a[0] - c[0], a[1] - c[1]) - 14;
      s.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      s.style.maxWidth = `${Math.max(0, place).toFixed(0)}px`;
      s.hidden = place < 58 || b.p < 0.75 || e.temps < 0.5;
    });
  }
  function sous(ev) {
    if (!e.vue) return -1;
    const r = toile.getBoundingClientRect(), x = ((ev.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((ev.clientY - r.top) / r.height) * 2, { oeil, cible, aspect } = e.vue, t = Math.tan(0.4);
    const z = norme([oeil[0] - cible[0], oeil[1] - cible[1], oeil[2] - cible[2]]), dr = norme(croix([0, 0, 1], z)), ht = croix(z, dr);
    const sens = norme([0, 1, 2].map((i) => -z[i] + dr[i] * x * t * aspect + ht[i] * y * t));
    return point(sens, sens) ? viser(oeil, sens, e.blocs) : -1;
  }
  const survoler = (i) => { if (i === e.survol) return; e.survol = i; toile.style.cursor = i >= 0 ? 'pointer' : 'grab'; demander(); };
  toile.addEventListener('pointerdown', (ev) => { e.prise = { x: ev.clientX, y: ev.clientY, tour: e.vise, haut: e.viseHaut, loin: false }; toile.setPointerCapture(ev.pointerId); });
  toile.addEventListener('pointermove', (ev) => {
    if (e.prise) {
      const dx = ev.clientX - e.prise.x, dy = ev.clientY - e.prise.y;
      e.prise.loin ||= Math.hypot(dx, dy) > 6;
      if (e.prise.loin) { e.vise = e.prise.tour - dx * 0.006; e.viseHaut = Math.max(0.45, Math.min(1.45, e.prise.haut + dy * 0.005)); demander(); }
      return;
    }
    const i = sous(ev);
    if (i !== e.survol) { survoler(i); surSurvol(i); }
  });
  toile.addEventListener('pointerup', (ev) => { const p = e.prise; e.prise = null; if (p && !p.loin) { const i = sous(ev); if (i >= 0) surChoix(i); } });
  toile.addEventListener('pointerleave', () => { if (!e.prise) { survoler(-1); surSurvol(-1); } });
  const taille = new ResizeObserver(demander);
  taille.observe(zone);
  document.addEventListener('visibilitychange', demander);

  return {
    montrer(blocs) {
      Object.assign(e, { blocs, temps: calme ? 9 : 0, survol: -1, lueurs: [] });
      gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(blocs.flatMap((b, i) => [b.x, b.y, b.l, b.p, b.h, i * 0.035, b.ton])), gl.STATIC_DRAW);
      noms.replaceChildren(...blocs.map((b) => { const s = document.createElement('span'), t = document.createElement('small'); s.textContent = b.titre; t.textContent = b.taille; s.append(t); s.hidden = true; return s; }));
      demander();
    },
    designer: survoler,
    detruire() { e.fini = true; cancelAnimationFrame(e.demande); taille.disconnect(); document.removeEventListener('visibilitychange', demander); gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.innerHTML = ''; },
  };
}
