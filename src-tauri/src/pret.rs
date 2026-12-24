// « Prêt à jouer ? » : un relevé de quelques secondes juste avant de lancer un jeu.
// Tout est mesuré en même temps ; le jugement se fait dans ui/pret.js.

use crate::{charge, debits, ecrans, gourmands, reseau, systeme};
use serde::Serialize;
use std::time::{Duration, Instant};

const PASSES: u32 = 12;
const PAS: Duration = Duration::from_millis(200);

#[derive(Serialize)]
pub struct Releve {
    /// Un ping toutes les 200 ms ; `null` : sans réponse
    pub pings: Vec<Option<u32>>,
    /// Mb/s qui passent déjà par la carte réseau
    pub recu: Option<f64>,
    pub envoye: Option<f64>,
    /// Programmes qui prennent la connexion en ce moment
    pub reseau: Vec<debits::Debit>,
    /// Programmes de fond les plus gourmands en ce moment
    pub fond: Vec<gourmands::Fond>,
    pub memoire_libre: u64,
    pub memoire_totale: u64,
    pub temp_gpu: Option<i32>,
    /// Seulement si HWiNFO ou Core Temp est ouvert
    pub temp_cpu: Option<f64>,
    pub charge_gpu: Option<u32>,
    /// Écran principal : fréquence actuelle et la plus haute à cette résolution
    pub hz: Option<u32>,
    pub hz_max: Option<u32>,
    pub sur_batterie: bool,
    pub economiseur: bool,
    /// Windows attend un redémarrage pour finir ses mises à jour
    pub redemarrage: bool,
    /// Batterie des accessoires Bluetooth, du plus vide au plus plein
    pub accessoires: Vec<crate::accessoires::Accessoire>,
    /// Programmes ouverts qui se greffent à l'image des jeux
    pub calques: Vec<&'static str>,
    /// Jeux que Steam veut mettre à jour avant de les lancer
    pub jeux_maj: Vec<crate::bibliotheques::Attente>,
}

/// Leur affichage passe par l'intérieur du jeu. Discord et Steam n'y sont pas : le premier a changé de méthode, le second est rarement coupable.
const CALQUES: [&str; 5] = ["Overwolf.exe", "RTSS.exe", "NVIDIA Overlay.exe", "Medal.exe", "AMDRSServ.exe"];

fn calques<'a>(ouverts: impl Iterator<Item = &'a str> + Clone) -> Vec<&'static str> {
    CALQUES.into_iter().filter(|c| ouverts.clone().any(|n| n.eq_ignore_ascii_case(c))).collect()
}

fn redemarrage_attendu() -> bool {
    let base = winreg::RegKey::predef(winreg::enums::HKEY_LOCAL_MACHINE);
    [r"SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired", r"SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending"]
        .iter()
        .any(|c| base.open_subkey_with_flags(c, winreg::enums::KEY_READ).is_ok())
}

fn temps_des_programmes(suivi: &mut gourmands::Suivi) {
    let procs = systeme::processus();
    let miens = gourmands::a_nous(std::process::id(), &procs.iter().map(|p| (p.pid, p.parent, p.nom.as_str())).collect::<Vec<_>>());
    suivi.relever(procs.into_iter().filter(|p| !miens.contains(&p.pid)).filter_map(|p| systeme::temps_cpu(p.pid).map(|t| (p.pid, p.nom, t))));
}

/// `profils` : les jeux de l'app, pour donner aux jeux Steam le même nom qu'elle
pub fn relever(profils: &[crate::config::Profil]) -> Releve {
    let ecran = std::thread::spawn(|| ecrans::liste().into_iter().find(|e| e.principal));
    let mut suivi = gourmands::Suivi::default();
    let sonde = reseau::Sonde::ouvrir();
    let interface = sonde.as_ref().and_then(|s| s.interface);
    temps_des_programmes(&mut suivi);
    let mut qui = debits::Suivi::commencer();
    let (debut, avant) = (Instant::now(), interface.and_then(charge::compteurs));
    let mut pings = Vec::new();
    let mut bloques = false;
    for i in 1..=PASSES {
        if let Some(s) = &sonde {
            pings.push(if bloques { reseau::aller_retour() } else { s.ping() });
        }
        if pings.len() == 2 && pings.iter().all(Option::is_none) {
            // Vraiment coupé : inutile d'attendre dix réponses qui ne viendront pas
            if bloques {
                break;
            }
            // Des réseaux bloquent les pings : une vraie connexion tranche
            bloques = true;
            pings.clear();
        }
        qui.passe();
        std::thread::sleep((PAS * i).saturating_sub(debut.elapsed()));
    }
    let reseau = qui.relever();
    let apres = interface.and_then(charge::compteurs);
    let secondes = debut.elapsed().as_secs_f64();
    temps_des_programmes(&mut suivi);
    let debit = |f: fn((u32, u32)) -> u32| avant.zip(apres).map(|(a, b)| f(b).wrapping_sub(f(a)) as f64 * 8.0 / 1e6 / secondes);
    let moi = std::env::current_exe().ok().and_then(|c| c.file_name().map(|n| n.to_string_lossy().into_owned())).unwrap_or_default();
    let (a, e) = (systeme::alimentation(), ecran.join().ok().flatten());
    Releve {
        pings,
        recu: debit(|x| x.0),
        envoye: debit(|x| x.1),
        reseau,
        fond: suivi.classer(&moi, secondes, std::thread::available_parallelism().map_or(1, |n| n.get()), systeme::est_protege),
        memoire_libre: systeme::memoire_libre(),
        memoire_totale: systeme::memoire_totale(),
        temp_gpu: crate::temperature_gpu(),
        temp_cpu: crate::mesures::temp_cpu(),
        charge_gpu: crate::nvidia::utilisation(),
        hz: e.as_ref().map(|e| e.hz),
        hz_max: e.as_ref().and_then(|e| e.frequences.iter().copied().max()),
        sur_batterie: a.sur_batterie,
        economiseur: a.economiseur,
        redemarrage: redemarrage_attendu(),
        accessoires: crate::accessoires::lire(),
        calques: calques(systeme::processus().iter().map(|p| p.nom.as_str())),
        jeux_maj: crate::bibliotheques::mises_a_jour().into_iter().map(|mut a| {
            a.nom = crate::images::nom_du_profil(profils, &a.nom, &a.dossier).unwrap_or(a.nom);
            a
        }).collect(),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn calques_ouverts() {
        let l = ["rtss.exe", "chrome.exe", "Overwolf.exe", "RTSS.exe"];
        assert_eq!(super::calques(l.into_iter()), ["Overwolf.exe", "RTSS.exe"]);
        assert!(super::calques(["Discord.exe"].into_iter()).is_empty());
    }

    #[test]
    fn releve_complet() {
        let d = std::time::Instant::now();
        let r = super::relever(&[]);
        println!("prêt à jouer ({} ms) : {}", d.elapsed().as_millis(), serde_json::to_string(&r).unwrap());
        assert!(d.elapsed().as_secs() < 15);
        assert!(r.memoire_totale > r.memoire_libre && r.recu.is_some());
    }
}
