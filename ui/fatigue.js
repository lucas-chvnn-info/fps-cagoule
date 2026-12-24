// Un jeu qui ralentit au fil de la partie (mémoire qui se remplit, PC qui chauffe), d'après la courbe des FPS.

const mediane = (l) => { const t = [...l].sort((a, b) => a - b), m = t.length >> 1; return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2; };

/** `s` : une partie. { pct (FPS perdus), minute (quand ça commence), chaleur } ou null si ses FPS tiennent */
export function fatigue(s) {
  const pas = s?.pas_s, minutes = (s?.courbe?.length || 0) * pas / 60;
  if (!(minutes >= 40)) return null;
  // Les trois premières minutes sont souvent un menu ou un chargement
  const debut = Math.ceil(180 / pas), c = s.courbe.slice(debut).filter((v) => v > 0), n = c.length;
  if (n < 24) return null;
  const q = [0, 1, 2, 3].map((i) => mediane(c.slice(Math.floor((i * n) / 4), Math.floor(((i + 1) * n) / 4)))), pct = Math.round((1 - q[3] / q[0]) * 100);
  // Une vraie fatigue descend petit à petit : un simple changement de carte fait une marche, puis remonte
  if (pct < 10 || !q.every((v, i) => !i || v <= q[i - 1] * 1.02) || q[2] > q[0] * 0.97) return null;
  const seuil = (q[0] + q[3]) / 2, large = Math.max(3, Math.round(n / 12));
  let i = n - large;
  while (i > 0 && mediane(c.slice(i - 1, i - 1 + large)) < seuil) i--;
  const t = s.temps || [], chaud = t.length >= 8 && mediane(t.slice(-Math.ceil(t.length / 4))) >= 83 && mediane(t.slice(-Math.ceil(t.length / 4))) - mediane(t.slice(0, Math.ceil(t.length / 4))) >= 4;
  return { pct, minute: Math.round(((debut + i) * pas) / 60), chaleur: chaud || s.limite?.genre === 'chaleur' };
}

/** Le jeu ralentit-il d'habitude ? Au moins deux des cinq dernières longues parties : { jeu, pct, minute, chaleur }, sinon null */
export function fatigueHabituelle(sessions) {
  const parJeu = Map.groupBy ? Map.groupBy(sessions, (s) => s.jeu) : sessions.reduce((m, s) => m.set(s.jeu, [...(m.get(s.jeu) || []), s]), new Map());
  let pire = null;
  for (const [jeu, l] of parJeu) {
    const longues = l.filter((s) => s.courbe?.length * s.pas_s >= 2400).sort((a, b) => a.debut - b.debut).slice(-5), f = longues.map(fatigue).filter(Boolean);
    if (f.length < 2 || f.length * 2 < longues.length) continue;
    const r = { jeu, pct: Math.round(mediane(f.map((x) => x.pct))), minute: Math.round(mediane(f.map((x) => x.minute))), chaleur: f.filter((x) => x.chaleur).length * 2 >= f.length };
    if (!pire || r.pct > pire.pct) pire = r;
  }
  return pire;
}
export const conseilFatigue = (f) => (f.chaleur ? 'Ton PC chauffe petit à petit : nettoie ses filtres et regarde ses ventilateurs.' : `Sa mémoire se remplit sans doute : relance le jeu toutes les ${Math.max(30, Math.round(f.minute / 10) * 10)} minutes environ.`);
