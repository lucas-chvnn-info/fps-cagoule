// Micro-coupures : le temps pendant lequel un pilote bloque un cœur du processeur (interruptions et appels différés).
// Un pilote qui garde la main plus d'une milliseconde fait sauter une image. Windows note lui-même chaque passage (ETW) :
// rien n'est installé, rien n'est changé.

use serde::{Deserialize, Serialize};

/// Longueur d'une tranche de la mesure en direct
pub const TRANCHE_MS: u64 = 100;

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Pilote {
    pub nom: String,
    pub passages: u32,
    pub total_us: f64,
    pub max_us: f64,
    /// Passages de plus d'une demi-milliseconde, et de plus d'une milliseconde
    pub longs: u32,
    pub tres_longs: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Bilan {
    pub secondes: f64,
    pub coeurs: usize,
    /// Le plus long blocage d'abord
    pub pilotes: Vec<Pilote>,
    pub perdus: u32,
}

#[derive(Default)]
struct Collecte {
    /// Adresse de départ et nom de chaque pilote chargé, triés
    images: Vec<(u64, String)>,
    pilotes: Vec<Pilote>,
    /// Par tranche : (pilote, plus long blocage en µs)
    tranches: Vec<Vec<(usize, f64)>>,
    debut: i64,
    /// Battements de l'horloge par microseconde
    par_us: f64,
}

impl Collecte {
    fn nouvelle(mut images: Vec<(u64, String)>, debut: i64, par_us: f64) -> Self {
        images.sort();
        let pilotes = images.iter().map(|(_, nom)| Pilote { nom: nom.clone(), ..Default::default() }).collect();
        Self { images, pilotes, tranches: vec![], debut, par_us }
    }

    fn noter(&mut self, routine: u64, entree: i64, sortie: i64) {
        let us = (sortie - entree) as f64 / self.par_us;
        // Hors de la mesure, ou horloge incohérente
        if entree < self.debut || !(0.0..1e6).contains(&us) {
            return;
        }
        let Some(i) = self.images.partition_point(|(base, _)| *base <= routine).checked_sub(1) else { return };
        let p = &mut self.pilotes[i];
        p.passages += 1;
        p.total_us += us;
        p.max_us = p.max_us.max(us);
        p.longs += u32::from(us >= 500.0);
        p.tres_longs += u32::from(us >= 1000.0);
        let t = ((sortie - self.debut) as f64 / self.par_us / 1000.0) as u64 / TRANCHE_MS;
        let t = t.min(6000) as usize;
        if self.tranches.len() <= t {
            self.tranches.resize(t + 1, vec![]);
        }
        match self.tranches[t].iter_mut().find(|x| x.0 == i) {
            Some(x) => x.1 = x.1.max(us),
            None => self.tranches[t].push((i, us)),
        }
    }

    /// Les pires blocages d'une tranche
    fn tranche(&self, t: usize) -> Vec<(String, f64)> {
        let mut l: Vec<_> = self.tranches.get(t).into_iter().flatten().map(|(i, us)| (self.pilotes[*i].nom.clone(), *us)).collect();
        l.sort_by(|a, b| b.1.total_cmp(&a.1));
        l.truncate(8);
        l
    }

    fn bilan(&self) -> Vec<Pilote> {
        let mut l: Vec<_> = self.pilotes.iter().filter(|p| p.passages > 0).cloned().collect();
        l.sort_by(|a, b| b.max_us.total_cmp(&a.max_us));
        l.truncate(12);
        l
    }
}

#[cfg(windows)]
mod windows {
    use super::*;
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Mutex;
    use std::time::{Duration, Instant};
    use windows_sys::core::GUID;
    use windows_sys::Win32::Foundation::{ERROR_ACCESS_DENIED, ERROR_ALREADY_EXISTS, ERROR_SUCCESS};
    use windows_sys::Win32::System::Diagnostics::Etw::{
        CloseTrace, ControlTraceW, OpenTraceW, ProcessTrace, StartTraceW, CONTROLTRACE_HANDLE, EVENT_RECORD, EVENT_TRACE_CONTROL_STOP, EVENT_TRACE_FLAG_DPC, EVENT_TRACE_FLAG_INTERRUPT,
        EVENT_TRACE_LOGFILEW, EVENT_TRACE_PROPERTIES, EVENT_TRACE_REAL_TIME_MODE, EVENT_TRACE_SYSTEM_LOGGER_MODE, PROCESS_TRACE_MODE_EVENT_RECORD, PROCESS_TRACE_MODE_RAW_TIMESTAMP,
        PROCESS_TRACE_MODE_REAL_TIME, WNODE_FLAG_TRACED_GUID,
    };
    use windows_sys::Win32::System::Performance::{QueryPerformanceCounter, QueryPerformanceFrequency};
    use windows_sys::Win32::System::ProcessStatus::{K32EnumDeviceDrivers, K32GetDeviceDriverBaseNameW};

    const NOM: &str = "FPS Cagoule coupures";
    /// Le délai d'envoi est donné en millisecondes
    const EN_MS: u32 = 0x10;
    /// Événements « PerfInfo » de Windows
    const PERFINFO: GUID = GUID::from_u128(0xce1dbfb4_137e_4da6_87b0_3f59aa102cbc);

    static EN_COURS: AtomicBool = AtomicBool::new(false);
    struct Tour;
    impl Drop for Tour {
        fn drop(&mut self) {
            EN_COURS.store(false, Ordering::SeqCst);
        }
    }

    #[repr(C)]
    struct Session {
        p: EVENT_TRACE_PROPERTIES,
        nom: [u16; 64],
    }

    fn session() -> Box<Session> {
        let mut s: Box<Session> = Box::new(unsafe { std::mem::zeroed() });
        s.p.Wnode.BufferSize = std::mem::size_of::<Session>() as u32;
        s.p.Wnode.Guid = GUID::from_u128(0x5b1c9b3e_6a5d_4d0e_9b0f_0c5f3f7d1a21);
        // Heures en battements de l'horloge précise, comme l'heure d'entrée notée dans chaque événement
        s.p.Wnode.ClientContext = 1;
        s.p.Wnode.Flags = WNODE_FLAG_TRACED_GUID;
        s.p.BufferSize = 64;
        s.p.MinimumBuffers = 32;
        s.p.MaximumBuffers = 128;
        s.p.LogFileMode = EVENT_TRACE_REAL_TIME_MODE | EVENT_TRACE_SYSTEM_LOGGER_MODE | EN_MS;
        s.p.FlushTimer = 200;
        s.p.EnableFlags = EVENT_TRACE_FLAG_DPC | EVENT_TRACE_FLAG_INTERRUPT;
        s.p.LoggerNameOffset = std::mem::offset_of!(Session, nom) as u32;
        s
    }

    fn nom() -> Vec<u16> {
        NOM.encode_utf16().chain([0]).collect()
    }

    fn arreter(h: CONTROLTRACE_HANDLE) -> u32 {
        let mut s = session();
        unsafe { ControlTraceW(h, nom().as_ptr(), &mut s.p, EVENT_TRACE_CONTROL_STOP) };
        s.p.EventsLost + s.p.RealTimeBuffersLost
    }

    fn images() -> Vec<(u64, String)> {
        // Depuis Windows 11 24H2, l'adresse des pilotes n'est donnée qu'avec ce droit
        let _ = crate::systeme::prendre_droit("SeDebugPrivilege");
        let l = images_lues();
        crate::systeme::rendre_droit("SeDebugPrivilege");
        l
    }

    fn images_lues() -> Vec<(u64, String)> {
        let mut l = vec![std::ptr::null_mut::<c_void>(); 2048];
        let mut octets = 0u32;
        unsafe {
            if K32EnumDeviceDrivers(l.as_mut_ptr(), (l.len() * 8) as u32, &mut octets) == 0 {
                return vec![];
            }
            l.truncate(octets as usize / 8);
            l.into_iter()
                .filter(|b| !b.is_null())
                .filter_map(|b| {
                    let mut t = [0u16; 128];
                    let n = K32GetDeviceDriverBaseNameW(b, t.as_mut_ptr(), t.len() as u32) as usize;
                    (n > 0).then(|| (b as u64, String::from_utf16_lossy(&t[..n]).to_lowercase()))
                })
                .collect()
        }
    }

    unsafe extern "system" fn recu(e: *mut EVENT_RECORD) {
        let e = &*e;
        let g = e.EventHeader.ProviderId;
        // 66 appel différé en tâche, 67 interruption, 68 appel différé, 69 appel différé d'une minuterie
        if !(66..=69).contains(&e.EventHeader.EventDescriptor.Opcode) || g.data1 != PERFINFO.data1 || g.data4 != PERFINFO.data4 || e.UserDataLength < 16 || e.UserData.is_null() {
            return;
        }
        let d = e.UserData as *const u8;
        let (entree, routine) = (d.cast::<i64>().read_unaligned(), d.add(8).cast::<u64>().read_unaligned());
        if let Ok(mut c) = (*(e.UserContext as *const Mutex<Collecte>)).lock() {
            c.noter(routine, entree, e.EventHeader.TimeStamp);
        }
    }

    /// Mesure pendant `duree` ; `direct` reçoit chaque tranche de 100 ms, dans l'ordre
    pub fn mesurer(duree: Duration, arret: &AtomicBool, mut direct: impl FnMut(usize, Vec<(String, f64)>)) -> Result<Bilan, String> {
        if EN_COURS.swap(true, Ordering::SeqCst) {
            return Err("Une mesure est déjà en cours".into());
        }
        let _tour = Tour;
        let pilotes = images();
        if pilotes.is_empty() {
            return Err("Windows ne donne pas la liste des pilotes".into());
        }
        let nom_session = nom();
        let mut h = CONTROLTRACE_HANDLE { Value: 0 };
        let mut lancer = || unsafe { StartTraceW(&mut h, nom_session.as_ptr(), &mut session().p) };
        let mut code = lancer();
        if code == ERROR_ALREADY_EXISTS {
            // Restée ouverte après un arrêt brutal de l'app
            arreter(CONTROLTRACE_HANDLE { Value: 0 });
            code = lancer();
        }
        match code {
            ERROR_SUCCESS => {}
            ERROR_ACCESS_DENIED => return Err("Droits administrateur nécessaires".into()),
            c => return Err(format!("Windows refuse la mesure (code {c})")),
        }
        let (mut debut, mut frequence) = (0i64, 0i64);
        unsafe {
            QueryPerformanceCounter(&mut debut);
            QueryPerformanceFrequency(&mut frequence);
        }
        let collecte = Mutex::new(Collecte::nouvelle(pilotes, debut, frequence as f64 / 1e6));
        let mut journal: EVENT_TRACE_LOGFILEW = unsafe { std::mem::zeroed() };
        let mut nom_lu = nom();
        journal.LoggerName = nom_lu.as_mut_ptr();
        journal.Anonymous1.ProcessTraceMode = PROCESS_TRACE_MODE_REAL_TIME | PROCESS_TRACE_MODE_EVENT_RECORD | PROCESS_TRACE_MODE_RAW_TIMESTAMP;
        journal.Anonymous2.EventRecordCallback = Some(recu);
        journal.Context = &collecte as *const _ as *mut c_void;
        let lecture = unsafe { OpenTraceW(&mut journal) };
        if lecture.Value == u64::MAX {
            arreter(h);
            return Err("Windows ne laisse pas lire la mesure".into());
        }
        let depart = Instant::now();
        // `collecte` vit plus longtemps que le fil : la portée attend sa fin
        let perdus = std::thread::scope(|s| {
            let fil = s.spawn(move || unsafe { ProcessTrace(&lecture, 1, std::ptr::null(), std::ptr::null()) });
            let mut envoyees = 0;
            while depart.elapsed() < duree && !arret.load(Ordering::Relaxed) && !fil.is_finished() {
                std::thread::sleep(Duration::from_millis(TRANCHE_MS));
                // Windows livre les événements avec un petit retard : une tranche n'est montrée qu'une fois complète
                let pretes = (depart.elapsed().as_millis() as u64 / TRANCHE_MS).saturating_sub(5) as usize;
                while envoyees < pretes {
                    let l = collecte.lock().map(|c| c.tranche(envoyees)).unwrap_or_default();
                    direct(envoyees, l);
                    envoyees += 1;
                }
            }
            let perdus = arreter(h);
            unsafe { CloseTrace(lecture) };
            let _ = fil.join();
            perdus
        });
        let c = collecte.lock().map_err(|_| "Mesure interrompue")?;
        let b = Bilan { secondes: depart.elapsed().as_secs_f64(), coeurs: std::thread::available_parallelism().map_or(1, |n| n.get()), pilotes: c.bilan(), perdus };
        if b.pilotes.is_empty() { Err("Windows n'a rien noté pendant la mesure : réessaie".into()) } else { Ok(b) }
    }
}
#[cfg(windows)]
pub use windows::mesurer;

/// Courte mesure faite toute seule pendant une partie, une seule fois. S'arrête quand elle est lâchée
#[cfg(windows)]
pub struct Releve {
    arret: std::sync::Arc<std::sync::atomic::AtomicBool>,
    resultat: std::sync::Arc<std::sync::Mutex<Option<Bilan>>>,
}

#[cfg(windows)]
impl Releve {
    /// Mesure pendant `duree` après `attente`
    pub fn programmer(attente: std::time::Duration, duree: std::time::Duration) -> Self {
        use std::sync::atomic::Ordering;
        let r = Self { arret: Default::default(), resultat: Default::default() };
        let (arret, resultat, debut) = (r.arret.clone(), r.resultat.clone(), std::time::Instant::now());
        let _ = std::thread::Builder::new().name("coupures".into()).spawn(move || {
            while debut.elapsed() < attente {
                std::thread::sleep(std::time::Duration::from_secs(2));
                if arret.load(Ordering::Relaxed) {
                    return;
                }
            }
            if let Ok(mut b) = mesurer(duree, &arret, |_, _| {}) {
                b.pilotes.truncate(4);
                *resultat.lock().unwrap() = Some(b);
            }
        });
        r
    }

    /// None tant que la mesure n'est pas finie, ou si elle a été trop courte
    pub fn bilan(&self) -> Option<Bilan> {
        self.resultat.lock().unwrap().clone().filter(|b| b.secondes >= 4.0)
    }
}

#[cfg(windows)]
impl Drop for Releve {
    fn drop(&mut self) {
        self.arret.store(true, std::sync::atomic::Ordering::Relaxed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chaque_blocage_va_a_son_pilote() {
        // 10 battements par microseconde
        let mut c = Collecte::nouvelle(vec![(5000, "b.sys".into()), (1000, "a.sys".into())], 0, 10.0);
        c.noter(1500, 0, 6000); // a.sys : 600 µs
        c.noter(5000, 1_000_000, 1_020_000); // b.sys : 2 ms, à 102 ms : deuxième tranche
        c.noter(9000, 1_000_000, 1_000_100); // b.sys : 10 µs
        c.noter(10, 0, 100); // avant tout pilote
        c.noter(5000, -50, 100); // commencé avant la mesure
        c.noter(5000, 200, 100); // horloge à l'envers
        let l = c.bilan();
        assert_eq!(l.iter().map(|p| (p.nom.as_str(), p.passages, p.max_us, p.longs, p.tres_longs)).collect::<Vec<_>>(), [("b.sys", 2, 2000.0, 1, 1), ("a.sys", 1, 600.0, 1, 0)]);
        assert_eq!(c.tranche(0), [("a.sys".to_string(), 600.0)]);
        assert_eq!(c.tranche(1), [("b.sys".to_string(), 2000.0)]);
        assert!(c.tranche(9).is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn vraie_mesure() {
        use std::sync::atomic::AtomicBool;
        let mut tranches = vec![];
        let cpu = || crate::systeme::temps_cpu(std::process::id()).unwrap_or(0);
        let avant = cpu();
        let b = mesurer(std::time::Duration::from_secs(4), &AtomicBool::new(false), |i, l| tranches.push((i, l.len()))).expect("mesure");
        println!("LECTURE coût des coupures : {} ms de processeur pour 4 s (autres tests compris)", (cpu() - avant) / 10_000);
        println!("LECTURE coupures : {:.1} s, {} perdus, {:?}", b.secondes, b.perdus, b.pilotes.iter().map(|p| (&p.nom, p.passages, p.max_us.round(), p.longs)).collect::<Vec<_>>());
        println!("LECTURE tranches : {tranches:?}");
        assert!(b.pilotes.iter().any(|p| p.nom.ends_with(".sys") || p.nom.ends_with(".exe")));
        assert!(b.pilotes.iter().map(|p| p.passages).sum::<u32>() > 100);
        assert!(tranches.len() > 25 && tranches.iter().enumerate().all(|(k, (i, _))| k == *i));
        assert!(tranches.iter().filter(|t| t.1 > 0).count() > 10);
        // Le droit pris pour lire les pilotes est rendu : la liste est de nouveau sans adresses là où Windows les protège
        println!("LECTURE droit rendu : {}", crate::systeme::droit_actif("SeDebugPrivilege") == Some(false));
        assert_ne!(crate::systeme::droit_actif("SeDebugPrivilege"), Some(true));
        // Une deuxième mesure repart de zéro, et l'arrêt est immédiat
        let d = std::time::Instant::now();
        let _ = mesurer(std::time::Duration::from_secs(30), &AtomicBool::new(true), |_, _| {});
        assert!(d.elapsed().as_secs() < 10);
        // La version des parties : rien avant la fin, puis un bilan
        let r = Releve::programmer(std::time::Duration::ZERO, std::time::Duration::from_secs(5));
        assert!(r.bilan().is_none());
        assert!((0..100).any(|_| { std::thread::sleep(std::time::Duration::from_millis(200)); r.bilan().is_some() }));
    }
}
