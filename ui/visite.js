// Visite guidée : un halo passe d'un endroit à l'autre de l'app, avec une phrase à chaque étape.

const $ = (q) => document.querySelector(q);

export const ETAPES = [
  { page: 'accueil', cible: 'nav [data-page="accueil"]', titre: 'Accueil', texte: 'L\'état de ton PC, ce qu\'il faut corriger et tes jeux.' },
  { cible: 'nav [data-groupe="jeux"]', titre: 'Mes jeux', texte: 'Lance tes jeux, règle-les et regarde tes FPS partie par partie.' },
  { cible: 'nav [data-groupe="optimiser"]', titre: 'Optimiser', texte: 'Les optimisations de Windows, le nettoyage, les pilotes et l\'overclocking.' },
  { cible: 'nav [data-groupe="pc"]', titre: 'Mon PC', texte: 'Tes composants en 3D, tes écrans, et des tests pour ta souris, ton casque, ton micro…' },
  { cible: '#btn-pret', titre: 'Prêt à jouer ?', texte: 'Trois secondes avant une partie : connexion, téléchargements, batterie de ton casque…' },
  { cible: '#btn-probleme', titre: 'Un souci ?', texte: 'Dis ce qui ne va pas, l\'app cherche la cause dans tes mesures.' },
  { cible: '#btn-recherche', titre: 'Tout retrouver', texte: 'Ctrl+K et quelques lettres : un réglage, une page ou un jeu.' },
];

/** Place de la bulle `b` { l, h } à côté du halo `r` { x, y, l, h } dans la fenêtre `f` { l, h } : à droite, sinon dessous, sinon dessus */
export function placerBulle(r, b, f, ecart = 18) {
  const borne = (v, max) => Math.max(12, Math.min(v, max - 12));
  if (r.x + r.l + ecart + b.l <= f.l - 12) return { x: r.x + r.l + ecart, y: borne(r.y + r.h / 2 - b.h / 2, f.h - b.h) };
  const x = borne(r.x + r.l / 2 - b.l / 2, f.l - b.l);
  return r.y + r.h + ecart + b.h <= f.h - 12 ? { x, y: r.y + r.h + ecart } : { x, y: borne(r.y - ecart - b.h, f.h - b.h) };
}

/** `aller(page)` : ouvre une page de l'app */
export function visiter(aller) {
  if ($('#visite')) return;
  const voile = document.createElement('div'), avant = document.activeElement;
  voile.id = 'visite';
  voile.innerHTML = `<div class="vi-halo"></div><div class="vi-bulle" role="dialog" aria-modal="true" aria-labelledby="vi-titre" aria-describedby="vi-texte">
    <strong id="vi-titre"></strong><p id="vi-texte"></p>
    <div class="vi-pied"><span class="vi-points" aria-hidden="true">${ETAPES.map(() => '<i></i>').join('')}</span><button class="petit discret-btn" data-vi="fin">Passer</button><button class="petit principal" data-vi="suite">Suivant</button></div></div>`;
  document.body.append(voile);
  const halo = voile.firstElementChild, bulle = voile.lastElementChild, suite = voile.querySelector('[data-vi="suite"]');
  let i = 0;

  function placer() {
    const el = $(ETAPES[i].cible);
    if (!el) return;
    const c = el.getBoundingClientRect(), m = 6, r = { x: c.x - m, y: c.y - m, l: c.width + 2 * m, h: c.height + 2 * m };
    Object.assign(halo.style, { transform: `translate(${r.x}px, ${r.y}px)`, width: `${r.l}px`, height: `${r.h}px` });
    const p = placerBulle(r, { l: bulle.offsetWidth, h: bulle.offsetHeight }, { l: innerWidth, h: innerHeight });
    bulle.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }
  function montrer(k) {
    i = Math.max(0, k);
    if (i >= ETAPES.length) return fermer();
    const e = ETAPES[i];
    if (e.page) aller(e.page);
    $('#vi-titre').textContent = e.titre;
    $('#vi-texte').textContent = e.texte;
    voile.querySelectorAll('.vi-points i').forEach((p, n) => p.classList.toggle('actif', n === i));
    suite.textContent = i === ETAPES.length - 1 ? 'Compris' : 'Suivant';
    voile.querySelector('[data-vi="fin"]').hidden = i === ETAPES.length - 1;
    $(e.cible)?.scrollIntoView({ block: 'nearest' });
    placer();
    suite.focus({ preventScroll: true });
  }
  function touche(e) {
    // Rien ne doit atteindre l'app derrière le voile
    e.stopPropagation();
    if (e.key === 'Escape') fermer();
    else if (e.key === 'ArrowRight') montrer(i + 1);
    else if (e.key === 'ArrowLeft') montrer(i - 1);
    else if (e.key === 'Tab') {
      const b = [...voile.querySelectorAll('button:not([hidden])')], n = b.indexOf(document.activeElement);
      b[(n + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus();
    } else return;
    e.preventDefault();
  }
  function fermer() {
    removeEventListener('keydown', touche, true);
    removeEventListener('resize', placer);
    voile.remove();
    avant?.focus?.({ preventScroll: true });
  }
  voile.addEventListener('click', (e) => { const b = e.target.closest('[data-vi]'); if (b) b.dataset.vi === 'fin' ? fermer() : montrer(i + 1); });
  addEventListener('keydown', touche, true);
  addEventListener('resize', placer);
  montrer(0);
}
