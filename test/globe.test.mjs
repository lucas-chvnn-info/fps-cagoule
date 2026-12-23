import test from 'node:test';
import assert from 'node:assert/strict';
import { arc, pointsTerre, surGlobe } from '../ui/globe3d.js';
import { REGIONS, classerRegions, depart, jugerPing } from '../ui/regions.js';

const proche = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < e);
test('globe : repères et arcs', () => {
  assert.ok(proche(surGlobe(0, 0), [0, 0, 1]) && proche(surGlobe(90, 0), [0, 1, 0]) && proche(surGlobe(0, 90), [1, 0, 0]));
  const a = surGlobe(47, 8), b = surGlobe(35, 139), l = arc(a, b);
  assert.ok(proche(l[0], a) && proche(l.at(-1), b));
  assert.ok(l.slice(1, -1).every((p) => Math.hypot(...p) > 1), 'l\'arc passe au-dessus du sol');
  assert.ok(arc(a, a).flat().every(Number.isFinite), 'départ et arrivée au même endroit');
});
test('globe : les continents sont à leur place', () => {
  const t = pointsTerre(), pres = (lat, lon) => { const p = surGlobe(lat, lon); return t.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.035); };
  for (const [n, lat, lon] of [['Suisse', 46.8, 8.2], ['Brésil', -10, -52], ['Australie', -25, 134], ['Sahara', 23, 10], ['Kansas', 39, -98], ['Sibérie', 62, 100]]) assert.ok(pres(lat, lon), n);
  for (const [n, lat, lon] of [['Atlantique', 35, -40], ['Pacifique', 0, -140], ['océan Indien', -25, 80]]) assert.ok(!pres(lat, lon), n);
});
test('régions : classement, sans réponse à la fin, point de départ', () => {
  const l = classerRegions([{ id: 'ap-northeast-1', ms: 226 }, { id: 'eu-west-3', ms: 17 }, { id: 'us-east-1', ms: null }]);
  assert.equal(l.length, REGIONS.length);
  assert.deepEqual(l.slice(0, 2).map((r) => r.nom), ['Paris', 'Tokyo']);
  assert.equal(l.at(-1).mot, 'Pas de réponse');
  assert.deepEqual([17, 60, 100, 226].map((m) => jugerPing(m).mot), ['Parfait', 'Bien', 'Ça se sent', 'Trop loin']);
  assert.deepEqual(depart('Europe/Zurich'), { lat: 46.8, lon: 8.2 });
  assert.deepEqual(depart('Mars/Base', l), { lat: 48.9, lon: 2.4 });
});
