// Programmes de fond mis en retrait pendant une partie, et ce qu'il faut leur rendre à la fin.
// La liste est aussi gardée dans un fichier : si l'app est tuée en pleine partie, ils sont remis comme avant à son prochain lancement.

use crate::systeme;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
pub struct Retrait {
    pub pid: u32,
    /// Heure de lancement du programme : Windows redonne les numéros des programmes fermés à d'autres
    depart: u64,
    /// Priorité d'avant
    pub classe: Option<u32>,
    /// Passé en mode efficacité
    economie: bool,
    /// Priorités d'avant sur le disque et en mémoire
    place: Option<(u32, u32)>,
    /// Limité à quelques cœurs
    pub cantonne: bool,
}

/// `vocal` : appli d'appel, qui garde sa vitesse. Rien si le programme n'a pas pu être touché.
pub fn mettre(pid: u32, vocal: bool, coeurs: &[u32]) -> Option<Retrait> {
    let r = Retrait {
        pid,
        depart: systeme::depart(pid)?,
        economie: !vocal && systeme::economiser(pid),
        place: systeme::ceder_place(pid),
        cantonne: !coeurs.is_empty() && systeme::cantonner(pid, coeurs),
        classe: systeme::priorite_basse(pid),
    };
    (r.economie || r.place.is_some() || r.cantonne || r.classe.is_some()).then_some(r)
}

/// Windows transmet la lenteur : un programme ouvert par un programme en retrait y est dès sa naissance. Ce qu'il faudra lui rendre,
/// ou rien s'il a déjà fait son propre choix.
fn herite(pid: u32, parent: &Retrait, coeurs: &[u32]) -> Option<Retrait> {
    // Plus vieux que son parent : c'est un autre programme, qui avait ce numéro avant
    let depart = systeme::depart(pid).filter(|d| *d >= parent.depart)?;
    let r = Retrait {
        pid,
        depart,
        classe: parent.classe.filter(|_| systeme::en_priorite_basse(pid)),
        economie: false,
        place: parent.place.filter(|p| systeme::place(pid) == Some((p.0.min(1), p.1.min(2)))),
        cantonne: parent.cantonne && systeme::est_cantonne(pid, coeurs),
    };
    (r.classe.is_some() || r.place.is_some() || r.cantonne).then_some(r)
}

/// Comme `mettre`, pour un programme ouvert pendant la partie
pub fn mettre_enfant(pid: u32, vocal: bool, coeurs: &[u32], parent: Option<&Retrait>) -> Option<Retrait> {
    let recu = parent.and_then(|p| herite(pid, p, coeurs));
    match (mettre(pid, vocal, coeurs), recu) {
        (Some(m), Some(h)) => Some(Retrait { classe: m.classe.or(h.classe), place: m.place.or(h.place), cantonne: m.cantonne || h.cantonne, ..m }),
        (m, h) => m.or(h),
    }
}

/// Un programme que l'utilisateur n'a pas mis dans la liste n'a pas à être lent à cause de celui qui l'a ouvert
pub fn liberer(pid: u32, parent: &Retrait, coeurs: &[u32]) -> bool {
    herite(pid, parent, coeurs).is_some_and(|r| rendre(&r))
}

/// Faux si le programme a été fermé entre-temps
pub fn rendre(r: &Retrait) -> bool {
    if systeme::depart(r.pid) != Some(r.depart) {
        return false;
    }
    if let Some(c) = r.classe {
        systeme::remettre_priorite(r.pid, c);
    }
    if r.economie {
        systeme::ne_plus_economiser(r.pid);
    }
    if let Some(p) = r.place {
        systeme::rendre_place(r.pid, p);
    }
    if r.cantonne {
        systeme::cantonner(r.pid, &[]);
    }
    true
}

fn fichier(dossier: &Path) -> PathBuf {
    dossier.join("retrait.json")
}

/// Écriture simple : après une coupure de courant, ces programmes n'existent plus
pub fn noter(dossier: &Path, liste: &[Retrait]) {
    if let Ok(t) = serde_json::to_vec(liste) {
        let _ = std::fs::write(fichier(dossier), t);
    }
}

pub fn oublier(dossier: &Path) {
    let _ = std::fs::remove_file(fichier(dossier));
}

/// Au lancement de l'app : ce qu'une partie interrompue a laissé en retrait. Renvoie le nombre de programmes remis comme avant.
pub fn reprendre(dossier: &Path) -> usize {
    let Ok(t) = std::fs::read(fichier(dossier)) else { return 0 };
    let n = serde_json::from_slice::<Vec<Retrait>>(&t).unwrap_or_default().iter().filter(|r| rendre(r)).count();
    oublier(dossier);
    n
}
