// Écran en 3D de la page Écrans : une scène de jeu passe par les mêmes calculs que ton vrai écran
// (couleurs, format d'image, mise à l'échelle) pendant que tu règles.

/** Courbe des couleurs, identique à src-tauri/src/rampe.rs, en 17 paliers de 0 à 1 */
export function rampe({ luminosite = 0, contraste = 1, gamma = 1 }) {
  const borne = (v, a, b) => Math.min(b, Math.max(a, v));
  const l = borne(luminosite, -0.3, 0.3), c = borne(contraste, 0.7, 1.3), g = borne(gamma, 0.7, 1.5);
  return Array.from({ length: 17 }, (_, i) => borne(((i / 16) ** (1 / g) - 0.5) * c + 0.5 + l, 0, 1));
}

/** Ce que le jeu montre selon le format choisi : un 4:3 voit moins sur les côtés, puis est étiré ou bordé de noir */
export function cadrage({ largeur, hauteur, natif, etire }) {
  const l = Math.min(320, 180 * (largeur / hauteur)), h = Math.min(180, 320 / (largeur / hauteur));
  const deforme = Math.abs(largeur / hauteur / natif - 1) > 0.02;
  return { viewBox: `${(320 - l) / 2} ${(180 - h) / 2} ${l} ${h}`, ratio: etire ? 'none' : 'xMidYMid meet', deforme, large: etire && deforme ? natif / (largeur / hauteur) : 1 };
}

// Couloir vu à la première personne : fenêtre très claire, coin très sombre où quelqu'un se cache
const SCENE = `
  <rect width="320" height="180" fill="#23262c"/>
  <path d="M0 0H320L212 62H112Z" fill="#30343b"/><path d="M0 180H320L212 116H112Z" fill="#3b3731"/>
  <path d="M0 0L112 62V116L0 180Z" fill="#474c55"/><path d="M320 0L212 62V116L320 180Z" fill="#191c21"/>
  <rect x="112" y="62" width="100" height="54" fill="#5a6069"/>
  <path d="M0 180L112 116M53 180L129 116M106 180L146 116M160 180V116M214 180L179 116M267 180L195 116M320 180L212 116M75 137H247M33 161H288" stroke="#26231f" stroke-width=".8"/>
  <path d="M22 26L74 52V104L22 132Z" fill="#e8f1ff"/><path d="M22 26L74 52V104L22 132Z M48 39V118M22 79L74 78" fill="none" stroke="#8792a3" stroke-width="2.4"/>
  <path d="M74 104L22 132L96 168L132 122Z" fill="#cfe0ff" opacity=".22"/>
  <rect x="120" y="76" width="22" height="40" fill="#7a4b2c"/><rect x="123" y="79" width="16" height="16" fill="#935d38"/><circle cx="139" cy="98" r="1.2" fill="#e4b04a"/>
  <rect x="176" y="70" width="26" height="15" fill="#b3282d"/><path d="M180 81l5-7 4 5 3-3 6 5z" fill="#f0c34e"/>
  <rect x="150" y="100" width="20" height="16" fill="#3e6b47"/><path d="M150 100h20M160 100v16" stroke="#28472f" stroke-width="1.2"/>
  <g fill="#262b33"><circle cx="246" cy="78" r="8"/><path d="M233 90q13-8 26 0l3 34h-7l-2 28h-5l-2-26-2 26h-5l-2-28h-7z"/><path d="M226 100l24-3v4l-24 4z" fill="#30363f"/></g>
  <g fill="#c98b5b"><circle cx="158" cy="80" r="4.4"/></g><path d="M151 86q7-4 14 0l2 16h-3l-1 14h-3l-2-13-2 13h-3l-1-14h-3z" fill="#2f5fa8"/>
  <g stroke="#58ff9a" stroke-width="1.3"><path d="M152 90h5M163 90h5M160 82v5M160 93v5"/></g>`;

let suivant = 0;

/** Dessine l'écran dans `zone` ; renvoie `regler({ couleurs, largeur, hauteur, etire, hz })` */
export function creerEcran3d(zone, { natif, cote = 0 }) {
  const id = `ecran-${++suivant}`;
  zone.innerHTML = `<svg width="0" height="0" aria-hidden="true"><filter id="${id}" color-interpolation-filters="sRGB" x="0" y="0" width="1" height="1">
      <feColorMatrix type="saturate" values="1"/><feComponentTransfer><feFuncR type="table"/><feFuncG type="table"/><feFuncB type="table"/></feComponentTransfer></filter></svg>
    <div class="e3-monde" style="--cote:${cote}deg;--ratio:${natif}">
      <div class="e3-ombre"></div><div class="e3-socle"></div><div class="e3-pied"></div>
      <div class="e3-dalle"><i class="dos"></i><i class="gauche"></i><i class="droite"></i><i class="haut"></i>
        <div class="e3-image"><svg role="img" aria-label="Aperçu d'une scène de jeu avec tes réglages"><g filter="url(#${id})">${SCENE}</g></svg></div></div>
    </div>
    <div class="e3-hz"><svg viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden="true"></svg><small></small></div>`;
  const image = zone.querySelector('.e3-image svg'), filtre = zone.querySelector('filter'), points = zone.querySelector('.e3-hz svg'), texte = zone.querySelector('.e3-hz small');
  return function regler({ couleurs, largeur, hauteur, etire, hz }) {
    const t = rampe(couleurs).map((v) => v.toFixed(4)).join(' ');
    for (const f of filtre.querySelectorAll('feComponentTransfer > *')) f.setAttribute('tableValues', t);
    // Vibrance : 50 % = neutre, 100 % = couleurs environ deux fois plus vives
    filtre.querySelector('feColorMatrix').setAttribute('values', (1 + Math.max(0, (couleurs.vibrance ?? 50) - 50) / 50).toFixed(2));
    const c = cadrage({ largeur, hauteur, natif, etire });
    image.setAttribute('viewBox', c.viewBox);
    image.setAttribute('preserveAspectRatio', c.ratio);
    // Positions d'une cible pendant un dixième de seconde : plus il y a de Hz, plus elles sont serrées
    const n = Math.max(2, Math.round(hz / 10));
    points.innerHTML = Array.from({ length: n }, (_, i) => `<rect x="${((i / (n - 1)) * 196).toFixed(1)}" y="2" width="${Math.min(4, 130 / n).toFixed(1)}" height="10" rx="1" opacity="${(0.25 + (0.75 * i) / (n - 1)).toFixed(2)}"/>`).join('');
    texte.textContent = `${n} images par dixième de seconde${c.large > 1 ? ` · adversaires ${Math.round((c.large - 1) * 100)} % plus larges` : c.deforme ? ' · bandes noires' : ''}`;
  };
}
