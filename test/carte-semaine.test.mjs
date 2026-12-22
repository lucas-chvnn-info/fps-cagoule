import test from 'node:test';
import assert from 'node:assert/strict';
import { resumerSemaine } from '../ui/carte-semaine.js';

test('carte de la semaine : chiffres et préférés', () => {
  const s = (jeu, duree_s, moyenne) => ({ jeu, duree_s, moyenne });
  const p = (map, nous, eux, kills, morts, operateurs, partiel = false) => ({ map, resultat: { nous, eux, kills, morts, operateurs, partiel } });
  const d = resumerSemaine({
    sessions: [s('R6', 3600, 200), s('R6', 1800, 0), s('GTA', 3600, 100)], jours: Array(7).fill({ secondes: 10 }),
    parties: [p('Bank', 4, 1, 8, 4, ['Ash', 'Doc', 'Ash']), p('Lair', 2, 4, 2, 6, ['Doc', 'Ash']), p('Bank', 4, 3, 0, 0, [], true), { map: 'Villa' }], genres: ['2K', '4K', '4K', null],
  });
  assert.deepEqual([d.secondes, d.parties, d.jeu, d.fps, d.clips], [9000, 3, 'R6', 150, 4]);
  assert.deepEqual(d.r6, { gagnees: 2, perdues: 1, kd: 1, kills: 10, operateur: 'Ash', map: 'Bank' });
  assert.deepEqual(d.meilleur, ['4K', 2]);
});

test('carte de la semaine : semaine vide', () => {
  const d = resumerSemaine({ sessions: [], jours: Array(7).fill({ secondes: 0 }) });
  assert.deepEqual([d.jeu, d.fps, d.r6, d.meilleur], [null, null, null, null]);
});
