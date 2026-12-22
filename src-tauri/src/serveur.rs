// Sauvegarde des réglages sur le serveur FPS Cagoule. L'interface chiffre avant d'envoyer : le serveur ne lit rien.

use serde_json::Value;

/// Requête GET au serveur (pas de secret : rien ne passe par l'entrée standard)
pub fn lire(base: &str, chemin: &str) -> Result<Value, String> {
    let url = format!("{}{chemin}", base.trim_end_matches('/'));
    if !url.starts_with("https://") {
        return Err("Adresse du serveur invalide.".into());
    }
    // Texte JSON brut (Invoke-WebRequest) : Invoke-RestMethod | ConvertTo-Json emballe les listes de Windows
    // PowerShell 5.1 dans {"value": […], "Count": n}
    let script = format!(
        r#"[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
try {{
  (Invoke-WebRequest -UseBasicParsing -TimeoutSec 180 -Uri {} -Headers @{{ 'X-FPS-Cagoule' = '1' }}).Content
}} catch {{
  $code = 0; try {{ $code = [int]$_.Exception.Response.StatusCode }} catch {{}}
  @{{ erreur_serveur = $code }} | ConvertTo-Json -Compress
}}"#,
        crate::ps::chaine(&url)
    );
    lire_reponse(&crate::ps::executer(&script)?)
}

/// Envoie `corps` (texte) au serveur FPS Cagoule en PUT ; le corps passe par l'entrée standard de PowerShell
pub fn envoyer(base: &str, chemin: &str, corps: &str) -> Result<Value, String> {
    let url = format!("{}{chemin}", base.trim_end_matches('/'));
    if !url.starts_with("https://") {
        return Err("Adresse du serveur invalide.".into());
    }
    let script = format!(
        r#"[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
try {{
  (Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Method Put -Uri {} -ContentType 'text/plain' -Body $secret -Headers @{{ 'X-FPS-Cagoule' = '1' }}).Content
}} catch {{
  $code = 0; try {{ $code = [int]$_.Exception.Response.StatusCode }} catch {{}}
  @{{ erreur_serveur = $code }} | ConvertTo-Json -Compress
}}"#,
        crate::ps::chaine(&url)
    );
    lire_reponse(&crate::ps::executer_avec_secret(&script, corps)?)
}

fn lire_reponse(texte: &str) -> Result<Value, String> {
    let v: Value = serde_json::from_str(if texte.is_empty() { "null" } else { texte }).map_err(|_| "Réponse du serveur illisible".to_string())?;
    match v.get("erreur_serveur").and_then(Value::as_i64) {
        Some(429) => Err("Serveur : trop de demandes, réessaie dans une minute.".into()),
        Some(0) => Err("Serveur injoignable.".into()),
        Some(c) => Err(format!("Serveur : erreur {c}.")),
        None => Ok(v),
    }
}
