// Test de l'écran : calculs de la fréquence réelle, des couloirs et du verdict (sans affichage).

/** Fréquence réelle d'après l'heure de chaque image (ms) : `{ hz, sautees }`, ou null s'il n'y en a pas assez */
export function mesurer(heures) {
  const ecarts = heures.slice(1).map((h, i) => h - heures[i]).filter((e) => e > 0);
  if (ecarts.length < 20) return null;
  const milieu = [...ecarts].sort((a, b) => a - b)[ecarts.length >> 1];
  // Une image sautée fait un écart double : elle compte à part, pas dans la fréquence
  const normaux = ecarts.filter((e) => e > milieu * 0.5 && e < milieu * 1.5);
  const sautees = ecarts.reduce((n, e) => n + (e >= milieu * 1.5 ? Math.round(e / milieu) - 1 : 0), 0);
  return { hz: 1000 / (normaux.reduce((a, b) => a + b, 0) / normaux.length), sautees };
}

/** Trois couloirs : toutes les images, une sur deux, une sur quatre. `pas` : pixels entiers par image, pour un mouvement net */
export function couloirs(hz, largeur) {
  const pas = Math.max(1, Math.round(largeur / 2.4 / hz));
  return [1, 2, 4].map((saut) => ({ saut, hz: Math.round(hz / saut), place: (image) => Math.floor(image / saut) * saut * pas }));
}

/** Ce qu'il faut comprendre. `regle` : fréquence choisie dans Windows, `max` : ce que l'écran sait faire */
export function verdict({ hz, regle, max }) {
  const n = Math.round(hz);
  if (regle && hz < regle * 0.92) return { etat: 'alerte', titre: `${n} Hz au lieu de ${regle}`, texte: 'Windows n\'envoie pas toutes les images. Ferme les vidéos et les jeux ouverts, puis recommence.' };
  if (max && regle && max > regle * 1.1) return { etat: 'alerte', titre: `${n} Hz, il monte à ${max}`, texte: `Choisis ${max} Hz dans la page Écrans, puis Appliquer.` };
  return { etat: 'bien', titre: `${n} Hz, c'est bon`, texte: 'Suis un vaisseau des yeux : plus il y a d\'images, plus il reste net.' };
}
