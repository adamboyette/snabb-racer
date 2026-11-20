// Procedural WebAudio: engine, drift squeal, boosts, bumps and UI jingles. No sound files needed.
(function (root) {
  let ctx = null, master = null, engine = null, squeal = null;
  let muted = localStorage.getItem('snabb-muted') === '1';

  function noiseBuffer() {
    const b = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);

    // engine: two detuned saws through a lowpass
    const g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 3;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'square';
    const o2g = ctx.createGain(); o2g.gain.value = 0.35;
    o1.connect(lp); o2.connect(o2g); o2g.connect(lp); lp.connect(g); g.connect(master);
    o1.start(); o2.start();
    engine = { g, lp, o1, o2 };

    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(); n.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 6;
    const sg = ctx.createGain(); sg.gain.value = 0;
    n.connect(bp); bp.connect(sg); sg.connect(master); n.start();
    squeal = { g: sg, bp };
  }

  function tone(freq, dur, type = 'square', vol = 0.25, when = 0, slideTo) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type;
    const g = ctx.createGain();
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noiseBurst(dur, freq, vol, when = 0, sweepTo) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = noiseBuffer();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.05);
  }

  const Sound = {
    unlock() {
      init();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      localStorage.setItem('snabb-muted', muted ? '1' : '0');
      if (master) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },
    // speedRatio 0..1+, throttle 0..1, on = whether the engine should be audible
    engine(speedRatio, throttle, drift, boost, on) {
      if (!ctx || !engine) return;
      const t = ctx.currentTime;
      const base = 55 + speedRatio * 150 + (boost ? 25 : 0);
      engine.o1.frequency.setTargetAtTime(base, t, 0.05);
      engine.o2.frequency.setTargetAtTime(base * 0.5 + 1.5, t, 0.05);
      engine.lp.frequency.setTargetAtTime(400 + throttle * 900 + speedRatio * 800, t, 0.08);
      engine.g.gain.setTargetAtTime(on ? 0.06 + throttle * 0.06 : 0, t, 0.1);
      squeal.g.gain.setTargetAtTime(on && drift ? 0.05 : 0, t, 0.05);
      squeal.bp.frequency.setTargetAtTime(2000 + speedRatio * 1200, t, 0.1);
    },
    beep(final) { tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.2); },
    checkpoint(good) { tone(good ? 988 : 523, 0.12, 'triangle', 0.25); tone(good ? 1319 : 440, 0.18, 'triangle', 0.2, 0.08); },
    lap() { [784, 988, 1175].forEach((f, i) => tone(f, 0.16, 'triangle', 0.22, i * 0.08)); },
    best() { [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.22, 'square', 0.16, i * 0.09)); },
    medal(level) {
      const seqs = [[523, 659, 784], [523, 659, 784, 1047], [523, 659, 784, 1047, 1319], [392, 523, 659, 784, 1047, 1319, 1568]];
      (seqs[level] || seqs[0]).forEach((f, i) => tone(f, 0.3, 'triangle', 0.22, i * 0.11));
    },
    boost(level) { noiseBurst(0.6, 600, 0.35, 0, 3000); tone(level === 2 ? 330 : 220, 0.4, 'sawtooth', 0.08, 0, level === 2 ? 880 : 600); },
    bump(strength) { tone(90, 0.18, 'sine', Math.min(0.5, 0.1 + strength * 0.03), 0, 45); noiseBurst(0.12, 400, Math.min(0.3, strength * 0.03)); },
    click() { tone(1200, 0.05, 'square', 0.08); },
    select() { tone(660, 0.08, 'triangle', 0.15); tone(990, 0.1, 'triangle', 0.15, 0.06); },
  };

  root.Sound = Sound;
})(window);
