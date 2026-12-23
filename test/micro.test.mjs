import test from 'node:test';
import assert from 'node:assert/strict';
import { avisMicro, creerReleve, decibels, mesurer } from '../ui/micro.js';

const suivre = (bruit, voix, crete = 0.4) => {
  const r = creerReleve();
  // Une pause d'une image sur trois entre les mots
  for (let t = 0; r.phase !== 'fini'; t += 20) r.lire(r.phase === 'silence' ? { rms: bruit, crete: bruit } : { rms: t % 60 ? voix : bruit, crete }, t);
  return r.bilan();
};

test('décibels et mesure d\'un morceau', () => {
  assert.equal(decibels(1), 0);
  assert.equal(decibels(0), -100);
  assert.ok(Math.abs(decibels(0.1) + 20) < 1e-9);
  assert.deepEqual(mesurer([1, -1, 1, -1]), { rms: 1, crete: 1 });
});
test('chaque défaut a son avis', () => {
  const titre = (...a) => avisMicro(suivre(...a)).titre;
  assert.equal(titre(0.0008, 0.08), 'On t\'entend parfaitement');
  assert.equal(titre(0, 0), 'Ton micro n\'envoie rien');
  assert.equal(titre(0.002, 0.0021), 'Je n\'entends pas ta voix');
  assert.equal(titre(0.001, 0.5, 1), 'Ton micro sature');
  assert.equal(titre(0.0003, 0.005), 'On t\'entend à peine');
  assert.equal(titre(0.012, 0.05), 'Beaucoup de bruit autour');
});
test('les pauses entre les mots ne baissent pas la voix', () => assert.ok(Math.abs(suivre(0.001, 0.1).voix + 20) < 0.1));
