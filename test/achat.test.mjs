import test from 'node:test';
import assert from 'node:assert/strict';
import { conseilAchat } from '../ui/achat.js';

const p = (genre, fps = 120, o = {}) => ({ jeu: 'R6', duree_s: 1200, moyenne: fps, courbe: Array(20).fill(fps), limite: { genre, gpu: 90, vram: 50, ...o.limite }, ...o.s });
const n = (k, ...a) => Array.from({ length: k }, () => p(...a));

test('pas assez de parties, ou sans mesure', () => {
  assert.deepEqual(conseilAchat(n(3, 'gpu'), { hz: 240 }), { genre: 'attente', reste: 2 });
  assert.equal(conseilAchat(n(9, 'gpu').map((s) => ({ ...s, limite: null }))).reste, 5);
});

test('écran déjà rempli : rien à acheter', () => {
  const r = conseilAchat([...n(9, 'cpu', 240), p('gpu')], { hz: 240 });
  assert.deepEqual([r.genre, r.n, r.sur, r.gratuit], ['rien', 9, 10, true]);
});

test('sans fréquence d\'écran connue, on juge quand même', () => {
  assert.equal(conseilAchat(n(6, 'cpu', 240), {}).genre, 'cpu');
});

test('carte graphique, mémoire vidéo, processeur, barrette seule', () => {
  assert.deepEqual([conseilAchat(n(6, 'gpu'), { hz: 240 })].map((r) => [r.genre, r.gratuit])[0], ['gpu', false]);
  assert.equal(conseilAchat(n(6, 'gpu', 120, { limite: { vram: 99 } }), { hz: 240 }).genre, 'vram');
  assert.equal(conseilAchat(n(6, 'cpu'), { hz: 240, barrettes: 2 }).genre, 'cpu');
  assert.deepEqual([conseilAchat(n(6, 'cpu'), { hz: 240, barrettes: 1 })].map((r) => r.genre)[0], 'ram');
});

test('gratuit d\'abord, et équilibre', () => {
  assert.equal(conseilAchat(n(6, 'plafond'), { hz: 240 }).gratuit, true);
  assert.equal(conseilAchat([...n(4, 'cpu'), ...n(4, 'gpu')], { hz: 240 }).genre, 'equilibre');
});

test('résumé par jeu', () => {
  const r = conseilAchat([...n(6, 'gpu'), ...n(2, 'cpu', 120, { s: { jeu: 'CS2' } })], { hz: 240 });
  assert.deepEqual(r.jeux, [{ jeu: 'R6', genre: 'gpu', n: 6 }, { jeu: 'CS2', genre: 'cpu', n: 2 }]);
});

test('mémoire vive pleine : avant une carte ou un processeur', () => {
  const r = conseilAchat([...n(4, 'gpu', 120, { limite: { ram: 96 } }), ...n(2, 'gpu')], { hz: 240 });
  assert.deepEqual([r.genre, r.n, r.sur, r.gratuit], ['ram-pleine', 4, 6, false]);
  assert.equal(conseilAchat([...n(2, 'gpu', 120, { limite: { ram: 96 } }), ...n(4, 'gpu')], { hz: 240 }).genre, 'gpu');
  assert.equal(conseilAchat(n(6, 'cpu', 240, { limite: { ram: 96 } }), { hz: 240 }).genre, 'rien', 'écran déjà rempli');
});

test('processeur bridé par la chaleur : le refroidir avant de le changer', () => {
  assert.deepEqual([conseilAchat(n(6, 'cpu', 120, { s: { temp_cpu: 95 } }), { hz: 240, barrettes: 1 })].map((r) => [r.genre, r.gratuit])[0], ['cpu-chaud', true]);
  assert.equal(conseilAchat(n(6, 'cpu', 120, { s: { temp_cpu: 80 } }), { hz: 240, barrettes: 2 }).genre, 'cpu');
  assert.equal(conseilAchat(n(6, 'gpu', 120, { s: { temp_cpu: 95 } }), { hz: 240 }).genre, 'gpu', 'il chauffe mais ne limite pas');
});
