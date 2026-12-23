import test from 'node:test';
import assert from 'node:assert/strict';
import { avisManette, creerReleve, reconnaitre, zoneMorte } from '../ui/manette.js';
import { sculpter } from '../ui/sculpture.js';
import { coque } from '../ui/manette3d.js';

const RIEN = new Array(16).fill(0), avec = (...l) => RIEN.map((_, i) => (l.includes(i) ? 1 : 0));
const reposer = (r, axes = [0, 0, 0, 0], b = RIEN, t = 0) => { for (let i = 0; i <= 200; i++) r.lire(axes, b, t + i * 10); return r; };
const tourner = (r, rayon = 1) => { for (let i = 0; i < 100; i++) { const a = (i / 100) * 2 * Math.PI, x = Math.cos(a) * rayon, y = Math.sin(a) * rayon; r.lire([x, y, x, y], RIEN, 5000 + i); } };

test('manette saine : du repos à la pleine forme', () => {
  const r = creerReleve();
  assert.equal(avisManette(r).titre, 'Ne touche à rien');
  reposer(r, [0.02, -0.01, 0.03, 0]);
  assert.equal(r.phase, 'libre');
  assert.equal(avisManette(r).titre, 'Aucune dérive');
  tourner(r);
  assert.match(avisManette(r).texte, /0 sur 16/);
  for (let i = 0; i < 16; i++) r.lire([0, 0, 0, 0], avec(i), 6000 + i);
  assert.equal(avisManette(r).titre, 'Ta manette est en pleine forme');
});

test('dérive : trouvée, avec la zone morte à mettre', () => {
  const a = avisManette(reposer(creerReleve(), [0.12, 0.05, 0, 0]));
  assert.equal(a.titre, 'Ta manette dérive');
  assert.match(a.texte, /stick gauche dérive de 13 % : mets une zone morte de 15 %/);
  assert.equal(zoneMorte(0.01), 5);
});

test('stick tenu ou qui bouge : le repos attend', () => {
  assert.equal(reposer(creerReleve(), [0.9, 0, 0, 0]).phase, 'repos');
  const r = creerReleve();
  for (let i = 0; i < 300; i++) r.lire([Math.sin(i / 10) * 0.3, 0, 0, 0], RIEN, i * 10);
  assert.equal(r.phase, 'repos');
});

test('bouton coincé et course incomplète', () => {
  const r = reposer(creerReleve(), [0, 0, 0, 0], avec(4));
  assert.match(avisManette(r).texte, /^LB : resté enfoncé tout seul\./);
  const s = reposer(creerReleve());
  tourner(s, 0.8);
  assert.match(avisManette(s).texte, /stick droit s'arrête à 80 %/);
});

test('tour rapide : 9 images suffisent pour faire tout le tour', () => {
  const r = reposer(creerReleve());
  for (let i = 0; i < 9; i++) { const a = (i / 8) * 2 * Math.PI; r.lire([Math.cos(a), Math.sin(a), 0, 0], RIEN, 5000 + i); }
  assert.equal(r.tour(0), 1);
  assert.ok(r.course(0) > 0.99);
  assert.equal(r.tour(1), 0);
});

test('marques', () => {
  assert.deepEqual(reconnaitre('Xbox 360 Controller (XInput STANDARD GAMEPAD)'), { nom: 'Manette Xbox', playstation: false });
  assert.deepEqual(reconnaitre('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), { nom: 'DualSense', playstation: true });
});

test('sculpture : sphère fermée, normales vers l\'extérieur, triangles dans le bon sens', () => {
  const d = sculpter((x, y, z) => Math.hypot(x, y, z) - 1, [-1.3, -1.3, -1.3], [1.3, 1.3, 1.3], 0.1);
  let volume = 0;
  for (let i = 0; i < d.length; i += 18) {
    const [a, b, c] = [0, 6, 12].map((o) => [d[i + o], d[i + o + 1], d[i + o + 2]]);
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    assert.ok(Math.abs(Math.hypot(...a) - 1) < 0.02 && a[0] * d[i + 3] + a[1] * d[i + 4] + a[2] * d[i + 5] > 0.97);
  }
  assert.ok(Math.abs(volume - 4.19) < 0.12, `volume ${volume}`);
  assert.ok(coque(0, 0.1, 0) < 0 && coque(0, -1.2, 0) > 0 && coque(1.6, -1, -0.2) < 0);
});
