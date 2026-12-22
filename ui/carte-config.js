// La config du PC en image à partager : le PC en 3D, ses composants, son score. Aucun nom de PC ni de compte.

import { preparerCarte } from './carte-semaine.js';

const Go = 1024 ** 3;
const propre = (t) => String(t || '').replace(/\((R|TM|C)\)|™|®/gi, '').replace(/\b(NVIDIA|AMD|Intel)\b(?= (GeForce|Radeon|Core|Ryzen|Arc))/i, '').replace(/\s+(\d+-Core )?Processor$|\s+CPU\b.*$|\s+@.*$/i, '').replace(/\s+/g, ' ').trim();
/** Taille de disque comme sur la boîte : 1 To, 500 Go */
const vendue = (o) => { const g = o / 1e9; return g >= 900 ? `${(Math.round(g / 100) / 10).toLocaleString('fr-CH')} To` : `${Math.round(g / 10) * 10} Go`; };

/** Lignes et chiffres de la carte. `bench` : dernier benchmark ; `sessions` : parties mesurées */
export function resumerConfig(a, { bench = null, sessions = [] } = {}) {
  const g = (a.gpus || []).find((x) => /geforce|rtx|gtx|radeon rx|arc /i.test(x.nom || '')) || a.gpus?.[0], ram = [].concat(a.ram || []), total = ram.reduce((t, b) => t + Number(b.capacite || 0), 0);
  const type = { 24: 'DDR3', 26: 'DDR4', 34: 'DDR5' }[ram[0]?.type], disques = [].concat(a.disques || []).filter((d) => d.taille && !/usb/i.test(d.bus || '')), parJeu = {};
  const recentes = sessions.filter((s) => s.moyenne > 0 && s.duree_s >= 300).slice(-60);
  for (const s of recentes) (parJeu[s.jeu] ??= []).push(s.moyenne);
  const [jeu, l] = Object.entries(parJeu).sort((x, y) => y[1].length - x[1].length)[0] || [];
  return {
    lignes: [
      ['Carte graphique', propre(g?.nom)],
      ['Processeur', propre(a.cpu?.nom)],
      ['Mémoire', total && [`${Math.round(total / Go)} Go`, type, ram[0].vitesseReelle && `${ram[0].vitesseReelle} MHz`].filter(Boolean).join(' · ')],
      ['Stockage', disques.length && disques.slice(0, 3).map((d) => `${vendue(Number(d.taille))}${/nvme/i.test(d.bus || '') ? ' NVMe' : d.type ? ` ${d.type}` : ''}`).join(' + ')],
      ['Écran', g?.largeur && `${g.largeur} × ${g.hauteur} · ${g.hz} Hz`],
    ].filter((x) => x[1]),
    chiffres: [bench?.total && ['Score FPS Cagoule', Math.round(bench.total).toLocaleString('fr-CH')], jeu && [`FPS sur ${jeu}`, Math.round(l.reduce((t, v) => t + v, 0) / l.length)]].filter(Boolean),
  };
}

/** `photo` : le PC en 3D (toile) ou null */
export async function dessinerConfig(toile, d, photo) {
  const { c, L, texte, ajuste, cadre } = await preparerCarte(toile, { titre: 'MA CONFIG', horizon: 560 });
  const bas = d.chiffres.length ? 1070 : 1240, pas = Math.min(86, (bas - 730) / Math.max(1, d.lignes.length)), haut = bas - pas * d.lignes.length;
  if (photo) { const h = haut - 130, l = (photo.width / photo.height) * h; c.drawImage(photo, (L - l) / 2, 130, l, h); }
  cadre(70, haut - 14, L - 140, bas - haut + 14);
  d.lignes.forEach(([nom, v], i) => {
    const y = haut + pas * i;
    if (i) { c.strokeStyle = 'rgba(255,255,255,.08)'; c.beginPath(); c.moveTo(100, y - 6); c.lineTo(L - 100, y - 6); c.stroke(); }
    texte(nom, 100, y + pas / 2 + 4, 27, '#a3a9b8', 500);
    ajuste(v, 360, y + pas / 2 + 6, 36, L - 460);
  });
  d.chiffres.forEach(([nom, v], i) => {
    const l = (L - 140 - 20 * (d.chiffres.length - 1)) / d.chiffres.length, x = 70 + i * (l + 20);
    cadre(x, 1092, l, 146);
    ajuste(nom, x + 28, 1136, 26, l - 56, '#a3a9b8', 500);
    texte(String(v), x + 28, 1208, 62, '#6f9dff');
  });
}
