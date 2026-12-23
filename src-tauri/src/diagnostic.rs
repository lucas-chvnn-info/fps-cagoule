// Plantages de l'app elle-même : l'app s'arrête net, alors la raison est écrite dans un fichier juste avant.

use std::path::{Path, PathBuf};

const GARDES: usize = 20;

fn fichier(dossier: &Path) -> PathBuf {
    dossier.join("plantages-app.txt")
}

fn ajouter(dossier: &Path, ligne: &str) {
    let avant = std::fs::read_to_string(fichier(dossier)).unwrap_or_default();
    let mut l: Vec<&str> = avant.lines().collect();
    l.push(ligne);
    let _ = std::fs::write(fichier(dossier), l[l.len().saturating_sub(GARDES)..].join("\n"));
}

pub fn installer(dossier: PathBuf) {
    let defaut = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |p| {
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let quoi = p.payload().downcast_ref::<&str>().map(|s| s.to_string()).or_else(|| p.payload().downcast_ref::<String>().cloned()).unwrap_or_default();
        let ou = p.location().map(|l| format!("{}:{}", l.file(), l.line())).unwrap_or_default();
        let fil = std::thread::current().name().unwrap_or("?").to_string();
        ajouter(&dossier, &format!("{t} {} {ou} [{fil}] {}", env!("CARGO_PKG_VERSION"), quoi.replace(['\r', '\n'], " ")));
        defaut(p);
    }));
}

/// Les derniers plantages, un par ligne : heure Unix, version, endroit, raison
pub fn plantages(dossier: &Path) -> Vec<String> {
    std::fs::read_to_string(fichier(dossier)).unwrap_or_default().lines().map(str::to_string).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garde_les_derniers() {
        let d = std::env::temp_dir().join(format!("fpscagoule-diag-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        assert!(plantages(&d).is_empty());
        (0..25).for_each(|i| ajouter(&d, &format!("plantage {i}")));
        let l = plantages(&d);
        assert_eq!((l.len(), l[0].as_str(), l[19].as_str()), (20, "plantage 5", "plantage 24"));
        let _ = std::fs::remove_dir_all(&d);
    }
}
