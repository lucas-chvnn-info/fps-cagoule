// Best of : chaque action est encodée à part, au même format, puis tout est mis bout à bout sans recoder.
// Module sans dépendance Windows : les arguments FFmpeg se vérifient aussi sous Linux.

#[derive(serde::Deserialize, Clone, Debug)]
pub struct Moment {
    pub chemin: String,
    pub debut: f64,
    pub fin: f64,
    /// Texte affiché au début de l'action (« 4K · Ash · Bank »)
    pub titre: String,
}

/// Texte sans les caractères qui ont un sens pour les filtres de FFmpeg
fn texte_sur(t: &str) -> String {
    let t: String = t.chars().map(|c| if c.is_alphanumeric() || " ·-+()!".contains(c) { c } else { ' ' }).collect();
    t.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(48).collect()
}

/// Chemin écrit dans un filtre : « C\:/Windows/Fonts/… »
fn chemin_filtre(c: &str) -> String {
    c.replace('\\', "/").replace(':', "\\:")
}

/// Image et son d'une action : 60 i/s, 1080p (ou 1080 × 1920 sur fond flou), fondus courts et titre.
/// Entrée 0 : le clip, déjà placé au début de l'action. Entrée 1 : un silence, pour les clips sans son.
pub fn filtre_moment(duree: f64, titre: &str, vertical: bool, son: bool, police: Option<&str>) -> String {
    let cadre = if vertical {
        // Fond flou calculé en petit (rapide), clip recadré au centre pour rester lisible sur un téléphone
        "[0:v:0]fps=60,split[f][c];[f]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=10:2,scale=1080:1920,eq=brightness=-0.12[fond];\
         [c]crop='min(iw,ih*1.25)':ih,scale=1080:-2[clip];[fond][clip]overlay=0:(H-h)/2"
    } else {
        "[0:v:0]fps=60,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2"
    };
    let titre = texte_sur(titre);
    let ecrit = match police.filter(|_| !titre.is_empty()) {
        Some(p) => {
            let (taille, y) = if vertical { (64, "h*0.2") } else { (52, "h*0.83") };
            // Apparaît et disparaît en douceur pendant les 2,2 premières secondes
            format!(
                ",drawtext=fontfile='{}':text='{titre}':fontsize={taille}:fontcolor=white:shadowcolor=black@0.7:shadowx=3:shadowy=3:x=(w-text_w)/2:y={y}:alpha='if(lt(t,0.3),t/0.3,if(lt(t,1.8),1,max(0,(2.2-t)/0.4)))':enable='lt(t,2.2)'",
                chemin_filtre(p)
            )
        }
        None => String::new(),
    };
    let sortie = (duree - 0.25).max(0.0);
    let source_son = if son { "[0:a:0]" } else { "[1:a:0]" };
    format!(
        "{cadre}{ecrit},setsar=1,format=yuv420p,fade=t=in:st=0:d=0.2,fade=t=out:st={sortie:.3}:d=0.25[v];\
         {source_son}aresample=48000:async=1,aformat=channel_layouts=stereo,apad,atrim=0:{duree:.3},afade=t=in:st=0:d=0.15,afade=t=out:st={sortie:.3}:d=0.25[a]"
    )
}

/// Arguments pour encoder une action. `video` : réglages de l'encodeur.
pub fn arguments_moment(m: &Moment, vertical: bool, son: bool, police: Option<&str>, video: &[&str], sortie: &str) -> Vec<String> {
    let duree = m.fin - m.debut;
    let mut a: Vec<String> = ["-hide_banner", "-loglevel", "error", "-y", "-nostats", "-progress", "pipe:1", "-ss"].map(String::from).to_vec();
    a.extend([format!("{:.3}", m.debut), "-t".into(), format!("{duree:.3}"), "-i".into(), m.chemin.clone()]);
    a.extend(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-filter_complex"].map(String::from));
    a.push(filtre_moment(duree, &m.titre, vertical, son, police));
    a.extend(["-map", "[v]", "-map", "[a]", "-t"].map(String::from));
    a.push(format!("{duree:.3}"));
    a.extend(video.iter().map(|v| v.to_string()));
    a.extend(["-g", "120", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-video_track_timescale", "60000", "-f", "mp4"].map(String::from));
    a.push(sortie.into());
    a
}

/// Liste lue par le « concat » de FFmpeg
pub fn liste_concat(fichiers: &[String]) -> String {
    fichiers.iter().map(|f| format!("file '{}'\n", f.replace('\\', "/").replace('\'', "'\\''"))).collect()
}

pub fn arguments_concat(liste: &str, sortie: &str) -> Vec<String> {
    ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", liste, "-map", "0", "-c", "copy", "-movflags", "+faststart", sortie].map(String::from).to_vec()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn textes_et_chemins_sans_danger() {
        assert_eq!(texte_sur("4K · Ash's : 100% \\ [Bank], Nøkk"), "4K · Ash s 100 Bank Nøkk");
        assert_eq!(chemin_filtre(r"C:\Windows\Fonts\segoeuib.ttf"), "C\\:/Windows/Fonts/segoeuib.ttf");
        assert_eq!(liste_concat(&[r"C:\l'app\0.mp4".into()]), "file 'C:/l'\\''app/0.mp4'\n");
    }

    #[test]
    fn filtre_selon_le_format() {
        let f = filtre_moment(6.0, "ACE", false, true, None);
        assert!(f.contains("1920:1080") && f.contains("[0:a:0]") && !f.contains("drawtext") && f.contains("st=5.750"));
        let v = filtre_moment(6.0, "ACE", true, false, Some("C:\\a.ttf"));
        assert!(v.contains("1080:1920") && v.contains("[1:a:0]") && v.contains("fontfile='C\\:/a.ttf':text='ACE'"));
    }
}
