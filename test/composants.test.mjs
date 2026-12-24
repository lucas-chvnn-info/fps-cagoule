import test from 'node:test';
import assert from 'node:assert/strict';
import { fichesPc } from '../ui/composants.js';

const a = {
  cpu: { nom: 'AMD Ryzen 7 7800X3D', coeurs: 8, threads: 16, mhz: 4200, charge: 6, l3Ko: 98304, socket: 'AM5' },
  gpus: [{ nom: 'NVIDIA GeForce RTX 5070', pilote: '1', largeur: 1920, hauteur: 1080, hz: 144 }],
  ram: [{ capacite: 17179869184, vitesse: 6000, vitesseReelle: 6000, type: 34, fabricant: 'Unknown', emplacement: 'DIMM_A2', tension: 1350 }],
  disques: [{ nom: 'SSD', bus: 'NVMe', taille: 1000204886016, sante: 'Healthy', numero: '0', usure: 3, heures: 5120 }, { nom: 'HDD', bus: 'SATA', taille: 5e11, sante: 'Healthy', numero: '1', usure: 100 }],
  volumes: [{ lettre: 'C:', libre: 142e9, taille: 1e12 }], emplacementsRam: 4,
};
const valeur = (f, k) => f.lignes.find((l) => l[0] === k)?.[1];

test('fiches : mesures en direct', () => {
  const f = fichesPc(a, { temp_gpu: 61, charge_gpu: 40, charge_cpu: 12, memoire_totale: 17179869184, memoire_libre: 8589934592, detail: { cpu: { temp: 71.4, source: 'HWiNFO', mhz: 4987, coeurs: [1, 2] }, gpu: { watts: 143.2, watts_max: 220, ventilo: 0, vram_utilisee: 4.2 * 1024 ** 3, vram_totale: 12 * 1024 ** 3 }, disques: [{ numero: 0, temp: 44 }], lecture: 2.5e6, ecriture: 9000 } });
  assert.equal(f.cpu.valeur, '71 °C');
  assert.equal(valeur(f.cpu, 'Fréquence'), '4,99 GHz');
  assert.equal(valeur(f.cpu, 'Cache L3'), '96 Mo');
  assert.equal(valeur(f.gpu, 'Mémoire vidéo'), '4,2 sur 12 Go');
  assert.equal(valeur(f.gpu, 'Consommation'), '143 sur 220 W');
  assert.equal(valeur(f.gpu, 'Ventilateurs'), "À l'arrêt");
  assert.equal(valeur(f.disques, 'Lecture'), '2,5 Mo/s');
  assert.equal(valeur(f.disques, 'SSD'), 'NVMe 1 To');
  assert.deepEqual(f.disques.lignes.filter((l) => l[0] === '· Usure').map((l) => l[1]), ['3 %', null]);
  assert.deepEqual(f.disques.lignes.filter((l) => l[0] === '· Température').map((l) => l[1]), ['44 °C', false]);
  assert.equal(valeur(f.ram, 'DIMM_A2'), '16 Go');
  assert.ok(!f.cpu.alerte && !f.gpu.alerte && !f.disques.alerte);
});

test('fiches : sans mesure ni détail (ancienne analyse)', () => {
  const f = fichesPc({ cpu: { nom: 'x', coeurs: 4, threads: 8, mhz: 3000, charge: 6 }, os: {} }, null);
  assert.equal(f.cpu.valeur, '6 %');
  assert.equal(valeur(f.cpu, 'Température'), null);
  assert.ok(!f.gpu && !f.disques);
  assert.ok(fichesPc(a, { detail: { cpu: { temp: 95, source: 'HWiNFO' } } }).cpu.alerte);
});

test('chargement direct : actif, pas NVMe, ou bloqué par un programme', async () => {
  const { ligneDirect } = await import('../ui/composants.js');
  assert.equal(ligneDirect(undefined)[1], null);
  assert.equal(ligneDirect({ ok: true })[1], 'Oui');
  assert.equal(ligneDirect({ ok: false, pilote: 'storahci.sys' })[1], 'Non');
  assert.equal(ligneDirect({ ok: false, pilote: '' })[1], 'Non');
  assert.equal(ligneDirect({ ok: false, pilote: 'iaStorVD.sys' })[1], 'Bloqué par Intel RST');
  const l = ligneDirect({ ok: false, pilote: 'truc.sys', raison: 'Not supported' });
  assert.equal(l[1], 'Bloqué par truc.sys');
  assert.match(l[2], /truc\.sys : Not supported/);
});

test('durée de vie restante d\'un SSD', async () => {
  const { resteDisque } = await import('../ui/composants.js');
  const r = (usure, heures, bus = 'NVMe') => resteDisque({ bus, usure, heures });
  assert.equal(r(3, 5120), 'plus de 20 ans');
  assert.equal(r(50, 11680), '4 ans');
  assert.equal(r(80, 11680), '1 an');
  assert.equal(r(95, 20000), 'moins d\'un an');
  // Trop neuf pour le dire, compteur absent ou disque qui ne le donne pas de façon fiable
  assert.deepEqual([r(1, 5000), r(10, 100), r(undefined, 5000), r(50, null), r(50, 9000, 'SATA')], [null, null, null, null, null]);
});

test('fiches : tout ce que HWiNFO ajoute', async () => {
  const { nomVentilo } = await import('../ui/composants.js');
  const f = fichesPc(a, { detail: { cpu: {}, plus: { gpu_point: 74.2, gpu_memoire: 106, ram: 46.5, carte_mere: 38, vrm: 55, chipset: null, ventilos: [['CPU', 913], ['Chassis1', 0], ['Chassis2', 1240]] } } });
  assert.equal(valeur(f.gpu, 'Point le plus chaud'), '74 °C');
  assert.match(f.gpu.alerte, /mémoire est trop chaude/);
  assert.equal(valeur(f.ram, 'Température'), '47 °C');
  assert.equal(f['carte-mere'].valeur, '38 °C');
  assert.equal(valeur(f['carte-mere'], 'Puce de la carte'), false);
  assert.match(valeur(f['carte-mere'], 'Ventilo processeur'), /913 tr/);
  assert.equal(valeur(f['carte-mere'], 'Ventilo boîtier 1'), undefined);
  assert.match(valeur(f['carte-mere'], 'Ventilo boîtier 2'), /1.?240 tr/);
  assert.deepEqual(['AIO Pump', 'CPU_OPT', 'System 3', 'Truc'].map(nomVentilo), ['Pompe', 'Ventilo processeur 2', 'Ventilo boîtier 3', 'Truc']);
  // Sans HWiNFO, rien n'apparaît
  assert.ok(!fichesPc(a, null)['carte-mere'].valeur && !valeur(fichesPc(a, null).ram, 'Température'));
});

test('vitesse des ventilateurs pour la scène 3D', async () => {
  const { toursVentilos } = await import('../ui/composants.js');
  assert.deepEqual(toursVentilos([['CPU', 900], ['AIO Pump', 2800], ['Chassis1', 700], ['Chassis2', 900], ['Chassis3', 0]]), { cpu: 900, boitier: 800 });
  assert.deepEqual(toursVentilos(undefined), { cpu: null, boitier: null });
});
