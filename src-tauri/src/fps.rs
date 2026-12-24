// Mesure des FPS avec PresentMon (Intel, licence MIT), lancé uniquement pendant les parties.

use crate::latence::Latence;
use crate::stats::{Accumulateur, LecteurCsv};
use crate::systeme::CREATE_NO_WINDOW;
use std::io::{BufRead, BufReader};
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

pub struct Capture {
    enfant: Child,
    fil: Option<JoinHandle<Accumulateur>>,
}

/// `rappel` reçoit le FPS instantané une fois par seconde.
pub fn demarrer(presentmon: &Path, exe: &str, rappel: impl Fn(f64) + Send + 'static) -> std::io::Result<Capture> {
    let mut enfant = Command::new(presentmon)
        .args([
            "--process_name", exe,
            "--output_stdout",
            "--no_console_stats",
            "--v1_metrics",
            // On ne veut que le temps entre deux images : le reste du suivi coûte des ressources pour rien
            "--no_track_display", "--no_track_gpu", "--no_track_input",
            "--session_name", "FPSCagoule",
            "--stop_existing_session",
            "--terminate_on_proc_exit",
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .stdin(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()?;
    crate::systeme::attacher_a_l_app(&enfant);
    let sortie = enfant.stdout.take().expect("stdout de PresentMon");
    let fil = thread::Builder::new().name("presentmon".into()).spawn(move || {
        let mut acc = Accumulateur::default();
        let mut lecteur: Option<LecteurCsv> = None;
        let mut dernier = Instant::now();
        for ligne in BufReader::new(sortie).lines() {
            let Ok(ligne) = ligne else { break };
            match &lecteur {
                None => lecteur = LecteurCsv::depuis_entete(&ligne),
                Some(l) => {
                    if let Some((_, swap, temps)) = l.lire(&ligne) {
                        acc.ajouter(swap, temps);
                    }
                }
            }
            if dernier.elapsed() >= Duration::from_secs(1) {
                dernier = Instant::now();
                if let Some(fps) = acc.fps_instantane() {
                    rappel(fps);
                }
            }
        }
        acc
    })?;
    Ok(Capture { enfant, fil: Some(fil) })
}

/// Relevé de latence : 30 secondes, une seule fois, quand la partie est bien lancée. Suivre l'affichage de chaque image
/// coûte plus que compter les FPS : pas question de le faire toute la partie. S'arrête quand il est lâché.
pub struct ReleveLatence {
    arret: Arc<AtomicBool>,
    resultat: Arc<Mutex<Option<Latence>>>,
}
const ATTENTE_LATENCE: Duration = Duration::from_secs(240);
const DUREE_LATENCE: u32 = 30;

/// Attente et durée du relevé. L'essai de la CI joue moins d'une minute
fn temps_latence() -> (Duration, u32) {
    #[cfg(debug_assertions)]
    if std::env::var("FPS_CAGOULE_ESSAI_PORT").is_ok() {
        return (Duration::from_secs(8), 15);
    }
    (ATTENTE_LATENCE, DUREE_LATENCE)
}

/// Attente et durée de la mesure des pilotes : après le relevé de latence, jamais en même temps
pub fn temps_coupures() -> (Duration, Duration) {
    #[cfg(debug_assertions)]
    if std::env::var("FPS_CAGOULE_ESSAI_PORT").is_ok() {
        return (Duration::from_secs(10), Duration::from_secs(5));
    }
    (Duration::from_secs(300), Duration::from_secs(20))
}

impl ReleveLatence {
    pub fn programmer(presentmon: &Path, exe: &str) -> Self {
        let r = Self { arret: Default::default(), resultat: Default::default() };
        let (arret, resultat, presentmon, exe) = (r.arret.clone(), r.resultat.clone(), presentmon.to_path_buf(), exe.to_string());
        let _ = thread::Builder::new().name("latence".into()).spawn(move || {
            let (debut, (attente, duree)) = (Instant::now(), temps_latence());
            while debut.elapsed() < attente {
                thread::sleep(Duration::from_secs(2));
                if arret.load(Ordering::Relaxed) {
                    return;
                }
            }
            let l = relever_latence(&presentmon, Some(&exe), duree).bilan();
            *resultat.lock().unwrap() = l;
        });
        r
    }

    pub fn bilan(&self) -> Option<Latence> {
        self.resultat.lock().unwrap().clone()
    }
}

impl Drop for ReleveLatence {
    fn drop(&mut self) {
        self.arret.store(true, Ordering::Relaxed);
    }
}

/// Suit l'affichage des images pendant `secondes` (d'un seul programme s'il est donné)
pub fn relever_latence(presentmon: &Path, exe: Option<&str>, secondes: u32) -> crate::latence::Lecteur {
    let mut lecteur = crate::latence::Lecteur::default();
    let mut c = Command::new(presentmon);
    if let Some(e) = exe {
        c.args(["--process_name", e, "--terminate_on_proc_exit"]);
    }
    // Sans « v2_metrics », PresentMon n'écrit pas le délai jusqu'à l'écran (DisplayLatency)
    c.args(["--output_stdout", "--v2_metrics", "--no_console_stats", "--session_name", "FPSCagouleLatence", "--stop_existing_session", "--terminate_after_timed", "--timed"]).arg(secondes.to_string());
    let Ok(mut enfant) = c.stdout(Stdio::piped()).stderr(Stdio::null()).stdin(Stdio::null()).creation_flags(CREATE_NO_WINDOW).spawn() else { return lecteur };
    crate::systeme::attacher_a_l_app(&enfant);
    if let Some(sortie) = enfant.stdout.take() {
        BufReader::new(sortie).lines().map_while(Result::ok).for_each(|l| lecteur.ligne(&l));
    }
    let _ = enfant.kill();
    let _ = enfant.wait();
    lecteur
}

impl Capture {
    /// Attend que PresentMon se termine (il le fait seul à la fermeture du jeu), sinon l'arrête.
    pub fn terminer(mut self) -> Accumulateur {
        let limite = Instant::now() + Duration::from_secs(5);
        while Instant::now() < limite {
            if matches!(self.enfant.try_wait(), Ok(Some(_))) {
                break;
            }
            thread::sleep(Duration::from_millis(200));
        }
        let _ = self.enfant.kill();
        let _ = self.enfant.wait();
        self.fil.take().and_then(|f| f.join().ok()).unwrap_or_default()
    }
}

