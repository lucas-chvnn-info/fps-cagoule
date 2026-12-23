// Neige sur une carte (canvas 2D) : rien ne tourne quand la carte n'est pas à l'écran ou que l'app n'est pas au premier plan.

const MAX = 80;

/** `actif()` : faux pour tout arrêter et effacer. Renvoie `relancer()`, à appeler quand `actif` change. */
export function creerNeige(zone, actif) {
  const toile = Object.assign(document.createElement('canvas'), { className: 'neige' }), c = toile.getContext('2d');
  toile.setAttribute('aria-hidden', 'true');
  zone.append(toile);
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const flocons = Array.from({ length: MAX }, () => ({ x: Math.random(), y: Math.random(), r: 0.7 + Math.random() ** 2 * 2.1, v: 0.6 + Math.random() * 0.6, p: Math.random() * 7 }));
  let demande = 0, avant = 0, vu = false;
  const tourne = () => vu && !document.hidden && document.hasFocus() && !calme && actif();

  function image(ms) {
    demande = 0;
    if (!tourne()) { if (!actif()) c.clearRect(0, 0, toile.width, toile.height); return; }
    demande = requestAnimationFrame(image);
    // 30 images par seconde suffisent
    if (ms - avant < 31) return;
    const dt = Math.min(0.1, (ms - avant) / 1000), l = zone.clientWidth, h = zone.clientHeight;
    avant = ms;
    if (toile.width !== l || toile.height !== h) { toile.width = l; toile.height = h; }
    c.clearRect(0, 0, l, h);
    c.fillStyle = '#dfe9ff';
    for (const f of flocons) {
      // Les gros flocons sont devant : plus rapides et plus nets
      f.y += (dt * f.v * (14 + f.r * 13)) / h;
      f.x += (dt * Math.sin(ms / 1900 + f.p) * 7) / l;
      if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
      c.globalAlpha = Math.min(0.75, 0.16 + f.r * 0.17) * Math.min(1, (1 - f.y) * 5);
      c.beginPath(); c.arc(f.x * l, f.y * h, f.r, 0, 7); c.fill();
    }
  }
  const relancer = () => { if (!demande) { avant = performance.now(); demande = requestAnimationFrame(image); } };
  new IntersectionObserver(([x]) => { vu = x.isIntersecting; relancer(); }).observe(zone);
  document.addEventListener('visibilitychange', relancer);
  addEventListener('focus', relancer);
  return relancer;
}
