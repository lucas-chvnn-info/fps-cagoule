# FPS Cagoule

Analyse, optimisation et boost par jeu pour Windows 11. Gratuit, pour moi et mes potes.

- **Analyse complète** : matériel, réglages Windows, optimisations, fichiers à nettoyer, démarrage, applis préinstallées, réglages des jeux et limites msconfig (« Nombre de processeurs » : fausse astuce qui bride Windows), score sur 100 et bouton « Tout corriger ».
- **Optimisations** : réglages Windows réversibles (valeur d'origine sauvegardée, point de restauration), programmes au démarrage activables et désactivables (comme le Gestionnaire des tâches).
- **Optimiser en un clic** : « Optimisation recommandée », « Boost maximum » (54 réglages : Windows, carte graphique dont NVIDIA, alimentation et processeur, arrière-plan, réseau, souris et clavier, confort et vie privée) et « Tout annuler ». Une « Zone risquée » à part (jamais appliquée en lot, confirmation pour chaque réglage) : protections Spectre/Meltdown, isolation du noyau (VBS), hyperviseur et dynamic tick (bcdedit, avec BitLocker suspendu pour un redémarrage), exclusion des dossiers de jeux de Defender.
- **Boost par jeu** : quand un jeu se lance, plan Performances élevées, priorité haute, GPU le plus puissant, fermeture des programmes choisis. Tout revient comme avant à la fin. Priorité haute enregistrée dans Windows (appliquée au lancement, que l'anti-triche ne peut pas refuser), mémoire en veille vidée pendant la partie quand elle devient basse. Mode Boost max : plan Performances optimales, minuteur 0,5 ms.
- **Analyse et tests** : matériel, test de ping (box et Internet, gigue, pertes), test de fréquence de la souris.
- **Écrans** : résolution par format (16:9, 16:10, 4:3, 5:4, 21:9…), fréquence, mise à l'échelle (étirée ou bandes noires) avec retour automatique après 15 s sans confirmation, HDR, couleurs en jeu (luminosité, contraste, gamma, vibrance NVIDIA). Résolution par jeu (ex. 4:3 étiré) appliquée le temps de la partie.
- **Nettoyage** (façon CCleaner) : fichiers temporaires, corbeille, caches des navigateurs, de Discord et de Steam, rapports d'erreurs, anciens téléchargements de Windows Update, journaux, caches de shaders (au choix), optimisation des disques (TRIM), suppression des applis préinstallées de Windows (Candy Crush, TikTok, Clipchamp…) et désinstallation des programmes. Pas de nettoyage du registre.
- **Pilotes** : tous les périphériques du PC avec leur pilote et leur état, mises à jour Windows Update associées à chaque appareil, recherche web par identifiant matériel, dernier pilote NVIDIA téléchargé directement (sans NVIDIA App).
- **Réglages dans les jeux** : Fortnite, Valorant, Rainbow Six Siege, CS2, Apex Legends, Rocket League, Marvel Rivals et The Finals. Seules les clés déjà présentes dans leurs fichiers sont changées (V-Sync, flou, ombres lourdes, effets), distance d'affichage et textures gardées, copie d'origine et bouton « Restaurer ».
- **Benchmark** : processeur (1 cœur, tous les cœurs), mémoire (débit, latence), disque (lecture, écriture, 4 Ko au hasard) et carte graphique (scène 3D en 1080p, WebGL), historique et comparaison avant/après optimisations.
- **Jeux détectés tout seuls** : Steam, Epic, GOG, Ubisoft Connect, Battle.net, EA, Rockstar et Riot.
- **Selon ta carte graphique** : NVIDIA (réglages du pilote, overclocking), AMD Radeon (Anti-Lag, Chill, Boost, Enhanced Sync, préréglages Économie à Rage, via ADLX) ou Intel (renvoi vers son logiciel).
- **Overclocking NVIDIA** : décalage de fréquence du GPU et de la mémoire, limite de puissance ; mode automatique qui monte par paliers en vérifiant pixel par pixel que la carte calcule juste, garde une marge, et coupe l'OC après un arrêt brutal pendant une partie. Pas d'OC processeur (BIOS).
- **Compteur FPS** : FPS moyen, 1 % low et 0,1 % low de chaque partie (avec [PresentMon](https://github.com/GameTechDev/PresentMon), Intel, licence MIT), comparaison avec et sans boost, saccades, programmes de fond gourmands, origine des lags (box ou Internet) et effet réel de chaque pilote ou optimisation.

Les clips et le suivi Rainbow Six ont leur propre app depuis la 0.38 : [R6 Cagoule](https://github.com/lucas-chvnn-info/r6-cagoule).

## Léger en arrière-plan

L'app est écrite avec [Tauri](https://tauri.app) (Rust) : en arrière-plan, il ne reste qu'un petit programme natif qui regarde la liste des processus toutes les 4 secondes. L'interface (WebView2) n'existe que quand la fenêtre est ouverte. PresentMon ne tourne que pendant les parties. L'app affiche sa propre consommation en bas du menu.

## Installer

Télécharge `FPS Cagoule_x.y.z_x64-setup.exe` dans la [dernière version](https://github.com/lucas-chvnn-info/fps-cagoule/releases/latest). Windows SmartScreen prévient que l'éditeur est inconnu (l'app n'est pas signée) : « Informations complémentaires » → « Exécuter quand même ». Les mises à jour s'installent ensuite toutes seules.

## Signature du code

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org) (demande en cours). Voir la [politique de signature et de confidentialité](CODE_SIGNING_POLICY.md) : l'app n'envoie aucune donnée personnelle.

## Développement

- `npm test` : tests de l'évaluation (Node).
- `cargo test --manifest-path src-tauri/Cargo.toml` : tests Rust (sous Windows).
- Publier une version : changer la version dans `package.json`, `src-tauri/Cargo.toml` et `src-tauri/tauri.conf.json`, puis pousser un tag `vX.Y.Z`. GitHub Actions compile l'installateur sur Windows et publie la version, que les apps installées récupèrent toutes seules.
