// Table SMBIOS du BIOS : carte mère, version du BIOS, barrettes de mémoire, processeur. Décodage seul (DSP0134).

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Barrette {
    pub octets: u64,
    /// Vitesse annoncée et vitesse réglée, en MT/s
    pub vitesse: Option<u32>,
    pub reglee: Option<u32>,
    /// 26 : DDR4, 34 : DDR5
    pub type_: u8,
    /// Millivolts
    pub tension: Option<u32>,
    pub emplacement: String,
    pub fabricant: String,
    pub reference: String,
}

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Infos {
    pub bios: String,
    /// AAAA-MM-JJ
    pub date_bios: Option<String>,
    pub carte_fabricant: String,
    pub carte_modele: String,
    pub socket: String,
    pub l2_ko: Option<u64>,
    pub l3_ko: Option<u64>,
    pub emplacements: u32,
    pub barrettes: Vec<Barrette>,
}

struct Structure<'a> {
    genre: u8,
    poignee: u16,
    /// Partie fixe, en-tête compris
    corps: &'a [u8],
    textes: Vec<&'a [u8]>,
}

impl Structure<'_> {
    fn u8(&self, i: usize) -> Option<u8> {
        self.corps.get(i).copied()
    }
    fn u16(&self, i: usize) -> Option<u16> {
        Some(u16::from_le_bytes(self.corps.get(i..i + 2)?.try_into().ok()?))
    }
    fn u32(&self, i: usize) -> Option<u32> {
        Some(u32::from_le_bytes(self.corps.get(i..i + 4)?.try_into().ok()?))
    }
    /// Le texte dont le numéro (à partir de 1) est à cette place
    fn texte(&self, i: usize) -> String {
        let n = self.u8(i).unwrap_or(0) as usize;
        let t = n.checked_sub(1).and_then(|n| self.textes.get(n)).copied().unwrap_or(b"");
        String::from_utf8_lossy(t).trim().to_string()
    }
}

fn structures(mut b: &[u8]) -> Vec<Structure<'_>> {
    let mut l = vec![];
    while b.len() >= 4 {
        let long = b[1] as usize;
        if long < 4 || long > b.len() {
            break;
        }
        let (corps, reste) = b.split_at(long);
        // Des textes terminés par zéro, puis un zéro de plus ; deux zéros s'il n'y a pas de texte
        let fin = reste.windows(2).position(|w| w == [0, 0]).unwrap_or(reste.len());
        let textes = if fin == 0 { vec![] } else { reste[..fin].split(|c| *c == 0).collect() };
        l.push(Structure { genre: b[0], poignee: u16::from_le_bytes([b[2], b[3]]), corps, textes });
        b = reste.get(fin + 2..).unwrap_or(&[]);
        if l.last().is_some_and(|s| s.genre == 127) {
            break;
        }
    }
    l
}

/// Vitesse sur 16 bits, ou sur 32 au-delà de 65 535 MT/s ; 0 : inconnue
fn vitesse(s: &Structure, court: usize, long: usize) -> Option<u32> {
    match s.u16(court)? {
        0 => None,
        0xffff => s.u32(long).filter(|v| *v > 0),
        v => Some(v as u32),
    }
}

/// « 08/21/2026 » en « 2026-08-21 »
fn date(d: &str) -> Option<String> {
    let mut p = d.split('/');
    let (m, j, a): (u32, u32, u32) = (p.next()?.trim().parse().ok()?, p.next()?.trim().parse().ok()?, p.next()?.trim().parse().ok()?);
    let a = if a < 100 { 1900 + a } else { a };
    ((1..=12).contains(&m) && (1..=31).contains(&j)).then(|| format!("{a:04}-{m:02}-{j:02}"))
}

/// Taille d'un cache du processeur, en Ko
fn cache(l: &[Structure], poignee: Option<u16>) -> Option<u64> {
    let s = l.iter().find(|s| s.genre == 7 && Some(s.poignee) == poignee)?;
    let ko = match s.u16(9)? {
        0xffff => {
            let v = s.u32(0x17)?;
            (v & 0x7fff_ffff) as u64 * if v >> 31 == 1 { 64 } else { 1 }
        }
        v => (v & 0x7fff) as u64 * if v >> 15 == 1 { 64 } else { 1 },
    };
    (ko > 0).then_some(ko)
}

/// `b` : la table seule, sans l'en-tête de Windows
pub fn lire(b: &[u8]) -> Infos {
    let l = structures(b);
    let mut r = Infos::default();
    if let Some(s) = l.iter().find(|s| s.genre == 0) {
        (r.bios, r.date_bios) = (s.texte(5), date(&s.texte(8)));
    }
    if let Some(s) = l.iter().find(|s| s.genre == 2) {
        (r.carte_fabricant, r.carte_modele) = (s.texte(4), s.texte(5));
    }
    if let Some(s) = l.iter().find(|s| s.genre == 4) {
        r.socket = s.texte(4);
        (r.l2_ko, r.l3_ko) = (cache(&l, s.u16(0x1c)), cache(&l, s.u16(0x1e)));
    }
    // 3 : mémoire du système (pas celle d'une carte graphique ou d'un BIOS)
    r.emplacements = l.iter().filter(|s| s.genre == 16 && s.u8(5) == Some(3)).filter_map(|s| s.u16(0x0d)).map(u32::from).sum();
    r.barrettes = l.iter().filter(|s| s.genre == 17).filter_map(|s| {
        let octets = match s.u16(0x0c)? {
            0 | 0xffff => return None,
            0x7fff => (s.u32(0x1c)? & 0x7fff_ffff) as u64 * 1024 * 1024,
            v if v >> 15 == 1 => (v & 0x7fff) as u64 * 1024,
            v => v as u64 * 1024 * 1024,
        };
        Some(Barrette {
            octets,
            vitesse: vitesse(s, 0x15, 0x54),
            reglee: vitesse(s, 0x20, 0x58),
            type_: s.u8(0x12).unwrap_or(0),
            tension: s.u16(0x26).filter(|t| *t > 0).map(u32::from),
            emplacement: s.texte(0x10),
            fabricant: s.texte(0x17),
            reference: s.texte(0x1a),
        })
    }).collect();
    r
}

#[cfg(test)]
mod tests {
    use super::*;

    fn structure(genre: u8, poignee: u16, long: usize, valeurs: &[(usize, &[u8])], textes: &[&str]) -> Vec<u8> {
        let mut c = vec![0u8; long];
        (c[0], c[1]) = (genre, long as u8);
        c[2..4].copy_from_slice(&poignee.to_le_bytes());
        for (i, v) in valeurs {
            c[*i..*i + v.len()].copy_from_slice(v);
        }
        for t in textes {
            c.extend(t.as_bytes());
            c.push(0);
        }
        c.extend(if textes.is_empty() { vec![0, 0] } else { vec![0] });
        c
    }

    fn table() -> Vec<u8> {
        [
            structure(0, 1, 0x1a, &[(4, &[1, 2]), (8, &[3])], &["American Megatrends", "3044", "08/21/2026"]),
            structure(2, 2, 0x0f, &[(4, &[1, 2])], &["ASUSTeK COMPUTER INC.", "TUF GAMING B650-PLUS "]),
            structure(7, 7, 0x1b, &[(9, &[0, 0x20])], &[]),
            structure(7, 8, 0x1b, &[(9, &[0xff, 0xff]), (0x17, &[0, 6, 0, 0x80])], &["L3"]),
            structure(4, 4, 0x30, &[(4, &[1]), (0x1c, &[7, 0]), (0x1e, &[8, 0])], &["AM5"]),
            structure(16, 16, 0x17, &[(5, &[3]), (0x0d, &[4, 0])], &[]),
            structure(17, 17, 0x5c, &[(0x0c, &[0, 0x40]), (0x10, &[1]), (0x12, &[34]), (0x15, &[0x70, 0x17]), (0x17, &[2]), (0x1a, &[3]), (0x20, &[0xc0, 0x12]), (0x26, &[0x4c, 4])], &["DIMM_A2", "G Skill", "F5-6000J3038F16G "]),
            structure(17, 18, 0x5c, &[(0x10, &[1])], &["DIMM_A1"]),
            structure(17, 19, 0x5c, &[(0x0c, &[0xff, 0x7f]), (0x1c, &[0, 0x80, 0, 0]), (0x15, &[0xff, 0xff]), (0x54, &[0, 0, 1, 0])], &[]),
            structure(127, 127, 4, &[], &[]),
        ]
        .concat()
    }

    #[test]
    fn table_complete() {
        let r = lire(&table());
        assert_eq!((r.bios.as_str(), r.date_bios.as_deref()), ("3044", Some("2026-08-21")));
        assert_eq!((r.carte_fabricant.as_str(), r.carte_modele.as_str()), ("ASUSTeK COMPUTER INC.", "TUF GAMING B650-PLUS"));
        assert_eq!((r.socket.as_str(), r.l2_ko, r.l3_ko), ("AM5", Some(8192), Some(98304)));
        assert_eq!((r.emplacements, r.barrettes.len()), (4, 2));
        let b = &r.barrettes[0];
        assert_eq!((b.octets >> 30, b.vitesse, b.reglee, b.type_, b.tension), (16, Some(6000), Some(4800), 34, Some(1100)));
        assert_eq!((b.emplacement.as_str(), b.fabricant.as_str(), b.reference.as_str()), ("DIMM_A2", "G Skill", "F5-6000J3038F16G"));
        assert_eq!((r.barrettes[1].octets >> 30, r.barrettes[1].vitesse), (32, Some(65536)));
    }

    #[test]
    fn table_abimee() {
        assert_eq!(lire(&[]), Infos::default());
        let t = table();
        for n in 0..t.len() {
            lire(&t[..n]);
        }
        assert_eq!(lire(&[0, 200, 1, 0, 5]), Infos::default());
    }
}
