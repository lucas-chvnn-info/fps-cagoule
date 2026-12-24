import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mauvaises, reparees, conseilAstuces, astucesPour } from '../ui/astuces.js';
import { evaluer } from '../ui/evaluer.js';
import { depanner } from '../ui/depanner.js';
import { etapes } from '../ui/temps.js';

const DEFS = JSON.parse(fs.readFileSync(new URL('../src-tauri/src/astuces.json', import.meta.url)));
const t = (id, o = {}) => ({ ...DEFS.find((d) => d.id === `astuce-${id}`), actif: false, disponible: true, annulable: false, attente: null, ...o });

test('triées par gêne, sans les réparées ni celles qui attendent un redémarrage', () => {
  const l = [t('ipv6'), t('trim', { actif: true, annulable: true }), t('horloge'), t('tick', { attente: 'activation', annulable: true })];
  assert.deepEqual(mauvaises(l).map((x) => x.id), ['astuce-horloge', 'astuce-ipv6']);
  assert.deepEqual(reparees(l).map((x) => x.id), ['astuce-trim', 'astuce-tick']);
  assert.deepEqual([mauvaises(null), conseilAstuces([])], [[], null]);
});
test('conseil de l\'accueil', () => {
  assert.equal(conseilAstuces([t('horloge')]).titre, 'Horloge lente forcée (HPET)');
  const c = conseilAstuces([t('ipv6'), t('echange')]);
  assert.deepEqual([c.n, c.gravite], [2, 'haute']);
  const p = evaluer({}, { extra: { astuces: c } }).problemes.find((x) => x.id === 'astuces');
  assert.deepEqual([p.correctif, p.gravite], ['astuces', 'haute']);
});
test('« J\'ai un problème » : la bonne astuce pour le bon symptôme', () => {
  const l = [t('debit'), t('horloge'), t('echange')], id = (s) => astucesPour(s, l).map((x) => x.id);
  assert.deepEqual([id('lag'), id('fps'), id('plante'), id('chaleur')], [['astuce-debit'], ['astuce-horloge'], ['astuce-echange'], []]);
  const c = depanner('saccades', { astuces: l }).causes[0];
  assert.deepEqual([c.sur, c.action.correctif], [true, 'astuces']);
});
test('les réparations ne comptent pas dans « Remonter le temps »', () => {
  assert.deepEqual(etapes([{ date: 1e9, genre: 'reparations', ids: ['astuce-trim'] }], [], []), []);
});
test('chaque astuce est courte et sans jargon inutile', () => {
  for (const d of DEFS) assert.ok(d.titre.length <= 45 && d.description.length <= 160, d.id);
});
