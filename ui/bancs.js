// Bancs d'essai de la page Tests : une tuile par matériel avec son dernier résultat, un seul test affiché (et une seule 3D ouverte).

const $ = (q) => document.querySelector(q);
const lire = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch { return defaut; } };

/** `bancs` : { id: { ouvrir(), fermer() } } */
export function monterBancs(bancs) {
  const barre = $('#bancs'), tuile = (id) => barre.querySelector(`[data-banc="${id}"]`), resultats = lire('bancs', {});
  let choisi = lire('banc', 'connexion'), ouverte = false;
  if (!bancs[choisi]) choisi = 'connexion';

  function ecrire(id) {
    const r = resultats[id], p = tuile(id).querySelector('small');
    p.textContent = r?.texte || '';
    p.classList.toggle('alerte', !!r?.alerte);
  }
  function placer() {
    for (const id of Object.keys(bancs)) {
      tuile(id).setAttribute('aria-selected', id === choisi);
      tuile(id).tabIndex = id === choisi ? 0 : -1;
      $(`#banc-${id}`).hidden = id !== choisi;
    }
  }
  function montrer(id) {
    if (!bancs[id] || id === choisi) return;
    if (ouverte) bancs[choisi].fermer();
    choisi = id;
    localStorage.setItem('banc', JSON.stringify(id));
    placer();
    if (ouverte) bancs[id].ouvrir();
  }

  barre.addEventListener('click', (e) => { const b = e.target.closest('[data-banc]'); if (b) montrer(b.dataset.banc); });
  barre.addEventListener('keydown', (e) => {
    const ids = Object.keys(bancs), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    montrer(ids[(ids.indexOf(choisi) + d + ids.length) % ids.length]);
    tuile(choisi).focus();
  });
  Object.keys(bancs).forEach(ecrire);
  placer();

  return {
    montrer,
    /** { id: { texte, alerte } } : le dernier résultat de chaque test */
    resultats: () => resultats,
    /** Affiche le banc qui contient cet élément, avant d'y aller */
    pour(el) { const b = el?.closest?.('.banc'); if (b) montrer(b.id.slice(5)); },
    noter(id, texte, alerte = false) {
      if (resultats[id]?.texte === texte && !!resultats[id].alerte === alerte) return;
      resultats[id] = { texte, alerte };
      localStorage.setItem('bancs', JSON.stringify(resultats));
      ecrire(id);
    },
    ouvrir() { if (!ouverte) { ouverte = true; bancs[choisi].ouvrir(); } },
    fermer() { if (ouverte) { ouverte = false; bancs[choisi].fermer(); } },
  };
}
