// Fiches des composants du PC en 3D : `a` = analyse du matériel (faite une fois), `d` = mesures en direct (ou null).
import { materiel3d } from './pc3d.js';

const Go = 1024 ** 3;
const liste = (x) => [].concat(x || []);
export const taille = (o) => (!o ? '' : Number(o) >= 950e9 ? `${(Number(o) / 1e12).toFixed(1).replace('.0', '').replace('.', ',')} To` : `${Math.round(Number(o) / Go)} Go`);
const nombre = (n, d = 0) => Number(n).toFixed(d).replace('.', ',');
const ghz = (mhz) => mhz && `${nombre(mhz / 1000, 2)} GHz`;
export const debit = (o) => (o == null ? null : o >= 1e6 ? `${nombre(o / 1e6, o < 1e7 ? 1 : 0)} Mo/s` : `${Math.round(o / 1e3)} Ko/s`);
const jour = (d) => d && String(d).slice(0, 10).split('-').reverse().join('.');

/** Au-delà, la pièce chauffe trop (°C) */
export const CHAUD = { cpu: 90, gpu: 85, disque: 70, gpuMemoire: 105, vrm: 100, ram: 80 };

/** Nom d'un ventilateur donné par HWiNFO, en anglais, dit simplement */
export function nomVentilo(n) {
  const num = n.match(/(\d+)\s*$/)?.[1], suite = num ? ` ${num}` : '';
  if (/pump|aio/i.test(n)) return `Pompe${suite}`;
  if (/^cpu/i.test(n)) return /opt/i.test(n) ? 'Ventilo processeur 2' : `Ventilo processeur${suite}`;
  if (/^(chassis|system|sys|case|cha)/i.test(n)) return `Ventilo boîtier${suite}`;
  return n;
}

/** Vitesse des ventilateurs du processeur et du boîtier (moyenne de ceux qui tournent), ou null */
export function toursVentilos(ventilos) {
  const moyenne = (debut) => {
    const l = (ventilos || []).filter(([n, v]) => v > 0 && nomVentilo(n).startsWith(debut)).map((x) => x[1]);
    return l.length ? Math.round(l.reduce((s, v) => s + v, 0) / l.length) : null;
  };
  return { cpu: moyenne('Ventilo processeur'), boitier: moyenne('Ventilo boîtier') };
}

/** Durée de vie qui reste à un SSD NVMe s'il continue comme avant, ou null. Sous 3 % d'usure ou 500 h, trop tôt pour le dire */
export function resteDisque(x, parJour = 8) {
  if (x.bus !== 'NVMe' || !(x.usure >= 3 && x.usure <= 100) || !(x.heures >= 500)) return null;
  const ans = (x.heures / x.usure) * (100 - x.usure) / (parJour * 365);
  return ans >= 20 ? 'plus de 20 ans' : ans >= 1.5 ? `${Math.round(ans)} ans` : ans >= 1 ? '1 an' : 'moins d\'un an';
}

/** Chargement direct (DirectStorage) d'un lecteur : les pilotes de Windows qui disent non = pas un SSD NVMe, les autres sont un programme installé */
export function ligneDirect(x) {
  if (!x || /^(ntfs|refs)/i.test(x.pilote || '')) return ['· Accès direct', null];
  if (x.ok) return ['· Accès direct', 'Oui', 'DirectStorage : les jeux compatibles chargent par le chemin le plus court.'];
  const p = x.pilote || '', de = /^iastor|^iaahci/i.test(p) ? 'Intel RST' : /^cbfs/i.test(p) ? 'Box' : /^kl/i.test(p) ? 'Kaspersky' : p;
  if (!p || /^(storahci|stornvme|disk|partmgr|volmgr|volsnap|classpnp|storport|spaceport|usbstor|uaspstor|vhdmp|storvsc)(\.sys)?$/i.test(p)) return ['· Accès direct', 'Non', 'Réservé aux SSD NVMe. Les jeux marchent pareil, ils chargent juste par le chemin habituel.'];
  return ['· Accès direct', `Bloqué par ${de}`, `${p}${x.raison ? ` : ${x.raison}` : ''}. Les jeux DirectStorage chargent un peu moins vite.`];
}

export function fichesPc(a, d) {
  const ram = liste(a.ram), disques = liste(a.disques), volumes = liste(a.volumes), m = d?.detail || {}, cpu = m.cpu || {}, g = m.gpu || {}, p = m.plus || {}, degres = (t) => t != null && `${Math.round(t)} °C`;
  const total = d?.memoire_totale || ram.reduce((s, b) => s + Number(b.capacite || 0), 0);
  const libre = d?.memoire_libre ?? (a.os?.ramLibreKo || 0) * 1024;
  const temp = d?.temp_gpu ?? a.tempGpu, lente = ram.some((b) => b.vitesseReelle && b.vitesse && b.vitesseReelle < b.vitesse * 0.95);
  const typeRam = { 26: 'DDR4', 34: 'DDR5', 24: 'DDR3' }[ram[0]?.type] || '';
  const malade = disques.find((x) => x.sante && x.sante !== 'Healthy'), plein = volumes.find((v) => v.taille && v.libre / v.taille < 0.1);
  const gpu = liste(a.gpus).find((x) => x.nom === materiel3d(a).gpu?.nom);
  const charge = d?.charge_cpu ?? a.cpu?.charge;
  const tempDisque = (x) => m.disques?.find((t) => String(t.numero) === String(x.numero))?.temp ?? (x.temperature > 0 ? x.temperature : null);
  const chaudDisque = disques.find((x) => tempDisque(x) >= CHAUD.disque);
  // Usure : seuls les NVMe la donnent de façon fiable (0 = neuf)
  const usure = (x) => (x.bus === 'NVMe' && x.usure != null && x.usure <= 100 ? `${x.usure} %` : null);
  const vram = g.vram_utilisee != null && `${nombre(g.vram_utilisee / Go, 1)}${g.vram_totale ? ` sur ${nombre(g.vram_totale / Go)}` : ''} Go`;
  return {
    cpu: {
      titre: 'Processeur', nom: a.cpu?.nom, jauge: charge, coeurs: cpu.coeurs?.length ? cpu.coeurs : null,
      valeur: cpu.temp != null ? `${Math.round(cpu.temp)} °C` : charge != null ? `${Math.round(charge)} %` : '',
      alerte: cpu.temp >= CHAUD.cpu && 'Il chauffe : vérifie le ventirad, la pâte thermique et la poussière.',
      lignes: [
        cpu.temp != null
          ? ['Température', `${Math.round(cpu.temp)} °C`, `Mesure donnée par ${cpu.source === 'carte mère' ? 'la carte mère (moins précise que HWiNFO)' : cpu.source}`]
          : ['Température', d && 'À activer', "Windows ne la donne pas. Active « Température du processeur » dans les réglages : HWiNFO la lira."],
        ['Fréquence', cpu.mhz && ghz(cpu.mhz), 'Fréquence réelle en ce moment, turbo compris'],
        ['Charge', charge != null && `${Math.round(charge)} %`],
        ['Consommation', cpu.watts && `${Math.round(cpu.watts)} W`],
        ['Cœurs / threads', a.cpu?.coeurs && `${a.cpu.coeurs} / ${a.cpu.threads}`],
        ['Fréquence de base', ghz(a.cpu?.mhz)],
        ['Cache L3', a.cpu?.l3Ko > 0 && `${Math.round(a.cpu.l3Ko / 1024)} Mo`, 'Plus il est grand, plus les jeux en profitent'],
        ['Socket', a.cpu?.socket],
      ],
    },
    ...(gpu && {
      gpu: {
        titre: 'Carte graphique', valeur: temp != null ? `${temp} °C` : '', nom: gpu.nom, jauge: d?.charge_gpu,
        alerte: (temp >= CHAUD.gpu || g.bride === 'chaleur') && 'Elle chauffe et ralentit : vérifie la poussière et les ventilateurs.' || p.gpu_memoire >= CHAUD.gpuMemoire && 'Sa mémoire est trop chaude : vérifie la poussière et l\'air dans le boîtier.',
        lignes: [
          ['Température', temp != null && `${temp} °C`],
          ['Point le plus chaud', degres(p.gpu_point), 'Normal : 10 à 20 °C de plus que la température de la carte'],
          ['Température mémoire', degres(p.gpu_memoire), `Elle ralentit vers ${CHAUD.gpuMemoire} °C`],
          ['Charge', d?.charge_gpu != null && `${d.charge_gpu} %`],
          ['Fréquence', g.mhz && `${g.mhz} MHz`],
          ['Mémoire vidéo', vram],
          ['Fréquence mémoire', g.mhz_memoire && `${g.mhz_memoire} MHz`],
          ['Consommation', g.watts && `${Math.round(g.watts)}${g.watts_max ? ` sur ${Math.round(g.watts_max)}` : ''} W`, g.bride === 'puissance' ? 'Elle est à sa limite de puissance : normal en plein jeu' : ''],
          ['Ventilateurs', g.ventilo != null && (g.ventilo ? `${g.ventilo} %` : "À l'arrêt"), g.ventilo === 0 ? 'Normal quand la carte est froide' : ''],
          ['Port PCIe', g.pcie],
          ['Pilote', gpu.pilote, gpu.datePilote ? `Du ${jour(gpu.datePilote)}` : ''],
          ['Écran', gpu.largeur && `${gpu.largeur} × ${gpu.hauteur} à ${gpu.hz} Hz`],
        ],
      },
    }),
    ram: {
      titre: 'Mémoire', valeur: total ? `${Math.round(((total - libre) / total) * 100)} %` : '', nom: `${Math.round(total / Go)} Go ${typeRam}`.trim(), jauge: total ? ((total - libre) / total) * 100 : null,
      alerte: p.ram >= CHAUD.ram ? 'Elle est trop chaude : fais mieux circuler l\'air dans le boîtier.' : lente && 'Elle tourne sous sa vitesse prévue : active XMP ou EXPO dans le BIOS.',
      lignes: [
        ['Utilisée', total && `${nombre((total - libre) / Go, 1)} Go`],
        ['Libre', libre && `${nombre(libre / Go, 1)} Go`],
        ['Température', degres(p.ram)],
        ['Vitesse', ram[0]?.vitesseReelle && `${ram[0].vitesseReelle} MT/s`],
        ['Prévue', lente && `${ram[0].vitesse} MT/s`],
        ['Tension', ram[0]?.tension > 0 && `${nombre(ram[0].tension / 1000, 2)} V`],
        ['Emplacements', ram.length && (a.emplacementsRam >= ram.length ? `${ram.length} sur ${a.emplacementsRam}` : ram.length), ram.length === 1 ? 'Avec deux barrettes identiques, la mémoire va deux fois plus vite' : ''],
        ...ram.map((b, i) => [b.emplacement || `Barrette ${i + 1}`, `${taille(b.capacite)}${/unknown|^0+$|^$/i.test(b.fabricant || '') ? '' : ` ${b.fabricant}`}`, b.reference]),
      ],
    },
    ...(disques.length && {
      disques: {
        titre: disques.length > 1 ? 'Disques' : 'Disque', valeur: volumes[0] ? `${taille(volumes[0].libre)} libres` : '', nom: disques.map((x) => x.nom).join(', '), jauge: volumes[0]?.taille ? (1 - volumes[0].libre / volumes[0].taille) * 100 : null,
        alerte: malade ? `${malade.nom} est en mauvais état : sauvegarde tes fichiers.` : chaudDisque ? `${chaudDisque.nom} est très chaud : il va ralentir.` : plein && `Le lecteur ${plein.lettre} est presque plein.`,
        lignes: [
          ['Lecture', debit(m.lecture)],
          ['Écriture', debit(m.ecriture)],
          ...disques.flatMap((x) => [
            [x.nom, `${x.bus} ${taille(x.taille)}`],
            ['· Température', tempDisque(x) != null && `${tempDisque(x)} °C`],
            ['· Usure', usure(x), '0 % = neuf, 100 % = fin de vie prévue par le fabricant'],
            ['· Reste environ', resteDisque(x), 'Estimé avec l\'usure et les heures déjà faites, à 8 h par jour'],
            ['· En marche', x.heures > 0 && `${Number(x.heures).toLocaleString('fr-CH')} h`],
          ]),
          ...volumes.flatMap((v) => [[`Lecteur ${v.lettre}`, `${taille(v.libre)} libres sur ${taille(v.taille)}`], ligneDirect(liste(a.direct).find((x) => x.lettre === v.lettre))]),
        ],
      },
    }),
    'carte-mere': {
      titre: 'Carte mère', valeur: degres(p.carte_mere) || '', nom: a.carteMere || a.os?.nom,
      alerte: p.vrm >= CHAUD.vrm && 'L\'alimentation du processeur est très chaude : il manque de l\'air autour.',
      lignes: [
        ['Température', degres(p.carte_mere)], ['Alimentation du processeur', degres(p.vrm), 'Les étages VRM, juste à côté du processeur'], ['Puce de la carte', degres(p.chipset), 'Le chipset'],
        // Une prise vide donne 0 tour : elle n'est pas montrée
        ...(p.ventilos || []).filter(([, v]) => v > 0).map(([n, v]) => [nomVentilo(n), `${v.toLocaleString('fr-CH')} tr/min`, n]),
        ['BIOS', a.bios, a.dateBios ? `Du ${jour(a.dateBios)}` : ''], ['Date du BIOS', jour(a.dateBios)], ['Socket', a.cpu?.socket], ['Emplacements mémoire', a.emplacementsRam > 0 && a.emplacementsRam],
        ['Windows', a.os?.nom], ['Build', a.os?.build], ["Plan d'alimentation", a.plan?.nom],
        ['Virtualisation', a.cpu?.virtualisation != null && (a.cpu.virtualisation ? 'Active' : 'Inactive')], ['Isolation du noyau', Number(a.vbs) === 2 ? 'Active' : 'Inactive'],
      ],
    },
  };
}
