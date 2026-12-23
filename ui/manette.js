// Manette (sans affichage) : dérive des sticks au repos, course complète, boutons coincés, et l'avis qui va avec.

const XBOX = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Vue', 'Menu', 'Stick gauche', 'Stick droit', 'Haut', 'Bas', 'Gauche', 'Droite'];
const PLAYSTATION = ['Croix', 'Rond', 'Carré', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'Haut', 'Bas', 'Gauche', 'Droite'];
export const SECTEURS = 24;
const REPOS_MS = 1500, CALME = 0.06, TENU = 0.5;
const pct = (x) => `${Math.round(x * 100)} %`;
const liste = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l.at(-1)}` : l[0] || '');

/** Marque d'après l'identifiant donné par Windows : { nom, playstation } */
export function reconnaitre(id = '') {
  const playstation = /054c|dualsense|dualshock|playstation|wireless controller/i.test(id) && !/xbox/i.test(id);
  const nom = /dualsense|0ce6|0df2/i.test(id) ? 'DualSense' : /dualshock|05c4|09cc/i.test(id) ? 'DualShock 4' : playstation ? 'Manette PlayStation' : /xbox|xinput|045e/i.test(id) ? 'Manette Xbox' : /057e|pro controller/i.test(id) ? 'Manette Switch' : 'Manette';
  return { nom, playstation };
}
export const nomBouton = (i, playstation) => (playstation ? PLAYSTATION : XBOX)[i] || `Bouton ${i + 1}`;

/** Zone morte à mettre dans les jeux pour un stick qui dérive de `x` (0 à 1), en %, arrondie au-dessus */
export const zoneMorte = (x) => Math.max(5, Math.ceil(x * 100) + 2);

export function creerReleve() {
  const fenetre = [], precedent = [null, null];
  const r = {
    /** 'repos' tant que la manette n'est pas restée tranquille assez longtemps, puis 'libre' */
    phase: 'repos', avancement: 0,
    derive: [0, 0], coinces: [], vus: new Set(), gachettes: [0, 0],
    portee: [new Float32Array(SECTEURS), new Float32Array(SECTEURS)],
    /** `axes` : 4 valeurs de -1 à 1 ; `boutons` : valeurs de 0 à 1 ; `t` en ms */
    lire(axes, boutons, t) {
      const rayons = [Math.hypot(axes[0], axes[1]), Math.hypot(axes[2], axes[3])];
      if (r.phase === 'repos') {
        fenetre.push({ t, axes: axes.slice(0, 4), appuis: boutons.map((b) => b > 0.5) });
        while (fenetre.length > 1 && t - fenetre[1].t >= REPOS_MS) fenetre.shift();
        const tranquille = rayons.every((x) => x < TENU) && [0, 1, 2, 3].every((i) => { const l = fenetre.map((f) => f.axes[i]); return Math.max(...l) - Math.min(...l) < CALME; }) && fenetre.at(-1).appuis.every((a, i) => a === fenetre[0].appuis[i]);
        if (!tranquille) { fenetre.length = 0; r.avancement = 0; return; }
        r.avancement = Math.min(1, (t - fenetre[0].t) / REPOS_MS);
        if (r.avancement < 1) return;
        r.derive = [0, 1].map((s) => Math.max(...fenetre.map((f) => Math.hypot(f.axes[s * 2], f.axes[s * 2 + 1]))));
        r.coinces = fenetre[0].appuis.flatMap((a, i) => (a ? [i] : []));
        r.phase = 'libre';
        return;
      }
      rayons.forEach((x, s) => {
        if (x < 0.3) { precedent[s] = null; return; }
        const ici = { a: Math.atan2(axes[s * 2 + 1], axes[s * 2]), x: Math.min(1, x) }, de = precedent[s] || ici;
        // Un tour rapide saute des directions entre deux images : on relie les deux positions
        const ecart = Math.atan2(Math.sin(ici.a - de.a), Math.cos(ici.a - de.a)), pas = Math.abs(ecart) < 1.8 ? Math.ceil(Math.abs(ecart) * SECTEURS / Math.PI) : 0;
        for (let i = 0; i <= pas; i++) {
          const t = pas ? i / pas : 1, k = Math.floor(((de.a + ecart * t) / (2 * Math.PI) + 2) * SECTEURS + 0.5) % SECTEURS;
          r.portee[s][k] = Math.max(r.portee[s][k], de.x + (ici.x - de.x) * t);
        }
        precedent[s] = ici;
      });
      boutons.forEach((b, i) => { if (b > 0.5 && !r.coinces.includes(i)) r.vus.add(i); });
      r.gachettes = r.gachettes.map((g, i) => Math.max(g, boutons[6 + i] || 0));
    },
    /** Part du tour complet déjà faite par un stick */
    tour: (s) => r.portee[s].filter((x) => x > 0).length / SECTEURS,
    /** Direction la plus courte une fois le tour fini, ou null */
    course: (s) => (r.portee[s].every((x) => x > 0) ? Math.min(...r.portee[s]) : null),
  };
  return r;
}

const COTES = ['gauche', 'droit'];

/** { titre, texte, alerte } selon l'avancement du test */
export function avisManette(r, playstation = false, boutons = 16) {
  if (r.phase === 'repos') return { titre: 'Ne touche à rien', texte: 'Lâche les sticks 2 secondes : je cherche s\'ils bougent tout seuls.' };
  const nom = (i) => nomBouton(i, playstation), soucis = [];
  if (r.coinces.length) soucis.push(`${liste(r.coinces.map(nom))} : resté${r.coinces.length > 1 ? 's' : ''} enfoncé${r.coinces.length > 1 ? 's' : ''} tout seul${r.coinces.length > 1 ? 's' : ''}.`);
  r.derive.forEach((d, s) => { if (d >= 0.08) soucis.push(`Le stick ${COTES[s]} dérive de ${pct(d)} : mets une zone morte de ${zoneMorte(d)} % dans tes jeux.`); });
  [0, 1].forEach((s) => { const c = r.course(s); if (c !== null && c < 0.9) soucis.push(`Le stick ${COTES[s]} s'arrête à ${pct(c)} dans une direction.`); });
  // Une gâchette appuyée à moitié puis relâchée n'est pas une panne : on attend que tous les boutons soient passés
  const fini = r.vus.size + r.coinces.length >= boutons, tours = [0, 1].every((s) => r.tour(s) === 1);
  if (fini) r.gachettes.forEach((g, i) => { if (g < 0.95 && !r.coinces.includes(6 + i)) soucis.push(`${nom(6 + i)} s'arrête à ${pct(g)}.`); });
  if (soucis.length) return { titre: r.derive.some((d) => d >= 0.08) ? 'Ta manette dérive' : 'Un souci trouvé', texte: soucis.join(' '), alerte: true };
  if (!tours) return { titre: 'Aucune dérive', texte: 'Maintenant, fais tourner les deux sticks à fond.' };
  if (!fini) return { titre: 'Sticks parfaits', texte: `Appuie sur tous les boutons : ${r.vus.size} sur ${boutons}.` };
  return { titre: 'Ta manette est en pleine forme', texte: 'Sticks, gâchettes et boutons répondent parfaitement.' };
}
