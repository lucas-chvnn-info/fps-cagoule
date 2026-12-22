// L'espace à libérer en cubes 3D (WebGL2, sans bibliothèque) : un cube = une quantité ronde de fichiers.
// Bleu : sera nettoyé. Gris : laissé. Au nettoyage, les cubes supprimés s'envolent et se dissolvent.

import { mul, perspective, programmeGl, regarder } from './math3d.js';

const COLONNES = 30, RANGS = 13, MAX = COLONNES * RANGS, Mo = 1048576;

/** Répartit les cubes : `unite` (octets par cube, valeur ronde) et nombre de cubes par catégorie non vide */
export function repartir(parts, max = MAX) {
  const pleines = parts.filter((p) => p.octets > 0), total = pleines.reduce((t, p) => t + p.octets, 0);
  // Go affichés par 1024 Mo : 1000 Mo serait une unité bancale
  const unites = [1, 2, 5, 10, 20, 50, 100, 200, 500].map((n) => n * Mo).concat([1, 2, 5, 10, 20, 50, 100].map((n) => n * 1024 * Mo));
  const cubes = (u) => pleines.map((p) => Math.max(1, Math.round(p.octets / u)));
  const unite = unites.find((u) => cubes(u).reduce((a, b) => a + b, 0) <= max) || unites.at(-1);
  return { unite, total, parts: pleines.map((p, i) => ({ ...p, cubes: Math.min(max, cubes(unite)[i]) })) };
}

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec4 pose; in vec3 etat; uniform mat4 vp; out vec3 nn; out vec3 lp; out float lum; out float alpha; out float haut;
void main(){ float a = etat.x, c = cos(a), s = sin(a); mat3 r = mat3(c, s, 0., -s, c, 0., 0., 0., 1.) * mat3(1., 0., 0., 0., c, s, 0., -s, c);
 vec3 q = r * (p * pose.w) + pose.xyz; nn = r * n; lp = p; lum = etat.y; alpha = etat.z; haut = q.z; gl_Position = vp * vec4(q, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 lp; in float lum; in float alpha; in float haut; out vec4 o;
void main(){ vec3 n = normalize(nn); float d = .34 + .5 * max(dot(n, normalize(vec3(-.45, -.6, .9))), 0.) + .16 * max(n.z, 0.);
 vec3 a = abs(lp) * 2.; float bord = smoothstep(.8, .97, max(min(a.x, a.y), max(min(a.y, a.z), min(a.x, a.z))));
 vec3 gris = vec3(.30, .32, .37), bleu = vec3(.16, .40, .96), c = mix(gris, bleu, min(lum, 1.)) * d;
 c += mix(vec3(.10), vec3(.35, .55, 1.) * .75, min(lum, 1.)) * bord; c += vec3(.35, .5, .9) * max(lum - 1., 0.);
 o = vec4(c * alpha, alpha); }`;

/** Vue où la plaque (large × RANGS) remplit le cadre sans dépasser, centrée */
export function cadrer(large, aspect) {
  const vp = mul(perspective(0.5, aspect, 1, 200), regarder([-15, -34, 27], [0, 0, 0])), x = large / 2, y = RANGS / 2, coins = [];
  for (const a of [-x, x]) for (const b of [-y, y]) for (const c of [0, 1.2]) {
    const q = [0, 1, 3].map((l) => vp[l] * a + vp[4 + l] * b + vp[8 + l] * c + vp[12 + l]);
    coins.push([q[0] / q[2], q[1] / q[2]]);
  }
  const [gx, gy] = [0, 1].map((k) => { const v = coins.map((c) => c[k]); return [Math.min(...v), Math.max(...v)]; });
  // Un peu d'air en haut pour l'envol ; jamais de cubes géants quand il en reste peu
  const zoom = Math.min(1.8 / (gx[1] - gx[0]), 1.5 / (gy[1] - gy[0]), 2.4), dx = (-(gx[0] + gx[1]) / 2) * zoom, dy = (-(gy[0] + gy[1]) / 2) * zoom - 0.08;
  for (let c = 0; c < 4; c++) { const w = vp[c * 4 + 3]; vp[c * 4] = vp[c * 4] * zoom + dx * w; vp[c * 4 + 1] = vp[c * 4 + 1] * zoom + dy * w; }
  return vp;
}

function cube() {
  const o = [];
  for (let f = 0; f < 6; f++) {
    const s = f % 2 ? 1 : -1, x = f >> 1, u = (x + 1) % 3, v = (x + 2) % 3, coin = (a, b) => { const q = [0, 0, 0]; q[x] = s / 2; q[u] = a / 2; q[v] = b / 2; return q; }, n = [0, 0, 0];
    n[x] = s;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) o.push(...coin(a, b), ...n);
  }
  return new Float32Array(o);
}

export function creerCubes3d(zone, { surEchec } = {}) {
  zone.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const toile = zone.firstChild, gl = toile.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) throw new Error('3D indisponible');
  const prog = programmeGl(gl, VS, FS, ['p', 'n', 'pose', 'etat']), donnees = new Float32Array(MAX * 7);
  const vao = gl.createVertexArray(), tampon = gl.createBuffer(), forme = cube();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, forme, gl.STATIC_DRAW);
  for (const [a, o] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 24, o); }
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferData(gl.ARRAY_BUFFER, donnees.byteLength, gl.DYNAMIC_DRAW);
  for (const [a, t, o] of [[2, 4, 0], [3, 3, 16]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, t, gl.FLOAT, false, 28, o); gl.vertexAttribDivisor(a, 1); }
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { cubes: [], large: COLONNES, coches: new Set(), eclaire: null, temps: 0, avant: 0, demande: 0, visible: true, fini: false, finVol: null };
  const vers = (a, b, k) => a + (b - a) * k;

  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    if (ms - e.avant < 32) return demander();
    try { if (!prog.pret()) return demander(); } catch { detruire(); return surEchec?.(); }
    const dt = Math.min(0.06, (ms - e.avant) / 1000), r = Math.min(2, devicePixelRatio || 1), L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    e.avant = ms;
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.temps += dt;
    let n = 0, bouge = false, vol = false;
    for (const c of e.cubes) {
      const but = e.coches.has(c.id) ? 1 : 0, lum = but + (e.eclaire === c.id ? 0.45 : 0);
      if (Math.abs(lum - c.lum) > 0.01) bouge = true;
      c.lum = calme ? lum : vers(c.lum, lum, 1 - Math.exp(-dt * 9));
      c.ne = Math.max(0, c.ne - dt);
      if (c.ne) { bouge = true; continue; }
      c.taille = calme ? 1 : vers(c.taille, 1, 1 - Math.exp(-dt * 7));
      if (c.taille < 0.99) bouge = true;
      let z = 0.5, tour = 0, alpha = 1, taille = c.taille * 0.84;
      if (c.vol != null) {
        c.vol += dt;
        const v = Math.max(0, c.vol) / 1.1;
        if (v >= 1) continue;
        vol = true;
        z += v * v * 9; tour = v * c.spin; alpha = 1 - v * v; taille *= 1 - v * 0.55;
      } else if (!calme) z += Math.sin(e.temps * 1.3 + c.x * 0.45 + c.y * 0.3) * 0.1 * Math.min(1, c.lum);
      donnees.set([c.x, c.y, z * c.taille, taille, tour, c.lum + (c.vol > 0 ? 0.5 : 0), alpha], n++ * 7);
    }
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(prog.u.vp, false, cadrer(e.large, L / H));
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tampon); gl.bufferSubData(gl.ARRAY_BUFFER, 0, donnees, 0, n * 7);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n);
    if (e.finVol && !vol) { e.finVol(); e.finVol = null; }
    // Au repos quand l'app n'est pas au premier plan
    if (bouge || vol || (!calme && document.hasFocus() && e.coches.size && e.cubes.length)) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), cadre = new ResizeObserver(demander);
  vu.observe(zone); cadre.observe(zone); addEventListener('focus', demander); document.addEventListener('visibilitychange', demander);
  function detruire() {
    e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); cadre.disconnect(); e.finVol?.();
    removeEventListener('focus', demander); document.removeEventListener('visibilitychange', demander);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.innerHTML = '';
  }

  return {
    /** Nouvelle analyse : pose les cubes, colonne par colonne ; renvoie les octets par cube */
    montrer(parts) {
      const { unite, parts: l } = repartir(parts), n = l.reduce((t, p) => t + p.cubes, 0), large = Math.ceil(n / RANGS);
      let i = 0;
      e.large = Math.max(1, large);
      e.cubes = l.flatMap((p) => Array.from({ length: p.cubes }, () => {
        const col = Math.floor(i / RANGS), rang = i % RANGS;
        i++;
        return { id: p.id, x: col - (large - 1) / 2, y: rang - (RANGS - 1) / 2, lum: 0, taille: calme ? 1 : 0, ne: calme ? 0 : col * 0.018 + rang * 0.008, vol: null, spin: 0 };
      })).slice(0, MAX);
      demander();
      return n ? unite : 0;
    },
    cocher(ids) { e.coches = new Set(ids); demander(); },
    eclairer(id) { e.eclaire = id; demander(); },
    /** Fait partir la part supprimée de chaque catégorie : `parts` = Map id → 0 à 1. Se résout à la fin du vol. */
    envoler(parts) {
      if (calme || !e.visible || document.hidden) return Promise.resolve();
      for (const [id, part] of parts) {
        const l = e.cubes.filter((c) => c.id === id && c.vol == null);
        for (const c of l.slice(0, Math.round(l.length * Math.min(1, part)))) { c.vol = -Math.random() * 0.7 - (c.x + COLONNES / 2) * 0.012; c.spin = 2 + Math.random() * 4; }
      }
      if (!e.cubes.some((c) => c.vol != null)) return Promise.resolve();
      demander();
      // Sécurité : si le rendu s'arrête (fenêtre cachée), l'app n'attend pas
      return Promise.race([new Promise((ok) => { e.finVol = ok; }), new Promise((ok) => setTimeout(ok, 3500))]);
    },
    detruire,
  };
}
