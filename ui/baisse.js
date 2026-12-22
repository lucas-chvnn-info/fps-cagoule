// Baisse de FPS dans un jeu : les dernières parties contre celles d'avant, et ce qui a changé entre les deux.

import { comparables, ecart } from './effet.js';

const SEUIL = -8, JOURS = 14, moy = (l) => (l.length ? l.reduce((t, x) => t + x, 0) / l.length : null);
/** Présent dans la plupart des parties d'une liste */
const surtout = (l, f) => l.length > 0 && l.filter(f).length > l.length / 2;

/** Ce qui a changé au moment de la baisse, du plus parlant au moins parlant. null : rien de visible */
function cause(avant, apres, journal) {
  const pa = avant.findLast((s) => s.pilote)?.pilote, pb = apres.find((s) => s.pilote)?.pilote;
  const ta = moy(avant.filter((s) => s.temp_gpu).map((s) => s.temp_gpu)), tb = moy(apres.filter((s) => s.temp_gpu).map((s) => s.temp_gpu));
  const genre = (g) => (s) => s.limite?.genre === g;
  if (surtout(apres, genre('chaleur')) && !surtout(avant, genre('chaleur'))) return { genre: 'chaleur', temp: Math.round(tb) || null };
  if (surtout(apres, genre('plafond')) && !surtout(avant, genre('plafond'))) return { genre: 'plafond', fps: apres.find((s) => s.limite?.plafond)?.limite.plafond ?? null };
  if (surtout(apres, (s) => s.limite?.vram >= 97) && !surtout(avant, (s) => s.limite?.vram >= 97)) return { genre: 'vram' };
  // Programme de fond nouveau ou bien plus gourmand ; seulement si les parties d'avant ont aussi été mesurées
  const mesurees = avant.filter((s) => s.fond);
  if (mesurees.length) {
    const part = (l, nom) => moy(l.map((s) => s.fond?.find((f) => f.nom === nom)?.cpu || 0));
    const gros = [...new Set(apres.flatMap((s) => (s.fond || []).filter((f) => !f.fixe).map((f) => f.nom)))]
      .map((nom) => ({ nom, cpu: part(apres, nom), plus: part(apres, nom) - part(mesurees, nom) })).sort((x, y) => y.plus - x.plus)[0];
    if (gros?.plus >= 3) return { genre: 'fond', nom: gros.nom, cpu: gros.cpu };
  }
  if (pa && pb && pa !== pb) return { genre: 'pilote', avant: pa, apres: pb };
  const chg = journal.filter((c) => c.date >= avant.at(-1).debut && c.date <= apres[0].debut).at(-1);
  if (chg) return { genre: chg.genre, ids: chg.ids };
  if (ta && tb - ta >= 8) return { genre: 'temperature', temp: Math.round(tb), plus: Math.round(tb - ta) };
  return null;
}

/**
 * La plus forte baisse encore en cours, ou null. `sessions` du plus ancien au plus récent, `maintenant` en secondes.
 * Exigeant exprès : au moins 3 parties de chaque côté, 8 % de moins, hasard écarté, et aucune des parties récentes au niveau d'avant.
 */
export function baisse(sessions, journal = [], maintenant = Date.now() / 1000) {
  const groupes = {};
  for (const s of comparables(sessions)) (groupes[`${s.boost ? 1 : 0}${s.jeu}`] ??= []).push(s);
  let pire = null;
  for (const l of Object.values(groupes)) {
    for (let i = l.length - 3; i >= 3 && l.length - i <= 10; i--) {
      if (maintenant - l[i].debut > JOURS * 86400) break;
      const avant = l.slice(Math.max(0, i - 10), i), apres = l.slice(i), f = (x) => x.map((s) => s.moyenne), e = ecart(f(avant), f(apres)), niveau = moy(f(avant));
      if (!e?.net || e.pct > SEUIL || apres.some((s) => s.moyenne > niveau * 0.96)) continue;
      if (!pire || e.pct < pire.pct) pire = { jeu: l[i].jeu, pct: e.pct, depuis: l[i].debut, avant: Math.round(niveau), apres: Math.round(moy(f(apres))), cause: cause(avant, apres, journal) };
    }
  }
  return pire;
}
