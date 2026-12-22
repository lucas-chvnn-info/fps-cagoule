const { listen } = window.__TAURI__.event;
listen('fps', (e) => {
  document.getElementById('fps').textContent = Math.round(e.payload);
});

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
  composant('gpu', 'GPU', p.temp_gpu, p.gpu, [78, 85]);
  composant('cpu', 'CPU', p.temp_cpu, p.cpu, [85, 95]);
});
