// Ce qui est branché en USB (sans affichage) : ordre, vitesses en clair, et ce qui mérite d'être rebranché.

const ORDRE = ['souris', 'clavier', 'manette', 'son', 'camera', 'disque', 'reseau', 'bluetooth', 'autre'];
const NOMS = { souris: 'Souris', clavier: 'Clavier', manette: 'Manette', son: 'Son', camera: 'Caméra', disque: 'Disque', reseau: 'Réseau', bluetooth: 'Bluetooth', autre: 'Appareil USB' };
const VITESSES = ['1,5 Mbit/s', '12 Mbit/s', '480 Mbit/s', '5 Gbit/s', '10 Gbit/s ou plus'];
export const PLACES = 10;

export const vitesse = (v) => VITESSES[v] ?? '';
/** « USB Receiver » ne dit rien à personne : on garde le genre quand le nom est creux */
export function nomUsb(a) {
  const n = String(a.nom || '').trim();
  return !n || /^(usb|périphérique|composite|generic|unknown)\b|^(usb )?(receiver|device|dongle)$/i.test(n) ? NOMS[a.genre] || NOMS.autre : n;
}

/** Appareils à montrer : groupés par contrôleur, les utiles d'abord. { appareils, caches, controleurs } */
export function ranger(liste) {
  const rang = (a) => (a.bride ? -1 : ORDRE.indexOf(a.genre)), l = liste.filter((a) => a.genre !== 'hub').sort((a, b) => rang(a) - rang(b)), garde = l.slice(0, PLACES);
  const premiers = [...new Set(garde.map((a) => a.controleur))];
  return { appareils: garde.sort((a, b) => premiers.indexOf(a.controleur) - premiers.indexOf(b.controleur) || rang(a) - rang(b)).map((a) => ({ ...a, controleur: premiers.indexOf(a.controleur) })), caches: l.length - garde.length, controleurs: premiers.length };
}

/** Ce qui gagnerait à être rebranché : [{ titre, texte }] */
export function conseilsUsb(liste) {
  const o = liste.filter((a) => a.bride).map((a) => ({ titre: `${nomUsb(a)} roule au ralenti`, texte: 'Il peut aller à 5 Gbit/s ou plus, mais sa prise ou son câble le bloque à 480 Mbit/s. Essaie une prise bleue ou un autre câble.' }));
  const souris = liste.filter((a) => a.genre === 'souris');
  if (souris.length && souris.every((a) => a.hub)) o.push({ titre: 'Ta souris passe par un hub', texte: 'Branche-la directement sur le PC : un hub partagé peut retarder ses mouvements.' });
  return o;
}
