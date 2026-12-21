import { GLYPHS, SIGILS, MAX_GLYPHS, MAX_SIGILS, GLYPH_MAX_LV } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';
import { BIOMES, MIDDLE_BIOMES, PATH_MODS } from '../data/biomes.js';
import { rnd, rpick, rshuffle, rweighted, rint } from './rand.js';
import { newGlyph, setupStage } from './state.js';
import { recompute, fx, heal } from './combat.js';
import { gloomMods } from './stats.js';

// ---------------- level-up ----------------
export function levelPool(s) {
  const pool = [];
  const p = s.p;
  for (const g of p.glyphs) {
    const def = GLYPHS[g.id];
    if (!g.evo && g.lv >= GLYPH_MAX_LV && p.sigils.some((x) => x.id === def.evoWith)) pool.push([{ type: 'evo', id: g.id }, 1000]);
    else if (!g.evo && g.lv < GLYPH_MAX_LV) pool.push([{ type: 'glyph', id: g.id, lv: g.lv + 1 }, 10]);
  }
  if (p.glyphs.length < MAX_GLYPHS) {
    for (const id in GLYPHS) if (!p.glyphs.some((g) => g.id === id) && !s.banished.includes(id)) pool.push([{ type: 'newGlyph', id, lv: 1 }, 5.5]);
  }
  for (const sg of p.sigils) if (sg.lv < SIGILS[sg.id].max) pool.push([{ type: 'sigil', id: sg.id, lv: sg.lv + 1 }, 7]);
  if (p.sigils.length < MAX_SIGILS) {
    for (const id in SIGILS) if (!p.sigils.some((x) => x.id === id) && !s.banished.includes(id)) {
      // sigils that would evolve an owned glyph are a bit more likely
      const helps = p.glyphs.some((g) => GLYPHS[g.id].evoWith === id && !g.evo);
      pool.push([{ type: 'newSigil', id, lv: 1 }, helps ? 6.5 : 4.5]);
    }
  }
  return pool;
}

export function makeLevelOptions(s) {
  const pool = levelPool(s);
  const n = 3 + (rnd(s) < (s.S.luck - 1) * 0.6 ? 1 : 0);
  const out = [];
  const used = new Set();
  // guaranteed evolutions first
  for (const [o, w] of pool) if (o.type === 'evo' && out.length < n) { out.push(o); used.add(o.type + o.id); }
  let guard = 0;
  while (out.length < n && guard++ < 60) {
    const rest = pool.filter(([o]) => !used.has(o.type + o.id));
    if (!rest.length) break;
    const o = rweighted(s, rest);
    used.add(o.type + o.id);
    out.push(o);
  }
  if (!out.length) {
    out.push({ type: 'heal' });
    out.push({ type: 'glimmer' });
  }
  return out;
}

export function applyLevelOption(s, o) {
  const p = s.p;
  switch (o.type) {
    case 'evo': {
      const g = p.glyphs.find((x) => x.id === o.id);
      g.evo = true; g.cd = 0;
      if (!s.stats.evolutions.includes(o.id)) s.stats.evolutions.push(o.id);
      fx(s, { k: 'evolve', id: o.id, x: p.x, y: p.y });
      break;
    }
    case 'glyph': { const g = p.glyphs.find((x) => x.id === o.id); if (g) g.lv = Math.min(GLYPH_MAX_LV, g.lv + 1); break; }
    case 'newGlyph': if (p.glyphs.length < MAX_GLYPHS) p.glyphs.push(newGlyph(o.id)); break;
    case 'sigil': { const sg = p.sigils.find((x) => x.id === o.id); if (sg) sg.lv = Math.min(SIGILS[o.id].max, sg.lv + 1); break; }
    case 'newSigil': if (p.sigils.length < MAX_SIGILS) p.sigils.push({ id: o.id, lv: 1 }); break;
    case 'heal': heal(s, s.S.maxHp * 0.3); break;
    case 'glimmer': p.glimmer += 20; break;
  }
  recompute(s);
}

// random upgrade used by chests and the merchant
export function randomUpgrade(s) {
  const pool = levelPool(s).filter(([o]) => o.type !== 'newGlyph' && o.type !== 'newSigil');
  if (!pool.length) { s.p.glimmer += 15; return { type: 'glimmer' }; }
  const o = rweighted(s, pool.map(([o, w]) => [o, o.type === 'evo' ? 1000 : 1]));
  applyLevelOption(s, o);
  return o;
}

// ---------------- relics ----------------
export function makeRelicOptions(s, opts = {}) {
  const owned = new Set(s.p.relics);
  const n = opts.n || (s.p.relics.includes('compass') ? 4 : 3);
  const pool = Object.keys(RELICS).filter((id) => !owned.has(id) && !RELICS[id].secret && (opts.cursed || !RELICS[id].cursed));
  const luck = s.S.luck;
  const weighted = pool.map((id) => [id, RELICS[id].r === 1 ? 10 : RELICS[id].r === 2 ? 4.5 * luck : 1.3 * luck]);
  const out = [];
  while (out.length < n && weighted.length) {
    const id = rweighted(s, weighted);
    out.push(id);
    weighted.splice(weighted.findIndex((w) => w[0] === id), 1);
  }
  if (!out.length) out.push('__heal');
  return out;
}
export function applyRelic(s, id) {
  if (id === '__heal') { heal(s, s.S.maxHp); return; }
  if (!s.p.relics.includes(id)) s.p.relics.push(id);
  if (!s.stats.relicsFound.includes(id)) s.stats.relicsFound.push(id);
  const r = RELICS[id];
  if (r.mods?.rerolls) s.rerolls += r.mods.rerolls;
  if (r.mods?.banishes) s.banishes += r.mods.banishes;
  fx(s, { k: 'relic', id });
  recompute(s);
}

// ---------------- merchant ----------------
export function merchantStock(s) {
  const m = 1 + 0.35 * (s.stage - 1);
  const items = [
    { id: 'heal', price: Math.round(14 * m) },
    { id: 'upgrade', price: Math.round(26 * m) },
    { id: 'relic', price: Math.round(48 * m) },
    { id: 'reroll', price: Math.round(10 * m) },
    { id: 'banish', price: Math.round(12 * m) },
  ];
  return rshuffle(s, items).slice(0, 4).map((x) => ({ ...x, sold: false }));
}
export function buyItem(s, ev, idx) {
  const it = ev.stock[idx];
  if (!it || it.sold || s.p.glimmer < it.price) return false;
  s.p.glimmer -= it.price;
  it.sold = true;
  switch (it.id) {
    case 'heal': heal(s, s.S.maxHp * 0.5); break;
    case 'upgrade': it.result = randomUpgrade(s); break;
    case 'relic': s.pendingRelics++; break;
    case 'reroll': s.rerolls += 2; break;
    case 'banish': s.banishes += 1; break;
  }
  fx(s, { k: 'buy', id: it.id });
  return true;
}

// ---------------- shrine ----------------
export function shrineChoose(s, ev, choice) {
  ev.done = true;
  if (choice === 'blood') {
    s.runMods.maxHpPct = (s.runMods.maxHpPct || 0) - 0.15;
    recompute(s);
    s.pendingRelics++;
    s.forceRare = true;
  } else if (choice === 'curse') {
    s.curse = (s.curse || 0) + 1;
    s.p.glimmer += Math.round(30 * s.S.glimmer);
    s.pendingRelics++;
    s.cursedOffer = true;
  }
  fx(s, { k: 'shrine', choice });
}

// ---------------- paths ----------------
export function makePathOptions(s) {
  const visited = new Set(s.path);
  let next;
  if (s.mode !== 'endless' && s.stage >= 4) next = ['eclipse'];
  else if (s.mode !== 'endless') {
    next = MIDDLE_BIOMES.filter((b) => !visited.has(b));
    if (!next.length) next = ['eclipse'];
  } else {
    next = (s.stage + 1) % 5 === 0 ? ['eclipse'] : rshuffle(s, ['moor', ...MIDDLE_BIOMES]).slice(0, 2);
  }
  const mods = rshuffle(s, Object.keys(PATH_MODS));
  const opts = [];
  if (next.length === 1) {
    opts.push({ biome: next[0], mod: mods[0] });
    opts.push({ biome: next[0], mod: mods[1] });
  } else {
    next = rshuffle(s, next).slice(0, 2);
    next.forEach((b, i) => opts.push({ biome: b, mod: mods[i] }));
  }
  return opts;
}
export function choosePath(s, opt) {
  s.pathMod = opt.mod;
  const gm = gloomMods(s.gloom);
  setupStage(s, opt.biome);
  recompute(s);
  heal(s, s.S.maxHp * s.S.restHeal * gm.restHeal);
  if (s.p.relics.includes('lost_lantern')) { s.rerolls += 1; }
  s.curse = 0;
  s.pause = null;
  fx(s, { k: 'stageStart', biome: opt.biome, stage: s.stage });
}

export function rerollLevel(s) {
  if (s.rerolls <= 0 || s.pause?.kind !== 'levelup') return false;
  s.rerolls--;
  s.pause.options = makeLevelOptions(s);
  return true;
}
export function banishOption(s, idx) {
  if (s.banishes <= 0 || s.pause?.kind !== 'levelup') return false;
  const o = s.pause.options[idx];
  if (!o || (o.type !== 'newGlyph' && o.type !== 'newSigil')) return false;
  s.banishes--;
  s.banished.push(o.id);
  s.pause.options = makeLevelOptions(s);
  return true;
}

/** Opens the next pending modal if any. Returns true if the game is paused. */
export function openNextModal(s) {
  if (s.pause) return true;
  if (s.phase === 'dead' || s.phase === 'victory') return false;
  if (s.pendingLevels > 0) {
    s.pendingLevels--;
    s.pause = { kind: 'levelup', options: makeLevelOptions(s) };
    return true;
  }
  if (s.pendingRelics > 0) {
    s.pendingRelics--;
    const cursed = !!s.cursedOffer;
    s.cursedOffer = false;
    s.pause = { kind: 'relic', options: makeRelicOptions(s, { cursed }) };
    return true;
  }
  return false;
}

/** Resolve the current modal with a choice index (used by UI and bot). */
export function resolve(s, action, arg) {
  const P = s.pause;
  if (!P) return;
  switch (P.kind) {
    case 'levelup': applyLevelOption(s, P.options[arg]); s.pause = null; break;
    case 'relic': applyRelic(s, P.options[arg]); s.pause = null; break;
    case 'chest': s.pause = null; break;
    case 'merchant': {
      const ev = s.ev.find((e) => e.id === P.ev);
      if (action === 'buy' && ev) buyItem(s, ev, arg);
      else s.pause = null;
      break;
    }
    case 'shrine': {
      const ev = s.ev.find((e) => e.id === P.ev);
      if (ev) shrineChoose(s, ev, arg);
      s.pause = null;
      break;
    }
    case 'path': choosePath(s, P.options[arg]); break;
  }
}
