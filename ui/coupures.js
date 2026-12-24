// Micro-coupures : à qui est ce pilote, est-ce grave, et que faire (mesure : coupures.rs).

export const FAMILLES = ['Affichage', 'Réseau', 'Son', 'USB', 'Disques', 'Windows'];
const REGLES = [
  [/^(nvlddmkm|nvpcf|nvvad\w*|amdkmdag|amdkmdap|atikmdag|atikmpag|amduw\w*|igdkmd\w*|igfx\w*|intelgpu\w*|dxgkrnl|dxgmms\d|basicdisplay|basicrender|win32k\w*|monitor)\./, 0],
  [/^(ndis|tcpip|netio|afd|fwpkclnt|wfplwfs|rt\d\w*|rtwlan\w*|rtk?w\w*|rtl\w*|rtcx\w*|e1\w*|e2\w*|e2f\w*|e3\w*|ibtusb|netwtw\w*|netw\w*|athw\w*|qcwlan\w*|mtk?w\w*|bcm\w*|killer\w*|kfe\w*|l1\w*|l2\w*|nwifi|vwififlt|nativewifi\w*|netbt|http|netvsc|wintun|wireguard|tap\w*)\./, 1],
  [/^(portcls|hdaudbus|hdaudio|rtkvhd\w*|rthdvhd\w*|ks|ksthunk|usbaudio\w*|nahimic\w*|a-volute\w*|nvhda\w*|atihd\w*|amdhda\w*|intcaudio\w*|intcoed\w*|vbaudio\w*|voicemeeter\w*|steelseries\w*audio\w*)\./, 2],
  [/^(usbport|usbxhci|usbhub\w*|usbccgp|usbd|ucx\w*|hidusb|hidclass|hidparse|mouclass|mouhid|kbdclass|kbdhid|xusb\w*|xinputhid|bthport|bthusb|bthenum|logi\w*|lgh\w*|rz\w*|corsair\w*|vigem\w*)\./, 3],
  [/^(storport|stornvme|storahci|storvsc|iastor\w*|iaahci\w*|rcbottom|rcraid|amdraid\w*|disk|classpnp|partmgr|volmgr|volsnap|ntfs|fltmgr|spaceport|usbstor|uaspstor|secnvme|nvme\w*|samsung\w*)\./, 4],
];
const NOMS = {
  nvlddmkm: 'Pilote NVIDIA', amdkmdag: 'Pilote AMD Radeon', atikmdag: 'Pilote AMD Radeon', dxgkrnl: 'Affichage de Windows', dxgmms2: 'Affichage de Windows', ndis: 'Réseau de Windows', tcpip: 'Internet de Windows',
  portcls: 'Son de Windows', hdaudbus: 'Son de la carte mère', nahimic: 'Nahimic (effets audio)', usbxhci: 'Ports USB', usbport: 'Ports USB', storport: 'Disques', stornvme: 'SSD NVMe', acpi: "Gestion d'énergie de la carte mère",
  ntoskrnl: 'Cœur de Windows', ntkrnlmp: 'Cœur de Windows', hal: 'Cœur de Windows', wdf01000: 'Un pilote de Windows', intelppm: "Économies d'énergie du processeur", amdppm: "Économies d'énergie du processeur", clipsp: 'Licences de Windows', vmbus: 'Machine virtuelle',
};
const PAR_FAMILLE = ['Pilote graphique', 'Carte réseau', 'Pilote son', 'Appareil USB', 'Disque'];

/** Rang de la famille d'un pilote (« nvlddmkm.sys » → 0) */
export function famille(fichier) { const n = String(fichier).toLowerCase(); return REGLES.find(([r]) => r.test(n))?.[1] ?? 5; }
export function nomPilote(fichier) {
  const n = String(fichier).toLowerCase().replace(/\.(sys|exe|dll)$/, ''), f = famille(fichier);
  return NOMS[n] || (n.startsWith('nahimic') ? NOMS.nahimic : f < 5 ? PAR_FAMILLE[f] : fichier);
}
const ms = (us) => (us >= 9950 ? String(Math.round(us / 1000)) : (us / 1000).toFixed(us < 95 ? 2 : 1)).replace('.', ',');
export const duree = (us) => `${ms(us)} ms`;

const CONSEILS = [
  ['Installe le dernier pilote de ta carte graphique.', 'pilotes'],
  ['Mets à jour le pilote de ta carte réseau. En Wi-Fi, essaie avec un câble.', 'pilotes'],
  ['Coupe les effets audio (Nahimic, Sonic Studio…) et mets à jour le pilote son.', 'pilotes'],
  ['Débranche tes appareils USB un par un et remesure : le coupable se verra tout de suite.', null],
  ['Un disque répond mal : regarde son état dans la page Composants.', 'analyse'],
  ['Windows travaillait peut-être : attends deux minutes et remesure.', null],
];

/** `b` : bilan de la mesure. → { etat: 'ok' | 'moyen' | 'mauvais', titre, texte, conseil, page, pire } */
export function juger(b, hz = 0) {
  const grave = (p) => p.max_us >= 2000 || p.tres_longs >= 3, gene = (p) => p.max_us >= 1000 || p.longs >= 5;
  const l = b?.pilotes || [], pire = l.find(grave) || l.find(gene) || l[0];
  if (!pire) return { etat: 'ok', titre: 'Rien à signaler', texte: '', page: null, pire: null };
  const etat = grave(pire) ? 'mauvais' : gene(pire) ? 'moyen' : 'ok', nom = nomPilote(pire.nom), f = famille(pire.nom);
  if (etat === 'ok') return { etat, titre: 'Aucun pilote ne te fait saccader', texte: `Le plus long blocage a duré ${duree(pire.max_us)} : invisible en jeu.`, page: null, pire };
  const acpi = /^acpi\./i.test(pire.nom), [conseil, page] = acpi ? ['Une mise à jour du BIOS règle souvent ça.', 'pilotes'] : CONSEILS[f];
  const image = hz >= 50 ? ` À ${Math.round(hz)} Hz, une image dure ${ms(1e6 / hz)} ms.` : '';
  return { etat, titre: etat === 'mauvais' ? `${nom} bloque ton processeur` : `${nom} prend un peu trop de temps`, texte: `Jusqu'à ${duree(pire.max_us)} d'un coup${pire.longs > 1 ? `, ${pire.longs} blocages longs en ${Math.round(b.secondes)} s` : ''}.${etat === 'mauvais' ? image : ''} ${conseil}`, conseil, page, pire };
}
