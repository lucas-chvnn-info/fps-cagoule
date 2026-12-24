// Carte graphique ou processeur qui chauffe de plus en plus sur un même jeu : presque toujours la poussière.

import { comparables, ecart } from './effet.js';

const JOUR = 86400, RECENT = 30, ANCIEN = 60, MIN = 5, SEUIL = 6;
const moy = (l) => l.reduce((t, x) => t + x, 0) / l.length;

/**
 * Compare les 30 derniers jours aux parties d'il y a plus de deux mois, un jeu et un état du boost à la fois. `maintenant` en secondes.
 * null, ou { jeu, avant, apres (°C), mois } pour le jeu où la hausse est la plus forte.
 * `champ` : `temp_gpu` ou `temp_cpu`
 */
export function plusChaud(sessions, maintenant, champ = 'temp_gpu') {
  const groupes = new Map();
  for (const s of comparables(sessions)) {
    // Une partie courte n'a pas le temps de chauffer le PC
    if (!(s[champ] > 0) || s.duree_s < 900) continue;
    const cle = `${s.boost ? 1 : 0}${s.jeu}`, age = (maintenant - s.debut) / JOUR;
    if (!groupes.has(cle)) groupes.set(cle, { jeu: s.jeu, avant: [], apres: [] });
    if (age <= RECENT) groupes.get(cle).apres.push(s);
    else if (age >= ANCIEN) groupes.get(cle).avant.push(s);
  }
  const temps = (l) => l.map((s) => s[champ]);
  return [...groupes.values()]
    .filter((g) => g.avant.length >= MIN && g.apres.length >= MIN)
    // Beaucoup plus de FPS qu'avant : la carte travaille plus, elle a le droit de chauffer
    .filter((g) => moy(g.apres.map((s) => s.moyenne)) <= moy(g.avant.map((s) => s.moyenne)) * 1.1)
    .map((g) => ({ jeu: g.jeu, avant: Math.round(moy(temps(g.avant))), apres: Math.round(moy(temps(g.apres))), mois: Math.max(2, Math.round((maintenant - moy(g.avant.map((s) => s.debut))) / JOUR / 30.44)), e: ecart(temps(g.avant), temps(g.apres)) }))
    .filter((g) => g.e.net && g.apres - g.avant >= SEUIL)
    .sort((a, b) => b.apres - b.avant - (a.apres - a.avant))
    .map(({ e, ...g }) => g)[0] ?? null;
}
