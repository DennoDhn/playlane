// Profile (meta-progression) model, versioned migrations and validation. Pure – no DOM.
import { hashString } from '../core/rng.js';

export const PROFILE_VERSION = 2;
export const GAME_VERSION = '1.1.0';

export function defaultProfile(name = 'Slot') {
  return {
    v: PROFILE_VERSION, name, created: Date.now(), updated: Date.now(),
    dust: 0,
    talents: { heart: 1 },
    unlocks: { lanterns: ['wisp'], gloom: 0 },
    stats: {
      runs: 0, wins: 0, kills: 0, embers: 0, bossKills: {}, maxStage: 1, evolutions: {}, maxGloomWon: -1,
      dailyRuns: 0, secrets: {}, rescues: 0, goldens: 0, maxLevel: 1, dustSpent: 0, playTime: 0, bestWinTime: 0,
    },
    codex: { enemies: {}, glyphs: [], relics: [], lore: [] },
    achievements: {},
    daily: {},
    history: [],
    last: { lantern: 'wisp', gloom: 0 },
    suspended: null,
  };
}

// Migrations: index = from-version. Each returns the profile at version+1.
export const MIGRATIONS = {
  // v0: pre-release format (flat "stardust", "lanterns" array at top level, no codex)
  0: (p) => {
    const n = defaultProfile(p.name || 'Slot');
    n.dust = p.stardust | 0;
    n.unlocks.lanterns = Array.isArray(p.lanterns) && p.lanterns.length ? p.lanterns : ['wisp'];
    n.talents = p.talents || { heart: 1 };
    n.stats.runs = p.runs | 0; n.stats.kills = p.kills | 0;
    n.v = 1;
    return n;
  },
  // v1 → v2: introduced daily omen records & run history, evolutions became a map
  1: (p) => {
    p.daily = p.daily || {};
    p.history = p.history || [];
    if (Array.isArray(p.stats?.evolutions)) p.stats.evolutions = Object.fromEntries(p.stats.evolutions.map((id) => [id, 1]));
    p.v = 2;
    return p;
  },
};

function fill(target, def) {
  // add any missing keys from defaults (deep), fix wrong types
  for (const k in def) {
    const dv = def[k];
    if (!(k in target) || target[k] === undefined) { target[k] = structuredCloneSafe(dv); continue; }
    if (dv && typeof dv === 'object' && !Array.isArray(dv)) {
      if (typeof target[k] !== 'object' || Array.isArray(target[k]) || target[k] === null) target[k] = structuredCloneSafe(dv);
      else fill(target[k], dv);
    } else if (Array.isArray(dv) && !Array.isArray(target[k])) target[k] = structuredCloneSafe(dv);
    else if (typeof dv === 'number' && typeof target[k] !== 'number') target[k] = Number(target[k]) || dv;
  }
  return target;
}
function structuredCloneSafe(v) { return v === null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)); }

export function migrateProfile(raw) {
  if (!raw || typeof raw !== 'object') return defaultProfile();
  let p = raw;
  let v = typeof p.v === 'number' ? p.v : 0;
  if (v > PROFILE_VERSION) throw new Error('Save from a newer game version');
  while (v < PROFILE_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) throw new Error('No migration from v' + v);
    p = m(p);
    v = p.v;
  }
  fill(p, defaultProfile(p.name));
  if (!p.unlocks.lanterns.includes('wisp')) p.unlocks.lanterns.unshift('wisp');
  p.dust = Math.max(0, Math.floor(p.dust));
  return p;
}

// ---------- export / import ----------
export function exportProfile(p) {
  const data = JSON.stringify({ ...p, suspended: p.suspended });
  return JSON.stringify({ format: 'emberwake-save', game: GAME_VERSION, v: p.v, exported: new Date().toISOString(), checksum: hashString(data), data });
}
export function importProfile(text) {
  let o;
  try { o = JSON.parse(text.trim()); } catch { throw new Error('invalid'); }
  if (!o || o.format !== 'emberwake-save' || typeof o.data !== 'string') throw new Error('invalid');
  if (hashString(o.data) !== o.checksum) throw new Error('checksum');
  return migrateProfile(JSON.parse(o.data));
}
