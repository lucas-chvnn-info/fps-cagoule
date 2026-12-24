// Chargement direct (BypassIO) : le chemin court que DirectStorage prend pour charger les jeux depuis un SSD NVMe.
// Un antivirus ou un programme de sauvegarde peut le couper. Simple question à Windows : rien n'est changé.

use serde::Serialize;

#[derive(Serialize)]
pub struct AccesDirect {
    pub lettre: String,
    pub ok: bool,
    /// Pilote qui le bloque et sa raison, donnés par Windows
    pub pilote: String,
    pub raison: String,
}

/// Texte de `n` caractères dans un tableau UTF-16 fixe, sans jamais lire plus loin
fn texte(t: &[u16], n: u16) -> String {
    let t = &t[..(n as usize).min(t.len())];
    String::from_utf16_lossy(&t[..t.iter().position(|c| *c == 0).unwrap_or(t.len())]).trim().to_string()
}

/// None : Windows 10, ou système de fichiers qui ne connaît pas la question
#[cfg(windows)]
pub fn lire(lettre: &str) -> Option<AccesDirect> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::Storage::FileSystem::{CreateFileW, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_NO_BUFFERING, FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING};
    use windows_sys::Win32::System::Ioctl::{FSCTL_MANAGE_BYPASS_IO, FS_BPIO_INPUT, FS_BPIO_OP_QUERY, FS_BPIO_OUTPUT};
    use windows_sys::Win32::System::IO::DeviceIoControl;
    let nom: Vec<u16> = format!("{lettre}\\").encode_utf16().chain([0]).collect();
    let (question, mut reponse, mut ecrits) = (FS_BPIO_INPUT { Operation: FS_BPIO_OP_QUERY, InFlags: 0, Reserved1: 0, Reserved2: 0 }, FS_BPIO_OUTPUT::default(), 0u32);
    let ok = unsafe {
        let h = CreateFileW(nom.as_ptr(), 0, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, std::ptr::null(), OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_NO_BUFFERING, std::ptr::null_mut());
        if h == INVALID_HANDLE_VALUE {
            return None;
        }
        let ok = DeviceIoControl(h, FSCTL_MANAGE_BYPASS_IO, &question as *const _ as _, std::mem::size_of_val(&question) as u32, &mut reponse as *mut _ as _, std::mem::size_of_val(&reponse) as u32, &mut ecrits, std::ptr::null_mut());
        CloseHandle(h);
        ok != 0
    };
    // Réponse trop courte pour contenir l'état : question inconnue de ce Windows
    if !ok || (ecrits as usize) < std::mem::offset_of!(FS_BPIO_OUTPUT, Anonymous) + 4 {
        return None;
    }
    let r = unsafe { reponse.Anonymous.Query };
    Some(AccesDirect { lettre: lettre.into(), ok: r.OpStatus == 0, pilote: texte(&r.FailingDriverName, r.FailingDriverNameLen), raison: texte(&r.FailureReason, r.FailureReasonLen) })
}

#[cfg(test)]
mod tests {
    #[test]
    fn texte_borne() {
        let mut t = [0u16; 8];
        for (i, c) in "ab.sys".encode_utf16().enumerate() {
            t[i] = c;
        }
        assert_eq!(super::texte(&t, 6), "ab.sys");
        assert_eq!(super::texte(&t, 60000), "ab.sys");
        assert_eq!(super::texte(&t, 0), "");
    }

    #[cfg(windows)]
    #[test]
    fn vrai_disque() {
        match super::lire("C:") {
            Some(a) => {
                println!("LECTURE accès direct C: : {} « {} » « {} »", a.ok, a.pilote, a.raison);
                // « ntfs » dit non quand le dossier est mal ouvert : ce serait notre faute, pas celle du disque
                assert!(!a.pilote.starts_with("ntfs"), "{}", a.raison);
                assert!(a.ok || !a.pilote.is_empty() || !a.raison.is_empty());
            }
            None => println!("LECTURE accès direct C: : question inconnue"),
        }
        assert!(super::lire("Q:").is_none());
    }
}
