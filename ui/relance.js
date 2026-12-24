// Quand une petite fenêtre se ferme, il arrive que Windows perde la réponse destinée à une autre fenêtre : la page
// attendrait alors pour toujours. Une lecture sans réponse est donc redemandée ; la première réponse arrivée compte.

/** Lectures sans effet : on peut les refaire sans risque. Rien de ce qui change le PC n'est ici */
export const LECTURES = new Set(('etat_app tweaks_liste astuces_lire changements espace_disques disques_rapides jeu_technos nettoyage_dernier nettoyage_analyser '
  + 'programmes_liste coeurs_liste memoire_programmes processeur oc_etat temperature_gpu pc_direct carte_graphique jeux_cartes limite_fps sante_pc comptes_steam '
  + 'amd_etat bios_infos dns_etat benchmarks jeux_configs applis_windows extinction_etat demarrage_liste demarrage_durees plantages_lire profils_get '
  + 'reglages_get sessions conso processus_liste demarrage_auto_get ecrans_liste couleurs_get reseau_cartes peripheriques usb_lire reparer_etat '
  + 'place_avancement pilote_nvidia_progression analyser analyser_disques endurance_lire moniteur_lire').split(' '));

export function patient(demander, prevenir = () => {}, attentes = [3000, 12000]) {
  return new Promise((ok, non) => {
    let fils = [];
    const fin = (f) => (v) => { fils.forEach(clearTimeout); f(v); };
    const essayer = () => demander().then(fin(ok), fin(non));
    fils = attentes.map((ms) => setTimeout(() => { prevenir(); essayer(); }, ms));
    essayer();
  });
}
