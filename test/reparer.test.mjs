import test from 'node:test';
import assert from 'node:assert/strict';
import { avancement, dire } from '../ui/reparer.js';

test('avancement : les étapes se suivent sans reculer', () => {
  const l = [{}, { etape: 'reserve', pct: 0 }, { etape: 'reserve', pct: 100 }, { etape: 'reparation', pct: 50 }, { etape: 'fichiers', pct: 0 }, { etape: 'fichiers', pct: 99 }, { etape: 'fini', pct: 100 }].map(avancement);
  assert.deepEqual(l, [0, 0, 45, 53, 60, 100, 100]);
  assert.equal(avancement({ etape: 'fichiers', pct: 400 }), 100);
});

test('verdicts : dits simplement, avec quoi faire', () => {
  const f = (verdict, plus) => dire({ etape: 'fini', verdict, ...plus });
  assert.equal(dire({}).classe, '');
  assert.equal(dire({ etape: 'reserve' }).classe, 'marche');
  assert.equal(f('sain').classe, 'bon');
  assert.match(f('repare', { repares: ['a.dll', 'b.dll', 'c.dll', 'd.dll'] }).texte, /a\.dll, b\.dll, c\.dll et 1 autre\. Redémarre/);
  assert.match(f('repare').texte, /^Redémarre/);
  assert.match(f('reste', { restants: ['x.ini'] }).texte, /^x\.ini\. Redémarre/);
  assert.match(f('rate').texte, /redémarre/);
});
