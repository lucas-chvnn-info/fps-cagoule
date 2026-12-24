import test from 'node:test';
import assert from 'node:assert/strict';
import { instant, montee, revoirPossible, valeurA } from '../ui/chaleur.js';

const rampe = (a, b, n = 41) => Array.from({ length: n }, (_, i) => Math.min(b, a + i));
const s = (o = {}) => ({ duree_s: 2400, courbe: [100, 200, 300], temps: rampe(50, 80), temps_cpu: [], ...o });

test('valeur entre deux points, bornée aux deux bouts', () => {
  assert.equal(valeurA([10, 20, 30], 0.25), 15);
  assert.deepEqual([valeurA([10, 20, 30], -1), valeurA([10, 20, 30], 1), valeurA([10, 20, 30], 9)], [10, 30, 30]);
  assert.deepEqual([valeurA([], 0.5), valeurA(null, 0.5), valeurA([5], 0.5)], [null, null, null]);
});
test('instant de la partie', () => {
  assert.deepEqual(instant(s(), 0.5), { t: 1200, gpu: 70, cpu: null, fps: 200 });
  assert.deepEqual(instant(s({ temps: [60, 61], temps_cpu: rampe(40, 90) }), 1), { t: 2400, gpu: null, cpu: 80, fps: 300 });
});
test('temps de chauffe', () => {
  assert.deepEqual(montee(s()), { nom: 'La carte graphique', minutes: 27, max: 80 });
  assert.equal(montee(s({ temps: rampe(76, 80) })), null, 'déjà chaude');
  assert.equal(montee(s({ temps: [] })), null);
  assert.equal(montee(s({ temps_cpu: rampe(60, 95) })).nom, 'Le processeur');
});
test('assez de relevés', () => {
  assert.deepEqual([revoirPossible(s()), revoirPossible(s({ temps: [1, 2] })), revoirPossible(s({ temps: null })), revoirPossible(null)], [true, false, false, false]);
});
