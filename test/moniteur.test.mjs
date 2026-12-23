import test from 'node:test';
import assert from 'node:assert/strict';
import { POINTS, lire, retenir, tracer } from '../ui/moniteur.js';

const jeu = (fps, nom = 'R6') => ({ nom, fps, depuis_s: 4000 });
test('garde les dernières minutes, repart de zéro à chaque jeu', () => {
  let h = null;
  for (let i = 0; i < 300; i++) h = retenir(h, jeu(100 + i));
  assert.deepEqual([h.fps.length, h.fps.at(-1), h.max], [POINTS, 399, 399]);
  h = retenir(h, jeu(null));
  assert.equal(h.fps.length, POINTS, 'un trou dans la mesure ne vide pas la courbe');
  h = retenir(h, jeu(60, 'Valorant'));
  assert.deepEqual([h.fps, h.max], [[60], 60]);
  assert.deepEqual(retenir(h, null), { cle: null, fps: [], max: 0 });
});
test('textes de l\'écran', () => {
  let h = null;
  for (let i = 0; i < 30; i++) h = retenir(h, jeu(i === 5 ? 90 : 200));
  const pc = { temp_gpu: 84, charge_gpu: 97, charge_cpu: 41.6, memoire_totale: 32 * 2 ** 30, memoire_libre: 1 * 2 ** 30, detail: { cpu: { temp: null, mhz: 4870 }, gpu: { vram_utilisee: 12 * 2 ** 30, vram_totale: 12 * 2 ** 30 } } };
  const x = lire({ jeu: jeu(200), pc, ping: 14 }, h);
  assert.deepEqual([x.duree, x.fps, x.creux, x.gpu.classe], ['1 h 06', 200, 'au plus bas 90', 'chaud']);
  assert.deepEqual([x.cpu.temp, x.cpu.unite], [42, '%'], 'sans température, la charge');
  assert.deepEqual(x.cpu.lignes.map((l) => l[0]), ['Fréquence', 'Mémoire', 'Ping']);
  assert.ok(x.cpu.lignes[1][2] && x.gpu.lignes.find((l) => l[0] === 'Mémoire vidéo')[2], 'mémoires pleines en orange');
});
test('sans jeu ni mesure, rien ne casse', () => {
  const x = lire({ jeu: null, pc: {}, ping: null }, retenir(null, null));
  assert.deepEqual([x.jeu, x.fps, x.gpu.temp, x.cpu.temp, x.gpu.lignes, x.cpu.lignes], [null, null, null, null, [], []]);
  assert.deepEqual(tracer([], 60), { trait: '', fond: '' });
  assert.match(tracer([60, 120], 120).trait, /L1000\.0,10\.0$/);
});
