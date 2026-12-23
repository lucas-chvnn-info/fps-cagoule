// Bouton « Jouer » : lance un jeu par son launcher (Steam, Epic, Ubisoft Connect, Riot) ou, à défaut, par son exécutable.

use crate::bibliotheques::{self, Lancement};
use crate::config::Profil;
use std::path::{Path, PathBuf};

fn large(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Ouvre un lien ou un programme comme un double-clic (ShellExecute)
pub(crate) fn ouvrir(cible: &str, arguments: &str, dossier: Option<&Path>) -> Result<(), String> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    let (verbe, cible_w, args_w) = (large("open"), large(cible), large(arguments));
    let dossier_w = dossier.map(|d| large(&d.to_string_lossy()));
    let r = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verbe.as_ptr(),
            cible_w.as_ptr(),
            if arguments.is_empty() { std::ptr::null() } else { args_w.as_ptr() },
            dossier_w.as_ref().map_or(std::ptr::null(), |d| d.as_ptr()),
            1, // SW_SHOWNORMAL
        )
    };
    // ShellExecute renvoie une valeur > 32 en cas de succès
    if r as isize > 32 {
        Ok(())
    } else {
        Err(format!("Windows n'a pas pu lancer {cible}"))
    }
}

/// Jeu ajouté à la main : FPS Cagoule tourne en administrateur, et un programme qu'il lance hérite de ses droits.
/// Celui-ci passe donc par l'Explorateur (droits normaux), avec un raccourci qui garde son dossier de travail.
fn lancer_sans_admin(exe: &Path) -> Result<(), String> {
    if !exe.is_file() {
        return Err("Ce jeu n'est plus à cet endroit : retire-le de la liste, puis ajoute-le de nouveau.".into());
    }
    let script = format!(
        r#"$exe = {exe}
$lien = Join-Path $env:TEMP 'fps-cagoule-jeu.lnk'
$r = (New-Object -ComObject WScript.Shell).CreateShortcut($lien)
$r.TargetPath = $exe
$r.WorkingDirectory = Split-Path -LiteralPath $exe
$r.Save()
Start-Process -FilePath "$env:WINDIR\explorer.exe" -ArgumentList ('"' + $lien + '"')"#,
        exe = crate::ps::chaine(&exe.to_string_lossy())
    );
    crate::ps::executer(&script).map(|_| ())
}

/// Un exécutable choisi par l'utilisateur
#[derive(serde::Serialize, Default, Debug)]
pub struct JeuChoisi {
    pub nom: String,
    pub exe: String,
    pub chemin: String,
    /// Éditeur de la signature numérique, None si le fichier n'est pas signé (ou signature invalide)
    pub signe_par: Option<String>,
}

/// Nom lisible d'après le nom de produit écrit dans l'exécutable, sinon son dossier, sinon son nom de fichier
fn nom_de_jeu(produit: &str, exe: &Path) -> String {
    let produit = produit.trim();
    let vague = |n: &str| n.is_empty() || ["bootstrap", "unreal", "unity", "launcher", "setup"].iter().any(|m| n.to_lowercase().contains(m));
    if !vague(produit) {
        return produit.chars().take(60).collect();
    }
    let dossiers = ["bin", "bin64", "x64", "win64", "binaries", "game", "release"];
    let parent = exe.ancestors().skip(1).filter_map(|d| d.file_name()).map(|n| n.to_string_lossy().to_string()).find(|n| !dossiers.contains(&n.to_lowercase().as_str()));
    parent.or_else(|| exe.file_stem().map(|n| n.to_string_lossy().to_string())).unwrap_or_default()
}

/// Fenêtre Windows « Ouvrir » pour choisir l'exécutable d'un jeu ; None si annulé
pub fn choisir_exe(fenetre: isize) -> Result<Option<JeuChoisi>, String> {
    let script = format!(
        r#"Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition 'public class Devant : System.Windows.Forms.IWin32Window {{ public System.IntPtr Handle {{ get; set; }} }}'
$d = New-Object System.Windows.Forms.OpenFileDialog
$d.Title = 'Choisis le fichier .exe du jeu'
$d.Filter = 'Jeux (*.exe)|*.exe'
$p = New-Object Devant
$p.Handle = [IntPtr]{fenetre}
if ($d.ShowDialog($p) -eq 'OK') {{
  $s = Get-AuthenticodeSignature -LiteralPath $d.FileName
  $par = if ($s.Status -eq 'Valid') {{ $s.SignerCertificate.GetNameInfo('SimpleName', $false) }} else {{ $null }}
  @{{ chemin = $d.FileName; produit = [string](Get-Item -LiteralPath $d.FileName).VersionInfo.ProductName; par = $par }} | ConvertTo-Json -Compress
}}"#
    );
    let sortie = crate::ps::executer(&script)?;
    if sortie.trim().is_empty() {
        return Ok(None);
    }
    let v: serde_json::Value = serde_json::from_str(sortie.trim()).map_err(|e| e.to_string())?;
    let chemin = v["chemin"].as_str().unwrap_or_default().to_string();
    let exe = Path::new(&chemin);
    Ok(Some(JeuChoisi {
        nom: nom_de_jeu(v["produit"].as_str().unwrap_or_default(), exe),
        exe: exe.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
        signe_par: v["par"].as_str().map(String::from),
        chemin,
    }))
}

/// Analyse Windows Defender d'un exécutable et des programmes à côté de lui (30 au plus).
/// « sain », « menace » ou « impossible » (Defender coupé ou remplacé par un autre antivirus).
pub fn analyser_exe(chemin: &str) -> Result<&'static str, String> {
    if !Path::new(chemin).is_file() {
        return Err("Fichier introuvable.".into());
    }
    let script = format!(
        r#"$exe = {exe}
$outil = Get-ChildItem "$env:ProgramData\Microsoft\Windows Defender\Platform\*\MpCmdRun.exe" -ErrorAction SilentlyContinue | Sort-Object FullName | Select-Object -Last 1 -ExpandProperty FullName
if (-not $outil) {{ $outil = "$env:ProgramFiles\Windows Defender\MpCmdRun.exe" }}
if (-not (Test-Path -LiteralPath $outil)) {{ 'impossible'; return }}
$voisins = Get-ChildItem -LiteralPath (Split-Path -LiteralPath $exe) -File | Where-Object {{ $_.Extension -in '.exe', '.dll', '.asi', '.bat', '.cmd', '.ps1', '.vbs' -and $_.FullName -ne $exe }} | Select-Object -First 29 -ExpandProperty FullName
$etat = 'sain'
foreach ($f in @($exe) + @($voisins)) {{
  if (-not $f) {{ continue }}
  $texte = & $outil -Scan -ScanType 3 -File $f -DisableRemediation | Out-String
  if ($LASTEXITCODE -eq 2) {{
    # 2 = menace trouvée, ou analyse impossible : la réponse de Defender ou son journal font la différence
    $vu = $texte -match 'found [1-9]\d* threat|Threat\s+:' -or (Get-MpThreatDetection -ErrorAction SilentlyContinue | Where-Object {{ ($_.Resources -join ' ') -like ('*' + [WildcardPattern]::Escape($f) + '*') }})
    if ($vu) {{ 'menace'; return }}
    $etat = 'impossible'
  }}
}}
$etat"#,
        exe = crate::ps::chaine(chemin)
    );
    Ok(match crate::ps::executer(&script)?.trim() {
        "sain" => "sain",
        "menace" => "menace",
        _ => "impossible",
    })
}

/// Premier exécutable du profil trouvé dans le dossier du jeu (4 niveaux au plus)
fn chercher_exe(dossier: &Path, noms: &[String]) -> Option<PathBuf> {
    let mut pile = vec![(dossier.to_path_buf(), 0u8)];
    let mut vus = 0usize;
    while let Some((d, profondeur)) = pile.pop() {
        // Un dossier illisible n'arrête pas la recherche
        for e in std::fs::read_dir(&d).into_iter().flatten().flatten() {
            vus += 1;
            if vus > 20_000 {
                return None;
            }
            let p = e.path();
            if p.is_dir() {
                if profondeur < 4 {
                    pile.push((p, profondeur + 1));
                }
            } else if noms.iter().any(|n| e.file_name().to_string_lossy().eq_ignore_ascii_case(n)) {
                return Some(p);
            }
        }
    }
    None
}

/// Le jeu installé correspondant au profil et la façon de le lancer
pub fn jouable(profil: &Profil, jeux: &[bibliotheques::JeuTrouve]) -> Option<(Option<u32>, bool)> {
    if let Some(chemin) = &profil.chemin {
        return Path::new(chemin).is_file().then_some((None, true));
    }
    let j = crate::images::meilleur(profil, jeux)?;
    Some((j.steam, j.lancement.is_some() || !j.dossier.is_empty()))
}

/// Lance le jeu. `compte` : SteamID64 du compte Steam à utiliser (jeux Steam). Renvoie un message pour l'interface.
pub fn lancer(profil: &Profil, compte: Option<&str>) -> Result<String, String> {
    if let Some(chemin) = &profil.chemin {
        lancer_sans_admin(Path::new(chemin))?;
        return Ok(format!("Lancement de {}…", profil.nom));
    }
    let jeux = bibliotheques::sources(false);
    let j = crate::images::meilleur(profil, &jeux).ok_or("Jeu introuvable dans tes bibliothèques (Steam, Epic, Ubisoft, Riot, GOG…). Lance-le depuis son launcher.")?;
    let mut message = format!("Lancement de {}…", profil.nom);
    if let (Some(id), Some(_)) = (compte, j.steam) {
        if crate::steam_comptes::basculer(id)? {
            message = format!("Steam redémarre sur ton autre compte, puis {} se lance…", profil.nom);
        }
    }
    match &j.lancement {
        Some(Lancement::Lien(lien)) => ouvrir(lien, "", None)?,
        Some(Lancement::Programme(programme, args)) => {
            let dossier = Path::new(programme).parent();
            ouvrir(programme, &args.join(" "), dossier)?
        }
        None => {
            let exe = chercher_exe(Path::new(&j.dossier), &profil.exes).ok_or("Exécutable du jeu introuvable : lance-le depuis son launcher.")?;
            ouvrir(&exe.to_string_lossy(), "", exe.parent())?
        }
    }
    Ok(message)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn noms_des_jeux_ajoutes() {
        assert_eq!(nom_de_jeu("  Hades II ", Path::new("/jeux/x/Hades2.exe")), "Hades II");
        assert_eq!(nom_de_jeu("", Path::new("/jeux/Mon Jeu/Binaries/Win64/jeu.exe")), "Mon Jeu");
        assert_eq!(nom_de_jeu("BootstrapPackagedGame", Path::new("/jeux/Palworld/Palworld.exe")), "Palworld");
    }
}
