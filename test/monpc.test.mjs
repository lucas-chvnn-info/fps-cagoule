import test from 'node:test';
import assert from 'node:assert/strict';
import { detecter, configurer, phraseDetection } from '../ui/monpc.js';

test('Mon PC : watercooling reconnu par son identifiant USB ou son nom', () => {
  assert.deepEqual(detecter({ refroidissement: { id: '1b1c:0c22', nom: '' } }), { type: 'aio', nom: 'Corsair H150i Pro XT', radiateur: 360, ventilos: null });
  assert.equal(detecter({ refroidissement: [{ id: '1E71:3008', nom: 'NZXT Kraken Z63' }] }).radiateur, 280);
  assert.equal(detecter({ refroidissement: [{ id: '0DB0:9999', nom: 'MSI MPG CORELIQUID K360' }] }).type, 'aio');
  // Clavier ou contrôleur RVB de la même marque : pas un watercooling
  assert.equal(detecter({ refroidissement: [{ id: '1B1C:1B3D', nom: 'Corsair K55 RGB Gaming Keyboard' }, { id: '0B05:19AF', nom: 'AURA LED Controller' }] }).type, null);
  assert.equal(detecter(null).type, null);
  assert.equal(detecter({ ventilos: { nombre: 3, pompe: true } }).type, 'aio');
});

test('Mon PC : choix à la main devant la détection, radiateur à la place des ventilateurs', () => {
  assert.deepEqual(configurer(null, null), { froid: 'air', radiateur: 240, place: 'dessus', avant: 3, dessus: 0, arriere: 1, boitier: 'noir', lumiere: 'bleu' });
  const c = configurer({ refroidissement: [{ id: '1B1C:0C22' }] }, { boitier: 'blanc', avant: 2 });
  assert.deepEqual([c.froid, c.radiateur, c.place, c.boitier, c.avant, c.dessus], ['aio', 360, 'dessus', 'blanc', 2, 0]);
  assert.equal(configurer(null, { froid: 'aio', place: 'avant', avant: 3 }).avant, 0);
  assert.equal(configurer({ refroidissement: [{ id: '1B1C:0C22' }] }, { froid: 'air' }).froid, 'air');
  // Un radiateur de 360 ne tient pas derrière ; valeurs inconnues ignorées
  assert.equal(configurer(null, { froid: 'aio', radiateur: 360, place: 'arriere' }).place, 'dessus');
  assert.equal(configurer(null, { avant: 12, boitier: 'or' }).avant, 3);
});

test('Mon PC : ventilateurs mesurés répartis dans le boîtier', () => {
  const n = (nombre) => { const c = configurer({ ventilos: { nombre } }, null); return [c.arriere, c.avant, c.dessus]; };
  // Un seul ventilateur vu en plus de celui du processeur : sans doute un hub, on garde le boîtier courant
  assert.deepEqual(n(1), [1, 3, 0]);
  assert.deepEqual(n(2), [1, 3, 0]);
  assert.deepEqual(n(3), [1, 1, 0]);
  assert.deepEqual(n(5), [1, 3, 0]);
  assert.deepEqual(n(12), [1, 3, 3]);
  assert.match(phraseDetection({ ventilos: { nombre: 4 } }), /4 ventilateurs/);
  assert.match(phraseDetection(null), /Rien détecté/);
});
