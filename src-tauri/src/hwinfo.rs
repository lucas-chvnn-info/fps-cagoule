// HWiNFO, installé et réglé d'un clic : c'est lui qui lit la température du processeur, avec son propre pilote signé.
// FPS Cagoule n'installe rien sans ce clic, et ne fait que lire ce que HWiNFO partage.

use crate::{mesures, systeme};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::{Duration, Instant};

/// Ouvert par FPS Cagoule : il se ferme avec elle. Celui que l'utilisateur a ouvert lui-même reste.
static A_NOUS: AtomicBool = AtomicBool::new(false);

const PROGRAMME: &str = "HWiNFO64.EXE";
/// Capteurs seuls, partagés avec les autres programmes, sans aucune fenêtre
const VOULU: [(&str, &str); 9] = [
    ("SensorsOnly", "1"), ("SensorsSM", "1"), ("OpenSensors", "1"), ("OpenSystemSummary", "0"), ("MinimalizeMainWnd", "1"),
    ("MinimalizeSensors", "1"), ("MinimalizeSensorsClose", "1"), ("ShowWelcomeAndProgress", "0"), ("AutoUpdate", "0"),
];

/// Le fichier de réglages complété : ce que l'utilisateur a réglé d'autre ne bouge pas
fn regler(texte: &str) -> String {
    let mut lignes: Vec<String> = texte.lines().map(str::to_string).collect();
    let debut = lignes.iter().position(|l| l.trim().eq_ignore_ascii_case("[Settings]")).unwrap_or_else(|| {
        lignes.push("[Settings]".into());
        lignes.len() - 1
    });
    for (cle, valeur) in VOULU {
        let fin = lignes[debut + 1..].iter().position(|l| l.trim_start().starts_with('[')).map_or(lignes.len(), |i| debut + 1 + i);
        let ligne = format!("{cle}={valeur}");
        match lignes[debut + 1..fin].iter().position(|l| l.split('=').next().is_some_and(|c| c.trim().eq_ignore_ascii_case(cle))) {
            Some(i) => lignes[debut + 1 + i] = ligne,
            None => lignes.insert(debut + 1, ligne),
        }
    }
    lignes.join("\r\n") + "\r\n"
}

/// Le même fichier en octets : les noms de capteurs avec accents, dans l'alphabet de Windows, ressortent intacts.
/// Rien si le fichier est d'un genre inconnu (UTF-16) : mieux vaut ne pas y toucher.
fn regler_octets(o: &[u8]) -> Option<Vec<u8>> {
    if o.contains(&0) {
        return None;
    }
    let texte: String = o.iter().map(|b| char::from(*b)).collect();
    Some(regler(&texte).chars().map(|c| c as u8).collect())
}

fn ouverts() -> Vec<u32> {
    systeme::processus().into_iter().filter(|p| p.nom.eq_ignore_ascii_case(PROGRAMME)).map(|p| p.pid).collect()
}

/// Celui qui est ouvert, sinon celui installé
fn chemin() -> Option<PathBuf> {
    let ouvert = ouverts().into_iter().find_map(systeme::chemin_exe).map(PathBuf::from);
    ouvert.or_else(|| Some(PathBuf::from(std::env::var_os("ProgramW6432")?).join("HWiNFO64").join(PROGRAMME))).filter(|p| p.is_file())
}

fn installer() -> Result<PathBuf, String> {
    use std::os::windows::process::CommandExt;
    let secours = "Installe-le depuis hwinfo.com, puis réessaie.";
    let mut c = std::process::Command::new("winget")
        .args(["install", "--id", "REALiX.HWiNFO", "--exact", "--source", "winget", "--silent", "--accept-source-agreements", "--accept-package-agreements", "--disable-interactivity"])
        .creation_flags(0x0800_0000)
        .stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|_| format!("L'installateur de Windows (winget) manque sur ce PC. {secours}"))?;
    let debut = Instant::now();
    while c.try_wait().map_err(|e| e.to_string())?.is_none() {
        if debut.elapsed() > Duration::from_secs(180) {
            let _ = c.kill();
            return Err(format!("L'installation de HWiNFO prend trop de temps. {secours}"));
        }
        std::thread::sleep(Duration::from_millis(400));
    }
    chemin().ok_or_else(|| format!("HWiNFO ne s'est pas installé. {secours}"))
}

/// Par ShellExecute : HWiNFO demande les droits administrateur, et un lancement direct est refusé (erreur 740)
fn ouvrir(exe: &Path) -> Result<(), String> {
    crate::lancement::ouvrir(&exe.to_string_lossy(), "", exe.parent())?;
    A_NOUS.store(true, Relaxed);
    Ok(())
}

/// Installe HWiNFO s'il manque, le règle et l'ouvre. Renvoie la température, ou rien si ce processeur n'en donne pas.
pub fn activer() -> Result<Option<f64>, String> {
    if let Some(t) = mesures::temp_cpu() {
        return Ok(Some(t));
    }
    let exe = match chemin() {
        Some(p) => p,
        None => installer()?,
    };
    // Il réécrit ses réglages en se fermant, et ne les relit qu'à l'ouverture
    ouverts().into_iter().for_each(|p| { systeme::terminer(p); });
    std::thread::sleep(Duration::from_millis(800));
    let ini = exe.with_extension("INI");
    let avant = match std::fs::read(&ini) {
        Ok(o) => o,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => vec![],
        Err(e) => return Err(format!("Réglages de HWiNFO impossibles à lire : {e}")),
    };
    if let Some(apres) = regler_octets(&avant).filter(|a| *a != avant) {
        crate::secours::ecrire_sur(&ini, &apres).map_err(|e| format!("Réglages de HWiNFO impossibles à écrire : {e}"))?;
    }
    ouvrir(&exe)?;
    let debut = Instant::now();
    while debut.elapsed() < Duration::from_secs(25) {
        std::thread::sleep(Duration::from_millis(500));
        if let Some(t) = mesures::temp_cpu() {
            return Ok(Some(t));
        }
        // Ouvert et partagé, mais rien pour le processeur : inutile d'attendre plus
        if debut.elapsed() > Duration::from_secs(12) && mesures::hwinfo_ouvert() {
            return Ok(None);
        }
    }
    if mesures::hwinfo_ouvert() { Ok(None) } else { Err("HWiNFO est ouvert, mais ne partage pas ses mesures.".into()) }
}

/// Au lancement de l'app, si l'utilisateur l'a activé
pub fn au_demarrage() {
    if ouverts().is_empty() {
        if let Some(exe) = chemin() {
            let _ = ouvrir(&exe);
        }
    }
}

/// Noms de pilotes HWiNFO dans la réponse de « sc query », quelle que soit la langue de Windows
fn pilotes(reponse: &str) -> Vec<&str> {
    let mut l: Vec<&str> = reponse.split_whitespace().filter(|m| m.len() > 6 && m.to_ascii_lowercase().starts_with("hwinfo") && m.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')).collect();
    l.sort_unstable();
    l.dedup();
    l
}

/// Ferme HWiNFO et décharge son pilote : un anti-triche ne le voit plus, sans redémarrer
pub fn couper() {
    A_NOUS.store(false, Relaxed);
    ouverts().into_iter().for_each(|p| { systeme::terminer(p); });
    std::thread::sleep(Duration::from_millis(300));
    if let Ok(r) = systeme::executer("sc.exe", &["query", "type=", "driver", "bufsize=", "200000"]) {
        for nom in pilotes(&String::from_utf8_lossy(&r.stdout)) {
            let _ = systeme::executer("sc.exe", &["stop", nom]);
        }
    }
}

/// L'app se ferme pour de bon
pub fn fin() {
    if A_NOUS.load(Relaxed) {
        couper();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pilotes_trouves() {
        let r = "SERVICE_NAME: disk\r\nDISPLAY_NAME: Disque\r\n\r\nNOM_SERVICE: HWiNFO_218\r\nDISPLAY_NAME: HWiNFO Kernel Driver (v218)\r\n        ÉTAT : 4  RUNNING\r\n";
        assert_eq!(pilotes(r), ["HWiNFO_218"]);
        assert!(pilotes("SERVICE_NAME: disk").is_empty());
    }

    #[test]
    fn accents_intacts() {
        // « Température » en Windows-1252 et en UTF-8, puis un octet sans lettre
        let avant = b"[Settings]\r\nNom=Temp\xe9rature\r\nAutre=Temp\xc3\xa9rature \x81\r\n";
        let apres = regler_octets(avant).unwrap();
        for ligne in [&b"Nom=Temp\xe9rature\r\n"[..], b"Autre=Temp\xc3\xa9rature \x81\r\n", b"SensorsSM=1\r\n"] {
            assert!(apres.windows(ligne.len()).any(|w| w == ligne));
        }
        assert_eq!(regler_octets(&apres).unwrap(), apres);
        assert_eq!(regler_octets(b"\xff\xfe[\0S\0"), None);
    }

    #[test]
    fn reglages_completes_sans_perdre_les_autres() {
        let neuf = regler("");
        assert!(neuf.starts_with("[Settings]\r\n") && neuf.contains("SensorsSM=1\r\n") && neuf.lines().count() == 10, "{neuf}");
        let t = regler("[Settings]\r\nTheme=1\r\nSensorsSM=0\r\n[Autre]\r\nsensorsonly=5\r\n");
        assert!(t.contains("Theme=1") && t.contains("SensorsSM=1") && !t.contains("SensorsSM=0"), "{t}");
        assert!(t.ends_with("[Autre]\r\nsensorsonly=5\r\n"), "l'autre partie ne bouge pas : {t}");
        assert_eq!(regler(&t), t, "déjà réglé : rien ne change");
    }
}
