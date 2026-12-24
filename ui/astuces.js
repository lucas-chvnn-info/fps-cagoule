// « Mauvaises astuces » : réglages trouvés sur Internet (ou posés par d'autres « boosters ») qui ralentissent ou cassent Windows.

const GRAVITE = { fort: 'haute', moyen: 'moyenne', faible: 'info' }, ORDRE = ['fort', 'moyen', 'faible'];
/** Encore là, de la plus gênante à la moins gênante. Réparée mais en attente d'un redémarrage : plus à compter */
export const mauvaises = (l) => (l || []).filter((t) => !t.actif && t.attente !== 'activation').sort((a, b) => ORDRE.indexOf(a.gain) - ORDRE.indexOf(b.gain));
/** Réparées par l'app, donc annulables */
export const reparees = (l) => (l || []).filter((t) => t.annulable && (t.actif || t.attente === 'activation'));

/** Conseil de l'accueil : { n, gravite, titre, detail }, ou null */
export function conseilAstuces(l) {
  const m = mauvaises(l), n = m.length;
  if (!n) return null;
  return { n, gravite: GRAVITE[m[0].gain] || 'info', titre: n > 1 ? `${n} mauvaises astuces abîment ton Windows` : m[0].titre, detail: n > 1 ? `${m.map((t) => t.titre).join(', ')}. Des réglages pris sur Internet : l'app remet les valeurs normales.` : m[0].description };
}

const POUR = {
  fps: ['horloge', 'tick', 'cache-systeme'], saccades: ['horloge', 'tick', 'multimedia', 'cache-systeme', 'trim'], lag: ['debit', 'dns'], son: ['multimedia'],
  plante: ['echange', 'secours-carte', 'journal', 'licences', 'xbox'], lent: ['trim', 'cache-systeme', 'ipv6', 'debit'],
};
/** Celles qui expliquent un symptôme de « J'ai un problème » */
export const astucesPour = (symptome, l) => mauvaises(l).filter((t) => (POUR[symptome] || []).includes(t.id.replace('astuce-', '')));

export function monterAstuces({ $, esc, invoke, toast, change }) {
  const carte = $('#carte-astuces');
  let liste = null;
  const ligne = (t, faite) => `<li class="${faite ? 'faite' : `g-${t.gain}`}" data-id="${esc(t.id)}"><i aria-hidden="true"></i><div><strong>${esc(t.titre)}</strong><p>${faite ? (t.attente ? 'Réparé. Redémarre ton PC pour terminer.' : 'Réparé.') : esc(t.description)}</p></div>
    <button class="petit" data-${faite ? 'annuler' : 'reparer'}>${faite ? 'Annuler' : 'Réparer'}</button></li>`;
  function afficher() {
    if (!liste) return;
    const m = mauvaises(liste), r = reparees(liste), n = m.length;
    carte.hidden = false;
    carte.classList.toggle('saine', !n);
    $('#astuces-titre').textContent = n ? `${n} mauvaise${n > 1 ? 's' : ''} astuce${n > 1 ? 's' : ''} sur ton PC` : r.length ? 'Windows est réparé' : 'Aucune mauvaise astuce';
    $('#astuces-texte').textContent = n ? 'Des réglages pris sur Internet qui abîment Windows. L\'app remet les valeurs normales.' : r.length ? 'Les valeurs normales sont de retour.' : 'Aucun réglage douteux trouvé dans Windows.';
    $('#btn-astuces').hidden = n < 2;
    $('#astuces-liste').innerHTML = [...m.map((t) => ligne(t)), ...r.map((t) => ligne(t, true))].join('');
  }
  async function charger() {
    try { liste = await invoke('astuces_lire'); } catch { return liste; }
    afficher();
    return liste;
  }
  async function agir(commande, ids, bouton) {
    bouton.classList.add('chargement');
    try {
      const r = await invoke(commande, { ids }), rates = r.filter((x) => !x.ok);
      const attend = liste.some((t) => ids.includes(t.id) && t.redemarrage);
      toast(rates.length ? `Raté : ${rates.map((x) => x.erreur).join(' ; ')}` : commande === 'astuces_annuler' ? 'Ancien réglage remis.' : `${ids.length > 1 ? `${ids.length} réglages réparés` : 'Réparé'}.${attend ? ' Redémarre ton PC pour terminer.' : ''}`, 6000);
    } catch (e) { toast(String(e), 7000); }
    bouton.classList.remove('chargement');
    await charger();
    change();
  }
  $('#btn-astuces').addEventListener('click', (e) => agir('astuces_reparer', mauvaises(liste).map((t) => t.id), e.currentTarget));
  $('#astuces-liste').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) agir(b.dataset.annuler != null ? 'astuces_annuler' : 'astuces_reparer', [b.closest('li').dataset.id], b);
  });
  return { charger, liste: () => liste, recevoir: (l) => { liste = l; afficher(); } };
}
