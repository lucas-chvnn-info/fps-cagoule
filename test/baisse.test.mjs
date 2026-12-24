import test from 'node:test';
import assert from 'node:assert/strict';
import { baisse, installes, pilotePrecedent } from '../ui/baisse.js';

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

test('tout ce qui a changé juste avant, la cause en premier', () => {
  const l = parties(chute, (i) => (i < 5 ? { pilote: '581.80', windows: '26200.1', maj_jeu: 10 } : { pilote: '591.44', windows: '26200.2', maj_jeu: 20 }));
  const b = voir(l, [{ date: T - 3.5 * J, genre: 'annulations', ids: ['x'] }, { date: T - 3.4 * J, genre: 'annulations', ids: ['y'] }, { date: T - 6 * J, genre: 'overclocking', ids: ['0'] }]);
  assert.deepEqual(b.changes.map((c) => c.genre), ['pilote', 'jeu', 'windows', 'annulations']);
  assert.deepEqual(b.changes[3].ids, ['y']);
  assert.equal(b.cause.genre, 'pilote');
  assert.equal(b.bonne, T - 4 * J);
  assert.equal(voir(parties(chute, (i) => ({ maj_jeu: i < 5 ? 10 : 20 }))).cause.genre, 'jeu');
  // Anciennes parties sans ces relevés : rien d'inventé
  assert.deepEqual(voir(parties(chute, (i) => (i < 5 ? {} : { windows: '26200.2', maj_jeu: 20 }))).changes, []);
});

test('programmes installés entre deux jours, sans les composants de Windows', () => {
  const s = (j, h) => new Date(2026, 11, j, h).getTime() / 1000, p = (nom, date) => ({ nom, date });
  const l = [p('Discord', '20261212'), p('OBS', '20261210'), p('Vieux', '20261209'), p('Neuf', '20261213'), p('Microsoft Edge', '20261211'), p('Sans date', ''), p('Bizarre', '12/12/2026')];
  assert.deepEqual(installes(l, s(10, 22), s(12, 1)), ['Discord', 'OBS']);
  assert.deepEqual(installes([], 0, 1), []);
});

test('ancien pilote à remettre', () => {
  const p = pilotePrecedent({ genre: 'pilote', avant: '591.44', apres: '595.10' });
  assert.equal(p.version, '591.44');
  assert.equal(p.url, 'https://us.download.nvidia.com/Windows/591.44/591.44-desktop-win10-win11-64bit-international-dch-whql.exe');
  assert.match(pilotePrecedent({ genre: 'pilote', avant: '591.44' }, true).url, /-notebook-/);
  assert.equal(pilotePrecedent({ genre: 'pilote', avant: '32.0.21001.9024' }), null, 'AMD : pas d\'adresse connue');
  assert.equal(pilotePrecedent({ genre: 'windows', avant: '591.44' }), null);
  assert.equal(pilotePrecedent(null), null);
});
