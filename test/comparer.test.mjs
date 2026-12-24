import test from 'node:test';
import assert from 'node:assert/strict';
import { adversaires, comparerParties, differences, etirer } from '../ui/comparer.js';

const p = (o) => ({ jeu: 'R6', courbe: Array(20).fill(200), moyenne: 200, low1: 150, duree_s: 1200, ...o });

test('même jeu seulement, jamais elle-même', () => {
  const s = p(), l = [s, p(), p({ jeu: 'CS2' }), p({ courbe: [] })];
  assert.deepEqual(adversaires(l, s), [l[1]]);
});

test('courbe ramenée à la même longueur, bouts gardés', () => {
  assert.deepEqual(etirer([0, 10, 20], 5), [0, 5, 10, 15, 20]);
  assert.deepEqual(etirer([1, 2, 3, 4], 2), [1, 4]);
});

test('petits écarts sans conclusion, gros écarts dans le bon sens', () => {
  const par = (a, b) => Object.fromEntries(comparerParties(p(a), p(b)).map((x) => [x.nom, x]));
  assert.equal(par({ moyenne: 204 }, {})['FPS moyen'].sens, 0);
  const r = par({ moyenne: 240, temp_gpu: 80, saccades: { nombre: 40 } }, { temp_gpu: 70, saccades: { nombre: 0 } });
  assert.deepEqual([r['FPS moyen'].ecart, r['FPS moyen'].sens], ['+20 %', 1]);
  assert.deepEqual([r['Carte graphique'].ecart, r['Carte graphique'].sens], ['+10 °C', -1]);
  assert.equal(r['Saccades par minute'].sens, -1);
  assert.equal(comparerParties(p(), p()).length, 2);
});

test('différences signalées', () => {
  assert.deepEqual(differences(p({ boost: true, pilote: '591.44' }), p({ boost: false, pilote: '581.80' })), ['boost seulement sur celle-ci', 'pilote 591.44 contre 581.80']);
  assert.deepEqual(differences(p(), p()), []);
});

test('température du processeur comparée seulement si les deux parties l\'ont', () => {
  const p = (x) => ({ moyenne: 200, low1: 150, duree_s: 1800, ...x }), noms = (a, b) => comparerParties(p(a), p(b)).filter((l) => l.nom === 'Processeur');
  assert.equal(noms({ temp_cpu: 80 }, {}).length, 0);
  assert.equal(noms({ temp_cpu: 88 }, { temp_cpu: 76 })[0].sens, -1);
});
