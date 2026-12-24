// Quelle pièce changer en premier ? D'après ce qui a vraiment limité les parties, et sans pousser à l'achat :
// d'abord « rien à changer », puis ce qui est gratuit, et seulement ensuite une pièce.

import { ramPleine } from './bilan.js';
import { comparables } from './effet.js';
import { remplissage } from './remplissage.js';

export const MIN_PARTIES = 5;
/** Température (°C) où un processeur commence à baisser sa vitesse */
export const CPU_BRIDE = 94;
const MAX = 30, plus = (l) => Object.entries(l).sort((a, b) => b[1] - a[1])[0];

/** Ce qui freine une partie : « rien » quand elle remplit déjà l'écran */
const frein = (s, hz) => (remplissage(s.courbe, hz, s.limite.genre)?.part >= 90 ? 'rien' : s.limite.genre);

/**
 * `sessions` du plus ancien au plus récent ; `pc` : { hz, barrettes }.
 * { genre, gratuit, n, sur, jeux: [{ jeu, genre, n }] }, ou { genre: 'attente', reste } s'il manque des parties.
 */
export function conseilAchat(sessions, { hz = 0, barrettes = 0 } = {}) {
  const l = comparables(sessions).filter((s) => s.limite?.genre && s.courbe?.length >= 10).slice(-MAX);
  if (l.length < MIN_PARTIES) return { genre: 'attente', reste: MIN_PARTIES - l.length };
  const total = {}, parJeu = {};
  for (const s of l) {
    const f = frein(s, hz);
    total[f] = (total[f] || 0) + 1;
    (parJeu[s.jeu] ??= {})[f] = (parJeu[s.jeu][f] || 0) + 1;
  }
  const jeux = Object.entries(parJeu).map(([jeu, t]) => ({ jeu, genre: plus(t)[0], n: Object.values(t).reduce((a, b) => a + b, 0) })).sort((a, b) => b.n - a.n).slice(0, 5);
  const rien = total.rien || 0, base = { sur: l.length, jeux };
  if (rien / l.length >= 0.8) return { genre: 'rien', gratuit: true, n: rien, ...base };
  // Mémoire vive pleine : elle gêne quel que soit le reste, et coûte moins cher qu'une carte ou un processeur
  const debordent = l.filter((s) => ramPleine(s.limite)).length;
  if (debordent > l.length / 2) return { genre: 'ram-pleine', gratuit: false, n: debordent, ...base };
  delete total.rien;
  const [genre, n] = plus(total), freinees = l.length - rien;
  // Personne ne domine : changer une pièce déplacerait juste le problème sur l'autre
  if (n / freinees < 0.6) return { genre: 'equilibre', gratuit: true, n: freinees, ...base };
  const r = { genre, gratuit: false, n, ...base };
  if (genre === 'chaleur' || genre === 'plafond') return { ...r, gratuit: true };
  if (genre === 'gpu') {
    const pleines = l.filter((s) => frein(s, hz) === 'gpu' && s.limite.vram >= 97).length;
    return pleines > n / 2 ? { ...r, genre: 'vram' } : r;
  }
  // Un processeur trop chaud baisse sa vitesse : mieux le refroidir coûte bien moins cher que le changer
  if (genre === 'cpu' && l.filter((s) => frein(s, hz) === 'cpu' && s.temp_cpu >= CPU_BRIDE).length > n / 2) return { ...r, genre: 'cpu-chaud', gratuit: true };
  return barrettes === 1 ? { ...r, genre: 'ram' } : r;
}
