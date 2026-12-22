import test from 'node:test';
import assert from 'node:assert/strict';
import { baisse } from '../ui/baisse.js';

const J = 86400, T = 1000 * J;
/** Une partie par jour, la dernière hier */
const parties = (fps, plus = () => ({})) => fps.map((moyenne, i) => ({ jeu: 'R6', boost: true, duree_s: 1800, debut: T - (fps.length - i) * J, moyenne, ...plus(i) }));
const voir = (l, journal) => baisse(l, journal, T);
const chute = [240, 238, 243, 239, 241, 200, 203, 199];

test('baisse nette trouvée, avec la bonne date', () => {
  const b = voir(parties(chute));
  assert.equal(b.jeu, 'R6');
  assert.deepEqual([b.avant, b.apres, b.depuis], [240, 201, T - 3 * J]);
  assert.equal(b.cause, null);
});

test('pas de fausse alerte : stable, irrégulier, remonté, trop peu ou trop ancien', () => {
  assert.equal(voir(parties([240, 236, 243, 239, 241, 238, 235, 240])), null);
  assert.equal(voir(parties([240, 180, 260, 200, 230, 170, 250, 190])), null);
  assert.equal(voir(parties([...chute, 240])), null);
  assert.equal(voir(parties([240, 241, 200, 201])), null);
  assert.equal(baisse(parties(chute), [], T + 30 * J), null);
  assert.equal(voir([]), null);
});

test('jeux et boost jamais mélangés', () => {
  const l = [...parties([240, 241, 239, 240]), ...parties([150, 151, 149, 150], () => ({ jeu: 'Fortnite' })), ...parties([200, 201, 199], () => ({ boost: false }))];
  assert.equal(voir(l), null);
});

test('la cause la plus parlante', () => {
  const des = (a, b) => (i) => (i < 5 ? a : b);
  assert.deepEqual(voir(parties(chute, des({ pilote: '581.80' }, { pilote: '591.44' }))).cause, { genre: 'pilote', avant: '581.80', apres: '591.44' });
  assert.equal(voir(parties(chute, des({ temp_gpu: 70, limite: { genre: 'gpu' } }, { temp_gpu: 86, limite: { genre: 'chaleur' } }))).cause.genre, 'chaleur');
  assert.deepEqual(voir(parties(chute, des({ limite: { genre: 'gpu' } }, { limite: { genre: 'plafond', plafond: 200 } }))).cause, { genre: 'plafond', fps: 200 });
  const c = voir(parties(chute, des({ fond: [] }, { fond: [{ nom: 'chrome.exe', cpu: 7 }, { nom: 'system', cpu: 9, fixe: true }] }))).cause;
  assert.deepEqual([c.genre, c.nom], ['fond', 'chrome.exe']);
  // Parties d'avant jamais mesurées : on n'accuse personne
  assert.equal(voir(parties(chute, des({}, { fond: [{ nom: 'chrome.exe', cpu: 7 }] }))).cause, null);
  assert.equal(voir(parties(chute), [{ date: T - 3.5 * J, genre: 'annulations', ids: ['x'] }]).cause.genre, 'annulations');
});
