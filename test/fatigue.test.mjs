import test from 'node:test';
import assert from 'node:assert/strict';
import { conseilFatigue, fatigue, fatigueHabituelle } from '../ui/fatigue.js';

const bruit = (i) => ((i * 7919) % 13) - 6, S = (f, plus = {}) => ({ jeu: 'A', debut: 1, pas_s: 30, courbe: Array.from({ length: 160 }, (_, i) => Math.round(f(i / 160) + bruit(i))), ...plus });
const lente = (x) => (x < 0.4 ? 200 : 200 - (x - 0.4) * 110);
test('un jeu qui ralentit peu à peu', () => {
  const f = fatigue(S(lente));
  assert.ok(f.pct >= 20 && f.pct <= 32 && f.minute > 38 && f.minute < 62, JSON.stringify(f));
  assert.equal(f.chaleur, false);
  assert.match(conseilFatigue(f), /relance le jeu toutes les [4-6]0 minutes/);
  const chaud = fatigue(S(lente, { temps: Array.from({ length: 120 }, (_, i) => 70 + i / 8) }));
  assert.ok(chaud.chaleur);
  assert.match(conseilFatigue(chaud), /chauffe/);
});
test('ce qui n\'en est pas', () => {
  assert.equal(fatigue(S(() => 200)), null);
  assert.equal(fatigue(S((x) => 200 - x * 12)), null, 'trop peu');
  assert.equal(fatigue(S((x) => (x > 0.3 && x < 0.6 ? 140 : 200))), null, 'une carte plus lourde au milieu');
  assert.equal(fatigue(S((x) => (x > 0.8 ? 120 : 200))), null, 'une autre carte à la fin');
  assert.equal(fatigue(S(lente, { pas_s: 10 })), null, 'partie courte');
  assert.equal(fatigue({}), null);
});
test('habituel : deux longues parties au moins, et la moitié', () => {
  const l = (n, m) => [...Array(n)].map((_, i) => S(lente, { debut: i })).concat([...Array(m)].map((_, i) => S(() => 200, { debut: 10 + i })));
  assert.equal(fatigueHabituelle(l(1, 0)), null);
  assert.equal(fatigueHabituelle(l(2, 3)), null);
  assert.equal(fatigueHabituelle(l(3, 2)).jeu, 'A');
});
