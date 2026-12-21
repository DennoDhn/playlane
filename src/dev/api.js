// Central developer interface. Every control of the Developer Control Center is an action defined here.
// Actions operate on the real engine (same functions the game uses), validate their input, are logged,
// can be undone (snapshot of run + profile) and report a structured result.
// The API is DOM-free so it runs headless in Node for regression tests and in the isolated system check.
import { DT, setupStage, serializeRun, deserializeRun, ensureRuntime, xpNeeded, newGlyph, createRun, SIM_VERSION } from '../sim/state.js';
import { step } from '../sim/update.js';
import { botInput, botResolve } from '../sim/bot.js';
import { spawnEnemy, spawnPickup, gainXp, heal, killEnemy, recompute, hurtPlayer, fx } from '../sim/combat.js';
import { applyLevelOption, applyRelic, openNextModal, makePathOptions, makeLevelOptions } from '../sim/choices.js';
import { spawnBoss } from '../sim/bosses.js';
import { midnight, openChest, lightBrazier, triggerRingWave, triggerTimedEvent, spawnElite } from '../sim/director.js';
import { BASE, gloomMods } from '../sim/stats.js';
import { GLYPHS, SIGILS, MAX_GLYPHS, MAX_SIGILS, GLYPH_MAX_LV } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';
import { ENEMIES, ELITE_AFFIXES } from '../data/enemies.js';
import { BIOMES } from '../data/biomes.js';
import { BOSSES } from '../data/bosses.js';
import { LANTERNS, LANTERN_ORDER } from '../data/lanterns.js';
import { TALENTS } from '../data/talents.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { defaultProfile, migrateProfile, exportProfile, importProfile, PROFILE_VERSION } from '../save/profile.js';
import { SLOTS, loadSlot, saveSlot, slotKey, rawGet, rawKeys, devWrite, readRegularSlot, getNamespace, isDevNamespace, REGULAR_NS } from '../save/storage.js';
import { validateProfile, LEGACY_SAMPLES } from '../save/validate.js';
import { checkRunInvariants } from './invariants.js';
import { PRESETS, buildPreset, fillCodex } from './presets.js';
import { hashString } from '../core/rng.js';

export const CATEGORIES = {
  quick: 'Schnellaktionen', state: 'Spielzustand', content: 'Inhalte', sim: 'Simulation', saves: 'Spielstände', diag: 'Diagnose',
};
const ids = (o) => Object.keys(o);
const MAX_LEVEL = 99;
const RES_FIELDS = ['hp', 'glimmer', 'xp', 'level', 'rerolls', 'banishes', 'revives', 'dashCharges', 'gloom', 'stageTime'];
const TUNE_KEYS = { spawn: 'Spawnrate', enemyHp: 'Gegner-Leben', dmgTaken: 'Erlittener Schaden', playerDmg: 'Eigener Schaden', xp: 'Erfahrung' };
const EVENT_KINDS = ['golden', 'surge', 'starfall', 'ringWave', 'elite'];
const MAP_EVENTS = ['merchant', 'shrine', 'cage', 'bell', 'moonwell'];

// ------------------------------------------------------------------ helpers
function need(cond, msg) { if (!cond) throw new DevError(msg); }
export class DevError extends Error {}

function rebuildAfterItems(s) { recompute(s); if (s.p.hp > s.S.maxHp) s.p.hp = s.S.maxHp; s.p.dashCharges = Math.min(s.p.dashCharges, s.S.dashCharges); }
function nearPlayer(s, d = 220) {
  const a = Math.atan2(-s.p.y, -s.p.x) + 0.5; // bias towards the centre so it stays inside the world
  return { x: s.p.x + Math.cos(a) * d, y: s.p.y + Math.sin(a) * d };
}
function resolveLevelsAuto(s, limit = 200) {
  let n = 0;
  while (n < limit) {
    if (s.pause?.kind === 'levelup') { botResolve(s); n++; continue; }
    if (s.pendingLevels > 0 && !s.pause) { s.pendingLevels--; s.pause = { kind: 'levelup', options: makeLevelOptions(s) }; continue; }
    break;
  }
  return n;
}
function setLevel(s, lv) {
  s.p.level = lv;
  s.p.xpNext = xpNeeded(lv);
  s.p.xp = Math.min(s.p.xp, s.p.xpNext - 0.01);
  s.stats.maxLevel = Math.max(s.stats.maxLevel, lv);
}
function strongBuild(s, glyphIds) {
  s.p.glyphs = []; s.p.sigils = [];
  for (const id of glyphIds.slice(0, MAX_GLYPHS)) { const g = newGlyph(id); g.lv = GLYPH_MAX_LV; s.p.glyphs.push(g); }
  for (const g of s.p.glyphs.slice(0, MAX_SIGILS)) s.p.sigils.push({ id: GLYPHS[g.id].evoWith, lv: SIGILS[GLYPHS[g.id].evoWith].max });
  for (const g of s.p.glyphs) { g.evo = true; if (!s.stats.evolutions.includes(g.id)) s.stats.evolutions.push(g.id); }
}
function seededPick(seed) { let x = seed >>> 0 || 1; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }

// ------------------------------------------------------------------ action registry
// fields: cat, label, desc, params [{name,type,label,options|min|max,default}], needs ('run'|'menu'|null),
// mutates ('run'|'profile'|'both'|null), confirm (string), quick (bool), run(ctx,args) → {msg,data,warn}
export const ACTIONS = {
  // ================= QUICK =================
  'quick.unlockAll': {
    cat: 'quick', quick: true, label: 'Alles freischalten', desc: 'Alle Laternen, Düsternis 10, kompletter Kodex und alle Erfolge (Profil).', mutates: 'profile',
    run({ profile: p }) {
      p.unlocks.lanterns = [...LANTERN_ORDER]; p.unlocks.gloom = 10; fillCodex(p, 1);
      for (const a of ACHIEVEMENTS) p.achievements[a.id] = p.achievements[a.id] || Date.now();
      return { msg: `${LANTERN_ORDER.length} Laternen, Düsternis 10, Kodex & ${ACHIEVEMENTS.length} Erfolge freigeschaltet` };
    },
  },
  'quick.maxResources': {
    cat: 'quick', quick: true, label: 'Ressourcen maximieren', desc: 'Sternstaub 99 999; in einer Reise zusätzlich Glimmer 9 999, volle Flamme, 99 Neuwürfe & Verbannungen.', mutates: 'both',
    run({ profile: p, run: s }) {
      p.dust = 99999;
      if (s) { s.p.glimmer = 9999; s.rerolls = 99; s.banishes = 99; s.p.hp = s.S.maxHp; return { msg: 'Profil- und Reise-Ressourcen maximiert' }; }
      return { msg: 'Sternstaub auf 99 999 gesetzt (keine aktive Reise)' };
    },
  },
  'quick.maxLevel': {
    cat: 'quick', quick: true, label: 'Maximale Stufe', desc: 'Steigt bis Stufe 60 auf; jede Stufe wählt über die echte Aufwertungslogik.', needs: 'run', mutates: 'run',
    run({ run: s }) {
      const from = s.p.level;
      let guard = 0;
      while (s.p.level < 60 && guard++ < 200) { gainXp(s, (s.p.xpNext - s.p.xp) / (s.S.xp * (s.tune?.xp ?? 1)) + 0.001); resolveLevelsAuto(s); }
      return { msg: `Stufe ${from} → ${s.p.level}, ${s.p.glyphs.length} Glyphen, ${s.p.sigils.length} Siegel` };
    },
  },
  'quick.endgame': {
    cat: 'quick', quick: true, label: 'Endgame testen', desc: 'Neue Test-Reise direkt im Herz der Finsternis mit voll entwickeltem Build.',
    params: [{ name: 'gloom', type: 'int', label: 'Düsternis', min: 0, max: 10, default: 10 }],
    run({ host }, { gloom }) {
      const s = host.startRun({ lantern: 'wisp', gloom });
      s.stage = 4; setupStage(s, 'eclipse');
      s.path = ['moor', 'archive', 'grove', 'clock', 'eclipse'];
      strongBuild(s, ['mote', 'lance', 'bell', 'halo', 'prism']);
      setLevel(s, 50);
      for (const id of ['ember_heart', 'thunder_jar', 'phoenix', 'compass']) if (RELICS[id]) applyRelic(s, id);
      s.devTouched = true; rebuildAfterItems(s); s.p.hp = s.S.maxHp;
      host.onStageChange?.();
      return { msg: `Endgame: Gebiet 5, Stufe 50, 5 Evolutionen, Düsternis ${gloom}` };
    },
  },
  'quick.newTestRun': {
    cat: 'quick', quick: true, label: 'Neue Test-Reise', desc: 'Startet sofort eine neue Reise (Laterne, Düsternis, Seed wählbar).',
    params: [
      { name: 'lantern', type: 'enum', label: 'Laterne', options: () => LANTERN_ORDER, default: 'wisp' },
      { name: 'gloom', type: 'int', label: 'Düsternis', min: 0, max: 10, default: 0 },
      { name: 'seed', type: 'int', label: 'Seed (0 = zufällig)', min: 0, max: 4294967295, default: 0 },
    ],
    run({ host }, { lantern, gloom, seed }) {
      const s = host.startRun({ lantern, gloom, seed: seed || undefined });
      s.devTouched = true;
      return { msg: `Reise gestartet: ${lantern}, Düsternis ${gloom}, Seed ${s.seed}` };
    },
  },
  'quick.randomScenario': {
    cat: 'quick', quick: true, label: 'Zufälliges Szenario', desc: 'Zufälliges Gebiet, Build, Relikte und Stufe – reproduzierbar über den Seed.',
    params: [{ name: 'seed', type: 'int', label: 'Seed (0 = zufällig)', min: 0, max: 4294967295, default: 0 }],
    run({ host }, { seed }) {
      const sd = seed || ((Math.random() * 4294967295) >>> 0);
      const r = seededPick(sd), pick = (a) => a[Math.floor(r() * a.length)];
      const s = host.startRun({ lantern: pick(LANTERN_ORDER), gloom: Math.floor(r() * 6), seed: sd });
      const biome = pick(ids(BIOMES));
      s.stage = Math.floor(r() * 4); setupStage(s, biome);
      const gl = [...ids(GLYPHS)].sort(() => r() - 0.5).slice(0, 2 + Math.floor(r() * 4));
      for (const id of gl) if (!s.p.glyphs.some((g) => g.id === id) && s.p.glyphs.length < MAX_GLYPHS) { const g = newGlyph(id); g.lv = 1 + Math.floor(r() * GLYPH_MAX_LV); s.p.glyphs.push(g); }
      for (const id of [...ids(SIGILS)].sort(() => r() - 0.5).slice(0, Math.floor(r() * 4))) s.p.sigils.push({ id, lv: 1 + Math.floor(r() * SIGILS[id].max) });
      for (const id of ids(RELICS).filter((x) => !RELICS[x].secret).sort(() => r() - 0.5).slice(0, Math.floor(r() * 7))) applyRelic(s, id);
      setLevel(s, 5 + Math.floor(r() * 35));
      s.devTouched = true; rebuildAfterItems(s); s.p.hp = s.S.maxHp;
      host.onStageChange?.();
      return { msg: `Szenario ${sd}: ${biome}, Gebiet ${s.stage}, Stufe ${s.p.level}, ${s.p.glyphs.length} Glyphen, ${s.p.relics.length} Relikte`, data: { seed: sd } };
    },
  },
  'quick.resetProgress': {
    cat: 'quick', quick: true, label: 'Fortschritt zurücksetzen', desc: 'Setzt das aktive Test-Profil auf ein frisches Profil zurück.', mutates: 'profile', confirm: 'Aktives Test-Profil vollständig zurücksetzen?',
    run({ host, profile }) {
      const p = defaultProfile(profile.name);
      p.testSave = true;
      host.setProfile(p);
      return { msg: 'Profil zurückgesetzt' };
    },
  },
  'quick.snapshot': {
    cat: 'quick', quick: true, label: 'Test-Stand sichern', desc: 'Schneller Snapshot von Profil und laufender Reise.',
    run(ctx) { return ACTIONS['save.snapshot'].run(ctx, { name: 'Schnellsicherung' }); },
  },
  'quick.undo': {
    cat: 'quick', quick: true, label: 'Rückgängig', desc: 'Macht die letzte verändernde Entwickleraktion rückgängig.',
    run({ api }) { return api.undo(); },
  },

  // ================= STATE (run) =================
  'res.set': {
    cat: 'state', label: 'Wert setzen/ändern', desc: 'Ressourcen und Werte der Reise direkt setzen oder addieren.', needs: 'run', mutates: 'run',
    params: [
      { name: 'field', type: 'enum', label: 'Feld', options: RES_FIELDS, default: 'glimmer' },
      { name: 'mode', type: 'enum', label: 'Modus', options: ['set', 'add'], default: 'add' },
      { name: 'value', type: 'num', label: 'Wert', min: -1e6, max: 1e6, default: 100 },
    ],
    run({ run: s }, { field, mode, value }) {
      const cur = { hp: s.p.hp, glimmer: s.p.glimmer, xp: s.p.xp, level: s.p.level, rerolls: s.rerolls, banishes: s.banishes, revives: s.revives, dashCharges: s.p.dashCharges, gloom: s.gloom, stageTime: s.st }[field];
      let v = mode === 'add' ? cur + value : value;
      const clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));
      switch (field) {
        case 'hp': v = clamp(v, 1, s.S.maxHp); s.p.hp = v; break;
        case 'glimmer': v = Math.round(clamp(v, 0, 999999)); s.p.glimmer = v; break;
        case 'xp': {
          v = Math.max(0, v); s.p.xp = 0;
          const before = s.p.level; gainXp(s, v / (s.S.xp * (s.tune?.xp ?? 1)));
          return { msg: `Erfahrung +${Math.round(v)} → Stufe ${before} → ${s.p.level} (${s.pendingLevels + (s.pause?.kind === 'levelup' ? 1 : 0)} Wahlen offen)` };
        }
        case 'level': v = Math.round(clamp(v, 1, MAX_LEVEL)); setLevel(s, v); break;
        case 'rerolls': v = Math.round(clamp(v, 0, 999)); s.rerolls = v; break;
        case 'banishes': v = Math.round(clamp(v, 0, 999)); s.banishes = v; break;
        case 'revives': v = Math.round(clamp(v, 0, 9)); s.revives = v; break;
        case 'dashCharges': v = Math.round(clamp(v, 0, s.S.dashCharges)); s.p.dashCharges = v; break;
        case 'gloom': v = Math.round(clamp(v, 0, 10)); s.gloom = v; rebuildAfterItems(s); break;
        case 'stageTime': v = clamp(v, 0, 3600); s.st = v; break;
      }
      return { msg: `${field}: ${fmtN(cur)} → ${fmtN(v)}`, data: { before: cur, after: v } };
    },
  },
  'player.heal': { cat: 'state', label: 'Voll heilen', desc: 'Flamme auf Maximum.', needs: 'run', mutates: 'run', run({ run: s }) { const b = s.p.hp; s.p.hp = s.S.maxHp; return { msg: `Flamme ${Math.round(b)} → ${s.S.maxHp}` }; } },
  'player.god': {
    cat: 'state', label: 'Gottmodus', desc: 'Kein Schaden (echte Schadensprüfung in hurtPlayer).', needs: 'run', mutates: 'run',
    params: [{ name: 'on', type: 'bool', label: 'Aktiv', default: true }],
    run({ run: s }, { on }) { s.p.god = on; return { msg: `Gottmodus ${on ? 'an' : 'aus'}` }; },
  },
  'level.up': {
    cat: 'state', label: 'Stufenaufstieg', desc: 'Echte Erfahrung bis zur nächsten Stufe; Wahl manuell (Fenster) oder automatisch.', needs: 'run', mutates: 'run',
    params: [{ name: 'count', type: 'int', label: 'Anzahl', min: 1, max: 50, default: 1 }, { name: 'auto', type: 'bool', label: 'Automatisch wählen', default: false }],
    run({ run: s }, { count, auto }) {
      const from = s.p.level;
      for (let i = 0; i < count; i++) { gainXp(s, (s.p.xpNext - s.p.xp) / (s.S.xp * (s.tune?.xp ?? 1)) + 0.001); if (auto) resolveLevelsAuto(s); }
      if (!auto) openNextModal(s);
      return { msg: `Stufe ${from} → ${s.p.level}${auto ? ' (automatisch gewählt)' : ' – Auswahl offen'}` };
    },
  },
  'glyph.add': {
    cat: 'state', label: 'Glyphe hinzufügen', needs: 'run', mutates: 'run', desc: 'Fügt eine Glyphe hinzu (max. 5) oder steigert sie um eine Stufe.',
    params: [{ name: 'id', type: 'enum', label: 'Glyphe', options: () => ids(GLYPHS) }],
    run({ run: s }, { id }) {
      const g = s.p.glyphs.find((x) => x.id === id);
      if (g) { need(g.lv < GLYPH_MAX_LV, 'Glyphe ist bereits auf Höchststufe'); applyLevelOption(s, { type: 'glyph', id }); rebuildAfterItems(s); return { msg: `${id} → Stufe ${g.lv}` }; }
      need(s.p.glyphs.length < MAX_GLYPHS, `Höchstens ${MAX_GLYPHS} Glyphen – erst eine entfernen`);
      applyLevelOption(s, { type: 'newGlyph', id }); rebuildAfterItems(s);
      return { msg: `${id} hinzugefügt` };
    },
  },
  'glyph.set': {
    cat: 'state', label: 'Glyphenstufe setzen', needs: 'run', mutates: 'run', desc: 'Stufe 1–6 und Evolution einer vorhandenen Glyphe.',
    params: [{ name: 'id', type: 'enum', label: 'Glyphe', options: ({ run }) => run ? run.p.glyphs.map((g) => g.id) : [] }, { name: 'lv', type: 'int', label: 'Stufe', min: 1, max: GLYPH_MAX_LV, default: 6 }, { name: 'evo', type: 'bool', label: 'Entwickelt', default: false }],
    run({ run: s }, { id, lv, evo }) {
      const g = s.p.glyphs.find((x) => x.id === id);
      need(g, 'Glyphe nicht vorhanden');
      g.lv = lv;
      if (evo && !g.evo) { g.evo = true; g.cd = 0; if (!s.stats.evolutions.includes(id)) s.stats.evolutions.push(id); fx(s, { k: 'evolve', id }); }
      if (!evo) g.evo = false;
      rebuildAfterItems(s);
      return { msg: `${id}: Stufe ${lv}${g.evo ? ', entwickelt' : ''}` };
    },
  },
  'glyph.remove': {
    cat: 'state', label: 'Glyphe entfernen', needs: 'run', mutates: 'run', desc: 'Entfernt eine Glyphe aus dem Build.',
    params: [{ name: 'id', type: 'enum', label: 'Glyphe', options: ({ run }) => run ? run.p.glyphs.map((g) => g.id) : [] }],
    run({ run: s }, { id }) {
      need(s.p.glyphs.some((g) => g.id === id), 'Glyphe nicht vorhanden');
      s.p.glyphs = s.p.glyphs.filter((g) => g.id !== id);
      s.pr = s.pr.filter((b) => b.w !== id);
      rebuildAfterItems(s);
      return { msg: `${id} entfernt` };
    },
  },
  'sigil.add': {
    cat: 'state', label: 'Siegel hinzufügen', needs: 'run', mutates: 'run', desc: 'Fügt ein Siegel hinzu (max. 5) oder steigert es.',
    params: [{ name: 'id', type: 'enum', label: 'Siegel', options: () => ids(SIGILS) }],
    run({ run: s }, { id }) {
      const sg = s.p.sigils.find((x) => x.id === id);
      if (sg) { need(sg.lv < SIGILS[id].max, 'Siegel ist bereits auf Höchststufe'); applyLevelOption(s, { type: 'sigil', id }); rebuildAfterItems(s); return { msg: `${id} → Stufe ${sg.lv}` }; }
      need(s.p.sigils.length < MAX_SIGILS, `Höchstens ${MAX_SIGILS} Siegel`);
      applyLevelOption(s, { type: 'newSigil', id }); rebuildAfterItems(s);
      return { msg: `${id} hinzugefügt` };
    },
  },
  'sigil.remove': {
    cat: 'state', label: 'Siegel entfernen', needs: 'run', mutates: 'run', desc: 'Entfernt ein Siegel.',
    params: [{ name: 'id', type: 'enum', label: 'Siegel', options: ({ run }) => run ? run.p.sigils.map((g) => g.id) : [] }],
    run({ run: s }, { id }) {
      need(s.p.sigils.some((g) => g.id === id), 'Siegel nicht vorhanden');
      s.p.sigils = s.p.sigils.filter((g) => g.id !== id); rebuildAfterItems(s);
      return { msg: `${id} entfernt` };
    },
  },
  'relic.add': {
    cat: 'state', label: 'Relikt geben', needs: 'run', mutates: 'run', desc: 'Fügt ein Relikt über die echte Reliktlogik hinzu.',
    params: [{ name: 'id', type: 'enum', label: 'Relikt', options: () => ids(RELICS) }],
    run({ run: s }, { id }) {
      need(!s.p.relics.includes(id), 'Relikt bereits vorhanden');
      applyRelic(s, id); rebuildAfterItems(s);
      return { msg: `${id} erhalten` };
    },
  },
  'relic.remove': {
    cat: 'state', label: 'Relikt entfernen', needs: 'run', mutates: 'run', desc: 'Entfernt ein Relikt; Werte werden neu berechnet.',
    params: [{ name: 'id', type: 'enum', label: 'Relikt', options: ({ run }) => run ? [...run.p.relics] : [] }],
    run({ run: s }, { id }) {
      need(s.p.relics.includes(id), 'Relikt nicht vorhanden');
      s.p.relics = s.p.relics.filter((r) => r !== id); rebuildAfterItems(s);
      return { msg: `${id} entfernt` };
    },
  },
  'relic.offer': { cat: 'state', label: 'Relikt-Wahl öffnen', desc: 'Öffnet das echte Relikt-Auswahlfenster.', needs: 'run', mutates: 'run', run({ run: s }) { s.pendingRelics++; openNextModal(s); return { msg: 'Relikt-Wahl geöffnet' }; } },
  'stat.mod': {
    cat: 'state', label: 'Wertmodifikator', needs: 'run', mutates: 'run', desc: 'Setzt einen Modifikator der Reise (z. B. might 0.5 = +50 % Schaden). Wird über computeStats übernommen.',
    params: [{ name: 'stat', type: 'enum', label: 'Wert', options: () => ids(BASE), default: 'might' }, { name: 'value', type: 'num', label: 'Modifikator', min: -5, max: 50, default: 0.5 }],
    run({ run: s }, { stat, value }) {
      const before = s.S[stat === 'light' ? 'lightR' : stat === 'cdr' ? 'cd' : stat];
      s.runMods[stat] = value; rebuildAfterItems(s);
      const after = s.S[stat === 'light' ? 'lightR' : stat === 'cdr' ? 'cd' : stat];
      return { msg: `${stat} = ${value}${before !== undefined ? ` (effektiv ${fmtN(before)} → ${fmtN(after)})` : ''}` };
    },
  },
  'stat.clear': { cat: 'state', label: 'Modifikatoren löschen', desc: 'Entfernt alle Reise-Modifikatoren (auch die von Blutschreinen).', needs: 'run', mutates: 'run', run({ run: s }) { const n = ids(s.runMods).length; s.runMods = {}; rebuildAfterItems(s); return { msg: `${n} Modifikatoren entfernt` }; } },
  'tune.set': {
    cat: 'sim', label: 'Spielparameter (live)', needs: 'run', mutates: 'run', desc: 'Multiplikatoren direkt in der Engine: Spawnrate, Gegnerleben, erlittener/eigener Schaden, Erfahrung.',
    params: [{ name: 'key', type: 'enum', label: 'Parameter', options: ids(TUNE_KEYS), default: 'spawn' }, { name: 'value', type: 'num', label: 'Faktor', min: 0, max: 20, default: 1 }],
    run({ run: s }, { key, value }) { s.tune = { ...(s.tune || {}), [key]: value }; return { msg: `${TUNE_KEYS[key]} × ${value}` }; },
  },
  'tune.reset': { cat: 'sim', label: 'Parameter zurücksetzen', needs: 'run', mutates: 'run', desc: 'Alle Live-Multiplikatoren auf 1.', run({ run: s }) { delete s.tune; return { msg: 'Spielparameter zurückgesetzt' }; } },

  // ================= STATE (profile) =================
  'profile.dust': {
    cat: 'state', label: 'Sternstaub', desc: 'Sternstaub des Profils setzen oder ändern.', mutates: 'profile',
    params: [{ name: 'mode', type: 'enum', label: 'Modus', options: ['add', 'set'], default: 'add' }, { name: 'value', type: 'int', label: 'Wert', min: -999999, max: 999999, default: 500 }],
    run({ profile: p }, { mode, value }) { const b = p.dust; p.dust = Math.max(0, mode === 'add' ? p.dust + value : value); return { msg: `Sternstaub ${b} → ${p.dust}` }; },
  },
  'profile.lantern': {
    cat: 'state', label: 'Laterne freischalten/sperren', mutates: 'profile', desc: 'Irrlicht bleibt immer frei.',
    params: [{ name: 'id', type: 'enum', label: 'Laterne', options: () => LANTERN_ORDER }, { name: 'unlocked', type: 'bool', label: 'Frei', default: true }],
    run({ profile: p }, { id, unlocked }) {
      if (unlocked) { if (!p.unlocks.lanterns.includes(id)) p.unlocks.lanterns.push(id); }
      else { need(id !== 'wisp', 'Irrlicht kann nicht gesperrt werden'); p.unlocks.lanterns = p.unlocks.lanterns.filter((x) => x !== id); }
      return { msg: `${id} ${unlocked ? 'freigeschaltet' : 'gesperrt'}` };
    },
  },
  'profile.talent': {
    cat: 'state', label: 'Stern (Talent) setzen', mutates: 'profile', desc: 'Rang eines Sterns direkt setzen (ohne Kosten).',
    params: [{ name: 'id', type: 'enum', label: 'Stern', options: () => ids(TALENTS) }, { name: 'rank', type: 'int', label: 'Rang', min: 0, max: 5, default: 1 }],
    run({ profile: p }, { id, rank }) { const r = Math.min(TALENTS[id].max, rank); if (id === 'heart') need(r >= 1, 'Herzflamme bleibt immer aktiv'); p.talents[id] = r; return { msg: `${id}: Rang ${r}/${TALENTS[id].max}` }; },
  },
  'profile.talentsAll': {
    cat: 'state', label: 'Alle Sterne', mutates: 'profile', desc: 'Alle Sterne auf Rang 0 oder Maximum.',
    params: [{ name: 'max', type: 'bool', label: 'Maximum', default: true }],
    run({ profile: p }, { max }) { p.talents = { heart: 1 }; if (max) for (const id in TALENTS) p.talents[id] = TALENTS[id].max; return { msg: max ? 'Alle Sterne maximal' : 'Alle Sterne zurückgesetzt (ohne Erstattung)' }; },
  },
  'profile.gloom': {
    cat: 'state', label: 'Düsternis freigeschaltet bis', mutates: 'profile', desc: 'Höchste wählbare Düsternis.',
    params: [{ name: 'value', type: 'int', label: 'Stufe', min: 0, max: 10, default: 10 }],
    run({ profile: p }, { value }) { const b = p.unlocks.gloom; p.unlocks.gloom = value; return { msg: `Düsternis ${b} → ${value}` }; },
  },
  'profile.achievement': {
    cat: 'state', label: 'Erfolg setzen', mutates: 'profile', desc: 'Erfolg vergeben oder entziehen (ohne Belohnung).',
    params: [{ name: 'id', type: 'enum', label: 'Erfolg', options: () => ACHIEVEMENTS.map((a) => a.id) }, { name: 'on', type: 'bool', label: 'Erreicht', default: true }],
    run({ profile: p }, { id, on }) { if (on) p.achievements[id] = p.achievements[id] || Date.now(); else delete p.achievements[id]; return { msg: `${id} ${on ? 'vergeben' : 'entzogen'}` }; },
  },
  'profile.codex': {
    cat: 'state', label: 'Kodex füllen/leeren', mutates: 'profile', desc: 'Bestiarium, Glyphen, Relikte, Erinnerungen.',
    params: [{ name: 'fill', type: 'bool', label: 'Füllen', default: true }],
    run({ profile: p }, { fill }) { if (fill) fillCodex(p, 1); else p.codex = { enemies: {}, glyphs: [], relics: [], lore: [] }; return { msg: fill ? 'Kodex vollständig' : 'Kodex geleert' }; },
  },

  // ================= CONTENT =================
  'stage.jump': {
    cat: 'content', label: 'Gebiet betreten', needs: 'run', mutates: 'run', desc: 'Wechselt über setupStage in ein Gebiet (Gegner, Feuerschalen und Ereignisse werden neu erzeugt).',
    params: [{ name: 'biome', type: 'enum', label: 'Gebiet', options: () => ids(BIOMES), default: 'archive' }, { name: 'stage', type: 'int', label: 'Gebietsnummer', min: 1, max: 30, default: 2 }],
    run({ run: s, host }, { biome, stage }) {
      s.pause = null; s.pendingLevels = 0; s.pendingRelics = 0; s.rift = null;
      s.stage = stage - 1; setupStage(s, biome); rebuildAfterItems(s);
      fx(s, { k: 'stageStart', biome, stage: s.stage });
      host.onStageChange?.();
      return { msg: `Gebiet ${s.stage}: ${biome}` };
    },
  },
  'enemy.spawn': {
    cat: 'content', label: 'Gegner erzeugen', needs: 'run', mutates: 'run', desc: 'Echte Gegner im Kreis um die Laterne.',
    params: [
      { name: 'type', type: 'enum', label: 'Typ', options: () => ids(ENEMIES), default: 'shade' },
      { name: 'count', type: 'int', label: 'Anzahl', min: 1, max: 100, default: 10 },
      { name: 'elite', type: 'bool', label: 'Elite', default: false },
      { name: 'affix', type: 'enum', label: 'Elite-Affix', options: ['zufällig', ...ids(ELITE_AFFIXES)], default: 'zufällig' },
    ],
    run({ run: s }, { type, count, elite, affix }) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2, d = 260 + (i % 3) * 30;
        spawnEnemy(s, type, s.p.x + Math.cos(a) * d, s.p.y + Math.sin(a) * d, elite ? { elite: true, affix: affix === 'zufällig' ? undefined : affix } : {});
      }
      return { msg: `${count}× ${type}${elite ? ' (Elite)' : ''} erzeugt` };
    },
  },
  'boss.spawn': {
    cat: 'content', label: 'Wächter beschwören', needs: 'run', mutates: 'run', desc: 'Beschwört einen bestimmten Wächter (oder den des Gebiets).',
    params: [{ name: 'id', type: 'enum', label: 'Wächter', options: () => ['Gebiet', ...ids(BOSSES)], default: 'Gebiet' }],
    run({ run: s, host }, { id }) {
      need(!s.boss, 'Es ist bereits ein Wächter aktiv');
      need(s.phase === 'explore', 'Nur während der Erkundung möglich (Phase: ' + s.phase + ')');
      const e = spawnBoss(s, id === 'Gebiet' ? null : id);
      host.onStageChange?.();
      return { msg: `${e.bossId} beschworen` };
    },
  },
  'boss.kill': {
    cat: 'content', label: 'Wächter besiegen', needs: 'run', mutates: 'run', desc: 'Löst die echte Morgendämmerung aus (Truhe, Riss).',
    run({ run: s, host }) {
      const b = s.en.find((e) => e.id === s.boss);
      need(b, 'Kein Wächter aktiv');
      killEnemy(s, b);
      host.onStageChange?.();
      return { msg: `${b.bossId} besiegt – Morgendämmerung` };
    },
  },
  'enemy.clear': { cat: 'content', label: 'Alle Schatten vertreiben', needs: 'run', mutates: 'run', desc: 'Tötet alle Nicht-Wächter (mit Beute).', run({ run: s }) { let n = 0; for (const e of s.en) if (!e.dead && !e.boss) { killEnemy(s, e); n++; } return { msg: `${n} Schatten vertrieben` }; } },
  'event.place': {
    cat: 'content', label: 'Kartenereignis platzieren', needs: 'run', mutates: 'run', desc: 'Händler, Schrein, Käfig, Glocke oder Mondbrunnen direkt neben der Laterne.',
    params: [{ name: 'kind', type: 'enum', label: 'Ereignis', options: MAP_EVENTS, default: 'merchant' }],
    run({ run: s }, { kind }) {
      const pos = nearPlayer(s, 200);
      const ev = { id: s.nextId++, kind, x: pos.x, y: pos.y, done: false, seen: true };
      if (kind === 'merchant') ev.stock = null;
      if (kind === 'cage') Object.assign(ev, { lantern: s.rescuable[0] || LANTERN_ORDER.find((id) => LANTERNS[id].unlock?.kind === 'rescue'), guards: 0, spawned: false });
      if (kind === 'bell' || kind === 'moonwell') ev.secret = true;
      if (kind === 'bell') ev.rung = false;
      s.ev.push(ev);
      return { msg: `${kind} platziert (200 Einheiten entfernt)` };
    },
  },
  'chest.spawn': {
    cat: 'content', label: 'Truhe', needs: 'run', mutates: 'run', desc: 'Öffnet sofort eine kleine oder große Truhe (echte Truhenlogik).',
    params: [{ name: 'big', type: 'bool', label: 'Groß', default: false }],
    run({ run: s }, { big }) { need(!s.pause, 'Erst das offene Fenster schließen'); openChest(s, big); fx(s, { k: 'chest', x: s.p.x, y: s.p.y, big }); return { msg: big ? 'Große Truhe geöffnet' : 'Truhe geöffnet' }; },
  },
  'pickup.spawn': {
    cat: 'content', label: 'Aufsammelbares', needs: 'run', mutates: 'run', desc: 'Glut, Glimmer oder Blüte rund um die Laterne.',
    params: [{ name: 'kind', type: 'enum', label: 'Art', options: ['ember', 'glim', 'bloom'], default: 'ember' }, { name: 'count', type: 'int', label: 'Anzahl', min: 1, max: 200, default: 20 }, { name: 'value', type: 'int', label: 'Wert je Stück', min: 1, max: 100, default: 5 }],
    run({ run: s }, { kind, count, value }) {
      for (let i = 0; i < count; i++) { const a = (i / count) * Math.PI * 2; spawnPickup(s, kind, s.p.x + Math.cos(a) * 140, s.p.y + Math.sin(a) * 140, value); }
      return { msg: `${count}× ${kind} (${value})` };
    },
  },
  'path.open': { cat: 'content', label: 'Pfadwahl öffnen', needs: 'run', mutates: 'run', desc: 'Öffnet die echte Pfadwahl zum nächsten Gebiet.', run({ run: s }) { need(!s.pause, 'Erst das offene Fenster schließen'); s.pause = { kind: 'path', options: makePathOptions(s) }; return { msg: 'Pfadwahl geöffnet' }; } },
  'run.end': {
    cat: 'content', label: 'Reise beenden', needs: 'run', mutates: 'run', desc: 'Sieg oder Niederlage auslösen (Ergebnis wird dem Profil gutgeschrieben).',
    params: [{ name: 'outcome', type: 'enum', label: 'Ausgang', options: ['victory', 'death'], default: 'death' }],
    run({ run: s }, { outcome }) {
      s.pause = null;
      if (outcome === 'victory') { s.phase = 'victory'; fx(s, { k: 'victory' }); }
      else { s.p.god = false; s.p.inv = 0; s.p.dashT = 0; s.revives = 0; s.phoenixUsed = true; hurtPlayer(s, 1e9); }
      return { msg: outcome === 'victory' ? 'Sieg ausgelöst' : 'Niederlage ausgelöst' };
    },
  },

  // ================= SIMULATION =================
  'sim.pause': {
    cat: 'sim', label: 'Pause', desc: 'Hält die Simulation an (Rendering läuft weiter).', needs: 'run',
    params: [{ name: 'on', type: 'bool', label: 'Pausiert', default: true }],
    run({ api }, { on }) { api.sim.paused = on; return { msg: on ? 'Simulation pausiert' : 'Simulation läuft' }; },
  },
  'sim.speed': {
    cat: 'sim', label: 'Zeitgeschwindigkeit', desc: 'Fester Zeitschritt bleibt erhalten; es werden mehr/weniger Schritte pro Frame ausgeführt.',
    params: [{ name: 'value', type: 'enum', label: 'Faktor', options: ['0.1', '0.25', '0.5', '1', '2', '4', '8'], default: '1' }],
    run({ api }, { value }) { api.sim.timeScale = +value; return { msg: `Zeit × ${value}` }; },
  },
  'sim.step': {
    cat: 'sim', label: 'Einzelschritte', needs: 'run', mutates: 'run', desc: 'Führt N Simulationsschritte (1/60 s) mit der echten step()-Funktion aus.',
    params: [{ name: 'frames', type: 'int', label: 'Schritte', min: 1, max: 600, default: 1 }],
    run({ run: s, api }, { frames }) {
      const r = api.advance(s, frames, { input: 'idle', auto: false });
      return { msg: `${r.frames} Schritte (${(r.frames * DT).toFixed(2)} s)${r.stopped ? ' – angehalten: ' + r.stopped : ''}`, data: r };
    },
  },
  'sim.forward': {
    cat: 'sim', label: 'Zeit vorspulen', needs: 'run', mutates: 'run', desc: 'Spult in festen Schritten vor; optional mit Autopilot und automatischen Wahlen. Prüft danach die Konsistenz.',
    params: [{ name: 'seconds', type: 'int', label: 'Sekunden', min: 1, max: 900, default: 30 }, { name: 'input', type: 'enum', label: 'Steuerung', options: ['bot', 'idle'], default: 'bot' }, { name: 'auto', type: 'bool', label: 'Wahlen automatisch', default: true }],
    run({ run: s, api }, { seconds, input, auto }) {
      const k0 = s.stats.kills, l0 = s.p.level, t0 = s.t;
      const r = api.advance(s, seconds * 60, { input, auto });
      return { msg: `+${(s.t - t0).toFixed(1)} s, +${s.stats.kills - k0} Kills, Stufe ${l0}→${s.p.level}${r.stopped ? ' – angehalten: ' + r.stopped : ''}`, data: r };
    },
  },
  'event.trigger': {
    cat: 'sim', label: 'Ereignis auslösen', needs: 'run', mutates: 'run', desc: 'Goldschatten, Schattenflut, Sternenfall, Ringwelle oder Elite – über dieselben Funktionen wie der Direktor.',
    params: [{ name: 'kind', type: 'enum', label: 'Ereignis', options: EVENT_KINDS, default: 'golden' }],
    run({ run: s }, { kind }) {
      need(s.phase === 'explore' || s.phase === 'boss', 'Nur während der Erkundung/des Kampfes');
      if (kind === 'ringWave') triggerRingWave(s);
      else if (kind === 'elite') spawnElite(s);
      else triggerTimedEvent(s, kind);
      return { msg: `${kind} ausgelöst` };
    },
  },
  'brazier.light': {
    cat: 'sim', label: 'Feuerschale entzünden', needs: 'run', mutates: 'run', desc: 'Entzündet die nächste oder alle Schalen mit voller Spiellogik (Relikt-Wahl, Erinnerung, Mitternacht).',
    params: [{ name: 'which', type: 'enum', label: 'Welche', options: ['next', 'all'], default: 'next' }],
    run({ run: s }, { which }) {
      need(s.phase === 'explore', 'Nur während der Erkundung (Phase: ' + s.phase + ')');
      const todo = s.br.filter((b) => !b.lit);
      need(todo.length, 'Alle Feuerschalen brennen bereits');
      const list = which === 'all' ? todo : [todo[0]];
      for (const b of list) lightBrazier(s, b);
      openNextModal(s);
      return { msg: `${list.length} Feuerschale(n) entzündet, ${s.br.filter((b) => b.lit).length}/3` };
    },
  },
  'time.midnight': { cat: 'sim', label: 'Mitternacht erreichen', needs: 'run', mutates: 'run', desc: 'Setzt die Gebietszeit auf Mitternacht.', run({ run: s }) { const m = midnight(s); s.st = Math.max(s.st, m); return { msg: `Gebietszeit = ${Math.round(s.st)} s (Mitternacht ${m} s)` }; } },
  'rng.seed': {
    cat: 'sim', label: 'Zufall fixieren', needs: 'run', mutates: 'run', desc: 'Setzt den Zufallszustand der Reise – gleiche Eingaben ergeben ab hier identische Abläufe.',
    params: [{ name: 'seed', type: 'int', label: 'Seed', min: 1, max: 4294967295, default: 12345 }],
    run({ run: s }, { seed }) { s.rng = seed >>> 0; return { msg: `Zufallszustand = ${seed}` }; },
  },

  // ================= SAVES (developer namespace only) =================
  'save.snapshot': {
    cat: 'saves', label: 'Snapshot erstellen', desc: 'Speichert Profil + laufende Reise als benannten Snapshot.',
    params: [{ name: 'name', type: 'str', label: 'Name', default: 'Snapshot' }],
    run({ api, profile, run }, { name }) {
      api.requireDevNS();
      const id = Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
      const snap = { id, name: String(name).slice(0, 60) || 'Snapshot', created: Date.now(), profile, run: run && run.phase !== 'dead' && run.phase !== 'victory' ? serializeRun(run) : null };
      devWrite(`${getNamespace()}.snap.${id}`, JSON.stringify(snap));
      return { msg: `Snapshot „${snap.name}“ gespeichert${snap.run ? ' (mit Reise)' : ''}`, data: { id } };
    },
  },
  'save.restore': {
    cat: 'saves', label: 'Snapshot wiederherstellen', mutates: 'both', confirm: 'Aktuelles Test-Profil durch den Snapshot ersetzen?', desc: 'Stellt Profil und (falls enthalten) die Reise wieder her.',
    params: [{ name: 'id', type: 'enum', label: 'Snapshot', options: ({ api }) => api.listSnapshots().map((x) => x.id) }],
    run({ api, host }, { id }) {
      const snap = api.readSnapshot(id);
      need(snap, 'Snapshot nicht gefunden');
      const p = migrateProfile(snap.profile); p.testSave = true;
      host.setProfile(p);
      if (snap.run) host.setRun(deserializeRun(snap.run));
      return { msg: `„${snap.name}“ wiederhergestellt${snap.run ? ' inkl. Reise' : ''}` };
    },
  },
  'save.deleteSnapshot': {
    cat: 'saves', label: 'Snapshot löschen', confirm: 'Snapshot löschen?', desc: 'Entfernt einen Snapshot.',
    params: [{ name: 'id', type: 'enum', label: 'Snapshot', options: ({ api }) => api.listSnapshots().map((x) => x.id) }],
    run({ api }, { id }) { api.requireDevNS(); need(api.readSnapshot(id), 'Snapshot nicht gefunden'); devWrite(`${getNamespace()}.snap.${id}`, null); return { msg: 'Snapshot gelöscht' }; },
  },
  'save.preset': {
    cat: 'saves', label: 'Test-Spielstand erzeugen', confirm: 'Der gewählte Test-Slot wird überschrieben. Fortfahren?', desc: 'Legt einen Test-Spielstand mit vorbereitetem Fortschritt an und aktiviert ihn.',
    params: [{ name: 'preset', type: 'enum', label: 'Fortschritt', options: () => ids(PRESETS), default: 'mid' }, { name: 'slot', type: 'int', label: 'Test-Slot', min: 1, max: SLOTS, default: 1 }],
    run({ api, host }, { preset, slot }) {
      api.requireDevNS();
      const p = buildPreset(preset);
      saveSlot(slot - 1, p);
      host.switchSlot?.(slot - 1);
      return { msg: `${PRESETS[preset].label} in Test-Slot ${slot} angelegt und aktiviert` };
    },
  },
  'save.duplicate': {
    cat: 'saves', label: 'Slot duplizieren', confirm: 'Ziel-Slot überschreiben?', desc: 'Kopiert einen Test-Slot in einen anderen.',
    params: [{ name: 'from', type: 'int', label: 'Von Slot', min: 1, max: SLOTS, default: 1 }, { name: 'to', type: 'int', label: 'Nach Slot', min: 1, max: SLOTS, default: 2 }],
    run({ api, host }, { from, to }) {
      api.requireDevNS();
      need(from !== to, 'Quelle und Ziel sind gleich');
      if (from - 1 === host.activeSlot?.()) host.saveProfile();
      const p = loadSlot(from - 1);
      need(p, `Slot ${from} ist leer`);
      p.name = `${p.name} (Kopie)`; p.testSave = true;
      saveSlot(to - 1, p);
      if (to - 1 === host.activeSlot?.()) host.setProfile(p, true);
      return { msg: `Slot ${from} → Slot ${to} kopiert` };
    },
  },
  'save.switch': {
    cat: 'saves', label: 'Test-Slot aktivieren', desc: 'Wechselt den aktiven Test-Slot (nur im Menü).', needs: 'menu',
    params: [{ name: 'slot', type: 'int', label: 'Slot', min: 1, max: SLOTS, default: 1 }],
    run({ api, host }, { slot }) { api.requireDevNS(); host.saveProfile(); host.switchSlot(slot - 1); return { msg: `Test-Slot ${slot} aktiv` }; },
  },
  'save.deleteSlot': {
    cat: 'saves', label: 'Test-Slot löschen', confirm: 'Test-Slot endgültig löschen?', desc: 'Löscht einen Test-Slot (nur Entwickler-Namensraum).',
    params: [{ name: 'slot', type: 'int', label: 'Slot', min: 1, max: SLOTS, default: 3 }],
    run({ api, host }, { slot }) {
      api.requireDevNS();
      devWrite(slotKey(slot - 1), null);
      if (slot - 1 === host.activeSlot?.()) { const p = defaultProfile(`Slot ${slot}`); p.testSave = true; host.setProfile(p); }
      return { msg: `Test-Slot ${slot} gelöscht` };
    },
  },
  'save.copyRegular': {
    cat: 'saves', label: 'Regulären Stand als Test kopieren', confirm: 'Ziel-Test-Slot überschreiben? (Der reguläre Spielstand wird nur gelesen.)', desc: 'Liest einen regulären Spielstand (nur lesend) und legt eine markierte Testkopie an.',
    params: [{ name: 'from', type: 'int', label: 'Regulärer Slot', min: 1, max: SLOTS, default: 1 }, { name: 'to', type: 'int', label: 'Test-Slot', min: 1, max: SLOTS, default: 2 }],
    run({ api, host }, { from, to }) {
      api.requireDevNS();
      const p = readRegularSlot(from - 1);
      need(p, `Regulärer Slot ${from} ist leer`);
      need(!p.corrupt, `Regulärer Slot ${from} ist beschädigt`);
      p.name = `Test: ${p.name}`; p.testSave = true; p.testReason = 'copy of regular slot ' + from;
      saveSlot(to - 1, p);
      if (to - 1 === host.activeSlot?.()) host.setProfile(p, true);
      return { msg: `Regulärer Slot ${from} als Test in Slot ${to} kopiert` };
    },
  },
  'save.import': {
    cat: 'saves', label: 'Spielstand importieren', mutates: 'profile', confirm: 'Aktives Test-Profil durch den Import ersetzen?', desc: 'Importiert Export-Text (Prüfsumme + Migration) in den aktiven Test-Slot.',
    params: [{ name: 'text', type: 'str', label: 'Export-Text', default: '' }],
    run({ api, host }, { text }) {
      api.requireDevNS();
      let p;
      try { p = importProfile(text); } catch (e) { throw new DevError(e.message === 'checksum' ? 'Prüfsumme stimmt nicht – Datei verändert oder beschädigt' : 'Kein gültiger Emberwake-Spielstand'); }
      p.testSave = true; host.setProfile(p);
      const v = validateProfile(p);
      return { msg: `Import „${p.name}“: ${v.errors.length} Fehler, ${v.warnings.length} Warnungen`, data: v };
    },
  },
  'save.export': {
    cat: 'saves', label: 'Exporttext erzeugen', desc: 'Erzeugt den Export des aktiven Profils (mit Prüfsumme).',
    run({ profile }) { const text = exportProfile(profile); return { msg: `Export erzeugt (${(text.length / 1024).toFixed(1)} KB)`, data: { text } }; },
  },
  'save.validate': {
    cat: 'saves', label: 'Spielstand validieren', desc: 'Prüft Struktur, Wertebereiche und Verweise eines Slots (Test oder regulär, nur lesend).',
    params: [{ name: 'which', type: 'enum', label: 'Slot', options: () => ['aktiv', ...Array.from({ length: SLOTS }, (_, i) => `test${i + 1}`), ...Array.from({ length: SLOTS }, (_, i) => `regulär${i + 1}`)], default: 'aktiv' }],
    run({ profile, api }, { which }) {
      let p = profile;
      if (which.startsWith('test')) { api.requireDevNS(); p = loadSlot(+which.slice(4) - 1); }
      else if (which.startsWith('regulär')) p = readRegularSlot(+which.slice(7) - 1);
      need(p, 'Slot ist leer');
      if (p.corrupt) return { msg: 'Slot ist beschädigt (nicht lesbar)', data: { ok: false, errors: [{ path: '', msg: 'unreadable JSON' }], warnings: [] }, warn: true };
      const v = validateProfile(p);
      return { msg: v.ok ? `Gültig (${v.warnings.length} Hinweise)` : `${v.errors.length} Fehler, ${v.warnings.length} Hinweise`, data: v, warn: !v.ok };
    },
  },
  'save.migrationTest': {
    cat: 'saves', label: 'Migration testen', desc: 'Migriert Beispielstände aller Altformate (v0, v1) und validiert das Ergebnis.',
    run() {
      const out = [];
      for (const [k, sample] of Object.entries(LEGACY_SAMPLES)) {
        try { const p = migrateProfile(JSON.parse(JSON.stringify(sample))); const v = validateProfile(p); out.push({ from: k, to: p.v, ok: v.ok && p.v === PROFILE_VERSION, errors: v.errors }); }
        catch (e) { out.push({ from: k, ok: false, errors: [{ msg: e.message }] }); }
      }
      let newer = false; try { migrateProfile({ v: PROFILE_VERSION + 1 }); } catch { newer = true; }
      out.push({ from: `v${PROFILE_VERSION + 1}`, ok: newer, note: 'neueres Format muss abgelehnt werden' });
      const ok = out.every((r) => r.ok);
      return { msg: ok ? `Alle ${out.length} Migrationsfälle bestanden` : 'Migrationsfehler gefunden', data: out, warn: !ok };
    },
  },
  'save.scan': {
    cat: 'saves', label: 'Beschädigte Stände suchen', desc: 'Durchsucht beide Namensräume nach unlesbaren Slots und Sicherungskopien (*.corrupt).',
    run() {
      const found = [];
      for (const ns of [REGULAR_NS, 'emberwake.dev']) {
        for (const k of rawKeys(ns + '.')) {
          if (ns === REGULAR_NS && k.startsWith('emberwake.dev.')) continue;
          if (k.endsWith('.corrupt')) { found.push({ key: k, issue: 'Sicherung eines unlesbaren Standes' }); continue; }
          if (/\.slot\.\d+$/.test(k)) {
            try { const v = validateProfile(migrateProfile(JSON.parse(rawGet(k)))); if (!v.ok) found.push({ key: k, issue: v.errors.map((e) => e.path + ': ' + e.msg).join('; ') }); }
            catch (e) { found.push({ key: k, issue: 'nicht lesbar: ' + e.message }); }
          }
        }
      }
      return { msg: found.length ? `${found.length} Auffälligkeiten` : 'Keine beschädigten Spielstände', data: found, warn: found.length > 0 };
    },
  },
  'save.factoryReset': {
    cat: 'saves', label: 'Werkseinstellungen (Entwickler)', confirm: 'ALLE Entwickler-Spielstände, Snapshots und Entwickler-Einstellungen löschen? Reguläre Spielstände bleiben unberührt.', desc: 'Löscht den gesamten Entwickler-Namensraum.',
    run({ api, host }) {
      api.requireDevNS();
      const keys = rawKeys(getNamespace() + '.');
      for (const k of keys) devWrite(k, null);
      const p = defaultProfile('Slot 1'); p.testSave = true;
      host.setProfile(p);
      api.undoStack.length = 0;
      return { msg: `${keys.length} Einträge gelöscht – Entwicklerumgebung zurückgesetzt` };
    },
  },
};

function fmtN(v) { return typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : String(v); }

// ------------------------------------------------------------------ the API object
export class DevAPI {
  constructor(host) {
    this.host = host;
    this.actions = ACTIONS;
    this.sim = { paused: false, timeScale: 1 };
    this.log = [];
    this.undoStack = [];
    this.listeners = new Set();
    this.seq = 0;
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(ev) { for (const fn of this.listeners) { try { fn(ev); } catch (e) { console.error(e); } } }
  record(kind, msg, data) {
    const e = { n: ++this.seq, time: Date.now(), kind, msg, data };
    this.log.push(e);
    if (this.log.length > 600) this.log.splice(0, this.log.length - 600);
    this.emit({ type: 'log', entry: e });
    return e;
  }
  ctx() { return { api: this, host: this.host, run: this.host.getRun(), profile: this.host.getProfile() }; }
  requireDevNS() { if (!isDevNamespace()) throw new DevError('Nur im Entwicklermodus (eigener Speicher-Namensraum) erlaubt'); }

  /** Options of an enum parameter, resolved against the current state. */
  options(param) { return typeof param.options === 'function' ? param.options(this.ctx()) : param.options; }
  available(id) {
    const a = ACTIONS[id], c = this.ctx();
    if (!a) return { ok: false, why: 'unbekannt' };
    if (a.needs === 'run' && !c.run) return { ok: false, why: 'Keine aktive Reise' };
    if (a.needs === 'run' && (c.run.phase === 'dead' || c.run.phase === 'victory') && a.cat !== 'saves') return { ok: false, why: 'Reise ist beendet' };
    if (a.needs === 'menu' && c.run) return { ok: false, why: 'Nur im Menü' };
    return { ok: true };
  }

  validate(a, args) {
    const out = {};
    for (const p of a.params || []) {
      let v = args[p.name] ?? p.default;
      if (v === undefined) {
        if (p.type === 'enum') { const o = this.options(p); v = o[0]; }
      }
      switch (p.type) {
        case 'int': case 'num': {
          const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v);
          if (!Number.isFinite(n)) throw new DevError(`${p.label}: keine gültige Zahl`);
          if (p.type === 'int' && !Number.isInteger(n)) throw new DevError(`${p.label}: ganze Zahl erwartet`);
          if (p.min !== undefined && n < p.min) throw new DevError(`${p.label}: mindestens ${p.min}`);
          if (p.max !== undefined && n > p.max) throw new DevError(`${p.label}: höchstens ${p.max}`);
          out[p.name] = n; break;
        }
        case 'bool': out[p.name] = v === true || v === 'true' || v === 1 || v === '1' || v === 'on'; break;
        case 'enum': {
          const o = this.options(p);
          if (!o.length) throw new DevError(`${p.label}: keine Auswahl verfügbar`);
          if (!o.map(String).includes(String(v))) throw new DevError(`${p.label}: „${v}“ ist nicht erlaubt`);
          out[p.name] = o.find((x) => String(x) === String(v)); break;
        }
        case 'str': out[p.name] = v == null ? '' : String(v); break;
        default: out[p.name] = v;
      }
    }
    return out;
  }

  snapshot() {
    const s = this.host.getRun();
    return { run: s ? serializeRun(s) : null, profile: JSON.stringify(this.host.getProfile()), sim: { ...this.sim } };
  }
  restore(snap) {
    this.host.setProfile(JSON.parse(snap.profile));
    this.host.setRun(snap.run ? deserializeRun(snap.run) : null);
  }

  /** Execute an action. Returns { ok, msg, data?, warnings?, needsConfirm? } and never throws. */
  exec(id, args = {}) {
    const a = ACTIONS[id];
    if (!a) return this.fail(id, 'Unbekannte Aktion: ' + id);
    const av = this.available(id);
    if (!av.ok) return this.fail(id, av.why);
    let clean;
    try { clean = this.validate(a, args); } catch (e) { return this.fail(id, e.message); }
    if (a.confirm && !args.confirmed) return { ok: false, needsConfirm: true, msg: a.confirm };
    const snap = a.mutates ? this.snapshot() : null;
    let r;
    try {
      r = a.run(this.ctx(), clean) || {};
    } catch (e) {
      if (snap) { try { this.restore(snap); } catch (e2) { this.record('error', 'Wiederherstellung fehlgeschlagen: ' + e2.message); } }
      const msg = e instanceof DevError ? e.message : `Interner Fehler: ${e.message}`;
      if (!(e instanceof DevError)) console.error(e);
      return this.fail(id, msg);
    }
    const c = this.ctx();
    if (snap) { this.undoStack.push({ id, label: a.label, time: Date.now(), snap }); if (this.undoStack.length > 40) this.undoStack.shift(); }
    // every manipulation marks the active profile as a test save (also run-only edits: the suspended run is part of the profile)
    if (id !== 'quick.undo' && (a.mutates || ['save.restore', 'save.import'].includes(id))) {
      if (!c.profile.testSave) c.profile.testReason = c.profile.testReason || `Entwickleraktion ${id}`;
      c.profile.testSave = true;
      if (a.mutates !== 'run') this.host.saveProfile();
    }
    let warnings = [];
    if (c.run && id !== 'quick.undo' && (a.mutates === 'run' || a.mutates === 'both' || a.cat === 'quick')) {
      c.run.devTouched = true;
      warnings = checkRunInvariants(c.run);
      if (warnings.length) this.record('warn', `Konsistenz nach ${id}: ${warnings.join('; ')}`);
    }
    const res = { ok: true, msg: r.msg || a.label, data: r.data, warnings, warn: !!r.warn };
    this.record(r.warn ? 'warn' : 'action', `${a.label}: ${res.msg}`, { id, args: clean });
    this.emit({ type: 'change', id, result: res });
    return res;
  }
  fail(id, msg) {
    this.record('error', `${ACTIONS[id]?.label || id}: ${msg}`, { id });
    const res = { ok: false, msg };
    this.emit({ type: 'fail', id, result: res });
    return res;
  }
  undo() {
    const u = this.undoStack.pop();
    if (!u) throw new DevError('Nichts rückgängig zu machen');
    this.restore(u.snap);
    this.host.saveProfile();
    return { msg: `„${u.label}“ rückgängig gemacht` };
  }

  /** Deterministic fixed-step advance used by step/forward. Stops at modals (unless auto), death, victory. */
  advance(s, frames, { input = 'idle', auto = false } = {}) {
    ensureRuntime(s);
    let n = 0, stopped = null;
    const idle = { mx: 0, my: 0, dash: false };
    let guard = 0;
    for (; n < frames; n++) {
      // resolving a modal does not consume simulated time: exactly `frames` steps are simulated
      while (s.pause && auto && guard++ < 10000) { if (s.pause.kind === 'shrine') s.pause = null; else botResolve(s); }
      if (s.pause) { stopped = 'Auswahlfenster offen'; break; }
      if (s.phase === 'dead' || s.phase === 'victory') { stopped = s.phase === 'dead' ? 'Laterne erloschen' : 'Sieg'; break; }
      step(s, input === 'bot' ? botInput(s, 1) : idle, DT);
      if (s._fx.length > 400) s._fx.length = 0; // visual effects of skipped time are dropped
    }
    // keep only gameplay-relevant notifications from the skipped interval
    s._fx = s._fx.filter((f) => ['banner', 'bossIntro', 'stageStart', 'death', 'victory'].includes(f.k)).slice(-4);
    const problems = checkRunInvariants(s);
    return { frames: n, stopped, problems };
  }

  listSnapshots() {
    if (!isDevNamespace()) return [];
    return rawKeys(getNamespace() + '.snap.').map((k) => { try { const o = JSON.parse(rawGet(k)); return { id: o.id, name: o.name, created: o.created, hasRun: !!o.run, size: rawGet(k).length }; } catch { return null; } }).filter(Boolean).sort((a, b) => b.created - a.created);
  }
  readSnapshot(id) { try { return JSON.parse(rawGet(`${getNamespace()}.snap.${id}`)); } catch { return null; } }

  /** Catalogue for the content browser. */
  catalogue() {
    const t = (x) => (x && x.de) || x;
    return [
      ...ids(GLYPHS).map((id) => ({ kind: 'glyph', id, name: t(GLYPHS[id].name), tags: GLYPHS[id].tag, act: ['glyph.add', { id }] })),
      ...ids(SIGILS).map((id) => ({ kind: 'sigil', id, name: t(SIGILS[id].name), act: ['sigil.add', { id }] })),
      ...ids(RELICS).map((id) => ({ kind: 'relic', id, name: t(RELICS[id].name), tags: [RELICS[id].secret ? 'geheim' : '', RELICS[id].cursed ? 'verflucht' : '', 'r' + RELICS[id].r].join(' '), act: ['relic.add', { id }] })),
      ...ids(ENEMIES).map((id) => ({ kind: 'enemy', id, name: t(ENEMIES[id].name), act: ['enemy.spawn', { type: id, count: 5 }] })),
      ...ids(BOSSES).map((id) => ({ kind: 'boss', id, name: t(BOSSES[id].name), tags: BOSSES[id].final ? 'final' : '', act: ['boss.spawn', { id }] })),
      ...ids(BIOMES).map((id) => ({ kind: 'biome', id, name: t(BIOMES[id].name), act: ['stage.jump', { biome: id, stage: id === 'moor' ? 1 : id === 'eclipse' ? 5 : 3 }] })),
      ...LANTERN_ORDER.map((id) => ({ kind: 'lantern', id, name: t(LANTERNS[id].name), act: ['profile.lantern', { id, unlocked: true }], act2: ['quick.newTestRun', { lantern: id }] })),
      ...MAP_EVENTS.map((id) => ({ kind: 'event', id, name: id, act: ['event.place', { kind: id }] })),
      ...EVENT_KINDS.map((id) => ({ kind: 'trigger', id, name: id, act: ['event.trigger', { kind: id }] })),
    ];
  }
}

/** Headless host for tests and the isolated system check. */
export function makeSandboxHost({ profile, run } = {}) {
  const h = {
    profile: profile || defaultProfile('Sandbox'), run: run || null, slot: 0, saved: 0,
    getRun: () => h.run, setRun: (s) => { h.run = s ? ensureRuntime(s) : null; },
    getProfile: () => h.profile, setProfile: (p) => { h.profile = migrateProfile(p); },
    saveProfile: () => { h.saved++; if (isDevNamespace()) saveSlot(h.slot, h.profile); },
    activeSlot: () => h.slot,
    switchSlot: (i) => { h.slot = i; h.profile = loadSlot(i) || defaultProfile(`Slot ${i + 1}`); },
    startRun: (o) => { h.run = ensureRuntime(createRun({ ...o, talents: h.profile.talents })); return h.run; },
    onStageChange: () => {},
  };
  return h;
}
export { SIM_VERSION, hashString, gloomMods };
