// « Et si je changeais de carte ? » : FPS estimés dans les jeux déjà mesurés, avec une autre carte graphique ou un autre processeur.
// Une pièce plus forte ne sert que jusqu'à la limite de l'autre : c'est tout le calcul. Le résultat est une fourchette, jamais une promesse.

import { comparables } from './effet.js';
import { cartesCitees, monPc, processeursCites } from './tourne.js';

export const CARTES = ['RTX 4060', 'RTX 4060 Ti', 'RTX 4070', 'RTX 4070 Super', 'RTX 4070 Ti Super', 'RTX 4080 Super', 'RTX 4090', 'RTX 5050', 'RTX 5060', 'RTX 5060 Ti', 'RTX 5070', 'RTX 5070 Ti', 'RTX 5080', 'RTX 5090',
  'RX 6600', 'RX 6700 XT', 'RX 6800 XT', 'RX 7600', 'RX 7700 XT', 'RX 7800 XT', 'RX 7900 XT', 'RX 7900 XTX', 'RX 9060 XT', 'RX 9070', 'RX 9070 XT', 'Arc B570', 'Arc B580'];
export const PROCESSEURS = [['Ryzen 5 5600', 'AM4'], ['Ryzen 7 5700X3D', 'AM4'], ['Ryzen 7 5800X3D', 'AM4'], ['Ryzen 5 7600', 'AM5'], ['Ryzen 7 7700', 'AM5'], ['Ryzen 7 7800X3D', 'AM5'], ['Ryzen 5 9600X', 'AM5'], ['Ryzen 7 9700X', 'AM5'], ['Ryzen 7 9800X3D', 'AM5'],
  ['Core i5-12400F', '1700'], ['Core i5-13600K', '1700'], ['Core i7-14700K', '1700'], ['Core Ultra 5 245K', '1851'], ['Core Ultra 7 265K', '1851']];

/** Pièces nettement plus fortes que la mienne, de la plus proche à la plus forte : [{ nom, rapport, carteMere }]. null si la mienne est inconnue */
export function choix(piece, analyse) {
  const pc = monPc(analyse), moi = pc[piece].note, socket = String(analyse?.cpu?.socket || '');
  if (!moi) return null;
  const l = piece === 'gpu' ? CARTES.map((nom) => ({ nom, note: cartesCitees(nom)[0].note })) : PROCESSEURS.map(([nom, s]) => ({ nom, note: processeursCites(nom)[0].note, carteMere: !!socket && !socket.includes(s) }));
  return l.map((x) => ({ ...x, rapport: x.note / moi })).filter((x) => x.rapport >= 1.12).sort((a, b) => a.rapport - b.rapport);
}

/** La pièce montrée d'abord : un processeur qui garde la carte mère si possible, une carte graphique nettement plus forte sinon */
export const parDefaut = (piece, l) => (piece === 'cpu' && l.filter((x) => !x.carteMere).at(-1)) || l.find((x) => x.rapport >= 1.35) || l.at(-1);

const mediane = (l) => [...l].sort((a, b) => a - b)[(l.length - 1) >> 1];
const haut = (courbe) => [...courbe].sort((a, b) => a - b)[Math.floor((courbe.length - 1) * 0.95)];

/** Une partie avec la nouvelle pièce : [au moins, au plus] */
function partie(s, piece, r) {
  const { genre } = s.limite, m = s.moyenne;
  if (genre === 'plafond') return [m, m];
  // Les écarts entre deux pièces changent d'un jeu à l'autre
  const [bas, fort] = [1 + (r - 1) * 0.8, 1 + (r - 1) * 1.05], freinCpu = genre === 'cpu';
  // Ce que la carte graphique pourrait sortir seule, d'après sa charge
  const carte = freinCpu ? m / Math.min(1, Math.max(0.25, (s.limite.gpu || 95) / 100)) : m;
  if (piece === 'cpu') return freinCpu ? [Math.min(m * bas, carte), Math.min(m * fort, carte)] : [m, m];
  if (freinCpu) return [m, m];
  // Le processeur a déjà tenu ses meilleurs moments ; au-delà, personne ne sait
  return [Math.min(m * bas, Math.max(m, haut(s.courbe))), m * fort];
}

/** Par jeu, les plus joués d'abord : [{ jeu, avant, bas, haut, gain, raison }]. `raison` quand ça ne change rien : 'cpu', 'gpu' ou 'plafond' */
export function simuler(sessions, piece, rapport, max = 5) {
  const parJeu = {};
  for (const s of comparables(sessions)) if (s.limite?.genre && s.courbe?.length >= 10) (parJeu[s.jeu] ??= []).push(s);
  return Object.entries(parJeu).sort((a, b) => b[1].length - a[1].length).slice(0, max).map(([jeu, tout]) => {
    const l = tout.slice(-6), r = l.map((s) => partie(s, piece, rapport)), avant = Math.round(mediane(l.map((s) => s.moyenne)));
    const bas = Math.round(mediane(r.map((x) => x[0]))), hautJeu = Math.max(bas, Math.round(mediane(r.map((x) => x[1])))), gain = hautJeu / avant - 1;
    const genres = l.map((s) => s.limite.genre), freq = (g) => genres.filter((x) => x === g).length;
    const raison = gain >= 0.04 ? null : freq('plafond') * 2 >= l.length ? 'plafond' : piece === 'gpu' ? 'cpu' : 'gpu';
    return { jeu, avant, bas: Math.max(avant, bas), haut: Math.max(avant, hautJeu), gain, raison };
  });
}
