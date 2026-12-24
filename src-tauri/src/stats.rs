// Calcul des FPS à partir des temps d'image de PresentMon.
// Module sans dépendance : testé avec `rustc --test src/stats.rs`.

use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq)]
pub struct Stats {
    pub images: u64,
    pub moyenne: f64,
    pub low1: f64,
    pub low01: f64,
}

/// FPS moyen, 1 % low et 0,1 % low (moyenne des pires images, convertie en FPS).
pub fn calculer(temps: &[f32]) -> Option<Stats> {
    let temps: Vec<f64> = temps.iter().map(|&t| t as f64).filter(|t| *t > 0.0 && t.is_finite()).collect();
    if temps.len() < 10 {
        return None;
    }
    let total: f64 = temps.iter().sum();
    let mut tries = temps.clone();
    tries.sort_by(|a, b| b.partial_cmp(a).unwrap());
    let pire = |part: usize| {
        let n = (tries.len() / part).max(1);
        1000.0 / (tries[..n].iter().sum::<f64>() / n as f64)
    };
    Some(Stats {
        images: temps.len() as u64,
        moyenne: temps.len() as f64 * 1000.0 / total,
        low1: pire(100),
        low01: pire(1000),
    })
}

/// FPS moyen par tranche de temps (une seconde au moins), au plus `points` valeurs : la courbe d'une partie.
/// Renvoie aussi la durée d'une tranche en secondes.
pub fn courbe(temps: &[f32], points: usize) -> (Vec<u16>, f32) {
    let temps: Vec<f64> = temps.iter().map(|&t| t as f64).filter(|t| *t > 0.0 && t.is_finite()).collect();
    let total: f64 = temps.iter().sum();
    if temps.len() < 10 || points == 0 {
        return (vec![], 0.0);
    }
    let pas = (total / points as f64).max(1000.0);
    let mut sortie = Vec::new();
    let (mut ms, mut n) = (0.0, 0u32);
    for t in temps {
        ms += t;
        n += 1;
        if ms >= pas {
            sortie.push((n as f64 * 1000.0 / ms).round().min(u16::MAX as f64) as u16);
            (ms, n) = (0.0, 0);
        }
    }
    // Dernière tranche gardée si elle couvre au moins la moitié d'une tranche
    if ms >= pas / 2.0 {
        sortie.push((n as f64 * 1000.0 / ms).round().min(u16::MAX as f64) as u16);
    }
    (sortie, (pas / 1000.0) as f32)
}

/// Saccades d'une partie : images bien plus longues que leurs voisines
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Saccades {
    pub nombre: u32,
    /// Les plus longues, dans l'ordre de la partie : (seconde, durée en ms)
    pub pires: Vec<(u32, u16)>,
    /// Elles reviennent à intervalle régulier (secondes) : signe d'un programme de fond
    pub rythme: Option<f32>,
}

const MAX_PIRES: usize = 60;

/// Une saccade : au moins 2,5 fois le temps d'une image normale et 12 ms de plus. Au-delà d'une seconde, c'est un
/// chargement ou un retour au bureau. Celles qui se suivent à moins d'une demi-seconde n'en font qu'une.
pub fn saccades(temps: &[f32]) -> Saccades {
    let (mut normal, mut vues, mut ms) = (0.0f64, 0u32, 0.0f64);
    let mut l: Vec<(f64, f64)> = vec![];
    for t in temps.iter().map(|&t| t as f64).filter(|t| *t > 0.0 && t.is_finite()) {
        ms += t;
        if t > 1000.0 {
            // On réapprend le rythme normal après la coupure
            vues = 0;
            continue;
        }
        if vues >= 60 && t >= normal * 2.5 && t >= normal + 12.0 {
            match l.last_mut().filter(|(quand, _)| ms - *quand < 500.0) {
                Some(s) => *s = (ms, s.1.max(t)),
                None => l.push((ms, t)),
            }
            // Une vraie baisse de FPS finit par devenir la nouvelle normale
            normal += (t - normal) * 0.02;
        } else {
            vues += 1;
            normal += (t - normal) / vues.min(60) as f64;
        }
    }
    let mut ecarts: Vec<f64> = l.windows(2).map(|w| w[1].0 - w[0].0).collect();
    ecarts.sort_by(f64::total_cmp);
    let rythme = (ecarts.len() >= 8).then(|| ecarts[ecarts.len() / 2]).filter(|m| {
        *m >= 2000.0 && ecarts.iter().filter(|e| (**e - m).abs() <= m * 0.15).count() * 5 >= ecarts.len() * 3
    });
    let nombre = l.len() as u32;
    l.sort_by(|a, b| b.1.total_cmp(&a.1));
    l.truncate(MAX_PIRES);
    l.sort_by(|a, b| a.0.total_cmp(&b.0));
    Saccades { nombre, pires: l.into_iter().map(|(q, d)| ((q / 1000.0) as u32, d.round() as u16)).collect(), rythme: rythme.map(|m| (m / 100.0).round() as f32 / 10.0) }
}

/// Lecture du CSV de PresentMon, ligne par ligne.
pub struct LecteurCsv {
    col_app: usize,
    col_swap: Option<usize>,
    col_temps: usize,
}

impl LecteurCsv {
    pub fn depuis_entete(ligne: &str) -> Option<Self> {
        let cols: Vec<&str> = ligne.trim().split(',').map(str::trim).collect();
        let pos = |nom: &str| cols.iter().position(|c| c.eq_ignore_ascii_case(nom));
        let col_temps = ["MsBetweenPresents", "FrameTime", "MsBetweenAppStart"].iter().find_map(|n| pos(n))?;
        Some(Self { col_app: pos("Application")?, col_swap: pos("SwapChainAddress"), col_temps })
    }

    /// (application, swapchain, temps de l'image en ms)
    pub fn lire<'a>(&self, ligne: &'a str) -> Option<(&'a str, &'a str, f32)> {
        let cols: Vec<&str> = ligne.trim().split(',').collect();
        let temps: f32 = cols.get(self.col_temps)?.trim().parse().ok()?;
        let swap = self.col_swap.and_then(|i| cols.get(i).copied()).unwrap_or("");
        Some((cols.get(self.col_app)?.trim(), swap.trim(), temps))
    }
}

/// Images regroupées par swapchain : un jeu peut en avoir plusieurs (menu, overlay Discord…),
/// on garde celle qui affiche le plus d'images.
#[derive(Default)]
pub struct Accumulateur {
    pub par_swap: HashMap<String, Vec<f32>>,
    fenetre: HashMap<String, (u32, f64)>,
}

/// Sans image pendant si longtemps, le jeu est réduit ou le PC en veille : ce n'est pas une image lente (en ms)
const PAUSE: f32 = 10_000.0;

impl Accumulateur {
    pub fn ajouter(&mut self, swap: &str, temps: f32) {
        if temps > PAUSE {
            return;
        }
        self.par_swap.entry(swap.to_string()).or_default().push(temps);
        let f = self.fenetre.entry(swap.to_string()).or_insert((0, 0.0));
        f.0 += 1;
        f.1 += temps as f64;
    }

    /// FPS depuis le dernier appel, pour la swapchain la plus active.
    pub fn fps_instantane(&mut self) -> Option<f64> {
        let fps = self
            .fenetre
            .values()
            .filter(|(n, total)| *n > 0 && *total > 0.0)
            .max_by_key(|(n, _)| *n)
            .map(|(n, total)| *n as f64 * 1000.0 / total);
        self.fenetre.clear();
        fps
    }

    pub fn principale(&self) -> &[f32] {
        self.par_swap.values().max_by_key(|v| v.len()).map(|v| v.as_slice()).unwrap_or(&[])
    }
}

/// Résumé d'une série de pings (None = paquet perdu).
#[derive(Debug, Clone, PartialEq)]
pub struct ResumePing {
    pub moyenne: f64,
    pub min: u32,
    pub max: u32,
    /// Variation moyenne entre deux pings successifs : c'est elle qui rend le jeu saccadé
    pub gigue: f64,
    pub pertes: f64,
}

pub fn resumer_ping(mesures: &[Option<u32>]) -> Option<ResumePing> {
    let recus: Vec<u32> = mesures.iter().flatten().copied().collect();
    if recus.is_empty() {
        return None;
    }
    let ecarts: Vec<f64> = recus.windows(2).map(|w| (w[1] as f64 - w[0] as f64).abs()).collect();
    Some(ResumePing {
        moyenne: recus.iter().sum::<u32>() as f64 / recus.len() as f64,
        min: *recus.iter().min().unwrap(),
        max: *recus.iter().max().unwrap(),
        gigue: if ecarts.is_empty() { 0.0 } else { ecarts.iter().sum::<f64>() / ecarts.len() as f64 },
        pertes: (mesures.len() - recus.len()) as f64 / mesures.len() as f64 * 100.0,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn courbe_par_seconde_et_par_tranche() {
        // 10 s à 100 FPS puis 10 s à 50 FPS
        let mut t = vec![10.0f32; 1000];
        t.extend(vec![20.0f32; 500]);
        let (c, pas) = courbe(&t, 300);
        assert_eq!(pas, 1.0);
        assert_eq!(c.len(), 20);
        assert_eq!((c[0], c[19]), (100, 50));
        // Partie longue : 300 points au plus
        let (c, pas) = courbe(&vec![10.0f32; 360_000], 300);
        assert!(c.len() <= 300 && pas == 12.0, "{} points, pas {pas}", c.len());
        assert!(courbe(&[16.0; 5], 300).0.is_empty());
    }

    #[test]
    fn veille_en_pleine_partie() {
        let mut a = Accumulateur::default();
        (0..3000).for_each(|_| a.ajouter("jeu", 10.0));
        // Huit heures de veille, puis le jeu reprend
        a.ajouter("jeu", 8.0 * 3_600_000.0);
        a.fps_instantane();
        (0..3000).for_each(|_| a.ajouter("jeu", 10.0));
        assert_eq!(a.fps_instantane(), Some(100.0));
        let s = calculer(a.principale()).unwrap();
        assert!((s.moyenne - 100.0).abs() < 0.01 && s.low01 > 99.0, "{s:?}");
        assert_eq!(courbe(a.principale(), 300).0.len(), 60);
        // Un chargement de 4 s compte toujours
        a.ajouter("jeu", 4000.0);
        assert_eq!(a.principale().len(), 6001);
    }

    #[test]
    fn saccades_comptees_et_rythme() {
        // 200 FPS avec un à-coup de 40 ms toutes les 10 s, dont un double, puis un chargement
        let mut t = vec![];
        for i in 0..12 {
            t.extend(vec![5.0f32; 1992]);
            t.push(40.0);
            if i == 3 {
                t.extend([5.0, 60.0]);
            }
        }
        t.push(4000.0);
        t.extend(vec![6.0f32; 500]);
        let s = saccades(&t);
        assert_eq!((s.nombre, s.pires.len()), (12, 12));
        assert_eq!(s.pires[3], (40, 60));
        assert!((s.rythme.unwrap() - 10.0).abs() < 0.2);
    }

    #[test]
    fn pas_de_fausse_saccade() {
        // Variations normales, puis passage durable de 200 à 60 FPS : au plus une au moment du changement
        let mut t: Vec<f32> = (0..5000).map(|i| 5.0 + (i % 7) as f32 * 0.5).collect();
        assert_eq!(saccades(&t).nombre, 0);
        t.extend(vec![16.6f32; 3000]);
        assert!(saccades(&t).nombre <= 1, "{:?}", saccades(&t));
        // Irrégulières : pas de rythme annoncé
        let mut t = vec![];
        for n in [400, 2600, 900, 3000, 700, 1500, 2200, 500, 1800, 1100, 3500] {
            t.extend(vec![5.0f32; n]);
            t.push(50.0);
        }
        assert_eq!((saccades(&t).nombre, saccades(&t).rythme), (11, None));
    }

    #[test]
    fn fps_constant() {
        let s = calculer(&vec![10.0; 1000]).unwrap();
        assert!((s.moyenne - 100.0).abs() < 1e-9);
        assert!((s.low1 - 100.0).abs() < 1e-9);
    }

    #[test]
    fn low_sur_les_pires_images() {
        // 990 images à 5 ms (200 FPS) et 10 saccades à 50 ms (20 FPS)
        let mut t = vec![5.0; 990];
        t.extend(vec![50.0; 10]);
        let s = calculer(&t).unwrap();
        assert!((s.low1 - 20.0).abs() < 1e-9);
        assert!((s.low01 - 20.0).abs() < 1e-9);
        assert!((s.moyenne - 1000.0 * 1000.0 / (990.0 * 5.0 + 500.0)).abs() < 1e-9);
    }

    #[test]
    fn trop_peu_d_images() {
        assert_eq!(calculer(&[16.6; 5]), None);
    }

    #[test]
    fn csv_presentmon() {
        let l = LecteurCsv::depuis_entete(
            "Application,ProcessID,SwapChainAddress,Runtime,SyncInterval,PresentFlags,Dropped,TimeInSeconds,MsInPresentAPI,MsBetweenPresents\r",
        )
        .unwrap();
        assert_eq!(
            l.lire("RainbowSix.exe,1234,0x000001F2A,DXGI,0,0,0,1.25,0.10,6.94\r"),
            Some(("RainbowSix.exe", "0x000001F2A", 6.94))
        );
        assert_eq!(l.lire("ligne,incomplete"), None);
        assert!(LecteurCsv::depuis_entete("rien,du,tout").is_none());
    }

    #[test]
    fn swapchain_la_plus_active() {
        let mut a = Accumulateur::default();
        for _ in 0..100 {
            a.ajouter("jeu", 10.0);
        }
        for _ in 0..5 {
            a.ajouter("overlay", 100.0);
        }
        assert!((a.fps_instantane().unwrap() - 100.0).abs() < 1e-9);
        assert_eq!(a.fps_instantane(), None);
        assert_eq!(a.principale().len(), 100);
    }

    #[test]
    fn ping_gigue_et_pertes() {
        let r = resumer_ping(&[Some(10), Some(20), None, Some(10), Some(10)]).unwrap();
        assert_eq!((r.min, r.max), (10, 20));
        assert!((r.moyenne - 12.5).abs() < 1e-9);
        assert!((r.gigue - 20.0 / 3.0).abs() < 1e-9);
        assert!((r.pertes - 20.0).abs() < 1e-9);
        assert_eq!(resumer_ping(&[None, None]), None);
    }
}
