// Meta progression: rewards after a run, unlocks, achievements, talent purchases. Pure functions.
import { ACHIEVEMENTS } from '../data/achievements.js';
import { LANTERNS, LANTERN_ORDER } from '../data/lanterns.js';
import { TALENTS, talentCost } from '../data/talents.js';
import { gloomMods } from '../sim/stats.js';
import { GLYPHS } from '../data/glyphs.js';

export function computeDust(s) {
  const st = s.stats;
  const won = s.phase === 'victory';
  const base = st.kills / 30 + (s.stage - (s.endlessStart || 1)) * 12 + s.bossesKilled.length * 16 + s.p.level * 1.1 + Object.keys(st.secrets).length * 6 + st.rescued.length * 10 + (won && !s.endlessStart ? 60 : 0);
  return Math.round(base * gloomMods(s.gloom).dust * (s.S?.stardust || 1) * (s.mode === 'daily' ? 1.25 : 1));
}

export function runScore(s) {
  return Math.round(s.stage * 1000 + s.stats.kills + s.p.level * 20 + s.bossesKilled.length * 500 + (s.phase === 'victory' ? 5000 : 0));
}

/** Apply a finished run to the profile. Returns a summary for the results screen. */
export function applyRunToProfile(p, s, dailyKey) {
  const st = p.stats, rs = s.stats;
  const won = s.phase === 'victory' || (s.mode === 'endless' && s.bossesKilled.includes('hollowsun'));
  const dust = computeDust(s);
  p.dust += dust;
  if (!s.endlessStart) st.runs++;
  st.kills += rs.kills;
  st.embers += Math.round(rs.embers);
  st.maxStage = Math.max(st.maxStage, s.stage);
  st.maxLevel = Math.max(st.maxLevel, rs.maxLevel);
  st.goldens += rs.goldens;
  st.playTime += s.t;
  st.rescues += rs.rescued.length;
  for (const b of s.bossesKilled) st.bossKills[b] = (st.bossKills[b] || 0) + 1;
  for (const e of rs.evolutions) st.evolutions[e] = (st.evolutions[e] || 0) + 1;
  for (const k in rs.secrets) st.secrets[k] = true;
  if (won) {
    st.wins++;
    st.maxGloomWon = Math.max(st.maxGloomWon, s.gloom);
    if (!st.bestWinTime || s.t < st.bestWinTime) st.bestWinTime = Math.round(s.t);
    p.unlocks.gloom = Math.min(10, Math.max(p.unlocks.gloom, s.gloom + 1));
  }
  if (s.mode === 'daily') {
    st.dailyRuns++;
    if (dailyKey) p.daily[dailyKey] = Math.max(p.daily[dailyKey] || 0, runScore(s));
  }
  // codex
  for (const t in rs.killsByType) p.codex.enemies[t] = (p.codex.enemies[t] || 0) + rs.killsByType[t];
  for (const b of s.bossesKilled) p.codex.enemies['boss:' + b] = (p.codex.enemies['boss:' + b] || 0) + 1;
  for (const g of s.p.glyphs) if (!p.codex.glyphs.includes(g.id)) p.codex.glyphs.push(g.id);
  for (const r of rs.relicsFound) if (!p.codex.relics.includes(r)) p.codex.relics.push(r);
  for (const l of rs.lore) if (!p.codex.lore.includes(l)) p.codex.lore.push(l);
  // unlocks
  const newLanterns = [];
  for (const id of rs.rescued) if (!p.unlocks.lanterns.includes(id)) { p.unlocks.lanterns.push(id); newLanterns.push(id); }
  newLanterns.push(...checkLanternUnlocks(p));
  const newAch = checkAchievements(p);
  const summary = {
    won, dust, stage: s.stage, kills: rs.kills, level: s.p.level, time: Math.round(s.t), score: runScore(s),
    lantern: s.lantern, gloom: s.gloom, mode: s.mode, biome: s.biome, path: [...s.path],
    glyphs: s.p.glyphs.map((g) => ({ id: g.id, lv: g.lv, evo: g.evo })), relics: [...s.p.relics],
    newLanterns, newAch, dmg: Math.round(rs.dmg), date: Date.now(), bosses: [...s.bossesKilled],
  };
  p.history.unshift({ won, stage: s.stage, kills: rs.kills, level: s.p.level, time: summary.time, lantern: s.lantern, gloom: s.gloom, mode: s.mode, date: summary.date, score: summary.score });
  p.history.length = Math.min(p.history.length, 25);
  p.last = { lantern: s.lantern, gloom: s.gloom };
  p.suspended = null;
  return summary;
}

export function checkLanternUnlocks(p) {
  const out = [];
  for (const id of LANTERN_ORDER) {
    if (p.unlocks.lanterns.includes(id)) continue;
    const u = LANTERNS[id].unlock;
    if (!u) continue;
    let ok = false;
    if (u.kind === 'stage') ok = p.stats.maxStage >= u.v;
    else if (u.kind === 'boss') ok = (p.stats.bossKills[u.v] || 0) > 0;
    else if (u.kind === 'embers') ok = p.stats.embers >= u.v;
    else if (u.kind === 'secret') ok = !!p.stats.secrets[u.v];
    else if (u.kind === 'win') ok = p.stats.wins > 0;
    if (ok) { p.unlocks.lanterns.push(id); out.push(id); }
  }
  return out;
}

export function checkAchievements(p) {
  const out = [];
  for (const a of ACHIEVEMENTS) {
    if (p.achievements[a.id]) continue;
    let ok = false;
    try { ok = a.check(p); } catch { ok = false; }
    if (ok) { p.achievements[a.id] = Date.now(); p.dust += a.reward; out.push(a.id); }
  }
  return out;
}

export function canBuyTalent(p, id) {
  const t = TALENTS[id];
  const rank = p.talents[id] | 0;
  if (rank >= t.max) return { ok: false, reason: 'max' };
  if (t.req.length && !t.req.some((r) => (p.talents[r] | 0) > 0)) return { ok: false, reason: 'req' };
  const cost = talentCost(id, rank);
  if (p.dust < cost) return { ok: false, reason: 'dust', cost };
  return { ok: true, cost };
}
export function buyTalent(p, id) {
  const c = canBuyTalent(p, id);
  if (!c.ok) return false;
  p.dust -= c.cost;
  p.talents[id] = (p.talents[id] | 0) + 1;
  p.stats.dustSpent += c.cost;
  checkAchievements(p);
  return true;
}
export function refundTalents(p) {
  let back = 0;
  for (const id in p.talents) {
    if (id === 'heart') continue;
    for (let r = 0; r < (p.talents[id] | 0); r++) back += talentCost(id, r);
  }
  p.dust += back;
  p.talents = { heart: 1 };
  return back;
}

export function rescuableLanterns(p) {
  return Object.keys(LANTERNS).filter((id) => LANTERNS[id].unlock?.kind === 'rescue' && !p.unlocks.lanterns.includes(id));
}
export function loreAvailable(p) {
  const out = [];
  for (let i = 0; i < 12; i++) if (!p.codex.lore.includes(i)) out.push(i);
  return out;
}
export const ALL_GLYPHS = Object.keys(GLYPHS);
