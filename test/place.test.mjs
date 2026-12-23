import test from 'node:test';
import assert from 'node:assert/strict';
import { chemin, contenu, decrire, grosFichiers, paver } from '../ui/place.js';

test('noms clairs et chemin Windows', () => {
  assert.equal(decrire('Program Files (x86)').titre, 'Programmes 32 bits');
  assert.match(decrire('hiberfil.sys').conseil, /veille prolongée/);
  assert.deepEqual(decrire('Riot Games'), { titre: 'Riot Games', conseil: '' });
  assert.equal(chemin([{ nom: 'C:\\' }]), 'C:\\');
  assert.equal(chemin([{ nom: 'C:\\' }, { nom: 'Users' }, { nom: 'a' }]), 'C:\\Users\\a');
});
test('le reste complète toujours le dossier', () => {
  const l = contenu({ octets: 100, dedans: [{ nom: 'a', octets: 60, dedans: [{ nom: 'b', octets: 50 }] }, { nom: 'c.iso', octets: 30, fichier: true }] });
  assert.deepEqual(l.map((x) => [x.titre, x.octets, x.entrer]), [['a', 60, true], ['c.iso', 30, false], ['Le reste', 10, false]]);
  assert.deepEqual(contenu({ octets: 5 }).map((x) => x.titre), ['Petits fichiers']);
});
test('les blocs remplissent la zone sans se chevaucher', () => {
  for (const n of [1, 2, 7, 19]) {
    const e = Array.from({ length: n }, (_, i) => ({ octets: 1000 / (i + 1) })), r = paver(e, 12, 8);
    assert.equal(r.length, n);
    assert.ok(Math.abs(r.reduce((t, b) => t + b.l * b.p, 0) - 96) < 1e-6);
    for (const [i, a] of r.entries()) {
      assert.ok(Math.abs(a.x) + a.l / 2 < 6 + 1e-6 && Math.abs(a.y) + a.p / 2 < 4 + 1e-6);
      for (const b of r.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= (a.l + b.l) / 2 - 1e-6 || Math.abs(a.y - b.y) >= (a.p + b.p) / 2 - 1e-6, `${n} blocs`);
    }
  }
});
test('gros fichiers : les tiens seulement, du plus lourd au plus léger', () => {
  const d = (nom, dedans) => ({ nom, octets: 0, dedans }), f = (nom, mo) => ({ nom, octets: mo * 1e6, fichier: true });
  const disque = d('C:\\', [
    f('pagefile.sys', 9000), f('vieux.iso', 5000),
    d('Windows', [f('gros.iso', 8000)]), d('Program Files', [d('X', [f('intro.mp4', 700)])]), d('SteamLibrary', [f('film.mp4', 900)]),
    d('Jeux', [d('Mon jeu', [f('jeu.exe', 300), d('films', [f('fin.mp4', 800)])])]),
    d('Users', [d('lucas', [d('AppData', [f('cache.zip', 400)]), d('Downloads', [f('Setup.exe', 250), f('petit.zip', 20), f('notes.pak', 900), d('mod', [f('outil.exe', 120), f('mod.7z', 600)])]), d('Videos', [f('clip.mp4', 1500)])])]),
  ]);
  assert.deepEqual(grosFichiers(disque).map((x) => [x.titre, x.genre, x.ou]), [['vieux.iso', 'Image disque', 'À la racine'], ['clip.mp4', 'Vidéo', 'Vidéos'], ['mod.7z', 'Archive', 'mod'], ['Setup.exe', 'Installateur', 'Téléchargements'], ['outil.exe', 'Installateur', 'mod']]);
  assert.equal(grosFichiers(disque)[1].chemin, 'C:\\Users\\lucas\\Videos\\clip.mp4');
  assert.equal(grosFichiers(disque, 100e6, 2).length, 2);
  assert.deepEqual(grosFichiers({ nom: 'D:\\', octets: 1 }), []);
});
