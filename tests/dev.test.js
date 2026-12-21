// Regression tests for every developer action: state before → action → state after, against the real engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DevAPI, ACTIONS, makeSandboxHost } from '../src/dev/api.js';
import { checkRunInvariants } from '../src/dev/invariants.js';
import { setDevNamespace, saveSlot, loadSlot, rawKeys, REGULAR_NS, readRegularSlot, slotKey } from '../src/save/storage.js';
import { defaultProfile, exportProfile } from '../src/save/profile.js';
import { LANTERN_ORDER } from '../src/data/lanterns.js';
import { TALENTS } from '../src/data/talents.js';
import { ACHIEVEMENTS } from '../src/data/achievements.js';
import { GLYPHS } from '../src/data/glyphs.js';
import { RELICS } from '../src/data/relics.js';
import { serializeRun } from '../src/sim/state.js';
import { runSystemCheck } from '../src/dev/diagnostics.js';

const tested = new Set();
function fresh({ run = true, seed = 11 } = {}) {
  setDevNamespace(true);
  const host = makeSandboxHost();
  const api = new DevAPI(host);
  if (run) host.startRun({ seed, lantern: 'wisp' });
  return { api, host, get s() { return host.run; }, get p() { return host.profile; } };
}
function ok(api, id, args = {}) {
  tested.add(id);
  const r = api.exec(id, { confirmed: true, ...args });
  assert.ok(r.ok, `${id} failed: ${r.msg}`);
  if (api.host.run) assert.deepEqual(checkRunInvariants(api.host.run), [], `${id} left the run inconsistent`);
  return r;
}
function bad(api, id, args = {}, re) {
  tested.add(id);
  const r = api.exec(id, { confirmed: true, ...args });
  assert.equal(r.ok, false, `${id} should fail`);
  if (re) assert.match(r.msg, re);
  return r;
}

test('validation: unknown action, wrong types, ranges, enums, missing run', () => {
  const { api, host } = fresh({ run: false });
  assert.equal(api.exec('nope').ok, false);
  assert.match(api.exec('player.heal').msg, /Keine aktive Reise/);
  host.startRun({ seed: 1 });
  assert.match(api.exec('res.set', { field: 'glimmer', mode: 'set', value: 'abc' }).msg, /keine gültige Zahl/);
  assert.match(api.exec('res.set', { field: 'nonsense' }).msg, /nicht erlaubt/);
  assert.match(api.exec('level.up', { count: 0 }).msg, /mindestens 1/);
  assert.match(api.exec('level.up', { count: 1.5 }).msg, /ganze Zahl/);
  const c = api.exec('quick.resetProgress');
  assert.equal(c.needsConfirm, true, 'destructive actions require confirmation');
  assert.ok(api.log.some((e) => e.kind === 'error'), 'failures are logged');
});

test('resources: set/add every field, clamping, xp levels up through the engine', () => {
  const t = fresh();
  ok(t.api, 'res.set', { field: 'glimmer', mode: 'set', value: 250 }); assert.equal(t.s.p.glimmer, 250);
  ok(t.api, 'res.set', { field: 'glimmer', mode: 'add', value: -50 }); assert.equal(t.s.p.glimmer, 200);
  ok(t.api, 'res.set', { field: 'glimmer', mode: 'add', value: -9999 }); assert.equal(t.s.p.glimmer, 0);
  ok(t.api, 'res.set', { field: 'hp', mode: 'set', value: 99999 }); assert.equal(t.s.p.hp, t.s.S.maxHp);
  ok(t.api, 'res.set', { field: 'hp', mode: 'set', value: 10 }); assert.equal(t.s.p.hp, 10);
  ok(t.api, 'player.heal'); assert.equal(t.s.p.hp, t.s.S.maxHp);
  ok(t.api, 'res.set', { field: 'level', mode: 'set', value: 20 }); assert.equal(t.s.p.level, 20);
  ok(t.api, 'res.set', { field: 'xp', mode: 'set', value: 5000 }); assert.ok(t.s.p.level > 20);
  assert.ok(t.s.pendingLevels > 0 || t.s.pause?.kind === 'levelup');
  for (const f of ['rerolls', 'banishes', 'revives', 'dashCharges', 'gloom', 'stageTime']) ok(t.api, 'res.set', { field: f, mode: 'set', value: 3 });
  assert.equal(t.s.rerolls, 3); assert.equal(t.s.banishes, 3); assert.equal(t.s.gloom, 3); assert.equal(t.s.st, 3);
  assert.equal(t.s.p.dashCharges, Math.min(3, t.s.S.dashCharges));
});

test('god mode really prevents damage in the simulation', () => {
  const t = fresh();
  ok(t.api, 'player.god', { on: true });
  ok(t.api, 'enemy.spawn', { type: 'lurker', count: 30 });
  ok(t.api, 'sim.forward', { seconds: 20, input: 'idle', auto: true });
  assert.equal(t.s.p.hp, t.s.S.maxHp);
  ok(t.api, 'player.god', { on: false });
  assert.equal(t.s.p.god, false);
});

test('level up: manual opens the real modal, auto applies upgrades', () => {
  const t = fresh();
  ok(t.api, 'level.up', { count: 1, auto: false });
  assert.equal(t.s.pause?.kind, 'levelup');
  assert.equal(t.s.p.level, 2);
  t.s.pause = null; t.s.pendingLevels = 0;
  const g0 = t.s.p.glyphs.length + t.s.p.sigils.length + t.s.p.glyphs.reduce((a, g) => a + g.lv, 0);
  ok(t.api, 'level.up', { count: 8, auto: true });
  assert.equal(t.s.p.level, 10);
  assert.equal(t.s.pause, null);
  const g1 = t.s.p.glyphs.length + t.s.p.sigils.length + t.s.p.glyphs.reduce((a, g) => a + g.lv, 0);
  assert.ok(g1 > g0, 'auto choices must change the build');
});

test('glyphs and sigils: add, level, evolve, remove, limits', () => {
  const t = fresh();
  ok(t.api, 'glyph.add', { id: 'mote' }); assert.equal(t.s.p.glyphs.find((g) => g.id === 'mote').lv, 2);
  for (const id of ['trail', 'lance', 'rime', 'spark']) ok(t.api, 'glyph.add', { id });
  assert.equal(t.s.p.glyphs.length, 5);
  bad(t.api, 'glyph.add', { id: 'bell' }, /Höchstens 5/);
  ok(t.api, 'glyph.set', { id: 'lance', lv: 6, evo: true });
  const l = t.s.p.glyphs.find((g) => g.id === 'lance'); assert.ok(l.evo && l.lv === 6);
  ok(t.api, 'glyph.remove', { id: 'lance' }); assert.ok(!t.s.p.glyphs.some((g) => g.id === 'lance'));
  bad(t.api, 'glyph.remove', { id: 'lance' });
  const before = t.s.S.might;
  ok(t.api, 'sigil.add', { id: 'wick' }); assert.ok(t.s.S.might > before, 'sigil must change computed stats');
  ok(t.api, 'sigil.add', { id: 'wick' }); assert.equal(t.s.p.sigils[0].lv, 2);
  ok(t.api, 'sigil.remove', { id: 'wick' }); assert.equal(t.s.S.might, before);
  bad(t.api, 'sigil.remove', { id: 'wick' });
  ok(t.api, 'sim.forward', { seconds: 10, input: 'bot', auto: true });
});

test('relics: add changes stats, remove restores, offer opens modal', () => {
  const t = fresh();
  const hp = t.s.S.maxHp;
  ok(t.api, 'relic.add', { id: 'hollow_heart' });
  assert.ok(t.s.S.maxHp < hp);
  bad(t.api, 'relic.add', { id: 'hollow_heart' }, /bereits/);
  ok(t.api, 'relic.remove', { id: 'hollow_heart' });
  assert.equal(t.s.S.maxHp, hp);
  ok(t.api, 'relic.offer'); assert.equal(t.s.pause?.kind, 'relic');
});

test('stat modifiers and live tuning reach the engine', () => {
  const t = fresh();
  ok(t.api, 'stat.mod', { stat: 'might', value: 1 }); assert.equal(t.s.S.might, 2);
  ok(t.api, 'stat.mod', { stat: 'light', value: 1 }); assert.equal(t.s.S.lightR, 480);
  ok(t.api, 'stat.clear'); assert.equal(t.s.S.might, 1);
  // spawn rate 0 → no natural spawns
  ok(t.api, 'tune.set', { key: 'spawn', value: 0 });
  t.s.en = []; t.s.dir.waveT = 999; t.s.dir.eliteT = 999;
  ok(t.api, 'sim.forward', { seconds: 20, input: 'idle', auto: true });
  assert.equal(t.s.en.filter((e) => !e.dead).length, 0);
  ok(t.api, 'tune.set', { key: 'enemyHp', value: 3 });
  ok(t.api, 'enemy.spawn', { type: 'shade', count: 1 });
  const e = t.s.en[t.s.en.length - 1];
  ok(t.api, 'tune.reset'); assert.equal(t.s.tune, undefined);
  ok(t.api, 'enemy.spawn', { type: 'shade', count: 1 });
  assert.ok(Math.abs(e.maxHp / t.s.en[t.s.en.length - 1].maxHp - 3) < 0.01);
  ok(t.api, 'tune.set', { key: 'dmgTaken', value: 0 });
  ok(t.api, 'enemy.spawn', { type: 'lurker', count: 20 });
  ok(t.api, 'sim.forward', { seconds: 10, input: 'idle', auto: true });
  assert.equal(t.s.p.hp, t.s.S.maxHp);
  ok(t.api, 'tune.set', { key: 'xp', value: 10 }); ok(t.api, 'tune.set', { key: 'playerDmg', value: 2 });
});

test('profile edits: dust, lanterns, talents, gloom, achievements, codex', () => {
  const t = fresh({ run: false });
  ok(t.api, 'profile.dust', { mode: 'set', value: 1234 }); assert.equal(t.p.dust, 1234);
  ok(t.api, 'profile.dust', { mode: 'add', value: -9999 }); assert.equal(t.p.dust, 0);
  ok(t.api, 'profile.lantern', { id: 'moth', unlocked: true }); assert.ok(t.p.unlocks.lanterns.includes('moth'));
  ok(t.api, 'profile.lantern', { id: 'moth', unlocked: false }); assert.ok(!t.p.unlocks.lanterns.includes('moth'));
  bad(t.api, 'profile.lantern', { id: 'wisp', unlocked: false });
  ok(t.api, 'profile.talent', { id: 'k_amount', rank: 5 }); assert.equal(t.p.talents.k_amount, 1, 'clamped to max');
  ok(t.api, 'profile.talentsAll', { max: true });
  for (const id in TALENTS) assert.equal(t.p.talents[id], TALENTS[id].max);
  ok(t.api, 'profile.talentsAll', { max: false }); assert.deepEqual(t.p.talents, { heart: 1 });
  ok(t.api, 'profile.gloom', { value: 7 }); assert.equal(t.p.unlocks.gloom, 7);
  ok(t.api, 'profile.achievement', { id: 'win', on: true }); assert.ok(t.p.achievements.win);
  ok(t.api, 'profile.achievement', { id: 'win', on: false }); assert.ok(!t.p.achievements.win);
  ok(t.api, 'profile.codex', { fill: true }); assert.equal(t.p.codex.glyphs.length, Object.keys(GLYPHS).length);
  ok(t.api, 'profile.codex', { fill: false }); assert.equal(t.p.codex.glyphs.length, 0);
  assert.ok(t.p.testSave, 'manipulated profiles are marked as test saves');
  // talents affect a newly started run
  ok(t.api, 'profile.talent', { id: 'b_hp', rank: 5 });
  ok(t.api, 'quick.newTestRun', { lantern: 'wisp', gloom: 0, seed: 3 });
  assert.equal(t.s.S.maxHp, 100 + 5 + 40);
});

test('content: stage jump, enemies, wardens, events, chests, pickups, path, run end', () => {
  const t = fresh();
  ok(t.api, 'stage.jump', { biome: 'clock', stage: 4 });
  assert.equal(t.s.stage, 4); assert.equal(t.s.biome, 'clock'); assert.equal(t.s.br.length, 3);
  ok(t.api, 'enemy.spawn', { type: 'bomber', count: 4, elite: true, affix: 'brood' });
  assert.equal(t.s.en.filter((e) => e.type === 'bomber' && e.elite && e.affix === 'brood').length, 4);
  ok(t.api, 'enemy.clear'); assert.equal(t.s.en.filter((e) => !e.dead).length, 0);
  ok(t.api, 'boss.spawn', { id: 'bell' }); assert.equal(t.s.phase, 'boss');
  assert.equal(t.s.en.find((e) => e.id === t.s.boss).bossId, 'bell');
  bad(t.api, 'boss.spawn', { id: 'stag' }, /bereits/);
  ok(t.api, 'boss.kill'); assert.equal(t.s.phase, 'cleared'); assert.ok(t.s.rift);
  bad(t.api, 'boss.kill', {}, /Kein Wächter/);
  ok(t.api, 'path.open'); assert.equal(t.s.pause.kind, 'path');
  t.s.pause = null;
  ok(t.api, 'stage.jump', { biome: 'moor', stage: 1 });
  for (const kind of ['merchant', 'shrine', 'cage', 'bell', 'moonwell']) ok(t.api, 'event.place', { kind });
  assert.equal(t.s.ev.filter((e) => e.seen && e.x !== undefined).length >= 5, true);
  // walking onto the placed merchant opens the real shop
  const m = t.s.ev[t.s.ev.length - 5];
  t.s.p.x = m.x; t.s.p.y = m.y; t.api.exec('sim.step', { frames: 1 });
  tested.add('sim.step');
  assert.equal(t.s.pause?.kind, 'merchant');
  t.s.pause = null;
  const gl = t.s.p.glimmer;
  ok(t.api, 'chest.spawn', { big: false }); assert.ok(t.s.p.glimmer > gl, 'small chest grants glimmer');
  ok(t.api, 'chest.spawn', { big: true }); assert.equal(t.s.pause.kind, 'chest');
  t.s.pause = null; t.s.pendingRelics = 0;
  const n = t.s.pk.length;
  ok(t.api, 'pickup.spawn', { kind: 'glim', count: 10, value: 3 }); assert.equal(t.s.pk.length, n + 10);
  ok(t.api, 'run.end', { outcome: 'death' }); assert.equal(t.s.phase, 'dead');
  const t2 = fresh(); t2.s.p.relics.push('phoenix');
  ok(t2.api, 'run.end', { outcome: 'death' }); assert.equal(t2.s.phase, 'dead', 'death must bypass phoenix/revives');
  const t3 = fresh(); ok(t3.api, 'run.end', { outcome: 'victory' }); assert.equal(t3.s.phase, 'victory');
  bad(t3.api, 'player.heal', {}, /beendet/);
});

test('simulation: pause flag, speed, single steps, fast-forward consistency, events, braziers, midnight, seed', () => {
  const t = fresh();
  ok(t.api, 'sim.pause', { on: true }); assert.equal(t.api.sim.paused, true);
  ok(t.api, 'sim.pause', { on: false });
  ok(t.api, 'sim.speed', { value: '4' }); assert.equal(t.api.sim.timeScale, 4);
  const t0 = t.s.t;
  ok(t.api, 'sim.step', { frames: 60 }); assert.ok(Math.abs(t.s.t - t0 - 1) < 1e-6);
  const r = ok(t.api, 'sim.forward', { seconds: 120, input: 'bot', auto: true });
  assert.deepEqual(r.data.problems, []);
  // modals resolved on the way must not eat simulated time: exactly 120 s (unless the lantern went out)
  if (!r.data.stopped) assert.ok(Math.abs(t.s.t - t0 - 1 - 120) < 1e-6, `forward advanced ${t.s.t - t0 - 1}`);
  assert.ok(t.s.t > 100);
  for (const kind of ['golden', 'surge', 'starfall', 'ringWave', 'elite']) {
    const before = t.s.en.length;
    ok(t.api, 'event.trigger', { kind });
    if (kind === 'golden') assert.ok(t.s.en.some((e) => e.type === 'golden'));
    if (kind === 'surge') assert.ok(t.s.dir.surgeT > 0);
    if (kind === 'starfall') assert.ok(t.s.haz.some((h) => h.kind === 'star'));
    if (kind === 'ringWave') assert.ok(t.s.en.length > before + 10);
    if (kind === 'elite') assert.ok(t.s.en.some((e) => e.elite));
  }
  t.s.pause = null; t.s.pendingLevels = 0; t.s.pendingRelics = 0;
  ok(t.api, 'stage.jump', { biome: 'grove', stage: 3 });
  ok(t.api, 'brazier.light', { which: 'next' });
  assert.equal(t.s.br.filter((b) => b.lit).length, 1);
  assert.equal(t.s.pause?.kind, 'relic', 'lighting grants the real relic choice');
  t.s.pause = null; t.s.pendingRelics = 0;
  ok(t.api, 'brazier.light', { which: 'all' }); assert.ok(t.s.br.every((b) => b.lit));
  t.s.pause = null; t.s.pendingRelics = 0;
  bad(t.api, 'brazier.light', { which: 'all' }, /bereits/);
  ok(t.api, 'time.midnight');
  ok(t.api, 'sim.forward', { seconds: 5, input: 'idle', auto: true });
  assert.equal(t.s.phase, 'boss', 'all braziers + midnight summons the warden');
  // reproducible randomness
  const a = fresh({ seed: 5 }), b = fresh({ seed: 99 });
  ok(a.api, 'rng.seed', { seed: 777 }); ok(b.api, 'rng.seed', { seed: 777 });
  b.s.p = JSON.parse(JSON.stringify(a.s.p)); b.s.en = []; a.s.en = []; b.s.st = a.s.st; b.s.t = a.s.t; b.s.dir = JSON.parse(JSON.stringify(a.s.dir));
  a.s.ob = []; b.s.ob = []; a.s._obGrid = null; b.s._obGrid = null; b.s.br = JSON.parse(JSON.stringify(a.s.br)); b.s.ev = []; a.s.ev = []; b.s.sched = []; a.s.sched = [];
  ok(a.api, 'sim.forward', { seconds: 20, input: 'idle', auto: true }); ok(b.api, 'sim.forward', { seconds: 20, input: 'idle', auto: true });
  assert.equal(a.s.stats.kills, b.s.stats.kills);
  assert.equal(a.s.en.length, b.s.en.length);
});

test('undo restores run and profile exactly; failed actions roll back', () => {
  const t = fresh();
  const runBefore = serializeRun(t.s), dust = t.p.dust;
  ok(t.api, 'res.set', { field: 'glimmer', mode: 'set', value: 999 });
  ok(t.api, 'profile.dust', { mode: 'set', value: 777 });
  ok(t.api, 'quick.undo'); assert.equal(t.p.dust, dust);
  ok(t.api, 'quick.undo'); assert.equal(serializeRun(t.s), runBefore);
  bad(t.api, 'quick.undo', {}, /Nichts/);
});

test('quick actions', () => {
  const t = fresh();
  ok(t.api, 'quick.unlockAll');
  assert.deepEqual([...t.p.unlocks.lanterns].sort(), [...LANTERN_ORDER].sort());
  assert.equal(t.p.unlocks.gloom, 10);
  assert.equal(Object.keys(t.p.achievements).length, ACHIEVEMENTS.length);
  ok(t.api, 'quick.maxResources'); assert.equal(t.p.dust, 99999); assert.equal(t.s.p.glimmer, 9999);
  ok(t.api, 'quick.maxLevel'); assert.equal(t.s.p.level, 60); assert.equal(t.s.pause, null);
  ok(t.api, 'quick.endgame', { gloom: 10 });
  assert.equal(t.s.stage, 5); assert.equal(t.s.biome, 'eclipse'); assert.equal(t.s.gloom, 10);
  assert.ok(t.s.p.glyphs.every((g) => g.evo));
  ok(t.api, 'boss.spawn', { id: 'Gebiet' }); assert.equal(t.s.en.find((e) => e.id === t.s.boss).bossId, 'hollowsun');
  ok(t.api, 'sim.forward', { seconds: 30, input: 'bot', auto: true });
  ok(t.api, 'quick.randomScenario', { seed: 4242 });
  const sig = JSON.stringify([t.s.biome, t.s.stage, t.s.p.glyphs, t.s.p.relics, t.s.p.level]);
  ok(t.api, 'quick.randomScenario', { seed: 4242 });
  assert.equal(JSON.stringify([t.s.biome, t.s.stage, t.s.p.glyphs, t.s.p.relics, t.s.p.level]), sig, 'scenario is reproducible');
  ok(t.api, 'sim.forward', { seconds: 20, input: 'bot', auto: true });
  ok(t.api, 'quick.newTestRun', { lantern: 'hollow', gloom: 2, seed: 1 }); assert.equal(t.s.lantern, 'hollow');
  ok(t.api, 'quick.snapshot');
  ok(t.api, 'quick.resetProgress'); assert.equal(t.p.dust, 0);
  assert.ok(t.s.devTouched);
});

test('savegame lab: snapshots, presets, duplicate, switch, delete, import/export, validate, migration, scan, factory reset', () => {
  // a regular save must survive everything below untouched
  setDevNamespace(false);
  const regular = defaultProfile('Echt'); regular.dust = 4321; saveSlot(0, regular);
  const regRaw = JSON.stringify(readRegularSlot(0));
  const t = fresh();
  const snap = ok(t.api, 'save.snapshot', { name: 'Vorher' });
  ok(t.api, 'profile.dust', { mode: 'set', value: 50 });
  ok(t.api, 'res.set', { field: 'level', mode: 'set', value: 33 });
  ok(t.api, 'save.restore', { id: snap.data.id });
  assert.equal(t.p.dust, 0); assert.equal(t.s.p.level, 1);
  assert.equal(t.api.listSnapshots().length >= 1, true);
  ok(t.api, 'save.deleteSnapshot', { id: snap.data.id });
  assert.equal(t.api.readSnapshot(snap.data.id), null);
  for (const preset of ['fresh', 'early', 'mid', 'late', 'endgame']) {
    ok(t.api, 'save.preset', { preset, slot: 2 });
    assert.ok(t.p.testSave); assert.equal(t.host.slot, 1);
    const v = ok(t.api, 'save.validate', { which: 'aktiv' });
    assert.equal(v.data.errors.length, 0, preset + ': ' + JSON.stringify(v.data.errors));
  }
  ok(t.api, 'save.duplicate', { from: 2, to: 3 });
  assert.equal(loadSlot(2).unlocks.gloom, 10);
  bad(t.api, 'save.duplicate', { from: 2, to: 2 });
  t.host.run = null;
  ok(t.api, 'save.switch', { slot: 3 }); assert.equal(t.host.slot, 2);
  ok(t.api, 'save.deleteSlot', { slot: 3 }); assert.equal(loadSlot(2), null);
  ok(t.api, 'save.copyRegular', { from: 1, to: 1 });
  assert.equal(loadSlot(0).dust, 4321); assert.ok(loadSlot(0).testSave);
  const ex = ok(t.api, 'save.export');
  const before = t.p.name;
  ok(t.api, 'save.import', { text: ex.data.text }); assert.equal(t.p.name, before);
  const o = JSON.parse(ex.data.text); o.data = o.data.replace('"dust":', '"dust":1');
  bad(t.api, 'save.import', { text: JSON.stringify(o) }, /Prüfsumme/);
  bad(t.api, 'save.import', { text: 'hello' }, /Kein gültiger/);
  ok(t.api, 'save.validate', { which: 'regulär1' });
  const mig = ok(t.api, 'save.migrationTest'); assert.ok(mig.data.every((x) => x.ok));
  ok(t.api, 'save.scan');
  ok(t.api, 'save.factoryReset');
  assert.equal(rawKeys('emberwake.dev.').length <= 1, true);
  // the regular namespace is untouched by all of the above
  setDevNamespace(false);
  assert.equal(JSON.stringify(readRegularSlot(0)), regRaw);
  // and the API refuses lab writes outside developer mode
  const api2 = new DevAPI(makeSandboxHost());
  const r = api2.exec('save.snapshot', { name: 'x' });
  assert.equal(r.ok, false); assert.match(r.msg, /Entwicklermodus/);
  assert.equal(api2.exec('save.preset', { preset: 'mid', slot: 1, confirmed: true }).ok, false);
  setDevNamespace(true);
});

test('scan finds corrupt saves', async () => {
  const { rawGet } = await import('../src/save/storage.js');
  setDevNamespace(true);
  const t = fresh({ run: false });
  // simulate a corrupt dev slot written by a broken build (direct storage write)
  const { devWrite } = await import('../src/save/storage.js');
  devWrite(slotKey(2), '{"v":2, broken');
  const r = ok(t.api, 'save.scan');
  assert.ok(r.data.some((x) => x.key.endsWith('slot.2')));
  devWrite(slotKey(2), null);
  assert.equal(typeof rawGet, 'function');
});

test('isolated full system check passes headless and leaves saves untouched', async () => {
  setDevNamespace(false);
  const p = defaultProfile('Echt2'); p.dust = 11; saveSlot(1, p);
  setDevNamespace(true);
  const keysBefore = rawKeys('emberwake').join();
  const report = await runSystemCheck({ env: 'node' });
  const failed = report.results.filter((r) => r.status === 'fail');
  assert.deepEqual(failed.map((f) => f.name + ': ' + f.detail), []);
  assert.ok(report.results.filter((r) => r.status === 'pass').length >= 25);
  assert.equal(rawKeys('emberwake').join(), keysBefore, 'system check must not leave storage changes');
  setDevNamespace(false); assert.equal(loadSlot(1).dust, 11); setDevNamespace(true);
});

test('every developer action is covered by a regression test', () => {
  const missing = Object.keys(ACTIONS).filter((id) => !tested.has(id));
  assert.deepEqual(missing, []);
});
