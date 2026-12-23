import test from 'node:test';
import assert from 'node:assert/strict';
import { remiseAZero, vuJusqua } from '../ui/remise-zero.js';

const copie = (t, differences, lignes = 120) => ({ t, differences, lignes });
const jeu = (copies, plus = {}) => ({ id: 'r6', nom: 'R6', en_cours: false, optimise: false, copies, ...plus });
test('alerte seulement quand beaucoup a changé', () => {
  assert.deepEqual(remiseAZero([jeu([copie(5, 47)])]), { id: 'r6', nom: 'R6', t: 5, differences: 47 });
  assert.equal(remiseAZero([jeu([copie(5, 9)])]), null, 'quelques réglages changés à la main');
  assert.equal(remiseAZero([jeu([copie(5, 6, 10)])]), null, 'tout petit fichier');
  assert.equal(remiseAZero([jeu([])]), null);
});
test('une partie jouée depuis la remise à zéro ne cache pas l\'alerte', () => {
  assert.equal(remiseAZero([jeu([copie(9, 2), copie(8, 3), copie(5, 47), copie(4, 48)])]).t, 5);
});
test('ni pendant le jeu, ni après l\'app, ni deux fois', () => {
  const l = [copie(5, 47), copie(4, 48)];
  assert.equal(remiseAZero([jeu(l, { en_cours: true })]), null);
  assert.equal(remiseAZero([jeu(l, { optimise: true })]), null);
  assert.equal(remiseAZero([jeu(l)], { r6: 5 }), null, 'les copies plus anciennes non plus');
  assert.equal(remiseAZero([jeu([copie(9, 60), ...l])], { r6: 5 }).t, 9, 'une nouvelle remise à zéro, si');
  // Réglages remis : l'état vide (t = 9) est gardé et diffère beaucoup
  assert.equal(vuJusqua(jeu([copie(9, 47), copie(4, 1)])), 9);
  assert.equal(vuJusqua(undefined), 0);
});
