import test from 'node:test';
import assert from 'node:assert/strict';
import { TOURS, bilan, ecart, tirer } from '../ui/ecoute.js';

const jeu = (f) => bilan(tirer().map((vrai) => ({ vrai, dit: (f(vrai) + 720) % 360 })));

test('tirage : huit directions, chacune une fois', () => {
  assert.deepEqual([...tirer()].sort((a, b) => a - b), Array.from({ length: TOURS }, (_, i) => i * 45));
});

test('écart signé, y compris autour de 0', () => {
  assert.equal(ecart(350, 10), -20);
  assert.equal(ecart(10, 350), 20);
  assert.equal(Math.abs(ecart(0, 180)), 180);
});

test('réponses justes à 20° près', () => {
  const b = jeu((a) => a + 20);
  assert.equal(b.trouves, 8);
  assert.ok(!b.alerte && /8 sur 8/.test(b.titre));
});

test('casque à l\'envers', () => {
  const b = jeu((a) => -a);
  assert.ok(b.alerte);
  assert.match(b.titre, /inversées/);
});

test('devant et derrière confondus, mais bons côtés', () => {
  const b = jeu((a) => 180 - a);
  assert.match(b.titre, /Devant et derrière/);
  assert.ok(!b.alerte);
  // Toujours « devant » : le cas le plus courant au casque
  assert.match(jeu((a) => (Math.cos((a * Math.PI) / 180) < -0.1 ? 180 - a : a)).titre, /Devant et derrière/);
});

test('réponses au hasard : jamais « casque à l\'envers » à tort quand la moitié est du bon côté', () => {
  const b = bilan([0, 45, 90, 135, 180, 225, 270, 315].map((vrai, i) => ({ vrai, dit: i % 2 ? vrai + 100 : 360 - vrai })));
  assert.ok(!b.alerte);
});
