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
    /// Fenêtre des dégâts à la fin de chaque manche de Rainbow Six Siege
    pub degats_fin_manche: bool,
    /// Tableau de la partie de Rainbow Six avec Ctrl+X (seulement pendant le jeu)
    pub tableau_r6: bool,
    /// Pseudo du compte Ubisoft connecté pour les rangs (les identifiants restent dans Windows)
    pub ubisoft_pseudo: Option<String>,
    /// Tracker R6 : stats Ubisoft des joueurs (tableau, fiche, page Rainbow Six)
    pub tracker_r6: bool,
    /// Serveur des stats Ubisoft (r6-api), utilisé sans compte Ubisoft perso
    pub tracker_serveur: String,
    pub maj_auto: bool,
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
    /// Clips : enregistrement des parties et touche de sauvegarde
    pub clips: bool,
    /// Durée sauvegardée par la touche (secondes : 30, 60 ou 180)
    pub clips_duree_s: u32,
    pub clips_touche: Touche,
    /// Clips automatiques dans Rainbow Six Siege (2K, 3K, 4K, ACE), lus dans les replays du jeu
    pub clips_auto: bool,
    /// Nombres de kills qui déclenchent un clip automatique (2, 3, 4 ; 5 = ACE)
    pub clips_auto_kills: Vec<u8>,
    /// Dossier des clips choisi (dossier réseau possible), sinon Vidéos\FPS Cagoule
    pub clips_dossier: Option<String>,
    /// Qualité des clips : « standard », « haute » ou « ultra »
    pub clips_qualite: String,
    /// Images par seconde des clips : 60 ou 120
    pub clips_ips: u32,
    /// Partage des clips : dossier publié sur le web (ex. \\serveur\fichiers\Partages) et son adresse publique
    pub partage_dossier: Option<String>,
    pub partage_url: Option<String>,
    /// Webhook d'un salon Discord : chaque nouveau clip partagé y est posté
    pub partage_discord: Option<String>,
    /// Clips auto partagés et postés sur Discord tout seuls (nombres de kills : 2, 3, 4 ; 5 = ACE)
    pub discord_auto_kills: Vec<u8>,
    /// Sons enregistrés, chacun sur sa piste : « pc » (jeu, Discord, musique…), « micro » (« discord » à part : suspendu)
    pub clips_sons: Vec<String>,
    /// Code de sauvegarde : réglages et jeux chiffrés avec ce code et gardés sur le serveur FPS Cagoule
    /// (le serveur ne voit que du texte chiffré ; le code sert à tout récupérer sur un autre PC)
    pub sauvegarde_code: Option<String>,
}

/// Raccourci clavier (modificateurs MOD_ALT 1, MOD_CONTROL 2, MOD_SHIFT 4 ; code de touche virtuelle Windows)
#[derive(Clone, Serialize, Deserialize, PartialEq)]
pub struct Touche {
    pub modificateurs: u32,
    pub vk: u32,
    pub nom: String,
}

impl Default for Touche {
    fn default() -> Self {
        Self { modificateurs: 0, vk: 0x77, nom: "F8".into() }
    }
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
        Self { boost_auto: true, boost_max: false, mesure_fps: true, overlay: false, overlay_details: true, degats_fin_manche: false, tableau_r6: false, ubisoft_pseudo: None, tracker_r6: false, tracker_serveur: "https://r6.lucas-chvnn.ch".into(), maj_auto: true, couleurs_en_jeu: false, fermer_applis: vec![], assistant_fait: false, mode_simple: false, oc_protection: true, pc3d: None, priorite_basse: true, priorite_basse_applis: applis_fond_par_defaut(), discord: true, clips: false, clips_duree_s: 30, clips_touche: Touche::default(), clips_auto: true, clips_auto_kills: vec![2, 3, 4, 5], clips_dossier: None, clips_qualite: "haute".into(), clips_ips: 60, partage_dossier: None, partage_url: None, partage_discord: None, discord_auto_kills: vec![], clips_sons: vec!["pc".into()], sauvegarde_code: None }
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
    /// Serveurs DNS d'origine des cartes réseau changées par l'app
    pub dns_avant: Vec<DnsAvant>,
    /// Clips partagés : chemin du clip (minuscules) → identifiant du lien
    pub partages: HashMap<String, String>,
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
            dns_avant: Vec::new(),
            partages: HashMap::new(),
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
    /// FPS moyen par tranche de `pas_s` secondes, pour la courbe de la partie
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub courbe: Vec<u16>,
    #[serde(default)]
    pub pas_s: f32,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct AlerteTemp {
    pub jeu: String,
    pub temp: i32,
}

const MAX_SESSIONS: usize = 500;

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

impl Stockage {
    pub fn ouvrir(dossier: PathBuf) -> Self {
        let _ = fs::create_dir_all(&dossier);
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

    pub fn ajouter_session(&self, s: Session) {
        let mut liste = self.sessions();
        liste.push(s);
        if liste.len() > MAX_SESSIONS {
            liste.drain(..liste.len() - MAX_SESSIONS);
        }
        ecrire_json(&self.dossier.join("sessions.json"), &liste);
    }
}
