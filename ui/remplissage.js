// Les FPS suffisent-ils à alimenter l'écran ? Un 240 Hz ne sert à fond que si le jeu tourne à 240.

/**
 * `courbe` : FPS par tranche de temps ; `hz` : fréquence de l'écran ; `limite` : ce qui limitait les FPS (gpu, cpu…).
 * Renvoie { part (%), manque (FPS en moyenne quand ça ne suffit pas), titre, classe, conseil } ou null si on ne peut pas juger.
 */
export function remplissage(courbe, hz, limite) {
  if (!(hz >= 50) || !(courbe?.length >= 10)) return null;
  // Une limite réglée juste sous l'écran (237 pour 240, conseillée avec G-Sync ou FreeSync) compte comme pleine
  const but = hz * 0.97, dessous = courbe.filter((v) => v < but), part = Math.round((1 - dessous.length / courbe.length) * 100);
  const manque = dessous.length ? Math.max(1, Math.round(hz - dessous.reduce((t, v) => t + v, 0) / dessous.length)) : 0;
  if (part >= 90) return { part, manque, titre: 'Bien alimenté', classe: '', conseil: 'Tes FPS suivent ton écran presque tout le temps.' };
  const quoi = {
    cpu: 'Baisser les graphismes n\'y changera presque rien : c\'est ton processeur qui limite.',
    chaleur: 'Règle d\'abord la chaleur, ta carte graphique ralentit à cause d\'elle.',
    plafond: 'Une limite de FPS est réglée trop bas pour ton écran : regarde dans le jeu et dans le pilote.',
  }[limite] || 'Pour le remplir, baisse les ombres, les reflets ou l\'échelle de rendu.';
  return { part, manque, titre: part >= 50 ? 'Rempli une partie du temps' : 'Pas assez de FPS', classe: part >= 50 ? '' : 'alerte', conseil: quoi };
}
