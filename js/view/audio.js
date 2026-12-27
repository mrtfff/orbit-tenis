// Basit sentetik sesler (WebAudio; dosya yok). Kullanıcı etkileşiminden sonra açılır.
export class AudioFX {
  constructor() { this.ctx = null; this.master = null; this.enabled = true; this._noise = null; }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return this.ctx; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.5 : 0;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.4);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;
    } catch (e) { this.ctx = null; }
    return this.ctx;
  }
  setEnabled(on) { this.enabled = !!on; if (this.master) this.master.gain.value = on ? 0.5 : 0; }
  _tone(type, f0, f1, t0, dur, peak) {
    const ctx = this.ctx; const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master); o.start(t0); o.stop(t0 + dur + 0.03);
  }
  _noiseHit(t0, dur, peak, freq, q = 1) {
    const ctx = this.ctx; const src = ctx.createBufferSource(); src.buffer = this._noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(peak, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master); src.start(t0, Math.random() * 0.2, dur + 0.02);
  }
  _ok() { const ctx = this.ensure(); return ctx && this.enabled ? ctx : null; }

  hit(power = 1) {
    const ctx = this._ok(); if (!ctx) return; const t = ctx.currentTime; const p = Math.max(0.3, Math.min(1.5, power));
    this._tone('triangle', 210 + 110 * p, 80, t, 0.1, 0.42 * Math.min(1.2, 0.55 + 0.35 * p));
    this._noiseHit(t, 0.045, 0.26 * p, 2300 + 500 * p, 1.2);
  }
  bounce(power = 1) {
    const ctx = this._ok(); if (!ctx) return; const t = ctx.currentTime; const p = Math.max(0.2, Math.min(1.5, power));
    this._tone('sine', 135 + 55 * p, 52, t, 0.13, 0.36 * Math.min(1.2, 0.5 + 0.4 * p));
  }
  net() {
    const ctx = this._ok(); if (!ctx) return; const t = ctx.currentTime;
    this._tone('sine', 95, 45, t, 0.17, 0.4); this._noiseHit(t, 0.09, 0.22, 520, 0.8);
  }
  toss() { const ctx = this._ok(); if (!ctx) return; const t = ctx.currentTime; this._tone('sine', 520, 620, t, 0.07, 0.12); }
  point(win = true) {
    const ctx = this._ok(); if (!ctx) return; const t = ctx.currentTime;
    if (win) { this._tone('sine', 660, 660, t, 0.14, 0.2); this._tone('sine', 880, 880, t + 0.1, 0.2, 0.2); }
    else { this._tone('triangle', 330, 260, t, 0.18, 0.16); }
  }
  game() {
    const ctx = this._ok(); if (!ctx) return; const t = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((f, i) => this._tone('sine', f, f, t + i * 0.1, 0.24, 0.2));
  }
  match() {
    const ctx = this._ok(); if (!ctx) return; const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this._tone('sine', f, f, t + i * 0.12, 0.34, 0.2));
    this._tone('triangle', 261.63, 261.63, t, 0.9, 0.12);
  }
  trainHit() { const ctx = this._ok(); if (!ctx) return; const t = ctx.currentTime; this._tone('sine', 880, 880, t, 0.12, 0.18); this._tone('sine', 1174.7, 1174.7, t + 0.08, 0.2, 0.18); }
  trainMiss() { const ctx = this._ok(); if (!ctx) return; const t = ctx.currentTime; this._tone('triangle', 220, 170, t, 0.2, 0.14); }
  levelUp() { const ctx = this._ok(); if (!ctx) return; const t = ctx.currentTime; [783.99, 987.77, 1174.7, 1567.98].forEach((f, i) => this._tone('sine', f, f, t + i * 0.08, 0.26, 0.18)); }
}
