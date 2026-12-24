import test from 'node:test';
import assert from 'node:assert/strict';
import { courants, grains, part, PALETTE } from '../ui/air3d.js';

const dehors = ([x, , z]) => x < -23 || z > 47.5;
test('l\'air entre par la façade et sort du boîtier, quels que soient les ventilateurs', () => {
  for (const avant of [0, 1, 2, 3]) for (const dessus of [0, 2]) for (const arriere of [0, 1]) for (const froid of ['air', 'aio']) {
    const l = courants({ avant, dessus, arriere, froid });
    assert.equal(l.length, 90);
    for (const [a, , c, d] of l) {
      assert.ok(a[0] > 23 && a[2] > 3 && a[2] < 47 && Math.abs(a[1]) < 10.4, 'entrée');
      assert.ok(Math.abs(c[0]) < 22 && Math.abs(c[1]) < 10.4 && c[2] > 11 && c[2] < 45, 'pièce');
      assert.ok(dehors(d), `sortie ${d}`);
    }
    assert.ok(l.some((x) => x[6] === 0));
  }
  assert.ok(courants({}, { gpu: false }).every((x) => x[6] === 0));
  assert.deepEqual(courants({}), courants({}));
});
test('grains et échelle', () => {
  assert.equal(grains(courants({})).length, 90 * 9 * 16);
  assert.deepEqual([part(null), part(10), part(25), part(90), part(110)], [null, 0, 0, 1, 1]);
  assert.equal(PALETTE.length, 6);
});
