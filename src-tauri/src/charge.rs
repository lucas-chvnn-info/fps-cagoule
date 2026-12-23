// Le ping quand la connexion est chargée : au repos, puis pendant un téléchargement, puis pendant un envoi.
// C'est là que naissent la plupart des lags à la maison (quelqu'un télécharge ou envoie), et un ping normal ne le voit pas.
// Les données viennent du serveur de test de Cloudflare et sont jetées ; l'envoi ne contient que des zéros.

use crate::reseau;
use crate::systeme::CREATE_NO_WINDOW;
use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use windows_sys::Win32::NetworkManagement::IpHelper::{GetIfEntry, MIB_IFROW};

const MORCEAU: u64 = 25_000_000;
const FLUX: usize = 6;
/// La connexion met environ une seconde à se remplir : ces mesures-là ne comptent pas
const MONTEE: Duration = Duration::from_secs(1);

#[derive(Clone, Serialize)]
pub struct Mesure {
    pub phase: &'static str,
    pub ping: Option<u32>,
}

#[derive(Default, Serialize)]
pub struct Phase {
    /// Toutes les mesures qui comptent, None = sans réponse
    pub pings: Vec<Option<u32>>,
    pub mbps: Option<f64>,
}

#[derive(Default, Serialize)]
pub struct Resultat {
    pub repos: Phase,
    pub descente: Phase,
    pub envoi: Phase,
}

/// Octets reçus et envoyés par la carte réseau (compteurs 32 bits qui repassent par zéro)
pub fn compteurs(interface: u32) -> Option<(u32, u32)> {
    let mut l: MIB_IFROW = unsafe { std::mem::zeroed() };
    l.dwIndex = interface;
    (unsafe { GetIfEntry(&mut l) } == 0).then_some((l.dwInOctets, l.dwOutOctets))
}

/// Les transferts s'arrêtent dès qu'ils ne servent plus, quoi qu'il arrive
struct Flux(Vec<Child>);

impl Flux {
    fn lancer(args: &[&str]) -> Result<Self, String> {
        let mut f = Flux(Vec::new());
        for _ in 0..FLUX {
            let c = Command::new("curl.exe")
                .args(["-s", "-o", "NUL", "--max-time", "8"])
                .args(args)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("curl.exe introuvable : {e}"))?;
            f.0.push(c);
        }
        Ok(f)
    }
}

impl Drop for Flux {
    fn drop(&mut self) {
        for c in &mut self.0 {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}

/// Fichier de zéros à envoyer, effacé à la fin
struct Zeros(PathBuf);

impl Zeros {
    fn creer(dossier: &Path) -> Result<Self, String> {
        let z = Zeros(dossier.join("fps-cagoule-envoi.bin"));
        std::fs::File::create(&z.0).and_then(|f| f.set_len(MORCEAU)).map_err(|e| format!("Fichier de test impossible à créer : {e}"))?;
        Ok(z)
    }
}

impl Drop for Zeros {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn mesurer(app: &AppHandle, sonde: &reseau::Sonde, phase: &'static str, duree: Duration, envoi: Option<bool>) -> Phase {
    let debut = Instant::now();
    let mut p = Phase::default();
    let mut depart = None;
    let (mut octets, mut avant) = (0u64, None);
    while debut.elapsed() < duree {
        let ping = sonde.ping();
        let _ = app.emit("charge_mesure", Mesure { phase, ping });
        if envoi.is_none() || debut.elapsed() >= MONTEE {
            p.pings.push(ping);
            if let (Some(sens), Some(c)) = (envoi, sonde.interface.and_then(compteurs)) {
                let v = if sens { c.1 } else { c.0 };
                // Relevé plusieurs fois par seconde : un compteur ne peut pas faire deux tours entre deux relevés
                octets += avant.map_or(0, |a: u32| v.wrapping_sub(a) as u64);
                avant = Some(v);
                depart.get_or_insert_with(Instant::now);
            }
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    p.mbps = depart.map(|d| octets as f64 * 8.0 / 1e6 / d.elapsed().as_secs_f64()).filter(|v| *v > 0.1);
    p
}

/// Environ 14 secondes. Un seul test à la fois.
pub fn tester(app: &AppHandle) -> Result<Resultat, String> {
    static EN_COURS: AtomicBool = AtomicBool::new(false);
    if EN_COURS.swap(true, Ordering::SeqCst) {
        return Err("Un test est déjà en cours.".into());
    }
    let r = derouler(app);
    EN_COURS.store(false, Ordering::SeqCst);
    r
}

fn derouler(app: &AppHandle) -> Result<Resultat, String> {
    let sonde = reseau::Sonde::ouvrir().ok_or("Le ping est indisponible sur ce PC.")?;
    let repos = mesurer(app, &sonde, "repos", Duration::from_secs(2), None);
    if repos.pings.iter().all(Option::is_none) {
        return Err("Internet ne répond pas au ping. Vérifie ta connexion.".into());
    }
    let descente = {
        let _flux = Flux::lancer(&[&format!("https://speed.cloudflare.com/__down?bytes={MORCEAU}&n=[1-20]")])?;
        mesurer(app, &sonde, "descente", Duration::from_secs(5), Some(false))
    };
    // La file d'attente de la box se vide avant la suite
    std::thread::sleep(Duration::from_millis(800));
    let envoi = {
        let zeros = Zeros::creer(&std::env::temp_dir())?;
        let _flux = Flux::lancer(&["-X", "POST", "-H", "Content-Type: application/octet-stream", "-T", &zeros.0.to_string_lossy(), "https://speed.cloudflare.com/__up?n=[1-20]"])?;
        mesurer(app, &sonde, "envoi", Duration::from_secs(5), Some(true))
    };
    Ok(Resultat { repos, descente, envoi })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compteurs_de_la_carte() {
        let s = reseau::Sonde::ouvrir().expect("sonde");
        let i = s.interface.expect("interface");
        assert!(compteurs(i).is_some());
        assert!(compteurs(u32::MAX - 7).is_none());
    }

    #[test]
    fn fichier_efface() {
        let z = Zeros::creer(&std::env::temp_dir()).unwrap();
        let chemin = z.0.clone();
        assert_eq!(std::fs::metadata(&chemin).unwrap().len(), MORCEAU);
        drop(z);
        assert!(!chemin.exists());
    }

    #[test]
    fn flux_arretes() {
        let mut f = Flux::lancer(&["https://speed.cloudflare.com/__down?bytes=1000"]).unwrap();
        assert_eq!(f.0.len(), FLUX);
        f.0.iter_mut().for_each(|c| { let _ = c.kill(); });
    }
}
