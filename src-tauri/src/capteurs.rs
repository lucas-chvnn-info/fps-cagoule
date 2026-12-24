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

/// Ce que HWiNFO mesure en plus de Windows ; vide si le capteur n'existe pas sur ce PC
#[derive(Default, Clone, PartialEq, Debug, serde::Serialize)]
pub struct Plus {
    pub cpu: Option<f64>,
    pub cpu_watts: Option<f64>,
    /// Endroit le plus chaud de la puce graphique, et sa mémoire
    pub gpu_point: Option<f64>,
    pub gpu_memoire: Option<f64>,
    pub ram: Option<f64>,
    pub carte_mere: Option<f64>,
    pub vrm: Option<f64>,
    pub chipset: Option<f64>,
    /// Nom et tours par minute, sans ceux de la carte graphique ; 0 = branché mais arrêté, ou prise vide
    pub ventilos: Vec<(String, u32)>,
}

/// Mesures de « Global\HWiNFO_SENS_SM2 » : genre (1 température, 3 tours par minute, 5 watts), nom d'origine en anglais, valeur
fn mesures_hwinfo(b: &[u8], maintenant: i64) -> Option<Vec<(u32, String, f64)>> {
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
    let mut l = vec![];
    for i in 0..nombre {
        let Some(e) = debut.checked_add(i * taille).and_then(|d| b.get(d..d + 292)) else { break };
        let genre = u32_a(e, 0)?;
        if !matches!(genre, 1 | 3 | 5) {
            continue;
        }
        let mut v = f64::from_le_bytes(e[284..292].try_into().unwrap());
        if genre == 1 && texte(&e[268..284]).contains('F') {
            v = (v - 32.0) / 1.8;
        }
        if v.is_finite() {
            l.push((genre, texte(&e[12..140]), v));
        }
    }
    (!l.is_empty()).then_some(l)
}

/// Toutes les mesures utiles de HWiNFO. `maintenant` : secondes depuis 1970.
pub fn hwinfo(b: &[u8], maintenant: i64) -> Option<Plus> {
    let l = mesures_hwinfo(b, maintenant)?;
    let temps: Vec<(String, f64)> = l.iter().filter(|m| m.0 == 1).filter_map(|m| Some((m.1.to_lowercase(), plausible(m.2)?))).collect();
    // Le plus chaud des capteurs de ce nom : deux barrettes, deux cartes
    let max = |ok: &dyn Fn(&str) -> bool| temps.iter().filter(|t| ok(&t.0)).map(|t| t.1).fold(None, |m: Option<f64>, t| Some(m.map_or(t, |m| m.max(t))));
    let mut ventilos: Vec<(String, u32)> = vec![];
    for (_, nom, v) in l.iter().filter(|m| m.0 == 3 && (0.0..=9000.0).contains(&m.2) && !m.1.to_lowercase().contains("gpu")) {
        if ventilos.iter().all(|x| x.0 != *nom) {
            ventilos.push((nom.clone(), v.round() as u32));
        }
    }
    Some(Plus {
        // Sans capteur global, le cœur le plus chaud (« Distance to TjMAX » est un écart, pas une température)
        cpu: LIBELLES.iter().find_map(|n| temps.iter().find(|t| t.0 == *n)).map(|t| t.1)
            .or_else(|| max(&|n| ["core ", "p-core ", "e-core ", "cpu ccd"].iter().any(|d| n.starts_with(d)) && !n.contains("distance"))),
        cpu_watts: l.iter().find(|m| m.0 == 5 && m.1.eq_ignore_ascii_case("cpu package power")).map(|m| m.2).filter(|w| (0.5..1000.0).contains(w)),
        gpu_point: max(&|n| n.starts_with("gpu hot spot")),
        gpu_memoire: max(&|n| n.starts_with("gpu memory junction")),
        ram: max(&|n| n.starts_with("spd hub") || n.starts_with("dimm")),
        carte_mere: max(&|n| n == "motherboard"),
        vrm: max(&|n| n.starts_with("vrm") || n == "mos"),
        chipset: max(&|n| n == "chipset" || n.starts_with("pch")),
        ventilos,
    })
}

/// Pour le diagnostic : chaque capteur de température, de ventilateur et de watts, sous le nom que HWiNFO lui donne
pub fn hwinfo_noms(b: &[u8], maintenant: i64) -> Option<Vec<String>> {
    let mut l: Vec<String> = mesures_hwinfo(b, maintenant)?.into_iter().map(|(genre, nom, v)| format!("{nom} {v:.0} {}", match genre { 1 => "°C", 3 => "tr/min", _ => "W" })).collect();
    l.truncate(60);
    Some(l)
}

/// Ventilateurs du boîtier et du processeur qui tournent d'après HWiNFO (sans la carte graphique), et présence d'une pompe
pub fn hwinfo_ventilos(b: &[u8], maintenant: i64) -> Option<(usize, bool)> {
    // Une pompe dépasse 2000 tr/min : en dessous, c'est un ventilateur branché sur la prise de la pompe
    let tournent = hwinfo(b, maintenant)?.ventilos.into_iter().filter(|v| v.1 >= 150).map(|v| (v.0.to_lowercase(), v.1));
    let (pompes, autres): (Vec<_>, Vec<_>) = tournent.partition(|(n, v)| *v >= 2000 && (n.contains("pump") || n.contains("aio")));
    (!pompes.is_empty() || !autres.is_empty()).then_some((autres.len(), !pompes.is_empty()))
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
        assert_eq!(hwinfo(&b, 1010).unwrap().cpu, Some(71.5));
        // Relevé trop vieux, fichier coupé, signature fausse
        assert_eq!(hwinfo(&b, 2000), None);
        assert_eq!(hwinfo(&b[..80], 1010), None);
        assert_eq!(hwinfo(&[0; 400], 0), None);
        assert_eq!(hwinfo(&faux_hwinfo(&[(1, "CPU Package", "F", 158.0)], 1000), 1000).unwrap().cpu.map(f64::round), Some(70.0));
    }

    #[test]
    fn hwinfo_le_reste_du_pc() {
        let b = faux_hwinfo(&[
            (5, "CPU Package Power", "W", 88.4), (5, "GPU Power", "W", 210.0), (1, "GPU Temperature", "C", 60.0), (1, "GPU Hot Spot Temperature", "C", 74.0), (1, "GPU Memory Junction Temperature", "C", 82.0),
            (1, "SPD Hub Temperature", "C", 44.0), (1, "SPD Hub Temperature", "C", 46.5), (1, "Motherboard", "C", 38.0), (1, "VRM MOS", "C", 55.0), (1, "Chipset", "C", 200.0),
            (3, "CPU", "RPM", 912.6), (3, "Chassis1", "RPM", 0.0), (3, "GPU Fan1", "RPM", 1200.0), (3, "CPU", "RPM", 1.0),
        ], 1000);
        let p = hwinfo(&b, 1000).unwrap();
        assert_eq!((p.cpu, p.cpu_watts, p.gpu_point, p.gpu_memoire), (None, Some(88.4), Some(74.0), Some(82.0)));
        assert_eq!((p.ram, p.carte_mere, p.vrm, p.chipset), (Some(46.5), Some(38.0), Some(55.0), None), "200 °C n'est pas une vraie mesure");
        assert_eq!(hwinfo_noms(&b, 1000).unwrap()[..2], ["CPU Package Power 88 W", "GPU Power 210 W"]);
        assert_eq!(p.ventilos, vec![("CPU".to_string(), 913), ("Chassis1".to_string(), 0)]);
    }

    #[test]
    fn processeur_sans_capteur_global() {
        let b = faux_hwinfo(&[(1, "Core 0", "C", 61.0), (1, "Core 1", "C", 66.0), (1, "Core 1 Distance to TjMAX", "C", 89.0), (1, "GPU Temperature", "C", 80.0)], 1000);
        assert_eq!(hwinfo(&b, 1000).unwrap().cpu, Some(66.0));
    }

    #[test]
    fn ventilateurs_et_pompe() {
        let b = faux_hwinfo(&[(3, "CPU Fan", "RPM", 900.0), (3, "System 1", "RPM", 700.0), (3, "System 2", "RPM", 0.0), (3, "AIO Pump", "RPM", 2800.0), (3, "GPU Fan1", "RPM", 1200.0), (1, "CPU", "°C", 50.0)], 1000);
        assert_eq!(hwinfo_ventilos(&b, 1010), Some((2, true)));
        assert_eq!(hwinfo_ventilos(&b, 2000), None);
        assert_eq!(hwinfo_ventilos(&faux_hwinfo(&[(1, "CPU", "°C", 50.0)], 1000), 1000), None);
        assert_eq!(hwinfo_ventilos(b"rien", 0), None);
        assert_eq!(hwinfo_ventilos(&faux_hwinfo(&[(3, "AIO Pump", "RPM", 1150.0)], 1000), 1000), Some((1, false)), "ventilateur sur la prise de la pompe");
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
