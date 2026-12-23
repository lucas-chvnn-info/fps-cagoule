// « Ton année de jeu » en plein écran : les tableaux s'enchaînent tout seuls, comme une story.

import { resumerAnnee, tableaux, ville, heures } from './annee.js';
import { creerVille } from './annee3d.js';
import { preparerCarte } from './carte-semaine.js';

const $ = (q) => document.querySelector(q), DUREE = 7000;
const echapper = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Carte à partager, 1080 × 1350 ; `photo` : la ville, ou null */
export async function dessinerAnnee(toile, r, photo) {
  const { c, texte, ajuste, cadre } = await preparerCarte(toile, { titre: `MON ANNÉE DE JEU ${r.annee}`, sous: `Depuis le ${r.depuis.toLocaleDateString('fr-CH', { day: 'numeric', month: 'long' })}` });
  if (photo) {
    c.save();
    c.beginPath(); c.roundRect(70, 196, 940, 470, 24); c.clip();
    c.drawImage(photo, 70, 196, 940, 470);
    c.restore();
    c.strokeStyle = 'rgba(111,157,255,.35)'; c.lineWidth = 2; c.beginPath(); c.roundRect(70, 196, 940, 470, 24); c.stroke();
  }
  texte(heures(r.secondes), 66, 806, 120);
  texte('de jeu', 72, 852, 32, '#a3a9b8', 500);
  const tuiles = [
    ['Mon jeu', r.jeux[0].nom], ['Parties', r.parties], ['Plus grosse journée', heures(r.grosJour.secondes)],
    r.record && ['Meilleure partie', `${r.record.fps} FPS`], ['Mon jour', r.prefere], ['Jours d\'affilée', r.serie],
  ].filter(Boolean);
  tuiles.forEach(([nom, v], i) => {
    const x = 70 + (i % 3) * 320, y = 896 + Math.floor(i / 3) * 176, l = 300;
    cadre(x, y, l, 156);
    texte(nom, x + 24, y + 46, 25, '#a3a9b8', 500);
    ajuste(String(v), x + 24, y + 114, 50, l - 48);
  });
}

/** `partager(resume, photo)` : appelé par le bouton de la fin. Renvoie { preparer, ouvrir }. */
export function monterAnnee({ partager }) {
  const e = { resume: null, liste: [], i: 0, scene: null, depuis: 0, pause: false, horloge: 0, retour: null };
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function montrer(i) {
    e.i = Math.max(0, Math.min(e.liste.length - 1, i));
    e.depuis = 0;
    const t = e.liste[e.i], zone = $('#annee-texte');
    zone.innerHTML = `<p class="an-petit">${echapper(t.petit)}</p><h2 class="${t.grand.length > 14 ? 'long' : ''}">${echapper(t.grand)}</h2>${t.texte ? `<p class="an-phrase">${echapper(t.texte)}</p>` : ''}${t.barres
      ? `<ul class="an-barres">${t.barres.map((b, k) => `<li style="--p:${Math.max(0.02, b.part)};--k:${k}"><span>${echapper(b.nom)}</span><i></i><b>${b.valeur}</b></li>`).join('')}</ul>` : ''}`;
    // Relance l'apparition du texte
    zone.classList.remove('vient');
    void zone.offsetWidth;
    zone.classList.add('vient');
    $('#annee-fin').hidden = !t.fin;
    e.scene?.aller(t.vue);
    avancement();
  }
  function avancement() {
    [...$('#annee-traits').children].forEach((x, k) => x.style.setProperty('--f', k < e.i ? 1 : k > e.i ? 0 : e.liste[e.i].fin ? 1 : Math.min(1, e.depuis / DUREE)));
  }
  function battre() {
    if (e.pause || document.hidden || e.liste[e.i].fin || calme) return;
    e.depuis += 100;
    if (e.depuis >= DUREE) montrer(e.i + 1);
    else avancement();
  }

  function ouvrir(retour) {
    if (!e.resume) return;
    e.retour = retour;
    $('#annee').hidden = false;
    $('#annee-traits').innerHTML = e.liste.map(() => '<i></i>').join('');
    try { e.scene = creerVille($('#annee-ville'), ville(e.resume)); } catch { e.scene = null; }
    e.pause = false;
    clearInterval(e.horloge);
    e.horloge = setInterval(battre, 100);
    montrer(0);
    $('#annee-fermer').focus({ preventScroll: true });
  }
  function fermer() {
    clearInterval(e.horloge);
    $('#annee').hidden = true;
    e.scene?.detruire();
    e.scene = null;
    e.retour?.focus();
  }

  $('#annee-fermer').addEventListener('click', fermer);
  $('#annee-revoir').addEventListener('click', () => montrer(0));
  $('#annee-partager').addEventListener('click', () => {
    const photo = e.scene?.photo(1410, 705) ?? null;
    fermer();
    partager(e.resume, photo);
  });
  // Clic à gauche : retour ; ailleurs : suite. Garder appuyé met en pause.
  const zone = $('#annee');
  let appui = 0;
  zone.addEventListener('pointerdown', (x) => { if (!x.target.closest('button')) { appui = performance.now(); e.pause = true; } });
  zone.addEventListener('pointerup', (x) => {
    e.pause = false;
    if (!appui || x.target.closest('button')) return;
    const court = performance.now() - appui < 350;
    appui = 0;
    if (court) montrer(e.i + (x.clientX < innerWidth * 0.25 ? -1 : 1));
  });
  zone.addEventListener('pointercancel', () => { e.pause = false; appui = 0; });
  document.addEventListener('keydown', (x) => {
    if (zone.hidden) return;
    if (x.key === 'Escape') fermer();
    else if (x.key === 'ArrowRight') montrer(e.i + 1);
    else if (x.key === 'ArrowLeft') montrer(e.i - 1);
  });

  return {
    /** Calcule l'année ; renvoie le résumé, ou null s'il n'y a pas assez de parties */
    preparer(sessions, annee) {
      e.resume = annee ? resumerAnnee(sessions, annee) : null;
      e.liste = e.resume ? tableaux(e.resume) : [];
      return e.resume;
    },
    ouvrir,
  };
}
