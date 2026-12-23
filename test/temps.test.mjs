import test from 'node:test';
import assert from 'node:assert/strict';
import { etapes, pourRevenir } from '../ui/temps.js';

const j = (n, h = 12) => new Date(2026, 11, n, h).getTime() / 1000;
const t = (id, x = {}) => ({ id, titre: id.toUpperCase(), actif: true, annulable: true, disponible: true, niveau: 'recommande', ...x });
const journal = [
  { date: j(1), genre: 'optimisations', ids: ['a', 'b'] },
  { date: j(5), genre: 'optimisations', ids: ['c'] },
  { date: j(5, 15), genre: 'annulations', ids: ['a'] },
  { date: j(9), genre: 'overclocking', ids: ['+120 / +800'] },
];
const tweaks = [t('a', { actif: false, annulable: false }), t('b'), t('c'), t('d')];

test('revenir au 1er : on annule ce qui est venu après, on remet ce qui a été retiré', () => {
  assert.deepEqual(pourRevenir(journal, tweaks, j(1)), { annuler: ['c'], remettre: ['a'], risquees: [], oc: true });
});

test('avant tout : tout ce que l\'app a noté est annulé, le reste ne bouge pas', () => {
  const r = pourRevenir(journal, tweaks, j(1) - 1);
  assert.deepEqual(r.annuler, ['b', 'c']);
  assert.deepEqual(r.remettre, []);
});

test('aujourd\'hui : rien à faire', () => {
  assert.deepEqual(pourRevenir(journal, tweaks, j(9)), { annuler: [], remettre: [], risquees: [], oc: false });
});

test('une optimisation risquée n\'est jamais remise en lot', () => {
  const r = pourRevenir(journal, [t('a', { actif: false, annulable: false, niveau: 'risque' })], j(1));
  assert.deepEqual([r.remettre, r.risquees], [[], ['a']]);
});

test('activée avant le journal, puis annulée : elle était bien active avant', () => {
  const l = [{ date: j(5), genre: 'annulations', ids: ['x'] }];
  assert.deepEqual(pourRevenir(l, [t('x', { actif: false, annulable: false })], j(5) - 1).remettre, ['x']);
});

test('étapes : du plus récent au plus ancien, avec les FPS qui ont suivi', () => {
  const s = (n, moyenne, jeu = 'Valorant') => ({ debut: j(n), duree_s: 1800, moyenne, jeu });
  const l = etapes(journal, [s(0, 150), s(2, 180), s(3, 190), s(3, 90, 'GTA V'), s(6, 200)], tweaks);
  assert.equal(l.length, 4);
  assert.deepEqual(l.map((e) => e.date && new Date(e.date * 1000).getDate()), [9, 5, 1, null]);
  assert.deepEqual([l[1].plus, l[1].moins, l[0].oc], [['C'], ['A'], '+120 / +800']);
  assert.deepEqual(l.map((e) => e.fps?.moyenne), [undefined, 200, 185, 150]);
  assert.deepEqual(etapes([], [], tweaks), []);
});
