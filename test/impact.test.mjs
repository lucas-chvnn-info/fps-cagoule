import test from 'node:test';
import assert from 'node:assert/strict';
import { impact, conseilImpact } from '../ui/impact.js';

const m = (f, attaque = true) => ({ attaque, lieux: [], faits: { gagnee: false, kills: 0, mort: true, premier: null, vengee: false, venges: 0, clutch: null, ...f } });
const l = (n, f, a) => Array.from({ length: n }, () => m(f, a));

test('impact : rien avec trop peu de manches ou des manches sans faits', () => {
  assert.equal(impact(l(9, {})), null);
  assert.equal(impact(Array.from({ length: 40 }, () => ({ lieux: [], attaque: true }))), null);
});
test('impact : calculs et camps', () => {
  const i = impact([...l(4, { kills: 1 }), ...l(3, { mort: false }), ...l(1, { vengee: true }), ...l(8, {}), ...l(2, { clutch: 3, gagnee: true, premier: true }), ...l(2, { clutch: 4, premier: false }, false)]);
  assert.equal(i.manches, 20);
  assert.equal(i.utiles, 0.4);
  assert.ok(Math.abs(i.survie - 0.15) < 1e-9);
  assert.deepEqual(i.clutchs, { gagnes: 2, total: 4, record: 3 });
  assert.deepEqual(i.premier, { faits: 2, subis: 2 });
  assert.equal(impact([...l(12, {}), ...l(12, {}, false)], 'defense').manches, 12);
});
test('impact : un conseil seulement si un chiffre se détache', () => {
  assert.equal(conseilImpact(null), null);
  assert.match(conseilImpact(impact([...l(20, { premier: false, vengee: true }), ...l(20, { mort: false })])), /premier/);
  assert.match(conseilImpact(impact(l(30, { kills: 1 }))), /vengées/);
  assert.equal(conseilImpact(impact([...l(15, { vengee: true }), ...l(15, { mort: false })])), null);
});
