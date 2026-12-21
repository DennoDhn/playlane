import { BIOMES, PATH_MODS } from '../data/biomes.js';
import { rnd, rrange, rint, rweighted, rpick } from './rand.js';
import { spawnEnemy, spawnPickup, fx, heal, recompute, damageEnemy, queryEnemies } from './combat.js';
import { gloomMods } from './stats.js';
import { spawnBoss } from './bosses.js';
import { merchantStock, randomUpgrade } from './choices.js';
import { WORLD_R } from './state.js';

const DELAY = { shade: 0, skitter: 0, lurker: 50, spitter: 20, dasher: 30, splitter: 40, snuffer: 70, circler: 35, bomber: 60 };

function spawnPoint(s, extra = 0) {
  const p = s.p;
  const R = (s.viewR || 720) + 50 + extra;
  for (let i = 0; i < 10; i++) {
    const a = rnd(s) * Math.PI * 2;
    const x = p.x + Math.cos(a) * R, y = p.y + Math.sin(a) * R;
    if (x * x + y * y < (WORLD_R - 40) ** 2) return { x, y };
  }
  // fall back to a point on the world edge in front of the player
  const a = Math.atan2(-p.y, -p.x) + rrange(s, -0.8, 0.8);
  return { x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R };
}

/** Time in the stage after which the warden may awaken. */
export function midnight(s) { return s.mode === 'demo' ? 1e9 : 150 + Math.min(4, s.stage - 1) * 10; }

export function updateDirector(s, dt) {
  if (s.mode === 'demo' && s.en.length > 90) return;
  const B = BIOMES[s.biome];
  const gm = gloomMods(s.gloom);
  const pm = PATH_MODS[s.pathMod] || {};
  const D = s.dir;
  const alive = s.en.length;
  if (s.phase === 'cleared') return;

  let rate = (s.tune?.spawn ?? 1) * (1.05 + 0.5 * (s.stage - 1)) * (1 + s.st / 75) * gm.spawn * (pm.spawn || 1) * (1 + 0.3 * (s.curse || 0));
  if (D.kindling > 0) rate *= 1.8;
  if (s.phase === 'boss') rate *= 0.4;
  if (D.surgeT > 0) {
    D.surgeT -= dt; rate *= 3;
    if (D.surgeT <= 0) { spawnPickup(s, 'chest', s.p.x + 40, s.p.y, 1); fx(s, { k: 'banner', text: 'surgeEnd' }); }
  }
  const cap = Math.min(s.mode === 'demo' ? 90 : 250, 70 + s.stage * 24 + s.st * 0.35);
  if (alive < cap) D.acc += rate * dt;
  const ramp = (type) => (s.stage > 1 ? 1 : Math.max(0, Math.min(1, (s.st - (DELAY[type] || 0)) / 40)));
  const table = Object.entries(B.enemies).map(([t, w]) => [t, w * ramp(t)]);
  while (D.acc >= 1) {
    D.acc -= 1;
    const type = rweighted(s, table);
    const pt = spawnPoint(s);
    if (type === 'skitter') {
      const n = rint(s, 3, 6);
      for (let i = 0; i < n; i++) spawnEnemy(s, 'skitter', pt.x + rrange(s, -30, 30), pt.y + rrange(s, -30, 30));
      D.acc -= n * 0.35;
    } else spawnEnemy(s, type, pt.x, pt.y);
  }
  if (s.mode === 'demo') return;
  // encircling waves
  D.waveT -= dt;
  if (D.waveT <= 0 && s.phase === 'explore') triggerRingWave(s);
  // elites
  D.eliteT -= dt * gm.elite * (pm.elite || 1) * (1 + 0.5 * (s.curse || 0));
  if (D.eliteT <= 0) spawnElite(s);
  // forced warden when the night drags on
  if (s.phase === 'explore' && s.st > 330 && !D.forced) {
    D.forced = true;
    fx(s, { k: 'banner', text: 'impatient' });
    spawnBoss(s);
  }
  if (s.phase === 'explore' && !D.bossT && !D.forced && s.br.every((b) => b.lit) && s.st >= midnight(s)) {
    D.bossT = 2.8; fx(s, { k: 'banner', text: 'warden' });
  }
  if (D.kindling > 0) D.kindling -= dt;
  if (D.bossT > 0) {
    D.bossT -= dt;
    if (D.bossT <= 0 && s.phase === 'explore') spawnBoss(s);
  }
  // scheduled events
  for (const ev of s.sched) {
    if (ev.done || s.st < ev.t || s.phase !== 'explore') continue;
    ev.done = true;
    triggerTimedEvent(s, ev.kind);
  }
}

// friendly starfall hazards (handled here to keep bosses.js enemy-only)
export function updateStars(s, dt) {
  for (let i = s.haz.length - 1; i >= 0; i--) {
    const h = s.haz[i];
    if (h.kind !== 'star') continue;
    h.t += dt;
    if (!h.fired && h.t >= h.warn) {
      h.fired = true;
      fx(s, { k: 'starImpact', x: h.x, y: h.y });
      queryEnemies(s, h.x, h.y, h.r, (e) => { damageEnemy(s, e, 60, { tag: 'radiance', crit: false }); });
      spawnPickup(s, 'star', h.x, h.y, 1);
      s.haz.splice(i, 1);
    }
  }
}

export function updateBraziers(s, dt) {
  const p = s.p;
  if (s.phase !== 'explore') return;
  const speed = s.p.relics.includes('compass') ? 2 : 1;
  let allLit = true;
  for (const b of s.br) {
    if (b.lit) continue;
    allLit = false;
    const d = Math.hypot(p.x - b.x, p.y - b.y);
    if (d < 95) {
      b.prog += (dt / 6) * speed;
      s.dir.kindling = 0.25;
      if (b.prog >= 1) lightBrazier(s, b);
    } else b.prog = Math.max(0, b.prog - dt * 0.12);
  }
  // lit braziers: sear shades and warm the player
  for (const b of s.br) {
    if (!b.lit) continue;
    if ((p.x - b.x) ** 2 + (p.y - b.y) ** 2 < 230 * 230) p.hp = Math.min(s.S.maxHp, p.hp + 2 * dt);
  }
  s.brTick = (s.brTick || 0) + dt;
  if (s.brTick > 0.5) {
    s.brTick = 0;
    for (const b of s.br) if (b.lit) queryEnemies(s, b.x, b.y, 230, (e) => { if (!e.boss) { damageEnemy(s, e, e.maxHp * 0.06 / s.S.might + 2, { tag: 'radiance', crit: false, noNum: true, noProc: true }); e.chillT = Math.max(e.chillT, 0.6); } });
  }
}

export function updateMapEvents(s, dt) {
  const p = s.p;
  for (const ev of s.ev) {
    const d = Math.hypot(p.x - ev.x, p.y - ev.y);
    if (d < 650 && !ev.secret) ev.seen = true;
    if (ev.done) continue;
    switch (ev.kind) {
      case 'merchant': {
        if (d < 70) {
          if (!ev.inside && !s.pause) {
            ev.inside = true;
            if (!ev.stock) ev.stock = merchantStock(s);
            s.pause = { kind: 'merchant', ev: ev.id };
          }
        } else if (d > 110) ev.inside = false;
        break;
      }
      case 'shrine':
        if (d < 64 && !s.pause && !ev.inside) { ev.inside = true; s.pause = { kind: 'shrine', ev: ev.id }; }
        else if (d > 110) ev.inside = false;
        break;
      case 'cage': {
        if (!ev.spawned && d < 560) {
          ev.spawned = true; ev.guards = 3;
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2;
            const g = spawnEnemy(s, 'bellguard', ev.x + Math.cos(a) * 90, ev.y + Math.sin(a) * 90, { cage: ev.id, hpMult: 1.4 });
            g.elite = true; g.affix = 'shielded'; g.shield = g.maxHp * 0.3; g.r = 22;
          }
          fx(s, { k: 'banner', text: 'cage' });
        }
        if (ev.spawned && ev.guards <= 0 && d < 60) {
          ev.done = true;
          s.stats.rescued.push(ev.lantern);
          fx(s, { k: 'rescue', lantern: ev.lantern, x: ev.x, y: ev.y });
        }
        break;
      }
      case 'bell':
        if (d < 46 && !ev.rung) {
          ev.rung = true; ev.done = true; ev.seen = true;
          const rung = s.ev.filter((e) => e.kind === 'bell' && e.rung).length;
          fx(s, { k: 'bell', x: ev.x, y: ev.y, n: rung });
          if (rung >= 3) {
            s.stats.secrets.bells = true;
            if (!s.p.relics.includes('bellkeeper')) {
              s.p.relics.push('bellkeeper');
              if (!s.stats.relicsFound.includes('bellkeeper')) s.stats.relicsFound.push('bellkeeper');
              recompute(s);
            }
            fx(s, { k: 'secret', id: 'bells' });
          }
        }
        break;
      case 'moonwell':
        if (d < 56) {
          ev.done = true; ev.seen = true;
          heal(s, s.S.maxHp);
          s.stats.secrets.moonwell = true;
          if (s.loreAvail.length) { const lore = s.loreAvail.shift(); s.stats.lore.push(lore); fx(s, { k: 'lore', id: lore }); }
          fx(s, { k: 'secret', id: 'moonwell', x: ev.x, y: ev.y });
        }
        break;
    }
  }
}

export function openChest(s, big) {
  const results = [];
  if (big) {
    const n = 2 + (s.S.luck > 1.3 && rnd(s) < 0.4 ? 1 : 0);
    for (let i = 0; i < n; i++) results.push(randomUpgrade(s));
    const pm = PATH_MODS[s.pathMod] || {};
    s.pendingRelics += 1 + (pm.bonusRelic || 0);
    const g = Math.round(rrange(s, 25, 45) * s.S.glimmer);
    s.p.glimmer += g; s.stats.glimmer += g;
    results.push({ type: 'glimmerGain', v: g });
    s.pause = { kind: 'chest', results, big: true };
    if (s.rift) s.rift.open = true;
  } else {
    const g = Math.round(rrange(s, 8, 18) * s.S.glimmer);
    s.p.glimmer += g; s.stats.glimmer += g;
    const r = rnd(s) < 0.6 ? randomUpgrade(s) : (heal(s, s.S.maxHp * 0.25), { type: 'heal' });
    fx(s, { k: 'chestSmall', x: s.p.x, y: s.p.y, result: r, g });
  }
}

// ---- shared entry points (used by the director and by the developer API) ----
export function triggerRingWave(s) {
  const D = s.dir;
  D.waveT = rrange(s, 48, 62);
  const n = 14 + s.stage * 4 + Math.floor(s.st / 30);
  const R = (s.viewR || 720) * 0.75;
  const type = s.stage === 1 && s.st < 90 ? 'shade' : rpick(s, ['shade', 'shade', 'skitter', 'circler']);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = s.p.x + Math.cos(a) * R, y = s.p.y + Math.sin(a) * R;
    if (x * x + y * y < (WORLD_R - 30) ** 2) spawnEnemy(s, type, x, y);
  }
  fx(s, { k: 'banner', text: 'ring' });
}
export function spawnElite(s, type) {
  const B = BIOMES[s.biome], D = s.dir;
  D.eliteT = rrange(s, 40, 55);
  const types = Object.keys(B.enemies).filter((t) => t !== 'skitter' && t !== 'bomber' && (s.stage > 1 || s.st >= (DELAY[t] || 0) + 20));
  const pt = spawnPoint(s);
  const e = spawnEnemy(s, type || rpick(s, types.length ? types : ['shade']), pt.x, pt.y, { elite: true });
  fx(s, { k: 'eliteSpawn' });
  return e;
}
export function triggerTimedEvent(s, kind) {
  const D = s.dir;
  if (kind === 'golden') {
    const pt = spawnPoint(s, -200);
    spawnEnemy(s, 'golden', pt.x, pt.y, { life: 24, hpMult: 1 });
    fx(s, { k: 'banner', text: 'golden' });
  } else if (kind === 'surge') {
    D.surgeT = 22;
    fx(s, { k: 'banner', text: 'surge' });
  } else if (kind === 'starfall') {
    D.stars = 6; D.starsGot = 0;
    for (let i = 0; i < 6; i++) {
      const a = rnd(s) * Math.PI * 2, d = rrange(s, 120, 480);
      let x = s.p.x + Math.cos(a) * d, y = s.p.y + Math.sin(a) * d;
      const dd = Math.hypot(x, y);
      if (dd > WORLD_R - 80) { x *= (WORLD_R - 80) / dd; y *= (WORLD_R - 80) / dd; }
      s.haz.push({ kind: 'star', x, y, r: 60, warn: 1.0 + i * 0.35, t: 0, fired: false, friendly: true });
    }
    fx(s, { k: 'banner', text: 'starfall' });
  }
}
export function lightBrazier(s, b) {
  if (b.lit) return false;
  b.lit = true; b.prog = 1;
  s.pendingRelics++;
  fx(s, { k: 'brazier', x: b.x, y: b.y });
  // searing flash – damages nearby shades
  queryEnemies(s, b.x, b.y, 300, (e) => damageEnemy(s, e, 80, { tag: 'radiance', crit: false, kx: e.x - b.x, ky: e.y - b.y, knock: 2 }));
  if (s.p.relics.includes('moon_tear')) heal(s, s.S.maxHp * 0.3);
  if (s.loreAvail.length && rnd(s) < 0.35) {
    const i = Math.floor(rnd(s) * s.loreAvail.length);
    const lore = s.loreAvail.splice(i, 1)[0];
    s.stats.lore.push(lore);
    fx(s, { k: 'lore', id: lore });
  }
  if (s.br.every((x) => x.lit)) {
    if (s.st >= midnight(s)) { s.dir.bossT = 2.8; fx(s, { k: 'banner', text: 'warden' }); }
    else fx(s, { k: 'banner', text: 'midnight' });
  }
  return true;
}
