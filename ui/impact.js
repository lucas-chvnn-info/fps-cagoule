// Ton impact dans les manches de Rainbow Six : manches utiles, premier sang, morts vengées, clutchs.

/** manches : r6_lieux ; camp : '' | 'attaque' | 'defense'. Rien sous 10 manches : les pourcentages ne voudraient rien dire. */
export function impact(manches, camp = '') {
  const l = manches.filter((m) => m.faits && (!camp || m.attaque === (camp === 'attaque'))).map((m) => m.faits), n = l.length;
  if (n < 10) return null;
  const compte = (f) => l.filter(f).length, morts = compte((f) => f.mort), clutchs = l.filter((f) => f.clutch), gagnes = clutchs.filter((f) => f.gagnee);
  return {
    manches: n,
    utiles: compte((f) => f.kills || !f.mort || f.vengee) / n,
    survie: 1 - morts / n,
    kills: l.reduce((t, f) => t + f.kills, 0) / n,
    premier: { faits: compte((f) => f.premier === true), subis: compte((f) => f.premier === false) },
    vengees: { n: compte((f) => f.vengee), morts }, venges: l.reduce((t, f) => t + f.venges, 0),
    clutchs: { gagnes: gagnes.length, total: clutchs.length, record: Math.max(0, ...gagnes.map((f) => f.clutch)) },
  };
}
/** Un seul conseil, le plus net ; rien si aucun chiffre ne se détache */
export function conseilImpact(i) {
  if (!i || i.manches < 25) return null;
  const { faits, subis } = i.premier;
  if (subis >= 6 && subis > faits * 1.5) return 'Tu tombes souvent en premier : laisse passer un coéquipier ou un drone avant d\'entrer.';
  if (i.vengees.morts >= 20 && i.vengees.n / i.vengees.morts < 0.15) return 'Tes morts sont rarement vengées : reste assez près d\'un coéquipier pour qu\'il puisse tirer derrière toi.';
  if (faits >= 6 && faits > subis * 1.5) return 'Tu ouvres très bien les manches : prends les premiers duels.';
  if (i.survie < 0.2) return 'Tu survis à peu de manches : une fois ton kill fait, change de place.';
  return null;
}
