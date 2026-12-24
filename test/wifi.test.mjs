import test from 'node:test';
import assert from 'node:assert/strict';
import { bande, conseilWifi, signal } from '../ui/wifi.js';

const W = (canal, vitesse = '400 Mbps', dbm = -50) => ({ wifi: true, canal, vitesse, signal: dbm });
test('bande d\'après le canal et le débit', () => {
  assert.deepEqual([1, 6, 13].map((c) => bande(W(c))), ['2,4 GHz', '2,4 GHz', '2,4 GHz']);
  assert.deepEqual([36, 44, 64, 100, 149, 165].map((c) => bande(W(c))), Array(6).fill('5 GHz'));
  assert.equal(bande(W(5, '2.4 Gbps')), '6 GHz');
  assert.equal(bande(W(213, '2.4 Gbps')), '6 GHz');
  assert.equal(bande(W(null)), null);
  assert.equal(bande({ wifi: false, canal: 6 }), null);
});
test('conseils', () => {
  assert.match(conseilWifi(W(6)), /5 GHz de ta box/);
  assert.match(conseilWifi(W(44, '400 Mbps', -72)), /capte mal/);
  assert.match(conseilWifi(W(44)), /câble Ethernet/);
  assert.match(conseilWifi({ wifi: true, vitesse: '' }), /câble Ethernet/);
  assert.deepEqual([-40, -60, -70, -90, null].map(signal), ['très bon signal', 'bon signal', 'signal faible', 'signal très faible', '']);
});
