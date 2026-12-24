// Test d'endurance (sans affichage) : le PC garde-t-il ses performances quand il travaille longtemps ?

export const DUREE_S = 300, MIN_S = 90;
/** Au-delà, on arrête tout : le PC se protège seul, mais inutile d'insister */
export const LIMITES = { gpu: 92, cpu: 100 };

const mediane = (l) => { const t = l.filter((x) => x > 0).sort((a, b) => a - b); return t.length ? t[Math.floor(t.length / 2)] : null; };

/** Trop chaud : 'gpu', 'cpu' ou null. Deux relevés de suite, pour ne pas s'arrêter sur une mesure folle */
export function tropChaud(releves) {
  const d = releves.slice(-2);
  return d.length < 2 ? null : ['gpu', 'cpu'].find((k) => d.every((r) => r[k] >= LIMITES[k])) ?? null;
}

/** Mesure qui saute trop pour en tirer un avis (autre programme en même temps) : la moitié centrale s'étale sur plus de 15 % */
const irregulier = (l) => { const t = l.filter((x) => x > 0).sort((a, b) => a - b); return t.length < 5 || (t[Math.floor(t.length * 0.75)] - t[Math.floor(t.length * 0.25)]) / t[Math.floor(t.length / 2)] > 0.15; };

/** Part gardée (1 = tout) entre le début, une fois lancé, et les 30 dernières secondes */
export function garde(releves, champ) {
  const fin = releves.at(-1)?.t ?? 0, debut = releves.filter((r) => r.t >= 8 && r.t <= 25).map((r) => r[champ]), apres = releves.filter((r) => r.t > fin - 30).map((r) => r[champ]);
  return irregulier(debut) || irregulier(apres) ? null : mediane(apres) / mediane(debut);
}

/** `releves` : [{ t (s), gpu, cpu (°C ou null), images, travail }]. { titre, texte, alerte, resume, gpu: { max, garde }, cpu: { max, garde } } ; null si trop court */
export function jugerEndurance(releves) {
  const stop = tropChaud(releves), max = (k) => Math.max(0, ...releves.map((r) => r[k] || 0)) || null;
  const gpu = { max: max('gpu'), garde: garde(releves, 'images') }, cpu = { max: max('cpu'), garde: garde(releves, 'travail') };
  const fini = (titre, texte, resume, alerte = false) => ({ titre, texte, resume, alerte, gpu, cpu });
  if (stop) return fini(stop === 'gpu' ? 'Ta carte graphique est trop chaude' : 'Ton processeur est trop chaud', `Test arrêté à ${max(stop)} °C. Enlève la poussière et vérifie que ${stop === 'gpu' ? 'ses ventilateurs tournent' : 'son ventilateur ou ta pompe tourne'}.`, `${max(stop)} °C`, true);
  if ((releves.at(-1)?.t ?? 0) < MIN_S) return null;
  const pire = [[gpu, 'Ta carte graphique', 'l\'air du boîtier'], [cpu, 'Ton processeur', 'son refroidissement']].filter(([x]) => x.garde).sort((a, b) => a[0].garde - b[0].garde)[0];
  if (!pire) return fini('Mesure trop irrégulière', 'Un autre programme tournait sûrement en même temps. Ferme tout et recommence.', 'Mesure irrégulière');
  const perte = Math.round((1 - pire[0].garde) * 100);
  if (perte >= 12) return fini(`${pire[1]} ralentit`, `Elle perd ${perte} % après quelques minutes : regarde ${pire[2]}.`.replace(/^Elle/, pire[0] === cpu ? 'Il' : 'Elle'), `−${perte} %`, true);
  if (perte >= 6) return fini('Ton PC s\'essouffle un peu', `${pire[1]} perd ${perte} % en chauffant. Rien de grave, mais un nettoyage peut aider.`, `−${perte} %`);
  return fini('Ton PC tient la distance', 'Aucune baisse, même à fond pendant plusieurs minutes.', 'Tient bien');
}

/** Essais gardés, du plus ancien au plus récent : [{ date (s), resume, gpu, cpu }]. `ancien` : le seul essai gardé par les versions d'avant, sans date */
export function ajouterEssai(essais, essai, ancien = null) {
  const avant = Array.isArray(essais) ? essais.filter((e) => e && typeof e === 'object') : ancien ? [ancien] : [];
  return [...avant, essai].slice(-10);
}

/**
 * Ce qui a changé depuis l'essai d'avant : { texte, mieux } ou null. En dessous de 3 °C, c'est la pièce ou le hasard.
 * Un essai arrêté tôt n'a pas eu le temps de chauffer : il ne se compare pas.
 */
export function comparerEssais(essais) {
  const [a, b] = (essais || []).filter((e) => !e.court).slice(-2);
  if (!b) return null;
  const ecarts = [['gpu', 'carte graphique'], ['cpu', 'processeur']].filter(([k]) => a[k] && b[k]).map(([k, nom]) => ({ nom, d: Math.round(b[k]) - Math.round(a[k]) }));
  if (!ecarts.length) return null;
  const nets = ecarts.filter((e) => Math.abs(e.d) >= 3);
  if (!nets.length) return { texte: 'Même chaleur qu\'au test d\'avant', mieux: null };
  return { texte: `${nets.map((e) => `${e.nom} ${e.d > 0 ? '+' : '−'}${Math.abs(e.d)} °C`).join(', ')} depuis le test d'avant`.replace(/^./, (c) => c.toUpperCase()), mieux: nets.every((e) => e.d < 0) ? true : nets.every((e) => e.d > 0) ? false : null };
}
