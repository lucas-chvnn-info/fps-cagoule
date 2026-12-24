// Fenêtres et icône de la zone de notification.
// L'interface n'existe que tant qu'elle est ouverte : la fermer libère toute sa mémoire (WebView2).

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::{PageLoadEvent, PermissionKind, PermissionResponse};
use tauri::window::Color;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

const ICONE: &str = "principale";

pub fn ouvrir_principale(app: &AppHandle) {
    ouvrir_sur(app, None);
}

type Fenetre<'a> = WebviewWindowBuilder<'a, tauri::Wry, AppHandle>;

/// Base commune des fenêtres. Dans l'essai de la CI (jamais dans une version publiée), elles se laissent piloter à distance :
/// l'app étant administrateur, Windows ignore la variable prévue pour ça.
fn fenetre<'a>(app: &'a AppHandle, nom: &str, page: WebviewUrl) -> Fenetre<'a> {
    let f = WebviewWindowBuilder::new(app, nom, page);
    #[cfg(debug_assertions)]
    if let Ok(port) = std::env::var("FPS_CAGOULE_ESSAI_PORT") {
        return f.additional_browser_args(&format!("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port={port}"));
    }
    f
}

/// Ouvre l'interface, directement sur une page si elle est donnée
pub fn ouvrir_sur(app: &AppHandle, page: Option<&'static str>) {
    if let Some(f) = app.get_webview_window("main") {
        if let Some(p) = page {
            let _ = app.emit_to("main", "aller", p);
        }
        let _ = f.unminimize();
        let _ = f.show();
        let _ = f.set_focus();
        return;
    }
    // Libérée pendant qu'elle était réduite : elle revient sur la même page
    let gardee = crate::repos::page();
    let page = page.map(str::to_string).or(gardee);
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        crate::jalon("création de la fenêtre");
        // Cachée et sur fond sombre jusqu'au chargement de la page : pas d'éclair blanc avant l'écran de démarrage
        let _ = fenetre(&app2, "main", WebviewUrl::App("index.html".into()))
            // Test du micro : c'est l'utilisateur qui le lance, et seules les pages de l'app s'affichent ici
            .on_permission_request(|_, demande| match demande {
                PermissionKind::Microphone | PermissionKind::ClipboardRead => PermissionResponse::Allow,
                _ => PermissionResponse::Default,
            })
            .title("FPS Cagoule")
            // Barre de titre sombre, même si Windows est en thème clair
            .theme(Some(tauri::Theme::Dark))
            .initialization_script(format!("window.PAGE_VOULUE = {};", serde_json::json!(page)))
            .inner_size(1120.0, 740.0)
            .min_inner_size(920.0, 620.0)
            .center()
            .visible(false)
            // Fond du thème (--fond)
            .background_color(Color(21, 22, 24, 255))
            .on_page_load(|f, p| {
                crate::jalon(if p.event() == PageLoadEvent::Finished { "page chargée" } else { "page commencée" });
                if p.event() == PageLoadEvent::Finished {
                    // Ouverte agrandie sur tout l'écran
                    let _ = f.maximize();
                    let _ = f.show();
                    let _ = f.set_focus();
                }
            })
            .build();
        crate::jalon("fenêtre");
    });
}

pub fn ouvrir_overlay(app: &AppHandle, r: &crate::config::Reglages) {
    if app.get_webview_window("overlay").is_some() {
        return;
    }
    let (app2, coin, apparence) = (app.clone(), r.overlay_coin.clone(), apparence_overlay(r));
    let _ = app.run_on_main_thread(move || {
        let (x, y) = place_overlay(&app2, &coin);
        let f = fenetre(&app2, "overlay", WebviewUrl::App("overlay.html".into()))
            .title("FPS Cagoule – compteur")
            .initialization_script(format!("window.COMPTEUR = {apparence};"))
            .inner_size(OVERLAY.0, OVERLAY.1)
            .position(x, y)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .focused(false)
            .build();
        if let Ok(f) = f {
            let _ = f.set_ignore_cursor_events(true);
        }
    });
}

/// Taille de la fenêtre du compteur ; le contenu se colle au bord du coin choisi
const OVERLAY: (f64, f64) = (480.0, 48.0);

fn apparence_overlay(r: &crate::config::Reglages) -> serde_json::Value {
    serde_json::json!({ "droite": r.overlay_coin.ends_with('d'), "courbe": r.overlay_courbe })
}

/// Position dans l'écran principal, en pixels logiques. `ecran` : (x, y, largeur, hauteur)
fn coin_overlay(coin: &str, ecran: (f64, f64, f64, f64)) -> (f64, f64) {
    const MARGE: f64 = 12.0;
    let (x, y, l, h) = ecran;
    (
        if coin.ends_with('d') { x + l - OVERLAY.0 - MARGE } else { x + MARGE },
        if coin.starts_with('b') { y + h - OVERLAY.1 - MARGE } else { y + MARGE },
    )
}

fn place_overlay(app: &AppHandle, coin: &str) -> (f64, f64) {
    match app.primary_monitor() {
        Ok(Some(m)) => {
            let e = m.scale_factor();
            let (p, t) = (m.position(), m.size());
            coin_overlay(coin, (p.x as f64 / e, p.y as f64 / e, t.width as f64 / e, t.height as f64 / e))
        }
        _ => (12.0, 12.0),
    }
}

/// Réglages changés pendant une partie : le compteur suit tout de suite. À appeler hors du fil principal.
pub fn regler_overlay(app: &AppHandle) {
    let etat = app.state::<std::sync::Arc<crate::jeux::Etat>>();
    let en_partie = etat.session.lock().unwrap().is_some();
    let reglages = etat.stock.donnees.lock().unwrap().reglages.clone();
    let r = &reglages;
    let Some(f) = app.get_webview_window("overlay") else {
        if en_partie && r.overlay && r.mesure_fps {
            ouvrir_overlay(app, r);
        }
        return;
    };
    if !r.overlay {
        return fermer_overlay(app);
    }
    let (x, y) = place_overlay(app, &r.overlay_coin);
    let _ = f.set_position(tauri::LogicalPosition::new(x, y));
    let _ = app.emit_to("overlay", "apparence", apparence_overlay(r));
}

/// Raccourci clavier : le compteur apparaît ou disparaît, et ce choix est gardé pour la suite
pub fn basculer_overlay(app: &AppHandle) {
    let etat = app.state::<std::sync::Arc<crate::jeux::Etat>>();
    let affiche = {
        let mut d = etat.stock.donnees.lock().unwrap();
        d.reglages.overlay = !d.reglages.overlay;
        d.reglages.overlay
    };
    regler_overlay(app);
    let _ = app.emit("overlay_bascule", affiche);
    etat.stock.sauver();
}

/// Température et charge, envoyées au compteur seulement s'il est affiché
pub fn details_overlay(app: &AppHandle, details: serde_json::Value) {
    if app.get_webview_window("overlay").is_some() {
        let _ = app.emit_to("overlay", "charge", details);
    }
}

/// Ferme une fenêtre qui attend peut-être une réponse : cachée tout de suite, détruite une fois la réponse partie.
/// Détruite avant, la réponse n'arrive jamais, et le moteur web peut ne plus répondre aux autres fenêtres.
pub fn fermer_en_douceur(app: &AppHandle, nom: &str) {
    let Some(f) = app.get_webview_window(nom) else { return };
    let _ = f.hide();
    // Le tableau de bord demande ses mesures sans arrêt : il s'arrête là
    let _ = f.eval("window.FERMEE = true");
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(400));
        let _ = f.destroy();
        if f.label() == "moniteur" {
            // La vue 3D du PC, si elle est affichée, rouvre les mesures toute seule
            crate::mesures::fermer();
        }
    });
}

pub fn fermer_overlay(app: &AppHandle) {
    if let Some(f) = app.get_webview_window("overlay") {
        let _ = f.destroy();
    }
}

/// Tableau de bord du deuxième écran, en grand et sans bordure. Renvoie faux s'il n'y a qu'un écran.
pub fn ouvrir_moniteur(app: &AppHandle) -> bool {
    let Some(m) = second_ecran(app) else { return false };
    if app.get_webview_window("moniteur").is_some() {
        return true;
    }
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        let (e, p, t) = (m.scale_factor(), *m.position(), *m.size());
        let f = fenetre(&app2, "moniteur", WebviewUrl::App("moniteur.html".into()))
            .title("FPS Cagoule – deuxième écran")
            .position(p.x as f64 / e, p.y as f64 / e)
            .inner_size(t.width as f64 / e, t.height as f64 / e)
            .decorations(false)
            .shadow(false)
            .resizable(false)
            .skip_taskbar(true)
            // Le jeu garde le clavier et la souris
            .focused(false)
            .background_color(Color(16, 17, 20, 255))
            .build();
        // Écrans d'échelles différentes : la place exacte se donne en pixels
        if let Ok(f) = f {
            let _ = f.set_position(p);
            let _ = f.set_size(t);
        }
    });
    true
}

/// Le plus grand écran autre que le principal
fn second_ecran(app: &AppHandle) -> Option<tauri::Monitor> {
    // L'essai de la CI n'a qu'un écran
    #[cfg(debug_assertions)]
    if std::env::var("FPS_CAGOULE_ESSAI_PORT").is_ok() {
        return app.primary_monitor().ok()?;
    }
    let principal = *app.primary_monitor().ok()??.position();
    app.available_monitors().ok()?.into_iter().filter(|m| *m.position() != principal).max_by_key(|m| m.size().width as u64 * m.size().height as u64)
}

pub fn fermer_moniteur(app: &AppHandle) {
    fermer_en_douceur(app, "moniteur");
}

/// Test de l'écran `id` (nom Windows, comme dans `ecrans`), par-dessus tout. Renvoie faux si l'écran n'est plus là.
pub fn ouvrir_essai_ecran(app: &AppHandle, id: &str, donnees: serde_json::Value) -> bool {
    let Some(m) = app.available_monitors().ok().and_then(|l| l.into_iter().find(|m| m.name().is_some_and(|n| n == id))) else { return false };
    fermer_essai_ecran(app);
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        let (e, p, t) = (m.scale_factor(), *m.position(), *m.size());
        let f = fenetre(&app2, "essai-ecran", WebviewUrl::App("essai-ecran.html".into()))
            .title("FPS Cagoule – test de l'écran")
            .initialization_script(format!("window.ECRAN = {donnees};"))
            .position(p.x as f64 / e, p.y as f64 / e)
            .inner_size(t.width as f64 / e, t.height as f64 / e)
            .decorations(false)
            .shadow(false)
            .resizable(false)
            .skip_taskbar(true)
            .always_on_top(true)
            .background_color(Color(16, 17, 20, 255))
            .build();
        if let Ok(f) = f {
            let _ = f.set_position(p);
            let _ = f.set_size(t);
            let _ = f.set_focus();
        }
    });
    true
}

fn fermer_essai_ecran(app: &AppHandle) {
    if let Some(f) = app.get_webview_window("essai-ecran") {
        let _ = f.destroy();
    }
}

/// Bilan de fin de partie : petite fenêtre au-dessus de la barre des tâches, qui ne prend pas le clavier et se ferme seule
const BILAN: (f64, f64) = (392.0, 214.0);

pub fn ouvrir_bilan(app: &AppHandle, donnees: serde_json::Value) {
    fermer_bilan(app);
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        let Ok(Some(m)) = app2.primary_monitor() else { return };
        let (e, zone) = (m.scale_factor(), m.work_area());
        let (x, y) = place_bilan((zone.position.x as f64 / e, zone.position.y as f64 / e, zone.size.width as f64 / e, zone.size.height as f64 / e));
        let _ = fenetre(&app2, "bilan", WebviewUrl::App("bilan.html".into()))
            .title("FPS Cagoule – bilan de la partie")
            .initialization_script(format!("window.BILAN = {donnees};"))
            .inner_size(BILAN.0, BILAN.1)
            .position(x, y)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .focused(false)
            .build();
    });
    // Filet de sécurité : elle se ferme déjà seule au bout de 14 s, mais ne doit jamais rester en mémoire
    let app3 = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(90));
        fermer_bilan(&app3);
    });
}

/// En bas à droite de la zone libre (barre des tâches exclue), en pixels logiques
fn place_bilan((x, y, l, h): (f64, f64, f64, f64)) -> (f64, f64) {
    (x + l - BILAN.0 - 6.0, y + h - BILAN.1 - 6.0)
}

pub fn fermer_bilan(app: &AppHandle) {
    if let Some(f) = app.get_webview_window("bilan") {
        let _ = f.destroy();
    }
}

pub fn infobulle(app: &AppHandle, texte: &str) {
    if let Some(t) = app.tray_by_id(ICONE) {
        let _ = t.set_tooltip(Some(texte));
    }
}

/// Menu du clic droit : les derniers jeux joués, puis l'app
fn menu(app: &AppHandle, jeux: &[String]) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::new(app)?;
    for nom in jeux {
        menu.append(&MenuItem::with_id(app, format!("{JEU}{nom}"), format!("Jouer à {}", nom.replace('&', "&&")), true, None::<&str>)?)?;
    }
    if !jeux.is_empty() {
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }
    menu.append(&MenuItem::with_id(app, "ouvrir", "Ouvrir FPS Cagoule", true, None::<&str>)?)?;
    menu.append(&MenuItem::with_id(app, "quitter", "Quitter", true, None::<&str>)?)?;
    Ok(menu)
}
const JEU: &str = "jeu:";
const JEUX_AU_MENU: usize = 4;

/// Remet le menu à jour avec les derniers jeux joués et toujours installés. Lit le disque : à appeler hors du fil principal.
pub fn maj_menu(app: &AppHandle) {
    let etat = app.state::<std::sync::Arc<crate::jeux::Etat>>();
    let derniers = derniers_jeux(etat.stock.sessions().into_iter().map(|s| s.jeu));
    if derniers.is_empty() {
        return;
    }
    let profils = etat.stock.donnees.lock().unwrap().profils.clone();
    let installes = crate::bibliotheques::sources(false);
    let jeux: Vec<String> = derniers
        .into_iter()
        .filter(|n| profils.iter().any(|p| p.nom == *n && matches!(crate::lancement::jouable(p, &installes), Some((_, true)))))
        .take(JEUX_AU_MENU)
        .collect();
    if let (Some(icone), Ok(m)) = (app.tray_by_id(ICONE), menu(app, &jeux)) {
        let _ = icone.set_menu(Some(m));
    }
}

/// Jeux du plus récent au plus ancien, chacun une fois
fn derniers_jeux(sessions: impl DoubleEndedIterator<Item = String>) -> Vec<String> {
    let mut l: Vec<String> = Vec::new();
    for j in sessions.rev() {
        if !l.contains(&j) {
            l.push(j);
        }
    }
    l
}

fn jouer(app: &AppHandle, nom: String) {
    let app = app.clone();
    std::thread::spawn(move || {
        let profil = {
            let etat = app.state::<std::sync::Arc<crate::jeux::Etat>>();
            let d = etat.stock.donnees.lock().unwrap();
            d.profils.iter().find(|p| p.nom == nom).cloned()
        };
        // Jeu introuvable ou lancement refusé : l'app s'ouvre sur la page des jeux, qui explique
        if !profil.is_some_and(|p| crate::lancement::lancer(&p, p.compte_steam.as_deref()).is_ok()) {
            ouvrir_sur(&app, Some("jeux"));
        }
    });
}

pub fn creer_icone(app: &AppHandle) -> tauri::Result<()> {
    let menu = menu(app, &[])?;
    let mut icone = TrayIconBuilder::with_id(ICONE).tooltip("FPS Cagoule").menu(&menu).show_menu_on_left_click(false);
    if let Some(i) = app.default_window_icon() {
        icone = icone.icon(i.clone());
    }
    icone
        .on_menu_event(|app, e| match e.id.as_ref() {
            "ouvrir" => ouvrir_principale(app),
            "quitter" => app.exit(0),
            id => {
                if let Some(nom) = id.strip_prefix(JEU) {
                    jouer(app, nom.to_string());
                }
            }
        })
        .on_tray_icon_event(|t, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                ouvrir_principale(t.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bilan_au_dessus_de_la_barre_des_taches() {
        assert_eq!(place_bilan((0.0, 0.0, 1920.0, 1032.0)), (1522.0, 812.0));
        // Barre des tâches à gauche, écran principal décalé
        assert_eq!(place_bilan((-1220.0, 0.0, 1220.0, 720.0)), (-398.0, 500.0));
    }

    #[test]
    fn jeux_du_menu() {
        let l = |t: &[&str]| derniers_jeux(t.iter().map(|x| x.to_string()));
        assert_eq!(l(&["A", "B", "A", "C", "C"]), ["C", "A", "B"]);
        assert!(l(&[]).is_empty());
    }

    #[test]
    fn coins_du_compteur() {
        let e = (0.0, 0.0, 1920.0, 1080.0);
        assert_eq!(coin_overlay("hg", e), (12.0, 12.0));
        assert_eq!(coin_overlay("hd", e), (1428.0, 12.0));
        assert_eq!(coin_overlay("bg", e), (12.0, 1020.0));
        assert_eq!(coin_overlay("bd", e), (1428.0, 1020.0));
        assert_eq!(coin_overlay("n'importe quoi", e), (12.0, 12.0));
        assert_eq!(coin_overlay("hd", (-1280.0, 0.0, 1280.0, 720.0)), (-492.0, 12.0));
    }
}
