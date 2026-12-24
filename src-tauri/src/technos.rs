// Ce qu'un jeu embarque pour gagner des FPS : DLSS, FSR, XeSS, Reflex… reconnu à ses fichiers, sans rien ouvrir du jeu.
// Lancé à l'ouverture de la fiche d'un jeu. Un jeu peut aussi les avoir dans son exécutable : on ne dit donc jamais « absent ».

use serde::Serialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Serialize, Debug, PartialEq)]
pub struct Techno {
    pub id: &'static str,
    /// Version du fichier (DLSS, XeSS) ou génération connue par son nom (FSR)
    pub version: Option<String>,
}

/// (techno, génération quand le nom du fichier la donne)
fn reconnaitre(fichier: &str) -> Option<(&'static str, Option<&'static str>)> {
    let f = fichier.to_ascii_lowercase();
    Some(match f.as_str() {
        "nvngx_dlss.dll" => ("dlss", None),
        "nvngx_dlssg.dll" => ("dlss-images", None),
        "libxess.dll" | "libxess_dx11.dll" => ("xess", None),
        "libxess_fg.dll" => ("xess-images", None),
        "sl.reflex.dll" | "nvlowlatencyvk.dll" => ("reflex", None),
        "amd_fidelityfx_upscaler_dx12.dll" => ("fsr", Some("4")),
        "amd_fidelityfx_dx12.dll" | "amd_fidelityfx_vk.dll" => ("fsr", Some("3.1")),
        "amd_fidelityfx_framegeneration_dx12.dll" => ("fsr-images", None),
        "dstorage.dll" => ("directstorage", None),
        _ if f.ends_with(".dll") && f.starts_with("ffx_fsr3") => ("fsr", Some("3")),
        _ if f.ends_with(".dll") && f.starts_with("ffx_fsr2") => ("fsr", Some("2")),
        _ => return None,
    })
}

/// « 3.7.10.0 » → [3, 7, 10, 0], pour garder la plus récente quand le jeu en a plusieurs
fn nombres(v: &str) -> Vec<u32> {
    v.split('.').map(|x| x.parse().unwrap_or(0)).collect()
}

/// Dossier à parcourir pour un jeu ajouté à la main : celui de l'exe, ou la racine quand c'est un jeu Unreal
/// (…\Jeu\Binaries\Win64\jeu.exe : les fichiers communs sont à côté de « Jeu »)
pub fn racine(exe: &Path) -> Option<PathBuf> {
    let d = exe.parent()?;
    let nom = |p: &Path| p.file_name().map(|n| n.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    let unreal = nom(d).starts_with("win") && d.parent().is_some_and(|p| nom(p) == "binaries");
    let r = if unreal { d.ancestors().nth(3)? } else { d };
    // Jamais un disque entier
    r.parent().is_some().then(|| r.to_path_buf())
}

pub fn chercher(dossier: &Path, version: impl Fn(&Path) -> Option<String>) -> Vec<Techno> {
    let mut trouves: BTreeMap<&'static str, Option<String>> = BTreeMap::new();
    let mut pile = vec![(dossier.to_path_buf(), 0u8)];
    let mut vus = 0usize;
    while let Some((d, profondeur)) = pile.pop() {
        let Ok(entrees) = std::fs::read_dir(&d) else { continue };
        for e in entrees.flatten() {
            vus += 1;
            if vus > 60_000 {
                pile.clear();
                break;
            }
            let Ok(genre) = e.file_type() else { continue };
            if genre.is_dir() {
                // Unreal range DLSS huit dossiers plus bas
                if profondeur < 10 {
                    pile.push((e.path(), profondeur + 1));
                }
                continue;
            }
            let Some((id, generation)) = reconnaitre(&e.file_name().to_string_lossy()) else { continue };
            let v = generation.map(String::from).or_else(|| version(&e.path()));
            let garde = trouves.entry(id).or_default();
            if v.as_deref().map(nombres) > garde.as_deref().map(nombres) {
                *garde = v;
            }
        }
    }
    trouves.into_iter().map(|(id, version)| Techno { id, version }).collect()
}

/// Version écrite dans un .dll ou un .exe
#[cfg(windows)]
pub fn version_fichier(chemin: &Path) -> Option<String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW, VS_FIXEDFILEINFO};
    let c: Vec<u16> = chemin.as_os_str().encode_wide().chain([0]).collect();
    unsafe {
        let taille = GetFileVersionInfoSizeW(c.as_ptr(), std::ptr::null_mut());
        if taille == 0 {
            return None;
        }
        let mut donnees = vec![0u8; taille as usize];
        if GetFileVersionInfoW(c.as_ptr(), 0, taille, donnees.as_mut_ptr().cast()) == 0 {
            return None;
        }
        let (mut p, mut n) = (std::ptr::null_mut(), 0u32);
        if VerQueryValueW(donnees.as_ptr().cast(), [b'\\' as u16, 0].as_ptr(), &mut p, &mut n) == 0 || (n as usize) < std::mem::size_of::<VS_FIXEDFILEINFO>() {
            return None;
        }
        let i = std::ptr::read_unaligned(p as *const VS_FIXEDFILEINFO);
        Some(format!("{}.{}.{}.{}", i.dwFileVersionMS >> 16, i.dwFileVersionMS & 0xffff, i.dwFileVersionLS >> 16, i.dwFileVersionLS & 0xffff))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fichiers_reconnus() {
        let d = std::env::temp_dir().join(format!("fps-cagoule-technos-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        let profond = d.join("Engine/Plugins/Runtime/Nvidia/DLSS/Binaries/ThirdParty/Win64");
        std::fs::create_dir_all(&profond).unwrap();
        std::fs::create_dir_all(d.join("Jeu/Binaries/Win64")).unwrap();
        for f in ["nvngx_dlss.dll", "nvngx_dlssg.dll"] {
            std::fs::write(profond.join(f), "310").unwrap();
        }
        // Une ancienne version traîne à côté : la plus récente est gardée
        std::fs::write(d.join("Jeu/Binaries/Win64/NVNGX_DLSS.DLL"), "3").unwrap();
        for f in ["ffx_fsr2_api_x64.dll", "amd_fidelityfx_dx12.dll", "sl.reflex.dll", "jeu.exe", "ffx_fsr3.txt"] {
            std::fs::write(d.join("Jeu/Binaries/Win64").join(f), "").unwrap();
        }
        let l = chercher(&d, |p| std::fs::read_to_string(p).ok().filter(|t| !t.is_empty()).map(|t| format!("{t}.7.10.0")));
        let vu: Vec<_> = l.iter().map(|t| (t.id, t.version.as_deref())).collect();
        assert_eq!(vu, [("dlss", Some("310.7.10.0")), ("dlss-images", Some("310.7.10.0")), ("fsr", Some("3.1")), ("reflex", None)]);
        assert_eq!(racine(&d.join("Jeu/Binaries/Win64/jeu.exe")).as_deref(), Some(d.as_path()));
        assert_eq!(racine(&d.join("Jeu/jeu.exe")), Some(d.join("Jeu")));
        assert_eq!(racine(Path::new("/jeu.exe")), None);
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn version_lue_comme_powershell() {
        // Pas kernel32 : Windows ment sur sa version aux programmes sans manifeste
        let f = r"C:\Windows\System32\curl.exe";
        let v = version_fichier(Path::new(f)).unwrap();
        let p = crate::ps::lire_json(&format!("$v = (Get-Item '{f}').VersionInfo; [ordered]@{{ v = \"$($v.FileMajorPart).$($v.FileMinorPart).$($v.FileBuildPart).$($v.FilePrivatePart)\" }} | ConvertTo-Json")).unwrap();
        println!("LECTURE version : {v} / {p}");
        assert_eq!(p["v"], v.as_str());
    }
}
