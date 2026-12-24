// PowerShell, utilisé seulement pour les tâches ponctuelles (analyse, point de restauration, démarrage auto).
// Le script passe en -EncodedCommand : aucun souci de guillemets ni d'accents.

use crate::systeme::CREATE_NO_WINDOW;
use std::os::windows::process::CommandExt;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const PRELUDE: &str = r#"
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
function Lire($chemin, $nom) {
  try { (Get-ItemProperty -LiteralPath $chemin -Name $nom -ErrorAction Stop).$nom } catch { $null }
}
"#;

pub fn base64(octets: &[u8]) -> String {
    const T: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::with_capacity(octets.len().div_ceil(3) * 4);
    for bloc in octets.chunks(3) {
        let n = (bloc[0] as u32) << 16 | (*bloc.get(1).unwrap_or(&0) as u32) << 8 | *bloc.get(2).unwrap_or(&0) as u32;
        for i in 0..4 {
            if i <= bloc.len() {
                s.push(T[(n >> (18 - 6 * i) & 63) as usize] as char);
            } else {
                s.push('=');
            }
        }
    }
    s
}

pub fn executer(script: &str) -> Result<String, String> {
    let complet = format!("{PRELUDE}{script}");
    let utf16: Vec<u8> = complet.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let sortie = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", &base64(&utf16)])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("PowerShell introuvable : {e}"))?;
    if sortie.status.success() {
        Ok(String::from_utf8_lossy(&sortie.stdout).trim_start_matches('\u{feff}').trim().to_string())
    } else {
        let err = String::from_utf8_lossy(&sortie.stderr);
        Err(message_erreur(&err))
    }
}

/* ---------- Lectures rapides : des PowerShell déjà ouverts ---------- */

/// Lancer PowerShell et charger ses modules prend plus de temps que la lecture elle-même. Tant que la fenêtre de l'app sert,
/// quelques-uns restent ouverts ; ils s'éteignent après 45 s sans travail, et avec la fenêtre.
const RESERVE: usize = 3;
const REPOS: Duration = Duration::from_secs(45);

/// Une ligne = un script (base64 UTF-8). Réponse : « + » et le texte, ou « - » et l'erreur, en base64 aussi.
/// L'entrée se ferme (app quittée, même brutalement) : la boucle s'arrête d'elle-même.
const BOUCLE: &str = r#"
$ProgressPreference = 'SilentlyContinue'
$utf8 = [Text.Encoding]::UTF8
while ($null -ne ($ligne = [Console]::In.ReadLine())) {
  try {
    $r = & ([scriptblock]::Create($utf8.GetString([Convert]::FromBase64String($ligne)))) 2>$null
    $reponse = '+' + [Convert]::ToBase64String($utf8.GetBytes((@($r | ForEach-Object { [string]$_ }) -join "`n")))
  } catch { $reponse = '-' + [Convert]::ToBase64String($utf8.GetBytes([string]$_.Exception.Message)) }
  [Console]::Out.WriteLine($reponse); [Console]::Out.Flush()
}
"#;

struct Ouvert {
    enfant: Child,
    entree: ChildStdin,
    sortie: BufReader<ChildStdout>,
    libre_depuis: Instant,
}

impl Ouvert {
    fn lancer() -> Option<Self> {
        let utf16: Vec<u8> = BOUCLE.encode_utf16().flat_map(u16::to_le_bytes).collect();
        let mut enfant = Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", &base64(&utf16)])
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .ok()?;
        let (entree, sortie) = (enfant.stdin.take()?, BufReader::new(enfant.stdout.take()?));
        Some(Self { enfant, entree, sortie, libre_depuis: Instant::now() })
    }

    /// None : ce PowerShell ne répond plus
    fn demander(&mut self, script: &str) -> Option<Result<String, String>> {
        writeln!(self.entree, "{}", base64(format!("{PRELUDE}{script}").as_bytes())).ok()?;
        self.entree.flush().ok()?;
        let mut ligne = String::new();
        self.sortie.read_line(&mut ligne).ok()?;
        let ligne = ligne.trim();
        let texte = String::from_utf8(debase64(ligne.get(1..)?)?).ok()?.trim().to_string();
        match ligne.as_bytes()[0] {
            b'+' => Some(Ok(texte)),
            b'-' => Some(Err(texte)),
            _ => None,
        }
    }
}

impl Drop for Ouvert {
    fn drop(&mut self) {
        let _ = self.enfant.kill();
        let _ = self.enfant.wait();
    }
}

static OUVERTS: Mutex<Vec<Ouvert>> = Mutex::new(Vec::new());

fn debase64(s: &str) -> Option<Vec<u8>> {
    let valeur = |c: u8| match c {
        b'A'..=b'Z' => Some(c - b'A'),
        b'a'..=b'z' => Some(c - b'a' + 26),
        b'0'..=b'9' => Some(c - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    };
    let mut o = Vec::with_capacity(s.len() / 4 * 3);
    let (mut n, mut bits) = (0u32, 0);
    for c in s.trim_end_matches('=').bytes() {
        n = n << 6 | u32::from(valeur(c)?);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            o.push((n >> bits) as u8);
            n &= (1 << bits) - 1;
        }
    }
    Some(o)
}

/// Pour les lectures seulement : même résultat qu'`executer`, sans relancer PowerShell à chaque fois.
pub fn lire(script: &str) -> Result<String, String> {
    let libre = OUVERTS.lock().unwrap().pop();
    let Some(mut o) = libre.or_else(Ouvert::lancer) else { return executer(script) };
    let Some(reponse) = o.demander(script) else { return executer(script) };
    o.libre_depuis = Instant::now();
    let mut l = OUVERTS.lock().unwrap();
    if l.len() < RESERVE {
        l.push(o);
        drop(l);
        surveiller();
    }
    reponse
}

pub fn lire_json(script: &str) -> Result<serde_json::Value, String> {
    serde_json::from_str(&lire(script)?).map_err(|e| format!("Réponse PowerShell illisible : {e}"))
}

/// Un seul fil, seulement tant qu'il reste des PowerShell ouverts
fn surveiller() {
    static EN_ROUTE: AtomicBool = AtomicBool::new(false);
    if EN_ROUTE.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(|| loop {
        std::thread::sleep(Duration::from_secs(5));
        let mut l = OUVERTS.lock().unwrap();
        let (vieux, frais): (Vec<_>, Vec<_>) = l.drain(..).partition(|o| o.libre_depuis.elapsed() > REPOS);
        *l = frais;
        let fini = l.is_empty();
        if fini {
            EN_ROUTE.store(false, Ordering::SeqCst);
        }
        drop(l);
        drop(vieux);
        if fini {
            return;
        }
    });
}

/// Une fenêtre se ferme : plus besoin d'eux. Appelé sur le fil des fenêtres : attendre ici la fin d'un PowerShell figerait toute l'app.
pub fn refroidir() {
    std::thread::spawn(|| {
        let l = std::mem::take(&mut *OUVERTS.lock().unwrap());
        drop(l);
    });
}

/// Comme `executer`, avec un secret (mot de passe, jeton) passé par l'entrée standard : il n'apparaît pas dans la
/// ligne de commande du processus, lisible par les autres programmes. Le script le lit avec `[Console]::In.ReadToEnd()`.
pub fn executer_avec_secret(script: &str, secret: &str) -> Result<String, String> {
    let complet = format!("{PRELUDE}$secret = [Console]::In.ReadToEnd()\n{script}");
    let utf16: Vec<u8> = complet.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let mut enfant = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", &base64(&utf16)])
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("PowerShell introuvable : {e}"))?;
    if let Some(mut entree) = enfant.stdin.take() {
        let _ = entree.write_all(secret.as_bytes());
    }
    let sortie = enfant.wait_with_output().map_err(|e| e.to_string())?;
    if sortie.status.success() {
        Ok(String::from_utf8_lossy(&sortie.stdout).trim_start_matches('\u{feff}').trim().to_string())
    } else {
        Err(message_erreur(&String::from_utf8_lossy(&sortie.stderr)))
    }
}

/// Première vraie ligne d'erreur. PowerShell écrit parfois ses erreurs en CLIXML (« #< CLIXML ») :
/// on en extrait le texte des balises <S S="Error">.
fn message_erreur(err: &str) -> String {
    if err.trim_start().starts_with("#< CLIXML") {
        let texte: String = err
            .split("<S S=\"Error\">")
            .skip(1)
            .filter_map(|m| m.split("</S>").next())
            .collect::<Vec<_>>()
            .join("")
            .replace("_x000D__x000A_", "\n")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&amp;", "&")
            .replace("&apos;", "'")
            .replace("&quot;", "\"");
        if let Some(l) = texte.lines().map(str::trim).find(|l| !l.is_empty()) {
            return l.to_string();
        }
    }
    err.lines().map(str::trim).find(|l| !l.is_empty() && !l.starts_with("#< CLIXML")).unwrap_or("Erreur PowerShell").to_string()
}

pub fn json(script: &str) -> Result<serde_json::Value, String> {
    serde_json::from_str(&executer(script)?).map_err(|e| format!("Réponse PowerShell illisible : {e}"))
}

/// Chaîne PowerShell entre apostrophes.
pub fn chaine(texte: &str) -> String {
    format!("'{}'", texte.replace('\'', "''"))
}

#[cfg(test)]
mod tests {
    #[test]
    fn erreurs_clixml() {
        let e = "#< CLIXML\r\n<Objs Version=\"1.1.0.1\"><Obj S=\"progress\" RefId=\"0\"></Obj><S S=\"Error\">Fichier FFmpeg corrompu_x000D__x000A_</S><S S=\"Error\">Au caractère Ligne:3_x000D__x000A_</S></Objs>";
        assert_eq!(super::message_erreur(e), "Fichier FFmpeg corrompu");
        assert_eq!(super::message_erreur("\r\nAccès refusé\r\n"), "Accès refusé");
    }

    /// Vrai Windows : mêmes réponses qu'un PowerShell neuf, accents et erreurs compris, et rien qui traîne d'un script à l'autre
    #[test]
    fn lectures_rapides_comme_les_autres() {
        for s in ["'é à ü €'", "ConvertTo-Json -Compress -InputObject @(1, 'deux')", "Lire 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion' 'CurrentBuild'", "'a'; 'b'"] {
            assert_eq!(super::lire(s).unwrap().replace('\r', ""), super::executer(s).unwrap().replace('\r', ""), "{s}");
        }
        assert!(super::lire("throw 'raté é'").unwrap_err().contains("raté é"));
        assert!(super::lire("Get-Item 'C:\\rien-du-tout'").is_err());
        super::lire("$reste = 5; $ErrorActionPreference = 'SilentlyContinue'; 1").unwrap();
        assert_eq!(super::lire("[string]($null -eq $reste) + $ErrorActionPreference").unwrap(), "TrueStop");
        let d = std::time::Instant::now();
        for _ in 0..5 {
            super::lire("1").unwrap();
        }
        let chaud = d.elapsed().as_millis() / 5;
        let d = std::time::Instant::now();
        super::executer("1").unwrap();
        println!("LECTURE PowerShell chaud : {chaud} ms, neuf : {} ms", d.elapsed().as_millis());
        super::refroidir();
        assert!(super::lire("'encore'").unwrap() == "encore");
    }

    #[test]
    fn retour_de_base64() {
        for t in ["", "a", "ab", "abc", "é€ 🎮 fin"] {
            assert_eq!(super::debase64(&super::base64(t.as_bytes())).unwrap(), t.as_bytes());
        }
        assert!(super::debase64("a*b").is_none());
    }

    #[test]
    fn base64_standard() {
        assert_eq!(super::base64(b""), "");
        assert_eq!(super::base64(b"f"), "Zg==");
        assert_eq!(super::base64(b"fo"), "Zm8=");
        assert_eq!(super::base64(b"foo"), "Zm9v");
        assert_eq!(super::base64(b"foobar"), "Zm9vYmFy");
    }
}
