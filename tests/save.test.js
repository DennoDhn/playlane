import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultProfile, migrateProfile, exportProfile, importProfile, PROFILE_VERSION } from '../src/save/profile.js';
import { applyRunToProfile, buyTalent, refundTalents, canBuyTalent, checkLanternUnlocks } from '../src/save/meta.js';
import { createRun, DT } from '../src/sim/state.js';
import { step } from '../src/sim/update.js';
import { botInput, botResolve } from '../src/sim/bot.js';
import { saveSlot, loadSlot, deleteSlot, slotSummary, setDevNamespace, ensureSlot } from '../src/save/storage.js';

test('v0 pre-release saves migrate to the current version', () => {
  const p = migrateProfile({ stardust: 123.7, lanterns: ['wisp', 'cinder'], runs: 4, kills: 900 });
  assert.equal(p.v, PROFILE_VERSION);
  assert.equal(p.dust, 123);
  assert.deepEqual(p.unlocks.lanterns, ['wisp', 'cinder']);
  assert.equal(p.stats.runs, 4);
  assert.ok(Array.isArray(p.history));
});

test('v1 saves migrate evolutions list to a map and gain new fields', () => {
  const v1 = defaultProfile(); v1.v = 1; delete v1.daily; delete v1.history; v1.stats.evolutions = ['mote', 'lance'];
  const p = migrateProfile(v1);
  assert.equal(p.v, PROFILE_VERSION);
  assert.deepEqual(p.stats.evolutions, { mote: 1, lance: 1 });
  assert.deepEqual(p.daily, {});
});

test('damaged fields are repaired, newer versions are refused', () => {
  const p = migrateProfile({ v: 2, dust: 'abc', unlocks: { lanterns: ['moth'] }, codex: null });
  assert.equal(p.dust, 0);
  assert.ok(p.unlocks.lanterns.includes('wisp'));
  assert.ok(p.codex && Array.isArray(p.codex.glyphs));
  assert.throws(() => migrateProfile({ v: PROFILE_VERSION + 1 }));
});

test('export/import roundtrip with checksum protection', () => {
  const p = defaultProfile('Test'); p.dust = 4242; p.talents.k_might = 2;
  const txt = exportProfile(p);
  const back = importProfile(txt);
  assert.equal(back.dust, 4242);
  assert.equal(back.talents.k_might, 2);
  const o = JSON.parse(txt);
  o.data = o.data.replace('4242', '9999');
  assert.throws(() => importProfile(JSON.stringify(o)), /checksum/);
  assert.throws(() => importProfile('nonsense'));
});

test('talents: buy, requirement check, refund', () => {
  const p = defaultProfile(); p.dust = 1000;
  assert.equal(canBuyTalent(p, 'k_crit').reason, 'req');
  assert.ok(buyTalent(p, 'k_might'));
  assert.ok(buyTalent(p, 'k_crit'));
  const spent = 1000 - p.dust;
  assert.ok(spent > 0);
  const back = refundTalents(p);
  assert.equal(back, spent);
  assert.equal(p.dust, 1000);
});

test('finishing a run grants stardust, codex entries and unlocks', () => {
  const p = defaultProfile();
  const s = createRun({ seed: 3 });
  while (s.t < 120 && s.phase !== 'dead') { if (s.pause) { botResolve(s); continue; } step(s, botInput(s), DT); s._fx.length = 0; }
  s.stage = 2; // pretend the moor was cleared
  const sum = applyRunToProfile(p, s, null);
  assert.ok(sum.dust > 0);
  assert.equal(p.stats.runs, 1);
  assert.ok(p.codex.enemies.shade > 0);
  assert.ok(p.unlocks.lanterns.includes('cinder'), 'reaching region 2 unlocks Cinder');
  assert.ok(p.achievements.first_light);
  assert.equal(p.history.length, 1);
  assert.deepEqual(checkLanternUnlocks(p), []);
});

test('storage slots and dev namespace are separated', () => {
  setDevNamespace(false);
  const p = ensureSlot(0); p.dust = 50; saveSlot(0, p);
  setDevNamespace(true);
  assert.equal(loadSlot(0), null, 'dev namespace must not see regular saves');
  const d = ensureSlot(0); d.dust = 999; saveSlot(0, d);
  setDevNamespace(false);
  assert.equal(loadSlot(0).dust, 50);
  assert.equal(slotSummary(0).dust, 50);
  deleteSlot(0);
  assert.equal(loadSlot(0), null);
});
