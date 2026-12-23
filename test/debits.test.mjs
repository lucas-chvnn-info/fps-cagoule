import test from 'node:test';
import assert from 'node:assert/strict';
import { fautif, nomReseau, phraseTelecharge } from '../ui/debits.js';
import { resumerPartie } from '../ui/bilan.js';
import { depanner } from '../ui/depanner.js';

const lags = [[60, false], [90, false], [120, false], [400, false]];
const c = (t = {}, r = {}) => ({ ping: 14, pertes: 0, genre: 'internet', lags, telecharge: { nom: 'steam.exe', secondes: 240, mbps: 180, envoie: false, lags: 3, ...t }, ...r });
const partie = (connexion) => ({ jeu: 'R6', debut: Date.now() / 1000 - 3600, duree_s: 1800, moyenne: 144, connexion, temp_gpu: 60, courbe: [140, 146, 144], pas_s: 3 });

test('le lag doit tomber pendant le téléchargement', () => {
  assert.equal(fautif(c()).nom, 'steam.exe');
  assert.equal(fautif(c({ lags: 1 })), null, 'un lag sur quatre : hasard');
  assert.equal(fautif(c({}, { genre: 'stable' })), null, 'rien à reprocher sans lag');
  assert.equal(fautif(c({}, { telecharge: undefined })), null, 'anciennes parties');
  assert.equal(fautif(undefined), null);
});
test('phrases', () => {
  assert.equal(phraseTelecharge(c()), 'Steam a téléchargé pendant 4 min (180 Mb/s).');
  assert.equal(phraseTelecharge(c({ nom: 'svchost.exe', secondes: 45, envoie: true, mbps: 6 })), 'Windows a envoyé des fichiers pendant 45 s (6 Mb/s).');
  assert.equal(phraseTelecharge({ genre: 'stable' }), '');
  assert.equal(nomReseau('SVCHOST.EXE'), 'Windows');
});
test('bilan et dépannage nomment le programme', () => {
  assert.equal(resumerPartie(partie(c())).conseil, 'Du lag pendant que Steam téléchargeait : mets-le en pause.');
  assert.match(resumerPartie(partie(c({ lags: 0 }))).conseil, /côté Internet/);
  const { causes } = depanner('lag', { sessions: [partie(c())], reglages: { veille_connexion: true } });
  assert.match(causes[0].titre, /^Steam téléchargeait/);
});
