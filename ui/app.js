import { lignesSuivi, rediger, suivi } from './diagnostic.js';
import { resumerSemaine, dessinerSemaineCarte } from './carte-semaine.js';
import { creerEcran3d } from './ecran3d.js';
import { exigencesAntitriche, evaluer, cableLent, jeuxLents, barEteint, carteBar, microcodeManquant, trierMasques } from './evaluer.js';
import { creerPc3d, materiel3d } from './pc3d.js';
import { remplissage } from './remplissage.js';
import { nouveautesManquees, trierNouveautes } from './nouveautes.js';
import { creerGlobe3d } from './globe3d.js';
import { creerTrajet3d } from './trajet3d.js';
import { monterCoupures } from './coupures-carte.js';
import { chemin } from './chemin.js';
import { conseilFatigue, fatigue } from './fatigue.js';
import { conseilsUsb, nomUsb, ranger, vitesse } from './usb.js';
import { chargeCoeur, creerPuce3d } from './puce3d.js';
import { creerSsd3d, reunir } from './ssd3d.js';
import { creerMemoire3d } from './memoire3d.js';
import { creerUsb3d } from './usb3d.js';
import { bande, conseilWifi, signal } from './wifi.js';
import { duree as dureeBlocage, juger as jugerPilotes } from './coupures.js';
import { creerChemin3d } from './chemin3d.js';
import { analyser as analyserTrajet, minimum, verdict as verdictTrajet, zones as zonesTrajet } from './trajet.js';
import { monterVisee } from './visee-carte.js';
import { monterClavier } from './clavier-carte.js';
import { monterEcoute } from './ecoute-carte.js';
import { monterMicro } from './micro-carte.js';
import { monterManette } from './manette-carte.js';
import { monterBancs } from './bancs.js';
import { dormeurs } from './dormeurs.js';
import { remiseAZero, vuJusqua } from './remise-zero.js';
import { comparerPilotes } from './pilotes-fps.js';
import { plusChaud } from './poussiere.js';
import { monterEndurance } from './endurance-carte.js';
import { monterPlace } from './place-fenetre.js';
import { monterTelephone } from './telephone.js';
import { fpsParJeu } from './duel.js';
import { monterExtinction } from './extinction.js';
import { monterTourne } from './tourne-fenetre.js';
import { monterDuel } from './duel-fenetre.js';
import { conseilAstuces, monterAstuces } from './astuces.js';
import { creerSouvenirs } from './souvenir.js';
import { creerReacteur3d } from './reacteur3d.js';
import { monterReparer } from './reparer.js';
import { creerNeige } from './neige.js';
import { visiter } from './visite.js';
import { classer } from './recherche.js';
import { ouvrirDecollage } from './decollage.js';
import { REGIONS, classerRegions, depart } from './regions.js';
import { jugerLatence } from './latence.js';
import { apresRemise, sautes } from './sautes.js';
import { ouvrirSceneBoost } from './scene-boost.js';
import { debit as debitDisque, fichesPc, resteDisque, taille as tailleDisque } from './composants.js';
import { CHOIX, COULEURS, configurer, phraseDetection } from './monpc.js';
import { adversaires, comparerParties, differences, etirer } from './comparer.js';
import { conseilAchat } from './achat.js';
import { conseilLimite } from './limitefps.js';
import { lireTechnos } from './technos.js';
import { choix as choixPieces, parDefaut, simuler } from './simuler.js';
import { jugerCharge } from './charge.js';
import { avisSouris, cmParTour, convertir, frequenceSouris, JEUX_SENSI } from './souris.js';
import { dessinerConfig, resumerConfig } from './carte-config.js';
import { baisse, installes } from './baisse.js';
import { SYMPTOMES, depanner } from './depanner.js';
import { fluidite, premiereDepuis, ramPleine } from './bilan.js';
import { expliquerModule } from './plantages.js';
import { nomProgramme } from './noms.js';
import { fautif, nomReseau, phraseTelecharge } from './debits.js';
import { creerTemps } from './temps-fenetre.js';
import { jugerPret } from './pret.js';
import { anneeARaconter } from './annee.js';
import { dessinerAnnee, monterAnnee } from './annee-fenetre.js';
import { comparables, ecart as ecartFps, effets } from './effet.js';
import { NIVEAUX, calculer, comparer } from './trophees.js';
import { creerCubes3d } from './cubes3d.js';
import { choisirParties, creerRelief3d } from './relief3d.js';
import { creerTrophees3d } from './trophees3d.js';
import { testerGpu, preparerStabilite, references, testerStabilite } from './benchmark-gpu.js';

const { invoke } = window.__TAURI__.core;
// À changer si une lecture gardée change de forme
const souvenirs = creerSouvenirs(localStorage, '1');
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

/** Une lecture a échoué : la page ne reste pas sur « Chargement… ». Une liste encore en route remplacera ce texte. */
function attenteFinie() {
  for (const x of document.querySelectorAll('.page.actif .discret')) if (/^(Chargement|Analyse de ton PC)…$/.test(x.textContent.trim())) x.textContent = 'Pas de réponse de Windows. Rouvre cette page pour réessayer.';
}
// Même chose pour les lectures sans message d'erreur
addEventListener('unhandledrejection', attenteFinie);

async function appel(cmd, args, bouton) {
  bouton?.classList.add('chargement');
  try {
    return await invoke(cmd, args);
  } catch (e) {
    toast(`Erreur : ${e}`, 7000);
    attenteFinie();
    throw e;
  } finally {
    bouton?.classList.remove('chargement');
  }
}

// L'app en arrière-plan : les animations de décor s'arrêtent
const sommeil = () => document.documentElement.classList.toggle('endormi', document.hidden || !document.hasFocus());
for (const e of ['focus', 'blur']) addEventListener(e, sommeil);
document.addEventListener('visibilitychange', sommeil);

// Navigation : quelques grandes parties dans le menu, leurs pages en onglets dans l'en-tête
const groupeDe = (page) => document.querySelector(`.onglets-page button[data-page="${page}"]`)?.closest('.onglets-page');
/** Toutes les pages, dans l'ordre du menu puis des onglets */
const ordrePages = () => [...document.querySelectorAll('nav button')].flatMap((n) => (n.dataset.groupe ? [...document.querySelectorAll(`.onglets-page[data-groupe="${n.dataset.groupe}"] button`)].map((x) => x.dataset.page) : [n.dataset.page]));
/** Dernier onglet ouvert de chaque partie : on y revient en cliquant dans le menu */
const dernierOnglet = {};
function placerOnglets(page) {
  const barre = groupeDe(page), entete = $(`#page-${page} > header`);
  document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('actif', barre ? x.dataset.groupe === barre.dataset.groupe : x.dataset.page === page));
  if (!barre) return;
  dernierOnglet[barre.dataset.groupe] = page;
  const focus = barre.contains(document.activeElement);
  if (barre.parentElement !== entete) entete.prepend(barre);
  barre.querySelectorAll('button').forEach((x) => {
    const ici = x.dataset.page === page;
    x.setAttribute('aria-selected', String(ici));
    x.tabIndex = ici ? 0 : -1;
    if (ici && focus) x.focus({ preventScroll: true });
  });
}
document.querySelectorAll('nav button[data-groupe]').forEach((b) => b.addEventListener('click', () => {
  allerA(dernierOnglet[b.dataset.groupe] || document.querySelector(`.onglets-page[data-groupe="${b.dataset.groupe}"] button`).dataset.page);
}));
document.querySelectorAll('.onglets-page').forEach((barre) => barre.addEventListener('keydown', (e) => {
  const pas = { ArrowRight: 1, ArrowLeft: -1 }[e.key], l = [...barre.querySelectorAll('button')], i = l.indexOf(document.activeElement);
  if (!pas || i < 0) return;
  e.preventDefault();
  l[(i + pas + l.length) % l.length].click();
}));
document.querySelectorAll('button[data-page]').forEach((b) =>
  b.addEventListener('click', () => {
    const avant = document.querySelector('.page.actif')?.id.slice(5), page = $(`#page-${b.dataset.page}`), ordre = ordrePages();
    // Les blocs arrivent du côté où l'on va ; même partie : seuls les blocs bougent, pas les onglets
    page.style.setProperty('--sens', Math.sign(ordre.indexOf(b.dataset.page) - ordre.indexOf(avant)) || 0);
    document.querySelectorAll('button[data-page], .page').forEach((e) => e.classList.remove('actif'));
    b.classList.add('actif');
    page.classList.toggle('meme-partie', !!avant && avant !== b.dataset.page && !!groupeDe(avant) && groupeDe(avant) === groupeDe(b.dataset.page));
    page.classList.add('actif');
    placerOnglets(b.dataset.page);
    $('main').scrollTop = 0;
    afficherPc3d(derniereAnalyse);
    if (b.dataset.page === 'accueil') chargerTableau();
    if (b.dataset.page === 'optimisations') {
      chargerTweaks();
      chargerDemarrage(true);
    }
    if (b.dataset.page === 'tests') chargerCartes(true);
    if (b.dataset.page === 'analyse') {
      chargerMemoire(true);
      chargerBios();
      lireDemarrage();
      chargerUsb();
      afficherAchat();
    }
    if (b.dataset.page === 'jeux') chargerStatsCarrousel();
    if (b.dataset.page === 'benchmark') chargerBenchmarks();
    if (b.dataset.page === 'oc') {
      chargerOc();
      chargerProcesseur(true);
    }
    if (b.dataset.page === 'nettoyage') {
      if (!nettoyage) analyserNettoyage();
      afficherNettoyageAuto();
      if (!espaceLu) afficherEspace();
      chargerProgrammes(true);
      chargerApplis(true);
    }
    if (b.dataset.page === 'ecrans') chargerEcrans();
    if (b.dataset.page === 'pilotes') { chargerPilotes(true); afficherPilotesFps(); }
    if (b.dataset.page === 'fps') chargerSessions();
    if (b.dataset.page === 'trophees') chargerTrophees(); else fermerTrophees();
    if (b.dataset.page === 'tests') bancs.ouvrir(); else bancs.fermer();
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
  document.querySelectorAll('nav button').forEach((b) => (b.title = reduit ? b.querySelector('span')?.textContent || '' : ''));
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
  $('#depannage').hidden = true;
  document.querySelector(`button[data-page="${page}"]`).click();
}

/* ---------- Analyse et score ---------- */

function memoriserAnalyse(info) {
  // Un seul disque, une seule barrette… : toujours une liste
  for (const k of ['gpus', 'ram', 'disques', 'volumes']) if (info[k] != null) info[k] = [].concat(info[k]);
  derniereAnalyse = info;
  try { localStorage.setItem('analyse', JSON.stringify(info)); } catch {}
}

/** Matériel et Windows arrivent tout de suite ; la santé des disques, plus lente, complète ensuite. Entre-temps, celle d'avant reste affichée */
async function relireAnalyse() {
  const info = await invoke('analyser'), { disques, lecteurSysteme, typeDisqueSysteme } = derniereAnalyse || {};
  memoriserAnalyse({ disques, lecteurSysteme, typeDisqueSysteme, ...info });
  invoke('analyser_disques').then((d) => { memoriserAnalyse({ ...derniereAnalyse, ...d }); afficherMateriel(); afficherScore(); }).catch(() => {});
}

let extraAnalyse = {};
/** Fréquences des écrans pour le score, sans leurs dizaines de résolutions */
const noterEcrans = (l) => { if (l?.length) extraAnalyse.ecrans = l.map((e) => ({ nom: e.nom, principal: e.principal, hz: e.hz, frequences: e.frequences })); };
let scoreAffiche = 0;
let analyseEnCours = false;
let nettoyageAnalyse = null;
let jeuxAnalyse = null;
const astuces = monterAstuces({ $, esc, invoke, toast, change: () => afficherScore() });

/** Ce que l'analyse complète ajoute au score (voir evaluer.js) */
function calculerExtra() {
  const ex = { ...extraAnalyse };
  ex.surBatterie = !!etat.alimentation?.sur_batterie;
  ex.economiseur = !!etat.alimentation?.economiseur;
  ex.portable = !!etat.alimentation?.portable;
  if (tweaks.length) {
    ex.recommandeesInactives = tweaks.filter((t) => t.disponible && !t.actif && !t.attente && t.niveau === 'recommande').length;
    ex.attente = tweaks.filter((t) => t.attente).length;
  }
  if (astuces.liste()) ex.astuces = conseilAstuces(astuces.liste());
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
  usb: ['Voir', 'usb'],
  ecrans: ['Régler', 'ecrans'],
  astuces: ['Réparer', 'astuces'],
};

/* Optimisations remises à zéro par Windows ou un pilote */
const sautesIgnores = () => {
  try { return JSON.parse(localStorage.getItem('sautesIgnores')) || []; } catch { return []; }
};

function afficherSautes() {
  const l = sautes(tweaks, sautesIgnores()), n = l.length;
  $('#carte-sautes').hidden = !n;
  if (!n) return;
  $('#sautes-titre').textContent = `${n} optimisation${n > 1 ? 's ont' : ' a'} sauté`;
  $('#sautes-liste').textContent = `${l.slice(0, 3).map((t) => t.titre).join(', ')}${n > 3 ? ` et ${n - 3} autre${n > 4 ? 's' : ''}` : ''}. Ça arrive après une mise à jour de Windows ou d'un pilote.`;
  $('#carte-sautes').title = l.map((t) => t.titre).join('\n');
}
$('#btn-sautes').addEventListener('click', async (e) => {
  const l = sautes(tweaks, sautesIgnores()), ids = l.map((t) => t.id);
  if (l.length < 3) await appliquerTweaks(ids, e.currentTarget);
  else await boosterEnScene(l, 'Remettre mes optimisations');
  localStorage.setItem('sautesIgnores', JSON.stringify(apresRemise(sautesIgnores(), ids, tweaks)));
  afficherSautes();
});
$('#btn-sautes-ignorer').addEventListener('click', () => {
  localStorage.setItem('sautesIgnores', JSON.stringify([...new Set([...sautesIgnores(), ...sautes(tweaks).map((t) => t.id)])]));
  afficherSautes();
});

/** Conseils que l'utilisateur ne veut plus voir : { id: gravité } */
const conseilsMasques = () => {
  try { return JSON.parse(localStorage.getItem('conseilsMasques')) || {}; } catch { return {}; }
};
function afficherScore() {
  afficherSautes();
  if (!derniereAnalyse) return;
  const info = demarrage ? { ...derniereAnalyse, demarrage: demarrage.filter((p) => p.actif) } : derniereAnalyse;
  const { score, problemes: tous } = evaluer(info, { planPerso: [etat.plan_perso, etat.plan_max], extra: calculerExtra() });
  const { visibles: problemes, caches } = trierMasques(tous, conseilsMasques());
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

  $('#problemes').innerHTML = problemes.length
    ? problemes
        .map((p, i) => {
          const bouton = boutonCorrectif(p.correctif);
          const croix = `<button class="masquer" data-masquer="${esc(p.id)}" data-gravite="${p.gravite}" title="Masquer ce conseil" aria-label="Masquer : ${esc(p.titre)}">×</button>`;
          // Rien à cliquer : la marche à suivre se déplie
          if (!bouton && p.detail) return `<li class="probleme" style="animation-delay:${i * 40}ms"><span class="point ${p.gravite}"></span><div><strong>${esc(p.titre)}</strong><p class="discret" hidden>${esc(p.detail)}</p></div><button class="petit" data-expliquer aria-expanded="false">Comment faire ?</button>${croix}</li>`;
          return `<li class="probleme" style="animation-delay:${i * 40}ms" title="${esc(p.detail)}"><span class="point ${p.gravite}"></span><div><strong>${esc(p.titre)}</strong></div>${bouton || '<i></i>'}${croix}</li>`;
        })
        .join('')
    : `<li class="ok">${caches.length ? 'Rien d\'autre à corriger' : 'Rien à corriger'}</li>`;
  if (caches.length) $('#problemes').insertAdjacentHTML('beforeend', `<li class="caches" title="${esc(caches.map((p) => p.titre).join('\n'))}">${caches.length} conseil${caches.length > 1 ? 's' : ''} masqué${caches.length > 1 ? 's' : ''}<button class="petit discret-btn" data-reafficher>Réafficher</button></li>`);
  $('#btn-tout-corriger').hidden = !correctifsAuto(problemes).length;
  afficherMateriel();
}

function boutonCorrectif(correctif) {
  const b = BOUTONS_CORRECTIF[correctif];
  if (b) return `<button class="petit ${['nettoyer', 'optimiser', 'msconfig', 'redemarrer'].includes(b[1]) ? 'principal' : ''}" data-action="${b[1]}">${b[0]}</button>`;
  return correctif && (!tweaks.length || tweaks.some((t) => t.id === correctif)) ? `<button class="petit principal" data-tweak="${esc(correctif)}">Corriger</button>` : '';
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

async function cliquerCorrectif(e) {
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
      await relireAnalyse();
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
    else if (action === 'usb') { allerA('analyse'); return defilerVers('#carte-usb'); }
    else if (action === 'pilotes') return allerA('pilotes');
    else if (action === 'ecrans') return allerA('ecrans');
    else if (action === 'astuces') { allerA('optimisations'); return defilerVers('#carte-astuces'); }
    else if (action === 'bios') {
      allerA('analyse');
      return setTimeout(() => $('#carte-bios').scrollIntoView({ behavior: 'smooth' }), 150);
    }
    else if (b.dataset.tweak) {
      await appliquerTweaks([b.dataset.tweak], b);
      await relireAnalyse();
    }
  } catch {}
  afficherScore();
}
$('#problemes').addEventListener('click', (e) => {
  const m = e.target.closest('[data-masquer]');
  if (m || e.target.closest('[data-reafficher]')) {
    try { localStorage.setItem('conseilsMasques', JSON.stringify(m ? { ...conseilsMasques(), [m.dataset.masquer]: m.dataset.gravite } : {})); } catch { /* plein */ }
    return afficherScore();
  }
  const b = e.target.closest('[data-expliquer]');
  if (!b) return cliquerCorrectif(e);
  const p = b.closest('li').querySelector('p');
  p.hidden = !p.hidden;
  b.setAttribute('aria-expanded', String(!p.hidden));
  b.textContent = p.hidden ? 'Comment faire ?' : 'Fermer';
});

/* ---------- « J'ai un problème » : du symptôme à la cause, avec le bouton qui corrige ---------- */
const depannage = { symptome: null, causes: [] };
function ouvrirDepannage() {
  depannage.symptome = null;
  $('#dep-titre').textContent = 'Qu\'est-ce qui t\'embête ?';
  $('#dep-retour').hidden = true;
  $('#dep-contenu').innerHTML = `<div class="dep-choix">${SYMPTOMES.map((x) => `<button data-symptome="${x.id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${x.icone}"/></svg>${esc(x.titre)}</button>`).join('')}</div>`;
  $('#depannage').hidden = false;
  $('#dep-contenu button').focus();
}
/** Certaines cartes n'existent qu'une fois leur page chargée : on les attend un peu */
function defilerVers(cible, essais = 12) {
  const el = $(cible);
  if (el?.offsetParent) el.scrollIntoView({ behavior: calme() ? 'auto' : 'smooth', block: 'center' });
  else if (essais) setTimeout(() => defilerVers(cible, essais - 1), 200);
}
async function montrerCauses(symptome) {
  depannage.symptome = symptome;
  $('#dep-titre').textContent = SYMPTOMES.find((x) => x.id === symptome).titre;
  $('#dep-retour').hidden = false;
  if (!$('#dep-contenu .dep-causes')) $('#dep-contenu').innerHTML = '<div class="dep-scan"><i></i><p class="discret">Je regarde ton PC et tes dernières parties…</p></div>';
  const [plantages, sessions, journal, direct] = await Promise.all([symptome === 'plante' ? invoke('plantages_lire').catch(() => null) : [], invoke('sessions').catch(() => []), invoke('changements').catch(() => []), symptome === 'chaleur' ? invoke('pc_direct').catch(() => null) : null, tweaks.length ? null : invoke('tweaks_liste').then((t) => { tweaks = t; }).catch(() => {})]);
  const problemes = derniereAnalyse ? evaluer(demarrage ? { ...derniereAnalyse, demarrage: demarrage.filter((p) => p.actif) } : derniereAnalyse, { extra: calculerExtra() }).problemes : [];
  if (depannage.symptome !== symptome) return;
  const { parties, causes } = depanner(symptome, { astuces: astuces.liste(), hz: hzEcran(), essais: bancs.resultats(), sessions, problemes, tweaks, reglages, baisse: baisse(sessions, journal), nomProgramme, tempCpu: direct?.detail?.cpu?.temp, plantages: { evenements: plantages || [], jeux: profils } });
  depannage.causes = causes;
  const bouton = (a, i) => !a ? '' : a.genre === 'probleme' ? boutonCorrectif(a.correctif)
    : `<button class="petit ${a.genre === 'page' ? '' : 'principal'}" data-cause="${i}">${{ tweaks: 'Activer', fond: 'Passer après le jeu', reglage: a.eteindre ? 'Éteindre' : 'Activer', page: 'Voir' }[a.genre]}</button>`;
  const rien = !plantages ? '<p class="discret dep-rien">Les journaux de Windows n\'ont pas pu être lus.</p>'
    : `<p class="ok dep-rien">${symptome === 'plante' ? 'Windows n\'a noté aucun plantage en 30 jours.' : 'Rien d\'anormal dans tes mesures.'}</p>`;
  $('#dep-contenu').innerHTML = causes.length
    ? `${symptome === 'plante' && !causes.some((c) => c.sur) ? rien : ''}<ul class="dep-causes">${causes.map((c, i) => `<li class="${c.sur ? 'sur' : ''}" style="animation-delay:${i * 60}ms"><div><strong>${esc(c.titre)}</strong><p>${esc(c.texte)}</p></div>${bouton(c.action, i)}</li>`).join('')}</ul>${parties ? `<p class="discret dep-base">D'après ${parties > 1 ? `tes ${parties} dernières parties` : 'ta dernière partie'} et l'état de ton PC.</p>` : ''}`
    : rien;
}

/* Prêt à jouer ? */
const PRET_ATTENTE = ['Connexion', 'Téléchargements', 'Programmes ouverts', 'Mémoire libre', 'Écran', 'Carte graphique'];
const pret = { points: [], tour: 0 };
/** Une réponse avant `ms`, ou une erreur : jamais d'attente sans fin */
const auPlus = (ms, promesse) => Promise.race([promesse, new Promise((_, non) => setTimeout(() => non('Windows met trop de temps à répondre. Réessaie dans un instant.'), ms))]);
async function verifierPret() {
  const tour = ++pret.tour, liste = $('#pret-liste');
  $('#pret').hidden = false;
  $('#pret-titre').textContent = 'Vérification…';
  $('#pret-encore').disabled = true;
  liste.innerHTML = PRET_ATTENTE.map((n) => `<li class="attente"><i></i><div><strong>${n}</strong></div></li>`).join('');
  let j;
  try {
    j = jugerPret(await auPlus(20000, invoke('pret_a_jouer')), nomProgramme);
  } catch (err) {
    if (tour !== pret.tour) return;
    $('#pret-titre').textContent = 'La vérification n\'a pas marché';
    liste.innerHTML = `<li class="mauvais"><i></i><div><p>${esc(String(err))}</p></div></li>`;
    $('#pret-encore').disabled = false;
    return;
  }
  // Fenêtre fermée ou relancée entre-temps
  if (tour !== pret.tour) return;
  pret.points = j.points;
  liste.innerHTML = j.points.map((p, i) => `<li class="${p.etat}" style="--i:${i}"><i></i><div><strong>${esc(p.nom)}</strong>${p.texte ? `<p>${esc(p.texte)}</p>` : ''}</div><b>${esc(p.valeur)}</b>${p.action ? `<button class="petit" data-pret="${i}">${p.action.genre === 'fermer' ? 'Fermer' : 'Voir'}</button>` : ''}</li>`).join('');
  const n = j.points.filter((p) => p.etat !== 'ok').length;
  $('#pret-titre').textContent = j.verdict === 'ok' ? 'Tout est bon. Bonne partie !' : `${n} chose${n > 1 ? 's' : ''} à régler avant de jouer`;
  $('#pret-encore').disabled = false;
}
const fermerPret = () => { pret.tour++; $('#pret').hidden = true; $('#btn-pret').focus(); };
$('#btn-pret').addEventListener('click', verifierPret);
$('#pret-encore').addEventListener('click', verifierPret);
$('#pret-fermer').addEventListener('click', fermerPret);
$('#pret').addEventListener('click', (e) => e.target.id === 'pret' && fermerPret());
document.addEventListener('keydown', (e) => e.key === 'Escape' && !$('#pret').hidden && $('#fenetre').hidden && fermerPret());
$('#pret-liste').addEventListener('click', async (e) => {
  const a = pret.points[e.target.closest('[data-pret]')?.dataset.pret]?.action;
  if (!a) return;
  if (a.genre === 'page') { fermerPret(); return allerA(a.page); }
  if (!(await confirmer(`Fermer ${a.nom}`, `<p>Toutes les fenêtres de ${esc(a.nom)} vont être fermées. Enregistre ce qui doit l'être avant.</p>`, 'Fermer'))) return;
  try {
    await appel('fermer_programme', { nom: a.programme }, e.target);
    verifierPret();
  } catch { /* « appel » a déjà affiché l'erreur */ }
});
$('#btn-probleme').addEventListener('click', ouvrirDepannage);
$('#dep-retour').addEventListener('click', ouvrirDepannage);
const fermerDepannage = () => { $('#depannage').hidden = true; $('#btn-probleme').focus(); };
$('#dep-fermer').addEventListener('click', fermerDepannage);
$('#depannage').addEventListener('click', (e) => e.target.id === 'depannage' && fermerDepannage());
document.addEventListener('keydown', (e) => e.key === 'Escape' && !$('#depannage').hidden && $('#fenetre').hidden && fermerDepannage());
$('#dep-contenu').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.symptome) return montrerCauses(b.dataset.symptome);
  if (!b.dataset.cause) await cliquerCorrectif(e);
  else {
    const a = depannage.causes[b.dataset.cause].action;
    if (a.genre === 'page') {
      allerA(a.page);
      if ($(a.cible)) bancs.pour($(a.cible));
      return void (a.cible && setTimeout(() => defilerVers(a.cible), 200));
    }
    if (a.genre === 'tweaks') await appliquerTweaks(a.ids, b).catch(() => {});
    else if (a.genre === 'reglage') $(`#${a.id}`).click();
    else if (a.genre === 'fond') ralentirEnJeu(a.nom);
  }
  if (!$('#depannage').hidden && depannage.symptome) montrerCauses(depannage.symptome);
});

$('#btn-tout-corriger').addEventListener('click', async (e) => {
  const info = demarrage ? { ...derniereAnalyse, demarrage: demarrage.filter((p) => p.actif) } : derniereAnalyse;
  const liste = correctifsAuto(trierMasques(evaluer(info, { planPerso: [etat.plan_perso, etat.plan_max], extra: extraAnalyse }).problemes, conseilsMasques()).visibles);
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
  ['analyser_disques', 'Santé des disques'],
  ['tweaks_liste', 'Optimisations'],
  ['astuces_lire', 'Mauvaises astuces'],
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
  const prises = auPlus(20000, invoke('usb_lire')).catch(() => null);
  const disques = auPlus(20000, invoke('disques_rapides')).catch(() => null), direct = auPlus(20000, invoke('pc_direct')).catch(() => null), listeEcrans = auPlus(20000, invoke('ecrans_liste')).catch(() => null), infosBios = auPlus(20000, lireBios()).catch(() => null), rates = [];
  try {
    const [info, sante, t, mauvais, n, d, a, j] = await Promise.all(
      ETAPES.map(([cmd], i) =>
        // Une étape muette ne bloque pas les autres : sans réponse en une minute, elle compte comme ratée
        auPlus(60000, invoke(cmd))
          .then((r) => {
            lignes[i].classList.add('fait');
            return r;
          })
          .catch(() => {
            lignes[i].classList.add('echec');
            rates.push(ETAPES[i][1]);
            return null;
          })
      )
    );
    if (rates.length) toast(`Windows n'a pas répondu pour : ${rates.join(', ').toLowerCase()}`, 6000);
    if (info || (sante && derniereAnalyse)) memoriserAnalyse({ ...derniereAnalyse, ...info, ...sante });
    if (t) tweaks = t;
    if (mauvais) astuces.recevoir(mauvais);
    if (d) demarrage = d;
    if (n) nettoyageAnalyse = n;
    if (a) applis = a;
    if (j) jeuxAnalyse = j;
    extraAnalyse.jeuxLents = jeuxLents(await disques);
    noterEcrans(await listeEcrans);
    extraAnalyse.usb = await prises;
    const ib = await infosBios;
    if (ib) extraAnalyse.bios = { gpu: ib.gpu, barMo: ib.barMo, cpu: ib.cpu, biosDate: ib.biosDate };
    extraAnalyse.lignesPcie = (await direct)?.detail?.gpu?.lignes ?? null;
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
    `<div class="carte"><h2>Windows</h2>${ligne('Version', a.os?.nom && `${a.os.nom}${a.os.build ? ` (build ${a.os.build})` : ''}`)}${ligne("Plan d'alimentation", a.plan?.nom)}${ligne('Allumé depuis', a.os?.joursAllume != null && `${a.os.joursAllume} jour${a.os.joursAllume > 1 ? 's' : ''}`)}${ligne('Isolation du noyau', Number(a.vbs) === 2 ? 'Active' : 'Inactive')}</div>`,
    carteDemarrage(a),
  ];
  const en3d = afficherPc3d(a);
  // Avec le PC en 3D, les fiches des composants sont à côté de la scène
  $('#materiel').innerHTML = (en3d ? cartes.slice(-2) : cartes).join('');
  $('#materiel').classList.toggle('duo', en3d);
  if (en3d && $('#page-analyse').classList.contains('actif')) completerAnalyse();
}

/** Ce qui se lance avec Windows, en bref : durée du démarrage et programmes les plus lourds */
function carteDemarrage(a) {
  const l = (demarrage || a.demarrage || []).filter((p) => p.actif !== false), lourds = l.filter((p) => p.memoire).sort((x, y) => y.memoire - x.memoire);
  const dernier = dureesDemarrage?.demarrages.at(-1), max = lourds[0]?.memoire || 1, total = lourds.reduce((t, p) => t + p.memoire, 0);
  return `<div class="carte carte-dem"><div class="tb-titre"><h2>Démarrage de Windows</h2><button class="petit" data-aller-demarrage>Gérer</button></div>
    <div class="dem-chiffres">${dernier ? `<div><strong>${nf(dernier.total)} s</strong><small>dernier démarrage mesuré</small></div>` : ''}<div><strong>${l.length}</strong><small>programme${l.length > 1 ? 's' : ''} lancé${l.length > 1 ? 's' : ''}</small></div>${total ? `<div><strong>${texteMemoire(total)}</strong><small>de mémoire prise</small></div>` : ''}</div>
    ${lourds.slice(0, 4).map((p) => `<div class="dem-ligne"><span>${esc(p.nom.replace(/\.lnk$/i, ''))}</span><i style="--part:${(p.memoire / max).toFixed(3)}"></i><b>${texteMemoire(p.memoire)}</b></div>`).join('')}</div>`;
}
let demarrageLu = false;
/** Mesures lues une fois, à la première ouverture de la page Analyse */
async function lireDemarrage() {
  if (demarrageLu) return;
  demarrageLu = true;
  demarrage ??= await invoke('demarrage_liste').catch(() => null);
  dureesDemarrage ??= await invoke('demarrage_durees').catch(() => null);
  const carte = $('#materiel .carte-dem');
  if (carte) carte.outerHTML = carteDemarrage(derniereAnalyse || {});
}
$('#materiel').addEventListener('click', (e) => {
  if (!e.target.closest('[data-aller-demarrage]')) return;
  allerA('optimisations');
  choisirCategorie('demarrage');
});

/* Quelle pièce changer en premier, d'après les vraies parties */
const ACHATS = {
  rien: ['Aucune', 'Tes jeux remplissent déjà ton écran. Garde ton argent.'],
  equilibre: ['Aucune en particulier', 'Selon le jeu, c\'est ton processeur ou ta carte graphique qui limite : changer une seule pièce n\'aiderait que certains jeux.'],
  plafond: ['Aucune : enlève la limite de FPS', 'Une limite bloque tes FPS. Regarde dans le jeu et dans le pilote, c\'est gratuit.'],
  chaleur: ['Aucune : refroidis ta carte graphique', 'Elle ralentit parce qu\'elle chauffe. Nettoie la poussière et ajoute de l\'air avant d\'acheter.'],
  gpu: ['Ta carte graphique', 'C\'est elle qui limite. Avant d\'acheter, essaie de baisser les graphismes.'],
  vram: ['Ta carte graphique', 'Sa mémoire est pleine : prends-en une avec plus de mémoire vidéo. En attendant, baisse les textures.'],
  cpu: ['Ton processeur', 'C\'est lui qui limite. Une nouvelle carte graphique ne changerait presque rien.'],
  'ram-pleine': ['Ta mémoire vive', 'Elle est pleine pendant tes parties, et ça fait saccader. Essaie d\'abord de fermer ton navigateur. Sinon, ajoute de la mémoire.'],
  ram: ['Ta mémoire', 'Tu n\'as qu\'une barrette. Une deuxième identique aide ton processeur et coûte bien moins cher que le changer.'],
};
const FREINS = { rien: 'écran rempli', gpu: 'carte graphique', cpu: 'processeur', chaleur: 'chaleur', plafond: 'limite de FPS' };
async function afficherAchat() {
  const carte = $('#carte-achat'), sessions = await invoke('sessions').catch(() => []);
  const r = conseilAchat(sessions, { hz: hzEcran(), barrettes: derniereAnalyse?.ram?.length || 0 });
  carte.hidden = !derniereAnalyse || !sessions.length;
  if (carte.hidden) return;
  if (r.genre === 'attente') {
    carte.innerHTML = `<h2>Quelle pièce changer en premier ?</h2><p class="discret">Encore ${r.reste} partie${r.reste > 1 ? 's' : ''} de plus de 5 minutes pour te répondre.</p>${htmlSimulation(sessions)}`;
    return;
  }
  const [titre, texte] = ACHATS[r.genre];
  carte.innerHTML = `<div class="achat"><div><h2>Quelle pièce changer en premier ?</h2><strong class="${r.gratuit ? 'gratuit' : ''}">${titre}</strong><p>${texte}</p></div>
    <div class="achat-part" title="Tes ${r.sur} dernières parties mesurées"><strong>${r.n}<span> / ${r.sur}</span></strong><small>parties concernées</small></div></div>
    <div class="achat-jeux">${r.jeux.map((j) => `<span class="${j.genre === 'rien' ? 'ok' : ''}"><b>${esc(j.jeu)}</b>${FREINS[j.genre] || ''}</span>`).join('')}</div>${htmlSimulation(sessions, r.genre)}`;
}

/* Et si je changeais de pièce ? Les jeux déjà mesurés, avec une autre carte ou un autre processeur */
const SANS_EFFET = { cpu: 'ton processeur limite déjà', gpu: 'ta carte graphique limite déjà', plafond: 'une limite de FPS bloque' };
const simulation = { piece: null, nom: {} };
function htmlSimulation(sessions, genre) {
  const pieces = { gpu: choixPieces('gpu', derniereAnalyse), cpu: choixPieces('cpu', derniereAnalyse) }, dispo = ['gpu', 'cpu'].filter((p) => pieces[p]?.length);
  if (!dispo.length) return '';
  const piece = dispo.includes(simulation.piece) ? simulation.piece : dispo.includes('cpu') && genre === 'cpu' ? 'cpu' : dispo[0], l = pieces[piece];
  const choisie = l.find((x) => x.nom === simulation.nom[piece]) || parDefaut(piece, l);
  const jeux = simuler(sessions, piece, choisie.rapport), max = Math.max(...jeux.map((j) => j.haut), 1), pc = (v) => `${((v / max) * 100).toFixed(1)}%`;
  if (!jeux.length) return '';
  return `<div class="simu"><div class="simu-tete"><h3>Et si je changeais ?</h3><div class="choix-duree">${dispo.map((p) => `<button data-simu="${p}" class="${p === piece ? 'actif' : ''}" aria-pressed="${p === piece}">${p === 'gpu' ? 'Carte graphique' : 'Processeur'}</button>`).join('')}</div>
    <select id="simu-piece" aria-label="Pièce à essayer">${l.map((x) => `<option${x === choisie ? ' selected' : ''}>${esc(x.nom)}</option>`).join('')}</select></div>
    <ul>${jeux.map((j, k) => `<li style="--k:${k}"><span>${esc(j.jeu)}</span><div class="simu-barre"><i style="width:${pc(j.avant)}"></i><i class="plus" style="left:${pc(j.avant)};width:${pc(j.haut - j.avant)}"></i></div><b>${j.raison ? `${j.avant} FPS` : `${j.avant} → ${j.bas === j.haut ? j.haut : `${j.bas} à ${j.haut}`} FPS`}</b><small>${j.raison ? `Ne change rien : ${SANS_EFFET[j.raison]}` : `Jusqu'à +${Math.round(j.gain * 100)} %`}</small></li>`).join('')}</ul>
    <p class="discret" title="Calculé avec tes parties mesurées et la puissance moyenne des deux pièces. Les écarts réels changent d'un jeu à l'autre.">Estimation d'après tes parties, pas une promesse.${choisie.carteMere ? ' Ce processeur demande aussi une autre carte mère, et peut-être une autre mémoire.' : ''}</p></div>`;
}
$('#carte-achat').addEventListener('click', (e) => {
  const b = e.target.closest('[data-simu]');
  if (b) { simulation.piece = b.dataset.simu; afficherAchat(); }
});
$('#carte-achat').addEventListener('change', (e) => {
  if (e.target.id !== 'simu-piece') return;
  simulation.piece = $('#carte-achat [data-simu].actif').dataset.simu;
  simulation.nom[simulation.piece] = e.target.value;
  afficherAchat();
});

/* ---------- PC en 3D ---------- */
const pc3d = { vue: null, cle: '', piece: 'gpu', direct: null, minuteur: null, histoire: {} };

/** Les deux dernières minutes de la pièce choisie */
function courbeDirecte(piece) {
  const h = (pc3d.histoire[piece] || []).slice(-60);
  if (h.length < 3) return '';
  const pts = h.map((v, i) => `${((60 - h.length + i) / 59) * 250},${(58 - (Math.min(100, v) / 100) * 54).toFixed(1)}`);
  return `<svg class="p3-courbe" viewBox="0 0 250 60" preserveAspectRatio="none" role="img" aria-label="Deux dernières minutes, ${Math.round(h.at(-1))} maintenant"><path d="M${pts[0].split(',')[0]},60 L${pts.join(' L')} L250,60Z"/><polyline points="${pts.join(' ')}"/></svg>`;
}

function montrerCarte(cible) {
  const c = $(cible);
  c.scrollIntoView({ behavior: calme() ? 'auto' : 'smooth', block: 'center' });
  c.classList.remove('trouve');
  requestAnimationFrame(() => c.classList.add('trouve'));
}
/** Cartes de la page qui montrent une pièce en direct */
const DIRECT = { cpu: ['#carte-puce', 'Voir tes cœurs en direct'], ram: ['#carte-memoire', 'Voir qui utilise ta mémoire'], disques: ['#carte-disques', 'Voir tes disques en direct'], 'carte-mere': ['#carte-bios', 'Voir les réglages du BIOS'] };
function afficherFichePc(fiches) {
  if (pc3d.perso) return;
  const f = fiches[pc3d.piece] || fiches.cpu;
  const html = `<small>${esc(f.titre)}</small><h2>${esc(f.nom || '')}</h2>${f.jauge != null ? `<div class="p3-jauge"><i style="width:${Math.min(100, Math.max(0, f.jauge)).toFixed(0)}%"></i></div>` : ''}${courbeDirecte(pc3d.piece)}${f.coeurs ? `<div class="p3-coeurs" role="img" aria-label="Charge des ${f.coeurs.length} threads" title="Charge de chaque thread">${f.coeurs.map((c) => `<i style="--c:${c}%"></i>`).join('')}</div>` : ''}${f.alerte ? `<p class="p3-alerte">${esc(f.alerte)}</p>` : ''}${f.lignes.map((l) => ligne(...l)).join('')}`;
  const lien = DIRECT[pc3d.piece], direct = lien ? `<button class="petit p3-direct" data-direct="${lien[0]}">${lien[1]}</button>` : '';
  const zone = $('#pc3d-fiche');
  if (zone.dataset.piece !== pc3d.piece) {
    zone.dataset.piece = pc3d.piece;
    zone.innerHTML = `<div class="p3-entre">${html}</div>${direct}`;
  } else zone.firstElementChild.innerHTML = html;
  // La carte arrive parfois après la fiche
  if (lien) zone.lastElementChild.hidden = $(lien[0]).hidden;
}

/** Analyse faite par une ancienne version : refaite une fois en fond pour les nouveaux détails (cache, usure, emplacements) */
let detailDemande = false;
async function completerAnalyse() {
  if (detailDemande || !derniereAnalyse || derniereAnalyse.detail >= 3) return;
  detailDemande = true;
  if (await relireAnalyse().then(() => true, () => false)) afficherMateriel();
}

function actualiserPc3d() {
  if (!pc3d.vue || !derniereAnalyse) return;
  const surAnalyse = $('#page-analyse').classList.contains('actif'), d = pc3d.direct, fiches = fichesPc(derniereAnalyse, d);
  pc3d.vue.etiqueter(fiches);
  $('#pc3d-inconnu').hidden = (d?.detail?.cpu?.temp ?? d?.cpu?.temp) != null;
  pc3d.vue.mesures({ tempCpu: d?.detail?.cpu?.temp ?? d?.cpu?.temp, tempGpu: d?.temp_gpu ?? derniereAnalyse.tempGpu, chargeGpu: d?.charge_gpu, chargeCpu: d?.charge_cpu ?? derniereAnalyse.cpu?.charge, memoire: fiches.ram.jauge != null ? fiches.ram.jauge / 100 : null });
  if (surAnalyse) afficherFichePc(fiches);
  $('#oc-hud-temp').textContent = d?.temp_gpu != null ? `${d.temp_gpu} °C` : '–';
  $('#oc-hud-charge').textContent = d?.charge_gpu != null ? `${d.charge_gpu} %` : '–';
}

/** Ce que montre la 3D : le vrai matériel analysé et le boîtier choisi */
function materielPc(a) {
  const materiel = a ? materiel3d(a) : { barrettes: 2, nvme: 1, sata: 0, gpu: { ventilos: 3 }, portable: false };
  const config = configurer(a, reglages?.pc3d);
  materiel.config = { ...config, couleur: COULEURS[config.lumiere] };
  // Le deuxième écran montre le même PC
  if (a) try { localStorage.setItem('materiel3d', JSON.stringify(materiel)); } catch {}
  return materiel;
}

/** Scène de la page affichée (accueil ou analyse), une seule à la fois ; faux si la 3D n'est pas possible */
function afficherPc3d(a) {
  const page = $('.page.actif')?.id, accueil = page === 'page-accueil', pil = page === 'page-pilotes', oc3d = page === 'page-oc' || pil, bench = page === 'page-benchmark', carte = $('#carte-pc3d');
  const materiel = materielPc(a);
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
        surEchec: () => { fermerPc3d(); pc3d.panne = true; afficherPc3d(a); },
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
    if ($('#pc3d-therm').getAttribute('aria-pressed') === 'true') pc3d.vue?.thermique(true);
  }
  actualiserPc3d();
  suivrePc3d();
  ouvrirPuce();
  suivreDisques();
  return true;
}
function fermerPc3d() {
  pc3d.vue?.detruire();
  pc3d.vue = null;
  if (pc3d.cle) invoke('pc_direct_fin').catch(() => {});
  pc3d.cle = '';
  clearTimeout(pc3d.minuteur);
}

/* Les cœurs du processeur, un par un */
const puce = { vue: null, plan: null, vif: null, charges: [] };
async function ouvrirPuce() {
  if (puce.plan) return;
  const l = await invoke('coeurs_liste').catch(() => []);
  // Au-delà de 64, Windows compte par groupes : la vue ne s'affiche pas
  if (puce.plan || l.length < 2 || l.length > 64) return;
  const carte = $('#carte-puce'), sans = () => { puce.vue = null; carte.hidden = true; };
  carte.hidden = false;
  $('#puce-legende').hidden = !l.some((c) => c.fond) || !reglages?.priorite_basse;
  try { puce.vue = creerPuce3d($('#puce-3d'), { surCoeur: (q) => { puce.vif = q; nommerCoeur(); }, surEchec: sans }); } catch { return sans(); }
  puce.plan = puce.vue.poser($('#puce-legende').hidden ? l.map((c) => ({ ...c, fond: false })) : l);
  suivrePuce(puce.charges);
}
function nommerCoeur() {
  const c = puce.plan?.coeurs[puce.vif];
  $('#puce-nom').textContent = c ? `Cœur ${puce.vif + 1} · ${nf(chargeCoeur(c, puce.charges))} %${c.fond ? ' · programmes de fond' : ''}` : '';
}
/* Les disques en direct */
const disques3d = { vue: null, l: [], zones: [] };
function suivreDisques() {
  const a = derniereAnalyse, m = pc3d.direct?.detail, tous = [].concat(a?.disques || []), l = reunir(tous, [].concat(a?.volumes || []), m?.debits, m?.disques), carte = $('#carte-disques');
  if (!l.length) { carte.hidden = true; return; }
  carte.hidden = false;
  if (!disques3d.vue) {
    try { disques3d.vue = creerSsd3d($('#disques-3d'), { surEchec: () => { disques3d.vue = null; $('#disques-3d').hidden = true; } }); } catch { $('#disques-3d').hidden = true; }
  }
  disques3d.vue?.poser(l);
  // Textes reconstruits seulement quand un disque change ; les chiffres, à chaque mesure
  const cle = l.map((d) => d.nom + d.lettres).join();
  if (disques3d.cle !== cle) {
    disques3d.cle = cle;
    $('#disques-noms').innerHTML = l.map((d, i) => { const reste = resteDisque(tous[i]); return `<div><b title="${esc(d.nom)}">${esc(d.nom)}</b><span data-libre></span><span class="debits"><span title="Lu en ce moment"><i></i><em data-lu></em></span><span title="Écrit en ce moment"><i class="ecrit"></i><em data-ecrit></em></span></span>${reste ? `<small title="Estimé avec l'usure et les heures déjà faites, à 8 h par jour">Durée de vie restante : ${reste}</small>` : ''}</div>`; }).join('');
  }
  [...$('#disques-noms').children].forEach((z, i) => {
    const d = l[i], poser = (q, t) => { const x = z.querySelector(q); if (x.textContent !== t) x.textContent = t; };
    poser('[data-libre]', [d.lettres.join(' '), d.libre != null && `${tailleDisque(d.libre)} libres`, d.temp != null && `${d.temp} °C`].filter(Boolean).join(' · '));
    poser('[data-lu]', m ? debitDisque(d.lecture) : '–'); poser('[data-ecrit]', m ? debitDisque(d.ecriture) : '–');
  });
}
function suivrePuce(charges) {
  if (!charges?.length) return;
  puce.charges = charges;
  puce.vue?.charges(charges);
  nommerCoeur();
}

/** Mesures toutes les 2 s, seulement quand la scène est à l'écran et l'app au premier plan */
async function suivrePc3d() {
  clearTimeout(pc3d.minuteur);
  if (!pc3d.vue) return;
  if ((pc3d.vue.visible || puce.vue?.visible || disques3d.vue?.visible) && document.hasFocus() && !benchEnCours) {
    const d = await invoke('pc_direct').catch(() => null);
    if (!pc3d.vue) return;
    pc3d.direct = d;
    suivrePuce(d?.detail?.cpu?.coeurs);
    suivreDisques();
    if (d) for (const [k, v] of [['gpu', d.charge_gpu ?? d.temp_gpu], ['cpu', d.charge_cpu], ['ram', (1 - d.memoire_libre / d.memoire_totale) * 100]]) if (v != null) (pc3d.histoire[k] = (pc3d.histoire[k] || []).slice(-59)).push(v);
    actualiserPc3d();
  }
  clearTimeout(pc3d.minuteur);
  pc3d.minuteur = setTimeout(suivrePc3d, 2000);
}
// Vue thermique : caméra infrarouge et circulation de l'air
$('#pc3d-therm').addEventListener('click', (e) => {
  const oui = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', String(oui));
  $('#pc3d-legende').hidden = !oui;
  pc3d.vue?.thermique(oui);
});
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
  const vers = e.target.closest('[data-direct]');
  if (vers) return montrerCarte(vers.dataset.direct);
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


function ligneTweak(t) {
  if (!t.disponible) return '';
  const coche = t.attente === 'annulation' ? false : t.attente === 'activation' || t.actif;
  const badges = [
    t.gain === 'fort' ? '<span class="badge accent">Gros gain</span>' : '',
    t.niveau === 'max' ? '<span class="badge violet">Max</span>' : '',
    t.niveau === 'risque' ? '<span class="badge rouge">Risqué</span>' : '',
    t.attente ? '<span class="badge orange" title="Redémarre ton PC pour terminer">↻ Redémarrage</span>' : '',
  ].join('');
  const ouvert = tweaksOuverts.has(t.id);
  return `<li class="tweak${coche ? ' actif' : ''}${ouvert ? ' ouvert' : ''}" data-id="${esc(t.id)}">
      <div class="titre" role="button" tabindex="0" aria-expanded="${ouvert}" title="${esc(t.description)}">${esc(t.titre)}</div>
      <div class="badges">${badges}</div>
      <label class="bascule"><input type="checkbox" data-tweak-bascule="${esc(t.id)}" ${coche ? 'checked' : ''} ${coche && !t.annulable ? 'disabled' : ''} aria-label="${esc(t.titre)}"><span></span></label>
      <p class="explication" ${ouvert ? '' : 'hidden'}>${esc(t.description)}${GAINS[t.gain] ? `<small>${GAINS[t.gain]}${t.redemarrage ? ' · Demande un redémarrage' : ''}</small>` : ''}</p>
    </li>`;
}
const tweaksOuverts = new Set(), GAINS = { fort: 'Gros gain', moyen: 'Gain moyen', faible: 'Petit gain' };
/** Encore éteintes, sans risque et sans choix personnel (l'imprimante…) : le filtre « À activer » */
const aActiver = (t) => t.disponible && !t.actif && !t.attente && ['recommande', 'max'].includes(t.niveau);
/** Clic sur une optimisation (hors interrupteur) : son explication s'ouvre dessous */
function basculerExplication(li) {
  const ouvert = !tweaksOuverts.delete(li.dataset.id);
  if (ouvert) tweaksOuverts.add(li.dataset.id);
  li.classList.toggle('ouvert', ouvert);
  li.querySelector('.titre').setAttribute('aria-expanded', ouvert);
  li.querySelector('.explication').hidden = !ouvert;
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
  const reste = tweaks.filter(aActiver).length;
  $('#filtres-categories').innerHTML = [['', 'Toutes'], ['a-activer', 'À activer'], ...CATEGORIES_OPTI]
    .map(([id, nom]) => {
      if (id === 'a-activer') return `<button role="tab" data-cat="${id}" class="a-activer ${categorieChoisie === id ? 'actif' : ''}" aria-selected="${categorieChoisie === id}">${nom}<small>${reste}</small></button>`;
      const c = id ? compteCategorie(id) : null;
      return `<button role="tab" data-cat="${id}" class="${categorieChoisie === id ? 'actif' : ''}" aria-selected="${categorieChoisie === id}">${nom}${c ? `<small>${c[0]}/${c[1]}</small>` : ''}</button>`;
    })
    .join('');
  document.querySelectorAll('.categorie').forEach((sec) => {
    const cat = sec.dataset.categorie;
    sec.hidden = cat === 'a-activer' ? categorieChoisie !== cat || !reste : !!categorieChoisie && cat !== categorieChoisie;
    if (cat === 'a-activer') return void (sec.querySelector('.tweaks').innerHTML = sec.hidden ? '' : tweaks.filter(aActiver).map(ligneTweak).join(''));
    const c = compteCategorie(sec.dataset.categorie);
    const mot = sec.dataset.categorie === 'demarrage' ? 'lancé' : 'active';
    sec.querySelector('.compte').textContent = c ? `${c[0]} ${mot}${c[0] > 1 ? 's' : ''} sur ${c[1]}` : '';
  });
  $('#rien-a-activer').hidden = !(categorieChoisie === 'a-activer' && tweaks.length && !reste);
}

document.addEventListener('click', (e) => {
  const li = e.target.closest('.tweaks > .tweak');
  if (li && !e.target.closest('.bascule, button') && li.querySelector('.explication')) basculerExplication(li);
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.tweak .titre[role="button"]')) { e.preventDefault(); basculerExplication(e.target.closest('.tweak')); }
});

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
  astuces.charger().then(afficherScore);
  await souvenirs.dabord('tweaks', () => appel('tweaks_liste'), (l) => { tweaks = l; afficherTweaks(); }, false);
}

/** Le réacteur : une cellule par optimisation, allumée quand elle est active. Cliquer dessus y mène. */
const reacteur = { vue: null, panne: false }, COEUR = ['windows', 'carte-graphique', 'arriere-plan', 'peripheriques', 'reseau', 'services', 'confort', 'risque'];
const ordreCategorie = (t) => COEUR.indexOf(t.categorie) >>> 0;
function afficherReacteur(dispo) {
  const n = dispo.length, zone = $('#reacteur');
  if (!n) return;
  if (!reacteur.panne) {
    const panne = () => { Object.assign(reacteur, { vue: null, panne: true }); zone.classList.add('plat'); delete zone.dataset.cle; afficherReacteur(tweaks.filter((t) => t.disponible)); };
    if (!reacteur.vue) {
      zone.innerHTML = '<canvas aria-hidden="true"></canvas><div class="re-centre"><strong></strong><small></small></div><div class="re-bulle" hidden></div>';
      const bulle = zone.querySelector('.re-bulle');
      try {
        reacteur.vue = creerReacteur3d(zone, { surEchec: panne, surChoix: allerAuTweak, surSurvol: (c, x, y) => {
          bulle.hidden = !c;
          if (!c) return;
          bulle.textContent = `${c.titre}${c.etat === 'attente' ? ' (redémarrage)' : c.etat ? '' : ' (pas active)'}`;
          bulle.style.transform = `translate(${x}px, ${y}px)`;
        } });
      } catch { return panne(); }
    }
    zone.querySelector('strong').textContent = dispo.filter((t) => t.actif).length;
    zone.querySelector('small').textContent = `sur ${n}`;
    // Les plus proches du cœur : celles qui comptent le plus pour les FPS
    return reacteur.vue.montrer([...dispo].sort((a, b) => ordreCategorie(a) - ordreCategorie(b)).map((t) => ({ id: t.id, titre: t.titre, etat: t.attente ? 'attente' : t.actif ? 'actif' : '' })));
  }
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
  if (id) allerAuTweak(id);
});
function allerAuTweak(id) {
  choisirCategorie(tweaks.find((t) => t.id === id)?.categorie || '');
  const cible = document.querySelector(`[data-tweak-bascule="${CSS.escape(id)}"]`)?.closest('.tweak');
  cible?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  cible?.classList.add('trouve');
  setTimeout(() => cible?.classList.remove('trouve'), 1600);
}

function afficherTweaks() {
  document.querySelectorAll('.tweaks[data-categorie]:not([data-categorie="a-activer"])').forEach((ul) => {
    ul.innerHTML = tweaks.filter((t) => t.categorie === ul.dataset.categorie).map(ligneTweak).join('');
  });
  const dispo = tweaks.filter((t) => t.disponible);
  afficherReacteur(dispo);
  const reste = tweaks.filter(aActiver).length;
  $('#resume-tweaks').textContent = reste ? `Encore ${reste} à activer.` : 'Tout ce qui est conseillé est actif.';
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
  if (a.length < 3) return appliquerTweaks(a.map((t) => t.id), bouton);
  await boosterEnScene(a, max ? 'Boost maximum' : 'Optimisation recommandée');
}

/** Applique un lot catégorie par catégorie, avec le PC en 3D ; mêmes réglages et mêmes sauvegardes qu'un par un */
async function boosterEnScene(liste, titre) {
  const restauration = $('#restauration').checked, noms = new Map(CATEGORIES_OPTI);
  let point = null;
  const etapes = [...new Set(liste.map((t) => t.categorie))].sort((x, y) => [...noms.keys()].indexOf(x) - [...noms.keys()].indexOf(y)).map((c) => {
    const ids = liste.filter((t) => t.categorie === c).map((t) => t.id);
    return { nom: noms.get(c) || c, total: ids.length, faire: async () => (await invoke('tweaks_appliquer', { ids, restauration: false }))[1] };
  });
  // Le point de restauration d'abord : c'est lui qui prend du temps
  if (restauration) etapes.unshift({ nom: 'Sauvegarde de Windows', total: 0, faire: async () => { [point] = await invoke('tweaks_appliquer', { ids: [], restauration: true }); return /impossible/i.test(point) ? 'pas créée' : []; } });
  const materiel = materielPc(derniereAnalyse);
  const scene = ouvrirSceneBoost({ zone: $('#scene-boost'), titre, etapes, materiel: materiel.portable || pc3d.panne ? null : materiel, calme: calme() });
  const resultats = await scene.derouler(), echecs = resultats.filter((r) => !r.ok), n = resultats.length - echecs.length;
  const redemarrage = n > 0 && liste.some((t) => t.redemarrage);
  await chargerTweaks().catch(() => {});
  const choix = await scene.finir({
    rate: !n, redemarrage,
    texte: [n ? `${n} réglage${n > 1 ? 's' : ''} appliqué${n > 1 ? 's' : ''}.` : 'Rien n\'a pu être appliqué.', echecs.length ? `${echecs.length} refusé${echecs.length > 1 ? 's' : ''} : ${[...new Set(echecs.map((e) => e.erreur))].slice(0, 2).join(' ; ')}.` : '', redemarrage ? 'Redémarre ton PC pour terminer.' : '', point && /impossible/i.test(point) ? point : ''].filter(Boolean).join(' '),
  });
  if (choix === 'redemarrer') await appel('redemarrer_pc');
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

/* Machine à remonter le temps */
let machineTemps = null;
function remonterTemps() {
  machineTemps ||= creerTemps({
    donnees: async () => {
      const [journal, sessions, liste] = await Promise.all([invoke('changements'), invoke('sessions').catch(() => []), invoke('tweaks_liste')]);
      tweaks = liste;
      return { journal, sessions, tweaks };
    },
    revenir: async (r, nom, bouton) => {
      const titres = (ids) => ids.map((id) => esc(tweaks.find((t) => t.id === id)?.titre || id)).join(', ');
      const ok = await confirmer(nom === 'Avant tout ça' ? 'Revenir avant tout ça' : `Revenir au ${nom}`, [
        r.annuler.length && `<p><strong>À annuler :</strong> ${titres(r.annuler)}.</p>`,
        r.remettre.length && `<p><strong>À remettre :</strong> ${titres(r.remettre)}.</p>`,
        r.risquees.length && `<p class="discret">Zone risquée, à remettre toi-même si tu veux : ${titres(r.risquees)}.</p>`,
        r.oc && '<p class="discret">L\'overclocking ne change pas : il se règle dans sa page.</p>',
      ].filter(Boolean).join(''), 'Revenir');
      if (!ok) return false;
      const redemarrage = tweaks.some((t) => t.redemarrage && [...r.annuler, ...r.remettre].includes(t.id));
      const faits = [];
      if (r.annuler.length) faits.push(...(await appel('tweaks_annuler', { ids: r.annuler }, bouton)));
      if (r.remettre.length) faits.push(...(await appel('tweaks_appliquer', { ids: r.remettre, restauration: $('#restauration').checked }, bouton))[1]);
      const echecs = faits.filter((x) => !x.ok);
      toast(echecs.length ? `${echecs.length} réglage(s) n'ont pas pu changer : ${echecs.map((x) => x.erreur).join(' ; ')}` : `C'est fait.${redemarrage ? ' Redémarre ton PC pour terminer.' : ''}`, 7000);
      chargerTweaks();
      return true;
    },
  });
  machineTemps.ouvrir().catch((err) => toast(String(err)));
}
$('#btn-temps').addEventListener('click', remonterTemps);

/* ---------- Nettoyage ---------- */

let nettoyage = null;
const cubes = { vue: null, panne: false };

/** Plaque de cubes de la page Nettoyage, créée à la première analyse */
function afficherCubes() {
  if (!cubes.vue && !cubes.panne) {
    const panne = () => { Object.assign(cubes, { vue: null, panne: true }); $('#nettoyage-hero').classList.add('sans-3d'); };
    try { cubes.vue = creerCubes3d($('#nettoyage-3d'), { surEchec: panne }); } catch { panne(); }
  }
  const unite = cubes.vue?.montrer(nettoyage);
  $('#nettoyage-echelle').textContent = unite ? `1 cube = ${formatOctets(unite).replace(',0', '')}` : '';
}
const formatOctets = (o) => (o >= 1073741824 ? `${(o / 1073741824).toFixed(1).replace('.', ',')} Go` : o >= 1048576 ? `${Math.round(o / 1048576)} Mo` : `${Math.max(0, Math.round(o / 1024))} Ko`);

/** Chaque disque en 3D : ce que prennent les jeux et le reste */
let espaceLu = false;
/* Fêtes de fin d'année : `splash.js` a déjà regardé la date */
if (document.documentElement.classList.contains('saison-fetes')) {
  const racine = document.documentElement.classList, relancer = creerNeige($('#carte-hero'), () => racine.contains('fetes'));
  $('#ligne-fetes').hidden = false;
  $('#fetes').checked = racine.contains('fetes');
  $('#fetes').addEventListener('change', (e) => {
    racine.toggle('fetes', e.target.checked);
    localStorage.setItem('fetes', e.target.checked ? 'oui' : 'non');
    relancer();
  });
}

const place = monterPlace({ octets: formatOctets, signaler: toast });
$('#espace').addEventListener('click', (e) => { const b = e.target.closest('[data-place]'); if (b) place.ouvrir(b.dataset.place, Number(b.dataset.utilise)); });
async function afficherEspace() {
  espaceLu = true;
  if (!(await souvenirs.dabord('espace', () => invoke('espace_disques').catch(() => null), dessinerEspace))) espaceLu = false;
}
function dessinerEspace(liste) {
  const zone = $('#espace');
  zone.hidden = !liste.length;
  afficherDormeurs(liste);
  zone.innerHTML = liste.map((d, k) => {
    const jeux = d.jeux.reduce((t, j) => t + j.octets, 0), pris = d.total - d.libre, reste = Math.max(0, pris - jeux);
    const parts = [['jeux', 'Jeux', jeux], ['autre', 'Windows et le reste', reste], ['libre', 'Libre', d.libre]].filter((p) => p[2] > 0);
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
        <ul class="es-legende">${parts.map(([id, nom, o]) => `<li><i class="${id}"></i>${nom}<b>${formatOctets(o)}</b></li>`).join('')}</ul><button class="petit" data-place="${esc(d.lettre)}" data-utilise="${pris}">Voir ce qui prend la place</button></div>
      ${d.jeux.length ? `<ul class="es-jeux"><li class="discret">Jeux les plus lourds</li>${d.jeux.slice(0, 6).map((j) => `<li title="${esc(j.dossier)}"><span>${esc(j.nom)}</span><div class="barre"><div style="width:${((j.octets / max) * 100).toFixed(1)}%"></div></div><b>${formatOctets(j.octets)}</b></li>`).join('')}</ul>` : ''}
      ${d.partiel ? '<p class="discret es-partiel">Lecture arrêtée après 25 secondes : ces tailles sont des minimums.</p>' : ''}
    </div>`;
  }).join('');
}

/** Jeux oubliés : la place à reprendre, et la porte de sortie (le désinstalleur du jeu ou son launcher) */
function afficherDormeurs(disques) {
  const d = dormeurs(disques, Date.now() / 1000), zone = $('#dormeurs');
  zone.hidden = !d.jeux.length;
  zone.previousElementSibling.hidden = zone.hidden;
  if (zone.hidden) return;
  zone.innerHTML = `<div class="do-tete"><strong class="gros-chiffre">${formatOctets(d.octets)}</strong><p class="discret">${d.jeux.length > 1 ? `${d.jeux.length} jeux` : 'Un jeu'} sans une partie depuis plus de deux mois</p></div>
    <ul>${d.jeux.slice(0, 6).map((j, k) => `<li style="--k:${k};--teinte:${teinte(j.nom)}"><div class="visuel">${visuelJeu(j)}</div><span title="${esc(j.nom)}">${esc(j.nom)}</span><small>${formatOctets(j.octets)} · ${j.depuis}</small><button class="petit" data-dormeur="${esc(j.nom)}" data-source="${esc(j.source)}">Désinstaller</button></li>`).join('')}</ul>`;
}
$('#dormeurs').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-dormeur]');
  if (!b) return;
  const nom = b.dataset.dormeur, p = programmes.find((x) => x.nom.toLowerCase() === nom.toLowerCase());
  // Epic et GOG n'inscrivent pas toujours leurs jeux dans Windows
  if (!p) return toast(`Désinstalle ${nom} depuis ${b.dataset.source || 'son launcher'}.`, 6000);
  if (await desinstallerProgramme(p, b)) espaceLu = false;
});

async function analyserNettoyage() {
  const b = $('#btn-analyser-nettoyage');
  b.disabled = true;
  b.textContent = 'Analyse…';
  $('#btn-nettoyer').disabled = true;
  try {
    await souvenirs.dabord('nettoyage', () => appel('nettoyage_analyser'), (l, frais) => {
      nettoyage = l;
      dessinerNettoyage();
      // Les tailles d'hier se regardent, mais ne se nettoient pas
      if (!frais) $('#btn-nettoyer').disabled = true;
    }, false);
  } catch {
    nettoyage = null;
  } finally {
    b.disabled = false;
    b.textContent = 'Réanalyser';
  }
}
function dessinerNettoyage() {
  const coches = new Set([...document.querySelectorAll('#nettoyage-categories input:checked')].map((c) => c.value));
  $('#nettoyage-categories').innerHTML = nettoyage
    .map((c) => {
      const coche = coches.size ? coches.has(c.id) : c.defaut;
      return `<li data-id="${esc(c.id)}" ${c.octets ? '' : 'hidden'}><label title="${esc(c.description)}">
        <input type="checkbox" value="${c.id}" ${coche ? 'checked' : ''}>
        <span><strong>${esc(c.titre)}</strong></span>
        <span class="taille">${formatOctets(c.octets)}</span>
      </label></li>`;
    })
    .join('');
  // Les catégories vides ne prennent pas de place : une ligne suffit
  const propres = nettoyage.filter((c) => !c.octets);
  $('#nettoyage-propres').hidden = !propres.length || propres.length === nettoyage.length;
  $('#nettoyage-propres').textContent = `${propres.length} autre${propres.length > 1 ? 's' : ''} déjà propre${propres.length > 1 ? 's' : ''}`;
  $('#nettoyage-propres').title = propres.map((c) => c.titre).join(', ');
  afficherCubes();
  afficherTotalNettoyage();
}

async function afficherNettoyageAuto() {
  const d = await invoke('nettoyage_dernier').catch(() => null);
  $('#nettoyage-auto-dernier').textContent = d ? `Dernier : ${new Date(d.date * 1000).toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' })}, ${formatOctets(d.octets)} libérés` : '';
}
listen('nettoyage_auto', () => {
  if (!$('#page-nettoyage').classList.contains('actif')) return;
  afficherNettoyageAuto();
  analyserNettoyage();
});

function afficherTotalNettoyage() {
  const ids = new Set([...document.querySelectorAll('#nettoyage-categories input:checked')].map((c) => c.value));
  const choisies = (nettoyage || []).filter((c) => c.octets && ids.has(c.id));
  const octets = choisies.reduce((t, c) => t + c.octets, 0);
  const fichiers = choisies.reduce((t, c) => t + c.fichiers, 0);
  $('#nettoyage-total').textContent = formatOctets(octets);
  $('#nettoyage-detail').textContent = `à libérer · ${fichiers.toLocaleString('fr-CH')} fichier${fichiers > 1 ? 's' : ''} dans ${choisies.length} catégorie${choisies.length > 1 ? 's' : ''} sélectionnée${choisies.length > 1 ? 's' : ''}`;
  if (nettoyage?.length && nettoyage.every((c) => !c.octets)) {
    $('#nettoyage-total').textContent = 'Propre';
    $('#nettoyage-detail').textContent = 'Rien à libérer pour l\'instant.';
  }
  $('#btn-nettoyer').disabled = !octets;
  cubes.vue?.cocher(ids);
}

$('#nettoyage-categories').addEventListener('change', afficherTotalNettoyage);
$('#nettoyage-categories').addEventListener('pointerover', (e) => cubes.vue?.eclairer(e.target.closest('li')?.dataset.id ?? null));
$('#nettoyage-categories').addEventListener('pointerleave', () => cubes.vue?.eclairer(null));
$('#btn-analyser-nettoyage').addEventListener('click', analyserNettoyage);
$('#btn-nettoyer').addEventListener('click', async (e) => {
  const ids = [...document.querySelectorAll('#nettoyage-categories input:checked')].map((c) => c.value);
  e.target.textContent = 'Nettoyage…';
  try {
    const bilan = await appel('nettoyage_nettoyer', { ids }, e.target);
    const octets = bilan.reduce((t, b) => t + b.octets, 0);
    const fichiers = bilan.reduce((t, b) => t + b.fichiers, 0);
    // Seule la part vraiment supprimée s'envole
    await cubes.vue?.envoler(new Map(bilan.map((b) => [b.id, b.octets / (nettoyage?.find((c) => c.id === b.id)?.octets || 1)])));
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

async function chargerApplis(douce = false) {
  if (!(await souvenirs.dabord('applis', () => appel('applis_windows').catch(() => null), afficherApplis, douce)) && !applis.length) afficherApplis(null);
}
function afficherApplis(lues) {
  applis = lues || [];
  $('#nb-applis').textContent = `(${applis.length})`;
  $('#applis-liste').innerHTML = applis.length
    ? applis
        .map(
          (a) => `<li><label><input type="checkbox" value="${esc(a.paquet)}" ${a.defaut ? 'checked' : ''}>
            <span>${esc(a.nom)}${a.description ? `<small>${esc(a.description)}</small>` : ''}</span></label></li>`
        )
        .join('')
    : lues ? '<li class="ok">Aucune appli préinstallée inutile : c\'est propre.</li>' : '<li class="discret">Pas de réponse de Windows. Rouvre cette page pour réessayer.</li>';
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

async function chargerProgrammes(douce = false) {
  const montrer = (l) => { programmes = l; afficherProgrammes(); };
  if (!(await souvenirs.dabord('programmes', () => appel('programmes_liste').catch(() => null), montrer, douce)) && !programmes.length) montrer([]);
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
  await desinstallerProgramme(programmes.find((x) => x.id === id), e.target);
});

async function desinstallerProgramme(p, bouton) {
  const ok = await confirmer(`Désinstaller ${p.nom}`, '<p>Le désinstalleur du programme va s\'ouvrir : suis ses étapes. La liste se mettra à jour ensuite.</p>', 'Désinstaller');
  if (!ok) return false;
  await appel('programme_desinstaller', { id: p.id }, bouton);
  // Le désinstalleur tourne dans sa propre fenêtre : on rafraîchit la liste un peu plus tard
  setTimeout(chargerProgrammes, 20000);
  return true;
}

/* ---------- Programmes au démarrage ---------- */

let demarrage = null;

let dureesDemarrage = null, dureesRelues = false;

const texteMemoire = (o) => (o >= 1024 ** 3 ? `${nf(o / 1024 ** 3, 1)} Go` : `${Math.max(1, Math.round(o / 1024 ** 2))} Mo`);

async function chargerDemarrage(douce = false) {
  dureesDemarrage ??= souvenirs.lire('durees');
  await souvenirs.dabord('demarrage', () => appel('demarrage_liste'), (l) => {
    // Les plus lourds en premier
    demarrage = l.sort((a, b) => b.actif - a.actif || (b.memoire || 0) - (a.memoire || 0) || a.nom.localeCompare(b.nom));
    afficherDemarrage();
    afficherCategories();
    afficherScore();
  }, douce);
  // Le journal de Windows est plus long à lire, et ne change qu'au redémarrage
  if (dureesRelues) return;
  dureesRelues = true;
  const d = await invoke('demarrage_durees').catch(() => null);
  if (!d) return;
  dureesDemarrage = d;
  souvenirs.garder('durees', d);
  afficherDemarrage();
}

function afficherDemarrage() {
  const max = Math.max(1, ...demarrage.map((p) => p.memoire || 0));
  $('#demarrage-liste').innerHTML = demarrage.length
    ? demarrage
        .map((p, i) => {
          const lent = p.exe && dureesDemarrage?.lents.find((l) => l.exe === p.exe);
          return `<li class="${p.actif ? '' : 'inactif'}">
            <div class="info"><strong>${esc(p.nom.replace(/\.lnk$/i, ''))}</strong><small title="${esc(p.commande)}">${p.tous ? 'Tous les utilisateurs · ' : ''}${esc(p.commande)}</small></div>
            ${lent ? `<span class="retard" title="Windows l'a noté ${lent.fois} fois dans son journal de démarrage">+${nf(lent.retard, 1)} s au démarrage</span>` : ''}
            ${p.memoire ? `<div class="poids" title="En ce moment. Processeur utilisé depuis son lancement : ${nf(p.cpu_s, p.cpu_s < 10 ? 1 : 0)} s"><i style="--part:${(p.memoire / max).toFixed(3)}"></i><b>${texteMemoire(p.memoire)}</b></div>` : ''}
            <label class="bascule" title="${p.actif ? 'Désactiver' : 'Activer'}"><input type="checkbox" data-i="${i}" ${p.actif ? 'checked' : ''}><span></span></label>
          </li>`;
        })
        .join('')
    : '<li class="discret">Aucun programme ne se lance avec Windows.</li>';
  const l = dureesDemarrage?.demarrages || [], zone = $('#demarrage-durees');
  zone.hidden = !l.length;
  if (!l.length) return;
  const d = l.at(-1), haut = Math.max(...l.map((x) => x.total)), total = demarrage.reduce((t, p) => t + (p.actif && p.memoire ? p.memoire : 0), 0);
  zone.innerHTML = `<div><strong>${nf(d.total)} s</strong><small title="Jusqu'à ce que Windows ait fini de tout charger. Le Bureau, lui, est apparu en ${nf(d.bureau)} s.">dernier démarrage de Windows mesuré</small></div>
    ${total ? `<div><strong>${texteMemoire(total)}</strong><small>pris par ces programmes</small></div>` : ''}
    ${l.length > 2 ? `<div class="barres-demarrage" role="img" aria-label="Durée des ${l.length} derniers démarrages, de ${nf(Math.min(...l.map((x) => x.total)))} à ${nf(haut)} secondes">${l.map((x) => `<span title="${new Date(x.date * 1000).toLocaleDateString('fr-CH', { day: 'numeric', month: 'long' })} : ${nf(x.total)} s"><i style="height:${Math.max(6, (x.total / haut) * 100).toFixed(0)}%"></i></span>`).join('')}</div>` : ''}`;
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
    `<button class="tuile-ajout" data-ajout><span>+</span>Ajouter un jeu</button>`;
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
  // En boucle : les jeux se répartissent des deux côtés de celui du milieu
  const boucle = (k) => ((((k + ((n - 1) >> 1)) % n) + n) % n) - ((n - 1) >> 1);
  carrousel.i = ((carrousel.i % n) + n) % n;
  zone.querySelectorAll('.cr-jeu').forEach((b, k) => {
    const d = boucle(k - carrousel.i), a = Math.abs(d), s = Math.sign(d), avant = b.dataset.d;
    // Passé d'un bout à l'autre : il réapparaît de l'autre côté au lieu de traverser l'écran
    if (avant != null && carrousel.avant != null && Number(avant) - boucle(carrousel.i - carrousel.avant) !== d) {
      b.style.transition = 'none';
      if (!calme()) b.animate([{ opacity: 0 }, { opacity: a > 4 ? 0 : 1 - a * 0.13 }], 350);
      requestAnimationFrame(() => requestAnimationFrame(() => { b.style.transition = ''; }));
    }
    b.dataset.d = d;
    b.style.transform = d ? `translateX(${s * (196 + (a - 1) * 138)}px) translateZ(${-120 - a * 46}px) rotateY(${-s * 52}deg)` : 'translateZ(40px)';
    b.style.zIndex = 50 - a;
    b.style.opacity = a > 4 ? 0 : 1 - a * 0.13;
    b.style.pointerEvents = a > 4 ? 'none' : '';
    b.classList.toggle('actif', !d);
    b.tabIndex = d ? -1 : 0;
  });
  carrousel.avant = carrousel.i;
  const [p, i] = carrousel.jeux[carrousel.i], v = vignettes.get(p.nom), t = carrousel.stats?.[p.nom], opti = estOptimise(p);
  zone.style.setProperty('--teinte', teinte(p.nom));
  zone.querySelector('.cr-fond').style.backgroundImage = v?.image && v.genre !== 'icone' ? `url('${v.image}')` : '';
  zone.querySelectorAll('[data-pas]').forEach((b) => { b.disabled = n < 2; });
  zone.querySelector('.cr-pied').innerHTML = `<div class="cr-infos"><h2>${esc(p.nom)}</h2><p class="discret">${[t?.s && `${duree(t.s)} ces 30 derniers jours`, t?.fps && `${t.fps} FPS en moyenne`, opti ? 'Optimisé' : 'Pas encore optimisé'].filter(Boolean).join(' · ')}</p></div>
    <div class="boutons">${v?.jouable ? `<button class="principal" data-jouer="${i}">Jouer</button>` : ''}<button data-eclair="${i}">${opti ? 'Réoptimiser' : 'Optimiser'}</button>${t ? '<button data-stats-jeu>Statistiques</button>' : ''}<button data-reglages="${i}">Réglages</button></div>`;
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
  if (e.target.closest('[data-stats-jeu]')) { stats.jeu = carrousel.jeux[carrousel.i][0].nom; return allerA('fps'); }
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
  else if (b.hasAttribute('data-ajout')) $('#btn-jeux-ajouter').click();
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

let decollage = null;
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
  decollage?.fermer();
  // Jeu déjà ouvert : rien à attendre, donc pas de scène
  const scene = decollage = jeuActuel ? null : ouvrirDecollage($('#decollage'), { nom: p.nom, image: v?.image });
  const dire = (t) => (scene ? scene.dire(t) : toast(t, 6000));
  dire(actif ? 'Changement de compte Steam…' : 'Lancement…');
  try {
    dire(await invoke('jeu_lancer', { nom: p.nom, compte }));
    if (compte) p.compte_steam = compte;
  } catch (err) {
    scene?.fermer();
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
  chargerTechnos(jeuOuvert);
  $('#fenetre-jeu').hidden = false;
  $('#fenetre-jeu [data-fermer]')?.focus();
}
function fermerFenetreJeu() {
  $('#fenetre-jeu').hidden = true;
  jeuOuvert = null;
}

/** DLSS, FSR, Reflex… : cherchés dans les fichiers du jeu une fois par ouverture de l'app */
const technosJeux = new Map();
async function chargerTechnos(p) {
  if (technosJeux.has(p.nom)) return;
  const [liste, sessions] = await Promise.all([invoke('jeu_technos', { nom: p.nom }).catch(() => null), invoke('sessions').catch(() => [])]);
  if (!liste) return;
  const carte = (derniereAnalyse?.gpus || []).map((g) => g.nom).sort((a, b) => /rtx|arc|\brx\b/i.test(b) - /rtx|arc|\brx\b/i.test(a))[0] || '';
  technosJeux.set(p.nom, lireTechnos(liste, carte, sessions, p.nom));
  if (jeuOuvert === p) afficherTechnos(p, true);
}
function afficherTechnos(p, neuf = false) {
  const t = technosJeux.get(p.nom), zone = $('#fj-technos');
  if (!t || !zone) return;
  zone.hidden = false;
  zone.classList.toggle('neuf', neuf);
  zone.innerHTML = `<div class="jeu-config-entete"><strong>Dans ce jeu</strong></div><ul>${t.pastilles.map((x, k) => `<li style="--k:${k}" title="${esc(x.texte)}${x.detail ? ` Version ${esc(x.detail)}.` : ''}">${esc(x.nom)}</li>`).join('')}</ul>${t.conseil ? `<p class="note">${esc(t.conseil)}</p>` : ''}`;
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
      ${
        c.copies?.length
          ? `<details class="fj-copies"><summary title="Une copie est gardée après chaque partie. Utile si le jeu a tout remis à zéro.">Réglages d'avant (${c.copies.length})</summary><ul>${c.copies
              .map((x) => `<li><span>${dateCourte(x.t)}</span><span class="discret">${x.differences} différence${x.differences > 1 ? 's' : ''}</span>${c.en_cours ? '' : `<button class="petit" data-config-copie="${Number(x.t)}">Remettre</button>`}</li>`)
              .join('')}</ul></details>`
          : ''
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
    <div id="fj-technos" class="fj-section" hidden></div>
    <div class="boutons fj-pied">
      <button class="discret-btn danger" data-retirer>Retirer de la liste</button>
      <button class="principal" data-fermer>Fermer</button>
    </div>`;
  afficherTechnos(p);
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
    } else if (b.dataset.configCopie) {
      await appel('jeux_config_remettre', { id: c.id, t: Number(b.dataset.configCopie) }, b);
      toast('Réglages remis. Ceux d\'avant sont gardés aussi.');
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

/** Aperçu du compteur en jeu, dans le coin choisi */
function afficherCompteur() {
  const ecran = $('#overlay-ecran'), coin = ['hd', 'bg', 'bd'].includes(reglages.overlay_coin) ? reglages.overlay_coin : 'hg';
  ecran.dataset.coin = coin;
  ecran.querySelectorAll('[data-coin]').forEach((b) => { b.setAttribute('aria-checked', b.dataset.coin === coin); b.tabIndex = b.dataset.coin === coin ? 0 : -1; });
  ecran.querySelector('svg').style.display = reglages.overlay_courbe ? '' : 'none';
  ecran.querySelector('.cr-apercu span').hidden = !reglages.overlay_details;
}
function choisirCoin(coin) {
  reglages.overlay_coin = coin;
  sauverReglages();
  afficherCompteur();
}
$('#overlay-ecran').addEventListener('click', (e) => e.target.dataset.coin && e.target.tagName === 'BUTTON' && choisirCoin(e.target.dataset.coin));
$('#overlay-ecran').addEventListener('keydown', (e) => {
  const [v, h] = $('#overlay-ecran').dataset.coin, n = { ArrowUp: `h${h}`, ArrowDown: `b${h}`, ArrowLeft: `${v}g`, ArrowRight: `${v}d` }[e.key];
  if (!n) return;
  e.preventDefault();
  choisirCoin(n);
  $(`#overlay-ecran button[data-coin="${n}"]`).focus();
});

function afficherReglages() {
  $('#boost-auto').checked = reglages.boost_auto;
  $('#boost-max').checked = reglages.boost_max;
  $('#mesure-fps').checked = reglages.mesure_fps;
  $('#overlay').checked = reglages.overlay;
  $('#overlay-details').checked = reglages.overlay_details;
  $('#overlay-courbe').checked = reglages.overlay_courbe;
  afficherCompteur();
  $('#veille-connexion').checked = reglages.veille_connexion;
  $('#bilan-partie').checked = reglages.bilan_partie;
  $('#moniteur-auto').checked = reglages.moniteur_auto;
  $('#moniteur-reste').checked = reglages.moniteur_reste;
  $('#ligne-moniteur-reste').hidden = !reglages.moniteur_auto;
  $('#ligne-overlay-details').hidden = !reglages.overlay;
  afficherSauvegarde();
  $('#maj-auto').checked = reglages.maj_auto;
  $('#nettoyage-auto').checked = reglages.nettoyage_auto;
  $('#couleurs-en-jeu').checked = reglages.couleurs_en_jeu;
  $('#priorite-basse').checked = reglages.priorite_basse;
  $('#discord').checked = reglages.discord;
  $('#ligne-discord').hidden = !etat.discord;
  $('#fond-liste').innerHTML = reglages.priorite_basse_applis.length
    ? reglages.priorite_basse_applis.map((a, i) => `<span class="puce">${esc(a)}<button data-retirer="${i}" title="Retirer">✕</button></span>`).join('')
    : '<span class="discret">Aucun programme.</span>';
  $('#fermer-liste').innerHTML = reglages.fermer_applis.length
    ? reglages.fermer_applis.map((a, i) => `<span class="puce">${esc(a)}<button data-retirer="${i}" title="Retirer">✕</button></span>`).join('')
    : '<span class="discret">Aucun programme.</span>';
}

for (const [id, champ] of [['#boost-auto', 'boost_auto'], ['#boost-max', 'boost_max'], ['#mesure-fps', 'mesure_fps'], ['#overlay', 'overlay'], ['#overlay-details', 'overlay_details'], ['#moniteur-auto', 'moniteur_auto'], ['#moniteur-reste', 'moniteur_reste'], ['#overlay-courbe', 'overlay_courbe'], ['#veille-connexion', 'veille_connexion'], ['#bilan-partie', 'bilan_partie'], ['#maj-auto', 'maj_auto'], ['#nettoyage-auto', 'nettoyage_auto'], ['#couleurs-en-jeu', 'couleurs_en_jeu'], ['#priorite-basse', 'priorite_basse'], ['#discord', 'discord']]) {
  $(id).addEventListener('change', (e) => {
    reglages[champ] = e.target.checked;
    sauverReglages();
    if (champ === 'overlay') $('#ligne-overlay-details').hidden = !e.target.checked;
    if (champ === 'moniteur_auto') { $('#ligne-moniteur-reste').hidden = !e.target.checked; if (!e.target.checked && reglages.moniteur_reste) invoke('moniteur_fermer'); }
    if (champ === 'moniteur_reste') e.target.checked ? moniteurSiPossible() : invoke('moniteur_fermer');
    if (champ.startsWith('overlay')) afficherCompteur();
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

listen('jeu', (e) => {
  if (e.payload) decollage?.partir(e.payload.actions);
  afficherJeu(e.payload);
});
listen('fps', (e) => ($('#jeu-fps').textContent = Math.round(e.payload)));

/* ---------- Tableau de bord ---------- */

const tableau = { derniere: null, charge: false, materiel: null };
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

/** FPS en baisse dans un jeu : prévenir, avec ce qui a changé au même moment */
let baisseVue = null;
const CAUSES = {
  chaleur: (c) => `Ta carte graphique chauffe trop${c.temp ? ` (${c.temp} °C)` : ''} et ralentit : nettoie la poussière.`,
  plafond: (c) => `Une limite${c.fps ? ` à ${c.fps} FPS` : ' de FPS'} est apparue : regarde dans le jeu et dans le pilote.`,
  vram: () => 'Ta mémoire vidéo est pleine : baisse la qualité des textures.',
  fond: (c) => `${nomProgramme(c.nom)} prend ${nf(c.cpu, 1)} % du processeur pendant tes parties, ce n'était pas le cas avant.`,
  pilote: (c) => `Le pilote ${c.apres} est arrivé au même moment (avant : ${c.avant}).`,
  jeu: (c) => `${c.jeu} a été mis à jour juste avant.`,
  windows: () => 'Windows a été mis à jour juste avant.',
  annulations: (c) => `${c.ids.length > 1 ? `${c.ids.length} optimisations ont été annulées` : 'Une optimisation a été annulée'} juste avant.`,
  optimisations: (c) => `${c.ids.length > 1 ? `${c.ids.length} optimisations ont été activées` : 'Une optimisation a été activée'} juste avant.`,
  overclocking: (c) => c.ids.at(-1) === '0' ? 'Ton overclocking a été retiré juste avant.' : 'Ton overclocking a changé juste avant.',
  temperature: (c) => `Ta carte graphique est plus chaude qu'avant : ${c.temp} °C, soit ${c.plus} de plus.`,
};
function afficherBaisse(sessions, journal) {
  extraAnalyse.poussiere = plusChaud(sessions, Date.now() / 1000);
  const b = baisse(sessions, journal), cle = b && `${b.jeu}|${b.depuis}`;
  baisseVue = b && localStorage.getItem('baisseIgnoree') !== cle ? { ...b, cle } : null;
  $('#carte-baisse').hidden = !baisseVue;
  if (!baisseVue) return;
  const texte = CAUSES[b.cause?.genre]?.(b.cause) || (b.jeuPareil ? 'Des graphismes montés dans le jeu ?' : 'Une mise à jour du jeu, ou des graphismes montés ?');
  $('#baisse-titre').textContent = `${Math.round(-b.pct)} % de FPS en moins sur ${b.jeu}`;
  $('#baisse-texte').textContent = `${b.avant} → ${b.apres} FPS depuis le ${new Date(b.depuis * 1000).toLocaleDateString('fr-CH', { day: 'numeric', month: 'long' })}. ${texte}`;
  afficherChanges(b);
}

/** Pastilles « Aussi au même moment » : tout ce qui a changé, sauf la cause déjà dite */
const PASTILLES = {
  pilote: (c) => [`Pilote ${c.apres}`, `Avant : ${c.avant}`],
  jeu: () => ['Mise à jour du jeu', ''],
  windows: (c) => ['Mise à jour de Windows', `${c.avant} → ${c.apres}`],
  optimisations: (c) => [`${c.ids.length} optimisation${c.ids.length > 1 ? 's' : ''} activée${c.ids.length > 1 ? 's' : ''}`, ''],
  annulations: (c) => [`${c.ids.length} optimisation${c.ids.length > 1 ? 's' : ''} annulée${c.ids.length > 1 ? 's' : ''}`, ''],
  overclocking: () => ['Overclocking', ''],
};
async function afficherChanges(b) {
  const l = b.changes.filter((c) => c.genre !== b.cause?.genre).map((c) => PASTILLES[c.genre]?.(c)).filter(Boolean);
  // Lus seulement quand il y a une baisse à expliquer
  const noms = installes(await invoke('programmes_liste').catch(() => []), b.bonne, b.depuis);
  if (baisseVue?.depuis !== b.depuis) return;
  const montres = noms.length > 4 ? 3 : 4;
  l.push(...noms.slice(0, montres).map((n) => [n, 'Installé ou mis à jour']));
  if (noms.length > 4) l.push([`+ ${noms.length - 3} programmes`, noms.slice(3).join('\n')]);
  $('#baisse-changes').hidden = !l.length;
  $('#baisse-changes').innerHTML = `<small>${b.cause ? 'Aussi au même moment' : 'Changé au même moment'}</small>${l.map(([t, d]) => `<span title="${esc(d)}">${esc(t)}</span>`).join('')}`;
}
$('#btn-baisse-ok').addEventListener('click', () => {
  localStorage.setItem('baisseIgnoree', baisseVue.cle);
  $('#carte-baisse').hidden = true;
});
$('#btn-baisse').addEventListener('click', async () => {
  const { depuis, jeu } = baisseVue;
  allerA('fps');
  await chargerSessions();
  const s = sessionsFps.find((x) => x.debut === depuis && x.jeu === jeu);
  if (s?.courbe?.length) afficherCourbe(s);
});

async function chargerTableau() {
  tableau.charge = true;
  const [sessions, cartesJeux] = await Promise.all([invoke('sessions').catch(() => []), vignettes.size ? null : invoke('jeux_cartes').catch(() => null)]);
  if (cartesJeux) vignettes = new Map(cartesJeux.map((c) => [c.nom, c]));
  afficherSemaine(sessions);
  afficherDerniere(sessions.filter((s) => s.duree_s >= 60).at(-1));
  afficherJeuxRapides(sessions);
  majSante();
  afficherR6Cagoule();
  afficherAnnee(sessions);
  afficherBaisse(sessions, await invoke('changements').catch(() => []));
  annoncerTrophees(sessions);
  afficherRemise(await invoke('jeux_configs').catch(() => []));
}

/* ---------- Un jeu a perdu ses réglages ---------- */
let remise = null;
const remisesVues = () => { try { return JSON.parse(localStorage.getItem('remisesVues')) || {}; } catch { return {}; } };
const noterRemise = (id, t) => localStorage.setItem('remisesVues', JSON.stringify({ ...remisesVues(), [id]: t }));
function afficherRemise(configs) {
  remise = remiseAZero(configs, remisesVues());
  $('#carte-remise').hidden = !remise;
  if (!remise) return;
  $('#remise-titre').textContent = `${remise.nom} a changé ${remise.differences} réglages d'un coup`;
  $('#remise-texte').textContent = `Une mise à jour les a sûrement remis à zéro. Les tiens du ${dateCourte(remise.t)} sont gardés.`;
}
$('#btn-remise-ok').addEventListener('click', () => {
  noterRemise(remise.id, remise.t);
  $('#carte-remise').hidden = true;
});
$('#btn-remise').addEventListener('click', async (e) => {
  const { id, t, nom } = remise;
  await appel('jeux_config_remettre', { id, t }, e.currentTarget);
  toast(`Tes réglages de ${nom} sont revenus.`);
  configsJeux = await invoke('jeux_configs').catch(() => configsJeux);
  noterRemise(id, Math.max(t, vuJusqua(configsJeux.find((c) => c.id === id))));
  afficherRemise(configsJeux);
});

/* ---------- Trophées ---------- */
const trophees = { scene: null, etat: [], choisi: null };

async function lireTrophees(sessions) {
  if (!tweaks.length) tweaks = await invoke('tweaks_liste').catch(() => []);
  const etat = calculer({ sessions, optimisations: tweaks.filter((t) => t.disponible && t.actif).length, score: scoreAffiche });
  let vus = null;
  try { vus = JSON.parse(localStorage.getItem('trophees')); } catch {}
  const r = comparer(etat, vus);
  try { localStorage.setItem('trophees', JSON.stringify(r.vus)); } catch {}
  return { etat, nouveaux: r.nouveaux };
}
/** Au tableau de bord : un mot quand un niveau vient d'être gagné */
const pointTrophee = (oui) => document.querySelectorAll('nav [data-groupe="jeux"], .onglets-page [data-page="trophees"]').forEach((x) => x.classList.toggle('tr-nouveau', oui));
async function annoncerTrophees(sessions) {
  const { nouveaux } = await lireTrophees(sessions);
  if (!nouveaux.length) return;
  const t = nouveaux.sort((a, b) => b.niveau - a.niveau)[0];
  trophees.choisi = t.id;
  pointTrophee(true);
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
    <p class="tr-valeur"><strong>${nombreTr(t.valeur)}</strong> ${esc(t.valeur < 2 ? t.unite.replace(/s$/, '') : t.unite)}</p>
    <div class="tr-paliers">${t.paliers.map((p, i) => `<div class="n${i + 1}${t.niveau > i ? ' gagne' : ''}" title="${NIVEAUX[i]} : ${nombreTr(p)} ${esc(t.unite)}"><i style="--p:${t.niveau > i ? 100 : t.niveau === i ? Math.round(t.progres * 100) : 0}%"></i><span>${nombreTr(p)}</span></div>`).join('')}</div>
    <p class="discret">${t.prochain == null ? 'Niveau maximum atteint.' : `Encore ${nombreTr(Math.max(0, t.prochain - t.valeur))} pour le niveau ${NIVEAUX[t.niveau]}.`}</p></div>`;
}
const medaillesDessinees = new Map();
async function chargerTrophees() {
  trophees.ouvert = true;
  pointTrophee(false);
  const { etat } = await lireTrophees(tableau.sessions || (await invoke('sessions').catch(() => [])));
  if (!trophees.ouvert) return;
  // Les plus beaux d'abord, puis ceux qui sont les plus proches
  trophees.etat = etat.sort((a, b) => b.niveau - a.niveau || b.progres - a.progres);
  $('#tr-total').textContent = `${etat.reduce((n, t) => n + t.niveau, 0)} sur ${etat.length * NIVEAUX.length}`;
  $('#tr-grille').innerHTML = etat.map((t) => `<button class="tr-tuile n${t.niveau}" data-id="${t.id}" aria-pressed="false"><canvas width="180" height="180" aria-hidden="true"></canvas><strong>${esc(t.titre)}</strong><small>${t.prochain == null ? 'Niveau maximum' : `${nombreTr(t.valeur)} / ${nombreTr(t.prochain)}`}</small><i style="--p:${Math.round(t.progres * 100)}%"></i></button>`).join('');
  if (!trophees.scene) {
    try {
      const scene = await creerTrophees3d($('#tr-scene'), etat);
      if (!trophees.ouvert) return scene.detruire();
      trophees.scene?.detruire();
      trophees.scene = scene;
    } catch { $('#tr-scene').hidden = true; $('#tr-grille').classList.add('sans-3d'); }
  }
  // Petites médailles : gardées d'une ouverture à l'autre tant que le niveau n'a pas changé
  const toiles = new Map([...document.querySelectorAll('#tr-grille .tr-tuile')].map((b) => [b.dataset.id, b.querySelector('canvas')]));
  const copier = (t, source, y, c) => {
    const toile = toiles.get(t.id);
    toile.getContext('2d').drawImage(source, 0, y, c, c, 0, 0, toile.width, toile.height);
    toile.classList.add('pret');
  };
  const connue = (t) => medaillesDessinees.get(t.id)?.niveau === t.niveau;
  etat.filter(connue).forEach((t) => copier(t, medaillesDessinees.get(t.id).toile, 0, 180));
  trophees.scene?.vignettes(etat.filter((t) => !connue(t)), (t, source, y, c) => {
    copier(t, source, y, c);
    medaillesDessinees.set(t.id, { niveau: t.niveau, toile: toiles.get(t.id) });
  });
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
  const debut = tableau.jours[0].debut, fin = tableau.finSemaine;
  const d = resumerSemaine({ sessions: tableau.semaine, jours: tableau.jours });
  const jour = (t, o) => new Date(t * 1000).toLocaleDateString('fr-CH', o);
  await dessinerSemaineCarte($('#ps-toile'), d, { titre: `Du ${jour(debut, { day: 'numeric' })} au ${jour(fin - 7200, { day: 'numeric', month: 'long' })}` });
  ouvrirPartage(`Ma semaine ${jourFichier(debut)}`, e.currentTarget ?? $('#tb-semaine-partager'));
});
const jourFichier = (t) => new Date(t * 1000).toLocaleDateString('fr-CH').replaceAll('.', '-');
/** Aperçu de l'image dessinée dans #ps-toile ; `retour` reprend le focus à la fermeture */
const partage = { nom: '', retour: null };
function ouvrirPartage(nom, retour) {
  Object.assign(partage, { nom, retour });
  $('#partage-semaine').hidden = false;
  $('#ps-copier').focus();
}
$('#pc3d-partager').addEventListener('click', async () => {
  const [bancs, sessions] = await Promise.all([invoke('benchmarks').catch(() => []), invoke('sessions').catch(() => [])]);
  await dessinerConfig($('#ps-toile'), resumerConfig(derniereAnalyse, { bench: bancs.at(-1), sessions }), pc3d.vue?.photo(1000, 800));
  ouvrirPartage(`Ma config ${jourFichier(Date.now() / 1000)}`, $('#pc3d-partager'));
});
const duel = monterDuel({
  signaler: (t) => toast(t, 6000),
  occuper: (oui) => pc3d.vue?.figer(oui),
  async moi() {
    if (!derniereAnalyse) return null;
    const [tous, sessions] = await Promise.all([invoke('benchmarks').catch(() => []), invoke('sessions').catch(() => [])]);
    return { nom: '', lignes: resumerConfig(derniereAnalyse).lignes, bench: tous.at(-1) || null, fps: fpsParJeu(sessions), materiel: materielPc(derniereAnalyse) };
  },
});
$('#pc3d-duel').addEventListener('click', duel.ouvrir);
const tourne = monterTourne({
  invoke, signaler: (t) => toast(t, 5000),
  // Le disque le plus libre : c'est là qu'un nouveau jeu irait
  moi: async () => ({ analyse: derniereAnalyse, libreGo: await invoke('disques_rapides').then((l) => (l.length ? Math.max(...l.map((d) => d.libre)) / 1e9 : null)).catch(() => null) }),
});
$('#btn-tourne').addEventListener('click', tourne.ouvrir);
const extinction = monterExtinction({ invoke, listen, signaler: (t) => toast(t, 5000) });
const imageSemaine = () => new Promise((ok, non) => $('#ps-toile').toBlob((b) => (b ? ok(b) : non(new Error('image vide'))), 'image/png'));
const fermerSemaine = () => { $('#partage-semaine').hidden = true; partage.retour?.focus(); };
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
  lu.onload = () => appel('image_enregistrer', { nom: partage.nom, donnees: lu.result.split(',')[1] }, e.target).then(() => toast('Image enregistrée dans Images\\FPS Cagoule.')).catch(() => {});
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

$('#jeu-derniere').addEventListener('click', (e) => e.target.closest('#tb-retenir') && allerA('fps'));
function afficherDerniere(s) {
  tableau.derniere = s || null;
  if (s) {
    $('#jeu-derniere').innerHTML = `
      <div class="jeu-ligne"><strong>${esc(s.jeu)}</strong>${s.boost ? '<span class="badge accent">Boosté</span>' : ''}</div>
      <span class="tb-etiquette">${quand(s.debut)} · ${duree(s.duree_s)}${s.temp_gpu ? ` · carte graphique ${s.temp_gpu} °C au plus` : ''}</span>
      ${s.moyenne > 0 ? `<div class="tb-derniere-chiffres"><div><strong>${Math.round(s.moyenne)}</strong><small>FPS moyen</small></div><div><strong>${Math.round(s.low1)}</strong><small>1 % low</small></div></div>` : ''}
      ${miniCourbe(s.courbe)}${aRetenir(s)}`;
  }
  afficherJeu(jeuActuel);
}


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

/* Ton année de jeu : proposée du 10 décembre à fin janvier */
const annee = monterAnnee({
  async partager(resume, photo) {
    await dessinerAnnee($('#ps-toile'), resume, photo);
    ouvrirPartage(`Mon année ${resume.annee}`, $('#btn-annee'));
  },
});
function afficherAnnee(sessions) {
  const r = annee.preparer(sessions, anneeARaconter());
  $('#carte-annee').hidden = !r || localStorage.getItem('anneeVue') === String(r.annee);
  if (!r) return;
  $('#annee-titre').textContent = `Ton année de jeu ${r.annee} est prête`;
  $('#annee-sous').textContent = `${r.parties} parties, ${r.jours.length} jours, une ville.`;
}
$('#btn-annee').addEventListener('click', (e) => annee.ouvrir(e.currentTarget));
$('#btn-annee-fermer').addEventListener('click', () => {
  memoriserLocal('anneeVue', $('#annee-titre').textContent.match(/\d{4}/)[0]);
  $('#carte-annee').hidden = true;
});

/** Les clips et Rainbow Six ont leur app depuis la 0.38 : carte affichée à ceux qui s'en servaient, tant qu'elle n'est pas installée */
async function afficherR6Cagoule() {
  const montrer = await invoke('r6_cagoule_a_installer').catch(() => false);
  $('#carte-r6-cagoule').hidden = !montrer || localStorage.getItem('r6CagouleVu') === '1';
}
$('#btn-r6-cagoule').addEventListener('click', (e) => appel('ouvrir_lien', { lien: 'https://github.com/lucas-chvnn-info/r6-cagoule/releases/latest' }, e.currentTarget).catch(() => {}));
$('#btn-r6-cagoule-fermer').addEventListener('click', () => {
  memoriserLocal('r6CagouleVu', '1');
  $('#carte-r6-cagoule').hidden = true;
});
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

const chargerCartes = (douce = false) => souvenirs.dabord('cartes', () => appel('reseau_cartes').catch(() => []), afficherCartes, douce);
function afficherCartes(cartes) {
  $('#cartes-reseau').innerHTML = cartes.length
    ? cartes
        .map(
          (c) =>
            `${ligne(c.nom, [c.wifi ? 'Wi-Fi' : 'Câble', bande(c), c.vitesse, c.wifi && signal(c.signal)].filter(Boolean).join(' · '))}<p class="discret">${esc(c.description)}</p>${
              cableLent(c) ? `<p class="alerte">Ton câble est bridé à ${esc(c.vitesse)} : change-le, ou essaie une autre prise de ta box.</p>` : ''}${
              c.wifi ? `<p class="alerte">${esc(conseilWifi(c))}</p>` : ''
            }`
        )
        .join('')
    : '<p class="discret">Aucune carte réseau connectée.</p>';
}

/* Ping sous charge : la courbe se dessine pendant le test, puis le verdict */
const PHASES_CHARGE = [['repos', 'Au repos'], ['descente', 'Téléchargement'], ['envoi', 'Envoi']];
let mesuresCharge = null;

function dessinerCharge(verdict = null) {
  const L = 1000, H = 150, max = Math.max(40, ...mesuresCharge.map((m) => m.ping ?? 0)) * 1.12;
  // Chaque phase a sa place, quel que soit le nombre de mesures déjà reçues
  const places = { repos: [0, 160, 20], descente: [180, 400, 45], envoi: [600, 400, 45] };
  const groupes = PHASES_CHARGE.map(([id, nom]) => {
    const [x0, l, prevues] = places[id], m = mesuresCharge.filter((x) => x.phase === id), n = Math.max(prevues, m.length);
    const pts = m.map((x, i) => ({ x: x0 + (i / (n - 1)) * l, y: x.ping == null ? null : H - (x.ping / max) * (H - 8) }));
    const recus = pts.filter((p) => p.y != null), trace = recus.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    return `<g class="ch-${id}"><title>${nom}</title><line class="ch-sol" x1="${x0}" x2="${x0 + l}" y1="${H}" y2="${H}"/>
      ${recus.length > 1 ? `<polygon points="${recus[0].x.toFixed(1)},${H} ${trace} ${recus.at(-1).x.toFixed(1)},${H}"/><polyline points="${trace}"/>` : ''}
      ${pts.filter((p) => p.y == null).map((p) => `<line class="ch-perte" x1="${p.x.toFixed(1)}" x2="${p.x.toFixed(1)}" y1="${H - 14}" y2="${H}"/>`).join('')}</g>`;
  }).join('');
  const enCours = mesuresCharge.at(-1)?.phase;
  const chiffre = (id) => {
    const p = verdict?.[id], dernier = mesuresCharge.filter((m) => m.phase === id && m.ping != null).at(-1);
    const ping = p ? p.ping : dernier?.ping;
    return `${ping == null ? (p ? 'aucune réponse' : '–') : `${ping} ms`}${p?.mbps ? `<small>${Math.round(p.mbps)} Mbit/s</small>` : ''}`;
  };
  $('#charge-resultat').innerHTML = `${verdict ? `<div class="charge-verdict"><strong class="n${verdict.niveau}">${verdict.titre}</strong><p class="discret">${esc(verdict.conseil)}</p></div>` : ''}
    <svg class="charge-courbe" viewBox="0 0 ${L} ${H + 1}" preserveAspectRatio="none" role="img" aria-label="Ping au repos, pendant un téléchargement et pendant un envoi">${groupes}</svg>
    <div class="charge-phases">${PHASES_CHARGE.map(([id, nom]) => `<div class="${!verdict && id === enCours ? 'en-cours' : ''}"><small>${nom}</small><strong>${chiffre(id)}</strong></div>`).join('')}</div>`;
}
listen('charge_mesure', ({ payload }) => {
  if (!mesuresCharge) return;
  mesuresCharge.push(payload);
  if (!document.hidden && $('#page-tests').classList.contains('actif')) dessinerCharge();
});
// Relevé après relevé, tant que la carte est à l'écran
let quiEnCours = false;
$('#btn-qui').addEventListener('click', async () => {
  const b = $('#btn-qui'), liste = $('#qui-liste');
  if (quiEnCours) { quiEnCours = false; b.textContent = 'Regarder'; return; }
  quiEnCours = true;
  b.textContent = 'Arrêter';
  if (!liste.children.length) liste.innerHTML = '<li class="discret">Mesure en cours…</li>';
  try {
    while (quiEnCours && !document.hidden && $('#carte-qui').offsetParent) {
      const l = await invoke('reseau_programmes');
      const max = Math.max(...l.map((d) => Math.max(d.recu, d.envoye)), 10), debit = (v) => `${nf(v, v < 10 ? 1 : 0)} Mb/s`;
      liste.innerHTML = l.length
        ? l.map((d) => { const envoie = d.envoye > d.recu, v = envoie ? d.envoye : d.recu; return `<li><span>${esc(/^svchost\.exe$/i.test(d.nom) ? 'Windows (mises à jour, services)' : nomReseau(d.nom))}</span><span class="mini-barre"><div style="width:${(v / max) * 100}%"></div></span><span class="mo">${debit(v)}</span><span class="discret petit-texte">${envoie ? 'envoie' : 'télécharge'}</span></li>`; }).join('')
        : '<li class="discret">Rien ne télécharge en ce moment.</li>';
    }
  } catch (e) { liste.innerHTML = `<li class="discret">${esc(String(e))}</li>`; }
  quiEnCours = false;
  b.textContent = 'Regarder';
});
$('#btn-charge').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  mesuresCharge = [];
  b.disabled = true;
  b.textContent = 'Test en cours…';
  dessinerCharge();
  try {
    const verdict = jugerCharge(await appel('reseau_charge'));
    dessinerCharge(verdict);
  } catch {
    // Le message d'erreur est déjà affiché
    $('#charge-resultat').innerHTML = '';
  } finally {
    mesuresCharge = null;
    b.disabled = false;
    b.textContent = 'Relancer le test';
  }
});

/* ---------- Ping dans le monde ---------- */

const globe = { scene: null, regions: null, mesure: false, ouvert: false };
const TEINTE_PING = { top: 0, bien: 1, moyen: 2, loin: 3, rien: 4 };

function afficherGlobe() {
  const l = globe.regions, ici = depart(Intl.DateTimeFormat().resolvedOptions().timeZone, l);
  if (l) {
    const ok = l.filter((r) => r.ms != null), pire = Math.max(...ok.map((r) => r.ms), 1);
    $('#globe-resume').textContent = ok.length ? `Le plus proche : ${ok[0].nom}, ${nf(ok[0].ms)} ms.` : 'Aucune région ne répond : vérifie ta connexion.';
    const choix = $('#trajet-region'), garde = choix.value;
    choix.innerHTML = ok.map((r) => `<option value="${r.id}">${esc(r.nom)}</option>`).join('');
    if (ok.some((r) => r.id === garde)) choix.value = garde;
    bancs.noter('connexion', ok.length ? `${nf(ok[0].ms)} ms` : 'Pas de réponse', !ok.length);
    $('#globe-liste').innerHTML = l.map((r, i) => `<li class="${r.classe}" data-i="${i}" tabindex="0" title="${esc(r.mot)}" style="--p:${r.ms == null ? 0 : Math.max(3, (r.ms / pire) * 100)}%"><span>${esc(r.nom)}</span><i></i><strong>${r.ms == null ? '–' : `${nf(r.ms)} ms`}</strong></li>`).join('');
  }
  if (!globe.ouvert) return;
  globe.scene ||= creerGlobe3d($('#globe'), {
    surPlace(toi, la) {
      for (const [q, p] of [['#globe-toi', toi], ['#globe-la', la]]) { const n = $(q); n.hidden = !p?.vu; if (p) n.style.transform = `translate(${p.x + 9}px, ${p.y - 9}px)`; }
    },
    surEchec: () => $('#carte-globe').classList.add('sans-3d'),
  });
  globe.scene?.montrer(ici, (l || []).map((r) => ({ ...r, teinte: TEINTE_PING[r.classe] })));
}
async function mesurerRegions() {
  if (globe.mesure) return;
  globe.mesure = true;
  $('#btn-globe').disabled = true;
  try {
    globe.regions = classerRegions(await appel('reseau_regions', { ids: REGIONS.map((r) => r.id) }));
  } catch {
    $('#globe-resume').textContent = 'La mesure n\'a pas marché.';
  } finally {
    globe.mesure = false;
    $('#btn-globe').disabled = false;
  }
  afficherGlobe();
}
// Rempli plus bas, avec la sensibilité
let bancs = { ouvrir() {}, fermer() {}, pour() {}, montrer() {}, noter() {}, resultats: () => ({}) };
function ouvrirGlobe() {
  globe.ouvert = true;
  afficherGlobe();
  if (trajet.l) afficherTrajet();
  if (!globe.regions) mesurerRegions();
}
function fermerGlobe() {
  globe.ouvert = false;
  trajet.scene?.detruire();
  trajet.scene = null;
  globe.scene?.detruire();
  globe.scene = null;
}
$('#btn-globe').addEventListener('click', mesurerRegions);

/* ---------- Le trajet du ping, routeur par routeur ---------- */

const trajet = { l: null, region: null, scene: null, tour: 0 };
function afficherTrajet() {
  const { l, region } = trajet;
  $('#trajet-vue').hidden = l.length < 2;
  const ici = depart(Intl.DateTimeFormat().resolvedOptions().timeZone, globe.regions);
  $('#trajet-verdict').textContent = verdictTrajet(l, minimum(ici, region));
  if (l.length < 2) return;
  $('#trajet-la').textContent = region.nom;
  $('#trajet-zones').innerHTML = zonesTrajet(l).map((z) => `<div class="z${z.zone}"><span>${esc(z.nom)}</span><strong>${z.ms == null ? '–' : `${nf(z.ms)} ms`}</strong><small>${esc(z.detail || '')}</small></div>`).join('');
  if (!globe.ouvert) return;
  const bulle = $('#trajet-bulle');
  let vise = -1;
  trajet.scene ||= creerTrajet3d($('#trajet-scene'), {
    surPlace(p, ouvert) {
      const poser = (n, q, dx, dy) => { n.style.transform = `translate(${q.x}px, ${q.y}px) translate(${dx}, ${dy})`; };
      poser($('#trajet-toi'), p[0], '-50%', '34px');
      poser($('#trajet-la'), p.at(-1), '-50%', '-58px');
      $('#trajet-la').style.opacity = ouvert > 0.9 ? 1 : 0;
      if (p[vise]) poser(bulle, p[vise], '-50%', 'calc(-100% - 26px)');
    },
    surSurvol(i) {
      vise = i;
      const e = trajet.l[i];
      bulle.hidden = !e;
      if (e) bulle.innerHTML = `<strong>${e.serveur ? esc(trajet.region.nom) : e.zone === 0 ? 'Ta box' : esc(e.proprietaire || 'Routeur sans nom')}</strong><span>${e.ms == null ? 'Ne répond pas' : `${nf(e.cumul)} ms`}</span>`;
    },
    surEchec: () => $('#carte-trajet').classList.add('sans-3d'),
  });
  if (trajet.scene) trajet.scene.montrer(l);
  else $('#carte-trajet').classList.add('sans-3d');
}
async function suivreTrajet() {
  const id = $('#trajet-region').value, region = REGIONS.find((r) => r.id === id), tour = ++trajet.tour;
  if (!region) return;
  $('#trajet-verdict').textContent = `Je suis le trajet jusqu'à ${region.nom}…`;
  try {
    const r = await appel('reseau_trajet', { id }, $('#btn-trajet'));
    if (tour !== trajet.tour) return;
    Object.assign(trajet, { l: analyserTrajet(r.etapes, r.arrivee), region });
    afficherTrajet();
  } catch (e) {
    if (tour === trajet.tour) $('#trajet-verdict').textContent = String(e);
  }
}
$('#btn-trajet').addEventListener('click', suivreTrajet);
$('#trajet-region').addEventListener('change', () => { if (trajet.l) suivreTrajet(); });
{
  const liste = $('#globe-liste');
  const viser = (li) => {
    liste.querySelectorAll('li').forEach((x) => x.classList.toggle('vise', x === li));
    $('#globe-la').textContent = li ? globe.regions[li.dataset.i].nom : '';
    globe.scene?.choisir(li ? Number(li.dataset.i) : -1);
  };
  for (const n of ['pointerover', 'focusin']) liste.addEventListener(n, (e) => { const li = e.target.closest('li'); if (li && !li.classList.contains('vise')) viser(li); });
  for (const n of ['pointerleave', 'focusout']) liste.addEventListener(n, () => viser(null));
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

/* ---------- Souris : fréquence réelle et sensibilité d'un jeu à l'autre ---------- */

{
  const zone = $('#zone-souris'), toile = $('#souris-trace'), c = toile.getContext('2d');
  // pointerrawupdate donne chaque position envoyée par la souris ; pointermove est limité à la fréquence de l'écran
  const evenement = 'onpointerrawupdate' in window ? 'pointerrawupdate' : 'pointermove';
  let temps = [], points = [], image = 0, lu = 0;
  const vider = () => {
    temps = [];
    $('#souris-hz').textContent = 'Bouge ta souris ici';
    $('#souris-avis').textContent = 'vite et en rond, 2 secondes';
    $('#souris-avis').className = '';
  };
  /** Chaque position reçue est un point : plus la souris est rapide, plus le trait est plein */
  const dessiner = (maintenant) => {
    points = points.filter((p) => maintenant - p.t < 700);
    c.clearRect(0, 0, toile.width, toile.height);
    const e = devicePixelRatio;
    for (const p of points) {
      const age = Math.max(0, (maintenant - p.t) / 700);
      c.fillStyle = `rgba(111, 157, 255, ${(1 - age) * 0.9})`;
      c.beginPath();
      c.arc(p.x * e, p.y * e, (2.6 - age * 1.6) * e, 0, 7);
      c.fill();
    }
    image = points.length ? requestAnimationFrame(dessiner) : 0;
  };
  const afficher = () => {
    const r = frequenceSouris(temps);
    if (!r) return;
    const avis = avisSouris(r.hz);
    $('#souris-hz').textContent = `${nf(r.hz)} Hz`;
    $('#souris-avis').textContent = avis.texte;
    $('#souris-avis').className = avis.classe;
    bancs.noter('souris', `${nf(r.hz)} Hz`, avis.classe === 'alerte');
  };
  zone.addEventListener('pointerenter', () => {
    const { width, height } = zone.getBoundingClientRect();
    toile.width = width * devicePixelRatio;
    toile.height = height * devicePixelRatio;
  });
  zone.addEventListener(evenement, (e) => {
    // Une souris rapide envoie plusieurs positions à la fois : il faut toutes les compter
    const lot = e.getCoalescedEvents?.() || [], bord = zone.getBoundingClientRect();
    for (const x of lot.length ? lot : [e]) {
      temps.push(x.timeStamp);
      points.push({ t: x.timeStamp, x: x.clientX - bord.left, y: x.clientY - bord.top });
    }
    if (temps.length > 24000) temps = temps.slice(-16000);
    if (points.length > 1200) points = points.slice(-1200);
    image ||= requestAnimationFrame(dessiner);
    if (e.timeStamp - lu > 250) {
      lu = e.timeStamp;
      afficher();
    }
  });
  zone.addEventListener('dblclick', vider);

  const choix = { jeu: 'r6', sensi: 10, dpi: 800, ...JSON.parse(localStorage.getItem('sensibilite') || '{}') };
  if (!JEUX_SENSI[choix.jeu]) choix.jeu = 'r6';
  $('#sensi-jeu').innerHTML = Object.entries(JEUX_SENSI).map(([id, [nom]]) => `<option value="${id}">${nom}</option>`).join('');
  const champs = { jeu: $('#sensi-jeu'), sensi: $('#sensi-valeur'), dpi: $('#sensi-dpi') };
  for (const [k, el] of Object.entries(champs)) el.value = String(choix[k]).replace('.', ',');
  const calculer = () => {
    const nombre = (el) => { const v = Number(el.value.trim().replace(',', '.')); return v > 0 && v < 100000 ? v : null; };
    const jeu = champs.jeu.value, sensi = nombre(champs.sensi), dpi = nombre(champs.dpi), tour = cmParTour(jeu, sensi, dpi);
    $('#sensi-tour').textContent = tour ? `${nf(tour, 1)} cm de souris pour faire un tour complet` : 'Mets ta sensibilité et ton DPI.';
    $('#sensi-liste').innerHTML = !sensi ? '' : convertir(jeu, sensi).map((x) => `<li${x.arrondi ? ' title="Le réglage de ce jeu est trop grossier pour tomber juste : c\'est le plus proche."' : ''}><span>${x.nom}</span><b>${x.arrondi ? '≈ ' : ''}${x.sensi.replace('.', ',')}</b></li>`).join('');
    if (sensi && dpi) localStorage.setItem('sensibilite', JSON.stringify({ jeu, sensi, dpi }));
  };
  // En changeant de jeu, la visée reste la même : la sensibilité est convertie
  let jeuAvant = choix.jeu;
  champs.jeu.addEventListener('change', () => {
    const v = Number(champs.sensi.value.replace(',', '.')), x = v > 0 && convertir(jeuAvant, v).find((y) => y.id === champs.jeu.value);
    if (x) champs.sensi.value = x.sensi.replace('.', ',');
    jeuAvant = champs.jeu.value;
    calculer();
  });
  champs.sensi.addEventListener('input', calculer);
  champs.dpi.addEventListener('input', calculer);
  calculer();
  const noter = (id) => (texte, alerte) => bancs.noter(id, texte, alerte);
  const visee = monterVisee({
    afficherResultat: noter('visee'),
    signaler: toast,
    lirePas: () => {
      const [sensi, dpi] = [champs.sensi, champs.dpi].map((el) => Number(el.value.trim().replace(',', '.')));
      return sensi > 0 && dpi > 0 ? JEUX_SENSI[champs.jeu.value][1] * sensi : null;
    },
  });
  const vide = { ouvrir() {}, fermer() {} };
  bancs = monterBancs({
    connexion: { ouvrir: ouvrirGlobe, fermer: fermerGlobe }, souris: vide, visee,
    saccades: monterCoupures({ noter: noter('saccades'), appel, listen, aller: allerA, hz: () => derniereAnalyse?.gpus?.find((g) => g.hz)?.hz || 0 }),
    casque: monterEcoute({ noter: noter('casque') }), micro: monterMicro({ noter: noter('micro') }), clavier: monterClavier({ noter: noter('clavier') }), manette: monterManette({ noter: noter('manette') }),
  });
  visee.noterRecord();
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
  // Une fréquence corrigée ici retire l'alerte de l'accueil
  noterEcrans(ecrans);
  if (derniereAnalyse) afficherScore();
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
              <div class="boutons">
                <button class="principal" data-action="mode">Appliquer</button>
                <button data-action="tester" title="Fréquence réelle, traînées, pixels morts, noirs et blancs, en plein écran">Tester l'écran</button>
              </div>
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
  if (b.dataset.action === 'tester') {
    const x = ecransListe.find((y) => y.id === id);
    if (!(await ouvrirTestEcran(x, b))) toast('Cet écran n\'est plus branché.');
    return;
  }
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

async function chargerPilotes(douce = false) {
  chargerGpu();
  const liste = appel('peripheriques').catch(() => null);
  if (!majWU) rechercherWU();
  if (!(await souvenirs.dabord('peripheriques', () => liste, noterPeripheriques, douce)) && !peripheriques.length) noterPeripheriques([]);
}
function noterPeripheriques(l) {
  peripheriques = l;
  const choisie = $('#classe-peripheriques').value;
  const cats = [...new Set(peripheriques.filter((p) => !INTERNES.has(p.classe)).map(categorie))].sort((a, b) => a.localeCompare(b, 'fr'));
  $('#classe-peripheriques').innerHTML = '<option value="">Toutes les catégories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  $('#classe-peripheriques').value = cats.includes(choisie) ? choisie : '';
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

/** Tes FPS avec chaque version du pilote graphique que tu as eue */
async function afficherPilotesFps() {
  const r = comparerPilotes(await invoke('sessions').catch(() => [])), zone = $('#pilotes-fps');
  zone.hidden = !r;
  if (!r) return;
  // « 591.44 » : numérotation NVIDIA
  const max = Math.max(...r.versions.map((v) => v.fps)), marque = /^\d{3}\.\d{2}$/.test(r.versions[0].version) ? 'nvidia' : 'amd';
  zone.innerHTML = `<div class="pf-tete"><div><h2>Tes FPS selon le pilote</h2><p class="${r.verdict === 'moins' ? 'alerte' : 'discret'}">${esc(r.texte)}</p></div>${r.revenir ? `<button class="petit" data-lien="${marque}" title="Choisis la version ${esc(r.revenir)}">Page des pilotes</button>` : ''}</div>
    <ul>${r.versions.map((v, k) => `<li class="${v.meilleur ? 'meilleur' : ''}" style="--k:${k};--l:${((v.fps / max) * 100).toFixed(1)}%"><span><b>${esc(v.version)}</b>${v.actuel ? '<em>Installé</em>' : ''}</span><i title="${v.parties} parties de ${esc(r.jeu)}"></i><strong>${v.fps}<small>FPS</small></strong></li>`).join('')}</ul>
    <p class="discret petit-texte">Moyenne sur ${esc(r.jeu)}</p>`;
}

$('#page-pilotes').addEventListener('click', (e) => {
  const lien = e.target.closest('[data-lien]')?.dataset.lien;
  if (lien) appel('ouvrir_lien', { lien: LIENS[lien] });
});

function afficherWU(l, frais) {
  $('#wu-resultats').innerHTML = l.length
    ? `<ul class="liste-wu">${l
        .map((m) => `<li><label><input type="checkbox" value="${esc(m.id)}" checked${frais ? '' : ' disabled'}><span>${esc(m.titre)}<small>${esc(m.fabricant || '')}${m.date ? ` · ${new Date(m.date).toLocaleDateString('fr-CH')}` : ''}${m.taille ? ` · ${Mo(m.taille)}` : ''}</small></span></label></li>`)
        .join('')}</ul><div class="boutons"><button class="principal" id="btn-wu-installer"${frais ? '' : ' disabled'}>Installer la sélection</button></div>`
    : frais ? '<p class="ok">Windows Update n\'a rien de plus récent.</p>' : '';
}
async function rechercherWU() {
  const b = $('#btn-wu');
  b.disabled = true;
  b.textContent = 'Recherche en cours…';
  try {
    // Windows Update met souvent plus de dix secondes : la dernière liste s'affiche en attendant, sans pouvoir être cochée
    await souvenirs.dabord('wu', () => appel('pilotes_wu_rechercher'), (l, frais) => {
      if (frais) majWU = l;
      afficherWU(l, frais);
      if (frais) afficherPeripheriques();
    }, false);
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
function nf(v, d = 0) { return Number(v).toLocaleString('fr-CH', { maximumFractionDigits: d, minimumFractionDigits: d }); }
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

monterEndurance({ jeuOuvert: () => !!etat.jeu || benchEnCours, signaler: toast, occuper: (oui) => { benchEnCours = oui; pc3d.vue?.figer(oui); } });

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

const chargerMemoire = (douce = false) => souvenirs.dabord('memoire', () => appel('memoire_programmes').catch(() => null), afficherMemoire, douce);
const ram = { vue: null, refus: false, m: null };
const enGo = (mo) => (mo >= 1024 ? `${nf(mo / 1024, 1)} Go` : `${nf(mo)} Mo`);
/** Nom affiché sur les barrettes : le programme montré, ou rien */
function nommerRam(q) {
  const p = ram.m?.programmes[q];
  $('#ram-nom').textContent = q == null || !ram.m ? '' : p ? `${nomProgramme(p.nom)} · ${enGo(p.mo)}` : q === -1 ? 'Windows et le reste' : `Libre · ${enGo(ram.m.libre_mo)}`;
  document.querySelectorAll('#ram-liste li').forEach((l, i) => l.classList.toggle('montre', i === q));
}
function montrerRam3d(m) {
  ram.m = m;
  const sans = () => { ram.vue = null; ram.refus = true; $('#carte-memoire').classList.add('sans-3d'); };
  if (!ram.vue && !ram.refus) try { ram.vue = creerMemoire3d($('#ram-3d'), { surCase: nommerRam, surEchec: sans }); } catch { sans(); }
  ram.vue?.montrer(m, derniereAnalyse?.ram?.length);
}
function afficherMemoire(m) {
  const occupe = Math.round((1 - m.libre_mo / m.totale_mo) * 100);
  const barre = $('#ram-barre');
  barre.style.width = `${occupe}%`;
  barre.style.background = occupe >= 90 ? 'var(--rouge)' : occupe >= 80 ? 'var(--orange)' : 'var(--accent)';
  $('#ram-texte').textContent = `${nf((m.totale_mo - m.libre_mo) / 1024, 1)} Go utilisés sur ${nf(m.totale_mo / 1024, 1)} Go (${occupe} %)`;
  montrerRam3d(m);
  const max = m.programmes[0]?.mo || 1;
  $('#ram-liste').innerHTML = m.programmes
    .map((p) => {
      const nom = nomProgramme(p.nom);
      return `<li><span>${esc(nom)}${p.processus > 1 ? ` <span class="discret">(${p.processus})</span>` : ''}</span>
        <span class="mini-barre"><div style="width:${(p.mo / max) * 100}%"></div></span>
        <span class="mo">${enGo(p.mo)}</span>
        ${p.protege ? '<span class="discret petit-texte">Windows</span>' : `<button class="petit discret-btn" data-fermer="${esc(p.nom)}" title="Fermer ${esc(nom)}">Fermer</button>`}</li>`;
    })
    .join('');
}

$('#btn-memoire').addEventListener('click', chargerMemoire);
$('#ram-liste').addEventListener('pointerover', (e) => { const l = e.target.closest('li'); if (l) { const q = [...l.parentNode.children].indexOf(l); ram.vue?.choisir(q); nommerRam(q); } });
$('#ram-liste').addEventListener('pointerleave', () => { ram.vue?.choisir(null); nommerRam(null); });
$('#ram-liste').addEventListener('click', async (e) => {
  const nom = e.target.closest('button')?.dataset.fermer;
  if (!nom) return;
  const lisible = nomProgramme(nom);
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

const chargerProcesseur = (douce = false) => souvenirs.dabord('processeur', () => appel('processeur').catch(() => null), afficherProcesseur, douce);
function afficherProcesseur(p) {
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
function ligneLimite(l, fond) {
  if (!l || !LIMITES[l.genre]) return '';
  let [nom, conseil] = LIMITES[l.genre];
  const gros = l.genre === 'cpu' && fond?.find((f) => !f.fixe && f.cpu >= 3);
  if (gros) conseil = `Ta carte graphique attend après lui, et ${esc(nomProgramme(gros.nom))} en prenait ${nf(gros.cpu, 1)} % à lui seul : ferme-le ou fais-le passer après le jeu.`;
  const jauge = (titre, v, aide) => (v == null ? '' : `<div class="li-jauge" title="${aide}"><span>${titre}</span><div class="barre"><div style="width:${Math.min(100, v)}%"></div></div><b>${v} %</b></div>`);
  return `<div class="limite">
    <div><small>Ce qui limite tes FPS</small><strong>${nom}${l.plafond ? ` (${l.plafond})` : ''}</strong><p>${conseil}</p>${l.vram >= 97 ? '<p class="alerte">La mémoire vidéo était pleine : baisse la qualité des textures pour éviter les saccades.</p>' : ''}${ramPleine(l) ? '<p class="alerte">La mémoire vive était pleine : ferme ton navigateur et tes autres programmes avant de jouer.</p>' : ''}</div>
    <div class="li-jauges">${jauge('Carte graphique', l.gpu, 'Charge moyenne pendant la partie')}${jauge('Processeur', l.cpu, 'Moyenne de tous les cœurs : un jeu n\'en utilise souvent que quelques-uns, elle peut donc rester basse même quand il est à la limite')}${jauge('Mémoire vidéo', l.vram, 'Maximum atteint pendant la partie')}${jauge('Mémoire vive', l.ram, 'Niveau tenu pendant au moins un quart de la partie')}</div>
  </div>`;
}

/** Programmes de fond qui ont pris du processeur pendant la partie */
function lignesFond(s) {
  if (!s.fond?.length) return '';
  const dans = (liste, nom) => (reglages?.[liste] || []).some((a) => a.toLowerCase() === nom.toLowerCase()), max = Math.max(4, s.fond[0].cpu);
  return `<div class="fond"><small title="Part du processeur entier prise en moyenne par chaque programme">Ce qui tournait en même temps</small>${s.fond.map((f) => {
    const etat = f.fixe ? '<em title="Windows, anti-triche, lanceur ou pilote : à laisser tranquille">Nécessaire</em>'
      : dans('fermer_applis', f.nom) ? '<em>Fermé en jeu</em>'
      : dans('priorite_basse_applis', f.nom) && reglages.priorite_basse ? '<em>Passe après le jeu</em>'
      : `<button class="petit" data-fond="${esc(f.nom)}" title="Il reste ouvert, mais le jeu est servi en premier (parties boostées)">Passer après le jeu</button>`;
    return `<div class="fond-ligne"><span title="${esc(f.nom)}">${esc(nomProgramme(f.nom))}</span><div class="barre"><div style="width:${((f.cpu / max) * 100).toFixed(1)}%"></div></div><b>${nf(f.cpu, 1)} %</b>${etat}</div>`;
  }).join('')}</div>`;
}
$('#courbe-partie').addEventListener('click', (e) => {
  const nom = e.target.closest('[data-fond]')?.dataset.fond;
  if (!nom) return;
  ralentirEnJeu(nom);
  e.target.closest('[data-fond]').outerHTML = '<em>Passe après le jeu</em>';
});

function ralentirEnJeu(nom) {
  reglages.priorite_basse = true;
  reglages.priorite_basse_applis.push(nom);
  sauverReglages();
  toast(`${nomProgramme(nom)} passera après le jeu dans tes parties boostées. À changer dans les réglages.`);
}

/** L'essentiel de la dernière partie, sur l'accueil : un clic ouvre le détail */
function aRetenir(s) {
  const gros = s.fond?.find((f) => !f.fixe && f.cpu >= 2), f = s.saccades && fluidite(s);
  const l = [
    s.plantage && ['Fin', s.plantage.fige ? 'Le jeu s\'est figé' : 'Le jeu a planté', 'alerte'],
    f && ['Fluidité', f.titre, f.classe],
    LIMITES[s.limite?.genre] && ['Limité par', LIMITES[s.limite.genre][0].replace(/^(Ton|Ta) (.)/, (_, d, c) => `${d.toLowerCase()} ${c}`), s.limite.genre === 'chaleur' ? 'alerte' : ''],
    s.connexion && s.connexion.genre !== 'stable' && ['Connexion', fautif(s.connexion) ? `lag pendant que ${nomReseau(fautif(s.connexion).nom)} ${fautif(s.connexion).envoie ? 'envoyait' : 'téléchargeait'}` : s.connexion.genre === 'maison' ? 'lag vers ta box' : 'lag Internet', 'alerte'],
    gros && ['En fond', `${nomProgramme(gros.nom)} · ${nf(gros.cpu, 1)} %`, gros.cpu >= 5 ? 'alerte' : ''],
  ].filter(Boolean);
  return l.length ? `<button class="tb-retenir" id="tb-retenir" title="Ouvrir le détail de la partie">${l.map(([t, v, c]) => `<span><small>${t}</small><b class="${c}">${esc(v)}</b></span>`).join('')}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>` : '';
}

/** À-coups ressentis : combien, et ce que ça veut dire */
function ligneSaccades(s) {
  const c = s.saccades;
  if (!c) return '';
  const { parMin, titre, classe } = fluidite(s), pire = Math.max(0, ...c.pires.map((p) => p[1])), neuf = premiereDepuis(s, sessionsFps);
  const texte = !c.nombre ? 'Aucune image n\'a traîné pendant la partie.'
    : c.rythme ? `Les saccades reviennent toutes les ${nf(c.rythme, c.rythme < 10 ? 1 : 0)} s environ : c'est souvent un programme de fond. Ferme-les un par un pour trouver lequel.`
    : parMin < 2 ? 'Les traits orange sur la courbe montrent où.'
    : s.limite?.vram >= 97 ? 'Ta mémoire vidéo était pleine : baisse la qualité des textures.'
    : ramPleine(s.limite) ? 'Ta mémoire vive était pleine : ferme ton navigateur et tes autres programmes avant de jouer.'
    : neuf ? `C'est ta première partie depuis ${esc(neuf)} : le jeu refait ses shaders, ça se calme en une ou deux parties.`
    : 'Souvent des shaders qui se préparent : regarde si ça se calme après quelques parties.';
  return `<div class="limite saccades"><div><small title="Une image qui dure au moins 2,5 fois plus longtemps que les autres">Fluidité</small><strong class="${classe}">${titre}</strong><p>${texte}</p></div>
    <div class="sac-chiffres"><div><strong>${c.nombre}</strong><small>saccade${c.nombre > 1 ? 's' : ''}</small></div><div><strong>${nf(parMin, 1)}</strong><small>par minute</small></div>${pire ? `<div><strong>${pire} ms</strong><small>la plus longue</small></div>` : ''}</div></div>`;
}

/** Les FPS ont fondu petit à petit pendant la partie */
function ligneFatigue(s) {
  const f = fatigue(s);
  if (!f) return '';
  return `<div class="limite saccades"><div><small title="FPS du dernier quart de la partie, comparés au premier">Sur la durée</small><strong class="alerte">Le jeu a ralenti petit à petit</strong><p>${conseilFatigue(f)}</p></div>
    <div class="sac-chiffres"><div><strong>−${f.pct} %</strong><small>de FPS à la fin</small></div><div><strong>${f.minute} min</strong><small>avant que ça baisse</small></div></div></div>`;
}

/** Le pilote qui bloquait le processeur pendant la partie ; s'il n'y en a pas, on ne le dit que quand ça a saccadé */
function lignePilotes(s) {
  const v = s.pilotes && jugerPilotes(s.pilotes, hzEcran());
  if (!v?.pire || (v.etat === 'ok' && !(s.saccades?.nombre && fluidite(s).classe))) return '';
  const p = v.pire;
  return `<div class="limite saccades"><div><small title="Relevé pendant 20 secondes, 5 minutes après le début">Pilotes</small><strong class="${v.etat === 'ok' ? '' : 'alerte'}">${esc(v.titre)}</strong><p>${esc(v.etat === 'ok' ? 'Les saccades viennent d\'ailleurs.' : v.texte)}</p></div>
    <div class="sac-chiffres"><div><strong>${dureeBlocage(p.max_us)}</strong><small title="${esc(p.nom)}">le plus long blocage</small></div>${p.longs ? `<div><strong>${p.longs}</strong><small>en ${Math.round(s.pilotes.secondes)} s</small></div>` : ''}</div></div>`;
}

/** Fréquence de l'écran le plus rapide, d'après la dernière analyse */
const hzEcran = () => Math.max(0, ...(derniereAnalyse?.gpus || []).map((g) => Number(g.hz) || 0));
function ligneEcran(s) {
  const hz = hzEcran(), r = remplissage(s.courbe, hz, s.limite?.genre);
  if (!r) return '';
  return `<div class="limite saccades"><div><small title="Avec la fréquence actuelle de ton écran">Ton écran ${hz} Hz</small><strong class="${r.classe}">${r.titre}</strong><p>${r.conseil}</p></div>
    <div class="sac-chiffres"><div><strong>${r.part} %</strong><small>du temps rempli</small></div>${r.part < 90 ? `<div><strong>${r.manque}</strong><small>FPS manquants</small></div>` : ''}</div></div>`;
}

/** Limite de FPS conseillée pour ce jeu ; posée d'un clic si le pilote NVIDIA connaît le jeu */
function ligneConseilLimite(s) {
  const c = conseilLimite(sessionsFps, s.jeu, hzEcran());
  if (!c) return '';
  majLimite(s.jeu, c.fps);
  return `<div class="limite saccades" id="limite-conseil"><div><small title="D'après tes dernières parties sur ce jeu">Limite de FPS conseillée</small><strong>${c.titre}</strong><p>${c.texte}</p></div>
    <div class="li-pose" title="Dans le jeu si l'option existe, sinon dans l'appli de ta carte graphique : « Fréquence d'images max »"><small>À régler dans le jeu</small></div></div>`;
}
/** `agir` : () => la limite relue après un changement ; sinon on la lit */
async function majLimite(jeu, fps, agir) {
  let actuelle;
  // Pas de carte NVIDIA, ou jeu inconnu du pilote : le conseil écrit suffit
  try { actuelle = await (agir ? agir() : invoke('limite_fps', { jeu })); } catch (e) { if (!agir) return; toast(String(e)); return majLimite(jeu, fps); }
  const zone = $('#limite-conseil .li-pose');
  if (!zone) return;
  zone.removeAttribute('title');
  zone.innerHTML = `${actuelle ? `<small>Limité à ${actuelle} FPS</small>` : ''}${actuelle === fps ? '' : `<button class="petit" data-limite="${fps}" title="Seulement pour ce jeu, dans le pilote NVIDIA. Relance le jeu ensuite.">Limiter à ${fps}</button>`}${actuelle ? '<button class="petit" data-limite="0">Enlever</button>' : ''}`;
  zone.querySelectorAll('[data-limite]').forEach((b) => b.addEventListener('click', () => {
    zone.querySelectorAll('button').forEach((x) => (x.disabled = true));
    majLimite(jeu, fps, () => invoke('limiter_fps', { jeu, fps: Number(b.dataset.limite) || null }).then((r) => { toast(r ? `${jeu} : limité à ${r} FPS. Relance le jeu.` : `${jeu} : plus de limite. Relance le jeu.`); return r; }));
  }));
}

/** Temps entre un clic (ou le début de l'image) et l'écran */
function ligneLatence(s) {
  const r = jugerLatence(s);
  if (!r) return '';
  return `<div class="limite saccades"><div><small title="Relevée pendant 30 secondes, 4 minutes après le début. Ta souris et ton écran ajoutent chacun leur petit retard.">Réactivité</small><strong class="${r.classe}">${r.titre}</strong><p>${r.texte}</p></div>
    <div class="sac-chiffres"><div><strong>${r.ms} ms</strong><small>${r.clic ? 'du clic à l\'écran' : 'jusqu\'à l\'écran'}</small></div></div></div>`;
}

/** La connexion pendant la partie : stable, ou d'où venait le lag */
const CONNEXIONS = {
  stable: ['Stable', '', 'Si ça a lagué, ça ne venait pas de ta connexion.'],
  maison: ['Lag entre ton PC et ta box', 'alerte', 'C\'est souvent le Wi-Fi : essaie un câble, ou rapproche-toi de la box.'],
  internet: ['Lag côté Internet', 'alerte', 'Entre ton PC et ta box, tout allait bien. Regarde si quelqu\'un téléchargeait ou regardait une vidéo, sinon c\'est ton opérateur.'],
};
function ligneConnexion(s) {
  const c = s.connexion;
  if (!CONNEXIONS[c?.genre]) return '';
  const f = fautif(c), n = (c.lags || []).length, [titre, classe, base] = f ? [`Lag pendant que ${nomReseau(f.nom)} ${f.envoie ? 'envoyait' : 'téléchargeait'}`, 'alerte', 'Mets-le en pause avant de jouer.'] : CONNEXIONS[c.genre];
  const conseil = c.telecharge ? `${esc(phraseTelecharge(c))} ${base}` : base;
  return `<div class="limite saccades"><div><small title="Mesurée vers 1.1.1.1 : le serveur du jeu, lui, peut avoir ses propres problèmes">Connexion</small><strong class="${classe}">${esc(titre)}</strong><p>${conseil}${n && c.genre !== 'stable' ? ' Les points rouges sur la courbe montrent quand.' : ''}</p></div>
    <div class="sac-chiffres"><div><strong>${c.ping} ms</strong><small>ping habituel</small></div><div><strong>${n}</strong><small>coup${n > 1 ? 's' : ''} de lag</small></div><div><strong>${nf(c.pertes, 1)} %</strong><small>pertes</small></div></div></div>`;
}

/** Le jeu s'est fermé tout seul pendant cette partie */
const lignePlantage = (s) => (!s.plantage ? '' : `<div class="limite saccades"><div><small>Fin de la partie</small><strong class="alerte">${s.plantage.fige ? 'Le jeu s\'est figé' : 'Le jeu s\'est fermé tout seul'}</strong><p>${expliquerModule(s.plantage.module).texte}</p></div></div>`);

/** Liste des autres parties du même jeu, à mettre en face */
function choixAdversaire(s, autre) {
  const l = adversaires(sessionsFps, s);
  if (!l.length) return '';
  return `<select id="comparer-a" aria-label="Comparer à une autre partie"><option value="">Comparer à…</option>${l.map((x) => `<option value="${x.debut}" ${x === autre ? 'selected' : ''}>${dateCourte(x.debut)} · ${Math.round(x.moyenne)} FPS</option>`).join('')}</select>`;
}
function blocComparaison(s, autre) {
  const d = differences(s, autre);
  return `<div class="comparaison"><p class="discret"><i></i>En gris : la partie du ${dateCourte(autre.debut)}${d.length ? ` · ${esc(d.join(', '))}` : ''}</p>
    <div class="cp-lignes">${comparerParties(s, autre).map((x) => `<div title="${x.sens ? '' : 'Écart trop petit pour compter'}"><small>${x.nom}</small><strong>${x.ici}</strong><span class="discret">contre ${x.la}</span><b class="${x.sens > 0 ? 'mieux' : x.sens < 0 ? 'moins' : 'discret'}">${x.ecart}</b></div>`).join('')}</div></div>`;
}

/** Température de la carte graphique, alignée sous la courbe des FPS. Orange quand elle est assez chaude pour ralentir. */
function courbeChaleur(s, L, g, d) {
  const l = s.temps || [];
  if (l.length < 20) return '';
  const H = 74, min = Math.min(...l), max = Math.max(...l), bas = Math.min(min - 3, max - 12), haut = max + 3, chaud = 83;
  const x = (i) => (g + (i / (l.length - 1)) * (L - g - d)).toFixed(1), y = (v) => (8 + (1 - (v - bas) / (haut - bas)) * (H - 16)).toFixed(1);
  const pts = l.map((v, i) => `${x(i)},${y(v)}`), part = haut > chaud ? Math.max(0, Math.min(1, (haut - chaud) / (haut - bas))) : 0;
  return `<div class="chaleur"><small>Température de la carte graphique</small><svg viewBox="0 0 ${L} ${H}" role="img" aria-label="Température de la carte graphique : de ${min} à ${max} °C">
    <defs><linearGradient id="degrade-chaleur" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="8" y2="${H - 8}"><stop offset="${part}" stop-color="var(--orange)"/><stop offset="${part}" stop-color="var(--accent-clair)"/></linearGradient></defs>
    <path d="M${x(0)},${H - 4} L${pts.join(' L')} L${x(l.length - 1)},${H - 4} Z" fill="url(#degrade-chaleur)" opacity=".12"/>
    <polyline points="${pts.join(' ')}" fill="none" stroke="url(#degrade-chaleur)" stroke-width="2" stroke-linejoin="round"/>
    <text class="etiquette" x="${L - d + 10}" y="${Number(y(l.at(-1))) + 4}">${l.at(-1)} °C</text><text class="axe" x="${g - 8}" y="${Number(y(max)) + 4}" text-anchor="end">${max}°</text>${max - min >= 6 ? `<text class="axe" x="${g - 8}" y="${Number(y(min)) + 4}" text-anchor="end">${min}°</text>` : ''}
  </svg></div>`;
}

/** Courbe d'une partie : FPS moyen par tranche de temps, moyenne de la partie et creux le plus bas */
function afficherCourbe(s, autre = null) {
  const carte = $('#courbe-partie');
  if (!s?.courbe?.length) return (carte.hidden = true);
  carte.hidden = false;
  // Dessinée à la largeur réelle : les textes gardent leur taille
  const L = Math.min(1700, Math.max(480, carte.clientWidth - 42 || 800)), H = 250, g = 40, d = 84, h = 14, b = 28;
  const ombre = autre ? etirer(autre.courbe, s.courbe.length) : [], max = Math.max(...s.courbe, ...ombre, s.moyenne);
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
  const yMoy = y(s.moyenne), hz = hzEcran();
  carte.innerHTML = `
    <div class="courbe-entete">
      <div><h2>${esc(s.jeu)}</h2><span class="discret">${dateCourte(s.debut)} · ${duree(s.duree_s)}</span></div>
      ${choixAdversaire(s, autre)}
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
        ${hz && hz <= haut ? `<line class="hz" x1="${g}" x2="${L - d}" y1="${y(hz)}" y2="${y(hz)}"/>${Math.abs(y(hz) - yMoy) > 16 ? `<text class="etiquette hz" x="${L - d + 10}" y="${y(hz) + 4}">${hz} Hz</text>` : ''}` : ''}
        ${ombre.length ? `<polyline class="ombre" points="${ombre.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>` : ''}
        <polyline class="trace" points="${points.join(' ')}"/>
        ${(s.saccades?.pires || []).map(([q, d]) => { const i = Math.min(n - 1, q / s.pas_s), t = 6 + Math.min(1, d / 120) * 20; return `<line class="saccade" x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${H - b}" y2="${(H - b - t).toFixed(1)}"/>`; }).join('')}
        ${s.connexion && s.connexion.genre !== 'stable' ? (s.connexion.lags || []).map(([q]) => `<circle class="lag" cx="${x(Math.min(n - 1, q / s.pas_s)).toFixed(1)}" cy="${h + 4}" r="3.5"/>`).join('') : ''}
        <circle class="creux" cx="${x(iMin)}" cy="${y(s.courbe[iMin])}" r="4.5"/>
        <text class="etiquette" x="${Math.min(Math.max(x(iMin), g + 40), L - d - 40)}" y="${Math.min(y(s.courbe[iMin]) + 18, H - b - 4)}" text-anchor="middle">creux ${s.courbe[iMin]}</text>
        <g class="survol" hidden><line class="viseur" y1="${h}" y2="${H - b}"/><circle class="point" r="5"/></g>
        <rect class="capteur" x="${g}" y="0" width="${L - g - d}" height="${H}" tabindex="0" aria-label="Parcourir la courbe avec les flèches"/>
      </svg>
      <div class="infobulle-courbe" hidden><strong></strong><span></span></div>
    </div>${autre ? blocComparaison(s, autre) : ''}${courbeChaleur(s, L, g, d)}${lignePlantage(s)}${ligneFatigue(s)}${ligneSaccades(s)}${lignePilotes(s)}${ligneLatence(s)}${ligneEcran(s)}${ligneConseilLimite(s)}${ligneConnexion(s)}${ligneLimite(s.limite, s.fond)}${lignesFond(s)}`;
  carte.querySelector('#comparer-a')?.addEventListener('change', (e) => { afficherCourbe(s, sessionsFps.find((x) => String(x.debut) === e.target.value) || null); $('#comparer-a')?.focus(); });
  const svg = carte.querySelector('svg.courbe');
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
    const sac = (s.saccades?.pires || []).filter(([q]) => Math.abs(q / s.pas_s - courant) <= 0.5).map((p) => p[1]);
    bulle.querySelector('span').textContent = `à ${minutes(courant * s.pas_s)}${s.temps?.length >= 20 ? ` · ${s.temps[Math.round((courant / Math.max(1, n - 1)) * (s.temps.length - 1))]} °C` : ''}${sac.length ? ` · saccade de ${Math.max(...sac)} ms` : ''}${s.connexion?.genre !== 'stable' && s.connexion?.lags?.some(([q]) => Math.abs(q / s.pas_s - courant) <= 0.6) ? ' · lag' : ''}`;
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
  afficherRelief(s);
  document.querySelectorAll('#sessions tr[data-s]').forEach((tr) => tr.classList.toggle('choisie', sessionsFps[tr.dataset.s] === s));
}

const texteEffet = (e, suite) => (e.net ? `<p class="${e.pct >= 0 ? 'gain' : 'perte'}">${e.pct >= 0 ? '+' : ''}${nf(e.pct, 1)} % de FPS ${suite}</p>` : `<p class="discret" title="Mesuré : ${e.pct >= 0 ? '+' : ''}${nf(e.pct, 1)} %, moins que les variations normales d'une partie à l'autre">Pas de différence nette ${suite}</p>`);

/** Ce que chaque pilote ou réglage a changé aux FPS */
function afficherEffets(sessions, journal) {
  const l = effets(sessions, journal).slice(0, 6), pluriel = (n, m) => `${n} ${m}${n > 1 ? 's' : ''}`;
  const nom = (q) => ({
    pilote: () => `Pilote ${esc(q.ids[1])}`,
    windows: () => 'Mise à jour de Windows',
    optimisations: () => `${pluriel(q.ids.length, 'optimisation')} activée${q.ids.length > 1 ? 's' : ''}`,
    annulations: () => `${pluriel(q.ids.length, 'optimisation')} annulée${q.ids.length > 1 ? 's' : ''}`,
    reparations: () => `${pluriel(q.ids.length, 'réglage')} de Windows réparé${q.ids.length > 1 ? 's' : ''}`,
    overclocking: () => (q.ids.at(-1) === '0' ? 'Overclocking retiré' : `Overclocking ${esc(q.ids.at(-1))} MHz`),
  })[q.genre]?.() || '';
  const detail = (q) => (['pilote', 'windows'].includes(q.genre) ? `Avant : ${q.ids[0]}` : q.ids.map((id) => tweaks.find((t) => t.id === id)?.nom || '').filter(Boolean).join('\n'));
  $('#effets').hidden = !l.length;
  $('#effets-liste').innerHTML = l.map((x) => {
    const m = (v) => Math.round(moyenne(v, (n) => n));
    const resultat = x.effet
      ? `<div class="ef-fps"><span>${m(x.avant)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 7l5 5-5 5"/></svg><strong>${m(x.apres)}</strong><small>FPS</small></div>${texteEffet(x.effet, `sur ${esc(x.jeu)}`)}`
      : `<p class="discret ef-attente">${x.dernier && x.manque && x.avant.length >= 3 ? `Encore ${pluriel(x.manque, 'partie')} pour savoir` : 'Trop peu de parties pour comparer'}</p>`;
    return `<div class="ef-ligne"><span class="ef-point ${x.effet?.net ? (x.effet.pct >= 0 ? 'mieux' : 'moins') : ''}"></span><div title="${esc(x.quoi.map(detail).filter(Boolean).join('\n'))}"><strong>${x.quoi.map(nom).join(' + ')}</strong><small>${new Date(x.date * 1000).toLocaleDateString('fr-CH', { day: 'numeric', month: 'long' })}</small></div>${resultat}</div>`;
  }).join('');
}

/** Le chemin d'un clic en 3D, d'après la dernière partie relevée */
const trajetClic = { vue: null, panne: false, cle: '' };
function afficherChemin(sessions) {
  const s = sessions.find((x) => x.latence?.image), souris = parseInt(String(bancs.resultats().souris?.texte || '').replace(/\D/g, ''), 10) || 0, c = chemin(s, { souris, ecran: hzEcran() });
  $('#chemin').hidden = !c;
  if (!c) return;
  const cle = JSON.stringify([s.debut, c]);
  if (cle === trajetClic.cle) return;
  trajetClic.cle = cle;
  const lent = c.etapes.reduce((a, b) => (b.ms > a.ms ? b : a)), virgule = (v) => (v >= 9.95 ? String(Math.round(v)) : String(v).replace('.', ','));
  $('#chemin-jeu').textContent = `${s.jeu} · ${dateCourte(s.debut)}`;
  $('#chemin-noms').innerHTML = c.etapes.map((e) => `<span title="${esc(e.aide)}" class="${e === lent ? 'lent' : ''}"><b>${virgule(e.ms)} ms</b>${e.nom}</span>`).join('');
  const action = { souris: ['Tester ma souris', 'tests', '#zone-souris'], ecrans: ['Mes écrans', 'ecrans', ''] }[c.conseil?.action] || (souris ? null : ['Ajouter ma souris', 'tests', '#zone-souris']);
  $('#chemin-conseil').innerHTML = `<div><strong>${esc(c.conseil?.titre || 'Rien à gagner facilement')}</strong><p class="discret">${esc(c.conseil?.texte || 'Chaque étape est déjà rapide.')}</p></div>${action ? `<button class="petit" data-page-vers="${action[1]}" data-cible="${action[2]}">${action[0]}</button>` : ''}`;
  $('#chemin-conseil button')?.addEventListener('click', (x) => { const { pageVers, cible } = x.currentTarget.dataset; allerA(pageVers); if (cible) { bancs.pour($(cible)); setTimeout(() => defilerVers(cible), 200); } });
  const panne = () => { Object.assign(trajetClic, { vue: null, panne: true }); $('#chemin').classList.add('sans-3d'); };
  if (!trajetClic.vue && !trajetClic.panne) {
    try {
      trajetClic.vue = creerChemin3d($('#chemin-3d'), {
        surEchec: panne,
        surImage(ms, places, ici) {
          $('#chemin-ms').textContent = `${Math.round(ms)} ms`;
          [...$('#chemin-noms').children].forEach((n, i) => { if (!places[i]) return; n.style.transform = `translate(${places[i][0].toFixed(1)}px, ${places[i][1].toFixed(1)}px) translate(-50%, 0)`; n.classList.toggle('ici', i === ici); });
        },
      });
    } catch { panne(); }
  }
  trajetClic.vue?.montrer(c, lent.id);
}

/** Les parties du jeu choisi en relief 3D : une crête par partie, cliquable */
const relief = { vue: null, panne: false, parties: [], cle: '' };
function afficherRelief(s) {
  const l = relief.panne ? [] : choisirParties(sessionsFps, s.jeu), carte = $('#relief');
  carte.hidden = !l.length;
  if (!l.length) return;
  relief.parties = l;
  relief.choisie = l.indexOf(s);
  $('#relief-jeu').textContent = `${s.jeu} · ${l.length} dernières parties`;
  // La scène n'est créée que lorsqu'on arrive dessus : la page s'ouvre plus vite
  if (!relief.approche) {
    relief.guet ??= new IntersectionObserver(([x]) => {
      if (!x.isIntersecting) return;
      relief.guet.disconnect();
      relief.approche = true;
      afficherRelief(relief.parties[relief.choisie] || relief.parties[0]);
    }, { rootMargin: '150px' });
    return relief.guet.observe(carte);
  }
  if (!relief.vue) {
    const panne = () => { Object.assign(relief, { vue: null, panne: true }); carte.hidden = true; };
    try {
      relief.vue = creerRelief3d($('#relief-3d'), { surEchec: panne, surImage: nommerCretes, surSurvol: bulleRelief, surChoix: (i) => afficherCourbe(relief.parties[i]) });
    } catch { return panne(); }
  }
  const cle = l.map((x) => `${x.jeu}${x.debut}`).join();
  if (cle !== relief.cle) {
    relief.cle = cle;
    relief.vue.montrer(l);
  }
  relief.vue.choisir(relief.choisie);
}
/** Au bout des crêtes : la partie choisie, la plus récente et la plus ancienne */
function nommerCretes(bouts, montre) {
  const zone = $('#relief-noms'), pris = [];
  zone.innerHTML = !montre ? '' : [...new Set([relief.choisie, 0, bouts.length - 1])].filter((i) => i >= 0).map((i) => {
    const [x, y] = bouts[i];
    if (pris.some((v) => Math.abs(v - y) < 32)) return '';
    pris.push(y);
    const p = relief.parties[i];
    return `<span class="${i === relief.choisie ? 'choisi' : ''}" style="left:${(x + 10).toFixed(1)}px;top:${y.toFixed(1)}px"><b>${Math.round(p.moyenne)} FPS</b>${new Date(p.debut * 1000).toLocaleDateString('fr-CH', { day: 'numeric', month: 'short' })}</span>`;
  }).join('');
}
function bulleRelief(i, x, y) {
  const b = $('#relief-bulle'), p = relief.parties[i];
  b.hidden = !p;
  if (!p) return;
  b.querySelector('strong').textContent = `${Math.round(p.moyenne)} FPS`;
  b.querySelector('span').textContent = `${dateCourte(p.debut)} · ${duree(p.duree_s)}`;
  b.style.left = `${Math.min(Math.max(x, 90), $('#relief-3d').clientWidth - 90)}px`;
  b.style.top = `${y}px`;
}

// Jeu choisi en haut des statistiques (null : tous) : toute la page suit
const stats = { toutes: [], journal: [], jeu: null };
async function chargerSessions() {
  [stats.toutes, stats.journal] = await Promise.all([appel('sessions'), invoke('changements').catch(() => [])]);
  afficherStats();
}
function afficherStats() {
  const nb = {};
  for (const s of stats.toutes) nb[s.jeu] = (nb[s.jeu] || 0) + 1;
  if (!nb[stats.jeu]) stats.jeu = null;
  const jeux = Object.keys(nb).sort((a, b) => nb[b] - nb[a]), zone = $('#stats-jeux');
  zone.hidden = jeux.length < 2;
  zone.innerHTML = [null, ...jeux].map((j) => `<button aria-pressed="${j === stats.jeu}" data-jeu="${esc(j ?? '')}">${esc(j ?? 'Tous les jeux')} <span>${j ? nb[j] : stats.toutes.length}</span></button>`).join('');
  const sessions = stats.toutes.filter((s) => !stats.jeu || s.jeu === stats.jeu);
  afficherEffets(sessions, stats.journal);
  sessions.reverse();
  sessionsFps = sessions;
  $('#stats-vide').hidden = !!sessions.length;
  $('#sessions').hidden = !sessions.length;
  $('#sessions tbody').innerHTML = sessions.length
    ? sessions
        .map(
          (s, i) => `<tr data-s="${i}" class="${s.courbe?.length ? 'cliquable' : ''}"><td>${new Date(s.debut * 1000).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${esc(s.jeu)}</td><td>${duree(s.duree_s)}</td><td>${s.boost ? '<span class="badge accent">Oui</span>' : '<span class="badge">Non</span>'}</td><td>${Math.round(s.moyenne)}</td><td>${Math.round(s.low1)}</td><td>${Math.round(s.low01)}</td><td>${s.temp_gpu ? `<span class="${s.temp_gpu >= 85 ? 'perte' : ''}">${s.temp_gpu} °C</span>` : '–'}</td></tr>`
        )
        .join('')
    : '';
  afficherCourbe(sessions.find((s) => s.courbe?.length));
  afficherChemin(sessions);

  // Comparaison avec / sans boost, par jeu (parties d'au moins 5 minutes)
  const parJeu = {};
  for (const s of comparables(sessions)) (parJeu[s.jeu] ??= []).push(s);
  $('#comparaisons').innerHTML = Object.entries(parJeu)
    .map(([jeu, l]) => {
      const avec = l.filter((s) => s.boost);
      const sans = l.filter((s) => !s.boost);
      const bloc = (titre, liste) =>
        liste.length
          ? `<div><div class="discret">${titre} (${liste.length})</div><div class="chiffres"><div class="chiffre">${Math.round(moyenne(liste, (s) => s.moyenne))}<small>FPS moyen</small></div><div class="chiffre">${Math.round(moyenne(liste, (s) => s.low1))}<small>1 % low</small></div></div></div>`
          : `<div><div class="discret">${titre}</div><p class="discret">Pas encore de partie.</p></div>`;
      const e = ecartFps(sans.map((s) => s.moyenne), avec.map((s) => s.moyenne));
      const texte = e ? texteEffet(e, 'avec le boost') : avec.length && sans.length ? '<p class="discret">Encore trop peu de parties pour comparer (3 de chaque).</p>' : '';
      return `<div class="carte compar"><h2>${esc(jeu)}</h2>${texte}<div class="grille-2">${bloc('Avec boost', avec)}${bloc('Sans boost', sans)}</div></div>`;
    })
    .join('');
}

$('#stats-jeux').addEventListener('click', (e) => {
  const b = e.target.closest('[data-jeu]');
  if (!b) return;
  stats.jeu = b.dataset.jeu || null;
  afficherStats();
});
$('#sessions').addEventListener('click', (e) => {
  const s = sessionsFps[e.target.closest('tr[data-s]')?.dataset.s];
  if (s?.courbe?.length) {
    afficherCourbe(s);
    $('#courbe-partie').scrollIntoView({ behavior: calme() ? 'auto' : 'smooth', block: 'nearest' });
  }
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
    $('#conso').title = `Moteur : ${c.app_mo.toFixed(1)} Mo · Interface : ${c.interface_mo.toFixed(0)} Mo${c.presentmon_mo ? ` · Compteur FPS : ${c.presentmon_mo.toFixed(1)} Mo` : ''}`;
  } catch {}
}

/* ---------- Checklist BIOS ---------- */

// Chemins habituels des menus ; ils bougent un peu selon les versions du BIOS
const GUIDES_BIOS = [
  { re: /asus/i, nom: 'ASUS', secure: 'Boot → Secure Boot → OS Type : Windows UEFI Mode', tpm: 'Advanced → AMD fTPM configuration (ou PCH-FW Configuration)', touche: 'Suppr (ou F2)', xmp: 'Ai Tweaker → Ai Overclock Tuner → XMP I (ou EXPO)', rebar: 'Advanced → PCI Subsystem Settings → Above 4G Decoding, puis Re-Size BAR Support', pbo: 'Ai Tweaker → Precision Boost Overdrive' },
  { re: /micro-star|\bmsi\b/i, nom: 'MSI', secure: 'Settings → Security → Secure Boot', tpm: 'Settings → Security → Trusted Computing → Security Device Support', touche: 'Suppr', xmp: 'OC → A-XMP / EXPO (ou le bouton XMP en haut du mode EZ)', rebar: 'Settings → Advanced → PCI Subsystem Settings → Re-Size BAR Support', pbo: 'OC → Advanced CPU Configuration → AMD Overclocking → Precision Boost Overdrive' },
  { re: /gigabyte/i, nom: 'Gigabyte', secure: 'Boot → Secure Boot (CSM coupé)', tpm: 'Settings → Miscellaneous → Trusted Computing', touche: 'Suppr', xmp: 'Tweaker → Extreme Memory Profile (X.M.P.)', rebar: 'Settings → IO Ports → Above 4G Decoding et Re-Size BAR Support', pbo: 'Tweaker → Advanced CPU Settings → Precision Boost Overdrive' },
  { re: /asrock/i, nom: 'ASRock', secure: 'Security → Secure Boot', tpm: 'Security → AMD fTPM (ou Intel Platform Trust Technology)', touche: 'F2 ou Suppr', xmp: 'OC Tweaker → DRAM Configuration → Load XMP (ou EXPO) Setting', rebar: 'Advanced → Chipset Configuration → Above 4G Decoding et Re-Size BAR (C.A.M.)', pbo: 'OC Tweaker → CPU Configuration → Precision Boost Overdrive' },
];

let bios = null;

/** Une seule lecture par ouverture : le BIOS ne change pas sans redémarrer */
let biosLecture = null;
const lireBios = () => (biosLecture ??= invoke('bios_infos').then((b) => (bios = b), () => (biosLecture = null)));
/** Ce qui est branché en USB, en 3D ; la carte ne s'affiche que si Windows répond */
const usb = { vue: null, panne: false, cle: '' };
async function chargerUsb() {
  const liste = await appel('usb_lire').catch(() => []), r = ranger(liste), cle = JSON.stringify(liste);
  $('#carte-usb').hidden = !r.appareils.length;
  if (!r.appareils.length || cle === usb.cle) return;
  usb.cle = cle;
  $('#usb-reste').textContent = r.caches ? `et ${r.caches} autre${r.caches > 1 ? 's' : ''}` : '';
  $('#usb-noms').innerHTML = r.appareils.map((a) => `<span class="${a.bride ? 'lent' : ''}" title="${esc(`${a.nom}${a.hub ? ` · branché sur ${a.hub}` : ''}`)}"><b>${esc(nomUsb(a))}</b>${vitesse(a.vitesse)}</span>`).join('');
  $('#usb-conseils').innerHTML = conseilsUsb(liste).map((c) => `<div class="usb-conseil"><strong>${esc(c.titre)}</strong><p class="discret">${esc(c.texte)}</p></div>`).join('');
  const panne = () => { Object.assign(usb, { vue: null, panne: true }); $('#carte-usb').classList.add('sans-3d'); };
  if (!usb.vue && !usb.panne) {
    try {
      usb.vue = creerUsb3d($('#usb-3d'), {
        surEchec: panne,
        surImage(places, large) {
          [...$('#usb-noms').children].forEach((n, i) => { if (!places[i]) return; n.style.width = `${Math.min(170, large - 10).toFixed(0)}px`; n.style.transform = `translate(${places[i][0].toFixed(1)}px, ${places[i][1].toFixed(1)}px) translate(-50%, 0)`; });
        },
      });
    } catch { panne(); }
  }
  usb.vue?.montrer(r);
}

async function chargerBios() {
  if (biosLecture) { await lireBios(); return afficherBios(); }
  if (!(await souvenirs.dabord('bios', lireBios, (b) => { bios = b; afficherBios(); }))) afficherBios();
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
  if (b.barMo >= 1000) items.push({ statut: 'ok', titre: 'Resizable BAR', texte: `Actif : le processeur voit ${(b.barMo / 1024).toFixed(0)} Go de la mémoire de ta carte graphique d'un coup.` });
  else if (barEteint(b))
    items.push({ statut: 'a-faire', titre: 'Resizable BAR', texte: `Désactivé alors que ta ${gpu} le prend en charge : 0 à 10 % de FPS selon les jeux. Il faut activer « Above 4G Decoding » puis « Re-Size BAR » (et que Windows démarre en mode UEFI).`, chemin: ou('rebar') });
  else if (b.barMo >= 200 && b.barMo <= 300) items.push({ statut: 'info', titre: 'Resizable BAR', texte: `Désactivé, mais ta carte graphique (${gpu || 'inconnue'}) ne le prend sans doute pas en charge : rien à faire.` });
  else items.push({ statut: 'inconnu', titre: 'Resizable BAR', texte: 'Impossible à lire depuis Windows sur ton PC. Pour vérifier : panneau de configuration NVIDIA → Informations système → « Resizable BAR », ou AMD Adrenalin → Performances → Smart Access Memory.', chemin: carteBar(gpu) ? ou('rebar') : '' });

  if (b.uefi === false) items.push({ statut: 'info', titre: 'Mode de démarrage ancien (CSM / Legacy)', texte: "Windows démarre en mode BIOS ancien : le Resizable BAR a besoin du mode UEFI. Le passage demande de convertir le disque système (outil mbr2gpt de Microsoft) : ne le fais que si tu es à l'aise, ou fais-toi aider." });

  items.push(...exigencesAntitriche(b).map(({ cle, ...x }) => (cle ? { ...x, chemin: guide ? `Dans ton BIOS ${guide.nom} : ${guide[cle]}.` : 'Cherche « Secure Boot » et « TPM » dans les menus « Security » ou « Boot » de ton BIOS.' } : x)));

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
  if (microcodeManquant(b))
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
// Page demandée par le bilan de fin de partie ou le menu près de l'horloge
listen('aller', (e) => allerA(e.payload));
$('#btn-stats-jeux').addEventListener('click', () => allerA('jeux'));
const telephone = monterTelephone({ $, invoke, toast });
monterReparer({ $, invoke, toast });
const moniteurSiPossible = async () => { if (!(await invoke('moniteur_ouvrir'))) toast('Un seul écran trouvé : il s\'ouvrira quand le deuxième sera branché.'); };
$('#btn-moniteur').addEventListener('click', async (e) => {
  if (!(await appel('moniteur_ouvrir', {}, e.target))) toast('Un seul écran trouvé : branche le deuxième, puis réessaie.');
});
// Compteur affiché ou caché au clavier pendant la partie
listen('overlay_bascule', (e) => { reglages.overlay = $('#overlay').checked = e.payload; $('#ligne-overlay-details').hidden = !e.payload; });
listen('bilan_coupe', () => { reglages.bilan_partie = $('#bilan-partie').checked = false; });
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

/* ---------- Copier le diagnostic ---------- */

const imagesParSeconde = () => new Promise((ok) => { let n = 0, t0 = 0; const f = (t) => { t0 ||= t; if (t - t0 >= 1000) return ok(Math.round((n * 1000) / (t - t0))); n++; requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(() => ok(null), 4000); });
function carteDeLInterface() {
  const gl = document.createElement('canvas').getContext('webgl2'), x = gl?.getExtension('WEBGL_debug_renderer_info');
  const nom = !gl ? 'WebGL 2 indisponible' : gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return nom;
}
async function redigerDiagnostic() {
  const ips = await imagesParSeconde(), [moteur, sessions, conso] = await Promise.all([invoke('diagnostic_moteur').catch(() => null), invoke('sessions').catch(() => []), invoke('conso').catch(() => null)]);
  const page = document.querySelector('.page.actif')?.id.replace('page-', '');
  const oui = Object.entries(reglages || {}).filter(([, v]) => v === true).map(([k]) => k);
  return `FPS Cagoule ${moteur?.version ?? '?'} · ${new Date().toLocaleString('fr-CH')}\n\n${rediger([
    ['PC', [moteur?.windows && `Windows ${moteur.windows}`, ...(derniereAnalyse ? resumerConfig(derniereAnalyse).lignes.map((x) => x.join(' : ')) : []), moteur?.pilote && `Pilote graphique : ${moteur.pilote}`].filter(Boolean)],
    ['Interface', [`Page ${page}, ${innerWidth} × ${innerHeight} à ${Math.round(devicePixelRatio * 100)} %`, `Dessinée par ${carteDeLInterface()}`, ips == null ? 'Aucune image en 4 s' : `${ips} images par seconde`, conso && `Mémoire : ${Math.round(conso.app_mo)} + ${Math.round(conso.interface_mo)} Mo`].filter(Boolean)],
    ['Plantages de l\'app', (moteur?.plantages || []).map((x) => x.replace(/^\d+/, (t) => dateCourte(Number(t))))],
    ...(suivi ? lignesSuivi(suivi) : [['Erreurs', ['Suivi indisponible']]]),
    ['Tests', Object.entries(bancs.resultats()).map(([k, r]) => `${k} : ${r.texte}`)],
    ['Dernières parties', sessions.slice(-5).map((x) => `${x.jeu}, ${duree(x.duree_s)} : ${Math.round(x.moyenne)} FPS, 1 % bas ${Math.round(x.low1)}${x.saccades ? `, ${x.saccades.nombre} saccades` : ''}${x.duree_s < 420 ? '' : `, relevés : ${[['réactivité', x.latence], ['pilotes', x.pilotes], ['connexion', x.connexion], ['limite', x.limite], ['températures', x.temps?.length]].map(([n, v]) => `${n} ${v ? 'oui' : 'NON'}`).join(', ')}`}${x.temp_gpu ? `, ${x.temp_gpu} °C` : ''}${x.plantage ? ', planté' : ''}`)],
    ['Réglages activés', oui.length ? [oui.join(', ')] : []],
  ])}`;
}
$('#btn-diagnostic').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  b.classList.add('chargement');
  try {
    await navigator.clipboard.writeText(await redigerDiagnostic());
    toast('Diagnostic copié. Colle-le à Claude ou à un pote.');
  } catch (err) {
    toast(`Copie impossible : ${err}`, 6000);
  } finally { b.classList.remove('chargement'); }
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
    // Retire aussi la règle du pare-feu
    await invoke('telephone_couper').then(() => { $('#telephone-actif').checked = false; $('#btn-telephone').hidden = true; }, (err) => erreurs.push(String(err)));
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
  const jour = new Date().toDateString(), court = localStorage.getItem('intro') === jour;
  localStorage.setItem('intro', jour);
  if (court) for (const a of $('#splash').getAnimations({ subtree: true })) a.playbackRate = 2.5;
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
    invoke('demarrage_auto_get').then((v) => ($('#demarrage-auto').checked = v)).catch(() => {});
    invoke('carte_graphique').then((c) => (carte = c)).catch(() => {});
    try {
      derniereAnalyse = JSON.parse(localStorage.getItem('analyse'));
      // Déjà utilisé avant l'assistant : l'interface complète est proposée par défaut
      assistant.ancien = !!derniereAnalyse;
      extraAnalyse = JSON.parse(localStorage.getItem('extra')) || {};
    } catch {}
  } finally {
    // L'intro entière une fois par jour (2 s, un clic la passe), en accéléré les fois suivantes
    etape(1, 'Prêt');
    const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const reste = (calme ? 600 : court ? 800 : 2000) - (performance.now() - debutSplash);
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
    // Le dernier état connu tout de suite, puis le vrai
    demarrage ??= souvenirs.lire('demarrage');
    if (!tweaks.length) tweaks = souvenirs.lire('tweaks') || [];
    if (demarrage) afficherCategories();
    afficherScore();
    Promise.all([invoke('demarrage_liste'), invoke('tweaks_liste')]).then(([d, t]) => {
      demarrage = d;
      tweaks = t;
      afficherCategories();
      afficherScore();
    }).catch(() => {});
  }
  majConso();
  setInterval(majConso, 3000);
  if (window.PAGE_VOULUE) allerA(window.PAGE_VOULUE);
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
  eclair: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2.5 5 13.500h6L10 21.500l8.500-11.500h-6z"/></svg>',
  trophee: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5.5H3.800c0 3 1.2 4.700 3.700 5M17 5.500h3.200c0 3-1.2 4.700-3.700 5M12 14v3.500M8.500 20h7"/></svg>',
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
  '0.118.0': [
    { icone: 'jouer', titre: 'Trop de choses par-dessus le jeu ?', texte: '« Prêt à jouer ? » te prévient quand Overwolf, RivaTuner, Medal ou NVIDIA se superposent.' },
    { icone: 'montage', titre: 'Joyeux Noël', texte: 'Ton PC en 3D a sa guirlande. Elle s\'éteint avec « Ambiance de Noël », dans les réglages.' },
  ],
  '0.117.0': [
    { icone: 'eclair', titre: 'Le jeu servi en premier, partout', texte: 'Pendant une partie, les programmes de fond passent après lui sur le disque et en mémoire aussi, plus seulement sur le processeur.' },
    { icone: 'analyse', titre: 'D\'une pièce à son direct', texte: 'Clique une pièce du PC en 3D, puis « Voir en direct ».' },
  ],
  '0.116.0': [
    { icone: 'montage', titre: 'Tes disques en 3D, en direct', texte: 'Page Composants : la place prise, la température et les données qui entrent et sortent de chaque disque.' },
  ],
  '0.115.0': [
    { icone: 'jeux', titre: 'DLSS, FSR, Reflex : ton jeu les a ?', texte: 'Dans la fiche de chaque jeu, avec quoi activer selon ta carte et ce qui limite tes parties.' },
  ],
  '0.114.0': [
    { icone: 'recherche', titre: 'Pilotes sans attente', texte: 'La dernière liste s\'affiche tout de suite pendant que Windows Update cherche.' },
  ],
  '0.113.0': [
    { icone: 'reglages', titre: 'Prêt pour les anti-triches ?', texte: 'Réglages du BIOS : l\'app vérifie Secure Boot, TPM 2.0 et l\'intégrité de la mémoire, que Call of Duty, FACEIT ou la division Légende de R6 exigent.' },
    { icone: 'nettoyage', titre: 'Durée de vie de ton SSD', texte: 'Page Composants : les années qu\'il lui reste, et une alerte quand il arrive en fin de vie.' },
  ],
  '0.112.0': [
    { icone: 'jeux', titre: 'Des cœurs réservés à ton jeu', texte: 'Pendant tes parties, les programmes de fond n\'ont droit qu\'à quelques cœurs du processeur. Tout redevient normal à la fin.' },
    { icone: 'analyse', titre: 'Tes cœurs en 3D', texte: 'Page Composants : chaque cœur du processeur monte et descend avec son travail, en direct.' },
  ],
  '0.111.0': [
    { icone: 'eclair', titre: 'Analyse presque instantanée', texte: 'Ton PC, son BIOS et tes applis sont lus directement, sans attendre Windows.' },
    { icone: 'tests', titre: 'Wi-Fi plus stable en jeu', texte: 'Pendant tes parties, Windows arrête de chercher d\'autres réseaux : moins de pics de ping.' },
    { icone: 'jeux', titre: 'Programmes de fond au ralenti', texte: 'Pendant tes parties, navigateur et lanceurs passent en mode efficacité. Les applis d\'appel gardent leur vitesse.' },
    { icone: 'reglages', titre: 'Plus d\'attente sans fin', texte: 'Si Windows perd une réponse après une partie, l\'app la redemande toute seule.' },
  ],
  '0.110.0': [
    { icone: 'analyse', titre: 'Ta mémoire vive en 3D', texte: 'Tes barrettes se remplissent case par case : survole un programme pour voir la place qu\'il prend.' },
    { icone: 'eclair', titre: 'Plantages lus en un éclair', texte: 'L\'app lit directement le journal de Windows.' },
  ],
  '0.109.0': [
    { icone: 'tests', titre: 'Ton Wi-Fi passé au crible', texte: 'L\'app te dit si tu es sur la bande encombrée ou si le signal est faible, et quoi changer.' },
  ],
  '0.108.0': [
    { icone: 'eclair', titre: 'Fermeture du bilan plus rapide', texte: 'L\'app pouvait se bloquer quelques secondes quand la petite fenêtre du bilan se fermait.' },
    { icone: 'analyse', titre: 'Prise USB trop lente', texte: 'L\'analyse te prévient si un disque ou une caméra rapides sont branchés sur une prise lente.' },
  ],
  '0.107.0': [
    { icone: 'analyse', titre: 'Tes prises USB en 3D', texte: 'Dans Composants : ce qui est branché où, à quelle vitesse, et ce qui irait plus vite sur une autre prise.' },
  ],
  '0.106.0': [
    { icone: 'eclair', titre: 'Page Pilotes bien plus rapide', texte: 'L\'app lit tes appareils directement dans Windows, sans passer par un autre programme.' },
  ],
  '0.105.0': [
    { icone: 'courbe', titre: 'Un jeu qui ralentit avec le temps', texte: 'Si tes FPS fondent au fil d\'une longue partie, l\'app te dit au bout de combien de minutes, et quoi faire.' },
  ],
  '0.104.0': [
    { icone: 'ecrans', titre: 'Tableau de bord du téléphone réparé', texte: 'Il restait vide depuis quelques versions. Tes FPS et tes températures y sont de retour.' },
    { icone: 'courbe', titre: 'Pourquoi ça a saccadé', texte: 'L\'app sait si c\'est ta première partie depuis un nouveau pilote ou une mise à jour du jeu : là, c\'est normal et ça passe.' },
  ],
  '0.103.0': [
    { icone: 'jouer', titre: 'La réactivité de tes jeux, pour de vrai', texte: 'Le délai entre ton clic et l\'écran n\'était pas relevé pendant les parties : c\'est réparé. Il s\'affiche après ta prochaine partie de plus de 5 minutes.' },
    { icone: 'courbe', titre: 'Tes pilotes surveillés en jeu', texte: 'Pendant chaque partie, l\'app repère toute seule le pilote qui bloque ton processeur. La fiche de la partie dit lequel, et quoi faire.' },
    { icone: 'eclair', titre: 'Ouverture plus rapide', texte: 'L\'app charge tous ses fichiers d\'un coup au lieu de les demander un par un.' },
  ],
  '0.102.0': [
    { icone: 'jouer', grande: true, titre: 'De ta souris à l\'écran', texte: 'Dans les statistiques, suis ton clic en 3D : le temps perdu dans la souris, le jeu, le processeur, la carte et l\'écran, et ce qui t\'en ferait gagner le plus.' },
    { icone: 'eclair', titre: 'Tests plus rapides', texte: 'La page des tests ne t\'attend plus : ta connexion s\'affiche tout de suite.' },
  ],
  '0.101.0': [
    { icone: 'courbe', grande: true, titre: 'Quel pilote te fait saccader ?', texte: 'Dans les tests, l\'app mesure en direct et en 3D combien de temps chaque pilote bloque ton processeur. Lance-la, retourne jouer, et elle te dit lequel et quoi faire.' },
    { icone: 'eclair', titre: 'Des pages plus rapides', texte: 'Les optimisations se rouvrent sans tout relire, et chaque page glisse dans le bon sens.' },
  ],
  '0.100.0': [
    { icone: 'chaud', grande: true, titre: 'Ton PC en vue thermique', texte: 'Tes pièces prennent la couleur de leur vraie température, et tu vois l\'air entrer, chauffer et ressortir. Page Composants, « Vue thermique ».' },
    { icone: 'courbe', grande: true, titre: 'Où part ton ping', texte: 'Le trajet jusqu\'au serveur en 3D : ta box, ton opérateur, puis Internet. Tu vois d\'un coup d\'œil où se perd le temps. Onglet Tests, Connexion.' },
    { icone: 'eclair', titre: 'Encore plus rapide', texte: 'L\'app interroge Windows sans relancer PowerShell à chaque fois, et analyse ton PC en trois morceaux à la fois.' },
    { icone: 'optimisations', titre: '3 nouvelles optimisations', texte: 'Pas de redémarrage pendant que tu joues, fréquence variable dans tous les jeux, et cache NVIDIA sans limite.' },
    { icone: 'sauvegarde', titre: 'HDR auto et VRR rendus', texte: 'Une ancienne version pouvait les couper en activant « Jeux en fenêtre ». C\'est réparé, et remis comme avant.' },
    { icone: 'analyse', titre: 'Accès direct des disques', texte: 'La fiche Disque dit si DirectStorage peut marcher, et quel programme le bloque.' },
  ],
  '0.99.0': [
    { icone: 'optimisations', grande: true, titre: 'Le réacteur de ton PC', texte: 'Chaque optimisation est une cellule en 3D. Active-la : elle s\'allume et envoie son énergie au cœur. Clique sur une cellule pour voir son réglage.' },
    { icone: 'eclair', titre: 'Pages instantanées', texte: 'Tes pages s\'ouvrent déjà remplies, sans attendre Windows. L\'intro est plus courte à partir de la deuxième ouverture du jour.' },
  ],
  '0.98.0': [
    { icone: 'reglages', grande: true, titre: 'Mauvaises astuces réparées', texte: 'Beaucoup de réglages conseillés sur Internet abîment Windows : horloge lente, téléchargements bridés, son qui craque… L\'app les trouve et remet les valeurs normales. Dans Optimisations.' },
  ],
  '0.97.1': [
    { icone: 'montage', titre: 'Ton PC en 3D, plus propre', texte: 'Le ventilateur arrière, la carte mère et les tuyaux du watercooling ne se traversent plus.' },
  ],
  '0.97.0': [
    { icone: 'analyse', titre: 'Ta mémoire vive est-elle pleine ?', texte: 'Trop de programmes ouverts, et ton jeu saccade. L\'app suit maintenant la mémoire pendant tes parties et te dit quand elle déborde.' },
    { icone: 'eclair', titre: 'Analyse deux fois plus rapide', texte: 'L\'analyse du PC et la page Optimisations attendent beaucoup moins Windows.' },
  ],
  '0.96.0': [
    { icone: 'recherche', titre: 'Masque un conseil', texte: 'Tu ne veux pas suivre un point de « À corriger » ? La croix le cache. Il revient seulement si ça s\'aggrave, ou quand tu cliques sur « Réafficher ».' },
  ],
  '0.95.0': [
    { icone: 'ecrans', titre: 'Ton écran est-il bien branché ?', texte: 'L\'analyse te prévient si ton écran passe par la carte mère au lieu de ta carte graphique, si la carte est dans le mauvais emplacement, si un écran n\'est pas à sa vraie fréquence ou si le BIOS freine tes FPS.' },
    { icone: 'courbe', titre: 'La bonne limite de FPS', texte: 'Pour chaque jeu, une limite que ton PC tient tout le temps. Avec une carte NVIDIA, tu la poses d\'un clic. Statistiques, en bas de la partie.' },
  ],
  '0.94.0': [
    { icone: 'analyse', titre: 'Et si je changeais de carte ?', texte: 'Choisis une carte graphique ou un processeur : l\'app estime tes FPS dans les jeux que tu as déjà joués. Mon PC, Composants.' },
    { icone: 'dossier', titre: 'Tes jeux sur le bon disque', texte: 'L\'analyse te prévient si un jeu est sur un vieux disque dur alors que ton SSD a de la place, et si ton câble réseau est bridé.' },
  ],
  '0.93.0': [
    { grande: true, icone: 'eclair', titre: 'Ton PC en 3D sur le deuxième écran', texte: 'Sans jeu, le tableau de bord montre ton PC, l\'heure et tes températures. Pour le garder affiché : Réglages, Tableau de bord sur mon deuxième écran.' },
  ],
  '0.92.0': [
    { grande: true, icone: 'courbe', titre: 'Le coupable du lag', texte: 'Un programme télécharge pendant ta partie ? Le bilan de fin te dit lequel, et si le lag venait de là.' },
  ],
  '0.91.0': [
    { grande: true, icone: 'recherche', titre: 'Qui prend ta connexion ?', texte: 'Un téléchargement te fait laguer ? L\'app te dit quel programme c\'est. Dans « Prêt à jouer ? » et Mon PC, Tests.' },
  ],
  '0.90.0': [
    { grande: true, icone: 'recherche', titre: 'Ça tourne chez moi ?', texte: 'Un jeu te tente ? L\'app compare sa config demandée à ton PC avant que tu l\'achètes. Dans Mes jeux.' },
  ],
  '0.89.0': [
    { icone: 'recherche', titre: 'Pourquoi ton jeu a planté', texte: 'Le bilan ratait souvent la raison du plantage. Il la trouve maintenant.' },
    { grande: true, icone: 'chaud', titre: 'Extinction toute seule', texte: 'Ton PC s\'éteint quand le jeu est téléchargé, quand tu quittes ta partie, ou dans une heure. Bouton en bas du menu.' },
  ],
  '0.88.0': [
    { icone: 'eclair', titre: 'Pages plus rapides', texte: 'Au démarrage, ce qui est prêt s\'affiche sans attendre les lectures lentes de Windows.' },
  ],
  '0.87.0': [
    { grande: true, icone: 'duo', titre: 'Duel de PC', texte: 'Ton PC contre celui d\'un pote, en 3D : scores et FPS sur vos jeux communs. Mon PC, Duel.' },
  ],
  '0.86.0': [
    { icone: 'sauvegarde', titre: 'Un jeu a perdu tes réglages ?', texte: 'L\'accueil te prévient, et tu les remets en un clic.' },
  ],
  '0.85.0': [
    { icone: 'recherche', titre: 'Un truc ne marche pas ?', texte: 'Réglages, Copier le diagnostic : l\'app note ses erreurs, tu n\'as plus qu\'à coller.' },
  ],
  '0.84.0': [
    { icone: 'sauvegarde', titre: 'Tes réglages de jeu en sécurité', texte: 'Gardés après chaque partie. Un jeu a tout remis à zéro ? Ouvre-le dans Mes jeux, Réglages d\'avant.' },
  ],
  '0.83.0': [
    { icone: 'courbe', titre: 'Le bilan sur ton téléphone', texte: 'Quand la partie finit, il affiche tes FPS, la fluidité et le conseil du moment.' },
    { icone: 'eclair', titre: 'Benchmark plus juste', texte: 'Seules les images vraiment finies comptent. Ton score graphique peut un peu bouger : relance-le une fois.' },
  ],
  '0.82.0': [
    { icone: 'dossier', titre: 'Tes gros fichiers oubliés', texte: 'Nettoyage, Voir ce qui prend la place : vieilles vidéos, archives et installateurs, du plus lourd au plus léger.' },
  ],
  '0.81.0': [
    { icone: 'recherche', titre: 'Windows est-il abîmé ?', texte: 'Nettoyage : l\'app vérifie les fichiers de Windows et les répare, avec les outils de Microsoft.' },
  ],
  '0.80.0': [
    { icone: 'reglages', grande: true, titre: 'Ton téléphone en tableau de bord', texte: 'Réglages : scanne le QR code, et ton téléphone affiche FPS, températures et ping pendant que tu joues.' },
  ],
  '0.79.0': [
    { icone: 'courbe', titre: 'Pourquoi tes FPS ont baissé', texte: 'L\'alerte montre tout ce qui a changé juste avant : jeu, Windows, pilote, programmes installés.' },
  ],
  '0.78.0': [
    { icone: 'recherche', titre: 'Ton disque lu bien plus vite', texte: 'Nettoyage : l\'app lit directement l\'index du disque pour montrer ce qui le remplit.' },
    { icone: 'reglages', titre: 'Plus de page bloquée', texte: 'Si Windows ne répond pas, la page le dit au lieu de rester sur « Chargement… ».' },
  ],
  '0.77.0': [
    { icone: 'eclair', titre: 'Le compteur au clavier', texte: 'Ctrl + Maj + F9 en pleine partie : le compteur de FPS apparaît ou disparaît, sans quitter le jeu.' },
  ],
  '0.76.0': [
    { icone: 'trophee', titre: 'Joyeuses fêtes', texte: 'Un bonnet et un peu de neige sur l\'accueil jusqu\'au 2 janvier. Tu peux l\'enlever dans les réglages.' },
  ],
  '0.75.0': [
    { icone: 'dossier', grande: true, titre: 'Ce qui remplit ton disque', texte: 'Tes dossiers en blocs 3D : plus c\'est gros, plus ça prend de place. Clique pour entrer dedans. Page Nettoyage, sur chaque disque.' },
  ],
  '0.74.0': [
    { icone: 'chaud', grande: true, titre: 'Test d\'endurance', texte: 'Cinq minutes à fond, et l\'app te dit si ton PC tient ou s\'il ralentit en chauffant. Dans Mon PC, onglet Benchmark.' },
  ],
  '0.73.0': [
    { icone: 'chaud', titre: 'La poussière, repérée', texte: 'Si ta carte graphique chauffe nettement plus qu\'il y a quelques mois sur le même jeu, l\'accueil te le dit.' },
  ],
  '0.72.0': [
    { icone: 'courbe', titre: 'Le bon pilote pour ton PC', texte: 'Page Pilotes : tes FPS avec chaque version que tu as eue, et s\'il vaut mieux revenir en arrière. Il faut trois parties par version.' },
  ],
  '0.71.0': [
    { icone: 'recherche', titre: '« J\'ai un problème » écoute aussi le son', texte: 'On t\'entend mal, ou tu ne sais pas d\'où viennent les pas : l\'app te guide.' },
  ],
  '0.70.0': [
    { icone: 'recherche', grande: true, titre: 'Visite guidée', texte: 'Le tour de l\'app en sept étapes. Ici, ou plus tard avec Ctrl+K puis « visite ».' },
  ],
  '0.69.0': [
    { icone: 'jouer', titre: 'Prêt à jouer : deux surprises en moins', texte: 'La vérification regarde aussi la batterie de ton casque, ta souris ou ta manette Bluetooth, et si Windows attend un redémarrage.' },
  ],
  '0.68.0': [
    { icone: 'dossier', grande: true, titre: 'Tes jeux qui dorment', texte: 'Ceux que tu n\'as pas lancés depuis plus de deux mois, et la place à reprendre. Dans Optimiser, onglet Nettoyage.' },
  ],
  '0.67.0': [
    { icone: 'discord', grande: true, titre: 'Teste ton micro', texte: 'Tu parles cinq secondes : l\'app te dit si on t\'entend bien, si ça grésille ou s\'il y a trop de bruit autour. Puis tu te réécoutes. Dans Mon PC, onglet Tests.' },
  ],
  '0.66.0': [
    { icone: 'recherche', grande: true, titre: 'Ton jeu vient de planter ?', texte: 'Le bilan s\'ouvre tout de suite avec la cause et quoi faire : pilote graphique, affichage par-dessus le jeu, fichier abîmé…' },
  ],
  '0.65.0': [
    { icone: 'reglages', titre: 'Tes tests rangés', texte: 'Connexion, souris, visée, casque, clavier, manette : une tuile chacun, avec ton dernier résultat.' },
  ],
  '0.64.0': [
    { icone: 'jouer', grande: true, titre: 'Ta manette en 3D', texte: 'Elle bouge à l\'écran comme dans tes mains. L\'app trouve le stick qui dérive et te donne la zone morte à mettre. Dans Mon PC, Tests.' },
  ],
  '0.63.0': [
    { icone: 'sauvegarde', grande: true, titre: 'Remonte le temps', texte: 'Ce que l\'app a changé, jour par jour, avec tes FPS de l\'époque. Un clic, et tes optimisations reviennent comme ce jour-là.' },
  ],
  '0.62.0': [
    { icone: 'recherche', grande: true, titre: 'Ça plante ? L\'app sait pourquoi', texte: 'Jeux fermés tout seuls, écrans bleus, extinctions : elle lit les journaux de Windows et te dit quoi faire. Dans « J\'ai un problème ».' },
  ],
  '0.61.0': [
    { icone: 'jouer', grande: true, titre: 'Décollage', texte: 'Quand tu lances un jeu depuis l\'app, sa jaquette file dans un tunnel de lumière jusqu\'à ce qu\'il s\'ouvre.' },
  ],
  '0.60.0': [
    { icone: 'recherche', grande: true, titre: 'Tout au clavier', texte: 'Ctrl+K : lance un jeu, vérifie ton PC, teste ton écran ou ton casque sans chercher la page. Les fautes de frappe passent aussi.' },
  ],
  '0.59.0': [
    { icone: 'jouer', grande: true, titre: 'Teste ton casque', texte: 'Des pas autour de toi : clique d\'où ils viennent. L\'app voit si la gauche et la droite sont inversées. Dans Mon PC, onglet Tests.' },
  ],
  '0.58.0': [
    { icone: 'recherche', grande: true, titre: 'Ton clavier en 3D', texte: 'Chaque touche s\'enfonce et s\'allume. L\'app repère celles qui tapent deux fois et compte combien passent ensemble. Dans Mon PC, onglet Tests.' },
  ],
  '0.57.0': [
    { icone: 'recherche', grande: true, titre: 'Teste ton écran', texte: 'Fréquence réelle, traînées, pixels morts, cases sombres : en plein écran, avec des vaisseaux en 3D. Dans Mon PC, onglet Écrans.' },
  ],
  '0.56.0': [
    { icone: 'trophee', grande: true, titre: 'Ton année de jeu en ville 3D', texte: 'Une tour par jour joué, tes chiffres un par un, et une image à partager. Sur l\'accueil, jusqu\'à fin janvier.' },
    { icone: 'reglages', titre: 'Pages en pleine largeur', texte: 'Plus de bande vide à droite sur les grands écrans.' },
  ],
  '0.55.0': [
    { icone: 'jouer', grande: true, phare: true, titre: 'Prêt à jouer ?', texte: 'Un clic avant ta partie : connexion, téléchargements, programmes gourmands, écran et chaleur vérifiés en 3 secondes. Sur l\'accueil, carte Jouer.' },
  ],
  '0.54.0': [
    { icone: 'jouer', grande: true, titre: 'Échauffement à la visée', texte: 'Des cibles en 3D avec la même visée que dans ton jeu, et l\'app te dit si ta sensibilité te va. Dans Mon PC, onglet Tests.' },
  ],
  '0.53.0': [
    { icone: 'courbe', grande: true, titre: 'Ton deuxième écran', texte: 'FPS, températures, charge et ping en grand sur ton autre écran pendant que tu joues. À activer dans les réglages.' },
  ],
  '0.52.0': [
    { icone: 'eclair', titre: 'Du clic à l\'écran', texte: 'Après une partie de plus de 5 minutes, l\'app te dit si le jeu réagit vite, et quoi changer sinon.' },
  ],
  '0.51.0': [
    { icone: 'duo', titre: 'Ton ping dans le monde', texte: 'Mon PC, onglet Tests : un globe en 3D avec ton vrai ping vers chaque région de serveurs. Pratique pour choisir la bonne dans un jeu.' },
  ],
  '0.50.0': [
    { icone: 'eclair', titre: 'Ce qu\'il reste à activer', texte: 'Dans Optimisations, le filtre « À activer » réunit tout ce qui est encore éteint. Et clique sur une optimisation pour savoir à quoi elle sert.' },
  ],
  '0.49.0': [
    { icone: 'courbe', grande: true, phare: true, titre: 'Le bilan de ta partie', texte: 'Quand tu quittes un jeu, une petite fenêtre te dit tes FPS, si c\'était fluide et ce qui a gêné. Elle se ferme seule, et se coupe dans les réglages.' },
    { icone: 'jouer', titre: 'Tes jeux près de l\'horloge', texte: 'Clic droit sur l\'icône de FPS Cagoule : tes derniers jeux se lancent de là.' },
  ],
  '0.48.0': [
    { icone: 'recherche', grande: true, phare: true, titre: 'J\'ai un problème', texte: 'FPS bas, saccades, lag, chauffe… Sur l\'accueil, choisis ce qui t\'embête : l\'app cherche la cause dans tes mesures et te donne le bouton qui corrige.' },
    { icone: 'courbe', titre: 'Statistiques par jeu', texte: 'Choisis un jeu en haut des statistiques, ou ouvre-les directement depuis Mes jeux.' },
  ],
  '0.47.0': [
    { icone: 'dossier', grande: true, phare: true, titre: 'Tout est regroupé', texte: 'Quatre parties au lieu de onze pages : Accueil, Mes jeux, Optimiser et Mon PC. Le reste est en onglets, en haut.' },
    { icone: 'reglages', titre: 'Une seule page de réglages', texte: 'La roue dentée ouvre tout d\'un coup. Et sur l\'accueil, ce qu\'il faut corriger est juste sous ton PC.' },
  ],
  '0.46.0': [
    { icone: 'reglages', titre: 'Ta visée, la même partout', texte: 'Mon PC, onglet Tests : donne ta sensibilité dans un jeu, l\'app te donne celle des autres.' },
    { icone: 'recherche', titre: 'Test de souris refait', texte: 'Il reconnaît maintenant les souris jusqu\'à 8000 Hz et te dit si la tienne est bien réglée.' },
  ],
  '0.45.0': [
    { icone: 'recherche', grande: true, titre: 'Quelle pièce changer ?', texte: 'Mon PC, onglet Composants : d\'après tes vraies parties, la pièce à changer en premier. Ou aucune, si ton PC suffit déjà.' },
  ],
  '0.44.0': [
    { icone: 'courbe', titre: 'Ton ping quand ça télécharge', texte: 'Mon PC, onglet Tests : 15 secondes pour savoir si tu lagues dès que quelqu\'un télécharge ou envoie chez toi, et quoi faire.' },
  ],
  '0.43.0': [
    { icone: 'duo', titre: 'Compare deux parties', texte: 'Page Statistiques FPS : choisis une autre partie dans « Comparer à… ». Sa courbe passe derrière et les vrais écarts ressortent.' },
    { icone: 'sauvegarde', titre: 'Nettoyage tout seul', texte: 'Page Nettoyage : active « Tout seul, chaque semaine ». Jamais pendant une partie, et sans toucher à la corbeille ni aux navigateurs.' },
  ],
  '0.42.0': [
    { icone: 'reglages', titre: 'Le compteur où tu veux', texte: 'Réglages, En jeu : clique sur un coin de l\'écran pour y placer le compteur FPS. Il montre aussi une mini-courbe des 40 dernières secondes.' },
    { icone: 'discord', titre: 'Ta config en image', texte: 'Mon PC, bouton « Partager » : ton PC en 3D, ses composants et ton score sur une image à coller dans Discord.' },
  ],
  '0.41.0': [
    { icone: 'chaud', titre: 'La température sous la courbe', texte: 'Dans le détail d\'une partie, vois si tes FPS baissent quand ta carte graphique chauffe. Pour les parties jouées à partir de maintenant.' },
    { icone: 'courbe', grande: true, titre: 'Prévenu quand tes FPS baissent', texte: 'L\'accueil te le dit si un jeu tourne nettement moins bien qu\'avant, avec ce qui a changé au même moment : pilote, chaleur, programme de fond…' },
  ],
  '0.40.0': [
    { icone: 'montage', titre: 'Tes parties en relief', texte: 'Page Statistiques FPS : une crête par partie, en 3D. Clique dessus pour l\'ouvrir, fais glisser pour tourner.' },
    { icone: 'courbe', titre: 'Ton écran est-il bien rempli ?', texte: 'Page Statistiques FPS : combien de temps tes FPS suivent vraiment ton écran, et quoi faire sinon. Marche aussi pour tes anciennes parties.' },
  ],
  '0.39.0': [
    { icone: 'reglages', titre: 'Plus rien ne saute en silence', texte: 'Quand une mise à jour de Windows ou d\'un pilote annule des optimisations, l\'accueil te le dit et les remet en un clic.' },
    { icone: 'dossier', titre: 'Le nettoyage en 3D', texte: 'Chaque cube est un bout de l\'espace à libérer. Au nettoyage, ils s\'envolent.' },
    { icone: 'chaud', titre: 'Un Windows qui démarre plus vite', texte: 'Optimisations, Démarrage : la mémoire que prend chaque programme lancé avec Windows, ceux qui le ralentissent, et la durée de tes derniers démarrages.' },
  ],
  '0.38.0': [
    { icone: 'jouer', grande: true, premiere: true, titre: 'Deux apps, chacune son métier', texte: 'FPS Cagoule se concentre sur ton PC et tes FPS. Les clips et Rainbow Six ont maintenant leur app : R6 Cagoule. Installe-la depuis l\'accueil : elle reprend tes clips, tes comptes et ton historique.' },
    { icone: 'courbe', titre: 'Qui mange tes FPS', texte: 'Page Statistiques FPS, après chaque partie : les saccades sur la courbe, les programmes de fond qui ont pris du processeur, et l\'effet réel de chaque pilote ou optimisation.' },
    { icone: 'eclair', titre: 'Optimisation en 3D', texte: 'Optimisation recommandée et Boost maximum montrent ton PC en 3D et chaque étape qui se valide.' },
    { icone: 'recherche', titre: 'D\'où vient le lag', texte: 'Pendant tes parties, l\'app surveille aussi ta connexion : elle te dit si ça venait de chez toi (box, Wi-Fi) ou d\'Internet. Se coupe dans Réglages, En jeu.' },
    { icone: 'trophee', titre: 'Trophées en 3D', texte: 'Heures de jeu, FPS, score du PC, optimisations : 8 médailles à faire monter de Bronze à Diamant.' },
    { icone: 'reglages', titre: 'Pilotes, plus clair', texte: 'Ta carte graphique en 3D, le pilote installé et le nouveau côte à côte.' },
  ],
  '0.34.0': [
    { icone: 'eclair', grande: true, phare: true, titre: 'Ton PC en 3D', texte: 'Tes vrais composants, éclairés selon leur température. Clique sur une pièce pour tout savoir, et choisis ton boîtier dans Mon PC, Personnaliser.' },
  ],
};

const nouveautes = { liste: [], etape: 0 };

function afficherNouveautes() {
  const n = nouveautes.liste.length;
  const e = nouveautes.liste[nouveautes.etape];
  $('#nouveautes-etape').innerHTML = `<div class="nouveaute-icone">${ICONES_NOUVEAUTES[e.icone] || ''}</div>
    <p class="nouveaute-version">Nouveau dans la ${esc(e.version)}</p>
    <h2 id="nouveautes-titre">${esc(e.titre)}</h2>
    <p>${esc(e.texte)}</p>`;
  $('.nouveautes-points').innerHTML = nouveautes.liste.map((_, i) => `<span class="${i === nouveautes.etape ? 'actif' : ''}"></span>`).join('');
  $('#nouveautes-suivant').textContent = nouveautes.etape === n - 1 ? 'C\'est parti' : 'Suivant';
  $('#nouveautes-passer').hidden = nouveautes.etape === n - 1;
}

/** Beaucoup de versions sautées : tout sur un seul écran, les grandes nouveautés d'abord, le reste à déplier */
const NOUVEAUTES_UNE_PAR_UNE = 4;
function resumerNouveautes() {
  const { grandes, autres } = trierNouveautes(nouveautes.liste), icone = (e) => ICONES_NOUVEAUTES[e.icone] || '';
  $('.nouveautes-points').innerHTML = '';
  $('#nouveautes-etape').innerHTML = `<h2 id="nouveautes-titre">${nouveautes.liste.length} nouveautés</h2>
    <div class="nv-grandes">${grandes.map((e, i) => `<div class="nv-grande" style="animation-delay:${i * 70}ms">${icone(e)}<strong>${esc(e.titre)}</strong><p>${esc(e.texte)}</p></div>`).join('')}</div>
    <details class="nv-reste"><summary>Voir les ${autres.length} autres</summary><div class="nv-autres">${autres.map((e) => `<details name="nouveaute"><summary>${icone(e)}${esc(e.titre)}</summary><p>${esc(e.texte)}</p></details>`).join('')}</div></details>`;
  $('.nv-reste').hidden = !autres.length;
  $('#nouveautes-suivant').textContent = 'C\'est parti';
  $('#nouveautes-passer').hidden = true;
}

/** Une fois par mise à jour (versions sautées comprises), si ce n'est pas la première installation */
function montrerNouveautes() {
  let vue = null;
  try {
    vue = localStorage.getItem('versionVue');
    localStorage.setItem('versionVue', etat.version);
  } catch {}
  const liste = nouveautesManquees(NOUVEAUTES, vue, etat.version).filter((e) => e.icone !== 'discord' || etat.discord);
  if (!liste.length || vue === etat.version || !reglages?.assistant_fait) return;
  Object.assign(nouveautes, { liste, etape: 0 });
  $('#nouveautes').classList.toggle('resume', liste.length > NOUVEAUTES_UNE_PAR_UNE);
  if (liste.length > NOUVEAUTES_UNE_PAR_UNE) resumerNouveautes();
  else afficherNouveautes();
  $('#nouveautes').hidden = false;
  $('#nouveautes-suivant').focus({ preventScroll: true });
}
$('#nouveautes-suivant').addEventListener('click', () => {
  if (nouveautes.liste.length > NOUVEAUTES_UNE_PAR_UNE || nouveautes.etape >= nouveautes.liste.length - 1) return ($('#nouveautes').hidden = true);
  nouveautes.etape++;
  afficherNouveautes();
});
$('#nouveautes-passer').addEventListener('click', () => ($('#nouveautes').hidden = true));
$('#nouveautes-visite').addEventListener('click', () => {
  $('#nouveautes').hidden = true;
  visiter(allerA);
});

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
// Mots qu'on tape souvent et qui ne sont pas dans les titres
const MOTS_PAGES = {
  accueil: 'score analyse tableau bord',
  jeux: 'boost profil priorite resolution etire lancer',
  fps: 'statistiques fps 1% low courbe sessions',
  trophees: 'succes medailles recompenses objectifs',
  optimisations: 'tweaks reglages windows boost',
  nettoyage: 'nettoyer fichiers temporaires desinstaller programmes espace disque',
  pilotes: 'drivers nvidia amd mise a jour',
  analyse: 'usb prises hub ports analyse memoire ram bios processeur carte graphique acheter piece upgrade changer 3d',
  tests: 'analyse ping connexion internet souris dns lag telechargement debit bufferbloat sensibilite dpi edpi convertir echauffement visee aim trainer cibles reflexes reaction clavier casque son pas micro voix',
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
    const titre = (el.matches('label') ? el.textContent : el.childNodes[0]?.textContent || el.textContent).replace(/\s+/g, ' ').trim();
    if (titre.length < 3 || titre.length > 70) return;
    indexFixe.push({ titre, page: id, el });
  });
});

function nomPage(id) {
  const b = document.querySelector(`button[data-page="${id}"]:not(#btn-coin-reglages) span`);
  return b ? b.textContent : id === 'reglages' ? 'Réglages' : id;
}

/** Ce qu'on peut faire tout de suite, sans chercher la page. `el` : carte à montrer, `faire` : à lancer. */
const ACTIONS = [
  { titre: 'Prêt à jouer ?', mots: 'verifier avant partie', icone: 'accueil', debut: true, faire: () => $('#btn-pret').click() },
  { titre: 'Analyser mon PC', mots: 'score scan verifier', icone: 'accueil', debut: true, faire: () => { allerA('accueil'); $('#btn-analyser').click(); } },
  { titre: 'J\'ai un problème', mots: 'aide depannage saccades lag fps bas chauffe lent plante crash ecran bleu', icone: 'accueil', debut: true, faire: () => $('#btn-probleme').click() },
  { titre: 'Visite guidée', mots: 'aide tour ou trouver comprendre debut menu', icone: 'accueil', faire: () => visiter(allerA) },
  { titre: 'Test d\'endurance', mots: 'stress stabilite chauffe temperature ventilateur tenir', icone: 'benchmark', page: 'benchmark', cible: '#endurance-carte' },
  { titre: 'Remonter le temps', mots: 'annuler revenir historique changements avant defaire', icone: 'optimisations', faire: () => { allerA('optimisations'); remonterTemps(); } },
  { titre: 'M\'échauffer à la visée', mots: 'aim trainer cibles reflexes entrainement', icone: 'tests', debut: true, page: 'tests', cible: '#visee-carte' },
  { titre: 'Tester mon écran', mots: 'hz frequence pixels morts trainees ghosting noirs', icone: 'ecrans', debut: true, faire: testerEcranPrincipal },
  { titre: 'Tester mon casque', mots: 'son audio pas gauche droite ecouteurs', icone: 'tests', page: 'tests', cible: '#ecoute-carte' },
  { titre: 'Tester mon micro', mots: 'voix son discord vocal gresille bruit volume entendre', icone: 'tests', page: 'tests', cible: '#micro-carte' },
  { titre: 'Tester ma manette', mots: 'gamepad joystick stick drift derive zone morte xbox dualsense vibration', icone: 'tests', page: 'tests', cible: '#manette-carte' },
  { titre: 'Mes disques en direct', mots: 'ssd nvme disque dur place vitesse debit usure temperature duree de vie', icone: 'analyse', page: 'analyse', cible: '#carte-disques' },
  { titre: 'Mes cœurs en direct', mots: 'processeur cpu charge threads coeur', icone: 'analyse', page: 'analyse', cible: '#carte-puce' },
  { titre: 'Secure Boot et TPM 2.0', mots: 'anti triche anticheat faceit valorant call of duty battlefield legende ranked bios hvci integrite memoire', icone: 'analyse', page: 'analyse', cible: '#carte-bios' },
  { titre: 'Quel pilote me fait saccader', mots: 'saccade latence dpc latencymon micro coupure freeze stutter pilote', icone: 'tests', page: 'tests', cible: '#carte-coupures' },
  { titre: 'Tester mon clavier', mots: 'touches double frappe ghosting', icone: 'tests', page: 'tests', cible: '#clavier-carte' },
  { titre: 'Tester ma connexion', mots: 'ping internet lag box wifi', icone: 'tests', faire: () => { allerA('tests'); bancs.montrer('connexion'); $('#btn-ping').click(); $('#btn-ping').scrollIntoView({ block: 'center' }); } },
  { titre: 'Tableau de bord sur mon deuxième écran', mots: 'moniteur fps temperatures', icone: 'ecrans', faire: () => $('#btn-moniteur').click() },
  { titre: 'Tableau de bord sur mon téléphone', mots: 'iphone android qr code fps temperatures', icone: 'ecrans', faire: () => { allerA('reglages'); telephone.ouvrir(); } },
  { titre: 'Vérifier et réparer Windows', mots: 'sfc dism scannow fichiers abimes corrompus plante ecran bleu', icone: 'nettoyage', page: 'nettoyage', cible: '#reparer' },
  { titre: 'Qui utilise ma connexion', mots: 'telecharge debit internet programme lag steam mise a jour', icone: 'tests', faire: () => { allerA('tests'); bancs.montrer('connexion'); $('#carte-qui').scrollIntoView({ block: 'center' }); if (!quiEnCours) $('#btn-qui').click(); } },
  { titre: 'Ça tourne chez moi ?', mots: 'config requise minimum recommandé acheter jeu steam compatible', icone: 'jeux', faire: () => { allerA('jeux'); tourne.ouvrir(); } },
  { titre: 'Éteindre le PC tout seul', mots: 'extinction arrêt veille téléchargement fini dormir minuterie', icone: 'reglages', faire: () => extinction.ouvrir() },
  { titre: 'Duel de PC avec un pote', mots: 'comparer ami copain versus vs code', icone: 'analyse', faire: () => { allerA('analyse'); duel.ouvrir(); } },
  { titre: 'Copier le diagnostic', mots: 'bug erreur marche pas probleme app rapport', icone: 'reglages', faire: () => $('#btn-diagnostic').click() },
  { titre: 'Chercher une mise à jour', mots: 'version nouveau', icone: 'reglages', faire: () => { allerA('reglages'); $('#btn-maj').click(); } },
];
async function testerEcranPrincipal() {
  const l = await appel('ecrans_liste'), x = l.find((e) => e.principal) || l[0];
  if (!x || !(await ouvrirTestEcran(x))) toast('Aucun écran trouvé.');
}
const ouvrirTestEcran = (x, bouton) => appel('essai_ecran_ouvrir', { id: x.id, nom: x.nom, hz: x.hz, max: Math.max(...x.frequences, x.hz) }, bouton);

/** Jeux qu'on peut lancer, les plus joués d'abord */
function jeuxALancer() {
  const rang = new Map([...document.querySelectorAll('#tb-jeux .tb-jeu')].map((b, n) => [Number(b.dataset.i), n]));
  return profils
    .map((p, i) => ({ titre: `Jouer à ${p.nom}`, sous: 'Jeu', icone: 'jeux', poids: 4, rang: rang.get(i) ?? 99, faire: () => jouer(i), nom: p.nom }))
    .filter((j) => vignettes.get(j.nom)?.jouable)
    .sort((a, b) => a.rang - b.rang);
}

function entreesRecherche() {
  const pages = [...document.querySelectorAll('button[data-page]')]
        .map((b) => ({ titre: nomPage(b.dataset.page), sous: groupeDe(b.dataset.page)?.getAttribute('aria-label') || 'Page', page: b.dataset.page, mots: MOTS_PAGES[b.dataset.page] || '', poids: 3 }));
  const fixes = indexFixe.map((x) => {
    const onglet = x.el.closest('.reglages-panneau')?.dataset.panneau;
    return { ...x, sous: onglet ? `Réglages · ${NOMS_ONGLETS_REGLAGES[onglet]}` : nomPage(x.page), poids: 2 };
  });
  const opti = tweaks
    .filter((t) => t.disponible)
    .map((t) => ({ titre: t.titre, sous: ['Optimisations', (CATEGORIES_OPTI.find(([c]) => c === t.categorie) || [])[1]].filter(Boolean).join(' · '), page: 'optimisations', tweak: t, mots: t.description, poids: 1 }));
  const jeux = profils.map((p) => ({ titre: p.nom, sous: 'Mes jeux', page: 'jeux', jeu: p.nom, poids: 1 }));
  return [...ACTIONS.map((a) => ({ ...a, sous: 'Action', poids: 4 })), ...jeuxALancer(), ...pages, ...fixes, ...opti, ...jeux];
}

const recherche = { resultats: [], choisi: 0 };

function chercherDans(texte) {
  if (texte.trim()) return classer(entreesRecherche(), texte);
  // Rien de tapé : tes jeux les plus joués, puis ce qu'on fait le plus souvent
  return [...jeuxALancer().slice(0, 3), ...ACTIONS.filter((a) => a.debut).map((a) => ({ ...a, sous: 'Action' }))];
}

function afficherRecherche() {
  recherche.resultats = chercherDans($('#recherche-texte').value);
  recherche.choisi = Math.min(recherche.choisi, Math.max(0, recherche.resultats.length - 1));
  $('#recherche-resultats').innerHTML = recherche.resultats.length
    ? recherche.resultats
        .map((r, i) => {
          const image = r.nom && vignettes.get(r.nom)?.image;
          const icone = image ? '' : document.querySelector(`button[data-page="${r.icone || r.page}"] svg`)?.outerHTML || '';
          return `<li role="option" data-i="${i}" class="${i === recherche.choisi ? 'actif' : ''}" aria-selected="${i === recherche.choisi}">
          <span class="recherche-icone${r.sous === 'Action' || r.sous === 'Jeu' ? ' vive' : ''}"${image ? ` style="background-image:url('${image}')"` : ''}>${icone}</span><span class="recherche-titre">${esc(r.titre)}</span><small>${esc(r.sous)}</small></li>`;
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
  if (r.faire) return r.faire();
  allerA(r.page);
  let el = r.cible ? $(r.cible) : r.el;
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
  bancs.pour(el);
  const onglet = el.closest('.reglages-panneau')?.dataset.panneau;
  if (onglet) ouvrirReglages(onglet);
  requestAnimationFrame(() => {
    // Un titre de partie montre la carte qui le suit
    const cible = el.closest('.tweak, .tuile-jeu, label.bascule') || el.closest('.carte') || (el.matches('.section') && el.nextElementSibling) || el;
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


/* ---------- Page Réglages : tout sur une seule page ---------- */
const NOMS_ONGLETS_REGLAGES = { general: "L'app", parties: 'Pendant les parties', sauvegarde: 'Sauvegarde' };

/** Ce que la page doit charger quand elle s'affiche */
function chargerOngletReglages() {
  chargerChoixFermer().catch(() => {});
  afficherReglages();
}

/** Ouvre la page Réglages sur une partie (boutons « Réglages » des pages, recherche) */
function ouvrirReglages(partie) {
  if (!$('#page-reglages').classList.contains('actif')) allerA('reglages');
  document.querySelector(`.reglages-panneau[data-panneau="${partie}"]`)?.scrollIntoView({ block: 'nearest' });
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-vers-reglages]');
  if (b) ouvrirReglages(b.dataset.versReglages);
});
