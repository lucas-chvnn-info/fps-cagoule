import test from 'node:test';
import assert from 'node:assert/strict';
import { conseilsUsb, nomUsb, PLACES, ranger, vitesse } from '../ui/usb.js';
import { cable } from '../ui/usb3d.js';

const A = (genre, controleur = 0, plus = {}) => ({ nom: `Mon ${genre}`, genre, controleur, hub: null, vitesse: 1, bride: false, ...plus });
test('rangés par contrôleur, les utiles d\'abord, sans les hubs', () => {
  const r = ranger([A('autre', 3), A('hub', 1), A('clavier', 1), A('disque', 3), A('souris', 1)]);
  assert.deepEqual(r.appareils.map((a) => [a.genre, a.controleur]), [['souris', 0], ['clavier', 0], ['disque', 1], ['autre', 1]]);
  assert.deepEqual([r.caches, r.controleurs], [0, 2]);
});
test('trop d\'appareils : un disque au ralenti reste toujours montré', () => {
  const r = ranger([...Array.from({ length: 14 }, () => A('souris')), A('disque', 2, { bride: true })]);
  assert.equal(r.appareils.length, PLACES);
  assert.equal(r.caches, 5);
  assert.ok(r.appareils.some((a) => a.bride));
  assert.deepEqual(ranger([]), { appareils: [], caches: 0, controleurs: 0 });
});
test('conseils', () => {
  assert.deepEqual(conseilsUsb([A('souris'), A('disque')]), []);
  assert.match(conseilsUsb([A('disque', 0, { bride: true, nom: 'Samsung T7' })])[0].titre, /Samsung T7 roule au ralenti/);
  assert.match(conseilsUsb([A('souris', 0, { hub: 'Hub' })])[0].titre, /hub/);
  assert.deepEqual(conseilsUsb([A('souris', 0, { hub: 'Hub' }), A('souris')]), [], 'une autre souris est branchée en direct');
});
test('noms et vitesses', () => {
  assert.equal(nomUsb({ nom: 'USB Receiver', genre: 'souris' }), 'Souris');
  assert.equal(nomUsb({ nom: '', genre: 'disque' }), 'Disque');
  assert.equal(nomUsb({ nom: 'G PRO X SUPERLIGHT', genre: 'souris' }), 'G PRO X SUPERLIGHT');
  assert.equal(vitesse(3), '5 Gbit/s');
  assert.equal(vitesse(null), '');
});
test('le câble va du contrôleur à l\'appareil', () => {
  const a = [1, 2, 3], b = [-4, 0, 1], p = (k) => cable(a, b, k).map((v) => Math.round(v * 1e6) / 1e6);
  assert.deepEqual(p(0), a);
  assert.deepEqual(p(1), b);
});
