import test from 'node:test';
import assert from 'node:assert/strict';
import { TROPHEES, calculer, comparer, resumerR6, serieJours } from '../ui/trophees.js';

const j = (n, h = 20) => new Date(2026, 9, 20 + n, h).getTime() / 1000; // passe le changement d'heure d'octobre
const s = (n, plus = {}) => ({ jeu: 'A', debut: j(n), duree_s: 3600, moyenne: 210, low1: 160, ...plus });

test('trophées : jours à la suite, même au changement d\'heure', () => {
  assert.equal(serieJours([]), 0);
  assert.equal(serieJours([s(0), s(1), s(1), s(4), s(5), s(6), s(7)]), 4);
});
test('trophées : rien au départ, Rainbow Six fermé sans suivi', () => {
  const l = calculer({});
  assert.equal(l.length, TROPHEES.length);
  assert.ok(l.every((t) => t.niveau === 0 && Number.isFinite(t.progres)));
  assert.ok(l.filter((t) => t.r6).every((t) => t.ferme));
});
test('trophées : niveaux et progression', () => {
  const t = Object.fromEntries(calculer({ sessions: Array.from({ length: 12 }, (_, i) => s(i)), clips: [{ nom: 'ACE · Ash' }, { nom: '3K · Ace · Border', favori: true }, { nom: 'Clip' }], optimisations: 59, score: 100 }).map((x) => [x.id, x]));
  assert.deepEqual([t.heures.niveau, t.heures.valeur, t.heures.prochain], [1, 12, 50]);
  assert.equal(t.fluide.niveau, 2);
  assert.equal(t.ace.valeur, 1);
  assert.equal(t.multi.valeur, 2);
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
test('trophées : pas d\'annonce pour un trophée ajouté ou des clips enfin lus', () => {
  const clips = [{ nom: 'ACE · Ash', favori: true }], vus = comparer(calculer({ optimisations: 30 }), null).vus;
  assert.ok(!('ace' in vus) && vus.optimise > 0);
  const r = comparer(calculer({ optimisations: 30, clips }), vus);
  assert.deepEqual(r.nouveaux, []);
  assert.equal(r.vus.ace, 1);
  delete r.vus.optimise;
  assert.deepEqual(comparer(calculer({ optimisations: 30, clips }), r.vus).nouveaux, []);
});
test('trophées : bilans Rainbow Six additionnés', () => {
  assert.equal(resumerR6([null]), null);
  const b = { parties: 9, maps: [{ nom: 'Villa', gagnees: 3, connues: 4, kills: 20 }], operateurs: [{ nom: 'Ash' }, { nom: 'Jäger' }] };
  assert.deepEqual(resumerR6([b, { ...b, operateurs: [{ nom: 'Ash' }] }]), { gagnees: 6, kills: 40, maps: 1, operateurs: 2, clutchs: 0, premiers: 0 });
  const faits = (f) => ({ faits: { clutch: null, premier: null, gagnee: true, ...f } });
  const r = resumerR6([b], [faits({ clutch: 2 }), faits({ clutch: 3, gagnee: false }), faits({ premier: true }), { faits: null }]);
  assert.deepEqual([r.clutchs, r.premiers], [1, 1]);
});
