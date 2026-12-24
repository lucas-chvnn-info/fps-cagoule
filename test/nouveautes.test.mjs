import test from 'node:test';
import assert from 'node:assert/strict';
import { nouveautesManquees, trierNouveautes } from '../ui/nouveautes.js';

const toutes = { '0.40.0': [{ titre: 'd' }], '0.39.0': [{ titre: 'c' }], '0.38.0': [{ titre: 'a' }, { titre: 'b' }] };
const titres = (vue, actuelle) => nouveautesManquees(toutes, vue, actuelle).map((e) => e.titre).join('');

test('toutes les versions sautées, dans l\'ordre', () => {
  assert.equal(titres('0.37.0', '0.39.0'), 'abc');
  assert.equal(titres('0.38.0', '0.40.0'), 'cd');
  assert.equal(nouveautesManquees(toutes, '0.37.0', '0.39.0')[0].version, '0.38.0');
});

test('rien à revoir, version sans nouveautés, version inconnue', () => {
  assert.equal(titres('0.39.0', '0.39.0'), '');
  assert.equal(titres('0.38.0', '0.38.1'), '');
  assert.equal(titres(null, '0.39.0'), 'c');
  // Retour à une version plus ancienne
  assert.equal(titres('0.40.0', '0.38.0'), '');
});
test('résumé : les marquées d\'abord, sinon les plus récentes, rien de perdu', () => {
  const l = ['a', 'b', 'c', 'd', 'e'].map((titre) => ({ titre, grande: titre === 'b' })), t = (x) => x.map((e) => e.titre).join('');
  const r = trierNouveautes(l);
  assert.equal(t(r.grandes), 'b');
  assert.equal(t(r.autres), 'edca');
  assert.equal(t(trierNouveautes(l.map((e) => ({ ...e, grande: true, premiere: e.titre === 'a' })), 3).grandes), 'aed');
  assert.equal(t(trierNouveautes(l.map((e) => ({ titre: e.titre }))).grandes), 'edc');
  assert.equal(t(trierNouveautes(l.map((e) => ({ ...e, grande: true })), 2).autres), 'cba');
  // Grand saut : les changements importants passent devant les plus récents
  const g = 'abcdefgh'.split('').map((titre) => ({ titre, grande: true, phare: titre === 'b' }));
  assert.equal(t(trierNouveautes(g, 3).grandes), 'bhg');
  assert.equal(t(trierNouveautes(g, 4).grandes), 'hgfe', 'petit saut : simplement les plus récentes');
});
test('textes des nouveautés complets', async () => {
  const { NOUVEAUTES, ICONES } = await import('../ui/nouveautes-textes.js');
  for (const [version, l] of Object.entries(NOUVEAUTES)) for (const e of l) assert.ok(ICONES[e.icone] && e.titre && e.texte, `${version} : ${e.titre}`);
  const { version } = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../package.json', import.meta.url)));
  assert.ok(nouveautesManquees(NOUVEAUTES, '0.0.1', version).length > 50);
});
