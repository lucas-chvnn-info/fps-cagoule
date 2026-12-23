import test from 'node:test';
import assert from 'node:assert/strict';
import { PREFIXE, comparerPc, ecrire, fpsParJeu, lire } from '../ui/duel.js';

const moi = { nom: 'Zoé 🎮', lignes: [['Processeur', 'Ryzen 7 7800X3D']], bench: { cpu_un: 1000, cpu_tous: 1500, gpu: 1800.4, ram: 900, disque: 1200 }, fps: { 'Rainbow Six Siege': 230 },
  materiel: { barrettes: 2, nvme: 1, sata: 0, gpu: { nom: 'RTX', ventilos: 3 }, portable: false, config: { froid: 'aio', radiateur: 360, place: 'dessus', avant: 3, dessus: 0, arriere: 1, boitier: 'blanc', lumiere: 'violet', couleur: [9, 9, 9] } } };
const coder = (o) => PREFIXE + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))));
test('aller et retour, même coupé par des retours à la ligne', () => {
  const d = lire(ecrire(moi).replace(/(.{60})/g, '$1\n'));
  assert.deepEqual([d.nom, d.lignes, d.bench.gpu, d.fps], ['Zoé 🎮', moi.lignes, 1800, moi.fps]);
  assert.deepEqual([d.materiel.config.froid, d.materiel.config.boitier, d.materiel.config.couleur, d.materiel.gpu], ['aio', 'blanc', [0.62, 0.4, 1], { ventilos: 3 }]);
});
test('un code trafiqué ne passe pas', () => {
  assert.throws(() => lire('bonjour'), /pas un code de duel/);
  assert.throws(() => lire('FPSC1-abc'), /code de réglages/);
  assert.throws(() => lire(PREFIXE + '%%%'), /incomplet/);
  assert.throws(() => lire(coder(null)), /incomplet/);
  assert.throws(() => lire(PREFIXE + 'A'.repeat(9000)), /incomplet/);
  const d = lire(coder({ n: 'x'.repeat(500) + '\u202e', l: [['a', { b: 1 }], 'non', ['CPU', 'i7\u0000']], b: { gpu: 1e99, ram: '5', cpu_un: 10 }, f: { A: -1, B: 100, C: 'x' }, m: { barrettes: 9999, gpu: { ventilos: 1e9 }, portable: 'oui', config: { avant: 50, lumiere: '__proto__' } } }));
  assert.deepEqual([d.nom.length, d.lignes, d.bench.gpu, d.bench.ram, d.bench.cpu_un, d.fps], [20, [['CPU', 'i7']], null, null, 10, { B: 100 }]);
  assert.deepEqual([d.materiel.barrettes, d.materiel.gpu.ventilos, d.materiel.portable, d.materiel.config.avant, d.materiel.config.lumiere], [2, 2, false, 3, 'bleu']);
});
test('les manches : seulement ce que les deux ont, égalité sous 3 %', () => {
  const lui = { ...moi, nom: 'Max', bench: { ...moi.bench, gpu: 1200, ram: 910, disque: null }, fps: { 'rainbow six siege': 300, Autre: 50 } };
  const r = comparerPc(moi, lui);
  assert.deepEqual(r.manches.map((m) => [m.nom, m.gagne]), [['Processeur, 1 cœur', null], ['Processeur, tous les cœurs', null], ['Carte graphique', 'a'], ['Mémoire', null], ['Rainbow Six Siege', 'b']]);
  assert.deepEqual([r.a, r.b, r.titre], [1, 1, 'Égalité']);
  assert.equal(comparerPc(moi, { ...lui, bench: null, fps: {} }).titre, 'Rien à comparer');
  assert.equal(comparerPc({ ...moi, fps: {} }, { ...lui, bench: { gpu: 5000 } }).titre, 'Le PC de Max gagne');
});
test('FPS par jeu : vraies parties seulement', () => {
  assert.deepEqual(fpsParJeu([{ jeu: 'A', moyenne: 100, duree_s: 600 }, { jeu: 'A', moyenne: 200, duree_s: 600 }, { jeu: 'B', moyenne: 90, duree_s: 20 }, { jeu: 'C', moyenne: 0, duree_s: 900 }]), { A: 150 });
});
