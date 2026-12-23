import test from 'node:test';
import assert from 'node:assert/strict';
import { couloirs, mesurer, verdict } from '../ui/essai-ecran-mesure.js';
import { vaisseau } from '../ui/vaisseaux3d.js';

const suite = (hz, n) => Array.from({ length: n }, (_, i) => (i * 1000) / hz);

test('fréquence réelle, sans compter les images sautées', () => {
  assert.ok(Math.abs(mesurer(suite(240, 480)).hz - 240) < 0.01);
  const trouee = suite(144, 300).filter((_, i) => i !== 50 && i !== 120 && i !== 121);
  const m = mesurer(trouee);
  assert.ok(Math.abs(m.hz - 144) < 0.01);
  assert.equal(m.sautees, 3);
  assert.equal(mesurer(suite(60, 10)), null);
});

test('heures arrondies au dixième, comme dans le navigateur', () => {
  const m = mesurer(suite(239.76, 480).map((x) => Math.round(x * 10) / 10));
  assert.equal(Math.round(m.hz), 240);
});

test('couloirs : pixels entiers, mêmes places aux images communes', () => {
  const [a, b, c] = couloirs(240, 1920);
  assert.deepEqual([a.hz, b.hz, c.hz], [240, 120, 60]);
  for (const i of [0, 4, 8, 400]) assert.ok(a.place(i) === b.place(i) && b.place(i) === c.place(i) && Number.isInteger(a.place(i)));
  assert.equal(c.place(7), c.place(4));
  assert.ok(couloirs(60, 1920)[0].place(60) > 700);
});

test('verdict', () => {
  assert.equal(verdict({ hz: 239.8, regle: 240, max: 240 }).etat, 'bien');
  assert.match(verdict({ hz: 60, regle: 60, max: 144 }).titre, /monte à 144/);
  assert.match(verdict({ hz: 60, regle: 240, max: 240 }).titre, /60 Hz au lieu de 240/);
  // 59,94 et 60 Hz, 143,9 et 144 : la même chose
  assert.equal(verdict({ hz: 59.94, regle: 60, max: 60 }).etat, 'bien');
  assert.equal(verdict({ hz: 64, regle: 64, max: 64 }).etat, 'bien');
});

test('coque du vaisseau : normales unitaires, tout tient dans le couloir', () => {
  const v = vaisseau();
  assert.equal(v.length % 27, 0);
  for (let i = 0; i < v.length; i += 9) {
    assert.ok(Math.abs(Math.hypot(v[i + 3], v[i + 4], v[i + 5]) - 1) < 1e-5);
    assert.ok(Math.hypot(v[i + 1], v[i + 2]) < 1 && Math.abs(v[i]) < 1.2);
  }
});
