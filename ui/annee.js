// « Ton année de jeu » : les chiffres et le texte de chaque tableau, d'après les parties gardées par l'app.

import { serieJours } from './trophees.js';

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOMENTS = [[6, 'le matin'], [12, 'l\'après-midi'], [18, 'le soir'], [23, 'la nuit']];
const jourDe = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Numéro du jour, sans se tromper aux changements d'heure */
const numero = (d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
const premier = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0];

export const heures = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h` : `${Math.round(s / 60)} min`);

/** À partir du 10 décembre et jusqu'à fin janvier : l'année à raconter, sinon null */
export function anneeARaconter(date = new Date()) {
  if (date.getMonth() === 11 && date.getDate() >= 10) return date.getFullYear();
  return date.getMonth() === 0 ? date.getFullYear() - 1 : null;
}

/** Résumé de l'année ; null avec moins de 5 parties */
export function resumerAnnee(toutes, annee) {
  const l = toutes.filter((s) => new Date(s.debut * 1000).getFullYear() === annee).sort((a, b) => a.debut - b.debut);
  if (l.length < 5) return null;
  const parJeu = {}, parJour = new Map(), semaine = {}, moments = {};
  for (const s of l) {
    const d = new Date(s.debut * 1000), n = numero(d), h = d.getHours();
    const jeu = (parJeu[s.jeu] ||= { nom: s.jeu, secondes: 0, parties: 0 });
    jeu.secondes += s.duree_s;
    jeu.parties++;
    const j = parJour.get(n) || { n, date: jourDe(d), secondes: 0, parties: 0 };
    j.secondes += s.duree_s;
    j.parties++;
    parJour.set(n, j);
    semaine[d.getDay()] = (semaine[d.getDay()] || 0) + s.duree_s;
    const m = h < 6 || h >= 23 ? 'la nuit' : MOMENTS.findLast(([debut]) => h >= debut)[1];
    moments[m] = (moments[m] || 0) + s.duree_s;
  }
  const secondes = l.reduce((t, s) => t + s.duree_s, 0), jours = [...parJour.values()].sort((a, b) => a.n - b.n);
  // Une partie d'une minute dans un menu ne fait pas un record
  const mesurees = l.filter((s) => s.moyenne > 0 && s.duree_s >= 300);
  const record = mesurees.reduce((a, s) => (!a || s.moyenne > a.moyenne ? s : a), null);
  const chaude = l.reduce((a, s) => (s.temp_gpu > (a ?? 0) ? s.temp_gpu : a), null);
  return {
    annee, depuis: jours[0].date, secondes, parties: l.length, jours,
    jeux: Object.values(parJeu).sort((a, b) => b.secondes - a.secondes),
    grosJour: jours.reduce((a, j) => (j.secondes > a.secondes ? j : a)),
    record: record && { fps: Math.round(record.moyenne), jeu: record.jeu }, chaude, serie: serieJours(l),
    prefere: JOURS[premier(semaine)[0]], moment: premier(moments)[0],
  };
}

/** Une ville : une tour par jour. Colonnes = semaines (lundi en premier), rangs = jours. Au moins 8 semaines. */
export function ville(r) {
  const debut = r.jours[0].n, fin = r.jours.at(-1).n, lundi = (n) => n - ((n + 3) % 7);
  const semaines = Math.max(8, (lundi(fin) - lundi(debut)) / 7 + 1), depart = lundi(fin) - (semaines - 1) * 7, max = r.grosJour.secondes;
  const tours = r.jours.map((j) => ({ colonne: (lundi(j.n) - depart) / 7, rang: j.n - lundi(j.n), haut: 0.25 + (j.secondes / max) ** 0.8 * 5, gros: j === r.grosJour }));
  return { semaines, tours };
}

const date = (d, o = { day: 'numeric', month: 'long' }) => d.toLocaleDateString('fr-CH', o);

/** Les tableaux, dans l'ordre : { petit, grand, texte, vue, barres? } ; `vue` : place de la caméra */
export function tableaux(r) {
  const debutAnnee = r.depuis.getMonth() === 0 && r.depuis.getDate() <= 7, entiers = r.secondes / 86400, total = r.secondes;
  const l = [
    { petit: 'Ton année de jeu', grand: String(r.annee), texte: debutAnnee ? 'Une tour par jour joué.' : `Mesurée depuis le ${date(r.depuis)}. Une tour par jour joué.`, vue: 'large' },
    { petit: 'Tu as joué', grand: heures(total), texte: `${r.parties} parties sur ${r.jours.length} jour${r.jours.length > 1 ? 's' : ''}${entiers >= 1.5 ? `. Ça fait ${Math.round(entiers)} jours sans dormir.` : '.'}`, vue: 'rase' },
    {
      petit: r.jeux.length > 1 ? 'Ton jeu de l\'année' : 'Un seul jeu, et c\'est', grand: r.jeux[0].nom, texte: r.jeux.length > 1 ? '' : `${r.jeux[0].parties} parties.`, vue: 'cote',
      barres: r.jeux.length > 1 ? r.jeux.slice(0, 4).map((j) => ({ nom: j.nom, part: j.secondes / r.jeux[0].secondes, valeur: heures(j.secondes) })) : null,
    },
    { petit: 'Ta plus grosse journée', grand: heures(r.grosJour.secondes), texte: `Le ${date(r.grosJour.date, { weekday: 'long', day: 'numeric', month: 'long' })}, en ${r.grosJour.parties} partie${r.grosJour.parties > 1 ? 's' : ''}.`, vue: 'gros' },
  ];
  if (r.record) l.push({ petit: 'Ta partie la plus fluide', grand: `${r.record.fps} FPS`, texte: `En moyenne sur toute une partie de ${r.record.jeu}.`, vue: 'ciel' });
  l.push({ petit: 'Tu joues surtout', grand: `le ${r.prefere}`, texte: `Et plutôt ${r.moment}.${r.serie >= 3 ? ` Ta plus longue série : ${r.serie} jours d'affilée.` : ''}`, vue: 'cote' });
  l.push({ petit: 'C\'était', grand: `Ton ${r.annee}`, texte: 'Garde-le en image ou envoie-le à tes potes.', vue: 'large', fin: true });
  return l;
}
