// Ce qui remplit un disque (sans affichage) : noms clairs, conseils, et rangement des dossiers en blocs.

const NOMS = {
  'program files': ['Programmes'], 'program files (x86)': ['Programmes 32 bits'], programdata: ['Données des programmes'], users: ['Utilisateurs'],
  windows: ['Windows', 'Le système : ne supprime rien ici à la main.'], 'windows.old': ['Ancien Windows', 'Reste d\'une grosse mise à jour. Le nettoyage de l\'app peut l\'enlever.'],
  'pagefile.sys': ['Mémoire virtuelle', 'Windows s\'en sert quand la RAM est pleine : laisse-la.'], 'swapfile.sys': ['Mémoire virtuelle', 'Windows s\'en sert : laisse-la.'],
  'hiberfil.sys': ['Veille prolongée', 'L\'optimisation « Désactiver la veille prolongée » récupère cette place.'],
  '$recycle.bin': ['Corbeille', 'Le nettoyage de l\'app peut la vider.'], 'system volume information': ['Points de restauration', 'Gérés par Windows.'],
  downloads: ['Téléchargements', 'Souvent plein de vieux installateurs.'], documents: ['Documents'], desktop: ['Bureau'], videos: ['Vidéos'], pictures: ['Images'], music: ['Musique'], appdata: ['Données des applis', 'Réglages et caches de tes programmes : ne supprime rien au hasard.'],
  winsxs: ['Composants de Windows', 'Compté en trop : beaucoup de fichiers sont partagés avec le reste de Windows.'],
};
/** { titre, conseil } d'un élément */
export function decrire(nom) {
  const [titre, conseil] = NOMS[nom.toLowerCase()] || [nom];
  return { titre, conseil: conseil || '' };
}

/** Chemin Windows d'une suite de noeuds, le disque en premier */
export const chemin = (suite) => suite.map((n) => n.nom.replace(/\\+$/, '')).join('\\') + (suite.length === 1 ? '\\' : '');

const MAX = 18;
/** Ce qu'on montre d'un dossier : les plus gros éléments, puis « Le reste » (petits éléments, sans détail) */
export function contenu(noeud) {
  const gros = (noeud.dedans || []).slice(0, MAX), reste = noeud.octets - gros.reduce((t, n) => t + n.octets, 0);
  const l = gros.map((n) => ({ ...decrire(n.nom), noeud: n, octets: n.octets, entrer: !n.fichier && !!n.dedans?.length }));
  if (reste > noeud.octets * 0.005 || !l.length) l.push({ titre: l.length ? 'Le reste' : 'Petits fichiers', conseil: 'Beaucoup de petits éléments.', noeud: null, octets: Math.max(0, reste), entrer: false });
  return l;
}

/**
 * Rectangles proches du carré, d'aire proportionnelle à `octets` (« squarified treemap »), dans une zone centrée en 0.
 * Renvoie [{ x, y, l, p }] dans le même ordre ; `x` et `y` au centre du bloc.
 */
export function paver(elements, large, profond) {
  const total = elements.reduce((t, e) => t + e.octets, 0) || 1;
  // Un minimum visible, même pour le plus petit
  const aires = elements.map((e) => Math.max(e.octets / total, 0.006)), somme = aires.reduce((a, b) => a + b, 0);
  const ordre = aires.map((a, i) => ({ i, a: (a / somme) * large * profond })).sort((a, b) => b.a - a.a), sortie = [];
  let zone = { x: -large / 2, y: -profond / 2, l: large, p: profond }, rang = [];
  const pire = (r, cote) => { const s = r.reduce((t, x) => t + x.a, 0), h = s / cote; return Math.max(...r.map((x) => Math.max(h / (x.a / h), x.a / h / h))); };
  const poser = () => {
    const s = rang.reduce((t, x) => t + x.a, 0), debout = zone.l >= zone.p, cote = debout ? zone.p : zone.l, e = s / cote;
    let o = 0;
    for (const x of rang) {
      const c = x.a / e;
      sortie[x.i] = debout ? { x: zone.x + e / 2, y: zone.y + o + c / 2, l: e, p: c } : { x: zone.x + o + c / 2, y: zone.y + e / 2, l: c, p: e };
      o += c;
    }
    zone = debout ? { ...zone, x: zone.x + e, l: zone.l - e } : { ...zone, y: zone.y + e, p: zone.p - e };
    rang = [];
  };
  for (const x of ordre) {
    const cote = Math.min(zone.l, zone.p);
    if (rang.length && pire([...rang, x], cote) > pire(rang, cote)) poser();
    rang.push(x);
  }
  if (rang.length) poser();
  return sortie;
}
