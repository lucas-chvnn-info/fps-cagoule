// Carte « Manette » de la page Tests : lit la manette branchée tant que la page est ouverte, et trace la course des sticks.

import { avisManette, creerReleve, reconnaitre, SECTEURS, zoneMorte } from './manette.js';
import { creerManette3d } from './manette3d.js';

const $ = (q) => document.querySelector(q);

export function monterManette({ noter } = {}) {
  const zone = $('#manette-zone'), cadrans = [...document.querySelectorAll('.manette-cadran')];
  let vue = null, releve = creerReleve(), marque = null, index = null, ouverte = false, demande = 0, dernier = '', guet = null;

  function ecrire() {
    const a = index === null ? { titre: 'Branche ta manette', texte: 'Puis appuie sur un de ses boutons.' } : avisManette(releve, marque.playstation, Math.min(16, manette()?.buttons.length ?? 16));
    const cle = a.titre + a.texte;
    if (cle === dernier) return;
    dernier = cle;
    $('#manette-titre').textContent = a.titre;
    $('#manette-titre').classList.toggle('alerte', !!a.alerte);
    $('#manette-texte').textContent = a.texte;
    if (index === null || releve.phase === 'repos') return;
    const pire = Math.max(...releve.derive);
    if (a.alerte) noter?.(pire >= 0.08 ? `Dérive ${Math.round(pire * 100)} %` : 'À vérifier', true);
    else if (releve.vus.size) noter?.('Aucune dérive');
  }
  const manette = () => navigator.getGamepads?.()[index] ?? null;

  /** Cadran d'un stick : zone morte conseillée, tour déjà fait, position en direct */
  function tracer(s, x, y) {
    const c = cadrans[s].querySelector('canvas'), r = devicePixelRatio || 1, T = Math.round(c.clientWidth * r);
    if (!T) return;
    if (c.width !== T) c.width = c.height = T;
    const k = c.getContext('2d'), m = T / 2, R = m - 5 * r, style = getComputedStyle(c);
    const [accent, discret] = ['--accent-clair', '--bordure'].map((n) => style.getPropertyValue(n));
    k.clearRect(0, 0, T, T);
    const rond = (rayon, couleur, trait) => { k.beginPath(); k.arc(m, m, rayon, 0, 7); k.setLineDash(trait || []); k.lineWidth = 1.5 * r; k.strokeStyle = couleur; k.stroke(); k.setLineDash([]); };
    rond(R, discret);
    const portee = releve.portee[s];
    k.beginPath();
    for (let i = 0; i < SECTEURS; i++) {
      if (!portee[i]) continue;
      const a = (i / SECTEURS) * 2 * Math.PI, d = Math.PI / SECTEURS;
      k.moveTo(m, m); k.arc(m, m, portee[i] * R, a - d, a + d); k.closePath();
    }
    k.fillStyle = 'rgba(47, 111, 237, .28)'; k.fill();
    if (releve.phase === 'libre') rond((zoneMorte(releve.derive[s]) / 100) * R, releve.derive[s] >= 0.08 ? '#ffb454' : accent, [4 * r, 4 * r]);
    k.beginPath(); k.arc(m + x * R, m + y * R, 5 * r, 0, 7); k.fillStyle = '#fff'; k.fill();
    cadrans[s].querySelector('b').textContent = releve.phase === 'libre' ? `${Math.round(releve.derive[s] * 100)} %` : '–';
  }

  function lire(ms) {
    demande = 0;
    if (!ouverte || document.hidden) return;
    const m = manette();
    if (m) {
      const axes = [0, 1, 2, 3].map((i) => m.axes[i] || 0), boutons = m.buttons.map((b) => b.value);
      releve.lire(axes, boutons.slice(0, 16), ms);
      vue?.montrer(axes, boutons);
      tracer(0, axes[0], axes[1]);
      tracer(1, axes[2], axes[3]);
      $('#manette-jauge').style.transform = `scaleX(${releve.phase === 'repos' ? releve.avancement : 0})`;
      ecrire();
      demande = requestAnimationFrame(lire);
    } else if (index !== null) debrancher();
  }
  function brancher(m) {
    index = m.index;
    marque = reconnaitre(m.id);
    releve = creerReleve();
    $('#manette-nom').textContent = marque.nom;
    zone.closest('.carte').classList.add('branchee');
    $('#btn-manette-vibrer').hidden = !m.vibrationActuator;
    vue?.brancher(true, marque.playstation);
    ecrire();
    demande ||= requestAnimationFrame(lire);
  }
  function debrancher() {
    index = null;
    zone.closest('.carte').classList.remove('branchee');
    vue?.brancher(false);
    ecrire();
  }
  const chercher = () => { const m = [...(navigator.getGamepads?.() || [])].find((x) => x?.connected); if (m) brancher(m); };

  addEventListener('gamepadconnected', (e) => { if (ouverte && index === null) brancher(e.gamepad); });
  addEventListener('gamepaddisconnected', (e) => { if (e.gamepad.index === index) { debrancher(); if (ouverte) chercher(); } });
  document.addEventListener('visibilitychange', () => { if (ouverte && index !== null) demande ||= requestAnimationFrame(lire); });
  $('#btn-manette').addEventListener('click', () => { releve = creerReleve(); ecrire(); });
  $('#btn-manette-vibrer').addEventListener('click', () => {
    manette()?.vibrationActuator?.playEffect('dual-rumble', { duration: 700, strongMagnitude: 1, weakMagnitude: 0.6 }).catch(() => {});
    vue?.secouer(0.7);
  });

  function sculpter() {
    if (vue || !ouverte) return;
    try { vue = creerManette3d(zone, { surEchec: () => { vue = null; } }); } catch { return; /* sans 3D, les cadrans et l'avis suffisent */ }
    if (index !== null) vue.brancher(true, marque.playstation);
  }

  return {
    ouvrir() {
      ouverte = true;
      // La manette n'est sculptée qu'en arrivant à sa carte
      guet = new IntersectionObserver(([x]) => { if (x.isIntersecting) { guet.disconnect(); sculpter(); } }, { rootMargin: '250px' });
      guet.observe(zone);
      if (index === null) chercher(); else demande ||= requestAnimationFrame(lire);
    },
    fermer() { ouverte = false; guet?.disconnect(); cancelAnimationFrame(demande); demande = 0; vue?.detruire(); vue = null; },
  };
}
