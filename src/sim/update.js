import { ensureRuntime } from './state.js';
import { buildGrid, collideWorld, fx, gainXp, heal, lightRadius, queryEnemies, damageEnemy, updateWaves, has } from './combat.js';
import { updateWeapons, updateProjectiles, onDash } from './weapons.js';
import { updateEnemies } from './enemyai.js';
import { updateHazards } from './bosses.js';
import { updateDirector, updateBraziers, updateMapEvents, updateStars, openChest } from './director.js';
import { openNextModal, makePathOptions } from './choices.js';

/** Advance the simulation by dt seconds. input = { mx, my, dash } */
export function step(s, input, dt) {
  ensureRuntime(s);
  if (s.pause || s.phase === 'dead' || s.phase === 'victory') return;
  s.t += dt; s.st += dt;
  const p = s.p, S = s.S;

  // ---- player ----
  p.snuff += ((p.snuffTarget || 0) - p.snuff) * Math.min(1, dt * (p.snuffTarget ? 2.5 : 0.8));
  p.light = lightRadius(s);
  if (p.dashCharges < S.dashCharges) {
    p.dashCd -= dt;
    if (p.dashCd <= 0) { p.dashCharges++; p.dashCd = p.dashCharges < S.dashCharges ? S.dashCd : 0; }
  }
  let mx = input?.mx || 0, my = input?.my || 0;
  const ml = Math.hypot(mx, my);
  if (ml > 1) { mx /= ml; my /= ml; }
  if (ml > 0.05) { p.fx = mx / Math.max(ml, 0.001); p.fy = my / Math.max(ml, 0.001); }
  if (input?.dash && p.dashCharges > 0 && p.dashT <= 0) {
    const full = p.dashCharges === S.dashCharges;
    p.dashCharges--;
    if (full || p.dashCd <= 0) p.dashCd = S.dashCd;
    p.dashT = 0.2;
    p.dashDx = ml > 0.05 ? mx / ml : p.fx; p.dashDy = ml > 0.05 ? my / ml : p.fy;
    fx(s, { k: 'dash', x: p.x, y: p.y, dx: p.dashDx, dy: p.dashDy });
    onDash(s);
  }
  if (p.dashT > 0) {
    p.dashT -= dt;
    p.vx = p.dashDx * S.speed * 3.8; p.vy = p.dashDy * S.speed * 3.8;
    if (p.dashT <= 0) p.inv = Math.max(p.inv, 0.08);
  } else {
    const k = Math.min(1, dt * 14);
    p.vx += (mx * S.speed - p.vx) * k; p.vy += (my * S.speed - p.vy) * k;
  }
  p.x += p.vx * dt; p.y += p.vy * dt;
  collideWorld(s, p, p.r);
  if (p.inv > 0) p.inv -= dt;
  if (p.hurtT > 0) p.hurtT -= dt;
  if (p.lockT > 0) p.lockT -= dt;
  if (S.regen > 0 && p.hp < S.maxHp) p.hp = Math.min(S.maxHp, p.hp + S.regen * dt);
  if (has(s, 'bellkeeper')) {
    p.bellT -= dt;
    if (p.bellT <= 0) {
      p.bellT = 7;
      fx(s, { k: 'toll', x: p.x, y: p.y, r: p.light });
      buildGrid(s);
      queryEnemies(s, p.x, p.y, p.light, (e) => damageEnemy(s, e, 40, { tag: 'storm', stun: 0.8, crit: false }));
    }
  }

  // ---- world ----
  buildGrid(s);
  updateWeapons(s, dt);
  updateProjectiles(s, dt);
  updateWaves(s, dt);
  updateEnemies(s, dt);
  updateHazards(s, dt);
  updateStars(s, dt);
  updatePickups(s, dt);
  updateBraziers(s, dt);
  updateMapEvents(s, dt);
  updateDirector(s, dt);
  if (s.rift?.open && s.phase === 'cleared') {
    s.rift.t += dt;
    if (Math.hypot(p.x - s.rift.x, p.y - s.rift.y) < 56 && !s.pause && s.pendingRelics === 0 && s.pendingLevels === 0) {
      if (s.stage % 5 === 0 && s.mode !== 'endless') {
        s.phase = 'victory';
        fx(s, { k: 'victory' });
      } else {
        s.pause = { kind: 'path', options: makePathOptions(s) };
        s.rift.open = false;
        fx(s, { k: 'riftEnter' });
      }
    }
  }
  // compact dead enemies in place
  let w = 0;
  for (let i = 0; i < s.en.length; i++) { const e = s.en[i]; if (!e.dead) s.en[w++] = e; }
  s.en.length = w;
  openNextModal(s);
}

function updatePickups(s, dt) {
  const p = s.p, S = s.S;
  const mag2 = S.magnet * S.magnet;
  for (let i = s.pk.length - 1; i >= 0; i--) {
    const q = s.pk[i];
    q.t += dt;
    const dx = p.x - q.x, dy = p.y - q.y, d2 = dx * dx + dy * dy;
    const chest = q.kind === 'chest' || q.kind === 'bigchest';
    if (!chest && (q.mag || d2 < mag2)) {
      q.mag = true;
      const d = Math.sqrt(d2) || 1;
      const sp = 260 + q.t * 120 + (q.kind === 'star' ? 200 : 0);
      q.vx += ((dx / d) * sp - q.vx) * Math.min(1, dt * 8);
      q.vy += ((dy / d) * sp - q.vy) * Math.min(1, dt * 8);
    } else {
      const k = Math.exp(-5 * dt);
      q.vx *= k; q.vy *= k;
    }
    q.x += q.vx * dt; q.y += q.vy * dt;
    const cr = chest ? 34 : p.r + 10;
    if (d2 < cr * cr) {
      s.pk.splice(i, 1);
      switch (q.kind) {
        case 'ember': gainXp(s, q.v); fx(s, { k: 'pickup', v: q.v }); break;
        case 'glim': { const g = Math.round(q.v * S.glimmer); p.glimmer += g; s.stats.glimmer += g; fx(s, { k: 'glim', v: g }); break; }
        case 'bloom': heal(s, 10); break;
        case 'star':
          s.dir.starsGot = (s.dir.starsGot || 0) + 1;
          fx(s, { k: 'star', n: s.dir.starsGot });
          if (s.dir.starsGot === s.dir.stars) { s.pendingLevels++; fx(s, { k: 'banner', text: 'starsAll' }); }
          break;
        case 'chest': openChest(s, false); fx(s, { k: 'chest', x: q.x, y: q.y }); break;
        case 'bigchest': openChest(s, true); fx(s, { k: 'chest', x: q.x, y: q.y, big: true }); break;
      }
    }
  }
}
