import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { faces, relief } from '../ui/carte3d.js';

const dossier = new URL('../ui/cartes/', import.meta.url);
const maps = readdirSync(dossier).filter((f) => f.endsWith('.json'));

test('maps 3D : images présentes, étages du bas vers le haut, un seul rez-de-chaussée', () => {
  assert.ok(maps.length >= 14);
  for (const f of maps) {
    const m = JSON.parse(readFileSync(new URL(f, dossier)));
    assert.equal(m.v, 3, f);
    for (const img of [m.exterieur, ...m.niveaux.map((n) => n.img)]) assert.ok(existsSync(new URL(img, dossier)), `${f} : ${img}`);
    assert.equal(m.niveaux.filter((n) => n.rdc).length, 1, f);
    m.niveaux.forEach((n, i) => i && assert.ok(n.z > m.niveaux[i - 1].z, f));
    assert.equal(m.terrain.z.length, m.terrain.l * m.terrain.h, f);
    assert.ok(m.zone.length === 4 && m.zone.every(Number.isFinite), f);
  }
});

test('maps 3D : un mur plein ne donne que son contour et son dessus', () => {
  const l = 6, h = 5, m = new Uint8Array(l * h);
  for (let y = 1; y < 4; y++) for (let x = 1; x < 5; x++) m[y * l + x] = 1;
  const plein = faces(m, l, h);
  assert.equal(plein.length % 24, 0);
  assert.ok(plein.length / 24 <= 4 + 3);
  assert.ok(Array.from(plein).every(Number.isFinite));
  assert.equal(faces(new Uint8Array(l * h), l, h).length, 0);
});

test('maps 3D : le terrain passe par les hauteurs données', () => {
  const g = relief({ l: 2, h: 2, pas: 10, z: [0, 10, 20, 30] }, [0, 0, 10, 10]);
  const hauteurs = Array.from(g).filter((_, i) => i % 3 === 2);
  assert.equal(g.length % 9, 0);
  assert.ok(Math.min(...hauteurs) >= -0.001 && Math.max(...hauteurs) <= 3.001);
});
