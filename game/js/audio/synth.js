// 100% Copyright-Free Procedural Web Audio Engine for Palm Coast: Life & Hustle

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.musicGain = null;
    this.sfxGain = null;
    this.musicVol = 0.45;
    this.sfxVol = 0.75;
    this.station = 'baywave';
    this.step = 0;
    this.seqTimer = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.sirenOsc = null;
    this.sirenGain = null;
    this.sirenPhase = 0;
  }

  unlock() {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicVol;
    this.musicGain.connect(this.ctx.destination);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVol;
    this.sfxGain.connect(this.ctx.destination);

    this.unlocked = true;
    this._setupContinuousNodes();
    this._startSequencer();
  }

  setVolumes(musicVol, sfxVol) {
    this.musicVol = Math.max(0, Math.min(1, musicVol));
    this.sfxVol = Math.max(0, Math.min(1, sfxVol));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.05);
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.05);
    }
  }

  setStation(stationId) {
    this.station = stationId;
    this.step = 0;
  }

  _setupContinuousNodes() {
    if (!this.ctx) return;
    // Engine drone
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 52;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);
    this.engineOsc.start();

    // Police siren subtle oscillator
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenOsc.frequency.value = 640;
    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(this.sirenGain);
    this.sirenGain.connect(this.sfxGain);
    this.sirenOsc.start();
  }

  updateContinuous(inVehicle, speed, policeNearby, dt) {
    if (!this.unlocked || !this.ctx || !this.engineGain) return;
    const now = this.ctx.currentTime;
    if (inVehicle) {
      const freq = 48 + Math.min(130, speed * 0.22);
      this.engineOsc.frequency.setTargetAtTime(freq, now, 0.08);
      this.engineGain.gain.setTargetAtTime(0.055 + Math.min(0.05, speed * 0.0001), now, 0.08);
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.1);
    }

    if (policeNearby) {
      this.sirenPhase += dt * 4.5;
      const sirenFreq = 620 + Math.sin(this.sirenPhase) * 180;
      this.sirenOsc.frequency.setTargetAtTime(sirenFreq, now, 0.04);
      this.sirenGain.gain.setTargetAtTime(0.032, now, 0.08);
    } else {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.12);
    }
  }

  _startSequencer() {
    if (this.seqTimer) clearInterval(this.seqTimer);
    this.seqTimer = setInterval(() => {
      if (!this.unlocked || !this.ctx || this.ctx.state !== 'running') return;
      if (this.station === 'off' || this.musicVol <= 0.01) return;
      this._tickRadioStep();
    }, 150);
  }

  _tickRadioStep() {
    const s = this.step++ % 16;
    const t = this.ctx.currentTime;

    if (this.station === 'baywave') {
      // Original Sunset Synthwave pattern (C minor pentatonic / Dorian vibe)
      const bass = [65.41, 65.41, 77.78, 65.41, 58.27, 58.27, 73.42, 58.27, 51.91, 51.91, 65.41, 51.91, 58.27, 65.41, 77.78, 87.31];
      const arp = [261.63, 311.13, 392.0, 523.25, 293.66, 349.23, 440.0, 587.33];
      this._tone(bass[s], 'sawtooth', 0.12, 0.085, this.musicGain, 320);
      if (s % 2 === 0) {
        this._tone(arp[(s / 2) % arp.length], 'triangle', 0.11, 0.055, this.musicGain, 1400);
      }
      if (s % 4 === 0) this._kick(t, 0.11);
      if (s % 4 === 2) this._hat(t, 0.03);
    } else if (this.station === 'lofi') {
      // Mellow Solaria Chill Lo-Fi chords
      if (s % 4 === 0) {
        const chord = s < 8 ? [261.63, 329.63, 392.0, 493.88] : [220.0, 261.63, 329.63, 392.0];
        for (const f of chord) {
          this._tone(f, 'sine', 0.52, 0.032, this.musicGain, 900);
        }
        this._kick(t, 0.075);
      }
      if (s === 6 || s === 14) this._hat(t, 0.02);
    } else if (this.station === 'bass') {
      // NightRun FM energetic pulse
      const line = [55.0, 0, 55.0, 82.41, 65.41, 0, 73.42, 65.41, 55.0, 0, 55.0, 98.0, 73.42, 82.41, 65.41, 0];
      if (line[s] > 0) this._tone(line[s], 'square', 0.11, 0.065, this.musicGain, 450);
      if (s % 2 === 0) this._kick(t, 0.11);
      if (s % 2 === 1) this._hat(t, 0.035);
    }
  }

  _tone(freq, type, duration, gainVal, dest, cutoff = 2400) {
    if (!this.ctx || !dest) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(gainVal, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  _kick(t, vol = 0.12) {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.12);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  _hat(t, vol = 0.03) {
    if (!this.ctx || !this.musicGain) return;
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.04, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5000;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.musicGain);
    src.start(t);
  }

  playSfx(name) {
    if (!this.unlocked || !this.ctx || this.sfxVol <= 0.01) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    const t = this.ctx.currentTime;

    switch (name) {
      case 'tap':
        this._tone(540, 'sine', 0.05, 0.08, this.sfxGain);
        break;
      case 'cash':
        this._tone(880, 'triangle', 0.08, 0.14, this.sfxGain);
        setTimeout(() => this._tone(1318.5, 'triangle', 0.16, 0.14, this.sfxGain), 65);
        break;
      case 'success':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          setTimeout(() => this._tone(f, 'triangle', 0.22, 0.12, this.sfxGain), idx * 75);
        });
        break;
      case 'levelup':
        [440, 554.37, 659.25, 880].forEach((f, idx) => {
          setTimeout(() => this._tone(f, 'sine', 0.28, 0.14, this.sfxGain), idx * 80);
        });
        break;
      case 'blaster': {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(920, t);
        osc.frequency.exponentialRampToValueAtTime(240, t + 0.12);
        g.gain.setValueAtTime(0.11, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.14);
        break;
      }
      case 'swing':
        this._tone(220, 'sine', 0.09, 0.08, this.sfxGain);
        break;
      case 'hit':
        this._tone(125, 'square', 0.11, 0.15, this.sfxGain, 600);
        break;
      case 'crash':
        this._tone(90, 'sawtooth', 0.18, 0.18, this.sfxGain, 450);
        break;
      case 'horn':
        this._tone(349.23, 'sawtooth', 0.2, 0.11, this.sfxGain, 1100);
        this._tone(440, 'sawtooth', 0.2, 0.09, this.sfxGain, 1100);
        break;
      default:
        break;
    }
  }
}
