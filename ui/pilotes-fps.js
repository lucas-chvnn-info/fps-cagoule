// Quel pilote graphique donne le plus de FPS sur ce PC : les parties d'un même jeu, rangées par version du pilote.

import { comparables, ecart } from './effet.js';

const MIN = 3, MAX = 5;
const moy = (l) => l.reduce((t, x) => t + x, 0) / l.length;

/**
 * `sessions` : de la plus ancienne à la plus récente.
 * null s'il n'y a pas deux versions à comparer, sinon { jeu, versions: [{ version, fps, parties, actuel, meilleur }] (la plus récente d'abord), verdict, texte, revenir }.
 * verdict : 'mieux' (l'actuel l'emporte), 'moins' (une ancienne l'emporte : `revenir`), 'pareil' (l'écart peut venir du hasard)
 */
export function comparerPilotes(sessions) {
  const groupes = new Map();
  for (const s of comparables(sessions)) {
    if (!s.pilote) continue;
    // Le boost change les FPS : il ne se mélange pas
    const cle = `${s.boost ? 1 : 0}${s.jeu}`, g = groupes.get(cle) || groupes.set(cle, { jeu: s.jeu, pilotes: new Map() }).get(cle);
    if (!g.pilotes.has(s.pilote)) g.pilotes.set(s.pilote, []);
    g.pilotes.get(s.pilote).push(s);
  }
  const actuel = comparables(sessions).findLast((s) => s.pilote)?.pilote;
  const candidats = [...groupes.values()]
    .map((g) => ({ jeu: g.jeu, l: [...g.pilotes].filter(([, p]) => p.length >= MIN).map(([version, p]) => ({ version, fps: p.map((s) => s.moyenne), fin: p.at(-1).debut })) }))
    .filter((g) => g.l.length >= 2 && g.l.some((x) => x.version === actuel))
    .sort((a, b) => b.l.length - a.l.length || b.l.reduce((t, x) => t + x.fps.length, 0) - a.l.reduce((t, x) => t + x.fps.length, 0));
  if (!candidats.length) return null;
  const { jeu, l } = candidats[0];
  l.sort((a, b) => (b.version === actuel) - (a.version === actuel) || b.fin - a.fin);
  const versions = l.slice(0, MAX), [ici, ...autres] = versions;
  const juges = autres.map((x) => ({ x, e: ecart(ici.fps, x.fps) })).filter((j) => j.e.net);
  const mieux = juges.filter((j) => j.e.pct > 0).sort((a, b) => b.e.pct - a.e.pct)[0], battu = juges.filter((j) => j.e.pct < 0).sort((a, b) => a.e.pct - b.e.pct)[0];
  const [verdict, texte] = mieux ? ['moins', `Le ${mieux.x.version} donnait ${Math.round(mieux.e.pct)} % de FPS en plus : tu peux y revenir.`]
    : battu ? ['mieux', 'Ton pilote actuel est le meilleur que tu aies eu.']
    : ['pareil', 'Pas de vraie différence : garde le plus récent.'];
  const haut = mieux ? mieux.x : verdict === 'mieux' ? ici : null;
  return { jeu, verdict, texte, revenir: mieux?.x.version ?? null, versions: versions.map((x) => ({ version: x.version, fps: Math.round(moy(x.fps)), parties: x.fps.length, actuel: x === ici, meilleur: x === haut })) };
}

/** Le pilote proposé a déjà été essayé et faisait moins bien que celui en place : le jeu et le % perdu, ou null */
export function dejaMoinsBon(sessions, installe, propose) {
  let pire = null;
  const cles = new Set(comparables(sessions).map((s) => `${s.boost ? 1 : 0}${s.jeu}`));
  for (const cle of cles) {
    const de = (v) => comparables(sessions).filter((s) => s.pilote === v && `${s.boost ? 1 : 0}${s.jeu}` === cle).map((s) => s.moyenne);
    const [a, b] = [de(installe), de(propose)];
    if (a.length < MIN || b.length < MIN) continue;
    const e = ecart(a, b);
    if (e.net && e.pct < 0 && (!pire || -e.pct > pire.pct)) pire = { jeu: cle.slice(1), pct: Math.round(-e.pct) };
  }
  return pire;
}
