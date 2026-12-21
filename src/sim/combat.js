import { ENEMIES, ELITE_AFFIXES } from '../data/enemies.js';
import { PATH_MODS } from '../data/biomes.js';
import { rnd, rrange, rchance, rpick } from './rand.js';
import { gloomMods, computeStats } from './stats.js';
import { xpNeeded, WORLD_R } from './state.js';

export function fx(s, e) { if (s._fx && s._fx.length < 3000) s._fx.push(e); }
export function has(s, relic) { return s.p.relics.includes(relic); }

// ---------- spatial grid for enemies ----------
const CELL = 72;
export function buildGrid(s) {
  const g = s._grid || (s._grid = new Map());
  g.clear();
  const ids = s._ids || (s._ids = new Map());
  ids.clear();
  for (const e of s.en) {
    if (e.dead) continue;
    ids.set(e.id, e);
    const k = (Math.floor(e.x / CELL) * 92837111) ^ (Math.floor(e.y / CELL) * 689287499);
    let a = g.get(k);
    if (!a) g.set(k, (a = []));
    a.push(e);
  }
}
export function queryEnemies(s, x, y, r, cb) {
  const g = s._grid;
  if (!g) return;
  const x0 = Math.floor((x - r - 30) / CELL), x1 = Math.floor((x + r + 30) / CELL);
  const y0 = Math.floor((y - r - 30) / CELL), y1 = Math.floor((y + r + 30) / CELL);
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    const a = g.get((cx * 92837111) ^ (cy * 689287499));
    if (!a) continue;
    for (let i = 0; i < a.length; i++) {
      const e = a[i];
      if (e.dead) continue;
      const dx = e.x - x, dy = e.y - y, rr = r + e.r;
      if (dx * dx + dy * dy <= rr * rr) { if (cb(e) === false) return; }
    }
  }
}
export function enemyById(s, id) { return s._ids?.get(id); }

export function lightRadius(s) {
  return s.S.lightR * (1 - 0.35 * s.p.snuff) * (s.eclipse ? 0.62 : 1);
}
export function inLight(s, e, margin = 0) {
  const r = s.p.light + margin;
  const dx = e.x - s.p.x, dy = e.y - s.p.y;
  return dx * dx + dy * dy < r * r;
}
export function nearestEnemy(s, x, y, maxR, exclude) {
  let best = null, bd = maxR * maxR;
  for (const e of s.en) {
    if (e.dead || e.hidden) continue;
    if (exclude && exclude.includes(e.id)) continue;
    const d = (e.x - x) ** 2 + (e.y - y) ** 2;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

// ---------- scaling ----------
export function stageHpMult(stage) {
  const t = [1, 2.3, 3.9, 5.8, 8.2];
  if (stage <= 5) return t[stage - 1];
  return 8.2 * Math.pow(1.5, stage - 5);
}

export function spawnEnemy(s, type, x, y, o = {}) {
  const d = ENEMIES[type];
  const gm = gloomMods(s.gloom);
  const pm = PATH_MODS[s.pathMod];
  const hpM = stageHpMult(s.stage) * (1 + s.st / 210) * gm.hp * (o.hpMult || 1) * (s.tune?.enemyHp ?? 1);
  const e = {
    id: s.nextId++, type, x, y, vx: 0, vy: 0, kx: 0, ky: 0,
    r: d.r, hp: d.hp * hpM, maxHp: d.hp * hpM,
    spd: d.spd * gm.spd * (1 + (pm?.enemySpd || 0)) * (0.92 + rnd(s) * 0.16),
    dmg: d.dmg * (1 + 0.22 * (s.stage - 1)) * gm.dmg, mass: d.mass, xp: d.xp,
    t: rnd(s) * 10, st: 0, mode: 0, ax: 0, ay: 0, cd: rrange(s, 1, 2.5),
    burn: 0, burnT: 0, burnAcc: 0, chillT: 0, freezeT: 0, rootT: 0, shockT: 0, stunT: 0, flash: 0, hcd: {},
    elite: false, affix: null, shield: 0, dead: false,
  };
  if (o.elite) {
    e.elite = true;
    e.affix = o.affix || rpick(s, Object.keys(ELITE_AFFIXES));
    e.hp = e.maxHp = e.maxHp * 9;
    e.r = d.r * 1.6; e.mass *= 4; e.dmg *= 1.4; e.xp *= 10;
    if (e.affix === 'hasted') e.spd *= 1.45;
    if (e.affix === 'shielded') e.shield = e.maxHp * 0.5;
  }
  if (o.cage) e.cage = o.cage;
  if (o.life) e.life = o.life;
  s.en.push(e);
  return e;
}

export function spawnPickup(s, kind, x, y, v = 1) {
  if (kind === 'ember' && s.pk.length > 420) {
    // merge into a nearby ember to keep the field readable and fast
    for (let i = s.pk.length - 1; i >= Math.max(0, s.pk.length - 60); i--) {
      const q = s.pk[i];
      if (q.kind === 'ember' && Math.abs(q.x - x) < 120 && Math.abs(q.y - y) < 120) { q.v += v; return q; }
    }
  }
  const p = { id: s.nextId++, kind, x, y, v, vx: rrange(s, -40, 40), vy: rrange(s, -40, 40), mag: false, t: 0 };
  s.pk.push(p);
  return p;
}

// ---------- damage ----------
export function damageEnemy(s, e, base, o = {}) {
  if (e.dead || e.hidden) return 0;
  const S = s.S, p = s.p;
  let dmg = base * S.might * (s.tune?.playerDmg ?? 1);
  if (e.elite || e.boss) dmg *= S.eliteDmg;
  if (inLight(s, e, 30)) dmg *= S.lightDmg;
  if (e.shockT > 0) dmg *= 1.15;
  if (S.res.frost && (e.chillT > 0 || e.freezeT > 0)) dmg *= 1.25;
  if (has(s, 'reckless')) dmg *= 1 + 0.4 * (1 - p.hp / S.maxHp);
  if (e.boss && e.inv > 0) dmg *= 0.1;
  let crit = false;
  if (o.crit !== false && rnd(s) < S.crit) {
    crit = true; dmg *= S.critMult;
    if (has(s, 'blood_wick')) p.hp = Math.min(S.maxHp, p.hp + 0.6);
  }
  if (e.shield > 0) {
    const ab = Math.min(e.shield, dmg * 0.7);
    e.shield -= ab; dmg -= ab;
  }
  // statuses
  if (o.burn) { e.burn = Math.max(e.burn, o.burn * S.might); e.burnT = 3 * S.duration; }
  if (o.chill || (has(s, 'chill_wind') && rnd(s) < 0.15)) e.chillT = Math.max(e.chillT, 2 * S.duration);
  if (o.freeze && !e.boss) e.freezeT = Math.max(e.freezeT, o.freeze * S.duration);
  if (o.root && !e.boss) e.rootT = Math.max(e.rootT, o.root * S.duration);
  if (o.shock) e.shockT = 2;
  if (o.stun && !e.boss) e.stunT = Math.max(e.stunT, o.stun);
  if (o.kx || o.ky) {
    const k = (o.knock || 120) / (e.mass * (e.boss ? 8 : 1));
    e.kx += o.kx * k; e.ky += o.ky * k;
  }
  e.hp -= dmg;
  e.flash = 0.09;
  s.stats.dmg += dmg;
  if (!o.noNum) fx(s, { k: 'dmg', x: e.x, y: e.y - e.r, v: dmg, crit, tag: o.tag });
  p.hitCounter++;
  if (has(s, 'static_coil') && p.hitCounter % 12 === 0 && !o.noProc) chainLightning(s, e.x, e.y, 22, 4, 170, e.id);
  if (crit && S.res.storm && !o.noProc) {
    const t = nearestEnemy(s, e.x, e.y, 170, [e.id]);
    if (t) { fx(s, { k: 'chain', pts: [e.x, e.y, t.x, t.y], col: '#b49cff' }); damageEnemy(s, t, base * 0.5, { tag: 'storm', crit: false, noProc: true, shock: true }); }
  }
  if (e.hp <= 0) killEnemy(s, e);
  return dmg;
}

export function chainLightning(s, x, y, dmg, jumps, range, firstExclude, opt = {}) {
  const hit = firstExclude ? [firstExclude] : [];
  let cx = x, cy = y;
  const pts = [x, y];
  for (let j = 0; j < jumps; j++) {
    const t = nearestEnemy(s, cx, cy, range, hit);
    if (!t) break;
    hit.push(t.id);
    pts.push(t.x, t.y);
    damageEnemy(s, t, dmg, { tag: 'storm', shock: true, noProc: true, crit: opt.crit, stun: opt.stun });
    cx = t.x; cy = t.y;
  }
  if (pts.length > 2) fx(s, { k: 'chain', pts, col: opt.col || '#c9b6ff' });
  return hit.length;
}

export function explode(s, x, y, r, dmg, o = {}) {
  fx(s, { k: 'explode', x, y, r, col: o.col || '#ff8a3d' });
  queryEnemies(s, x, y, r, (e) => {
    if (e.id === o.except) return;
    const dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy) || 1;
    damageEnemy(s, e, dmg, { tag: o.tag || 'flame', crit: false, noProc: true, kx: dx / d, ky: dy / d, knock: 160, burn: o.burn, freeze: o.freeze });
  });
}

export function killEnemy(s, e) {
  if (e.dead) return;
  e.dead = true;
  const S = s.S, p = s.p;
  s.stats.kills++;
  s.stats.killsByType[e.type] = (s.stats.killsByType[e.type] || 0) + 1;
  fx(s, { k: 'kill', x: e.x, y: e.y, type: e.type, r: e.r, elite: e.elite, boss: !!e.boss });
  if (e.boss) { onBossDeath(s, e); return; }
  // drops
  const xpv = e.xp;
  if (xpv > 0) spawnPickup(s, 'ember', e.x, e.y, xpv);
  if (rnd(s) < 0.025 * S.luck) spawnPickup(s, 'glim', e.x + 6, e.y, 1 + Math.floor(rnd(s) * 3));
  if (S.res.verdant && rnd(s) < 0.03) spawnPickup(s, 'bloom', e.x, e.y + 6, 1);
  if (e.elite) { s.stats.elites++; spawnPickup(s, 'chest', e.x, e.y, 1); }
  if (e.type === 'golden') {
    s.stats.goldens++;
    for (let i = 0; i < 12; i++) spawnPickup(s, 'glim', e.x + rrange(s, -30, 30), e.y + rrange(s, -30, 30), 4);
    spawnPickup(s, 'chest', e.x, e.y, 1);
    fx(s, { k: 'toast', text: 'golden' });
  }
  if (e.cage) {
    const ev = s.ev.find((v) => v.id === e.cage);
    if (ev) ev.guards = Math.max(0, ev.guards - 1);
  }
  if (S.res.flame && e.burnT > 0) explode(s, e.x, e.y, 58 * S.area, Math.min(e.maxHp * 0.35, 40 * stageHpMult(s.stage)), { except: e.id, col: '#ff7a3a' });
  if (has(s, 'ink_bomb') && rnd(s) < 0.1) explode(s, e.x, e.y, 75 * S.area, 30, { except: e.id, col: '#8b7bd6', tag: 'void' });
  if (e.type === 'splitter' && !e.elite) {
    for (let i = 0; i < 2; i++) {
      const c = spawnEnemy(s, 'skitter', e.x + rrange(s, -10, 10), e.y + rrange(s, -10, 10));
      c.kx = rrange(s, -160, 160); c.ky = rrange(s, -160, 160);
    }
  }
  if (e.elite && e.affix === 'brood') {
    for (let i = 0; i < 6; i++) spawnEnemy(s, 'skitter', e.x + rrange(s, -20, 20), e.y + rrange(s, -20, 20));
  }
  if (has(s, 'ember_heart')) {
    p.killCounter++;
    if (p.killCounter % 20 === 0) heal(s, 5);
  }
}

export function heal(s, v) {
  const p = s.p, before = p.hp;
  p.hp = Math.min(s.S.maxHp, p.hp + v);
  if (p.hp - before > 1) fx(s, { k: 'heal', x: p.x, y: p.y, v: p.hp - before });
}

export function onBossDeath(s, e) {
  s.phase = 'cleared';
  s.boss = 0;
  s.bossesKilled.push(e.bossId);
  s.stats.stagesCleared++;
  if (!s.stats.hitThisBoss) s.stats.secrets.untouched = true;
  s.haz = []; s.ep = [];
  fx(s, { k: 'bossDie', x: e.x, y: e.y, id: e.bossId });
  // dawn wave: dissolve every remaining shade into embers
  for (const o of s.en) {
    if (o.dead || o === e) continue;
    o.dead = true;
    fx(s, { k: 'kill', x: o.x, y: o.y, type: o.type, r: o.r, quiet: true });
    if (o.xp) spawnPickup(s, 'ember', o.x, o.y, o.xp);
  }
  for (const q of s.pk) if (q.kind === 'ember' || q.kind === 'glim') q.mag = true;
  const cx = Math.max(-WORLD_R + 200, Math.min(WORLD_R - 200, e.x));
  const cy = Math.max(-WORLD_R + 200, Math.min(WORLD_R - 200, e.y));
  spawnPickup(s, 'bigchest', cx, cy, 1);
  s.rift = { x: cx, y: cy - 140, open: false, t: 0 };
}

export function hurtPlayer(s, dmg, src) {
  const p = s.p, S = s.S;
  if (p.god || p.inv > 0 || p.dashT > 0 || s.phase === 'dead' || s.phase === 'victory') return false;
  const final = Math.max(dmg * 0.25, dmg - S.armor) * (s.tune?.dmgTaken ?? 1);
  p.hp -= final;
  p.inv = S.iframes;
  p.hurtT = 0.35;
  s.stats.taken += final;
  if (s.phase === 'boss') s.stats.hitThisBoss = true;
  fx(s, { k: 'hurt', x: p.x, y: p.y, v: final });
  if (has(s, 'frost_locket') && (p.lockT || 0) <= 0) {
    p.lockT = 4;
    fx(s, { k: 'nova', x: p.x, y: p.y, r: 170, col: '#8fd8ff' });
    queryEnemies(s, p.x, p.y, 170, (e) => { if (!e.boss) e.freezeT = Math.max(e.freezeT, 1.5); });
  }
  if (src && has(s, 'bramble_mail')) damageEnemy(s, src, final * 3, { tag: 'verdant', crit: false, noProc: true });
  if (src && src.affix === 'vampiric') src.hp = Math.min(src.maxHp, src.hp + src.maxHp * 0.05);
  if (p.hp <= 0) {
    if (has(s, 'phoenix') && !s.phoenixUsed) {
      s.phoenixUsed = true;
      p.hp = S.maxHp * 0.5; p.inv = 2.5;
      fx(s, { k: 'revive', x: p.x, y: p.y });
      explode(s, p.x, p.y, 260, 120, { col: '#ffb347' });
    } else if (s.revives > 0) {
      s.revives--;
      p.hp = S.maxHp * 0.6; p.inv = 2.5;
      fx(s, { k: 'revive', x: p.x, y: p.y });
      explode(s, p.x, p.y, 220, 80, { col: '#8fd8ff', tag: 'frost', freeze: 2 });
    } else {
      p.hp = 0;
      s.phase = 'dead';
      fx(s, { k: 'death', x: p.x, y: p.y });
    }
  }
  return true;
}

export function gainXp(s, v) {
  const p = s.p;
  p.xp += v * s.S.xp * (s.tune?.xp ?? 1);
  s.stats.embers += v;
  while (p.xp >= p.xpNext) {
    p.xp -= p.xpNext;
    p.level++;
    p.xpNext = xpNeeded(p.level);
    s.pendingLevels++;
    s.stats.maxLevel = Math.max(s.stats.maxLevel, p.level);
    fx(s, { k: 'level', x: p.x, y: p.y, lv: p.level });
    if (has(s, 'dawn_bellows')) addWave(s, p.x, p.y, 230 * s.S.area, 520, 60, { col: '#ffcf6b', burn: 10, tag: 'flame', knock: 300 });
  }
}

// Player-owned expanding waves (novas)
export function addWave(s, x, y, maxR, spd, dmg, o = {}) {
  s.waves.push({ x, y, r: 0, maxR, spd, dmg, hit: [], col: o.col || '#fff', tag: o.tag, chill: o.chill, freeze: o.freeze, burn: o.burn, stun: o.stun, knock: o.knock || 140 });
  fx(s, { k: 'wave', x, y, maxR, spd, col: o.col || '#fff' });
}
export function updateWaves(s, dt) {
  for (let i = s.waves.length - 1; i >= 0; i--) {
    const w = s.waves[i];
    w.r += w.spd * dt;
    queryEnemies(s, w.x, w.y, w.r, (e) => {
      if (w.hit.includes(e.id)) return;
      const dx = e.x - w.x, dy = e.y - w.y, d = Math.hypot(dx, dy) || 1;
      if (d < w.r - 40 - e.r && w.r > 60) { w.hit.push(e.id); return; }
      w.hit.push(e.id);
      damageEnemy(s, e, w.dmg, { tag: w.tag, chill: w.chill, freeze: w.freeze, burn: w.burn, stun: w.stun, kx: dx / d, ky: dy / d, knock: w.knock });
    });
    if (w.r >= w.maxR) s.waves.splice(i, 1);
  }
}

// keeps circle (x,y,r) out of obstacles and inside the world. returns adjusted object
export function collideWorld(s, ent, r) {
  const G = s._obGrid;
  if (G) {
    const cx = Math.floor(ent.x / G.C), cy = Math.floor(ent.y / G.C);
    for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iy = cy - 1; iy <= cy + 1; iy++) {
      const arr = G.g.get(ix * 73856093 ^ iy * 19349663);
      if (!arr) continue;
      for (const o of arr) {
        const dx = ent.x - o.x, dy = ent.y - o.y, rr = o.r + r;
        const d2 = dx * dx + dy * dy;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 0.01;
          ent.x = o.x + (dx / d) * rr; ent.y = o.y + (dy / d) * rr;
        }
      }
    }
  }
  const d = Math.hypot(ent.x, ent.y), lim = WORLD_R - r;
  if (d > lim) { ent.x *= lim / d; ent.y *= lim / d; }
}

export function recompute(s) {
  const prevMax = s.S ? s.S.maxHp : 100;
  s.S = computeStats(s);
  if (s.S.maxHp > prevMax) s.p.hp += s.S.maxHp - prevMax;
  s.p.hp = Math.min(s.p.hp, s.S.maxHp);
}
