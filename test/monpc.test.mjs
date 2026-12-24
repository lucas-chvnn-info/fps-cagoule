import test from 'node:test';
import assert from 'node:assert/strict';
import { changerForme, detecter, configurer, phraseDetection, propose } from '../ui/monpc.js';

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
  assert.deepEqual(configurer(null, null), { forme: 'classique', froid: 'air', radiateur: 240, place: 'dessus', avant: 3, cote: 0, dessus: 0, dessous: 0, arriere: 1, boitier: 'noir', lumiere: 'bleu' });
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

test('Mon PC : boîtier aquarium', () => {
  const v = (c) => [c.avant, c.cote, c.dessus, c.dessous, c.arriere];
  assert.deepEqual(v(configurer(null, { forme: 'aquarium' })), [0, 3, 0, 0, 1]);
  // Un vieux choix « devant » n'existe pas derrière une vitre
  assert.deepEqual(v(configurer(null, { forme: 'aquarium', avant: 3, cote: 2, dessous: 3 })), [0, 2, 0, 3, 1]);
  assert.deepEqual(v(configurer(null, { forme: 'classique', cote: 3, dessous: 3 })), [3, 0, 0, 0, 1]);
  const c = configurer(null, { forme: 'aquarium', froid: 'aio', radiateur: 360, place: 'cote' });
  assert.deepEqual([c.place, c.cote], ['cote', 0]);
  assert.equal(configurer(null, { forme: 'aquarium', froid: 'aio', place: 'avant' }).place, 'dessus');
  assert.equal(configurer(null, { froid: 'aio', place: 'cote' }).place, 'dessus');
  assert.deepEqual(v(configurer({ ventilos: { nombre: 9 } }, { forme: 'aquarium' })), [0, 3, 3, 1, 1]);
});
test('Mon PC : changer de boîtier garde le reste', () => {
  const avant = { ...configurer(null, { boitier: 'blanc', avant: 1 }) }, a = configurer(null, changerForme(avant, 'aquarium'));
  assert.deepEqual([a.forme, a.boitier, a.avant, a.cote], ['aquarium', 'blanc', 0, 3]);
  assert.equal(configurer(null, changerForme(a, 'classique')).avant, 3);
  assert.deepEqual(['avant', 'cote', 'dessus', 'arriere'].map((p) => propose('place', p, { forme: 'aquarium', radiateur: 240 })), [false, true, true, false]);
});
