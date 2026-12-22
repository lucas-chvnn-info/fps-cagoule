// Lieux de tes kills et de tes morts, manche après manche, pour la carte de chaleur en 3D de la page R6.
// R6 efface ses replays au bout de quelques parties : on ne garde que les points, dans lieux-r6.json.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

const MAX_MANCHES: usize = 3000;

/// Positions en décimètres, comme les trajets de la vue 3D
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Lieu {
    /// true : ton kill ; false : ta mort
    pub kill: bool,
    /// Où tu étais
    pub moi: [i32; 3],
    /// Où était l'adversaire (inconnu si le replay ne le voyait plus)
    pub lui: Option<[i32; 3]>,
    pub headshot: bool,
    /// Secondes de jeu écoulées dans la manche
    pub t: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct MancheLieux {
    pub partie: String,
    pub manche: u32,
    pub date_ms: u64,
    pub map: String,
    pub profil: String,
    pub operateur: String,
    pub attaque: Option<bool>,
    pub lieux: Vec<Lieu>,
}

/// Position d'un joueur à `t` dixièmes : dernier point connu, s'il a moins de 4 secondes
fn position(p: &[i32], t: i32) -> Option<[i32; 3]> {
    let q = p.chunks_exact(5).take_while(|q| q[0] <= t).last()?;
    (t - q[0] <= 40 && (q[1] != 0 || q[2] != 0)).then_some([q[1], q[2], q[3]])
}

/// Kills et morts du joueur principal, placés sur la map
pub fn lieux(v: &crate::degats_r6::Vue) -> Vec<Lieu> {
    let Some(moi) = v.moi.as_deref() else { return vec![] };
    let trajet = |pseudo: &str| v.joueurs.iter().find(|j| j.pseudo == pseudo);
    let Some(mien) = trajet(moi) else { return vec![] };
    v.morts
        .iter()
        .filter(|m| (m.tueur == moi) != (m.victime == moi))
        .filter_map(|m| {
            let kill = m.tueur == moi;
            let autre = trajet(if kill { &m.victime } else { &m.tueur });
            // Un tir allié n'est ni un kill ni une mort à étudier
            if autre.is_some_and(|a| a.equipe == mien.equipe) {
                return None;
            }
            let t = (m.t * 10.0) as i32 + 5;
            Some(Lieu { kill, moi: position(&mien.p, t)?, lui: autre.and_then(|a| position(&a.p, t)), headshot: m.headshot, t: m.t as u32 })
        })
        .collect()
}

pub struct Lieux {
    chemin: PathBuf,
    pub manches: Vec<MancheLieux>,
}

impl Lieux {
    pub fn ouvrir(dossier: &Path) -> Self {
        let chemin = dossier.join("lieux-r6.json");
        let manches = std::fs::read_to_string(&chemin).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        Lieux { chemin, manches }
    }

    pub fn connue(&self, partie: &str, manche: u32) -> bool {
        self.manches.iter().any(|m| m.partie == partie && m.manche == manche)
    }

    /// Range une manche (même sans kill ni mort : elle ne sera pas relue). Vrai si elle est nouvelle.
    pub fn noter(&mut self, m: MancheLieux) -> bool {
        if self.connue(&m.partie, m.manche) {
            return false;
        }
        self.manches.push(m);
        if self.manches.len() > MAX_MANCHES {
            self.manches.sort_by_key(|m| m.date_ms);
            self.manches.drain(..self.manches.len() - MAX_MANCHES);
        }
        true
    }

    pub fn sauver(&self) {
        if let Ok(texte) = serde_json::to_string(&self.manches) {
            let tmp = self.chemin.with_extension("tmp");
            if std::fs::write(&tmp, texte).is_ok() {
                let _ = std::fs::rename(&tmp, &self.chemin);
            }
        }
    }
}

/// Une manche lue dans son replay, prête à être rangée
pub fn manche_lieux(flux: &[u8], m: &crate::replays_r6::Manche, bilan: Option<&crate::degats_r6::Bilan>, partie: &str, date_ms: u64) -> Option<MancheLieux> {
    let moi = m.joueurs.iter().find(|j| Some(&j.pseudo) == m.moi.as_ref())?;
    let v = crate::degats_r6::vue(flux, m, bilan)?;
    Some(MancheLieux {
        partie: partie.into(),
        manche: m.manche,
        date_ms,
        map: m.map.clone()?,
        profil: crate::rencontres::cle(&moi.profil, &moi.pseudo),
        operateur: moi.operateur.clone().unwrap_or_default(),
        attaque: bilan.and_then(|b| b.attaque),
        lieux: lieux(&v),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::degats_r6::{MortPlace, Trajet, Vue};

    fn vue() -> Vue {
        let j = |pseudo: &str, equipe, p: &[i32]| Trajet { pseudo: pseudo.into(), operateur: None, equipe, p: p.to_vec() };
        let mort = |t: f64, tueur: &str, victime: &str| MortPlace { t, tueur: tueur.into(), victime: victime.into(), headshot: false };
        Vue {
            v: 1, map: None, manche: 1, moi: Some("moi".into()), duree: 60, gagnee: None, chrono: vec![], gadgets: vec![], coups: vec![],
            joueurs: vec![j("moi", 0, &[0, 1, 1, 0, 0, 100, 50, 60, 30, 0, 200, 70, 80, 30, 0]), j("ami", 0, &[0, 5, 5, 5, 0]), j("lui", 1, &[90, 10, 20, 30, 0]), j("loin", 1, &[0, 9, 9, 9, 0])],
            morts: vec![mort(10.0, "moi", "lui"), mort(10.0, "moi", "ami"), mort(12.0, "ami", "loin"), mort(20.0, "loin", "moi")],
        }
    }

    #[test]
    fn kills_et_morts_places() {
        let l = lieux(&vue());
        // Le tir allié et le kill d'un ami ne comptent pas ; l'adversaire plus vu depuis 20 s n'a pas de position
        assert_eq!(l, [
            Lieu { kill: true, moi: [50, 60, 30], lui: Some([10, 20, 30]), headshot: false, t: 10 },
            Lieu { kill: false, moi: [70, 80, 30], lui: None, headshot: false, t: 20 },
        ]);
    }

    #[test]
    fn une_manche_une_seule_fois() {
        let mut l = Lieux { chemin: PathBuf::new(), manches: vec![] };
        let m = MancheLieux { partie: "a".into(), manche: 1, date_ms: 1, map: "Bank".into(), profil: "x".into(), operateur: "Ash".into(), attaque: Some(true), lieux: vec![] };
        assert!(l.noter(m.clone()) && !l.noter(m.clone()) && l.noter(MancheLieux { manche: 2, ..m }));
    }
}
