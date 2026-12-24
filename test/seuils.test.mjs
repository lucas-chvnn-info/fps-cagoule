import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lire = (f) => readFileSync(new URL(`../ui/${f}`, import.meta.url), 'utf8');

// L'accueil, le compteur en jeu et le deuxième écran doivent virer à l'orange et au rouge en même temps
test('mêmes seuils de chaleur partout', () => {
  const app = lire('app.js'), overlay = lire('overlay.js'), moniteur = lire('moniteur.js');
  const accueil = (n) => app.match(new RegExp(`'#temp-${n}', ${n}, (\\d+), (\\d+)`)).slice(1, 3).map(Number);
  const compteur = (n) => overlay.match(new RegExp(`composant\\('${n}'.*\\[(\\d+), (\\d+)\\]`)).slice(1, 3).map(Number);
  const ecran = (f) => moniteur.match(new RegExp(`const ${f} = \\(t\\) => \\(t >= (\\d+) \\? 'brulant' : t >= (\\d+)`)).slice(1, 3).map(Number).reverse();
  assert.deepEqual(accueil('gpu'), [83, 87]);
  assert.deepEqual(compteur('gpu'), accueil('gpu'));
  assert.deepEqual(ecran('chaleur'), accueil('gpu'));
  assert.deepEqual(compteur('cpu'), accueil('cpu'));
  assert.deepEqual(ecran('chaleurCpu'), accueil('cpu'));
});

test('l\'alerte de fin de partie et le conseil d\'achat jugent le processeur pareil', async () => {
  const { CPU_BRIDE } = await import('../ui/achat.js');
  const rust = readFileSync(new URL('../src-tauri/src/jeux.rs', import.meta.url), 'utf8');
  assert.equal(Number(rust.match(/SEUIL_TEMP_CPU: i32 = (\d+)/)[1]), CPU_BRIDE);
});
