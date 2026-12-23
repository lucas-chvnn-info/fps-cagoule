// Jeux installés qui ne servent plus : ceux dont on connaît la dernière partie, et qui prennent vraiment de la place.

const JOUR = 86400, GO = 1024 ** 3;

/** « 4 mois », « un an », « 2 ans » */
export function anciennete(jours) {
  const mois = Math.floor(jours / 30.44), ans = Math.floor(jours / 365.25);
  return ans >= 2 ? `${ans} ans` : ans === 1 ? 'un an' : `${mois} mois`;
}

/** `disques` : réponse de `espace_disques` ; `maintenant` en secondes. { octets, jeux: [{ nom, source, octets, depuis }] }, du plus lourd au plus léger */
export function dormeurs(disques, maintenant) {
  const jeux = disques
    .flatMap((d) => d.jeux)
    .filter((j) => j.joue && j.octets >= GO && maintenant - j.joue >= 61 * JOUR)
    .sort((a, b) => b.octets - a.octets)
    .map((j) => ({ nom: j.nom, source: j.source, octets: j.octets, depuis: anciennete((maintenant - j.joue) / JOUR) }));
  return { octets: jeux.reduce((t, j) => t + j.octets, 0), jeux };
}
