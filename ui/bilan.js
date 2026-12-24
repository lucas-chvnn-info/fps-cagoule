// Bilan d'une partie : l'essentiel en une phrase, pour la petite fenêtre qui s'ouvre quand on quitte un jeu.

import { juger } from './coupures.js';
import { fautif, nomReseau } from './debits.js';
import { conseilFatigue, fatigue } from './fatigue.js';
import { nomProgramme } from './noms.js';
import { expliquerModule } from './plantages.js';

/** Mémoire vive presque pleine pendant au moins un quart de la partie : Windows se rabat sur le disque, et ça saccade */
export const ramPleine = (l) => l?.ram >= 93;

/** Saccades par minute et mot qui va avec */
export function fluidite(s) {
  const parMin = s.saccades.nombre / Math.max(1, (s.courbe.length * s.pas_s) / 60);
  const [titre, classe] = parMin < 0.5 ? ['Très fluide', ''] : parMin < 2 ? ['Quelques à-coups', ''] : ['Saccadé', 'alerte'];
  return { parMin, titre, classe };
}

/** Première partie de ce jeu depuis une mise à jour qui oblige à refaire les shaders : ce qui a changé, ou null */
export function premiereDepuis(s, sessions) {
  const avant = sessions.filter((x) => x.jeu === s.jeu && x.debut < s.debut).reduce((a, x) => (!a || x.debut > a.debut ? x : a), null);
  if (!avant) return null;
  if (s.pilote && avant.pilote && s.pilote !== avant.pilote) return `le nouveau pilote graphique (${s.pilote})`;
  return s.maj_jeu && avant.maj_jeu && s.maj_jeu !== avant.maj_jeu ? 'la mise à jour du jeu' : null;
}

/**
 * `partie` : la session mesurée ; `habitude` : FPS moyens habituels du jeu, ou null.
 * { fps, ecart (%, null si rien à comparer), mot, alerte, conseil } : `conseil` est la chose la plus utile à savoir, la plus gênante d'abord.
 */
export function resumerPartie(partie, habitude = null) {
  const f = partie.saccades && partie.courbe?.length && partie.pas_s ? fluidite(partie) : null, l = partie.limite || {};
  const ecart = habitude > 0 ? Math.round((partie.moyenne / habitude - 1) * 100) : null;
  const gros = partie.fond?.find((x) => !x.fixe && x.cpu >= 3);
  if (partie.plantage) return { fps: Math.round(partie.moyenne), ecart, mot: partie.plantage.fige ? 'S\'est figé' : 'A planté', alerte: true, plante: true, conseil: expliquerModule(partie.plantage.module).texte };
  const conseil = l.genre === 'chaleur' ? 'Ta carte graphique a ralenti à cause de la chaleur.'
    : l.vram >= 97 ? 'Mémoire vidéo pleine : baisse la qualité des textures.'
    : ramPleine(l) ? 'Mémoire vive pleine : ferme ton navigateur et tes autres programmes avant de jouer.'
    : fautif(partie.connexion) ? `Du lag pendant que ${nomReseau(partie.connexion.telecharge.nom)} ${partie.connexion.telecharge.envoie ? 'envoyait des fichiers' : 'téléchargeait'} : mets-le en pause.`
    : partie.connexion?.genre === 'maison' ? 'Du lag entre ton PC et ta box : essaie un câble.'
    : partie.connexion?.genre === 'internet' ? 'Du lag côté Internet, pas de chez toi.'
    : partie.pilotes && juger(partie.pilotes).etat === 'mauvais' ? `${juger(partie.pilotes).titre}. ${juger(partie.pilotes).conseil}`
    : f?.classe && partie.saccades.rythme ? `Des saccades toutes les ${Math.round(partie.saccades.rythme)} s : sûrement un programme de fond.`
    : gros ? `${nomProgramme(gros.nom)} prenait ${gros.cpu.toFixed(1).replace('.', ',')} % de ton processeur.`
    : fatigue(partie) ? `Le jeu a ralenti petit à petit. ${conseilFatigue(fatigue(partie))}`
    : ecart != null && ecart <= -8 ? 'Moins de FPS que d\'habitude.'
    : partie.temp_gpu >= 85 ? `Carte graphique jusqu'à ${partie.temp_gpu} °C : c'est chaud.`
    : partie.temp_cpu >= 90 ? `Processeur à ${partie.temp_cpu} °C : c'est chaud, vérifie son ventilateur ou ta pompe.`
    : 'Rien à signaler, ton PC a bien tourné.';
  return { fps: Math.round(partie.moyenne), ecart, mot: f?.titre ?? null, alerte: !!f?.classe, conseil };
}
