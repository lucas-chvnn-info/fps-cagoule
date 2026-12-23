// Test d'endurance : le processeur travaille à fond pendant que l'interface fait travailler la carte graphique.
// Sans nouvelle de l'interface pendant quelques secondes (fermée, plantée), tout s'arrête seul.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const SANS_NOUVELLES: Duration = Duration::from_secs(5);

struct Effort {
    stop: Arc<AtomicBool>,
    /// Unités de travail finies depuis le début
    compte: Arc<AtomicU64>,
    /// Dernière lecture par l'interface
    lu: Arc<Mutex<Instant>>,
    avant: (Instant, u64),
}

static EFFORT: Mutex<Option<Effort>> = Mutex::new(None);

/// Deux cœurs restent libres : un pour l'affichage, un pour nourrir la carte graphique
pub fn demarrer() {
    let coeurs = std::thread::available_parallelism().map_or(1, |n| n.get());
    demarrer_sur(coeurs.saturating_sub(2).max(1), SANS_NOUVELLES);
}

fn demarrer_sur(fils: usize, delai: Duration) {
    arreter();
    let (stop, compte, lu) = (Arc::new(AtomicBool::new(false)), Arc::new(AtomicU64::new(0)), Arc::new(Mutex::new(Instant::now())));
    for f in 0..fils {
        let (stop, compte) = (stop.clone(), compte.clone());
        std::thread::spawn(move || {
            // L'interface et le bouton Arrêter passent toujours devant
            unsafe {
                use windows_sys::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_BELOW_NORMAL};
                SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_BELOW_NORMAL);
            }
            let mut n = f as u64;
            while !stop.load(Ordering::Relaxed) {
                crate::benchmark::unite(n);
                n += 1;
                compte.fetch_add(1, Ordering::Relaxed);
            }
        });
    }
    let (stop2, lu2) = (stop.clone(), lu.clone());
    std::thread::spawn(move || {
        while !stop2.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(250));
            if lu2.lock().unwrap().elapsed() > delai {
                stop2.store(true, Ordering::Relaxed);
            }
        }
    });
    *EFFORT.lock().unwrap() = Some(Effort { stop, compte, lu, avant: (Instant::now(), 0) });
}

/// Unités de travail par seconde depuis la lecture d'avant ; rien si le test ne tourne pas
pub fn travail() -> Option<f64> {
    let mut e = EFFORT.lock().unwrap();
    let e = e.as_mut().filter(|e| !e.stop.load(Ordering::Relaxed))?;
    let (maintenant, total) = (Instant::now(), e.compte.load(Ordering::Relaxed));
    *e.lu.lock().unwrap() = maintenant;
    let v = (total - e.avant.1) as f64 / (maintenant - e.avant.0).as_secs_f64().max(0.001);
    e.avant = (maintenant, total);
    Some(v)
}

pub fn arreter() {
    if let Some(e) = EFFORT.lock().unwrap().take() {
        e.stop.store(true, Ordering::Relaxed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn travaille_puis_s_arrete_seul() {
        let pause = |ms| std::thread::sleep(Duration::from_millis(ms));
        demarrer_sur(2, Duration::from_millis(800));
        pause(400);
        let v = travail().unwrap();
        println!("endurance : {v:.0} unités par seconde sur 2 cœurs");
        assert!(v > 100.0);
        // Plus personne ne lit : le test se coupe
        pause(1600);
        assert_eq!(travail(), None);
        demarrer_sur(1, Duration::from_secs(5));
        assert!(travail().is_some());
        arreter();
        assert_eq!(travail(), None);
    }
}
