// DLSS, FSR, XeSS, Reflex… : ce qu'un jeu embarque (d'après ses fichiers), et ce qu'il faut en faire avec ta carte.

import { comparables } from './effet.js';

const court = (v) => (v || '').split('.').slice(0, 2).join('.');
/** Les fichiers DLSS numérotés 310 et plus sont ceux de DLSS 4 */
const nomDlss = (v) => (!v ? 'DLSS' : parseInt(v, 10) >= 310 ? 'DLSS 4' : `DLSS ${court(v)}`);
const NOMS = {
  dlss: (v) => [nomDlss(v), 'Le jeu calcule une image plus petite, puis la carte NVIDIA RTX la reconstruit.'],
  fsr: (v) => [`FSR${v ? ` ${v}` : ''}`, 'Le jeu calcule une image plus petite, puis la reconstruit. Marche sur toutes les cartes.'],
  xess: (v) => [`XeSS${v ? ` ${court(v)}` : ''}`, 'Le jeu calcule une image plus petite, puis la reconstruit. Fait pour Intel Arc, marche aussi ailleurs.'],
  reflex: () => ['Reflex', 'Raccourcit le retard entre ta souris et l\'écran, sur carte NVIDIA.'],
  images: () => ['Génération d\'images', 'Ajoute des images calculées entre les vraies : plus fluide à l\'œil, mais un peu plus de retard.'],
  directstorage: () => ['DirectStorage', 'Charge les décors directement depuis un SSD NVMe.'],
};
const ORDRE = ['dlss', 'fsr', 'xess', 'reflex', 'images', 'directstorage'];

const marque = (gpu) => (/nvidia|geforce/i.test(gpu) ? (/\bRTX\b/i.test(gpu) ? 'rtx' : 'nvidia') : /\barc\b/i.test(gpu) ? 'arc' : /radeon|amd/i.test(gpu) ? 'amd' : '');

/** `liste` : jeu_technos ; `gpu` : nom de la carte ; `sessions` : toutes les parties. { pastilles: [{ nom, texte, detail }], conseil } ou null */
export function lireTechnos(liste, gpu = '', sessions = [], jeu = '') {
  if (!liste?.length) return null;
  const par = new Map();
  for (const t of liste) {
    const id = t.id.endsWith('-images') ? 'images' : t.id;
    if (NOMS[id] && !par.has(id)) par.set(id, t.version || '');
  }
  const pastilles = ORDRE.filter((id) => par.has(id)).map((id) => { const [nom, texte] = NOMS[id](par.get(id)); return { id, nom, texte, detail: par.get(id) }; });
  const m = marque(gpu), choix = m === 'rtx' ? ['dlss', 'fsr', 'xess'] : m === 'arc' ? ['xess', 'fsr'] : ['fsr', 'xess'];
  const agrandir = choix.find((id) => par.has(id)), reflex = par.has('reflex') && /^(rtx|nvidia)$/.test(m);
  const parties = comparables(sessions).filter((s) => s.jeu === jeu && s.limite?.genre).slice(-6), freq = (g) => parties.filter((s) => s.limite.genre === g).length * 2 > parties.length;
  const phrases = [];
  if (agrandir) {
    const nom = agrandir === 'dlss' ? 'DLSS' : agrandir === 'fsr' ? 'FSR' : 'XeSS';
    if (freq('cpu')) phrases.push(`Dans ce jeu, c'est ton processeur qui limite : ${nom} ne changerait presque rien.`);
    else phrases.push(`${freq('gpu') || freq('chaleur') ? 'Ta carte graphique est à fond dans ce jeu : ' : 'Pour plus de FPS, '}active ${nom} en mode Qualité dans les options du jeu.`);
  }
  if (reflex) phrases.push(`Active ${agrandir && freq('cpu') ? 'plutôt' : 'aussi'} Reflex : moins de retard à la souris.`);
  if (reflex && phrases.length === 1) phrases[0] = 'Active Reflex dans les options du jeu : moins de retard à la souris.';
  return { pastilles, conseil: phrases.join(' ') };
}
