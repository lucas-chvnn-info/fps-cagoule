// Checklist BIOS : ce que Windows peut lire des réglages du BIOS (XMP, Resizable BAR, mode UEFI, âge du BIOS).
// Rien n'est modifié ici : seul le BIOS peut changer ces réglages.

use crate::{gpu, materiel, systeme};


pub fn infos() -> serde_json::Value {
    let b = materiel::table_bios();
    // La vraie carte d'abord : la puce graphique du processeur est souvent listée avant elle
    let carte = materiel::pilotes_graphiques(&["PCI"]).into_iter().filter_map(|(_, noeud, cle)| Some((cle.get_value::<String, _>("DriverDesc").ok()?, noeud))).min_by_key(|(n, _)| !gpu::decrire(n, "").dediee);
    serde_json::json!({
        "fabricant": b.carte_fabricant, "modele": b.carte_modele, "biosVersion": b.bios, "biosDate": b.date_bios, "uefi": uefi(),
        "cpu": systeme::info_processeur().nom,
        "ram": b.barrettes.iter().map(|r| serde_json::json!({ "vitesse": r.vitesse.unwrap_or(0), "reelle": r.reglee.unwrap_or(0), "type": r.type_ })).collect::<Vec<_>>(),
        "gpu": carte.as_ref().map(|c| &c.0),
        // Resizable BAR : taille de la fenêtre du processeur vers la mémoire de la carte graphique (256 Mo sans, toute la mémoire avec)
        "barMo": carte.and_then(|c| plus_grande_plage(c.1)).map(|o| o >> 20),
    })
}

fn uefi() -> bool {
    use windows_sys::Win32::System::SystemInformation::{FirmwareTypeUefi, GetFirmwareType};
    let mut t = 0;
    unsafe { GetFirmwareType(&mut t) != 0 && t == FirmwareTypeUefi }
}

/// Plus grande plage de mémoire que Windows a donnée à cet appareil, en octets
fn plus_grande_plage(noeud: u32) -> Option<u64> {
    use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
        CM_Free_Log_Conf_Handle, CM_Free_Res_Des_Handle, CM_Get_First_Log_Conf, CM_Get_Next_Res_Des, CM_Get_Res_Des_Data, CM_Get_Res_Des_Data_Size, ResType_Mem, ResType_MemLarge, ALLOC_LOG_CONF, CR_SUCCESS,
    };
    let (mut max, mut conf) = (0u64, 0usize);
    unsafe {
        if CM_Get_First_Log_Conf(&mut conf, noeud, ALLOC_LOG_CONF) != CR_SUCCESS {
            return None;
        }
        // Au-delà de 4 Go, Windows range la plage dans un autre genre
        for genre in [ResType_Mem, ResType_MemLarge] {
            let mut actuel = conf;
            loop {
                let (mut suivant, mut g, mut taille) = (0usize, 0, 0u32);
                let fini = CM_Get_Next_Res_Des(&mut suivant, actuel, genre, &mut g, 0) != CR_SUCCESS;
                if actuel != conf {
                    CM_Free_Res_Des_Handle(actuel);
                }
                if fini {
                    break;
                }
                actuel = suivant;
                if CM_Get_Res_Des_Data_Size(&mut taille, actuel, 0) == CR_SUCCESS && taille >= 24 {
                    let mut b = vec![0u8; taille as usize];
                    // Nombre et genre (4 octets chacun), puis première et dernière adresse
                    if CM_Get_Res_Des_Data(actuel, b.as_mut_ptr().cast(), taille, 0) == CR_SUCCESS {
                        let v = |i: usize| u64::from_le_bytes(b[i..i + 8].try_into().unwrap());
                        max = max.max(v(16).saturating_sub(v(8)).saturating_add(1));
                    }
                }
            }
        }
        CM_Free_Log_Conf_Handle(conf);
    }
    (max > 1).then_some(max)
}

/// Redémarre directement dans les réglages du BIOS (UEFI uniquement), dans 5 secondes.
pub fn redemarrer_dans_le_bios() -> Result<(), String> {
    let s = crate::systeme::executer("shutdown", &["/r", "/fw", "/t", "5"]).map_err(|e| e.to_string())?;
    if s.status.success() {
        Ok(())
    } else {
        Err("Windows refuse de redémarrer dans le BIOS (PC en mode BIOS ancien, sans UEFI). Redémarre et appuie sur Suppr ou F2 pendant le démarrage.".into())
    }
}

#[cfg(test)]
mod tests {
const SCRIPT: &str = r#"
$carte = Get-CimInstance Win32_BaseBoard | Select-Object -First 1
$bios = Get-CimInstance Win32_BIOS | Select-Object -First 1
$cpu = Get-CimInstance Win32_Processor -Property Name | Select-Object -First 1
$ram = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { [pscustomobject]@{ vitesse = [int]$_.Speed; reelle = [int]$_.ConfiguredClockSpeed; type = [int]$_.SMBIOSMemoryType } })
# La vraie carte d'abord : la puce graphique du processeur est souvent listée avant elle
$gpu = Get-CimInstance Win32_VideoController | Where-Object { $_.PNPDeviceID -like 'PCI\*' } | Sort-Object { if ($_.Name -match 'GeForce|RTX|GTX|Quadro|Radeon (RX|Pro)|Arc.* [AB]\d') { 0 } else { 1 } } | Select-Object -First 1

# Resizable BAR : taille de la fenêtre mémoire du processeur vers la carte graphique (256 Mo sans, la VRAM avec)
$bar = $null; $source = $null
$smi = Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'
if (Test-Path $smi) {
  try {
    $txt = (& $smi -q -d MEMORY) -join "`n"
    if ($txt -match 'BAR1 Memory Usage\s*\n\s*Total\s*:\s*(\d+)\s*MiB') { $bar = [int]$Matches[1]; $source = 'nvidia' }
  } catch {}
}
if (-not $bar -and $gpu) {
  try {
    $plages = @{}
    Get-CimInstance Win32_DeviceMemoryAddress | ForEach-Object { $plages[[string]$_.StartingAddress] = [uint64]$_.EndingAddress - [uint64]$_.StartingAddress + 1 }
    $max = [uint64]0
    Get-CimInstance Win32_PNPAllocatedResource | Where-Object { $_.Dependent.DeviceID -eq $gpu.PNPDeviceID } | ForEach-Object {
      $t = $plages[[string]$_.Antecedent.StartingAddress]
      if ($t -and $t -gt $max) { $max = $t }
    }
    if ($max -gt 0) { $bar = [int]($max / 1MB); $source = 'windows' }
  } catch {}
}

[pscustomobject]@{
  fabricant = "$($carte.Manufacturer)".Trim()
  modele = "$($carte.Product)".Trim()
  biosVersion = "$($bios.SMBIOSBIOSVersion)".Trim()
  biosDate = if ($bios.ReleaseDate) { $bios.ReleaseDate.ToString('yyyy-MM-dd') } else { $null }
  uefi = ($env:firmware_type -eq 'UEFI')
  cpu = "$($cpu.Name)".Trim()
  ram = $ram
  gpu = if ($gpu) { $gpu.Name } else { $null }
  barMo = $bar
  barSource = $source
} | ConvertTo-Json -Depth 3 -Compress
"#;

    /// La lecture directe dit la même chose que l'ancienne, par PowerShell
    #[test]
    fn comme_powershell() {
        let debut = std::time::Instant::now();
        let n = super::infos();
        println!("LECTURE bios : {} ms : {n}", debut.elapsed().as_millis());
        let debut = std::time::Instant::now();
        let a = crate::ps::lire_json(SCRIPT).unwrap();
        println!("LECTURE bios par PowerShell : {} ms : {a}", debut.elapsed().as_millis());
        for c in ["fabricant", "modele", "biosVersion", "biosDate", "uefi", "cpu", "ram", "gpu", "barMo"] {
            assert_eq!(n[c], a[c], "{c}");
        }
        // Les plages de mémoire se lisent, même sur un PC sans carte graphique PCI
        let l: Vec<_> = crate::accessoires::presents(Some("PCI")).into_iter().filter_map(|(id, n)| Some((id, super::plus_grande_plage(n)?))).collect();
        println!("LECTURE plages : {l:?}");
    }
}
