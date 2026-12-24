// Accès direct à Windows (API Win32, sans PowerShell) : processus, priorité, mémoire, plan d'alimentation.

use std::os::windows::process::CommandExt;
use std::process::{Command, Output};
use std::sync::Mutex;
use std::time::Instant;

use windows_sys::Win32::Foundation::{CloseHandle, FILETIME, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
use windows_sys::Win32::System::Threading::{
    GetCurrentProcess, GetProcessTimes, OpenProcess, QueryFullProcessImageNameW, SetPriorityClass, TerminateProcess,
    HIGH_PRIORITY_CLASS, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_INFORMATION, PROCESS_TERMINATE,
};

pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const PLAN_EQUILIBRE: &str = "381b4222-f694-41f0-9685-ff5bb260df2e";
pub const PLAN_PERF: &str = "8c5e7fd1-ce92-466d-be55-c3230bc7bdb8";
pub const PLAN_OPTIMAL: &str = "e9a42b02-d5df-448d-aa00-03f14749eb61";

pub struct Processus {
    pub pid: u32,
    pub parent: u32,
    pub nom: String,
}

/// Liste des processus : un instantané Toolhelp coûte moins d'une milliseconde.
pub fn processus() -> Vec<Processus> {
    let mut liste = Vec::new();
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return liste;
        }
        let mut e: PROCESSENTRY32W = std::mem::zeroed();
        e.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut ok = Process32FirstW(snap, &mut e);
        while ok != 0 {
            let fin = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            liste.push(Processus {
                pid: e.th32ProcessID,
                parent: e.th32ParentProcessID,
                nom: String::from_utf16_lossy(&e.szExeFile[..fin]),
            });
            ok = Process32NextW(snap, &mut e);
        }
        CloseHandle(snap);
    }
    liste
}

/// Un processus et tout ce qu'il a lancé, chacun une seule fois. Windows réutilise les numéros : le parent déjà fermé de l'app
/// peut avoir laissé le sien à un de ses enfants, et la liste tournerait en rond sans fin (4 Go en quelques minutes).
pub fn famille(pid: u32, procs: &[Processus]) -> Vec<u32> {
    let mut l = vec![pid];
    let mut vus = std::collections::HashSet::from([pid]);
    let mut i = 0;
    while let Some(parent) = l.get(i).copied() {
        l.extend(procs.iter().filter(|p| p.parent == parent && vus.insert(p.pid)).map(|p| p.pid));
        i += 1;
    }
    l
}

struct Poignee(HANDLE);

impl Poignee {
    fn ouvrir(droits: u32, pid: u32) -> Option<Self> {
        let h = unsafe { OpenProcess(droits, 0, pid) };
        (!h.is_null()).then(|| Self(h))
    }
}

impl Drop for Poignee {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

pub fn priorite_haute(pid: u32) -> bool {
    Poignee::ouvrir(PROCESS_SET_INFORMATION, pid).map_or(false, |h| unsafe { SetPriorityClass(h.0, HIGH_PRIORITY_CLASS) != 0 })
}

/// Passe un programme en priorité « inférieure à la normale ». Renvoie sa priorité d'avant
/// (seulement s'il était en priorité normale : on ne touche pas à ce que l'utilisateur a réglé lui-même).
pub fn priorite_basse(pid: u32) -> Option<u32> {
    use windows_sys::Win32::System::Threading::{GetPriorityClass, BELOW_NORMAL_PRIORITY_CLASS, NORMAL_PRIORITY_CLASS};
    let h = Poignee::ouvrir(PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION, pid)?;
    let avant = unsafe { GetPriorityClass(h.0) };
    (avant == NORMAL_PRIORITY_CLASS && unsafe { SetPriorityClass(h.0, BELOW_NORMAL_PRIORITY_CLASS) } != 0).then_some(avant)
}

pub fn en_priorite_basse(pid: u32) -> bool {
    use windows_sys::Win32::System::Threading::{GetPriorityClass, BELOW_NORMAL_PRIORITY_CLASS};
    Poignee::ouvrir(PROCESS_QUERY_LIMITED_INFORMATION, pid).is_some_and(|h| unsafe { GetPriorityClass(h.0) } == BELOW_NORMAL_PRIORITY_CLASS)
}

pub fn remettre_priorite(pid: u32, classe: u32) -> bool {
    Poignee::ouvrir(PROCESS_SET_INFORMATION, pid).map_or(false, |h| unsafe { SetPriorityClass(h.0, classe) != 0 })
}

/// Le Planificateur de tâches ouvre l'app en priorité basse, et tout ce qu'elle lance en hérite : Steam, les jeux, sa propre fenêtre.
/// Vrai si le programme était ralenti et ne l'est plus.
pub fn vitesse_normale(pid: u32) -> bool {
    use windows_sys::Win32::System::Threading::NORMAL_PRIORITY_CLASS;
    if !en_priorite_basse(pid) {
        return false;
    }
    let place = place(pid).unwrap_or((2, 5));
    rendre_place(pid, (place.0.max(2), place.1.max(5)));
    remettre_priorite(pid, NORMAL_PRIORITY_CLASS)
}

/// Mode efficacité de Windows : le programme tourne à basse fréquence, sur les cœurs économes s'il y en a.
/// Faux si le programme a déjà choisi lui-même (les navigateurs le font) : on n'y touche pas.
pub fn economiser(pid: u32) -> bool {
    let Some(h) = Poignee::ouvrir(PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION, pid) else { return false };
    lire_economie(&h).is_some_and(|e| e.ControlMask == 0) && ecrire_economie(&h, 1)
}

/// (choisi, au ralenti) : mode efficacité d'un programme
#[cfg(test)]
pub fn economie(pid: u32) -> Option<(u32, u32)> {
    lire_economie(&Poignee::ouvrir(PROCESS_QUERY_LIMITED_INFORMATION, pid)?).map(|e| (e.ControlMask, e.StateMask))
}

/// Windows décide à nouveau seul de la vitesse du programme
pub fn ne_plus_economiser(pid: u32) -> bool {
    Poignee::ouvrir(PROCESS_SET_INFORMATION, pid).is_some_and(|h| ecrire_economie(&h, 0))
}

fn lire_economie(h: &Poignee) -> Option<windows_sys::Win32::System::Threading::PROCESS_POWER_THROTTLING_STATE> {
    use windows_sys::Win32::System::Threading::{GetProcessInformation, ProcessPowerThrottling, PROCESS_POWER_THROTTLING_STATE};
    let mut e = PROCESS_POWER_THROTTLING_STATE { Version: 1, ControlMask: 0, StateMask: 0 };
    (unsafe { GetProcessInformation(h.0, ProcessPowerThrottling, &mut e as *mut _ as *mut _, std::mem::size_of_val(&e) as u32) } != 0).then_some(e)
}

fn ecrire_economie(h: &Poignee, masque: u32) -> bool {
    use windows_sys::Win32::System::Threading::{ProcessPowerThrottling, SetProcessInformation, PROCESS_POWER_THROTTLING_STATE};
    let e = PROCESS_POWER_THROTTLING_STATE { Version: 1, ControlMask: masque, StateMask: masque };
    unsafe { SetProcessInformation(h.0, ProcessPowerThrottling, &e as *const _ as *const _, std::mem::size_of_val(&e) as u32) != 0 }
}

#[link(name = "ntdll")]
extern "system" {
    fn NtQueryInformationProcess(h: HANDLE, genre: i32, donnees: *mut u32, taille: u32, lus: *mut u32) -> i32;
    fn NtSetInformationProcess(h: HANDLE, genre: i32, donnees: *const u32, taille: u32) -> i32;
}
/// ProcessIoPriority : 2 normal, 1 bas. Priorité des pages en mémoire : 5 normal, 2 basse.
const PRIORITE_DISQUE: i32 = 33;

fn ecrire_place(h: &Poignee, disque: u32, memoire: u32) -> bool {
    use windows_sys::Win32::System::Threading::{ProcessMemoryPriority, SetProcessInformation, MEMORY_PRIORITY_INFORMATION};
    let m = MEMORY_PRIORITY_INFORMATION { MemoryPriority: memoire };
    unsafe {
        let d = NtSetInformationProcess(h.0, PRIORITE_DISQUE, &disque, 4) == 0;
        let m = SetProcessInformation(h.0, ProcessMemoryPriority, &m as *const _ as *const _, std::mem::size_of_val(&m) as u32) != 0;
        d && m
    }
}

/// (disque, mémoire) d'un programme
fn lire_place(h: &Poignee) -> Option<(u32, u32)> {
    use windows_sys::Win32::System::Threading::{GetProcessInformation, ProcessMemoryPriority, MEMORY_PRIORITY_INFORMATION};
    let (mut d, mut lus, mut m) = (0u32, 0u32, MEMORY_PRIORITY_INFORMATION { MemoryPriority: 0 });
    unsafe {
        (NtQueryInformationProcess(h.0, PRIORITE_DISQUE, &mut d, 4, &mut lus) == 0
            && GetProcessInformation(h.0, ProcessMemoryPriority, &mut m as *mut _ as *mut _, std::mem::size_of_val(&m) as u32) != 0)
            .then_some((d, m.MemoryPriority))
    }
}

/// Priorités (disque, mémoire) d'un programme : 2 et 5 en temps normal
pub fn place(pid: u32) -> Option<(u32, u32)> {
    lire_place(&Poignee::ouvrir(PROCESS_QUERY_LIMITED_INFORMATION, pid)?)
}

/// Sur le disque et en mémoire, le programme passe après le jeu. Renvoie ses priorités d'avant, ou rien s'il était déjà en retrait.
pub fn ceder_place(pid: u32) -> Option<(u32, u32)> {
    let h = Poignee::ouvrir(PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION, pid)?;
    let avant = lire_place(&h).filter(|(d, m)| *d > 1 || *m > 2)?;
    if ecrire_place(&h, avant.0.min(1), avant.1.min(2)) {
        return Some(avant);
    }
    ecrire_place(&h, avant.0, avant.1);
    None
}

pub fn rendre_place(pid: u32, avant: (u32, u32)) -> bool {
    Poignee::ouvrir(PROCESS_SET_INFORMATION, pid).is_some_and(|h| ecrire_place(&h, avant.0, avant.1))
}

/// Les processeurs logiques vus par Windows
pub fn coeurs() -> Vec<crate::coeurs::Coeur> {
    use windows_sys::Win32::System::SystemInformation::{GetLogicalProcessorInformation, GetSystemCpuSetInformation, RelationCache, SYSTEM_CPU_SET_INFORMATION, SYSTEM_LOGICAL_PROCESSOR_INFORMATION as Info};
    let mut taille = 0u32;
    unsafe { GetLogicalProcessorInformation(std::ptr::null_mut(), &mut taille) };
    let mut caches: Vec<Info> = vec![unsafe { std::mem::zeroed() }; taille as usize / std::mem::size_of::<Info>()];
    if unsafe { GetLogicalProcessorInformation(caches.as_mut_ptr(), &mut taille) } == 0 {
        caches.clear();
    }
    let l3 = |i: u8| caches.iter().filter(|c| c.Relationship == RelationCache && i < 64 && c.ProcessorMask >> i & 1 == 1)
        .map(|c| unsafe { c.Anonymous.Cache }).find(|c| c.Level == 3).map_or(0, |c| c.Size / 1024);
    let mut octets = 0u32;
    unsafe { GetSystemCpuSetInformation(std::ptr::null_mut(), 0, &mut octets, std::ptr::null_mut(), 0) };
    let mut l: Vec<SYSTEM_CPU_SET_INFORMATION> = vec![Default::default(); octets as usize / std::mem::size_of::<SYSTEM_CPU_SET_INFORMATION>()];
    if l.is_empty() || unsafe { GetSystemCpuSetInformation(l.as_mut_ptr(), octets, &mut octets, std::ptr::null_mut(), 0) } == 0 {
        return vec![];
    }
    l.iter().map(|c| unsafe { c.Anonymous.CpuSet }).filter(|c| c.Group == 0)
        .map(|c| crate::coeurs::Coeur { id: c.Id, coeur: c.CoreIndex, classe: c.EfficiencyClass, l3_ko: l3(c.LogicalProcessorIndex) })
        .collect()
}

/// Limite un programme à ces processeurs (liste vide : il les retrouve tous). Faux s'il avait déjà son propre choix.
pub fn cantonner(pid: u32, ids: &[u32]) -> bool {
    use windows_sys::Win32::System::Threading::{GetProcessDefaultCpuSets, SetProcessDefaultCpuSets, PROCESS_SET_LIMITED_INFORMATION};
    let Some(h) = Poignee::ouvrir(PROCESS_SET_LIMITED_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION, pid) else { return false };
    let mut deja = 0u32;
    unsafe { GetProcessDefaultCpuSets(h.0, std::ptr::null_mut(), 0, &mut deja) };
    if !ids.is_empty() && deja > 0 {
        return false;
    }
    unsafe { SetProcessDefaultCpuSets(h.0, if ids.is_empty() { std::ptr::null() } else { ids.as_ptr() }, ids.len() as u32) != 0 }
}

/// Limité exactement à ces processeurs
pub fn est_cantonne(pid: u32, ids: &[u32]) -> bool {
    use windows_sys::Win32::System::Threading::GetProcessDefaultCpuSets;
    let Some(h) = Poignee::ouvrir(PROCESS_QUERY_LIMITED_INFORMATION, pid) else { return false };
    let (mut l, mut n) = (vec![0u32; ids.len()], 0u32);
    if ids.is_empty() || unsafe { GetProcessDefaultCpuSets(h.0, l.as_mut_ptr(), l.len() as u32, &mut n) } == 0 || n as usize != ids.len() {
        return false;
    }
    l.iter().all(|i| ids.contains(i))
}

/// Groupe de processus (« job » Windows) fermé avec l'app : tout outil qu'on y rattache (FFmpeg, PresentMon)
/// est arrêté par Windows quand FPS Cagoule se ferme, plante ou se met à jour. Rien d'autre n'y est mis
/// (les jeux et l'installateur des mises à jour doivent survivre à l'app).
fn groupe_app() -> Option<HANDLE> {
    use std::sync::OnceLock;
    use windows_sys::Win32::System::JobObjects::{
        CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    static GROUPE: OnceLock<usize> = OnceLock::new();
    let h = *GROUPE.get_or_init(|| unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return 0;
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        SetInformationJobObject(job, JobObjectExtendedLimitInformation, &info as *const _ as *const _, std::mem::size_of_val(&info) as u32);
        // La poignée n'est jamais fermée : Windows la ferme à la fin de l'app, et arrête alors le groupe
        job as usize
    });
    (h != 0).then_some(h as HANDLE)
}

/// Rattache un outil lancé par l'app à son groupe : il s'arrêtera avec elle
pub fn attacher_a_l_app(enfant: &std::process::Child) {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::System::JobObjects::AssignProcessToJobObject;
    if let Some(job) = groupe_app() {
        unsafe { AssignProcessToJobObject(job, enfant.as_raw_handle() as HANDLE) };
    }
}

/// Arrête les copies d'un outil de l'app restées ouvertes (versions d'avant le groupe, app tuée…)
pub fn arreter_orphelins(exe: &std::path::Path) -> usize {
    let Some(nom) = exe.file_name().map(|n| n.to_string_lossy().to_lowercase()) else { return 0 };
    let cible = exe.to_string_lossy().to_lowercase();
    processus()
        .into_iter()
        .filter(|p| p.nom.to_lowercase() == nom)
        .filter(|p| chemin_exe(p.pid).is_some_and(|c| c.to_lowercase() == cible))
        .filter(|p| terminer(p.pid))
        .count()
}

pub fn terminer(pid: u32) -> bool {
    Poignee::ouvrir(PROCESS_TERMINATE, pid).map_or(false, |h| unsafe { TerminateProcess(h.0, 0) != 0 })
}

pub fn chemin_exe(pid: u32) -> Option<String> {
    let h = Poignee::ouvrir(PROCESS_QUERY_LIMITED_INFORMATION, pid)?;
    let mut buf = [0u16; 1024];
    let mut taille = buf.len() as u32;
    let ok = unsafe { QueryFullProcessImageNameW(h.0, 0, buf.as_mut_ptr(), &mut taille) };
    (ok != 0).then(|| String::from_utf16_lossy(&buf[..taille as usize]))
}

/// Mémoire privée d'un processus, en octets.
/// Mémoire d'un processus comme la montre le Gestionnaire des tâches : ensemble de travail privé (mémoire réellement
/// occupée et propre au processus). L'ancienne mesure (mémoire réservée) gonflait l'interface et l'enregistreur.
/// Windows d'avant 1809 : ensemble de travail.
pub fn memoire(pid: u32) -> u64 {
    use windows_sys::Win32::System::ProcessStatus::PROCESS_MEMORY_COUNTERS_EX2;
    let Some(h) = Poignee::ouvrir(PROCESS_QUERY_LIMITED_INFORMATION, pid) else { return 0 };
    unsafe {
        let mut c: PROCESS_MEMORY_COUNTERS_EX2 = std::mem::zeroed();
        c.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX2>() as u32;
        if GetProcessMemoryInfo(h.0, &mut c as *mut _ as *mut PROCESS_MEMORY_COUNTERS, c.cb) != 0 {
            return c.PrivateWorkingSetSize as u64;
        }
        let mut c: PROCESS_MEMORY_COUNTERS = std::mem::zeroed();
        c.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
        if GetProcessMemoryInfo(h.0, &mut c, c.cb) != 0 {
            c.WorkingSetSize as u64
        } else {
            0
        }
    }
}

fn filetime(f: &FILETIME) -> u64 {
    ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64
}

/// Heure de lancement d'un programme encore ouvert (centaines de nanosecondes)
pub fn depart(pid: u32) -> Option<u64> {
    let h = Poignee::ouvrir(PROCESS_QUERY_LIMITED_INFORMATION, pid)?;
    unsafe {
        // Windows garde la fiche d'un programme fermé tant que quelqu'un la regarde ; 259 : toujours en marche
        let mut code = 0;
        if windows_sys::Win32::System::Threading::GetExitCodeProcess(h.0, &mut code) == 0 || code != 259 {
            return None;
        }
        let (mut a, mut b, mut k, mut u): (FILETIME, FILETIME, FILETIME, FILETIME) = std::mem::zeroed();
        (GetProcessTimes(h.0, &mut a, &mut b, &mut k, &mut u) != 0).then(|| filetime(&a))
    }
}

/// Temps de processeur utilisé par un programme depuis son lancement (centaines de nanosecondes)
pub fn temps_cpu(pid: u32) -> Option<u64> {
    let h = Poignee::ouvrir(PROCESS_QUERY_LIMITED_INFORMATION, pid)?;
    unsafe {
        let (mut a, mut b, mut k, mut u): (FILETIME, FILETIME, FILETIME, FILETIME) = std::mem::zeroed();
        (GetProcessTimes(h.0, &mut a, &mut b, &mut k, &mut u) != 0).then(|| filetime(&k) + filetime(&u))
    }
}

/// Version du pilote de la carte graphique dédiée (« 591.44 » chez NVIDIA), lue dans le registre
pub fn pilote_graphique() -> Option<String> {
    use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};
    let classe = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}").ok()?;
    let lire = |k: String| {
        let c = classe.open_subkey(k).ok()?;
        let (f, v): (String, String) = (c.get_value("ProviderName").ok()?, c.get_value("DriverVersion").ok()?);
        let rang = if f.contains("NVIDIA") { 3 } else if f.contains("Advanced Micro") || f.contains("AMD") { 2 } else if f.contains("Intel") { 1 } else { return None };
        let nombres: Vec<u32> = v.split('.').filter_map(|n| n.parse().ok()).collect();
        Some((rang, nombres, v))
    };
    let (rang, _, v) = classe.enum_keys().flatten().filter(|k| k.starts_with('0')).filter_map(lire).max()?;
    Some(if rang == 3 { version_nvidia(&v) } else { v })
}

/// Version complète de Windows, mises à jour comprises : « 26200.7462 »
pub fn version_windows() -> Option<String> {
    use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};
    let c = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion").ok()?;
    let (v, r): (String, u32) = (c.get_value("CurrentBuildNumber").ok()?, c.get_value("UBR").ok()?);
    Some(format!("{v}.{r}"))
}

/// Date de dernière écriture du programme d'un processus, en secondes Unix
pub fn date_exe(pid: u32) -> Option<u64> {
    let date = std::fs::metadata(chemin_exe(pid)?).ok()?.modified().ok()?;
    Some(date.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs())
}

/// 32.0.15.9144 → 591.44
fn version_nvidia(v: &str) -> String {
    let c: String = v.chars().filter(char::is_ascii_digit).collect();
    if c.len() < 5 { v.into() } else { format!("{}.{}", &c[c.len() - 5..c.len() - 2], &c[c.len() - 2..]) }
}

static DERNIER_CPU: Mutex<Option<(Instant, u64)>> = Mutex::new(None);

/// Part du processeur utilisée par l'app depuis le dernier appel, en % de la machine entière.
pub fn cpu_app() -> f64 {
    let temps = unsafe {
        let (mut a, mut b, mut k, mut u): (FILETIME, FILETIME, FILETIME, FILETIME) = std::mem::zeroed();
        GetProcessTimes(GetCurrentProcess(), &mut a, &mut b, &mut k, &mut u);
        filetime(&k) + filetime(&u)
    };
    let maintenant = Instant::now();
    let coeurs = std::thread::available_parallelism().map_or(1, |n| n.get()) as f64;
    let mut dernier = DERNIER_CPU.lock().unwrap();
    let pct = match *dernier {
        Some((t0, c0)) => {
            let ecoule = maintenant.duration_since(t0).as_secs_f64();
            if ecoule > 0.0 { (temps.saturating_sub(c0) as f64 / 1e7) / ecoule / coeurs * 100.0 } else { 0.0 }
        }
        None => 0.0,
    };
    *dernier = Some((maintenant, temps));
    pct
}

static DERNIERE_CHARGE: Mutex<Option<(u64, u64)>> = Mutex::new(None);

/// Charge du processeur depuis le dernier appel (tous les programmes), en %. None au premier appel.
pub fn charge_cpu() -> Option<f64> {
    use windows_sys::Win32::System::Threading::GetSystemTimes;
    let (libre, total) = unsafe {
        let (mut i, mut k, mut u): (FILETIME, FILETIME, FILETIME) = std::mem::zeroed();
        if GetSystemTimes(&mut i, &mut k, &mut u) == 0 {
            return None;
        }
        // Le temps noyau comprend déjà le temps libre
        (filetime(&i), filetime(&k) + filetime(&u))
    };
    let avant = DERNIERE_CHARGE.lock().unwrap().replace((libre, total))?;
    let ecoule = total.checked_sub(avant.1).filter(|t| *t > 0)?;
    Some((100.0 - libre.saturating_sub(avant.0) as f64 * 100.0 / ecoule as f64).clamp(0.0, 100.0))
}

/// Lance un programme sans ouvrir de console.
pub fn executer(programme: &str, args: &[&str]) -> std::io::Result<Output> {
    Command::new(programme).args(args).creation_flags(CREATE_NO_WINDOW).output()
}

fn extraire_guid(texte: &str) -> Option<String> {
    texte
        .split(|c: char| !(c.is_ascii_hexdigit() || c == '-'))
        .find(|m| m.len() == 36 && m.matches('-').count() == 4)
        .map(str::to_lowercase)
}

/// GUID de tous les plans d'alimentation présents sur le PC.
pub fn plans_existants() -> Vec<String> {
    let Ok(sortie) = executer("powercfg", &["/list"]) else { return vec![] };
    String::from_utf8_lossy(&sortie.stdout).lines().filter_map(extraire_guid).collect()
}

pub fn plan_actif() -> Option<String> {
    plan_actuel().map(|p| p.1)
}

/// Le plan actif, et son identifiant en texte
pub fn plan_actuel() -> Option<(windows_sys::core::GUID, String)> {
    use windows_sys::Win32::{Foundation::LocalFree, System::Power::PowerGetActiveScheme};
    let mut p = std::ptr::null_mut();
    if unsafe { PowerGetActiveScheme(std::ptr::null_mut(), &mut p) } != 0 || p.is_null() {
        return None;
    }
    let g = unsafe { *p };
    unsafe { LocalFree(p.cast()) };
    Some((g, depuis_guid(&g)))
}

/// Première ligne non vide de la réponse d'un programme (pour expliquer un refus).
fn message(sortie: &Output) -> String {
    let texte = format!("{}\n{}", String::from_utf8_lossy(&sortie.stdout), String::from_utf8_lossy(&sortie.stderr));
    texte.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or("sans détail").to_string()
}

fn essayer_plan(guid: &str) -> Result<(), String> {
    let sortie = executer("powercfg", &["/setactive", guid]).map_err(|e| e.to_string())?;
    if sortie.status.success() { Ok(()) } else { Err(message(&sortie)) }
}

pub fn activer_plan_guid(guid: &str) -> bool {
    essayer_plan(guid).is_ok()
}

/// Active un plan intégré (Performances élevées ou optimales). Certains PC ne l'ont plus :
/// on en crée alors une copie, dont le GUID est renvoyé pour être mémorisé.
pub fn activer_plan(modele: &str, copie: Option<&str>) -> Result<Option<String>, String> {
    if let Some(p) = copie {
        if activer_plan_guid(p) {
            return Ok(None);
        }
    }
    let refus = match essayer_plan(modele) {
        Ok(()) => return Ok(None),
        Err(e) => e,
    };
    let sortie = executer("powercfg", &["-duplicatescheme", modele]).map_err(|e| e.to_string())?;
    let Some(guid) = extraire_guid(&String::from_utf8_lossy(&sortie.stdout)).filter(|_| sortie.status.success()) else {
        return Err(format!("Windows refuse ce plan d'alimentation ({refus} ; {})", message(&sortie)));
    };
    essayer_plan(&guid).map(|_| Some(guid)).map_err(|e| format!("Windows refuse ce plan d'alimentation ({e})"))
}

/* ---------- Mode d'alimentation de Windows 11 (Paramètres → Alimentation) ---------- */
// Sur les PC en veille moderne (la plupart des portables récents), Windows n'accepte que le plan
// Équilibré : le seul réglage possible est ce mode, fait de surcouches au plan Équilibré.

pub const MODE_PERF: &str = "ded574b5-45a0-4f42-8737-46345c09c238";

fn fonction(dll: &str, nom: &[u8]) -> Option<unsafe extern "system" fn() -> isize> {
    use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
    let dll: Vec<u16> = dll.encode_utf16().chain(std::iter::once(0)).collect();
    unsafe {
        let module = LoadLibraryW(dll.as_ptr());
        if module.is_null() {
            return None;
        }
        GetProcAddress(module, nom.as_ptr())
    }
}

fn vers_guid(texte: &str) -> Option<windows_sys::core::GUID> {
    let hex: String = texte.chars().filter(|c| *c != '-').collect();
    (hex.len() == 32).then(|| u128::from_str_radix(&hex, 16).ok()).flatten().map(windows_sys::core::GUID::from_u128)
}

fn depuis_guid(g: &windows_sys::core::GUID) -> String {
    let fin: String = g.data4[2..].iter().map(|o| format!("{o:02x}")).collect();
    format!("{:08x}-{:04x}-{:04x}-{:02x}{:02x}-{fin}", g.data1, g.data2, g.data3, g.data4[0], g.data4[1])
}

/// Mode d'alimentation actuel, None si Windows ne le gère pas.
pub fn mode_alimentation() -> Option<String> {
    type Lire = unsafe extern "system" fn(*mut windows_sys::core::GUID) -> u32;
    let f: Lire = unsafe { std::mem::transmute(fonction("powrprof.dll", b"PowerGetEffectiveOverlayScheme\0")?) };
    let mut g: windows_sys::core::GUID = unsafe { std::mem::zeroed() };
    (unsafe { f(&mut g) } == 0).then(|| depuis_guid(&g))
}

pub fn changer_mode_alimentation(guid: &str) -> bool {
    // Le GUID est passé par valeur ; en x64, une structure de 16 octets passe par adresse
    type Changer = unsafe extern "system" fn(*const windows_sys::core::GUID) -> u32;
    let (Some(f), Some(g)) = (fonction("powrprof.dll", b"PowerSetActiveOverlayScheme\0"), vers_guid(guid)) else { return false };
    let f: Changer = unsafe { std::mem::transmute(f) };
    unsafe { f(&g) == 0 }
}

/// PC en veille moderne (« Modern Standby »).
pub fn veille_moderne() -> bool {
    use windows_sys::Win32::System::Power::{GetPwrCapabilities, SYSTEM_POWER_CAPABILITIES};
    let mut c: SYSTEM_POWER_CAPABILITIES = unsafe { std::mem::zeroed() };
    unsafe { GetPwrCapabilities(&mut c) && c.AoAc }
}

/// Ce qu'il faut remettre après un passage en performances.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Retour {
    Plan(String),
    Mode(String),
}

pub struct Passage {
    /// None : déjà en performances, rien à remettre
    pub retour: Option<Retour>,
    pub plan_cree: Option<String>,
    pub libelle: &'static str,
}

/// Passe en performances : le plan `modele` (copie créée au besoin), ou à défaut le mode
/// « Meilleures performances » de Windows 11.
pub fn passer_en_performances(modele: &str, copie: Option<&str>, nom_plan: &'static str) -> Result<Passage, String> {
    let avant = plan_actif().unwrap_or_else(|| PLAN_EQUILIBRE.to_string());
    match activer_plan(modele, copie) {
        Ok(cree) => Ok(Passage { retour: Some(Retour::Plan(avant)), plan_cree: cree, libelle: nom_plan }),
        Err(refus) => {
            let mode = mode_alimentation().ok_or_else(|| refus.clone())?;
            if mode == MODE_PERF {
                return Ok(Passage { retour: None, plan_cree: None, libelle: "Meilleures performances" });
            }
            if changer_mode_alimentation(MODE_PERF) {
                Ok(Passage { retour: Some(Retour::Mode(mode)), plan_cree: None, libelle: "Meilleures performances" })
            } else {
                Err(format!("{refus}. Le mode « Meilleures performances » est aussi refusé."))
            }
        }
    }
}

pub fn remettre(r: &Retour) -> bool {
    match r {
        Retour::Plan(g) => activer_plan_guid(g),
        Retour::Mode(g) => changer_mode_alimentation(g),
    }
}

/// Heure du dernier démarrage de Windows (secondes Unix).
pub fn demarrage_windows() -> u64 {
    use windows_sys::Win32::System::SystemInformation::GetTickCount64;
    let maintenant = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    maintenant.saturating_sub(unsafe { GetTickCount64() } / 1000)
}

pub fn redemarrer() -> Result<(), String> {
    executer("shutdown", &["/r", "/t", "10", "/c", "FPS Cagoule : redémarrage pour terminer les optimisations"])
        .map_err(|e| e.to_string())
        .and_then(|s| if s.status.success() { Ok(()) } else { Err(message(&s)) })
}

/// Plans considérés comme « performances » : les intégrés et leurs copies créées par l'app.
pub fn est_plan_perf(guid: &str, persos: &[Option<String>]) -> bool {
    guid == PLAN_PERF || guid == PLAN_OPTIMAL || persos.iter().flatten().any(|p| p == guid)
}

/* ---------- Boost max : minuteur et mémoire en veille (fonctions de ntdll) ---------- */

fn ntdll(nom: &[u8]) -> Option<unsafe extern "system" fn() -> isize> {
    fonction("ntdll.dll", nom)
}

/// Minuteur système à 0,5 ms (au lieu de 15,6 ms) : les jeux réveillent leurs fils plus précisément,
/// ce qui régularise le rythme des images. `false` rend la main à Windows.
pub fn minuteur_precis(actif: bool) -> bool {
    type SetTimer = unsafe extern "system" fn(u32, u8, *mut u32) -> i32;
    let Some(f) = ntdll(b"NtSetTimerResolution\0") else { return false };
    let f: SetTimer = unsafe { std::mem::transmute(f) };
    let mut actuel = 0u32;
    unsafe { f(5000, actif as u8, &mut actuel) == 0 }
}

/// Mémoire disponible (octets).
pub fn memoire_libre() -> u64 {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    unsafe {
        let mut m: MEMORYSTATUSEX = std::mem::zeroed();
        m.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
        if GlobalMemoryStatusEx(&mut m) != 0 { m.ullAvailPhys } else { 0 }
    }
}

/// Mémoire vive installée (octets).
/// Espace libre et taille du disque de Windows (C:), en octets
pub fn disque_systeme() -> (u64, u64) {
    let lecteur = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
    let chemin: Vec<u16> = format!("{lecteur}\\").encode_utf16().chain(Some(0)).collect();
    let (mut libre, mut total, mut libre_total) = (0u64, 0u64, 0u64);
    unsafe {
        windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(chemin.as_ptr(), &mut libre, &mut total, &mut libre_total);
    }
    (libre, total)
}

/// Secondes de marche depuis le démarrage de Windows, sans les veilles (`Instant`, lui, les compte)
pub fn marche_s() -> u64 {
    #[link(name = "kernel32")]
    extern "system" {
        fn QueryUnbiasedInterruptTime(t: *mut u64) -> i32;
    }
    let mut t = 0u64;
    unsafe { QueryUnbiasedInterruptTime(&mut t) };
    t / 10_000_000
}

/// Secondes depuis le démarrage de Windows
pub fn allume_depuis() -> u64 {
    unsafe { windows_sys::Win32::System::SystemInformation::GetTickCount64() / 1000 }
}

pub fn memoire_totale() -> u64 {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    unsafe {
        let mut m: MEMORYSTATUSEX = std::mem::zeroed();
        m.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
        if GlobalMemoryStatusEx(&mut m) != 0 { m.ullTotalPhys } else { 0 }
    }
}

/// Temps de processeur pris par le fil en cours, en ms (tests)
#[cfg(test)]
pub fn temps_fil_ms() -> f64 {
    use windows_sys::Win32::System::Threading::{GetCurrentThread, GetThreadTimes};
    unsafe {
        let (mut a, mut b, mut k, mut u): (FILETIME, FILETIME, FILETIME, FILETIME) = std::mem::zeroed();
        GetThreadTimes(GetCurrentThread(), &mut a, &mut b, &mut k, &mut u);
        (filetime(&k) + filetime(&u)) as f64 / 10_000.0
    }
}

/// Un droit est-il allumé en ce moment ? (tests)
#[cfg(test)]
pub fn droit_actif(droit: &str) -> Option<bool> {
    use windows_sys::Win32::Foundation::LUID;
    use windows_sys::Win32::Security::{GetTokenInformation, LookupPrivilegeValueW, TokenPrivileges, LUID_AND_ATTRIBUTES, SE_PRIVILEGE_ENABLED, TOKEN_QUERY};
    use windows_sys::Win32::System::Threading::OpenProcessToken;
    unsafe {
        let (mut jeton, mut luid, mut n): (HANDLE, LUID, u32) = (std::ptr::null_mut(), std::mem::zeroed(), 0);
        let nom: Vec<u16> = droit.encode_utf16().chain([0]).collect();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut jeton) == 0 || LookupPrivilegeValueW(std::ptr::null(), nom.as_ptr(), &mut luid) == 0 {
            return None;
        }
        // Des u32 : la liste (nombre, puis couples de 12 octets) est alignée sur 4
        let mut t = vec![0u32; 1024];
        let ok = GetTokenInformation(jeton, TokenPrivileges, t.as_mut_ptr().cast(), 4096, &mut n) != 0;
        CloseHandle(jeton);
        let l = std::slice::from_raw_parts(t.as_ptr().add(1).cast::<LUID_AND_ATTRIBUTES>(), t[0] as usize);
        l.iter().find(|p| ok && p.Luid.LowPart == luid.LowPart && p.Luid.HighPart == luid.HighPart).map(|p| p.Attributes & SE_PRIVILEGE_ENABLED != 0)
    }
}

/// Un service Windows est-il en marche ?
pub fn service_lance(nom: &str) -> bool {
    use windows_sys::Win32::System::Services::{
        CloseServiceHandle, OpenSCManagerW, OpenServiceW, QueryServiceStatus, SC_MANAGER_CONNECT, SERVICE_QUERY_STATUS, SERVICE_RUNNING, SERVICE_STATUS,
    };
    let large: Vec<u16> = nom.encode_utf16().chain([0]).collect();
    unsafe {
        let scm = OpenSCManagerW(std::ptr::null(), std::ptr::null(), SC_MANAGER_CONNECT);
        if scm.is_null() {
            return false;
        }
        let service = OpenServiceW(scm, large.as_ptr(), SERVICE_QUERY_STATUS);
        let mut etat: SERVICE_STATUS = std::mem::zeroed();
        let marche = !service.is_null() && QueryServiceStatus(service, &mut etat) != 0 && etat.dwCurrentState == SERVICE_RUNNING;
        if !service.is_null() {
            CloseServiceHandle(service);
        }
        CloseServiceHandle(scm);
        marche
    }
}

/// Active un droit que Windows garde éteint, même en administrateur
pub fn prendre_droit(droit: &str) -> Result<(), String> {
    regler_droit(droit, true)
}

/// Rend un droit dès qu'il ne sert plus : jamais gardé pendant une partie
pub fn rendre_droit(droit: &str) {
    let _ = regler_droit(droit, false);
}

fn regler_droit(droit: &str, actif: bool) -> Result<(), String> {
    use windows_sys::Win32::Foundation::{GetLastError, ERROR_SUCCESS, LUID};
    use windows_sys::Win32::Security::{
        AdjustTokenPrivileges, LookupPrivilegeValueW, LUID_AND_ATTRIBUTES, SE_PRIVILEGE_ENABLED, TOKEN_ADJUST_PRIVILEGES,
        TOKEN_PRIVILEGES, TOKEN_QUERY,
    };
    use windows_sys::Win32::System::Threading::OpenProcessToken;
    unsafe {
        let mut jeton: HANDLE = std::ptr::null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut jeton) == 0 {
            return Err("Droits administrateur nécessaires".into());
        }
        let nom: Vec<u16> = droit.encode_utf16().chain([0]).collect();
        let mut luid: LUID = std::mem::zeroed();
        let ok = LookupPrivilegeValueW(std::ptr::null(), nom.as_ptr(), &mut luid) != 0 && {
            let tp = TOKEN_PRIVILEGES { PrivilegeCount: 1, Privileges: [LUID_AND_ATTRIBUTES { Luid: luid, Attributes: if actif { SE_PRIVILEGE_ENABLED } else { 0 } }] };
            // Réussit même quand le droit n'est pas donné : seule l'erreur le dit
            AdjustTokenPrivileges(jeton, 0, &tp, 0, std::ptr::null_mut(), std::ptr::null_mut()) != 0 && GetLastError() == ERROR_SUCCESS
        };
        CloseHandle(jeton);
        if ok { Ok(()) } else { Err("Privilège refusé par Windows".into()) }
    }
}

/// Vide la liste de mémoire en veille (comme l'outil ISLC) : évite les saccades quand Windows
/// tarde à libérer de la mémoire pour le jeu. Renvoie le nombre d'octets rendus disponibles.
pub fn vider_memoire_veille() -> Result<u64, String> {
    type SetInfo = unsafe extern "system" fn(u32, *mut core::ffi::c_void, u32) -> i32;
    const SYSTEM_MEMORY_LIST_INFORMATION: u32 = 80;
    const MEMORY_PURGE_STANDBY_LIST: i32 = 4;

    let avant = memoire_libre();
    // Le privilège « profiler un seul processus » est nécessaire, même en administrateur
    prendre_droit("SeProfileSingleProcessPrivilege")?;
    unsafe {
        let f: SetInfo = std::mem::transmute(ntdll(b"NtSetSystemInformation\0").ok_or("Fonction Windows introuvable")?);
        let mut commande = MEMORY_PURGE_STANDBY_LIST;
        let statut = f(SYSTEM_MEMORY_LIST_INFORMATION, &mut commande as *mut i32 as *mut core::ffi::c_void, 4);
        if statut != 0 {
            return Err(format!("Windows a refusé (code {statut:#x})"));
        }
    }
    Ok(memoire_libre().saturating_sub(avant))
}

/* ---------- Mémoire par programme ---------- */

#[derive(serde::Serialize)]
pub struct ProgrammeMemoire {
    pub nom: String,
    /// Mo (mémoire privée, toutes les fenêtres du programme additionnées)
    pub mo: f64,
    pub processus: u32,
    /// Fait partie de Windows : ne pas proposer de le fermer
    pub protege: bool,
}

#[derive(serde::Serialize)]
pub struct EtatMemoire {
    pub totale_mo: f64,
    pub libre_mo: f64,
    pub programmes: Vec<ProgrammeMemoire>,
}

/// Les programmes qui utilisent le plus de mémoire, regroupés par nom (Discord, Chrome… ont plusieurs processus).
pub fn memoire_par_programme() -> EtatMemoire {
    let mut par_nom: std::collections::HashMap<String, (f64, u32)> = std::collections::HashMap::new();
    for p in processus() {
        let mo = memoire(p.pid) as f64 / 1048576.0;
        if mo <= 0.0 {
            continue;
        }
        let e = par_nom.entry(p.nom).or_insert((0.0, 0));
        e.0 += mo;
        e.1 += 1;
    }
    let mut programmes: Vec<ProgrammeMemoire> = par_nom.into_iter().map(|(nom, (mo, n))| ProgrammeMemoire { protege: est_protege(&nom), nom, mo, processus: n }).collect();
    programmes.sort_by(|a, b| b.mo.total_cmp(&a.mo));
    programmes.truncate(20);
    EtatMemoire { totale_mo: memoire_totale() as f64 / 1048576.0, libre_mo: memoire_libre() as f64 / 1048576.0, programmes }
}

/// Programmes de Windows à ne jamais fermer
const PROTEGES: &[&str] = &[
    "system", "registry", "memory compression", "secure system", "system idle process", "smss.exe", "csrss.exe", "wininit.exe", "winlogon.exe", "services.exe", "lsass.exe", "svchost.exe",
    "dwm.exe", "explorer.exe", "fontdrvhost.exe", "memcompression", "lsaiso.exe", "audiodg.exe", "msmpeng.exe", "fps-cagoule.exe",
    "msedgewebview2.exe", "searchhost.exe", "startmenuexperiencehost.exe", "shellexperiencehost.exe", "ctfmon.exe", "sihost.exe",
];

pub fn est_protege(nom: &str) -> bool {
    PROTEGES.iter().any(|p| p.eq_ignore_ascii_case(nom))
}

/// Ferme toutes les fenêtres d'un programme. Renvoie le nombre de processus fermés.
pub fn fermer_programme(nom: &str) -> Result<u32, String> {
    if est_protege(nom) {
        return Err(format!("{nom} fait partie de Windows : il ne faut pas le fermer"));
    }
    let moi = std::process::id();
    Ok(processus().iter().filter(|p| p.nom.eq_ignore_ascii_case(nom) && p.pid != moi).filter(|p| terminer(p.pid)).count() as u32)
}

/// Processeur : nom commercial et logiciel du fabricant installé (Ryzen Master).
#[derive(serde::Serialize)]
pub struct InfoProcesseur {
    pub nom: String,
    pub ryzen_master: Option<String>,
}

pub fn info_processeur() -> InfoProcesseur {
    let nom = winreg::RegKey::predef(winreg::enums::HKEY_LOCAL_MACHINE)
        .open_subkey(r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
        .and_then(|k| k.get_value::<String, _>("ProcessorNameString"))
        .map(|n| n.trim().to_string())
        .unwrap_or_default();
    let programmes = std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into());
    let ryzen_master = [r"AMD\RyzenMaster\bin\AMD Ryzen Master.exe", r"AMD\RyzenMaster\AMD Ryzen Master.exe"]
        .iter()
        .map(|c| std::path::Path::new(&programmes).join(c))
        .find(|p| p.is_file())
        .map(|p| p.to_string_lossy().to_string());
    InfoProcesseur { nom, ryzen_master }
}

#[derive(serde::Serialize, Clone, Copy)]
pub struct Alimentation {
    /// PC avec une batterie (portable)
    pub portable: bool,
    pub sur_batterie: bool,
    /// Économiseur de batterie de Windows activé
    pub economiseur: bool,
}

pub fn alimentation() -> Alimentation {
    use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut s: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
    if unsafe { GetSystemPowerStatus(&mut s) } == 0 {
        return Alimentation { portable: false, sur_batterie: false, economiseur: false };
    }
    // BatteryFlag 128 = pas de batterie, 255 = inconnu
    let portable = s.BatteryFlag != 128 && s.BatteryFlag != 255;
    Alimentation { portable, sur_batterie: portable && s.ACLineStatus == 0, economiseur: s.SystemStatusFlag == 1 }
}

/// Plantage du pilote graphique (événement 4101 « Display », ou erreur nvlddmkm / amdkmdag)
/// ou du jeu lui-même (« Application Error » 1000) depuis `secondes`. Lecture du journal Système,
/// seulement à la fin des parties jouées avec un overclocking.
pub fn plantage_depuis(secondes: u64, exe: &str) -> Option<&'static str> {
    let ms = secondes.saturating_mul(1000).max(1000);
    if evenement_present("System", &requete_pilote(ms)) {
        return Some("pilote");
    }
    plantage_du_jeu(ms / 1000, exe).map(|_| "jeu")
}

fn requete_pilote(ms: u64) -> String {
    format!("*[System[(Provider[@Name='Display'] or Provider[@Name='nvlddmkm'] or Provider[@Name='amdkmdag']) and TimeCreated[timediff(@SystemTime) <= {ms}]]]")
}

/// Poignée gardée sur le jeu pendant la partie, pour connaître son code de fin
pub struct Temoin(isize);

impl Temoin {
    pub fn ouvrir(pid: u32) -> Option<Self> {
        let h = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
        (!h.is_null()).then_some(Self(h as isize))
    }
    /// Code de fin, ou None tant que le jeu tourne
    pub fn code(&self) -> Option<u32> {
        let mut code = 0;
        let lu = unsafe { windows_sys::Win32::System::Threading::GetExitCodeProcess(self.0 as _, &mut code) } != 0;
        (lu && code != 259).then_some(code)
    }
}

impl Drop for Temoin {
    fn drop(&mut self) {
        unsafe { windows_sys::Win32::Foundation::CloseHandle(self.0 as _) };
    }
}

/// Codes de fin d'un programme qui a planté : Some(true) s'il était figé, Some(false) sinon, None si ce n'est pas un plantage
fn code_de_plantage(code: u32) -> Option<bool> {
    match code {
        // Accès interdit, page illisible, instruction ou division impossible, pile, tas, fermeture en urgence, point d'arrêt, exception C++, fichier manquant
        0xC000_0005 | 0xC000_0006 | 0xC000_001D | 0xC000_0094 | 0xC000_00FD | 0xC000_0374 | 0xC000_0409 | 0xC000_041D | 0x8000_0003 | 0xE06D_7363 | 0xC06D_007E => Some(false),
        // « Ne répond pas », fermé par Windows
        0xCFFF_FFFF => Some(true),
        _ => None,
    }
}

/// Plantage de la partie qui vient de finir. Windows ne le note dans son journal que quelques secondes après : si le code de
/// fin dit que le jeu a planté, on attend cette note. Sans elle (rapports d'erreurs coupés), le code suffit.
pub fn plantage_de_la_partie(secondes: u64, exe: &str, code: Option<u32>) -> Option<crate::config::Plantage> {
    let fige = code.and_then(code_de_plantage);
    let debut = std::time::Instant::now();
    loop {
        if let Some(p) = plantage_du_jeu(secondes + debut.elapsed().as_secs(), exe) {
            return Some(p);
        }
        let fige = fige?;
        if debut.elapsed().as_secs() >= 10 {
            return Some(crate::config::Plantage { fige, module: String::new() });
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
}

fn requete_plantages(ms: u64) -> String {
    format!("*[System[((Provider[@Name='Application Error'] and EventID=1000) or (Provider[@Name='Application Hang'] and EventID=1002)) and TimeCreated[timediff(@SystemTime) <= {ms}]]]")
}

/// Dernier plantage du jeu depuis `secondes` : a-t-il figé, et dans quel fichier s'est produite l'erreur
pub fn plantage_du_jeu(secondes: u64, exe: &str) -> Option<crate::config::Plantage> {
    let recents = evenements_xml("Application", &requete_plantages(secondes.saturating_mul(1000).max(1000)), 20);
    // Le nom est comparé ici : le journal distingue les majuscules, pas les jeux
    recents.iter().find(|xml| champ(xml, 0).is_some_and(|n| n.eq_ignore_ascii_case(exe))).map(|xml| lire_plantage(xml))
}

/// <Data Name='ModuleName'>nvwgf2umx.dll</Data>, ou <Data>nvwgf2umx.dll</Data> sur Windows 10 : les champs n'ont que leur ordre en commun
fn champ(xml: &str, rang: usize) -> Option<String> {
    let d = xml.split("<Data").filter(|d| d.starts_with([' ', '>'])).nth(rang)?;
    Some(d.split_once('>')?.1.split('<').next()?.trim().to_string())
}

fn lire_plantage(xml: &str) -> crate::config::Plantage {
    let fige = xml.contains("Application Hang");
    let module = champ(xml, 3);
    crate::config::Plantage { fige, module: module.filter(|_| !fige).unwrap_or_default() }
}

/// Texte complet des derniers événements qui répondent à la requête, le plus récent d'abord
pub(crate) fn evenements_xml(journal: &str, requete: &str, max: usize) -> Vec<String> {
    use windows_sys::Win32::System::EventLog::{EvtClose, EvtNext, EvtQuery, EvtQueryChannelPath, EvtQueryReverseDirection, EvtRender, EvtRenderEventXml};
    let j: Vec<u16> = journal.encode_utf16().chain([0]).collect();
    let r: Vec<u16> = requete.encode_utf16().chain([0]).collect();
    let mut textes = Vec::new();
    unsafe {
        let h = EvtQuery(0, j.as_ptr(), r.as_ptr(), EvtQueryChannelPath | EvtQueryReverseDirection);
        if h == 0 {
            return textes;
        }
        let (mut ev, mut n) = ([0isize; 1], 0u32);
        let mut place = vec![0u16; 32768];
        while textes.len() < max && EvtNext(h, 1, ev.as_mut_ptr(), 1000, 0, &mut n) != 0 && n > 0 {
            let (mut pris, mut champs) = (0u32, 0u32);
            if EvtRender(0, ev[0], EvtRenderEventXml, (place.len() * 2) as u32, place.as_mut_ptr().cast(), &mut pris, &mut champs) != 0 {
                textes.push(String::from_utf16_lossy(&place[..(pris as usize / 2).min(place.len())]).trim_end_matches('\0').to_string());
            }
            EvtClose(ev[0]);
        }
        EvtClose(h);
    }
    textes
}

fn evenement_present(journal: &str, requete: &str) -> bool {
    use windows_sys::Win32::System::EventLog::{EvtClose, EvtNext, EvtQuery, EvtQueryChannelPath, EvtQueryReverseDirection};
    let j: Vec<u16> = journal.encode_utf16().chain([0]).collect();
    let r: Vec<u16> = requete.encode_utf16().chain([0]).collect();
    unsafe {
        let h = EvtQuery(0, j.as_ptr(), r.as_ptr(), EvtQueryChannelPath | EvtQueryReverseDirection);
        if h == 0 {
            return false;
        }
        let mut ev = [0isize; 1];
        let mut n = 0u32;
        let trouve = EvtNext(h, 1, ev.as_mut_ptr(), 1000, 0, &mut n) != 0 && n > 0;
        if trouve {
            EvtClose(ev[0]);
        }
        EvtClose(h);
        trouve
    }
}

/// Pour les tests : les requêtes sont acceptées par Windows, et la lecture trouve bien des événements qui existent
#[cfg(test)]
pub fn plantage_depuis_test() -> bool {
    use windows_sys::Win32::System::EventLog::{EvtClose, EvtQuery, EvtQueryChannelPath};
    let valide = |journal: &str, requete: &str| {
        let j: Vec<u16> = journal.encode_utf16().chain([0]).collect();
        let r: Vec<u16> = requete.encode_utf16().chain([0]).collect();
        let h = unsafe { EvtQuery(0, j.as_ptr(), r.as_ptr(), EvtQueryChannelPath) };
        h != 0 && unsafe { EvtClose(h) } != 0
    };
    valide("System", &requete_pilote(3_600_000))
        && valide("Application", &requete_plantages(3_600_000))
        && evenement_present("System", "*[System[Provider[@Name='EventLog']]]")
}

#[cfg(test)]
mod tests_fond {
    use super::*;

    #[test]
    fn famille_sans_tourner_en_rond() {
        let p = |pid, parent| Processus { pid, parent, nom: String::new() };
        // L'app (10) a été lancée par 5, fermé depuis ; Windows a redonné le 5 à un de ses enfants
        let procs = [p(10, 5), p(5, 10), p(20, 10), p(30, 20), p(40, 1), p(0, 0), p(4, 0)];
        assert_eq!(famille(10, &procs), [10, 5, 20, 30]);
        assert_eq!(famille(0, &procs), [0, 4], "le processus 0 est son propre parent");
        assert_eq!(famille(99, &procs), [99]);
    }

    #[test]
    fn plantage_avec_ou_sans_noms_de_champs() {
        let l = |d: &str| lire_plantage(&format!("<Event><System><Provider Name='Application Error'/></System><EventData>{d}</EventData></Event>"));
        assert_eq!(l("<Data Name='AppName'>jeu.exe</Data><Data Name='AppVersion'>1</Data><Data Name='AppTimeStamp'>5f</Data><Data Name='ModuleName'>nvwgf2umx.dll</Data>").module, "nvwgf2umx.dll");
        assert_eq!(l("<Data>jeu.exe</Data><Data>1</Data><Data>5f</Data><Data>d3d11.dll</Data>").module, "d3d11.dll");
        let f = lire_plantage("<Provider Name='Application Hang'/><EventData><Data>jeu.exe</Data><Data>1</Data><Data>2</Data><Data>3</Data>");
        assert!(f.fige && f.module.is_empty());
    }

    /// Relancé par le test suivant pour planter vraiment
    #[test]
    fn plante_expres() {
        if std::env::var("FPS_CAGOULE_PLANTE").is_ok() {
            unsafe { std::ptr::write_volatile(std::hint::black_box(16usize) as *mut u32, 1) };
        }
    }

    #[test]
    fn vrai_plantage_retrouve() {
        let moi = std::env::current_exe().unwrap();
        let nom = moi.file_name().unwrap().to_string_lossy().to_uppercase();
        // CREATE_DEFAULT_ERROR_MODE : les outils de test coupent les rapports d'erreurs de leurs enfants, Steam non
        let fin = std::os::windows::process::CommandExt::creation_flags(&mut std::process::Command::new(&moi), 0x0400_0000).args(["--exact", "systeme::tests_fond::plante_expres"]).env("FPS_CAGOULE_PLANTE", "1").status().unwrap();
        let debut = Instant::now();
        let p = plantage_de_la_partie(30, &nom, fin.code().map(|c| c as u32));
        println!("plantage de {nom} : {p:?} en {:?}\n{:#?}", debut.elapsed(), evenements_xml("Application", &requete_plantages(60_000), 2));
        let p = p.expect("plantage vu");
        assert!(!p.fige && !p.module.is_empty(), "fichier en cause manquant");
    }

    #[test]
    fn temps_de_processeur_des_programmes() {
        let debut = Instant::now();
        let lus = processus().iter().filter(|p| p.pid > 4 && temps_cpu(p.pid).is_some()).count();
        println!("{lus} programmes lus en {:?} ; pilote graphique : {:?}", debut.elapsed(), pilote_graphique());
        assert!(lus > 10 && temps_cpu(std::process::id()).is_some());
    }

    #[test]
    fn version_du_pilote_nvidia() {
        assert_eq!(version_nvidia("32.0.15.9144"), "591.44");
        assert_eq!(version_nvidia("31.0.15.3623"), "536.23");
    }
}
