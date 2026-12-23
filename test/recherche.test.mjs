import test from 'node:test';
import assert from 'node:assert/strict';
import { classer, presque } from '../ui/recherche.js';

const E = [
  { titre: 'Jouer à Valorant', sous: 'Jeu', mots: 'lancer', poids: 4 },
  { titre: 'Valorant', sous: 'Mes jeux', mots: '', poids: 1 },
  { titre: 'Tester mon écran', sous: 'Action', mots: 'hz frequence pixels morts trainees', poids: 4 },
  { titre: 'Écrans', sous: 'Mon PC', mots: 'resolution hz couleurs', poids: 3 },
  { titre: 'Nettoyage', sous: 'Optimiser', mots: 'fichiers temporaires disque', poids: 3 },
  { titre: 'Désactiver la télémétrie', sous: 'Optimisations', mots: 'windows', poids: 1 },
];
const titres = (t) => classer(E, t).map((e) => e.titre);

test('une lettre de travers, pas plus', () => {
  for (const [a, b] of [['valoran', 'valorant'], ['vlaorant', 'valorant'], ['netoyage', 'nettoyage'], ['nettoyyage', 'nettoyage'], ['nettiy', 'nettoyage'], ['ecrna', 'ecran']]) assert.ok(presque(a, b), `${a} → ${b}`);
  for (const [a, b] of [['dns', 'dnt'], ['souris', 'sortie'], ['casque', 'clavier'], ['jeux', 'pilotes']]) assert.ok(!presque(a, b), `${a} → ${b}`);
});

test('accents, début de mot et fautes', () => {
  assert.equal(titres('ecran')[0], 'Écrans');
  assert.ok(titres('ecran').includes('Tester mon écran'));
  assert.equal(titres('telemetrie')[0], 'Désactiver la télémétrie');
  assert.equal(titres('netoyage')[0], 'Nettoyage');
  assert.equal(titres('vlaorant')[0], 'Jouer à Valorant');
});

test('tous les mots comptent, rien pour rien', () => {
  assert.deepEqual(titres('jouer valo'), ['Jouer à Valorant']);
  assert.deepEqual(titres('zzzz'), []);
  assert.deepEqual(titres('  '), []);
  assert.equal(titres('pixels')[0], 'Tester mon écran');
});
