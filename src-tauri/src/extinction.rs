// Éteindre le PC tout seul : quand les téléchargements sont finis, quand la partie est finie, ou dans un moment.
// Rien n'est gardé sur le disque : fermer l'app annule tout. Module sans Windows, le reste est dans veilleur.rs.

/// Reçu par seconde en dessous duquel rien ne se télécharge vraiment
const DEBIT_MIN: f64 = 500_000.0;
/// Écrit par seconde par les boutiques : Steam décompresse encore après la fin du téléchargement
const ECRITURE_MIN: f64 = 2_000_000.0;
/// Il faut avoir vraiment téléchargé avant de parler de fin
const DEPART_S: f64 = 20.0;
/// Durée de calme avant de conclure. Une coupure ou un changement de serveur dure moins
pub const CALME_S: f64 = 180.0;

#[derive(Default)]
pub struct Telechargement {
    actif_s: f64,
    calme_s: f64,
    /// Meilleur débit, lissé : une vidéo regardée à côté ne doit pas passer pour la suite du téléchargement
    pointe: f64,
    lisse: f64,
    pub recu: u64,
}

impl Telechargement {
    /// Ajoute une mesure. Vrai quand tout est fini depuis `CALME_S`. `occupe` : une partie est en cours, on ne conclut pas
    pub fn ajouter(&mut self, recus: u64, ecrits: u64, secondes: f64, occupe: bool) -> bool {
        if secondes <= 0.0 {
            return false;
        }
        let debit = recus as f64 / secondes;
        self.lisse += (debit - self.lisse) * 0.3;
        self.pointe = self.pointe.max(self.lisse);
        let telecharge = debit >= DEBIT_MIN.max(self.pointe * 0.05);
        if telecharge {
            self.actif_s += secondes;
        }
        if telecharge || self.actif_s > 0.0 && self.calme_s == 0.0 {
            self.recu += recus;
        }
        // Ordinateur sorti de veille : cette longue mesure ne dit rien
        if telecharge || occupe || secondes > 60.0 || ecrits as f64 / secondes >= ECRITURE_MIN {
            self.calme_s = 0.0;
        } else if self.commence() {
            self.calme_s += secondes;
        }
        self.calme_s >= CALME_S
    }
    pub fn commence(&self) -> bool {
        self.actif_s >= DEPART_S
    }
    pub fn calme(&self) -> bool {
        self.calme_s > 0.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const MO: u64 = 1_000_000;

    /// Nombre de mesures de 5 s avant la fin, ou None après `max`
    fn fin(t: &mut Telechargement, max: usize, mesure: impl Fn(usize) -> (u64, u64)) -> Option<usize> {
        (0..max).find(|i| {
            let (r, e) = mesure(*i);
            t.ajouter(r * 5, e * 5, 5.0, false)
        })
    }

    #[test]
    fn eteint_trois_minutes_apres_la_fin() {
        let mut t = Telechargement::default();
        // 10 min à 40 Mo/s, puis plus rien
        assert_eq!(fin(&mut t, 1000, |i| if i < 120 { (40 * MO, 0) } else { (20_000, 0) }), Some(155));
        assert!(t.recu > 23_900 * MO && t.recu < 24_100 * MO);
    }
    #[test]
    fn rien_ne_telecharge_rien_ne_s_eteint() {
        assert_eq!(fin(&mut Telechargement::default(), 5000, |_| (30_000, 0)), None);
        // Une page web de 5 s n'est pas un téléchargement
        assert_eq!(fin(&mut Telechargement::default(), 5000, |i| if i == 3 { (3 * MO, 0) } else { (0, 0) }), None);
    }
    #[test]
    fn coupure_puis_decompression() {
        let mut t = Telechargement::default();
        // Coupure de 2 min au milieu, puis Steam écrit encore 10 min sans rien recevoir
        let n = fin(&mut t, 1000, |i| match i {
            0..=59 => (30 * MO, 30 * MO),
            60..=83 => (0, 0),
            84..=119 => (30 * MO, 30 * MO),
            120..=239 => (0, 80 * MO),
            _ => (0, 0),
        });
        assert_eq!(n, Some(275));
    }
    #[test]
    fn video_a_cote_et_partie_en_cours() {
        let mut t = Telechargement::default();
        // Une vidéo à 1 Mo/s après un téléchargement à 50 Mo/s ne retient pas l'extinction
        assert_eq!(fin(&mut t, 1000, |i| if i < 60 { (50 * MO, 0) } else { (MO, 0) }), Some(95));
        // Mais une partie, oui
        let mut t = Telechargement::default();
        for _ in 0..60 {
            t.ajouter(200 * MO, 0, 5.0, true);
        }
        assert!(!(0..500).any(|_| t.ajouter(0, 0, 5.0, true)));
        // Sortie de veille : la longue mesure ne compte pas
        assert!(!t.ajouter(0, 0, 30_000.0, false));
    }
}
