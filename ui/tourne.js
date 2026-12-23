// « Ça tourne chez moi ? » (sans affichage) : config demandée par un jeu Steam contre celle du PC.
// Les notes sont des ordres de grandeur en jeu, 100 = RTX 3060 ou Ryzen 5 5600X. Elles servent à comparer, pas à prédire des FPS.

const liste = (t) => Object.fromEntries(t.trim().split(/\s*,\s*/).map((x) => { const i = x.lastIndexOf(' '); return [x.slice(0, i), Number(x.slice(i + 1))]; }));
const NVIDIA = liste(`460 8, 560 10, 560 ti 12, 570 14, 580 16, 650 9, 650 ti 13, 660 21, 660 ti 24, 670 27, 680 30, 710 3, 730 5, 740 7, 750 17, 750 ti 20, 760 26, 770 32, 780 40, 780 ti 48,
  950 25, 960 29, 970 47, 980 55, 980 ti 68, 1030 13, 1050 25, 1050 ti 31, 1060 51, 1060 3gb 46, 1070 68, 1070 ti 76, 1080 83, 1080 ti 105, 1630 26, 1650 38, 1650 super 50, 1660 61, 1660 super 69, 1660 ti 70,
  2050 45, 2060 85, 2060 super 97, 2070 99, 2070 super 113, 2080 118, 2080 super 124, 2080 ti 144, 3050 72, 3060 100, 3060 ti 132, 3070 150, 3070 ti 159, 3080 195, 3080 ti 218, 3090 221, 3090 ti 244,
  4050 90, 4060 118, 4060 ti 144, 4070 187, 4070 super 217, 4070 ti 230, 4070 ti super 250, 4080 290, 4080 super 295, 4090 370, 5050 110, 5060 142, 5060 ti 168, 5070 228, 5070 ti 290, 5080 330, 5090 490`);
const AMD = liste(`5770 6, 6850 9, 6870 10, 6950 12, 6970 14, 7750 8, 7770 12, 7790 15, 7850 20, 7870 25, 7950 29, 7970 35, 260 15, 260x 16, 270 23, 270x 26, 280 31, 280x 36, 285 34, 290 49, 290x 53, 360 16, 370 23, 380 36, 380x 39, 390 52, 390x 56, fury 62,
  460 19, 470 43, 480 49, 550 12, 560 21, 570 44, 580 51, 590 56, vega 56 70, vega 64 78, 5300 40, 5500 48, 5500 xt 53, 5600 80, 5600 xt 86, 5700 96, 5700 xt 107, 6300 25, 6400 37, 6500 xt 49, 6600 98, 6600 xt 115, 6650 xt 118, 6700 120, 6700 xt 141, 6750 xt 149,
  6800 178, 6800 xt 208, 6900 xt 224, 6950 xt 240, 7600 123, 7600 xt 130, 7700 xt 178, 7800 xt 214, 7900 gre 230, 7900 xt 268, 7900 xtx 313, 9060 125, 9060 xt 160, 9070 255, 9070 xt 290, 610m 7, 660m 18, 680m 24, 760m 21, 780m 28, 880m 32, 890m 36`);
const INTEL = liste('a310 25, a380 36, a580 88, a750 101, a770 110, b570 118, b580 135, 4000 4, 4400 4, 4600 5, 520 5, 530 5, 610 4, 620 6, 630 6, 730 6, 750 8, 770 9');
const TABLES = { n: NVIDIA, a: AMD, i: INTEL };

const net = (t) => String(t ?? '').replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;|[®™©\u3000]|\((?:r|tm|c)\)/gi, ' ').replace(/[(),;/|]/g, ' $& ').toLowerCase().replace(/\s+/g, ' ');

/** Cartes graphiques citées dans un texte : [{ marque: 'n' | 'a' | 'i', note }] */
export function cartesCitees(texte) {
  const t = net(texte), l = [];
  let marque = null;
  for (const m of t.matchAll(/(nvidia|geforce|gforce|\b[rg]tx|\bgt\b)|(\bamd\b|\bati\b|radeon|\brx(?=[\s\d])|\br[579]\b)|(intel|\barc\b|iris|\buhd\b)|vega\s*(56|64)\b|\b([ab]?\d{3,4}m?)\s*-?\s*(ti super|ti|super|xtx|xt|gre|x)?\b(?:\s*(3)\s*gb\b)?/g)) {
    if (m[1]) marque = 'n';
    else if (m[2]) marque = 'a';
    else if (m[3]) marque = 'i';
    else if (m[4]) l.push({ marque: 'a', note: AMD[`vega ${m[4]}`] });
    else if (marque || /^[ab]\d/.test(m[5])) {
      const q = /^[ab]\d/.test(m[5]) ? 'i' : marque, table = TABLES[q], nom = m[6] ? `${m[5]}${m[6] === 'x' ? 'x' : ` ${m[6]}`}` : m[5];
      const note = (m[7] && table[`${nom} 3gb`]) || table[nom] || table[m[5]];
      if (note) l.push({ marque: q, note });
    }
  }
  // Puce intégrée sans numéro
  if (!l.length && /iris xe/.test(t)) l.push({ marque: 'i', note: 14 });
  if (!l.length && /radeon.{0,8}graphics|vega/.test(t)) l.push({ marque: 'a', note: 11 });
  return l;
}

const INTEL_GEN = { 1: 35, 2: 45, 3: 48, 4: 54, 5: 56, 6: 60, 7: 64, 8: 74, 9: 78, 10: 84, 11: 90, 12: 107, 13: 116, 14: 118 };
const AMD_GEN = { 1: 60, 2: 68, 3: 84, 4: 82, 5: 100, 6: 96, 7: 117, 8: 105, 9: 124 };
const NIVEAU = { 3: 0.87, 5: 1, 7: 1.05, 9: 1.08 };

/** Processeurs cités : [{ marque, note }]. « i5 » seul, sans modèle, ne dit rien */
export function processeursCites(texte) {
  const t = net(texte), l = [];
  for (const m of t.matchAll(/\bi([3579])\s*-?\s*(\d{3,5})([a-z]{0,2})\b|\bultra\s*([579])\s*(\d{3})([a-z]{0,2})\b|\b(?:ryzen|r)\s*([3579])?\s*-?\s*(?:pro\s*)?(\d{4})\s*(x3d|[a-z]{0,2})\b|\bfx\s*-?\s*(\d{4})|(core 2|pentium|phenom|athlon|dual[ -]core|celeron)/g)) {
    if (m[1]) {
      const n = m[2], gen = n.length === 3 ? 1 : n.length === 5 || /^1[0-4]\d\dg?/.test(n) && n.length === 4 && /g|u|p/.test(m[3]) ? Number(n.slice(0, 2)) : Number(n[0]);
      if (INTEL_GEN[gen]) l.push({ marque: 'i', note: INTEL_GEN[gen] * NIVEAU[m[1]] * (/u|y/.test(m[3]) ? 0.75 : /h/.test(m[3]) ? 0.92 : 1) });
    } else if (m[4]) l.push({ marque: 'i', note: 116 * NIVEAU[m[4]] * (/u|v/.test(m[6]) ? 0.8 : 1) });
    else if (m[8]) {
      const gen = Number(m[8][0]);
      if (AMD_GEN[gen]) l.push({ marque: 'a', note: AMD_GEN[gen] * NIVEAU[m[7] || 5] * (m[9] === 'x3d' ? 1.18 : /u/.test(m[9]) ? 0.75 : /h/.test(m[9]) ? 0.92 : 1) });
    } else l.push({ marque: m[10] ? 'a' : 'x', note: m[10] ? 38 : 20 });
  }
  return l;
}

/** Une ligne de la config demandée : « Processor: … » */
function champ(html, noms) {
  const m = new RegExp(`(?:${noms})\\s*:?\\s*</strong>\\s*:?([^]*?)(?:<br|</li|$)`, 'i').exec(html || '');
  return m ? m[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '';
}
const enGo = (t) => { const m = /([\d.,]+)\s*(tb|gb|mb|go|mo)/i.exec(t); return m ? Number(m[1].replace(',', '.')) * { t: 1000, g: 1, m: 0.001 }[m[2][0].toLowerCase()] : null; };

/** Config demandée, en notes : { gpu: [cartes], cpu: [processeurs], ram, place }, ou null si Steam n'en donne pas */
export function lireConfig(html) {
  if (!html) return null;
  const textes = { gpu: champ(html, 'Graphics|Video Card|Video'), cpu: champ(html, 'Processor|CPU') };
  const c = { textes, gpu: cartesCitees(textes.gpu), cpu: processeursCites(textes.cpu), ram: enGo(champ(html, 'Memory|RAM')), place: enGo(champ(html, 'Storage|Hard Drive|Hard Disk Space|HDD')) };
  return c.gpu.length || c.cpu.length || c.ram || c.place ? c : null;
}

/** Note à atteindre : les modèles de ma marque d'abord (le moins puissant cité suffit), sinon celui du milieu */
export function aAtteindre(cites, marque) {
  if (!cites?.length) return null;
  const l = cites.map((x) => x.note).sort((a, b) => a - b), miens = cites.filter((x) => x.marque === marque).map((x) => x.note);
  return miens.length ? Math.min(...miens) : l[(l.length - 1) >> 1];
}

/** Mon PC depuis l'analyse : { gpu: { nom, marque, note }, cpu, ram, libre } ; note null si le modèle est inconnu */
export function monPc(a, libreGo) {
  const cartes = (a?.gpus || []).map((g) => { const [c] = cartesCitees(g.nom), portable = /laptop|mobile|max-q/i.test(g.nom); return { nom: g.nom, marque: c?.marque, note: c ? c.note * (portable ? 0.8 : 1) : null }; });
  const gpu = cartes.sort((x, y) => (y.note ?? 0) - (x.note ?? 0))[0] || { note: null }, [p] = processeursCites(a?.cpu?.nom);
  return { gpu, cpu: { nom: a?.cpu?.nom, marque: p?.marque, note: p?.note ?? null }, ram: Math.round((a?.ram || []).reduce((t, b) => t + Number(b.capacite || 0), 0) / 2 ** 30) || null, libre: libreGo };
}

const PIECES = { gpu: 'Ta carte graphique', cpu: 'Ton processeur', ram: 'Ta mémoire' };
/**
 * Verdict : { niveau: 0 à 4 ou null, titre, detail, lignes: [{ id, nom, moi, min, rec, ok }], place }.
 * 0 : non ; 1 : de justesse ; 2 : oui ; 3 : bien ; 4 : à fond.
 */
export function juger(pc, min, rec) {
  const lignes = [];
  for (const [id, nom] of [['gpu', 'Carte graphique'], ['cpu', 'Processeur']]) {
    const m = aAtteindre(min?.[id], pc[id].marque), r = aAtteindre(rec?.[id], pc[id].marque);
    // Certains éditeurs demandent plus au minimum qu'en recommandé : on garde l'ordre logique
    if (pc[id].note && (m || r)) lignes.push({ id, nom, moi: pc[id].note, min: m ?? r, rec: r && Math.max(r, m ?? 0) });
  }
  if (pc.ram && (min?.ram || rec?.ram)) lignes.push({ id: 'ram', nom: 'Mémoire', moi: pc.ram, min: min?.ram ?? rec.ram, rec: rec?.ram ?? null, unite: 'Go' });
  for (const l of lignes) {
    const a = l.moi / l.min, b = l.rec ? l.moi / l.rec : a / 1.8;
    // 8 % de marge : les notes ne sont pas plus précises que ça
    l.niveau = a < 0.75 ? 0 : a < 0.92 ? 1 : b < 0.92 ? 2 : b < 1.5 || l.id === 'ram' ? 3 : 4;
  }
  const taille = rec?.place ?? min?.place ?? null, place = taille && pc.libre != null ? { demande: taille, libre: pc.libre, manque: Math.max(0, Math.ceil(taille - pc.libre)) } : null;
  const puissance = lignes.filter((l) => l.id !== 'ram');
  // Vieux jeu ou petit jeu : aucun modèle cité, et presque pas de mémoire demandée
  if (!puissance.length && lignes[0]?.min <= 4 && lignes[0].niveau >= 2) return { niveau: 3, titre: 'Ça tourne bien', detail: 'C\'est un jeu léger.', lignes, place };
  // Pièce citée par l'éditeur, mais la mienne n'est pas dans les tables : c'est l'app qui ne sait pas
  const inconnue = (id) => !pc[id].note && !!(min?.[id]?.length || rec?.[id]?.length);
  const inconnues = ['gpu', 'cpu'].filter(inconnue).map((id) => ({ gpu: 'ta carte graphique', cpu: 'ton processeur' }[id])).join(' ni ');
  if (!puissance.length) return { niveau: null, titre: 'Difficile à dire', detail: inconnues ? `Je ne reconnais pas ${inconnues}.` : 'L\'éditeur ne cite aucun modèle précis.', lignes, place };
  const bas = Math.min(...lignes.map((l) => l.niveau)), coupable = lignes.find((l) => l.niveau === bas), gpu = lignes.find((l) => l.id === 'gpu');
  // « À fond » dépend surtout de la carte graphique
  const niveau = bas >= 3 && gpu ? gpu.niveau : Math.min(bas, 3);
  const titre = ['Ça va ramer', 'De justesse', 'Ça tourne', 'Ça tourne bien', 'Ça tourne à fond'][niveau];
  const detail = [`${PIECES[coupable.id]} est loin de ce qu'il faut.`, `${PIECES[coupable.id]} est un peu en dessous du minimum.`, 'Baisse un peu les graphismes.', 'Ton PC a ce que l\'éditeur recommande.', 'Ton PC a bien plus que le recommandé.'][niveau];
  const texte = niveau === 2 && coupable.niveau === 2 ? `${PIECES[coupable.id]} est entre le minimum et le recommandé : baisse un peu les graphismes.` : detail;
  return { niveau, titre, detail: gpu ? texte : inconnue('gpu') ? `${texte} Mais je ne reconnais pas ta carte graphique.` : `${texte} La carte graphique demandée n'est pas précisée.`, lignes, place };
}
