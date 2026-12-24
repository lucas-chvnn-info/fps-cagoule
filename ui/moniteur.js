// Tableau de bord du deuxième écran : ce qu'il montre, d'après les mesures d'une seconde.

import { resumerPartie } from './bilan.js';

export const POINTS = 180;
const go = (o) => `${(o / 2 ** 30).toFixed(1).replace('.', ',')} Go`;
const chaleur = (t) => (t >= 87 ? 'brulant' : t >= 83 ? 'chaud' : '');
/** Un processeur supporte plus que la carte graphique : mêmes seuils que sur l'accueil et le compteur */
const chaleurCpu = (t) => (t >= 95 ? 'brulant' : t >= 85 ? 'chaud' : '');

/** Garde les `POINTS` derniers FPS. Un autre jeu repart de zéro. `h` : { cle, fps, max } */
export function retenir(h, jeu) {
  const cle = jeu?.nom ?? null, neuf = h?.cle !== cle;
  const fps = neuf ? [] : h.fps;
  if (!(jeu?.fps > 0)) return { cle, fps, max: neuf ? 0 : h.max };
  return { cle, fps: [...fps, jeu.fps].slice(-POINTS), max: Math.max(neuf ? 0 : h.max, jeu.fps) };
}

/** Une seconde de mesures → les textes de l'écran. `m` : { jeu, pc, ping } */
export function lire(m, h) {
  const { jeu, pc = {} } = m, d = pc.detail || {}, g = d.gpu || {}, c = d.cpu || {}, plein = Math.max(60, Math.ceil(h.max / 60) * 60);
  const plus = pc.detail?.plus || {};
  const lignes = (l) => l.filter((x) => x && x[1] != null && x[1] !== '');
  const recents = h.fps.slice(-60), creux = recents.length >= 20 ? Math.round(Math.min(...recents)) : null;
  // Partie qui vient de finir : son résultat reste affiché un quart d'heure
  const partie = !jeu && m.bilan?.partie, r = partie ? resumerPartie(partie, m.bilan.habitude) : null;
  const min = Math.floor((jeu ? jeu.depuis_s : partie ? partie.duree_s : 0) / 60);
  return {
    fin: r && { mot: r.mot ?? '', conseil: r.conseil, alerte: r.alerte, courbe: partie.courbe || [] },
    jeu: jeu?.nom ?? partie?.jeu ?? null,
    duree: !jeu && !partie ? '' : min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`,
    fps: jeu?.fps > 0 ? Math.round(jeu.fps) : r ? r.fps : null,
    part: jeu?.fps > 0 ? Math.min(1, jeu.fps / plein) : r ? Math.min(1, r.fps / Math.max(60, ...(partie.courbe || []), r.fps)) : 0,
    creux: r ? (r.ecart == null ? '' : r.ecart ? `${r.ecart > 0 ? '+' : ''}${r.ecart} % par rapport à d'habitude` : 'comme d\'habitude') : creux == null || !(jeu?.fps > 0) ? '' : `au plus bas ${creux}`,
    gpu: {
      temp: pc.temp_gpu ?? null, classe: chaleur(pc.temp_gpu), charge: (pc.charge_gpu ?? 0) / 100,
      lignes: lignes([['Charge', pc.charge_gpu == null ? null : `${pc.charge_gpu} %`], ['Fréquence', g.mhz && `${g.mhz} MHz`], ['Point le plus chaud', plus.gpu_point && `${Math.round(plus.gpu_point)} °C`, plus.gpu_point >= 100], ['Consommation', g.watts && `${Math.round(g.watts)} W`],
        g.vram_utilisee && g.vram_totale && ['Mémoire vidéo', go(g.vram_utilisee), g.vram_utilisee / g.vram_totale >= 0.97], g.bride === 'chaleur' && ['Ralentie par', 'la chaleur', true]]),
    },
    // Sans HWiNFO ni Core Temp, la température du processeur est inconnue : sa charge prend la grande place
    cpu: {
      temp: c.temp == null ? (pc.charge_cpu == null ? null : Math.round(pc.charge_cpu)) : Math.round(c.temp), unite: c.temp == null ? '%' : '°C', classe: chaleurCpu(c.temp), charge: (pc.charge_cpu ?? 0) / 100,
      lignes: lignes([c.temp != null && pc.charge_cpu != null && ['Charge', `${Math.round(pc.charge_cpu)} %`], ['Fréquence', c.mhz && `${(c.mhz / 1000).toFixed(1).replace('.', ',')} GHz`], ['Consommation', c.watts && `${Math.round(c.watts)} W`],
        pc.memoire_totale && ['Mémoire', go(pc.memoire_totale - pc.memoire_libre), pc.memoire_libre / pc.memoire_totale < 0.08], ['Ping', m.ping == null ? null : `${m.ping} ms`, m.ping >= 80]]),
    },
  };
}

/** Courbe d'une partie entière ramenée à `POINTS` valeurs, pour prendre toute la largeur */
export const etaler = (l) => (l.length < 2 ? [] : Array.from({ length: POINTS }, (_, i) => l[Math.round((i / (POINTS - 1)) * (l.length - 1))]));

/** Courbe des derniers FPS dans un cadre de 1000 × 100, la plus récente à droite. `plein` : hauteur maximale */
export function tracer(fps, plein) {
  if (fps.length < 2) return { trait: '', fond: '' };
  const p = fps.map((v, i) => `${(1000 - ((fps.length - 1 - i) / (POINTS - 1)) * 1000).toFixed(1)},${(98 - Math.min(1, v / plein) * 88).toFixed(1)}`), debut = p[0].split(',')[0];
  return { trait: `M${p.join(' L')}`, fond: `M${debut},100 L${p.join(' L')} L1000,100 Z` };
}
