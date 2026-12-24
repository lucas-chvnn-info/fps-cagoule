// Machine à remonter le temps (sans affichage) : ce qui a changé jour par jour, et ce qu'il faut défaire pour revenir à un jour.

import { comparables } from './effet.js';

const cleJour = (date) => { const d = new Date(date * 1000); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

/** L'optimisation `id` était-elle activée par l'app à la date `fin` ? null : l'app n'y a jamais touché */
function etaitActif(journal, id, fin) {
  const l = journal.filter((c) => c.genre !== 'overclocking' && c.ids.includes(id));
  if (!l.length) return null;
  const avant = l.findLast((c) => c.date <= fin);
  // Rien avant cette date : le premier geste d'après dit dans quel état elle était
  return avant ? avant.genre === 'optimisations' : l[0].genre === 'annulations';
}

/**
 * Ce qu'il faut faire pour retrouver les optimisations telles qu'elles étaient à `fin`.
 * Une optimisation risquée n'est jamais remise d'ici : elle est seulement signalée dans `risquees`.
 */
export function pourRevenir(journal, tweaks, fin) {
  const r = { annuler: [], remettre: [], risquees: [], oc: journal.some((c) => c.genre === 'overclocking' && c.date > fin) };
  for (const t of tweaks) {
    const avant = etaitActif(journal, t.id, fin);
    if (avant === false && t.annulable) r.annuler.push(t.id);
    else if (avant && !t.actif && !t.attente && t.disponible) (t.niveau === 'risque' ? r.risquees : r.remettre).push(t.id);
  }
  return r;
}

/** FPS moyens du jeu le plus joué entre deux dates */
function fpsEntre(sessions, debut, fin) {
  const jeux = new Map();
  for (const s of comparables(sessions)) if (s.debut >= debut && s.debut < fin) jeux.set(s.jeu, [...(jeux.get(s.jeu) || []), s.moyenne]);
  const [jeu, l] = [...jeux].sort((a, b) => b[1].length - a[1].length)[0] || [];
  return jeu ? { jeu, moyenne: Math.round(l.reduce((t, x) => t + x, 0) / l.length), parties: l.length } : null;
}

/**
 * Une étape par jour où quelque chose a changé, de la plus récente à la plus ancienne, puis « avant tout ça ».
 * `journal` et `sessions` sont triés du plus ancien au plus récent.
 */
export function etapes(journal, sessions, tweaks) {
  if (!journal.some((x) => x.genre !== 'reparations')) return [];
  const titre = (id) => tweaks.find((t) => t.id === id)?.titre || id, jours = [];
  for (const c of journal.filter((x) => x.genre !== 'reparations')) {
    const cle = cleJour(c.date);
    if (jours.at(-1)?.cle !== cle) jours.push({ cle, debut: c.date, changements: [] });
    Object.assign(jours.at(-1), { fin: c.date }).changements.push(c);
  }
  const l = jours.map((j, i) => {
    // Le dernier geste de la journée compte : activé puis annulé le même jour ne montre que « annulé »
    const etat = new Map();
    let oc = null;
    for (const c of j.changements) c.genre === 'overclocking' ? (oc = c.ids[0]) : c.ids.forEach((id) => etat.set(id, c.genre));
    const noms = (g) => [...etat].filter(([, x]) => x === g).map(([id]) => titre(id));
    return { date: j.fin, plus: noms('optimisations'), moins: noms('annulations'), oc, fps: fpsEntre(sessions, j.fin, jours[i + 1]?.debut ?? Infinity), revenir: pourRevenir(journal, tweaks, j.fin) };
  });
  l.unshift({ date: null, plus: [], moins: [], oc: null, fps: fpsEntre(sessions, 0, jours[0].debut), revenir: pourRevenir(journal, tweaks, jours[0].debut - 1) });
  return l.reverse();
}
