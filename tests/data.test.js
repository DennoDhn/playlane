import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLYPHS, SIGILS, TAGS } from '../src/data/glyphs.js';
import { RELICS } from '../src/data/relics.js';
import { ENEMIES } from '../src/data/enemies.js';
import { BIOMES, MIDDLE_BIOMES, PATH_MODS } from '../src/data/biomes.js';
import { BOSSES } from '../src/data/bosses.js';
import { LANTERNS, LANTERN_ORDER } from '../src/data/lanterns.js';
import { TALENTS, talentCost } from '../src/data/talents.js';
import { ACHIEVEMENTS } from '../src/data/achievements.js';
import { LORE } from '../src/data/lore.js';
import { defaultProfile } from '../src/save/profile.js';
import { Rng, hashString } from '../src/core/rng.js';

const bilingual = (x, where) => { assert.ok(x && typeof x.de === 'string' && typeof x.en === 'string' && x.de && x.en, 'missing translation: ' + where); };

test('every glyph evolves with an existing sigil, each sigil pairs once', () => {
  const used = new Set();
  for (const [id, g] of Object.entries(GLYPHS)) {
    assert.ok(SIGILS[g.evoWith], id + ' evoWith');
    assert.ok(!used.has(g.evoWith), 'sigil used twice: ' + g.evoWith);
    used.add(g.evoWith);
    assert.ok(TAGS[g.tag], id + ' tag');
    bilingual(g.name, id); bilingual(g.evoName, id); bilingual(g.desc, id);
  }
});

test('all content is translated (DE/EN)', () => {
  for (const [id, r] of Object.entries(RELICS)) { bilingual(r.name, id); bilingual(r.desc, id); }
  for (const [id, e] of Object.entries(ENEMIES)) { bilingual(e.name, id); }
  for (const [id, b] of Object.entries(BIOMES)) { bilingual(b.name, id); }
  for (const [id, b] of Object.entries(BOSSES)) { bilingual(b.name, id); bilingual(b.title, id); }
  for (const [id, l] of Object.entries(LANTERNS)) { bilingual(l.name, id); bilingual(l.desc, id); }
  for (const [id, t] of Object.entries(TALENTS)) { bilingual(t.name, id); bilingual(t.desc, id); }
  for (const a of ACHIEVEMENTS) { bilingual(a.name, a.id); bilingual(a.desc, a.id); }
  LORE.forEach((l, i) => bilingual(l, 'lore ' + i));
});

test('references between data tables are valid', () => {
  for (const id of LANTERN_ORDER) assert.ok(LANTERNS[id]);
  for (const [id, l] of Object.entries(LANTERNS)) if (l.glyph !== 'random2') assert.ok(GLYPHS[l.glyph], id);
  for (const [id, t] of Object.entries(TALENTS)) for (const r of t.req) assert.ok(TALENTS[r], `${id} requires ${r}`);
  for (const [id, b] of Object.entries(BIOMES)) {
    assert.ok(BOSSES[b.boss], id + ' boss');
    for (const e of Object.keys(b.enemies)) assert.ok(ENEMIES[e], `${id} enemy ${e}`);
  }
  for (const b of MIDDLE_BIOMES) assert.ok(BIOMES[b]);
  assert.ok(Object.keys(PATH_MODS).length >= 4);
  assert.ok(talentCost('k_might', 0) > 0);
});

test('achievements evaluate safely on a fresh profile', () => {
  const p = defaultProfile();
  for (const a of ACHIEVEMENTS) assert.equal(typeof a.check(p), 'boolean', a.id);
});

test('rng is deterministic and well spread', () => {
  const a = new Rng(42), b = new Rng(42);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
  const r = new Rng(hashString('x'));
  let sum = 0; for (let i = 0; i < 10000; i++) sum += r.next();
  assert.ok(Math.abs(sum / 10000 - 0.5) < 0.02);
});
