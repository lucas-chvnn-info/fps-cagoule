// Connexion internet : test de ping (API ICMP de Windows, sans console) et carte réseau utilisée.

use crate::{ps, stats};
use serde::Serialize;
use std::net::Ipv4Addr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE;
use windows_sys::Win32::NetworkManagement::IpHelper::{
    GetBestRoute, IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho, ICMP_ECHO_REPLY, IP_SUCCESS, MIB_IPFORWARDROW,
};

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
        (poignee != INVALID_HANDLE_VALUE).then(|| Self { poignee, interface: route().map(|r| r.dwForwardIfIndex) })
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
    let valide = |i: &String| i.len() < 24 && i.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-');
    let fils: Vec<_> = ids.into_iter().filter(valide).take(24).map(|id| thread::spawn(move || PingRegion { ms: ouverture(&format!("dynamodb.{id}.amazonaws.com")), id })).collect();
    fils.into_iter().filter_map(|f| f.join().ok()).collect()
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

/// Surveille la connexion pendant une partie : un ping à la box et un à Internet toutes les 3 secondes.
/// S'arrête tout seul quand il est lâché.
pub struct Veille {
    arret: Arc<AtomicBool>,
    releves: Arc<Mutex<Vec<crate::connexion::Releve>>>,
}

impl Veille {
    pub fn lancer() -> Self {
        let v = Self { arret: Default::default(), releves: Default::default() };
        let (arret, releves) = (v.arret.clone(), v.releves.clone());
        let _ = thread::Builder::new().name("connexion".into()).spawn(move || {
            let h = unsafe { IcmpCreateFile() };
            if h == INVALID_HANDLE_VALUE {
                return;
            }
            let (debut, mut box_) = (Instant::now(), passerelle());
            while !arret.load(Ordering::Relaxed) {
                let seconde = debut.elapsed().as_secs() as u32;
                let maison = box_.and_then(|ip| ping(h, ip));
                let internet = ping(h, INTERNET);
                if let Ok(mut l) = releves.lock() {
                    l.push(crate::connexion::Releve { seconde, maison, internet });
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
        self.releves.lock().ok().and_then(|l| crate::connexion::analyser(&l))
    }
}

impl Drop for Veille {
    fn drop(&mut self) {
        self.arret.store(true, Ordering::Relaxed);
    }
}

/// Cartes réseau connectées (nom, Wi-Fi ou câble, vitesse).
pub fn cartes() -> Result<serde_json::Value, String> {
    ps::json(
        "ConvertTo-Json -Compress -Depth 3 -InputObject @(Get-NetAdapter -Physical | Where-Object Status -eq 'Up' | ForEach-Object {
  [ordered]@{ nom = $_.Name; description = $_.InterfaceDescription; vitesse = $_.LinkSpeed
    wifi = ($_.PhysicalMediaType -match '802\\.11|Wireless') -or ($_.InterfaceDescription -match 'Wi-?Fi|Wireless') }
})",
    )
    .map(|v| if v.is_array() { v } else { serde_json::Value::Array(vec![v]) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn veille_releve_et_s_arrete() {
        let v = Veille::lancer();
        thread::sleep(Duration::from_millis(3500));
        let (l, arret) = (v.releves.clone(), v.arret.clone());
        assert!(!l.lock().unwrap().is_empty());
        assert!(v.bilan().is_none(), "trop court pour un bilan");
        assert!(arret.load(Ordering::Relaxed));
    }
}
