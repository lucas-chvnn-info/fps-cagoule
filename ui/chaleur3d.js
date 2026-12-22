// Carte de chaleur en 3D : où tu tues et où tu meurs sur une map de R6, toutes parties confondues.
// Chaque point est une lueur au sol ; les endroits qui reviennent montent en colonne de lumière.
import { creerVue3d, chargerPlan } from './vue3d.js';

const ROUGE = [1, 0.32, 0.38], BLEU = [0.36, 0.62, 1];
const RAYON = 28, HAUTEUR = 18; // décimètres : même coin de pièce, même étage

/** Regroupe les points proches, du groupe le plus fourni au moins fourni. `points` : [{ kill, moi: [x, y, z] }] */
export function regrouper(points, rayon = RAYON) {
  const n = points.length, voisins = points.map(() => []), libre = points.map(() => true);
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) {
    const a = points[i], b = points[j];
    if (a.kill === b.kill && Math.abs(a.moi[2] - b.moi[2]) <= HAUTEUR && Math.hypot(a.moi[0] - b.moi[0], a.moi[1] - b.moi[1]) <= rayon) { voisins[i].push(j); if (i !== j) voisins[j].push(i); }
  }
  const compte = voisins.map((v) => v.length), groupes = [];
  for (;;) {
    let m = -1;
    for (let i = 0; i < n; i++) if (libre[i] && (m < 0 || compte[i] > compte[m])) m = i;
    if (m < 0) break;
    const membres = voisins[m].filter((i) => libre[i]);
    for (const i of membres) { libre[i] = false; for (const j of voisins[i]) compte[j]--; }
    const moyenne = (k) => membres.reduce((s, i) => s + points[i].moi[k], 0) / membres.length;
    groupes.push({ kill: points[m].kill, centre: [moyenne(0), moyenne(1), moyenne(2)], points: membres.map((i) => points[i]) });
  }
  return groupes;
}

/** Points d'une map selon les filtres ; chacun garde sa manche (opérateur, camp) */
export function pointsDe(manches, { map, camp = '', genre = '' }) {
  return manches
    .filter((m) => m.map === map && (!camp || m.attaque === (camp === 'attaque')))
    .flatMap((m) => m.lieux.filter((l) => !genre || l.kill === (genre === 'kill')).map((l) => ({ ...l, operateur: m.operateur, attaque: m.attaque })));
}

/** « 5 morts ici », en quelques mots : opérateur le plus joué, têtes, moment */
export function resumer(g) {
  const n = g.points.length, compte = {};
  for (const p of g.points) if (p.operateur) compte[p.operateur] = (compte[p.operateur] || 0) + 1;
  const [op, fois] = Object.entries(compte).sort((a, b) => b[1] - a[1])[0] || [], tetes = g.points.filter((p) => p.headshot).length, attaque = g.points.filter((p) => p.attaque).length;
  return {
    titre: `${n} ${g.kill ? 'kill' : 'mort'}${n > 1 ? 's' : ''} ici`,
    details: [
      n > 1 && attaque === n ? 'Toujours en attaque' : n > 1 && attaque === 0 ? 'Toujours en défense' : n > 1 ? `${attaque} en attaque, ${n - attaque} en défense` : g.points[0].attaque ? 'En attaque' : 'En défense',
      op && (fois > 1 ? `${fois} fois avec ${op}` : n === 1 ? `Avec ${op}` : ''),
      tetes && `${tetes} dans la tête`,
    ].filter(Boolean),
  };
}

const DISQUE = Array.from({ length: 10 }, (_, i) => [Math.cos((i / 10) * 2 * Math.PI), Math.sin((i / 10) * 2 * Math.PI)]);

/** Ouvre la scène dans `boite`. surChoix(groupe | null) quand une colonne est choisie. */
export async function creerChaleur(boite, { map, points, surChoix }) {
  const plan = await chargerPlan(map, null);
  const groupes = regrouper(points), max = Math.max(1, ...groupes.map((g) => g.points.length));
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const etat = { pousse: calme ? 1 : 0, choisi: null, flux: 0 };
  const vue = { map, moi: null, duree: 0, chrono: [], joueurs: [], gadgets: [], morts: [], coups: [] };
  let v3 = null;

  // Étiquettes cliquables : les endroits qui reviennent (2 fois ou plus), au plus 14
  const etiquettes = [];
  function choisir(g) {
    etat.choisi = etat.choisi === g ? null : g;
    for (const x of etiquettes) { x.e.classList.toggle('actif', x.g === etat.choisi); x.e.setAttribute('aria-pressed', x.g === etat.choisi); }
    surChoix?.(etat.choisi);
    v3.redessiner();
  }
  const metres = (p) => [p[0] / 10, p[1] / 10, p[2] / 10];

  function peindre({ tri, ruban, leve, voir, ecran, dt }) {
    let encore = false;
    if (etat.pousse < 1) { etat.pousse = Math.min(1, etat.pousse + (dt || 0.016) / 0.9); encore = true; }
    const pousse = 1 - (1 - etat.pousse) ** 3;
    if (etat.choisi && !calme && document.hasFocus()) { etat.flux = (etat.flux + dt * 0.9) % 1; encore = true; }
    for (const g of groupes) {
      const c = g.kill ? BLEU : ROUGE, efface = etat.choisi && etat.choisi !== g ? 0.22 : 1, n = g.points.length;
      for (const p of g.points) {
        const [x, y, z0] = metres(p.moi), v = voir(z0) * efface, z = leve(z0) + 0.08, R = 1.7;
        if (v < 0.05) continue;
        for (let i = 0; i < 10; i++) { const a = DISQUE[i], b = DISQUE[(i + 1) % 10]; tri.push(x, y, z, ...c, 0.42 * v * pousse, x + a[0] * R, y + a[1] * R, z, ...c, 0, x + b[0] * R, y + b[1] * R, z, ...c, 0); }
      }
      if (n < 2) continue;
      // Colonne : plus l'endroit revient, plus elle est haute
      const [x, y, z0] = metres(g.centre), v = voir(z0) * efface, bas = leve(z0) + 0.05, h = (1 + 5 * Math.sqrt(n / max)) * pousse, r = 0.34 + 0.22 * (n / max);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 2 * Math.PI, b = ((i + 1) / 6) * 2 * Math.PI, A = [x + Math.cos(a) * r, y + Math.sin(a) * r], B = [x + Math.cos(b) * r, y + Math.sin(b) * r], k0 = [...c, 0.6 * v], k1 = [...c, 0.12 * v];
        tri.push(...A, bas, ...k0, ...B, bas, ...k0, ...B, bas + h, ...k1, ...A, bas, ...k0, ...B, bas + h, ...k1, ...A, bas + h, ...k1, x, y, bas + h, ...c, 0.55 * v, ...A, bas + h, ...c, 0.35 * v, ...B, bas + h, ...c, 0.35 * v);
      }
    }
    // Endroit choisi : d'où venaient les tirs (morts) ou où étaient les victimes (kills), la lumière va du tireur à la cible
    if (etat.choisi) for (const p of etat.choisi.points) {
      if (!p.lui) continue;
      const lui = metres(p.lui), moi = metres(p.moi), [d, f] = p.kill ? [moi, lui] : [lui, moi], c = p.kill ? BLEU : ROUGE;
      const a = [d[0], d[1], leve(d[2]) + 1.4], b = [f[0], f[1], leve(f[2]) + 1.1];
      const en = (k) => a.map((u, i) => u + (b[i] - u) * k);
      ruban(a, b, 0.05, [...c, 0.5], [...c, 0.5]);
      ruban(en(etat.flux * 0.85), en(Math.min(1, etat.flux * 0.85 + 0.15)), 0.09, [1, 1, 1, 0], [1, 1, 1, 0.9]);
      for (let i = 0; i < 10; i++) { const u = DISQUE[i], w = DISQUE[(i + 1) % 10], X = lui[0], Y = lui[1], Z = leve(lui[2]) + 0.1; tri.push(X, Y, Z, 1, 1, 1, 0.55, X + u[0] * 0.5, Y + u[1] * 0.5, Z, ...c, 0.1, X + w[0] * 0.5, Y + w[1] * 0.5, Z, ...c, 0.1); }
    }
    for (const x of etiquettes) {
      const [a, b, z0] = metres(x.g.centre), n = x.g.points.length, p = voir(z0) > 0.5 ? ecran(a, b, leve(z0) + (1 + 5 * Math.sqrt(n / max)) * pousse + 0.35) : null;
      x.e.hidden = !p;
      if (p) x.e.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%)`;
    }
    return encore;
  }

  // Étage montré d'office : celui où il se passe le plus de choses
  const etagesVus = new Map();
  for (const q of points) { const z = Math.round(q.moi[2] / 20) * 2; etagesVus.set(z, (etagesVus.get(z) || 0) + 1); }
  const principal = [...etagesVus].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  v3 = creerVue3d(boite, { principal, vue, plan: plan || null, icone: () => '', cadre: points.map((p) => p.moi), peindre, molette: false });
  v3.noms(false);
  const zone = boite.querySelector('.v3-etiquettes');
  zone.removeAttribute('aria-hidden');
  for (const g of groupes.filter((x) => x.points.length > 1).slice(0, 14)) {
    const e = document.createElement('button');
    e.className = `ch-etiquette ${g.kill ? 'kill' : 'mort'}`;
    e.textContent = g.points.length;
    e.title = resumer(g).titre;
    e.setAttribute('aria-label', e.title);
    e.setAttribute('aria-pressed', 'false');
    e.addEventListener('click', () => choisir(g));
    zone.append(e);
    etiquettes.push({ g, e });
  }
  v3.redessiner();
  // Étages écartés : la caméra recule et remonte pour garder toute la pile dans le cadre
  const milieu = [0, 1, 2].map((k) => { const l = points.map((p) => p.moi[k]).sort((a, b) => a - b); return l[l.length >> 1] / 10; });
  function ecarter(oui) {
    v3.ecarter(oui);
    if (oui) v3.viser([milieu[0], milieu[1], milieu[2] + (v3.etages.length - 1) * 4.5], 95 + v3.etages.length * 9);
    else v3.recentrer();
  }
  return { etages: v3.etages, groupes, etage: v3.etage, ecarter, recentrer: v3.recentrer, viser: (g) => v3.viser(metres(g.centre), 48), choisir, detruire: v3.detruire, sansPlan: !plan };
}
