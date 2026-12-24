// De la souris à l'écran : le temps passé à chaque étape, et ce qui en ferait gagner le plus.

const ETAPES = {
  souris: ['Souris', "La souris n'envoie sa position que par à-coups : on attend en moyenne la moitié de l'intervalle."],
  jeu: ['Jeu', 'Le jeu ne lit ta souris qu\'au début de chaque image : ton clic attend la suivante.'],
  processeur: ['Processeur', 'Préparer l\'image.'],
  carte: ['Carte graphique', 'Dessiner l\'image.'],
  calcul: ['Calcul', 'Préparer et dessiner l\'image.'],
  attente: ['Attente', 'Une image prête attend son tour avant d\'être affichée.'],
  ecran: ['Écran', "L'écran affiche ligne par ligne : le milieu arrive une demi-image plus tard."],
};
const r1 = (v) => Math.round(v * 10) / 10, texte = (v) => (v >= 9.95 ? String(Math.round(v)) : String(r1(v)).replace('.', ','));

/**
 * `s` : une partie avec son relevé, `souris` et `ecran` en Hz (0 : inconnu). null sans relevé.
 * { total, etapes: [{ id, nom, aide, ms }], conseil: { titre, texte, action } | null }
 */
export function chemin(s, { souris = 0, ecran = 0 } = {}) {
  const l = s?.latence;
  if (!l?.image) return null;
  const image = 1000 / Math.max(1, s.moyenne || 60), etapes = [], ajoute = (id, ms) => ms >= 0.05 && etapes.push({ id, nom: ETAPES[id][0], aide: ETAPES[id][1], ms: r1(ms) });
  if (souris) ajoute('souris', 500 / souris);
  if (l.clic > l.image) ajoute('jeu', l.clic - l.image);
  let travail = Math.min(l.image, image);
  if (l.cpu && l.gpu) {
    // Les deux se chevauchent en partie : jamais plus que le temps relevé
    const k = Math.min(1, l.image / (l.cpu + l.gpu));
    ajoute('processeur', l.cpu * k); ajoute('carte', l.gpu * k);
    travail = (l.cpu + l.gpu) * k;
  } else ajoute('calcul', travail);
  ajoute('attente', l.image - travail);
  if (ecran) ajoute('ecran', 500 / ecran);
  const ms = (id) => etapes.find((e) => e.id === id)?.ms || 0, idees = [];
  const idee = (gain, titre, t, action = null) => gain >= 1 && idees.push({ gain, titre: `${titre} : environ ${texte(gain)} ms de moins`, texte: t, action });
  if (l.chemin === 'bureau') idee(Math.max(1, ms('attente') * 0.6), 'Passe en plein écran', 'Les images font un détour par le bureau de Windows. Choisis « Plein écran » dans les options du jeu.');
  else if (s.limite?.genre === 'gpu') idee(ms('attente') * 0.6, 'Active NVIDIA Reflex', 'Des images attendent devant ta carte graphique. Sans Reflex dans le jeu, limite tes FPS un peu sous leur moyenne.');
  else idee(ms('attente') - image, 'Coupe la synchronisation verticale', "Une image prête attend l'écran avant de s'afficher.");
  if (souris && souris < 900) idee(500 / souris - 0.5, 'Règle ta souris sur 1000 Hz', 'Dans le logiciel de ta souris, cherche « fréquence » ou « polling rate ».', 'souris');
  if (ecran && ecran < 100) idee(500 / ecran - 500 / 144, 'Un écran 144 Hz', 'Vérifie d\'abord que le tien est bien réglé au maximum.', 'ecrans');
  if (ecran && s.moyenne < ecran * 0.8) idee((travail + ms('jeu')) * (1 - s.moyenne / ecran), `Monte à ${Math.round(ecran)} FPS`, 'Baisse les graphismes les plus lourds : ombres, reflets, volumétrique.');
  return { total: r1(etapes.reduce((t, e) => t + e.ms, 0)), etapes, conseil: idees.sort((a, b) => b.gain - a.gain)[0] || null };
}

/** Largeur de chaque étape sur la scène (somme 1) : fidèle au temps, mais jamais trop étroite pour son nom */
export function largeurs(etapes, mini = 0.12) {
  const total = etapes.reduce((t, e) => t + e.ms, 0) || 1, petit = Math.min(mini, 1 / etapes.length);
  let brut = etapes.map((e) => e.ms / total), libre;
  for (let i = 0; i < etapes.length; i++) {
    const fixes = brut.filter((b) => b <= petit).length, reste = brut.filter((b) => b > petit).reduce((a, b) => a + b, 0);
    libre = 1 - fixes * petit;
    brut = brut.map((b) => (b <= petit ? petit : (b / reste) * libre));
  }
  return brut;
}
