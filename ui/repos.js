// L'interface peut-elle être fermée pour rendre sa mémoire ? Jamais pendant un test, une commande ou une question à l'utilisateur.

/** `occupee` : un test tourne ; `attend` : commandes sans réponse ; `fenetres` : fenêtres ouvertes par-dessus ; `charge` : boutons en cours */
export const peutLiberer = ({ occupee = false, attend = 0, fenetres = 0, charge = 0, saisie = false }) => !occupee && !attend && !fenetres && !charge && !saisie;

/** Fenêtres visibles par-dessus l'app : celles du HTML portent `hidden` sur elles ou sur leur cadre */
export const fenetresOuvertes = (doc) => [...doc.querySelectorAll('[role="dialog"]')].filter((x) => !x.closest('[hidden]')).length;
