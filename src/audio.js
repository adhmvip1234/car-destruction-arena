// Procedural engine / skid / impact audio. No audio files: everything is
// synthesised with the Web Audio API so the game stays a few hundred KB.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.started = false;
    this.master = null;
    this.eng = null;
    this.skidNode = null;
    this.skidGain = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.75 : 0;
    this.master.connect(ctx.destination);

    // engine: two detuned saw oscillators through a lowpass
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.Q.value = 6;
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 60;
    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = 30;
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc1.start();
    osc2.start();
    this.eng = { osc1, osc2, filter, gain };

    // skid noise loop
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.5;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2100;
    bp.Q.value = 0.9;
    const sg = ctx.createGain();
    sg.gain.value = 0;
    src.connect(bp);
    bp.connect(sg);
    sg.connect(this.master);
    src.start();
    this.skidNode = src;
    this.skidGain = sg;
    this.started = true;
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.75 : 0;
  }

  // rpm: 0..1 engine load/speed
  setEngine(rpm, load, on) {
    if (!this.eng || !this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 42 + rpm * 150;
    this.eng.osc1.frequency.setTargetAtTime(f, t, 0.08);
    this.eng.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
    this.eng.filter.frequency.setTargetAtTime(600 + rpm * 1800 + load * 500, t, 0.1);
    this.eng.gain.gain.setTargetAtTime(on ? 0.055 + load * 0.075 : 0, t, 0.12);
  }

  setSkid(amount) {
    if (!this.skidGain || !this.ctx) return;
    this.skidGain.gain.setTargetAtTime(Math.max(0, Math.min(0.16, amount * 0.16)), this.ctx.currentTime, 0.06);
  }

  impact(strength) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const s = Math.max(0.08, Math.min(1, strength));
    // metal crunch
    const len = Math.floor(ctx.sampleRate * 0.35);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 2.4);
      d[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700 + s * 2200;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.value = 0.32 * s;
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(t);
    // low thump
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120 + s * 40, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.35 * s, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og);
    og.connect(this.master);
    o.start(t);
    o.stop(t + 0.32);
  }

  click() {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(660, t);
    o.frequency.exponentialRampToValueAtTime(320, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.13);
  }
}
