const { listen } = window.__TAURI__.event;
const toile = document.getElementById('courbe'), derniers = [];
let courbe = false;
/** Côté de l'écran et mini-courbe, au départ puis quand le réglage change en pleine partie */
function apparence(a) {
  document.body.classList.toggle('droite', !!a?.droite);
  courbe = a?.courbe !== false;
  toile.hidden = !courbe || derniers.length < 2;
}
apparence(window.COMPTEUR);
listen('apparence', (e) => apparence(e.payload));

listen('fps', (e) => {
  document.getElementById('fps').textContent = Math.round(e.payload);
  derniers.push(e.payload);
  if (derniers.length > 40) derniers.shift();
  toile.hidden = !courbe || derniers.length < 2;
  if (!toile.hidden) tracer();
});

/** Les 40 dernières secondes ; l'échelle garde au moins 20 % d'écart, pour ne pas grossir de petites variations */
function tracer() {
  const c = toile.getContext('2d'), L = toile.width, H = toile.height, max = Math.max(...derniers, 1), min = Math.min(...derniers, max * 0.8);
  c.clearRect(0, 0, L, H);
  c.beginPath();
  derniers.forEach((v, i) => c.lineTo(L - (derniers.length - 1 - i) * (L / 39), 4 + (1 - (v - min) / (max - min)) * (H - 8)));
  c.strokeStyle = '#6f9dff'; c.lineWidth = 3; c.lineJoin = 'round'; c.stroke();
}

// Température et charge : seulement ce qui est mesuré. Orange puis rouge quand ça chauffe.
function composant(id, nom, temp, charge, [chaud, brulant]) {
  const zone = document.getElementById(id);
  zone.hidden = temp == null && charge == null;
  if (zone.hidden) return;
  const t = document.createElement('small'), v = document.createElement('span'), c = document.createElement('small');
  t.textContent = nom;
  v.textContent = temp != null ? `${temp}°` : `${charge} %`;
  if (temp != null) v.className = temp >= brulant ? 'brulant' : temp >= chaud ? 'chaud' : '';
  c.textContent = temp != null && charge != null ? `${charge} %` : '';
  zone.replaceChildren(t, v, c);
}
listen('charge', ({ payload: p }) => {
  composant('gpu', 'GPU', p.temp_gpu, p.gpu, [83, 87]);
  composant('cpu', 'CPU', p.temp_cpu, p.cpu, [85, 95]);
});
