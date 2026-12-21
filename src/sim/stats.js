import { LANTERNS } from '../data/lanterns.js';
import { SIGILS, TAGS, GLYPHS } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';
import { PATH_MODS } from '../data/biomes.js';

export const BASE = {
  maxHp: 100, speed: 0, armor: 0, regen: 0, might: 0, area: 0, cdr: 0, amount: 0, duration: 0,
  projSpeed: 0, crit: 0.05, critMult: 0.5, magnet: 0, light: 0, luck: 0, xp: 0, glimmer: 0, dashCd: 0,
  dashCharges: 1, eliteDmg: 0, lightDmg: 0, iframes: 0, revives: 0, rerolls: 0, banishes: 0, restHeal: 0,
  stardust: 0, maxHpPct: 0,
};

export function addMods(acc, mods, mult = 1) {
  if (!mods) return;
  for (const k in mods) acc[k] = (acc[k] || 0) + mods[k] * mult;
}

export function resonances(s) {
  const count = {};
  for (const g of s.p.glyphs) { const tag = GLYPHS[g.id].tag; count[tag] = (count[tag] || 0) + 1; }
  const out = {};
  for (const tag in TAGS) out[tag] = (count[tag] || 0) >= 2;
  return out;
}

// Gloom (difficulty) levels, cumulative.
export function gloomMods(g) {
  return {
    hp: 1 + (g >= 1 ? 0.15 : 0) + (g >= 5 ? 0.15 : 0) + (g >= 8 ? 0.2 : 0),
    spd: 1 + (g >= 2 ? 0.08 : 0),
    elite: 1 + (g >= 3 ? 0.5 : 0),
    restHeal: g >= 4 ? 0.5 : 1,
    dmg: 1 + (g >= 5 ? 0.15 : 0) + (g >= 9 ? 0.15 : 0),
    bossHp: 1 + (g >= 6 ? 0.25 : 0),
    spawn: 1 + (g >= 7 ? 0.2 : 0),
    projSpd: 1 + (g >= 8 ? 0.2 : 0),
    light: g >= 9 ? -0.15 : 0,
    noRevive: g >= 10,
    dust: 1 + 0.15 * g,
  };
}

// Computes the effective stats S for the current state. Called whenever items change.
export function computeStats(s) {
  const m = { ...BASE };
  const L = LANTERNS[s.lantern];
  addMods(m, L?.mods);
  addMods(m, s.metaMods);
  for (const sg of s.p.sigils) {
    const def = SIGILS[sg.id];
    if (def.special === 'amount') m.amount += sg.lv >= 5 ? 3 : sg.lv >= 3 ? 2 : 1;
    else addMods(m, def.mods, sg.lv);
  }
  for (const id of s.p.relics) addMods(m, RELICS[id]?.mods);
  addMods(m, s.runMods);
  const res = resonances(s);
  if (res.radiance) { m.light += 0.2; m.lightDmg += 0.1; }
  if (res.verdant) m.regen += 1;
  const pm = PATH_MODS[s.pathMod];
  if (pm?.light) m.light += pm.light;
  const gm = gloomMods(s.gloom);
  m.light += gm.light;

  const S = {};
  S.maxHp = Math.max(10, Math.round((m.maxHp) * (1 + m.maxHpPct)));
  S.speed = 150 * Math.max(0.5, 1 + m.speed);
  S.armor = m.armor;
  S.regen = m.regen;
  S.might = Math.max(0.2, 1 + m.might);
  S.area = Math.max(0.4, 1 + m.area);
  S.cd = Math.max(0.35, 1 - m.cdr);
  S.amount = Math.max(0, Math.round(m.amount));
  S.duration = Math.max(0.4, 1 + m.duration);
  S.projSpeed = Math.max(0.5, 1 + m.projSpeed);
  S.crit = Math.min(0.9, m.crit);
  S.critMult = 1.5 + m.critMult - 0.5;
  S.magnet = 75 * (1 + m.magnet);
  S.lightR = 240 * Math.max(0.35, 1 + m.light);
  S.luck = 1 + m.luck;
  S.xp = 1 + m.xp + (pm?.xp || 0);
  S.glimmer = 1 + m.glimmer + (pm?.glimmer || 0);
  S.dashCd = 2.0 * Math.max(0.3, 1 - m.dashCd);
  S.dashCharges = Math.max(1, Math.round(m.dashCharges));
  S.eliteDmg = 1 + m.eliteDmg;
  S.lightDmg = 1 + m.lightDmg;
  S.iframes = 0.5 + m.iframes;
  S.restHeal = 0.3 + m.restHeal;
  S.stardust = 1 + m.stardust + (pm?.stardust || 0);
  S.res = res;
  return S;
}
