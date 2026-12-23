// Vaisseaux 3D du test d'écran (WebGL2) : trois couloirs, positions en pixels entiers pour un mouvement net.

import { croix, norme, programmeGl } from './math3d.js';

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec3 t; uniform vec2 taille; uniform vec3 place; uniform float roulis; out vec3 k; out vec3 c;
mat3 rx(float a){ float s = sin(a), d = cos(a); return mat3(1., 0., 0., 0., d, s, 0., -s, d); }
void main(){ mat3 r = rx(-1.05 + roulis); vec3 q = r * p; k = r * n; c = t;
 gl_Position = vec4((place.xy + vec2(q.x, q.y) * place.z) / taille * 2. - 1., -q.z * .2, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 k; in vec3 c; out vec4 o;
void main(){ vec3 n = normalize(k); float d = max(dot(n, normalize(vec3(.35, .8, .6))), 0.), f = pow(1. - abs(n.z), 3.);
 float feu = step(1.2, c.b); o = vec4(mix(c * (.32 + .8 * d) + vec3(.25, .45, .9) * f * .35, c, feu), 1.); }`;

/** Coque facettée : nez vers +x, ailes en ±y, dessus en +z */
export function vaisseau() {
  const o = [], GRIS = [0.55, 0.6, 0.68], BLEU = [0.18, 0.43, 0.95], NUIT = [0.13, 0.15, 0.2], FEU = [0.5, 0.8, 1.3];
  const face = (teinte, a, b, c, dehors) => {
    let n = norme(croix(b.map((x, i) => x - a[i]), c.map((x, i) => x - a[i])));
    // Normale tournée vers l'extérieur de la pièce
    if (n.reduce((s, x, i) => s + x * (a[i] - dehors[i]), 0) < 0) n = n.map((x) => -x);
    for (const s of [a, b, c]) o.push(...s, ...n, ...teinte);
  };
  /** Pièce convexe tendue entre un anneau de points et deux pointes */
  const fuseau = (anneau, avant, arriere, teinte, teinteArriere = teinte) => {
    const m = anneau.reduce((s, q) => s.map((x, i) => x + q[i] / anneau.length), [0, 0, 0]);
    anneau.forEach((q, i) => { const r = anneau[(i + 1) % anneau.length]; face(teinte, q, r, avant, m); face(teinteArriere, q, r, arriere, m); });
  };
  fuseau([[-0.25, -0.2, 0], [-0.25, -0.1, 0.17], [-0.25, 0.1, 0.17], [-0.25, 0.2, 0], [-0.25, 0.09, -0.12], [-0.25, -0.09, -0.12]], [1.1, 0, -0.03], [-0.85, 0, 0.02], GRIS);
  fuseau([[0.12, -0.075, 0.1], [0.05, 0, 0.22], [0.12, 0.075, 0.1]], [0.52, 0, 0.07], [-0.28, 0, 0.15], NUIT);
  for (const s of [-1, 1]) {
    fuseau([[0.2, s * 0.1, 0.02], [-0.55, s * 0.12, 0.05], [-0.55, s * 0.12, -0.04]], [-0.62, s * 0.86, -0.06], [-0.3, s * 0.05, 0], BLEU);
    fuseau([[-0.45, s * 0.22, 0.09], [-0.45, s * 0.32, 0], [-0.45, s * 0.22, -0.07], [-0.45, s * 0.13, 0]], [0.12, s * 0.22, 0.01], [-0.78, s * 0.22, 0.01], NUIT);
    fuseau([[-0.79, s * 0.22, 0.07], [-0.79, s * 0.28, 0.01], [-0.79, s * 0.22, -0.05], [-0.79, s * 0.16, 0.01]], [-0.74, s * 0.22, 0.01], [-1.05, s * 0.22, 0.01], FEU);
    fuseau([[-0.45, s * 0.12, 0.1], [-0.8, s * 0.14, 0.1], [-0.62, s * 0.17, 0.1]], [-0.88, s * 0.2, 0.4], [-0.6, s * 0.14, 0.08], BLEU);
  }
  return new Float32Array(o);
}

/** `dessiner([{ x, fond, roulis }])` : un couloir par entrée, du haut vers le bas */
export function creerVaisseaux(toile) {
  const gl = toile.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) throw new Error('3D indisponible');
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 't']), forme = vaisseau();
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, forme, gl.STATIC_DRAW);
  for (const a of [0, 1, 2]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 36, a * 12); }
  gl.enable(gl.DEPTH_TEST);
  return {
    dessiner(voies) {
      const L = Math.round(innerWidth * devicePixelRatio), H = Math.round(innerHeight * devicePixelRatio);
      if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
      gl.viewport(0, 0, L, H);
      gl.enable(gl.SCISSOR_TEST);
      const h = Math.floor(H / voies.length), bas = (i) => H - h * (i + 1);
      voies.forEach((v, i) => { gl.scissor(0, i === voies.length - 1 ? 0 : bas(i), L, h + voies.length); gl.clearColor(...v.fond, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); });
      gl.disable(gl.SCISSOR_TEST);
      if (!prog.pret()) return;
      gl.useProgram(prog.p);
      gl.uniform2f(prog.u.taille, L, H);
      // Deux vaisseaux par couloir : il y en a toujours un à suivre
      const taille = Math.round(h * 0.36), tour = L + taille * 2.4;
      voies.forEach((v, i) => {
        gl.uniform1f(prog.u.roulis, Math.sin(v.roulis * 1.3) * 0.28);
        for (const d of [0, 0.5]) {
          gl.uniform3f(prog.u.place, Math.round(((v.x + d * tour) % tour) - taille * 1.2), bas(i) + Math.round(h * 0.52), taille);
          gl.drawArrays(gl.TRIANGLES, 0, forme.length / 9);
        }
      });
    },
  };
}
