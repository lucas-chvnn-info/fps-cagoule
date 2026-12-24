import test from 'node:test';
import assert from 'node:assert/strict';
import { comparerPilotes, dejaMoinsBon } from '../ui/pilotes-fps.js';

let t = 0;
const serie = (pilote, fps, x = {}) => fps.map((moyenne) => ({ jeu: 'R6', boost: true, duree_s: 1800, debut: ++t, pilote, moyenne, ...x }));
const A = [200, 203, 198, 201], B = [222, 219, 224, 221];

test('rien à comparer : une seule version, ou trop peu de parties', () => {
  assert.equal(comparerPilotes([]), null);
  assert.equal(comparerPilotes(serie('581.80', A)), null);
  assert.equal(comparerPilotes([...serie('581.80', A), ...serie('591.44', [220, 221])]), null);
  assert.equal(comparerPilotes([...serie('581.80', A), ...serie('591.44', B, { boost: false })]), null, 'avec et sans boost ne se comparent pas');
});
test('le nouveau pilote est meilleur, pire, ou pareil', () => {
  const r = comparerPilotes([...serie('581.80', A), ...serie('591.44', B)]);
  assert.equal(r.verdict, 'mieux');
  assert.deepEqual(r.versions.map((v) => [v.version, v.actuel, v.meilleur]), [['591.44', true, true], ['581.80', false, false]]);
  const p = comparerPilotes([...serie('581.80', B), ...serie('591.44', A)]);
  assert.deepEqual([p.verdict, p.revenir], ['moins', '581.80']);
  assert.match(p.texte, /10 % de FPS en plus/);
  const e = comparerPilotes([...serie('581.80', A), ...serie('591.44', [201, 199, 204, 198])]);
  assert.deepEqual([e.verdict, e.versions.some((v) => v.meilleur)], ['pareil', false]);
});
test('le jeu choisi a été joué avec le pilote actuel', () => {
  const l = [...serie('A', A, { jeu: 'Vieux' }), ...serie('B', B, { jeu: 'Vieux' }), ...serie('C', B, { jeu: 'Neuf' })];
  assert.equal(comparerPilotes(l), null);
});
test('un pilote déjà essayé et moins bon n\'est plus conseillé', () => {
  const l = [...serie('591.44', B), ...serie('595.10', A)];
  assert.deepEqual(dejaMoinsBon(l, '591.44', '595.10'), { jeu: 'R6', pct: 9 });
  assert.equal(dejaMoinsBon(l, '595.10', '591.44'), null);
  assert.equal(dejaMoinsBon(l, '591.44', '600.00'), null, 'jamais essayé');
  assert.equal(dejaMoinsBon([...serie('591.44', B), ...serie('595.10', [221, 220, 223])], '591.44', '595.10'), null, 'pas de vraie différence');
});
