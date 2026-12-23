// Machine à remonter le temps : les jours rangés en profondeur, le plus récent devant. Perspective en CSS, rien ne tourne en fond.

import { etapes } from './temps.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pl = (n, m) => `${n} ${m}${n > 1 ? 's' : ''}`;
const jour = (d, o) => new Date(d * 1000).toLocaleDateString('fr-CH', o);
const nomJour = (e) => (e.date ? jour(e.date, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Avant tout ça');

function carte(e, i) {
  const LIGNES = 6, lignes = [...e.plus.map((t) => ['plus', t]), ...e.moins.map((t) => ['moins', t])], r = e.revenir;
  if (e.oc) lignes.unshift(['oc', e.oc === '0' ? 'Overclocking retiré' : `Overclocking ${e.oc} MHz`]);
  const n = r.annuler.length + r.remettre.length;
  const effet = [r.annuler.length && `${pl(r.annuler.length, 'réglage')} à annuler`, r.remettre.length && `${pl(r.remettre.length, 'réglage')} à remettre`].filter(Boolean).join(', ');
  return `<article class="tp-carte" data-i="${i}"><h3>${esc(nomJour(e))}</h3>
    ${lignes.length ? `<ul>${lignes.slice(0, LIGNES).map(([g, t]) => `<li class="${g}">${esc(t)}</li>`).join('')}${lignes.length > LIGNES ? `<li class="reste">et ${lignes.length - LIGNES} de plus</li>` : ''}</ul>` : '<p class="discret">Ton PC avant les changements de l\'app.</p>'}
    ${e.fps ? `<p class="tp-fps"><b>${e.fps.moyenne}</b> FPS sur ${esc(e.fps.jeu)} <span class="discret">${e.date ? 'ensuite' : 'à l\'époque'}, ${pl(e.fps.parties, 'partie')}</span></p>` : ''}
    <footer><span class="discret">${n ? effet : 'Comme maintenant'}</span>${n ? `<button class="principal" data-revenir="${i}">Revenir ici</button>` : ''}</footer></article>`;
}

/** `donnees()` → { journal, sessions, tweaks } ; `revenir(etape, nom)` fait le travail et renvoie true si quelque chose a changé */
export function creerTemps({ donnees, revenir }) {
  const zone = $('#temps');
  let liste = [], ici = 0, occupe = false, molette = 0;

  function placer() {
    zone.querySelectorAll('.tp-carte').forEach((c, i) => {
      const d = i - ici;
      c.style.setProperty('--d', d);
      c.classList.toggle('devant', d === 0);
      c.classList.toggle('passee', d < 0);
      c.classList.toggle('loin', d > 6);
      c.inert = d !== 0;
    });
    zone.querySelectorAll('.tp-dates button').forEach((b, i) => b.setAttribute('aria-current', i === ici));
    zone.querySelector('.tp-dates [aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
    $('#tp-recent').disabled = ici === 0;
    $('#tp-ancien').disabled = ici === liste.length - 1;
  }
  const aller = (i) => { ici = Math.max(0, Math.min(liste.length - 1, i)); placer(); };

  async function charger() {
    const { journal, sessions, tweaks } = await donnees();
    liste = etapes(journal, sessions, tweaks);
    $('#tp-pile').innerHTML = liste.map(carte).join('') || '<p class="tp-vide">Rien à remonter pour l\'instant : l\'app n\'a encore rien changé.</p>';
    $('#tp-dates').innerHTML = liste.map((e, i) => `<button data-i="${i}">${e.date ? jour(e.date, { day: 'numeric', month: 'short' }) : 'Avant'}</button>`).join('');
    zone.classList.toggle('vide', !liste.length);
    if (liste.length) aller(0);
  }
  function fermer() { if (!occupe) zone.hidden = true; }

  $('#tp-fermer').addEventListener('click', fermer);
  $('#tp-recent').addEventListener('click', () => aller(ici - 1));
  $('#tp-ancien').addEventListener('click', () => aller(ici + 1));
  $('#tp-dates').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) aller(+b.dataset.i); });
  zone.addEventListener('wheel', (e) => {
    if (e.target.closest('.tp-dates')) return;
    e.preventDefault();
    // Un cran de molette = un jour ; un pavé tactile envoie plein de petits pas
    molette += e.deltaY;
    if (Math.abs(molette) >= 60) { aller(ici + Math.sign(molette)); molette = 0; }
  }, { passive: false });
  document.addEventListener('keydown', (e) => {
    if (zone.hidden || !$('#fenetre').hidden) return;
    if (e.key === 'Escape') fermer();
    else if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); aller(ici + 1); } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); aller(ici - 1); }
  });
  $('#tp-pile').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-revenir]');
    if (!b || occupe) return;
    occupe = true;
    try {
      const x = liste[+b.dataset.revenir];
      if (await revenir(x.revenir, nomJour(x), b)) await charger();
    } finally { occupe = false; }
  });

  return { async ouvrir() { zone.hidden = false; await charger(); $('#tp-fermer').focus(); } };
}
