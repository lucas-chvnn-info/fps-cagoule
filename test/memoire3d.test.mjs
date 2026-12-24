import test from 'node:test';
import assert from 'node:assert/strict';
import { repartir } from '../ui/memoire3d.js';

const compte = (l) => l.reduce((o, q) => ({ ...o, [q]: (o[q] || 0) + 1 }), {});
test('chaque case revient à son programme', () => {
  const l = repartir({ totale_mo: 1000, libre_mo: 400, programmes: [{ mo: 300 }, { mo: 100 }] }, 100);
  assert.deepEqual(compte(l), { 0: 30, 1: 10, '-1': 20, '-2': 40 });
  assert.equal(l.length, 100);
});
test('la mémoire partagée ne fait pas déborder', () => {
  assert.deepEqual(compte(repartir({ totale_mo: 1000, libre_mo: 500, programmes: [{ mo: 600 }, { mo: 400 }] }, 100)), { 0: 30, 1: 20, '-2': 50 });
  assert.deepEqual(compte(repartir({ totale_mo: 1000, libre_mo: 1000, programmes: [] }, 10)), { '-2': 10 });
});
