import test from 'node:test';
import assert from 'node:assert/strict';
import { garde, jugerEndurance, tropChaud } from '../ui/endurance.js';

/** Test de `s` secondes : la vitesse passe de 1 à `fin` de façon régulière */
const essai = (s, { images = 1, travail = 1, gpu = 70, cpu = null } = {}) => Array.from({ length: s }, (_, t) => ({ t, gpu, cpu, images: 300 * (1 + (images - 1) * (t / s)), travail: 9000 * (1 + (travail - 1) * (t / s)) }));

test('le PC tient, s\'essouffle, ou ralentit', () => {
  assert.equal(jugerEndurance(essai(300)).titre, 'Ton PC tient la distance');
  assert.equal(jugerEndurance(essai(300, { images: 0.9 })).titre, 'Ton PC s\'essouffle un peu');
  const g = jugerEndurance(essai(300, { images: 0.75 }));
  assert.deepEqual([g.titre, g.alerte], ['Ta carte graphique ralentit', true]);
  assert.match(g.texte, /^Elle perd 2\d %/);
  assert.match(jugerEndurance(essai(300, { travail: 0.7 })).texte, /^Il perd/);
});
test('trop court : pas d\'avis ; trop chaud : arrêt, même tôt', () => {
  assert.equal(jugerEndurance(essai(60)), null);
  assert.equal(jugerEndurance([]), null);
  const c = essai(40, { gpu: 93 });
  assert.equal(tropChaud(c), 'gpu');
  assert.match(jugerEndurance(c).texte, /93 °C/);
  assert.equal(tropChaud([...essai(40), { t: 41, gpu: 120 }]), null, 'une seule mesure folle');
});
test('sans mesure du processeur, la carte graphique suffit', () => {
  const l = essai(120).map((r) => ({ ...r, travail: null }));
  assert.equal(garde(l, 'travail'), null);
  assert.equal(jugerEndurance(l).cpu.garde, null);
  assert.equal(jugerEndurance(l).resume, 'Tient bien');
});
test('mesure qui saute : pas de faux avis', () => {
  const l = essai(300).map((r, i) => ({ ...r, images: i % 3 ? 300 : 120, travail: i % 2 ? 9000 : 5000 }));
  assert.equal(jugerEndurance(l).titre, 'Mesure trop irrégulière');
});
