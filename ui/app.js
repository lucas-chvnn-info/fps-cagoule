import { resumerSemaine, dessinerSemaineCarte } from './carte-semaine.js';
import { conseils } from './coach.js';
import { creerEcran3d } from './ecran3d.js';
import { evaluer } from './evaluer.js';
import { creerVue3d, chargerPlan } from './vue3d.js';
import { ouvrirRevoir, fermerRevoir } from './revoir3d.js';
import { creerPc3d, materiel3d } from './pc3d.js';
import { choisirMoments } from './bestof.js';
import { fichesPc } from './composants.js';
import { CHOIX, COULEURS, configurer, phraseDetection } from './monpc.js';
import { creerChaleur, pointsDe, resumer } from './chaleur3d.js';
import { NIVEAUX, calculer, comparer, resumerR6 } from './trophees.js';
import { creerTrophees3d } from './trophees3d.js';
import { impact, conseilImpact } from './impact.js';
import { testerGpu, preparerStabilite, references, testerStabilite } from './benchmark-gpu.js';

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

const $ = (sel) => document.querySelector(sel);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const Go = 1024 ** 3;

let etat = { plan_perso: null };
let derniereAnalyse = null;
let tweaks = [];
let profils = [];
let reglages = null;
/** Carte graphique principale : { fabricant: nvidia | amd | intel, nom, dediee } */
let carte = null;

function toast(texte, duree = 4000) {
  const t = $('#toast');
  t.textContent = texte;
  t.hidden = false;
  clearTimeout(toast.minuteur);
  toast.minuteur = setTimeout(() => (t.hidden = true), duree);
}

async function appel(cmd, args, bouton) {
  bouton?.classList.add('chargement');
  try {
    return await invoke(cmd, args);
  } catch (e) {
    toast(`Erreur : ${e}`, 7000);
    throw e;
  } finally {
    bouton?.classList.remove('chargement');
  }
}

// L'app en arrière-plan : les animations de décor s'arrêtent
const sommeil = () => document.documentElement.classList.toggle('endormi', document.hidden || !document.hasFocus());
for (const e of ['focus', 'blur']) addEventListener(e, sommeil);
document.addEventListener('visibilitychange', sommeil);

// Navigation
document.querySelectorAll('button[data-page]').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('button[data-page], .page').forEach((e) => e.classList.remove('actif'));
    b.classList.add('actif');
    $(`#page-${b.dataset.page}`).classList.add('actif');
    afficherPc3d(derniereAnalyse);
    if (b.dataset.page !== 'r6') fermerChaleur();
    if (b.dataset.page === 'accueil') chargerTableau();
    if (b.dataset.page === 'optimisations') {
      chargerTweaks();
      chargerDemarrage();
    }
    if (b.dataset.page === 'analyse') {
      chargerCartes();
      chargerMemoire();
      chargerBios();
    }
    if (b.dataset.page === 'jeux') chargerStatsCarrousel();
    if (b.dataset.page === 'benchmark') chargerBenchmarks();
    if (b.dataset.page === 'oc') {
      chargerOc();
      chargerProcesseur();
    }
    if (b.dataset.page === 'nettoyage') {
      if (!nettoyage) analyserNettoyage();
      if (!espaceLu) afficherEspace();
      chargerProgrammes();
      chargerApplis();
    }
    if (b.dataset.page === 'ecrans') chargerEcrans();
    if (b.dataset.page === 'pilotes') chargerPilotes();
    if (b.dataset.page === 'fps') chargerSessions();
    if (b.dataset.page === 'trophees') chargerTrophees(); else fermerTrophees();
    if (b.dataset.page === 'clips') chargerClips();
    if (b.dataset.page === 'r6') chargerR6();
    if (b.dataset.page === 'reglages') chargerOngletReglages();
    if (b.dataset.page === 'jeux') {
      chargerChoixFermer();
      chargerModesJeu();
      chargerJeux();
    }
  })
);

/* Menu : réduit aux icônes par défaut ; le bouton du haut affiche le texte (choix gardé) */
function reduireMenu(reduit) {
  document.body.classList.toggle('menu-reduit', reduit);
  $('#btn-menu').setAttribute('aria-expanded', String(!reduit));
  $('#btn-menu').title = reduit ? 'Afficher le texte du menu' : 'Réduire le menu';
  // Menu réduit : le nom de chaque page en info-bulle
  document.querySelectorAll('nav button[data-page]').forEach((b) => (b.title = reduit ? b.querySelector('span')?.textContent || '' : ''));
  $('#btn-recherche').title = reduit ? 'Rechercher (Ctrl+K)' : 'Rechercher un réglage, une page, un jeu';
  try {
    localStorage.setItem('menuTexte', reduit ? '0' : '1');
  } catch {}
}
{
  let texte = false;
  try {
    texte = localStorage.getItem('menuTexte') === '1';
  } catch {}
  reduireMenu(!texte);
}
$('#btn-menu').addEventListener('click', () => reduireMenu(!document.body.classList.contains('menu-reduit')));

function allerA(page) {
  document.querySelector(`button[data-page="${page}"]`).click();
}

/* ---------- Analyse et score ---------- */

function memoriserAnalyse(info) {
  derniereAnalyse = info;
  try { localStorage.setItem('analyse', JSON.stringify(info)); } catch {}
}

let extraAnalyse = {};
let scoreAffiche = 0;
let analyseEnCours = false;
let nettoyageAnalyse = null;
let jeuxAnalyse = null;

/** Ce que l'analyse complète ajoute au score (voir evaluer.js) */
function calculerExtra() {
  const ex = { ...extraAnalyse };
  ex.surBatterie = !!etat.alimentation?.sur_batterie;
  ex.economiseur = !!etat.alimentation?.economiseur;
  if (tweaks.length) {
    ex.recommandeesInactives = tweaks.filter((t) => t.disponible && !t.actif && !t.attente && t.niveau === 'recommande').length;
    ex.attente = tweaks.filter((t) => t.attente).length;
  }
  if (nettoyageAnalyse) ex.nettoyable = nettoyageAnalyse.filter((c) => c.defaut).reduce((t, c) => t + c.octets, 0);
  if (applis.length || nettoyageAnalyse) ex.applis = applis.filter((a) => a.defaut).length;
  if (jeuxAnalyse) ex.jeux = jeuxAnalyse.filter((j) => j.fichiers && !j.optimise && j.reglages.length).map((j) => j.nom);
  extraAnalyse = ex;
  try {
    localStorage.setItem('extra', JSON.stringify(ex));
  } catch {}
  return ex;
}

function animerScore(cible) {
  const depart = scoreAffiche;
  const debut = performance.now();
  const duree = 900;
  const etape = () => {
    const p = Math.max(0, Math.min(1, (performance.now() - debut) / duree));
    const v = Math.round(depart + (cible - depart) * (1 - Math.pow(1 - p, 3)));
    $('#score').textContent = v;
    if (p < 1) requestAnimationFrame(etape);
  };
  requestAnimationFrame(etape);
  scoreAffiche = cible;
}

const BOUTONS_CORRECTIF = {
  nettoyer: ['Nettoyer', 'nettoyer'],
  nettoyage: ['Nettoyer', 'nettoyer'],
  optimiser: ['Optimiser', 'optimiser'],
  msconfig: ['Retirer la limite', 'msconfig'],
  redemarrer: ['Redémarrer', 'redemarrer'],
  pilotes: ['Voir', 'pilotes'],
  demarrage: ['Gérer', 'demarrage'],
  applis: ['Voir', 'applis'],
  jeux: ['Voir', 'jeux'],
  memoire: ['Voir', 'memoire'],
  bios: ['Voir le guide', 'bios'],
};

function afficherScore() {
  if (!derniereAnalyse) return;
  const info = demarrage ? { ...derniereAnalyse, demarrage: demarrage.filter((p) => p.actif) } : derniereAnalyse;
  const { score, problemes } = evaluer(info, { planPerso: [etat.plan_perso, etat.plan_max], extra: calculerExtra() });
  animerScore(score);
  const anneau = $('#anneau');
  anneau.style.strokeDashoffset = 326.7 * (1 - score / 100);
  anneau.style.stroke = score >= 80 ? 'var(--accent-clair)' : score >= 55 ? 'var(--orange)' : 'var(--rouge)';
  let depart = null;
  try {
    depart = JSON.parse(localStorage.getItem('scoreDepart'));
    if (!depart) localStorage.setItem('scoreDepart', JSON.stringify({ score, date: new Date().toISOString() }));
  } catch {}
  $('#score-depart').hidden = !(depart && score > depart.score);
  if (depart && score > depart.score) $('#score-depart').innerHTML = `Avant FPS Cagoule : ${depart.score} → <span class="gain">${score} aujourd'hui (+${score - depart.score})</span>`;
  $('#score-texte').textContent =
    score >= 90 ? 'Au top' : score >= 70 ? 'Encore un peu de FPS à gagner' : 'Ton PC peut faire mieux';
  if (derniereAnalyse.date) {
    const min = Math.round((Date.now() - new Date(derniereAnalyse.date)) / 60000);
    $('#date-derniere').textContent = `Dernière analyse : ${min < 1 ? "à l'instant" : min < 60 ? `il y a ${min} min` : min < 1440 ? `il y a ${Math.round(min / 60)} h` : new Date(derniereAnalyse.date).toLocaleDateString('fr-CH')}`;
  }

  const ids = new Set(tweaks.map((t) => t.id));
  $('#problemes').innerHTML = problemes.length
    ? problemes
        .map((p, i) => {
          let bouton = '';
          const b = BOUTONS_CORRECTIF[p.correctif];
          if (b) bouton = `<button class="petit ${['nettoyer', 'optimiser', 'msconfig', 'redemarrer'].includes(b[1]) ? 'principal' : ''}" data-action="${b[1]}">${b[0]}</button>`;
          else if (p.correctif && (ids.has(p.correctif) || !tweaks.length)) bouton = `<button class="petit principal" data-tweak="${esc(p.correctif)}">Corriger</button>`;
          return `<li class="probleme" style="animation-delay:${i * 40}ms" title="${esc(p.detail)}"><span class="point ${p.gravite}"></span><div><strong>${esc(p.titre)}</strong></div>${bouton}</li>`;
        })
        .join('')
    : '<li class="ok">Rien à corriger</li>';
  $('#btn-tout-corriger').hidden = !correctifsAuto(problemes).length;
  afficherMateriel();
}

/** Problèmes que l'app peut corriger seule, sans choix à faire */
function correctifsAuto(problemes) {
  const ids = new Set(tweaks.map((t) => t.id));
  return problemes.filter((p) => ['optimiser', 'nettoyer', 'nettoyage', 'msconfig'].includes(p.correctif) || ids.has(p.correctif));
}

async function nettoyerRapide(bouton) {
  const ids = (nettoyageAnalyse || []).filter((c) => c.defaut && c.octets).map((c) => c.id);
  if (!ids.length) return 0;
  const bilan = await appel('nettoyage_nettoyer', { ids }, bouton);
  return bilan.reduce((t, b) => t + b.octets, 0);
}

async function reparerMsconfig(bouton) {
  const r = await appel('reparer_msconfig', {}, bouton);
  if (r.length) toast('Limite msconfig retirée. Redémarre ton PC pour récupérer tous tes cœurs et ta mémoire.', 8000);
}

$('#problemes').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const action = b.dataset.action;
  try {
    if (action === 'nettoyer') {
      const o = await nettoyerRapide(b);
      toast(`${formatOctets(o)} libérés.`);
      nettoyageAnalyse = await invoke('nettoyage_analyser');
    } else if (action === 'optimiser') {
      await optimiserTout(false, b);
    } else if (action === 'msconfig') {
      if (!(await confirmer('Retirer la limite msconfig', "<p>L'option « Nombre de processeurs » ou « Mémoire maximale » de msconfig va être retirée : Windows utilisera de nouveau tout ton PC après un redémarrage. BitLocker est suspendu le temps de ce redémarrage.</p>", 'Retirer'))) return;
      await reparerMsconfig(b);
      memoriserAnalyse(await invoke('analyser'));
    } else if (action === 'redemarrer') {
      return $('#btn-redemarrer').click();
    } else if (action === 'demarrage') {
      allerA('optimisations');
      return choisirCategorie('demarrage');
    } else if (action === 'applis') return allerA('nettoyage');
    else if (action === 'jeux') return allerA('jeux');
    else if (action === 'memoire') {
      allerA('analyse');
      return setTimeout(() => $('#carte-memoire').scrollIntoView({ behavior: 'smooth' }), 150);
    }
    else if (action === 'pilotes') return allerA('pilotes');
    else if (action === 'bios') {
      allerA('analyse');
      return setTimeout(() => $('#carte-bios').scrollIntoView({ behavior: 'smooth' }), 150);
    }
    else if (b.dataset.tweak) {
      await appliquerTweaks([b.dataset.tweak], b);
      memoriserAnalyse(await invoke('analyser'));
    }
  } catch {}
  afficherScore();
});

$('#btn-tout-corriger').addEventListener('click', async (e) => {
  const info = demarrage ? { ...derniereAnalyse, demarrage: demarrage.filter((p) => p.actif) } : derniereAnalyse;
  const liste = correctifsAuto(evaluer(info, { planPerso: [etat.plan_perso, etat.plan_max], extra: extraAnalyse }).problemes);
  const ok = await confirmer(
    'Tout corriger',
    `<p>FPS Cagoule va corriger :</p><ul>${liste.map((p) => `<li>${esc(p.titre)}</li>`).join('')}</ul><p>Tout reste annulable depuis la page Optimisations (sauf les fichiers nettoyés).</p>`,
    'Tout corriger'
  );
  if (!ok) return;
  const bouton = e.target;
  bouton.classList.add('chargement');
  try {
    // Toutes les optimisations d'un coup (un seul point de restauration)
    const ids = new Set(liste.filter((p) => tweaks.some((t) => t.id === p.correctif)).map((p) => p.correctif));
    if (liste.some((p) => p.correctif === 'optimiser')) {
      tweaks.filter((t) => t.disponible && !t.actif && !t.attente && t.niveau === 'recommande').forEach((t) => ids.add(t.id));
    }
    if (ids.size) await appliquerTweaks([...ids]);
    if (liste.some((p) => ['nettoyer', 'nettoyage'].includes(p.correctif))) {
      const o = await nettoyerRapide();
      toast(`${formatOctets(o)} libérés.`);
    }
    if (liste.some((p) => p.correctif === 'msconfig')) await reparerMsconfig();
  } finally {
    bouton.classList.remove('chargement');
  }
  analyser();
});

const ETAPES = [
  ['analyser', 'Matériel et Windows'],
  ['tweaks_liste', 'Optimisations'],
  ['nettoyage_analyser', 'Fichiers à nettoyer'],
  ['demarrage_liste', 'Programmes au démarrage'],
  ['applis_windows', 'Applis préinstallées'],
  ['jeux_configs', 'Réglages des jeux'],
];

let promesseAnalyse = null;
/** Analyse complète, partagée si elle tourne déjà */
function analyser() {
  promesseAnalyse ??= analyserTout().finally(() => (promesseAnalyse = null));
  return promesseAnalyse;
}

/** Analyse complète : toutes les vérifications en parallèle, chacune cochée quand elle finit */
async function analyserTout() {
  if (analyseEnCours) return;
  analyseEnCours = true;
  const b = $('#btn-analyser');
  const carte = $('#carte-score');
  b.classList.add('chargement');
  b.textContent = 'Analyse…';
  carte.classList.add('analyse');
  pc3d.vue?.scanner(true);
  const etapes = $('#etapes-analyse');
  etapes.hidden = false;
  etapes.innerHTML = ETAPES.map(([, nom]) => `<li><span class="icone"></span>${nom}</li>`).join('');
  const lignes = etapes.querySelectorAll('li');
  try {
    const [info, t, n, d, a, j] = await Promise.all(
      ETAPES.map(([cmd], i) =>
        invoke(cmd)
          .then((r) => {
            lignes[i].classList.add('fait');
            return r;
          })
          .catch(() => {
            lignes[i].classList.add('echec');
            return null;
          })
      )
    );
    if (info) memoriserAnalyse(info);
    if (t) tweaks = t;
    if (d) demarrage = d;
    if (n) nettoyageAnalyse = n;
    if (a) applis = a;
    if (j) jeuxAnalyse = j;
    await new Promise((r) => setTimeout(r, 400));
  } finally {
    analyseEnCours = false;
    carte.classList.remove('analyse');
    pc3d.vue?.scanner(false);
    etapes.hidden = true;
    b.classList.remove('chargement');
    b.textContent = 'Analyser mon PC';
  }
  afficherScore();
}
$('#btn-analyser').addEventListener('click', () => analyser());

const ligne = (k, v, aide) => (v === null || v === undefined || v === '' || v === false ? '' : `<div class="ligne-info"${aide ? ` title="${esc(aide)}"` : ''}><span>${esc(k)}</span><span>${esc(v)}</span></div>`);
const taille = (o) => (o ? `${Math.round(Number(o) / Go)} Go` : '');

function afficherMateriel() {
  const a = derniereAnalyse;
  if (!a) return;
  $('#date-analyse').textContent = `Dernière analyse : ${new Date(a.date).toLocaleString('fr-CH')}`;
  const ram = a.ram || [];
  const totalRam = ram.reduce((s, b) => s + Number(b.capacite || 0), 0);
  const typeRam = { 26: 'DDR4', 34: 'DDR5', 24: 'DDR3' }[ram[0]?.type] || '';
  const cartes = [
    `<div class="carte"><h2>Processeur</h2>${ligne('Modèle', a.cpu?.nom)}${ligne('Cœurs / threads', `${a.cpu?.coeurs} / ${a.cpu?.threads}`)}${ligne('Fréquence de base', a.cpu?.mhz && `${(a.cpu.mhz / 1000).toFixed(2)} GHz`)}${ligne('Charge actuelle', a.cpu?.charge != null && `${a.cpu.charge} %`)}</div>`,
    ...(a.gpus || []).map(
      (g) =>
        `<div class="carte"><h2>Carte graphique</h2>${ligne('Modèle', g.nom)}${ligne('Pilote', `${g.pilote || ''}${g.datePilote ? ` (${g.datePilote})` : ''}`)}${ligne('Écran', g.largeur && `${g.largeur} × ${g.hauteur} à ${g.hz} Hz`)}${ligne('Température', a.tempGpu != null && /nvidia|geforce|rtx|gtx/i.test(g.nom) ? `${a.tempGpu} °C` : '')}</div>`
    ),
    `<div class="carte"><h2>Mémoire vive</h2>${ligne('Total', `${Math.round(totalRam / Go)} Go ${typeRam}`)}${ligne('Barrettes', ram.length)}${ligne('Vitesse', ram[0] && `${ram[0].vitesseReelle} MHz (prévue : ${ram[0].vitesse} MHz)`)}${ligne('Libre maintenant', a.os?.ramLibreKo && `${(a.os.ramLibreKo / 1048576).toFixed(1)} Go`)}</div>`,
    `<div class="carte"><h2>Stockage</h2>${(a.disques || []).map((d) => ligne(d.nom, `${d.type} ${d.bus} · ${taille(d.taille)} · ${{ Healthy: 'bon état', Warning: 'à surveiller', Unhealthy: 'en mauvais état' }[d.sante] || d.sante || 'état inconnu'}`)).join('')}${(a.volumes || []).map((v) => ligne(`Lecteur ${v.lettre}`, `${taille(v.libre)} libres sur ${taille(v.taille)}`)).join('')}</div>`,
    `<div class="carte"><h2>Windows</h2>${ligne('Version', `${a.os?.nom} (build ${a.os?.build})`)}${ligne("Plan d'alimentation", a.plan?.nom)}${ligne('Allumé depuis', a.os?.joursAllume != null && `${a.os.joursAllume} jour${a.os.joursAllume > 1 ? 's' : ''}`)}${ligne('Isolation du noyau', Number(a.vbs) === 2 ? 'Active' : 'Inactive')}</div>`,
    `<div class="carte"><h2>Programmes au démarrage (${(a.demarrage || []).length})</h2>${(a.demarrage || []).map((d) => ligne(d.nom, d.emplacement?.split('\\').pop())).join('') || '<p class="discret">Aucun.</p>'}</div>`,
  ];
  const en3d = afficherPc3d(a);
  // Avec le PC en 3D, les fiches des composants sont à côté de la scène
  $('#materiel').innerHTML = (en3d ? cartes.slice(-2) : cartes).join('');
  if (en3d && $('#page-analyse').classList.contains('actif')) completerAnalyse();
}

/* ---------- PC en 3D ---------- */
const pc3d = { vue: null, cle: '', piece: 'gpu', direct: null, minuteur: null, histoire: {} };

/** Les deux dernières minutes de la pièce choisie */
function courbeDirecte(piece) {
  const h = (pc3d.histoire[piece] || []).slice(-60);
  if (h.length < 3) return '';
  const pts = h.map((v, i) => `${((60 - h.length + i) / 59) * 250},${(58 - (Math.min(100, v) / 100) * 54).toFixed(1)}`);
  return `<svg class="p3-courbe" viewBox="0 0 250 60" preserveAspectRatio="none" role="img" aria-label="Deux dernières minutes, ${Math.round(h.at(-1))} maintenant"><path d="M${pts[0].split(',')[0]},60 L${pts.join(' L')} L250,60Z"/><polyline points="${pts.join(' ')}"/></svg>`;
}

function afficherFichePc(fiches) {
  if (pc3d.perso) return;
  const f = fiches[pc3d.piece] || fiches.cpu;
  const html = `<small>${esc(f.titre)}</small><h2>${esc(f.nom || '')}</h2>${f.jauge != null ? `<div class="p3-jauge"><i style="width:${Math.min(100, Math.max(0, f.jauge)).toFixed(0)}%"></i></div>` : ''}${courbeDirecte(pc3d.piece)}${f.coeurs ? `<div class="p3-coeurs" role="img" aria-label="Charge des ${f.coeurs.length} threads" title="Charge de chaque thread">${f.coeurs.map((c) => `<i style="--c:${c}%"></i>`).join('')}</div>` : ''}${f.alerte ? `<p class="p3-alerte">${esc(f.alerte)}</p>` : ''}${f.lignes.map((l) => ligne(...l)).join('')}`;
  const zone = $('#pc3d-fiche');
  if (zone.dataset.piece !== pc3d.piece) {
    zone.dataset.piece = pc3d.piece;
    zone.innerHTML = `<div class="p3-entre">${html}</div>`;
  } else zone.firstElementChild.innerHTML = html;
}

/** Analyse faite par une ancienne version : refaite une fois en fond pour les nouveaux détails (cache, usure, emplacements) */
let detailDemande = false;
async function completerAnalyse() {
  if (detailDemande || !derniereAnalyse || derniereAnalyse.detail >= 3) return;
  detailDemande = true;
  const info = await invoke('analyser').catch(() => null);
  if (!info) return;
  memoriserAnalyse(info);
  afficherMateriel();
}

function actualiserPc3d() {
  if (!pc3d.vue || !derniereAnalyse) return;
  const surAnalyse = $('#page-analyse').classList.contains('actif'), d = pc3d.direct, fiches = fichesPc(derniereAnalyse, d);
  pc3d.vue.etiqueter(fiches);
  pc3d.vue.mesures({ tempCpu: d?.detail?.cpu?.temp ?? d?.cpu?.temp, tempGpu: d?.temp_gpu ?? derniereAnalyse.tempGpu, chargeGpu: d?.charge_gpu, chargeCpu: d?.charge_cpu ?? derniereAnalyse.cpu?.charge, memoire: fiches.ram.jauge != null ? fiches.ram.jauge / 100 : null });
  if (surAnalyse) afficherFichePc(fiches);
  $('#oc-hud-temp').textContent = d?.temp_gpu != null ? `${d.temp_gpu} °C` : '–';
  $('#oc-hud-charge').textContent = d?.charge_gpu != null ? `${d.charge_gpu} %` : '–';
}

/** Scène de la page affichée (accueil ou analyse), une seule à la fois ; faux si la 3D n'est pas possible */
function afficherPc3d(a) {
  const page = $('.page.actif')?.id, accueil = page === 'page-accueil', pil = page === 'page-pilotes', oc3d = page === 'page-oc' || pil, bench = page === 'page-benchmark', carte = $('#carte-pc3d');
  const materiel = a ? materiel3d(a) : { barrettes: 2, nvme: 1, sata: 0, gpu: { ventilos: 3 }, portable: false };
  const config = configurer(a, reglages?.pc3d);
  materiel.config = { ...config, couleur: COULEURS[config.lumiere] };
  const possible = !materiel.portable && !pc3d.panne;
  carte.hidden = !possible || !a;
  for (const h of ['#carte-hero', '#bench-hero']) $(h).classList.toggle('sans-3d', !possible);
  const carteSeule = oc3d && !pc3d.panne && !!a && !!materiel.gpu;
  $('#oc-scene').hidden = !carteSeule || pil;
  $('#pc3d-pilotes').hidden = !carteSeule || !pil;
  $('#pil-hero').classList.toggle('sans-3d', !carteSeule);
  if (oc3d ? !carteSeule : !possible || (!accueil && !bench && (page !== 'page-analyse' || !a))) {
    fermerPc3d();
    return possible;
  }
  const cle = page + JSON.stringify(materiel);
  if (pc3d.cle !== cle) {
    fermerPc3d();
    try {
      pc3d.vue = creerPc3d($(accueil ? '#pc3d-accueil' : pil ? '#pc3d-pilotes' : oc3d ? '#pc3d-oc' : bench ? '#pc3d-bench' : '#pc3d'), {
        materiel,
        simple: accueil || oc3d || bench,
        seul: oc3d ? 'gpu' : null,
        arrivee: !oc3d && !pc3d.assemble,
        surChoix: (id) => {
          pc3d.piece = id;
          if (oc3d || bench) return;
          if (accueil) document.querySelector('button[data-page="analyse"]').click();
          else if (derniereAnalyse) afficherFichePc(fichesPc(derniereAnalyse, pc3d.direct));
        },
      });
      pc3d.cle = cle;
      if (!oc3d) pc3d.assemble = true;
    } catch {
      pc3d.panne = true;
      return afficherPc3d(a);
    }
    if (!materiel.gpu && pc3d.piece === 'gpu') pc3d.piece = 'cpu';
    if (!accueil && !oc3d && !bench) pc3d.vue.choisir(pc3d.piece);
    if (analyseEnCours) pc3d.vue.scanner(true);
    $('#pc3d-eclater').setAttribute('aria-pressed', 'false');
    $('#pc3d-eclater').textContent = 'Vue éclatée';
  }
  actualiserPc3d();
  suivrePc3d();
  return true;
}
function fermerPc3d() {
  pc3d.vue?.detruire();
  pc3d.vue = null;
  if (pc3d.cle) invoke('pc_direct_fin').catch(() => {});
  pc3d.cle = '';
  clearTimeout(pc3d.minuteur);
}

/** Mesures toutes les 2 s, seulement quand la scène est à l'écran et l'app au premier plan */
async function suivrePc3d() {
  clearTimeout(pc3d.minuteur);
  if (!pc3d.vue) return;
  if (pc3d.vue.visible && document.hasFocus() && !benchEnCours) {
    const d = await invoke('pc_direct').catch(() => null);
    if (!pc3d.vue) return;
    pc3d.direct = d;
    if (d) for (const [k, v] of [['gpu', d.charge_gpu ?? d.temp_gpu], ['cpu', d.charge_cpu], ['ram', (1 - d.memoire_libre / d.memoire_totale) * 100]]) if (v != null) (pc3d.histoire[k] = (pc3d.histoire[k] || []).slice(-59)).push(v);
    actualiserPc3d();
  }
  clearTimeout(pc3d.minuteur);
  pc3d.minuteur = setTimeout(suivrePc3d, 2000);
}
$('#pc3d-eclater').addEventListener('click', (e) => {
  const oui = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', oui);
  e.currentTarget.textContent = oui ? 'Remonter le PC' : 'Vue éclatée';
  pc3d.vue?.eclater(oui);
});

/* Ton PC : boîtier, ventilateurs, refroidissement. L'app met ce qu'elle a détecté, tes choix passent devant. */
const TITRES_PC = { froid: 'Processeur refroidi par', radiateur: 'Radiateur (mm)', place: 'Radiateur placé', avant: 'Ventilateurs devant', dessus: 'Ventilateurs en haut', arriere: 'Ventilateur derrière', boitier: 'Boîtier', lumiere: 'Lumières' };
function afficherPersoPc() {
  const c = configurer(derniereAnalyse, reglages?.pc3d), aio = c.froid === 'aio', zone = $('#pc3d-fiche');
  const cles = Object.keys(CHOIX).filter((k) => (aio || !['radiateur', 'place'].includes(k)) && !(aio && k === c.place));
  zone.dataset.piece = 'perso';
  zone.innerHTML = `<small>Ton PC</small><h2>Personnaliser</h2><p class="discret p3-detecte">${esc(phraseDetection(derniereAnalyse))}</p>${cles
    .map((k) => `<div class="p3-choix" role="group" aria-label="${TITRES_PC[k]}"><span>${TITRES_PC[k]}</span><div>${CHOIX[k]
      .filter(([v]) => k !== 'place' || (v === 'arriere') === (c.radiateur === 120) || (c.radiateur === 120 && v !== 'arriere'))
      .map(([v, t]) => (k === 'lumiere'
        ? `<button class="p3-couleur" data-cle="${k}" data-v="${v}" style="--c:rgb(${COULEURS[v].map((x) => Math.round(x * 255)).join(',')})" aria-label="${t}" title="${t}" aria-pressed="${c[k] === v}"></button>`
        : `<button class="petit" data-cle="${k}" data-v="${v}" aria-pressed="${c[k] === v}">${t}</button>`)).join('')}</div></div>`)
    .join('')}${reglages?.pc3d ? '<button class="lien" data-auto>Revenir à la détection</button>' : ''}`;
}
$('#pc3d-perso').addEventListener('click', (e) => {
  pc3d.perso = !pc3d.perso;
  e.currentTarget.setAttribute('aria-pressed', pc3d.perso);
  e.currentTarget.textContent = pc3d.perso ? 'Terminé' : 'Personnaliser';
  if (pc3d.perso) afficherPersoPc(); else actualiserPc3d();
});
$('#pc3d-fiche').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-cle], [data-auto]');
  if (!b || !pc3d.perso) return;
  if (b.dataset.auto != null) reglages.pc3d = null;
  else {
    const { cle, v } = b.dataset, valeur = CHOIX[cle].find(([x]) => String(x) === v)[0];
    // On garde toute la configuration affichée : un choix ne change que lui-même
    const { ...c } = configurer(derniereAnalyse, reglages.pc3d);
    if (c.froid === 'aio') delete c[c.place];
    reglages.pc3d = { ...c, ...(reglages.pc3d || {}), [cle]: valeur };
  }
  const suite = `[data-cle="${b.dataset.cle}"][data-v="${b.dataset.v}"]`;
  afficherPersoPc();
  $('#pc3d-fiche').querySelector(suite)?.focus();
  afficherPc3d(derniereAnalyse);
  await invoke('reglages_set', { reglages }).catch(() => {});
});

/* ---------- Optimisations ---------- */

const gainBadge = { fort: '<span class="badge accent">Gain fort</span>', moyen: '<span class="badge bleu">Gain moyen</span>', faible: '<span class="badge">Gain faible</span>' };

function ligneTweak(t) {
  if (!t.disponible) return '';
  const coche = t.attente === 'annulation' ? false : t.attente === 'activation' || t.actif;
  const badges = [
    t.gain === 'fort' ? '<span class="badge accent">Gros gain</span>' : '',
    t.niveau === 'max' ? '<span class="badge violet">Max</span>' : '',
    t.niveau === 'risque' ? '<span class="badge rouge">Risqué</span>' : '',
    t.attente ? '<span class="badge orange" title="Redémarre ton PC pour terminer">↻ Redémarrage</span>' : '',
  ].join('');
  return `<li class="tweak${coche ? ' actif' : ''}" data-id="${esc(t.id)}" title="${esc(t.description)}">
      <div class="titre">${esc(t.titre)}</div>
      <div class="badges">${badges}</div>
      <label class="bascule"><input type="checkbox" data-tweak-bascule="${esc(t.id)}" ${coche ? 'checked' : ''} ${coche && !t.annulable ? 'disabled' : ''} aria-label="${esc(t.titre)}"><span></span></label>
    </li>`;
}

const CATEGORIES_OPTI = [
  ['windows', 'Windows'],
  ['carte-graphique', 'Carte graphique'],
  ['arriere-plan', 'Arrière-plan'],
  ['reseau', 'Réseau'],
  ['peripheriques', 'Souris et clavier'],
  ['confort', 'Confort et vie privée'],
  ['services', 'Services'],
  ['demarrage', 'Démarrage'],
  ['risque', 'Zone risquée'],
];
let categorieChoisie = '';
try {
  categorieChoisie = localStorage.getItem('categorie') || '';
} catch {}

/** [actifs, total] d'une catégorie, null si pas encore chargée */
function compteCategorie(id) {
  if (id === 'demarrage') return demarrage ? [demarrage.filter((p) => p.actif).length, demarrage.length] : null;
  if (!tweaks.length) return null;
  const l = tweaks.filter((t) => t.categorie === id && t.disponible);
  return [l.filter((t) => t.actif).length, l.length];
}

function afficherCategories() {
  $('#filtres-categories').innerHTML = [['', 'Toutes'], ...CATEGORIES_OPTI]
    .map(([id, nom]) => {
      const c = id ? compteCategorie(id) : null;
      return `<button role="tab" data-cat="${id}" class="${categorieChoisie === id ? 'actif' : ''}" aria-selected="${categorieChoisie === id}">${nom}${c ? `<small>${c[0]}/${c[1]}</small>` : ''}</button>`;
    })
    .join('');
  document.querySelectorAll('.categorie').forEach((sec) => {
    sec.hidden = !!categorieChoisie && sec.dataset.categorie !== categorieChoisie;
    const c = compteCategorie(sec.dataset.categorie);
    const mot = sec.dataset.categorie === 'demarrage' ? 'lancé' : 'active';
    sec.querySelector('.compte').textContent = c ? `${c[0]} ${mot}${c[0] > 1 ? 's' : ''} sur ${c[1]}` : '';
  });
}

function choisirCategorie(id) {
  categorieChoisie = id;
  try {
    localStorage.setItem('categorie', id);
  } catch {}
  afficherCategories();
}

$('#filtres-categories').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) choisirCategorie(b.dataset.cat);
});

/** Liste connue affichée tout de suite, puis relue (Windows peut mettre quelques secondes à répondre) */
async function chargerTweaks() {
  if (tweaks.length) afficherTweaks();
  tweaks = await appel('tweaks_liste');
  afficherTweaks();
}

/** Anneau en 3D : une barrette par optimisation, allumée quand elle est active. Cliquer dessus y mène. */
function afficherReacteur(dispo) {
  const n = dispo.length, zone = $('#reacteur');
  if (!n) return;
  const actifs = dispo.filter((t) => t.actif).length, pas = 360 / n, R = 96;
  const arc = (i, r0, r1) => {
    const a = ((i * pas - 90 + pas * 0.14) * Math.PI) / 180, b = (((i + 1) * pas - 90 - pas * 0.14) * Math.PI) / 180, p = (r, t) => `${(Math.cos(t) * r).toFixed(2)},${(Math.sin(t) * r).toFixed(2)}`;
    return `M${p(r0, a)}A${r0},${r0} 0 0 1 ${p(r0, b)}L${p(r1, b)}A${r1},${r1} 0 0 0 ${p(r1, a)}Z`;
  };
  const etatDe = (t) => (t.attente ? 'attente' : t.actif ? 'actif' : '');
  const cle = dispo.map((t) => t.id + etatDe(t)).join();
  if (zone.dataset.cle === cle) return;
  const premier = !zone.dataset.cle;
  zone.dataset.cle = cle;
  zone.innerHTML = `<div class="re-plateau${premier ? ' arrive' : ''}"><svg class="re-base" viewBox="-110 -110 220 220" aria-hidden="true"><circle r="${R + 9}"/><circle r="${R - 21}"/></svg>
    <svg class="re-anneau" viewBox="-110 -110 220 220">${dispo.map((t, i) => `<path class="${etatDe(t)}" d="${arc(i, R - 16, R + 3)}" style="--i:${i}" data-vers="${esc(t.id)}"><title>${esc(t.titre)}${t.attente ? ' (redémarrage)' : t.actif ? '' : ' (pas active)'}</title></path>`).join('')}</svg></div>
    <div class="re-centre"><strong>${actifs}</strong><small>sur ${n}</small></div>`;
}
$('#reacteur').addEventListener('click', (e) => {
  const id = e.target.closest('[data-vers]')?.dataset.vers;
  if (!id) return;
  choisirCategorie(tweaks.find((t) => t.id === id)?.categorie || '');
  const cible = document.querySelector(`[data-tweak-bascule="${CSS.escape(id)}"]`)?.closest('.tweak');
  cible?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  cible?.classList.add('trouve');
  setTimeout(() => cible?.classList.remove('trouve'), 1600);
});

function afficherTweaks() {
  document.querySelectorAll('.tweaks[data-categorie]').forEach((ul) => {
    ul.innerHTML = tweaks.filter((t) => t.categorie === ul.dataset.categorie).map(ligneTweak).join('');
  });
  const dispo = tweaks.filter((t) => t.disponible);
  const actifs = dispo.filter((t) => t.actif).length;
  afficherReacteur(dispo);
  $('#resume-tweaks').textContent = `${actifs} optimisation${actifs > 1 ? 's' : ''} active${actifs > 1 ? 's' : ''} sur ${dispo.length} disponibles sur ton PC.`;
  $('#btn-tout-annuler').disabled = !tweaks.some((t) => t.annulable);
  const pilote = ['nvidia', 'amd'].find((f) => tweaks.some((t) => t.special === f && t.disponible));
  $('#btn-nvidia-reglages').hidden = !pilote;
  $('#btn-nvidia-reglages').dataset.fabricant = pilote || '';
  $('#btn-nvidia-reglages').textContent = `Appliquer les réglages ${pilote === 'amd' ? 'AMD' : 'NVIDIA'}`;
  const enAttente = tweaks.filter((t) => t.attente).length;
  $('#banniere-redemarrage').hidden = !enAttente;
  $('#banniere-texte').textContent = `${enAttente} optimisation${enAttente > 1 ? 's attendent' : ' attend'} un redémarrage de ton PC pour prendre effet.`;
  afficherCategories();
  afficherScore();
}

$('#btn-redemarrer').addEventListener('click', async (e) => {
  const ok = await confirmer('Redémarrer maintenant', '<p>Ton PC va redémarrer dans 10 secondes. Enregistre ton travail en cours avant de continuer.</p>', 'Redémarrer');
  if (!ok) return;
  await appel('redemarrer_pc', {}, e.target);
  toast('Redémarrage dans 10 secondes…', 10000);
});

document.querySelectorAll('.tweaks[data-categorie]').forEach((ul) =>
  ul.addEventListener('change', async (e) => {
    const c = e.target;
    const id = c.dataset.tweakBascule;
    if (!id) return;
    const b = { dataset: c.checked ? { activer: id } : { annuler: id }, classList: c.closest('.tweak').classList };
    c.disabled = true;
    if (b?.dataset.activer) {
      const t = tweaks.find((x) => x.id === b.dataset.activer);
      if (t?.niveau === 'risque') {
        const ok = await confirmer(
          t.titre,
          `<p>${esc(t.description)}</p><p class="alerte">Ce réglage réduit la sécurité ou modifie le démarrage de Windows. Tu pourras l'annuler ici à tout moment.</p>`,
          'Activer quand même'
        );
        if (!ok) return chargerTweaks();
      }
      return appliquerTweaks([b.dataset.activer], b).catch(() => chargerTweaks());
    }
    try {
      const [r] = await appel('tweaks_annuler', { ids: [b.dataset.annuler] }, b);
      toast(r.ok ? 'Remis comme avant' : `Impossible d'annuler : ${r.erreur}`);
    } catch {}
    chargerTweaks();
  })
);

async function appliquerTweaks(ids, bouton) {
  const lignes = () => ids.flatMap((id) => [...document.querySelectorAll(`.tweak[data-id="${CSS.escape(id)}"]`)]);
  lignes().forEach((l) => l.classList.add('en-cours'));
  let point, resultats;
  try {
    [point, resultats] = await appel('tweaks_appliquer', { ids, restauration: $('#restauration').checked }, bouton);
  } finally {
    lignes().forEach((l) => l.classList.remove('en-cours'));
  }
  const echecs = resultats.filter((r) => !r.ok);
  const redemarrage = tweaks.some((t) => ids.includes(t.id) && t.redemarrage);
  const reussis = resultats.length - echecs.length;
  let msg = echecs.length ? `${reussis} appliquée(s), ${echecs.length} échec(s) : ${echecs.map((r) => r.erreur).join(' ; ')}` : ids.length > 1 ? `${reussis} optimisations appliquées.` : 'Optimisation appliquée.';
  if (redemarrage && !echecs.length) msg += ' Redémarre ton PC pour terminer (bouton en haut de la page).';
  if (point) msg = `${point}. ${msg}`;
  toast(msg, 7000);
  await chargerTweaks();
  // Petite onde sur les lignes réussies
  resultats.filter((r) => r.ok).forEach((r) => document.querySelectorAll(`.tweak[data-id="${CSS.escape(r.id)}"]`).forEach((l) => l.classList.add('reussi')));
}

function confirmer(titre, html, libelle = 'Confirmer', { delai = 0, non = 'Annuler' } = {}) {
  return new Promise((resoudre) => {
    $('#fenetre-titre').textContent = titre;
    $('#fenetre-texte').innerHTML = html;
    $('#fenetre-oui').textContent = libelle;
    $('#fenetre-non').textContent = non;
    $('#fenetre').hidden = false;
    let reste = delai;
    const minuteur = delai
      ? setInterval(() => {
          reste--;
          $('#fenetre-non').textContent = `${non} (${reste})`;
          if (reste <= 0) fin(false);
        }, 1000)
      : null;
    if (delai) $('#fenetre-non').textContent = `${non} (${reste})`;
    function fin(r) {
      clearInterval(minuteur);
      $('#fenetre').hidden = true;
      resoudre(r);
    }
    $('#fenetre-oui').onclick = () => fin(true);
    $('#fenetre-non').onclick = () => fin(false);
  });
}

async function optimiserTout(max, bouton) {
  if (!tweaks.length) tweaks = await appel('tweaks_liste');
  // Les réglages risqués ne partent jamais en lot
  const a = tweaks.filter((t) => t.disponible && !t.actif && (max ? !['risque', 'choix'].includes(t.niveau) : t.niveau === 'recommande'));
  if (!a.length) return toast('Tout est déjà optimisé.');
  const reseau = a.some((t) => t.special === 'adaptateur');
  const redemarrage = a.some((t) => t.redemarrage);
  const ok = await confirmer(
    max ? 'Boost maximum' : 'Optimisation recommandée',
    `<p>${a.length > 1 ? `${a.length} réglages vont être appliqués` : '1 réglage va être appliqué'} :</p><ul>${a.map((t) => `<li>${esc(t.titre)}</li>`).join('')}</ul>
     ${max ? '<p>Le Boost maximum inclut des réglages plus agressifs : le PC chauffe et consomme davantage, et les applis du Store ne t\'enverront plus de notifications.</p>' : ''}
     ${reseau ? '<p class="alerte">La connexion internet va se couper quelques secondes.</p>' : ''}
     ${redemarrage ? '<p>Certains réglages prennent effet au prochain redémarrage.</p>' : ''}`,
    'Appliquer'
  );
  if (!ok) return;
  await appliquerTweaks(a.map((t) => t.id), bouton);
}

$('#btn-recommande').addEventListener('click', (e) => optimiserTout(false, e.target));
$('#btn-nvidia-reglages').addEventListener('click', async (e) => {
  const fab = e.target.dataset.fabricant || 'nvidia';
  const nom = fab === 'amd' ? 'AMD' : 'NVIDIA';
  const a = tweaks.filter((t) => t.special === fab && t.disponible && !t.actif && t.niveau !== 'choix');
  if (!a.length) return toast(`Les réglages ${nom} sont déjà appliqués.`);
  const ok = await confirmer(
    `Réglages ${nom}`,
    `<ul>${a.map((t) => `<li>${esc(t.titre.replace(/^(NVIDIA|AMD) : /, ''))}</li>`).join('')}</ul><p>${
      fab === 'amd'
        ? "Appliqués aux réglages globaux d'AMD Adrenalin. Les profils de jeux que tu as réglés toi-même dans Adrenalin gardent leurs valeurs."
        : 'Appliqués aux paramètres globaux du panneau NVIDIA. Les jeux qui ont leur propre réglage dans le panneau le gardent. La V-Sync reste à choisir selon ton écran.'
    }</p>`,
    'Appliquer'
  );
  if (ok) appliquerTweaks(a.map((t) => t.id), e.target);
});
$('#btn-max').addEventListener('click', (e) => optimiserTout(true, e.target));
$('#btn-tout-annuler').addEventListener('click', async (e) => {
  const a = tweaks.filter((t) => t.annulable);
  if (!a.length) return;
  const ok = await confirmer('Tout annuler', `<p>Les ${a.length} réglages changés par FPS Cagoule vont reprendre leur valeur d'origine.</p>`, 'Tout annuler');
  if (!ok) return;
  const r = await appel('tweaks_annuler', { ids: a.map((t) => t.id) }, e.target);
  const echecs = r.filter((x) => !x.ok);
  toast(echecs.length ? `${echecs.length} réglage(s) n'ont pas pu être annulés : ${echecs.map((x) => x.erreur).join(' ; ')}` : 'Ton PC est revenu à ses réglages d\'origine.', 7000);
  chargerTweaks();
});

/* ---------- Nettoyage ---------- */

let nettoyage = null;
const formatOctets = (o) => (o >= 1073741824 ? `${(o / 1073741824).toFixed(1).replace('.', ',')} Go` : o >= 1048576 ? `${Math.round(o / 1048576)} Mo` : `${Math.max(0, Math.round(o / 1024))} Ko`);

/** Chaque disque en 3D : ce que prennent les jeux, les clips et le reste */
let espaceLu = false;
async function afficherEspace() {
  espaceLu = true;
  const zone = $('#espace');
  const liste = await invoke('espace_disques').catch(() => []);
  zone.hidden = !liste.length;
  zone.innerHTML = liste.map((d, k) => {
    const jeux = d.jeux.reduce((t, j) => t + j.octets, 0), pris = d.total - d.libre, reste = Math.max(0, pris - jeux - d.clips);
    const parts = [['jeux', 'Jeux', jeux], ['clips', 'Clips', d.clips], ['autre', 'Windows et le reste', reste], ['libre', 'Libre', d.libre]].filter((p) => p[2] > 0);
    // Anneau : 1,2 degré d'espace entre deux parts
    let a = -90;
    const somme = parts.reduce((t, p) => t + p[2], 0), pt = (g, R) => `${(Math.cos((g * Math.PI) / 180) * R).toFixed(2)},${(Math.sin((g * Math.PI) / 180) * R).toFixed(2)}`;
    const arcs = parts.map(([id, nom, o]) => {
      const angle = (o / somme) * 360, fin = a + Math.max(0.6, angle - 1.2), grand = fin - a > 180 ? 1 : 0;
      const chemin = parts.length === 1 ? 'M0,-100A100,100 0 1 1 -0.01,-100L-0.01,-52A52,52 0 1 0 0,-52Z' : `M${pt(a, 100)}A100,100 0 ${grand} 1 ${pt(fin, 100)}L${pt(fin, 52)}A52,52 0 ${grand} 0 ${pt(a, 52)}Z`;
      a += angle;
      return `<path class="${id}" d="${chemin}"><title>${nom} : ${formatOctets(o)}</title></path>`;
    }).join('');
    const plein = d.libre / d.total < 0.1, max = d.jeux[0]?.octets || 1;
    return `<div class="carte es-disque" style="--k:${k}">
      <div class="es-scene"><div class="es-plateau"><svg class="es-tranche" viewBox="-110 -110 220 220" aria-hidden="true"><path d="M0,-100A100,100 0 1 1 -0.01,-100L-0.01,-52A52,52 0 1 0 0,-52Z"/></svg><svg class="es-dessus" viewBox="-110 -110 220 220" role="img" aria-label="Disque ${esc(d.lettre)}, ${formatOctets(d.libre)} libres sur ${formatOctets(d.total)}">${arcs}</svg></div></div>
      <div class="es-infos"><h2>Disque ${esc(d.lettre)}</h2><p class="${plein ? 'alerte' : 'discret'}">${formatOctets(d.libre)} libres sur ${formatOctets(d.total)}${plein ? ' : presque plein' : ''}</p>
        <ul class="es-legende">${parts.map(([id, nom, o]) => `<li><i class="${id}"></i>${nom}<b>${formatOctets(o)}</b></li>`).join('')}</ul></div>
      ${d.jeux.length ? `<ul class="es-jeux"><li class="discret">Jeux les plus lourds</li>${d.jeux.slice(0, 6).map((j) => `<li title="${esc(j.dossier)}"><span>${esc(j.nom)}</span><div class="barre"><div style="width:${((j.octets / max) * 100).toFixed(1)}%"></div></div><b>${formatOctets(j.octets)}</b></li>`).join('')}</ul>` : ''}
      ${d.partiel ? '<p class="discret es-partiel">Lecture arrêtée après 25 secondes : ces tailles sont des minimums.</p>' : ''}
    </div>`;
  }).join('');
}

async function analyserNettoyage() {
  const b = $('#btn-analyser-nettoyage');
  b.disabled = true;
  b.textContent = 'Analyse…';
  $('#btn-nettoyer').disabled = true;
  const coches = new Set([...document.querySelectorAll('#nettoyage-categories input:checked')].map((c) => c.value));
  try {
    nettoyage = await appel('nettoyage_analyser');
    $('#nettoyage-categories').innerHTML = nettoyage
      .map((c) => {
        const coche = coches.size ? coches.has(c.id) : c.defaut;
        return `<li><label>
          <input type="checkbox" value="${c.id}" ${coche ? 'checked' : ''}>
          <span><strong>${esc(c.titre)}</strong><small>${esc(c.description)}</small></span>
          <span class="taille ${c.octets ? '' : 'discret'}">${c.octets ? formatOctets(c.octets) : 'Rien à nettoyer'}</span>
        </label></li>`;
      })
      .join('');
    afficherTotalNettoyage();
  } finally {
    b.disabled = false;
    b.textContent = 'Réanalyser';
  }
}

function afficherTotalNettoyage() {
  const ids = new Set([...document.querySelectorAll('#nettoyage-categories input:checked')].map((c) => c.value));
  const choisies = (nettoyage || []).filter((c) => ids.has(c.id));
  const octets = choisies.reduce((t, c) => t + c.octets, 0);
  const fichiers = choisies.reduce((t, c) => t + c.fichiers, 0);
  $('#nettoyage-total').textContent = formatOctets(octets);
  $('#nettoyage-detail').textContent = `à libérer · ${fichiers.toLocaleString('fr-CH')} fichier${fichiers > 1 ? 's' : ''} dans ${choisies.length} catégorie${choisies.length > 1 ? 's' : ''} sélectionnée${choisies.length > 1 ? 's' : ''}`;
  $('#btn-nettoyer').disabled = !octets;
}

$('#nettoyage-categories').addEventListener('change', afficherTotalNettoyage);
$('#btn-analyser-nettoyage').addEventListener('click', analyserNettoyage);
$('#btn-nettoyer').addEventListener('click', async (e) => {
  const ids = [...document.querySelectorAll('#nettoyage-categories input:checked')].map((c) => c.value);
  e.target.textContent = 'Nettoyage…';
  try {
    const bilan = await appel('nettoyage_nettoyer', { ids }, e.target);
    const octets = bilan.reduce((t, b) => t + b.octets, 0);
    const fichiers = bilan.reduce((t, b) => t + b.fichiers, 0);
    toast(`${formatOctets(octets)} libérés (${fichiers.toLocaleString('fr-CH')} fichiers). Les fichiers en cours d'utilisation ont été laissés.`, 7000);
  } finally {
    e.target.textContent = 'Nettoyer la sélection';
  }
  analyserNettoyage();
});

/* ---------- Disques et applis préinstallées ---------- */

$('#btn-disques').addEventListener('click', async (e) => {
  e.target.textContent = 'Optimisation en cours…';
  try {
    const r = await appel('optimiser_disques', {}, e.target);
    $('#disques-resultat').innerHTML = r
      .map((d) => `<p class="${d.ok ? 'ok' : 'alerte'}">${esc(d.lecteur)} ${d.type === 'HDD' ? 'défragmenté' : 'TRIM fait'}${d.ok ? '' : ` : échec (${esc(d.erreur)})`}</p>`)
      .join('');
  } finally {
    e.target.textContent = 'Optimiser les disques';
  }
});

let applis = [];

async function chargerApplis() {
  applis = await appel('applis_windows').catch(() => []);
  $('#nb-applis').textContent = `(${applis.length})`;
  $('#applis-liste').innerHTML = applis.length
    ? applis
        .map(
          (a) => `<li><label><input type="checkbox" value="${esc(a.paquet)}" ${a.defaut ? 'checked' : ''}>
            <span>${esc(a.nom)}${a.description ? `<small>${esc(a.description)}</small>` : ''}</span></label></li>`
        )
        .join('')
    : '<li class="ok">Aucune appli préinstallée inutile : c\'est propre.</li>';
  majBoutonApplis();
}

function majBoutonApplis() {
  const n = document.querySelectorAll('#applis-liste input:checked').length;
  $('#btn-applis').disabled = !n;
  $('#btn-applis').textContent = n ? `Désinstaller la sélection (${n})` : 'Désinstaller la sélection';
}

$('#applis-liste').addEventListener('change', majBoutonApplis);
$('#btn-applis').addEventListener('click', async (e) => {
  const paquets = [...document.querySelectorAll('#applis-liste input:checked')].map((c) => c.value);
  const noms = applis.filter((a) => paquets.includes(a.paquet)).map((a) => a.nom);
  const ok = await confirmer(
    'Désinstaller les applis préinstallées',
    `<ul>${noms.map((n) => `<li>${esc(n)}</li>`).join('')}</ul><p>Elles se réinstallent depuis le Microsoft Store si tu changes d'avis.</p>`,
    'Désinstaller'
  );
  if (!ok) return;
  e.target.textContent = 'Désinstallation…';
  try {
    const r = await appel('applis_windows_supprimer', { paquets }, e.target);
    const echecs = r.filter((x) => !x.ok);
    toast(echecs.length ? `${r.length - echecs.length} désinstallée(s), ${echecs.length} échec(s) : ${echecs.map((x) => x.erreur).join(' ; ')}` : `${r.length} appli(s) désinstallée(s).`, 7000);
  } finally {
    chargerApplis();
  }
});

/* ---------- Désinstallation ---------- */

let programmes = [];

async function chargerProgrammes() {
  programmes = await appel('programmes_liste').catch(() => []);
  afficherProgrammes();
}

function afficherProgrammes() {
  const filtre = $('#filtre-programmes').value.trim().toLowerCase();
  const liste = programmes.filter((p) => !filtre || `${p.nom} ${p.editeur}`.toLowerCase().includes(filtre));
  $('#nb-programmes').textContent = `(${programmes.length})`;
  const date = (d) => (/^\d{8}$/.test(d) ? `${d.slice(6, 8)}.${d.slice(4, 6)}.${d.slice(0, 4)}` : '');
  $('#programmes-liste').innerHTML = liste.length
    ? liste
        .map((p) => {
          const details = [p.editeur, p.version, p.taille_ko ? formatOctets(p.taille_ko * 1024) : '', date(p.date)].filter(Boolean).map(esc).join(' · ');
          return `<li><div class="info"><strong>${esc(p.nom)}</strong><small>${details}</small></div><button class="petit" data-desinstaller="${esc(p.id)}">Désinstaller</button></li>`;
        })
        .join('')
    : '<li class="discret">Aucun programme ne correspond.</li>';
}

$('#filtre-programmes').addEventListener('input', afficherProgrammes);
$('#programmes-liste').addEventListener('click', async (e) => {
  const id = e.target.closest('button')?.dataset.desinstaller;
  if (!id) return;
  const p = programmes.find((x) => x.id === id);
  const ok = await confirmer(`Désinstaller ${p.nom}`, '<p>Le désinstalleur du programme va s\'ouvrir : suis ses étapes. La liste se mettra à jour ensuite.</p>', 'Désinstaller');
  if (!ok) return;
  await appel('programme_desinstaller', { id }, e.target);
  // Le désinstalleur tourne dans sa propre fenêtre : on rafraîchit la liste un peu plus tard
  setTimeout(chargerProgrammes, 20000);
});

/* ---------- Programmes au démarrage ---------- */

let demarrage = null;

async function chargerDemarrage() {
  demarrage = await appel('demarrage_liste');
  $('#demarrage-liste').innerHTML = demarrage.length
    ? demarrage
        .map(
          (p, i) => `<li class="${p.actif ? '' : 'inactif'}">
            <div class="info"><strong>${esc(p.nom.replace(/\.lnk$/i, ''))}</strong><small title="${esc(p.commande)}">${p.tous ? 'Tous les utilisateurs · ' : ''}${esc(p.commande)}</small></div>
            <label class="bascule" title="${p.actif ? 'Désactiver' : 'Activer'}"><input type="checkbox" data-i="${i}" ${p.actif ? 'checked' : ''}><span></span></label>
          </li>`
        )
        .join('')
    : '<li class="discret">Aucun programme ne se lance avec Windows.</li>';
  afficherCategories();
  afficherScore();
}

$('#demarrage-liste').addEventListener('change', async (e) => {
  const p = demarrage[e.target.dataset.i];
  try {
    await appel('demarrage_changer', { source: p.source, nom: p.nom, actif: e.target.checked });
    toast(e.target.checked ? `${p.nom} se lancera avec Windows.` : `${p.nom} ne se lancera plus avec Windows.`);
  } catch {}
  chargerDemarrage();
});

/* ---------- Mes jeux ---------- */

const ECLAIR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2 4 13.5h6.5L9.5 22 20 9.5h-6.6z"/></svg>';
const ENGRENAGE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const JOUER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>';
const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Image et état de chaque jeu (nom → { image, genre, installe }) */
let vignettes = new Map();
/** Réglages connus dans les fichiers des jeux (Fortnite, Valorant…) */
let configsJeux = [];
let nomsDefaut = null;
let imagesCherchees = false;

const pareil = (a, b) => a.toLowerCase() === b.toLowerCase();
function configPour(p) {
  return configsJeux.find((c) => c.exes.some((e) => p.exes.some((x) => pareil(x, e))) || pareil(c.nom, p.nom));
}
/** Le fichier de réglages du jeu a encore des réglages à changer */
const configAFaire = (c) => c && c.fichiers && c.reglages.length && !c.optimise;
function estOptimise(p) {
  return p.actif && p.boost && p.priorite_haute && p.gpu_perf && !!reglages?.boost_auto && !configAFaire(configPour(p));
}
/** Jeu présent sur le PC, ou ajouté par l'utilisateur (pas dans la liste d'origine) */
function jeuVisible(p) {
  const c = configPour(p);
  return vignettes.get(p.nom)?.installe || (c && c.fichiers > 0) || (nomsDefaut && !nomsDefaut.has(p.nom));
}
function teinte(nom) {
  let h = 0;
  for (const c of nom) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
const initiales = (nom) =>
  nom
    .split(/[\s:-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((m) => m[0].toUpperCase())
    .join('');

function visuelJeu(p) {
  const v = vignettes.get(p.nom);
  if (v?.image && v.genre !== 'icone') return `<img class="jaquette" src="${v.image}" alt="" draggable="false">`;
  return `<div class="sans-image">${v?.image ? `<img class="icone-jeu" src="${v.image}" alt="" draggable="false">` : `<span class="initiales">${esc(initiales(p.nom))}</span>`}</div>`;
}

function tuileJeu(p, i) {
  const c = configPour(p);
  const opti = estOptimise(p);
  let etat = 'Pas encore optimisé';
  if (!p.actif) etat = 'Pas surveillé';
  else if (opti) etat = 'Optimisé';
  else if (c?.en_cours) etat = 'Partie en cours';
  return `<div class="tuile-jeu${opti ? ' optimise' : ''}" data-i="${i}" style="--teinte:${teinte(p.nom)}">
    <div class="visuel">${visuelJeu(p)}</div>
    <span class="etiquette-opti">${ECLAIR}Optimisé</span>
    <button class="btn-reglages-jeu" data-reglages="${i}" title="Réglages de ${esc(p.nom)}" aria-label="Réglages de ${esc(p.nom)}">${ENGRENAGE}</button>
    <button class="eclair" data-eclair="${i}" title="${opti ? 'Déjà optimisé : relancer' : 'Optimiser'} ${esc(p.nom)}" aria-label="Optimiser ${esc(p.nom)}">${ECLAIR}</button>
    <div class="pied"><div><strong>${esc(p.nom)}</strong><small>${etat}</small></div>${
      vignettes.get(p.nom)?.jouable ? `<button class="btn-jouer" data-jouer="${i}" title="Jouer à ${esc(p.nom)}" aria-label="Jouer à ${esc(p.nom)}">${JOUER}</button>` : ''
    }</div>
  </div>`;
}

function afficherProfils() {
  const visibles = [];
  const absents = [];
  profils.forEach((p, i) => (jeuVisible(p) ? visibles : absents).push([p, i]));
  $('#grille-jeux').innerHTML =
    visibles.map(([p, i]) => tuileJeu(p, i)).join('') +
    `<button class="tuile-ajout" data-ajout><span>+</span>Détecter mes jeux</button>`;
  afficherCarrousel(visibles);
  const zone = $('#jeux-absents');
  zone.hidden = !absents.length;
  zone.querySelector('summary').textContent = `${absents.length} autre${absents.length > 1 ? 's' : ''} jeu${absents.length > 1 ? 'x' : ''} de la liste, pas trouvé${absents.length > 1 ? 's' : ''} sur ce PC`;
  zone.querySelector('.grille-jeux').innerHTML = absents.map(([p, i]) => tuileJeu(p, i)).join('');
  const reste = visibles.filter(([p]) => !estOptimise(p)).length;
  $('#btn-jeux-tout').disabled = !reste;
  if (!$('#fenetre-jeu').hidden) afficherFenetreJeu();
}

async function chargerVignettes(chercher) {
  const liste = await invoke(chercher ? 'jeux_images_chercher' : 'jeux_cartes').catch(() => null);
  if (!liste) return;
  vignettes = new Map(liste.map((c) => [c.nom, c]));
  afficherProfils();
}

async function chargerConfigsJeux() {
  configsJeux = await invoke('jeux_configs').catch(() => []);
  // Jeu installé dont on connaît les réglages mais absent de la liste : ajouté
  const manquants = configsJeux.filter((c) => c.fichiers && !profils.some((p) => configPour(p) === c));
  for (const c of manquants) profils.push({ nom: c.nom, exes: [...c.exes], actif: true, boost: true, priorite_haute: true, gpu_perf: true, resolution: null, oc: true });
  if (manquants.length) await sauverProfils();
  else afficherProfils();
}

async function chargerJeux() {
  if (!nomsDefaut) nomsDefaut = new Set((await invoke('profils_defaut').catch(() => [])).map((p) => p.nom));
  await Promise.all([chargerVignettes(false), chargerConfigsJeux()]);
  // Images manquantes : une seule recherche par ouverture de l'app (le reste vient du cache)
  if (!imagesCherchees) {
    imagesCherchees = true;
    chargerVignettes(true);
  }
}

/** Arcs électriques autour de l'éclair (SVG éphémère) */
function arcs(tuile, nombre = 5, longueur = [30, 58]) {
  if (calme()) return;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'arcs');
  svg.setAttribute('viewBox', '0 0 100 150');
  svg.setAttribute('preserveAspectRatio', 'none');
  for (let k = 0; k < nombre; k++) {
    const angle = Math.random() * Math.PI * 2;
    const l = longueur[0] + Math.random() * (longueur[1] - longueur[0]);
    const points = [[50, 66]];
    for (let s = 1; s <= 6; s++) {
      const d = (l * s) / 6;
      points.push([50 + Math.cos(angle) * d + (Math.random() - 0.5) * 9, 66 + Math.sin(angle) * d * 1.4 + (Math.random() - 0.5) * 9]);
    }
    const ligne = document.createElementNS(ns, 'polyline');
    ligne.setAttribute('points', points.map((p) => p.join(',')).join(' '));
    ligne.setAttribute('pathLength', '1');
    ligne.style.animationDelay = `${Math.random() * 0.12}s`;
    svg.append(ligne);
  }
  tuile.append(svg);
  setTimeout(() => svg.remove(), 700);
}

// Survol : petites étincelles autour de l'éclair
let etincelles = null;
document.addEventListener('mouseover', (e) => {
  const t = e.target.closest?.('.tuile-jeu');
  if (!t || t === etincelles?.tuile) return;
  clearInterval(etincelles?.minuteur);
  etincelles = { tuile: t, minuteur: setInterval(() => (t.matches(':hover') ? arcs(t, 2, [12, 24]) : clearInterval(etincelles.minuteur)), 650) };
});

/** Optimise un jeu : boost, priorité haute, GPU puissant et réglages dans le jeu */
async function optimiserJeu(i, { silencieux = false } = {}) {
  const p = profils[i];
  const tuile = document.querySelector(`.tuile-jeu[data-i="${i}"]`);
  tuile?.classList.add('charge');
  const crepite = tuile && setInterval(() => arcs(tuile), 260);
  if (tuile) arcs(tuile, 7);
  const fait = [];
  const avertir = [];
  try {
    const debut = performance.now();
    Object.assign(p, { actif: true, boost: true, priorite_haute: true, gpu_perf: true });
    await invoke('profils_set', { profils });
    fait.push('boost, priorité haute et carte graphique puissante');
    if (!reglages.boost_auto) {
      reglages.boost_auto = true;
      await sauverReglages();
      afficherReglages();
      fait.push('boost automatique allumé');
    }
    const c = configPour(p);
    if (configAFaire(c)) {
      if (c.en_cours) avertir.push(`ferme ${p.nom} pour optimiser ses réglages en jeu`);
      else {
        const n = await invoke('jeux_config_appliquer', { id: c.id });
        if (n) fait.push(`${n} réglage${n > 1 ? 's' : ''} changé${n > 1 ? 's' : ''} dans le jeu`);
      }
    }
    // L'effet a le temps de se voir
    await new Promise((r) => setTimeout(r, Math.max(0, 900 - (performance.now() - debut))));
  } catch (err) {
    avertir.push(String(err));
  } finally {
    clearInterval(crepite);
    tuile?.classList.remove('charge');
  }
  configsJeux = await invoke('jeux_configs').catch(() => configsJeux);
  afficherProfils();
  const nouvelle = document.querySelector(`.tuile-jeu[data-i="${i}"]`);
  if (nouvelle) {
    nouvelle.classList.add('eclate');
    arcs(nouvelle, 9, [40, 75]);
    setTimeout(() => nouvelle.classList.remove('eclate'), 900);
  }
  if (!silencieux) toast(avertir.length ? `${p.nom} : ${avertir.join(', ')}` : `⚡ ${p.nom} optimisé`, avertir.length ? 7000 : 3000);
  return !avertir.length;
}

/* ---------- Carrousel 3D des jeux ---------- */
const carrousel = { jeux: [], i: 0, stats: null, cle: '' };
function afficherCarrousel(visibles) {
  const zone = $('#carrousel');
  zone.hidden = visibles.length < 3;
  if (zone.hidden) return;
  const choisi = carrousel.jeux[carrousel.i]?.[0].nom, temps = (p) => carrousel.stats?.[p.nom]?.s || 0;
  carrousel.jeux = [...visibles].sort((a, b) => temps(b[0]) - temps(a[0]));
  carrousel.i = Math.max(0, carrousel.jeux.findIndex(([p]) => p.nom === choisi));
  // Les jaquettes ne sont reconstruites que si elles changent : sinon le mouvement serait coupé
  const cle = carrousel.jeux.map(([p]) => p.nom + (vignettes.get(p.nom)?.image?.length || 0)).join('|');
  if (cle !== carrousel.cle) {
    carrousel.cle = cle;
    zone.querySelector('.cr-piste').innerHTML = carrousel.jeux.map(([p], k) => `<button class="cr-jeu" data-k="${k}" aria-label="${esc(p.nom)}" style="--teinte:${teinte(p.nom)}">${visuelJeu(p)}</button>`).join('');
  }
  placerCarrousel();
}
function placerCarrousel() {
  const zone = $('#carrousel'), n = carrousel.jeux.length;
  if (!n) return;
  carrousel.i = Math.min(n - 1, Math.max(0, carrousel.i));
  zone.querySelectorAll('.cr-jeu').forEach((b, k) => {
    const d = k - carrousel.i, a = Math.abs(d), s = Math.sign(d);
    b.style.transform = d ? `translateX(${s * (196 + (a - 1) * 138)}px) translateZ(${-120 - a * 46}px) rotateY(${-s * 52}deg)` : 'translateZ(40px)';
    b.style.zIndex = 50 - a;
    b.style.opacity = a > 4 ? 0 : 1 - a * 0.13;
    b.style.pointerEvents = a > 4 ? 'none' : '';
    b.classList.toggle('actif', !d);
    b.tabIndex = d ? -1 : 0;
  });
  const [p, i] = carrousel.jeux[carrousel.i], v = vignettes.get(p.nom), t = carrousel.stats?.[p.nom], opti = estOptimise(p);
  zone.style.setProperty('--teinte', teinte(p.nom));
  zone.querySelector('.cr-fond').style.backgroundImage = v?.image && v.genre !== 'icone' ? `url('${v.image}')` : '';
  zone.querySelector('[data-pas="-1"]').disabled = !carrousel.i;
  zone.querySelector('[data-pas="1"]').disabled = carrousel.i === n - 1;
  zone.querySelector('.cr-pied').innerHTML = `<div class="cr-infos"><h2>${esc(p.nom)}</h2><p class="discret">${[t?.s && `${duree(t.s)} ces 30 derniers jours`, t?.fps && `${t.fps} FPS en moyenne`, opti ? 'Optimisé' : 'Pas encore optimisé'].filter(Boolean).join(' · ')}</p></div>
    <div class="boutons">${v?.jouable ? `<button class="principal" data-jouer="${i}">Jouer</button>` : ''}<button data-eclair="${i}">${opti ? 'Réoptimiser' : 'Optimiser'}</button><button data-reglages="${i}">Réglages</button></div>`;
}
function tournerCarrousel(pas) { carrousel.i += pas; placerCarrousel(); }
async function chargerStatsCarrousel() {
  const depuis = Date.now() / 1000 - 30 * 86400, l = {};
  for (const s of await invoke('sessions').catch(() => [])) if (s.debut >= depuis) { const x = (l[s.jeu] ??= { s: 0, m: 0, d: 0 }); x.s += s.duree_s; if (s.moyenne > 0) { x.m += s.moyenne * s.duree_s; x.d += s.duree_s; } }
  for (const x of Object.values(l)) x.fps = x.d ? Math.round(x.m / x.d) : 0;
  const premiere = !carrousel.stats;
  carrousel.stats = l;
  if (premiere) carrousel.jeux = [];
  afficherProfils();
}
$('#carrousel').addEventListener('click', (e) => {
  const f = e.target.closest('[data-pas]'), j = e.target.closest('.cr-jeu');
  if (f) tournerCarrousel(Number(f.dataset.pas));
  else if (j) { carrousel.i = Number(j.dataset.k); placerCarrousel(); }
});
$('#carrousel').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  tournerCarrousel(e.key === 'ArrowRight' ? 1 : -1);
});

document.addEventListener('click', (e) => {
  const b = e.target.closest('#page-jeux button');
  if (!b) return;
  if (b.dataset.eclair !== undefined) optimiserJeu(Number(b.dataset.eclair));
  else if (b.dataset.jouer !== undefined) jouer(Number(b.dataset.jouer));
  else if (b.dataset.reglages !== undefined) ouvrirFenetreJeu(Number(b.dataset.reglages));
  else if (b.hasAttribute('data-ajout')) $('#btn-jeux-detecter').click();
});

/** Choix du compte Steam : résout avec le SteamID64 choisi, ou undefined si annulé */
function choisirCompte(p, comptes) {
  return new Promise((resoudre) => {
    const prefere = p.compte_steam || comptes.find((c) => c.actif)?.id;
    $('#comptes-titre').textContent = `Jouer à ${p.nom} avec…`;
    const liste = $('#comptes-liste');
    liste.innerHTML = '';
    comptes.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = `compte-steam${c.id === prefere ? ' prefere' : ''}`;
      b.disabled = !c.memorise;
      b.style.animationDelay = `${i * 50}ms`;
      const photo = document.createElement('span');
      photo.className = 'avatar';
      if (c.avatar) photo.style.backgroundImage = `url("${c.avatar}")`;
      else photo.textContent = (c.pseudo[0] || '?').toUpperCase();
      const texte = document.createElement('span');
      texte.className = 'texte';
      const nom = document.createElement('strong');
      nom.textContent = c.pseudo;
      const detail = document.createElement('small');
      detail.textContent = !c.memorise ? 'Reconnecte-toi une fois dans Steam' : c.actif ? 'Connecté dans Steam' : c.id === p.compte_steam ? 'Dernier choix' : c.identifiant;
      texte.append(nom, detail);
      b.append(photo, texte);
      b.addEventListener('click', () => fin(c.id));
      liste.append(b);
    });
    const fenetre = $('#fenetre-comptes');
    function fin(r) {
      fenetre.hidden = true;
      fenetre.onclick = null;
      resoudre(r);
    }
    $('#comptes-annuler').onclick = () => fin(undefined);
    fenetre.onclick = (e) => e.target === fenetre && fin(undefined);
    fenetre.hidden = false;
    liste.querySelector('.prefere:not(:disabled), button:not(:disabled)')?.focus();
  });
}

async function jouer(i) {
  const p = profils[i];
  const v = vignettes.get(p.nom);
  let compte = null;
  if (v?.steam) {
    const comptes = await invoke('comptes_steam').catch(() => []);
    if (comptes.length > 1) {
      compte = await choisirCompte(p, comptes);
      if (compte === undefined) return;
    }
  }
  const tuile = document.querySelector(`.tuile-jeu[data-i="${i}"]`);
  tuile?.classList.add('lance');
  const actif = compte && !(await invoke('comptes_steam').catch(() => [])).find((c) => c.id === compte)?.actif;
  toast(actif ? `Changement de compte Steam… ${p.nom} se lance juste après.` : `Lancement de ${p.nom}…`, 6000);
  try {
    toast(await invoke('jeu_lancer', { nom: p.nom, compte }), 6000);
    if (compte) p.compte_steam = compte;
  } catch (err) {
    toast(String(err), 8000);
  } finally {
    setTimeout(() => tuile?.classList.remove('lance'), 1200);
  }
}

$('#btn-jeux-tout').addEventListener('click', async (e) => {
  const bouton = e.currentTarget;
  const a = profils.map((p, i) => [p, i]).filter(([p]) => jeuVisible(p) && !estOptimise(p));
  if (!a.length) return toast('Tous tes jeux sont déjà optimisés.');
  bouton.classList.add('chargement');
  let ok = 0;
  for (const [, i] of a) if (await optimiserJeu(i, { silencieux: true })) ok++;
  bouton.classList.remove('chargement');
  toast(ok === a.length ? `⚡ ${ok} jeu${ok > 1 ? 'x' : ''} optimisé${ok > 1 ? 's' : ''}` : `${ok} sur ${a.length} optimisés : ferme les jeux lancés`, 7000);
});

/* Fenêtre de réglages d'un jeu */
let jeuOuvert = null;

function ouvrirFenetreJeu(i) {
  jeuOuvert = profils[i];
  afficherFenetreJeu();
  $('#fenetre-jeu').hidden = false;
  $('#fenetre-jeu [data-fermer]')?.focus();
}
function fermerFenetreJeu() {
  $('#fenetre-jeu').hidden = true;
  jeuOuvert = null;
}

function afficherFenetreJeu() {
  const i = profils.indexOf(jeuOuvert);
  if (i < 0) return fermerFenetreJeu();
  const p = jeuOuvert;
  const v = vignettes.get(p.nom);
  const c = configPour(p);
  const bascule = (champ, titre, texte) =>
    `<label class="bascule"><input type="checkbox" data-champ="${champ}" ${p[champ] ? 'checked' : ''}><span></span><div><strong>${titre}</strong><small>${texte}</small></div></label>`;
  let config = '';
  if (c && c.fichiers) {
    const aChanger = c.reglages.filter((r) => (r.actuel || '').toLowerCase() !== r.cible.toLowerCase());
    const etat = c.en_cours
      ? '<span class="badge orange">Jeu lancé : ferme-le d\'abord</span>'
      : c.optimise
        ? '<span class="badge accent">Optimisés</span>'
        : `<span class="badge">${aChanger.length} réglage${aChanger.length > 1 ? 's' : ''} à changer</span>`;
    config = `<div class="fj-section"><div class="jeu-config-entete"><strong>Réglages dans le jeu</strong>${etat}
        ${!c.optimise && !c.en_cours && c.reglages.length ? `<button class="petit principal" data-config-optimiser>Optimiser</button>` : ''}
        ${c.sauvegarde && !c.en_cours ? `<button class="petit" data-config-restaurer>Restaurer</button>` : ''}</div>
      ${
        c.reglages.length
          ? `<details><summary>Ce qui change</summary><ul>${c.reglages
              .map((r) => `<li>${esc(r.libelle)}${(r.actuel || '').toLowerCase() === r.cible.toLowerCase() ? ' ✓' : ` <span class="discret">(${esc(r.actuel ?? '?')} → ${esc(r.cible)})</span>`}</li>`)
              .join('')}</ul></details>`
          : '<p class="note">Aucun réglage connu dans ce fichier (version du jeu différente).</p>'
      }
      <p class="note">${esc(c.note)}${c.fichiers > 1 ? ` (${c.fichiers} comptes)` : ''}</p></div>`;
  }
  $('#fenetre-jeu .boite').innerHTML = `
    <div class="fj-entete">
      <div class="tuile-jeu mini" style="--teinte:${teinte(p.nom)}"><div class="visuel">${visuelJeu(p)}</div></div>
      <div class="fj-titre">
        <h2 id="fj-titre">${esc(p.nom)}</h2>
        <p class="discret">${esc(p.exes.join(', '))}</p>
        <div class="boutons">
          <label class="bouton petit">Changer l'image<input type="file" accept="image/png,image/jpeg,image/webp" data-image hidden></label>
          ${v?.genre === 'perso' ? '<button class="petit" data-image-origine>Image d\'origine</button>' : ''}
          ${!v?.image || v.genre === 'icone' ? '<button class="petit" data-image-chercher>Chercher l\'image</button>' : ''}
        </div>
      </div>
    </div>
    <div class="interrupteurs fj-bascules">
      ${bascule('actif', 'Repérer ce jeu', 'FPS Cagoule voit quand il se lance et mesure tes FPS.')}
      ${bascule('boost', 'Boost pendant les parties', 'Plan d\'alimentation performant, programmes de ta liste fermés.')}
      ${bascule('priorite_haute', 'Priorité haute', 'Le processeur sert d\'abord le jeu.')}
      ${bascule('gpu_perf', 'Carte graphique la plus puissante', 'Utile sur les PC portables avec deux cartes graphiques.')}
      ${bascule('oc', 'Garder l\'overclocking', 'Décoche si ce jeu plante avec l\'overclocking de la carte graphique.')}
    </div>
    <label class="fj-resolution"><span>Résolution pendant la partie</span><select data-resolution aria-label="Résolution pendant ${esc(p.nom)}">${optionsResolution(p)}</select></label>
    ${config}
    <div class="boutons fj-pied">
      <button class="discret-btn danger" data-retirer>Retirer de la liste</button>
      <button class="principal" data-fermer>Fermer</button>
    </div>`;
}

/** Réduit l'image choisie (400 × 600, recadrée au centre) avant de l'envoyer */
async function reduireImage(fichier) {
  const img = await createImageBitmap(fichier);
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 600;
  const echelle = Math.max(400 / img.width, 600 / img.height);
  const l = img.width * echelle;
  const h = img.height * echelle;
  canvas.getContext('2d').drawImage(img, (400 - l) / 2, (600 - h) / 2, l, h);
  return canvas.toDataURL('image/jpeg', 0.86);
}

$('#fenetre-jeu').addEventListener('click', async (e) => {
  if (e.target === e.currentTarget) return fermerFenetreJeu();
  const b = e.target.closest('button');
  if (!b || !jeuOuvert) return;
  const p = jeuOuvert;
  const c = configPour(p);
  try {
    if (b.hasAttribute('data-fermer')) return fermerFenetreJeu();
    if (b.hasAttribute('data-retirer')) {
      profils.splice(profils.indexOf(p), 1);
      fermerFenetreJeu();
      await sauverProfils();
      return toast(`${p.nom} retiré de la liste.`);
    }
    if (b.hasAttribute('data-config-optimiser')) {
      const n = await appel('jeux_config_appliquer', { id: c.id }, b);
      toast(n ? `${n} réglage${n > 1 ? 's' : ''} changé${n > 1 ? 's' : ''}. Lance le jeu pour en profiter.` : 'Déjà optimisé.');
    } else if (b.hasAttribute('data-config-restaurer')) {
      await appel('jeux_config_restaurer', { id: c.id }, b);
      toast('Réglages du jeu remis comme avant.');
    } else if (b.hasAttribute('data-image-origine')) {
      await appel('jeu_image_effacer', { nom: p.nom }, b);
      return chargerVignettes(true);
    } else if (b.hasAttribute('data-image-chercher')) {
      b.classList.add('chargement');
      const liste = await invoke('jeux_images_chercher', { forcer: p.nom });
      vignettes = new Map(liste.map((x) => [x.nom, x]));
      const v = vignettes.get(p.nom);
      if (!v?.image || v.genre === 'icone') toast('Pas d\'image trouvée pour ce jeu. Tu peux mettre la tienne avec « Changer l\'image ».', 6000);
      return afficherProfils();
    }
  } catch {}
  configsJeux = await invoke('jeux_configs').catch(() => configsJeux);
  afficherProfils();
});

$('#fenetre-jeu').addEventListener('change', async (e) => {
  const c = e.target;
  const p = jeuOuvert;
  if (!p) return;
  if (c.dataset.champ) {
    p[c.dataset.champ] = c.checked;
    sauverProfils();
  } else if (c.dataset.resolution !== undefined) {
    const [largeur, hauteur, etirer] = c.value.split('x').map(Number);
    p.resolution = c.value ? { largeur, hauteur, etirer: etirer === 1 } : null;
    sauverProfils();
  } else if (c.dataset.image !== undefined && c.files[0]) {
    try {
      await appel('jeu_image_choisir', { nom: p.nom, image: await reduireImage(c.files[0]) });
      await chargerVignettes(false);
      toast('Image changée.');
    } catch (err) {
      if (!String(err).includes('Erreur')) toast(`Image illisible : ${err}`, 6000);
    }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#fenetre-jeu').hidden) fermerFenetreJeu();
});

let modesPrincipal = [];

async function chargerModesJeu() {
  const ecrans = await appel('ecrans_liste').catch(() => []);
  modesPrincipal = (ecrans.find((e) => e.principal) || ecrans[0])?.modes || [];
  afficherProfils();
}

/** Liste des résolutions pour un jeu : même format que l'écran = agrandie, autre format = étirée ou bandes noires */
function optionsResolution(p) {
  const r = p.resolution;
  const choisie = r ? `${r.largeur}x${r.hauteur}x${r.etirer ? 1 : 0}` : '';
  const natif = modesPrincipal[0];
  const formatNatif = natif ? formatEcran(natif.largeur, natif.hauteur) : '';
  const valeurs = [];
  const parFormat = {};
  for (const m of modesPrincipal) (parFormat[formatEcran(m.largeur, m.hauteur)] ??= []).push(m);
  let html = `<option value="">Celle du bureau</option>`;
  for (const [format, modes] of Object.entries(parFormat)) {
    html += `<optgroup label="${format}">`;
    for (const m of modes) {
      const base = `${m.largeur}x${m.hauteur}`;
      const variantes = format === formatNatif ? [[1, '']] : [[1, ' étirée'], [0, ' bandes noires']];
      for (const [e, nom] of variantes) {
        const v = `${base}x${e}`;
        valeurs.push(v);
        html += `<option value="${v}" ${v === choisie ? 'selected' : ''}>${m.largeur} × ${m.hauteur}${nom}</option>`;
      }
    }
    html += '</optgroup>';
  }
  // Résolution enregistrée mais absente de la liste (liste pas encore chargée, autre écran)
  if (choisie && !valeurs.includes(choisie)) html += `<option value="${choisie}" selected>${r.largeur} × ${r.hauteur}${r.etirer ? ' étirée' : ''}</option>`;
  return html;
}

async function sauverProfils() {
  await appel('profils_set', { profils });
  afficherProfils();
  planifierSauvegarde();
}

/** Jeux installés qui ne sont pas encore dans la liste */
async function nouveauxJeux() {
  const trouves = await invoke('jeux_installes');
  const connus = new Set(profils.flatMap((p) => p.exes.map((e) => e.toLowerCase())));
  const noms = new Set(profils.map((p) => p.nom.toLowerCase()));
  return trouves.filter((j) => !j.exes.some((e) => connus.has(e.toLowerCase())) && !noms.has(j.nom.toLowerCase()));
}

function ajouterJeux(jeux) {
  for (const j of jeux) profils.push({ nom: j.nom, exes: j.exes, actif: true, boost: true, priorite_haute: true, gpu_perf: true, resolution: null, oc: true });
  try {
    localStorage.setItem('jeuxDetectes', String(Date.now()));
  } catch {}
  return sauverProfils();
}

$('#btn-jeux-detecter').addEventListener('click', async (e) => {
  const bouton = e.currentTarget;
  let jeux;
  try {
    bouton.classList.add('chargement');
    jeux = await nouveauxJeux();
  } catch (err) {
    return toast(`Recherche impossible : ${err}`, 7000);
  } finally {
    bouton.classList.remove('chargement');
  }
  if (!jeux.length) return toast('Aucun nouveau jeu trouvé : tous tes jeux sont déjà dans la liste.');
  const ok = await confirmer(
    `${jeux.length} jeu${jeux.length > 1 ? 'x' : ''} trouvé${jeux.length > 1 ? 's' : ''}`,
    `<p>Coche ceux que FPS Cagoule doit booster :</p><ul class="liste-jeux-trouves">${jeux
      .map((j, i) => `<li><label class="case"><input type="checkbox" data-jeu="${i}" checked> <span><strong>${esc(j.nom)}</strong> <span class="discret">· ${esc(j.source)} · ${esc(j.exes.join(', '))}</span></span></label></li>`)
      .join('')}</ul>`,
    'Ajouter'
  );
  if (!ok) return;
  const choisis = jeux.filter((_, i) => document.querySelector(`[data-jeu="${i}"]`)?.checked);
  await ajouterJeux(choisis);
  toast(`${choisis.length} jeu${choisis.length > 1 ? 'x' : ''} ajouté${choisis.length > 1 ? 's' : ''}. Clique sur l'éclair pour les optimiser.`);
  chargerVignettes(true);
});

/* Un jeu hors des bibliothèques : on choisit son .exe. Sans signature d'éditeur, Windows Defender l'analyse d'abord. */
$('#btn-jeux-ajouter').addEventListener('click', async (e) => {
  const bouton = e.currentTarget;
  if (bouton.classList.contains('chargement')) return;
  const j = await appel('jeu_choisir_exe', undefined, bouton).catch(() => null);
  if (!j) return;
  const deja = profils.find((p) => p.exes.some((x) => x.toLowerCase() === j.exe.toLowerCase()));
  let analyse = null;
  if (!j.signe_par) {
    toast('Fichier sans signature : Windows Defender l\'analyse…', 60000);
    analyse = await appel('jeu_analyser_exe', { chemin: j.chemin }, bouton).catch(() => 'impossible');
    toast('Analyse terminée', 1500);
  }
  if (analyse === 'menace') {
    await confirmer('Menace trouvée', `<p><strong>Windows Defender a trouvé un virus dans ${esc(j.exe)}.</strong></p><p>Le jeu n'est pas ajouté. Ne le lance pas, et supprime-le depuis Sécurité Windows.</p>`, 'Compris', { non: 'Fermer' });
    return;
  }
  const avis = j.signe_par
    ? `<p class="avis-exe ok">Signé par ${esc(j.signe_par)}</p>`
    : analyse === 'sain'
      ? '<p class="avis-exe">Fichier sans signature. Defender n\'a rien trouvé, mais ce n\'est pas une garantie : n\'ajoute que ce que tu connais.</p>'
      : '<p class="avis-exe alerte">Fichier sans signature, et Defender n\'a pas pu l\'analyser. Ne le lance que si tu es sûr de sa source.</p>';
  const ok = await confirmer(
    'Ajouter un jeu',
    `<label class="champ-nom-jeu">Nom<input id="nom-jeu-ajoute" type="text" maxlength="60" spellcheck="false" value="${esc(deja ? deja.nom : j.nom)}"${deja ? ' disabled' : ''}></label><p class="discret chemin-exe">${esc(j.chemin)}</p>${avis}`,
    'Ajouter'
  );
  if (!ok) return;
  let nom = $('#nom-jeu-ajoute').value.trim() || j.nom || j.exe;
  if (deja) deja.chemin = j.chemin;
  else {
    // Un nom par jeu : il sert de clé pour les images et les réglages
    const base = nom;
    for (let i = 2; profils.some((p) => p.nom.toLowerCase() === nom.toLowerCase()); i++) nom = `${base} (${i})`;
    profils.push({ nom, exes: [j.exe], actif: true, boost: true, priorite_haute: true, gpu_perf: true, resolution: null, oc: true, chemin: j.chemin });
  }
  await sauverProfils();
  toast(`${nom} ajouté à tes jeux`);
  await chargerVignettes(false);
  chargerVignettes(true);
});

/** Une fois par semaine, à l'ouverture : les jeux installés depuis sont ajoutés tout seuls */
async function detecterJeuxAuto() {
  let derniere = 0;
  try {
    derniere = Number(localStorage.getItem('jeuxDetectes')) || 0;
  } catch {}
  if (Date.now() - derniere < 7 * 864e5) return;
  const jeux = await nouveauxJeux().catch(() => []);
  await ajouterJeux(jeux);
  if (jeux.length) toast(`${jeux.length} nouveau${jeux.length > 1 ? 'x' : ''} jeu${jeux.length > 1 ? 'x' : ''} ajouté${jeux.length > 1 ? 's' : ''} au boost : ${jeux.map((j) => j.nom).slice(0, 4).join(', ')}${jeux.length > 4 ? '…' : ''}`, 8000);
}


async function sauverReglages() {
  await appel('reglages_set', { reglages });
  planifierSauvegarde();
}

function afficherReglages() {
  $('#boost-auto').checked = reglages.boost_auto;
  $('#boost-max').checked = reglages.boost_max;
  $('#mesure-fps').checked = reglages.mesure_fps;
  $('#overlay').checked = reglages.overlay;
  $('#overlay-details').checked = reglages.overlay_details;
  $('#ligne-overlay-details').hidden = !reglages.overlay;
  $('#degats-fin-manche').checked = reglages.degats_fin_manche;
  $('#tableau-r6').checked = reglages.tableau_r6;
  $('#tracker-r6').checked = reglages.tracker_r6;
  afficherUbisoft();
  afficherSauvegarde();
  $('#maj-auto').checked = reglages.maj_auto;
  $('#couleurs-en-jeu').checked = reglages.couleurs_en_jeu;
  $('#priorite-basse').checked = reglages.priorite_basse;
  $('#discord').checked = reglages.discord;
  $('#clips-auto').checked = reglages.clips_auto;
  $('#ligne-discord').hidden = !etat.discord;
  $('#fond-liste').innerHTML = reglages.priorite_basse_applis.length
    ? reglages.priorite_basse_applis.map((a, i) => `<span class="puce">${esc(a)}<button data-retirer="${i}" title="Retirer">✕</button></span>`).join('')
    : '<span class="discret">Aucun programme.</span>';
  $('#fermer-liste').innerHTML = reglages.fermer_applis.length
    ? reglages.fermer_applis.map((a, i) => `<span class="puce">${esc(a)}<button data-retirer="${i}" title="Retirer">✕</button></span>`).join('')
    : '<span class="discret">Aucun programme.</span>';
}

for (const [id, champ] of [['#boost-auto', 'boost_auto'], ['#boost-max', 'boost_max'], ['#mesure-fps', 'mesure_fps'], ['#overlay', 'overlay'], ['#overlay-details', 'overlay_details'], ['#degats-fin-manche', 'degats_fin_manche'], ['#tableau-r6', 'tableau_r6'], ['#tracker-r6', 'tracker_r6'], ['#maj-auto', 'maj_auto'], ['#couleurs-en-jeu', 'couleurs_en_jeu'], ['#priorite-basse', 'priorite_basse'], ['#discord', 'discord'], ['#clips-auto', 'clips_auto']]) {
  $(id).addEventListener('change', (e) => {
    reglages[champ] = e.target.checked;
    sauverReglages();
    if (champ === 'overlay') $('#ligne-overlay-details').hidden = !e.target.checked;
  });
}

$('#fermer-liste').addEventListener('click', (e) => {
  const i = e.target.dataset.retirer;
  if (i === undefined) return;
  reglages.fermer_applis.splice(Number(i), 1);
  sauverReglages();
  afficherReglages();
});

async function chargerChoixFermer() {
  const noms = await appel('processus_liste');
  // On évite de proposer Windows lui-même : le fermer planterait la session
  const systeme = /^(system|registry|smss|csrss|wininit|winlogon|services|lsass|svchost|dwm|explorer|fontdrvhost|sihost|ctfmon|conhost|runtimebroker|searchhost|startmenuexperiencehost|textinputhost|shellexperiencehost|securityhealth.*|msmpeng|nissrv|spoolsv|audiodg|wudfhost|dllhost|taskhostw|lsaiso|memcompression|fps-cagoule|msedgewebview2|presentmon)(\.exe)?$/i;
  const options = '<option value="">Choisir un programme ouvert…</option>' + noms.filter((n) => !systeme.test(n)).map((n) => `<option>${esc(n)}</option>`).join('');
  $('#fermer-choix').innerHTML = options;
  $('#fond-choix').innerHTML = options;
}

$('#fond-liste').addEventListener('click', (e) => {
  const i = e.target.dataset.retirer;
  if (i === undefined) return;
  reglages.priorite_basse_applis.splice(Number(i), 1);
  sauverReglages();
  afficherReglages();
});

$('#btn-fond-ajout').addEventListener('click', () => {
  const n = $('#fond-choix').value;
  if (!n || reglages.priorite_basse_applis.some((a) => a.toLowerCase() === n.toLowerCase())) return;
  reglages.priorite_basse_applis.push(n);
  sauverReglages();
  afficherReglages();
});

$('#btn-fermer-ajout').addEventListener('click', () => {
  const n = $('#fermer-choix').value;
  if (!n || reglages.fermer_applis.some((a) => a.toLowerCase() === n.toLowerCase())) return;
  reglages.fermer_applis.push(n);
  sauverReglages();
  afficherReglages();
});

/* ---------- Partie en cours ---------- */

let jeuActuel = null;
function afficherJeu(jeu) {
  const finie = !!jeuActuel && !jeu;
  jeuActuel = jeu || null;
  $('#jeu-vide').hidden = !!jeu || !!tableau.derniere;
  $('#jeu-derniere').hidden = !!jeu || !tableau.derniere;
  $('#jeu-actif').hidden = !jeu;
  $('#carte-jeu h2').textContent = !jeu && tableau.derniere ? 'Dernière partie' : 'Partie en cours';
  if (!jeu) {
    // Partie qui vient de finir : le tableau de bord se met à jour (dernière partie, semaine)
    if (finie && tableau.charge) chargerTableau();
    return;
  }
  $('#jeu-nom').textContent = jeu.nom;
  $('#jeu-badge').hidden = !jeu.boost;
  $('#jeu-fps').textContent = jeu.fps ? Math.round(jeu.fps) : '–';
  $('#jeu-actions').innerHTML = jeu.actions.map((a) => `<li>${esc(a)}</li>`).join('');
  afficherTempJeu(jeu.temp_gpu);
}

function afficherTempJeu(t) {
  const p = $('#jeu-temp');
  p.hidden = !t;
  if (!t) return;
  p.textContent = `Carte graphique : ${t} °C${t >= 85 ? ' — elle chauffe beaucoup : vérifie la ventilation du boîtier' : ''}`;
  p.className = t >= 85 ? 'alerte' : 'discret';
}
listen('temp_gpu', (e) => afficherTempJeu(e.payload));

listen('jeu', (e) => afficherJeu(e.payload));
listen('fps', (e) => ($('#jeu-fps').textContent = Math.round(e.payload)));

/* ---------- Tableau de bord ---------- */

const tableau = { derniere: null, charge: false, materiel: null, clipsLe: 0 };
const ICONE_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const ICONE_ATTENTION = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v7M12 17.5v.5"/></svg>';
const ICONE_JOUER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>';
const go = (o) => o / 1024 ** 3;
const nombre = (n, decimales = 1) => n.toLocaleString('fr-CH', { maximumFractionDigits: decimales });

/** « aujourd'hui à 21:40 », « hier à 23:05 », sinon la date */
function quand(ts) {
  const d = new Date(ts * 1000);
  const heure = d.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' });
  const jours = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  if (jours === 0) return `aujourd'hui à ${heure}`;
  if (jours === 1) return `hier à ${heure}`;
  return `${d.toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' })}`;
}

const dureeLongue = (s) => (s >= 86400 ? `${Math.floor(s / 86400)} j ${Math.floor((s % 86400) / 3600)} h` : duree(s));

async function chargerTableau() {
  tableau.charge = true;
  const [sessions, cartesJeux] = await Promise.all([invoke('sessions').catch(() => []), vignettes.size ? null : invoke('jeux_cartes').catch(() => null)]);
  if (cartesJeux) vignettes = new Map(cartesJeux.map((c) => [c.nom, c]));
  afficherSemaine(sessions);
  afficherDerniere(sessions.filter((s) => s.duree_s >= 60).at(-1));
  afficherJeuxRapides(sessions);
  majSante();
  // Liste des clips : lue au plus une fois par minute (elle peut être sur le serveur)
  if (Date.now() - tableau.clipsLe > 60000) {
    tableau.clipsLe = Date.now();
    tableau.clips = clipsListe.length ? clipsListe : await invoke('clips_liste').then(avecImages).catch(() => []);
  }
  afficherClipsTableau(clipsListe.length ? clipsListe : tableau.clips || []);
  annoncerTrophees(sessions);
}

/* ---------- Trophées ---------- */
const trophees = { scene: null, etat: [], choisi: null };

async function lireTrophees(sessions) {
  const clips = clipsListe.length ? clipsListe : tableau.clips?.length ? tableau.clips : await invoke('clips_liste').catch(() => []);
  if (!tweaks.length) tweaks = await invoke('tweaks_liste').catch(() => []);
  let r6 = null;
  if (reglages?.tracker_r6) {
    const comptes = await invoke('r6_comptes').catch(() => []);
    const lire = (cmd, rien) => Promise.all(comptes.map((c) => invoke(cmd, { profil: c.profil }).catch(() => rien)));
    const [bilans, manches] = await Promise.all([lire('r6_bilan', null), lire('r6_lieux', [])]);
    r6 = resumerR6(bilans, manches.flat()) || { gagnees: 0, kills: 0, maps: 0, operateurs: 0 };
  }
  const etat = calculer({ sessions, clips, optimisations: tweaks.filter((t) => t.disponible && t.actif).length, score: scoreAffiche, r6 });
  let vus = null;
  try { vus = JSON.parse(localStorage.getItem('trophees')); } catch {}
  const r = comparer(etat, vus);
  try { localStorage.setItem('trophees', JSON.stringify(r.vus)); } catch {}
  return { etat, nouveaux: r.nouveaux };
}
/** Au tableau de bord : un mot quand un niveau vient d'être gagné */
async function annoncerTrophees(sessions) {
  const { nouveaux } = await lireTrophees(sessions);
  if (!nouveaux.length) return;
  const t = nouveaux.sort((a, b) => b.niveau - a.niveau)[0];
  trophees.choisi = t.id;
  document.querySelector('nav [data-page="trophees"]').classList.add('tr-nouveau');
  toast(nouveaux.length > 1 ? `${nouveaux.length} nouveaux trophées, dont ${t.titre} (${NIVEAUX[t.niveau - 1]})` : `Nouveau trophée : ${t.titre} (${NIVEAUX[t.niveau - 1]})`, 7000);
}
function fermerTrophees() {
  trophees.ouvert = false;
  trophees.scene?.detruire();
  trophees.scene = null;
}
const nombreTr = (n) => n.toLocaleString('fr-CH');
function choisirTrophee(id) {
  const t = trophees.etat.find((x) => x.id === id) || trophees.etat[0];
  trophees.choisi = t.id;
  trophees.scene?.montrer(t);
  document.querySelectorAll('#tr-grille .tr-tuile').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === t.id));
  $('#tr-fiche').innerHTML = `<div class="p3-entre"><small class="tr-niveau n${t.niveau}">${t.niveau ? NIVEAUX[t.niveau - 1] : 'Pas encore gagné'}</small><h2>${esc(t.titre)}</h2><p class="discret">${esc(t.texte)}</p>
    ${t.ferme ? '<p>Active le suivi Rainbow Six dans les réglages pour le débloquer.</p>' : `<p class="tr-valeur"><strong>${nombreTr(t.valeur)}</strong> ${esc(t.valeur < 2 ? t.unite.replace(/s$/, '') : t.unite)}</p>
    <div class="tr-paliers">${t.paliers.map((p, i) => `<div class="n${i + 1}${t.niveau > i ? ' gagne' : ''}" title="${NIVEAUX[i]} : ${nombreTr(p)} ${esc(t.unite)}"><i style="--p:${t.niveau > i ? 100 : t.niveau === i ? Math.round(t.progres * 100) : 0}%"></i><span>${nombreTr(p)}</span></div>`).join('')}</div>
    <p class="discret">${t.prochain == null ? 'Niveau maximum atteint.' : `Encore ${nombreTr(Math.max(0, t.prochain - t.valeur))} pour le niveau ${NIVEAUX[t.niveau]}.`}</p>`}</div>`;
}
async function chargerTrophees() {
  trophees.ouvert = true;
  document.querySelector('nav [data-page="trophees"]').classList.remove('tr-nouveau');
  const { etat } = await lireTrophees(tableau.sessions || (await invoke('sessions').catch(() => [])));
  if (!trophees.ouvert) return;
  // Les plus beaux d'abord, puis ceux qui sont les plus proches
  trophees.etat = etat.sort((a, b) => b.niveau - a.niveau || a.ferme - b.ferme || b.progres - a.progres);
  $('#tr-total').textContent = `${etat.reduce((n, t) => n + t.niveau, 0)} sur ${etat.length * NIVEAUX.length}`;
  $('#tr-grille').innerHTML = etat.map((t) => `<button class="tr-tuile n${t.niveau}" data-id="${t.id}" aria-pressed="false"><img alt="" width="92" height="92" hidden><strong>${esc(t.titre)}</strong><small>${t.ferme ? 'Suivi R6 coupé' : t.prochain == null ? 'Niveau maximum' : `${nombreTr(t.valeur)} / ${nombreTr(t.prochain)}`}</small><i style="--p:${Math.round(t.progres * 100)}%"></i></button>`).join('');
  if (!trophees.scene) {
    try {
      const scene = await creerTrophees3d($('#tr-scene'), etat);
      if (!trophees.ouvert) return scene.detruire();
      trophees.scene?.detruire();
      trophees.scene = scene;
    } catch { $('#tr-scene').hidden = true; }
  }
  const images = trophees.scene?.vignettes(etat);
  if (images) document.querySelectorAll('#tr-grille .tr-tuile').forEach((b) => { const i = b.querySelector('img'); i.src = images.get(b.dataset.id); i.hidden = false; });
  choisirTrophee(trophees.choisi);
}
$('#tr-grille').addEventListener('click', (e) => { const b = e.target.closest('.tr-tuile'); if (b) choisirTrophee(b.dataset.id); });

const NOMS_JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/** Lundi 0 h de la semaine actuelle, moins `recul` semaines (secondes Unix) */
function lundi(recul) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * recul);
  return d.getTime() / 1000;
}

function afficherSemaine(sessions) {
  tableau.sessions = sessions;
  dessinerSemaine();
}

/** Semaine du lundi au dimanche (tableau.recul semaines en arrière) : chiffres, et une barre par jour */
function dessinerSemaine() {
  const sessions = tableau.sessions || [];
  const recul = (tableau.recul ??= 0);
  // Les jours sont recalculés à partir de dates (pas de 86 400 s fixes : changements d'heure)
  const jours = [...Array(7)].map((_, i) => {
    const d = new Date(lundi(recul) * 1000);
    d.setDate(d.getDate() + i);
    return { debut: d.getTime() / 1000, date: d, secondes: 0, parties: 0, parJeu: {} };
  });
  const fin = (() => {
    const d = new Date(jours[6].date);
    d.setDate(d.getDate() + 1);
    return d.getTime() / 1000;
  })();
  const semaine = sessions.filter((s) => s.debut >= jours[0].debut && s.debut < fin);
  for (const s of semaine) {
    const j = jours.findLast((j) => s.debut >= j.debut);
    j.secondes += s.duree_s;
    j.parties++;
    j.parJeu[s.jeu] = (j.parJeu[s.jeu] || 0) + s.duree_s;
  }
  const total = semaine.reduce((t, s) => t + s.duree_s, 0);
  const mesurees = semaine.filter((s) => s.moyenne > 0);
  const poids = mesurees.reduce((t, s) => t + s.duree_s, 0);
  $('#tb-temps').textContent = total ? duree(total) : '0 min';
  $('#tb-parties').textContent = semaine.length;
  $('#tb-fps').textContent = poids ? Math.round(mesurees.reduce((t, s) => t + s.moyenne * s.duree_s, 0) / poids) : '–';
  const court = (d) => d.toLocaleDateString('fr-CH', { day: 'numeric', month: 'short' });
  $('#tb-semaine-titre').textContent = recul === 0 ? 'Cette semaine' : recul === 1 ? 'Semaine dernière' : `Du ${court(jours[0].date)} au ${court(jours[6].date)}`;
  $('#tb-semaine-titre').title = `Du lundi ${court(jours[0].date)} au dimanche ${court(jours[6].date)}`;
  $('#tb-semaine-apres').disabled = recul === 0;
  const premiere = sessions.reduce((m, s) => Math.min(m, s.debut), Infinity);
  $('#tb-semaine-avant').disabled = !(premiere < jours[0].debut);
  const maintenant = Date.now() / 1000;
  const maxi = Math.max(...jours.map((j) => j.secondes), 1);
  tableau.jours = jours;
  tableau.semaine = semaine;
  tableau.finSemaine = fin;
  $('#tb-semaine-partager').disabled = !semaine.length;
  $('#tb-jours').innerHTML = jours
    .map((j, i) => {
      const futur = j.debut > maintenant;
      const auj = maintenant >= j.debut && maintenant < (jours[i + 1]?.debut ?? fin);
      const hauteur = j.secondes ? Math.max(6, Math.round((j.secondes / maxi) * 70)) : futur ? 70 : 2;
      const nom = NOMS_JOURS[j.date.getDay()];
      return `<div class="tb-jour${j.secondes ? '' : ' vide'}${auj ? ' aujourdhui' : ''}${futur ? ' futur' : ''}" data-i="${i}" tabindex="0" aria-label="${nom} : ${j.secondes ? duree(j.secondes) + ' de jeu' : futur ? 'à venir' : 'pas joué'}"><span class="barre-jour" style="height:calc((100% - 22px) * ${hauteur / 70})"></span><small>${auj ? 'auj.' : nom.slice(0, 3) + '.'}</small></div>`;
    })
    .join('');
  cacherInfobulle();
}

function montrerInfobulle(el) {
  const j = tableau.jours?.[el.dataset.i];
  if (!j) return;
  const bulle = $('#tb-infobulle');
  const date = j.date.toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' });
  const futur = j.debut > Date.now() / 1000;
  const principal = Object.entries(j.parJeu).sort((a, b) => b[1] - a[1])[0];
  bulle.innerHTML = `<strong>${esc(date.charAt(0).toUpperCase() + date.slice(1))}</strong>${
    futur
      ? '<span>À venir</span>'
      : j.secondes
        ? `<span><b>${duree(j.secondes)}</b> de jeu · ${j.parties} partie${j.parties > 1 ? 's' : ''}</span>${principal ? `<br><span>Surtout ${esc(principal[0])}</span>` : ''}`
        : '<span>Pas joué</span>'
  }`;
  document.querySelectorAll('.tb-jour.survol').forEach((x) => x.classList.remove('survol'));
  el.classList.add('survol');
  bulle.hidden = false;
  // Au-dessus de la barre, sans sortir de la carte
  const carte = $('#carte-semaine').getBoundingClientRect();
  const barre = el.querySelector('.barre-jour').getBoundingClientRect();
  const demi = bulle.offsetWidth / 2;
  const x = Math.min(Math.max(barre.left + barre.width / 2 - carte.left, demi + 8), carte.width - demi - 8);
  bulle.style.left = `${x}px`;
  bulle.style.top = `${barre.top - carte.top - 8}px`;
}

function cacherInfobulle() {
  $('#tb-infobulle').hidden = true;
  document.querySelectorAll('.tb-jour.survol').forEach((x) => x.classList.remove('survol'));
}

$('#tb-jours').addEventListener('mouseover', (e) => {
  const j = e.target.closest('.tb-jour');
  if (j) montrerInfobulle(j);
});
$('#tb-jours').addEventListener('mouseleave', cacherInfobulle);
$('#tb-jours').addEventListener('focusin', (e) => {
  const j = e.target.closest('.tb-jour');
  if (j) montrerInfobulle(j);
});
$('#tb-jours').addEventListener('focusout', cacherInfobulle);
// La semaine affichée, en image à partager
$('#tb-semaine-partager').addEventListener('click', async (e) => {
  const debut = tableau.jours[0].debut, fin = tableau.finSemaine, dedans = (s) => s >= debut && s < fin;
  const parties = (await invoke('r6_session', { depuisMs: debut * 1000 }).catch(() => [])).filter((p) => dedans(p.date_ms / 1000));
  const genres = (clipsListe.length ? clipsListe : tableau.clips || []).filter((c) => dedans(c.date)).map(genreClip);
  const d = resumerSemaine({ sessions: tableau.semaine, jours: tableau.jours, parties, genres });
  const jour = (t, o) => new Date(t * 1000).toLocaleDateString('fr-CH', o);
  const image = d.r6?.operateur && icone(d.r6.operateur).match(/src="([^"]+)"/)?.[1];
  await dessinerSemaineCarte($('#ps-toile'), d, { titre: `Du ${jour(debut, { day: 'numeric' })} au ${jour(fin - 7200, { day: 'numeric', month: 'long' })}`, pseudo: parties.at(-1)?.moi_pseudo, iconeOperateur: image });
  $('#partage-semaine').hidden = false;
  $('#ps-copier').focus();
});
const imageSemaine = () => new Promise((ok, non) => $('#ps-toile').toBlob((b) => (b ? ok(b) : non(new Error('image vide'))), 'image/png'));
const fermerSemaine = () => { $('#partage-semaine').hidden = true; $('#tb-semaine-partager').focus(); };
$('#ps-fermer').addEventListener('click', fermerSemaine);
$('#partage-semaine').addEventListener('click', (e) => e.target.id === 'partage-semaine' && fermerSemaine());
document.addEventListener('keydown', (e) => e.key === 'Escape' && !$('#partage-semaine').hidden && fermerSemaine());
$('#ps-copier').addEventListener('click', async () => {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': imageSemaine() })]);
    toast('Image copiée : colle-la dans Discord avec Ctrl+V.');
  } catch {
    toast("Impossible de copier l'image : utilise « Enregistrer ».");
  }
});
$('#ps-enregistrer').addEventListener('click', async (e) => {
  const lu = new FileReader();
  lu.onload = () => appel('image_enregistrer', { nom: `Ma semaine ${new Date(tableau.jours[0].debut * 1000).toLocaleDateString('fr-CH').replaceAll('.', '-')}`, donnees: lu.result.split(',')[1] }, e.target).then(() => toast('Image enregistrée dans Images\\FPS Cagoule.')).catch(() => {});
  lu.readAsDataURL(await imageSemaine());
});

$('#tb-semaine-avant').addEventListener('click', () => {
  tableau.recul++;
  dessinerSemaine();
});
$('#tb-semaine-apres').addEventListener('click', () => {
  tableau.recul = Math.max(0, tableau.recul - 1);
  dessinerSemaine();
});

/** Courbe des FPS d'une partie (petite, sans axes) */
function miniCourbe(valeurs) {
  if (!valeurs?.length || valeurs.length < 2) return '';
  const l = 300, h = 56, maxi = Math.max(...valeurs, 1);
  const pts = valeurs.map((v, i) => [(i / (valeurs.length - 1)) * l, h - 3 - (v / maxi) * (h - 8)]);
  const ligne = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  return `<svg class="tb-courbe" viewBox="0 0 ${l} ${h}" preserveAspectRatio="none" role="img" aria-label="FPS pendant la partie, de ${Math.min(...valeurs)} à ${maxi}"><title>FPS pendant la partie : de ${Math.min(...valeurs)} à ${maxi}</title><path class="aire" d="${ligne}L${l} ${h}L0 ${h}Z"/><path class="ligne" d="${ligne}" vector-effect="non-scaling-stroke"/></svg>`;
}

function afficherDerniere(s) {
  tableau.derniere = s || null;
  if (s) {
    $('#jeu-derniere').innerHTML = `
      <div class="jeu-ligne"><strong>${esc(s.jeu)}</strong>${s.boost ? '<span class="badge accent">Boosté</span>' : ''}</div>
      <span class="tb-etiquette">${quand(s.debut)} · ${duree(s.duree_s)}${s.temp_gpu ? ` · carte graphique ${s.temp_gpu} °C au plus` : ''}</span>
      ${s.moyenne > 0 ? `<div class="tb-derniere-chiffres"><div><strong>${Math.round(s.moyenne)}</strong><small>FPS moyen</small></div><div><strong>${Math.round(s.low1)}</strong><small>1 % low</small></div></div>` : ''}
      ${miniCourbe(s.courbe)}`;
    if (/rainbow six/i.test(s.jeu)) afficherSessionR6(s);
  }
  afficherJeu(jeuActuel);
}

/** Dernière session de R6 : victoires, KD et parties, avec la 3D si leurs replays sont encore là */
async function afficherSessionR6(s) {
  // Un peu avant le lancement mesuré : la date d'une partie est celle de sa première manche
  const [parties, replays] = await Promise.all([invoke('r6_session', { depuisMs: Math.round((s.debut - 120) * 1000) }).catch(() => []), invoke('r6_replays').catch(() => [])]);
  if (!parties?.length || tableau.derniere !== s) return;
  const gagnees = parties.filter((p) => p.resultat.nous > p.resultat.eux).length, perdues = parties.filter((p) => p.resultat.nous < p.resultat.eux).length;
  const k = parties.reduce((t, p) => t + p.resultat.kills, 0), m = parties.reduce((t, p) => t + p.resultat.morts, 0);
  const ligne = (p) => {
    const r = p.resultat, issue = r.nous > r.eux ? 'gagnee' : r.nous < r.eux ? 'perdue' : '';
    const contenu = `<b>${r.nous} – ${r.eux}</b><span>${esc(p.map || 'Map inconnue')}</span><small>${r.partiel ? '' : `${r.kills} / ${r.morts} / ${r.assists}`}</small>`;
    return replays?.includes(p.partie)
      ? `<button class="tb-r6-partie ${issue}" data-revoir="${esc(p.partie)}" data-titre="${esc(`${p.map || 'Rainbow Six'} · ${datePartieR6(p.date_ms)}`)}" title="Revoir en 3D">${contenu}<em>3D</em></button>`
      : `<div class="tb-r6-partie ${issue}">${contenu}</div>`;
  };
  $('#jeu-derniere').insertAdjacentHTML('beforeend', `<div class="tb-r6"><p><b class="gagnee">${gagnees}</b> gagnée${gagnees > 1 ? 's' : ''} <b class="perdue">${perdues}</b> perdue${perdues > 1 ? 's' : ''}${m ? ` <b>${(k / m).toFixed(2)}</b> KD` : ''}</p>${parties.slice(0, 3).map(ligne).join('')}</div>`);
}
$('#jeu-derniere').addEventListener('click', (e) => {
  const b = e.target.closest('[data-revoir]');
  if (b) revoirPartie(b.dataset.revoir, b.dataset.titre, b);
});

async function majSante() {
  if (!tableau.materiel) {
    const [g, c] = await Promise.all([invoke('carte_graphique').catch(() => null), invoke('processeur').catch(() => null)]);
    tableau.materiel = { g, c };
    $('#tb-gpu').textContent = g?.nom || 'Carte graphique inconnue';
    $('#tb-cpu').textContent = c?.nom || '';
    $('#tb-gpu').title = $('#tb-gpu').textContent;
    $('#tb-cpu').title = $('#tb-cpu').textContent;
  }
  const [s, conso] = await Promise.all([invoke('sante_pc').catch(() => null), invoke('conso').catch(() => null)]);
  if (!s) return;
  const controles = [];
  if (s.temp_gpu)
    controles.push({
      nom: 'Carte graphique',
      valeur: `${s.temp_gpu} °C`,
      ok: s.temp_gpu < 83,
      conseil: s.temp_gpu < 83 ? '' : 'Elle chauffe : vérifie la ventilation et la poussière.',
    });
  if (s.memoire_totale) {
    const pc = Math.round((1 - s.memoire_libre / s.memoire_totale) * 100);
    controles.push({
      nom: 'Mémoire',
      valeur: `${nombre(go(s.memoire_totale - s.memoire_libre))} / ${Math.round(go(s.memoire_totale))} Go`,
      ok: pc < 85,
      jauge: pc,
      conseil: pc < 85 ? '' : 'Presque pleine : ferme les programmes inutiles avant de jouer.',
    });
  }
  if (s.disque_total) {
    const libre = go(s.disque_libre);
    const ok = libre >= 20 && s.disque_libre / s.disque_total >= 0.08;
    controles.push({
      nom: 'Disque C:',
      valeur: `${nombre(libre, libre >= 100 ? 0 : 1)} Go libres`,
      ok,
      conseil: ok ? '' : 'Peu de place : Windows et les jeux ralentissent.',
      action: ok ? null : ['Nettoyer', 'nettoyage'],
    });
  }
  const jours = s.allume_depuis_s / 86400;
  controles.push({
    nom: 'Allumé depuis',
    valeur: dureeLongue(s.allume_depuis_s),
    ok: jours < 7,
    conseil: jours < 7 ? '' : 'Un redémarrage remet Windows au propre (mémoire, mises à jour).',
  });
  if (s.optimisations_dispo) {
    const manque = s.optimisations_dispo - s.optimisations;
    controles.push({
      nom: 'Optimisations',
      valeur: `${s.optimisations} / ${s.optimisations_dispo}`,
      ok: manque <= 2,
      conseil: manque <= 2 ? '' : `${manque} pas encore appliquées.`,
      action: manque <= 2 ? null : ['Optimiser', 'optimisations'],
    });
  }
  if (conso) {
    const mo = conso.app_mo + conso.interface_mo + conso.presentmon_mo;
    controles.push({ nom: 'FPS Cagoule', valeur: `${Math.round(mo)} Mo · ${nombre(conso.cpu)} % CPU`, ok: true });
  }
  const a_regarder = controles.filter((c) => !c.ok).length;
  $('#tb-verdict').className = `tb-verdict ${a_regarder ? 'attention' : 'ok'}`;
  $('#tb-verdict').textContent = a_regarder ? `${a_regarder} point${a_regarder > 1 ? 's' : ''} à regarder` : 'Tout va bien';
  $('#tb-controles').innerHTML = controles
    .map(
      (c) => `<li class="tb-controle ${c.ok ? 'tb-ok' : 'tb-attention'}">
        <span class="etat" title="${c.ok ? 'Tout va bien' : 'À regarder'}">${c.ok ? ICONE_OK : ICONE_ATTENTION}</span>
        <span>${esc(c.nom)}</span><span class="valeur">${esc(c.valeur)}</span>
        ${c.jauge != null ? `<div class="tb-jauge${c.jauge >= 85 ? ' haute' : ''}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${c.jauge}" aria-label="${esc(c.nom)}"><span style="width:${c.jauge}%"></span></div>` : ''}
        ${c.conseil ? (c.action ? `<button class="conseil" data-page-aller="${c.action[1]}">${esc(c.conseil)} ${esc(c.action[0])} →</button>` : `<span class="conseil">${esc(c.conseil)}</span>`) : ''}
      </li>`
    )
    .join('');
}

$('#tb-controles').addEventListener('click', (e) => {
  const page = e.target.closest('[data-page-aller]')?.dataset.pageAller;
  if (page) document.querySelector(`button[data-page="${page}"]`)?.click();
});

function afficherClipsTableau(liste) {
  const recents = [...liste].sort((a, b) => b.date - a.date);
  const semaine = recents.filter((c) => c.date >= Date.now() / 1000 - 7 * 86400);
  const multi = ['ACE', '4K', '3K'].map((g) => [g, semaine.filter((c) => genreClip(c) === g).length]).filter(([, n]) => n);
  $('#tb-clips-resume').textContent = semaine.length ? `${semaine.length} cette semaine${multi.length ? ' · ' + multi.map(([g, n]) => `${n} ${g}`).join(' · ') : ''}` : '';
  $('#tb-clips').innerHTML = recents.length
    ? recents
        .slice(0, 8)
        .map(
          (c, i) =>
            `<button class="tb-clip" data-i="${i}" title="${esc(c.nom)}"${c.miniature ? ` style="background-image:url('${c.miniature}')"` : ''}>${genreClip(c) ? `<b>${genreClip(c)}</b>` : ''}<span>${esc(c.nom)}</span></button>`
        )
        .join('')
    : `<p class="tb-vide">${reglages?.clips ? 'Pas encore de clip : en jeu, appuie sur ' + esc(reglages.clips_touche?.nom || 'F8') + '.' : 'Active l\'enregistrement dans Clips pour garder tes meilleurs moments.'}</p>`;
  tableau.clipsRecents = recents.slice(0, 8);
}

$('#tb-clips').addEventListener('click', (e) => {
  const c = tableau.clipsRecents?.[e.target.closest('.tb-clip')?.dataset.i];
  if (!c) return;
  document.querySelector('button[data-page="clips"]').click();
  ouvrirEditeur(c);
});
$('#tb-clips-tout').addEventListener('click', () => document.querySelector('button[data-page="clips"]').click());
$('#tb-jeux-tout').addEventListener('click', () => document.querySelector('button[data-page="jeux"]').click());

function afficherJeuxRapides(sessions) {
  const depuis = Date.now() / 1000 - 30 * 86400;
  const temps = {};
  for (const s of sessions.filter((s) => s.debut >= depuis)) temps[s.jeu] = (temps[s.jeu] || 0) + s.duree_s;
  const jeux = profils
    .map((p, i) => ({ p, i, v: vignettes.get(p.nom), t: temps[p.nom] || 0 }))
    .filter((j) => j.v?.jouable)
    .sort((a, b) => b.t - a.t)
    .slice(0, 6);
  $('#carte-jouer').hidden = !jeux.length;
  $('#tb-jeux').innerHTML = jeux
    .map(
      (j) =>
        `<button class="tb-jeu" data-i="${j.i}" title="Jouer à ${esc(j.p.nom)}${j.t ? ` · ${duree(j.t)} ces 30 derniers jours` : ''}"${j.v?.image ? ` style="background-image:url('${j.v.image}')"` : ''}><span class="tb-jouer-icone">${ICONE_JOUER}</span><span>${esc(j.p.nom)}</span></button>`
    )
    .join('');
}

$('#tb-jeux').addEventListener('click', (e) => {
  const b = e.target.closest('.tb-jeu');
  if (b) jouer(Number(b.dataset.i));
});

// Santé du PC : rafraîchie toutes les 15 s, seulement quand le tableau de bord est à l'écran
setInterval(() => {
  if (!document.hidden && $('#page-accueil').classList.contains('actif') && tableau.charge) majSante();
}, 15000);

/* ---------- Connexion ---------- */

async function chargerCartes() {
  const cartes = await appel('reseau_cartes').catch(() => []);
  $('#cartes-reseau').innerHTML = cartes.length
    ? cartes
        .map(
          (c) =>
            `${ligne(c.nom, `${c.wifi ? 'Wi-Fi' : 'Câble'} · ${c.vitesse}`)}<p class="discret">${esc(c.description)}</p>${
              c.wifi ? '<p class="alerte">Tu joues en Wi-Fi : un câble Ethernet supprime la plupart des pics de ping, plus que n\'importe quel réglage.</p>' : ''
            }`
        )
        .join('')
    : '<p class="discret">Aucune carte réseau connectée.</p>';
}

$('#btn-ping').addEventListener('click', async (e) => {
  const b = e.target;
  b.disabled = true;
  b.textContent = 'Test en cours…';
  try {
    const res = await appel('reseau_ping');
    $('#ping-resultats').innerHTML = res
      .map((r) => {
        if (r.moyenne == null) return `<div class="ping"><strong>${esc(r.cible)}</strong><p class="verdict alerte">Aucune réponse.</p></div>`;
        const box = r.cible.startsWith('Ta box');
        const mauvais = r.pertes > 0 || r.gigue > (box ? 2 : 5) || (box && r.moyenne > 5);
        const verdict = mauvais
          ? box
            ? 'Instable entre ton PC et ta box : c\'est souvent le Wi-Fi. Essaie un câble.'
            : r.pertes > 0
              ? 'Des paquets se perdent : relance le test ; si ça persiste, redémarre ta box.'
              : 'Ping irrégulier : ferme les téléchargements et les vidéos sur les autres appareils.'
          : 'Stable, rien à signaler.';
        return `<div class="ping">
          <strong>${esc(r.cible)}<small class="discret"> ${esc(r.adresse)}</small></strong>
          <div class="valeur">${r.moyenne.toFixed(0)} ms<small>ping moyen</small></div>
          <div class="valeur">${r.gigue.toFixed(1)} ms<small>gigue</small></div>
          <div class="valeur">${r.pertes.toFixed(0)} %<small>pertes</small></div>
          <p class="verdict ${mauvais ? 'alerte' : 'ok'}">${verdict}</p>
        </div>`;
      })
      .join('');
  } finally {
    b.disabled = false;
    b.textContent = 'Relancer le test';
  }
});

/* ---------- Périphériques : fréquence de la souris ---------- */

{
  const zone = $('#zone-souris');
  // pointerrawupdate donne chaque position envoyée par la souris ; pointermove est limité à la fréquence de l'écran
  const evenement = 'onpointerrawupdate' in window ? 'pointerrawupdate' : 'pointermove';
  let compte = 0;
  let debut = 0;
  let meilleur = 0;
  zone.addEventListener(evenement, () => {
    const t = performance.now();
    if (!debut) debut = t;
    compte++;
    if (t - debut >= 250) {
      const hz = (compte * 1000) / (t - debut);
      meilleur = Math.max(meilleur, hz);
      $('#souris-hz').textContent = Math.round(meilleur);
      $('#souris-ms').textContent = (1000 / meilleur).toFixed(meilleur > 900 ? 2 : 1);
      compte = 0;
      debut = t;
    }
  });
  zone.addEventListener('pointerleave', () => {
    compte = 0;
    debut = 0;
  });
  zone.addEventListener('dblclick', () => {
    meilleur = 0;
    $('#souris-hz').textContent = $('#souris-ms').textContent = '–';
  });
}

/* ---------- Écrans ---------- */

let couleurs = {};
let ecransListe = [];
const FORMATS = [['32:9', 32 / 9], ['21:9', 21 / 9], ['16:9', 16 / 9], ['16:10', 1.6], ['3:2', 1.5], ['4:3', 4 / 3], ['5:4', 1.25]];
const pgcd = (a, b) => (b ? pgcd(b, a % b) : a);
/** Format d'une résolution : 16:9, 4:3… (les 21:9 « réels » vont de 2,33 à 2,39) */
function formatEcran(l, h) {
  const r = l / h;
  const f = FORMATS.find(([, v]) => Math.abs(r - v) / v < 0.035);
  if (f) return f[0];
  const g = pgcd(l, h);
  return `${l / g}:${h / g}`;
}
const ECHELLES = [
  [0, 'Par défaut'],
  [1, 'Étirée (plein écran)'],
  [2, 'Bandes noires'],
];

/** Remplit les listes résolution / fréquence d'une carte d'écran pour le format choisi */
function remplirAffichage(carte, choix) {
  const e = ecransListe.find((x) => x.id === carte.dataset.id);
  const format = carte.dataset.format;
  const natif = e.modes[0];
  const modes = e.modes.filter((m) => !format || formatEcran(m.largeur, m.hauteur) === format);
  const actuel = choix || `${e.largeur}x${e.hauteur}`;
  const selRes = carte.querySelector('[data-res]');
  selRes.innerHTML = modes
    .map((m) => {
      const v = `${m.largeur}x${m.hauteur}`;
      return `<option value="${v}" ${v === actuel ? 'selected' : ''}>${m.largeur} × ${m.hauteur}${m === natif ? ' (native)' : ''}</option>`;
    })
    .join('');
  remplirFrequences(carte);
  carte.querySelectorAll('[data-format]').forEach((b) => b.classList.toggle('actif', b.dataset.format === format));
}

function remplirFrequences(carte) {
  const e = ecransListe.find((x) => x.id === carte.dataset.id);
  const [l, h] = carte.querySelector('[data-res]').value.split('x').map(Number);
  const m = e.modes.find((x) => x.largeur === l && x.hauteur === h);
  const freqs = m ? m.frequences : [e.hz];
  const voulue = l === e.largeur && h === e.hauteur ? e.hz : Math.max(...freqs);
  carte.querySelector('[data-freq]').innerHTML = freqs.map((f) => `<option ${f === voulue ? 'selected' : ''}>${f}</option>`).join('');
}
const NEUTRE = { luminosite: 0, contraste: 1, gamma: 1, vibrance: null };
const CURSEURS = [
  { champ: 'luminosite', titre: 'Luminosité', min: -0.3, max: 0.3, pas: 0.01, aff: (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}` },
  { champ: 'contraste', titre: 'Contraste', min: 0.7, max: 1.3, pas: 0.01, aff: (v) => `${Math.round(v * 100)} %` },
  { champ: 'gamma', titre: 'Gamma', min: 0.7, max: 1.5, pas: 0.01, aff: (v) => v.toFixed(2) },
];

async function chargerEcrans() {
  const [ecrans, c] = await Promise.all([appel('ecrans_liste'), appel('couleurs_get')]);
  couleurs = c;
  ecransListe = ecrans;
  $('#ecrans').innerHTML = ecrans.length
    ? ecrans
        .map((e) => {
          const r = { ...NEUTRE, ...couleurs[e.id] };
          if (e.vibrance != null && r.vibrance == null) r.vibrance = e.vibrance;
          const max = Math.max(...e.frequences, e.hz);
          const curseurs = CURSEURS.map(
            (k) => `<label class="curseur"><span>${k.titre}</span><input type="range" data-champ="${k.champ}" min="${k.min}" max="${k.max}" step="${k.pas}" value="${r[k.champ]}"><output>${k.aff(r[k.champ])}</output></label>`
          ).join('');
          const vibrance =
            e.vibrance != null
              ? `<label class="curseur"><span>Vibrance</span><input type="range" data-champ="vibrance" min="50" max="100" step="1" value="${r.vibrance}"><output>${r.vibrance} %</output></label>`
              : '<p class="discret">Vibrance : disponible seulement sur les écrans branchés à une carte NVIDIA.</p>';
          return `<div class="carte ecran" data-id="${esc(e.id)}">
            <div class="e3-scene"></div>
            <div class="entete"><h2>${esc(e.nom)}</h2>${e.principal ? '<span class="badge">Principal</span>' : ''}${e.hdr_actif ? '<span class="badge bleu">HDR actif</span>' : e.hdr_supporte ? '<span class="badge">HDR possible</span>' : ''}</div>
            <p class="discret">Actuellement ${e.largeur} × ${e.hauteur} (${formatEcran(e.largeur, e.hauteur)}) à ${e.hz} Hz${e.hz < max ? ` · <span class="alerte">ton écran monte à ${max} Hz</span>` : ''}</p>
            <div class="formats">
              <button class="petit" data-format="">Tous</button>
              ${[...new Set(e.modes.map((m) => formatEcran(m.largeur, m.hauteur)))].map((f) => `<button class="petit" data-format="${f}">${f}</button>`).join('')}
            </div>
            <div class="reglages-affichage">
              <label>Résolution<select data-res></select></label>
              <label>Fréquence<select data-freq></select></label>
              <label>Mise à l'échelle<select data-echelle>${ECHELLES.map(([v, n]) => `<option value="${v}" ${v === e.mise_echelle ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
              <button class="principal" data-action="mode">Appliquer</button>
            </div>
            <h2 style="margin-top:14px">Couleurs en jeu</h2>
            ${curseurs}${vibrance}
            <div class="boutons">
              <button class="principal" data-action="enregistrer">Enregistrer</button>
              <button data-action="essayer">Essayer maintenant</button>
              <button data-action="retablir">Rétablir</button>
              <button class="discret-btn" data-action="neutre">Valeurs neutres</button>
            </div>
          </div>`;
        })
        .join('')
    : '<p class="discret">Aucun écran trouvé.</p>';
  document.querySelectorAll('#ecrans .ecran').forEach((carte) => {
    const e = ecransListe.find((x) => x.id === carte.dataset.id);
    carte.dataset.format = formatEcran(e.largeur, e.hauteur);
    remplirAffichage(carte);
    const i = ecransListe.indexOf(e), n = ecransListe.length, plus = e.modes.reduce((a, m) => (m.largeur * m.hauteur > a.largeur * a.hauteur ? m : a), e);
    apercusEcrans.set(carte, creerEcran3d(carte.querySelector('.e3-scene'), { natif: plus.largeur / plus.hauteur, cote: n > 1 ? (i < n / 2 ? 20 : -20) : -20 }));
    apercuEcran(carte);
  });
}
const apercusEcrans = new WeakMap();
/** L'écran en 3D suit ce qui est choisi dans sa carte, avant même « Appliquer » */
function apercuEcran(carte) {
  const [largeur, hauteur] = (carte.querySelector('[data-res]').value || '1920x1080').split('x').map(Number);
  apercusEcrans.get(carte)?.({ couleurs: lireCarteEcran(carte), largeur, hauteur, etire: carte.querySelector('[data-echelle]').value !== '2', hz: Number(carte.querySelector('[data-freq]').value) || 60 });
}

/** Essaie le mode choisi ; sans « Garder » sous 15 s, l'ancien revient (côté app ET côté interface) */
async function essayerAffichage(carte, bouton) {
  const e = ecransListe.find((x) => x.id === carte.dataset.id);
  const [largeur, hauteur] = carte.querySelector('[data-res]').value.split('x').map(Number);
  const hz = Number(carte.querySelector('[data-freq]').value);
  const echelle = Number(carte.querySelector('[data-echelle]').value);
  const params = { id: e.id, largeur, hauteur, hz, echelle: echelle === 0 && e.mise_echelle === 0 ? null : echelle };
  let avertissement;
  try {
    avertissement = await appel('ecran_mode_essayer', params, bouton);
  } catch {
    return;
  }
  const garder = await confirmer(
    'Garder cet affichage ?',
    `<p>${largeur} × ${hauteur} (${formatEcran(largeur, hauteur)}) à ${hz} Hz.</p>${avertissement ? `<p class="alerte">${esc(avertissement)}</p>` : ''}<p>Sans réponse, l'ancien affichage revient tout seul.</p>`,
    'Garder',
    { delai: 14, non: 'Revenir' }
  );
  if (garder) {
    await appel('ecran_mode_confirmer', { id: e.id }).then(() => toast('Affichage enregistré.')).catch(() => {});
  } else {
    await invoke('ecran_mode_annuler', { id: e.id });
    toast('Ancien affichage remis.');
  }
  chargerEcrans();
}

function lireCarteEcran(carte) {
  const r = { ...NEUTRE };
  carte.querySelectorAll('input[type="range"]').forEach((i) => (r[i.dataset.champ] = Number(i.value)));
  return r;
}

$('#ecrans').addEventListener('input', (e) => {
  const i = e.target;
  if (i.type !== 'range') return;
  const k = CURSEURS.find((c) => c.champ === i.dataset.champ);
  i.nextElementSibling.textContent = k ? k.aff(Number(i.value)) : `${i.value} %`;
  apercuEcran(i.closest('.ecran'));
});

$('#ecrans').addEventListener('change', (e) => {
  if (e.target.matches('[data-res]')) remplirFrequences(e.target.closest('.ecran'));
  if (e.target.matches('select')) apercuEcran(e.target.closest('.ecran'));
});

$('#ecrans').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  const carte = b?.closest('.ecran');
  if (!carte) return;
  const id = carte.dataset.id;
  if (b.dataset.format !== undefined) {
    carte.dataset.format = b.dataset.format;
    remplirAffichage(carte);
    return apercuEcran(carte);
  }
  if (b.dataset.action === 'mode') return essayerAffichage(carte, b);
  const r = lireCarteEcran(carte);
  if (b.dataset.action === 'enregistrer') {
    couleurs[id] = r;
    await appel('couleurs_set', { couleurs });
    toast(reglages.couleurs_en_jeu ? 'Couleurs enregistrées : elles seront appliquées pendant tes parties.' : 'Couleurs enregistrées. Active « Mes couleurs de jeu pendant les parties » dans les réglages, onglet En jeu.', 6000);
  } else if (b.dataset.action === 'essayer') {
    const erreurs = await appel('couleurs_essayer', { couleurs: { [id]: r } }, b);
    toast(erreurs.length ? erreurs.join(' ; ') : 'Aperçu appliqué. « Rétablir » remet les couleurs d\'avant.', 6000);
  } else if (b.dataset.action === 'retablir') {
    await appel('couleurs_retablir', {}, b);
    toast('Couleurs remises comme avant.');
  } else if (b.dataset.action === 'neutre') {
    carte.querySelectorAll('input[type="range"]').forEach((i) => {
      i.value = i.dataset.champ === 'vibrance' ? 50 : NEUTRE[i.dataset.champ];
      i.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
});

/* ---------- Pilotes ---------- */

const LIENS = {
  amd: 'https://www.amd.com/fr/support/download/drivers.html',
  intel: 'https://www.intel.com/content/www/us/en/download-center/home.html',
  nvidia: 'https://www.nvidia.com/fr-fr/drivers/',
};
const Mo = (o) => `${(o / 1048576).toFixed(0)} Mo`;
let suiviNvidia = null;

// Catégories Windows (PNPClass) → libellés ; les composants internes sont masqués par défaut
const CATEGORIES = {
  Display: 'Cartes graphiques', Monitor: 'Écrans', Net: 'Réseau', Bluetooth: 'Bluetooth',
  MEDIA: 'Son', AudioEndpoint: 'Entrées et sorties audio', Mouse: 'Souris', Keyboard: 'Claviers',
  HIDClass: 'Manettes et périphériques USB', USB: 'Contrôleurs USB', Camera: 'Caméras', Image: 'Caméras',
  DiskDrive: 'Disques', SCSIAdapter: 'Contrôleurs de stockage', HDC: 'Contrôleurs de stockage',
  Printer: 'Imprimantes', PrintQueue: 'Imprimantes', Biometric: 'Biométrie', Battery: 'Batteries',
  Ports: 'Ports', SecurityDevices: 'Sécurité', Firmware: 'Micrologiciels', System: 'Système (chipset)',
  Processor: 'Processeur', Sensor: 'Capteurs', WPD: 'Appareils portables', USBDevice: 'Périphériques USB',
};
const INTERNES = new Set(['SoftwareDevice', 'SoftwareComponent', 'Volume', 'VolumeSnapshot', 'LegacyDriver', 'Computer', 'Extension', 'SWD', 'Processor', '']);
let peripheriques = [];
let majWU = null;
const categorie = (p) => CATEGORIES[p.classe] || p.classe || 'Autres';
const majPour = (p) => majWU?.find((m) => m.materiel && p.materiel.some((h) => h.toLowerCase() === m.materiel.toLowerCase()));

async function chargerPilotes() {
  chargerGpu();
  const liste = appel('peripheriques').catch(() => []);
  if (!majWU) rechercherWU();
  peripheriques = await liste;
  const cats = [...new Set(peripheriques.filter((p) => !INTERNES.has(p.classe)).map(categorie))].sort((a, b) => a.localeCompare(b, 'fr'));
  $('#classe-peripheriques').innerHTML = '<option value="">Toutes les catégories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  afficherPeripheriques();
}

function etatPeripherique(p) {
  if (p.erreur === 28) return '<span class="badge rouge">Pilote manquant</span>';
  if (p.erreur === 22) return '<span class="badge">Désactivé</span>';
  if (p.erreur) return `<span class="badge rouge">Problème (code ${p.erreur})</span>`;
  if (majPour(p)) return '<span class="badge orange">Mise à jour disponible</span>';
  return '<span class="badge accent">OK</span>';
}

function afficherPeripheriques() {
  const filtre = $('#filtre-peripheriques').value.trim().toLowerCase();
  const cat = $('#classe-peripheriques').value;
  const problemes = $('#problemes-peripheriques').checked;
  const internes = $('#systeme-peripheriques').checked;
  const liste = peripheriques
    .filter((p) => internes || !INTERNES.has(p.classe))
    .filter((p) => !cat || categorie(p) === cat)
    .filter((p) => !problemes || p.erreur || majPour(p))
    .filter((p) => !filtre || `${p.nom} ${p.fabricant} ${p.fournisseur}`.toLowerCase().includes(filtre))
    .sort((a, b) => categorie(a).localeCompare(categorie(b), 'fr') || a.nom.localeCompare(b.nom, 'fr'));
  $('#nb-peripheriques').textContent = `(${liste.length})`;
  let groupe = '';
  $('#peripheriques tbody').innerHTML = liste.length
    ? liste
        .map((p) => {
          const i = peripheriques.indexOf(p);
          const maj = majPour(p);
          let ligneGroupe = '';
          if (categorie(p) !== groupe) {
            groupe = categorie(p);
            ligneGroupe = `<tr class="groupe"><td colspan="4">${esc(groupe)}</td></tr>`;
          }
          return `${ligneGroupe}<tr>
            <td>${esc(p.nom)}<small>${esc(p.fabricant || '')}</small></td>
            <td>${p.version ? `${esc(p.version)}<small>${p.date ? new Date(p.date).toLocaleDateString('fr-CH') : ''}${p.fournisseur ? ` · ${esc(p.fournisseur)}` : ''}</small>` : '<span class="discret">–</span>'}</td>
            <td>${etatPeripherique(p)}</td>
            <td class="actions">${maj ? `<button class="petit principal" data-maj="${esc(maj.id)}">Mettre à jour</button>` : ''}${p.materiel.length ? `<button class="petit" data-web="${i}">Chercher sur internet</button>` : ''}</td>
          </tr>`;
        })
        .join('')
    : '<tr><td colspan="4" class="discret">Aucun appareil ne correspond.</td></tr>';
}

['#filtre-peripheriques', '#classe-peripheriques', '#problemes-peripheriques', '#systeme-peripheriques'].forEach((id) =>
  $(id).addEventListener('input', afficherPeripheriques)
);

$('#peripheriques').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.web) {
    const p = peripheriques[b.dataset.web];
    // L'identifiant le plus précis (VEN_…&DEV_…) est le premier de la liste
    return appel('pilote_chercher_web', { nom: p.nom, materiel: p.materiel[0] });
  }
  if (b.dataset.maj) {
    b.disabled = true;
    b.textContent = 'Installation…';
    try {
      const r = await appel('pilotes_wu_installer', { ids: [b.dataset.maj] });
      const ok = r.details.every((d) => d.ok);
      toast(ok ? `Pilote installé.${r.redemarrage ? ' Redémarre ton PC pour terminer.' : ''}` : 'Windows Update n\'a pas pu installer ce pilote.', 7000);
      if (ok) majWU = majWU.filter((m) => m.id !== b.dataset.maj);
      chargerPilotes();
    } catch {
      b.disabled = false;
      b.textContent = 'Mettre à jour';
    }
  }
});

async function chargerGpu() {
  const carte = $('#carte-gpu');
  let nv = null;
  try {
    nv = await invoke('pilote_nvidia');
  } catch (e) {
    carte.innerHTML = `<h2>Carte graphique</h2><p class="alerte">Recherche impossible (${esc(e)}). Vérifie ta connexion.</p>`;
    return;
  }
  if (!nv) {
    // AMD ou Intel : pas d'API publique pour connaître le dernier pilote
    const gpus = (derniereAnalyse?.gpus || []).filter((g) => !/microsoft|virtual|hyper-v/i.test(g.nom));
    const amd = gpus.some((g) => /amd|radeon/i.test(g.nom));
    carte.innerHTML = `<h2>Carte graphique</h2>
      ${gpus.map((g) => ligne(g.nom, `${g.pilote || ''}${g.datePilote ? ` (${new Date(g.datePilote).toLocaleDateString('fr-CH')})` : ''}`)).join('')}
      <p class="discret">AMD et Intel ne publient pas de moyen de connaître leur dernier pilote. Leur page officielle détecte ta carte ; tu peux y prendre le pilote seul, sans garder leur application.</p>
      <button data-lien="${amd ? 'amd' : 'intel'}">Ouvrir la page des pilotes ${amd ? 'AMD' : 'Intel'}</button>`;
    return;
  }
  const aJour = !nv.derniere || nv.installe === nv.derniere;
  carte.innerHTML = `<span class="tb-verdict ${!nv.derniere ? '' : aJour ? 'ok' : 'attention'}">${!nv.derniere ? 'Non vérifié' : aJour ? 'À jour' : 'Nouveau pilote'}</span>
    <h2>${esc(nv.gpu)}</h2>
    <div class="pil-versions"><div><small>Installé</small><strong>${esc(nv.installe)}</strong></div>${nv.derniere && !aJour ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg><div class="neuf"><small>Du ${esc(nv.date)}</small><strong>${esc(nv.derniere)}</strong></div>` : ''}</div>
    ${nv.derniere ? '' : '<p class="discret">Modèle introuvable dans le catalogue NVIDIA.</p>'}
    ${!aJour ? `<p class="discret" title="À l'installation, choisis « Personnalisée » pour décocher NVIDIA App si tu n'en veux pas, et coche « Installation propre » en cas de souci.">${esc(nv.taille)}, direct de NVIDIA, sans NVIDIA App.</p>
      <button class="principal" id="btn-nvidia">Télécharger le pilote ${esc(nv.derniere)}</button>
      <div id="nvidia-progression" hidden><div class="barre"><div></div></div><span class="discret"></span></div>` : ''}
    ${!nv.derniere ? `<button data-lien="nvidia">Ouvrir la page des pilotes NVIDIA</button>` : ''}`;
  $('#btn-nvidia')?.addEventListener('click', async (e) => {
    await appel('pilote_nvidia_telecharger', { url: nv.url, version: nv.derniere }, e.target);
    e.target.hidden = true;
    suivreNvidia();
  });
  // Un téléchargement lancé avant de quitter la page continue : on le retrouve
  const t = await invoke('pilote_nvidia_progression');
  if (t && t.version === nv.derniere && $('#btn-nvidia')) {
    $('#btn-nvidia').hidden = true;
    suivreNvidia();
  }
}

function suivreNvidia() {
  clearInterval(suiviNvidia);
  const bloc = $('#nvidia-progression');
  bloc.hidden = false;
  const maj = async () => {
    const t = await invoke('pilote_nvidia_progression');
    if (!t || !document.body.contains(bloc)) return clearInterval(suiviNvidia);
    const pct = t.total ? Math.min(100, (t.recu / t.total) * 100) : 0;
    bloc.querySelector('.barre div').style.width = `${t.fini && !t.erreur ? 100 : pct}%`;
    const texte = bloc.querySelector('span');
    if (t.erreur) {
      clearInterval(suiviNvidia);
      texte.textContent = t.erreur;
      texte.className = 'alerte';
    } else if (t.fini) {
      clearInterval(suiviNvidia);
      texte.innerHTML = '';
      const b = document.createElement('button');
      b.className = 'principal';
      b.textContent = "Lancer l'installation";
      b.onclick = () => appel('pilote_nvidia_installer', {}, b).then(() => toast("Installateur NVIDIA ouvert. L'écran peut clignoter pendant l'installation."));
      texte.append(b);
    } else {
      texte.textContent = `${Mo(t.recu)}${t.total ? ` sur ${Mo(t.total)}` : ''}`;
    }
  };
  maj();
  suiviNvidia = setInterval(maj, 1000);
}

$('#page-pilotes').addEventListener('click', (e) => {
  const lien = e.target.closest('[data-lien]')?.dataset.lien;
  if (lien) appel('ouvrir_lien', { lien: LIENS[lien] });
});

async function rechercherWU() {
  const b = $('#btn-wu');
  b.disabled = true;
  b.textContent = 'Recherche en cours…';
  $('#wu-resultats').innerHTML = '';
  try {
    majWU = await appel('pilotes_wu_rechercher');
    $('#wu-resultats').innerHTML = majWU.length
      ? `<ul class="liste-wu">${majWU
          .map((m) => `<li><label><input type="checkbox" value="${esc(m.id)}" checked><span>${esc(m.titre)}<small>${esc(m.fabricant || '')}${m.date ? ` · ${new Date(m.date).toLocaleDateString('fr-CH')}` : ''}${m.taille ? ` · ${Mo(m.taille)}` : ''}</small></span></label></li>`)
          .join('')}</ul><div class="boutons"><button class="principal" id="btn-wu-installer">Installer la sélection</button></div>`
      : '<p class="ok">Aucune mise à jour de pilote proposée : tout est à jour.</p>';
    afficherPeripheriques();
  } finally {
    b.disabled = false;
    b.textContent = 'Relancer la recherche';
  }
}
$('#btn-wu').addEventListener('click', rechercherWU);

$('#wu-resultats').addEventListener('click', async (e) => {
  if (e.target.id !== 'btn-wu-installer') return;
  const ids = [...document.querySelectorAll('#wu-resultats input:checked')].map((c) => c.value);
  if (!ids.length) return;
  const b = e.target;
  b.disabled = true;
  b.textContent = 'Téléchargement et installation…';
  try {
    const r = await appel('pilotes_wu_installer', { ids });
    const ok = r.details.filter((d) => d.ok).length;
    $('#wu-resultats').innerHTML = `<ul class="liste-wu">${r.details.map((d) => `<li class="${d.ok ? 'ok' : 'alerte'}">${d.ok ? '✓' : '✗'} ${esc(d.titre)}</li>`).join('')}</ul>${
      r.redemarrage ? '<p class="alerte">Redémarre ton PC pour terminer l\'installation.</p>' : ''
    }`;
    toast(`${ok} pilote(s) installé(s) sur ${r.details.length}.`, 6000);
    majWU = null;
    chargerPilotes();
  } catch {
    b.disabled = false;
    b.textContent = 'Installer la sélection';
  }
});

/* ---------- Benchmark ---------- */

let benchHistorique = [];
let benchEnCours = false;
const nf = (v, d = 0) => Number(v).toLocaleString('fr-CH', { maximumFractionDigits: d, minimumFractionDigits: d });
const TESTS_BENCH = [
  ['cpu_un', 'Processeur · 1 cœur'],
  ['cpu_tous', 'Processeur · tous les cœurs'],
  ['ram', 'Mémoire'],
  ['disque', 'Disque'],
  ['gpu', 'Carte graphique'],
];

function ecart(actuel, avant) {
  if (!avant) return '';
  const p = ((actuel - avant) / avant) * 100;
  if (Math.abs(p) < 1) return '<span class="ecart">=</span>';
  return `<span class="ecart ${p > 0 ? 'plus' : 'moins'}">${p > 0 ? '+' : ''}${nf(p)} %</span>`;
}

/** Toile des 5 tests : le dernier en plein, le précédent en pointillé. Même échelle pour les deux. */
function radarBenchmark(dernier, avant) {
  const noms = ['1 cœur', 'Tous les cœurs', 'Mémoire', 'Disque', 'Carte graphique'], cles = TESTS_BENCH.map((t) => t[0]);
  // Racine carrée : une carte graphique 10 fois plus forte n'écrase pas les autres axes
  const max = Math.max(1, ...cles.flatMap((c) => [dernier[c] || 0, avant?.[c] || 0])), R = 92;
  const pt = (i, k) => { const a = (i / 5) * 2 * Math.PI - Math.PI / 2; return [(Math.cos(a) * R * k).toFixed(1), (Math.sin(a) * R * k).toFixed(1)]; };
  const forme = (b) => cles.map((c, i) => pt(i, Math.sqrt((b[c] || 0) / max)).join(',')).join(' ');
  const cotes = ['middle', 'start', 'start', 'end', 'end'];
  return `<svg viewBox="-215 -125 430 240" role="img" aria-label="${cles.map((c, i) => `${noms[i]} ${dernier[c] || 0} points`).join(', ')}">
    ${[0.25, 0.5, 0.75, 1].map((k) => `<polygon class="grille" points="${cles.map((_, i) => pt(i, k).join(',')).join(' ')}"/>`).join('')}
    ${cles.map((_, i) => `<line class="grille" x2="${pt(i, 1)[0]}" y2="${pt(i, 1)[1]}"/>`).join('')}
    ${avant ? `<polygon class="avant" points="${forme(avant)}"><title>Test précédent</title></polygon>` : ''}
    <polygon class="actuel" points="${forme(dernier)}"/>
    ${cles.map((c, i) => { const [x, y] = pt(i, Math.sqrt((dernier[c] || 0) / max)), [X, Y] = pt(i, 1.13); return `<circle cx="${x}" cy="${y}" r="3.5"><title>${noms[i]} : ${nf(dernier[c] || 0)} points</title></circle><text x="${X}" y="${Number(Y) + 4}" text-anchor="${cotes[i]}">${noms[i]}</text>`; }).join('')}
  </svg>${avant ? '<small><i></i>Maintenant<i class="avant"></i>Test précédent</small>' : ''}`;
}

function afficherBenchmark() {
  const dernier = benchHistorique.at(-1);
  const avant = benchHistorique.at(-2);
  $('#btn-bench-copier').hidden = !dernier;
  $('#bench-radar').hidden = !dernier;
  $('#bench-historique').hidden = !dernier;
  if (dernier) $('#bench-radar').innerHTML = radarBenchmark(dernier, avant);
  if (!dernier) {
    $('#bench-resultats').innerHTML = '';
  } else {
    $('#bench-total').innerHTML = `${nf(dernier.total)}${ecart(dernier.total, avant?.total)}`;
    $('#bench-comparaison').textContent = avant
      ? `Comparé au test du ${new Date(avant.date * 1000).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'short' })} (${avant.optimisations_actives} optimisations actives, contre ${dernier.optimisations_actives} maintenant).`
      : 'Premier test : relance-le après tes optimisations pour comparer.';
    const d = dernier.details || {};
    const details = {
      cpu_un: d.cpu ? `${nf(d.cpu.un_coeur)} calculs/s` : '',
      cpu_tous: d.cpu ? `${d.cpu.coeurs} cœurs · ${nf(d.cpu.tous)} calculs/s` : '',
      ram: d.ram ? `${nf(d.ram.debit, 1)} Go/s · ${nf(d.ram.latence, 0)} ns` : '',
      disque: d.disque ? `Lecture ${nf(d.disque.lecture)} Mo/s · écriture ${nf(d.disque.ecriture)} Mo/s · 4 Ko ${nf(d.disque.aleatoire_4k, 1)} Mo/s` : (d.erreur_disque ? esc(d.erreur_disque) : ''),
      gpu: d.gpu ? `${esc(d.gpu.nom || '')} · ${nf(d.gpu.images_s)} images/s en 1080p` : (d.erreur_gpu ? esc(d.erreur_gpu) : ''),
    };
    $('#bench-resultats').innerHTML = TESTS_BENCH.map(
      ([cle, nom], i) => `<div class="carte" style="animation-delay:${i * 60}ms"><div class="discret">${nom}</div><div class="points">${nf(dernier[cle])}${ecart(dernier[cle], avant?.[cle])}</div><div class="detail">${details[cle]}</div></div>`
    ).join('');
  }
  $('#bench-historique tbody').innerHTML = benchHistorique.length
    ? [...benchHistorique]
        .reverse()
        .map(
          (b) => `<tr><td>${new Date(b.date * 1000).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${b.optimisations_actives}</td><td><strong>${nf(b.total)}</strong></td>${TESTS_BENCH.map(([c]) => `<td>${nf(b[c])}</td>`).join('')}</tr>`
        )
        .join('')
    : '<tr><td colspan="8" class="discret">Aucun test pour l\'instant.</td></tr>';
}

async function chargerBenchmarks() {
  benchHistorique = await appel('benchmarks').catch(() => []);
  afficherBenchmark();
}

async function lancerBenchmark() {
  if (benchEnCours) return;
  if (etat.jeu) return toast('Ferme ton jeu avant de lancer le benchmark.');
  benchEnCours = true;
  const bouton = $('#btn-benchmark');
  bouton.classList.add('chargement');
  bouton.textContent = 'Benchmark en cours…';
  $('#bench-en-cours').hidden = false;
  const barre = $('#bench-barre');
  // Progression estimée pour les tests faits par l'app (sans retour pendant le calcul)
  let minuteur;
  const etape = (n, nom, dureeEstimee) => {
    $('#bench-etape-nom').textContent = nom;
    $('#bench-etape-numero').textContent = `Test ${n} sur 4`;
    clearInterval(minuteur);
    barre.style.width = '0%';
    if (dureeEstimee) {
      const debut = performance.now();
      minuteur = setInterval(() => (barre.style.width = `${Math.min(97, ((performance.now() - debut) / dureeEstimee) * 100)}%`), 100);
    }
  };
  // La pièce testée s'illumine, puis la 3D se fige : elle ne doit rien prendre au PC pendant la mesure
  const montrer = async (piece) => {
    if (!pc3d.vue) return;
    pc3d.vue.figer(false);
    pc3d.vue.choisir(piece);
    await new Promise((f) => setTimeout(f, 700));
    pc3d.vue?.figer(true);
  };
  const details = {};
  try {
    await montrer('cpu');
    etape(1, 'Processeur…', 10500);
    details.cpu = await invoke('benchmark_cpu', { duree: 5 });
    await montrer('ram');
    etape(2, 'Mémoire…', 5000);
    details.ram = await invoke('benchmark_ram');
    await montrer('disques');
    etape(3, 'Disque…', 8000);
    try {
      details.disque = await invoke('benchmark_disque');
    } catch (e) {
      details.erreur_disque = `Test du disque impossible : ${e}`;
    }
    await montrer('gpu');
    etape(4, 'Carte graphique…', 0);
    const canvas = $('#bench-gpu');
    canvas.hidden = false;
    try {
      const g = await testerGpu(canvas, 10000, (f) => (barre.style.width = `${f * 100}%`));
      details.gpu = { nom: g.gpu, images_s: g.images_s, points: g.points };
    } catch (e) {
      details.erreur_gpu = `Test de la carte graphique impossible : ${e.message || e}`;
    }
    canvas.hidden = true;
    const t = await invoke('tweaks_liste').catch(() => tweaks);
    const r = {
      date: 0,
      optimisations_actives: t.filter((x) => x.actif).length,
      cpu_un: details.cpu.points_un,
      cpu_tous: details.cpu.points_tous,
      ram: details.ram.points,
      disque: details.disque?.points || 0,
      gpu: details.gpu?.points || 0,
    };
    const valeurs = TESTS_BENCH.map(([c]) => r[c]).filter((v) => v > 0);
    r.total = Math.round(valeurs.reduce((a, b) => a + b, 0) / valeurs.length);
    r.details = details;
    benchHistorique = await appel('benchmark_enregistrer', { resultat: r });
    afficherBenchmark();
    toast(`Benchmark terminé : ${nf(r.total)} points.`);
  } catch (e) {
    toast(`Benchmark interrompu : ${e}`, 7000);
  } finally {
    clearInterval(minuteur);
    pc3d.vue?.figer(false);
    pc3d.vue?.choisir(null);
    $('#bench-en-cours').hidden = true;
    bouton.classList.remove('chargement');
    bouton.textContent = 'Relancer le benchmark';
    benchEnCours = false;
  }
}

$('#btn-benchmark').addEventListener('click', lancerBenchmark);
$('#btn-bench-copier').addEventListener('click', async () => {
  const b = benchHistorique.at(-1);
  if (!b) return;
  const texte = `FPS Cagoule : ${b.total} points (CPU 1 cœur ${b.cpu_un} · CPU multi ${b.cpu_tous} · mémoire ${b.ram} · disque ${b.disque} · GPU ${b.gpu}${b.details?.gpu?.nom ? ` · ${b.details.gpu.nom}` : ''})`;
  try {
    await navigator.clipboard.writeText(texte);
    toast('Résultat copié : colle-le à tes potes.');
  } catch {
    toast(texte, 10000);
  }
});

/* ---------- Mémoire par programme ---------- */

const NOMS_CONNUS = {
  'discord.exe': 'Discord', 'chrome.exe': 'Google Chrome', 'msedge.exe': 'Microsoft Edge', 'firefox.exe': 'Firefox',
  'opera.exe': 'Opera', 'brave.exe': 'Brave', 'medal.exe': 'Medal', 'steam.exe': 'Steam', 'steamwebhelper.exe': 'Steam (pages web)',
  'spotify.exe': 'Spotify', 'rainbowsix.exe': 'Rainbow Six Siege', 'rainbowsix_vulkan.exe': 'Rainbow Six Siege',
  'ubisoftconnect.exe': 'Ubisoft Connect', 'upc.exe': 'Ubisoft Connect', 'epicgameslauncher.exe': 'Epic Games',
  'memory compression': 'Compression mémoire de Windows', 'explorer.exe': 'Explorateur Windows', 'msmpeng.exe': 'Antivirus Defender',
  'nvcontainer.exe': 'NVIDIA', 'obs64.exe': 'OBS', 'teams.exe': 'Teams', 'ms-teams.exe': 'Teams',
};

async function chargerMemoire() {
  const m = await appel('memoire_programmes').catch(() => null);
  if (!m) return;
  const occupe = Math.round((1 - m.libre_mo / m.totale_mo) * 100);
  const barre = $('#ram-barre');
  barre.style.width = `${occupe}%`;
  barre.style.background = occupe >= 90 ? 'var(--rouge)' : occupe >= 80 ? 'var(--orange)' : 'var(--accent)';
  $('#ram-texte').textContent = `${nf((m.totale_mo - m.libre_mo) / 1024, 1)} Go utilisés sur ${nf(m.totale_mo / 1024, 1)} Go (${occupe} %)`;
  const max = m.programmes[0]?.mo || 1;
  $('#ram-liste').innerHTML = m.programmes
    .map((p) => {
      const nom = NOMS_CONNUS[p.nom.toLowerCase()] || p.nom.replace(/\.exe$/i, '');
      return `<li><span>${esc(nom)}${p.processus > 1 ? ` <span class="discret">(${p.processus})</span>` : ''}</span>
        <span class="mini-barre"><div style="width:${(p.mo / max) * 100}%"></div></span>
        <span class="mo">${p.mo >= 1024 ? `${nf(p.mo / 1024, 1)} Go` : `${nf(p.mo)} Mo`}</span>
        ${p.protege ? '<span class="discret petit-texte">Windows</span>' : `<button class="petit discret-btn" data-fermer="${esc(p.nom)}" title="Fermer ${esc(nom)}">Fermer</button>`}</li>`;
    })
    .join('');
}

$('#btn-memoire').addEventListener('click', chargerMemoire);
$('#ram-liste').addEventListener('click', async (e) => {
  const nom = e.target.closest('button')?.dataset.fermer;
  if (!nom) return;
  const lisible = NOMS_CONNUS[nom.toLowerCase()] || nom;
  if (!(await confirmer(`Fermer ${lisible}`, `<p>Toutes les fenêtres de ${esc(lisible)} vont être fermées. Enregistre ce qui doit l'être avant.</p>`, 'Fermer'))) return;
  try {
    const n = await appel('fermer_programme', { nom }, e.target);
    toast(`${lisible} fermé (${n} processus).`);
  } catch {}
  setTimeout(chargerMemoire, 800);
});

/* ---------- Processeur ---------- */

const LIENS_CPU = {
  amd: 'https://www.amd.com/fr/products/software/ryzen-master.html',
  intel: 'https://www.intel.com/content/www/us/en/download/17881/intel-extreme-tuning-utility-intel-xtu.html',
};

async function chargerProcesseur() {
  const p = await appel('processeur').catch(() => null);
  if (!p) return;
  const nom = p.nom || 'Processeur';
  $('#cpu-nom').textContent = nom;
  const amd = /ryzen/i.test(nom);
  const x3d = /x3d/i.test(nom);
  const serie9000x3d = /9\d{3}x3d/i.test(nom);
  const intelK = /intel/i.test(nom) && /\d{4,5}K/i.test(nom);
  const intel1314 = /intel/i.test(nom) && /i[579]-1[34]\d{3}/i.test(nom);
  let badge = '';
  let html = '';
  let boutons = '';
  if (amd) {
    badge = x3d && !serie9000x3d ? 'Undervolt seulement' : 'Overclockable';
    html = `<p><strong>Curve Optimizer</strong> dans Ryzen Master (réglage auto « Per Core ») ou dans le BIOS : PBO → Curve Optimizer → All Cores → Negative → 15. Si ça plante, baisse à 10.</p>`;
    boutons = p.ryzen_master ? '<button class="principal" data-cpu="ryzen">Ouvrir AMD Ryzen Master</button>' : '<button class="principal" data-cpu-lien="amd">Télécharger AMD Ryzen Master</button>';
  } else if (intelK) {
    badge = 'Overclockable';
    html = `<p>Un léger <strong>undervolt</strong> avec Intel XTU : moins de chaleur, fréquences plus stables.${intel1314 ? ' Mets d\'abord ton BIOS à jour (correctif Intel 13e/14e génération).' : ''}</p>`;
    boutons = '<button class="principal" data-cpu-lien="intel">Télécharger Intel XTU</button>';
  } else {
    badge = 'Non overclockable';
    html = `<p>Les optimisations de FPS Cagoule suffisent pour ce processeur.</p>`;
  }
  $('#cpu-badge').textContent = badge;
  $('#cpu-conseils').innerHTML = html;
  $('#cpu-boutons').innerHTML = boutons + '<button data-cpu="benchmark">Ouvrir le benchmark</button>';
}

$('#cpu-boutons').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.cpu === 'ryzen') appel('ouvrir_ryzen_master', {}, b).catch(() => {});
  else if (b.dataset.cpu === 'benchmark') allerA('benchmark');
  else if (b.dataset.cpuLien) appel('ouvrir_lien', { lien: LIENS_CPU[b.dataset.cpuLien] });
});

/* ---------- Overclocking ---------- */

let oc = null;
let ocOccupe = false;

async function chargerOc() {
  $('#oc-amd').hidden = true;
  if (carte?.fabricant === 'amd') {
    $('#oc-contenu').hidden = true;
    $('#oc-indisponible').hidden = true;
    return chargerAmd();
  }
  try {
    oc = await invoke('oc_etat');
  } catch (e) {
    $('#oc-contenu').hidden = true;
    $('#oc-indisponible').hidden = false;
    const intel = carte?.fabricant === 'intel';
    $('#oc-indisponible-texte').textContent = intel
      ? `Ta carte graphique est une ${carte.nom}. Intel ne permet pas de la régler depuis une autre appli : utilise Intel Graphics Software (ou Arc Control) pour la limite de puissance et les performances.`
      : `${e}. L'overclocking est proposé pour les cartes NVIDIA et AMD.`;
    $('#btn-oc-logiciel').hidden = !intel;
    $('#btn-oc-logiciel').textContent = 'Ouvrir le logiciel Intel';
    return;
  }
  $('#oc-indisponible').hidden = true;
  $('#oc-contenu').hidden = false;
  $('#oc-plantage').hidden = !oc.coupe_apres_plantage;
  $('#oc-gpu').textContent = oc.gpu;
  const [cmin, cmax, mmin, mmax] = oc.bornes;
  const regler = (id, plage, min, max, valeur) => {
    const i = $(id);
    i.disabled = !plage?.modifiable;
    i.min = Math.max(min, plage?.min ?? 0);
    i.max = Math.min(max, plage?.max ?? 0);
    i.value = valeur;
  };
  const e = oc.enregistre;
  regler('#oc-coeur', oc.coeur, cmin, cmax, e?.coeur_mhz ?? oc.coeur?.actuel ?? 0);
  regler('#oc-memoire', oc.memoire, mmin, mmax, e?.memoire_mhz ?? oc.memoire?.actuel ?? 0);
  $('#oc-puissance-ligne').hidden = !oc.puissance;
  if (oc.puissance) {
    const p = $('#oc-puissance');
    p.min = Math.round(oc.puissance.min);
    p.max = Math.round(oc.puissance.max);
    p.value = Math.round(e?.puissance_pct ?? oc.puissance.actuel);
  }
  $('#oc-demarrage').checked = !!e?.au_demarrage;
  $('#oc-protection').checked = reglages?.oc_protection !== false;
  majCurseursOc();
  majTempOc();
  const actif = (oc.coeur?.actuel || 0) !== 0 || (oc.memoire?.actuel || 0) !== 0;
  $('#oc-resume').textContent = actif ? `Actif : GPU ${signe(oc.coeur?.actuel)} MHz, mémoire ${signe(oc.memoire?.actuel)} MHz` : 'Fréquences d\'origine';
  $('#oc-resume').className = `badge ${actif ? 'accent' : ''}`;
}

const signe = (v) => (v > 0 ? `+${v}` : `${v ?? 0}`);

function majCurseursOc() {
  $('#oc-coeur-v').textContent = `${signe(Number($('#oc-coeur').value))} MHz`;
  $('#oc-memoire-v').textContent = `${signe(Number($('#oc-memoire').value))} MHz`;
  $('#oc-puissance-v').textContent = `${$('#oc-puissance').value} %`;
}
['#oc-coeur', '#oc-memoire', '#oc-puissance'].forEach((id) => $(id).addEventListener('input', majCurseursOc));

const valeursOc = () => ({
  coeur: Number($('#oc-coeur').value),
  memoire: Number($('#oc-memoire').value),
  puissance: oc?.puissance ? Number($('#oc-puissance').value) : null,
});

function journal(texte, classe = '') {
  const li = document.createElement('li');
  li.textContent = texte;
  li.className = classe;
  $('#oc-journal').append(li);
  li.scrollIntoView({ block: 'nearest' });
}

/** Scène de test : un nouveau canvas à chaque fois (après un plantage du pilote, l'ancien est perdu) */
function nouvelleScene() {
  const ancien = $('#oc-canvas');
  const canvas = ancien.cloneNode();
  ancien.replaceWith(canvas);
  canvas.hidden = false;
  return preparerStabilite(canvas);
}

async function avecOccupation(bouton, f) {
  if (ocOccupe) return;
  ocOccupe = true;
  bouton.classList.add('chargement');
  $('#oc-barre-zone').hidden = false;
  try {
    await f();
  } catch (e) {
    toast(`Overclocking : ${e}`, 8000);
  } finally {
    ocOccupe = false;
    bouton.classList.remove('chargement');
    $('#oc-barre-zone').hidden = true;
    $('#oc-canvas').hidden = true;
    chargerOc();
  }
}

const barreOc = (f) => ($('#oc-barre').style.width = `${f * 100}%`);

/** Référence aux fréquences d'origine, puis test des fréquences voulues */
async function testerReglage(coeur, memoire, puissance, duree) {
  await invoke('oc_essayer', { coeur: 0, memoire: 0, puissance: null });
  let scene = nouvelleScene();
  const ref = references(scene);
  await invoke('oc_essayer', { coeur, memoire, puissance });
  return testerStabilite(scene, ref, duree, barreOc);
}

$('#btn-oc-tester').addEventListener('click', (e) =>
  avecOccupation(e.target, async () => {
    const v = valeursOc();
    const r = await testerReglage(v.coeur, v.memoire, v.puissance, 30000);
    if (r.ok) toast(`Stable pendant 30 s (${Math.round(r.images_s)} images/s). Clique sur « Appliquer » pour le garder.`, 8000);
    else {
      await invoke('oc_essayer', { coeur: 0, memoire: 0, puissance: null });
      toast(`Pas stable : ${r.raison}. Fréquences d'origine remises : baisse les curseurs.`, 9000);
    }
  })
);

$('#btn-oc-appliquer').addEventListener('click', (e) =>
  avecOccupation(e.target, async () => {
    const v = valeursOc();
    await appel('oc_enregistrer', { reglage: { coeur_mhz: v.coeur, memoire_mhz: v.memoire, puissance_pct: v.puissance, au_demarrage: $('#oc-demarrage').checked } });
    toast('Overclocking appliqué. Si un jeu plante, baisse les curseurs ou remets par défaut.', 7000);
  })
);

$('#btn-oc-defaut').addEventListener('click', (e) =>
  avecOccupation(e.target, async () => {
    await appel('oc_defaut');
    toast("Fréquences et puissance d'origine remises.");
  })
);

/** Après un plantage en jeu : -25 MHz GPU et -100 MHz mémoire sur le réglage gardé */
$('#btn-oc-baisser').addEventListener('click', (e) =>
  avecOccupation(e.target, async () => {
    const r = oc?.enregistre;
    const coeur = r ? r.coeur_mhz : Number($('#oc-coeur').value);
    const memoire = r ? r.memoire_mhz : Number($('#oc-memoire').value);
    if (coeur <= 0 && memoire <= 0) {
      toast("Aucun overclocking à baisser : la carte est déjà aux fréquences d'origine.");
      return;
    }
    const reglage = {
      coeur_mhz: coeur > 0 ? Math.max(0, coeur - 25) : coeur,
      memoire_mhz: memoire > 0 ? Math.max(0, memoire - 100) : memoire,
      puissance_pct: r ? r.puissance_pct : valeursOc().puissance,
      au_demarrage: $('#oc-demarrage').checked,
    };
    await appel('oc_enregistrer', { reglage });
    toast(`Baissé : GPU ${signe(reglage.coeur_mhz)} MHz, mémoire ${signe(reglage.memoire_mhz)} MHz. Relance ton jeu ; si ça plante encore, rebaisse.`, 9000);
  })
);

$('#oc-demarrage').addEventListener('change', async (e) => {
  if (!oc?.enregistre) return;
  await appel('oc_enregistrer', { reglage: { ...oc.enregistre, au_demarrage: e.target.checked } }).catch(() => {});
});

$('#oc-protection').addEventListener('change', (e) => {
  reglages.oc_protection = e.target.checked;
  sauverReglages();
});

async function majTempOc() {
  const t = await invoke('temperature_gpu').catch(() => null);
  for (const b of [$('#oc-temp'), $('#amd-temp')]) {
    b.hidden = !t;
    if (!t) continue;
    b.textContent = `${t} °C`;
    b.className = `badge ${t >= 85 ? 'rouge' : t >= 75 ? 'orange' : ''}`;
  }
  return t;
}
setInterval(() => {
  if (!document.hidden && $('#page-oc').classList.contains('actif') && (oc || amd)) majTempOc();
}, 2000);

/* Cartes AMD : préréglages officiels d'Adrenalin */
let amd = null;
const PREREGLAGES_AMD = [
  ['Économie', 'Consomme et chauffe le moins possible, au prix de quelques FPS.'],
  ['Silencieux', 'Ventilateurs plus calmes, fréquences un peu plus basses.'],
  ['Équilibré', 'Le réglage d\'usine.'],
  ['Turbo', 'Limite de puissance un peu relevée : quelques FPS en plus, un peu plus de bruit.'],
  ['Rage', 'L\'overclocking officiel d\'AMD : limite de puissance au maximum autorisé. Le plus de FPS.'],
];

async function chargerAmd() {
  try {
    amd = await invoke('amd_etat');
  } catch (e) {
    $('#oc-indisponible').hidden = false;
    $('#oc-indisponible-texte').textContent = `${e}. Les préréglages se trouvent aussi dans AMD Adrenalin → Performances → Réglage.`;
    $('#btn-oc-logiciel').hidden = false;
    $('#btn-oc-logiciel').textContent = 'Ouvrir AMD Adrenalin';
    return;
  }
  $('#oc-amd').hidden = false;
  $('#amd-nom').textContent = amd.nom;
  $('#amd-resume').textContent = amd.actuel != null ? `Préréglage : ${PREREGLAGES_AMD[amd.actuel][0]}` : 'Réglage personnalisé';
  $('#amd-resume').className = `badge ${amd.actuel >= 3 ? 'accent' : ''}`;
  $('#btn-amd-adrenalin').hidden = !amd.logiciel;
  $('#amd-prereglages').innerHTML = amd.prereglages.length
    ? amd.prereglages
        .map((i) => `<button class="choix-carte ${amd.actuel === i ? 'actif' : ''}" data-prereglage="${i}"><strong>${PREREGLAGES_AMD[i][0]}</strong><span>${PREREGLAGES_AMD[i][1]}</span></button>`)
        .join('')
    : '<p class="discret">Ta carte ne propose pas de préréglages : règle-la dans AMD Adrenalin → Performances → Réglage.</p>';
  majTempOc();
}

$('#amd-prereglages').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-prereglage]');
  if (!b) return;
  try {
    await appel('amd_prereglage', { index: Number(b.dataset.prereglage) }, b);
    toast(`Préréglage ${PREREGLAGES_AMD[b.dataset.prereglage][0]} appliqué.`);
  } catch {}
  chargerAmd();
});
$('#btn-amd-usine').addEventListener('click', async (e) => {
  try {
    await appel('amd_usine', {}, e.target);
    toast("Réglages d'usine de la carte remis.");
  } catch {}
  chargerAmd();
});
$('#btn-amd-adrenalin').addEventListener('click', () => appel('ouvrir_logiciel_gpu', { fabricant: 'amd' }).catch(() => {}));
$('#btn-oc-logiciel').addEventListener('click', () => appel('ouvrir_logiciel_gpu', { fabricant: carte?.fabricant || '' }).catch(() => {}));

/** Mode automatique : monte par paliers tant que les images restent justes, puis garde une marge */
$('#btn-oc-auto').addEventListener('click', async (e) => {
  const ok = await confirmer(
    'Overclocking automatique',
    "<p>Environ 4 minutes. Ferme tes jeux et ne touche à rien : l'écran peut clignoter si le pilote graphique plante (il redémarre tout seul en quelques secondes).</p>",
    'Lancer'
  );
  if (!ok) return;
  $('#oc-journal').innerHTML = '';
  avecOccupation(e.target, async () => {
    const [, cmax, , mmax] = oc.bornes;
    const maxCoeur = Math.min(cmax, oc.coeur?.max ?? 0);
    const maxMem = Math.min(mmax, oc.memoire?.max ?? 0);
    const puissance = oc.puissance ? Math.round(oc.puissance.max) : null;
    await invoke('oc_essayer', { coeur: 0, memoire: 0, puissance: null });
    let scene = nouvelleScene();
    const ref = references(scene);
    const base = await testerStabilite(scene, ref, 6000, barreOc);
    journal(`Référence : ${Math.round(base.images_s)} images/s aux fréquences d'origine`);
    const essai = async (c, m, duree) => {
      await invoke('oc_essayer', { coeur: c, memoire: m, puissance });
      if (scene.perdu()) scene = nouvelleScene();
      return testerStabilite(scene, ref, duree, barreOc);
    };

    // 1. Fréquence du GPU
    let coeur = 0;
    if (oc.coeur?.modifiable) {
      for (let c = 50; c <= maxCoeur; c += 25) {
        const r = await essai(c, 0, 12000);
        if (!r.ok) {
          journal(`GPU +${c} MHz : ${r.raison}`, 'ko');
          break;
        }
        const t = await majTempOc();
        journal(`GPU +${c} MHz : stable (${Math.round(r.images_s)} images/s${t ? `, ${t} °C` : ''})`, 'ok');
        coeur = c;
        if (t >= 87) {
          journal(`Carte à ${t} °C : je m'arrête là pour ne pas la faire chauffer plus`, 'ko');
          break;
        }
      }
      // Les jeux poussent la carte autrement que ce test (pics de boost, tension) : grosse marge
      if (coeur > 0) {
        coeur = Math.max(0, Math.min(coeur - 50, Math.floor((coeur * 0.75) / 5) * 5));
        journal(`Marge de sécurité pour les jeux : GPU +${coeur} MHz`);
      }
    }

    // 2. Mémoire : les erreurs y sont corrigées en ralentissant, on s'arrête quand les performances baissent
    let memoire = 0;
    if (oc.memoire?.modifiable) {
      let meilleur = 0;
      for (let m = 200; m <= maxMem; m += 200) {
        const r = await essai(coeur, m, 10000);
        if (!r.ok || r.images_s < meilleur * 0.99) {
          journal(`Mémoire +${m} MHz : ${r.ok ? 'plus lent (erreurs corrigées par la carte)' : r.raison}`, 'ko');
          break;
        }
        journal(`Mémoire +${m} MHz : stable (${Math.round(r.images_s)} images/s)`, 'ok');
        meilleur = Math.max(meilleur, r.images_s);
        memoire = m;
      }
      if (memoire > 0) {
        memoire = Math.max(0, Math.min(memoire - 300, Math.floor((memoire * 0.75) / 25) * 25));
        journal(`Marge de sécurité pour les jeux : mémoire +${memoire} MHz`);
      }
    }

    // 3. Vérification finale plus longue, avec la marge de sécurité
    let final = await essai(coeur, memoire, 20000);
    if (!final.ok) {
      journal(`Vérification finale ratée (${final.raison}) : je baisse encore`, 'ko');
      coeur = Math.max(0, coeur - 50);
      memoire = Math.max(0, memoire - 200);
      final = await essai(coeur, memoire, 20000);
    }
    if (!final.ok || (coeur === 0 && memoire === 0)) {
      await invoke('oc_defaut');
      journal('Aucun overclocking stable trouvé : fréquences d\'origine remises', 'ko');
      return;
    }
    const gain = ((final.images_s / base.images_s - 1) * 100).toFixed(1).replace('.', ',');
    journal(`Résultat : GPU +${coeur} MHz, mémoire +${memoire} MHz, ${gain} % d'images en plus sur ce test`, 'ok');
    await appel('oc_enregistrer', { reglage: { coeur_mhz: coeur, memoire_mhz: memoire, puissance_pct: puissance, au_demarrage: $('#oc-demarrage').checked } });
    journal('Si un jeu plante ou affiche des artefacts, clique sur « Baisser d\'un cran ».');
    toast(`Overclocking trouvé et appliqué : GPU +${coeur} MHz, mémoire +${memoire} MHz. Si un jeu plante, clique sur « Baisser d'un cran ».`, 10000);
  });
});

/* ---------- Statistiques ---------- */

const moyenne = (l, f) => l.reduce((s, x) => s + f(x), 0) / l.length;
const duree = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}` : `${Math.max(1, Math.round(s / 60))} min`);

let sessionsFps = [];

const dateCourte = (t) => new Date(t * 1000).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'short' });
const minutes = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)} h ${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}` : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`);

/** Pas « rond » pour l'axe des FPS */
function pasAxe(max) {
  for (const p of [10, 20, 25, 50, 100, 200, 250, 500]) if (max / p <= 5) return p;
  return 1000;
}

/** Ce qui a limité les FPS de la partie, avec quoi faire */
const LIMITES = {
  gpu: ['Ta carte graphique', 'Elle travaille à fond : c\'est le cas idéal. Pour plus de FPS, baisse la résolution ou les réglages graphiques.'],
  cpu: ['Ton processeur', 'Ta carte graphique attend après lui. Baisser les graphismes ne changera presque rien : ferme les programmes en fond, ou monte les graphismes sans perdre de FPS.'],
  chaleur: ['La chaleur', 'Ta carte graphique ralentit pour refroidir. Nettoie la poussière ou monte la vitesse de ses ventilateurs.'],
  plafond: ['Une limite de FPS', 'Ton PC peut faire plus : regarde la limite du jeu, la synchronisation verticale ou le pilote.'],
};
function ligneLimite(l) {
  if (!l || !LIMITES[l.genre]) return '';
  const [nom, conseil] = LIMITES[l.genre];
  const jauge = (titre, v, aide) => (v == null ? '' : `<div class="li-jauge" title="${aide}"><span>${titre}</span><div class="barre"><div style="width:${Math.min(100, v)}%"></div></div><b>${v} %</b></div>`);
  return `<div class="limite">
    <div><small>Ce qui limite tes FPS</small><strong>${nom}${l.plafond ? ` (${l.plafond})` : ''}</strong><p>${conseil}</p>${l.vram >= 97 ? '<p class="alerte">La mémoire vidéo était pleine : baisse la qualité des textures pour éviter les saccades.</p>' : ''}</div>
    <div class="li-jauges">${jauge('Carte graphique', l.gpu, 'Charge moyenne pendant la partie')}${jauge('Processeur', l.cpu, 'Moyenne de tous les cœurs : un jeu n\'en utilise souvent que quelques-uns, elle peut donc rester basse même quand il est à la limite')}${jauge('Mémoire vidéo', l.vram, 'Maximum atteint pendant la partie')}</div>
  </div>`;
}

/** Courbe d'une partie : FPS moyen par tranche de temps, moyenne de la partie et creux le plus bas */
function afficherCourbe(s) {
  const carte = $('#courbe-partie');
  if (!s?.courbe?.length) return (carte.hidden = true);
  carte.hidden = false;
  // Dessinée à la largeur réelle : les textes gardent leur taille
  const L = Math.min(1700, Math.max(480, carte.clientWidth - 42 || 800)), H = 250, g = 40, d = 84, h = 14, b = 28;
  const max = Math.max(...s.courbe, s.moyenne);
  const pas = pasAxe(max);
  const haut = Math.ceil((max * 1.08) / pas) * pas;
  const n = s.courbe.length;
  const x = (i) => g + (n === 1 ? 0 : (i / (n - 1)) * (L - g - d));
  const y = (v) => h + (1 - v / haut) * (H - h - b);
  const points = s.courbe.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const lignes = [];
  for (let v = 0; v <= haut; v += pas) lignes.push(`<line class="grille" x1="${g}" x2="${L - d}" y1="${y(v)}" y2="${y(v)}"/><text class="axe" x="${g - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`);
  // Repères de temps : 5 au plus, en minutes
  const total = n * s.pas_s;
  const pasT = [60, 120, 300, 600, 900, 1800, 3600].find((p) => total / p <= 6) || 7200;
  for (let t = 0; t <= total; t += pasT) {
    const i = Math.min(n - 1, Math.round(t / s.pas_s));
    lignes.push(`<text class="axe" x="${x(i)}" y="${H - 8}" text-anchor="${t === 0 ? 'start' : 'middle'}">${t === 0 ? '0' : `${Math.round(t / 60)} min`}</text>`);
  }
  const iMin = s.courbe.indexOf(Math.min(...s.courbe));
  const yMoy = y(s.moyenne);
  carte.innerHTML = `
    <div class="courbe-entete">
      <div><h2>${esc(s.jeu)}</h2><span class="discret">${dateCourte(s.debut)} · ${duree(s.duree_s)}</span></div>
      <div class="courbe-chiffres">
        <span><strong>${Math.round(s.moyenne)}</strong> FPS moyen</span>
        <span><strong>${Math.round(s.low1)}</strong> 1 % low</span>
        ${s.temp_gpu ? `<span><strong class="${s.temp_gpu >= 85 ? 'perte' : ''}">${s.temp_gpu} °C</strong> GPU max</span>` : ''}
        ${s.boost ? '<span class="badge accent">Boosté</span>' : '<span class="badge">Sans boost</span>'}
      </div>
    </div>
    <div class="courbe-zone">
      <svg viewBox="0 0 ${L} ${H}" class="courbe" role="img" aria-label="FPS pendant la partie de ${esc(s.jeu)} : ${Math.round(s.moyenne)} en moyenne, creux à ${s.courbe[iMin]}">
        ${lignes.join('')}
        <path class="aire" d="M${x(0)},${y(0)} L${points.join(' L')} L${x(n - 1)},${y(0)} Z"/>
        <line class="moyenne" x1="${g}" x2="${L - d}" y1="${yMoy}" y2="${yMoy}"/>
        <text class="etiquette" x="${L - d + 10}" y="${yMoy + 4}">moy. ${Math.round(s.moyenne)}</text>
        <polyline class="trace" points="${points.join(' ')}"/>
        <circle class="creux" cx="${x(iMin)}" cy="${y(s.courbe[iMin])}" r="4.5"/>
        <text class="etiquette" x="${Math.min(Math.max(x(iMin), g + 40), L - d - 40)}" y="${Math.min(y(s.courbe[iMin]) + 18, H - b - 4)}" text-anchor="middle">creux ${s.courbe[iMin]}</text>
        <g class="survol" hidden><line class="viseur" y1="${h}" y2="${H - b}"/><circle class="point" r="5"/></g>
        <rect class="capteur" x="${g}" y="0" width="${L - g - d}" height="${H}" tabindex="0" aria-label="Parcourir la courbe avec les flèches"/>
      </svg>
      <div class="infobulle-courbe" hidden><strong></strong><span></span></div>
    </div>${ligneLimite(s.limite)}`;
  const svg = carte.querySelector('svg');
  const survol = svg.querySelector('.survol');
  const bulle = carte.querySelector('.infobulle-courbe');
  let courant = n - 1;
  const montrer = (i) => {
    courant = Math.max(0, Math.min(n - 1, i));
    survol.hidden = false;
    survol.querySelector('.viseur').setAttribute('x1', x(courant));
    survol.querySelector('.viseur').setAttribute('x2', x(courant));
    survol.querySelector('.point').setAttribute('cx', x(courant));
    survol.querySelector('.point').setAttribute('cy', y(s.courbe[courant]));
    bulle.hidden = false;
    bulle.querySelector('strong').textContent = `${s.courbe[courant]} FPS`;
    bulle.querySelector('span').textContent = `à ${minutes(courant * s.pas_s)}`;
    const r = svg.getBoundingClientRect();
    const px = (x(courant) / L) * r.width;
    bulle.style.left = `${Math.min(Math.max(px, 50), r.width - 50)}px`;
    bulle.style.top = `${(y(s.courbe[courant]) / H) * r.height}px`;
  };
  const cacher = () => {
    survol.hidden = true;
    bulle.hidden = true;
  };
  const capteur = svg.querySelector('.capteur');
  capteur.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const xs = ((e.clientX - r.left) / r.width) * L;
    montrer(Math.round(((xs - g) / (L - g - d)) * (n - 1)));
  });
  capteur.addEventListener('pointerleave', cacher);
  capteur.addEventListener('blur', cacher);
  capteur.addEventListener('focus', () => montrer(courant));
  capteur.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      montrer(courant + (e.key === 'ArrowRight' ? 1 : -1) * Math.max(1, Math.round(n / 60)));
    }
  });
  document.querySelectorAll('#sessions tr[data-s]').forEach((tr) => tr.classList.toggle('choisie', sessionsFps[tr.dataset.s] === s));
}

async function chargerSessions() {
  const sessions = (await appel('sessions')).reverse();
  sessionsFps = sessions;
  $('#sessions tbody').innerHTML = sessions.length
    ? sessions
        .map(
          (s, i) => `<tr data-s="${i}" class="${s.courbe?.length ? 'cliquable' : ''}"><td>${new Date(s.debut * 1000).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${esc(s.jeu)}</td><td>${duree(s.duree_s)}</td><td>${s.boost ? '<span class="badge accent">Oui</span>' : '<span class="badge">Non</span>'}</td><td>${Math.round(s.moyenne)}</td><td>${Math.round(s.low1)}</td><td>${Math.round(s.low01)}</td><td>${s.temp_gpu ? `<span class="${s.temp_gpu >= 85 ? 'perte' : ''}">${s.temp_gpu} °C</span>` : '–'}</td></tr>`
        )
        .join('')
    : '<tr><td colspan="8" class="discret">Aucune partie mesurée pour l\'instant.</td></tr>';
  afficherCourbe(sessions.find((s) => s.courbe?.length));

  // Comparaison avec / sans boost, par jeu (parties de plus de 2 minutes)
  const parJeu = {};
  for (const s of sessions.filter((s) => s.duree_s >= 120)) (parJeu[s.jeu] ??= []).push(s);
  $('#comparaisons').innerHTML = Object.entries(parJeu)
    .map(([jeu, l]) => {
      const avec = l.filter((s) => s.boost);
      const sans = l.filter((s) => !s.boost);
      const bloc = (titre, liste) =>
        liste.length
          ? `<div><div class="discret">${titre} (${liste.length})</div><div class="chiffres"><div class="chiffre">${Math.round(moyenne(liste, (s) => s.moyenne))}<small>FPS moyen</small></div><div class="chiffre">${Math.round(moyenne(liste, (s) => s.low1))}<small>1 % low</small></div></div></div>`
          : `<div><div class="discret">${titre}</div><p class="discret">Pas encore de partie.</p></div>`;
      let ecart = '';
      if (avec.length && sans.length) {
        const g = (moyenne(avec, (s) => s.moyenne) / moyenne(sans, (s) => s.moyenne) - 1) * 100;
        ecart = `<p class="${g >= 0 ? 'gain' : 'perte'}">${g >= 0 ? '+' : ''}${g.toFixed(1)} % de FPS moyen avec le boost</p>`;
      }
      return `<div class="carte compar"><h2>${esc(jeu)}</h2>${ecart}<div class="grille-2">${bloc('Avec boost', avec)}${bloc('Sans boost', sans)}</div></div>`;
    })
    .join('');
}

$('#sessions').addEventListener('click', (e) => {
  const s = sessionsFps[e.target.closest('tr[data-s]')?.dataset.s];
  if (s?.courbe?.length) {
    afficherCourbe(s);
    $('#courbe-partie').scrollIntoView({ behavior: calme() ? 'auto' : 'smooth', block: 'nearest' });
  }
});

/* ---------- Clips ---------- */

let clipsEtat = null;
let clipsListe = [];
let clipsInstallation = false;

/** Miniatures : chemins de fichiers, lus comme des images (bien plus léger que de les envoyer en texte) */
const avecImages = (liste) =>
  liste.map((c) => (c.miniature && !c.miniature.startsWith('data:') ? { ...c, miniature: window.__TAURI__.core.convertFileSrc(c.miniature) } : c));

async function chargerClips() {
  // Galerie déjà connue : affichée tout de suite, puis relue (le dossier peut être sur le serveur)
  if (clipsListe.length) afficherClips();
  [clipsEtat, clipsListe] = await Promise.all([invoke('clips_etat').catch(() => null), invoke('clips_liste').then(avecImages).catch(() => [])]);
  // Images des jeux pour les dossiers de la galerie
  if (!vignettes.size) vignettes = new Map((await invoke('jeux_cartes').catch(() => [])).map((c) => [c.nom, c]));
  afficherClips();
}

// Clips restés sur le PC (serveur injoignable au moment du clip) : bouton pour les envoyer
async function afficherClipsLocaux() {
  const [n, octets] = await invoke('clips_locaux').catch(() => [0, 0]);
  $('#clips-locaux').hidden = !n;
  if (n) $('#clips-locaux-texte').textContent = `${n} clip${n > 1 ? 's' : ''} resté${n > 1 ? 's' : ''} sur ce PC (${taillePetite(octets)})`;
}

$('#btn-clips-envoyer').addEventListener('click', async (e) => {
  e.target.classList.add('chargement');
  e.target.disabled = true;
  try {
    const n = await invoke('clips_envoyer_locaux');
    toast(n ? `${n} clip${n > 1 ? 's' : ''} envoyé${n > 1 ? 's' : ''} sur le serveur` : 'Aucun clip envoyé');
  } catch (err) {
    toast(String(err), 7000);
  } finally {
    e.target.classList.remove('chargement');
    e.target.disabled = false;
    chargerClips();
  }
});

const taillePetite = (o) => (o >= Go ? `${(o / Go).toFixed(1).replace('.', ',')} Go` : `${Math.max(1, Math.round(o / 1024 ** 2))} Mo`);

function afficherClips() {
  $('#btn-bestof').hidden = !clipsEtat?.installe || !clipsListe.some((c) => c.jeu !== 'Best of' && c.marqueurs?.some((m) => m.genre === 'kill'));
  if (!reglages) return;
  afficherClipsLocaux();
  const touche = reglages.clips_touche?.nom || 'F8';
  $('#clips-actif').checked = reglages.clips;
  $('#clips-touche').textContent = touche;
  document.querySelectorAll('#clips-duree button').forEach((b) => b.classList.toggle('actif', Number(b.dataset.duree) === reglages.clips_duree_s));
  const texte = $('#clips-etat-texte');
  texte.classList.toggle('enregistre', !!(reglages.clips && clipsEtat?.enregistrement));
  texte.textContent = !reglages.clips
    ? 'Coupé'
    : clipsInstallation
      ? 'Installation…'
      : clipsEtat?.enregistrement
        ? `Enregistrement en cours${clipsEtat.encodeur ? ` (${clipsEtat.encodeur})` : ''} · ${touche} pour garder le moment${clipsEtat.alerte_replays ? ` · ⚠ Clips auto : ${clipsEtat.alerte_replays}` : ''}`
        : clipsEtat?.probleme
          ? `Enregistrement impossible : ${clipsEtat.probleme}`
          : `Prêt : appuie sur ${touche} en jeu`;
  document.querySelectorAll('.clips-grise').forEach((o) => o.classList.toggle('inactif', !reglages.clips));
  document.querySelectorAll('#clips-qualite button').forEach((b) => b.classList.toggle('actif', b.dataset.qualite === (reglages.clips_qualite || 'haute')));
  // Poids d'une minute de clip : débit (Mbit/s) × 60 s ÷ 8, plus le son
  const debit = { standard: 12, haute: 20, ultra: 40 }[reglages.clips_qualite] || 20;
  $('#clips-poids').textContent = `≈ ${Math.round((debit * 60) / 8 + 1)} Mo par minute`;
  document.querySelectorAll('#clips-kills button').forEach((b) => b.classList.toggle('actif', (reglages.clips_auto_kills || []).includes(Number(b.dataset.kills))));
  const sons = (reglages.clips_sons || ['pc']).filter((s) => s !== 'discord');
  document.querySelectorAll('#clips-sons button').forEach((b) => b.classList.toggle('actif', sons.includes(b.dataset.son)));
  $('#clips-sons-aide').textContent = sons.length > 1 ? 'Jeu et micro sur deux pistes : volumes réglables dans l\'éditeur' : sons.length ? 'Discord est compris dans le son du jeu' : 'Clips sans son';
  const webhook = discordRegle();
  document.querySelectorAll('#discord-kills button').forEach((b) => b.classList.toggle('actif', webhook && (reglages.discord_auto_kills || []).includes(Number(b.dataset.kills))));
  $('#discord-auto').classList.toggle('sans-webhook', !webhook);
  $('#discord-auto').title = webhook ? '' : 'Règle d\'abord le partage avec un webhook Discord';
  afficherPartage();
  if (clipsEtat) {
    $('#clips-dossier-chemin').textContent = clipsEtat.dossier;
    $('#clips-dossier-chemin').title = clipsEtat.dossier;
    $('#clips-dossier-chemin').classList.toggle('injoignable', !clipsEtat.accessible);
    $('#btn-clips-defaut').hidden = !clipsEtat.personnalise;
    if (!clipsEtat.accessible) $('#clips-dossier-chemin').title = 'Injoignable pour l\'instant : les clips iront dans Vidéos\\FPS Cagoule';
  }
  const grille = $('#clips-grille');
  grille.innerHTML = '';
  if (!clipsListe.length) {
    $('#clips-outils').hidden = true;
    grille.innerHTML = `<div class="clips-vide"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10.5l5-3v9l-5-3z"/></svg><span>${reglages.clips ? `En jeu, appuie sur <kbd>${esc(touche)}</kbd> pour garder les ${dureeTexte(reglages.clips_duree_s)} d'avant.` : 'Active l\'enregistrement pour garder tes meilleurs moments.'}</span>${reglages.clips ? '' : '<button class="principal" data-vers-reglages="clips">Activer les clips</button>'}</div>`;
    return;
  }
  $('#clips-outils').hidden = false;
  const recherche = vueClips.recherche.trim().toLowerCase();
  const filtres = (c) => {
    const d = detailsClip(c);
    return (
      (!vueClips.favoris || c.favori) &&
      (!vueClips.filtre || genreClip(c) === vueClips.filtre) &&
      (!vueClips.carte || d.carte === vueClips.carte) &&
      (!vueClips.operateur || d.operateur === vueClips.operateur) &&
      (!recherche || `${c.nom} ${c.jeu}`.toLowerCase().includes(recherche))
    );
  };
  document.querySelectorAll('#clips-filtres button').forEach((b) => b.classList.toggle('actif', b.dataset.filtre === vueClips.filtre));
  $('#clips-favoris').classList.toggle('actif', vueClips.favoris);
  $('#clips-favoris').setAttribute('aria-pressed', String(vueClips.favoris));
  remplirMenus(clipsListe.filter((c) => !vueClips.jeu || c.jeu === vueClips.jeu));
  // Accueil de la galerie : un dossier par jeu (sauf pendant une recherche ou un filtre)
  if (!vueClips.jeu && !recherche && !vueClips.filtre && !vueClips.carte && !vueClips.operateur && !vueClips.favoris) {
    $('#clips-fil').innerHTML = `<strong>Tous les jeux</strong><span class="discret">${clipsListe.length} clip${clipsListe.length > 1 ? 's' : ''}</span>`;
    const jeux = [...new Set(clipsListe.map((c) => c.jeu))];
    jeux.forEach((jeu, i) => grille.append(dossierJeu(jeu, clipsListe.filter((c) => c.jeu === jeu), i)));
    return;
  }
  const visibles = clipsListe.filter((c) => (!vueClips.jeu || c.jeu === vueClips.jeu) && filtres(c));
  $('#clips-fil').innerHTML = `<button class="petit discret-btn" data-retour>← Tous les jeux</button><strong>${esc(vueClips.jeu || (vueClips.favoris ? 'Favoris' : 'Résultats'))}</strong><span class="discret">${visibles.length} clip${visibles.length > 1 ? 's' : ''}</span>`;
  if (!visibles.length) {
    grille.innerHTML = `<div class="clips-vide"><span>${vueClips.favoris && !clipsListe.some((c) => c.favori) ? 'Pas encore de favori : clique sur le cœur d\'un clip.' : 'Aucun clip ne correspond.'}</span></div>`;
    return;
  }
  visibles.forEach((c, i) => grille.append(tuileClip(c, i)));
}

/** Type de multi-kill d'après le nom du clip (« 3K · Ace · … ») */
const genreClip = (c) => c.nom.match(/^(2K|3K|4K|ACE)\b/)?.[1] || '';

/** Dossier d'un jeu : image du jeu (ou de son dernier clip) et nombre de clips */
function dossierJeu(jeu, clips, i) {
  const tuile = document.createElement('button');
  tuile.className = 'dossier-jeu';
  tuile.style.animationDelay = `${Math.min(i, 12) * 50}ms`;
  const v = vignettes.get(jeu);
  const image = v?.image && v.genre !== 'icone' ? v.image : clips.find((c) => c.miniature)?.miniature;
  const fond = document.createElement('span');
  fond.className = 'dossier-image';
  if (image) fond.style.backgroundImage = `url("${image}")`;
  const multi = ['ACE', '4K', '3K', '2K'].map((g) => [g, clips.filter((c) => genreClip(c) === g).length]).filter(([, n]) => n);
  const aimes = clips.filter((c) => c.favori).length;
  if (aimes) multi.unshift(['♥', aimes]);
  const pied = document.createElement('span');
  pied.className = 'dossier-pied';
  pied.innerHTML = `<strong></strong><small>${clips.length} clip${clips.length > 1 ? 's' : ''}${multi.length ? ' · ' + multi.map(([g, n]) => `${n} ${g}`).join(' · ') : ''}</small>`;
  pied.querySelector('strong').textContent = jeu;
  tuile.append(fond, pied);
  tuile.addEventListener('click', () => {
    vueClips.jeu = jeu;
    afficherClips();
  });
  return tuile;
}

const COEUR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.7 1.1 4.8 2.8 1.1-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/></svg>';

function tuileClip(c, i) {
  const tuile = document.createElement('div');
  tuile.className = 'clip';
  tuile.style.animationDelay = `${Math.min(i, 12) * 40}ms`;
  const visuel = document.createElement('button');
  visuel.className = 'clip-visuel';
  visuel.title = 'Regarder et monter';
  if (c.miniature) visuel.style.backgroundImage = `url("${c.miniature}")`;
  const compte = (g) => c.marqueurs.filter((m) => m.genre === g).length;
  const resume = [['kill', compte('kill')], ['ko', compte('ko')], ['mort', compte('mort')]].filter(([, n]) => n);
  visuel.innerHTML = `<span class="clip-lecture">${JOUER}</span>${
    resume.length
      ? `<span class="clip-reperes">${resume.map(([g, n]) => `<span class="pastille-repere ${g}" title="${n} ${NOMS_REPERES[g]}${n > 1 && g !== 'ko' ? 's' : ''}">${n}</span>`).join('')}</span>`
      : ''
  }`;
  visuel.addEventListener('click', () => ouvrirEditeur(c));
  const coeur = document.createElement('button');
  const majCoeur = () => {
    coeur.className = `clip-coeur${c.favori ? ' actif' : ''}`;
    coeur.title = c.favori ? 'Retirer des favoris' : 'Ajouter aux favoris';
    coeur.setAttribute('aria-pressed', String(c.favori));
  };
  coeur.innerHTML = COEUR;
  coeur.setAttribute('aria-label', `Favori : ${c.nom}`);
  majCoeur();
  coeur.addEventListener('click', async () => {
    c.favori = !c.favori;
    majCoeur();
    if (c.favori) coeur.classList.add('bat');
    try {
      await invoke('clips_favori', { chemin: c.chemin, favori: c.favori });
    } catch (err) {
      c.favori = !c.favori;
      majCoeur();
      toast(String(err), 6000);
    }
    if (vueClips.favoris && !c.favori) afficherClips();
  });
  tuile.append(coeur);
  const pied = document.createElement('div');
  pied.className = 'clip-pied';
  const textes = document.createElement('div');
  const nom = document.createElement('strong');
  nom.textContent = c.nom;
  nom.title = c.nom;
  const infos = document.createElement('small');
  const d = new Date(c.date * 1000);
  // Dans le dossier d'un jeu, son nom est déjà en haut : pas besoin de le répéter sur chaque clip
  infos.textContent = `${vueClips.jeu ? '' : `${c.jeu} · `}${d.toLocaleDateString('fr-CH', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' })} · ${taillePetite(c.octets)}`;
  textes.append(nom, infos);
  const suppr = document.createElement('button');
  suppr.className = 'petit discret-btn clip-suppr';
  suppr.title = 'Supprimer';
  suppr.setAttribute('aria-label', `Supprimer ${c.nom}`);
  suppr.textContent = '✕';
  suppr.addEventListener('click', async () => {
    if (!(await confirmer('Supprimer ce clip', `<p>${esc(c.nom)}</p>`, 'Supprimer'))) return;
    await appel('clips_supprimer', { chemin: c.chemin }).catch(() => {});
    chargerClips();
  });
  const partager = document.createElement('button');
  partager.className = `petit discret-btn clip-partager${c.lien ? ' actif' : ''}`;
  partager.title = c.lien ? 'Partagé : copier le lien' : 'Partager (copie un lien)';
  partager.setAttribute('aria-label', partager.title);
  partager.innerHTML = ICONE_LIEN;
  partager.addEventListener('click', async () => {
    await partagerClip(c, partager);
    partager.classList.toggle('actif', !!c.lien);
  });
  pied.append(textes, partager, suppr);
  tuile.append(visuel, pied);
  return tuile;
}

/* ---------- Partage des clips par un lien (dossier publié par ton site, ex. clips.lucas-chvnn.ch) ---------- */
const ICONE_LIEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>';
const partageRegle = () => !!(reglages?.partage_dossier && reglages?.partage_url);

async function copierLien(lien) {
  try {
    await navigator.clipboard.writeText(lien);
    toast(`Lien copié : ${lien}`, 5000);
  } catch {
    toast(lien, 9000);
  }
}

async function partagerClip(c, bouton) {
  if (!partageRegle()) {
    editerPartage(true);
    $('#partage-dossier').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return toast('Règle d\'abord où partager tes clips.');
  }
  if (c.lien) return copierLien(c.lien);
  dernierPourcent = -1;
  toast('Préparation du clip…', 20000);
  try {
    const r = await appel('clips_partager', { chemin: c.chemin, titre: c.nom }, bouton);
    c.lien = r.lien;
    try { await navigator.clipboard.writeText(r.lien); } catch {}
    if (!r.discord) toast(`Lien copié : ${r.lien}`, 5000);
    else if ('Ok' in r.discord) toast('Posté sur Discord, lien copié.', 5000);
    else toast(`Lien copié, mais Discord a refusé : ${r.discord.Err}`, 8000);
  } catch {}
}

// Avancement de la préparation du clip (conversion pour le web puis copie sur le serveur)
let dernierPourcent = -1;
listen('partage_progression', (e) => {
  const p = Math.round(e.payload.fraction * 100);
  if (p === dernierPourcent) return;
  dernierPourcent = p;
  toast(p === 50 ? 'Copie du clip sur le serveur…' : p < 92 ? `Préparation du clip… ${p} %` : 'Envoi sur le serveur…', 20000);
});

function afficherPartage() {
  $('#partage-resume').textContent = partageRegle() ? `${reglages.partage_url}${reglages.partage_discord ? ' · posté sur Discord' : ''}` : 'Pas encore réglé';
}
function editerPartage(ouvrir) {
  $('#partage-edition').hidden = !ouvrir;
  $('.clips-partage').hidden = ouvrir;
  if (ouvrir) {
    $('#partage-dossier').value = reglages.partage_dossier || '';
    $('#partage-url').value = reglages.partage_url || '';
    $('#partage-discord').value = reglages.partage_discord || '';
    $('#partage-dossier').focus();
  }
}
$('#btn-partage-regler').addEventListener('click', () => editerPartage(true));
$('#btn-partage-annuler').addEventListener('click', () => editerPartage(false));
$('#btn-partage-valider').addEventListener('click', async (e) => {
  const dossier = $('#partage-dossier').value.trim().replace(/^"|"$/g, '') || null;
  const url = $('#partage-url').value.trim().replace(/\/+$/, '') || null;
  const discord = $('#partage-discord').value.trim() || null;
  try {
    const r = await appel('partage_regler', { dossier, url, discord }, e.currentTarget);
    reglages.partage_dossier = r[0];
    reglages.partage_url = r[1];
    reglages.partage_discord = r[2];
    editerPartage(false);
    afficherPartage();
    toast(partageRegle() ? 'Partage prêt : clique sur 🔗 sur un clip.' : 'Partage coupé.');
    chargerClips();
  } catch {}
});

const vueClips = { jeu: null, filtre: '', recherche: '', carte: '', operateur: '', favoris: false };

/** Cartes de R6 (le reste d'un nom de clip auto est l'opérateur) */
const CARTES_R6 = new Set(['Bank', 'Bartlett', 'Border', 'Calypso Casino', 'Chalet', 'Clubhouse', 'Coastline', 'Consulate', 'Emerald Plains', 'Favela', 'Fortress', 'Hereford', 'House', 'Kafe', 'Kanal', 'Lair', 'Nighthaven Labs', 'Oregon', 'Outback', 'Presidential Plane', 'Skyscraper', 'Stadium', 'Stadium Bravo', 'Theme Park', 'Tower', 'Villa', 'Yacht', 'Litoral']);

/** Carte et opérateur d'après le nom d'un clip auto (« 3K · Rauora · Outback · Pseudo », opérateur ou carte parfois absents) */
function detailsClip(c) {
  const t = c.nom.split(' · ').map((x) => x.trim());
  if (t.length < 3 || !/^(2K|3K|4K|ACE)$/.test(t[0])) return { carte: '', operateur: '' };
  const milieu = t.slice(1, -1);
  const carte = milieu.find((x) => CARTES_R6.has(x)) || (milieu.length === 2 ? milieu[1] : '');
  const operateur = milieu.find((x) => x !== carte) || '';
  return { carte, operateur };
}

/** Menus Carte / Opérateur : remplis avec ce qu'il y a dans les clips (du jeu ouvert), les plus fréquents d'abord */
function remplirMenus(clips) {
  for (const [cle, id, tous] of [['carte', '#clips-carte', 'Toutes les cartes'], ['operateur', '#clips-operateur', 'Tous les opérateurs']]) {
    const comptes = new Map();
    for (const c of clips) {
      const v = detailsClip(c)[cle];
      if (v) comptes.set(v, (comptes.get(v) || 0) + 1);
    }
    if (vueClips[cle] && !comptes.has(vueClips[cle])) comptes.set(vueClips[cle], 0);
    const menu = $(id);
    menu.innerHTML = `<option value="">${tous}</option>` + [...comptes].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v, n]) => `<option value="${esc(v)}">${esc(v)} (${n})</option>`).join('');
    menu.value = vueClips[cle];
    menu.hidden = comptes.size === 0;
    menu.classList.toggle('actif', !!vueClips[cle]);
  }
}
for (const [cle, id] of [['carte', '#clips-carte'], ['operateur', '#clips-operateur']]) {
  $(id).addEventListener('change', (e) => {
    vueClips[cle] = e.target.value;
    afficherClips();
  });
}

$('#clips-recherche').addEventListener('input', (e) => {
  vueClips.recherche = e.target.value;
  afficherClips();
});
$('#clips-favoris').addEventListener('click', () => {
  vueClips.favoris = !vueClips.favoris;
  afficherClips();
});
$('#clips-filtres').addEventListener('click', (e) => {
  const b = e.target.closest('[data-filtre]');
  if (!b) return;
  vueClips.filtre = vueClips.filtre === b.dataset.filtre ? '' : b.dataset.filtre;
  afficherClips();
});
$('#clips-fil').addEventListener('click', (e) => {
  if (!e.target.closest('[data-retour]')) return;
  Object.assign(vueClips, { jeu: null, filtre: '', recherche: '', carte: '', operateur: '', favoris: false });
  $('#clips-recherche').value = '';
  afficherClips();
});

const dureeTexte = (s) => (s >= 60 ? `${s / 60} min` : `${s} s`);

async function reglerClips(changements) {
  const voulu = { actif: reglages.clips, dureeS: reglages.clips_duree_s, touche: reglages.clips_touche, ...changements };
  try {
    await appel('clips_regler', voulu);
    Object.assign(reglages, { clips: voulu.actif, clips_duree_s: voulu.dureeS, clips_touche: voulu.touche });
    return true;
  } catch {
    return false;
  } finally {
    afficherClips();
  }
}

$('#clips-actif').addEventListener('change', async (e) => {
  const actif = e.target.checked;
  if (actif && !clipsEtat?.installe) {
    clipsInstallation = true;
    $('#clips-installation').hidden = false;
    afficherClips();
    try {
      await invoke('clips_installer');
      clipsEtat = await invoke('clips_etat');
    } catch (err) {
      toast(String(err), 8000);
      e.target.checked = false;
      return;
    } finally {
      clipsInstallation = false;
      $('#clips-installation').hidden = true;
    }
  }
  if (await reglerClips({ actif })) toast(actif ? `Clips activés : en jeu, ${reglages.clips_touche.nom} garde les ${dureeTexte(reglages.clips_duree_s)} d'avant.` : 'Clips coupés.', 5000);
});

listen('clips_installation', (e) => {
  const { recu, total } = e.payload;
  $('#clips-barre').style.width = `${Math.round((recu / total) * 100)}%`;
  $('#clips-installation-texte').textContent = `Téléchargement de l'enregistreur… ${Math.round(recu / 1024 ** 2)} / ${Math.round(total / 1024 ** 2)} Mo`;
});

$('#clips-duree').addEventListener('click', (e) => {
  const b = e.target.closest('[data-duree]');
  if (b) reglerClips({ dureeS: Number(b.dataset.duree) });
});

/** Touches utilisables seules (comme côté moteur) : F1–F24, Pause, Arrêt défil, Inser, Début, Fin, Page, pavé numérique */
const toucheSeulePermise = (vk) => (vk >= 0x70 && vk <= 0x87) || [0x13, 0x91, 0x2d, 0x24, 0x23, 0x21, 0x22].includes(vk) || (vk >= 0x60 && vk <= 0x6f);

$('#clips-touche').addEventListener('click', (e) => {
  const bouton = e.currentTarget;
  bouton.classList.add('ecoute');
  bouton.textContent = 'Appuie sur une touche…';
  const ecouter = async (ev) => {
    if (['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'].includes(ev.key)) return;
    ev.preventDefault();
    ev.stopPropagation();
    window.removeEventListener('keydown', ecouter, true);
    bouton.classList.remove('ecoute');
    if (ev.key === 'Escape') return afficherClips();
    const modificateurs = (ev.altKey ? 1 : 0) | (ev.ctrlKey ? 2 : 0) | (ev.shiftKey ? 4 : 0);
    const vk = ev.keyCode;
    if (!modificateurs && !toucheSeulePermise(vk)) {
      toast('Choisis une touche F1 à F12, ou une touche avec Ctrl, Alt ou Maj : une lettre seule bloquerait ta frappe.', 7000);
      return afficherClips();
    }
    const nomTouche = ev.code.startsWith('Numpad') ? `Pavé ${ev.code.slice(6)}` : ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;
    const nom = [ev.ctrlKey && 'Ctrl', ev.altKey && 'Alt', ev.shiftKey && 'Maj', nomTouche].filter(Boolean).join(' + ');
    if (await reglerClips({ touche: { modificateurs, vk, nom } })) toast(`Touche des clips : ${nom}`);
  };
  window.addEventListener('keydown', ecouter, true);
});

$('#clips-qualite').addEventListener('click', (e) => {
  const b = e.target.closest('[data-qualite]');
  if (!b) return;
  reglages.clips_qualite = b.dataset.qualite;
  sauverReglages();
  afficherClips();
  if (clipsEtat?.enregistrement) toast('Nouvelle qualité dès ta prochaine partie.');
});

function discordRegle() {
  return !!(partageRegle() && reglages.partage_discord);
}


$('#clips-sons').addEventListener('click', (e) => {
  const b = e.target.closest('[data-son]');
  if (!b) return;
  const liste = new Set(reglages.clips_sons || ['pc']);
  liste.has(b.dataset.son) ? liste.delete(b.dataset.son) : liste.add(b.dataset.son);
  reglages.clips_sons = ['pc', 'micro'].filter((s) => liste.has(s));
  sauverReglages();
  afficherClips();
  if (clipsEtat?.enregistrement) toast('Nouveaux sons dès ta prochaine partie.');
});

$('#discord-kills').addEventListener('click', (e) => {
  const b = e.target.closest('[data-kills]');
  if (!b) return;
  if (!discordRegle()) return toast('Règle d\'abord le partage avec un webhook Discord (Partage → Régler).');
  const n = Number(b.dataset.kills);
  const liste = new Set(reglages.discord_auto_kills || []);
  liste.has(n) ? liste.delete(n) : liste.add(n);
  reglages.discord_auto_kills = [...liste].sort();
  sauverReglages();
  afficherClips();
});

listen('clip_poste', (e) => {
  const { titre, erreur } = e.payload;
  toast(erreur ? `Discord : ${erreur}` : `« ${titre} » posté sur Discord.`, 6000);
  chargerClips();
});

$('#clips-kills').addEventListener('click', (e) => {
  const b = e.target.closest('[data-kills]');
  if (!b) return;
  const n = Number(b.dataset.kills);
  const liste = new Set(reglages.clips_auto_kills || []);
  liste.has(n) ? liste.delete(n) : liste.add(n);
  reglages.clips_auto_kills = [...liste].sort();
  sauverReglages();
  afficherClips();
});

// Dossier des clips : chemin tapé ou collé (\\serveur\partage), ou choisi avec Parcourir
function editerDossier(ouvrir) {
  $('#clips-dossier-edition').hidden = !ouvrir;
  $('#clips-connexion').hidden = true;
  $('.clips-dossier').hidden = ouvrir;
  if (ouvrir) {
    const saisie = $('#clips-dossier-saisie');
    saisie.value = clipsEtat?.dossier || '';
    saisie.focus();
    saisie.select();
  }
}
async function validerDossier(bouton, connexion = false) {
  const dossier = $('#clips-dossier-saisie').value.trim().replace(/^"|"$/g, '');
  if (!dossier) return;
  const args = { dossier, identifiant: null, motDePasse: null };
  if (connexion) {
    args.identifiant = $('#clips-identifiant').value.trim();
    args.motDePasse = $('#clips-mdp').value;
    if (!args.identifiant) return $('#clips-identifiant').focus();
  }
  bouton?.classList.add('chargement');
  try {
    const garde = await invoke('clips_dossier_regler', args);
    reglages.clips_dossier = garde;
    $('#clips-mdp').value = '';
    $('#clips-connexion').hidden = true;
    toast(`Les clips iront dans ${garde}`, 5000);
    editerDossier(false);
    chargerClips();
  } catch (e) {
    const msg = String(e);
    if (msg.startsWith('connexion:')) {
      // Le serveur veut un identifiant : on le demande une fois, Windows le retient ensuite
      $('#clips-dossier-saisie').value = msg.slice('connexion:'.length);
      ouvrirReglages('clips');
      $('#clips-connexion').hidden = false;
      $('#clips-identifiant').focus();
    } else toast(`Erreur : ${msg}`, 7000);
  } finally {
    bouton?.classList.remove('chargement');
  }
}
$('#btn-clips-changer').addEventListener('click', () => editerDossier(true));
$('#btn-clips-annuler-dossier').addEventListener('click', () => editerDossier(false));
$('#btn-clips-connexion').addEventListener('click', (e) => validerDossier(e.currentTarget, true));
['#clips-identifiant', '#clips-mdp'].forEach((id) =>
  $(id).addEventListener('keydown', (e) => e.key === 'Enter' && validerDossier($('#btn-clips-connexion'), true))
);
$('#btn-clips-valider').addEventListener('click', (e) => validerDossier(e.currentTarget));
$('#clips-dossier-saisie').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') validerDossier($('#btn-clips-valider'));
  if (e.key === 'Escape') editerDossier(false);
});
$('#btn-clips-parcourir').addEventListener('click', async (e) => {
  const choix = await appel('clips_parcourir', {}, e.currentTarget).catch(() => null);
  if (choix) $('#clips-dossier-saisie').value = choix;
});
$('#btn-clips-defaut').addEventListener('click', async (e) => {
  await appel('clips_dossier_regler', { dossier: null }, e.currentTarget).catch(() => {});
  reglages.clips_dossier = null;
  chargerClips();
});

$('#btn-clips-dossier').addEventListener('click', (e) => appel('clips_ouvrir', { chemin: null }, e.currentTarget).catch(() => {}));
$('#btn-clips-journal').addEventListener('click', (e) => appel('clips_journal', {}, e.currentTarget).catch(() => {}));

listen('clip', () => {
  toast('Clip enregistré', 3000);
  if ($('#page-clips').classList.contains('actif')) chargerClips();
});
listen('clip_erreur', (e) => toast(`Pas de clip : ${e.payload}`, 9000));
// Miniatures faites pour des vidéos ajoutées à la main : on rafraîchit la galerie
listen('clips_miniatures', () => {
  if ($('#page-clips').classList.contains('actif')) chargerClips();
});
listen('clip_secours', () => toast('Dossier des clips injoignable (serveur éteint ?) : clip gardé dans Vidéos\\FPS Cagoule.', 7000));

/* ---------- Éditeur de clips ---------- */

const ICONES_REPERES = {
  kill: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>',
  ko: '<svg viewBox="0 0 24 24"><path d="M12 4v13M6 12l6 6 6-6"/></svg>',
  mort: '<svg viewBox="0 0 24 24"><path d="M12 3a7 7 0 0 0-7 7c0 2.4 1.2 4 2.5 5v3h9v-3c1.3-1 2.5-2.6 2.5-5a7 7 0 0 0-7-7z"/><circle cx="9.5" cy="10.5" r="1.3"/><circle cx="14.5" cy="10.5" r="1.3"/></svg>',
};
const NOMS_REPERES = { kill: 'Kill', ko: 'KO', mort: 'Mort' };
const ed = { clip: null, duree: 0, passages: [], choisi: -1, historique: [], zone: null };
const video = $('#ed-video');

const horloge = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function majPartageEditeur() {
  $('#ed-partager').title = ed.clip?.lien ? 'Copier le lien du clip' : 'Copier un lien vers ce clip';
  $('#ed-partager').lastChild.textContent = ed.clip?.lien ? ' Copier le lien' : ' Partager';
  $('#ed-plus-partager').hidden = !ed.clip?.lien;
  $('#ed-discord').hidden = !(ed.clip?.lien && reglages?.partage_discord);
}
$('#ed-discord').addEventListener('click', async (e) => {
  try {
    await appel('clips_poster_discord', { chemin: ed.clip.chemin, titre: ed.clip.nom }, e.currentTarget);
    toast('Posté sur Discord.');
  } catch {}
});
$('#ed-partager').addEventListener('click', async (e) => {
  await partagerClip(ed.clip, e.currentTarget);
  majPartageEditeur();
});
$('#ed-plus-partager').addEventListener('click', async (e) => {
  try {
    await appel('clips_ne_plus_partager', { chemin: ed.clip.chemin }, e.currentTarget);
    ed.clip.lien = null;
    majPartageEditeur();
    toast('Le lien ne marche plus.');
    chargerClips();
  } catch {}
});

function ouvrirEditeur(c) {
  arreterSons();
  Object.assign(ed, { clip: c, duree: 0, passages: [], choisi: -1, historique: [], zone: null });
  $('#editeur-titre').textContent = c.nom;
  majPartageEditeur();
  $('#ed-progression').hidden = true;
  video.src = window.__TAURI__.core.convertFileSrc(c.chemin);
  $('#editeur').hidden = false;
  dessinerEditeur();
  chargerSons(c);
  chargerFicheR6(c);
}

/* ---------- Fiche R6 du clip : la manche, le kill feed et les dégâts, à côté de la vidéo ---------- */
async function chargerFicheR6(c) {
  const zone = $('#ed-fiche');
  zone.hidden = true;
  ed.fiche = null;
  fermer3dClip();
  $('#ed-haut').classList.remove('avec-fiche');
  const f = await invoke('clips_fiche_r6', { chemin: c.chemin }).catch(() => null);
  if (ed.clip !== c || !f) return;
  ed.fiche = f;
  dessinerEditeur();
  zone.innerHTML = ficheR6(f);
  zone.hidden = false;
  $('#ed-haut').classList.add('avec-fiche');
  // La manche en 3D : rangée avec le clip, ou relue si son replay est encore là
  const vue = await invoke('clips_vue_r6', { chemin: c.chemin }).catch(() => null);
  if (ed.clip !== c || !vue) return;
  // Seconde de jeu au début du clip ; pour les fiches d'avant la 3D, retrouvée avec un kill du clip
  const k = (f.kills || []).find((x) => x.t != null && vue.morts.some((m) => m.victime === x.victime));
  const debut = f.debut ?? (k ? vue.morts.find((m) => m.victime === k.victime).t - k.t : null);
  if (debut == null) return;
  ed.vue = { vue, debut };
  $('#ed-3d-bouton').hidden = false;
  if (localStorage.getItem('clip3d') === '1') ouvrir3dClip();
}

/* La manche en 3D à côté de la vidéo, au même moment */
async function ouvrir3dClip() {
  const { vue, debut } = ed.vue, c = ed.clip;
  const plan = await chargerPlan(vue.map, vue);
  if (ed.clip !== c || ed.v3) return;
  const zone = $('#ed-3d');
  zone.hidden = false;
  $('#ed-fiche').hidden = true;
  $('#ed-haut').classList.replace('avec-fiche', 'avec-3d');
  try {
    ed.v3 = creerVue3d(zone, { vue, plan, icone, debutA: debut + video.currentTime });
  } catch (e) {
    toast(String(e.message || e));
    return fermer3dClip(true);
  }
  zone.insertAdjacentHTML('beforeend', '<div class="ed-3d-outils"><button class="petit" title="Voir toute la manche en grand">Agrandir</button></div>');
  zone.querySelector('.ed-3d-outils button').addEventListener('click', () => {
    video.pause();
    ouvrirRevoir({ titre: `${vue.map || 'Rainbow Six'} · manche ${vue.manche}`, manches: [vue.manche], charger: async () => vue, debut: debut + video.currentTime, premiere: vue.manche, icone });
  });
  if (vue.moi) ed.v3.suivre(vue.moi);
  $('#ed-3d-bouton').classList.add('actif');
  $('#ed-3d-bouton').setAttribute('aria-pressed', 'true');
  const suivre = () => {
    if (!ed.v3) return;
    if (ed.v3t !== video.currentTime) ed.v3.caler(debut + (ed.v3t = video.currentTime));
    ed.v3boucle = requestAnimationFrame(suivre);
  };
  suivre();
}
function fermer3dClip(garderVue = false) {
  cancelAnimationFrame(ed.v3boucle);
  ed.v3?.detruire();
  ed.v3 = ed.v3t = null;
  $('#ed-3d').hidden = true;
  $('#ed-3d').innerHTML = '';
  $('#ed-3d-bouton').classList.remove('actif');
  $('#ed-3d-bouton').setAttribute('aria-pressed', 'false');
  $('#ed-haut').classList.remove('avec-3d');
  if (garderVue) {
    $('#ed-fiche').hidden = !ed.fiche;
    $('#ed-haut').classList.toggle('avec-fiche', !!ed.fiche);
  } else {
    ed.vue = null;
    $('#ed-3d-bouton').hidden = true;
  }
}
$('#ed-3d-bouton').addEventListener('click', () => {
  const ouvert = !!ed.v3;
  try { localStorage.setItem('clip3d', ouvert ? '0' : '1'); } catch {}
  if (ouvert) fermer3dClip(true);
  else ouvrir3dClip();
});

const tempsCourt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function ficheR6(f) {
  const joueur = (pseudo) => (f.joueurs || []).find((j) => j.pseudo === pseudo) || {};
  const camp = (pseudo) => joueur(pseudo).camp || 'ennemi';
  const op = (pseudo) => icone(joueur(pseudo).operateur || '');
  const nom = (pseudo) => `<span class="fr-nom ${camp(pseudo)}" title="${esc(pseudo)}">${pseudo === f.moi ? 'Toi' : esc(pseudo)}</span>`;
  const moi = f.moi || '';
  // En-tête : map, manche, camp, score
  const resultat = f.gagnee === true ? '<span class="fr-badge gagnee">Gagnée</span>' : f.gagnee === false ? '<span class="fr-badge perdue">Perdue</span>' : '';
  const score = f.nous != null && f.eux != null ? `<b class="fr-score">${f.nous} – ${f.eux}</b>` : '';
  const tete = `<div class="fr-tete">
    <div class="fr-moi">${op(moi)}</div>
    <div><strong>${esc(f.map || 'Rainbow Six')}</strong>
      <small class="discret">Manche ${f.manche || '?'}${f.attaque === true ? ' · Attaque' : f.attaque === false ? ' · Défense' : ''}${joueur(moi).operateur ? ` · ${esc(joueur(moi).operateur)}` : ''}</small></div>
    <div class="fr-resultat">${score}${resultat}</div></div>`;
  // Kill feed : les kills du clip en premier plan, ceux hors du clip estompés ; clic = aller au moment
  const kills = (f.kills || [])
    .map((k) => {
      const t = k.t ?? k.t_ko;
      const mien = k.tueur === moi || k.victime === moi;
      return `<button class="fr-kill${mien ? ' mien' : ''}${t == null ? ' hors' : ''}" ${t != null ? `data-t="${t}"` : 'disabled'} title="${t != null ? 'Voir ce moment' : 'Avant ou après le clip'}">
        <span class="fr-temps">${t != null ? tempsCourt(t) : '—'}</span>
        ${op(k.tueur)}${nom(k.tueur)}
        <span class="fr-arme">${k.headshot ? '<svg viewBox="0 0 24 24" aria-label="Headshot"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M14 7l5 5-5 5"/></svg>'}${k.ko ? '<small>KO</small>' : ''}</span>
        ${op(k.victime)}${nom(k.victime)}</button>`;
    })
    .join('');
  // Dégâts : ce que tu as fait à chaque ennemi (zones), et ce qu'il t'a fait
  let degats = '';
  const b = f.bilan;
  if (b && b.joueurs?.length) {
    const mesCoups = (b.coups || []).filter((c) => c.tireur === moi);
    const recus = (b.coups || []).filter((c) => c.victime === moi && c.tireur);
    const somme = (l, cle) => l.reduce((t, c) => t + (c[cle] || 0), 0);
    const ennemis = b.joueurs.filter((j) => j.lien === 1 || camp(j.pseudo) === 'ennemi');
    const lignes = ennemis
      .map((j) => {
        const faits = mesCoups.filter((c) => c.victime === j.pseudo);
        const subis = recus.filter((c) => c.tireur === j.pseudo);
        const total = somme(faits, 'degats');
        const recu = somme(subis, 'degats');
        if (!total && !recu) return '';
        const zones = [['tete', 'Tête'], ['corps', 'Corps'], ['membres', 'Bras et jambes']]
          .map(([z, n]) => [z, n, somme(faits, z)])
          .filter(([, , v]) => v);
        const tue = (f.kills || []).some((k) => k.tueur === moi && k.victime === j.pseudo);
        return `<div class="fr-degat${tue ? ' tue' : ''}">
          <div class="fr-cible">${icone(j.operateur || joueur(j.pseudo).operateur || '')}<span class="fr-nom ennemi">${esc(j.pseudo)}</span>${tue ? '<span class="fr-mort" title="Tué par toi">✕</span>' : ''}
            <span class="fr-valeurs"><b title="Dégâts que tu lui as faits">${total}</b>${recu ? `<small title="Dégâts qu'il t'a faits">−${recu}</small>` : ''}</span></div>
          ${total ? `<div class="fr-zones" title="${zones.map(([, n, v]) => `${n} : ${v}`).join(' · ')}">${zones.map(([z, , v]) => `<i class="${z}" style="flex:${v}"></i>`).join('')}</div>` : ''}
        </div>`;
      })
      .join('');
    const m = b.joueurs.find((j) => j.pseudo === moi);
    degats = `<h3>Dégâts${m ? `<small class="discret">${m.inflige} faits · ${m.recu} reçus</small>` : ''}</h3>
      ${lignes || '<p class="discret">Aucun dégât échangé avec un ennemi.</p>'}
      <div class="fr-legende"><span><i class="tete"></i>Tête</span><span><i class="corps"></i>Corps</span><span><i class="membres"></i>Bras et jambes</span></div>`;
  }
  const legende = (f.touches || []).length ? '<div class="fr-legende fr-legende-barre"><span><i class="fait"></i>Tes coups</span><span><i class="recu"></i>Coups reçus</span><small class="discret">sur la barre de temps</small></div>' : '';
  const dansLeClip = (f.gadgets || []).filter((g) => g.t != null);
  const horsClip = (f.gadgets || []).length - dansLeClip.length;
  const gadgets = (f.gadgets || []).length
    ? `<h3>Gadgets<small class="discret">${dansLeClip.length} dans le clip${horsClip ? ` · ${horsClip} avant ou après` : ''}</small></h3>
      <div class="fr-kills">${dansLeClip
        .map(
          (g) => `<button class="fr-kill${g.joueur === moi ? ' mien' : ''}" data-t="${g.t}" title="Voir ce moment">
          <span class="fr-temps">${tempsCourt(g.t)}</span>${icone(g.operateur)}${g.joueur ? nom(g.joueur) : `<span class="fr-nom">${esc(g.operateur)}</span>`}
          <span class="fr-gadget">${esc(g.nom)}</span></button>`
        )
        .join('') || '<p class="discret">Aucun gadget posé pendant le clip.</p>'}</div>`
    : '';
  return `${tete}${legende}<h3>Kill feed</h3><div class="fr-kills">${kills || '<p class="discret">Aucun kill dans cette manche.</p>'}</div>${gadgets}${degats}`;
}

$('#ed-fiche').addEventListener('click', (e) => {
  const k = e.target.closest('[data-t]');
  if (!k) return;
  video.currentTime = Math.max(0, Number(k.dataset.t) - 2);
  video.play().catch(() => {});
});

/* Sons séparés (jeu, Discord, micro) : chacun joué à part, calé sur la vidéo, avec son volume */
async function chargerSons(c) {
  let r;
  try {
    r = await invoke('clips_pistes', { chemin: c.chemin });
  } catch {
    return;
  }
  if (ed.clip !== c || !r.titres.length) return;
  const audios = r.fichiers.map((f) => {
    const a = new Audio(window.__TAURI__.core.convertFileSrc(f));
    a.preload = 'auto';
    return a;
  });
  const volumes = r.volumes.map((v) => Math.round(v * 100));
  ed.sons = { audios, volumes, initiaux: [...volumes] };
  $('#ed-sons').innerHTML =
    '<span class="ed-zone-titre">Sons</span>' +
    r.titres
      .map((t, i) => `<label class="ed-son">${esc(t || `Son ${i + 1}`)}<input type="range" min="0" max="150" step="5" value="${volumes[i]}" data-i="${i}" aria-label="Volume : ${esc(t)}"><output>${volumes[i]} %</output></label>`)
      .join('');
  $('#ed-sons').hidden = false;
  appliquerVolume();
  synchroniserSons(true);
  dessinerEditeur();
}

function arreterSons() {
  for (const a of ed.sons?.audios || []) {
    a.pause();
    a.removeAttribute('src');
    a.load();
  }
  ed.sons = null;
  $('#ed-sons').hidden = true;
  $('#ed-sons').innerHTML = '';
  appliquerVolume(); // le son revient à la vidéo
}

function sonsModifies() {
  return !!ed.sons && ed.sons.volumes.some((v, i) => v !== ed.sons.initiaux[i]);
}

function synchroniserSons(forcer) {
  if (!ed.sons) return;
  for (const a of ed.sons.audios) {
    if (forcer || Math.abs(a.currentTime - video.currentTime) > 0.15) {
      try { a.currentTime = video.currentTime; } catch {}
    }
    a.playbackRate = video.playbackRate;
    if (video.paused || video.seeking) a.pause();
    else if (a.paused) a.play().catch(() => {});
  }
}
for (const ev of ['play', 'playing', 'pause', 'seeked']) video.addEventListener(ev, () => synchroniserSons(true));
video.addEventListener('timeupdate', () => synchroniserSons(false));
video.addEventListener('ratechange', () => synchroniserSons(false));
video.addEventListener('waiting', () => ed.sons?.audios.forEach((a) => a.pause()));

$('#ed-sons').addEventListener('input', (e) => {
  const i = Number(e.target.dataset.i);
  if (!ed.sons || Number.isNaN(i)) return;
  ed.sons.volumes[i] = Number(e.target.value);
  e.target.nextElementSibling.textContent = `${e.target.value} %`;
  appliquerVolume();
  dessinerEditeur();
});

function fermerEditeur() {
  if (pleinEcran) basculerPleinEcran();
  arreterSons();
  fermer3dClip();
  video.pause();
  video.removeAttribute('src');
  video.load();
  $('#editeur').hidden = true;
}

video.addEventListener('loadedmetadata', () => {
  ed.duree = video.duration || 0;
  ed.passages = [{ a: 0, b: ed.duree, garde: true }];
  dessinerEditeur();
});

/** Durée gardée et morceaux à exporter (passages gardés voisins fusionnés) */
function morceauxGardes() {
  const m = [];
  for (const p of ed.passages) {
    if (!p.garde) continue;
    const dernier = m[m.length - 1];
    if (dernier && Math.abs(dernier[1] - p.a) < 0.01) dernier[1] = p.b;
    else m.push([p.a, p.b]);
  }
  return m;
}

function dessinerEditeur() {
  const d = ed.duree || 1;
  $('#ed-passages').innerHTML = ed.passages
    .map((p, i) => `<div class="ed-passage${p.garde ? '' : ' retire'}${i === ed.choisi ? ' choisi' : ''}" data-i="${i}" style="left:${(p.a / d) * 100}%;width:${((p.b - p.a) / d) * 100}%"></div>`)
    .join('');
  $('#ed-reperes').innerHTML = (ed.clip?.marqueurs || [])
    .filter((m) => m.t <= d + 0.5)
    .map(
      (m) =>
        `<button class="ed-repere ${m.genre}" style="left:${(m.t / d) * 100}%" data-t="${m.t}" title="${NOMS_REPERES[m.genre] || m.genre} · ${esc(m.detail)}${m.headshot ? ' · headshot' : ''} (${horloge(m.t)})">${ICONES_REPERES[m.genre] || ''}</button>`
    )
    .join('');
  // Gadgets posés ou lancés pendant le clip : portrait rond de l'opérateur, sous les repères des kills
  $('#ed-reperes').insertAdjacentHTML(
    'beforeend',
    (ed.fiche?.gadgets || [])
      .filter((g) => g.t != null && g.t <= d + 0.5)
      .map(
        (g) =>
          `<button class="ed-gadget${g.joueur === ed.fiche.moi ? ' mien' : ''}" style="left:${(g.t / d) * 100}%" data-t="${g.t}" title="${esc(g.nom)} · ${esc(g.operateur)}${g.joueur ? ` (${esc(g.joueur === ed.fiche.moi ? 'toi' : g.joueur)})` : ''} (${horloge(g.t)})">${icone(g.operateur)}</button>`
      )
      .join('')
  );
  // Coups de la manche (fiche R6) : tes coups en bleu, ceux reçus en rouge, plus hauts quand ils font mal
  const moi = ed.fiche?.moi;
  $('#ed-touches').innerHTML = (ed.fiche?.touches || [])
    .filter((c) => c.t <= d + 0.5)
    .map((c) => {
      const fait = c.tireur === moi;
      const titre = fait
        ? `Tu touches ${esc(c.victime)} : ${c.degats}${c.tete ? ' à la tête' : ''}${c.final ? ' · fatal' : ''}`
        : `${esc(c.tireur || '?')} te touche : ${c.degats}${c.final ? ' · fatal' : ''}`;
      const h = Math.round(6 + Math.min(1, c.degats / 100) * 10);
      return `<span class="ed-touche ${fait ? 'fait' : 'recu'}${c.final ? ' fatal' : ''}" style="left:${(c.t / d) * 100}%;height:${h}px" data-t="${c.t}" title="${titre} (${horloge(c.t)})"></span>`;
    })
    .join('');
  const garde = morceauxGardes().reduce((t, [a, b]) => t + b - a, 0);
  $('#ed-final').textContent = ed.duree ? `Montage : ${horloge(garde)}` : '';
  const sansCoupe = ed.passages.every((p) => p.garde);
  $('#ed-exporter').disabled = !ed.duree || garde < 0.2 || (sansCoupe && !sonsModifies());
  $('#ed-exporter').textContent = sansCoupe && sonsModifies() ? 'Enregistrer les sons' : 'Exporter';
  $('#ed-vertical').disabled = !ed.duree || garde < 1 || bo.enCours;
  $('#ed-supprimer').disabled = !ed.duree;
  $('#ed-annuler').disabled = !ed.historique.length;
  dessinerZone();
  majTete();
}

/* Passage choisi (début → fin) : à retirer, ou à garder seul */
const lireHeure = (texte) => {
  const m = String(texte).trim().replace(',', '.').match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  return m ? Number(m[1] || 0) * 60 + Number(m[2]) : null;
};
const ecrireHeure = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

function dessinerZone() {
  const z = ed.zone, d = ed.duree || 1;
  const valide = z && z.b - z.a >= 0.2;
  $('#ed-selection').hidden = !valide;
  if (valide) Object.assign($('#ed-selection').style, { left: `${(z.a / d) * 100}%`, width: `${((z.b - z.a) / d) * 100}%` });
  for (const bord of ['a', 'b']) {
    const champ = $(`#ed-${bord}`);
    if (document.activeElement !== champ) champ.value = z?.[bord] != null ? ecrireHeure(z[bord]) : '';
    champ.classList.remove('faux');
  }
  $('#ed-retirer-zone').disabled = $('#ed-garder-zone').disabled = !valide;
}

function borneZone(bord, t) {
  t = Math.min(Math.max(t, 0), ed.duree);
  const z = ed.zone || { a: bord === 'a' ? t : 0, b: bord === 'b' ? t : ed.duree };
  z[bord] = t;
  if (z.a > z.b) [z.a, z.b] = [z.b, z.a];
  ed.zone = z;
  dessinerZone();
}

/** Coupe les passages aux deux bords puis marque ceux du milieu (retirer) ou ceux d'autour (garder seul) */
function appliquerZone(garderSeul) {
  const z = ed.zone;
  if (!z || z.b - z.a < 0.2) return;
  memoriser();
  for (const t of [z.a, z.b]) {
    const i = passageA(t);
    if (i < 0) continue;
    const p = ed.passages[i];
    if (t - p.a > 0.05 && p.b - t > 0.05) ed.passages.splice(i, 1, { a: p.a, b: t, garde: p.garde }, { a: t, b: p.b, garde: p.garde });
  }
  for (const p of ed.passages) {
    const dedans = p.a >= z.a - 0.01 && p.b <= z.b + 0.01;
    if (garderSeul ? !dedans : dedans) p.garde = false;
  }
  toast(garderSeul ? `Seul le passage ${horloge(z.a)} → ${horloge(z.b)} est gardé.` : `Passage ${horloge(z.a)} → ${horloge(z.b)} retiré.`);
  ed.zone = null;
  ed.choisi = -1;
  video.currentTime = garderSeul ? z.a : Math.min(z.b, ed.duree);
  dessinerEditeur();
}

$('#ed-debut').addEventListener('click', () => borneZone('a', video.currentTime));
$('#ed-fin').addEventListener('click', () => borneZone('b', video.currentTime));
$('#ed-retirer-zone').addEventListener('click', () => appliquerZone(false));
$('#ed-garder-zone').addEventListener('click', () => appliquerZone(true));
for (const bord of ['a', 'b']) {
  const champ = $(`#ed-${bord}`);
  const valider = () => {
    if (!champ.value.trim()) return;
    const t = lireHeure(champ.value);
    if (t == null || t > ed.duree + 0.05) return champ.classList.add('faux');
    borneZone(bord, t);
    video.currentTime = Math.min(t, ed.duree);
  };
  champ.addEventListener('change', valider);
  champ.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { valider(); champ.blur(); }
    e.stopPropagation();
  });
}
// Poignées du passage : glisser pour ajuster le début ou la fin
$('#ed-selection').addEventListener('pointerdown', (e) => {
  const poignee = e.target.closest('.ed-poignee');
  if (!poignee) return;
  e.stopPropagation();
  e.preventDefault();
  const bord = poignee.dataset.bord;
  const glisser = (ev) => {
    const t = positionTimeline(ev);
    ed.zone[bord] = t;
    if (ed.zone.a > ed.zone.b) [ed.zone.a, ed.zone.b] = [ed.zone.b, ed.zone.a];
    video.currentTime = t;
    dessinerZone();
    majTete();
  };
  window.addEventListener('pointermove', glisser);
  window.addEventListener('pointerup', () => window.removeEventListener('pointermove', glisser), { once: true });
});

/* Volume du clip : retenu d'un clip à l'autre (60 % au départ, les clips sont souvent forts) */
const ICONE_SON = (n) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/>${
    n === 0 ? '<path d="M17 9l5 6M22 9l-5 6"/>' : `<path d="M16.5 9.5a3.5 3.5 0 0 1 0 5"/>${n > 50 ? '<path d="M19 7a7 7 0 0 1 0 10"/>' : ''}`
  }</svg>`;
const son = { niveau: 60, muet: false };
/** Volume général : sur la vidéo, ou sur chaque son séparé (× son propre volume) */
function appliquerVolume() {
  const coupe = son.muet || son.niveau === 0;
  if (ed.sons) {
    video.muted = true;
    ed.sons.audios.forEach((a, i) => (a.volume = coupe ? 0 : Math.min(1, (son.niveau / 100) * (ed.sons.volumes[i] / 100))));
  } else {
    video.volume = son.niveau / 100;
    video.muted = coupe;
  }
}
function regleVolume(niveau, muet = son.muet) {
  niveau = Math.min(Math.max(Math.round(niveau), 0), 100);
  son.niveau = niveau;
  son.muet = muet || niveau === 0;
  appliquerVolume();
  $('#ed-volume').value = niveau;
  $('#ed-volume').style.setProperty('--niveau', `${niveau}%`);
  $('#ed-muet').innerHTML = ICONE_SON(son.muet ? 0 : niveau);
  $('#ed-muet').title = son.muet ? 'Remettre le son (M)' : 'Couper le son (M)';
  try { localStorage.setItem('volumeClips', JSON.stringify({ niveau, muet: son.muet && niveau > 0 })); } catch {}
}
try {
  const v = JSON.parse(localStorage.getItem('volumeClips') || 'null');
  regleVolume(v?.niveau ?? 60, !!v?.muet);
} catch {
  regleVolume(60, false);
}
$('#ed-volume').addEventListener('input', (e) => regleVolume(Number(e.target.value), false));
$('#ed-muet').addEventListener('click', () => regleVolume(Number($('#ed-volume').value) || 60, !son.muet));
video.addEventListener('wheel', (e) => {
  e.preventDefault();
  regleVolume(Number($('#ed-volume').value) + (e.deltaY < 0 ? 5 : -5), false);
}, { passive: false });

/* Plein écran : la fenêtre de l'app passe en plein écran et l'éditeur la remplit */
let pleinEcran = false;
async function basculerPleinEcran() {
  pleinEcran = !pleinEcran;
  $('#editeur').classList.toggle('plein', pleinEcran);
  $('#ed-plein').title = pleinEcran ? 'Quitter le plein écran (F ou Échap)' : 'Plein écran (F)';
  try {
    await window.__TAURI__.window.getCurrentWindow().setFullscreen(pleinEcran);
  } catch {}
}
$('#ed-plein').addEventListener('click', basculerPleinEcran);
video.addEventListener('dblclick', basculerPleinEcran);

function majTete() {
  const d = ed.duree || 1;
  $('#ed-tete').style.left = `${(video.currentTime / d) * 100}%`;
  $('#ed-temps').textContent = `${horloge(video.currentTime)} / ${horloge(ed.duree)}`;
  $('#ed-lecture').innerHTML = video.paused ? JOUER : '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
}

function memoriser() {
  ed.historique.push(ed.passages.map((p) => ({ ...p })));
  if (ed.historique.length > 50) ed.historique.shift();
}

const passageA = (t) => ed.passages.findIndex((p) => t >= p.a && t < p.b);

function couper() {
  const t = video.currentTime;
  const i = passageA(t);
  if (i < 0) return;
  const p = ed.passages[i];
  if (t - p.a < 0.2 || p.b - t < 0.2) return toast('Trop près d\'une coupe existante.');
  memoriser();
  ed.passages.splice(i, 1, { a: p.a, b: t, garde: p.garde }, { a: t, b: p.b, garde: p.garde });
  ed.choisi = i + 1;
  dessinerEditeur();
}

function basculerPassage() {
  const i = ed.choisi >= 0 ? ed.choisi : passageA(video.currentTime);
  if (i < 0) return;
  memoriser();
  ed.passages[i].garde = !ed.passages[i].garde;
  dessinerEditeur();
}

function annuler() {
  const precedent = ed.historique.pop();
  if (!precedent) return;
  ed.passages = precedent;
  ed.choisi = -1;
  dessinerEditeur();
}

// Lecture : les passages retirés sont sautés
function sauterRetires() {
  const i = passageA(video.currentTime);
  if (i >= 0 && !ed.passages[i].garde) {
    const suivant = ed.passages.slice(i).find((p) => p.garde);
    if (suivant) video.currentTime = suivant.a;
    else video.pause();
  }
  majTete();
}
video.addEventListener('timeupdate', sauterRetires);
video.addEventListener('play', function boucle() {
  if (video.paused || $('#editeur').hidden) return majTete();
  sauterRetires();
  requestAnimationFrame(boucle);
});
video.addEventListener('pause', majTete);

function positionTimeline(e) {
  const r = $('#ed-timeline').getBoundingClientRect();
  return Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1) * ed.duree;
}
$('#ed-timeline').addEventListener('pointerdown', (e) => {
  const repere = e.target.closest('.ed-repere, .ed-touche, .ed-gadget');
  if (repere) {
    video.currentTime = Math.max(0, Number(repere.dataset.t) - (repere.classList.contains('ed-touche') ? 1 : 2));
    return majTete();
  }
  const passage = e.target.closest('.ed-passage');
  ed.choisi = passage ? Number(passage.dataset.i) : -1;
  video.currentTime = positionTimeline(e);
  const glisser = (ev) => {
    video.currentTime = positionTimeline(ev);
    majTete();
  };
  window.addEventListener('pointermove', glisser);
  window.addEventListener('pointerup', () => window.removeEventListener('pointermove', glisser), { once: true });
  dessinerEditeur();
});

$('#ed-lecture').addEventListener('click', () => (video.paused ? video.play() : video.pause()));
video.addEventListener('click', () => (video.paused ? video.play() : video.pause()));
$('#ed-couper').addEventListener('click', couper);
$('#ed-supprimer').addEventListener('click', basculerPassage);
$('#ed-annuler').addEventListener('click', annuler);
$('#ed-fermer').addEventListener('click', fermerEditeur);
$('#ed-externe').addEventListener('click', () => appel('clips_ouvrir', { chemin: ed.clip.chemin }).catch(() => {}));
$('#editeur').addEventListener('click', (e) => e.target === e.currentTarget && fermerEditeur());

document.addEventListener('keydown', (e) => {
  if ($('#editeur').hidden || e.target.matches('input, select, textarea')) return;
  const touches = {
    ' ': () => (video.paused ? video.play() : video.pause()),
    s: couper,
    S: couper,
    Delete: basculerPassage,
    Backspace: basculerPassage,
    ArrowLeft: () => (video.currentTime = Math.max(0, video.currentTime - (e.shiftKey ? 0.04 : 1))),
    ArrowRight: () => (video.currentTime = Math.min(ed.duree, video.currentTime + (e.shiftKey ? 0.04 : 1))),
    i: () => borneZone('a', video.currentTime),
    I: () => borneZone('a', video.currentTime),
    o: () => borneZone('b', video.currentTime),
    O: () => borneZone('b', video.currentTime),
    ArrowUp: () => regleVolume(Number($('#ed-volume').value) + 5, false),
    ArrowDown: () => regleVolume(Number($('#ed-volume').value) - 5, false),
    m: () => regleVolume(Number($('#ed-volume').value) || 60, !son.muet),
    M: () => regleVolume(Number($('#ed-volume').value) || 60, !son.muet),
    f: basculerPleinEcran,
    F: basculerPleinEcran,
    Escape: () => (pleinEcran ? basculerPleinEcran() : fermerEditeur()),
  };
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    return annuler();
  }
  const f = touches[e.key];
  if (f) {
    e.preventDefault();
    f();
    majTete();
  }
});

try { $('#ed-remplacer').checked = localStorage.getItem('montageRemplace') === '1'; } catch {}
$('#ed-remplacer').addEventListener('change', (e) => {
  try { localStorage.setItem('montageRemplace', e.target.checked ? '1' : '0'); } catch {}
});

$('#ed-exporter').addEventListener('click', async (e) => {
  const bouton = e.currentTarget;
  // Seuls les sons changent : le clip est mis à jour sur place
  const seulementSons = ed.passages.every((p) => p.garde);
  const remplacer = seulementSons || $('#ed-remplacer').checked;
  const volumes = ed.sons ? ed.sons.volumes.map((v) => v / 100) : null;
  video.pause();
  // Le lecteur lâche le fichier : Windows refuse de remplacer un clip encore ouvert
  if (remplacer) {
    video.removeAttribute('src');
    video.load();
  }
  $('#ed-progression').hidden = false;
  $('#ed-barre').style.width = '0%';
  bouton.classList.add('chargement');
  try {
    const sortie = await invoke('clips_exporter', { chemin: ed.clip.chemin, morceaux: morceauxGardes(), remplacer, volumes });
    const aCote = /\(montage( \d+)?\)\.mp4$/i.test(sortie);
    toast(!aCote ? (seulementSons ? 'Sons du clip enregistrés.' : 'Clip raccourci.') : remplacer ? 'Clip encore ouvert : le montage est à côté de l\'original.' : 'Montage exporté à côté du clip d\'origine.', 5000);
    fermerEditeur();
    chargerClips();
  } catch (err) {
    toast(String(err), 8000);
    if (remplacer) video.src = window.__TAURI__.core.convertFileSrc(ed.clip.chemin);
  } finally {
    bouton.classList.remove('chargement');
    $('#ed-progression').hidden = true;
  }
});
// Même montage en vertical, avec le moteur du best of ; le clip d'origine n'est pas touché
$('#ed-vertical').addEventListener('click', async (e) => {
  if (bo.enCours) return toast('Un best of est déjà en cours : attends qu\'il soit fini.');
  const bouton = e.currentTarget, clip = ed.clip;
  video.pause();
  bo.enCours = true;
  $('#ed-barre').style.width = '0%';
  $('#ed-progression').hidden = false;
  bouton.classList.add('chargement');
  bouton.disabled = true;
  try {
    await invoke('clips_bestof', { moments: morceauxGardes().map(([debut, fin]) => ({ chemin: clip.chemin, debut, fin, titre: '' })), vertical: true, nom: `${clip.nom} · vertical` });
    toast('Vidéo verticale prête, dans le dossier « Best of » de tes clips.', 6000);
    chargerClips();
  } catch (err) {
    toast(String(err), 8000);
  } finally {
    bo.enCours = false;
    bouton.classList.remove('chargement');
    bouton.disabled = false;
    $('#ed-progression').hidden = true;
  }
});
listen('clips_export', (e) => ($('#ed-barre').style.width = `${Math.round(e.payload.fraction * 100)}%`));

/* ---------- Best of automatique ---------- */
const bo = { jours: '7', duree: '60', format: 'paysage', moments: [], enCours: false, retires: new Set() };
function afficherBestof() {
  document.querySelectorAll('#bestof [data-choix]').forEach((g) => g.querySelectorAll('button').forEach((b) => { const oui = b.dataset.v === bo[g.dataset.choix]; b.classList.toggle('actif', oui); b.setAttribute('aria-pressed', oui); b.disabled = bo.enCours; }));
  const jours = Number(bo.jours) || 0;
  const tous = choisirMoments(clipsListe, { depuis: jours ? Date.now() / 1000 - jours * 86400 : 0, favoris: bo.jours === 'favoris', jeu: vueClips.jeu || '', dureeMax: Number(bo.duree) });
  bo.moments = tous.filter((m) => !bo.retires.has(m.chemin + m.debut));
  const s = Math.round(bo.moments.reduce((t, m) => t + m.fin - m.debut, 0)), kills = bo.moments.reduce((t, m) => t + m.kills, 0);
  $('#bo-resume').textContent = bo.moments.length ? `${bo.moments.length} action${bo.moments.length > 1 ? 's' : ''} · ${kills} kill${kills > 1 ? 's' : ''} · ${s} s, la meilleure à la fin` : 'Aucun clip avec des kills repérés sur cette période.';
  $('#bo-liste').innerHTML = bo.moments
    .map((m, i) => `<li><span class="bo-image"${m.clip.miniature ? ` style="background-image:url('${m.clip.miniature}')"` : ''}></span><span><strong>${esc(m.titre)}</strong><small>${m.kills} kill${m.kills > 1 ? 's' : ''} · ${(m.fin - m.debut).toFixed(0)} s</small></span><button class="petit discret-btn" data-retirer="${i}" title="Retirer cette action" aria-label="Retirer ${esc(m.titre)}"${bo.enCours ? ' disabled' : ''}>✕</button></li>`)
    .join('');
  $('#bo-creer').disabled = bo.enCours || !bo.moments.length;
  $('#bo-progression').hidden = !bo.enCours;
}
$('#btn-bestof').addEventListener('click', () => {
  if (!bo.enCours) bo.retires = new Set();
  $('#bestof').hidden = false;
  afficherBestof();
  $('#bo-creer').focus();
});
$('#bestof').addEventListener('click', (e) => {
  const choix = e.target.closest('[data-choix] button'), retirer = e.target.closest('[data-retirer]');
  if (choix) bo[choix.parentElement.dataset.choix] = choix.dataset.v;
  else if (retirer) { const m = bo.moments[Number(retirer.dataset.retirer)]; bo.retires.add(m.chemin + m.debut); }
  else return;
  afficherBestof();
});
$('#bo-annuler').addEventListener('click', () => {
  if (bo.enCours) invoke('clips_bestof_arreter').catch(() => {});
  else $('#bestof').hidden = true;
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#bestof').hidden && !bo.enCours) $('#bestof').hidden = true; });
$('#bo-creer').addEventListener('click', async () => {
  const moments = bo.moments.map(({ chemin, debut, fin, titre }) => ({ chemin, debut, fin, titre }));
  bo.enCours = true;
  avancerBestof(0);
  afficherBestof();
  try {
    const periode = { 7: 'semaine', 30: 'mois', favoris: 'favoris' }[bo.jours] || 'tout';
    await invoke('clips_bestof', { moments, vertical: bo.format === 'vertical', nom: `Best of ${periode} · ${new Date().toLocaleDateString('fr-CH').replace(/\//g, '.')}${bo.format === 'vertical' ? ' · vertical' : ''}` });
    $('#bestof').hidden = true;
    await chargerClips();
    const fait = clipsListe.filter((c) => c.jeu === 'Best of').sort((a, b) => b.date - a.date)[0];
    toast('Ton best of est prêt, dans le dossier « Best of » de tes clips.', 6000);
    if (fait && $('#page-clips').classList.contains('actif')) ouvrirEditeur(fait);
  } catch (err) {
    toast(String(err) === 'annulé' ? 'Best of annulé.' : String(err), 7000);
  } finally {
    bo.enCours = false;
    afficherBestof();
  }
});
function avancerBestof(f) {
  $('#bo-progression i').style.width = `${(f * 100).toFixed(1)}%`;
  $('#bo-progression span').textContent = `${Math.round(f * 100)} %`;
}
listen('clips_bestof', (e) => {
  avancerBestof(e.payload.fraction);
  $('#ed-barre').style.width = `${Math.round(e.payload.fraction * 100)}%`;
});

/* ---------- Réglages et mises à jour ---------- */

$('#demarrage-auto').addEventListener('change', async (e) => {
  try {
    await appel('demarrage_auto_set', { actif: e.target.checked });
    toast(e.target.checked ? 'FPS Cagoule se lancera avec Windows.' : 'FPS Cagoule ne se lancera plus avec Windows.');
  } catch {
    e.target.checked = !e.target.checked;
  }
});

$('#btn-maj').addEventListener('click', async (e) => {
  const texte = $('#maj-texte');
  e.target.classList.add('chargement');
  try {
    const r = await invoke('maj_verifier');
    texte.className = 'discret';
    texte.textContent = r.disponible ? `Version ${r.disponible} disponible (tu as la ${r.actuelle}).` : `Tu as la dernière version (${r.actuelle}).`;
    $('#btn-maj-installer').hidden = !r.disponible;
  } catch (err) {
    texte.className = 'alerte';
    texte.textContent = String(err);
  } finally {
    e.target.classList.remove('chargement');
  }
});

$('#btn-maj-installer').addEventListener('click', async (e) => {
  toast("Téléchargement de la mise à jour… L'app va redémarrer.", 10000);
  await appel('maj_installer', {}, e.target);
});

/* ---------- Consommation de l'app ---------- */

async function majConso() {
  if (document.hidden) return;
  try {
    const c = await invoke('conso');
    const total = c.app_mo + c.interface_mo + c.presentmon_mo;
    $('#conso').textContent = `${total.toFixed(0)} Mo · ${c.cpu.toFixed(1)} % CPU`;
    $('#conso').title = `Moteur : ${c.app_mo.toFixed(1)} Mo · Interface : ${c.interface_mo.toFixed(0)} Mo${c.presentmon_mo ? ` · Compteur FPS : ${c.presentmon_mo.toFixed(1)} Mo` : ''}${c.clips_mo ? ` · Enregistrement des clips (pas compté) : ${c.clips_mo.toFixed(0)} Mo` : ''}`;
  } catch {}
}

/* ---------- Checklist BIOS ---------- */

// Chemins habituels des menus ; ils bougent un peu selon les versions du BIOS
const GUIDES_BIOS = [
  { re: /asus/i, nom: 'ASUS', touche: 'Suppr (ou F2)', xmp: 'Ai Tweaker → Ai Overclock Tuner → XMP I (ou EXPO)', rebar: 'Advanced → PCI Subsystem Settings → Above 4G Decoding, puis Re-Size BAR Support', pbo: 'Ai Tweaker → Precision Boost Overdrive' },
  { re: /micro-star|\bmsi\b/i, nom: 'MSI', touche: 'Suppr', xmp: 'OC → A-XMP / EXPO (ou le bouton XMP en haut du mode EZ)', rebar: 'Settings → Advanced → PCI Subsystem Settings → Re-Size BAR Support', pbo: 'OC → Advanced CPU Configuration → AMD Overclocking → Precision Boost Overdrive' },
  { re: /gigabyte/i, nom: 'Gigabyte', touche: 'Suppr', xmp: 'Tweaker → Extreme Memory Profile (X.M.P.)', rebar: 'Settings → IO Ports → Above 4G Decoding et Re-Size BAR Support', pbo: 'Tweaker → Advanced CPU Settings → Precision Boost Overdrive' },
  { re: /asrock/i, nom: 'ASRock', touche: 'F2 ou Suppr', xmp: 'OC Tweaker → DRAM Configuration → Load XMP (ou EXPO) Setting', rebar: 'Advanced → Chipset Configuration → Above 4G Decoding et Re-Size BAR (C.A.M.)', pbo: 'OC Tweaker → CPU Configuration → Precision Boost Overdrive' },
];

let bios = null;

async function chargerBios() {
  if (!bios) bios = await invoke('bios_infos').catch(() => null);
  afficherBios();
}

function etatsBios(b) {
  const guide = GUIDES_BIOS.find((g) => g.re.test(b.fabricant));
  const ou = (cle) => (guide ? `Dans ton BIOS ${guide.nom} : ${guide[cle]}.` : 'Cherche ce réglage dans les menus « Overclocking », « Advanced » ou « Tweaker » de ton BIOS.');
  const items = [];

  const ram = b.ram || [];
  const r0 = ram[0];
  // Certains PC (machines virtuelles, PC de marque) ne donnent pas la vitesse de la RAM
  if (r0?.reelle) {
    const ddr4 = r0.type === 26;
    const ddr5 = r0.type === 34;
    const lente = (ddr4 && r0.reelle && r0.reelle <= 2666) || (ddr5 && r0.reelle && r0.reelle <= 4800);
    if ((r0.vitesse && r0.reelle && r0.reelle < r0.vitesse * 0.9) || lente) {
      items.push({ statut: 'a-faire', titre: 'Profil XMP / EXPO de la RAM', texte: `Ta RAM tourne à ${r0.reelle} MHz${r0.vitesse > r0.reelle ? ` alors qu'elle est prévue pour ${r0.vitesse} MHz` : ', la vitesse de base'}. Activer le profil XMP (Intel) ou EXPO (AMD) donne souvent 5 à 15 % de FPS en plus, surtout sur le 1 % low.`, chemin: ou('xmp') });
    } else {
      items.push({ statut: 'ok', titre: 'Profil XMP / EXPO de la RAM', texte: `Ta RAM tourne à ${r0.reelle} MHz : le profil semble actif.` });
    }
    if (ram.length === 1) items.push({ statut: 'a-faire', titre: 'Double canal', texte: 'Une seule barrette de RAM : la bande passante est divisée par deux. Ajoute une deuxième barrette identique (ce n\'est pas un réglage du BIOS).' });
  }

  const gpu = b.gpu || '';
  const compatible = /RTX\s*[345]0\d\d|RX\s*[6-9]\d\d\d|Arc/i.test(gpu);
  if (b.barMo >= 1000) items.push({ statut: 'ok', titre: 'Resizable BAR', texte: `Actif : le processeur voit ${(b.barMo / 1024).toFixed(0)} Go de la mémoire de ta carte graphique d'un coup.` });
  else if (b.barMo >= 200 && b.barMo <= 300 && compatible)
    items.push({ statut: 'a-faire', titre: 'Resizable BAR', texte: `Désactivé alors que ta ${gpu} le prend en charge : 0 à 10 % de FPS selon les jeux. Il faut activer « Above 4G Decoding » puis « Re-Size BAR » (et que Windows démarre en mode UEFI).`, chemin: ou('rebar') });
  else if (b.barMo >= 200 && b.barMo <= 300) items.push({ statut: 'info', titre: 'Resizable BAR', texte: `Désactivé, mais ta carte graphique (${gpu || 'inconnue'}) ne le prend sans doute pas en charge : rien à faire.` });
  else items.push({ statut: 'inconnu', titre: 'Resizable BAR', texte: 'Impossible à lire depuis Windows sur ton PC. Pour vérifier : panneau de configuration NVIDIA → Informations système → « Resizable BAR », ou AMD Adrenalin → Performances → Smart Access Memory.', chemin: compatible ? ou('rebar') : '' });

  if (b.uefi === false) items.push({ statut: 'info', titre: 'Mode de démarrage ancien (CSM / Legacy)', texte: "Windows démarre en mode BIOS ancien : le Resizable BAR a besoin du mode UEFI. Le passage demande de convertir le disque système (outil mbr2gpt de Microsoft) : ne le fais que si tu es à l'aise, ou fais-toi aider." });

  const cpu = b.cpu || '';
  if (/Ryzen/i.test(cpu)) {
    const x3d = /X3D/i.test(cpu);
    items.push({
      statut: 'info',
      titre: x3d ? 'Curve Optimizer (Ryzen X3D)' : 'PBO et Curve Optimizer (Ryzen)',
      texte: x3d
        ? "Sur un X3D, l'overclocking classique est limité, mais un Curve Optimizer négatif (-10 à -20) fait monter un peu les fréquences et baisser la température. À tester par petits pas, avec un test de stabilité."
        : "Precision Boost Overdrive + Curve Optimizer négatif (-10 à -20) : 3 à 8 % de performances en plus et souvent moins de chauffe. À tester par petits pas : si le PC plante, reviens d'un cran.",
      chemin: ou('pbo'),
    });
  }
  const intel1314 = /i[3579]-1[34]\d{3}/i.test(cpu);
  if (intel1314 && b.biosDate && b.biosDate < '2024-09-01')
    items.push({ statut: 'a-faire', titre: 'Mise à jour du BIOS (Intel 13e / 14e génération)', texte: `Ton BIOS date du ${new Date(b.biosDate).toLocaleDateString('fr-CH')}. Ces processeurs ont besoin du microcode Intel 0x12B ou plus récent (BIOS de fin 2024) : sans lui, ils peuvent s'abîmer avec le temps et devenir instables. Télécharge le dernier BIOS sur le site de ta carte mère.` });
  else if (b.biosDate) {
    const ans = (Date.now() - new Date(b.biosDate)) / (365.25 * 864e5);
    if (ans >= 2) items.push({ statut: 'info', titre: 'BIOS ancien', texte: `Ton BIOS date de ${new Date(b.biosDate).getFullYear()} (version ${b.biosVersion}). Une mise à jour améliore souvent la stabilité de la RAM et la compatibilité : à faire depuis le site de ${b.fabricant || 'ta carte mère'}, jamais pendant un orage ni sur batterie.` });
  }
  return { items, guide };
}

function afficherBios() {
  if (!bios) {
    $('#bios-liste').innerHTML = '<li class="discret">Lecture des infos du BIOS impossible.</li>';
    return;
  }
  const { items, guide } = etatsBios(bios);
  const badge = { ok: '<span class="badge accent">OK</span>', 'a-faire': '<span class="badge orange">À activer</span>', info: '<span class="badge bleu">Conseil</span>', inconnu: '<span class="badge">À vérifier</span>' };
  const marque = bios.fabricant ? `${esc(bios.fabricant)} ${esc(bios.modele)}` : 'Carte mère inconnue';
  const oem = !guide && /dell|hp|hewlett|lenovo|acer|medion|fujitsu|alienware|microsoft/i.test(`${bios.fabricant}`);
  $('#bios-liste').innerHTML =
    `<li class="bios-entete discret petit-texte">${marque} · BIOS ${esc(bios.biosVersion)}${bios.biosDate ? ` du ${new Date(bios.biosDate).toLocaleDateString('fr-CH')}` : ''}${guide ? ` · Touche pour entrer dans le BIOS : ${guide.touche}` : ''}</li>` +
    (oem ? '<li class="discret petit-texte">PC de marque : son BIOS propose rarement ces réglages. Ce qui reste possible est indiqué ci-dessous.</li>' : '') +
    items
      .map((i) => `<li class="bios-item" title="${esc(i.texte)}"><div><strong>${esc(i.titre)}</strong>${badge[i.statut]}${i.chemin ? `<p class="chemin">${esc(i.chemin)}</p>` : ''}</div></li>`)
      .join('');
}

$('#btn-bios-redemarrer').addEventListener('click', async (e) => {
  const touche = GUIDES_BIOS.find((g) => g.re.test(bios?.fabricant || ''))?.touche;
  const ok = await confirmer(
    'Redémarrer dans le BIOS',
    `<p>Ton PC va redémarrer dans 5 secondes et s'ouvrir directement sur les réglages du BIOS. Enregistre ton travail avant.</p><p class="discret">Pour revenir à Windows sans rien changer : « Exit » puis « Discard Changes and Exit ».${touche ? ` Si ça ne marche pas, redémarre et appuie sur ${touche} au démarrage.` : ''}</p>`,
    'Redémarrer'
  );
  if (!ok) return;
  try {
    await appel('redemarrer_bios', {}, e.target);
    toast('Redémarrage dans le BIOS dans 5 secondes…', 6000);
  } catch {}
});

/* ---------- Mode simple (retiré : le menu en catégories suffit) ---------- */

function appliquerMode() {
  document.body.classList.remove('simple');
}

/* ---------- Alertes de l'accueil ---------- */

function afficherAlertes() {
  const alertes = [];
  if (etat.oc_baisse_auto) {
    alertes.push(`<div class="carte banniere"><p>${esc(etat.oc_baisse_auto)}</p><div class="boutons"><button class="petit" data-alerte-oc>Voir l'overclocking</button><button class="petit discret-btn" data-alerte-fermer>OK</button></div></div>`);
    toast(etat.oc_baisse_auto, 10000);
  }
  if (etat.alerte_temp) {
    const a = etat.alerte_temp;
    alertes.push(`<div class="carte banniere alerte-chaud"><p><strong>${a.temp} °C</strong> : ta carte graphique a beaucoup chauffé pendant ${esc(a.jeu)}.</p><div class="boutons"><button class="petit" data-alerte-temp>Que faire ?</button><button class="petit discret-btn" data-alerte-fermer>OK</button></div></div>`);
  }
  $('#alertes').innerHTML = alertes.join('');
}

function conseilsTemperature() {
  confirmer(
    'Carte graphique trop chaude',
    `<ul class="conseils-chaud">
      <li><strong>Dépoussière</strong> les ventilateurs du PC et de la carte graphique.</li>
      <li><strong>Laisse respirer le boîtier</strong> : pas collé au mur ni enfermé dans un meuble.</li>
      <li><strong>Limite tes FPS</strong> juste au-dessus de la fréquence de ton écran, dans le jeu.</li>
      <li><strong>Overclocking</strong> : si tu en utilises un, baisse-le d'un cran.</li>
    </ul>`,
    'OK',
    { non: 'Fermer' }
  );
}

$('#alertes').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-alerte-oc')) allerA('oc');
  if (b.hasAttribute('data-alerte-temp')) return conseilsTemperature();
  b.closest('.banniere').remove();
});

// Carte graphique trop chaude pendant la partie qui vient de finir
listen('alerte_temp', async () => {
  etat = await invoke('etat_app');
  afficherAlertes();
  if (etat.alerte_temp) toast(`Ta carte graphique a atteint ${etat.alerte_temp.temp} °C pendant ${etat.alerte_temp.jeu}.`, 8000);
});

// OC baissé tout seul à la fin d'une partie, pendant que l'interface est ouverte
listen('oc_baisse', async () => {
  etat = await invoke('etat_app');
  afficherAlertes();
  if ($('#page-oc').classList.contains('actif')) chargerOc();
});

/* ---------- DNS ---------- */

let dns = null;

function afficherDns() {
  if (!dns) return;
  const mesures = dns.mesures.filter((m) => m.ms);
  const max = Math.max(...mesures.map((m) => m.ms), 1);
  const meilleur = mesures.reduce((a, m) => (!a || m.ms < a.ms ? m : a), null);
  const actuels = dns.cartes.map((c) => `${c.serveurs.filter((a) => a.includes('.')).join(', ') || '?'} (${esc(c.nom)})`).join(' · ');
  $('#dns-resultats').innerHTML = `
    <p class="discret petit-texte">Actuellement : ${actuels || 'aucune carte réseau connectée'}</p>
    <ul class="liste-dns">${dns.mesures
      .map((m) => {
        const utilise = dns.cartes.some((c) => c.serveurs.includes(m.adresse));
        const droite = utilise
          ? '<span class="badge accent">Utilisé</span>'
          : m.id !== 'actuel' && m.ms
            ? `<button class="petit ${m === meilleur ? 'principal' : ''}" data-dns="${m.id}">Utiliser</button>`
            : '';
        return `<li><strong>${esc(m.nom)}</strong><span class="discret">${esc(m.adresse)}</span>
          <div class="barre-dns"><div style="width:${m.ms ? Math.max(4, (m.ms / max) * 100) : 0}%" class="${m === meilleur ? 'meilleur' : ''}"></div></div>
          <span class="ms">${m.ms ? `${m.ms.toFixed(0)} ms` : 'pas de réponse'}</span>${droite}</li>`;
      })
      .join('')}</ul>
    ${dns.modifie ? '<button class="petit" data-dns-restaurer>Remettre mon DNS d\'origine</button>' : ''}`;
}

async function testerDns(bouton) {
  dns = await appel('dns_etat', {}, bouton);
  afficherDns();
}
$('#btn-dns').addEventListener('click', (e) => testerDns(e.target).catch(() => {}));

$('#dns-resultats').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  try {
    if (b.dataset.dns) {
      const m = dns.mesures.find((x) => x.id === b.dataset.dns);
      const ok = await confirmer(`DNS ${m.nom}`, `<p>Ta connexion va utiliser le DNS ${esc(m.nom)} (${esc(m.adresse)}). Internet peut se couper une seconde. Tu pourras revenir à ton DNS d'origine ici.</p>`, 'Utiliser');
      if (!ok) return;
      await appel('dns_appliquer', { id: m.id }, b);
      toast(`DNS ${m.nom} activé.`);
    } else if (b.hasAttribute('data-dns-restaurer')) {
      await appel('dns_restaurer', {}, b);
      toast("DNS d'origine remis.");
    }
    await testerDns();
  } catch {}
});

/* ---------- Partager mes réglages ---------- */

const PREFIXE_CODE = 'FPSC1-';

async function codeReglages() {
  if (!tweaks.length) tweaks = await appel('tweaks_liste');
  const donnees = {
    tweaks: tweaks.filter((t) => t.actif && t.niveau !== 'risque').map((t) => t.id),
    reglages: { boost_auto: reglages.boost_auto, boost_max: reglages.boost_max, mesure_fps: reglages.mesure_fps, fermer_applis: reglages.fermer_applis },
    profils: profils.map(({ nom, exes, boost, priorite_haute, gpu_perf, resolution }) => ({ nom, exes, boost, priorite_haute, gpu_perf, resolution })),
  };
  return PREFIXE_CODE + btoa(unescape(encodeURIComponent(JSON.stringify(donnees))));
}

function lireCode(texte) {
  const code = texte.trim().replace(/\s+/g, '');
  if (!code.startsWith(PREFIXE_CODE)) throw new Error('Ce code ne vient pas de FPS Cagoule.');
  const d = JSON.parse(decodeURIComponent(escape(atob(code.slice(PREFIXE_CODE.length)))));
  if (!Array.isArray(d.tweaks) || !Array.isArray(d.profils) || typeof d.reglages !== 'object') throw new Error('Code incomplet.');
  return d;
}

$('#btn-exporter').addEventListener('click', async (e) => {
  const code = await codeReglages();
  let copie = false;
  try {
    await navigator.clipboard.writeText(code);
    copie = true;
  } catch {}
  await confirmer(
    'Mon code de réglages',
    `<p>${copie ? 'Code copié : colle-le à ton pote (Discord, message…).' : 'Copie ce code et envoie-le à ton pote.'} Il l'ouvre dans Réglages → « Coller un code ».</p><textarea class="code" readonly rows="5">${esc(code)}</textarea>`,
    'Fermer',
    { non: 'Retour' }
  );
});

$('#btn-importer').addEventListener('click', async () => {
  const ok = await confirmer('Coller un code', '<p>Colle ici le code reçu :</p><textarea class="code" id="code-import" rows="5" placeholder="FPSC1-…"></textarea>', 'Continuer');
  if (!ok) return;
  let d;
  try {
    d = lireCode($('#code-import').value);
  } catch (err) {
    return toast(`Code illisible : ${err.message}`, 7000);
  }
  if (!tweaks.length) tweaks = await appel('tweaks_liste');
  const ids = d.tweaks.filter((id) => tweaks.some((t) => t.id === id && t.disponible && !t.actif && t.niveau !== 'risque'));
  const nouveaux = d.profils.filter((p) => !profils.some((x) => x.nom === p.nom));
  const confirme = await confirmer(
    'Appliquer ces réglages',
    `<ul><li>${ids.length} optimisation${ids.length > 1 ? 's' : ''} à activer sur ton PC</li><li>Réglages de ${d.profils.length} jeu${d.profils.length > 1 ? 'x' : ''}${nouveaux.length ? ` (dont ${nouveaux.length} nouveau${nouveaux.length > 1 ? 'x' : ''})` : ''}</li><li>Boost pendant les parties : ${d.reglages.boost_auto ? (d.reglages.boost_max ? 'maximum' : 'activé') : 'désactivé'}</li></ul><p>Tout reste annulable.</p>`,
    'Appliquer'
  );
  if (!confirme) return;
  for (const p of d.profils) {
    if (typeof p.nom !== 'string' || !Array.isArray(p.exes)) continue;
    const exes = p.exes.filter((x) => typeof x === 'string' && /^[^\\/:*?"<>|]+\.exe$/i.test(x));
    if (!exes.length) continue;
    const reglage = { exes, boost: !!p.boost, priorite_haute: !!p.priorite_haute, gpu_perf: !!p.gpu_perf, resolution: p.resolution || null };
    const existant = profils.find((x) => x.nom === p.nom);
    if (existant) Object.assign(existant, reglage);
    else profils.push({ nom: p.nom, actif: true, oc: true, ...reglage });
  }
  await sauverProfils();
  reglages.boost_auto = !!d.reglages.boost_auto;
  reglages.boost_max = !!d.reglages.boost_max;
  reglages.mesure_fps = d.reglages.mesure_fps !== false;
  for (const a of d.reglages.fermer_applis || []) {
    if (typeof a === 'string' && !reglages.fermer_applis.some((x) => x.toLowerCase() === a.toLowerCase())) reglages.fermer_applis.push(a);
  }
  await sauverReglages();
  afficherReglages();
  if (ids.length) await appliquerTweaks(ids);
  else toast('Réglages importés.');
});

/* ---------- Tout remettre comme avant ---------- */

$('#btn-tout-remettre').addEventListener('click', async (e) => {
  const ok = await confirmer(
    'Tout remettre comme avant',
    "<p>Toutes les optimisations, l'overclocking, le DNS et les réglages des jeux vont reprendre leur valeur d'origine. Le boost pendant les parties reste actif (tu peux le couper dans « Mes jeux »).</p>",
    'Tout remettre'
  );
  if (!ok) return;
  const b = e.target;
  b.classList.add('chargement');
  const erreurs = [];
  try {
    tweaks = await invoke('tweaks_liste');
    const a = tweaks.filter((t) => t.annulable).map((t) => t.id);
    if (a.length) (await invoke('tweaks_annuler', { ids: a })).filter((r) => !r.ok).forEach((r) => erreurs.push(r.erreur));
    const oc = await invoke('oc_etat').catch(() => null);
    if (oc?.enregistre || oc?.coeur?.actuel || oc?.memoire?.actuel) await invoke('oc_defaut').catch((err) => erreurs.push(String(err)));
    await invoke('dns_restaurer').catch((err) => erreurs.push(String(err)));
    for (const j of await invoke('jeux_configs').catch(() => [])) {
      if (j.sauvegarde && !j.en_cours) await invoke('jeux_config_restaurer', { id: j.id }).catch((err) => erreurs.push(`${j.nom} : ${err}`));
    }
  } finally {
    b.classList.remove('chargement');
  }
  toast(erreurs.length ? `Presque tout est remis, sauf : ${erreurs.join(' ; ')}` : 'Ton PC est revenu comme avant FPS Cagoule. Redémarre-le pour terminer.', 9000);
  chargerTweaks();
});

/* ---------- Assistant de premier lancement ---------- */

const assistant = { ancien: false, etape: 0, niveau: 'sur', jeux: true, nettoyer: true, demarrage: true, jeuxTrouves: null, fini: false };

const ETAPES_ASSISTANT = [
  {
    html: () => `<h2 id="assistant-titre">Bienvenue dans FPS Cagoule</h2>
      <p>3 étapes pour régler ton PC pour jouer.</p>
      <p class="discret">Tout reste annulable.</p>
      <button class="${codeSauvegardeLocal() ? 'principal' : 'discret-btn'} assistant-restaurer" id="assistant-restaurer">
        ${codeSauvegardeLocal() ? 'Récupérer mes réglages sauvegardés' : 'J\'ai un code de sauvegarde'}</button>`,
  },
  {
    html: () => `<h2 id="assistant-titre">Jusqu'où on va ?</h2>
      <div class="choix-cartes">
        ${choix('niveau', 'sur', 'Optimisé (conseillé)', 'Les réglages qui font gagner des FPS sans aucun inconvénient. Parfait pour la plupart des PC.')}
        ${choix('niveau', 'max', 'Maximum', 'En plus : réglages agressifs et mode Boost max pendant les parties. Le PC chauffe et consomme un peu plus.')}
      </div>
      ${etat.alimentation?.portable ? '<p class="discret petit-texte">PC portable détecté : branche le chargeur pour jouer, sur batterie Windows bride les performances.</p>' : ''}`,
  },
  {
    html: () => {
      const jeux = (assistant.jeuxTrouves || []).filter((j) => j.fichiers && j.reglages.length && !j.optimise);
      return `<h2 id="assistant-titre">Tes jeux et ton PC</h2>
        <div class="interrupteurs">
          ${jeux.length ? bascule('jeux', `Optimiser les réglages dans ${jeux.map((j) => esc(j.nom)).join(', ')}`, 'V-Sync, flou et effets lourds coupés, distance d\'affichage gardée. Ferme ces jeux avant.') : ''}
          ${bascule('nettoyer', 'Nettoyer les fichiers inutiles', 'Fichiers temporaires, caches et rapports d\'erreurs.')}
          ${bascule('demarrage', 'Lancer FPS Cagoule avec Windows', 'Indispensable pour le boost automatique. Il reste discret : quelques Mo de mémoire.')}
        </div>`;
    },
  },
  { html: () => `<h2 id="assistant-titre">On y va</h2><ul id="assistant-progression" class="etapes assistant-progression"></ul><p id="assistant-fin" class="discret"></p>` },
];

const choix = (champ, valeur, titre, texte) =>
  `<button class="choix-carte ${assistant[champ] === valeur ? 'actif' : ''}" data-champ="${champ}" data-valeur="${valeur}"><strong>${titre}</strong><span>${texte}</span></button>`;
const bascule = (champ, titre, texte) =>
  `<label class="bascule"><input type="checkbox" data-champ="${champ}" ${assistant[champ] ? 'checked' : ''}><span></span><div>${titre}<div class="discret petit-texte">${texte}</div></div></label>`;

function afficherAssistant() {
  const n = ETAPES_ASSISTANT.length;
  $('#assistant-etape').innerHTML = ETAPES_ASSISTANT[assistant.etape].html();
  $('.assistant-points').innerHTML = ETAPES_ASSISTANT.map((_, i) => `<span class="${i <= assistant.etape ? 'actif' : ''}"></span>`).join('');
  const derniere = assistant.etape === n - 1;
  $('#assistant-passer').hidden = derniere;
  $('#assistant-retour').hidden = assistant.etape === 0 || derniere;
  $('#assistant-suivant').textContent = assistant.etape === n - 2 ? 'Optimiser mon PC' : derniere ? 'Terminer' : assistant.etape === 0 ? 'Commencer' : 'Suivant';
  $('#assistant-suivant').disabled = derniere && !assistant.fini;
}

function ouvrirAssistant() {
  Object.assign(assistant, { etape: 0, fini: false });
  invoke('jeux_configs')
    .then((j) => {
      assistant.jeuxTrouves = j;
      assistant.jeux = j.some((x) => x.fichiers && x.reglages.length && !x.optimise);
      if (assistant.etape === 2) afficherAssistant();
    })
    .catch(() => {});
  $('#assistant').hidden = false;
  afficherAssistant();
}
$('#btn-assistant').addEventListener('click', ouvrirAssistant);

// Compte Ubisoft des rangs : les identifiants partent dans le Gestionnaire d'identification de Windows, jamais ici
function afficherUbisoft() {
  const pseudo = reglages.ubisoft_pseudo;
  $('#ubisoft-connecte').hidden = !pseudo;
  $('#ubisoft-formulaire').hidden = !!pseudo;
  $('#ubisoft-etat').textContent = pseudo
    ? `Ton compte ${pseudo} sert aux stats à la place du serveur FPS Cagoule.`
    : 'Les rangs viennent du serveur FPS Cagoule : rien à faire. Facultatif : ton propre compte Ubisoft (sans double authentification).';
}

$('#btn-ubisoft-connecter').addEventListener('click', async (e) => {
  const email = $('#ubisoft-email').value.trim(), motDePasse = $('#ubisoft-mdp').value;
  if (!email || !motDePasse) return toast('E-mail et mot de passe du compte Ubisoft.');
  e.target.disabled = true;
  try {
    const pseudo = await invoke('ubisoft_connecter', { email, motDePasse });
    reglages.ubisoft_pseudo = pseudo || 'Compte Ubisoft';
    $('#ubisoft-mdp').value = '';
    toast(`Connecté à Ubisoft${pseudo ? ' : ' + pseudo : ''}`);
  } catch (err) {
    toast(String(err), 7000);
  } finally {
    e.target.disabled = false;
    afficherUbisoft();
  }
});
$('#ubisoft-mdp').addEventListener('keydown', (e) => e.key === 'Enter' && $('#btn-ubisoft-connecter').click());

$('#btn-ubisoft-deconnecter').addEventListener('click', async () => {
  await invoke('ubisoft_deconnecter');
  reglages.ubisoft_pseudo = null;
  afficherUbisoft();
  toast('Compte Ubisoft déconnecté');
});

$('#assistant-etape').addEventListener('click', (e) => {
  const b = e.target.closest('.choix-carte');
  if (!b) return;
  const v = b.dataset.valeur;
  assistant[b.dataset.champ] = v === 'true' ? true : v === 'false' ? false : v;
  afficherAssistant();
});
$('#assistant-etape').addEventListener('click', (e) => {
  if (e.target.closest('#assistant-restaurer')) restaurerSauvegarde({ assistant: true });
});
$('#assistant-etape').addEventListener('change', (e) => {
  if (e.target.dataset.champ) assistant[e.target.dataset.champ] = e.target.checked;
});

async function terminerAssistant() {
  reglages.assistant_fait = true;
  await sauverReglages().catch(() => {});
  $('#assistant').hidden = true;
}
$('#assistant-passer').addEventListener('click', terminerAssistant);
$('#assistant-retour').addEventListener('click', () => {
  assistant.etape--;
  afficherAssistant();
});
$('#assistant-suivant').addEventListener('click', () => {
  if (assistant.etape === ETAPES_ASSISTANT.length - 1) return terminerAssistant();
  assistant.etape++;
  afficherAssistant();
  if (assistant.etape === ETAPES_ASSISTANT.length - 1) executerAssistant();
});

async function executerAssistant() {
  const liste = $('#assistant-progression');
  const etape = async (nom, f) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="icone"></span>${esc(nom)}`;
    liste.append(li);
    try {
      const detail = await f();
      li.classList.add('fait');
      if (detail) li.insertAdjacentHTML('beforeend', ` <span class="discret">— ${esc(detail)}</span>`);
    } catch (err) {
      li.classList.add('echec');
      li.insertAdjacentHTML('beforeend', ` <span class="discret">— ${esc(String(err))}</span>`);
    }
  };
  let redemarrage = false;
  // Le score de départ est pris avant de changer quoi que ce soit
  await etape('Analyse de ton PC', async () => {
    if (!derniereAnalyse) await analyser();
  });
  await etape('Point de restauration et optimisations', async () => {
    tweaks = await invoke('tweaks_liste');
    const max = assistant.niveau === 'max';
    const a = tweaks.filter((t) => t.disponible && !t.actif && (max ? !['risque', 'choix'].includes(t.niveau) : t.niveau === 'recommande'));
    if (!a.length) return 'déjà fait';
    const [, resultats] = await invoke('tweaks_appliquer', { ids: a.map((t) => t.id), restauration: true });
    const ok = resultats.filter((r) => r.ok).length;
    redemarrage = a.some((t) => t.redemarrage && resultats.some((r) => r.ok && r.id === t.id));
    return `${ok} réglage${ok > 1 ? 's' : ''} appliqué${ok > 1 ? 's' : ''}`;
  });
  await etape('Recherche de tes jeux installés', async () => {
    const jeux = await nouveauxJeux();
    await ajouterJeux(jeux);
    return jeux.length ? `${jeux.length} jeu${jeux.length > 1 ? 'x' : ''} ajouté${jeux.length > 1 ? 's' : ''}` : 'déjà tous dans la liste';
  });
  await etape('Boost automatique de tes jeux', async () => {
    reglages.boost_auto = true;
    reglages.boost_max = assistant.niveau === 'max';
    reglages.mode_simple = false;
    await sauverReglages();
    afficherReglages();
    appliquerMode();
    return reglages.boost_max ? 'mode Boost max' : '';
  });
  const jeux = (assistant.jeuxTrouves || []).filter((j) => j.fichiers && j.reglages.length && !j.optimise && !j.en_cours);
  if (assistant.jeux && jeux.length) {
    await etape('Réglages dans tes jeux', async () => {
      let n = 0;
      for (const j of jeux) n += await invoke('jeux_config_appliquer', { id: j.id }).catch(() => 0);
      return `${n} réglage${n > 1 ? 's' : ''} changé${n > 1 ? 's' : ''}`;
    });
  }
  if (assistant.nettoyer) {
    await etape('Nettoyage', async () => {
      nettoyageAnalyse = await invoke('nettoyage_analyser');
      return `${formatOctets(await nettoyerRapide())} libérés`;
    });
  }
  if (assistant.demarrage) {
    await etape('Lancement avec Windows', async () => {
      await invoke('demarrage_auto_set', { actif: true });
      $('#demarrage-auto').checked = true;
    });
  }
  assistant.fini = true;
  reglages.assistant_fait = true;
  await sauverReglages().catch(() => {});
  $('#assistant-fin').innerHTML = redemarrage
    ? 'C\'est fait ! <strong>Redémarre ton PC</strong> pour que tout prenne effet. Ensuite, lance simplement tes jeux : FPS Cagoule s\'occupe du reste.'
    : 'C\'est fait ! Lance simplement tes jeux : FPS Cagoule les repère et les boost tout seul.';
  if (redemarrage) $('#assistant-fin').insertAdjacentHTML('beforeend', '<div class="boutons"><button class="principal petit" id="assistant-redemarrer">Redémarrer maintenant</button></div>');
  $('#assistant-redemarrer')?.addEventListener('click', () => $('#btn-redemarrer').click());
  afficherAssistant();
  analyser();
}

/* ---------- Démarrage ---------- */

async function init() {
  const debutSplash = performance.now();
  const etape = (f, t) => window.splashEtape?.(f, t);
  etape(0.15, 'Connexion au moteur…');
  try {
    etat = await appel('etat_app');
    etape(0.45, 'Chargement de tes jeux…');
    $('#version').textContent = `Version ${etat.version}`;
    $('#maj-texte').textContent = `Version installée : ${etat.version}.`;
    afficherJeu(etat.jeu);
    [profils, reglages] = await Promise.all([appel('profils_get'), appel('reglages_get')]);
    etape(0.8, 'Préparation de ton PC…');
    afficherProfils();
    afficherReglages();
    chargerTableau();
    appliquerMode();
    afficherAlertes();
    invoke('demarrage_auto_get').then((v) => ($('#demarrage-auto').checked = v));
    invoke('carte_graphique').then((c) => (carte = c)).catch(() => {});
    try {
      derniereAnalyse = JSON.parse(localStorage.getItem('analyse'));
      // Déjà utilisé avant l'assistant : l'interface complète est proposée par défaut
      assistant.ancien = !!derniereAnalyse;
      extraAnalyse = JSON.parse(localStorage.getItem('extra')) || {};
    } catch {}
  } finally {
    // L'intro reste au moins 2 s, le temps de son animation (un clic la passe)
    etape(1, 'Prêt');
    const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const reste = (calme ? 600 : 2000) - (performance.now() - debutSplash);
    let fini = false;
    const finir = () => {
      if (fini) return;
      fini = true;
      $('#splash').classList.add('fini');
      document.body.classList.add('entree');
      setTimeout(() => $('#splash')?.remove(), 750);
      setTimeout(() => document.body.classList.remove('entree'), 1400);
    };
    $('#splash').addEventListener('click', finir);
    setTimeout(finir, Math.max(0, reste));
  }
  // Analyse complète au premier lancement, puis une fois par jour
  const vieille = !derniereAnalyse?.date || Date.now() - new Date(derniereAnalyse.date) > 24 * 3600 * 1000;
  if (vieille) {
    setTimeout(analyser, 700);
  } else {
    afficherScore();
    Promise.all([invoke('demarrage_liste'), invoke('tweaks_liste')]).then(([d, t]) => {
      demarrage = d;
      tweaks = t;
      afficherCategories();
      afficherScore();
    });
  }
  majConso();
  setInterval(majConso, 3000);
  if (!reglages?.assistant_fait) setTimeout(ouvrirAssistant, 1300);
  else {
    setTimeout(montrerNouveautes, 2400);
    setTimeout(detecterJeuxAuto, 4000);
    setTimeout(verifierSauvegarde, 6000);
  }
  // Première installation : les nouveautés de cette version ne sont pas montrées
  if (!reglages?.assistant_fait) montrerNouveautes();
}

/* ---------- Nouveautés après une mise à jour ---------- */

const ICONES_NOUVEAUTES = {
  recherche: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
  sauvegarde: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/><path d="M12 16v-5M9.5 13.5 12 11l2.5 2.5"/></svg>',
  duo: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M14 14.5a4.5 4.5 0 0 1 6.5 4.5"/></svg>',
  jouer: JOUER,
  courbe: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l5-6 4 3 5-7 4 4"/><path d="M3 21h18"/></svg>',
  chaud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v7"/></svg>',
  discord: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7.5c3-1.5 7-1.5 10 0l1.5 9c-1.5 1.3-3 2-4.5 2l-.8-1.6M7 7.5 5.5 16.5c1.5 1.3 3 2 4.5 2l.8-1.6M8.5 15c2.3 1 4.7 1 7 0"/><circle cx="9.5" cy="12" r="1"/><circle cx="14.5" cy="12" r="1"/></svg>',
  reglages: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  clips: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10.5l5-3v9l-5-3z"/></svg>',
  montage: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 20M8.1 15.9 20 4"/></svg>',
  dossier: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
};

const NOUVEAUTES = {
  '0.37.0': [
    { icone: 'recherche', titre: 'Les vraies maps en 3D', texte: 'Tes manches Rainbow Six et la carte de tes kills se jouent dans le vrai décor : sols, meubles, extérieur, murs cassables et trappes, étage par étage.' },
    { icone: 'reglages', titre: 'Ton PC, vraiment le tien', texte: 'Page Analyse, bouton « Personnaliser » : boîtier, ventilateurs, ventirad ou watercooling, couleur des lumières. L\'app reconnaît toute seule beaucoup de watercoolings.' },
    { icone: 'chaud', titre: 'Compteur plus complet', texte: 'En jeu, les températures et la charge s\'affichent à côté des FPS.' },
    { icone: 'montage', titre: 'Ta semaine en image', texte: 'Tes parties, tes heures et ton meilleur jeu sur une image à copier ou enregistrer.' },
  ],
  '0.36.0': [
    { icone: 'recherche', titre: 'Coach Rainbow Six', texte: 'La map à bannir, celle à garder, l\'endroit où tu meurs trop souvent et l\'opérateur qui te réussit, d\'après tes propres parties.' },
    { icone: 'courbe', titre: 'Ce qui limite tes FPS', texte: 'Après chaque partie, page Statistiques FPS : processeur, carte graphique, chaleur ou limite de FPS, avec quoi faire.' },
    { icone: 'reglages', titre: 'Écrans en 3D', texte: 'Vois l\'effet des couleurs, du 4:3 étiré et des Hz sur une scène de jeu avant d\'appliquer.' },
    { icone: 'dossier', titre: 'Où part ta place', texte: 'Page Nettoyage : tes disques en 3D et tes jeux les plus lourds.' },
    { icone: 'montage', titre: 'Clip vertical en un clic', texte: 'Dans le lecteur d\'un clip, « Vertical » prépare la vidéo pour TikTok. Le benchmark et les optimisations passent aussi en 3D.' },
  ],
  '0.35.0': [
    { icone: 'chaud', titre: 'Tes composants en détail', texte: 'PC en 3D : fréquence réelle, charge de chaque cœur, watts, mémoire vidéo, ventilateurs, température et usure des disques. Pour la température du processeur, ouvre HWiNFO ou Core Temp : aucun pilote risqué n\'est installé.' },
    { icone: 'recherche', titre: 'Où ça se joue', texte: 'Page Rainbow Six : tes kills et tes morts en 3D sur chaque map. Clique sur une colonne pour voir d\'où venaient les tirs.' },
    { icone: 'montage', titre: 'Best of automatique', texte: 'Page Clips : l\'app choisit tes plus belles actions et monte la vidéo, en paysage ou en vertical pour TikTok.' },
  ],
  '0.34.0': [
    { icone: 'courbe', titre: 'Ton PC en 3D', texte: 'Sur l\'accueil et la page Analyse : tes vrais composants, leur température et leur charge en direct. Tourne-le, clique sur une pièce, ouvre la vue éclatée.' },
    { icone: 'chaud', titre: 'Ta carte graphique en gros plan', texte: 'Page Overclocking : ses ventilateurs suivent sa charge et elle change de couleur quand elle chauffe.' },
    { icone: 'jouer', titre: 'Carrousel de jeux', texte: 'Mes jeux passe en 3D, façon console : flèches du clavier, temps de jeu, FPS moyen et lancement direct.' },
    { icone: 'reglages', titre: 'Design futuriste', texte: 'Grille néon, arrivées en 3D, score en HUD. Tout se met en pause quand l\'app n\'est pas au premier plan.' },
  ],
  '0.33.0': [
    { icone: 'jouer', titre: 'Revois tes manches en 3D', texte: 'Bouton 3D dans l\'historique R6 : les 10 joueurs, les kills et les gadgets sur la map, étage par étage. Aussi à côté de tes nouveaux clips.' },
    { icone: 'courbe', titre: 'Tes maps et tes opérateurs', texte: 'Victoires et KD par map, par opérateur, en attaque et en défense, sur la page Rainbow Six.' },
    { icone: 'dossier', titre: 'Ajoute n\'importe quel jeu', texte: 'Mes jeux → Ajouter un jeu : choisis son .exe. S\'il n\'est pas signé, Windows Defender l\'analyse avant.' },
    { icone: 'reglages', titre: 'Design plus net', texte: 'Tout en gris et bleu, courbe des FPS plus lisible, curseurs refaits, résumé de tes dernières parties à l\'accueil.' },
  ],
  '0.32.4': [
    { icone: 'clips', titre: 'Les bons gadgets', texte: 'Frag, fumigène, incapacitante, IEM, impact, bouclier, brèche lourde… chaque gadget a maintenant son vrai nom. Les « C4 » de Bandit et Mute étaient des batteries et des brouilleurs.' },
    { icone: 'courbe', titre: 'Le bon opérateur', texte: 'Un changement d\'opérateur pendant la préparation est maintenant toujours pris en compte dans le nom de tes clips.' },
  ],
  '0.32.3': [
    { icone: 'clips', titre: 'Encore plus de gadgets', texte: 'Barbelés, caméras pare-balles, alarmes, C4, claymores, charges de brèche et grenades apparaissent aussi dans tes clips R6.' },
  ],
  '0.32.2': [
    { icone: 'reglages', titre: 'En grand, tout de suite', texte: 'L\'app s\'ouvre agrandie sur tout l\'écran, et le menu de gauche a un survol plus discret.' },
  ],
  '0.32.1': [
    { icone: 'clips', titre: 'Les gadgets dans tes clips R6', texte: 'Caméras Valkyrie, brouilleurs Mute, EDD, Razorbloom, charges Thermite… 21 opérateurs : sur la barre de temps et dans la fiche du clip.' },
  ],
  '0.32.0': [
    { icone: 'reglages', titre: 'Nouveau look', texte: 'Plus gris, icônes bleues, et un menu réduit aux icônes : le bouton ☰ affiche le texte. Clips a sa propre entrée.' },
    { icone: 'clips', titre: 'Tes clips R6 en détail', texte: 'Dans le lecteur : la manche, le kill feed avec les opérateurs, tes dégâts par ennemi, et tes coups sur la barre de temps.' },
    { icone: 'courbe', titre: 'Plus rapide', texte: 'Les pages Optimisations et Clips s\'ouvrent bien plus vite.' },
  ],
  '0.31.3': [
    { icone: 'clips', titre: 'Tes clips favoris', texte: 'Un cœur sur chaque clip, et le filtre « Favoris » pour retrouver tes meilleurs moments.' },
  ],
  '0.31.2': [
    { icone: 'dossier', titre: 'Plus de clips perdus sur le PC', texte: 'Serveur en panne ? Tes clips attendent sur le PC et partent sur le serveur dès qu\'il revient. Les anciens : Réglages → Clips → Envoyer sur le serveur.' },
  ],
  '0.31.1': [
    { icone: 'clips', titre: 'Le bon opérateur', texte: 'Tu changes d\'opérateur pendant la préparation ? Tes clips portent enfin le bon nom.' },
  ],
  '0.31.0': [
    { icone: 'reglages', titre: 'Tous les réglages au même endroit', texte: 'La roue dentée en haut à droite : Général, En jeu, Clips, Rainbow Six et Sauvegarde.' },
    { icone: 'recherche', titre: 'Ctrl+K', texte: 'Tape « dns », « clips auto » ou le nom d\'un jeu : l\'app t\'y emmène.' },
    { icone: 'sauvegarde', titre: 'Réglages sauvegardés', texte: 'Réglages → Sauvegarde : tout est gardé, chiffré avec ton code, et revient sur n\'importe quel PC.' },
    { icone: 'duo', titre: 'Tes duos', texte: 'Page Rainbow Six : avec quel pote tu gagnes le plus.' },
  ],
  '0.30.4': [
    { icone: 'clips', titre: 'Clips fiables', texte: 'Plus jamais l\'image d\'une autre partie : la capture se relance seule si elle bloque.' },
  ],
  '0.30.3': [
    { icone: 'reglages', titre: 'Suivi Rainbow Six au choix', texte: 'Dégâts, tableau Ctrl+X et rangs se lancent depuis Rainbow Six → Tracker → Activer.' },
  ],
  '0.30.2': [
    { icone: 'reglages', titre: 'Réglages protégés', texte: 'FPS Cagoule garde une copie de secours de tes réglages : ils ne repartent plus jamais à zéro.' },
  ],
  '0.30.1': [
    { icone: 'jouer', titre: 'Ctrl+X dès le début', texte: 'Le tableau de Rainbow Six peut montrer les 10 joueurs et leurs rangs dès le début de la partie.' },
    { icone: 'courbe', titre: 'Tracker plus fiable', texte: 'Toutes tes saisons, des rangs qui arrivent tout seuls, des logos plus discrets et la mémoire de l\'app mesurée comme le Gestionnaire des tâches.' },
  ],
  '0.30.0': [
    { icone: 'courbe', titre: 'Dégâts de la manche', texte: 'À la fin de chaque manche de Rainbow Six : tes dégâts, tes duels (balles à la tête, au corps, aux bras et jambes), les dégâts donnés et reçus de chacun, et les manches d\'avant.' },
    { icone: 'jouer', titre: 'Tableau de la partie', texte: 'Ctrl+X en pleine partie de Rainbow Six : rangs, score, K/D/A, HS %, dégâts, opérateurs, joueurs déjà croisés et groupes.' },
    { icone: 'courbe', titre: 'Page Rainbow Six', texte: 'Tes comptes, la recherche d\'un joueur, les rangs (actuel, pic de la saison, pic général) et tes dernières parties. Les réglages R6 sont regroupés ici.' },
  ],
  '0.29.1': [
    { icone: 'courbe', titre: 'Tes semaines de jeu', texte: 'Parcours tes semaines du lundi au dimanche avec les flèches, et survole un jour pour voir ton temps de jeu.' },
  ],
  '0.29.3': [
    { icone: 'clips', titre: 'Calypso Casino', texte: 'Tes clips sur Calypso Casino portent enfin le bon nom de carte.' },
  ],
  '0.29.0': [
    { icone: 'courbe', titre: 'Tableau de bord', texte: 'Ta dernière partie, ta semaine de jeu, tes derniers clips et la santé de ton PC, d\'un coup d\'œil.' },
  ],
  '0.28.2': [
    { icone: 'clips', titre: 'Clips à la bonne taille', texte: 'Fini les clips d\'1 Go qui durent des heures : le son s\'arrête avec l\'image. Discord revient dans le son du jeu.' },
  ],
  '0.28.1': [
    { icone: 'clips', titre: 'Aperçu Discord', texte: 'Les longs clips s\'affichent maintenant aussi dans Discord, avec leur vignette.' },
  ],
  '0.28.0': [
    { icone: 'clips', titre: 'Réglages plus clairs', texte: 'Les réglages des clips tiennent en une ligne, et s\'ouvrent en trois blocs quand tu en as besoin.' },
    { icone: 'clips', titre: 'Filtre carte et opérateur', texte: 'Retrouve tous tes clips sur Outback ou avec Rauora en deux clics.' },
  ],
  '0.27.9': [
    { icone: 'clips', titre: 'Choisis tes sons', texte: 'Jeu, voix Discord et micro, chacun sur sa piste : règle leurs volumes dans l\'éditeur.' },
    { icone: 'clips', titre: 'Discord tout seul', texte: 'Tes 3K, 4K ou ACE partent sur ton salon Discord sans rien toucher.' },
  ],
  '0.27.8': [
    { icone: 'clips', titre: 'Un son propre', texte: 'Fini les petites coupures dans le son de tes clips, même quand le jeu fait travailler le PC à fond.' },
  ],
  '0.27.7': [
    { icone: 'clips', titre: 'Des clips vraiment fluides', texte: 'Tes clips gardent enfin leurs 60 images par seconde, en plein écran comme en fenêtré. Le son reste calé.' },
  ],
  '0.27.6': [
    { icone: 'clips', titre: 'Des clips vraiment fluides', texte: 'Tes clips gardent enfin leurs 60 images par seconde : avant, la moitié étaient des copies. Le son reste calé.' },
  ],
  '0.27.0': [
    { icone: 'clips', titre: 'Des clips bien plus nets', texte: 'Nouvel encodage pensé pour la qualité : moins de blocs et de flou quand ça bouge, à taille égale. Pour tes prochains clips.' },
    { icone: 'reglages', titre: '4 optimisations de plus', texte: 'Tâches de télémétrie coupées, logiciels installés tout seuls bloqués, stockage réservé récupéré et recherche du menu Démarrer allégée.' },
  ],
  '0.26.6': [
    { icone: 'discord', titre: 'Partage tes clips', texte: 'Le bouton 🔗 met ton clip en ligne sur ton site et copie le lien. Avec un webhook, il est posté direct dans ton salon Discord.' },
    { icone: 'clips', titre: 'Le son, à ton goût', texte: 'Règle le volume dans le lecteur (molette ou ↑ ↓, M pour couper). Il est retenu pour les prochains clips.' },
  ],
  '0.26.5': [
    { icone: 'clips', titre: 'Clips auto réparés', texte: 'Les replays de R6 sont maintenant trouvés dans le dossier du jeu : tes 2K à ACE se gardent tout seuls, avec Solid Snake, Noor et les nouvelles maps.' },
    { icone: 'montage', titre: 'Un vrai montage', texte: 'Plein écran (F), passage de 0:20 à 0:30 à retirer ou à garder seul, et « Remplacer l\'original » pour raccourcir un clip.' },
    { icone: 'dossier', titre: 'Galerie plus propre', texte: 'Pleine largeur, noms en entier, et les clips copiés de Medal apparaissent avec leurs miniatures.' },
  ],
  '0.26.0': [
    { icone: 'clips', titre: 'Clips automatiques dans R6', texte: 'Tes 2K, 3K, 4K ou ACE (au choix) sont gardés tout seuls : « 3K · Ace · Clubhouse · TonPseudo ». Laisse le Match Replay activé dans R6.' },
    { icone: 'montage', titre: 'Monte tes clips', texte: 'Tes clips sont rangés par jeu, avec une recherche et des filtres 2K à ACE. Clique sur un clip pour le couper : tes kills, KO et morts sont marqués sur la timeline.' },
    { icone: 'dossier', titre: 'Clips sur ton serveur', texte: 'Choisis le dossier des clips, même un dossier réseau, et leur qualité (jusqu\'à Ultra en 120 images/s).' },
  ],
  '0.25.0': [
    { icone: 'clips', titre: 'Tes clips, comme Medal', texte: 'Jeux → Clips : active l\'enregistrement, choisis ta touche et la durée. En jeu, elle garde les 30 s, 1 min ou 3 min d\'avant.' },
  ],
  '0.24.0': [
    { icone: 'jouer', titre: 'Lance tes jeux depuis l\'app', texte: 'Bouton « Jouer » sur chaque jeu. Plusieurs comptes Steam ? Choisis lequel avant de lancer.' },
    { icone: 'courbe', titre: 'La courbe de tes FPS', texte: 'Dans Statistiques, vois chaque partie seconde par seconde et repère les chutes.' },
    { icone: 'chaud', titre: 'Alerte température', texte: 'Si ta carte graphique dépasse 85 °C en jeu, l\'app te prévient avec des conseils.' },
    { icone: 'discord', titre: 'Statut Discord', texte: 'Tes potes voient à quoi tu joues et tes FPS, boostés par FPS Cagoule.' },
    { icone: 'reglages', titre: '3 jeux de plus optimisés', texte: 'Overwatch 2, GTA V et Minecraft ont maintenant leurs réglages en jeu, en un clic sur l\'éclair.' },
  ],
};

const nouveautes = { liste: [], etape: 0 };

function afficherNouveautes() {
  const n = nouveautes.liste.length;
  const e = nouveautes.liste[nouveautes.etape];
  $('#nouveautes-etape').innerHTML = `<div class="nouveaute-icone">${ICONES_NOUVEAUTES[e.icone] || ''}</div>
    <p class="nouveaute-version">Nouveau dans la ${esc(etat.version)}</p>
    <h2 id="nouveautes-titre">${esc(e.titre)}</h2>
    <p>${esc(e.texte)}</p>`;
  $('.nouveautes-points').innerHTML = nouveautes.liste.map((_, i) => `<span class="${i === nouveautes.etape ? 'actif' : ''}"></span>`).join('');
  $('#nouveautes-suivant').textContent = nouveautes.etape === n - 1 ? 'C\'est parti' : 'Suivant';
  $('#nouveautes-passer').hidden = nouveautes.etape === n - 1;
}

/** Une fois par version, si ce n'est pas la première installation */
function montrerNouveautes() {
  let vue = null;
  try {
    vue = localStorage.getItem('versionVue');
    localStorage.setItem('versionVue', etat.version);
  } catch {}
  const liste = (NOUVEAUTES[etat.version] || []).filter((e) => e.icone !== 'discord' || etat.discord);
  if (!liste.length || vue === etat.version || !reglages?.assistant_fait) return;
  Object.assign(nouveautes, { liste, etape: 0 });
  afficherNouveautes();
  $('#nouveautes').hidden = false;
  $('#nouveautes-suivant').focus();
}
$('#nouveautes-suivant').addEventListener('click', () => {
  if (nouveautes.etape >= nouveautes.liste.length - 1) return ($('#nouveautes').hidden = true);
  nouveautes.etape++;
  afficherNouveautes();
});
$('#nouveautes-passer').addEventListener('click', () => ($('#nouveautes').hidden = true));

// Icône du menu devant le titre de chaque page
document.querySelectorAll('button[data-page]').forEach((b) => {
  const h1 = document.querySelector(`#page-${b.dataset.page} > header h1`);
  const svg = b.querySelector('svg');
  if (!h1 || !svg) return;
  const titre = document.createElement('div');
  titre.className = 'titre-page';
  titre.innerHTML = `<span class="icone-page">${svg.outerHTML}</span>`;
  h1.replaceWith(titre);
  titre.append(h1);
});

init();


// --- Page Rainbow Six : tracker (tes comptes, recherche d'un joueur) et réglages propres à R6 ---
const r6 = { comptes: [], choisi: null, demande: 0 };

async function chargerR6() {
  r6.comptes = await invoke('r6_comptes');
  if (!r6.choisi && r6.comptes.length) r6.choisi = { profil: r6.comptes[0].profil, pseudo: r6.comptes[0].pseudo, moi: true };
  afficherComptesR6();
  afficherProfilR6();
}

function afficherComptesR6() {
  $('#r6-comptes').innerHTML = r6.comptes.length
    ? r6.comptes.map((c) => `<button class="r6-compte${r6.choisi?.profil === c.profil ? ' actif' : ''}" data-profil="${esc(c.profil)}">${esc(c.pseudo)}<small>${c.parties} partie${c.parties > 1 ? 's' : ''}</small></button>`).join('')
    : '<span class="discret">Tes comptes apparaîtront après une partie de R6 (Match Replay activé).</span>';
}

$('#r6-comptes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-profil]');
  if (!b) return;
  const c = r6.comptes.find((x) => x.profil === b.dataset.profil);
  r6.choisi = { profil: c.profil, pseudo: c.pseudo, moi: true };
  $('#r6-resultats').hidden = true;
  afficherComptesR6();
  afficherProfilR6();
});

$('#r6-recherche').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pseudo = $('#r6-pseudo').value.trim();
  if (!pseudo) return;
  const zone = $('#r6-resultats');
  zone.hidden = false;
  zone.innerHTML = '<span class="discret">Recherche…</span>';
  try {
    const liste = await invoke('r6_chercher', { pseudo });
    if (!liste.length) {
      zone.innerHTML = `<span class="discret">Aucun compte « ${esc(pseudo)} » sur PC.</span>`;
      return;
    }
    if (liste.length === 1) {
      zone.hidden = true;
      return choisirJoueurR6(liste[0][0], liste[0][1]);
    }
    zone.innerHTML = liste.map(([p, n]) => `<button class="r6-compte" data-trouve="${esc(p)}" data-nom="${esc(n)}">${esc(n)}</button>`).join('');
  } catch (err) {
    zone.innerHTML = `<span class="discret">${esc(String(err))}</span>`;
  }
});

$('#r6-resultats').addEventListener('click', (e) => {
  const b = e.target.closest('[data-trouve]');
  if (b) {
    $('#r6-resultats').hidden = true;
    choisirJoueurR6(b.dataset.trouve, b.dataset.nom);
  }
});

function choisirJoueurR6(profil, pseudo) {
  const mien = r6.comptes.find((c) => c.profil === profil);
  r6.choisi = { profil, pseudo, moi: !!mien };
  afficherComptesR6();
  afficherProfilR6();
}

const datePartieR6 = (ms) => new Date(ms).toLocaleString('fr-CH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

async function afficherProfilR6() {
  const c = r6.choisi;
  const message = $('#r6-message'), profil = $('#r6-profil'), histo = $('#r6-historique');
  // Suivi R6 désactivé (par défaut) : un bouton pour tout activer
  if (!reglages.tracker_r6 && !reglages.tableau_r6 && !reglages.degats_fin_manche) {
    profil.hidden = histo.hidden = $('#r6-saisons').hidden = $('#r6-duos').hidden = $('#r6-bilan').hidden = $('#r6-chaleur').hidden = true;
    message.hidden = false;
    message.innerHTML = `<div class="r6-active"><div><strong>Suivi Rainbow Six désactivé</strong>
      <small class="discret">Dégâts de fin de manche, tableau Ctrl+X, rangs et historique des joueurs.</small></div>
      <button id="btn-r6-activer" class="principal">Activer</button></div>`;
    $('#btn-r6-activer').addEventListener('click', () => {
      Object.assign(reglages, { tracker_r6: true, tableau_r6: true, degats_fin_manche: true });
      sauverReglages();
      afficherReglages();
      afficherProfilR6();
      toast('Suivi Rainbow Six activé');
    });
    return;
  }
  if (!c) {
    profil.hidden = histo.hidden = $('#r6-saisons').hidden = $('#r6-duos').hidden = $('#r6-bilan').hidden = $('#r6-chaleur').hidden = true;
    message.hidden = false;
    message.innerHTML = '<span class="discret">Joue une partie de Rainbow Six avec le Match Replay activé, ou cherche un joueur.</span>';
    return;
  }
  message.hidden = true;
  const demande = ++r6.demande;
  const parties = await invoke('r6_parties', { profil: c.profil });
  // Stats Ubisoft
  let stats, note = '';
  if (!reglages.tracker_r6) note = 'Le tracker est désactivé (Réglages → Rainbow Six).';
  else {
    profil.hidden = false;
    profil.innerHTML = `<div class="r6-tete"><div><h2>${esc(c.pseudo)}</h2><small class="discret">Chargement des stats…</small></div></div>`;
    try {
      stats = (await invoke('r6_stats', { joueurs: [[c.profil, c.pseudo]] }))[c.profil.toLowerCase()];
      if (stats === null) note = 'Aucune stat pour ce joueur (nom caché ?).';
      else if (stats === undefined) note = 'Stats momentanément indisponibles (le service est chargé) : réessaie dans une minute.';
    } catch (err) {
      note = String(err);
    }
  }
  if (demande !== r6.demande) return;
  const s = stats || null;
  const tuile = (titre, contenu, detail = '') => `<div class="r6-tuile"><small>${titre}</small><div>${contenu}</div>${detail ? `<small class="discret">${detail}</small>` : ''}</div>`;
  const rang = (id) => `<span class="r6-rang">${logoRang(id, s?.saison ?? 0, 26)}<b>${id ? nomRang(id) : 'Non classé'}</b></span>`;
  const parts = s ? s.victoires + s.defaites + s.abandons : 0;
  const sousTitre = c.moi ? 'Ton compte' : `${parties.length ? `Croisé ${parties.length} fois` : 'Jamais croisé'}`;
  profil.hidden = false;
  profil.innerHTML = `
    <div class="r6-tete">${s ? logoRang(s.rang, s.saison, 52) : logoRang(0, 0, 52)}
      <div><h2>${esc(c.pseudo)}</h2><small class="discret">${sousTitre}${s?.niveau ? ` · Niveau ${s.niveau}` : ''}</small></div></div>
    ${s ? `<div class="r6-tuiles">
      ${tuile('Rang', rang(s.rang), s.rang ? `${s.points} points` : '')}
      ${tuile('Pic de la saison', rang(s.pic_saison))}
      ${tuile('Pic', rang(Math.max(s.pic_general, s.pic_saison)), 'Meilleur rang vu par FPS Cagoule')}
      ${tuile('KD', s.morts ? (s.kills / s.morts).toFixed(2) : '–', `${s.kills} kills · ${s.morts} morts`)}
      ${tuile('Victoires', parts ? Math.round((100 * s.victoires) / parts) + ' %' : '–', `${parts} partie${parts > 1 ? 's' : ''} ${s.classe ? 'classées' : 'rapides'}`)}
    </div>` : ''}
    ${note ? `<p class="discret r6-note">${esc(note)}</p>` : ''}`;
  // Saisons gardées par l'app (Ubisoft ne donne que la saison en cours)
  const saisons = s ? await invoke('r6_saisons', { profil: c.profil }).catch(() => []) : [];
  if (demande !== r6.demande) return;
  const zoneSaisons = $('#r6-saisons');
  zoneSaisons.hidden = !saisons.length;
  if (saisons.length) {
    const code = (id) => `Y${Math.floor((id - 1) / 4) + 1}S${((id - 1) % 4) + 1}`;
    zoneSaisons.innerHTML = `<h2>Saisons</h2>
      <div class="r6-saison entete"><span>Saison</span><span>Rang</span><span>Pic</span><span>KD</span><span>Victoires</span><span>Parties</span></div>
      ${saisons.map((x) => {
        const p = x.victoires + x.defaites + x.abandons;
        return `<div class="r6-saison"><b>${code(x.saison)}</b><span class="r6-rang">${logoRang(x.rang, x.saison, 22)}${nomRang(x.rang, x.saison)}</span>
          <span class="r6-rang">${logoRang(x.pic_saison, x.saison, 22)}${nomRang(x.pic_saison, x.saison)}</span>
          <span>${x.morts ? (x.kills / x.morts).toFixed(2) : '–'}</span><span>${p ? Math.round((100 * x.victoires) / p) + ' %' : '–'}</span><span>${p}</span></div>`;
      }).join('')}
      ${saisons.length < 2 ? '<p class="discret r6-note">L\'historique se remplit au fil des saisons : Ubisoft ne donne que la saison en cours, FPS Cagoule garde chaque saison vue.</p>' : ''}`;
  }
  afficherBilanR6(c, demande);
  afficherChaleurR6(c, demande);
  afficherDuosR6(c.moi, demande);
  // Historique local ; les parties dont le replay est encore sur le PC se revoient en 3D
  histo.hidden = !parties.length;
  if (!parties.length) return;
  const replays = new Set(await invoke('r6_replays').catch(() => []));
  if (demande !== r6.demande) return;
  const bouton3d = (p) => (replays.has(p.partie) ? `<button class="petit r6-3d" data-revoir="${esc(p.partie)}" data-titre="${esc(`${p.map || 'Rainbow Six'} · ${datePartieR6(p.date_ms)}`)}" title="Revoir cette partie en 3D"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/></svg>3D</button>` : '<span></span>');
  const ligne = (p) => {
    const r = p.resultat;
    const date = `<span class="discret">${datePartieR6(p.date_ms)}</span>`;
    const carte = `<span>${esc(p.map || '—')}</span>`;
    if (c.moi) {
      const issue = !r ? '' : r.nous > r.eux ? 'gagnee' : r.nous < r.eux ? 'perdue' : '';
      const ops = r ? [...new Set(r.operateurs.filter(Boolean))].slice(0, 3).map((o) => icone(o)).join('') : '';
      // Partie relue après coup : score seulement ; sans résultat : rien
      const complet = r && !r.partiel;
      return `<div class="r6-partie ${issue}">${date}${carte}
        <b>${r ? `${r.nous} – ${r.eux}` : ''}</b><span>${complet ? `${r.kills} / ${r.morts} / ${r.assists}` : ''}</span>
        <span>${complet ? r.degats + ' dégâts' : ''}</span><span class="r6-ops">${ops}</span>${bouton3d(p)}</div>`;
    }
    const lui = p.joueurs.find((j) => j.profil === c.profil.toLowerCase());
    const issue = !p.resultat ? '' : p.resultat.nous > p.resultat.eux ? 'gagnee' : p.resultat.nous < p.resultat.eux ? 'perdue' : '';
    return `<div class="r6-partie ${issue}">${date}${carte}<b>${lui?.avec ? 'Avec toi' : 'Contre toi'}</b>
      <span>${p.resultat ? `${p.resultat.nous} – ${p.resultat.eux}` : ''}</span><span class="discret">sur ${esc(p.moi_pseudo)}</span><span></span>${bouton3d(p)}</div>`;
  };
  histo.innerHTML = `<h2>${c.moi ? 'Tes dernières parties' : 'Vos parties'}</h2>${parties.map(ligne).join('')}`;
}

$('#r6-historique').addEventListener('click', (e) => {
  const b = e.target.closest('[data-revoir]');
  if (b) revoirPartie(b.dataset.revoir, b.dataset.titre, b);
});

/** Une partie entière en 3D, manche par manche */
async function revoirPartie(partie, titre, bouton) {
  const manches = await appel('r6_manches', { partie }, bouton);
  if (!manches.length) return toast("Ce replay n'est plus sur ton PC.");
  ouvrirRevoir({ titre, manches, premiere: manches[0], charger: (manche) => invoke('r6_vue', { partie, manche }), icone });
}

// Conseils du coach : un clic mène à la map concernée dans la carte de chaleur
let coachListe = [];
function afficherCoach(bilan, manches) {
  coachListe = conseils(bilan, manches);
  const zone = $('#r6-coach');
  zone.hidden = !coachListe.length;
  zone.innerHTML = coachListe.map((c, i) => {
    const lien = c.map && manches.some((m) => m.map === c.map);
    const image = c.operateur ? icone(c.operateur) : `<svg class="coach-icone" viewBox="0 0 24 24" aria-hidden="true">${COACH_ICONES[c.genre]}</svg>`;
    return `<${lien ? 'button' : 'div'} class="coach-conseil ${c.genre}" data-i="${i}" style="--i:${i}"${lien ? ' title="Voir sur la map en 3D"' : ''}>${image}<span><strong>${esc(c.titre)}</strong><small>${esc(c.detail)}</small></span></${lien ? 'button' : 'div'}>`;
  }).join('');
}
const COACH_ICONES = {
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
  mort: '<path d="M12 21s-7-6.3-7-11.5a7 7 0 0 1 14 0C19 14.700 12 21 12 21z"/><path d="M9.800 7.500l4.400 4.400M14.200 7.500l-4.400 4.400"/>',
  camp: '<path d="M4 19V11M10 19V5M16 19v-6M21 19H3"/>',
};
$('#r6-coach').addEventListener('click', async (e) => {
  const c = coachListe[e.target.closest('button[data-i]')?.dataset.i];
  if (!c) return;
  Object.assign(chaleur, { map: c.map, camp: '', genre: c.genre === 'mort' ? 'mort' : '' });
  $('#r6-chaleur').scrollIntoView({ behavior: 'smooth', block: 'center' });
  await dessinerChaleur();
  if (!c.centre || !chaleur.scene) return;
  const loin = (g) => Math.hypot(...g.centre.map((v, k) => v - c.centre[k]));
  const g = chaleur.scene.groupes.filter((x) => !x.kill).sort((a, b) => loin(a) - loin(b))[0];
  if (!g) return;
  chaleur.scene.choisir(g);
  chaleur.scene.viser(g);
});

// Tes maps, tes opérateurs, attaque et défense : d'après les parties suivies par l'app
async function afficherBilanR6(c, demande) {
  const zone = $('#r6-bilan');
  const b = c.moi ? await invoke('r6_bilan', { profil: c.profil }).catch(() => null) : null;
  if (demande !== r6.demande) return;
  r6.bilan = b;
  afficherCoach(b, c.moi ? chaleur.manches : []);
  zone.hidden = !b || !b.maps.length;
  if (zone.hidden) return;
  const pc = (l) => (l.connues ? Math.round((100 * l.gagnees) / l.connues) : null);
  const kd = (l) => (l.manches ? (l.morts ? l.kills / l.morts : l.kills).toFixed(2) : '–');
  const s = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  const maps = b.maps.slice(0, 8).map((l) => {
    const v = pc(l);
    return `<li title="${esc(`${l.nom} : ${s(l.gagnees, 'victoire')} sur ${s(l.connues, 'partie')}`)}"><span class="nom">${esc(l.nom)}<small>${s(l.jouees, 'partie')}</small></span>
      <span class="barre"><i class="${v != null && v >= 50 ? '' : 'moins'}" style="width:${v ?? 0}%"></i></span><b>${v == null ? '–' : v + ' %'}</b><span class="kd">${kd(l)}</span></li>`;
  }).join('');
  const ops = b.operateurs.slice(0, 10).map((l) => {
    const v = pc(l);
    const detail = [s(l.jouees, 'manche'), v != null ? `${v} % gagnées` : '', l.manches ? `KD ${kd(l)}` : ''].filter(Boolean).join(' · ');
    return `<div class="r6-op" title="${esc(`${l.nom} : ${detail}`)}">${icone(l.nom)}<span><b>${esc(l.nom)}</b><small>${s(l.jouees, 'manche')}${l.manches >= 3 ? ` · KD ${kd(l)}` : ''}</small></span></div>`;
  }).join('');
  const camp = (nom, l) => (l.jouees ? `<div class="r6-camp"><small>${nom}</small><b>${pc(l) ?? '–'} %</b><small>${s(l.jouees, 'manche')} · KD ${kd(l)}</small></div>` : '');
  const forme = b.forme.length > 2 ? `<div class="r6-forme" title="Tes ${b.forme.length} dernières parties, la plus récente à droite">${b.forme.map((g) => `<i class="${g ? 'gagnee' : 'perdue'}"></i>`).join('')}</div>` : '';
  zone.innerHTML = `<div class="carte"><h2>Tes maps${forme}</h2><ul class="r6-maps"><li class="entete"><span>Map</span><span></span><span>Victoires</span><span>KD</span></li>${maps}</ul></div>
    <div class="carte"><h2>Tes opérateurs</h2><div class="r6-ops-grille">${ops}</div>${b.attaque.jouees + b.defense.jouees ? `<div class="r6-camps">${camp('Attaque', b.attaque)}${camp('Défense', b.defense)}</div>` : ''}</div>`;
}

// Ton impact dans les manches : ce que regardent les équipes pro
let campImpact = '';
function afficherImpact(manches) {
  const zone = $('#r6-impact'), i = impact(manches, campImpact);
  zone.hidden = !impact(manches);
  if (zone.hidden) return;
  const p = (x) => Math.round(x * 100), choix = [['', 'Les deux camps'], ['attaque', 'Attaque'], ['defense', 'Défense']];
  const anneau = (x) => `<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="33"/><circle class="v" cx="40" cy="40" r="33" pathLength="100" stroke-dasharray="${p(x)} 100"/></svg>`;
  const tuile = (titre, aide, corps, sous) => `<div class="im-tuile" title="${esc(aide)}"><small>${titre}</small>${corps}<span>${sous}</span></div>`;
  const conseil = conseilImpact(i);
  zone.innerHTML = `<div class="ch-tete"><h2>Ton impact</h2><div class="choix-duree">${choix.map(([v, t]) => `<button data-camp="${v}" class="${v === campImpact ? 'actif' : ''}" aria-pressed="${v === campImpact}">${t}</button>`).join('')}</div></div>
    ${!i ? '<p class="discret">Pas encore assez de manches dans ce camp.</p>' : `<div class="im-grille">
      ${tuile('Manches utiles', 'Manches avec un kill, une survie ou une mort vengée. C\'est le KOST des joueurs pros, sans les objectifs.', `<div class="im-anneau">${anneau(i.utiles)}<b>${p(i.utiles)} %</b></div>`, `sur ${i.manches} manches`)}
      ${tuile('Premier sang', 'Qui fait le premier kill de la manche : toi, ou celui qui te tue', `<div class="im-duel"><b>${i.premier.faits}</b><i style="--p:${p(i.premier.faits / Math.max(1, i.premier.faits + i.premier.subis))}%"></i><b>${i.premier.subis}</b></div>`, 'faits · subis')}
      ${tuile('Morts vengées', 'Ton tueur est tombé dans les 10 secondes', `<b class="im-gros">${i.vengees.morts ? p(i.vengees.n / i.vengees.morts) : 0} %</b>`, `tu en as vengé ${i.venges}`)}
      ${tuile('Clutchs', 'Dernier de ton équipe en vie', `<b class="im-gros">${i.clutchs.gagnes}<em> / ${i.clutchs.total}</em></b>`, i.clutchs.record ? `record : 1 contre ${i.clutchs.record}` : 'aucun gagné')}
      ${tuile('Survie', 'Manches finies en vie', `<b class="im-gros">${p(i.survie)} %</b>`, 'des manches')}
      ${tuile('Kills', 'Moyenne par manche', `<b class="im-gros">${i.kills.toFixed(2)}</b>`, 'par manche')}
    </div>${conseil ? `<p class="im-conseil">${esc(conseil)}</p>` : ''}`}`;
}
$('#r6-impact').addEventListener('click', (e) => {
  const b = e.target.closest('[data-camp]');
  if (!b) return;
  campImpact = b.dataset.camp;
  afficherImpact(chaleur.manches);
  $(`#r6-impact [data-camp="${campImpact}"]`).focus();
});

// Carte de chaleur en 3D : où tu tues et où tu meurs, map par map
const chaleur = { manches: [], map: '', genre: '', camp: '', scene: null, demande: 0, profil: '', relu: false };
function fermerChaleur() {
  chaleur.demande++;
  chaleur.scene?.detruire();
  chaleur.scene = null;
}
async function afficherChaleurR6(c, demande) {
  const manches = c.moi ? await invoke('r6_lieux', { profil: c.profil }).catch(() => []) : [];
  if (demande !== r6.demande) return;
  const pareil = chaleur.scene && chaleur.profil === c.profil && chaleur.manches.length === manches.length;
  chaleur.manches = manches;
  const places = manches.some((m) => m.lieux.length);
  $('#r6-chaleur').hidden = !places;
  afficherCoach(c.moi ? r6.bilan : null, manches);
  afficherImpact(manches);
  if (!places) fermerChaleur();
  else if (!pareil) {
    if (chaleur.profil !== c.profil) chaleur.map = '';
    chaleur.profil = c.profil;
    dessinerChaleur();
  }
  // Replays encore sur le PC : lus une fois par lancement, en fond, puis la carte se complète
  if (c.moi && !chaleur.relu) {
    chaleur.relu = true;
    const n = await invoke('r6_lieux_relire').catch(() => 0);
    if (n && r6.choisi?.profil === c.profil && $('#page-r6').classList.contains('actif')) afficherChaleurR6(c, r6.demande);
  }
}
async function dessinerChaleur() {
  const maps = Object.entries(chaleur.manches.reduce((o, m) => ({ ...o, [m.map]: (o[m.map] || 0) + m.lieux.length }), {})).filter((m) => m[1]).sort((a, b) => b[1] - a[1]);
  if (!maps.some((m) => m[0] === chaleur.map)) chaleur.map = maps[0][0];
  $('#ch-maps').innerHTML = maps.map(([nom, n]) => `<button role="tab" aria-selected="${nom === chaleur.map}" class="${nom === chaleur.map ? 'actif' : ''}" data-map="${esc(nom)}">${esc(nom)}<small>${n}</small></button>`).join('');
  document.querySelectorAll('#r6-chaleur [data-ch]').forEach((g) => g.querySelectorAll('button').forEach((b) => { const oui = b.dataset.v === chaleur[g.dataset.ch]; b.classList.toggle('actif', oui); b.setAttribute('aria-pressed', oui); }));
  const points = pointsDe(chaleur.manches, chaleur);
  fermerChaleur();
  const demande = chaleur.demande;
  $('#ch-etages').innerHTML = '';
  ficheChaleur(null, points);
  if (!points.length || !$('#page-r6').classList.contains('actif')) return ($('#ch-scene').innerHTML = '');
  try {
    const scene = await creerChaleur($('#ch-scene'), { map: chaleur.map, points, surChoix: (g) => ficheChaleur(g, points) });
    if (demande !== chaleur.demande) return scene.detruire();
    chaleur.scene = scene;
    if (scene.etages.length > 1) $('#ch-etages').innerHTML = scene.etages.map((_, i) => `<button data-etage="${i}" title="Étage ${i + 1} seul">${i + 1}</button>`).reverse().join('') + '<button data-ecart title="Écarter les étages" aria-pressed="false" aria-label="Écarter les étages">⇅</button>';
  } catch {
    $('#r6-chaleur').hidden = true;
  }
}
function ficheChaleur(g, points) {
  const zone = $('#ch-fiche');
  if (g) {
    const r = resumer(g);
    zone.innerHTML = `<strong class="${g.kill ? 'kill' : 'mort'}">${r.titre}</strong>${r.details.map((d) => `<span>${esc(d)}</span>`).join('')}<small>Les traits montrent ${g.kill ? 'où étaient tes cibles' : "d'où venaient les tirs"}.</small>`;
    return;
  }
  const k = points.filter((p) => p.kill).length, m = points.length - k;
  zone.innerHTML = points.length
    ? `${k ? `<span><i class="kill"></i>${k} kill${k > 1 ? 's' : ''}</span>` : ''}${m ? `<span><i class="mort"></i>${m} mort${m > 1 ? 's' : ''}</span>` : ''}<small>Clique sur une colonne.</small>`
    : '<span>Rien ici avec ces filtres.</span>';
}
$('#r6-chaleur').addEventListener('click', (e) => {
  const map = e.target.closest('[data-map]'), choix = e.target.closest('[data-ch] button'), etage = e.target.closest('[data-etage]'), ecart = e.target.closest('[data-ecart]');
  if (map) chaleur.map = map.dataset.map;
  else if (choix) chaleur[choix.parentElement.dataset.ch] = choix.dataset.v;
  if (map || choix) return dessinerChaleur();
  if (etage) {
    const actif = etage.classList.toggle('actif');
    $('#ch-etages').querySelectorAll('[data-etage]').forEach((x) => x !== etage && x.classList.remove('actif'));
    chaleur.scene?.etage(actif ? Number(etage.dataset.etage) : -1);
  } else if (ecart) {
    const oui = ecart.classList.toggle('actif');
    ecart.setAttribute('aria-pressed', oui);
    chaleur.scene?.ecarter(oui);
  }
});

// Tes coéquipiers réguliers : avec qui tu gagnes le plus (tous tes comptes)
async function afficherDuosR6(moi, demande) {
  const zone = $('#r6-duos');
  if (!moi) return (zone.hidden = true);
  const d = await invoke('r6_duos').catch(() => null);
  if (demande !== r6.demande) return;
  zone.hidden = !d?.duos.length;
  if (zone.hidden) return;
  const moyenne = d.jouees ? d.victoires / d.jouees : 0;
  const ligne = (x, i) => {
    const taux = x.victoires / x.jouees;
    const ecart = Math.round(100 * (taux - moyenne));
    const kd = x.morts ? (x.kills / x.morts).toFixed(2) : '';
    return `<button class="r6-duo${i === 0 ? ' premier' : ''}" data-duo="${esc(x.profil)}" data-nom="${esc(x.pseudo)}"
      title="${x.victoires} victoire${x.victoires > 1 ? 's' : ''} sur ${x.jouees} partie${x.jouees > 1 ? 's' : ''}${kd ? ` · ton KD avec lui : ${kd}` : ''}">
      <span class="place">${i === 0 ? '♛' : i + 1}</span>
      <span class="nom">${esc(x.pseudo)}<small>${x.parties} partie${x.parties > 1 ? 's' : ''} ensemble</small></span>
      <span class="barre"><i style="width:${Math.round(100 * taux)}%"></i></span>
      <span class="taux">${Math.round(100 * taux)} %</span>
      <span class="ecart ${ecart > 0 ? 'plus' : ecart < 0 ? 'moins' : ''}">${ecart > 0 ? '+' : ''}${ecart} %</span>
    </button>`;
  };
  zone.innerHTML = `<h2>Tes duos<small class="discret">${Math.round(100 * moyenne)} % de victoires en moyenne</small></h2>${d.duos.slice(0, 8).map(ligne).join('')}`;
}

$('#r6-duos').addEventListener('click', (e) => {
  const b = e.target.closest('[data-duo]');
  if (b) choisirJoueurR6(b.dataset.duo, b.dataset.nom);
});

window.__TAURI__.event.listen('degats', () => {
  if ($('#page-r6').classList.contains('actif')) chargerR6();
});


/* ---------- Sauvegarde des réglages sur le serveur FPS Cagoule ----------
   Réglages, jeux et optimisations actives, chiffrés ici (AES-GCM, clé tirée du code) : le serveur ne garde que
   du texte illisible, rangé sous l'empreinte du code. Le code (16 caractères) permet de tout récupérer ailleurs. */
const ALPHABET_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const sauvegarde = { minuteur: null, enCours: false, erreur: '' };

const normaliserCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const codeValide = (c) => normaliserCode(c).length === 16 && [...normaliserCode(c)].every((x) => ALPHABET_CODE.includes(x));
const formaterCode = (c) => normaliserCode(c).match(/.{1,4}/g)?.join('-') || '';

function nouveauCode() {
  const o = crypto.getRandomValues(new Uint8Array(16));
  return formaterCode([...o].map((x) => ALPHABET_CODE[x & 31]).join(''));
}

// Le code est aussi gardé par l'interface : si config.json est perdu, on peut encore proposer de restaurer
function codeSauvegardeLocal() {
  try {
    return localStorage.getItem('sauvegardeCode') || '';
  } catch {
    return '';
  }
}
function memoriserLocal(cle, valeur) {
  try {
    if (valeur == null) localStorage.removeItem(cle);
    else localStorage.setItem(cle, String(valeur));
  } catch {}
}

const enBase64 = (o) => {
  let t = '';
  for (let i = 0; i < o.length; i += 0x8000) t += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(t);
};
const depuisBase64 = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
const enHex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');

async function clesSauvegarde(code) {
  const n = normaliserCode(code), te = new TextEncoder();
  const id = enHex(await crypto.subtle.digest('SHA-256', te.encode('fps-cagoule/sauvegarde/id/' + n)));
  const base = await crypto.subtle.importKey('raw', te.encode(n), 'PBKDF2', false, ['deriveKey']);
  const cle = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: te.encode('fps-cagoule/sauvegarde/cle'), iterations: 200000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  return { id, cle };
}

async function chiffrer(cle, texte) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, new TextEncoder().encode(texte)));
  const tout = new Uint8Array(12 + c.length);
  tout.set(iv);
  tout.set(c, 12);
  return enBase64(tout);
}

async function dechiffrer(cle, b64) {
  const o = depuisBase64(b64);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: o.slice(0, 12) }, cle, o.slice(12)));
}

async function contenuSauvegarde() {
  if (!tweaks.length) tweaks = await invoke('tweaks_liste').catch(() => []);
  return {
    v: 1,
    reglages: { ...reglages, sauvegarde_code: null },
    profils: await invoke('profils_get'),
    tweaks: tweaks.filter((t) => t.actif && t.niveau !== 'risque').map((t) => t.id).sort(),
  };
}

/** Après chaque changement : sauvegarde 15 s plus tard (une seule pour une rafale de clics) */
function planifierSauvegarde() {
  if (!reglages?.sauvegarde_code || !reglages.assistant_fait) return;
  clearTimeout(sauvegarde.minuteur);
  sauvegarde.minuteur = setTimeout(() => sauvegarderMaintenant(), 15000);
}

async function sauvegarderMaintenant(forcer = false) {
  const code = reglages?.sauvegarde_code;
  if (!code || sauvegarde.enCours) return;
  sauvegarde.enCours = true;
  try {
    const contenu = await contenuSauvegarde();
    const texte = JSON.stringify(contenu);
    const empreinte = enHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normaliserCode(code) + texte)));
    let derniere = '';
    try {
      derniere = localStorage.getItem('sauvegardeEmpreinte') || '';
    } catch {}
    if (forcer || empreinte !== derniere) {
      const { id, cle } = await clesSauvegarde(code);
      await invoke('sauvegarde_envoyer', { id, donnees: await chiffrer(cle, JSON.stringify({ ...contenu, date: Date.now(), version: etat?.version })) });
      memoriserLocal('sauvegardeEmpreinte', empreinte);
    }
    memoriserLocal('sauvegardeDate', Date.now());
    sauvegarde.erreur = '';
  } catch (err) {
    sauvegarde.erreur = String(err);
  } finally {
    sauvegarde.enCours = false;
    afficherSauvegarde();
  }
}

function depuisQuand(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'à l\'instant';
  if (m < 60) return `il y a ${m} min`;
  if (m < 48 * 60) return `il y a ${Math.round(m / 60)} h`;
  return `il y a ${Math.round(m / 1440)} jours`;
}

function afficherSauvegarde() {
  if (!reglages) return;
  const actif = !!reglages.sauvegarde_code;
  $('#sauvegarde-actif').checked = actif;
  $('#btn-sauvegarde-code').hidden = !actif;
  let date = 0;
  try {
    date = Number(localStorage.getItem('sauvegardeDate')) || 0;
  } catch {}
  $('#sauvegarde-etat').textContent = !actif
    ? 'Réglages, jeux et optimisations gardés sur le serveur FPS Cagoule, chiffrés : lisibles seulement avec ton code.'
    : sauvegarde.erreur
      ? `Pas sauvegardé : ${sauvegarde.erreur}`
      : date
        ? `Sauvegardé ${depuisQuand(date)} · chiffré avec ton code`
        : 'Première sauvegarde en cours…';
  $('#sauvegarde-etat').classList.toggle('alerte-texte', actif && !!sauvegarde.erreur);
}

$('#sauvegarde-actif').addEventListener('change', async (e) => {
  if (e.target.checked) {
    if (!crypto?.subtle) {
      e.target.checked = false;
      return toast('Chiffrement indisponible sur ce PC.');
    }
    reglages.sauvegarde_code = codeSauvegardeLocal() || nouveauCode();
    memoriserLocal('sauvegardeCode', reglages.sauvegarde_code);
    await appel('reglages_set', { reglages });
    afficherSauvegarde();
    sauvegarderMaintenant(true);
    montrerCodeSauvegarde();
  } else {
    reglages.sauvegarde_code = null;
    memoriserLocal('sauvegardeCode', null);
    memoriserLocal('sauvegardeDate', null);
    memoriserLocal('sauvegardeEmpreinte', null);
    await appel('reglages_set', { reglages });
    afficherSauvegarde();
  }
});

async function montrerCodeSauvegarde() {
  const code = reglages.sauvegarde_code;
  const copier = () => navigator.clipboard.writeText(code).then(() => true, () => false);
  const copie = await copier();
  const encore = await confirmer(
    'Ton code de sauvegarde',
    `<div class="code-sauvegarde">${esc(code)}</div>
     <p class="discret">${copie ? 'Copié. ' : ''}Garde-le bien (Discord, notes…) : sur un autre PC, il récupère tes réglages, tes jeux et tes optimisations.</p>`,
    'Copier',
    { non: 'Fermer' }
  );
  if (encore && (await copier())) toast('Code copié');
}
$('#btn-sauvegarde-code').addEventListener('click', montrerCodeSauvegarde);
$('#btn-sauvegarde-restaurer').addEventListener('click', () => restaurerSauvegarde());

/** Cherche les sauvegardes d'un code, en fait choisir une et l'applique */
async function restaurerSauvegarde({ assistant: depuisAssistant = false, code = '' } = {}) {
  if (!crypto?.subtle) return toast('Chiffrement indisponible sur ce PC.');
  code = code || reglages?.sauvegarde_code || codeSauvegardeLocal();
  const assistantOuvert = !$('#assistant').hidden;
  if (assistantOuvert) $('#assistant').hidden = true;
  try {
    const ok = await confirmer(
      'Récupérer mes réglages',
      `<p>Ton code de sauvegarde :</p><input id="code-restaurer" class="code-sauvegarde-champ" value="${esc(code)}" placeholder="XXXX-XXXX-XXXX-XXXX" spellcheck="false" autocomplete="off">`,
      'Chercher'
    );
    if (!ok) return;
    code = formaterCode($('#code-restaurer').value);
    if (!codeValide(code)) return toast('Code incomplet : 16 lettres et chiffres.');
    toast('Recherche de ta sauvegarde…');
    const { id, cle } = await clesSauvegarde(code);
    const r = await invoke('sauvegarde_lire', { id });
    const versions = [];
    for (const v of r?.versions || []) {
      try {
        versions.push({ quand: v.quand, d: JSON.parse(await dechiffrer(cle, v.donnees)) });
      } catch {}
    }
    if (!versions.length) return toast('Aucune sauvegarde pour ce code.', 6000);
    const date = (ms) => new Date(ms).toLocaleString('fr-CH', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const choix = await confirmer(
      'Quelle sauvegarde ?',
      `<div class="choix-sauvegardes">${versions
        .map(
          (v, i) => `<label class="choix-sauvegarde"><input type="radio" name="version-sauvegarde" value="${i}" ${i === 0 ? 'checked' : ''}>
          <span><strong>${date(v.quand)}</strong><small class="discret">${v.d.profils?.length || 0} jeux · ${v.d.tweaks?.length || 0} optimisations</small></span></label>`
        )
        .join('')}</div>`,
      'Restaurer'
    );
    if (!choix) return;
    const d = versions[Number(document.querySelector('input[name="version-sauvegarde"]:checked')?.value) || 0].d;
    // Réglages et jeux
    Object.assign(reglages, d.reglages || {}, { sauvegarde_code: code, assistant_fait: depuisAssistant ? false : true });
    memoriserLocal('sauvegardeCode', code);
    await appel('reglages_set', { reglages });
    if (Array.isArray(d.profils) && d.profils.length) {
      profils = d.profils;
      await appel('profils_set', { profils });
      afficherProfils();
    }
    afficherReglages();
    appliquerMode();
    toast('Réglages récupérés');
    // Optimisations : celles qui ne sont pas encore actives ici (jamais les risquées)
    if (!tweaks.length) tweaks = await invoke('tweaks_liste').catch(() => []);
    const ids = (d.tweaks || []).filter((x) => tweaks.some((t) => t.id === x && t.disponible && !t.actif && t.niveau !== 'risque'));
    if (ids.length && !depuisAssistant) {
      const oui = await confirmer('Tes optimisations', `<p>${ids.length} optimisation${ids.length > 1 ? 's' : ''} de ta sauvegarde ${ids.length > 1 ? 'ne sont' : 'n\'est'} pas active${ids.length > 1 ? 's' : ''} sur ce PC.</p>`, 'Les activer', { non: 'Plus tard' });
      if (oui) await appliquerTweaks(ids);
    }
  } catch (err) {
    toast(String(err), 7000);
  } finally {
    if (assistantOuvert) $('#assistant').hidden = false;
  }
}

/** Au démarrage : réglages perdus (code connu de l'interface mais plus dans config.json), ou sauvegarde du jour */
async function verifierSauvegarde() {
  const local = codeSauvegardeLocal();
  if (!reglages.sauvegarde_code && local) {
    const oui = await confirmer('Réglages perdus ?', '<p>Tes réglages ont été remis à zéro. Les récupérer depuis ta sauvegarde ?</p>', 'Récupérer', { non: 'Non merci' });
    if (oui) return restaurerSauvegarde({ code: local });
    memoriserLocal('sauvegardeCode', null);
    return;
  }
  if (!reglages.sauvegarde_code) return;
  if (!local) memoriserLocal('sauvegardeCode', reglages.sauvegarde_code);
  let date = 0;
  try {
    date = Number(localStorage.getItem('sauvegardeDate')) || 0;
  } catch {}
  // Les optimisations changent aussi ailleurs que dans les réglages : un contrôle par jour
  if (Date.now() - date > 24 * 3600e3) sauvegarderMaintenant();
}


/* ---------- Recherche rapide (Ctrl+K) : pages, réglages, optimisations, jeux ---------- */
const sansAccents = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Mots qu'on tape souvent et qui ne sont pas dans les titres
const MOTS_PAGES = {
  accueil: 'score analyse tableau bord',
  jeux: 'boost profil priorite resolution etire lancer',
  r6: 'rainbow six siege tracker rang ranked kd duo stats.cc ctrl+x degats',
  clips: 'video enregistrer medal replay montage partage discord touche f8',
  fps: 'statistiques fps 1% low courbe sessions',
  trophees: 'succes medailles recompenses objectifs',
  optimisations: 'tweaks reglages windows boost',
  nettoyage: 'nettoyer fichiers temporaires desinstaller programmes espace disque',
  pilotes: 'drivers nvidia amd mise a jour',
  analyse: 'tests ping souris memoire ram bios dns',
  benchmark: 'performances score cpu gpu disque',
  ecrans: 'resolution hz frequence ecran couleurs vibrance gamma 4:3 etire',
  oc: 'overclocking overclock carte graphique gpu frequence memoire',
  reglages: 'parametres options sauvegarde code partager mise a jour demarrage windows',
};
// Index des éléments fixes de l'interface, pris avant que les listes dynamiques ne se remplissent
const indexFixe = [];
document.querySelectorAll('.page').forEach((page) => {
  const id = page.id.replace('page-', '');
  page.querySelectorAll('h2, h3, label.bascule, label.option-partie').forEach((el) => {
    if (el.closest('#r6-profil, #r6-saisons, #r6-historique, #r6-duos, #r6-resultats')) return;
    const titre = (el.matches('label') ? el.textContent : el.childNodes[0]?.textContent || el.textContent).replace(/\s+/g, ' ').trim();
    if (titre.length < 3 || titre.length > 70) return;
    indexFixe.push({ titre, page: id, el });
  });
});

function nomPage(id) {
  const b = document.querySelector(`nav button[data-page="${id}"] span`);
  return b ? b.textContent : id === 'reglages' ? 'Réglages' : id;
}

function entreesRecherche() {
  const pages = [...document.querySelectorAll('button[data-page]')]
    .filter((b) => getComputedStyle(b).display !== 'none' || b.id === 'btn-coin-reglages')
    .map((b) => ({ titre: nomPage(b.dataset.page), sous: 'Page', page: b.dataset.page, mots: MOTS_PAGES[b.dataset.page] || '', poids: 3 }));
  const fixes = indexFixe.map((x) => {
    const onglet = x.el.closest('.reglages-panneau')?.dataset.panneau;
    return { ...x, sous: onglet ? `Réglages · ${NOMS_ONGLETS_REGLAGES[onglet]}` : nomPage(x.page), poids: 2 };
  });
  const opti = tweaks
    .filter((t) => t.disponible)
    .map((t) => ({ titre: t.titre, sous: ['Optimisations', (CATEGORIES_OPTI.find(([c]) => c === t.categorie) || [])[1]].filter(Boolean).join(' · '), page: 'optimisations', tweak: t, mots: t.description, poids: 1 }));
  const jeux = profils.map((p) => ({ titre: p.nom, sous: 'Mes jeux', page: 'jeux', jeu: p.nom, poids: 1 }));
  return [...pages, ...fixes, ...opti, ...jeux];
}

const recherche = { resultats: [], choisi: 0 };

function chercherDans(texte) {
  const mots = sansAccents(texte).split(/\s+/).filter(Boolean);
  if (!mots.length) return entreesRecherche().filter((e) => e.sous === 'Page');
  const vus = new Set();
  return entreesRecherche()
    .map((e) => {
      const titre = sansAccents(e.titre), tout = `${titre} ${sansAccents(e.sous)} ${sansAccents(e.mots)}`;
      if (!mots.every((m) => tout.includes(m))) return null;
      // Le titre compte plus que les mots-clés ; le début du titre plus que le reste
      const score = e.poids + mots.reduce((s, m) => s + (titre.startsWith(m) ? 4 : titre.includes(m) ? 2 : sansAccents(e.mots).startsWith(m) ? 1 : 0), 0);
      return { ...e, score };
    })
    .filter((e) => e && !vus.has(e.titre + e.sous) && vus.add(e.titre + e.sous))
    .sort((a, b) => b.score - a.score)
    .slice(0, 9);
}

function afficherRecherche() {
  recherche.resultats = chercherDans($('#recherche-texte').value);
  recherche.choisi = Math.min(recherche.choisi, Math.max(0, recherche.resultats.length - 1));
  $('#recherche-resultats').innerHTML = recherche.resultats.length
    ? recherche.resultats
        .map((r, i) => {
          const icone = document.querySelector(`nav button[data-page="${r.page}"] svg, #btn-coin-reglages[data-page="${r.page}"] svg`)?.outerHTML || '';
          return `<li role="option" data-i="${i}" class="${i === recherche.choisi ? 'actif' : ''}" aria-selected="${i === recherche.choisi}">
          <span class="recherche-icone">${icone}</span><span class="recherche-titre">${esc(r.titre)}</span><small>${esc(r.sous)}</small></li>`;
        })
        .join('')
    : '<li class="vide">Rien trouvé</li>';
}

function ouvrirRecherche() {
  if (!$('#fenetre').hidden || !$('#assistant').hidden) return;
  $('#recherche').hidden = false;
  $('#recherche-texte').value = '';
  recherche.choisi = 0;
  afficherRecherche();
  $('#recherche-texte').focus();
  // Les optimisations ne sont chargées qu'en ouvrant leur page : on les charge pour la recherche
  if (!tweaks.length)
    invoke('tweaks_liste')
      .then((t) => {
        tweaks = t;
        if (!$('#recherche').hidden) afficherRecherche();
      })
      .catch(() => {});
}
const fermerRecherche = () => ($('#recherche').hidden = true);

/** Va au résultat : sa page, son onglet, puis le fait clignoter */
async function allerAuResultat(r) {
  fermerRecherche();
  if (!r) return;
  allerA(r.page);
  let el = r.el;
  if (r.tweak) {
    choisirCategorie(r.tweak.categorie);
    await chargerTweaks().catch(() => {});
    el = document.querySelector(`.tweak[data-id="${CSS.escape(r.tweak.id)}"]`);
  }
  if (r.jeu) {
    await new Promise((ok) => setTimeout(ok, 300));
    el = document.querySelector(`#grille-jeux .tuile-jeu[data-i="${profils.findIndex((p) => p.nom === r.jeu)}"], #page-jeux .tuile-jeu[data-i="${profils.findIndex((p) => p.nom === r.jeu)}"]`);
    const plie = el?.closest('details');
    if (plie) plie.open = true;
  }
  if (!el) return;
  const onglet = el.closest('.reglages-panneau')?.dataset.panneau;
  if (onglet) ouvrirReglages(onglet);
  requestAnimationFrame(() => {
    const cible = el.closest('.tweak, .tuile-jeu, label.bascule') || el.closest('.carte') || el;
    cible.scrollIntoView({ behavior: 'smooth', block: 'center' });
    cible.classList.remove('trouve');
    void cible.offsetWidth;
    cible.classList.add('trouve');
    setTimeout(() => cible.classList.remove('trouve'), 2200);
  });
}

$('#btn-recherche').addEventListener('click', ouvrirRecherche);
$('#recherche').addEventListener('click', (e) => {
  if (e.target.id === 'recherche') return fermerRecherche();
  const li = e.target.closest('li[data-i]');
  if (li) allerAuResultat(recherche.resultats[Number(li.dataset.i)]);
});
$('#recherche-texte').addEventListener('input', () => {
  recherche.choisi = 0;
  afficherRecherche();
});
$('#recherche-texte').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = recherche.resultats.length;
    if (n) recherche.choisi = (recherche.choisi + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
    afficherRecherche();
    document.querySelector('#recherche-resultats li.actif')?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    allerAuResultat(recherche.resultats[recherche.choisi]);
  } else if (e.key === 'Escape') fermerRecherche();
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if ($('#recherche').hidden) ouvrirRecherche();
    else fermerRecherche();
  }
});


/* ---------- Page Réglages : tout au même endroit, en onglets ---------- */
const NOMS_ONGLETS_REGLAGES = { general: 'Général', parties: 'En jeu', clips: 'Clips', r6: 'Rainbow Six', sauvegarde: 'Sauvegarde' };
let ongletReglages = 'general';
try {
  if (NOMS_ONGLETS_REGLAGES[localStorage.getItem('ongletReglages')]) ongletReglages = localStorage.getItem('ongletReglages');
} catch {}

function montrerOngletReglages() {
  document.querySelectorAll('[data-onglet-reglages]').forEach((b) => {
    const actif = b.dataset.ongletReglages === ongletReglages;
    b.classList.toggle('actif', actif);
    b.setAttribute('aria-selected', String(actif));
  });
  document.querySelectorAll('.reglages-panneau').forEach((p) => (p.hidden = p.dataset.panneau !== ongletReglages));
}
montrerOngletReglages();

/** Ce que chaque onglet doit charger quand il s'affiche */
function chargerOngletReglages() {
  if (ongletReglages === 'parties') chargerChoixFermer().catch(() => {});
  if (ongletReglages === 'clips') chargerClips();
  if (ongletReglages === 'sauvegarde' || ongletReglages === 'r6') afficherReglages();
}

function choisirOngletReglages(onglet) {
  ongletReglages = onglet;
  memoriserLocal('ongletReglages', onglet);
  montrerOngletReglages();
  chargerOngletReglages();
}

/** Ouvre la page Réglages sur un onglet (boutons « Réglages » des pages Jeux, Clips, Rainbow Six) */
function ouvrirReglages(onglet) {
  ongletReglages = onglet;
  memoriserLocal('ongletReglages', onglet);
  montrerOngletReglages();
  if (!$('#page-reglages').classList.contains('actif')) allerA('reglages');
  else chargerOngletReglages();
}

document.querySelectorAll('[data-onglet-reglages]').forEach((b) => b.addEventListener('click', () => choisirOngletReglages(b.dataset.ongletReglages)));
// La roue dentée ouvre l'onglet de la page où l'on est (Clips, Rainbow Six, Mes jeux)
const ONGLET_DE_PAGE = { clips: 'clips', r6: 'r6', jeux: 'parties', ecrans: 'parties' };
document.addEventListener(
  'click',
  (e) => {
    if (!e.target.closest('#btn-coin-reglages')) return;
    const page = document.querySelector('.page.actif')?.id.replace('page-', '');
    if (ONGLET_DE_PAGE[page]) {
      ongletReglages = ONGLET_DE_PAGE[page];
      memoriserLocal('ongletReglages', ongletReglages);
      montrerOngletReglages();
    }
  },
  true
);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-vers-reglages]');
  if (b) ouvrirReglages(b.dataset.versReglages);
});
