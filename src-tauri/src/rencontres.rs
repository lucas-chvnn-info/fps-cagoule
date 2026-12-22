// Joueurs croisés dans Rainbow Six Siege : historique local (rencontres.json) tiré des replays.
// Pour chaque partie : le compte qui joue (tu peux en avoir plusieurs) et chaque autre joueur, avec ou contre toi.
// Sert à « Contre 3× · Avec 1× » et aux groupes (joueurs souvent dans la même équipe) de la fenêtre des dégâts.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// Au-delà, les plus vieilles parties sont oubliées (~300 Ko de JSON)
const MAX_PARTIES: usize = 3000;

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct JoueurVu {
    /// Profil Ubisoft (ou « pseudo:… » si le replay ne le donne pas)
    pub profil: String,
    pub pseudo: String,
    /// Dans l'équipe du compte qui joue
    pub avec: bool,
}

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct PartieVue {
    /// Dossier du match dans « MatchReplay »
    pub partie: String,
    pub date_ms: u64,
    /// Compte qui joue : profil et pseudo
    pub moi: String,
    pub moi_pseudo: String,
    pub joueurs: Vec<JoueurVu>,
    #[serde(default)]
    pub map: Option<String>,
    /// Ton résultat (parties vues depuis la version 0.30 : les anciennes relues n'ont que les joueurs)
    #[serde(default)]
    pub resultat: Option<Resultat>,
}

#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
pub struct Resultat {
    pub manches: u32,
    pub nous: u32,
    pub eux: u32,
    pub kills: u32,
    pub morts: u32,
    pub assists: u32,
    pub degats: u32,
    pub score: Option<u32>,
    /// Opérateurs joués, dans l'ordre des manches
    pub operateurs: Vec<String>,
    /// Partie relue après coup : seulement le score final (dernier replay), pas les K/D/A ni les dégâts
    #[serde(default)]
    pub partiel: bool,
    /// Tes manches une par une (parties suivies depuis la version 0.33)
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub detail: Vec<MancheJouee>,
}

/// Une de tes manches : sert aux stats par opérateur et par camp
#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
pub struct MancheJouee {
    pub op: String,
    pub kills: u32,
    pub mort: bool,
    pub gagnee: Option<bool>,
    pub attaque: Option<bool>,
}

#[derive(Serialize, Clone, Default, Debug, PartialEq)]
pub struct AutreCompte {
    pub pseudo: String,
    pub avec: u32,
    pub contre: u32,
}

/// Ce qu'on sait d'un joueur du lobby, hors partie en cours
#[derive(Serialize, Clone, Default, Debug, PartialEq)]
pub struct Resume {
    /// Parties avec / contre lui sur le compte qui joue
    pub avec: u32,
    pub contre: u32,
    /// Et sur tes autres comptes
    pub autres_comptes: Vec<AutreCompte>,
    /// Autres joueurs du lobby déjà vus dans la même équipe que lui : profil → nombre de parties
    pub ensemble: HashMap<String, u32>,
}

pub struct Rencontres {
    chemin: PathBuf,
    pub parties: Vec<PartieVue>,
}

pub fn cle(profil: &str, pseudo: &str) -> String {
    if profil.is_empty() {
        format!("pseudo:{}", pseudo.to_lowercase())
    } else {
        profil.to_lowercase()
    }
}

impl Rencontres {
    pub fn ouvrir(dossier: &Path) -> Self {
        let chemin = dossier.join("rencontres.json");
        let parties = std::fs::read_to_string(&chemin).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        Rencontres { chemin, parties }
    }

    /// Ajoute les joueurs d'une manche à sa partie (les remplaçants arrivés en cours de partie aussi). Vrai si changé.
    pub fn noter(&mut self, partie: &str, date_ms: u64, m: &crate::replays_r6::Manche) -> bool {
        let Some(moi) = m.moi.as_ref().and_then(|n| m.joueurs.iter().find(|j| &j.pseudo == n)) else { return false };
        let mien = cle(&moi.profil, &moi.pseudo);
        let joueurs: Vec<JoueurVu> = m
            .joueurs
            .iter()
            .filter(|j| j.pseudo != moi.pseudo && !j.pseudo.is_empty())
            .map(|j| JoueurVu { profil: cle(&j.profil, &j.pseudo), pseudo: j.pseudo.clone(), avec: j.equipe == moi.equipe })
            .collect();
        let pos = match self.parties.iter().position(|p| p.partie == partie) {
            Some(i) => i,
            None => {
                self.parties.push(PartieVue { partie: partie.into(), date_ms, moi: mien, moi_pseudo: moi.pseudo.clone(), joueurs: vec![], map: m.map.clone(), resultat: None });
                if self.parties.len() > MAX_PARTIES {
                    self.parties.sort_by_key(|p| p.date_ms);
                    self.parties.drain(..self.parties.len() - MAX_PARTIES);
                }
                self.parties.iter().position(|p| p.partie == partie).unwrap_or(0)
            }
        };
        let p = &mut self.parties[pos];
        let mut change = p.joueurs.is_empty();
        if p.map.is_none() && m.map.is_some() {
            p.map = m.map.clone();
            change = true;
        }
        for j in joueurs {
            if !p.joueurs.iter().any(|x| x.profil == j.profil) {
                p.joueurs.push(j);
                change = true;
            }
        }
        change
    }

    /// Ajoute une manche au résultat de la partie (manches lues dans l'ordre ; une manche déjà comptée est ignorée)
    pub fn noter_manche(&mut self, partie: &str, b: &crate::degats_r6::Bilan) {
        let Some(p) = self.parties.iter_mut().find(|p| p.partie == partie) else { return };
        let Some(moi) = b.joueurs.iter().find(|j| Some(&j.pseudo) == b.moi.as_ref()) else { return };
        let r = p.resultat.get_or_insert_with(Resultat::default);
        if r.partiel {
            *r = Resultat::default();
        }
        if b.manche <= r.manches {
            return;
        }
        r.manches = b.manche;
        (r.nous, r.eux) = (b.nous, b.eux);
        r.morts += u32::from(moi.mort);
        r.degats += moi.inflige;
        match moi.partie {
            Some(c) => (r.kills, r.assists, r.score) = (c.kills, c.assists, Some(c.score)),
            None => {
                r.kills += moi.kills;
                r.assists += moi.assists;
            }
        }
        r.operateurs.push(moi.operateur.clone().unwrap_or_default());
        r.detail.push(MancheJouee { op: moi.operateur.clone().unwrap_or_default(), kills: moi.kills, mort: moi.mort, gagnee: b.gagnee, attaque: b.attaque });
    }

    /// Score final d'une partie relue après coup, d'après l'en-tête de son dernier replay
    pub fn noter_score_final(&mut self, partie: &str, m: &crate::replays_r6::Manche) -> bool {
        let Some(p) = self.parties.iter_mut().find(|p| p.partie == partie) else { return false };
        let Some(i) = m.mon_equipe_entete.map(|e| e as usize & 1) else { return false };
        if p.resultat.is_some() {
            return false;
        }
        p.resultat = Some(Resultat { manches: m.manche, nous: m.scores[i], eux: m.scores[1 - i], partiel: true, ..Default::default() });
        if p.map.is_none() {
            p.map = m.map.clone();
        }
        true
    }

    pub fn sauver(&self) {
        if let Ok(texte) = serde_json::to_string(&self.parties) {
            let tmp = self.chemin.with_extension("tmp");
            if std::fs::write(&tmp, texte).is_ok() {
                let _ = std::fs::rename(&tmp, &self.chemin);
            }
        }
    }

    /// Ce qu'on sait de chaque joueur du lobby (`profils`), hors partie en cours, vu du compte `mien`
    pub fn resume(&self, partie_actuelle: &str, mien: &str, profils: &[String]) -> HashMap<String, Resume> {
        let mut out: HashMap<String, Resume> = profils.iter().map(|p| (p.clone(), Resume::default())).collect();
        for partie in self.parties.iter().filter(|p| p.partie != partie_actuelle) {
            // Équipe de chaque joueur dans cette partie : true = celle du compte qui jouait (lui compris)
            let cote = |profil: &str| -> Option<bool> {
                if profil == partie.moi {
                    Some(true)
                } else {
                    partie.joueurs.iter().find(|j| j.profil == profil).map(|j| j.avec)
                }
            };
            for p in profils {
                let Some(c) = cote(p) else { continue };
                let r = out.get_mut(p).unwrap();
                if p != mien {
                    if partie.moi == mien {
                        if c {
                            r.avec += 1;
                        } else {
                            r.contre += 1;
                        }
                    } else if partie.moi != *p {
                        let autre = match r.autres_comptes.iter_mut().find(|a| a.pseudo == partie.moi_pseudo) {
                            Some(a) => a,
                            None => {
                                r.autres_comptes.push(AutreCompte { pseudo: partie.moi_pseudo.clone(), avec: 0, contre: 0 });
                                r.autres_comptes.last_mut().unwrap()
                            }
                        };
                        if c {
                            autre.avec += 1;
                        } else {
                            autre.contre += 1;
                        }
                    }
                }
                for q in profils.iter().filter(|q| *q != p) {
                    if cote(q) == Some(c) {
                        *r.ensemble.entry(q.clone()).or_default() += 1;
                    }
                }
            }
        }
        out
    }
}

/// Un de tes comptes R6 (celui qui enregistrait les replays)
#[derive(Serialize, Clone, Debug)]
pub struct Compte {
    pub profil: String,
    pub pseudo: String,
    pub parties: u32,
    pub derniere_ms: u64,
}

impl Rencontres {
    /// Tes comptes, le plus récemment joué d'abord
    pub fn comptes(&self) -> Vec<Compte> {
        let mut out: Vec<Compte> = Vec::new();
        for p in &self.parties {
            match out.iter_mut().find(|c| c.profil == p.moi) {
                Some(c) => {
                    c.parties += 1;
                    if p.date_ms >= c.derniere_ms {
                        (c.derniere_ms, c.pseudo) = (p.date_ms, p.moi_pseudo.clone());
                    }
                }
                None => out.push(Compte { profil: p.moi.clone(), pseudo: p.moi_pseudo.clone(), parties: 1, derniere_ms: p.date_ms }),
            }
        }
        out.sort_by_key(|c| std::cmp::Reverse(c.derniere_ms));
        out
    }

    /// Parties d'un profil : les tiennes (si c'est un de tes comptes) ou celles où tu l'as croisé, les plus récentes d'abord
    pub fn parties_de(&self, profil: &str, max: usize) -> Vec<PartieVue> {
        let profil = profil.to_lowercase();
        let mut l: Vec<PartieVue> = self.parties.iter().filter(|p| p.moi == profil || p.joueurs.iter().any(|j| j.profil == profil)).cloned().collect();
        l.sort_by_key(|p| std::cmp::Reverse(p.date_ms));
        l.truncate(max);
        l
    }
}

/// Un coéquipier avec qui tu as joué plusieurs fois (tous tes comptes confondus)
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Duo {
    pub profil: String,
    pub pseudo: String,
    /// Parties ensemble, et celles dont on connaît le score
    pub parties: u32,
    pub jouees: u32,
    pub victoires: u32,
    /// Tes kills / morts avec lui (parties suivies en entier)
    pub kills: u32,
    pub morts: u32,
    pub derniere_ms: u64,
}

/// Tes duos et, pour comparer, ton taux de victoire sur toutes tes parties
#[derive(Serialize, Clone, Debug, Default)]
pub struct Duos {
    pub duos: Vec<Duo>,
    pub jouees: u32,
    pub victoires: u32,
}

impl Rencontres {
    /// Coéquipiers vus au moins `min` fois avec un score connu, le meilleur taux de victoire d'abord
    pub fn duos(&self, min: u32) -> Duos {
        let mes_comptes: std::collections::HashSet<&str> = self.parties.iter().map(|p| p.moi.as_str()).collect();
        let mut out = Duos::default();
        let mut tous: HashMap<&str, Duo> = HashMap::new();
        for partie in &self.parties {
            let r = partie.resultat.as_ref();
            let gagnee = r.is_some_and(|r| r.nous > r.eux);
            if r.is_some() {
                out.jouees += 1;
                out.victoires += gagnee as u32;
            }
            for j in partie.joueurs.iter().filter(|j| j.avec && !mes_comptes.contains(j.profil.as_str())) {
                let d = tous.entry(j.profil.as_str()).or_insert_with(|| Duo {
                    profil: j.profil.clone(),
                    pseudo: j.pseudo.clone(),
                    parties: 0,
                    jouees: 0,
                    victoires: 0,
                    kills: 0,
                    morts: 0,
                    derniere_ms: 0,
                });
                d.parties += 1;
                if partie.date_ms >= d.derniere_ms {
                    (d.derniere_ms, d.pseudo) = (partie.date_ms, j.pseudo.clone());
                }
                if let Some(r) = r {
                    d.jouees += 1;
                    d.victoires += gagnee as u32;
                    if !r.partiel {
                        d.kills += r.kills;
                        d.morts += r.morts;
                    }
                }
            }
        }
        let taux = |d: &Duo| d.victoires as f64 / d.jouees.max(1) as f64;
        out.duos = tous.into_values().filter(|d| d.jouees >= min).collect();
        out.duos.sort_by(|a, b| taux(b).total_cmp(&taux(a)).then(b.jouees.cmp(&a.jouees)));
        out
    }
}

/// Tes chiffres sur une map, un opérateur ou un camp
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Ligne {
    pub nom: String,
    /// Parties (maps) ou manches (opérateurs, camps) jouées, celles dont on connaît l'issue, et les gagnées
    pub jouees: u32,
    pub connues: u32,
    pub gagnees: u32,
    /// Kills et morts, et sur combien de manches ils portent
    pub kills: u32,
    pub morts: u32,
    pub manches: u32,
}

/// Tes stats d'après les parties suivies par l'app, pour un compte
#[derive(Serialize, Clone, Debug, Default)]
pub struct BilanCompte {
    pub maps: Vec<Ligne>,
    pub operateurs: Vec<Ligne>,
    pub attaque: Ligne,
    pub defense: Ligne,
    /// Issue des dernières parties, de la plus ancienne à la plus récente
    pub forme: Vec<bool>,
    pub parties: u32,
}

impl Rencontres {
    pub fn bilan_compte(&self, profil: &str) -> BilanCompte {
        let profil = profil.to_lowercase();
        let mut parties: Vec<&PartieVue> = self.parties.iter().filter(|p| p.moi == profil && p.resultat.is_some()).collect();
        parties.sort_by_key(|p| p.date_ms);
        let (mut maps, mut ops): (HashMap<String, Ligne>, HashMap<String, Ligne>) = Default::default();
        let mut out = BilanCompte { parties: parties.len() as u32, ..Default::default() };
        for p in parties {
            let r = p.resultat.as_ref().unwrap();
            // Égalité (partie quittée ou replay manquant) : l'issue n'est pas connue
            let issue = (r.nous != r.eux).then_some(r.nous > r.eux);
            out.forme.extend(issue);
            if let Some(map) = &p.map {
                let l = maps.entry(map.clone()).or_default();
                l.jouees += 1;
                l.connues += u32::from(issue.is_some());
                l.gagnees += u32::from(issue == Some(true));
                if !r.partiel {
                    (l.kills, l.morts, l.manches) = (l.kills + r.kills, l.morts + r.morts, l.manches + r.operateurs.len() as u32);
                }
            }
            for (i, op) in r.operateurs.iter().enumerate() {
                // Le détail des manches n'existe que pour les parties suivies depuis la 0.33
                let d = r.detail.get(i).filter(|d| &d.op == op && r.detail.len() == r.operateurs.len());
                let ajouter = |l: &mut Ligne| {
                    l.jouees += 1;
                    if let Some(d) = d {
                        l.manches += 1;
                        l.kills += d.kills;
                        l.morts += u32::from(d.mort);
                        l.connues += u32::from(d.gagnee.is_some());
                        l.gagnees += u32::from(d.gagnee == Some(true));
                    }
                };
                if !op.is_empty() {
                    ajouter(ops.entry(op.clone()).or_default());
                }
                match d.and_then(|d| d.attaque) {
                    Some(true) => ajouter(&mut out.attaque),
                    Some(false) => ajouter(&mut out.defense),
                    None => {}
                }
            }
        }
        let ranger = |m: HashMap<String, Ligne>| {
            let mut l: Vec<Ligne> = m.into_iter().map(|(nom, l)| Ligne { nom, ..l }).collect();
            l.sort_by(|a, b| b.jouees.cmp(&a.jouees).then(a.nom.cmp(&b.nom)));
            l
        };
        (out.maps, out.operateurs) = (ranger(maps), ranger(ops));
        let trop = out.forme.len().saturating_sub(20);
        out.forme.drain(..trop);
        out
    }

    /// Tes parties suivies depuis `depuis_ms`, la plus récente d'abord (bilan de la session à l'accueil)
    pub fn parties_depuis(&self, depuis_ms: u64) -> Vec<PartieVue> {
        let mut l: Vec<PartieVue> = self.parties.iter().filter(|p| p.date_ms >= depuis_ms && p.resultat.is_some()).cloned().collect();
        l.sort_by_key(|p| std::cmp::Reverse(p.date_ms));
        l.truncate(40);
        l
    }
}

/// Parties des dossiers « MatchReplay » à relire : pas encore dans l'historique, ou sans résultat.
/// (dossier du match, premier replay, dernier replay, date, déjà connue)
pub fn parties_a_relire(dossiers: &[PathBuf], connues: &Rencontres) -> Vec<(String, PathBuf, PathBuf, u64, bool)> {
    let mut out = Vec::new();
    for d in dossiers {
        let Ok(liste) = std::fs::read_dir(d) else { continue };
        for partie in liste.flatten().filter(|e| e.path().is_dir()) {
            let nom = partie.file_name().to_string_lossy().to_string();
            let connue = connues.parties.iter().find(|p| p.partie == nom);
            if connue.is_some_and(|p| p.resultat.is_some()) {
                continue;
            }
            let Ok(fichiers) = std::fs::read_dir(partie.path()) else { continue };
            let mut recs: Vec<PathBuf> = fichiers.flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("rec"))).collect();
            recs.sort();
            let (Some(premier), Some(dernier)) = (recs.first().cloned(), recs.last().cloned()) else { continue };
            // Partie peut-être encore en cours : ses manches seront lues en direct
            let recente = std::fs::metadata(&dernier).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|d| d.as_secs() < 30 * 60);
            if recente {
                continue;
            }
            let date = std::fs::metadata(&premier)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_millis() as u64);
            out.push((nom, premier, dernier, date, connue.is_some()));
        }
    }
    out.sort_by_key(|x| x.3);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn partie(nom: &str, moi: &str, joueurs: &[(&str, bool)]) -> PartieVue {
        PartieVue {
            partie: nom.into(),
            date_ms: 0,
            moi: moi.into(),
            moi_pseudo: moi.to_uppercase(),
            joueurs: joueurs.iter().map(|(p, a)| JoueurVu { profil: (*p).into(), pseudo: p.to_uppercase(), avec: *a }).collect(),
            map: None,
            resultat: None,
        }
    }

    #[test]
    fn avec_contre_et_autres_comptes() {
        let r = Rencontres {
            chemin: PathBuf::new(),
            parties: vec![
                partie("m1", "moi", &[("kalls", true), ("x", false), ("y", false)]),
                partie("m2", "moi", &[("kalls", true), ("x", true)]),
                partie("m3", "luc4s", &[("x", false), ("y", false)]),
                partie("actuelle", "moi", &[("x", false), ("y", false)]),
            ],
        };
        let lobby = vec!["moi".to_string(), "kalls".into(), "x".into(), "y".into()];
        let s = r.resume("actuelle", "moi", &lobby);
        assert_eq!((s["x"].avec, s["x"].contre), (1, 1));
        assert_eq!(s["x"].autres_comptes, vec![AutreCompte { pseudo: "LUC4S".into(), avec: 0, contre: 1 }]);
        assert_eq!((s["kalls"].avec, s["kalls"].contre), (2, 0));
        // Ensemble : x et y dans la même équipe en m1 et m3 ; kalls avec moi en m1 et m2
        assert_eq!(s["x"].ensemble.get("y"), Some(&2));
        assert_eq!(s["kalls"].ensemble.get("moi"), Some(&2));
        assert_eq!(s["moi"].avec + s["moi"].contre, 0);
    }

    #[test]
    fn duos() {
        let score = |nous, eux, partiel| Some(Resultat { nous, eux, kills: 5, morts: 2, partiel, ..Default::default() });
        let mut parties = vec![
            partie("m1", "moi", &[("kalls", true), ("x", false)]),
            partie("m2", "moi", &[("kalls", true), ("luc4s", true)]),
            partie("m3", "luc4s", &[("kalls", true)]),
            partie("m4", "moi", &[("kalls", true), ("z", true)]),
        ];
        parties[0].resultat = score(4, 2, false);
        parties[1].resultat = score(1, 4, false);
        parties[2].resultat = score(4, 3, true);
        let r = Rencontres { chemin: PathBuf::new(), parties };
        let d = r.duos(3);
        // Mon autre compte (luc4s) n'est pas un duo ; z n'a pas assez de parties ; m4 sans score
        assert_eq!(d.duos.len(), 1);
        let k = &d.duos[0];
        assert_eq!((k.parties, k.jouees, k.victoires, k.kills, k.morts), (4, 3, 2, 10, 4));
        assert_eq!((d.jouees, d.victoires), (3, 2));
    }

    #[test]
    fn bilan_par_map_et_operateur() {
        let manche = |op: &str, kills, mort, gagnee, attaque| MancheJouee { op: op.into(), kills, mort, gagnee: Some(gagnee), attaque: Some(attaque) };
        let mut parties = vec![partie("m1", "moi", &[]), partie("m2", "moi", &[]), partie("m3", "autre", &[]), partie("m4", "moi", &[])];
        for (i, p) in parties.iter_mut().enumerate() {
            p.date_ms = i as u64;
            p.map = Some("Border".into());
        }
        parties[0].resultat = Some(Resultat { nous: 1, eux: 1, kills: 3, morts: 1, operateurs: vec!["Ash".into(), "Doc".into()], detail: vec![manche("Ash", 2, false, true, true), manche("Doc", 1, true, false, false)], ..Default::default() });
        // Partie d'avant la 0.33 : opérateurs sans détail
        parties[1].resultat = Some(Resultat { nous: 4, eux: 1, kills: 5, morts: 2, operateurs: vec!["Ash".into()], ..Default::default() });
        parties[2].resultat = Some(Resultat { nous: 4, eux: 0, ..Default::default() });
        parties[3].resultat = Some(Resultat { nous: 2, eux: 4, partiel: true, ..Default::default() });
        let r = Rencontres { chemin: PathBuf::new(), parties };
        let b = r.bilan_compte("MOI");
        assert_eq!((b.parties, b.forme.clone()), (3, vec![true, false]));
        assert_eq!(b.maps, vec![Ligne { nom: "Border".into(), jouees: 3, connues: 2, gagnees: 1, kills: 8, morts: 3, manches: 3 }]);
        assert_eq!(b.operateurs[0], Ligne { nom: "Ash".into(), jouees: 2, connues: 1, gagnees: 1, kills: 2, morts: 0, manches: 1 });
        assert_eq!((b.attaque.jouees, b.defense.jouees, b.defense.morts), (1, 1, 1));
        assert_eq!(r.parties_depuis(2).len(), 2);
    }
}
