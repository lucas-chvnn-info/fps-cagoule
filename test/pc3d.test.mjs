import test from 'node:test';
import assert from 'node:assert/strict';
import { materiel3d, couleurChaleur } from '../ui/pc3d.js';

test('PC en 3D : carte dédiée, puce intégrée ignorée, disques triés', () => {
  const m = materiel3d({
    ram: [{}, {}],
    gpus: [{ nom: 'AMD Radeon(TM) Graphics' }, { nom: 'NVIDIA GeForce RTX 5070' }],
    disques: [{ bus: 'NVMe' }, { bus: 'SATA' }, { bus: 'USB' }],
  });
  assert.deepEqual(m, { barrettes: 2, nvme: 1, sata: 1, gpu: { nom: 'NVIDIA GeForce RTX 5070', ventilos: 3 }, portable: false });
});

test('PC en 3D : nombre de ventilateurs selon la gamme', () => {
  const v = (nom) => materiel3d({ gpus: [{ nom }] }).gpu?.ventilos;
  assert.equal(v('NVIDIA GeForce RTX 4060'), 2);
  assert.equal(v('NVIDIA GeForce RTX 3080 Ti'), 3);
  assert.equal(v('AMD Radeon RX 7900 XTX'), 3);
  assert.equal(v('AMD Radeon RX 9070 XT'), 3);
  assert.equal(v('AMD Radeon RX 6600'), 2);
  assert.equal(v('Intel(R) UHD Graphics 770'), undefined);
});

test('PC en 3D : portables et analyses incomplètes', () => {
  assert.equal(materiel3d({ gpus: [{ nom: 'NVIDIA GeForce RTX 4070 Laptop GPU' }] }).portable, true);
  assert.equal(materiel3d({ portable: true }).portable, true);
  // Une seule barrette ou un seul disque : PowerShell renvoie un objet au lieu d'une liste
  assert.deepEqual(materiel3d({ ram: { type: 34 }, disques: { bus: 'NVMe' } }), { barrettes: 1, nvme: 1, sata: 0, gpu: null, portable: false });
  assert.equal(materiel3d(null).gpu, null);
});

test('Couleur de la chaleur : du bleu au rouge', () => {
  assert.deepEqual(couleurChaleur(null), couleurChaleur(50));
  assert.ok(couleurChaleur(95)[0] === 1 && couleurChaleur(95)[2] < 0.4);
  assert.ok(couleurChaleur(75)[0] > couleurChaleur(50)[0]);
});
