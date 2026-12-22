// Carte de la semaine : une image 1080 × 1350 à partager, dessinée à partir des chiffres de l'app.

/** Chiffres de la carte. `jours` : 7 × { secondes } */
export function resumerSemaine({ sessions, jours }) {
  const secondes = sessions.reduce((t, s) => t + s.duree_s, 0), parJeu = {};
  for (const s of sessions) parJeu[s.jeu] = (parJeu[s.jeu] || 0) + s.duree_s;
  const mesurees = sessions.filter((s) => s.moyenne > 0), poids = mesurees.reduce((t, s) => t + s.duree_s, 0);
  const premier = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return {
    secondes, parties: sessions.length, jeu: premier(parJeu), jours: jours.map((j) => j.secondes),
    fps: poids ? Math.round(mesurees.reduce((t, s) => t + s.moyenne * s.duree_s, 0) / poids) : null,
    jeux: Object.keys(parJeu).length, record: mesurees.length ? Math.round(Math.max(...mesurees.map((s) => s.moyenne))) : null,
    longue: Math.max(0, ...sessions.map((s) => s.duree_s)), boostees: sessions.filter((s) => s.boost).length,
  };
}

const charger = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const heures = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60) % 60).padStart(2, '0')}` : `${Math.round(s / 60)} min`);

/** Fond commun des images à partager : gris, lueur bleue, sol en grille néon, logo et titre */
export async function preparerCarte(toile, { titre, sous, L = 1080, H = 1350, horizon = 1010 }) {
  const c = toile.getContext('2d');
  toile.width = L; toile.height = H;
  const police = (t, g = 700) => `${g} ${t}px "Segoe UI", system-ui, sans-serif`;
  const texte = (t, x, y, taille, couleur = '#fff', g = 700, align = 'left') => { c.font = police(taille, g); c.fillStyle = couleur; c.textAlign = align; c.fillText(t, x, y); };
  /** Taille réduite jusqu'à tenir dans `large` */
  const ajuste = (t, x, y, taille, large, couleur, g) => { for (c.font = police(taille, g); c.measureText(t).width > large && taille > 20; c.font = police(taille, g)) taille -= 2; texte(t, x, y, taille, couleur, g); };
  const cadre = (x, y, l, h) => { c.fillStyle = 'rgba(18,19,23,.82)'; c.strokeStyle = 'rgba(111,157,255,.35)'; c.lineWidth = 2; c.beginPath(); c.roundRect(x, y, l, h, 20); c.fill(); c.stroke(); };
  const logo = await charger('logo.png');
  const f = c.createLinearGradient(0, 0, 0, H); f.addColorStop(0, '#202227'); f.addColorStop(1, '#101114');
  c.fillStyle = f; c.fillRect(0, 0, L, H);
  const lueur = c.createRadialGradient(L * 0.72, 260, 20, L * 0.72, 260, 720); lueur.addColorStop(0, 'rgba(47,111,237,.42)'); lueur.addColorStop(1, 'rgba(47,111,237,0)');
  c.fillStyle = lueur; c.fillRect(0, 0, L, H);
  c.lineWidth = 2;
  for (let i = -14; i <= 14; i++) { const g = c.createLinearGradient(0, horizon, 0, H); g.addColorStop(0, 'rgba(111,157,255,0)'); g.addColorStop(1, 'rgba(111,157,255,.34)'); c.strokeStyle = g; c.beginPath(); c.moveTo(L / 2 + i * 42, horizon); c.lineTo(L / 2 + i * 260, H); c.stroke(); }
  for (let i = 1; i < 9; i++) { const y = horizon + (H - horizon) * (i / 8) ** 2; c.strokeStyle = `rgba(111,157,255,${(0.04 + i * 0.035).toFixed(3)})`; c.beginPath(); c.moveTo(0, y); c.lineTo(L, y); c.stroke(); }
  if (logo) c.drawImage(logo, 70, 66, 84, 84);
  const x = logo ? 178 : 70;
  texte(titre, x, sous ? 104 : 122, 34, '#6f9dff');
  if (sous) texte(sous, x, 146, 30, '#a3a9b8', 500);
  texte('FPS Cagoule', L / 2, H - 52, 30, 'rgba(255,255,255,.75)', 700, 'center');
  return { c, L, H, texte, ajuste, cadre };
}

/** Dessine la carte ; `titre` : « Du 21 au 27 déc. » */
export async function dessinerSemaineCarte(toile, d, { titre }) {
  const { c, texte, ajuste, cadre } = await preparerCarte(toile, { titre: 'MA SEMAINE', sous: titre });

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
  const tuiles = [
    ['Parties', d.parties], d.fps && ['FPS moyen', d.fps], d.record && ['Meilleure partie', `${d.record} FPS`],
    d.longue && ['Plus longue', heures(d.longue)], d.jeux > 1 && ['Jeux joués', d.jeux], d.boostees && ['Boostées', d.boostees],
  ].filter(Boolean);
  tuiles.forEach(([nom, v], i) => {
    const x = 70 + (i % 3) * 320, y = 790 + Math.floor(i / 3) * 190, l = 300, h = 168;
    cadre(x, y, l, h);
    texte(nom, x + 24, y + 48, 26, '#a3a9b8', 500);
    ajuste(String(v), x + 24, y + 124, 58, l - 48);
  });
}
