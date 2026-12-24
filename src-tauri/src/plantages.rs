// Plantages des 30 derniers jours, lus dans les journaux de Windows. Le jugement se fait dans ui/plantages.js.

use crate::ps;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Evenement {
    /// « programme », « fige », « bleu », « coupure », « force », « pilote », « materiel » ou « disque »
    pub genre: String,
    /// Horodatage Unix (secondes)
    pub date: u64,
    /// Programme touché, ou pilote
    #[serde(default)]
    pub nom: String,
    /// Fichier où l'erreur s'est produite
    #[serde(default)]
    pub module: String,
    /// Code d'erreur, en hexadécimal
    #[serde(default)]
    pub code: String,
}

const SCRIPT: &str = r#"
$depuis = (Get-Date).AddDays(-30)
$tout = New-Object System.Collections.Generic.List[object]
function Lire-Journal($journal, $source, $ids, $genre, $faire) {
  try {
    Get-WinEvent -FilterHashtable @{ LogName = $journal; ProviderName = $source; Id = $ids; StartTime = $depuis } -MaxEvents 200 -ErrorAction Stop | ForEach-Object {
      $p = @($_.Properties | ForEach-Object { [string]$_.Value })
      $o = [ordered]@{ genre = $genre; date = [DateTimeOffset]::new($_.TimeCreated).ToUnixTimeSeconds(); nom = ''; module = ''; code = '' }
      & $faire $o $p
      if ($o.genre) { $tout.Add([pscustomobject]$o) }
    }
  } catch { }
}
Lire-Journal 'Application' 'Application Error' 1000 'programme' { param($o, $p) $o.nom = $p[0]; $o.module = $p[3]; $o.code = $p[6] }
Lire-Journal 'Application' 'Application Hang' 1002 'fige' { param($o, $p) $o.nom = $p[0] }
Lire-Journal 'System' 'Microsoft-Windows-WER-SystemErrorReporting' 1001 'bleu' { param($o, $p) $o.code = ($p[0] -split ' ')[0] }
Lire-Journal 'System' 'Microsoft-Windows-Kernel-Power' 41 'coupure' { param($o, $p)
  if ([long]$p[0] -ne 0) { $o.genre = 'bleu'; $o.code = '0x{0:x8}' -f [long]$p[0] } elseif ($p.Count -gt 6 -and $p[6] -match '^\d+$' -and $p[6] -ne '0') { $o.genre = 'force' } }
Lire-Journal 'System' 'Display' 4101 'pilote' { param($o, $p) $o.nom = $p[0] }
Lire-Journal 'System' 'nvlddmkm' 153 'pilote' { param($o, $p) $o.nom = 'nvlddmkm' }
Lire-Journal 'System' 'Microsoft-Windows-WHEA-Logger' @(18, 19, 20, 47) 'materiel' { param($o, $p) }
Lire-Journal 'System' 'disk' 7 'disque' { param($o, $p) $o.nom = $p[0] }
ConvertTo-Json -Compress -Depth 3 -InputObject @($tout.ToArray())
"#;

pub fn lire() -> Result<Vec<Evenement>, String> {
    let l: Vec<Evenement> = serde_json::from_value(ps::lire_json(SCRIPT)?).map_err(|e| format!("Journal de Windows illisible : {e}"))?;
    Ok(sans_doublons(l))
}

/// Un écran bleu est noté deux fois par Windows (au plantage puis au redémarrage), et une erreur de pilote ou de
/// matériel arrive en rafale : une seule ligne par incident.
fn sans_doublons(mut l: Vec<Evenement>) -> Vec<Evenement> {
    l.sort_by_key(|e| e.date);
    let mut gardes: Vec<Evenement> = Vec::new();
    for e in l {
        let marge = match e.genre.as_str() {
            "bleu" | "pilote" | "materiel" | "disque" => 600,
            _ => 5,
        };
        let deja = gardes.iter().rev().take_while(|g| e.date - g.date <= marge).any(|g| g.genre == e.genre && (g.nom == e.nom || e.genre == "bleu"));
        if !deja {
            gardes.push(e);
        }
    }
    gardes
}

#[cfg(test)]
mod tests {
    use super::*;

    fn e(genre: &str, date: u64, nom: &str) -> Evenement {
        Evenement { genre: genre.into(), date, nom: nom.into(), module: String::new(), code: String::new() }
    }

    #[test]
    fn un_incident_une_ligne() {
        let l = sans_doublons(vec![e("bleu", 1060, ""), e("bleu", 1000, ""), e("pilote", 5000, "nvlddmkm"), e("pilote", 5002, "nvlddmkm"), e("pilote", 9000, "nvlddmkm"), e("programme", 9000, "a.exe"), e("programme", 9001, "b.exe"), e("programme", 9030, "a.exe")]);
        assert_eq!(l.iter().map(|x| (x.genre.as_str(), x.date)).collect::<Vec<_>>(), [("bleu", 1000), ("pilote", 5000), ("pilote", 9000), ("programme", 9000), ("programme", 9001), ("programme", 9030)]);
    }

    #[cfg(windows)]
    #[test]
    fn lit_les_journaux() {
        // Un programme qui plante exprès, pour que Windows ait quelque chose à noter
        let _ = std::process::Command::new("powershell.exe").args(["-NoProfile", "-Command", "[Environment]::FailFast('essai FPS Cagoule')"]).output();
        std::thread::sleep(std::time::Duration::from_secs(4));
        let debut = std::time::Instant::now();
        let l = lire().unwrap();
        assert_eq!(crate::systeme::plantage_du_jeu(120, "powershell.exe"), Some(crate::config::Plantage { fige: false, module: "unknown".into() }));
        assert_eq!(crate::systeme::plantage_du_jeu(120, "jamais-plante.exe"), None);
        println!("plantages lus en {} ms : {l:?}", debut.elapsed().as_millis());
        assert!(l.windows(2).all(|p| p[0].date <= p[1].date));
        assert!(debut.elapsed().as_secs() < 40);
    }
}
