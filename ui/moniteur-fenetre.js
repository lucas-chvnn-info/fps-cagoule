import { etaler, lire, retenir, tracer } from './moniteur.js';

// La même page sert au deuxième écran (dans l'app) et au téléphone (servie par src-tauri/src/telephone.rs)
const $ = (q) => document.querySelector(q), app = window.__TAURI__?.core;
const mesurer = app ? () => app.invoke('moniteur_lire') : async () => {
  const r = await fetch('etat', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error('Pas de mesure');
  return r.json();
};
let histoire = null, occupe = false, rates = 0;
document.body.classList.toggle('telephone', !app);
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
    const m = await mesurer();
    rates = 0;
    histoire = retenir(histoire, m.jeu);
    const x = lire(m, histoire), points = x.fin ? etaler(x.fin.courbe) : histoire.fps, plein = Math.max(60, (x.fin ? Math.max(...points, 0) : histoire.max) * 1.08), c = tracer(points, plein);
    document.body.classList.remove('perdu');
    document.body.classList.toggle('repose', x.fps == null);
    ecrire('#jeu', x.jeu ?? 'En attente d\'un jeu');
    ecrire('#duree', x.duree);
    ecrire('#fps', x.fps == null ? heure : String(x.fps));
    ecrire('#unite', x.fps == null ? '' : x.fin ? 'FPS en moyenne' : 'FPS');
    document.body.classList.toggle('finie', !!x.fin);
    ecrire('#mot', x.fin?.mot ?? '');
    ecrire('#conseil', x.fin?.conseil ?? '');
    $('#fin').classList.toggle('alerte', !!x.fin?.alerte);
    ecrire('#creux', x.creux);
    ecrire('#cpu-unite', x.cpu.unite);
    ecrire('#haut', x.fin ? 'Ta dernière partie' : histoire.fps.length > 1 ? `3 dernières minutes · max ${Math.round(histoire.max)}` : '');
    $('#arc').style.strokeDasharray = `${x.part * 75} 100`;
    cote('gpu', x.gpu);
    cote('cpu', x.cpu);
    $('#trait').setAttribute('d', c.trait);
    $('#fond').setAttribute('d', c.fond);
  } catch {
    // La mesure suivante réessaie
    if (++rates === 3 && !app) { document.body.classList.add('perdu'); ecrire('#jeu', 'PC injoignable'); ecrire('#duree', 'Allumé, sur le même Wi-Fi ?'); }
  } finally {
    occupe = false;
  }
}
battre();
setInterval(battre, 1000);

const fermer = () => app?.invoke('moniteur_fermer');
$('#fermer').hidden = !app;
$('#fermer').addEventListener('click', fermer);
addEventListener('keydown', (e) => { if (e.key === 'Escape') fermer(); });
