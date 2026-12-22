import test from 'node:test';
import assert from 'node:assert/strict';
import { conseils } from '../ui/coach.js';

const map = (nom, gagnees, connues) => ({ nom, gagnees, connues, jouees: connues });
const mort = (x, y) => ({ kill: false, moi: [x, y, 0], lui: null, headshot: false, t: 60 });

test('coach : rien sans données ou avec trop peu de parties', () => {
  assert.deepEqual(conseils(null), []);
  assert.deepEqual(conseils({ maps: [map('Bank', 0, 3), map('Villa', 3, 3), map('Lair', 0, 4)], operateurs: [] }, [{ map: 'Bank', attaque: true, lieux: [mort(0, 0), mort(1, 1)] }]), []);
});

test('coach : map à bannir, map à garder, piège, camp faible', () => {
  const l = conseils(
    { maps: [map('Bank', 2, 14), map('Villa', 12, 15), map('Lair', 8, 16)], operateurs: [], attaque: { connues: 40, gagnees: 16 }, defense: { connues: 40, gagnees: 24 } },
    [{ map: 'Lair', attaque: true, lieux: [mort(100, 100), mort(110, 104)] }, { map: 'Lair', attaque: true, lieux: [mort(105, 95), mort(900, 900)] }]
  );
  assert.deepEqual(l.map((c) => c.titre), ['Bannis Bank', 'Garde Villa', "Change d'endroit sur Lair", "Travaille l'attaque"]);
  assert.equal(l[2].detail, '3 morts au même endroit en attaque');
});

test('coach : opérateur rentable seulement s\'il se détache', () => {
  const op = (nom, kills, morts, manches) => ({ nom, kills, morts, manches });
  assert.equal(conseils({ maps: [], operateurs: [op('Ash', 30, 12, 20), op('Doc', 10, 12, 15), op('Mute', 11, 12, 15)] })[0].titre, 'Prends Ash plus souvent');
  assert.deepEqual(conseils({ maps: [], operateurs: [op('Ash', 12, 12, 20), op('Doc', 12, 12, 15), op('Mute', 12, 12, 15)] }), []);
});
