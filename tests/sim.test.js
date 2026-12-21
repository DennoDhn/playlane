import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRun, serializeRun, deserializeRun, DT } from '../src/sim/state.js';
import { step } from '../src/sim/update.js';
import { botInput, botResolve } from '../src/sim/bot.js';
import { applyLevelOption } from '../src/sim/choices.js';
import { LANTERN_ORDER } from '../src/data/lanterns.js';
import { GLYPHS, SIGILS } from '../src/data/glyphs.js';
import { RELICS } from '../src/data/relics.js';
import { applyRelic } from '../src/sim/choices.js';
import { spawnBoss } from '../src/sim/bosses.js';
import { simulateRun } from '../tools/simulate.mjs';

function advance(s, seconds) {
  const end = s.t + seconds;
  let guard = 0;
  while (s.t < end && s.phase !== 'dead' && s.phase !== 'victory' && guard++ < seconds * 200) {
    if (s.pause) { botResolve(s); continue; }
    step(s, botInput(s, 1), DT);
    s._fx.length = 0;
  }
  return s;
}
function assertSane(s) {
  assert.ok(Number.isFinite(s.p.x) && Number.isFinite(s.p.y), 'player position finite');
  assert.ok(Number.isFinite(s.p.hp), 'player hp finite');
  for (const e of s.en) assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.hp), 'enemy finite: ' + e.type);
  for (const b of s.pr) assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y), 'projectile finite');
}

test('simulation is deterministic for a given seed', () => {
  const a = advance(createRun({ seed: 1234 }), 60);
  const b = advance(createRun({ seed: 1234 }), 60);
  assert.equal(serializeRun(a), serializeRun(b));
});

test('a suspended run resumes bit-identically (save mid-run)', () => {
  const a = advance(createRun({ seed: 77, lantern: 'cinder' }), 45);
  const json = serializeRun(a);
  const b = deserializeRun(JSON.parse(json));
  advance(a, 30);
  advance(b, 30);
  assert.equal(serializeRun(a), serializeRun(b));
});

test('every lantern can play 90 seconds without invalid state', () => {
  for (const id of LANTERN_ORDER) {
    const s = advance(createRun({ seed: 9, lantern: id }), 90);
    assertSane(s);
    assert.ok(s.stats.kills > 0, id + ' should banish shades');
  }
});

test('all glyphs evolved plus all relics together stay stable (stress)', () => {
  const s = createRun({ seed: 5, talents: { b_hp: 5 } });
  s.p.glyphs = [];
  for (const id of Object.keys(GLYPHS).slice(0, 5)) { applyLevelOption(s, { type: 'newGlyph', id }); }
  for (const g of s.p.glyphs) { g.lv = 6; applyLevelOption(s, { type: 'evo', id: g.id }); }
  for (const id of Object.keys(SIGILS).slice(0, 5)) applyLevelOption(s, { type: 'newSigil', id });
  for (const id of Object.keys(RELICS)) applyRelic(s, id);
  s.p.god = true;
  advance(s, 40);
  spawnBoss(s);
  advance(s, 40);
  assertSane(s);
  // the other five glyphs
  const t = createRun({ seed: 6 });
  t.p.glyphs = []; t.p.god = true;
  for (const id of Object.keys(GLYPHS).slice(5)) applyLevelOption(t, { type: 'newGlyph', id });
  for (const g of t.p.glyphs) { g.lv = 6; applyLevelOption(t, { type: 'evo', id: g.id }); }
  advance(t, 60);
  assertSane(t);
});

test('a strong autopilot can finish a full journey', () => {
  const r = simulateRun({ seed: 1000, talentLevel: 5 });
  assert.equal(r.phase, 'victory', `ended in ${r.phase} at stage ${r.stage}`);
  assert.equal(r.stage, 5);
});

test('an unupgraded autopilot does not win trivially', () => {
  let wins = 0;
  for (let i = 0; i < 3; i++) if (simulateRun({ seed: 2000 + i * 31, talentLevel: 0 }).phase === 'victory') wins++;
  assert.ok(wins < 3, 'baseline difficulty should not be trivial');
});
