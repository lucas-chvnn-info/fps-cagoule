import test from 'node:test';
import assert from 'node:assert/strict';
import { choix, parDefaut, simuler, CARTES, PROCESSEURS } from '../ui/simuler.js';
import { cartesCitees, processeursCites } from '../ui/tourne.js';

const partie = (jeu, genre, gpu, moyenne = 100) => ({ jeu, debut: 1, duree_s: 1800, moyenne, pas_s: 5, limite: { genre, gpu, cpu: 60, vram: 50 }, courbe: Array.from({ length: 100 }, (_, i) => moyenne * (0.8 + i / 250)) });
const fois = (n, ...a) => Array.from({ length: n }, () => partie(...a));

test('toutes les pièces proposées ont une note', () => {
  for (const c of CARTES) assert.ok(cartesCitees(c)[0]?.note, c);
  for (const [p] of PROCESSEURS) assert.ok(processeursCites(p)[0]?.note, p);
});
test('seulement mieux que la mienne, avec la carte mère à changer', () => {
  const a = { gpus: [{ nom: 'NVIDIA GeForce RTX 5070' }], cpu: { nom: 'AMD Ryzen 5 5600X 6-Core Processor', socket: 'AM4' } }, g = choix('gpu', a), c = choix('cpu', a);
  assert.ok(g.every((x) => x.rapport >= 1.12) && !g.some((x) => x.nom === 'RTX 4060'));
  assert.equal(g.at(-1).nom, 'RTX 5090');
  assert.equal(c.find((x) => x.nom === 'Ryzen 7 5800X3D').carteMere, false);
  assert.equal(c.find((x) => x.nom === 'Ryzen 7 9800X3D').carteMere, true);
  assert.equal(parDefaut('cpu', c).nom, 'Ryzen 7 5800X3D', 'se monte sur la même carte mère');
  assert.ok(parDefaut('gpu', g).rapport >= 1.35);
  assert.equal(choix('gpu', { gpus: [{ nom: 'Carte de demain' }] }), null);
});
test('une carte plus forte ne sert que si la carte limite', () => {
  const [g, c, p] = simuler([...fois(4, 'Solo', 'gpu', 98), ...fois(3, 'R6', 'cpu', 60, 240), ...fois(2, 'Bridé', 'plafond', 50, 144)], 'gpu', 1.5);
  assert.deepEqual([g.jeu, g.avant, g.raison], ['Solo', 100, null]);
  assert.ok(g.bas > 100 && g.bas <= g.haut && g.haut <= 153, JSON.stringify(g));
  assert.deepEqual([c.raison, c.bas, c.haut], ['cpu', 240, 240]);
  assert.equal(p.raison, 'plafond');
});
test('un processeur plus fort bute sur la carte graphique', () => {
  const [r6] = simuler(fois(3, 'R6', 'cpu', 80, 200), 'cpu', 1.6);
  assert.equal(r6.haut, 250, 'la carte était à 80 % : 200 / 0,8');
  assert.equal(simuler(fois(3, 'Solo', 'gpu', 98), 'cpu', 1.6)[0].raison, 'gpu');
  assert.deepEqual(simuler([], 'gpu', 2), []);
});
