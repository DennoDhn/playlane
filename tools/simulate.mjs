// Headless balance simulation: plays full runs with the autopilot and reports statistics.
// Usage: node tools/simulate.mjs [runs=8] [lantern=wisp] [gloom=0] [skill=1] [talentsLevel=0]
import { createRun, DT } from '../src/sim/state.js';
import { step } from '../src/sim/update.js';
import { botInput, botResolve } from '../src/sim/bot.js';
import { TALENTS } from '../src/data/talents.js';

const [runs = 8, lantern = 'wisp', gloom = 0, skill = 1, tl = 0] = process.argv.slice(2);

export function simulateRun({ seed, lantern = 'wisp', gloom = 0, skill = 1, talentLevel = 0, maxTime = 40 * 60, verbose = false }) {
  const talents = {};
  if (talentLevel > 0) for (const id in TALENTS) talents[id] = Math.min(TALENTS[id].max, talentLevel);
  const s = createRun({ seed, lantern, gloom, talents });
  const log = [];
  let frames = 0, lastStage = 1, stageStart = 0;
  while (s.t < maxTime && s.phase !== 'dead' && s.phase !== 'victory') {
    if (s.pause) { botResolve(s); continue; }
    step(s, botInput(s, skill), DT);
    frames++;
    if (s.stage !== lastStage) { log.push({ stage: lastStage, dur: Math.round(s.t - stageStart), lvl: s.p.level }); lastStage = s.stage; stageStart = s.t; }
    if (frames % 600 === 0) {
      for (const e of s.en) if (!Number.isFinite(e.x) || !Number.isFinite(e.hp)) throw new Error('NaN enemy ' + JSON.stringify(e));
      if (!Number.isFinite(s.p.x) || !Number.isFinite(s.p.hp)) throw new Error('NaN player');
      if (verbose) console.log(`t=${s.t.toFixed(0)} st=${s.stage} ${s.phase} lvl=${s.p.level} hp=${s.p.hp.toFixed(0)}/${s.S.maxHp} en=${s.en.length} pk=${s.pk.length} kills=${s.stats.kills} br=${s.br.filter(b=>b.lit).length}`);
    }
  }
  return { seed, phase: s.phase, stage: s.stage, t: Math.round(s.t), level: s.p.level, kills: s.stats.kills, glyphs: s.p.glyphs.map((g) => g.id + (g.evo ? '*' : g.lv)).join(','), relics: s.p.relics.length, log, dmg: Math.round(s.stats.dmg), taken: Math.round(s.stats.taken) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const res = [];
  const t0 = Date.now();
  for (let i = 0; i < +runs; i++) {
    const r = simulateRun({ seed: 1000 + i * 7919, lantern, gloom: +gloom, skill: +skill, talentLevel: +tl, verbose: +runs === 1 });
    res.push(r);
    console.log(`#${i} ${r.phase.padEnd(8)} stage ${r.stage} t=${r.t}s lvl ${r.level} kills ${r.kills} taken ${r.taken} [${r.glyphs}] relics ${r.relics} :: ${r.log.map((l) => `S${l.stage}:${l.dur}s/L${l.lvl}`).join(' ')}`);
  }
  const avg = (k) => (res.reduce((a, r) => a + r[k], 0) / res.length).toFixed(1);
  console.log(`\navg stage ${avg('stage')}, avg time ${avg('t')}s, avg level ${avg('level')}, wins ${res.filter((r) => r.phase === 'victory').length}/${res.length}, wall ${(Date.now() - t0) / 1000}s`);
}
