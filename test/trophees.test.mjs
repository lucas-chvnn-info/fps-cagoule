import test from 'node:test';
import assert from 'node:assert/strict';
import { TROPHEES, calculer, comparer, serieJours } from '../ui/trophees.js';

const j = (n, h = 20) => new Date(2026, 9, 20 + n, h).getTime() / 1000; // passe le changement d'heure d'octobre
const s = (n, plus = {}) => ({ jeu: 'A', debut: j(n), duree_s: 3600, moyenne: 210, low1: 160, ...plus });

test('trophées : jours à la suite, même au changement d\'heure', () => {
  assert.equal(serieJours([]), 0);
  assert.equal(serieJours([s(0), s(1), s(1), s(4), s(5), s(6), s(7)]), 4);
});
test('trophées : rien au départ', () => {
  const l = calculer({});
  assert.equal(l.length, TROPHEES.length);
  assert.ok(l.every((t) => t.niveau === 0 && Number.isFinite(t.progres)));
});
test('trophées : niveaux et progression', () => {
  const t = Object.fromEntries(calculer({ sessions: Array.from({ length: 12 }, (_, i) => s(i)), optimisations: 59, score: 100 }).map((x) => [x.id, x]));
  assert.deepEqual([t.heures.niveau, t.heures.valeur, t.heures.prochain], [1, 12, 50]);
  assert.equal(t.fluide.niveau, 2);
  assert.deepEqual([t.score.niveau, t.score.prochain, t.score.progres], [4, null, 1]);
});
test('trophées : nouveaux niveaux annoncés une fois, jamais perdus', () => {
  const etat = calculer({ optimisations: 30 }), premier = comparer(etat, null);
  assert.equal(premier.nouveaux.length, 0);
  const suite = comparer(calculer({ optimisations: 41 }), premier.vus);
  assert.deepEqual(suite.nouveaux.map((t) => t.id), ['optimise']);
  const baisse = calculer({ optimisations: 3 }), r = comparer(baisse, suite.vus);
  assert.equal(r.nouveaux.length, 0);
  assert.equal(baisse.find((t) => t.id === 'optimise').niveau, 3);
});
test('trophées : pas d\'annonce pour un trophée ajouté ou un score enfin calculé', () => {
  const vus = comparer(calculer({ optimisations: 30 }), null).vus;
  assert.ok(!('score' in vus) && vus.optimise > 0);
  const r = comparer(calculer({ optimisations: 30, score: 92 }), vus);
  assert.deepEqual(r.nouveaux, []);
  assert.equal(r.vus.score, 3);
  assert.deepEqual(comparer(calculer({ optimisations: 30, score: 100 }), r.vus).nouveaux.map((t) => t.id), ['score']);
  delete r.vus.optimise;
  assert.deepEqual(comparer(calculer({ optimisations: 30, score: 92 }), r.vus).nouveaux, []);
});
