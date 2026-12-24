import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LECTURES, patient } from '../ui/relance.js';

const jamais = () => new Promise(() => {});

test('une réponse perdue est redemandée, une seule fois si la deuxième arrive', async () => {
  let n = 0, prevenu = 0;
  assert.equal(await patient(() => (n++ ? Promise.resolve('ok') : jamais()), () => prevenu++, [5, 20]), 'ok');
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual([n, prevenu], [2, 1]);
});

test('une réponse normale ou une erreur ne relance rien', async () => {
  let n = 0;
  assert.equal(await patient(() => { n++; return Promise.resolve(3); }, undefined, [5]), 3);
  await assert.rejects(patient(() => { n++; return Promise.reject(new Error('non')); }, undefined, [5]), /non/);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(n, 2);
});

test('la première demande peut encore répondre après la relance', async () => {
  let n = 0;
  assert.equal(await patient(() => (n++ ? jamais() : new Promise((r) => setTimeout(() => r('tard'), 20))), undefined, [5]), 'tard');
});

test('toutes les lectures relancées existent', () => {
  const rust = readFileSync(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8').split('generate_handler![')[1].split(']')[0];
  const l = new Set(rust.split(',').map((x) => x.trim()));
  assert.deepEqual([...LECTURES].filter((c) => !l.has(c)), []);
});
