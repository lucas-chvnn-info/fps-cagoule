import test from 'node:test';
import assert from 'node:assert/strict';
import { ecart, effets } from '../ui/effet.js';

test('écart : net seulement quand il dépasse le hasard', () => {
  assert.equal(ecart([200, 210], [220, 230, 240]), null);
  const net = ecart([200, 204, 198, 202], [221, 224, 219, 222]);
  assert.ok(net.net && Math.abs(net.pct - 10.2) < 0.1);
  assert.equal(ecart([180, 230, 200, 215], [195, 240, 210, 205]).net, false);
  assert.equal(ecart([200, 200, 200], [201, 201, 201]).net, false);
  assert.equal(ecart([200, 200, 200], [180, 180, 180]).net, true);
});

const J = 86400, s = (jour, moyenne, plus = {}) => ({ jeu: 'R6', debut: jour * J, duree_s: 1800, moyenne, boost: true, ...plus });

test('effets : pilote reconnu, changements collés regroupés', () => {
  const parties = [1, 2, 3, 4].map((j) => s(j, 200 + (j % 2), { pilote: '580.10' })).concat([6, 7, 8, 9].map((j) => s(j, 220 + (j % 2), { pilote: '591.44' })));
  const l = effets(parties, [{ date: 5 * J, genre: 'optimisations', ids: ['a', 'b'] }]);
  assert.equal(l.length, 1);
  assert.deepEqual(l[0].quoi.map((q) => q.genre), ['optimisations', 'pilote']);
  assert.equal(l[0].avant.length, 4);
  assert.equal(l[0].apres.length, 4);
  assert.ok(l[0].effet.net && l[0].effet.pct > 9);
});

test('effets : chaque changement comparé à ses voisins, le plus récent en premier', () => {
  const parties = [1, 2, 3].map((j) => s(j, 200)).concat([11, 12, 13].map((j) => s(j, 200)), [21].map((j) => s(j, 260)), [22].map((j) => s(j, 90, { duree_s: 60 })));
  const l = effets(parties, [{ date: 10 * J, genre: 'optimisations', ids: ['a'] }, { date: 20 * J, genre: 'annulations', ids: ['a'] }]);
  assert.deepEqual(l.map((x) => [x.quoi[0].genre, x.manque, x.effet?.net ?? null]), [['annulations', 2, null], ['optimisations', 0, false]]);
  assert.deepEqual(effets([], []), []);
  assert.equal(effets([], [{ date: 5, genre: 'overclocking', ids: ['+100 / +500'] }])[0].jeu, null);
});

test('effets : mise à jour de Windows reconnue', () => {
  const l = effets([1, 2, 3].map((j) => s(j, 200, { windows: '26200.1' })).concat([4, 5, 6].map((j) => s(j, 190, { windows: '26200.2' }))), []);
  assert.deepEqual(l.map((x) => [x.quoi[0].genre, x.quoi[0].ids, x.effet.net]), [['windows', ['26200.1', '26200.2'], true]]);
});
