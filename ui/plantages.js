// « Ça plante » : ce que disent les journaux de Windows, du plus grave au moins grave (sans affichage).

const JOUR = 86400;

/** Codes d'écran bleu → [ce qui est en cause, quoi faire, page qui aide] */
const PILOTE_GPU = ['Le pilote de la carte graphique est en cause', 'Installe le dernier pilote. Si tu overclockes, baisse d\'un cran.', 'pilotes'];
const MATERIEL = ['Le matériel a signalé une erreur', 'Souvent un overclocking ou un undervolt trop poussé, parfois la chaleur. Remets les valeurs d\'origine.', 'oc'];
const MEMOIRE = ['La mémoire (RAM) est la première suspecte', 'Teste-la : tape « Diagnostic de mémoire Windows » dans le menu Démarrer. Si XMP ou EXPO est activé, essaie sans.', null];
const PILOTE = ['Un pilote est en cause', 'Mets tes pilotes à jour, surtout ceux ajoutés récemment.', 'pilotes'];
const DISQUE = ['Windows n\'arrivait plus à lire son disque', 'Vérifie l\'état du disque, et copie tes fichiers importants ailleurs.', 'nettoyage'];
const CODES = {
  0x116: PILOTE_GPU, 0x117: PILOTE_GPU, 0x119: PILOTE_GPU, 0x113: PILOTE_GPU, 0x10e: PILOTE_GPU, 0xea: PILOTE_GPU,
  0x124: MATERIEL, 0x9c: MATERIEL, 0x101: MATERIEL, 0x12b: MEMOIRE,
  0x1a: MEMOIRE, 0x4e: MEMOIRE, 0x50: MEMOIRE, 0x109: MEMOIRE, 0x19: MEMOIRE, 0xc2: MEMOIRE,
  0xa: PILOTE, 0x3b: PILOTE, 0x7e: PILOTE, 0x1e: PILOTE, 0xd1: PILOTE, 0x9f: PILOTE, 0x133: PILOTE, 0x139: PILOTE, 0xc4: PILOTE,
  0x7a: DISQUE, 0x77: DISQUE, 0xf4: DISQUE, 0x24: DISQUE, 0x7b: DISQUE,
};

/** Fichier en cause → explication ; le premier qui correspond gagne */
const MODULES = [
  [/^(nvwgf2um|nvoglv|nvlddmkm|nvgpucomp|nvcuda|amdxx|atidxx|aticfx|amdvlk|igd|igc|d3d1[12]|d3d9|dxgi|vulkan-1)/i, 'L\'erreur vient de l\'affichage : installe le dernier pilote graphique.', 'pilotes'],
  [/^(discordhook|gameoverlayrenderer|rtsshooks|overlay|obs-|graphics-hook|medal|nvspcap|nvcamera|amdihk|eosovh)/i, 'Un affichage par-dessus le jeu est en cause : coupe-le (Discord, Steam, RivaTuner…) et réessaie.', null],
  [/^(msvcp|msvcr|vcruntime|ucrtbase|concrt)/i, 'Un composant Microsoft Visual C++ est en cause : réinstalle-le, ou répare le jeu.', null],
  [/^(easyanticheat|beclient|battleye|vgk|vgc|ricochet|faceit)/i, 'L\'anti-triche est en cause : répare le jeu, et ferme les logiciels de réglage du PC.', null],
];

/** Quoi faire, d'après le fichier où l'erreur s'est produite : { texte, page } */
export function expliquerModule(module = '', jeu = true) {
  const connu = MODULES.find(([m]) => m.test(module));
  return { texte: connu ? connu[1] : jeu ? 'Fais vérifier ses fichiers par Steam, Epic ou son lanceur.' : 'Mets-le à jour, ou réinstalle-le.', page: connu?.[2] };
}

const fois = (n) => (n > 1 ? `${n} fois` : 'une fois');
function quand(date, maintenant) {
  const j = Math.floor(new Date(maintenant * 1000).setHours(0, 0, 0, 0) / 1000 / JOUR - new Date(date * 1000).setHours(0, 0, 0, 0) / 1000 / JOUR + 0.5);
  return j <= 0 ? 'aujourd\'hui' : j === 1 ? 'hier' : `il y a ${j} jours`;
}
/** Valeur la plus fréquente ; à égalité, la plus récente */
function dominant(l) {
  const n = new Map();
  for (const x of l) n.set(x, (n.get(x) || 0) + 1);
  return [...n].reduce((a, b) => (b[1] >= a[1] ? b : a), [undefined, 0])[0];
}

/**
 * `evenements` : du plus ancien au plus récent. `jeux` : [{ nom, exes }].
 * Renvoie [{ sur, titre, texte, action }], prêt pour « J'ai un problème ».
 */
export function jugerPlantages(evenements, { jeux = [], nomProgramme = (n) => n, maintenant = Date.now() / 1000 } = {}) {
  const causes = [], de = (g) => evenements.filter((e) => e.genre === g);
  const ajoute = (sur, titre, texte, page) => causes.push({ sur, titre, texte, action: page ? { genre: 'page', page } : null });
  const dernier = (l) => (l.length > 1 ? `Le dernier : ${quand(l.at(-1).date, maintenant)}. ` : `C'était ${quand(l[0].date, maintenant)}. `);

  const disque = de('disque');
  if (disque.length) ajoute(true, 'Un disque a des zones abîmées', 'Copie vite tes fichiers importants ailleurs : il peut lâcher.', 'nettoyage');

  const bleus = de('bleu');
  if (bleus.length) {
    const code = dominant(bleus.map((e) => parseInt(e.code, 16) & 0xffff)), [quoi, faire, page] = CODES[code] || [`Code 0x${(code || 0).toString(16).toUpperCase()}`, 'Mets Windows et tes pilotes à jour.', 'pilotes'];
    ajoute(true, bleus.length > 1 ? `${bleus.length} écrans bleus en 30 jours` : 'Un écran bleu', `${dernier(bleus)}${quoi}. ${faire}`, page);
  }

  const materiel = de('materiel');
  if (materiel.length) ajoute(true, 'Ton matériel signale des erreurs', `${materiel.length > 1 ? `Vu ${fois(materiel.length)} en 30 jours. ` : dernier(materiel)}Si tu as touché à l'overclocking, à l'undervolt ou à XMP, reviens en arrière.`, 'oc');

  const pilote = de('pilote');
  if (pilote.length) ajoute(true, `Le pilote graphique a planté ${fois(pilote.length)}`, `${dernier(pilote)}Installe le dernier pilote. Si ta carte est overclockée, baisse d'un cran.`, 'pilotes');

  const coupures = de('coupure'), forces = de('force');
  if (coupures.length) ajoute(true, `Ton PC s'est éteint d'un coup ${fois(coupures.length)}`, `${dernier(coupures)}${coupures.length > 1 ? 'En plein jeu, c\'est souvent l\'alimentation ou la chaleur. Sinon, une coupure de courant.' : 'Une coupure de courant, ou l\'alimentation si ça recommence en jeu.'}`, null);
  if (forces.length > 1) ajoute(true, `Tu as dû forcer l'arrêt ${fois(forces.length)}`, `${dernier(forces)}Un PC qui se fige, c'est souvent la mémoire, un pilote ou l'overclocking.`, null);

  // Programmes : les jeux dès la première fois, le reste seulement si ça se répète
  const parExe = new Map();
  for (const e of evenements) if ((e.genre === 'programme' || e.genre === 'fige') && e.nom) { const k = e.nom.toLowerCase(); parExe.set(k, [...(parExe.get(k) || []), e]); }
  const programmes = [...parExe].map(([exe, l]) => ({ l, jeu: jeux.find((j) => j.exes.some((x) => x.toLowerCase() === exe))?.nom, nom: nomProgramme(l[0].nom) }))
    .filter((p) => p.jeu || p.l.length >= 3)
    .sort((a, b) => !!b.jeu - !!a.jeu || b.l.length - a.l.length);
  for (const { l, jeu, nom } of programmes.slice(0, 4)) {
    const fautes = l.filter((e) => e.genre === 'programme'), module = dominant(fautes.map((e) => e.module.toLowerCase())) || '';
    const { texte, page } = expliquerModule(module, !!jeu);
    ajoute(!!jeu, `${jeu || nom} ${fautes.length ? 's\'est fermé tout seul' : 's\'est figé'} ${fois(l.length)}`, dernier(l) + texte, page);
  }
  return causes;
}
