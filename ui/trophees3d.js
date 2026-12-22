// Médailles des trophées en 3D (WebGL2, sans bibliothèque) : métal poli, icône gravée en relief.
// Une seule scène : la grande médaille qui tourne, et les vignettes de la grille rendues une fois.

const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let l = 0; l < 4; l++) o[c * 4 + l] = a[l] * b[c * 4] + a[4 + l] * b[c * 4 + 1] + a[8 + l] * b[c * 4 + 2] + a[12 + l] * b[c * 4 + 3]; return o; };
const tournerY = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
const tournerX = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };

/** Profil de la médaille, du centre au bord puis au dos : [rayon, hauteur] */
const PROFIL = [[0, 0.075], [0.78, 0.075], [0.8, 0.09], [0.83, 0.15], [0.87, 0.165], [0.93, 0.165], [0.97, 0.145], [1, 0.1], [1, -0.1], [0.97, -0.145], [0.93, -0.165], [0.87, -0.165], [0.83, -0.15], [0.8, -0.09], [0.78, -0.075], [0, -0.075]];

/** Maillage d'une médaille à n côtés (64 : ronde) ; 8 nombres par sommet : position, normale, image */
export function medaille(n) {
  const o = [], C = 160, forme = (a) => {
    if (n >= 32) return 1;
    // Polygone aux angles arrondis : mélange entre le cercle et le polygone
    const p = (2 * Math.PI) / n, b = ((((a - Math.PI / 2) % p) + p * 1.5) % p) - p / 2, r = Math.cos(p / 2) / Math.cos(Math.abs(b) - p / 2);
    return Math.min(1.02, 1.1 * r) * 0.985;
  };
  const P = (i, k) => { const a = (k / C) * 2 * Math.PI, [r, z] = PROFIL[i], q = r * forme(a); return [q * Math.cos(a), q * Math.sin(a), z]; };
  for (let i = 0; i < PROFIL.length - 1; i++) for (let k = 0; k < C; k++) {
    const q = [P(i, k), P(i + 1, k), P(i + 1, k + 1), P(i, k + 1)];
    const u = q[2].map((v, j) => v - q[0][j]), w = q[3].map((v, j) => v - q[1][j]);
    let N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const m = Math.hypot(...N) || 1; N = N.map((v) => v / m);
    // Vers l'extérieur
    const c = q[1], bon = N[0] * c[0] + N[1] * c[1] + N[2] * c[2] * 6 >= 0 ? 1 : -1;
    for (const s of [0, 1, 2, 0, 2, 3]) o.push(...q[s], ...N.map((v) => v * bon), q[s][0] * 0.5 + 0.5, 0.5 - q[s][1] * 0.5);
  }
  return new Float32Array(o);
}

const VS = `#version 300 es
in vec3 p; in vec3 n; in vec2 t; uniform mat4 vp; uniform mat4 m; out vec3 w; out vec3 nn; out vec2 uv; out vec3 lp;
void main(){ vec4 q = m * vec4(p, 1.); w = q.xyz; nn = n; uv = t; lp = p; gl_Position = vp * q; }`;
const FS = `#version 300 es
precision highp float; in vec3 w; in vec3 nn; in vec2 uv; in vec3 lp; uniform mat4 m; uniform sampler2D relief; uniform vec3 clair; uniform vec3 sombre; uniform float eteint; uniform float temps; uniform float lumiere; uniform vec3 oeil; out vec4 o;
float h(vec2 q){ return texture(relief, q).r; }
vec3 studio(vec3 r){ float a = smoothstep(.55, .95, r.y) * 1.25, b = smoothstep(.12, .0, abs(r.x * .8 + r.y * .35 - .42)) * 1.1, c = smoothstep(.2, .0, abs(r.x + .72)) * .55;
 return vec3(.16 + .2 * (r.y * .5 + .5)) + vec3(1., .97, .92) * a + vec3(.95, .98, 1.) * b + vec3(.45, .65, 1.) * c; }
void main(){ vec3 n = nn; float grave = 0.;
 if (abs(n.z) > .95 && length(lp.xy) < .82) { vec2 q = lp.z > 0. ? uv : vec2(1. - uv.x, uv.y), e = vec2(1. / 512., 0.);
  grave = h(q); n = normalize(vec3(-(h(q + e.xy) - h(q - e.xy)) * 3.2 * sign(lp.z), (h(q + e.yx) - h(q - e.yx)) * 3.2, n.z)); }
 n = normalize(mat3(m) * n); vec3 v = normalize(oeil - w); if (dot(n, v) < 0.) n = -n;
 vec3 r = reflect(-v, n); float f = pow(1. - max(dot(n, v), 0.), 4.);
 float grain = fract(sin(dot(floor(lp.xy * 260.), vec2(12.9, 78.2))) * 43758.5) * .05;
 vec3 base = mix(sombre, clair, .32 + .68 * grave), c = base * (studio(r) + grain) * 1.12 + clair * f * .5;
 float eclat = smoothstep(.10, 0., abs(lp.x + lp.y * .5 - (mod(temps, 5.) * 1.6 - 2.))) * (1. - eteint); c += clair * eclat * .5;
 c = mix(c, vec3(dot(c, vec3(.33))) * vec3(.42, .45, .52), eteint);
 c *= lumiere; o = vec4(c / (1. + c * .28), 1.); }`;

/** Couleurs du métal : [clair, sombre] par niveau (0 : pas encore gagné) */
export const METAUX = [[[0.5, 0.52, 0.58], [0.2, 0.21, 0.24]], [[0.98, 0.62, 0.38], [0.42, 0.2, 0.1]], [[0.92, 0.95, 1], [0.34, 0.37, 0.43]], [[1, 0.8, 0.32], [0.5, 0.3, 0.06]], [[0.6, 0.86, 1], [0.1, 0.26, 0.55]]];

/** Relief de la face : l'icône et une couronne de points, en niveaux de gris adoucis (biseau) */
async function dessinerRelief(icone) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6.5 -6.5 37 37" width="512" height="512"><g fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${icone}</g>${Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * 2 * Math.PI; return `<circle cx="${(12 + Math.cos(a) * 13.2).toFixed(2)}" cy="${(12 + Math.sin(a) * 13.2).toFixed(2)}" r=".34" fill="#fff"/>`; }).join('')}</svg>`;
  const i = new Image();
  i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await i.decode();
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
  x.filter = 'blur(2.5px)'; x.drawImage(i, 0, 0, 512, 512);
  return c;
}

/** Scène : `montrer(trophee)` pour la grande médaille, `vignettes(liste, taille)` → Map id → image */
export async function creerTrophees3d(zone, liste) {
  zone.innerHTML = '<canvas class="p3-canvas" aria-hidden="true"></canvas>';
  const toile = zone.querySelector('canvas');
  const reliefs = await Promise.all(liste.map((t) => dessinerRelief(t.icone)));
  const gl = toile.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('3D indisponible');
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const x = gl.createShader(t);
    gl.shaderSource(x, s); gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
    gl.attachShader(p, x);
  }
  gl.linkProgram(p); gl.useProgram(p);
  const u = (n) => gl.getUniformLocation(p, n), U = Object.fromEntries(['vp', 'm', 'clair', 'sombre', 'eteint', 'temps', 'lumiere', 'oeil'].map((n) => [n, u(n)]));
  const formes = new Map();
  for (const n of new Set(liste.map((t) => t.forme))) {
    const d = medaille(n), v = gl.createVertexArray();
    gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    for (const [nom, taille, o] of [['p', 3, 0], ['n', 3, 12], ['t', 2, 24]]) { const a = gl.getAttribLocation(p, nom); if (a >= 0) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, taille, gl.FLOAT, false, 32, o); } }
    formes.set(n, { v, n: d.length / 8 });
  }
  const textures = new Map(liste.map((t, i) => {
    const x = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, reliefs[i]); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return [t.id, x];
  }));
  gl.enable(gl.DEPTH_TEST);
  const D = 4.6, F = 1 / Math.tan(0.27);
  function rendre(t, L, H, tour, pente, temps, lumiere = 1) {
    gl.uniform1f(U.lumiere, lumiere);
    gl.viewport(0, 0, L, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const a = L / H, k = a < 1 ? a : 1;
    gl.uniformMatrix4fv(U.vp, false, new Float32Array([(F * k) / a, 0, 0, 0, 0, F * k, 0, 0, 0, 0, -1.2, -1, 0, 0, D * 1.2 - 2.2, D]));
    gl.uniformMatrix4fv(U.m, false, mul(tournerX(pente), tournerY(tour)));
    gl.uniform3f(U.oeil, 0, 0, D);
    const [clair, sombre] = METAUX[t.niveau];
    gl.uniform3fv(U.clair, clair); gl.uniform3fv(U.sombre, sombre); gl.uniform1f(U.eteint, t.niveau ? 0 : 0.85); gl.uniform1f(U.temps, temps);
    gl.bindTexture(gl.TEXTURE_2D, textures.get(t.id));
    const f = formes.get(t.forme);
    gl.bindVertexArray(f.v); gl.drawArrays(gl.TRIANGLES, 0, f.n);
  }

  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const e = { t: liste[0], tour: 0, elan: 0, pente: 0.12, temps: 0, avant: 0, demande: 0, visible: true, fini: false };
  function image(ms) {
    e.demande = 0;
    if (e.fini || !e.visible || document.hidden) return;
    if (ms - e.avant < 32) return demander();
    const dt = Math.min(0.1, (ms - e.avant) / 1000); e.avant = ms;
    const r = devicePixelRatio || 1, L = Math.round(toile.clientWidth * r), H = Math.round(toile.clientHeight * r);
    if (!L || !H) return;
    if (toile.width !== L || toile.height !== H) { toile.width = L; toile.height = H; }
    e.temps += dt;
    if (!prise) { e.tour += e.elan * dt; e.elan *= Math.exp(-dt * 1.8); if (Math.abs(e.elan) < 0.05) e.tour += (Math.round(e.tour / (2 * Math.PI)) * 2 * Math.PI - e.tour) * (1 - Math.exp(-dt * 1.5)); }
    rendre(e.t, L, H, e.tour + (calme ? 0.35 : Math.sin(e.temps * 0.7) * 0.5), e.pente, calme ? 2.6 : e.temps);
    // Au repos quand l'app n'est pas au premier plan
    if (document.hasFocus() && (!calme || prise || Math.abs(e.elan) > 0.05)) demander();
  }
  const demander = () => { if (!e.demande && !e.fini) e.demande = requestAnimationFrame(image); };
  let prise = null;
  toile.addEventListener('pointerdown', (x) => { prise = x.clientX; toile.setPointerCapture(x.pointerId); demander(); });
  toile.addEventListener('pointermove', (x) => { if (prise == null) return; const d = x.clientX - prise; prise = x.clientX; e.tour += d * 0.012; e.elan = d * 0.35; demander(); });
  for (const n of ['pointerup', 'pointercancel']) toile.addEventListener(n, () => { prise = null; demander(); });
  const vu = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; demander(); }), taille = new ResizeObserver(demander);
  vu.observe(zone); taille.observe(zone); addEventListener('focus', demander); document.addEventListener('visibilitychange', demander);

  return {
    /** Change de médaille avec un tour complet */
    montrer(t) { e.t = t; e.temps = 0; if (!calme) { e.tour -= 2 * Math.PI; e.elan = 0; } demander(); },
    vignettes(l, cote = 180) {
      const o = new Map();
      toile.width = toile.height = cote;
      for (const t of l) { rendre(t, cote, cote, 0.3, 0.3, 2.2, 1.7); o.set(t.id, toile.toDataURL('image/png')); }
      demander();
      return o;
    },
    detruire() { e.fini = true; cancelAnimationFrame(e.demande); vu.disconnect(); taille.disconnect(); removeEventListener('focus', demander); document.removeEventListener('visibilitychange', demander); gl.getExtension('WEBGL_lose_context')?.loseContext(); zone.innerHTML = ''; },
  };
}
