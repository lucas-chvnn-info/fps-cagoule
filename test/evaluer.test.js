import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluer, cableLent, jeuxLents } from '../ui/evaluer.js';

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
