import test from 'node:test';
import assert from 'node:assert/strict';
import { avisSouris, cmParTour, convertir, frequenceSouris } from '../ui/souris.js';

const suite = (hz, s, t0 = 0) => Array.from({ length: hz * s }, (_, i) => t0 + (i * 1000) / hz);

test('fréquences reconnues, même arrondies par le navigateur', () => {
  for (const hz of [125, 500, 1000, 4000, 8000]) assert.equal(frequenceSouris(suite(hz, 1).map((t) => Math.round(t * 10) / 10)).hz, hz);
});

test('pauses et mouvements lents ignorés', () => {
  const t = [...suite(1000, 1), ...suite(150, 1, 1500), ...suite(1000, 1, 3000)];
  assert.equal(frequenceSouris(t).hz, 1000);
  assert.equal(frequenceSouris(suite(1000, 0.03)), null);
});

test('avis', () => {
  assert.deepEqual([125, 500, 1000, 8000].map((h) => avisSouris(h).classe), ['alerte', '', 'ok', 'ok']);
});

test('conversion connue : CS2 → Valorant divise par 3,18', () => {
  const v = convertir('cs2', 1).find((x) => x.id === 'valorant');
  assert.deepEqual([v.sensi, v.arrondi], ['0.314', false]);
  assert.equal(convertir('cs2', 1.4).find((x) => x.id === 'apex').sensi, '1.40');
});

test('un tour garde la même distance après conversion', () => {
  const avant = cmParTour('cs2', 1.2, 800);
  assert.ok(Math.abs(avant - 43.3) < 0.1);
  for (const x of convertir('cs2', 1.2)) assert.ok(x.arrondi || Math.abs(cmParTour(x.id, Number(x.sensi), 800) / avant - 1) <= 0.031, x.nom);
  assert.equal(cmParTour('r6', 0, 800), null);
});

test('sensibilité entière trop grossière signalée', () => {
  assert.equal(convertir('cs2', 0.4).find((x) => x.id === 'r6').arrondi, true);
});
