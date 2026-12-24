// Qualité d'une connexion Wi-Fi (sans affichage) : la bande, et ce qui la ferait progresser.

/** Débit affiché par Windows, en Mbit/s */
const mbps = (v) => { const m = /^([\d.,]+)\s*([GMK])bps/i.exec(v || ''); return m ? Number(m[1].replace(',', '.')) * { G: 1000, M: 1, K: 0.001 }[m[2].toUpperCase()] : 0; };

/** « 2,4 GHz », « 5 GHz », « 6 GHz » ou null. Les canaux 1 à 14 existent aussi à 6 GHz : seul le débit les distingue (574 Mbit/s au plus à 2,4 GHz) */
export function bande(c) {
  if (!c.wifi || !c.canal) return null;
  if (c.canal <= 14) return mbps(c.vitesse) > 600 ? '6 GHz' : '2,4 GHz';
  return c.canal >= 32 && c.canal <= 177 && [0, 1].includes(c.canal % 4) && (c.canal <= 64 || c.canal >= 100) ? '5 GHz' : '6 GHz';
}
export const signal = (dbm) => (dbm == null ? '' : dbm >= -55 ? 'très bon signal' : dbm >= -67 ? 'bon signal' : dbm >= -75 ? 'signal faible' : 'signal très faible');

/** Le conseil le plus utile pour cette carte Wi-Fi */
export function conseilWifi(c) {
  if (bande(c) === '2,4 GHz') return 'Ton Wi-Fi passe par les 2,4 GHz, la bande la plus encombrée. Choisis le réseau 5 GHz de ta box : bien moins de pics de ping.';
  if (c.signal != null && c.signal < -67) return 'Ton Wi-Fi capte mal ici : rapproche-toi de la box, ou tire un câble.';
  return 'Tu joues en Wi-Fi : un câble Ethernet supprime la plupart des pics de ping, plus que n\'importe quel réglage.';
}
