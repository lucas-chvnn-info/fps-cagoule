import test from 'node:test';
import assert from 'node:assert/strict';
import { HAUTEUR, LARGEUR, TOUCHES, avisClavier, creerReleve, nomTouche } from '../ui/clavier.js';

test('plan : 105 touches, aucune ne se chevauche ni ne dépasse', () => {
  assert.equal(TOUCHES.length, 105);
  assert.equal(new Set(TOUCHES.map((t) => t.code)).size, 105);
  for (const [i, a] of TOUCHES.entries()) {
    assert.ok(a.x >= 0 && a.x + a.l <= LARGEUR && a.y + a.h <= HAUTEUR, a.code);
    for (const b of TOUCHES.slice(i + 1)) assert.ok(a.x + a.l <= b.x || b.x + b.l <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.code} sur ${b.code}`);
  }
});

test('touches ensemble et touches testées', () => {
  const r = creerReleve();
  ['KeyW', 'KeyA', 'ShiftLeft', 'Space'].forEach((c, i) => r.appuyer(c, i * 10));
  r.relacher('KeyW', 100);
  assert.equal(r.appuyer('KeyA', 120), false);
  assert.equal(r.appuyer('Inconnue', 120), false);
  assert.deepEqual([r.ensemble, r.testees.size, r.bas.size], [4, 4, 3]);
});

test('rebond : un double appui voulu ne compte pas', () => {
  const r = creerReleve();
  for (const [bas, haut] of [[0, 60], [130, 190], [205, 260]]) { r.appuyer('KeyR', bas); r.relacher('KeyR', haut); }
  assert.equal(r.rebonds.get('KeyR'), 1);
  assert.match(avisClavier(r).titre, /« R » tape deux fois/);
});

test('AltGr : le Ctrl fantôme de Windows ne compte pas', () => {
  const r = creerReleve();
  r.appuyer('ControlLeft', 50); r.appuyer('AltRight', 50);
  assert.deepEqual([...r.testees], ['AltRight']);
  assert.equal(r.ensemble, 1);
  r.relacher('ControlLeft', 90); r.relacher('AltRight', 90);
  // Un vrai Ctrl déjà testé le reste
  r.appuyer('ControlLeft', 500); r.relacher('ControlLeft', 600);
  r.appuyer('ControlLeft', 900); r.appuyer('AltRight', 901);
  assert.ok(r.testees.has('ControlLeft'));
});

test('Impr écran : vue au relâchement seulement', () => {
  const r = creerReleve();
  assert.equal(r.relacher('PrintScreen', 10), true);
  assert.ok(r.testees.has('PrintScreen'));
  assert.equal(r.relacher('KeyB', 10), false);
  assert.equal(r.testees.size, 1);
});

test('noms : clavier suisse, touches spéciales', () => {
  const suisse = new Map([['KeyY', 'z'], ['Semicolon', 'é']]);
  assert.equal(nomTouche('KeyY', suisse), 'Z');
  assert.equal(nomTouche('Semicolon', suisse), 'É');
  assert.equal(nomTouche('Numpad7', suisse), '7');
  assert.equal(nomTouche('Escape', suisse), 'Échap');
  assert.equal(nomTouche('KeyQ'), 'Q');
});
