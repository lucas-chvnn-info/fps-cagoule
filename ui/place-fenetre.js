// « Ce qui prend la place » : analyse d'un disque, puis promenade dans ses dossiers. L'app ne supprime rien ici.

import { chemin, contenu, decrire, grosFichiers, paver } from './place.js';
import { creerBlocs, LARGE, PROFOND } from './place3d.js';

const $ = (q) => document.querySelector(q), { invoke } = window.__TAURI__.core;

export function monterPlace({ octets, signaler }) {
  // Une analyse par disque, gardée tant que l'app reste ouverte
  const e = { scene: null, fichiers: false, suite: [], liste: [], essai: 0, minuteur: 0, retour: null, lettre: '' }, faits = new Map();

  function dire(i) {
    const x = e.liste[i];
    $('#pl-conseil').textContent = x ? `${x.titre} : ${octets(x.octets)}. ${x.conseil || (x.entrer ? 'Clique pour entrer.' : '')}` : e.fichiers ? 'L\'app ne supprime rien : ouvre le dossier et décide.' : 'Clique sur un bloc pour entrer dedans.';
    [...$('#pl-liste').children].forEach((l, k) => l.classList.toggle('vise', k === i));
  }
  function montrer() {
    const ici = e.suite.at(-1), l = e.liste = e.fichiers ? grosFichiers(e.suite[0]) : contenu(ici), max = Math.max(1, ...l.map((x) => x.octets));
    const chemins = e.suite.map((n, k) => { const b = document.createElement('button'); b.textContent = k ? decrire(n.nom).titre : `Disque ${e.lettre}`; b.disabled = k === e.suite.length - 1; b.onclick = () => { e.suite.length = k + 1; montrer(); }; return b; });
    $('#pl-chemin').replaceChildren(...chemins.flatMap((b, k) => (k ? ['›', b] : [b])));
    $('#pl-total').textContent = octets(e.fichiers ? l.reduce((t, x) => t + x.octets, 0) : ici.octets);
    $('#pl-chemin').style.visibility = e.fichiers ? 'hidden' : '';
    for (const b of document.querySelectorAll('#pl-vues button')) b.setAttribute('aria-selected', String((b.dataset.vue === 'fichiers') === e.fichiers));
    $('#pl-liste').replaceChildren(...l.map((x, i) => {
      const li = document.createElement('li'), b = document.createElement('button'), nom = document.createElement('span'), t = document.createElement('b'), barre = document.createElement('i');
      nom.textContent = x.titre; if (x.genre) { const s = document.createElement('small'); s.textContent = `${x.genre} · ${x.ou}`; nom.append(s); } t.textContent = octets(x.octets); barre.style.setProperty('--l', `${(x.octets / max) * 100}%`);
      b.className = 'pl-ligne'; b.disabled = !x.entrer; b.title = x.chemin || x.conseil || x.noeud?.nom || ''; b.append(nom, t, barre); b.onclick = () => entrer(i);
      li.append(b);
      if (x.noeud && !x.noeud.sansChemin) { const o = document.createElement('button'); o.className = 'pl-ouvrir'; o.title = 'Voir dans l\'Explorateur'; o.setAttribute('aria-label', `Voir ${x.titre} dans l'Explorateur`); o.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'; o.onclick = () => invoke('place_ouvrir', { chemin: x.chemin || chemin([...e.suite, x.noeud]) }).catch((m) => signaler(String(m))); li.append(o); }
      li.onmouseenter = () => { e.scene?.designer(i); dire(i); };
      li.onmouseleave = () => { e.scene?.designer(-1); dire(-1); };
      return li;
    }));
    $('#pl-liste').scrollTop = 0;
    const cases = paver(l, LARGE, PROFOND);
    // La hauteur dit la même chose que la surface, en plus doux
    e.scene?.montrer(l.map((x, i) => ({ ...cases[i], h: 0.16 + 1.5 * Math.sqrt(x.octets / max), ton: x.noeud ? 0.25 + 0.75 * (x.octets / max) : 0, titre: x.titre, taille: octets(x.octets) })));
    if (e.fichiers && !l.length) $('#pl-conseil').textContent = 'Aucun gros fichier oublié : vidéos, archives, installateurs et images disque de plus de 100 Mo.';
    else dire(-1);
  }
  function entrer(i) {
    const x = e.liste[i];
    if (!x) return;
    if (!x.entrer) return dire(i);
    e.suite.push(x.noeud);
    montrer();
  }
  async function analyser(lettre, utilise) {
    const moi = ++e.essai;
    $('#place').classList.add('cherche');
    $('#pl-avance').textContent = '0 %';
    $('#pl-compte').textContent = '';
    $('#pl-barre').style.width = '0%';
    e.minuteur = setInterval(async () => {
      const [o, f] = await invoke('place_avancement').catch(() => [0, 0]);
      if (moi !== e.essai) return;
      const p = Math.min(99, Math.round((o / utilise) * 100));
      $('#pl-avance').textContent = `${p} %`;
      $('#pl-barre').style.width = `${p}%`;
      $('#pl-compte').textContent = `${f.toLocaleString('fr-CH')} fichiers`;
    }, 250);
    const r = await invoke('place_analyser', { lettre }).catch((m) => { signaler(String(m)); return null; });
    if (moi !== e.essai) return null;
    clearInterval(e.minuteur);
    $('#place').classList.remove('cherche');
    return r;
  }
  function fermer() {
    e.essai++;
    clearInterval(e.minuteur);
    invoke('place_annuler').catch(() => {});
    e.scene?.detruire();
    e.scene = null;
    $('#place').hidden = true;
    e.retour?.focus?.();
  }
  /** `utilise` : octets occupés du disque */
  async function ouvrir(lettre, utilise) {
    if (!$('#place').hidden) return;
    e.retour = document.activeElement;
    e.lettre = lettre;
    $('#place').hidden = false;
    $('#pl-liste').replaceChildren();
    $('#pl-chemin').replaceChildren();
    $('#pl-total').textContent = '';
    $('#pl-conseil').textContent = '';
    $('#pl-fermer').focus();
    const r = faits.get(lettre) || await analyser(lettre, utilise);
    if ($('#place').hidden) return;
    if (!r) return fermer();
    faits.set(lettre, r);
    // Sans 3D, la liste suffit
    try { e.scene = creerBlocs($('#pl-scene'), { surChoix: entrer, surSurvol: dire }); } catch { e.scene = null; }
    // Fichiers que Windows ne laisse pas lire (points de restauration, autres comptes)
    const cache = r.utilise - r.octets, racine = cache > r.utilise * 0.02 ? { ...r, octets: r.utilise, dedans: [...r.dedans, { nom: 'Protégé par Windows', octets: cache, fichier: true, sansChemin: true }].sort((a, b) => b.octets - a.octets) } : r;
    e.suite = [racine];
    e.fichiers = false;
    montrer();
  }
  $('#pl-vues').addEventListener('click', (ev) => { const v = ev.target.closest('button')?.dataset.vue; if (v && e.suite.length) { e.fichiers = v === 'fichiers'; montrer(); } });
  $('#pl-fermer').addEventListener('click', fermer);
  $('#pl-refaire').addEventListener('click', () => { const { lettre } = e, u = e.suite[0]?.utilise; if (!u) return; faits.delete(lettre); fermer(); ouvrir(lettre, u); });
  document.addEventListener('keydown', (ev) => {
    if ($('#place').hidden || ev.key !== 'Escape') return;
    ev.stopPropagation();
    if (e.suite.length > 1 && !e.fichiers && !$('#place').classList.contains('cherche')) { e.suite.pop(); montrer(); } else fermer();
  });
  return { ouvrir };
}
