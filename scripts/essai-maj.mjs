// Mise à jour réelle sur un vrai Windows : une ancienne version installée, réglée, puis mise à jour par son propre bouton.
// node scripts/essai-maj.mjs <ancien installateur> <version attendue> <dossier des captures>
import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const [ancien, attendue, sortie, depuis = '0.32.3'] = process.argv.slice(2), PORT = 9333, mesures = {}, erreurs = [];
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const exe = `${process.env.LOCALAPPDATA}\\FPS Cagoule\\fps-cagoule.exe`, dossier = `${process.env.APPDATA}\\ch.lucas-chvnn.fps-cagoule`;
const ps = (s) => execFileSync('powershell', ['-NoProfile', '-Command', s]).toString().trim();
const ecran = (nom) => ps(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $i.Save('${sortie}\\${nom}.png')`);
// L'app est administrateur : WebView2 ignore la variable d'environnement, mais lit la stratégie de la machine
ps(`New-Item -Force 'HKLM:\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments' | Set-ItemProperty -Name 'fps-cagoule.exe' -Value '--remote-debugging-port=${PORT}'`);
const lancer = () => spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
const lire = (nom) => { try { return JSON.parse(readFileSync(`${dossier}\\${nom}`, 'utf8')); } catch { return null; } };
async function jusqua(quoi, essai, ms = 60000) {
  for (const fin = Date.now() + ms; Date.now() < fin; await pause(500)) { const r = await (async () => essai())().catch(() => null); if (r) return r; }
  throw new Error(`${quoi} : rien au bout de ${ms / 1000} s`);
}
const page = (ms) => jusqua('Fenêtre', async () => {
  const nav = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null });
  const p = (await nav.pages()).find((x) => /^https?:\/\/tauri\.localhost\/(index\.html)?([?#]|$)/.test(x.url()));
  return p && await p.evaluate(() => !!window.__TAURI__?.core && !!document.querySelector('button[data-page]')) ? p : null;
}, ms);
const appeler = (p, nom, args) => p.evaluate((n, a) => window.__TAURI__.core.invoke(n, a), nom, args);
const versionExe = () => ps(`(Get-Item '${exe}').VersionInfo.ProductVersion`);

mkdirSync(sortie, { recursive: true });
try {
  execFileSync(ancien, ['/S']);
  await jusqua('Installation', () => existsSync(exe));
  // Un historique de parties, comme sur un PC qui sert depuis des semaines
  mkdirSync(dossier, { recursive: true });
  const jour = Math.floor(Date.now() / 1000);
  writeFileSync(`${dossier}\\sessions.json`, JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ jeu: 'Rainbow Six Siege', debut: jour - (12 - i) * 86400, duree_s: 2400, boost: true, images: 480000, moyenne: 200 + i, low1: 140, low01: 90, temp_gpu: 70, courbe: Array(60).fill(200), pas_s: 40 }))));
  lancer();
  let p = await page(90000);
  mesures.avant = { version: (await appeler(p, 'etat_app')).version };
  const r = await appeler(p, 'reglages_get');
  await appeler(p, 'reglages_set', { reglages: { ...r, boost_max: true, discord: false, overlay: true, degats_fin_manche: true, priorite_basse_applis: ['spotify.exe'], assistant_fait: true, mode_simple: false } });
  const profils = await appeler(p, 'profils_get');
  await appeler(p, 'profils_set', { profils: [...profils, { ...profils[0], nom: 'Jeu à moi', exes: ['jeu-a-moi.exe'] }] });
  // Une vraie optimisation, à pouvoir annuler après la mise à jour
  const libre = (await appeler(p, 'tweaks_liste')).find((t) => t.categorie === 'windows' && t.disponible && !t.actif && !t.redemarrage && !t.special);
  mesures.optimisation = libre?.id;
  if (libre) mesures.appliquee = await appeler(p, 'tweaks_appliquer', { ids: [libre.id], restauration: false }).catch((e) => `échec : ${e}`);
  await pause(3000);
  ecran('1-avant');
  mesures.avant.config = lire('config.json');
  copyFileSync(`${dossier}\\config.json`, `${sortie}\\config-avant.json`);
  // Le bouton « Mettre à jour » de l'ancienne version
  const depart = Date.now();
  p.evaluate(() => { window.__TAURI__.core.invoke('maj_installer').catch((e) => localStorage.setItem('majErreur', String(e))); }).catch(() => {});
  await jusqua('Nouvelle version installée', () => versionExe().startsWith(attendue), 180000);
  mesures.duree_s = Math.round((Date.now() - depart) / 1000);
  // L'installateur relance l'app tout seul
  mesures.relancee = !!await jusqua('App relancée', () => ps(`@(Get-Process fps-cagoule -ErrorAction SilentlyContinue).Count`) !== '0', 40000).catch(() => false);
  await pause(9000);
  ecran('2-relancee');
  p = await page(8000).catch(() => null);
  if (!p) {
    // Relancée sans le port d'essai : on la rouvre avec
    ps('Stop-Process -Name fps-cagoule -Force');
    await pause(3000);
    lancer();
    p = await page(60000);
  }
  p.on('pageerror', (e) => erreurs.push(e.message));
  await pause(6000);
  ecran('3-apres');
  const [etat, apres, profilsApres, sessions, tweaks] = [await appeler(p, 'etat_app'), await appeler(p, 'reglages_get'), await appeler(p, 'profils_get'), await appeler(p, 'sessions'), await appeler(p, 'tweaks_liste')];
  mesures.apres = { version: etat.version, reglages: apres, profils: profilsApres.map((x) => x.nom), sessions: sessions.length, avantSeparation: existsSync(`${dossier}\\avant-separation.json`), optimisation: tweaks.find((t) => t.id === libre?.id) ?? null, textes: await p.evaluate(() => [...document.querySelectorAll('#nouveautes:not([hidden]) h2, #nouveautes:not([hidden]) .nv-grande b, #nouveautes:not([hidden]) .nv-grande h3')].map((x) => x.textContent)) };
  const veut = { boost_max: true, discord: false, overlay: true };
  for (const [k, v] of Object.entries(veut)) if (apres[k] !== v) erreurs.push(`réglage ${k} perdu : ${apres[k]}`);
  if (!apres.priorite_basse_applis?.includes('spotify.exe')) erreurs.push('applis ralenties perdues');
  if (!mesures.apres.profils.includes('Jeu à moi')) erreurs.push('jeu ajouté perdu');
  if (sessions.length !== 12) erreurs.push(`historique : ${sessions.length} parties sur 12`);
  if (depuis === '0.32.3' && !mesures.apres.avantSeparation) erreurs.push('copie pour R6 Cagoule absente');
  if (etat.version !== attendue) erreurs.push(`version ${etat.version}`);
  if (libre && mesures.apres.optimisation?.actif) {
    mesures.annulee = await appeler(p, 'tweaks_annuler', { ids: [libre.id] }).catch((e) => `échec : ${e}`);
    if ((await appeler(p, 'tweaks_liste')).find((t) => t.id === libre.id)?.actif) erreurs.push('optimisation impossible à annuler');
  } else if (libre) erreurs.push('optimisation perdue de vue');
} catch (e) {
  erreurs.push(e.message);
  try { ecran('9-echec'); } catch {}
}
mesures.erreurs = erreurs;
writeFileSync(`${sortie}/essai.json`, JSON.stringify(mesures, null, 1));
console.log(JSON.stringify({ ...mesures, avant: { ...mesures.avant, config: undefined } }, null, 1));
process.exit(erreurs.length ? 1 : 0);
