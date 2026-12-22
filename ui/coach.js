// Coach R6 : quelques conseils tirés de tes propres parties. Calcul pur, prudent avec les petits nombres :
// une map jouée 3 fois ne donne jamais un conseil.
import { regrouper } from './chaleur3d.js';

const PARTIES_MIN = 5, MANCHES_MIN = 8, CAMP_MIN = 15, MORTS_MIN = 3;
/** Taux ramené vers ta moyenne quand il y a peu de parties : 1 sur 5 pèse moins que 4 sur 20 */
const prudent = (gagnees, total, moyen, poids) => (gagnees + poids * moyen) / (total + poids);
const s = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** `bilan` : r6_bilan ; `manches` : r6_lieux. Renvoie [{ genre, titre, detail, map?, points?, operateur? }], 4 au plus. */
export function conseils(bilan, manches = []) {
  const out = [], maps = (bilan?.maps || []).filter((m) => m.connues >= PARTIES_MIN);
  const connues = maps.reduce((t, m) => t + m.connues, 0), moyen = connues ? maps.reduce((t, m) => t + m.gagnees, 0) / connues : 0.5;
  if (maps.length >= 3) {
    const tri = maps.map((m) => ({ m, v: prudent(m.gagnees, m.connues, moyen, 4) })).sort((a, b) => a.v - b.v);
    const pire = tri[0], mieux = tri.at(-1), dire = ({ m }) => `${s(m.gagnees, 'victoire')} sur ${s(m.connues, 'partie')}`;
    if (pire.v <= moyen - 0.08) out.push({ genre: 'ban', titre: `Bannis ${pire.m.nom}`, detail: dire(pire), map: pire.m.nom });
    if (mieux.v >= moyen + 0.08) out.push({ genre: 'map', titre: `Garde ${mieux.m.nom}`, detail: dire(mieux), map: mieux.m.nom });
  }
  // L'endroit où tu meurs le plus souvent, toutes maps confondues
  const parMap = {};
  for (const m of manches) for (const l of m.lieux) if (!l.kill) (parMap[m.map] ||= []).push({ ...l, attaque: m.attaque });
  let piege = null;
  for (const [map, points] of Object.entries(parMap)) {
    const g = points.length >= MORTS_MIN ? regrouper(points)[0] : null;
    if (g && g.points.length >= MORTS_MIN && g.points.length > (piege?.n || 0)) piege = { map, n: g.points.length, centre: g.centre, camp: g.points.every((p) => p.attaque) ? ' en attaque' : g.points.every((p) => p.attaque === false) ? ' en défense' : '' };
  }
  if (piege) out.push({ genre: 'mort', titre: `Change d'endroit sur ${piege.map}`, detail: `${piege.n} morts au même endroit${piege.camp}`, map: piege.map, centre: piege.centre });
  // Opérateur le plus rentable
  const ops = (bilan?.operateurs || []).filter((o) => o.manches >= MANCHES_MIN), total = ops.reduce((t, o) => ({ k: t.k + o.kills, m: t.m + o.morts }), { k: 0, m: 0 });
  if (ops.length >= 3 && total.m) {
    const base = total.k / total.m, note = (o) => (o.kills + 6 * base) / (o.morts + 6), o = ops.reduce((a, b) => (note(b) > note(a) ? b : a));
    if (note(o) >= base * 1.12) out.push({ genre: 'operateur', titre: `Prends ${o.nom} plus souvent`, detail: `KD ${(o.kills / Math.max(1, o.morts)).toFixed(2)} sur ${s(o.manches, 'manche')}`, operateur: o.nom });
  }
  const a = bilan?.attaque, d = bilan?.defense;
  if (a?.connues >= CAMP_MIN && d?.connues >= CAMP_MIN) {
    const x = (100 * a.gagnees) / a.connues, y = (100 * d.gagnees) / d.connues;
    if (Math.abs(x - y) >= 10) out.push({ genre: 'camp', titre: `Travaille ${x < y ? "l'attaque" : 'la défense'}`, detail: `${Math.round(Math.min(x, y))} % de manches gagnées, contre ${Math.round(Math.max(x, y))} % ${x < y ? 'en défense' : 'en attaque'}` });
  }
  return out.slice(0, 4);
}
