// Le programme qui chargeait la connexion : pendant une partie (voir connexion.rs) ou en direct (voir debits.rs).

import { nomProgramme } from './noms.js';

/** Windows télécharge ses mises à jour depuis un service sans nom parlant */
export const nomReseau = (exe) => (/^svchost\.exe$/i.test(exe) ? 'Windows' : nomProgramme(exe));

/** Le téléchargement explique-t-il le lag de la partie ? Il faut du lag, et qu'au moins la moitié soit tombée pendant */
export function fautif(connexion) {
  const t = connexion?.telecharge, n = connexion?.lags?.length || 0;
  return t && connexion.genre !== 'stable' && n && t.lags * 2 >= n ? t : null;
}

/** « Steam a téléchargé pendant 4 min (180 Mb/s) », ou '' */
export function phraseTelecharge(connexion) {
  const t = connexion?.telecharge;
  if (!t) return '';
  const duree = t.secondes >= 90 ? `${Math.round(t.secondes / 60)} min` : `${t.secondes} s`;
  return `${nomReseau(t.nom)} a ${t.envoie ? 'envoyé des fichiers' : 'téléchargé'} pendant ${duree} (${Math.round(t.mbps)} Mb/s).`;
}
