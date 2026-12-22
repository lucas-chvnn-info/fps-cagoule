// Où part la place sur les disques : jeux installés, clips, reste. Lecture seule.

use serde::Serialize;
use std::path::Path;
use std::time::{Duration, Instant};

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Element {
    pub nom: String,
    pub dossier: String,
    pub octets: u64,
}

#[derive(Serialize, Debug)]
pub struct Disque {
    /// « C: »
    pub lettre: String,
    pub total: u64,
    pub libre: u64,
    /// Du plus lourd au plus léger
    pub jeux: Vec<Element>,
    pub clips: u64,
    /// Lecture arrêtée avant la fin : les tailles sont des minimums
    pub partiel: bool,
}

/// Taille d'un dossier, sans suivre les liens (un raccourci de dossier serait compté deux fois). `None` après `fin`.
pub fn taille(dossier: &Path, fin: Instant) -> (u64, bool) {
    let (mut total, mut pile) = (0, vec![dossier.to_path_buf()]);
    while let Some(d) = pile.pop() {
        if Instant::now() > fin {
            return (total, false);
        }
        for e in std::fs::read_dir(&d).into_iter().flatten().flatten() {
            let Ok(genre) = e.file_type() else { continue };
            if genre.is_dir() {
                pile.push(e.path());
            } else if genre.is_file() {
                total += e.metadata().map_or(0, |m| m.len());
            }
        }
    }
    (total, true)
}

/// Lettre du disque d'un chemin (« c:\Jeux » → « C: ») ; rien pour un dossier du réseau
pub fn lettre(chemin: &str) -> Option<String> {
    let b = chemin.trim_start_matches(r"\\?\").as_bytes();
    (b.len() >= 2 && b[1] == b':' && b[0].is_ascii_alphabetic()).then(|| format!("{}:", (b[0] as char).to_ascii_uppercase()))
}

/// Un dossier rangé dans un autre déjà compté ne l'est pas deux fois
pub fn sans_imbriques(mut jeux: Vec<(String, String)>) -> Vec<(String, String)> {
    let cle = |d: &str| format!("{}\\", d.replace('/', "\\").trim_end_matches('\\').to_lowercase());
    jeux.sort_by_key(|j| cle(&j.1).len());
    let mut gardes: Vec<(String, String)> = vec![];
    for j in jeux {
        if !gardes.iter().any(|g| cle(&j.1).starts_with(&cle(&g.1))) {
            gardes.push(j);
        }
    }
    gardes
}

#[cfg(windows)]
pub fn disques(jeux: Vec<(String, String)>, clips: &[std::path::PathBuf]) -> Vec<Disque> {
    use windows_sys::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives};
    const FIXE: u32 = 3;
    let fin = Instant::now() + Duration::from_secs(25);
    let masque = unsafe { GetLogicalDrives() };
    let mut liste: Vec<Disque> = (0..26)
        .filter(|i| masque & (1 << i) != 0)
        .filter_map(|i| {
            let lettre = format!("{}:", (b'A' + i as u8) as char);
            let racine: Vec<u16> = format!("{lettre}\\").encode_utf16().chain([0]).collect();
            let (mut libre, mut total, mut x) = (0, 0, 0);
            unsafe { GetDriveTypeW(racine.as_ptr()) == FIXE && GetDiskFreeSpaceExW(racine.as_ptr(), &mut libre, &mut total, &mut x) != 0 && total > 0 }
                .then_some(Disque { lettre, total, libre, jeux: vec![], clips: 0, partiel: false })
        })
        .collect();
    for (nom, dossier) in sans_imbriques(jeux) {
        let Some(d) = lettre(&dossier).and_then(|l| liste.iter_mut().find(|d| d.lettre == l)) else { continue };
        let (octets, fini) = taille(Path::new(&dossier), fin);
        d.partiel |= !fini;
        if octets > 0 {
            d.jeux.push(Element { nom, dossier, octets });
        }
    }
    // Le dossier de secours peut être rangé dans le dossier choisi
    for (_, c) in sans_imbriques(clips.iter().map(|c| (String::new(), c.to_string_lossy().into_owned())).collect()) {
        let Some(d) = lettre(&c).and_then(|l| liste.iter_mut().find(|d| d.lettre == l)) else { continue };
        let (octets, fini) = taille(Path::new(&c), fin);
        d.clips += octets;
        d.partiel |= !fini;
    }
    for d in &mut liste {
        d.jeux.sort_by_key(|j| std::cmp::Reverse(j.octets));
    }
    liste
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lettres_et_dossiers_imbriques() {
        assert_eq!(lettre(r"d:\Jeux\R6").as_deref(), Some("D:"));
        assert_eq!(lettre(r"\\192.168.1.204\fichiers"), None);
        assert_eq!(lettre(""), None);
        let j = |n: &str, d: &str| (n.to_string(), d.to_string());
        let l = sans_imbriques(vec![j("Extension", r"C:\Jeux\Mon Jeu\DLC"), j("Mon Jeu", r"c:\jeux\mon jeu\"), j("Mon Jeu 2", r"C:\Jeux\Mon Jeu 2")]);
        assert_eq!(l.iter().map(|x| x.0.as_str()).collect::<Vec<_>>(), ["Mon Jeu", "Mon Jeu 2"]);
    }

    #[test]
    fn taille_d_un_dossier() {
        let d = std::env::temp_dir().join(format!("fpsc-espace-{}", std::process::id()));
        std::fs::create_dir_all(d.join("a/b")).unwrap();
        std::fs::write(d.join("x.bin"), [0; 100]).unwrap();
        std::fs::write(d.join("a/b/y.bin"), [0; 50]).unwrap();
        assert_eq!(taille(&d, Instant::now() + Duration::from_secs(5)), (150, true));
        assert!(!taille(&d, Instant::now() - Duration::from_millis(1)).1);
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn disques_reels() {
        let l = disques(vec![], &[]);
        println!("{}", serde_json::to_string(&l).unwrap());
        assert!(l.iter().any(|d| d.lettre == "C:" && d.libre < d.total));
    }
}
