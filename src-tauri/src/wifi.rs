// Canal et force du signal Wi-Fi. Seulement ces deux valeurs : le nom du réseau et les voisins demandent l'accès à la position depuis Windows 11 24H2.
// wlanapi.dll est chargée à la demande : elle manque sur certains Windows, et l'app doit quand même démarrer.

use std::ffi::c_void;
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
type Liberer = unsafe extern "system" fn(*const c_void);

/// Cartes Wi-Fi connectées ; vide sans Wi-Fi
pub fn lire() -> Vec<Lien> {
    unsafe { lire_brut() }.unwrap_or_default()
}

unsafe fn lire_brut() -> Option<Vec<Lien>> {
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
    let (ouvrir, fermer, lister) = (f!("WlanOpenHandle", Ouvrir), f!("WlanCloseHandle", Fermer), f!("WlanEnumInterfaces", Lister));
    let (demander, liberer) = (f!("WlanQueryInterface", Demander), f!("WlanFreeMemory", Liberer));
    let (mut version, mut client) = (0, std::ptr::null_mut());
    if ouvrir(2, std::ptr::null(), &mut version, &mut client) != 0 {
        return None;
    }
    let mut liste = std::ptr::null_mut();
    let mut l = vec![];
    if lister(client, std::ptr::null(), &mut liste) == 0 && !liste.is_null() {
        let nombre = *liste.cast::<u32>() as usize;
        // Deux nombres (combien, rang), puis les cartes
        for i in std::slice::from_raw_parts(liste.cast::<u8>().add(8).cast::<Info>(), nombre) {
            // 1 : connectée
            if i.etat != 1 {
                continue;
            }
            let valeur = |quoi: i32| {
                let (mut taille, mut p) = (0u32, std::ptr::null_mut());
                if demander(client, &i.id, quoi, std::ptr::null(), &mut taille, &mut p, std::ptr::null_mut()) != 0 || p.is_null() {
                    return None;
                }
                let v = (taille >= 4).then(|| p.cast::<i32>().read_unaligned());
                liberer(p);
                v
            };
            let fin = i.description.iter().position(|c| *c == 0).unwrap_or(256);
            l.push(Lien {
                description: String::from_utf16_lossy(&i.description[..fin]),
                canal: valeur(CANAL).and_then(|c| u32::try_from(c).ok()).filter(|c| *c > 0),
                signal: valeur(RSSI).filter(|s| (-120..0).contains(s)),
            });
        }
        liberer(liste);
    }
    fermer(client, std::ptr::null());
    Some(l)
}

#[cfg(test)]
mod tests {
    #[test]
    fn lecture_wifi() {
        println!("LECTURE wifi : {:?}", super::lire());
    }
}
