import test from 'node:test';
import assert from 'node:assert/strict';
import { ANNEAUX, camera, placer, ranger } from '../ui/reacteur3d.js';

const l = (n) => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, etat: i % 2 ? 'actif' : '' }));
test('toutes les cellules sont rangées, dans l\'ordre, sans se toucher', () => {
  for (const n of [1, 2, 7, 40, 63, 90]) {
    const r = ranger(l(n));
    assert.deepEqual(r.map((c) => c.id), l(n).map((c) => c.id));
    for (const k of [0, 1, 2]) {
      const s = r.filter((c) => c.anneau === k);
      if (s.length > 1) assert.ok(s[1].angle * ANNEAUX[k].R > 2 * s[0].demi * 1.1, `${n} cellules, anneau ${k}`);
    }
  }
});
test('chaque cellule reste à la distance de son anneau, hors du cœur, et dans le cadre', () => {
  for (const aspect of [0.9, 1.3, 1.7]) {
    const vp = camera(aspect);
    for (const k of [0, 1, 2]) for (let a = 0; a < 6.3; a += 0.2) {
      const q = placer(k, a);
      assert.ok(Math.abs(Math.hypot(...q) - ANNEAUX[k].R) < 1e-9);
      const [x, y, w] = [0, 1, 3].map((i) => vp[i] * q[0] + vp[4 + i] * q[1] + vp[8 + i] * q[2] + vp[12 + i]);
      assert.ok(Math.abs(x / w) < 0.98 && Math.abs(y / w) < 0.9, `aspect ${aspect}, anneau ${k}, ${(x / w).toFixed(2)} ${(y / w).toFixed(2)}`);
    }
  }
});
