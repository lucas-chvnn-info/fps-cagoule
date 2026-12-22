import test from 'node:test';
import assert from 'node:assert/strict';
import { rampe, cadrage } from '../ui/ecran3d.js';

test('rampe : neutre = droite, bornée et croissante', () => {
  rampe({}).forEach((v, i) => assert.ok(Math.abs(v - i / 16) < 1e-9));
  const r = rampe({ luminosite: 0.1, contraste: 1.1, gamma: 1.2 });
  assert.ok(r[4] > 0.25 && r.every((v, i) => v >= 0 && v <= 1 && (!i || v >= r[i - 1])));
  assert.deepEqual(rampe({ luminosite: 5, contraste: 9, gamma: 0 }), rampe({ luminosite: 0.3, contraste: 1.3, gamma: 0.7 }));
});

test('cadrage : 16:9 intact, 4:3 coupé sur les côtés puis étiré ou bordé', () => {
  const natif = 16 / 9;
  assert.deepEqual(cadrage({ largeur: 1920, hauteur: 1080, natif, etire: true }), { viewBox: '0 0 320 180', ratio: 'none', deforme: false, large: 1 });
  const e = cadrage({ largeur: 1440, hauteur: 1080, natif, etire: true });
  assert.equal(e.viewBox, '40 0 240 180');
  assert.equal(Math.round((e.large - 1) * 100), 33);
  const b = cadrage({ largeur: 1440, hauteur: 1080, natif, etire: false });
  assert.deepEqual([b.ratio, b.large, b.deforme], ['xMidYMid meet', 1, true]);
});
