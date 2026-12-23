// La connexion pendant une partie : un ping à la box et un à Internet toutes les 3 secondes.
// Calcul pur : dit si les coups de lag venaient de chez soi (box, Wi-Fi) ou d'Internet.

use serde::{Deserialize, Serialize};

/// Temps en ms, None = pas de réponse en une seconde
#[derive(Clone, Copy)]
pub struct Releve {
    pub seconde: u32,
    pub maison: Option<u32>,
    pub internet: Option<u32>,
}

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
pub struct Connexion {
    /// Ping habituel vers Internet (médiane, ms)
    pub ping: u32,
    /// % de pings restés sans réponse
    pub pertes: f32,
    /// « stable », « maison » ou « internet »
    pub genre: String,
    /// Coups de lag, dans l'ordre : (seconde, vient de chez soi)
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub lags: Vec<(u32, bool)>,
    /// Programme qui prenait la connexion pendant la partie
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub telecharge: Option<Telecharge>,
}

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
pub struct Telecharge {
    pub nom: String,
    pub secondes: u32,
    /// Moyenne, en Mb/s
    pub mbps: f32,
    pub envoie: bool,
    /// Coups de lag tombés pendant ce temps
    pub lags: u32,
}

/// Trois secondes où la connexion était chargée : le programme qui en prenait le plus
#[derive(Clone)]
pub struct Charge {
    pub seconde: u32,
    pub duree: u32,
    pub nom: String,
    pub mbps: f64,
    pub envoie: bool,
}

/// Le programme qui a chargé la connexion le plus longtemps, s'il l'a fait au moins vingt secondes
pub fn coupable(charges: &[Charge], lags: &[(u32, bool)]) -> Option<Telecharge> {
    let total = |nom: &str| charges.iter().filter(|c| c.nom == nom).map(|c| c.duree).sum::<u32>();
    let nom = &charges.iter().max_by_key(|c| total(&c.nom))?.nom;
    let siennes: Vec<&Charge> = charges.iter().filter(|c| &c.nom == nom).collect();
    let secondes = total(nom);
    // Le ping se dégrade juste après le début, et met un instant à revenir
    let pendant = |s: u32| siennes.iter().any(|c| s + 6 >= c.seconde && s <= c.seconde + c.duree + 3);
    (secondes >= 20).then(|| Telecharge {
        nom: nom.clone(),
        secondes,
        mbps: (siennes.iter().map(|c| c.mbps * c.duree as f64).sum::<f64>() / secondes as f64).round() as f32,
        envoie: siennes.iter().filter(|c| c.envoie).count() * 2 > siennes.len(),
        lags: lags.iter().filter(|l| pendant(l.0)).count() as u32,
    })
}

const MAX_LAGS: usize = 80;

fn mediane(v: impl Iterator<Item = u32>) -> Option<u32> {
    let mut l: Vec<u32> = v.collect();
    l.sort_unstable();
    l.get(l.len() / 2).copied()
}

/// Rien sous deux minutes de relevés, ou si Internet n'a presque jamais répondu (ping bloqué sur ce réseau)
pub fn analyser(l: &[Releve]) -> Option<Connexion> {
    let recus = l.iter().filter(|r| r.internet.is_some()).count();
    if l.len() < 40 || recus * 2 < l.len() {
        return None;
    }
    let ping = mediane(l.iter().filter_map(|r| r.internet))?;
    // Certaines box ne répondent jamais au ping : on ne les accuse pas
    let maison = mediane(l.iter().filter_map(|r| r.maison)).filter(|_| l.iter().filter(|r| r.maison.is_some()).count() * 5 >= l.len() * 4);
    let mauvais = |v: Option<u32>, normal: u32, marge: u32| v.is_none_or(|v| v >= normal + marge.max(normal));
    let mut lags: Vec<(u32, bool)> = vec![];
    let (mut dernier, mut touches) = (None, 0usize);
    for (i, r) in l.iter().enumerate() {
        if !mauvais(r.internet, ping, 40) {
            continue;
        }
        touches += 1;
        let ici = maison.is_some_and(|m| mauvais(r.maison, m, 25));
        // Des relevés mauvais à la suite sont un seul coup de lag
        match lags.last_mut().filter(|_| dernier == Some(i.wrapping_sub(1))) {
            Some(d) => d.1 |= ici,
            None => lags.push((r.seconde, ici)),
        }
        dernier = Some(i);
    }
    // Un ping perdu de temps en temps est normal
    let genre = if lags.len() < 3 || touches * 100 < l.len() {
        "stable"
    } else if lags.iter().filter(|x| x.1).count() * 2 >= lags.len() {
        "maison"
    } else {
        "internet"
    };
    lags.truncate(MAX_LAGS);
    Some(Connexion { ping, pertes: ((l.len() - recus) as f32 / l.len() as f32 * 1000.0).round() / 10.0, genre: genre.into(), lags, telecharge: None })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn partie(n: u32, f: impl Fn(u32) -> (Option<u32>, Option<u32>)) -> Vec<Releve> {
        (0..n).map(|i| { let (maison, internet) = f(i); Releve { seconde: i * 3, maison, internet } }).collect()
    }

    #[test]
    fn d_ou_vient_le_lag() {
        let genre = |l: &[Releve]| analyser(l).unwrap().genre;
        assert_eq!(genre(&partie(200, |i| (Some(1), Some(12 + i % 5)))), "stable");
        // Un seul ping perdu en dix minutes : normal
        assert_eq!(genre(&partie(200, |i| (Some(1), (i != 50).then_some(12)))), "stable");
        let l = partie(200, |i| if i % 20 < 2 { (Some(90), Some(140)) } else { (Some(1), Some(12)) });
        let c = analyser(&l).unwrap();
        assert_eq!((c.genre.as_str(), c.lags.len(), c.lags[1], c.ping), ("maison", 10, (60, true), 12));
        let c = analyser(&partie(200, |i| (Some(1), (i % 20 > 0).then_some(12)))).unwrap();
        assert_eq!((c.genre.as_str(), c.pertes), ("internet", 5.0));
    }

    #[test]
    fn qui_telechargeait() {
        let c = |seconde, nom: &str, mbps| Charge { seconde, duree: 3, nom: nom.into(), mbps, envoie: false };
        let l: Vec<Charge> = (0..20).map(|i| c(60 + i * 3, "steam.exe", 200.0)).chain((0..3).map(|i| c(300 + i * 3, "chrome.exe", 40.0))).collect();
        let t = coupable(&l, &[(20, false), (63, false), (90, false), (301, false)]).unwrap();
        assert_eq!((t.nom.as_str(), t.secondes, t.mbps, t.lags, t.envoie), ("steam.exe", 60, 200.0, 2, false));
        // Quelques secondes ne comptent pas
        assert_eq!(coupable(&l[20..], &[]), None);
        assert_eq!(coupable(&[], &[]), None);
    }

    #[test]
    fn reseaux_particuliers() {
        // Box muette : le lag n'est jamais mis sur son dos
        let c = analyser(&partie(200, |i| (None, Some(if i % 20 == 0 { 200 } else { 12 })))).unwrap();
        assert_eq!(c.genre, "internet");
        assert_eq!(analyser(&partie(200, |_| (Some(1), None))), None);
        assert_eq!(analyser(&partie(20, |_| (Some(1), Some(10)))), None);
        // Connexion lente mais régulière : pas de lag
        assert_eq!(analyser(&partie(100, |i| (Some(3), Some(90 + i % 30)))).unwrap().genre, "stable");
    }
}
