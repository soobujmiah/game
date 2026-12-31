// Procedural WebAudio: every sound effect and the background music are
// synthesised at runtime — no audio files needed.

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.noiseBuffer = null;
    this.soundOn = true;
    this.musicOn = true;
    this.musicTimer = null;
    this.musicStep = 0;
    this.nextNoteTime = 0;
    this.tempo = 92;
  }

  // Must be called from a user gesture at least once.
  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.soundOn ? 0.55 : 0;
    this.sfxGain.connect(this.master);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicOn ? 0.3 : 0;
    this.musicGain.connect(this.master);

    // Pre-build a white-noise buffer used by explosions / hits.
    const len = this.ctx.sampleRate * 1.2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    if (this.musicOn) this.startMusic();
  }

  setSound(on) {
    this.soundOn = on;
    if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.02);
  }

  setMusic(on) {
    this.musicOn = on;
    if (!this.ctx) return;
    this.musicGain.gain.setTargetAtTime(on ? 0.3 : 0, this.ctx.currentTime, 0.05);
    if (on) this.startMusic();
    else this.stopMusic();
  }

  now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  tone({ freq = 440, freqEnd = null, dur = 0.15, type = "sine", gain = 0.3, when = 0, attack = 0.005, detune = 0, pan = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t + dur);
    if (detune) osc.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = g;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      node = p;
    }
    osc.connect(g);
    node.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  noise({ dur = 0.3, gain = 0.4, when = 0, filterFreq = 1200, filterEnd = null, type = "lowpass", Q = 1 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(filterFreq, t);
    if (filterEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, filterEnd), t + dur);
    f.Q.value = Q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  // ---- Sound effects -------------------------------------------------
  click() {
    this.tone({ freq: 660, freqEnd: 440, dur: 0.07, type: "square", gain: 0.12 });
  }
  hover() {
    this.tone({ freq: 900, dur: 0.04, type: "sine", gain: 0.05 });
  }
  coin() {
    this.tone({ freq: 1318, dur: 0.07, type: "square", gain: 0.14 });
    this.tone({ freq: 1760, dur: 0.14, type: "square", gain: 0.12, when: 0.06 });
  }
  jump() {
    this.tone({ freq: 300, freqEnd: 720, dur: 0.16, type: "sine", gain: 0.2 });
  }
  land() {
    this.noise({ dur: 0.08, gain: 0.12, filterFreq: 500 });
  }
  hit() {
    this.noise({ dur: 0.18, gain: 0.35, filterFreq: 1400, filterEnd: 200 });
    this.tone({ freq: 180, freqEnd: 60, dur: 0.22, type: "sawtooth", gain: 0.22 });
  }
  explode() {
    this.noise({ dur: 0.5, gain: 0.5, filterFreq: 2200, filterEnd: 120, Q: 0.7 });
    this.tone({ freq: 140, freqEnd: 40, dur: 0.5, type: "sine", gain: 0.35 });
  }
  powerup() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone({ freq: f, dur: 0.1, type: "triangle", gain: 0.16, when: i * 0.05 }));
  }
  laser() {
    this.tone({ freq: 1400, freqEnd: 300, dur: 0.12, type: "sawtooth", gain: 0.12 });
  }
  bounce() {
    this.tone({ freq: 220, freqEnd: 440, dur: 0.09, type: "square", gain: 0.14 });
  }
  tick() {
    this.tone({ freq: 1200, dur: 0.03, type: "square", gain: 0.1 });
  }
  count() {
    this.tone({ freq: 880, dur: 0.1, type: "sine", gain: 0.2 });
  }
  go() {
    this.tone({ freq: 1320, dur: 0.25, type: "sine", gain: 0.24 });
  }
  gameover() {
    [440, 349, 262, 196].forEach((f, i) => this.tone({ freq: f, dur: 0.22, type: "triangle", gain: 0.2, when: i * 0.14 }));
  }
  win() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone({ freq: f, dur: 0.18, type: "triangle", gain: 0.2, when: i * 0.09 }));
  }
  flip() {
    this.tone({ freq: 520, freqEnd: 900, dur: 0.08, type: "sine", gain: 0.12 });
  }
  match() {
    this.tone({ freq: 1046, dur: 0.1, type: "sine", gain: 0.16 });
    this.tone({ freq: 1568, dur: 0.16, type: "sine", gain: 0.14, when: 0.07 });
  }
  whoosh() {
    this.noise({ dur: 0.25, gain: 0.2, filterFreq: 600, filterEnd: 2600, type: "bandpass", Q: 1.5 });
  }

  // ---- Background music ---------------------------------------------
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.musicStep = 0;
    this.musicTimer = setInterval(() => this._schedule(), 200);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  _schedule() {
    if (!this.ctx) return;
    const beat = 60 / this.tempo;
    const stepDur = beat / 2; // eighth notes
    while (this.nextNoteTime < this.ctx.currentTime + 0.4) {
      this._playStep(this.musicStep, this.nextNoteTime, stepDur);
      this.nextNoteTime += stepDur;
      this.musicStep = (this.musicStep + 1) % 64;
    }
  }

  _playStep(step, t, stepDur) {
    const when = t - this.ctx.currentTime;
    const bar = Math.floor(step / 8) % 4;
    const roots = [110, 87.31, 130.81, 98]; // A2, F2, C3, G2
    const chords = [
      [220, 261.63, 329.63], // Am
      [174.61, 220, 261.63], // F
      [261.63, 329.63, 392], // C
      [196, 246.94, 293.66], // G
    ];
    const root = roots[bar];
    const chord = chords[bar];

    // Pad at the start of each bar
    if (step % 8 === 0) {
      chord.forEach((f, i) => {
        this._pad(f, when, stepDur * 8, i);
      });
      this._bass(root, when, stepDur * 2);
    }
    if (step % 8 === 4) this._bass(root * 1.5, when, stepDur * 1.5);

    // Arpeggio, every other eighth note, quiet
    if (step % 2 === 0) {
      const f = chord[(step / 2) % 3] * 2;
      this._arp(f, when, stepDur * 1.4);
    }
    // Soft hat
    if (step % 2 === 1) this._hat(when, stepDur);
  }

  _pad(freq, when, dur, idx) {
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    osc.type = "sawtooth";
    osc.frequency.value = freq;
    osc.detune.value = (idx - 1) * 6;
    f.type = "lowpass";
    f.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + dur * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    osc.connect(f);
    f.connect(g);
    g.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  _bass(freq, when, dur) {
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  _arp(freq, when, dur) {
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  _hat(when, dur) {
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 7000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(f);
    f.connect(g);
    g.connect(this.musicGain);
    src.start(t);
    src.stop(t + 0.08);
  }
}

export const Audio = new AudioEngine();
