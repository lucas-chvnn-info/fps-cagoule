// L'interface (WebView2) prend l'essentiel de la mémoire de l'app. Réduite depuis un moment, ou cachée par un jeu,
// elle est fermée ; le moteur continue. Elle se rouvre sur la même page depuis l'icône de la zone de notification.

use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

const REDUITE: Duration = Duration::from_secs(180);
const EN_JEU: Duration = Duration::from_secs(15);

/// Depuis quand l'interface ne sert à personne, et la dernière demande faite à la page
static INUTILE: Mutex<Option<(Instant, Option<Instant>)>> = Mutex::new(None);
/// Page affichée quand l'interface a été libérée
static PAGE: Mutex<Option<String>> = Mutex::new(None);

fn delai(en_jeu: bool) -> Duration {
    // Seulement dans l'essai de la CI, jamais dans une version publiée
    #[cfg(debug_assertions)]
    if let Some(s) = std::env::var("FPS_CAGOULE_ESSAI_REPOS").ok().and_then(|s| s.parse().ok()) {
        return Duration::from_secs(s);
    }
    if en_jeu { EN_JEU } else { REDUITE }
}

/// Le jeu au premier plan remplit l'écran où se trouve notre fenêtre : personne ne la voit
fn cachee_par_jeu(f: &WebviewWindow, pid_jeu: u32) -> bool {
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId};
    let Ok(nous) = f.hwnd() else { return false };
    unsafe {
        let jeu = GetForegroundWindow();
        let mut pid = 0;
        GetWindowThreadProcessId(jeu, &mut pid);
        if jeu.is_null() || pid != pid_jeu {
            return false;
        }
        let ecran = MonitorFromWindow(jeu, MONITOR_DEFAULTTONEAREST);
        let mut m: MONITORINFO = std::mem::zeroed();
        m.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        let mut r: RECT = std::mem::zeroed();
        ecran == MonitorFromWindow(nous.0 as _, MONITOR_DEFAULTTONEAREST)
            && GetMonitorInfoW(ecran, &mut m) != 0
            && GetWindowRect(jeu, &mut r) != 0
            && r.left <= m.rcMonitor.left && r.top <= m.rcMonitor.top && r.right >= m.rcMonitor.right && r.bottom >= m.rcMonitor.bottom
    }
}

fn inutile(f: &WebviewWindow, pid_jeu: Option<u32>) -> bool {
    f.is_minimized().unwrap_or(false) || pid_jeu.is_some_and(|p| cachee_par_jeu(f, p))
}

fn pid_jeu(app: &AppHandle) -> Option<u32> {
    app.state::<std::sync::Arc<crate::jeux::Etat>>().session.lock().unwrap().as_ref().map(|s| s.pid)
}

/// Appelée toutes les 3 ou 4 secondes. La page décide : elle seule sait si un test ou une commande est en route.
pub fn veiller(app: &AppHandle) {
    let voulu = app.state::<std::sync::Arc<crate::jeux::Etat>>().stock.donnees.lock().unwrap().reglages.liberer;
    let jeu = pid_jeu(app);
    let servir = !voulu || !app.get_webview_window("main").is_some_and(|f| inutile(&f, jeu));
    let mut etat = INUTILE.lock().unwrap();
    if servir {
        *etat = None;
        return;
    }
    let (depuis, demande) = etat.get_or_insert((Instant::now(), None));
    if depuis.elapsed() >= delai(jeu.is_some()) && demande.is_none_or(|d| d.elapsed() >= Duration::from_secs(20)) {
        *demande = Some(Instant::now());
        drop(etat);
        let _ = app.emit_to("main", "liberer", ());
    }
}

/// La page n'a rien en route : elle est fermée si personne ne l'a rouverte entre-temps
pub fn liberer(app: &AppHandle, page: Option<String>) {
    let app = app.clone();
    std::thread::spawn(move || {
        // La réponse à la page part d'abord
        std::thread::sleep(Duration::from_millis(400));
        let jeu = pid_jeu(&app);
        if let Some(f) = app.get_webview_window("main").filter(|f| inutile(f, jeu)) {
            *PAGE.lock().unwrap() = page;
            *INUTILE.lock().unwrap() = None;
            let _ = f.destroy();
        }
    });
}

/// Page à retrouver, une seule fois
pub fn page() -> Option<String> {
    PAGE.lock().unwrap().take()
}
