// Qui utilise la connexion : octets reçus et envoyés par chaque programme, comptés par Windows.
// Seules les connexions TCP sont comptées (Steam, Epic, Windows Update, navigateurs) ; Windows ne tient pas ce compte pour l'UDP des jeux.

use serde::Serialize;
use std::collections::HashMap;
use std::time::{Duration, Instant};
use windows_sys::Win32::NetworkManagement::IpHelper::*;
use windows_sys::Win32::Networking::WinSock::{AF_INET, AF_INET6};

const ETABLIE: u32 = 5;
/// En dessous, un programme ne gêne personne
const MIN_MBPS: f64 = 0.5;

#[derive(Clone, Debug, Serialize)]
pub struct Debit {
    pub nom: String,
    /// Mb/s
    pub recu: f64,
    pub envoye: f64,
}

#[derive(Clone, Copy)]
enum Ligne {
    V4(MIB_TCPROW_LH),
    V6(MIB_TCP6ROW),
}

/// Adresses et ports des deux bouts
type Cle = ([u8; 16], u32, [u8; 16], u32);

impl Ligne {
    fn suivre(&self, oui: bool) -> bool {
        let rw = TCP_ESTATS_DATA_RW_v0 { EnableCollection: oui };
        let (p, t) = (&rw as *const _ as *const u8, std::mem::size_of_val(&rw) as u32);
        0 == unsafe {
            match self {
                Ligne::V4(l) => SetPerTcpConnectionEStats(l, TcpConnectionEstatsData, p, 0, t, 0),
                Ligne::V6(l) => SetPerTcp6ConnectionEStats(l, TcpConnectionEstatsData, p, 0, t, 0),
            }
        }
    }

    /// (déjà suivie, reçus, envoyés)
    fn lire(&self) -> Option<(bool, u64, u64)> {
        // Lu comme un octet : Windows peut y écrire autre chose que 0 ou 1
        let mut rw = 0u8;
        let mut d = TCP_ESTATS_DATA_ROD_v0::default();
        let (pd, td) = (&mut d as *mut _ as *mut u8, std::mem::size_of::<TCP_ESTATS_DATA_ROD_v0>() as u32);
        let nul = std::ptr::null_mut();
        let r = unsafe {
            match self {
                Ligne::V4(l) => GetPerTcpConnectionEStats(l, TcpConnectionEstatsData, &mut rw, 0, 1, nul, 0, 0, pd, 0, td),
                Ligne::V6(l) => GetPerTcp6ConnectionEStats(l, TcpConnectionEstatsData, &mut rw, 0, 1, nul, 0, 0, pd, 0, td),
            }
        };
        (r == 0).then_some((rw != 0, d.DataBytesIn, d.DataBytesOut))
    }
}

/// Table des connexions de Windows. Le tampon est en u32 : c'est l'alignement des lignes
fn table(famille: u32) -> Vec<u32> {
    let mut taille = 0u32;
    for _ in 0..4 {
        // La table peut grandir entre les deux appels
        let mut t = vec![0u32; taille as usize / 4 + 64];
        taille = (t.len() * 4) as u32;
        match unsafe { GetExtendedTcpTable(t.as_mut_ptr().cast(), &mut taille, 0, famille, TCP_TABLE_OWNER_PID_ALL, 0) } {
            0 => return t,
            122 => continue,
            _ => break,
        }
    }
    Vec::new()
}

/// Lignes d'une table : leur nombre, puis les lignes à la suite
fn lignes<T: Copy>(t: &[u32]) -> Vec<T> {
    let par_ligne = std::mem::size_of::<T>() / 4;
    let n = t.first().map_or(0, |n| (*n as usize).min((t.len() - 1) / par_ligne));
    (0..n).map(|i| unsafe { std::ptr::read_unaligned(t[1 + i * par_ligne..].as_ptr().cast::<T>()) }).collect()
}

fn connexions() -> Vec<(Cle, u32, Ligne)> {
    let mut l = Vec::new();
    for r in lignes::<MIB_TCPROW_OWNER_PID>(&table(AF_INET as u32)) {
        // 127.x : deux programmes du PC qui se parlent
        if r.dwState != ETABLIE || r.dwRemoteAddr.to_ne_bytes()[0] == 127 {
            continue;
        }
        let large = |a: u32| { let mut o = [0u8; 16]; o[..4].copy_from_slice(&a.to_ne_bytes()); o };
        let ligne = MIB_TCPROW_LH { Anonymous: MIB_TCPROW_LH_0 { dwState: r.dwState }, dwLocalAddr: r.dwLocalAddr, dwLocalPort: r.dwLocalPort, dwRemoteAddr: r.dwRemoteAddr, dwRemotePort: r.dwRemotePort };
        l.push(((large(r.dwLocalAddr), r.dwLocalPort, large(r.dwRemoteAddr), r.dwRemotePort), r.dwOwningPid, Ligne::V4(ligne)));
    }
    for r in lignes::<MIB_TCP6ROW_OWNER_PID>(&table(AF_INET6 as u32)) {
        if r.dwState != ETABLIE || std::net::Ipv6Addr::from(r.ucRemoteAddr).is_loopback() {
            continue;
        }
        let mut ligne = MIB_TCP6ROW { State: r.dwState as i32, dwLocalScopeId: r.dwLocalScopeId, dwLocalPort: r.dwLocalPort, dwRemoteScopeId: r.dwRemoteScopeId, dwRemotePort: r.dwRemotePort, ..Default::default() };
        ligne.LocalAddr.u.Byte = r.ucLocalAddr;
        ligne.RemoteAddr.u.Byte = r.ucRemoteAddr;
        l.push(((r.ucLocalAddr, r.dwLocalPort, r.ucRemoteAddr, r.dwRemotePort), r.dwOwningPid, Ligne::V6(ligne)));
    }
    l
}

struct Suivie {
    pid: u32,
    ligne: Ligne,
    /// Comptée par nous seuls : à arrêter à la fin
    a_nous: bool,
    depart: (u64, u64),
    dernier: (u64, u64),
}

pub struct Suivi {
    debut: Instant,
    connexions: HashMap<Cle, Suivie>,
}

impl Suivi {
    pub fn commencer() -> Self {
        let mut s = Suivi { debut: Instant::now(), connexions: HashMap::new() };
        s.passe();
        s
    }

    /// Relit les compteurs et prend les nouvelles connexions : un téléchargement en ouvre sans arrêt
    pub fn passe(&mut self) {
        for (cle, pid, ligne) in connexions() {
            if let Some(c) = self.connexions.get_mut(&cle).filter(|c| c.pid == pid) {
                if let Some((_, r, e)) = ligne.lire() {
                    c.dernier = (r, e);
                }
                continue;
            }
            let Some((deja, r, e)) = ligne.lire() else { continue };
            if deja || ligne.suivre(true) {
                let depart = if deja { (r, e) } else { ligne.lire().map_or((0, 0), |(_, r, e)| (r, e)) };
                self.connexions.insert(cle, Suivie { pid, ligne, a_nous: !deja, depart, dernier: depart });
            }
        }
    }

    /// Programmes qui prennent de la connexion depuis le dernier relevé, le plus gourmand d'abord
    pub fn relever(&mut self) -> Vec<Debit> {
        self.passe();
        let secondes = self.debut.elapsed().as_secs_f64().max(0.1);
        let noms: HashMap<u32, String> = crate::systeme::processus().into_iter().map(|p| (p.pid, p.nom)).collect();
        let mut par_nom: HashMap<&str, (u64, u64)> = HashMap::new();
        for c in self.connexions.values() {
            let Some(nom) = noms.get(&c.pid) else { continue };
            let t = par_nom.entry(nom).or_default();
            t.0 += c.dernier.0.saturating_sub(c.depart.0);
            t.1 += c.dernier.1.saturating_sub(c.depart.1);
        }
        let mbps = |o: u64| o as f64 * 8.0 / 1e6 / secondes;
        let mut l: Vec<Debit> = par_nom.into_iter().map(|(nom, (r, e))| Debit { nom: nom.to_string(), recu: mbps(r), envoye: mbps(e) }).filter(|d| d.recu.max(d.envoye) >= MIN_MBPS).collect();
        l.sort_by(|a, b| (b.recu + b.envoye).total_cmp(&(a.recu + a.envoye)));
        l.truncate(8);
        for c in self.connexions.values_mut() {
            c.depart = c.dernier;
        }
        self.debut = Instant::now();
        l
    }
}

impl Drop for Suivi {
    fn drop(&mut self) {
        for c in self.connexions.values().filter(|c| c.a_nous) {
            c.ligne.suivre(false);
        }
    }
}

/// Relevé de quelques secondes
pub fn relever(duree: Duration) -> Vec<Debit> {
    let mut s = Suivi::commencer();
    while s.debut.elapsed() + Duration::from_millis(400) < duree {
        std::thread::sleep(Duration::from_millis(400));
        s.passe();
    }
    std::thread::sleep(duree.saturating_sub(s.debut.elapsed()));
    s.relever()
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    #[test]
    fn trouve_le_programme_qui_telecharge() {
        let mut c = std::process::Command::new("curl.exe").args(["-s", "-o", "NUL", "--max-time", "12", "--limit-rate", "4M", "https://speed.cloudflare.com/__down?bytes=90000000"]).spawn().expect("curl");
        std::thread::sleep(Duration::from_secs(1));
        let l = super::relever(Duration::from_secs(4));
        let _ = c.kill();
        let _ = c.wait();
        println!("débits : {l:?}");
        // 4 Mo/s demandés, soit 34 Mb/s ; la connexion de la CI en donne parfois 2
        let d = l.iter().find(|d| d.nom.eq_ignore_ascii_case("curl.exe")).expect("curl vu");
        assert!((0.3..160.0).contains(&d.recu) && d.envoye < 5.0, "{d:?}");
    }
}
