// Carte « Micro » de la page Tests : deux secondes de silence, cinq de voix, l'avis, puis la réécoute. Rien n'est gardé ni envoyé.

import { avisMicro, creerReleve, mesurer, VOIX_MS } from './micro.js';
import { BANDES, creerMicro3d } from './micro3d.js';

const $ = (q) => document.querySelector(q);
const ERREURS = {
  NotFoundError: ['Aucun micro trouvé', 'Branche-le, puis recommence.'],
  NotAllowedError: ['Windows bloque le micro', 'Autorise-le dans Paramètres, Confidentialité, Microphone, pour les applications de bureau.'],
  NotReadableError: ['Le micro est déjà pris', 'Une autre application le garde pour elle : ferme-la, puis recommence.'],
};

export function monterMicro({ noter } = {}) {
  const zone = $('#micro-zone'), bouton = $('#btn-micro'), encore = $('#btn-micro-encore');
  let vue = null, prise = null, morceau = null, lecture = null, tour = 0;

  function ecrire(titre, texte, alerte = false) {
    $('#micro-titre').textContent = titre;
    $('#micro-titre').classList.toggle('alerte', alerte);
    $('#micro-texte').textContent = texte;
  }
  /** Les bandes du spectre, de 80 Hz à 8 kHz, espacées comme l'oreille les entend */
  function lecteur(analyseur, frequence) {
    const brut = new Uint8Array(analyseur.frequencyBinCount), out = new Uint8Array(BANDES), pas = frequence / analyseur.fftSize;
    return () => {
      analyseur.getByteFrequencyData(brut);
      for (let i = 0; i < BANDES; i++) {
        const [a, b] = [i, i + 1].map((k) => Math.round((80 * 100 ** (k / BANDES)) / pas));
        let m = 0;
        for (let k = a; k <= Math.max(a, b - 1); k++) m = Math.max(m, brut[k] || 0);
        out[i] = m;
      }
      return out;
    };
  }
  function lacher() {
    vue?.ecouter(null);
    $('#micro-jauge').style.transform = 'scaleX(0)';
    if (!prise) return;
    cancelAnimationFrame(prise.image);
    prise.flux.getTracks().forEach((t) => t.stop());
    prise.son.close().catch(() => {});
    prise = null;
  }
  function taire() {
    lecture?.close().catch(() => {});
    lecture = null;
    vue?.ecouter(null);
    encore.textContent = 'Réécouter';
  }

  async function commencer() {
    const ici = ++tour;
    lacher();
    taire();
    encore.hidden = true;
    bouton.disabled = true;
    ecrire('Prépare-toi', '');
    let flux;
    try {
      // Sans les corrections automatiques : on veut entendre le micro lui-même
      flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (err) {
      if (ici === tour) ecrire(...(ERREURS[err.name] || ['Le micro ne répond pas', String(err.message || err)]), true);
      return;
    } finally { bouton.disabled = false; }
    if (ici !== tour) return flux.getTracks().forEach((t) => t.stop());
    const son = new AudioContext(), analyseur = son.createAnalyser(), releve = creerReleve(), onde = new Float32Array(2048), morceaux = [];
    analyseur.fftSize = 2048;
    analyseur.smoothingTimeConstant = 0.55;
    son.createMediaStreamSource(flux).connect(analyseur);
    prise = { flux, son, image: 0 };
    vue?.ecouter(lecteur(analyseur, son.sampleRate));
    bouton.textContent = 'Recommencer';
    const enregistreur = new MediaRecorder(flux);
    enregistreur.ondataavailable = (e) => morceaux.push(e.data);
    let phase = '';
    prise.image = requestAnimationFrame(function lire(ms) {
      if (!prise || ici !== tour) return;
      analyseur.getFloatTimeDomainData(onde);
      releve.lire(mesurer(onde), ms);
      $('#micro-jauge').style.transform = `scaleX(${releve.avancement})`;
      if (releve.phase !== phase) {
        phase = releve.phase;
        if (phase === 'silence') ecrire('Chut…', 'J\'écoute le bruit de ta pièce.');
        else if (phase === 'voix') { ecrire('Parle normalement', `Comme en vocal, pendant ${VOIX_MS / 1000} secondes.`); enregistreur.start(); }
        else {
          const b = releve.bilan(), a = avisMicro(b);
          ecrire(a.titre, a.texte, a.alerte);
          noter?.(a.alerte ? 'À régler' : 'Clair', !!a.alerte);
          enregistreur.onstop = async () => { morceau = await new Blob(morceaux).arrayBuffer(); if (ici === tour) encore.hidden = false; };
          enregistreur.stop();
          return lacher();
        }
      }
      prise.image = requestAnimationFrame(lire);
    });
  }
  /** Ta voix, telle que les autres l'entendent */
  async function reecouter() {
    if (lecture) return taire();
    const son = lecture = new AudioContext(), analyseur = son.createAnalyser(), source = son.createBufferSource();
    analyseur.fftSize = 2048;
    analyseur.smoothingTimeConstant = 0.55;
    try { source.buffer = await son.decodeAudioData(morceau.slice(0)); } catch { return taire(); }
    if (lecture !== son) return;
    source.connect(analyseur).connect(son.destination);
    source.onended = () => { if (lecture === son) taire(); };
    source.start();
    vue?.ecouter(lecteur(analyseur, son.sampleRate));
    encore.textContent = 'Arrêter';
  }

  bouton.addEventListener('click', commencer);
  encore.addEventListener('click', reecouter);
  return {
    ouvrir() { try { vue ||= creerMicro3d(zone, { surEchec: () => { vue = null; } }); } catch { /* sans 3D, l'avis suffit */ } },
    fermer() {
      if (prise) ecrire('Comment t\'entendent les autres ?', 'Deux secondes de silence, puis tu parles.');
      tour++;
      lacher();
      taire();
      vue?.detruire();
      vue = null;
    },
  };
}
