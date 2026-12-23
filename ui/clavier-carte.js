// Carte « Clavier » de la page Tests : prend toutes les touches tant qu'elle est active, puis donne l'avis.

import { avisClavier, creerReleve, nomTouche } from './clavier.js';
import { creerClavier3d } from './clavier3d.js';

const $ = (q) => document.querySelector(q);

export function monterClavier({ noter } = {}) {
  const zone = $('#clavier-zone'), bouton = $('#btn-clavier');
  let vue = null, disposition = null, releve = creerReleve(), actif = false;
  const nom = (code) => nomTouche(code, disposition);

  function ecrire() {
    const a = avisClavier(releve, nom);
    $('#clavier-titre').textContent = a.titre;
    $('#clavier-titre').classList.toggle('alerte', !!a.alerte);
    $('#clavier-texte').textContent = a.texte;
  }
  function commencer() {
    releve = creerReleve();
    actif = true;
    vue?.activer(true);
    vue?.montrer(releve);
    zone.classList.add('actif');
    zone.focus({ preventScroll: true });
    bouton.textContent = 'Recommencer';
    ecrire();
  }
  function arreter() {
    if (!actif) return;
    actif = false;
    releve.toutRelacher();
    vue?.montrer(releve);
    vue?.activer(false);
    zone.classList.remove('actif');
    if (releve.testees.size) { const { alerte } = avisClavier(releve, nom); noter?.(alerte ? 'Tape deux fois' : `${releve.testees.size} touche${releve.testees.size > 1 ? 's' : ''}`, !!alerte); }
  }

  // Avant tous les raccourcis de l'app : ici, Échap et Tab sont des touches comme les autres
  addEventListener('keydown', (e) => {
    if (!actif) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat || !releve.appuyer(e.code, e.timeStamp)) return;
    vue?.montrer(releve, e.code);
    ecrire();
  }, true);
  addEventListener('keyup', (e) => {
    if (!actif) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const seule = releve.relacher(e.code, e.timeStamp);
    vue?.montrer(releve, seule ? e.code : undefined);
    if (seule) ecrire();
  }, true);
  zone.addEventListener('blur', arreter);
  zone.addEventListener('click', () => { if (!actif) commencer(); });
  bouton.addEventListener('click', commencer);

  return {
    async ouvrir() {
      if (vue) return;
      try {
        vue = creerClavier3d(zone, { nom, surEchec: () => { vue = null; } });
      } catch { return; /* sans 3D, l'avis écrit suffit */ }
      vue.montrer(releve);
      if (disposition) return;
      try {
        disposition = await navigator.keyboard.getLayoutMap();
        vue?.ecrireNoms(nom);
      } catch { /* lettres américaines : elles restent lisibles */ }
    },
    fermer() { arreter(); vue?.detruire(); vue = null; },
  };
}
