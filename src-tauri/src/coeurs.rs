// Pendant une partie, les programmes de fond n'ont droit qu'à quelques cœurs : les autres restent libres pour le jeu.

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Coeur {
    /// Numéro donné par Windows au processeur logique
    pub id: u32,
    /// Même valeur pour les deux moitiés d'un cœur
    pub coeur: u8,
    /// Plus c'est haut, plus le cœur est puissant
    pub classe: u8,
    /// Taille du cache L3, en Ko
    pub l3_ko: u32,
}

/// Processeurs laissés aux programmes de fond. Vide : trop peu de cœurs, tout reste comme avant.
pub fn pour_le_fond(l: &[Coeur]) -> Vec<u32> {
    let mut coeurs: Vec<u8> = l.iter().map(|c| c.coeur).collect();
    coeurs.sort_unstable();
    coeurs.dedup();
    if coeurs.len() < 6 {
        return vec![];
    }
    // Processeur à deux sortes de cœurs : les économes, s'il y en a assez
    let basse = l.iter().map(|c| c.classe).min().unwrap_or(0);
    let economes: Vec<u32> = l.iter().filter(|c| c.classe == basse).map(|c| c.id).collect();
    if economes.len() < l.len() && economes.len() >= 4 {
        return economes;
    }
    // Un seul des deux blocs a le grand cache (X3D) : le jeu le garde pour lui
    let petit = l.iter().map(|c| c.l3_ko).min().unwrap_or(0);
    let candidats: Vec<&Coeur> = if petit > 0 { l.iter().filter(|c| c.l3_ko == petit).collect() } else { l.iter().collect() };
    if candidats.len() < l.len() {
        return candidats.iter().map(|c| c.id).collect();
    }
    // Sinon le dernier quart des cœurs, deux au moins
    let garde = &coeurs[coeurs.len() - (coeurs.len() / 4).max(2)..];
    l.iter().filter(|c| garde.contains(&c.coeur)).map(|c| c.id).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pc(coeurs: u8, f: impl Fn(u8) -> (u8, u32)) -> Vec<Coeur> {
        (0..coeurs * 2).map(|i| { let c = i / 2; let (classe, l3_ko) = f(c); Coeur { id: 256 + u32::from(i), coeur: c * 2, classe, l3_ko } }).collect()
    }

    #[test]
    fn un_seul_bloc() {
        // 8 cœurs : les deux derniers, soit quatre processeurs logiques
        assert_eq!(pour_le_fond(&pc(8, |_| (0, 98_304))), [268, 269, 270, 271]);
        assert_eq!(pour_le_fond(&pc(6, |_| (0, 32_768))).len(), 4);
        assert_eq!(pour_le_fond(&pc(16, |_| (0, 0))).len(), 8);
    }

    #[test]
    fn grand_cache_garde_pour_le_jeu() {
        // 16 cœurs dont 8 avec le grand cache : le fond va sur les 8 autres
        assert_eq!(pour_le_fond(&pc(16, |c| if c < 8 { (0, 98_304) } else { (0, 32_768) })), (272..288).collect::<Vec<_>>());
    }

    #[test]
    fn coeurs_economes() {
        assert_eq!(pour_le_fond(&pc(10, |c| (u8::from(c < 6), 24_576))), (268..276).collect::<Vec<_>>());
    }

    #[test]
    fn petit_processeur_laisse_tranquille() {
        assert!(pour_le_fond(&pc(4, |_| (0, 8_192))).is_empty());
        assert!(pour_le_fond(&[]).is_empty());
    }
}
