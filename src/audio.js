// A countryside soundscape made live with the Web Audio API: no audio files.
// Day: cicadas and a soft breeze. Night: crickets and frogs. Any time: the glass wind chime,
// and the local train rumbling and clacking as it passes. Starts muted; the visitor turns it on.

function noiseBuffer(ctx, seconds = 2) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

export function createAudio() {
  let ctx = null;
  let master, dayBus, nightBus, trainBus, trainFilter;
  let night = 0;
  let on = false;
  let timers = [];

  function loopNoise(dest, type, freq, q, gain) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 3);
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(dest);
    src.start();
    return { src, f, g };
  }

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    dayBus = ctx.createGain();
    nightBus = ctx.createGain();
    trainBus = ctx.createGain();
    trainBus.gain.value = 0;
    dayBus.connect(master);
    nightBus.connect(master);
    trainBus.connect(master);

    // breeze: low, slowly swelling noise
    const breeze = loopNoise(dayBus, 'lowpass', 500, 0.4, 0.05);
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = 0.08;
    lfoG.gain.value = 0.035;
    lfo.connect(lfoG).connect(breeze.g.gain);
    lfo.start();

    // cicadas: a bright band of noise, pulsed (min-min zemi style swells)
    const cic = loopNoise(dayBus, 'bandpass', 5200, 6, 0.0);
    const cic2 = loopNoise(dayBus, 'bandpass', 6900, 9, 0.0);
    const trem = ctx.createOscillator();
    const tremG = ctx.createGain();
    trem.frequency.value = 22;
    tremG.gain.value = 0.02;
    trem.connect(tremG).connect(cic.g.gain);
    trem.connect(tremG).connect(cic2.g.gain);
    trem.start();
    const swell = () => {
      const t = ctx.currentTime;
      for (const c of [cic, cic2]) {
        c.g.gain.cancelScheduledValues(t);
        c.g.gain.setValueAtTime(c.g.gain.value, t);
        c.g.gain.linearRampToValueAtTime(0.03 + Math.random() * 0.03, t + 1.5);
        c.g.gain.linearRampToValueAtTime(0.012, t + 4 + Math.random() * 3);
      }
      timers.push(setTimeout(swell, 5000 + Math.random() * 4000));
    };
    swell();

    // train rumble: low noise through a filter that opens as it gets closer
    const rum = loopNoise(trainBus, 'lowpass', 160, 0.7, 0.5);
    trainFilter = rum.f;

    // crickets at night: short high chirps in threes
    const chirp = () => {
      if (night > 0.3) {
        const t = ctx.currentTime;
        const f = 4300 + Math.random() * 600;
        for (let i = 0; i < 3; i++) {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.frequency.value = f;
          g.gain.setValueAtTime(0, t + i * 0.07);
          g.gain.linearRampToValueAtTime(0.018, t + i * 0.07 + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.05);
          o.connect(g).connect(nightBus);
          o.start(t + i * 0.07);
          o.stop(t + i * 0.07 + 0.06);
        }
      }
      timers.push(setTimeout(chirp, 350 + Math.random() * 900));
    };
    chirp();

    // frogs: low croaks from the paddies
    const croak = () => {
      if (night > 0.3) {
        const t = ctx.currentTime;
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(140 + Math.random() * 60, t);
        o.frequency.linearRampToValueAtTime(110, t + 0.18);
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 600;
        f.Q.value = 3;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        for (let k = 0; k < 3; k++) {
          g.gain.linearRampToValueAtTime(0.03, t + k * 0.06 + 0.02);
          g.gain.linearRampToValueAtTime(0.004, t + k * 0.06 + 0.05);
        }
        g.gain.linearRampToValueAtTime(0, t + 0.22);
        o.connect(f).connect(g).connect(nightBus);
        o.start(t);
        o.stop(t + 0.25);
      }
      timers.push(setTimeout(croak, 1200 + Math.random() * 2600));
    };
    croak();
    setNight(night, 0);
  }

  function setNight(n, ramp = 3) {
    night = n;
    if (!ctx) return;
    const t = ctx.currentTime;
    dayBus.gain.setTargetAtTime(1 - n, t, ramp / 3 || 0.01);
    nightBus.gain.setTargetAtTime(n, t, ramp / 3 || 0.01);
  }

  // glass wind chime (furin): a soft, distant ring, only when a gust moves it. The partials are
  // inharmonic like real glass, the attack is gentle and a lowpass keeps it from being piercing.
  function chime(strength = 0.6) {
    if (!ctx || !on) return;
    const t = ctx.currentTime + Math.random() * 0.05;
    const base = 2300 + Math.random() * 400;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5200;
    lp.connect(master);
    [1, 2.76, 5.4].forEach((r, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = base * r * (1 + (Math.random() - 0.5) * 0.004);
      const a = (0.012 / (i + 1.5)) * (0.4 + strength * 0.6);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(a, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.00001, t + 2.4 / (1 + i * 0.7));
      o.connect(g).connect(lp);
      o.start(t);
      o.stop(t + 2.6);
    });
  }

  // the lamp's pull string: a small mechanical click
  function pull() {
    if (!ctx || !on) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 0.08);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2200;
    f.Q.value = 1.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.1, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(f).connect(g).connect(master);
    src.start(t);
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.frequency.setValueAtTime(260, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.07);
    og.gain.setValueAtTime(0.07, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(og).connect(master);
    o.start(t);
    o.stop(t + 0.1);
  }

  // a gust: the breeze swells and fades with it, leaves rustle a little
  function gust(peak = 0.8, dur = 6) {
    if (!ctx || !on) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, Math.ceil(dur) + 1);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.6;
    f.frequency.setValueAtTime(350, t);
    f.frequency.linearRampToValueAtTime(900 + peak * 500, t + dur * 0.5);
    f.frequency.linearRampToValueAtTime(400, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05 * peak, t + dur * 0.45);
    g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
    src.stop(t + dur + 0.1);
  }

  // train: rumble follows proximity, wheels clack over rail joints while moving
  let lastClack = 0;
  function train(prox, moving) {
    if (!ctx || !on) return;
    const t = ctx.currentTime;
    trainBus.gain.setTargetAtTime(prox * prox * 0.5, t, 0.3);
    trainFilter.frequency.setTargetAtTime(120 + prox * 260, t, 0.3);
    if (moving && prox > 0.15 && t - lastClack > 0.55) {
      lastClack = t;
      for (const d of [0, 0.12]) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer(ctx, 0.05);
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 900;
        f.Q.value = 2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(prox * 0.12, t + d);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.05);
        src.connect(f).connect(g).connect(master);
        src.start(t + d);
      }
    }
  }

  return {
    get on() {
      return on;
    },
    /** start (or restart) the sound; true only if the browser really let it run */
    async start() {
      if (!ctx) build();
      try {
        await ctx.resume();
      } catch {}
      if (ctx.state !== 'running') return false;
      on = true;
      master.gain.setTargetAtTime(0.9, ctx.currentTime, 0.4);
      return true;
    },
    mute() {
      on = false;
      if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    },
    async toggle() {
      if (!ctx) build();
      if (ctx.state === 'suspended') await ctx.resume();
      on = !on;
      master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.4);
      return on;
    },
    setNight,
    chime,
    pull,
    gust,
    train,
  };
}
