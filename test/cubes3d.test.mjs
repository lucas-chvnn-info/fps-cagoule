import test from 'node:test';
import assert from 'node:assert/strict';
import { cadrer, repartir } from '../ui/cubes3d.js';

const Mo = 1048576, p = (id, mo) => ({ id, octets: mo * Mo });

test('unité ronde, la plus fine qui tient sur la plaque', () => {
  const r = repartir([p('a', 380), p('b', 760), p('c', 0)], 390);
  assert.equal(r.unite, 5 * Mo);
  assert.deepEqual(r.parts.map((x) => [x.id, x.cubes]), [['a', 76], ['b', 152]]);
});

test('petites et énormes quantités', () => {
  assert.deepEqual(repartir([p('a', 0.2)]).parts[0].cubes, 1);
  assert.equal(repartir([p('a', 0)]).parts.length, 0);
  const r = repartir([p('a', 900 * 1024), p('petit', 1)], 390);
  assert.equal(r.unite, 5 * 1024 * Mo);
  assert.equal(r.parts[1].cubes, 1);
  assert.ok(repartir([p('a', 1e9)], 390).parts[0].cubes <= 390);
});

test('la plaque tient toujours dans le cadre', () => {
  for (const large of [1, 6, 18, 30]) for (const aspect of [0.8, 1.6, 2.6]) {
    const m = cadrer(large, aspect);
    for (const x of [-large / 2, large / 2]) for (const y of [-6.5, 6.5]) for (const z of [0, 1.2]) {
      const q = [0, 1, 3].map((l) => m[l] * x + m[4 + l] * y + m[8 + l] * z + m[12 + l]);
      assert.ok(Math.abs(q[0] / q[2]) < 0.95 && Math.abs(q[1] / q[2]) < 0.95, `${large} ${aspect}`);
    }
  }
});
