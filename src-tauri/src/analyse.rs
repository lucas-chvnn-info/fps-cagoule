// L'analyse du PC : le matériel et Windows, lus directement (materiel.rs), et à part la santé des disques, plus lente.

use serde_json::{json, Value};
use windows_sys::core::GUID;
use windows_sys::Win32::Foundation::DEVPROPKEY;

/// Watercoolings et contrôleurs de ventilateurs branchés en USB
const REFROIDISSEMENT: [&str; 12] = ["1E71", "1B1C", "0B05", "2433", "0DB0", "0CF2", "0416", "3633", "2516", "1044", "264A", "0C70"];
const NOM_APPAREIL: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x540b947e_8b40_45bc_a8a2_6a0b894cbda2), pid: 4 };

pub fn lire() -> Value {
    let mut a = crate::materiel::lire();
    a["demarrage"] = crate::demarrage::liste().iter().filter(|p| p.actif).map(|p| json!({ "nom": p.nom, "commande": p.commande, "emplacement": p.source })).collect();
    a["limitesDemarrage"] = crate::tweaks::limites_demarrage().into_iter().map(|(cle, valeur)| json!({ "cle": cle, "valeur": valeur })).collect();
    a["vbs"] = json!(if noyau_isole() { 2 } else { 0 });
    a["refroidissement"] = refroidissement();
    a
}

/// Disques, avec leur usure et leur santé : `disques`, `lecteurSysteme`, `typeDisqueSysteme`
pub fn disques() -> Result<Value, String> {
    crate::ps::lire_json(include_str!("disques.ps1"))
}

/// Marque et modèle seulement, jamais le numéro de série
fn refroidissement() -> Value {
    crate::accessoires::presents(Some("USB")).into_iter().filter_map(|(id, noeud)| {
        let id = id.to_uppercase();
        // USB\VID_1E71&PID_300E\… : l'appareil entier, pas ses morceaux (« &MI_00 »)
        let m = id.split('\\').nth(1)?;
        let (marque, modele) = m.strip_prefix("VID_")?.split_once("&PID_")?;
        (REFROIDISSEMENT.contains(&marque) && modele.len() == 4).then(|| {
            let nom = crate::accessoires::propriete(noeud, &NOM_APPAREIL).map(|o| crate::accessoires::texte(&o)).unwrap_or_default();
            json!({ "id": format!("{marque}:{modele}"), "nom": nom.trim() })
        })
    }).collect()
}

/// Isolation du noyau (VBS) en marche
fn noyau_isole() -> bool {
    #[link(name = "ntdll")]
    extern "system" {
        fn NtQuerySystemInformation(genre: i32, donnees: *mut u8, taille: u32, lus: *mut u32) -> i32;
    }
    // SystemIsolatedUserModeInformation : le premier bit dit que le noyau sécurisé tourne
    let (mut d, mut lus) = ([0u8; 16], 0u32);
    unsafe { NtQuerySystemInformation(165, d.as_mut_ptr(), 16, &mut lus) == 0 && d[0] & 1 == 1 }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// La lecture directe dit la même chose que l'ancienne, par PowerShell
    #[test]
    fn comme_powershell() {
        let debut = std::time::Instant::now();
        let n = lire();
        println!("LECTURE analyse : {} ms : {n}", debut.elapsed().as_millis());
        let avant = include_str!("analyse-avant.ps1");
        let (commun, _) = avant.split_once("$os =").unwrap();
        let a = crate::ps::lire_json(&format!("{commun}\n{}", avant.split("#=== partie").nth(1).unwrap())).unwrap();
        println!("LECTURE analyse par PowerShell : {a}");
        assert_eq!(n["vbs"] == 2, a["vbs"] == 2, "isolation du noyau : {} et {}", n["vbs"], a["vbs"]);
        assert_eq!(n["limitesDemarrage"], a["limitesDemarrage"]);
        assert_eq!(n["refroidissement"], a["refroidissement"]);
        let d = disques().unwrap();
        assert!(d["disques"].as_array().is_some_and(|l| !l.is_empty()) && d["lecteurSysteme"].is_string(), "{d}");
    }
}
