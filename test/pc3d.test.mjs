import test from 'node:test';
import assert from 'node:assert/strict';
import { materiel3d, couleurChaleur, pieces } from '../ui/pc3d.js';

test('PC en 3D : carte dédiée, puce intégrée ignorée, disques triés', () => {
  const m = materiel3d({
    ram: [{}, {}],
    gpus: [{ nom: 'AMD Radeon(TM) Graphics' }, { nom: 'NVIDIA GeForce RTX 5070' }],
    disques: [{ bus: 'NVMe' }, { bus: 'SATA' }, { bus: 'USB' }],
  });
  assert.deepEqual(m, { barrettes: 2, nvme: 1, sata: 1, gpu: { nom: 'NVIDIA GeForce RTX 5070', ventilos: 3 }, portable: false });
});

test('PC en 3D : nombre de ventilateurs selon la gamme', () => {
  const v = (nom) => materiel3d({ gpus: [{ nom }] }).gpu?.ventilos;
  assert.equal(v('NVIDIA GeForce RTX 4060'), 2);
  assert.equal(v('NVIDIA GeForce RTX 3080 Ti'), 3);
  assert.equal(v('AMD Radeon RX 7900 XTX'), 3);
  assert.equal(v('AMD Radeon RX 9070 XT'), 3);
  assert.equal(v('AMD Radeon RX 6600'), 2);
  assert.equal(v('Intel(R) UHD Graphics 770'), undefined);
});

test('PC en 3D : portables et analyses incomplètes', () => {
  assert.equal(materiel3d({ gpus: [{ nom: 'NVIDIA GeForce RTX 4070 Laptop GPU' }] }).portable, true);
  assert.equal(materiel3d({ portable: true }).portable, true);
  // Une seule barrette ou un seul disque : PowerShell renvoie un objet au lieu d'une liste
  assert.deepEqual(materiel3d({ ram: { type: 34 }, disques: { bus: 'NVMe' } }), { barrettes: 1, nvme: 1, sata: 0, gpu: null, portable: false });
  assert.equal(materiel3d(null).gpu, null);
});

test('Couleur de la chaleur : du bleu au rouge', () => {
  assert.deepEqual(couleurChaleur(null), couleurChaleur(50));
  assert.ok(couleurChaleur(95)[0] === 1 && couleurChaleur(95)[2] < 0.4);
  assert.ok(couleurChaleur(75)[0] > couleurChaleur(50)[0]);
});

/* Rien ne se traverse dans le boîtier : chaque ventilateur et chaque tuyau, pour toutes les configurations */
const triangles = (o) => Array.from({ length: o.length / 30 }, (_, i) => [0, 10, 20].map((k) => [o[i * 30 + k], o[i * 30 + k + 1], o[i * 30 + k + 2]]));
const volume = ({ m }) => { const p = [[-1.16, -1.16, -0.2], [1.16, 1.16, 0.2]].map(([x, y, z]) => [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k])); return [0, 1, 2].flatMap((k) => [Math.min(p[0][k], p[1][k]), Math.max(p[0][k], p[1][k])]); };
const dedans = (p, v, j) => [0, 1, 2].every((k) => p[k] > v[2 * k] + j && p[k] < v[2 * k + 1] - j);
/** Boîtes droites d'un maillage : 12 triangles sur deux valeurs par axe */
function boites(o) {
  const r = [];
  for (let i = 0; i + 360 <= o.length;) {
    const v = [0, 1, 2].map((k) => [...new Set(Array.from({ length: 36 }, (_, j) => Math.round(o[i + j * 10 + k] * 100) / 100))]);
    if (v.every((x) => x.length === 2)) { r.push(v.flatMap((x) => [Math.min(...x), Math.max(...x)])); i += 360; } else i += 30;
  }
  return r;
}
function chocs(config) {
  const g = Object.values(pieces({ barrettes: 4, nvme: 2, sata: 4, gpu: { ventilos: 3 }, config })), r = new Set();
  const ventilos = g.flatMap((x) => x.ventilos.map((v, i) => ({ id: x.id, nom: `${x.id}#${i}`, v: volume(v) })));
  ventilos.forEach((a, i) => ventilos.slice(i + 1).forEach((b) => { if ([0, 1, 2].every((k) => Math.min(a.v[2 * k + 1], b.v[2 * k + 1]) - Math.max(a.v[2 * k], b.v[2 * k]) > 0.05)) r.add(`${a.nom} dans ${b.nom}`); }));
  for (const x of g) for (const [a, b, c] of triangles(x.mesh)) {
    const autour = ventilos.filter((f) => f.id !== x.id || x.id === 'radiateur').filter((f) => [0, 1, 2].every((k) => Math.min(a[k], b[k], c[k]) < f.v[2 * k + 1] && Math.max(a[k], b[k], c[k]) > f.v[2 * k]));
    if (!autour.length) continue;
    const n = Math.min(80, Math.ceil(Math.max(Math.hypot(...a.map((q, k) => q - b[k])), Math.hypot(...a.map((q, k) => q - c[k]))) / 0.4));
    for (let u = 0; u <= n; u++) for (let w = 0; w <= n - u; w++) { const p = a.map((q, k) => q + ((b[k] - q) * u + (c[k] - q) * w) / n); for (const f of autour) if (dedans(p, f.v, 0.05)) r.add(`${x.id} dans ${f.nom}`); }
  }
  const t = g.find((x) => x.id === 'radiateur');
  if (t) {
    const pleins = g.filter((x) => x.id !== 'radiateur').flatMap((x) => boites(x.mesh).map((v) => [x.id, v]));
    for (const [, v] of boites(t.mesh).map((v) => [0, v])) for (const [id, w] of pleins) if ([0, 1, 2].every((k) => Math.min(v[2 * k + 1], w[2 * k + 1]) - Math.max(v[2 * k], w[2 * k]) > 0.05)) r.add(`radiateur dans ${id} ${w}`);
    for (let i = 0; i < t.mesh.length; i += 10) for (const [id, w] of pleins) if (dedans([t.mesh[i], t.mesh[i + 1], t.mesh[i + 2]], w, 0.02)) r.add(`tuyau dans ${id} ${w}`);
  }
  return [...r];
}
test('rien ne se traverse, quel que soit le boîtier', () => {
  const tout = {};
  for (const [froid, radiateur, place] of [['air'], ['double'], ['origine'], ['aio', 120, 'arriere'], ...[120, 240, 360].flatMap((r) => [['aio', r, 'dessus'], ['aio', r, 'avant']])])
    for (const avant of [0, 1, 2, 3]) for (const dessus of [0, 1, 2, 3]) for (const arriere of [0, 1]) {
      if ((place === 'avant' && avant) || (place === 'dessus' && dessus) || (place === 'arriere' && arriere)) continue;
      for (const c of chocs({ froid, radiateur, place, avant, dessus, arriere })) (tout[c] ||= []).push(`${froid} ${radiateur || ''} ${place || ''} ${avant}${dessus}${arriere}`);
    }
  assert.deepEqual(Object.entries(tout).map(([c, l]) => `${c} (${l.length} : ${l[0]})`), []);
});
test('rien ne se traverse dans un aquarium', () => {
  const tout = {};
  for (const [froid, radiateur, place] of [['air'], ['double'], ['origine'], ['aio', 120, 'arriere'], ...[120, 240, 360].flatMap((r) => [['aio', r, 'dessus'], ['aio', r, 'cote']])])
    for (const cote of [0, 1, 2, 3]) for (const dessus of [0, 2, 3]) for (const dessous of [0, 1, 2, 3]) {
      if ((place === 'cote' && cote) || (place === 'dessus' && dessus)) continue;
      for (const c of chocs({ forme: 'aquarium', froid, radiateur, place, avant: 0, cote, dessus, dessous, arriere: place === 'arriere' ? 0 : 1 })) (tout[c] ||= []).push(`${froid} ${radiateur || ''} ${place || ''} ${cote}${dessus}${dessous}`);
    }
  assert.deepEqual(Object.entries(tout).map(([c, l]) => `${c} (${l.length} : ${l[0]})`), []);
});
test('aquarium : autant de ventilateurs que demandé, aucun derrière la vitre de façade', () => {
  const g = pieces({ barrettes: 2, nvme: 1, sata: 1, gpu: null, config: { forme: 'aquarium', avant: 3, cote: 3, dessous: 2, dessus: 1, arriere: 1 } });
  assert.equal(g.ventilateurs.ventilos.length, 7);
  assert.ok(g.ventilateurs.ventilos.every(({ m }) => m[12] < 14));
  assert.deepEqual([g.alim, g.capot], [undefined, undefined]);
});

