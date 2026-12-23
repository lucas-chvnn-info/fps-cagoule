import test from 'node:test';
import assert from 'node:assert/strict';
import { jugerCharge, limiteConseillee, resumerPhase } from '../ui/charge.js';

const ph = (ping, mbps = null, n = 20) => ({ pings: Array(n).fill(ping), mbps });

test('médiane et pertes', () => {
  assert.deepEqual(resumerPhase({ pings: [10, null, 12, 90], mbps: 50 }), { ping: 12, pertes: 25, mbps: 50 });
  assert.equal(resumerPhase({ pings: [] }).ping, null);
});

test('connexion qui tient', () => {
  const v = jugerCharge({ repos: ph(8), descente: ph(12, 900), envoi: ph(10, 800) });
  assert.equal(v.niveau, 0);
});

test('envoi qui noie la connexion : pas de limite de téléchargement proposée', () => {
  const v = jugerCharge({ repos: ph(8), descente: ph(14, 300), envoi: ph(220, 20) });
  assert.equal(v.niveau, 3);
  assert.match(v.conseil, /envoie \(stream/);
  assert.doesNotMatch(v.conseil, /Steam/);
});

test('téléchargement qui fait laguer : limite à 80 %', () => {
  const v = jugerCharge({ repos: ph(10), descente: ph(90, 102), envoi: ph(12, 50) });
  assert.equal(v.niveau, 2);
  assert.match(v.conseil, /80 Mbit\/s/);
});

test('plus aucune réponse ou des pertes', () => {
  assert.equal(jugerCharge({ repos: ph(10), descente: ph(null, 90), envoi: ph(12) }).niveau, 3);
  const pertes = { pings: [...Array(18).fill(10), null, null], mbps: 90 };
  assert.equal(jugerCharge({ repos: ph(10), descente: pertes, envoi: ph(12) }).niveau, 2);
});

test('limite arrondie', () => {
  assert.deepEqual([limiteConseillee(950), limiteConseillee(100), limiteConseillee(17), limiteConseillee(3), limiteConseillee(null)], [750, 80, 10, null, null]);
});
