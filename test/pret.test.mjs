import test from 'node:test';
import assert from 'node:assert/strict';
import { alerteDepart, jugerPret } from '../ui/pret.js';

const G = 2 ** 30;
const bien = { pings: [12, 13, 12, 14, 12, 13, 12, 12, 13, 12, 15, 12], recu: 0.4, envoye: 0.1, fond: [{ nom: 'discord.exe', cpu: 1.2 }], memoire_libre: 18 * G, memoire_totale: 32 * G, temp_gpu: 41, charge_gpu: 3, hz: 239, hz_max: 240, sur_batterie: false, economiseur: false };
const point = (r, id) => jugerPret({ ...bien, ...r }, (n) => n.replace('.exe', '')).points.find((p) => p.id === id);

test('tout va bien', () => {
  const j = jugerPret(bien);
  assert.equal(j.verdict, 'ok');
  assert.deepEqual(j.points.map((p) => p.valeur), ['12 ms', 'Aucun', 'Calmes', '18 Go', '239 Hz', '41 °C']);
  assert.ok(j.points.every((p) => !p.texte && !p.action), 'rien à lire quand tout va bien');
});
test('connexion', () => {
  assert.equal(point({ pings: Array(12).fill(null) }, 'ping').valeur, 'Pas de réponse');
  assert.equal(point({ pings: [...bien.pings.slice(2), null, null] }, 'ping').etat, 'mauvais');
  assert.equal(point({ pings: [...bien.pings.slice(1), null] }, 'ping').etat, 'ok', 'un seul perdu arrive à tout le monde');
  assert.match(point({ pings: [...bien.pings.slice(1), 130] }, 'ping').texte, /130 ms/);
  assert.equal(point({ pings: [] }, 'ping'), undefined);
});
test('téléchargement en cours', () => {
  assert.deepEqual([point({ recu: 180 }, 'debit').etat, point({ recu: 180 }, 'debit').valeur], ['mauvais', '180 Mb/s']);
  assert.match(point({ envoye: 8 }, 'debit').texte, /envoie/);
  const reseau = [{ nom: 'steam.exe', recu: 170, envoye: 1 }, { nom: 'onedrive.exe', recu: 0.1, envoye: 7 }];
  assert.equal(point({ recu: 180, reseau }, 'debit').texte, 'steam télécharge : mets-le en pause avant de jouer.');
  assert.match(point({ recu: 1, envoye: 8, reseau }, 'debit').texte, /^onedrive envoie/);
  assert.match(point({ recu: 180, reseau: [{ nom: 'svchost.exe', recu: 175, envoye: 0 }] }, 'debit').texte, /mise à jour/);
  assert.match(point({ recu: 180, reseau: [{ nom: 'discord.exe', recu: 9, envoye: 0 }] }, 'debit').texte, /^Quelque chose/, 'un petit débit n\'accuse personne');
  assert.equal(point({ recu: 6 }, 'debit').etat, 'ok', 'une vidéo ou Discord ne gêne pas');
  assert.equal(point({ recu: null, envoye: null }, 'debit'), undefined);
});
test('programmes', () => {
  const p = point({ fond: [{ nom: 'steam.exe', cpu: 9, fixe: true }, { nom: 'chrome.exe', cpu: 6.4 }] }, 'fond');
  assert.deepEqual([p.etat, p.valeur, p.action.programme, p.action.nom], ['moyen', '6,4 %', 'chrome.exe', 'chrome'], 'jamais proposer de fermer un programme fixe');
  const w = point({ fond: [{ nom: 'tiworker.exe', cpu: 24, fixe: true }] }, 'fond');
  assert.deepEqual([w.etat, w.action], ['moyen', null]);
});
test('écran, mémoire, chaleur, batterie', () => {
  assert.match(point({ hz: 60 }, 'ecran').texte, /240 Hz/);
  assert.equal(point({ hz: null, hz_max: null }, 'ecran'), undefined);
  assert.deepEqual([point({ memoire_libre: 2 * G }, 'memoire').etat, point({ memoire_libre: 4 * G }, 'memoire').etat], ['mauvais', 'moyen']);
  assert.match(point({ temp_gpu: 74 }, 'chaleur').texte, /ventilateurs/);
  assert.match(point({ temp_gpu: 74, charge_gpu: 96 }, 'chaleur').texte, /travaille déjà/);
  assert.equal(point({ temp_gpu: null }, 'chaleur'), undefined);
  assert.equal(jugerPret({ ...bien, sur_batterie: true }).verdict, 'mauvais');
});

test('accessoire Bluetooth : seulement le plus vide, et redémarrage attendu', () => {
  assert.deepEqual([80, 20, 8].map((batterie) => point({ accessoires: [{ nom: 'Casque', batterie }, { nom: 'Manette', batterie: 90 }] }, 'accessoire').etat), ['ok', 'moyen', 'mauvais']);
  assert.equal(point({ accessoires: [] }, 'accessoire'), undefined);
  assert.equal(point({ redemarrage: true }, 'maj').etat, 'moyen');
  assert.equal(point({ redemarrage: false }, 'maj'), undefined);
});
test('plusieurs affichages par-dessus le jeu', () => {
  assert.equal(point({ calques: ['NVIDIA Overlay.exe'] }, 'calques'), undefined, 'un seul ne gêne pas');
  const duo = point({ calques: ['Overwolf.exe', 'RTSS.exe'] }, 'calques');
  assert.match(duo.texte, /^Overwolf et RivaTuner se gênent/);
  assert.equal(duo.action.programme, 'Overwolf.exe');
  const trois = point({ calques: ['RTSS.exe', 'NVIDIA Overlay.exe', 'Medal.exe'] }, 'calques');
  assert.equal(trois.texte, 'RivaTuner, Overlay NVIDIA et Medal se greffent à ton jeu : garde un seul des 3.');
  assert.equal(point({ calques: ['NVIDIA Overlay.exe', 'Medal.exe'] }, 'calques').action, null);
});
test('mise à jour Steam en attente', () => {
  assert.equal(point({ jeux_maj: [] }, 'jeux-maj'), undefined);
  const un = point({ jeux_maj: [{ nom: 'Rocket League', reste: 3.2 * G }] }, 'jeux-maj');
  assert.deepEqual([un.valeur, un.texte, un.etat], ['3,2 Go', 'Steam doit mettre à jour Rocket League avant de le lancer.', 'moyen']);
  assert.equal(point({ jeux_maj: [{ nom: 'A', reste: 0 }] }, 'jeux-maj').valeur, 'En attente');
  assert.match(point({ jeux_maj: ['A', 'B', 'C', 'D'].map((nom) => ({ nom, reste: 0 })) }, 'jeux-maj').texte, /4 jeux avant de les lancer/);
});
test('alerte au lancement d\'un jeu', () => {
  const alerte = (r, jeu = 'Rocket League') => alerteDepart({ ...bien, ...r }, jeu, (n) => n);
  assert.equal(alerte({}), null);
  assert.equal(alerte({ jeux_maj: [{ nom: 'Rocket League', reste: 2 * G }], hz: 60 }), 'Mise à jour d\'abord : 2,0 Go à télécharger.', 'la plus gênante d\'abord');
  assert.equal(alerte({ jeux_maj: [{ nom: 'Autre jeu', reste: 2 * G }] }), null, 'pas pour un autre jeu');
  assert.equal(alerte({ hz: 60 }), 'Ton écran est à 60 Hz. Il peut monter à 240 Hz.');
  assert.equal(alerte({ recu: 300, fond: [{ nom: 'jeu.exe', cpu: 60 }] }), null, 'le jeu qui démarre n\'est pas un souci');
  assert.equal(alerte({ memoire_libre: 4 * G }), null);
  assert.match(alerte({ memoire_libre: 2 * G }), /^Ferme ton navigateur/);
});

test('processeur chaud avant même de jouer', () => {
  assert.equal(point({}, 'chaleur-cpu'), undefined, 'pas de capteur');
  assert.equal(point({ temp_cpu: 52.4 }, 'chaleur-cpu').etat, 'ok');
  assert.match(point({ temp_cpu: 82 }, 'chaleur-cpu').texte, /pompe/);
  assert.equal(point({ temp_cpu: 82, fond: [{ nom: 'jeu.exe', cpu: 60 }] }, 'chaleur-cpu').etat, 'ok', 'il travaille : normal');
  assert.equal(point({ temp_cpu: 95 }, 'chaleur-cpu').etat, 'mauvais');
});
