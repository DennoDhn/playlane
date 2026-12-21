import { hashString } from '../core/rng.js';
import { BIOMES, MIDDLE_BIOMES, PATH_MODS } from '../data/biomes.js';
import { LANTERNS } from '../data/lanterns.js';
import { GLYPHS } from '../data/glyphs.js';
import { TALENTS } from '../data/talents.js';
import { rnd, rrange, rint, rpick, rchance, rshuffle } from './rand.js';
import { computeStats, addMods, gloomMods } from './stats.js';

export const SIM_VERSION = 1;
export const WORLD_R = 1900;
export const DT = 1 / 60;

export function metaModsFromTalents(talents) {
  const m = {};
  for (const id in talents || {}) {
    const rank = talents[id] | 0;
    if (rank > 0 && TALENTS[id]) addMods(m, TALENTS[id].mods, rank);
  }
  return m;
}

/**
 * Creates a fresh run.
 * opts: { seed, lantern, gloom, talents, mode: 'normal'|'daily'|'endless'|'demo', rescuable: [lanternIds], loreFound: n, dev }
 */
export function createRun(opts = {}) {
  const seed = (opts.seed ?? (Date.now() ^ (Math.random() * 1e9))) >>> 0;
  const s = {
    v: SIM_VERSION, seed, rng: seed || 1, mode: opts.mode || 'normal', gloom: opts.gloom | 0,
    lantern: opts.lantern || 'wisp', metaMods: metaModsFromTalents(opts.talents), runMods: {},
    t: 0, st: 0, stage: 0, biome: 'moor', pathMod: null, path: [], nextBiomes: [], eclipse: false,
    phase: 'explore', pause: null, pendingLevels: 0, pendingRelics: 0, pendingChest: 0,
    nextId: 1, boss: 0, bossesKilled: [], rescuable: opts.rescuable || [], dev: !!opts.dev,
    p: {
      x: 0, y: 0, vx: 0, vy: 0, fx: 1, fy: 0, r: 12, hp: 100, level: 1, xp: 0, xpNext: xpNeeded(1),
      dashT: 0, dashCd: 0, dashCharges: 1, dashDx: 0, dashDy: 0, inv: 0, snuff: 0, glimmer: 0,
      glyphs: [], sigils: [], relics: [], hurtT: 0, killCounter: 0, hitCounter: 0, bellT: 7, god: false,
    },
    en: [], pr: [], ep: [], zones: [], haz: [], pk: [], br: [], ob: [], ev: [], minions: [], beams: [], waves: [],
    sched: [], dir: { acc: 0, waveT: 45, eliteT: 40, surgeT: 0, golden: 0 },
    rerolls: 0, banishes: 0, banished: [], revives: 0,
    stats: { kills: 0, dmg: 0, taken: 0, embers: 0, glimmer: 0, killsByType: {}, elites: 0, goldens: 0, evolutions: [], relicsFound: [], secrets: {}, lore: [], noHitBoss: false, rescued: [], maxLevel: 1, stagesCleared: 0, hitThisBoss: false },
    loreAvail: opts.loreAvail ?? [],
    toast: null,
  };
  // starting glyph(s)
  const L = LANTERNS[s.lantern];
  if (L.glyph === 'random2') {
    const ids = rshuffle(s, Object.keys(GLYPHS)).slice(0, 2);
    for (const id of ids) s.p.glyphs.push(newGlyph(id));
  } else s.p.glyphs.push(newGlyph(L.glyph));
  s.S = computeStats(s);
  s.p.hp = s.S.maxHp;
  s.rerolls = 1 + (s.metaMods.rerolls || 0) + (L.mods.rerolls || 0);
  s.banishes = 0 + (s.metaMods.banishes || 0);
  s.revives = gloomMods(s.gloom).noRevive ? 0 : (s.metaMods.revives || 0);
  s.p.dashCharges = s.S.dashCharges;
  if (s.mode === 'daily') s.pathMod = 'starlit';
  setupStage(s, 'moor');
  return s;
}

export function newGlyph(id) { return { id, lv: 1, cd: 0.4, evo: false, acc: 0, t: 0, ring: 0 }; }

export function xpNeeded(level) { return Math.round(5 + level * 4 + level * level * 0.45); }

export function biomeEnemyBias(stage) { return stage; }

/** Prepare a new stage: world layout, braziers, events, obstacles. */
export function setupStage(s, biomeId) {
  s.stage += 1;
  s.biome = biomeId;
  s.path.push(biomeId);
  s.st = 0;
  s.phase = 'explore';
  s.boss = 0;
  s.eclipse = false;
  s.en = []; s.pr = []; s.ep = []; s.zones = []; s.haz = []; s.pk = []; s.br = []; s.ob = []; s.ev = []; s.beams = []; s.waves = [];
  s.sched = [];
  s.dir = { acc: 0, waveT: 50, eliteT: 38, surgeT: 0, golden: 0, forced: false };
  s.stats.hitThisBoss = false;
  s.p.x = 0; s.p.y = 0; s.p.vx = 0; s.p.vy = 0;
  s.stageSeed = (s.seed ^ Math.imul(s.stage, 0x9e3779b1)) >>> 0;
  const B = BIOMES[biomeId];

  // Braziers – three, spread around the center.
  const base = rnd(s) * Math.PI * 2;
  for (let i = 0; i < 3; i++) {
    const a = base + i * (Math.PI * 2 / 3) + rrange(s, -0.35, 0.35);
    const d = rrange(s, 820, 1300);
    s.br.push({ id: s.nextId++, x: Math.cos(a) * d, y: Math.sin(a) * d, lit: false, prog: 0 });
  }

  // Events placed on the map.
  const place = (minD, maxD) => {
    for (let tries = 0; tries < 40; tries++) {
      const a = rnd(s) * Math.PI * 2, d = rrange(s, minD, maxD);
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      let ok = true;
      for (const b of s.br) if ((b.x - x) ** 2 + (b.y - y) ** 2 < 300 * 300) ok = false;
      for (const e of s.ev) if ((e.x - x) ** 2 + (e.y - y) ** 2 < 300 * 300) ok = false;
      if (ok) return { x, y };
    }
    return { x: Math.cos(base + 1) * minD, y: Math.sin(base + 1) * minD };
  };
  const addEv = (kind, extra = {}, minD = 500, maxD = 1450) => {
    const pos = place(minD, maxD);
    const e = { id: s.nextId++, kind, x: pos.x, y: pos.y, done: false, seen: false, ...extra };
    s.ev.push(e);
    return e;
  };
  if (s.mode !== 'demo') {
    if (rchance(s, 0.65)) addEv('merchant', { stock: null }, 450, 1100);
    if (rchance(s, 0.5)) addEv('shrine', {}, 500, 1400);
    const rescue = s.rescuable.find((id) => LANTERNS[id]?.unlock?.biome === biomeId && !s.stats.rescued.includes(id));
    if (rescue) addEv('cage', { lantern: rescue, guards: 0, spawned: false }, 700, 1400);
    if (biomeId === 'archive' && !s.stats.secrets.bells) {
      for (let i = 0; i < 3; i++) addEv('bell', { secret: true, rung: false }, 600, 1700);
    }
    if (biomeId === 'moor' && rchance(s, 0.35)) addEv('moonwell', { secret: true }, 700, 1600);
    // Timed events
    const timed = rshuffle(s, ['golden', 'surge', 'starfall']);
    const pm = PATH_MODS[s.pathMod];
    s.sched.push({ t: rrange(s, 55, 110), kind: timed[0] });
    s.sched.push({ t: rrange(s, 150, 230), kind: timed[1] });
    if (pm?.golden) s.sched.push({ t: rrange(s, 120, 200), kind: 'golden' });
  }

  // Obstacles – avoid center, braziers and events.
  const count = s.mode === 'demo' ? 40 : B.obstacleCount;
  for (let i = 0, tries = 0; i < count && tries < count * 20; tries++) {
    const a = rnd(s) * Math.PI * 2, d = Math.sqrt(rnd(s)) * (WORLD_R - 90);
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    const r = rrange(s, 18, 38);
    if (x * x + y * y < 260 * 260) continue;
    let ok = true;
    for (const b of s.br) if ((b.x - x) ** 2 + (b.y - y) ** 2 < 190 * 190) { ok = false; break; }
    if (ok) for (const e of s.ev) if ((e.x - x) ** 2 + (e.y - y) ** 2 < 170 * 170) { ok = false; break; }
    if (ok) for (const o of s.ob) if ((o.x - x) ** 2 + (o.y - y) ** 2 < (o.r + r + 70) ** 2) { ok = false; break; }
    if (!ok) continue;
    s.ob.push({ x, y, r, kind: B.obstacles[rint(s, 0, B.obstacles.length - 1)], v: rint(s, 0, 3) });
    i++;
  }
  // Path choices for after this stage
  s.nextBiomes = [];
  s._obGrid = null;
}

/** Ensure transient runtime caches exist (after load or creation). */
export function ensureRuntime(s) {
  if (!s._fx) s._fx = [];
  if (!s._obGrid) buildObGrid(s);
  if (!s.S) s.S = computeStats(s);
  return s;
}

export function buildObGrid(s) {
  const g = new Map();
  const C = 160;
  for (const o of s.ob) {
    const x0 = Math.floor((o.x - o.r) / C), x1 = Math.floor((o.x + o.r) / C);
    const y0 = Math.floor((o.y - o.r) / C), y1 = Math.floor((o.y + o.r) / C);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const k = x * 73856093 ^ y * 19349663;
      let arr = g.get(k); if (!arr) g.set(k, (arr = []));
      arr.push(o);
    }
  }
  s._obGrid = { C, g };
}

export function serializeRun(s) {
  return JSON.stringify(s, (k, v) => (k.startsWith('_') ? undefined : v));
}
export function deserializeRun(json) {
  const s = typeof json === 'string' ? JSON.parse(json) : json;
  if (!s || s.v !== SIM_VERSION) throw new Error('Incompatible run version');
  s.S = computeStats(s);
  return ensureRuntime(s);
}

export function dailySeed(date = new Date()) {
  const key = `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`;
  return { key, seed: hashString('emberwake-omen-' + key) };
}

export { rpick };
