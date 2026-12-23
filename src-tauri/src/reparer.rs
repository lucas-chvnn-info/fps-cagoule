// « Vérifier Windows » : les deux outils officiels de Microsoft, l'un après l'autre, avec un verdict clair.
// DISM vérifie (et répare si besoin) la réserve de fichiers sains de Windows, puis SFC remplace les fichiers abîmés.
// Jamais interrompu en route : couper une réparation de Windows est le seul vrai risque.

use serde::Serialize;
use std::collections::BTreeSet;
use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::Mutex;

#[derive(Serialize, Clone, Default, Debug, PartialEq)]
pub struct Etat {
    /// « », « reserve », « reparation », « fichiers » ou « fini »
    pub etape: &'static str,
    pub pct: f32,
    /// « sain », « repare », « reste » ou « rate »
    pub verdict: &'static str,
    pub repares: Vec<String>,
    pub restants: Vec<String>,
}

static ETAT: Mutex<Option<Etat>> = Mutex::new(None);

pub fn etat() -> Etat {
    ETAT.lock().unwrap().clone().unwrap_or_default()
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Reserve {
    Saine,
    Reparable,
    Perdue,
    Inconnue,
}

/// Réponse de DISM, demandée en anglais pour ne pas dépendre de la langue de Windows
pub fn lire_dism(texte: &str) -> Reserve {
    let t = texte.to_lowercase();
    if t.contains("no component store corruption detected") {
        Reserve::Saine
    } else if t.contains("component store is repairable") {
        Reserve::Reparable
    } else if t.contains("component store cannot be repaired") || t.contains("not repairable") {
        Reserve::Perdue
    } else {
        Reserve::Inconnue
    }
}

/// Dernier pourcentage écrit par l'outil. SFC écrit sur deux octets par lettre : les zéros sont retirés avant.
pub fn pourcent(texte: &str) -> Option<f32> {
    let i = texte.rfind('%')?;
    let avant = texte[..i].trim_end();
    let debut = avant.rfind(|c: char| !(c.is_ascii_digit() || c == '.' || c == ',')).map_or(0, |k| k + avant[k..].chars().next().map_or(1, char::len_utf8));
    avant[debut..].replace(',', ".").parse().ok().filter(|v| (0.0..=100.0).contains(v))
}

/// Journal de Windows (CBS.log, toujours en anglais) : (vérification terminée, fichiers réparés, fichiers restés abîmés)
pub fn lire_journal(texte: &str) -> (bool, Vec<String>, Vec<String>) {
    let (mut fini, mut repares, mut restants) = (false, BTreeSet::new(), BTreeSet::new());
    for l in texte.lines().filter(|l| l.contains("[SR]")) {
        // « Cannot repair member file [l:12]'tcpmon.ini' of … »
        let fichier = || l.split_once("]'").or_else(|| l.split_once("]\"")).and_then(|(_, r)| r.split(['\'', '"']).next()).map(|f| f.rsplit('\\').next().unwrap_or(f).to_string());
        if l.contains("Cannot repair") || l.contains("Could not reproject") {
            restants.extend(fichier());
        } else if l.contains("Repairing corrupted file") || l.contains("Repaired file") {
            repares.extend(fichier());
        } else if l.contains("Verify complete") {
            fini = true;
        }
    }
    // Raté au premier passage puis réparé : il n'est plus abîmé
    restants.retain(|f| !repares.contains(f));
    (fini, repares.into_iter().collect(), restants.into_iter().collect())
}

pub fn juger(reserve: Reserve, restauree: bool, fini: bool, repares: &[String], restants: &[String]) -> &'static str {
    if !restants.is_empty() || reserve == Reserve::Perdue || (reserve == Reserve::Reparable && !restauree) {
        "reste"
    } else if !fini {
        "rate"
    } else if !repares.is_empty() || restauree {
        "repare"
    } else {
        "sain"
    }
}

fn noter(f: impl FnOnce(&mut Etat)) {
    f(ETAT.lock().unwrap().get_or_insert_with(Etat::default));
}

/// Lance un outil et suit son pourcentage. Renvoie sa réussite et son texte. `assez` : vrai pour ne pas attendre la fin (tests).
fn suivre(outil: &str, args: &[&str], mut assez: impl FnMut(f32) -> bool) -> Option<(bool, String)> {
    let mut c = Command::new(outil);
    c.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    // Sans console, et en priorité basse : le PC reste utilisable
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000 | 0x4000);
    let mut enfant = c.spawn().ok()?;
    let mut sortie = enfant.stdout.take()?;
    let (mut texte, mut morceau) = (String::new(), [0u8; 512]);
    while let Some(n) = sortie.read(&mut morceau).ok().filter(|n| *n > 0) {
        let propre: Vec<u8> = morceau[..n].iter().copied().filter(|o| *o != 0).collect();
        texte.push_str(&String::from_utf8_lossy(&propre));
        if let Some(p) = pourcent(&texte) {
            noter(|e| e.pct = p);
            if assez(p) {
                let _ = enfant.kill();
                let _ = enfant.wait();
                return Some((true, texte));
            }
        }
    }
    Some((enfant.wait().ok()?.success(), texte))
}

/// Tout le travail : de quelques minutes à une vingtaine. À appeler dans un fil à part.
pub fn lancer() {
    {
        let mut e = ETAT.lock().unwrap();
        if e.as_ref().is_some_and(|e| !matches!(e.etape, "" | "fini")) {
            return;
        }
        *e = Some(Etat { etape: "reserve", ..Etat::default() });
    }
    std::thread::spawn(|| {
        let windows = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let (dism, sfc) = (format!(r"{windows}\System32\Dism.exe"), format!(r"{windows}\System32\sfc.exe"));
        let image = |action: &str| suivre(&dism, &["/English", "/Online", "/Cleanup-Image", action], |_| false);
        let reserve = image("/ScanHealth").map_or(Reserve::Inconnue, |(_, t)| lire_dism(&t));
        let restauree = reserve == Reserve::Reparable && {
            noter(|e| (e.etape, e.pct) = ("reparation", 0.0));
            image("/RestoreHealth").is_some_and(|(ok, _)| ok)
        };
        noter(|e| (e.etape, e.pct) = ("fichiers", 0.0));
        let journal = format!(r"{windows}\Logs\CBS\CBS.log");
        let taille = || std::fs::metadata(&journal).map_or(0, |m| m.len());
        let avant = taille();
        suivre(&sfc, &["/scannow"], |_| false);
        // Windows finit d'écrire son journal juste après
        std::thread::sleep(std::time::Duration::from_secs(2));
        let octets = std::fs::read(&journal).unwrap_or_default();
        // Journal recommencé entre-temps : lu en entier
        let suite = octets.get(avant as usize..).filter(|_| taille() >= avant).unwrap_or(&octets);
        let (fini, repares, restants) = lire_journal(&String::from_utf8_lossy(suite));
        let verdict = juger(reserve, restauree, fini, &repares, &restants);
        noter(|e| *e = Etat { etape: "fini", pct: 100.0, verdict, repares, restants });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reponses_de_dism() {
        assert_eq!(lire_dism("[=====100.0%=====] \r\nNo component store corruption detected.\r\nThe operation completed successfully."), Reserve::Saine);
        assert_eq!(lire_dism("The component store is repairable."), Reserve::Reparable);
        assert_eq!(lire_dism("The component store cannot be repaired."), Reserve::Perdue);
        assert_eq!(lire_dism("Error: 87"), Reserve::Inconnue);
    }

    #[test]
    fn pourcentages() {
        assert_eq!(pourcent("[==      3.8%      ] \r[=====  20.0%   "), Some(20.0));
        assert_eq!(pourcent("La vérification 37% est terminée."), Some(37.0));
        assert_eq!(pourcent("é5,5 %"), Some(5.5));
        assert_eq!(pourcent("5%"), Some(5.0));
        assert_eq!(pourcent("100 fichiers"), None);
        assert_eq!(pourcent("%"), None);
        assert_eq!(pourcent("150%"), None);
    }

    #[test]
    fn journal_de_windows() {
        let l = |t: &str| format!("2026-12-23 06:15:01, Info                  CSI    00000abc [SR] {t}\r\n");
        assert_eq!(lire_journal(&(l("Verifying 100 components") + &l("Verify complete"))), (true, vec![], vec![]));
        let (fini, r, a) = lire_journal(&[
            l("Cannot repair member file [l:12]'tcpmon.ini' of Microsoft-Windows-TCPMon, version 10.0"),
            l("Cannot repair member file [l:12]'tcpmon.ini' of Microsoft-Windows-TCPMon, version 10.0"),
            l(r"Repairing corrupted file \??\C:\WINDOWS\System32\[l:9]'utils.dll' from store"),
            l("Cannot repair member file [l:9]'utils.dll' of X"),
            l("Verify complete"),
            "2026-12-23, Info CBS Cannot repair member file [l:3]'non' (autre outil)".into(),
        ].concat());
        assert!(fini);
        assert_eq!((r, a), (vec!["utils.dll".to_string()], vec!["tcpmon.ini".to_string()]));
        assert_eq!(lire_journal(""), (false, vec![], vec![]));
    }

    #[test]
    fn verdicts() {
        let f = |n: &str| vec![n.to_string()];
        assert_eq!(juger(Reserve::Saine, false, true, &[], &[]), "sain");
        assert_eq!(juger(Reserve::Inconnue, false, true, &[], &[]), "sain");
        assert_eq!(juger(Reserve::Saine, false, true, &f("a"), &[]), "repare");
        assert_eq!(juger(Reserve::Reparable, true, true, &[], &[]), "repare");
        assert_eq!(juger(Reserve::Reparable, false, true, &[], &[]), "reste");
        assert_eq!(juger(Reserve::Saine, false, true, &f("a"), &f("b")), "reste");
        assert_eq!(juger(Reserve::Saine, false, false, &[], &[]), "rate");
    }

    /// Les vrais outils : DISM répond comme prévu, SFC donne un pourcentage (arrêté aussitôt, en lecture seule)
    #[cfg(windows)]
    #[test]
    fn vrais_outils() {
        let (_, t) = suivre("Dism.exe", &["/English", "/Online", "/Cleanup-Image", "/CheckHealth"], |_| false).unwrap();
        println!("reparer, DISM : {t}");
        assert_eq!(lire_dism(&t), Reserve::Saine);
        let mut vu = None;
        let (_, t) = suivre("sfc.exe", &["/verifyonly"], |p| { vu = Some(p); true }).unwrap();
        println!("reparer, SFC : {vu:?} {t}");
        assert!(vu.is_some());
    }
}
