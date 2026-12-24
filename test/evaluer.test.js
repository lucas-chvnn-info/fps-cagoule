import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluer, cableLent, jeuxLents, ecranLent, ecranMalBranche, genreCarte, barEteint, microcodeManquant, trierMasques } from '../ui/evaluer.js';

const Go = 1024 ** 3;
const pcSain = {
  ram: [
    { capacite: 16 * Go, vitesse: 6000, vitesseReelle: 6000, type: 34 },
    { capacite: 16 * Go, vitesse: 6000, vitesseReelle: 6000, type: 34 },
  ],
  gpus: [{ nom: 'NVIDIA GeForce RTX 4070', hz: 165, hzMax: 165, datePilote: '2026-10-01' }],
  plan: { guid: '8c5e7fd1-ce92-466d-be55-c3230bc7bdb8', nom: 'Performances élevées' },
  reglages: { modeJeu: 1, gameDvr: 0, hags: 2, accelerationSouris: '0' },
  volumes: [{ lettre: 'C:', taille: 1000 * Go, libre: 400 * Go }],
  lecteurSysteme: 'C:',
  typeDisqueSysteme: 'SSD',
  disques: [{ nom: 'Samsung 990', sante: 'Healthy' }],
  demarrage: [],
  os: { joursAllume: 1 },
  vbs: 0,
};
const maintenant = new Date('2026-11-07');

test('un PC bien réglé a 100', () => {
  assert.deepEqual(evaluer(pcSain, { maintenant }), { score: 100, problemes: [] });
});

test('les problèmes graves passent en premier et baissent le score', () => {
  const pc = { ...pcSain, ram: [pcSain.ram[0]], gpus: [{ ...pcSain.gpus[0], hz: 60 }], reglages: { ...pcSain.reglages, modeJeu: 0 } };
  const { score, problemes } = evaluer(pc, { maintenant });
  assert.deepEqual(problemes.map((p) => p.id), ['ram-canal', 'ecran-hz', 'mode-jeu']);
  assert.equal(score, 100 - 15 - 15 - 8);
  assert.equal(problemes[2].correctif, 'mode-jeu');
});

test('RAM DDR4 sans XMP et disque presque plein', () => {
  const pc = {
    ...pcSain,
    ram: pcSain.ram.map((b) => ({ ...b, type: 26, vitesse: 2133, vitesseReelle: 2133 })),
    volumes: [{ lettre: 'C:', taille: 500 * Go, libre: 12 * Go }],
  };
  const ids = evaluer(pc, { maintenant }).problemes.map((p) => p.id);
  assert.ok(ids.includes('ram-xmp'));
  assert.ok(ids.includes('disque-plein'));
});

test('une analyse incomplète ne plante pas', () => {
  assert.equal(evaluer({}, { maintenant }).score, 98); // seule la planification GPU inconnue est signalée
});

test('carte graphique virtuelle ignorée', () => {
  const pc = {
    ...pcSain,
    plan: { guid: '11111111-2222-3333-4444-555555555555', nom: 'High performance' },
    gpus: [{ nom: 'Microsoft Hyper-V Video', datePilote: '2006-06-21', hz: 60, hzMax: 0 }],
  };
  assert.equal(evaluer(pc, { maintenant }).score, 100);
});

test('analyse complète : msconfig, nettoyage, optimisations, jeux', () => {
  const pc = { ...pcSain, limitesDemarrage: [{ cle: 'numproc', valeur: '4' }] };
  const extra = { nettoyable: 3 * Go, recommandeesInactives: 6, applis: 2, jeux: ['Rainbow Six Siege'], attente: 1 };
  const { problemes, score } = evaluer(pc, { maintenant, extra });
  assert.deepEqual(problemes.map((p) => p.id), ['msconfig', 'redemarrage', 'optimisations', 'nettoyage-espace', 'applis', 'jeux']);
  assert.equal(problemes[3].titre, '3,0 Go de fichiers inutiles');
  assert.equal(score, 100 - 15 - 8 - 8 - 8 - 2 - 2);
  assert.equal(evaluer(pcSain, { maintenant, extra: { nettoyable: 100 * 1024 ** 2 } }).score, 100);
});

test('mémoire presque pleine', () => {
  const pc = { ...pcSain, os: { joursAllume: 1, ramTotaleKo: 16 * 1048576, ramLibreKo: 0.8 * 1048576 } };
  const p = evaluer(pc, { maintenant }).problemes[0];
  assert.equal(p.id, 'ram-pleine');
  assert.equal(p.titre, 'Mémoire utilisée à 95 %');
  assert.equal(p.gravite, 'haute');
});

test('un portable sur batterie est signalé en premier', () => {
  const { problemes } = evaluer(pcSain, { maintenant, extra: { surBatterie: true } });
  assert.equal(problemes[0].id, 'batterie');
  assert.equal(problemes[0].gravite, 'haute');
  assert.equal(evaluer(pcSain, { maintenant, extra: { economiseur: true } }).problemes[0].id, 'economiseur');
});

test('carte graphique plus chaude qu\'il y a trois mois', () => {
  const { problemes } = evaluer(pcSain, { maintenant, extra: { poussiere: { jeu: 'R6', avant: 70, apres: 78, mois: 3 } } });
  assert.deepEqual(problemes.map((p) => p.id), ['poussiere']);
  assert.match(problemes[0].detail, /78 °C sur R6, contre 70 °C il y a 3 mois/);
});

test('jeux sur un disque dur alors qu\'un SSD a de la place', () => {
  const G = 1024 ** 3, d = (lettre, rotatif, libre, ...noms) => ({ lettre, rotatif, libre: libre * G, jeux: noms.map((nom) => ({ nom })) });
  const lents = jeuxLents([d('C:', false, 200, 'Valorant'), d('D:', true, 900, 'GTA V', 'Rust')]);
  assert.deepEqual([lents.noms, lents.ssd], [['GTA V', 'Rust'], 'C:']);
  assert.equal(jeuxLents([d('C:', false, 20, 'Valorant'), d('D:', true, 900, 'GTA V')]), null, 'SSD plein : rien à proposer');
  assert.equal(jeuxLents([d('C:', null, 200), d('D:', null, 900, 'GTA V')]), null, 'type inconnu : on se tait');
  assert.equal(jeuxLents(null), null);
  const { problemes } = evaluer(pcSain, { maintenant, extra: { jeuxLents: { ...lents, noms: ['GTA V'] } } });
  assert.deepEqual([problemes[0].id, problemes[0].titre], ['jeux-lents', 'GTA V est sur un disque dur']);
});

test('câble réseau bridé', () => {
  assert.deepEqual(['100 Mbps', '10 Mbps', '1 Gbps', '2.5 Gbps', '1000 Mbps', '', undefined].map((vitesse) => cableLent({ wifi: false, vitesse })), [true, true, false, false, false, false, false]);
  assert.equal(cableLent({ wifi: true, vitesse: '100 Mbps' }), false);
});

test('puce du processeur ou vraie carte graphique', () => {
  for (const n of ['Intel(R) UHD Graphics 770', 'Intel(R) Iris(R) Xe Graphics', 'Intel(R) Arc(TM) Graphics', 'AMD Radeon(TM) Graphics', 'AMD Radeon(TM) RX Vega 11 Graphics', 'AMD Radeon 780M Graphics']) assert.equal(genreCarte(n), 'puce', n);
  for (const n of ['NVIDIA GeForce RTX 5070', 'AMD Radeon RX 7800 XT', 'Intel(R) Arc(TM) B580 Graphics', 'NVIDIA GeForce GTX 1650', 'AMD Radeon RX Vega 56']) assert.equal(genreCarte(n), 'carte', n);
  assert.equal(genreCarte('Parsec Virtual Display Adapter'), null);
});

test('écran branché sur la carte mère', () => {
  const puce = { nom: 'AMD Radeon(TM) Graphics', largeur: 1920, hz: 60 }, carte = { nom: 'NVIDIA GeForce RTX 5070', largeur: null, hz: null };
  assert.deepEqual(ecranMalBranche([puce, carte]), { carte: 'NVIDIA GeForce RTX 5070' });
  assert.equal(ecranMalBranche([puce, carte], true), null, 'normal sur un portable');
  assert.equal(ecranMalBranche([puce, { ...carte, largeur: 2560 }]), null, 'un écran sur chaque');
  assert.equal(ecranMalBranche([{ ...puce, largeur: null }, { ...carte, largeur: 2560 }]), null);
  assert.equal(ecranMalBranche([puce]), null, 'pas de vraie carte');
  assert.equal(ecranMalBranche([{ ...puce, largeur: null }, carte]), null, 'aucun écran allumé');
  assert.equal(ecranMalBranche([puce, carte, { nom: 'Parsec Virtual Display Adapter', largeur: 1920 }]), null, 'écran virtuel : on ne sait pas');
  assert.equal(evaluer({ ...pcSain, gpus: [puce, { ...pcSain.gpus[0], hz: null }] }, { maintenant }).problemes[0].id, 'ecran-carte-mere');
});

test('carte graphique dans un emplacement secondaire', () => {
  const ids = (extra) => evaluer(pcSain, { maintenant, extra }).problemes.map((p) => p.id);
  assert.deepEqual(ids({ lignesPcie: 4 }), ['carte-emplacement']);
  for (const extra of [{ lignesPcie: 16 }, { lignesPcie: 8 }, { lignesPcie: null }, { lignesPcie: 0 }, { lignesPcie: 4, portable: true }]) assert.deepEqual(ids(extra), []);
});

test('écran sous sa fréquence', () => {
  const a = { nom: 'AOC', principal: true, hz: 144, frequences: [60, 120, 144] }, b = { nom: 'Dell', principal: false, hz: 60, frequences: [60, 75] };
  assert.equal(ecranLent([a, b]), null, '75 Hz au lieu de 60 : pas de quoi alerter');
  assert.deepEqual(ecranLent([b, { ...a, hz: 60 }]), { nom: 'AOC', hz: 60, max: 144, principal: true });
  assert.deepEqual(ecranLent([{ ...a, hz: 60 }]).nom, '', 'un seul écran : inutile de le nommer');
  assert.equal(ecranLent([a, { ...b, frequences: [60, 165] }]).principal, false);
  assert.equal(ecranLent([{ ...a, hz: 143 }]), null, '143,98 Hz');
  assert.equal(ecranLent([a], [{ hz: 60, hzMax: 240 }]), null, 'la vraie liste passe avant la carte graphique');
  assert.equal(ecranLent([], [{ hz: 60, hzMax: 240 }]).max, 240);
  assert.equal(ecranLent([{ ...a, hz: 1, frequences: [] }]), null, 'écran virtuel');
});

test('points du BIOS qui remontent à l\'accueil', () => {
  const b = { gpu: 'NVIDIA GeForce RTX 5070', barMo: 256, cpu: 'AMD Ryzen 7 7800X3D', biosDate: '2023-01-01' };
  const ids = (bios) => evaluer(pcSain, { maintenant, extra: { bios } }).problemes.map((p) => p.id);
  assert.deepEqual(ids(b), ['resizable-bar']);
  assert.deepEqual(ids({ ...b, barMo: 12288 }), []);
  assert.equal(barEteint({ ...b, gpu: 'NVIDIA GeForce GTX 1660' }), false, 'carte trop ancienne');
  assert.equal(barEteint({ ...b, barMo: null }), false);
  assert.equal(barEteint(null), false);
  assert.deepEqual(ids({ ...b, barMo: 12288, cpu: 'Intel(R) Core(TM) i7-13700K' }), ['bios-intel']);
  assert.equal(microcodeManquant({ cpu: 'Intel(R) Core(TM) i7-13700K', biosDate: '2025-02-01' }), false);
  assert.equal(microcodeManquant({ cpu: 'Intel(R) Core(TM) i5-12600K', biosDate: '2022-02-01' }), false);
});

test('conseils masqués', () => {
  const l = [{ id: 'a', gravite: 'haute' }, { id: 'b', gravite: 'info' }, { id: 'c', gravite: 'moyenne' }];
  const r = trierMasques(l, { a: 'moyenne', b: 'info', parti: 'haute' });
  assert.deepEqual(r.visibles.map((p) => p.id), ['a', 'c'], 'a est devenu plus grave : il revient');
  assert.deepEqual(r.caches.map((p) => p.id), ['b']);
  assert.equal(trierMasques(l, {}).caches.length, 0);
});

test('un disque rapide sur une prise USB lente', () => {
  const pb = (usb) => evaluer({}, { extra: { usb } }).problemes.find((p) => p.id === 'usb-lent');
  const cam = { nom: 'Cam', genre: 'camera', bride: true };
  assert.equal(pb([{ nom: 'Souris', genre: 'souris', bride: false }]), undefined);
  assert.equal(pb(null), undefined);
  assert.equal(pb([cam]).gravite, 'info');
  assert.deepEqual([pb([cam, { nom: 'Samsung T7', genre: 'disque', bride: true }])].map((p) => [p.gravite, p.titre]), [['moyenne', 'Samsung T7 roule au ralenti']]);
});

test('SSD en fin de vie', () => {
  const ids = (d) => evaluer({ ...pcSain, disques: [{ nom: 'x', sante: 'Healthy', bus: 'NVMe', ...d }] }, { maintenant }).problemes.map((p) => p.id);
  assert.deepEqual(ids({ usure: 92 }), ['disque-use']);
  assert.deepEqual(ids({ usure: 40 }), []);
  assert.deepEqual(ids({ usure: null }), []);
  // Un disque SATA compte parfois à l'envers
  assert.deepEqual(ids({ usure: 98, bus: 'SATA' }), []);
});

test('ce que demandent les anti-triches', async () => {
  const { exigencesAntitriche: e } = await import('../ui/evaluer.js');
  const s = (b) => e(b).map((x) => x.statut);
  assert.deepEqual(s({ secureBoot: true, tpm: 2, memoireIsolee: true }), ['ok', 'ok']);
  assert.deepEqual(s({ secureBoot: true, tpm: 2, memoireIsolee: false }), ['ok', 'info']);
  const sans = e({ secureBoot: false, tpm: 2 })[0];
  assert.deepEqual([sans.statut, sans.cle], ['a-faire', 'secure']);
  assert.match(sans.texte, /Il manque Secure Boot\./);
  assert.match(e({ secureBoot: null, tpm: 0, uefi: false })[0].texte, /Secure Boot et le TPM 2\.0.*mode UEFI/);
  assert.equal(e({ secureBoot: true, tpm: 0 })[0].cle, 'tpm');
  // BIOS lu par une version plus ancienne
  assert.deepEqual([e({}), e(null)], [[], []]);
});

test('processeur ou PC entier qui chauffe plus qu\'avant', () => {
  const p = { jeu: 'R6', avant: 70, apres: 79, mois: 3 }, voir = (extra) => evaluer({}, { extra }).problemes.find((x) => x.id === 'poussiere');
  assert.match(voir({ poussiereCpu: p }).titre, /^Ton processeur/);
  assert.match(voir({ poussiereCpu: p }).detail, /pâte thermique/);
  assert.match(voir({ poussiere: p, poussiereCpu: p }).titre, /^Ton PC/);
  assert.doesNotMatch(voir({ poussiere: p }).detail, /pâte/);
});
