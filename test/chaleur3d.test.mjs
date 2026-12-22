import test from 'node:test';
import assert from 'node:assert/strict';
import { regrouper, pointsDe, resumer } from '../ui/chaleur3d.js';

const p = (kill, x, y, z = 0, plus = {}) => ({ kill, moi: [x, y, z], ...plus });

test('chaleur : groupes par endroit, étage et genre', () => {
  const g = regrouper([p(false, 0, 0), p(false, 10, 5), p(false, 12, 0), p(false, 5, 5, 40), p(true, 5, 5), p(false, 300, 0)]);
  assert.deepEqual(g.map((x) => [x.kill, x.points.length]).sort((a, b) => b[1] - a[1])[0], [false, 3]);
  assert.equal(g.length, 4);
  assert.equal(g.reduce((s, x) => s + x.points.length, 0), 6);
  assert.deepEqual(regrouper([]), []);
});

test('chaleur : filtres et résumé', () => {
  const manches = [
    { map: 'Bank', attaque: true, operateur: 'Ash', lieux: [p(true, 0, 0), p(false, 1, 1, 0, { headshot: true })] },
    { map: 'Bank', attaque: false, operateur: 'Mute', lieux: [p(false, 2, 2)] },
    { map: 'Villa', attaque: false, operateur: 'Mute', lieux: [p(false, 2, 2)] },
  ];
  assert.equal(pointsDe(manches, { map: 'Bank' }).length, 3);
  assert.equal(pointsDe(manches, { map: 'Bank', camp: 'defense' }).length, 1);
  const morts = pointsDe(manches, { map: 'Bank', genre: 'mort' });
  const r = resumer(regrouper(morts)[0]);
  assert.equal(r.titre, '2 morts ici');
  assert.deepEqual(r.details, ['1 en attaque, 1 en défense', '1 dans la tête']);
  assert.deepEqual(resumer({ kill: true, points: pointsDe(manches, { map: 'Bank', genre: 'kill' }) }).details, ['En attaque', 'Avec Ash']);
});

test('chaleur : rapide même avec beaucoup de points', () => {
  const l = Array.from({ length: 1500 }, (_, i) => p(i % 2 === 0, (i * 37) % 900, (i * 91) % 700, (i % 3) * 30)), t = performance.now();
  assert.equal(regrouper(l).reduce((s, x) => s + x.points.length, 0), 1500);
  assert.ok(performance.now() - t < 1500);
});
