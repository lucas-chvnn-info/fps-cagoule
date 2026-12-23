// Souris : fréquence réelle d'après l'heure de chaque position reçue, et conversion de sensibilité entre jeux.

const PALIERS = [125, 250, 500, 1000, 2000, 4000, 8000];

/**
 * `temps` : heures (ms) des positions, dans l'ordre. Renvoie { hz (palier), mesure } ou null s'il n'y en a pas assez.
 * On compte par fenêtres de 100 ms et on garde les plus remplies : à l'arrêt ou au ralenti, une souris envoie moins.
 */
export function frequenceSouris(temps) {
  if (temps.length < 40) return null;
  const fenetres = [];
  let i = 0;
  for (let j = 1; j < temps.length; j++) {
    if (temps[j] - temps[j - 1] > 40) { i = j; continue; }
    if (temps[j] - temps[i] >= 100) { fenetres.push(((j - i) * 1000) / (temps[j] - temps[i])); i = j; }
  }
  if (fenetres.length < 3) return null;
  fenetres.sort((a, b) => b - a);
  const mesure = fenetres[Math.floor(fenetres.length * 0.1)];
  return { mesure: Math.round(mesure), hz: PALIERS.reduce((a, b) => (Math.abs(Math.log(b / mesure)) < Math.abs(Math.log(a / mesure)) ? b : a)) };
}

export function avisSouris(hz) {
  if (hz < 500) return { classe: 'alerte', texte: 'Trop lent pour jouer : passe à 1000 Hz dans le logiciel de ta souris.' };
  if (hz < 1000) return { classe: '', texte: 'Correct. 1000 Hz serait un peu plus réactif.' };
  if (hz <= 1000) return { classe: 'ok', texte: 'Parfait pour jouer.' };
  return { classe: 'ok', texte: 'Très rapide. Si un jeu saccade quand tu bouges la souris, redescends à 1000 Hz.' };
}

/** Degrés tournés par point de souris pour une sensibilité de 1, réglages d'origine de chaque jeu */
export const JEUX_SENSI = {
  r6: ['Rainbow Six Siege', 0.00572957795, 0],
  cs2: ['Counter-Strike 2', 0.022, 2],
  valorant: ['Valorant', 0.07, 3],
  apex: ['Apex Legends', 0.022, 2],
  cod: ['Call of Duty', 0.0066, 2],
  overwatch: ['Overwatch 2', 0.0066, 2],
  fortnite: ['Fortnite', 0.005555, 1],
};

/** Centimètres de souris pour faire un tour complet */
export const cmParTour = (jeu, sensi, dpi) => (sensi > 0 && dpi > 0 ? (360 / (JEUX_SENSI[jeu][1] * sensi * dpi)) * 2.54 : null);

/** La même visée dans tous les autres jeux : [{ id, nom, sensi (texte), arrondi (vrai si l'arrondi du jeu change le tour de plus de 3 %) }] */
export function convertir(jeu, sensi) {
  return Object.entries(JEUX_SENSI).filter(([id]) => id !== jeu).map(([id, [nom, pas, decimales]]) => {
    const exacte = (sensi * JEUX_SENSI[jeu][1]) / pas, ronde = Math.max(10 ** -decimales, Number(exacte.toFixed(decimales)));
    return { id, nom, sensi: ronde.toFixed(decimales), arrondi: Math.abs(ronde / exacte - 1) > 0.03 };
  });
}
