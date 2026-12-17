// Dégâts d'une manche de Rainbow Six Siege, lus dans le replay (.rec) : qui a fait combien à qui.
//
// Le flux décompressé contient, après un instantané, des sections de blocs `tick:u32 taille:u32 0:u32` ;
// la section 0 est le flux des objets (`n:u16` puis paquets `objet:u32 aux:u32 taille:u32 données`) avec la
// position (x, y, z) et l'orientation du corps de chaque joueur. Structure décrite par heat3d_ext_r6
// (github.com/Holdi601/3DHeat-Ext-R6, licence MIT), réécrite ici.
// Les PV de chaque joueur sont une propriété (`23 objet 00000000 25 26 76 c9 taille valeur`) datée par son bloc.
// Le tireur n'est écrit nulle part : le coup final vient du killfeed, les autres coups vont à l'ennemi qui visait
// la victime à cet instant (regard = cap du corps + 90°). Vérifié sur 279 kills : 96 % justes quand la visée est nette.

use serde::Serialize;
use std::collections::HashMap;

const NOM: &[u8] = &[0x22, 0x07, 0x94, 0x9B, 0xDC];
const ID_JOUEUR: &[u8] = &[0xEE, 0xD4, 0x45, 0xC8, 0x08];
const PV: &[u8] = &[0x00, 0x00, 0x00, 0x00, 0x25, 0x26, 0x76, 0xC9];
const KILLFEED: &[u8] = &[0x59, 0x34, 0xE5, 0x8B, 0x04];
const POSITION: &[u8] = &[0x73, 0x85, 0xFE];
/// Lien avec le joueur qui enregistre (`22 05c7b949 04 valeur:u32`) dans le bloc de chaque joueur
const LIEN: &[u8] = &[0x22, 0x05, 0xC7, 0xB9, 0x49, 0x04];
/// État du joueur (4 = mort) et marqueur d'une mort dans la liste des PV
const ETAT: &[u8] = &[0xE7, 0x88, 0xF6, 0xA5];
const ETAT_MORT: u8 = 4;
const MORT: u32 = u32::MAX;

/// Incertitude ajoutée par tick d'ancienneté de la position du tireur (au-delà de 8 ticks), en mètres
const PENALITE: f32 = 0.03;
/// Écart maximum entre la ligne de visée et la victime pour une visée sûre (m)
const SEUIL: f32 = 1.5;

#[derive(Serialize, Clone, Debug, Default)]
pub struct JoueurDegats {
    pub pseudo: String,
    /// Identifiant du profil Ubisoft (vide si le replay ne le donne pas)
    pub profil: String,
    /// Lien avec le joueur qui enregistre : 5 lui-même, 3 son groupe, 2 coéquipier, 1 adversaire (0 inconnu)
    pub lien: u8,
    pub equipe: u8,
    pub operateur: Option<String>,
    /// Dégâts infligés aux ennemis
    pub inflige: u32,
    /// Dégâts reçus
    pub recu: u32,
    pub kills: u32,
    /// Kills à la tête (killfeed)
    pub kills_tete: u32,
    /// Ennemis touchés puis achevés par un coéquipier (estimation, si les compteurs du jeu manquent)
    pub assists: u32,
    /// Compteurs du jeu depuis le début de la partie, à la fin de cette manche : score, kills, assists
    pub partie: Option<Compteurs>,
    pub mort: bool,
}

#[derive(Serialize, Clone, Copy, Debug, Default, PartialEq)]
pub struct Compteurs {
    pub score: u32,
    pub kills: u32,
    pub assists: u32,
}

const SCORE: [u8; 4] = [0xEC, 0xDA, 0x4F, 0x80];
const KILLS: [u8; 4] = [0x1C, 0xD2, 0xB1, 0x9D];
const ASSISTS: [u8; 4] = [0x4D, 0x73, 0x7F, 0x9E];

/// Champs d'un objet après `23 objet:u32 00000000` en `i` : `champ:u32 taille:u8 valeur`, enchaînés par `22`
fn champs_objet(b: &[u8], i: usize) -> Vec<([u8; 4], u32)> {
    let mut out = Vec::new();
    let mut q = i + 9;
    while let (Some(champ), Some(&n)) = (b.get(q..q + 4), b.get(q + 4)) {
        if n > 16 {
            break;
        }
        let v = b.get(q + 5..q + 5 + (n as usize).min(4)).map_or(0, |x| x.iter().rev().fold(0u32, |a, &o| (a << 8) | o as u32));
        out.push((champ.try_into().unwrap(), v));
        q += 5 + n as usize;
        if b.get(q) != Some(&0x22) {
            break;
        }
        q += 1;
    }
    out
}

/// Débuts des enregistrements `23 objet 00000000` (objet en …f0) dans `b[debut..fin]`
fn enregistrements(b: &[u8], debut: usize, fin: usize) -> impl Iterator<Item = (usize, u32)> + '_ {
    let fin = fin.min(b.len());
    (debut..fin.saturating_sub(9)).filter(move |&i| b[i] == 0x23 && b[i + 4] == 0xF0 && b[i + 5..i + 9] == [0, 0, 0, 0]).map(move |i| (i, u32_a(b, i + 1).unwrap_or(0)))
}

#[derive(Serialize, Clone, Debug)]
pub struct Coup {
    pub tireur: Option<String>,
    pub victime: String,
    pub degats: u32,
    /// « feed » (coup final), « visée », « suite » ou « inconnu »
    pub certitude: &'static str,
    /// Coup final (la victime est tombée à 0)
    #[serde(rename = "final")]
    pub final_: bool,
    /// Répartition estimée des dégâts : tête, corps, bras et jambes (somme = `degats`)
    pub tete: u32,
    pub corps: u32,
    pub membres: u32,
    /// Nombre de balles estimé dans chaque zone : tête, corps, bras et jambes
    pub balles: [u32; 3],
    /// Moment du coup dans le replay (30 ticks par seconde)
    pub tick: u32,
}

/// Bras et jambes : 75 % des dégâts d'un tir au corps
const MEMBRE: f32 = 0.75;
/// Coups vus dans un même tick : 1 ou 2 balles, au corps (1) ou aux membres (0,75)
const BALLES: [(f32, u32, u32); 5] = [(1.0, 1, 0), (MEMBRE, 0, 1), (2.0, 2, 0), (1.0 + MEMBRE, 1, 1), (2.0 * MEMBRE, 0, 2)];
const TOLERANCE: f32 = 0.06;

/// Décomposition d'un coup en balles au corps et aux membres pour un dégât de base `base`
fn balles(d: u32, base: f32) -> Option<(u32, u32)> {
    BALLES.iter().find(|(k, _, _)| ((d as f32) / (base * k) - 1.0).abs() <= TOLERANCE).map(|&(_, c, m)| (c, m))
}

/// Dégât d'une balle au corps d'un tireur : la valeur qui explique le plus de ses coups (les plus forts à égalité)
pub fn degat_de_base(coups: &[u32]) -> Option<f32> {
    let max = *coups.iter().max()? as f32;
    let mut candidats: Vec<f32> = coups.iter().flat_map(|&d| [d as f32, d as f32 / MEMBRE, d as f32 / 2.0]).filter(|&b| b >= max / 2.05 && b <= max * 1.34).collect();
    // Croissant : à égalité, max_by_key garde le dernier, donc le plus fort
    candidats.sort_by(|a, b| a.total_cmp(b));
    // Le plus de coups expliqués (une balle compte plus que deux balles dans le même tick, plus rares), puis le plus
    // de coups d'une seule balle au corps (17 et 34 : 17 au corps, pas 22,7 aux membres ; 45 et 60 : 60, pas 30)
    let score = |b: f32| -> (u32, usize) {
        let poids = coups.iter().map(|&d| match balles(d, b) {
            Some((c, m)) if c + m == 1 => 10,
            Some(_) => 6,
            None => 0,
        });
        (poids.sum(), coups.iter().filter(|&&d| balles(d, b) == Some((1, 0))).count())
    };
    candidats.into_iter().max_by_key(|&b| score(b))
}

/// Répartit un coup entre tête, corps et membres : (dégâts, balles), chacun [tête, corps, membres]
fn zones(d: u32, base: Option<f32>, final_: bool, tete: bool) -> ([u32; 3], [u32; 3]) {
    if final_ && tete {
        return ([d, 0, 0], [1, 0, 0]);
    }
    let Some(base) = base else { return ([0, d, 0], [0, 1, 0]) };
    match balles(d, base) {
        Some((c, m)) => {
            let part_corps = (d as f32 * c as f32 / (c as f32 + m as f32 * MEMBRE)).round() as u32;
            ([0, part_corps, d - part_corps], [0, c, m])
        }
        // Coup final rogné par les PV restants, ou dégâts réduits par la distance : au plus proche
        None if final_ || d as f32 >= base * (1.0 + MEMBRE) / 2.0 => ([0, d, 0], [0, 1, 0]),
        None => ([0, 0, d], [0, 0, 1]),
    }
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Bilan {
    /// Partie (dossier du match dans « MatchReplay ») : les manches d'une même partie vont ensemble
    pub partie: String,
    pub map: Option<String>,
    pub manche: u32,
    pub moi: Option<String>,
    /// Manches gagnées par ton équipe et par l'adversaire à la fin de cette manche
    pub nous: u32,
    pub eux: u32,
    /// Manche gagnée par ton équipe ; tu étais en attaque (d'après ton opérateur)
    pub gagnee: Option<bool>,
    pub attaque: Option<bool>,
    pub joueurs: Vec<JoueurDegats>,
    pub coups: Vec<Coup>,
    /// Moment de chaque kill dans le replay (tick, victime)
    pub feed: Vec<(u32, String)>,
    /// Horloge de la manche : (tick, secondes de jeu écoulées) à chaque seconde du chrono. Sert à placer
    /// les coups sur la vidéo (les ticks ne sont pas réguliers : environ 150 par seconde, variable)
    pub horloge: Vec<(u32, u32)>,
    /// Gadgets d'opérateurs posés ou lancés pendant la manche
    pub gadgets: Vec<GadgetVu>,
}


/// Gadgets d'opérateurs reconnus dans le replay : code des entrées du journal (sections 1 et suivantes) qui
/// citent l'objet, 8 octets avant son identifiant. Trouvés sur 53 manches (novembre 2026) : chaque code n'apparaît
/// qu'avec cet opérateur, et le nombre d'objets par manche colle au jeu (3 caméras Valkyrie, 4 brouilleurs Mute…)
const GADGETS: &[(u32, &str, &str)] = &[
    (0xaff41639, "Ace", "S.E.L.M.A."),
    (0xa4b0b8a9, "Alibi", "Prisma"),
    (0xcb33cdfa, "Denari", "T.R.I.P."), (0x57fe2815, "Denari", "T.R.I.P."), (0x27a6e9b0, "Denari", "T.R.I.P."),
    (0xb680c3ba, "Frost", "Tapis de bienvenue"), (0xb6805e02, "Frost", "Tapis de bienvenue"),
    (0x5c82b4e1, "Goyo", "Volcán"), (0x66a3d07c, "Goyo", "Volcán"),
    (0x6ed87150, "Hibana", "X-KAIROS"),
    (0xa6460af0, "Jäger", "ADS"), (0xa11fd9d9, "Jäger", "ADS"),
    (0x36a2345e, "Kaid", "Electroclaw"), (0xd03d021f, "Kaid", "Electroclaw"), (0x36475432, "Kaid", "Electroclaw"), (0xa13e1386, "Kaid", "Electroclaw"),
    (0xfbf20799, "Kapkan", "Piège EDD"), (0x38793c95, "Kapkan", "Piège EDD"), (0xccb38668, "Kapkan", "Piège EDD"), (0x2bb081d3, "Kapkan", "Piège EDD"),
    (0xfb260188, "Lesion", "Mine Gu"),
    (0x58c19058, "Maestro", "Evil Eye"), (0x34e411e6, "Maestro", "Evil Eye"), (0x34e411e5, "Maestro", "Evil Eye"), (0x3b34303c, "Maestro", "Evil Eye"),
    (0xd3264ab5, "Melusi", "Banshee"), (0x336d761f, "Melusi", "Banshee"), (0x70d9b654, "Melusi", "Banshee"),
    (0x434eda54, "Mute", "Brouilleur"), (0x91696200, "Mute", "Brouilleur"),
    (0x2a98622d, "Nomad", "Airjab"), (0x2a206861, "Nomad", "Airjab"),
    // 0x10560833 retiré : vu en masse sur les grenades de la charge de Fuze (clips du 16/12), pas propre à Smoke
    (0x4568f8f0, "Tachanka", "Shumikha"), (0x2273e815, "Tachanka", "Shumikha"),
    (0x6d0f076a, "Thermite", "Charge exothermique"), (0x76a70d21, "Thermite", "Charge exothermique"),
    (0x8037cc62, "Thorn", "Razorbloom"), (0x8037cca3, "Thorn", "Razorbloom"), (0x8037ce11, "Thorn", "Razorbloom"), (0x8037cdc5, "Thorn", "Razorbloom"),
    (0x4038db86, "Thunderbird", "Station Kóna"), (0xa156071e, "Thunderbird", "Station Kóna"), (0xa1560697, "Thunderbird", "Station Kóna"),
    (0x172fc651, "Valkyrie", "Black Eye"), (0xca06a825, "Valkyrie", "Black Eye"), (0x61646ac6, "Valkyrie", "Black Eye"),
    (0x97ee9ee2, "Wamai", "Mag-NET"), (0x2ae233f6, "Wamai", "Mag-NET"), (0xc9391c05, "Wamai", "Mag-NET"),
    (0xca06a782, "Zero", "Argus"), (0x3adf04f9, "Zero", "Argus"), (0x2fa100fe, "Zero", "Argus"),
];

/// Distance au joueur (m) à partir de laquelle un gadget est posé ou lancé
const SEPARATION_GADGET: f32 = 0.9;

/// Gadgets communs (choisis par plusieurs opérateurs) : code du journal, clé de l'équipement, nom affiché.
/// Trouvés en recoupant 226 manches avec l'équipement possible de chaque opérateur (siege.gg, 12/2026) :
/// barbelés 247/247, caméra pare-balles 100 %, alarme 100 %, C4 98 %, claymore 94 %, charge de brèche 86 %.
/// « Grenade » : objet lancé par un attaquant, sans savoir laquelle (frag, incapacitante…)
const GADGETS_COMMUNS: &[(u32, &str, &str)] = &[
    (0x403858ed, "barbeles", "Barbelés"),
    (0x34e411df, "camera", "Caméra pare-balles"), (0x34e411e0, "camera", "Caméra pare-balles"),
    (0x0eb26414, "camera", "Caméra pare-balles"), (0xc497408d, "camera", "Caméra pare-balles"),
    (0x45c90dd9, "alarme", "Alarme de proximité"), (0x405e6f53, "alarme", "Alarme de proximité"), (0x227d7265, "alarme", "Alarme de proximité"),
    (0x2323a386, "c4", "C4"),
    (0xb468b55c, "claymore", "Claymore"),
    (0x751f0339, "breche", "Charge de brèche"), (0x751f45af, "breche", "Charge de brèche"), (0x751f4a01, "breche", "Charge de brèche"),
    (0x00007ffc, "grenade", "Grenade"),
];

/// Équipement secondaire possible de chaque opérateur (siege.gg, 12/2026). Un opérateur absent (recrues,
/// nouveaux) peut tout porter
const EQUIPEMENT: &[(&str, &[&str])] = &[
    ("sledge", &["grenade"]), ("thatcher", &["breche", "claymore"]), ("ash", &["breche", "claymore"]), ("thermite", &["grenade"]),
    ("twitch", &["grenade", "claymore"]), ("montagne", &["grenade"]), ("glaz", &["grenade", "claymore"]), ("fuze", &["breche", "grenade"]),
    ("blitz", &["grenade", "breche"]), ("iq", &["breche", "claymore", "grenade"]), ("buck", &["grenade"]), ("blackbeard", &["claymore", "grenade"]),
    ("capitao", &["claymore"]), ("hibana", &["grenade", "breche"]), ("jackal", &["claymore", "grenade"]), ("ying", &["grenade"]),
    ("zofia", &["breche", "claymore"]), ("dokkaebi", &["grenade"]), ("lion", &["grenade", "claymore"]), ("finka", &["grenade"]),
    ("maverick", &["grenade", "claymore"]), ("nomad", &["breche", "grenade"]), ("gridlock", &["grenade"]), ("nokk", &["grenade"]),
    ("amaru", &["grenade"]), ("kali", &["claymore", "breche"]), ("iana", &["grenade"]), ("ace", &["breche", "claymore"]),
    ("zero", &["claymore"]), ("flores", &["grenade", "claymore"]), ("osa", &["grenade", "claymore"]), ("sens", &["claymore"]),
    ("grim", &["breche", "claymore", "grenade"]), ("brava", &["grenade", "claymore"]), ("ram", &["grenade"]), ("deimos", &["grenade"]),
    ("rauora", &["grenade", "breche"]),
    ("smoke", &["alarme", "barbeles"]), ("mute", &["c4", "camera"]), ("castle", &["camera", "alarme"]), ("pulse", &["barbeles", "c4"]),
    ("doc", &["camera", "barbeles"]), ("rook", &["alarme"]), ("kapkan", &["camera", "barbeles"]), ("tachanka", &["barbeles"]),
    ("jager", &["camera", "barbeles"]), ("bandit", &["barbeles", "c4"]), ("frost", &["camera"]), ("valkyrie", &["c4"]),
    ("caveira", &["alarme"]), ("echo", &[]), ("mira", &["alarme", "c4"]), ("lesion", &["camera"]), ("ela", &["barbeles"]),
    ("vigil", &["camera"]), ("maestro", &["barbeles"]), ("alibi", &["alarme"]), ("clash", &["barbeles"]), ("kaid", &["c4", "barbeles"]),
    ("mozzie", &["barbeles", "c4"]), ("warden", &["c4"]), ("goyo", &["alarme", "c4"]), ("wamai", &["alarme"]), ("oryx", &["barbeles", "alarme"]),
    ("melusi", &["camera"]), ("aruni", &["barbeles", "camera"]), ("thunderbird", &["barbeles", "camera"]), ("thorn", &["barbeles"]),
    ("azami", &["barbeles"]), ("solis", &["alarme", "camera"]), ("fenrir", &["camera"]), ("tubarao", &["c4", "alarme"]),
];

/// « Jäger » → « jager », « Capitão » → « capitao », « Nøkk » → « nokk »
fn cle_operateur(op: &str) -> String {
    op.to_lowercase().replace('ä', "a").replace('ã', "a").replace('ø', "o").chars().filter(|c| c.is_ascii_alphanumeric()).collect()
}

fn peut_porter(operateur: &str, gadget: &str) -> bool {
    let attaquant = crate::replays_r6::OPERATEURS.iter().find(|(_, n, _)| *n == operateur).and_then(|(_, _, a)| *a);
    // Barbelés, caméras, alarmes, C4 : défense ; claymore, brèche, grenade : attaque
    let camp_ok = match gadget {
        "barbeles" | "camera" | "alarme" | "c4" => attaquant != Some(true),
        _ => attaquant != Some(false),
    };
    let cle = cle_operateur(operateur);
    camp_ok && EQUIPEMENT.iter().find(|(o, _)| *o == cle).is_none_or(|(_, g)| g.contains(&gadget))
}

/// Moment de la pose : le gadget quitte le joueur qui le porte (les objets de l'inventaire naissent collés à lui,
/// à la position d'attente 0, 0, 0)
fn moment_pose(points: &[Point], porteur: Option<&Trace>) -> Option<u32> {
    let reels = || points.iter().filter(|p| p.x.abs() + p.y.abs() + p.z.abs() > 0.05);
    match porteur {
        Some(porteur) => reels()
            .find(|p| {
                // Position du porteur récente (moins de 2 s) : sinon on ne peut rien conclure
                etat(&porteur.points, p.tick).is_some_and(|q| p.tick.saturating_sub(q.tick) < 300 && ((p.x - q.x).powi(2) + (p.y - q.y).powi(2) + (p.z - q.z).powi(2)).sqrt() > SEPARATION_GADGET)
            })
            .map(|p| p.tick),
        None => reels().next().map(|p| p.tick),
    }
}

/// Gadget posé ou lancé pendant la manche
#[derive(Serialize, Clone, Debug)]
pub struct GadgetVu {
    pub tick: u32,
    pub operateur: String,
    pub nom: &'static str,
    /// Joueur qui joue cet opérateur dans la manche
    pub joueur: Option<String>,
}

/// Gadgets des objets apparus pendant la manche : on parcourt le journal à la recherche des codes connus ;
/// l'objet cité 8 octets plus loin est le gadget, daté par sa première position
fn gadgets(f: &Flux, tr: &HashMap<u32, Trace>, m: &crate::replays_r6::Manche, corps: &HashMap<String, u32>) -> Vec<GadgetVu> {
    let b = f.b;
    let Some(&(_, fin0)) = f.sections.first() else { return vec![] };
    let codes: HashMap<u32, (&'static str, &'static str)> = GADGETS.iter().map(|(c, o, n)| (*c, (*o, *n))).collect();
    let communs: HashMap<u32, (&'static str, &'static str)> = GADGETS_COMMUNS.iter().map(|(c, k, n)| (*c, (*k, *n))).collect();
    let mut vus: HashMap<u32, (&'static str, &'static str)> = HashMap::new();
    let mut vus_communs: HashMap<u32, (&'static str, &'static str)> = HashMap::new();
    let mut i = fin0;
    while i + 12 <= b.len() {
        let c = u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
        if let Some(g) = codes.get(&c) {
            let o = u32::from_le_bytes([b[i + 8], b[i + 9], b[i + 10], b[i + 11]]);
            if tr.contains_key(&o) {
                vus.entry(o).or_insert(*g);
            }
        } else if let Some(g) = communs.get(&c) {
            let o = u32::from_le_bytes([b[i + 8], b[i + 9], b[i + 10], b[i + 11]]);
            if tr.contains_key(&o) {
                vus_communs.entry(o).or_insert(*g);
            }
        }
        i += 1;
    }
    // Un objet reconnu comme gadget d'opérateur l'emporte sur un code commun
    vus_communs.retain(|o, _| !vus.contains_key(o));
    let mut out: Vec<GadgetVu> = vus
        .into_iter()
        .filter_map(|(o, (operateur, nom))| {
            // Personne ne joue cet opérateur : objet du décor ou code partagé, on l'ignore
            let joueur = m.joueurs.iter().find(|j| j.operateur.as_deref() == Some(operateur)).map(|j| j.pseudo.clone())?;
            let points = &tr.get(&o)?.points;
            // Jamais séparé du porteur = pas utilisé
            let tick = moment_pose(points, corps.get(&joueur).and_then(|c| tr.get(c)))?;
            Some(GadgetVu { tick, operateur: operateur.to_string(), nom, joueur: Some(joueur) })
        })
        .collect();
    // Gadgets communs : le porteur est le joueur le plus proche à sa première vraie position (2 m au plus),
    // et son opérateur doit pouvoir emporter ce gadget
    for (o, (cle, nom)) in vus_communs {
        let Some(points) = tr.get(&o).map(|t| &t.points) else { continue };
        let Some(a) = points.iter().find(|p| p.x.abs() + p.y.abs() + p.z.abs() > 0.05) else { continue };
        let proche = corps
            .iter()
            .filter_map(|(nom_j, c)| {
                let q = etat(&tr.get(c)?.points, a.tick)?;
                Some((((a.x - q.x).powi(2) + (a.y - q.y).powi(2) + (a.z - q.z).powi(2)).sqrt(), nom_j))
            })
            .min_by(|x, y| x.0.total_cmp(&y.0));
        let Some((dist, joueur)) = proche else { continue };
        let Some(operateur) = m.joueurs.iter().find(|j| &j.pseudo == joueur).and_then(|j| j.operateur.clone()) else { continue };
        if dist > 2.0 || !peut_porter(&operateur, cle) {
            continue;
        }
        let tick = moment_pose(points, corps.get(joueur).and_then(|c| tr.get(c))).unwrap_or(a.tick);
        out.push(GadgetVu { tick, operateur, nom, joueur: Some(joueur.clone()) });
    }
    out.sort_by_key(|g| g.tick);
    out
}

const CHRONO: &[u8] = &[0x1F, 0x07, 0xEF, 0xC9];

/// Horloge de la manche, avec les mêmes règles que la lecture du chrono dans replays_r6 (seules les vraies
/// secondes comptent : ni la remise à 0, ni les sauts au début de l'action ou à la pose du désamorceur)
fn horloge(f: &Flux) -> Vec<(u32, u32)> {
    let b = f.b;
    let (mut out, mut ecoule, mut precedent) = (Vec::new(), 0u32, None::<u32>);
    let mut p = trouver(b, CHRONO, 0, b.len());
    while let Some(i) = p {
        p = trouver(b, CHRONO, i + CHRONO.len(), b.len());
        let Some(t) = u32_a(b, i + CHRONO.len() + 1) else { continue };
        if let Some(prec) = precedent {
            if t < prec && prec - t <= 2 {
                ecoule += prec - t;
                if let Some(tick) = f.tick(i) {
                    out.push((tick, ecoule));
                }
            }
        }
        precedent = Some(t);
    }
    out
}

/// Secondes de jeu écoulées (avec décimales) à un tick, d'après l'horloge
pub fn ecoule_a(horloge: &[(u32, u32)], tick: u32) -> Option<f64> {
    let i = horloge.partition_point(|h| h.0 <= tick);
    let (a, b) = match (i.checked_sub(1).map(|j| horloge[j]), horloge.get(i).copied()) {
        (Some(a), Some(b)) => (a, b),
        (Some(a), None) => return Some(a.1 as f64),
        (None, Some(b)) => return Some(b.1 as f64),
        (None, None) => return None,
    };
    let part = if b.0 > a.0 { (tick - a.0) as f64 / (b.0 - a.0) as f64 } else { 0.0 };
    Some(a.1 as f64 + part * (b.1 as f64 - a.1 as f64))
}

/// Joueurs d'une partie avant la fin de la première manche (replay en cours d'écriture)
#[derive(Serialize, Clone, Debug, Default)]
pub struct Lobby {
    pub partie: String,
    pub map: Option<String>,
    pub moi: Option<String>,
    pub joueurs: Vec<JoueurLobby>,
}

#[derive(Serialize, Clone, Debug)]
pub struct JoueurLobby {
    pub pseudo: String,
    pub profil: String,
    pub equipe: u8,
    pub operateur: Option<String>,
    /// 5 toi, 3 ton groupe, 2 coéquipier, 1 adversaire (0 inconnu)
    pub lien: u8,
}

/// Lobby d'après le début d'un replay : joueurs dans l'ordre de l'instantané (5 premiers = une équipe),
/// avec leur lien avec toi, leur profil et leur opérateur
pub fn lobby(donnees: &[u8], m: &crate::replays_r6::Manche, partie: &str) -> Option<Lobby> {
    let fin = donnees.len().min(3_000_000);
    let mut noms: Vec<(usize, String)> = Vec::new();
    let mut p = trouver(donnees, NOM, 0, fin);
    while let Some(i) = p {
        if let (Some(&n), true) = (donnees.get(i + 5), true) {
            if let Some(s) = donnees.get(i + 6..i + 6 + n as usize).filter(|_| n > 0) {
                let nom = String::from_utf8_lossy(s).into_owned();
                if !noms.iter().any(|(_, x)| x == &nom) {
                    noms.push((i, nom));
                }
            }
        }
        p = trouver(donnees, NOM, i + 5, fin);
    }
    if noms.len() < 2 {
        return None;
    }
    let joueurs = noms
        .iter()
        .enumerate()
        .map(|(k, (i, nom))| {
            let suivant = noms.get(k + 1).map_or((i + 8000).min(fin), |x| x.0);
            let lien = trouver(donnees, LIEN, *i, suivant).and_then(|q| donnees.get(q + 6)).copied().unwrap_or(0);
            let j = m.joueurs.iter().find(|j| &j.pseudo == nom);
            JoueurLobby {
                pseudo: nom.clone(),
                profil: j.map(|j| j.profil.clone()).unwrap_or_default(),
                equipe: u8::from(k >= 5),
                operateur: j.and_then(|j| j.operateur.clone()),
                lien,
            }
        })
        .collect();
    Some(Lobby { partie: partie.into(), map: m.map.clone(), moi: m.moi.clone(), joueurs })
}

fn u16_a(b: &[u8], p: usize) -> Option<u16> {
    Some(u16::from_le_bytes(b.get(p..p + 2)?.try_into().ok()?))
}
fn u32_a(b: &[u8], p: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(p..p + 4)?.try_into().ok()?))
}
fn f32_a(b: &[u8], p: usize) -> Option<f32> {
    Some(f32::from_le_bytes(b.get(p..p + 4)?.try_into().ok()?))
}

/// Prochaine occurrence de `motif` dans `b[debut..fin]`
fn trouver(b: &[u8], motif: &[u8], debut: usize, fin: usize) -> Option<usize> {
    let fin = fin.min(b.len());
    if debut >= fin || motif.is_empty() {
        return None;
    }
    let premier = motif[0];
    let mut i = debut;
    while i + motif.len() <= fin {
        let k = b[i..fin - motif.len() + 1].iter().position(|&x| x == premier)?;
        i += k;
        if &b[i..i + motif.len()] == motif {
            return Some(i);
        }
        i += 1;
    }
    None
}

#[derive(Clone, Copy)]
struct Bloc {
    section: usize,
    tick: u32,
    debut: usize,
    fin: usize,
}

struct Flux<'a> {
    b: &'a [u8],
    debut: usize,
    /// (début, fin) de chaque section
    sections: Vec<(usize, usize)>,
    blocs: Vec<Bloc>,
}

/// Sections à partir de `p` : en-tête de 33 octets puis blocs jusqu'au bloc vide
fn sections(b: &[u8], mut p: usize, limite: usize) -> (Vec<(usize, usize)>, Vec<Bloc>) {
    let (mut secs, mut blocs) = (Vec::new(), Vec::new());
    let limite = limite.min(b.len());
    while p + 45 <= limite {
        let (mut q, mut n, mut dernier) = (p + 33, 0, None::<u32>);
        while q + 12 <= limite {
            let (Some(tick), Some(taille), Some(zero)) = (u32_a(b, q), u32_a(b, q + 4), u32_a(b, q + 8)) else { break };
            let taille = taille as usize;
            if zero != 0 || q + 12 + taille > limite || dernier.is_some_and(|d| tick < d) {
                break;
            }
            dernier = Some(tick);
            n += 1;
            if taille == 0 {
                q += 12;
                break;
            }
            blocs.push(Bloc { section: secs.len(), tick, debut: q + 12, fin: q + 12 + taille });
            q += 12 + taille;
        }
        if n == 0 {
            break;
        }
        secs.push((p, q));
        p = q;
    }
    (secs, blocs)
}

/// Les paquets d'un bloc du flux des objets le remplissent-ils exactement ?
fn remplit(b: &[u8], debut: usize, fin: usize) -> bool {
    let Some(n) = u16_a(b, debut) else { return false };
    let mut q = debut + 2;
    for _ in 0..n {
        let Some(t) = u32_a(b, q + 8) else { return false };
        if q + 12 > fin {
            return false;
        }
        q += 12 + t as usize;
    }
    q == fin
}

impl<'a> Flux<'a> {
    fn ouvrir(b: &'a [u8]) -> Option<Self> {
        let mut p = trouver(b, POSITION, 0, b.len());
        while let Some(i) = p {
            if let Some(s) = i.checked_sub(1 + 12 + 2 + 12 + 33) {
                let (secs, blocs) = sections(b, s, s + 4_000_000);
                if !secs.is_empty() && secs[0].0 == s && blocs.iter().filter(|k| k.section == 0).count() >= 3 && blocs.iter().take(3).all(|k| remplit(b, k.debut, k.fin)) {
                    let (sections, blocs) = sections(b, s, b.len());
                    return Some(Flux { b, debut: s, sections, blocs });
                }
            }
            p = trouver(b, POSITION, i + 3, b.len());
        }
        None
    }

    /// Tick du bloc qui contient `pos` (None dans l'instantané)
    fn tick(&self, pos: usize) -> Option<u32> {
        let i = self.blocs.partition_point(|k| k.debut <= pos).checked_sub(1)?;
        let k = self.blocs[i];
        (pos < k.fin).then_some(k.tick)
    }

    fn paquets(&self, k: Bloc) -> Vec<(u32, usize, usize)> {
        let b = self.b;
        let mut out = Vec::new();
        let Some(n) = u16_a(b, k.debut) else { return out };
        let mut q = k.debut + 2;
        for _ in 0..n {
            let (Some(obj), Some(taille)) = (u32_a(b, q), u32_a(b, q + 8)) else { break };
            let taille = taille as usize;
            if q + 12 + taille > k.fin {
                break;
            }
            out.push((obj, q + 12, taille));
            q += 12 + taille;
        }
        out
    }
}

/// Position du corps à un tick : (tick, x, y, z, cap en degrés ou NaN)
#[derive(Clone, Copy)]
struct Point {
    tick: u32,
    x: f32,
    y: f32,
    z: f32,
    cap: f32,
}

struct Trace {
    points: Vec<Point>,
    plus_gros: usize,
}

fn traces(f: &Flux) -> HashMap<u32, Trace> {
    let b = f.b;
    let mut out: HashMap<u32, Trace> = HashMap::new();
    for k in f.blocs.iter().filter(|k| k.section == 0) {
        for (obj, q, n) in f.paquets(*k) {
            if n < 18 || b.get(q + 1..q + 4) != Some(POSITION) || b[q + 4] & 0x80 == 0 {
                continue;
            }
            let (Some(x), Some(y), Some(z)) = (f32_a(b, q + 6), f32_a(b, q + 10), f32_a(b, q + 14)) else { continue };
            if !(x.is_finite() && y.is_finite() && z.is_finite()) || x.abs().max(y.abs()).max(z.abs()) > 5000.0 || (x == 0.0 && y == 0.0) {
                continue;
            }
            let mut cap = f32::NAN;
            if n >= 38 {
                if let (Some(a), Some(c), Some(qz), Some(qw)) = (f32_a(b, q + 22), f32_a(b, q + 26), f32_a(b, q + 30), f32_a(b, q + 34)) {
                    if (qz.hypot(qw) - 1.0).abs() < 0.02 && a.abs() < 0.05 && c.abs() < 0.05 {
                        cap = (2.0 * qz.atan2(qw)).to_degrees();
                    }
                }
            }
            let t = out.entry(obj).or_insert(Trace { points: Vec::new(), plus_gros: 0 });
            t.points.push(Point { tick: k.tick, x, y, z, cap });
            t.plus_gros = t.plus_gros.max(n);
        }
    }
    out
}

struct Acteur {
    pseudo: String,
    equipe: u8,
    pid: Option<u64>,
    corps: Option<u32>,
    pv_obj: Option<u32>,
    pv_depart: Option<u32>,
    lien: u8,
}

/// Dernière position connue avant `t`, avec le dernier cap valide (40 points en arrière au plus)
fn etat(points: &[Point], t: u32) -> Option<Point> {
    let i = points.partition_point(|p| p.tick <= t).checked_sub(1)?;
    let mut e = points[i];
    let mut k = i;
    while e.cap.is_nan() && k > 0 && i - k < 40 {
        k -= 1;
        e.cap = points[k].cap;
    }
    Some(e)
}

/// Bilan des dégâts d'une manche, d'après le flux décompressé du replay et la manche déjà lue
/// `historique` : coups non finaux des manches précédentes par « pseudo|opérateur » (complété ici), pour trouver
/// le dégât de base de chaque tireur
pub fn bilan(donnees: &[u8], m: &crate::replays_r6::Manche, historique: &mut HashMap<String, Vec<u32>>) -> Option<Bilan> {
    let f = Flux::ouvrir(donnees)?;
    let b = f.b;
    let tr = traces(&f);
    let s0 = *f.sections.first()?;

    // Joueurs dans l'ordre de l'instantané (bloc « nom ») : identifiant 64 bits
    let mut noms: Vec<(usize, String)> = Vec::new();
    let mut p = trouver(b, NOM, 0, f.debut);
    while let Some(i) = p {
        if let Some(&n) = b.get(i + 5) {
            if let Some(s) = b.get(i + 6..i + 6 + n as usize) {
                if n > 0 {
                    noms.push((i, String::from_utf8_lossy(s).into_owned()));
                }
            }
        }
        p = trouver(b, NOM, i + 5, f.debut);
    }
    let mut acteurs: Vec<Acteur> = Vec::new();
    for (k, (i, nom)) in noms.iter().enumerate() {
        if acteurs.iter().any(|a| &a.pseudo == nom) {
            continue;
        }
        let fin = noms.get(k + 1).map(|x| x.0).unwrap_or((i + 8000).min(f.debut));
        let pid = trouver(b, ID_JOUEUR, *i, fin).and_then(|q| Some(u64::from_le_bytes(b.get(q + 5..q + 13)?.try_into().ok()?)));
        // Équipes : les 5 premiers blocs puis les 5 suivants (vérifié sur 53 manches)
        let equipe = u8::from(acteurs.len() >= 5);
        let lien = trouver(b, LIEN, *i, fin).and_then(|q| b.get(q + 6)).copied().unwrap_or(0);
        acteurs.push(Acteur { pseudo: nom.clone(), equipe, pid, corps: None, pv_obj: None, pv_depart: None, lien });
    }
    if acteurs.len() < 2 {
        return None;
    }

    // Corps : l'objet mobile dont un paquet porte l'identifiant du joueur et dépasse 800 octets
    let blocs0: Vec<Bloc> = f.blocs.iter().copied().filter(|k| k.section == 0).collect();
    for a in acteurs.iter_mut() {
        let Some(pid) = a.pid else { continue };
        let cle = pid.to_le_bytes();
        let mut p = trouver(b, &cle, s0.0, s0.1);
        while let Some(i) = p {
            if let Some(n) = blocs0.partition_point(|k| k.debut <= i).checked_sub(1) {
                if i < blocs0[n].fin {
                    if let Some((obj, _, _)) = f.paquets(blocs0[n]).into_iter().find(|(_, q, t)| *q <= i && i < q + t) {
                        if tr.get(&obj).is_some_and(|t| t.plus_gros >= 800) {
                            a.corps = Some(obj);
                            break;
                        }
                    }
                }
            }
            p = trouver(b, &cle, i + 1, s0.1);
        }
    }

    // PV : l'objet mis à jour juste avant le bloc du joueur dans l'instantané, puis ses changements datés
    let mut maj: Vec<(u32, u32, u32)> = Vec::new(); // (tick, objet, valeur)
    let mut p = trouver(b, PV, 0, b.len());
    while let Some(i) = p {
        p = trouver(b, PV, i + 8, b.len());
        let (Some(debut), Some(&n)) = (i.checked_sub(5), b.get(i + 8)) else { continue };
        if b[debut] != 0x23 || b[i - 1] != 0xF0 || !matches!(n, 1 | 2 | 4) {
            continue;
        }
        let obj = u32_a(b, debut + 1).unwrap_or(0);
        let Some(v) = b.get(i + 9..i + 9 + n as usize) else { continue };
        let v = v.iter().rev().fold(0u32, |acc, &x| (acc << 8) | x as u32);
        match f.tick(debut) {
            Some(t) => maj.push((t, obj, v)),
            None => {
                if let Some((_, nom)) = noms.iter().find(|(q, _)| *q > debut) {
                    if let Some(a) = acteurs.iter_mut().find(|a| &a.pseudo == nom && a.pv_obj.is_none()) {
                        a.pv_obj = Some(obj);
                        a.pv_depart = Some(v);
                    }
                }
            }
        }
    }
    let pv_objets: Vec<u32> = acteurs.iter().filter_map(|a| a.pv_obj).collect();
    let debut_evenements = f.sections.get(1).map_or(f.debut, |s| s.0);
    // Compteurs de la partie (score, kills, assists) : l'objet qui les porte précède le bloc du joueur dans l'instantané
    let mut compteurs: HashMap<u32, (String, Compteurs)> = HashMap::new();
    for (i, obj) in enregistrements(b, 0, f.debut) {
        let champs = champs_objet(b, i);
        if !champs.iter().any(|(c, _)| *c == KILLS || *c == ASSISTS) || compteurs.contains_key(&obj) {
            continue;
        }
        let Some((_, nom)) = noms.iter().find(|(q, _)| *q > i) else { continue };
        if compteurs.values().any(|(n, _)| n == nom) {
            continue;
        }
        compteurs.insert(obj, (nom.clone(), Compteurs::default()));
    }
    for (i, obj) in enregistrements(b, 0, f.debut).chain(enregistrements(b, debut_evenements, b.len())) {
        let est_pv = pv_objets.contains(&obj);
        if !est_pv && !compteurs.contains_key(&obj) {
            continue;
        }
        for (champ, v) in champs_objet(b, i) {
            if let Some((_, c)) = compteurs.get_mut(&obj) {
                match champ {
                    SCORE => c.score = v,
                    KILLS => c.kills = v,
                    ASSISTS => c.assists = v,
                    _ => {}
                }
            }
            // Mort sans passage des PV à 0 (tué d'une balle, souvent à la tête) : seul l'état du joueur passe à 4.
            // Les PV restants deviennent alors le coup final.
            if est_pv && champ == ETAT && v == ETAT_MORT as u32 && i >= debut_evenements {
                if let Some(t) = f.tick(i) {
                    maj.push((t, obj, MORT));
                }
            }
        }
    }
    // Dans un même tick, les PV avant l'état
    maj.sort_by_key(|x| (x.0, x.2 == MORT));

    // Killfeed daté : premier kill de chaque victime
    let mut feed: Vec<(u32, String, String)> = Vec::new();
    let mut p = trouver(b, KILLFEED, f.debut, b.len());
    while let Some(i) = p {
        p = trouver(b, KILLFEED, i + 5, b.len());
        let j = i + 5 + 38;
        if b.get(j) != Some(&0) {
            continue;
        }
        let lire = |q: usize| -> Option<(String, usize)> {
            let n = *b.get(q)? as usize;
            Some((String::from_utf8_lossy(b.get(q + 1..q + 1 + n)?).into_owned(), q + 1 + n))
        };
        let Some((tueur, k)) = lire(j + 6) else { continue };
        let Some((victime, _)) = lire(k + 15) else { continue };
        let Some(t) = f.tick(i) else { continue };
        if !victime.is_empty() && !feed.iter().any(|x| x.2 == victime) {
            feed.push((t, tueur, victime));
        }
    }

    // Attribution de chaque perte de PV
    let vide: Vec<Point> = Vec::new();
    let points = |a: &Acteur| a.corps.and_then(|o| tr.get(&o)).map(|t| &t.points).unwrap_or(&vide);
    let mut prec: HashMap<u32, u32> = HashMap::new();
    let mut mort_t: HashMap<String, u32> = HashMap::new();
    let mut coups: Vec<(u32, Coup)> = Vec::new();
    for (t, obj, v) in maj {
        let v = if v == MORT { 0 } else { v };
        let Some(vi) = acteurs.iter().position(|a| a.pv_obj == Some(obj)) else { continue };
        let victime = &acteurs[vi];
        let Some(avant) = prec.insert(obj, v).or(victime.pv_depart) else { continue };
        if v >= avant {
            continue;
        }
        let kill = feed.iter().find(|x| x.2 == victime.pseudo && x.0 + 5 >= t && x.0 < t + 400);
        let tueur_feed = kill.map(|x| x.1.clone());
        // Ennemis vivants (ou morts depuis moins de 20 ticks) qui visaient la victime : (score, écart latéral, pseudo)
        let mut cands: Vec<(f32, f32, &str)> = Vec::new();
        if let Some(cible) = etat(points(victime), t) {
            for a in acteurs.iter().filter(|a| a.equipe != victime.equipe) {
                if mort_t.get(&a.pseudo).is_some_and(|&m| t > m + 20) {
                    continue;
                }
                let Some(e) = etat(points(a), t) else { continue };
                if e.cap.is_nan() {
                    continue;
                }
                let d = ((cible.x - e.x).powi(2) + (cible.y - e.y).powi(2) + (cible.z - e.z).powi(2)).sqrt();
                let angle = (cible.y - e.y).atan2(cible.x - e.x).to_degrees();
                let ecart = ((e.cap + 90.0 - angle + 180.0).rem_euclid(360.0) - 180.0).abs();
                let lateral = d * ecart.min(90.0).to_radians().sin();
                let age = t.saturating_sub(e.tick).saturating_sub(8) as f32;
                cands.push((lateral + PENALITE * age, lateral, a.pseudo.as_str()));
            }
        }
        cands.sort_by(|x, y| x.0.total_cmp(&y.0));
        let nette = cands.first().is_some_and(|c| c.0 <= SEUIL) && (cands.len() < 2 || cands[1].0 - cands[0].0 > 0.4);
        let alignes: Vec<_> = cands.iter().filter(|c| c.1 <= 1.0).collect();
        let (tireur, certitude) = if v == 0 && tueur_feed.is_some() {
            (tueur_feed.clone(), "feed")
        } else if nette {
            (Some(cands[0].2.to_string()), "visée")
        } else if let Some(k) = tueur_feed.as_ref().filter(|k| cands.iter().any(|c| c.2 == k.as_str() && c.0 <= 3.0 * SEUIL)) {
            (Some(k.clone()), "visée")
        } else if cands.first().is_some_and(|c| c.0 <= SEUIL) {
            (Some(cands[0].2.to_string()), "visée")
        } else if alignes.len() == 1 {
            (Some(alignes[0].2.to_string()), "visée")
        } else if let Some((_, c)) = coups.iter().rev().find(|(tc, c)| c.victime == victime.pseudo && c.tireur.is_some() && t - tc <= 60) {
            (c.tireur.clone(), "suite")
        } else if let Some(k) = kill.filter(|k| k.0 <= t + 90) {
            // Achevée dans les 3 s par le même joueur
            (Some(k.1.clone()), "suite")
        } else {
            (None, "inconnu")
        };
        let victime_nom = victime.pseudo.clone();
        if v == 0 {
            mort_t.insert(victime_nom.clone(), t);
        }
        coups.push((t, Coup { tireur, victime: victime_nom, degats: avant - v, certitude, final_: v == 0, tete: 0, corps: 0, membres: 0, balles: [0; 3], tick: t }));
    }

    let mut coups: Vec<Coup> = coups.into_iter().map(|(_, c)| c).collect();

    // Zones touchées : la tête vient du killfeed (coup final), le corps et les membres du rapport au dégât de base
    let cle = |pseudo: &str| format!("{pseudo}|{}", m.joueurs.iter().find(|j| j.pseudo == pseudo).map_or(0, |j| j.operateur_id));
    for c in coups.iter().filter(|c| !c.final_ && c.degats > 3) {
        if let Some(t) = &c.tireur {
            let h = historique.entry(cle(t)).or_default();
            h.push(c.degats);
            if h.len() > 80 {
                h.remove(0);
            }
        }
    }
    for c in coups.iter_mut() {
        let base = c.tireur.as_deref().and_then(|t| historique.get(&cle(t))).and_then(|h| degat_de_base(h));
        let tete = m.kills.iter().any(|k| k.victime == c.victime && k.headshot && Some(&k.tueur) == c.tireur.as_ref());
        let ([t, co, me], n) = zones(c.degats, base, c.final_, tete);
        (c.tete, c.corps, c.membres, c.balles) = (t, co, me, n);
    }
    // Assists : avoir touché une victime achevée par un coéquipier (une fois par victime)
    let equipe_de = |n: &str| acteurs.iter().find(|a| a.pseudo == n).map(|a| a.equipe);
    let mut assists: HashMap<&str, u32> = HashMap::new();
    for k in &m.kills {
        let mut vus: Vec<&str> = Vec::new();
        for c in coups.iter().filter(|c| c.victime == k.victime) {
            let Some(t) = c.tireur.as_deref() else { continue };
            if t != k.tueur && equipe_de(t).is_some() && equipe_de(t) == equipe_de(&k.tueur) && !vus.contains(&t) {
                vus.push(t);
                *assists.entry(t).or_default() += 1;
            }
        }
    }
    let joueurs = acteurs
        .iter()
        .map(|a| JoueurDegats {
            pseudo: a.pseudo.clone(),
            profil: m.joueurs.iter().find(|j| j.pseudo == a.pseudo).map(|j| j.profil.clone()).unwrap_or_default(),
            lien: a.lien,
            kills_tete: m.kills.iter().filter(|k| k.tueur == a.pseudo && k.headshot).count() as u32,
            assists: assists.get(a.pseudo.as_str()).copied().unwrap_or(0),
            partie: compteurs.values().find(|(n, _)| n == &a.pseudo).map(|(_, c)| *c),
            equipe: a.equipe,
            operateur: m.joueurs.iter().find(|j| j.pseudo == a.pseudo).and_then(|j| j.operateur.clone()),
            inflige: coups.iter().filter(|c| c.tireur.as_deref() == Some(a.pseudo.as_str())).map(|c| c.degats).sum(),
            recu: coups.iter().filter(|c| c.victime == a.pseudo).map(|c| c.degats).sum(),
            kills: m.kills.iter().filter(|k| k.tueur == a.pseudo).count() as u32,
            mort: m.kills.iter().any(|k| k.victime == a.pseudo) || mort_t.contains_key(&a.pseudo),
        })
        .collect();
    let (nous, eux, gagnee) = match m.mon_equipe_entete.map(|e| e as usize & 1) {
        Some(i) => {
            let change = m.scores != m.scores_avant;
            (m.scores[i], m.scores[1 - i], change.then(|| m.scores[i] > m.scores_avant[i]))
        }
        None => (0, 0, None),
    };
    let attaque = m.mon_operateur().and_then(|j| crate::replays_r6::OPERATEURS.iter().find(|o| o.0 == j.operateur_id)).and_then(|o| o.2);
    let feed = feed.iter().map(|(t, _, v)| (*t, v.clone())).collect();
    let horloge = horloge(&f);
    let corps: HashMap<String, u32> = acteurs.iter().filter_map(|a| Some((a.pseudo.clone(), a.corps?))).collect();
    let gadgets = gadgets(&f, &tr, m, &corps);
    Some(Bilan { partie: String::new(), map: m.map.clone(), manche: m.manche, moi: m.moi.clone(), nous, eux, gagnee, attaque, joueurs, coups, feed, horloge, gadgets })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn degat_de_base_et_zones() {
        // Tachanka : 60 au corps, 45 aux membres
        assert_eq!(degat_de_base(&[45, 45, 60, 45]), Some(60.0));
        // 45, 45, 60, 29 : pas 30 (qui ferait de chaque 45 deux balles aux membres)
        assert_eq!(degat_de_base(&[45, 45, 60, 29]), Some(60.0));
        // Deux balles dans le même tick comptées ensemble : 34 = 2 × 17
        assert_eq!(degat_de_base(&[17, 17, 34, 34, 34]), Some(17.0));
        // À égalité : le plus fort
        assert_eq!(degat_de_base(&[48, 60]), Some(60.0));
        assert_eq!(zones(45, Some(60.0), false, false), ([0, 0, 45], [0, 0, 1]));
        assert_eq!(zones(60, Some(60.0), false, false), ([0, 60, 0], [0, 1, 0]));
        assert_eq!(zones(105, Some(60.0), false, false), ([0, 60, 45], [0, 1, 1]));
        assert_eq!(zones(120, Some(60.0), false, false), ([0, 120, 0], [0, 2, 0]));
        // Coup final : tête si le killfeed le dit, sinon rogné par les PV restants → corps
        assert_eq!(zones(17, Some(60.0), true, true), ([17, 0, 0], [1, 0, 0]));
        assert_eq!(zones(17, Some(60.0), true, false), ([0, 17, 0], [0, 1, 0]));
        // Tireur inconnu du dégât de base : corps
        assert_eq!(zones(30, None, false, false), ([0, 30, 0], [0, 1, 0]));
    }
}
