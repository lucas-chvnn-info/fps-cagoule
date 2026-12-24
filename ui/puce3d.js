// Le processeur en 3D (WebGL2, sans bibliothèque) : chaque cœur est une colonne qui monte avec son travail.

import { cube, mul, perspective, programmeGl, regarder } from './math3d.js';

const MAX = 320, PAS = 1.06, RANG = 1.62;
const JEU = [0.24, 0.5, 1], FOND = [0.5, 0.54, 0.64], SOCLE = [0.115, 0.125, 0.16], CARTE = [0.13, 0.145, 0.19], CADRE = [0.2, 0.215, 0.26], OR = [0.5, 0.42, 0.24];

/** Processeurs logiques regroupés par cœur, et place de chaque cœur sur la puce : rangées de huit au plus */
export function disposer(coeurs) {
  const l = [], rang = new Map();
  coeurs.forEach((c, i) => { if (!rang.has(c.coeur)) { rang.set(c.coeur, l.length); l.push({ fils: [], fond: c.fond }); } l[rang.get(c.coeur)].fils.push(i); });
  const rangees = Math.ceil(l.length / 8), colonnes = Math.ceil(l.length / rangees);
  l.forEach((c, i) => {
    const r = Math.floor(i / colonnes), dans = Math.min(colonnes, l.length - r * colonnes);
    c.x = ((i % colonnes) - (dans - 1) / 2) * PAS; c.y = ((rangees - 1) / 2 - r) * RANG;
  });
  return { coeurs: l, rangees, colonnes };
}

/** Charge moyenne d'un cœur, en % */
export const chargeCoeur = (c, charges) => c.fils.reduce((s, i) => s + (charges[i] || 0), 0) / (c.fils.length || 1);

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec3 pose; in vec3 dim; in vec4 teinte; uniform mat4 vp; out vec3 nn; out vec4 t; out float h;
void main(){ vec3 w = p * dim + pose; nn = n; t = teinte; h = p.z; gl_Position = vp * vec4(w, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 nn; in vec4 t; in float h; out vec4 o;
void main(){ float d = .34 + .62 * max(dot(normalize(nn), normalize(vec3(-.35, -.6, .75))), 0.);
 o = vec4(t.rgb * (d + t.a * (.25 + h * .85)), 1.); }`;

export function creerPuce3d(zone, { surCoeur, surEchec } = {}) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const toile = zone.firstChild, gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) { zone.replaceChildren(); throw new Error('3D indisponible'); }
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 'pose', 'dim', 'teinte']), donnees = new Float32Array(MAX * 10), vao = gl.createVertexArray(), tampon = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, cube(0.5), gl.STATIC_DRAW);
  for (const [a, o] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, o); }
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, donnees.byteLength, gl.DYNAMIC_DRAW);
  for (const [a, t, o] of [[2, 3, 0], [3, 3, 12], [4, 4, 24]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, t, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(a, 1); }
  gl.enable(gl.DEPTH_TEST);
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { plan: null, charges: [], vues: [], lueurs: [], vif: null, t: 0, avant: 0, demande: 0, visible: true, fini: false, vx: 0, sx: 0, vp: null };

  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden || !e.plan) return;
    if (ms - e.avant < 30) return demander();
    try { if (!prog.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.06, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.sx += (e.vx - e.sx) * (1 - Math.exp(-dt * 4));
    const { coeurs, rangees, colonnes } = e.plan, large = colonnes * PAS + 0.5, profond = rangees * RANG + 0.1, k = calme ? 1 : 1 - Math.exp(-dt * 4);
    let n = 0, bouge = false, total = 0;
    const boite = (x, y, z, a, b, c, t, lueur) => { if (n < MAX) donnees.set([x, y, z, a, b, c, t[0], t[1], t[2], lueur], n++ * 10); };
    boite(0, 0, -0.34, large + 2.6, profond + 2.1, 0.14, CARTE, 0);
    boite(0, 0, -0.2, large + 0.5, profond + 0.45, 0.14, CADRE, 0); boite(0, 0, -0.06, large + 0.2, profond + 0.15, 0.08, SOCLE, 0);
    // Le cache, derrière chaque rangée
    for (let i = 0; i < rangees; i++) boite(0, ((rangees - 1) / 2 - i) * RANG + 0.72, 0.02, large - 0.55, 0.26, 0.05, JEU, 0.1);
    coeurs.forEach((c, i) => {
      const choisi = e.vif === i, base = c.fond ? FOND : JEU, but = choisi ? 1 : e.vif == null ? 0.45 : 0.12, bl = c.fils.length;
      e.lueurs[i] = (e.lueurs[i] || 0) + (but - (e.lueurs[i] || 0)) * (calme ? 1 : 1 - Math.exp(-dt * 10));
      boite(c.x, c.y, 0.02, 0.94, 0.94, 0.05, SOCLE.map((x) => x * 1.5), choisi ? 0.8 : 0);
      c.fils.forEach((f, j) => {
        const v = e.vues[f] || 0, charge = Math.min(100, e.charges[f] || 0);
        e.vues[f] = v + (charge - v) * k; total += v;
        if (Math.abs(charge - e.vues[f]) > 0.3) bouge = true;
        boite(c.x + (j - (bl - 1) / 2) * (0.82 / bl), c.y, 0.07, 0.82 / bl - 0.05, 0.8, 0.06 + e.vues[f] * 0.0135, base, e.lueurs[i] * (0.35 + e.vues[f] * 0.009));
      });
    });
    // Les données entrent et sortent d'autant plus vite que le processeur travaille
    total /= e.charges.length || 1; e.t += dt * (0.25 + total * 0.02);
    const pistes = Math.min(18, colonnes * 2);
    for (let i = 0; i < pistes; i++) for (const s of [-1, 1]) {
      const x = ((i + 0.5) / pistes - 0.5) * (large - 0.1), y0 = s * (profond / 2 + 0.3), y1 = s * (profond / 2 + 0.98);
      boite(x, (y0 + y1) / 2, -0.2, 0.035, 0.68, 0.012, CADRE, 0.1); boite(x, y1, -0.2, 0.11, 0.11, 0.03, OR, 0.15);
      if (!calme) { const q = (e.t + ((i * 7) % 11) / 11) % 1; boite(x, y0 + (y1 - y0) * (s > 0 ? q : 1 - q), -0.19, 0.055, 0.16, 0.02, JEU, Math.sin(q * Math.PI) * 1.6); }
    }
    const aspect = L / H, loin = Math.max(profond * 1.35 + 5.2, (large + 2.8) / aspect / 0.5);
    e.vp = mul(perspective(0.5, aspect, 0.5, 120), regarder([e.sx * loin * 0.05, -loin * 0.8, loin * 0.6], [0, -0.22, 0.1]));
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.vp, false, e.vp);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferSubData(gl.ARRAY_BUFFER, 0, donnees, 0, n * 10); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n);
    // Au repos quand l'app n'est pas au premier plan
    if ((!calme && document.hasFocus()) || bouge) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  /** Cœur le plus proche du pointeur, à l'écran */
  function sous(x, y) {
    if (!e.vp) return null;
    const v = e.vp, l = toile.clientWidth, h = toile.clientHeight;
    let mieux = null, d = 38 ** 2;
    e.plan.coeurs.forEach((c, i) => {
      const z = 0.1 + chargeCoeur(c, e.vues) * 0.0067, w = v[3] * c.x + v[7] * c.y + v[11] * z + v[15];
      const dx = ((v[0] * c.x + v[4] * c.y + v[8] * z + v[12]) / w + 1) / 2 * l - x, dy = (1 - (v[1] * c.x + v[5] * c.y + v[9] * z + v[13]) / w) / 2 * h - y;
      if (dx * dx + dy * dy < d) { d = dx * dx + dy * dy; mieux = i; }
    });
    return mieux;
  }
  toile.addEventListener('pointermove', (x) => { e.vx = (x.offsetX / toile.clientWidth) * 2 - 1; const q = sous(x.offsetX, x.offsetY); if (q !== e.vif) { e.vif = q; surCoeur?.(q); } demander(); });
  toile.addEventListener('pointerleave', () => { e.vx = 0; e.vif = null; surCoeur?.(null); demander(); });
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  vu.observe(zone); cadre.observe(zone); document.addEventListener('visibilitychange', demander); addEventListener('focus', demander);
  function detruire() {
    if (e.fini) return;
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect(); document.removeEventListener('visibilitychange', demander); removeEventListener('focus', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.replaceChildren();
  }
  return {
    get visible() { return e.visible && !e.fini; },
    poser(coeurs) { e.plan = disposer(coeurs); demander(); return e.plan; },
    charges(l) { e.charges = l; demander(); },
    detruire,
  };
}
