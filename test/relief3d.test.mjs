import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_CRETES, POINTS, choisirParties, resumer, viser } from '../ui/relief3d.js';

const partie = (jeu, n = 50) => ({ jeu, moyenne: 200, courbe: Array(n).fill(200) });

test('parties du même jeu, assez longues, pas trop nombreuses', () => {
  const l = [partie('A'), partie('B'), partie('A', 3), partie('A'), partie('A')];
  assert.equal(choisirParties(l, 'A').length, 3);
  assert.deepEqual(choisirParties(l, 'B'), []);
  assert.equal(choisirParties(Array(40).fill(partie('A')), 'A').length, MAX_CRETES);
});

test('courbe résumée : bonne longueur, gros creux gardé, petites variations lissées', () => {
  const c = Array(300).fill(200);
  c[150] = 40;
  const r = resumer(c);
  assert.equal(r.length, POINTS);
  assert.equal(Math.min(...r), 40);
  assert.equal(resumer(Array(12).fill(90)).length, POINTS);
  assert.ok(resumer([190, 210, 190, 210], 2).every((v) => v === 200));
});

test('pointeur : la crête de devant d\'abord, rien à côté', () => {
  const plate = (haut, bas) => [[0, haut, bas], [100, haut, bas]];
  const l = [plate(60, 100), plate(30, 80)];
  assert.equal(viser(l, 50, 70), 0);
  assert.equal(viser(l, 50, 40), 1);
  assert.equal(viser(l, 50, 10), -1);
  assert.equal(viser(l, 150, 70), -1);
});
