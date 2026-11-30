// r6-api : stats des joueurs de Rainbow Six pour FPS Cagoule, via l'API d'Arenyze (clé d'API gardée ici :
// les utilisateurs de l'app n'ont rien à configurer). Node 20, aucune dépendance.
//   GET /sante                                   { ok, cle }
//   GET /v1/stats?joueurs=profil:pseudo,…        { profil: stats | null }   (20 joueurs au plus, cache 6 h)
//   GET /v1/chercher?pseudo=…                    [[profil, pseudo]]
//   GET /v1/saisons?profil=…                     [stats de chaque saison vue, la plus récente d'abord]
//   GET /v1/sauvegarde?id=<64 hex>               { versions: [{ quand, donnees }] }  (la plus récente d'abord)
//   PUT /v1/sauvegarde?id=<64 hex>  (texte)      { ok, versions }
// Sauvegardes des réglages de l'app : chiffrées dans l'app avec le code de l'utilisateur, l'id est l'empreinte
// du code. Ici on ne garde que du base64 illisible : 10 versions par id, dans .data/sauvegardes/.
// Arenyze cherche par pseudo ; Ubisoft ne donne que la saison en cours, chaque saison vue est donc gardée dans
// .data/saisons.json. Variables : ARENYZE_CLE (clé d'API de r6.arenyze.com), PORT (3103 par défaut).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3103);
const DONNEES = path.join(__dirname, '.data');
const API = 'https://public-api.arenyze.com/r6/api';
const CLE = process.env.ARENYZE_CLE || '';
const DUREE_CACHE = 6 * 3600e3; // un appel par joueur et par partie environ : le quota gratuit est de 2 000 par mois
const RANG_MAX = 40;
const PROFIL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PSEUDO = /^[\w.\-]{2,32}$/;

fs.mkdirSync(DONNEES, { recursive: true });
const fichierSaisons = path.join(DONNEES, 'saisons.json');
let saisons = {};
try {
  saisons = JSON.parse(fs.readFileSync(fichierSaisons, 'utf8'));
} catch {}
let aSauver = false;
setInterval(() => {
  if (!aSauver) return;
  aSauver = false;
  fs.writeFileSync(fichierSaisons + '.tmp', JSON.stringify(saisons));
  fs.renameSync(fichierSaisons + '.tmp', fichierSaisons);
}, 30e3).unref();

// --- Arenyze ---
let pauseJusqua = 0; // après un 429 ou un 503 : on attend ce que demande Arenyze
let raisonPause = '';

// Premier chargement d'un joueur chez Arenyze : 503 le temps qu'ils le récupèrent, puis ça passe
async function profilArenyze(pseudo) {
  try {
    return await profilArenyzeUneFois(pseudo);
  } catch (e) {
    if (!/ 503$/.test(e.message)) throw e;
    await new Promise((r) => setTimeout(r, 4000));
    return profilArenyzeUneFois(pseudo);
  }
}

async function profilArenyzeUneFois(pseudo) {
  if (!CLE) throw new Error('Clé Arenyze non configurée');
  if (Date.now() < pauseJusqua) throw new Error(raisonPause || 'Arenyze en pause, réessaie plus tard');
  const r = await fetch(`${API}/v2/profile?nameOnPlatform=${encodeURIComponent(pseudo)}&platformType=uplay`, {
    headers: { 'api-key': CLE },
    // Le premier chargement d'un joueur chez Arenyze peut prendre plusieurs dizaines de secondes
    signal: AbortSignal.timeout(60e3),
  });
  if (r.status === 429) {
    pauseJusqua = Date.now() + (Number(r.headers.get('retry-after')) || 60) * 1000;
    raisonPause = 'Quota Arenyze atteint, réessaie plus tard';
    throw new Error(raisonPause);
  }
  if (r.status === 404) return null;
  if (!r.ok) {
    // Arenyze saturé côté Ubisoft (STATS_UPSTREAM_THROTTLED) : on attend ce qu'il demande avant de le relancer
    const corps = await r.json().catch(() => ({}));
    if (corps.retryAfter) {
      pauseJusqua = Math.max(pauseJusqua, Date.now() + Number(corps.retryAfter) * 1000);
      raisonPause = 'Arenyze surchargé, réessaie dans un instant';
    }
    throw new Error(`Arenyze répond ${r.status}`);
  }
  return r.json();
}

// --- Stats ---
// Rang d'après les points : 100 points par division, Cuivre 5 à 1 000 ; Champion à 4 500 (en 5 divisions depuis le
// Ranked 3.0, saison 42). Vérifié sur l'historique d'Arenyze (Diamant 4 = 4 100 à 4 199, Émeraude 1 = 3 900 à 3 999).
function rangDesPoints(rp, saison) {
  if (!rp || rp < 1000) return 0;
  return Math.min(saison >= 42 ? RANG_MAX : 36, Math.floor((rp - 1000) / 100) + 1);
}

// Tableaux de la saison en cours (format full_profiles d'Ubisoft, tel que renvoyé par Arenyze)
function lireRangs(v) {
  const out = {}, rapide = {};
  for (const famille of v?.platform_families_full_profiles || []) {
    for (const t of famille.board_ids_full_profiles || []) {
      if (t.board_id !== 'ranked' && t.board_id !== 'standard') continue;
      for (const fp of t.full_profiles || []) {
        const id = String(fp.profile?.id || famille.profile_id || '').toLowerCase();
        if (!id) continue;
        const st = fp.season_statistics || {}, mo = st.match_outcomes || {}, p = fp.profile || {};
        const s = {
          rang: Math.min(RANG_MAX, p.rank || 0), points: p.rank_points || 0, pic_saison: Math.min(RANG_MAX, p.max_rank || 0),
          pic_general: 0, niveau: null, kills: st.kills || 0, morts: st.deaths || 0, victoires: mo.wins || 0, defaites: mo.losses || 0,
          abandons: mo.abandons || 0, classe: t.board_id === 'ranked', saison: fp.season_id || p.season_id || 0,
        };
        (t.board_id === 'ranked' ? out : rapide)[id] = s;
      }
    }
  }
  // Aucune partie classée cette saison : KD et victoires de la partie rapide
  for (const [id, r] of Object.entries(rapide)) {
    const s = (out[id] ||= { ...r });
    if (!(s.victoires + s.defaites + s.abandons)) Object.assign(s, { kills: r.kills, morts: r.morts, victoires: r.victoires, defaites: r.defaites, abandons: r.abandons, classe: false });
  }
  return out;
}

// Saisons classées passées (segments d'Arenyze) : rang et pic d'après les points de chaque saison
function lireSaisons(v) {
  const out = {};
  for (const seg of v?.seasons?.data?.segments || []) {
    const a = seg.attributes || {}, st = seg.stats || {};
    if (seg.type !== 'season' || a.gamemode !== 'pvp_ranked' || !a.season) continue;
    const n = (k) => Number(st[k]?.value) || 0;
    const joues = n('matchesPlayed');
    out[a.season] = {
      rang: rangDesPoints(n('rankPoints'), a.season), points: n('rankPoints'), pic_saison: rangDesPoints(n('maxRankPoints'), a.season), pic_general: 0,
      niveau: null, kills: n('kills'), morts: n('deaths'), victoires: n('matchesWon'), defaites: n('matchesLost'),
      abandons: Math.max(0, joues - n('matchesWon') - n('matchesLost')), classe: true, saison: a.season,
    };
  }
  return out;
}

const cache = new Map(); // profil → { quand, stats | null }

// Stats d'un profil Arenyze : rang de la saison (classé, sinon partie rapide) et niveau
function depuisProfil(v, profil) {
  const rangs = lireRangs(v?.stats);
  const s = rangs[profil] || Object.values(rangs)[0] || null;
  if (s && Number(v?.account?.level)) s.niveau = Number(v.account.level);
  // Saisons passées d'Arenyze (la saison en cours vient des tableaux, plus à jour)
  const passees = lireSaisons(v);
  if (Object.keys(passees).length) {
    saisons[profil] = { ...(saisons[profil] || {}), ...passees };
    aSauver = true;
  }
  return s;
}

// Joueurs qu'Arenyze n'a pas pu charger (surchargé…) : retentés en arrière-plan, 4 par minute
const enAttente = new Map(); // profil → pseudo

async function charger(profil, pseudo) {
  const v = await profilArenyze(pseudo);
  const s = v ? depuisProfil(v, profil) : null;
  if (s && s.saison) {
    (saisons[profil] ||= {})[s.saison] = s;
    aSauver = true;
  }
  cache.set(profil, { quand: Date.now(), stats: s });
  enAttente.delete(profil);
}

setInterval(async () => {
  if (Date.now() < pauseJusqua) return;
  for (const [profil, pseudo] of [...enAttente].slice(0, 4)) {
    try {
      await charger(profil, pseudo);
    } catch {
      if (Date.now() < pauseJusqua) return;
    }
  }
}, 60e3).unref();

async function stats(joueurs) {
  // 4 à la fois (Arenyze limite à 40 appels par minute, et un premier chargement est lent) ; un échec ne bloque
  // pas les autres : le joueur part en file d'attente et la réponse contient ceux qui sont prêts
  const aCharger = joueurs.filter(([profil]) => !(cache.get(profil)?.quand > Date.now() - DUREE_CACHE));
  for (let i = 0; i < aCharger.length; i += 4) {
    if (Date.now() < pauseJusqua) {
      aCharger.slice(i).forEach(([p, n]) => enAttente.set(p, n));
      break;
    }
    const lot = aCharger.slice(i, i + 4);
    const res = await Promise.allSettled(lot.map(([p, n]) => charger(p, n)));
    res.forEach((r, k) => r.status === 'rejected' && enAttente.set(lot[k][0], lot[k][1]));
  }
  // Joueurs non chargés (Arenyze en échec) : absents de la réponse, pas « null » (null = aucune stat chez Ubisoft)
  const out = {};
  for (const [p] of joueurs) {
    if (!cache.has(p)) continue;
    const s = cache.get(p).stats;
    // Pic général : meilleur rang de toutes les saisons gardées
    out[p] = s ? { ...s, pic_general: Math.max(s.pic_saison, ...Object.values(saisons[p] || {}).map((x) => Math.max(x.pic_saison, x.rang))) } : null;
  }
  return out;
}

// --- Sauvegardes des réglages (opaques) ---
const SAUVEGARDES = path.join(DONNEES, 'sauvegardes');
fs.mkdirSync(SAUVEGARDES, { recursive: true });
const ID_SAUVEGARDE = /^[0-9a-f]{64}$/;
const BASE64 = /^[A-Za-z0-9+/=]+$/;
const TAILLE_MAX = 200_000;
const VERSIONS_MAX = 10;
const IDS_MAX = 5000;
const ecritures = new Map(); // ip -> dates des envois de la dernière heure

function lireSauvegarde(id) {
  try {
    return JSON.parse(fs.readFileSync(path.join(SAUVEGARDES, id + '.json'), 'utf8'));
  } catch {
    return [];
  }
}

function ecrireSauvegarde(id, ip, donnees) {
  const maintenant = Date.now();
  const l = (ecritures.get(ip) || []).filter((t) => t > maintenant - 3600e3);
  if (l.length >= 30) return [429, { erreur: 'Trop de sauvegardes, réessaie plus tard' }];
  l.push(maintenant);
  ecritures.set(ip, l);
  const fichier = path.join(SAUVEGARDES, id + '.json');
  if (!fs.existsSync(fichier) && fs.readdirSync(SAUVEGARDES).length >= IDS_MAX) return [507, { erreur: 'Serveur plein' }];
  const versions = lireSauvegarde(id);
  if (versions[0]?.donnees !== donnees) versions.unshift({ quand: maintenant, donnees });
  else versions[0].quand = maintenant;
  versions.length = Math.min(versions.length, VERSIONS_MAX);
  fs.writeFileSync(fichier + '.tmp', JSON.stringify(versions));
  fs.renameSync(fichier + '.tmp', fichier);
  return [200, { ok: true, versions: versions.length }];
}

function lireCorps(req) {
  return new Promise((ok, non) => {
    let t = '', trop = false;
    req.setEncoding('utf8');
    req.on('data', (m) => {
      if (trop) return;
      t += m;
      if (t.length > TAILLE_MAX) (trop = true), (t = '');
    });
    req.on('end', () => (trop ? non(new Error('trop gros')) : ok(t)));
    req.on('error', non);
  });
}

async function chercher(pseudo) {
  const v = await profilArenyze(pseudo);
  // Identifiant : au niveau de la famille de plateformes, sinon dans les profils du compte
  const compte = (v?.account?.profiles || []).find((p) => p.platformType === 'uplay');
  const id = String(v?.stats?.platform_families_full_profiles?.[0]?.profile_id || compte?.profileId || '').toLowerCase();
  if (!PROFIL.test(id)) return [];
  const s = depuisProfil(v, id);
  if (s) cache.set(id, { quand: Date.now(), stats: s });
  return [[id, compte?.nameOnPlatform || v.player?.nameOnPlatform || pseudo]];
}

// --- Limite : 60 demandes par minute et par adresse ---
const demandes = new Map();
function trop(ip) {
  const maintenant = Date.now();
  const l = (demandes.get(ip) || []).filter((t) => t > maintenant - 60e3);
  l.push(maintenant);
  demandes.set(ip, l);
  return l.length > 60;
}
setInterval(() => demandes.clear(), 10 * 60e3).unref();

function repondre(res, code, corps) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(corps));
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
    if (req.method !== 'GET' && !(req.method === 'PUT' && url.pathname === '/v1/sauvegarde')) return repondre(res, 405, { erreur: 'GET seulement' });
    if (url.pathname === '/sante') return repondre(res, 200, { ok: true, cle: !!CLE });
    if (trop(ip)) return repondre(res, 429, { erreur: 'Trop de demandes, réessaie dans une minute' });
    try {
      if (url.pathname === '/v1/sauvegarde') {
        const id = (url.searchParams.get('id') || '').toLowerCase();
        if (!ID_SAUVEGARDE.test(id)) return repondre(res, 400, { erreur: 'id invalide' });
        if (req.method === 'GET') return repondre(res, 200, { versions: lireSauvegarde(id) });
        let corps;
        try {
          corps = (await lireCorps(req)).trim();
        } catch {
          return repondre(res, 413, { erreur: 'Sauvegarde trop grosse' });
        }
        if (!corps || !BASE64.test(corps)) return repondre(res, 400, { erreur: 'Sauvegarde invalide' });
        return repondre(res, ...ecrireSauvegarde(id, ip, corps));
      }
      if (url.pathname === '/v1/stats') {
        // joueurs=profil:pseudo,… (le pseudo sert à interroger Arenyze, le profil à ranger les stats)
        const joueurs = (url.searchParams.get('joueurs') || '').split(',').map((x) => x.split(':')).filter(([p, n]) => PROFIL.test((p || '').toLowerCase()) && PSEUDO.test(n || '')).map(([p, n]) => [p.toLowerCase(), n]).slice(0, 20);
        return repondre(res, 200, await stats(joueurs));
      }
      // Réponse brute d'Arenyze, seulement depuis le serveur lui-même (pour suivre l'évolution de leur format)
      if (url.pathname === '/v1/brut' && !req.headers['x-forwarded-for']) {
        return repondre(res, 200, await profilArenyze((url.searchParams.get('pseudo') || '').slice(0, 32)));
      }
      if (url.pathname === '/v1/chercher') {
        const pseudo = (url.searchParams.get('pseudo') || '').trim().slice(0, 40);
        return repondre(res, 200, pseudo ? await chercher(pseudo) : []);
      }
      if (url.pathname === '/v1/saisons') {
        const p = (url.searchParams.get('profil') || '').toLowerCase();
        return repondre(res, 200, PROFIL.test(p) ? Object.values(saisons[p] || {}).sort((a, b) => b.saison - a.saison) : []);
      }
      repondre(res, 404, { erreur: 'Introuvable' });
    } catch (e) {
      console.error(new Date().toISOString(), url.pathname, e.message);
      repondre(res, 502, { erreur: e.message });
    }
  })
  .listen(PORT, '127.0.0.1', () => console.log(`r6-api sur 127.0.0.1:${PORT}`));
