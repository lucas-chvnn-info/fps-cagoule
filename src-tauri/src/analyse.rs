// L'analyse du PC (analyse.ps1) : ses deux parties et le matériel (materiel.rs) sont lus en même temps, puis réunis.

use serde_json::Value;

const SCRIPT: &str = include_str!("analyse.ps1");

/// Chaque partie, précédée des fonctions communes
fn parties() -> Vec<String> {
    let mut l = SCRIPT.split("#=== partie");
    let commun = l.next().unwrap_or_default();
    l.map(|p| format!("{commun}\n{p}")).collect()
}

pub fn lire() -> Result<Value, String> {
    let lues: Vec<Result<Value, String>> = std::thread::scope(|s| {
        let fils: Vec<_> = parties().into_iter().map(|p| s.spawn(move || crate::ps::lire_json(&p))).collect();
        fils.into_iter().map(|f| f.join().unwrap_or_else(|_| Err("Analyse interrompue".into()))).collect()
    });
    let mut tout = match crate::materiel::lire() {
        Value::Object(m) => m,
        _ => serde_json::Map::new(),
    };
    for l in lues {
        if let Value::Object(m) = l? {
            tout.extend(m);
        }
    }
    Ok(Value::Object(tout))
}

#[cfg(test)]
mod tests {
    #[test]
    fn deux_parties_completes() {
        let l = super::parties();
        assert_eq!(l.len(), 2);
        assert!(l.iter().all(|p| p.contains("function Essai") && p.trim_end().ends_with("ConvertTo-Json -Depth 6 -Compress")));
    }
}
