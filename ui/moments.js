// Moments clés d'une manche de Rainbow Six, pour y sauter dans le lecteur 3D. Sans page : testé avec Node.

const VENGEANCE_S = 10;
// Du plus au moins important : sert à choisir quand il y en a trop
const POIDS = { clutch: 6, multi: 5, mort: 4, venge: 3, premier: 2, pose: 1 };

/** vue : manche rejouée ; max : nombre gardé. Renvoie [{ t, genre, titre, joueur }] dans l'ordre du temps. */
export function momentsCles(vue, max = 6) {
  const equipe = new Map(vue.joueurs.map((j) => [j.pseudo, j.equipe])), moi = vue.moi, mienne = equipe.get(moi);
  const adverse = (m) => equipe.has(m.tueur) && equipe.has(m.victime) && equipe.get(m.tueur) !== equipe.get(m.victime);
  const kills = vue.morts.filter(adverse), l = [];
  const nom = (p) => (p === moi ? 'Toi' : p);
  if (kills[0]) l.push({ t: kills[0].t, genre: 'premier', titre: `Premier sang : ${nom(kills[0].tueur)}`, joueur: kills[0].tueur });

  // Plusieurs kills : dès 2 pour toi, dès 3 pour les autres
  for (const p of equipe.keys()) {
    const k = kills.filter((m) => m.tueur === p);
    if (k.length >= (p === moi ? 2 : 3)) l.push({ t: k[0].t, genre: 'multi', titre: `${k.length >= 5 ? 'Ace' : `${k.length} kills`} : ${nom(p)}`, joueur: p });
  }

  // Dernier de son équipe contre au moins deux adversaires
  const vivants = new Map(equipe), vus = new Set();
  for (const m of vue.morts) {
    vivants.delete(m.victime);
    for (const e of new Set(equipe.values())) {
      const siens = [...vivants].filter((v) => v[1] === e), autres = vivants.size - siens.length;
      if (siens.length !== 1 || autres < 2 || vus.has(e)) continue;
      vus.add(e);
      const gagne = vue.gagnee != null && mienne != null && vue.gagnee === (e === mienne);
      l.push({ t: m.t, genre: 'clutch', titre: `1 contre ${autres}${gagne ? ' gagné' : ''} : ${nom(siens[0][0])}`, joueur: siens[0][0] });
    }
  }

  const mort = vue.morts.find((m) => m.victime === moi);
  if (mort) {
    const venge = adverse(mort) && kills.find((m) => m.victime === mort.tueur && m.t >= mort.t && m.t - mort.t <= VENGEANCE_S);
    l.push({ t: mort.t, genre: 'mort', titre: venge ? `Ta mort, vengée par ${venge.tueur}` : 'Ta mort', joueur: moi });
  }
  const sauve = kills.find((m) => m.tueur === moi && kills.some((a) => a.tueur === m.victime && a.victime !== moi && a.t <= m.t && m.t - a.t <= VENGEANCE_S));
  if (sauve) l.push({ t: sauve.t, genre: 'venge', titre: 'Tu venges un coéquipier', joueur: moi });
  // Le chrono saute une troisième fois à la pose du désamorceur
  if (vue.chrono[2]) l.push({ t: vue.chrono[2][0], genre: 'pose', titre: 'Désamorceur posé', joueur: null });

  return l.sort((a, b) => POIDS[b.genre] - POIDS[a.genre]).slice(0, max).sort((a, b) => a.t - b.t);
}
