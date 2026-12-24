import test from 'node:test';
import assert from 'node:assert/strict';
import { SYMPTOMES, depanner } from '../ui/depanner.js';
const partie = (x = {}) => ({ duree_s: 1800, courbe: [200, 201], ...x });
const titres = (r) => r.causes.map((c) => c.titre);

test('sans aucune donnée, chaque symptôme répond sans planter', () => {
  for (const s of SYMPTOMES) assert.ok(Array.isArray(depanner(s.id, {}).causes), s.id);
  assert.deepEqual(titres(depanner('fps', { reglages: { mesure_fps: false, boost_auto: true } })), ['Pas encore de mesure']);
  assert.deepEqual(titres(depanner('fps', { reglages: { mesure_fps: true, boost_auto: true } })), ['Joue une partie d\'abord']);
});
test('programme de fond : le plus gourmand, sauf s\'il est déjà ralenti ou protégé', () => {
  const fond = [{ nom: 'chrome.exe', cpu: 6 }, { nom: 'MsMpEng.exe', cpu: 9, fixe: true }], sessions = [partie({ fond }), partie({ fond })];
  const c = depanner('saccades', { sessions, reglages: { priorite_basse: true } }).causes[0];
  assert.deepEqual(c.action, { genre: 'fond', nom: 'chrome.exe' });
  assert.match(c.texte, /6,0 %/);
  assert.deepEqual(depanner('saccades', { sessions, essais: { saccades: { texte: 'Aucune', alerte: false } }, reglages: { priorite_basse: true, priorite_basse_applis: ['Chrome.exe'] } }).causes, []);
});
test('lag : la maison, Internet, ou une connexion stable', () => {
  const s = (genre) => partie({ connexion: { genre } }), r = { veille_connexion: true };
  assert.match(titres(depanner('lag', { sessions: [s('maison'), s('stable')], reglages: r }))[0], /ta box/);
  assert.match(titres(depanner('lag', { sessions: [s('internet')], reglages: r }))[0], /Internet/);
  assert.match(titres(depanner('lag', { sessions: [s('stable')], reglages: r }))[0], /stable/);
  assert.equal(titres(depanner('lag', { reglages: {} }))[0], 'Pas encore de mesure');
});
test('les causes sûres passent avant les essais, les problèmes sans rapport sont ignorés', () => {
  const problemes = [{ id: 'souris', gravite: 'moyenne', titre: 'Précision du pointeur activée', detail: '', correctif: 'souris' }, { id: 'disque-hdd', gravite: 'haute', titre: 'Disque dur', detail: '' }];
  const r = depanner('souris', { problemes });
  assert.deepEqual(r.causes[0].action, { genre: 'probleme', correctif: 'souris' });
  assert.ok(!titres(r).includes('Disque dur'));
});
test('réglages : seulement ceux qui sont disponibles et éteints', () => {
  const tweaks = [{ id: 'reseau-eco', titre: 'Éco', disponible: true, actif: false }, { id: 'partage-maj', titre: 'P2P', disponible: true, actif: true }, { id: 'limitation-reseau', titre: 'Lim', disponible: false }];
  assert.deepEqual(depanner('lag', { tweaks, reglages: { veille_connexion: true } }).causes.at(-1).action, { genre: 'tweaks', ids: ['reseau-eco'] });
});
test('chaleur : carte saine, chaude, et seules les 5 dernières parties comptent', () => {
  assert.match(titres(depanner('chaleur', { sessions: [partie({ temp_gpu: 70 })] }))[0], /va bien/);
  assert.match(titres(depanner('chaleur', { sessions: [partie({ temp_gpu: 87 })] }))[0], /87 °C/);
  assert.match(titres(depanner('chaleur', { sessions: [partie({ temp_gpu: 95 }), ...Array(5).fill(partie({ temp_gpu: 68 }))] }))[0], /va bien/);
});
test('FPS bas : dit ce qui limite', () => {
  const s = (genre) => [partie({ limite: { genre } })], r = { boost_auto: true };
  assert.match(titres(depanner('fps', { sessions: s('gpu'), reglages: r }))[0], /carte graphique/);
  assert.match(titres(depanner('fps', { sessions: s('cpu'), reglages: r }))[0], /processeur/);
  assert.match(titres(depanner('fps', { sessions: s('plafond'), reglages: r }))[0], /limite de FPS/);
});

test('son : le dernier test du micro et du casque compte', () => {
  assert.deepEqual(depanner('son', {}).causes.map((c) => c.sur), [false, false]);
  const r = depanner('son', { essais: { micro: { texte: 'Clair', alerte: false }, casque: { texte: '3 sur 8', alerte: true } } });
  assert.match(titres(r)[0], /casque se trompe/);
  assert.match(titres(r)[1], /micro allait bien/);
  assert.ok(r.causes.every((c) => c.action.page === 'tests'));
});
test('saccades et chaleur : une limite de FPS pour le dernier jeu joué', () => {
  const s = (x) => partie({ jeu: 'Cyberpunk', moyenne: 100, temp_gpu: 80, limite: { genre: 'gpu', gpu: 98 }, courbe: Array.from({ length: 60 }, (_, i) => 80 + (i % 40)), ...x });
  const c = depanner('saccades', { sessions: [s(), s()], hz: 240 }).causes.find((x) => /^Limite Cyberpunk à \d+ FPS$/.test(x.titre));
  assert.deepEqual(c?.action, { genre: 'page', page: 'fps', cible: '#limite-conseil' });
  assert.ok(titres(depanner('chaleur', { sessions: [s(), s()], hz: 240 })).some((t) => /pour moins chauffer/.test(t)));
  assert.ok(!titres(depanner('chaleur', { sessions: [s({ temp_gpu: 60 }), s({ temp_gpu: 60 })], hz: 240 })).some((t) => /Limite/.test(t)));
  assert.ok(!titres(depanner('saccades', { sessions: [s(), s({ jeu: 'Autre' })], hz: 240 })).some((t) => /Limite/.test(t)), 'une seule partie du dernier jeu');
});

test('mémoire vive pleine : dans les saccades et les FPS bas, avec le chemin vers qui la prend', () => {
  const s = (ram) => partie({ limite: { genre: 'gpu', gpu: 97, ram } });
  for (const symptome of ['saccades', 'fps']) {
    const c = depanner(symptome, { sessions: [s(95), s(96), s(70)], reglages: { priorite_basse: true, boost_auto: true, mesure_fps: true } }).causes.find((x) => /mémoire vive/.test(x.titre));
    assert.equal(c.action.cible, '#carte-memoire', symptome);
  }
  assert.ok(!titres(depanner('saccades', { sessions: [s(80), s(70)] })).some((t) => /mémoire vive/.test(t)));
});

test('saccades : le dernier test des pilotes compte', () => {
  const t = (essais) => depanner('saccades', { essais }).causes.find((c) => c.action?.cible === '#carte-coupures');
  assert.equal(t({}).sur, false);
  assert.equal(t({ saccades: { texte: '2,4 ms', alerte: true } }).sur, true);
  assert.equal(t({ saccades: { texte: 'Aucune', alerte: false } }), undefined);
  // Relevé tout seul pendant la partie : il passe devant le test
  const p = (max_us) => partie({ pilotes: { secondes: 20, pilotes: [{ nom: 'ndis.sys', passages: 9, total_us: 9, max_us, longs: 9, tres_longs: max_us > 1000 ? 9 : 0 }] } });
  const c = depanner('saccades', { sessions: [p(3000)] }).causes[0];
  assert.match(c.titre, /Réseau de Windows bloque/);
  assert.deepEqual(c.action, { genre: 'page', page: 'pilotes' });
});

test('processeur : la chaleur relevée en jeu compte, et sans mesure on propose de l\'activer', () => {
  const t = (sessions, x = {}) => titres(depanner('chaleur', { sessions, ...x }));
  assert.ok(t([partie({ temp_gpu: 70, temp_cpu: 94 })]).some((x) => /Processeur à 94 °C en jeu/.test(x)));
  assert.ok(t([partie({ temp_gpu: 70, temp_cpu: 78 })]).some((x) => /processeur va bien/.test(x)));
  assert.ok(t([partie({ temp_gpu: 70 })]).some((x) => /On ne voit pas la température/.test(x)));
});
