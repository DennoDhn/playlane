// Pooled particle system. kinds: glow (additive dot), spark (additive streak), smoke (dark puff),
// ring (additive expanding ring), shard (rotating triangle), text (floating numbers/labels)
import { glowSprite } from './sprites.js';
import { TAU } from '../core/math.js';

export class Particles {
  constructor(max = 1400) { this.max = max; this.list = []; this.pool = []; this.texts = []; }
  setMax(m) { this.max = m; }
  add(o) {
    if (this.list.length >= this.max) return null;
    const p = this.pool.pop() || {};
    p.x = o.x; p.y = o.y; p.vx = o.vx || 0; p.vy = o.vy || 0; p.life = p.max = o.life || 0.6;
    p.size = o.size || 4; p.grow = o.grow || 0; p.col = o.col || '#ffffff'; p.drag = o.drag ?? 2; p.grav = o.grav || 0;
    p.kind = o.kind || 'glow'; p.rot = o.rot || 0; p.vr = o.vr || 0; p.alpha = o.alpha ?? 1; p.w = o.w || 2;
    this.list.push(p);
    return p;
  }
  text(x, y, text, col, size = 14, life = 0.8, vy = -55) {
    if (this.texts.length > 90) this.texts.shift();
    this.texts.push({ x, y, text, col, size, life, max: life, vy, vx: (Math.random() - 0.5) * 30 });
  }
  burst(x, y, n, o) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = (o.speed || 120) * (0.3 + Math.random() * 0.9);
      this.add({ ...o, x: x + (Math.random() - 0.5) * (o.spread || 0), y: y + (Math.random() - 0.5) * (o.spread || 0), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up || 0), life: (o.life || 0.6) * (0.6 + Math.random() * 0.6), size: (o.size || 4) * (0.6 + Math.random() * 0.7), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12 });
    }
  }
  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) { L[i] = L[L.length - 1]; L.pop(); this.pool.push(p); continue; }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k + p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.size += p.grow * dt; p.rot += p.vr * dt;
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt; t.y += t.vy * dt; t.vy *= Math.exp(-2.2 * dt); t.x += t.vx * dt;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
  }
  drawNormal(g) {
    for (const p of this.list) {
      if (p.kind !== 'smoke' && p.kind !== 'shard') continue;
      const a = (p.life / p.max) * p.alpha;
      g.globalAlpha = a;
      g.fillStyle = p.col;
      if (p.kind === 'smoke') { g.beginPath(); g.arc(p.x, p.y, p.size, 0, TAU); g.fill(); }
      else {
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
        g.beginPath(); g.moveTo(-p.size, -p.size * 0.4); g.lineTo(p.size, 0); g.lineTo(-p.size, p.size * 0.4); g.fill();
        g.restore();
      }
    }
    g.globalAlpha = 1;
  }
  drawAdditive(g) {
    for (const p of this.list) {
      const t = p.life / p.max;
      const a = t * p.alpha;
      if (p.kind === 'glow') {
        g.globalAlpha = a;
        const s = p.size * 2;
        g.drawImage(glowSprite(p.col), p.x - s, p.y - s, s * 2, s * 2);
      } else if (p.kind === 'spark') {
        g.globalAlpha = a; g.strokeStyle = p.col; g.lineWidth = p.w;
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05); g.stroke();
      } else if (p.kind === 'ring') {
        g.globalAlpha = a; g.strokeStyle = p.col; g.lineWidth = p.w * t + 0.5;
        g.beginPath(); g.arc(p.x, p.y, Math.max(0.1, p.size), 0, TAU); g.stroke();
      }
    }
    g.globalAlpha = 1;
  }
  drawTexts(g, scale) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const t of this.texts) {
      const k = t.life / t.max;
      const pop = k > 0.85 ? 1 + (k - 0.85) * 3 : 1;
      g.globalAlpha = Math.min(1, k * 2.5);
      g.font = `600 ${Math.round(t.size * pop / scale)}px Jost, sans-serif`;
      g.lineWidth = 3 / scale; g.strokeStyle = 'rgba(8,6,14,0.85)';
      g.strokeText(t.text, t.x, t.y);
      g.fillStyle = t.col; g.fillText(t.text, t.x, t.y);
    }
    g.globalAlpha = 1;
  }
}
