// Game controller: owns the loop, the current run, the profile and screen flow.
import { createRun, deserializeRun, serializeRun, setupStage, dailySeed, ensureRuntime, DT } from './sim/state.js';
import { step } from './sim/update.js';
import { botInput, botResolve } from './sim/bot.js';
import { makePathOptions } from './sim/choices.js';
import { Renderer } from './render/renderer.js';
import { audio } from './audio/audio.js';
import { Input } from './input.js';
import { Hud } from './ui/hud.js';
import { DevCenter } from './ui/devcenter.js';
import { DevAPI } from './dev/api.js';
import * as SCR from './ui/screens.js';
import { el, L, uiIcon } from './ui/dom.js';
import { setLang, detectLang } from './core/i18n.js';
import { loadSettings, saveSettings, ensureSlot, saveSlot, setDevNamespace, getNamespace } from './save/storage.js';
import { defaultProfile, migrateProfile } from './save/profile.js';
import { applyRunToProfile, rescuableLanterns, loreAvailable } from './save/meta.js';
import { LANTERN_ORDER } from './data/lanterns.js';
import { MIDDLE_BIOMES } from './data/biomes.js';
import { hashString } from './core/rng.js';

const SCREENS = {
  boot: SCR.bootScreen, title: SCR.titleScreen, select: SCR.selectScreen, constellation: SCR.constellationScreen,
  codex: SCR.codexScreen, settings: SCR.settingsScreen,
};

export class Game {
  constructor(canvas, ui) {
    this.canvas = canvas; this.ui = ui;
    const q = new URLSearchParams(location.search);
    this.dev = q.has('dev') || safeGet('emberwake.devmode') === '1';
    setDevNamespace(this.dev);
    this.settings = loadSettings();
    window.__settings = this.settings;
    setLang(this.settings.lang || detectLang());
    this.profile = ensureSlot(this.settings.activeSlot | 0);
    this.renderer = new Renderer(canvas, this.settings);
    this.audio = audio;
    this.input = new Input(canvas, ui);
    this.input.onPause = () => { if (this.mode === 'run') this.togglePause(); };
    this.hud = new Hud(this, ui);
    this.toasts = el('<div class="toasts" style="z-index:8"></div>');
    ui.appendChild(this.toasts);
    this.mode = 'menu'; this.run = null; this.demo = null; this.screen = null;
    this.paused = false; this.overlay = null;
    this.timeScale = 1; this.acc = 0; this.last = performance.now();
    this.fps = 60; this.frameMs = 0; this.saveT = 0; this.endT = 0;
    this.perfWin = []; this.quality = 'high';
    this.applySettings(true);
    this.devHost = this.makeDevHost();
    if (this.dev) this.initDev();
    window.addEventListener('resize', () => this.renderer.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'run') { if (!this.paused && !this.run?.pause) this.togglePause(true); this.suspendRun(); }
    });
    window.addEventListener('pagehide', () => { if (this.mode === 'run') this.suspendRun(); });
    // first interaction anywhere unlocks audio (iOS/Safari)
    const unlock = () => { this.audio.unlock(); this.applyVolumes(); };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    this.newDemo();
    this.show('boot');
    requestAnimationFrame((t) => this.loop(t));
    window.__game = this;
  }

  // ---------------- settings & profile ----------------
  applySettings(initial) {
    const st = this.settings;
    window.__settings = st;
    saveSettings(st);
    this.applyVolumes();
    let q = st.quality;
    if (q === 'auto') q = initial ? (matchMedia('(pointer: coarse)').matches ? 'medium' : 'high') : this.quality;
    this.quality = q;
    this.renderer.settings = st;
    this.renderer.setQuality(q);
    this.renderer.resize();
    this.input.mode = st.joystick;
  }
  applyVolumes() { const st = this.settings; this.audio.setVolumes({ master: st.master, music: st.music, sfx: st.sfx, ambient: st.ambient }); }
  saveProfile() { saveSlot(this.settings.activeSlot | 0, this.profile); }
  switchSlot(i, fresh) {
    if (this.mode === 'run') return;
    this.settings.activeSlot = i; saveSettings(this.settings);
    this.profile = fresh ? defaultProfile(`Slot ${i + 1}`) : ensureSlot(i);
    if (fresh) this.saveProfile();
  }
  resetProfile() { this.profile = defaultProfile(`Slot ${(this.settings.activeSlot | 0) + 1}`); this.saveProfile(); }
  setDev(v) {
    safeSet('emberwake.devmode', v ? '1' : '0');
    const u = new URL(location.href);
    if (v) u.searchParams.set('dev', '1'); else u.searchParams.delete('dev');
    location.href = u.toString();
  }
  toastBox() { return this.toasts; }
  /** Re-renders the current menu screen so profile changes become visible immediately. */
  refreshScreen() {
    if (this.mode !== 'menu' || !this.screenName || this.screenName === 'boot' || this.overlay) return;
    const old = this.screen;
    old?._cleanup?.(); old?.remove();
    this.screen = SCREENS[this.screenName](this);
    this.ui.appendChild(this.screen);
  }

  // ---------------- developer control center ----------------
  /** Host interface the DevAPI uses to read and replace game state. */
  makeDevHost() {
    const g = this;
    return {
      getRun: () => (g.mode === 'run' ? g.run : null),
      setRun(s) {
        if (!s) { if (g.mode === 'run') { g.run = null; g.show('title'); } return; }
        if (g.mode === 'run') { ensureRuntime(s); g.run = s; g.hud.closeModal(); g.renderer.cam.x = s.p.x; g.renderer.cam.y = s.p.y; g.onStageChange(); }
        else g.beginRun(s);
      },
      getProfile: () => g.profile,
      setProfile(p, noSave) { g.profile = migrateProfile(p); if (!noSave) g.saveProfile(); g.refreshScreen(); },
      saveProfile: () => { g.saveProfile(); g.refreshScreen(); },
      activeSlot: () => g.settings.activeSlot | 0,
      switchSlot: (i) => { if (g.mode === 'run') throw new Error('Während einer Reise nicht möglich'); g.switchSlot(i); g.refreshScreen(); },
      startRun: (o) => { if (g.paused) { g.paused = false; g.closeOverlay(); } g.startRun(o); return g.run; },
      onStageChange: () => g.onStageChange(),
    };
  }
  initDev() {
    const api = this.devApi = new DevAPI(this.devHost);
    this.devCenter = new DevCenter(this, this.ui, api);
    window.__dev = api;
    const rec = (kind, msg) => api.record(kind, msg);
    window.addEventListener('error', (e) => rec('error', `JS-Fehler: ${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
    window.addEventListener('unhandledrejection', (e) => rec('error', 'Unbehandelte Promise-Ablehnung: ' + (e.reason?.message || e.reason)));
    api.record('event', `Entwicklermodus aktiv · Namensraum ${getNamespace()}`);
  }
  /** Gameplay notifications → event log (developer mode only). */
  logFx(list) {
    const api = this.devApi;
    for (const f of list) {
      const m = FX_LOG[f.k];
      if (m) api.record('event', m(f));
    }
  }

  // ---------------- screens ----------------
  show(name, opts) {
    this.closeOverlay();
    if (this.screen) {
      const old = this.screen;
      old._cleanup?.();
      old.classList.add('out');
      setTimeout(() => old.remove(), 300);
    }
    if (this.mode !== 'menu') this.toMenu();
    this.screenName = name;
    this.screen = SCREENS[name](this, opts);
    this.ui.appendChild(this.screen);
    if (name !== 'boot') this.audio.setMood('menu', this.demo?.biome);
  }
  toMenu() {
    this.mode = 'menu';
    this.hud.unmount();
    this.input.enabled = false; this.input.release();
    this.run = null; this.paused = false;
    this.newDemo();
  }
  closeOverlay() { this.overlay?._cleanup?.(); this.overlay?.remove(); this.overlay = null; }
  openSettingsOverlay() {
    this.closeOverlay();
    this.overlay = SCR.settingsScreen(this, { onClose: () => { this.closeOverlay(); this.overlay = SCR.pauseScreen(this); this.ui.appendChild(this.overlay); } });
    this.ui.appendChild(this.overlay);
  }

  // ---------------- demo (title background) ----------------
  newDemo() {
    const lantern = LANTERN_ORDER[(Math.random() * LANTERN_ORDER.length) | 0];
    const d = createRun({ mode: 'demo', lantern, talents: { k_might: 5, k_area: 5, b_hp: 5 }, seed: (Math.random() * 1e9) >>> 0 });
    const biomes = ['moor', ...MIDDLE_BIOMES, 'eclipse'];
    setupStage(d, biomes[(Math.random() * biomes.length) | 0]);
    d.p.god = true;
    this.demo = d;
    this.renderer.cam.x = d.p.x; this.renderer.cam.y = d.p.y;
  }

  // ---------------- runs ----------------
  startRun({ lantern = 'wisp', gloom = 0, mode = 'normal', seed } = {}) {
    const p = this.profile;
    const s = createRun({ lantern, gloom, mode, seed, talents: p.talents, rescuable: rescuableLanterns(p), loreAvail: loreAvailable(p), dev: this.dev });
    p.last = { lantern, gloom };
    this.beginRun(s);
    this.suspendRun();
  }
  startDaily() {
    const d = dailySeed();
    const lantern = LANTERN_ORDER[hashString('lantern' + d.key) % LANTERN_ORDER.length];
    this.dailyKey = d.key;
    this.startRun({ lantern, gloom: 2, mode: 'daily', seed: d.seed });
  }
  resumeRun() {
    try {
      const s = deserializeRun(this.profile.suspended);
      if (s.mode === 'daily') this.dailyKey = s.dailyKey || dailySeed().key;
      this.beginRun(s);
      this.togglePause(true);
    } catch (e) {
      console.warn('Could not resume run', e);
      this.profile.suspended = null; this.saveProfile();
      this.show('title');
    }
  }
  beginRun(s) {
    if (s.mode === 'daily' && !s.dailyKey) s.dailyKey = this.dailyKey;
    if (this.screen) { this.screen._cleanup?.(); this.screen.remove(); this.screen = null; }
    this.closeOverlay();
    ensureRuntime(s);
    this.run = s; this.mode = 'run'; this.paused = false; this.endT = 0; this.saveT = 0; this.acc = 0;
    this.hud.mount();
    this.input.enabled = true;
    this.renderer.cam.x = s.p.x; this.renderer.cam.y = s.p.y;
    this.renderer.parts.clear?.();
    this.lastBiome = null;
    this.audio.setMood('explore', s.biome);
    if (s.t < 1) s._fx.push({ k: 'stageStart', biome: s.biome, stage: s.stage });
  }
  suspendRun() {
    const s = this.run;
    if (!s || this.mode !== 'run' || s.phase === 'dead' || s.phase === 'victory') return;
    try {
      this.profile.suspended = serializeRun(s);
      this.saveProfile();
    } catch (e) { console.warn('autosave failed', e); }
  }
  togglePause(force) {
    if (this.mode !== 'run' || !this.run) return;
    const s = this.run;
    if (s.phase === 'dead' || s.phase === 'victory') return;
    if (s.pause && !this.paused) return; // a choice modal already halts the world
    const want = force ?? !this.paused;
    if (want === this.paused && !(want && !this.overlay)) return;
    this.paused = want;
    this.closeOverlay();
    if (want) {
      this.overlay = SCR.pauseScreen(this);
      this.ui.appendChild(this.overlay);
      this.input.release();
      this.suspendRun();
      this.audio.sfx('uiOpen');
    }
  }
  abandonRun() {
    const s = this.run;
    if (!s) return;
    this.closeOverlay();
    this.paused = false;
    s.phase = 'dead';
    this.finishRun();
  }
  finishRun() {
    const s = this.run;
    this.hud.unmount();
    this.input.enabled = false; this.input.release();
    const sum = applyRunToProfile(this.profile, s, s.mode === 'daily' ? (s.dailyKey || this.dailyKey) : null);
    this.saveProfile();
    this.mode = 'results';
    this.audio.setMood(s.phase === 'victory' ? 'victory' : 'dead');
    this.screenName = 'results';
    this.screen = SCR.resultsScreen(this, sum);
    this.ui.appendChild(this.screen);
  }
  continueEndless() {
    const s = this.run;
    if (!s) return;
    s.mode = 'endless'; s.endlessStart = s.stage; s.phase = 'cleared';
    s.bossesKilled = [];
    const keep = s.stats.maxLevel;
    s.stats = { kills: 0, dmg: 0, taken: 0, embers: 0, glimmer: 0, killsByType: {}, elites: 0, goldens: 0, evolutions: [], relicsFound: [], secrets: {}, lore: [], noHitBoss: false, rescued: [], maxLevel: keep, stagesCleared: 0, hitThisBoss: false };
    s.pause = { kind: 'path', options: makePathOptions(s) };
    if (this.screen) { this.screen.remove(); this.screen = null; }
    this.beginRun(s);
    this.suspendRun();
  }
  onStageChange() { if (this.run) this.audio.setMood(this.run.boss ? 'boss' : 'explore', this.run.biome); }

  // ---------------- loop ----------------
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.25) dt = 0.25;
    if (dt <= 0) return;
    this.fps += (1 / dt - this.fps) * 0.05;
    const t0 = performance.now();
    const s = this.mode === 'menu' ? this.demo : this.run;
    if (!s) return;

    this.steps = 0;
    if (this.mode === 'menu') this.stepDemo(dt);
    else if (this.mode === 'run') this.stepRun(dt);
    const t1 = performance.now();

    // effects
    if (s._fx && s._fx.length) {
      const list = s._fx;
      this.renderer.consume(s, list);
      if (this.mode === 'run') { this.audio.consume(list); this.hud.onFx(s, list); if (this.devApi) this.logFx(list); }
      s._fx = [];
    }
    this.renderer.render(s, dt);
    const t2 = performance.now();
    if (this.mode === 'run') {
      this.hud.update(s, dt);
      if (s.pause) this.hud.showModal(s); else if (this.hud.modalKind) this.hud.closeModal();
      this.input.enabled = !s.pause && !this.paused;
    }
    const t3 = performance.now();
    this.frameMs = t3 - t0;
    this.devCenter?.perf.push({ dt, sim: t1 - t0, render: t2 - t1, ui: t3 - t2, steps: this.steps });
    this.autoQuality(dt);
  }
  stepDemo(dt) {
    const d = this.demo;
    this.acc += dt;
    let n = 0;
    while (this.acc >= DT && n < 3) {
      if (d.pause) botResolve(d);
      step(d, botInput(d, 1), DT);
      this.acc -= DT; n++;
    }
    this.steps = n;
    if (this.acc > DT * 3) this.acc = 0;
    d.p.hp = d.S.maxHp;
    if (d.t > 75 || d.phase !== 'explore') this.newDemo();
  }
  stepRun(dt) {
    const s = this.run;
    // hitstop: freeze simulation for a few frames on heavy impacts
    if (this.renderer.hitstop > 0) { this.renderer.hitstop -= dt; return; }
    if (this.paused || s.pause || this.devApi?.sim.paused) { this.acc = 0; return; }
    if (s.phase === 'dead' || s.phase === 'victory') {
      this.endT += dt;
      if (this.endT > (s.phase === 'victory' ? 3.2 : 2.4)) this.finishRun();
      return;
    }
    const scale = this.devApi ? this.devApi.sim.timeScale : this.timeScale;
    const maxSteps = Math.max(6, Math.ceil(scale * 2) + 2);
    this.acc += dt * scale;
    let n = 0;
    const inp = this.input.read();
    while (this.acc >= DT && n < maxSteps) {
      step(s, inp, DT);
      inp.dash = false;
      this.acc -= DT; n++;
      if (s.pause || s.phase !== 'explore' && s.phase !== 'boss' && s.phase !== 'cleared') break;
    }
    if (this.acc > DT * maxSteps) this.acc = 0;
    this.steps = n;
    // music
    if (s.biome !== this.lastBiome) { this.lastBiome = s.biome; this.audio.setMood(s.boss ? 'boss' : 'explore', s.biome); }
    const mood = s.boss ? 'boss' : 'explore';
    if (this.audio.mood !== mood && s.phase !== 'dead') this.audio.setMood(mood);
    this.audio.setIntensity(s.boss ? 1 : Math.min(1, s.en.length / 140 + (s.dir.surgeT > 0 ? 0.3 : 0)));
    // autosave
    this.saveT += dt;
    if (this.saveT > 10) { this.saveT = 0; this.suspendRun(); }
  }
  autoQuality(dt) {
    if (this.settings.quality !== 'auto' || this.mode !== 'run') return;
    this.perfWin.push(dt);
    if (this.perfWin.length < 180) return;
    const avg = this.perfWin.reduce((a, b) => a + b, 0) / this.perfWin.length;
    this.perfWin = [];
    const order = ['low', 'medium', 'high'];
    const i = order.indexOf(this.quality);
    if (avg > 1 / 42 && i > 0) { this.quality = order[i - 1]; this.renderer.setQuality(this.quality); }
    else if (avg < 1 / 58 && i < 2 && this.frameMs < 6) { this.upgradeVotes = (this.upgradeVotes || 0) + 1; if (this.upgradeVotes > 4) { this.upgradeVotes = 0; this.quality = order[i + 1]; this.renderer.setQuality(this.quality); } }
  }
}

const FX_LOG = {
  level: (f) => `Stufenaufstieg${f.lv ? ' → ' + f.lv : ''}`, bossIntro: (f) => `Wächter erscheint: ${f.id || f.name || ''}`, bossDie: () => 'Wächter besiegt',
  brazier: () => 'Feuerschale entzündet', death: () => 'Laterne erloschen', victory: () => 'Sieg', stageStart: (f) => `Gebiet ${f.stage ?? ''}: ${f.biome ?? ''}`,
  relic: (f) => `Relikt erhalten: ${f.id ?? ''}`, evolve: (f) => `Glyphe entwickelt: ${f.id ?? ''}`, secret: (f) => `Geheimnis: ${f.id ?? f.kind ?? ''}`,
  rescue: (f) => `Laterne gerettet: ${f.lantern ?? ''}`, lore: (f) => `Fragment gefunden: ${f.id ?? ''}`, banner: (f) => `Ereignis: ${f.text}`, eliteSpawn: () => 'Elite erscheint', riftEnter: () => 'Riss betreten', bossPhase: (f) => `Wächter-Phase ${f.ph}`, shrine: () => 'Schrein benutzt', revive: () => 'Wiederbelebung',
};

function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
