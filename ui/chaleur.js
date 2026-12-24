// Chaleur d'une partie, minute par minute (sans affichage).

/** Valeur d'une série à la position `p` (0 à 1), entre les deux points voisins ; null si la série est trop courte */
export function valeurA(l, p) {
  if (!(l?.length >= 2)) return null;
  const x = Math.min(1, Math.max(0, p)) * (l.length - 1), i = Math.min(l.length - 2, Math.floor(x));
  return l[i] + (l[i + 1] - l[i]) * (x - i);
}

const assez = (l) => (l?.length >= 20 ? l : null);

/** Vrai si la partie a assez de relevés pour être revue */
export const revoirPossible = (s) => !!(assez(s?.temps) || assez(s?.temps_cpu));

/** Ce que le PC vivait à la position `p` de la partie : { t (s), gpu, cpu, fps } */
export function instant(s, p) {
  const fps = valeurA(s.courbe, p), arrondi = (v) => (v == null ? null : Math.round(v));
  return { t: Math.min(1, Math.max(0, p)) * s.duree_s, gpu: arrondi(valeurA(assez(s.temps), p)), cpu: arrondi(valeurA(assez(s.temps_cpu), p)), fps: arrondi(fps) };
}

/**
 * Combien de temps pour chauffer : première minute où la pièce la plus chaude arrive à 3 °C de son maximum tenu.
 * { nom, minutes, max } ou null si elle était déjà chaude ou ne monte presque pas.
 */
export function montee(s) {
  const pieces = [['La carte graphique', assez(s.temps)], ['Le processeur', assez(s.temps_cpu)]].filter(([, l]) => l).map(([nom, l]) => ({ nom, l, max: Math.max(...l) }));
  const p = pieces.sort((a, b) => b.max - a.max)[0];
  if (!p || p.max - p.l[0] < 8) return null;
  const i = p.l.findIndex((v) => v >= p.max - 3), minutes = Math.round(((i / (p.l.length - 1)) * s.duree_s) / 60);
  return { nom: p.nom, minutes: Math.max(1, minutes), max: p.max };
}
