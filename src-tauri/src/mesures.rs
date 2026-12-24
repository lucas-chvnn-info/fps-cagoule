// Mesures détaillées du PC en 3D : compteurs de Windows (PDH), pilote NVIDIA (NVML), disques, et température du
// processeur donnée par HWiNFO, Core Temp ou la carte mère. Rien n'est installé, aucun pilote noyau.
// Ouvert quand le PC en 3D s'affiche, refermé quand il disparaît (`fermer`).

use serde::Serialize;
use std::ffi::c_void;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use windows_sys::Win32::Foundation::FreeLibrary;
use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32};
use windows_sys::Win32::System::Performance::*;

fn large(t: &str) -> Vec<u16> {
    t.encode_utf16().chain([0]).collect()
}

#[derive(Serialize, Default, Clone)]
pub struct Processeur {
    pub temp: Option<f64>,
    /// D'où vient la température : « HWiNFO », « Core Temp » ou « carte mère »
    pub source: Option<&'static str>,
    pub watts: Option<f64>,
    /// Fréquence réelle (turbo compris)
    pub mhz: Option<f64>,
    /// Charge de chaque thread, en %
    pub coeurs: Vec<u8>,
}

#[derive(Serialize, Default, Clone)]
pub struct Graphique {
    pub watts: Option<f64>,
    pub watts_max: Option<f64>,
    pub ventilo: Option<u32>,
    pub vram_utilisee: Option<u64>,
    pub vram_totale: Option<u64>,
    pub mhz: Option<u32>,
    pub mhz_memoire: Option<u32>,
    pub pcie: Option<String>,
    /// Lignes PCIe possibles à cet emplacement : 16 ou 8 d'habitude, 4 dans un emplacement secondaire
    pub lignes: Option<u32>,
    /// Ce qui bride la carte en ce moment : « puissance » ou « chaleur »
    pub bride: Option<&'static str>,
}

#[derive(Serialize, Clone)]
pub struct TempDisque {
    pub numero: u32,
    pub temp: i32,
}

/// Octets par seconde d'un disque, et ses lecteurs
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Debit {
    pub numero: u32,
    pub lettres: Vec<String>,
    pub lecture: f64,
    pub ecriture: f64,
}

/// Windows nomme les disques « 0 C: D: » : numéro, puis lecteurs. « _Total » est mis à part.
fn debits(lus: Vec<(String, f64)>, ecrits: Vec<(String, f64)>) -> Vec<Debit> {
    let mut l: Vec<Debit> = lus
        .into_iter()
        .filter_map(|(nom, lecture)| {
            let mut mots = nom.split_whitespace();
            let numero = mots.next()?.parse().ok()?;
            let ecriture = ecrits.iter().find(|e| e.0 == nom).map_or(0.0, |e| e.1);
            Some(Debit { numero, lettres: mots.map(String::from).collect(), lecture, ecriture })
        })
        .collect();
    l.sort_by_key(|d| d.numero);
    l
}

#[derive(Serialize, Default, Clone)]
pub struct Mesures {
    pub cpu: Processeur,
    pub gpu: Graphique,
    pub disques: Vec<TempDisque>,
    /// Octets par seconde, tous disques
    pub lecture: Option<f64>,
    pub ecriture: Option<f64>,
    pub debits: Vec<Debit>,
    /// Tout ce que HWiNFO ajoute, s'il est ouvert
    pub plus: Option<crate::capteurs::Plus>,
}

// --- Compteurs de performance de Windows ---

struct Compteurs {
    requete: PDH_HQUERY,
    frequence: PDH_HCOUNTER,
    performance: PDH_HCOUNTER,
    coeurs: PDH_HCOUNTER,
    lecture: PDH_HCOUNTER,
    ecriture: PDH_HCOUNTER,
    vram: PDH_HCOUNTER,
    zones: PDH_HCOUNTER,
}

impl Compteurs {
    /// `complet` faux : seulement la charge du processeur, pour les parties
    fn ouvrir(complet: bool) -> Option<Self> {
        unsafe {
            let mut requete: PDH_HQUERY = std::ptr::null_mut();
            if PdhOpenQueryW(std::ptr::null(), 0, &mut requete) != 0 {
                return None;
            }
            // Noms anglais : valables quelle que soit la langue de Windows. Un compteur absent reste nul.
            let ajouter = |nom: &str| {
                let mut c: PDH_HCOUNTER = std::ptr::null_mut();
                if !complet && !nom.ends_with("Processor Time") {
                    return c;
                }
                if PdhAddEnglishCounterW(requete, large(nom).as_ptr(), 0, &mut c) == 0 { c } else { std::ptr::null_mut() }
            };
            let c = Compteurs {
                requete,
                frequence: ajouter(r"\Processor Information(_Total)\Processor Frequency"),
                performance: ajouter(r"\Processor Information(_Total)\% Processor Performance"),
                coeurs: ajouter(r"\Processor Information(*)\% Processor Time"),
                lecture: ajouter(r"\PhysicalDisk(*)\Disk Read Bytes/sec"),
                ecriture: ajouter(r"\PhysicalDisk(*)\Disk Write Bytes/sec"),
                vram: ajouter(r"\GPU Adapter Memory(*)\Dedicated Usage"),
                zones: ajouter(r"\Thermal Zone Information(*)\High Precision Temperature"),
            };
            PdhCollectQueryData(requete);
            Some(c)
        }
    }

    fn valeur(&self, c: PDH_HCOUNTER) -> Option<f64> {
        if c.is_null() {
            return None;
        }
        unsafe {
            let mut v: PDH_FMT_COUNTERVALUE = std::mem::zeroed();
            // CStatus 0 ou 1 : valeur valable
            (PdhGetFormattedCounterValue(c, PDH_FMT_DOUBLE, std::ptr::null_mut(), &mut v) == 0 && v.CStatus <= 1).then(|| v.Anonymous.doubleValue).filter(|v| v.is_finite())
        }
    }

    /// Toutes les instances d'un compteur « (*) » avec leur nom
    fn valeurs(&self, c: PDH_HCOUNTER) -> Vec<(String, f64)> {
        if c.is_null() {
            return vec![];
        }
        unsafe {
            let (mut octets, mut nombre) = (0u32, 0u32);
            if PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut octets, &mut nombre, std::ptr::null_mut()) != PDH_MORE_DATA || octets == 0 {
                return vec![];
            }
            // Tampon aligné sur 8 octets : la structure contient des pointeurs et des nombres à virgule
            let mut tampon = vec![0u64; octets as usize / 8 + 1];
            let debut = tampon.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
            if PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut octets, &mut nombre, debut) != 0 {
                return vec![];
            }
            std::slice::from_raw_parts(debut, nombre as usize)
                .iter()
                .filter(|e| e.FmtValue.CStatus <= 1)
                .map(|e| {
                    let mut n = 0;
                    while *e.szName.add(n) != 0 {
                        n += 1;
                    }
                    (String::from_utf16_lossy(std::slice::from_raw_parts(e.szName, n)), e.FmtValue.Anonymous.doubleValue)
                })
                .filter(|(_, v)| v.is_finite())
                .collect()
        }
    }
}

impl Drop for Compteurs {
    fn drop(&mut self) {
        unsafe { PdhCloseQuery(self.requete) };
    }
}

// --- NVIDIA : NVML, la bibliothèque de mesures livrée avec le pilote ---

type Appareil = *mut c_void;
type LireU32 = unsafe extern "C" fn(Appareil, *mut u32) -> i32;
type LireHorloge = unsafe extern "C" fn(Appareil, u32, *mut u32) -> i32;

struct Nvml {
    dll: *mut c_void,
    appareil: Appareil,
}

impl Nvml {
    unsafe fn f<F: Copy>(&self, nom: &[u8]) -> Option<F> {
        debug_assert!(nom.ends_with(b"\0"));
        GetProcAddress(self.dll, nom.as_ptr()).map(|p| std::mem::transmute_copy::<_, F>(&p))
    }

    fn ouvrir() -> Option<Self> {
        unsafe {
            // Dossier système seulement : l'app tourne en administrateur, un fichier du même nom ailleurs ne doit pas être chargé
            let dll = LoadLibraryExW(large("nvml.dll").as_ptr(), std::ptr::null_mut(), LOAD_LIBRARY_SEARCH_SYSTEM32);
            if dll.is_null() {
                return None;
            }
            let mut n = Nvml { dll, appareil: std::ptr::null_mut() };
            let init: Option<unsafe extern "C" fn() -> i32> = n.f(b"nvmlInit_v2\0");
            if init.is_none_or(|f| f() != 0) {
                FreeLibrary(dll);
                std::mem::forget(n);
                return None;
            }
            // À partir d'ici, Drop referme NVML et la bibliothèque
            let choisir: unsafe extern "C" fn(u32, *mut Appareil) -> i32 = n.f(b"nvmlDeviceGetHandleByIndex_v2\0")?;
            let mut a = std::ptr::null_mut();
            if choisir(0, &mut a) != 0 {
                return None;
            }
            n.appareil = a;
            Some(n)
        }
    }

    fn u32(&self, nom: &[u8]) -> Option<u32> {
        unsafe {
            let mut v = 0;
            (self.f::<LireU32>(nom)?(self.appareil, &mut v) == 0).then_some(v)
        }
    }

    fn horloge(&self, genre: u32) -> Option<u32> {
        unsafe {
            let mut v = 0;
            (self.f::<LireHorloge>(b"nvmlDeviceGetClockInfo\0")?(self.appareil, genre, &mut v) == 0).then_some(v)
        }
    }

    fn lire(&self) -> Graphique {
        let mut memoire = [0u64; 3]; // totale, libre, utilisée
        let mut raisons = 0u64;
        unsafe {
            if let Some(f) = self.f::<unsafe extern "C" fn(Appareil, *mut [u64; 3]) -> i32>(b"nvmlDeviceGetMemoryInfo\0") {
                if f(self.appareil, &mut memoire) != 0 {
                    memoire = [0; 3];
                }
            }
            type Raisons = unsafe extern "C" fn(Appareil, *mut u64) -> i32;
            if let Some(f) = self.f::<Raisons>(b"nvmlDeviceGetCurrentClocksEventReasons\0").or_else(|| self.f::<Raisons>(b"nvmlDeviceGetCurrentClocksThrottleReasons\0")) {
                if f(self.appareil, &mut raisons) != 0 {
                    raisons = 0;
                }
            }
        }
        let lien = |g: &[u8], l: &[u8]| Some((self.u32(g)?, self.u32(l)?));
        let pcie = lien(b"nvmlDeviceGetMaxPcieLinkGeneration\0", b"nvmlDeviceGetCurrPcieLinkWidth\0").map(|(g, l)| format!("{g}.0 x{l}"));
        Graphique {
            watts: self.u32(b"nvmlDeviceGetPowerUsage\0").map(|w| w as f64 / 1000.0),
            watts_max: self.u32(b"nvmlDeviceGetEnforcedPowerLimit\0").map(|w| w as f64 / 1000.0),
            ventilo: self.u32(b"nvmlDeviceGetFanSpeed\0"),
            vram_totale: (memoire[0] > 0).then_some(memoire[0]),
            vram_utilisee: (memoire[0] > 0).then_some(memoire[2]),
            mhz: self.horloge(0),
            mhz_memoire: self.horloge(2),
            pcie,
            lignes: self.u32(b"nvmlDeviceGetMaxPcieLinkWidth\0"),
            bride: if raisons & (0x20 | 0x40) != 0 { Some("chaleur") } else if raisons & 0x4 != 0 { Some("puissance") } else { None },
        }
    }
}

impl Drop for Nvml {
    fn drop(&mut self) {
        unsafe {
            if let Some(f) = self.f::<unsafe extern "C" fn() -> i32>(b"nvmlShutdown\0") {
                f();
            }
            FreeLibrary(self.dll);
        }
    }
}

// --- Mémoire partagée de HWiNFO et Core Temp ---

fn memoire_partagee<T>(nom: &str, lire: impl Fn(&[u8]) -> Option<T>) -> Option<T> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Memory::*;
    unsafe {
        let h = OpenFileMappingW(FILE_MAP_READ, 0, large(nom).as_ptr());
        if h.is_null() {
            return None;
        }
        let vue = MapViewOfFile(h, FILE_MAP_READ, 0, 0, 0);
        let mut r = None;
        if !vue.Value.is_null() {
            let mut infos: MEMORY_BASIC_INFORMATION = std::mem::zeroed();
            if VirtualQuery(vue.Value, &mut infos, std::mem::size_of::<MEMORY_BASIC_INFORMATION>()) != 0 {
                // Copié d'abord : l'autre programme peut réécrire pendant la lecture
                let copie = std::slice::from_raw_parts(vue.Value as *const u8, infos.RegionSize.min(16 << 20)).to_vec();
                r = lire(&copie);
            }
            UnmapViewOfFile(vue);
        }
        CloseHandle(h);
        r
    }
}

// --- Disques ---

/// Température annoncée par le disque lui-même (NVMe surtout ; les autres ne répondent souvent pas)
fn temp_disque(numero: u32) -> Option<i32> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::Storage::FileSystem::{CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING};
    use windows_sys::Win32::System::Ioctl::*;
    use windows_sys::Win32::System::IO::DeviceIoControl;
    unsafe {
        let h = CreateFileW(large(&format!(r"\\.\PhysicalDrive{numero}")).as_ptr(), 0, FILE_SHARE_READ | FILE_SHARE_WRITE, std::ptr::null(), OPEN_EXISTING, 0, std::ptr::null_mut());
        if h == INVALID_HANDLE_VALUE {
            return None;
        }
        let mut q: STORAGE_PROPERTY_QUERY = std::mem::zeroed();
        q.PropertyId = StorageDeviceTemperatureProperty;
        let mut sortie = [0u64; 64];
        let mut ecrits = 0u32;
        let ok = DeviceIoControl(h, IOCTL_STORAGE_QUERY_PROPERTY, &q as *const _ as _, std::mem::size_of_val(&q) as u32, sortie.as_mut_ptr() as _, 512, &mut ecrits, std::ptr::null_mut());
        CloseHandle(h);
        let d = &*(sortie.as_ptr() as *const STORAGE_TEMPERATURE_DATA_DESCRIPTOR);
        if ok == 0 || (ecrits as usize) < std::mem::size_of::<STORAGE_TEMPERATURE_DATA_DESCRIPTOR>() || d.InfoCount == 0 {
            return None;
        }
        Some(d.TemperatureInfo[0].Temperature as i32).filter(|t| (1..=110).contains(t))
    }
}

fn plus() -> Option<crate::capteurs::Plus> {
    let secondes = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64);
    memoire_partagee(r"Global\HWiNFO_SENS_SM2", |b| crate::capteurs::hwinfo(b, secondes))
}

pub fn hwinfo_ouvert() -> bool {
    memoire_partagee(r"Global\HWiNFO_SENS_SM2", |b| matches!(b.get(..4), Some(b"HWiS" | b"SiWH")).then_some(())).is_some()
}

/// Ce que HWiNFO partage en ce moment, en une phrase, pour comprendre à distance une température qui manque
pub fn capteurs_diagnostic() -> String {
    let secondes = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64);
    match memoire_partagee(r"Global\HWiNFO_SENS_SM2", |b| Some(crate::capteurs::hwinfo_noms(b, secondes))) {
        None => "HWiNFO ne partage rien".into(),
        Some(None) => "HWiNFO partage, mais ses mesures sont arrêtées".into(),
        Some(Some(l)) => l.join(", "),
    }
}

/// Température du processeur donnée par HWiNFO ou Core Temp, s'ils sont ouverts
pub fn temp_cpu() -> Option<f64> {
    plus().and_then(|p| p.cpu).or_else(|| memoire_partagee("CoreTempMappingObjectEx", crate::capteurs::core_temp).map(|t| t.0))
}

/// Ventilateurs vus par HWiNFO, s'il est ouvert : combien tournent, et si une pompe tourne (watercooling)
pub fn ventilos() -> Option<(usize, bool)> {
    let secondes = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64);
    memoire_partagee(r"Global\HWiNFO_SENS_SM2", |b| crate::capteurs::hwinfo_ventilos(b, secondes))
}

struct Session {
    compteurs: Option<Compteurs>,
    nvml: Option<Nvml>,
    /// Zone thermique au premier relevé, et si on l'a vue varier : beaucoup de cartes mères renvoient une constante
    zone: Option<(f64, bool)>,
    disques: Vec<TempDisque>,
    disques_lus: Option<Instant>,
}
unsafe impl Send for Session {}

static SESSION: Mutex<Option<Session>> = Mutex::new(None);

/// Un relevé complet ; les disques, qui chauffent lentement, sont relus toutes les 10 secondes
pub fn lire() -> Mesures {
    let mut verrou = SESSION.lock().unwrap();
    let s = verrou.get_or_insert_with(|| Session { compteurs: Compteurs::ouvrir(true), nvml: Nvml::ouvrir(), zone: None, disques: vec![], disques_lus: None });
    let mut m = Mesures { gpu: s.nvml.as_ref().map(Nvml::lire).unwrap_or_default(), ..Default::default() };

    m.plus = plus();
    if let Some(p) = &m.plus {
        m.cpu.watts = p.cpu_watts;
        if p.cpu.is_some() {
            (m.cpu.temp, m.cpu.source) = (p.cpu, Some("HWiNFO"));
        }
    }
    if let Some((t, w)) = memoire_partagee("CoreTempMappingObjectEx", crate::capteurs::core_temp) {
        m.cpu.watts = m.cpu.watts.or(w);
        if m.cpu.temp.is_none() {
            (m.cpu.temp, m.cpu.source) = (Some(t), Some("Core Temp"));
        }
    }

    if let Some(c) = &s.compteurs {
        unsafe { PdhCollectQueryData(c.requete) };
        m.cpu.mhz = c.valeur(c.frequence).zip(c.valeur(c.performance)).map(|(f, p)| f * p / 100.0).filter(|f| *f > 100.0);
        let mut coeurs: Vec<((u32, u32), u8)> = c
            .valeurs(c.coeurs)
            .into_iter()
            // « groupe,thread » ; les totaux « _Total » et « 0,_Total » sont ignorés
            .filter_map(|(n, v)| n.split_once(',').and_then(|(g, t)| Some((g.parse().ok()?, t.parse().ok()?))).map(|k| (k, v.clamp(0.0, 100.0).round() as u8)))
            .collect();
        coeurs.sort();
        m.cpu.coeurs = coeurs.into_iter().map(|c| c.1).collect();
        let (lus, ecrits) = (c.valeurs(c.lecture), c.valeurs(c.ecriture));
        let total = |l: &[(String, f64)]| l.iter().find(|v| v.0 == "_Total").map(|v| v.1);
        (m.lecture, m.ecriture) = (total(&lus), total(&ecrits));
        m.debits = debits(lus, ecrits);
        if m.gpu.vram_utilisee.is_none() {
            m.gpu.vram_utilisee = c.valeurs(c.vram).into_iter().map(|v| v.1 as u64).max().filter(|v| *v > 0);
        }
        // Dixièmes de kelvin
        let zone = c.valeurs(c.zones).into_iter().map(|z| z.1 / 10.0 - 273.15).filter(|t| (10.0..=115.0).contains(t)).fold(None, |a: Option<f64>, t| Some(a.map_or(t, |a| a.max(t))));
        if let Some(t) = zone {
            let (premier, varie) = s.zone.unwrap_or((t, false));
            let varie = varie || (t - premier).abs() >= 1.0;
            s.zone = Some((premier, varie));
            if varie && m.cpu.temp.is_none() {
                (m.cpu.temp, m.cpu.source) = (Some(t), Some("carte mère"));
            }
        }
    }

    if s.disques_lus.is_none_or(|t| t.elapsed() > Duration::from_secs(10)) {
        s.disques = (0..8).filter_map(|n| Some(TempDisque { numero: n, temp: temp_disque(n)? })).collect();
        s.disques_lus = Some(Instant::now());
    }
    m.disques = s.disques.clone();
    m
}

/// Relevé léger pendant une partie, avec sa propre session : l'interface peut s'ouvrir et se fermer sans le couper
static PARTIE: Mutex<Option<(Option<Compteurs>, Option<Nvml>)>> = Mutex::new(None);
unsafe impl Send for Compteurs {}
unsafe impl Send for Nvml {}

pub fn en_jeu() -> crate::limites::Releve {
    let mut verrou = PARTIE.lock().unwrap();
    let neuf = verrou.is_none();
    let (compteurs, nvml) = verrou.get_or_insert_with(|| (Compteurs::ouvrir(false), Nvml::ouvrir()));
    let mut r = crate::limites::Releve::default();
    if let Some(c) = compteurs {
        unsafe { PdhCollectQueryData(c.requete) };
        // La charge se mesure entre deux relevés : le premier ne vaut rien
        if !neuf {
            let t: Vec<f64> = c.valeurs(c.coeurs).into_iter().filter(|(n, _)| !n.contains("_Total")).map(|v| v.1.clamp(0.0, 100.0)).collect();
            r.cpu = (!t.is_empty()).then(|| t.iter().sum::<f64>() / t.len() as f64);
        }
    }
    if let Some(g) = nvml.as_ref().map(Nvml::lire) {
        r.vram = g.vram_utilisee.zip(g.vram_totale).map(|(u, t)| u as f64 / t as f64 * 100.0);
        r.chaleur = g.bride == Some("chaleur");
    }
    let totale = crate::systeme::memoire_totale();
    r.ram = (totale > 0).then(|| 100.0 - crate::systeme::memoire_libre() as f64 / totale as f64 * 100.0);
    r.gpu = crate::nvidia::utilisation();
    r.temp_cpu = temp_cpu().map(|t| t.round() as i32);
    r
}

pub fn fin_de_partie() {
    *PARTIE.lock().unwrap() = None;
}

/// Referme tout (le PC en 3D n'est plus affiché)
pub fn fermer() {
    *SESSION.lock().unwrap() = None;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debits_par_disque() {
        let v = |n: &str, x: f64| (n.to_string(), x);
        let l = debits(vec![v("1 D: E:", 3.0), v("0 C:", 1.0), v("_Total", 4.0), v("2", 0.0)], vec![v("0 C:", 7.0), v("_Total", 7.0)]);
        assert_eq!(l.iter().map(|d| (d.numero, d.lettres.join(" "), d.lecture, d.ecriture)).collect::<Vec<_>>(), [(0, "C:".into(), 1.0, 7.0), (1, "D: E:".into(), 3.0, 0.0), (2, "".into(), 0.0, 0.0)]);
    }

    #[test]
    fn mesures_reelles() {
        lire();
        std::thread::sleep(Duration::from_millis(1100));
        let m = lire();
        println!("{}", serde_json::to_string(&m).unwrap());
        let threads = std::thread::available_parallelism().unwrap().get();
        assert!(m.cpu.coeurs.len() >= threads, "{} threads mesurés sur {threads}", m.cpu.coeurs.len());
        println!("LECTURE débits : {:?}", m.debits);
        assert!(m.debits.iter().any(|d| d.lettres.iter().any(|l| l == "C:")), "{:?}", m.debits);
        let somme: f64 = m.debits.iter().map(|d| d.lecture + d.ecriture).sum();
        assert!((somme - m.lecture.unwrap() - m.ecriture.unwrap()).abs() <= somme * 0.02 + 1.0, "somme {somme}");
        en_jeu();
        std::thread::sleep(Duration::from_millis(300));
        assert!(en_jeu().cpu.is_some_and(|c| (0.0..=100.0).contains(&c)));
        fermer();
        assert!(PARTIE.lock().unwrap().is_some(), "fermer l'interface ne coupe pas le relevé de la partie");
        fin_de_partie();
        assert!(SESSION.lock().unwrap().is_none());
    }
}
