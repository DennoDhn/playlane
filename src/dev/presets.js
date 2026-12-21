// Progress presets for test saves. Every preset is built from a fresh default profile.
import { defaultProfile } from '../save/profile.js';
import { TALENTS } from '../data/talents.js';
import { LANTERN_ORDER } from '../data/lanterns.js';
import { ENEMIES } from '../data/enemies.js';
import { BOSSES } from '../data/bosses.js';
import { GLYPHS } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { LORE } from '../data/lore.js';
import { checkAchievements } from '../save/meta.js';

const talentsAt = (lv) => { const t = { heart: 1 }; for (const id in TALENTS) if (id !== 'heart') t[id] = Math.min(TALENTS[id].max, lv); return t; };

export function fillCodex(p, frac = 1) {
  const take = (arr) => arr.slice(0, Math.ceil(arr.length * frac));
  for (const id of take(Object.keys(ENEMIES))) p.codex.enemies[id] = Math.max(p.codex.enemies[id] || 0, 25);
  for (const id of take(Object.keys(BOSSES))) p.codex.enemies['boss:' + id] = Math.max(p.codex.enemies['boss:' + id] || 0, 1);
  p.codex.glyphs = [...new Set([...p.codex.glyphs, ...take(Object.keys(GLYPHS))])];
  p.codex.relics = [...new Set([...p.codex.relics, ...take(Object.keys(RELICS))])];
  p.codex.lore = [...new Set([...p.codex.lore, ...take([...LORE.keys()])])];
}

export const PRESETS = {
  fresh: { label: 'Neu', desc: 'Frisches Profil ohne Fortschritt', build: () => defaultProfile('Test: Neu') },
  early: {
    label: 'Früh', desc: 'Moor besiegt, Zunder frei, erste Sterne', build: () => {
      const p = defaultProfile('Test: Früh');
      Object.assign(p.stats, { runs: 4, kills: 900, embers: 2400, maxStage: 2, maxLevel: 18, playTime: 1500 });
      p.stats.bossKills.stag = 1;
      p.unlocks.lanterns.push('cinder', 'prism');
      p.talents = { heart: 1, k_might: 2, b_hp: 2, m_speed: 1 };
      p.dust = 60; fillCodex(p, 0.3);
      return p;
    },
  },
  mid: {
    label: 'Mitte', desc: 'Vier Gebiete gesehen, Talente Stufe 3', build: () => {
      const p = defaultProfile('Test: Mitte');
      Object.assign(p.stats, { runs: 15, kills: 9000, embers: 7000, maxStage: 4, maxLevel: 38, playTime: 9000 });
      Object.assign(p.stats.bossKills, { stag: 6, bell: 3, thornmother: 2 });
      p.unlocks.lanterns = ['wisp', 'cinder', 'prism', 'rime', 'bramble', 'moth'];
      p.talents = talentsAt(3); p.talents.k_amount = 0; p.talents.b_revive = 0;
      p.dust = 250; fillCodex(p, 0.6);
      return p;
    },
  },
  late: {
    label: 'Spät', desc: 'Hohle Sonne besiegt, Düsternis 3 frei', build: () => {
      const p = defaultProfile('Test: Spät');
      Object.assign(p.stats, { runs: 30, wins: 3, kills: 26000, embers: 20000, maxStage: 5, maxLevel: 55, playTime: 25000, maxGloomWon: 2, bestWinTime: 980 });
      Object.assign(p.stats.bossKills, { stag: 12, bell: 6, thornmother: 5, orrery: 5, hollowsun: 3 });
      p.unlocks.lanterns = LANTERN_ORDER.filter((id) => id !== 'bell');
      p.unlocks.gloom = 3; p.talents = talentsAt(4); p.dust = 600; fillCodex(p, 0.85);
      return p;
    },
  },
  endgame: {
    label: 'Endgame', desc: 'Alles frei, alle Sterne, Düsternis 10', build: () => {
      const p = defaultProfile('Test: Endgame');
      Object.assign(p.stats, { runs: 80, wins: 25, kills: 90000, embers: 80000, maxStage: 10, maxLevel: 70, playTime: 90000, maxGloomWon: 9, bestWinTime: 820, goldens: 40, rescues: 3 });
      for (const b of Object.keys(BOSSES)) p.stats.bossKills[b] = 20;
      for (const g of Object.keys(GLYPHS)) p.stats.evolutions[g] = 3;
      p.stats.secrets = { bells: true, moonwell: true, untouched: true };
      p.unlocks.lanterns = [...LANTERN_ORDER]; p.unlocks.gloom = 10;
      p.talents = talentsAt(99); p.dust = 5000; fillCodex(p, 1);
      return p;
    },
  },
};

export function buildPreset(id) {
  const P = PRESETS[id];
  if (!P) throw new Error('unknown preset ' + id);
  const p = P.build();
  checkAchievements(p);
  p.testSave = true;
  p.testReason = 'preset:' + id;
  return p;
}
export { ACHIEVEMENTS };
