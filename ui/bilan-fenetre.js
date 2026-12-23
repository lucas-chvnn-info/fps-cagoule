import { resumerPartie } from './bilan.js';

const $ = (q) => document.querySelector(q), { invoke } = window.__TAURI__.core, { partie, habitude } = window.BILAN;
const r = resumerPartie(partie, habitude), fermer = (quoi) => invoke('bilan_fermer', { quoi });
const min = Math.round(partie.duree_s / 60);

$('#jeu').textContent = partie.jeu;
$('#duree').textContent = min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`;
$('#ecart').textContent = r.ecart == null ? '' : r.ecart > 0 ? `+${r.ecart} %` : r.ecart < 0 ? `${r.ecart} %` : 'comme d\'habitude';
$('#ecart').className = r.ecart > 0 ? 'mieux' : r.ecart <= -8 ? 'moins' : '';
$('#ecart').title = 'Par rapport à tes dernières parties de ce jeu';
$('#mot').textContent = r.mot ?? '';
$('#mot').classList.toggle('moins', r.alerte);
$('#conseil').textContent = r.conseil;
document.body.classList.toggle('plante', !!r.plante);

// Courbe de la partie, qui se dessine de gauche à droite
const c = partie.courbe || [], max = Math.max(...c, 1), bas = Math.min(...c, max * 0.6);
if (c.length > 1) {
  const pts = c.map((v, i) => `${((i / (c.length - 1)) * 360).toFixed(1)},${(6 + (1 - (v - bas) / (max - bas || 1)) * 38).toFixed(1)}`).join(' L');
  $('#trait').setAttribute('d', `M${pts}`);
  $('#fond').setAttribute('d', `M0,50 L${pts} L360,50 Z`);
}

const calme = matchMedia('(prefers-reduced-motion: reduce)').matches, debut = performance.now();
(function compter(t) {
  const p = calme ? 1 : Math.min(1, Math.max(0, (t - debut) / 900));
  $('#fps').textContent = Math.round(r.fps * (1 - (1 - p) ** 3));
  if (p < 1) requestAnimationFrame(compter);
})(debut);

// Se ferme seule ; la souris dessus la retient
$('#temps').addEventListener('animationend', () => fermer(null));
$('#voir').addEventListener('click', () => fermer('detail'));
$('#jamais').addEventListener('click', () => fermer('jamais'));
$('#fermer').addEventListener('click', () => fermer(null));
