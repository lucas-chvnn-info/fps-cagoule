// Décor des maps dans la vue 3D : vrais sols vus du dessus, murs en relief, terrain extérieur avec ses hauteurs.
// Données : cartes/<map>.json (v3) et cartes/<map>-<n>.webp (0 = extérieur, 1… = étages du bas vers le haut).

export const HAUTEUR_MUR = 1.5;

/**
 * Faces d'un plan de murs (masque l × h, ligne 0 en haut) : côtés et dessus, en rectangles les plus grands possible.
 * Rend un tableau [x, y, k, ombre] par sommet : x, y en cases, k = 0 au pied et 1 en haut.
 */
export function faces(m, l, h) {
  const o = [];
  const plein = (x, y) => x >= 0 && y >= 0 && x < l && y < h && m[y * l + x] === 1;
  const cote = (x1, y1, x2, y2, s) => o.push(x1, y1, 0, s, x2, y2, 0, s, x2, y2, 1, s, x1, y1, 0, s, x2, y2, 1, s, x1, y1, 1, s);
  // Bords horizontaux (nord et sud), puis verticaux (ouest et est) ; les bords alignés ne font qu'une face
  for (let y = 0; y <= h; y++)
    for (let x = 0, debut = 0, sens = 0; x <= l; x++) {
      const s = x < l ? plein(x, y) - plein(x, y - 1) : 0;
      if (s === sens) continue;
      if (sens) cote(debut, y, x, y, sens > 0 ? 0.6 : 0.88);
      debut = x;
      sens = s;
    }
  for (let x = 0; x <= l; x++)
    for (let y = 0, debut = 0, sens = 0; y <= h; y++) {
      const s = y < h ? plein(x, y) - plein(x - 1, y) : 0;
      if (s === sens) continue;
      if (sens) cote(x, debut, x, y, sens > 0 ? 0.68 : 0.78);
      debut = y;
      sens = s;
    }
  // Dessus : bandes de ligne, prolongées vers le bas tant qu'elles sont identiques
  const pris = new Uint8Array(l * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < l; x++) {
      if (!plein(x, y) || pris[y * l + x]) continue;
      let x2 = x;
      while (x2 < l && plein(x2, y) && !pris[y * l + x2]) x2++;
      let y2 = y + 1;
      const pareil = () => { if (y2 >= h) return false; for (let i = x; i < x2; i++) if (!plein(i, y2) || pris[y2 * l + i]) return false; return true; };
      while (pareil()) y2++;
      for (let j = y; j < y2; j++) pris.fill(1, j * l + x, j * l + x2);
      o.push(x, y, 1, 1, x2, y, 1, 1, x2, y2, 1, 1, x, y, 1, 1, x2, y2, 1, 1, x, y2, 1, 1);
      x = x2 - 1;
    }
  return new Float32Array(o);
}

/** Terrain : grille de hauteurs (dm) → triangles [x, y, z] en mètres, coordonnées de l'image comprises dans x et y */
export function relief({ l, h, pas, z }, [x0, y0, L, H]) {
  const o = new Float32Array((l - 1) * (h - 1) * 18);
  let k = 0;
  const point = (i, j) => { o[k++] = x0 + Math.min(L, (i + 0.5) * pas); o[k++] = y0 + H - Math.min(H, (j + 0.5) * pas); o[k++] = z[j * l + i] / 10; };
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < l - 1; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) point(i + a, j + b);
  return o;
}

const VS_TEXTURE = `#version 300 es
in vec3 p; uniform mat4 vp; uniform vec4 zone; uniform float dz; out vec2 uv; out vec3 m;
void main(){ m = p; uv = vec2((p.x - zone.x) / zone.z, 1. - (p.y - zone.y) / zone.w); gl_Position = vp * vec4(p.xy, p.z + dz, 1.); }`;
const FS_TEXTURE = `#version 300 es
precision highp float; in vec2 uv; in vec3 m; uniform sampler2D t; uniform float a; uniform float clair; uniform float pret; out vec4 o;
void main(){ vec4 c = texture(t, uv); float k = c.a * a; if (k < .02) discard;
 vec3 n = normalize(cross(dFdx(m), dFdy(m))); float l = .82 + .18 * abs(dot(n, normalize(vec3(.35, -.45, .82))));
 vec2 b = min(uv, 1. - uv); k *= smoothstep(0., .05, min(b.x, b.y) + (1. - clair) );
 vec3 x = pow(c.rgb, vec3(.82)) * 1.12; o = vec4(mix(vec3(.13, .14, .17), x * l, pret), k); }`;
const VS_BLOC = `#version 300 es
in vec4 p; uniform mat4 vp; uniform vec4 zone; uniform vec2 cases; uniform float z; uniform float h; out float k; out float s;
void main(){ k = p.z; s = p.w; vec2 q = vec2(zone.x + p.x / cases.x * zone.z, zone.y + zone.w - p.y / cases.y * zone.w); gl_Position = vp * vec4(q, z + p.z * h, 1.); }`;
const FS_BLOC = `#version 300 es
precision highp float; in float k; in float s; uniform vec3 c; uniform float a; out vec4 o;
void main(){ o = vec4(c * s * (s > .95 ? 1. : mix(.6, 1., k)), a); }`;

const MUR = [0.95, 0.94, 0.91], CASSABLE = [0.79, 0.56, 0.3];

/** Prépare le décor pour un contexte WebGL ; `redessiner` est appelé quand une image arrive */
export function creerCarte(gl, plan, { programme, tableau, decoder, redessiner, dossier = 'cartes/' }) {
  const pTexture = programme(VS_TEXTURE, FS_TEXTURE), pBloc = programme(VS_BLOC, FS_BLOC), { zone, l, h } = plan, aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  let vivant = true;
  const texture = (fichier) => {
    const t = { t: gl.createTexture(), pret: 0 };
    gl.bindTexture(gl.TEXTURE_2D, t.t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([34, 36, 44, 0]));
    const im = new Image();
    im.onload = () => {
      if (!vivant || gl.isContextLost()) return;
      gl.bindTexture(gl.TEXTURE_2D, t.t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.generateMipmap(gl.TEXTURE_2D);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      t.pret = 1;
      redessiner();
    };
    im.src = dossier + fichier;
    return t;
  };
  const [x0, y0, L, H] = zone;
  const plat = tableau(new Float32Array([x0, y0, 0, x0 + L, y0, 0, x0 + L, y0 + H, 0, x0, y0, 0, x0 + L, y0 + H, 0, x0, y0 + H, 0]), [[pTexture.a('p'), 3]]);
  const bloc = (texte) => tableau(faces(decoder(texte, l * h), l, h), [[pBloc.a('p'), 4]]);
  const niveaux = plan.niveaux.map((n) => ({ z: n.z / 10, rdc: n.rdc, t: texture(n.img), murs: bloc(n.murs), cassables: bloc(n.cassables) }));
  const dehors = { t: texture(plan.exterieur), g: tableau(relief(plan.terrain, zone), [[pTexture.a('p'), 3]]) };
  const rdc = Math.max(0, niveaux.findIndex((n) => n.rdc));

  /** visibles : opacité voulue de chaque niveau (0 à 1) */
  function dessiner(vp, leve, visibles) {
    const image = (t, g, dz, a, clair) => {
      gl.useProgram(pTexture.p);
      gl.uniformMatrix4fv(pTexture.u.vp, false, vp);
      gl.uniform4fv(pTexture.u.zone, zone);
      gl.uniform1f(pTexture.u.dz, dz);
      gl.uniform1f(pTexture.u.a, a);
      gl.uniform1f(pTexture.u.clair, clair);
      gl.uniform1f(pTexture.u.pret, t.pret);
      gl.bindTexture(gl.TEXTURE_2D, t.t);
      gl.bindVertexArray(g.v);
      gl.drawArrays(gl.TRIANGLES, 0, g.n);
    };
    niveaux.forEach((n, i) => {
      const a = visibles[i], z = leve(n.z);
      if (i === rdc && t0(dehors.t)) {
        // Sous le rez-de-chaussée, le terrain devient un voile pour laisser voir le sous-sol
        const v = Math.max(a, 0.14);
        gl.depthMask(v > 0.6);
        image(dehors.t, dehors.g, z - n.z - 0.2, v, 1);
      }
      if (a < 0.02) return;
      gl.depthMask(a > 0.6);
      image(n.t, plat, z, a, 0);
      gl.useProgram(pBloc.p);
      gl.uniformMatrix4fv(pBloc.u.vp, false, vp);
      gl.uniform4fv(pBloc.u.zone, zone);
      gl.uniform2f(pBloc.u.cases, l, h);
      gl.uniform1f(pBloc.u.z, z);
      gl.uniform1f(pBloc.u.a, a);
      for (const [g, c, haut] of [[n.murs, MUR, HAUTEUR_MUR], [n.cassables, CASSABLE, HAUTEUR_MUR - 0.06]]) {
        if (!g.n) continue;
        gl.uniform1f(pBloc.u.h, haut);
        gl.uniform3fv(pBloc.u.c, c);
        gl.bindVertexArray(g.v);
        gl.drawArrays(gl.TRIANGLES, 0, g.n);
      }
    });
    gl.depthMask(true);
  }
  const t0 = (t) => t.pret === 1;
  return { niveaux: niveaux.map((n) => n.z), rdc, dessiner, detruire() { vivant = false; } };
}
