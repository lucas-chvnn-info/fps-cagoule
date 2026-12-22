import test from 'node:test';
import assert from 'node:assert/strict';
import { momentsCles } from '../ui/moments.js';

const joueurs = [['moi', 0], ['ami', 0], ['x', 1], ['y', 1], ['z', 1]].map(([pseudo, equipe]) => ({ pseudo, equipe }));
const m = (t, tueur, victime) => ({ t, tueur, victime });
const vue = (morts, plus = {}) => ({ moi: 'moi', gagnee: true, joueurs, morts, chrono: [[0, 45], [45, 180]], ...plus });

test('moments : clutch gagné, multi-kill et vengeance', () => {
  const l = momentsCles(vue([m(50, 'y', 'ami'), m(55, 'moi', 'y'), m(70, 'moi', 'x'), m(80, 'moi', 'z')]));
  assert.deepEqual(l.map((x) => x.genre), ['clutch', 'premier', 'multi', 'venge'].sort((a, b) => l.findIndex((x) => x.genre === a) - l.findIndex((x) => x.genre === b)));
  assert.equal(l.find((x) => x.genre === 'clutch').titre, '1 contre 3 gagné : Toi');
  assert.equal(l.find((x) => x.genre === 'multi').titre, '3 kills : Toi');
  assert.ok(l.every((x, i) => !i || x.t >= l[i - 1].t));
});
test('moments : mort vengée ou non, désamorceur, tir allié ignoré', () => {
  assert.equal(momentsCles(vue([m(50, 'x', 'moi'), m(58, 'ami', 'x')])).find((x) => x.genre === 'mort').titre, 'Ta mort, vengée par ami');
  assert.equal(momentsCles(vue([m(50, 'x', 'moi'), m(62, 'ami', 'x')])).find((x) => x.genre === 'mort').titre, 'Ta mort');
  assert.ok(!momentsCles(vue([m(50, 'ami', 'moi')])).some((x) => x.genre === 'premier'));
  assert.equal(momentsCles(vue([], { chrono: [[0, 45], [45, 180], [120, 45]] }))[0].t, 120);
});
test('moments : jamais plus que demandé, rien sans mort', () => {
  assert.deepEqual(momentsCles(vue([])), []);
  assert.equal(momentsCles(vue([m(50, 'y', 'ami'), m(55, 'moi', 'y'), m(70, 'moi', 'x'), m(80, 'z', 'moi')]), 2).length, 2);
});
