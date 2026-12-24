// Test d'endurance : carte de la page Benchmark et vue plein écran (scène 3D calculée par la carte graphique, courbes en direct).

import { testerGpu } from './benchmark-gpu.js';
import { ajouterEssai, comparerEssais, DUREE_S, jugerEndurance, tropChaud } from './endurance.js';

const $ = (q) => document.querySelector(q), { invoke } = window.__TAURI__.core;
const L = 600, H = 120;

/** Tracé SVG d'une série : { t, v } ; les trous (mesure absente) sont sautés */
const trace = (releves, champ, [bas, haut]) => releves.filter((r) => r[champ] != null).map((r, i) => `${i ? 'L' : 'M'}${((r.t / DUREE_S) * L).toFixed(1)},${(H - ((Math.min(haut, Math.max(bas, r[champ])) - bas) / (haut - bas)) * H).toFixed(1)}`).join('');
const temps = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** `scene(zone, { cpu, gpu })` : le PC en 3D coloré par la chaleur atteinte, montré à la fin ; null si la 3D n'est pas possible.
 *  `occuper(oui)` : fige le reste de l'app, qui ne doit rien prendre au PC pendant la mesure */
export function monterEndurance({ jeuOuvert, signaler, occuper, scene }) {
  let essai = null, pc = null;
  const ranger = () => { pc?.detruire(); pc = null; };
  const lire = (cle) => { try { return JSON.parse(localStorage.getItem(cle)); } catch { return null; } };
  function dernier() {
    const essais = lire('endurance-essais'), d = essais?.at(-1) || lire('endurance'), c = comparerEssais(essais);
    $('#en-ecart').textContent = c?.texte || '';
    $('#en-ecart').className = c?.mieux ? 'mieux' : c?.mieux === false ? 'pire' : '';
    $('#en-dernier').textContent = d ? `Dernier test : ${d.resume}${d.gpu ? ` · carte graphique ${d.gpu} °C` : ''}${d.cpu ? ` · processeur ${Math.round(d.cpu)} °C` : ''}` : '';
  }
  function dessiner() {
    const { releves } = essai, r = releves.at(-1);
    if (!r) return;
    $('#en-gpu').textContent = r.gpu != null ? `${r.gpu} °C` : '–';
    $('#en-cpu').textContent = r.cpu != null ? `${Math.round(r.cpu)} °C` : '–';
    $('#en-cpu').parentElement.hidden = r.cpu == null;
    $('#en-reste').textContent = temps(Math.max(0, DUREE_S - r.t));
    $('#en-c-gpu').setAttribute('d', trace(releves, 'gpu', [30, 100]));
    $('#en-c-cpu').setAttribute('d', trace(releves, 'cpu', [30, 100]));
    // La vitesse en % du début du test, pour que les deux pièces se lisent sur la même échelle
    const base = (k) => releves.find((x) => x.t >= 8 && x[k] > 0)?.[k], [bi, bt] = [base('images'), base('travail')];
    const v = releves.map((x) => ({ t: x.t, i: bi && x.images ? (x.images / bi) * 100 : null, c: bt && x.travail ? (x.travail / bt) * 100 : null }));
    $('#en-v-gpu').setAttribute('d', trace(v, 'i', [50, 110]));
    $('#en-v-cpu').setAttribute('d', trace(v, 'c', [50, 110]));
  }
  async function commencer() {
    if (essai) return;
    if (jeuOuvert()) return signaler('Ferme ton jeu avant de lancer le test.');
    const ici = essai = { releves: [], stop: false, debut: performance.now(), lecture: false };
    const canvas = Object.assign(document.createElement('canvas'), { width: 1920, height: 1080 });
    ranger();
    $('#en-scene').replaceChildren(canvas);
    $('#endurance').classList.remove('fini');
    $('#endurance').hidden = false;
    $('#en-titre').textContent = 'Ton PC travaille à fond';
    $('#en-texte').textContent = 'Les ventilateurs vont accélérer, c\'est normal.';
    $('#en-titre').classList.remove('alerte');
    $('#en-stop').textContent = 'Arrêter';
    $('#en-stop').focus();
    let erreur = null;
    occuper(true);
    try {
      await invoke('endurance_demarrer');
      await testerGpu(canvas, DUREE_S * 1000, () => {}, (images) => {
        if (!ici.lecture) {
          ici.lecture = true;
          invoke('endurance_lire').then((x) => {
            const t = (performance.now() - ici.debut) / 1000;
            ici.releves.push({ t, gpu: x.pc.temp_gpu, cpu: x.pc.detail?.cpu?.temp ?? null, images, travail: x.travail });
            if (essai === ici && !ici.stop) dessiner();
          }).catch(() => {}).finally(() => { ici.lecture = false; });
        }
        return !ici.stop && !tropChaud(ici.releves);
      });
    } catch (e) { erreur = e; }
    invoke('endurance_arreter').catch(() => {});
    occuper(false);
    canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
    const j = erreur || ici.cache ? null : jugerEndurance(ici.releves);
    $('#endurance').classList.add('fini');
    $('#en-titre').textContent = erreur ? 'Le test s\'est arrêté' : j?.titre ?? 'Test arrêté';
    $('#en-texte').textContent = erreur ? `Raison : ${erreur.message || erreur}. Si tu as un overclocking, baisse-le.` : j?.texte ?? (ici.cache ? 'La fenêtre a été cachée : garde-la à l\'écran pendant tout le test.' : 'Laisse-le tourner au moins une minute et demie pour avoir un avis.');
    $('#en-titre').classList.toggle('alerte', !!(erreur || j?.alerte));
    $('#en-stop').textContent = 'Fermer';
    $('#en-stop').focus();
    if (j) {
      const essais = ajouterEssai(lire('endurance-essais'), { date: Math.round(Date.now() / 1000), resume: j.resume, gpu: j.gpu.max, cpu: j.cpu.max, court: ici.releves.at(-1).t < DUREE_S * 0.8 }, lire('endurance'));
      localStorage.setItem('endurance-essais', JSON.stringify(essais));
      const c = ici.releves.at(-1).t < DUREE_S * 0.8 ? null : comparerEssais(essais);
      if (c) $('#en-texte').textContent += ` ${c.texte}.`;
    }
    dernier();
    ici.fini = true;
    // La carte graphique a fini : le PC s'affiche avec la chaleur atteinte pendant le test
    if (j && (j.gpu.max || j.cpu.max)) try { pc = scene($('#en-pc'), { cpu: j.cpu.max, gpu: j.gpu.max }); } catch { ranger(); }
  }
  function arreter() {
    if (!essai) return;
    if (!essai.fini) return void (essai.stop = true);
    essai = null;
    ranger();
    $('#endurance').hidden = true;
    $('#btn-endurance').focus();
  }
  $('#btn-endurance').addEventListener('click', commencer);
  $('#en-stop').addEventListener('click', arreter);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && essai && arreter());
  // Fenêtre cachée : la carte graphique ne travaille plus, la mesure ne vaut rien
  document.addEventListener('visibilitychange', () => { if (document.hidden && essai && !essai.fini) { essai.cache = essai.stop = true; invoke('endurance_arreter').catch(() => {}); } });
  dernier();
}
