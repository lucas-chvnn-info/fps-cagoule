// Deux parties du même jeu côte à côte : quels écarts comptent vraiment ?

/** Les parties à proposer face à `s`, de la plus récente à la plus ancienne (ordre de `sessions`) */
export const adversaires = (sessions, s) => sessions.filter((x) => x !== s && x.jeu === s.jeu && x.courbe?.length >= 10).slice(0, 40);

/** Courbe étirée ou resserrée sur `n` points : on compare le début au début et la fin à la fin */
export function etirer(courbe, n) {
  return Array.from({ length: n }, (_, i) => {
    const p = n === 1 ? 0 : (i / (n - 1)) * (courbe.length - 1), a = Math.floor(p), b = Math.min(courbe.length - 1, a + 1);
    return courbe[a] + (courbe[b] - courbe[a]) * (p - a);
  });
}

const parMinute = (s) => (s.saccades && s.duree_s >= 60 ? s.saccades.nombre / (s.duree_s / 60) : null);

/** Lignes { nom, ici, la, texte, sens } ; `sens` : 1 mieux, -1 moins bien, 0 écart trop petit pour compter */
export function comparerParties(s, autre) {
  const l = [];
  const pct = (nom, a, b, seuil) => {
    if (!(a > 0) || !(b > 0)) return;
    const e = (a / b - 1) * 100;
    l.push({ nom, ici: Math.round(a), la: Math.round(b), ecart: `${e >= 0 ? '+' : '−'}${Math.abs(Math.round(e))} %`, sens: Math.abs(e) < seuil ? 0 : Math.sign(e) });
  };
  pct('FPS moyen', s.moyenne, autre.moyenne, 3);
  // Les pires moments varient beaucoup d'une partie à l'autre : il faut un écart plus grand
  pct('1 % low', s.low1, autre.low1, 6);
  for (const [nom, cle] of [['Carte graphique', 'temp_gpu'], ['Processeur', 'temp_cpu']]) {
    if (!s[cle] || !autre[cle]) continue;
    const e = s[cle] - autre[cle];
    l.push({ nom, ici: `${s[cle]} °C`, la: `${autre[cle]} °C`, ecart: `${e >= 0 ? '+' : '−'}${Math.abs(e)} °C`, sens: Math.abs(e) < 4 ? 0 : -Math.sign(e) });
  }
  const a = parMinute(s), b = parMinute(autre), f = (v) => v.toLocaleString('fr-CH', { maximumFractionDigits: 1 });
  if (a != null && b != null) l.push({ nom: 'Saccades par minute', ici: f(a), la: f(b), ecart: `${a >= b ? '+' : '−'}${f(Math.abs(a - b))}`, sens: Math.abs(a - b) < 0.7 ? 0 : a < b ? 1 : -1 });
  return l;
}

/** Ce qui était différent entre les deux, pour ne pas tirer de mauvaise conclusion */
export function differences(s, autre) {
  const d = [];
  if (!!s.boost !== !!autre.boost) d.push(s.boost ? 'boost seulement sur celle-ci' : 'boost seulement sur l\'autre');
  if (s.pilote && autre.pilote && s.pilote !== autre.pilote) d.push(`pilote ${s.pilote} contre ${autre.pilote}`);
  return d;
}
