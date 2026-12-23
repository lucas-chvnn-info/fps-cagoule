import { lire, retenir, tracer } from './moniteur.js';

const $ = (q) => document.querySelector(q), { invoke } = window.__TAURI__.core;
let histoire = null, occupe = false;
const ecrire = (q, t) => { const n = $(q); if (n.textContent !== t) n.textContent = t; };
const echapper = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

$('#graduations').innerHTML = Array.from({ length: 31 }, (_, i) => { const a = (i / 30) * 1.5 * Math.PI, [c, s] = [Math.cos(a), Math.sin(a)]; return `<line x1="${200 + c * 152}" y1="${200 + s * 152}" x2="${200 + c * (i % 5 ? 158 : 163)}" y2="${200 + s * (i % 5 ? 158 : 163)}"/>`; }).join('');

function cote(nom, x) {
  ecrire(`#${nom}-temp`, x.temp == null ? '–' : String(x.temp));
  $(`#${nom} .temp`).className = `temp ${x.classe}`;
  $(`#${nom}-charge`).style.transform = `scaleX(${Math.min(1, x.charge)})`;
  $(`#${nom}-detail`).innerHTML = x.lignes.map(([n, v, alerte]) => `<dt>${n}</dt><dd class="${alerte ? 'alerte' : ''}">${echapper(v)}</dd>`).join('');
}

async function battre() {
  const heure = new Date().toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' });
  ecrire('#heure', heure);
  // Une mesure lente ne doit pas en empiler d'autres
  if (occupe) return;
  occupe = true;
  try {
    const m = await invoke('moniteur_lire');
    histoire = retenir(histoire, m.jeu);
    const x = lire(m, histoire), plein = Math.max(60, histoire.max * 1.08), c = tracer(histoire.fps, plein);
    document.body.classList.toggle('repose', x.fps == null);
    ecrire('#jeu', x.jeu ?? 'En attente d\'un jeu');
    ecrire('#duree', x.duree);
    ecrire('#fps', x.fps == null ? heure : String(x.fps));
    ecrire('#unite', x.fps == null ? '' : 'FPS');
    ecrire('#creux', x.creux);
    ecrire('#cpu-unite', x.cpu.unite);
    ecrire('#haut', histoire.fps.length > 1 ? `3 dernières minutes · max ${Math.round(histoire.max)}` : '');
    $('#arc').style.strokeDasharray = `${x.part * 75} 100`;
    cote('gpu', x.gpu);
    cote('cpu', x.cpu);
    $('#trait').setAttribute('d', c.trait);
    $('#fond').setAttribute('d', c.fond);
  } catch {
    // La mesure suivante réessaie
  } finally {
    occupe = false;
  }
}
battre();
setInterval(battre, 1000);

const fermer = () => invoke('moniteur_fermer');
$('#fermer').addEventListener('click', fermer);
addEventListener('keydown', (e) => { if (e.key === 'Escape') fermer(); });
