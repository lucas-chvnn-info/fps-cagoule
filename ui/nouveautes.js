// Nouveautés à montrer après une mise à jour : celles de toutes les versions manquées, dans l'ordre.

const rang = (v) => String(v).split('.').reduce((t, n) => t * 1000 + (Number(n) || 0), 0);

/** `toutes` : { '0.38.0': [{ titre, … }] } ; `vue` : dernière version ouverte (null : inconnue, on montre l'actuelle seule) */
export function nouveautesManquees(toutes, vue, actuelle) {
  return Object.keys(toutes)
    .filter((v) => (vue ? rang(v) > rang(vue) && rang(v) <= rang(actuelle) : v === actuelle))
    .sort((a, b) => rang(a) - rang(b))
    .flatMap((version) => toutes[version].map((e) => ({ ...e, version })));
}
