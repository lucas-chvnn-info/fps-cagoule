// Ton PC en 3D : ce que l'app reconnaît toute seule (watercooling, nombre de ventilateurs) et ce que tu choisis à la main.

/** Watercoolings reconnus par leur identifiant USB (liste du projet libre liquidctl) : nom et taille du radiateur en mm si elle est sûre */
const AIO = {
  '1E71:170E': ['NZXT Kraken X'], '1E71:1715': ['NZXT Kraken M22', 120], '1E71:2007': ['NZXT Kraken X'], '1E71:2014': ['NZXT Kraken X'], '1E71:3008': ['NZXT Kraken Z'],
  '1E71:300C': ['NZXT Kraken Elite'], '1E71:300E': ['NZXT Kraken'], '1E71:3012': ['NZXT Kraken Elite RGB'], '1E71:3014': ['NZXT Kraken Plus'], '2433:B200': ['Watercooling Asetek'],
  '1B1C:0C02': ['Corsair H80i GT', 120], '1B1C:0C03': ['Corsair H100i GTX', 240], '1B1C:0C07': ['Corsair H110i GTX', 280], '1B1C:0C08': ['Corsair H80i v2', 120], '1B1C:0C09': ['Corsair H100i v2', 240],
  '1B1C:0C0A': ['Corsair H115i', 280], '1B1C:0C12': ['Corsair H150i Pro', 360], '1B1C:0C13': ['Corsair H115i Pro', 280], '1B1C:0C15': ['Corsair H100i Pro', 240], '1B1C:0C17': ['Corsair H115i Platinum', 280],
  '1B1C:0C18': ['Corsair H100i Platinum', 240], '1B1C:0C19': ['Corsair H100i Platinum SE', 240], '1B1C:0C20': ['Corsair H100i Pro XT', 240], '1B1C:0C21': ['Corsair H115i Pro XT', 280], '1B1C:0C22': ['Corsair H150i Pro XT', 360],
  '1B1C:0C29': ['Corsair H60i Pro XT', 120], '1B1C:0C35': ['Corsair H100i Elite', 240], '1B1C:0C36': ['Corsair H115i Elite', 280], '1B1C:0C37': ['Corsair H150i Elite', 360], '1B1C:0C40': ['Corsair H100i Elite', 240], '1B1C:0C41': ['Corsair H150i Elite', 360],
  '0B05:1887': ['ASUS Ryuo', 240],
};
const NOMS = /kraken|coreliquid|ryujin|ryuo|masterliquid|liquid (cooler|freezer)|hydro (series )?h\d|\bh(60|80|100|115|150|170)i\b|galahad|hydroshift|aorus waterforce|\baio\b|water ?cool/i;
const taille = (nom) => { const m = /\b(120|140|240|280|360|420)\b/.exec(nom) || []; const h = { 60: 120, 80: 120, 100: 240, 115: 280, 150: 360, 170: 420 }[/\bh(60|80|100|115|150|170)i/i.exec(nom)?.[1]]; const k = /kraken (?:x|z)?(4|5|6|7)[23]\b/i.exec(nom)?.[1]; return Number(m[1]) || h || (k && { 4: 140, 5: 240, 6: 280, 7: 360 }[k]) || null; };

/** Ce que l'analyse permet de savoir : { type: 'aio' | null, nom, radiateur, ventilos } */
export function detecter(a) {
  for (const u of [].concat(a?.refroidissement || [])) {
    const id = String(u?.id || '').toUpperCase(), nom = String(u?.nom || '');
    if (AIO[id]) return { type: 'aio', nom: AIO[id][0], radiateur: AIO[id][1] || taille(nom), ventilos: a?.ventilos?.nombre ?? null };
    if (NOMS.test(nom)) return { type: 'aio', nom, radiateur: taille(nom), ventilos: a?.ventilos?.nombre ?? null };
  }
  return { type: a?.ventilos?.pompe ? 'aio' : null, nom: a?.ventilos?.pompe ? 'Watercooling' : null, radiateur: null, ventilos: a?.ventilos?.nombre ?? null };
}

export const COULEURS = { bleu: [0.32, 0.55, 1], cyan: [0.2, 0.85, 0.95], violet: [0.62, 0.4, 1], rose: [1, 0.38, 0.72], vert: [0.3, 0.9, 0.5], blanc: [0.85, 0.9, 1] };
export const CHOIX = {
  forme: [['classique', 'Classique'], ['aquarium', 'Aquarium']],
  froid: [['air', 'Ventirad'], ['double', 'Double tour'], ['origine', "D'origine"], ['aio', 'Watercooling']],
  radiateur: [[120, '120'], [240, '240'], [360, '360']],
  place: [['dessus', 'En haut'], ['avant', 'Devant'], ['cote', 'À droite'], ['arriere', 'Derrière']],
  avant: [[0, '0'], [1, '1'], [2, '2'], [3, '3']],
  cote: [[0, '0'], [1, '1'], [2, '2'], [3, '3']],
  dessus: [[0, '0'], [1, '1'], [2, '2'], [3, '3']],
  dessous: [[0, '0'], [1, '1'], [2, '2'], [3, '3']],
  arriere: [[0, '0'], [1, '1']],
  boitier: [['noir', 'Noir'], ['blanc', 'Blanc']],
  lumiere: Object.keys(COULEURS).map((c) => [c, c[0].toUpperCase() + c.slice(1)]),
};
const valide = (cle, v) => CHOIX[cle].some(([x]) => x === v);

/** Un choix qui n'a pas de sens pour ce boîtier n'est pas proposé : un aquarium a une vitre devant, un classique n'a rien à droite */
export const propose = (cle, v, c) => {
  const aquarium = c.forme === 'aquarium';
  if (cle === 'avant') return !aquarium;
  if (cle === 'cote' || cle === 'dessous') return aquarium;
  if (cle !== 'place') return true;
  return v !== (aquarium ? 'avant' : 'cote') && (v !== 'arriere' || c.radiateur === 120);
};
/** Choix gardés quand on change de forme : les ventilateurs devant, à droite et en bas repartent de l'habitude du nouveau boîtier */
export const changerForme = ({ avant, cote, dessous, place, ...c }, forme) => ({ ...c, forme, ...(place === 'dessus' || place === 'arriere' ? { place } : {}) });

/** Configuration affichée : tes choix, sinon la détection, sinon un PC courant */
export function configurer(a, choix) {
  const d = detecter(a), c = { forme: 'classique', froid: d.type || 'air', radiateur: null, place: null, avant: 3, cote: 0, dessus: 0, dessous: 0, arriere: 1, boitier: 'noir', lumiere: 'bleu' };
  // 280 et 420 : même nombre de ventilateurs que 240 et 360
  c.radiateur = { 120: 120, 140: 120, 240: 240, 280: 240, 360: 360, 420: 360 }[d.radiateur] || 240;
  if (choix?.forme === 'aquarium') Object.assign(c, { avant: 0, cote: 3 });
  for (const k of Object.keys(CHOIX)) if (choix && valide(k, choix[k])) c[k] = choix[k];
  if (!choix || !valide('place', choix.place)) c.place = c.radiateur === 120 ? 'arriere' : 'dessus';
  if (!propose('place', c.place, c)) c.place = 'dessus';
  for (const k of ['avant', 'cote', 'dessous']) if (!propose(k, 0, c)) c[k] = 0;
  // Nombre de ventilateurs mesuré : réparti derrière, puis devant, puis en haut (celui du processeur et ceux du radiateur ne comptent pas)
  if (d.ventilos != null && !['avant', 'cote', 'dessus', 'dessous', 'arriere'].some((k) => choix && valide(k, choix[k]))) {
    let n = Math.max(0, d.ventilos - (c.froid === 'aio' ? c.radiateur / 120 : 1));
    // Un ou zéro : ils passent sans doute par un hub, qui n'en montre qu'un. On garde le boîtier courant.
    if (n >= 2) {
      c.arriere = 1; n -= 1;
      const large = c.forme === 'aquarium' ? 'cote' : 'avant';
      c[large] = Math.min(3, n); n -= c[large];
      c.dessus = Math.min(3, n); n -= c.dessus;
      if (c.forme === 'aquarium') c.dessous = Math.min(3, n);
    }
  }
  // Un radiateur occupe la place des ventilateurs du même côté
  if (c.froid === 'aio') c[c.place] = 0;
  return c;
}
/** Phrase courte : ce que l'app a trouvé toute seule */
export function phraseDetection(a) {
  const d = detecter(a), l = [];
  if (d.nom) l.push(d.nom + (d.radiateur && !String(d.nom).includes(d.radiateur) ? ` (${d.radiateur} mm)` : ''));
  if (d.ventilos) l.push(`${d.ventilos} ventilateur${d.ventilos > 1 ? 's' : ''} en marche`);
  return l.length ? `Détecté : ${l.join(', ')}.` : 'Rien détecté tout seul : choisis ce que tu as.';
}
