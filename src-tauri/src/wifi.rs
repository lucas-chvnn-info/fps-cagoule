// Wi-Fi : canal, force du signal, et recherche de réseaux en pause pendant les parties. Rien d'autre n'est lu : le nom du réseau et les voisins demandent l'accès à la position depuis Windows 11 24H2.
// wlanapi.dll est chargée à la demande : elle manque sur certains Windows, et l'app doit quand même démarrer.

use std::ffi::c_void;
use std::sync::Mutex;
use windows_sys::core::GUID;
use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32};

#[derive(Debug, Clone, PartialEq)]
pub struct Lien {
    pub description: String,
    pub canal: Option<u32>,
    /// En dBm : -40 excellent, -80 à peine utilisable
    pub signal: Option<i32>,
}

const RECHERCHE: i32 = 2;
const DIRECT: i32 = 3;
const CANAL: i32 = 8;
const RSSI: i32 = 0x1000_0102;

/// WLAN_INTERFACE_INFO
#[repr(C)]
struct Info {
    id: GUID,
    description: [u16; 256],
    etat: i32,
}
const _: () = assert!(std::mem::size_of::<Info>() == 532);

type Ouvrir = unsafe extern "system" fn(u32, *const c_void, *mut u32, *mut HANDLE) -> u32;
type Fermer = unsafe extern "system" fn(HANDLE, *const c_void) -> u32;
type Lister = unsafe extern "system" fn(HANDLE, *const c_void, *mut *mut c_void) -> u32;
type Demander = unsafe extern "system" fn(HANDLE, *const GUID, i32, *const c_void, *mut u32, *mut *mut c_void, *mut i32) -> u32;
type Regler = unsafe extern "system" fn(HANDLE, *const GUID, i32, u32, *const c_void, *const c_void) -> u32;
type Liberer = unsafe extern "system" fn(*const c_void);

/// Une session ouverte auprès du service Wi-Fi de Windows
struct Service {
    client: HANDLE,
    fermer: Fermer,
    lister: Lister,
    demander: Demander,
    regler: Regler,
    liberer: Liberer,
}

// La poignée s'utilise depuis n'importe quel fil
unsafe impl Send for Service {}

impl Service {
    fn ouvrir() -> Option<Self> {
        unsafe {
            let nom: Vec<u16> = "wlanapi.dll\0".encode_utf16().collect();
            let dll = LoadLibraryExW(nom.as_ptr(), std::ptr::null_mut(), LOAD_LIBRARY_SEARCH_SYSTEM32);
            if dll.is_null() {
                return None;
            }
            macro_rules! f {
                ($nom:literal, $t:ty) => {
                    std::mem::transmute::<unsafe extern "system" fn() -> isize, $t>(GetProcAddress(dll, concat!($nom, "\0").as_ptr())?)
                };
            }
            let ouvrir = f!("WlanOpenHandle", Ouvrir);
            let mut s = Service {
                client: std::ptr::null_mut(),
                fermer: f!("WlanCloseHandle", Fermer),
                lister: f!("WlanEnumInterfaces", Lister),
                demander: f!("WlanQueryInterface", Demander),
                regler: f!("WlanSetInterface", Regler),
                liberer: f!("WlanFreeMemory", Liberer),
            };
            let mut version = 0;
            (ouvrir(2, std::ptr::null(), &mut version, &mut s.client) == 0).then_some(s)
        }
    }

    /// Cartes connectées à un réseau
    fn connectees(&self) -> Vec<(GUID, String)> {
        let mut liste = std::ptr::null_mut();
        if unsafe { (self.lister)(self.client, std::ptr::null(), &mut liste) } != 0 || liste.is_null() {
            return vec![];
        }
        // Deux nombres (combien, rang), puis les cartes ; état 1 : connectée
        let cartes = unsafe { std::slice::from_raw_parts(liste.cast::<u8>().add(8).cast::<Info>(), *liste.cast::<u32>() as usize) };
        let l = cartes.iter().filter(|i| i.etat == 1).map(|i| {
            let fin = i.description.iter().position(|c| *c == 0).unwrap_or(256);
            (i.id, String::from_utf16_lossy(&i.description[..fin]))
        }).collect();
        unsafe { (self.liberer)(liste) };
        l
    }

    fn valeur(&self, carte: &GUID, quoi: i32) -> Option<i32> {
        let (mut taille, mut p) = (0u32, std::ptr::null_mut());
        if unsafe { (self.demander)(self.client, carte, quoi, std::ptr::null(), &mut taille, &mut p, std::ptr::null_mut()) } != 0 || p.is_null() {
            return None;
        }
        let v = (taille >= 4).then(|| unsafe { p.cast::<i32>().read_unaligned() });
        unsafe { (self.liberer)(p) };
        v
    }

    fn mettre(&self, carte: &GUID, quoi: i32, actif: bool) -> bool {
        let v = actif as i32;
        unsafe { (self.regler)(self.client, carte, quoi, 4, (&v as *const i32).cast(), std::ptr::null()) == 0 }
    }
}

impl Drop for Service {
    fn drop(&mut self) {
        unsafe { (self.fermer)(self.client, std::ptr::null()) };
    }
}

/// Cartes Wi-Fi connectées ; vide sans Wi-Fi
pub fn lire() -> Vec<Lien> {
    let Some(s) = Service::ouvrir() else { return vec![] };
    s.connectees().into_iter().map(|(id, description)| Lien {
        description,
        canal: s.valeur(&id, CANAL).and_then(|c| u32::try_from(c).ok()).filter(|c| *c > 0),
        signal: s.valeur(&id, RSSI).filter(|s| (-120..0).contains(s)),
    }).collect()
}

/// Session gardée ouverte pendant la partie, et les cartes dont la recherche de réseaux est en pause
static CALME: Mutex<Option<(Service, Vec<GUID>)>> = Mutex::new(None);

/// Pendant une partie, Windows arrête de chercher d'autres réseaux : chaque recherche coupait le jeu un instant.
/// Windows remet tout lui-même si le Wi-Fi se déconnecte.
pub fn calmer() -> bool {
    let Some(s) = Service::ouvrir() else { return false };
    let l: Vec<GUID> = s.connectees().into_iter().map(|c| c.0).filter(|id| {
        let ok = s.mettre(id, RECHERCHE, false);
        // Le pilote donne la priorité à la régularité ; tous ne le gèrent pas
        s.mettre(id, DIRECT, true);
        ok
    }).collect();
    let fait = !l.is_empty();
    *CALME.lock().unwrap() = fait.then_some((s, l));
    fait
}

pub fn rendre() {
    if let Some((s, l)) = CALME.lock().unwrap().take() {
        for id in &l {
            s.mettre(id, DIRECT, false);
            s.mettre(id, RECHERCHE, true);
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn lecture_wifi() {
        println!("LECTURE wifi : {:?}, calme : {}", super::lire(), super::calmer());
        super::rendre();
        assert!(super::CALME.lock().unwrap().is_none());
    }
}
