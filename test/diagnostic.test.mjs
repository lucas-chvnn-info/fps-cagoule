import test from 'node:test';
import assert from 'node:assert/strict';
import { lignesSuivi, masquer, rediger, suivre } from '../ui/diagnostic.js';

test('rien de personnel dans le texte', () => {
  assert.equal(masquer('C:\\Users\\Jean Paul\\AppData\\x.ini introuvable'), 'C:\\Users\\<moi>\\AppData\\x.ini introuvable');
  assert.equal(masquer('va sur http://192.168.1.12:47653/abcDEF123/ vite'), 'va sur <adresse> vite');
  assert.equal(masquer('ping 10.0.0.1, moi@exemple.ch'), 'ping <ip>, <mail>');
  assert.equal(masquer('pilote 32.0.15.9144, version 0.85.0'), 'pilote 32.0.15.9144, version 0.85.0');
});
test('suit les commandes : erreurs, lenteurs, sans réponse', async () => {
  let t = 0, gardees = 0;
  const j = suivre(() => t, [], () => gardees++);
  const invoke = j.envelopper((c, a) => (c === 'rate' ? Promise.reject(new Error('non')) : c === 'jamais' ? new Promise(() => {}) : Promise.resolve(a.x)));
  assert.equal(await invoke('ok', { x: 3 }), 3);
  await assert.rejects(invoke('rate')); await assert.rejects(invoke('rate'));
  const lente = invoke('lente', { x: 1 }); t = 5000; await lente;
  invoke('jamais'); t = 30000;
  assert.deepEqual([j.erreurs.length, j.erreurs[0].fois, gardees], [1, 2, 2]);
  assert.deepEqual([j.lentes(), j.perdues()], [[['lente', 5000]], [['jamais', 25000]]]);
  const texte = rediger(lignesSuivi(j));
  assert.match(texte, /## Erreurs\n- .*rate : non \(2 fois\)/); assert.match(texte, /jamais depuis 25,0 s/); assert.match(texte, /lente : 5,0 s/);
});
test('les plus vieilles erreurs laissent la place', () => {
  const j = suivre(() => 0, Array.from({ length: 40 }, (_, i) => ({ t: 0, texte: `e${i}`, fois: 1 })));
  j.noter('x', 'nouvelle');
  assert.deepEqual([j.erreurs.length, j.erreurs[0].texte, j.erreurs.at(-1).texte], [40, 'e1', 'x : nouvelle']);
});
