import test from 'node:test';
import assert from 'node:assert/strict';
import { jugerPlantages } from '../ui/plantages.js';
import { depanner } from '../ui/depanner.js';

const MIDI = new Date(2026, 11, 23, 12).getTime() / 1000, J = 86400;
const ev = (genre, jours, x = {}) => ({ genre, date: MIDI - jours * J, nom: '', module: '', code: '', ...x });
const juger = (l, o = {}) => jugerPlantages(l, { maintenant: MIDI, jeux: [{ nom: 'Valorant', exes: ['VALORANT-Win64-Shipping.exe'] }], ...o });

test('rien dans les journaux : rien à dire', () => assert.deepEqual(juger([]), []));

test('écrans bleus : le code le plus fréquent donne la cause', () => {
  const [c] = juger([ev('bleu', 9, { code: '0x0000001a' }), ev('bleu', 4, { code: '0x00000116' }), ev('bleu', 1, { code: '0x00000116' })]);
  assert.equal(c.titre, '3 écrans bleus en 30 jours');
  assert.match(c.texte, /Le dernier : hier\. Le pilote de la carte graphique/);
  assert.equal(c.action.page, 'pilotes');
  assert.match(juger([ev('bleu', 0, { code: '0x1000007e' })])[0].texte, /aujourd'hui\. Un pilote/);
  assert.match(juger([ev('bleu', 0, { code: '0x000000ab' })])[0].texte, /Code 0xAB/);
});

test('jeu : dès la première fois, avec la bonne explication', () => {
  const p = (module) => juger([ev('programme', 2, { nom: 'valorant-win64-shipping.exe', module })])[0];
  assert.equal(p('nvwgf2umx.dll').titre, 'Valorant s\'est fermé tout seul une fois');
  assert.match(p('nvwgf2umx.dll').texte, /il y a 2 jours\. .*pilote graphique/);
  assert.match(p('DiscordHook64.dll').texte, /Discord/);
  assert.match(p('VALORANT-Win64-Shipping.exe').texte, /vérifier ses fichiers/);
  assert.ok(p('VCRUNTIME140.dll').sur);
});

test('autres programmes : seulement si ça se répète, après les jeux', () => {
  const autre = (n) => Array.from({ length: n }, (_, i) => ev('programme', 5 - i, { nom: 'Truc.exe', module: 'truc.dll' }));
  assert.deepEqual(juger(autre(2)), []);
  const l = juger([...autre(4), ev('fige', 1, { nom: 'VALORANT-Win64-Shipping.exe' })]);
  assert.deepEqual(l.map((c) => c.titre), ['Valorant s\'est figé une fois', 'Truc.exe s\'est fermé tout seul 4 fois']);
  assert.equal(l[1].sur, false);
});

test('le plus grave d\'abord, et relié à « J\'ai un problème »', () => {
  const plantages = [ev('coupure', 6), ev('pilote', 5, { nom: 'nvlddmkm' }), ev('materiel', 4), ev('disque', 3), ev('force', 2)];
  const l = juger(plantages);
  assert.deepEqual(l.map((c) => c.titre.split(' ').slice(0, 3).join(' ')), ['Un disque a', 'Ton matériel signale', 'Le pilote graphique', 'Ton PC s\'est']);
  assert.equal(depanner('plante', { plantages: { evenements: plantages, jeux: [] } }).causes.length, 5);
  assert.deepEqual(depanner('plante', {}).causes.map((c) => c.action.cible), ['#reparer']);
});
