// La voix en relief (WebGL2, sans bibliothèque) : graves au centre, aigus sur les bords, chaque ligne est un instant qui s'éloigne.

import { mul, perspective, programmeGl, regarder } from './math3d.js';

export const BANDES = 72;
const LIGNES = 84, COLONNES = BANDES * 2 - 1;
const VS = `#version 300 es
precision highp float; uniform mat4 vp; uniform sampler2D son; uniform float tete, glisse, large; out float haut; out float age; out float cote;
float h(int c, int l){ int k = (int(tete) - l + ${LIGNES * 4}) % ${LIGNES}; return texelFetch(son, ivec2(clamp(c, 0, ${BANDES - 1}), k), 0).r; }
float lisse(int c, int l){ return h(c, l) * .5 + (h(c - 1, l) + h(c + 1, l)) * .25; }
void main(){ int c = gl_VertexID / 2, l = ${LIGNES - 3} - gl_InstanceID + (gl_VertexID & 1), b = abs(c - ${BANDES - 1}); float u = float(c) / ${COLONNES - 1}., a = (float(l) + glisse) / ${LIGNES}.;
 haut = lisse(b, l) * (1. - a * .3); age = a; cote = abs(u - .5) * 2.;
 gl_Position = vp * vec4((u - .5) * large, a * 9., pow(haut, 1.25) * 2.1 * smoothstep(1., .8, cote), 1.); }`;
const FS = `#version 300 es
precision highp float; in float haut; in float age; in float cote; uniform float vif; out vec4 o;
void main(){ float bord = smoothstep(1., .8, cote) * smoothstep(1., .55, age), n = fract(age * ${LIGNES}.), trait = smoothstep(.0, .16, n) * smoothstep(.5, .16, n);
 vec3 c = mix(vec3(.05, .12, .34), vec3(.2, .48, 1.), smoothstep(.0, .45, haut)); c = mix(c, vec3(.85, .95, 1.), smoothstep(.5, 1., haut));
 c *= .28 + trait * (.55 + haut) + haut * .9; float a = bord * (.35 + haut * .65) * mix(.75, 1., vif); o = vec4(c * a, a); }`;

export function creerMicro3d(zone, { surEchec } = {}) {
  const toile = document.createElement('canvas');
  toile.setAttribute('aria-hidden', 'true');
  zone.prepend(toile);
  const gl = toile.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) { toile.remove(); throw new Error('3D indisponible'); }
  const prog = programmeGl(gl, VS, FS, []), image = gl.createTexture(), vide = gl.createVertexArray(), ligne = new Uint8Array(BANDES);
  // Au repos : une houle lente, déjà là à l'ouverture (et immobile si Windows coupe les animations)
  const houle = (i, t) => 74 + 58 * Math.sin(i * 0.16 + t * 1.3) * Math.sin(i * 0.06 - t * 0.8);
  gl.bindTexture(gl.TEXTURE_2D, image); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, BANDES, LIGNES, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from({ length: BANDES * LIGNES }, (_, k) => houle(k % BANDES, performance.now() / 1000 - (LIGNES - Math.floor(k / BANDES)) / 30)));
  for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { actif: false, tete: LIGNES - 1, cumul: 0, avant: 0, demande: 0, visible: true, fini: false, bandes: null };
  function dessiner(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    if (!e.actif && ms - e.avant < 32) return demander();
    try { if (!prog.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.05, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    gl.bindTexture(gl.TEXTURE_2D, image);
    // 30 lignes par seconde, quelle que soit la fréquence de l'écran
    for (e.cumul += dt * 30; e.cumul >= 1; e.cumul--) {
      const b = e.actif ? e.bandes?.() : null, t = ms / 1000;
      for (let i = 0; i < BANDES; i++) ligne[i] = b ? b[i] : houle(i, t);
      e.tete = (e.tete + 1) % LIGNES;
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, e.tete, BANDES, 1, gl.RED, gl.UNSIGNED_BYTE, ligne);
    }
        gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog.p); gl.bindVertexArray(vide);
    gl.uniformMatrix4fv(prog.u.vp, false, mul(perspective(0.62, L / H, 0.3, 40), regarder([0, -4.6, 2.9], [0, 1.6, 0.55])));
    gl.uniform1f(prog.u.large, Math.min(16, Math.max(5, (L / H) * 3.7))); gl.uniform1f(prog.u.tete, e.tete); gl.uniform1f(prog.u.glisse, e.cumul); gl.uniform1f(prog.u.vif, e.actif ? 1 : 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, COLONNES * 2, LIGNES - 2);
    if (e.actif || (!calme && document.hasFocus())) demander();
  }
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
  /** `ecouter(f)` : f() renvoie les BANDES hauteurs (0 à 255) du moment ; null pour revenir au repos */
  return { ecouter(f) { e.bandes = f; e.actif = !!f; demander(); }, detruire };
}
