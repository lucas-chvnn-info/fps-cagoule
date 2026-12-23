// Duel de PC : les deux PC face à face, puis les manches une par une.

import { comparerPc, ecrire, lire } from './duel.js';
import { creerPc3d } from './pc3d.js';

const $ = (q) => document.querySelector(q);

/** `moi()` : { nom, lignes, bench, fps, materiel } de ce PC, ou null si l'analyse n'est pas prête */
export function monterDuel({ moi, signaler, occuper }) {
  const boite = $('#duel'), vues = [];
  let retour = null, ici = null, suite = 0;
  const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vider = (k) => { vues[k]?.detruire(); vues[k] = null; };

  function poser(cote, d) {
    const k = cote === 'a' ? 0 : 1, zone = $(`#du-pc-${cote}`);
    vider(k);
    zone.replaceChildren();
    zone.classList.toggle('portable', d.materiel.portable);
    if (!d.materiel.portable) try { vues[k] = creerPc3d(zone, { materiel: d.materiel, simple: true, arrivee: !calme() }); } catch { zone.classList.add('portable'); }
    $(`#du-lignes-${cote}`).replaceChildren(...d.lignes.map(([nom, v]) => Object.assign(document.createElement('li'), { textContent: v, title: nom })));
  }
  function attendre() {
    suite++;
    vider(1);
    boite.classList.remove('joue');
    $('#du-manches').replaceChildren();
    $('#du-pc-b').replaceChildren();
    $('#du-lignes-b').replaceChildren();
    $('#du-nom-b').textContent = 'Ton pote';
    $('#du-titre').textContent = 'Duel de PC';
    $('#du-code').value = '';
  }
  async function jouer(autre) {
    const moi = ++suite, r = comparerPc({ ...ici, nom: $('#du-nom').value }, autre);
    $('#du-nom-b').textContent = autre.nom;
    poser('b', autre);
    boite.classList.add('joue');
    $('#du-titre').textContent = `${ici.nom || 'Toi'} contre ${autre.nom}`;
    const lignes = r.manches.map((m) => {
      const li = document.createElement('li'), max = Math.max(m.a, m.b), valeur = (v, q) => { const b = document.createElement('b'); b.textContent = v.toLocaleString('fr-CH'); b.className = m.gagne === q ? 'gagne' : ''; return b; };
      const barre = (v, q) => { const i = document.createElement('i'); i.className = `${q}${m.gagne === q ? ' gagne' : ''}`; i.style.setProperty('--l', `${(v / max) * 100}%`); return i; };
      const nom = document.createElement('span');
      nom.textContent = m.nom;
      nom.title = m.unite;
      li.append(valeur(m.a, 'a'), barre(m.a, 'a'), nom, barre(m.b, 'b'), valeur(m.b, 'b'));
      return li;
    });
    $('#du-manches').replaceChildren(...lignes);
    $('#du-score').textContent = '';
    for (const l of lignes) {
      if (!calme()) await new Promise((ok) => setTimeout(ok, 380));
      if (moi !== suite) return;
      l.classList.add('vue');
    }
    if (!calme()) await new Promise((ok) => setTimeout(ok, 500));
    if (moi !== suite) return;
    $('#du-titre').textContent = r.titre;
    $('#du-score').textContent = r.manches.length ? `${r.a} à ${r.b}` : 'Lancez tous les deux le benchmark, ou jouez à un même jeu.';
  }
  async function ouvrir() {
    ici = await moi();
    if (!ici) return signaler('Lance d\'abord l\'analyse de ton PC.');
    retour = document.activeElement;
    occuper(true);
    boite.hidden = false;
    $('#du-nom').value = localStorage.getItem('duelNom') || '';
    ici.nom = $('#du-nom').value;
    attendre();
    poser('a', ici);
    $('#du-conseil').hidden = !!ici.bench;
    $('#du-copier').focus();
  }
  function fermer() {
    suite++;
    vider(0);
    vider(1);
    boite.hidden = true;
    occuper(false);
    retour?.focus?.();
  }
  $('#du-nom').addEventListener('input', (e) => { ici.nom = e.target.value.trim(); localStorage.setItem('duelNom', ici.nom); });
  $('#du-copier').addEventListener('click', () => navigator.clipboard.writeText(ecrire(ici)).then(() => signaler('Code copié. Envoie-le à ton pote, et demande-lui le sien.'), () => signaler('Copie impossible.')));
  const lancer = () => { try { jouer(lire($('#du-code').value)); } catch (e) { signaler(e.message); } };
  // Collé : le duel part tout seul
  $('#du-code').addEventListener('input', (e) => { if (/^\s*FPS[CD]1-\S{40,}/.test(e.target.value)) lancer(); });
  $('#du-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lancer(); } });
  $('#du-autre').addEventListener('click', () => { attendre(); $('#du-code').focus(); });
  $('#du-fermer').addEventListener('click', fermer);
  document.addEventListener('keydown', (e) => { if (!boite.hidden && e.key === 'Escape') { e.stopPropagation(); fermer(); } });
  return { ouvrir };
}
