import test from 'node:test';
import assert from 'node:assert/strict';
import { sautes, apresRemise } from '../ui/sautes.js';

const t = (id, plus = {}) => ({ id, annulable: true, disponible: true, actif: false, attente: null, niveau: 'recommande', ...plus });

test('seulement ce que l\'app avait appliqué et qui n\'est plus actif', () => {
  const l = [t('saute'), t('actif', { actif: true }), t('jamais', { annulable: false }), t('absent', { disponible: false }), t('redemarrage', { attente: 'activation' }), t('risque', { niveau: 'risque' }), t('ignore')];
  assert.deepEqual(sautes(l, ['ignore']).map((x) => x.id), ['saute']);
});

test('un réglage que Windows ne garde pas n\'est plus proposé', () => {
  assert.deepEqual(apresRemise(['vieux'], ['a', 'b'], [t('a'), t('b', { actif: true })]), ['vieux', 'a']);
  assert.deepEqual(apresRemise(['a'], ['a'], [t('a', { attente: 'activation' })]), []);
});
