// Diagnostic à copier : ce qui a échoué ou traîné dans l'app. Chargé en premier, pour suivre toutes les commandes.
// Rien n'est envoyé : le texte part seulement si on le colle quelque part.

import { LECTURES, patient } from './relance.js';

const MAX = 40, LENTE_MS = 3000, PERDUE_MS = 20000;

/** Sans nom d'utilisateur Windows, ni adresse réseau (celle du téléphone est secrète), ni adresse mail */
export const masquer = (t) => String(t)
  .replace(/https?:\/\/\d[\w.:-]*(\/\S*)?/g, '<adresse>')
  .replace(/([a-z]:[\\/]+users[\\/]+)[^\\/"'\n:]+/gi, '$1<moi>')
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<mail>')
  .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '<ip>');

/** Suivi des commandes et des erreurs. `maintenant` : horloge en ms */
export function suivre(maintenant, anciennes = [], garder = () => {}) {
  const erreurs = anciennes.slice(-MAX), lentes = new Map(), enCours = new Map(), durees = new Map(), relances = new Map();
  let n = 0;
  const noter = (quoi, message) => {
    const texte = `${quoi} : ${masquer(message).slice(0, 400)}`, d = erreurs.at(-1);
    // La même erreur en boucle ne chasse pas les autres
    if (d?.texte === texte) { d.fois++; d.t = Date.now(); } else erreurs.push({ t: Date.now(), texte, fois: 1 });
    if (erreurs.length > MAX) erreurs.shift();
    garder(erreurs);
  };
  return {
    erreurs, noter,
    envelopper: (invoke) => (commande, ...reste) => {
      const id = ++n, debut = maintenant();
      enCours.set(id, { commande, debut });
      const fini = () => { enCours.delete(id); const ms = maintenant() - debut; durees.set(commande, Math.round(ms)); if (ms >= LENTE_MS) lentes.set(commande, Math.max(ms, lentes.get(commande) || 0)); };
      const demander = () => invoke(commande, ...reste);
      const p = LECTURES.has(commande) ? patient(demander, () => relances.set(commande, (relances.get(commande) || 0) + 1)) : demander();
      p.then(fini, (e) => { fini(); noter(commande, e?.message || e); });
      return p;
    },
    durees, relances: () => [...relances], attend: () => enCours.size,
    lentes: () => [...lentes].sort((a, b) => b[1] - a[1]).slice(0, 10),
    perdues: () => [...enCours.values()].map((x) => [x.commande, maintenant() - x.debut]).filter((x) => x[1] >= PERDUE_MS),
  };
}

const s = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
/** Le texte à coller. `sections` : [titre, lignes] ; une section vide n'apparaît pas */
export function rediger(sections) {
  return sections.filter(([, l]) => l.length).map(([titre, l]) => `## ${titre}\n${l.map((x) => `- ${masquer(x)}`).join('\n')}`).join('\n\n');
}
export const lignesSuivi = (j) => [
  ['Erreurs', j.erreurs.map((e) => `${new Date(e.t).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'medium' })} ${e.texte}${e.fois > 1 ? ` (${e.fois} fois)` : ''}`)],
  ['Sans réponse', j.perdues().map(([c, ms]) => `${c} depuis ${s(ms)}`)],
  ['Redemandé', (j.relances?.() || []).map(([c, n]) => `${c} : ${n} fois`)],
  ['Lent', j.lentes().map(([c, ms]) => `${c} : ${s(ms)}`)],
];

export let suivi = null;
if (typeof window !== 'undefined' && window.__TAURI__) {
  let avant = [];
  try { avant = JSON.parse(localStorage.getItem('erreurs')) || []; } catch { /* première fois */ }
  suivi = suivre(() => performance.now(), avant, (l) => { try { localStorage.setItem('erreurs', JSON.stringify(l)); } catch { /* plein */ } });
  addEventListener('error', (e) => e.message && suivi.noter('interface', `${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
  addEventListener('unhandledrejection', (e) => suivi.noter('interface', `promesse : ${e.reason?.stack?.split('\n').slice(0, 2).join(' ') || e.reason}`));
  const t = window.__TAURI__;
  // L'objet du moteur est figé : on le remplace en entier par une copie
  try { t.core = { ...t.core, invoke: suivi.envelopper(t.core.invoke) }; } catch { /* sans suivi des commandes, l'app marche pareil */ }
}
