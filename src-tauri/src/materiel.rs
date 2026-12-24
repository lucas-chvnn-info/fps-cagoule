// Le PC lu directement auprès de Windows et du BIOS, sans PowerShell : quelques millisecondes.

use crate::{accessoires, smbios, systeme};
use serde_json::{json, Value};
use windows_sys::core::GUID;
use windows_sys::Win32::Foundation::DEVPROPKEY;
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
use winreg::RegKey;

const PILOTE: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0), pid: 11 };
const ECRANS: &str = "{4d36e968-e325-11ce-bfc1-08002be10318}";

pub fn lire() -> Value {
    let b = table_bios();
    let nt = cle(HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
    let build = nt.as_ref().and_then(|k| k.get_value::<String, _>("CurrentBuildNumber").ok()).unwrap_or_default();
    let cpu = cle(HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
    let (coeurs, l2, l3) = coeurs();
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get());
    let plan = plan();
    json!({
        "os": {
            "nom": format!("Microsoft {}", nom_windows(&nt, &build)), "version": format!("10.0.{build}"), "build": build,
            "ramTotaleKo": systeme::memoire_totale() / 1024, "ramLibreKo": systeme::memoire_libre() / 1024,
            "joursAllume": (systeme::allume_depuis() as f64 / 8640.0).round() / 10.0,
        },
        "cpu": {
            "nom": systeme::info_processeur().nom, "coeurs": if coeurs > 0 { coeurs } else { threads }, "threads": threads,
            "mhz": cpu.and_then(|k| k.get_value::<u32, _>("~MHz").ok()),
            "socket": b.socket, "l2Ko": l2, "l3Ko": l3, "virtualisation": virtualisation(),
        },
        "gpus": cartes(),
        "ram": b.barrettes.iter().map(|r| json!({
            "capacite": r.octets, "vitesse": r.vitesse, "vitesseReelle": r.reglee, "emplacement": r.emplacement, "tension": r.tension,
            "type": r.type_, "fabricant": r.fabricant, "reference": r.reference,
        })).collect::<Vec<_>>(),
        "volumes": crate::espace::volumes().iter().map(|v| json!({ "lettre": v.lettre, "taille": v.total, "libre": v.libre })).collect::<Vec<_>>(),
        "plan": { "guid": plan.0, "nom": plan.1, "mode": cle(HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes")
            .and_then(|k| k.get_value::<String, _>("ActiveOverlayAcPowerScheme").ok()).unwrap_or_default().to_lowercase() },
        "reglages": {
            "modeJeu": nombre(HKEY_CURRENT_USER, r"Software\Microsoft\GameBar", "AutoGameModeEnabled"),
            "gameDvr": nombre(HKEY_CURRENT_USER, r"System\GameConfigStore", "GameDVR_Enabled"),
            "hags": nombre(HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\GraphicsDrivers", "HwSchMode"),
            "accelerationSouris": cle(HKEY_CURRENT_USER, r"Control Panel\Mouse").and_then(|k| k.get_value::<String, _>("MouseSpeed").ok()),
        },
        "carteMere": format!("{} {}", b.carte_fabricant, b.carte_modele).trim(),
        "bios": b.bios, "dateBios": b.date_bios, "emplacementsRam": b.emplacements,
        "detail": 3, "portable": systeme::alimentation().portable, "date": maintenant(),
    })
}

fn cle(racine: winreg::HKEY, chemin: &str) -> Option<RegKey> {
    RegKey::predef(racine).open_subkey(chemin).ok()
}

fn nombre(racine: winreg::HKEY, chemin: &str, nom: &str) -> Option<u32> {
    cle(racine, chemin)?.get_value(nom).ok()
}

pub fn table_bios() -> smbios::Infos {
    use windows_sys::Win32::System::SystemInformation::GetSystemFirmwareTable;
    const RSMB: u32 = u32::from_be_bytes(*b"RSMB");
    let taille = unsafe { GetSystemFirmwareTable(RSMB, 0, std::ptr::null_mut(), 0) };
    let mut b = vec![0u8; taille as usize];
    let lus = unsafe { GetSystemFirmwareTable(RSMB, 0, b.as_mut_ptr(), taille) } as usize;
    // 8 octets d'en-tête : versions, puis longueur
    smbios::lire(b.get(8..lus.min(b.len())).unwrap_or(&[]))
}

/// « Windows 11 Famille », dans la langue de Windows
fn nom_windows(nt: &Option<RegKey>, build: &str) -> String {
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32};
    type Marque = unsafe extern "system" fn(*const u16) -> *mut u16;
    let z = |t: &str| t.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let nom = unsafe {
        let dll = LoadLibraryExW(z("winbrand.dll").as_ptr(), std::ptr::null_mut(), LOAD_LIBRARY_SEARCH_SYSTEM32);
        let f = if dll.is_null() { None } else { GetProcAddress(dll, c"BrandingFormatString".as_ptr().cast()) };
        f.and_then(|f| {
            let p = std::mem::transmute::<unsafe extern "system" fn() -> isize, Marque>(f)(z("%WINDOWS_LONG%").as_ptr());
            (!p.is_null()).then(|| {
                let n = (0..200).take_while(|i| *p.add(*i) != 0).count();
                let t = String::from_utf16_lossy(std::slice::from_raw_parts(p, n));
                GlobalFree(p.cast());
                t.trim().to_string()
            })
        })
    };
    nom.filter(|n| n.starts_with("Windows")).unwrap_or_else(|| {
        let n: String = nt.as_ref().and_then(|k| k.get_value("ProductName").ok()).unwrap_or_else(|| "Windows".into());
        // Le registre de Windows 11 dit encore « Windows 10 »
        if build.parse::<u32>().is_ok_and(|b| b >= 22000) { n.replace("Windows 10", "Windows 11") } else { n }
    })
}

/// Cœurs du processeur, et ses caches L2 et L3 en Ko
fn coeurs() -> (usize, u32, u32) {
    use windows_sys::Win32::System::SystemInformation::{GetLogicalProcessorInformation, RelationCache, RelationProcessorCore, SYSTEM_LOGICAL_PROCESSOR_INFORMATION as Info};
    let mut taille = 0u32;
    unsafe { GetLogicalProcessorInformation(std::ptr::null_mut(), &mut taille) };
    let mut l: Vec<Info> = vec![unsafe { std::mem::zeroed() }; taille as usize / std::mem::size_of::<Info>()];
    if unsafe { GetLogicalProcessorInformation(l.as_mut_ptr(), &mut taille) } == 0 {
        return (0, 0, 0);
    }
    let cache = |niveau| l.iter().filter(|i| i.Relationship == RelationCache).map(|i| unsafe { i.Anonymous.Cache }).filter(|c| c.Level == niveau).map(|c| c.Size / 1024).sum();
    (l.iter().filter(|i| i.Relationship == RelationProcessorCore).count(), cache(2), cache(3))
}

/// Permise par le BIOS, ou déjà utilisée par Windows
fn virtualisation() -> bool {
    use windows_sys::Win32::System::Threading::IsProcessorFeaturePresent;
    const PERMISE: u32 = 21;
    #[cfg(target_arch = "x86_64")]
    let utilisee = std::arch::x86_64::__cpuid(1).ecx >> 31 == 1;
    #[cfg(not(target_arch = "x86_64"))]
    let utilisee = false;
    utilisee || unsafe { IsProcessorFeaturePresent(PERMISE) } != 0
}

fn plan() -> (Option<String>, Option<String>) {
    use windows_sys::Win32::System::Power::PowerReadFriendlyName;
    let Some((g, texte)) = systeme::plan_actuel() else { return (None, None) };
    let (mut nom, mut taille) = ([0u16; 256], 512u32);
    let lu = unsafe { PowerReadFriendlyName(std::ptr::null_mut(), &g, std::ptr::null(), std::ptr::null(), nom.as_mut_ptr().cast(), &mut taille) } == 0;
    let n = nom.iter().position(|c| *c == 0).unwrap_or(0);
    (Some(texte), (lu && n > 0).then(|| String::from_utf16_lossy(&nom[..n])))
}

fn maintenant() -> String {
    let mut t = unsafe { std::mem::zeroed() };
    unsafe { windows_sys::Win32::System::SystemInformation::GetLocalTime(&mut t) };
    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond)
}

/// Cartes graphiques présentes : identifiant, nœud, et clé du registre de leur pilote
pub fn pilotes_graphiques(bus: &[&str]) -> Vec<(String, u32, RegKey)> {
    bus.iter().flat_map(|e| accessoires::presents(Some(e))).filter_map(|(id, noeud)| {
        // « {4d36e968-…}\0000 » : la clé de son pilote
        let pilote = accessoires::texte(&accessoires::propriete(noeud, &PILOTE)?);
        if !pilote.to_lowercase().starts_with(ECRANS) {
            return None;
        }
        Some((id, noeud, cle(HKEY_LOCAL_MACHINE, &format!(r"SYSTEM\CurrentControlSet\Control\Class\{pilote}"))?))
    }).collect()
}

/// Cartes graphiques présentes, avec leur pilote et le mode de l'écran qu'elles affichent
fn cartes() -> Vec<Value> {
    let ecrans = modes();
    pilotes_graphiques(&["PCI", "ROOT", "VMBUS", "USB"]).into_iter().filter_map(|(id, _, k)| {
        let texte = |n: &str| k.get_value::<String, _>(n).ok();
        let vram = k.get_value::<u64, _>("HardwareInformation.qwMemorySize").ok().filter(|v| *v > 0);
        let mode = ecrans.iter().find(|(e, _)| id.to_uppercase().starts_with(&e.to_uppercase())).map(|(_, m)| *m);
        Some(json!({
            "nom": texte("DriverDesc")?, "pilote": texte("DriverVersion"), "datePilote": texte("DriverDate").and_then(|d| date(&d)), "vram": vram,
            "largeur": mode.map(|m| m.0), "hauteur": mode.map(|m| m.1), "hz": mode.map(|m| m.2), "hzMax": mode.map(|m| m.3),
        }))
    }).collect()
}

/// « 12-3-2026 » en « 2026-12-03 »
fn date(d: &str) -> Option<String> {
    let v: Vec<u32> = d.split('-').filter_map(|x| x.trim().parse().ok()).collect();
    (v.len() == 3).then(|| format!("{:04}-{:02}-{:02}", v[2], v[0], v[1]))
}

/// Identifiant matériel de la carte, puis largeur, hauteur, fréquence, et la plus haute fréquence à cette définition. L'écran principal d'abord
fn modes() -> Vec<(String, (u32, u32, u32, u32))> {
    use windows_sys::Win32::Graphics::Gdi::{EnumDisplayDevicesW, EnumDisplaySettingsW, DEVMODEW, DISPLAY_DEVICEW, DISPLAY_DEVICE_ATTACHED_TO_DESKTOP, DISPLAY_DEVICE_PRIMARY_DEVICE, ENUM_CURRENT_SETTINGS};
    let mut l = vec![];
    for i in 0.. {
        let mut d: DISPLAY_DEVICEW = unsafe { std::mem::zeroed() };
        d.cb = std::mem::size_of::<DISPLAY_DEVICEW>() as u32;
        if unsafe { EnumDisplayDevicesW(std::ptr::null(), i, &mut d, 0) } == 0 {
            break;
        }
        if d.StateFlags & DISPLAY_DEVICE_ATTACHED_TO_DESKTOP == 0 {
            continue;
        }
        let mode = |n: u32| {
            let mut m: DEVMODEW = unsafe { std::mem::zeroed() };
            m.dmSize = std::mem::size_of::<DEVMODEW>() as u16;
            (unsafe { EnumDisplaySettingsW(d.DeviceName.as_ptr(), n, &mut m) } != 0).then_some((m.dmPelsWidth, m.dmPelsHeight, m.dmDisplayFrequency))
        };
        let Some((x, y, hz)) = mode(ENUM_CURRENT_SETTINGS) else { continue };
        let max = (0..).map_while(mode).filter(|m| (m.0, m.1) == (x, y)).map(|m| m.2).max().unwrap_or(hz);
        let n = d.DeviceID.iter().position(|c| *c == 0).unwrap_or(d.DeviceID.len());
        let principal = d.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE != 0;
        l.insert(if principal { 0 } else { l.len() }, (String::from_utf16_lossy(&d.DeviceID[..n]), (x, y, hz, max)));
    }
    l
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_de_pilote() {
        assert_eq!(date("12-3-2026").as_deref(), Some("2026-12-03"));
        assert_eq!(date("?"), None);
    }

    /// Absent, vide et zéro veulent dire la même chose : inconnu
    fn sans_vides(v: Option<&Value>) -> Option<Value> {
        match v? {
            Value::Array(l) => Some(l.iter().map(|x| sans_vides(Some(x))).collect()),
            Value::Object(m) => Some(m.iter().filter_map(|(c, x)| Some((c.clone(), sans_vides(Some(x))?))).collect()),
            x if x.is_null() || *x == json!("") || *x == json!(0) => None,
            x => Some(x.clone()),
        }
    }

    /// La lecture directe dit la même chose que l'ancienne, par PowerShell
    #[test]
    fn comme_powershell() {
        let debut = std::time::Instant::now();
        let n = lire();
        let ms = debut.elapsed().as_millis();
        println!("LECTURE materiel : {ms} ms : {n}");
        let debut = std::time::Instant::now();
        let a = crate::ps::lire_json(include_str!("analyse-avant.ps1").split("#=== partie").next().unwrap()).unwrap();
        println!("LECTURE materiel par PowerShell : {} ms : {a}", debut.elapsed().as_millis());
        let mut ecarts = vec![];
        for c in ["/os/nom", "/os/version", "/os/build", "/cpu/nom", "/cpu/coeurs", "/cpu/threads", "/cpu/socket", "/cpu/l2Ko", "/cpu/l3Ko", "/cpu/virtualisation", "/ram", "/plan", "/reglages", "/carteMere", "/bios", "/dateBios", "/emplacementsRam", "/portable"] {
            if sans_vides(n.pointer(c)) != sans_vides(a.pointer(c)) {
                ecarts.push(format!("{c} : {:?} au lieu de {:?}", n.pointer(c), a.pointer(c)));
            }
        }
        for c in ["nom", "pilote", "datePilote", "hz", "largeur", "hauteur"] {
            // L'écran virtuel de Hyper-V est à « 1 Hz » pour WMI
            let l = |v: &Value| v["gpus"].as_array().unwrap().iter().zip(a["gpus"].as_array().unwrap()).filter(|(_, g)| c != "hz" || g["hz"].as_u64() > Some(1)).map(|(g, _)| g[c].to_string()).collect::<Vec<_>>();
            if l(&n) != l(&a) {
                ecarts.push(format!("gpus {c} : {:?} au lieu de {:?}", l(&n), l(&a)));
            }
        }
        for (x, y) in n["volumes"].as_array().unwrap().iter().zip(a["volumes"].as_array().unwrap()) {
            if x["lettre"] != y["lettre"] || x["taille"] != y["taille"] {
                ecarts.push(format!("volumes {x} au lieu de {y}"));
            }
        }
        let (x, y) = (n["cpu"]["mhz"].as_f64().unwrap_or(0.0), a["cpu"]["mhz"].as_f64().unwrap_or(0.0));
        if (x - y).abs() > y * 0.05 {
            ecarts.push(format!("mhz {x} au lieu de {y}"));
        }
        println!("LECTURE materiel, écarts : {ecarts:#?}");
        assert!(ecarts.is_empty(), "{ecarts:#?}");
        assert!(ms < 1500);
    }
}
