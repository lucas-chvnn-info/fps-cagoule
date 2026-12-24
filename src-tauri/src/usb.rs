// Ce qui est branché en USB : sur quel contrôleur, derrière quel hub, à quelle vitesse, et ce dont l'appareil serait capable.
// Tout vient de Windows (cfgmgr32 et les hubs USB), sans rien envoyer aux appareils.

use crate::accessoires::{presents, propriete, texte, NOM};
use serde::Serialize;
use std::collections::HashMap;
use windows_sys::core::GUID;
use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{CM_Get_Child, CM_Get_Device_IDW, CM_Get_Parent, CM_Get_Sibling, CR_SUCCESS};
use windows_sys::Win32::Devices::Usb::{IOCTL_USB_GET_NODE_CONNECTION_INFORMATION_EX, IOCTL_USB_GET_NODE_CONNECTION_INFORMATION_EX_V2};
use windows_sys::Win32::Foundation::{CloseHandle, DEVPROPKEY, GENERIC_WRITE, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Storage::FileSystem::{CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING};
use windows_sys::Win32::System::IO::DeviceIoControl;

const APPAREIL: u128 = 0xa45c254e_df1c_4efd_8020_67d146a850e0;
const CLASSE: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(APPAREIL), pid: 9 };
/// Numéro de la prise sur son hub
const ADRESSE: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(APPAREIL), pid: 30 };
/// Le nom que l'appareil se donne : « G PRO X SUPERLIGHT » au lieu de « Périphérique d'entrée USB »
const NOM_APPAREIL: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x540b947e_8b40_45bc_a8a2_6a0b894cbda2), pid: 4 };

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Branchement {
    pub nom: String,
    /// souris, clavier, manette, son, camera, disque, reseau, bluetooth, hub ou autre
    pub genre: &'static str,
    /// Rang du contrôleur USB : deux appareils du même partagent son débit
    pub controleur: usize,
    /// Nom du hub externe entre l'appareil et le PC
    pub hub: Option<String>,
    /// 0 : 1,5 Mbit/s ; 1 : 12 ; 2 : 480 ; 3 : 5 Gbit/s ; 4 : 10 et plus ; absent si Windows ne le dit pas
    pub vitesse: Option<u8>,
    /// L'appareil sait aller à 5 Gbit/s ou plus, mais roule en USB 2
    pub bride: bool,
}

/// Genre d'un appareil d'après les classes de tout ce qu'il ajoute à Windows. Une souris de jeu ajoute aussi un clavier :
/// la souris passe d'abord, et un casque passe avant ses touches de volume.
fn genre(classes: &[String]) -> &'static str {
    let a = |c: &str| classes.iter().any(|x| x.eq_ignore_ascii_case(c));
    if a("USBHub") { "hub" }
    else if a("XnaComposite") || a("XboxComposite") { "manette" }
    else if a("Camera") || a("Image") { "camera" }
    else if a("DiskDrive") || a("SCSIAdapter") { "disque" }
    else if a("Bluetooth") { "bluetooth" }
    else if a("Net") { "reseau" }
    else if a("MEDIA") || a("AudioEndpoint") { "son" }
    else if a("Mouse") { "souris" }
    else if a("Keyboard") { "clavier" }
    else { "autre" }
}

fn identifiant(noeud: u32) -> String {
    let mut t = [0u16; 201];
    if unsafe { CM_Get_Device_IDW(noeud, t.as_mut_ptr(), t.len() as u32, 0) } != CR_SUCCESS {
        return String::new();
    }
    String::from_utf16_lossy(&t[..t.iter().position(|c| *c == 0).unwrap_or(0)])
}
fn parent(noeud: u32) -> Option<u32> {
    let mut p = 0;
    (unsafe { CM_Get_Parent(&mut p, noeud, 0) } == CR_SUCCESS).then_some(p)
}

/// Classes de l'appareil et de tout ce qui en dépend. Un hub s'arrête à lui-même : ses appareils ont leur propre ligne.
fn classes(noeud: u32, niveau: u8, l: &mut Vec<String>) {
    let c = propriete(noeud, &CLASSE).map(|o| texte(&o)).unwrap_or_default();
    let service_hub = niveau == 0 && c.eq_ignore_ascii_case("USB") && identifiant_enfant_usb(noeud);
    l.push(if service_hub { "USBHub".into() } else { c });
    if service_hub || niveau > 4 {
        return;
    }
    let mut e = 0;
    let mut suite = unsafe { CM_Get_Child(&mut e, noeud, 0) } == CR_SUCCESS;
    while suite {
        classes(e, niveau + 1, l);
        suite = unsafe { CM_Get_Sibling(&mut e, e, 0) } == CR_SUCCESS;
    }
}

const SERVICE: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(APPAREIL), pid: 6 };
fn identifiant_enfant_usb(noeud: u32) -> bool {
    propriete(noeud, &SERVICE).is_some_and(|o| texte(&o).to_lowercase().starts_with("usbhub"))
}

/// Un hub ouvert pour lui demander l'état de ses prises
struct Hub(HANDLE);
impl Hub {
    fn ouvrir(id: &str) -> Option<Self> {
        let chemin = format!(r"\\?\{}#{{f18a0e88-c30c-11d0-8815-00a0c906bed8}}", id.replace('\\', "#"));
        let z: Vec<u16> = chemin.encode_utf16().chain([0]).collect();
        let h = unsafe { CreateFileW(z.as_ptr(), GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, std::ptr::null(), OPEN_EXISTING, 0, std::ptr::null_mut()) };
        (h != INVALID_HANDLE_VALUE).then_some(Self(h))
    }

    fn demander(&self, code: u32, o: &mut [u8]) -> bool {
        let mut lus = 0;
        let (p, n) = (o.as_mut_ptr(), o.len() as u32);
        unsafe { DeviceIoControl(self.0, code, p.cast(), n, p.cast(), n, &mut lus, std::ptr::null_mut()) != 0 }
    }

    /// (vitesse, bridé) de ce qui est branché sur cette prise
    fn prise(&self, numero: u32) -> (Option<u8>, bool) {
        // USB_NODE_CONNECTION_INFORMATION_EX : numéro (4), descripteur (18), configuration (1), vitesse (1)…, et de la place pour les canaux
        let mut a = vec![0u8; 512];
        a[..4].copy_from_slice(&numero.to_le_bytes());
        let base = self.demander(IOCTL_USB_GET_NODE_CONNECTION_INFORMATION_EX, &mut a).then(|| a[23]).filter(|v| *v <= 3);
        // …_V2 : numéro, taille, protocoles (tous demandés), réponses
        let mut b = [0u8; 16];
        for (i, v) in [numero, 16, 7].into_iter().enumerate() {
            b[i * 4..i * 4 + 4].copy_from_slice(&v.to_le_bytes());
        }
        let drapeaux = if self.demander(IOCTL_USB_GET_NODE_CONNECTION_INFORMATION_EX_V2, &mut b) { b[12] } else { 0 };
        juger_vitesse(base, drapeaux)
    }
}
impl Drop for Hub {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

/// `drapeaux` : 1 roule en USB 3, 2 en est capable, 4 roule à 10 Gbit/s ou plus, 8 en est capable
fn juger_vitesse(base: Option<u8>, drapeaux: u8) -> (Option<u8>, bool) {
    let v = if drapeaux & 4 != 0 { Some(4) } else if drapeaux & 1 != 0 { Some(3) } else { base };
    (v, drapeaux & 1 == 0 && drapeaux & 2 != 0 && base.is_some())
}

pub fn lire() -> Vec<Branchement> {
    let (mut hubs, mut controleurs): (HashMap<u32, Option<Hub>>, Vec<u32>) = Default::default();
    let mut l = vec![];
    for (id, n) in presents(Some("USB")) {
        let haut = id.to_uppercase();
        // Les racines sont les prises du PC ; « &MI_ » : un morceau d'un appareil déjà compté
        if haut.contains("ROOT_HUB") || haut.contains("&MI_") {
            continue;
        }
        let Some(pere) = parent(n) else { continue };
        // On remonte jusqu'à la racine : le premier hub rencontré en route est externe
        let (mut haut_de, mut externe, mut racine) = (pere, None, None);
        for _ in 0..8 {
            let i = identifiant(haut_de).to_uppercase();
            if i.contains("ROOT_HUB") {
                racine = Some(haut_de);
                break;
            }
            if externe.is_none() && identifiant_enfant_usb(haut_de) {
                externe = Some(haut_de);
            }
            match parent(haut_de) {
                Some(p) => haut_de = p,
                None => break,
            }
        }
        let Some(controleur) = racine.and_then(parent) else { continue };
        let rang = controleurs.iter().position(|c| *c == controleur).unwrap_or_else(|| {
            controleurs.push(controleur);
            controleurs.len() - 1
        });
        let mut c = vec![];
        classes(n, 0, &mut c);
        let genre = genre(&c);
        let nom = |n: u32| [&NOM_APPAREIL, &NOM].iter().find_map(|k| propriete(n, k).map(|o| texte(&o).trim().to_string()).filter(|t| !t.is_empty()));
        let port = propriete(n, &ADRESSE).and_then(|o| Some(u32::from_le_bytes(o.get(..4)?.try_into().ok()?)));
        let (vitesse, bride) = match (hubs.entry(pere).or_insert_with(|| Hub::ouvrir(&identifiant(pere))), port) {
            (Some(h), Some(p)) => h.prise(p),
            _ => (None, false),
        };
        l.push(Branchement {
            nom: nom(n).unwrap_or_default(),
            genre,
            controleur: rang,
            hub: externe.and_then(nom),
            vitesse,
            // Un hub USB 3 a toujours une moitié USB 2 : ce n'est pas un mauvais branchement
            bride: bride && genre != "hub",
        });
    }
    l
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn genres() {
        let g = |l: &[&str]| genre(&l.iter().map(|x| x.to_string()).collect::<Vec<_>>());
        assert_eq!(g(&["USB", "HIDClass", "Keyboard", "Mouse"]), "souris");
        assert_eq!(g(&["USB", "MEDIA", "HIDClass"]), "son");
        assert_eq!(g(&["USB", "DiskDrive", "Volume"]), "disque");
        assert_eq!(g(&["USBHub"]), "hub");
        assert_eq!(g(&["USB"]), "autre");
    }

    #[test]
    fn vitesses() {
        assert_eq!(juger_vitesse(Some(2), 0), (Some(2), false));
        assert_eq!(juger_vitesse(Some(2), 2), (Some(2), true));
        assert_eq!(juger_vitesse(Some(3), 3), (Some(3), false));
        assert_eq!(juger_vitesse(Some(3), 0b1111), (Some(4), false));
        assert_eq!(juger_vitesse(None, 2), (None, false));
    }

    #[test]
    fn lecture_usb() {
        let t = std::time::Instant::now();
        let l = lire();
        println!("LECTURE usb : {} appareils en {} ms, {l:?}", l.len(), t.elapsed().as_millis());
    }
}
