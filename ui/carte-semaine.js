// Carte de la semaine : une image 1080 × 1350 à partager, dessinée à partir des chiffres de l'app.

/** Chiffres de la carte. `jours` : 7 × { secondes } ; `parties` : r6_session filtrées sur la semaine ; `clips` : noms de clips */
export function resumerSemaine({ sessions, jours, parties = [], genres = [] }) {
  const secondes = sessions.reduce((t, s) => t + s.duree_s, 0), parJeu = {};
  for (const s of sessions) parJeu[s.jeu] = (parJeu[s.jeu] || 0) + s.duree_s;
  const mesurees = sessions.filter((s) => s.moyenne > 0), poids = mesurees.reduce((t, s) => t + s.duree_s, 0);
  const r = parties.map((p) => p.resultat && { ...p.resultat, map: p.map }).filter(Boolean), complets = r.filter((x) => !x.partiel);
  const somme = (k) => complets.reduce((t, x) => t + x[k], 0), ops = {}, maps = {};
  for (const x of complets) for (const o of x.operateurs || []) ops[o] = (ops[o] || 0) + 1;
  for (const x of r) if (x.map) { const m = (maps[x.map] ||= { g: 0, p: 0 }); if (x.nous > x.eux) m.g++; else if (x.nous < x.eux) m.p++; }
  const premier = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const compte = (g) => genres.filter((x) => x === g).length;
  return {
    secondes, parties: sessions.length, jeu: premier(parJeu), jours: jours.map((j) => j.secondes),
    fps: poids ? Math.round(mesurees.reduce((t, s) => t + s.moyenne * s.duree_s, 0) / poids) : null,
    r6: r.length ? {
      gagnees: r.filter((x) => x.nous > x.eux).length, perdues: r.filter((x) => x.nous < x.eux).length,
      kd: complets.length ? somme('kills') / Math.max(1, somme('morts')) : null, kills: somme('kills'),
      operateur: premier(ops), map: Object.entries(maps).sort((a, b) => b[1].g - b[1].p - (a[1].g - a[1].p) || b[1].g - a[1].g).filter((m) => m[1].g)[0]?.[0] || null,
    } : null,
    clips: genres.length, meilleur: ['ACE', '4K', '3K', '2K'].map((g) => [g, compte(g)]).find((x) => x[1]) || null,
  };
}

const charger = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const heures = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60) % 60).padStart(2, '0')}` : `${Math.round(s / 60)} min`);

/** Dessine la carte ; `titre` : « Du 21 au 27 déc. », `pseudo` facultatif */
export async function dessinerSemaineCarte(toile, d, { titre, pseudo, iconeOperateur }) {
  const L = 1080, H = 1350, c = toile.getContext('2d');
  toile.width = L; toile.height = H;
  const police = (t, g = 700) => `${g} ${t}px "Segoe UI", system-ui, sans-serif`;
  const texte = (t, x, y, taille, couleur = '#fff', g = 700, align = 'left') => { c.font = police(taille, g); c.fillStyle = couleur; c.textAlign = align; c.fillText(t, x, y); };
  const [logo, op] = await Promise.all([charger('logo.png'), d.r6?.operateur && iconeOperateur ? charger(iconeOperateur) : null]);

  // Fond gris, lueur bleue et sol en grille néon
  const f = c.createLinearGradient(0, 0, 0, H); f.addColorStop(0, '#202227'); f.addColorStop(1, '#101114');
  c.fillStyle = f; c.fillRect(0, 0, L, H);
  const lueur = c.createRadialGradient(L * 0.72, 260, 20, L * 0.72, 260, 720); lueur.addColorStop(0, 'rgba(47,111,237,.42)'); lueur.addColorStop(1, 'rgba(47,111,237,0)');
  c.fillStyle = lueur; c.fillRect(0, 0, L, H);
  const horizon = 1010; c.lineWidth = 2;
  for (let i = -14; i <= 14; i++) { const g = c.createLinearGradient(0, horizon, 0, H); g.addColorStop(0, 'rgba(111,157,255,0)'); g.addColorStop(1, 'rgba(111,157,255,.34)'); c.strokeStyle = g; c.beginPath(); c.moveTo(L / 2 + i * 42, horizon); c.lineTo(L / 2 + i * 260, H); c.stroke(); }
  for (let i = 1; i < 9; i++) { const y = horizon + (H - horizon) * (i / 8) ** 2; c.strokeStyle = `rgba(111,157,255,${(0.04 + i * 0.035).toFixed(3)})`; c.beginPath(); c.moveTo(0, y); c.lineTo(L, y); c.stroke(); }

  if (logo) c.drawImage(logo, 70, 66, 84, 84);
  texte('MA SEMAINE', logo ? 178 : 70, 104, 34, '#6f9dff'); texte(titre, logo ? 178 : 70, 146, 30, '#a3a9b8', 500);
  if (pseudo) texte(pseudo, L - 70, 104, 34, '#fff', 700, 'right');

  texte(heures(d.secondes), 66, 348, 150); texte(d.jeu ? `de jeu, surtout ${d.jeu}` : 'de jeu', 74, 402, 34, '#a3a9b8', 500);

  // Une barre en relief par jour
  const max = Math.max(...d.jours, 1), base = 690, haut = 190;
  d.jours.forEach((s, i) => {
    const x = 74 + i * 136, l = 92, h = s ? Math.max(10, (s / max) * haut) : 6, e = 18;
    c.fillStyle = s ? '#2f6fed' : '#34373e'; c.fillRect(x, base - h, l, h);
    if (s) {
      c.fillStyle = '#1d479b'; c.beginPath(); c.moveTo(x + l, base - h); c.lineTo(x + l + e, base - h - e); c.lineTo(x + l + e, base - e); c.lineTo(x + l, base); c.fill();
      c.fillStyle = '#8fb4ff'; c.beginPath(); c.moveTo(x, base - h); c.lineTo(x + e, base - h - e); c.lineTo(x + l + e, base - h - e); c.lineTo(x + l, base - h); c.fill();
    }
    texte('LMMJVSD'[i], x + l / 2, base + 42, 28, '#a3a9b8', 600, 'center');
  });

  // Tuiles de chiffres
  const r = d.r6, tuiles = [
    ['Parties', d.parties], d.fps && ['FPS moyen', d.fps],
    r && ['Victoires R6', `${r.gagnees} / ${r.gagnees + r.perdues}`], r?.kd != null && ['KD', r.kd.toFixed(2)],
    r?.map && ['Meilleure map', r.map], r?.operateur && ['Opérateur', r.operateur, op],
    d.meilleur && [d.meilleur[1] > 1 ? `${d.clips} clips dont` : 'Plus beau clip', `${d.meilleur[1] > 1 ? `${d.meilleur[1]} × ` : ''}${d.meilleur[0]}`],
    r?.kills && ['Kills', r.kills],
  ].filter(Boolean).slice(0, 6);
  tuiles.forEach(([nom, v, image], i) => {
    const x = 70 + (i % 3) * 320, y = 790 + Math.floor(i / 3) * 190, l = 300, h = 168;
    c.fillStyle = 'rgba(18,19,23,.82)'; c.strokeStyle = 'rgba(111,157,255,.35)'; c.lineWidth = 2; c.beginPath(); c.roundRect(x, y, l, h, 20); c.fill(); c.stroke();
    texte(nom, x + 24, y + 48, 26, '#a3a9b8', 500);
    let t = 58; const large = l - 48 - (image ? 74 : 0);
    for (c.font = police(t); c.measureText(String(v)).width > large && t > 24; c.font = police(t)) t -= 2;
    texte(String(v), x + 24, y + 124, t);
    if (image) c.drawImage(image, x + l - 88, y + 66, 66, 66);
  });
  texte('FPS Cagoule', L / 2, H - 52, 30, 'rgba(255,255,255,.75)', 700, 'center');
}
