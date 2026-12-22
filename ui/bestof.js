// Best of : choisit les plus belles actions parmi les clips, d'après leurs repères de kills.

/** « 4K · Ash · Bank · pseudo (2) » → « 4K · Ash · Bank » */
export const titreMoment = (nom) => nom.replace(/\s*\(\d+\)$/, '').split(' · ').slice(0, 3).join(' · ');

/** Passages d'un clip autour des kills : deux kills à moins de 8 s font la même action */
export function actionsDuClip(c) {
  const kills = (c.marqueurs || []).filter((m) => m.genre === 'kill').sort((a, b) => a.t - b.t), l = [];
  for (const k of kills) {
    const a = l.at(-1);
    if (a && k.t - a.dernier <= 8) Object.assign(a, { dernier: k.t, kills: a.kills + 1, tetes: a.tetes + (k.headshot ? 1 : 0) });
    else l.push({ premier: k.t, dernier: k.t, kills: 1, tetes: k.headshot ? 1 : 0 });
  }
  return l.map((a) => ({
    chemin: c.chemin, clip: c, titre: titreMoment(c.nom), kills: a.kills,
    debut: Math.max(0, a.premier - 3), fin: a.dernier + 1.8,
    // Un quadruplé vaut bien plus que quatre kills séparés
    score: a.kills ** 2 + a.tetes * 0.6 + (c.favori ? 4 : 0) + (/^ACE\b/i.test(c.nom) ? 3 : 0),
  }));
}

/** Les meilleures actions qui tiennent dans `dureeMax`, rangées en crescendo : une forte pour ouvrir, la meilleure à la fin */
export function choisirMoments(clips, { depuis = 0, favoris = false, jeu = '', dureeMax = 60 } = {}) {
  const actions = clips
    .filter((c) => c.date >= depuis && (!favoris || c.favori) && (!jeu || c.jeu === jeu) && c.jeu !== 'Best of' && !/\(montage( \d+)?\)$/i.test(c.nom))
    .flatMap(actionsDuClip)
    .sort((a, b) => b.score - a.score || b.clip.date - a.clip.date);
  const pris = [];
  let total = 0;
  for (const a of actions) {
    const d = a.fin - a.debut;
    if (total + d > dureeMax) continue;
    pris.push(a);
    total += d;
  }
  const finale = pris.shift(), ouverture = pris.length > 1 ? [pris.shift()] : [];
  return finale ? [...ouverture, ...pris.reverse(), finale] : [];
}
