// Revoir la chaleur d'une partie : le PC en 3D se réchauffe du début à la fin, en quelques secondes.

import { instant, montee } from './chaleur.js';

const $ = (q) => document.querySelector(q), DUREE_MS = 12000, PAS = 1000;
const heure = (s) => `${Math.floor(s / 60)} min`;

/** `scene(zone)` : le PC en vue thermique { mesures, detruire }, ou null si la 3D n'est pas possible */
export function monterChaleur({ scene }) {
  const boite = $('#chaleur-3d'), barre = $('#ch-barre'), jouer = $('#ch-jouer');
  let vue = null, partie = null, retour = null, demande = 0, p = 0, avant = 0;

  function montrer() {
    const m = instant(partie, p);
    $('#ch-t').textContent = heure(m.t);
    for (const [id, v] of [['gpu', m.gpu], ['cpu', m.cpu]]) {
      $(`#ch-${id}`).parentElement.hidden = v == null;
      $(`#ch-${id}`).textContent = `${v} °C`;
    }
    $('#ch-fps').parentElement.hidden = m.fps == null;
    $('#ch-fps').textContent = m.fps;
    barre.value = Math.round(p * PAS);
    barre.style.setProperty('--p', `${(p * 100).toFixed(1)}%`);
    barre.setAttribute('aria-valuetext', heure(m.t));
    vue?.mesures({ tempCpu: m.cpu, tempGpu: m.gpu, chargeCpu: 70, chargeGpu: 85 });
  }
  function etat(joue) {
    jouer.textContent = joue ? 'Pause' : p >= 1 ? 'Revoir' : 'Lire';
  }
  function pause() {
    cancelAnimationFrame(demande);
    demande = 0;
    etat(false);
  }
  function avancer(t) {
    // L'heure de la première image peut précéder le départ, le temps que la 3D se prépare
    p = Math.min(1, p + Math.min(250, Math.max(0, t - avant)) / DUREE_MS);
    avant = Math.max(avant, t);
    montrer();
    if (p >= 1) return pause();
    demande = requestAnimationFrame(avancer);
  }
  function lire() {
    if (p >= 1) p = 0;
    avant = performance.now();
    demande = requestAnimationFrame(avancer);
    etat(true);
  }
  function fermer() {
    if (boite.hidden) return;
    pause();
    vue?.detruire();
    vue = null;
    boite.hidden = true;
    retour?.focus();
  }
  jouer.addEventListener('click', () => (demande ? pause() : lire()));
  barre.addEventListener('input', () => { pause(); p = barre.value / PAS; montrer(); etat(false); });
  $('#ch-fermer').addEventListener('click', fermer);
  boite.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); return fermer(); }
    // Le clavier reste dans la fenêtre
    if (e.key !== 'Tab') return;
    const l = [...boite.querySelectorAll('button, input')], bout = e.shiftKey ? l[0] : l.at(-1);
    if (document.activeElement === bout) { e.preventDefault(); (e.shiftKey ? l.at(-1) : l[0]).focus(); }
  });

  /** Ouvre la fenêtre pour une partie ; `depuis` reprend le focus à la fermeture */
  return function ouvrir(s, depuis) {
    partie = s;
    retour = depuis;
    p = 0;
    const m = montee(s);
    $('#ch-titre').textContent = s.jeu;
    $('#ch-texte').textContent = m ? `${m.nom} a mis ${m.minutes} min pour approcher ${m.max} °C.` : 'La chaleur est restée stable toute la partie.';
    boite.hidden = false;
    try { vue = scene($('#ch-pc')); } catch { vue = null; }
    montrer();
    jouer.focus();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { p = 1; montrer(); etat(false); } else lire();
  };
}
