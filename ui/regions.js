// Grandes régions de serveurs : où elles sont, et ce que vaut un ping. Le ping est mesuré vers les centres de données d'Amazon.

export const REGIONS = [
  ['eu-central-1', 'Francfort', 50.1, 8.7], ['eu-west-3', 'Paris', 48.9, 2.4], ['eu-west-2', 'Londres', 51.5, -0.1], ['eu-west-1', 'Dublin', 53.3, -6.3],
  ['eu-south-2', 'Espagne', 41.6, -0.9], ['eu-south-1', 'Milan', 45.5, 9.2], ['eu-north-1', 'Stockholm', 59.3, 18.1], ['me-central-1', 'Dubaï', 25.2, 55.3],
  ['us-east-1', 'Est des États-Unis', 38.9, -77.4], ['us-west-2', 'Ouest des États-Unis', 45.8, -119.7], ['sa-east-1', 'Brésil', -23.5, -46.6], ['af-south-1', 'Afrique du Sud', -33.9, 18.4],
  ['ap-south-1', 'Inde', 19.1, 72.9], ['ap-southeast-1', 'Singapour', 1.35, 103.8], ['ap-northeast-1', 'Tokyo', 35.7, 139.7], ['ap-southeast-2', 'Sydney', -33.9, 151.2],
].map(([id, nom, lat, lon]) => ({ id, nom, lat, lon }));

// Position approchée d'après le fuseau horaire de Windows : rien n'est demandé à personne
const FUSEAUX = {
  'Europe/Zurich': [46.8, 8.2], 'Europe/Paris': [47, 2.4], 'Europe/Brussels': [50.8, 4.4], 'Europe/Luxembourg': [49.6, 6.1], 'Europe/Berlin': [51, 10], 'Europe/Rome': [42.5, 12.5],
  'Europe/Madrid': [40.4, -3.7], 'Europe/Lisbon': [38.7, -9.1], 'Europe/London': [52, -1], 'Europe/Amsterdam': [52.3, 4.9], 'Europe/Vienna': [48, 14], 'Africa/Casablanca': [33.6, -7.6],
  'Africa/Algiers': [36.7, 3], 'Africa/Tunis': [36.8, 10.2], 'America/Toronto': [45.5, -73.6], 'America/Montreal': [45.5, -73.6], 'Indian/Reunion': [-21.1, 55.5], 'America/Guadeloupe': [16.2, -61.5], 'America/Martinique': [14.6, -61],
};

export const jugerPing = (ms) =>
  ms == null ? { mot: 'Pas de réponse', classe: 'rien' } : ms <= 40 ? { mot: 'Parfait', classe: 'top' } : ms <= 80 ? { mot: 'Bien', classe: 'bien' } : ms <= 130 ? { mot: 'Ça se sent', classe: 'moyen' } : { mot: 'Trop loin', classe: 'loin' };

/** `mesures` : [{ id, ms }] → régions de la plus proche à la plus lointaine, celles sans réponse à la fin */
export function classerRegions(mesures) {
  const ms = new Map(mesures.map((m) => [m.id, m.ms]));
  return REGIONS.map((r) => ({ ...r, ms: ms.get(r.id) ?? null, ...jugerPing(ms.get(r.id)) })).sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity) || 0);
}

/** Point de départ sur le globe : le fuseau horaire, sinon la région qui répond le plus vite */
export function depart(fuseau, classees) {
  const f = FUSEAUX[fuseau];
  if (f) return { lat: f[0], lon: f[1] };
  const r = classees?.find((x) => x.ms != null) ?? REGIONS[0];
  return { lat: r.lat, lon: r.lon };
}
