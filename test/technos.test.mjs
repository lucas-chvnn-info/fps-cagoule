import test from 'node:test';
import assert from 'node:assert/strict';
import { lireTechnos } from '../ui/technos.js';

const partie = (genre) => ({ jeu: 'A', duree_s: 1800, moyenne: 100, limite: { genre }, courbe: Array(20).fill(100) });
const noms = (l, ...r) => lireTechnos(l, ...r).pastilles.map((p) => p.nom);

test('les noms parlent au joueur', () => {
  assert.deepEqual(noms([{ id: 'dlss', version: '310.2.1.0' }, { id: 'dlss-images', version: '310.2.1.0' }, { id: 'xess-images' }, { id: 'reflex' }]), ['DLSS 4', 'Reflex', 'Génération d\'images']);
  assert.deepEqual(noms([{ id: 'fsr', version: '3.1' }, { id: 'dlss', version: '3.7.10.0' }, { id: 'xess', version: '1.3.1.0' }]), ['DLSS 3.7', 'FSR 3.1', 'XeSS 1.3']);
  assert.equal(lireTechnos([]), null);
  assert.equal(lireTechnos(null), null);
  assert.deepEqual(noms([{ id: 'inconnu' }, { id: 'dlss', version: null }]), ['DLSS']);
});

test('le conseil dépend de la carte et de ce qui limite', () => {
  const l = [{ id: 'dlss', version: '3.7.0.0' }, { id: 'fsr', version: '3' }, { id: 'reflex' }];
  assert.match(lireTechnos(l, 'NVIDIA GeForce RTX 5070').conseil, /active DLSS .*Active aussi Reflex/);
  assert.match(lireTechnos(l, 'NVIDIA GeForce GTX 1660').conseil, /active FSR/);
  const amd = lireTechnos(l, 'AMD Radeon RX 7800 XT').conseil;
  assert.match(amd, /active FSR/);
  assert.doesNotMatch(amd, /Reflex/);
  assert.match(lireTechnos(l, 'NVIDIA GeForce RTX 5070', [partie('gpu'), partie('gpu')], 'A').conseil, /^Ta carte graphique est à fond/);
  assert.match(lireTechnos(l, 'NVIDIA GeForce RTX 5070', [partie('cpu'), partie('cpu')], 'A').conseil, /processeur qui limite.*Active plutôt Reflex/);
  assert.match(lireTechnos([{ id: 'reflex' }], 'NVIDIA GeForce GTX 1660').conseil, /^Active Reflex dans/);
  assert.equal(lireTechnos([{ id: 'directstorage' }], 'x').conseil, '');
});
