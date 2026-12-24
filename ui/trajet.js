// Le trajet du ping, expliqué : chez toi, chez ton opérateur, puis sur Internet jusqu'au serveur.

/** « ae12.zrh.swisscom.com » → « swisscom.com » */
export function proprietaire(nom) {
  const l = String(nom || '').toLowerCase().replace(/\.$/, '').split('.');
  if (l.length < 2 || !/[a-z]/.test(l.at(-1))) return null;
  return l.slice(l.at(-1).length === 2 && l.at(-2).length <= 3 && l.length > 2 ? -3 : -2).join('.');
}
const chezToi = (e) => e.rang === 1 || /^192\.168\./.test(e.ip || '');

/** `etapes` : [{ rang, ip, nom, ms }], `arrivee` : temps jusqu'au serveur (ms) → [{ …, cumul, zone: 0 chez toi | 1 opérateur | 2 internet }] serveur compris */
export function analyser(etapes, arrivee) {
  const l = etapes.filter((e) => e.rang).map((e) => ({ ...e }));
  const total = arrivee ?? l.findLast((e) => e.ms != null)?.ms;
  if (total == null) return [];
  // Un routeur occupé répond parfois plus tard que ceux d'après : le vrai temps ne peut pas dépasser le leur
  let bas = total;
  for (const e of [...l].reverse()) { if (e.ms != null) bas = Math.min(bas, e.ms); e.cumul = bas; }
  let zone = 0, operateur = null;
  for (const e of l) {
    const p = proprietaire(e.nom);
    if (zone === 0 && !chezToi(e)) zone = 1;
    if (zone === 1 && p) { operateur ??= p; if (p !== operateur) zone = 2; }
    e.zone = zone; e.proprietaire = p;
  }
  l.push({ rang: (l.at(-1)?.rang || 0) + 1, ip: null, nom: null, ms: total, cumul: total, zone: 2, serveur: true });
  return l;
}

/** Temps ajouté par chaque zone. Sans aucun nom de routeur, opérateur et Internet ne se distinguent pas */
export function zones(l) {
  const fin = (z) => l.findLast((e) => e.zone <= z)?.cumul ?? 0, a = Math.min(fin(0), l.at(-1)?.cumul ?? 0), b = Math.max(a, fin(1)), c = l.at(-1)?.cumul ?? 0;
  const op = l.find((e) => e.zone === 1 && e.proprietaire)?.proprietaire ?? null;
  if (!op) return [{ zone: 0, nom: 'Chez toi', ms: l.some((e) => e.zone === 0) ? a : null }, { zone: 2, nom: 'Opérateur et Internet', ms: c - a }];
  return [{ zone: 0, nom: 'Chez toi', ms: l.some((e) => e.zone === 0) ? a : null }, { zone: 1, nom: 'Ton opérateur', detail: op, ms: b - a }, { zone: 2, nom: 'Internet', ms: c - b }];
}

/** Aller-retour le plus court possible : la lumière dans la fibre fait environ 200 km par milliseconde */
export function minimum(a, b) {
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return (2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))) * 2) / 200;
}

/** La phrase qui compte : où part le temps, et si on peut y faire quelque chose */
export function verdict(l, mini = 0) {
  if (l.length < 2) return 'Les routeurs de ton opérateur ne répondent pas : seul le temps total est connu.';
  const [chez, ...reste] = zones(l), total = l.at(-1).cumul, op = reste.find((z) => z.zone === 1);
  if (chez.ms >= 8) return `${Math.round(chez.ms)} ms se perdent chez toi, avant même Internet : en Wi-Fi, passe au câble.`;
  if (total <= mini * 2 + 15) return mini >= 5 ? `Rien à gagner : la distance seule impose déjà ${Math.round(mini)} ms.` : 'Rien à gagner : ton trajet est presque parfait.';
  if (op && op.ms >= 12 && op.ms > total * 0.45) return `C'est chez ton opérateur que part le plus de temps (${Math.round(op.ms)} ms sur ${Math.round(total)}).`;
  return `Ta maison va bien : le temps se perd en route, la distance n'explique que ${Math.round(mini)} ms sur ${Math.round(total)}.`;
}
