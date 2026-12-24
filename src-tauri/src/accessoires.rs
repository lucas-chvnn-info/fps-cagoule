// Batterie des accessoires Bluetooth connectés (casque, souris, manette), telle que Windows l'affiche.
// Ceux branchés sur leur propre clé USB ne la donnent qu'à leur logiciel.

use serde::Serialize;
use std::collections::BTreeMap;
use windows_sys::core::GUID;
use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
    CM_Get_DevNode_PropertyW, CM_Get_Device_ID_ListW, CM_Get_Device_ID_List_SizeW, CM_Locate_DevNodeW, CM_GETIDLIST_FILTER_ENUMERATOR, CM_GETIDLIST_FILTER_PRESENT, CR_BUFFER_SMALL, CR_SUCCESS,
};
use windows_sys::Win32::Foundation::DEVPROPKEY;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Accessoire {
    pub nom: String,
    pub batterie: u8,
}

pub(crate) const NOM: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0xb725f130_47ef_101a_a5f1_02608c9eebac), pid: 10 };
const APPAREIL: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x8c7ed206_3f8a_4827_b3ab_ae9e1faefc6c), pid: 2 };
const BATTERIE: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x104ea319_6ee2_4701_bd47_8ddbf425bbe5), pid: 2 };
const CONNECTE: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x83da6326_97a6_4088_9453_a1923f573b29), pid: 15 };

/// Un même casque a plusieurs entrées dans Windows (son, micro, télécommande) : chacune n'en dit qu'un bout
#[derive(Default, Clone)]
struct Morceau {
    appareil: Vec<u8>,
    nom: String,
    /// L'entrée principale de l'appareil, celle qui porte son vrai nom
    principal: bool,
    batterie: Option<u8>,
    connecte: bool,
}

pub(crate) fn propriete(noeud: u32, cle: &DEVPROPKEY) -> Option<Vec<u8>> {
    let (mut octets, mut taille, mut genre) = (vec![0u8; 512], 512u32, 0u32);
    let mut r = unsafe { CM_Get_DevNode_PropertyW(noeud, cle, &mut genre, octets.as_mut_ptr(), &mut taille, 0) };
    if r == CR_BUFFER_SMALL {
        octets.resize(taille as usize, 0);
        r = unsafe { CM_Get_DevNode_PropertyW(noeud, cle, &mut genre, octets.as_mut_ptr(), &mut taille, 0) };
    }
    (r == CR_SUCCESS && taille > 0).then(|| {
        octets.truncate(taille as usize);
        octets
    })
}

pub(crate) fn texte(octets: &[u8]) -> String {
    let u: Vec<u16> = octets.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|c| *c != 0).collect();
    String::from_utf16_lossy(&u)
}

/// Appareils présents : (identifiant, nœud), d'un seul énumérateur ou de tous
pub(crate) fn presents(enumerateur: Option<&str>) -> Vec<(String, u32)> {
    let filtre: Option<Vec<u16>> = enumerateur.map(|e| e.encode_utf16().chain([0]).collect());
    let (f, options) = match &filtre {
        Some(f) => (f.as_ptr(), CM_GETIDLIST_FILTER_ENUMERATOR | CM_GETIDLIST_FILTER_PRESENT),
        None => (std::ptr::null(), CM_GETIDLIST_FILTER_PRESENT),
    };
    let mut taille = 0u32;
    if unsafe { CM_Get_Device_ID_List_SizeW(&mut taille, f, options) } != CR_SUCCESS || taille == 0 {
        return vec![];
    }
    // Un appareil peut se brancher entre les deux appels
    taille += 2048;
    let mut liste = vec![0u16; taille as usize];
    if unsafe { CM_Get_Device_ID_ListW(f, liste.as_mut_ptr(), taille, options) } != CR_SUCCESS {
        return vec![];
    }
    liste
        .split(|c| *c == 0)
        .filter(|id| !id.is_empty())
        .filter_map(|id| {
            let z: Vec<u16> = id.iter().copied().chain([0]).collect();
            let mut noeud = 0u32;
            (unsafe { CM_Locate_DevNodeW(&mut noeud, z.as_ptr(), 0) } == CR_SUCCESS).then(|| (String::from_utf16_lossy(id), noeud))
        })
        .collect()
}

fn morceaux(enumerateur: &str) -> Vec<Morceau> {
    presents(Some(enumerateur))
        .into_iter()
        .filter_map(|(id, noeud)| {
            Some(Morceau {
                appareil: propriete(noeud, &APPAREIL)?,
                nom: propriete(noeud, &NOM).map(|o| texte(&o)).unwrap_or_default(),
                principal: id.to_uppercase().contains("\\DEV_"),
                batterie: propriete(noeud, &BATTERIE).and_then(|o| o.first().copied()).filter(|b| *b <= 100),
                connecte: propriete(noeud, &CONNECTE).is_some_and(|o| o[0] != 0),
            })
        })
        .collect()
}

/// Recolle les morceaux de chaque appareil. Éteint ou parti : sa dernière batterie connue ne dit plus rien.
fn assembler(morceaux: Vec<Morceau>) -> Vec<Accessoire> {
    let mut appareils: BTreeMap<Vec<u8>, Vec<Morceau>> = BTreeMap::new();
    for m in morceaux {
        appareils.entry(m.appareil.clone()).or_default().push(m);
    }
    let mut l: Vec<Accessoire> = appareils
        .into_values()
        .filter(|a| a.iter().any(|m| m.connecte))
        .filter_map(|a| {
            let batterie = a.iter().find_map(|m| m.batterie)?;
            let nom = a.iter().find(|m| m.principal && !m.nom.is_empty()).or(a.iter().find(|m| !m.nom.is_empty()))?.nom.clone();
            Some(Accessoire { nom, batterie })
        })
        .collect();
    l.sort_by_key(|a| a.batterie);
    l
}

/// Du plus vide au plus plein
pub fn lire() -> Vec<Accessoire> {
    assembler(["BTHENUM", "BTHLE", "BTHLEDEVICE"].iter().flat_map(|e| morceaux(e)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_appareil_en_plusieurs_morceaux() {
        let m = |a: u8, nom: &str, principal, batterie, connecte| Morceau { appareil: vec![a], nom: nom.into(), principal, batterie, connecte };
        let l = assembler(vec![
            m(1, "Casque Hands-Free AG", false, Some(15), false),
            m(1, "Casque", true, None, true),
            m(2, "Souris éteinte", true, Some(4), false),
            m(3, "Manette", true, Some(80), true),
            m(4, "Clavier sans info", true, None, true),
        ]);
        assert_eq!(l, [Accessoire { nom: "Casque".into(), batterie: 15 }, Accessoire { nom: "Manette".into(), batterie: 80 }]);
    }

    #[test]
    fn lecture_reelle() {
        let d = std::time::Instant::now();
        let usb = morceaux("USB").len() + morceaux("ACPI").len();
        println!("accessoires : {:?}, {usb} autres appareils lus en {:?}", lire(), d.elapsed());
        assert!(usb > 0, "la lecture des appareils ne marche pas");
    }
}
