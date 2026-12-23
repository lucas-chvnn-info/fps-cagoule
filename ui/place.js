// Ce qui remplit un disque (sans affichage) : noms clairs, conseils, et rangement des dossiers en blocs.

const NOMS = {
  'program files': ['Programmes'], 'program files (x86)': ['Programmes 32 bits'], programdata: ['Données des programmes'], users: ['Utilisateurs'],
  windows: ['Windows', 'Le système : ne supprime rien ici à la main.'], 'windows.old': ['Ancien Windows', 'Reste d\'une grosse mise à jour. Le nettoyage de l\'app peut l\'enlever.'],
  'pagefile.sys': ['Mémoire virtuelle', 'Windows s\'en sert quand la RAM est pleine : laisse-la.'], 'swapfile.sys': ['Mémoire virtuelle', 'Windows s\'en sert : laisse-la.'],
  'hiberfil.sys': ['Veille prolongée', 'L\'optimisation « Désactiver la veille prolongée » récupère cette place.'],
  '$recycle.bin': ['Corbeille', 'Le nettoyage de l\'app peut la vider.'], 'system volume information': ['Points de restauration', 'Gérés par Windows.'],
  downloads: ['Téléchargements', 'Souvent plein de vieux installateurs.'], documents: ['Documents'], desktop: ['Bureau'], videos: ['Vidéos'], pictures: ['Images'], music: ['Musique'], appdata: ['Données des applis', 'Réglages et caches de tes programmes : ne supprime rien au hasard.'],
  winsxs: ['Composants de Windows', 'Gérés par Windows : laisse-les.'],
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

// Rien à trier là-dedans : le système, les programmes et les jeux installés
const A_PART = /^(windows(\.old)?|program files( \(x86\))?|programdata|\$.*|system volume information|recovery|appdata|node_modules|steam|steamapps|steamlibrary|epic games|riot games|ubisoft( game launcher)?|xboxgames|windowsapps|battle\.net|gog galaxy|gog games|ea games)$/i;
const GENRES = [
  [/\.(mp4|mkv|mov|avi|webm|m4v|ts|flv|wmv)$/i, 'Vidéo', 'Déjà partagée ou montée ? Tu peux la supprimer.'],
  [/\.(zip|rar|7z|tar|gz|bz2|xz)$/i, 'Archive', 'Déjà extraite ? Elle ne sert plus.'],
  [/\.(exe|msi|msix|appx)$/i, 'Installateur', 'Le programme est installé ? Ce fichier ne sert plus.'],
  [/\.(iso|img|vhdx?|vmdk|vdi|ova|qcow2)$/i, 'Image disque', 'Garde-la seulement si tu t\'en sers encore.'],
  [/\.(wav|flac|aiff?|psd|psb|tiff?|blend|prproj|aep)$/i, 'Création', 'Un projet terminé peut aller sur un autre disque.'],
];
/** Gros fichiers personnels d'un disque, du plus lourd au plus léger : [{ titre, genre, ou, conseil, chemin, octets }] */
export function grosFichiers(racine, mini = 100e6, max = 30) {
  const l = [], EXE = /\.exe$/i;
  const voir = (n, suite, perso) => {
    for (const x of n.dedans || []) {
      if (!x.fichier) {
        const chezToi = perso || /^(downloads|desktop|documents|videos)$/i.test(x.nom);
        // Un dossier avec son .exe est un programme ou un jeu, sauf dans les téléchargements et le bureau
        if (!A_PART.test(x.nom) && (chezToi || !x.dedans?.some((y) => y.fichier && EXE.test(y.nom)))) voir(x, [...suite, x], chezToi);
        continue;
      }
      const g = x.octets >= mini && GENRES.find(([r]) => r.test(x.nom));
      if (g) l.push({ titre: x.nom, genre: g[1], ou: suite.length > 1 ? decrire(suite.at(-1).nom).titre : 'À la racine', conseil: g[2], chemin: chemin([...suite, x]), octets: x.octets, noeud: x, entrer: false });
    }
  };
  voir(racine, [racine], false);
  return l.sort((a, b) => b.octets - a.octets).slice(0, max);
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
