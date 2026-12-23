import test from 'node:test';
import assert from 'node:assert/strict';
import { anciennete, dormeurs } from '../ui/dormeurs.js';

const M = 1_800_000_000, il = (jours) => M - jours * 86400, j = (nom, go, joue) => ({ nom, source: 'Steam', octets: go * 1024 ** 3, joue });

test('ancienneté en mots', () => assert.deepEqual([61, 150, 364, 370, 800].map(anciennete), ['2 mois', '4 mois', '11 mois', 'un an', '2 ans']));
test('seuls les jeux lourds, connus et oubliés dorment', () => {
  const r = dormeurs([{ jeux: [j('Récent', 80, il(20)), j('Oublié', 50, il(130)), j('Inconnu', 90, null)] }, { jeux: [j('Petit', 0.4, il(400)), j('Énorme', 120, il(900))] }], M);
  assert.deepEqual(r.jeux.map((x) => [x.nom, x.depuis]), [['Énorme', '2 ans'], ['Oublié', '4 mois']]);
  assert.equal(r.octets, 170 * 1024 ** 3);
  assert.deepEqual(dormeurs([], M), { octets: 0, jeux: [] });
});
