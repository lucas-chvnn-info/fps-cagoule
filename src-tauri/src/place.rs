// Ce qui remplit un disque : parcours complet, à la demande, en gardant seulement les gros dossiers et les gros fichiers.
// Rien n'est modifié ni supprimé.

use serde::Serialize;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering::Relaxed};
use std::sync::{Arc, Mutex};

const MO: u64 = 1024 * 1024;
/// Au plus autant d'éléments gardés par dossier : le reste se déduit de la taille du dossier
const PAR_DOSSIER: usize = 60;

#[derive(Serialize, Debug, PartialEq)]
pub struct Noeud {
    pub nom: String,
    pub octets: u64,
    pub fichier: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub dedans: Vec<Noeud>,
}

pub struct Parcours {
    stop: AtomicBool,
    octets: AtomicU64,
    fichiers: AtomicU64,
    /// Fils de travail encore disponibles
    fils: AtomicIsize,
    /// Taille à partir de laquelle un élément est gardé
    mini: u64,
}

static EN_COURS: Mutex<Option<Arc<Parcours>>> = Mutex::new(None);

/// Place réellement prise : un fichier OneDrive resté en ligne n'occupe rien
#[cfg(windows)]
fn sur_disque(m: &std::fs::Metadata) -> u64 {
    use std::os::windows::fs::MetadataExt;
    // OFFLINE, RECALL_ON_OPEN, RECALL_ON_DATA_ACCESS
    if m.file_attributes() & (0x1000 | 0x4_0000 | 0x40_0000) != 0 { 0 } else { m.len() }
}
#[cfg(not(windows))]
fn sur_disque(m: &std::fs::Metadata) -> u64 {
    m.len()
}

fn mesurer(dossier: &Path, p: &Parcours) -> (u64, Vec<Noeud>) {
    let (mut total, mut fichiers, mut gardes, mut sous) = (0u64, 0u64, vec![], vec![]);
    for e in std::fs::read_dir(dossier).into_iter().flatten().flatten() {
        if p.stop.load(Relaxed) {
            return (0, vec![]);
        }
        let Ok(genre) = e.file_type() else { continue };
        // Les raccourcis de dossiers mènent à un endroit déjà compté ailleurs
        if genre.is_symlink() {
            continue;
        }
        let nom = e.file_name().to_string_lossy().into_owned();
        if genre.is_dir() {
            sous.push(nom);
            continue;
        }
        let o = e.metadata().map_or(0, |m| sur_disque(&m));
        total += o;
        fichiers += 1;
        if o >= p.mini {
            gardes.push(Noeud { nom, octets: o, fichier: true, dedans: vec![] });
        }
    }
    p.octets.fetch_add(total, Relaxed);
    p.fichiers.fetch_add(fichiers, Relaxed);
    let dossiers: Vec<(String, (u64, Vec<Noeud>))> = std::thread::scope(|s| {
        let mut finis = vec![];
        let mut lances = vec![];
        for nom in sous {
            let chemin = dossier.join(&nom);
            if p.fils.fetch_sub(1, Relaxed) > 0 {
                lances.push((nom, s.spawn(move || {
                    let r = mesurer(&chemin, p);
                    p.fils.fetch_add(1, Relaxed);
                    r
                })));
            } else {
                p.fils.fetch_add(1, Relaxed);
                finis.push((nom, mesurer(&chemin, p)));
            }
        }
        finis.extend(lances.into_iter().map(|(nom, f)| (nom, f.join().unwrap_or_default())));
        finis
    });
    for (nom, (octets, dedans)) in dossiers {
        total += octets;
        if octets >= p.mini {
            gardes.push(Noeud { nom, octets, fichier: false, dedans });
        }
    }
    gardes.sort_by(|a, b| b.octets.cmp(&a.octets));
    gardes.truncate(PAR_DOSSIER);
    (total, gardes)
}

/// `utilise` : octets occupés d'après Windows, pour régler le niveau de détail. Rien si le parcours est annulé.
pub fn analyser(racine: &Path, utilise: u64) -> Option<Noeud> {
    annuler();
    let coeurs = std::thread::available_parallelism().map_or(2, |n| n.get());
    let p = Arc::new(Parcours {
        stop: AtomicBool::new(false),
        octets: AtomicU64::new(0),
        fichiers: AtomicU64::new(0),
        fils: AtomicIsize::new(coeurs.clamp(2, 8) as isize - 1),
        mini: (utilise / 5000).max(20 * MO),
    });
    *EN_COURS.lock().unwrap() = Some(p.clone());
    let (octets, dedans) = mesurer(racine, &p);
    (!p.stop.load(Relaxed)).then(|| Noeud { nom: racine.to_string_lossy().into_owned(), octets, fichier: false, dedans })
}

/// Octets et fichiers déjà comptés
pub fn avancement() -> (u64, u64) {
    EN_COURS.lock().unwrap().as_ref().map_or((0, 0), |p| (p.octets.load(Relaxed), p.fichiers.load(Relaxed)))
}

pub fn annuler() {
    if let Some(p) = EN_COURS.lock().unwrap().take() {
        p.stop.store(true, Relaxed);
    }
}

/// « c: » → « C:\ » ; rien si ce n'est pas une lettre de disque
pub fn racine(lettre: &str) -> Option<String> {
    let mut c = lettre.chars();
    let l = c.next().filter(char::is_ascii_alphabetic)?;
    (c.as_str() == ":").then(|| format!(r"{}:\", l.to_ascii_uppercase()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lettres_de_disque() {
        assert_eq!(racine("c:").as_deref(), Some(r"C:\"));
        for x in ["", "c", ":", "cd:", r"c:\Windows", "é:"] {
            assert_eq!(racine(x), None, "{x}");
        }
    }

    #[test]
    fn gros_elements_seulement() {
        let d = std::env::temp_dir().join(format!("fc-place-{}", std::process::id()));
        std::fs::create_dir_all(d.join("jeux/a")).unwrap();
        std::fs::create_dir_all(d.join("vide")).unwrap();
        let ecrire = |f: &str, mo: u64| std::fs::File::create(d.join(f)).unwrap().set_len(mo * MO).unwrap();
        ecrire("jeux/a/gros.pak", 60);
        ecrire("jeux/petit.txt", 1);
        ecrire("film.mp4", 30);
        let r = analyser(&d, 0).unwrap();
        assert_eq!(r.octets, 91 * MO);
        assert_eq!(r.dedans.iter().map(|n| (n.nom.as_str(), n.octets / MO, n.fichier)).collect::<Vec<_>>(), [("jeux", 61, false), ("film.mp4", 30, true)]);
        assert_eq!(r.dedans[0].dedans[0].dedans[0].nom, "gros.pak");
        assert_eq!(avancement(), (91 * MO, 3));
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn vrai_disque() {
        let debut = std::time::Instant::now();
        let r = analyser(Path::new(r"C:\"), 100 << 30).unwrap();
        println!("place : {} Go en {} fichiers, {:.1} s ; {:?}", r.octets >> 30, avancement().1, debut.elapsed().as_secs_f32(), r.dedans.iter().take(5).map(|n| (&n.nom, n.octets >> 30)).collect::<Vec<_>>());
        assert!(r.octets > 1 << 30 && !r.dedans.is_empty());
    }
}
