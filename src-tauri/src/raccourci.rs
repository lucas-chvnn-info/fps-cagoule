// Ctrl + Maj + F9 : affiche ou cache le compteur de FPS en pleine partie.
// Raccourci global de Windows (RegisterHotKey), pris seulement pendant les parties mesurées. Aucune touche n'est écoutée.

use std::sync::{mpsc, Mutex};
use windows_sys::Win32::System::Threading::GetCurrentThreadId;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, VK_F9};
use windows_sys::Win32::UI::WindowsAndMessaging::{GetMessageW, PeekMessageW, PostThreadMessageW, MSG, PM_NOREMOVE, WM_HOTKEY, WM_QUIT};

/// Fil qui attend la touche, s'il y en a un
static FIL: Mutex<Option<u32>> = Mutex::new(None);

/// Faux si une autre application a déjà pris ce raccourci
pub fn activer(rappel: impl Fn() + Send + 'static) -> bool {
    couper();
    let (envoi, pret) = mpsc::channel();
    let lance = std::thread::Builder::new().name("touche-compteur".into()).spawn(move || unsafe {
        let mut msg: MSG = std::mem::zeroed();
        // Crée la file de messages du fil avant de donner son numéro
        PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_NOREMOVE);
        let ok = RegisterHotKey(std::ptr::null_mut(), 1, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, VK_F9 as u32) != 0;
        let _ = envoi.send(ok.then(|| GetCurrentThreadId()));
        if !ok {
            return;
        }
        while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
            if msg.message == WM_HOTKEY {
                rappel();
            }
        }
        UnregisterHotKey(std::ptr::null_mut(), 1);
    });
    let fil = lance.ok().and_then(|_| pret.recv().ok().flatten());
    *FIL.lock().unwrap() = fil;
    fil.is_some()
}

pub fn couper() {
    if let Some(fil) = FIL.lock().unwrap().take() {
        unsafe { PostThreadMessageW(fil, WM_QUIT, 0, 0) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn touche_prise_puis_rendue() {
        let (envoi, recu) = mpsc::channel();
        let e = envoi.clone();
        assert!(activer(move || e.send(()).unwrap()));
        let fil = FIL.lock().unwrap().unwrap();
        unsafe { PostThreadMessageW(fil, WM_HOTKEY, 1, 0) };
        assert!(recu.recv_timeout(Duration::from_secs(3)).is_ok());
        couper();
        std::thread::sleep(Duration::from_millis(300));
        // La touche est libre : elle peut être reprise
        assert!(activer(|| {}));
        couper();
    }
}
