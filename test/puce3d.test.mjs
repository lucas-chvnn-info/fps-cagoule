import test from 'node:test';
import assert from 'node:assert/strict';
import { chargeCoeur, disposer } from '../ui/puce3d.js';

const pc = (n, fils = 2, fond = () => false) => Array.from({ length: n * fils }, (_, i) => ({ coeur: Math.floor(i / fils) * 2, fond: fond(Math.floor(i / fils)) }));

test('les deux moitiés d\'un cœur sont ensemble', () => {
  const p = disposer(pc(8, 2, (c) => c >= 6));
  assert.deepEqual([p.coeurs.length, p.rangees, p.colonnes], [8, 1, 8]);
  assert.deepEqual(p.coeurs[7].fils, [14, 15]);
  assert.deepEqual(p.coeurs.map((c) => c.fond), [false, false, false, false, false, false, true, true]);
  assert.equal(chargeCoeur(p.coeurs[0], [10, 30]), 20);
});

test('chaque cœur a sa place, puce centrée', () => {
  for (const n of [1, 2, 6, 8, 10, 14, 16, 24, 32]) {
    const { coeurs } = disposer(pc(n, 1)), places = new Set(coeurs.map((c) => `${c.x.toFixed(2)} ${c.y.toFixed(2)}`));
    assert.equal(places.size, n);
    assert.ok(Math.abs(Math.max(...coeurs.map((c) => c.x)) + Math.min(...coeurs.map((c) => c.x))) < 1e-9, `${n} cœurs centrés`);
  }
});
