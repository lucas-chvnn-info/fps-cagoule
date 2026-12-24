import test from 'node:test';
import assert from 'node:assert/strict';
import { reunir, vivacite } from '../ui/ssd3d.js';

const nvme = { nom: 'A', bus: 'NVMe', type: 'SSD', numero: '0' }, dur = { nom: 'B', bus: 'SATA', type: 'HDD', numero: '1' }, sata = { nom: 'C', bus: 'SATA', type: 'SSD', numero: '2' };
const volumes = [{ lettre: 'C:', libre: 25, taille: 100 }, { lettre: 'D:', libre: 100, taille: 200 }, { lettre: 'E:', libre: 0, taille: 200 }];

test('chaque disque retrouve ses lecteurs, ses débits et sa température', () => {
  const debits = [{ numero: 0, lettres: ['C:'], lecture: 5, ecriture: 6 }, { numero: 1, lettres: ['D:', 'E:'], lecture: 0, ecriture: 0 }];
  const l = reunir([nvme, dur, sata], volumes, debits, [{ numero: 0, temp: 44 }]);
  assert.deepEqual(l.map((d) => d.forme), ['m2', 'plateaux', 'boite']);
  assert.deepEqual([l[0].pris, l[0].libre, l[0].temp, l[0].lecture, l[0].ecriture], [0.75, 25, 44, 5, 6]);
  assert.deepEqual([l[1].pris, l[1].lettres], [0.75, ['D:', 'E:']]);
  // Sans lecteur connu, on ne devine pas
  assert.deepEqual([l[2].pris, l[2].libre, l[2].temp], [0, null, null]);
});

test('un seul disque : tous les lecteurs sont les siens, même avant la première mesure', () => {
  assert.equal(reunir([nvme], volumes.slice(0, 1))[0].libre, 25);
  assert.equal(reunir([nvme, dur], volumes)[0].libre, null);
  assert.equal(reunir(Array(6).fill(nvme), []).length, 4);
});

test('la vitesse des données suit le débit', () => {
  assert.equal(vivacite(0), 0);
  assert.ok(vivacite(1e6) < vivacite(1e8) && vivacite(1e8) < vivacite(3e9) && vivacite(1e11) === 1);
});
