// Échauffement à la visée : la carte de la page Tests, la partie en plein écran, le bilan.

import { DUREE, ESSAIS, bilan, creerPartie, noter } from './visee.js';
import { creerSalle3d } from './visee3d.js';

const $ = (q) => document.querySelector(q);

/** `lirePas()` : degrés tournés par point de souris, d'après la sensibilité choisie ; null si elle manque */
export function monterVisee({ lirePas, signaler, afficherResultat }) {
  const zone = $('#visee-zone'), carte = $('#visee-carte'), plein = $('#visee-plein');
  let salle = null, partie = null, pas = 0, debut = 0, ouverte = false, compte = null, seconde = null;
  let histoire = {};
  try { histoire = JSON.parse(localStorage.getItem('visee') || '{}') || {}; } catch { /* historique illisible : on repart de zéro */ }

  const message = (t) => { $('#visee-message').textContent = t; };
  function afficherRecords() {
    const meilleur = { cibles: Math.max, reflexes: Math.min };
    for (const mode of ['cibles', 'reflexes']) {
      const l = histoire[mode] || [];
      $(`#visee-record-${mode}`).textContent = l.length ? `Record : ${meilleur[mode](...l)}${mode === 'reflexes' ? ' ms' : ''}` : '';
    }
    const [c, x] = [histoire.cibles || [], histoire.reflexes || []];
    if (c.length || x.length) afficherResultat?.(c.length ? `Record : ${Math.max(...c)}` : `${Math.min(...x)} ms`);
  }

  function ouvrirSalle() {
    if (salle) return;
    try {
      salle = creerSalle3d(zone, { surImage: passer, surEchec: sansSalle });
    } catch {
      sansSalle();
    }
  }
  function sansSalle() {
    salle = null;
    if (partie || !plein.hidden) quitter();
    carte.hidden = true;
  }

  /** Demande la souris sans l'accélération de Windows, comme le font les jeux */
  async function prendreSouris() {
    try {
      await zone.requestPointerLock({ unadjustedMovement: true });
    } catch {
      await zone.requestPointerLock();
    }
  }

  async function lancer(mode) {
    pas = lirePas();
    if (!pas) return signaler('Mets d\'abord ta sensibilité et ton DPI, juste au-dessus.');
    if (!salle) return;
    arreterCompte();
    $('#visee-bilan').hidden = true;
    plein.hidden = false;
    plein.append(zone);
    plein.dataset.mode = mode;
    // La vue reste sur la démo figée au centre pendant le compte à rebours
    partie = null;
    message('');
    try {
      await prendreSouris();
    } catch {
      // Windows garde la souris un instant après Échap : un clic suffit pour repartir
      quitter();
      return signaler('La souris n\'a pas pu être prise. Réessaie dans une seconde.');
    }
    if (plein.hidden) return;
    const attente = creerPartie(mode);
    if (mode === 'cibles') attente.cibles = [];
    salle.suivre(attente);
    let n = 3;
    message(String(n));
    compte = setInterval(() => {
      if (--n) return message(String(n));
      arreterCompte();
      partie = creerPartie(mode);
      debut = performance.now();
      message(mode === 'reflexes' ? 'Clique dès que la cible apparaît' : '');
      salle.suivre(partie);
      afficherTemps(0);
    }, 700);
  }
  function arreterCompte() { clearInterval(compte); compte = null; }

  function afficherTemps(t) {
    const texte = partie.mode === 'cibles' ? String(Math.max(0, Math.ceil((DUREE - t) / 1000))) : `${partie.temps.length} / ${ESSAIS}`;
    if (texte !== seconde) $('#visee-temps').textContent = seconde = texte;
  }
  /** Appelé par la salle avant chaque image */
  function passer(maintenant) {
    if (!partie) return;
    const t = maintenant - debut, quoi = partie.avancer(t);
    if (quoi === 'cible') message('');
    afficherTemps(t);
    if (quoi === 'fin') finir();
  }

  function finir() {
    const p = partie;
    partie = null;
    const b = bilan(p), r = noter(histoire, b);
    histoire = r.histoire;
    localStorage.setItem('visee', JSON.stringify(histoire));
    afficherRecords();
    message('');
    $('#visee-temps').textContent = seconde = '';
    $('#visee-score').textContent = b.score;
    $('#visee-unite').textContent = b.unite;
    $('#visee-nouveau').hidden = !r.record;
    $('#visee-lignes').innerHTML = b.lignes.map(([n, v]) => `<div><dt>${n}</dt><dd>${v}</dd></div>`).join('');
    $('#visee-conseil').textContent = b.conseil;
    tracer(histoire[p.mode]);
    $('#visee-bilan').hidden = false;
    document.exitPointerLock?.();
    $('#visee-encore').focus({ preventScroll: true });
  }
  /** Tes derniers scores, du plus ancien au plus récent */
  function tracer(l) {
    const svg = $('#visee-courbe');
    svg.toggleAttribute('hidden', l.length < 3);
    if (l.length < 3) return;
    const [bas, haut] = [Math.min(...l), Math.max(...l)], points = l.map((v, i) => [6 + (i / (l.length - 1)) * 288, 50 - ((v - bas) / (haut - bas || 1)) * 40]);
    svg.innerHTML = `<path d="M${points.map((q) => q.map((x) => x.toFixed(1)).join(',')).join(' L')}"/><circle cx="${points.at(-1)[0]}" cy="${points.at(-1)[1]}" r="4"/>`;
  }

  function quitter() {
    arreterCompte();
    partie = null;
    seconde = '';
    message('');
    $('#visee-temps').textContent = '';
    $('#visee-bilan').hidden = true;
    if (document.pointerLockElement) document.exitPointerLock();
    if (!plein.hidden) {
      plein.hidden = true;
      $('#visee-place').append(zone);
    }
    salle?.suivre(null);
    if (!ouverte) fermer();
  }

  document.addEventListener('mousemove', (e) => {
    if (partie && document.pointerLockElement === zone) partie.bouger(e.movementX, e.movementY, pas);
  });
  zone.addEventListener('mousedown', (e) => {
    if (!partie || e.button) return;
    const t = performance.now() - debut, r = partie.tirer(t);
    if (r.touche) salle.eclater(r.touche);
    if (r.tropTot) message('Trop tôt !');
    if (r.rate) {
      const v = $('#visee-viseur');
      v.classList.remove('rate');
      void v.offsetWidth;
      v.classList.add('rate');
    }
    if (partie.mode === 'reflexes' && r.touche) message(`${Math.round(partie.temps.at(-1))} ms`);
    afficherTemps(t);
    if (partie.fini) finir();
  });
  // Échap rend la souris : une partie commencée s'arrête là, sans score
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && (partie || compte)) quitter(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !plein.hidden) quitter(); });
  addEventListener('blur', () => { if (partie || compte) quitter(); });
  for (const b of document.querySelectorAll('[data-visee]')) b.addEventListener('click', () => lancer(b.dataset.visee));
  $('#visee-encore').addEventListener('click', () => lancer(plein.dataset.mode));
  $('#visee-fermer').addEventListener('click', quitter);
  afficherRecords();

  function fermer() {
    ouverte = false;
    if (!plein.hidden) return;
    salle?.detruire();
    salle = null;
  }
  return { ouvrir() { ouverte = true; ouvrirSalle(); }, fermer, noterRecord: afficherRecords };
}
