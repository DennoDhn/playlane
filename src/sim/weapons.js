import { GLYPHS } from '../data/glyphs.js';
import { rnd, rrange } from './rand.js';
import { fx, queryEnemies, damageEnemy, chainLightning, nearestEnemy, inLight, addWave, explode, enemyById, has } from './combat.js';
import { segDist2 } from '../core/math.js';

export function glyphParams(g) {
  const d = GLYPHS[g.id];
  return g.evo ? d.evo : d.lv[Math.min(g.lv, d.lv.length) - 1];
}

function targetsInLight(s, n) {
  // n nearest enemies within light (distinct)
  const p = s.p, R = p.light + 20, R2 = R * R;
  const list = [];
  for (const e of s.en) {
    if (e.dead || e.hidden) continue;
    const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
    if (d < R2) list.push([d, e]);
  }
  list.sort((a, b) => a[0] - b[0]);
  return list.slice(0, n).map((x) => x[1]);
}

function addProj(s, o) {
  s.pr.push({ id: s.nextId++, hit: [], life: 1.5, pierce: 0, r: 6, ...o });
}

export function updateWeapons(s, dt) {
  const p = s.p, S = s.S;
  for (const g of s.p.glyphs) {
    const P = glyphParams(g);
    g.cd -= dt;
    g.t += dt;
    switch (g.id) {
      case 'mote': {
        if (g.cd > 0) break;
        const n = P.n + S.amount;
        const ts = targetsInLight(s, n);
        if (!ts.length) { g.cd = 0.1; break; }
        for (let i = 0; i < n; i++) {
          const t = ts[i % ts.length];
          const a = Math.atan2(t.y - p.y, t.x - p.x) + (i - (n - 1) / 2) * 0.22;
          const sp = P.spd * S.projSpeed;
          addProj(s, { kind: 'mote', x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, spd: sp, dmg: P.dmg, pierce: P.pierce, burn: P.burn, boom: P.boom, target: t.id, life: 1.6 * S.duration, r: g.evo ? 8 : 6, tag: 'flame', evo: g.evo });
        }
        fx(s, { k: 'shoot', w: 'mote', x: p.x, y: p.y });
        g.cd = P.cd * S.cd;
        break;
      }
      case 'trail': {
        g.acc += dt;
        if (g.acc >= P.every) {
          g.acc = 0;
          s.zones.push({ kind: 'fire', x: p.x + rrange(s, -6, 6), y: p.y + rrange(s, -6, 6), r: P.r * S.area, life: P.life * S.duration, max: P.life * S.duration, dps: P.dps, tick: 0, evo: g.evo });
          if (s.zones.length > 140) s.zones.shift();
        }
        if (P.ring) {
          g.ring += dt;
          if (g.ring >= P.ring * S.cd) { g.ring = 0; addWave(s, p.x, p.y, 170 * S.area, 420, P.dps * 1.6, { col: '#ff7a3a', burn: 10, tag: 'flame' }); }
        }
        break;
      }
      case 'lance': {
        if (g.cd > 0) break;
        const t = targetsInLight(s, 1)[0];
        let a;
        if (t) a = Math.atan2(t.y - p.y, t.x - p.x);
        else if (s.en.length) { g.cd = 0.1; break; } else { g.cd = 0.2; break; }
        const n = P.n + S.amount;
        for (let i = 0; i < n; i++) {
          const aa = a + (i - (n - 1) / 2) * 0.16;
          const sp = P.spd * S.projSpeed;
          addProj(s, { kind: 'lance', x: p.x, y: p.y, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, dmg: P.dmg, pierce: P.pierce, chill: true, life: 1.1 * S.duration, r: 9 * Math.sqrt(S.area), tag: 'frost', shards: P.shards, evo: g.evo });
        }
        fx(s, { k: 'shoot', w: 'lance', x: p.x, y: p.y });
        g.cd = P.cd * S.cd;
        break;
      }
      case 'rime': {
        if (g.cd > 0) break;
        const R = P.r * S.area;
        let any = false;
        queryEnemies(s, p.x, p.y, R, () => { any = true; return false; });
        if (!any) { g.cd = 0.15; break; }
        addWave(s, p.x, p.y, R, R * 2.4, P.dmg, { col: '#8fd8ff', chill: true, freeze: P.freeze, tag: 'frost', knock: 90 });
        fx(s, { k: 'shoot', w: 'rime', x: p.x, y: p.y });
        g.cd = P.cd * S.cd;
        break;
      }
      case 'spark': {
        if (g.cd > 0) break;
        const t = targetsInLight(s, 1)[0];
        if (!t) { g.cd = 0.1; break; }
        const casts = 1 + Math.floor(S.amount / 2);
        for (let c = 0; c < casts; c++) {
          chainLightning(s, p.x, p.y, P.dmg, P.jumps + 1, P.range * Math.sqrt(S.area), null, { col: g.evo ? '#e6d9ff' : '#b49cff' });
          if (P.split && rnd(s) < S.crit + 0.2) chainLightning(s, t.x, t.y, P.dmg * 0.6, 4, P.range, t.id, { col: '#e6d9ff' });
        }
        fx(s, { k: 'shoot', w: 'spark', x: p.x, y: p.y });
        g.cd = P.cd * S.cd;
        break;
      }
      case 'bell': {
        if (g.cd > 0) break;
        const ts = targetsInLight(s, 40);
        if (!ts.length) { g.cd = 0.1; break; }
        const n = P.n + S.amount;
        for (let i = 0; i < n; i++) {
          const t = ts[Math.floor(rnd(s) * ts.length)];
          const R = P.r * S.area;
          fx(s, { k: 'strike', x: t.x, y: t.y, r: R });
          queryEnemies(s, t.x, t.y, R, (e) => { damageEnemy(s, e, P.dmg, { tag: 'storm', shock: true, stun: P.stun }); });
        }
        fx(s, { k: 'shoot', w: 'bell', x: p.x, y: p.y });
        g.cd = P.cd * S.cd;
        break;
      }
      case 'halo': {
        const n = P.n + S.amount;
        const orbit = P.orbit * Math.sqrt(S.area) * (P.pulse ? 1 + 0.25 * Math.sin(g.t * 2.2) : 1);
        const size = P.size * S.area;
        for (let i = 0; i < n; i++) {
          const a = g.t * P.spin + (i / n) * Math.PI * 2;
          const ox = p.x + Math.cos(a) * orbit, oy = p.y + Math.sin(a) * orbit;
          queryEnemies(s, ox, oy, size, (e) => {
            const k = 'halo';
            if ((e.hcd[k] || 0) > s.t) return;
            e.hcd[k] = s.t + 0.45;
            const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
            damageEnemy(s, e, P.dmg, { tag: 'radiance', burn: P.burn, kx: dx / d, ky: dy / d, knock: 90 });
          });
        }
        break;
      }
      case 'prism': {
        if (P.permanent) {
          // Lighthouse: two everlasting beams
          if (!s.beams.some((b) => b.perm)) {
            for (let i = 0; i < P.beams; i++) s.beams.push({ perm: true, a: i * Math.PI, sp: P.sweep, t: 0, dur: 1e9, dmg: P.dmg, len: 0, w: 14 });
          }
          for (const b of s.beams) if (b.perm) { b.dmg = P.dmg; b.len = p.light * 1.02; b.w = 14 * Math.sqrt(S.area); }
          break;
        }
        if (g.cd > 0) break;
        const t = targetsInLight(s, 1)[0];
        if (!t) { g.cd = 0.1; break; }
        const a0 = Math.atan2(t.y - p.y, t.x - p.x) - P.sweep / 2;
        const dir = rnd(s) < 0.5 ? 1 : -1;
        for (let i = 0; i < P.beams; i++) {
          const start = dir > 0 ? a0 + i * Math.PI : a0 + P.sweep + i * Math.PI;
          s.beams.push({ a: start, sp: (P.sweep / (P.dur * S.duration)) * dir, t: 0, dur: P.dur * S.duration, dmg: P.dmg, len: P.len * S.area, w: 11 * Math.sqrt(S.area) });
        }
        fx(s, { k: 'shoot', w: 'prism', x: p.x, y: p.y });
        g.cd = (P.cd + P.dur) * S.cd;
        break;
      }
      case 'thorn': {
        if (g.cd > 0) break;
        let any = false;
        queryEnemies(s, p.x, p.y, P.range * S.area, () => { any = true; return false; });
        if (!any) { g.cd = 0.15; break; }
        const n = P.n + S.amount * 2;
        const off = rnd(s) * Math.PI;
        const sp = 520 * S.projSpeed;
        for (let i = 0; i < n; i++) {
          const a = off + (i / n) * Math.PI * 2;
          addProj(s, { kind: 'thorn', x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: P.dmg, pierce: 2, root: P.root, life: (P.range * S.area) / sp, r: 7, tag: 'verdant', hedge: P.hedge });
        }
        fx(s, { k: 'shoot', w: 'thorn', x: p.x, y: p.y });
        g.cd = P.cd * S.cd;
        break;
      }
      case 'moth': {
        const n = P.n + S.amount;
        while (s.minions.length < n) s.minions.push({ x: p.x, y: p.y, vx: 0, vy: 0, target: 0, hit: 0, a: rnd(s) * 6.28 });
        while (s.minions.length > n) s.minions.pop();
        for (const m of s.minions) {
          m.hit -= dt;
          let t = m.target ? enemyById(s, m.target) : null;
          if (!t || t.dead || !inLight(s, t, 60)) {
            t = null; m.target = 0;
            // pick an enemy near a random point to spread the moths
            const c = nearestEnemy(s, p.x + Math.cos(m.a) * 120, p.y + Math.sin(m.a) * 120, p.light + 40);
            if (c && inLight(s, c, 60)) { m.target = c.id; t = c; }
          }
          let tx, ty;
          if (t) { tx = t.x; ty = t.y; } else { m.a += dt * 2; tx = p.x + Math.cos(m.a) * 60; ty = p.y + Math.sin(m.a) * 60; }
          const dx = tx - m.x, dy = ty - m.y, d = Math.hypot(dx, dy) || 1;
          const sp = P.spd * S.projSpeed;
          m.vx += ((dx / d) * sp - m.vx) * Math.min(1, dt * 6);
          m.vy += ((dy / d) * sp - m.vy) * Math.min(1, dt * 6);
          m.x += m.vx * dt; m.y += m.vy * dt;
          if (t && d < t.r + 10 && m.hit <= 0) {
            m.hit = P.rate;
            damageEnemy(s, t, P.dmg, { tag: 'verdant', kx: dx / d, ky: dy / d, knock: 40 });
            if (P.leech) s.p.hp = Math.min(s.S.maxHp, s.p.hp + P.leech);
            m.a += 2.1;
            m.vx = -m.vx * 0.6; m.vy = -m.vy * 0.6;
          }
        }
        break;
      }
    }
  }
  if (!s.p.glyphs.some((g) => g.id === 'moth')) s.minions.length = 0;
}

export function updateProjectiles(s, dt) {
  const p = s.p;
  for (let i = s.pr.length - 1; i >= 0; i--) {
    const b = s.pr[i];
    b.life -= dt;
    if (b.kind === 'mote') {
      let t = b.target ? enemyById(s, b.target) : null;
      if (!t || t.dead) { t = nearestEnemy(s, b.x, b.y, 300, b.hit); b.target = t ? t.id : 0; }
      if (t) {
        const want = Math.atan2(t.y - b.y, t.x - b.x);
        const cur = Math.atan2(b.vy, b.vx);
        let d = want - cur;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        const na = cur + Math.max(-1, Math.min(1, d)) * Math.min(1, dt * 9);
        b.vx = Math.cos(na) * b.spd; b.vy = Math.sin(na) * b.spd;
      }
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    let dead = b.life <= 0;
    if (!dead) {
      queryEnemies(s, b.x, b.y, b.r, (e) => {
        if (b.hit.includes(e.id)) return;
        b.hit.push(e.id);
        const sp = Math.hypot(b.vx, b.vy) || 1;
        damageEnemy(s, e, b.dmg, { tag: b.tag, burn: b.burn, chill: b.chill, root: b.root, kx: b.vx / sp, ky: b.vy / sp, knock: b.kind === 'lance' ? 160 : 70 });
        if (b.boom) explode(s, e.x, e.y, b.boom * s.S.area, b.dmg * 0.5, { except: e.id, col: '#ffb347' });
        fx(s, { k: 'hit', x: b.x, y: b.y, tag: b.tag });
        b.pierce--;
        if (b.pierce < 0) { dead = true; return false; }
      });
    }
    if (dead) {
      if (b.shards) {
        const n = b.shards + 2;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          s.pr.push({ id: s.nextId++, kind: 'shard', x: b.x, y: b.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, dmg: b.dmg * 0.4, pierce: 1, life: 0.35, r: 5, hit: [], tag: 'frost', chill: true });
        }
      }
      if (b.hedge) s.zones.push({ kind: 'hedge', x: b.x, y: b.y, r: 34 * s.S.area, life: 2.2, max: 2.2, dps: b.dmg * 0.9, tick: 0 });
      s.pr.splice(i, 1);
    }
  }
  // player beams
  for (let i = s.beams.length - 1; i >= 0; i--) {
    const bm = s.beams[i];
    bm.t += dt;
    bm.a += bm.sp * dt;
    const ex = p.x + Math.cos(bm.a) * bm.len, ey = p.y + Math.sin(bm.a) * bm.len;
    queryEnemies(s, (p.x + ex) / 2, (p.y + ey) / 2, bm.len / 2 + 10, (e) => {
      if (segDist2(e.x, e.y, p.x, p.y, ex, ey) > (e.r + bm.w) ** 2) return;
      if ((e.hcd.prism || 0) > s.t) return;
      e.hcd.prism = s.t + 0.22;
      damageEnemy(s, e, bm.dmg, { tag: 'radiance', noNum: false });
    });
    if (bm.t >= bm.dur || (bm.perm && !s.p.glyphs.some((g) => g.id === 'prism' && g.evo))) s.beams.splice(i, 1);
  }
  // zones
  for (let i = s.zones.length - 1; i >= 0; i--) {
    const z = s.zones[i];
    z.life -= dt; z.tick -= dt;
    if (z.tick <= 0) {
      z.tick = 0.25;
      queryEnemies(s, z.x, z.y, z.r, (e) => {
        if (z.kind === 'fire') damageEnemy(s, e, z.dps * 0.25, { tag: 'flame', burn: z.evo ? 10 : 4, crit: false, noNum: true });
        else if (z.kind === 'hedge') damageEnemy(s, e, z.dps * 0.25, { tag: 'verdant', root: 0.4, crit: false, noNum: true });
      });
      if (z.evo && z.kind === 'fire' && rnd(s) < 0.04 && s.zones.length < 140) {
        const a = rnd(s) * 6.28;
        s.zones.push({ ...z, x: z.x + Math.cos(a) * z.r * 1.4, y: z.y + Math.sin(a) * z.r * 1.4, life: z.max * 0.6, evo: false });
      }
    }
    if (z.life <= 0) s.zones.splice(i, 1);
  }
}

export function onDash(s) {
  const p = s.p;
  if (has(s, 'thunder_jar')) {
    addWave(s, p.x, p.y, 150 * s.S.area, 600, 40, { col: '#b49cff', tag: 'storm', stun: 0.4 });
  }
}
