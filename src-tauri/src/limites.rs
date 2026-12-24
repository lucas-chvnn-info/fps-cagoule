// Ce qui a limité les FPS d'une partie : carte graphique, processeur, chaleur ou limite de FPS.
// Calcul pur, à partir d'un relevé léger toutes les quelques secondes et de la courbe des FPS.

use serde::{Deserialize, Serialize};

/// Un relevé pendant la partie, en %
#[derive(Clone, Copy, Default)]
pub struct Releve {
    pub gpu: Option<u32>,
    pub cpu: Option<f64>,
    pub vram: Option<f64>,
    /// Mémoire vive occupée
    pub ram: Option<f64>,
    /// La carte graphique baisse sa fréquence parce qu'elle est trop chaude
    pub chaleur: bool,
    /// Donnée par HWiNFO ou Core Temp s'ils sont ouverts
    pub temp_cpu: Option<i32>,
    pub temp_gpu: Option<i32>,
}

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
pub struct Limite {
    /// « chaleur », « gpu », « plafond » ou « cpu »
    pub genre: String,
    pub gpu: u32,
    #[serde(default)]
    pub cpu: Option<u32>,
    #[serde(default)]
    pub vram: Option<u32>,
    /// Mémoire vive : niveau atteint ou dépassé pendant au moins un quart de la partie
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ram: Option<u32>,
    /// FPS auxquels la partie est restée bloquée
    #[serde(default)]
    pub plafond: Option<u16>,
}

fn moyenne(v: impl Iterator<Item = f64>) -> Option<f64> {
    let (n, s) = v.fold((0u32, 0.0), |(n, s), x| (n + 1, s + x));
    (n > 0).then(|| s / n as f64)
}

/// Température que le processeur atteint ou dépasse 5 % du temps : un processeur récent fait des pics d'une seconde sans gravité
pub fn cpu_chaud(releves: &[Releve]) -> Option<i32> {
    let mut l: Vec<i32> = releves.iter().filter_map(|r| r.temp_cpu).filter(|t| (1..=130).contains(t)).collect();
    l.sort_unstable();
    (l.len() >= 20).then(|| l[l.len() * 95 / 100])
}

/// Température d'un composant au fil de la partie, en `points` valeurs au plus. Vide si trop peu de relevés.
pub fn temperatures(releves: &[Releve], points: usize, lire: fn(&Releve) -> Option<i32>) -> Vec<u8> {
    let l: Vec<i32> = releves.iter().filter_map(lire).filter(|t| (1..=130).contains(t)).collect();
    if l.len() < 20 || points == 0 {
        return vec![];
    }
    let n = points.min(l.len());
    (0..n).map(|i| {
        let t = &l[i * l.len() / n..(i + 1) * l.len() / n];
        (t.iter().sum::<i32>() as f64 / t.len() as f64).round() as u8
    }).collect()
}

/// Niveau atteint ou dépassé pendant au moins un quart des relevés : un pic d'une seconde ne compte pas
fn tenu(v: impl Iterator<Item = f64>) -> Option<f64> {
    let mut l: Vec<f64> = v.collect();
    l.sort_unstable_by(f64::total_cmp);
    (!l.is_empty()).then(|| l[l.len() * 3 / 4])
}

/// FPS collés à une même valeur haute pendant plus de la moitié de la partie : limite du jeu, du pilote ou de l'écran
pub fn plafond(courbe: &[u16]) -> Option<u16> {
    if courbe.len() < 20 {
        return None;
    }
    let mut c = courbe.to_vec();
    c.sort_unstable();
    let haut = c[c.len() * 95 / 100] as f64;
    let colles = c.iter().filter(|f| (**f as f64 - haut).abs() <= (haut * 0.015).max(1.0)).count();
    (haut >= 20.0 && colles * 2 > c.len()).then_some(haut as u16)
}

/// Rien sous une vingtaine de relevés (partie trop courte) ou sans la charge de la carte graphique
pub fn evaluer(releves: &[Releve], courbe: &[u16]) -> Option<Limite> {
    let gpus: Vec<u32> = releves.iter().filter_map(|r| r.gpu).collect();
    if gpus.len() < 20 {
        return None;
    }
    let part = |n: usize| n as f64 / gpus.len() as f64;
    let pleine = part(gpus.iter().filter(|g| **g >= 95).count());
    let chaude = part(releves.iter().filter(|r| r.chaleur).count());
    let plafond = plafond(courbe);
    let genre = if chaude >= 0.25 {
        "chaleur"
    } else if pleine >= 0.5 {
        "gpu"
    } else if plafond.is_some() {
        "plafond"
    } else {
        // La carte graphique attend et rien ne retient les FPS : c'est le processeur qui ne prépare pas assez d'images
        "cpu"
    };
    Some(Limite {
        genre: genre.into(),
        gpu: moyenne(gpus.iter().map(|g| *g as f64))?.round() as u32,
        cpu: moyenne(releves.iter().filter_map(|r| r.cpu)).map(|v| v.round() as u32),
        vram: releves.iter().filter_map(|r| r.vram).fold(None, |a: Option<f64>, v| Some(a.map_or(v, |a| a.max(v)))).map(|v| v.round() as u32),
        ram: tenu(releves.iter().filter_map(|r| r.ram)).map(|v| v.round() as u32),
        plafond: if genre == "plafond" { plafond } else { None },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn partie(gpu: u32, chaleur: bool) -> Vec<Releve> {
        (0..60).map(|i| Releve { temp_gpu: None, gpu: Some(if i < 5 { 20 } else { gpu }), cpu: Some(40.0), vram: Some(50.0 + i as f64 / 10.0), ram: Some(if i < 40 { 60.0 } else { 95.0 }), chaleur, temp_cpu: None }).collect()
    }
    /// FPS libres, qui bougent d'une tranche à l'autre
    fn libre() -> Vec<u16> {
        (0..100).map(|i| 180 + (i * 37 % 60) as u16).collect()
    }

    #[test]
    fn temperatures_resumees() {
        let l = |n: i32| (0..n).map(|i| Releve { temp_gpu: Some(50 + i * 20 / n), ..Default::default() }).collect::<Vec<_>>();
        assert!(temperatures(&l(10), 120, |r| r.temp_gpu).is_empty());
        assert_eq!(temperatures(&l(50), 120, |r| r.temp_gpu).len(), 50);
        let t = temperatures(&l(2000), 120, |r| r.temp_gpu);
        assert_eq!((t.len(), t[0]), (120, 50));
        assert!(t[119] >= 69 && t.windows(2).all(|p| p[0] <= p[1]));
        assert!(temperatures(&[Releve::default(); 40], 120, |r| r.temp_gpu).is_empty());
    }

    #[test]
    fn memoire_vive_tenue() {
        assert_eq!(evaluer(&partie(99, false), &libre()).unwrap().ram, Some(95), "pleine un tiers de la partie");
        let mut l = partie(99, false);
        l.iter_mut().enumerate().for_each(|(i, r)| r.ram = Some(if i == 30 { 99.0 } else { 60.0 }));
        assert_eq!(evaluer(&l, &libre()).unwrap().ram, Some(60), "un seul pic");
        l.iter_mut().for_each(|r| r.ram = None);
        assert_eq!(evaluer(&l, &libre()).unwrap().ram, None);
        // Une partie d'avant, sans cette mesure, se relit
        assert_eq!(serde_json::from_str::<Limite>(r#"{"genre":"gpu","gpu":97}"#).unwrap().ram, None);
    }

    #[test]
    fn chaque_limite() {
        let genre = |r: &[Releve], c: &[u16]| evaluer(r, c).unwrap().genre;
        assert_eq!(genre(&partie(99, false), &libre()), "gpu");
        assert_eq!(genre(&partie(99, true), &libre()), "chaleur");
        assert_eq!(genre(&partie(60, false), &libre()), "cpu");
        let mut bloque = vec![144u16; 80];
        bloque.extend([60, 70, 90, 100, 120, 130, 143, 145, 110, 80]);
        let l = evaluer(&partie(60, false), &bloque).unwrap();
        assert_eq!((l.genre.as_str(), l.plafond, l.vram), ("plafond", Some(144), Some(56)));
        // Carte graphique à fond : elle passe avant le plafond
        assert_eq!(evaluer(&partie(99, false), &bloque).unwrap().plafond, None);
    }

    #[test]
    fn pas_assez_de_releves() {
        assert_eq!(evaluer(&partie(99, false)[..10], &libre()), None);
        assert_eq!(evaluer(&vec![Releve::default(); 50], &libre()), None);
        assert_eq!(plafond(&[]), None);
        assert_eq!(plafond(&libre()), None);
    }

    #[test]
    fn processeur_chaud_sans_compter_les_pics() {
        let l = |f: fn(i32) -> i32| (0..200).map(|i| Releve { temp_cpu: Some(f(i)), ..Default::default() }).collect::<Vec<_>>();
        assert_eq!(cpu_chaud(&l(|i| if i == 50 { 97 } else { 72 })), Some(72), "un pic isolé ne compte pas");
        assert_eq!(cpu_chaud(&l(|i| if i % 5 == 0 { 93 } else { 80 })), Some(93));
        assert_eq!(cpu_chaud(&l(|_| 80)[..10]), None, "trop court");
        assert_eq!(cpu_chaud(&vec![Releve::default(); 200]), None, "aucun capteur");
        assert_eq!(temperatures(&l(|i| 60 + i / 10), 4, |r| r.temp_cpu).len(), 4);
    }
}
