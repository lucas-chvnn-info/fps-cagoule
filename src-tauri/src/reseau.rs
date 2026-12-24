// Connexion internet : test de ping (API ICMP de Windows, sans console) et carte réseau utilisée.

use crate::stats;
use serde::Serialize;
use std::net::Ipv4Addr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE;
use windows_sys::Win32::NetworkManagement::IpHelper::{
    FreeMibTable, GetBestRoute, GetIfTable2, IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho, ICMP_ECHO_REPLY, IP_SUCCESS, MIB_IF_ROW2, MIB_IPFORWARDROW,
};
use windows_sys::Win32::NetworkManagement::Ndis::{IfOperStatusUp, NdisPhysicalMediumNative802_11};

const INTERNET: Ipv4Addr = Ipv4Addr::new(1, 1, 1, 1);
const NB_PINGS: usize = 25;

#[derive(Serialize)]
pub struct ResultatPing {
    pub cible: String,
    pub adresse: String,
    pub moyenne: Option<f64>,
    pub min: Option<u32>,
    pub max: Option<u32>,
    pub gigue: Option<f64>,
    pub pertes: f64,
}

fn adresse(ip: Ipv4Addr) -> u32 {
    u32::from_ne_bytes(ip.octets())
}

fn route() -> Option<MIB_IPFORWARDROW> {
    let mut route: MIB_IPFORWARDROW = unsafe { std::mem::zeroed() };
    (unsafe { GetBestRoute(adresse(INTERNET), 0, &mut route) } == 0).then_some(route)
}

fn interface_internet() -> Option<u32> {
    route().map(|r| r.dwForwardIfIndex)
}

/// Adresse de la box (passerelle utilisée pour aller sur Internet).
fn passerelle() -> Option<Ipv4Addr> {
    route().filter(|r| r.dwForwardNextHop != 0).map(|r| Ipv4Addr::from(r.dwForwardNextHop.to_ne_bytes()))
}

/// Ping vers Internet, un par un, et la carte réseau par où il passe
pub struct Sonde {
    poignee: windows_sys::Win32::Foundation::HANDLE,
    pub interface: Option<u32>,
}

impl Sonde {
    pub fn ouvrir() -> Option<Self> {
        let poignee = unsafe { IcmpCreateFile() };
        (poignee != INVALID_HANDLE_VALUE).then(|| Self { poignee, interface: interface_internet() })
    }

    pub fn ping(&self) -> Option<u32> {
        ping(self.poignee, INTERNET)
    }
}

impl Drop for Sonde {
    fn drop(&mut self) {
        unsafe { IcmpCloseHandle(self.poignee) };
    }
}

fn mesurer(ip: Ipv4Addr) -> Vec<Option<u32>> {
    unsafe {
        let h = IcmpCreateFile();
        if h == INVALID_HANDLE_VALUE {
            return vec![None; NB_PINGS];
        }
        let mut mesures = Vec::with_capacity(NB_PINGS);
        for i in 0..NB_PINGS {
            mesures.push(ping(h, ip));
            if i + 1 < NB_PINGS {
                thread::sleep(Duration::from_millis(100));
            }
        }
        IcmpCloseHandle(h);
        mesures
    }
}

/// Ping de la box et d'Internet en parallèle (environ 3 secondes).
pub fn tester() -> Vec<ResultatPing> {
    let mut cibles = Vec::new();
    if let Some(gw) = passerelle() {
        cibles.push(("Ta box".to_string(), gw));
    }
    cibles.push(("Internet (Cloudflare)".to_string(), INTERNET));
    let fils: Vec<_> = cibles.into_iter().map(|(nom, ip)| (nom, ip, thread::spawn(move || mesurer(ip)))).collect();
    fils.into_iter()
        .map(|(cible, ip, fil)| {
            let mesures = fil.join().unwrap_or_default();
            let r = stats::resumer_ping(&mesures);
            ResultatPing {
                cible,
                adresse: ip.to_string(),
                moyenne: r.as_ref().map(|r| r.moyenne),
                min: r.as_ref().map(|r| r.min),
                max: r.as_ref().map(|r| r.max),
                gigue: r.as_ref().map(|r| r.gigue),
                pertes: r.map_or(100.0, |r| r.pertes),
            }
        })
        .collect()
}

#[derive(Serialize)]
pub struct PingRegion {
    pub id: String,
    pub ms: Option<f64>,
}

/// Temps d'un aller-retour vers chaque région de serveurs, toutes en même temps (2 secondes au plus en général) :
/// durée d'ouverture d'une connexion, sans rien envoyer.
pub fn regions(ids: Vec<String>) -> Vec<PingRegion> {
    let fils: Vec<_> = ids.into_iter().filter_map(|id| hote(&id).map(|h| (id, h))).take(24).map(|(id, h)| thread::spawn(move || PingRegion { ms: ouverture(&h), id })).collect();
    fils.into_iter().filter_map(|f| f.join().ok()).collect()
}

/// Serveur d'une région ; None si l'identifiant n'en est pas un
fn hote(id: &str) -> Option<String> {
    let valide = !id.is_empty() && id.len() < 24 && id.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-');
    valide.then(|| format!("dynamodb.{id}.amazonaws.com"))
}

#[derive(Serialize)]
pub struct Trajet {
    pub etapes: Vec<crate::trajet::Etape>,
    /// Aller-retour complet jusqu'au serveur
    pub arrivee: Option<f64>,
}

/// Les routeurs traversés jusqu'à une région, et le temps pour les atteindre
pub fn trajet(id: &str) -> Result<Trajet, String> {
    use std::net::{SocketAddr, ToSocketAddrs};
    let h = hote(id).ok_or("Région inconnue")?;
    let ip = (h.as_str(), 443).to_socket_addrs().ok().and_then(|mut l| l.find_map(|a| if let SocketAddr::V4(a) = a { Some(*a.ip()) } else { None })).ok_or("Pas de connexion Internet")?;
    let (etapes, arrivee) = thread::scope(|s| {
        let a = s.spawn(|| ouverture(&h));
        (crate::trajet::suivre(ip), a.join().ok().flatten())
    });
    Ok(Trajet { etapes, arrivee })
}

/// Meilleur de quatre essais, le plus proche du vrai temps de trajet
fn ouverture(hote: &str) -> Option<f64> {
    use std::net::{TcpStream, ToSocketAddrs};
    let adresse = (hote, 443).to_socket_addrs().ok()?.find(|a| a.is_ipv4())?;
    let mut meilleur: Option<f64> = None;
    for _ in 0..4 {
        let debut = Instant::now();
        // Une région muette n'est pas réessayée
        TcpStream::connect_timeout(&adresse, Duration::from_millis(1500)).ok()?;
        let ms = debut.elapsed().as_secs_f64() * 1000.0;
        meilleur = Some(meilleur.map_or(ms, |m| m.min(ms)));
    }
    meilleur
}

/// Aller-retour vers Internet sans ping, pour les réseaux qui les bloquent : durée d'ouverture d'une connexion
pub fn aller_retour() -> Option<u32> {
    let debut = Instant::now();
    std::net::TcpStream::connect_timeout(&(INTERNET, 443).into(), Duration::from_millis(800)).ok()?;
    Some((debut.elapsed().as_secs_f64() * 1000.0).round().max(1.0) as u32)
}

/// Un ping, ou None sans réponse en une seconde
fn ping(h: windows_sys::Win32::Foundation::HANDLE, ip: Ipv4Addr) -> Option<u32> {
    let donnees = *b"fps-cagoule-ping";
    let mut reponse = [0u64; (std::mem::size_of::<ICMP_ECHO_REPLY>() + 16 + 8) / 8 + 1];
    unsafe {
        let n = IcmpSendEcho(h, adresse(ip), donnees.as_ptr().cast(), donnees.len() as u16, std::ptr::null(), reponse.as_mut_ptr().cast(), std::mem::size_of_val(&reponse) as u32, 1000);
        let r = &*(reponse.as_ptr() as *const ICMP_ECHO_REPLY);
        (n > 0 && r.Status == IP_SUCCESS).then_some(r.RoundTripTime)
    }
}

/// Cherche qui télécharge, seulement quand la carte réseau travaille vraiment
#[derive(Default)]
struct Surveillance {
    avant: Option<(Instant, u32, (u32, u32))>,
    qui: Option<crate::debits::Suivi>,
}

impl Surveillance {
    fn passe(&mut self, seconde: u32) -> Option<crate::connexion::Charge> {
        let interface = interface_internet()?;
        let (maintenant, c) = (Instant::now(), crate::charge::compteurs(interface)?);
        let (t, _, a) = self.avant.replace((maintenant, interface, c)).filter(|x| x.1 == interface)?;
        let s = (maintenant - t).as_secs_f64().max(0.5);
        let mbps = |f: fn((u32, u32)) -> u32| f(c).wrapping_sub(f(a)) as f64 * 8.0 / 1e6 / s;
        let (recu, envoye) = (mbps(|x| x.0), mbps(|x| x.1));
        // Le jeu et un vocal restent loin en dessous
        if recu < 15.0 && envoye < 5.0 {
            self.qui = None;
            return None;
        }
        // Le premier relevé pose les compteurs, les suivants désignent le programme
        let Some(q) = &mut self.qui else {
            self.qui = Some(crate::debits::Suivi::commencer());
            return None;
        };
        let envoie = recu < 15.0;
        let prend = |d: &crate::debits::Debit| if envoie { d.envoye } else { d.recu };
        let d = q.relever().into_iter().max_by(|a, b| prend(a).total_cmp(&prend(b)))?;
        (prend(&d) >= if envoie { envoye } else { recu } * 0.4).then(|| crate::connexion::Charge { seconde: seconde.saturating_sub(s as u32), duree: s.round() as u32, mbps: prend(&d), nom: d.nom, envoie })
    }
}

/// Surveille la connexion pendant une partie : un ping à la box et un à Internet toutes les 3 secondes.
/// S'arrête tout seul quand il est lâché.
pub struct Veille {
    arret: Arc<AtomicBool>,
    releves: Arc<Mutex<Vec<crate::connexion::Releve>>>,
    charges: Arc<Mutex<Vec<crate::connexion::Charge>>>,
}

impl Veille {
    /// `jeu` : son programme, qui a le droit d'utiliser la connexion
    pub fn lancer(jeu: &str) -> Self {
        let v = Self { arret: Default::default(), releves: Default::default(), charges: Default::default() };
        let (arret, releves, charges, jeu) = (v.arret.clone(), v.releves.clone(), v.charges.clone(), jeu.to_string());
        let _ = thread::Builder::new().name("connexion".into()).spawn(move || {
            let h = unsafe { IcmpCreateFile() };
            if h == INVALID_HANDLE_VALUE {
                return;
            }
            let (debut, mut box_) = (Instant::now(), passerelle());
            let mut surveillance = Surveillance::default();
            while !arret.load(Ordering::Relaxed) {
                let seconde = debut.elapsed().as_secs() as u32;
                let maison = box_.and_then(|ip| ping(h, ip));
                let internet = ping(h, INTERNET);
                if let Ok(mut l) = releves.lock() {
                    l.push(crate::connexion::Releve { seconde, maison, internet });
                }
                if let Some(c) = surveillance.passe(seconde).filter(|c| !c.nom.eq_ignore_ascii_case(&jeu)) {
                    if let Ok(mut l) = charges.lock() {
                        l.push(c);
                    }
                }
                // Changement de réseau (câble branché, autre Wi-Fi) : la box n'est peut-être plus la même
                if maison.is_none() {
                    box_ = passerelle();
                }
                thread::sleep(Duration::from_secs(3));
            }
            unsafe { IcmpCloseHandle(h) };
        });
        v
    }

    pub fn bilan(self) -> Option<crate::connexion::Connexion> {
        let mut c = self.releves.lock().ok().and_then(|l| crate::connexion::analyser(&l))?;
        c.telecharge = self.charges.lock().ok().and_then(|l| crate::connexion::coupable(&l, &c.lags));
        Some(c)
    }
}

impl Drop for Veille {
    fn drop(&mut self) {
        self.arret.store(true, Ordering::Relaxed);
    }
}

/// Cartes réseau connectées (nom, Wi-Fi ou câble, vitesse).
#[derive(Serialize, Debug, PartialEq)]
pub struct CarteReseau {
    pub nom: String,
    pub description: String,
    pub vitesse: String,
    pub wifi: bool,
    /// Wi-Fi seulement : canal, et signal en dBm
    pub canal: Option<u32>,
    pub signal: Option<i32>,
}

/// « 1 Gbps », « 866.7 Mbps », comme Windows l'écrit
fn debit(bits: u64) -> String {
    let (v, unite) = match bits {
        1_000_000_000.. => (bits as f64 / 1e9, "Gbps"),
        1_000_000.. => (bits as f64 / 1e6, "Mbps"),
        _ => (bits as f64 / 1e3, "Kbps"),
    };
    format!("{} {unite}", (v * 10.0).round() / 10.0)
}

/// Parcourt les vraies cartes branchées, dans la table de Windows (PowerShell mettait près d'une seconde)
fn table<T>(f: impl Fn(&MIB_IF_ROW2) -> T) -> Result<Vec<T>, String> {
    let mut table = std::ptr::null_mut();
    if unsafe { GetIfTable2(&mut table) } != 0 || table.is_null() {
        return Err("Windows ne donne pas la liste des cartes réseau".into());
    }
    unsafe {
        let t = &*table;
        // Premier bit : vraie carte (pas un VPN, un filtre ou un pont)
        let l = std::slice::from_raw_parts(t.Table.as_ptr(), t.NumEntries as usize).iter().filter(|c| c.InterfaceAndOperStatusFlags._bitfield & 1 != 0 && c.OperStatus == IfOperStatusUp).map(f).collect();
        FreeMibTable(table as *const _);
        Ok(l)
    }
}

fn texte(t: &[u16]) -> String {
    String::from_utf16_lossy(&t[..t.iter().position(|c| *c == 0).unwrap_or(t.len())])
}

/// Nom et identifiant (« {1234…} ») de chaque carte branchée
pub fn identifiants() -> Vec<(String, String)> {
    table(|c| {
        let g = c.InterfaceGuid;
        let fin: String = g.data4.iter().enumerate().map(|(i, o)| if i == 2 { format!("-{o:02X}") } else { format!("{o:02X}") }).collect();
        (texte(&c.Alias), format!("{{{:08X}-{:04X}-{:04X}-{fin}}}", g.data1, g.data2, g.data3))
    })
    .unwrap_or_default()
}

pub fn cartes() -> Result<Vec<CarteReseau>, String> {
    let mut l = table(|c| {
        let description = texte(&c.Description);
        let d = description.to_lowercase();
        CarteReseau {
            nom: texte(&c.Alias),
            vitesse: debit(c.TransmitLinkSpeed),
            wifi: c.PhysicalMediumType == NdisPhysicalMediumNative802_11 || ["wi-fi", "wifi", "wireless"].iter().any(|m| d.contains(m)),
            description,
            canal: None,
            signal: None,
        }
    })?;
    if l.iter().any(|c| c.wifi) {
        for w in crate::wifi::lire() {
            if let Some(c) = l.iter_mut().find(|c| c.description == w.description) {
                (c.canal, c.signal) = (w.canal, w.signal);
            }
        }
    }
    Ok(l)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ps;
    use std::process::{Command, Stdio};

    #[test]
    fn telechargement_repere_pendant_une_partie() {
        let mut c = Command::new("curl.exe").args(["-s", "-o", "NUL", "--max-time", "25", "--limit-rate", "8M", "https://speed.cloudflare.com/__down?bytes=99000000", "https://speed.cloudflare.com/__down?bytes=99000000&n=2"]).stdout(Stdio::null()).spawn().expect("curl");
        let mut s = Surveillance::default();
        let mut l = Vec::new();
        for i in 0..5 {
            l.push(s.passe(i * 2));
            thread::sleep(Duration::from_secs(2));
        }
        let _ = c.kill();
        let _ = c.wait();
        println!("surveillance : {:?}", l.iter().map(|x| x.as_ref().map(|x| (x.nom.clone(), x.mbps.round(), x.duree))).collect::<Vec<_>>());
        // Le premier passage pose les compteurs de la carte, le deuxième ceux des programmes
        assert!(l[..2].iter().all(Option::is_none));
        assert!(l.iter().flatten().any(|x| x.nom.eq_ignore_ascii_case("curl.exe") && x.mbps > 10.0 && !x.envoie));
    }

    /// La table de Windows dit la même chose que Get-NetAdapter
    #[test]
    fn cartes_comme_powershell() {
        assert_eq!([debit(1_000_000_000), debit(866_700_000), debit(100_000_000), debit(2_500_000_000)], ["1 Gbps", "866.7 Mbps", "100 Mbps", "2.5 Gbps"]);
        let d = Instant::now();
        let mut l: Vec<_> = cartes().unwrap().into_iter().map(|c| (c.nom, c.description, c.vitesse)).collect();
        println!("LECTURE cartes réseau : {} µs, {l:?}", d.elapsed().as_micros());
        let ps = ps::json("ConvertTo-Json -Compress -Depth 3 -InputObject @(Get-NetAdapter -Physical | Where-Object Status -eq 'Up' | ForEach-Object { [ordered]@{ n = $_.Name; d = $_.InterfaceDescription; v = $_.LinkSpeed } })").unwrap();
        let mut attendu: Vec<_> = ps.as_array().unwrap().iter().map(|c| { let t = |k: &str| c[k].as_str().unwrap_or_default().to_string(); (t("n"), t("d"), t("v")) }).collect();
        l.sort();
        attendu.sort();
        assert_eq!(l, attendu);
    }

    #[test]
    fn veille_releve_et_s_arrete() {
        let v = Veille::lancer("jeu.exe");
        thread::sleep(Duration::from_millis(3500));
        let (l, arret) = (v.releves.clone(), v.arret.clone());
        assert!(!l.lock().unwrap().is_empty());
        assert!(v.bilan().is_none(), "trop court pour un bilan");
        assert!(arret.load(Ordering::Relaxed));
    }
}
