import test from 'node:test';
import assert from 'node:assert/strict';
import { resumerConfig } from '../ui/carte-config.js';

const Go = 1024 ** 3;
const a = {
  cpu: { nom: 'AMD Ryzen 7 7800X3D 8-Core Processor' }, gpus: [{ nom: 'AMD Radeon(TM) Graphics' }, { nom: 'NVIDIA GeForce RTX 5070', largeur: 2560, hauteur: 1440, hz: 240 }],
  ram: [{ capacite: 16 * Go, type: 34, vitesseReelle: 6000 }, { capacite: 16 * Go, type: 34 }],
  disques: [{ taille: 1000204886016, bus: 'NVMe', type: 'SSD' }, { taille: 500107862016, bus: 'SATA', type: 'SSD' }, { taille: 64e9, bus: 'USB' }],
};

test('composants lisibles, clé USB et carte intégrée ignorées', () => {
  const l = Object.fromEntries(resumerConfig(a).lignes);
  assert.equal(l['Carte graphique'], 'GeForce RTX 5070');
  assert.equal(l.Processeur, 'Ryzen 7 7800X3D');
  assert.equal(l['Mémoire'], '32 Go · DDR5 · 6000 MHz');
  assert.equal(l.Stockage, '1 To NVMe + 500 Go SSD');
  assert.equal(l['Écran'], '2560 × 1440 · 240 Hz');
});

test('processeur Intel, chiffres et analyse incomplète', () => {
  assert.equal(resumerConfig({ cpu: { nom: 'Intel(R) Core(TM) i7-9700K CPU @ 3.60GHz' } }).lignes[0][1], 'Core i7-9700K');
  const s = (jeu, moyenne) => ({ jeu, moyenne, duree_s: 900 });
  const c = resumerConfig(a, { bench: { total: 3264.4 }, sessions: [s('R6', 200), s('R6', 240), s('Autre', 90)] }).chiffres;
  assert.deepEqual(c[1], ['FPS sur R6', 220]);
  assert.equal(c.length, 2);
  assert.deepEqual(resumerConfig({}), { lignes: [], chiffres: [] });
});
