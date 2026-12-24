// Les disques en 3D (WebGL2, sans bibliothèque) : barrette M.2, boîtier SSD ou disque dur à plateaux.
// Les cases des puces s'allument selon la place prise ; les données circulent selon le débit réel.

import { cube, mul, perspective, programmeGl, regarder } from './math3d.js';

const MAX = 900, CASES = [9, 5], PUCES = 4;
const BLEU = [0.24, 0.5, 1], CYAN = [0.35, 0.8, 0.95], ORANGE = [1, 0.55, 0.2], CARTE = [0.13, 0.145, 0.19], PUCE = [0.1, 0.105, 0.13], VIDE = [0.17, 0.18, 0.215], METAL = [0.3, 0.32, 0.37], OR = [0.5, 0.42, 0.24], PLATEAU = [0.5, 0.53, 0.6];

/** Un disque par emplacement : lecteurs, place prise, débits et température. `debits` : numéro et lecteurs donnés par Windows */
export function reunir(disques, volumes, debits = [], temps = []) {
  return disques.slice(0, 4).map((x) => {
    const n = Number(x.numero), d = debits.find((y) => y.numero === n), v = volumes.filter((y) => d?.lettres.includes(y.lettre) || (!d && disques.length === 1)).filter((y) => y.taille);
    const total = v.reduce((s, y) => s + Number(y.taille), 0), libre = v.reduce((s, y) => s + Number(y.libre), 0);
    return {
      nom: x.nom, forme: x.bus === 'NVMe' ? 'm2' : /HDD/i.test(x.type || '') ? 'plateaux' : 'boite', lettres: v.map((y) => y.lettre), libre: total ? libre : null, pris: total ? 1 - libre / total : 0,
      lecture: d?.lecture || 0, ecriture: d?.ecriture || 0, temp: temps.find((t) => t.numero === n)?.temp ?? (x.temperature > 0 ? x.temperature : null),
    };
  });
}

/** 0 au repos, 1 vers 3 Go/s : l'œil voit autant la différence entre 1 et 10 Mo/s qu'entre 100 et 1000 */
export const vivacite = (o) => (o < 20000 ? 0 : Math.min(1, Math.max(0.08, (Math.log10(o) - 4.3) / 5.2)));

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec4 pose; in vec3 dim; in vec4 teinte; uniform mat4 vp; out vec3 nn; out vec4 t;
void main(){ float c = cos(pose.w), s = sin(pose.w); mat2 r = mat2(c, s, -s, c); vec3 q = p * dim; q.xy = r * q.xy; nn = vec3(r * n.xy, n.z); t = teinte; gl_Position = vp * vec4(q + pose.xyz, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 nn; in vec4 t; out vec4 o;
void main(){ float d = .34 + .62 * max(dot(normalize(nn), normalize(vec3(-.35, -.6, .75))), 0.); o = vec4(t.rgb * (d + t.a), 1.); }`;

export function creerSsd3d(zone, { surEchec } = {}) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const toile = zone.firstChild, gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) { zone.replaceChildren(); throw new Error('3D indisponible'); }
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 'pose', 'dim', 'teinte']), donnees = new Float32Array(MAX * 11), vao = gl.createVertexArray(), tampon = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, cube(0.5), gl.STATIC_DRAW);
  for (const [a, o] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, o); }
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, donnees.byteLength, gl.DYNAMIC_DRAW);
  for (const [a, t, o] of [[2, 4, 0], [3, 3, 16], [4, 4, 28]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, t, gl.FLOAT, false, 44, o); gl.vertexAttribDivisor(a, 1); }
  gl.enable(gl.DEPTH_TEST);
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { l: [], vues: [], avant: 0, demande: 0, visible: true, fini: false, vx: 0, sx: 0 };
  let n = 0;
  // `cube` est posé au sol : z est le dessous de la boîte
  const boite = (x, y, z, a, b, c, t, lueur = 0, tour = 0) => { if (n < MAX) donnees.set([x, y, z, tour, a, b, c, t[0], t[1], t[2], lueur], n++ * 11); };
  /** Points lumineux d'un bout à l'autre d'un trajet ; `sens` -1 : vers le PC */
  const flux = (points, t, force, teinte, sens) => {
    if (calme || !force) return;
    const longs = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1])), total = longs.reduce((a, b) => a + b, 0), combien = 2 + Math.round(force * 5);
    for (let k = 0; k < combien; k++) {
      let q = (t + k / combien) % 1; if (sens < 0) q = 1 - q;
      let d = q * total, i = 0;
      while (i < longs.length - 1 && d > longs[i]) d -= longs[i++];
      const f = d / (longs[i] || 1), a = points[i], b = points[i + 1], plat = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
      boite(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2], plat ? 0.24 : 0.07, plat ? 0.07 : 0.24, 0.03, teinte, 0.5 + force);
    }
  };
  function m2(x, d, v) {
    boite(x, 0, 0, 8, 2.2, 0.12, CARTE);
    boite(x - 4.18, 0.28, 0.02, 0.42, 1.5, 0.08, CARTE); boite(x - 4.18, -0.86, 0.02, 0.42, 0.46, 0.08, CARTE);
    for (let i = 0; i < 14; i++) if (i !== 3) boite(x - 4.2, -0.98 + i * 0.147, 0.1, 0.34, 0.08, 0.015, OR, 0.15);
    boite(x + 3.86, 0, 0.12, 0.28, 0.5, 0.04, OR);
    // Contrôleur : il chauffe le premier
    const chaud = d.temp >= 65 ? ORANGE : BLEU, activite = Math.max(v.lit, v.ecrit);
    boite(x - 2.75, 0, 0.12, 1.25, 1.35, 0.16, PUCE.map((c) => c * 1.5)); boite(x - 2.75, 0, 0.28, 0.7, 0.78, 0.02, chaud, d.temp >= 65 ? 0.5 : -0.1 + activite * 0.9);
    const total = CASES[0] * CASES[1] * PUCES, pleines = v.pris * total;
    for (let q = 0; q < PUCES; q++) {
      const cx = x - 1.28 + q * 1.42;
      boite(cx, 0, 0.12, 1.28, 1.76, 0.15, PUCE);
      for (let i = 0; i < CASES[0]; i++) for (let j = 0; j < CASES[1]; j++) {
        const rang = q * CASES[0] * CASES[1] + i * CASES[1] + j, p = Math.min(1, Math.max(0, pleines - rang));
        boite(cx - 0.54 + i * 0.135, 0.66 - j * 0.33, 0.27, 0.105, 0.27, 0.025 + p * 0.05, VIDE.map((c, k) => c + (BLEU[k] - c) * p), p * 0.2);
      }
    }
    const lignes = [0.92, -0.92];
    flux([[x - 4.2, 0.5, 0.13], [x - 3.4, 0.5, 0.13]], v.tl, v.lit, BLEU, -1); flux([[x - 4.2, -0.4, 0.13], [x - 3.4, -0.4, 0.13]], v.te, v.ecrit, CYAN, 1);
    flux([[x - 2.7, 0.7, 0.13], [x - 2.7, lignes[0] + 0.07, 0.13], [x + 3.6, lignes[0] + 0.07, 0.13]], v.tl, v.lit, BLEU, -1);
    flux([[x - 2.7, -0.7, 0.13], [x - 2.7, lignes[1] - 0.07, 0.13], [x + 3.6, lignes[1] - 0.07, 0.13]], v.te, v.ecrit, CYAN, 1);
  }
  function boitier(x, d, v) {
    boite(x, 0, 0, 5.6, 3.9, 0.5, METAL.map((c) => c * 0.72)); boite(x, 0, 0.5, 5.3, 3.6, 0.04, METAL.map((c) => c * 0.55));
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) boite(x + a * 2.45, b * 1.6, 0.54, 0.16, 0.16, 0.02, METAL, 0.2);
    boite(x - 3, -0.5, 0.08, 0.5, 2, 0.22, PUCE); for (let i = 0; i < 9; i++) boite(x - 3.05, -1.35 + i * 0.21, 0.3, 0.34, 0.09, 0.015, OR, 0.15);
    // La place prise, en barres
    for (let i = 0; i < 20; i++) { const p = Math.min(1, Math.max(0, v.pris * 20 - i)); boite(x - 2.09 + i * 0.22, 0.2, 0.54, 0.15, 1.7, 0.03 + p * 0.05, METAL.map((c, k) => c * 0.85 + (BLEU[k] - c * 0.85) * p), p * 0.2); }
    flux([[x - 3.2, -1.15, 0.56], [x + 2.4, -1.15, 0.56]], v.tl, v.lit, BLEU, -1); flux([[x - 3.2, -1.4, 0.56], [x + 2.4, -1.4, 0.56]], v.te, v.ecrit, CYAN, 1);
  }
  function plateaux(x, d, v) {
    boite(x, 0, 0, 6, 4.2, 0.3, METAL.map((c) => c * 0.6));
    const cx = x - 0.65, cote = (r) => 2 * r * Math.tan(Math.PI / 32), disque = (r, z, h, t, l = 0) => { for (let i = 0; i < 16; i++) boite(cx, 0, z, 2 * r, cote(r), h + i * 0.0003, t, l, (i * Math.PI) / 16); };
    disque(1.95, 0.3, 0.1, PLATEAU, -0.12);
    // La partie remplie du plateau, de l'extérieur vers le centre
    disque(1.9, 0.4, 0.012, BLEU, -0.05); disque(Math.max(0.5, 1.9 - v.pris * 1.4), 0.41, 0.014, PLATEAU, -0.1); disque(0.42, 0.42, 0.11, METAL, 0.1);
    for (let i = 0; i < 3; i++) { const a = v.tour + (i * 2 * Math.PI) / 3; boite(cx + Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.53, 0.09, 0.09, 0.02, PUCE); }
    // Le bras cherche quand le disque travaille
    const px = x + 2.35, py = -1.45, bras = 2.42 + (0.18 + 0.16 * Math.sin(v.tour * 0.37)) * Math.min(1, (v.lit + v.ecrit) * 2), long = 2.7;
    boite(px, py, 0.3, 0.7, 0.7, 0.24, METAL, 0.05, bras); boite(px + Math.cos(bras) * long * 0.5, py + Math.sin(bras) * long * 0.5, 0.48, long, 0.17, 0.05, METAL, 0.25, bras);
    boite(px + Math.cos(bras) * long, py + Math.sin(bras) * long, 0.46, 0.24, 0.24, 0.07, BLEU, 0.2 + Math.max(v.lit, v.ecrit), bras);
  }
  const FORMES = { m2, boite: boitier, plateaux };

  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden || !e.l.length) return;
    if (ms - e.avant < 30) return demander();
    try { if (!prog.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.06, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.sx += (e.vx - e.sx) * (1 - Math.exp(-dt * 4));
    // Un disque au milieu de chaque colonne de texte
    const aspect = L / H, tan = Math.tan(0.2), loin = Math.max(e.l.every((d) => d.forme === 'm2') ? 9.4 : 13.6, (e.l.length * 10.8) / (2 * tan * aspect)), pas = (2 * loin * tan * aspect) / e.l.length;
    let bouge = false; n = 0;
    e.l.forEach((d, i) => {
      const v = (e.vues[i] ||= { pris: 0, lit: 0, ecrit: 0, tl: 0, te: 0, tour: 0 }), vers = (cle, but, vite) => { v[cle] += (but - v[cle]) * (calme ? 1 : 1 - Math.exp(-dt * vite)); if (Math.abs(but - v[cle]) > 0.004) bouge = true; else v[cle] = but; };
      vers('pris', d.pris, 2.5); vers('lit', vivacite(d.lecture), 3); vers('ecrit', vivacite(d.ecriture), 3);
      v.tl = (v.tl + dt * (0.12 + v.lit * 0.7)) % 1; v.te = (v.te + dt * (0.12 + v.ecrit * 0.7)) % 1; if (!calme) v.tour += dt * 5;
      FORMES[d.forme]((i - (e.l.length - 1) / 2) * pas, d, v);
    });
    const vp = mul(perspective(0.4, aspect, 0.5, 200), regarder([e.sx * loin * 0.05, -loin * 0.72, loin * 0.69], [0, 0, 0.15]));
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.vp, false, vp);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferSubData(gl.ARRAY_BUFFER, 0, donnees, 0, n * 11); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n);
    if (bouge || (!calme && document.hasFocus())) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  toile.addEventListener('pointermove', (x) => { e.vx = (x.offsetX / toile.clientWidth) * 2 - 1; demander(); });
  toile.addEventListener('pointerleave', () => { e.vx = 0; demander(); });
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  vu.observe(zone); cadre.observe(zone); document.addEventListener('visibilitychange', demander); addEventListener('focus', demander);
  function detruire() {
    if (e.fini) return;
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect(); document.removeEventListener('visibilitychange', demander); removeEventListener('focus', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.replaceChildren();
  }
  return { get visible() { return e.visible && !e.fini; }, poser(l) { e.l = l; demander(); }, detruire };
}
