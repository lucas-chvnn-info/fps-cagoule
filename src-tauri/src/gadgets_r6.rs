//! Gadgets de Rainbow Six Siege dans les replays : chaque objet créé porte le numéro de son modèle, propre à un
//! gadget ET à un opérateur (la C4 de Bandit n'a pas le numéro de celle de Mute). Table établie sur 226 manches
//! (novembre et décembre 2026), recoupée avec les icônes de l'écran dans 36 clips.

pub const BARBELES: &str = "Barbelés";
pub const CAMERA: &str = "Caméra pare-balles";
pub const ALARME: &str = "Alarme de proximité";
pub const OCCULTEUR: &str = "Bloqueur d'observation";
pub const BOUCLIER: &str = "Bouclier déployable";
pub const C4: &str = "C4";
pub const IMPACT: &str = "Grenade à impact";
pub const CLAYMORE: &str = "Claymore";
pub const LOURDE: &str = "Charge de brèche lourde";
pub const BRECHE: &str = "Charge de brèche";
pub const FRAG: &str = "Grenade à fragmentation";
pub const FUMIGENE: &str = "Grenade fumigène";
pub const FLASH: &str = "Grenade incapacitante";
pub const EMP: &str = "Grenade IEM";
/// Grenade dont le type exact n'est pas sûr
pub const GRENADE: &str = "Grenade";
/// Drone de reconnaissance : chaque attaquant a son propre modèle, il sert à reconnaître l'opérateur. Jamais affiché
pub const DRONE: &str = "Drone";

/// Opérateur → (numéro du modèle, gadget)
pub const MODELES: &[(&str, &[(u64, &str)])] = &[
    ("Ace", &[(0x3d4220a13a, "S.E.L.M.A."), (0x5efc174dc1, DRONE), (0x663de4cfc9, FLASH), (0x53b221cdbc, CLAYMORE)]),
    ("Alibi", &[(0x512b6f1306, "Prisma"), (0x5bc519d219, ALARME), (0x5bc519d199, OCCULTEUR)]),
    ("Amaru", &[(0x5efc174db2, DRONE), (0x37802d1766, FLASH)]),
    ("Aruni", &[(0x41bdce5f3c, "Porte Surya"), (0x41bdce53d1, BARBELES), (0x41bdce53cc, CAMERA)]),
    ("Ash", &[(0x5b38c8bcaf, "Charge de brèche M120"), (0x5efc174da3, DRONE), (0x47971042a2, CLAYMORE), (0x37802d177b, BRECHE)]),
    ("Azami", &[(0x56ec57fca8, "Barrière Kiba"), (0x5845d29481, IMPACT), (0x57e038e571, BARBELES)]),
    ("Bandit", &[(0x5917d2f8f3, "Batterie"), (0x37802d17ce, C4), (0x37802d17cd, BARBELES)]),
    ("Blackbeard", &[(0x5efc174d94, DRONE), (0x645b092b1d, FRAG)]),
    ("Blitz", &[(0x5efc174d85, DRONE), (0x37802d1849, FUMIGENE), (0x37802d184a, BRECHE)]),
    ("Brava", &[(0x5b52efcb10, "Drone Kludge"), (0x5efc174d76, DRONE), (0x5b52efc5f2, CLAYMORE), (0x5b52efc5ed, FUMIGENE)]),
    ("Buck", &[(0x5efc174d67, DRONE), (0x37802d1884, FLASH)]),
    ("Capitão", &[(0x5b38c91a9f, "Carreau asphyxiant"), (0x5b38c9219e, "Carreau fumigène"), (0x5efc174d58, DRONE), (0x5d5496207b, EMP), (0x37802d18c7, CLAYMORE), (0x42f50fe787, LOURDE)]),
    ("Castle", &[(0x54206c5fe2, "Panneau blindé"), (0x54206c5fdf, "Panneau blindé"), (0x54206c5fdc, "Panneau blindé"), (0x54206c5fe5, "Panneau blindé"), (0x406ab189d0, ALARME)]),
    ("Caveira", &[(0x37802d1939, IMPACT)]),
    ("Clash", &[(0x37802d197a, IMPACT), (0x37802d1979, BARBELES)]),
    ("Deimos", &[(0x5efc174d4d, DRONE), (0x5dca74f230, FRAG), (0x5dca74f235, LOURDE)]),
    ("Denari", &[(0x62bfaa483f, "T.R.I.P."), (0x62bfaa47fd, BOUCLIER)]),
    ("Doc", &[(0x37802d199b, BARBELES), (0x5b0c40bb20, CAMERA), (0x6a7e85f063, BOUCLIER)]),
    ("Dokkaebi", &[(0x5efc174d3e, DRONE), (0x37802d19e2, FUMIGENE), (0x6a3f1bc227, BRECHE)]),
    ("Echo", &[(0x37802d1a12, "Yokai"), (0x479711cdd6, BOUCLIER), (0x42394fea0e, IMPACT)]),
    ("Ela", &[(0x37802d1a46, "Mine Grzmot"), (0x5fa0d3bc7d, IMPACT), (0x37802d1a48, BOUCLIER), (0x37802d1a47, BARBELES)]),
    ("Fenrir", &[(0x5ba42ddf84, "Mine F-NATT"), (0x5ba42ddd5c, CAMERA), (0x5eb564c8fa, OCCULTEUR)]),
    ("Finka", &[(0x5efc174d2f, DRONE), (0x5d29638fbf, FRAG), (0x59c824c4cb, GRENADE)]),
    ("Flores", &[(0x4a684b14e2, "Drone RCE-Ratero"), (0x5efc174d24, DRONE), (0x4a684b1350, CLAYMORE), (0x4a684b134b, FLASH)]),
    ("Frost", &[(0x37802d1aab, "Tapis de bienvenue"), (0x37802d1aad, BOUCLIER), (0x37802d1aac, CAMERA)]),
    ("Fuze", &[(0x37802d1ae8, "Charge à fragmentation"), (0x5efc174d15, DRONE), (0x42f50fe789, LOURDE), (0x37802d1aea, BRECHE), (0x37802d1aeb, FUMIGENE)]),
    ("Glaz", &[(0x5efc174d06, DRONE), (0x37802d1b2c, FUMIGENE), (0x37802d1b2d, FRAG)]),
    ("Goyo", &[(0x5774fc72b3, "Volcán"), (0x5bc519d27c, IMPACT), (0x5bc519d1f6, CAMERA)]),
    ("Gridlock", &[(0x5efc174cf7, DRONE), (0x37802d1b7c, "Trax"), (0x5d29638fca, FRAG), (0x59ef4b63c9, EMP)]),
    ("Grim", &[(0x59a6bd7fc1, "Ruche Kawan"), (0x5efc174ce8, DRONE), (0x5c31b47900, LOURDE), (0x5d54962076, EMP), (0x59a6bd6ebc, CLAYMORE)]),
    ("Hibana", &[(0x5b38c96bb1, "X-KAIROS"), (0x5efc174cd9, DRONE), (0x37802d1b9a, FLASH), (0x663de4d0ac, CLAYMORE)]),
    ("IQ", &[(0x5efc174cbf, DRONE), (0x5cc972ed77, FRAG), (0x37802d1bde, CLAYMORE), (0x37802d1bdd, BRECHE)]),
    ("Iana", &[(0x5efc174cce, DRONE), (0x3b075fda0f, GRENADE), (0x5eb564edb1, GRENADE)]),
    ("Jackal", &[(0x5efc174cb0, DRONE), (0x67285aff82, GRENADE), (0x3db37b345d, CLAYMORE), (0x37802d1c20, GRENADE)]),
    ("Jäger", &[(0x37802d1c4f, "ADS"), (0x37802d1c50, CAMERA), (0x5bc519d19e, OCCULTEUR)]),
    ("Kaid", &[(0x37802d1c97, "Electroclaw"), (0x5b0c40ba39, C4)]),
    ("Kali", &[(0x5b52edc335, "Lance explosive LV"), (0x5efc174ca1, DRONE), (0x37802d170c, CLAYMORE), (0x60c42a3007, GRENADE)]),
    ("Kapkan", &[(0x5580bc9622, "Piège EDD"), (0x61d06c8df6, BARBELES), (0x5de87d47a5, CAMERA)]),
    ("Lesion", &[(0x512b6efe33, "Mine Gu"), (0x37802d1cfa, CAMERA), (0x5eb564eda8, OCCULTEUR)]),
    ("Lion", &[(0x5efc174c92, DRONE), (0x5d54962046, FRAG)]),
    ("Maestro", &[(0x37802d1d5c, "Evil Eye"), (0x37802d1d5e, IMPACT), (0x5ab60dffd0, BARBELES)]),
    ("Maverick", &[(0x5efc174c83, DRONE), (0x663de4d05b, FRAG), (0x37802d1d8a, CLAYMORE), (0x37802d1d89, GRENADE)]),
    ("Melusi", &[(0x533c4f01b6, "Banshee"), (0x3d4220a116, IMPACT), (0x5b0c40bbb6, CAMERA)]),
    ("Mira", &[(0x37802d1dae, "Miroir noir"), (0x37802d1db0, C4)]),
    ("Montagne", &[(0x5efc174c74, DRONE), (0x37802d1de8, FUMIGENE), (0x59ef4b63b5, EMP), (0x42f50fe785, LOURDE)]),
    ("Mozzie", &[(0x5b38c98220, "Pest"), (0x37802d1e1f, C4)]),
    ("Mute", &[(0x37802d1e3a, "Brouilleur"), (0x37802d1e3b, C4)]),
    ("Nomad", &[(0x593fd30bbc, "Airjab"), (0x5efc174c56, DRONE), (0x37802d1e74, FLASH), (0x37802d1e75, BRECHE)]),
    ("Noor", &[(0x67fe25eb64, "Lance Horus"), (0x679c49ba77, BOUCLIER), (0x679c49ba7c, BARBELES)]),
    ("Nøkk", &[(0x5efc174c65, DRONE), (0x3f547c44f9, GRENADE)]),
    ("Oryx", &[(0x42394f2609, ALARME), (0x42394fd305, BARBELES)]),
    ("Osa", &[(0x55192d8838, "Bouclier Talon-8"), (0x5efc174c47, DRONE), (0x55192d8717, CLAYMORE), (0x5cda06af78, FRAG), (0x59ef4b63ce, EMP)]),
    ("Pulse", &[(0x37802d1eb2, C4)]),
    ("Ram", &[(0x5c9f2f26f0, "BU-GI"), (0x5efc174c38, DRONE), (0x5c9f2d3277, FLASH)]),
    ("Rauora", &[(0x6175f5ef33, "Panneau D.O.M."), (0x6175f5ef2e, "Panneau D.O.M."), (0x6047cff0d7, DRONE), (0x6047cfceb8, FUMIGENE)]),
    ("Rook", &[(0x37802d1f7a, "Plaques de blindage"), (0x6509c61115, C4)]),
    ("Sens", &[(0x57a0adff93, "Projecteur R.O.U."), (0x5efc174c29, DRONE), (0x5cda06af6f, FRAG), (0x5913789703, LOURDE)]),
    ("Sentry", &[(0x5db5bd1e6f, C4), (0x37802d1f00, C4), (0x5db5bd1e6a, IMPACT), (0x3df1a8b9ba, GRENADE), (0x5db5bf231c, CAMERA), (0x3df1a8b9bf, CAMERA), (0x5db5bf231b, BARBELES), (0x37802d1f01, BOUCLIER), (0x5db5bf231d, BOUCLIER)]),
    ("Skopos", &[(0x5f2472d7e2, IMPACT)]),
    ("Sledge", &[(0x5efc174c1a, DRONE), (0x37802d1fb9, FRAG), (0x59ef4b63ab, EMP), (0x37802d1fba, GRENADE)]),
    ("Smoke", &[(0x4f0ff31179, "Grenade à gaz"), (0x67285afa98, BOUCLIER), (0x37802d1ffa, BARBELES), (0x5bc519d214, ALARME)]),
    ("Solid Snake", &[(0x64d62db9ac, DRONE), (0x66f98524bf, BRECHE), (0x66f98524ce, FRAG), (0x66f98524d8, FLASH), (0x66f98524c9, GRENADE), (0x66f98524d3, GRENADE)]),
    ("Solis", &[(0x6588e3e4b7, IMPACT)]),
    ("Striker", &[(0x5efc174c0f, DRONE), (0x44471bba9f, LOURDE), (0x5db5bf22f7, LOURDE), (0x5db5bf22f5, EMP), (0x5a7c623c7a, EMP), (0x5db5bf22f6, FUMIGENE), (0x37802d1ef1, GRENADE), (0x37802d1ef2, GRENADE), (0x5caa878202, FLASH), (0x3df1a8b99d, CLAYMORE)]),
    ("Tachanka", &[(0x5b38c98a53, "Shumikha"), (0x55bdaaab6f, BOUCLIER), (0x37802d203f, BARBELES)]),
    ("Thatcher", &[(0x5efc174c00, DRONE), (0x37802d2080, CLAYMORE), (0x37802d207f, BRECHE)]),
    ("Thermite", &[(0x37802d20b9, "Charge exothermique"), (0x5efc174bf1, DRONE), (0x53b221cdc3, FUMIGENE), (0x37802d20bc, FLASH)]),
    ("Thorn", &[(0x55192e34c1, "Razorbloom"), (0x53d5d2bef5, BOUCLIER), (0x55a4f06df2, BARBELES), (0x6ca3cd8b03, OCCULTEUR)]),
    ("Thunderbird", &[(0x532a0cc9b9, "Station Kóna"), (0x5de87d483b, BOUCLIER), (0x5bc519d25b, BARBELES), (0x5bc519d1f1, CAMERA)]),
    ("Tubarão", &[(0x5d048d31c6, "Zoto"), (0x5d048cf3e5, C4)]),
    ("Twitch", &[(0x5efc174be2, DRONE), (0x37802d20f9, "Drone électrique"), (0x4e1c8846f0, CLAYMORE), (0x533b2f8aba, FUMIGENE)]),
    ("Valkyrie", &[(0x37802d213d, "Black Eye"), (0x37802d213f, C4)]),
    ("Vigil", &[(0x37802d217e, IMPACT)]),
    ("Wamai", &[(0x37802d1719, "Mag-NET"), (0x69baee9bbc, C4), (0x69baee9bc1, BOUCLIER), (0x406ab189d8, ALARME)]),
    ("Warden", &[(0x3db37b333e, C4), (0x37802d21b5, BOUCLIER)]),
    ("Ying", &[(0x5efc174bd3, DRONE), (0x562b390a2e, "Candela"), (0x40fa9418a5, FUMIGENE), (0x469c05f199, LOURDE)]),
    ("Zero", &[(0x5b38c9928c, "Argus"), (0x5efc174bc4, DRONE), (0x491d5b8c10, LOURDE), (0x40705ea90a, CLAYMORE)]),
    ("Zofia", &[(0x5efc174bb5, DRONE), (0x4897532d75, "Grenade KS79 Lifeline"), (0x5b52edb0e3, "Grenade KS79 Lifeline"), (0x60c42a301d, LOURDE), (0x37802d2201, CLAYMORE)]),
];

/// Opérateur et gadget d'un numéro de modèle
pub fn modele(uid: u64) -> Option<(&'static str, &'static str)> {
    MODELES.iter().find_map(|(op, l)| l.iter().find(|(u, _)| *u == uid).map(|(_, n)| (*op, *n)))
}

/// Composants d'un objet, écrits à sa création
pub mod composant {
    /// Se pose
    pub const POSE: u32 = 0x9a86604c;
    /// Se lance
    pub const LANCE: u32 = 0x16f69084;
    pub const CAMERA: u32 = 0x725a7f58;
    pub const PARE_BALLES: u32 = 0xf8017953;
    pub const BLINDAGE: u32 = 0x351ca56e;
    pub const PLIABLE: u32 = 0x23a2c6c1;
}

/// Gadget d'un modèle absent de la table (nouvelle saison) : d'après ses composants, puis les codes du journal
pub fn deviner(composants: &[u32], molle: bool, codes: &[u32]) -> Option<&'static str> {
    use composant::*;
    let a = |c: u32| composants.contains(&c);
    match composants.len() {
        3 if a(CAMERA) && a(POSE) && a(PARE_BALLES) => Some(self::CAMERA),
        3 if a(POSE) && a(BLINDAGE) && a(PLIABLE) => Some(BOUCLIER),
        1 if a(POSE) && molle => Some(BRECHE),
        1 if a(POSE) => codes.iter().find_map(|c| match c {
            0x403858ed => Some(BARBELES),
            0xb468b55c => Some(CLAYMORE),
            0x751f0339 | 0x751f45af | 0x751f4a01 => Some(LOURDE),
            _ => None,
        }),
        1 if a(LANCE) => codes.iter().find_map(|c| match c {
            0x79da596c | 0x45c90dd9 => Some(ALARME),
            0x341b2a48 => Some(EMP),
            _ => None,
        }).or(Some(GRENADE)),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn modeles_uniques_et_operateurs_connus() {
        let mut vus = std::collections::HashSet::new();
        for (op, l) in MODELES {
            assert!(crate::replays_r6::OPERATEURS.iter().any(|(_, n, _)| n == op), "{op} absent de la liste des opérateurs");
            for (u, _) in *l {
                assert!(vus.insert(*u), "{u:x} en double");
            }
        }
        assert_eq!(modele(0x37802d17ce), Some(("Bandit", C4)));
        assert_eq!(modele(0x5917d2f8f3), Some(("Bandit", "Batterie")));
        assert_eq!(modele(1), None);
    }

    #[test]
    fn modele_inconnu_devine() {
        use composant::*;
        assert_eq!(deviner(&[composant::CAMERA, POSE, PARE_BALLES], false, &[]), Some(super::CAMERA));
        assert_eq!(deviner(&[POSE, BLINDAGE, PLIABLE], false, &[]), Some(BOUCLIER));
        assert_eq!(deviner(&[POSE], true, &[]), Some(BRECHE));
        assert_eq!(deviner(&[POSE], false, &[1, 0xb468b55c]), Some(CLAYMORE));
        assert_eq!(deviner(&[LANCE], false, &[0x341b2a48]), Some(EMP));
        assert_eq!(deviner(&[LANCE], false, &[]), Some(GRENADE));
        assert_eq!(deviner(&[POSE], false, &[]), None);
    }
}
