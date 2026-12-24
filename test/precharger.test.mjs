import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { bloc, modules } from '../scripts/precharger.mjs';

test('index.html demande tous les modules d\'avance (sinon : node scripts/precharger.mjs)', () => {
  const page = readFileSync(new URL('../ui/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  assert.ok(page.includes(bloc()));
  for (const f of modules().liste) assert.ok(existsSync(new URL(`../ui/${f}`, import.meta.url)), f);
});
