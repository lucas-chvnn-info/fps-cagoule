// « J'ai un problème » : à partir d'un symptôme, les causes trouvées dans les mesures du PC et des parties,
// de la plus sûre à la moins sûre, avec un bouton pour chacune. Rien n'est inventé : sans mesure, on propose de mesurer.

import { astucesPour } from './astuces.js';
import { ramPleine } from './bilan.js';
import { fautif, nomReseau } from './debits.js';
import { duree, juger } from './coupures.js';
import { conseilFatigue, fatigueHabituelle } from './fatigue.js';
import { jugerLatence } from './latence.js';
import { conseilLimite } from './limitefps.js';
import { jugerPlantages } from './plantages.js';

export const SYMPTOMES = [
  { id: 'fps', titre: 'Mes FPS sont trop bas', icone: 'M3 17l5.5-5.5 4 3.5L20 7M15 7h5v5' },
  { id: 'saccades', titre: 'Ça saccade', icone: 'M3 12h4l2.5-7 4 14 2.5-7h5' },
  { id: 'lag', titre: 'J\'ai du lag en ligne', icone: 'M2.5 9a14 14 0 0 1 19 0M6 12.7a9 9 0 0 1 12 0M9.3 16.3a4.2 4.2 0 0 1 5.4 0M12 19.6v.01' },
  { id: 'souris', titre: 'Ma visée est bizarre', icone: 'M12 3a6 6 0 0 0-6 6v6a6 6 0 0 0 12 0V9a6 6 0 0 0-6-6zM12 7v4' },
  { id: 'chaleur', titre: 'Mon PC chauffe', icone: 'M12 3a2 2 0 0 0-2 2v9.5a4 4 0 1 0 4 0V5a2 2 0 0 0-2-2zM12 9v8' },
  { id: 'lent', titre: 'Windows est lent', icone: 'M12 3a9 9 0 1 0 9 9M12 7v5l3 2M16 3.5l4.5 1.3-1.3 4.4' },
  { id: 'son', titre: 'Un souci de son', icone: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7' },
  { id: 'plante', titre: 'Ça plante', icone: 'M12 4l9 15.500H3zM12 10v4.500M12 17v.01' },
];

/** Problèmes de l'analyse (evaluer.js) qui expliquent chaque symptôme */
const PROBLEMES = {
  plante: ['bios-intel'],
  fps: ['ecran-carte-mere', 'carte-emplacement', 'batterie', 'economiseur', 'msconfig', 'ram-canal', 'temp-gpu', 'ram-pleine', 'ram-xmp', 'resizable-bar', 'pilote-gpu', 'optimisations', 'jeux', 'mode-jeu', 'game-dvr'],
  saccades: ['carte-emplacement', 'ram-pleine', 'ram-quantite', 'disque-hdd', 'jeux-lents', 'disque-plein', 'disque-sante', 'disque-use', 'game-dvr', 'ram-canal', 'pilote-gpu'],
  lag: [],
  souris: ['ecran-carte-mere', 'souris', 'ecran-hz'],
  chaleur: ['temp-gpu', 'poussiere'],
  lent: ['usb-lent', 'msconfig', 'disque-sante', 'disque-use', 'disque-hdd', 'disque-plein', 'ram-pleine', 'ram-quantite', 'redemarrer', 'redemarrage', 'demarrage', 'nettoyage-espace', 'applis'],
};
/** Optimisations qui aident vraiment pour chaque symptôme */
const REGLAGES = {
  lag: ['reseau-eco', 'limitation-reseau', 'partage-maj', 'reseau-interruptions'],
  souris: ['usb-veille', 'nvidia-faible-latence', 'nvidia-vsync', 'amd-antilag', 'amd-vsync', 'amd-enhancedsync'],
  lent: ['edge-arriere-plan', 'widgets', 'applis-arriere-plan', 'telemetrie'],
};

const moitie = (l, f) => l.length > 0 && l.filter(f).length * 2 >= l.length;
const moy = (l) => (l.length ? l.reduce((t, x) => t + x, 0) / l.length : 0);

/**
 * `pc` : { hz (fréquence de l'écran), essais: { micro, casque } (derniers résultats de la page Tests), sessions (de la plus ancienne à la plus récente), problemes, tweaks, reglages, baisse, nomProgramme, tempCpu, plantages: { evenements, jeux } }.
 * Renvoie { parties (nombre de parties regardées), causes: [{ sur, titre, texte, action }] }.
 * action : { genre: 'probleme', correctif } | { genre: 'tweaks', ids } | { genre: 'fond', nom } | { genre: 'reglage', id } | { genre: 'page', page, cible } | null
 */
export function depanner(symptome, { sessions = [], problemes = [], tweaks = [], reglages = {}, baisse = null, nomProgramme = (n) => n, tempCpu = null, plantages = null, essais = {}, hz = 0, astuces = [] } = {}) {
  const l = sessions.filter((s) => s.duree_s >= 300 && s.courbe?.length).slice(-5), causes = [];
  const ajoute = (sur, titre, texte, action = null) => causes.push({ sur, titre, texte, action });
  const mesurer = (champ, id, quoi) => !reglages[champ] && ajoute(false, 'Pas encore de mesure', quoi, { genre: 'reglage', id });
  const limite = (g) => moitie(l.filter((s) => s.limite), (s) => s.limite.genre === g);

  // Programme de fond le plus gourmand en moyenne sur les parties mesurées, s'il n'est pas déjà ralenti ou fermé
  const mesurees = l.filter((s) => s.fond), deja = [...(reglages.priorite_basse ? reglages.priorite_basse_applis || [] : []), ...(reglages.fermer_applis || [])].map((x) => x.toLowerCase());
  const gros = [...new Set(mesurees.flatMap((s) => s.fond.filter((f) => !f.fixe).map((f) => f.nom)))]
    .filter((n) => !deja.includes(n.toLowerCase()))
    .map((nom) => ({ nom, cpu: moy(mesurees.map((s) => s.fond.find((f) => f.nom === nom)?.cpu || 0)) }))
    .sort((a, b) => b.cpu - a.cpu)[0];
  const fond = (seuil) => gros?.cpu >= seuil && ajoute(true, `${nomProgramme(gros.nom)} tourne pendant tes parties`, `Il prend ${gros.cpu.toFixed(1).replace('.', ',')} % de ton processeur en moyenne.`, { genre: 'fond', nom: gros.nom });
  const vram = () => moitie(l.filter((s) => s.limite?.vram != null), (s) => s.limite.vram >= 97) && ajoute(true, 'Mémoire vidéo pleine', 'Baisse la qualité des textures dans le jeu.');
  const ram = () => moitie(l.filter((s) => s.limite?.ram != null), (s) => ramPleine(s.limite)) && ajoute(true, 'Ta mémoire vive est pleine pendant tes parties', 'Windows se rabat sur le disque, et ça saccade. Regarde qui la prend, et ferme-le avant de jouer.', { genre: 'page', page: 'analyse', cible: '#carte-memoire' });
  const chaleur = () => limite('chaleur') && ajoute(true, 'Ta carte graphique ralentit à cause de la chaleur', 'Enlève la poussière du boîtier et vérifie que ses ventilateurs tournent.');

  // Une limite de FPS bien choisie, pour le dernier jeu joué : sa carte est sur la page où mène le bouton
  const limiter = (genres, titre) => {
    const jeu = sessions.at(-1)?.jeu, c = jeu && conseilLimite(sessions, jeu, hz);
    if (c && genres.includes(c.genre)) ajoute(false, titre(c.fps, jeu), c.texte, { genre: 'page', page: 'fps', cible: '#limite-conseil' });
  };

  // Un réglage de Windows cassé passe avant tout le reste
  for (const t of astucesPour(symptome, astuces)) ajoute(true, t.titre, t.description, { genre: 'probleme', correctif: 'astuces' });

  if (symptome === 'fps') {
    if (baisse) ajoute(true, `Tes FPS ont baissé sur ${baisse.jeu}`, `${baisse.apres} FPS au lieu de ${baisse.avant}. La carte de l'accueil dit ce qui a changé.`, { genre: 'page', page: 'accueil', cible: '#carte-baisse' });
    chaleur();
    const use = fatigueHabituelle(sessions);
    if (use) ajoute(true, `${use.jeu} ralentit au fil de la partie`, `−${use.pct} % après ${use.minute} minutes environ. ${conseilFatigue(use)}`, use.chaleur ? { genre: 'page', page: 'analyse' } : { genre: 'page', page: 'fps' });
    if (limite('plafond')) ajoute(true, 'Une limite de FPS te bloque', 'Ton PC peut faire plus : regarde la limite et la synchronisation verticale dans le jeu.', { genre: 'page', page: 'jeux' });
    vram();
    ram();
    fond(3);
    if (limite('gpu')) ajoute(true, 'Ta carte graphique est à fond', 'Baisse les ombres, les reflets ou l\'échelle de rendu : ça se verra tout de suite.', { genre: 'page', page: 'jeux' });
    else if (limite('cpu')) ajoute(true, 'Ton processeur limite tes FPS', 'Baisser les graphismes n\'y changera presque rien. Ferme ce que tu peux pendant tes parties.', { genre: 'page', page: 'analyse', cible: '#carte-achat' });
    if (reglages.boost_auto === false) ajoute(true, 'Le Boost auto est éteint', 'Il prépare le PC à chaque lancement de jeu, et remet tout après.', { genre: 'reglage', id: 'boost-auto' });
  } else if (symptome === 'saccades') {
    vram();
    ram();
    const s = l.filter((x) => x.saccades), rythme = s.findLast((x) => x.saccades.rythme);
    if (rythme) ajoute(true, 'Les saccades reviennent à intervalle régulier', `Toutes les ${Math.round(rythme.saccades.rythme)} s environ : c'est souvent un programme de fond.`, { genre: 'page', page: 'fps' });
    fond(2);
    chaleur();
    limiter(['chaleur', 'carte', 'regulier'], (n, jeu) => `Limite ${jeu} à ${n} FPS`);
    const pilotes = essais.saccades, voir = { genre: 'page', page: 'tests', cible: '#carte-coupures' }, jouee = l.findLast((x) => x.pilotes), v = jouee && juger(jouee.pilotes, hz);
    if (v && v.etat !== 'ok') ajoute(true, v.titre, `Relevé pendant ta partie : jusqu'à ${duree(v.pire.max_us)} d'un coup. ${v.conseil}`, v.page ? { genre: 'page', page: v.page } : voir);
    else if (pilotes?.alerte) ajoute(true, 'Un pilote bloque ton processeur', `Jusqu'à ${pilotes.texte} d'un coup au dernier test. La carte dit lequel, et quoi faire.`, voir);
    else if (!pilotes && !v) ajoute(false, 'Un pilote peut faire saccader ton PC', 'Lance la mesure et retourne jouer : elle montre lequel.', voir);
    if (reglages.priorite_basse === false) ajoute(false, 'Les programmes de fond ne sont pas ralentis', 'Ils passent en même temps que le jeu au lieu d\'après.', { genre: 'reglage', id: 'priorite-basse' });
  } else if (symptome === 'lag') {
    const c = l.filter((s) => s.connexion), g = (x) => c.filter((s) => s.connexion.genre === x).length;
    const coupable = c.map((s) => fautif(s.connexion)).findLast(Boolean);
    if (coupable) ajoute(true, `${nomReseau(coupable.nom)} ${coupable.envoie ? 'envoyait des fichiers' : 'téléchargeait'} pendant ta partie`, 'Le lag tombait en même temps. Mets-le en pause avant de jouer.', { genre: 'page', page: 'tests', cible: '#carte-qui' });
    if (g('maison') && g('maison') >= g('internet')) ajoute(true, 'Le lag vient d\'entre ton PC et ta box', 'C\'est souvent le Wi-Fi : essaie un câble, ou rapproche-toi de la box.');
    else if (g('internet')) ajoute(true, 'Le lag vient d\'Internet, pas de chez toi', 'Quelqu\'un téléchargeait peut-être. Sinon, c\'est ton opérateur.');
    else if (c.length) ajoute(true, 'Ta connexion était stable pendant tes parties', 'Le lag venait sans doute du serveur du jeu.');
    mesurer('veille_connexion', 'veille-connexion', 'Active-la : après ta prochaine partie, l\'app te dira d\'où vient le lag.');
    ajoute(false, 'Quelqu\'un télécharge pendant que tu joues ?', 'Ce test montre si ton ping explose dans ce cas.', { genre: 'page', page: 'tests', cible: '#carte-charge' });
  } else if (symptome === 'souris') {
    const lent = l.findLast((s) => s.latence), r = jugerLatence(lent);
    if (r?.bureau) ajoute(true, `${lent.jeu} passe par le bureau de Windows`, 'Ses images arrivent plus tard à l\'écran : choisis « Plein écran » dans les options du jeu.');
    else if (r?.classe) ajoute(true, `${lent.jeu} met ${r.ms} ms à réagir`, r.texte, { genre: 'page', page: 'fps' });
    if (r?.classe) limiter(['chaleur', 'carte'], (n, jeu) => `Limite ${jeu} à ${n} FPS`);
    ajoute(false, 'Teste ta souris', 'L\'app mesure sa vraie fréquence en quelques secondes.', { genre: 'page', page: 'tests', cible: '#zone-souris' });
    ajoute(false, 'Tu as changé de jeu ?', 'Retrouve exactement la même sensibilité.', { genre: 'page', page: 'tests', cible: '#carte-sensibilite' });
  } else if (symptome === 'chaleur') {
    const t = l.filter((s) => s.temp_gpu), max = Math.max(0, ...t.map((s) => s.temp_gpu));
    chaleur();
    if (!limite('chaleur') && max >= 83) ajoute(true, `Carte graphique jusqu'à ${max} °C`, 'C\'est chaud. Enlève la poussière du boîtier et vérifie ses ventilateurs.');
    else if (t.length && max < 83) ajoute(true, 'Ta carte graphique va bien', `${max} °C au plus dans tes dernières parties : c'est normal.`);
    if (max >= 78) limiter(['ecran', 'chaleur', 'carte', 'regulier'], (n, jeu) => `Limite ${jeu} à ${n} FPS pour moins chauffer`);
    const joue = Math.max(0, ...l.map((s) => s.temp_cpu || 0)), pire = Math.max(joue, tempCpu || 0);
    if (pire >= 90) ajoute(true, `Processeur à ${Math.round(pire)} °C${joue === pire ? ' en jeu' : ''}`, 'Trop chaud : vérifie son ventilateur ou ta pompe, et la pâte thermique.');
    else if (joue) ajoute(true, 'Ton processeur va bien', `${joue} °C au plus dans tes dernières parties : c'est normal.`);
    else if (!tempCpu) ajoute(false, 'On ne voit pas la température de ton processeur', 'Active-la une fois, et l\'app la suivra pendant tes parties.', { genre: 'reglage', id: 'capteurs' });
    if (reglages.boost_max) ajoute(true, 'Le Boost max fait chauffer un peu plus', 'Le Boost normal donne presque les mêmes FPS.', { genre: 'reglage', id: 'boost-max', eteindre: true });
    ajoute(false, 'Surveille les températures en direct', 'Clique sur chaque pièce de ton PC.', { genre: 'page', page: 'analyse' });
  }

  if (symptome === 'son') {
    const page = (cible) => ({ genre: 'page', page: 'tests', cible }), { micro, casque } = essais;
    if (micro?.alerte) ajoute(true, 'Ton micro est à régler', 'Ton dernier test a trouvé un défaut : refais-le pour savoir quoi changer.', page('#micro-carte'));
    else ajoute(false, micro ? 'Ton micro allait bien au dernier test' : 'On t\'entend mal ?', micro ? 'Le souci vient sans doute de l\'application : regarde le micro choisi dans Discord ou dans le jeu.' : 'Cinq secondes de voix, et l\'app te dit ce qui cloche.', page('#micro-carte'));
    if (casque?.alerte) ajoute(true, 'Ton casque se trompe de côté', 'Ton dernier test a trouvé une erreur : retourne-le ou vérifie son branchement.', page('#ecoute-carte'));
    else ajoute(false, casque ? 'Ton casque allait bien au dernier test' : 'Tu ne sais pas d\'où viennent les pas ?', casque ? 'Dans le jeu, choisis le son « casque » ou « stéréo », pas « home cinéma ».' : 'Le test vérifie la gauche, la droite et l\'arrière.', page('#ecoute-carte'));
  }
  if (symptome === 'plante' && plantages) causes.push(...jugerPlantages(plantages.evenements, { jeux: plantages.jeux, nomProgramme }));

  if (['plante', 'lent'].includes(symptome)) ajoute(false, 'Vérifie les fichiers de Windows', 'Des fichiers abîmés font planter ou ralentir sans raison. L\'app les cherche et les répare.', { genre: 'page', page: 'nettoyage', cible: '#reparer' });

  for (const id of PROBLEMES[symptome] || []) {
    const p = problemes.find((x) => x.id === id);
    if (p) ajoute(p.gravite !== 'info', p.titre, p.detail, p.correctif ? { genre: 'probleme', correctif: p.correctif } : null);
  }
  const ids = (REGLAGES[symptome] || []).filter((id) => tweaks.some((t) => t.id === id && t.disponible && !t.actif && !t.attente));
  if (ids.length) ajoute(false, `${ids.length} réglage${ids.length > 1 ? 's' : ''} à activer`, ids.map((id) => tweaks.find((t) => t.id === id).titre).join(', ') + '.', { genre: 'tweaks', ids });
  if (['fps', 'saccades'].includes(symptome) && !l.length) {
    if (reglages.mesure_fps === false) mesurer('mesure_fps', 'mesure-fps', 'Active la mesure des FPS et joue une partie : l\'app te dira ce qui bloque.');
    else ajoute(false, 'Joue une partie d\'abord', 'Après 5 minutes de jeu, l\'app saura dire ce qui bloque.');
  }
  // Les causes sûres d'abord, dans l'ordre où elles ont été trouvées
  return { parties: l.length, causes: [...causes.filter((c) => c.sur), ...causes.filter((c) => !c.sur)] };
}
