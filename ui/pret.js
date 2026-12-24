// « Prêt à jouer ? » : ce que vaut le relevé pris juste avant une partie (voir pret.rs).

const CALQUES = { 'Overwolf.exe': 'Overwolf', 'RTSS.exe': 'RivaTuner', 'NVIDIA Overlay.exe': 'Overlay NVIDIA', 'Medal.exe': 'Medal', 'AMDRSServ.exe': 'Overlay AMD' };
const mediane = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
const nombre = (v) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace('.', ','));

/**
 * `r` : relevé, `nomProgramme(exe)` : nom lisible.
 * Renvoie { verdict: 'ok' | 'moyen' | 'mauvais', points: [{ id, nom, etat, valeur, texte, action }] }.
 * action : { genre: 'fermer', programme, nom } | { genre: 'page', page } | { genre: 'steam' } | null. Une mesure absente n'apparaît pas.
 */
export function jugerPret(r, nomProgramme = (n) => n) {
  const points = [], ajoute = (id, nom, etat, valeur, texte = '', action = null) => points.push({ id, nom, etat, valeur, texte, action });

  const recus = r.pings.filter((x) => x != null), perdus = r.pings.length - recus.length;
  if (r.pings.length) {
    if (!recus.length) ajoute('ping', 'Connexion', 'mauvais', 'Pas de réponse', 'Internet ne répond pas : regarde ta box ou ton câble.');
    else {
      const ms = mediane(recus), saut = Math.max(...recus) - ms;
      if (perdus >= 2) ajoute('ping', 'Connexion', 'mauvais', `${ms} ms`, 'Des messages se perdent : le jeu va se téléporter.', { genre: 'page', page: 'tests' });
      else if (ms > 80 || saut > 60) ajoute('ping', 'Connexion', 'moyen', `${ms} ms`, saut > 60 ? `Ton ping saute jusqu'à ${ms + saut} ms.` : 'Ton ping est haut en ce moment.', { genre: 'page', page: 'tests' });
      else ajoute('ping', 'Connexion', 'ok', `${ms} ms`);
    }
  }
  if (r.recu != null) {
    const [sens, v] = r.recu >= r.envoye ? ['télécharge', r.recu] : ['envoie des fichiers', r.envoye];
    if (r.recu >= 15 || r.envoye >= 5) {
      const champ = sens === 'télécharge' ? 'recu' : 'envoye', d = [...(r.reseau || [])].sort((a, b) => b[champ] - a[champ])[0];
      // Un nom seulement s'il explique l'essentiel : le reste passe par des connexions que Windows ne compte pas
      const qui = d && d[champ] >= v * 0.4 ? d.nom : null, windows = /^svchost\.exe$/i.test(qui || '');
      const texte = !qui ? `Quelque chose ${sens} : regarde Steam, Windows Update et ton navigateur.` : windows ? `Windows ${sens}, sans doute une mise à jour : attends qu'elle finisse.` : `${nomProgramme(qui)} ${sens} : mets-le en pause avant de jouer.`;
      ajoute('debit', 'Téléchargements', r.recu >= 60 || r.envoye >= 20 ? 'mauvais' : 'moyen', `${nombre(v)} Mb/s`, texte);
    }
    else ajoute('debit', 'Téléchargements', 'ok', 'Aucun');
  }
  const gros = r.fond.filter((f) => !f.fixe && f.cpu >= 4)[0], somme = r.fond.reduce((t, f) => t + f.cpu, 0);
  if (gros) ajoute('fond', 'Programmes ouverts', gros.cpu >= 12 ? 'mauvais' : 'moyen', `${nombre(gros.cpu)} %`, `${nomProgramme(gros.nom)} fait travailler ton processeur.`, { genre: 'fermer', programme: gros.nom, nom: nomProgramme(gros.nom) });
  else if (somme >= 20) ajoute('fond', 'Programmes ouverts', 'moyen', `${nombre(somme)} %`, 'Windows travaille en arrière-plan : attends une minute ou deux.');
  else ajoute('fond', 'Programmes ouverts', 'ok', 'Calmes');

  const libre = r.memoire_libre / 2 ** 30;
  if (libre < 5) ajoute('memoire', 'Mémoire libre', libre < 3 ? 'mauvais' : 'moyen', `${nombre(libre)} Go`, 'Ferme ton navigateur ou un gros programme : beaucoup de jeux en demandent plus.', { genre: 'page', page: 'nettoyage' });
  else ajoute('memoire', 'Mémoire libre', 'ok', `${nombre(libre)} Go`);

  // 1 Hz d'écart : 59 et 60, 143 et 144 sont le même réglage
  if (r.hz && r.hz_max) {
    if (r.hz_max - r.hz > 2) ajoute('ecran', 'Écran', 'mauvais', `${r.hz} Hz`, `Il peut monter à ${r.hz_max} Hz.`, { genre: 'page', page: 'ecrans' });
    else ajoute('ecran', 'Écran', 'ok', `${r.hz} Hz`);
  }
  if (r.temp_gpu != null) {
    if (r.temp_gpu >= 70 && !(r.charge_gpu >= 50)) ajoute('chaleur', 'Carte graphique', 'moyen', `${r.temp_gpu} °C`, 'Elle est déjà chaude sans jeu : vérifie que ses ventilateurs tournent.');
    else if (r.charge_gpu >= 50) ajoute('chaleur', 'Carte graphique', 'moyen', `${r.charge_gpu} %`, 'Elle travaille déjà : un autre jeu ou une vidéo est peut-être ouvert.');
    else ajoute('chaleur', 'Carte graphique', 'ok', `${r.temp_gpu} °C`);
  }
  if (r.temp_cpu != null) {
    // Chaud alors que rien ne travaille : une pompe arrêtée ou un ventilateur bloqué, à voir avant de lancer un jeu
    const calme = (r.fond || []).reduce((t, x) => t + x.cpu, 0) < 30, t = Math.round(r.temp_cpu);
    if (t >= 90) ajoute('chaleur-cpu', 'Processeur', 'mauvais', `${t} °C`, calme ? 'Brûlant sans jeu : son ventilateur ou ta pompe ne tourne sans doute plus.' : 'Déjà trop chaud : ferme ce qui le fait travailler avant de jouer.');
    else if (t >= 78 && calme) ajoute('chaleur-cpu', 'Processeur', 'moyen', `${t} °C`, 'Déjà chaud sans jeu : vérifie que son ventilateur ou ta pompe tourne.');
    else ajoute('chaleur-cpu', 'Processeur', 'ok', `${t} °C`);
  }
  if (r.sur_batterie || r.economiseur) ajoute('courant', 'Alimentation', 'mauvais', r.sur_batterie ? 'Batterie' : 'Économie', r.sur_batterie ? 'Branche le chargeur : sur batterie, tes FPS chutent.' : 'Coupe l\'économiseur de batterie de Windows.');

  const maj = r.jeux_maj || [];
  if (maj.length) {
    const reste = maj.reduce((t, j) => t + j.reste, 0) / 2 ** 30;
    ajoute('jeux-maj', 'Mise à jour du jeu', 'moyen', reste >= 0.05 ? `${nombre(reste)} Go` : 'En attente', `Steam doit mettre à jour ${maj.length > 3 ? `${maj.length} jeux` : maj.map((j) => j.nom).join(', ')} avant de ${maj.length > 1 ? 'les' : 'le'} lancer.`, { genre: 'steam' });
  }
  // Un seul ne gêne pas ; à plusieurs, ils se marchent dessus dans le jeu
  const l = (r.calques || []).filter((c) => CALQUES[c]);
  if (l.length > 1) {
    const noms = l.map((c) => CALQUES[c]), ferme = l.find((c) => c === 'Overwolf.exe' || c === 'RTSS.exe'), duo = l.includes('Overwolf.exe') && l.includes('RTSS.exe');
    ajoute('calques', 'Par-dessus le jeu', 'moyen', `${l.length} programmes`, duo ? 'Overwolf et RivaTuner se gênent : saccades, parfois plantages. Garde un seul des deux.' : `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)} se greffent à ton jeu : garde un seul des ${l.length}.`, ferme ? { genre: 'fermer', programme: ferme, nom: CALQUES[ferme] } : null);
  }
  // Le plus vide d'abord : un seul suffit à prévenir
  const a = r.accessoires?.[0];
  if (a) ajoute('accessoire', a.nom, a.batterie <= 10 ? 'mauvais' : a.batterie <= 25 ? 'moyen' : 'ok', `${a.batterie} %`, a.batterie <= 25 ? 'Mets-le à charger, il risque de lâcher en pleine partie.' : '');
  if (r.redemarrage) ajoute('maj', 'Windows', 'moyen', 'À redémarrer', 'Une mise à jour attend : redémarre avant de jouer.');

  return { verdict: points.some((p) => p.etat === 'mauvais') ? 'mauvais' : points.some((p) => p.etat === 'moyen') ? 'moyen' : 'ok', points };
}

/**
 * Au lancement d'un jeu : la seule chose qui vaut la peine d'être dite, ou null. Le lancement lui-même occupe le PC
 * et la connexion : seuls comptent les points qu'il ne fausse pas.
 */
export function alerteDepart(r, jeu, nomProgramme) {
  const { points } = jugerPret({ ...r, jeux_maj: (r.jeux_maj || []).filter((j) => j.nom.toLowerCase() === jeu.toLowerCase()) }, nomProgramme);
  const utile = { 'jeux-maj': () => true, courant: () => true, ping: (p) => p.etat === 'mauvais', ecran: () => true, memoire: (p) => p.etat === 'mauvais', calques: () => true };
  for (const [id, garde] of Object.entries(utile)) {
    const p = points.find((x) => x.id === id && x.etat !== 'ok');
    if (p && garde(p)) return id === 'jeux-maj' ? `Mise à jour d'abord : ${p.valeur === 'En attente' ? 'Steam va la télécharger' : `${p.valeur} à télécharger`}.` : id === 'ecran' ? `Ton écran est à ${p.valeur}. ${p.texte}` : p.texte;
  }
  return null;
}
