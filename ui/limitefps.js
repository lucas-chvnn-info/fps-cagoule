// Quelle limite de FPS pour ce jeu ? Une limite que le PC tient tout le temps donne des FPS réguliers ;
// et quand la carte graphique est à fond, elle évite que des images attendent leur tour (donc du retard).

import { comparables } from './effet.js';

const quantile = (l, q) => l[Math.floor((l.length - 1) * q)];

/** `sessions` : toutes les parties ; `hz` : écran. { fps, genre: 'ecran' | 'chaleur' | 'carte' | 'regulier', titre, texte }, ou null si une limite n'apporterait rien */
export function conseilLimite(sessions, jeu, hz = 0) {
  const l = comparables(sessions).filter((s) => s.jeu === jeu && s.limite?.genre && s.courbe?.length >= 10).slice(-6);
  if (l.length < 2) return null;
  const freq = (g) => l.filter((s) => s.limite.genre === g).length;
  // Déjà limité : rien à ajouter
  if (freq('plafond') * 2 >= l.length) return null;
  const v = l.flatMap((s) => s.courbe).sort((a, b) => a - b), milieu = quantile(v, 0.5), tenu = quantile(v, 0.15);
  if (hz >= 50 && tenu >= hz - 3) return { fps: Math.round(hz) - 3, genre: 'ecran', titre: `${Math.round(hz) - 3} FPS si ton écran est G-Sync ou FreeSync`, texte: 'Juste sous ton écran : pas de déchirure et peu de retard. Sans G-Sync ni FreeSync, laisse sans limite.' };
  // Ne jamais sacrifier plus de 15 % des FPS habituels, ni descendre sous 45
  const fps = Math.floor(Math.max(tenu, milieu * 0.85));
  if (fps < 45) return null;
  if (freq('chaleur') * 2 >= l.length) return { fps, genre: 'chaleur', titre: `${fps} FPS`, texte: 'Ta carte graphique chauffera moins et ne ralentira plus en pleine partie.' };
  if (freq('gpu') * 2 >= l.length) return { fps, genre: 'carte', titre: `${fps} FPS`, texte: 'Quelques FPS en moins, mais réguliers, et moins de retard entre ta souris et l\'écran.' };
  // Le processeur limite : utile seulement si les FPS font le yoyo
  return (quantile(v, 0.85) - tenu) / milieu > 0.2 ? { fps, genre: 'regulier', titre: `${fps} FPS`, texte: 'Tes FPS montent et descendent beaucoup. Avec cette limite tu perds les pics, mais ils restent réguliers.' } : null;
}
