import test from 'node:test';
import assert from 'node:assert/strict';
import { DUREE, ESSAIS, bilan, creerPartie, ecart, noter } from '../ui/visee.js';
import { cmParTour, JEUX_SENSI } from '../ui/souris.js';

const suite = (graine = 7) => () => (graine = (graine * 16807) % 2147483647) / 2147483647;

test('cibles : toujours trois, espacées, et une touchée est remplacée', () => {
  const p = creerPartie('cibles', suite());
  for (let i = 0; i < 60; i++) {
    assert.equal(p.cibles.length, 3);
    for (const a of p.cibles) for (const b of p.cibles) if (a !== b) assert.ok(ecart(a.lieu, b.lieu) > 5);
    const c = p.cibles[i % 3];
    p.visee = [...c.lieu];
    assert.equal(p.tirer((i + 1) * 400).touche, c);
    assert.ok(!p.cibles.includes(c));
  }
  assert.equal(p.avancer(DUREE - 1), null);
  assert.equal(p.avancer(DUREE), 'fin');
  assert.deepEqual(p.tirer(DUREE + 5), {}, 'plus rien ne compte après la fin');
  const b = bilan(p);
  assert.deepEqual([b.score, b.lignes[0][1], b.lignes[1][1]], [60, '100 %', '400 ms']);
});

// Joueur qui vise à côté : `erreur` en degrés, le long du trajet
function joueur(erreur) {
  const p = creerPartie('cibles', suite(11));
  for (let i = 0; i < 20; i++) {
    const c = p.cibles[0], t = [c.lieu[0] - p.depart[0], c.lieu[1] - p.depart[1]], l = Math.hypot(...t);
    p.visee = [c.lieu[0] + (t[0] / l) * erreur, c.lieu[1] + (t[1] / l) * erreur];
    assert.ok(p.tirer(i * 1000 + 400).rate);
    p.visee = [...c.lieu];
    assert.ok(p.tirer(i * 1000 + 700).touche);
  }
  return bilan(p).conseil;
}
test('conseil de sensibilité', () => {
  assert.match(joueur(3.5), /dépasses.*plus basse/);
  assert.match(joueur(-3.5), /avant la cible.*plus haute/);
});

test('réflexes : trop tôt ne compte pas, cinq essais', () => {
  const p = creerPartie('reflexes', suite());
  assert.ok(p.tirer(100).tropTot);
  let t = 100;
  for (let i = 0; i < ESSAIS; i++) {
    while (p.avancer(t) !== 'cible') t += 1;
    t += 200;
    assert.ok(p.tirer(t).touche);
  }
  assert.ok(p.fini);
  const b = bilan(p);
  assert.deepEqual([b.score, b.unite, b.lignes[1][1]], [200, 'ms', '1']);
});

test('un tour complet correspond à la sensibilité du jeu', () => {
  const p = creerPartie('cibles', suite()), pas = JEUX_SENSI.r6[1] * 10, points = (cmParTour('r6', 10, 800) / 2.54) * 800;
  p.bouger(points / 8, 0, pas);
  assert.ok(Math.abs(p.visee[0] - 45) < 0.01);
  p.bouger(0, 1e6, pas);
  assert.equal(p.visee[1], -60, 'la vue ne se retourne pas');
});

test('historique et record', () => {
  let r = noter(null, { mode: 'cibles', score: 40 });
  assert.equal(r.record, false, 'le premier score n\'est pas un record');
  r = noter(r.histoire, { mode: 'cibles', score: 45 });
  assert.ok(r.record);
  assert.equal(noter(r.histoire, { mode: 'cibles', score: 45 }).record, false);
  r = noter({ reflexes: [250] }, { mode: 'reflexes', score: 230 });
  assert.ok(r.record, 'en réflexes, le plus petit gagne');
  for (let i = 0; i < 50; i++) r = noter(r.histoire, { mode: 'cibles', score: i });
  assert.equal(r.histoire.cibles.length, 30);
});
