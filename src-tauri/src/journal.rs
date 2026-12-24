// Lecture directe des journaux de Windows (wevtapi), sans PowerShell.

#[derive(Debug, Clone, PartialEq)]
pub struct Entree {
    /// Horodatage Unix (secondes)
    pub date: u64,
    /// Nom (vide sur les anciens événements) et valeur, dans l'ordre du journal
    pub champs: Vec<(String, String)>,
}

impl Entree {
    pub fn rang(&self, i: usize) -> &str {
        self.champs.get(i).map_or("", |c| c.1.as_str())
    }
    pub fn nomme(&self, nom: &str) -> &str {
        self.champs.iter().find(|c| c.0 == nom).map_or("", |c| c.1.as_str())
    }
}

/// Les derniers événements d'une source, le plus récent d'abord ; vide si le journal est absent ou fermé
pub fn lire(journal: &str, source: Option<&str>, ids: &[u32], jours: Option<u64>, max: usize) -> Vec<Entree> {
    crate::systeme::evenements_xml(journal, &requete(source, ids, jours), max).iter().filter_map(|x| decoder(x)).collect()
}

fn requete(source: Option<&str>, ids: &[u32], jours: Option<u64>) -> String {
    let mut l = vec![];
    if let Some(s) = source {
        l.push(format!("Provider[@Name='{s}']"));
    }
    l.push(format!("({})", ids.iter().map(|i| format!("EventID={i}")).collect::<Vec<_>>().join(" or ")));
    if let Some(j) = jours {
        l.push(format!("TimeCreated[timediff(@SystemTime) <= {}]", j * 86_400_000));
    }
    format!("*[System[{}]]", l.join(" and "))
}

fn decoder(xml: &str) -> Option<Entree> {
    let date = secondes(attribut(xml.split_once("<TimeCreated")?.1, "SystemTime")?)?;
    let mut champs = vec![];
    // « <Data> » ou « <Data Name='…'> », jamais « <DataX »
    for d in xml.split("<Data").skip(1).filter(|d| d.starts_with([' ', '>', '/'])) {
        let Some((tete, suite)) = d.split_once('>') else { continue };
        let valeur = if tete.ends_with('/') { "" } else { suite.split('<').next().unwrap_or("") };
        champs.push((attribut(tete, "Name").unwrap_or("").to_string(), clair(valeur)));
    }
    Some(Entree { date, champs })
}

/// Valeur d'un attribut, entre apostrophes ou guillemets
fn attribut<'a>(texte: &'a str, nom: &str) -> Option<&'a str> {
    let suite = texte.split_once(&format!("{nom}="))?.1;
    let borne = suite.chars().next().filter(|c| matches!(c, '\'' | '"'))?;
    suite[1..].split(borne).next()
}

fn clair(v: &str) -> String {
    if !v.contains('&') {
        return v.to_string();
    }
    v.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")
}

/// « 2026-12-24T01:25:07.1234567Z » en secondes depuis 1970
fn secondes(d: &str) -> Option<u64> {
    let n = |a: usize, b: usize| d.get(a..b)?.parse::<i64>().ok();
    let (a, m, j) = (n(0, 4)?, n(5, 7)?, n(8, 10)?);
    // Année qui commence en mars : le 29 février tombe à la fin
    let (a, m) = if m <= 2 { (a - 1, m + 9) } else { (a, m - 3) };
    let jours = a * 365 + a / 4 - a / 100 + a / 400 + (m * 153 + 2) / 5 + j - 1 - 719_468;
    u64::try_from(jours * 86_400 + n(11, 13)? * 3600 + n(14, 16)? * 60 + n(17, 19)?).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        assert_eq!(secondes("1970-01-01T00:00:00.0Z"), Some(0));
        assert_eq!(secondes("2024-02-29T12:00:00.000Z"), Some(1_709_208_000));
        assert_eq!(secondes("2026-12-24T01:25:07.1234567Z"), Some(1_798_075_507));
        assert_eq!(secondes("n'importe quoi"), None);
    }

    #[test]
    fn champs_dans_l_ordre() {
        let e = decoder("<Event><System><Provider Name='Display'/><TimeCreated SystemTime='1970-01-02T00:00:00Z'/></System><EventData><Data Name='A'>x &amp; y</Data><Data Name=\"B\"/><Data>3</Data></EventData></Event>").unwrap();
        assert_eq!(e.date, 86_400);
        assert_eq!((e.rang(0), e.rang(1), e.rang(2), e.rang(9)), ("x & y", "", "3", ""));
        assert_eq!((e.nomme("A"), e.nomme("Z")), ("x & y", ""));
    }

    #[test]
    fn requetes() {
        assert_eq!(requete(Some("disk"), &[7], Some(1)), "*[System[Provider[@Name='disk'] and (EventID=7) and TimeCreated[timediff(@SystemTime) <= 86400000]]]");
        assert_eq!(requete(None, &[18, 19], None), "*[System[(EventID=18 or EventID=19)]]");
    }
}
