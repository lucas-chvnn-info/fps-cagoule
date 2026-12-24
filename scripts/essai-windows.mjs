// Essai de la vraie app sur un vrai Windows (CI) : elle s'ouvre, chaque page s'affiche sans erreur, le bilan de partie aussi.
// node scripts/essai-windows.mjs <exe> <dossier des captures>
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { constants, getPriority, setPriority, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const [exe, sortie] = process.argv.slice(2), PORT = 9333, erreurs = [], mesures = {};
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
mkdirSync(sortie, { recursive: true });
const partie = {
  jeu: 'Jeu de test', date: new Date().toISOString(), duree_s: 1860, moyenne: 164, un_pourcent: 118, min: 71, max: 212, boost: true,
  courbe: Array.from({ length: 60 }, (_, i) => 160 + Math.round(Math.sin(i / 4) * 22)),
};
const debut = Date.now();
const app = spawn(exe, [], {
  env: { ...process.env, FPS_CAGOULE_ESSAI_PORT: String(PORT), FPS_CAGOULE_ESSAI_BLOCAGES: '1', FPS_CAGOULE_ESSAI_BILAN: JSON.stringify({ partie, habitude: 150 }) },
  stdio: 'inherit',
});
let fini = false;
app.on('exit', (c) => { if (!fini) { console.error(`L'app s'est fermée toute seule (code ${c})`); process.exit(1); } });

/** Photo de tout l'écran, avec la barre des tâches */
const ecran = (nom) => execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $i.Save('${sortie}\\${nom}.png')`]);

const ps = (script) => execFileSync('powershell', ['-NoProfile', '-Command', script]).toString().trim();
/** Mémoire (Mo) et processeur (% de tout le PC, sur `s` secondes) de l'app et de ses fenêtres */
const poids = (s) => JSON.parse(ps(`function Lire { $tous = Get-CimInstance Win32_Process; $ids = @(${app.pid}); do { $n = $ids.Count; $ids = @($ids + ($tous | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object ProcessId) | Select-Object -Unique) } while ($ids.Count -gt $n); Get-Process -Id $ids -ErrorAction SilentlyContinue }
$a = Lire; $t = [Diagnostics.Stopwatch]::StartNew(); $c = ($a | Measure-Object CPU -Sum).Sum; Start-Sleep ${s}; $b = Lire
@{ mo = [math]::Round(($b | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB, 1); processus = @($b).Count; cpu = [math]::Round(100 * (($b | Measure-Object CPU -Sum).Sum - $c) / $t.Elapsed.TotalSeconds / $env:NUMBER_OF_PROCESSORS, 2) } | ConvertTo-Json -Compress`));

async function jusqua(quoi, essai, ms = 60000) {
  for (const fin = Date.now() + ms; Date.now() < fin; await pause(300)) { const r = await essai().catch(() => null); if (r) return r; }
  throw new Error(`${quoi} : rien au bout de ${ms / 1000} s`);
}
const suivre = (p, nom) => {
  p.on('pageerror', (e) => erreurs.push(`${nom} : ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error') erreurs.push(`${nom} (console) : ${m.text()}`); });
};

let p;
try {
  const nav = await jusqua('Interface', () => puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null }));
  const trouver = (fichier) => async () => (await nav.pages()).find((p) => p.url().includes(fichier));

  // Le bilan se ferme seul au bout de 14 s : photographié dès qu'il paraît
  const bilan = await jusqua('Bilan de partie', trouver('bilan.html'));
  suivre(bilan, 'bilan');
  await pause(1800);
  ecran('00-bilan-ecran');
  mesures.bilan = await bilan.evaluate(() => ({ jeu: document.querySelector('#jeu').textContent, fps: document.querySelector('#fps').textContent, deborde: document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth }));

  /** Une page : temps avant la première image, temps avant la dernière réponse de Windows, et chaque commande */
  const chrono = (page) => p.evaluate(async (n) => {
    const { suivi } = await import('./diagnostic.js'), image = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    suivi.durees.clear();
    const t = performance.now();
    document.querySelector(`button[data-page="${n}"]`).click();
    await image();
    const affichee = Math.round(performance.now() - t);
    for (let vide = 0; vide < 4 && performance.now() - t < 20000;) { vide = suivi.attend() ? 0 : vide + 1; await new Promise((r) => setTimeout(r, 25)); }
    return { affichee, prete: Math.round(performance.now() - t - 100), lentes: Object.fromEntries([...suivi.durees].filter(([, ms]) => ms >= 60).sort((a, b) => b[1] - a[1])) };
  }, page);
  // Tauri enlève « index.html » de l'adresse
  p = await jusqua('Fenêtre principale', async () => (await nav.pages()).find((x) => /^https?:\/\/tauri\.localhost\/(index\.html)?([?#]|$)/.test(x.url())));
  suivre(p, 'app');
  await jusqua('Menu', () => p.evaluate(() => !!document.querySelector('button[data-page]') && document.querySelector('#splash')?.classList.contains('fini') !== false));
  mesures.ouverture_ms = Date.now() - debut;
  // Ce que voit l'utilisateur : la page elle-même, ouverte deux fois (la première remplit le cache de Windows)
  const ouverture = () => p.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0], js = performance.getEntriesByType('resource').filter((x) => /\.js/.test(x.name)), r = Math.round;
    return { html: r(n.responseEnd), scripts: [js.length, r(Math.min(...js.map((x) => x.startTime))), r(Math.max(...js.map((x) => x.responseEnd)))], prete: r(n.domContentLoadedEventEnd), image: r(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0) };
  });
  mesures.ouverture = { premiere: await ouverture() };
  // Du lancement du programme à la page demandée, puis à la première image
  mesures.lancement = await p.evaluate((t0) => { const n = Math.round(performance.timeOrigin - t0); return { page: n, image: n + Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0) }; }, debut);
  for (const tour of ['deuxieme', 'troisieme']) {
    await p.reload();
    await jusqua('Menu après rechargement', () => p.evaluate(() => !!document.querySelector('button[data-page]') && document.querySelector('#splash')?.classList.contains('fini') !== false));
    mesures.ouverture[tour] = await ouverture();
  }
  await pause(1500);
  await p.screenshot({ path: `${sortie}/01-premiere-ouverture.png` });
  await p.evaluate(() => document.querySelectorAll('.fenetre').forEach((f) => (f.hidden = true)));
  const pages = await p.evaluate(() => [...new Set([...document.querySelectorAll('button[data-page]')].map((b) => b.dataset.page))]);
  // Vitesse : chaque page à la première ouverture, puis en y revenant
  mesures.vitesse = {};
  for (const tour of ['premiere', 'retour']) for (const n of ['optimisations', 'nettoyage', 'pilotes', 'oc', 'jeux', 'fps', 'analyse', 'ecrans', 'tests', 'benchmark', 'reglages', 'accueil']) (mesures.vitesse[n] ||= {})[tour] = await chrono(n);
  console.log(JSON.stringify(mesures.vitesse, null, 1));
  mesures.pages = {};
  for (const [i, nom] of pages.entries()) {
    await p.evaluate((n) => document.querySelector(`button[data-page="${n}"]`).click(), nom);
    await pause(nom === 'accueil' ? 6000 : 3000);
    await p.screenshot({ path: `${sortie}/${String(i + 2).padStart(2, '0')}-${nom}.png` });
    mesures.pages[nom] = await p.evaluate((n) => { const z = document.querySelector(`#page-${n}`); return { visible: !!z && z.offsetHeight > 0, deborde: document.documentElement.scrollWidth > innerWidth + 1 }; }, nom);
    if (!mesures.pages[nom].visible) erreurs.push(`page ${nom} invisible`);
  }
  // Vue thermique du PC en 3D
  await p.evaluate(() => { document.querySelector('button[data-page="analyse"]').click(); document.querySelector('#pc3d-therm').click(); });
  await pause(3500);
  await p.screenshot({ path: `${sortie}/68-thermique.png` });
  await p.evaluate(() => document.querySelector('#pc3d-therm').click());
  // Le trajet du ping en 3D (le PC de GitHub bloque souvent les pings : la phrase doit s'afficher quand même)
  await p.evaluate(() => { document.querySelector('button[data-page="tests"]').click(); });
  await pause(2500);
  await p.evaluate(() => { document.querySelector('#btn-trajet').click(); document.querySelector('#carte-trajet').scrollIntoView({ block: 'center' }); });
  await pause(6000);
  mesures.trajet = await p.evaluate(() => document.querySelector('#trajet-verdict').textContent);
  await p.screenshot({ path: `${sortie}/69-trajet.png` });
  // Quel pilote bloque le processeur : une vraie mesure de 15 s, avec la scène 3D
  await p.evaluate(() => { document.querySelector('[data-banc="saccades"]').click(); });
  await pause(1500);
  await p.evaluate(() => { document.querySelector('#btn-coupures').click(); document.querySelector('#carte-coupures').scrollIntoView({ block: 'center' }); });
  await pause(9000);
  await p.screenshot({ path: `${sortie}/70-coupures.png` });
  await pause(9000);
  mesures.coupures = await p.evaluate(() => ({ titre: document.querySelector('#cp-titre').textContent, texte: document.querySelector('#cp-texte').textContent, liste: [...document.querySelectorAll('#cp-liste li')].map((l) => l.textContent) }));
  await p.screenshot({ path: `${sortie}/71-coupures-bilan.png` });
  // Les images de l'app elle-même, vues par PresentMon : l'en-tête doit avoir les colonnes que l'app lit
  const pm = spawnSync(fileURLToPath(new URL('../resources/PresentMon.exe', import.meta.url)), ['--output_stdout', '--no_console_stats', '--session_name', 'FPSCagouleEssai', '--stop_existing_session', '--terminate_after_timed', '--timed', '5'], { encoding: 'utf8', timeout: 30000 });
  const lignesPm = (pm.stdout || '').split(/\r?\n/).filter(Boolean);
  mesures.presentmon = { code: pm.status, lignes: lignesPm.length, entete: lignesPm[0] ?? null, exemples: lignesPm.slice(-3), erreur: (pm.stderr || String(pm.error ?? '')).slice(0, 400) };
  // Analyse complète : chaque lecture de Windows doit répondre, et vite
  await jusqua('Première analyse', () => p.evaluate(() => !document.querySelector('#btn-analyser').classList.contains('chargement')), 90000);
  // Le moteur seul pèse une vingtaine de Mo : au-delà de 200, quelque chose s'emballe. Dit à quel moment
  const peser = async (quand) => {
    const mo = Math.round((await p.evaluate(() => window.__TAURI__.core.invoke('conso'))).app_mo);
    (mesures.moteur_mo ??= {})[quand] = mo;
    if (mo > 200) erreurs.push(`moteur à ${mo} Mo ${quand}`);
  };
  mesures.analyse = await p.evaluate(async () => {
    const { invoke } = window.__TAURI__.core, ms = {};
    for (const c of ['analyser', 'analyser_disques', 'tweaks_liste', 'nettoyage_analyser', 'demarrage_liste', 'applis_windows', 'jeux_configs', 'disques_rapides', 'pc_direct', 'ecrans_liste', 'bios_infos']) {
      const d = performance.now();
      ms[c] = await invoke(c).then(() => Math.round(performance.now() - d), (e) => `raté : ${e}`);
    }
    return ms;
  });
  const rates = Object.entries(mesures.analyse).filter(([, v]) => typeof v !== 'number').map(([c]) => c);
  if (rates.length) erreurs.push(`analyse, sans réponse : ${rates.join(', ')}`);
  await p.evaluate(() => { document.querySelector('button[data-page="accueil"]').click(); document.querySelector('#btn-analyser').click(); });
  const avantAnalyse = Date.now();
  await pause(300);
  await jusqua('Analyse', () => p.evaluate(() => !document.querySelector('#btn-analyser').classList.contains('chargement')), 90000);
  mesures.analyse.complete = Date.now() - avantAnalyse;
  await peser('après l\'analyse');
  // Fuites : chaque lecture fréquente appelée 60 fois ; poignées Windows et mémoire du moteur ne doivent pas monter
  const moteur = () => JSON.parse(ps(`$x = Get-Process -Id ${app.pid}; @{ poignees = $x.HandleCount; mo = [math]::Round($x.PrivateMemorySize64 / 1MB, 1) } | ConvertTo-Json -Compress`));
  mesures.fuites = {};
  for (const c of ['conso', 'pc_direct', 'sante_pc', 'etat_app', 'moniteur_lire', 'ecrans_liste', 'disques_rapides', 'usb_lire', 'bios_infos', 'processus_liste', 'peripheriques', 'demarrage_liste', 'astuces_lire', 'sessions']) {
    const appeler = (n) => p.evaluate(async (c, n) => { for (const fin = performance.now() + 12000; n-- && performance.now() < fin;) await window.__TAURI__.core.invoke(c).catch(() => {}); return n + 1; }, c, n);
    await appeler(5);
    // Un travail de fond peut tomber pendant la mesure : une vraie fuite, elle, se répète
    const passages = [];
    do {
      const avant = moteur(), manque = await appeler(60), apres = moteur();
      passages.push({ appels: 60 - manque, poignees: apres.poignees - avant.poignees, mo: +(apres.mo - avant.mo).toFixed(1) });
    } while (passages.length < 3 && (passages.at(-1).poignees > 40 || passages.at(-1).mo > 25));
    mesures.fuites[c] = passages;
    if (passages.length === 3 && (passages[2].poignees > 40 || passages[2].mo > 25)) erreurs.push(`fuite dans ${c} : ${JSON.stringify(passages)}`);
  }
  mesures.conseils = await p.evaluate(() => [...document.querySelectorAll('#problemes li')].map((x) => x.innerText.replace(/\s+/g, ' ')));
  await p.evaluate(() => document.querySelector('.tb-rang').scrollIntoView({ block: 'center' }));
  await pause(900);
  await p.screenshot({ path: `${sortie}/69-conseils.png` });
  // Prêt à jouer ? : du clic au verdict, avec les vraies mesures
  await p.evaluate(() => { document.querySelector('button[data-page="accueil"]').click(); document.querySelector('#btn-pret').click(); });
  const avantPret = Date.now();
  await jusqua('Prêt à jouer', () => p.evaluate(() => !document.querySelector('#pret-encore').disabled), 30000);
  mesures.pret = { ms: Date.now() - avantPret, ...(await p.evaluate(() => ({ titre: document.querySelector('#pret-titre').textContent, points: [...document.querySelectorAll('#pret-liste li')].map((x) => x.className + ' ' + x.innerText.replace(/\s+/g, ' ')) }))) };
  await pause(900);
  await p.screenshot({ path: `${sortie}/70-pret.png` });
  await p.evaluate(() => document.querySelector('#pret-fermer').click());
  // Échauffement : WebView2 laisse-t-il prendre la souris sans l'accélération de Windows ?
  await p.evaluate(() => { document.querySelector('button[data-page="tests"]').click(); document.querySelector('[data-banc=visee]').click(); document.querySelector('#visee-carte').scrollIntoView({ block: 'center' }); });
  await pause(2500);
  await p.screenshot({ path: `${sortie}/80-echauffement.png` });
  await p.bringToFront();
  await p.click('[data-visee="cibles"]');
  await pause(4000);
  await p.screenshot({ path: `${sortie}/81-echauffement-partie.png` });
  mesures.visee = await p.evaluate(() => ({ souris: document.pointerLockElement?.id ?? null, plein: !document.querySelector('#visee-plein').hidden, temps: document.querySelector('#visee-temps').textContent, ecran: devicePixelRatio, focus: document.hasFocus() }));
  await p.keyboard.press('Escape');
  await pause(500);
  // Clavier : vraies touches, avec les noms de la disposition de Windows
  await p.evaluate(() => { document.querySelector('[data-banc=clavier]').click(); document.querySelector('#clavier-carte').scrollIntoView({ block: 'center' }); });
  await pause(2500);
  await p.click('#btn-clavier');
  for (const t of ['Escape', 'KeyW', 'KeyA', 'Space']) await p.keyboard.down(t);
  await pause(800);
  await p.screenshot({ path: `${sortie}/82-clavier.png` });
  for (const t of ['Escape', 'KeyW', 'KeyA', 'Space']) await p.keyboard.up(t);
  mesures.clavier = await p.evaluate(async () => ({ titre: document.querySelector('#clavier-titre').textContent, disposition: (await navigator.keyboard?.getLayoutMap?.())?.size ?? null }));
  // Manette : une fausse, la machine de la CI n'en a pas
  await p.evaluate(() => {
    document.querySelector('[data-banc=manette]').click(); document.querySelector('#manette-carte').scrollIntoView({ block: 'center' });
    const m = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, connected: true, axes: [0.12, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [m] });
    dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: m }));
  });
  await pause(6000);
  await p.screenshot({ path: `${sortie}/84-manette.png` });
  mesures.manette = await p.evaluate(() => ({ titre: document.querySelector('#manette-titre').textContent, texte: document.querySelector('#manette-texte').textContent, vue: !!document.querySelector('#manette-zone canvas') }));
  await p.evaluate(() => Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [] }));
  // Micro : la machine d'essai n'en a pas, l'app doit le dire clairement (et ne pas rester bloquée sur une autorisation)
  await p.evaluate(() => { document.querySelector('[data-banc=micro]').click(); document.querySelector('#micro-carte').scrollIntoView({ block: 'center' }); });
  await p.click('#btn-micro');
  await pause(3000);
  await p.screenshot({ path: `${sortie}/85-micro.png` });
  mesures.micro = await p.evaluate(() => document.querySelector('#micro-titre').textContent);
  // Casque : une réponse
  await p.evaluate(() => { document.querySelector('[data-banc=casque]').click(); document.querySelector('#ecoute-carte').scrollIntoView({ block: 'center' }); });
  await p.click('#btn-ecoute');
  await pause(4000);
  await p.screenshot({ path: `${sortie}/83-casque.png` });
  mesures.casque = await p.evaluate(() => document.querySelector('#ecoute-titre').textContent);
  // Disque analysé en entier, puis un dossier ouvert dans la vue 3D
  await p.evaluate(() => document.querySelector('button[data-page="nettoyage"]').click());
  await jusqua('Disques', () => p.evaluate(() => !!document.querySelector('[data-place]')), 40000);
  let depart = Date.now();
  await p.evaluate(() => document.querySelector('[data-place]').click());
  await jusqua('Analyse du disque', () => p.evaluate(() => !!document.querySelector('.pl-ligne')), 90000);
  mesures.place = { ms: Date.now() - depart, total: await p.evaluate(() => document.querySelector('#pl-total').textContent), lignes: await p.evaluate(() => [...document.querySelectorAll('.pl-ligne')].slice(0, 6).map((l) => l.innerText.replace(/\s+/g, ' '))) };
  await pause(5000);
  await p.screenshot({ path: `${sortie}/86-place.png` });
  await p.evaluate(() => document.querySelector('.pl-ligne:not(:disabled)').click());
  await pause(4000);
  await p.screenshot({ path: `${sortie}/87-place-dossier.png` });
  mesures.place.dossier = await p.evaluate(() => document.querySelector('#pl-chemin').textContent);
  await p.evaluate(() => document.querySelector('#pl-fermer').click());
  // Endurance : quelques secondes, puis arrêt à la main
  await p.evaluate(() => { document.querySelector('button[data-page="benchmark"]').click(); document.querySelector('#btn-endurance').click(); });
  await pause(14000);
  await p.screenshot({ path: `${sortie}/88-endurance.png` });
  await p.evaluate(() => document.querySelector('#en-stop').click());
  await jusqua('Arrêt du test d\'endurance', () => p.evaluate(() => document.querySelector('#endurance').classList.contains('fini')), 40000);
  mesures.endurance = await p.evaluate(() => ({ titre: document.querySelector('#en-titre').textContent, cpu: document.querySelector('#en-v-cpu').getAttribute('d')?.slice(0, 80) }));
  await p.evaluate(() => document.querySelector('#en-stop').click());
  await peser('après les tests');
  // Téléphone : activé par l'interrupteur, page et mesures lues comme le ferait un téléphone, puis coupé
  await p.evaluate(() => { document.querySelector('button[data-page="reglages"]').click(); document.querySelector('#telephone-actif').click(); });
  await jusqua('QR code du téléphone', () => p.evaluate(() => !document.querySelector('#telephone').hidden), 20000);
  await pause(1500);
  await p.screenshot({ path: `${sortie}/89-telephone.png` });
  const adresse = await p.evaluate(() => document.querySelector('#tel-adresse').textContent), voir = (u) => fetch(u, { signal: AbortSignal.timeout(8000) }).then(async (r) => [r.status, await r.text()], (e) => [0, String(e.cause || e)]);
  const [page, lu, sansCle] = [await voir(adresse), await voir(`${adresse}etat`), await voir(new URL('/etat', adresse))];
  mesures.telephone = { page: [page[0], page[1].length], lu: [lu[0], lu[1].slice(0, 160)], sansCle };
  await p.evaluate(() => { document.querySelector('#tel-fermer').click(); document.querySelector('#telephone-actif').click(); });
  await pause(3000);
  mesures.telephone.coupe = (await voir(adresse))[0] === 0;
  if (page[0] !== 200 || lu[0] !== 200 || sansCle[0] !== 404 || !mesures.telephone.coupe) throw new Error(`Téléphone : ${JSON.stringify(mesures.telephone)}`);
  // Diagnostic : copié pour de vrai, relu dans le presse-papiers de Windows
  await p.evaluate(() => document.querySelector('#btn-diagnostic').click());
  await pause(7000);
  mesures.diagnostic = execFileSync('powershell', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw'], { encoding: 'utf8' }).slice(0, 5000);
  if (!mesures.diagnostic.includes('## Interface') || mesures.diagnostic.includes('Suivi indisponible')) throw new Error(`Diagnostic : ${mesures.diagnostic.slice(0, 200)} / ${await p.evaluate(() => document.querySelector('#toast').textContent)}`);
  // Tableau de bord du deuxième écran, ici par-dessus l'app
  await p.evaluate(() => window.__TAURI__.core.invoke('moniteur_ouvrir'));
  const m = await jusqua('Deuxième écran', trouver('moniteur.html'), 20000);
  suivre(m, 'moniteur');
  await pause(4000);
  await m.screenshot({ path: `${sortie}/90-deuxieme-ecran.png` });
  mesures.moniteur = await m.evaluate(async () => ({ taille: [innerWidth, innerHeight], vitrine: document.body.className, toile: !!document.querySelector('#vitrine canvas')?.width, lu: await window.__TAURI__.core.invoke('moniteur_lire') }));
  await m.evaluate(() => { document.querySelector('#fermer').click(); });
  await jusqua('Fermeture du deuxième écran', async () => !(await trouver('moniteur.html')()), 10000);
  // Test de l'écran : ouvert sur l'écran principal par son nom Windows, fréquence mesurée
  const ouvert = await p.evaluate(async () => { const c = window.__TAURI__.core, e = (await c.invoke('ecrans_liste'))[0]; return e && c.invoke('essai_ecran_ouvrir', { id: e.id, nom: e.nom, hz: e.hz, max: e.hz }); });
  if (ouvert) {
    const t = await jusqua('Test de l\'écran', trouver('essai-ecran.html'), 20000);
    suivre(t, 'essai-ecran');
    await pause(6000);
    await t.screenshot({ path: `${sortie}/91-test-ecran.png` });
    mesures.essai_ecran = await t.evaluate(() => ({ taille: [innerWidth, innerHeight], ecran: [screen.width, screen.height], titre: document.querySelector('#titre').textContent }));
    await t.evaluate(() => { document.querySelector('#fermer').click(); });
    await jusqua('Fermeture du test de l\'écran', async () => !(await trouver('essai-ecran.html')()), 10000);
  } else mesures.essai_ecran = 'écran introuvable';
  // Une vraie partie : un faux jeu est détecté, mesuré, puis plante. Ctrl + Maj + F9 affiche et cache le compteur
  const jeu = `${tmpdir()}\\FauxJeu.exe`;
  execFileSync('rustc', ['-O', '--edition', '2021', fileURLToPath(new URL('./faux-jeu.rs', import.meta.url)), '-o', jeu], { stdio: 'inherit' });
  // Sans la fenêtre « le programme a cessé de fonctionner », qui attendrait un clic
  ps(`New-Item -Force 'HKCU:\\Software\\Microsoft\\Windows\\Windows Error Reporting' | Set-ItemProperty -Name DontShowUI -Value 1`);
  const plan = () => ps('powercfg /getactivescheme'), planAvant = plan();
  const touche = () => ps(`Add-Type -Name T -Namespace E -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte a, byte b, uint c, UIntPtr d);'
foreach ($e in 0, 2) { foreach ($k in 0x11, 0x10, 0x78) { [E.T]::keybd_event($k, 0, $e, [UIntPtr]::Zero) }; Start-Sleep -Milliseconds 80 }`);
  await p.evaluate(async () => { const c = window.__TAURI__.core; await c.invoke('profils_set', { profils: [...await c.invoke('profils_get'), { nom: 'Faux jeu', exes: ['FauxJeu.exe'], actif: true, boost: true, priorite_haute: true, gpu_perf: false, resolution: null, oc: false, compte_steam: null, chemin: null }] }); });
  const enJeu = () => p.evaluate(async () => (await window.__TAURI__.core.invoke('etat_app')).jeu);
  // detached : sinon Node met le jeu dans un groupe où Windows ne note pas les plantages (DIE_ON_UNHANDLED_EXCEPTION)
  const lance = spawn(jeu, ['60'], { stdio: 'ignore', detached: true });
  // Comme un jeu ouvert par un programme ralenti : le Boost doit le voir
  setPriority(lance.pid, constants.priority.PRIORITY_BELOW_NORMAL);
  mesures.partie = { detecte: await jusqua('Jeu détecté', enJeu, 20000), planAvant, priorite: getPriority(lance.pid) };
  if (mesures.partie.priorite >= 0 || !mesures.partie.detecte?.actions?.some((a) => a.includes('priorité basse'))) erreurs.push(`jeu resté en priorité basse (${mesures.partie.priorite})`);
  mesures.partie.fps = await jusqua('FPS en direct', async () => (await enJeu())?.fps, 20000);
  mesures.partie.plan = plan();
  touche();
  const compteur = await jusqua('Compteur affiché par Ctrl + Maj + F9', trouver('overlay.html'), 10000);
  suivre(compteur, 'compteur');
  await pause(5000);
  mesures.partie.compteur = await compteur.evaluate(() => document.body.innerText.trim());
  ecran('92-compteur-en-jeu');
  touche();
  await jusqua('Compteur caché par Ctrl + Maj + F9', async () => !(await trouver('overlay.html')()), 10000);
  // Une trentaine de clics dans le jeu pendant le relevé de réactivité
  ps(`Add-Type -Name S -Namespace E -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr i);'
[void][E.S]::SetCursorPos(460, 310); foreach ($i in 1..36) { [E.S]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [E.S]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 360 }`);
  // La réactivité, relevée brute de trois façons : dit si c'est la machine de la CI ou notre façon de lancer l'outil
  const pmExe = fileURLToPath(new URL('../resources/PresentMon.exe', import.meta.url)), duree = ['--terminate_after_timed', '--timed', '3'];
  mesures.partie.brut = {};
  for (const [nom, options, ms] of [['app', ['--v2_metrics', ...duree], 15000], ['app sans affichage', ['--v2_metrics', '--no_track_display', ...duree], 15000], ['avec affichage', ['--no_track_gpu', '--no_track_input', ...duree], 15000], ['sans affichage', ['--no_track_gpu', '--no_track_input', '--no_track_display', ...duree], 15000]]) {
    const r = spawnSync(pmExe, ['--process_name', 'FauxJeu.exe', '--output_stdout', '--no_console_stats', '--session_name', 'FPSCagouleEssai2', '--stop_existing_session', ...options], { encoding: 'utf8', timeout: ms });
    const l = (r.stdout || '').split(/\r?\n/).filter(Boolean);
    mesures.partie.brut[nom] = { code: r.status, lignes: l.length, entete: l[0] ?? null, exemples: l.slice(-2), erreur: (r.stderr || '').slice(0, 300) };
  }
  const vrai = await jusqua('Bilan après le plantage', trouver('bilan.html'), 70000);
  suivre(vrai, 'vrai bilan');
  await pause(2500);
  ecran('93-bilan-plantage');
  mesures.partie.bilan = await vrai.evaluate(() => document.body.innerText.trim().replace(/\s*\n\s*/g, ' | '));
  mesures.partie.code = lance.exitCode;
  const { courbe, ...session } = await p.evaluate(async () => (await window.__TAURI__.core.invoke('sessions')).at(-1));
  Object.assign(mesures.partie, { session, points: courbe?.length, planApres: plan() });
  if (!session.pilotes?.pilotes?.length) erreurs.push('pilotes pas relevés pendant la partie');
  if (session.jeu !== 'Faux jeu' || !(session.moyenne > 30) || !session.plantage?.module || mesures.partie.planApres !== planAvant) erreurs.push('partie mal mesurée ou plan d\'alimentation pas remis (voir mesures.partie)');
  await p.evaluate(async () => { const c = window.__TAURI__.core; await c.invoke('profils_set', { profils: (await c.invoke('profils_get')).filter((x) => x.nom !== 'Faux jeu') }); });
  // Quand Windows note-t-il le plantage, avec et sans ses rapports d'erreurs ?
  const note = (coupes) => ps(`$c = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\Windows Error Reporting'; Set-ItemProperty $c -Name Disabled -Value ${coupes}
$d = Get-Date; Start-Process -Wait '${jeu}' -ArgumentList 1; $f = Get-Date
for ($i = 0; $i -lt 24; $i++) { $e = Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Error'; StartTime = $d } -ErrorAction SilentlyContinue | Select-Object -First 1; if ($e) { break }; Start-Sleep -Milliseconds 500 }
if ($e) { 'noté, lu ' + [math]::Round(((Get-Date) - $f).TotalSeconds, 1) + ' s après la fin' } else { 'jamais noté' }`);
  mesures.partie.journal = { normal: note(0), rapportsCoupes: note(1) };
  ps(`Remove-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\Windows Error Reporting' -Name Disabled`);
  // Qui utilise la connexion : relevé réel pendant que rien de spécial ne tourne, il doit au moins répondre
  // La forme des vraies réponses (noms et types, aucune valeur), pour vérifier que les données du banc leur ressemblent
  mesures.formes = await p.evaluate(async (noms) => {
    const forme = (v, n = 0) => (v === null ? 'null' : Array.isArray(v) ? (v.length ? [n > 5 ? '…' : forme(v.at(-1), n + 1)] : []) : typeof v === 'object' ? (n > 5 ? '…' : Object.fromEntries(Object.entries(v).slice(0, 60).map(([k, x]) => [k, forme(x, n + 1)]))) : typeof v);
    return Object.fromEntries(await Promise.all(noms.map(async (c) => [c, await window.__TAURI__.core.invoke(c).then(forme, (e) => `raté : ${String(e).slice(0, 80)}`)])));
  }, ['analyser', 'etat_app', 'bios_infos', 'jeux_installes', 'jeux_cartes', 'carte_graphique', 'dns_etat', 'tweaks_liste', 'astuces_lire', 'changements', 'espace_disques', 'disques_rapides', 'nettoyage_analyser', 'nettoyage_dernier', 'applis_windows', 'diagnostic_moteur', 'jeux_configs', 'benchmarks', 'oc_etat', 'memoire_programmes', 'processeur', 'programmes_liste', 'demarrage_liste', 'plantages_lire', 'demarrage_durees', 'profils_get', 'reseau_programmes', 'reglages_get', 'sessions', 'sante_pc', 'pc_direct', 'endurance_lire', 'reparer_etat', 'pret_a_jouer', 'moniteur_lire', 'conso', 'ecrans_liste', 'couleurs_get', 'reseau_ping', 'reseau_cartes', 'peripheriques', 'usb_lire', 'maj_verifier']);
  mesures.reseau = await p.evaluate(() => window.__TAURI__.core.invoke('reseau_programmes'));
  // Ça tourne chez moi ? : vraie recherche Steam, vrai verdict
  await p.evaluate(() => { document.querySelector('button[data-page="jeux"]').click(); document.querySelector('#btn-tourne').click(); const c = document.querySelector('#to-cherche'); c.value = 'cyberpunk 2077'; c.dispatchEvent(new Event('input')); });
  await jusqua('Jeux trouvés sur Steam', () => p.evaluate(() => document.querySelector('.to-jeu')), 25000);
  await p.evaluate(() => document.querySelector('.to-jeu').click());
  await jusqua('Verdict', () => p.evaluate(() => !document.querySelector('#to-resultat').hidden), 25000);
  await pause(1500);
  await p.screenshot({ path: `${sortie}/95-ca-tourne.png` });
  mesures.tourne = await p.evaluate(() => { const t = document.querySelector('#to-resultat').innerText.replace(/\n+/g, ' | '); document.querySelector('#to-fermer').click(); return t; });
  // Extinction : un vrai téléchargement mesuré, puis le compte à rebours annulé, puis « Éteindre maintenant » (simulé en essai)
  const ext = (nom, args) => p.evaluate((n, a) => window.__TAURI__.core.invoke(n, a), nom, args);
  await ext('extinction_programmer', { quand: 'telechargement', minutes: 0 });
  ps(`$ProgressPreference = 'SilentlyContinue'; $t = [Diagnostics.Stopwatch]::StartNew(); while ($t.Elapsed.TotalSeconds -lt 26) { Invoke-WebRequest -UseBasicParsing 'https://nodejs.org/dist/v20.18.0/node-v20.18.0-x64.msi' -OutFile "$env:TEMP\\essai.msi" }`);
  mesures.extinction = { telechargement: await ext('extinction_etat') };
  await ext('extinction_programmer', { quand: 'minutes', minutes: 1 });
  await jusqua('Compte à rebours', () => p.evaluate(() => document.querySelector('#extinction').classList.contains('compte') && !document.querySelector('#extinction').hidden), 15000);
  await pause(2500);
  await p.screenshot({ path: `${sortie}/94-extinction.png` });
  await p.evaluate(() => document.querySelector('#ex-annuler').click());
  await pause(1500);
  mesures.extinction.annulee = (await ext('extinction_etat')) === null;
  await p.evaluate(() => window.__TAURI__.event.listen('extinction_essai', () => { window.eteint = true; }));
  await ext('extinction_programmer', { quand: 'minutes', minutes: 1 });
  await pause(3000);
  await ext('extinction_maintenant');
  mesures.extinction.eteint = !!await jusqua('Extinction', () => p.evaluate(() => window.eteint), 10000);
  await p.evaluate(() => document.querySelector('#ex-fermer').click());
  if (!mesures.extinction.annulee || !mesures.extinction.telechargement?.recu) erreurs.push(`extinction : ${JSON.stringify(mesures.extinction)}`);
  mesures.messages = await p.evaluate(() => [...document.querySelectorAll('.toast, #toast')].map((t) => t.textContent.trim()).filter(Boolean));
  await jusqua('Fermeture du bilan', async () => !(await trouver('bilan.html')()), 30000);
  ecran('99-ecran');
  mesures.fenetre_ouverte = poids(10);
  // Température du processeur : HWiNFO vraiment installé, réglé et lu (la machine de test n'a pas de capteur : null est normal)
  const avantCapteurs = Date.now();
  mesures.capteurs = await p.evaluate(() => window.__TAURI__.core.invoke('capteurs_activer').then((t) => ({ t }), (e) => ({ erreur: String(e) })));
  mesures.capteurs.ms = Date.now() - avantCapteurs;
  mesures.capteurs.plus = await p.evaluate(() => window.__TAURI__.core.invoke('pc_direct').then((d) => d.detail?.plus ?? null, String));
  mesures.capteurs.noms = await p.evaluate(() => window.__TAURI__.core.invoke('diagnostic_moteur').then((d) => d.capteurs, String));
  mesures.capteurs.processus = Number(ps('@(Get-Process HWiNFO64 -ErrorAction SilentlyContinue).Count'));
  ecran('96-capteurs');
  await p.evaluate(() => window.__TAURI__.core.invoke('capteurs_couper'));
  mesures.capteurs.apres = Number(ps('@(Get-Process HWiNFO64 -ErrorAction SilentlyContinue).Count'));
  mesures.capteurs.pilote = ps("@(driverquery /fo csv | Select-String hwinfo).Count; (sc.exe query type= driver bufsize= 200000 | Select-String hwinfo) -join ' | '");
  if (mesures.capteurs.erreur || mesures.capteurs.processus !== 1 || mesures.capteurs.apres !== 0 || /RUNNING/.test(mesures.capteurs.pilote) || /SERVICE_NAME: HWiNFO/i.test(mesures.capteurs.pilote)) erreurs.push(`capteurs : ${JSON.stringify(mesures.capteurs)}`);
  // Changer l'image d'un jeu : la vraie fenêtre « Ouvrir » de Windows doit paraître
  await p.evaluate(() => { document.querySelector('button[data-page="jeux"]').click(); });
  await jusqua('Fiche d\'un jeu', () => p.evaluate(() => { const b = document.querySelector('[data-reglages]'); b?.click(); return !document.querySelector('#fenetre-jeu').hidden; }), 15000);
  await p.evaluate(() => { document.querySelector('#fenetre-jeu [data-image-changer]').click(); });
  mesures.image = JSON.parse(ps(`Add-Type -Name I -Namespace W -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t); [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string l); [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int i); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'
$z = [IntPtr]::Zero; $f = $z; $e = $z
foreach ($i in 1..40) { $f = [W.I]::FindWindow('#32770', 'Choisis une image'); if ($f -ne $z) { break }; Start-Sleep -Milliseconds 500 }
if ($f -ne $z) {
  Start-Sleep 2; $e = $f
  foreach ($c in 'ComboBoxEx32', 'ComboBox', 'Edit') { $e = [W.I]::FindWindowEx($e, $z, $c, [NullString]::Value); if ($e -eq $z) { break } }
  if ($e -ne $z) { [void][W.I]::SendMessage($e, 12, $z, '${fileURLToPath(new URL('../src-tauri/icons/icon.png', import.meta.url))}'); Start-Sleep 1; [void][W.I]::PostMessage([W.I]::GetDlgItem($f, 1), 245, $z, $z) }
}
@{ fenetre = $f -ne $z; case = $e -ne $z } | ConvertTo-Json -Compress`));
  if (!mesures.image.fenetre) ecran('97-choix-image');
  await jusqua('Image du jeu changée', () => p.evaluate(() => !!document.querySelector('#fenetre-jeu [data-image-origine]')), 20000);
  ecran('97-image-changee');
  await p.evaluate(() => { document.querySelector('#fenetre-jeu [data-fermer]').click(); });
  await peser('à la fin');
  // Fenêtre fermée : l'app reste près de l'horloge et ne doit presque rien prendre
  ps(`(Get-Process -Id ${app.pid}).CloseMainWindow()`);
  await pause(15000);
  mesures.fenetre_fermee = poids(20);
  if (mesures.fenetre_fermee.mo > 60 || mesures.fenetre_fermee.cpu > 1) erreurs.push('trop lourde une fois fermée');
} catch (e) {
  erreurs.push(e.message);
  try { ecran('98-echec'); } catch {}
  // Les commandes lentes ou sans réponse disent où ça bloque
  mesures.commandes = await Promise.race([pause(5000), p?.evaluate(async () => { const { suivi } = await import('./diagnostic.js'); return { perdues: suivi.perdues(), lentes: suivi.lentes(), erreurs: suivi.erreurs }; })]).catch((x) => String(x)) ?? 'page sans réponse';
}
mesures.erreurs = erreurs;
// Attentes du fil principal de plus de 150 ms : [instant, attente, retard du témoin] en ms
try {
  mesures.blocages = readFileSync(`${process.env.APPDATA}/ch.lucas-chvnn.fps-cagoule/blocages.txt`, 'utf8').trim().split('\n').filter((l) => l && !l.startsWith('jalon')).map((l) => l.trim().split(' ').map(Number));
  // Étapes du lancement, en ms depuis le début du programme
  const jalons = readFileSync(`${process.env.APPDATA}/ch.lucas-chvnn.fps-cagoule/blocages.txt`, 'utf8').split('\n').filter((l) => l.startsWith('jalon')).map((l) => l.trim().split(' '));
  mesures.jalons = jalons.map(([, ms, ...nom]) => [nom.join(' '), Number(ms) - Number(jalons[0][1])]);
} catch (e) { mesures.blocages = String(e).slice(0, 120); }
// Deuxième et troisième lancements : ceux de tous les jours, quand le moteur de la fenêtre a déjà servi une fois
fini = true;
app.kill();
mesures.relances = [];
for (let i = 0; i < 2; i++) {
  try {
    await pause(4000);
    const { FPS_CAGOULE_ESSAI_BILAN, ...env } = process.env, encore = spawn(exe, [], { env: { ...env, FPS_CAGOULE_ESSAI_PORT: String(PORT), FPS_CAGOULE_ESSAI_BLOCAGES: '1' }, stdio: 'ignore' });
    await pause(16000);
    const l = readFileSync(`${process.env.APPDATA}/ch.lucas-chvnn.fps-cagoule/blocages.txt`, 'utf8').split('\n').filter((x) => x.startsWith('jalon')).map((x) => x.trim().split(' '));
    mesures.relances.push(Object.fromEntries(l.map(([, ms, ...nom]) => [nom.join(' '), Number(ms) - Number(l[0][1])])));
    encore.kill();
  } catch (e) { mesures.relances.push(String(e).slice(0, 120)); }
}
// Réduite, l'interface rend sa mémoire ; relancer l'app la rouvre sur la même page
try {
  await pause(4000);
  const { FPS_CAGOULE_ESSAI_BILAN, ...env } = process.env, options = { env: { ...env, FPS_CAGOULE_ESSAI_PORT: String(PORT), FPS_CAGOULE_ESSAI_REPOS: '5' }, stdio: 'ignore' };
  const seule = spawn(exe, [], options), adresse = { browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null };
  const ouvrir = async () => { const n = await puppeteer.connect(adresse), q = (await n.pages()).find((x) => /^https?:\/\/tauri\.localhost\/(index\.html)?([?#]|$)/.test(x.url())); if (!q) n.disconnect(); return q && (await q.evaluate(() => !!document.querySelector('#splash.fini') || !document.querySelector('#splash'))) ? q : null; };
  const lire = () => JSON.parse(ps(`$t = Get-CimInstance Win32_Process; $i = @(${seule.pid}); do { $n = $i.Count; $i = @($i + ($t | Where-Object { $i -contains $_.ParentProcessId } | ForEach-Object ProcessId) | Select-Object -Unique) } while ($i.Count -gt $n); $p = Get-Process -Id $i -ErrorAction SilentlyContinue; @{ mo = [math]::Round(($p | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB, 1); processus = @($p).Count; interface = @($p | Where-Object ProcessName -eq 'msedgewebview2').Count } | ConvertTo-Json -Compress`));
  const q = await jusqua('Interface à libérer', ouvrir);
  await pause(9000);
  // Les fenêtres d'accueil (assistant, nouveautés) sont une question en cours : elles retiennent l'interface
  await q.evaluate(() => { document.querySelector('button[data-page="ecrans"]').click(); document.querySelectorAll('[role="dialog"]').forEach((d) => { (d.closest('.fenetre') || d).hidden = true; }); });
  await pause(3000);
  const avant = lire();
  ps(`Add-Type -Name F -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);'; [W.F]::ShowWindow((Get-Process -Id ${seule.pid}).MainWindowHandle, 6)`);
  let apres = null;
  await jusqua('Interface libérée', async () => (apres = lire()).interface === 0, 60000).catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify(apres)}`); });
  spawn(exe, [], options);
  const r = await jusqua('Interface rouverte', ouvrir);
  await pause(2500);
  mesures.repos = { avant, apres, page: await r.evaluate(() => document.querySelector('.page.actif').id) };
  if (!avant.interface) erreurs.push('repos : interface jamais vue');
  if (mesures.repos.page !== 'page-ecrans') erreurs.push(`rouverte sur ${mesures.repos.page}`);
  seule.kill();
} catch (e) { mesures.repos = String(e).slice(0, 300); erreurs.push(`repos : ${mesures.repos}`); }
writeFileSync(`${sortie}/essai.json`, JSON.stringify(mesures, null, 1));
console.log(JSON.stringify(mesures, null, 1));
process.exit(erreurs.length ? 1 : 0);
