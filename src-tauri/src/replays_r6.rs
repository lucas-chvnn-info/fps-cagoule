// Lecture des replays de Rainbow Six Siege (fichiers .rec du « Match Replay », un par manche) : map, joueurs,
// opérateurs et killfeed. Format repris de r6-dissect (licence MIT, Benjamin Ryan), limité à ce qu'il faut
// pour les clips, et sans jamais planter sur un opérateur ou une map d'une nouvelle saison : ils restent « inconnus ».

use serde::Serialize;
use std::io::Read;

/// Opérateurs connus : (identifiant dans les replays, nom, attaque ?). Repris de r6-dissect (licence MIT, Benjamin Ryan).
pub const OPERATEURS: &[(u64, &str, Option<bool>)] = &[
    (104189664390, "Ace", Some(true)),
    (104189662071, "Alibi", Some(false)),
    (104189663607, "Amaru", Some(true)),
    (104189664704, "Aruni", Some(false)),
    (92270642656, "Ash", Some(true)),
    (378305069945, "Azami", Some(false)),
    (92270642526, "Bandit", Some(false)),
    (92270642136, "Blackbeard", Some(true)),
    (92270642539, "Blitz", Some(true)),
    (288200866821, "Brava", Some(true)),
    (92270642474, "Buck", Some(true)),
    (92270644215, "Capitão", Some(true)),
    (92270642682, "Castle", Some(false)),
    (92270644241, "Caveira", Some(false)),
    (104189662280, "Clash", Some(false)),
    (374667787816, "Deimos", Some(true)),
    (374667787937, "Denari", Some(false)),
    (92270644007, "Doc", Some(false)),
    (92270644267, "Dokkaebi", Some(true)),
    (92270642214, "Echo", Some(false)),
    (92270644163, "Ela", Some(false)),
    (288200867339, "Fenrir", Some(false)),
    (104189661965, "Finka", Some(true)),
    (328397386974, "Flores", Some(true)),
    (92270642500, "Frost", Some(false)),
    (92270642032, "Fuze", Some(true)),
    (92270642084, "Glaz", Some(true)),
    (104189663698, "Goyo", Some(false)),
    (174977508808, "Gridlock", Some(true)),
    (374667788042, "Grim", Some(true)),
    (92270642240, "Hibana", Some(true)),
    (92270642578, "IQ", Some(true)),
    (104189664038, "Iana", Some(true)),
    (92270644345, "Jackal", Some(true)),
    (92270642604, "Jäger", Some(false)),
    (161289666230, "Kaid", Some(false)),
    (104189663920, "Kali", Some(true)),
    (92270641980, "Kapkan", Some(false)),
    (92270642266, "Lesion", Some(false)),
    (104189661861, "Lion", Some(true)),
    (104189662175, "Maestro", Some(false)),
    (104189662384, "Maverick", Some(true)),
    (104189664273, "Melusi", Some(false)),
    (92270644319, "Mira", Some(false)),
    (92270644033, "Montagne", Some(true)),
    (174977508820, "Mozzie", Some(false)),
    (92270642318, "Mute", Some(false)),
    (104189663024, "Nøkk", Some(true)),
    (161289666248, "Nomad", Some(true)),
    (104189664155, "Oryx", Some(false)),
    (288200867444, "Osa", Some(true)),
    (92270642708, "Pulse", Some(false)),
    (395943091136, "Ram", Some(true)),
    (386098331923, "Rauora", Some(true)),
    (359656345734, "Recrue", None),
    (92270644059, "Rook", Some(false)),
    (384797789346, "Sens", Some(true)),
    (409899350403, "Sentry", Some(false)),
    (386098331713, "Skopos", Some(false)),
    (92270642344, "Sledge", Some(true)),
    (92270642396, "Smoke", Some(false)),
    (391752120891, "Solis", Some(false)),
    (409899350463, "Striker", Some(true)),
    (291437347686, "Tachanka", Some(false)),
    (92270642422, "Thatcher", Some(true)),
    (92270642760, "Thermite", Some(true)),
    (373711624351, "Thorn", Some(false)),
    (288200867351, "Thunderbird", Some(false)),
    (288200867549, "Tubarão", Some(false)),
    (92270644111, "Twitch", Some(true)),
    (92270642188, "Valkyrie", Some(false)),
    (92270644293, "Vigil", Some(false)),
    (104189663803, "Wamai", Some(false)),
    (104189662920, "Warden", Some(false)),
    (92270642292, "Ying", Some(true)),
    (291191151607, "Zero", Some(true)),
    (92270644189, "Zofia", Some(true)),
    // Y11 : vus dans les replays de l'utilisateur (nom lu dans l'en-tête, côté vérifié sur 226 manches)
    (444310693746, "Solid Snake", Some(true)),
    (456757346397, "Noor", Some(false)),
];

/// Maps connues : (worldid, nom)
pub const MAPS: &[(u64, &str)] = &[
    (837214085, "Clubhouse"),
    (1378191338, "Kafe"),
    (1460220617, "Kanal"),
    (1767965020, "Yacht"),
    (2609218856, "Presidential Plane"),
    (2609221242, "Consulate"),
    (2697268122, "Bartlett"),
    (42090092951, "Coastline"),
    (53627213396, "Tower"),
    (88107330328, "Villa"),
    (126196841359, "Fortress"),
    (127951053400, "Hereford"),
    (199824623654, "Theme Park"),
    (231702797556, "Oregon"),
    (237873412352, "House"),
    (259816839773, "Chalet"),
    (270063334510, "Stadium Bravo"),
    (276279025182, "Skyscraper"),
    (305979357167, "Border"),
    (329867321446, "Favela"),
    (355496559878, "Bank"),
    (362605108559, "Outback"),
    (365284490964, "Emerald Plains"),
    (378595635123, "Nighthaven Labs"),
    (379218689149, "Consulate"),
    (388073319671, "Lair"),
    (405306299908, "Stadium"),
    (407193663917, "Clubhouse"),
    (407558616688, "Chalet"),
    (407987100456, "Border"),
    (413779563590, "Bank"),
    (413845419788, "Kafe"),
    (417890697769, "Lair"),
    (418119057546, "Nighthaven Labs"),
    (418126004176, "Consulate"),
    // Y11S3 : vu dans un replay de quick match (« Littoral » en français)
    (436375283234, "Coastline"),
    // Y11 : reconnues par les zones d'apparition des attaquants écrites dans les replays
    (434715462383, "Oregon"),
    (441408792952, "Kanal"),
    // Y11 : identifiées par l'utilisateur d'après les zones d'apparition (Fountain/Ruins, Garden Ruins/Poolside,
    // Fuel Pumps, Helipad/Tower)
    (409325881472, "Villa"),
    // Prise pour Coastline au départ : le tableau des scores et les noms de salles (Open Lobby, Mezzanine, Cash
    // Counting, Vault…) disent Calypso Casino
    (419965653950, "Calypso Casino"),
    (441825219764, "Outback"),
    (423767322185, "Skyscraper"),
    // Salles lues dans les replays (Commander's Office, 2F Dormitory, Games Room) et apparition Main Gate
    (398899676157, "Fortress"),
];

/// Versions du jeu (« code » de l'en-tête) à partir desquelles le format change
const Y9S1_UPDATE3: u64 = 8_211_379;
const Y9S3: u64 = 8_506_016;

const ZSTD: [u8; 4] = [0x28, 0xB5, 0x2F, 0xFD];
const SEPARATEUR: [u8; 7] = [0; 7];
const JOUEUR: &[u8] = &[0x22, 0x07, 0x94, 0x9B, 0xDC];
const CHANGEMENT_OPERATEUR: &[u8] = &[0x22, 0xA9, 0x26, 0x0B, 0xE4];
const CHRONO: &[u8] = &[0x1F, 0x07, 0xEF, 0xC9];
const KILLFEED: &[u8] = &[0x59, 0x34, 0xE5, 0x8B, 0x04];
const INDICE_KILL: [u8; 5] = [0x22, 0xD9, 0x13, 0x3C, 0xBA];

pub fn nom_operateur(id: u64) -> Option<&'static str> {
    OPERATEURS.iter().find(|(i, _, _)| *i == id).map(|(_, n, _)| *n)
}

/// « SOLID SNAKE » → « Solid Snake », « CAPITÃO » → « Capitão » (vide → rien)
pub fn nom_lisible(texte: &str) -> Option<String> {
    let mots: Vec<String> = texte
        .split_whitespace()
        .map(|m| {
            let mut c = m.chars();
            c.next().map_or(String::new(), |p| p.to_uppercase().chain(c.flat_map(char::to_lowercase)).collect())
        })
        .collect();
    (!mots.is_empty()).then(|| mots.join(" "))
}

pub fn nom_map(id: u64) -> Option<&'static str> {
    MAPS.iter().find(|(i, _)| *i == id).map(|(_, n)| *n)
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Joueur {
    pub pseudo: String,
    /// 0 ou 1
    pub equipe: u8,
    /// Identifiant de l'opérateur dans le replay (0 = pas encore choisi)
    pub operateur_id: u64,
    pub operateur: Option<String>,
    /// Identifiant Ubisoft du profil (sert à reconnaître le joueur qui enregistre)
    pub profil: String,
    #[serde(skip)]
    id_entete: u64,
    #[serde(skip)]
    id_dissect: Vec<u8>,
    #[serde(skip)]
    id_ui: u64,
    /// Nom de l'opérateur écrit dans l'en-tête (« KAID », « SOLID SNAKE ») : secours pour un opérateur
    /// d'une nouvelle saison absent de la liste
    #[serde(skip)]
    role_entete: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Kill {
    /// Joueur crédité du kill (celui qui a mis à terre, si la victime a été achevée ensuite)
    pub tueur: String,
    pub victime: String,
    pub headshot: bool,
    /// Secondes restantes au chrono de la manche au moment de la mort
    pub chrono: u32,
    /// Chrono de la mise à terre (KO) quand la victime a d'abord été mise à terre
    pub ko: Option<u32>,
    /// Secondes de jeu écoulées au moment de la mort (et de la mise à terre) : contrairement au chrono,
    /// elles ne repartent pas de 0:45 quand le désamorceur est posé
    pub ecoule: u32,
    pub ko_ecoule: Option<u32>,
}

/// Moment de la manche à marquer sur la vidéo
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Evenement {
    pub chrono: u32,
    /// Secondes de jeu écoulées
    pub ecoule: u32,
    /// « kill », « ko » ou « mort »
    pub genre: &'static str,
    /// Victime (kill, KO) ou tueur (mort)
    pub detail: String,
    pub headshot: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct Manche {
    pub version: String,
    pub code: u64,
    pub map_id: u64,
    pub map: Option<String>,
    pub manche: u32,
    /// Pseudo du joueur qui a enregistré le replay (toi)
    pub moi: Option<String>,
    pub joueurs: Vec<Joueur>,
    pub kills: Vec<Kill>,
    /// Chrono à la fin de l'enregistrement de la manche
    pub chrono_fin: u32,
    /// Secondes de jeu écoulées à la fin de l'enregistrement
    pub ecoule_fin: u32,
    /// Fin de la manche (ms depuis 1970, horloge du PC), écrite dans l'en-tête du replay ; 0 si absente
    pub fin_ms: u64,
    /// Manches gagnées par les équipes 0 et 1 de l'en-tête, avant et après cette manche
    pub scores_avant: [u32; 2],
    pub scores: [u32; 2],
    /// Équipe (numéro de l'en-tête) du joueur qui enregistre
    pub mon_equipe_entete: Option<u8>,
}

impl Manche {
    /// Kills du joueur qui enregistre, dans l'ordre
    pub fn mes_kills(&self) -> Vec<&Kill> {
        let Some(moi) = &self.moi else { return vec![] };
        self.kills.iter().filter(|k| &k.tueur == moi).collect()
    }

    /// Mes KO, mes kills et ma mort, dans l'ordre de la manche
    pub fn mes_evenements(&self) -> Vec<Evenement> {
        let Some(moi) = &self.moi else { return vec![] };
        let mut e = Vec::new();
        for k in &self.kills {
            if &k.tueur == moi {
                if let Some(ko) = k.ko {
                    e.push(Evenement { chrono: ko, ecoule: k.ko_ecoule.unwrap_or(k.ecoule), genre: "ko", detail: k.victime.clone(), headshot: false });
                }
                e.push(Evenement { chrono: k.chrono, ecoule: k.ecoule, genre: "kill", detail: k.victime.clone(), headshot: k.headshot });
            } else if &k.victime == moi {
                e.push(Evenement { chrono: k.chrono, ecoule: k.ecoule, genre: "mort", detail: k.tueur.clone(), headshot: k.headshot });
            }
        }
        e.sort_by_key(|x| x.ecoule);
        e
    }

    pub fn mon_operateur(&self) -> Option<&Joueur> {
        let moi = self.moi.as_ref()?;
        self.joueurs.iter().find(|j| &j.pseudo == moi)
    }
}

/// Curseur sur les données décompressées
struct Curseur<'a> {
    b: &'a [u8],
    pos: usize,
}

impl Curseur<'_> {
    fn octets(&mut self, n: usize) -> Option<&[u8]> {
        let fin = self.pos.checked_add(n)?;
        let s = self.b.get(self.pos..fin)?;
        self.pos = fin;
        Some(s)
    }
    fn sauter(&mut self, n: usize) -> Option<()> {
        self.octets(n).map(|_| ())
    }
    fn octet(&mut self) -> Option<u8> {
        self.octets(1).map(|s| s[0])
    }
    fn texte(&mut self) -> Option<String> {
        let n = self.octet()? as usize;
        self.octets(n).map(|s| String::from_utf8_lossy(s).into_owned())
    }
    /// Entier précédé d'un octet de taille (ignoré)
    fn u32(&mut self) -> Option<u32> {
        self.sauter(1)?;
        self.octets(4).map(|s| u32::from_le_bytes(s.try_into().unwrap()))
    }
    fn u64(&mut self) -> Option<u64> {
        self.sauter(1)?;
        self.octets(8).map(|s| u64::from_le_bytes(s.try_into().unwrap()))
    }
    /// Avance juste après le prochain motif
    fn chercher(&mut self, motif: &[u8]) -> Option<()> {
        let reste = self.b.get(self.pos..)?;
        let i = reste.windows(motif.len()).position(|w| w == motif)?;
        self.pos += i + motif.len();
        Some(())
    }
    fn texte_entete(&mut self) -> Option<String> {
        let n = self.octet()? as usize;
        if self.octets(7)? != SEPARATEUR {
            return None;
        }
        self.octets(n).map(|s| String::from_utf8_lossy(s).into_owned())
    }
}

/// Décompresse les blocs zstd qui suivent l'en-tête (au plus ~`limite` octets)
fn decompresser(b: &[u8], limite: usize) -> Result<Vec<u8>, String> {
    let mut sortie = Vec::new();
    let mut pos = 0;
    while let Some(i) = b.get(pos..).filter(|_| sortie.len() < limite).and_then(|r| r.windows(4).position(|w| w == ZSTD)) {
        let debut = pos + i;
        let mut source = &b[debut..];
        let avant = source.len();
        match ruzstd::decoding::StreamingDecoder::new(&mut source) {
            Ok(mut d) => {
                let mut bloc = Vec::new();
                let lu = d.read_to_end(&mut bloc);
                drop(d);
                let consomme = avant - source.len();
                if lu.is_ok() || !bloc.is_empty() {
                    sortie.extend_from_slice(&bloc);
                }
                // Bloc illisible : on cherche le suivant juste après ce faux départ
                pos = if lu.is_ok() && consomme > 4 { debut + consomme } else { debut + 4 };
            }
            Err(_) => pos = debut + 4,
        }
    }
    if sortie.is_empty() {
        Err("Replay vide ou illisible".into())
    } else {
        Ok(sortie)
    }
}

/// Lit une manche (.rec)
pub fn lire(fichier: &[u8]) -> Result<Manche, String> {
    lire_avec_flux(fichier).map(|(m, _)| m)
}

/// Lit une manche et garde son flux décompressé (pour les dégâts)
pub fn lire_avec_flux(fichier: &[u8]) -> Result<(Manche, Vec<u8>), String> {
    lire_interne(fichier, usize::MAX)
}

/// Lit seulement le début d'une manche : map, joueurs, équipes et profils Ubisoft (pas le killfeed).
/// Quelques Mo décompressés au lieu de ~56 : pour relire vite les anciennes parties.
pub fn lire_debut(fichier: &[u8]) -> Result<Manche, String> {
    lire_interne(fichier, 3_000_000).map(|(m, _)| m)
}

/// Début d'une manche avec son flux décompressé (quelques Mo) : pour lire le lobby pendant la manche
pub fn lire_debut_avec_flux(fichier: &[u8]) -> Result<(Manche, Vec<u8>), String> {
    lire_interne(fichier, 3_000_000)
}

fn lire_interne(fichier: &[u8], limite: usize) -> Result<(Manche, Vec<u8>), String> {
    if !fichier.starts_with(b"dissect") {
        return Err("Ce n'est pas un replay de Rainbow Six Siege".into());
    }
    let mut c = Curseur { b: fichier, pos: 7 };
    // Fin du préambule : deux suites de 7 octets nuls
    let (mut nuls, mut suites) = (0, 0);
    while suites != 2 {
        if c.octet().ok_or("En-tête tronqué")? == 0 {
            if nuls != 6 {
                nuls += 1;
            } else {
                nuls = 0;
                suites += 1;
            }
        } else {
            nuls = 0;
        }
    }
    // En-tête : paires clé / valeur, les joueurs à la suite les uns des autres
    let mut proprietes: Vec<(String, String)> = Vec::new();
    let mut joueurs: Vec<Joueur> = Vec::new();
    let mut dans_joueur = false;
    loop {
        let k = c.texte_entete().ok_or("En-tête illisible")?;
        let v = c.texte_entete().ok_or("En-tête illisible")?;
        if k == "playerid" {
            dans_joueur = true;
            joueurs.push(Joueur { pseudo: String::new(), equipe: 0, operateur_id: 0, operateur: None, profil: String::new(), id_entete: v.parse().unwrap_or(0), id_dissect: vec![], id_ui: 0, role_entete: String::new() });
        } else if k == "playlistcategory" || k == "id" {
            dans_joueur = false;
        }
        match (dans_joueur, k.as_str(), joueurs.last_mut()) {
            (true, "playername", Some(j)) => j.pseudo = v.clone(),
            (true, "team", Some(j)) => j.equipe = v.parse().unwrap_or(0),
            (true, "profileid", Some(j)) => j.profil = v.clone(),
            (true, "rolename", Some(j)) => j.role_entete = v.clone(),
            _ => {}
        }
        let fin = k == "teamscore1";
        proprietes.push((k, v));
        if fin {
            // « endtime » (fin de la manche) suit parfois : lu seulement s'il est là
            let mut essai = Curseur { b: c.b, pos: c.pos };
            if let (Some(k2), Some(v2)) = (essai.texte_entete(), essai.texte_entete()) {
                if k2 == "endtime" {
                    proprietes.push((k2, v2));
                    c.pos = essai.pos;
                }
            }
            break;
        }
    }
    let prop = |k: &str| proprietes.iter().find(|(c, _)| c == k).map(|(_, v)| v.as_str());
    let code: u64 = prop("code").and_then(|v| v.parse().ok()).unwrap_or(0);
    if code < Y9S3 {
        return Err("Replay d'une saison trop ancienne (avant Y9S3)".into());
    }
    let map_id: u64 = prop("worldid").and_then(|v| v.parse().ok()).unwrap_or(0);
    let id_moi: u64 = prop("recordingplayerid").and_then(|v| v.parse().ok()).unwrap_or(0);
    let profil_moi = prop("recordingprofileid").unwrap_or("").to_string();
    let mut manche = Manche {
        version: prop("version").unwrap_or("").into(),
        code,
        map_id,
        map: nom_map(map_id).map(String::from),
        manche: prop("roundnumber").and_then(|v| v.parse::<u32>().ok()).map_or(0, |n| n + 1),
        moi: None,
        joueurs,
        kills: Vec::new(),
        chrono_fin: 0,
        ecoule_fin: 0,
        fin_ms: 0,
        scores_avant: [0; 2],
        scores: [0; 2],
        mon_equipe_entete: None,
    };
    let nombre = |k: &str| prop(k).and_then(|v| v.parse::<u32>().ok());
    manche.scores = [nombre("teamscore0").unwrap_or(0), nombre("teamscore1").unwrap_or(0)];
    manche.scores_avant = [nombre("startingteamscore0").unwrap_or(0), nombre("startingteamscore1").unwrap_or(0)];
    manche.fin_ms = prop("endtime").and_then(|v| v.parse().ok()).unwrap_or(0);
    let donnees = decompresser(&fichier[c.pos..], limite)?;
    lire_paquets(&donnees, &mut manche, !profil_moi.is_empty());
    manche.joueurs.retain(|j| !j.pseudo.is_empty());
    for j in &mut manche.joueurs {
        j.operateur = nom_operateur(j.operateur_id).map(String::from).or_else(|| nom_lisible(&j.role_entete));
    }
    corriger_attaquants(&mut manche.joueurs, &crate::degats_r6::attaquants(&donnees));
    manche.moi = manche
        .joueurs
        .iter()
        .find(|j| (!profil_moi.is_empty() && j.profil == profil_moi) || (id_moi != 0 && j.id_entete == id_moi))
        .map(|j| j.pseudo.clone());
    manche.mon_equipe_entete = manche.joueurs.iter().find(|j| (!profil_moi.is_empty() && j.profil == profil_moi) || (id_moi != 0 && j.id_entete == id_moi)).filter(|j| j.id_entete != 0).map(|j| j.equipe);
    Ok((manche, donnees))
}

/// Opérateurs réellement joués par les attaquants (`ordre` : voir degats_r6::attaquants). Les paquets de changement
/// ne suffisent pas : 8 % des attaquants gardaient l'opérateur choisi avant leur dernier changement
fn corriger_attaquants(joueurs: &mut [Joueur], ordre: &[&'static str]) {
    let attaque = |j: &Joueur| OPERATEURS.iter().any(|(_, n, a)| Some(*n) == j.operateur.as_deref() && *a == Some(true));
    let nombre = |e: u8| joueurs.iter().filter(|j| j.equipe == e && attaque(j)).count();
    let equipe = u8::from(nombre(1) > nombre(0));
    let places: Vec<usize> = (0..joueurs.len()).filter(|&i| joueurs[i].equipe == equipe).collect();
    // Une place vide ou un remplaçant en cours de manche : l'ordre n'est plus sûr, on ne touche à rien
    if ordre.is_empty() || places.len() != ordre.len() {
        return;
    }
    for (i, op) in places.into_iter().zip(ordre) {
        if let Some((id, n, _)) = OPERATEURS.iter().find(|(_, n, _)| n == op) {
            joueurs[i].operateur_id = *id;
            joueurs[i].operateur = Some((*n).to_string());
        }
    }
}

/// Parcourt les paquets dans l'ordre : joueurs (opérateur), changements d'opérateur, chrono, killfeed
fn lire_paquets(b: &[u8], m: &mut Manche, profils: bool) {
    let motifs: [&[u8]; 4] = [JOUEUR, CHANGEMENT_OPERATEUR, CHRONO, KILLFEED];
    let mut chrono = 0u32;
    // Temps de jeu écoulé : on ajoute chaque seconde où le chrono descend ; ses sauts ne comptent pas
    let mut ecoule = 0u32;
    let mut precedent: Option<u32> = None;
    let mut joueurs_lus = 0;
    let mut i = 0;
    while i < b.len() {
        let Some(n) = motifs.iter().position(|motif| b[i..].starts_with(motif)) else {
            i += 1;
            continue;
        };
        let mut c = Curseur { b, pos: i + motifs[n].len() };
        match n {
            0 => {
                joueurs_lus += 1;
                let _ = lire_joueur(&mut c, m, joueurs_lus, profils);
            }
            1 => {
                let _ = lire_changement(&mut c, m);
            }
            2 => {
                if let Some(t) = c.u32() {
                    // Seulement les vraies secondes du chrono : ni sa remise à 0 en fin de manche,
                    // ni ses sauts (début de l'action, désamorceur posé)
                    if let Some(p) = precedent {
                        if t < p && p - t <= 2 {
                            ecoule += p - t;
                        }
                    }
                    precedent = Some(t);
                    chrono = t;
                    m.chrono_fin = t;
                    m.ecoule_fin = ecoule;
                }
            }
            _ => {
                let _ = lire_kill(&mut c, m, chrono, ecoule);
            }
        }
        i += 1;
    }
}

fn lire_joueur(c: &mut Curseur, m: &mut Manche, rang: usize, profils: bool) -> Option<()> {
    let pseudo = c.texte()?;
    c.chercher(&[0x40, 0xF2, 0x15, 0x04])?;
    c.sauter(8)?;
    if c.octet()? == 0x9D {
        return None; // paquet en double
    }
    let op = c.u64()?;
    if op == 0 || c.octet()? != 0x22 {
        return None;
    }
    c.chercher(&[0x33, 0xD8, 0x3D, 0x4F, 0x23])?;
    let id = c.octets(4)?.to_vec();
    c.chercher(&[0xAF, 0x98, 0x99, 0xCA])?;
    let apparition = c.texte()?;
    if apparition.is_empty() {
        c.sauter(10)?;
        if c.octet()? != 0x1B {
            return None;
        }
    }
    c.chercher(&[0x38, 0xDF, 0xEE, 0x88])?;
    c.sauter(13)?;
    let id_ui = c.u64()?;
    let mut profil = String::new();
    if profils {
        c.chercher(&[0x8A, 0x50, 0x9B, 0xD0])?;
        profil = c.texte()?;
    }
    let equipe = u8::from(rang > 5);
    match m.joueurs.iter_mut().find(|j| j.pseudo == pseudo || (!j.id_dissect.is_empty() && j.id_dissect == id)) {
        Some(j) => {
            j.pseudo = pseudo;
            j.operateur_id = op;
            j.id_dissect = id;
            j.id_ui = id_ui;
            if !profil.is_empty() {
                j.profil = profil;
            }
        }
        None if !pseudo.is_empty() => m.joueurs.push(Joueur { pseudo, equipe, operateur_id: op, operateur: None, profil, id_entete: 0, id_dissect: id, id_ui, role_entete: String::new() }),
        None => {}
    }
    Some(())
}

/// Attaquant qui change d'opérateur pendant la préparation.
/// Le joueur est repéré par son identifiant d'interface, 410 octets après l'opérateur (402 avant).
/// Cet identifiant peut être partagé par un attaquant et un défenseur : on garde celui du même camp que l'opérateur.
fn lire_changement(c: &mut Curseur, m: &mut Manche) -> Option<()> {
    let op = c.u64()?;
    if op == 0 {
        return None;
    }
    let debut = c.pos;
    let camp = |id: u64| OPERATEURS.iter().find(|(i, _, _)| *i == id).and_then(|(_, _, a)| *a);
    for saut in [410, 402] {
        c.pos = debut;
        c.sauter(saut)?;
        let id_ui = c.u64()?;
        if id_ui == 0 {
            continue;
        }
        let candidats: Vec<usize> = (0..m.joueurs.len()).filter(|&i| m.joueurs[i].id_ui == id_ui).collect();
        let choisi = match (candidats.len(), camp(op)) {
            (0, _) => continue,
            (1, _) => candidats[0],
            (_, Some(a)) => match candidats.iter().find(|&&i| camp(m.joueurs[i].operateur_id) == Some(a)) {
                Some(&i) => i,
                None => continue,
            },
            _ => continue,
        };
        m.joueurs[choisi].operateur_id = op;
        return Some(());
    }
    None
}

fn lire_kill(c: &mut Curseur, m: &mut Manche, chrono: u32, ecoule: u32) -> Option<()> {
    if m.code < Y9S1_UPDATE3 {
        return None;
    }
    c.sauter(38)?;
    if c.octet()? != 0 || c.octets(5)? != INDICE_KILL {
        return None;
    }
    let tueur = c.texte()?;
    c.sauter(15)?;
    let victime = c.texte()?;
    if tueur.is_empty() || victime.is_empty() {
        return None; // mort sans tueur (chute, explosion de soi-même…)
    }
    c.sauter(56)?;
    let headshot = c.octet()? == 1;
    // Même victime une seconde fois : la première était une mise à terre (KO), celle-ci l'achève.
    // Le kill reste à celui qui l'a mise à terre (règle du jeu) ; un paquet en double (même chrono) est ignoré.
    match m.kills.iter_mut().find(|k| k.victime == victime) {
        Some(k) if k.ecoule != ecoule && k.ko.is_none() => {
            k.ko = Some(k.chrono);
            k.ko_ecoule = Some(k.ecoule);
            k.chrono = chrono;
            k.ecoule = ecoule;
            k.headshot |= headshot;
        }
        Some(_) => {}
        None => m.kills.push(Kill { tueur, victime, headshot, chrono, ko: None, ecoule, ko_ecoule: None }),
    }
    Some(())
}

/// Délai supposé entre le dernier chrono de la manche et l'écriture du replay (à confirmer sur de vraies parties)
/// Écart entre le dernier mouvement du chrono (fin de la manche) et l'heure de fin écrite dans le replay
/// (4 à 5 s pour 168 manches sur 181)
pub const FIN_APRES_CHRONO_S: f64 = 4.5;

/// Sans heure de fin dans l'en-tête : la fin de la manche est prise ~2 s avant l'écriture du fichier
pub const DECALAGE_ECRITURE_S: f64 = 2.0;

/// Instant réel d'un moment de la manche (`ecoule` : secondes de jeu écoulées), d'après l'heure de fin
/// de la manche écrite dans le replay, sinon d'après la date d'écriture du fichier
pub fn instant(m: &Manche, ecoule: u32, ecriture: std::time::SystemTime) -> Option<std::time::SystemTime> {
    use std::time::{Duration, UNIX_EPOCH};
    let recul = m.ecoule_fin.saturating_sub(ecoule) as f64;
    if m.fin_ms > 0 {
        // L'heure de fin tombe ~4,5 s après le dernier mouvement du chrono (mesuré sur 181 manches)
        let recul = recul + FIN_APRES_CHRONO_S;
        (UNIX_EPOCH + Duration::from_millis(m.fin_ms)).checked_sub(Duration::from_secs_f64(recul))
    } else {
        ecriture.checked_sub(Duration::from_secs_f64(recul + DECALAGE_ECRITURE_S))
    }
}

/// Durée du clip automatique pour qu'il commence 15 s avant le premier kill (`maintenant` : moment de la sauvegarde)
pub fn duree_clip(m: &Manche, ecriture: std::time::SystemTime, maintenant: std::time::SystemTime) -> u32 {
    let premier = m.mes_kills().iter().map(|k| k.ko_ecoule.unwrap_or(k.ecoule)).min();
    let depuis = premier
        .and_then(|e| instant(m, e, ecriture))
        .and_then(|t| maintenant.duration_since(t).ok())
        .map_or(120, |d| d.as_secs() as u32);
    (depuis + 15).clamp(20, 240)
}

/// Chemin des replays réglé dans un GameSettings.ini (ligne dont la clé parle de « replay » et la valeur est un dossier)
pub fn chemin_replay_ini(texte: &str) -> Option<std::path::PathBuf> {
    texte.lines().find_map(|l| {
        let (cle, valeur) = l.split_once('=')?;
        let valeur = valeur.trim().trim_matches('"');
        let dossier = valeur.len() > 3 && (valeur.as_bytes()[1] == b':' || valeur.starts_with("\\\\"));
        (cle.to_lowercase().contains("replay") && dossier).then(|| std::path::PathBuf::from(valeur))
    })
}

/// Dossiers « MatchReplay » de Rainbow Six Siege. R6 les range dans son dossier d'installation
/// (…\Tom Clancy's Rainbow Six Siege\MatchReplay, même lancé par Steam il peut utiliser celui d'Ubisoft Connect),
/// ou dans le dossier réglé dans le jeu. `exe_jeu` : exécutable de la partie en cours, `installs` : jeux Ubisoft installés.
pub fn dossiers_replays(documents: &std::path::Path, exe_jeu: Option<&std::path::Path>, installs: &[std::path::PathBuf]) -> Vec<std::path::PathBuf> {
    let mut candidats = Vec::new();
    // À côté de l'exécutable du jeu, ou un peu plus haut
    if let Some(exe) = exe_jeu {
        candidats.extend(exe.ancestors().skip(1).take(3).map(|d| d.join("MatchReplay")));
    }
    for d in installs.iter().filter(|d| d.to_string_lossy().to_lowercase().contains("rainbow six")) {
        candidats.push(d.join("MatchReplay"));
    }
    // Comptes Ubisoft sous Documents : dossier réglé dans GameSettings.ini, ou ancien emplacement
    let racine = documents.join("My Games").join("Rainbow Six - Siege");
    for compte in std::fs::read_dir(racine).map(|l| l.flatten().map(|e| e.path()).collect::<Vec<_>>()).unwrap_or_default() {
        if let Some(d) = std::fs::read_to_string(compte.join("GameSettings.ini")).ok().as_deref().and_then(chemin_replay_ini) {
            candidats.push(d.join("MatchReplay"));
            candidats.push(d);
        }
        candidats.push(compte.join("MatchReplay"));
    }
    let mut vus = std::collections::HashSet::new();
    candidats.into_iter().filter(|d| d.is_dir() && vus.insert(d.to_string_lossy().to_lowercase())).collect()
}

/// Replays des manches (.rec) modifiés après `depuis`, avec leur date de modification
/// Replays d'une partie encore sur le PC : (numéro de manche, fichier), dans l'ordre. `partie` = nom de son dossier.
pub fn manches_de(dossiers: &[std::path::PathBuf], partie: &str) -> Vec<(u32, std::path::PathBuf)> {
    // Un nom de dossier, jamais un chemin
    if !partie.starts_with("Match-") || !partie.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_') {
        return vec![];
    }
    let mut out: Vec<(u32, std::path::PathBuf)> = Vec::new();
    for d in dossiers {
        for f in std::fs::read_dir(d.join(partie)).into_iter().flatten().flatten() {
            let chemin = f.path();
            let nom = chemin.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            let numero = nom.strip_suffix(".rec").and_then(|n| n.rsplit_once("-R")).and_then(|(_, n)| n.parse::<u32>().ok());
            if let Some(n) = numero.filter(|n| !out.iter().any(|x| x.0 == *n)) {
                out.push((n, chemin));
            }
        }
    }
    out.sort();
    out
}

pub fn manches_recentes(dossiers: &[std::path::PathBuf], depuis: std::time::SystemTime) -> Vec<(std::path::PathBuf, std::time::SystemTime)> {
    let mut liste = Vec::new();
    for d in dossiers {
        let Ok(parties) = std::fs::read_dir(d) else { continue };
        for partie in parties.flatten().filter(|e| e.path().is_dir()) {
            let Ok(m) = partie.metadata().and_then(|m| m.modified()) else { continue };
            if m < depuis {
                continue;
            }
            let Ok(fichiers) = std::fs::read_dir(partie.path()) else { continue };
            for f in fichiers.flatten() {
                let p = f.path();
                if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("rec")) {
                    if let Ok(t) = f.metadata().and_then(|m| m.modified()) {
                        if t >= depuis {
                            liste.push((p, t));
                        }
                    }
                }
            }
        }
    }
    liste.sort_by_key(|(_, t)| *t);
    liste
}

/// Nom du clip : « 3K · Ace · Clubhouse · Pseudo », « ACE · Ash · Bank · Pseudo » (aucun pour moins de 2 kills).
/// Le pseudo est celui du compte Ubisoft qui a joué la manche.
pub fn titre_clip(m: &Manche) -> Option<String> {
    let n = m.mes_kills().len();
    if n < 2 {
        return None;
    }
    let kills = if n >= 5 { "ACE".to_string() } else { format!("{n}K") };
    // Opérateur ou map inconnus (nouvelle saison) : simplement absents du nom
    let morceaux = [Some(kills), m.mon_operateur().and_then(|j| j.operateur.clone()), m.map.clone(), m.moi.clone()];
    Some(morceaux.into_iter().flatten().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" · "))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn operateur_reellement_joue() {
        let j = |nom: &str, equipe: u8| Joueur { pseudo: nom.into(), equipe, operateur_id: 1, operateur: Some(nom.into()), profil: String::new(), id_entete: 0, id_dissect: vec![], id_ui: 0, role_entete: String::new() };
        let ops = |l: &[Joueur]| l.iter().map(|j| j.operateur.clone().unwrap()).collect::<Vec<_>>();
        // Deux changements ratés : l'ordre de l'équipement l'emporte, les défenseurs ne bougent pas
        let mut l = vec![j("Kaid", 1), j("Mute", 1), j("Twitch", 0), j("Thatcher", 0), j("Nomad", 0)];
        corriger_attaquants(&mut l, &["Ash", "Striker", "Nomad"]);
        assert_eq!(ops(&l), ["Kaid", "Mute", "Ash", "Striker", "Nomad"]);
        assert_eq!(nom_operateur(l[3].operateur_id), Some("Striker"));
        // Il manque quelqu'un : on ne touche à rien
        corriger_attaquants(&mut l, &["Ace", "Zofia"]);
        assert_eq!(ops(&l), ["Kaid", "Mute", "Ash", "Striker", "Nomad"]);
    }

    #[test]
    fn dossier_des_replays() {
        assert_eq!(chemin_replay_ini("[DISPLAY]\nFPSLimit=0\nMatchReplayPath=D:\\Replays R6\n"), Some(std::path::PathBuf::from(r"D:\Replays R6")));
        assert_eq!(chemin_replay_ini("ReplayFolder=\"\\\\nas\\r6\""), Some(std::path::PathBuf::from(r"\\nas\r6")));
        assert_eq!(chemin_replay_ini("EnableReplay=1\nPath=C:\\x"), None);
        // Dossier à côté de l'exécutable du jeu
        let jeu = std::env::temp_dir().join("fps-cagoule-test-r6");
        let _ = std::fs::remove_dir_all(&jeu);
        std::fs::create_dir_all(jeu.join("MatchReplay").join("Match-2026-11-17")).unwrap();
        let trouves = dossiers_replays(&jeu.join("pas-de-documents"), Some(&jeu.join("RainbowSix.exe")), &[]);
        assert_eq!(trouves, vec![jeu.join("MatchReplay")]);
        // Jeu lancé depuis une copie (AppData\Local\ubisoft\r6s\multiexe) : trouvé par le dossier d'installation (Steam)
        let installe = jeu.join("steamapps").join("common").join("Tom Clancy's Rainbow Six Siege");
        std::fs::create_dir_all(installe.join("MatchReplay")).unwrap();
        let ailleurs = jeu.join("multiexe").join("RainbowSix.exe");
        let trouves = dossiers_replays(&jeu.join("pas-de-documents"), Some(&ailleurs), &[installe.clone()]);
        assert!(trouves.contains(&installe.join("MatchReplay")), "{trouves:?}");
        let _ = std::fs::remove_dir_all(&jeu);
    }

    fn manche(kills: &[(&str, u32)], op: u64, chrono_fin: u32) -> Manche {
        Manche {
            version: "Y11S3".into(),
            code: 9_500_000,
            map_id: 407193663917,
            map: nom_map(407193663917).map(String::from),
            manche: 5,
            moi: Some("Cagoule".into()),
            joueurs: vec![Joueur { pseudo: "Cagoule".into(), equipe: 0, operateur_id: op, operateur: nom_operateur(op).map(String::from), profil: String::new(), id_entete: 0, id_dissect: vec![], id_ui: 0, role_entete: String::new() }],
            kills: kills.iter().enumerate().map(|(i, (t, c))| Kill { tueur: t.to_string(), victime: format!("ennemi{i}"), headshot: false, chrono: *c, ko: None, ecoule: 180 - c, ko_ecoule: None }).collect(),
            chrono_fin,
            ecoule_fin: 180 - chrono_fin,
            fin_ms: 0,
            scores_avant: [0; 2],
            scores: [0; 2],
            mon_equipe_entete: None,
        }
    }

    #[test]
    fn titres_des_clips() {
        assert_eq!(titre_clip(&manche(&[("Cagoule", 150), ("Autre", 140), ("Cagoule", 120), ("Cagoule", 100)], 104189664390, 60)).as_deref(), Some("3K · Ace · Clubhouse · Cagoule"));
        assert_eq!(titre_clip(&manche(&[("Cagoule", 150); 5], 92270642656, 0)).as_deref(), Some("ACE · Ash · Clubhouse · Cagoule"));
        assert_eq!(titre_clip(&manche(&[("Cagoule", 150), ("Cagoule", 140)], 444310693746, 0)).as_deref(), Some("2K · Solid Snake · Clubhouse · Cagoule"));
        // Opérateur d'une prochaine saison, absent de la liste et de l'en-tête : pas de plantage, il est juste omis
        assert_eq!(titre_clip(&manche(&[("Cagoule", 150), ("Cagoule", 140)], 1, 0)).as_deref(), Some("2K · Clubhouse · Cagoule"));
        assert_eq!(nom_lisible("SOLID SNAKE").as_deref(), Some("Solid Snake"));
        assert_eq!(nom_lisible("CAPITÃO").as_deref(), Some("Capitão"));
        assert_eq!(nom_lisible(""), None);
        assert_eq!(titre_clip(&manche(&[("Cagoule", 150)], 104189664390, 0)), None);
    }

    #[test]
    fn ko_et_evenements() {
        let mut m = manche(&[("Cagoule", 150), ("Ennemi", 90)], 0, 0);
        m.kills[1].victime = "Cagoule".into();
        m.kills[0].ko = Some(160);
        m.kills[0].ko_ecoule = Some(20);
        let e = m.mes_evenements();
        assert_eq!(e.iter().map(|x| (x.genre, x.chrono)).collect::<Vec<_>>(), vec![("ko", 160), ("kill", 150), ("mort", 90)]);
        assert_eq!(e[2].detail, "Ennemi");
    }

    #[test]
    fn duree_des_clips() {
        use std::time::{Duration, UNIX_EPOCH};
        // Premier kill à 2:30, fin à 1:00 : 90 s de jeu, fichier écrit 2 s après, clip sauvé 3 s plus tard
        let ecriture = UNIX_EPOCH + Duration::from_secs(1_000_000);
        let m = manche(&[("Cagoule", 150), ("Cagoule", 120)], 0, 60);
        assert_eq!(duree_clip(&m, ecriture, ecriture + Duration::from_secs(3)), 90 + 2 + 3 + 15);
        // Avec l'heure de fin écrite dans le replay : elle fait foi
        let mut m = m;
        m.fin_ms = 1_000_000_000 - 10_000;
        assert_eq!(duree_clip(&m, ecriture, ecriture + Duration::from_secs(3)), 90 + 4 + 10 + 3 + 15);
        let t = instant(&m, m.kills[1].ecoule, ecriture).unwrap();
        assert_eq!(t, UNIX_EPOCH + Duration::from_millis(m.fin_ms) - Duration::from_millis(64_500));
    }

    #[test]
    fn fichier_invalide() {
        assert!(lire(b"pas un replay").is_err());
        assert!(lire(b"dissect").is_err());
    }

    /// Vrai replay public (Y10S3, partagé sur le dépôt de r6-dissect) : joueurs, opérateurs et killfeed
    #[test]
    fn replay_public() {
        let zip = std::env::temp_dir().join("fps-cagoule-replay-test.zip");
        let script = format!(
            "Invoke-WebRequest -UseBasicParsing -TimeoutSec 120 -Uri 'https://github.com/user-attachments/files/23219645/Match-2025-10-29_20-08-15-22388-R07.zip' -OutFile {z}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$a = [IO.Compression.ZipFile]::OpenRead({z}); try {{ $e = $a.Entries[0]; $f = $e.Open(); $m = New-Object IO.MemoryStream; $f.CopyTo($m); [Convert]::ToBase64String($m.ToArray()) }} finally {{ $a.Dispose() }}",
            z = crate::ps::chaine(&zip.to_string_lossy())
        );
        let texte = crate::ps::executer(&script).expect("téléchargement du replay public");
        let _ = std::fs::remove_file(&zip);
        let octets = crate::images::decoder_base64_pub(&texte).expect("base64");
        let m = lire(&octets).expect("lecture du replay");
        assert_eq!((m.map.as_deref(), m.manche), (Some("Chalet"), 7));
        assert_eq!(m.joueurs.len(), 10);
        assert!(m.joueurs.iter().all(|j| j.operateur.is_some()), "{:?}", m.joueurs);
        assert!(m.kills.len() >= 8 && m.kills.iter().any(|k| k.headshot), "{:?}", m.kills);
        assert!(m.kills.iter().any(|k| k.tueur == "Nxtgen.WW" && k.victime == "IIIIIlIlI_IllIl" && k.headshot));
    }

    #[test]
    fn manches_d_une_partie() {
        let d = std::env::temp_dir().join(format!("fps-cagoule-manches-{}", std::process::id()));
        let p = d.join("Match-2026-12-16_00-37-20-14364");
        std::fs::create_dir_all(&p).unwrap();
        for n in ["Match-2026-12-16_00-37-20-14364-R02.rec", "Match-2026-12-16_00-37-20-14364-R01.rec", "notes.txt"] {
            std::fs::write(p.join(n), b"x").unwrap();
        }
        let l = manches_de(&[d.clone()], "Match-2026-12-16_00-37-20-14364");
        assert_eq!(l.iter().map(|x| x.0).collect::<Vec<_>>(), vec![1, 2]);
        assert!(manches_de(&[d.clone()], "../Match-2026-12-16_00-37-20-14364").is_empty());
        assert!(manches_de(&[d.clone()], "Match-..\\autre").is_empty());
        std::fs::remove_dir_all(&d).unwrap();
    }
}
