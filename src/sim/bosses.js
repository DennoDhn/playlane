import { BOSSES } from '../data/bosses.js';
import { BIOMES } from '../data/biomes.js';
import { rnd, rrange, rpick } from './rand.js';
import { fx, hurtPlayer, spawnEnemy, collideWorld, stageHpMult } from './combat.js';
import { gloomMods } from './stats.js';
import { segDist2 } from '../core/math.js';
import { WORLD_R } from './state.js';

export function bossFor(s) {
  if (s.stage >= 5 && (s.stage % 5 === 0)) return 'hollowsun';
  if (s.mode === 'endless' && s.stage > 5) return BIOMES[s.biome].boss === 'hollowsun' ? rpick(s, ['stag', 'bell', 'thornmother', 'orrery']) : BIOMES[s.biome].boss;
  return BIOMES[s.biome].boss;
}

export function spawnBoss(s, forceId) {
  const id = forceId && BOSSES[forceId] ? forceId : bossFor(s);
  const def = BOSSES[id];
  const gm = gloomMods(s.gloom);
  const p = s.p;
  let a = rnd(s) * Math.PI * 2, x = 0, y = 0;
  for (let i = 0; i < 12; i++) {
    x = p.x + Math.cos(a) * 430; y = p.y + Math.sin(a) * 430;
    if (Math.hypot(x, y) < WORLD_R - 150) break;
    a += 0.6;
  }
  const hp = 1650 * stageHpMult(s.stage) * (def.final ? 1.4 : 1) * gm.hp * gm.bossHp;
  const e = spawnEnemy(s, 'shade', x, y);
  Object.assign(e, {
    type: 'boss', bossId: id, boss: true, r: def.r, hp, maxHp: hp, spd: def.spd, mass: 60,
    dmg: def.dmg * (1 + 0.22 * (s.stage - 1)) * gm.dmg, xp: 0, intro: 2.2, ph: 0, inv: 2.2,
    pat: { idx: 0, cur: null, t: 0, rest: 1.2, k: 0, mode: '', ax: 0, ay: 0, args: null },
  });
  s.boss = e.id;
  s.phase = 'boss';
  s.stats.hitThisBoss = false;
  fx(s, { k: 'bossIntro', id, x: e.x, y: e.y });
  return e;
}

function bullet(s, e, a, spd, o = {}) {
  const gm = gloomMods(s.gloom);
  const sp = spd * gm.projSpd;
  s.ep.push({ x: e.x + Math.cos(a) * e.r * 0.6, y: e.y + Math.sin(a) * e.r * 0.6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: o.r || 9, dmg: e.dmg * 0.7, life: 5, kind: o.kind || 'orb', col: BOSSES[e.bossId].col, acc: o.acc || 0 });
}

export function updateBoss(s, e, dt) {
  const p = s.p, def = BOSSES[e.bossId];
  const P = e.pat;
  if (e.intro > 0) { e.intro -= dt; return; }
  // phase transitions
  const frac = e.hp / e.maxHp;
  let ph = 0;
  for (let i = 0; i < def.phases.length; i++) if (frac <= def.phases[i].at) ph = i;
  if (ph !== e.ph) {
    e.ph = ph; e.inv = 1.0;
    P.cur = null; P.rest = 1.0; P.idx = 0;
    s.haz = s.haz.filter((h) => h.kind === 'zone' && h.t > h.warn);
    fx(s, { k: 'bossPhase', x: e.x, y: e.y, id: e.bossId, ph });
    if (def.phases[ph].eclipse) { s.eclipse = true; fx(s, { k: 'eclipse' }); }
  }
  const phase = def.phases[e.ph];
  const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  let mvx = 0, mvy = 0, speed = e.spd * (e.chillT > 0 ? 0.8 : 1);

  if (!P.cur) {
    P.rest -= dt;
    // drift toward a comfortable distance, strafing
    const want = 250;
    const dir = d > want + 60 ? 1 : d < want - 60 ? -0.6 : 0;
    if (d > 520) speed = Math.max(speed, s.p.relics ? s.S.speed * 1.1 : 150);
    const str = Math.sin(s.t * 0.7) > 0 ? 0.5 : -0.5;
    mvx = ux * dir - uy * str; mvy = uy * dir + ux * str;
    if (P.rest <= 0) {
      const [name, args] = phase.patterns[P.idx % phase.patterns.length];
      P.idx++;
      P.cur = name; P.args = args; P.t = 0; P.k = 0; P.mode = ''; P.sub = 0;
      startPattern(s, e, P);
    }
  } else {
    const res = runPattern(s, e, P, dt, ux, uy, d);
    if (res) { mvx = res[0]; mvy = res[1]; speed = res[2]; }
  }
  e.x += (mvx * speed + e.kx) * dt;
  e.y += (mvy * speed + e.ky) * dt;
  e.kx *= 0.85; e.ky *= 0.85;
  collideWorld(s, e, e.r * 0.7);
  const cr = e.r + p.r - 4;
  if ((p.x - e.x) ** 2 + (p.y - e.y) ** 2 < cr * cr) hurtPlayer(s, e.dmg, e);
}

function startPattern(s, e, P) {
  const a = P.args;
  switch (P.cur) {
    case 'charge': {
      P.k = a.n; P.mode = 'wind'; P.t = 0.8;
      const d = Math.hypot(s.p.x - e.x, s.p.y - e.y) || 1;
      P.ax = (s.p.x - e.x) / d; P.ay = (s.p.y - e.y) / d;
      fx(s, { k: 'warnLine', x: e.x, y: e.y, ax: P.ax, ay: P.ay, len: 520, t: 0.8, boss: true });
      break;
    }
    case 'ring': P.k = a.waves || 1; P.t = 0; break;
    case 'spiral': P.t = 0; P.sub = 0; P.base = rnd(s) * 6.28; P.dir = rnd(s) < 0.5 ? 1 : -1; break;
    case 'aimed': P.k = a.volleys; P.t = 0.3; break;
    case 'summon': {
      for (let i = 0; i < a.n; i++) {
        const ang = (i / a.n) * Math.PI * 2;
        const m = spawnEnemy(s, a.type, e.x + Math.cos(ang) * (e.r + 40), e.y + Math.sin(ang) * (e.r + 40));
        m.kx = Math.cos(ang) * 200; m.ky = Math.sin(ang) * 200;
      }
      fx(s, { k: 'summon', x: e.x, y: e.y, r: e.r });
      P.t = 0.8;
      break;
    }
    case 'zones': {
      const n = a.n, p = s.p;
      for (let i = 0; i < n; i++) {
        let x = p.x, y = p.y;
        if (i > 0) { const ang = rnd(s) * 6.28, dd = rrange(s, 70, 260); x += Math.cos(ang) * dd; y += Math.sin(ang) * dd; }
        s.haz.push({ kind: 'zone', x, y, r: a.r, warn: 1.0 + i * 0.09, t: 0, fired: false, dmg: e.dmg, col: BOSSES[e.bossId].col });
      }
      P.t = 1.5;
      break;
    }
    case 'wave': P.k = a.n; P.t = 0; break;
    case 'laser': {
      const dir = rnd(s) < 0.5 ? 1 : -1;
      const base = Math.atan2(s.p.y - e.y, s.p.x - e.x) + Math.PI / a.arms;
      s.haz.push({ kind: 'laser', boss: e.id, a: base, arms: a.arms, spin: a.spin * dir, warn: 1.0, t: 0, dur: a.dur, len: 1100, w: 15, dmg: e.dmg, col: BOSSES[e.bossId].col, x: e.x, y: e.y });
      P.t = 1.0 + a.dur;
      fx(s, { k: 'laserWarn', x: e.x, y: e.y });
      break;
    }
  }
}

function runPattern(s, e, P, dt, ux, uy, d) {
  const a = P.args;
  switch (P.cur) {
    case 'charge': {
      P.t -= dt;
      if (P.mode === 'wind') {
        if (P.t > 0.22) { P.ax = ux; P.ay = uy; }
        if (P.t <= 0) { P.mode = 'go'; P.t = 0.62; fx(s, { k: 'charge', x: e.x, y: e.y }); }
        return [0, 0, 0];
      }
      if (P.mode === 'go') {
        if (P.t <= 0) { P.mode = 'rec'; P.t = 0.38; }
        return [P.ax, P.ay, 600];
      }
      if (P.t <= 0) {
        P.k--;
        if (P.k > 0) { P.mode = 'wind'; P.t = 0.62; fx(s, { k: 'warnLine', x: e.x, y: e.y, ax: ux, ay: uy, len: 520, t: 0.62, boss: true }); }
        else end(s, e, P);
      }
      return [0, 0, 0];
    }
    case 'ring': {
      P.t -= dt;
      if (P.t <= 0) {
        const n = a.n, off = (P.k % 2) * (Math.PI / n) + rnd(s) * 0.2;
        for (let i = 0; i < n; i++) bullet(s, e, off + (i / n) * Math.PI * 2, a.spd);
        fx(s, { k: 'bossShot', x: e.x, y: e.y });
        P.k--; P.t = 0.5;
        if (P.k <= 0) { P.t = 0; end(s, e, P); }
      }
      return [0, 0, 0];
    }
    case 'spiral': {
      P.t += dt; P.sub -= dt;
      if (P.sub <= 0) {
        P.sub = 0.11;
        for (let i = 0; i < a.arms; i++) bullet(s, e, P.base + P.dir * P.t * 1.9 + (i / a.arms) * Math.PI * 2, a.spd, { r: 8 });
        if (((P.t * 10) | 0) % 3 === 0) fx(s, { k: 'bossShot', x: e.x, y: e.y, soft: true });
      }
      if (P.t >= a.dur) end(s, e, P);
      return [ux * 0.2, uy * 0.2, e.spd];
    }
    case 'aimed': {
      P.t -= dt;
      if (P.t <= 0) {
        const n = a.n, spread = a.spread || 0.6;
        const base = Math.atan2(uy, ux);
        for (let i = 0; i < n; i++) bullet(s, e, base + (n === 1 ? 0 : (i / (n - 1) - 0.5) * spread), 250, { kind: 'shard', r: 8 });
        fx(s, { k: 'bossShot', x: e.x, y: e.y });
        P.k--; P.t = 0.55;
        if (P.k <= 0) end(s, e, P);
      }
      return [0, 0, 0];
    }
    case 'wave': {
      P.t -= dt;
      if (P.t <= 0) {
        s.haz.push({ kind: 'ring', x: e.x, y: e.y, r: e.r, spd: 250, w: 15, maxR: 1100, dmg: e.dmg, hit: false, col: BOSSES[e.bossId].col });
        fx(s, { k: 'shockwave', x: e.x, y: e.y });
        P.k--; P.t = 0.9;
        if (P.k <= 0) end(s, e, P);
      }
      return [0, 0, 0];
    }
    default: {
      P.t -= dt;
      if (P.t <= 0) end(s, e, P);
      return P.cur === 'laser' ? [0, 0, 0] : null;
    }
  }
}

function end(s, e, P) {
  const def = BOSSES[e.bossId];
  P.cur = null;
  P.rest = def.phases[e.ph].rest;
}

export function updateHazards(s, dt) {
  const p = s.p;
  for (let i = s.haz.length - 1; i >= 0; i--) {
    const h = s.haz[i];
    h.t = (h.t || 0) + dt;
    if (h.kind === 'zone') {
      if (!h.fired && h.t >= h.warn) {
        h.fired = true;
        fx(s, { k: 'zoneHit', x: h.x, y: h.y, r: h.r, col: h.col });
        if ((p.x - h.x) ** 2 + (p.y - h.y) ** 2 < (h.r + p.r * 0.5) ** 2) hurtPlayer(s, h.dmg, null);
      }
      if (h.t > h.warn + 0.35) s.haz.splice(i, 1);
    } else if (h.kind === 'ring') {
      h.r += h.spd * dt;
      const d = Math.hypot(p.x - h.x, p.y - h.y);
      if (!h.hit && Math.abs(d - h.r) < h.w + p.r * 0.5 && p.dashT <= 0) { if (hurtPlayer(s, h.dmg, null)) h.hit = true; }
      if (h.r > h.maxR) s.haz.splice(i, 1);
    } else if (h.kind === 'laser') {
      const b = s.en.find((x) => x.id === h.boss && !x.dead);
      if (!b) { s.haz.splice(i, 1); continue; }
      h.x = b.x; h.y = b.y;
      if (h.t > h.warn) {
        h.a += h.spin * dt;
        for (let k = 0; k < h.arms; k++) {
          const ang = h.a + (k / h.arms) * Math.PI * 2;
          const ex = h.x + Math.cos(ang) * h.len, ey = h.y + Math.sin(ang) * h.len;
          if (segDist2(p.x, p.y, h.x, h.y, ex, ey) < (h.w + p.r * 0.5) ** 2) hurtPlayer(s, h.dmg * 0.8, null);
        }
      }
      if (h.t > h.warn + h.dur) s.haz.splice(i, 1);
    }
  }
}
