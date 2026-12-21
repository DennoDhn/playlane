// Emberwake audio: everything is synthesized with WebAudio – generative music, ambience and SFX.
// iOS/Safari: the context is created/resumed inside the first user gesture (see unlock()).
import { BIOMES } from '../data/biomes.js';

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class AudioEngine {
  constructor() {
    this.ctx = null; this.ready = false;
    this.vol = { master: 0.8, music: 0.6, sfx: 0.8, ambient: 0.5 };
    this.mood = 'menu'; this.biome = 'moor'; this.intensity = 0; this.targetIntensity = 0;
    this.step = 0; this.nextTime = 0; this.chordIdx = 0; this.timer = null;
    this.lastPlay = {}; this.pickupCombo = 0; this.lastPickup = 0;
    this.muted = false;
  }

  unlock() {
    try {
      if (!this.ctx) this.init();
      if (this.ctx.state !== 'running') this.ctx.resume();
      // play a 1-sample silent buffer – required on older iOS to fully unlock output
      const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource();
      s.buffer = b; s.connect(this.ctx.destination); s.start(0);
    } catch (e) { /* audio unavailable */ }
  }

  init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.sfxBus = ctx.createGain(); this.ambBus = ctx.createGain();
    for (const b of [this.musicBus, this.sfxBus, this.ambBus]) b.connect(this.master);
    // reverb
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeIR(2.8, 2.2);
    const rvGain = ctx.createGain(); rvGain.gain.value = 0.55;
    this.reverb.connect(rvGain); rvGain.connect(this.master);
    this.musicVerb = ctx.createGain(); this.musicVerb.gain.value = 0.6; this.musicVerb.connect(this.reverb);
    this.sfxVerb = ctx.createGain(); this.sfxVerb.gain.value = 0.25; this.sfxVerb.connect(this.reverb);
    this.musicBus.connect(this.musicVerb); this.sfxBus.connect(this.sfxVerb);
    // feedback delay for arps
    this.delay = ctx.createDelay(1.0); this.delay.delayTime.value = 0.36;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2400;
    this.delay.connect(dl); dl.connect(fb); fb.connect(this.delay); dl.connect(this.musicBus);
    // noise
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.ready = true;
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
    this.startAmbience();
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
    });
  }

  makeIR(sec, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  setVolumes(v) { Object.assign(this.vol, v); this.applyVolumes(); }
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const m = this.muted ? 0 : this.vol.master;
    this.master.gain.setTargetAtTime(m, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vol.music * 0.5, t, 0.1);
    this.sfxBus.gain.setTargetAtTime(this.vol.sfx * 0.7, t, 0.05);
    this.ambBus.gain.setTargetAtTime(this.vol.ambient * 0.6, t, 0.2);
  }

  setMood(mood, biome) {
    if (biome && biome !== this.biome) { this.biome = biome; this.startAmbience(); }
    if (mood !== this.mood) { this.mood = mood; this.chordIdx = 0; }
  }
  setIntensity(v) { this.targetIntensity = Math.max(0, Math.min(1, v)); }

  // ---------------- music ----------------
  musicDef() {
    const B = BIOMES[this.biome] || BIOMES.moor;
    const M = B.music;
    if (this.mood === 'menu') return { root: 50, scale: [0, 2, 3, 7, 9], tempo: 66, prog: [0, 3, 5, 2] };
    if (this.mood === 'victory') return { root: 53, scale: [0, 2, 4, 7, 9], tempo: 72, prog: [0, 3, 4, 0] };
    if (this.mood === 'dead') return { root: 45, scale: [0, 3, 5, 7, 10], tempo: 50, prog: [0, 0, 5, 3] };
    const boss = this.mood === 'boss';
    return { root: M.root, scale: M.scale, tempo: M.tempo * (boss ? 1.22 : 1), prog: boss ? [0, 0, 5, 6] : [0, 4, 2, 5] };
  }
  note(def, degree, oct = 0) {
    const sc = def.scale, n = sc.length;
    const o = Math.floor(degree / n);
    return def.root + sc[((degree % n) + n) % n] + 12 * (o + oct);
  }
  schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.intensity += (this.targetIntensity - this.intensity) * 0.05;
    const def = this.musicDef();
    const spb = 60 / def.tempo / 4; // 16th
    while (this.nextTime < this.ctx.currentTime + 0.14) {
      this.playStep(def, this.step, this.nextTime, spb);
      this.nextTime += spb;
      this.step++;
    }
  }
  playStep(def, step, t, spb) {
    const bar = Math.floor(step / 16), s16 = step % 16;
    const chord = def.prog[Math.floor(bar / 2) % def.prog.length];
    const I = this.mood === 'boss' ? 1 : this.mood === 'menu' ? 0.15 : this.intensity;
    const boss = this.mood === 'boss';
    // pad every 2 bars
    if (s16 === 0 && bar % 2 === 0) {
      const len = spb * 32;
      for (const deg of [0, 2, 4]) this.pad(mtof(this.note(def, chord + deg, deg === 0 ? -1 : 0)), t, len, boss ? 0.05 : 0.06, boss ? 700 : 1100);
      if (this.mood === 'victory' || this.mood === 'menu') this.pad(mtof(this.note(def, chord + 6, 0)), t, len, 0.03, 1500);
    }
    if (this.mood === 'dead') { if (s16 === 0 && bar % 2 === 0) this.bell(mtof(this.note(def, chord, 1)), t, 0.05); return; }
    // bass
    const bassHit = boss ? s16 % 2 === 0 : (s16 === 0 || s16 === 10 || (I > 0.5 && s16 === 6));
    if (bassHit && this.mood !== 'menu') this.bass(mtof(this.note(def, chord, -2)), t, spb * (boss ? 1.6 : 3), boss ? 0.16 : 0.13);
    // arp
    if (I > 0.18 || this.mood === 'menu' || this.mood === 'victory') {
      const pattern = [0, 2, 4, 2, 5, 4, 2, 4];
      const every = this.mood === 'menu' ? 4 : 2;
      if (s16 % every === 0) {
        const k = (s16 / every + bar * 3) % pattern.length;
        if (this.mood !== 'menu' || Math.random() < 0.55) this.pluck(mtof(this.note(def, chord + pattern[k], 1)), t, this.mood === 'menu' ? 0.035 : 0.04 + I * 0.02);
      }
    }
    // bell motifs
    if ((this.mood === 'menu' || this.mood === 'victory') && s16 === 8 && Math.random() < 0.5) this.bell(mtof(this.note(def, chord + [4, 6, 7][bar % 3], 2)), t, 0.04);
    // drums
    if (I > 0.5 || boss) {
      if (s16 === 0 || s16 === 8 || (boss && s16 === 12)) this.kick(t, boss ? 0.5 : 0.35);
      if (s16 % 4 === 2) this.hat(t, 0.05 + I * 0.03);
      if (boss && s16 === 4) this.tom(t, 0.18);
      if (s16 === 12 && I > 0.8) this.snare(t, 0.12);
    }
  }
  env(g, t, a, peak, dur, rel) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(0.0001, t + Math.max(a, dur), rel);
  }
  pad(f, t, len, vol, cut) {
    const c = this.ctx;
    const g = c.createGain(), flt = c.createBiquadFilter();
    flt.type = 'lowpass'; flt.frequency.setValueAtTime(cut * 0.5, t); flt.frequency.linearRampToValueAtTime(cut, t + len * 0.5); flt.Q.value = 0.7;
    flt.connect(g); g.connect(this.musicBus);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 1.6); g.gain.setValueAtTime(vol, t + len - 0.6); g.gain.linearRampToValueAtTime(0.0001, t + len + 1.4);
    for (const det of [-7, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.connect(flt); o.start(t); o.stop(t + len + 1.5);
    }
  }
  bass(f, t, len, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), flt = c.createBiquadFilter();
    o.type = 'triangle'; o.frequency.value = f;
    flt.type = 'lowpass'; flt.frequency.value = 420;
    o.connect(flt); flt.connect(g); g.connect(this.musicBus);
    this.env(g, t, 0.01, vol, len * 0.6, 0.12);
    o.start(t); o.stop(t + len + 0.6);
  }
  pluck(f, t, vol) {
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2;
    const g2 = c.createGain(); g2.gain.value = 0.3;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(this.musicBus); g.connect(this.delay);
    this.env(g, t, 0.005, vol, 0.02, 0.18);
    o.start(t); o2.start(t); o.stop(t + 1.2); o2.stop(t + 1.2);
  }
  bell(f, t, vol, bus) {
    const c = this.ctx, car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
    car.frequency.value = f; mod.frequency.value = f * 3.5; mg.gain.setValueAtTime(f * 2.5, t); mg.gain.exponentialRampToValueAtTime(1, t + 2.5);
    mod.connect(mg); mg.connect(car.frequency); car.connect(g); g.connect(bus || this.musicBus); g.connect(this.delay);
    this.env(g, t, 0.003, vol, 0.01, 0.9);
    car.start(t); mod.start(t); car.stop(t + 4); mod.stop(t + 4);
  }
  noiseSrc(t, dur) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    s.start(t, Math.random() * 1.5); s.stop(t + dur);
    return s;
  }
  kick(t, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    o.connect(g); g.connect(this.musicBus);
    this.env(g, t, 0.002, vol, 0.02, 0.09);
    o.start(t); o.stop(t + 0.5);
  }
  hat(t, vol) {
    const c = this.ctx, s = this.noiseSrc(t, 0.08), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'highpass'; f.frequency.value = 7000;
    s.connect(f); f.connect(g); g.connect(this.musicBus);
    this.env(g, t, 0.001, vol, 0.005, 0.025);
  }
  snare(t, vol) {
    const c = this.ctx, s = this.noiseSrc(t, 0.25), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
    s.connect(f); f.connect(g); g.connect(this.musicBus);
    this.env(g, t, 0.001, vol, 0.01, 0.07);
  }
  tom(t, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.3);
    o.connect(g); g.connect(this.musicBus);
    this.env(g, t, 0.003, vol, 0.03, 0.12);
    o.start(t); o.stop(t + 0.6);
  }

  // ---------------- ambience ----------------
  startAmbience() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    if (this.amb) { const old = this.amb; old.g.gain.setTargetAtTime(0.0001, t, 0.8); setTimeout(() => { try { old.src.stop(); old.lfo.stop(); } catch {} }, 4000); }
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass';
    const base = { moor: 380, archive: 700, grove: 900, clock: 300, eclipse: 160 }[this.biome] || 400;
    f.frequency.value = base; f.Q.value = 0.6;
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = base * 0.5;
    lfo.connect(lg); lg.connect(f.frequency);
    const g = c.createGain(); g.gain.value = 0.0001; g.gain.setTargetAtTime(0.16, t, 1.5);
    src.connect(f); f.connect(g); g.connect(this.ambBus);
    src.start(); lfo.start();
    this.amb = { src, lfo, g };
    clearInterval(this.ambTimer);
    this.ambTimer = setInterval(() => this.ambientEvent(), 1300);
  }
  ambientEvent() {
    if (!this.ctx || this.ctx.state !== 'running' || Math.random() > 0.45) return;
    const c = this.ctx, t = c.currentTime + Math.random() * 0.5;
    const out = this.ambBus;
    switch (this.biome) {
      case 'moor': { // crickets
        for (let i = 0; i < 3; i++) this.tone(4200 + Math.random() * 300, t + i * 0.07, 0.03, 0.02, 'sine', out);
        break;
      }
      case 'archive': { // drips
        const f0 = 900 + Math.random() * 700;
        const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 2.2, t + 0.06);
        o.connect(g); g.connect(out); this.env(g, t, 0.002, 0.07, 0.01, 0.05); o.start(t); o.stop(t + 0.3);
        break;
      }
      case 'grove': { // distant bird / rustle
        if (Math.random() < 0.5) { const f0 = 1800 + Math.random() * 900; for (let i = 0; i < 2; i++) { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f0, t + i * 0.18); o.frequency.linearRampToValueAtTime(f0 * 1.3, t + i * 0.18 + 0.1); o.connect(g); g.connect(out); this.env(g, t + i * 0.18, 0.01, 0.03, 0.05, 0.04); o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.4); } }
        break;
      }
      case 'clock': { // ticking
        for (let i = 0; i < 4; i++) this.click(t + i * 0.5, 0.05, out);
        break;
      }
      case 'eclipse': { this.tone(55 + Math.random() * 10, t, 2.5, 0.05, 'sine', out); break; }
    }
  }
  tone(f, t, dur, vol, type = 'sine', bus) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = f;
    o.connect(g); g.connect(bus || this.sfxBus);
    this.env(g, t, Math.min(0.01, dur * 0.2), vol, dur * 0.3, dur * 0.3);
    o.start(t); o.stop(t + dur + 1);
    return o;
  }
  click(t, vol, bus) {
    const c = this.ctx, s = this.noiseSrc(t, 0.03), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 4;
    s.connect(f); f.connect(g); g.connect(bus || this.sfxBus);
    this.env(g, t, 0.001, vol, 0.003, 0.01);
  }
  noiseBurst(t, dur, vol, type, freq, q = 1, sweepTo) {
    const c = this.ctx, s = this.noiseSrc(t, dur + 0.3), f = c.createBiquadFilter(), g = c.createGain();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfxBus);
    this.env(g, t, 0.004, vol, dur * 0.3, dur * 0.35);
  }

  // ---------------- sfx ----------------
  can(name, minGap) {
    const now = this.ctx.currentTime;
    if ((this.lastPlay[name] || 0) + minGap > now) return false;
    this.lastPlay[name] = now;
    return true;
  }
  sfx(name, o = {}) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const c = this.ctx, t = c.currentTime + 0.005;
    const r = (a, b) => a + Math.random() * (b - a);
    switch (name) {
      case 'mote': if (this.can(name, 0.06)) { const o1 = c.createOscillator(), g = c.createGain(); o1.type = 'sine'; o1.frequency.setValueAtTime(r(700, 900), t); o1.frequency.exponentialRampToValueAtTime(r(1500, 1800), t + 0.07); o1.connect(g); g.connect(this.sfxBus); this.env(g, t, 0.003, 0.05, 0.02, 0.03); o1.start(t); o1.stop(t + 0.2); } break;
      case 'lance': if (this.can(name, 0.08)) { this.noiseBurst(t, 0.18, 0.1, 'highpass', 5000, 1, 2000); this.tone(r(1200, 1300), t, 0.1, 0.03, 'sine'); } break;
      case 'rime': if (this.can(name, 0.2)) { this.noiseBurst(t, 0.45, 0.12, 'bandpass', 3000, 2, 600); for (let i = 0; i < 3; i++) this.tone(2600 + i * 400, t + i * 0.04, 0.2, 0.02, 'sine'); } break;
      case 'spark': if (this.can(name, 0.07)) { this.noiseBurst(t, 0.12, 0.13, 'bandpass', 2500, 3, 5000); this.tone(r(140, 180), t, 0.08, 0.05, 'square'); } break;
      case 'bell': if (this.can(name, 0.25)) this.bell(r(520, 560), t, 0.08, this.sfxBus); break;
      case 'strike': if (this.can(name, 0.05)) { this.noiseBurst(t, 0.25, 0.16, 'lowpass', 3000, 1, 200); this.tone(70, t, 0.25, 0.12, 'sine'); } break;
      case 'prism': if (this.can(name, 0.3)) { const o1 = c.createOscillator(), g = c.createGain(); o1.type = 'sine'; o1.frequency.setValueAtTime(600, t); o1.frequency.linearRampToValueAtTime(1300, t + 0.6); o1.connect(g); g.connect(this.sfxBus); this.env(g, t, 0.05, 0.05, 0.5, 0.2); o1.start(t); o1.stop(t + 1.5); } break;
      case 'thorn': if (this.can(name, 0.15)) { this.noiseBurst(t, 0.1, 0.12, 'bandpass', 1200, 4, 500); this.tone(220, t, 0.06, 0.05, 'triangle'); } break;
      case 'hit': if (this.can(name, 0.04)) this.noiseBurst(t, 0.05, 0.05, 'bandpass', r(1500, 2500), 2); break;
      case 'kill': if (this.can(name, 0.035)) { const o1 = c.createOscillator(), g = c.createGain(); o1.type = 'sine'; o1.frequency.setValueAtTime(r(320, 420), t); o1.frequency.exponentialRampToValueAtTime(70, t + 0.12); o1.connect(g); g.connect(this.sfxBus); this.env(g, t, 0.002, o.big ? 0.22 : 0.09, 0.02, 0.06); o1.start(t); o1.stop(t + 0.4); this.noiseBurst(t, 0.08, o.big ? 0.12 : 0.04, 'lowpass', 1800, 1); } break;
      case 'pickup': {
        if (!this.can(name, 0.03)) break;
        const now = c.currentTime;
        this.pickupCombo = now - this.lastPickup < 0.5 ? Math.min(this.pickupCombo + 1, 18) : 0;
        this.lastPickup = now;
        const sc = [0, 2, 4, 7, 9];
        const k = this.pickupCombo;
        const m = 79 + sc[k % 5] + 12 * Math.floor(k / 5) * 0.5;
        this.tone(mtof(Math.min(m, 100)), t, 0.09, 0.035, 'sine');
        break;
      }
      case 'glim': if (this.can(name, 0.05)) { this.tone(2093, t, 0.12, 0.04, 'triangle'); this.tone(2637, t + 0.05, 0.15, 0.035, 'triangle'); } break;
      case 'level': { const base = 72; [0, 4, 7, 12, 16].forEach((n, i) => this.tone(mtof(base + n), t + i * 0.06, 0.35, 0.07, 'triangle')); this.noiseBurst(t, 0.6, 0.05, 'highpass', 6000, 1); break; }
      case 'dash': this.noiseBurst(t, 0.22, 0.16, 'bandpass', 600, 1.5, 2600); break;
      case 'hurt': { const o1 = c.createOscillator(), g = c.createGain(); o1.type = 'sawtooth'; o1.frequency.setValueAtTime(160, t); o1.frequency.exponentialRampToValueAtTime(45, t + 0.25); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; o1.connect(f); f.connect(g); g.connect(this.sfxBus); this.env(g, t, 0.003, 0.24, 0.05, 0.1); o1.start(t); o1.stop(t + 0.6); break; }
      case 'brazier': { this.noiseBurst(t, 1.2, 0.25, 'lowpass', 300, 1, 4000); [0, 7, 12, 16].forEach((n, i) => this.tone(mtof(55 + n), t + 0.1 + i * 0.03, 2.2, 0.06, 'triangle')); break; }
      case 'bossIntro': { const o1 = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o1.type = 'sawtooth'; o1.frequency.setValueAtTime(55, t); o1.frequency.linearRampToValueAtTime(41, t + 2.2); f.type = 'lowpass'; f.frequency.setValueAtTime(120, t); f.frequency.linearRampToValueAtTime(900, t + 1.4); f.frequency.linearRampToValueAtTime(150, t + 2.4); o1.connect(f); f.connect(g); g.connect(this.sfxBus); this.env(g, t, 0.3, 0.3, 1.6, 0.4); o1.start(t); o1.stop(t + 3.5); this.noiseBurst(t, 2, 0.12, 'lowpass', 200, 1); break; }
      case 'bossPhase': this.noiseBurst(t, 0.8, 0.22, 'lowpass', 1200, 1, 100); this.tone(49, t, 1.2, 0.2, 'sawtooth'); break;
      case 'bossDie': { this.noiseBurst(t, 2.5, 0.35, 'lowpass', 2000, 1, 60); [0, 4, 7, 11, 14].forEach((n, i) => this.tone(mtof(60 + n), t + 0.4 + i * 0.12, 3, 0.06, 'triangle')); break; }
      case 'explode': if (this.can(name, 0.06)) { this.noiseBurst(t, 0.35, 0.16, 'lowpass', 1400, 1, 120); this.tone(60, t, 0.2, 0.1, 'sine'); } break;
      case 'chest': { [0, 4, 7, 12, 19].forEach((n, i) => this.tone(mtof(84 + n), t + i * 0.05, 0.3, 0.05, 'triangle')); break; }
      case 'relic': { [0, 3, 7, 10, 14].forEach((n, i) => this.bell(mtof(62 + n), t + i * 0.09, 0.05, this.sfxBus)); break; }
      case 'evolve': { [0, 7, 12, 19, 24, 28].forEach((n, i) => this.tone(mtof(60 + n), t + i * 0.08, 1.2, 0.07, 'triangle')); this.noiseBurst(t, 1.5, 0.1, 'highpass', 4000, 1); break; }
      case 'warn': if (this.can(name, 0.3)) { const o1 = c.createOscillator(), g = c.createGain(); o1.type = 'square'; o1.frequency.setValueAtTime(330, t); o1.frequency.linearRampToValueAtTime(660, t + 0.35); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; o1.connect(f); f.connect(g); g.connect(this.sfxBus); this.env(g, t, 0.02, 0.035, 0.25, 0.05); o1.start(t); o1.stop(t + 0.6); } break;
      case 'shot': if (this.can(name, 0.1)) { this.tone(r(260, 300), t, 0.12, 0.04, 'square'); } break;
      case 'eshoot': if (this.can(name, 0.15)) this.noiseBurst(t, 0.12, 0.06, 'bandpass', 500, 4, 200); break;
      case 'secret': this.bell(mtof(76), t, 0.08, this.sfxBus); this.bell(mtof(83), t + 0.25, 0.07, this.sfxBus); this.bell(mtof(88), t + 0.5, 0.07, this.sfxBus); break;
      case 'chime': this.bell(mtof(81), t, 0.05, this.sfxBus); this.bell(mtof(88), t + 0.12, 0.045, this.sfxBus); break;
      case 'banner': this.tone(mtof(64), t, 0.8, 0.05, 'triangle'); this.tone(mtof(71), t + 0.1, 0.8, 0.04, 'triangle'); break;
      case 'ui': this.click(t, 0.12); this.tone(1400, t, 0.05, 0.02, 'sine'); break;
      case 'uiHover': if (this.can(name, 0.05)) this.tone(2200, t, 0.03, 0.01, 'sine'); break;
      case 'uiOpen': this.noiseBurst(t, 0.3, 0.07, 'bandpass', 400, 1, 2400); break;
      case 'uiConfirm': this.tone(mtof(76), t, 0.2, 0.05, 'triangle'); this.tone(mtof(83), t + 0.07, 0.3, 0.05, 'triangle'); break;
      case 'buy': this.tone(mtof(88), t, 0.12, 0.05, 'triangle'); this.tone(mtof(95), t + 0.06, 0.2, 0.05, 'triangle'); break;
      case 'deny': this.tone(180, t, 0.15, 0.06, 'square'); break;
      case 'death': { this.tone(110, t, 2.5, 0.15, 'sawtooth'); this.noiseBurst(t, 2, 0.15, 'lowpass', 800, 1, 60); break; }
      case 'victory': { [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this.bell(mtof(60 + n), t + i * 0.15, 0.06, this.sfxBus)); break; }
      case 'riftEnter': this.noiseBurst(t, 1.2, 0.18, 'bandpass', 200, 2, 3000); break;
    }
  }

  // Map simulation fx to sounds.
  consume(fxList) {
    if (!this.ready) return;
    for (const f of fxList) {
      switch (f.k) {
        case 'shoot': this.sfx(f.w === 'mote' ? 'mote' : f.w); break;
        case 'kill': this.sfx('kill', { big: f.elite || f.boss }); break;
        case 'hit': this.sfx('hit'); break;
        case 'pickup': this.sfx('pickup'); break;
        case 'glim': this.sfx('glim'); break;
        case 'level': this.sfx('level'); break;
        case 'dash': this.sfx('dash'); break;
        case 'hurt': this.sfx('hurt'); break;
        case 'brazier': this.sfx('brazier'); break;
        case 'bossIntro': this.sfx('bossIntro'); break;
        case 'bossPhase': case 'eclipse': this.sfx('bossPhase'); break;
        case 'bossDie': this.sfx('bossDie'); break;
        case 'explode': case 'zoneHit': case 'starImpact': this.sfx('explode'); break;
        case 'strike': this.sfx('strike'); break;
        case 'chain': this.sfx('spark'); break;
        case 'chest': this.sfx('chest'); break;
        case 'evolve': this.sfx('evolve'); break;
        case 'warnLine': case 'laserWarn': this.sfx('warn'); break;
        case 'bossShot': this.sfx('shot'); break;
        case 'eshoot': this.sfx('eshoot'); break;
        case 'shockwave': this.sfx('bossPhase'); break;
        case 'secret': case 'rescue': case 'lore': this.sfx('secret'); break;
        case 'bell': this.sfx('bell'); break;
        case 'toll': this.sfx('bell'); break;
        case 'banner': this.sfx('banner'); break;
        case 'death': this.sfx('death'); break;
        case 'victory': this.sfx('victory'); break;
        case 'riftEnter': this.sfx('riftEnter'); break;
        case 'buy': this.sfx('buy'); break;
        case 'star': this.sfx('glim'); break;
      }
    }
  }
}

export const audio = new AudioEngine();
