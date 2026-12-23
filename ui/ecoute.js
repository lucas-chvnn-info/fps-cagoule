// Test du casque : d'où viennent les pas ? Tirage des directions et bilan (sans affichage ni son).
// Angles en degrés : 0 devant, 90 à droite, 180 derrière, 270 à gauche.

export const TOURS = 8, MARGE = 35;

const rad = (a) => (a * Math.PI) / 180;
/** Écart signé entre deux directions, de -180 à 180 */
export const ecart = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;

/** Huit directions, chacune une fois, dans le désordre */
export function tirer(hasard = Math.random) {
  const l = Array.from({ length: TOURS }, (_, i) => i * 45);
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(hasard() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}

/** `reponses` : `[{ vrai, dit }]` */
export function bilan(reponses) {
  const cote = (a) => Math.sin(rad(a)), face = (a) => Math.cos(rad(a));
  const juste = (r) => Math.abs(ecart(r.dit, r.vrai)) <= MARGE;
  const trouves = reponses.filter(juste).length;
  const lateraux = reponses.filter((r) => Math.abs(cote(r.vrai)) > 0.5);
  const envers = lateraux.filter((r) => cote(r.vrai) * cote(r.dit) < 0).length;
  // Bon côté, mais devant pris pour derrière (ou l'inverse)
  const profonds = reponses.filter((r) => Math.abs(face(r.vrai)) > 0.5);
  const retournes = profonds.filter((r) => !juste(r) && Math.abs(ecart(180 - r.dit, r.vrai)) <= MARGE).length;
  const b = { trouves, total: reponses.length };
  if (lateraux.length >= 3 && envers >= lateraux.length * 0.75) return { ...b, alerte: true, titre: 'Gauche et droite sont inversées', texte: 'Retourne ton casque. S\'il est à l\'endroit, vérifie son branchement.' };
  if (retournes >= 2 && retournes >= profonds.length / 3) return { ...b, titre: 'Devant et derrière se mélangent', texte: 'C\'est fréquent au casque. Essaie le son 3D du jeu (HRTF) ou Windows Sonic, jamais les deux.' };
  if (trouves >= reponses.length * 0.75) return { ...b, titre: `${trouves} sur ${reponses.length}, bien joué`, texte: 'Tu entends bien d\'où viennent les pas.' };
  return { ...b, titre: `${trouves} sur ${reponses.length}`, texte: 'Coupe l\'égaliseur et les effets de ton casque, puis recommence.' };
}
