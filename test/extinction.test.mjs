import test from 'node:test';
import assert from 'node:assert/strict';
import { courbe, duree, resumer, taille } from '../ui/extinction.js';

const v = (o) => ({ quand: 'telechargement', phase: 'cours', reste_s: null, recu: 0, debits: [], ...o });
test('tailles et durées', () => {
  assert.deepEqual([taille(0), taille(45e6), taille(3.24e9), taille(152e9), taille(800e3)], ['0 Ko', '45 Mo', '3.2 Go', '152 Go', '800 Ko'].map((x) => x.replace('.', (1.5).toLocaleString('fr-CH')[1])));
  assert.deepEqual([duree(95), duree(5), duree(5400), duree(3600)], ['1:35', '0:05', '1 h 30', '1 h 00']);
});
test('ce que dit l\'anneau', () => {
  assert.deepEqual(resumer(v({ recu: 12e9, debits: [1, 45e6] })), { valeur: '45 Mo/s', detail: '12 Go reçus', part: null });
  assert.equal(resumer(v({ phase: 'attente' })).detail, 'Lance ton téléchargement');
  assert.deepEqual(resumer(v({ phase: 'compte', reste_s: 30 })), { valeur: '30', detail: 'Le PC s\'éteint', part: 0.5 });
  assert.equal(resumer(v({ quand: 'minutes', reste_s: 900 }), 1800).part, 0.5);
  assert.equal(resumer(v({ quand: 'partie', phase: 'attente' })).detail, 'Lance ton jeu');
});
test('courbe', () => {
  assert.equal(courbe([5]), '');
  assert.equal(courbe([0, 100]), 'M0.0 29.0L100.0 2.0');
});
