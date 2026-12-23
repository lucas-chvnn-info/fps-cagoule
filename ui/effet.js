// Effet réel d'un changement sur les FPS : parties d'avant contre parties d'après, avec un test pour écarter le hasard.

const MIN = 3, MAX = 10;
const moy = (l) => l.reduce((t, x) => t + x, 0) / l.length;
const variance = (l) => { const m = moy(l); return l.reduce((t, x) => t + (x - m) ** 2, 0) / (l.length - 1); };

/** Écart en % entre deux listes de FPS moyens. `net` : trop grand pour être dû au hasard (test de Welch à 95 %) */
export function ecart(avant, apres) {
  if (avant.length < MIN || apres.length < MIN) return null;
  const a = moy(avant), b = moy(apres), va = variance(avant) / avant.length, vb = variance(apres) / apres.length, e = Math.sqrt(va + vb);
  const pct = (b / a - 1) * 100;
  const dl = e ? (va + vb) ** 2 / (va ** 2 / (avant.length - 1) + vb ** 2 / (apres.length - 1)) : Infinity;
  // Seuil de Student à 95 % selon le nombre de parties (approché)
  const seuil = 1.96 + 2.4 / dl + 3 / dl ** 2;
  return { pct, net: Math.abs(pct) >= 2 && Math.abs(b - a) > seuil * e };
}

/** Parties qui se comparent : assez longues et mesurées */
export const comparables = (sessions) => sessions.filter((s) => s.moyenne > 0 && s.duree_s >= 300);

/**
 * Effet de chaque changement, du plus récent au plus ancien. `sessions` et `journal` triés du plus ancien au plus récent.
 * Des changements sans partie entre eux ne peuvent pas être séparés : ils sont regroupés.
 */
export function effets(sessions, journal) {
  const l = comparables(sessions), evts = journal.map((c) => ({ ...c }));
  l.forEach((s, i) => {
    for (const genre of ['pilote', 'windows']) {
      const p = l.slice(0, i).findLast((x) => x[genre])?.[genre];
      if (s[genre] && p && p !== s[genre]) evts.push({ date: s.debut, genre, ids: [p, s[genre]] });
    }
  });
  evts.sort((a, b) => a.date - b.date);
  const groupes = [];
  for (const e of evts) {
    const g = groupes.at(-1);
    if (g && !l.some((s) => s.debut >= g.fin && s.debut < e.date)) { g.quoi.push(e); g.fin = e.date; } else groupes.push({ debut: e.date, fin: e.date, quoi: [e] });
  }
  return groupes.map((g, i) => {
    const avant = l.filter((s) => s.debut < g.debut && s.debut >= (groupes[i - 1]?.fin ?? 0)), apres = l.filter((s) => s.debut >= g.fin && s.debut < (groupes[i + 1]?.debut ?? Infinity));
    // Un jeu et un état du boost à la fois ; on garde celui qui a le plus de parties des deux côtés
    const cles = [...new Set([...avant, ...apres].map((s) => `${s.boost ? 1 : 0}${s.jeu}`))].map((c) => {
      const f = (x) => x.filter((s) => `${s.boost ? 1 : 0}${s.jeu}` === c).map((s) => s.moyenne);
      return { jeu: c.slice(1), avant: f(avant).slice(-MAX), apres: f(apres).slice(0, MAX) };
    }).sort((x, y) => Math.min(y.avant.length, y.apres.length) - Math.min(x.avant.length, x.apres.length) || y.avant.length + y.apres.length - x.avant.length - x.apres.length);
    const c = cles[0];
    return { date: g.fin, quoi: g.quoi, jeu: c?.jeu || null, avant: c?.avant || [], apres: c?.apres || [], dernier: i === groupes.length - 1, effet: c ? ecart(c.avant, c.apres) : null, manque: Math.max(0, MIN - (c?.apres.length || 0)) };
  }).reverse();
}
