// Test de l'écran en plein écran : fréquence réelle, traînées, pixels morts, noirs et blancs.

import { creerVaisseaux } from './vaisseaux3d.js';
import { couloirs, mesurer, verdict } from './essai-ecran-mesure.js';

const $ = (q) => document.querySelector(q);
const appel = (c, a) => window.__TAURI__.core.invoke(c, a);
const ECRAN = window.ECRAN || {}, corps = document.body;
const TESTS = ['fluidite', 'trainees', 'pixels', 'niveaux'];
const COULEURS = [['noir', '#000'], ['blanc', '#fff'], ['rouge', '#f00'], ['vert', '#0f0'], ['bleu', '#00f']];
const FONDS = [[0.02, 0.02, 0.025], [0.33, 0.34, 0.36], [0.93, 0.93, 0.94]], SOMBRES = [[0.063, 0.067, 0.078], [0.075, 0.08, 0.092], [0.063, 0.067, 0.078]];

let test = 'fluidite', couleur = 0, image = 0, voies = null, heures = [], lu = null;
let vaisseaux = null;
try { vaisseaux = creerVaisseaux($('#toile')); } catch { /* sans 3D, la fréquence et les autres tests restent utilisables */ }

$('#nom').textContent = ECRAN.nom || 'Ton écran';
const cases = (l) => l.map((v) => `<i style="background:rgb(${v},${v},${v})"><span>${v}</span></i>`).join('');
$('.noirs').innerHTML = cases([2, 4, 6, 8, 10, 13, 16, 20, 25, 30]);
$('.blancs').innerHTML = cases([253, 251, 249, 247, 245, 242, 239, 235, 230, 225]);

function ecrire(titre, texte, etat = '') {
  $('#titre').textContent = titre;
  $('#texte').textContent = texte;
  $('#fiche').className = etat;
}
function expliquer() {
  if (test === 'fluidite') {
    if (!lu) return ecrire('Mesure…', 'Deux secondes.');
    const v = verdict({ hz: lu.hz, regle: ECRAN.hz, max: ECRAN.max });
    return ecrire(v.titre, v.texte, v.etat);
  }
  if (test === 'trainees') return ecrire('Suis un vaisseau des yeux', 'Une ombre derrière lui : monte « Overdrive » ou « Response Time » dans le menu de l\'écran. Un halo clair : baisse-le.');
  if (test === 'pixels') return ecrire(`Écran ${COULEURS[couleur][0]}`, 'Cherche un point d\'une autre couleur. Clique pour la couleur suivante.');
  ecrire('Compte les cases', 'Tu dois en voir 10 en haut et 10 en bas. S\'il en manque en haut, des ennemis se cachent dans le noir : monte la luminosité ou « Black Equalizer ».');
}
function choisir(t) {
  test = t;
  corps.dataset.test = t;
  couleur = 0;
  peindre();
  for (const b of document.querySelectorAll('#barre [data-test]')) { b.classList.toggle('actif', b.dataset.test === t); b.setAttribute('aria-pressed', b.dataset.test === t); }
  expliquer();
  reveiller();
}
function peindre() { $('#couleur').style.background = COULEURS[couleur][1]; }
function suivante() {
  if (test !== 'pixels') return;
  couleur = (couleur + 1) % COULEURS.length;
  peindre();
  expliquer();
}

let repos = null;
function reveiller() {
  corps.classList.remove('calme');
  clearTimeout(repos);
  repos = setTimeout(() => corps.classList.add('calme'), 3500);
}

function tourner(ms) {
  requestAnimationFrame(tourner);
  image++;
  heures.push(ms);
  // Mesure sur deux secondes, renouvelée : la fréquence peut changer pendant le test
  if (ms - heures[0] > 2000) {
    const m = mesurer(heures);
    heures = [ms];
    if (m) {
      const change = !lu || Math.abs(m.hz - lu.hz) > 1.5;
      lu = m;
      if (change) {
        voies = couloirs(m.hz, innerWidth * devicePixelRatio);
        document.querySelectorAll('#couloirs span').forEach((s, i) => { s.textContent = `${voies[i].hz} images par seconde`; });
        if (test === 'fluidite') expliquer();
      }
    }
  }
  if (!vaisseaux || test === 'pixels' || test === 'niveaux') return;
  const v = voies || couloirs(ECRAN.hz || 60, innerWidth * devicePixelRatio);
  vaisseaux.dessiner(v.map((voie, i) => ({ x: (test === 'fluidite' ? voie : v[0]).place(image), fond: (test === 'fluidite' ? SOMBRES : FONDS)[i], roulis: Math.floor(image / (test === 'fluidite' ? voie.saut : 1)) * (test === 'fluidite' ? voie.saut : 1) / v[0].hz })));
}

for (const b of document.querySelectorAll('#barre [data-test]')) b.addEventListener('click', () => choisir(b.dataset.test));
const fermer = () => appel('essai_ecran_fermer');
$('#fermer').addEventListener('click', fermer);
$('#couleur').addEventListener('click', suivante);
addEventListener('mousemove', reveiller);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return fermer();
  const n = TESTS.indexOf(test);
  if (e.key === 'ArrowRight') choisir(TESTS[(n + 1) % TESTS.length]);
  if (e.key === 'ArrowLeft') choisir(TESTS[(n + TESTS.length - 1) % TESTS.length]);
  if (e.key === ' ' && document.activeElement?.tagName !== 'BUTTON') suivante();
});
// Une fenêtre cachée ne reçoit plus d'images : la mesure repart de zéro au retour
document.addEventListener('visibilitychange', () => { heures = []; });
choisir('fluidite');
requestAnimationFrame(tourner);
