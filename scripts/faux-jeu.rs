// Faux jeu pour l'essai Windows : une petite fenêtre Direct3D 11 à une centaine d'images par seconde, avec une saccade
// toutes les 3 secondes, qui plante pour de vrai au bout de N secondes. Aucune dépendance : rustc -O --edition 2021 faux-jeu.rs
use std::{ffi::c_void, ptr::null_mut, thread::sleep, time::{Duration, Instant}};
type P = *mut c_void;

/// DXGI_SWAP_CHAIN_DESC
#[repr(C)]
struct Chaine { l: u32, h: u32, hz: [u32; 2], format: i32, ordre: i32, echelle: i32, echantillons: [u32; 2], usage: u32, tampons: u32, fenetre: P, fenetree: i32, effet: i32, options: u32 }
#[repr(C)]
struct Msg { h: P, m: u32, w: usize, l: isize, t: u32, x: i32, y: i32, p: u32 }

#[link(name = "d3d11")]
extern "system" {
    fn D3D11CreateDeviceAndSwapChain(a: P, pilote: i32, m: P, options: u32, n: P, nb: u32, sdk: u32, c: *const Chaine, chaine: *mut P, app: *mut P, niveau: *mut i32, contexte: *mut P) -> i32;
}
#[link(name = "kernel32")]
extern "system" {
    fn SetErrorMode(mode: u32) -> u32;
}
#[link(name = "user32")]
extern "system" {
    fn CreateWindowExW(ex: u32, classe: *const u16, nom: *const u16, style: u32, x: i32, y: i32, l: i32, h: i32, p: P, m: P, i: P, v: P) -> P;
    fn PeekMessageW(m: *mut Msg, h: P, a: u32, b: u32, r: u32) -> i32;
    fn DispatchMessageW(m: *const Msg) -> isize;
}

fn main() {
    let duree = std::env::args().nth(1).and_then(|a| a.parse().ok()).unwrap_or(45);
    let w = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    unsafe {
        // Node coupe les rapports d'erreurs de ses enfants : un jeu lancé par Steam, lui, est noté dans le journal de Windows
        SetErrorMode(0);
        // WS_POPUP | WS_VISIBLE
        let f = CreateWindowExW(0, w("STATIC").as_ptr(), w("Faux jeu").as_ptr(), 0x9000_0000, 60, 60, 800, 500, null_mut(), null_mut(), null_mut(), null_mut());
        assert!(!f.is_null(), "fenêtre refusée");
        // B8G8R8A8, cible de rendu, 2 tampons, FLIP_DISCARD
        let c = Chaine { l: 800, h: 500, hz: [0, 1], format: 87, ordre: 0, echelle: 0, echantillons: [1, 0], usage: 0x20, tampons: 2, fenetre: f, fenetree: 1, effet: 4, options: 0 };
        let (mut chaine, mut app, mut contexte, mut niveau) = (null_mut(), null_mut(), null_mut(), 0);
        // Carte graphique, sinon rendu logiciel (WARP)
        let r = [1, 5].into_iter().map(|p| D3D11CreateDeviceAndSwapChain(null_mut(), p, null_mut(), 0, null_mut(), 0, 7, &c, &mut chaine, &mut app, &mut niveau, &mut contexte)).find(|r| *r >= 0);
        assert!(r.is_some(), "Direct3D refusé");
        // IDXGISwapChain::Present est la 9e méthode
        let present: extern "system" fn(P, u32, u32) -> i32 = std::mem::transmute(*(*(chaine as *const *const P)).add(8));
        let (debut, mut saccade) = (Instant::now(), Instant::now());
        let mut m: Msg = std::mem::zeroed();
        while debut.elapsed().as_secs() < duree {
            while PeekMessageW(&mut m, null_mut(), 0, 0, 1) != 0 {
                DispatchMessageW(&m);
            }
            present(chaine, 0, 0);
            sleep(Duration::from_millis(9));
            if saccade.elapsed().as_secs() >= 3 {
                saccade = Instant::now();
                sleep(Duration::from_millis(120));
            }
        }
        // Violation d'accès, comme un vrai plantage
        std::ptr::write_volatile(std::hint::black_box(16usize) as *mut u32, 1);
    }
}
