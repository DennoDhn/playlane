// Main renderer: terrain → actors → lightmap (multiply, with dynamic shadows) → emissive pass → overlays.
import { BIOMES } from '../data/biomes.js';
import { LANTERNS } from '../data/lanterns.js';
import { BOSSES } from '../data/bosses.js';
import { TAGS, GLYPHS } from '../data/glyphs.js';
import { ENEMIES } from '../data/enemies.js';
import { TAU, rgba, clamp } from '../core/math.js';
import { makeCanvas, domCanvas } from './canvas.js';
import { Terrain, CHUNK } from './terrain.js';
import { Particles } from './particles.js';
import { lightSprite, glowSprite, enemySprite, enemyPalette, obstacleSprite, EYES, EYE_COL, ENEMY_FRAMES, emberColor } from './sprites.js';
import { drawPlayer, drawPlayerEmissive, drawBoss, drawBossEmissive, drawBrazier, drawBrazierEmissive, drawEvent, drawEventEmissive, drawChest, lanternLayout } from './actors.js';
import { glyphParams } from '../sim/weapons.js';
import { WORLD_R } from '../sim/state.js';

const QUALITY = {
  low: { light: 0.22, shadows: false, particles: 450, terrain: 0.75, grain: false, eyes: true },
  medium: { light: 0.33, shadows: true, particles: 900, terrain: 1, grain: true, eyes: true },
  high: { light: 0.5, shadows: true, particles: 1600, terrain: 1.4, grain: true, eyes: true },
};
const TAG_COL = { flame: '#ff8a3d', frost: '#8fd8ff', storm: '#b49cff', radiance: '#ffe08a', verdant: '#8ee59a', void: '#b37bff' };

export class Renderer {
  constructor(canvas, settings) {
    this.cv = canvas;
    this.g = canvas.getContext('2d', { alpha: false });
    this.settings = settings;
    this.terrain = new Terrain();
    this.parts = new Particles();
    this.cam = { x: 0, y: 0, zoom: 1, shake: 0, kick: 0, tx: 0, ty: 0 };
    this.t = 0;
    this.bolts = []; this.warn = []; this.flashes = []; this.trail = [];
    this.hurtFlash = 0; this.whiteFlash = 0; this.hitstop = 0;
    this.banner = null;
    this.events = [];
    this.setQuality(settings.quality || 'high');
    this.resize();
  }
  setQuality(q) {
    this.Q = QUALITY[q] || QUALITY.high;
    this.parts.setMax(this.Q.particles);
    this.lm = null;
    this.terrain.key = '';
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * (this.settings.resScale || 1);
    const w = window.innerWidth, h = window.innerHeight;
    this.dpr = dpr; this.cssW = w; this.cssH = h;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.W = this.cv.width; this.H = this.cv.height;
    this.baseZoom = clamp(Math.min(w, h) / 500, 0.78, 2.1);
    this.lm = null;
    this.vignette = null;
    this.grain = null;
  }
  ensureLightmap() {
    if (this.lm) return;
    const q = this.Q.light;
    const lw = Math.max(32, Math.round(this.W * q)), lh = Math.max(32, Math.round(this.H * q));
    this.lm = makeCanvas(lw, lh); this.lg = this.lm.getContext('2d');
    this.pm = makeCanvas(lw, lh); this.pg = this.pm.getContext('2d');
    this.lq = lw / this.W;
  }

  // ------------- fx consumption -------------
  consume(s, fxList) {
    const P = this.parts, st = this.settings;
    for (const f of fxList) {
      switch (f.k) {
        case 'dmg':
          if (st.damageNumbers && this.parts.texts.length < 70) P.text(f.x + (Math.random() - 0.5) * 10, f.y, Math.round(f.v).toString(), f.crit ? '#ffe08a' : '#f3ecff', f.crit ? 17 : 12, f.crit ? 0.9 : 0.6);
          break;
        case 'hit':
          P.burst(f.x, f.y, 3, { kind: 'spark', col: TAG_COL[f.tag] || '#fff', speed: 220, life: 0.22, w: 1.5 });
          break;
        case 'kill': {
          const big = f.elite || f.boss;
          const pal = BIOMES[s.biome];
          P.burst(f.x, f.y, big ? 18 : 6, { kind: 'smoke', col: '#07060c', speed: 60, life: 0.7, size: f.r * 0.5, grow: 14, drag: 3, alpha: 0.8 });
          if (!f.quiet) P.burst(f.x, f.y, big ? 24 : 7, { kind: 'glow', col: pal.accent, speed: 140, life: 0.5, size: 3, up: 20 });
          P.burst(f.x, f.y, 2, { kind: 'glow', col: EYE_COL[f.type] || '#ffe3a0', speed: 40, life: 0.4, size: 3 });
          if (big) { this.shake(8); this.hitstop = Math.max(this.hitstop, 0.06); }
          break;
        }
        case 'shoot': break;
        case 'level':
          P.add({ kind: 'ring', x: f.x, y: f.y, size: 20, grow: 420, life: 0.6, col: '#ffe08a', w: 5 });
          P.burst(f.x, f.y, 30, { kind: 'glow', col: '#ffe08a', speed: 260, life: 0.8, size: 3.5 });
          break;
        case 'dash':
          P.burst(f.x, f.y, 10, { kind: 'glow', col: LANTERNS[s.lantern].col, speed: 80, life: 0.35, size: 3 });
          break;
        case 'hurt':
          this.hurtFlash = 1; this.shake(7); this.hitstop = Math.max(this.hitstop, 0.05);
          P.burst(f.x, f.y, 10, { kind: 'spark', col: '#ff5a5a', speed: 260, life: 0.3, w: 2 });
          break;
        case 'heal': P.text(f.x, f.y - 30, '+' + Math.round(f.v), '#8ee59a', 13, 0.9); P.burst(f.x, f.y, 8, { kind: 'glow', col: '#8ee59a', speed: 60, life: 0.7, size: 3, up: 40 }); break;
        case 'brazier':
          this.shake(10); this.whiteFlash = 0.5;
          P.add({ kind: 'ring', x: f.x, y: f.y, size: 30, grow: 700, life: 0.8, col: '#ffcf6b', w: 10 });
          P.burst(f.x, f.y - 40, 60, { kind: 'glow', col: '#ffb347', speed: 320, life: 1.1, size: 4, up: 60 });
          this.flashes.push({ x: f.x, y: f.y, r: 520, life: 0.8, max: 0.8, col: '#ffcf8a' });
          break;
        case 'bossIntro': this.shake(14); this.cam.kick = 0.12; break;
        case 'bossPhase': this.shake(16); this.whiteFlash = 0.6; P.add({ kind: 'ring', x: f.x, y: f.y, size: 40, grow: 900, life: 0.9, col: BOSSES[f.id].col, w: 12 }); break;
        case 'bossDie':
          this.shake(26); this.whiteFlash = 1; this.hitstop = 0.25;
          for (let i = 0; i < 3; i++) P.add({ kind: 'ring', x: f.x, y: f.y, size: 20 + i * 30, grow: 900 + i * 300, life: 1.2, col: i ? '#ffe08a' : BOSSES[f.id].col, w: 14 });
          P.burst(f.x, f.y, 140, { kind: 'glow', col: BOSSES[f.id].col, speed: 520, life: 1.6, size: 5 });
          P.burst(f.x, f.y, 60, { kind: 'smoke', col: '#06050a', speed: 200, life: 1.4, size: 20, grow: 30 });
          this.flashes.push({ x: f.x, y: f.y, r: 1400, life: 2.0, max: 2.0, col: '#fff2d0' });
          break;
        case 'chain': {
          this.bolts.push({ pts: f.pts, life: 0.16, max: 0.16, col: f.col });
          for (let i = 2; i < f.pts.length; i += 2) P.burst(f.pts[i], f.pts[i + 1], 3, { kind: 'spark', col: f.col, speed: 200, life: 0.2 });
          break;
        }
        case 'strike':
          this.bolts.push({ pts: [f.x + (Math.random() - 0.5) * 60, f.y - 600, f.x, f.y], life: 0.2, max: 0.2, col: '#d9ccff', w: 4 });
          P.add({ kind: 'ring', x: f.x, y: f.y, size: 6, grow: f.r * 6, life: 0.25, col: '#c9b6ff', w: 6 });
          P.burst(f.x, f.y, 8, { kind: 'spark', col: '#e6d9ff', speed: 300, life: 0.25 });
          this.flashes.push({ x: f.x, y: f.y, r: 160, life: 0.18, max: 0.18, col: '#c9b6ff' });
          break;
        case 'explode':
          P.add({ kind: 'ring', x: f.x, y: f.y, size: f.r * 0.2, grow: f.r * 4, life: 0.25, col: f.col, w: 8 });
          P.burst(f.x, f.y, 14, { kind: 'glow', col: f.col, speed: f.r * 3, life: 0.45, size: 4 });
          P.burst(f.x, f.y, 6, { kind: 'smoke', col: '#120a08', speed: 60, life: 0.6, size: 8, grow: 20 });
          this.flashes.push({ x: f.x, y: f.y, r: f.r * 2.5, life: 0.25, max: 0.25, col: f.col });
          if (f.enemy) this.shake(6);
          break;
        case 'nova': P.add({ kind: 'ring', x: f.x, y: f.y, size: 10, grow: f.r * 3, life: 0.35, col: f.col, w: 8 }); break;
        case 'wave': break;
        case 'warnLine': this.warn.push({ ...f, life: f.t, max: f.t }); break;
        case 'zoneHit': P.burst(f.x, f.y, 16, { kind: 'glow', col: f.col, speed: 200, life: 0.4, size: 4 }); P.burst(f.x, f.y, 10, { kind: 'shard', col: '#140c10', speed: 200, life: 0.5, size: 6 }); this.shake(4); break;
        case 'shockwave': this.shake(5); break;
        case 'charge': this.shake(5); break;
        case 'summon': P.burst(f.x, f.y, 30, { kind: 'smoke', col: '#050409', speed: 150, life: 0.8, size: 10, grow: 20 }); break;
        case 'evolve':
          this.whiteFlash = 0.7; this.shake(10);
          P.add({ kind: 'ring', x: f.x, y: f.y, size: 10, grow: 600, life: 1, col: TAG_COL[GLYPHS[f.id].tag], w: 12 });
          P.burst(f.x, f.y, 80, { kind: 'glow', col: TAG_COL[GLYPHS[f.id].tag], speed: 380, life: 1.2, size: 4 });
          break;
        case 'revive':
          this.whiteFlash = 1;
          P.burst(f.x, f.y, 90, { kind: 'glow', col: '#ffcf6b', speed: 400, life: 1.2, size: 5 });
          break;
        case 'starImpact':
          this.bolts.push({ pts: [f.x - 200, f.y - 700, f.x, f.y], life: 0.25, max: 0.25, col: '#fff2b0', w: 5 });
          P.add({ kind: 'ring', x: f.x, y: f.y, size: 8, grow: 300, life: 0.4, col: '#ffe08a', w: 6 });
          P.burst(f.x, f.y, 20, { kind: 'glow', col: '#fff2b0', speed: 220, life: 0.6, size: 4 });
          this.shake(4);
          break;
        case 'toll':
          P.add({ kind: 'ring', x: f.x, y: f.y, size: 20, grow: f.r * 2.4, life: 0.5, col: '#9ff0ff', w: 10 });
          break;
        case 'chest': P.burst(f.x, f.y, f.big ? 60 : 24, { kind: 'glow', col: '#ffd34d', speed: f.big ? 300 : 180, life: 0.9, size: 4, up: 40 }); break;
        case 'chestSmall': if (f.g) P.text(f.x, f.y - 40, '+' + f.g, '#ffd34d', 14, 1.1); break;
        case 'glim': break;
        case 'rescue': this.whiteFlash = 0.6; P.burst(f.x, f.y - 18, 70, { kind: 'glow', col: LANTERNS[f.lantern]?.col || '#fff', speed: 260, life: 1.4, size: 4, up: 60 }); break;
        case 'bell': P.add({ kind: 'ring', x: f.x, y: f.y - 10, size: 10, grow: 500, life: 1.2, col: '#9ff0ff', w: 6 }); break;
        case 'secret': this.whiteFlash = 0.4; break;
        case 'riftEnter': this.whiteFlash = 0.8; break;
        case 'eclipse': this.whiteFlash = 0.8; this.shake(20); break;
        case 'stageStart': this.cam.kick = 0.08; this.terrain.key = ''; this.trail.length = 0; break;
        case 'death': this.shake(16); P.burst(f.x, f.y, 80, { kind: 'glow', col: LANTERNS[s.lantern].col, speed: 160, life: 2, size: 4, up: 30 }); break;
        case 'eshoot': P.burst(f.x, f.y, 3, { kind: 'glow', col: '#9fe870', speed: 60, life: 0.3, size: 3 }); break;
      }
    }
  }
  shake(v) { if (this.settings.shake !== false) this.cam.shake = Math.max(this.cam.shake, v * (this.settings.shakeAmt ?? 1)); }

  // ------------- per frame -------------
  render(s, dt) {
    const g = this.g, W = this.W, H = this.H, cam = this.cam, B = BIOMES[s.biome], p = s.p;
    this.t += dt;
    const t = this.t;
    this.parts.update(dt);
    this.terrain.reset(s.biome, B, s.stageSeed || s.seed, this.Q.terrain);
    this.ensureLightmap();
    // camera
    const lead = 0.18;
    cam.tx = p.x + p.vx * lead; cam.ty = p.y + p.vy * lead;
    const boss = s.boss ? s.en.find((e) => e.id === s.boss) : null;
    if (boss && boss.intro > 0) { cam.tx = boss.x; cam.ty = boss.y; }
    const k = 1 - Math.exp(-dt * 6);
    cam.x += (cam.tx - cam.x) * k; cam.y += (cam.ty - cam.y) * k;
    if (Math.abs(cam.x - cam.tx) > 900 || Math.abs(cam.y - cam.ty) > 900) { cam.x = cam.tx; cam.y = cam.ty; }
    cam.kick *= Math.exp(-dt * 3);
    cam.shake *= Math.exp(-dt * 9);
    const Z = this.baseZoom * this.dpr * (1 + cam.kick) * (this.settings.zoom || 1);
    this.Z = Z;
    const sx = (Math.random() - 0.5) * cam.shake * this.dpr, sy = (Math.random() - 0.5) * cam.shake * this.dpr;
    const ox = W / 2 - cam.x * Z + sx, oy = H / 2 - cam.y * Z + sy;
    const vx0 = cam.x - W / 2 / Z - 60, vx1 = cam.x + W / 2 / Z + 60;
    const vy0 = cam.y - H / 2 / Z - 80, vy1 = cam.y + H / 2 / Z + 120;
    s.viewR = Math.hypot(W / 2 / Z, H / 2 / Z);
    const vis = (x, y, m = 0) => x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m;

    // ===== 1. ground =====
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#030206'; g.fillRect(0, 0, W, H);
    g.setTransform(Z, 0, 0, Z, ox, oy);
    g.imageSmoothingEnabled = true;
    const cx0 = Math.floor(vx0 / CHUNK), cx1 = Math.floor(vx1 / CHUNK), cy0 = Math.floor(vy0 / CHUNK), cy1 = Math.floor(vy1 / CHUNK);
    let gen = 0;
    const decorLights = [];
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const nx = clamp(0, cx * CHUNK, cx * CHUNK + CHUNK), ny = clamp(0, cy * CHUNK, cy * CHUNK + CHUNK);
      if (nx * nx + ny * ny > (WORLD_R + 80) ** 2) continue;
      const had = this.terrain.cache.has(cx + ',' + cy);
      const ch = this.terrain.get(cx, cy, had || gen < 4);
      if (!ch) continue;
      if (!had) gen++;
      g.drawImage(ch.c, cx * CHUNK, cy * CHUNK, CHUNK + 0.6, CHUNK + 0.6);
      for (const l of ch.lights) decorLights.push(l);
    }

    // ground decals: zones
    for (const z of s.zones) {
      if (!vis(z.x, z.y, z.r)) continue;
      const a = Math.min(1, z.life / 0.4) * 0.55;
      if (z.kind === 'fire') { g.fillStyle = `rgba(40,12,4,${a})`; }
      else { g.fillStyle = `rgba(20,40,18,${a + 0.2})`; }
      g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.fill();
    }
    // hazards (enemy telegraphs on the ground)
    for (const h of s.haz) {
      if (h.kind === 'zone') {
        const k2 = Math.min(1, h.t / h.warn);
        g.fillStyle = rgba('#ff2a40', 0.1 + 0.2 * k2);
        g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.fill();
      }
    }

    // ===== 2. actors (y-sorted) =====
    const list = this._list || (this._list = []);
    list.length = 0;
    for (const o of s.ob) if (vis(o.x, o.y, 140)) list.push([o.y, 0, o]);
    for (const e of s.en) if (vis(e.x, e.y, e.r * 2)) list.push([e.y, 1, e]);
    for (const b of s.br) if (vis(b.x, b.y, 120)) list.push([b.y, 2, b]);
    for (const ev of s.ev) if (vis(ev.x, ev.y, 100)) list.push([ev.y, 3, ev]);
    for (const q of s.pk) if ((q.kind === 'chest' || q.kind === 'bigchest') && vis(q.x, q.y, 40)) list.push([q.y, 4, q]);
    list.push([p.y, 5, p]);
    list.sort((a, b) => a[0] - b[0]);
    const pal = enemyPalette(s.biome, B);
    // drop shadows first
    g.fillStyle = 'rgba(0,0,0,0.33)';
    for (const it of list) {
      if (it[1] === 1) { const e = it[2]; g.beginPath(); g.ellipse(e.x, e.y + e.r * 0.85, e.r * 0.9, e.r * 0.3, 0, 0, TAU); g.fill(); }
    }
    g.beginPath(); g.ellipse(p.x, p.y + 12, 12, 4, 0, 0, TAU); g.fill();
    // dash afterimages
    if (p.dashT > 0) this.trail.push({ x: p.x, y: p.y, life: 0.25 });
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const tr = this.trail[i]; tr.life -= dt;
      if (tr.life <= 0) { this.trail.splice(i, 1); continue; }
      g.globalAlpha = tr.life * 1.6;
      g.fillStyle = rgba(LANTERNS[s.lantern].col, 0.5);
      g.beginPath(); g.ellipse(tr.x, tr.y - 6, 11, 17, 0, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    for (const it of list) {
      const o = it[2];
      switch (it[1]) {
        case 0: {
          const sp = obstacleSprite(o.kind, o.v, B, o.r);
          g.drawImage(sp.c, o.x - sp.ax, o.y - sp.ay, sp.W, sp.H);
          break;
        }
        case 1: this.drawEnemy(g, o, pal, t); break;
        case 2: drawBrazier(g, o, t); break;
        case 3: if (!(o.kind === 'bell' && !o.rung && !this.inLightPos(s, o.x, o.y))) drawEvent(g, o, t, s); break;
        case 4: drawChest(g, o, t); break;
        case 5: if (s.phase !== 'dead' || this.t % 0.2 < 0.1) drawPlayer(g, s, t, p.hurtT > 0.25); break;
      }
    }
    this.parts.drawNormal(g);
    // moth minions bodies
    for (const m of s.minions) { g.fillStyle = '#2a2236'; g.beginPath(); g.ellipse(m.x, m.y, 3, 4, 0, 0, TAU); g.fill(); }

    // ===== 3. lighting =====
    this.drawLightmap(s, Z, ox, oy, decorLights, vis, boss);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.drawImage(this.lm, 0, 0, W, H);
    g.globalCompositeOperation = 'source-over';

    // ===== 4. emissive =====
    g.setTransform(Z, 0, 0, Z, ox, oy);
    g.globalCompositeOperation = 'lighter';
    for (const l of decorLights) if (vis(l.x, l.y, 40)) { g.globalAlpha = 0.35; const sz = 10; g.drawImage(glowSprite(l.col), l.x - sz, l.y - sz, sz * 2, sz * 2); }
    g.globalAlpha = 1;
    // zones glow
    for (const z of s.zones) {
      if (!vis(z.x, z.y, z.r)) continue;
      const a = Math.min(1, z.life / 0.5) * (0.4 + 0.15 * Math.sin(t * 12 + z.x));
      g.globalAlpha = a;
      const col = z.kind === 'fire' ? (z.evo ? '#ff7a2a' : '#ff6a2a') : '#5fd07a';
      g.drawImage(glowSprite(col), z.x - z.r * 1.2, z.y - z.r * 1.2, z.r * 2.4, z.r * 2.4);
      if (z.kind === 'fire' && Math.random() < dt * 8) this.parts.add({ kind: 'glow', x: z.x + (Math.random() - 0.5) * z.r, y: z.y + (Math.random() - 0.5) * z.r * 0.6, vy: -50, life: 0.6, size: 2.5, col: '#ffb347', drag: 0.5 });
    }
    g.globalAlpha = 1;
    // braziers & events
    for (const b of s.br) if (vis(b.x, b.y, 150)) {
      drawBrazierEmissive(g, b, t, b.prog);
      if (b.lit && Math.random() < dt * 14) this.parts.add({ kind: 'glow', x: b.x + (Math.random() - 0.5) * 30, y: b.y - 50, vy: -90 - Math.random() * 60, vx: (Math.random() - 0.5) * 30, life: 1.2, size: 2.5, col: '#ffb347', drag: 0.4 });
    }
    for (const ev of s.ev) if (vis(ev.x, ev.y, 100)) drawEventEmissive(g, ev, t);
    // pickups
    for (const q of s.pk) {
      if (!vis(q.x, q.y, 20)) continue;
      const pulse = 1 + 0.15 * Math.sin(t * 6 + q.id);
      switch (q.kind) {
        case 'ember': {
          const col = emberColor(q.v);
          const sz = (q.v >= 20 ? 13 : q.v >= 5 ? 10 : 7) * pulse;
          g.drawImage(glowSprite(col), q.x - sz, q.y - sz, sz * 2, sz * 2);
          break;
        }
        case 'glim': { const sz = 8 * pulse; g.drawImage(glowSprite('#ffd34d'), q.x - sz, q.y - sz, sz * 2, sz * 2); break; }
        case 'bloom': { const sz = 11 * pulse; g.drawImage(glowSprite('#ff8ab4'), q.x - sz, q.y - sz, sz * 2, sz * 2); break; }
        case 'star': { const sz = 16 * pulse; g.drawImage(glowSprite('#fff2b0'), q.x - sz, q.y - sz, sz * 2, sz * 2); break; }
        case 'chest': case 'bigchest': {
          const sz = (q.kind === 'bigchest' ? 60 : 30) * pulse;
          g.globalAlpha = 0.6; g.drawImage(glowSprite('#ffd34d'), q.x - sz, q.y - 10 - sz, sz * 2, sz * 2); g.globalAlpha = 1;
          if (q.kind === 'bigchest') {
            const gr = g.createLinearGradient(q.x, q.y - 400, q.x, q.y);
            gr.addColorStop(0, 'rgba(255,220,120,0)'); gr.addColorStop(1, 'rgba(255,220,120,0.35)');
            g.fillStyle = gr; g.fillRect(q.x - 14, q.y - 400, 28, 400);
          }
          break;
        }
      }
    }
    // enemies: eyes & effects
    for (const e of s.en) {
      if (!vis(e.x, e.y, e.r)) continue;
      if (e.boss) { drawBossEmissive(g, e, t); continue; }
      const eyes = EYES[e.type] || EYES.shade;
      const col = e.elite ? '#ff5a6a' : EYE_COL[e.type] || '#ffe3a0';
      const bob = Math.sin(t * 4 + e.id) * 1.5;
      const flip = e.vx < 0 ? -1 : 1;
      const es = Math.max(3, e.r * 0.32);
      for (const [ex, ey] of eyes) g.drawImage(glowSprite(col), e.x + ex * e.r * flip - es, e.y + ey * e.r + bob - es, es * 2, es * 2);
      if (e.type === 'bomber') {
        const k2 = e.mode === 1 ? 1 + Math.sin(t * 40) * 0.5 : 0.35;
        const sz = e.r * 1.4 * k2;
        g.drawImage(glowSprite('#ff6a2a'), e.x - sz, e.y - sz, sz * 2, sz * 2);
      }
      if (e.chillT > 0 || e.freezeT > 0) { g.globalAlpha = e.freezeT > 0 ? 0.7 : 0.35; const sz = e.r * 1.3; g.drawImage(glowSprite('#8fd8ff'), e.x - sz, e.y - sz, sz * 2, sz * 2); g.globalAlpha = 1; }
      if (e.burnT > 0 && Math.random() < dt * 10) this.parts.add({ kind: 'glow', x: e.x + (Math.random() - 0.5) * e.r, y: e.y, vy: -70, life: 0.45, size: 3, col: '#ff8a3d', drag: 1 });
      if (e.shockT > 0 && Math.random() < dt * 6) this.parts.add({ kind: 'spark', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 300, vy: (Math.random() - 0.5) * 300, life: 0.12, col: '#c9b6ff' });
      if (e.type === 'snuffer') { g.globalAlpha = 0.18 + 0.08 * Math.sin(t * 3); const sz = 175; g.drawImage(glowSprite('#203048'), e.x - sz, e.y - sz, sz * 2, sz * 2); g.globalAlpha = 1; }
      if (e.type === 'golden') { const sz = 26; g.drawImage(glowSprite('#ffd34d'), e.x - sz, e.y - sz, sz * 2, sz * 2); if (Math.random() < dt * 12) this.parts.add({ kind: 'glow', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 40, vy: -30, life: 0.8, size: 2, col: '#ffe9a0' }); }
      if (e.shield > 0) { g.strokeStyle = 'rgba(143,216,255,0.7)'; g.lineWidth = 2; g.beginPath(); g.arc(e.x, e.y, e.r * 1.25, 0, TAU); g.stroke(); }
    }
    // player
    if (s.phase !== 'dead') drawPlayerEmissive(g, s, t);
    // player weapons
    this.drawWeapons(g, s, t, vis);
    // waves
    for (const w of s.waves) {
      const a = 1 - w.r / w.maxR;
      g.globalAlpha = a; g.strokeStyle = w.col; g.lineWidth = 10 * a + 2;
      g.beginPath(); g.arc(w.x, w.y, w.r, 0, TAU); g.stroke();
      g.globalAlpha = a * 0.3; g.lineWidth = 26 * a + 2; g.stroke();
    }
    g.globalAlpha = 1;
    // bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      if (b.life <= 0) { this.bolts.splice(i, 1); continue; }
      const a = b.life / b.max;
      for (const [w, al] of [[(b.w || 2.5) * 3, 0.25], [b.w || 2.5, 1]]) {
        g.globalAlpha = a * al; g.strokeStyle = al < 1 ? b.col : '#ffffff'; g.lineWidth = w;
        g.beginPath();
        for (let k2 = 0; k2 < b.pts.length - 2; k2 += 2) {
          const x1 = b.pts[k2], y1 = b.pts[k2 + 1], x2 = b.pts[k2 + 2], y2 = b.pts[k2 + 3];
          g.moveTo(x1, y1);
          const segs = 5;
          for (let j = 1; j <= segs; j++) {
            const tt = j / segs;
            const jx = j === segs ? 0 : (Math.random() - 0.5) * 18, jy = j === segs ? 0 : (Math.random() - 0.5) * 18;
            g.lineTo(x1 + (x2 - x1) * tt + jx, y1 + (y2 - y1) * tt + jy);
          }
        }
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    // enemy bullets
    for (const b of s.ep) {
      if (!vis(b.x, b.y, 20)) continue;
      const col = b.kind === 'ink' ? '#9fe870' : b.col || '#ff5aa0';
      const sz = b.r * 2.4;
      g.drawImage(glowSprite(col), b.x - sz, b.y - sz, sz * 2, sz * 2);
    }
    // hazards emissive
    for (const h of s.haz) this.drawHazard(g, h, t, s);
    // flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]; f.life -= dt;
      if (f.life <= 0) { this.flashes.splice(i, 1); continue; }
    }
    this.parts.drawAdditive(g);
    // rift
    if (s.rift?.open) this.drawRift(g, s.rift, t);
    g.globalCompositeOperation = 'source-over';

    // ===== 5. overlays (world space) =====
    for (const b of s.ep) {
      if (!vis(b.x, b.y, 20)) continue;
      g.fillStyle = '#12060e'; g.beginPath(); g.arc(b.x, b.y, b.r * 0.55, 0, TAU); g.fill();
      g.strokeStyle = b.kind === 'ink' ? '#c9ff9a' : '#ffd0ea'; g.lineWidth = 1.5; g.stroke();
    }
    for (let i = this.warn.length - 1; i >= 0; i--) {
      const w = this.warn[i]; w.life -= dt;
      if (w.life <= 0) { this.warn.splice(i, 1); continue; }
      const k2 = 1 - w.life / w.max;
      g.strokeStyle = rgba('#ff3048', 0.25 + 0.4 * k2); g.lineWidth = w.boss ? 34 : 18; g.lineCap = 'round';
      g.beginPath(); g.moveTo(w.x, w.y); g.lineTo(w.x + w.ax * w.len, w.y + w.ay * w.len); g.stroke();
      g.strokeStyle = rgba('#ffb0b8', 0.6 * k2); g.lineWidth = 2;
      g.beginPath(); g.moveTo(w.x, w.y); g.lineTo(w.x + w.ax * w.len * k2, w.y + w.ay * w.len * k2); g.stroke();
    }
    for (const h of s.haz) {
      if (h.kind === 'zone') {
        const k2 = Math.min(1, h.t / h.warn);
        g.strokeStyle = rgba('#ff4058', 0.8); g.lineWidth = 2;
        g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.stroke();
        g.fillStyle = rgba('#ff4058', 0.25);
        g.beginPath(); g.arc(h.x, h.y, h.r * k2, 0, TAU); g.fill();
      } else if (h.kind === 'star' && !h.fired) {
        const k2 = Math.min(1, h.t / h.warn);
        g.strokeStyle = rgba('#ffe08a', 0.7); g.lineWidth = 2; g.setLineDash([6, 6]);
        g.beginPath(); g.arc(h.x, h.y, h.r * (1.2 - k2 * 0.2), t, t + TAU); g.stroke(); g.setLineDash([]);
      }
    }
    // elite / guard health
    for (const e of s.en) {
      if (!(e.elite) || e.boss || !vis(e.x, e.y)) continue;
      const w = e.r * 2, y = e.y - e.r * 1.6;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(e.x - w / 2, y, w, 4);
      g.fillStyle = '#ff5a6a'; g.fillRect(e.x - w / 2, y, w * Math.max(0, e.hp / e.maxHp), 4);
    }
    this.parts.drawTexts(g, Z / this.dpr);

    // ===== 6. screen space =====
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (s.mode !== 'demo') this.drawIndicators(g, s, Z, ox, oy);
    this.drawScreenFx(g, s, dt);
  }

  inLightPos(s, x, y) { return (x - s.p.x) ** 2 + (y - s.p.y) ** 2 < (s.p.light * 0.9) ** 2; }

  drawEnemy(g, e, pal, t) {
    if (e.boss) { drawBoss(g, e, t, false); if (e.flash > 0) { g.globalAlpha = Math.min(1, e.flash / 0.09) * 0.6; drawBoss(g, e, t, true); g.globalAlpha = 1; } return; }
    const frame = Math.floor(t * 8 + e.id) % ENEMY_FRAMES;
    const sp = enemySprite(e.type, frame, pal, e.elite);
    const sc = e.r / sp.R;
    const size = sp.size * sc;
    const bob = Math.sin(t * 4 + e.id) * 1.5;
    g.save();
    g.translate(e.x, e.y + bob);
    if (e.type === 'dasher' && e.mode > 0) g.rotate(Math.atan2(e.ay, e.ax) + Math.PI / 2);
    else if (e.vx < 0) g.scale(-1, 1);
    if (e.type === 'bomber' && e.mode === 1) { const k = 1 + Math.sin(t * 40) * 0.08; g.scale(k, k); }
    g.drawImage(sp.c, -size / 2, -size / 2, size, size);
    if (e.flash > 0) {
      g.globalAlpha = Math.min(1, e.flash / 0.09) * 0.85;
      const wsp = enemySprite(e.type, frame, pal, e.elite, true);
      g.drawImage(wsp.c, -size / 2, -size / 2, size, size);
      g.globalAlpha = 1;
    }
    g.restore();
  }

  drawWeapons(g, s, t, vis) {
    const p = s.p;
    for (const b of s.pr) {
      if (!vis(b.x, b.y, 30)) continue;
      const ang = Math.atan2(b.vy, b.vx);
      switch (b.kind) {
        case 'mote': {
          const sz = b.evo ? 16 : 12;
          g.drawImage(glowSprite(b.evo ? '#ffcf6b' : '#ff8a3d'), b.x - sz, b.y - sz, sz * 2, sz * 2);
          g.strokeStyle = 'rgba(255,160,80,0.5)'; g.lineWidth = 3;
          g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.04, b.y - b.vy * 0.04); g.stroke();
          break;
        }
        case 'lance': case 'shard': {
          const len = b.kind === 'lance' ? 26 * (b.r / 9) : 9;
          g.save(); g.translate(b.x, b.y); g.rotate(ang);
          g.fillStyle = 'rgba(143,216,255,0.6)';
          g.beginPath(); g.moveTo(len, 0); g.lineTo(-len, -b.r * 0.6); g.lineTo(-len * 0.6, 0); g.lineTo(-len, b.r * 0.6); g.closePath(); g.fill();
          g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(len, 0); g.lineTo(-len * 0.4, -2); g.lineTo(-len * 0.4, 2); g.fill();
          g.restore();
          break;
        }
        case 'thorn': {
          g.save(); g.translate(b.x, b.y); g.rotate(ang);
          g.fillStyle = '#8ee59a'; g.beginPath(); g.moveTo(12, 0); g.lineTo(-8, -3); g.lineTo(-8, 3); g.fill();
          g.restore();
          g.globalAlpha = 0.5; g.drawImage(glowSprite('#8ee59a'), b.x - 8, b.y - 8, 16, 16); g.globalAlpha = 1;
          break;
        }
      }
    }
    // halo
    for (const gl of p.glyphs) {
      if (gl.id !== 'halo') continue;
      const P = glyphParams(gl), S = s.S;
      const n = P.n + S.amount;
      const orbit = P.orbit * Math.sqrt(S.area) * (P.pulse ? 1 + 0.25 * Math.sin(gl.t * 2.2) : 1);
      const size = P.size * S.area;
      g.globalAlpha = 0.25; g.strokeStyle = '#ffe08a'; g.lineWidth = 2;
      g.beginPath(); g.arc(p.x, p.y, orbit, 0, TAU); g.stroke(); g.globalAlpha = 1;
      for (let i = 0; i < n; i++) {
        const a = gl.t * P.spin + (i / n) * TAU;
        const x = p.x + Math.cos(a) * orbit, y = p.y + Math.sin(a) * orbit;
        g.drawImage(glowSprite(gl.evo ? '#ffcf6b' : '#ffe08a'), x - size * 1.8, y - size * 1.8, size * 3.6, size * 3.6);
        g.drawImage(glowSprite('#ffffff'), x - size * 0.6, y - size * 0.6, size * 1.2, size * 1.2);
      }
    }
    // beams
    for (const bm of s.beams) {
      const ex = p.x + Math.cos(bm.a) * bm.len, ey = p.y + Math.sin(bm.a) * bm.len;
      const fade = bm.perm ? 1 : Math.min(1, (bm.dur - bm.t) * 6, bm.t * 8);
      g.lineCap = 'round';
      for (const [w, col, a] of [[bm.w * 3, '#ffe08a', 0.18], [bm.w * 1.4, '#fff1a8', 0.45], [bm.w * 0.45, '#ffffff', 0.95]]) {
        g.globalAlpha = a * fade; g.strokeStyle = col; g.lineWidth = w;
        g.beginPath(); g.moveTo(p.x, p.y - 6); g.lineTo(ex, ey); g.stroke();
      }
      g.globalAlpha = fade; const sz = 20; g.drawImage(glowSprite('#fff1a8'), ex - sz, ey - sz, sz * 2, sz * 2);
    }
    g.globalAlpha = 1;
    // moths
    for (const m of s.minions) {
      const flap = 6 + Math.sin(t * 30 + m.a) * 3;
      g.drawImage(glowSprite('#d8c9ff'), m.x - flap, m.y - flap, flap * 2, flap * 2);
    }
  }

  drawHazard(g, h, t, s) {
    if (h.kind === 'ring') {
      g.strokeStyle = h.col; g.globalAlpha = 0.85; g.lineWidth = h.w;
      g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.stroke();
      g.globalAlpha = 0.25; g.lineWidth = h.w * 2.8; g.stroke();
      g.globalAlpha = 1;
    } else if (h.kind === 'laser') {
      const active = h.t > h.warn;
      for (let k = 0; k < h.arms; k++) {
        const a = h.a + (k / h.arms) * TAU;
        const ex = h.x + Math.cos(a) * h.len, ey = h.y + Math.sin(a) * h.len;
        if (!active) {
          g.globalAlpha = 0.3 + 0.3 * Math.sin(t * 30); g.strokeStyle = '#ff4060'; g.lineWidth = 2;
          g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(ex, ey); g.stroke();
        } else {
          for (const [w, col, a2] of [[h.w * 3.2, h.col, 0.22], [h.w * 1.5, h.col, 0.6], [h.w * 0.5, '#ffffff', 1]]) {
            g.globalAlpha = a2; g.strokeStyle = col; g.lineWidth = w;
            g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(ex, ey); g.stroke();
          }
        }
      }
      g.globalAlpha = 1;
    } else if (h.kind === 'zone' && h.t > h.warn * 0.7) {
      const sz = h.r * 1.3;
      g.globalAlpha = (h.t - h.warn * 0.7) / (h.warn * 0.3) * 0.5;
      g.drawImage(glowSprite(h.col || '#ff4058'), h.x - sz, h.y - sz, sz * 2, sz * 2);
      g.globalAlpha = 1;
    }
  }

  drawRift(g, r, t) {
    const R = 46 + Math.sin(t * 2) * 4;
    g.drawImage(glowSprite('#b37bff'), r.x - R * 2.4, r.y - R * 2.4, R * 4.8, R * 4.8);
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a0 = t * (1.5 + i * 0.2) + i;
      g.strokeStyle = i % 2 ? '#ffe08a' : '#d6b8ff'; g.lineWidth = 3; g.globalAlpha = 0.8;
      g.beginPath(); g.ellipse(r.x, r.y, R * (1 - i * 0.12), R * (1 - i * 0.12) * 1.25, 0, a0, a0 + 2.2); g.stroke();
    }
    g.globalAlpha = 1;
    g.drawImage(glowSprite('#ffffff'), r.x - 14, r.y - 14, 28, 28);
    if (Math.random() < 0.5) this.parts.add({ kind: 'glow', x: r.x + (Math.random() - 0.5) * 100, y: r.y + (Math.random() - 0.5) * 120, vx: 0, vy: 0, life: 0.8, size: 2.5, col: '#d6b8ff', drag: 0 });
  }

  drawLightmap(s, Z, ox, oy, decorLights, vis, boss) {
    const lg = this.lg, q = this.lq, B = BIOMES[s.biome], p = s.p, t = this.t;
    const lw = this.lm.width, lh = this.lm.height;
    lg.setTransform(1, 0, 0, 1, 0, 0);
    lg.globalCompositeOperation = 'source-over';
    lg.fillStyle = s.eclipse ? '#0d0818' : B.ambient;
    lg.fillRect(0, 0, lw, lh);
    lg.setTransform(Z * q, 0, 0, Z * q, ox * q, oy * q);
    lg.globalCompositeOperation = 'lighter';
    const L = (x, y, r, col, a = 1) => { if (!vis(x, y, r)) return; lg.globalAlpha = a; lg.drawImage(lightSprite(col), x - r, y - r, r * 2, r * 2); };
    // player light with dynamic shadows
    const fl = 1 + Math.sin(t * 13) * 0.018 + Math.sin(t * 7.3) * 0.015;
    const lowHp = p.hp / s.S.maxHp < 0.3 ? 0.85 + 0.15 * Math.sin(t * 9) : 1;
    const PR = p.light * 1.32 * fl;
    const { lx, ly } = lanternLayout(p, t);
    const pcol = s.phase === 'dead' ? '#553322' : '#ffe8c8';
    if (this.Q.shadows) {
      const pg = this.pg;
      pg.setTransform(1, 0, 0, 1, 0, 0);
      pg.globalCompositeOperation = 'source-over';
      pg.clearRect(0, 0, lw, lh);
      pg.setTransform(Z * q, 0, 0, Z * q, ox * q, oy * q);
      pg.globalAlpha = lowHp;
      pg.drawImage(lightSprite(pcol), lx - PR, ly - PR, PR * 2, PR * 2);
      pg.globalAlpha = 1;
      pg.globalCompositeOperation = 'destination-out';
      pg.fillStyle = '#000';
      for (const o of s.ob) {
        const dx = o.x - lx, dy = o.y - ly, d = Math.hypot(dx, dy);
        if (d > PR + o.r || d <= o.r + 2) continue;
        const a = Math.atan2(dy, dx), half = Math.asin(o.r / d), L2 = Math.sqrt(d * d - o.r * o.r);
        const far = PR * 1.4;
        pg.beginPath();
        pg.moveTo(lx + Math.cos(a - half) * L2, ly + Math.sin(a - half) * L2);
        pg.lineTo(lx + Math.cos(a - half) * far, ly + Math.sin(a - half) * far);
        pg.lineTo(lx + Math.cos(a + half) * far, ly + Math.sin(a + half) * far);
        pg.lineTo(lx + Math.cos(a + half) * L2, ly + Math.sin(a + half) * L2);
        pg.closePath();
        pg.globalAlpha = 0.72;
        pg.fill();
      }
      pg.globalAlpha = 1;
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.drawImage(this.pm, 0, 0);
      lg.setTransform(Z * q, 0, 0, Z * q, ox * q, oy * q);
    } else {
      lg.globalAlpha = lowHp;
      lg.drawImage(lightSprite(pcol), lx - PR, ly - PR, PR * 2, PR * 2);
    }
    // lantern tint
    L(lx, ly, 120, LANTERNS[s.lantern].col, 0.45);
    for (const l of decorLights) L(l.x, l.y, l.r * (l.flicker ? 1 + Math.sin(t * 11 + l.x) * 0.06 : 1), l.col, l.i);
    for (const b of s.br) {
      if (b.lit) L(b.x, b.y - 30, 330 * (1 + Math.sin(t * 9 + b.x) * 0.03), '#ffb070', 1);
      else L(b.x, b.y - 30, 70 + b.prog * 200, b.prog > 0 ? '#ff9a50' : '#6070c0', 0.6);
    }
    for (const ev of s.ev) {
      if (ev.done && ev.kind !== 'merchant') continue;
      const c = { merchant: '#ffcf8a', shrine: '#ff3d5a', cage: '#fff0d0', moonwell: '#9fb8ff', bell: '#5fe0ff' }[ev.kind];
      if (ev.kind === 'bell' && !ev.rung) continue;
      L(ev.x, ev.y - 20, 150, c, 0.7);
    }
    for (const q2 of s.pk) if (q2.kind === 'bigchest' || q2.kind === 'chest') L(q2.x, q2.y, q2.kind === 'bigchest' ? 220 : 90, '#ffcf6b', 0.7);
    if (s.rift?.open) L(s.rift.x, s.rift.y, 260, '#b37bff', 0.9);
    if (boss) L(boss.x, boss.y, boss.r * 4.5, BOSSES[boss.bossId].col, 0.6);
    for (const e of s.en) if (e.type === 'golden' || (e.type === 'bomber' && e.mode === 1)) L(e.x, e.y, 70, e.type === 'golden' ? '#ffd34d' : '#ff6a2a', 0.6);
    let n = 0;
    for (const b of s.pr) { if (n++ > 60) break; if (b.kind === 'mote') L(b.x, b.y, b.evo ? 60 : 42, '#ff9a4a', 0.5); }
    for (const b of s.ep) L(b.x, b.y, 44, b.kind === 'ink' ? '#7fd060' : '#ff5aa0', 0.55);
    for (const bm of s.beams) {
      const ex = p.x + Math.cos(bm.a) * bm.len, ey = p.y + Math.sin(bm.a) * bm.len;
      for (let k = 1; k <= 3; k++) L(p.x + (ex - p.x) * k / 3, p.y + (ey - p.y) * k / 3, 70, '#fff1a8', 0.5);
    }
    for (const h of s.haz) if (h.kind === 'laser' && h.t > h.warn) for (let k = 0; k < h.arms; k++) {
      const a = h.a + (k / h.arms) * TAU;
      for (let j = 1; j <= 4; j++) L(h.x + Math.cos(a) * 200 * j, h.y + Math.sin(a) * 200 * j, 110, h.col, 0.6);
    }
    for (const f of this.flashes) L(f.x, f.y, f.r, f.col, f.life / f.max);
    for (const w of s.waves) L(w.x, w.y, w.r + 40, w.col, 0.35 * (1 - w.r / w.maxR));
    lg.globalAlpha = 1;
    lg.globalCompositeOperation = 'source-over';
  }

  drawIndicators(g, s, Z, ox, oy) {
    const W = this.W, H = this.H, pad = 34 * this.dpr, d = this.dpr;
    const items = [];
    for (const b of s.br) if (!b.lit && s.phase === 'explore') items.push([b.x, b.y, '#ffb347', 'brazier']);
    for (const ev of s.ev) if (ev.seen && !ev.done && !ev.secret) items.push([ev.x, ev.y, ev.kind === 'shrine' ? '#ff4a5a' : ev.kind === 'cage' ? '#ffffff' : '#d8c9ff', ev.kind]);
    if (s.boss) { const b = s.en.find((e) => e.id === s.boss); if (b) items.push([b.x, b.y, '#ff4058', 'boss']); }
    for (const q of s.pk) if (q.kind === 'bigchest') items.push([q.x, q.y, '#ffd34d', 'chest']);
    if (s.rift?.open) items.push([s.rift.x, s.rift.y, '#b37bff', 'rift']);
    for (const [x, y, col, kind] of items) {
      const sx = x * Z + ox, sy = y * Z + oy;
      if (sx > pad && sx < W - pad && sy > pad && sy < H - pad) continue;
      const cx = W / 2, cy = H / 2;
      const a = Math.atan2(sy - cy, sx - cx);
      const tx = Math.cos(a), ty = Math.sin(a);
      const kx = tx !== 0 ? ((tx > 0 ? W - pad : pad) - cx) / tx : Infinity;
      const ky = ty !== 0 ? ((ty > 0 ? H - pad : pad) - cy) / ty : Infinity;
      const k = Math.min(kx, ky);
      const px = cx + tx * k, py = cy + ty * k;
      const pulse = 1 + 0.12 * Math.sin(this.t * 5);
      g.save(); g.translate(px, py);
      g.globalCompositeOperation = 'lighter';
      g.drawImage(glowSprite(col), -22 * d * pulse, -22 * d * pulse, 44 * d * pulse, 44 * d * pulse);
      g.globalCompositeOperation = 'source-over';
      g.rotate(a);
      g.fillStyle = col; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 2 * d;
      g.beginPath(); g.moveTo(14 * d, 0); g.lineTo(-6 * d, -8 * d); g.lineTo(-2 * d, 0); g.lineTo(-6 * d, 8 * d); g.closePath(); g.stroke(); g.fill();
      g.restore();
      const dist = Math.hypot(x - s.p.x, y - s.p.y);
      g.font = `600 ${11 * d}px Jost, sans-serif`; g.textAlign = 'center'; g.fillStyle = 'rgba(255,240,220,0.75)';
      g.fillText(Math.round(dist / 10) + 'm', px - tx * 26 * d, py - ty * 26 * d + 4 * d);
    }
  }

  drawScreenFx(g, s, dt) {
    const W = this.W, H = this.H;
    if (!this.vignette) {
      this.vignette = domCanvas(256, 256);
      const vg = this.vignette.getContext('2d');
      const gr = vg.createRadialGradient(128, 128, 60, 128, 128, 182);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.75)');
      vg.fillStyle = gr; vg.fillRect(0, 0, 256, 256);
    }
    g.drawImage(this.vignette, 0, 0, W, H);
    const lowHp = s.p.hp / s.S.maxHp;
    if (this.hurtFlash > 0 || lowHp < 0.3) {
      const a = Math.max(this.hurtFlash * 0.5, lowHp < 0.3 ? (0.3 - lowHp) * 1.2 * (0.6 + 0.4 * Math.sin(this.t * 6)) : 0);
      g.globalAlpha = a;
      g.globalCompositeOperation = 'source-over';
      g.drawImage(this.vignette, -W * 0.1, -H * 0.1, W * 1.2, H * 1.2);
      g.fillStyle = `rgba(160,10,30,${a * 0.35})`; g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
      this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3);
    }
    if (this.whiteFlash > 0) {
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = `rgba(255,240,220,${this.whiteFlash * 0.35})`; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      this.whiteFlash = Math.max(0, this.whiteFlash - dt * 2.5);
    }
    if (this.Q.grain && this.settings.grain !== false) {
      if (!this.grain) {
        this.grain = domCanvas(160, 160);
        const gg = this.grain.getContext('2d'), img = gg.createImageData(160, 160);
        for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 14; }
        gg.putImageData(img, 0, 0);
        this.grainPat = g.createPattern(this.grain, 'repeat');
      }
      g.save();
      g.translate((Math.random() * 160) | 0, (Math.random() * 160) | 0);
      g.fillStyle = this.grainPat; g.fillRect(-160, -160, W + 160, H + 160);
      g.restore();
    }
  }
}
