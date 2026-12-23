import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ETAPES, placerBulle } from '../ui/visite.js';

const f = { l: 1200, h: 700 }, b = { l: 300, h: 140 };

test('bulle à droite, sinon dessous, sinon dessus, jamais hors de la fenêtre', () => {
  assert.deepEqual(placerBulle({ x: 10, y: 300, l: 60, h: 60 }, b, f), { x: 88, y: 260 });
  assert.deepEqual(placerBulle({ x: 1000, y: 20, l: 150, h: 40 }, b, f), { x: 888, y: 78 });
  assert.deepEqual(placerBulle({ x: 1000, y: 600, l: 150, h: 40 }, b, f), { x: 888, y: 442 });
  assert.equal(placerBulle({ x: 10, y: 0, l: 60, h: 40 }, b, f).y, 12);
});
test('chaque étape montre un élément qui existe', () => {
  const html = readFileSync(new URL('../ui/index.html', import.meta.url), 'utf8');
  for (const { cible } of ETAPES) {
    const m = cible.match(/#([\w-]+)$/) ? `id="${cible.slice(1)}"` : cible.match(/\[(.+)\]/)[1];
    assert.ok(html.includes(m), cible);
  }
});
