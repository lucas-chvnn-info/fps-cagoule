// Un jeu a-t-il perdu ses réglages (mise à jour, plantage) ? D'après les copies gardées après chaque partie.

const MINI = 8, PART = 0.25;

const gros = (x) => x.differences >= MINI && x.differences >= x.lignes * PART;

/**
 * `configs` : réponse de `jeux_configs` ; `vues` : { jeu: heure } des alertes déjà traitées (cette copie et les plus anciennes).
 * Le premier jeu touché, ou null : { id, nom, t, differences }
 */
export function remiseAZero(configs, vues = {}) {
  for (const c of configs) {
    // Réglages optimisés par l'app : c'est elle qui vient de les changer
    if (c.en_cours || c.optimise) continue;
    // Les copies vont de la plus récente à la plus ancienne ; celles d'après la remise à zéro diffèrent peu
    const x = c.copies?.find(gros);
    if (x && x.t > (vues[c.id] || 0)) return { id: c.id, nom: c.nom, t: x.t, differences: x.differences };
  }
  return null;
}

/** Heure à retenir une fois les réglages remis : l'état remis à zéro, gardé aussi, ne doit pas alerter à son tour */
export const vuJusqua = (config) => config?.copies?.find(gros)?.t ?? 0;
