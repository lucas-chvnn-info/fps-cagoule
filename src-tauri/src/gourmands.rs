// Ce qui tournait en même temps que le jeu : part du processeur prise par chaque programme de fond pendant la partie.
// Calcul pur ; le temps de processeur de chaque processus est relevé toutes les 15 secondes environ.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
pub struct Fond {
    pub nom: String,
    /// % du processeur entier, en moyenne sur la partie
    pub cpu: f32,
    /// Windows, anti-triche, lanceur ou pilote : à laisser tranquille
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub fixe: bool,
}

/// En plus des programmes de Windows : les fermer ou les ralentir peut couper le jeu, le son ou l'image
const FIXES: &[&str] = &[
    "beservice.exe", "beservice_x64.exe", "easyanticheat.exe", "easyanticheat_eos.exe", "vgc.exe", "vgtray.exe", "faceitservice.exe", "faceitclient.exe",
    "steam.exe", "steamwebhelper.exe", "steamservice.exe", "upc.exe", "ubisoftconnect.exe", "ubisoftextension.exe", "epicgameslauncher.exe", "epicwebhelper.exe",
    "riotclientservices.exe", "battle.net.exe", "eadesktop.exe", "eabackgroundservice.exe", "rockstarservice.exe", "gamingservices.exe",
    "nvdisplay.container.exe", "nvcontainer.exe", "atieclxx.exe", "atiesrxx.exe", "radeonsoftware.exe", "presentmon.exe", "wudfhost.exe", "dllhost.exe",
    "wmiprvse.exe", "taskmgr.exe", "conhost.exe", "runtimebroker.exe", "searchindexer.exe", "tiworker.exe", "trustedinstaller.exe", "spoolsv.exe",
];

#[derive(Default)]
pub struct Suivi {
    passages: u32,
    /// pid → (nom, temps de départ, dernier temps lu), en centaines de nanosecondes
    vus: HashMap<u32, (String, u64, u64)>,
    /// Temps des processus déjà fermés, par nom
    finis: HashMap<String, u64>,
}

impl Suivi {
    pub fn relever(&mut self, procs: impl Iterator<Item = (u32, String, u64)>) {
        for (pid, nom, temps) in procs {
            // Lancé pendant la partie : tout son temps compte. Déjà là au début : seulement à partir de maintenant.
            let depart = if self.passages == 0 { temps } else { 0 };
            match self.vus.get_mut(&pid) {
                Some((n, _, dernier)) if *n == nom && temps >= *dernier => *dernier = temps,
                _ => {
                    // Numéro repris par un autre programme : l'ancien est mis de côté
                    if let Some((n, d, f)) = self.vus.insert(pid, (nom, depart, temps)) {
                        *self.finis.entry(n).or_default() += f - d;
                    }
                }
            }
        }
        self.passages += 1;
    }

    /// Les plus gourmands, sans le jeu lui-même
    pub fn bilan(self, jeu: &str, secondes: f64, coeurs: usize, protege: impl Fn(&str) -> bool) -> Vec<Fond> {
        if self.passages < 2 || secondes < 60.0 {
            return vec![];
        }
        self.classer(jeu, secondes, coeurs, protege)
    }

    /// Le même classement, quelle que soit la durée du suivi
    pub fn classer(self, jeu: &str, secondes: f64, coeurs: usize, protege: impl Fn(&str) -> bool) -> Vec<Fond> {
        let mut par_nom = self.finis;
        for (nom, depart, fin) in self.vus.into_values() {
            *par_nom.entry(nom).or_default() += fin - depart;
        }
        let total = secondes * coeurs.max(1) as f64 * 1e7;
        let mut l: Vec<Fond> = par_nom
            .into_iter()
            .filter(|(n, _)| !n.eq_ignore_ascii_case(jeu))
            .map(|(nom, t)| Fond { cpu: (t as f64 / total * 1000.0).round() as f32 / 10.0, fixe: protege(&nom) || FIXES.iter().any(|f| f.eq_ignore_ascii_case(&nom)), nom })
            .filter(|f| f.cpu >= 0.3)
            .collect();
        l.sort_by(|a, b| b.cpu.total_cmp(&a.cpu).then_with(|| a.nom.cmp(&b.nom)));
        l.truncate(6);
        l
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const S: u64 = 10_000_000;

    fn p(pid: u32, nom: &str, s: u64) -> (u32, String, u64) {
        (pid, nom.into(), s * S)
    }

    #[test]
    fn part_de_chaque_programme() {
        let mut s = Suivi::default();
        s.relever(vec![p(1, "jeu.exe", 5), p(2, "chrome.exe", 1000), p(3, "chrome.exe", 10), p(4, "steam.exe", 0), p(5, "calme.exe", 3)].into_iter());
        // Le navigateur a deux processus, le 3 se ferme et son numéro est repris ; Discord arrive en cours de partie
        s.relever(vec![p(1, "jeu.exe", 300), p(2, "chrome.exe", 1030), p(3, "chrome.exe", 16), p(4, "steam.exe", 6), p(5, "calme.exe", 3)].into_iter());
        s.relever(vec![p(1, "jeu.exe", 600), p(2, "chrome.exe", 1054), p(3, "discord.exe", 12), p(4, "steam.exe", 12)].into_iter());
        let l = s.bilan("Jeu.exe", 100.0, 10, |_| false);
        let f = |nom: &str, cpu, fixe| Fond { nom: nom.into(), cpu, fixe };
        assert_eq!(l, vec![f("chrome.exe", 6.0, false), f("discord.exe", 1.2, false), f("steam.exe", 1.2, true)]);
    }

    #[test]
    fn partie_trop_courte() {
        let mut s = Suivi::default();
        s.relever(std::iter::once(p(1, "a.exe", 0)));
        assert!(s.bilan("jeu.exe", 600.0, 8, |_| false).is_empty());
    }
}
