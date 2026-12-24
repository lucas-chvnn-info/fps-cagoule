import test from 'node:test';
import assert from 'node:assert/strict';
import { creerSouvenirs } from '../ui/souvenir.js';

const faux = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m }; };

test('le souvenir d\'abord, puis la réponse seulement si elle a changé', async () => {
  const st = faux(), vus = [], montrer = (v, frais) => vus.push([v, frais]);
  await creerSouvenirs(st, '1').dabord('a', async () => [1], montrer);
  assert.deepEqual(vus, [[[1], true]]);
  const s = creerSouvenirs(st, '1');
  vus.length = 0;
  await s.dabord('a', async () => [1], montrer);
  assert.deepEqual(vus, [[[1], false]]);
  await s.dabord('a', async () => [2], montrer);
  assert.deepEqual(vus.at(-1), [[2], true]);
  await s.dabord('a', async () => [2], montrer, false);
  assert.equal(vus.length, 3);
});
test('une autre version, un souvenir abîmé ou un disque plein ne bloquent rien', async () => {
  const st = faux(), vus = [];
  creerSouvenirs(st, '1').garder('a', [1]);
  assert.equal(creerSouvenirs(st, '2').lire('a'), null);
  st.m.set('su:b', '{oups');
  assert.equal(creerSouvenirs(st, '1').lire('b'), null);
  st.setItem = () => { throw new Error('plein'); };
  await creerSouvenirs(st, '1').dabord('a', async () => [3], (v) => { if (v[0] === 1) throw new Error('ancienne forme'); vus.push(v); });
  assert.deepEqual(vus, [[3]]);
});
test('une réponse en retard n\'écrase pas la plus récente, et une erreur garde le souvenir à l\'écran', async () => {
  const s = creerSouvenirs(faux(), '1'), vus = [];
  let lente;
  const p1 = s.dabord('a', () => new Promise((r) => (lente = r)), (v) => vus.push(v));
  await s.dabord('a', async () => 'neuve', (v) => vus.push(v));
  lente('vieille');
  await p1;
  assert.deepEqual(vus, ['neuve']);
  await assert.rejects(s.dabord('a', async () => { throw new Error('non'); }, (v) => vus.push(v)));
  assert.deepEqual(vus, ['neuve']);
});
