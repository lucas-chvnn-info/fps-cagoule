// Boutique Steam : recherche d'un jeu, puis sa config demandée, son prix et son image. Seul le texte cherché part chez Steam.

use serde_json::Value;

const DEBUT: &str = r#"[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
function Image($u) { try { if ($u -like 'https://*.steamstatic.com/*') { 'data:image/jpeg;base64,' + [Convert]::ToBase64String((Invoke-WebRequest -UseBasicParsing -TimeoutSec 6 $u).Content) } } catch { } }
"#;

/// Six jeux au plus : [{ id, nom, image }]
pub fn chercher(texte: &str) -> Result<Value, String> {
    let texte: String = texte.trim().chars().take(60).collect();
    if texte.is_empty() {
        return Ok(Value::Array(vec![]));
    }
    let script = format!(
        r#"{DEBUT}try {{
  $r = Invoke-RestMethod -UseBasicParsing -TimeoutSec 10 ('https://store.steampowered.com/api/storesearch/?l=english&cc=CH&term=' + [uri]::EscapeDataString({}))
}} catch {{ throw 'Steam ne répond pas. Vérifie ta connexion.' }}
$l = @($r.items | Where-Object {{ $_.type -eq 'app' }} | Select-Object -First 6 | ForEach-Object {{ [pscustomobject]@{{ id = [int]$_.id; nom = [string]$_.name; image = (Image $_.tiny_image) }} }})
ConvertTo-Json -Compress -Depth 3 -InputObject $l"#,
        crate::ps::chaine(&texte)
    );
    crate::ps::json(&script)
}

/// { nom, type, min, rec, prix, remise, gratuit, bientot, date, image }
pub fn jeu(id: u32) -> Result<Value, String> {
    let script = format!(
        r#"{DEBUT}try {{
  $r = Invoke-RestMethod -UseBasicParsing -TimeoutSec 10 'https://store.steampowered.com/api/appdetails?appids={id}&l=english&cc=CH'
}} catch {{ throw 'Steam ne répond pas. Vérifie ta connexion.' }}
$d = $r.'{id}'.data
if (-not $d) {{ throw 'Steam ne donne pas la fiche de ce jeu.' }}
[pscustomobject]@{{
  nom = [string]$d.name; type = [string]$d.type; min = [string]$d.pc_requirements.minimum; rec = [string]$d.pc_requirements.recommended
  prix = [string]$d.price_overview.final_formatted; remise = [int]$d.price_overview.discount_percent; gratuit = [bool]$d.is_free
  bientot = [bool]$d.release_date.coming_soon; date = [string]$d.release_date.date; image = (Image $d.header_image)
}} | ConvertTo-Json -Compress"#
    );
    crate::ps::json(&script)
}
