import test from 'node:test';
import assert from 'node:assert/strict';
import { plusChaud } from '../ui/poussiere.js';

const M = 1_800_000_000;
const serie = (jours, temps, x = {}) => temps.map((temp_gpu, i) => ({ jeu: 'R6', boost: true, duree_s: 2400, moyenne: 200, debut: M - (jours + i) * 86400, temp_gpu, ...x }));
const FRAIS = [68, 70, 69, 71, 70], CHAUD = [78, 77, 79, 78, 80];

test('la carte chauffe plus qu\'avant sur le même jeu', () => assert.deepEqual(plusChaud([...serie(90, FRAIS), ...serie(1, CHAUD)], M), { jeu: 'R6', avant: 70, apres: 78, mois: 3 }));
test('pas d\'alerte à tort', () => {
  assert.equal(plusChaud([], M), null);
  assert.equal(plusChaud([...serie(90, FRAIS), ...serie(1, [72, 73, 71, 74, 72])], M), null, 'quelques degrés');
  assert.equal(plusChaud([...serie(90, FRAIS), ...serie(1, CHAUD.slice(0, 3))], M), null, 'trop peu de parties');
  assert.equal(plusChaud([...serie(90, FRAIS, { jeu: 'Valorant' }), ...serie(1, CHAUD)], M), null, 'un autre jeu');
  assert.equal(plusChaud([...serie(90, FRAIS), ...serie(1, CHAUD, { moyenne: 260 })], M), null, 'plus de FPS qu\'avant');
  assert.equal(plusChaud([...serie(90, FRAIS), ...serie(1, CHAUD, { duree_s: 400 })], M), null, 'parties courtes');
});
test('le processeur aussi, sans mélanger avec la carte graphique', () => {
  const cpu = (jours, temps) => serie(jours, temps).map(({ temp_gpu, ...s }) => ({ ...s, temp_gpu: 70, temp_cpu: temp_gpu }));
  assert.equal(plusChaud([...cpu(90, FRAIS), ...cpu(1, CHAUD)], M), null);
  assert.deepEqual(plusChaud([...cpu(90, FRAIS), ...cpu(1, CHAUD)], M, 'temp_cpu'), { jeu: 'R6', avant: 70, apres: 78, mois: 3 });
});
