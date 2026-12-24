// Windows range plusieurs réglages graphiques dans une seule chaîne : « SwapEffectUpgradeEnable=1;VRROptimizeEnable=0; ».
// On ne touche qu'à l'option voulue : réécrire toute la chaîne éteindrait le HDR automatique ou la fréquence variable.

fn paires(chaine: &str) -> impl Iterator<Item = (&str, &str)> {
    chaine.split(';').filter_map(|p| p.split_once('=')).map(|(k, v)| (k.trim(), v.trim())).filter(|(k, _)| !k.is_empty())
}

pub fn lire(chaine: &str, nom: &str) -> Option<String> {
    paires(chaine).find(|(k, _)| k.eq_ignore_ascii_case(nom)).map(|(_, v)| v.to_string())
}

/// La chaîne avec cette option changée (None : enlevée) ; les autres gardent leur place
pub fn mettre(chaine: &str, nom: &str, valeur: Option<&str>) -> String {
    let mut l: Vec<(&str, &str)> = paires(chaine).filter(|(k, _)| valeur.is_some() || !k.eq_ignore_ascii_case(nom)).collect();
    if let Some(v) = valeur {
        match l.iter_mut().find(|(k, _)| k.eq_ignore_ascii_case(nom)) {
            Some(p) => p.1 = v,
            None => l.push((nom, v)),
        }
    }
    l.iter().map(|(k, v)| format!("{k}={v};")).collect()
}

/// Remet dans `actuelle` les options d'`ancienne` qui ont disparu
pub fn completer(actuelle: &str, ancienne: &str) -> String {
    paires(ancienne).filter(|(k, _)| lire(actuelle, k).is_none()).fold(actuelle.to_string(), |c, (k, v)| mettre(&c, k, Some(v)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn une_option_change_les_autres_restent() {
        let c = "AutoHDREnable=1;SwapEffectUpgradeEnable=0;VRROptimizeEnable=1;";
        assert_eq!(mettre(c, "SwapEffectUpgradeEnable", Some("1")), "AutoHDREnable=1;SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;");
        assert_eq!(mettre(c, "swapeffectupgradeenable", None), "AutoHDREnable=1;VRROptimizeEnable=1;");
        assert_eq!(mettre("", "VRROptimizeEnable", Some("1")), "VRROptimizeEnable=1;");
        assert_eq!(mettre("VRROptimizeEnable=1", "VRROptimizeEnable", None), "");
        assert_eq!(lire(c, "vrroptimizeenable").as_deref(), Some("1"));
        assert_eq!(lire("n'importe quoi;;=3;", "a"), None);
    }

    #[test]
    fn les_options_effacees_reviennent_sans_changer_celles_d_aujourd_hui() {
        assert_eq!(completer("SwapEffectUpgradeEnable=1;", "AutoHDREnable=1;SwapEffectUpgradeEnable=0;"), "SwapEffectUpgradeEnable=1;AutoHDREnable=1;");
        assert_eq!(completer("AutoHDREnable=0;", "AutoHDREnable=1;"), "AutoHDREnable=0;");
        assert_eq!(completer("A=1;", ""), "A=1;");
    }
}
