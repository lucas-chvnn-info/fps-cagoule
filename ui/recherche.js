// Barre de commande (Ctrl+K) : classement des résultats, tolérant aux fautes de frappe (sans affichage).

export const sansAccents = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Vrai si `a` devient `b` (ou son début) avec une seule lettre ajoutée, oubliée, changée ou inversée */
export function presque(a, b) {
  if (a.length < 4) return false;
  for (const fin of [b.slice(0, a.length - 1), b.slice(0, a.length), b.slice(0, a.length + 1)]) {
    if (fin.length < a.length - 1) continue;
    let i = 0, j = 0;
    while (i < a.length && i < fin.length && a[i] === fin[i]) i++;
    while (j < a.length - i && j < fin.length - i && a[a.length - 1 - j] === fin[fin.length - 1 - j]) j++;
    const [ra, rb] = [a.length - i - j, fin.length - i - j];
    if (Math.max(ra, rb) <= 1 || (ra === 2 && rb === 2 && a[i] === fin[i + 1] && a[i + 1] === fin[i])) return true;
  }
  return false;
}

/** Note d'un mot tapé face à une entrée ; 0 : rien à voir */
function noter(mot, titre, mots, sous) {
  if (titre.startsWith(mot)) return 5;
  if (titre.split(/[^a-z0-9]+/).some((m) => m.startsWith(mot))) return 4;
  if (titre.includes(mot)) return 3;
  if (mots.split(/\s+/).some((m) => m.startsWith(mot))) return 2;
  if (mots.includes(mot) || sous.includes(mot)) return 1;
  return `${titre} ${mots}`.split(/[^a-z0-9]+/).some((m) => presque(mot, m)) ? 0.5 : 0;
}

/** `entrees` : `{ titre, sous, mots, poids }`. Renvoie les meilleures, sans doublon. */
export function classer(entrees, texte, max = 9) {
  const tapes = sansAccents(texte).split(/\s+/).filter(Boolean), vus = new Set();
  if (!tapes.length) return [];
  return entrees
    .map((e, rang) => {
      const [titre, mots, sous] = [e.titre, e.mots, e.sous].map(sansAccents), notes = tapes.map((m) => noter(m, titre, mots, sous));
      return notes.every(Boolean) && { e, rang, note: (e.poids || 0) + notes.reduce((a, b) => a + b, 0) * 2 };
    })
    .filter((r) => r && !vus.has(r.e.titre + r.e.sous) && vus.add(r.e.titre + r.e.sous))
    .sort((a, b) => b.note - a.note || a.rang - b.rang)
    .slice(0, max)
    .map((r) => r.e);
}
