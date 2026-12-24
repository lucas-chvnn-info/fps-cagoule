// Évaluation de l'analyse du PC : liste des problèmes et score sur 100.
// Pur JavaScript, exécuté dans l'interface uniquement quand elle est ouverte.

import { nomUsb } from './usb.js';

export const PLANS_PERF = [
  '8c5e7fd1-ce92-466d-be55-c3230bc7bdb8', // Performances élevées
  'e9a42b02-d5df-448d-aa00-03f14749eb61', // Performances optimales
];

const GO = 1024 ** 3;

// Liste des problèmes détectés : gravite 'haute' | 'moyenne' | 'info'.
// `correctif` renvoie à une optimisation que l'app peut appliquer elle-même.
/** Ce que les anti-triches demandent au PC : { statut, titre, texte, cle } ; rien si une ancienne version a lu le BIOS */
export function exigencesAntitriche(b) {
  if (!b || b.tpm === undefined) return [];
  const manque = [b.secureBoot !== true && 'Secure Boot', b.tpm !== 2 && 'le TPM 2.0'].filter(Boolean), legende = 'La division Légende de Rainbow Six Siege';
  if (manque.length) {
    return [{ statut: 'a-faire', cle: b.secureBoot !== true ? 'secure' : 'tpm', titre: 'Secure Boot et TPM 2.0', texte: `Il manque ${manque.join(' et ')}. Call of Duty en ligne, Battlefield 6, Valorant, FACEIT et la division Légende de Rainbow Six Siege refusent de se lancer sans. ${b.uefi === false ? 'Windows doit d\'abord démarrer en mode UEFI. ' : ''}Avant d'y toucher, note ta clé de récupération BitLocker si ton disque est chiffré.` }];
  }
  return [
    { statut: 'ok', titre: 'Secure Boot et TPM 2.0', texte: 'Actifs : ton PC remplit ce que demandent Call of Duty en ligne, Battlefield 6, Valorant et FACEIT.' },
    b.memoireIsolee
      ? { statut: 'ok', titre: 'Intégrité de la mémoire', texte: `Active. ${legende} l'exige. Elle peut coûter quelques FPS : si tu n'y joues pas, tu peux la couper dans la zone risquée.` }
      : { statut: 'info', titre: 'Intégrité de la mémoire', texte: `Coupée : c'est mieux pour les FPS. ${legende} l'exige pourtant. Pour y jouer : Sécurité Windows → Sécurité des appareils → Isolation du noyau.` },
  ];
}

/** Jeux sur un disque à plateaux alors qu'un SSD a de la place : { noms, ssd, libre }, ou null. `disques` : voir espace.rs */
export function jeuxLents(disques) {
  const ssd = (disques || []).filter((d) => d.rotatif === false && d.libre > 60 * 1024 ** 3).sort((a, b) => b.libre - a.libre)[0];
  const noms = (disques || []).filter((d) => d.rotatif === true).flatMap((d) => d.jeux.map((j) => j.nom));
  return ssd && noms.length ? { noms, ssd: ssd.lettre, libre: ssd.libre } : null;
}

/** Puce graphique du processeur, ou vraie carte. « Arc Graphics » tout court et les petites Vega sont des puces ; null si on ne sait pas */
export function genreCarte(nom = '') {
  const n = nom.replace(/\((R|TM)\)/gi, '').replace(/\s+/g, ' ');
  if (/vega (3|6|7|8|10|11)\b/i.test(n)) return 'puce';
  if (/geforce|quadro|\b[rg]tx\b|radeon (rx|r9|r7 \d{3}|pro)|\barc (pro )?[ab]\d/i.test(n)) return 'carte';
  return /intel.*graphics|radeon (\d{3}m|graphics)/i.test(n) ? 'puce' : null;
}

/** Tour dont tous les écrans passent par la puce du processeur alors qu'une vraie carte est là : { carte }, ou null */
export function ecranMalBranche(gpus, portable) {
  if (portable) return null;
  const l = (gpus || []).map((g) => ({ nom: g.nom, genre: genreCarte(g.nom), affiche: Number(g.largeur) > 0 })), carte = l.find((g) => g.genre === 'carte');
  return carte && !l.some((g) => g.affiche && g.genre !== 'puce') && l.some((g) => g.affiche) ? { carte: carte.nom } : null;
}

/** Écran réglé sous sa fréquence, le principal d'abord : { nom, hz, max, principal }, ou null. Sans la liste des écrans, la carte graphique renseigne moins bien */
export function ecranLent(ecrans, gpus) {
  const l = ecrans?.length
    ? ecrans.map((e) => ({ nom: ecrans.length > 1 ? e.nom : '', hz: e.hz, max: Math.max(0, ...(e.frequences || [])), principal: !!e.principal }))
    : (gpus || []).map((g) => ({ nom: '', hz: Number(g.hz) || 0, max: Number(g.hzMax) || 0, principal: true }));
  return l.sort((a, b) => b.principal - a.principal).find((e) => e.hz > 1 && e.max >= 100 && e.hz < e.max - 5) || null;
}

/** Resizable BAR éteint alors que la carte le prend en charge */
export const carteBar = (nom) => /RTX\s*[345]0\d\d|RX\s*[6-9]\d\d\d|Arc/i.test(nom || '');
export const barEteint = (b) => b?.barMo >= 200 && b.barMo <= 300 && carteBar(b.gpu);
/** Intel de 13e ou 14e génération sans le microcode qui évite de l'abîmer, d'après l'âge du BIOS */
export const microcodeManquant = (b) => /i[3579]-1[34]\d{3}/i.test(b?.cpu || '') && !!b.biosDate && b.biosDate < '2024-09-01';

/** Câble réseau à 10 ou 100 Mb/s : un fil abîmé, un vieux câble ou une vieille prise */
export const cableLent = (c) => !c.wifi && /^10{1,2}(\.0)? ?Mbps$/i.test(String(c.vitesse || '').trim());

// `extra` : ce que l'analyse complète a trouvé en plus du matériel (tout est facultatif)
//   poussiere et poussiereCpu ({ jeu, avant, apres, mois }), nettoyable (octets), recommandeesInactives (nombre), applis (nombre), jeux (noms), attente (nombre)
export function evaluer(info, { planPerso = null, maintenant = new Date(), extra = {} } = {}) {
  const pb = [];
  const ajoute = (id, gravite, titre, detail, correctif) => pb.push({ id, gravite, titre, detail, correctif });

  // Mémoire vive
  const barrettes = info.ram || [];
  const totalRam = barrettes.reduce((s, b) => s + (Number(b.capacite) || 0), 0);
  if (barrettes.length === 1) {
    ajoute('ram-canal', 'haute', 'Mémoire en simple canal',
      "Une seule barrette de RAM : la bande passante est divisée par deux, ce qui coûte souvent 10 à 25 % de FPS dans les jeux qui dépendent du processeur. Ajoute une deuxième barrette identique.");
  }
  // Mémoire presque pleine au moment de l'analyse : Windows passe par le disque, d'où des saccades
  const libreKo = Number(info.os?.ramLibreKo) || 0;
  const totaleKo = Number(info.os?.ramTotaleKo) || totalRam / 1024;
  if (libreKo && totaleKo) {
    const occupe = Math.round((1 - libreKo / totaleKo) * 100);
    if (occupe >= 85) {
      ajoute('ram-pleine', occupe >= 92 ? 'haute' : 'moyenne', `Mémoire utilisée à ${occupe} %`,
        'Quand la RAM est pleine, Windows déplace des données sur le disque et le jeu saccade. Regarde quels programmes la remplissent et ferme ceux dont tu n\'as pas besoin pendant tes parties.', 'memoire');
    }
  }
  if (totalRam && totalRam < 15 * GO) {
    ajoute('ram-quantite', 'moyenne', `Seulement ${Math.round(totalRam / GO)} Go de RAM`,
      'Les jeux récents en demandent 16 Go. En dessous, Windows utilise le disque et ça provoque des saccades.');
  }
  const ram0 = barrettes[0];
  if (ram0) {
    const reelle = Number(ram0.vitesseReelle) || 0;
    const nominale = Number(ram0.vitesse) || 0;
    const ddr5 = Number(ram0.type) === 34;
    const ddr4 = Number(ram0.type) === 26;
    const lente = (ddr4 && reelle > 0 && reelle <= 2666) || (ddr5 && reelle > 0 && reelle <= 4800);
    if ((nominale && reelle && reelle < nominale * 0.9) || lente) {
      ajoute('ram-xmp', 'moyenne', `RAM à ${reelle} MHz : XMP/EXPO probablement désactivé`,
        "Ta mémoire tourne sans doute en dessous de sa vitesse prévue. Active le profil XMP (Intel) ou EXPO (AMD) dans le BIOS. Ça ne se règle pas depuis Windows.", 'bios');
    }
  }

  // Écran
  const mal = ecranMalBranche(info.gpus, extra.portable);
  if (mal) {
    ajoute('ecran-carte-mere', 'haute', 'Ton écran est branché sur la carte mère',
      `Les images de ta ${mal.carte.replace(/^(NVIDIA|AMD) /i, '')} font un détour par le processeur : FPS en moins et retard en plus. Derrière le PC, mets le câble de l'écran sur ses prises à elle, plus bas que celles de la carte mère.`);
  }
  const lent = ecranLent(extra.ecrans, info.gpus);
  if (lent) {
    ajoute('ecran-hz', lent.principal ? 'haute' : 'moyenne', `${lent.nom || 'Écran'} à ${lent.hz} Hz au lieu de ${lent.max} Hz`,
      `Il peut afficher plus d'images par seconde que ce qui est réglé. Mon PC → Écrans : choisis ${lent.max} Hz.`, 'ecrans');
  }

  // Emplacement de la carte graphique : 1 à 4 lignes au lieu de 8 ou 16
  if (extra.lignesPcie >= 1 && extra.lignesPcie <= 4 && !extra.portable) {
    ajoute('carte-emplacement', 'haute', 'Ta carte graphique n\'est pas dans le bon emplacement',
      `Elle échange avec le PC par ${extra.lignesPcie === 1 ? 'une seule voie' : `${extra.lignesPcie} voies`} au lieu de 8 ou 16. PC éteint et débranché, mets-la dans l'emplacement le plus proche du processeur, bien enfoncée.`);
  }

  // USB : un disque ou une caméra rapides sur une prise lente
  const bride = (extra.usb || []).filter((a) => a.bride).sort((a, b) => (b.genre === 'disque') - (a.genre === 'disque'))[0];
  if (bride) {
    ajoute('usb-lent', bride.genre === 'disque' ? 'moyenne' : 'info', `${nomUsb(bride)} roule au ralenti`,
      'Il est dix fois plus rapide que sa prise ou son câble. Essaie une prise bleue de ton PC, ou un autre câble.', 'usb');
  }

  // BIOS
  if (microcodeManquant(extra.bios)) {
    ajoute('bios-intel', 'haute', 'BIOS à mettre à jour pour ton processeur Intel',
      'Les Intel de 13e et 14e génération peuvent s\'abîmer sans la correction sortie en septembre 2024. Prends le dernier BIOS sur le site de ta carte mère.', 'bios');
  }
  if (barEteint(extra.bios)) {
    ajoute('resizable-bar', 'moyenne', 'Resizable BAR désactivé', 'Ta carte graphique le prend en charge : 0 à 10 % de FPS selon les jeux. Il s\'active dans le BIOS.', 'bios');
  }

  // Pilote graphique
  for (const g of info.gpus || []) {
    if (!g.datePilote || /microsoft basic|remote|virtual|hyper-v|parsec|meta virtual/i.test(g.nom || '')) continue;
    const mois = (maintenant - new Date(g.datePilote)) / (30 * 24 * 3600 * 1000);
    if (mois > 6) {
      ajoute('pilote-gpu', 'moyenne', `Pilote graphique daté de ${Math.floor(mois)} mois`,
        `${g.nom} : installe le dernier pilote depuis la page Pilotes. Les nouveaux pilotes contiennent souvent des optimisations pour les jeux récents.`, 'pilotes');
      break;
    }
  }

  // Réglages Windows
  const r = info.reglages || {};
  if (r.modeJeu === 0) {
    ajoute('mode-jeu', 'moyenne', 'Mode Jeu désactivé',
      'Le Mode Jeu de Windows donne la priorité au jeu et bloque les mises à jour pendant les parties.', 'mode-jeu');
  }
  if (r.gameDvr !== 0 && r.gameDvr !== null && r.gameDvr !== undefined) {
    ajoute('game-dvr', 'moyenne', "Enregistrement en arrière-plan de la Xbox Game Bar actif",
      "La Game Bar peut enregistrer en continu et consommer des ressources. Medal ou ShadowPlay le font mieux.", 'game-dvr');
  }
  if (r.hags !== 2) {
    ajoute('hags', 'info', 'Planification GPU accélérée désactivée',
      "Réduit un peu la latence sur les cartes récentes (NVIDIA 1000+, AMD 5000+). Nécessaire pour DLSS Frame Generation.", 'hags');
  }
  if (r.accelerationSouris !== undefined && r.accelerationSouris !== null && String(r.accelerationSouris) !== '0') {
    ajoute('souris', 'moyenne', 'Précision du pointeur activée',
      "L'accélération de la souris rend la visée irrégulière dans les FPS.", 'souris');
  }
  if (Number(info.vbs) === 2) {
    ajoute('vbs', 'info', 'Isolation du noyau (VBS) active',
      "Cette protection de Windows coûte quelques pour-cent de FPS. Elle protège contre des attaques réelles : FPS Cagoule ne la désactive pas pour toi. Certains anti-triches (Valorant, FACEIT) l'exigent.");
  }

  // Disques
  const lecteur = (info.lecteurSysteme || 'C:').toUpperCase();
  const vol = (info.volumes || []).find((v) => (v.lettre || '').toUpperCase() === lecteur);
  if (vol && vol.taille) {
    const libre = Number(vol.libre) || 0;
    if (libre < 20 * GO || libre / vol.taille < 0.1) {
      ajoute('disque-plein', 'haute', `Disque ${lecteur} presque plein (${Math.round(libre / GO)} Go libres)`,
        'Un disque système plein ralentit tout Windows. Utilise le nettoyage ou libère de la place.', 'nettoyage');
    }
  }
  if (/hdd/i.test(info.typeDisqueSysteme || '')) {
    ajoute('disque-hdd', 'haute', 'Windows est installé sur un disque dur classique',
      'Un SSD rend Windows et les chargements de jeux plusieurs fois plus rapides.');
  }
  for (const d of info.disques || []) {
    // 0 = neuf, 100 = fin de vie prévue ; seuls les NVMe la donnent de façon fiable
    if (d.bus === 'NVMe' && d.usure >= 90 && d.usure <= 100) ajoute('disque-use', 'moyenne', `Le SSD « ${d.nom} » arrive en fin de vie`, `Il est usé à ${d.usure} % d'après son fabricant. Garde une copie de tes fichiers et prévois son remplaçant.`);
    if (d.sante && !/healthy|sain/i.test(d.sante)) {
      ajoute('disque-sante', 'haute', `Disque « ${d.nom} » en mauvaise santé`, 'Sauvegarde tes fichiers et prévois de le remplacer.');
    }
  }

  // Démarrage et entretien
  const nbDemarrage = (info.demarrage || []).length;
  if (nbDemarrage > 8) {
    ajoute('demarrage', 'info', `${nbDemarrage} programmes au démarrage`,
      "Ils tournent en permanence en arrière-plan. Désactive ceux dont tu n'as pas besoin.", 'demarrage');
  }
  if (Number(info.os?.joursAllume) > 7) {
    ajoute('redemarrer', 'info', `PC allumé depuis ${Math.floor(info.os.joursAllume)} jours`,
      "L'arrêt de Windows 11 n'est pas un vrai redémarrage (démarrage rapide). Un redémarrage libère la mémoire et termine les mises à jour.");
  }
  if (Number(info.tempGpu) >= 85) {
    ajoute('temp-gpu', 'haute', `Carte graphique à ${info.tempGpu} °C`,
      'Elle va baisser sa fréquence pour refroidir. Nettoie la poussière et vérifie la ventilation du boîtier.');
  }

  if (extra.poussiere || extra.poussiereCpu) {
    const p = extra.poussiere || extra.poussiereCpu, deux = extra.poussiere && extra.poussiereCpu, cpu = !extra.poussiere;
    ajoute('poussiere', 'moyenne', `${deux ? 'Ton PC' : cpu ? 'Ton processeur' : 'Ta carte graphique'} chauffe plus qu'avant`,
      `${p.apres} °C sur ${p.jeu}, contre ${p.avant} °C il y a ${p.mois} mois. C'est souvent la poussière : PC éteint, un coup d'air sec dans ${deux ? 'tous les ventilateurs' : 'ses ventilateurs et ceux du boîtier'}.${cpu ? ' Si ça ne change rien, la pâte thermique est à refaire.' : ''}`);
  }

  // Réglages trouvés sur Internet qui abîment Windows (astuces.js)
  if (extra.astuces) ajoute('astuces', extra.astuces.gravite, extra.astuces.titre, extra.astuces.detail, 'astuces');

  // msconfig : « Nombre de processeurs » et « Mémoire maximale » brident Windows (fausse astuce des vidéos)
  const limites = info.limitesDemarrage || [];
  if (limites.length) {
    const quoi = limites.map((l) => (l.cle === 'numproc' ? `nombre de processeurs limité à ${l.valeur}` : 'mémoire limitée')).join(', ');
    ajoute('msconfig', 'haute', 'Windows est bridé par msconfig',
      `Option de démarrage avancée : ${quoi}. C'est un réglage de débogage, pas un boost : il empêche Windows d'utiliser tout ton PC.`, 'msconfig');
  }

  // Analyse complète
  const Go2 = 1024 ** 3;
  // PC portable : sur batterie, Windows bride le processeur et la carte graphique
  if (extra.surBatterie) {
    ajoute('batterie', 'haute', 'PC portable sur batterie',
      'Sur batterie, Windows et la carte graphique baissent leurs fréquences : souvent 30 à 50 % de FPS en moins. Branche le chargeur pour jouer.');
  } else if (extra.economiseur) {
    ajoute('economiseur', 'moyenne', "Économiseur de batterie activé",
      "Il bride le processeur et coupe des tâches de fond. Désactive-le dans Paramètres → Système → Alimentation et batterie.");
  }
  if (extra.attente > 0) {
    ajoute('redemarrage', 'moyenne', `${extra.attente} optimisation${extra.attente > 1 ? 's attendent' : ' attend'} un redémarrage`,
      `Redémarre ton PC pour qu'${extra.attente > 1 ? 'elles prennent' : 'elle prenne'} effet.`, 'redemarrer');
  }
  if (extra.recommandeesInactives > 0) {
    ajoute('optimisations', extra.recommandeesInactives >= 5 ? 'moyenne' : 'info',
      `${extra.recommandeesInactives} optimisation${extra.recommandeesInactives > 1 ? 's recommandées' : ' recommandée'} pas encore appliquée${extra.recommandeesInactives > 1 ? 's' : ''}`,
      'Réglages sans contrepartie pour Windows, la carte graphique, le réseau et l\'arrière-plan. Toutes annulables.', 'optimiser');
  }
  if (extra.nettoyable >= 500 * 1024 ** 2) {
    const go = extra.nettoyable / Go2;
    ajoute('nettoyage-espace', go >= 2 ? 'moyenne' : 'info', `${go >= 1 ? go.toFixed(1).replace('.', ',') + ' Go' : Math.round(extra.nettoyable / 1024 ** 2) + ' Mo'} de fichiers inutiles`,
      'Fichiers temporaires, caches des navigateurs et de Discord, corbeille, rapports d\'erreurs…', 'nettoyer');
  }
  if (extra.applis > 0) {
    ajoute('applis', 'info', `${extra.applis} appli${extra.applis > 1 ? 's' : ''} préinstallée${extra.applis > 1 ? 's' : ''} inutile${extra.applis > 1 ? 's' : ''}`,
      'Installées d\'office par Windows (Candy Crush, TikTok, Clipchamp…).', 'applis');
  }
  if (extra.jeuxLents) {
    const { noms, ssd, libre } = extra.jeuxLents, un = noms.length === 1;
    ajoute('jeux-lents', 'moyenne', un ? `${noms[0]} est sur un disque dur` : `${noms.length} jeux sont sur un disque dur`,
      `${un ? '' : `${noms.slice(0, 4).join(', ')}${noms.length > 4 ? '…' : ''}. `}Sur ton SSD ${ssd} (${Math.round(libre / GO)} Go libres), les chargements seraient bien plus courts et les saccades plus rares. Steam : clic droit sur le jeu, Propriétés, Fichiers installés, Déplacer.`);
  }
  if (extra.jeux?.length) {
    ajoute('jeux', 'info', `Réglages pas optimisés dans ${extra.jeux.join(', ')}`,
      'V-Sync, flou et effets lourds encore actifs dans le jeu.', 'jeux');
  }

  const poids = { haute: 15, moyenne: 8, info: 2 };
  const score = Math.max(0, Math.min(100, 100 - pb.reduce((s, p) => s + poids[p.gravite], 0)));
  const ordre = { haute: 0, moyenne: 1, info: 2 };
  pb.sort((a, b) => ordre[a.gravite] - ordre[b.gravite]);
  return { score, problemes: pb };
}

const RANG = { info: 0, moyenne: 1, haute: 2 };
/** Sépare les conseils masqués ({ id: gravité au moment du clic }). Un problème devenu plus grave revient */
export function trierMasques(problemes, masques) {
  const cache = (p) => p.id in masques && (RANG[p.gravite] ?? 0) <= (RANG[masques[p.id]] ?? 0);
  return { visibles: problemes.filter((p) => !cache(p)), caches: problemes.filter(cache) };
}
