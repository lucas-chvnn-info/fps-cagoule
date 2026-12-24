import test from 'node:test';
import assert from 'node:assert/strict';
import { fenetresOuvertes, peutLiberer } from '../ui/repos.js';

test('interface libérée seulement quand rien n\'est en route', () => {
  assert.equal(peutLiberer({}), true);
  for (const x of [{ occupee: true }, { attend: 1 }, { fenetres: 1 }, { charge: 1 }, { saisie: true }]) assert.equal(peutLiberer(x), false, JSON.stringify(x));
});
test('fenêtre cachée par son cadre : pas comptée', () => {
  const f = (cachee) => ({ closest: () => (cachee ? {} : null) });
  assert.equal(fenetresOuvertes({ querySelectorAll: () => [f(true), f(false), f(true)] }), 1);
});
