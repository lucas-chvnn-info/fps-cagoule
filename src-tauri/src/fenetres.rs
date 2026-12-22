// Fenêtres et icône de la zone de notification.
// L'interface n'existe que tant qu'elle est ouverte : la fermer libère toute sa mémoire (WebView2).

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::PageLoadEvent;
use tauri::window::Color;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

const ICONE: &str = "principale";

pub fn ouvrir_principale(app: &AppHandle) {
    if let Some(f) = app.get_webview_window("main") {
        let _ = f.unminimize();
        let _ = f.show();
        let _ = f.set_focus();
        return;
    }
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        // Cachée et sur fond sombre jusqu'au chargement de la page : pas d'éclair blanc avant l'écran de démarrage
        let _ = WebviewWindowBuilder::new(&app2, "main", WebviewUrl::App("index.html".into()))
            .title("FPS Cagoule")
            .inner_size(1120.0, 740.0)
            .min_inner_size(920.0, 620.0)
            .center()
            .visible(false)
            // Fond du thème (--fond)
            .background_color(Color(21, 22, 24, 255))
            .on_page_load(|f, p| {
                if p.event() == PageLoadEvent::Finished {
                    // Ouverte agrandie sur tout l'écran
                    let _ = f.maximize();
                    let _ = f.show();
                    let _ = f.set_focus();
                }
            })
            .build();
    });
}

pub fn ouvrir_overlay(app: &AppHandle, r: &crate::config::Reglages) {
    if app.get_webview_window("overlay").is_some() {
        return;
    }
    let (app2, coin, apparence) = (app.clone(), r.overlay_coin.clone(), apparence_overlay(r));
    let _ = app.run_on_main_thread(move || {
        let (x, y) = place_overlay(&app2, &coin);
        let f = WebviewWindowBuilder::new(&app2, "overlay", WebviewUrl::App("overlay.html".into()))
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

/// Température et charge, envoyées au compteur seulement s'il est affiché
pub fn details_overlay(app: &AppHandle, details: serde_json::Value) {
    if app.get_webview_window("overlay").is_some() {
        let _ = app.emit_to("overlay", "charge", details);
    }
}

pub fn fermer_overlay(app: &AppHandle) {
    if let Some(f) = app.get_webview_window("overlay") {
        let _ = f.destroy();
    }
}

pub fn infobulle(app: &AppHandle, texte: &str) {
    if let Some(t) = app.tray_by_id(ICONE) {
        let _ = t.set_tooltip(Some(texte));
    }
}

pub fn creer_icone(app: &AppHandle) -> tauri::Result<()> {
    let ouvrir = MenuItem::with_id(app, "ouvrir", "Ouvrir FPS Cagoule", true, None::<&str>)?;
    let quitter = MenuItem::with_id(app, "quitter", "Quitter", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&ouvrir, &quitter])?;
    let mut icone = TrayIconBuilder::with_id(ICONE).tooltip("FPS Cagoule").menu(&menu).show_menu_on_left_click(false);
    if let Some(i) = app.default_window_icon() {
        icone = icone.icon(i.clone());
    }
    icone
        .on_menu_event(|app, e| match e.id.as_ref() {
            "ouvrir" => ouvrir_principale(app),
            "quitter" => app.exit(0),
            _ => {}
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
