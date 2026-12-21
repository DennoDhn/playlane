// A simple autopilot used for automated balance simulations, tests and the title-screen demo.
import { resolve } from './choices.js';
import { GLYPHS } from '../data/glyphs.js';

export function botInput(s, skill = 1) {
  const p = s.p;
  let fx = 0, fy = 0;
  // flee from nearby shades
  for (const e of s.en) {
    const dx = p.x - e.x, dy = p.y - e.y, d2 = dx * dx + dy * dy;
    const R = e.boss ? 200 : 260;
    if (d2 < R * R && d2 > 1) {
      const d = Math.sqrt(d2);
      const w = (e.boss ? 3 : e.elite ? 1.6 : 1) * Math.max(0, 1 - d / R) ** 2;
      fx += (dx / d) * w * 1.4; fy += (dy / d) * w * 1.4;
    }
  }
  for (const b of s.ep) {
    const dx = p.x - b.x, dy = p.y - b.y, d2 = dx * dx + dy * dy;
    if (d2 < 150 * 150 && d2 > 1) { fx += dx / d2 * 1400 * skill; fy += dy / d2 * 1400 * skill; }
  }
  for (const h of s.haz) {
    if (h.kind === 'zone' && !h.fired) {
      const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1;
      if (d < h.r + 40) { fx += dx / d * 3 * skill; fy += dy / d * 3 * skill; }
    }
  }
  // goal attraction
  let goal = null;
  const unlit = s.br.filter((b) => !b.lit);
  if (s.phase === 'cleared') {
    const chest = s.pk.find((q) => q.kind === 'bigchest');
    goal = chest || (s.rift?.open ? s.rift : null);
  } else if (s.phase === 'boss') {
    const b = s.en.find((e) => e.boss);
    if (b && Math.hypot(b.x - p.x, b.y - p.y) > s.p.light * 0.8) goal = b;
  } else if (unlit.length && s.phase === 'explore') {
    goal = unlit.reduce((a, b) => (Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? a : b));
  }
  // embers / chests nearby
  let best = null, bd = 320 * 320;
  for (const q of s.pk) {
    const d2 = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d2 < bd) { bd = d2; best = q; }
  }
  const pull = (t, w) => { const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy) || 1; fx += dx / d * w; fy += dy / d * w; };
  if (best) pull(best, 0.5);
  if (goal) pull(goal, s.phase === 'cleared' ? 2 : 1.1);
  // center bias to avoid world edges
  const cd = Math.hypot(p.x, p.y);
  if (cd > 1500) { fx -= p.x / cd; fy -= p.y / cd; }
  const l = Math.hypot(fx, fy);
  const danger = s.en.some((e) => (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < (e.r + 30) ** 2);
  return { mx: l > 0 ? fx / l : 0, my: l > 0 ? fy / l : 0, dash: danger && skill > 0.5 };
}

const PRIORITY = { evo: 100, glyph: 30, newGlyph: 25, sigil: 18, newSigil: 20, heal: 5, glimmer: 4 };
export function botResolve(s) {
  const P = s.pause;
  if (!P) return;
  if (P.kind === 'levelup') {
    let bi = 0, bv = -1;
    P.options.forEach((o, i) => {
      let v = PRIORITY[o.type] || 0;
      if (o.type === 'newSigil' && s.p.glyphs.some((g) => GLYPHS[g.id].evoWith === o.id)) v += 15;
      if (v > bv) { bv = v; bi = i; }
    });
    resolve(s, 'pick', bi);
  } else if (P.kind === 'merchant') {
    const ev = s.ev.find((e) => e.id === P.ev);
    const i = ev?.stock?.findIndex((it) => !it.sold && it.price <= s.p.glimmer);
    if (i >= 0) resolve(s, 'buy', i); else resolve(s, 'close');
  } else if (P.kind === 'shrine') resolve(s, 'pick', 'leave');
  else resolve(s, 'pick', 0);
}
