// Trophées : calculés à partir de ce que l'app connaît déjà (parties, optimisations). Rien n'est envoyé.

export const NIVEAUX = ['Bronze', 'Argent', 'Or', 'Diamant'];

/** Jours de jeu à la suite, au mieux (dates locales) */
export function serieJours(sessions) {
  const jour = (s) => { const d = new Date(s.debut * 1000); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
  const l = [...new Set(sessions.map(jour))].sort((a, b) => a - b);
  let mieux = 0, n = 0;
  l.forEach((j, i) => { n = i && j === l[i - 1] + 1 ? n + 1 : 1; mieux = Math.max(mieux, n); });
  return mieux;
}
const vraies = (d) => d.sessions.filter((s) => s.duree_s >= 300);

/** forme : nombre de côtés de la médaille ; source : donnée qui peut manquer un moment ; mesure(d) → valeur atteinte */
export const TROPHEES = [
  { id: 'heures', titre: 'Vétéran', texte: 'Heures de jeu avec FPS Cagoule', unite: 'h', paliers: [10, 50, 150, 500], forme: 64, icone: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2.2"/>', mesure: (d) => Math.floor(d.sessions.reduce((t, s) => t + s.duree_s, 0) / 3600) },
  { id: 'serie', titre: 'En feu', texte: 'Jours de jeu à la suite', unite: 'jours', paliers: [3, 7, 14, 30], forme: 5, icone: '<path d="M12 3c1 4 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2 1-3.3 2-4.3.3 1.6 1 2.3 1.8 2.6C10.5 8.5 11 5.5 12 3z"/>', mesure: (d) => serieJours(d.sessions) },
  { id: 'nuit', titre: 'Oiseau de nuit', texte: 'Parties lancées entre minuit et 5 h', unite: 'parties', paliers: [1, 10, 30, 100], forme: 64, icone: '<path d="M19 14.500A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.500z"/>', mesure: (d) => vraies(d).filter((s) => new Date(s.debut * 1000).getHours() < 5).length },
  { id: 'fluide', titre: 'Fluide', texte: 'Meilleure moyenne de FPS sur une partie', unite: 'FPS', paliers: [120, 200, 300, 400], forme: 6, icone: '<path d="M13 2.500L5 14h6l-1 7.500L18.5 10h-6z"/>', mesure: (d) => Math.round(Math.max(0, ...vraies(d).map((s) => s.moyenne || 0))) },
  { id: 'stable', titre: 'Sans accroc', texte: 'Parties très stables (1 % low au-dessus de 70 % de la moyenne)', unite: 'parties', paliers: [5, 25, 75, 200], forme: 6, icone: '<path d="M3 13c2.5-3 4-3 6 0s3.5 3 6 0 4-3 6 0M3 18h18M3 7h18"/>', mesure: (d) => vraies(d).filter((s) => s.moyenne > 0 && s.low1 / s.moyenne >= 0.7).length },
  { id: 'jeux', titre: 'Touche-à-tout', texte: 'Jeux différents joués', unite: 'jeux', paliers: [2, 5, 10, 20], forme: 8, icone: '<path d="M7 8.500h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.800L14 13.500h-4l-1.6 1.800A3 3 0 0 1 3 13.500v-1a4 4 0 0 1 4-4z"/>', mesure: (d) => new Set(vraies(d).map((s) => s.jeu)).size },
  { id: 'optimise', titre: 'Mécano', texte: 'Optimisations actives', unite: 'actives', paliers: [10, 25, 40, 55], forme: 8, icone: '<path d="M14.5 6.500a4 4 0 0 0-5.3 5L3.5 17.200l3.3 3.3 5.7-5.700a4 4 0 0 0 5-5.300l-2.5 2.5-2.7-.3-.3-2.700z"/>', mesure: (d) => d.optimisations },
  { id: 'score', source: 'score', titre: 'PC au top', texte: 'Score de santé du PC', unite: '/ 100', paliers: [70, 80, 90, 100], forme: 6, icone: '<path d="M12 3l7.5 3v5.500c0 4.7-3.2 7.8-7.5 9.5-4.3-1.7-7.5-4.8-7.5-9.500V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>', mesure: (d) => d.score || 0 },
];

/** État de chaque trophée. d : { sessions, optimisations, score } ; niveau 0 = pas encore gagné, 4 = diamant */
export function calculer(d) {
  const x = { sessions: d.sessions || [], optimisations: d.optimisations || 0, score: d.score || 0 };
  return TROPHEES.map((t) => {
    const valeur = Number(t.mesure(x)) || 0, niveau = t.paliers.filter((p) => valeur >= p).length;
    const prochain = t.paliers[niveau] ?? null, avant = niveau ? t.paliers[niveau - 1] : 0;
    // Score pas encore calculé : on ne conclut rien
    const inconnu = t.source === 'score' && !x.score;
    return { ...t, inconnu, valeur, niveau, prochain, progres: prochain == null ? 1 : Math.min(1, Math.max(0, (valeur - avant) / (prochain - avant))) };
  });
}
/** Compare aux niveaux déjà vus : { nouveaux: [...], vus } ; un niveau gagné reste gagné même si la valeur baisse */
export function comparer(etat, vus) {
  const suite = { ...(vus || {}) }, nouveaux = [];
  for (const t of etat) {
    const avant = suite[t.id] || 0;
    // Vu pour la première fois (trophée ajouté par une mise à jour, score enfin calculé) : rangé sans annonce
    if (!t.inconnu && !(t.id in suite)) suite[t.id] = t.niveau;
    else if (t.niveau > avant) { nouveaux.push(t); suite[t.id] = t.niveau; } else if (avant > t.niveau) { t.niveau = avant; t.prochain = t.paliers[avant] ?? null; t.progres = t.prochain == null ? 1 : Math.min(1, t.valeur / t.prochain); }
  }
  return { nouveaux, vus: suite };
}
