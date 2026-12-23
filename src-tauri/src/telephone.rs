// Le tableau de bord sur le téléphone : une petite page servie sur le réseau de la maison, lecture seule.
// Rien ne tourne tant que ce n'est pas activé, et rien n'est mesuré tant qu'aucun téléphone ne regarde.
// Chaque adresse commence par une clé secrète ; sans elle, ou hors du réseau local, la réponse est vide.

use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::SeqCst};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub const PORT: u16 = 47653;
/// Ports essayés à la suite si le premier est pris
pub const PORTS: u16 = 10;
const ENSEMBLE: usize = 8;
const DEMANDE_MAX: usize = 8192;

/// Clé acceptée : 20 à 64 lettres et chiffres
pub fn cle_valide(c: &str) -> bool {
    (20..=64).contains(&c.len()) && c.bytes().all(|o| o.is_ascii_alphanumeric())
}

/// Adresse de ce PC sur le réseau de la maison. Aucun paquet n'est envoyé.
pub fn adresse_locale() -> Option<Ipv4Addr> {
    let s = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    s.connect((Ipv4Addr::new(1, 1, 1, 1), 443)).ok()?;
    match s.local_addr().ok()?.ip() {
        IpAddr::V4(ip) if maison(ip.into()) => Some(ip),
        _ => None,
    }
}

fn maison(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => ip.is_private() || ip.is_loopback() || ip.is_link_local(),
        IpAddr::V6(_) => false,
    }
}

/// Fichier demandé, sans la clé : « GET /CLE/etat HTTP/1.1 » → « etat »
fn chemin<'a>(demande: &'a str, cle: &str) -> Option<&'a str> {
    let mut mots = demande.lines().next()?.split(' ');
    if mots.next()? != "GET" {
        return None;
    }
    let c = mots.next()?.split('?').next()?;
    c.strip_prefix('/')?.strip_prefix(cle)?.strip_prefix('/')
}

pub struct Contenu {
    /// Fichier de la page : type et octets
    pub fichier: fn(&str) -> Option<(&'static str, &'static [u8])>,
    /// Mesures du moment, en JSON
    pub etat: Box<dyn Fn() -> String + Send + Sync>,
    /// Plus personne ne regarde depuis 10 secondes
    pub silence: Box<dyn Fn() + Send + Sync>,
}

struct Partage {
    cle: String,
    contenu: Contenu,
    arret: AtomicBool,
    en_cours: AtomicUsize,
    regarde: AtomicBool,
    derniere: Mutex<Instant>,
}

pub struct Serveur {
    pub port: u16,
    partage: Arc<Partage>,
}

impl Serveur {
    pub fn lancer(premier: u16, cle: &str, contenu: Contenu) -> Result<Self, String> {
        if !cle_valide(cle) {
            return Err("Clé invalide".into());
        }
        let ecoute = (premier..premier.saturating_add(PORTS))
            .find_map(|p| TcpListener::bind((Ipv4Addr::UNSPECIFIED, p)).ok())
            .ok_or("Aucun port libre sur ce PC")?;
        let port = ecoute.local_addr().map_err(|e| e.to_string())?.port();
        let partage = Arc::new(Partage {
            cle: cle.into(),
            contenu,
            arret: AtomicBool::new(false),
            en_cours: AtomicUsize::new(0),
            regarde: AtomicBool::new(false),
            derniere: Mutex::new(Instant::now()),
        });
        let p = partage.clone();
        std::thread::Builder::new()
            .name("telephone".into())
            .spawn(move || {
                for c in ecoute.incoming() {
                    if p.arret.load(SeqCst) {
                        return;
                    }
                    let Ok(c) = c else {
                        std::thread::sleep(Duration::from_millis(200));
                        continue;
                    };
                    if !c.peer_addr().is_ok_and(|a| maison(a.ip())) || p.en_cours.load(SeqCst) >= ENSEMBLE {
                        continue;
                    }
                    p.en_cours.fetch_add(1, SeqCst);
                    let q = p.clone();
                    if std::thread::Builder::new().name("telephone-page".into()).spawn(move || servir(c, &q)).is_err() {
                        p.en_cours.fetch_sub(1, SeqCst);
                    }
                }
            })
            .map_err(|e| e.to_string())?;
        Ok(Self { port, partage })
    }
}

impl Drop for Serveur {
    fn drop(&mut self) {
        self.partage.arret.store(true, SeqCst);
        // Réveille le fil qui attend une connexion : il voit l'arrêt et rend le port
        let _ = TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, self.port)), Duration::from_millis(500));
    }
}

fn servir(mut c: TcpStream, p: &Arc<Partage>) {
    // Rendue même si la réponse échoue
    struct Place<'a>(&'a AtomicUsize);
    impl Drop for Place<'_> {
        fn drop(&mut self) {
            self.0.fetch_sub(1, SeqCst);
        }
    }
    let _place = Place(&p.en_cours);
    let Some(demande) = lire(&mut c) else { return };
    let trouve = chemin(&demande, &p.cle).and_then(|f| {
        if f == "etat" {
            veiller(p);
            Some(("application/json", (p.contenu.etat)().into_bytes()))
        } else {
            (p.contenu.fichier)(f).map(|(t, o)| (t, o.to_vec()))
        }
    });
    let (code, genre, corps) = match trouve {
        Some((g, o)) => ("200 OK", g, o),
        None => ("404 Not Found", "text/plain", vec![]),
    };
    let tete = format!(
        "HTTP/1.1 {code}\r\nContent-Type: {genre}; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\nContent-Security-Policy: default-src 'self'\r\n\r\n",
        corps.len()
    );
    let _ = c.set_write_timeout(Some(Duration::from_secs(3)));
    let _ = c.write_all(tete.as_bytes()).and_then(|_| c.write_all(&corps));
}

/// L'en-tête de la demande, ou rien si elle est trop longue ou trop lente
fn lire(c: &mut TcpStream) -> Option<String> {
    let (fin, mut recu, mut morceau) = (Instant::now() + Duration::from_secs(4), Vec::new(), [0u8; 1024]);
    while !recu.windows(4).any(|o| o == b"\r\n\r\n") {
        let reste = fin.checked_duration_since(Instant::now()).filter(|d| !d.is_zero())?;
        c.set_read_timeout(Some(reste)).ok()?;
        let n = c.read(&mut morceau).ok().filter(|n| *n > 0)?;
        recu.extend(&morceau[..n]);
        if recu.len() > DEMANDE_MAX {
            return None;
        }
    }
    String::from_utf8(recu).ok()
}

/// Un téléphone regarde : prévient quand il arrête, pour refermer les mesures
fn veiller(p: &Arc<Partage>) {
    *p.derniere.lock().unwrap() = Instant::now();
    if p.regarde.swap(true, SeqCst) {
        return;
    }
    let p = p.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(2));
        if p.derniere.lock().unwrap().elapsed() >= Duration::from_secs(10) || p.arret.load(SeqCst) {
            p.regarde.store(false, SeqCst);
            return (p.contenu.silence)();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    const CLE: &str = "abcdefghij0123456789";

    fn serveur(premier: u16) -> Serveur {
        let contenu = Contenu {
            fichier: |f| (f.is_empty()).then_some(("text/html", b"<p>page</p>".as_slice())),
            etat: Box::new(|| "{\"fps\":240}".into()),
            silence: Box::new(|| {}),
        };
        Serveur::lancer(premier, CLE, contenu).unwrap()
    }
    fn demander(port: u16, texte: &str) -> String {
        let mut c = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        c.write_all(texte.as_bytes()).unwrap();
        let mut r = String::new();
        let _ = c.read_to_string(&mut r);
        r
    }

    #[test]
    fn page_et_mesures_avec_la_cle_seulement() {
        let s = serveur(48100);
        let get = |c: &str| demander(s.port, &format!("GET {c} HTTP/1.1\r\nHost: x\r\n\r\n"));
        assert!(get(&format!("/{CLE}/")).ends_with("\r\n\r\n<p>page</p>"));
        assert!(get(&format!("/{CLE}/etat?x=1")).ends_with("{\"fps\":240}"));
        for c in ["/", "/etat", "/abcdefghij0123456788/etat", "/abcdefghij0123456789etat", &format!("/{CLE}/../config.json"), &format!("/{CLE}")] {
            let r = get(c);
            assert!(r.starts_with("HTTP/1.1 404") && r.ends_with("\r\n\r\n"), "{c} : {r}");
        }
        assert!(demander(s.port, &format!("POST /{CLE}/etat HTTP/1.1\r\n\r\n")).starts_with("HTTP/1.1 404"));
        assert_eq!(demander(s.port, &"x".repeat(DEMANDE_MAX + 2000)), "");
        assert_eq!(s.partage.en_cours.load(SeqCst), 0);
    }

    #[test]
    fn port_pris_puis_rendu() {
        let a = serveur(48200);
        let b = serveur(48200);
        assert_eq!((a.port, b.port), (48200, 48201));
        drop(a);
        std::thread::sleep(Duration::from_millis(300));
        assert_eq!(serveur(48200).port, 48200);
    }

    #[test]
    fn cles_et_reseau() {
        assert!(cle_valide(CLE));
        assert!(!cle_valide("trop-court") && !cle_valide("abcdefghij012345678/") && !cle_valide(&"a".repeat(65)));
        assert!(maison("192.168.1.20".parse().unwrap()) && maison("10.0.0.4".parse().unwrap()));
        assert!(!maison("8.8.8.8".parse().unwrap()) && !maison("::1".parse().unwrap()));
    }
}
