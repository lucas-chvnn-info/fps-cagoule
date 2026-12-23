// Carte « Casque » de la page Tests : huit bruits de pas, une direction à cliquer à chaque fois, puis l'avis.

import { MARGE, TOURS, bilan, ecart, tirer } from './ecoute.js';
import { creerEcoute3d } from './ecoute3d.js';
import { creerPas } from './pas-son.js';

const $ = (q) => document.querySelector(q);

export function monterEcoute({ noter } = {}) {
  const zone = $('#ecoute-zone'), bouton = $('#btn-ecoute'), encore = $('#btn-ecoute-encore');
  let vue = null, son = null, partie = null, attente = null, choix = 0;

  function ecrire(titre, texte, alerte = false) {
    $('#ecoute-titre').textContent = titre;
    $('#ecoute-titre').classList.toggle('alerte', alerte);
    $('#ecoute-texte').textContent = texte;
  }
  function sonner() {
    son.jouer(partie.ordre[partie.reponses.length]).catch(() => { arreter(); ecrire('Aucun son', 'Vérifie ta sortie audio dans Windows.', true); });
  }
  function suivant() {
    vue.reveler();
    partie.ouverte = true;
    ecrire(`Pas ${partie.reponses.length + 1} sur ${TOURS}`, 'Clique d\'où ils viennent.');
    sonner();
  }
  function commencer() {
    if (!vue) return;
    clearTimeout(attente);
    son ||= creerPas();
    partie = { ordre: tirer(), reponses: [], ouverte: false };
    choix = 0;
    vue.jouer(true);
    vue.reveler();
    zone.focus({ preventScroll: true });
    bouton.textContent = 'Recommencer';
    encore.hidden = false;
    ecrire('Mets ton casque', 'Tu es la mascotte, vue de dos.');
    attente = setTimeout(suivant, 1400);
  }
  function repondre(dit) {
    if (!partie?.ouverte) return;
    partie.ouverte = false;
    const vrai = partie.ordre[partie.reponses.length], juste = Math.abs(ecart(dit, vrai)) <= MARGE;
    partie.reponses.push({ vrai, dit });
    vue.reveler(vrai, juste ? null : dit);
    ecrire(juste ? 'Bien entendu' : 'Raté', juste ? '' : 'En bleu : d\'où venaient les pas.');
    attente = setTimeout(partie.reponses.length === TOURS ? finir : suivant, juste ? 900 : 1700);
  }
  function finir() {
    const b = bilan(partie.reponses), justes = partie.reponses.filter((r) => Math.abs(ecart(r.dit, r.vrai)) <= MARGE).length;
    noter?.(`${justes} sur ${TOURS}`, !!b.alerte);
    arreter();
    ecrire(b.titre, b.texte, b.alerte);
  }
  function arreter() {
    clearTimeout(attente);
    partie = null;
    encore.hidden = true;
    vue?.reveler();
    vue?.jouer(false);
    son?.fermer();
    son = null;
  }

  bouton.addEventListener('click', commencer);
  encore.addEventListener('click', () => { if (partie?.ouverte) sonner(); });
  // Au clavier : flèches pour tourner, Entrée pour répondre, Espace pour réécouter
  zone.addEventListener('keydown', (e) => {
    if (!partie) return;
    const pas = { ArrowRight: 45, ArrowLeft: -45 }[e.key];
    if (pas) vue.designer(choix = (choix + pas + 360) % 360);
    else if (e.key === 'Enter') repondre(choix);
    else if (e.key === ' ') { if (partie.ouverte) sonner(); } else return;
    e.preventDefault();
  });

  return {
    ouvrir() {
      if (vue) return;
      try {
        vue = creerEcoute3d(zone, { surChoix: repondre, surEchec: () => { arreter(); vue = null; $('#ecoute-carte').hidden = true; } });
      } catch { $('#ecoute-carte').hidden = true; }
    },
    fermer() {
      if (partie) { arreter(); ecrire('Entends-tu d\'où viennent les pas ?', 'Huit bruits de pas autour de toi, au casque.'); }
      vue?.detruire();
      vue = null;
    },
  };
}
