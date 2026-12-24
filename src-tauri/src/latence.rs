// Latence d'affichage d'un jeu : résumé d'un court relevé de PresentMon (une ligne par image).

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// En dessous, le relevé ne veut rien dire (menu, chargement, jeu en arrière-plan)
const MIN_IMAGES: usize = 300;
const MIN_CLICS: usize = 8;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Chemin {
    /// Le jeu affiche ses images lui-même : le plus court
    Direct,
    /// Les images passent par le bureau de Windows, qui les affiche plus tard
    Bureau,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Latence {
    /// Du début du calcul de l'image à l'écran, en ms (médiane)
    pub image: f64,
    /// Du clic à l'écran, en ms (médiane des clics du relevé), sans le retard propre à la souris et à l'écran
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub clic: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chemin: Option<Chemin>,
    /// Travail du processeur puis de la carte graphique pour une image, en ms (médianes)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cpu: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gpu: Option<f64>,
}

struct Colonnes {
    swap: Option<usize>,
    mode: Option<usize>,
    image: usize,
    clic: Option<usize>,
    cpu: Option<usize>,
    gpu: Option<usize>,
}

#[derive(Default)]
struct Images {
    image: Vec<f64>,
    clic: Vec<f64>,
    cpu: Vec<f64>,
    gpu: Vec<f64>,
    bureau: usize,
    direct: usize,
}

/// Lit le relevé ligne par ligne, l'en-tête d'abord
#[derive(Default)]
pub struct Lecteur {
    colonnes: Option<Colonnes>,
    par_swap: HashMap<String, Images>,
}

impl Lecteur {
    pub fn ligne(&mut self, ligne: &str) {
        let c: Vec<&str> = ligne.trim().split(',').map(str::trim).collect();
        let Some(k) = &self.colonnes else {
            // Le préfixe « Ms » dépend de la version de PresentMon
            let pos = |nom: &str| c.iter().position(|x| x.trim_start_matches("Ms").eq_ignore_ascii_case(nom));
            if let Some(image) = pos("DisplayLatency") {
                self.colonnes = Some(Colonnes { swap: pos("SwapChainAddress"), mode: pos("PresentMode"), image, clic: pos("ClickToPhotonLatency"), cpu: pos("CPUBusy"), gpu: pos("GPUTime").or_else(|| pos("GPUBusy")) });
            }
            return;
        };
        let nombre = |i: usize| c.get(i).and_then(|v| v.parse::<f64>().ok()).filter(|v| *v > 0.0 && *v < 1000.0);
        let i = self.par_swap.entry(k.swap.and_then(|i| c.get(i)).unwrap_or(&"").to_string()).or_default();
        // « NA » : image jamais affichée
        let Some(ms) = nombre(k.image) else { return };
        i.image.push(ms);
        i.clic.extend(k.clic.and_then(nombre));
        i.cpu.extend(k.cpu.and_then(nombre));
        i.gpu.extend(k.gpu.and_then(nombre));
        match k.mode.and_then(|m| c.get(m)) {
            // « Hardware Composed » : affichée par la carte graphique, sans attendre le bureau
            Some(m) if m.starts_with("Hardware") => i.direct += 1,
            Some(m) if m.starts_with("Composed") => i.bureau += 1,
            _ => {}
        }
    }

    #[cfg(test)]
    pub fn entete_lu(&self) -> bool {
        self.colonnes.is_some()
    }

    /// Le travail du processeur et de la carte est dans l'en-tête
    #[cfg(test)]
    pub fn travail_lu(&self) -> bool {
        self.colonnes.as_ref().is_some_and(|c| c.cpu.is_some() && c.gpu.is_some())
    }

    #[cfg(test)]
    pub fn images(&self) -> usize {
        self.par_swap.values().map(|i| i.image.len()).sum()
    }

    /// Résumé de la fenêtre qui affiche le plus d'images ; None si le relevé est trop court
    pub fn bilan(self) -> Option<Latence> {
        let mut i = self.par_swap.into_values().max_by_key(|i| i.image.len()).filter(|i| i.image.len() >= MIN_IMAGES)?;
        let clic = (i.clic.len() >= MIN_CLICS).then(|| mediane(&mut i.clic));
        let chemin = match (i.direct, i.bureau) {
            (0, 0) => None,
            (d, b) => Some(if b > d { Chemin::Bureau } else { Chemin::Direct }),
        };
        let travail = |l: &mut Vec<f64>| (l.len() >= MIN_IMAGES / 2).then(|| mediane(l));
        Some(Latence { cpu: travail(&mut i.cpu), gpu: travail(&mut i.gpu), image: mediane(&mut i.image), clic, chemin })
    }
}

fn mediane(l: &mut [f64]) -> f64 {
    l.sort_by(f64::total_cmp);
    (l[l.len() / 2] * 10.0).round() / 10.0
}

#[cfg(test)]
mod tests {
    use super::*;

    const ENTETE: &str = "Application,ProcessID,SwapChainAddress,PresentRuntime,SyncInterval,PresentFlags,AllowsTearing,PresentMode,CPUStartTime,FrameTime,DisplayLatency,DisplayedTime,ClickToPhotonLatency";

    fn lire(entete: &str, lignes: impl Iterator<Item = String>) -> Option<Latence> {
        let mut l = Lecteur::default();
        l.ligne(entete);
        lignes.for_each(|x| l.ligne(&x));
        l.bilan()
    }

    /// L'en-tête exact de PresentMon 2.6 avec « --v2_metrics » ; sans l'option, le délai jusqu'à l'écran n'y est pas
    #[test]
    fn entetes_de_presentmon() {
        const V2: &str = "Application,ProcessID,SwapChainAddress,PresentRuntime,SyncInterval,PresentFlags,AllowsTearing,PresentMode,CPUStartTime,FrameTime,CPUBusy,CPUWait,GPULatency,GPUTime,GPUBusy,GPUWait,DisplayLatency,DisplayedTime,AnimationError,AnimationTime,MsFlipDelay,AllInputToPhotonLatency,ClickToPhotonLatency";
        let l = lire(V2, (0..400).map(|i| format!("jeu.exe,1,0xA,DXGI,0,512,1,Hardware: Independent Flip,1.0,4.0,2.5,1.5,1.0,3.5,3.4,0.5,{},4.0,NA,NA,NA,NA,{}", 11.0, if i % 20 == 0 { "17.0" } else { "NA" }))).unwrap();
        assert_eq!(l, Latence { image: 11.0, clic: Some(17.0), chemin: Some(Chemin::Direct), cpu: Some(2.5), gpu: Some(3.5) });
        let mut sans = Lecteur::default();
        sans.ligne("Application,ProcessID,SwapChainAddress,PresentRuntime,SyncInterval,PresentFlags,AllowsTearing,PresentMode,TimeInMs,MsBetweenSimulationStart,MsBetweenPresents,MsBetweenDisplayChange,MsInPresentAPI,MsRenderPresentLatency,MsUntilDisplayed");
        assert!(!sans.entete_lu());
    }

    #[test]
    fn travail_du_processeur_et_de_la_carte() {
        let l = lire("Application,SwapChainAddress,PresentMode,MsCPUBusy,MsCPUWait,MsGPULatency,MsGPUTime,MsGPUBusy,DisplayLatency", (0..400).map(|_| "jeu.exe,0xA,Hardware: Independent Flip,2.50,1.0,1.0,5.25,5.0,14.0".into())).unwrap();
        assert_eq!((l.image, l.cpu, l.gpu), (14.0, Some(2.5), Some(5.3)));
    }

    #[test]
    fn resume_du_releve() {
        let jeu = |mode: &'static str| {
            (0..400).map(move |i| {
                let clic = if i % 40 == 0 { (20 + i / 40).to_string() } else { "NA".into() };
                format!("jeu.exe,1,0xA,DXGI,0,0,1,{mode},1.0,4.0,{},4.0,{clic}", if i % 10 == 0 { "NA".into() } else { "12.34".to_string() })
            })
        };
        assert_eq!(lire(ENTETE, jeu("Hardware: Independent Flip")), Some(Latence { image: 12.3, clic: None, chemin: Some(Chemin::Direct), cpu: None, gpu: None }));
        // Les clics tombent ici sur des images affichées
        let clics = (0..400).map(|i| format!("jeu.exe,1,0xA,DXGI,0,0,1,Composed: Flip,1.0,4.0,20.0,4.0,{}", if i % 40 == 1 { "31.0" } else { "NA" }));
        assert_eq!(lire(ENTETE, clics), Some(Latence { image: 20.0, clic: Some(31.0), chemin: Some(Chemin::Bureau), cpu: None, gpu: None }));
    }

    #[test]
    fn releves_inutilisables() {
        let court = (0..50).map(|_| "jeu.exe,1,0xA,DXGI,0,0,1,Composed: Flip,1.0,4.0,20.0,4.0,NA".to_string());
        assert_eq!(lire(ENTETE, court), None);
        assert_eq!(lire("Application,FrameTime", (0..500).map(|_| "a,1".to_string())), None);
        assert_eq!(Lecteur::default().bilan(), None);
    }

    #[test]
    fn la_fenetre_du_jeu_compte() {
        // Une surimpression (autre chaîne d'images) ne fausse pas le résultat, et le préfixe « Ms » est accepté
        let l = (0..900).map(|i| if i % 3 == 0 { "jeu.exe,1,0xB,DXGI,0,0,0,Composed: Flip,1.0,4.0,50.0,4.0,NA".to_string() } else { "jeu.exe,1,0xA,DXGI,0,0,1,Hardware Composed: Independent Flip,1.0,4.0,9.0,4.0,NA".to_string() });
        assert_eq!(lire(&ENTETE.replace("DisplayLatency", "MsDisplayLatency"), l), Some(Latence { image: 9.0, clic: None, chemin: Some(Chemin::Direct), cpu: None, gpu: None }));
    }
}
