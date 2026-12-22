// Scène plein écran pendant une optimisation en un clic : le PC en 3D, les étapes qui se valident, le résultat.
// Elle suit le vrai avancement : aucune étape n'est simulée.

import { creerPc3d } from './pc3d.js';

const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const COCHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.500 4.500L19 7.500"/></svg>';

/**
 * `etapes` : [{ nom, total, faire() → [{ ok, erreur }] }], ou une phrase courte si l'étape n'a pas pu se faire ; `materiel` : null si la 3D n'est pas possible.
 * Renvoie tous les résultats ; la scène reste ouverte jusqu'à `finir`.
 */
export function ouvrirSceneBoost({ zone, titre, etapes, materiel, calme }) {
  const total = etapes.reduce((t, e) => t + e.total, 0), $ = (s) => zone.querySelector(s);
  zone.classList.remove('finie', 'ratee');
  $('#bs-titre').textContent = titre;
  $('#bs-sur').textContent = `sur ${total} réglage${total > 1 ? 's' : ''}`;
  $('#bs-n').textContent = '0';
  $('#bs-fin').textContent = '';
  $('#bs-boutons').hidden = true;
  $('#bs-etapes').innerHTML = etapes.map(() => `<li><i>${COCHE}</i><span></span><b></b></li>`).join('');
  const lignes = [...$('#bs-etapes').children];
  lignes.forEach((l, i) => { l.querySelector('span').textContent = etapes[i].nom; });
  zone.style.setProperty('--part', 0);
  zone.hidden = false;
  let vue = null, affiche = 0, voulu = 0, image = 0;
  const sans3d = () => { vue = null; zone.classList.add('sans-3d'); };
  zone.classList.toggle('sans-3d', !materiel);
  if (materiel) {
    try {
      vue = creerPc3d($('#bs-3d'), { materiel, simple: true, surEchec: sans3d });
      vue.scanner(true);
    } catch { sans3d(); }
  }
  // Le compteur monte jusqu'au vrai nombre, sans sauter
  const compter = () => {
    affiche = calme || voulu - affiche < 0.5 ? voulu : affiche + (voulu - affiche) * 0.14;
    $('#bs-n').textContent = Math.round(affiche);
    image = affiche === voulu ? 0 : requestAnimationFrame(compter);
  };
  const fermer = () => { cancelAnimationFrame(image); vue?.detruire(); vue = null; zone.hidden = true; };
  return {
    fermer,
    async derouler() {
      const tous = [];
      for (const [i, e] of etapes.entries()) {
        lignes[i].classList.add('en-cours');
        const debut = performance.now();
        let r;
        try { r = await e.faire(); } catch (err) { r = [{ ok: false, erreur: String(err) }]; }
        // Le temps de voir passer les étapes instantanées
        if (!calme) await attendre(Math.max(0, 320 - (performance.now() - debut)));
        const souci = typeof r === 'string' ? r : '';
        if (souci) r = [];
        tous.push(...r);
        const rates = r.filter((x) => !x.ok).length;
        lignes[i].classList.remove('en-cours');
        lignes[i].classList.add(rates || souci ? 'ratee' : 'faite');
        lignes[i].querySelector('b').textContent = souci || (rates ? `${rates} échec${rates > 1 ? 's' : ''}` : e.total || '');
        voulu += r.filter((x) => x.ok).length;
        if (!image) compter();
        const part = (i + 1) / etapes.length;
        zone.style.setProperty('--part', part.toFixed(3));
        // Les ventilateurs montent en régime avec l'avancement
        vue?.mesures({ chargeCpu: 20 + part * 80, chargeGpu: 20 + part * 80 });
      }
      return tous;
    },
    /** Résultat et bouton pour sortir ; se résout avec « redemarrer » ou « fermer » */
    finir({ texte, redemarrage, rate }) {
      vue?.scanner(false);
      zone.classList.add('finie');
      zone.classList.toggle('ratee', !!rate);
      $('#bs-fin').textContent = texte;
      $('#bs-redemarrer').hidden = !redemarrage;
      $('#bs-boutons').hidden = false;
      $('#bs-fermer').focus();
      return new Promise((ok) => {
        $('#bs-fermer').onclick = () => { fermer(); ok('fermer'); };
        $('#bs-redemarrer').onclick = () => { fermer(); ok('redemarrer'); };
      });
    },
  };
}
