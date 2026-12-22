import test from 'node:test';
import assert from 'node:assert/strict';
import { remplissage } from '../ui/remplissage.js';

const l = (n, v) => Array(n).fill(v);

test('part du temps où les FPS suivent l\'écran', () => {
  const r = remplissage([...l(30, 250), ...l(70, 200)], 240, 'gpu');
  assert.deepEqual([r.part, r.manque, r.classe], [30, 40, 'alerte']);
  assert.equal(remplissage(l(100, 300), 240).titre, 'Bien alimenté');
});

test('limite juste sous l\'écran : pleine', () => {
  assert.equal(remplissage(l(50, 237), 240, 'plafond').part, 100);
  assert.match(remplissage(l(50, 120), 240, 'plafond').conseil, /limite de FPS/);
  assert.match(remplissage(l(50, 120), 240, 'cpu').conseil, /processeur/);
});

test('pas de jugement sans données', () => {
  assert.equal(remplissage(l(100, 100), 0), null);
  assert.equal(remplissage(l(3, 100), 144), null);
  assert.equal(remplissage(undefined, 144), null);
});
