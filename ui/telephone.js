// Tableau de bord sur le téléphone : activation et QR code.
import { qrSvg } from './qr.js';

const LETTRES = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Clé secrète de l'adresse : 24 caractères tirés au hasard, soit environ 139 bits */
export function nouvelleCle(hasard = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  let c = '';
  // Au-delà du dernier multiple entier, certaines lettres sortiraient plus souvent
  const max = 256 - (256 % LETTRES.length);
  while (c.length < 24) for (const o of hasard(32)) if (o < max && c.length < 24) c += LETTRES[o % LETTRES.length];
  return c;
}

export function monterTelephone({ $, invoke, toast }) {
  const actif = $('#telephone-actif'), fenetre = $('#telephone');
  let retour = null;
  const fermer = () => { fenetre.hidden = true; $('#tel-qr').replaceChildren(); retour?.focus?.(); };
  function montrer(adresse) {
    if (fenetre.hidden) retour = document.activeElement;
    $('#tel-qr').innerHTML = qrSvg(adresse);
    $('#tel-adresse').textContent = adresse;
    fenetre.hidden = false;
    $('#tel-fermer').focus();
  }
  const etat = (oui) => { actif.checked = oui; $('#btn-telephone').hidden = !oui; };
  async function activer() {
    actif.disabled = true;
    try {
      const a = await invoke('telephone_activer', { cle: nouvelleCle() });
      etat(true);
      montrer(a);
    } catch (e) {
      // Activé mais sans adresse (PC hors réseau) : l'état réel vient du moteur
      etat(await invoke('telephone_adresse').then((a) => !!a, () => false));
      toast(String(e), 7000);
    } finally {
      actif.disabled = false;
    }
  }
  actif.addEventListener('change', async () => {
    if (actif.checked) return activer();
    etat(false);
    await invoke('telephone_couper').catch((e) => toast(String(e), 7000));
  });
  $('#btn-telephone').addEventListener('click', () => invoke('telephone_adresse').then((a) => (a ? montrer(a) : activer()), (e) => toast(String(e), 7000)));
  $('#tel-changer').addEventListener('click', activer);
  $('#tel-fermer').addEventListener('click', fermer);
  fenetre.addEventListener('click', (e) => { if (e.target === fenetre) fermer(); });
  document.addEventListener('keydown', (e) => { if (!fenetre.hidden && e.key === 'Escape') { e.stopPropagation(); fermer(); } });
  // Activé mais injoignable pour l'instant : l'interrupteur reste allumé
  invoke('telephone_adresse').then((a) => etat(!!a), () => etat(true));
  return { ouvrir: () => (actif.checked ? $('#btn-telephone').click() : activer()) };
}
