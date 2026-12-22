// Nettoyage automatique, une fois par semaine, si l'utilisateur l'a activé : jamais pendant une partie,
// et seulement des fichiers que personne ne cherchera (ni corbeille, ni navigateurs, ni caches de shaders).

use crate::jeux::Etat;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

pub const CATEGORIES: [&str; 6] = ["temp", "rapports", "maj-windows", "optimisation-distribution", "journaux", "crash-jeux"];
const SEMAINE: u64 = 7 * 24 * 3600;

/// Une horloge reculée (date dans le futur) ne bloque pas le nettoyage pour toujours
fn a_faire(actif: bool, en_partie: bool, dernier: Option<u64>, maintenant: u64) -> bool {
    actif && !en_partie && dernier.is_none_or(|d| d > maintenant || maintenant - d >= SEMAINE)
}

pub fn lancer(app: AppHandle) {
    let _ = std::thread::Builder::new().name("entretien".into()).spawn(move || loop {
        // Dix minutes : le démarrage de Windows est passé, et ça ne coûte rien d'attendre
        std::thread::sleep(Duration::from_secs(600));
        passer(&app);
    });
}

fn passer(app: &AppHandle) {
    let etat = app.state::<Arc<Etat>>();
    let maintenant = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let en_partie = etat.session.lock().unwrap().is_some();
    let (actif, dernier) = {
        let d = etat.stock.donnees.lock().unwrap();
        (d.reglages.nettoyage_auto, d.nettoyage_auto.as_ref().map(|n| n.date))
    };
    if !a_faire(actif, en_partie, dernier, maintenant) {
        return;
    }
    let octets = crate::nettoyage::nettoyer(&CATEGORIES.map(String::from)).iter().map(|b| b.octets).sum();
    let bilan = crate::config::NettoyageAuto { date: maintenant, octets };
    etat.stock.donnees.lock().unwrap().nettoyage_auto = Some(bilan.clone());
    etat.stock.sauver();
    let _ = app.emit("nettoyage_auto", bilan);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn une_fois_par_semaine() {
        let t = 100 * SEMAINE;
        assert!(a_faire(true, false, None, t));
        assert!(!a_faire(false, false, None, t));
        assert!(!a_faire(true, true, None, t));
        assert!(!a_faire(true, false, Some(t - SEMAINE + 60), t));
        assert!(a_faire(true, false, Some(t - SEMAINE), t));
        assert!(a_faire(true, false, Some(t + 999), t));
    }

    #[test]
    fn categories_sans_risque() {
        for id in CATEGORIES {
            assert!(crate::nettoyage::existe(id), "{id}");
        }
        for id in ["corbeille", "navigateurs", "shaders-directx", "shaders-pilotes"] {
            assert!(!CATEGORIES.contains(&id));
        }
    }
}
