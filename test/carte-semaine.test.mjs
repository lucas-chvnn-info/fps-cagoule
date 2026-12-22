import test from 'node:test';
import assert from 'node:assert/strict';
import { resumerSemaine } from '../ui/carte-semaine.js';

test('carte de la semaine : chiffres et préférés', () => {
  const s = (jeu, duree_s, moyenne, boost = false) => ({ jeu, duree_s, moyenne, boost });
  const d = resumerSemaine({ sessions: [s('R6', 3600, 200, true), s('R6', 1800, 0), s('GTA', 3600, 100)], jours: Array(7).fill({ secondes: 10 }) });
  assert.deepEqual([d.secondes, d.parties, d.jeu, d.fps], [9000, 3, 'R6', 150]);
  assert.deepEqual([d.jeux, d.record, d.longue, d.boostees], [2, 200, 3600, 1]);
});

test('carte de la semaine : semaine vide', () => {
  const d = resumerSemaine({ sessions: [], jours: Array(7).fill({ secondes: 0 }) });
  assert.deepEqual([d.jeu, d.fps, d.record, d.longue, d.jeux], [null, null, null, 0, 0]);
});
