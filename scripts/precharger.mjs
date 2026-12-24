// Liste dans index.html tous les modules dont app.js a besoin : WebView2 les demande d'un coup, au lieu de découvrir chaque
// import après avoir lu le fichier d'avant. `node scripts/precharger.mjs` après avoir ajouté un fichier (un test le rappelle).

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const UI = new URL('../ui/', import.meta.url), DEBUT = '  <!-- modules -->\n', FIN = '  <!-- /modules -->\n';

/** Modules importés par `entree`, du plus proche au plus profond, sans elle */
export function modules(entree = 'app.js') {
  const vus = new Map([[entree, 0]]), file = [entree];
  for (const f of file) {
    for (const [, nom] of readFileSync(new URL(f, UI), 'utf8').matchAll(/^(?:import|export)\s[^'"]*?from '\.\/([^']+)'|^import '\.\/([^']+)'/gm)) {
      if (nom && !vus.has(nom)) { vus.set(nom, vus.get(f) + 1); file.push(nom); }
    }
  }
  return { liste: file.slice(1), profondeur: Math.max(...vus.values()) };
}
export const bloc = () => DEBUT + modules().liste.map((f) => `  <link rel="modulepreload" href="${f}">\n`).join('') + FIN;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = new URL('index.html', UI), s = readFileSync(page, 'utf8'), i = s.indexOf(DEBUT), j = s.indexOf(FIN);
  writeFileSync(page, i < 0 ? s.replace('  <link rel="stylesheet" href="style.css">\n', (x) => x + bloc()) : s.slice(0, i) + bloc() + s.slice(j + FIN.length));
  const { liste, profondeur } = modules();
  console.log(`${liste.length} modules, ${profondeur} niveaux`);
}
