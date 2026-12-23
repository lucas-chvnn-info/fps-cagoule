import test from 'node:test';
import assert from 'node:assert/strict';
import { anneeARaconter, resumerAnnee, tableaux, ville } from '../ui/annee.js';

const s = (mois, jour, h, minutes, jeu = 'R6', plus = {}) => ({ jeu, debut: new Date(2026, mois - 1, jour, h).getTime() / 1000, duree_s: minutes * 60, moyenne: 180, ...plus });
const parties = [
  s(11, 12, 20, 60), s(11, 13, 21, 90, 'R6', { moyenne: 240.4, temp_gpu: 71 }), s(11, 14, 2, 30), s(11, 14, 20, 120), s(12, 5, 15, 45, 'Valorant', { moyenne: 410 }),
  s(12, 6, 15, 2, 'Valorant', { moyenne: 900 }), { ...s(3, 1, 20, 600), debut: new Date(2025, 2, 1).getTime() / 1000 },
];

test('l\'année à raconter', () => {
  const a = (...x) => anneeARaconter(new Date(...x));
  assert.deepEqual([a(2026, 11, 9), a(2026, 11, 10), a(2027, 0, 31), a(2027, 1, 1)], [null, 2026, 2026, null]);
});
test('résumé', () => {
  const r = resumerAnnee(parties, 2026);
  assert.deepEqual([r.parties, r.jours.length, r.secondes / 60, r.serie], [6, 5, 347, 3], 'l\'année d\'avant ne compte pas');
  assert.deepEqual(r.jeux.map((j) => [j.nom, j.secondes / 60]), [['R6', 300], ['Valorant', 47]]);
  assert.deepEqual([r.grosJour.secondes / 60, r.grosJour.parties, r.grosJour.date.getDate()], [150, 2, 14]);
  assert.deepEqual(r.record, { fps: 410, jeu: 'Valorant' }, 'une partie de 2 minutes ne fait pas un record');
  assert.deepEqual([r.moment, r.prefere, r.chaude], ['le soir', 'samedi', 71]);
  assert.equal(resumerAnnee(parties.slice(0, 4), 2026), null, 'trop peu de parties');
});
test('la ville', () => {
  const v = ville(resumerAnnee(parties, 2026));
  assert.equal(v.semaines, 8);
  assert.ok(v.tours.every((t) => t.colonne >= 0 && t.colonne < 8 && Number.isInteger(t.colonne) && t.rang >= 0 && t.rang < 7));
  // 14 novembre 2026 : samedi ; 6 décembre : dimanche, dernière colonne
  assert.deepEqual([v.tours[2].rang, v.tours[2].gros, v.tours.at(-1).rang, v.tours.at(-1).colonne], [5, true, 6, 7]);
  const annee = Array.from({ length: 300 }, (_, i) => ({ ...s(1, 2, 20, 30), debut: new Date(2026, 0, 2 + i, 20).getTime() / 1000 }));
  const grande = ville(resumerAnnee(annee, 2026));
  assert.equal(new Set(grande.tours.map((t) => `${t.colonne}-${t.rang}`)).size, 300, 'une place par jour, même au changement d\'heure');
});
test('tableaux', () => {
  const t = tableaux(resumerAnnee(parties, 2026));
  assert.match(t[0].texte, /depuis le 12 novembre/);
  assert.equal(t[1].grand, '5 h');
  assert.equal(t[2].barres.length, 2);
  assert.match(t[3].texte, /samedi 14 novembre, en 2 parties/);
  assert.match(t.at(-2).texte, /3 jours d'affilée/);
  assert.ok(t.at(-1).fin);
  const seul = tableaux(resumerAnnee(parties.slice(0, 4).concat(s(12, 1, 9, 10, 'R6', { moyenne: 0 })), 2026));
  assert.ok(!seul[2].barres);
});
