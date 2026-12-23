// Copies des réglages d'un jeu, gardées après chaque partie : une mise à jour ou un plantage les remet parfois à zéro.
// Un sous-dossier par fichier : origine.txt (son chemin) et une copie par état différent, nommée par son heure.

use serde::Serialize;
use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};

const RECENTES: usize = 5;
const SEMAINES: usize = 8;
const SEMAINE: u64 = 7 * 86_400;
/// Un fichier de réglages fait quelques Ko : au-delà, ce n'en est pas un
const MAX_OCTETS: u64 = 2 << 20;

#[derive(Serialize, Debug, PartialEq)]
pub struct Copie {
    pub t: u64,
    /// Lignes différentes des réglages actuels
    pub differences: usize,
    /// Lignes en tout dans les réglages actuels
    pub lignes: usize,
}

fn sous_dossier(dossier: &Path, fichier: &Path) -> PathBuf {
    let h = fichier.to_string_lossy().to_lowercase().bytes().fold(0xcbf2_9ce4_8422_2325u64, |h, o| (h ^ o as u64).wrapping_mul(0x100_0000_01b3));
    dossier.join(format!("{h:016x}"))
}

fn heures(sous: &Path) -> Vec<u64> {
    let mut l: Vec<u64> = std::fs::read_dir(sous).into_iter().flatten().flatten().filter_map(|e| e.file_name().to_str()?.strip_suffix(".copie")?.parse().ok()).collect();
    l.sort_unstable();
    l
}

fn nom(sous: &Path, t: u64) -> PathBuf {
    sous.join(format!("{t}.copie"))
}

/// Les 5 dernières, puis une par semaine
fn a_enlever(l: &[u64]) -> Vec<u64> {
    let anciennes = &l[..l.len().saturating_sub(RECENTES)];
    let (mut vues, mut sortie) = (BTreeSet::new(), vec![]);
    for &t in anciennes.iter().rev() {
        if vues.len() >= SEMAINES || !vues.insert(t / SEMAINE) {
            sortie.push(t);
        }
    }
    sortie
}

/// Garde l'état actuel de ces fichiers, s'il n'est pas déjà gardé
pub fn garder(dossier: &Path, fichiers: &[PathBuf], t: u64) {
    for f in fichiers {
        if std::fs::metadata(f).map_or(true, |m| m.len() == 0 || m.len() > MAX_OCTETS) {
            continue;
        }
        let Ok(octets) = std::fs::read(f) else { continue };
        let sous = sous_dossier(dossier, f);
        let l = heures(&sous);
        match l.iter().rev().find(|&&x| std::fs::read(nom(&sous, x)).is_ok_and(|o| o == octets)) {
            Some(x) if Some(x) == l.last() => continue,
            // Retour à un ancien état : c'est lui le plus récent maintenant
            Some(&x) => drop(std::fs::rename(nom(&sous, x), nom(&sous, t))),
            None => {
                let tmp = sous.join("copie.tmp");
                let ecrit = std::fs::create_dir_all(&sous).and_then(|_| std::fs::write(sous.join("origine.txt"), f.to_string_lossy().as_bytes())).and_then(|_| std::fs::write(&tmp, &octets));
                if ecrit.is_err() || std::fs::rename(&tmp, nom(&sous, t)).is_err() {
                    continue;
                }
            }
        }
        for x in a_enlever(&heures(&sous)) {
            let _ = std::fs::remove_file(nom(&sous, x));
        }
    }
}

/// (fichier d'origine, dossier de ses copies)
fn gardes(dossier: &Path) -> Vec<(PathBuf, PathBuf)> {
    std::fs::read_dir(dossier).into_iter().flatten().flatten().filter_map(|e| Some((PathBuf::from(std::fs::read_to_string(e.path().join("origine.txt")).ok()?), e.path()))).collect()
}

/// La copie en vigueur à l'heure `t`
fn etat_a(sous: &Path, t: u64) -> Option<PathBuf> {
    let l = heures(sous);
    l.iter().rev().find(|&&x| x <= t).map(|&x| nom(sous, x))
}

/// Lignes de l'un absentes de l'autre, la plus grande des deux différences
fn differences(a: &str, b: &str) -> usize {
    let mut n: HashMap<&str, i64> = HashMap::new();
    a.lines().map(str::trim).filter(|l| !l.is_empty()).for_each(|l| *n.entry(l).or_default() += 1);
    b.lines().map(str::trim).filter(|l| !l.is_empty()).for_each(|l| *n.entry(l).or_default() -= 1);
    let somme = |s: i64| n.values().map(|v| (v * s).max(0)).sum::<i64>() as usize;
    somme(1).max(somme(-1))
}

/// Copies d'un jeu, la plus récente d'abord ; celles qui valent les réglages actuels n'y sont pas
pub fn liste(dossier: &Path) -> Vec<Copie> {
    let gardes = gardes(dossier);
    let texte = |p: &Path| std::fs::read(p).map(|o| crate::edition::decoder(&o).0).unwrap_or_default();
    let actuels: Vec<String> = gardes.iter().map(|(f, _)| texte(f)).collect();
    let temps: BTreeSet<u64> = gardes.iter().flat_map(|(_, s)| heures(s)).collect();
    let lignes = actuels.iter().map(|a| a.lines().filter(|l| !l.trim().is_empty()).count()).sum();
    temps
        .into_iter()
        .rev()
        .map(|t| Copie { t, differences: gardes.iter().zip(&actuels).filter_map(|((_, s), a)| Some(differences(&texte(&etat_a(s, t)?), a))).sum(), lignes })
        .filter(|c| c.differences > 0)
        .collect()
}

/// Remet les réglages tels qu'ils étaient à l'heure `t`. `permis` : ce fichier est-il bien un réglage de ce jeu ?
pub fn remettre(dossier: &Path, t: u64, permis: impl Fn(&Path) -> bool, ecrire: impl Fn(&Path, &[u8]) -> Result<(), String>) -> Result<usize, String> {
    let mut n = 0;
    for (origine, sous) in gardes(dossier) {
        let Some(copie) = etat_a(&sous, t).filter(|_| permis(&origine)) else { continue };
        let octets = std::fs::read(copie).map_err(|e| format!("Copie illisible : {e}"))?;
        if std::fs::read(&origine).is_ok_and(|o| o == octets) {
            continue;
        }
        ecrire(&origine, &octets)?;
        n += 1;
    }
    if n == 0 { Err("Cette copie n'existe plus.".into()) } else { Ok(n) }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn essai(nom: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("fpscagoule-copies-{nom}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    fn ecrire(p: &Path, o: &[u8]) -> Result<(), String> {
        std::fs::write(p, o).map_err(|e| e.to_string())
    }

    #[test]
    fn garde_compare_et_remet() {
        let d = essai("tour");
        let (f, g, c) = (d.join("jeu.ini"), d.join("autre.ini"), d.join("copies"));
        std::fs::write(&f, "a=1\r\nb=2\r\nc=3\r\n").unwrap();
        std::fs::write(&g, "x=1\n").unwrap();
        let tous = [f.clone(), g.clone()];
        garder(&c, &tous, 100);
        garder(&c, &tous, 200);
        assert!(liste(&c).is_empty(), "identique : rien à proposer");
        // Le jeu remet tout à zéro
        std::fs::write(&f, "a=0\r\nb=0\r\nc=3\r\n").unwrap();
        assert_eq!(liste(&c), [Copie { t: 100, differences: 2, lignes: 4 }]);
        garder(&c, &tous, 300);
        assert_eq!(liste(&c), [Copie { t: 100, differences: 2, lignes: 4 }]);
        assert_eq!(remettre(&c, 100, |_| true, ecrire), Ok(1));
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "a=1\r\nb=2\r\nc=3\r\n");
        // L'état d'avant reste récupérable, et l'ancien redevient le plus récent sans doublon
        garder(&c, &tous, 400);
        assert_eq!(liste(&c), [Copie { t: 300, differences: 2, lignes: 4 }]);
        assert!(remettre(&c, 300, |_| false, ecrire).is_err(), "un fichier étranger au jeu n'est jamais écrit");
        std::fs::remove_file(&f).unwrap();
        assert_eq!(remettre(&c, 400, |_| true, ecrire), Ok(1), "fichier disparu : il revient");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn menage() {
        let jour = 86_400;
        let l: Vec<u64> = (0..200).map(|j| 20_000 * jour + j * jour).collect();
        let enleve = a_enlever(&l);
        let reste: Vec<u64> = l.iter().copied().filter(|t| !enleve.contains(t)).collect();
        assert_eq!(reste.len(), RECENTES + SEMAINES);
        assert_eq!(reste[SEMAINES..], l[195..]);
        assert!(a_enlever(&l[..5]).is_empty() && a_enlever(&[]).is_empty());
    }

    #[test]
    fn differences_simples() {
        assert_eq!(differences("a=1\nb=2", "b=2\r\na=1\r\n"), 0);
        assert_eq!(differences("a=1\nb=2\nc=3", "a=1"), 2);
        assert_eq!(differences("", "a=1"), 1);
    }
}
