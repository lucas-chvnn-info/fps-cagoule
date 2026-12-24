// FPS Cagoule : analyse, optimisation et boost par jeu pour Windows 11.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod acces_direct;
mod analyse;
mod accessoires;
mod amd;
mod benchmark;
mod bibliotheques;
mod bios;
mod boutique;
mod capteurs;
mod charge;
mod config;
mod coeurs;
mod connexion;
mod coupures;
mod copies;
mod cout_demarrage;
mod demarrage;
mod discord;
mod dns;
mod edition;
mod extinction;
mod diagnostic;
mod endurance;
mod entretien;
mod debits;
mod ecrans;
mod espace;
mod fenetres;
mod fps;
mod gourmands;
mod gpu;
mod images;
mod lancement;
mod jeux;
mod journal;
mod latence;
mod jeux_config;
mod nettoyage;
mod nvidia;
mod pilotes;
mod place;
mod raccourci;
mod reparer;
mod telephone;
mod maj;
mod plantages;
mod pret;
mod programmes;
mod ps;
mod rampe;
mod limites;
mod materiel;
mod mesures;
mod options_dx;
mod mft;
mod reseau;
mod hwinfo;
mod retrait;
mod secours;
mod serveur;
mod smbios;
mod stats;
mod steam_comptes;
mod repos;
mod systeme;
mod trajet;
mod technos;
mod tweaks;
mod usb;
mod wifi;
mod veilleur;

use config::{Profil, Reglages, Session, Stockage};
use jeux::{Etat, InfoJeu};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, RunEvent};

type Res<T> = Result<T, String>;

fn etat(app: &AppHandle) -> Arc<Etat> {
    app.state::<Arc<Etat>>().inner().clone()
}

#[tauri::command(async)]
fn analyser() -> serde_json::Value {
    let mut a = analyse::lire();
    a["tempGpu"] = serde_json::json!(temperature_gpu());
    if let Some((nombre, pompe)) = mesures::ventilos() {
        a["ventilos"] = serde_json::json!({ "nombre": nombre, "pompe": pompe });
    }
    let directs: Vec<_> = a["volumes"].as_array().into_iter().flatten().filter_map(|v| acces_direct::lire(v["lettre"].as_str()?)).collect();
    a["direct"] = serde_json::json!(directs);
    a
}

#[tauri::command(async)]
fn analyser_disques() -> Res<serde_json::Value> {
    analyse::disques()
}

#[derive(Serialize)]
struct EtatApp {
    version: String,
    jeu: Option<InfoJeu>,
    plan_perso: Option<String>,
    plan_max: Option<String>,
    presentmon: bool,
    alimentation: systeme::Alimentation,
    /// Message de baisse automatique de l'OC après un plantage (montré une fois)
    oc_baisse_auto: Option<String>,
    /// Carte graphique ou processeur trop chaud pendant la dernière partie (montré une fois)
    alerte_temp: Option<config::AlerteTemp>,
    /// Statut Discord possible (application Discord configurée)
    discord: bool,
}

#[tauri::command(async)]
fn etat_app(app: AppHandle) -> EtatApp {
    let e = etat(&app);
    let (plan_perso, plan_max, oc_baisse_auto, alerte_temp) = {
        let mut d = e.stock.donnees.lock().unwrap();
        (d.plan_perso.clone(), d.plan_max.clone(), d.oc_baisse_auto.take(), d.alerte_temp.take())
    };
    if oc_baisse_auto.is_some() || alerte_temp.is_some() {
        e.stock.sauver();
    }
    EtatApp {
        version: app.package_info().version.to_string(),
        jeu: e.info_jeu(),
        plan_perso,
        plan_max,
        presentmon: e.presentmon.exists(),
        alimentation: systeme::alimentation(),
        oc_baisse_auto,
        alerte_temp,
        discord: discord::disponible(),
    }
}

#[tauri::command(async)]
fn bios_infos() -> Res<serde_json::Value> {
    Ok(bios::infos())
}

#[tauri::command]
fn redemarrer_bios(app: AppHandle) -> Res<()> {
    jeux::terminer(&app, &etat(&app));
    bios::redemarrer_dans_le_bios()
}

#[tauri::command(async)]
fn temperature_gpu() -> Option<i32> {
    nvidia::temperature().or_else(|| amd::avec(|s| Ok(s.temperature())).ok().flatten())
}

#[tauri::command(async)]
fn jeux_installes() -> Vec<bibliotheques::JeuTrouve> {
    bibliotheques::chercher()
}

/// Exécutables d'un jeu de la liste, le chemin complet d'abord s'il est connu
fn exes_du_jeu(app: &AppHandle, jeu: &str) -> Vec<String> {
    let etat = etat(app);
    let donnees = etat.stock.donnees.lock().unwrap();
    donnees.profils.iter().find(|p| p.nom == jeu).map(|p| p.chemin.iter().chain(&p.exes).cloned().collect()).unwrap_or_default()
}

/// Limite de FPS du pilote NVIDIA pour ce jeu ; erreur s'il ne peut pas en poser une (autre carte, jeu inconnu)
#[tauri::command(async)]
fn limite_fps(app: AppHandle, jeu: String) -> Result<Option<u32>, String> {
    nvidia::limite_fps(&exes_du_jeu(&app, &jeu))
}

#[tauri::command(async)]
fn limiter_fps(app: AppHandle, jeu: String, fps: Option<u32>) -> Result<Option<u32>, String> {
    let exes = exes_du_jeu(&app, &jeu);
    nvidia::limiter_fps(&exes, fps)?;
    // Relue : c'est ce que le pilote a vraiment gardé
    nvidia::limite_fps(&exes)
}

/// Jeux de la liste avec leur image (lecture du disque seulement)
#[tauri::command(async)]
fn jeux_cartes(app: AppHandle) -> Vec<images::Carte> {
    let stock = &etat(&app).stock;
    let profils = stock.donnees.lock().unwrap().profils.clone();
    images::cartes(stock, &profils)
}

/// Cherche les images qui manquent (cache de Steam et d'Epic, puis Steam en ligne)
#[tauri::command(async)]
fn jeux_images_chercher(app: AppHandle, forcer: Option<String>) -> Vec<images::Carte> {
    let stock = &etat(&app).stock;
    let profils = stock.donnees.lock().unwrap().profils.clone();
    images::chercher(stock, &profils, forcer.as_deref());
    images::cartes(stock, &profils)
}

/// Ajouter un jeu à la main : fenêtre de choix de son exécutable
#[tauri::command(async)]
fn jeu_choisir_exe(app: AppHandle) -> Res<Option<lancement::JeuChoisi>> {
    let fenetre = app.get_webview_window("main").and_then(|f| f.hwnd().ok()).map_or(0, |h| h.0 as isize);
    lancement::choisir_exe(fenetre)
}

/// DLSS, FSR, XeSS, Reflex… trouvés dans les fichiers d'un jeu
#[tauri::command(async)]
fn jeu_technos(app: AppHandle, nom: String) -> Option<Vec<technos::Techno>> {
    let profil = etat(&app).stock.donnees.lock().unwrap().profils.iter().find(|p| p.nom == nom)?.clone();
    let dossier = match &profil.chemin {
        Some(c) => technos::racine(std::path::Path::new(c))?,
        None => images::meilleur(&profil, &bibliotheques::sources(false)).filter(|j| !j.dossier.is_empty())?.dossier.clone().into(),
    };
    Some(technos::chercher(&dossier, technos::version_fichier))
}

/// Analyse Windows Defender d'un jeu ajouté à la main
#[tauri::command(async)]
fn jeu_analyser_exe(chemin: String) -> Res<&'static str> {
    lancement::analyser_exe(&chemin)
}

/// Bouton « Jouer » ; le compte Steam choisi est retenu pour la prochaine fois
#[tauri::command(async)]
fn jeu_lancer(app: AppHandle, nom: String, compte: Option<String>) -> Res<String> {
    let stock = &etat(&app).stock;
    let profil = {
        let mut d = stock.donnees.lock().unwrap();
        let p = d.profils.iter_mut().find(|p| p.nom == nom).ok_or("Jeu introuvable")?;
        if compte.is_some() {
            p.compte_steam = compte.clone();
        }
        p.clone()
    };
    if compte.is_some() {
        stock.sauver();
    }
    lancement::lancer(&profil, compte.as_deref())
}

/// Boutons du bilan de fin de partie. `quoi` : « detail » ouvre les statistiques, « jamais » ne l'affiche plus
#[tauri::command(async)]
fn bilan_fermer(app: AppHandle, quoi: Option<String>) {
    match quoi.as_deref() {
        Some("detail") => fenetres::ouvrir_sur(&app, Some("fps")),
        Some("jamais") => {
            let stock = &etat(&app).stock;
            stock.donnees.lock().unwrap().reglages.bilan_partie = false;
            stock.sauver();
            let _ = app.emit_to("main", "bilan_coupe", ());
        }
        _ => {}
    }
    fenetres::fermer_en_douceur(&app, "bilan");
}

#[tauri::command(async)]
fn comptes_steam() -> Vec<steam_comptes::CompteSteam> {
    steam_comptes::comptes()
}

#[tauri::command(async)]
fn image_ouvrir(app: AppHandle) -> Res<Option<String>> {
    let fenetre = app.get_webview_window("main").and_then(|f| f.hwnd().ok()).map_or(0, |h| h.0 as isize);
    images::choisir_fichier(fenetre)
}

#[tauri::command(async)]
fn jeu_image_choisir(app: AppHandle, nom: String, image: String) -> Res<()> {
    images::choisir(&etat(&app).stock, &nom, &image)
}

#[tauri::command(async)]
fn jeu_image_effacer(app: AppHandle, nom: String) {
    images::effacer_perso(&etat(&app).stock, &nom)
}

#[tauri::command(async)]
fn carte_graphique() -> Option<gpu::Carte> {
    gpu::principale()
}

#[derive(Serialize)]
struct EtatAmd {
    nom: String,
    /// Indices des préréglages proposés (0 Économie, 1 Silencieux, 2 Équilibré, 3 Turbo, 4 Rage)
    prereglages: Vec<usize>,
    actuel: Option<usize>,
    temperature: Option<i32>,
    logiciel: bool,
}

#[tauri::command(async)]
fn amd_etat() -> Res<EtatAmd> {
    amd::avec(|s| {
        let (prereglages, actuel) = s.prereglages().unwrap_or_default();
        Ok(EtatAmd { nom: s.nom(), prereglages, actuel, temperature: s.temperature(), logiciel: gpu::logiciel("amd").is_some() })
    })
}

#[tauri::command(async)]
fn amd_prereglage(index: usize) -> Res<()> {
    amd::avec(|s| s.choisir_prereglage(index))
}

#[tauri::command(async)]
fn amd_usine() -> Res<()> {
    amd::avec(|s| s.reglages_usine())
}

/// Ouvre Adrenalin ou le logiciel Intel, s'il est installé
#[tauri::command(async)]
fn ouvrir_logiciel_gpu(fabricant: String) -> Res<()> {
    let chemin = gpu::logiciel(&fabricant).ok_or("Logiciel de la carte graphique introuvable")?;
    std::process::Command::new(chemin).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn dns_etat(app: AppHandle) -> Res<dns::EtatDns> {
    dns::etat(&etat(&app).stock)
}

#[tauri::command(async)]
fn dns_appliquer(app: AppHandle, id: String) -> Res<()> {
    dns::appliquer(&etat(&app).stock, &id)
}

#[tauri::command(async)]
fn dns_restaurer(app: AppHandle) -> Res<()> {
    dns::restaurer(&etat(&app).stock)
}

#[tauri::command(async)]
fn tweaks_liste(app: AppHandle) -> Vec<tweaks::TweakEtat> {
    tweaks::liste(&etat(&app).stock)
}

/// Réglages trouvés sur Internet qui abîment Windows : ceux présents, et ceux déjà réparés
#[tauri::command(async)]
fn astuces_lire(app: AppHandle) -> Vec<tweaks::TweakEtat> {
    tweaks::astuces(&etat(&app).stock)
}

#[tauri::command(async)]
fn astuces_reparer(app: AppHandle, ids: Vec<String>) -> Vec<tweaks::Resultat> {
    let e = etat(&app);
    let r = tweaks::appliquer(&e.stock, &ids);
    e.stock.noter_changement("reparations", tweaks::reussis(&r));
    r
}

#[tauri::command(async)]
fn astuces_annuler(app: AppHandle, ids: Vec<String>) -> Vec<tweaks::Resultat> {
    tweaks::annuler(&etat(&app).stock, &ids)
}

#[tauri::command(async)]
fn tweaks_appliquer(app: AppHandle, ids: Vec<String>, restauration: bool) -> (Option<String>, Vec<tweaks::Resultat>) {
    let point = restauration.then(|| match tweaks::point_restauration() {
        Ok(r) if r == "recent" => "Point de restauration déjà créé il y a moins de 24 h : il reste valable".to_string(),
        Ok(_) => "Point de restauration Windows créé".to_string(),
        Err(e) => e,
    });
    let e = etat(&app);
    let r = tweaks::appliquer(&e.stock, &ids);
    e.stock.noter_changement("optimisations", tweaks::reussis(&r));
    (point, r)
}

#[tauri::command(async)]
fn tweaks_annuler(app: AppHandle, ids: Vec<String>) -> Vec<tweaks::Resultat> {
    let e = etat(&app);
    let r = tweaks::annuler(&e.stock, &ids);
    e.stock.noter_changement("annulations", tweaks::reussis(&r));
    r
}

/// Quand les réglages ont changé, pour mesurer leur effet sur les FPS
#[tauri::command(async)]
fn changements(app: AppHandle) -> Vec<config::Changement> {
    etat(&app).stock.changements()
}

#[tauri::command(async)]
fn reparer_msconfig() -> Res<Vec<String>> {
    tweaks::reparer_limites_demarrage()
}

/// Image PNG faite par l'interface, rangée dans Images\\FPS Cagoule et montrée dans l'Explorateur
#[tauri::command(async)]
fn image_enregistrer(nom: String, donnees: String) -> Result<(), String> {
    let octets = images::decoder_base64_pub(&donnees).filter(|o| o.starts_with(b"\x89PNG")).ok_or("image illisible")?;
    let nom: String = nom.chars().filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_')).take(80).collect();
    let dossier = jeux_config::dossier_connu(&windows_sys::Win32::UI::Shell::FOLDERID_Pictures).ok_or("dossier Images introuvable")?.join("FPS Cagoule");
    std::fs::create_dir_all(&dossier).map_err(|e| e.to_string())?;
    let fichier = dossier.join(format!("{}.png", nom.trim()));
    std::fs::write(&fichier, octets).map_err(|e| e.to_string())?;
    let _ = systeme::executer("explorer", &["/select,", &fichier.to_string_lossy()]);
    Ok(())
}

/// Place prise par les jeux sur chaque disque du PC
#[tauri::command(async)]
fn espace_disques(app: AppHandle) -> Vec<espace::Disque> {
    let stock = &etat(&app).stock;
    let profils = stock.donnees.lock().unwrap().profils.clone();
    place_des_jeux(&profils, &stock.sessions())
}

/// Disques et jeux installés dessus, sans leur taille : immédiat
#[tauri::command(async)]
fn disques_rapides() -> Vec<espace::Disque> {
    let mut l = espace::volumes();
    for j in bibliotheques::sources(false) {
        if let Some(d) = espace::lettre(&j.dossier).and_then(|x| l.iter_mut().find(|d| d.lettre == x)) {
            d.jeux.push(espace::Element { nom: j.nom, dossier: j.dossier, source: j.source.into(), ..Default::default() });
        }
    }
    l
}

#[derive(Serialize)]
struct Place {
    /// Octets occupés d'après Windows
    utilise: u64,
    #[serde(flatten)]
    contenu: place::Noeud,
}

/// Ce qui remplit un disque ; rien si l'analyse a été annulée
#[tauri::command(async)]
fn place_analyser(lettre: String) -> Result<Option<Place>, String> {
    let racine = place::racine(&lettre).ok_or("disque inconnu")?;
    let utilise = espace::disques(vec![]).into_iter().find(|d| racine.starts_with(&d.lettre)).map(|d| d.total - d.libre).ok_or("disque introuvable")?;
    Ok(place::analyser(std::path::Path::new(&racine), utilise).map(|contenu| Place { utilise, contenu }))
}

#[tauri::command(async)]
fn place_avancement() -> (u64, u64) {
    place::avancement()
}

#[tauri::command(async)]
fn place_annuler() {
    place::annuler();
}

/// Montre un dossier ou un fichier dans l'Explorateur
#[tauri::command(async)]
fn place_ouvrir(chemin: String) -> Result<(), String> {
    let p = std::path::Path::new(&chemin);
    if !p.is_absolute() || chemin.contains('"') || !p.exists() {
        return Err("Cet élément n'existe plus.".into());
    }
    // Un dossier s'ouvre ; un fichier est seulement montré, jamais lancé
    let _ = if p.is_dir() { systeme::executer("explorer", &[&chemin]) } else { systeme::executer("explorer", &["/select,", &chemin]) };
    Ok(())
}

fn place_des_jeux(profils: &[config::Profil], parties: &[config::Session]) -> Vec<espace::Disque> {
    let trouves = bibliotheques::sources(false);
    let mut disques = espace::disques(trouves.iter().map(|j| (j.nom.clone(), j.dossier.clone())).collect());
    // Dernière partie : le launcher, les parties mesurées par l'app, ou Windows. La plus récente l'emporte.
    let lancements = espace::lancements();
    for j in disques.iter_mut().flat_map(|d| d.jeux.iter_mut()) {
        let trouve = trouves.iter().find(|t| t.dossier == j.dossier);
        // Le jeu de la liste de l'app qui correspond (les noms diffèrent parfois d'un mot)
        let profil = profils.iter().find(|p| images::meilleur(p, &trouves).is_some_and(|t| t.dossier == j.dossier));
        let exes = profil.map(|p| p.exes.as_slice()).unwrap_or_default();
        let nom = profil.map_or(j.nom.as_str(), |p| &p.nom);
        let mesure = parties.iter().filter(|s| s.jeu.eq_ignore_ascii_case(nom)).map(|s| s.debut + s.duree_s).max();
        j.source = trouve.map(|t| t.source.to_string()).unwrap_or_default();
        j.joue = [trouve.and_then(|t| t.joue), mesure, espace::dernier_lancement(&lancements, exes)].into_iter().flatten().max();
    }
    disques
}

#[tauri::command(async)]
fn nettoyage_analyser() -> Vec<nettoyage::Categorie> {
    nettoyage::analyser()
}

#[tauri::command(async)]
fn nettoyage_nettoyer(ids: Vec<String>) -> Vec<nettoyage::Bilan> {
    nettoyage::nettoyer(&ids)
}

#[tauri::command(async)]
fn nettoyage_dernier(app: AppHandle) -> Option<config::NettoyageAuto> {
    etat(&app).stock.donnees.lock().unwrap().nettoyage_auto.clone()
}

#[tauri::command(async)]
fn applis_windows() -> Res<Vec<programmes::AppliWindows>> {
    programmes::applis_windows()
}

#[tauri::command(async)]
fn applis_windows_supprimer(paquets: Vec<String>) -> Res<serde_json::Value> {
    programmes::supprimer_applis(&paquets)
}

#[derive(Serialize)]
struct Diagnostic {
    version: &'static str,
    windows: Option<String>,
    pilote: Option<String>,
    plantages: Vec<String>,
    capteurs: String,
}

#[tauri::command(async)]
fn diagnostic_moteur(app: AppHandle) -> Diagnostic {
    Diagnostic { version: env!("CARGO_PKG_VERSION"), windows: systeme::version_windows(), pilote: systeme::pilote_graphique(), plantages: diagnostic::plantages(etat(&app).stock.dossier()), capteurs: mesures::capteurs_diagnostic() }
}

#[tauri::command(async)]
fn jeux_configs(app: AppHandle) -> Vec<jeux_config::EtatJeu> {
    jeux_config::liste(&etat(&app).stock)
}

#[tauri::command(async)]
fn jeux_config_appliquer(app: AppHandle, id: String) -> Res<usize> {
    jeux_config::appliquer(&etat(&app).stock, &id)
}

#[tauri::command(async)]
fn jeux_config_remettre(app: AppHandle, id: String, t: u64) -> Res<usize> {
    jeux_config::remettre_copie(&etat(&app).stock, &id, t)
}

#[tauri::command(async)]
fn jeux_config_restaurer(app: AppHandle, id: String) -> Res<()> {
    jeux_config::restaurer(&etat(&app).stock, &id)
}

#[tauri::command(async)]
fn benchmark_cpu(duree: f64) -> benchmark::ResultatCpu {
    benchmark::cpu(duree.clamp(1.0, 10.0))
}

#[tauri::command(async)]
fn benchmark_ram() -> benchmark::ResultatRam {
    benchmark::ram(3.0)
}

#[tauri::command(async)]
fn benchmark_disque() -> Res<benchmark::ResultatDisque> {
    benchmark::disque(512, 4.0)
}

#[tauri::command(async)]
fn benchmark_enregistrer(app: AppHandle, resultat: benchmark::Resultat) -> Vec<benchmark::Resultat> {
    benchmark::enregistrer(&etat(&app).stock, resultat)
}

#[tauri::command(async)]
fn benchmarks(app: AppHandle) -> Vec<benchmark::Resultat> {
    benchmark::historique(&etat(&app).stock)
}

#[derive(Serialize)]
struct EtatOcApp {
    #[serde(flatten)]
    carte: nvidia::EtatOc,
    enregistre: Option<config::ReglageOc>,
    coupe_apres_plantage: bool,
    bornes: [i32; 4],
}

#[tauri::command(async)]
fn oc_etat(app: AppHandle) -> Res<EtatOcApp> {
    let e = etat(&app);
    let carte = nvidia::lire_oc()?;
    let mut d = e.stock.donnees.lock().unwrap();
    // Le message d'arrêt brutal n'est montré qu'une fois
    let coupe = std::mem::take(&mut d.oc_coupe_apres_plantage);
    let enregistre = d.oc.clone();
    drop(d);
    if coupe {
        e.stock.sauver();
    }
    Ok(EtatOcApp { carte, enregistre, coupe_apres_plantage: coupe, bornes: [nvidia::COEUR_MIN, nvidia::COEUR_MAX, nvidia::MEMOIRE_MIN, nvidia::MEMOIRE_MAX] })
}

/// Applique sans enregistrer (essais et mode automatique).
#[tauri::command(async)]
fn oc_essayer(coeur: i32, memoire: i32, puissance: Option<f64>) -> Res<()> {
    nvidia::appliquer_oc(coeur, memoire)?;
    if let Some(p) = puissance {
        nvidia::appliquer_puissance(p)?;
    }
    Ok(())
}

#[tauri::command(async)]
fn oc_enregistrer(app: AppHandle, reglage: config::ReglageOc) -> Res<()> {
    nvidia::appliquer_oc(reglage.coeur_mhz, reglage.memoire_mhz)?;
    if let Some(p) = reglage.puissance_pct {
        nvidia::appliquer_puissance(p)?;
    }
    let e = etat(&app);
    let texte = format!("+{} / +{}", reglage.coeur_mhz, reglage.memoire_mhz);
    e.stock.donnees.lock().unwrap().oc = Some(reglage);
    e.stock.sauver();
    e.stock.noter_changement("overclocking", vec![texte]);
    Ok(())
}

#[tauri::command(async)]
fn oc_defaut(app: AppHandle) -> Res<()> {
    nvidia::remettre_par_defaut()?;
    let e = etat(&app);
    let avait = e.stock.donnees.lock().unwrap().oc.take().is_some();
    e.stock.sauver();
    if avait {
        e.stock.noter_changement("overclocking", vec!["0".into()]);
    }
    Ok(())
}

/// Processeurs logiques, dans l'ordre des mesures : leur cœur, et s'il sert aux programmes de fond pendant une partie
#[tauri::command(async)]
fn coeurs_liste() -> Vec<serde_json::Value> {
    let mut l = systeme::coeurs();
    l.sort_by_key(|c| c.id);
    let fond = coeurs::pour_le_fond(&l);
    l.iter().map(|c| serde_json::json!({ "coeur": c.coeur, "fond": fond.contains(&c.id) })).collect()
}

#[tauri::command(async)]
fn memoire_programmes() -> systeme::EtatMemoire {
    systeme::memoire_par_programme()
}

#[tauri::command(async)]
fn fermer_programme(nom: String) -> Res<u32> {
    systeme::fermer_programme(&nom)
}

#[tauri::command(async)]
fn processeur() -> systeme::InfoProcesseur {
    systeme::info_processeur()
}

#[tauri::command(async)]
fn ouvrir_ryzen_master() -> Res<()> {
    let chemin = systeme::info_processeur().ryzen_master.ok_or("AMD Ryzen Master n'est pas installé")?;
    std::process::Command::new(chemin).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn optimiser_disques() -> Res<serde_json::Value> {
    nettoyage::optimiser_disques()
}

#[tauri::command(async)]
fn programmes_liste() -> Vec<programmes::Programme> {
    programmes::liste()
}

#[tauri::command(async)]
fn programme_desinstaller(id: String) -> Res<()> {
    programmes::desinstaller(&id)
}

#[tauri::command]
fn redemarrer_pc(app: AppHandle) -> Res<()> {
    // Le plan d'alimentation d'avant la partie est remis avant l'arrêt
    jeux::terminer(&app, &etat(&app));
    systeme::redemarrer()
}

#[tauri::command(async)]
fn demarrage_liste() -> Vec<demarrage::Programme> {
    demarrage::liste()
}

/// Durée des derniers démarrages de Windows et programmes qui les ont ralentis
/// Plantages des 30 derniers jours, d'après les journaux de Windows
#[tauri::command(async)]
fn plantages_lire() -> Res<Vec<plantages::Evenement>> {
    plantages::lire()
}

#[tauri::command(async)]
fn demarrage_durees() -> Res<demarrage::Durees> {
    demarrage::durees()
}

#[tauri::command]
fn demarrage_changer(source: String, nom: String, actif: bool) -> Res<()> {
    demarrage::changer(&source, &nom, actif)
}

#[tauri::command(async)]
fn profils_get(app: AppHandle) -> Vec<Profil> {
    etat(&app).stock.donnees.lock().unwrap().profils.clone()
}

#[tauri::command]
fn profils_set(app: AppHandle, profils: Vec<Profil>) {
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().profils = profils;
    e.stock.sauver();
    jeux::synchroniser_priorites(&e.stock);
}

/// Programmes qui utilisent la connexion, sur trois secondes
#[tauri::command(async)]
fn reseau_programmes() -> Vec<debits::Debit> {
    debits::relever(std::time::Duration::from_secs(3))
}

/// « Ça tourne chez moi ? » : jeux trouvés sur Steam
#[tauri::command(async)]
fn steam_chercher(texte: String) -> Res<serde_json::Value> {
    boutique::chercher(&texte)
}

#[tauri::command(async)]
fn steam_jeu(id: u32) -> Res<serde_json::Value> {
    boutique::jeu(id)
}

#[tauri::command(async)]
fn steam_ouvrir(id: u32) -> Res<()> {
    systeme::executer("explorer", &[&format!("https://store.steampowered.com/app/{id}/")]).map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn extinction_etat() -> Option<veilleur::Vue> {
    veilleur::etat()
}

#[tauri::command]
fn extinction_programmer(app: AppHandle, quand: String, minutes: u32) -> Res<()> {
    veilleur::programmer(app, quand, minutes)
}

#[tauri::command]
fn extinction_annuler(app: AppHandle) {
    veilleur::annuler(&app);
}

/// « Éteindre maintenant », pendant le compte à rebours seulement
#[tauri::command(async)]
fn extinction_maintenant(app: AppHandle) {
    if veilleur::etat().is_some() {
        veilleur::annuler(&app);
        veilleur::eteindre(&app);
    }
}

#[tauri::command(async)]
fn profils_defaut() -> Vec<Profil> {
    config::profils_par_defaut()
}

#[tauri::command(async)]
fn reglages_get(app: AppHandle) -> Reglages {
    etat(&app).stock.donnees.lock().unwrap().reglages.clone()
}

#[tauri::command]
fn reglages_set(app: AppHandle, reglages: Reglages) {
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().reglages = reglages;
    e.stock.sauver();
    jeux::synchroniser_priorites(&e.stock);
    // Dans un fil à part : sous Windows, créer une fenêtre depuis une commande synchrone fige l'app
    std::thread::spawn(move || fenetres::regler_overlay(&app));
}

/// Sauvegarde des réglages : `id` = empreinte du code (64 hex), `donnees` = réglages chiffrés dans l'interface (base64)
#[tauri::command(async)]
fn sauvegarde_envoyer(app: AppHandle, id: String, donnees: String) -> Res<serde_json::Value> {
    if id.len() != 64 || !id.bytes().all(|o| o.is_ascii_hexdigit()) || donnees.len() > 200_000 || !donnees.bytes().all(|o| o.is_ascii_alphanumeric() || b"+/=".contains(&o)) {
        return Err("Sauvegarde invalide.".into());
    }
    let base = etat(&app).stock.donnees.lock().unwrap().reglages.serveur.clone();
    serveur::envoyer(&base, &format!("/v1/sauvegarde?id={id}"), &donnees)
}

/// Versions gardées sur le serveur pour cet `id` : [{ quand, donnees }], la plus récente d'abord
#[tauri::command(async)]
fn sauvegarde_lire(app: AppHandle, id: String) -> Res<serde_json::Value> {
    if id.len() != 64 || !id.bytes().all(|o| o.is_ascii_hexdigit()) {
        return Err("Code invalide.".into());
    }
    let base = etat(&app).stock.donnees.lock().unwrap().reglages.serveur.clone();
    serveur::lire(&base, &format!("/v1/sauvegarde?id={id}"))
}

#[tauri::command(async)]
fn sessions(app: AppHandle) -> Vec<Session> {
    etat(&app).stock.sessions()
}

#[derive(Serialize)]
struct SantePc {
    disque_libre: u64,
    disque_total: u64,
    allume_depuis_s: u64,
    memoire_totale: u64,
    memoire_libre: u64,
    temp_gpu: Option<i32>,
    temp_cpu: Option<f64>,
    /// Optimisations conseillées actives / disponibles (les « max » et « choix » à part, elles sont facultatives)
    optimisations: usize,
    optimisations_dispo: usize,
}

/// Santé du PC pour le tableau de bord : tout en lectures rapides (pas de réseau), appelée seulement quand il est affiché
#[tauri::command(async)]
fn sante_pc(app: AppHandle) -> SantePc {
    let (disque_libre, disque_total) = systeme::disque_systeme();
    let (optimisations, optimisations_dispo) = tweaks::conseillees(&etat(&app).stock);
    SantePc {
        disque_libre,
        disque_total,
        allume_depuis_s: systeme::allume_depuis(),
        memoire_totale: systeme::memoire_totale(),
        memoire_libre: systeme::memoire_libre(),
        temp_gpu: temperature_gpu(),
        temp_cpu: mesures::temp_cpu(),
        optimisations,
        optimisations_dispo,
    }
}

#[derive(Serialize)]
struct PcDirect {
    temp_gpu: Option<i32>,
    charge_gpu: Option<u32>,
    charge_cpu: Option<f64>,
    memoire_totale: u64,
    memoire_libre: u64,
    detail: mesures::Mesures,
}

/// Température du processeur : installe et règle HWiNFO. Demandé par un clic, jamais tout seul.
#[tauri::command(async)]
fn capteurs_activer(app: AppHandle) -> Result<Option<f64>, String> {
    let t = hwinfo::activer()?;
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().reglages.capteurs = true;
    e.stock.sauver();
    Ok(t)
}

#[tauri::command(async)]
fn capteurs_couper(app: AppHandle) {
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().reglages.capteurs = false;
    e.stock.sauver();
    hwinfo::couper();
}

/// Mesures en direct du PC en 3D (page Analyse), demandées seulement quand il est affiché
#[tauri::command(async)]
fn pc_direct() -> PcDirect {
    PcDirect {
        temp_gpu: temperature_gpu(),
        charge_gpu: nvidia::utilisation(),
        charge_cpu: systeme::charge_cpu(),
        memoire_totale: systeme::memoire_totale(),
        memoire_libre: systeme::memoire_libre(),
        detail: mesures::lire(),
    }
}

#[derive(Serialize)]
struct Endurance {
    pc: PcDirect,
    travail: Option<f64>,
}

#[tauri::command(async)]
fn endurance_demarrer() {
    endurance::demarrer();
}

/// À lire chaque seconde : sans lecture, le test s'arrête
#[tauri::command(async)]
fn endurance_lire() -> Endurance {
    Endurance { travail: endurance::travail(), pc: pc_direct() }
}

#[tauri::command(async)]
fn endurance_arreter() {
    endurance::arreter();
    mesures::fermer();
}

/// Le PC en 3D n'est plus affiché : compteurs et bibliothèques de mesure refermés
#[tauri::command(async)]
fn pc_direct_fin() {
    mesures::fermer();
}

/// Tableau de bord sur le deuxième écran ; faux s'il n'y en a pas
#[tauri::command(async)]
fn moniteur_ouvrir(app: AppHandle) -> bool {
    fenetres::ouvrir_moniteur(&app)
}

#[tauri::command(async)]
fn moniteur_fermer(app: AppHandle) {
    fenetres::fermer_moniteur(&app);
}

/// Vérifie et répare les fichiers de Windows, en tâche de fond
#[tauri::command(async)]
fn reparer_lancer(app: AppHandle) -> Res<()> {
    if etat(&app).session.lock().unwrap().is_some() {
        return Err("Attends la fin de ta partie : la vérification ferait baisser tes FPS".into());
    }
    reparer::lancer();
    Ok(())
}

#[tauri::command(async)]
fn reparer_etat() -> reparer::Etat {
    reparer::etat()
}

/// Écrit blocages.txt : pour chaque attente de plus de 150 ms, « instant attente retard-du-témoin » en ms.
/// Un témoin lui-même en retard veut dire que tout le PC est chargé, pas que l'app est bloquée.
#[cfg(debug_assertions)]
fn surveiller_fil(app: AppHandle) {
    use std::io::Write;
    use std::time::{Duration, Instant};
    std::thread::spawn(move || {
        let Ok(dossier) = app.path().app_data_dir() else { return };
        let Ok(mut f) = std::fs::File::create(dossier.join("blocages.txt")) else { return };
        let debut = Instant::now();
        let mut jalons = false;
        loop {
            if !jalons && debut.elapsed().as_secs() >= 12 {
                jalons = true;
                for (nom, ms) in JALONS.lock().unwrap().iter() {
                    let _ = writeln!(f, "jalon {ms} {nom}");
                }
            }
            let avant = Instant::now();
            std::thread::sleep(Duration::from_millis(40));
            let retard = avant.elapsed().as_millis().saturating_sub(40);
            let (dire, attendre) = std::sync::mpsc::channel();
            let t = Instant::now();
            if app.run_on_main_thread(move || { let _ = dire.send(()); }).is_err() || attendre.recv().is_err() {
                return;
            }
            let attente = t.elapsed().as_millis();
            if attente > 150 {
                let _ = writeln!(f, "{} {attente} {retard}", (t - debut).as_millis());
            }
        }
    });
}

static TELEPHONE: Mutex<Option<telephone::Serveur>> = Mutex::new(None);

fn fichier_telephone(nom: &str) -> Option<(&'static str, &'static [u8])> {
    Some(match nom {
        "" => ("text/html", include_bytes!("../../ui/moniteur.html")),
        "moniteur.css" => ("text/css", include_bytes!("../../ui/moniteur.css")),
        "moniteur.js" => ("text/javascript", include_bytes!("../../ui/moniteur.js")),
        "relance.js" => ("text/javascript", include_bytes!("../../ui/relance.js")),
        "moniteur-fenetre.js" => ("text/javascript", include_bytes!("../../ui/moniteur-fenetre.js")),
        "bilan.js" => ("text/javascript", include_bytes!("../../ui/bilan.js")),
        "coupures.js" => ("text/javascript", include_bytes!("../../ui/coupures.js")),
        "debits.js" => ("text/javascript", include_bytes!("../../ui/debits.js")),
        "fatigue.js" => ("text/javascript", include_bytes!("../../ui/fatigue.js")),
        "noms.js" => ("text/javascript", include_bytes!("../../ui/noms.js")),
        "plantages.js" => ("text/javascript", include_bytes!("../../ui/plantages.js")),
        "icone.png" => ("image/png", include_bytes!("../icons/128x128@2x.png")),
        _ => return None,
    })
}

fn lancer_telephone(app: &AppHandle, cle: &str) -> Res<()> {
    let app = app.clone();
    let contenu = telephone::Contenu {
        fichier: fichier_telephone,
        etat: Box::new(move || serde_json::to_string(&moniteur_lire(app.clone())).unwrap_or_default()),
        // La vue 3D du PC, si elle est affichée, rouvre les mesures toute seule
        silence: Box::new(mesures::fermer),
    };
    let mut t = TELEPHONE.lock().unwrap();
    // L'ancien d'abord : il rend son port
    *t = None;
    *t = Some(telephone::Serveur::lancer(telephone::PORT, cle, contenu)?);
    Ok(())
}

/// Pare-feu de Windows : les appareils du réseau local seulement, vers cette app seulement. `ouvrir` faux : règle retirée.
fn parefeu_telephone(ouvrir: bool) -> Res<()> {
    use std::os::windows::process::CommandExt;
    let regle = |args: &[String]| std::process::Command::new("netsh").args(["advfirewall", "firewall"]).args(args).creation_flags(systeme::CREATE_NO_WINDOW).output();
    let nom = "name=FPS Cagoule telephone".to_string();
    let _ = regle(&["delete".into(), "rule".into(), nom.clone()]);
    if !ouvrir {
        return Ok(());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let ports = format!("localport={}-{}", telephone::PORT, telephone::PORT + telephone::PORTS - 1);
    let r = regle(&["add".into(), "rule".into(), nom, "dir=in".into(), "action=allow".into(), "protocol=TCP".into(), ports, "remoteip=localsubnet".into(), format!("program={}", exe.display())]);
    if r.is_ok_and(|s| s.status.success()) { Ok(()) } else { Err("Le pare-feu de Windows a refusé : ouvre l'app en administrateur.".into()) }
}

/// Adresse à ouvrir sur le téléphone, ou rien si ce n'est pas activé
#[tauri::command(async)]
fn telephone_adresse(app: AppHandle) -> Res<Option<String>> {
    let Some(cle) = etat(&app).stock.donnees.lock().unwrap().telephone.clone() else { return Ok(None) };
    let port = TELEPHONE.lock().unwrap().as_ref().map(|s| s.port).ok_or("Le tableau de bord du téléphone n'a pas pu démarrer")?;
    let ip = telephone::adresse_locale().ok_or("Ce PC n'est pas connecté à un réseau")?;
    Ok(Some(format!("http://{ip}:{port}/{cle}/")))
}

#[tauri::command(async)]
fn telephone_activer(app: AppHandle, cle: String) -> Res<Option<String>> {
    if !telephone::cle_valide(&cle) {
        return Err("Clé invalide".into());
    }
    // La règle d'abord : sinon Windows pose lui-même la question
    parefeu_telephone(true)?;
    lancer_telephone(&app, &cle)?;
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().telephone = Some(cle);
    e.stock.sauver();
    telephone_adresse(app)
}

#[tauri::command(async)]
fn telephone_couper(app: AppHandle) -> Res<()> {
    let e = etat(&app);
    if e.stock.donnees.lock().unwrap().telephone.take().is_none() {
        return Ok(());
    }
    e.stock.sauver();
    *TELEPHONE.lock().unwrap() = None;
    parefeu_telephone(false)
}

/// Test d'un écran (fréquence réelle, traînées, pixels morts) en plein écran sur celui-ci
#[tauri::command(async)]
fn essai_ecran_ouvrir(app: AppHandle, id: String, nom: String, hz: u32, max: u32) -> bool {
    fenetres::ouvrir_essai_ecran(&app, &id, serde_json::json!({ "nom": nom, "hz": hz, "max": max }))
}

#[tauri::command(async)]
fn essai_ecran_fermer(app: AppHandle) {
    fenetres::fermer_en_douceur(&app, "essai-ecran");
}

/// « Prêt à jouer ? » : relevé de 2 à 3 secondes
#[tauri::command(async)]
fn pret_a_jouer(app: AppHandle) -> pret::Releve {
    let profils = etat(&app).stock.donnees.lock().unwrap().profils.clone();
    pret::relever(&profils)
}

#[derive(Serialize)]
struct Moniteur {
    jeu: Option<jeux::InfoJeu>,
    pc: PcDirect,
    ping: Option<u32>,
    /// Partie qui vient de finir, quand aucun jeu ne tourne
    bilan: Option<serde_json::Value>,
}

/// Une seconde de mesures pour le deuxième écran. Un ping toutes les 3 lectures suffit.
#[tauri::command(async)]
fn moniteur_lire(app: AppHandle) -> Moniteur {
    static PING: Mutex<(u32, Option<u32>)> = Mutex::new((0, None));
    let ping = {
        let mut p = PING.lock().unwrap();
        if p.0 % 3 == 0 {
            p.1 = reseau::Sonde::ouvrir().and_then(|s| s.ping());
        }
        p.0 = p.0.wrapping_add(1);
        p.1
    };
    let jeu = etat(&app).info_jeu();
    let bilan = if jeu.is_none() { jeux::bilan_recent() } else { None };
    Moniteur { jeu, pc: pc_direct(), ping, bilan }
}

#[derive(Serialize)]
struct Conso {
    app_mo: f64,
    interface_mo: f64,
    presentmon_mo: f64,
    cpu: f64,
}

/// Consommation de FPS Cagoule elle-même, pour que l'utilisateur puisse la vérifier.
#[tauri::command(async)]
fn conso() -> Conso {
    let moi = std::process::id();
    let procs = systeme::processus();
    // Descendants : processus WebView2 de l'interface et PresentMon
    let famille = systeme::famille(moi, &procs);
    let mut c = Conso { app_mo: 0.0, interface_mo: 0.0, presentmon_mo: 0.0, cpu: systeme::cpu_app() };
    for pid in famille {
        let mo = systeme::memoire(pid) as f64 / 1048576.0;
        let nom = procs.iter().find(|p| p.pid == pid).map(|p| p.nom.to_lowercase()).unwrap_or_default();
        if pid == moi {
            c.app_mo += mo;
        } else if nom.starts_with("presentmon") {
            c.presentmon_mo += mo;
        } else {
            c.interface_mo += mo;
        }
    }
    c
}

/// Rien en route dans la page : la mémoire de l'interface peut être rendue
#[tauri::command(async)]
fn interface_liberer(app: AppHandle, page: Option<String>) {
    if !pilotes::telecharge() {
        repos::liberer(&app, page);
    }
}

#[tauri::command(async)]
fn processus_liste() -> Vec<String> {
    let mut noms: Vec<String> = systeme::processus().into_iter().map(|p| p.nom).filter(|n| n.to_lowercase().ends_with(".exe")).collect();
    noms.sort_by_key(|n| n.to_lowercase());
    noms.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
    noms
}

#[tauri::command(async)]
fn demarrage_auto_get() -> bool {
    tweaks::demarrage_auto_actif()
}

#[tauri::command(async)]
fn demarrage_auto_set(actif: bool) -> Res<()> {
    tweaks::demarrage_auto(actif)
}

#[tauri::command]
async fn maj_verifier(app: AppHandle) -> Res<maj::InfoMaj> {
    maj::verifier(&app).await
}

#[tauri::command]
async fn maj_installer(app: AppHandle) -> Res<bool> {
    maj::installer(&app).await
}

#[tauri::command(async)]
fn ecrans_liste() -> Vec<ecrans::Ecran> {
    ecrans::liste()
}

/// Essaie un mode d'affichage : sans confirmation sous 15 s, l'ancien revient tout seul.
#[tauri::command(async)]
fn ecran_mode_essayer(id: String, largeur: u32, hauteur: u32, hz: Option<u32>, echelle: Option<u32>) -> Res<Option<String>> {
    ecrans::essayer_mode(&id, largeur, hauteur, hz, echelle)
}

#[tauri::command(async)]
fn ecran_mode_confirmer(id: String) -> Res<()> {
    ecrans::confirmer_mode(&id)
}

#[tauri::command(async)]
fn ecran_mode_annuler(id: String) {
    ecrans::annuler_essai(&id)
}

#[tauri::command(async)]
fn couleurs_get(app: AppHandle) -> HashMap<String, ecrans::Couleurs> {
    etat(&app).stock.donnees.lock().unwrap().couleurs.clone()
}

#[tauri::command]
fn couleurs_set(app: AppHandle, couleurs: HashMap<String, ecrans::Couleurs>) {
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().couleurs = couleurs;
    e.stock.sauver();
}

/// Aperçu immédiat des couleurs (remises comme avant avec couleurs_retablir).
#[tauri::command(async)]
fn couleurs_essayer(app: AppHandle, couleurs: HashMap<String, ecrans::Couleurs>) -> Vec<String> {
    let erreurs = ecrans::appliquer(&couleurs);
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().vibrance_avant = ecrans::vibrances_modifiees();
    e.stock.sauver();
    erreurs
}

#[tauri::command(async)]
fn couleurs_retablir(app: AppHandle) {
    let e = etat(&app);
    // Pendant une partie, les couleurs de jeu restent en place
    if e.session.lock().unwrap().is_none() {
        jeux::restaurer_couleurs(&e);
    }
}

#[tauri::command(async)]
fn reseau_ping() -> Vec<reseau::ResultatPing> {
    reseau::tester()
}

/// Charge la connexion exprès : jamais pendant une partie
#[tauri::command(async)]
fn reseau_charge(app: AppHandle) -> Res<charge::Resultat> {
    if etat(&app).session.lock().unwrap().is_some() {
        return Err("Termine ta partie d'abord : ce test charge ta connexion.".into());
    }
    charge::tester(&app)
}

static COUPURES_ARRET: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Quel pilote bloque le processeur, et combien de temps. Marche aussi pendant une partie
#[tauri::command(async)]
fn coupures_mesurer(app: AppHandle, secondes: u64) -> Res<coupures::Bilan> {
    COUPURES_ARRET.store(false, std::sync::atomic::Ordering::Relaxed);
    coupures::mesurer(std::time::Duration::from_secs(secondes.clamp(3, 60)), &COUPURES_ARRET, |i, l| {
        let _ = app.emit("coupures", (i, l));
    })
}

#[tauri::command]
fn coupures_arreter() {
    COUPURES_ARRET.store(true, std::sync::atomic::Ordering::Relaxed);
}

#[tauri::command(async)]
fn reseau_trajet(id: String) -> Res<reseau::Trajet> {
    reseau::trajet(&id)
}

#[tauri::command(async)]
fn reseau_regions(ids: Vec<String>) -> Vec<reseau::PingRegion> {
    reseau::regions(ids)
}

#[tauri::command(async)]
fn reseau_cartes() -> Res<Vec<reseau::CarteReseau>> {
    reseau::cartes()
}

#[tauri::command(async)]
fn peripheriques() -> Vec<pilotes::Peripherique> {
    pilotes::peripheriques()
}

#[tauri::command(async)]
fn usb_lire() -> Vec<usb::Branchement> {
    usb::lire()
}

#[tauri::command(async)]
fn pilote_chercher_web(nom: String, materiel: String) -> Res<()> {
    pilotes::chercher_sur_le_web(&nom, &materiel)
}

#[tauri::command(async)]
fn pilote_nvidia() -> Res<serde_json::Value> {
    pilotes::nvidia()
}

#[tauri::command(async)]
fn pilotes_wu_rechercher() -> Res<serde_json::Value> {
    pilotes::wu_rechercher()
}

#[tauri::command(async)]
fn pilotes_wu_installer(ids: Vec<String>) -> Res<serde_json::Value> {
    pilotes::wu_installer(&ids)
}

#[tauri::command]
fn pilote_nvidia_telecharger(url: String, version: String) -> Res<()> {
    pilotes::telecharger_nvidia(&url, &version)
}

#[tauri::command(async)]
fn pilote_nvidia_progression() -> Option<pilotes::Telechargement> {
    pilotes::progression()
}

#[tauri::command]
fn pilote_nvidia_installer() -> Res<()> {
    pilotes::installer_nvidia()
}

/// Pages officielles des fabricants (liste fermée : l'interface ne peut pas ouvrir n'importe quoi).
#[tauri::command(async)]
fn ouvrir_lien(lien: String) -> Res<()> {
    const AUTORISES: [&str; 7] = [
        "steam://open/downloads",
        "https://github.com/lucas-chvnn-info/r6-cagoule/releases/latest",
        "https://www.amd.com/fr/products/software/ryzen-master.html",
        "https://www.intel.com/content/www/us/en/download/17881/intel-extreme-tuning-utility-intel-xtu.html",
        "https://www.amd.com/fr/support/download/drivers.html",
        "https://www.intel.com/content/www/us/en/download-center/home.html",
        "https://www.nvidia.com/fr-fr/drivers/",
    ];
    if !AUTORISES.contains(&lien.as_str()) {
        return Err("Lien non autorisé".into());
    }
    systeme::executer("explorer", &[&lien]).map(|_| ()).map_err(|e| e.to_string())
}

/// Vrai pour ceux qui se servaient des clips ou de Rainbow Six ici, tant que R6 Cagoule n'est pas installée
#[tauri::command(async)]
fn r6_cagoule_a_installer(app: AppHandle) -> bool {
    etat(&app).stock.servait_r6() && !r6_cagoule_installee()
}

fn r6_cagoule_installee() -> bool {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\R6 Cagoule").is_ok()
}

/// Les commandes lentes (lectures de Windows) occupent chacune un fil jusqu'au bout. Par défaut il n'y en a qu'un par cœur :
/// au démarrage, les commandes rapides attendaient derrière. Un fil qui dort ne coûte presque rien.
/// Essai de la CI : l'heure de chaque étape du lancement
#[cfg(debug_assertions)]
static JALONS: Mutex<Vec<(&str, u128)>> = Mutex::new(Vec::new());
pub fn jalon(_nom: &'static str) {
    #[cfg(debug_assertions)]
    JALONS.lock().unwrap().push((_nom, std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis())));
}

fn preparer_commandes() {
    static FILS: std::sync::OnceLock<tokio::runtime::Runtime> = std::sync::OnceLock::new();
    let n = std::thread::available_parallelism().map_or(1, |n| n.get()).max(16);
    if let Ok(r) = tokio::runtime::Builder::new_multi_thread().worker_threads(n).thread_name("commandes").enable_all().build() {
        tauri::async_runtime::set(FILS.get_or_init(|| r).handle().clone());
    }
}

fn main() {
    jalon("programme");
    // Avant tout le reste : la fenêtre et les jeux lancés d'ici héritent de la vitesse de l'app
    systeme::vitesse_normale(std::process::id());
    preparer_commandes();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _dossier| fenetres::ouvrir_principale(app)))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            jalon("moteur");
            let dossier = app.path().app_data_dir()?;
            diagnostic::installer(dossier.clone());
            let presentmon = app.path().resource_dir()?.join("PresentMon.exe");
            let etat = Arc::new(Etat {
                stock: Stockage::ouvrir(dossier),
                session: Mutex::new(None),
                fps_live: Arc::new(Mutex::new(None)),
                presentmon,
            });
            jalon("réglages");
            // L'app a été coupée en pleine partie : on remet le plan d'alimentation d'avant
            retrait::reprendre(etat.stock.dossier());
            jeux::restaurer_plan(&etat);
            jeux::restaurer_couleurs(&etat);
            jeux::restaurer_resolution(&etat);
            jeux::synchroniser_priorites(&etat.stock);
            jeux::oc_au_demarrage(&etat);
            jalon("parties");
            // Compteur de FPS resté ouvert par une version d'avant : il prenait de la mémoire
            let presentmon = etat.presentmon.clone();
            std::thread::spawn(move || systeme::arreter_orphelins(&presentmon));
            // Sans R6 Cagoule, plus rien n'enregistre les clips : la fenêtre s'ouvre une fois pour le dire
            let annonce = !r6_cagoule_installee() && etat.stock.annoncer_separation();
            app.manage(etat);

            fenetres::creer_icone(app.handle())?;
            if annonce || !std::env::args().any(|a| a == "--cache") {
                fenetres::ouvrir_principale(app.handle());
            }
            jalon("icône");
            jeux::lancer(app.handle().clone());
            let garder = { let e = app.state::<Arc<Etat>>(); let d = e.stock.donnees.lock().unwrap(); d.reglages.moniteur_auto && d.reglages.moniteur_reste };
            if garder {
                let app2 = app.handle().clone();
                // Au démarrage de Windows, le deuxième écran met un instant à apparaître
                std::thread::spawn(move || (0..10).any(|_| { std::thread::sleep(std::time::Duration::from_secs(3)); fenetres::ouvrir_moniteur(&app2) }));
            }
            let cle = app.state::<Arc<Etat>>().stock.donnees.lock().unwrap().telephone.clone();
            if let Some(cle) = cle {
                let _ = lancer_telephone(app.handle(), &cle);
            }
            // Essai de la CI (jamais dans une version publiée) : bilan d'une partie inventée
            #[cfg(debug_assertions)]
            if let Some(b) = std::env::var("FPS_CAGOULE_ESSAI_BILAN").ok().and_then(|j| serde_json::from_str(&j).ok()) {
                fenetres::ouvrir_bilan(app.handle(), b);
            }
            // Essai de la CI : combien de temps le fil principal (celui des fenêtres) reste-t-il bloqué ?
            #[cfg(debug_assertions)]
            if std::env::var_os("FPS_CAGOULE_ESSAI_BLOCAGES").is_some() {
                surveiller_fil(app.handle().clone());
            }
            let app2 = app.handle().clone();
            std::thread::spawn(move || fenetres::maj_menu(&app2));
            if app.state::<Arc<Etat>>().stock.donnees.lock().unwrap().reglages.capteurs {
                // Après l'ouverture de Windows : rien ne presse
                std::thread::spawn(|| { std::thread::sleep(std::time::Duration::from_secs(10)); hwinfo::au_demarrage() });
            }
            entretien::lancer(app.handle().clone());
            maj::lancer(app.handle().clone());
            jalon("prêt");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            analyser,
            interface_liberer,
            analyser_disques,
            etat_app,
            tweaks_liste,
            astuces_lire,
            astuces_reparer,
            astuces_annuler,
            tweaks_appliquer,
            tweaks_annuler,
            changements,
            image_enregistrer,
            espace_disques,
            disques_rapides,
            place_analyser,
            place_avancement,
            place_annuler,
            place_ouvrir,
            nettoyage_analyser,
            reparer_msconfig,
            nettoyage_nettoyer,
            nettoyage_dernier,
            programmes_liste,
            optimiser_disques,
            coeurs_liste,
            memoire_programmes,
            fermer_programme,
            processeur,
            ouvrir_ryzen_master,
            oc_etat,
            oc_essayer,
            oc_enregistrer,
            oc_defaut,
            temperature_gpu,
            pc_direct,
            capteurs_activer,
            capteurs_couper,
            pc_direct_fin,
            carte_graphique,
            jeux_installes,
            jeux_cartes,
            limite_fps,
            limiter_fps,
            jeux_images_chercher,
            image_ouvrir,
            jeu_image_choisir,
            jeu_lancer,
            jeu_choisir_exe,
            jeu_analyser_exe,
            jeu_technos,
            sauvegarde_envoyer,
            sauvegarde_lire,
            sante_pc,
            comptes_steam,
            jeu_image_effacer,
            amd_etat,
            amd_prereglage,
            amd_usine,
            ouvrir_logiciel_gpu,
            bios_infos,
            redemarrer_bios,
            dns_etat,
            dns_appliquer,
            dns_restaurer,
            benchmark_cpu,
            benchmark_ram,
            benchmark_disque,
            endurance_demarrer,
            endurance_lire,
            endurance_arreter,
            benchmark_enregistrer,
            benchmarks,
            diagnostic_moteur,
            jeux_configs,
            jeux_config_appliquer,
            jeux_config_restaurer,
            jeux_config_remettre,
            applis_windows,
            applis_windows_supprimer,
            programme_desinstaller,
            redemarrer_pc,
            reseau_programmes,
            steam_chercher,
            steam_jeu,
            steam_ouvrir,
            extinction_etat,
            extinction_programmer,
            extinction_annuler,
            extinction_maintenant,
            demarrage_liste,
            demarrage_durees,
            plantages_lire,
            demarrage_changer,
            profils_get,
            profils_set,
            profils_defaut,
            reglages_get,
            reglages_set,
            sessions,
            conso,
            processus_liste,
            demarrage_auto_get,
            demarrage_auto_set,
            maj_verifier,
            maj_installer,
            ecrans_liste,
            ecran_mode_essayer,
            ecran_mode_confirmer,
            ecran_mode_annuler,
            couleurs_get,
            couleurs_set,
            couleurs_essayer,
            couleurs_retablir,
            reseau_ping,
            reseau_charge,
            reseau_regions,
            reseau_trajet,
            coupures_mesurer,
            coupures_arreter,
            reseau_cartes,
            peripheriques,
            usb_lire,
            pilote_chercher_web,
            pilote_nvidia,
            pilotes_wu_rechercher,
            pilotes_wu_installer,
            pilote_nvidia_telecharger,
            pilote_nvidia_progression,
            pilote_nvidia_installer,
            ouvrir_lien,
            r6_cagoule_a_installer,
            bilan_fermer,
            pret_a_jouer,
            moniteur_ouvrir,
            moniteur_fermer,
            moniteur_lire,
            reparer_lancer,
            reparer_etat,
            telephone_adresse,
            telephone_activer,
            telephone_couper,
            essai_ecran_ouvrir,
            essai_ecran_fermer,
        ])
        .build(tauri::generate_context!())
        .expect("démarrage de FPS Cagoule")
        .run(|app, ev| match ev {
            // Fenêtre fermée : l'app reste dans la zone de notification, sans interface en mémoire
            RunEvent::ExitRequested { api, code: None, .. } => api.prevent_exit(),
            RunEvent::WindowEvent { event: tauri::WindowEvent::Destroyed, .. } => ps::refroidir(),
            RunEvent::Exit => {
                ps::refroidir();
                hwinfo::fin();
                if let Some(e) = app.try_state::<Arc<Etat>>() {
                    jeux::terminer(app, &e);
                }
            }
            _ => {}
        });
}

// Tests sur un vrai Windows (lancés par la CI GitHub sur windows-latest)
#[cfg(test)]
mod tests_windows {
    use super::*;

    #[test]
    fn analyse_reelle() {
        let mut info = analyse::lire();
        info.as_object_mut().unwrap().extend(analyse::disques().expect("disques").as_object().unwrap().clone());
        for cle in ["os", "cpu", "gpus", "ram", "volumes", "plan", "reglages"] {
            assert!(info.get(cle).is_some(), "clé {cle} absente");
        }
        assert!(info["gpus"].is_array() && info["ram"].is_array());
        // Une erreur dans la recherche des watercoolings donnerait [null]
        let refroid = info["refroidissement"].as_array().expect("refroidissement");
        assert!(refroid.iter().all(|u| u["id"].as_str().is_some_and(|i| i.len() == 9)), "refroidissement : {refroid:?}");
        // Relu par scripts/verifier-analyse.mjs avec l'évaluation de l'interface
        std::fs::write(concat!(env!("CARGO_MANIFEST_DIR"), "/target/analyse.json"), info.to_string()).unwrap();
    }

    #[test]
    fn processus_et_plan() {
        let procs = systeme::processus();
        assert!(procs.iter().any(|p| p.pid == std::process::id()));
        assert!(systeme::plan_actif().is_some());
        assert!(systeme::memoire(std::process::id()) > 0);
    }

    #[test]
    fn ecrans_et_reseau() {
        // Le PC de GitHub a un écran virtuel : on réessaie son mode actuel, puis on annule
        for e in ecrans::liste() {
            assert!(!e.modes.is_empty(), "aucune résolution pour {}", e.id);
            ecrans::essayer_mode(&e.id, e.largeur, e.hauteur, Some(e.hz), None).expect("essai du mode actuel");
            ecrans::annuler_essai(&e.id);
        }
        let ping = reseau::tester();
        assert!(!ping.is_empty());
        assert!(reseau::cartes().is_ok());
        let r = reseau::regions(vec!["us-east-1".into(), "eu-west-3".into(), "pas valide/".into()]);
        println!("régions : {:?}", r.iter().map(|r| (&r.id, r.ms)).collect::<Vec<_>>());
        assert!(r.len() == 2 && r.iter().any(|r| r.ms.is_some_and(|m| m > 0.0 && m < 1500.0)));
    }

    #[test]
    fn programmes_au_demarrage() {
        // Aller-retour sur une entrée de test, sans toucher aux vrais programmes
        let (run, _) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
            .create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")
            .unwrap();
        run.set_value("FPSCagouleTest", &"notepad.exe").unwrap();
        let trouve = |l: &[demarrage::Programme]| l.iter().find(|p| p.nom == "FPSCagouleTest").map(|p| p.actif);
        assert_eq!(trouve(&demarrage::liste()), Some(true));
        demarrage::changer("hkcu-run", "FPSCagouleTest", false).unwrap();
        assert_eq!(trouve(&demarrage::liste()), Some(false));
        demarrage::changer("hkcu-run", "FPSCagouleTest", true).unwrap();
        assert_eq!(trouve(&demarrage::liste()), Some(true));
        // Le programme de test tourne : sa mémoire est mesurée
        let moi = std::env::current_exe().unwrap();
        run.set_value("FPSCagouleTest", &format!("\"{}\" /min", moi.display())).unwrap();
        let memoire = demarrage::liste().into_iter().find(|p| p.nom == "FPSCagouleTest").and_then(|p| p.memoire);
        run.delete_value("FPSCagouleTest").unwrap();
        assert!(memoire.is_some_and(|m| m > 100_000), "{memoire:?}");
        // Le journal peut être vide sur ce PC, mais la lecture doit marcher
        let d = demarrage::durees().unwrap();
        println!("{} démarrages dans le journal, {} programmes lents", d.demarrages.len(), d.lents.len());
    }

    #[test]
    fn boost_max() {
        assert!(systeme::minuteur_precis(true), "minuteur 0,5 ms");
        assert!(systeme::minuteur_precis(false));
        // Le PC de GitHub tourne en administrateur, comme l'app
        systeme::vider_memoire_veille().expect("mémoire en veille");
        assert!(systeme::memoire_libre() > 0);
        let marche = systeme::marche_s();
        assert!(marche > 0 && marche <= systeme::allume_depuis() + 1, "{marche} s de marche");
        let m = systeme::memoire_par_programme();
        assert!(!m.programmes.is_empty() && m.totale_mo > m.libre_mo);
        assert!(systeme::fermer_programme("svchost.exe").is_err());
        assert!(systeme::fermer_programme("Memory Compression").is_err());
        assert!(!systeme::info_processeur().nom.is_empty());
        // Priorité basse d'un programme de fond, puis remise comme avant
        // Lancé en priorité normale explicitement : le test lui-même peut tourner en priorité basse sur la CI
        use std::os::windows::process::CommandExt;
        let mut enfant = std::process::Command::new("ping")
            .args(["-n", "6", "127.0.0.1"])
            .creation_flags(0x0000_0020)
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let avant = systeme::priorite_basse(enfant.id()).expect("priorité basse");
        assert!(systeme::priorite_basse(enfant.id()).is_none(), "déjà en priorité basse : pas touché deux fois");
        assert!(systeme::remettre_priorite(enfant.id(), avant));
        // Comme l'app ouverte par le Planificateur de tâches
        assert!(systeme::priorite_basse(enfant.id()).is_some() && systeme::rendre_place(enfant.id(), (1, 4)));
        assert!(systeme::vitesse_normale(enfant.id()), "était ralenti");
        assert!(!systeme::en_priorite_basse(enfant.id()));
        assert_eq!(systeme::place(enfant.id()), Some((2, 5)));
        assert!(!systeme::vitesse_normale(enfant.id()), "déjà normal : pas touché");
        assert!(systeme::economiser(enfant.id()), "mode efficacité");
        assert!(!systeme::economiser(enfant.id()), "déjà réglé : pas touché deux fois");
        assert!(systeme::ne_plus_economiser(enfant.id()));
        assert!(systeme::economiser(enfant.id()), "remis comme avant");
        let coeurs = systeme::coeurs();
        println!("LECTURE cœurs : {coeurs:?}, fond : {:?}", coeurs::pour_le_fond(&coeurs));
        assert!(!coeurs.is_empty());
        assert!(systeme::cantonner(enfant.id(), &[coeurs[0].id]), "limité à un cœur");
        assert!(!systeme::cantonner(enfant.id(), &[coeurs[0].id]), "déjà limité : pas touché deux fois");
        assert!(systeme::cantonner(enfant.id(), &[]), "tous les cœurs rendus");
        assert!(systeme::cantonner(enfant.id(), &[coeurs[0].id]), "bien rendus");
        println!("LECTURE place : {:?}", systeme::place(enfant.id()));
        // Le test tourne parfois lui-même en retrait sur la CI, et l'enfant en hérite
        assert!(systeme::rendre_place(enfant.id(), (2, 5)), "priorités normales");
        assert_eq!(systeme::place(enfant.id()), Some((2, 5)));
        assert_eq!(systeme::ceder_place(enfant.id()), Some((2, 5)), "disque et mémoire après le jeu");
        assert_eq!(systeme::place(enfant.id()), Some((1, 2)));
        assert_eq!(systeme::ceder_place(enfant.id()), None, "déjà en retrait : pas touché deux fois");
        // App tuée en pleine partie : tout est rendu au lancement suivant, et à lui seul
        assert!(systeme::rendre_place(enfant.id(), (2, 5)) && systeme::cantonner(enfant.id(), &[]) && systeme::ne_plus_economiser(enfant.id()));
        let dossier = std::env::temp_dir();
        let r = retrait::mettre(enfant.id(), false, &[coeurs[0].id]).expect("mis en retrait");
        assert!(r.cantonne && r.classe.is_some() && systeme::place(enfant.id()) == Some((1, 2)), "{r:?}");
        retrait::noter(&dossier, &[r.clone()]);
        assert_eq!(retrait::reprendre(&dossier), 1);
        assert_eq!(systeme::place(enfant.id()), Some((2, 5)));
        assert!(systeme::economiser(enfant.id()) && systeme::cantonner(enfant.id(), &[coeurs[0].id]) && systeme::priorite_basse(enfant.id()).is_some(), "tout était bien rendu");
        assert_eq!(retrait::reprendre(&dossier), 0, "une seule fois");
        let _ = enfant.kill();
        let _ = enfant.wait();
        assert!(!retrait::rendre(&r), "programme fermé : on n'y touche plus");
        // Un programme en retrait en ouvre un autre : lui aussi est lent dès sa naissance, et doit être rendu
        let mut mere = std::process::Command::new("cmd")
            .args(["/d", "/c", "ping -n 3 127.0.0.1 >nul & ping -n 40 127.0.0.1 >nul"])
            .creation_flags(0x0000_0020)
            .spawn()
            .unwrap();
        systeme::rendre_place(mere.id(), (2, 5));
        let choisis = [coeurs[0].id];
        let r = retrait::mettre(mere.id(), false, &choisis).expect("mère en retrait");
        let premier = systeme::processus().into_iter().find(|p| p.parent == mere.id() && p.nom.eq_ignore_ascii_case("ping.exe")).map(|p| p.pid);
        let fille = (0..60).find_map(|_| {
            std::thread::sleep(std::time::Duration::from_millis(250));
            systeme::processus().into_iter().find(|p| p.parent == mere.id() && p.nom.eq_ignore_ascii_case("ping.exe") && Some(p.pid) != premier).map(|p| p.pid)
        }).expect("deuxième ping");
        println!("LECTURE héritage : mère éco {:?}, fille éco {:?}, priorité basse {}, place {:?}, cœurs {}", systeme::economie(mere.id()), systeme::economie(fille), systeme::en_priorite_basse(fille), systeme::place(fille), systeme::est_cantonne(fille, &choisis));
        assert!(systeme::en_priorite_basse(fille), "héritée");
        let h = retrait::mettre_enfant(fille, false, &choisis, Some(&r)).expect("fille en retrait");
        assert!(h.classe.is_some() && h.cantonne, "{h:?}");
        assert!(retrait::rendre(&h));
        assert!(!systeme::en_priorite_basse(fille) && systeme::place(fille) == Some((2, 5)) && !systeme::est_cantonne(fille, &choisis), "tout est rendu : {:?}", systeme::place(fille));
        assert!(!retrait::liberer(fille, &r, &choisis), "plus rien à rendre");
        systeme::terminer(fille);
        let _ = mere.kill();
        let _ = mere.wait();
        let a = systeme::alimentation();
        assert!(!a.sur_batterie || a.portable);
        // Requêtes du journal d'événements valides (une requête mal formée renverrait faux aussi : on vérifie
        // donc qu'une requête large trouve bien quelque chose)
        let _ = systeme::plantage_depuis(3600, "RainbowSix.exe");
        assert!(systeme::plantage_depuis_test());
        assert_eq!(jeux::baisser(100, 25), 75);
        let s = std::time::Duration::from_secs;
        assert!(jeux::a_dormi(s(3600), 4) && !jeux::a_dormi(s(5), 4) && !jeux::a_dormi(s(20), 19), "sortie de veille");
        assert_eq!(jeux::baisser(10, 25), 0);
        assert_eq!(jeux::baisser(-50, 25), -50);
    }

    #[test]
    fn dns() {
        let ip: std::net::Ipv4Addr = "1.1.1.1".parse().unwrap();
        assert!(dns::mesurer(ip).is_some_and(|ms| ms > 0.0 && ms < 1500.0));
        let cartes = dns::cartes().expect("cartes réseau");
        assert!(!cartes.is_empty());
        let stock = Stockage::ouvrir(std::env::temp_dir().join("fps-cagoule-test-dns"));
        let e = dns::etat(&stock).expect("mesure des DNS");
        assert!(e.mesures.iter().any(|m| m.ms.is_some()));
    }

    #[test]
    fn alimentation_et_nettoyage() {
        // Le mode d'alimentation n'existe pas forcément sur Windows Server : on vérifie seulement que rien ne plante
        let _ = (systeme::mode_alimentation(), systeme::veille_moderne());
        assert!(systeme::demarrage_windows() > 1_600_000_000);
        let categories = nettoyage::analyser();
        assert_eq!(categories.len(), 13);
        let bilan = nettoyage::nettoyer(&["temp".into(), "rapports".into()]);
        assert_eq!(bilan.len(), 2);
        assert!(!programmes::liste().is_empty());
        programmes::applis_windows().expect("liste des applis préinstallées");
    }

    #[test]
    fn priorite_au_lancement() {
        use winreg::enums::HKEY_LOCAL_MACHINE;
        let chemin = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\fpscagouletest.exe\PerfOptions";
        let stock = Stockage::ouvrir(std::env::temp_dir().join("fps-cagoule-test-priorite"));
        stock.donnees.lock().unwrap().profils = vec![Profil { nom: "Test".into(), exes: vec!["FPSCagouleTest.exe".into()], ..Default::default() }];
        jeux::synchroniser_priorites(&stock);
        let lire = || winreg::RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(chemin).and_then(|k| k.get_value::<u32, _>("CpuPriorityClass")).ok();
        assert_eq!(lire(), Some(3));
        stock.donnees.lock().unwrap().profils.clear();
        jeux::synchroniser_priorites(&stock);
        assert_eq!(lire(), None);
        assert!(stock.donnees.lock().unwrap().priorites.is_empty());
        // Pas de carte NVIDIA sur le PC de GitHub : erreur propre, sans plantage
        assert!(nvidia::lire(0x007B_A09E).is_err());
        assert!(nvidia::lire_oc().is_err());
        assert!(nvidia::limite_fps(&["RainbowSix.exe".into()]).is_err());
    }

    #[test]
    fn boutique_steam() {
        // Steam ne répond pas toujours du premier coup au PC de GitHub
        fn patient<T>(f: impl Fn() -> Result<T, String>) -> Result<T, String> {
            (0..3).find_map(|_| f().ok().or_else(|| { std::thread::sleep(std::time::Duration::from_secs(8)); None })).map_or_else(f, Ok)
        }
        let l = patient(|| boutique::chercher("cyberpunk")).expect("recherche Steam");
        let j = l.as_array().and_then(|l| l.iter().find(|j| j["id"] == 1091500)).expect("jeu trouvé");
        assert!(j["image"].as_str().unwrap_or("").starts_with("data:image/jpeg;base64,"), "{j}");
        let j = patient(|| boutique::jeu(1091500)).expect("fiche Steam");
        assert!(j["min"].as_str().unwrap_or("").contains("Graphics") && j["nom"] == "Cyberpunk 2077", "{j}");
        // Aucun résultat : une liste vide, pas une erreur ni un objet
        assert_eq!(patient(|| boutique::chercher("zzqqxxjeuinexistant'\"")).expect("recherche vide"), serde_json::json!([]));
    }

    #[test]
    fn disques_lus_vite() {
        let debut = std::time::Instant::now();
        let l = disques_rapides();
        println!("disques : {l:?} en {:?}", debut.elapsed());
        assert!(l.iter().any(|d| d.lettre == "C:" && d.total > 0) && debut.elapsed().as_secs() < 5);
    }

    #[test]
    fn reglages_dans_les_jeux() {
        use edition::{Changement, Format};
        // Fichier UTF-16 en lecture seule, comme certains joueurs les laissent
        let f = std::env::temp_dir().join("fps-cagoule-test-GameUserSettings.ini");
        if let Ok(m) = std::fs::metadata(&f) {
            let mut p = m.permissions();
            p.set_readonly(false);
            let _ = std::fs::set_permissions(&f, p);
            let _ = std::fs::remove_file(&f);
        }
        std::fs::write(&f, edition::encoder("[ScalabilityGroups]\r\nsg.ShadowQuality=3\r\n", edition::Encodage::Utf16)).unwrap();
        let mut p = std::fs::metadata(&f).unwrap().permissions();
        p.set_readonly(true);
        std::fs::set_permissions(&f, p).unwrap();
        let ch = [Changement { section: Some("ScalabilityGroups"), cle: "sg.ShadowQuality", valeur: "0" }];
        assert_eq!(jeux_config::optimiser_fichier(&f, Format::Ini, &ch).unwrap(), 1);
        let (texte, enc) = edition::decoder(&std::fs::read(&f).unwrap());
        assert_eq!((texte.as_str(), enc), ("[ScalabilityGroups]\r\nsg.ShadowQuality=0\r\n", edition::Encodage::Utf16));
        assert!(std::fs::metadata(&f).unwrap().permissions().readonly());
        // Aucun jeu installé sur le PC de GitHub : la liste se fait sans erreur
        let stock = Stockage::ouvrir(std::env::temp_dir().join("fps-cagoule-test-jeux"));
        assert_eq!(jeux_config::liste(&stock).len(), 11);
    }

    #[test]
    fn benchmark_court() {
        // Valeurs brutes du PC de GitHub (référence des points), relues par la CI
        let c = benchmark::cpu(2.0);
        let r = benchmark::ram(2.0);
        let d = benchmark::disque(256, 2.0).expect("benchmark disque");
        assert!(c.un_coeur > 0.0 && c.tous >= c.un_coeur && r.debit > 0.0 && r.latence > 0.0 && d.lecture > 0.0);
        let brut = serde_json::json!({ "cpu": c, "ram": r, "disque": d });
        std::fs::write(concat!(env!("CARGO_MANIFEST_DIR"), "/target/benchmark.json"), brut.to_string()).unwrap();
    }

    #[test]
    fn jeux_installes() {
        // Faux jeu : l'exe « Shipping » passe en premier, puis le plus gros ; installeurs et anti-triche écartés
        let d = std::env::temp_dir().join("fps-cagoule-test-jeu");
        let _ = std::fs::remove_dir_all(&d);
        let gros = vec![0u8; 3 << 20];
        let moyen = vec![0u8; 2 << 20];
        for (f, contenu) in [
            ("MonJeu.exe", &moyen),
            ("unins000.exe", &gros),
            (r"_CommonRedist\vc_redist.x64.exe", &gros),
            (r"EasyAntiCheat\EasyAntiCheat_EOS_Setup.exe", &gros),
            (r"MonJeu\Binaries\Win64\MonJeu-Win64-Shipping.exe", &moyen),
            ("CrashReporter.exe", &gros),
            ("petit.exe", &vec![0u8; 1000]),
        ] {
            let p = d.join(f);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, contenu).unwrap();
        }
        assert_eq!(bibliotheques::exes_du_jeu(&d), vec!["MonJeu-Win64-Shipping.exe", "MonJeu.exe"]);
        let _ = std::fs::remove_dir_all(&d);
        // Aucun jeu sur le PC de GitHub : la recherche se fait sans erreur
        let _ = bibliotheques::chercher();
    }

    #[test]
    fn bios() {
        let b = bios::infos();
        assert!(b["biosVersion"].is_string() && b["ram"].is_array(), "{b}");
        std::fs::write(concat!(env!("CARGO_MANIFEST_DIR"), "/target/bios.json"), b.to_string()).unwrap();
    }

    #[test]
    fn disques() {
        let r = nettoyage::optimiser_disques().expect("optimisation des disques");
        assert!(r.as_array().is_some_and(|l| !l.is_empty()), "{r}");
    }

    #[test]
    fn pilotes() {
        assert!(pilotes::peripheriques().len() > 10);
        // Pas de carte NVIDIA sur le PC de GitHub : la réponse doit être null, sans erreur
        assert!(pilotes::nvidia().expect("recherche NVIDIA").is_null());
        assert!(pilotes::wu_rechercher().expect("recherche Windows Update").is_array());
    }

    #[test]
    fn jeu_ajoute_a_la_main() {
        let d = std::env::temp_dir().join("fps-cagoule-test-defender");
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        // Un programme de Windows : jamais annoncé comme une menace
        let sain = d.join("bloc-notes.exe");
        std::fs::copy(r"C:\Windows\System32\notepad.exe", &sain).unwrap();
        let r = lancement::analyser_exe(&sain.to_string_lossy()).expect("analyse Defender");
        println!("bloc-notes : {r}");
        assert_ne!(r, "menace");
        // Fichier d'essai standard des antivirus (EICAR, inoffensif) à côté du jeu : jamais annoncé sain
        let essai = ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-", "STANDARD-ANTIVIRUS-TEST", "-FILE!$H+H*"].concat();
        if std::fs::write(d.join("crack.exe"), essai).is_ok() && r == "sain" {
            let r = lancement::analyser_exe(&sain.to_string_lossy()).expect("analyse Defender");
            println!("avec le fichier d'essai : {r}");
            // Réponse brute de Defender, pour vérifier comment elle est lue
            println!("{}", ps::executer(&format!("& (Get-ChildItem \"$env:ProgramData\\Microsoft\\Windows Defender\\Platform\\*\\MpCmdRun.exe\" | Select-Object -Last 1).FullName -Scan -ScanType 3 -File {} -DisableRemediation | Out-String; \"code $LASTEXITCODE\"", ps::chaine(&d.join("crack.exe").to_string_lossy()))).unwrap_or_else(|e| e));
            assert_ne!(r, "sain");
        }
        let _ = std::fs::remove_dir_all(&d);
        assert!(lancement::analyser_exe(r"C:\nexiste\pas.exe").is_err());
    }

    #[test]
    fn releve_de_latence() {
        // Tout le bureau pendant 4 secondes : l'en-tête de PresentMon doit être compris, même si peu d'images passent
        let outil = std::path::Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../resources/PresentMon.exe"));
        assert!(outil.exists(), "PresentMon absent");
        let l = fps::relever_latence(outil, None, 4);
        println!("LECTURE latence : en-tête {}, travail {}, {} images", l.entete_lu(), l.travail_lu(), l.images());
        assert!(!l.entete_lu() || l.travail_lu());
        // Et le programme d'aide s'arrête bien tout seul
        // (Windows le liste encore un instant après sa fermeture)
        let parti = || systeme::processus().iter().all(|p| !p.nom.eq_ignore_ascii_case("PresentMon.exe"));
        assert!((0..50).any(|_| parti() || { std::thread::sleep(std::time::Duration::from_millis(200)); false }));
    }

    #[test]
    fn mesures_en_direct() {
        let _ = pc_direct();
        std::thread::sleep(std::time::Duration::from_millis(1200));
        let m = serde_json::to_value(pc_direct()).unwrap();
        println!("mesures : {m}");
        let disques = serde_json::to_value(place_des_jeux(&[], &[])).unwrap();
        println!("disques : {disques}");
        assert!(disques.as_array().is_some_and(|l| !l.is_empty()));
    }

    #[test]
    fn lecture_des_optimisations() {
        let dossier = std::env::temp_dir().join("fps-cagoule-test");
        let stock = Stockage::ouvrir(dossier);
        let liste = tweaks::liste(&stock);
        assert_eq!(liste.len(), serde_json::from_str::<Vec<serde_json::Value>>(include_str!("tweaks.json")).unwrap().len());
        // Pas de carte AMD sur le PC de GitHub : réglages AMD indisponibles, sans erreur
        assert!(liste.iter().filter(|t| t.tweak.special.as_deref() == Some("amd")).all(|t| !t.disponible));
        assert!(amd::avec(|s| Ok(s.nom())).is_err());
        let _ = gpu::principale();
        assert_eq!(gpu::decrire("NVIDIA GeForce RTX 3060", r"pci\ven_10de&dev_2503").fabricant, "nvidia");
        let rx = gpu::decrire("AMD Radeon RX 7800 XT", r"pci\ven_1002&dev_747e");
        assert!(rx.fabricant == "amd" && rx.dediee);
        assert!(!gpu::decrire("AMD Radeon(TM) Graphics", r"pci\ven_1002&dev_1638").dediee);
        assert!(gpu::decrire("Intel(R) Arc(TM) A770 Graphics", r"pci\ven_8086&dev_56a0").dediee);
        // Services : présents sur le PC de GitHub ou proprement indisponibles
        let services: Vec<_> = liste.iter().filter(|t| t.tweak.special.as_deref() == Some("service")).collect();
        assert_eq!(services.len(), 11);
        assert!(services.iter().any(|t| t.disponible), "aucun service trouvé");
        assert!(liste.iter().any(|t| t.tweak.categorie == "reseau"));
    }
}
