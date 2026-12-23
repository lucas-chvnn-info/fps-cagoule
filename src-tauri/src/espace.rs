// Où part la place sur les disques : jeux installés, clips, reste. Lecture seule.

use serde::Serialize;
use std::path::Path;
use std::time::{Duration, Instant};

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
pub struct Element {
    pub nom: String,
    pub dossier: String,
    pub octets: u64,
    /// Launcher du jeu
    pub source: String,
    /// Dernière partie connue (secondes Unix) ; rien si personne ne le sait
    pub joue: Option<u64>,
}

/// Dernier lancement des programmes d'après Windows (dossier Prefetch) : (nom de fichier en majuscules, secondes Unix)
pub fn lancements() -> Vec<(String, u64)> {
    let dossier = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into()) + r"\Prefetch";
    let l: Vec<(String, u64)> = std::fs::read_dir(dossier)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let date = e.metadata().ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();
            Some((programme_prefetch(&e.file_name().to_string_lossy())?, date))
        })
        .collect();
    let maintenant = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    si_a_jour(l, maintenant)
}

/// Suivi coupé (réglage courant sur un PC de jeu) : les dates restent figées et un jeu lancé hier semblerait oublié
fn si_a_jour(l: Vec<(String, u64)>, maintenant: u64) -> Vec<(String, u64)> {
    let recent = l.iter().any(|x| x.1 + 3 * 86400 > maintenant);
    if recent { l } else { vec![] }
}

/// « RAINBOWSIX.EXE-1A2B3C4D.pf » → « RAINBOWSIX.EXE »
fn programme_prefetch(fichier: &str) -> Option<String> {
    let f = fichier.to_uppercase();
    Some(f.strip_suffix(".PF")?.rsplit_once('-')?.0.to_string())
}

/// Dernier lancement d'un des exécutables du jeu. Windows coupe les noms à 29 lettres.
pub fn dernier_lancement(lancements: &[(String, u64)], exes: &[String]) -> Option<u64> {
    let exes: Vec<String> = exes.iter().map(|e| e.to_uppercase().chars().take(29).collect()).collect();
    lancements.iter().filter(|(n, _)| exes.contains(n)).map(|l| l.1).max()
}

#[derive(Serialize, Debug)]
pub struct Disque {
    /// « C: »
    pub lettre: String,
    pub total: u64,
    pub libre: u64,
    /// Du plus lourd au plus léger
    pub jeux: Vec<Element>,
    /// Lecture arrêtée avant la fin : les tailles sont des minimums
    pub partiel: bool,
    /// Disque dur à plateaux ; rien si Windows ne le dit pas
    pub rotatif: Option<bool>,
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

/// Disque dur à plateaux ou SSD, d'après le disque lui-même
#[cfg(windows)]
fn rotatif(lettre: &str) -> Option<bool> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::Storage::FileSystem::{CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING};
    use windows_sys::Win32::System::Ioctl::{StorageDeviceSeekPenaltyProperty, IOCTL_STORAGE_QUERY_PROPERTY, STORAGE_PROPERTY_QUERY};
    use windows_sys::Win32::System::IO::DeviceIoControl;
    let nom: Vec<u16> = format!(r"\\.\{lettre}").encode_utf16().chain([0]).collect();
    unsafe {
        let h = CreateFileW(nom.as_ptr(), 0, FILE_SHARE_READ | FILE_SHARE_WRITE, std::ptr::null(), OPEN_EXISTING, 0, std::ptr::null_mut());
        if h == INVALID_HANDLE_VALUE {
            return None;
        }
        let mut q: STORAGE_PROPERTY_QUERY = std::mem::zeroed();
        q.PropertyId = StorageDeviceSeekPenaltyProperty;
        // Version, taille, puis un octet : vrai si la tête de lecture doit se déplacer
        let (mut d, mut ecrits) = ([0u32; 3], 0u32);
        let ok = DeviceIoControl(h, IOCTL_STORAGE_QUERY_PROPERTY, &q as *const _ as _, std::mem::size_of_val(&q) as u32, d.as_mut_ptr().cast(), 12, &mut ecrits, std::ptr::null_mut());
        CloseHandle(h);
        (ok != 0 && ecrits >= 9).then_some(d[2] & 0xff != 0)
    }
}

/// Disques du PC et leur place libre, sans mesurer les jeux : immédiat
#[cfg(windows)]
pub fn volumes() -> Vec<Disque> {
    use windows_sys::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives};
    const FIXE: u32 = 3;
    let masque = unsafe { GetLogicalDrives() };
    (0..26)
        .filter(|i| masque & (1 << i) != 0)
        .filter_map(|i| {
            let lettre = format!("{}:", (b'A' + i as u8) as char);
            let racine: Vec<u16> = format!("{lettre}\\").encode_utf16().chain([0]).collect();
            let (mut libre, mut total, mut x) = (0, 0, 0);
            unsafe { GetDriveTypeW(racine.as_ptr()) == FIXE && GetDiskFreeSpaceExW(racine.as_ptr(), &mut libre, &mut total, &mut x) != 0 && total > 0 }
                .then(|| Disque { rotatif: rotatif(&lettre), lettre, total, libre, jeux: vec![], partiel: false })
        })
        .collect()
}

#[cfg(windows)]
pub fn disques(jeux: Vec<(String, String)>) -> Vec<Disque> {
    let fin = Instant::now() + Duration::from_secs(25);
    let mut liste = volumes();
    for (nom, dossier) in sans_imbriques(jeux) {
        let Some(d) = lettre(&dossier).and_then(|l| liste.iter_mut().find(|d| d.lettre == l)) else { continue };
        let (octets, fini) = taille(Path::new(&dossier), fin);
        d.partiel |= !fini;
        if octets > 0 {
            d.jeux.push(Element { nom, dossier, octets, ..Default::default() });
        }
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
    fn dernier_lancement_d_un_jeu() {
        assert_eq!(programme_prefetch("RAINBOWSIX.EXE-1A2B3C4D.pf").as_deref(), Some("RAINBOWSIX.EXE"));
        assert_eq!(programme_prefetch("Layout.ini"), None);
        let l = [("RAINBOWSIX.EXE".to_string(), 50), ("RAINBOWSIX_VULKAN.EXE".to_string(), 90), ("UN-JEU-AU-NOM-VRAIMENT-TROP-L".to_string(), 7)];
        assert_eq!(dernier_lancement(&l, &["RainbowSix.exe".into(), "RainbowSix_Vulkan.exe".into()]), Some(90));
        assert_eq!(dernier_lancement(&l, &["Un-Jeu-Au-Nom-Vraiment-Trop-Long.exe".into()]), Some(7));
        assert_eq!(dernier_lancement(&l, &["autre.exe".into()]), None);
        assert_eq!(si_a_jour(l.to_vec(), 1000), l);
        assert!(si_a_jour(l.to_vec(), 10 * 86400).is_empty());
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
        let l = disques(vec![]);
        println!("{}", serde_json::to_string(&l).unwrap());
        assert!(l.iter().any(|d| d.lettre == "C:" && d.libre < d.total));
        println!("{} lancements connus de Windows", lancements().len());
    }
}
