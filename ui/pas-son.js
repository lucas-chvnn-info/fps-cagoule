// Bruits de pas fabriqués par l'app et placés autour de la tête (Web Audio, son 3D pour casque).

export function creerPas() {
  const ctx = new AudioContext({ latencyHint: 'interactive' }), sortie = new GainNode(ctx, { gain: 0.8 });
  sortie.connect(ctx.destination);
  // Une seconde de souffle, la matière du bruit de semelle
  const souffle = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = souffle.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  function frotter(vers, t, { type, hz, q, force, duree }) {
    const s = new AudioBufferSourceNode(ctx, { buffer: souffle }), f = new BiquadFilterNode(ctx, { type, frequency: hz, Q: q }), g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(force, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    s.connect(f).connect(g).connect(vers);
    s.start(t, Math.random() * 0.8, duree + 0.02);
  }
  function talon(vers, t) {
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 110 }), g = new GainNode(ctx, { gain: 0 });
    o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(g).connect(vers);
    o.start(t);
    o.stop(t + 0.14);
  }

  return {
    /** Quatre pas venant de `angle` ; renvoie la durée en ms */
    async jouer(angle) {
      if (ctx.state !== 'running') await ctx.resume();
      const a = (angle * Math.PI) / 180, lieu = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'linear', rolloffFactor: 0, positionX: Math.sin(a) * 3, positionY: -0.3, positionZ: -Math.cos(a) * 3 });
      lieu.connect(sortie);
      const debut = ctx.currentTime + 0.06;
      for (let i = 0; i < 4; i++) {
        const t = debut + i * 0.34;
        talon(lieu, t);
        frotter(lieu, t, { type: 'lowpass', hz: 1100, q: 0.4, force: 0.75, duree: 0.09 });
        // Les aigus sont ce qui permet à l'oreille de placer un son devant ou derrière
        frotter(lieu, t + 0.012, { type: 'bandpass', hz: 4800, q: 0.5, force: 0.5, duree: 0.07 });
      }
      setTimeout(() => lieu.disconnect(), 1900);
      return 1300;
    },
    fermer() { if (ctx.state !== 'closed') ctx.close(); },
  };
}
