import test from 'node:test';
import assert from 'node:assert/strict';
import { analyser, minimum, proprietaire, verdict, zones } from '../ui/trajet.js';

const R = (rang, ms, ip = `80.0.0.${rang}`, nom = null) => ({ rang, ms, ip, nom });
const normal = [R(1, 1, '192.168.1.1'), R(2, 6, '10.1.1.1'), R(3, 30, '80.0.0.3', 'ae1.zrh.swisscom.com'), R(4, 9, '80.0.0.4', 'be2.gva.swisscom.com'), { rang: 5, ms: null, ip: null }, R(6, 14, '99.0.0.6', 'x.amazon.com')];

test('propriétaire d\'un routeur', () => {
  assert.equal(proprietaire('ae12.zrh.swisscom.com'), 'swisscom.com');
  assert.equal(proprietaire('a.b.bt.co.uk'), 'bt.co.uk');
  assert.equal(proprietaire('core.free.fr'), 'free.fr');
  assert.equal(proprietaire(null), null);
  assert.equal(proprietaire('1.2.3.4'), null);
});
test('zones et temps, malgré un routeur occupé et un muet', () => {
  const l = analyser(normal, 18);
  assert.deepEqual(l.map((e) => e.zone), [0, 1, 1, 1, 1, 2, 2]);
  assert.deepEqual(l.map((e) => e.cumul), [1, 6, 9, 9, 14, 14, 18]);
  const z = zones(l);
  assert.deepEqual(z.map((x) => x.ms), [1, 13, 4]);
  assert.equal(z[1].detail, 'swisscom.com');
  assert.equal(z.reduce((t, x) => t + x.ms, 0), 18);
});
test('sans aucun nom, opérateur et Internet restent ensemble', () => {
  const z = zones(analyser([R(1, 2, '192.168.0.1'), R(2, 8), R(3, 11)], 20));
  assert.deepEqual(z.map((x) => [x.nom, x.ms]), [['Chez toi', 2], ['Opérateur et Internet', 18]]);
});
test('distance et verdicts', () => {
  const zurich = { lat: 46.8, lon: 8.2 }, tokyo = { lat: 35.7, lon: 139.7 };
  assert.ok(minimum(zurich, tokyo) > 85 && minimum(zurich, tokyo) < 105);
  assert.equal(minimum(zurich, zurich), 0);
  assert.match(verdict(analyser([R(1, 15, '192.168.1.1'), R(2, 20)], 30), 4), /chez toi/);
  assert.match(verdict(analyser(normal, 18), 4), /Rien à gagner/);
  assert.match(verdict(analyser([R(1, 1, '192.168.1.1'), R(2, 40, '80.0.0.1', 'a.free.fr'), R(3, 45, '9.9.9.9', 'a.gtt.net')], 50), 4), /opérateur/);
  assert.match(verdict(analyser([R(1, 1, '192.168.1.1'), R(2, 5, '80.0.0.1', 'a.free.fr'), R(3, 60, '9.9.9.9', 'a.gtt.net')], 70), 6), /en route/);
  assert.match(verdict(analyser([], 20)), /ne répondent pas/);
  assert.deepEqual(analyser([], null), []);
});
