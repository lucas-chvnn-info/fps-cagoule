import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Demande de l'utilisateur, répétée : rien ne grossit sous la souris. Apparaître à sa taille normale (scale(1)) reste permis.
test('aucun zoom au survol', () => {
  const ui = new URL('../ui/', import.meta.url), fautes = [];
  for (const f of readdirSync(ui).filter((x) => /\.(css|html)$/.test(x))) {
    const texte = readFileSync(new URL(f, ui), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selecteur, corps] of texte.matchAll(/([^{}]*:hover[^{}]*)\{([^{}]*)\}/g)) {
      const zoom = [...corps.matchAll(/scale(?:3d|X|Y)?\(\s*([\d.]+)/g)].some((m) => Number(m[1]) > 1) || /(^|[;\s])(zoom|scale)\s*:/.test(corps) || /background-size\s*:\s*1[0-9]{2}%/.test(corps);
      if (zoom) fautes.push(`${f} : ${selecteur.trim()}`);
    }
  }
  assert.deepEqual(fautes, []);
});
