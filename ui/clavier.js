// Test du clavier : plan des touches (ISO, 105 touches) et relevé de ce qui est pressé (sans affichage).

/** Un vrai double appui est plus lent : en dessous (ms), le contact de la touche a rebondi */
const REBOND = 40;

const RANGS = [
  [0, 'Escape', '_1', 'F1', 'F2', 'F3', 'F4', '_.5', 'F5', 'F6', 'F7', 'F8', '_.5', 'F9', 'F10', 'F11', 'F12', '_.25', 'PrintScreen', 'ScrollLock', 'Pause'],
  [1.25, 'Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'Backspace:2', '_.25', 'Insert', 'Home', 'PageUp', '_.25', 'NumLock', 'NumpadDivide', 'NumpadMultiply', 'NumpadSubtract'],
  [2.25, 'Tab:1.5', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', '_.25', 'Enter:1.25:2', '_.25', 'Delete', 'End', 'PageDown', '_.25', 'Numpad7', 'Numpad8', 'Numpad9', 'NumpadAdd:1:2'],
  [3.25, 'CapsLock:1.75', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Backslash', '_4.75', 'Numpad4', 'Numpad5', 'Numpad6'],
  [4.25, 'ShiftLeft:1.25', 'IntlBackslash', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash', 'ShiftRight:2.75', '_1.25', 'ArrowUp', '_1.25', 'Numpad1', 'Numpad2', 'Numpad3', 'NumpadEnter:1:2'],
  [5.25, 'ControlLeft:1.25', 'MetaLeft:1.25', 'AltLeft:1.25', 'Space:6.25', 'AltRight:1.25', 'MetaRight:1.25', 'ContextMenu:1.25', 'ControlRight:1.25', '_.25', 'ArrowLeft', 'ArrowDown', 'ArrowRight', '_.25', 'Numpad0:2', 'NumpadDecimal'],
];
export const LARGEUR = 22.5, HAUTEUR = 6.25;

/** Toutes les touches : `{ code, x, y, l, h }`, en largeurs de touche, depuis le coin en haut à gauche */
export const TOUCHES = RANGS.flatMap(([y, ...rang]) => {
  let x = 0;
  return rang.flatMap((mot) => {
    if (mot[0] === '_') { x += Number(mot.slice(1)); return []; }
    const [code, l = 1, h = 1] = mot.split(':'), t = { code, x, y, l: Number(l), h: Number(h) };
    x += t.l;
    return [t];
  });
});

const NOMS = {
  Escape: 'Échap', PrintScreen: 'Impr', ScrollLock: 'Défil', Pause: 'Pause', Backspace: '←', Insert: 'Inser', Home: 'Début', PageUp: 'Pg ↑', NumLock: 'Num', NumpadDivide: '/', NumpadMultiply: '×', NumpadSubtract: '−',
  Tab: 'Tab', Enter: 'Entrée', Delete: 'Suppr', End: 'Fin', PageDown: 'Pg ↓', NumpadAdd: '+', CapsLock: 'Verr Maj', ShiftLeft: 'Maj', ShiftRight: 'Maj', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', NumpadEnter: 'Entr',
  ControlLeft: 'Ctrl', ControlRight: 'Ctrl', MetaLeft: 'Win', MetaRight: 'Win', AltLeft: 'Alt', AltRight: 'AltGr', ContextMenu: 'Menu', Space: 'Espace', NumpadDecimal: '.',
};
/** Ce qui est écrit sur la touche. `disposition` : lettres du clavier de Windows, si elles sont connues */
export function nomTouche(code, disposition) {
  const lu = NOMS[code] ?? disposition?.get(code) ?? code.replace(/^(Key|Digit|Numpad)/, '');
  return lu.length === 1 ? lu.toUpperCase() : lu;
}

/** Relevé d'un test. `appuyer` et `relacher` reçoivent l'heure de l'événement (ms). */
export function creerReleve() {
  const connues = new Set(TOUCHES.map((t) => t.code)), bas = new Map(), haut = new Map();
  const r = { testees: new Set(), ensemble: 0, rebonds: new Map(), bas };
  r.appuyer = (code, t) => {
    if (!connues.has(code) || bas.has(code)) return false;
    // Windows ajoute un Ctrl gauche fantôme à chaque AltGr
    if (code === 'AltRight' && t - (bas.get('ControlLeft')?.t ?? -99) < 3) {
      if (bas.get('ControlLeft').neuve) r.testees.delete('ControlLeft');
      bas.delete('ControlLeft');
    }
    if (t - (haut.get(code) ?? -Infinity) < REBOND) r.rebonds.set(code, (r.rebonds.get(code) || 0) + 1);
    bas.set(code, { t, neuve: !r.testees.has(code) });
    r.testees.add(code);
    // Le Ctrl fantôme n'est retiré qu'à l'arrivée d'AltGr : on compte donc les touches après lui
    if (code !== 'ControlLeft') r.ensemble = Math.max(r.ensemble, bas.size);
    return true;
  };
  r.relacher = (code, t) => {
    if (!connues.has(code)) return false;
    // Impr écran ne prévient Windows qu'au relâchement
    const seule = !bas.has(code) && code === 'PrintScreen';
    if (seule) r.testees.add(code);
    // Un Ctrl encore là au relâchement est un vrai
    r.ensemble = Math.max(r.ensemble, bas.size);
    if (bas.delete(code)) haut.set(code, t);
    return seule;
  };
  r.toutRelacher = () => bas.clear();
  return r;
}

/** Ce qu'il faut comprendre du relevé */
export function avisClavier(r, nom = (c) => nomTouche(c)) {
  if (!r.testees.size) return { titre: 'Appuie sur tes touches', texte: 'Clique ailleurs pour arrêter.' };
  const [pire] = [...r.rebonds].sort((a, b) => b[1] - a[1]);
  if (pire) return { alerte: true, titre: `« ${nom(pire[0])} » tape deux fois`, texte: 'Sous la touche, le contact est sale ou usé. Un coup d\'air sec aide souvent.' };
  if (r.ensemble >= 6) return { titre: `${r.ensemble} touches en même temps`, texte: 'Ton clavier suit, même en plein combat.' };
  return { titre: `${r.testees.size} touche${r.testees.size > 1 ? 's' : ''} testée${r.testees.size > 1 ? 's' : ''}`, texte: 'Garde plusieurs touches enfoncées : combien s\'allument ensemble ?' };
}
