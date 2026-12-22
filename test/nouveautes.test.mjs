import test from 'node:test';
import assert from 'node:assert/strict';
import { nouveautesManquees } from '../ui/nouveautes.js';

const toutes = { '0.40.0': [{ titre: 'd' }], '0.39.0': [{ titre: 'c' }], '0.38.0': [{ titre: 'a' }, { titre: 'b' }] };
const titres = (vue, actuelle) => nouveautesManquees(toutes, vue, actuelle).map((e) => e.titre).join('');

test('toutes les versions sautées, dans l\'ordre', () => {
  assert.equal(titres('0.37.0', '0.39.0'), 'abc');
  assert.equal(titres('0.38.0', '0.40.0'), 'cd');
  assert.equal(nouveautesManquees(toutes, '0.37.0', '0.39.0')[0].version, '0.38.0');
});

test('rien à revoir, version sans nouveautés, version inconnue', () => {
  assert.equal(titres('0.39.0', '0.39.0'), '');
  assert.equal(titres('0.38.0', '0.38.1'), '');
  assert.equal(titres(null, '0.39.0'), 'c');
  // Retour à une version plus ancienne
  assert.equal(titres('0.40.0', '0.38.0'), '');
});
