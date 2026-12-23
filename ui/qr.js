// QR code (norme ISO 18004) : texte en octets, versions 1 à 6, correction moyenne. Assez pour une adresse de 106 caractères.

/** Par version : octets de données par bloc, octets de correction par bloc, nombre de blocs */
const VERSIONS = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [32, 18, 2], [43, 24, 2], [27, 16, 4]];

// Corps de Galois à 256 éléments (x⁸ + x⁴ + x³ + x² + 1)
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 285 : 0); }
const fois = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correction(donnees, n) {
  let g = [1];
  for (let i = 0; i < n; i++) g = [...g, 0].map((c, j) => c ^ fois(g[j - 1] || 0, EXP[i]));
  const r = [...donnees, ...Array(n).fill(0)];
  for (let i = 0; i < donnees.length; i++) { const t = r[i]; if (t) for (let j = 0; j <= n; j++) r[i + j] ^= fois(g[j], t); }
  return r.slice(donnees.length);
}

const MASQUES = [(l, c) => (l + c) % 2, (l) => l % 2, (l, c) => c % 3, (l, c) => (l + c) % 3, (l, c) => ((l >> 1) + Math.floor(c / 3)) % 2,
  (l, c) => ((l * c) % 2) + ((l * c) % 3), (l, c) => (((l * c) % 2) + ((l * c) % 3)) % 2, (l, c) => (((l + c) % 2) + ((l * c) % 3)) % 2];

/** Défauts de lisibilité d'un dessin : longues bandes, carrés unis, faux repères, déséquilibre */
function defauts(m) {
  const n = m.length;
  let p = 0, noirs = 0;
  for (const lire of [(a, b) => m[a][b], (a, b) => m[b][a]]) for (let a = 0; a < n; a++) {
    let suite = 1, ligne = '';
    for (let b = 0; b < n; b++) {
      ligne += lire(a, b);
      if (b && lire(a, b) === lire(a, b - 1)) suite++; else { if (suite >= 5) p += suite - 2; suite = 1; }
    }
    if (suite >= 5) p += suite - 2;
    for (const motif of ['10111010000', '00001011101']) for (let i = ligne.indexOf(motif); i >= 0; i = ligne.indexOf(motif, i + 1)) p += 40;
  }
  for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) {
    noirs += m[l][c];
    if (l && c && m[l][c] === m[l - 1][c] && m[l][c] === m[l][c - 1] && m[l][c] === m[l - 1][c - 1]) p += 3;
  }
  return p + Math.floor(Math.abs((noirs * 100) / (n * n) - 50) / 5) * 10;
}

/** Tableau de lignes de 0 et 1 (1 = noir), sans la marge blanche ; null si le texte est trop long */
export function qr(texte) {
  const octets = [...new TextEncoder().encode(texte)], v = VERSIONS.findIndex(([d, , b]) => octets.length + 2 <= d * b) + 1;
  if (!v) return null;
  const [parBloc, corr, blocs] = VERSIONS[v - 1], n = 17 + 4 * v;
  // Mode « octets » (0100), longueur, texte, fin, remplissage
  const bits = [0, 1, 0, 0], ajoute = (x, k) => { for (let i = k - 1; i >= 0; i--) bits.push((x >> i) & 1); };
  ajoute(octets.length, 8);
  for (const o of octets) ajoute(o, 8);
  ajoute(0, 4);
  const donnees = [];
  for (let i = 0; i < bits.length; i += 8) donnees.push(parseInt(bits.slice(i, i + 8).join('').padEnd(8, '0'), 2));
  for (let i = 0; donnees.length < parBloc * blocs; i++) donnees.push(i % 2 ? 17 : 236);
  const l = Array.from({ length: blocs }, (_, i) => donnees.slice(i * parBloc, (i + 1) * parBloc)), c = l.map((b) => correction(b, corr)), suite = [];
  for (let i = 0; i < parBloc; i++) for (const b of l) suite.push(b[i]);
  for (let i = 0; i < corr; i++) for (const b of c) suite.push(b[i]);

  const m = Array.from({ length: n }, () => Array(n).fill(null)), pose = (y, x, val) => { if (y >= 0 && x >= 0 && y < n && x < n) m[y][x] = val ? 1 : 0; };
  for (const [y, x] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const d = Math.max(Math.abs(a), Math.abs(b)); pose(y + a, x + b, d !== 2 && d !== 4); }
  if (v > 1) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) pose(n - 7 + a, n - 7 + b, Math.max(Math.abs(a), Math.abs(b)) !== 1);
  for (let i = 8; i < n - 8; i++) { pose(6, i, i % 2 === 0); pose(i, 6, i % 2 === 0); }
  // Places du format, réservées puis écrites selon le masque
  const format = (masque) => {
    let r = masque << 10;
    for (let i = 14; i >= 10; i--) if ((r >> i) & 1) r ^= 0x537 << (i - 10);
    const f = ((masque << 10) | r) ^ 0x5412, bit = (i) => (f >> i) & 1;
    for (let i = 0; i < 15; i++) {
      if (i < 6) pose(i, 8, bit(i)); else if (i < 8) pose(i + 1, 8, bit(i)); else pose(n - 15 + i, 8, bit(i));
      if (i < 8) pose(8, n - 1 - i, bit(i)); else if (i === 8) pose(8, 7, bit(i)); else pose(8, 14 - i, bit(i));
    }
    pose(n - 8, 8, 1);
  };
  format(0);
  const libres = [];
  for (let x = n - 1, haut = true; x > 0; x -= 2, haut = !haut) {
    if (x === 6) x--;
    for (let i = 0; i < n; i++) for (const cx of [x, x - 1]) { const y = haut ? n - 1 - i : i; if (m[y][cx] === null) libres.push([y, cx]); }
  }
  let mieux = null;
  MASQUES.forEach((f, k) => {
    format(k);
    libres.forEach(([y, x], i) => { m[y][x] = ((suite[i >> 3] ?? 0) >> (7 - (i & 7)) & 1) ^ (f(y, x) === 0 ? 1 : 0); });
    const p = defauts(m);
    if (!mieux || p < mieux.p) mieux = { p, m: m.map((r) => [...r]) };
  });
  return mieux.m;
}

/** Dessin SVG d'un QR code, marge blanche de 4 carrés comprise */
export function qrSvg(texte) {
  const m = qr(texte);
  if (!m) return '';
  const n = m.length + 8, d = m.flatMap((r, y) => r.map((x, c) => (x ? `M${c + 4},${y + 4}h1v1h-1z` : ''))).join('');
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code à scanner"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#0b0c10"/></svg>`;
}
