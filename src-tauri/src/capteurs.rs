// Températures du processeur publiées par HWiNFO ou Core Temp dans leur mémoire partagée.
// Lire le capteur soi-même demande un pilote noyau, que des anti-cheats bloquent : FPS Cagoule n'en installe pas.
// Module sans Windows : il ne reçoit que des octets, et se teste partout.

fn u32_a(b: &[u8], i: usize) -> Option<u32> {
    b.get(i..i + 4).map(|o| u32::from_le_bytes(o.try_into().unwrap()))
}
fn f32_a(b: &[u8], i: usize) -> Option<f64> {
    b.get(i..i + 4).map(|o| f32::from_le_bytes(o.try_into().unwrap()) as f64)
}
fn texte(b: &[u8]) -> String {
    b.iter().take_while(|o| **o != 0).map(|o| *o as char).collect()
}
fn plausible(t: f64) -> Option<f64> {
    (t.is_finite() && (5.0..=125.0).contains(&t)).then_some(t)
}

/// Libellés de HWiNFO, du plus représentatif au moins : AMD (Tctl/Tdie), Intel (Package), puis la moyenne
const LIBELLES: [&str; 6] = ["cpu (tctl/tdie)", "cpu die (average)", "cpu package", "cpu (tctl)", "core max", "cpu"];

/// Température du processeur dans « Global\HWiNFO_SENS_SM2 ». `maintenant` : secondes depuis 1970.
pub fn hwinfo(b: &[u8], maintenant: i64) -> Option<f64> {
    if !matches!(b.get(..4)?, b"HWiS" | b"SiWH") {
        return None;
    }
    // Mesures arrêtées (version gratuite limitée à 12 h, programme figé) : on n'affiche pas une vieille valeur
    let releve = i64::from_le_bytes(b.get(12..20)?.try_into().ok()?);
    if (maintenant - releve).abs() > 60 {
        return None;
    }
    let (debut, taille, nombre) = (u32_a(b, 32)? as usize, u32_a(b, 36)? as usize, u32_a(b, 40)? as usize);
    if taille < 292 || nombre > 20_000 {
        return None;
    }
    let mut meilleur: Option<(usize, f64)> = None;
    for i in 0..nombre {
        let Some(e) = debut.checked_add(i * taille).and_then(|d| b.get(d..d + 292)) else { break };
        // Type 1 : température
        if u32_a(e, 0) != Some(1) {
            continue;
        }
        let nom = texte(&e[12..140]).to_lowercase();
        let Some(rang) = LIBELLES.iter().position(|l| nom == *l) else { continue };
        let mut v = f64::from_le_bytes(e[284..292].try_into().unwrap());
        if texte(&e[268..284]).contains('F') {
            v = (v - 32.0) / 1.8;
        }
        if let Some(v) = plausible(v).filter(|_| meilleur.is_none_or(|m| rang < m.0)) {
            meilleur = Some((rang, v));
        }
    }
    meilleur.map(|m| m.1)
}

/// Ventilateurs du boîtier et du processeur qui tournent d'après HWiNFO (sans la carte graphique), et présence d'une pompe
pub fn hwinfo_ventilos(b: &[u8], maintenant: i64) -> Option<(usize, bool)> {
    if !matches!(b.get(..4)?, b"HWiS" | b"SiWH") || (maintenant - i64::from_le_bytes(b.get(12..20)?.try_into().ok()?)).abs() > 60 {
        return None;
    }
    let (debut, taille, nombre) = (u32_a(b, 32)? as usize, u32_a(b, 36)? as usize, u32_a(b, 40)? as usize);
    if taille < 292 || nombre > 20_000 {
        return None;
    }
    let (mut noms, mut pompe) = (std::collections::BTreeSet::new(), false);
    for i in 0..nombre {
        let Some(e) = debut.checked_add(i * taille).and_then(|d| b.get(d..d + 292)) else { break };
        // Type 3 : tours par minute
        let v = f64::from_le_bytes(e[284..292].try_into().unwrap());
        if u32_a(e, 0) != Some(3) || !(150.0..=9000.0).contains(&v) {
            continue;
        }
        let nom = texte(&e[12..140]).to_lowercase();
        if nom.contains("pump") || nom.contains("aio") {
            pompe = true;
        } else if !nom.contains("gpu") {
            noms.insert(nom);
        }
    }
    (pompe || !noms.is_empty()).then_some((noms.len(), pompe))
}

/// Core Temp (« CoreTempMappingObjectEx ») : le cœur le plus chaud, et les watts du processeur s'ils sont donnés
pub fn core_temp(b: &[u8]) -> Option<(f64, Option<f64>)> {
    let coeurs = (u32_a(b, 1536)? as usize) * (u32_a(b, 1540)?.clamp(1, 8) as usize);
    if coeurs == 0 || coeurs > 256 {
        return None;
    }
    let (fahrenheit, ecart) = (*b.get(2684)? != 0, *b.get(2685)? != 0);
    let tj = u32_a(b, 1024)? as f64;
    let max = (0..coeurs)
        .filter_map(|i| f32_a(b, 1544 + i * 4))
        .map(|t| if ecart { tj - t } else { t })
        .map(|t| if fahrenheit { (t - 32.0) / 1.8 } else { t })
        .filter_map(plausible)
        .fold(None, |m: Option<f64>, t| Some(m.map_or(t, |m| m.max(t))))?;
    let watts = (*b.get(2687)? != 0 && u32_a(b, 2688)? >= 2).then(|| f32_a(b, 3204)).flatten().filter(|w| (0.5..1000.0).contains(w));
    Some((max, watts))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn faux_hwinfo(mesures: &[(u32, &str, &str, f64)], releve: i64) -> Vec<u8> {
        let (debut, taille) = (64usize, 316usize);
        let mut b = vec![0u8; debut + taille * mesures.len()];
        b[..4].copy_from_slice(b"SiWH");
        b[12..20].copy_from_slice(&releve.to_le_bytes());
        for (i, v) in [(32, debut), (36, taille), (40, mesures.len())] {
            b[i..i + 4].copy_from_slice(&(v as u32).to_le_bytes());
        }
        for (i, (genre, nom, unite, v)) in mesures.iter().enumerate() {
            let e = &mut b[debut + i * taille..];
            e[..4].copy_from_slice(&genre.to_le_bytes());
            e[12..12 + nom.len()].copy_from_slice(nom.as_bytes());
            e[268..268 + unite.len()].copy_from_slice(unite.as_bytes());
            e[284..292].copy_from_slice(&v.to_le_bytes());
        }
        b
    }

    #[test]
    fn hwinfo_prend_le_bon_capteur() {
        let b = faux_hwinfo(&[(1, "CPU", "C", 40.0), (3, "CPU (Tctl/Tdie)", "V", 1.2), (1, "CPU (Tctl/Tdie)", "C", 71.5), (1, "GPU Temperature", "C", 60.0)], 1000);
        assert_eq!(hwinfo(&b, 1010), Some(71.5));
        // Relevé trop vieux, fichier coupé, signature fausse
        assert_eq!(hwinfo(&b, 2000), None);
        assert_eq!(hwinfo(&b[..80], 1010), None);
        assert_eq!(hwinfo(&[0; 400], 0), None);
        assert_eq!(hwinfo(&faux_hwinfo(&[(1, "CPU Package", "F", 158.0)], 1000), 1000).map(f64::round), Some(70.0));
    }

    #[test]
    fn ventilateurs_et_pompe() {
        let b = faux_hwinfo(&[(3, "CPU Fan", "RPM", 900.0), (3, "System 1", "RPM", 700.0), (3, "System 2", "RPM", 0.0), (3, "AIO Pump", "RPM", 2800.0), (3, "GPU Fan1", "RPM", 1200.0), (1, "CPU", "°C", 50.0)], 1000);
        assert_eq!(hwinfo_ventilos(&b, 1010), Some((2, true)));
        assert_eq!(hwinfo_ventilos(&b, 2000), None);
        assert_eq!(hwinfo_ventilos(&faux_hwinfo(&[(1, "CPU", "°C", 50.0)], 1000), 1000), None);
        assert_eq!(hwinfo_ventilos(b"rien", 0), None);
    }
    #[test]
    fn core_temp_coeur_le_plus_chaud() {
        let mut b = vec![0u8; 4740];
        let mut u = |i: usize, v: u32| b[i..i + 4].copy_from_slice(&v.to_le_bytes());
        u(1024, 100);
        u(1536, 2);
        u(1540, 1);
        u(1544, 55f32.to_bits());
        u(1548, 63f32.to_bits());
        u(2688, 2);
        u(3204, 88f32.to_bits());
        assert_eq!(core_temp(&b), Some((63.0, None)));
        b[2687] = 1;
        assert_eq!(core_temp(&b), Some((63.0, Some(88.0))));
        // Écart au maximum : 100 - 55 = 45
        b[2685] = 1;
        assert_eq!(core_temp(&b).unwrap().0, 45.0);
        assert_eq!(core_temp(&b[..2000]), None);
    }
}
