import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { modules } from '../scripts/precharger.mjs';
import { qr, qrSvg } from '../ui/qr.js';
import { nouvelleCle } from '../ui/telephone.js';

test('QR code : taille selon la longueur, repères en place, trop long refusé', () => {
  assert.deepEqual([1, 14, 15, 26, 42, 62, 84, 106].map((n) => qr('a'.repeat(n)).length), [21, 21, 25, 25, 29, 33, 37, 41]);
  const m = qr('http://192.168.1.23:47653/abcdefghijkmnpqrstuvwxyz/');
  assert.equal(m[0].slice(0, 8).join(''), '11111110');
  assert.equal(m[3].slice(0, 7).join(''), '1011101');
  assert.ok(m.flat().every((x) => x === 0 || x === 1));
  assert.equal(qr('a'.repeat(107)), null);
  assert.equal(qrSvg('a'.repeat(107)), '');
});

test('QR code : dessin relu par une bibliothèque indépendante, inchangé depuis', () => {
  assert.equal(createHash('sha256').update(qr('http://192.168.1.23:47653/abcdefghijkmnpqrstuvwxyz/').flat().join('')).digest('hex').slice(0, 16), 'fedf5f812d3210f0');
});

test('clé : 24 caractères acceptés par le serveur, sans lettre favorisée', () => {
  const l = Array.from({ length: 300 }, () => nouvelleCle());
  assert.ok(l.every((c) => /^[a-zA-Z0-9]{24}$/.test(c)));
  assert.equal(new Set(l).size, 300);
  // Un tirage hors plage est ignoré
  let n = 0;
  assert.equal(nouvelleCle((k) => new Uint8Array(k).fill(n++ ? 0 : 255)), 'a'.repeat(24));
});

test('le téléphone reçoit tous les fichiers dont sa page a besoin', () => {
  const rust = readFileSync(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8');
  for (const f of ['moniteur-fenetre.js', ...modules('moniteur-fenetre.js').liste]) assert.ok(rust.includes(`"${f}" => ("text/javascript"`), `${f} n'est pas envoyé au téléphone (fichier_telephone, main.rs)`);
});
