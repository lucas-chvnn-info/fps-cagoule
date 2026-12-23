// Extinction programmée : suit le réseau, les boutiques et la partie en cours, prévient 60 secondes avant, puis éteint
// comme le menu Démarrer (sans forcer : un document pas enregistré retient Windows).

use crate::extinction::Telechargement;
use crate::jeux::Etat;
use crate::systeme;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use windows_sys::Win32::NetworkManagement::IpHelper::{FreeMibTable, GetIfTable2, MIB_IF_TABLE2};
use windows_sys::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_SYSTEM_REQUIRED};
use windows_sys::Win32::System::Threading::{GetProcessIoCounters, OpenProcess, IO_COUNTERS, PROCESS_QUERY_LIMITED_INFORMATION};

const PAS: Duration = Duration::from_secs(5);
const COMPTE: u32 = 60;
/// Programmes des boutiques qui écrivent les jeux sur le disque
const BOUTIQUES: [&str; 10] = [
    "steam.exe", "epicgameslauncher.exe", "upc.exe", "ubisoftconnect.exe", "battle.net.exe", "agent.exe", "eadesktop.exe", "eabackgroundservice.exe",
    "riotclientservices.exe", "galaxyclient.exe",
];

#[derive(Clone, Serialize)]
pub struct Vue {
    /// telechargement, partie ou minutes
    quand: String,
    /// attente (rien n'a commencé), cours, calme (c'est fini, on vérifie), compte (extinction imminente)
    phase: &'static str,
    /// Secondes avant l'extinction, quand on le sait
    reste_s: Option<u32>,
    recu: u64,
    /// Octets par seconde, une valeur toutes les 5 secondes, 2 minutes au plus
    debits: Vec<u64>,
}

/// Programme en cours, avec son numéro : un fil dont le numéro n'est plus le bon s'arrête
static PROGRAMME: Mutex<(u64, Option<Vue>)> = Mutex::new((0, None));

pub fn etat() -> Option<Vue> {
    PROGRAMME.lock().unwrap().1.clone()
}

pub fn annuler(app: &AppHandle) {
    let mut p = PROGRAMME.lock().unwrap();
    p.0 += 1;
    p.1 = None;
    drop(p);
    let _ = app.emit("extinction", None::<Vue>);
}

pub fn programmer(app: AppHandle, quand: String, minutes: u32) -> Result<(), String> {
    if !["telechargement", "partie", "minutes"].contains(&quand.as_str()) || quand == "minutes" && !(1..=720).contains(&minutes) {
        return Err("Choix inconnu.".into());
    }
    let vue = Vue { phase: "attente", reste_s: (quand == "minutes").then_some(minutes * 60), quand, recu: 0, debits: Vec::new() };
    let numero = {
        let mut p = PROGRAMME.lock().unwrap();
        p.0 += 1;
        p.1 = Some(vue.clone());
        p.0
    };
    let _ = app.emit("extinction", Some(&vue));
    std::thread::Builder::new().name("extinction".into()).spawn(move || suivre(&app, numero, vue)).map(|_| ()).map_err(|e| e.to_string())
}

/// Faux si le programme a été annulé ou remplacé
fn publier(app: &AppHandle, numero: u64, vue: &Vue, prevenir: bool) -> bool {
    let mut p = PROGRAMME.lock().unwrap();
    if p.0 != numero {
        return false;
    }
    p.1 = Some(vue.clone());
    drop(p);
    if prevenir {
        let _ = app.emit("extinction", Some(vue));
    }
    true
}

fn suivre(app: &AppHandle, numero: u64, mut vue: Vue) {
    // Le PC ne doit pas se mettre en veille au milieu du téléchargement. L'effet s'arrête avec ce fil
    unsafe { SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) };
    let en_partie = || app.state::<Arc<Etat>>().session.lock().unwrap().is_some();
    let (mut t, mut avant, mut boutiques) = (Telechargement::default(), octets_recus(), ecrits_par_boutique());
    let (mut releve, debut, prevu) = (Instant::now(), Instant::now(), vue.reste_s);
    loop {
        let fini = match prevu {
            Some(s) => {
                let reste = s.saturating_sub(debut.elapsed().as_secs() as u32);
                vue.reste_s = Some(reste);
                vue.phase = "cours";
                reste <= COMPTE
            }
            None if vue.quand == "partie" => {
                let joue = en_partie();
                let fini = vue.phase == "cours" && !joue;
                if joue {
                    vue.phase = "cours";
                }
                fini
            }
            None => {
                let (maintenant, ecrits) = (octets_recus(), ecrits_par_boutique());
                let recus = plus_grand_ecart(&avant, &maintenant);
                let ecrit: u64 = ecrits.iter().map(|(p, v)| v.saturating_sub(*boutiques.get(p).unwrap_or(v))).sum();
                let s = releve.elapsed().as_secs_f64();
                (avant, boutiques, releve) = (maintenant, ecrits, Instant::now());
                // Première mesure : l'intervalle est presque nul
                let fini = s > 1.0 && t.ajouter(recus, ecrit, s, en_partie());
                if s > 1.0 {
                    vue.debits.push((recus as f64 / s) as u64);
                    if vue.debits.len() > 24 {
                        vue.debits.remove(0);
                    }
                }
                vue.recu = t.recu;
                vue.phase = if t.calme() { "calme" } else if t.commence() { "cours" } else { "attente" };
                fini
            }
        };
        if fini {
            match compte_a_rebours(app, numero, &mut vue, &en_partie) {
                Fin::Annule => return,
                Fin::Rejoue => vue.phase = "cours",
                Fin::Eteint => {
                    annuler(app);
                    eteindre(app);
                    return;
                }
            }
        }
        if !publier(app, numero, &vue, false) {
            return;
        }
        // Sommeil par petits bouts : une annulation puis un nouveau choix ne laissent pas deux fils
        std::thread::sleep(if prevu.is_some_and(|_| vue.reste_s.is_some_and(|r| r < COMPTE + 10)) { Duration::from_secs(1) } else { PAS });
    }
}

enum Fin {
    Annule,
    Rejoue,
    Eteint,
}

fn compte_a_rebours(app: &AppHandle, numero: u64, vue: &mut Vue, en_partie: &impl Fn() -> bool) -> Fin {
    vue.phase = "compte";
    vue.reste_s = Some(COMPTE);
    if !publier(app, numero, vue, true) {
        return Fin::Annule;
    }
    crate::fenetres::ouvrir_principale(app);
    for reste in (0..COMPTE).rev() {
        std::thread::sleep(Duration::from_secs(1));
        // Jeu juste relancé : ce n'était pas la dernière partie
        if vue.quand != "minutes" && en_partie() {
            vue.reste_s = None;
            return if publier(app, numero, vue, true) { Fin::Rejoue } else { Fin::Annule };
        }
        vue.reste_s = Some(reste);
        if !publier(app, numero, vue, true) {
            return Fin::Annule;
        }
    }
    Fin::Eteint
}

pub fn eteindre(app: &AppHandle) {
    // Dans l'essai de la CI, la machine doit finir son travail
    #[cfg(debug_assertions)]
    if std::env::var("FPS_CAGOULE_ESSAI_PORT").is_ok() {
        let _ = app.emit("extinction_essai", ());
        return;
    }
    // La partie et ses réglages d'abord, comme quand on quitte l'app
    crate::jeux::terminer(app, &app.state::<Arc<Etat>>());
    // « /t 0 » : avec un délai, Windows fermerait les programmes de force
    let _ = systeme::executer("shutdown", &["/s", "/t", "0"]);
}

/// Octets reçus par chaque carte réseau depuis le démarrage
fn octets_recus() -> HashMap<u32, u64> {
    let mut l = HashMap::new();
    unsafe {
        let mut table: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        if GetIfTable2(&mut table) == 0 && !table.is_null() {
            let lignes = std::slice::from_raw_parts((*table).Table.as_ptr(), (*table).NumEntries as usize);
            l.extend(lignes.iter().filter(|x| x.InOctets > 0).map(|x| (x.InterfaceIndex, x.InOctets)));
            FreeMibTable(table.cast());
        }
    }
    l
}

/// La même donnée passe par plusieurs cartes virtuelles : on garde la plus active, sans additionner
fn plus_grand_ecart(avant: &HashMap<u32, u64>, apres: &HashMap<u32, u64>) -> u64 {
    apres.iter().map(|(k, v)| v.saturating_sub(*avant.get(k).unwrap_or(v))).max().unwrap_or(0)
}

fn ecrits_par_boutique() -> HashMap<u32, u64> {
    let mut l = HashMap::new();
    for p in systeme::processus().iter().filter(|p| BOUTIQUES.contains(&p.nom.to_ascii_lowercase().as_str())) {
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, p.pid);
            if !h.is_null() {
                let mut c = IO_COUNTERS::default();
                if GetProcessIoCounters(h, &mut c) != 0 {
                    l.insert(p.pid, c.WriteTransferCount);
                }
                windows_sys::Win32::Foundation::CloseHandle(h);
            }
        }
    }
    l
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reseau_lu_pour_de_vrai() {
        let l = octets_recus();
        assert!(l.values().any(|v| *v > 0), "aucune carte réseau lue");
        assert_eq!(plus_grand_ecart(&HashMap::from([(1, 10), (2, 5)]), &HashMap::from([(1, 40), (2, 6), (3, 900)])), 30);
    }
}
