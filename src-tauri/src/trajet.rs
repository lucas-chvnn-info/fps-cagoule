// Le trajet d'un ping jusqu'à une région de serveurs : chaque routeur traversé et le temps pour l'atteindre
// (même principe que « tracert », toutes les étapes en même temps : deux à trois secondes au lieu d'une minute).

use serde::Serialize;
use std::net::Ipv4Addr;

const ETAPES: u8 = 24;
const ESSAIS: usize = 4;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Etape {
    pub rang: u8,
    pub ip: Option<String>,
    /// Nom donné par son propriétaire (« ae12.zrh.swisscom.com »)
    pub nom: Option<String>,
    /// Meilleur essai
    pub ms: Option<u32>,
    #[serde(skip)]
    arrivee: bool,
}

/// S'arrête à la destination ; les silences de la fin (serveur qui ne répond pas aux pings) ne comptent pas
fn couper(mut l: Vec<Etape>) -> Vec<Etape> {
    l.sort_by_key(|e| e.rang);
    if let Some(i) = l.iter().position(|e| e.arrivee) {
        l.truncate(i + 1);
    }
    while l.last().is_some_and(|e| e.ip.is_none()) {
        l.pop();
    }
    l
}

#[cfg(windows)]
mod windows {
    use super::*;
    use windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE;
    use windows_sys::Win32::NetworkManagement::IpHelper::{IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho, ICMP_ECHO_REPLY, IP_OPTION_INFORMATION, IP_SUCCESS, IP_TTL_EXPIRED_TRANSIT};
    use windows_sys::Win32::Networking::WinSock::{GetNameInfoW, AF_INET, NI_NAMEREQD, SOCKADDR_IN};

    fn etape(cible: Ipv4Addr, rang: u8) -> Etape {
        let mut e = Etape { rang, ip: None, nom: None, ms: None, arrivee: false };
        let (option, donnees) = (IP_OPTION_INFORMATION { Ttl: rang, ..Default::default() }, *b"fps-cagoule-ping");
        unsafe {
            let h = IcmpCreateFile();
            if h == INVALID_HANDLE_VALUE {
                return e;
            }
            for _ in 0..ESSAIS {
                // Réponse, message renvoyé et marge demandée par Windows
                let mut reponse = [0u64; 32];
                let n = IcmpSendEcho(h, u32::from_ne_bytes(cible.octets()), donnees.as_ptr().cast(), donnees.len() as u16, &option, reponse.as_mut_ptr().cast(), std::mem::size_of_val(&reponse) as u32, 700);
                let r = &*(reponse.as_ptr() as *const ICMP_ECHO_REPLY);
                if n == 0 || !(r.Status == IP_SUCCESS || r.Status == IP_TTL_EXPIRED_TRANSIT) {
                    // Un routeur muet au premier essai le reste
                    if e.ip.is_none() { break } else { continue }
                }
                e.arrivee |= r.Status == IP_SUCCESS;
                e.ip = Some(Ipv4Addr::from(r.Address.to_ne_bytes()).to_string());
                e.ms = Some(e.ms.map_or(r.RoundTripTime, |m| m.min(r.RoundTripTime)));
            }
            IcmpCloseHandle(h);
        }
        e.nom = e.ip.as_ref().and_then(|ip| nom(ip.parse().ok()?));
        e
    }

    fn nom(ip: Ipv4Addr) -> Option<String> {
        // Les adresses de la maison n'ont pas de nom sur Internet
        if ip.is_private() {
            return None;
        }
        let mut a = SOCKADDR_IN { sin_family: AF_INET, ..Default::default() };
        a.sin_addr.S_un.S_addr = u32::from_ne_bytes(ip.octets());
        let mut t = [0u16; 256];
        let r = unsafe { GetNameInfoW(&a as *const _ as _, std::mem::size_of_val(&a) as _, t.as_mut_ptr(), t.len() as u32, std::ptr::null_mut(), 0, NI_NAMEREQD as i32) };
        (r == 0).then(|| String::from_utf16_lossy(&t[..t.iter().position(|c| *c == 0).unwrap_or(0)])).filter(|s| !s.is_empty())
    }

    pub fn suivre(cible: Ipv4Addr) -> Vec<Etape> {
        let fils: Vec<_> = (1..=ETAPES).map(|rang| std::thread::spawn(move || etape(cible, rang))).collect();
        couper(fils.into_iter().filter_map(|f| f.join().ok()).collect())
    }
}
#[cfg(windows)]
pub use windows::suivre;

#[cfg(test)]
mod tests {
    use super::*;

    fn e(rang: u8, ip: Option<&str>, arrivee: bool) -> Etape {
        Etape { rang, ip: ip.map(Into::into), nom: None, ms: ip.map(|_| u32::from(rang)), arrivee }
    }

    #[test]
    fn coupe_a_l_arrivee_ou_au_dernier_qui_repond() {
        let l = couper(vec![e(3, Some("9.9.9.9"), true), e(1, Some("192.168.1.1"), false), e(4, Some("9.9.9.9"), true), e(2, None, false)]);
        assert_eq!(l.iter().map(|e| e.rang).collect::<Vec<_>>(), [1, 2, 3]);
        assert_eq!(couper(vec![e(1, Some("192.168.1.1"), false), e(2, None, false), e(3, None, false)]).len(), 1);
        assert!(couper(vec![e(1, None, false)]).is_empty());
    }

    /// Le PC de GitHub bloque souvent les pings : on vérifie surtout que ça finit vite, sans planter
    #[cfg(windows)]
    #[test]
    fn vrai_trajet() {
        let d = std::time::Instant::now();
        let l = suivre(Ipv4Addr::new(1, 1, 1, 1));
        println!("LECTURE trajet : {} ms, {l:?}", d.elapsed().as_millis());
        assert!(d.elapsed().as_secs() < 20);
        // Cette machine elle-même répond toujours, au premier rang
        let l = suivre(Ipv4Addr::LOCALHOST);
        assert_eq!((l.len(), l[0].ip.as_deref()), (1, Some("127.0.0.1")));
    }
}
