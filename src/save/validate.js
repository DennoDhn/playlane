// Structural validation of profiles (used by the Savegame Laboratory and the system check).
import { PROFILE_VERSION } from './profile.js';
import { TALENTS } from '../data/talents.js';
import { LANTERNS } from '../data/lanterns.js';
import { GLYPHS } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';
import { ENEMIES } from '../data/enemies.js';
import { BOSSES } from '../data/bosses.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { LORE } from '../data/lore.js';
import { SIM_VERSION } from '../sim/state.js';

/** Returns { ok, errors: [{path,msg}], warnings: [{path,msg}] } */
export function validateProfile(p) {
  const errors = [], warnings = [];
  const E = (path, msg) => errors.push({ path, msg });
  const W = (path, msg) => warnings.push({ path, msg });
  if (!p || typeof p !== 'object') { E('', 'kein Objekt'); return { ok: false, errors, warnings }; }
  if (p.v !== PROFILE_VERSION) E('v', `Version ${p.v}, erwartet ${PROFILE_VERSION}`);
  if (!Number.isFinite(p.dust) || p.dust < 0 || Math.floor(p.dust) !== p.dust) E('dust', 'muss eine nicht-negative ganze Zahl sein');
  if (!p.talents || typeof p.talents !== 'object') E('talents', 'fehlt');
  else for (const [id, r] of Object.entries(p.talents)) {
    if (!TALENTS[id]) W('talents.' + id, 'unbekanntes Talent');
    else if (!Number.isInteger(r) || r < 0 || r > TALENTS[id].max) E('talents.' + id, `Rang ${r} außerhalb 0–${TALENTS[id].max}`);
  }
  const lan = p.unlocks?.lanterns;
  if (!Array.isArray(lan)) E('unlocks.lanterns', 'fehlt');
  else {
    if (!lan.includes('wisp')) E('unlocks.lanterns', 'wisp muss immer freigeschaltet sein');
    for (const id of lan) if (!LANTERNS[id]) W('unlocks.lanterns', 'unbekannte Laterne ' + id);
    if (new Set(lan).size !== lan.length) W('unlocks.lanterns', 'doppelte Einträge');
  }
  const g = p.unlocks?.gloom;
  if (!Number.isInteger(g) || g < 0 || g > 10) E('unlocks.gloom', 'muss 0–10 sein');
  const st = p.stats || {};
  for (const k of ['runs', 'wins', 'kills', 'embers', 'maxStage', 'maxLevel', 'playTime']) if (!Number.isFinite(st[k]) || st[k] < 0) E('stats.' + k, 'muss eine nicht-negative Zahl sein');
  if (st.wins > st.runs) W('stats.wins', 'mehr Siege als Reisen');
  const cx = p.codex || {};
  for (const id of Object.keys(cx.enemies || {})) if (!ENEMIES[id] && !BOSSES[id.replace('boss:', '')]) W('codex.enemies', 'unbekannt: ' + id);
  for (const id of cx.glyphs || []) if (!GLYPHS[id]) W('codex.glyphs', 'unbekannt: ' + id);
  for (const id of cx.relics || []) if (!RELICS[id]) W('codex.relics', 'unbekannt: ' + id);
  for (const i of cx.lore || []) if (!(i >= 0 && i < LORE.length)) W('codex.lore', 'ungültiger Index ' + i);
  const achIds = new Set(ACHIEVEMENTS.map((a) => a.id));
  for (const id of Object.keys(p.achievements || {})) if (!achIds.has(id)) W('achievements', 'unbekannt: ' + id);
  if (!Array.isArray(p.history)) E('history', 'fehlt');
  else if (p.history.length > 25) W('history', 'länger als 25 Einträge');
  if (p.suspended) {
    try {
      const r = JSON.parse(p.suspended);
      if (r.v !== SIM_VERSION) W('suspended', `Reise aus Simulation v${r.v} nicht fortsetzbar (aktuell ${SIM_VERSION})`);
      else if (!r.p || !Number.isFinite(r.p.hp)) E('suspended', 'Reisezustand beschädigt');
    } catch { E('suspended', 'Reise ist kein gültiges JSON'); }
  }
  if (p.testSave) W('testSave', 'als Testspielstand markiert (mit Entwicklerwerkzeugen verändert)');
  return { ok: errors.length === 0, errors, warnings };
}

/** Sample saves of every historic format, for migration tests. */
export const LEGACY_SAMPLES = {
  v0: { stardust: 321.5, lanterns: ['wisp', 'cinder'], talents: { heart: 1, k_might: 2 }, runs: 12, kills: 4400 },
  v1: (() => ({ v: 1, name: 'Legacy v1', created: 1, updated: 1, dust: 77, talents: { heart: 1 }, unlocks: { lanterns: ['wisp'], gloom: 0 },
    stats: { runs: 3, wins: 0, kills: 900, embers: 2000, bossKills: {}, maxStage: 2, evolutions: ['mote'], maxGloomWon: -1, dailyRuns: 0, secrets: {}, rescues: 0, goldens: 0, maxLevel: 14, dustSpent: 0, playTime: 600, bestWinTime: 0 },
    codex: { enemies: { shade: 300 }, glyphs: ['mote'], relics: [], lore: [0] }, achievements: {}, last: { lantern: 'wisp', gloom: 0 }, suspended: null }))(),
};
