// Éteindre le PC tout seul : le choix, le suivi en direct et le compte à rebours. Tout se passe côté moteur (veilleur.rs) :
// fermer cette fenêtre n'annule rien.

const $ = (q) => document.querySelector(q);

const TAILLES = [[1e9, 'Go'], [1e6, 'Mo'], [1e3, 'Ko']];
/** Octets en clair : 45 Mo, 3,2 Go */
export function taille(o) {
  const [d, u] = TAILLES.find(([d]) => o >= d) ?? TAILLES[2];
  const v = o / d;
  return `${v.toLocaleString('fr-CH', { maximumFractionDigits: v < 10 && u !== 'Ko' ? 1 : 0 })} ${u}`;
}
/** 5400 → « 1 h 30 », 95 → « 1:35 » */
export function duree(s) {
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** Ce qu'affiche l'anneau : { valeur, detail, part (0 à 1, ou null : anneau qui tourne) } */
export function resumer(v, total = 0) {
  if (v.phase === 'compte') return { valeur: String(v.reste_s), detail: 'Le PC s\'éteint', part: v.reste_s / 60 };
  if (v.quand === 'minutes') return { valeur: duree(v.reste_s), detail: 'avant l\'extinction', part: total ? v.reste_s / total : 1 };
  if (v.quand === 'partie') return { valeur: v.phase === 'cours' ? 'En jeu' : 'Prêt', detail: v.phase === 'cours' ? 'Extinction quand tu quittes' : 'Lance ton jeu', part: null };
  if (v.phase === 'attente') return { valeur: 'Prêt', detail: 'Lance ton téléchargement', part: null };
  if (v.phase === 'calme') return { valeur: taille(v.recu), detail: 'reçus. Fini ? Je vérifie 3 minutes', part: null };
  return { valeur: `${taille(v.debits.at(-1) ?? 0)}/s`, detail: `${taille(v.recu)} reçus`, part: null };
}
/** Débits en courbe SVG de 100 × 30 */
export function courbe(debits) {
  if (debits.length < 2) return '';
  const max = Math.max(...debits, 1);
  return debits.map((d, i) => `${i ? 'L' : 'M'}${((i / (debits.length - 1)) * 100).toFixed(1)} ${(29 - (d / max) * 27).toFixed(1)}`).join('');
}

export function monterExtinction({ invoke, listen, signaler }) {
  const boite = $('#extinction'), bouton = $('#btn-extinction');
  let vue = null, minuteur = 0, total = 0;

  function afficher(v) {
    vue = v;
    bouton.classList.toggle('arme', !!v);
    bouton.title = v ? `Extinction programmée : ${{ telechargement: 'après le téléchargement', partie: 'après la partie', minutes: `dans ${duree(v.reste_s)}` }[v.quand]}` : 'Éteindre le PC tout seul';
    boite.classList.toggle('arme', !!v);
    boite.classList.toggle('compte', v?.phase === 'compte');
    // Le compte à rebours s'impose, même fenêtre fermée
    if (v?.phase === 'compte' && boite.hidden) ouvrir();
    if (!v) return;
    if (v.quand === 'minutes' && v.phase !== 'compte') total = Math.max(total, v.reste_s);
    const r = resumer(v, total), anneau = $('#ex-anneau');
    $('#ex-valeur').textContent = r.valeur;
    $('#ex-detail').textContent = r.detail;
    anneau.classList.toggle('tourne', r.part === null);
    anneau.style.setProperty('--part', r.part ?? 0.22);
    $('#ex-courbe path').setAttribute('d', v.quand === 'telechargement' && v.phase !== 'compte' ? courbe(v.debits) : '');
  }
  const lire = () => invoke('extinction_etat').then(afficher).catch(() => {});
  function ouvrir() {
    boite.hidden = false;
    lire();
    clearInterval(minuteur);
    minuteur = setInterval(lire, 1000);
    (vue ? $('#ex-annuler') : boite.querySelector('[data-quand]')).focus();
  }
  function fermer() {
    boite.hidden = true;
    clearInterval(minuteur);
    bouton.focus();
  }
  boite.addEventListener('click', async (e) => {
    if (e.target === boite) return vue?.phase === 'compte' ? undefined : fermer();
    const b = e.target.closest('[data-quand]');
    if (!b) return;
    total = 0;
    try { await invoke('extinction_programmer', { quand: b.dataset.quand, minutes: Number(b.dataset.minutes || 0) }); } catch (x) { return signaler(String(x)); }
    await lire();
    $('#ex-annuler').focus();
  });
  $('#ex-annuler').addEventListener('click', async () => { await invoke('extinction_annuler'); afficher(null); signaler('Extinction annulée.'); fermer(); });
  $('#ex-maintenant').addEventListener('click', () => invoke('extinction_maintenant'));
  $('#ex-fermer').addEventListener('click', fermer);
  document.addEventListener('keydown', (e) => { if (!boite.hidden && e.key === 'Escape' && vue?.phase !== 'compte') { e.stopPropagation(); fermer(); } });
  bouton.addEventListener('click', ouvrir);
  listen('extinction', (e) => afficher(e.payload));
  lire();
  return { ouvrir };
}
