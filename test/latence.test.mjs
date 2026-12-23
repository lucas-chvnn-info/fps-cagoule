import test from 'node:test';
import assert from 'node:assert/strict';
import { jugerLatence } from '../ui/latence.js';
import { depanner } from '../ui/depanner.js';

const partie = (latence, x = {}) => ({ jeu: 'R6', duree_s: 900, courbe: [200, 200], moyenne: 200, latence, ...x });
test('latence : rien sans relevé, le clic passe devant', () => {
  assert.equal(jugerLatence(partie(undefined)), null);
  assert.equal(jugerLatence(null), null);
  assert.deepEqual([jugerLatence(partie({ image: 11.6 })).ms, jugerLatence(partie({ image: 11.6 })).clic], [12, false]);
  assert.deepEqual([jugerLatence(partie({ image: 11, clic: 18.4 })).ms, jugerLatence(partie({ image: 11, clic: 18.4 })).clic], [18, true]);
});
test('latence : le bon conseil', () => {
  assert.equal(jugerLatence(partie({ image: 11, chemin: 'direct' })).titre, 'Très réactif');
  assert.match(jugerLatence(partie({ image: 15, chemin: 'bureau' })).texte, /Plein écran/);
  assert.equal(jugerLatence(partie({ image: 15, chemin: 'bureau' })).classe, 'alerte');
  assert.match(jugerLatence(partie({ image: 25 }, { limite: { genre: 'gpu' } })).texte, /Reflex/);
  assert.match(jugerLatence(partie({ image: 60 }, { moyenne: 40 })).texte, /synchronisation/);
});
test('« ma visée est bizarre » cherche le bureau de Windows', () => {
  const t = (latence) => depanner('souris', { sessions: [partie(latence)] }).causes.map((c) => c.titre).join('|');
  assert.match(t({ image: 30, chemin: 'bureau' }), /R6 passe par le bureau/);
  assert.doesNotMatch(t({ image: 10, chemin: 'direct' }), /bureau/);
});
