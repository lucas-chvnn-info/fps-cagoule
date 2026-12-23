import test from 'node:test';
import assert from 'node:assert/strict';
import { regulateur } from '../ui/benchmark-gpu.js';

/** Fausse carte : `cout` ms par image, l'app passe toutes les `pas` ms. Renvoie le débit et la plus longue file (ms) */
function jouer(cout, pas, duree = 6000) {
  const r = regulateur(), fins = [];
  let libre = 0, pire = 0;
  for (let t = 0; t < duree; t += pas) {
    while (fins.length && fins[0] <= t) { fins.shift(); r.fini(t); }
    for (let n = r.prochain(t); n; n = r.prochain(t)) { libre = Math.max(libre, t) + n * cout; fins.push(libre); }
    if (t > 1000) pire = Math.max(pire, libre - t);
  }
  return { debit: r.finies / (duree / 1000), pire, lent: r.lent };
}
test('carte occupée presque tout le temps, file courte', () => {
  for (const [cout, pas] of [[2, 16.7], [0.5, 16.7], [6, 16.7], [2, 4.2], [0.3, 4.2], [20, 16.7]]) {
    const { debit, pire, lent } = jouer(cout, pas);
    assert.ok(debit > (1000 / cout) * 0.85, `${cout} ms : ${debit.toFixed(0)} images/s sur ${(1000 / cout).toFixed(0)}`);
    assert.ok(pire < 160, `${cout} ms : file de ${pire.toFixed(0)} ms`);
    assert.equal(lent, false);
  }
});
test('carte très lente : une seule image à la fois', () => {
  const r = jouer(1500, 16.7, 20000);
  assert.ok(r.lent && r.pire <= 1501 && r.debit > 0.6);
});
test('app bloquée par la carte : la charge ne monte pas toute seule', () => {
  const r = regulateur();
  let t = 0, total = 0;
  for (let k = 0; k < 40; k++) {
    let n = 0, lots = 0;
    for (let x = r.prochain(t); x; x = r.prochain(t)) { n += x; lots++; }
    // L'app ne reprend la main qu'une fois tout calculé (28 ms par image)
    t += Math.max(17, n * 28);
    while (lots--) r.fini(t);
    if (k > 10) total = Math.max(total, n);
  }
  assert.ok(total <= 6, `${total} images d'un coup`);
});
