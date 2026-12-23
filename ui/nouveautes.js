// Nouveautés à montrer après une mise à jour : celles de toutes les versions manquées, dans l'ordre.

const rang = (v) => String(v).split('.').reduce((t, n) => t * 1000 + (Number(n) || 0), 0);

/** `toutes` : { '0.38.0': [{ titre, … }] } ; `vue` : dernière version ouverte (null : inconnue, on montre l'actuelle seule) */
export function nouveautesManquees(toutes, vue, actuelle) {
  return Object.keys(toutes)
    .filter((v) => (vue ? rang(v) > rang(vue) && rang(v) <= rang(actuelle) : v === actuelle))
    .sort((a, b) => rang(a) - rang(b))
    .flatMap((version) => toutes[version].map((e) => ({ ...e, version })));
}

/** Pour le résumé : `grandes` (marquées, 6 au plus, `premiere` en tête, puis les `phare` si beaucoup de versions ont été sautées, puis les plus récentes) et `autres` (les plus récentes d'abord) */
export function trierNouveautes(liste, max = 6) {
  const l = [...liste].reverse(), marquees = l.filter((e) => e.grande), beaucoup = marquees.length > max * 2;
  const poids = (e) => (e.premiere ? 2 : beaucoup && e.phare ? 1 : 0), grandes = marquees.sort((a, b) => poids(b) - poids(a)).slice(0, max);
  // Sans nouveauté marquée, les plus récentes en tiennent lieu
  if (!grandes.length) grandes.push(...l.slice(0, 3));
  return { grandes, autres: l.filter((e) => !grandes.includes(e)) };
}
