import test from 'node:test';
import assert from 'node:assert/strict';
import { duree, FAMILLES, famille, juger, nomPilote } from '../ui/coupures.js';
import { alerte, hauteur, RANGS } from '../ui/coupures3d.js';

const P = (nom, max_us, longs = 0, tres_longs = 0) => ({ nom, passages: 100, total_us: 500, max_us, longs, tres_longs });
test('chaque pilote dans sa famille', () => {
  for (const [f, n] of [['nvlddmkm.sys', 0], ['amdkmdag.sys', 0], ['ndis.sys', 1], ['Netwtw14.sys', 1], ['rt640x64.sys', 1], ['rtkvhd64.sys', 2], ['hdaudbus.sys', 2], ['nvhda64v.sys', 2], ['usbxhci.sys', 3], ['storport.sys', 4], ['iastorvd.sys', 4], ['ntoskrnl.exe', 5], ['acpi.sys', 5], ['inconnu.sys', 5]]) assert.equal(famille(f), n, f);
  assert.equal(FAMILLES.length, RANGS);
  assert.equal(nomPilote('nvlddmkm.sys'), 'Pilote NVIDIA');
  assert.equal(nomPilote('rtkvhd64.sys'), 'Pilote son');
  assert.equal(nomPilote('truc.sys'), 'truc.sys');
});
test('verdicts', () => {
  assert.equal(juger({ secondes: 15, pilotes: [P('ndis.sys', 180), P('ntoskrnl.exe', 90)] }).etat, 'ok');
  const m = juger({ secondes: 15, pilotes: [P('ndis.sys', 2350, 14, 6)] }, 144);
  assert.equal(m.etat, 'mauvais');
  assert.match(m.titre, /Réseau de Windows bloque/);
  assert.match(m.texte, /2,4 ms.*14 blocages.*144 Hz.*6,9 ms.*câble/);
  assert.equal(m.page, 'pilotes');
  assert.equal(juger({ secondes: 15, pilotes: [P('nvlddmkm.sys', 1100, 1, 1)] }).etat, 'moyen');
  // Le plus gênant passe devant un simple record isolé
  assert.match(juger({ secondes: 15, pilotes: [P('ntoskrnl.exe', 1900, 1, 1), P('usbxhci.sys', 1500, 30, 9)] }).titre, /USB/);
  assert.match(juger({ secondes: 15, pilotes: [P('acpi.sys', 3000, 4, 4)] }).texte, /BIOS/);
  assert.equal(juger({ pilotes: [] }).pire, null);
});
test('affichage', () => {
  assert.deepEqual([duree(42), duree(640), duree(12400)], ['0,04 ms', '0,6 ms', '12 ms']);
  assert.equal(hauteur(0), 0);
  assert.ok(hauteur(500) < hauteur(1000) && hauteur(1e9) === hauteur(2800));
  assert.deepEqual([alerte(100), alerte(1000), alerte(5000)], [0, 1, 2]);
});
