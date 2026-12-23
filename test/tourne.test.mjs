import test from 'node:test';
import assert from 'node:assert/strict';
import { aAtteindre, cartesCitees, juger, lireConfig, monPc, processeursCites } from '../ui/tourne.js';

const notes = (l) => l.map((x) => `${x.marque}${Math.round(x.note)}`).join(' ');
const pc = (g, c, ram, libre = 300) => monPc({ gpus: [{ nom: 'Microsoft Basic Display Adapter' }, { nom: g }], cpu: { nom: c }, ram: [{ capacite: ram * 2 ** 30 }] }, libre);
const config = (cpu, ram, gpu, place) => lireConfig(`<strong>Minimum:</strong><br><ul class="bb_ul"><li><strong>OS:</strong> Windows 10<br></li><li><strong>Processor:</strong> ${cpu}<br></li><li><strong>Memory:</strong> ${ram} RAM<br></li><li><strong>Graphics:</strong> ${gpu}<br></li><li><strong>DirectX:</strong> Version 12<br></li><li><strong>Storage:</strong> ${place} available space</li></ul>`);

test('cartes graphiques, écrites comme les éditeurs les écrivent', () => {
  assert.equal(notes(cartesCitees('NVIDIA® GeForce® GTX 1660(VRAM 6GB) or AMD Radeon™ RX 5500 XT(VRAM 8GB)')), 'n61 a53');
  assert.equal(notes(cartesCitees('AMD Radeon™ RX 6600XT, NVIDIA® GeForce® RTX 3060 or Intel® Arc™ B580')), 'a115 n100 i135');
  assert.equal(notes(cartesCitees('Nvidia 2060 Super / RX 5700-XT / GTX 970 / 1060 3 GB')), 'n97 a107 n47 n46');
  assert.equal(notes(cartesCitees('AMD R9 380 /RX VEGA 56 8 GB / Intel HD Graphics 4000')), 'a36 a70 i4');
  assert.equal(notes(cartesCitees('256 mb video memory, 1080p, shader model 5.0')), '');
  assert.equal(monPc({ gpus: [{ nom: 'NVIDIA GeForce RTX 3060 Laptop GPU' }] }).gpu.note, 80);
});
test('processeurs', () => {
  const [a, b, c, d] = ['Intel(R) Core(TM) i5-12400F', 'AMD Ryzen 7 7800X3D 8-Core Processor', 'Intel Core i7-4770K', '4 hardware CPU threads - Intel® Core™ i5 750 or higher'].map((x) => processeursCites(x)[0].note);
  assert.ok(b > a && a > c && c > d);
  assert.equal(processeursCites('Intel Core i5 or better').length, 0);
  assert.equal(notes(processeursCites('AMD Ryzen™ 5 1400 / AMD FX-6300 / Core 2 Duo')), 'a60 a38 x20');
});
test('verdicts', () => {
  const min = config('Core i7-6700 or Ryzen 5 1600', '12 GB', 'GeForce GTX 1060 6GB or Radeon RX 580 8GB or Arc A380', '70 GB'), rec = config('Core i7-12700 or Ryzen 7 7800X3D', '16 GB', 'GeForce RTX 2060 SUPER or Radeon RX 5700 XT', '70 GB');
  assert.equal(juger(pc('NVIDIA GeForce RTX 5070', 'AMD Ryzen 7 7800X3D', 32), min, rec).titre, 'Ça tourne à fond');
  const juste = juger(pc('NVIDIA GeForce GTX 1060 6GB', 'Intel Core i5-8400', 16, 50), min, rec);
  assert.deepEqual([juste.niveau, juste.place.manque], [2, 20]);
  const non = juger(pc('Intel(R) UHD Graphics 630', 'Intel Core i7-10750H', 16), min, rec);
  assert.deepEqual([non.titre, non.detail], ['Ça va ramer', 'Ta carte graphique est loin de ce qu\'il faut.']);
  // Une barrette de trop peu : c'est la mémoire qui bloque
  assert.match(juger(pc('NVIDIA GeForce RTX 5070', 'AMD Ryzen 7 7800X3D', 8), min, rec).detail, /mémoire/);
});
test('configs vagues ou absentes', () => {
  assert.equal(lireConfig(''), null);
  const moi = pc('NVIDIA GeForce RTX 5070', 'AMD Ryzen 7 7800X3D', 32);
  assert.equal(juger(moi, null, null).titre, 'Difficile à dire');
  assert.equal(juger(moi, config('2 Ghz', '2 GB', '256 mb video memory', '500 MB'), null).detail, 'C\'est un jeu léger.');
  assert.match(juger(moi, config('Intel Core i5 750', '8 GB', 'DirectX 11', '85 GB'), null).detail, /pas précisée/);
  assert.equal(aAtteindre([], 'n'), null);
  // Matériel inconnu de l'app : ne pas accuser l'éditeur
  const c = config('Core i7-6700', '12 GB', 'GeForce GTX 1060 6GB', '70 GB');
  assert.equal(juger(pc('Carte de demain', 'Puce de demain', 16), c, c).detail, 'Je ne reconnais pas ta carte graphique ni ton processeur.');
  const v = juger(pc('Carte de demain', 'AMD Ryzen 7 7800X3D', 16), c, c);
  assert.ok(v.niveau <= 3 && /Mais je ne reconnais pas ta carte graphique/.test(v.detail));
});
