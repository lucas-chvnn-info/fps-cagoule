// Clavier en 3D (WebGL2, sans bibliothèque) : les touches s'enfoncent et envoient une onde de lumière.

import { HAUTEUR, LARGEUR, TOUCHES } from './clavier.js';
import { mul, perspective, programmeGl, regarder } from './math3d.js';

const ONDES = 8, ECHELLE = 96;
const COMMUN = `
uniform vec4 ondes[${ONDES}];
float onde(vec2 q){ float s = 0.; for (int i = 0; i < ${ONDES}; i++) { vec4 o = ondes[i]; float e = distance(q, o.xy) - o.z * 11.; s += o.w * exp(-e * e * .9) * exp(-o.z * 2.2); } return min(s, 1.4); }`;
const VS = `#version 300 es
in vec2 coin; in vec2 bord; in vec3 niveau; in vec4 pose; in vec3 etat; uniform mat4 vp; out vec3 n; out vec2 q; out vec3 e; out float lum; out float dessus;${COMMUN}
void main(){ vec2 demi = pose.zw * .5 - .04 - niveau.y; vec2 xy = pose.xy + coin * (demi - .1) + bord * .1;
 if (niveau.z > 1.5) xy = pose.xy + coin * (demi - .1) * (niveau.z - 2.) + bord * .1 * (niveau.z - 2.);
 q = xy; e = etat; lum = onde(pose.xy); dessus = niveau.z > .9 ? 1. : 0.; n = niveau.z > 1.5 ? vec3(0., 0., 1.) : normalize(vec3(bord, niveau.z));
 gl_Position = vp * vec4(xy, niveau.x * .52 - etat.x * .3, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 n; in vec2 q; in vec3 e; in float lum; in float dessus; uniform sampler2D noms; out vec4 o;
void main(){ vec3 k = normalize(n); float d = max(dot(k, normalize(vec3(-.3, .5, .85))), 0.), chaud = clamp(e.y + lum * .55, 0., 1.);
 vec3 c = mix(vec3(.105, .112, .132), vec3(.10, .19, .42), e.z * .75) * (.45 + .75 * d);
 c = mix(c, vec3(.20, .47, 1.) * (.5 + .6 * d), chaud);
 float t = texture(noms, vec2(q.x / ${LARGEUR.toFixed(2)} + .5, .5 - q.y / ${HAUTEUR.toFixed(2)})).a * dessus;
 o = vec4(mix(c, mix(vec3(.62, .67, .76), vec3(1.), max(chaud, e.z)), t), 1.); }`;
const VS_SOCLE = `#version 300 es
in vec2 p; uniform mat4 vp; out vec2 q; void main(){ q = p; gl_Position = vp * vec4(p, -.02, 1.); }`;
const FS_SOCLE = `#version 300 es
precision highp float; in vec2 q; out vec4 o;${COMMUN}
float boite(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
void main(){ float s = boite(q, vec2(${(LARGEUR / 2 + 0.45).toFixed(3)}, ${(HAUTEUR / 2 + 0.45).toFixed(3)}), .5), l = onde(q), a = 1. - smoothstep(-.01, .03, s);
 vec3 c = vec3(.05, .054, .066) + vec3(.10, .27, .75) * (.10 + l * .9) + vec3(.35, .55, 1.) * smoothstep(.07, 0., abs(s + .05)) * .55;
 float halo = exp(-max(s, 0.) * 1.1) * (.22 + l * .5) * (1. - a);
 o = vec4(c * a + vec3(.12, .30, .85) * halo, max(a, halo * .6)); }`;

/** Touche arrondie : trois anneaux (pied, arête, dessus) puis le dessus en éventail. [coin ×2, bord ×2, hauteur, retrait, pente] */
function touche(pas = 4) {
  const tour = [], o = [];
  for (const [cx, cy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= pas; i++) { const a = ((a0 + i / pas) * Math.PI) / 2; tour.push([cx, cy, Math.cos(a), Math.sin(a)]); }
  const anneaux = [[0, 0, 0.1], [0.84, 0.07, 0.2], [1, 0.12, 1]];
  tour.forEach((a, i) => {
    const b = tour[(i + 1) % tour.length];
    for (let j = 0; j < 2; j++) { const [s, t] = [anneaux[j], anneaux[j + 1]]; o.push(...a, ...s, ...b, ...s, ...b, ...t, ...a, ...s, ...b, ...t, ...a, ...t); }
    // pente 3 : dessus au bord ; pente 2 : centre
    o.push(...a, 1, 0.12, 3, ...b, 1, 0.12, 3, ...a, 1, 0.12, 2);
  });
  return new Float32Array(o);
}

/** `nom(code)` : texte écrit sur chaque touche */
export function creerClavier3d(zone, { nom, surEchec } = {}) {
  const toile = document.createElement('canvas');
  toile.setAttribute('aria-hidden', 'true');
  zone.prepend(toile);
  const gl = toile.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) { toile.remove(); throw new Error('3D indisponible'); }
  const progs = [programmeGl(gl, VS_SOCLE, FS_SOCLE, ['p']), programmeGl(gl, VS, FS, ['coin', 'bord', 'niveau', 'pose', 'etat'])];
  const places = new Map(TOUCHES.map((t, i) => [t.code, { i, x: t.x + t.l / 2 - LARGEUR / 2, y: HAUTEUR / 2 - t.y - t.h / 2, l: t.l, h: t.h }]));
  const forme = touche(), etats = new Float32Array(TOUCHES.length * 3), tamponEtats = gl.createBuffer();
  const donner = (tampon, donnees, usage) => { gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, donnees, usage); };
  const lire = (a, n, pas, depuis, parTouche) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, n, gl.FLOAT, false, pas, depuis); if (parTouche) gl.vertexAttribDivisor(a, 1); };
  const vaos = [gl.createVertexArray(), gl.createVertexArray()], [L2, H2] = [LARGEUR / 2 + 5, HAUTEUR / 2 + 5];
  gl.bindVertexArray(vaos[0]);
  donner(gl.createBuffer(), new Float32Array([-L2, -H2, L2, -H2, -L2, H2, L2, H2]), gl.STATIC_DRAW); lire(0, 2, 0, 0);
  gl.bindVertexArray(vaos[1]);
  donner(gl.createBuffer(), forme, gl.STATIC_DRAW); lire(0, 2, 28, 0); lire(1, 2, 28, 8); lire(2, 3, 28, 16);
  donner(gl.createBuffer(), new Float32Array([...places.values()].flatMap((p) => [p.x, p.y, p.l, p.h])), gl.STATIC_DRAW); lire(3, 4, 0, 0, true);
  donner(tamponEtats, etats, gl.DYNAMIC_DRAW); lire(4, 3, 0, 0, true);

  const texture = gl.createTexture();
  /** Tous les noms sur une seule image, posée à plat sur le clavier */
  function ecrireNoms(lireNom) {
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = LARGEUR * ECHELLE; c.height = HAUTEUR * ECHELLE;
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const t of TOUCHES) {
      const mot = lireNom(t.code), court = mot.length === 1;
      x.font = `600 ${court ? 38 : 23}px "Segoe UI", system-ui, sans-serif`;
      x.fillText(mot, (t.x + t.l / 2) * ECHELLE, (t.y + t.h / 2) * ECHELLE, (t.l - 0.36) * ECHELLE);
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const fin = gl.getExtension('EXT_texture_filter_anisotropic');
    if (fin) gl.texParameterf(gl.TEXTURE_2D, fin.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(fin.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }
  ecrireNoms(nom);

  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches, ondes = new Float32Array(ONDES * 4);
  const e = { bas: new Set(), testees: new Set(), ondes: [], actif: false, avant: 0, demande: 0, visible: true, fini: false, prochaine: 0.4 };
  function lancerOnde(code, force) {
    const p = places.get(code);
    if (p && !calme) e.ondes = [...e.ondes, { x: p.x, y: p.y, age: 0, force }].slice(-ONDES);
  }

  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    if (!e.actif && ms - e.avant < 32) return demander();
    try { if (!progs.every((p) => p.pret())) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.05, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    // Au repos, une onde part de temps en temps d'une touche au hasard
    if (!e.actif && !calme && (e.prochaine -= dt) < 0) { e.prochaine = 1.5 + Math.random(); lancerOnde(TOUCHES[Math.floor(Math.random() * TOUCHES.length)].code, 0.55); }
    for (const o of e.ondes) o.age += dt;
    e.ondes = e.ondes.filter((o) => o.age < 2.6);
    ondes.fill(0);
    e.ondes.forEach((o, i) => ondes.set([o.x, o.y, o.age, o.force], i * 4));
    let bouge = e.ondes.length > 0;
    for (const [code, p] of places) {
      const k = p.i * 3, but = e.bas.has(code) ? 1 : 0, vite = calme ? 1 : 1 - Math.exp(-dt * (but ? 45 : 16));
      etats[k] += (but - etats[k]) * vite;
      etats[k + 1] += (but - etats[k + 1]) * (calme ? 1 : 1 - Math.exp(-dt * (but ? 60 : 5)));
      etats[k + 2] = e.testees.has(code) ? 1 : 0;
      if (Math.abs(but - etats[k + 1]) > 0.004) bouge = true;
    }
    // Recul calculé pour que toute la largeur tienne, quelle que soit la forme de la carte
    const fov = 0.5, aspect = L / H, loin = Math.max((LARGEUR / 2 + 0.9) / (Math.tan(fov / 2) * aspect) + 2.2, 15.5);
    const vp = mul(perspective(fov, aspect, 0.5, 90), regarder([0, -loin * 0.62, loin * 0.785], [0, -0.1, 0]));
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(progs[0].p); gl.uniformMatrix4fv(progs[0].u.vp, false, vp); gl.uniform4fv(progs[0].u['ondes[0]'], ondes);
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(vaos[0]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(progs[1].p); gl.uniformMatrix4fv(progs[1].u.vp, false, vp); gl.uniform4fv(progs[1].u['ondes[0]'], ondes);
    gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(vaos[1]);
    gl.bindBuffer(gl.ARRAY_BUFFER, tamponEtats); gl.bufferSubData(gl.ARRAY_BUFFER, 0, etats);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, forme.length / 7, TOUCHES.length);
    // Rien ne bouge plus : la carte graphique se repose jusqu'à la prochaine touche
    if (bouge || (!e.actif && !calme && document.hasFocus())) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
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
    /** Montre ce relevé ; `frappe` : touche qui vient d'être pressée */
    montrer({ bas, testees }, frappe) { e.bas = new Set(bas.keys()); e.testees = new Set(testees); if (frappe) lancerOnde(frappe, 1); demander(); },
    activer(oui) { e.actif = oui; demander(); },
    ecrireNoms(lireNom) { ecrireNoms(lireNom); demander(); },
    detruire,
  };
}
