import test from 'node:test';
import assert from 'node:assert/strict';
import { conseilLimite } from '../ui/limitefps.js';

const partie = (genre, bas, haut, jeu = 'R6') => ({ jeu, debut: 1, duree_s: 1800, moyenne: (bas + haut) / 2, limite: { genre }, courbe: Array.from({ length: 101 }, (_, i) => bas + ((haut - bas) * i) / 100) });
const n = (k, ...a) => Array.from({ length: k }, () => partie(...a));

test('assez de FPS pour l\'écran : juste en dessous', () => {
  const c = conseilLimite(n(3, 'cpu', 240, 320), 'R6', 240);
  assert.deepEqual([c.genre, c.fps], ['ecran', 237]);
});
test('carte graphique à fond : une limite que le PC tient', () => {
  const c = conseilLimite(n(3, 'gpu', 90, 130), 'R6', 240);
  assert.equal(c.genre, 'carte');
  assert.ok(c.fps >= 93 && c.fps <= 96, String(c.fps));
  assert.equal(conseilLimite(n(3, 'chaleur', 90, 130), 'R6', 240).genre, 'chaleur');
});
test('jamais plus de 15 % de FPS en moins, ni sous 45', () => {
  assert.equal(conseilLimite(n(3, 'gpu', 40, 160), 'R6', 240).fps, 85);
  assert.equal(conseilLimite(n(3, 'gpu', 30, 55), 'R6', 60), null);
});
test('rien à conseiller', () => {
  assert.equal(conseilLimite(n(3, 'plafond', 140, 144), 'R6', 240), null, 'déjà limité');
  assert.equal(conseilLimite(n(3, 'cpu', 195, 205), 'R6', 240), null, 'déjà régulier');
  assert.equal(conseilLimite(n(1, 'gpu', 90, 130), 'R6', 240), null, 'une seule partie');
  assert.equal(conseilLimite(n(3, 'gpu', 90, 130, 'Autre'), 'R6', 240), null);
});
