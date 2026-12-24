import test from 'node:test';
import assert from 'node:assert/strict';
import { chemin, largeurs } from '../ui/chemin.js';

const S = (latence, plus = {}) => ({ moyenne: 200, latence, ...plus }), noms = (c) => c.etapes.map((e) => `${e.id}=${e.ms}`).join(' ');
test('les étapes font le total', () => {
  assert.equal(chemin({ moyenne: 100 }), null);
  const c = chemin(S({ image: 14, clic: 18, cpu: 2.5, gpu: 5, chemin: 'direct' }), { souris: 1000, ecran: 250 });
  assert.equal(noms(c), 'souris=0.5 jeu=4 processeur=2.5 carte=5 attente=6.5 ecran=2');
  assert.equal(c.total, 20.5);
  // Ancien relevé, rien d'autre de connu
  assert.equal(noms(chemin(S({ image: 14 }))), 'calcul=5 attente=9');
  // Processeur et carte se chevauchent : jamais plus que le relevé
  assert.equal(noms(chemin(S({ image: 6, cpu: 4, gpu: 8 }))), 'processeur=2 carte=4');
});
test('le conseil le plus utile', () => {
  const t = (l, plus, o) => chemin(S(l, plus), o).conseil?.titre;
  assert.match(t({ image: 30, chemin: 'bureau' }), /plein écran : environ 15 ms/);
  assert.match(t({ image: 25, chemin: 'direct' }, { limite: { genre: 'gpu' } }), /Reflex/);
  assert.match(t({ image: 8, chemin: 'direct' }, {}, { souris: 125, ecran: 144 }), /1000 Hz : environ 3,5 ms/);
  assert.match(t({ image: 17, chemin: 'direct' }, { moyenne: 60 }, { souris: 1000, ecran: 240 }), /240 FPS/);
  assert.equal(t({ image: 7, chemin: 'direct' }, {}, { souris: 1000, ecran: 240 }), undefined);
});
test('largeurs', () => {
  const l = largeurs([{ ms: 0.5 }, { ms: 20 }, { ms: 4 }, { ms: 2 }]);
  assert.ok(Math.abs(l.reduce((a, b) => a + b, 0) - 1) < 1e-9 && Math.min(...l) >= 0.12 - 1e-9 && l[1] > l[2] && l[2] > l[3]);
});
