// « Vérifier Windows » : suit l'avancement des outils de Microsoft et dit le résultat simplement.

const PARTS = { reserve: [0, 45], reparation: [45, 60], fichiers: [60, 100] };
/** Avancement de l'ensemble, de 0 à 100 */
export const avancement = ({ etape, pct = 0 }) => { const [a, b] = PARTS[etape] || [etape === 'fini' ? 100 : 0, etape === 'fini' ? 100 : 0]; return Math.round(a + ((b - a) * Math.min(100, Math.max(0, pct))) / 100); };

const liste = (l) => (l.length > 3 ? `${l.slice(0, 3).join(', ')} et ${l.length - 3} autre${l.length > 4 ? 's' : ''}` : l.join(', '));
/** { titre, texte, classe } pour l'état lu */
export function dire({ etape = '', verdict, repares = [], restants = [] }) {
  if (!etape) return { titre: 'Windows est-il abîmé ?', texte: 'Des plantages sans raison viennent parfois de fichiers de Windows abîmés. Compte 5 à 20 minutes.', classe: '' };
  if (etape !== 'fini') return { titre: { reserve: 'Recherche de dégâts…', reparation: 'Dégâts trouvés, réparation…', fichiers: 'Vérification de chaque fichier…' }[etape], texte: 'Tu peux continuer à utiliser ton PC. N\'éteins pas avant la fin.', classe: 'marche' };
  if (verdict === 'sain') return { titre: 'Windows est en parfait état', texte: 'Aucun fichier abîmé. Si ton PC plante, la cause est ailleurs : pilote, mémoire ou chaleur.', classe: 'bon' };
  if (verdict === 'repare') return { titre: 'Windows est réparé', texte: `${repares.length ? `Remis à neuf : ${liste(repares)}. ` : ''}Redémarre ton PC pour finir.`, classe: 'bon' };
  if (verdict === 'reste') return { titre: 'Il reste des fichiers abîmés', texte: `${restants.length ? `${liste(restants)}. ` : ''}Redémarre et relance une fois. Si ça revient, réinstalle Windows en gardant tes fichiers : Paramètres, Système, Récupération.`, classe: 'mauvais' };
  return { titre: 'La vérification n\'a pas pu finir', texte: 'Windows attend sans doute un redémarrage : redémarre ton PC, puis relance.', classe: 'mauvais' };
}

export function monterReparer({ $, invoke, toast }) {
  const carte = $('#reparer');
  let minuteur = 0;
  function montrer(e) {
    const d = dire(e), marche = d.classe === 'marche', p = avancement(e);
    carte.className = `carte reparer ${d.classe}`;
    $('#rep-titre').textContent = d.titre;
    $('#rep-texte').textContent = d.texte;
    $('#rep-pct').textContent = marche ? `${p} %` : '';
    $('#btn-reparer').hidden = marche;
    $('#btn-reparer').textContent = e.etape === 'fini' ? 'Refaire' : 'Vérifier Windows';
    // Quatre carreaux qui s'allument l'un après l'autre
    carte.querySelectorAll('.rep-logo i').forEach((c, i) => c.style.setProperty('--plein', marche || e.etape === 'fini' ? Math.min(1, Math.max(0, p / 25 - i)) : 0));
    return marche;
  }
  async function suivre() {
    clearTimeout(minuteur);
    const e = await invoke('reparer_etat').catch(() => null), avant = carte.classList.contains('marche');
    if (e && montrer(e)) minuteur = setTimeout(suivre, document.hidden ? 5000 : 1000);
    else if (e && avant && !carte.offsetParent) toast(`${dire(e).titre}. Le détail est dans Nettoyage.`, 9000);
  }
  $('#btn-reparer').addEventListener('click', async () => {
    try { await invoke('reparer_lancer'); suivre(); } catch (e) { toast(String(e), 7000); }
  });
  montrer({});
  // Vérification lancée avant la fermeture de la fenêtre : elle continue
  suivre();
}
