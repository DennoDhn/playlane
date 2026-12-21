import { rnd, rrange } from './rand.js';
import { fx, damageEnemy, hurtPlayer, collideWorld, inLight, queryEnemies } from './combat.js';
import { gloomMods } from './stats.js';
import { updateBoss } from './bosses.js';

export function updateEnemies(s, dt) {
  const p = s.p, S = s.S;
  const shy = S.res.radiance ? 0.8 : 0.92;
  const gm = gloomMods(s.gloom);
  let snuffNear = 0;
  for (const e of s.en) {
    if (e.dead) continue;
    e.t += dt;
    if (e.flash > 0) e.flash -= dt;
    if (e.inv > 0) e.inv -= dt;
    // statuses
    if (e.chillT > 0) e.chillT -= dt;
    if (e.freezeT > 0) e.freezeT -= dt;
    if (e.rootT > 0) e.rootT -= dt;
    if (e.shockT > 0) e.shockT -= dt;
    if (e.stunT > 0) e.stunT -= dt;
    if (e.burnT > 0) {
      e.burnT -= dt; e.burnAcc += dt;
      if (e.burnAcc >= 0.5) { e.burnAcc = 0; damageEnemy(s, e, e.burn * 0.5 / S.might, { tag: 'flame', crit: false, noProc: true }); if (e.dead) continue; }
    }
    if (e.life !== undefined) { e.life -= dt; if (e.life <= 0) { e.dead = true; fx(s, { k: 'vanish', x: e.x, y: e.y }); continue; } }
    if (e.boss) { updateBoss(s, e, dt); continue; }

    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;
    let mvx = 0, mvy = 0;
    const held = e.freezeT > 0 || e.stunT > 0 || e.rootT > 0;
    let speed = e.spd * (e.chillT > 0 ? 0.55 : 1) * (inLight(s, e) ? shy : 1);

    switch (e.type === 'bellguard' ? 'guard' : aiOf(e)) {
      case 'chase': mvx = ux; mvy = uy; break;
      case 'swarm': {
        const w = Math.sin(e.t * 4 + e.id) * 0.6;
        mvx = ux - uy * w; mvy = uy + ux * w;
        break;
      }
      case 'guard': {
        const cage = s.ev.find((v) => v.id === e.cage);
        if (cage && Math.hypot(p.x - cage.x, p.y - cage.y) > 380) {
          const cx = cage.x - e.x, cy = cage.y - e.y, cd = Math.hypot(cx, cy) || 1;
          if (cd > 90) { mvx = cx / cd; mvy = cy / cd; speed *= 0.6; }
        } else { mvx = ux; mvy = uy; }
        break;
      }
      case 'ranged': {
        const want = 230;
        const dir = d > want + 40 ? 1 : d < want - 40 ? -1 : 0;
        const str = Math.sin(e.t * 0.9 + e.id) > 0 ? 1 : -1;
        mvx = ux * dir - uy * str * 0.6; mvy = uy * dir + ux * str * 0.6;
        e.cd -= dt;
        if (e.cd <= 0 && d < 420 && !held) {
          e.cd = rrange(s, 2.2, 3.0);
          const sp = 210 * gm.projSpd;
          s.ep.push({ x: e.x, y: e.y, vx: ux * sp, vy: uy * sp, r: 8, dmg: e.dmg, life: 3, kind: 'ink' });
          fx(s, { k: 'eshoot', x: e.x, y: e.y });
        }
        break;
      }
      case 'dash': {
        // mode 0 approach, 1 windup, 2 dash, 3 recover
        if (e.mode === 0) {
          mvx = ux; mvy = uy;
          if (d < 270 && !held) { e.mode = 1; e.st = 0.65; e.ax = ux; e.ay = uy; fx(s, { k: 'warnLine', x: e.x, y: e.y, ax: ux, ay: uy, len: 300, t: 0.65 }); }
        } else if (e.mode === 1) {
          e.st -= dt; speed = 0;
          if (e.st > 0.2) { e.ax = ux; e.ay = uy; }
          if (e.st <= 0) { e.mode = 2; e.st = 0.42; }
        } else if (e.mode === 2) {
          e.st -= dt; mvx = e.ax; mvy = e.ay; speed = 470 * gm.spd;
          if (e.st <= 0) { e.mode = 3; e.st = 0.7; }
        } else { e.st -= dt; speed *= 0.3; mvx = ux; mvy = uy; if (e.st <= 0) e.mode = 0; }
        break;
      }
      case 'orbit': {
        if (e.mode === 0) {
          const ang = Math.atan2(-dy, -dx) + dt * 1.6;
          const want = 175;
          const tx = p.x + Math.cos(ang) * want, ty = p.y + Math.sin(ang) * want;
          const ox = tx - e.x, oy = ty - e.y, od = Math.hypot(ox, oy) || 1;
          mvx = ox / od; mvy = oy / od;
          e.st += dt;
          if (e.st > 3.2 + (e.id % 5) * 0.4 && d < 260) { e.mode = 1; e.st = 0; e.ax = ux; e.ay = uy; }
        } else {
          e.st += dt; mvx = e.ax; mvy = e.ay; speed *= 2.4;
          if (e.st > 0.85) { e.mode = 0; e.st = 0; }
        }
        break;
      }
      case 'bomber': {
        if (e.mode === 0) {
          mvx = ux; mvy = uy;
          if (d < 64 && !held) { e.mode = 1; e.st = 0.75; fx(s, { k: 'fuse', id: e.id }); }
        } else {
          e.st -= dt; speed *= 0.25; mvx = ux; mvy = uy;
          if (e.st <= 0) {
            e.dead = true;
            const R = 88;
            fx(s, { k: 'explode', x: e.x, y: e.y, r: R, col: '#ff5a3d', enemy: true });
            if (Math.hypot(p.x - e.x, p.y - e.y) < R + p.r) hurtPlayer(s, e.dmg, null);
            queryEnemies(s, e.x, e.y, R, (o) => { if (o !== e) damageEnemy(s, o, 40, { tag: 'flame', crit: false, noProc: true, noNum: true }); });
            continue;
          }
        }
        break;
      }
      case 'flee': {
        mvx = -ux; mvy = -uy;
        const w = Math.sin(e.t * 2 + e.id);
        mvx += -uy * w; mvy += ux * w;
        const nd = Math.hypot(e.x, e.y);
        if (nd > 1600) { mvx -= e.x / nd; mvy -= e.y / nd; }
        if (d > 520) speed *= 0.5;
        break;
      }
      case 'snuff': {
        mvx = ux; mvy = uy;
        if (d < 175) snuffNear = 1;
        break;
      }
    }
    if (held) { mvx = 0; mvy = 0; }
    const ml = Math.hypot(mvx, mvy);
    if (ml > 1) { mvx /= ml; mvy /= ml; }
    e.vx = mvx * speed; e.vy = mvy * speed;
    e.x += (e.vx + e.kx) * dt;
    e.y += (e.vy + e.ky) * dt;
    const kd = Math.exp(-9 * dt);
    e.kx *= kd; e.ky *= kd;
    collideWorld(s, e, e.r * 0.8);
    // contact damage
    const cr = e.r + p.r - 3;
    if (e.dmg > 0 && (p.x - e.x) ** 2 + (p.y - e.y) ** 2 < cr * cr) {
      if (e.type === 'bomber') { e.mode = 1; e.st = Math.min(e.st || 0.75, 0.15); }
      else hurtPlayer(s, e.dmg, e);
    }
  }
  p.snuffTarget = snuffNear;
  separate(s);
  // enemy projectiles
  for (let i = s.ep.length - 1; i >= 0; i--) {
    const b = s.ep[i];
    b.life -= dt;
    if (b.acc) { b.vx *= 1 + b.acc * dt; b.vy *= 1 + b.acc * dt; }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const rr = b.r + p.r - 4;
    if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < rr * rr && p.dashT <= 0 && p.inv <= 0) {
      hurtPlayer(s, b.dmg, null);
      if (b.kind === 'ink') p.snuff = Math.min(1, p.snuff + 0.6);
      s.ep.splice(i, 1);
      continue;
    }
    if (b.life <= 0) s.ep.splice(i, 1);
  }
}

function aiOf(e) {
  switch (e.type) {
    case 'skitter': return 'swarm';
    case 'spitter': return 'ranged';
    case 'dasher': return 'dash';
    case 'circler': return 'orbit';
    case 'bomber': return 'bomber';
    case 'golden': return 'flee';
    case 'snuffer': return 'snuff';
    default: return 'chase';
  }
}

// soft separation so hordes spread out instead of stacking
function separate(s) {
  const g = s._grid;
  if (!g) return;
  for (const arr of g.values()) {
    const n = arr.length;
    if (n < 2) continue;
    for (let i = 0; i < n; i++) {
      const a = arr[i];
      if (a.dead) continue;
      for (let j = i + 1; j < n; j++) {
        const b = arr[j];
        if (b.dead) continue;
        const dx = b.x - a.x, dy = b.y - a.y, rr = (a.r + b.r) * 0.85;
        const d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 0.0001) {
          const d = Math.sqrt(d2), push = (rr - d) * 0.5;
          const ux = dx / d, uy = dy / d;
          const ta = b.mass / (a.mass + b.mass), tb = 1 - ta;
          if (!a.boss) { a.x -= ux * push * ta; a.y -= uy * push * ta; }
          if (!b.boss) { b.x += ux * push * tb; b.y += uy * push * tb; }
        }
      }
    }
  }
}
