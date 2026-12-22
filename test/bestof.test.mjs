import test from 'node:test';
import assert from 'node:assert/strict';
import { actionsDuClip, choisirMoments, titreMoment } from '../ui/bestof.js';

const clip = (nom, date, ts, plus = {}) => ({ nom, chemin: nom, date, jeu: 'Rainbow Six Siege', marqueurs: ts.map((t) => ({ t, genre: 'kill', headshot: false })), ...plus });

test('Best of : titres et actions', () => {
  assert.equal(titreMoment('3K · Doc · Nighthaven Labs · la_cagouuuuule (2)'), '3K · Doc · Nighthaven Labs');
  const a = actionsDuClip(clip('3K · Doc', 1, [2, 7, 30]));
  assert.deepEqual(a.map((x) => [x.debut, x.fin, x.kills]), [[0, 8.8, 2], [27, 31.8, 1]]);
  assert.deepEqual(actionsDuClip({ nom: 'sans repère', marqueurs: [] }), []);
});

test('Best of : crescendo, durée respectée, montages et vieux clips exclus', () => {
  const clips = [
    clip('2K · A', 100, [10, 12]), clip('ACE · B', 100, [10, 12, 14, 16, 18]), clip('3K · C', 100, [10, 12, 14]), clip('4K · D', 100, [10, 12, 14, 16]),
    clip('ACE · vieux', 1, [10, 11, 12, 13, 14]), clip('4K · D (montage)', 100, [1, 2, 3, 4]), clip('ACE · E', 100, [1, 2, 3, 4, 5], { jeu: 'Best of' }),
  ];
  const m = choisirMoments(clips, { depuis: 50, dureeMax: 60 });
  assert.deepEqual(m.map((x) => x.titre), ['4K · D', '2K · A', '3K · C', 'ACE · B']);
  assert.ok(choisirMoments(clips, { depuis: 50, dureeMax: 20 }).reduce((t, x) => t + x.fin - x.debut, 0) <= 20);
  assert.deepEqual(choisirMoments(clips, { favoris: true }), []);
});
