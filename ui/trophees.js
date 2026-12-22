// Trophées : calculés à partir de ce que l'app connaît déjà (parties, clips, Rainbow Six, optimisations). Rien n'est envoyé.

export const NIVEAUX = ['Bronze', 'Argent', 'Or', 'Diamant'];
const CROIX = '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>';

/** Jours de jeu à la suite, au mieux (dates locales) */
export function serieJours(sessions) {
  const jour = (s) => { const d = new Date(s.debut * 1000); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
  const l = [...new Set(sessions.map(jour))].sort((a, b) => a - b);
  let mieux = 0, n = 0;
  l.forEach((j, i) => { n = i && j === l[i - 1] + 1 ? n + 1 : 1; mieux = Math.max(mieux, n); });
  return mieux;
}
const genre = (c) => (/^ACE\b/i.test(c.nom || '') ? 5 : Number(/^(\d)K\b/i.exec(c.nom || '')?.[1]) || 0);
const vraies = (d) => d.sessions.filter((s) => s.duree_s >= 300);

/** forme : nombre de côtés de la médaille ; source : donnée qui peut manquer un moment ; r6 : demande le suivi Rainbow Six ; mesure(d) → valeur atteinte */
export const TROPHEES = [
  { id: 'heures', titre: 'Vétéran', texte: 'Heures de jeu avec FPS Cagoule', unite: 'h', paliers: [10, 50, 150, 500], forme: 64, icone: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2.2"/>', mesure: (d) => Math.floor(d.sessions.reduce((t, s) => t + s.duree_s, 0) / 3600) },
  { id: 'serie', titre: 'En feu', texte: 'Jours de jeu à la suite', unite: 'jours', paliers: [3, 7, 14, 30], forme: 5, icone: '<path d="M12 3c1 4 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2 1-3.3 2-4.3.3 1.6 1 2.3 1.8 2.6C10.5 8.5 11 5.5 12 3z"/>', mesure: (d) => serieJours(d.sessions) },
  { id: 'nuit', titre: 'Oiseau de nuit', texte: 'Parties lancées entre minuit et 5 h', unite: 'parties', paliers: [1, 10, 30, 100], forme: 64, icone: '<path d="M19 14.500A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.500z"/>', mesure: (d) => vraies(d).filter((s) => new Date(s.debut * 1000).getHours() < 5).length },
  { id: 'fluide', titre: 'Fluide', texte: 'Meilleure moyenne de FPS sur une partie', unite: 'FPS', paliers: [120, 200, 300, 400], forme: 6, icone: '<path d="M13 2.500L5 14h6l-1 7.500L18.5 10h-6z"/>', mesure: (d) => Math.round(Math.max(0, ...vraies(d).map((s) => s.moyenne || 0))) },
  { id: 'stable', titre: 'Sans accroc', texte: 'Parties très stables (1 % low au-dessus de 70 % de la moyenne)', unite: 'parties', paliers: [5, 25, 75, 200], forme: 6, icone: '<path d="M3 13c2.5-3 4-3 6 0s3.5 3 6 0 4-3 6 0M3 18h18M3 7h18"/>', mesure: (d) => vraies(d).filter((s) => s.moyenne > 0 && s.low1 / s.moyenne >= 0.7).length },
  { id: 'jeux', titre: 'Touche-à-tout', texte: 'Jeux différents joués', unite: 'jeux', paliers: [2, 5, 10, 20], forme: 8, icone: '<path d="M7 8.500h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.800L14 13.500h-4l-1.6 1.800A3 3 0 0 1 3 13.500v-1a4 4 0 0 1 4-4z"/>', mesure: (d) => new Set(vraies(d).map((s) => s.jeu)).size },
  { id: 'clips', source: 'clips', titre: 'Réalisateur', texte: 'Clips dans ta collection', unite: 'clips', paliers: [10, 50, 200, 500], forme: 8, icone: '<rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="M15.5 11l5.5-3v8l-5.5-3z"/>', mesure: (d) => d.clips.length },
  { id: 'ace', source: 'clips', titre: 'Ace', texte: 'Clips où tu as éliminé toute l\'équipe', unite: 'aces', paliers: [1, 5, 15, 40], forme: 5, icone: '<path d="M12 3l2.7 5.7 6.1.8-4.5 4.3 1.2 6.200L12 17l-5.5 3 1.2-6.200L3.2 9.500l6.1-.8z"/>', mesure: (d) => d.clips.filter((c) => genre(c) === 5).length },
  { id: 'multi', source: 'clips', titre: 'Série noire', texte: 'Clips avec au moins 3 kills', unite: 'clips', paliers: [3, 20, 75, 200], forme: 6, icone: CROIX, mesure: (d) => d.clips.filter((c) => genre(c) >= 3).length },
  { id: 'coeur', source: 'clips', titre: 'Coup de cœur', texte: 'Clips favoris', unite: 'favoris', paliers: [1, 10, 30, 100], forme: 64, icone: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.3 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>', mesure: (d) => d.clips.filter((c) => c.favori).length },
  { id: 'optimise', titre: 'Mécano', texte: 'Optimisations actives', unite: 'actives', paliers: [10, 25, 40, 55], forme: 8, icone: '<path d="M14.5 6.500a4 4 0 0 0-5.3 5L3.5 17.200l3.3 3.3 5.7-5.700a4 4 0 0 0 5-5.300l-2.5 2.5-2.7-.3-.3-2.700z"/>', mesure: (d) => d.optimisations },
  { id: 'score', source: 'score', titre: 'PC au top', texte: 'Score de santé du PC', unite: '/ 100', paliers: [70, 80, 90, 100], forme: 6, icone: '<path d="M12 3l7.5 3v5.500c0 4.7-3.2 7.8-7.5 9.5-4.3-1.7-7.5-4.8-7.5-9.500V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>', mesure: (d) => d.score || 0 },
  { id: 'victoires', r6: true, titre: 'Vainqueur', texte: 'Parties de Rainbow Six gagnées', unite: 'victoires', paliers: [10, 50, 150, 400], forme: 64, icone: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5.500H3.800c0 3 1.2 4.7 3.7 5M17 5.500h3.200c0 3-1.2 4.7-3.7 5M12 14v3.500M8.5 20h7"/>', mesure: (d) => d.r6.gagnees },
  { id: 'kills', r6: true, titre: 'Chasseur', texte: 'Éliminations dans Rainbow Six', unite: 'kills', paliers: [100, 500, 2000, 5000], forme: 5, icone: '<path d="M12 3.500a7.5 7.5 0 0 0-4.5 13.500v3h9v-3A7.5 7.5 0 0 0 12 3.500z"/><circle cx="9" cy="11.5" r="1.3"/><circle cx="15" cy="11.5" r="1.3"/><path d="M12 14v1.5"/>', mesure: (d) => d.r6.kills },
  { id: 'maps', r6: true, titre: 'Maître des lieux', texte: 'Maps où tu gagnes plus d\'une fois sur deux (5 parties au moins)', unite: 'maps', paliers: [1, 3, 6, 10], forme: 8, icone: '<path d="M4 6l5.3-2 5.4 2L20 4v14l-5.3 2-5.4-2L4 20zM9.3 4v14M14.7 6v14"/>', mesure: (d) => d.r6.maps },
  { id: 'operateurs', r6: true, titre: 'Caméléon', texte: 'Opérateurs différents joués', unite: 'opérateurs', paliers: [5, 20, 40, 60], forme: 6, icone: '<circle cx="9" cy="8.5" r="3.5"/><path d="M3 19.500c.5-4 3-6 6-6s5.5 2 6 6M15.5 5.300a3.5 3.5 0 0 1 0 6.400M17.5 14c2 .8 3.2 2.7 3.5 5.5"/>', mesure: (d) => d.r6.operateurs },
  { id: 'clutch', r6: true, titre: 'Sang-froid', texte: 'Manches gagnées en étant le dernier en vie', unite: 'clutchs', paliers: [1, 5, 15, 40], forme: 5, icone: '<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/>', mesure: (d) => d.r6.clutchs || 0 },
  { id: 'ouvreur', r6: true, titre: 'Premier sang', texte: 'Manches où tu as fait le premier kill', unite: 'manches', paliers: [5, 30, 120, 400], forme: 64, icone: '<path d="M12 3.5s6 6.7 6 11a6 6 0 0 1-12 0c0-4.3 6-11 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>', mesure: (d) => d.r6.premiers || 0 },
];

/** État de chaque trophée. d : { sessions, clips, optimisations, score, r6 | null } ; niveau 0 = pas encore gagné, 4 = diamant */
export function calculer(d) {
  const x = { sessions: d.sessions || [], clips: d.clips || [], optimisations: d.optimisations || 0, score: d.score || 0, r6: d.r6 || null };
  return TROPHEES.map((t) => {
    const ferme = !!t.r6 && !x.r6, valeur = ferme ? 0 : Number(t.mesure(x)) || 0, niveau = t.paliers.filter((p) => valeur >= p).length;
    const prochain = t.paliers[niveau] ?? null, avant = niveau ? t.paliers[niveau - 1] : 0;
    // Source vide : clips sur un serveur éteint, score pas encore calculé… on ne conclut rien
    const inconnu = ferme || (t.source === 'clips' && !x.clips.length) || (t.source === 'score' && !x.score);
    return { ...t, ferme, inconnu, valeur, niveau, prochain, progres: prochain == null ? 1 : Math.min(1, Math.max(0, (valeur - avant) / (prochain - avant))) };
  });
}
/** Résumé des bilans Rainbow Six de tous les comptes ; `manches` : r6_lieux de ces comptes */
export function resumerR6(bilans, manches = []) {
  const b = bilans.filter((x) => x?.parties), maps = {}, ops = new Set();
  if (!b.length) return null;
  for (const x of b) {
    for (const m of x.maps || []) { const l = (maps[m.nom] ??= { g: 0, c: 0, k: 0 }); l.g += m.gagnees || 0; l.c += m.connues ?? m.jouees ?? 0; l.k += m.kills || 0; }
    for (const o of x.operateurs || []) ops.add(o.nom);
  }
  const l = Object.values(maps), s = (k) => l.reduce((t, m) => t + m[k], 0);
  return { gagnees: s('g'), kills: s('k'), maps: l.filter((m) => m.c >= 5 && m.g / m.c > 0.5).length, operateurs: ops.size,
    clutchs: manches.filter((m) => m.faits?.clutch && m.faits.gagnee).length, premiers: manches.filter((m) => m.faits?.premier === true).length };
}
/** Compare aux niveaux déjà vus : { nouveaux: [...], vus } ; un niveau gagné reste gagné même si un clip est supprimé */
export function comparer(etat, vus) {
  const suite = { ...(vus || {}) }, nouveaux = [];
  for (const t of etat) {
    const avant = suite[t.id] || 0;
    // Vu pour la première fois (trophée ajouté par une mise à jour, clips enfin lus) : rangé sans annonce
    if (!t.inconnu && !(t.id in suite)) suite[t.id] = t.niveau;
    else if (t.niveau > avant) { nouveaux.push(t); suite[t.id] = t.niveau; } else if (avant > t.niveau) { t.niveau = avant; t.prochain = t.paliers[avant] ?? null; t.progres = t.prochain == null ? 1 : Math.min(1, t.valeur / t.prochain); }
  }
  return { nouveaux, vus: suite };
}
