// Pilotes : tout au même endroit, sans les applications des fabricants.
// - tous les périphériques du PC, leur pilote et leur état
// - dernier pilote NVIDIA via l'API publique du site de NVIDIA, téléchargé et lancé par l'app
// - autres pilotes via le catalogue Windows Update (API COM de Windows)

use crate::{accessoires, ps};
use crate::systeme::CREATE_NO_WINDOW;
use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use windows_sys::core::GUID;
use windows_sys::Win32::Foundation::DEVPROPKEY;

/// Appareils présents, avec leur pilote. Lu directement dans Windows : par PowerShell, la première lecture prenait 7 s.
pub fn peripheriques() -> Vec<Peripherique> {
    let texte = |n: u32, c: &DEVPROPKEY| accessoires::propriete(n, c).map(|o| accessoires::texte(&o)).filter(|t| !t.is_empty());
    accessoires::presents(None)
        .into_iter()
        .filter_map(|(id, n)| {
            Some(Peripherique {
                nom: texte(n, &accessoires::NOM)?,
                classe: texte(n, &CLASSE).unwrap_or_default(),
                fabricant: texte(n, &FABRICANT),
                erreur: accessoires::propriete(n, &PROBLEME).and_then(|o| Some(u32::from_le_bytes(o.get(..4)?.try_into().ok()?))).unwrap_or(0),
                materiel: accessoires::propriete(n, &MATERIEL).map(|o| liste_textes(&o)).unwrap_or_default(),
                version: texte(n, &VERSION),
                fournisseur: texte(n, &FOURNISSEUR),
                date: accessoires::propriete(n, &DATE).and_then(|o| Some(u64::from_le_bytes(o.get(..8)?.try_into().ok()?))).and_then(date_filetime),
                id,
            })
        })
        .collect()
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Peripherique {
    pub id: String,
    pub nom: String,
    pub classe: String,
    pub fabricant: Option<String>,
    /// Code du Gestionnaire de périphériques : 0 si tout va bien, 28 sans pilote, 22 désactivé…
    pub erreur: u32,
    pub materiel: Vec<String>,
    pub version: Option<String>,
    pub fournisseur: Option<String>,
    pub date: Option<String>,
}

const fn cle(fmtid: u128, pid: u32) -> DEVPROPKEY {
    DEVPROPKEY { fmtid: GUID::from_u128(fmtid), pid }
}
const APPAREIL: u128 = 0xa45c254e_df1c_4efd_8020_67d146a850e0;
const PILOTE: u128 = 0xa8b865dd_2e3d_4094_ad97_e593a70c75d6;
const MATERIEL: DEVPROPKEY = cle(APPAREIL, 3);
const CLASSE: DEVPROPKEY = cle(APPAREIL, 9);
const FABRICANT: DEVPROPKEY = cle(APPAREIL, 13);
const PROBLEME: DEVPROPKEY = cle(0x4340a6c5_93fa_4706_972c_7b648008a5a7, 3);
const DATE: DEVPROPKEY = cle(PILOTE, 2);
const VERSION: DEVPROPKEY = cle(PILOTE, 3);
const FOURNISSEUR: DEVPROPKEY = cle(PILOTE, 9);

/// Liste de textes de Windows : chacun finit par un zéro, et la liste aussi
fn liste_textes(octets: &[u8]) -> Vec<String> {
    let u: Vec<u16> = octets.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
    u.split(|c| *c == 0).filter(|t| !t.is_empty()).map(String::from_utf16_lossy).collect()
}

/// Date de Windows (centaines de ns depuis 1601) → AAAA-MM-JJ
fn date_filetime(t: u64) -> Option<String> {
    let jours = (t / 864_000_000_000) as i64 - 134_774;
    if t == 0 {
        return None;
    }
    // Algorithme des dates civiles de Howard Hinnant
    let z = jours + 719_468;
    let ere = z.div_euclid(146_097);
    let j = z.rem_euclid(146_097);
    let a = (j - j / 1460 + j / 36_524 - j / 146_096) / 365;
    let ja = j - (365 * a + a / 4 - a / 100);
    let m = (5 * ja + 2) / 153;
    let (jour, mois) = (ja - (153 * m + 2) / 5 + 1, if m < 10 { m + 3 } else { m - 9 });
    Some(format!("{:04}-{mois:02}-{jour:02}", a + ere * 400 + i64::from(mois <= 2)))
}

/// Recherche web du pilote d'un appareil (nom + identifiant matériel exact).
pub fn chercher_sur_le_web(nom: &str, materiel: &str) -> Result<(), String> {
    let requete: String = format!("{nom} {materiel} driver")
        .bytes()
        .map(|o| match o {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => (o as char).to_string(),
            b' ' => "+".into(),
            _ => format!("%{o:02X}"),
        })
        .collect();
    crate::systeme::executer("explorer", &[&format!("https://www.google.com/search?q={requete}")]).map(|_| ()).map_err(|e| e.to_string())
}

/// Carte graphique NVIDIA : version installée et dernier pilote Game Ready publié.
pub fn nvidia() -> Result<serde_json::Value, String> {
    ps::lire_json(
        r#"[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$gpu = Get-CimInstance Win32_VideoController | Where-Object Name -match 'NVIDIA' | Select-Object -First 1
if (-not $gpu) { 'null'; return }
# 32.0.15.6211 -> 562.11 : les 5 derniers chiffres donnent la version NVIDIA
$chiffres = ($gpu.DriverVersion -split '\.')[-2..-1] -join ''
$installe = $chiffres.Substring($chiffres.Length - 5, 3) + '.' + $chiffres.Substring($chiffres.Length - 2)
$nom = ($gpu.Name -replace '^NVIDIA\s+', '').Trim()
$xml = [xml](Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 'https://www.nvidia.com/Download/API/lookupValueSearch.aspx?TypeID=3').Content
$produit = $xml.LookupValueSearch.LookupValues.LookupValue | Where-Object { ($_.Name -replace '^NVIDIA\s+', '').Trim() -eq $nom } | Select-Object -First 1
$res = [ordered]@{ gpu = $gpu.Name; installe = $installe; derniere = $null; date = $null; url = $null; taille = $null }
if ($produit) {
  $os = if ([Environment]::OSVersion.Version.Build -ge 22000) { 135 } else { 57 }
  $u = "https://gfwsl.geforce.com/services_toolkit/services/com/nvidia/services/AjaxDriverService.php?func=DriverManualLookup&psid=$($produit.ParentID)&pfid=$($produit.Value)&osID=$os&languageCode=1033&beta=0&isWHQL=1&dltype=-1&dch=1&upCRD=0&qnf=0&sort1=0&numberOfResults=1"
  $info = (Invoke-RestMethod -UseBasicParsing -TimeoutSec 20 $u).IDS[0].downloadInfo
  $res.derniere = $info.Version; $res.date = $info.ReleaseDateTime; $res.url = $info.DownloadURL; $res.taille = $info.DownloadURLFileSize
}
$res | ConvertTo-Json -Compress"#,
    )
}

/// Pilotes proposés par Windows Update (ceux de « Mises à jour facultatives »).
pub fn wu_rechercher() -> Result<serde_json::Value, String> {
    ps::json(
        r#"$s = New-Object -ComObject Microsoft.Update.Session
$r = $s.CreateUpdateSearcher().Search("IsInstalled=0 and Type='Driver' and IsHidden=0")
ConvertTo-Json -Compress -Depth 3 -InputObject @($r.Updates | ForEach-Object { [ordered]@{
  id = $_.Identity.UpdateID; titre = $_.Title; fabricant = $_.DriverManufacturer; classe = $_.DriverClass
  date = if ($_.DriverVerDate) { ([datetime]$_.DriverVerDate).ToString('yyyy-MM-dd') } else { $null }
  taille = $_.MaxDownloadSize; materiel = $_.DriverHardwareID; modele = $_.DriverModel
} })"#,
    )
}

pub fn wu_installer(ids: &[String]) -> Result<serde_json::Value, String> {
    let liste = ids.iter().map(|i| ps::chaine(i)).collect::<Vec<_>>().join(",");
    ps::json(&format!(
        r#"$ids = @({liste})
$s = New-Object -ComObject Microsoft.Update.Session
$r = $s.CreateUpdateSearcher().Search("IsInstalled=0 and Type='Driver' and IsHidden=0")
$col = New-Object -ComObject Microsoft.Update.UpdateColl
foreach ($u in $r.Updates) {{ if ($ids -contains $u.Identity.UpdateID) {{ if (-not $u.EulaAccepted) {{ $u.AcceptEula() }}; [void]$col.Add($u) }} }}
if ($col.Count -eq 0) {{ throw 'Ces pilotes ne sont plus proposés : relance la recherche' }}
$d = $s.CreateUpdateDownloader(); $d.Updates = $col; [void]$d.Download()
$i = $s.CreateUpdateInstaller(); $i.Updates = $col; $res = $i.Install()
[ordered]@{{
  redemarrage = $res.RebootRequired
  details = @(0..($col.Count - 1) | ForEach-Object {{ [ordered]@{{ titre = $col.Item($_).Title; ok = $res.GetUpdateResult($_).ResultCode -in 2, 3 }} }})
}} | ConvertTo-Json -Compress -Depth 4"#
    ))
}

/* ---------- Téléchargement du pilote NVIDIA ---------- */

#[derive(Serialize, Clone, Default)]
pub struct Telechargement {
    pub version: String,
    pub recu: u64,
    pub total: u64,
    pub fini: bool,
    pub erreur: Option<String>,
    #[serde(skip)]
    fichier: PathBuf,
}

static EN_COURS: Mutex<Option<Telechargement>> = Mutex::new(None);

/// Un pilote est en téléchargement
pub fn telecharge() -> bool {
    EN_COURS.lock().unwrap().as_ref().is_some_and(|t| !t.fini)
}

fn curl(args: &[&str]) -> std::io::Result<std::process::Output> {
    Command::new("curl.exe").args(args).creation_flags(CREATE_NO_WINDOW).output()
}

/// Lance le téléchargement en arrière-plan (curl.exe est fourni avec Windows 10 et 11).
pub fn telecharger_nvidia(url: &str, version: &str) -> Result<(), String> {
    if !url.starts_with("https://us.download.nvidia.com/") && !url.starts_with("https://international.download.nvidia.com/") {
        return Err("Adresse de téléchargement inattendue".into());
    }
    if EN_COURS.lock().unwrap().as_ref().is_some_and(|t| !t.fini) {
        return Err("Un téléchargement est déjà en cours".into());
    }
    let dossier = std::env::temp_dir().join("fps-cagoule");
    std::fs::create_dir_all(&dossier).map_err(|e| e.to_string())?;
    let fichier = dossier.join(format!("nvidia-{version}.exe"));
    *EN_COURS.lock().unwrap() = Some(Telechargement { version: version.into(), fichier: fichier.clone(), ..Default::default() });
    let url = url.to_string();
    std::thread::spawn(move || {
        // Taille totale pour la barre de progression
        let total = curl(&["-sIL", &url])
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .and_then(|t| t.lines().filter_map(|l| l.to_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<u64>().ok())).flatten().last())
            .unwrap_or(0);
        if let Some(t) = EN_COURS.lock().unwrap().as_mut() {
            t.total = total;
        }
        let res = curl(&["-sSL", "--fail", "--retry", "3", "-o", &fichier.to_string_lossy(), &url]);
        let mut etat = EN_COURS.lock().unwrap();
        if let Some(t) = etat.as_mut() {
            t.fini = true;
            t.recu = std::fs::metadata(&fichier).map_or(0, |m| m.len());
            match res {
                Ok(o) if o.status.success() => {}
                Ok(o) => t.erreur = Some(format!("Téléchargement échoué : {}", String::from_utf8_lossy(&o.stderr).trim())),
                Err(e) => t.erreur = Some(format!("curl.exe introuvable : {e}")),
            }
        }
    });
    Ok(())
}

pub fn progression() -> Option<Telechargement> {
    let mut etat = EN_COURS.lock().unwrap();
    let t = etat.as_mut()?;
    if !t.fini {
        t.recu = std::fs::metadata(&t.fichier).map_or(0, |m| m.len());
    }
    Some(t.clone())
}

/// Ouvre l'installateur NVIDIA téléchargé (l'utilisateur garde la main sur les options).
pub fn installer_nvidia() -> Result<(), String> {
    let t = progression().ok_or("Aucun pilote téléchargé")?;
    if !t.fini || t.erreur.is_some() {
        return Err("Le téléchargement n'est pas terminé".into());
    }
    Command::new(&t.fichier).spawn().map(|_| ()).map_err(|e| format!("Impossible de lancer l'installateur : {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_et_listes() {
        assert_eq!(date_filetime(0), None);
        assert_eq!(date_filetime(116_444_736_000_000_000).as_deref(), Some("1970-01-01"));
        assert_eq!(date_filetime(116_444_736_000_000_000 + 11_016 * 864_000_000_000).as_deref(), Some("2000-02-29"));
        let o: Vec<u8> = "A\\1\0B\0\0".encode_utf16().flat_map(u16::to_le_bytes).collect();
        assert_eq!(liste_textes(&o), ["A\\1", "B"]);
    }

    /// L'ancienne lecture, par PowerShell
    fn peripheriques_powershell() -> Result<serde_json::Value, String> {
        ps::lire_json(
            r#"$pilotes = @{}
Get-CimInstance Win32_PnPSignedDriver | ForEach-Object { if ($_.DeviceID) { $pilotes[$_.DeviceID] = $_ } }
ConvertTo-Json -Compress -Depth 4 -InputObject @(Get-CimInstance Win32_PnPEntity | Where-Object Name | ForEach-Object {
  $p = $pilotes[$_.DeviceID]
  [ordered]@{
    id = $_.DeviceID; nom = $_.Name; classe = "$($_.PNPClass)"; fabricant = $_.Manufacturer
    erreur = [int]$_.ConfigManagerErrorCode
    materiel = @($_.HardwareID)
    version = $p.DriverVersion; fournisseur = $p.DriverProviderName
    date = if ($p.DriverDate) { ([datetime]$p.DriverDate).ToString('yyyy-MM-dd') } else { $null }
  }
})"#,
        )
    }

    #[test]
    fn peripheriques_comme_powershell() {
        let t = std::time::Instant::now();
        let neuf = peripheriques();
        let a = t.elapsed().as_millis();
        let t = std::time::Instant::now();
        let vieux = peripheriques_powershell().unwrap();
        println!("LECTURE appareils : {} en {a} ms ; par PowerShell {} en {} ms", neuf.len(), vieux.as_array().map_or(0, Vec::len), t.elapsed().as_millis());
        assert!(neuf.len() > 20);
        let mut ecarts = 0;
        for v in vieux.as_array().unwrap() {
            let Some(n) = neuf.iter().find(|n| v["id"].as_str().is_some_and(|i| i.eq_ignore_ascii_case(&n.id))) else {
                println!("LECTURE appareil absent : {} {}", v["id"], v["nom"]);
                ecarts += 1;
                continue;
            };
            let n = serde_json::to_value(n).unwrap();
            for c in ["nom", "classe", "fabricant", "erreur", "materiel", "version", "fournisseur", "date"] {
                let vide = |x: &serde_json::Value| x.is_null() || x == "" || x.as_array().is_some_and(|l| l.iter().all(|y| y.is_null()));
                if n[c] != v[c] && !(vide(&n[c]) && vide(&v[c])) {
                    println!("LECTURE appareil {} : {c} {} au lieu de {}", v["id"], n[c], v[c]);
                    ecarts += 1;
                }
            }
        }
        println!("LECTURE appareils : {ecarts} écarts");
        assert!(ecarts * 20 <= neuf.len(), "{ecarts} écarts");
    }
}
