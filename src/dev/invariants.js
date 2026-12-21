// Consistency rules for a run state. Checked after every developer action that touches a run,
// after fast-forwarding, and by the system check. Returns a list of human-readable problems.
import { GLYPHS, SIGILS, MAX_GLYPHS, MAX_SIGILS, GLYPH_MAX_LV } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';
import { BIOMES } from '../data/biomes.js';
import { ENEMIES } from '../data/enemies.js';

const PHASES = new Set(['explore', 'boss', 'cleared', 'dead', 'victory']);
const MODALS = new Set(['levelup', 'relic', 'chest', 'merchant', 'shrine', 'path']);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function checkRunInvariants(s) {
  const out = [];
  if (!s || !s.p) return ['no run state'];
  const p = s.p, S = s.S || {};
  if (!fin(p.x) || !fin(p.y) || !fin(p.vx) || !fin(p.vy)) out.push('Spielerposition/-geschwindigkeit nicht endlich');
  if (!fin(p.hp)) out.push('Flamme (hp) nicht endlich');
  else if (p.hp < 0 || p.hp > (S.maxHp || 0) + 0.01) out.push(`Flamme ${p.hp.toFixed(1)} außerhalb 0–${S.maxHp}`);
  if (!Number.isInteger(p.level) || p.level < 1) out.push('Stufe muss ganze Zahl ≥ 1 sein');
  if (!fin(p.xp) || p.xp < 0) out.push('Erfahrung ungültig');
  if (!fin(p.glimmer) || p.glimmer < 0) out.push('Glimmer ungültig');
  if (p.glyphs.length > MAX_GLYPHS) out.push(`mehr als ${MAX_GLYPHS} Glyphen`);
  if (p.sigils.length > MAX_SIGILS) out.push(`mehr als ${MAX_SIGILS} Siegel`);
  const seen = new Set();
  for (const g of p.glyphs) {
    if (!GLYPHS[g.id]) out.push('unbekannte Glyphe ' + g.id);
    if (seen.has(g.id)) out.push('doppelte Glyphe ' + g.id);
    seen.add(g.id);
    if (!(g.lv >= 1 && g.lv <= GLYPH_MAX_LV)) out.push(`Glyphe ${g.id} Stufe ${g.lv} außerhalb des Bereichs`);
  }
  for (const sg of p.sigils) {
    if (!SIGILS[sg.id]) out.push('unbekanntes Siegel ' + sg.id);
    else if (!(sg.lv >= 1 && sg.lv <= SIGILS[sg.id].max)) out.push(`Siegel ${sg.id} Stufe außerhalb des Bereichs`);
  }
  for (const r of p.relics) if (!RELICS[r]) out.push('unbekanntes Relikt ' + r);
  if (new Set(p.relics).size !== p.relics.length) out.push('doppelte Relikte');
  if (!PHASES.has(s.phase)) out.push('unbekannte Phase ' + s.phase);
  if (!BIOMES[s.biome]) out.push('unbekanntes Gebiet ' + s.biome);
  if (s.pause && !MODALS.has(s.pause.kind)) out.push('unbekanntes Auswahlfenster ' + s.pause.kind);
  if (s.boss) {
    const b = s.en.find((e) => e.id === s.boss);
    if (!b) out.push('Wächter-ID verweist auf keinen Gegner');
    else if (s.phase !== 'boss') out.push('Wächter lebt, aber Phase ist ' + s.phase);
  }
  if (s.phase === 'boss' && !s.boss) out.push('Phase boss ohne Wächter');
  let bad = 0;
  for (const e of s.en) if (!fin(e.x) || !fin(e.y) || !fin(e.hp) || (!ENEMIES[e.type] && e.type !== 'boss')) bad++;
  if (bad) out.push(`${bad} Gegner mit ungültigem Zustand`);
  for (const b of s.pr) if (!fin(b.x) || !fin(b.y)) { out.push('Geschoss mit ungültiger Position'); break; }
  if (s.en.length > 3000) out.push('Gegnerzahl explodiert: ' + s.en.length);
  if (!(s.pendingLevels >= 0) || !(s.pendingRelics >= 0)) out.push('negative offene Wahlen');
  for (const k of Object.keys(S)) if (typeof S[k] === 'number' && !fin(S[k])) out.push('Wert nicht endlich: ' + k);
  return out;
}
