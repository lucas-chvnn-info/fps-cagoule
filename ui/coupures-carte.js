// Page Tests, « Saccades » : quel pilote bloque le processeur.

import { creerCoupures3d, RANGS } from './coupures3d.js';
import { duree, FAMILLES, famille, juger, nomPilote } from './coupures.js';

const $ = (q) => document.querySelector(q);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `aller(page)` ouvre une page, `hz()` donne la fréquence de l'écran */
export function monterCoupures({ noter, appel, listen, aller, hz = () => 0 }) {
  let scene = null, enCours = false, bilan = null, tranches = [], fin = 0, minuteur = 0, sale = false;
  $('#cp-noms').innerHTML = FAMILLES.map((n) => `<span class="globe-nom">${n}</span>`).join('');

  function ouvrirScene() {
    if (scene || sale) return;
    scene = creerCoupures3d($('#cp-scene'), {
      surPlace(rangs, seuil) {
        [...$('#cp-noms').children].forEach((n, i) => { n.style.transform = `translate(${Math.max(n.offsetWidth + 4, rangs[i].x - 10)}px, ${rangs[i].y}px) translate(-100%, -50%)`; });
        $('#cp-seuil').style.transform = `translate(${Math.min(seuil.x + 6, $('#cp-scene').clientWidth - 34)}px, ${seuil.y}px) translate(0, -50%)`;
      },
      surEchec() { scene = null; sale = true; $('#banc-saccades').classList.add('sans-3d'); },
    });
    if (!scene) { sale = true; $('#banc-saccades').classList.add('sans-3d'); }
    tranches.slice(-60).forEach((t) => scene?.ajouter(t));
  }
  function afficherBilan() {
    if (!bilan) return;
    const v = juger(bilan, hz()), haut = Math.max(1000, bilan.pilotes[0].max_us);
    $('#cp-titre').textContent = v.titre;
    $('#cp-texte').textContent = v.texte;
    $('#cp-verdict').dataset.etat = v.etat;
    $('#cp-aller').hidden = !v.page;
    $('#cp-aller').dataset.vers = v.page || '';
    $('#cp-aller').textContent = v.page === 'analyse' ? 'Voir mes disques' : 'Voir mes pilotes';
    $('#cp-liste').innerHTML = bilan.pilotes.slice(0, 6).map((p) => `<li class="${p.max_us >= 1000 ? 'rouge' : p.max_us >= 500 ? 'orange' : ''}" title="${esc(p.nom)} : ${p.passages} passages, ${p.longs} de plus d'une demi-milliseconde" style="--p:${Math.max(1.5, (Math.sqrt(p.max_us) / Math.sqrt(haut)) * 100)}%"><span>${esc(nomPilote(p.nom))}${nomPilote(p.nom) === p.nom ? "" : ` <small>${esc(p.nom)}</small>`}</span><i></i><strong>${duree(p.max_us)}</strong></li>`).join('');
    noter(v.etat === 'ok' ? 'Aucune' : duree(v.pire.max_us), v.etat !== 'ok');
  }
  function compter() {
    const s = Math.max(0, Math.ceil((fin - performance.now()) / 1000));
    if (enCours) $('#cp-texte').textContent = s ? `Encore ${s} s. Tu peux retourner dans ton jeu.` : 'Je compte…';
  }
  async function mesurer() {
    if (enCours) return void appel('coupures_arreter');
    const secondes = Number($('#cp-duree').value);
    enCours = true; bilan = null; tranches = []; fin = performance.now() + secondes * 1000;
    scene?.vider();
    $('#btn-coupures').textContent = 'Arrêter';
    $('#cp-duree').disabled = true;
    $('#cp-verdict').dataset.etat = 'mesure';
    $('#cp-titre').textContent = 'Mesure en cours';
    $('#cp-liste').innerHTML = ''; $('#cp-aller').hidden = true;
    compter(); minuteur = setInterval(compter, 500);
    try {
      bilan = await appel('coupures_mesurer', { secondes });
      afficherBilan();
    } catch (e) {
      $('#cp-verdict').dataset.etat = 'moyen';
      $('#cp-titre').textContent = 'La mesure n\'a pas marché';
      $('#cp-texte').textContent = String(e);
    } finally {
      clearInterval(minuteur);
      enCours = false;
      $('#btn-coupures').textContent = 'Remesurer';
      $('#cp-duree').disabled = false;
    }
  }
  listen('coupures', ({ payload: [, l] }) => {
    if (!enCours) return;
    const t = Array(RANGS).fill(0);
    for (const [nom, us] of l) t[famille(nom)] = Math.max(t[famille(nom)], us);
    tranches.push(t);
    scene?.ajouter(t);
  });
  $('#btn-coupures').addEventListener('click', mesurer);
  $('#cp-aller').addEventListener('click', (e) => aller(e.currentTarget.dataset.vers));
  return { ouvrir: ouvrirScene, fermer() { scene?.detruire(); scene = null; } };
}
