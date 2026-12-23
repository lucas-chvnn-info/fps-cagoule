// L'index d'un disque NTFS (la « MFT ») lu d'un trait : tous les fichiers en quelques secondes, au lieu d'ouvrir chaque dossier.
// Lecture seule. Module sans Windows : il reçoit n'importe quel flux d'octets, et rend None dès que quelque chose est inattendu
// (autre format, disque illisible) ; l'app parcourt alors les dossiers un par un.

use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};

const RACINE: u32 = 5;
/// Les premiers enregistrements décrivent le disque lui-même
const RESERVES: u32 = 24;
const MORCEAU: usize = 4 << 20;

#[derive(Clone, Copy, Default)]
struct Fiche {
    parent: u32,
    dossier: bool,
    nomme: bool,
    octets: u64,
}

pub struct Index {
    fiches: Vec<Fiche>,
    /// Noms des dossiers et des gros fichiers seulement
    noms: HashMap<u32, String>,
}

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct Element {
    pub nom: String,
    pub octets: u64,
    pub fichier: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub dedans: Vec<Element>,
}

fn u16_a(b: &[u8], i: usize) -> Option<u16> {
    b.get(i..i + 2).map(|o| u16::from_le_bytes(o.try_into().unwrap()))
}
fn u32_a(b: &[u8], i: usize) -> Option<u32> {
    b.get(i..i + 4).map(|o| u32::from_le_bytes(o.try_into().unwrap()))
}
fn u64_a(b: &[u8], i: usize) -> Option<u64> {
    b.get(i..i + 8).map(|o| u64::from_le_bytes(o.try_into().unwrap()))
}
/// Numéro d'enregistrement dans une référence (les 16 bits du haut sont un compteur)
fn numero(reference: u64) -> Option<u32> {
    u32::try_from(reference & 0xFFFF_FFFF_FFFF).ok()
}

/// Remet les deux derniers octets de chaque secteur, remplacés par NTFS pour détecter une écriture coupée
fn reparer(e: &mut [u8]) -> Option<()> {
    if e.get(..4)? != b"FILE" {
        return None;
    }
    let (debut, nombre) = (u16_a(e, 4)? as usize, u16_a(e, 6)? as usize);
    let signe = u16_a(e, debut)?;
    for s in 1..nombre {
        let (fin, bon) = (s * 512 - 2, u16_a(e, debut + s * 2)?);
        if u16_a(e, fin)? != signe {
            return None;
        }
        e[fin..fin + 2].copy_from_slice(&bon.to_le_bytes());
    }
    Some(())
}

/// Attributs d'un enregistrement : (type, octets)
fn attributs(e: &[u8]) -> impl Iterator<Item = (u32, &[u8])> {
    let mut i = u16_a(e, 0x14).unwrap_or(0) as usize;
    std::iter::from_fn(move || {
        let genre = u32_a(e, i).filter(|g| *g != u32::MAX)?;
        let taille = u32_a(e, i + 4)? as usize;
        let a = e.get(i..i.checked_add(taille)?).filter(|a| a.len() >= 24)?;
        i += taille;
        Some((genre, a))
    })
}

fn contenu(a: &[u8]) -> Option<&[u8]> {
    let (taille, debut) = (u32_a(a, 0x10)? as usize, u16_a(a, 0x14)? as usize);
    (a[8] == 0).then(|| a.get(debut..debut.checked_add(taille)?)).flatten()
}

/// Morceaux d'un gros attribut sur le disque : (premier groupe, nombre de groupes)
fn morceaux(a: &[u8]) -> Option<Vec<(u64, u64)>> {
    let entier = |b: &[u8]| b.iter().rev().fold(if b.last().is_some_and(|x| x & 0x80 != 0) { -1i64 } else { 0 }, |v, o| (v << 8) | *o as i64);
    let (mut i, mut place, mut l) = (u16_a(a, 0x20)? as usize, 0i64, vec![]);
    while let Some(tete) = a.get(i).copied().filter(|t| *t != 0) {
        let (n, d) = ((tete & 15) as usize, (tete >> 4) as usize);
        if n == 0 || n > 8 || d > 8 {
            return None;
        }
        let longueur = u64::try_from(entier(a.get(i + 1..i + 1 + n)?)).ok()?;
        // Sans position : un trou. L'index n'en a pas.
        if d == 0 {
            return None;
        }
        place = place.checked_add(entier(a.get(i + 1 + n..i + 1 + n + d)?))?;
        l.push((u64::try_from(place).ok()?, longueur));
        i += 1 + n + d;
    }
    Some(l)
}

/// Place prise sur le disque par une donnée ; compressée ou à trous : seulement ce qui est écrit
fn place(a: &[u8]) -> u64 {
    if a[8] == 0 {
        return u32_a(a, 0x10).unwrap_or(0) as u64;
    }
    // Suite d'une donnée commencée ailleurs : déjà comptée
    if u64_a(a, 0x10) != Some(0) {
        return 0;
    }
    let trouee = u16_a(a, 0x0C).unwrap_or(0) & 0x8001 != 0;
    u64_a(a, if trouee { 0x40 } else { 0x28 }).unwrap_or(0)
}

impl Index {
    /// `mini` : taille à partir de laquelle un fichier garde son nom. `suivi(octets, fichiers)` : faux pour arrêter.
    pub fn lire<V: Read + Seek>(v: &mut V, mini: u64, mut suivi: impl FnMut(u64, u64) -> bool) -> Option<Self> {
        let mut b = vec![0u8; 4096];
        v.seek(SeekFrom::Start(0)).ok()?;
        v.read_exact(&mut b).ok()?;
        if &b[3..11] != b"NTFS    " {
            return None;
        }
        let secteur = u16_a(&b, 0x0B)? as u64;
        let par_groupe = if b[0x0D] > 0x80 { 1u64 << (256 - b[0x0D] as u32) } else { b[0x0D] as u64 };
        let groupe = secteur * par_groupe;
        let t = b[0x40] as i8;
        let taille = if t < 0 { 1u64.checked_shl(-(t as i32) as u32)? } else { t as u64 * groupe } as usize;
        if !(512..=4096).contains(&secteur) || !groupe.is_power_of_two() || !(1024..=65536).contains(&taille) || !taille.is_power_of_two() {
            return None;
        }
        // Le premier enregistrement décrit l'index lui-même : où sont ses morceaux
        v.seek(SeekFrom::Start(u64_a(&b, 0x30)?.checked_mul(groupe)?)).ok()?;
        let mut tete = vec![0u8; taille.max(4096)];
        v.read_exact(&mut tete).ok()?;
        tete.truncate(taille);
        reparer(&mut tete)?;
        let mut parties = vec![];
        let mut total = 0;
        for (genre, a) in attributs(&tete) {
            // Index en trop de morceaux pour tenir ici : rare, laissé au parcours classique
            if genre == 0x20 {
                return None;
            }
            if genre == 0x80 && a[8] == 1 && a[9] == 0 {
                total = u64_a(a, 0x30)?;
                parties = morceaux(a)?;
            }
        }
        // Jamais plus que ce que les morceaux contiennent vraiment
        let contenu = parties.iter().try_fold(0u64, |s, (_, n)| s.checked_add(n.checked_mul(groupe)?))?;
        let nombre = usize::try_from(total.min(contenu) / taille as u64).ok().filter(|n| (RESERVES as usize..200_000_000).contains(n))?;
        let mut ix = Index { fiches: vec![Fiche::default(); nombre], noms: HashMap::new() };
        let (mut n, mut octets, mut fichiers) = (0usize, 0u64, 0u64);
        let mut tampon = vec![0u8; MORCEAU.max(groupe as usize).max(taille)];
        // Un enregistrement peut être à cheval sur deux morceaux : le début est gardé en tête du tampon
        let mut garde = 0usize;
        for (debut, longueur) in parties {
            v.seek(SeekFrom::Start(debut.checked_mul(groupe)?)).ok()?;
            let mut reste = longueur.checked_mul(groupe)?;
            while reste > 0 && n < nombre {
                let lus = reste.min((tampon.len() - garde) as u64 / groupe * groupe) as usize;
                if lus == 0 {
                    return None;
                }
                v.read_exact(&mut tampon[garde..garde + lus]).ok()?;
                reste -= lus as u64;
                let plein = garde + lus;
                let entiers = plein / taille;
                for e in tampon[..entiers * taille].chunks_exact_mut(taille).take(nombre - n) {
                    if let Some((o, f)) = ix.enregistrer(n as u32, e, mini) {
                        octets += o;
                        fichiers += f as u64;
                    }
                    n += 1;
                }
                tampon.copy_within(entiers * taille..plein, 0);
                garde = plein - entiers * taille;
                if !suivi(octets, fichiers) {
                    return None;
                }
            }
        }
        (ix.fiches.get(RACINE as usize)?.dossier && n >= RESERVES as usize).then_some(ix)
    }

    /// Range un enregistrement ; rend sa place et s'il compte pour un fichier
    fn enregistrer(&mut self, n: u32, e: &mut [u8], mini: u64) -> Option<(u64, bool)> {
        // Bit 1 : en service. Bit 2 : dossier.
        let etat = u16_a(e, 0x16)?;
        if etat & 1 == 0 || (n < RESERVES && n != RACINE) {
            return None;
        }
        reparer(e)?;
        // Un fichier très morcelé déborde sur d'autres enregistrements, rattachés au premier
        let base = numero(u64_a(e, 0x20)?)?;
        let id = if base == 0 { n } else { base };
        let (mut octets, mut nom, mut eclate) = (0u64, None, base != 0);
        for (genre, a) in attributs(e) {
            match genre {
                0x20 => eclate = true,
                0x30 => {
                    let Some(c) = contenu(a).filter(|c| c.len() >= 0x42) else { continue };
                    // Genre 2 : le vieux nom court « PROGRA~1 »
                    if c[0x41] == 2 || nom.is_some() {
                        continue;
                    }
                    if let (Some(p), Some(t)) = (u64_a(c, 0).and_then(numero), c.get(0x42..0x42 + c[0x40] as usize * 2)) {
                        nom = Some((p, t.chunks_exact(2).map(|o| u16::from_le_bytes([o[0], o[1]])).collect::<Vec<_>>()));
                    }
                }
                0x80 => octets = octets.saturating_add(place(a)),
                _ => {}
            }
        }
        let f = self.fiches.get_mut(id as usize)?;
        f.dossier |= base == 0 && etat & 2 != 0;
        f.octets = f.octets.saturating_add(octets);
        // Un fichier à plusieurs noms (liens) est compté une seule fois, sous le premier
        if let Some((parent, texte)) = nom.filter(|_| !f.nomme) {
            f.parent = parent;
            f.nomme = true;
            if f.dossier || eclate || f.octets >= mini {
                self.noms.insert(id, String::from_utf16_lossy(&texte));
            }
        }
        Some((octets, base == 0 && etat & 2 == 0))
    }

    /// Contenu du disque : place totale, et les éléments d'au moins `mini` octets, `max` par dossier, du plus gros au plus petit
    pub fn arbre(mut self, mini: u64, max: usize) -> Element {
        let mut enfants: HashMap<u32, Vec<u32>> = HashMap::new();
        for i in 0..self.fiches.len() {
            let f = self.fiches[i];
            if !f.nomme || i as u32 == RACINE {
                continue;
            }
            if f.dossier || f.octets >= mini {
                enfants.entry(f.parent).or_default().push(i as u32);
            } else if let Some(p) = self.fiches.get_mut(f.parent as usize).filter(|p| p.dossier) {
                // Petit fichier : compté dans son dossier, sans détail
                p.octets += f.octets;
            }
        }
        let (octets, dedans) = self.descendre(RACINE, &mut enfants, mini, max, 0);
        Element { nom: String::new(), octets, fichier: false, dedans }
    }

    fn descendre(&mut self, id: u32, enfants: &mut HashMap<u32, Vec<u32>>, mini: u64, max: usize, profondeur: usize) -> (u64, Vec<Element>) {
        let (mut total, mut l) = (self.fiches[id as usize].octets, vec![]);
        // Chaque liste est retirée avant d'être suivie : un index abîmé ne peut pas tourner en rond
        for e in enfants.remove(&id).filter(|_| profondeur < 400).unwrap_or_default() {
            let fichier = !self.fiches[e as usize].dossier;
            let (octets, dedans) = if fichier { (self.fiches[e as usize].octets, vec![]) } else { self.descendre(e, enfants, mini, max, profondeur + 1) };
            total += octets;
            if octets >= mini {
                if let Some(nom) = self.noms.remove(&e) {
                    l.push(Element { nom, octets, fichier, dedans });
                }
            }
        }
        l.sort_by(|a, b| b.octets.cmp(&a.octets));
        l.truncate(max);
        (total, l)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    const T: usize = 1024;
    const GROUPE: usize = 4096;

    fn attribut(genre: u32, corps: &[u8]) -> Vec<u8> {
        let mut a = vec![0u8; 24];
        a[..4].copy_from_slice(&genre.to_le_bytes());
        a[0x10..0x14].copy_from_slice(&(corps.len() as u32).to_le_bytes());
        a[0x14..0x16].copy_from_slice(&24u16.to_le_bytes());
        a.extend(corps);
        a.resize(a.len().next_multiple_of(8), 0);
        let t = a.len() as u32;
        a[4..8].copy_from_slice(&t.to_le_bytes());
        a
    }
    fn nom(parent: u64, nom: &str, genre: u8) -> Vec<u8> {
        let n: Vec<u16> = nom.encode_utf16().collect();
        let mut c = vec![0u8; 0x42];
        // Compteur dans les 16 bits du haut : il doit être ignoré
        c[..8].copy_from_slice(&(parent | 7 << 48).to_le_bytes());
        c[0x40] = n.len() as u8;
        c[0x41] = genre;
        c.extend(n.iter().flat_map(|x| x.to_le_bytes()));
        attribut(0x30, &c)
    }
    /// Donnée hors de l'enregistrement : `alloue` sur le disque, `ecrit` si elle est à trous
    fn donnee(alloue: u64, ecrit: Option<u64>, suites: &[u8]) -> Vec<u8> {
        let mut a = vec![0u8; 0x48];
        a[..4].copy_from_slice(&0x80u32.to_le_bytes());
        a[8] = 1;
        a[0x20..0x22].copy_from_slice(&0x48u16.to_le_bytes());
        a[0x28..0x30].copy_from_slice(&alloue.to_le_bytes());
        a[0x30..0x38].copy_from_slice(&alloue.to_le_bytes());
        if let Some(e) = ecrit {
            a[0x0C..0x0E].copy_from_slice(&0x8000u16.to_le_bytes());
            a[0x40..0x48].copy_from_slice(&e.to_le_bytes());
        }
        a.extend(suites);
        a.push(0);
        a.resize(a.len().next_multiple_of(8), 0);
        let t = a.len() as u32;
        a[4..8].copy_from_slice(&t.to_le_bytes());
        a
    }
    fn enregistrement(etat: u16, base: u64, attributs: &[Vec<u8>]) -> Vec<u8> {
        let mut e = vec![0u8; T];
        e[..4].copy_from_slice(b"FILE");
        e[4..6].copy_from_slice(&0x30u16.to_le_bytes());
        e[6..8].copy_from_slice(&3u16.to_le_bytes());
        e[0x14..0x16].copy_from_slice(&0x38u16.to_le_bytes());
        e[0x16..0x18].copy_from_slice(&etat.to_le_bytes());
        e[0x20..0x28].copy_from_slice(&base.to_le_bytes());
        let mut c = attributs.concat();
        c.extend([0xFF; 4]);
        e[0x38..0x38 + c.len()].copy_from_slice(&c);
        // Fin de chaque secteur mise de côté
        e[0x30..0x32].copy_from_slice(&[0xAA, 0xBB]);
        for s in 1..3 {
            let f = s * 512 - 2;
            let vrai = [e[f], e[f + 1]];
            e[0x30 + s * 2..0x32 + s * 2].copy_from_slice(&vrai);
            e[f..f + 2].copy_from_slice(&[0xAA, 0xBB]);
        }
        e
    }
    /// Petit disque : l'index est coupé en deux morceaux, le second placé avant le premier
    fn disque() -> Vec<u8> {
        let go = 1u64 << 30;
        let mut l: Vec<Vec<u8>> = (0..36).map(|_| enregistrement(0, 0, &[])).collect();
        // 9 groupes de 4 enregistrements : 5 au groupe 20, puis 4 au groupe 10
        l[0] = enregistrement(1, 0, &[nom(5, "$MFT", 3), donnee(36 * T as u64, None, &[0x11, 5, 20, 0x11, 4, 0xF6])]);
        l[5] = enregistrement(3, 0, &[nom(5, ".", 3)]);
        l[8] = enregistrement(1, 0, &[nom(5, "$BadClus", 3), donnee(900 * go, None, &[])]);
        l[24] = enregistrement(3, 0, &[nom(5, "PROGRA~1", 2), nom(5, "Program Files", 1)]);
        l[25] = enregistrement(1, 0, &[nom(24, "jeu.pak", 0), nom(5, "lien.pak", 0), donnee(3 * go, None, &[])]);
        l[26] = enregistrement(1, 0, &[nom(24, "petit.txt", 0), attribut(0x80, b"bonjour")]);
        // Fichier resté dans le cloud : 50 Go annoncés, rien sur le disque
        l[27] = enregistrement(1, 0, &[nom(5, "cloud.mp4", 0), donnee(50 * go, Some(0), &[])]);
        // Fichier effacé
        l[28] = enregistrement(0, 0, &[nom(5, "efface.iso", 0), donnee(9 * go, None, &[])]);
        // Fichier morcelé : sa donnée est décrite dans l'enregistrement 31
        l[30] = enregistrement(1, 0, &[attribut(0x20, &[0; 32]), nom(5, "film é.mkv", 0)]);
        l[31] = enregistrement(1, 30, &[donnee(2 * go, None, &[])]);
        // Dossier dont le parent est lui-même : ne doit pas boucler
        l[33] = enregistrement(3, 0, &[nom(33, "boucle", 0)]);
        let mut d = vec![0u8; 30 * GROUPE];
        d[3..11].copy_from_slice(b"NTFS    ");
        d[0x0B..0x0D].copy_from_slice(&512u16.to_le_bytes());
        d[0x0D] = 8;
        d[0x30..0x38].copy_from_slice(&20u64.to_le_bytes());
        d[0x40] = -10i8 as u8;
        let index = l.concat();
        d[20 * GROUPE..25 * GROUPE].copy_from_slice(&index[..5 * GROUPE]);
        d[10 * GROUPE..14 * GROUPE].copy_from_slice(&index[5 * GROUPE..]);
        d
    }

    #[test]
    fn un_disque_entier() {
        let go = 1u64 << 30;
        let mut vu = (0, 0);
        let r = Index::lire(&mut Cursor::new(disque()), 100, |o, f| { vu = (o, f); true }).unwrap().arbre(100, 60);
        assert_eq!(vu, (5 * go + 7, 4));
        assert_eq!(r.octets, 5 * go + 7);
        assert_eq!(r.dedans.iter().map(|e| (e.nom.as_str(), e.octets, e.fichier)).collect::<Vec<_>>(), [("Program Files", 3 * go + 7, false), ("film é.mkv", 2 * go, true)]);
        assert_eq!(r.dedans[0].dedans.iter().map(|e| (e.nom.as_str(), e.octets)).collect::<Vec<_>>(), [("jeu.pak", 3 * go)]);
    }

    #[test]
    fn disque_inattendu() {
        let lire = |d: Vec<u8>| Index::lire(&mut Cursor::new(d), 100, |_, _| true).is_none();
        assert!(lire(vec![0; 100]));
        assert!(lire(vec![0; 8192]));
        let mut d = disque();
        d.truncate(12 * GROUPE);
        assert!(lire(d), "disque coupé");
        let mut d = disque();
        d[0x40] = 0;
        assert!(lire(d), "taille impossible");
        assert!(Index::lire(&mut Cursor::new(disque()), 100, |_, _| false).is_none(), "arrêt demandé");
        // N'importe quel octet abîmé : une erreur ou un résultat, jamais un plantage
        for i in (0..disque().len()).step_by(61) {
            let mut d = disque();
            d[i] ^= 0xFF;
            if let Some(x) = Index::lire(&mut Cursor::new(d), 100, |_, _| true) {
                x.arbre(100, 60);
            }
        }
    }
}
