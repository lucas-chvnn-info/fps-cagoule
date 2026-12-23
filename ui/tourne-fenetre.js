// « Ça tourne chez moi ? » : recherche d'un jeu Steam, puis verdict et comparaison pièce par pièce.

import { juger, lireConfig, monPc } from './tourne.js';

const $ = (q) => document.querySelector(q);
const el = (nom, classe, texte) => Object.assign(document.createElement(nom), { className: classe || '', textContent: texte ?? '' });
const image = (src, alt) => { const i = el('img'); i.alt = alt; if (/^data:image\/jpeg;base64,/.test(src || '')) i.src = src; else i.hidden = true; return i; };

/** `moi()` : { analyse, libreGo } */
export function monterTourne({ invoke, signaler, moi }) {
  const boite = $('#tourne'), champ = $('#to-cherche'), zone = $('#to-liste'), res = $('#to-resultat');
  let numero = 0, minuteur = 0, retour = null, idJeu = null;
  const occupe = (oui) => boite.classList.toggle('occupe', oui);

  async function chercher() {
    const texte = champ.value.trim(), n = ++numero;
    clearTimeout(minuteur);
    if (texte.length < 2) return zone.replaceChildren();
    occupe(true);
    try {
      const l = await invoke('steam_chercher', { texte });
      if (n !== numero) return;
      res.hidden = true;
      zone.hidden = false;
      zone.replaceChildren(...(l.length ? l.map((j) => { const b = el('button', 'to-jeu'); b.dataset.id = j.id; b.append(image(j.image, ''), el('span', '', j.nom)); return b; }) : [el('p', 'discret', 'Pas trouvé sur Steam. Les jeux Epic, Riot ou Battle.net n\'y sont pas tous.')]));
    } catch (e) { if (n === numero) signaler(String(e)); } finally { if (n === numero) occupe(false); }
  }

  function ligne(l) {
    const li = el('li', `n${l.niveau}`), max = Math.max(l.moi, l.rec ?? 0, l.min) * 1.08, barre = el('div', 'to-barre'), jauge = el('i');
    const part = (v) => `${Math.min(100, (v / max) * 100).toFixed(1)}%`;
    jauge.style.setProperty('--l', part(l.moi));
    barre.append(jauge);
    for (const [k, v, t] of [['min', l.min, 'Minimum'], ['rec', l.rec, 'Recommandé']]) if (v) { const u = el('u', k); u.style.left = part(v); u.title = t; barre.append(u); }
    li.append(el('span', '', l.nom), barre, el('b', '', l.unite ? `${l.moi} ${l.unite}` : ['Trop faible', 'Limite', 'Correct', 'Bien', 'Large'][l.niveau]));
    return li;
  }

  async function montrer(id) {
    const n = ++numero;
    occupe(true);
    try {
      const [j, { analyse, libreGo }] = await Promise.all([invoke('steam_jeu', { id }), moi()]);
      if (n !== numero) return;
      if (!analyse) return signaler('Lance d\'abord l\'analyse de ton PC.');
      const min = lireConfig(j.min), rec = lireConfig(j.rec), v = juger(monPc(analyse, libreGo), min, rec);
      idJeu = id;
      res.dataset.niveau = v.niveau ?? '';
      $('#to-image').replaceChildren(image(j.image, j.nom));
      $('#to-nom').textContent = j.nom;
      $('#to-prix').textContent = j.bientot ? `Sortie : ${j.date || 'pas encore annoncée'}` : j.gratuit ? 'Gratuit' : j.prix || '';
      $('#to-remise').textContent = j.remise ? `−${j.remise} %` : '';
      $('#to-verdict').textContent = v.titre;
      $('#to-detail').textContent = v.detail;
      $('#to-lignes').replaceChildren(...v.lignes.map(ligne));
      $('#to-place').textContent = v.place ? (v.place.manque ? `Il te manque ${v.place.manque} Go : il en demande ${Math.round(v.place.demande)}.` : `Place : ${Math.round(v.place.demande)} Go demandés, ${Math.round(v.place.libre)} Go libres.`) : '';
      $('#to-place').classList.toggle('alerte', !!v.place?.manque);
      const demande = (c) => [c?.textes.gpu, c?.textes.cpu, c?.ram && `${c.ram} Go de mémoire`].filter(Boolean).join('\n') || 'Pas précisé';
      $('#to-min').textContent = demande(min);
      $('#to-rec').textContent = demande(rec);
      zone.hidden = true;
      res.hidden = false;
      // Les jauges partent de zéro à chaque jeu
      res.classList.remove('vu');
      requestAnimationFrame(() => requestAnimationFrame(() => res.classList.add('vu')));
    } catch (e) { if (n === numero) signaler(String(e)); } finally { if (n === numero) occupe(false); }
  }

  function ouvrir() {
    retour = document.activeElement;
    boite.hidden = false;
    champ.focus();
    champ.select();
  }
  function fermer() {
    numero++;
    occupe(false);
    boite.hidden = true;
    retour?.focus?.();
  }
  champ.addEventListener('input', () => { clearTimeout(minuteur); minuteur = setTimeout(chercher, 700); });
  $('#to-form').addEventListener('submit', (e) => { e.preventDefault(); chercher(); });
  zone.addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) montrer(Number(b.dataset.id)); });
  $('#to-retour').addEventListener('click', () => { res.hidden = true; zone.hidden = false; champ.focus(); });
  $('#to-steam').addEventListener('click', () => invoke('steam_ouvrir', { id: idJeu }).catch((e) => signaler(String(e))));
  $('#to-fermer').addEventListener('click', fermer);
  boite.addEventListener('click', (e) => { if (e.target === boite) fermer(); });
  document.addEventListener('keydown', (e) => { if (!boite.hidden && e.key === 'Escape') { e.stopPropagation(); fermer(); } });
  return { ouvrir };
}
