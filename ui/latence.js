// Réactivité d'un jeu : lecture du relevé de latence fait pendant une partie.

/** `s` : la session. null sans relevé. { ms, clic (vrai si mesuré depuis un clic), titre, classe, texte, bureau } */
export function jugerLatence(s) {
  const l = s?.latence;
  if (!l?.image) return null;
  const clic = l.clic != null, ms = Math.round(l.clic ?? l.image), images = s.moyenne > 0 ? l.image / (1000 / s.moyenne) : 0, bureau = l.chemin === 'bureau';
  const [titre, classe] = bureau ? ['Affiché en retard', 'alerte'] : l.image <= 20 ? ['Très réactif', ''] : l.image <= 38 ? ['Réactif', ''] : ['Lent à réagir', 'alerte'];
  const texte = bureau ? 'Le jeu passe par le bureau de Windows, qui affiche ses images plus tard : choisis « Plein écran » dans ses options.'
    // Plus de trois images d'attente avec la carte graphique à fond : des images prêtes font la queue
    : images > 3 && s.limite?.genre === 'gpu' ? 'Des images attendent devant ta carte graphique : active NVIDIA Reflex dans le jeu s\'il le propose, ou limite tes FPS un peu sous leur moyenne.'
    : classe ? 'Coupe la synchronisation verticale dans le jeu, et baisse les graphismes pour gagner des FPS.'
    : 'Ce que tu fais arrive vite à l\'écran.';
  return { ms, clic, titre, classe, texte, bureau };
}
