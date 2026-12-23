// Échauffement à la visée : la partie (cibles, tirs, bilan), sans rien dessiner. Angles en degrés, temps en ms.

export const DISTANCE = 10, RAYON = 0.42, DUREE = 30000, ESSAIS = 5;
const ZONE = [20, 10], ECART = 7, RAD = Math.PI / 180;
const TAILLE = Math.asin(RAYON / DISTANCE) / RAD;

/** Direction (x, y, z) d'une visée : y devant, z en haut */
export const direction = ([lacet, tangage]) => {
  const c = Math.cos(tangage * RAD);
  return [Math.sin(lacet * RAD) * c, Math.cos(lacet * RAD) * c, Math.sin(tangage * RAD)];
};
/** Angle entre deux visées */
export const ecart = (a, b) => {
  const [p, q] = [direction(a), direction(b)];
  return Math.acos(Math.min(1, Math.max(-1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))) / RAD;
};

/**
 * Une partie. `mode` : « cibles » (3 cibles, 30 s) ou « reflexes » (une cible qui surgit, 5 fois).
 * Les heures passées à `avancer` et `tirer` partent de 0 au début de la partie.
 */
export function creerPartie(mode, hasard = Math.random) {
  const p = { mode, visee: [0, 0], cibles: [], touches: 0, tirs: 0, temps: [], rates: [], fini: false, tropTot: 0, dernier: 0, depart: [0, 0], prochaine: null };
  let numero = 0;

  function placer() {
    let lieu = null;
    for (let i = 0; i < 40; i++) {
      lieu = [(hasard() * 2 - 1) * ZONE[0], (hasard() * 2 - 1) * ZONE[1]];
      if (p.cibles.every((c) => ecart(c.lieu, lieu) > ECART) && ecart(p.visee, lieu) > ECART) break;
    }
    return { id: numero++, lieu };
  }
  const attendre = (t) => { p.prochaine = t + 1200 + hasard() * 1800; };

  if (mode === 'cibles') for (let i = 0; i < 3; i++) p.cibles.push(placer());
  else attendre(0);

  p.bouger = (dx, dy, pas) => {
    p.visee[0] = Math.max(-80, Math.min(80, p.visee[0] + dx * pas));
    p.visee[1] = Math.max(-60, Math.min(60, p.visee[1] - dy * pas));
  };
  /** Fait passer le temps ; renvoie « cible » quand une cible surgit, « fin » à la fin */
  p.avancer = (t) => {
    if (p.fini) return null;
    if (mode === 'cibles' && t >= DUREE) { p.fini = true; return 'fin'; }
    if (mode === 'reflexes' && p.prochaine != null && t >= p.prochaine) {
      p.prochaine = null;
      p.dernier = t;
      p.cibles = [{ id: numero++, lieu: [...p.visee] }];
      return 'cible';
    }
    return null;
  };
  /** Un clic. Renvoie { touche: cible } ou { rate: true } ou { tropTot: true } */
  p.tirer = (t) => {
    if (p.fini) return {};
    if (mode === 'reflexes') {
      if (!p.cibles.length) { p.tropTot++; attendre(t); return { tropTot: true }; }
      const touche = p.cibles[0];
      p.temps.push(t - p.dernier);
      p.touches++;
      p.cibles = [];
      if (p.temps.length >= ESSAIS) p.fini = true;
      else attendre(t);
      return { touche };
    }
    p.tirs++;
    const [proche, loin] = p.cibles.map((c) => [c, ecart(c.lieu, p.visee)]).sort((a, b) => a[1] - b[1])[0];
    if (loin <= TAILLE) {
      p.touches++;
      p.temps.push(t - p.dernier);
      p.dernier = t;
      p.depart = [...p.visee];
      p.cibles = p.cibles.filter((c) => c !== proche);
      p.cibles.push(placer());
      return { touche: proche };
    }
    // Trop loin ou trop court, le long du trajet depuis la dernière cible. Un tir perdu ailleurs ne dit rien.
    const trajet = [proche.lieu[0] - p.depart[0], proche.lieu[1] - p.depart[1]], long = Math.hypot(...trajet);
    if (loin < TAILLE * 3 && long > 1) p.rates.push(((p.visee[0] - proche.lieu[0]) * trajet[0] + (p.visee[1] - proche.lieu[1]) * trajet[1]) / long);
    return { rate: true };
  };
  return p;
}

const moyenne = (l) => l.reduce((a, b) => a + b, 0) / l.length;

/** Bilan d'une partie finie : { mode, score, unite, lignes: [[nom, valeur]], conseil } */
export function bilan(p) {
  if (p.mode === 'reflexes') {
    const ms = Math.round(moyenne(p.temps));
    return {
      mode: p.mode, score: ms, unite: 'ms',
      lignes: [['Meilleur', `${Math.round(Math.min(...p.temps))} ms`], ['Trop tôt', String(p.tropTot)]],
      conseil: ms <= 190 ? 'Très rapide.' : ms <= 240 ? 'Bon réflexe.' : ms <= 300 ? 'Dans la moyenne. Refais-en deux ou trois pour te réveiller.' : 'Pas encore réveillé : refais-en quelques-unes avant de lancer une partie.',
    };
  }
  const precision = p.tirs ? p.touches / p.tirs : 0, depasse = p.rates.filter((x) => x > 0).length, part = p.rates.length ? depasse / p.rates.length : 0.5;
  let conseil = 'Continue : ta sensibilité a l\'air de te convenir.';
  if (p.touches < 8) conseil = 'Trop peu de cibles touchées pour te donner un conseil.';
  else if (p.rates.length >= 8 && part >= 0.7) conseil = 'Tu dépasses souvent la cible : essaie une sensibilité 5 à 10 % plus basse.';
  else if (p.rates.length >= 8 && part <= 0.3) conseil = 'Tu t\'arrêtes souvent avant la cible : essaie une sensibilité 5 à 10 % plus haute.';
  else if (precision < 0.75) conseil = 'Tu tires trop tôt : pose le viseur, puis clique. La vitesse viendra.';
  return {
    mode: p.mode, score: p.touches, unite: p.touches > 1 ? 'cibles' : 'cible',
    lignes: [['Précision', `${Math.round(precision * 100)} %`], ['Par cible', p.temps.length ? `${Math.round(moyenne(p.temps))} ms` : '–']],
    conseil,
  };
}

/** Ajoute un score à l'historique (30 par mode) ; `record` : vrai s'il bat tous les précédents */
export function noter(histoire, b) {
  const avant = histoire?.[b.mode] || [], mieux = b.mode === 'reflexes' ? (x) => b.score < x : (x) => b.score > x;
  return { histoire: { ...histoire, [b.mode]: [...avant, b.score].slice(-30) }, record: avant.length > 0 && avant.every(mieux) };
}
