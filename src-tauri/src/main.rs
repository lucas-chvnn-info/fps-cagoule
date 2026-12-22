// FPS Cagoule : analyse, optimisation et boost par jeu pour Windows 11.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod amd;
mod audio;
mod benchmark;
mod bestof;
mod bibliotheques;
mod bios;
mod capteurs;
mod clips;
mod config;
mod demarrage;
mod discord;
mod degats_r6;
mod dns;
mod edition;
mod ecrans;
mod espace;
mod fenetres;
mod fps;
mod gadgets_r6;
mod gpu;
mod images;
mod lancement;
mod jeux;
mod jeux_config;
mod nettoyage;
mod nvidia;
mod liens;
mod partage;
mod pilotes;
mod maj;
mod programmes;
mod ps;
mod raccourci;
mod rampe;
mod lieux_r6;
mod limites;
mod mesures;
mod replays_r6;
mod rencontres;
mod reseau;
mod stats;
mod steam_comptes;
mod systeme;
mod tweaks;
mod ubisoft;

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
fn analyser() -> Res<serde_json::Value> {
    let mut a = ps::json(include_str!("analyse.ps1"))?;
    if let (Some(o), Some((nombre, pompe))) = (a.as_object_mut(), mesures::ventilos()) {
        o.insert("ventilos".into(), serde_json::json!({ "nombre": nombre, "pompe": pompe }));
    }
    Ok(a)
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
    /// Carte graphique trop chaude pendant la dernière partie (montré une fois)
    alerte_temp: Option<config::AlerteTemp>,
    /// Statut Discord possible (application Discord configurée)
    discord: bool,
}

#[tauri::command]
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
    bios::infos()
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

#[tauri::command(async)]
fn comptes_steam() -> Vec<steam_comptes::CompteSteam> {
    steam_comptes::comptes()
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
#[tauri::command]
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

#[tauri::command(async)]
fn tweaks_appliquer(app: AppHandle, ids: Vec<String>, restauration: bool) -> (Option<String>, Vec<tweaks::Resultat>) {
    let point = restauration.then(|| match tweaks::point_restauration() {
        Ok(r) if r == "recent" => "Point de restauration déjà créé il y a moins de 24 h : il reste valable".to_string(),
        Ok(_) => "Point de restauration Windows créé".to_string(),
        Err(e) => e,
    });
    (point, tweaks::appliquer(&etat(&app).stock, &ids))
}

#[tauri::command(async)]
fn tweaks_annuler(app: AppHandle, ids: Vec<String>) -> Vec<tweaks::Resultat> {
    tweaks::annuler(&etat(&app).stock, &ids)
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

/// Place prise par les jeux et les clips sur chaque disque du PC
#[tauri::command(async)]
fn espace_disques(app: AppHandle) -> Vec<espace::Disque> {
    let stock = &etat(&app).stock;
    let jeux = bibliotheques::sources(false).into_iter().map(|j| (j.nom, j.dossier)).collect();
    espace::disques(jeux, &clips::dossiers_clips(stock))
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
fn applis_windows() -> Res<Vec<programmes::AppliWindows>> {
    programmes::applis_windows()
}

#[tauri::command(async)]
fn applis_windows_supprimer(paquets: Vec<String>) -> Res<serde_json::Value> {
    programmes::supprimer_applis(&paquets)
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
    e.stock.donnees.lock().unwrap().oc = Some(reglage);
    e.stock.sauver();
    Ok(())
}

#[tauri::command(async)]
fn oc_defaut(app: AppHandle) -> Res<()> {
    nvidia::remettre_par_defaut()?;
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().oc = None;
    e.stock.sauver();
    Ok(())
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

#[tauri::command]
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

#[tauri::command]
fn programme_desinstaller(id: String) -> Res<()> {
    programmes::desinstaller(&id)
}

#[tauri::command]
fn redemarrer_pc(app: AppHandle) -> Res<()> {
    // Le plan d'alimentation d'avant la partie est remis avant l'arrêt
    jeux::terminer(&app, &etat(&app));
    systeme::redemarrer()
}

#[tauri::command]
fn demarrage_liste() -> Vec<demarrage::Programme> {
    demarrage::liste()
}

#[tauri::command]
fn demarrage_changer(source: String, nom: String, actif: bool) -> Res<()> {
    demarrage::changer(&source, &nom, actif)
}

#[tauri::command]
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

#[tauri::command]
fn profils_defaut() -> Vec<Profil> {
    config::profils_par_defaut()
}

#[tauri::command]
fn reglages_get(app: AppHandle) -> Reglages {
    etat(&app).stock.donnees.lock().unwrap().reglages.clone()
}

#[tauri::command]
fn reglages_set(app: AppHandle, reglages: Reglages) {
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().reglages = reglages;
    e.stock.sauver();
    jeux::synchroniser_priorites(&e.stock);
    appliquer_touche(&e);
}

/// Enregistre la touche des clips auprès de Windows (ou la retire si les clips sont coupés). Faux si elle est déjà prise.
fn appliquer_touche(e: &Etat) -> bool {
    let (actif, touche) = {
        let d = e.stock.donnees.lock().unwrap();
        (d.reglages.clips, d.reglages.clips_touche.clone())
    };
    let r = e.raccourci.lock().unwrap();
    let Some(r) = r.as_ref() else { return false };
    r.changer(touche.modificateurs, if actif { touche.vk } else { 0 })
}

#[derive(Serialize)]
struct EtatClips {
    installe: bool,
    dossier: String,
    /// Le dossier choisi est joignable (serveur allumé…)
    accessible: bool,
    /// Dossier choisi par l'utilisateur (sinon Vidéos\FPS Cagoule)
    personnalise: bool,
    /// Une partie est enregistrée en ce moment
    enregistrement: bool,
    /// Partie en cours mais enregistrement impossible : pourquoi
    probleme: Option<String>,
    /// Pendant l'enregistrement : « carte graphique » ou « processeur »
    encodeur: Option<String>,
    /// Clips auto de R6 impossibles pendant cette partie : pourquoi
    alerte_replays: Option<String>,
}

#[tauri::command]
fn clips_etat(app: AppHandle) -> EtatClips {
    let e = etat(&app);
    let (enregistrement, probleme, encodeur) = e.session.lock().unwrap().as_ref().map_or((false, None, None), |s| {
        let encodeur = s.enregistreur.as_ref().map(|r| if r.encodeur == clips::Encodeur::Logiciel { "processeur" } else { "carte graphique" }.to_string());
        (s.enregistreur.is_some(), s.clips_erreur.clone(), encodeur)
    });
    let dossier = clips::dossier_clips(&e.stock);
    EtatClips {
        installe: clips::installe(&e.stock),
        accessible: clips::accessible(&dossier),
        personnalise: dossier != clips::dossier_defaut(),
        dossier: dossier.to_string_lossy().into(),
        enregistrement,
        probleme,
        encodeur,
        alerte_replays: jeux::alerte_replays(&e),
    }
}

/// Autorise l'interface à lire les vidéos des dossiers des clips (lecteur de l'éditeur)
fn autoriser_dossiers_clips(app: &AppHandle) {
    let e = etat(app);
    for d in clips::dossiers_clips(&e.stock) {
        let _ = app.asset_protocol_scope().allow_directory(&d, true);
    }
    // Miniatures de la galerie, lues comme des images
    let _ = app.asset_protocol_scope().allow_directory(clips::miniatures(&e.stock), false);
}

/// Dégâts des manches de la dernière partie de R6, dans l'ordre (lus par la fenêtre de fin de manche)
#[tauri::command]
fn degats_manches(app: AppHandle) -> DegatsPartie {
    let e = etat(&app);
    let mut manches: Vec<degats_r6::Bilan> = {
        let liste = e.degats.lock().unwrap();
        match liste.last() {
            Some(derniere) => liste.iter().filter(|b| b.partie == derniere.partie).cloned().collect(),
            None => vec![],
        }
    };
    manches.sort_by_key(|b| b.manche);
    // Lobby d'une partie plus récente que les manches lues (début de partie) : il remplace la partie précédente.
    // Les noms de dossier « Match-AAAA-MM-JJ_HH-MM-SS… » se comparent dans l'ordre du temps.
    let lobby = e.lobby.lock().unwrap().clone().filter(|l| manches.last().is_none_or(|b| l.partie > b.partie));
    if lobby.is_some() {
        manches.clear();
    }
    // Joueurs de la partie : (pseudo, profil, lien avec toi)
    let mut joueurs: Vec<(String, String, u8)> = Vec::new();
    let moi = lobby.as_ref().map_or_else(|| manches.last().and_then(|b| b.moi.clone()), |l| l.moi.clone());
    let liste: Vec<(String, String, u8)> = match &lobby {
        Some(l) => l.joueurs.iter().map(|j| (j.pseudo.clone(), j.profil.clone(), j.lien)).collect(),
        None => manches.iter().flat_map(|b| &b.joueurs).map(|j| (j.pseudo.clone(), j.profil.clone(), j.lien)).collect(),
    };
    for j in liste {
        if !joueurs.iter().any(|x| x.0 == j.0) {
            joueurs.push(j);
        }
    }
    // Rencontres, vues du compte qui joue, par pseudo
    let cle_de = |j: &(String, String, u8)| rencontres::cle(&j.1, &j.0);
    let mien = joueurs.iter().find(|j| j.2 == 5 || moi.as_ref() == Some(&j.0)).map(cle_de).unwrap_or_default();
    let cles: Vec<String> = joueurs.iter().map(cle_de).collect();
    let partie = lobby.as_ref().map_or_else(|| manches.last().map(|b| b.partie.clone()).unwrap_or_default(), |l| l.partie.clone());
    let resume = e.rencontres.lock().unwrap().resume(&partie, &mien, &cles);
    let pseudo_de = |c: &str| joueurs.iter().find(|j| cle_de(j) == c).map(|j| j.0.clone()).unwrap_or_default();
    let rencontres = resume
        .into_iter()
        .map(|(c, mut r)| {
            r.ensemble = r.ensemble.into_iter().map(|(k, n)| (pseudo_de(&k), n)).collect();
            (pseudo_de(&c), r)
        })
        .collect();
    // Stats Ubisoft (déjà en cache ; les manquantes sont demandées en arrière-plan)
    let ubisoft_connecte = e.stock.donnees.lock().unwrap().reglages.tracker_r6;
    let mut ubisoft = std::collections::HashMap::new();
    if ubisoft_connecte {
        jeux::rafraichir_ubisoft(&app, joueurs.iter().map(|j| (j.1.clone(), j.0.clone())).collect());
        let cache = e.ubisoft.lock().unwrap();
        for (pseudo, p, _) in &joueurs {
            if let Some((_, s)) = cache.get(&p.to_lowercase()) {
                ubisoft.insert(pseudo.clone(), s.clone());
            }
        }
    }
    DegatsPartie { manches, lobby, rencontres, ubisoft, ubisoft_connecte }
}

/// Page Rainbow Six : tes comptes (d'après tes replays)
#[tauri::command]
fn r6_comptes(app: AppHandle) -> Vec<rencontres::Compte> {
    etat(&app).rencontres.lock().unwrap().comptes()
}

/// Parties d'un profil dans ton historique (les tiennes, ou celles où tu l'as croisé)
#[tauri::command]
fn r6_parties(app: AppHandle, profil: String) -> Vec<rencontres::PartieVue> {
    etat(&app).rencontres.lock().unwrap().parties_de(&profil, 30)
}

/// Tes stats par map, opérateur et camp, pour un de tes comptes
#[tauri::command]
fn r6_bilan(app: AppHandle, profil: String) -> rencontres::BilanCompte {
    etat(&app).rencontres.lock().unwrap().bilan_compte(&profil)
}

/// Lieux de tes kills et morts, manche par manche, pour un de tes comptes
#[tauri::command(async)]
fn r6_lieux(app: AppHandle, profil: String) -> Vec<lieux_r6::MancheLieux> {
    let profil = profil.to_lowercase();
    etat(&app).lieux.lock().unwrap().manches.iter().filter(|m| m.profil == profil && (!m.lieux.is_empty() || m.faits.is_some())).cloned().collect()
}

/// Lit les replays encore sur le PC pour compléter la carte de chaleur ; renvoie le nombre de manches ajoutées
#[tauri::command(async)]
fn r6_lieux_relire(app: AppHandle) -> usize {
    let app2 = app.clone();
    jeux::relire_lieux(&etat(&app), move |fait, total| {
        let _ = app2.emit("r6_lieux", (fait, total));
    })
}

/// Tes parties de R6 depuis une date (bilan de la dernière session, à l'accueil)
#[tauri::command]
fn r6_session(app: AppHandle, depuis_ms: u64) -> Vec<rencontres::PartieVue> {
    etat(&app).rencontres.lock().unwrap().parties_depuis(depuis_ms)
}

/// Parties dont les replays sont encore sur le PC (noms de leurs dossiers)
#[tauri::command(async)]
fn r6_replays(app: AppHandle) -> Vec<String> {
    let dossiers = jeux::dossiers_replays_r6(&etat(&app));
    let noms = dossiers.iter().filter_map(|d| std::fs::read_dir(d).ok()).flat_map(|l| l.flatten()).filter(|e| e.path().is_dir());
    noms.map(|e| e.file_name().to_string_lossy().to_string()).filter(|n| n.starts_with("Match-")).collect()
}

/// Manches d'une partie dont le replay est encore sur le PC (à revoir en 3D)
#[tauri::command(async)]
fn r6_manches(app: AppHandle, partie: String) -> Vec<u32> {
    replays_r6::manches_de(&jeux::dossiers_replays_r6(&etat(&app)), &partie).into_iter().map(|x| x.0).collect()
}

#[tauri::command(async)]
fn r6_vue(app: AppHandle, partie: String, manche: u32) -> Res<degats_r6::Vue> {
    jeux::vue_manche(&etat(&app), &partie, manche)
}

/// Sauvegarde des réglages : `id` = empreinte du code (64 hex), `donnees` = réglages chiffrés dans l'interface (base64)
#[tauri::command(async)]
fn sauvegarde_envoyer(app: AppHandle, id: String, donnees: String) -> Res<serde_json::Value> {
    if id.len() != 64 || !id.bytes().all(|o| o.is_ascii_hexdigit()) || donnees.len() > 200_000 || !donnees.bytes().all(|o| o.is_ascii_alphanumeric() || b"+/=".contains(&o)) {
        return Err("Sauvegarde invalide.".into());
    }
    let base = etat(&app).stock.donnees.lock().unwrap().reglages.tracker_serveur.clone();
    ubisoft::serveur_envoyer(&base, &format!("/v1/sauvegarde?id={id}"), &donnees)
}

/// Versions gardées sur le serveur pour cet `id` : [{ quand, donnees }], la plus récente d'abord
#[tauri::command(async)]
fn sauvegarde_lire(app: AppHandle, id: String) -> Res<serde_json::Value> {
    if id.len() != 64 || !id.bytes().all(|o| o.is_ascii_hexdigit()) {
        return Err("Code invalide.".into());
    }
    let base = etat(&app).stock.donnees.lock().unwrap().reglages.tracker_serveur.clone();
    ubisoft::serveur(&base, &format!("/v1/sauvegarde?id={id}"))
}

/// Tes coéquipiers réguliers (3 parties au moins) et ton taux de victoire avec chacun
#[tauri::command]
fn r6_duos(app: AppHandle) -> rencontres::Duos {
    etat(&app).rencontres.lock().unwrap().duos(3)
}

/// Stats Ubisoft de profils (cache de 20 min) ; None = rien reçu (nom caché…)
#[tauri::command(async)]
fn r6_stats(app: AppHandle, joueurs: Vec<(String, String)>) -> Res<std::collections::HashMap<String, Option<ubisoft::StatsUbi>>> {
    jeux::stats_ubisoft(&etat(&app), &joueurs)
}

/// Saisons d'un profil : celles du serveur (vues par tous les utilisateurs) et celles gardées sur ce PC
#[tauri::command(async)]
fn r6_saisons(app: AppHandle, profil: String) -> Vec<ubisoft::StatsUbi> {
    let e = etat(&app);
    let serveur = {
        let r = &e.stock.donnees.lock().unwrap().reglages;
        r.tracker_r6.then(|| r.tracker_serveur.clone())
    };
    let mut toutes: std::collections::BTreeMap<u32, ubisoft::StatsUbi> = ubisoft::saisons(e.stock.dossier(), &profil).into_iter().map(|s| (s.saison, s)).collect();
    if let Some(base) = serveur {
        for s in ubisoft::saisons_serveur(&base, &profil) {
            toutes.entry(s.saison).or_insert(s);
        }
    }
    toutes.into_values().rev().collect()
}

/// Recherche d'un compte Ubisoft par pseudo (compte perso, sinon serveur FPS Cagoule)
#[tauri::command(async)]
fn r6_chercher(app: AppHandle, pseudo: String) -> Res<Vec<(String, String)>> {
    let e = etat(&app);
    let (actif, perso, serveur) = {
        let r = &e.stock.donnees.lock().unwrap().reglages;
        (r.tracker_r6, r.ubisoft_pseudo.is_some(), r.tracker_serveur.clone())
    };
    if !actif {
        return Err("Le tracker est désactivé.".into());
    }
    if perso {
        ubisoft::chercher(&pseudo)
    } else {
        ubisoft::chercher_serveur(&serveur, &pseudo)
    }
}

/// Connexion du compte Ubisoft des rangs : renvoie son pseudo
#[tauri::command(async)]
fn ubisoft_connecter(app: AppHandle, email: String, mot_de_passe: String) -> Res<String> {
    let pseudo = ubisoft::connecter(&email, &mot_de_passe)?;
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().reglages.ubisoft_pseudo = Some(if pseudo.is_empty() { "Compte Ubisoft".into() } else { pseudo.clone() });
    e.stock.sauver();
    e.ubisoft.lock().unwrap().clear();
    Ok(pseudo)
}

#[tauri::command(async)]
fn ubisoft_deconnecter(app: AppHandle) {
    ubisoft::deconnecter();
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().reglages.ubisoft_pseudo = None;
    e.stock.sauver();
    e.ubisoft.lock().unwrap().clear();
}

#[derive(serde::Serialize, Default)]
struct DegatsPartie {
    manches: Vec<degats_r6::Bilan>,
    /// Début d'une nouvelle partie : ses joueurs, avant la fin de la première manche
    lobby: Option<degats_r6::Lobby>,
    /// Pseudo → contre / avec / autres comptes / joueurs du lobby déjà vus dans sa même équipe
    rencontres: std::collections::HashMap<String, rencontres::Resume>,
    /// Pseudo → stats Ubisoft (null = demandées, rien reçu : nom caché…) ; absent = pas encore arrivées
    ubisoft: std::collections::HashMap<String, Option<ubisoft::StatsUbi>>,
    ubisoft_connecte: bool,
}

/// La fenêtre des dégâts reste ouverte plus longtemps (clic sur une de ses pages)
#[tauri::command]
fn degats_garder(app: AppHandle) {
    fenetres::garder_degats(&app);
}

/// Fenêtre Windows de choix d'un dossier (le chemin choisi est seulement renvoyé, pas encore gardé)
#[tauri::command(async)]
fn clips_parcourir(app: AppHandle) -> Option<String> {
    let fenetre = app.get_webview_window("main").and_then(|f| f.hwnd().ok()).map_or(0, |h| h.0 as isize);
    clips::choisir_dossier(fenetre)
}

/// Dossier des clips (None = Vidéos\FPS Cagoule). Z:\… devient \\serveur\partage\… (lecteurs réseau invisibles
/// pour une appli administrateur). Avec identifiant/mot de passe : connexion au serveur avant l'essai.
/// Renvoie le chemin gardé. Erreur commençant par « connexion: » = le serveur demande un identifiant.
#[tauri::command(async)]
fn clips_dossier_regler(app: AppHandle, dossier: Option<String>, identifiant: Option<String>, mot_de_passe: Option<String>) -> Res<Option<String>> {
    let dossier = dossier.map(|d| partage::resoudre(d.trim()));
    if let Some(d) = &dossier {
        if partage::lecteur_inconnu(d) {
            return Err("FPS Cagoule ne voit pas ce lecteur. Tape plutôt le chemin du serveur, par exemple \\\\192.168.1.204\\fichiers\\Clips".into());
        }
        let reseau = partage::racine(d).is_some();
        if let (true, Some(id)) = (reseau, identifiant.as_deref().filter(|i| !i.trim().is_empty())) {
            partage::connecter(d, id.trim(), mot_de_passe.as_deref().unwrap_or(""))?;
        }
        if let Err(e) = clips::essai_ecriture(std::path::Path::new(d)) {
            return Err(match (reseau, e.raw_os_error()) {
                (true, Some(53 | 67 | 1231 | 1222)) => "Serveur injoignable : vérifie qu'il est allumé et le chemin.".into(),
                (true, _) if identifiant.is_none() => format!("connexion:{d}"),
                (true, _) => "Connecté au serveur, mais ce compte n'a pas le droit d'écrire dans ce dossier.".into(),
                _ => "Impossible d'écrire dans ce dossier. Choisis-en un autre.".into(),
            });
        }
    }
    let e = etat(&app);
    e.stock.donnees.lock().unwrap().reglages.clips_dossier = dossier.clone();
    e.stock.sauver();
    autoriser_dossiers_clips(&app);
    Ok(dossier)
}

/// Règle le partage : dossier publié par le site (vérifié en écriture) et adresse publique. Vides = partage coupé.
#[tauri::command(async)]
fn partage_regler(app: AppHandle, dossier: Option<String>, url: Option<String>, discord: Option<String>) -> Res<(Option<String>, Option<String>, Option<String>)> {
    let dossier = dossier.map(|d| partage::resoudre(d.trim())).filter(|d| !d.is_empty());
    let url = url.map(|u| u.trim().trim_end_matches('/').to_string()).filter(|u| !u.is_empty());
    let discord = discord.map(|w| w.trim().to_string()).filter(|w| !w.is_empty());
    if discord.as_deref().is_some_and(|w| !liens::webhook_valide(w)) {
        return Err("Ce n'est pas une adresse de webhook Discord (elle commence par https://discord.com/api/webhooks/).".into());
    }
    if let (Some(d), Some(u)) = (&dossier, &url) {
        if !(u.starts_with("https://") || u.starts_with("http://")) {
            return Err("L'adresse du site doit commencer par https://".into());
        }
        if clips::essai_ecriture(std::path::Path::new(d)).is_err() {
            return Err("Impossible d'écrire dans ce dossier de partage.".into());
        }
    } else if dossier.is_some() != url.is_some() {
        return Err("Il faut le dossier et l'adresse du site.".into());
    }
    let e = etat(&app);
    {
        let mut d = e.stock.donnees.lock().unwrap();
        d.reglages.partage_dossier = dossier.clone();
        d.reglages.partage_url = url.clone();
        d.reglages.partage_discord = discord.clone();
    }
    e.stock.sauver();
    Ok((dossier, url, discord))
}

/// Partage le clip par un lien (copié dans le dossier publié) ; renvoie le lien
#[tauri::command(async)]
fn clips_partager(app: AppHandle, chemin: String, titre: String) -> Res<liens::Partage> {
    let app2 = app.clone();
    liens::partager(&etat(&app).stock, &chemin, &titre, move |fraction| {
        let _ = app2.emit("partage_progression", ProgressionExport { fraction });
    })
}

/// Reposte un clip déjà partagé dans le salon Discord
#[tauri::command(async)]
fn clips_poster_discord(app: AppHandle, chemin: String, titre: String) -> Res<()> {
    liens::reposter(&etat(&app).stock, &chemin, &titre)
}

/// Ouvre le journal des clips (Bloc-notes)
#[tauri::command(async)]
fn clips_journal(app: AppHandle) -> Res<()> {
    let f = etat(&app).stock.dossier().join("journal-clips.txt");
    if !f.is_file() {
        clips::noter(&etat(&app).stock, "Journal ouvert (rien à signaler pour l'instant)");
    }
    lancement::ouvrir(&f.to_string_lossy(), "", None)
}

/// Retire le clip du web
#[tauri::command(async)]
fn clips_ne_plus_partager(app: AppHandle, chemin: String) -> Res<()> {
    liens::retirer(&etat(&app).stock, &chemin)
}

#[derive(Serialize, Clone)]
struct ProgressionExport {
    fraction: f64,
}

/// Exporte le montage d'un clip (passages gardés, en secondes)
#[tauri::command(async)]
fn clips_exporter(app: AppHandle, chemin: String, morceaux: Vec<(f64, f64)>, remplacer: Option<bool>, volumes: Option<Vec<f64>>) -> Res<String> {
    let e = etat(&app);
    let app2 = app.clone();
    let sortie = clips::exporter(&e.stock, &chemin, &morceaux, remplacer.unwrap_or(false), volumes.as_deref(), move |fraction| {
        let _ = app2.emit("clips_export", ProgressionExport { fraction });
    })?;
    Ok(sortie.to_string_lossy().into())
}

/// Best of des plus belles actions, choisies par l'interface d'après les repères des clips
#[tauri::command(async)]
fn clips_bestof(app: AppHandle, moments: Vec<bestof::Moment>, vertical: bool, nom: String) -> Res<String> {
    let e = etat(&app);
    let app2 = app.clone();
    let sortie = clips::bestof(&e.stock, &moments, vertical, &nom, move |fraction| {
        let _ = app2.emit("clips_bestof", ProgressionExport { fraction });
    })?;
    Ok(sortie.to_string_lossy().into())
}

#[tauri::command]
fn clips_bestof_arreter() {
    clips::ARRET_BESTOF.store(true, std::sync::atomic::Ordering::Relaxed);
}

#[derive(Serialize)]
struct PistesClip {
    titres: Vec<String>,
    fichiers: Vec<String>,
    volumes: Vec<f64>,
}

/// Sons séparés d'un clip (jeu, Discord, micro), à écouter dans l'éditeur avec chacun son volume
#[tauri::command(async)]
fn clips_pistes(app: AppHandle, chemin: String) -> Res<PistesClip> {
    let e = etat(&app);
    let (titres, fichiers, volumes) = clips::extraire_pistes(&e.stock, &chemin)?;
    if let Some(d) = fichiers.first().and_then(|f| f.parent()) {
        let _ = app.asset_protocol_scope().allow_directory(d, false);
    }
    Ok(PistesClip { titres, fichiers: fichiers.iter().map(|f| f.to_string_lossy().into()).collect(), volumes })
}

#[derive(Serialize, Clone)]
struct ProgressionInstallation {
    recu: u64,
    total: u64,
}

#[tauri::command(async)]
fn clips_installer(app: AppHandle) -> Res<()> {
    let e = etat(&app);
    let app2 = app.clone();
    clips::installer(&e.stock, move |recu, total| {
        let _ = app2.emit("clips_installation", ProgressionInstallation { recu, total });
    })
}

/// Active ou coupe les clips, avec la touche choisie
#[tauri::command(async)]
fn clips_regler(app: AppHandle, actif: bool, duree_s: u32, touche: config::Touche) -> Res<()> {
    if touche.modificateurs == 0 && !raccourci::seule_permise(touche.vk) {
        return Err("Choisis une touche F1 à F12, ou une touche avec Ctrl, Alt ou Maj : une lettre seule bloquerait ta frappe.".into());
    }
    let e = etat(&app);
    let ancien = {
        let mut d = e.stock.donnees.lock().unwrap();
        let ancien = (d.reglages.clips, d.reglages.clips_duree_s, d.reglages.clips_touche.clone());
        d.reglages.clips = actif;
        d.reglages.clips_duree_s = duree_s.clamp(10, 180);
        d.reglages.clips_touche = touche;
        ancien
    };
    if !appliquer_touche(&e) {
        // Touche déjà prise par une autre appli : on remet l'ancienne
        {
            let mut d = e.stock.donnees.lock().unwrap();
            (d.reglages.clips, d.reglages.clips_duree_s, d.reglages.clips_touche) = ancien;
        }
        appliquer_touche(&e);
        return Err("Cette touche est déjà utilisée par une autre appli (Discord, la Game Bar…). Choisis-en une autre.".into());
    }
    e.stock.sauver();
    Ok(())
}

/// Clips restés dans Vidéos\\FPS Cagoule alors qu'un dossier serveur est choisi : (nombre, octets)
#[tauri::command(async)]
fn clips_locaux(app: AppHandle) -> (usize, u64) {
    clips::locaux(&etat(&app).stock)
}

/// Envoie ces clips dans le dossier choisi (serveur) ; renvoie le nombre de clips envoyés
#[tauri::command(async)]
fn clips_envoyer_locaux(app: AppHandle) -> Res<usize> {
    if etat(&app).session.lock().unwrap().is_some() {
        return Err("Pas pendant une partie : réessaie après.".into());
    }
    clips::envoyer_locaux(&etat(&app).stock)
}

#[tauri::command(async)]
fn clips_liste(app: AppHandle) -> Vec<clips::Clip> {
    let app2 = app.clone();
    clips::liste(&etat(&app).stock, move || {
        let _ = app2.emit("clips_miniatures", ());
    })
}

#[tauri::command(async)]
fn clips_ouvrir(app: AppHandle, chemin: Option<String>) -> Res<()> {
    match chemin {
        Some(c) => lancement::ouvrir(&clips::clip_valide(&etat(&app).stock, &c)?.to_string_lossy(), "", None),
        None => {
            let d = clips::dossier_clips(&etat(&app).stock);
            let _ = std::fs::create_dir_all(&d);
            lancement::ouvrir(&d.to_string_lossy(), "", None)
        }
    }
}

/// Fiche R6 d'un clip (manche, kills, opérateurs, dégâts), None pour un clip sans fiche
#[tauri::command(async)]
fn clips_fiche_r6(app: AppHandle, chemin: String) -> Option<serde_json::Value> {
    clips::fiche_r6(&etat(&app).stock, std::path::Path::new(&chemin))
}

/// La manche d'un clip en 3D : rangée avec lui, sinon relue dans son replay s'il est encore là
#[tauri::command(async)]
fn clips_vue_r6(app: AppHandle, chemin: String) -> Option<serde_json::Value> {
    let e = etat(&app);
    let clip = std::path::Path::new(&chemin);
    if let Some(v) = clips::vue_r6(&e.stock, clip) {
        return Some(v);
    }
    let f = clips::fiche_r6(&e.stock, clip)?;
    let v = jeux::vue_manche(&e, f["bilan"]["partie"].as_str()?, f["manche"].as_u64()? as u32).ok()?;
    clips::ecrire_vue_r6(&e.stock, clip, &v);
    serde_json::to_value(v).ok()
}

/// Met ou enlève le cœur d'un clip
#[tauri::command(async)]
fn clips_favori(app: AppHandle, chemin: String, favori: bool) -> Res<()> {
    let e = etat(&app);
    // Validé, mais rangé sous le chemin de la liste (celui que la galerie compare)
    clips::clip_valide(&e.stock, &chemin)?;
    clips::marquer_favori(&e.stock, std::path::Path::new(&chemin), favori);
    Ok(())
}

#[tauri::command(async)]
fn clips_supprimer(app: AppHandle, chemin: String) -> Res<()> {
    // Un clip supprimé ne reste pas en ligne
    let _ = liens::retirer(&etat(&app).stock, &chemin);
    clips::supprimer(&etat(&app).stock, &chemin)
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
    /// Optimisations conseillées actives / disponibles (les « max » et « choix » à part, elles sont facultatives)
    optimisations: usize,
    optimisations_dispo: usize,
}

/// Santé du PC pour le tableau de bord : tout en lectures rapides (pas de réseau), appelée seulement quand il est affiché
#[tauri::command(async)]
fn sante_pc(app: AppHandle) -> SantePc {
    let (disque_libre, disque_total) = systeme::disque_systeme();
    let liste = tweaks::liste(&etat(&app).stock);
    let conseilles: Vec<_> = liste.iter().filter(|t| t.disponible && t.tweak.niveau == "recommande").collect();
    SantePc {
        disque_libre,
        disque_total,
        allume_depuis_s: systeme::allume_depuis(),
        memoire_totale: systeme::memoire_totale(),
        memoire_libre: systeme::memoire_libre(),
        temp_gpu: temperature_gpu(),
        optimisations: conseilles.iter().filter(|t| t.actif).count(),
        optimisations_dispo: conseilles.len(),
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

/// Le PC en 3D n'est plus affiché : compteurs et bibliothèques de mesure refermés
#[tauri::command(async)]
fn pc_direct_fin() {
    mesures::fermer();
}

#[derive(Serialize)]
struct Conso {
    app_mo: f64,
    interface_mo: f64,
    presentmon_mo: f64,
    /// Enregistreur des clips (FFmpeg et captures du son), compté à part : il ne tourne que si les clips sont activés
    clips_mo: f64,
    cpu: f64,
}

/// Consommation de FPS Cagoule elle-même, pour que l'utilisateur puisse la vérifier.
#[tauri::command]
fn conso() -> Conso {
    let moi = std::process::id();
    let procs = systeme::processus();
    // Descendants : processus WebView2 de l'interface et PresentMon
    let mut famille = vec![moi];
    let mut i = 0;
    while i < famille.len() {
        let parent = famille[i];
        famille.extend(procs.iter().filter(|p| p.parent == parent && p.pid != parent).map(|p| p.pid));
        i += 1;
    }
    let mut c = Conso { app_mo: 0.0, interface_mo: 0.0, presentmon_mo: 0.0, clips_mo: 0.0, cpu: systeme::cpu_app() };
    for pid in famille {
        let mo = systeme::memoire(pid) as f64 / 1048576.0;
        let nom = procs.iter().find(|p| p.pid == pid).map(|p| p.nom.to_lowercase()).unwrap_or_default();
        if pid == moi {
            c.app_mo += mo;
        } else if nom.starts_with("presentmon") {
            c.presentmon_mo += mo;
        } else if nom.starts_with("ffmpeg") || nom == "fps-cagoule.exe" {
            // FFmpeg, et l'app relancée en capteur du son (Discord, micro)
            c.clips_mo += mo;
        } else {
            c.interface_mo += mo;
        }
    }
    c
}

#[tauri::command]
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

#[tauri::command]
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

#[tauri::command(async)]
fn reseau_cartes() -> Res<serde_json::Value> {
    reseau::cartes()
}

#[tauri::command(async)]
fn peripheriques() -> Res<serde_json::Value> {
    pilotes::peripheriques()
}

#[tauri::command]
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

#[tauri::command]
fn pilote_nvidia_progression() -> Option<pilotes::Telechargement> {
    pilotes::progression()
}

#[tauri::command]
fn pilote_nvidia_installer() -> Res<()> {
    pilotes::installer_nvidia()
}

/// Pages officielles des fabricants (liste fermée : l'interface ne peut pas ouvrir n'importe quoi).
#[tauri::command]
fn ouvrir_lien(lien: String) -> Res<()> {
    const AUTORISES: [&str; 5] = [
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

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _dossier| fenetres::ouvrir_principale(app)))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let dossier = app.path().app_data_dir()?;
            let presentmon = app.path().resource_dir()?.join("PresentMon.exe");
            let etat = Arc::new(Etat {
                rencontres: Mutex::new(rencontres::Rencontres::ouvrir(&dossier)),
                lieux: Mutex::new(lieux_r6::Lieux::ouvrir(&dossier)),
                ubisoft: Mutex::new(Default::default()),
                stock: Stockage::ouvrir(dossier),
                session: Mutex::new(None),
                fps_live: Arc::new(Mutex::new(None)),
                presentmon,
                raccourci: Mutex::new(None),
                touche_tableau: Mutex::new(None),
                touches_navigation: Mutex::new(Vec::new()),
                degats: Mutex::new(Vec::new()),
                lobby: Mutex::new(None),
                degats_historique: Mutex::new(Default::default()),
            });
            // L'app a été coupée en pleine partie : on remet le plan d'alimentation d'avant
            jeux::restaurer_plan(&etat);
            jeux::restaurer_couleurs(&etat);
            jeux::restaurer_resolution(&etat);
            jeux::synchroniser_priorites(&etat.stock);
            jeux::oc_au_demarrage(&etat);
            // Outils restés ouverts par une version d'avant (enregistrement, conversion…) : ils prenaient de la mémoire
            {
                let ffmpeg = clips::ffmpeg(&etat.stock);
                let presentmon = etat.presentmon.clone();
                std::thread::spawn(move || {
                    systeme::arreter_orphelins(&ffmpeg);
                    systeme::arreter_orphelins(&presentmon);
                });
            }
            app.manage(etat);

            fenetres::creer_icone(app.handle())?;
            if !std::env::args().any(|a| a == "--cache") {
                fenetres::ouvrir_principale(app.handle());
            }
            jeux::lancer(app.handle().clone());
            maj::lancer(app.handle().clone());
            // Touche des clips : la sauvegarde se fait dans son propre fil
            let app_touche = app.handle().clone();
            let raccourci = raccourci::Raccourci::lancer(move || {
                let app = app_touche.clone();
                std::thread::spawn(move || jeux::touche_clips(&app));
            });
            let e = app.state::<Arc<Etat>>().inner().clone();
            *e.raccourci.lock().unwrap() = raccourci;
            let app_tableau = app.handle().clone();
            *e.touche_tableau.lock().unwrap() = raccourci::Raccourci::lancer(move || fenetres::basculer_tableau(&app_tableau));
            // Navigation dans le tableau : ↑, ↓, Entrée → signal « tableau_touche » à sa fenêtre
            for (vk, nom) in [(0x26u32, "haut"), (0x28, "bas"), (0x0D, "entree")] {
                let app_nav = app.handle().clone();
                if let Some(r) = raccourci::Raccourci::lancer(move || {
                    use tauri::Emitter;
                    let _ = app_nav.emit_to("tableau", "tableau_touche", nom);
                }) {
                    e.touches_navigation.lock().unwrap().push((r, vk));
                }
            }
            appliquer_touche(&e);
            autoriser_dossiers_clips(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            analyser,
            etat_app,
            tweaks_liste,
            tweaks_appliquer,
            tweaks_annuler,
            image_enregistrer,
            espace_disques,
            nettoyage_analyser,
            reparer_msconfig,
            nettoyage_nettoyer,
            programmes_liste,
            optimiser_disques,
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
            pc_direct_fin,
            carte_graphique,
            jeux_installes,
            jeux_cartes,
            jeux_images_chercher,
            jeu_image_choisir,
            jeu_lancer,
            jeu_choisir_exe,
            jeu_analyser_exe,
            clips_etat,
            clips_installer,
            clips_regler,
            clips_liste,
            clips_favori,
            clips_fiche_r6,
            clips_vue_r6,
            r6_bilan,
            r6_lieux,
            r6_lieux_relire,
            r6_manches,
            r6_session,
            r6_replays,
            r6_vue,
            clips_locaux,
            clips_envoyer_locaux,
            clips_ouvrir,
            clips_supprimer,
            clips_parcourir,
            degats_manches,
            degats_garder,
            ubisoft_connecter,
            r6_comptes,
            r6_parties,
            r6_duos,
            sauvegarde_envoyer,
            sauvegarde_lire,
            r6_stats,
            r6_chercher,
            r6_saisons,
            ubisoft_deconnecter,
            clips_dossier_regler,
            clips_exporter,
            clips_bestof,
            clips_bestof_arreter,
            clips_pistes,
            sante_pc,
            clips_partager,
            clips_journal,
            partage_regler,
            clips_poster_discord,
            clips_ne_plus_partager,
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
            benchmark_enregistrer,
            benchmarks,
            jeux_configs,
            jeux_config_appliquer,
            jeux_config_restaurer,
            applis_windows,
            applis_windows_supprimer,
            programme_desinstaller,
            redemarrer_pc,
            demarrage_liste,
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
            reseau_cartes,
            peripheriques,
            pilote_chercher_web,
            pilote_nvidia,
            pilotes_wu_rechercher,
            pilotes_wu_installer,
            pilote_nvidia_telecharger,
            pilote_nvidia_progression,
            pilote_nvidia_installer,
            ouvrir_lien,
        ])
        .build(tauri::generate_context!())
        .expect("démarrage de FPS Cagoule")
        .run(|app, ev| match ev {
            // Fenêtre fermée : l'app reste dans la zone de notification, sans interface en mémoire
            RunEvent::ExitRequested { api, code: None, .. } => api.prevent_exit(),
            RunEvent::Exit => {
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
        let info = ps::json(include_str!("analyse.ps1")).expect("analyse PowerShell");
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
        run.delete_value("FPSCagouleTest").unwrap();
    }

    #[test]
    fn boost_max() {
        assert!(systeme::minuteur_precis(true), "minuteur 0,5 ms");
        assert!(systeme::minuteur_precis(false));
        // Le PC de GitHub tourne en administrateur, comme l'app
        systeme::vider_memoire_veille().expect("mémoire en veille");
        assert!(systeme::memoire_libre() > 0);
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
        let _ = enfant.kill();
        let a = systeme::alimentation();
        assert!(!a.sur_batterie || a.portable);
        // Requêtes du journal d'événements valides (une requête mal formée renverrait faux aussi : on vérifie
        // donc qu'une requête large trouve bien quelque chose)
        let _ = systeme::plantage_depuis(3600, "RainbowSix.exe");
        assert!(systeme::plantage_depuis_test());
        assert_eq!(jeux::baisser(100, 25), 75);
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
        let b = bios::infos().expect("infos du BIOS");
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
        let liste = pilotes::peripheriques().expect("liste des périphériques");
        assert!(liste.as_array().is_some_and(|l| l.len() > 10));
        // Pas de carte NVIDIA sur le PC de GitHub : la réponse doit être null, sans erreur
        assert!(pilotes::nvidia().expect("recherche NVIDIA").is_null());
        assert!(pilotes::wu_rechercher().expect("recherche Windows Update").is_array());
    }

    #[test]
    fn lecture_des_optimisations() {
        let dossier = std::env::temp_dir().join("fps-cagoule-test");
        let stock = Stockage::ouvrir(dossier);
        let liste = tweaks::liste(&stock);
        assert_eq!(liste.len(), 76);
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
