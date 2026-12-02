// Synthesised sound: WebAudio only, no audio files, no network.
// Engine = two detuned saw oscillators through a low-pass filter, pitch
// following speed; skid = filtered noise; boost = rising sweep; the
// countdown and lap chimes are short sine blips.
export function createAudio() {
  let ctx = null, master = null, engOsc1 = null, engOsc2 = null, engFilter = null, engGain = null;
  let skidSrc = null, skidGain = null, skidFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);

      engOsc1 = ctx.createOscillator(); engOsc1.type = 'sawtooth';
      engOsc2 = ctx.createOscillator(); engOsc2.type = 'square';
      engFilter = ctx.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 500;
      engGain = ctx.createGain(); engGain.gain.value = 0;
      engOsc1.connect(engFilter); engOsc2.connect(engFilter);
      engFilter.connect(engGain); engGain.connect(master);
      engOsc1.start(); engOsc2.start();

      // Loopable white noise for tyre skid.
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      skidSrc = ctx.createBufferSource(); skidSrc.buffer = buf; skidSrc.loop = true;
      skidFilter = ctx.createBiquadFilter(); skidFilter.type = 'bandpass'; skidFilter.frequency.value = 900;
      skidGain = ctx.createGain(); skidGain.gain.value = 0;
      skidSrc.connect(skidFilter); skidFilter.connect(skidGain); skidGain.connect(master);
      skidSrc.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function blip(freq, dur, vol, when = 0) {
    if (!ctx || !started) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  return {
    // Call from a user gesture (Enter / keydown) — browsers need one.
    unlock() { if (ensure() && ctx.state === 'suspended') ctx.resume(); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
    // Per-frame: engine pitch from speed, skid gain from drifting.
    update(speed01, drifting, racing) {
      if (!ctx || !started) return;
      const f = 55 + speed01 * 220;
      engOsc1.frequency.value = f;
      engOsc2.frequency.value = f * 1.5 + 3;
      engFilter.frequency.value = 350 + speed01 * 1600;
      engGain.gain.value = racing ? 0.05 + speed01 * 0.07 : 0;
      skidFilter.frequency.value = 700 + speed01 * 900;
      skidGain.gain.value = drifting ? 0.12 : 0;
    },
    countBeep(final) {
      if (!ensure()) return;
      blip(final ? 880 : 440, final ? 0.5 : 0.18, 0.25);
    },
    lapChime() { blip(660, 0.16, 0.2); blip(990, 0.3, 0.2, 0.14); },
    boostWhoosh() {
      if (!ctx || !started) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(180, t);
      o.frequency.exponentialRampToValueAtTime(720, t + 0.5);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + 0.6);
    },
    finishFanfare() {
      [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.35, 0.22, i * 0.13));
    },
  };
}
