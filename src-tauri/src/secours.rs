// Lecture et écriture des données de l'app (réglages, valeurs d'origine des optimisations, parties) sans rien perdre :
// coupure de courant, fichier abîmé, ou une seule valeur illisible au milieu de tout le reste.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::io::Write;
use std::path::Path;

/// Garde tout ce qui se lit : seuls les morceaux refusés par `valide` partent
fn epurer(v: &Value, valide: &dyn Fn(&Value) -> bool) -> Option<Value> {
    if valide(v) {
        return Some(v.clone());
    }
    let reste = match v {
        Value::Object(o) => {
            let seul = |c: &str, x: &Value| Value::Object([(c.to_string(), x.clone())].into_iter().collect());
            Value::Object(o.iter().filter_map(|(c, x)| Some((c.clone(), epurer(x, &|x| valide(&seul(c, x)))?))).collect())
        }
        Value::Array(l) => Value::Array(l.iter().filter_map(|x| epurer(x, &|x| valide(&Value::Array(vec![x.clone()])))).collect()),
        _ => return None,
    };
    valide(&reste).then_some(reste)
}

fn comprendre<T: for<'de> Deserialize<'de>>(texte: &str) -> Option<T> {
    if let Ok(v) = serde_json::from_str(texte) {
        return Some(v);
    }
    let v: Value = serde_json::from_str(texte).ok()?;
    serde_json::from_value(epurer(&v, &|v| T::deserialize(v).is_ok())?).ok()
}

pub fn lire_json<T: for<'de> Deserialize<'de> + Default>(chemin: &Path) -> T {
    let copie = || fs::read_to_string(chemin.with_extension("json.bak")).ok().and_then(|t| comprendre(&t)).unwrap_or_default();
    // Fichier absent (ou disparu) : la copie de secours du dernier enregistrement, s'il y en a une
    let Ok(octets) = fs::read(chemin) else { return copie() };
    let texte = String::from_utf8_lossy(&octets);
    if let Ok(v) = serde_json::from_str(&texte) {
        return v;
    }
    // Abîmé : mis de côté tel quel, puis ce qui se lit encore, sinon la copie de secours
    let _ = fs::copy(chemin, chemin.with_extension("illisible.json"));
    comprendre(&texte).unwrap_or_else(copie)
}

/// Écrit pour de bon sur le disque, pas seulement en mémoire : sinon une coupure de courant laisse un fichier vide
pub fn ecrire_sur(chemin: &Path, octets: &[u8]) -> std::io::Result<()> {
    let mut f = fs::File::create(chemin)?;
    f.write_all(octets)?;
    f.sync_all()
}

pub fn ecrire_json<T: Serialize>(chemin: &Path, valeur: &T) {
    if let Ok(texte) = serde_json::to_string_pretty(valeur) {
        ecrire_texte(chemin, &texte);
    }
}

/// `texte` : du JSON déjà prêt
pub fn ecrire_texte(chemin: &Path, texte: &str) {
    let tmp = chemin.with_extension("tmp");
    if ecrire_sur(&tmp, texte.as_bytes()).is_err() {
        return;
    }
    // Copie de secours de la version précédente, si elle se relit bien
    if fs::read_to_string(chemin).ok().is_some_and(|t| serde_json::from_str::<Value>(&t).is_ok()) {
        let _ = fs::copy(chemin, chemin.with_extension("json.bak"));
    }
    let _ = fs::rename(&tmp, chemin);
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::collections::HashMap;

    #[derive(Serialize, Deserialize, Default, Debug, PartialEq)]
    #[serde(default)]
    struct Reglages {
        boost: bool,
        applis: Vec<String>,
    }
    #[derive(Serialize, Deserialize, Default, Debug, PartialEq)]
    #[serde(default)]
    struct Donnees {
        reglages: Reglages,
        origines: HashMap<String, u32>,
        plan: Option<String>,
    }
    #[derive(Serialize, Deserialize, Debug, PartialEq)]
    struct Partie {
        jeu: String,
        fps: f64,
    }

    fn dossier(nom: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("fps-cagoule-secours-{nom}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn une_valeur_abimee_ne_fait_pas_tout_perdre() {
        let d = dossier("valeur");
        let f = d.join("config.json");
        fs::write(&f, json!({ "reglages": { "boost": true, "applis": ["a", 5, "b"] }, "origines": { "x": 1, "y": "?" }, "plan": 12, "inconnu": 1 }).to_string()).unwrap();
        let lu: Donnees = lire_json(&f);
        assert_eq!(lu, Donnees { reglages: Reglages { boost: true, applis: vec!["a".into(), "b".into()] }, origines: [("x".to_string(), 1)].into(), plan: None });
        assert!(d.join("config.illisible.json").exists());
        let p = d.join("sessions.json");
        fs::write(&p, r#"[{"jeu":"R6","fps":240},{"jeu":"R6"},{"jeu":"Rust","fps":90}]"#).unwrap();
        assert_eq!(lire_json::<Vec<Partie>>(&p).iter().map(|x| x.jeu.as_str()).collect::<Vec<_>>(), ["R6", "Rust"]);
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn fichier_vide_coupe_ou_disparu() {
        let d = dossier("fichier");
        let f = d.join("config.json");
        let v = |n: &str| Donnees { plan: Some(n.into()), ..Default::default() };
        ecrire_json(&f, &v("un"));
        ecrire_json(&f, &v("deux"));
        assert_eq!(lire_json::<Donnees>(&f), v("deux"));
        // Ce que laisse une coupure de courant : des zéros, ou un début de fichier
        for abime in [vec![0u8; 400], b"{\"plan\": \"de".to_vec(), vec![0xff, 0xfe, 0x80]] {
            fs::write(&f, abime).unwrap();
            assert_eq!(lire_json::<Donnees>(&f), v("un"));
        }
        fs::remove_file(&f).unwrap();
        assert_eq!(lire_json::<Donnees>(&f), v("un"));
        // Enregistrer par-dessus un fichier abîmé garde la bonne copie de secours
        fs::write(&f, [0u8; 9]).unwrap();
        ecrire_json(&f, &v("trois"));
        fs::write(&f, "").unwrap();
        assert_eq!(lire_json::<Donnees>(&f), v("un"));
        fs::remove_dir_all(d).unwrap();
    }
}
