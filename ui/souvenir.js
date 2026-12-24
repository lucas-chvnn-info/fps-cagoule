// Pages instantanées : chaque lecture lente de Windows est gardée, et montrée tout de suite la fois d'après.
// La vraie réponse arrive ensuite ; la page n'est redessinée que si elle a changé (une case cochée entre-temps reste cochée).

const PREFIXE = 'su:', MAX = 400000;

/** `stockage` : localStorage. `version` : après une mise à jour, les anciens souvenirs peuvent avoir une autre forme */
export function creerSouvenirs(stockage, version = '') {
  const lire = (cle) => {
    try {
      const x = JSON.parse(stockage.getItem(PREFIXE + cle));
      return x?.v === version ? x.d : null;
    } catch { return null; }
  };
  const garder = (cle, d) => {
    const texte = JSON.stringify({ v: version, d });
    try { if (texte.length <= MAX) stockage.setItem(PREFIXE + cle, texte); else stockage.removeItem(PREFIXE + cle); } catch { /* plein : la page attendra Windows, comme avant */ }
  };
  const numeros = new Map(), montres = new Map();
  /** Montre le souvenir (une fois par ouverture de l'app), puis la réponse si elle est différente. `montrer(valeur, frais)`.
   *  `douce` faux (après une action) : la réponse est toujours redessinée. */
  async function dabord(cle, demander, montrer, douce = true) {
    const n = (numeros.get(cle) || 0) + 1;
    numeros.set(cle, n);
    if (!montres.has(cle)) {
      const ancien = lire(cle);
      if (ancien != null) {
        try { montrer(ancien, false); montres.set(cle, JSON.stringify(ancien)); } catch { /* souvenir illisible : on attend la réponse */ }
      }
    }
    const neuf = await demander();
    // Une lecture plus récente est partie entre-temps : c'est elle qui compte
    if (numeros.get(cle) !== n || neuf == null) return neuf;
    const texte = JSON.stringify(neuf);
    const change = montres.get(cle) !== texte;
    if (change) { montres.set(cle, texte); garder(cle, neuf); }
    if (change || !douce) montrer(neuf, true);
    return neuf;
  }
  return { lire, garder, dabord };
}
