// Réglages, profils de jeux et historique, stockés en JSON dans %APPDATA%\FPS Cagoule.

use crate::ecrans::Couleurs;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Reglages {
    pub boost_auto: bool,
    /// Pendant les parties : plan Performances optimales, minuteur 0,5 ms, mémoire en veille vidée
    pub boost_max: bool,
    pub mesure_fps: bool,
    pub overlay: bool,
    /// Température et charge à côté du compteur FPS
    pub overlay_details: bool,
    /// Mini-courbe des FPS dans le compteur
    pub overlay_courbe: bool,
    /// Coin de l'écran où s'affiche le compteur : « hg », « hd », « bg » ou « bd »
    pub overlay_coin: String,
    /// Ping de la box et d'Internet pendant les parties, pour savoir d'où vient un lag
    pub veille_connexion: bool,
    /// Petite fenêtre avec l'essentiel quand on quitte un jeu
    pub bilan_partie: bool,
    /// Tableau de bord sur le deuxième écran pendant les parties
    pub moniteur_auto: bool,
    /// Le garder affiché sans jeu : le PC en 3D et l'heure
    pub moniteur_reste: bool,
    /// Serveur de la sauvegarde des réglages
    #[serde(rename = "tracker_serveur")]
    pub serveur: String,
    pub maj_auto: bool,
    /// Fichiers inutiles supprimés une fois par semaine, hors partie
    pub nettoyage_auto: bool,
    /// Appliquer les couleurs choisies dans « Écrans » pendant les parties
    pub couleurs_en_jeu: bool,
    /// Programmes fermés au lancement d'un jeu (noms d'exe)
    pub fermer_applis: Vec<String>,
    /// Assistant de premier lancement terminé ou passé
    pub assistant_fait: bool,
    /// Interface simple : seulement l'essentiel dans le menu
    pub mode_simple: bool,
    /// Baisser l'overclocking d'un cran tout seul si le pilote ou le jeu plante
    pub oc_protection: bool,
    /// Ton PC en 3D : boîtier, ventilateurs, refroidissement choisis à la main (vide : ce que l'app a détecté)
    pub pc3d: Option<serde_json::Value>,
    /// Pendant les parties : programmes de fond en priorité basse (comme Process Lasso)
    pub priorite_basse: bool,
    pub priorite_basse_applis: Vec<String>,
    /// Statut Discord pendant les parties (« Joue à … · boosté par FPS Cagoule »)
    pub discord: bool,
    /// Code de sauvegarde : réglages et jeux chiffrés avec ce code et gardés sur le serveur FPS Cagoule
    /// (le serveur ne voit que du texte chiffré ; le code sert à tout récupérer sur un autre PC)
    pub sauvegarde_code: Option<String>,
}

/// Programmes de fond courants : ils restent ouverts (vocal, musique) mais passent après le jeu
pub fn applis_fond_par_defaut() -> Vec<String> {
    [
        "Discord.exe", "chrome.exe", "msedge.exe", "firefox.exe", "opera.exe", "brave.exe", "Spotify.exe",
        "steamwebhelper.exe", "EpicGamesLauncher.exe", "EpicWebHelper.exe", "OneDrive.exe", "Overwolf.exe", "ms-teams.exe",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect()
}

impl Default for Reglages {
    fn default() -> Self {
        Self { boost_auto: true, boost_max: false, mesure_fps: true, overlay: false, overlay_details: true, overlay_courbe: true, overlay_coin: "hg".into(), veille_connexion: true, bilan_partie: true, moniteur_auto: false, moniteur_reste: false, serveur: "https://r6.lucas-chvnn.ch".into(), maj_auto: true, nettoyage_auto: false, couleurs_en_jeu: false, fermer_applis: vec![], assistant_fait: false, mode_simple: false, oc_protection: true, pc3d: None, priorite_basse: true, priorite_basse_applis: applis_fond_par_defaut(), discord: true, sauvegarde_code: None }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Profil {
    pub nom: String,
    pub exes: Vec<String>,
    /// Détection activée
    pub actif: bool,
    pub boost: bool,
    pub priorite_haute: bool,
    pub gpu_perf: bool,
    /// Résolution de l'écran principal pendant ce jeu (ex. 4:3 étiré), None = celle du bureau
    pub resolution: Option<ResolutionJeu>,
    /// Garder l'overclocking de la carte graphique pendant ce jeu
    pub oc: bool,
    /// Dernier compte Steam choisi pour lancer ce jeu (SteamID64)
    pub compte_steam: Option<String>,
    /// Jeu ajouté à la main : chemin complet de son exécutable
    pub chemin: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct ResolutionJeu {
    pub largeur: u32,
    pub hauteur: u32,
    pub etirer: bool,
}

impl Default for Profil {
    fn default() -> Self {
        Self { nom: String::new(), exes: vec![], actif: true, boost: true, priorite_haute: true, gpu_perf: true, resolution: None, oc: true, compte_steam: None, chemin: None }
    }
}

fn profil(nom: &str, exes: &[&str]) -> Profil {
    Profil { nom: nom.into(), exes: exes.iter().map(|e| e.to_string()).collect(), ..Default::default() }
}

pub fn profils_par_defaut() -> Vec<Profil> {
    vec![
        profil("Rainbow Six Siege", &["RainbowSix.exe", "RainbowSix_Vulkan.exe", "RainbowSix_DX12.exe"]),
        profil("Fortnite", &["FortniteClient-Win64-Shipping.exe"]),
        profil("Valorant", &["VALORANT-Win64-Shipping.exe"]),
        profil("Counter-Strike 2", &["cs2.exe"]),
        profil("Apex Legends", &["r5apex.exe", "r5apex_dx12.exe"]),
        profil("Call of Duty", &["cod.exe"]),
        profil("League of Legends", &["League of Legends.exe"]),
        profil("Rocket League", &["RocketLeague.exe"]),
        profil("Overwatch 2", &["Overwatch.exe"]),
        profil("Marvel Rivals", &["Marvel-Win64-Shipping.exe"]),
        profil("The Finals", &["Discovery.exe"]),
        profil("GTA V", &["GTA5.exe", "GTA5_Enhanced.exe"]),
        profil("Minecraft", &["Minecraft.Windows.exe"]),
    ]
}

#[derive(Serialize, Deserialize)]
#[serde(default)]
pub struct Donnees {
    pub reglages: Reglages,
    pub profils: Vec<Profil>,
    /// Valeurs d'origine des optimisations appliquées, pour pouvoir les annuler
    pub sauvegardes: HashMap<String, Value>,
    /// Plan Performances élevées créé par l'app quand Windows ne l'avait pas
    pub plan_perso: Option<String>,
    /// Copie de Performances optimales créée par l'app (boost max)
    pub plan_max: Option<String>,
    /// Plan actif avant le dernier boost : restauré au prochain lancement si l'app a été coupée en pleine partie
    pub plan_avant_jeu: Option<String>,
    /// Plan ou mode d'alimentation d'avant la partie (remplace plan_avant_jeu depuis la 0.8)
    pub retour_avant_jeu: Option<crate::systeme::Retour>,
    /// Optimisations appliquées ou annulées qui attendent un redémarrage (id → date Unix)
    pub redemarrage: HashMap<String, EnAttente>,
    /// Couleurs en jeu, par écran (\\.\DISPLAY1…)
    pub couleurs: HashMap<String, Couleurs>,
    /// Vibrance NVIDIA d'avant la partie, remise au prochain lancement si l'app a été coupée en pleine partie
    pub vibrance_avant: HashMap<String, i32>,
    /// Écran dont la résolution a été changée pour un jeu (remise au prochain lancement si l'app a été coupée)
    pub ecran_jeu: Option<String>,
    /// Priorités hautes au lancement créées par l'app (Image File Execution Options)
    pub priorites: Vec<PrioriteCree>,
    /// Copies d'origine des fichiers de réglages des jeux : id du jeu → [(fichier, copie)]
    pub configs_jeux: HashMap<String, Vec<(String, String)>>,
    /// Overclocking de la carte graphique enregistré (réappliqué au démarrage si demandé)
    pub oc: Option<ReglageOc>,
    /// Début d'une partie jouée avec l'overclocking : s'il reste là après un redémarrage, le PC s'est arrêté brutalement
    pub oc_partie: Option<u64>,
    /// L'OC a été coupé après un arrêt brutal (message à montrer une fois)
    pub oc_coupe_apres_plantage: bool,
    /// L'OC a été baissé tout seul après un plantage en jeu (message à montrer une fois)
    pub oc_baisse_auto: Option<String>,
    /// Carte graphique trop chaude pendant la dernière partie (montré une fois)
    pub alerte_temp: Option<AlerteTemp>,
    /// Dernier nettoyage automatique
    pub nettoyage_auto: Option<NettoyageAuto>,
    /// Serveurs DNS d'origine des cartes réseau changées par l'app
    pub dns_avant: Vec<DnsAvant>,
    /// Tableau de bord sur le téléphone : clé de son adresse, s'il est activé. Gardée hors des réglages, qui se partagent.
    pub telephone: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct DnsAvant {
    pub index: u32,
    pub nom: String,
    /// Vide = DNS donnés automatiquement par la box (DHCP)
    pub serveurs: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct ReglageOc {
    pub coeur_mhz: i32,
    pub memoire_mhz: i32,
    pub puissance_pct: Option<f64>,
    pub au_demarrage: bool,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct PrioriteCree {
    pub exe: String,
    /// La clé du jeu n'existait pas avant : on la supprime aussi au retrait
    pub cle_creee: bool,
}

impl Default for Donnees {
    fn default() -> Self {
        Self {
            reglages: Reglages::default(),
            profils: profils_par_defaut(),
            sauvegardes: HashMap::new(),
            plan_perso: None,
            plan_max: None,
            plan_avant_jeu: None,
            retour_avant_jeu: None,
            redemarrage: HashMap::new(),
            couleurs: HashMap::new(),
            vibrance_avant: HashMap::new(),
            ecran_jeu: None,
            priorites: Vec::new(),
            configs_jeux: HashMap::new(),
            oc: None,
            oc_partie: None,
            oc_coupe_apres_plantage: false,
            oc_baisse_auto: None,
            alerte_temp: None,
            nettoyage_auto: None,
            dns_avant: Vec::new(),
            telephone: None,
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct EnAttente {
    pub quand: u64,
    pub annulation: bool,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Session {
    pub jeu: String,
    /// Horodatage Unix (secondes)
    pub debut: u64,
    pub duree_s: u64,
    pub boost: bool,
    pub images: u64,
    pub moyenne: f64,
    pub low1: f64,
    pub low01: f64,
    /// Température maximale de la carte graphique pendant la partie (°C, NVIDIA)
    #[serde(default)]
    pub temp_gpu: Option<i32>,
    /// Ce qui a limité les FPS
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limite: Option<crate::limites::Limite>,
    /// Programmes de fond qui ont pris du processeur pendant la partie
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fond: Vec<crate::gourmands::Fond>,
    /// À-coups ressentis pendant la partie
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub saccades: Option<Saccades>,
    /// Connexion pendant la partie
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub connexion: Option<crate::connexion::Connexion>,
    /// Version du pilote graphique
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pilote: Option<String>,
    /// Version de Windows (« 26200.7462 »)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub windows: Option<String>,
    /// Date du programme du jeu (secondes Unix) : elle change à chaque mise à jour qui le touche
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub maj_jeu: Option<u64>,
    /// FPS moyen par tranche de `pas_s` secondes, pour la courbe de la partie
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub courbe: Vec<u16>,
    #[serde(default)]
    pub pas_s: f32,
    /// Délai entre l'image calculée et l'écran, relevé pendant 30 secondes de la partie
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub latence: Option<crate::latence::Latence>,
    /// Température de la carte graphique du début à la fin de la partie
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub temps: Vec<u8>,
    /// Le jeu s'est fermé tout seul
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plantage: Option<Plantage>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Plantage {
    /// Il ne répondait plus, au lieu de se fermer d'un coup
    pub fige: bool,
    /// Fichier où l'erreur s'est produite
    #[serde(default)]
    pub module: String,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct NettoyageAuto {
    pub date: u64,
    pub octets: u64,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct AlerteTemp {
    pub jeu: String,
    pub temp: i32,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Saccades {
    pub nombre: u32,
    /// Les plus longues : (seconde de la partie, durée en ms)
    pub pires: Vec<(u32, u16)>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rythme: Option<f32>,
}

/// Réglages changés à un moment donné : l'effet se lit dans les parties d'avant et d'après
#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
pub struct Changement {
    /// Horodatage Unix (secondes)
    pub date: u64,
    /// « optimisations », « annulations » ou « overclocking »
    pub genre: String,
    #[serde(default)]
    pub ids: Vec<String>,
}

const MAX_SESSIONS: usize = 500;
const MAX_CHANGEMENTS: usize = 200;

pub struct Stockage {
    dossier: PathBuf,
    pub donnees: Mutex<Donnees>,
}

fn lire_json<T: for<'de> Deserialize<'de> + Default>(chemin: &Path) -> T {
    let Ok(texte) = fs::read_to_string(chemin) else {
        // Fichier absent (ou disparu) : la copie de secours du dernier enregistrement, s'il y en a une
        return fs::read_to_string(chemin.with_extension("json.bak")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    };
    match serde_json::from_str(&texte) {
        Ok(v) => v,
        Err(_) => {
            // Illisible : mis de côté (jamais écrasé par des valeurs vides), puis la copie de secours
            let _ = fs::copy(chemin, chemin.with_extension("illisible.json"));
            fs::read_to_string(chemin.with_extension("json.bak")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
        }
    }
}

fn ecrire_json<T: Serialize>(chemin: &Path, valeur: &T) {
    let tmp = chemin.with_extension("tmp");
    if let Ok(texte) = serde_json::to_string_pretty(valeur) {
        if fs::write(&tmp, texte).is_ok() {
            // Copie de secours de la version précédente, si elle se relit bien
            if fs::read_to_string(chemin).ok().is_some_and(|t| serde_json::from_str::<serde_json::Value>(&t).is_ok()) {
                let _ = fs::copy(chemin, chemin.with_extension("json.bak"));
            }
            let _ = fs::rename(&tmp, chemin);
        }
    }
}

/// Les clips et Rainbow Six sont partis dans R6 Cagoule (0.38) : leurs réglages disparaîtraient de config.json au
/// premier enregistrement. Le fichier d'avant est gardé tel quel, R6 Cagoule le reprend à son premier lancement.
fn garder_avant_separation(dossier: &Path) {
    let (actuel, copie) = (dossier.join("config.json"), dossier.join("avant-separation.json"));
    if !copie.exists() && fs::read_to_string(&actuel).is_ok_and(|t| t.contains("\"clips_touche\"")) {
        let _ = fs::copy(&actuel, &copie);
    }
}

/// Les clips, le suivi ou les tableaux Rainbow Six étaient-ils allumés avant la séparation ?
fn servait_r6(dossier: &Path) -> bool {
    // Simple lecture : ce fichier attend R6 Cagoule, on n'y touche pas
    let avant: Value = fs::read_to_string(dossier.join("avant-separation.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    ["clips", "tracker_r6", "tableau_r6", "degats_fin_manche"].iter().any(|r| avant["reglages"][r] == Value::Bool(true))
        || dossier.join("rencontres.json").exists()
        || fs::read_dir(dossier.join("clips-infos")).is_ok_and(|mut d| d.next().is_some())
}

impl Stockage {
    pub fn servait_r6(&self) -> bool {
        servait_r6(&self.dossier)
    }

    /// Vrai une seule fois : pour montrer la fenêtre même quand l'app démarre cachée avec Windows
    pub fn annoncer_separation(&self) -> bool {
        let vu = self.dossier.join("separation-annoncee");
        !vu.exists() && self.servait_r6() && fs::write(vu, "").is_ok()
    }

    pub fn ouvrir(dossier: PathBuf) -> Self {
        let _ = fs::create_dir_all(&dossier);
        garder_avant_separation(&dossier);
        let donnees = lire_json(&dossier.join("config.json"));
        Self { dossier, donnees: Mutex::new(donnees) }
    }

    pub fn dossier(&self) -> &Path {
        &self.dossier
    }

    pub fn sauver(&self) {
        let d = self.donnees.lock().unwrap();
        ecrire_json(&self.dossier.join("config.json"), &*d);
    }

    pub fn sessions(&self) -> Vec<Session> {
        lire_json(&self.dossier.join("sessions.json"))
    }

    pub fn changements(&self) -> Vec<Changement> {
        lire_json(&self.dossier.join("changements.json"))
    }

    pub fn noter_changement(&self, genre: &str, ids: Vec<String>) {
        if ids.is_empty() {
            return;
        }
        let date = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let mut l = self.changements();
        ajouter_changement(&mut l, date, genre, ids);
        ecrire_json(&self.dossier.join("changements.json"), &l);
    }

    pub fn ajouter_session(&self, s: Session) {
        let mut liste = self.sessions();
        liste.push(s);
        if liste.len() > MAX_SESSIONS {
            liste.drain(..liste.len() - MAX_SESSIONS);
        }
        ecrire_json(&self.dossier.join("sessions.json"), &liste);
    }
}

/// Plusieurs clics à la suite comptent pour un seul changement (même genre, moins de 10 minutes d'écart)
fn ajouter_changement(l: &mut Vec<Changement>, date: u64, genre: &str, ids: Vec<String>) {
    match l.last_mut().filter(|c| c.genre == genre && date.saturating_sub(c.date) < 600) {
        Some(c) => {
            c.date = date;
            c.ids.extend(ids);
            c.ids.sort();
            c.ids.dedup();
        }
        None => l.push(Changement { date, genre: genre.into(), ids }),
    }
    if l.len() > MAX_CHANGEMENTS {
        l.drain(..l.len() - MAX_CHANGEMENTS);
    }
}

#[cfg(test)]
mod tests_changements {
    use super::*;

    #[test]
    fn clics_groupes() {
        let (mut l, i) = (vec![], |s: &str| vec![s.to_string()]);
        ajouter_changement(&mut l, 1000, "optimisations", i("b"));
        ajouter_changement(&mut l, 1100, "optimisations", i("a"));
        ajouter_changement(&mut l, 1200, "annulations", i("a"));
        ajouter_changement(&mut l, 9000, "annulations", i("b"));
        assert_eq!(l.iter().map(|c| (c.date, c.ids.len())).collect::<Vec<_>>(), [(1100, 2), (1200, 1), (9000, 1)]);
    }
}

#[cfg(test)]
mod tests_separation {
    use super::*;

    #[test]
    fn reglages_d_avant_gardes_pour_r6_cagoule() {
        let d = std::env::temp_dir().join("fps-cagoule-test-separation");
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        let avant = r#"{"reglages":{"clips":true,"clips_touche":{"vk":120,"modificateurs":0,"nom":"F9"},"tracker_serveur":"https://exemple.ch","boost_max":true},"partages":{"a":"b"}}"#;
        fs::write(d.join("config.json"), avant).unwrap();
        let s = Stockage::ouvrir(d.clone());
        {
            let r = &s.donnees.lock().unwrap().reglages;
            assert!(r.boost_max && r.serveur == "https://exemple.ch");
        }
        s.sauver();
        assert_eq!(fs::read_to_string(d.join("avant-separation.json")).unwrap(), avant);
        assert!(s.servait_r6());
        assert!(s.annoncer_separation() && !s.annoncer_separation(), "une seule fois");
        // Deuxième lancement : la copie ne bouge plus
        Stockage::ouvrir(d.clone()).sauver();
        assert_eq!(fs::read_to_string(d.join("avant-separation.json")).unwrap(), avant);
        assert!(!fs::read_to_string(d.join("config.json")).unwrap().contains("clips_touche"));
        // Ceux qui n'ont jamais allumé les clips ni Rainbow Six ne voient rien
        fs::write(d.join("avant-separation.json"), r#"{"reglages":{"clips":false,"tracker_r6":false}}"#).unwrap();
        assert!(!s.servait_r6());
        let _ = fs::remove_dir_all(&d);
    }
}
