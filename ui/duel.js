// Duel de PC avec un pote (sans affichage) : code à échanger, lecture prudente du sien, comparaison.
// Rien ne passe par un serveur : tout est dans le code.

import { CHOIX, COULEURS } from './monpc.js';

export const PREFIXE = 'FPSD1-';
export const TESTS = [['cpu_un', 'Processeur, 1 cœur'], ['cpu_tous', 'Processeur, tous les cœurs'], ['gpu', 'Carte graphique'], ['ram', 'Mémoire'], ['disque', 'Disque']];
const MAX_CODE = 8000, MAX_JEUX = 12;

const texte = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max) : '');
const nombre = (v, bas, haut) => (Number.isFinite(v) && v >= bas && v <= haut ? v : null);
const entier = (v, bas, haut, defaut) => (Number.isInteger(v) && v >= bas && v <= haut ? v : defaut);

/** FPS moyens par jeu sur les 20 dernières vraies parties de chacun : { jeu: fps } */
export function fpsParJeu(sessions) {
  const l = {};
  for (const s of sessions) if (s.moyenne > 0 && s.duree_s >= 300) (l[s.jeu] ??= []).push(s.moyenne);
  return Object.fromEntries(Object.entries(l).sort((a, b) => b[1].length - a[1].length).slice(0, MAX_JEUX).map(([jeu, v]) => { const r = v.slice(-20); return [jeu, Math.round(r.reduce((t, x) => t + x, 0) / r.length)]; }));
}

/** `d` : { nom, lignes, bench, fps, materiel } */
export function ecrire(d) {
  const config = { ...d.materiel?.config, couleur: undefined };
  const court = { n: d.nom, l: d.lignes, b: d.bench && Object.fromEntries(TESTS.map(([k]) => [k, Math.round(d.bench[k] || 0)])), f: d.fps, m: d.materiel && { ...d.materiel, gpu: d.materiel.gpu && { ventilos: d.materiel.gpu.ventilos }, config } };
  return PREFIXE + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(court))));
}

/** Le PC décrit par un code reçu. Tout est vérifié : seules les valeurs prévues passent */
export function lire(code) {
  const c = String(code).replace(/\s+/g, '');
  if (!c.startsWith(PREFIXE)) throw new Error(c.startsWith('FPSC1-') ? 'C\'est un code de réglages. Demande-lui son code de duel.' : 'Ce n\'est pas un code de duel.');
  let d;
  try {
    if (c.length > MAX_CODE) throw 0;
    d = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(c.slice(PREFIXE.length)), (x) => x.charCodeAt(0))));
    if (!d || typeof d !== 'object') throw 0;
  } catch { throw new Error('Ce code est incomplet. Demande-lui de le recopier.'); }
  const lignes = (Array.isArray(d.l) ? d.l : []).slice(0, 6).filter(Array.isArray).map(([a, b]) => [texte(a, 30), texte(b, 60)]).filter(([a, b]) => a && b);
  const bench = d.b && typeof d.b === 'object' ? Object.fromEntries(TESTS.map(([k]) => [k, nombre(d.b[k], 1, 1e7)])) : null;
  const fps = d.f && typeof d.f === 'object' ? Object.fromEntries(Object.entries(d.f).slice(0, MAX_JEUX).map(([j, v]) => [texte(j, 40), nombre(v, 1, 5000)]).filter(([j, v]) => j && v)) : {};
  const m = d.m && typeof d.m === 'object' ? d.m : {}, mc = m.config && typeof m.config === 'object' ? m.config : {}, config = {};
  for (const [k, l] of Object.entries(CHOIX)) config[k] = l.some(([v]) => v === mc[k]) ? mc[k] : { froid: 'air', radiateur: 240, place: 'dessus', forme: 'classique', avant: 3, cote: 0, dessus: 0, dessous: 0, arriere: 1, boitier: 'noir', lumiere: 'bleu' }[k];
  config.couleur = COULEURS[config.lumiere];
  const materiel = { barrettes: entier(m.barrettes, 1, 4, 2), nvme: entier(m.nvme, 0, 4, 1), sata: entier(m.sata, 0, 4, 0), gpu: m.gpu ? { ventilos: entier(m.gpu.ventilos, 2, 3, 2) } : null, portable: m.portable === true, config };
  return { nom: texte(d.n, 20) || 'Ton pote', lignes, bench: bench && Object.values(bench).some(Boolean) ? bench : null, fps, materiel };
}

const pareil = (a, b) => a.toLowerCase() === b.toLowerCase();
/**
 * Manches jouables des deux côtés : { manches: [{ nom, unite, a, b, gagne: 'a' | 'b' | null }], a, b, titre }.
 * Moins de 3 % d'écart : égalité, c'est dans le bruit de la mesure.
 */
export function comparerPc(a, b) {
  const manches = [];
  const jouer = (nom, unite, x, y) => { if (x > 0 && y > 0) manches.push({ nom, unite, a: x, b: y, gagne: Math.abs(x - y) / Math.max(x, y) < 0.03 ? null : x > y ? 'a' : 'b' }); };
  for (const [k, nom] of TESTS) jouer(nom, 'points', a.bench?.[k], b.bench?.[k]);
  for (const [jeu, v] of Object.entries(a.fps)) { const j = Object.keys(b.fps).find((x) => pareil(x, jeu)); if (j) jouer(jeu, 'FPS', v, b.fps[j]); }
  const n = (q) => manches.filter((m) => m.gagne === q).length, [ga, gb] = [n('a'), n('b')];
  return { manches, a: ga, b: gb, titre: !manches.length ? 'Rien à comparer' : ga === gb ? 'Égalité' : ga > gb ? 'Ton PC gagne' : `Le PC de ${b.nom} gagne` };
}
