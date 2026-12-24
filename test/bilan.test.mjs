import test from 'node:test';
import assert from 'node:assert/strict';
import { resumerPartie, premiereDepuis } from '../ui/bilan.js';
const p = (x = {}) => ({ jeu: 'R6', duree_s: 1800, moyenne: 200, courbe: Array(60).fill(200), pas_s: 30, ...x });

test('partie sans souci, avec et sans habitude', () => {
  assert.deepEqual(resumerPartie(p()), { fps: 200, ecart: null, mot: null, alerte: false, conseil: 'Rien à signaler, ton PC a bien tourné.' });
  assert.equal(resumerPartie(p(), 160).ecart, 25);
  assert.match(resumerPartie(p(), 250).conseil, /Moins de FPS/);
});
test('le plus gênant passe d\'abord', () => {
  const x = p({ limite: { genre: 'chaleur', vram: 99 }, connexion: { genre: 'maison' }, fond: [{ nom: 'chrome.exe', cpu: 6 }] });
  assert.match(resumerPartie(x).conseil, /chaleur/);
  assert.match(resumerPartie({ ...x, limite: { genre: 'gpu', vram: 99 } }).conseil, /textures/);
  assert.match(resumerPartie({ ...x, limite: null }).conseil, /box/);
  assert.equal(resumerPartie({ ...x, limite: null, connexion: null }).conseil, 'Google Chrome prenait 6,0 % de ton processeur.');
});
test('saccades : le mot, et le rythme régulier seulement si ça gêne', () => {
  const r = resumerPartie(p({ saccades: { nombre: 90, pires: [], rythme: 32 } }));
  assert.deepEqual([r.mot, r.alerte], ['Saccadé', true]);
  assert.match(r.conseil, /toutes les 32 s/);
  assert.match(resumerPartie(p({ saccades: { nombre: 3, pires: [], rythme: 32 } })).conseil, /Rien à signaler/);
});

test('plantage : la cause passe avant tout le reste', () => {
  const r = resumerPartie(p({ plantage: { fige: false, module: 'nvwgf2umx.dll' }, limite: { genre: 'chaleur' } }));
  assert.deepEqual([r.mot, r.alerte, r.plante], ['A planté', true, true]);
  assert.match(r.conseil, /dernier pilote graphique/);
  const f = resumerPartie(p({ plantage: { fige: true, module: '' } }));
  assert.equal(f.mot, 'S\'est figé');
  assert.match(f.conseil, /vérifier ses fichiers/);
});

test('mémoire vive pleine pendant la partie', () => {
  assert.match(resumerPartie(p({ limite: { genre: 'gpu', vram: 60, ram: 96 } })).conseil, /Mémoire vive pleine/);
  assert.doesNotMatch(resumerPartie(p({ limite: { genre: 'gpu', vram: 60, ram: 80 } })).conseil, /Mémoire vive/);
  assert.match(resumerPartie(p({ limite: { genre: 'gpu', vram: 99, ram: 96 } })).conseil, /textures/, 'la mémoire vidéo d\'abord');
});

test('première partie depuis une mise à jour', () => {
  const l = [{ jeu: 'A', debut: 1, pilote: '590', maj_jeu: 5 }, { jeu: 'B', debut: 3, pilote: '580', maj_jeu: 9 }, { jeu: 'A', debut: 2, pilote: '591', maj_jeu: 5 }];
  assert.equal(premiereDepuis({ jeu: 'A', debut: 4, pilote: '591', maj_jeu: 5 }, l), null);
  assert.match(premiereDepuis({ jeu: 'A', debut: 4, pilote: '592', maj_jeu: 5 }, l), /pilote graphique \(592\)/);
  assert.equal(premiereDepuis({ jeu: 'A', debut: 4, pilote: '591', maj_jeu: 6 }, l), 'la mise à jour du jeu');
  assert.equal(premiereDepuis({ jeu: 'C', debut: 4, pilote: '1' }, l), null);
});
test('un pilote bloque le processeur : dit en fin de partie', () => {
  const pilotes = { secondes: 20, pilotes: [{ nom: 'ndis.sys', passages: 9, total_us: 9, max_us: 3000, longs: 9, tres_longs: 9 }] };
  assert.match(resumerPartie({ moyenne: 100, pilotes }).conseil, /Réseau de Windows bloque ton processeur/);
});
