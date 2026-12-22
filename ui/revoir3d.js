// Revoir une manche en 3D : plein écran façon spectateur (joueurs des deux camps, chrono, barre de temps, étages)
import { creerVue3d, chargerPlan, chronoA } from './vue3d.js';
import { momentsCles } from './moments.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const VITESSES = [1, 2, 4, 0.5];
const S = {
  lire: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>',
  fermer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  etages: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 4.5-9 4.5-9-4.5z"/><path d="M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5"/></svg>',
  centrer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><circle cx="12" cy="12" r="2.5"/></svg>',
};

let ouvert = null;

/** titre : texte ; manches : numéros ; charger(n) → Promise<Vue> ; premiere : manche ouverte ; debut : seconde de départ */
export async function ouvrirRevoir({ titre, manches, charger, premiere, debut, icone }) {
  fermerRevoir();
  const boite = document.createElement('div');
  boite.className = 'revoir';
  boite.setAttribute('role', 'dialog');
  boite.setAttribute('aria-modal', 'true');
  boite.setAttribute('aria-label', 'Revoir la manche en 3D');
  boite.innerHTML = `
    <div class="v3-scene rv-scene"></div>
    <div class="rv-haut">
      <div class="rv-titre"><strong></strong><div class="rv-manches" role="tablist"></div></div>
      <div class="rv-chrono"><b></b><small></small></div>
      <button class="rv-bouton rv-fermer" title="Fermer (Échap)" aria-label="Fermer">${S.fermer}</button>
    </div>
    <div class="rv-equipe rv-nous"></div><div class="rv-equipe rv-eux"></div>
    <div class="rv-feed" aria-hidden="true"></div>
    <div class="rv-etages"></div>
    <div class="rv-moments" aria-label="Moments clés"></div>
    <div class="rv-bas">
      <button class="rv-bouton rv-lire" title="Lecture (Espace)" aria-label="Lecture">${S.lire}</button>
      <button class="rv-bouton rv-vitesse" title="Vitesse">1×</button>
      <div class="rv-temps"><div class="rv-prepa"></div><div class="rv-passe"></div><div class="rv-reperes"></div>
        <input type="range" min="0" max="100" step="0.1" value="0" aria-label="Moment de la manche"></div>
    </div>
    <div class="rv-attente"><span class="rv-roue"></span><p>Lecture du replay…</p></div>`;
  document.body.append(boite);
  const $ = (q) => boite.querySelector(q);
  const etat = { vue3d: null, vue: null, vitesse: 0, manche: null, demande: 0, focus: document.activeElement };
  $('.rv-titre strong').textContent = titre;
  requestAnimationFrame(() => boite.classList.add('visible'));

  const curseur = $('input');
  function temps(t) {
    const v = etat.vue;
    if (!v) return;
    curseur.value = t;
    $('.rv-passe').style.width = `${(t / v.duree) * 100}%`;
    const c = chronoA(v.chrono, t);
    if ($('.rv-chrono b').textContent !== c.texte) $('.rv-chrono b').textContent = c.texte;
    $('.rv-chrono small').textContent = c.phase;
    $('.rv-chrono').classList.toggle('pose', c.phase === 'Désamorceur posé');
    // Joueurs tombés et kills déjà faits
    boite.querySelectorAll('.rv-joueur').forEach((e) => {
      const n = e.dataset.joueur, mort = v.morts.some((m) => m.victime === n && m.t <= t), k = v.morts.filter((m) => m.tueur === n && m.t <= t).length;
      e.classList.toggle('mort', mort);
      const z = e.querySelector('.rv-kills');
      if (z.dataset.n !== String(k)) { z.dataset.n = k; z.innerHTML = '<i></i>'.repeat(k); }
    });
    const feed = v.morts.filter((m) => m.t <= t && t - m.t < 7).map((m) => `<div><span class="${campDe(m.tueur)}">${esc(m.tueur)}</span>${m.headshot ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg>'}<span class="${campDe(m.victime)}">${esc(m.victime)}</span></div>`).join('');
    boite.querySelectorAll('.rv-moments button').forEach((b) => b.classList.toggle('actif', t >= b.dataset.moment - 4 && t < Number(b.dataset.moment) + 3));
    const f = $('.rv-feed');
    if (f.dataset.h !== feed) { f.dataset.h = feed; f.innerHTML = feed; }
  }
  const campDe = (p) => {
    const v = etat.vue, moi = v.joueurs.find((j) => j.pseudo === v.moi), j = v.joueurs.find((x) => x.pseudo === p);
    return p === v.moi ? 'moi' : moi && j?.equipe === moi.equipe ? 'allie' : 'ennemi';
  };

  async function ouvrirManche(n) {
    const demande = ++etat.demande;
    etat.manche = n;
    $('.rv-manches').innerHTML = manches.length > 1 ? manches.map((m) => `<button role="tab" aria-selected="${m === n}" class="${m === n ? 'actif' : ''}" data-manche="${m}" title="Manche ${m}">${m}</button>`).join('') : '';
    const attente = $('.rv-attente');
    attente.hidden = false;
    attente.classList.remove('erreur');
    attente.querySelector('p').textContent = 'Lecture du replay…';
    try {
      const vue = await charger(n);
      const plan = await chargerPlan(vue.map, vue);
      if (demande !== etat.demande || !boite.isConnected) return;
      etat.vue3d?.detruire();
      etat.vue = vue;
      curseur.max = vue.duree;
      const action = vue.chrono[1]?.[0] ?? 0;
      $('.rv-prepa').style.width = `${(action / vue.duree) * 100}%`;
      const moi = vue.joueurs.find((j) => j.pseudo === vue.moi), nous = vue.joueurs.filter((j) => j.equipe === (moi?.equipe ?? 0)), eux = vue.joueurs.filter((j) => !nous.includes(j));
      const carte = (j) => `<button class="rv-joueur ${campDe(j.pseudo)}" data-joueur="${esc(j.pseudo)}" title="Suivre ${esc(j.pseudo)}${j.operateur ? ` (${esc(j.operateur)})` : ''}">${icone(j.operateur || '')}<span><b>${esc(j.pseudo === vue.moi ? 'Toi' : j.pseudo)}</b><small>${esc(j.operateur || '')}</small></span><em class="rv-kills"></em></button>`;
      $('.rv-nous').innerHTML = nous.map(carte).join('');
      $('.rv-eux').innerHTML = eux.map(carte).join('');
      $('.rv-reperes').innerHTML = vue.morts.map((m) => `<button class="${campDe(m.tueur)}" style="left:${(m.t / vue.duree) * 100}%" data-t="${m.t}" title="${esc(m.tueur)} tue ${esc(m.victime)}${m.headshot ? ' (tête)' : ''}" aria-label="${esc(m.tueur)} tue ${esc(m.victime)}"></button>`).join('')
        + vue.chrono.slice(2).map(([t]) => `<i class="pose" style="left:${(t / vue.duree) * 100}%" title="Désamorceur posé"></i>`).join('');
      $('.rv-moments').innerHTML = momentsCles(vue).map((m) => `<button class="${m.genre}" data-moment="${m.t}" data-qui="${esc(m.joueur || '')}" title="Voir ce moment"><i></i>${esc(m.titre)}</button>`).join('');
      const scene = $('.rv-scene');
      const v3 = creerVue3d(scene, { vue, plan, icone, surTemps: temps, surLecture: (oui) => { const b = $('.rv-lire'); b.innerHTML = oui ? S.pause : S.lire; b.title = oui ? 'Pause (Espace)' : 'Lecture (Espace)'; }, debutA: n === premiere && debut != null ? debut : action });
      etat.vue3d = v3;
      v3.vitesse(VITESSES[etat.vitesse]);
      scene.addEventListener('suivi', (x) => boite.querySelectorAll('.rv-joueur').forEach((b) => b.classList.toggle('suivi', b.dataset.joueur === x.detail)));
      // Étages : du plus haut au plus bas, comme dans la réalité
      $('.rv-etages').innerHTML = (v3.etages.length > 1 ? v3.etages.map((z, i) => `<button data-etage="${i}" title="Étage ${i + 1} seul">${i + 1}</button>`).reverse().join('') + `<button data-ecart class="rv-ecart" title="Écarter les étages" aria-pressed="false">${S.etages}</button>` : '') + `<button data-centrer title="Recentrer">${S.centrer}</button>`;
      temps(v3.t);
      attente.hidden = true;
      if (!plan) attente.hidden = true;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches && debut == null) setTimeout(() => etat.vue3d === v3 && v3.lire(true), 500);
    } catch (e) {
      if (demande !== etat.demande) return;
      attente.classList.add('erreur');
      attente.querySelector('p').textContent = String(e?.message || e);
    }
  }

  boite.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const v = etat.vue3d;
    if (b.classList.contains('rv-fermer')) return fermerRevoir();
    if (b.dataset.manche) return ouvrirManche(Number(b.dataset.manche));
    if (!v) return;
    if (b.classList.contains('rv-lire')) v.lire(!v.joue);
    else if (b.classList.contains('rv-vitesse')) {
      etat.vitesse = (etat.vitesse + 1) % VITESSES.length;
      b.textContent = `${String(VITESSES[etat.vitesse]).replace('.', ',')}×`;
      v.vitesse(VITESSES[etat.vitesse]);
    } else if (b.classList.contains('rv-joueur')) v.suivre(b.dataset.joueur);
    else if (b.dataset.moment) {
      if (b.dataset.qui && !boite.querySelector(`.rv-joueur.suivi[data-joueur="${CSS.escape(b.dataset.qui)}"]`)) v.suivre(b.dataset.qui);
      v.aller(Number(b.dataset.moment) - 4);
      v.lire(true);
    } else if (b.dataset.t) v.aller(Number(b.dataset.t) - 3);
    else if (b.dataset.etage) {
      const actif = b.classList.toggle('actif');
      boite.querySelectorAll('[data-etage]').forEach((x) => x !== b && x.classList.remove('actif'));
      v.etage(actif ? Number(b.dataset.etage) : -1);
    } else if ('ecart' in b.dataset) {
      const oui = b.classList.toggle('actif');
      b.setAttribute('aria-pressed', oui);
      v.ecarter(oui);
    } else if ('centrer' in b.dataset) v.recentrer();
  });
  curseur.addEventListener('input', () => etat.vue3d?.aller(Number(curseur.value)));
  const touche = (e) => {
    const v = etat.vue3d;
    e.stopPropagation(); // les raccourcis du lecteur de clips, dessous, ne bougent pas
    if (e.key === 'Escape') return fermerRevoir();
    if (!v) return;
    if (e.key === ' ') { e.preventDefault(); v.lire(!v.joue); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); v.aller(v.t - 5); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); v.aller(v.t + 5); }
  };
  document.addEventListener('keydown', touche, true);
  // App réduite dans la barre : la lecture s'arrête
  const cache = () => document.hidden && etat.vue3d?.lire(false);
  document.addEventListener('visibilitychange', cache);
  ouvert = () => {
    document.removeEventListener('keydown', touche, true);
    document.removeEventListener('visibilitychange', cache);
    etat.demande++;
    etat.vue3d?.detruire();
    boite.classList.remove('visible');
    setTimeout(() => boite.remove(), 220);
    etat.focus?.focus?.();
  };
  await ouvrirManche(premiere ?? manches[0]);
}

export function fermerRevoir() {
  ouvert?.();
  ouvert = null;
}
