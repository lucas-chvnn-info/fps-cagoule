// Ce que coûtent vraiment les programmes lancés avec Windows. Calcul pur : relie une ligne de démarrage à ses
// processus et résume le journal de démarrage de Windows.

use serde::Serialize;

/// Programme visé par une ligne de démarrage : « "C:\A\b.exe" /min » → c:\a\b.exe (minuscules, variables remplacées)
pub fn executable(commande: &str, var: impl Fn(&str) -> Option<String>) -> Option<String> {
    let mut c = commande.trim().to_string();
    // %LOCALAPPDATA%\… : au plus quelques variables par ligne
    for _ in 0..4 {
        let Some(a) = c.find('%') else { break };
        let Some(b) = c[a + 1..].find('%').map(|i| a + 1 + i) else { break };
        let Some(v) = var(&c[a + 1..b]) else { break };
        c.replace_range(a..=b, &v);
    }
    let c = c.to_lowercase();
    let brut = match c.strip_prefix('"') {
        Some(r) => r.split('"').next()?,
        // Sans guillemets, le chemin peut contenir des espaces : il s'arrête après « .exe »
        None => &c[..c.find(".exe").map_or(c.len(), |i| i + 4)],
    };
    (brut.ends_with(".exe") && brut.contains('\\')).then(|| brut.to_string())
}

/// Dossier propre au programme : ses autres processus y sont aussi (Discord est lancé par un Update.exe qui se ferme).
/// None pour un dossier partagé (Windows, racine de Program Files…) : seul l'exécutable compte alors.
fn dossier_propre(exe: &str) -> Option<&str> {
    let d = &exe[..exe.rfind('\\')?];
    let morceaux: Vec<&str> = d.split('\\').collect();
    let partage = morceaux.len() < 3 || morceaux[1] == "windows" || matches!(*morceaux.last()?, "program files" | "program files (x86)" | "local" | "roaming" | "programs" | "common files" | "desktop" | "downloads");
    (!partage).then_some(d)
}

/// Ce processus appartient-il au programme de cette ligne de démarrage ?
pub fn appartient(exe: &str, processus: &str) -> bool {
    let p = processus.to_lowercase();
    // Les jeux Steam sont rangés dans le dossier de Steam
    p == exe || dossier_propre(exe).is_some_and(|d| p.strip_prefix(d).is_some_and(|r| r.starts_with('\\') && !r.contains("\\steamapps\\")))
}

/// Un démarrage de Windows, en secondes
#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Demarrage {
    pub date: u64,
    /// Jusqu'à ce que le PC soit vraiment calme
    pub total: f32,
    /// Jusqu'au Bureau
    pub bureau: f32,
}

#[derive(Serialize, PartialEq, Debug)]
pub struct Lent {
    pub exe: String,
    /// Retard moyen ajouté, en secondes
    pub retard: f32,
    pub fois: usize,
}

/// `ralentis` : (programme, retard en ms) pour chaque démarrage où Windows l'a jugé trop lent
pub fn lents(ralentis: &[(String, u64)]) -> Vec<Lent> {
    let mut l: Vec<(String, u64, usize)> = vec![];
    for (nom, ms) in ralentis {
        let nom = nom.trim_end_matches('\0').trim().rsplit('\\').next().unwrap_or_default().to_lowercase();
        match l.iter_mut().find(|x| x.0 == nom) {
            Some(x) => { x.1 += ms; x.2 += 1; }
            None => l.push((nom, *ms, 1)),
        }
    }
    let mut l: Vec<Lent> = l.into_iter().map(|(exe, ms, fois)| Lent { exe, retard: (ms as f32 / fois as f32 / 100.0).round() / 10.0, fois }).filter(|x| x.retard >= 0.5).collect();
    l.sort_by(|a, b| b.retard.total_cmp(&a.retard));
    l
}

#[cfg(test)]
mod tests {
    use super::*;

    fn exe(c: &str) -> Option<String> {
        executable(c, |v| (v.eq_ignore_ascii_case("localappdata")).then(|| r"C:\Users\Moi\AppData\Local".into()))
    }

    #[test]
    fn lignes_de_demarrage() {
        assert_eq!(exe(r#""C:\Program Files (x86)\Steam\steam.exe" -silent"#).unwrap(), r"c:\program files (x86)\steam\steam.exe");
        assert_eq!(exe(r"C:\Program Files\Mon App\app.exe /min").unwrap(), r"c:\program files\mon app\app.exe");
        assert_eq!(exe(r"%LocalAppData%\Discord\Update.exe --processStart Discord.exe").unwrap(), r"c:\users\moi\appdata\local\discord\update.exe");
        assert_eq!(exe("notepad.exe"), None);
        assert_eq!(exe(r"%INCONNU%\a.exe").as_deref(), Some(r"%inconnu%\a.exe"));
        assert_eq!(exe(r"C:\Menu\Raccourci.lnk"), None);
        assert_eq!(exe(""), None);
    }

    #[test]
    fn processus_du_programme() {
        let discord = r"c:\users\moi\appdata\local\discord\update.exe";
        assert!(appartient(discord, r"C:\Users\Moi\AppData\Local\Discord\app-1.0.9\Discord.exe"));
        assert!(!appartient(discord, r"C:\Users\Moi\AppData\Local\DiscordCanary\Discord.exe"));
        let steam = r"c:\program files (x86)\steam\steam.exe";
        assert!(appartient(steam, r"C:\Program Files (x86)\Steam\bin\cef\steamwebhelper.exe"));
        assert!(!appartient(steam, r"C:\Program Files (x86)\Steam\steamapps\common\Jeu\jeu.exe"));
        // Dossier partagé : seulement lui-même
        let sante = r"c:\windows\system32\securityhealthsystray.exe";
        assert!(appartient(sante, r"C:\Windows\System32\SecurityHealthSystray.exe"));
        assert!(!appartient(sante, r"C:\Windows\System32\svchost.exe"));
        assert!(!appartient(r"c:\program files\a.exe", r"C:\Program Files\Autre\b.exe"));
    }

    #[test]
    fn programmes_lents() {
        let l = lents(&[(r"C:\A\Steam.exe".into(), 4000), ("steam.exe\0".into(), 2000), ("petit.exe".into(), 100), ("onedrive.exe".into(), 1240)]);
        assert_eq!(l, [Lent { exe: "steam.exe".into(), retard: 3.0, fois: 2 }, Lent { exe: "onedrive.exe".into(), retard: 1.2, fois: 1 }]);
    }
}
