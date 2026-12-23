// Micro (sans affichage) : bruit de la pièce, niveau de la voix, saturation, et l'avis qui va avec. Le son ne quitte pas le PC.

export const SILENCE_MS = 2000, VOIX_MS = 5000;
export const decibels = (x) => (x > 0 ? Math.max(-100, 20 * Math.log10(x)) : -100);
const rang = (l, p) => { const t = [...l].sort((a, b) => a - b); return t.length ? t[Math.min(t.length - 1, Math.floor(t.length * p))] : -100; };

/** Force d'un morceau de son : { rms, crete } entre 0 et 1 */
export function mesurer(echantillons) {
  let somme = 0, crete = 0;
  for (const x of echantillons) { somme += x * x; crete = Math.max(crete, Math.abs(x)); }
  return { rms: Math.sqrt(somme / (echantillons.length || 1)), crete };
}

export function creerReleve() {
  const silence = [], voix = [];
  let debut = null, sature = 0;
  const r = {
    /** 'silence', puis 'voix', puis 'fini' */
    phase: 'silence', avancement: 0,
    lire({ rms, crete }, t) {
      if (r.phase === 'fini') return;
      debut ??= t;
      const duree = r.phase === 'silence' ? SILENCE_MS : VOIX_MS;
      // Les premiers instants d'un micro sont souvent vides ou claquent : on ne les compte pas
      if (r.phase !== 'silence' || t - debut > 300) (r.phase === 'silence' ? silence : voix).push(decibels(rms));
      if (r.phase === 'voix' && crete >= 0.99) sature++;
      r.avancement = Math.min(1, (t - debut) / duree);
      if (r.avancement < 1) return;
      r.phase = r.phase === 'silence' ? 'voix' : 'fini';
      debut = t;
      r.avancement = 0;
    },
    /** En décibels, 0 étant le maximum : le bruit de la pièce, et la voix sans les pauses entre les mots */
    bilan: () => ({ bruit: rang(silence, 0.5), voix: rang(voix, 0.8), sature: voix.length ? sature / voix.length : 0 }),
  };
  return r;
}

/** { titre, texte, alerte } */
export function avisMicro({ bruit, voix, sature }) {
  if (voix < -75 && bruit < -75) return { titre: 'Ton micro n\'envoie rien', texte: 'Regarde s\'il est coupé : bouton sur le câble ou sur le micro.', alerte: true };
  if (voix - bruit < 6) return { titre: 'Je n\'entends pas ta voix', texte: 'Vérifie que Windows utilise le bon micro, puis recommence en parlant.', alerte: true };
  if (sature > 0.02) return { titre: 'Ton micro sature', texte: 'Ta voix grésille pour les autres : baisse le volume du micro dans Windows, ou éloigne-le un peu.', alerte: true };
  if (voix < -42) return { titre: 'On t\'entend à peine', texte: 'Monte le volume du micro dans Windows, ou rapproche-le de ta bouche.', alerte: true };
  if (voix - bruit < 18) return { titre: 'Beaucoup de bruit autour', texte: 'Tes ventilateurs ou la pièce couvrent ta voix : rapproche le micro et active la suppression du bruit de Discord.', alerte: true };
  return { titre: 'On t\'entend parfaitement', texte: 'Voix claire, peu de bruit autour.' };
}
