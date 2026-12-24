// Décollage : du clic sur « Jouer » à l'ouverture du jeu, sa jaquette file dans un tunnel de lumière.
// Se ferme dès que le jeu est là, et ne demande plus rien à la carte graphique ensuite.

import { programmeGl } from './math3d.js';

const PATIENCE = 30000;
const VS = '#version 300 es\nin vec2 p; out vec2 q; void main(){ q = p; gl_Position = vec4(p, 0., 1.); }';
const FS = `#version 300 es
precision highp float; in vec2 q; uniform float aspect, route, vite, fin; out vec4 o;
float h(float n){ return fract(sin(n * 127.1) * 43758.5453); }
void main(){ vec2 p = q * vec2(aspect, 1.); float r = length(p) + 1e-3, a = atan(p.y, p.x) / 6.2831853 + .5, z = .55 / r; vec3 c = vec3(0.);
 // Trois couches de traits : chaque tranche d'angle a son départ, sa longueur et sa vitesse
 for (int k = 0; k < 3; k++) { float n = 150. + float(k) * 90., s = floor(a * n), f = abs(fract(a * n) - .5) * 2., g = h(s + float(k) * 91.), d = fract(z * (.35 + g * .3) + route * (.5 + g) + g * 7.);
  float queue = mix(.05, .55, min(vite, 1.)), t = smoothstep(1. - queue, 1., d) * smoothstep(1., .55, f) * step(.62, h(s * 3.7 + float(k)));
  c += mix(vec3(.16, .40, 1.), vec3(.62, .80, 1.), g * g) * t * smoothstep(.05, .55, r) * (.45 + .55 * vite); }
 float anneaux = smoothstep(.94, 1., fract(z * .55 + route * .8)) * smoothstep(.12, .6, r) * .22 * vite;
 c += vec3(.2, .45, 1.) * anneaux + vec3(.09, .22, .62) * exp(-r * 2.6) * (.5 + vite) + vec3(.7, .85, 1.) * fin * exp(-r * (5. - 4.6 * fin));
 // Plus sombre derrière le nom du jeu et les actions
 c *= mix(.10, 1., smoothstep(.35, 1.05, length((p + vec2(0., .46)) * vec2(.95, 2.3))));
 o = vec4(vec3(.055, .058, .07) * (1. - fin * .4) + c, 1.); }`;

function tunnel(toile, calme) {
  const gl = toile.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const prog = programmeGl(gl, VS, FS, ['p']), e = { route: 0, vite: 0.1, but: 0.55, fin: 0, sortie: false, avant: 0, demande: 0, arret: false };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const image = (ms) => {
    if (e.arret) return;
    e.demande = requestAnimationFrame(image);
    // 60 images par seconde au plus, et 15 quand une autre fenêtre est devant : le jeu qui s'ouvre passe avant
    if (document.hidden || ms - e.avant < (document.hasFocus() || e.sortie ? 15 : 65)) return;
    const dt = Math.min(0.07, (ms - e.avant) / 1000);
    e.avant = ms;
    try { if (!prog.pret()) return; } catch { e.arret = true; toile.hidden = true; return; }
    const L = Math.round(toile.clientWidth * 0.75), H = Math.round(toile.clientHeight * 0.75);
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.vite += (e.but - e.vite) * (1 - Math.exp(-dt * 1.6));
    if (e.sortie) e.fin = Math.min(1, e.fin + dt * 1.1);
    e.route += dt * (0.12 + e.vite * 0.85);
    gl.viewport(0, 0, L, H);
    gl.useProgram(prog.p);
    gl.uniform1f(prog.u.aspect, L / H); gl.uniform1f(prog.u.route, e.route); gl.uniform1f(prog.u.vite, e.vite); gl.uniform1f(prog.u.fin, e.fin);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (calme) e.arret = true;
  };
  e.demande = requestAnimationFrame(image);
  return {
    partir() { if (!calme) { e.sortie = true; e.but = 1.6; } },
    detruire() { e.arret = true; cancelAnimationFrame(e.demande); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

/** Ouvre la scène. Renvoie `{ dire(texte), prevenir(texte), partir(actions), fermer() }` */
export function ouvrirDecollage(zone, { nom, image }) {
  const $ = (q) => zone.querySelector(q), calme = matchMedia('(prefers-reduced-motion: reduce)').matches, toile = document.createElement('canvas');
  zone.className = 'decollage';
  toile.setAttribute('aria-hidden', 'true');
  zone.prepend(toile);
  const jaquette = $('.dc-jaquette');
  jaquette.style.backgroundImage = image ? `url('${image}')` : '';
  jaquette.textContent = image ? '' : nom.split(/\s+/).map((m) => m[0]).join('').slice(0, 2).toUpperCase();
  $('.dc-nom').textContent = nom;
  $('.dc-etat').textContent = 'Lancement…';
  $('.dc-actions').replaceChildren();
  $('.dc-alerte').hidden = true;
  zone.hidden = false;
  const fond = tunnel(toile, calme);
  let ouverte = true, sortie = null;
  const patience = setTimeout(() => s.fermer(), PATIENCE);
  const auClavier = (e) => { if (e.key === 'Escape') { e.stopPropagation(); s.fermer(); } };
  addEventListener('keydown', auClavier, true);
  zone.onclick = () => s.fermer();
  const s = {
    get ouverte() { return ouverte; },
    dire(texte) { if (ouverte && !sortie) $('.dc-etat').textContent = texte.replace(/^Lancement de .*/, 'Lancement…'); },
    /** Un souci trouvé pendant que le jeu s'ouvre */
    prevenir(texte) { if (ouverte && !sortie) { $('.dc-alerte').textContent = texte; $('.dc-alerte').hidden = false; } },
    /** Le jeu est là : ce que l'app a fait pour lui, puis la scène s'efface */
    partir(actions = []) {
      if (!ouverte || sortie) return;
      $('.dc-etat').textContent = 'C\'est parti';
      $('.dc-actions').replaceChildren(...actions.slice(0, 5).map((a, i) => { const li = document.createElement('li'); li.textContent = a; li.style.setProperty('--i', i); return li; }));
      zone.classList.add('part');
      fond?.partir();
      sortie = setTimeout(() => s.fermer(), 1900);
    },
    fermer() {
      if (!ouverte) return;
      ouverte = false;
      clearTimeout(patience); clearTimeout(sortie);
      removeEventListener('keydown', auClavier, true);
      zone.classList.add('fini');
      setTimeout(() => { fond?.detruire(); toile.remove(); if (!zone.querySelector('canvas')) zone.hidden = true; }, calme ? 0 : 320);
    },
  };
  return s;
}
