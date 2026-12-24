// Ce qui a changé à chaque version. Chargé seulement après une mise à jour (voir montrerNouveautes).

const JOUER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>';
export const ICONES = {
  eclair: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2.5 5 13.500h6L10 21.500l8.500-11.500h-6z"/></svg>',
  trophee: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5.5H3.800c0 3 1.2 4.700 3.700 5M17 5.500h3.200c0 3-1.2 4.700-3.700 5M12 14v3.500M8.500 20h7"/></svg>',
  recherche: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
  sauvegarde: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/><path d="M12 16v-5M9.5 13.5 12 11l2.5 2.5"/></svg>',
  duo: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M14 14.5a4.5 4.5 0 0 1 6.5 4.5"/></svg>',
  jouer: JOUER,
  courbe: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l5-6 4 3 5-7 4 4"/><path d="M3 21h18"/></svg>',
  chaud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v7"/></svg>',
  discord: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7.5c3-1.5 7-1.5 10 0l1.5 9c-1.5 1.3-3 2-4.5 2l-.8-1.6M7 7.5 5.5 16.5c1.5 1.3 3 2 4.5 2l.8-1.6M8.5 15c2.3 1 4.7 1 7 0"/><circle cx="9.5" cy="12" r="1"/><circle cx="14.5" cy="12" r="1"/></svg>',
  reglages: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  clips: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10.5l5-3v9l-5-3z"/></svg>',
  montage: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 20M8.1 15.9 20 4"/></svg>',
  dossier: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  analyse: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>',
  tests: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5a10 10 0 0 1 14 0M8 15.8a5.6 5.6 0 0 1 8 0"/><circle cx="12" cy="19" r="1.1"/><path d="M2.5 9a14 14 0 0 1 19 0"/></svg>',
  jeux: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L14 14h-4l-1.6 1.8A3 3 0 0 1 3 14v-1a4 4 0 0 1 4-4z"/><path d="M8 11v3M6.5 12.5h3"/><circle cx="16" cy="12" r=".8"/></svg>',
  nettoyage: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>',
  ecrans: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  optimisations: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  accueil: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="10" rx="1.5"/><rect x="13" y="3" width="8" height="6" rx="1.5"/><rect x="13" y="11" width="8" height="10" rx="1.5"/><rect x="3" y="15" width="8" height="6" rx="1.5"/></svg>',
  benchmark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-6"/><circle cx="12" cy="18" r="1.5"/></svg>',
};

export const NOUVEAUTES = {
  '0.141.2': [
    { icone: 'jeux', titre: 'Image d\'un jeu', texte: '« Changer l\'image » ouvre maintenant la vraie fenêtre de Windows.' },
  ],
  '0.141.1': [
    { icone: 'jeux', titre: 'Image d\'un jeu', texte: '« Changer l\'image » marche à chaque fois, et les messages passent devant les fenêtres.' },
  ],
  '0.141.0': [
    { icone: 'nettoyage', grande: true, titre: 'L\'app rend sa mémoire', texte: 'Réduite depuis 3 minutes ou cachée par un jeu, sa fenêtre se ferme toute seule. Le boost continue. Rouvre-la avec l\'icône près de l\'heure.' },
  ],
  '0.140.0': [
    { icone: 'reglages', grande: true, titre: 'Boîtier aquarium', texte: 'Deux vitres, ventilateurs à droite de la carte mère et en bas, radiateur sur le côté. Dans Mon PC, bouton Personnaliser.' },
    { icone: 'chaud', grande: true, titre: 'Revoir la chaleur en 3D', texte: 'Dans Statistiques, ton PC se réchauffe sous tes yeux du début à la fin de la partie.' },
  ],
  '0.139.0': [
    { icone: 'benchmark', grande: true, titre: 'Ton PC en vue thermique', texte: 'À la fin du test d\'endurance, il s\'affiche en 3D, coloré par la chaleur qu\'il a atteinte.' },
    { icone: 'reglages', titre: 'Tes réglages HWiNFO restent intacts', texte: 'Si tu l\'utilisais déjà, tes noms de capteurs avec accents ne sont plus abîmés.' },
  ],
  '0.138.0': [
    { icone: 'chaud', titre: 'Avant et après le dépoussiérage', texte: 'Relance le test d\'endurance : l\'app te dit combien de degrés tu as gagnés depuis le test d\'avant.' },
    { icone: 'jeux', titre: 'Processeur trop chaud pendant une partie', texte: 'L\'app te prévient à la fin et te dit quoi faire, comme pour la carte graphique.' },
  ],
  '0.137.0': [
    { icone: 'chaud', titre: 'Trop chaud plutôt que trop vieux', texte: 'Si ton processeur ralentit parce qu\'il chauffe, l\'app te dit de mieux le refroidir avant d\'en acheter un autre.' },
    { icone: 'eclair', titre: 'Plus rien ne grossit sous la souris', texte: 'Les derniers petits zooms du menu et des jeux ont disparu.' },
  ],
  '0.136.0': [
    { icone: 'ecrans', titre: 'Plus de capteurs sur ton deuxième écran', texte: 'Point chaud de la carte graphique et watts du processeur, aussi sur ton téléphone.' },
    { icone: 'nettoyage', titre: 'HWiNFO se ferme avec l\'app', texte: 'Et si tu coupes la température du processeur, son pilote s\'arrête aussi, sans redémarrer.' },
  ],
  '0.135.0': [
    { icone: 'chaud', titre: 'Tes températures en courbe', texte: 'Sur l\'accueil, chaque température a sa petite courbe. Clique dessus pour tout savoir sur la pièce.' },
    { icone: 'jouer', titre: 'Processeur vérifié avant de jouer', texte: '« Prêt à jouer ? » te prévient s\'il est déjà chaud sans jeu : pompe arrêtée ou ventilateur bloqué.' },
  ],
  '0.134.0': [
    { icone: 'analyse', titre: 'Encore plus de capteurs', texte: 'Clique sur une pièce du PC en 3D : point chaud et mémoire de la carte graphique, mémoire vive, carte mère, watts du processeur et vitesse des ventilateurs.' },
  ],
  '0.133.0': [
    { icone: 'chaud', titre: 'La température du processeur, partie par partie', texte: 'Sa courbe est à côté de celle de la carte graphique dans les statistiques, et l\'app te prévient s\'il chauffe trop en jeu.' },
  ],
  '0.132.0': [
    { icone: 'analyse', grande: true, titre: 'Températures CPU et GPU en grand', texte: 'Sur l\'accueil et à côté des FPS en jeu. Pour le processeur, clique une fois sur « Afficher ».' },
  ],
  '0.131.0': [
    { icone: 'jouer', titre: 'Le vaisseau sur les petits écrans', texte: '« Prêt à jouer ? » garde son vaisseau en 3D même quand l\'écran est bas ou agrandi.' },
  ],
  '0.130.0': [
    { icone: 'eclair', titre: 'Overclocking gardé après la veille', texte: 'Certains pilotes NVIDIA l\'oublient quand le PC sort de veille. S\'il est réglé pour le démarrage, l\'app le remet.' },
  ],
  '0.129.0': [
    { icone: 'courbe', titre: 'Jeu laissé ouvert, PC en veille', texte: 'La veille n\'est plus comptée comme du temps de jeu, et ne fait plus chuter tes FPS moyens. Pareil quand un jeu reste réduit longtemps.' },
  ],
  '0.128.0': [
    { icone: 'jeux', titre: 'Un jeu parti au ralenti est remis d\'aplomb', texte: 'Si le programme qui ouvre ton jeu tourne en priorité basse, le jeu aussi. Le Boost le voit et le remet à la normale.' },
  ],
  '0.127.0': [
    { icone: 'jouer', titre: 'Les jeux lancés depuis l\'app partent à pleine vitesse', texte: 'Quand FPS Cagoule s\'ouvrait avec Windows, il tournait en priorité basse, et les jeux qu\'il lançait aussi. C\'est réparé.' },
  ],
  '0.126.0': [
    { icone: 'eclair', titre: 'Après la partie, tout repart vraiment à fond', texte: 'Un onglet ou une fenêtre ouverts pendant ta partie pouvaient rester lents après. Ils retrouvent leur vitesse eux aussi.' },
  ],
  '0.125.0': [
    { icone: 'eclair', titre: 'Un vrai bug de lenteur réparé', texte: 'Rarement, l\'app pouvait s\'emballer : un cœur du processeur à fond et des Go de mémoire, jusqu\'à ce que tu la fermes. C\'est fini.', grande: true },
  ],
  '0.124.0': [
    { icone: 'courbe', titre: 'Un pilote qui fait perdre des FPS ? Plus conseillé', texte: 'La page Pilotes te dit « Garde le tien » si tu as déjà essayé le nouveau et qu\'il était moins bon.' },
  ],
  '0.123.0': [
    { icone: 'optimisations', titre: 'Remettre l\'ancien pilote', texte: 'Si un nouveau pilote NVIDIA te fait perdre des FPS, l\'accueil propose de remettre celui d\'avant en un clic.', grande: true },
  ],
  '0.122.0': [
    { icone: 'jouer', titre: 'Un souci ? Dit au décollage', texte: 'Quand tu lances un jeu, l\'app vérifie pendant qu\'il s\'ouvre : mise à jour en attente, écran pas à fond, mémoire pleine. Rien à dire ? Elle se tait.' },
  ],
  '0.121.0': [
    { icone: 'optimisations', titre: '3 nouvelles optimisations', texte: 'Le son du jeu ne baisse plus quand un appel démarre, le bouton Xbox n\'ouvre plus la Game Bar, et les gros dossiers s\'ouvrent plus vite.' },
  ],
  '0.120.0': [
    { icone: 'jouer', grande: true, titre: 'Paré au décollage', texte: '« Prêt à jouer ? » en 3D : chaque point vérifié allume son segment, et tout au bleu, les moteurs démarrent.' },
    { icone: 'jeux', titre: 'Mise à jour en attente ?', texte: '« Prêt à jouer ? » te prévient si Steam doit d\'abord mettre ton jeu à jour.' },
  ],
  '0.119.0': [
    { icone: 'sauvegarde', titre: 'Rien ne reste au ralenti', texte: 'Si l\'app est coupée en pleine partie, tes programmes de fond retrouvent leur vitesse à son prochain lancement.' },
  ],
  '0.118.0': [
    { icone: 'jouer', titre: 'Trop de choses par-dessus le jeu ?', texte: '« Prêt à jouer ? » te prévient quand Overwolf, RivaTuner, Medal ou NVIDIA se superposent.' },
    { icone: 'trophee', titre: 'Joyeux Noël', texte: 'Ton PC en 3D a sa guirlande et ses cadeaux. Tout s\'éteint avec « Ambiance de Noël », dans les réglages.' },
  ],
  '0.117.0': [
    { icone: 'eclair', titre: 'Le jeu servi en premier, partout', texte: 'Pendant une partie, les programmes de fond passent après lui sur le disque et en mémoire aussi, plus seulement sur le processeur.' },
    { icone: 'analyse', titre: 'D\'une pièce à son direct', texte: 'Clique une pièce du PC en 3D, puis « Voir en direct ».' },
  ],
  '0.116.0': [
    { icone: 'nettoyage', grande: true, titre: 'Tes disques en 3D, en direct', texte: 'Page Composants : la place prise, la température et les données qui entrent et sortent de chaque disque.' },
  ],
  '0.115.0': [
    { icone: 'jeux', grande: true, titre: 'DLSS, FSR, Reflex : ton jeu les a ?', texte: 'Dans la fiche de chaque jeu, avec quoi activer selon ta carte et ce qui limite tes parties.' },
  ],
  '0.114.0': [
    { icone: 'recherche', titre: 'Pilotes sans attente', texte: 'La dernière liste s\'affiche tout de suite pendant que Windows Update cherche.' },
  ],
  '0.113.0': [
    { icone: 'reglages', titre: 'Prêt pour les anti-triches ?', texte: 'Réglages du BIOS : l\'app vérifie Secure Boot, TPM 2.0 et l\'intégrité de la mémoire, que Call of Duty, FACEIT ou la division Légende de R6 exigent.' },
    { icone: 'nettoyage', titre: 'Durée de vie de ton SSD', texte: 'Page Composants : les années qu\'il lui reste, et une alerte quand il arrive en fin de vie.' },
  ],
  '0.112.0': [
    { icone: 'jeux', grande: true, titre: 'Des cœurs réservés à ton jeu', texte: 'Pendant tes parties, les programmes de fond n\'ont droit qu\'à quelques cœurs du processeur. Tout redevient normal à la fin.' },
    { icone: 'analyse', titre: 'Tes cœurs en 3D', texte: 'Page Composants : chaque cœur du processeur monte et descend avec son travail, en direct.' },
  ],
  '0.111.0': [
    { icone: 'eclair', grande: true, titre: 'Analyse presque instantanée', texte: 'Ton PC, son BIOS et tes applis sont lus directement, sans attendre Windows.' },
    { icone: 'tests', titre: 'Wi-Fi plus stable en jeu', texte: 'Pendant tes parties, Windows arrête de chercher d\'autres réseaux : moins de pics de ping.' },
    { icone: 'jeux', titre: 'Programmes de fond au ralenti', texte: 'Pendant tes parties, navigateur et lanceurs passent en mode efficacité. Les applis d\'appel gardent leur vitesse.' },
    { icone: 'reglages', titre: 'Plus d\'attente sans fin', texte: 'Si Windows perd une réponse après une partie, l\'app la redemande toute seule.' },
  ],
  '0.110.0': [
    { icone: 'analyse', titre: 'Ta mémoire vive en 3D', texte: 'Tes barrettes se remplissent case par case : survole un programme pour voir la place qu\'il prend.' },
    { icone: 'eclair', titre: 'Plantages lus en un éclair', texte: 'L\'app lit directement le journal de Windows.' },
  ],
  '0.109.0': [
    { icone: 'tests', titre: 'Ton Wi-Fi passé au crible', texte: 'L\'app te dit si tu es sur la bande encombrée ou si le signal est faible, et quoi changer.' },
  ],
  '0.108.0': [
    { icone: 'eclair', titre: 'Fermeture du bilan plus rapide', texte: 'L\'app pouvait se bloquer quelques secondes quand la petite fenêtre du bilan se fermait.' },
    { icone: 'analyse', titre: 'Prise USB trop lente', texte: 'L\'analyse te prévient si un disque ou une caméra rapides sont branchés sur une prise lente.' },
  ],
  '0.107.0': [
    { icone: 'analyse', titre: 'Tes prises USB en 3D', texte: 'Dans Composants : ce qui est branché où, à quelle vitesse, et ce qui irait plus vite sur une autre prise.' },
  ],
  '0.106.0': [
    { icone: 'eclair', titre: 'Page Pilotes bien plus rapide', texte: 'L\'app lit tes appareils directement dans Windows, sans passer par un autre programme.' },
  ],
  '0.105.0': [
    { icone: 'courbe', titre: 'Un jeu qui ralentit avec le temps', texte: 'Si tes FPS fondent au fil d\'une longue partie, l\'app te dit au bout de combien de minutes, et quoi faire.' },
  ],
  '0.104.0': [
    { icone: 'ecrans', titre: 'Tableau de bord du téléphone réparé', texte: 'Il restait vide depuis quelques versions. Tes FPS et tes températures y sont de retour.' },
    { icone: 'courbe', titre: 'Pourquoi ça a saccadé', texte: 'L\'app sait si c\'est ta première partie depuis un nouveau pilote ou une mise à jour du jeu : là, c\'est normal et ça passe.' },
  ],
  '0.103.0': [
    { icone: 'jouer', titre: 'La réactivité de tes jeux, pour de vrai', texte: 'Le délai entre ton clic et l\'écran n\'était pas relevé pendant les parties : c\'est réparé. Il s\'affiche après ta prochaine partie de plus de 5 minutes.' },
    { icone: 'courbe', titre: 'Tes pilotes surveillés en jeu', texte: 'Pendant chaque partie, l\'app repère toute seule le pilote qui bloque ton processeur. La fiche de la partie dit lequel, et quoi faire.' },
    { icone: 'eclair', titre: 'Ouverture plus rapide', texte: 'L\'app charge tous ses fichiers d\'un coup au lieu de les demander un par un.' },
  ],
  '0.102.0': [
    { icone: 'jouer', grande: true, titre: 'De ta souris à l\'écran', texte: 'Dans les statistiques, suis ton clic en 3D : le temps perdu dans la souris, le jeu, le processeur, la carte et l\'écran, et ce qui t\'en ferait gagner le plus.' },
    { icone: 'eclair', titre: 'Tests plus rapides', texte: 'La page des tests ne t\'attend plus : ta connexion s\'affiche tout de suite.' },
  ],
  '0.101.0': [
    { icone: 'courbe', grande: true, titre: 'Quel pilote te fait saccader ?', texte: 'Dans les tests, l\'app mesure en direct et en 3D combien de temps chaque pilote bloque ton processeur. Lance-la, retourne jouer, et elle te dit lequel et quoi faire.' },
    { icone: 'eclair', titre: 'Des pages plus rapides', texte: 'Les optimisations se rouvrent sans tout relire, et chaque page glisse dans le bon sens.' },
  ],
  '0.100.0': [
    { icone: 'chaud', grande: true, titre: 'Ton PC en vue thermique', texte: 'Tes pièces prennent la couleur de leur vraie température, et tu vois l\'air entrer, chauffer et ressortir. Page Composants, « Vue thermique ».' },
    { icone: 'courbe', grande: true, titre: 'Où part ton ping', texte: 'Le trajet jusqu\'au serveur en 3D : ta box, ton opérateur, puis Internet. Tu vois d\'un coup d\'œil où se perd le temps. Onglet Tests, Connexion.' },
    { icone: 'eclair', titre: 'Encore plus rapide', texte: 'L\'app interroge Windows sans relancer PowerShell à chaque fois, et analyse ton PC en trois morceaux à la fois.' },
    { icone: 'optimisations', titre: '3 nouvelles optimisations', texte: 'Pas de redémarrage pendant que tu joues, fréquence variable dans tous les jeux, et cache NVIDIA sans limite.' },
    { icone: 'sauvegarde', titre: 'HDR auto et VRR rendus', texte: 'Une ancienne version pouvait les couper en activant « Jeux en fenêtre ». C\'est réparé, et remis comme avant.' },
    { icone: 'analyse', titre: 'Accès direct des disques', texte: 'La fiche Disque dit si DirectStorage peut marcher, et quel programme le bloque.' },
  ],
  '0.99.0': [
    { icone: 'optimisations', grande: true, titre: 'Le réacteur de ton PC', texte: 'Chaque optimisation est une cellule en 3D. Active-la : elle s\'allume et envoie son énergie au cœur. Clique sur une cellule pour voir son réglage.' },
    { icone: 'eclair', titre: 'Pages instantanées', texte: 'Tes pages s\'ouvrent déjà remplies, sans attendre Windows. L\'intro est plus courte à partir de la deuxième ouverture du jour.' },
  ],
  '0.98.0': [
    { icone: 'reglages', grande: true, titre: 'Mauvaises astuces réparées', texte: 'Beaucoup de réglages conseillés sur Internet abîment Windows : horloge lente, téléchargements bridés, son qui craque… L\'app les trouve et remet les valeurs normales. Dans Optimisations.' },
  ],
  '0.97.1': [
    { icone: 'montage', titre: 'Ton PC en 3D, plus propre', texte: 'Le ventilateur arrière, la carte mère et les tuyaux du watercooling ne se traversent plus.' },
  ],
  '0.97.0': [
    { icone: 'analyse', titre: 'Ta mémoire vive est-elle pleine ?', texte: 'Trop de programmes ouverts, et ton jeu saccade. L\'app suit maintenant la mémoire pendant tes parties et te dit quand elle déborde.' },
    { icone: 'eclair', titre: 'Analyse deux fois plus rapide', texte: 'L\'analyse du PC et la page Optimisations attendent beaucoup moins Windows.' },
  ],
  '0.96.0': [
    { icone: 'recherche', titre: 'Masque un conseil', texte: 'Tu ne veux pas suivre un point de « À corriger » ? La croix le cache. Il revient seulement si ça s\'aggrave, ou quand tu cliques sur « Réafficher ».' },
  ],
  '0.95.0': [
    { icone: 'ecrans', titre: 'Ton écran est-il bien branché ?', texte: 'L\'analyse te prévient si ton écran passe par la carte mère au lieu de ta carte graphique, si la carte est dans le mauvais emplacement, si un écran n\'est pas à sa vraie fréquence ou si le BIOS freine tes FPS.' },
    { icone: 'courbe', titre: 'La bonne limite de FPS', texte: 'Pour chaque jeu, une limite que ton PC tient tout le temps. Avec une carte NVIDIA, tu la poses d\'un clic. Statistiques, en bas de la partie.' },
  ],
  '0.94.0': [
    { icone: 'analyse', titre: 'Et si je changeais de carte ?', texte: 'Choisis une carte graphique ou un processeur : l\'app estime tes FPS dans les jeux que tu as déjà joués. Mon PC, Composants.' },
    { icone: 'dossier', titre: 'Tes jeux sur le bon disque', texte: 'L\'analyse te prévient si un jeu est sur un vieux disque dur alors que ton SSD a de la place, et si ton câble réseau est bridé.' },
  ],
  '0.93.0': [
    { grande: true, icone: 'eclair', titre: 'Ton PC en 3D sur le deuxième écran', texte: 'Sans jeu, le tableau de bord montre ton PC, l\'heure et tes températures. Pour le garder affiché : Réglages, Tableau de bord sur mon deuxième écran.' },
  ],
  '0.92.0': [
    { grande: true, icone: 'courbe', titre: 'Le coupable du lag', texte: 'Un programme télécharge pendant ta partie ? Le bilan de fin te dit lequel, et si le lag venait de là.' },
  ],
  '0.91.0': [
    { grande: true, icone: 'recherche', titre: 'Qui prend ta connexion ?', texte: 'Un téléchargement te fait laguer ? L\'app te dit quel programme c\'est. Dans « Prêt à jouer ? » et Mon PC, Tests.' },
  ],
  '0.90.0': [
    { grande: true, icone: 'recherche', titre: 'Ça tourne chez moi ?', texte: 'Un jeu te tente ? L\'app compare sa config demandée à ton PC avant que tu l\'achètes. Dans Mes jeux.' },
  ],
  '0.89.0': [
    { icone: 'recherche', titre: 'Pourquoi ton jeu a planté', texte: 'Le bilan ratait souvent la raison du plantage. Il la trouve maintenant.' },
    { grande: true, icone: 'chaud', titre: 'Extinction toute seule', texte: 'Ton PC s\'éteint quand le jeu est téléchargé, quand tu quittes ta partie, ou dans une heure. Bouton en bas du menu.' },
  ],
  '0.88.0': [
    { icone: 'eclair', titre: 'Pages plus rapides', texte: 'Au démarrage, ce qui est prêt s\'affiche sans attendre les lectures lentes de Windows.' },
  ],
  '0.87.0': [
    { grande: true, icone: 'duo', titre: 'Duel de PC', texte: 'Ton PC contre celui d\'un pote, en 3D : scores et FPS sur vos jeux communs. Mon PC, Duel.' },
  ],
  '0.86.0': [
    { icone: 'sauvegarde', titre: 'Un jeu a perdu tes réglages ?', texte: 'L\'accueil te prévient, et tu les remets en un clic.' },
  ],
  '0.85.0': [
    { icone: 'recherche', titre: 'Un truc ne marche pas ?', texte: 'Réglages, Copier le diagnostic : l\'app note ses erreurs, tu n\'as plus qu\'à coller.' },
  ],
  '0.84.0': [
    { icone: 'sauvegarde', titre: 'Tes réglages de jeu en sécurité', texte: 'Gardés après chaque partie. Un jeu a tout remis à zéro ? Ouvre-le dans Mes jeux, Réglages d\'avant.' },
  ],
  '0.83.0': [
    { icone: 'courbe', titre: 'Le bilan sur ton téléphone', texte: 'Quand la partie finit, il affiche tes FPS, la fluidité et le conseil du moment.' },
    { icone: 'eclair', titre: 'Benchmark plus juste', texte: 'Seules les images vraiment finies comptent. Ton score graphique peut un peu bouger : relance-le une fois.' },
  ],
  '0.82.0': [
    { icone: 'dossier', titre: 'Tes gros fichiers oubliés', texte: 'Nettoyage, Voir ce qui prend la place : vieilles vidéos, archives et installateurs, du plus lourd au plus léger.' },
  ],
  '0.81.0': [
    { icone: 'recherche', titre: 'Windows est-il abîmé ?', texte: 'Nettoyage : l\'app vérifie les fichiers de Windows et les répare, avec les outils de Microsoft.' },
  ],
  '0.80.0': [
    { icone: 'reglages', grande: true, titre: 'Ton téléphone en tableau de bord', texte: 'Réglages : scanne le QR code, et ton téléphone affiche FPS, températures et ping pendant que tu joues.' },
  ],
  '0.79.0': [
    { icone: 'courbe', titre: 'Pourquoi tes FPS ont baissé', texte: 'L\'alerte montre tout ce qui a changé juste avant : jeu, Windows, pilote, programmes installés.' },
  ],
  '0.78.0': [
    { icone: 'recherche', titre: 'Ton disque lu bien plus vite', texte: 'Nettoyage : l\'app lit directement l\'index du disque pour montrer ce qui le remplit.' },
    { icone: 'reglages', titre: 'Plus de page bloquée', texte: 'Si Windows ne répond pas, la page le dit au lieu de rester sur « Chargement… ».' },
  ],
  '0.77.0': [
    { icone: 'eclair', titre: 'Le compteur au clavier', texte: 'Ctrl + Maj + F9 en pleine partie : le compteur de FPS apparaît ou disparaît, sans quitter le jeu.' },
  ],
  '0.76.0': [
    { icone: 'trophee', titre: 'Joyeuses fêtes', texte: 'Un bonnet et un peu de neige sur l\'accueil jusqu\'au 2 janvier. Tu peux l\'enlever dans les réglages.' },
  ],
  '0.75.0': [
    { icone: 'dossier', grande: true, titre: 'Ce qui remplit ton disque', texte: 'Tes dossiers en blocs 3D : plus c\'est gros, plus ça prend de place. Clique pour entrer dedans. Page Nettoyage, sur chaque disque.' },
  ],
  '0.74.0': [
    { icone: 'chaud', grande: true, titre: 'Test d\'endurance', texte: 'Cinq minutes à fond, et l\'app te dit si ton PC tient ou s\'il ralentit en chauffant. Dans Mon PC, onglet Benchmark.' },
  ],
  '0.73.0': [
    { icone: 'chaud', titre: 'La poussière, repérée', texte: 'Si ta carte graphique chauffe nettement plus qu\'il y a quelques mois sur le même jeu, l\'accueil te le dit.' },
  ],
  '0.72.0': [
    { icone: 'courbe', titre: 'Le bon pilote pour ton PC', texte: 'Page Pilotes : tes FPS avec chaque version que tu as eue, et s\'il vaut mieux revenir en arrière. Il faut trois parties par version.' },
  ],
  '0.71.0': [
    { icone: 'recherche', titre: '« J\'ai un problème » écoute aussi le son', texte: 'On t\'entend mal, ou tu ne sais pas d\'où viennent les pas : l\'app te guide.' },
  ],
  '0.70.0': [
    { icone: 'recherche', grande: true, titre: 'Visite guidée', texte: 'Le tour de l\'app en sept étapes. Ici, ou plus tard avec Ctrl+K puis « visite ».' },
  ],
  '0.69.0': [
    { icone: 'jouer', titre: 'Prêt à jouer : deux surprises en moins', texte: 'La vérification regarde aussi la batterie de ton casque, ta souris ou ta manette Bluetooth, et si Windows attend un redémarrage.' },
  ],
  '0.68.0': [
    { icone: 'dossier', grande: true, titre: 'Tes jeux qui dorment', texte: 'Ceux que tu n\'as pas lancés depuis plus de deux mois, et la place à reprendre. Dans Optimiser, onglet Nettoyage.' },
  ],
  '0.67.0': [
    { icone: 'discord', grande: true, titre: 'Teste ton micro', texte: 'Tu parles cinq secondes : l\'app te dit si on t\'entend bien, si ça grésille ou s\'il y a trop de bruit autour. Puis tu te réécoutes. Dans Mon PC, onglet Tests.' },
  ],
  '0.66.0': [
    { icone: 'recherche', grande: true, titre: 'Ton jeu vient de planter ?', texte: 'Le bilan s\'ouvre tout de suite avec la cause et quoi faire : pilote graphique, affichage par-dessus le jeu, fichier abîmé…' },
  ],
  '0.65.0': [
    { icone: 'reglages', titre: 'Tes tests rangés', texte: 'Connexion, souris, visée, casque, clavier, manette : une tuile chacun, avec ton dernier résultat.' },
  ],
  '0.64.0': [
    { icone: 'jouer', grande: true, titre: 'Ta manette en 3D', texte: 'Elle bouge à l\'écran comme dans tes mains. L\'app trouve le stick qui dérive et te donne la zone morte à mettre. Dans Mon PC, Tests.' },
  ],
  '0.63.0': [
    { icone: 'sauvegarde', grande: true, titre: 'Remonte le temps', texte: 'Ce que l\'app a changé, jour par jour, avec tes FPS de l\'époque. Un clic, et tes optimisations reviennent comme ce jour-là.' },
  ],
  '0.62.0': [
    { icone: 'recherche', grande: true, titre: 'Ça plante ? L\'app sait pourquoi', texte: 'Jeux fermés tout seuls, écrans bleus, extinctions : elle lit les journaux de Windows et te dit quoi faire. Dans « J\'ai un problème ».' },
  ],
  '0.61.0': [
    { icone: 'jouer', grande: true, titre: 'Décollage', texte: 'Quand tu lances un jeu depuis l\'app, sa jaquette file dans un tunnel de lumière jusqu\'à ce qu\'il s\'ouvre.' },
  ],
  '0.60.0': [
    { icone: 'recherche', grande: true, titre: 'Tout au clavier', texte: 'Ctrl+K : lance un jeu, vérifie ton PC, teste ton écran ou ton casque sans chercher la page. Les fautes de frappe passent aussi.' },
  ],
  '0.59.0': [
    { icone: 'jouer', grande: true, titre: 'Teste ton casque', texte: 'Des pas autour de toi : clique d\'où ils viennent. L\'app voit si la gauche et la droite sont inversées. Dans Mon PC, onglet Tests.' },
  ],
  '0.58.0': [
    { icone: 'recherche', grande: true, titre: 'Ton clavier en 3D', texte: 'Chaque touche s\'enfonce et s\'allume. L\'app repère celles qui tapent deux fois et compte combien passent ensemble. Dans Mon PC, onglet Tests.' },
  ],
  '0.57.0': [
    { icone: 'recherche', grande: true, titre: 'Teste ton écran', texte: 'Fréquence réelle, traînées, pixels morts, cases sombres : en plein écran, avec des vaisseaux en 3D. Dans Mon PC, onglet Écrans.' },
  ],
  '0.56.0': [
    { icone: 'trophee', grande: true, titre: 'Ton année de jeu en ville 3D', texte: 'Une tour par jour joué, tes chiffres un par un, et une image à partager. Sur l\'accueil, jusqu\'à fin janvier.' },
    { icone: 'reglages', titre: 'Pages en pleine largeur', texte: 'Plus de bande vide à droite sur les grands écrans.' },
  ],
  '0.55.0': [
    { icone: 'jouer', grande: true, phare: true, titre: 'Prêt à jouer ?', texte: 'Un clic avant ta partie : connexion, téléchargements, programmes gourmands, écran et chaleur vérifiés en 3 secondes. Sur l\'accueil, carte Jouer.' },
  ],
  '0.54.0': [
    { icone: 'jouer', grande: true, titre: 'Échauffement à la visée', texte: 'Des cibles en 3D avec la même visée que dans ton jeu, et l\'app te dit si ta sensibilité te va. Dans Mon PC, onglet Tests.' },
  ],
  '0.53.0': [
    { icone: 'courbe', grande: true, titre: 'Ton deuxième écran', texte: 'FPS, températures, charge et ping en grand sur ton autre écran pendant que tu joues. À activer dans les réglages.' },
  ],
  '0.52.0': [
    { icone: 'eclair', titre: 'Du clic à l\'écran', texte: 'Après une partie de plus de 5 minutes, l\'app te dit si le jeu réagit vite, et quoi changer sinon.' },
  ],
  '0.51.0': [
    { icone: 'duo', titre: 'Ton ping dans le monde', texte: 'Mon PC, onglet Tests : un globe en 3D avec ton vrai ping vers chaque région de serveurs. Pratique pour choisir la bonne dans un jeu.' },
  ],
  '0.50.0': [
    { icone: 'eclair', titre: 'Ce qu\'il reste à activer', texte: 'Dans Optimisations, le filtre « À activer » réunit tout ce qui est encore éteint. Et clique sur une optimisation pour savoir à quoi elle sert.' },
  ],
  '0.49.0': [
    { icone: 'courbe', grande: true, phare: true, titre: 'Le bilan de ta partie', texte: 'Quand tu quittes un jeu, une petite fenêtre te dit tes FPS, si c\'était fluide et ce qui a gêné. Elle se ferme seule, et se coupe dans les réglages.' },
    { icone: 'jouer', titre: 'Tes jeux près de l\'horloge', texte: 'Clic droit sur l\'icône de FPS Cagoule : tes derniers jeux se lancent de là.' },
  ],
  '0.48.0': [
    { icone: 'recherche', grande: true, phare: true, titre: 'J\'ai un problème', texte: 'FPS bas, saccades, lag, chauffe… Sur l\'accueil, choisis ce qui t\'embête : l\'app cherche la cause dans tes mesures et te donne le bouton qui corrige.' },
    { icone: 'courbe', titre: 'Statistiques par jeu', texte: 'Choisis un jeu en haut des statistiques, ou ouvre-les directement depuis Mes jeux.' },
  ],
  '0.47.0': [
    { icone: 'dossier', grande: true, phare: true, titre: 'Tout est regroupé', texte: 'Quatre parties au lieu de onze pages : Accueil, Mes jeux, Optimiser et Mon PC. Le reste est en onglets, en haut.' },
    { icone: 'reglages', titre: 'Une seule page de réglages', texte: 'La roue dentée ouvre tout d\'un coup. Et sur l\'accueil, ce qu\'il faut corriger est juste sous ton PC.' },
  ],
  '0.46.0': [
    { icone: 'reglages', titre: 'Ta visée, la même partout', texte: 'Mon PC, onglet Tests : donne ta sensibilité dans un jeu, l\'app te donne celle des autres.' },
    { icone: 'recherche', titre: 'Test de souris refait', texte: 'Il reconnaît maintenant les souris jusqu\'à 8000 Hz et te dit si la tienne est bien réglée.' },
  ],
  '0.45.0': [
    { icone: 'recherche', grande: true, titre: 'Quelle pièce changer ?', texte: 'Mon PC, onglet Composants : d\'après tes vraies parties, la pièce à changer en premier. Ou aucune, si ton PC suffit déjà.' },
  ],
  '0.44.0': [
    { icone: 'courbe', titre: 'Ton ping quand ça télécharge', texte: 'Mon PC, onglet Tests : 15 secondes pour savoir si tu lagues dès que quelqu\'un télécharge ou envoie chez toi, et quoi faire.' },
  ],
  '0.43.0': [
    { icone: 'duo', titre: 'Compare deux parties', texte: 'Page Statistiques FPS : choisis une autre partie dans « Comparer à… ». Sa courbe passe derrière et les vrais écarts ressortent.' },
    { icone: 'sauvegarde', titre: 'Nettoyage tout seul', texte: 'Page Nettoyage : active « Tout seul, chaque semaine ». Jamais pendant une partie, et sans toucher à la corbeille ni aux navigateurs.' },
  ],
  '0.42.0': [
    { icone: 'reglages', titre: 'Le compteur où tu veux', texte: 'Réglages, En jeu : clique sur un coin de l\'écran pour y placer le compteur FPS. Il montre aussi une mini-courbe des 40 dernières secondes.' },
    { icone: 'discord', titre: 'Ta config en image', texte: 'Mon PC, bouton « Partager » : ton PC en 3D, ses composants et ton score sur une image à coller dans Discord.' },
  ],
  '0.41.0': [
    { icone: 'chaud', titre: 'La température sous la courbe', texte: 'Dans le détail d\'une partie, vois si tes FPS baissent quand ta carte graphique chauffe. Pour les parties jouées à partir de maintenant.' },
    { icone: 'courbe', grande: true, titre: 'Prévenu quand tes FPS baissent', texte: 'L\'accueil te le dit si un jeu tourne nettement moins bien qu\'avant, avec ce qui a changé au même moment : pilote, chaleur, programme de fond…' },
  ],
  '0.40.0': [
    { icone: 'montage', titre: 'Tes parties en relief', texte: 'Page Statistiques FPS : une crête par partie, en 3D. Clique dessus pour l\'ouvrir, fais glisser pour tourner.' },
    { icone: 'courbe', titre: 'Ton écran est-il bien rempli ?', texte: 'Page Statistiques FPS : combien de temps tes FPS suivent vraiment ton écran, et quoi faire sinon. Marche aussi pour tes anciennes parties.' },
  ],
  '0.39.0': [
    { icone: 'reglages', titre: 'Plus rien ne saute en silence', texte: 'Quand une mise à jour de Windows ou d\'un pilote annule des optimisations, l\'accueil te le dit et les remet en un clic.' },
    { icone: 'dossier', titre: 'Le nettoyage en 3D', texte: 'Chaque cube est un bout de l\'espace à libérer. Au nettoyage, ils s\'envolent.' },
    { icone: 'chaud', titre: 'Un Windows qui démarre plus vite', texte: 'Optimisations, Démarrage : la mémoire que prend chaque programme lancé avec Windows, ceux qui le ralentissent, et la durée de tes derniers démarrages.' },
  ],
  '0.38.0': [
    { icone: 'jouer', grande: true, premiere: true, titre: 'Deux apps, chacune son métier', texte: 'FPS Cagoule se concentre sur ton PC et tes FPS. Les clips et Rainbow Six ont maintenant leur app : R6 Cagoule. Installe-la depuis l\'accueil : elle reprend tes clips, tes comptes et ton historique.' },
    { icone: 'courbe', titre: 'Qui mange tes FPS', texte: 'Page Statistiques FPS, après chaque partie : les saccades sur la courbe, les programmes de fond qui ont pris du processeur, et l\'effet réel de chaque pilote ou optimisation.' },
    { icone: 'eclair', titre: 'Optimisation en 3D', texte: 'Optimisation recommandée et Boost maximum montrent ton PC en 3D et chaque étape qui se valide.' },
    { icone: 'recherche', titre: 'D\'où vient le lag', texte: 'Pendant tes parties, l\'app surveille aussi ta connexion : elle te dit si ça venait de chez toi (box, Wi-Fi) ou d\'Internet. Se coupe dans Réglages, En jeu.' },
    { icone: 'trophee', titre: 'Trophées en 3D', texte: 'Heures de jeu, FPS, score du PC, optimisations : 8 médailles à faire monter de Bronze à Diamant.' },
    { icone: 'reglages', titre: 'Pilotes, plus clair', texte: 'Ta carte graphique en 3D, le pilote installé et le nouveau côte à côte.' },
  ],
  '0.34.0': [
    { icone: 'eclair', grande: true, phare: true, titre: 'Ton PC en 3D', texte: 'Tes vrais composants, éclairés selon leur température. Clique sur une pièce pour tout savoir, et choisis ton boîtier dans Mon PC, Personnaliser.' },
  ],
};
