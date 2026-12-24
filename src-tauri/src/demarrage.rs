// Programmes lancés avec Windows : liste et activation, avec le même mécanisme que le
// Gestionnaire des tâches (clés StartupApproved). Rien n'est supprimé : tout se réactive.

use crate::cout_demarrage::{self, Demarrage, Lent};
use crate::{ps, systeme};
use serde::Serialize;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, REG_BINARY};
use winreg::{RegKey, RegValue};

const APPROUVE: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved";

#[derive(Serialize, Clone)]
pub struct Programme {
    /// Identifiant de la source (ruche + emplacement), renvoyé par l'interface pour changer l'état
    pub source: String,
    pub nom: String,
    pub commande: String,
    pub actif: bool,
    /// Pour tous les utilisateurs du PC (sinon : seulement toi)
    pub tous: bool,
    /// Exécutable visé (nom seul), quand la ligne est lisible
    pub exe: Option<String>,
    /// Mémoire prise en ce moment, en octets (None : ne tourne pas)
    pub memoire: Option<u64>,
    /// Secondes de processeur utilisées depuis son lancement
    pub cpu_s: f64,
}

#[derive(Serialize)]
pub struct Durees {
    /// Du plus ancien au plus récent
    pub demarrages: Vec<Demarrage>,
    pub lents: Vec<Lent>,
}

/// Journal « Diagnostics-Performance » de Windows : 100 = un démarrage, 101 = un programme qui l'a ralenti
pub fn durees() -> Result<Durees, String> {
    let v = ps::lire_json(
        "function Lus($id, $n) {
  try { Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Diagnostics-Performance/Operational'; Id = $id } -MaxEvents $n -ErrorAction Stop | ForEach-Object {
    $d = @{}; ([xml]$_.ToXml()).Event.EventData.Data | ForEach-Object { $d[$_.Name] = $_.'#text' }
    [pscustomobject]@{ date = [DateTimeOffset]::new($_.TimeCreated).ToUnixTimeSeconds(); d = $d } } } catch { }
}
$b = @(Lus 100 15 | ForEach-Object { ,@([long]$_.date, [long]$_.d.BootTime, [long]$_.d.MainPathBootTime) })
$l = @(Lus 101 60 | ForEach-Object { [ordered]@{ nom = [string]$_.d.Name; ms = [long]$_.d.DegradationTime } })
ConvertTo-Json -Compress -Depth 4 -InputObject ([ordered]@{ b = $b; l = $l })",
    )?;
    let nombre = |v: &serde_json::Value| v.as_u64().unwrap_or(0);
    let mut demarrages: Vec<Demarrage> = v["b"].as_array().into_iter().flatten()
        .map(|x| Demarrage { date: nombre(&x[0]), total: nombre(&x[1]) as f32 / 1000.0, bureau: nombre(&x[2]) as f32 / 1000.0 })
        .filter(|d| d.total > 0.0)
        .collect();
    demarrages.sort_by_key(|d| d.date);
    let ralentis: Vec<(String, u64)> = v["l"].as_array().into_iter().flatten().filter_map(|x| Some((x["nom"].as_str().filter(|n| !n.is_empty())?.to_string(), nombre(&x["ms"])))).collect();
    Ok(Durees { demarrages, lents: cout_demarrage::lents(&ralentis) })
}

struct Source {
    id: &'static str,
    machine: bool,
    /// Clé Run, ou None pour un dossier Démarrage
    run: Option<&'static str>,
    approuve: &'static str,
}

const SOURCES: [Source; 5] = [
    Source { id: "hkcu-run", machine: false, run: Some(r"Software\Microsoft\Windows\CurrentVersion\Run"), approuve: "Run" },
    Source { id: "hklm-run", machine: true, run: Some(r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run"), approuve: "Run" },
    Source { id: "hklm-run32", machine: true, run: Some(r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run"), approuve: "Run32" },
    Source { id: "dossier-utilisateur", machine: false, run: None, approuve: "StartupFolder" },
    Source { id: "dossier-commun", machine: true, run: None, approuve: "StartupFolder" },
];

fn ruche(machine: bool) -> RegKey {
    RegKey::predef(if machine { HKEY_LOCAL_MACHINE } else { HKEY_CURRENT_USER })
}

fn dossier(source: &Source) -> Option<PathBuf> {
    let base = if source.machine { std::env::var("ProgramData").ok()? } else { std::env::var("APPDATA").ok()? };
    let sous = if source.machine { r"Microsoft\Windows\Start Menu\Programs\StartUp" } else { r"Microsoft\Windows\Start Menu\Programs\Startup" };
    Some(PathBuf::from(base).join(sous))
}

/// Premier octet pair = actif, impair = désactivé (valeur absente = actif).
fn est_actif(source: &Source, nom: &str) -> bool {
    ruche(source.machine)
        .open_subkey_with_flags(format!(r"{APPROUVE}\{}", source.approuve), KEY_READ)
        .and_then(|k| k.get_raw_value(nom))
        .map_or(true, |v| v.bytes.first().map_or(true, |o| o % 2 == 0))
}

/// Mémoire et processeur de chaque programme, en additionnant tous ses processus
fn mesurer(l: &mut [Programme]) {
    let processus: Vec<(u32, String)> = systeme::processus().into_iter().filter_map(|p| Some((p.pid, systeme::chemin_exe(p.pid)?))).collect();
    for p in l {
        let Some(exe) = cout_demarrage::executable(&p.commande, |v| std::env::var(v).ok()) else { continue };
        for (pid, _) in processus.iter().filter(|(_, c)| cout_demarrage::appartient(&exe, c)) {
            *p.memoire.get_or_insert(0) += systeme::memoire(*pid);
            p.cpu_s += systeme::temps_cpu(*pid).unwrap_or(0) as f64 / 1e7;
        }
        p.exe = exe.rsplit('\\').next().map(String::from);
    }
}

pub fn liste() -> Vec<Programme> {
    let mut res = Vec::new();
    for s in &SOURCES {
        let mut ajouter = |nom: String, commande: String| {
            res.push(Programme { source: s.id.into(), actif: est_actif(s, &nom), nom, commande, tous: s.machine, exe: None, memoire: None, cpu_s: 0.0 });
        };
        match s.run {
            Some(chemin) => {
                let Ok(cle) = ruche(s.machine).open_subkey_with_flags(chemin, KEY_READ) else { continue };
                for (nom, _) in cle.enum_values().flatten() {
                    let commande = cle.get_value::<String, _>(&nom).unwrap_or_default();
                    ajouter(nom, commande);
                }
            }
            None => {
                let Some(d) = dossier(s) else { continue };
                let Ok(entrees) = std::fs::read_dir(&d) else { continue };
                for e in entrees.flatten() {
                    let nom = e.file_name().to_string_lossy().to_string();
                    if !nom.eq_ignore_ascii_case("desktop.ini") {
                        ajouter(nom, e.path().to_string_lossy().to_string());
                    }
                }
            }
        }
    }
    mesurer(&mut res);
    res.sort_by_key(|p| p.nom.to_lowercase());
    res
}

pub fn changer(source: &str, nom: &str, actif: bool) -> Result<(), String> {
    let s = SOURCES.iter().find(|s| s.id == source).ok_or("Source inconnue")?;
    if !liste().iter().any(|p| p.source == source && p.nom == nom) {
        return Err("Programme introuvable".into());
    }
    let (cle, _) = ruche(s.machine).create_subkey(format!(r"{APPROUVE}\{}", s.approuve)).map_err(|e| e.to_string())?;
    // Comme le Gestionnaire des tâches : 02 = actif ; 03 + date de désactivation (FILETIME) = désactivé
    let mut octets = vec![if actif { 2u8 } else { 3u8 }, 0, 0, 0];
    let filetime = if actif {
        0u64
    } else {
        let s = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos() as u64 / 100);
        s + 116_444_736_000_000_000
    };
    octets.extend_from_slice(&filetime.to_le_bytes());
    cle.set_raw_value(nom, &RegValue { bytes: octets.into(), vtype: REG_BINARY }).map_err(|e| e.to_string())
}
