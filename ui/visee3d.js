// Salle d'échauffement en 3D (WebGL2, sans bibliothèque) : murs quadrillés, cibles lumineuses, éclats.
// Au repos, un joueur automatique vise tout seul dans la carte ; en partie, la vue suit la souris.

import { mul, perspective, programmeGl, regarder } from './math3d.js';
import { DISTANCE, RAYON, creerPartie, direction } from './visee.js';

const MAX = 96, ECLATS = 16;

const VS_BOULE = `#version 300 es
in vec3 p; in vec4 pose; in vec4 teinte; uniform mat4 vp; out vec3 n; out vec3 m; out vec4 t;
void main(){ n = p; m = p * pose.w + pose.xyz; t = teinte; gl_Position = vp * vec4(m, 1.); }`;
const FS_BOULE = `#version 300 es
precision highp float; in vec3 n; in vec3 m; in vec4 t; out vec4 o;
void main(){ vec3 k = normalize(n), v = normalize(-m); float f = pow(1. - max(dot(k, v), 0.), 2.2), d = .5 + .5 * max(dot(k, normalize(vec3(-.4, -.6, .8))), 0.);
 o = vec4((t.rgb * d + vec3(.55, .75, 1.) * f * .9) * t.a, t.a); }`;
const VS_SALLE = `#version 300 es
in vec3 p; uniform mat4 vp; out vec3 m; void main(){ m = p; gl_Position = vp * vec4(p, 1.); }`;
const FS_SALLE = `#version 300 es
precision highp float; in vec3 m; uniform vec3 lueur; uniform float flash; out vec4 o;
float ligne(vec2 q, float pas){ vec2 g = abs(fract(q / pas - .5) - .5) * pas / max(fwidth(q), 1e-4); return 1. - min(min(g.x, g.y) / 1.3, 1.); }
void main(){ vec3 a = abs(m - vec3(0., 4., 0.)) / vec3(9., 8., 4.5); vec2 q = a.y > .995 ? m.xz : a.x > .995 ? m.yz : m.xy;
 float mur = a.y > .995 ? 1. : 0., g = ligne(q, 1.5) * .5 + ligne(q, .3) * .06;
 float loin = exp(-length(m.xz - vec2(0., 0.)) * .1), h = exp(-dot(m - lueur, m - lueur) * .13);
 vec3 c = vec3(.055, .062, .082) + vec3(.02, .03, .05) * mur + vec3(.16, .34, .72) * g * (.35 + .65 * loin) + vec3(.10, .25, .62) * h * (.35 + flash);
 o = vec4(c, 1.); }`;

/** Sphère en triangles, rayon 1 */
function boule(l = 28, h = 18) {
  const o = [], s = (i, j) => { const a = (i / l) * 2 * Math.PI, b = (j / h) * Math.PI; return [Math.cos(a) * Math.sin(b), Math.sin(a) * Math.sin(b), Math.cos(b)]; };
  for (let j = 0; j < h; j++) for (let i = 0; i < l; i++) o.push(...s(i, j), ...s(i, j + 1), ...s(i + 1, j + 1), ...s(i, j), ...s(i + 1, j + 1), ...s(i + 1, j));
  return new Float32Array(o);
}
/** La salle : 18 m de large, 16 de long, 9 de haut, le joueur à hauteur d'yeux */
function salle() {
  const o = [], [cx, cy, cz] = [9, 8, 4.5];
  for (let f = 0; f < 6; f++) {
    const x = f >> 1, u = (x + 1) % 3, v = (x + 2) % 3, s = f % 2 ? 1 : -1;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const q = [0, 0, 0]; q[x] = s; q[u] = a; q[v] = b; o.push(q[0] * cx, q[1] * cy + 4, q[2] * cz); }
  }
  return new Float32Array(o);
}

/** `surImage(ms)` : appelé avant chaque image d'une partie, pour faire passer le temps */
export function creerSalle3d(zone, { surImage, surEchec } = {}) {
  const toile = document.createElement('canvas');
  toile.setAttribute('aria-hidden', 'true');
  zone.prepend(toile);
  // « desynchronized » : l'image part à l'écran sans attendre le reste de la page
  const gl = toile.getContext('webgl2', { antialias: true, alpha: false, desynchronized: true });
  if (!gl) { toile.remove(); throw new Error('3D indisponible'); }
  const progs = [programmeGl(gl, VS_SALLE, FS_SALLE, ['p']), programmeGl(gl, VS_BOULE, FS_BOULE, ['p', 'pose', 'teinte'])];
  const formes = [salle(), boule()], donnees = new Float32Array(MAX * 8), tampon = gl.createBuffer();
  const vaos = formes.map((forme, i) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, forme, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    if (i) {
      gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, donnees.byteLength, gl.DYNAMIC_DRAW);
      for (const [a, o] of [[1, 0], [2, 16]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(a, 1); }
    }
    return vao;
  });
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { partie: null, eclats: [], nees: new Map(), demo: null, avant: 0, demande: 0, visible: true, fini: false, flash: 0, lueur: [0, DISTANCE, 0] };
  const nouvelleDemo = () => ({ jeu: creerPartie('cibles'), attente: 0.6 });

  /** Le joueur automatique : va vers la cible la plus proche, marque un temps, tire */
  function jouerSeul(dt) {
    const d = (e.demo ||= nouvelleDemo()), j = d.jeu, but = d.but && j.cibles.includes(d.but) ? d.but : (d.but = j.cibles[0]);
    const k = 1 - Math.exp(-dt * 5);
    j.visee[0] += (but.lieu[0] - j.visee[0]) * k;
    j.visee[1] += (but.lieu[1] - j.visee[1]) * k;
    d.attente -= dt;
    if (d.attente > 0 || Math.hypot(but.lieu[0] - j.visee[0], but.lieu[1] - j.visee[1]) > 0.6) return;
    const r = j.tirer(0);
    if (r.touche) eclater(r.touche);
    d.attente = 0.9;
  }

  function eclater(cible) {
    const c = direction(cible.lieu).map((x) => x * DISTANCE);
    e.flash = 1;
    e.lueur = c;
    if (calme) return;
    for (let i = 0; i < ECLATS; i++) {
      const v = [Math.random() - 0.5, Math.random() - 0.7, Math.random() - 0.5].map((x) => x * 7);
      e.eclats.push({ p: [...c], v, vie: 1, taille: 0.05 + Math.random() * 0.07 });
    }
    e.eclats = e.eclats.slice(-(MAX - 8));
  }

  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    // La démo se contente de 30 images par seconde ; une partie prend toutes celles de l'écran
    if (!e.partie && ms - e.avant < 32) return demander();
    try { if (!progs.every((p) => p.pret())) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.06, (ms - e.avant) / 1000), r = Math.min(e.partie ? 1.5 : 2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    if (e.partie) surImage?.(performance.now());
    else if (!calme) jouerSeul(dt);
    else e.demo ||= nouvelleDemo();

    const jeu = e.partie || e.demo.jeu;
    let n = 0;
    const poser = (p, taille, teinte) => { if (n < MAX) donnees.set([...p, taille, ...teinte], n++ * 8); };
    for (const c of jeu.cibles) {
      const age = Math.min(1, (e.nees.get(c.id) ?? (calme ? 1 : 0)) + dt * 9);
      e.nees.set(c.id, age);
      // La taille de la cible est celle qui compte pour le tir dès sa première image, ou presque
      poser(direction(c.lieu).map((x) => x * DISTANCE), RAYON * (0.75 + 0.25 * age), [0.16, 0.42, 1, 1]);
    }
    for (const x of e.eclats) {
      x.vie -= dt * 1.9;
      x.v[2] -= dt * 9;
      x.p = x.p.map((v, i) => v + x.v[i] * dt);
      if (x.vie > 0) poser(x.p, x.taille * x.vie, [0.35, 0.62, 1, x.vie]);
    }
    e.eclats = e.eclats.filter((x) => x.vie > 0);
    e.flash *= Math.exp(-dt * 7);

    const vp = mul(perspective(60 * (Math.PI / 180), L / H, 0.05, 60), regarder([0, 0, 0], direction(jeu.visee)));
    gl.viewport(0, 0, L, H); gl.clearColor(0.05, 0.055, 0.075, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(progs[0].p);
    gl.uniformMatrix4fv(progs[0].u.vp, false, vp); gl.uniform3fv(progs[0].u.lueur, e.lueur); gl.uniform1f(progs[0].u.flash, e.flash);
    gl.bindVertexArray(vaos[0]); gl.drawArrays(gl.TRIANGLES, 0, formes[0].length / 3);
    if (n) {
      gl.useProgram(progs[1].p);
      gl.uniformMatrix4fv(progs[1].u.vp, false, vp);
      gl.bindVertexArray(vaos[1]); gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferSubData(gl.ARRAY_BUFFER, 0, donnees, 0, n * 8);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, formes[1].length / 3, n);
    }
    if (e.partie || (!calme && document.hasFocus())) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  vu.observe(zone); cadre.observe(zone); addEventListener('focus', demander); document.addEventListener('visibilitychange', demander);
  function detruire() {
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect();
    removeEventListener('focus', demander); document.removeEventListener('visibilitychange', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); toile.remove();
  }
  demander();

  return {
    /** La vue suit cette partie ; `null` : retour à la démo */
    suivre(partie) { e.partie = partie; e.eclats = []; e.nees.clear(); e.demo = null; demander(); },
    eclater,
    detruire,
  };
}
