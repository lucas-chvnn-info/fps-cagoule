// Le ping quand la connexion est chargée : lecture des mesures et verdict.

const mediane = (l) => { const t = [...l].sort((a, b) => a - b); return t.length ? t[t.length >> 1] : null; };

/** { ping, pertes, mbps } d'une phase ; ping null si rien n'a répondu */
export function resumerPhase({ pings, mbps }) {
  const recus = pings.filter((p) => p != null);
  return { ping: mediane(recus), pertes: pings.length ? Math.round((1 - recus.length / pings.length) * 100) : 0, mbps: mbps ?? null };
}

/** Débit à ne pas dépasser pour garder un bon ping : 80 % du maximum, arrondi vers le bas */
export function limiteConseillee(mbps) {
  if (!(mbps > 5)) return null;
  const v = mbps * 0.8, pas = v >= 200 ? 50 : v >= 50 ? 10 : v >= 10 ? 5 : 1;
  return Math.floor(v / pas) * pas;
}

/** { niveau: 0 (excellent) à 3 (mauvais), titre, conseil, repos, descente, envoi } */
export function jugerCharge(r) {
  const repos = resumerPhase(r.repos), descente = resumerPhase(r.descente), envoi = resumerPhase(r.envoi);
  const note = (p) => {
    // Plus une seule réponse, ou presque : la connexion est noyée
    if (p.ping == null || p.pertes >= 30) return 3;
    const h = p.ping - repos.ping;
    return Math.max(h <= 15 ? 0 : h <= 40 ? 1 : h <= 100 ? 2 : 3, p.pertes >= 5 ? 2 : 0);
  };
  const nd = note(descente), ne = note(envoi), niveau = Math.max(nd, ne);
  const quand = nd === ne ? 'quelqu\'un télécharge ou envoie' : nd > ne ? 'quelqu\'un télécharge' : 'quelqu\'un envoie (stream, sauvegarde en ligne)';
  const titre = ['Ton ping tient bon', 'Ton ping monte un peu', 'Ton ping monte trop', 'Ta connexion lague dès qu\'elle est chargée'][niveau];
  const limite = nd >= 2 ? limiteConseillee(descente.mbps) : null;
  const conseil = niveau === 0 ? 'Tu peux jouer pendant que quelqu\'un télécharge.'
    : niveau === 1 ? `Un peu plus de ping quand ${quand}. Rien de gênant.`
      : `Ça lague quand ${quand}. Cherche « QoS » dans les réglages de ta box${limite ? `, ou limite les téléchargements de Steam à ${limite} Mbit/s` : ''}.`;
  return { niveau, titre, conseil, repos, descente, envoi };
}
